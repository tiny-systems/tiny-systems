package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSessionTitle(t *testing.T) {
	dir := t.TempDir()
	write := func(name, body string) string {
		p := filepath.Join(dir, name)
		if err := os.WriteFile(p, []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
		return p
	}
	renamed := write("renamed.jsonl", `{"type":"custom-title","customTitle":"first name","sessionId":"s"}
{"type":"user","message":{"content":"hi"}}
{"type":"custom-title","customTitle":"  shop   checkout ","sessionId":"s"}
{"type":"user","message":{"content":"more"}}
`)
	if got := sessionTitle(renamed); got != "shop checkout" {
		t.Errorf("renamed: got %q, want the latest name", got)
	}
	plain := write("plain.jsonl", `{"type":"user","message":{"content":"hi"}}`+"\n")
	if got := sessionTitle(plain); got != "" {
		t.Errorf("never renamed: got %q", got)
	}
	// A name given early in a long conversation is still found.
	long := write("long.jsonl", `{"type":"custom-title","customTitle":"early"}`+"\n"+
		strings.Repeat(`{"type":"user","message":{"content":"`+strings.Repeat("x", 1000)+`"}}`+"\n", 3000))
	if got := sessionTitle(long); got != "early" {
		t.Errorf("long: got %q", got)
	}
	if got := sessionTitle(filepath.Join(dir, "missing.jsonl")); got != "" {
		t.Errorf("missing: got %q", got)
	}
}
