package main

import (
	"context"
	"sort"
	"sync"
	"time"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

// FoundGreenhouse is a greenhouse found in a cluster this app already
// reaches, not yet added: often a teammate's.
type FoundGreenhouse struct {
	Context   string `json:"context"`
	Namespace string `json:"namespace"`
	Version   string `json:"version,omitempty"`
	Helpers   int    `json:"helpers"`
}

// DiscoverResult is what looking through the clusters found, and the
// clusters it couldn't look through, with why.
type DiscoverResult struct {
	Found  []FoundGreenhouse `json:"found"`
	Errors map[string]string `json:"errors,omitempty"`
}

// Discover looks through every cluster the added greenhouses live in for
// other namespaces tiny is installed in.
func (a *App) Discover() DiscoverResult {
	res := DiscoverResult{Errors: map[string]string{}}
	have := map[string]bool{}
	var contexts []string
	for _, t := range a.Targets() {
		if isDemo(t) {
			res.Found = append(res.Found, FoundGreenhouse{Context: t.Context, Namespace: "design-team", Version: "v0.19.45", Helpers: 3})
			continue
		}
		have[t.Context+"/"+t.Namespace] = true
		if !have[t.Context] {
			have[t.Context] = true
			contexts = append(contexts, t.Context)
		}
	}
	sort.Strings(contexts)
	// Clusters are asked side by side, and one that can't be reached is
	// skipped after the short reachability check instead of holding the
	// rest up for the client's own timeout.
	type answer struct {
		found []fleet.Found
		err   error
	}
	answers := make([]answer, len(contexts))
	var wg sync.WaitGroup
	for i, kc := range contexts {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if err := a.reachable(Target{Context: kc}); err != nil {
				answers[i].err = err
				return
			}
			ctx, cancel := context.WithTimeout(a.ctx, 20*time.Second)
			defer cancel()
			// Through the app's own route (the built-in Tailscale when the
			// cluster is on the tailnet), as every other call goes.
			c, err := a.connect(kc, "default")
			if err != nil {
				answers[i].err = err
				return
			}
			answers[i].found, answers[i].err = fleet.DiscoverWith(ctx, c.Kube.Client)
		}()
	}
	wg.Wait()
	for i, kc := range contexts {
		if answers[i].err != nil {
			res.Errors[kc] = plainError(answers[i].err)
			continue
		}
		for _, f := range answers[i].found {
			if !have[kc+"/"+f.Namespace] {
				res.Found = append(res.Found, FoundGreenhouse{Context: kc, Namespace: f.Namespace, Version: f.Version, Helpers: f.Helpers})
			}
		}
	}
	return res
}

// AddFound adds a found greenhouse to this app (and to the tiny CLI's
// profiles), named after its namespace.
func (a *App) AddFound(f FoundGreenhouse) (Target, error) {
	name := f.Namespace
	for _, t := range a.Targets() {
		if t.Name == name {
			name = f.Context + "-" + f.Namespace
			break
		}
	}
	t := Target{Name: name, Context: f.Context, Namespace: f.Namespace}
	return t, saveProfile(t)
}
