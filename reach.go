package main

import (
	"fmt"
	"net"
	"net/url"
	"time"

	"k8s.io/client-go/tools/clientcmd"
)

// A greenhouse that can't be reached used to cost every call to it the
// Kubernetes client's own patience: 30 s for the helper list, two
// minutes for Health, while the window waited. Before any call, the
// greenhouse's API server is asked for a TLS handshake with a short
// deadline; one that doesn't finish it fails the call at once. A Lima VM
// whose guest has hung still accepts on its forwarded port and drops the
// connection, so a TCP connect alone isn't enough.

const (
	probeTimeout = 3 * time.Second
	reachOK      = 15 * time.Second // how long a good answer is trusted
	reachBad     = 4 * time.Second  // how soon a bad one is asked again
)

// connectingText says this Mac's own Tailscale is still starting, or came
// up moments ago and its routes aren't in yet: no answer about the
// greenhouse, which the window shows as connecting, not unreachable.
const connectingText = "still connecting to your private network"

// joinGrace is how long after the tailnet comes up a greenhouse on it
// still counts as connecting: peers take a few seconds to be reachable.
const joinGrace = 20 * time.Second

// tailnetJoining says whether the embedded Tailscale is starting, or came
// up less than joinGrace ago.
func (a *App) tailnetJoining() bool {
	route := a.tailnetRoute()
	if route == nil {
		return false
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	if !route.Up() {
		a.tnUpAt = time.Time{}
		s, ok := route.(interface{ Starting() bool })
		return ok && s.Starting()
	}
	if a.tnUpAt.IsZero() {
		a.tnUpAt = time.Now()
	}
	return time.Since(a.tnUpAt) < joinGrace
}

type reachState struct {
	at  time.Time
	err error
}

// reachable says whether t's API server answers, from a short cache.
func (a *App) reachable(t Target) error {
	key := t.Context + "/" + t.Namespace
	a.mu.Lock()
	r, ok := a.reach[key]
	a.mu.Unlock()
	if ok && (r.err == nil && time.Since(r.at) < reachOK || r.err != nil && time.Since(r.at) < reachBad) {
		return r.err
	}
	server, proxied := contextServer(t.Context)
	var err error
	if server != "" && !proxied {
		addr := apiAddr(server)
		if perr := probeAPIWith(dialerFor(addr, a.tailnetRoute()), addr, probeTimeout); perr != nil {
			err = fmt.Errorf("%s can't be reached: its API server at %s doesn't answer (%v)", t.Context, apiAddr(server), perr)
			if isTailnetHost(hostOf(addr)) && a.tailnetJoining() {
				err = fmt.Errorf("%s: %s", t.Context, connectingText)
			}
		}
	}
	a.mu.Lock()
	if a.reach == nil {
		a.reach = map[string]reachState{}
	}
	a.reach[key] = reachState{at: time.Now(), err: err}
	a.mu.Unlock()
	return err
}

// contextServer is the API server URL of a kubeconfig context, and
// whether it's reached through a proxy (then it isn't probed directly).
func contextServer(name string) (string, bool) {
	raw, err := clientcmd.NewDefaultClientConfigLoadingRules().Load()
	if err != nil {
		return "", false
	}
	c, ok := raw.Contexts[name]
	if !ok {
		return "", false
	}
	cl, ok := raw.Clusters[c.Cluster]
	if !ok {
		return "", false
	}
	return cl.Server, cl.ProxyURL != ""
}

// apiAddr is host:port of a server URL, with https' port by default.
func apiAddr(server string) string {
	u, err := url.Parse(server)
	if err != nil || u.Host == "" {
		return server
	}
	if u.Port() != "" {
		return u.Host
	}
	return net.JoinHostPort(u.Hostname(), "443")
}

// probeAPI finishes a TLS handshake with addr within timeout. Nothing is
// sent after it: this only asks whether a server is there, so the
// certificate isn't checked here (the real client checks it).
func probeAPI(addr string, timeout time.Duration) error {
	return probeAPIWith((&net.Dialer{}).DialContext, addr, timeout)
}

// Retry forgets what's known about t's reachability and its client, then
// asks again at once: the Try again button on an unreachable greenhouse,
// for after a network change (a Tailscale share accepted, a VPN joined).
func (a *App) Retry(t Target) error {
	key := t.Context + "/" + t.Namespace
	a.mu.Lock()
	delete(a.reach, key)
	delete(a.stores, key)
	a.mu.Unlock()
	if isDemo(t) {
		return nil
	}
	return a.reachable(t)
}
