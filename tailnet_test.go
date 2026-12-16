package main

import (
	"context"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	corev1 "k8s.io/api/core/v1"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/rest"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"tailscale.com/net/socks5"
)

// A greenhouse whose kubeconfig names a tailnet server is reached through
// the node by the client the app builds for it: the typed client too,
// not only the REST config.
func TestConnectRoutesTailnetContext(t *testing.T) {
	api := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/api":
			_, _ = io.WriteString(w, `{"kind":"APIVersions","versions":["v1"],"serverAddressByClientCIDRs":[]}`)
		case "/apis":
			_, _ = io.WriteString(w, `{"kind":"APIGroupList","apiVersion":"v1","groups":[]}`)
		case "/api/v1":
			_, _ = io.WriteString(w, `{"kind":"APIResourceList","groupVersion":"v1","resources":[{"name":"pods","singularName":"pod","namespaced":true,"kind":"Pod","verbs":["list","get"]}]}`)
		case "/api/v1/namespaces/tiny/pods":
			_, _ = io.WriteString(w, `{"kind":"PodList","apiVersion":"v1","metadata":{},"items":[{"metadata":{"name":"s-fern","namespace":"tiny"}}]}`)
		default:
			http.NotFound(w, r)
		}
	}))
	defer api.Close()
	kc := filepath.Join(t.TempDir(), "config")
	if err := os.WriteFile(kc, []byte(`apiVersion: v1
kind: Config
clusters:
- name: office
  cluster:
    server: https://100.101.102.103:6443
    insecure-skip-tls-verify: true
users:
- name: office
  user:
    token: t
contexts:
- name: office
  context: {cluster: office, user: office}
current-context: office
`), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("KUBECONFIG", kc)
	tn := startFakeTailnet(t, strings.TrimPrefix(api.URL, "https://"))
	a := &App{testRoute: tn}
	c, err := a.connect("office", "tiny")
	if err != nil {
		t.Fatal(err)
	}
	var pods corev1.PodList
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := c.Kube.Client.List(ctx, &pods, client.InNamespace("tiny")); err != nil {
		t.Fatalf("list through the tailnet: %v", err)
	}
	if len(pods.Items) != 1 || len(tn.dialed) == 0 {
		t.Fatalf("pods %d, dialed %v", len(pods.Items), tn.dialed)
	}
}

// Tailnet addresses are Tailscale's CGNAT range, its IPv6 ULA prefix and
// MagicDNS names; nothing else is routed through the embedded node.
func TestIsTailnetHost(t *testing.T) {
	for host, want := range map[string]bool{
		"100.64.0.1":                 true,
		"100.101.102.103":            true,
		"100.127.255.254":            true,
		"100.63.255.255":             false,
		"100.128.0.1":                false,
		"fd7a:115c:a1e0::1":          true,
		"fd7a:115c:a1e0:ab12::42":    true,
		"fd7a:115c:a1e1::1":          false,
		"office.tail1234.ts.net":     true,
		"OFFICE.TAIL1234.TS.NET.":    true,
		"ts.net":                     false,
		"evil-ts.net":                false,
		"192.168.1.20":               false,
		"127.0.0.1":                  false,
		"garden.example":             false,
		"":                           false,
		"office.tail1234.ts.net.com": false,
	} {
		if got := isTailnetHost(host); got != want {
			t.Errorf("isTailnetHost(%q) = %v, want %v", host, got, want)
		}
	}
}

// The embedded node carries a connection only when it's signed in and
// the server is on the tailnet; otherwise the system's own routes (the
// Tailscale app, a LAN) keep working as before.
func TestUseTailnet(t *testing.T) {
	cases := []struct {
		server string
		up     bool
		want   bool
	}{
		{"https://100.101.102.103:6443", true, true},
		{"https://100.101.102.103:6443", false, false},
		{"https://office.tail1234.ts.net:6443", true, true},
		{"https://[fd7a:115c:a1e0::5]:6443", true, true},
		{"https://192.168.1.20:6443", true, false},
		{"https://127.0.0.1:6443", true, false},
		{"100.101.102.103:6443", true, true}, // host:port, as the probe sees it
		{"", true, false},
	}
	for _, c := range cases {
		if got := useTailnet(c.server, c.up); got != c.want {
			t.Errorf("useTailnet(%q, %v) = %v, want %v", c.server, c.up, got, c.want)
		}
	}
}

// The node's name says which app and which Mac it is, in the characters
// Tailscale allows.
func TestTailnetHostname(t *testing.T) {
	for in, want := range map[string]string{
		"Mikes-MacBook-Pro.local": "tiny-systems-mikes-macbook-pro",
		"studio":                  "tiny-systems-studio",
		"Ana’s Mac mini":          "tiny-systems-ana-s-mac-mini",
		"":                        "tiny-systems",
		"---":                     "tiny-systems",
		strings.Repeat("a", 80):   "tiny-systems-" + strings.Repeat("a", 50),
	} {
		if got := tailnetHostname(in); got != want {
			t.Errorf("tailnetHostname(%q) = %q, want %q", in, got, want)
		}
	}
}

// Lines carrying a login URL or a key never reach the app's log.
func TestTailnetLogDropsSecrets(t *testing.T) {
	var got []string
	logf := tailnetLogf(func(f string, a ...any) { got = append(got, f) })
	logf("To start this tsnet server, restart with TS_AUTHKEY set, or go to: %s", "https://login.tailscale.com/a/abc123")
	logf("AuthURL is %v", "https://login.tailscale.com/a/abc123")
	logf("using authkey %s", "tskey-auth-xyz")
	logf("tsnet running state path %s", "/x/tailscaled.state")
	if len(got) != 1 || !strings.Contains(got[0], "state path") {
		t.Fatalf("kept %q", got)
	}
}

// fakeTailnet stands in for the embedded node: a SOCKS5 proxy that sends
// every connection, whatever address was asked for, to target.
type fakeTailnet struct {
	up     bool
	proxy  *url.URL
	target string
	dialed []string
}

func (f *fakeTailnet) Up() bool { return f.up }
func (f *fakeTailnet) Dial(ctx context.Context, network, addr string) (net.Conn, error) {
	f.dialed = append(f.dialed, addr)
	var d net.Dialer
	return d.DialContext(ctx, network, f.target)
}
func (f *fakeTailnet) ProxyURL() (*url.URL, error) { return f.proxy, nil }

func startFakeTailnet(t *testing.T, target string) *fakeTailnet {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	f := &fakeTailnet{up: true, target: target}
	s := &socks5.Server{Logf: t.Logf, Username: "tsnet", Password: "s3cret", Dialer: f.Dial}
	go func() { _ = s.Serve(ln) }()
	t.Cleanup(func() { _ = ln.Close() })
	f.proxy = &url.URL{Scheme: "socks5", User: url.UserPassword("tsnet", "s3cret"), Host: ln.Addr().String()}
	return f
}

// A Kubernetes client for a tailnet server reaches it through the
// node's proxy: the request leaves for 100.x and arrives.
func TestRouteConfigThroughTailnet(t *testing.T) {
	api := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]string{"gitVersion": "v1.33.0+k3s1"})
	}))
	defer api.Close()
	tn := startFakeTailnet(t, strings.TrimPrefix(api.URL, "https://"))
	cfg := &rest.Config{Host: "https://100.101.102.103:6443", TLSClientConfig: rest.TLSClientConfig{Insecure: true}, Timeout: 5 * time.Second}
	routed, err := routeConfig(cfg, tn)
	if err != nil {
		t.Fatal(err)
	}
	if routed.Proxy == nil {
		t.Fatal("tailnet server left on the default route")
	}
	if cfg.Proxy != nil {
		t.Fatal("the caller's config was changed in place")
	}
	cs, err := kubernetes.NewForConfig(routed)
	if err != nil {
		t.Fatal(err)
	}
	v, err := cs.Discovery().ServerVersion()
	if err != nil {
		t.Fatalf("through the tailnet: %v", err)
	}
	if v.GitVersion != "v1.33.0+k3s1" || len(tn.dialed) == 0 || tn.dialed[0] != "100.101.102.103:6443" {
		t.Fatalf("version %q, dialed %v", v.GitVersion, tn.dialed)
	}
}

// Anything else, or a node that isn't signed in, keeps the default route.
func TestRouteConfigLeavesOthers(t *testing.T) {
	tn := &fakeTailnet{up: true, proxy: &url.URL{Scheme: "socks5", Host: "127.0.0.1:1"}}
	for _, c := range []struct {
		host string
		tn   tailnetRoute
	}{
		{"https://192.168.1.20:6443", tn},
		{"https://100.101.102.103:6443", &fakeTailnet{up: false}},
		{"https://100.101.102.103:6443", nil},
	} {
		cfg := &rest.Config{Host: c.host}
		got, err := routeConfig(cfg, c.tn)
		if err != nil {
			t.Fatal(err)
		}
		if got.Proxy != nil {
			t.Errorf("%s: routed through the embedded node", c.host)
		}
	}
}

// The reachability probe asks a tailnet server through the node too.
func TestProbeThroughTailnet(t *testing.T) {
	api := httptest.NewTLSServer(nil)
	defer api.Close()
	tn := &fakeTailnet{up: true, target: strings.TrimPrefix(api.URL, "https://")}
	if err := probeAPIWith(dialerFor("100.101.102.103:6443", tn), "100.101.102.103:6443", time.Second); err != nil {
		t.Fatalf("probe through the tailnet: %v", err)
	}
	if len(tn.dialed) != 1 {
		t.Fatalf("dialed %v", tn.dialed)
	}
	// Off the tailnet, the probe dials directly and never touches the node.
	if err := probeAPIWith(dialerFor(strings.TrimPrefix(api.URL, "https://"), tn), strings.TrimPrefix(api.URL, "https://"), time.Second); err != nil {
		t.Fatal(err)
	}
	if len(tn.dialed) != 1 {
		t.Fatalf("a LAN address went through the node: %v", tn.dialed)
	}
}

// Signed out, the status says so and offers nothing to route through.
func TestTailnetSignedOut(t *testing.T) {
	n := newTailnet(t.TempDir(), func(string) {})
	if st := n.Status(); st.State != "off" {
		t.Fatalf("state %q", st.State)
	}
	if n.Up() {
		t.Fatal("up without a node")
	}
	if n.shouldAutostart() {
		t.Fatal("autostart before any sign-in")
	}
}
