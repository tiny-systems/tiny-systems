package main

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"time"
)

func TestMacSessions(t *testing.T) {
	root := t.TempDir()
	home := t.TempDir()
	proj := filepath.Join(home, "shop")
	gone := filepath.Join(home, "deleted")
	if err := os.Mkdir(proj, 0o755); err != nil {
		t.Fatal(err)
	}
	write := func(slug, name, body string, at time.Time) {
		dir := filepath.Join(root, slug)
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
		p := filepath.Join(dir, name)
		if err := os.WriteFile(p, []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
		if err := os.Chtimes(p, at, at); err != nil {
			t.Fatal(err)
		}
	}
	now := time.Now()
	write("shop", "a.jsonl", `{"type":"user","cwd":"`+proj+`","message":{"content":"<command-name>/clear</command-name>"}}
{"type":"user","cwd":"`+proj+`","message":{"content":[{"type":"text","text":"Fix the   checkout\ntest"}]}}
`, now.Add(-time.Hour))
	write("gone", "b.jsonl", `{"type":"user","cwd":"`+gone+`","message":{"content":"hi"}}`, now)
	write("home", "c.jsonl", `{"type":"user","cwd":"`+home+`","message":{"content":"hi"}}`, now)
	write("old", "d.jsonl", `{"type":"user","cwd":"`+proj+`","message":{"content":"old"}}`, now.Add(-60*24*time.Hour))

	got := macSessionsIn(root, home, now)
	withRecentLines(got)
	if len(got) != 1 {
		t.Fatalf("got %d sessions: %+v", len(got), got)
	}
	if got[0].Dir != proj || got[0].First != "Fix the checkout test" || got[0].Recent {
		t.Errorf("got %+v", got[0])
	}
	if want := []MacLine{{Who: "you", Text: "Fix the checkout test"}}; !reflect.DeepEqual(got[0].Last, want) {
		t.Errorf("last = %+v, want %+v", got[0].Last, want)
	}
}

func TestLocalTranscript(t *testing.T) {
	p := filepath.Join(t.TempDir(), "a.jsonl")
	body := `{"type":"user","timestamp":"2026-12-01T10:00:00Z","message":{"role":"user","content":"Fix the checkout test"}}
{"type":"assistant","timestamp":"2026-12-01T10:00:05Z","message":{"role":"assistant","content":[{"type":"text","text":"On it."}]}}
{"type":"assistant","timestamp":"2026-12-01T10:00:09Z","message":{"role":"assistant","content":[{"type":"text","text":"Done: the test passes."}]}}`
	if err := os.WriteFile(p, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
	v, err := localTranscript(p)
	if err != nil {
		t.Fatal(err)
	}
	var kinds, last string
	for _, e := range v.Entries {
		kinds += e.Kind + " "
		last = e.Text
	}
	// The last line has no newline and still counts.
	if kinds != "you text text " || last != "Done: the test passes." || v.Earlier || v.Agent != agentClaude {
		t.Errorf("got %q last %q earlier %v agent %q", kinds, last, v.Earlier, v.Agent)
	}
}
