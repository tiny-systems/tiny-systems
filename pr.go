package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"sigs.k8s.io/controller-runtime/pkg/client"

	agentsv1 "github.com/tiny-systems/tiny/api/v1alpha1"
	"github.com/tiny-systems/tiny/pkg/fleet"
)

// Helpers can't push: they hold no git credentials and leave finished
// work as a git bundle in their outbox. This Mac is the courier. It takes
// the bundle, pushes its branch with your own GitHub sign-in (the gh
// CLI), opens the pull request, and keeps the link on the session, so the
// pull request and its checks show under the conversation.

// prAnnotation is the pull request a helper's work went into.
const prAnnotation = "tinysystems.io/pull-request"

// PR is a helper's pull request and how its checks stand.
type PR struct {
	URL     string   `json:"url"`
	Number  int      `json:"number"`
	Title   string   `json:"title"`
	State   string   `json:"state"` // OPEN, MERGED, CLOSED
	Passed  int      `json:"passed"`
	Pending int      `json:"pending"`
	Failing []string `json:"failing,omitempty"` // names of failed checks
}

var (
	ghRepoRe  = regexp.MustCompile(`github\.com[:/]([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\.git)?/?$`)
	branchOK  = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._/-]{0,200}$`)
	errNoGH   = errors.New("install GitHub's gh and sign in (gh auth login) to open pull requests from here")
	errNoRepo = errors.New("this helper's project doesn't come from GitHub")
)

// ghRepo reads owner/repo from a GitHub remote address.
func ghRepo(remote string) (string, bool) {
	m := ghRepoRe.FindStringSubmatch(strings.TrimSpace(remote))
	if m == nil {
		return "", false
	}
	return m[1] + "/" + m[2], true
}

func ghPath() (string, error) {
	for _, p := range []string{"/opt/homebrew/bin/gh", "/usr/local/bin/gh"} {
		if _, err := os.Stat(p); err == nil {
			return p, nil
		}
	}
	if p, err := exec.LookPath("gh"); err == nil {
		return p, nil
	}
	return "", errNoGH
}

// run runs a command in dir and returns its output, or its last lines as
// the error.
func run(ctx context.Context, dir, name string, args ...string) (string, error) {
	cmd := exec.CommandContext(ctx, name, args...)
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), "GIT_TERMINAL_PROMPT=0", "GH_PROMPT_DISABLED=1")
	out, err := cmd.CombinedOutput()
	if err != nil {
		return "", fmt.Errorf("%s %s: %s", filepath.Base(name), args[0], lastLines(strings.TrimSpace(string(out)), 3))
	}
	return strings.TrimSpace(string(out)), nil
}

// OpenPR pushes the branch in one of a helper's outbox bundles and opens
// a pull request for it, or updates the one it already has.
func (a *App) OpenPR(t Target, session, bundle string) (PR, error) {
	if isDemo(t) {
		return a.demoOpenPR(session), nil
	}
	gh, err := ghPath()
	if err != nil {
		return PR{}, err
	}
	store, row, err := a.findRow(t, session)
	if err != nil {
		return PR{}, err
	}
	if row.Pod == "" || row.Phase != "Running" {
		return PR{}, errors.New("resume the helper to send its work")
	}
	ctx, cancel := context.WithTimeout(a.ctx, 10*time.Minute)
	defer cancel()
	remote, err := store.RepoRemote(ctx, row.Pod)
	if err != nil {
		return PR{}, err
	}
	repo, ok := ghRepo(remote)
	if !ok {
		return PR{}, errNoRepo
	}
	dir, err := os.MkdirTemp("", "tiny-pr-")
	if err != nil {
		return PR{}, err
	}
	defer func() { _ = os.RemoveAll(dir) }()
	file := filepath.Join(dir, "work.bundle")
	if err := store.FetchOutboxBundle(ctx, row.Pod, bundle, file); err != nil {
		return PR{}, err
	}
	branch, err := bundleBranch(ctx, file)
	if err != nil {
		return PR{}, err
	}
	// A blobless clone: history to stand the bundle on, without files.
	clone := filepath.Join(dir, "repo")
	if _, err := run(ctx, dir, gh, "repo", "clone", repo, clone, "--", "--filter=blob:none", "--no-checkout", "--quiet"); err != nil {
		return PR{}, err
	}
	if _, err := run(ctx, clone, "git", "fetch", "--quiet", file, "refs/heads/"+branch+":refs/heads/"+branch); err != nil {
		return PR{}, err
	}
	// The helper owns its branch: an update may rewrite it.
	if _, err := run(ctx, clone, "git", "push", "--force-with-lease", "--quiet", "origin", branch); err != nil {
		return PR{}, err
	}
	url, _ := run(ctx, clone, gh, "pr", "view", branch, "--repo", repo, "--json", "url", "--jq", ".url")
	if url == "" {
		title, _ := run(ctx, clone, "git", "log", "-1", "--format=%s", branch)
		body, _ := run(ctx, clone, "git", "log", "-1", "--format=%b", branch)
		body = strings.TrimSpace(body + "\n\nOpened from Tiny Systems for helper " + session + ".")
		if url, err = run(ctx, clone, gh, "pr", "create", "--repo", repo, "--head", branch, "--title", orDefault(title, branch), "--body", body); err != nil {
			return PR{}, err
		}
		url = lastLine(url)
	}
	_ = store.AckOutboxBundle(ctx, row.Pod, bundle)
	if err := a.setPRLink(ctx, t, session, url); err != nil {
		return PR{}, err
	}
	return a.prStatus(ctx, gh, url)
}

// bundleBranch is the one branch a helper's bundle carries.
func bundleBranch(ctx context.Context, file string) (string, error) {
	out, err := run(ctx, filepath.Dir(file), "git", "bundle", "list-heads", file)
	if err != nil {
		return "", err
	}
	for line := range strings.SplitSeq(out, "\n") {
		_, ref, _ := strings.Cut(strings.TrimSpace(line), " ")
		if b, ok := strings.CutPrefix(ref, "refs/heads/"); ok && branchOK.MatchString(b) && !strings.Contains(b, "..") {
			return b, nil
		}
	}
	return "", errors.New("the bundle carries no branch")
}

func lastLine(s string) string {
	lines := strings.Split(strings.TrimSpace(s), "\n")
	return strings.TrimSpace(lines[len(lines)-1])
}

func (a *App) setPRLink(ctx context.Context, t Target, session, url string) error {
	return a.withStore(t, func(ctx2 context.Context, c *fleet.Client) error {
		se := &agentsv1.Session{}
		if err := c.Kube.Client.Get(ctx, client.ObjectKey{Namespace: c.Kube.Namespace, Name: session}, se); err != nil {
			return err
		}
		if se.Annotations == nil {
			se.Annotations = map[string]string{}
		}
		se.Annotations[prAnnotation] = url
		return c.Kube.Client.Update(ctx, se)
	})
}

// HelperPR is the pull request a helper's work went into, with its
// checks, or nil when there is none.
func (a *App) HelperPR(t Target, session string) (*PR, error) {
	if isDemo(t) {
		a.mu.Lock()
		defer a.mu.Unlock()
		if p, ok := a.demoPR[session]; ok {
			return &p, nil
		}
		return nil, nil
	}
	var url string
	err := a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		se := &agentsv1.Session{}
		if err := c.Kube.Client.Get(ctx, client.ObjectKey{Namespace: c.Kube.Namespace, Name: session}, se); err != nil {
			return err
		}
		url = se.Annotations[prAnnotation]
		return nil
	})
	if err != nil || url == "" {
		return nil, err
	}
	gh, err := ghPath()
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(a.ctx, 20*time.Second)
	defer cancel()
	p, err := a.prStatus(ctx, gh, url)
	return &p, err
}

func (a *App) prStatus(ctx context.Context, gh, url string) (PR, error) {
	out, err := run(ctx, "", gh, "pr", "view", url, "--json", "url,number,title,state,statusCheckRollup")
	if err != nil {
		return PR{URL: url}, err
	}
	return parsePR(out)
}

// parsePR reads `gh pr view --json url,number,title,state,statusCheckRollup`.
func parsePR(raw string) (PR, error) {
	var v struct {
		URL    string `json:"url"`
		Number int    `json:"number"`
		Title  string `json:"title"`
		State  string `json:"state"`
		Checks []struct {
			Name       string `json:"name"`
			Context    string `json:"context"` // status contexts
			Status     string `json:"status"`
			Conclusion string `json:"conclusion"`
			State      string `json:"state"` // status contexts
		} `json:"statusCheckRollup"`
	}
	if err := json.Unmarshal([]byte(raw), &v); err != nil {
		return PR{}, err
	}
	p := PR{URL: v.URL, Number: v.Number, Title: v.Title, State: v.State}
	for _, c := range v.Checks {
		name := orDefault(c.Name, c.Context)
		switch {
		case c.Conclusion == "SUCCESS" || c.Conclusion == "NEUTRAL" || c.Conclusion == "SKIPPED" || c.State == "SUCCESS":
			p.Passed++
		case c.Conclusion == "FAILURE" || c.Conclusion == "TIMED_OUT" || c.Conclusion == "CANCELLED" ||
			c.Conclusion == "ACTION_REQUIRED" || c.State == "FAILURE" || c.State == "ERROR":
			p.Failing = append(p.Failing, name)
		default:
			p.Pending++
		}
	}
	return p, nil
}

// SendCIFailures tells a helper which checks failed on its pull request,
// with the end of each failed job's log, so it can fix them and bundle
// the branch again.
func (a *App) SendCIFailures(t Target, session string) error {
	if isDemo(t) {
		return nil
	}
	p, err := a.HelperPR(t, session)
	if err != nil || p == nil {
		return orErr(err, "this helper has no pull request")
	}
	gh, err := ghPath()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(a.ctx, time.Minute)
	defer cancel()
	logs, _ := run(ctx, "", gh, "pr", "checks", p.URL, "--json", "name,state,link", "--jq", `.[] | select(.state=="FAILURE") | .link`)
	var b strings.Builder
	fmt.Fprintf(&b, "CI failed on your pull request %s: %s.\n", p.URL, strings.Join(p.Failing, ", "))
	for link := range strings.SplitSeq(logs, "\n") {
		if id := runID(link); id != "" {
			if out, err := run(ctx, "", gh, "run", "view", id, "--repo", repoOf(p.URL), "--log-failed"); err == nil {
				fmt.Fprintf(&b, "\nEnd of the failed log (%s):\n%s\n", link, tailLines(out, 60))
			}
		}
	}
	b.WriteString("\nFix it, commit on the same branch, and write the bundle to the outbox again; I'll update the pull request.")
	return a.SendMessage(t, session, b.String())
}

var runIDRe = regexp.MustCompile(`/actions/runs/(\d+)`)

func runID(link string) string {
	if m := runIDRe.FindStringSubmatch(link); m != nil {
		return m[1]
	}
	return ""
}

func repoOf(prURL string) string {
	r, _ := ghRepo(strings.SplitN(prURL, "/pull/", 2)[0])
	return r
}

func tailLines(s string, n int) string {
	lines := strings.Split(strings.TrimRight(s, "\n"), "\n")
	if len(lines) > n {
		lines = lines[len(lines)-n:]
	}
	return strings.Join(lines, "\n")
}

func orErr(err error, msg string) error {
	if err != nil {
		return err
	}
	return errors.New(msg)
}

func (a *App) demoOpenPR(session string) PR {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.demoPR == nil {
		a.demoPR = map[string]PR{}
	}
	p := PR{URL: "https://github.com/acme/shop/pull/42", Number: 42, Title: "Welcome email for new customers", State: "OPEN", Passed: 3, Failing: []string{"lint"}}
	a.demoPR[session] = p
	return p
}
