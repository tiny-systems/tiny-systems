package main

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"k8s.io/apimachinery/pkg/api/meta"

	agentsv1 "github.com/tiny-systems/tiny/api/v1alpha1"
	"github.com/tiny-systems/tiny/pkg/fleet"
)

// RequestCard is what a helper's draft shows on its card: which request
// it belongs to and which of its drafts the helper would send. The full
// text of the suggestion is the card's own text.
type RequestCard struct {
	Request   string `json:"request,omitempty"` // empty for a draft that opens a new request
	Title     string `json:"title,omitempty"`
	State     string `json:"state,omitempty"`
	Suggested string `json:"suggested"` // the label of one of Drafts
	// To is the session a new request goes to; Proposal the pending
	// proposal an accept would accept.
	To       string `json:"to,omitempty"`
	Proposal string `json:"proposal,omitempty"`
	// Drafts are the messages the helper offers, as the params carry them:
	// the window shows these, not the card's flat text.
	Drafts []RequestDraft `json:"drafts"`
}

// RequestDraft is one message a helper offers to send.
type RequestDraft struct {
	Label  string `json:"label"`
	Intent string `json:"intent"`
	Text   string `json:"text"`
	Link   string `json:"link,omitempty"`
}

// requestCardOf reads a sendRequest question's params; nil for any other
// question, or params that don't read.
func requestCardOf(q *agentsv1.Question) *RequestCard {
	if q == nil || q.Spec.Action == nil || q.Spec.Action.Type != agentsv1.ActionSendRequest {
		return nil
	}
	m := q.Spec.Action.Params
	c := &RequestCard{Request: m["request"], Title: m["title"], State: m["state"], Suggested: m["suggested"], To: m["to"], Proposal: m["proposal"], Drafts: []RequestDraft{}}
	var drafts []RequestDraft
	if json.Unmarshal([]byte(m["drafts"]), &drafts) == nil {
		c.Drafts = append(c.Drafts, drafts...)
	}
	return c
}

// requestsPredate is what a greenhouse whose runtime has no Request kind
// says in the window.
const requestsPredate = "This greenhouse's runtime predates requests — update its runtime"

// requestsErr turns "this cluster has no Request kind" into words saying
// what to do; any other error passes through.
func requestsErr(err error) error {
	if err == nil {
		return nil
	}
	if meta.IsNoMatchError(err) || strings.Contains(err.Error(), "no matches for kind") ||
		strings.Contains(err.Error(), "the server could not find the requested resource") {
		return errors.New(requestsPredate)
	}
	return err
}

// Requests lists the requests either side of which you own, newest first.
func (a *App) Requests(t Target) ([]fleet.RequestView, error) {
	if isDemo(t) {
		return demoRequests(), nil
	}
	var out []fleet.RequestView
	err := a.withStore(t, func(ctx context.Context, s *fleet.Client) (err error) {
		out, err = s.Requests(ctx)
		return err
	})
	return out, requestsErr(err)
}

// Request reads one request with its thread and the drafts waiting on you.
func (a *App) Request(t Target, name string) (fleet.RequestView, error) {
	if isDemo(t) {
		for _, r := range demoRequests() {
			if r.Name == name {
				return r, nil
			}
		}
		return fleet.RequestView{}, errNoRequest(name)
	}
	var out fleet.RequestView
	err := a.withStore(t, func(ctx context.Context, s *fleet.Client) (err error) {
		out, err = s.Request(ctx, name)
		return err
	})
	return out, requestsErr(err)
}

// SetCollaboration opens or closes a helper to requests from other
// people's helpers, and says what it can be asked for.
func (a *App) SetCollaboration(t Target, session string, open bool, about string) error {
	about = strings.TrimSpace(about)
	if isDemo(t) {
		return nil
	}
	return a.withStore(t, func(ctx context.Context, s *fleet.Client) error {
		return s.SetCollaboration(ctx, session, open, about)
	})
}
