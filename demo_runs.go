package main

import (
	"errors"
	"strings"
	"sync"
	"time"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

// The demo greenhouse's playbook runs: one decided, one still voting.

var demoRunsMu sync.Mutex
var demoRunList []fleet.RunView

func demoPlaybooks() []fleet.PlaybookInfo {
	return []fleet.PlaybookInfo{
		{Name: "council", Title: "Council", Description: "Members on different assistants answer a question independently; the majority decides.",
			Input: "text", Seats: 3, Quorum: 2, Assistants: []string{"claude", "codex", "gemini"}, MaxMinutes: 30},
		{Name: "dispute", Title: "Dispute", Description: "Two assistants argue opposite sides of a question and a third judges.",
			Input: "text", Seats: 3, Quorum: 2, Assistants: []string{"claude"}, MaxMinutes: 40},
		{Name: "review-panel", Title: "Review panel", Description: "Independent reviews of a pull request by different assistants, decided by quorum.",
			Input: "pr", Seats: 4, People: 1, Quorum: 3, Assistants: []string{"claude", "codex", "gemini"}, MaxMinutes: 150,
			Unready: []string{"this greenhouse isn't signed in to Gemini; add a key in Settings or pick another agent"}},
	}
}

func demoCheckRun(r fleet.RunRequest) (string, error) {
	if strings.TrimSpace(r.Input) == "" {
		return "", errors.New("playbook " + r.Playbook + " needs a question or text to work on")
	}
	return "Council on “" + r.Input + "”: 3 members (Claude, Codex, Gemini) answer independently, quorum 2, at most 30 minutes, 4Gi of memory.", nil
}

func demoSeeded() []fleet.RunView {
	now := time.Now()
	return []fleet.RunView{
		{Lead: "s-council", Playbook: "council", Title: "Council", Input: "Should we commit vendor/ for the CLI?", InputKind: "text",
			StartedAt: now.Add(-6 * time.Minute), Deadline: now.Add(24 * time.Minute), Options: []string{"yes", "no"},
			Votes: map[string]int32{"no": 1}, Quorum: 2, Open: true,
			Seats: []fleet.SeatView{
				{Name: "s-c1", Role: "member", Who: "Claude", State: "voted", Decision: "no", Confidence: 78, Findings: 4},
				{Name: "s-c2", Role: "member", Who: "Codex", State: "pending"},
				{Name: "s-c3", Role: "member", Who: "Gemini", State: "pending"},
			}},
		{Lead: "s-panel", Playbook: "review-panel", Title: "Review panel", Input: "acme/api#412", InputKind: "pr",
			StartedAt: now.Add(-3 * time.Hour), Deadline: now.Add(-30 * time.Minute), Options: []string{"approve", "reject"},
			Votes: map[string]int32{"approve": 3, "reject": 1}, Quorum: 3, Decided: true, Decision: "approve", Over: true,
			Summary: "Approve. Three of four reviewers approved; the migration is reversible and covered by tests. Minority point: the retry loop has no cap.",
			Seats: []fleet.SeatView{
				{Name: "s-p1", Role: "reviewer", Who: "Claude Opus", State: "voted", Decision: "approve", Confidence: 82, Findings: 3},
				{Name: "s-p2", Role: "reviewer", Who: "Codex", State: "voted", Decision: "approve", Confidence: 74, Findings: 2},
				{Name: "s-p3", Role: "reviewer", Who: "Gemini", State: "voted", Decision: "reject", Confidence: 61, Findings: 5},
				{Name: "s-p4", Role: "reviewer", Who: "Claude Sonnet", State: "voted", Decision: "approve", Confidence: 70, Findings: 1},
				{Name: "s-p5-vote", Role: "reviewer", Who: "teammate", Human: true, State: "not reached"},
			}},
	}
}

func (a *App) demoRuns() []fleet.RunView {
	demoRunsMu.Lock()
	defer demoRunsMu.Unlock()
	if demoRunList == nil {
		demoRunList = demoSeeded()
	}
	return append([]fleet.RunView(nil), demoRunList...)
}

func (a *App) demoStartRun(r fleet.RunRequest) (string, error) {
	if _, err := demoCheckRun(r); err != nil {
		return "", err
	}
	a.demoRuns()
	demoRunsMu.Lock()
	defer demoRunsMu.Unlock()
	now := time.Now()
	run := fleet.RunView{Lead: "s-new-run", Playbook: r.Playbook, Title: strings.ToUpper(r.Playbook[:1]) + r.Playbook[1:], Input: r.Input,
		InputKind: "text", StartedAt: now, Deadline: now.Add(30 * time.Minute), Options: []string{"yes", "no"},
		Votes: map[string]int32{}, Quorum: 2, Open: true,
		Seats: []fleet.SeatView{{Name: "s-n1", Who: "Claude", State: "pending"}, {Name: "s-n2", Who: "Codex", State: "pending"}, {Name: "s-n3", Who: "Gemini", State: "pending"}}}
	demoRunList = append([]fleet.RunView{run}, demoRunList...)
	return run.Lead, nil
}

func (a *App) demoCleanRuns() []string {
	a.demoRuns()
	demoRunsMu.Lock()
	defer demoRunsMu.Unlock()
	var gone []string
	for i := range demoRunList {
		if demoRunList[i].Over && !demoRunList[i].Cleaned {
			demoRunList[i].Cleaned = true
			for _, s := range demoRunList[i].Seats {
				gone = append(gone, s.Name)
			}
		}
	}
	return gone
}
