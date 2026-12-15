//go:build live

package main

import (
	"context"
	"fmt"
	"os"
	"slices"
	"strings"
	"testing"
	"time"
)

// TestTimingLive times every read-only backend call the window makes,
// against each greenhouse this Mac knows, three times each (the first
// is cold). It changes nothing. The table it prints is what the
// window's loading states are sized from.
//
//	go test -tags live -run TestTimingLive -v -timeout 20m .
func TestTimingLive(t *testing.T) {
	a := NewApp()
	a.ctx = context.Background()
	const n = 3
	var lines []string
	time3 := func(where, name string, f func() error) {
		var ds []time.Duration
		var last error
		for i := 0; i < n; i++ {
			s := time.Now()
			last = f()
			ds = append(ds, time.Since(s))
		}
		cold := ds[0]
		slices.Sort(ds)
		e := ""
		if last != nil {
			e = " ERR " + strings.SplitN(last.Error(), "\n", 2)[0]
			if len(e) > 90 {
				e = e[:90]
			}
		}
		lines = append(lines, fmt.Sprintf("%-10s %-16s cold %6dms  med %6dms  max %6dms%s", where, name, cold.Milliseconds(), ds[n/2].Milliseconds(), ds[n-1].Milliseconds(), e))
	}

	time3("mac", "Targets", func() error { a.Targets(); return nil })
	time3("mac", "Gardens", func() error { a.Gardens(); return nil })
	time3("mac", "Local", func() error { a.Local(); return nil })
	time3("mac", "Discover", func() error { a.Discover(); return nil })
	time3("mac", "MacSessions", func() error { a.MacSessions(); return nil })
	time3("mac", "MacMCPServers", func() error { a.MacMCPServers(""); return nil })
	time3("mac", "SearchMac", func() error { a.SearchMac("test"); return nil })
	time3("mac", "PhoneStatus", func() error { a.PhoneStatus(); return nil })
	time3("mac", "GetSettings", func() error { a.GetSettings(); return nil })
	time3("mac", "Presets", func() error { a.Presets(); return nil })
	time3("net", "CheckUpdate", func() error { a.CheckUpdate(); return nil })

	only := os.Getenv("LIVE_CONTEXTS") // comma list; empty = all
	for _, tg := range a.Targets() {
		if isDemo(tg) || (only != "" && !slices.Contains(strings.Split(only, ","), tg.Context)) {
			continue
		}
		w := tg.Context
		if len(w) > 10 {
			w = w[:10]
		}
		var f Fleet
		time3(w, "Fleet", func() error {
			f = a.Fleet(tg)
			if f.ErrorText != "" {
				return fmt.Errorf("%s", f.ErrorText)
			}
			return nil
		})
		time3(w, "Health", func() error { _, err := a.Health(tg); return err })
		if f.ErrorText != "" {
			continue
		}
		time3(w, "GardenSettings", func() error { _, err := a.GardenSettings(tg); return err })
		time3(w, "Monitor", func() error { _, err := a.Monitor(tg); return err })
		time3(w, "Channels", func() error { _, err := a.Channels(tg); return err })
		time3(w, "Plans", func() error { _, err := a.Plans(tg); return err })
		time3(w, "Playbooks", func() error { _, err := a.Playbooks(tg); return err })
		time3(w, "Runs", func() error { _, err := a.Runs(tg); return err })
		time3(w, "Search", func() error { _, err := a.Search(tg, "the"); return err })
		var s string
		for _, r := range f.Rows {
			if r.Phase == "Running" {
				s = r.Name
				break
			}
		}
		if s == "" && len(f.Rows) > 0 {
			s = f.Rows[0].Name
		}
		if s == "" {
			continue
		}
		w2 := w + "/h"
		time3(w2, "Transcript", func() error { _, err := a.Transcript(tg, s, 0); return err })
		time3(w2, "Conversation", func() error { _, err := a.Conversation(tg, s); return err })
		time3(w2, "Files", func() error { _, err := a.Files(tg, s, ""); return err })
		time3(w2, "FolderSizes", func() error { _, err := a.FolderSizes(tg, s, ""); return err })
		time3(w2, "Changes", func() error { _, err := a.Changes(tg, s); return err })
		time3(w2, "HelperPR", func() error { _, err := a.HelperPR(tg, s); return err })
		time3(w2, "HelperMCP", func() error { _, err := a.HelperMCP(tg, s); return err })
		time3(w2, "Queue", func() error { _, err := a.Queue(tg, s); return err })
		time3(w2, "Schedules", func() error { _, err := a.Schedules(tg, s); return err })
		time3(w2, "Startup", func() error { _, err := a.Startup(tg, s); return err })
		time3(w2, "Suggestion", func() error { _, err := a.Suggestion(tg, s); return err })
	}
	t.Log("\n" + strings.Join(lines, "\n"))
}
