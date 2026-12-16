package main

import (
	"errors"
	"fmt"
	"testing"

	"k8s.io/apimachinery/pkg/api/meta"
	"k8s.io/apimachinery/pkg/runtime/schema"

	agentsv1 "github.com/tiny-systems/tiny/api/v1alpha1"
	"github.com/tiny-systems/tiny/pkg/fleet"
)

// A helper's draft reaches the window as a card that knows which request
// it answers and which draft the helper would send.
func TestAskingCarriesRequestCard(t *testing.T) {
	q := &agentsv1.Question{}
	q.Name = "q-draft"
	q.Spec.Text = "Reply to the billing helper?"
	q.Spec.Options = []string{"Accept", "Counter", "Don't send"}
	q.Spec.Action = &agentsv1.QuestionAction{Type: agentsv1.ActionSendRequest, Params: map[string]string{
		"request": "r-1", "session": "s-fern", "title": "Export CSV",
		"drafts":    `[{"label":"Accept","intent":"accept","text":"Yes."},{"label":"Counter","intent":"propose","text":"Only monthly.","link":"https://x/y"}]`,
		"suggested": "Accept", "proposal": "m2", "to": "s-rue",
	}}
	f := fleetFrom(Fleet{}, fleet.Snapshot{Rows: []fleet.Row{{Name: "s-fern", Question: q}}})
	got := f.Rows[0].Question
	if got == nil || got.Request == nil {
		t.Fatalf("no request card: %+v", got)
	}
	c := got.Request
	if c.Request != "r-1" || c.Title != "Export CSV" || c.Suggested != "Accept" {
		t.Errorf("card %+v", c)
	}
	want := []RequestDraft{{Label: "Accept", Intent: "accept", Text: "Yes."}, {Label: "Counter", Intent: "propose", Text: "Only monthly.", Link: "https://x/y"}}
	if len(c.Drafts) != 2 || c.Drafts[0] != want[0] || c.Drafts[1] != want[1] {
		t.Errorf("drafts %+v, want %+v", c.Drafts, want)
	}
	if c.Proposal != "m2" || c.To != "s-rue" {
		t.Errorf("proposal %q to %q", c.Proposal, c.To)
	}

	// Other actions carry no card.
	q.Spec.Action = &agentsv1.QuestionAction{Type: "exposePort"}
	f = fleetFrom(Fleet{}, fleet.Snapshot{Rows: []fleet.Row{{Name: "s-fern", Question: q}}})
	if f.Rows[0].Question.Request != nil {
		t.Error("an exposePort card has a request card")
	}
}

// The demo greenhouse has two owners, an open session each, and one
// request waiting for me with a draft to approve.
func TestDemoRequests(t *testing.T) {
	a := &App{}
	list, err := a.Requests(demoTarget())
	if err != nil {
		t.Fatal(err)
	}
	waiting := 0
	for _, r := range list {
		if r.WaitsForMe {
			waiting++
			if r.State != "proposed" || len(r.Drafts) == 0 {
				t.Errorf("waiting request %+v", r)
			}
			got, err := a.Request(demoTarget(), r.Name)
			if err != nil || got.Name != r.Name {
				t.Errorf("Request(%s) = %+v, %v", r.Name, got, err)
			}
		}
	}
	if waiting != 1 {
		t.Fatalf("%d requests wait for me, want 1: %+v", waiting, list)
	}
	owners, open := map[string]bool{}, 0
	var card *Asking
	for _, r := range demoFleet().Rows {
		if r.Owner != "" {
			owners[r.Owner] = true
		}
		if r.CollabOpen {
			open++
			if r.About == "" {
				t.Errorf("%s is open without saying what for", r.Name)
			}
		}
		if r.Question != nil && r.Question.Request != nil {
			card = r.Question
		}
	}
	if len(owners) != 2 || open != 2 {
		t.Errorf("owners %v, open sessions %d", owners, open)
	}
	if card == nil || card.Request.Request != list[0].Name {
		t.Errorf("demo has no draft card for the request: %+v", card)
	}
	if err := a.SetCollaboration(demoTarget(), "s-basil", true, "Emails"); err != nil {
		t.Errorf("SetCollaboration in the demo: %v", err)
	}
}

// The draft shows in its helper's conversation too, with its drafts as
// structure: the chat card never reads them out of the flat text.
func TestDemoConversationCarriesDraft(t *testing.T) {
	var draft *Message
	for _, m := range demoConversation("s-basil") {
		if m.Question == "q-basil-draft" {
			draft = &m
		}
	}
	if draft == nil || !draft.Open || draft.Request == nil {
		t.Fatalf("s-basil's conversation has no open draft card: %+v", draft)
	}
	if got := len(draft.Request.Drafts); got != 2 || draft.Request.Drafts[0].Label != draft.Request.Suggested {
		t.Fatalf("drafts = %+v, suggested %q", draft.Request.Drafts, draft.Request.Suggested)
	}
}

// A greenhouse whose runtime predates requests has no Request kind: the
// window hears what to do, not the API server's words.
func TestRequestsOnOldRuntimeSayUpdate(t *testing.T) {
	gk := schema.GroupKind{Group: "agents.tinysystems.io", Kind: "Request"}
	for _, err := range []error{
		&meta.NoKindMatchError{GroupKind: gk, SearchedVersions: []string{"v1alpha1"}},
		fmt.Errorf("list: %w", &meta.NoKindMatchError{GroupKind: gk}),
		errors.New("the server could not find the requested resource (get requests.agents.tinysystems.io)"),
	} {
		got := requestsErr(err)
		if got == nil || got.Error() != requestsPredate {
			t.Errorf("%v -> %v", err, got)
		}
	}
	other := errors.New(`requests.agents.tinysystems.io "r-1" not found`)
	if requestsErr(other) != other || requestsErr(nil) != nil {
		t.Error("other errors must pass through")
	}
}
