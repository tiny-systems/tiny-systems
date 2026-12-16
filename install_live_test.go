//go:build live

package main

import (
	"context"
	"os"
	"testing"
	"time"
)

// TestInstallLive runs the app's own installer against a real machine,
// as Add greenhouse does, and prints each step.
//
//	LIVE_HOST=100.111.238.30 LIVE_USER=ubuntu LIVE_KEY=~/.ssh/id_ed25519_oci LIVE_NAME=oci \
//	LIVE_COPY_FROM=garden2 go test -tags live -run TestInstallLive -v -timeout 40m .
func TestInstallLive(t *testing.T) {
	host := os.Getenv("LIVE_HOST")
	if host == "" {
		t.Skip("LIVE_HOST not set")
	}
	a := NewApp()
	a.ctx = context.Background()
	req := InstallRequest{
		Name: os.Getenv("LIVE_NAME"), Host: host, Port: 22, User: os.Getenv("LIVE_USER"),
		KeyFile: os.Getenv("LIVE_KEY"), Namespace: "tiny", GVisor: true, APIPort: 6443,
	}
	if from := os.Getenv("LIVE_COPY_FROM"); from != "" {
		for _, tg := range a.Targets() {
			if tg.Context == from {
				c := tg
				req.CopyFrom = &c
			}
		}
	}
	ctx, cancel := context.WithTimeout(a.ctx, 35*time.Minute)
	defer cancel()
	tg, err := a.install(ctx, req, func(e InstallEvent) { t.Logf("%s %s: %s", e.Step, e.Level, e.Text) })
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("ready: %+v", tg)
}
