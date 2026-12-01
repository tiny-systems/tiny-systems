package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestMacIndex(t *testing.T) {
	root := t.TempDir()
	proj := filepath.Join(root, "claude", "-proj")
	if err := os.MkdirAll(filepath.Join(proj, "abc", "subagents"), 0o755); err != nil {
		t.Fatal(err)
	}
	log := filepath.Join(proj, "abc.jsonl")
	lines := `{"type":"user","cwd":"/work/shop","timestamp":"2026-12-01T09:00:00Z","message":{"role":"user","content":"Fix the checkout button colour"}}
{"type":"assistant","timestamp":"2026-12-01T09:01:00Z","message":{"role":"assistant","content":[{"type":"text","text":"The checkout button now uses the brand green."},{"type":"tool_use","name":"Edit"}]}}
{"type":"user","timestamp":"2026-12-01T09:01:30Z","message":{"role":"user","content":[{"type":"tool_result","content":"checkout ok"}]}}
`
	if err := os.WriteFile(log, []byte(lines), 0o600); err != nil {
		t.Fatal(err)
	}
	_ = os.WriteFile(filepath.Join(proj, "abc", "subagents", "x.jsonl"), []byte(lines), 0o600)

	x := &macIndex{path: filepath.Join(root, "idx")}
	x.refresh(filepath.Join(root, "claude"), "", time.Now())
	got := x.search("CHECKOUT", "/home")
	if len(got) != 1 || got[0].Dir != "/work/shop" || len(got[0].Hits) != 2 || got[0].Hits[0].Kind != kindText {
		t.Fatalf("search = %+v", got)
	}

	// A new line and a partial one: only the whole line is read.
	f, _ := os.OpenFile(log, os.O_APPEND|os.O_WRONLY, 0)
	_, _ = f.WriteString(`{"type":"user","timestamp":"2026-12-01T10:00:00Z","message":{"role":"user","content":"also the checkout footer"}}` + "\n" + `{"type":"user","mess`)
	_ = f.Close()
	y := &macIndex{path: x.path} // loads what x saved
	y.refresh(filepath.Join(root, "claude"), "", time.Now())
	got = y.search("checkout", "/home")
	if len(got[0].Hits) != 3 || !strings.Contains(got[0].Hits[0].Text, "footer") {
		t.Fatalf("after append = %+v", got[0].Hits)
	}
	if got := y.search("tool_result", "/home"); len(got) != 0 {
		t.Fatalf("tool output searched: %+v", got)
	}
}
