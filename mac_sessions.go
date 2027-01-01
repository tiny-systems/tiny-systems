package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

// MacSession is a Claude Code conversation on this Mac that a helper
// could carry on with: its folder, what it started with, and when it was
// last written.
type MacSession struct {
	Agent  string    `json:"agent"` // claude or codex
	Dir    string    `json:"dir"`
	Name   string    `json:"name"`
	First  string    `json:"first"`
	At     time.Time `json:"at"`
	Recent bool      `json:"recent"` // written in the last 90 seconds: probably still open
	// Last is the last few things said, oldest first: what tells one
	// conversation from another when several share a folder name.
	Last []MacLine `json:"last"`
	log  string    // the conversation's log file, read for Last
}

const (
	macSessionsMax  = 12
	macSessionsDays = 30
	firstPromptMax  = 140
)

// MacSessions lists recent Claude Code and Codex conversations on this
// Mac, newest first, one per folder and assistant, only for folders that
// still exist and aren't home itself. Moving one to a garden is New
// helper with that folder, that assistant and its conversation.
func (a *App) MacSessions() []MacSession {
	home, _ := os.UserHomeDir()
	now := time.Now()
	out := append(macSessionsIn(filepath.Join(home, ".claude", "projects"), home, now), codexMacSessions(codexSessionsRoot(), home, now)...)
	slices.SortFunc(out, func(a, b MacSession) int { return b.At.Compare(a.At) })
	if len(out) > macSessionsMax {
		out = out[:macSessionsMax]
	}
	withRecentLines(out)
	return out
}

// withRecentLines fills Last, only for the conversations that are shown,
// and names a Claude Code conversation by the name it was given with
// /rename, when it has one, instead of by its folder.
func withRecentLines(ss []MacSession) {
	for i := range ss {
		ss[i].Last = recentLines(ss[i].log, ss[i].Agent)
		if ss[i].Agent == agentClaude {
			if t := sessionTitle(ss[i].log); t != "" {
				ss[i].Name = t
			}
		}
	}
}

// titleTail is how much of the end of a log sessionTitle reads first:
// Claude Code writes the name again as a conversation goes on, so it is
// nearly always there.
const titleTail = 2 << 20

// sessionTitle is the latest name a Claude Code conversation was given
// (a custom-title line), or "" if it was never renamed.
func sessionTitle(path string) string {
	f, err := os.Open(path)
	if err != nil {
		return ""
	}
	defer func() { _ = f.Close() }()
	st, err := f.Stat()
	if err != nil {
		return ""
	}
	start := max(st.Size()-titleTail, 0)
	buf := make([]byte, st.Size()-start)
	if _, err := f.ReadAt(buf, start); err != nil && err != io.EOF {
		return ""
	}
	if t := lastTitle(buf); t != "" || start == 0 {
		return t
	}
	// Not in the tail: look through the whole log, a line at a time.
	if _, err := f.Seek(0, io.SeekStart); err != nil {
		return ""
	}
	title := ""
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 1<<20), 64<<20)
	for sc.Scan() {
		if t := lastTitle(sc.Bytes()); t != "" {
			title = t
		}
	}
	return title
}

var titleMark = []byte(`"custom-title"`)

// lastTitle is the name on the last custom-title line in data.
func lastTitle(data []byte) string {
	for end := len(data); end > 0; {
		i := bytes.LastIndex(data[:end], titleMark)
		if i < 0 {
			return ""
		}
		from := bytes.LastIndexByte(data[:i], '\n') + 1
		to := bytes.IndexByte(data[i:], '\n')
		if to < 0 {
			to = len(data)
		} else {
			to += i
		}
		var line struct {
			Type  string `json:"type"`
			Title string `json:"customTitle"`
		}
		if json.Unmarshal(data[from:to], &line) == nil && line.Type == "custom-title" {
			if t := strings.Join(strings.Fields(line.Title), " "); t != "" {
				return t
			}
		}
		end = from
	}
	return ""
}

// codexMacSessions is MacSessions' Codex half.
func codexMacSessions(root, home string, now time.Time) []MacSession {
	out := []MacSession{}
	seen := map[string]bool{}
	for _, r := range codexRollouts(root, now, macSessionsDays) {
		if r.Cwd == home || seen[r.Cwd] {
			continue
		}
		if st, err := os.Stat(r.Cwd); err != nil || !st.IsDir() {
			continue
		}
		seen[r.Cwd] = true
		out = append(out, MacSession{
			Agent: agentCodex, Dir: r.Cwd, Name: filepath.Base(r.Cwd), First: r.First, At: r.At,
			Recent: now.Sub(r.At) < 90*time.Second, log: r.Path,
		})
	}
	return out
}

func macSessionsIn(root, home string, now time.Time) []MacSession {
	dirs, err := os.ReadDir(root)
	if err != nil {
		return []MacSession{}
	}
	out := []MacSession{}
	seen := map[string]bool{}
	for _, d := range dirs {
		if !d.IsDir() {
			continue
		}
		t, err := latestTranscript(filepath.Join(root, d.Name()))
		if err != nil {
			continue
		}
		at := mtime(t)
		if now.Sub(at) > macSessionsDays*24*time.Hour {
			continue
		}
		cwd, first := transcriptStart(t)
		if cwd == "" || cwd == home || seen[cwd] {
			continue
		}
		if st, err := os.Stat(cwd); err != nil || !st.IsDir() {
			continue
		}
		seen[cwd] = true
		out = append(out, MacSession{
			Agent: agentClaude, Dir: cwd, Name: filepath.Base(cwd), First: first, At: at,
			Recent: now.Sub(at) < 90*time.Second, log: t,
		})
	}
	slices.SortFunc(out, func(a, b MacSession) int { return b.At.Compare(a.At) })
	if len(out) > macSessionsMax {
		out = out[:macSessionsMax]
	}
	return out
}

// transcriptStart reads a conversation's working folder and the first
// thing the person typed (not a command or a tool result).
func transcriptStart(path string) (cwd, first string) {
	f, err := os.Open(path)
	if err != nil {
		return "", ""
	}
	defer func() { _ = f.Close() }()
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 1<<20), 64<<20)
	for n := 0; sc.Scan() && n < 400 && (cwd == "" || first == ""); n++ {
		var line struct {
			Type    string `json:"type"`
			Cwd     string `json:"cwd"`
			IsMeta  bool   `json:"isMeta"`
			Message struct {
				Content json.RawMessage `json:"content"`
			} `json:"message"`
		}
		if json.Unmarshal(sc.Bytes(), &line) != nil {
			continue
		}
		if cwd == "" {
			cwd = line.Cwd
		}
		if first == "" && line.Type == "user" && !line.IsMeta {
			first = promptText(line.Message.Content)
		}
	}
	return cwd, first
}

// promptText is a user message's text, when it is one a person typed.
func promptText(raw json.RawMessage) string {
	var s string
	if json.Unmarshal(raw, &s) != nil {
		var parts []struct {
			Type string `json:"type"`
			Text string `json:"text"`
		}
		if json.Unmarshal(raw, &parts) != nil {
			return ""
		}
		for _, p := range parts {
			if p.Type == "text" {
				s = p.Text
				break
			}
		}
	}
	s = strings.Join(strings.Fields(s), " ")
	if s == "" || strings.HasPrefix(s, "<") || strings.HasPrefix(s, "Caveat:") ||
		strings.HasPrefix(s, "This session is being continued from a previous conversation") {
		return ""
	}
	if r := []rune(s); len(r) > firstPromptMax {
		s = string(r[:firstPromptMax-1]) + "…"
	}
	return s
}

// MacConversation is a conversation on this Mac as the window shows it,
// read-only: the one Copy to greenhouse would send for that folder and
// assistant, so you see what goes before you copy it.
func (a *App) MacConversation(dir, agent string) (TranscriptView, error) {
	find := conversationFor
	if agent == agentCodex {
		find = codexConversationFor
	}
	path, err := find(dir)
	if err != nil {
		return TranscriptView{}, err
	}
	return localTranscript(path)
}

// localTranscript reads the recent part of a session log on this Mac
// the way a helper's log is read from its container.
func localTranscript(path string) (TranscriptView, error) {
	f, err := os.Open(path)
	if err != nil {
		return TranscriptView{}, err
	}
	defer func() { _ = f.Close() }()
	st, err := f.Stat()
	if err != nil {
		return TranscriptView{}, err
	}
	start := max(st.Size()-firstRead, 0)
	data := make([]byte, st.Size()-start)
	if _, err := f.ReadAt(data, start); err != nil && err != io.EOF {
		return TranscriptView{}, err
	}
	ts := &transcriptState{log: &fleet.TranscriptLog{}}
	ts.apply(fleet.TranscriptChunk{Path: path, Start: start, Data: data}, -1)
	if line := bytes.TrimSpace(ts.partial); len(line) > 0 {
		// The file is whole: its last line needs no newline to count.
		ts.log.Feed(line)
	}
	v := ts.view(0)
	if v.Entries == nil {
		v.Entries = []fleet.TranscriptEntry{}
	}
	return v, nil
}
