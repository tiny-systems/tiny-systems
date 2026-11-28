package main

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"rsc.io/qr"

	webpush "github.com/SherClockHolmes/webpush-go"

	phonepage "github.com/tiny-systems/tiny-systems/frontend/phone"
)

/*
The phone page: helpers' questions and permission requests, answered from
a phone. The Mac serves it, not the garden, so an answer runs with this
Mac's own kube access exactly as a click in the window does; tiny's gate
(your credentials carry out what you allow) stays whole.

It is off until switched on in Settings. By default it listens only on
this Mac's Tailscale addresses: WireGuard encrypts the traffic and only
devices on your tailnet can reach it. Pairing is a QR code holding a
random key in the URL's fragment, which browsers never send, and every
request is signed with it (HMAC-SHA256 over the method, path, time, a
one-use nonce and the body), so a request seen once can't be replayed.

Wi-Fi is an opt-in with a warning, because plain http there can't be made
safe against someone who can intercept traffic: they could serve the
phone a changed page that reads the key. Signing still stops a listener
who only watches, and the page keeps the key only in memory on a non-
Tailscale address (another device can hold that address on another
network, and would share its storage).
*/

const (
	// phoneSkew is how far a request's clock may be from this Mac's.
	phoneSkew = 60 * time.Second
	// phoneBodyLimit caps a request body: an answer or a message.
	phoneBodyLimit = 64 << 10
)

// phoneConfig is what survives a restart: whether the page is on, the
// port (so the phone's bookmark keeps working) and the pairing key.
type phoneConfig struct {
	On bool `json:"on"`
	// Room is this Mac's room on the relay; a new one comes with a new
	// pairing key.
	Room string `json:"room"`
	// Tailscale also serves the page directly on this Mac's Tailscale
	// addresses, without the relay. WiFi does the same on the local
	// network.
	Tailscale bool   `json:"tailscale"`
	WiFi      bool   `json:"wifi"`
	Port      int    `json:"port"`
	Token     string `json:"token"`
	// VAPIDPublic and VAPIDPrivate sign this Mac's push messages; Subs are
	// the phones that asked for them.
	VAPIDPublic  string     `json:"vapidPublic,omitempty"`
	VAPIDPrivate string     `json:"vapidPrivate,omitempty"`
	Subs         []phoneSub `json:"subs,omitempty"`
}

func phonePath() string { return filepath.Join(appDir(), "phone.json") }

func loadPhone() phoneConfig {
	var c phoneConfig
	if b, err := os.ReadFile(phonePath()); err == nil {
		_ = json.Unmarshal(b, &c)
	}
	return c
}

func savePhone(c phoneConfig) error {
	b, _ := json.MarshalIndent(c, "", "  ")
	if err := os.MkdirAll(appDir(), 0o700); err != nil {
		return err
	}
	tmp := phonePath() + ".tmp"
	if err := os.WriteFile(tmp, append(b, '\n'), 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, phonePath())
}

func newPhoneToken() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

// PhoneStatus is what Settings shows about the phone page.
type PhoneStatus struct {
	On        bool `json:"on"`
	Tailscale bool `json:"tailscale"`
	WiFi      bool `json:"wifi"`
	// Relay is true while this Mac is connected to the relay.
	Relay bool       `json:"relay"`
	Links []PhoneURL `json:"links"`
	Error string     `json:"error,omitempty"`
	// HTTPS is the Mac's tailnet name when the page is served over https
	// (needed for notifications); NoHTTPS says why it isn't.
	HTTPS   string `json:"https,omitempty"`
	NoHTTPS string `json:"noHttps,omitempty"`
	// Notified is how many phones get notifications.
	Notified int `json:"notified"`
}

// PhoneURL is one address the phone can open, with its QR code.
type PhoneURL struct {
	Label string `json:"label"` // "Anywhere", "Tailscale" or "Wi-Fi"
	URL   string `json:"url"`   // carries the pairing key: show it only as a QR code
	Host  string `json:"host"`  // the address without the key, safe to print
	QR    string `json:"qr"`    // an SVG data URI
}

// phoneServer is the running page.
type phoneServer struct {
	srv  *http.Server
	lns  []net.Listener
	port int
	wifi bool
	// tsAddrs are this Mac's Tailscale addresses, the only ones the page
	// answers on while Wi-Fi is off.
	tsAddrs []net.IP
	token   string
	// cert is set when Tailscale issued one: the Tailscale listeners then
	// speak https at cert.name. noTLS says why not.
	cert  *tlsCert
	noTLS string
	done  chan struct{}
	// repair restarts the relay connection after the pairing changes.
	repair chan struct{}
	room   string
	ts     bool

	mu        sync.Mutex
	nonces    map[string]time.Time
	subs      []phoneSub
	vapidPub  string
	vapidPriv string
	relayOn   bool
}

func (p *phoneServer) setRelay(on bool) {
	p.mu.Lock()
	p.relayOn = on
	p.mu.Unlock()
}

// PhoneStatus reports whether the page is on and where to open it.
func (a *App) PhoneStatus() PhoneStatus {
	a.mu.Lock()
	p := a.phone
	a.mu.Unlock()
	if p == nil {
		c := loadPhone()
		return PhoneStatus{Tailscale: c.Tailscale, WiFi: c.WiFi, Links: []PhoneURL{}}
	}
	p.mu.Lock()
	room, relayOn, n := p.room, p.relayOn, len(p.subs)
	p.mu.Unlock()
	u := relayURL() + "/#r=" + url.QueryEscape(room) + "&k=" + url.QueryEscape(p.key())
	links := []PhoneURL{{Label: "Anywhere", URL: u, Host: relayURL(), QR: qrSVG(u)}}
	if p.port != 0 {
		links = append(links, phoneLinks(p.port, p.key(), p.wifi, p.tsAddrs, p.tlsName())...)
	}
	return PhoneStatus{On: true, Tailscale: p.ts, WiFi: p.wifi, Relay: relayOn, Links: links, HTTPS: p.tlsName(), NoHTTPS: p.noTLS, Notified: n}
}

func (p *phoneServer) tlsName() string {
	if p.cert == nil {
		return ""
	}
	return p.cert.name
}

func (p *phoneServer) key() string {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.token
}

// SetPhone switches the phone page on or off.
func (a *App) SetPhone(on bool) (PhoneStatus, error) {
	c := loadPhone()
	c.On = on
	if !on {
		a.stopPhone()
		return a.PhoneStatus(), savePhone(c)
	}
	if err := a.startPhone(&c); err != nil {
		return a.PhoneStatus(), err
	}
	return a.PhoneStatus(), savePhone(c)
}

// SetPhoneTailscale also serves the page directly on this Mac's Tailscale
// addresses (true), besides the relay. It restarts the page if it is on.
func (a *App) SetPhoneTailscale(on bool) (PhoneStatus, error) {
	c := loadPhone()
	c.Tailscale = on
	if c.On {
		if err := a.startPhone(&c); err != nil {
			return a.PhoneStatus(), err
		}
	}
	return a.PhoneStatus(), savePhone(c)
}

// SetPhoneWiFi also serves the page on the local network (true), or only
// over Tailscale. It restarts the page if it is on.
func (a *App) SetPhoneWiFi(on bool) (PhoneStatus, error) {
	c := loadPhone()
	c.WiFi = on
	if c.On {
		if err := a.startPhone(&c); err != nil {
			return a.PhoneStatus(), err
		}
	}
	return a.PhoneStatus(), savePhone(c)
}

// ForgetPhone makes a new pairing key: phones paired before can no longer
// do anything until they scan the new code.
func (a *App) ForgetPhone() (PhoneStatus, error) {
	c := loadPhone()
	c.Token = newPhoneToken()
	c.Room = newRoom()
	c.Subs = nil // an unpaired phone stops getting notifications too
	if err := savePhone(c); err != nil {
		return a.PhoneStatus(), err
	}
	a.mu.Lock()
	p := a.phone
	a.mu.Unlock()
	if p != nil {
		p.mu.Lock()
		p.token = c.Token
		p.room = c.Room
		p.subs = nil
		p.mu.Unlock()
		select {
		case p.repair <- struct{}{}:
		default:
		}
	}
	return a.PhoneStatus(), nil
}

// startPhone listens on the saved port, or a new one if it is taken, and
// fills in the key and port it used.
func (a *App) startPhone(c *phoneConfig) error {
	a.stopPhone()
	if c.Token == "" {
		c.Token = newPhoneToken()
	}
	if c.Room == "" {
		c.Room = newRoom()
	}
	if err := vapidKeys(c); err != nil {
		return err
	}
	// The relay always; direct addresses only when asked for: Tailscale's
	// (https when Tailscale issues a cert) and the local network's.
	var ts []net.IP
	var hosts []string
	if c.Tailscale {
		ts = tailscaleAddrs()
		if len(ts) == 0 {
			return errors.New("Tailscale isn’t connected on this Mac: connect it, or switch off Also over Tailscale")
		}
		for _, ip := range ts {
			hosts = append(hosts, ip.String())
		}
	}
	nTS := len(hosts)
	if c.WiFi {
		for _, ip := range phoneAddrs() {
			hosts = append(hosts, ip.String())
		}
		hosts = append(hosts, extraPhoneHosts...)
	}
	var lns []net.Listener
	port := 0
	if len(hosts) > 0 {
		var err error
		lns, port, err = listenAll(hosts, c.Port)
		if err != nil && c.Port != 0 {
			lns, port, err = listenAll(hosts, 0)
		}
		if err != nil {
			return fmt.Errorf("the phone page could not listen: %w", err)
		}
		c.Port = port
	}
	p := &phoneServer{lns: lns, port: port, wifi: c.WiFi, ts: c.Tailscale, tsAddrs: ts, token: c.Token, nonces: map[string]time.Time{},
		done: make(chan struct{}), repair: make(chan struct{}, 1), room: c.Room, subs: c.Subs, vapidPub: c.VAPIDPublic, vapidPriv: c.VAPIDPrivate}
	if nTS > 0 {
		if cert, err := tailnetCert(); err == nil {
			p.cert = cert
			for i := range nTS {
				lns[i] = tls.NewListener(lns[i], cert.config())
			}
		} else {
			p.noTLS = err.Error()
		}
	}
	p.srv = &http.Server{Handler: a.phoneHandler(p), ReadHeaderTimeout: 10 * time.Second}
	a.mu.Lock()
	a.phone = p
	a.mu.Unlock()
	go func() { defer guard("phone notifications", nil); a.watchQuestions(p, 15*time.Second) }()
	go func() { defer guard("phone relay", nil); a.runRelay(p, p.srv.Handler) }()
	if p.cert != nil {
		go func() {
			defer guard("phone certificate", nil)
			t := time.NewTicker(24 * time.Hour)
			defer t.Stop()
			for {
				select {
				case <-p.done:
					return
				case <-t.C:
					if err := p.cert.renew(); err != nil {
						log.Printf("phone page: %v", err)
					}
				}
			}
		}()
	}
	for _, ln := range lns {
		go func() {
			defer guard("phone page", nil)
			if err := p.srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
				log.Printf("phone page: %v", err)
			}
		}()
	}
	log.Printf("phone page on (relay; tailscale %v, wifi %v, port %d)", c.Tailscale, c.WiFi, port)
	return nil
}

// extraPhoneHosts are listened on too while Wi-Fi is allowed (tests use
// the loopback address).
var extraPhoneHosts []string

// listenAll listens on the same port on every host; port 0 picks one.
func listenAll(hosts []string, port int) ([]net.Listener, int, error) {
	var lns []net.Listener
	for _, h := range hosts {
		ln, err := net.Listen("tcp", net.JoinHostPort(h, strconv.Itoa(port)))
		if err != nil {
			for _, l := range lns {
				_ = l.Close()
			}
			return nil, 0, err
		}
		port = ln.Addr().(*net.TCPAddr).Port
		lns = append(lns, ln)
	}
	return lns, port, nil
}

func (a *App) stopPhone() {
	a.mu.Lock()
	p := a.phone
	a.phone = nil
	a.mu.Unlock()
	if p != nil {
		close(p.done)
		for _, ln := range p.lns {
			_ = ln.Close()
		}
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = p.srv.Shutdown(ctx)
	}
}

// phoneLinks lists the addresses a phone can reach this Mac on: its local
// network and Tailscale.
func phoneLinks(port int, token string, wifi bool, ts []net.IP, tlsName string) []PhoneURL {
	out := []PhoneURL{}
	if tlsName != "" {
		// With a certificate, Tailscale is reached by name, over https.
		host := net.JoinHostPort(tlsName, strconv.Itoa(port))
		u := "https://" + host + "/#k=" + url.QueryEscape(token)
		out = append(out, PhoneURL{Label: "Tailscale", URL: u, Host: "https://" + host, QR: qrSVG(u)})
		ts = nil
	}
	addrs := ts
	if wifi {
		addrs = append(phoneAddrs(), ts...)
	}
	isTS := func(ip net.IP) bool { return hasIP(ts, ip) }
	seen := map[string]bool{}
	for _, ip := range addrs {
		if seen[ip.String()] {
			continue
		}
		seen[ip.String()] = true
		label := "Wi-Fi"
		if isTS(ip) {
			label = "Tailscale"
		} else if tailscale.Contains(ip) && tlsName != "" {
			continue // a Tailscale address, already offered by name
		}
		host := net.JoinHostPort(ip.String(), strconv.Itoa(port))
		u := "http://" + host + "/#k=" + url.QueryEscape(token)
		out = append(out, PhoneURL{Label: label, URL: u, Host: "http://" + host, QR: qrSVG(u)})
	}
	return out
}

func hasIP(list []net.IP, ip net.IP) bool {
	for _, x := range list {
		if x.Equal(ip) {
			return true
		}
	}
	return false
}

// tailscaleAddrs is this Mac's own Tailscale IPv4 addresses. The range
// alone isn't enough: 100.64.0.0/10 is carrier-grade NAT space, and a
// phone hotspot or an ISP can hand it out on an ordinary network. So ask
// Tailscale itself, and without its CLI trust only tunnel (utun)
// interfaces in that range.
func tailscaleAddrs() []net.IP {
	for _, bin := range []string{"tailscale", "/Applications/Tailscale.app/Contents/MacOS/Tailscale"} {
		path, err := exec.LookPath(bin)
		if err != nil {
			continue
		}
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		out, err := exec.CommandContext(ctx, path, "ip", "-4").Output()
		cancel()
		if err != nil {
			continue
		}
		var ips []net.IP
		for _, f := range strings.Fields(string(out)) {
			if ip := net.ParseIP(f).To4(); ip != nil && tailscale.Contains(ip) {
				ips = append(ips, ip)
			}
		}
		if len(ips) > 0 {
			return ips
		}
	}
	var ips []net.IP
	ifs, _ := net.Interfaces()
	for _, i := range ifs {
		if i.Flags&net.FlagUp == 0 || !strings.HasPrefix(i.Name, "utun") {
			continue
		}
		addrs, _ := i.Addrs()
		for _, ad := range addrs {
			if n, ok := ad.(*net.IPNet); ok && n.IP.To4() != nil && tailscale.Contains(n.IP) {
				ips = append(ips, n.IP.To4())
			}
		}
	}
	return ips
}

// tailscale is the address range Tailscale hands out (CGNAT space).
var tailscale = &net.IPNet{IP: net.IPv4(100, 64, 0, 0), Mask: net.CIDRMask(10, 32)}

// phoneAddrs is this Mac's local network IPv4 addresses.
func phoneAddrs() []net.IP {
	var lan []net.IP
	ifs, _ := net.Interfaces()
	for _, i := range ifs {
		if i.Flags&net.FlagUp == 0 || i.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := i.Addrs()
		for _, ad := range addrs {
			n, ok := ad.(*net.IPNet)
			if !ok {
				continue
			}
			ip := n.IP.To4()
			switch {
			case ip == nil:
			case ip.IsPrivate() && !strings.HasPrefix(i.Name, "bridge") && !strings.HasPrefix(i.Name, "vmnet"):
				lan = append(lan, ip)
			}
		}
	}
	return lan
}

// qrSVG draws a QR code as an SVG data URI, with the quiet zone readers
// need.
func qrSVG(text string) string {
	code, err := qr.Encode(text, qr.M)
	if err != nil {
		return ""
	}
	const quiet = 4
	n := code.Size + 2*quiet
	var b strings.Builder
	fmt.Fprintf(&b, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" shape-rendering="crispEdges"><rect width="%d" height="%d" fill="#fff"/><path fill="#000" d="`, n, n, n, n)
	for y := 0; y < code.Size; y++ {
		for x := 0; x < code.Size; x++ {
			if code.Black(x, y) {
				fmt.Fprintf(&b, "M%d %dh1v1h-1z", x+quiet, y+quiet)
			}
		}
	}
	b.WriteString(`"/></svg>`)
	return "data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString([]byte(b.String()))
}

// phoneSign is the signature the page sends: HMAC-SHA256 with the pairing
// key over method, path with query, time (Unix ms), nonce and the body's
// SHA-256, one per line.
func phoneSign(token, method, path, at, nonce string, body []byte) string {
	sum := sha256.Sum256(body)
	m := hmac.New(sha256.New, []byte(token))
	fmt.Fprintf(m, "%s\n%s\n%s\n%s\n%s", method, path, at, nonce, hex.EncodeToString(sum[:]))
	return hex.EncodeToString(m.Sum(nil))
}

var errPhoneAuth = errors.New("this phone isn’t paired: scan the code in Tiny Systems › Settings again")

// verify checks a request's signature, time and nonce.
func (p *phoneServer) verify(r *http.Request, body []byte, now time.Time) error {
	at, nonce, sig := r.Header.Get("X-Tiny-Time"), r.Header.Get("X-Tiny-Nonce"), r.Header.Get("X-Tiny-Sig")
	ms, err := strconv.ParseInt(at, 10, 64)
	if err != nil || len(nonce) < 16 || len(nonce) > 64 || sig == "" {
		return errPhoneAuth
	}
	if d := now.Sub(time.UnixMilli(ms)); d > phoneSkew || d < -phoneSkew {
		return errors.New("this phone’s clock is more than a minute off this Mac’s")
	}
	want := phoneSign(p.key(), r.Method, r.URL.RequestURI(), at, nonce, body)
	if !hmac.Equal([]byte(want), []byte(sig)) {
		return errPhoneAuth
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	for n, t := range p.nonces {
		if now.Sub(t) > 2*phoneSkew {
			delete(p.nonces, n)
		}
	}
	if _, seen := p.nonces[nonce]; seen {
		return errPhoneAuth
	}
	p.nonces[nonce] = now
	return nil
}

// phoneGarden is one garden on the phone: its helpers and what waits.
type phoneGarden struct {
	Target Target   `json:"target"`
	Rows   []Row    `json:"rows"`
	Loose  []Asking `json:"loose"`
	Error  string   `json:"error,omitempty"`
}

func (a *App) phoneHandler(p *phoneServer) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, _ *http.Request) {
		b, _ := phonepage.FS.ReadFile("index.html")
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Content-Security-Policy", phonepage.CSP)
		w.Header().Set("Referrer-Policy", "no-referrer")
		_, _ = w.Write(b)
	})
	static := func(path, file, ctype string) {
		mux.HandleFunc("GET "+path, func(w http.ResponseWriter, _ *http.Request) {
			b, _ := phonepage.FS.ReadFile(file)
			w.Header().Set("Content-Type", ctype)
			w.Header().Set("Cache-Control", "no-cache")
			_, _ = w.Write(b)
		})
	}
	static("/sw.js", "sw.js", "text/javascript; charset=utf-8")
	static("/icon.png", "icon.png", "image/png")
	mux.HandleFunc("GET /manifest.webmanifest", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/manifest+json")
		_, _ = w.Write([]byte(phonepage.Manifest))
	})
	api := func(method, path string, h func(body []byte, r *http.Request) (any, error)) {
		mux.HandleFunc(method+" "+path, func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			body, err := io.ReadAll(io.LimitReader(r.Body, phoneBodyLimit+1))
			if err == nil && len(body) > phoneBodyLimit {
				err = errors.New("that’s too long to send")
			}
			if err == nil {
				if err = p.verify(r, body, time.Now()); err != nil {
					log.Printf("phone page: refused %s %s from %s", r.Method, r.URL.Path, r.RemoteAddr)
					w.WriteHeader(http.StatusUnauthorized)
					_ = json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
					return
				}
			}
			var out any
			if err == nil {
				out, err = h(body, r)
			}
			if err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]string{"error": plainError(err)})
				return
			}
			_ = json.NewEncoder(w).Encode(out)
		})
	}
	api("GET", "/api/push/key", func([]byte, *http.Request) (any, error) {
		p.mu.Lock()
		defer p.mu.Unlock()
		return map[string]string{"key": p.vapidPub}, nil
	})
	api("POST", "/api/push/subscribe", func(body []byte, r *http.Request) (any, error) {
		if r.TLS == nil && !relayed(r) {
			return nil, errors.New("notifications need the https address: scan the code again")
		}
		var sub webpush.Subscription
		if err := json.Unmarshal(body, &sub); err != nil {
			return nil, err
		}
		if err := a.addSub(p, sub); err != nil {
			return nil, err
		}
		go a.sendPushTo(p, sub, pushMsg{Title: "Notifications are on", Body: "You’ll hear from Tiny Systems when a helper needs you.", Tag: "tiny-on"})
		return map[string]bool{"ok": true}, nil
	})
	api("POST", "/api/push/unsubscribe", func(body []byte, _ *http.Request) (any, error) {
		var req struct{ Endpoint string }
		if err := json.Unmarshal(body, &req); err != nil {
			return nil, err
		}
		a.removeSub(p, req.Endpoint)
		return map[string]bool{"ok": true}, nil
	})
	api("GET", "/api/fleet", func([]byte, *http.Request) (any, error) { return a.phoneFleet(), nil })
	api("GET", "/api/conversation", func(_ []byte, r *http.Request) (any, error) {
		t, err := a.phoneTarget(r.URL.Query().Get("context"), r.URL.Query().Get("namespace"))
		if err != nil {
			return nil, err
		}
		msgs, err := a.Conversation(t, r.URL.Query().Get("session"))
		if msgs == nil {
			msgs = []Message{}
		}
		return msgs, err
	})
	api("POST", "/api/answer", func(body []byte, _ *http.Request) (any, error) {
		var req struct {
			Context, Namespace, Question, Answer string
		}
		if err := json.Unmarshal(body, &req); err != nil {
			return nil, err
		}
		return map[string]bool{"ok": true}, a.phoneAnswer(req.Context, req.Namespace, req.Question, req.Answer)
	})
	api("POST", "/api/message", func(body []byte, _ *http.Request) (any, error) {
		var req struct {
			Context, Namespace, Session, Text string
		}
		if err := json.Unmarshal(body, &req); err != nil {
			return nil, err
		}
		if strings.TrimSpace(req.Text) == "" {
			return nil, errors.New("write a message first")
		}
		t, err := a.phoneTarget(req.Context, req.Namespace)
		if err != nil {
			return nil, err
		}
		return map[string]bool{"ok": true}, a.SendMessage(t, req.Session, req.Text)
	})
	// Bound to Tailscale addresses only when Wi-Fi is off; this refuses
	// anything that still arrives another way.
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !p.wifi && !relayed(r) {
			ad, _ := r.Context().Value(http.LocalAddrContextKey).(*net.TCPAddr)
			if ad == nil || !hasIP(p.tsAddrs, ad.IP) {
				http.Error(w, "the phone page answers over Tailscale only", http.StatusForbidden)
				return
			}
		}
		mux.ServeHTTP(w, r)
	})
}

// phoneTarget finds a garden the app knows. The phone names one; it can't
// reach anything else this Mac's kubeconfig has.
func (a *App) phoneTarget(ctx, ns string) (Target, error) {
	for _, t := range a.Targets() {
		if t.Context == ctx && t.Namespace == ns {
			return t, nil
		}
	}
	return Target{}, errors.New("that garden isn’t in Tiny Systems on this Mac")
}

// phoneFleet reads every garden at once.
func (a *App) phoneFleet() []phoneGarden {
	ts := a.Targets()
	out := make([]phoneGarden, len(ts))
	var wg sync.WaitGroup
	for i, t := range ts {
		wg.Add(1)
		go func() {
			defer wg.Done()
			defer guard("phone fleet", nil)
			f := a.Fleet(t)
			out[i] = phoneGarden{Target: t, Rows: f.Rows, Loose: f.Loose}
			if f.ErrorText != "" {
				out[i].Error = plainError(errors.New(f.ErrorText))
			}
			if out[i].Rows == nil {
				out[i].Rows = []Row{}
			}
			if out[i].Loose == nil {
				out[i].Loose = []Asking{}
			}
		}()
	}
	wg.Wait()
	return out
}

// phoneAnswer answers a question by name. What it is (an idle card, a
// permission request) comes from a fresh read of the garden, never from
// the phone, so the phone can't dress one kind up as another.
func (a *App) phoneAnswer(ctx, ns, question, answer string) error {
	t, err := a.phoneTarget(ctx, ns)
	if err != nil {
		return err
	}
	f := a.Fleet(t)
	if f.ErrorText != "" {
		return errors.New(f.ErrorText)
	}
	var q *Asking
	for _, r := range f.Rows {
		if r.Question != nil && r.Question.Name == question {
			q = r.Question
		}
	}
	for i := range f.Loose {
		if f.Loose[i].Name == question {
			q = &f.Loose[i]
		}
	}
	if q == nil {
		return errors.New("that question was already answered")
	}
	if strings.TrimSpace(answer) == "" {
		return errors.New("write an answer first")
	}
	if isDemo(t) {
		return nil
	}
	return a.Answer(t, *q, answer)
}
