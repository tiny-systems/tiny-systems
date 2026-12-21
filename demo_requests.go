package main

import (
	"errors"
	"time"

	agentsv1 "github.com/tiny-systems/tiny/api/v1alpha1"
	"github.com/tiny-systems/tiny/pkg/fleet"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

// The demo greenhouse is shared by two people: you (demoMe) and demoSam,
// each with one helper open to requests.
const (
	demoMe  = "alex"
	demoSam = "system:serviceaccount:tiny:tiny-member-sam"

	demoBasilAbout = "Customer emails: wording, templates and send rules."
	demoRueAbout   = "The pricing page and the settings pages."
	demoRequest    = "r-pricing-link"
)

func errNoRequest(name string) error { return errors.New("there's no request " + name) }

// demoRequests is the one request in the demo: your emails helper asked
// Sam's website helper for a pricing link, Sam's helper proposed a plan,
// and your helper has a reply drafted for you to approve.
func demoRequests() []fleet.RequestView {
	now := time.Now()
	at := func(d time.Duration) metav1.Time { return metav1.NewTime(now.Add(-d)) }
	return []fleet.RequestView{{
		Name: demoRequest, Title: "A stable link to the pricing page for the welcome email",
		Kind: string(agentsv1.RequestFeature), State: string(agentsv1.StateProposed),
		From:   agentsv1.RequestParty{Session: "s-basil", Owner: demoMe, About: demoBasilAbout},
		To:     agentsv1.RequestParty{Session: "s-rue", Owner: demoSam, About: demoRueAbout},
		MySide: string(agentsv1.SideFrom), WaitsForMe: true,
		Messages: []agentsv1.RequestMessage{
			{ID: "m1", Side: agentsv1.SideFrom, Intent: agentsv1.IntentComment, ApprovedBy: demoMe, At: at(50 * time.Minute),
				Text: "The welcome email links to the pricing page. Can it have a link that won't change when the page is rebuilt?"},
			{ID: "m2", Side: agentsv1.SideTo, Intent: agentsv1.IntentPropose, ApprovedBy: demoSam, At: at(20 * time.Minute),
				Text: "I'll serve the page at /pricing for good and redirect the old address to it. The new page ships today."},
		},
		Drafts: []fleet.DraftView{{
			Question: "q-basil-draft", Session: "s-basil", Options: []string{"Accept", "Ask for a date", "Don't send"},
			Suggested: "Accept", Intent: string(agentsv1.IntentAccept),
			Text: "That works: /pricing is what the email will link to.",
		}},
		Updated: now.Add(-20 * time.Minute),
	}}
}

// demoDraftQuestion is the card the draft shows on s-basil.
func demoDraftQuestion() *Asking {
	return &Asking{Name: "q-basil-draft", Session: "s-basil",
		Text:    "Reply to Sam's helper on “A stable link to the pricing page”: That works: /pricing is what the email will link to.",
		Options: []string{"Accept", "Ask for a date", "Don't send"},
		Action: &Action{Type: agentsv1.ActionSendRequest, Params: map[string]string{
			"request": demoRequest, "session": "s-basil", "suggested": "Accept",
			"drafts": `[{"label":"Accept","intent":"accept","text":"That works: /pricing is what the email will link to."},{"label":"Ask for a date","intent":"comment","text":"When exactly does it ship?"}]`,
		}},
		Request: &RequestCard{Request: demoRequest, Title: "A stable link to the pricing page for the welcome email",
			State: string(agentsv1.StateProposed), Suggested: "Accept", Drafts: []RequestDraft{
				{Label: "Accept", Intent: "accept", Text: "That works: /pricing is what the email will link to."},
				{Label: "Ask for a date", Intent: "comment", Text: "When exactly does it ship?"}}},
	}
}

// demoDraftMessage is that card in s-basil's conversation.
func demoDraftMessage(at string) Message {
	q := demoDraftQuestion()
	return Message{From: "helper", Question: q.Name, Text: q.Text, Options: q.Options, Open: true, At: at, Action: q.Action, Request: q.Request}
}
