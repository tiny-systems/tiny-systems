package main

import (
	"errors"
	"net"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// A greenhouse whose API server answers TLS is reachable.
func TestProbeAPIAnswers(t *testing.T) {
	srv := httptest.NewTLSServer(nil)
	defer srv.Close()
	if err := probeAPI(strings.TrimPrefix(srv.URL, "https://"), time.Second); err != nil {
		t.Fatalf("live server: %v", err)
	}
}

// A port that takes the connection and drops it — a Lima VM whose guest
// has hung behind its port forward — is unreachable, and fast.
func TestProbeAPIDropped(t *testing.T) {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	go func() {
		for {
			c, err := l.Accept()
			if err != nil {
				return
			}
			_ = c.Close()
		}
	}()
	s := time.Now()
	if err := probeAPI(l.Addr().String(), time.Second); err == nil {
		t.Fatal("dropped connection counted as reachable")
	}
	if d := time.Since(s); d > 1500*time.Millisecond {
		t.Fatalf("took %s", d)
	}
}

// A port that takes the connection and never answers ends at the deadline.
func TestProbeAPISilent(t *testing.T) {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	var held []net.Conn
	go func() {
		for {
			c, err := l.Accept()
			if err != nil {
				return
			}
			held = append(held, c)
		}
	}()
	s := time.Now()
	if err := probeAPI(l.Addr().String(), 300*time.Millisecond); err == nil {
		t.Fatal("silent server counted as reachable")
	}
	if d := time.Since(s); d > time.Second {
		t.Fatalf("took %s", d)
	}
}

// A closed port is unreachable.
func TestProbeAPIClosed(t *testing.T) {
	l, _ := net.Listen("tcp", "127.0.0.1:0")
	addr := l.Addr().String()
	_ = l.Close()
	if err := probeAPI(addr, time.Second); err == nil {
		t.Fatal("closed port counted as reachable")
	}
}

// apiAddr reads host:port from a server URL, with https' port by default.
func TestAPIAddr(t *testing.T) {
	for in, want := range map[string]string{
		"https://127.0.0.1:6443":   "127.0.0.1:6443",
		"https://34.1.2.3":         "34.1.2.3:443",
		"https://k.example.com/x/": "k.example.com:443",
	} {
		if got := apiAddr(in); got != want {
			t.Errorf("apiAddr(%q) = %q, want %q", in, got, want)
		}
	}
}

// Try again asks afresh instead of returning the cached failure.
func TestRetryForgetsTheCachedAnswer(t *testing.T) {
	a := &App{reach: map[string]reachState{"__demo__/tiny": {at: time.Now(), err: errors.New("down")}}}
	if err := a.Retry(Target{Context: "__demo__", Namespace: "tiny"}); err != nil {
		t.Fatal(err)
	}
	if _, ok := a.reach["__demo__/tiny"]; ok {
		t.Fatal("cached answer kept")
	}
}
