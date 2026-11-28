package main

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"embed"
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
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"rsc.io/qr"
)

/*
The phone page: helpers' questions and permission requests, answered from
a phone. The Mac serves it, not the garden, so an answer runs with this
Mac's own kube access exactly as a click in the window does; tiny's gate
(your credentials carry out what you allow) stays whole.

It is off until switched on in Settings, and it listens on this Mac's
network while on. Pairing is a QR code holding a random key in the URL's
fragment, which browsers never send. The key itself never crosses the
network either: every request is signed with it (HMAC-SHA256 over the
method, path, time, a one-use nonce and the body), so someone on the same
Wi-Fi can read what the page shows but cannot answer, approve or message
for you, or replay a request they saw. Over Tailscale the traffic is
encrypted too.
*/

//go:embed frontend/phone/index.html
var phoneFS embed.FS

const (
	// phoneSkew is how far a request's clock may be from this Mac's.
	phoneSkew = 60 * time.Second
	// phoneBodyLimit caps a request body: an answer or a message.
	phoneBodyLimit = 64 << 10
)

// phoneConfig is what survives a restart: whether the page is on, the
// port (so the phone's bookmark keeps working) and the pairing key.
type phoneConfig struct {
	On    bool   `json:"on"`
	Port  int    `json:"port"`
	Token string `json:"token"`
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
	On    bool       `json:"on"`
	Links []PhoneURL `json:"links"`
	Error string     `json:"error,omitempty"`
}

// PhoneURL is one address the phone can open, with its QR code.
type PhoneURL struct {
	Label string `json:"label"` // "Wi-Fi" or "Tailscale"
	URL   string `json:"url"`   // carries the pairing key: show it only as a QR code
	Host  string `json:"host"`  // the address without the key, safe to print
	QR    string `json:"qr"`    // an SVG data URI
}

// phoneServer is the running page.
type phoneServer struct {
	srv   *http.Server
	port  int
	token string

	mu     sync.Mutex
	nonces map[string]time.Time
}

// PhoneStatus reports whether the page is on and where to open it.
func (a *App) PhoneStatus() PhoneStatus {
	a.mu.Lock()
	p := a.phone
	a.mu.Unlock()
	if p == nil {
		return PhoneStatus{Links: []PhoneURL{}}
	}
	return PhoneStatus{On: true, Links: phoneLinks(p.port, p.key())}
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

// ForgetPhone makes a new pairing key: phones paired before can no longer
// do anything until they scan the new code.
func (a *App) ForgetPhone() (PhoneStatus, error) {
	c := loadPhone()
	c.Token = newPhoneToken()
	if err := savePhone(c); err != nil {
		return a.PhoneStatus(), err
	}
	a.mu.Lock()
	p := a.phone
	a.mu.Unlock()
	if p != nil {
		p.mu.Lock()
		p.token = c.Token
		p.mu.Unlock()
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
	ln, err := net.Listen("tcp", fmt.Sprintf(":%d", c.Port))
	if err != nil && c.Port != 0 {
		ln, err = net.Listen("tcp", ":0")
	}
	if err != nil {
		return fmt.Errorf("the phone page could not listen: %w", err)
	}
	c.Port = ln.Addr().(*net.TCPAddr).Port
	p := &phoneServer{port: c.Port, token: c.Token, nonces: map[string]time.Time{}}
	p.srv = &http.Server{Handler: a.phoneHandler(p), ReadHeaderTimeout: 10 * time.Second}
	a.mu.Lock()
	a.phone = p
	a.mu.Unlock()
	go func() {
		defer guard("phone page", nil)
		if err := p.srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Printf("phone page: %v", err)
		}
	}()
	log.Printf("phone page listening on port %d", c.Port)
	return nil
}

func (a *App) stopPhone() {
	a.mu.Lock()
	p := a.phone
	a.phone = nil
	a.mu.Unlock()
	if p != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = p.srv.Shutdown(ctx)
	}
}

// phoneLinks lists the addresses a phone can reach this Mac on: its local
// network and Tailscale.
func phoneLinks(port int, token string) []PhoneURL {
	out := []PhoneURL{}
	for _, ip := range phoneAddrs() {
		label := "Wi-Fi"
		if tailscale.Contains(ip) {
			label = "Tailscale"
		}
		host := net.JoinHostPort(ip.String(), strconv.Itoa(port))
		u := "http://" + host + "/#k=" + url.QueryEscape(token)
		out = append(out, PhoneURL{Label: label, URL: u, Host: "http://" + host, QR: qrSVG(u)})
	}
	return out
}

// tailscale is the address range Tailscale hands out (CGNAT space).
var tailscale = &net.IPNet{IP: net.IPv4(100, 64, 0, 0), Mask: net.CIDRMask(10, 32)}

// phoneAddrs is this Mac's private IPv4 addresses, local network first.
func phoneAddrs() []net.IP {
	var lan, ts []net.IP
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
			case tailscale.Contains(ip):
				ts = append(ts, ip)
			case ip.IsPrivate() && !strings.HasPrefix(i.Name, "bridge") && !strings.HasPrefix(i.Name, "vmnet"):
				lan = append(lan, ip)
			}
		}
	}
	return append(lan, ts...)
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
		b, _ := phoneFS.ReadFile("frontend/phone/index.html")
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
		w.Header().Set("Referrer-Policy", "no-referrer")
		_, _ = w.Write(b)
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
	return mux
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
