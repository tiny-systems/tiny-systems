package main

import (
	"context"
	"os/exec"
	"path/filepath"
	"testing"
)

func TestGHRepo(t *testing.T) {
	for in, want := range map[string]string{
		"https://github.com/acme/shop":     "acme/shop",
		"https://github.com/acme/shop.git": "acme/shop",
		"git@github.com:acme/shop.git":     "acme/shop",
		"https://gitlab.com/acme/shop":     "",
	} {
		if got, _ := ghRepo(in); got != want {
			t.Errorf("%s: %q", in, got)
		}
	}
	if repoOf("https://github.com/acme/shop/pull/42") != "acme/shop" {
		t.Error("repoOf")
	}
	if runID("https://github.com/acme/shop/actions/runs/123/job/9") != "123" {
		t.Error("runID")
	}
}

func TestParsePR(t *testing.T) {
	p, err := parsePR(`{"url":"https://github.com/a/b/pull/7","number":7,"title":"Fix","state":"OPEN","statusCheckRollup":[
	  {"name":"test","status":"COMPLETED","conclusion":"SUCCESS"},
	  {"name":"lint","status":"COMPLETED","conclusion":"FAILURE"},
	  {"name":"build","status":"IN_PROGRESS","conclusion":""},
	  {"context":"ci/legacy","state":"ERROR"}]}`)
	if err != nil || p.Number != 7 || p.Passed != 1 || p.Pending != 1 || len(p.Failing) != 2 || p.Failing[1] != "ci/legacy" {
		t.Fatalf("%+v %v", p, err)
	}
}

func TestBundleBranch(t *testing.T) {
	dir := t.TempDir()
	git := func(args ...string) {
		cmd := exec.Command("git", args...)
		cmd.Dir = dir
		cmd.Env = append(cmd.Environ(), "GIT_AUTHOR_NAME=t", "GIT_AUTHOR_EMAIL=t@t", "GIT_COMMITTER_NAME=t", "GIT_COMMITTER_EMAIL=t@t")
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("git %v: %s", args, out)
		}
	}
	git("init", "-q", "-b", "main")
	git("commit", "-q", "--allow-empty", "-m", "base")
	git("checkout", "-q", "-b", "fix/welcome-email")
	git("commit", "-q", "--allow-empty", "-m", "Welcome email")
	file := filepath.Join(dir, "w.bundle")
	git("bundle", "create", file, "main..fix/welcome-email")
	if b, err := bundleBranch(context.Background(), file); err != nil || b != "fix/welcome-email" {
		t.Fatalf("%q %v", b, err)
	}
}
