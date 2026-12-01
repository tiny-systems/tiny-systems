package main

import (
	"testing"
	"time"

	agentsv1 "github.com/tiny-systems/tiny/api/v1alpha1"
)

func TestNextDaily(t *testing.T) {
	fri := time.Date(2026, 12, 4, 10, 0, 0, 0, time.UTC)
	next, ok := nextDaily(agentsv1.Schedule{At: "09:00", Days: []int{1, 2, 3, 4, 5}, TZ: "Europe/Kyiv"}, fri)
	if !ok || next.UTC().Format(time.RFC3339) != "2026-12-07T07:00:00Z" {
		t.Fatalf("next = %v %v", next.UTC(), ok)
	}
	if _, ok := nextDaily(agentsv1.Schedule{EveryMinutes: 60}, fri); ok {
		t.Fatal("an interval has a next time of day")
	}
}

func TestDemoSchedules(t *testing.T) {
	a, g := &App{}, demoTarget()
	_ = a.AddSchedule(g, "s-fern", agentsv1.Schedule{Text: "standup", At: "09:00"})
	_ = a.AddSchedule(g, "s-fern", agentsv1.Schedule{Text: "tests", EveryMinutes: 120})
	list, _ := a.Schedules(g, "s-fern")
	if len(list) != 2 || list[0].Next == "" || list[1].Next != "" {
		t.Fatalf("list = %+v", list)
	}
	_ = a.PauseSchedule(g, "s-fern", list[0].ID, true)
	_ = a.RemoveSchedule(g, "s-fern", list[1].ID)
	list, _ = a.Schedules(g, "s-fern")
	if len(list) != 1 || !list[0].Paused || list[0].Next != "" {
		t.Fatalf("after edits = %+v", list)
	}
}
