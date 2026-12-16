package main

import (
	"context"
	"errors"
	"slices"
	"time"

	"sigs.k8s.io/controller-runtime/pkg/client"

	agentsv1 "github.com/tiny-systems/tiny/api/v1alpha1"
	"github.com/tiny-systems/tiny/pkg/fleet"
)

// HelperMCP lists the MCP servers a helper has besides tiny's own.
func (a *App) HelperMCP(t Target, session string) ([]agentsv1.MCPServer, error) {
	if isDemo(t) {
		a.mu.Lock()
		defer a.mu.Unlock()
		return slices.Clone(a.demoMCP[session]), nil
	}
	var out []agentsv1.MCPServer
	err := a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		se := &agentsv1.Session{}
		if err := c.Kube.Client.Get(ctx, client.ObjectKey{Namespace: c.Kube.Namespace, Name: session}, se); err != nil {
			return err
		}
		out = se.Spec.MCPServers
		return nil
	})
	return out, err
}

// SetHelperMCP gives a helper exactly these MCP servers: the ones it has
// that are kept, the named ones from this Mac, and any added by address
// (whose sites join the greenhouse's allow-list, since you asked for
// them). It restarts to pick them up, keeping its files and conversation.
func (a *App) SetHelperMCP(t Target, session string, keep []string, fromMac []string, byAddress []MCPAddress) error {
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
	have, err := a.HelperMCP(t, session)
	if err != nil {
		return err
	}
	list := slices.DeleteFunc(have, func(m agentsv1.MCPServer) bool { return !slices.Contains(keep, m.Name) })
	for _, m := range append(typed, webMCP(a.MacMCPServers(""), fromMac)...) {
		if !slices.ContainsFunc(list, func(x agentsv1.MCPServer) bool { return x.Name == m.Name }) {
			list = append(list, m)
		}
	}
	if isDemo(t) {
		a.mu.Lock()
		defer a.mu.Unlock()
		if a.demoMCP == nil {
			a.demoMCP = map[string][]agentsv1.MCPServer{}
		}
		a.demoMCP[session] = list
		return nil
	}
	return a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		for _, h := range hosts {
			// No allow-list on this greenhouse: nothing to add.
			if _, err := c.AllowHost(ctx, h); err != nil && !errors.Is(err, fleet.ErrNoProxy) {
				return err
			}
		}
		return c.SetMCPServers(ctx, session, list)
	})
}

// mcpSignInFor is how long a helper's MCP sign-in can take.
const mcpSignInFor = 10 * time.Minute

// SignInMCP signs a helper in to one of its MCP servers from this Mac:
// the sign-in page opens in your browser, comes back into the helper, and
// is saved there. The helper then restarts to use it, keeping its files
// and conversation. It returns once that's done, or the sign-in failed.
func (a *App) SignInMCP(t Target, session, name string) error {
	if isDemo(t) {
		return nil
	}
	store, row, err := a.findRow(t, session)
	if err != nil {
		return err
	}
	if row.Pod == "" || row.Phase != "Running" {
		return errors.New("resume the helper first")
	}
	if orDefault(row.Agent, agentClaude) != agentClaude {
		return errors.New("signing in to MCP servers works for Claude Code helpers")
	}
	list, err := a.HelperMCP(t, session)
	if err != nil {
		return err
	}
	i := slices.IndexFunc(list, func(m agentsv1.MCPServer) bool { return m.Name == name })
	ctx, cancel := context.WithTimeout(a.ctx, mcpSignInFor)
	defer cancel()
	if err := store.MCPLogin(ctx, row.Pod, list, i, func(u string) error { a.openURL(u); return nil }); err != nil {
		return err
	}
	return store.Restart(ctx, session)
}
