package main

import (
	"context"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"
)

const testPhoneKey = "k3y-for-tests-only-not-a-real-pairing-key"

// signed builds a request the phone page would send.
func signed(t *testing.T, method, path, body, key, nonce string, at time.Time) *http.Request {
	t.Helper()
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	ms := strconv.FormatInt(at.UnixMilli(), 10)
	r.Header.Set("X-Tiny-Time", ms)
	r.Header.Set("X-Tiny-Nonce", nonce)
	r.Header.Set("X-Tiny-Sig", phoneSign(key, method, path, ms, nonce, []byte(body)))
	return r
}

func TestPhoneVerify(t *testing.T) {
	p := &phoneServer{token: testPhoneKey, nonces: map[string]time.Time{}}
	now := time.Now()
	body := `{"answer":"allow"}`
	check := func(r *http.Request, b string) error { return p.verify(r, []byte(b), now) }

	if err := check(signed(t, "POST", "/api/answer", body, testPhoneKey, "nonce-0000000001", now), body); err != nil {
		t.Fatalf("good request refused: %v", err)
	}
	if check(signed(t, "POST", "/api/answer", body, testPhoneKey, "nonce-0000000001", now), body) == nil {
		t.Error("a replayed nonce must be refused")
	}
	if check(signed(t, "POST", "/api/answer", body, "another-key", "nonce-0000000002", now), body) == nil {
		t.Error("a request signed with another key must be refused")
	}
	if check(signed(t, "POST", "/api/answer", body, testPhoneKey, "nonce-0000000003", now), `{"answer":"deny"}`) == nil {
		t.Error("a changed body must be refused")
	}
	moved := signed(t, "POST", "/api/message", body, testPhoneKey, "nonce-0000000005", now)
	moved.URL.Path = "/api/answer"
	if check(moved, body) == nil {
		t.Error("a request moved to another path must be refused")
	}
	if err := check(signed(t, "POST", "/api/answer", body, testPhoneKey, "nonce-0000000006", now.Add(-2*time.Minute)), body); err == nil || !strings.Contains(err.Error(), "clock") {
		t.Errorf("an old request must be refused for its clock, got %v", err)
	}
	if check(signed(t, "POST", "/api/answer", body, testPhoneKey, "short", now), body) == nil {
		t.Error("a short nonce must be refused")
	}
}

func phoneApp(t *testing.T) (*App, http.Handler) {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	t.Setenv("TINY_DEMO", "1")
	t.Setenv("TINY_PHONE_RELAY", "http://127.0.0.1:1") // never the real relay
	a := NewApp()
	a.ctx = context.Background()
	p := &phoneServer{token: testPhoneKey, wifi: true, nonces: map[string]time.Time{}}
	return a, a.phoneHandler(p)
}

var nonceN int

func do(t *testing.T, h http.Handler, method, path, body string) (int, string) {
	t.Helper()
	nonceN++
	w := httptest.NewRecorder()
	h.ServeHTTP(w, signed(t, method, path, body, testPhoneKey, "test-nonce-"+strconv.Itoa(1e6+nonceN), time.Now()))
	b, _ := io.ReadAll(w.Result().Body)
	return w.Code, string(b)
}

func TestPhoneHandler(t *testing.T) {
	_, h := phoneApp(t)

	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", "/", nil))
	if w.Code != 200 || !strings.Contains(w.Body.String(), "Pair this phone with your Mac") || !strings.Contains(w.Header().Get("Content-Security-Policy"), "connect-src 'self'") {
		t.Fatalf("page: %d %q", w.Code, w.Header())
	}

	w = httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", "/api/fleet", nil))
	if w.Code != http.StatusUnauthorized {
		t.Errorf("unsigned fleet read: %d, want 401", w.Code)
	}

	code, body := do(t, h, "GET", "/api/fleet", "")
	var gardens []phoneGarden
	if err := json.Unmarshal([]byte(body), &gardens); code != 200 || err != nil || len(gardens) == 0 {
		t.Fatalf("fleet: %d %s", code, body)
	}
	waiting := 0
	for _, r := range gardens[0].Rows {
		if r.Question != nil {
			waiting++
		}
	}
	if waiting != 3 {
		t.Errorf("demo garden should have 3 waiting, got %d", waiting)
	}

	ans := func(q, a string) (int, string) {
		b, _ := json.Marshal(map[string]string{"context": demoContext, "namespace": "demo", "question": q, "answer": a})
		return do(t, h, "POST", "/api/answer", string(b))
	}
	if code, body := ans("q-rue", "allow"); code != 200 {
		t.Errorf("answer: %d %s", code, body)
	}
	if code, body := ans("q-nope", "allow"); code != 400 || !strings.Contains(body, "already answered") {
		t.Errorf("unknown question: %d %s", code, body)
	}
	if code, _ := ans("q-fern", "  "); code != 400 {
		t.Errorf("an empty answer must be refused, got %d", code)
	}

	b, _ := json.Marshal(map[string]string{"context": "someone-elses-cluster", "namespace": "tiny", "session": "s-x", "text": "hi"})
	if code, body := do(t, h, "POST", "/api/message", string(b)); code != 400 || !strings.Contains(body, "isn’t in Tiny Systems") {
		t.Errorf("a garden the app doesn't know: %d %s", code, body)
	}

	if code, body := do(t, h, "GET", "/api/conversation?context="+demoContext+"&namespace=demo&session=s-fern", ""); code != 200 || !strings.HasPrefix(body, "[") {
		t.Errorf("conversation: %d %s", code, body)
	}

	big := strings.Repeat("x", phoneBodyLimit+10)
	if code, _ := do(t, h, "POST", "/api/message", big); code != 400 {
		t.Errorf("an oversized body must be refused, got %d", code)
	}
}

func TestPhoneOnOff(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("TINY_PHONE_RELAY", "http://127.0.0.1:1") // never the real relay
	extraPhoneHosts = []string{"127.0.0.1"}
	t.Cleanup(func() { extraPhoneHosts = nil })
	a := NewApp()
	a.ctx = context.Background()
	if _, err := a.SetPhoneWiFi(true); err != nil { // CI has no Tailscale
		t.Fatal(err)
	}
	st, err := a.SetPhone(true)
	if err != nil || !st.On {
		t.Fatalf("on: %+v %v", st, err)
	}
	c := loadPhone()
	if !c.On || c.Port == 0 || len(c.Token) < 40 {
		t.Fatalf("saved config: on=%v port=%d key length %d", c.On, c.Port, len(c.Token))
	}
	res, err := http.Get("http://127.0.0.1:" + strconv.Itoa(c.Port) + "/")
	if err != nil || res.StatusCode != 200 {
		t.Fatalf("page not served: %v", err)
	}
	_ = res.Body.Close()
	for _, l := range st.Links {
		if strings.Contains(l.Host, c.Token) || !strings.Contains(l.URL, c.Token) || !strings.HasPrefix(l.QR, "data:image/svg+xml;base64,") {
			t.Errorf("link %s: the key belongs in the QR URL only", l.Label)
		}
	}

	old := c.Token
	if _, err := a.ForgetPhone(); err != nil || loadPhone().Token == old || a.phone.key() == old {
		t.Error("forget should replace the key, saved and live")
	}

	if st, err := a.SetPhone(false); err != nil || st.On || loadPhone().On {
		t.Errorf("off: %+v %v", st, err)
	}
	if _, err := http.Get("http://127.0.0.1:" + strconv.Itoa(c.Port) + "/"); err == nil {
		t.Error("the page should stop listening when switched off")
	}
}

func TestPhoneTailscaleOnly(t *testing.T) {
	a, _ := phoneApp(t)
	// 100.70.1.1 is in Tailscale's range but isn't this Mac's Tailscale
	// address: a hotspot handing out carrier-NAT space must not count.
	h := a.phoneHandler(&phoneServer{token: testPhoneKey, tsAddrs: []net.IP{net.ParseIP("100.101.102.103")}, nonces: map[string]time.Time{}})
	for _, ip := range []string{"192.168.1.20", "100.70.1.1", "100.101.102.103"} {
		r := httptest.NewRequest("GET", "/", nil)
		r = r.WithContext(context.WithValue(r.Context(), http.LocalAddrContextKey, &net.TCPAddr{IP: net.ParseIP(ip), Port: 4000}))
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		want := http.StatusForbidden
		if ip == "100.101.102.103" {
			want = http.StatusOK
		}
		if w.Code != want {
			t.Errorf("request to %s with Wi-Fi off: %d, want %d", ip, w.Code, want)
		}
	}
	t.Setenv("HOME", t.TempDir())
	links := phoneLinks(4000, testPhoneKey, false, []net.IP{net.ParseIP("100.101.102.103")}, "")
	if len(links) != 1 || links[0].Label != "Tailscale" || links[0].Host != "http://100.101.102.103:4000" {
		t.Errorf("Wi-Fi off should offer only the Tailscale address, got %+v", links)
	}
}

func TestPhoneLinksByName(t *testing.T) {
	links := phoneLinks(4000, testPhoneKey, false, []net.IP{net.ParseIP("100.101.102.103")}, "mac.tail1234.ts.net")
	if len(links) != 1 || links[0].Host != "https://mac.tail1234.ts.net:4000" || !strings.HasPrefix(links[0].URL, "https://mac.tail1234.ts.net:4000/#k=") {
		t.Errorf("with a certificate the phone should get the https name only, got %+v", links)
	}
}

// The phone draws a request draft from the card's request data, not its
// action params: the fleet read carries every draft, and a draft's label
// or "Don't send" answers it.
func TestPhoneFleetCarriesRequestDrafts(t *testing.T) {
	_, h := phoneApp(t)
	code, body := do(t, h, "GET", "/api/fleet", "")
	var gardens []phoneGarden
	if err := json.Unmarshal([]byte(body), &gardens); code != 200 || err != nil || len(gardens) == 0 {
		t.Fatalf("fleet: %d %s", code, body)
	}
	var q *Asking
	for _, r := range gardens[0].Rows {
		if r.Question != nil && r.Question.Name == "q-basil-draft" {
			q = r.Question
		}
	}
	if q == nil || q.Request == nil || q.Request.Suggested != "Accept" || len(q.Request.Drafts) != 2 ||
		q.Request.Drafts[1].Text != "When exactly does it ship?" {
		t.Fatalf("draft card on the phone = %+v", q)
	}
	b, _ := json.Marshal(map[string]string{"context": demoContext, "namespace": "demo", "question": "q-basil-draft", "answer": "Don't send"})
	if code, body := do(t, h, "POST", "/api/answer", string(b)); code != 200 {
		t.Fatalf("Don't send from the phone: %d %s", code, body)
	}
}
