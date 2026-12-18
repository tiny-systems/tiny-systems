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
	if _, _, err := mcpByAddress("x", "https://localhost:8080"); err == nil || err.Error() != "that address is on this Mac; a helper in a greenhouse can't reach it" {
		t.Errorf("localhost: %v", err)
	}
}

// The server's host goes on the greenhouse's allow-list as is, so it must
// be one plain site name: never a whole domain, a wildcard or an address.
func TestMCPByAddressOneSite(t *testing.T) {
	const want = "Use the server's address with one site's name, like https://mcp.example.com/mcp"
	for _, addr := range []string{
		"https://.com/mcp",
		"https://*.example.com/x",
		"https://10.0.0.1/mcp",
		"https://[fe80::1]/x",
		"https://com/mcp",
		"https://mcp.example.com./x",
		"https://-x.example.com/x",
	} {
		if _, host, err := mcpByAddress("x", addr); err == nil || err.Error() != want {
			t.Errorf("%s: got host %q, err %v", addr, host, err)
		}
	}
	m, host, err := mcpByAddress("x", "https://MCP.Example.com/x")
	if err != nil || host != "mcp.example.com" || m.URL != "https://mcp.example.com/x" {
		t.Fatalf("mixed case: got %+v %q %v", m, host, err)
	}
}
