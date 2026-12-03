package main

import (
	"context"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

// Startup reads how far a starting helper has got: the stages, what
// Kubernetes recorded about its pod, and its first output. The window
// shows it in place of a bare spinner.
func (a *App) Startup(t Target, session string) (fleet.Startup, error) {
	if isDemo(t) {
		return demoStartup(), nil
	}
	var out fleet.Startup
	err := a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		s, err := c.Startup(ctx, session)
		out = plainStartup(s)
		withPullProgress(ctx, &out)
		return err
	})
	return out, err
}

// plainStartup words a helper's start the way the window does: tiny's
// images are the assistant and its controller, not "agent:0.19.27".
func plainStartup(s fleet.Startup) fleet.Startup {
	for i := range s.Steps {
		if s.Steps[i].Label == "Start the agent" {
			s.Steps[i].Label = "Start the assistant"
		}
		s.Steps[i].Detail = plainStage(s.Steps[i].Detail)
	}
	return s
}

// plainStage names tiny's images in a startup stage ("downloading
// agent:0.19.27") by what they are. Without a real size, the assistant's
// download gets a guess at it.
func plainStage(s string) string {
	s = imageRef("agent").ReplaceAllString(s, "the assistant")
	s = imageRef("controller").ReplaceAllString(s, "its controller")
	if strings.Contains(s, "downloading the assistant") && !sizeShown.MatchString(s) {
		s = strings.Replace(s, "downloading the assistant", "downloading the assistant (about 1 GB the first time)", 1)
	}
	return s
}

// sizeShown matches a size already in a stage ("968 MB", "1.2 GB").
var sizeShown = regexp.MustCompile(`\d [KMG]B\b`)

// withPullProgress adds how much has arrived to a download running in a
// VM on this Mac: "downloading the assistant: 412 MB of 1.1 GB".
func withPullProgress(ctx context.Context, s *fleet.Startup) {
	vm := pullVM(s.Node)
	if vm == "" {
		return
	}
	for i := range s.Steps {
		st := &s.Steps[i]
		if st.Key != "download" || st.State != fleet.StepNow {
			continue
		}
		if done, total, ok := pullProgress(ctx, vm); ok {
			st.Detail = pullDetail(st.Detail, done, total)
		}
	}
}

// pullDetail swaps the download line's guess at the size for what has
// arrived of the real one.
func pullDetail(detail string, done, total int64) string {
	detail = strings.Replace(detail, " (about 1 GB the first time)", "", 1)
	if i := strings.Index(detail, " ("); i >= 0 && sizeShown.MatchString(detail[i:]) {
		detail = detail[:i] // the registry's size: what has arrived says it better
	}
	pct := done * 100 / max(total, 1)
	return fmt.Sprintf("%s: %s of %s (%d%%)", detail, sizeSays(done), sizeSays(total), pct)
}

func imageRef(name string) *regexp.Regexp { return regexp.MustCompile(`\b` + name + `:[\w.\-]+`) }

func demoStartup() fleet.Startup {
	now := time.Now()
	return plainStartup(fleet.Startup{
		Pod: "s-moss-agent-7d9f-x2k4q", Node: "greenhouse", Since: now.Add(-20 * time.Second),
		Steps: []fleet.StartStep{
			{Key: "machine", Label: "Find a machine", State: fleet.StepDone, Detail: "greenhouse"},
			{Key: "download", Label: "Download its software", State: fleet.StepNow, Detail: "downloading agent:0.19.16"},
			{Key: "workspace", Label: "Prepare the workspace", State: fleet.StepTodo},
			{Key: "agent", Label: "Start the agent", State: fleet.StepTodo},
		},
		Events: []fleet.StartEvent{
			{At: now.Add(-19 * time.Second), Text: "Successfully assigned agents/s-moss-agent-7d9f-x2k4q to greenhouse"},
			{At: now.Add(-18 * time.Second), Text: `Container image "busybox:1.36" already present on machine`},
			{At: now.Add(-16 * time.Second), Text: `Pulling image "ghcr.io/tiny-systems/agent:0.19.16"`},
		},
	})
}
