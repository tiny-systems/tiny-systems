package main

import (
	"context"
	"errors"
	"slices"
	"strings"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

// ChannelsResult is a greenhouse's channels, or why they can't be shown
// (an old runtime, no right to read them) while its helpers still can.
type ChannelsResult struct {
	Channels []fleet.ChannelView `json:"channels"`
	Reason   string              `json:"reason,omitempty"`
}

// Channels lists a greenhouse's channels with their helper counts.
func (a *App) Channels(t Target) (ChannelsResult, error) {
	if isDemo(t) {
		return ChannelsResult{Channels: a.demoChannelViews()}, nil
	}
	var out ChannelsResult
	err := a.withStore(t, func(ctx context.Context, s *fleet.Client) (err error) {
		out.Channels, out.Reason, err = s.ChannelViews(ctx)
		return err
	})
	return out, err
}

// CreateChannel adds a channel to a greenhouse.
func (a *App) CreateChannel(t Target, name, title, topic string) error {
	name = strings.TrimSpace(name)
	if isDemo(t) {
		a.mu.Lock()
		defer a.mu.Unlock()
		a.demoChannelsInit()
		if slices.ContainsFunc(a.demoChans, func(c fleet.ChannelView) bool { return c.Name == name }) {
			return errors.New("channel #" + name + " already exists")
		}
		a.demoChans = append(a.demoChans, fleet.ChannelView{Name: name, Title: title, Topic: topic})
		return nil
	}
	return a.withStore(t, func(ctx context.Context, s *fleet.Client) error {
		return s.CreateChannel(ctx, name, strings.TrimSpace(title), strings.TrimSpace(topic))
	})
}

// UpdateChannel sets a channel's title and topic.
func (a *App) UpdateChannel(t Target, name, title, topic string) error {
	if isDemo(t) {
		return a.demoEditChannel(name, func(c *fleet.ChannelView) { c.Title, c.Topic = title, topic })
	}
	return a.withStore(t, func(ctx context.Context, s *fleet.Client) error {
		title, topic = strings.TrimSpace(title), strings.TrimSpace(topic)
		return s.UpdateChannel(ctx, name, &title, &topic)
	})
}

// ArchiveChannel archives or unarchives a channel.
func (a *App) ArchiveChannel(t Target, name string, archived bool) error {
	if isDemo(t) {
		return a.demoEditChannel(name, func(c *fleet.ChannelView) { c.Archived = archived })
	}
	return a.withStore(t, func(ctx context.Context, s *fleet.Client) error {
		return s.ArchiveChannel(ctx, name, archived)
	})
}

// SetHelperChannel makes channel a helper's home; "" makes it a direct
// helper. Only its label changes; MoveHelper moves it between greenhouses.
func (a *App) SetHelperChannel(t Target, session, channel string) error {
	if isDemo(t) {
		a.mu.Lock()
		defer a.mu.Unlock()
		if a.demoMoved == nil {
			a.demoMoved = map[string]string{}
		}
		a.demoMoved[session] = channel
		return nil
	}
	return a.withStore(t, func(ctx context.Context, s *fleet.Client) error {
		return s.MoveToChannel(ctx, session, channel)
	})
}
