package main

import (
	"context"
	"errors"
	"time"
)

// keepWorking is what Keep working sends a helper that stopped.
const keepWorking = "Keep working: carry on with the task from where you stopped, without waiting for me. " +
	"If you need a decision, ask me with ask_human."

// KeepWorking sends a helper that finished its turn back to its task.
func (a *App) KeepWorking(t Target, session string) error {
	return a.SendMessage(t, session, keepWorking)
}

// KeepGoing says whether a helper goes back to work on its own each time
// it stops, until it says it's done. Only Claude Code helpers can; a
// helper that isn't running reads as off.
func (a *App) KeepGoing(t Target, session string) (bool, error) {
	if isDemo(t) {
		a.mu.Lock()
		defer a.mu.Unlock()
		return a.demoKeep[session], nil
	}
	store, row, err := a.findRow(t, session)
	if err != nil {
		return false, err
	}
	if row.Pod == "" || row.Phase != "Running" || orDefault(row.Agent, agentClaude) != agentClaude {
		return false, nil
	}
	ctx, cancel := context.WithTimeout(a.ctx, 10*time.Second)
	defer cancel()
	return store.KeepGoing(ctx, row.Pod)
}

// SetKeepGoing switches keep going on or off. It stops by itself when the
// helper says the task is done, after 30 rounds without a word from you,
// or when 3 rounds in a row change nothing.
func (a *App) SetKeepGoing(t Target, session string, on bool) error {
	if isDemo(t) {
		a.mu.Lock()
		defer a.mu.Unlock()
		if a.demoKeep == nil {
			a.demoKeep = map[string]bool{}
		}
		a.demoKeep[session] = on
		return nil
	}
	store, row, err := a.findRow(t, session)
	if err != nil {
		return err
	}
	if orDefault(row.Agent, agentClaude) != agentClaude {
		return errors.New("only Claude Code helpers can keep going on their own")
	}
	if row.Pod == "" || row.Phase != "Running" {
		return errors.New("resume the helper first")
	}
	ctx, cancel := context.WithTimeout(a.ctx, 15*time.Second)
	defer cancel()
	return store.SetKeepGoing(ctx, row.Pod, on)
}

// Suggestion is the next message a waiting Claude Code helper suggests,
// as its own input box shows it, or "".
func (a *App) Suggestion(t Target, session string) (string, error) {
	if isDemo(t) {
		if session == "s-sorrel" {
			return "Check the pricing and help links next", nil
		}
		return "", nil
	}
	store, row, err := a.findRow(t, session)
	if err != nil {
		return "", err
	}
	if row.Pod == "" || row.Phase != "Running" || orDefault(row.Agent, agentClaude) != agentClaude {
		return "", nil
	}
	ctx, cancel := context.WithTimeout(a.ctx, 10*time.Second)
	defer cancel()
	return store.Suggestion(ctx, row.Pod)
}
