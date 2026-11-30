package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// Codex keeps each conversation as a rollout under
// ~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl; its first line
// (session_meta) records the folder it ran in.

func codexSessionsRoot() string {
	if h := os.Getenv("CODEX_HOME"); h != "" {
		return filepath.Join(h, "sessions")
	}
	home, _ := os.UserHomeDir()
	return filepath.Join(home, ".codex", "sessions")
}

// codexRollout is one Codex conversation on this Mac.
type codexRollout struct {
	Path  string
	Cwd   string
	First string
	At    time.Time
}

// codexRollouts lists the rollouts written in the last `days` days,
// newest first.
func codexRollouts(root string, now time.Time, days int) []codexRollout {
	var out []codexRollout
	_ = filepath.WalkDir(root, func(p string, d os.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasPrefix(d.Name(), "rollout-") || filepath.Ext(p) != ".jsonl" {
			return nil
		}
		at := mtime(p)
		if now.Sub(at) > time.Duration(days)*24*time.Hour {
			return nil
		}
		cwd, first := codexStart(p)
		if cwd == "" {
			return nil
		}
		out = append(out, codexRollout{Path: p, Cwd: cwd, First: first, At: at})
		return nil
	})
	slices.SortFunc(out, func(a, b codexRollout) int { return b.At.Compare(a.At) })
	return out
}

// codexStart reads a rollout's folder and the first thing the person typed.
func codexStart(path string) (cwd, first string) {
	f, err := os.Open(path)
	if err != nil {
		return "", ""
	}
	defer func() { _ = f.Close() }()
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 1<<20), 64<<20)
	for n := 0; sc.Scan() && n < 400 && (cwd == "" || first == ""); n++ {
		var line struct {
			Type    string `json:"type"`
			Payload struct {
				Type    string `json:"type"`
				Cwd     string `json:"cwd"`
				Message string `json:"message"`
			} `json:"payload"`
		}
		if json.Unmarshal(sc.Bytes(), &line) != nil {
			continue
		}
		switch {
		case line.Type == "session_meta" && cwd == "":
			cwd = line.Payload.Cwd
		case line.Type == "event_msg" && line.Payload.Type == "user_message" && first == "":
			first = oneLine(line.Payload.Message, firstPromptMax)
		}
	}
	return cwd, first
}

func oneLine(s string, max int) string {
	s = strings.Join(strings.Fields(s), " ")
	if r := []rune(s); len(r) > max {
		s = string(r[:max-1]) + "…"
	}
	return s
}

// codexConversationFor is the latest Codex conversation that ran in dir.
func codexConversationFor(dir string) (string, error) {
	for _, r := range codexRollouts(codexSessionsRoot(), time.Now(), 365) {
		if r.Cwd == dir {
			return r.Path, nil
		}
	}
	return "", fmt.Errorf("Codex has no conversation for %s", dir)
}

// stageCodexConversation copies dir's latest rollout into a fresh folder
// laid out like CODEX_HOME/sessions, with the folder it ran in rewritten
// to the helper's: Codex resumes the newest conversation for the folder
// it runs in, and in a helper that is /workspace/repo.
func stageCodexConversation(dir string) (string, error) {
	src, err := codexConversationFor(dir)
	if err != nil {
		return "", err
	}
	raw, err := os.ReadFile(src)
	if err != nil {
		return "", err
	}
	raw = rewriteCwd(raw, dir, "/workspace/repo")
	rel, err := filepath.Rel(codexSessionsRoot(), src)
	if err != nil || strings.HasPrefix(rel, "..") {
		return "", errors.New("the Codex conversation is outside ~/.codex/sessions")
	}
	stage, err := os.MkdirTemp("", "tiny-handoff-")
	if err != nil {
		return "", err
	}
	dst := filepath.Join(stage, rel)
	if err := os.MkdirAll(filepath.Dir(dst), 0o700); err == nil {
		err = os.WriteFile(dst, raw, 0o600)
	}
	if err != nil {
		_ = os.RemoveAll(stage)
		return "", err
	}
	return stage, nil
}

// rewriteCwd moves a conversation from one folder to another: every
// "cwd" that is from, or inside it, becomes the same place under to.
// Both are matched as JSON strings, so nothing else in the text changes.
func rewriteCwd(raw []byte, from, to string) []byte {
	enc := func(s string) []byte { b, _ := json.Marshal(s); return b[:len(b)-1] } // `"path` without the closing quote
	key := []byte(`"cwd":`)
	src, dst := enc(from), enc(to)
	var out bytes.Buffer
	for {
		i := bytes.Index(raw, key)
		if i < 0 {
			out.Write(raw)
			return out.Bytes()
		}
		j := i + len(key)
		for j < len(raw) && raw[j] == ' ' {
			j++
		}
		out.Write(raw[:j])
		raw = raw[j:]
		if bytes.HasPrefix(raw, src) && len(raw) > len(src) && (raw[len(src)] == '"' || raw[len(src)] == '/') {
			out.Write(dst)
			raw = raw[len(src):]
		}
	}
}
