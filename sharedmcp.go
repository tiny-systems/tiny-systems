package main

import (
	"context"
	"errors"
	"slices"

	agentsv1 "github.com/tiny-systems/tiny/api/v1alpha1"
	"github.com/tiny-systems/tiny/pkg/fleet"
)

// Shared MCP servers are the ones every new helper in a greenhouse, or in
// one of its projects, starts with. Helpers already running keep theirs.

// GreenhouseMCP lists the servers every new helper in the greenhouse
// starts with.
func (a *App) GreenhouseMCP(t Target) ([]agentsv1.MCPServer, error) {
	if isDemo(t) {
		a.mu.Lock()
		defer a.mu.Unlock()
		return slices.Clone(a.demoSharedMCP), nil
	}
	var out []agentsv1.MCPServer
	err := a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		var err error
		out, err = c.GreenhouseMCP(ctx)
		return err
	})
	return out, err
}

// SetSharedMCP sets the servers every new helper in the greenhouse
// (project "") or in a project starts with: the ones it has that are
// kept, the named ones from this Mac, and any added by address, whose
// sites join the greenhouse's allow-list.
func (a *App) SetSharedMCP(t Target, project string, keep []string, fromMac []string, byAddress []MCPAddress) error {
	var typed []agentsv1.MCPServer
	var hosts []string
	for _, m := range byAddress {
		s, host, err := mcpByAddress(m.Name, m.URL)
		if err != nil {
			return err
		}
		typed = append(typed, s)
		hosts = append(hosts, host)
	}
	have, err := a.sharedMCP(t, project)
	if err != nil {
		return err
	}
	list := slices.DeleteFunc(have, func(m agentsv1.MCPServer) bool { return !slices.Contains(keep, m.Name) })
	for _, m := range append(typed, webMCP(a.MacMCPServers(""), fromMac)...) {
		if !slices.ContainsFunc(list, func(x agentsv1.MCPServer) bool { return x.Name == m.Name }) {
			list = append(list, m)
		}
	}
	if err := agentsv1.CheckMCPList(list, 8); err != nil {
		return err
	}
	if isDemo(t) {
		a.mu.Lock()
		defer a.mu.Unlock()
		if project == "" {
			a.demoSharedMCP = list
			return nil
		}
		for i := range a.demoChans {
			if a.demoChans[i].Name == project {
				a.demoChans[i].MCPServers = list
			}
		}
		return nil
	}
	return a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		for _, h := range hosts {
			// No allow-list on this greenhouse: nothing to add.
			if _, err := c.AllowHost(ctx, h); err != nil && !errors.Is(err, fleet.ErrNoProxy) {
				return err
			}
		}
		if project == "" {
			return c.SetGreenhouseMCP(ctx, list)
		}
		return c.SetChannelMCP(ctx, project, list)
	})
}

// sharedMCP is the greenhouse's list, or a project's.
func (a *App) sharedMCP(t Target, project string) ([]agentsv1.MCPServer, error) {
	if project == "" {
		return a.GreenhouseMCP(t)
	}
	if isDemo(t) {
		a.mu.Lock()
		defer a.mu.Unlock()
		for _, c := range a.demoChans {
			if c.Name == project {
				return slices.Clone(c.MCPServers), nil
			}
		}
		return nil, errors.New("there's no such project in this greenhouse")
	}
	var out []agentsv1.MCPServer
	err := a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		chans, err := c.Channels(ctx)
		if err != nil {
			return err
		}
		for _, ch := range chans {
			if ch.Name == project {
				out = ch.Spec.MCPServers
				return nil
			}
		}
		return errors.New("there's no such project in this greenhouse")
	})
	return out, err
}
