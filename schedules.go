package main

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"sync/atomic"
	"time"

	agentsv1 "github.com/tiny-systems/tiny/api/v1alpha1"
	"github.com/tiny-systems/tiny/pkg/fleet"
)

// Schedule is one recurring message for a helper, with when it next goes.
type Schedule struct {
	agentsv1.Schedule
	// Next is when a daily schedule next goes (RFC 3339); empty for one
	// that repeats every so many minutes, or is paused.
	Next string `json:"next,omitempty"`
}

// Schedules lists a helper's recurring messages.
func (a *App) Schedules(t Target, session string) ([]Schedule, error) {
	var list []agentsv1.Schedule
	if isDemo(t) {
		a.mu.Lock()
		list = slices.Clone(a.demoSchedules[session])
		a.mu.Unlock()
	} else if err := a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		var err error
		list, err = c.Schedules(ctx, session)
		return err
	}); err != nil {
		return nil, err
	}
	out := make([]Schedule, 0, len(list))
	now := time.Now()
	for _, sc := range list {
		s := Schedule{Schedule: sc}
		if next, ok := nextDaily(sc, now); ok && !sc.Paused {
			s.Next = next.Format(time.RFC3339)
		}
		out = append(out, s)
	}
	return out, nil
}

// AddSchedule gives a helper a recurring message: daily at a time (on
// the chosen weekdays, in tz) or every so many minutes. It goes when the
// helper finishes its turn, and runs with this app closed.
func (a *App) AddSchedule(t Target, session string, sc agentsv1.Schedule) error {
	if isDemo(t) {
		a.mu.Lock()
		defer a.mu.Unlock()
		if a.demoSchedules == nil {
			a.demoSchedules = map[string][]agentsv1.Schedule{}
		}
		sc.ID = fmt.Sprintf("s%d", demoIDs.Add(1))
		a.demoSchedules[session] = append(a.demoSchedules[session], sc)
		return nil
	}
	err := a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		_, err := c.AddSchedule(ctx, session, sc)
		return err
	})
	if errors.Is(err, fleet.ErrScheduleUnsupported) {
		return errors.New("this greenhouse runs an older tiny without schedules: press Update on its page in Greenhouses first")
	}
	return err
}

// RemoveSchedule deletes a helper's recurring message.
func (a *App) RemoveSchedule(t Target, session, id string) error {
	if isDemo(t) {
		a.mu.Lock()
		defer a.mu.Unlock()
		a.demoSchedules[session] = slices.DeleteFunc(a.demoSchedules[session], func(s agentsv1.Schedule) bool { return s.ID == id })
		return nil
	}
	return a.withStore(t, func(ctx context.Context, c *fleet.Client) error { return c.RemoveSchedule(ctx, session, id) })
}

// PauseSchedule stops or restarts a recurring message, keeping it.
func (a *App) PauseSchedule(t Target, session, id string, paused bool) error {
	if isDemo(t) {
		a.mu.Lock()
		defer a.mu.Unlock()
		for i := range a.demoSchedules[session] {
			if a.demoSchedules[session][i].ID == id {
				a.demoSchedules[session][i].Paused = paused
			}
		}
		return nil
	}
	return a.withStore(t, func(ctx context.Context, c *fleet.Client) error { return c.PauseSchedule(ctx, session, id, paused) })
}

// nextDaily is when a schedule with a time of day next comes after t; the
// helper's pod (images/agent/notify.go) keeps the same clock.
func nextDaily(sc agentsv1.Schedule, t time.Time) (time.Time, bool) {
	at, err := time.Parse("15:04", sc.At)
	if err != nil {
		return time.Time{}, false
	}
	loc := time.UTC
	if sc.TZ != "" {
		if l, err := time.LoadLocation(sc.TZ); err == nil {
			loc = l
		}
	}
	local := t.In(loc)
	for d := range 8 {
		day := local.AddDate(0, 0, d)
		c := time.Date(day.Year(), day.Month(), day.Day(), at.Hour(), at.Minute(), 0, 0, loc)
		if c.After(t) && (len(sc.Days) == 0 || slices.Contains(sc.Days, int(c.Weekday()))) {
			return c, true
		}
	}
	return time.Time{}, false
}

// demoIDs numbers the demo's queued messages and schedules. The clock
// isn't enough: two made in the same microsecond shared an ID, and
// removing one removed both.
var demoIDs atomic.Int64
