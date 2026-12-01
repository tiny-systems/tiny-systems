package main

import (
	"context"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

// HelperHits is what one helper's conversations hold of a search.
type HelperHits struct {
	Session string            `json:"session"`
	Hits    []fleet.SearchHit `json:"hits"`
}

// Search finds a phrase in what was said to and by a garden's running
// helpers, across their conversations: the helpers with the newest
// matches first. Paused helpers can't be searched until they wake.
func (a *App) Search(t Target, query string) ([]HelperHits, error) {
	query = strings.TrimSpace(query)
	if utf8.RuneCountInString(query) < 2 {
		return []HelperHits{}, nil
	}
	if isDemo(t) {
		return demoSearch(query), nil
	}
	store, err := a.store(t)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(a.ctx, 30*time.Second)
	defer cancel()
	snap, err := store.Load(ctx)
	if err != nil {
		return nil, err
	}
	var (
		mu    sync.Mutex
		wg    sync.WaitGroup
		slots = make(chan struct{}, planReads)
		out   = []HelperHits{}
	)
	for _, r := range snap.Rows {
		if r.Pod == "" || r.Phase != "Running" {
			continue
		}
		wg.Go(func() {
			slots <- struct{}{}
			defer func() { <-slots }()
			hits, err := store.SearchTranscripts(ctx, r.Pod, query)
			if err != nil || len(hits) == 0 {
				return
			}
			mu.Lock()
			out = append(out, HelperHits{Session: r.Name, Hits: hits})
			mu.Unlock()
		})
	}
	wg.Wait()
	sortHits(out)
	return out, nil
}

// sortHits puts the helper with the newest match first.
func sortHits(out []HelperHits) {
	slices.SortFunc(out, func(x, y HelperHits) int { return y.Hits[0].At.Compare(x.Hits[0].At) })
}

// demoSearch searches the demo helpers' conversations.
func demoSearch(query string) []HelperHits {
	q := strings.ToLower(query)
	out := []HelperHits{}
	for _, r := range demoFleet().Rows {
		var hits []fleet.SearchHit
		for _, e := range demoTranscript(r.Name, -1).Entries {
			if (e.Kind != "you" && e.Kind != "text") || !strings.Contains(strings.ToLower(e.Text), q) {
				continue
			}
			hits = append(hits, fleet.SearchHit{Kind: e.Kind, At: e.At, Text: snippet(e.Text, query)})
		}
		if len(hits) > 0 {
			slices.SortStableFunc(hits, func(x, y fleet.SearchHit) int { return y.At.Compare(x.At) })
			out = append(out, HelperHits{Session: r.Name, Hits: hits})
		}
	}
	sortHits(out)
	return out
}

// snippet is about 200 characters of text, on one line, around query.
func snippet(text, query string) string {
	flat := []rune(strings.Join(strings.Fields(text), " "))
	i := strings.Index(strings.ToLower(string(flat)), strings.ToLower(query))
	at := utf8.RuneCountInString(string(flat)[:max(i, 0)])
	start := max(0, at-60)
	end := min(len(flat), start+200)
	s := string(flat[start:end])
	if start > 0 {
		s = "…" + s
	}
	if end < len(flat) {
		s += "…"
	}
	return s
}
