package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestMacMCP(t *testing.T) {
	dir := t.TempDir()
	proj := filepath.Join(dir, "proj")
	_ = os.MkdirAll(proj, 0o755)
	cfg := filepath.Join(dir, ".claude.json")
	_ = os.WriteFile(cfg, []byte(`{
	  "mcpServers": {
	    "higgsfield": {"type": "http", "url": "https://mcp.higgsfield.ai/mcp"},
	    "Home Assistant": {"type": "sse", "url": "http://ha.local/mcp", "headers": {"Authorization": "Bearer SECRET"}},
	    "tiny": {"type": "http", "url": "http://localhost:1/mcp"},
	    "getfound": {"command": "getfound", "args": ["mcp"]}
	  },
	  "projects": {"`+proj+`": {"mcpServers": {"linear-server": {"type": "http", "url": "https://mcp.linear.app/mcp"}}}}
	}`), 0o600)
	_ = os.WriteFile(filepath.Join(proj, ".mcp.json"), []byte(`{"mcpServers": {"figma": {"type": "http", "url": "https://mcp.figma.com/mcp"}}}`), 0o600)

	got := macMCP(cfg, proj)
	want := []MacMCP{
		{Name: "figma", URL: "https://mcp.figma.com/mcp", Kind: mcpWeb},
		{Name: "higgsfield", URL: "https://mcp.higgsfield.ai/mcp", Kind: mcpWeb},
		{Name: "linear-server", URL: "https://mcp.linear.app/mcp", Kind: mcpWeb},
		{Name: "home-assistant", URL: "http://ha.local/mcp", Kind: mcpKey},
		{Name: "getfound", Kind: mcpLocal},
	}
	if len(got) != len(want) {
		t.Fatalf("got %+v", got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("%d: got %+v, want %+v", i, got[i], want[i])
		}
	}
	if n := len(macMCP(cfg, "")); n != 3 {
		t.Errorf("without a folder: %d servers", n)
	}
	picked := webMCP(got, []string{"higgsfield", "home-assistant", "getfound"})
	if len(picked) != 1 || picked[0].Name != "higgsfield" {
		t.Errorf("picked %+v", picked)
	}
	if mcpName("1st Server!") != "st-server" {
		t.Error(mcpName("1st Server!"))
	}
}
