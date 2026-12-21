package main

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"k8s.io/client-go/rest"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"tailscale.com/tsnet"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

// The app can join the user's tailnet itself, with Tailscale's tsnet
// library: a userspace node that lives inside this process, so greenhouses
// on the tailnet are reachable without the Tailscale app (which needs
// macOS 13 and a VPN approval) and without opening anything to the
// internet. Only connections to tailnet addresses go through it, and only
// while it is signed in; everything else, including tailnet addresses
// while it's off, keeps the system's routes, so the Tailscale app keeps
// working on its own.

var (
	tailnetV4 = netip.MustParsePrefix("100.64.0.0/10")
	tailnetV6 = netip.MustParsePrefix("fd7a:115c:a1e0::/48")
)

// isTailnetHost says whether host (no port) is a tailnet address or a
// MagicDNS name.
func isTailnetHost(host string) bool {
	host = strings.TrimSuffix(strings.ToLower(strings.Trim(host, "[]")), ".")
	if ip, err := netip.ParseAddr(host); err == nil {
		return tailnetV4.Contains(ip) || tailnetV6.Contains(ip)
	}
	return strings.HasSuffix(host, ".ts.net") && len(host) > len(".ts.net")
}

// hostOf is the host of a server URL or a host:port.
func hostOf(server string) string {
	if strings.Contains(server, "://") {
		if u, err := url.Parse(server); err == nil {
			return u.Hostname()
		}
		return ""
	}
	if h, _, err := net.SplitHostPort(server); err == nil {
		return h
	}
	return server
}

// useTailnet decides whether a connection to server goes through the
// embedded node: only while it's up, and only to the tailnet.
func useTailnet(server string, up bool) bool {
	return up && server != "" && isTailnetHost(hostOf(server))
}

// tailnetRoute is what routing needs from the embedded node.
type tailnetRoute interface {
	Up() bool
	Dial(ctx context.Context, network, addr string) (net.Conn, error)
	// ProxyURL is a SOCKS5 proxy onto the tailnet, with its credential.
	// Never log it.
	ProxyURL() (*url.URL, error)
}

type dialFunc func(ctx context.Context, network, addr string) (net.Conn, error)

func routeUp(tn tailnetRoute) bool {
	return tn != nil && tn.Up()
}

// routeConfig returns cfg, or a copy routed through the tailnet when its
// server is there. The Kubernetes client's REST calls, its exec and
// port-forward streams (SPDY) and websockets all honour Proxy, while a
// custom Dial is ignored by the streams; so a SOCKS5 proxy it is.
func routeConfig(cfg *rest.Config, tn tailnetRoute) (*rest.Config, error) {
	if cfg == nil || !routeUp(tn) || !useTailnet(cfg.Host, true) {
		return cfg, nil
	}
	p, err := tn.ProxyURL()
	if err != nil {
		return nil, fmt.Errorf("tailnet: %w", err)
	}
	out := rest.CopyConfig(cfg)
	out.Proxy = func(*http.Request) (*url.URL, error) { return p, nil }
	return out, nil
}

// dialerFor is how to reach addr: through the node for a tailnet address
// while it's up, the system's dialer otherwise.
func dialerFor(addr string, tn tailnetRoute) dialFunc {
	if routeUp(tn) && useTailnet(addr, true) {
		return tn.Dial
	}
	return (&net.Dialer{}).DialContext
}

// probeAPIWith is probeAPI over a given dialer.
func probeAPIWith(dial dialFunc, addr string, timeout time.Duration) error {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	raw, err := dial(ctx, "tcp", addr)
	if err != nil {
		return err
	}
	defer func() { _ = raw.Close() }()
	if dl, ok := ctx.Deadline(); ok {
		_ = raw.SetDeadline(dl)
	}
	c := tls.Client(raw, &tls.Config{InsecureSkipVerify: true, ServerName: hostOf(addr)}) //nolint:gosec // liveness probe only; no data is exchanged
	return c.HandshakeContext(ctx)
}

// connect is fleet.Connect, routed through the tailnet when the context's
// server is there. fleet builds its client from the kubeconfig with no
// way to pass a proxy, but every later use reads Kube.RESTConfig at call
// time, so the config is swapped for a routed copy and the typed client
// rebuilt over it.
func (a *App) connect(kubeContext, namespace string) (*fleet.Client, error) {
	c, err := fleet.Connect(kubeContext, namespace)
	if err != nil {
		return nil, err
	}
	cfg, err := routeConfig(c.Kube.RESTConfig, a.tailnetRoute())
	if err != nil {
		return nil, err
	}
	if cfg == c.Kube.RESTConfig {
		return c, nil
	}
	cl, err := client.New(cfg, client.Options{Scheme: c.Kube.Client.Scheme()})
	if err != nil {
		return nil, err
	}
	c.Kube.RESTConfig, c.Kube.Client = cfg, cl
	return c, nil
}

// tailnetRoute is the embedded node, or nil (an untyped nil, so routeUp
// sees it) when there is none.
func (a *App) tailnetRoute() tailnetRoute {
	if a.testRoute != nil {
		return a.testRoute
	}
	if a.tn == nil {
		return nil
	}
	return a.tn
}

// tailnetHostname names the node after this Mac, in the letters Tailscale
// accepts.
func tailnetHostname(mac string) string {
	mac = strings.TrimSuffix(strings.ToLower(mac), ".local")
	var b strings.Builder
	dash := false
	for _, r := range mac {
		if r >= 'a' && r <= 'z' || r >= '0' && r <= '9' {
			b.WriteRune(r)
			dash = false
		} else if !dash && b.Len() > 0 {
			b.WriteByte('-')
			dash = true
		}
	}
	s := strings.Trim(b.String(), "-")
	if len(s) > 50 {
		s = strings.Trim(s[:50], "-")
	}
	if s == "" {
		return "tiny-systems"
	}
	return "tiny-systems-" + s
}

var tailnetSecret = regexp.MustCompile(`(?i)go to:|authurl|auth[_ -]?key|tskey-|https?://\S*/a/`)

// tailnetLogf passes tsnet's lines to logf, minus any carrying a login
// URL or a key.
func tailnetLogf(logf func(string, ...any)) func(string, ...any) {
	return func(f string, a ...any) {
		if tailnetSecret.MatchString(fmt.Sprintf(f, a...)) {
			return
		}
		logf(f, a...)
	}
}

// TailnetStatus is what Settings shows.
type TailnetStatus struct {
	// State: off, starting, needsLogin, needsApproval, connected.
	State    string `json:"state"`
	LoginURL string `json:"loginURL,omitempty"` // while needsLogin
	Tailnet  string `json:"tailnet,omitempty"`
	IP       string `json:"ip,omitempty"`
	Name     string `json:"name,omitempty"` // this node's name on the tailnet
	Error    string `json:"error,omitempty"`
}

// tailnet owns the embedded node.
type tailnet struct {
	dir  string
	open func(string)

	mu    sync.Mutex
	srv   *tsnet.Server
	proxy *url.URL
	err   string
}

func newTailnet(dir string, open func(string)) *tailnet {
	return &tailnet{dir: dir, open: open}
}

// signedInMark is written once the node first reaches the tailnet, so
// the next launch brings it back up on its own; signing out removes it.
func (n *tailnet) signedInMark() string { return filepath.Join(n.dir, "signed-in") }

func (n *tailnet) shouldAutostart() bool {
	_, err := os.Stat(n.signedInMark())
	return err == nil
}

// server returns the running node, starting one if asked.
func (n *tailnet) server(start bool) (*tsnet.Server, error) {
	n.mu.Lock()
	defer n.mu.Unlock()
	if n.srv != nil || !start {
		return n.srv, nil
	}
	if err := os.MkdirAll(n.dir, 0o700); err != nil {
		return nil, err
	}
	mac, _ := os.Hostname()
	s := &tsnet.Server{
		Dir:      n.dir,
		Hostname: tailnetHostname(mac),
		UserLogf: tailnetLogf(func(f string, a ...any) { log.Printf("tailscale: "+f, a...) }),
		Logf:     func(string, ...any) {}, // the backend's chatter, login URLs included
	}
	if err := s.Start(); err != nil {
		return nil, err
	}
	n.srv, n.proxy, n.err = s, nil, ""
	return s, nil
}

func (n *tailnet) status(ctx context.Context, s *tsnet.Server) TailnetStatus {
	lc, err := s.LocalClient()
	if err != nil {
		return TailnetStatus{State: "off", Error: err.Error()}
	}
	st, err := lc.StatusWithoutPeers(ctx)
	if err != nil {
		return TailnetStatus{State: "starting", Error: err.Error()}
	}
	out := TailnetStatus{}
	switch st.BackendState {
	case "Running":
		out.State = "connected"
	case "NeedsLogin":
		out.State, out.LoginURL = "needsLogin", st.AuthURL
	case "NeedsMachineAuth":
		out.State = "needsApproval"
	default:
		out.State = "starting"
	}
	if st.CurrentTailnet != nil {
		out.Tailnet = st.CurrentTailnet.Name
	}
	for _, ip := range st.TailscaleIPs {
		if ip.Is4() {
			out.IP = ip.String()
		}
	}
	if st.Self != nil {
		out.Name = strings.TrimSuffix(st.Self.DNSName, ".")
		if out.Name == "" {
			out.Name = st.Self.HostName
		}
	}
	return out
}

// Status reports the node without starting it.
func (n *tailnet) Status() TailnetStatus {
	if n == nil {
		return TailnetStatus{State: "off"}
	}
	s, _ := n.server(false)
	if s == nil {
		n.mu.Lock()
		e := n.err
		n.mu.Unlock()
		return TailnetStatus{State: "off", Error: e}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	return n.status(ctx, s)
}

// Up says whether the node is signed in and on the tailnet.
func (n *tailnet) Up() bool {
	return n != nil && n.Status().State == "connected"
}

// Starting says the node is on its way up: not off, not waiting on you.
func (n *tailnet) Starting() bool {
	return n != nil && n.shouldAutostart() && n.Status().State == "starting"
}

func (n *tailnet) Dial(ctx context.Context, network, addr string) (net.Conn, error) {
	s, _ := n.server(false)
	if s == nil {
		return nil, errors.New("not signed in to Tailscale")
	}
	return s.Dial(ctx, network, addr)
}

func (n *tailnet) ProxyURL() (*url.URL, error) {
	s, _ := n.server(false)
	if s == nil {
		return nil, errors.New("not signed in to Tailscale")
	}
	n.mu.Lock()
	defer n.mu.Unlock()
	if n.proxy == nil {
		addr, cred, _, err := s.Loopback()
		if err != nil {
			return nil, err
		}
		n.proxy = &url.URL{Scheme: "socks5", User: url.UserPassword("tsnet", cred), Host: addr}
	}
	return n.proxy, nil
}

// SignIn starts the node, opens Tailscale's login page in the browser if
// it needs one, and returns once the node is on the tailnet.
func (n *tailnet) SignIn(ctx context.Context) (TailnetStatus, error) {
	s, err := n.server(true)
	if err != nil {
		return TailnetStatus{State: "off"}, fmt.Errorf("couldn't start Tailscale: %w", err)
	}
	opened := ""
	tick := time.NewTicker(500 * time.Millisecond)
	defer tick.Stop()
	for {
		st := n.status(ctx, s)
		switch st.State {
		case "connected":
			_ = os.WriteFile(n.signedInMark(), nil, 0o600)
			return st, nil
		case "needsLogin":
			if st.LoginURL != "" && st.LoginURL != opened {
				opened = st.LoginURL
				n.open(st.LoginURL)
			}
		}
		select {
		case <-ctx.Done():
			if errors.Is(ctx.Err(), context.DeadlineExceeded) {
				return st, errors.New("Tailscale sign-in didn't finish in time; try again")
			}
			return st, ctx.Err()
		case <-tick.C:
		}
	}
}

// SignOut logs the node out of the tailnet, stops it and forgets its
// identity, so the next sign-in is a fresh device.
func (n *tailnet) SignOut(ctx context.Context) error {
	n.mu.Lock()
	s := n.srv
	n.srv, n.proxy = nil, nil
	n.mu.Unlock()
	if s != nil {
		if lc, err := s.LocalClient(); err == nil {
			_ = lc.Logout(ctx)
		}
		_ = s.Close()
	}
	return os.RemoveAll(n.dir)
}

// autostart brings the node back at launch if it was signed in before.
func (n *tailnet) autostart() {
	if !n.shouldAutostart() {
		return
	}
	if _, err := n.server(true); err != nil {
		n.mu.Lock()
		n.err = err.Error()
		n.mu.Unlock()
		log.Printf("tailscale: start: %v", err)
	}
}

func (n *tailnet) close() {
	n.mu.Lock()
	s := n.srv
	n.srv = nil
	n.mu.Unlock()
	if s != nil {
		_ = s.Close()
	}
}

// TailnetStatus says whether the app is on the tailnet.
func (a *App) TailnetStatus() TailnetStatus { return a.tn.Status() }

// TailnetSignIn joins the tailnet: Tailscale's login opens in the browser,
// and this returns once signing in has finished (or after five minutes).
func (a *App) TailnetSignIn() (TailnetStatus, error) {
	if a.tn == nil {
		return TailnetStatus{State: "off"}, errors.New("Tailscale isn't available here")
	}
	ctx, cancel := context.WithTimeout(a.ctx, 5*time.Minute)
	defer cancel()
	st, err := a.tn.SignIn(ctx)
	a.resetRoutes()
	return st, err
}

// TailnetSignOut leaves the tailnet and forgets this Mac's node.
func (a *App) TailnetSignOut() (TailnetStatus, error) {
	if a.tn == nil {
		return TailnetStatus{State: "off"}, nil
	}
	ctx, cancel := context.WithTimeout(a.ctx, 10*time.Second)
	defer cancel()
	err := a.tn.SignOut(ctx)
	a.resetRoutes()
	return a.tn.Status(), err
}

// resetRoutes drops cached clients and reachability answers, so the next
// call picks the route that's right now.
func (a *App) resetRoutes() {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.stores = map[string]*fleet.Client{}
	a.reach = nil
}
