package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	agentsv1 "github.com/tiny-systems/tiny/api/v1alpha1"
	"github.com/tiny-systems/tiny/pkg/fleet"
	"sigs.k8s.io/controller-runtime/pkg/client"
)

// MoveHelper moves a helper to another garden and returns the new
// helper's name there. A helper is born in the target garden with the
// same assistant, model and size, waiting; the whole workspace (project
// with .git and uncommitted changes, conversation, outbox) streams into
// it straight from the old helper, and it carries on the conversation.
// The old helper is paused afterwards, not deleted: it stays as the copy
// to go back to until the person removes it. The target garden's own
// sign-ins are used; none travel.
func (a *App) MoveHelper(from Target, session string, to Target) (string, error) {
	if isDemo(from) || isDemo(to) {
		return "", errNotInDemo
	}
	if keyOfTarget(from) == keyOfTarget(to) {
		return "", errors.New("pick a different greenhouse")
	}
	src, row, err := a.findRow(from, session)
	if err != nil {
		return "", err
	}
	if row.Command {
		return "", errors.New("a command helper can't move")
	}
	dst, err := a.store(to)
	if err != nil {
		return "", err
	}
	ctx, cancel := context.WithTimeout(a.ctx, 30*time.Second)
	defer cancel()
	se := &agentsv1.Session{}
	if err := src.Kube.Client.Get(ctx, client.ObjectKey{Namespace: src.Kube.Namespace, Name: session}, se); err != nil {
		return "", err
	}
	opts := fleet.CreateOpts{
		Task: se.Spec.Task, Agent: se.Spec.Agent, Model: se.Spec.Model, Image: movedImage(se.Spec.Image), Handoff: true,
	}
	if r := se.Spec.Resources; r != nil {
		opts.CPU, opts.Memory = r.CPU, r.Memory
	}
	if row.Paused {
		// Its workspace is read from its own pod: wake it for the copy.
		if err := src.Resume(ctx, session); err != nil {
			return "", fmt.Errorf("wake %s for the move: %w", session, err)
		}
	}
	created, err := dst.Create(ctx, opts)
	if err != nil {
		return "", err
	}
	name := created.Name
	a.setShipping(to, name, "waiting for a machine")
	go a.move(from, src, session, to, dst, name, se.Spec.Agent)
	return name, nil
}

func (a *App) move(from Target, src *fleet.Client, session string, to Target, dst *fleet.Client, name, agent string) {
	defer guard("move", nil)
	set := func(stage string) { a.setShipping(to, name, stage) }
	defer a.setShipping(to, name, "")
	fail := func(err error) { a.emit("move:failed", name, session, plainError(err)) }
	ctx, cancel := context.WithTimeout(a.ctx, 45*time.Minute)
	defer cancel()

	srcPod, err := waitBorn(ctx, src, session)
	if err != nil {
		fail(fmt.Errorf("the original didn't start: %w", err))
		return
	}
	dstPod, err := waitBorn(ctx, dst, name)
	if err != nil {
		fail(err)
		return
	}
	set("copying the workspace")
	last := time.Time{}
	err = fleet.CopyWorkspace(ctx, src, srcPod, dst, dstPod, func(n int64) {
		if time.Since(last) > time.Second {
			last = time.Now()
			set(fmt.Sprintf("copying the workspace (%s)", sizeLabel(n)))
		}
	})
	if err != nil {
		fail(err)
		return
	}
	copied := Copied{From: session, FromKey: keyOfTarget(from), LeftBehind: true}
	w, ok := summarizeRemote(ctx, dst, dstPod)
	copied.WorkspaceSummary, copied.Unknown = w, !ok
	if conv, err := dst.LatestConversation(ctx, dstPod, agent); err == nil && conv != "" {
		copied.Conversation = conversationName(agent)
	}
	if err := dst.MarkHandoffComplete(ctx, dstPod); err != nil {
		fail(err)
		return
	}
	// The original rests as the copy to go back to.
	if err := src.Pause(ctx, session); err != nil {
		a.emit("move:done", name, session, "the original couldn't be paused: "+plainError(err), copied)
		return
	}
	a.emit("move:done", name, session, "", copied)
}

// waitBorn waits until a session's pod runs and returns it.
func waitBorn(ctx context.Context, s *fleet.Client, name string) (string, error) {
	for {
		stage, pod, failure, err := s.Birth(ctx, name)
		if err != nil {
			return "", err
		}
		if failure != "" {
			return "", errors.New(failure)
		}
		if stage == "" {
			return pod, nil
		}
		select {
		case <-ctx.Done():
			return "", ctx.Err()
		case <-time.After(2 * time.Second):
		}
	}
}

func keyOfTarget(t Target) string { return t.Context + "/" + t.Namespace }

func sizeLabel(n int64) string {
	switch {
	case n >= 1<<30:
		return fmt.Sprintf("%.1f GB", float64(n)/(1<<30))
	case n >= 1<<20:
		return fmt.Sprintf("%d MB", n>>20)
	default:
		return fmt.Sprintf("%d KB", n>>10)
	}
}

// MovedHome is where a helper's move to this Mac landed.
type MovedHome struct {
	Dest string `json:"dest"`
	// Resume is the command that carries the conversation on in Dest
	// ("" when only the project came: a Gemini helper, or none to bring).
	Resume string `json:"resume"`
	Note   string `json:"note,omitempty"`
	Copied Copied `json:"copied"`
}

// MoveToMac brings a helper home: its project into a new folder the
// person names (files and uncommitted changes, git history rebuilt from a
// bundle as Pull does), and its Claude Code or Codex conversation into
// this Mac's own records for that folder, so `claude --continue` or
// `codex resume --last` there picks it up. The helper is paused after,
// not removed. Dest is "" if cancelled.
func (a *App) MoveToMac(t Target, session string) (MovedHome, error) {
	pulled, err := a.Pull(t, session)
	if err != nil || pulled.Dest == "" {
		return MovedHome{}, err
	}
	out := MovedHome{Dest: pulled.Dest, Note: pulled.Note,
		Copied: Copied{WorkspaceSummary: summarizeLocal(pulled.Dest), From: session, FromKey: keyOfTarget(t), LeftBehind: true}}
	store, row, err := a.findRow(t, session)
	if err != nil {
		return out, err
	}
	ctx, cancel := context.WithTimeout(a.ctx, 10*time.Minute)
	defer cancel()
	se := &agentsv1.Session{}
	if err := store.Kube.Client.Get(ctx, client.ObjectKey{Namespace: store.Kube.Namespace, Name: session}, se); err != nil {
		return out, err
	}
	agent := se.Spec.Agent
	if agent == "" {
		agent = agentClaude
	}
	if agent == agentClaude || agent == agentCodex {
		remote, err := store.LatestConversation(ctx, row.Pod, agent)
		if err != nil {
			return out, err
		}
		if remote != "" {
			raw, err := store.ReadFile(ctx, row.Pod, remote, 512<<20)
			if err != nil {
				return out, err
			}
			if err := placeConversation(agent, remote, pulled.Dest, raw); err != nil {
				return out, err
			}
			out.Copied.Conversation = conversationName(agent)
			out.Resume = "claude --continue"
			if agent == agentCodex {
				out.Resume = "codex resume --last"
			}
		}
	}
	if err := store.Pause(ctx, session); err != nil {
		return out, fmt.Errorf("the project and conversation are in %s, but the helper couldn't be paused: %w", pulled.Dest, err)
	}
	return out, nil
}

var (
	safeConversationName = regexp.MustCompile(`^[A-Za-z0-9._-]+\.jsonl$`)
	codexDay             = regexp.MustCompile(`^/[0-9]{4}/[0-9]{2}/[0-9]{2}$`)
)

// homeSafe takes back what a helper's conversation granted inside its
// sandbox before it lands on this Mac: a helper runs with every
// permission (Claude Code's bypassPermissions, Codex's "never ask" and
// full access), and those are recorded in the conversation. On this Mac
// they become the assistants' asking defaults; everything else is kept.
func homeSafe(raw []byte) []byte {
	lines := bytes.Split(raw, []byte("\n"))
	for i, l := range lines {
		if !bytes.Contains(l, []byte(`"permissionMode"`)) && !bytes.Contains(l, []byte(`"approval_policy"`)) && !bytes.Contains(l, []byte(`"sandbox_policy"`)) {
			continue
		}
		var m map[string]any
		if json.Unmarshal(l, &m) != nil {
			continue
		}
		fix := func(o map[string]any) {
			if _, ok := o["permissionMode"]; ok {
				o["permissionMode"] = "default"
			}
			if _, ok := o["approval_policy"]; ok {
				o["approval_policy"] = "on-request"
			}
			if _, ok := o["sandbox_policy"]; ok {
				o["sandbox_policy"] = map[string]any{"type": "read-only"}
			}
		}
		fix(m)
		if p, ok := m["payload"].(map[string]any); ok {
			fix(p)
		}
		if b, err := json.Marshal(m); err == nil {
			lines[i] = b
		}
	}
	return bytes.Join(lines, []byte("\n"))
}

// placeConversation writes a helper's conversation where this Mac's
// assistant looks for dest's conversations, its folder rewritten from
// the helper's to dest. Never overwrites.
func placeConversation(agent, remote, dest string, raw []byte) error {
	name := path.Base(remote)
	if !safeConversationName.MatchString(name) {
		return fmt.Errorf("unexpected conversation file %q", name)
	}
	raw = homeSafe(rewriteCwd(raw, "/workspace/repo", dest))
	var local string
	switch agent {
	case agentCodex:
		rel, ok := strings.CutPrefix(path.Dir(remote), "/workspace/.codex/sessions")
		if !ok || !codexDay.MatchString(rel) {
			return fmt.Errorf("unexpected conversation path %q", remote)
		}
		local = filepath.Join(codexSessionsRoot(), filepath.FromSlash(strings.TrimPrefix(rel, "/")), name)
	default:
		local = filepath.Join(transcriptDir(dest), name)
	}
	if err := os.MkdirAll(filepath.Dir(local), 0o700); err != nil {
		return err
	}
	f, err := os.OpenFile(local, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	_, err = f.Write(raw)
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	return err
}

// movedImage is the image a moved helper asks for: a custom one the
// person picked travels; tiny's own agent image does not, so the target
// garden uses the release it runs instead of the old garden's pin.
func movedImage(image string) string {
	if strings.HasPrefix(image, "ghcr.io/tiny-systems/agent:") || strings.HasPrefix(image, "ghcr.io/tiny-systems/agent@") {
		return ""
	}
	return image
}

// conversationName is how the app names an assistant's conversation.
func conversationName(agent string) string {
	if agent == agentCodex {
		return "Codex"
	}
	return "Claude Code"
}
