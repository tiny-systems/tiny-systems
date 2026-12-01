package main

import (
	"testing"
	"time"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

// A garden keeps its newest reading per agent, even after the helper it
// came from stops reporting; an older reading never replaces a newer one.
func TestKeepPlans(t *testing.T) {
	a := NewApp()
	now := time.Now()
	r := func(agent, from string, ago time.Duration, used float64) PlanReading {
		return PlanReading{From: from, Plan: fleet.Plan{Agent: agent, At: now.Add(-ago), Windows: []fleet.PlanWindow{{Minutes: 300, Used: used}}}}
	}
	got := a.keepPlans("g", []PlanReading{r(agentCodex, "rue", time.Minute, 10), r(agentClaude, "basil", 5*time.Minute, 30), r(agentClaude, "fern", time.Minute, 35)})
	if len(got) != 2 || got[0].Agent != agentClaude || got[0].From != "fern" || got[1].Agent != agentCodex {
		t.Fatalf("got %+v", got)
	}
	got = a.keepPlans("g", []PlanReading{r(agentClaude, "basil", 10*time.Minute, 20)})
	if len(got) != 2 || got[0].From != "fern" {
		t.Fatalf("an older reading replaced a newer one: %+v", got)
	}
	if got := a.keepPlans("other", nil); len(got) != 0 {
		t.Fatalf("gardens share readings: %+v", got)
	}
}
