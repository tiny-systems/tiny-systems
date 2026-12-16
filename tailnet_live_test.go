//go:build live

package main

import (
	"context"
	"os"
	"testing"
	"time"
)

// TestTailnetLive joins a real tailnet with the embedded node, probes a
// greenhouse's API server through it, then signs out (the node is new
// and its state dir temporary, so nothing on this Mac changes). Use an
// ephemeral, single-use key from a test tailnet.
//
//	LIVE_TS_AUTHKEY=tskey-auth-... LIVE_TS_TARGET=100.x.y.z:6443 go test -tags live -run TestTailnetLive -v .
func TestTailnetLive(t *testing.T) {
	key, target := os.Getenv("LIVE_TS_AUTHKEY"), os.Getenv("LIVE_TS_TARGET")
	if key == "" {
		t.Skip("LIVE_TS_AUTHKEY not set")
	}
	t.Setenv("TS_AUTHKEY", key) // tsnet reads it; the app itself never sets it
	n := newTailnet(t.TempDir(), func(string) { t.Error("a login page was opened although a key was given") })
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	st, err := n.SignIn(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = n.SignOut(context.Background()) }()
	t.Logf("on %s as %s (%s)", st.Tailnet, st.Name, st.IP)
	if !n.Up() {
		t.Fatal("signed in but not up")
	}
	if target != "" {
		if err := probeAPIWith(dialerFor(target, n), target, 10*time.Second); err != nil {
			t.Fatalf("probe %s through the node: %v", target, err)
		}
		u, err := n.ProxyURL()
		if err != nil || u.Scheme != "socks5" {
			t.Fatalf("proxy: %v", err)
		}
	}
}
