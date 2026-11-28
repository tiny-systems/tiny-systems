package main

import (
	"testing"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

func TestTranscriptApply(t *testing.T) {
	st := &transcriptState{log: &fleet.TranscriptLog{}}
	you := `{"type":"user","uuid":"u1","message":{"content":"Fix it"}}`
	reply := `{"type":"assistant","uuid":"a1","message":{"content":[{"type":"text","text":"On it."}]}}`

	// First read lands mid-file: the fragment before the first newline goes.
	first := "agment of an earlier line\n" + you + "\n" + reply[:20]
	st.apply(fleet.TranscriptChunk{Path: "/w/a.jsonl", Size: 500, Start: 400, Data: []byte(first)}, -1)
	if len(st.log.Entries) != 1 || st.log.Entries[0].Text != "Fix it" || !st.cut {
		t.Fatalf("first read: %+v cut=%v", st.log.Entries, st.cut)
	}
	if want := int64(400 + len(first)); st.offset != want {
		t.Fatalf("offset %d, want %d", st.offset, want)
	}
	// The next read completes the split line.
	rest := reply[20:] + "\n"
	st.apply(fleet.TranscriptChunk{Path: "/w/a.jsonl", Start: st.offset, Data: []byte(rest)}, st.offset)
	if len(st.log.Entries) != 2 || st.log.Entries[1].Text != "On it." {
		t.Fatalf("split line: %+v", st.log.Entries)
	}
	v1 := st.view(0)
	if v1.Same || len(v1.Entries) != 2 || !v1.Earlier {
		t.Fatalf("view: %+v", v1)
	}
	if !st.view(v1.Version).Same {
		t.Error("the same version must come back as Same")
	}
	// A new conversation starts over, with a version never seen before.
	st.apply(fleet.TranscriptChunk{Path: "/w/b.jsonl", Start: 0, Data: []byte(you + "\n")}, st.offset)
	v2 := st.view(v1.Version)
	if v2.Same || len(v2.Entries) != 1 || v2.Version == v1.Version || v2.Earlier {
		t.Fatalf("new conversation: %+v", v2)
	}
}

func TestDemoTranscript(t *testing.T) {
	v := demoTranscript("s-fern", 0)
	if v.None || len(v.Entries) < 8 {
		t.Fatalf("demo: %+v", v)
	}
	if !demoTranscript("s-fern", v.Version).Same {
		t.Error("same version")
	}
	if !demoTranscript("s-nope", 0).None {
		t.Error("unknown helper has none")
	}
}
