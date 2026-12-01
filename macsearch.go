package main

import (
	"bufio"
	"bytes"
	"encoding/gob"
	"encoding/json"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

// The conversations on this Mac run to gigabytes of logs, mostly tool
// output. macIndex keeps only what was said, your messages and the
// replies, per log file, and reads each file on from where it stopped,
// so a search after the first reads only what is new. It is kept in the
// user's cache folder between runs.

// MacHits is one folder's conversations on this Mac that hold a search.
type MacHits struct {
	Dir   string            `json:"dir"`
	Name  string            `json:"name"`
	Agent string            `json:"agent"`
	Hits  []fleet.SearchHit `json:"hits"`
}

type macMsg struct {
	Kind string // "you" or "text"
	At   time.Time
	Text string
}

type macDoc struct {
	Agent  string
	Cwd    string
	Offset int64 // read up to here (the end of a whole line)
	Msgs   []macMsg
}

type macIndex struct {
	mu   sync.Mutex
	path string
	Docs map[string]*macDoc
}

const (
	macSearchDays     = 90
	macSearchFolders  = 20
	macSearchPerGroup = 5
	macMsgMax         = 4000 // runes of one message kept
)

var macIdx = &macIndex{}

// SearchMac finds a phrase in this Mac's Claude Code and Codex
// conversations from the last 90 days, a folder per result, the folder
// with the newest match first.
func (a *App) SearchMac(query string) []MacHits {
	q := strings.TrimSpace(query)
	if len([]rune(q)) < 2 {
		return nil
	}
	home, _ := os.UserHomeDir()
	macIdx.refresh(filepath.Join(home, ".claude", "projects"), codexSessionsRoot(), time.Now())
	return macIdx.search(q, home)
}

// warmMacIndex reads the logs in the background at start, so the first
// search doesn't wait for gigabytes.
func warmMacIndex() {
	home, _ := os.UserHomeDir()
	macIdx.refresh(filepath.Join(home, ".claude", "projects"), codexSessionsRoot(), time.Now())
}

func (x *macIndex) refresh(claudeRoot, codexRoot string, now time.Time) {
	x.mu.Lock()
	defer x.mu.Unlock()
	if x.Docs == nil {
		x.load()
	}
	alive := map[string]bool{}
	visit := func(agent string) fs.WalkDirFunc {
		return func(p string, d fs.DirEntry, err error) error {
			if err != nil {
				return nil
			}
			if d.IsDir() {
				if d.Name() == "subagents" {
					return filepath.SkipDir
				}
				return nil
			}
			if !strings.HasSuffix(p, ".jsonl") {
				return nil
			}
			st, err := d.Info()
			if err != nil || now.Sub(st.ModTime()) > macSearchDays*24*time.Hour {
				return nil
			}
			alive[p] = true
			doc := x.Docs[p]
			if doc == nil || st.Size() < doc.Offset {
				doc = &macDoc{Agent: agent}
				x.Docs[p] = doc
			}
			if st.Size() > doc.Offset {
				doc.readOn(p)
			}
			return nil
		}
	}
	_ = filepath.WalkDir(claudeRoot, visit(agentClaude))
	if codexRoot != "" {
		_ = filepath.WalkDir(codexRoot, visit("codex"))
	}
	changed := false
	for p := range x.Docs {
		if !alive[p] {
			delete(x.Docs, p)
			changed = true
		}
	}
	_ = changed
	x.save()
}

// readOn parses a log from where it was last read to its last whole line.
func (d *macDoc) readOn(path string) {
	f, err := os.Open(path)
	if err != nil {
		return
	}
	defer func() { _ = f.Close() }()
	if _, err := f.Seek(d.Offset, io.SeekStart); err != nil {
		return
	}
	r := bufio.NewReaderSize(f, 1<<20)
	for {
		line, err := r.ReadBytes('\n')
		if err != nil {
			return // a partial last line waits for the next read
		}
		d.Offset += int64(len(line))
		d.take(line)
	}
}

func (d *macDoc) take(line []byte) {
	// Most lines are tool calls and results; skip them before decoding.
	if d.Agent == agentClaude && !bytes.Contains(line, []byte(`"type":"user"`)) && !bytes.Contains(line, []byte(`"type":"assistant"`)) {
		return
	}
	if d.Agent == "codex" && !bytes.Contains(line, []byte(`"type":"message"`)) && !bytes.Contains(line, []byte(`"session_meta"`)) {
		return
	}
	var l struct {
		Type      string    `json:"type"`
		Cwd       string    `json:"cwd"`
		IsMeta    bool      `json:"isMeta"`
		Timestamp time.Time `json:"timestamp"`
		Message   struct {
			Role    string          `json:"role"`
			Content json.RawMessage `json:"content"`
		} `json:"message"`
		Payload struct {
			Type    string          `json:"type"`
			Role    string          `json:"role"`
			Cwd     string          `json:"cwd"`
			Content json.RawMessage `json:"content"`
		} `json:"payload"`
	}
	if json.Unmarshal(line, &l) != nil {
		return
	}
	kind, cwd, content := "", l.Cwd, l.Message.Content
	switch {
	case d.Agent == agentClaude && l.Type == "user" && !l.IsMeta:
		kind = kindYou
	case d.Agent == agentClaude && l.Type == "assistant":
		kind = kindText
	case d.Agent == "codex" && l.Type == "session_meta":
		cwd = l.Payload.Cwd
	case d.Agent == "codex" && l.Payload.Type == "message" && l.Payload.Role == "user":
		kind, content = kindYou, l.Payload.Content
	case d.Agent == "codex" && l.Payload.Type == "message" && l.Payload.Role == "assistant":
		kind, content = kindText, l.Payload.Content
	}
	if d.Cwd == "" && cwd != "" {
		d.Cwd = cwd
	}
	if kind == "" {
		return
	}
	text := spokenText(content)
	if text == "" || (kind == kindYou && (strings.HasPrefix(text, "<") || strings.HasPrefix(text, "Caveat:"))) {
		return
	}
	if r := []rune(text); len(r) > macMsgMax {
		text = string(r[:macMsgMax])
	}
	d.Msgs = append(d.Msgs, macMsg{Kind: kind, At: l.Timestamp, Text: text})
}

const (
	kindYou  = "you"
	kindText = "text"
)

// spokenText is the words of a message: a plain string, or its text parts
// (Claude's "text", Codex's "input_text" and "output_text"), never tool
// calls or results.
func spokenText(raw json.RawMessage) string {
	var s string
	if json.Unmarshal(raw, &s) == nil {
		return strings.TrimSpace(s)
	}
	var parts []struct {
		Type string `json:"type"`
		Text string `json:"text"`
	}
	if json.Unmarshal(raw, &parts) != nil {
		return ""
	}
	var b strings.Builder
	for _, p := range parts {
		if p.Type == "text" || p.Type == "input_text" || p.Type == "output_text" {
			if b.Len() > 0 {
				b.WriteString("\n")
			}
			b.WriteString(p.Text)
		}
	}
	return strings.TrimSpace(b.String())
}

func (x *macIndex) search(q, home string) []MacHits {
	x.mu.Lock()
	defer x.mu.Unlock()
	needle := strings.ToLower(q)
	byDir := map[string]*MacHits{}
	for _, d := range x.Docs {
		if d.Cwd == "" || d.Cwd == home {
			continue
		}
		for _, m := range d.Msgs {
			if !strings.Contains(strings.ToLower(m.Text), needle) {
				continue
			}
			key := d.Agent + "\x00" + d.Cwd
			g := byDir[key]
			if g == nil {
				g = &MacHits{Dir: d.Cwd, Name: filepath.Base(d.Cwd), Agent: d.Agent}
				byDir[key] = g
			}
			g.Hits = append(g.Hits, fleet.SearchHit{Kind: m.Kind, At: m.At, Text: snippet(m.Text, q)})
		}
	}
	out := make([]MacHits, 0, len(byDir))
	for _, g := range byDir {
		slices.SortStableFunc(g.Hits, func(a, b fleet.SearchHit) int { return b.At.Compare(a.At) })
		g.Hits = slices.CompactFunc(g.Hits, func(a, b fleet.SearchHit) bool { return a.Text == b.Text })
		if len(g.Hits) > macSearchPerGroup {
			g.Hits = g.Hits[:macSearchPerGroup]
		}
		out = append(out, *g)
	}
	slices.SortFunc(out, func(a, b MacHits) int { return b.Hits[0].At.Compare(a.Hits[0].At) })
	if len(out) > macSearchFolders {
		out = out[:macSearchFolders]
	}
	return out
}

func (x *macIndex) file() string {
	if x.path != "" {
		return x.path
	}
	dir, err := os.UserCacheDir()
	if err != nil {
		return ""
	}
	return filepath.Join(dir, "Tiny Systems", "conversations.idx")
}

func (x *macIndex) load() {
	x.Docs = map[string]*macDoc{}
	f, err := os.Open(x.file())
	if err != nil {
		return
	}
	defer func() { _ = f.Close() }()
	var docs map[string]*macDoc
	if gob.NewDecoder(bufio.NewReader(f)).Decode(&docs) == nil {
		x.Docs = docs
	}
}

func (x *macIndex) save() {
	p := x.file()
	if p == "" || os.MkdirAll(filepath.Dir(p), 0o700) != nil {
		return
	}
	tmp := p + ".tmp"
	f, err := os.OpenFile(tmp, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o600)
	if err != nil {
		return
	}
	w := bufio.NewWriter(f)
	if gob.NewEncoder(w).Encode(x.Docs) != nil || w.Flush() != nil || f.Close() != nil {
		_ = os.Remove(tmp)
		return
	}
	_ = os.Rename(tmp, p)
}
