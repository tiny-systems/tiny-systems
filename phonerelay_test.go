package main

import (
	"context"
	"encoding/json"
	"strconv"
	"strings"
	"testing"
	"time"
)

// sealedReq is what the phone page sends through the relay.
func sealedReq(c relayCreds, key, method, path, body, nonce string, dir string) string {
	at := strconv.FormatInt(time.Now().UnixMilli(), 10)
	b, _ := json.Marshal(tunnelReq{ID: "req-7", Method: method, Path: path, Body: body, Headers: map[string]string{
		"X-Tiny-Time": at, "X-Tiny-Nonce": nonce, "X-Tiny-Sig": phoneSign(key, method, path, at, nonce, []byte(body)),
	}})
	return c.seal(b, dir)
}

func TestServeTunnel(t *testing.T) {
	a, _ := phoneApp(t)
	// Wi-Fi off: only relayed requests get past the Tailscale gate.
	h := a.phoneHandler(&phoneServer{token: testPhoneKey, nonces: map[string]time.Time{}})
	creds := credsFor(testPhoneKey)
	ctx := context.Background()

	d, ok := serveTunnel(ctx, h, creds, sealedReq(creds, testPhoneKey, "GET", "/api/fleet", "", "tunnel-nonce-0001", toMac))
	if !ok {
		t.Fatal("a sealed, signed request should be served")
	}
	plain, err := creds.open(d, toPhone)
	if err != nil {
		t.Fatal(err)
	}
	var res tunnelRes
	_ = json.Unmarshal(plain, &res)
	if res.ID != "req-7" || res.Status != 200 || !strings.Contains(res.Body, "q-fern") {
		t.Fatalf("answer: %s %d %.80s", res.ID, res.Status, res.Body)
	}

	other := credsFor("some-other-pairing-key-entirely")
	if _, ok := serveTunnel(ctx, h, creds, sealedReq(other, testPhoneKey, "GET", "/api/fleet", "", "tunnel-nonce-0002", toMac)); ok {
		t.Error("a message sealed with another key must get no answer")
	}
	if _, ok := serveTunnel(ctx, h, creds, sealedReq(creds, testPhoneKey, "GET", "/api/fleet", "", "tunnel-nonce-0003", toPhone)); ok {
		t.Error("a message sealed for the other direction must get no answer")
	}
	if _, ok := serveTunnel(ctx, h, creds, sealedReq(creds, testPhoneKey, "GET", "/", "", "tunnel-nonce-0004", toMac)); ok {
		t.Error("only /api/ paths go through the tunnel")
	}
	// Sealed correctly but signed wrong: answered, with a refusal.
	d, _ = serveTunnel(ctx, h, creds, sealedReq(creds, "wrong-signing-key", "GET", "/api/fleet", "", "tunnel-nonce-0005", toMac))
	plain, _ = creds.open(d, toPhone)
	_ = json.Unmarshal(plain, &res)
	if res.Status != 401 {
		t.Errorf("a bad signature inside the seal: %d, want 401", res.Status)
	}
}

func TestCredsDiffer(t *testing.T) {
	c := credsFor(testPhoneKey)
	if c.macAuth == c.phoneAuth || len(c.macAuth) != 64 {
		t.Errorf("mac and phone credentials must differ: %s %s", c.macAuth, c.phoneAuth)
	}
	if credsFor("another").macAuth == c.macAuth {
		t.Error("credentials must follow the pairing key")
	}
}
