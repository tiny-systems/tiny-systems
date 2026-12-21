package main

import (
	"slices"
	"testing"

	agentsv1 "github.com/tiny-systems/tiny/api/v1alpha1"
)

// A server taken from this Mac gets its site allowed too, not only one
// typed in: before, a project's server from this Mac was turned away.
func TestAddMCPAllowsTheSitesOfNewServers(t *testing.T) {
	have := []agentsv1.MCPServer{{Name: "lumistack", URL: "https://app.example.com/mcp"}}
	more := []agentsv1.MCPServer{
		{Name: "lumistack", URL: "https://app.example.com/mcp"},
		{Name: "issues", URL: "https://mcp.example.org/v2/mcp"},
		{Name: "home", URL: "https://192.168.1.20:9584/private"},
		{Name: "plain", URL: "http://insecure.example.net/mcp"},
		{Name: "notes", URL: "https://mcp.example.org/notes"},
		{Name: "local", Command: "notes-server"},
	}
	list, added := addMCP(have, more)
	if len(list) != 6 || len(added) != 5 {
		t.Fatalf("list %d, added %d", len(list), len(added))
	}
	if got := mcpHosts(added); !slices.Equal(got, []string{"mcp.example.org"}) {
		t.Fatalf("hosts = %v", got)
	}
}
