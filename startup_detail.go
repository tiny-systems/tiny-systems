package main

import (
	"context"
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
		out = s
		return err
	})
	return out, err
}

func demoStartup() fleet.Startup {
	now := time.Now()
	return fleet.Startup{
		Pod: "s-moss-agent-7d9f-x2k4q", Node: "garden", Since: now.Add(-20 * time.Second),
		Steps: []fleet.StartStep{
			{Key: "machine", Label: "Find a machine", State: fleet.StepDone, Detail: "garden"},
			{Key: "download", Label: "Download its software", State: fleet.StepNow, Detail: "downloading agent:0.19.16"},
			{Key: "workspace", Label: "Prepare the workspace", State: fleet.StepTodo},
			{Key: "agent", Label: "Start the agent", State: fleet.StepTodo},
		},
		Events: []fleet.StartEvent{
			{At: now.Add(-19 * time.Second), Text: "Successfully assigned agents/s-moss-agent-7d9f-x2k4q to garden"},
			{At: now.Add(-18 * time.Second), Text: `Container image "busybox:1.36" already present on machine`},
			{At: now.Add(-16 * time.Second), Text: `Pulling image "ghcr.io/tiny-systems/agent:0.19.16"`},
		},
	}
}
