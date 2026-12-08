package main

import (
	"context"
	"log"
	"sync"
	"time"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

/*
Playbook runs from the window: pick a playbook, check it fits, start it,
and watch the seats vote. Everything goes through pkg/fleet, the same
calls `tiny playbook` makes, so the CLI and the app count a run the same.
*/

// seenQuestions remembers which teammate-seat questions this app already
// reported as shown, so each is marked once, not on every read.
var seenQuestions sync.Map // "context/namespace/question" → true

// addressed hides questions addressed to other people (a teammate seat
// named for someone else) and records, once, that this person was shown a
// teammate seat, so the run can tell "not reached" from "left unanswered".
func (a *App) addressed(ctx context.Context, t Target, store *fleet.Client, snap *fleet.Snapshot) {
	for i := range snap.Rows {
		q := snap.Rows[i].Question
		if q == nil {
			continue
		}
		if !store.ForMe(ctx, q) {
			snap.Rows[i].Question = nil
			continue
		}
		if !fleet.SeatQuestion(q) {
			continue
		}
		key := t.Context + "/" + t.Namespace + "/" + q.Name
		if _, done := seenQuestions.LoadOrStore(key, true); done {
			continue
		}
		go func(name string) {
			defer guard("mark seen", nil)
			c, cancel := context.WithTimeout(a.ctx, 15*time.Second)
			defer cancel()
			if err := store.MarkSeen(c, name); err != nil {
				seenQuestions.Delete(key)
				log.Printf("mark %s seen: %v", name, err)
			}
		}(q.Name)
	}
	kept := snap.Loose[:0]
	for _, q := range snap.Loose {
		if store.ForMe(ctx, &q) {
			kept = append(kept, q)
		}
	}
	snap.Loose = kept
}

// Playbooks lists the playbooks a greenhouse can run.
func (a *App) Playbooks(t Target) ([]fleet.PlaybookInfo, error) {
	if isDemo(t) {
		return demoPlaybooks(), nil
	}
	var out []fleet.PlaybookInfo
	err := a.withStore(t, func(ctx context.Context, s *fleet.Client) (err error) {
		out, err = s.Playbooks(ctx)
		return err
	})
	return out, err
}

// CheckRun says what a run would start, or why it can't; nothing is
// created.
func (a *App) CheckRun(t Target, r fleet.RunRequest) (string, error) {
	if isDemo(t) {
		return demoCheckRun(r)
	}
	var out string
	err := a.withStore(t, func(ctx context.Context, s *fleet.Client) (err error) {
		out, err = s.CheckRun(ctx, r)
		return err
	})
	return out, err
}

// StartRun starts a run and returns its id, the lead helper's name. A PR
// is fetched with this Mac's git access, which can take a while.
func (a *App) StartRun(t Target, r fleet.RunRequest) (string, error) {
	if isDemo(t) {
		return a.demoStartRun(r)
	}
	s, err := a.store(t)
	if err != nil {
		return "", err
	}
	ctx, cancel := context.WithTimeout(a.ctx, 20*time.Minute)
	defer cancel()
	return s.StartRun(ctx, r)
}

// Runs lists a greenhouse's runs, newest first, each counted.
func (a *App) Runs(t Target) ([]fleet.RunView, error) {
	if isDemo(t) {
		return a.demoRuns(), nil
	}
	var out []fleet.RunView
	err := a.withStore(t, func(ctx context.Context, s *fleet.Client) (err error) {
		out, err = s.Runs(ctx)
		return err
	})
	return out, err
}

// CleanRuns deletes the seats of finished runs; each lead keeps the count.
func (a *App) CleanRuns(t Target) ([]string, error) {
	if isDemo(t) {
		return a.demoCleanRuns(), nil
	}
	var out []string
	err := a.withStore(t, func(ctx context.Context, s *fleet.Client) (err error) {
		out, err = s.CleanRuns(ctx)
		return err
	})
	return out, err
}
