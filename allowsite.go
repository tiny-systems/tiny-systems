package main

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

// The greenhouse's allow-list reads a leading dot as "this domain and
// every site under it", and takes even ".com". A site to allow can come
// from what a helper asked for, which a page it read may have steered, so
// what the window allows in one click is held to one plain site name here,
// not only in the window.

// errNotOneSite refuses AllowSite anything but one plain site name.
var errNotOneSite = errors.New("Only a single site can be allowed this way.") //nolint:staticcheck // shown to the person as is

// plainHost says whether h is one ordinary site name: lowercase letters,
// digits and hyphens in dot-separated labels; two labels or more; no
// empty label (so no leading or trailing dot); no label starting or
// ending with a hyphen; each label at most 63 characters; the last label
// alphabetic and two characters or more (no IP address, no bare top-level
// name); at most 253 characters. Nothing else: no wildcard, port, scheme,
// user, brackets or spaces. The window's plainHost (frontend/src/main.js)
// is the same rule; keep the two in step.
func plainHost(h string) bool {
	if h == "" || len(h) > 253 {
		return false
	}
	labels := strings.Split(h, ".")
	if len(labels) < 2 {
		return false
	}
	for _, l := range labels {
		if l == "" || len(l) > 63 || l[0] == '-' || l[len(l)-1] == '-' {
			return false
		}
		for i := 0; i < len(l); i++ {
			if c := l[i]; !(c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '-') {
				return false
			}
		}
	}
	return alphaTLD(labels[len(labels)-1])
}

// alphaTLD: l is letters only (either case), two or more.
func alphaTLD(l string) bool {
	if len(l) < 2 {
		return false
	}
	for i := 0; i < len(l); i++ {
		if c := l[i] | 0x20; c < 'a' || c > 'z' {
			return false
		}
	}
	return true
}

// wholeTopLevel refuses a hand-typed allow-list entry that would open a
// whole top-level name (".com", "com") or isn't a name at all. One
// leading dot (the domain and its subdomains) is fine: the person typed
// it. The greenhouse checks the rest of the entry itself.
func wholeTopLevel(h string) error {
	rest := strings.TrimPrefix(strings.TrimSpace(h), ".")
	labels := strings.Split(rest, ".")
	if len(labels) == 1 && alphaTLD(rest) {
		return fmt.Errorf("That would open every site ending in .%s. Name a site or a company’s domain instead.", strings.ToLower(rest)) //nolint:staticcheck // shown to the person as is
	}
	if len(labels) < 2 || !alphaTLD(labels[len(labels)-1]) {
		return errors.New("Name a site or a company’s domain, like example.com.") //nolint:staticcheck // shown to the person as is
	}
	for _, l := range labels {
		if l == "" {
			return errors.New("Name a site or a company’s domain, like example.com.") //nolint:staticcheck // shown to the person as is
		}
	}
	return nil
}

// AllowSite adds one plain site to a garden's allow-list: what the window
// allows in one click, from a site a helper or the greenhouse named
// rather than one the person typed. Anything wider is refused.
func (a *App) AllowSite(t Target, host string) error {
	if !plainHost(host) {
		return errNotOneSite
	}
	return a.allowHost(t, host)
}

// allowHost adds host to the garden's allow-list as it is.
func (a *App) allowHost(t Target, host string) error {
	if isDemo(t) {
		return errNotInDemo
	}
	return a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		_, err := c.AllowHost(ctx, host)
		return err
	})
}
