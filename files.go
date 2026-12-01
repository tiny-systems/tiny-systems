package main

import (
	"context"
	"encoding/base64"
	"errors"
	"os"
	"path"
	"strings"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

// Files lists one folder of a helper's workspace: "repo" (its project),
// "uploads" (what you sent it), "outbox", or a folder under one of them.
// Sign-ins and the assistant's own files are never listed.
func (a *App) Files(t Target, session, dir string) ([]fleet.FileEntry, error) {
	if isDemo(t) {
		return demoFiles(dir), nil
	}
	store, row, err := a.findRow(t, session)
	if err != nil {
		return nil, err
	}
	if row.Pod == "" || row.Phase != "Running" {
		return nil, errors.New("resume the helper to see its files")
	}
	ctx, cancel := context.WithTimeout(a.ctx, 20*time.Second)
	defer cancel()
	list, err := store.ListFiles(ctx, row.Pod, dir)
	if list == nil && err == nil {
		list = []fleet.FileEntry{}
	}
	return list, err
}

// FolderSizes measures a folder of a helper's workspace: its total (a
// project's .git apart) and each folder in it. du over a big tree takes
// a while, so the window asks for this after the listing shows.
func (a *App) FolderSizes(t Target, session, dir string) (fleet.FolderSize, error) {
	if isDemo(t) {
		return demoFolderSizes(dir), nil
	}
	store, row, err := a.findRow(t, session)
	if err != nil {
		return fleet.FolderSize{}, err
	}
	if row.Pod == "" || row.Phase != "Running" {
		return fleet.FolderSize{}, errors.New("resume the helper to see its files")
	}
	ctx, cancel := context.WithTimeout(a.ctx, 30*time.Second)
	defer cancel()
	return store.FolderSizes(ctx, row.Pod, dir)
}

// readWorkspaceFile reads one file of a helper's workspace, under the
// folders Files may list.
func (a *App) readWorkspaceFile(t Target, session, file string) ([]byte, error) {
	abs, err := fleet.WorkspacePath(file)
	if err != nil {
		return nil, err
	}
	store, row, err := a.findRow(t, session)
	if err != nil {
		return nil, err
	}
	if row.Pod == "" || row.Phase != "Running" {
		return nil, errors.New("resume the helper to open its files")
	}
	ctx, cancel := context.WithTimeout(a.ctx, time.Minute)
	defer cancel()
	return store.ReadFile(ctx, row.Pod, abs, maxShown)
}

// OpenFile reads a workspace file for the viewer.
func (a *App) OpenFile(t Target, session, file string) (ShownFile, error) {
	var data []byte
	var err error
	if isDemo(t) && strings.HasSuffix(file, ".png") {
		data = drawDemoChart()
	} else if isDemo(t) {
		data = []byte(demoFileText(file))
	} else if data, err = a.readWorkspaceFile(t, session, file); err != nil {
		return ShownFile{}, err
	}
	return ShownFile{Name: path.Base(file), Type: mimeOf(file, data), Data: base64.StdEncoding.EncodeToString(data), Size: len(data)}, nil
}

// SaveFile asks where to save a workspace file on this Mac and writes it
// there; "" when you cancelled. Names that could run from Finder get
// .download added, as for shown files.
func (a *App) SaveFile(t Target, session, file string) (string, error) {
	var data []byte
	var err error
	if isDemo(t) {
		data = []byte(demoFileText(file))
	} else if data, err = a.readWorkspaceFile(t, session, file); err != nil {
		return "", err
	}
	home, _ := os.UserHomeDir()
	dest, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		DefaultFilename:  saveName(file),
		DefaultDirectory: home + "/Downloads",
		Title:            "Save " + saveName(file),
	})
	if err != nil || dest == "" {
		return "", err
	}
	return dest, os.WriteFile(dest, data, 0o644)
}

// Resize gives a helper more or less CPU and memory ("2", "4" GB; "" for
// the garden's default). Its pod restarts, about half a minute; the
// workspace and conversation stay.
func (a *App) Resize(t Target, session, cpu, memoryGB string) error {
	if isDemo(t) {
		return errNotInDemo
	}
	return a.withStore(t, func(ctx context.Context, s *fleet.Client) error {
		return s.Resize(ctx, session, strings.TrimSpace(cpu), memQuantity(memoryGB))
	})
}

// memQuantity turns the window's gigabytes ("4") into a Kubernetes size
// ("4Gi"); a size that already has a unit is passed as it is.
func memQuantity(gb string) string {
	gb = strings.TrimSpace(gb)
	if gb != "" && !strings.ContainsAny(gb, "KMGTPEi") {
		gb += "Gi"
	}
	return gb
}

// Restart gives a stopped or failed helper a fresh pod, on today's
// software and the garden's current internet rules. Its workspace and
// conversation stay.
func (a *App) Restart(t Target, session string) error {
	if isDemo(t) {
		return errNotInDemo
	}
	return a.withStore(t, func(ctx context.Context, s *fleet.Client) error {
		return s.Restart(ctx, session)
	})
}

// demoFiles is a small project for the demo garden.
func demoFiles(dir string) []fleet.FileEntry {
	at := time.Now().Add(-20 * time.Minute).UTC()
	f := func(name string, size int64) fleet.FileEntry {
		return fleet.FileEntry{Name: name, Size: size, Modified: at}
	}
	d := func(name string) fleet.FileEntry { return fleet.FileEntry{Name: name, Dir: true, Modified: at} }
	switch strings.Trim(dir, "/") {
	case "repo":
		return []fleet.FileEntry{d("emails"), d("src"), f("package.json", 812), f("README.md", 2140)}
	case "repo/emails":
		return []fleet.FileEntry{f("header.png", 18342), f("welcome.md", 1290)}
	case "repo/src":
		return []fleet.FileEntry{f("send.js", 3304), f("templates.js", 1820)}
	case "uploads":
		return []fleet.FileEntry{f("notes-from-sales.txt", 1460)}
	case "outbox":
		return []fleet.FileEntry{f("welcome-email.bundle", 5120)}
	}
	return []fleet.FileEntry{}
}

func demoFileText(file string) string {
	if strings.HasSuffix(file, "welcome.md") {
		return "# Welcome aboard\n\nHi there,\n\nThanks for joining. The getting-started guide walks you through your first project in ten minutes.\n\nBook a free onboarding call any time.\n\nThe team\n"
	}
	if strings.HasSuffix(file, ".txt") {
		return "From the sales call on Tuesday:\n- new customers ask about onboarding first\n- keep it short, they read it on a phone\n"
	}
	return "// " + path.Base(file) + "\n"
}

// demoFolderSizes adds up the demo's listing, as du would.
func demoFolderSizes(dir string) fleet.FolderSize {
	var walk func(string) int64
	walk = func(d string) int64 {
		var n int64
		for _, e := range demoFiles(d) {
			if e.Dir {
				n += walk(d + "/" + e.Name)
			} else {
				n += e.Size
			}
		}
		return n
	}
	dir = strings.Trim(dir, "/")
	fs := fleet.FolderSize{Total: walk(dir), Dirs: map[string]int64{}}
	for _, e := range demoFiles(dir) {
		if e.Dir {
			fs.Dirs[e.Name] = walk(dir + "/" + e.Name)
		}
	}
	if dir == "repo" {
		fs.Git = 48211
	}
	return fs
}
