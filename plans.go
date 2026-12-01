package main

import (
	"context"
	"slices"
	"sync"
	"time"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

// PlanReading is how much of a garden's Claude or Codex plan is used, as
// the helper that heard most recently reported it.
type PlanReading struct {
	fleet.Plan
	// From is the helper the reading came from.
	From string `json:"from"`
}

// planReads is how many helpers are asked at once.
const planReads = 6

// Plans says how much of each plan a garden's helpers sign in with is
// used: one reading per agent, the newest any running helper has. A
// reading is kept after its helper stops, until a newer one arrives.
// Helpers on an API key have no plan limits and give none.
func (a *App) Plans(t Target) ([]PlanReading, error) {
	if isDemo(t) {
		return demoPlans(), nil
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
		found []PlanReading
	)
	for _, r := range snap.Rows {
		agent := orDefault(r.Agent, agentClaude)
		if r.Pod == "" || r.Phase != "Running" || (agent != agentClaude && agent != agentCodex) {
			continue
		}
		wg.Go(func() {
			slots <- struct{}{}
			defer func() { <-slots }()
			pctx, done := context.WithTimeout(ctx, 10*time.Second)
			defer done()
			p, ok, err := store.ReadPlan(pctx, r.Pod)
			if err != nil || !ok {
				return
			}
			mu.Lock()
			found = append(found, PlanReading{Plan: p, From: r.Name})
			mu.Unlock()
		})
	}
	wg.Wait()
	return a.keepPlans(t.Context+"/"+t.Namespace, found), nil
}

// keepPlans merges new readings into what this garden last reported and
// returns the newest per agent, Claude first.
func (a *App) keepPlans(key string, found []PlanReading) []PlanReading {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.plans == nil {
		a.plans = map[string]map[string]PlanReading{}
	}
	kept := a.plans[key]
	if kept == nil {
		kept = map[string]PlanReading{}
		a.plans[key] = kept
	}
	for _, p := range found {
		if old, ok := kept[p.Agent]; !ok || p.At.After(old.At) {
			kept[p.Agent] = p
		}
	}
	out := make([]PlanReading, 0, len(kept))
	for _, p := range kept {
		out = append(out, p)
	}
	slices.SortFunc(out, func(x, y PlanReading) int {
		if x.Agent == agentClaude {
			return -1
		}
		if y.Agent == agentClaude {
			return 1
		}
		return 0
	})
	return out
}

func demoPlans() []PlanReading {
	now := time.Now().UTC()
	return []PlanReading{
		{From: "s-basil", Plan: fleet.Plan{Agent: agentClaude, At: now.Add(-2 * time.Minute), Windows: []fleet.PlanWindow{
			{Minutes: 300, Used: 62, ResetsAt: now.Add(97 * time.Minute)},
			{Minutes: 7 * 24 * 60, Used: 31, ResetsAt: now.Add(70 * time.Hour)},
		}}},
		{From: "s-rue", Plan: fleet.Plan{Agent: agentCodex, At: now.Add(-6 * time.Minute), Windows: []fleet.PlanWindow{
			{Minutes: 300, Used: 18, ResetsAt: now.Add(4 * time.Hour)},
			{Minutes: 7 * 24 * 60, Used: 44, ResetsAt: now.Add(5 * 24 * time.Hour)},
		}}},
	}
}
