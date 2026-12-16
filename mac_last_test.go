package main

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func writeLog(t *testing.T, body string) string {
	t.Helper()
	p := filepath.Join(t.TempDir(), "log.jsonl")
	if err := os.WriteFile(p, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
	return p
}

// The last few things said in a Claude Code conversation, oldest first:
// typed prompts and the assistant's text, never tool calls, tool results
// or commands.
func TestRecentLinesClaude(t *testing.T) {
	p := writeLog(t, `{"type":"user","message":{"content":"Fix the checkout"}}
{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Bash"}]}}
{"type":"user","message":{"content":[{"type":"tool_result","content":"ok"}]}}
{"type":"assistant","message":{"content":[{"type":"text","text":"Fixed:   the total\nrounds now."}]}}
{"type":"user","message":{"content":"<command-name>/clear</command-name>"}}
{"type":"user","message":{"content":[{"type":"text","text":"Now ship it"}]}}
{"type":"assistant","message":{"content":[{"type":"text","text":"Shipped v1.2."}]}}
not json
`)
	got := recentLines(p, agentClaude)
	want := []MacLine{
		{Who: "assistant", Text: "Fixed: the total rounds now."},
		{Who: "you", Text: "Now ship it"},
		{Who: "assistant", Text: "Shipped v1.2."},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v", got)
	}
}

func TestRecentLinesCodex(t *testing.T) {
	p := writeLog(t, `{"type":"session_meta","payload":{"cwd":"/x"}}
{"type":"event_msg","payload":{"type":"user_message","message":"Add a test"}}
{"type":"event_msg","payload":{"type":"agent_message","message":"Added TestTotal."}}
`)
	got := recentLines(p, agentCodex)
	want := []MacLine{{Who: "you", Text: "Add a test"}, {Who: "assistant", Text: "Added TestTotal."}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v", got)
	}
}

func TestRecentLinesMissingFile(t *testing.T) {
	if got := recentLines(filepath.Join(t.TempDir(), "nope"), agentClaude); len(got) != 0 {
		t.Fatalf("got %+v", got)
	}
}
