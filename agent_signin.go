package main

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/tiny-systems/tiny/pkg/fleet"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// The agents, as sessions and tiny name them.
const (
	agentClaude = "claude"
	agentCodex  = "codex"
	agentGemini = "gemini"
)

// signInTimeout bounds a whole account sign-in: the pod starting, the
// person in the browser, the token coming back.
const signInTimeout = 12 * time.Minute

// errAllowList prefixes a sign-in refused by the garden's allow-list; the
// hosts follow, space-separated, for the window to offer allowing.
const errAllowList = "allow-list: "

// signIns holds the cancel of the account sign-in in progress, if any.
var signIns struct {
	sync.Mutex
	cancel context.CancelFunc
}

// AgentSignIn signs a garden's helpers in with the person's own account
// (Claude, ChatGPT or Google). The agent's own login runs in a short-lived
// pod in the garden, so nothing is installed on this Mac; the sign-in
// page opens in the browser and comes back to it. The credential goes
// straight into the garden and is never logged or returned. Events
// "signin:step" (agent, step) report progress.
func (a *App) AgentSignIn(t Target, agent string) error {
	if agent == "" {
		agent = agentClaude
	}
	return a.runSignIn(t, agent, func(ctx context.Context, c *fleet.Client, key, value string) error {
		return storeSignIn(ctx, c, agent, key, []byte(value))
	})
}

// AgentSignInAccount signs in one more Claude account for a garden's model
// gateway, stored under label: the gateway switches to it when the
// accounts before it reach their usage limit. The browser must be signed
// in to that other Claude account.
func (a *App) AgentSignInAccount(t Target, label string) error {
	return a.runSignIn(t, agentClaude, func(ctx context.Context, c *fleet.Client, key, value string) error {
		token := strings.TrimSpace(value)
		if k, err := claudeKey(token); err != nil || k != keyOAuth {
			return errors.New("the Claude sign-in didn't produce a subscription token")
		}
		return c.AddAccount(ctx, label, "oauth", token)
	})
}

// runSignIn runs an agent's login in the garden and hands what it produced
// to store, which keeps it in the garden.
func (a *App) runSignIn(t Target, agent string, store func(ctx context.Context, c *fleet.Client, key, value string) error) error {
	if isDemo(t) {
		return errNotInDemo
	}
	c, err := a.store(t)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(a.ctx, signInTimeout)
	defer cancel()
	signIns.Lock()
	if signIns.cancel != nil {
		signIns.cancel()
	}
	signIns.cancel = cancel
	signIns.Unlock()

	key, value, err := c.SignIn(ctx, agent, fleet.SignInOpts{
		Open: func(u string) error { a.openURL(u); return nil },
		Step: func(st fleet.SignInStep) { a.emit("signin:step", agent, string(st)) },
	})
	var missing *fleet.MissingHostsError
	switch {
	case errors.As(err, &missing):
		return errors.New(errAllowList + strings.Join(missing.Hosts, " "))
	case errors.Is(ctx.Err(), context.Canceled):
		return errors.New("sign-in cancelled")
	case errors.Is(ctx.Err(), context.DeadlineExceeded):
		return errors.New("the sign-in took too long: try again")
	case err != nil:
		return err
	}
	sctx, scancel := context.WithTimeout(a.ctx, time.Minute)
	defer scancel()
	return store(sctx, c, key, value)
}

// openURL opens a page in the default browser.
func (a *App) openURL(u string) { runtime.BrowserOpenURL(a.ctx, u) }

// AgentSignInCancel stops the account sign-in in progress.
func (a *App) AgentSignInCancel() {
	signIns.Lock()
	defer signIns.Unlock()
	if signIns.cancel != nil {
		signIns.cancel()
		signIns.cancel = nil
	}
}

// storeSignIn checks what a login produced and stores it the way the
// other sign-ins do, replacing the other kind for that agent.
func storeSignIn(ctx context.Context, c *fleet.Client, agent, key string, value []byte) error {
	switch agent {
	case agentClaude:
		token := strings.TrimSpace(string(value))
		if k, err := claudeKey(token); err != nil || k != keyOAuth {
			return errors.New("the Claude sign-in didn't produce a subscription token")
		}
		return storeClaudeToken(ctx, c, keyOAuth, token)
	case agentCodex:
		if err := checkCodexLogin(value); err != nil {
			return err
		}
		return editAgentEnv(ctx, c, func(d map[string][]byte) { withCodex(d, keyCodexAuth, value) })
	case agentGemini:
		if err := checkGeminiLogin(value); err != nil {
			return err
		}
		return editAgentEnv(ctx, c, func(d map[string][]byte) { withGemini(d, keyGeminiOAuth, value) })
	}
	return fmt.Errorf("no sign-in for %q (key %s)", agent, key)
}
