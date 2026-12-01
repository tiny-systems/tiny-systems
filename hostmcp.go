package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	agentsv1 "github.com/tiny-systems/tiny/api/v1alpha1"
)

// MacMCP is an MCP server Claude Code on this Mac uses, as far as a helper
// could use it too. Only names and addresses are read: a key in a
// server's headers is named, never read out.
type MacMCP struct {
	Name string `json:"name"` // as a helper would know it
	URL  string `json:"url,omitempty"`
	// Kind is "web" (an address a helper can reach; it may ask you to
	// sign in), "key" (it sends a key from your settings, not copied) or
	// "local" (a program on this Mac).
	Kind string `json:"kind"`
}

const (
	mcpWeb   = "web"
	mcpKey   = "key"
	mcpLocal = "local"
)

// MacMCPServers lists the MCP servers Claude Code uses on this Mac, for
// dir (its project's own, then yours) or, with dir "", yours alone.
func (a *App) MacMCPServers(dir string) []MacMCP {
	home, _ := os.UserHomeDir()
	return macMCP(filepath.Join(home, ".claude.json"), dir)
}

type mcpEntry struct {
	Type    string            `json:"type"`
	URL     string            `json:"url"`
	Command string            `json:"command"`
	Headers map[string]string `json:"headers"`
}

func macMCP(claudeJSON, dir string) []MacMCP {
	var cfg struct {
		MCPServers map[string]mcpEntry `json:"mcpServers"`
		Projects   map[string]struct {
			MCPServers map[string]mcpEntry `json:"mcpServers"`
		} `json:"projects"`
	}
	if raw, err := os.ReadFile(claudeJSON); err == nil {
		_ = json.Unmarshal(raw, &cfg)
	}
	all := map[string]mcpEntry{}
	for n, e := range cfg.MCPServers {
		all[n] = e
	}
	if dir != "" {
		for n, e := range cfg.Projects[dir].MCPServers {
			all[n] = e
		}
		var shared struct {
			MCPServers map[string]mcpEntry `json:"mcpServers"`
		}
		if raw, err := os.ReadFile(filepath.Join(dir, ".mcp.json")); err == nil && json.Unmarshal(raw, &shared) == nil {
			for n, e := range shared.MCPServers {
				all[n] = e
			}
		}
	}
	out := []MacMCP{}
	seen := map[string]bool{}
	for n, e := range all {
		name := mcpName(n)
		if name == "" || name == "tiny" || seen[name] {
			continue // tiny: every helper has its own
		}
		seen[name] = true
		m := MacMCP{Name: name}
		switch {
		case e.Command != "":
			m.Kind = mcpLocal
		case e.URL != "" && len(e.Headers) > 0:
			m.Kind, m.URL = mcpKey, e.URL
		case strings.HasPrefix(e.URL, "https://") || strings.HasPrefix(e.URL, "http://"):
			m.Kind, m.URL = mcpWeb, e.URL
		default:
			continue
		}
		out = append(out, m)
	}
	slices.SortFunc(out, func(a, b MacMCP) int {
		if a.Kind != b.Kind {
			return strings.Compare(kindRank(a.Kind), kindRank(b.Kind))
		}
		return strings.Compare(a.Name, b.Name)
	})
	return out
}

func kindRank(k string) string { return map[string]string{mcpWeb: "0", mcpKey: "1", mcpLocal: "2"}[k] }

var mcpNameBad = regexp.MustCompile(`[^a-z0-9-]+`)

// mcpName makes a server's name one a helper accepts: lower case letters,
// digits and dashes, starting with a letter, at most 32 characters.
func mcpName(n string) string {
	n = strings.Trim(mcpNameBad.ReplaceAllString(strings.ToLower(n), "-"), "-")
	n = strings.TrimLeft(n, "0123456789-")
	if len(n) > 32 {
		n = strings.TrimRight(n[:32], "-")
	}
	return n
}

// webMCP picks the named servers a helper can use from list.
func webMCP(list []MacMCP, names []string) []agentsv1.MCPServer {
	var out []agentsv1.MCPServer
	for _, m := range list {
		if m.Kind == mcpWeb && slices.Contains(names, m.Name) {
			out = append(out, agentsv1.MCPServer{Name: m.Name, URL: m.URL})
		}
	}
	return out
}
