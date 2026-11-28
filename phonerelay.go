package main

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hkdf"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"time"

	"github.com/coder/websocket"
)

/*
The phone page through phone.tinysystems.io, which works anywhere with
nothing to install. This Mac connects out to the relay and keeps the
connection; a phone's request arrives on it AES-GCM encrypted with a key
derived from the pairing key, is decrypted here and served by the same
handler the direct page uses, signature and replay checks included. The
relay only forwards ciphertext.
*/

// defaultRelay is where phones open the page. TINY_PHONE_RELAY overrides
// it (tests, a self-hosted relay).
const defaultRelay = "https://phone.tinysystems.io"

func relayURL() string {
	if u := strings.TrimRight(os.Getenv("TINY_PHONE_RELAY"), "/"); u != "" {
		return u
	}
	return defaultRelay
}

// roomFor is this Mac's room on the relay, derived from its credential
// so no one without the pairing key can claim it (the relay checks).
func roomFor(macAuth string) string {
	h := sha256.Sum256([]byte("tiny relay room\n" + macAuth))
	return base64.RawURLEncoding.EncodeToString(h[:18])
}

// relayCreds are derived from the pairing key: what the Mac and a phone
// show the relay, and the key that seals messages from it.
type relayCreds struct {
	macAuth, phoneAuth string
	aead               cipher.AEAD
}

func credsFor(token string) relayCreds {
	mac := func(label string) string {
		m := hmac.New(sha256.New, []byte(token))
		m.Write([]byte(label))
		return hex.EncodeToString(m.Sum(nil))
	}
	key, _ := hkdf.Key(sha256.New, []byte(token), nil, "tiny relay aes-gcm", 32)
	block, _ := aes.NewCipher(key)
	aead, _ := cipher.NewGCM(block)
	return relayCreds{macAuth: mac("tiny relay mac"), phoneAuth: mac("tiny relay phone"), aead: aead}
}

// Directions are bound into each message, so a message can't be bounced
// back to its sender.
const (
	toMac   = "p2m"
	toPhone = "m2p"
)

func (c relayCreds) seal(plain []byte, dir string) string {
	nonce := make([]byte, c.aead.NonceSize())
	_, _ = rand.Read(nonce)
	return base64.StdEncoding.EncodeToString(c.aead.Seal(nonce, nonce, plain, []byte(dir)))
}

func (c relayCreds) open(d, dir string) ([]byte, error) {
	b, err := base64.StdEncoding.DecodeString(d)
	n := c.aead.NonceSize()
	if err != nil || len(b) < n {
		return nil, errors.New("bad frame")
	}
	return c.aead.Open(nil, b[:n], b[n:], []byte(dir))
}

// tunnelReq and tunnelRes are the plaintext inside a frame.
// ID is random per request and comes back inside the sealed answer, so a
// recorded answer can't be passed off as the reply to a new request.
type tunnelReq struct {
	ID      string            `json:"id"`
	Method  string            `json:"method"`
	Path    string            `json:"path"`
	Headers map[string]string `json:"headers"`
	Body    string            `json:"body"`
}

type tunnelRes struct {
	ID     string `json:"id"`
	Status int    `json:"status"`
	Body   string `json:"body"`
}

type relayFrame struct {
	C   int    `json:"c,omitempty"`
	D   string `json:"d,omitempty"`
	Err string `json:"error,omitempty"`
	OK  bool   `json:"ok,omitempty"`
}

type relayedKey struct{}

// relayed reports whether a request came through the relay.
func relayed(r *http.Request) bool { v, _ := r.Context().Value(relayedKey{}).(bool); return v }

// runRelay keeps this Mac connected to the relay until the page stops,
// reconnecting with backoff, and again at once when the pairing changes.
func (a *App) runRelay(p *phoneServer, h http.Handler) {
	wait := time.Second
	for {
		start := time.Now()
		err := a.relayOnce(p, h)
		if err != nil && !errors.Is(err, context.Canceled) {
			log.Printf("phone relay: %v", err)
		}
		if time.Since(start) > time.Minute {
			wait = time.Second
		}
		select {
		case <-p.done:
			return
		case <-p.repair:
			wait = time.Second
		case <-time.After(wait):
			wait = min(wait*2, time.Minute)
		}
	}
}

func (a *App) relayOnce(p *phoneServer, h http.Handler) error {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go func() {
		select {
		case <-p.done:
		case <-p.repair:
		case <-ctx.Done():
			return
		}
		cancel()
	}()
	p.mu.Lock()
	token := p.token
	p.mu.Unlock()
	creds := credsFor(token)
	room := roomFor(creds.macAuth)

	wsURL := strings.Replace(strings.Replace(relayURL(), "https://", "wss://", 1), "http://", "ws://", 1) + "/ws"
	dctx, dcancel := context.WithTimeout(ctx, 20*time.Second)
	ws, _, err := websocket.Dial(dctx, wsURL, nil)
	dcancel()
	if err != nil {
		p.setRelay(false)
		return err
	}
	defer ws.CloseNow()
	ws.SetReadLimit(1 << 20)
	ph := sha256.Sum256([]byte(creds.phoneAuth))
	hb, _ := json.Marshal(map[string]string{"hello": "mac", "room": room, "auth": creds.macAuth, "phone": hex.EncodeToString(ph[:])})
	if err := ws.Write(ctx, websocket.MessageText, hb); err != nil {
		return err
	}
	_, b, err := ws.Read(ctx)
	var first relayFrame
	if err != nil || json.Unmarshal(b, &first) != nil || !first.OK {
		p.setRelay(false)
		if first.Err != "" {
			return errors.New("the relay refused this Mac: " + first.Err)
		}
		return errors.New("the relay didn't answer")
	}
	p.setRelay(true)
	defer p.setRelay(false)

	out := make(chan relayFrame, 32)
	go func() {
		for {
			select {
			case <-ctx.Done():
				return
			case f := <-out:
				fb, _ := json.Marshal(f)
				wctx, wc := context.WithTimeout(ctx, 30*time.Second)
				err := ws.Write(wctx, websocket.MessageText, fb)
				wc()
				if err != nil {
					cancel()
					return
				}
			}
		}
	}()
	for {
		_, b, err := ws.Read(ctx)
		if err != nil {
			return err
		}
		var f relayFrame
		if json.Unmarshal(b, &f) != nil || f.D == "" || f.C == 0 {
			continue
		}
		go func() {
			defer guard("phone relay request", nil)
			res, ok := serveTunnel(ctx, h, creds, f.D)
			if !ok {
				return // not from a paired phone: no answer at all
			}
			select {
			case out <- relayFrame{C: f.C, D: res}:
			case <-ctx.Done():
			}
		}()
	}
}

// serveTunnel opens one request, serves it with the page's handler and
// seals the answer. Anything that doesn't open with the pairing key is
// dropped without a reply.
func serveTunnel(ctx context.Context, h http.Handler, creds relayCreds, d string) (string, bool) {
	plain, err := creds.open(d, toMac)
	if err != nil {
		return "", false
	}
	var tr tunnelReq
	if json.Unmarshal(plain, &tr) != nil || !strings.HasPrefix(tr.Path, "/api/") {
		return "", false
	}
	rctx, cancel := context.WithTimeout(context.WithValue(ctx, relayedKey{}, true), time.Minute)
	defer cancel()
	req, err := http.NewRequestWithContext(rctx, tr.Method, tr.Path, bytes.NewReader([]byte(tr.Body)))
	if err != nil {
		return "", false
	}
	for k, v := range tr.Headers {
		if strings.HasPrefix(http.CanonicalHeaderKey(k), "X-Tiny-") || http.CanonicalHeaderKey(k) == "Content-Type" {
			req.Header.Set(k, v)
		}
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	rb, _ := json.Marshal(tunnelRes{ID: tr.ID, Status: rec.Code, Body: rec.Body.String()})
	return creds.seal(rb, toPhone), true
}
