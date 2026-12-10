package main

import (
	"errors"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

func demoChannels() []fleet.ChannelView {
	return []fleet.ChannelView{
		{Name: "emails", Title: "Customer emails", Topic: "Emails we send customers. Plain words, under 150 words, no exclamation marks."},
		{Name: "website", Title: "Website", Topic: "The marketing site and the app's settings pages. Vite + Vue; run npm test before saying done."},
	}
}

// demoChannelsInit seeds the demo's channels once; callers hold a.mu.
func (a *App) demoChannelsInit() {
	if a.demoChans == nil {
		a.demoChans = demoChannels()
	}
}

func (a *App) demoChannelViews() []fleet.ChannelView {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.demoChannelsInit()
	count := map[string]int{}
	for _, r := range demoFleet().Rows {
		ch := r.Channel
		if moved, ok := a.demoMoved[r.Name]; ok {
			ch = moved
		}
		count[ch]++
	}
	out := make([]fleet.ChannelView, len(a.demoChans))
	for i, c := range a.demoChans {
		c.Helpers = count[c.Name]
		out[i] = c
	}
	return out
}

func (a *App) demoEditChannel(name string, edit func(*fleet.ChannelView)) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.demoChannelsInit()
	for i := range a.demoChans {
		if a.demoChans[i].Name == name {
			edit(&a.demoChans[i])
			return nil
		}
	}
	return errors.New("there's no channel #" + name + " in this greenhouse")
}
