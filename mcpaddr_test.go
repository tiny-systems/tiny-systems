package main

import "testing"

func TestMCPByAddress(t *testing.T) {
	m, host, err := mcpByAddress(" Lumistack ", "https://mcp.example.com/sse")
	if err != nil || m.Name != "lumistack" || m.URL != "https://mcp.example.com/sse" || host != "mcp.example.com" {
		t.Fatalf("got %+v %q %v", m, host, err)
	}
	bad := map[string][2]string{
		"no name":   {"", "https://x.example"},
		"tiny":      {"tiny", "https://x.example"},
		"bad name":  {"9lives", "https://x.example"},
		"http":      {"x", "http://x.example"},
		"no host":   {"x", "https:///path"},
		"file":      {"x", "file:///etc/passwd"},
		"space":     {"x", "https://x.example/a b"},
		"quote":     {"x", `https://x.example/"`},
		"localhost": {"x", "https://localhost:8080"},
		"not a url": {"x", "lumistack"},
		"long name": {"abcdefghijklmnopqrstuvwxyzabcdefg", "https://x.example"},
	}
	for why, in := range bad {
		if _, _, err := mcpByAddress(in[0], in[1]); err == nil {
			t.Errorf("%s: accepted %q %q", why, in[0], in[1])
		}
	}
}
