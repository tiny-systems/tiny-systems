package main

// A helper's conversation comes home into the records this Mac's
// assistant reads for the new folder, its folder rewritten to that one.

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestPlaceConversation(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("CODEX_HOME", filepath.Join(home, ".codex"))
	dest := filepath.Join(home, "code", "shop")
	raw := []byte(`{"cwd":"/workspace/repo","message":"hi"}` + "\n" + `{"cwd":"/workspace/repo/src"}` + "\n")

	if err := placeConversation(agentClaude, "/workspace/.claude/projects/-workspace-repo/abc-123.jsonl", dest, raw); err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(filepath.Join(transcriptDir(dest), "abc-123.jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(got), `"cwd":"`+dest+`"`) || !strings.Contains(string(got), `"cwd":"`+dest+`/src"`) {
		t.Fatalf("cwd not moved to %s:\n%s", dest, got)
	}
	if err := placeConversation(agentClaude, "/workspace/.claude/projects/-workspace-repo/abc-123.jsonl", dest, raw); err == nil {
		t.Fatal("an existing conversation was overwritten")
	}

	if err := placeConversation(agentCodex, "/workspace/.codex/sessions/2026/11/30/rollout-x.jsonl", dest, raw); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(home, ".codex", "sessions", "2026", "11", "30", "rollout-x.jsonl")); err != nil {
		t.Fatal(err)
	}

	for _, bad := range []string{"/workspace/.claude/projects/-workspace-repo/a b.jsonl", "/workspace/.claude/projects/-workspace-repo/notes.txt"} {
		if err := placeConversation(agentClaude, bad, dest, raw); err == nil {
			t.Errorf("%s was placed", bad)
		}
	}
	if err := placeConversation(agentCodex, "/workspace/.codex/sessions/../../x/rollout-y.jsonl", dest, raw); err == nil {
		t.Error("a Codex rollout outside the date folders was placed")
	}
	if err := placeConversation(agentCodex, "/etc/rollout-x.jsonl", dest, raw); err == nil {
		t.Error("a Codex rollout outside its sessions folder was placed")
	}
}

func TestMovedImage(t *testing.T) {
	for in, want := range map[string]string{
		"": "", "ghcr.io/tiny-systems/agent:0.19.15": "", "ghcr.io/tiny-systems/agent@sha256:ab": "",
		"registry.example:5000/me/agent:main": "registry.example:5000/me/agent:main",
	} {
		if got := movedImage(in); got != want {
			t.Errorf("movedImage(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestHomeSafe(t *testing.T) {
	raw := []byte(`{"type":"user","permissionMode":"bypassPermissions","message":"hi"}` + "\n" +
		`{"type":"turn_context","payload":{"cwd":"/x","approval_policy":"never","sandbox_policy":{"type":"danger-full-access"},"model":"gpt"}}` + "\n" +
		`{"type":"assistant","message":"the word approval_policy in text"}`)
	got := string(homeSafe(raw))
	for _, bad := range []string{"bypassPermissions", `"never"`, "danger-full-access"} {
		if strings.Contains(got, bad) {
			t.Errorf("%s survived:\n%s", bad, got)
		}
	}
	for _, want := range []string{`"permissionMode":"default"`, `"approval_policy":"on-request"`, `"sandbox_policy":{"type":"read-only"}`, `"model":"gpt"`, `"message":"the word approval_policy in text"`} {
		if !strings.Contains(got, want) {
			t.Errorf("missing %s:\n%s", want, got)
		}
	}
}
