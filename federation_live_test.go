//go:build live

package main

import (
	"context"
	"encoding/json"
	"os"
	"testing"
)

// TestFederationSetupLive reads a real cluster's issuer and keys, read-only:
//
//	LIVE_CONTEXT=garden2 LIVE_NAMESPACE=tiny go test -tags live -run TestFederationSetupLive -v .
func TestFederationSetupLive(t *testing.T) {
	ctxName, ns := os.Getenv("LIVE_CONTEXT"), os.Getenv("LIVE_NAMESPACE")
	if ctxName == "" {
		t.Skip("LIVE_CONTEXT not set")
	}
	a := NewApp()
	a.ctx = context.Background()
	f, err := a.FederationSetup(Target{Name: "live", Context: ctxName, Namespace: ns})
	if err != nil {
		t.Fatal(err)
	}
	var keys []map[string]any
	if err := json.Unmarshal([]byte(f.Keys), &keys); err != nil || len(keys) == 0 {
		t.Fatalf("keys %q: %v", f.Keys, err)
	}
	t.Logf("issuer %s public=%v subject %s, %d key(s)", f.Issuer, f.Public, f.Subject, len(keys))
}
