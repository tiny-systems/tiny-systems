package main

import (
	"context"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

// Copied tells the person what a copy brought: the project's shape where
// it landed, where it came from, which conversation came with it, and
// whether the source garden's sign-ins stayed behind.
type Copied struct {
	fleet.WorkspaceSummary
	// From is the folder on this Mac, or the helper copied.
	From string `json:"from"`
	// FromKey is the garden From is in ("" for this Mac).
	FromKey string `json:"fromKey,omitempty"`
	// Conversation is "Claude Code" or "Codex", "" when none came.
	Conversation string `json:"conversation"`
	// LeftBehind is true when sign-ins and keys were skipped on purpose
	// (a copy between gardens, or back to this Mac).
	LeftBehind bool `json:"leftBehind"`
	// Unknown: the copy worked, but its contents couldn't be read back.
	Unknown bool `json:"unknown,omitempty"`
}

// summarizeRemote reads a helper's project after a copy. A failure only
// costs the summary, never the copy.
func summarizeRemote(ctx context.Context, store *fleet.Client, pod string) (fleet.WorkspaceSummary, bool) {
	w, err := store.SummarizeWorkspace(ctx, pod)
	return w, err == nil
}

const summaryEntries = 24

// summarizeLocal is the same summary for a folder on this Mac.
func summarizeLocal(dir string) fleet.WorkspaceSummary {
	var w fleet.WorkspaceSummary
	_ = filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() && d.Name() == ".git" {
			return filepath.SkipDir
		}
		if d.Type().IsRegular() {
			w.Files++
			if info, err := d.Info(); err == nil {
				w.Bytes += info.Size()
			}
		}
		return nil
	})
	if entries, err := os.ReadDir(dir); err == nil {
		names := make([]string, 0, len(entries))
		for _, e := range entries {
			if e.Name() == ".git" {
				w.Git = true
				continue
			}
			n := e.Name()
			if e.IsDir() {
				n += "/"
			}
			names = append(names, n)
		}
		sort.Strings(names)
		if len(names) > summaryEntries {
			w.More = len(names) - summaryEntries
			names = names[:summaryEntries]
		}
		w.Entries = names
	}
	if w.Git {
		if out, err := exec.Command("git", "-C", dir, "rev-parse", "--abbrev-ref", "HEAD").Output(); err == nil {
			w.Branch = strings.TrimSpace(string(out))
		}
		if out, err := exec.Command("git", "-C", dir, "status", "--porcelain").Output(); err == nil {
			if s := strings.TrimSpace(string(out)); s != "" {
				w.Changed = len(strings.Split(s, "\n"))
			}
		}
	}
	return w
}
