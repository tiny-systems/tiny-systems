package main

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync/atomic"
	"time"

	webpush "github.com/SherClockHolmes/webpush-go"
)

/*
Notifications on the phone. Browsers only allow Web Push on https pages,
so when Tailscale can issue this Mac a certificate (its HTTPS certificates
setting is on), the page is served over https at the Mac's tailnet name,
and a paired phone can subscribe.

The Mac then watches for new questions and sends each one through the
phone's push service (Apple's, Google's or Mozilla's). That is a request
out, never in. The payload is encrypted end to end to the phone (RFC 8291),
so the push service sees only that a notification was sent.
*/

// tailscaleCLI finds the tailscale command: on the PATH, or inside the
// Mac app.
func tailscaleCLI() string {
	for _, bin := range []string{"tailscale", "/Applications/Tailscale.app/Contents/MacOS/Tailscale"} {
		if p, err := exec.LookPath(bin); err == nil {
			return p
		}
	}
	return ""
}

func tailscaleRun(timeout time.Duration, args ...string) ([]byte, error) {
	bin := tailscaleCLI()
	if bin == "" {
		return nil, errors.New("tailscale isn’t installed")
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, bin, args...)
	cmd.Dir = os.TempDir()
	return cmd.Output()
}

// tailnetName is this Mac's name on the tailnet, like mac.tail1234.ts.net.
func tailnetName() (string, error) {
	out, err := tailscaleRun(5*time.Second, "status", "--json")
	if err != nil {
		return "", err
	}
	var st struct {
		Self struct{ DNSName string }
	}
	if err := json.Unmarshal(out, &st); err != nil {
		return "", err
	}
	name := strings.TrimSuffix(st.Self.DNSName, ".")
	if !strings.HasSuffix(name, ".ts.net") {
		return "", errors.New("MagicDNS is off on this tailnet")
	}
	return name, nil
}

// tlsCert holds the current certificate, swapped when it is renewed.
type tlsCert struct {
	name string
	cert atomic.Pointer[tls.Certificate]
}

// tailnetCert asks Tailscale for a certificate for this Mac's tailnet
// name. It fails, with the reason in words, when the tailnet's HTTPS
// certificates setting is off.
func tailnetCert() (*tlsCert, error) {
	name, err := tailnetName()
	if err != nil {
		return nil, err
	}
	c := &tlsCert{name: name}
	return c, c.renew()
}

func (c *tlsCert) renew() error {
	dir := filepath.Join(appDir(), "tls")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	crt, key := filepath.Join(dir, "phone.crt"), filepath.Join(dir, "phone.key")
	if _, err := tailscaleRun(90*time.Second, "cert", "--cert-file", crt, "--key-file", key, c.name); err != nil {
		var ee *exec.ExitError
		if errors.As(err, &ee) && len(ee.Stderr) > 0 {
			log.Printf("tailscale cert: %s", strings.TrimSpace(string(ee.Stderr)))
		}
		return errors.New("Tailscale didn’t issue a certificate: turn on HTTPS certificates in the Tailscale admin console (DNS page)")
	}
	pair, err := tls.LoadX509KeyPair(crt, key)
	if err != nil {
		return err
	}
	c.cert.Store(&pair)
	return nil
}

func (c *tlsCert) config() *tls.Config {
	return &tls.Config{
		MinVersion:     tls.VersionTLS12,
		GetCertificate: func(*tls.ClientHelloInfo) (*tls.Certificate, error) { return c.cert.Load(), nil },
	}
}

// phoneSub is one phone's push subscription.
type phoneSub struct {
	Sub   webpush.Subscription `json:"sub"`
	Added time.Time            `json:"added"`
}

// pushHosts are the push services a subscription may point at. The Mac
// sends to whatever endpoint the phone gives, so only these are accepted.
var pushHosts = []string{"push.apple.com", "fcm.googleapis.com", "android.googleapis.com", "push.services.mozilla.com", "notify.windows.com"}

func checkEndpoint(raw string) error {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.User != nil || (u.Port() != "" && u.Port() != "443") {
		return errors.New("that isn’t a push service address")
	}
	h := strings.ToLower(u.Hostname())
	for _, s := range pushHosts {
		if h == s || strings.HasSuffix(h, "."+s) {
			return nil
		}
	}
	return fmt.Errorf("%s isn’t a push service this Mac sends to", h)
}

// pushMsg is what the service worker shows.
type pushMsg struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	Tag   string `json:"tag"`
}

// vapidKeys returns the Mac's push signing keys, making them once.
func vapidKeys(c *phoneConfig) error {
	if c.VAPIDPublic != "" && c.VAPIDPrivate != "" {
		return nil
	}
	priv, pub, err := webpush.GenerateVAPIDKeys()
	if err != nil {
		return err
	}
	c.VAPIDPrivate, c.VAPIDPublic = priv, pub
	return nil
}

// sendPush delivers one notification to every subscribed phone.
func (a *App) sendPush(p *phoneServer, m pushMsg) {
	p.mu.Lock()
	subs := append([]phoneSub(nil), p.subs...)
	p.mu.Unlock()
	a.deliver(p, subs, m)
}

// sendPushTo delivers one notification to one phone.
func (a *App) sendPushTo(p *phoneServer, s webpush.Subscription, m pushMsg) {
	a.deliver(p, []phoneSub{{Sub: s}}, m)
}

// deliver sends m to subs, dropping subscriptions the push service says
// are gone.
func (a *App) deliver(p *phoneServer, subs []phoneSub, m pushMsg) {
	defer guard("phone push", nil)
	b, _ := json.Marshal(m)
	p.mu.Lock()
	pub, priv := p.vapidPub, p.vapidPriv
	p.mu.Unlock()
	var gone []string
	for _, s := range subs {
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		res, err := webpush.SendNotificationWithContext(ctx, b, &s.Sub, &webpush.Options{
			Subscriber: "https://tinysystems.io", VAPIDPublicKey: pub, VAPIDPrivateKey: priv,
			TTL: 3600, Urgency: webpush.UrgencyHigh, Topic: topicOf(m.Tag),
		})
		cancel()
		if err != nil {
			log.Printf("phone push: %v", err)
			continue
		}
		_ = res.Body.Close()
		if res.StatusCode == http.StatusNotFound || res.StatusCode == http.StatusGone {
			gone = append(gone, s.Sub.Endpoint)
		} else if res.StatusCode >= 300 {
			log.Printf("phone push: the push service answered %d", res.StatusCode)
		}
	}
	for _, e := range gone {
		a.removeSub(p, e)
	}
}

// topicOf makes a Topic header (at most 32 URL-safe characters) so a
// newer push for the same question replaces an undelivered older one.
func topicOf(tag string) string {
	var b strings.Builder
	for _, r := range tag {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' {
			b.WriteRune(r)
		}
		if b.Len() == 32 {
			break
		}
	}
	return b.String()
}

func (a *App) addSub(p *phoneServer, s webpush.Subscription) error {
	if err := checkEndpoint(s.Endpoint); err != nil {
		return err
	}
	if s.Keys.Auth == "" || s.Keys.P256dh == "" {
		return errors.New("the subscription has no keys")
	}
	p.mu.Lock()
	keep := p.subs[:0]
	for _, x := range p.subs {
		if x.Sub.Endpoint != s.Endpoint {
			keep = append(keep, x)
		}
	}
	p.subs = append(keep, phoneSub{Sub: s, Added: time.Now()})
	subs := append([]phoneSub(nil), p.subs...)
	p.mu.Unlock()
	c := loadPhone()
	c.Subs = subs
	return savePhone(c)
}

func (a *App) removeSub(p *phoneServer, endpoint string) {
	p.mu.Lock()
	keep := p.subs[:0]
	for _, x := range p.subs {
		if x.Sub.Endpoint != endpoint {
			keep = append(keep, x)
		}
	}
	p.subs = keep
	subs := append([]phoneSub(nil), p.subs...)
	p.mu.Unlock()
	c := loadPhone()
	c.Subs = subs
	_ = savePhone(c)
}

// watchQuestions pushes each new question while anyone is subscribed.
// The first read only learns what's already waiting.
func (a *App) watchQuestions(p *phoneServer, every time.Duration) {
	seen := map[string]bool{}
	first := true
	t := time.NewTicker(every)
	defer t.Stop()
	for {
		p.mu.Lock()
		n := len(p.subs)
		p.mu.Unlock()
		if n > 0 || first {
			for _, m := range newQuestions(a.phoneFleet(), seen, first) {
				a.sendPush(p, m)
			}
			first = false
		}
		select {
		case <-p.done:
			return
		case <-t.C:
		}
	}
}

// newQuestions returns a notification for each question not in seen, and
// records them; on the first read it only records.
func newQuestions(gardens []phoneGarden, seen map[string]bool, first bool) []pushMsg {
	var out []pushMsg
	now := map[string]bool{}
	add := func(g phoneGarden, q *Asking, who string) {
		id := g.Target.Context + "/" + g.Target.Namespace + "/" + q.Name
		now[id] = true
		if seen[id] || first {
			return
		}
		body := q.Text
		switch {
		case q.Idle:
			body = "Finished its turn and is waiting for you."
		case q.Action != nil:
			body = "Asks permission: " + q.Action.Type
			if q.Text != "" {
				body = q.Text
			}
		}
		if r := []rune(body); len(r) > 160 {
			body = string(r[:159]) + "…"
		}
		out = append(out, pushMsg{Title: who + " needs you", Body: body, Tag: q.Name})
	}
	for _, g := range gardens {
		for _, r := range g.Rows {
			if r.Question != nil {
				who := r.Title
				if who == "" {
					who = "A helper"
				}
				add(g, r.Question, who)
			}
		}
		for i := range g.Loose {
			add(g, &g.Loose[i], "A helper")
		}
	}
	// A garden that couldn't be read keeps what it had: its questions
	// would otherwise come back as new and push twice.
	var unread []string
	for _, g := range gardens {
		if g.Error != "" {
			unread = append(unread, g.Target.Context+"/"+g.Target.Namespace+"/")
		}
	}
	for id := range seen {
		if now[id] {
			continue
		}
		keep := false
		for _, pre := range unread {
			keep = keep || strings.HasPrefix(id, pre)
		}
		if !keep {
			delete(seen, id)
		}
	}
	for id := range now {
		seen[id] = true
	}
	return out
}
