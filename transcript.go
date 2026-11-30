package main

import (
	"bytes"
	"context"
	"strings"
	"sync"
	"time"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

/*
The full conversation: what the model said and each step it took, read
from the agent's own session log in its container (Claude Code's or
Codex's). The app keeps each helper's log as read so far and asks only
for the bytes after it, so a busy conversation costs a small read every
few seconds; a resting helper keeps showing what was read last.
*/

const (
	// firstRead is how much of a long log is read the first time: the
	// recent part, which is what you look at.
	firstRead = 2 << 20
	// nextRead caps one incremental read.
	nextRead = 1 << 20
	// shownEntries is how many of the latest entries the window gets.
	shownEntries = 500
)

// TranscriptView is the conversation as the window shows it.
type TranscriptView struct {
	// Version changes when the entries do; Same means the caller already
	// has this version and no entries were sent.
	Version int  `json:"version"`
	Same    bool `json:"same,omitempty"`
	// Entries are the latest entries, oldest first. Earlier says older
	// ones exist that aren't included.
	Entries []fleet.TranscriptEntry `json:"entries"`
	Earlier bool                    `json:"earlier"`
	// None means the agent hasn't written a log (or isn't running and
	// none was read before).
	None bool `json:"none"`
	// Agent is "claude", "codex" or "gemini", from the log's location.
	Agent string `json:"agent,omitempty"`
	// Usage is how full the model's context is and what it has generated.
	Usage fleet.TranscriptUsage `json:"usage"`
}

type transcriptState struct {
	mu      sync.Mutex
	path    string
	offset  int64
	partial []byte
	log     *fleet.TranscriptLog
	cut     bool // the first read started mid-file
	// gen counts restarts, so a version after one never equals a
	// version from before it.
	gen int
}

func (a *App) transcriptFor(key string) *transcriptState {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.transcripts == nil {
		a.transcripts = map[string]*transcriptState{}
	}
	st := a.transcripts[key]
	if st == nil {
		st = &transcriptState{log: &fleet.TranscriptLog{}}
		a.transcripts[key] = st
	}
	return st
}

// Transcript returns a helper's conversation from its own session log.
// have is the version the window already shows.
func (a *App) Transcript(t Target, session string, have int) (TranscriptView, error) {
	if isDemo(t) {
		return demoTranscript(session, have), nil
	}
	st := a.transcriptFor(t.Context + "/" + t.Namespace + "/" + session)
	st.mu.Lock()
	defer st.mu.Unlock()

	store, row, err := a.findRow(t, session)
	if err == nil && row.Phase == "Running" && row.Pod != "" {
		ctx, cancel := context.WithTimeout(a.ctx, 20*time.Second)
		err = st.read(ctx, store, row.Pod)
		cancel()
	}
	if st.path == "" {
		// Nothing read yet: not running, no log written, or the read
		// failed. The window keeps tiny's own record of the conversation.
		return TranscriptView{None: true}, nil
	}
	return st.view(have), nil
}

// read fetches what the log gained since the last read.
func (st *transcriptState) read(ctx context.Context, store *fleet.Client, pod string) error {
	off, limit := st.offset, int64(nextRead)
	if st.path == "" {
		off, limit = -1, firstRead
	}
	c, err := store.ReadTranscript(ctx, pod, off, limit)
	if err != nil || c.Path == "" {
		return err
	}
	st.apply(c, off)
	return nil
}

// apply folds one read into the log. off is the offset asked for.
func (st *transcriptState) apply(c fleet.TranscriptChunk, off int64) {
	if c.Path != st.path || c.Start != off {
		// A new conversation, or the file shrank: start over.
		st.path, st.offset, st.partial, st.cut = c.Path, c.Start, nil, c.Start > 0
		st.log, st.gen = &fleet.TranscriptLog{}, st.gen+1
		if c.Start > 0 {
			// Mid-file: the first line is a fragment.
			if i := bytes.IndexByte(c.Data, '\n'); i >= 0 {
				st.offset += int64(i + 1)
				c.Data = c.Data[i+1:]
			} else {
				return
			}
		}
	}
	data := append(st.partial, c.Data...)
	st.offset += int64(len(c.Data))
	for {
		i := bytes.IndexByte(data, '\n')
		if i < 0 {
			break
		}
		if line := bytes.TrimSpace(data[:i]); len(line) > 0 {
			st.log.Feed(line)
		}
		data = data[i+1:]
	}
	st.partial = append([]byte(nil), data...)
}

func (st *transcriptState) view(have int) TranscriptView {
	v := TranscriptView{Version: st.gen<<20 + st.log.Version, Agent: agentOf(st.path), Usage: st.log.Usage}
	if have == v.Version && have != 0 {
		v.Same = true
		return v
	}
	es := st.log.Entries
	v.Earlier = st.cut
	if len(es) > shownEntries {
		es, v.Earlier = es[len(es)-shownEntries:], true
	}
	v.Entries = append([]fleet.TranscriptEntry(nil), es...)
	return v
}

func agentOf(path string) string {
	if strings.Contains(path, "/.codex/") {
		return agentCodex
	}
	if strings.Contains(path, "/.gemini/") {
		return agentGemini
	}
	return agentClaude
}
