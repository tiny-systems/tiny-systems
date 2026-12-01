package main

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

// Queued is a message waiting for its helper's turn to end.
type Queued struct {
	ID   string `json:"id"`
	Text string `json:"text"`
	At   string `json:"at"`
}

// QueueMessage puts a message in a helper's inbox for after its current
// turn: it goes when the helper finishes, one queued message per turn.
// sentNow is a garden too old to hold it: the message went at once.
func (a *App) QueueMessage(t Target, session, text string) (sentNow bool, err error) {
	if isDemo(t) {
		a.mu.Lock()
		defer a.mu.Unlock()
		if a.demoQueue == nil {
			a.demoQueue = map[string][]Queued{}
		}
		id := fmt.Sprintf("m-%d", time.Now().UnixNano())
		a.demoQueue[session] = append(a.demoQueue[session], Queued{ID: id, Text: text, At: time.Now().UTC().Format(time.RFC3339)})
		return false, nil
	}
	err = a.withStore(t, func(ctx context.Context, c *fleet.Client) error { return c.QueueText(ctx, session, text) })
	if errors.Is(err, fleet.ErrQueueUnsupported) {
		return true, nil
	}
	return false, err
}

// Queue lists a helper's queued messages that haven't gone yet, oldest
// first.
func (a *App) Queue(t Target, session string) ([]Queued, error) {
	if isDemo(t) {
		a.mu.Lock()
		defer a.mu.Unlock()
		return slices.Clone(a.demoQueue[session]), nil
	}
	var out []Queued
	err := a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		ms, err := c.Queued(ctx, session)
		for _, m := range ms {
			out = append(out, Queued{ID: m.ID, Text: m.Text, At: inboxTime(m.ID, time.Time{})})
		}
		return err
	})
	return out, err
}

// Unqueue takes back a queued message before it goes.
func (a *App) Unqueue(t Target, session, id string) error {
	return a.editQueue(t, session, id, false)
}

// SendQueuedNow sends a queued message at once, without waiting for the
// turn to end.
func (a *App) SendQueuedNow(t Target, session, id string) error {
	return a.editQueue(t, session, id, true)
}

func (a *App) editQueue(t Target, session, id string, now bool) error {
	if isDemo(t) {
		a.mu.Lock()
		defer a.mu.Unlock()
		a.demoQueue[session] = slices.DeleteFunc(a.demoQueue[session], func(q Queued) bool { return q.ID == id })
		return nil
	}
	err := a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		if now {
			return c.SendQueuedNow(ctx, session, id)
		}
		return c.Unqueue(ctx, session, id)
	})
	if errors.Is(err, fleet.ErrDelivered) {
		return errors.New("it has already gone to the helper")
	}
	return err
}
