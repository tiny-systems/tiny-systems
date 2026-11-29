package main

import (
	"os"
	"path/filepath"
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
	if len(got) != 1 {
		t.Fatalf("got %d sessions: %+v", len(got), got)
	}
	if got[0].Dir != proj || got[0].First != "Fix the checkout test" || got[0].Recent {
		t.Errorf("got %+v", got[0])
	}
}
