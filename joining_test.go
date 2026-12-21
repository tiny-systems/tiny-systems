package main

import (
	"context"
	"errors"
	"net"
	"net/url"
	"testing"
	"time"
)

type joinRoute struct{ up, starting bool }

func (r *joinRoute) Up() bool       { return r.up }
func (r *joinRoute) Starting() bool { return r.starting }
func (r *joinRoute) Dial(ctx context.Context, network, addr string) (net.Conn, error) {
	return nil, errors.New("no")
}
func (r *joinRoute) ProxyURL() (*url.URL, error) { return nil, errors.New("no") }

// While this Mac's Tailscale is starting, or for a short while after it
// came up, a greenhouse on it is still connecting, not unreachable.
func TestTailnetJoining(t *testing.T) {
	r := &joinRoute{starting: true}
	a := &App{testRoute: r}
	if !a.tailnetJoining() {
		t.Fatal("starting should count as joining")
	}
	r.starting = false
	if a.tailnetJoining() {
		t.Fatal("off or waiting on a sign-in is not joining")
	}
	r.up = true
	if !a.tailnetJoining() {
		t.Fatal("just up should still count as joining")
	}
	a.tnUpAt = time.Now().Add(-joinGrace - time.Second)
	if a.tailnetJoining() {
		t.Fatal("up a while: a failure is real")
	}
	if (&App{}).tailnetJoining() {
		t.Fatal("no tailnet at all is not joining")
	}
}
