package main

// Codex conversations on this Mac are listed with their folder and first
// prompt, and moving one rewrites the folder it ran in to the helper's.

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func writeRollout(t *testing.T, root, day, name, cwd, prompt string) string {
	t.Helper()
	p := filepath.Join(root, day, "rollout-"+name+".jsonl")
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		t.Fatal(err)
	}
	body := `{"type":"session_meta","payload":{"id":"x","cwd":"` + cwd + `","originator":"codex-tui"}}` + "\n" +
		`{"type":"event_msg","payload":{"type":"user_message","message":"` + prompt + `"}}` + "\n" +
		`{"type":"turn_context","payload":{"cwd":"` + cwd + `/src","model":"gpt"}}` + "\n" +
		`{"type":"event_msg","payload":{"type":"agent_message","message":"see ` + cwd + `/README"}}` + "\n"
	if err := os.WriteFile(p, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestCodexMacSessions(t *testing.T) {
	root, home := t.TempDir(), t.TempDir()
	proj := filepath.Join(home, "shop")
	if err := os.MkdirAll(proj, 0o755); err != nil {
		t.Fatal(err)
	}
	older := writeRollout(t, root, "2026/11/01", "a", proj, "old  task")
	writeRollout(t, root, "2026/11/02", "b", proj, "fix   the cart\\nplease")
	writeRollout(t, root, "2026/11/02", "c", filepath.Join(home, "gone"), "folder deleted")
	writeRollout(t, root, "2026/11/02", "d", home, "in home")
	_ = os.Chtimes(older, time.Now().Add(-time.Hour), time.Now().Add(-time.Hour))

	got := codexMacSessions(root, home, time.Now())
	if len(got) != 1 {
		t.Fatalf("got %d sessions, want 1 (one per folder; deleted folders and home skipped): %+v", len(got), got)
	}
	if s := got[0]; s.Agent != agentCodex || s.Dir != proj || s.Name != "shop" || s.First != "fix the cart please" || !s.Recent {
		t.Fatalf("session = %+v", s)
	}
}

func TestRewriteCwd(t *testing.T) {
	raw := []byte(`{"payload":{"cwd":"/Users/me/shop"}}` + "\n" +
		`{"payload":{"cwd": "/Users/me/shop/src"}}` + "\n" +
		`{"payload":{"cwd":"/Users/me/shopping"}}` + "\n" +
		`{"payload":{"message":"/Users/me/shop stays in text"}}`)
	got := string(rewriteCwd(raw, "/Users/me/shop", "/workspace/repo"))
	for _, want := range []string{`"cwd":"/workspace/repo"}`, `"cwd": "/workspace/repo/src"`, `"cwd":"/Users/me/shopping"`, `"/Users/me/shop stays in text"`} {
		if !strings.Contains(got, want) {
			t.Errorf("missing %s in\n%s", want, got)
		}
	}
}

func TestStageCodexConversation(t *testing.T) {
	codexHome, proj := t.TempDir(), t.TempDir()
	t.Setenv("CODEX_HOME", codexHome)
	writeRollout(t, filepath.Join(codexHome, "sessions"), "2026/11/02", "b", proj, "go")
	stage, err := stageCodexConversation(proj)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = os.RemoveAll(stage) }()
	raw, err := os.ReadFile(filepath.Join(stage, "2026/11/02/rollout-b.jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(raw), `"cwd":"`+proj) || !strings.Contains(string(raw), `"cwd":"/workspace/repo"`) {
		t.Fatalf("cwd not moved to the helper's folder:\n%s", raw)
	}
	if _, err := stageCodexConversation(t.TempDir()); err == nil {
		t.Fatal("a folder without a Codex conversation staged one")
	}
}
