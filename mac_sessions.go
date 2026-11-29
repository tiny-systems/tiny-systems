package main

import (
	"bufio"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// MacSession is a Claude Code conversation on this Mac that a helper
// could carry on with: its folder, what it started with, and when it was
// last written.
type MacSession struct {
	Dir    string    `json:"dir"`
	Name   string    `json:"name"`
	First  string    `json:"first"`
	At     time.Time `json:"at"`
	Recent bool      `json:"recent"` // written in the last 90 seconds: probably still open
}

const (
	macSessionsMax  = 12
	macSessionsDays = 30
	firstPromptMax  = 140
)

// MacSessions lists recent Claude Code conversations on this Mac, newest
// first, one per folder, only for folders that still exist and aren't
// home itself. Moving one to a garden is New helper with that folder and
// its conversation.
func (a *App) MacSessions() []MacSession {
	home, _ := os.UserHomeDir()
	return macSessionsIn(filepath.Join(home, ".claude", "projects"), home, time.Now())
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
			Dir: cwd, Name: filepath.Base(cwd), First: first, At: at,
			Recent: now.Sub(at) < 90*time.Second,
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
