package main

import (
	"errors"
	"net"
	"net/url"
	"regexp"
	"slices"
	"strings"

	agentsv1 "github.com/tiny-systems/tiny/api/v1alpha1"
)

// MCPAddress is an MCP server added by its web address, for a helper on a
// Mac with no Claude Code to take servers from.
type MCPAddress struct {
	Name string `json:"name"`
	URL  string `json:"url"`
}

var mcpNameRe = regexp.MustCompile(`^[a-z][a-z0-9-]{0,31}$`)

// mcpByAddress checks a server typed in by hand: a short lowercase name
// and an https address a helper in a greenhouse can reach (not this
// Mac's localhost), on one plain site name. It returns the server and its host, for the
// greenhouse's allow-list.
func mcpByAddress(name, address string) (agentsv1.MCPServer, string, error) {
	name = strings.ToLower(strings.TrimSpace(name))
	address = strings.TrimSpace(address)
	switch {
	case name == "tiny":
		return agentsv1.MCPServer{}, "", errors.New("the name tiny is taken by tiny's own tools; pick another")
	case !mcpNameRe.MatchString(name):
		return agentsv1.MCPServer{}, "", errors.New("name it with lowercase letters, digits and dashes, starting with a letter (up to 32), like lumistack")
	case strings.ContainsAny(address, " \t\n\"'\\"):
		return agentsv1.MCPServer{}, "", errors.New("the address has spaces or quotes in it; paste it exactly as the service gives it")
	}
	u, err := url.Parse(address)
	if err != nil || u.Scheme != "https" || u.Hostname() == "" {
		return agentsv1.MCPServer{}, "", errors.New("use the server's https:// address, as the service gives it")
	}
	if h := u.Hostname(); h == "localhost" || strings.HasPrefix(h, "127.") || h == "::1" {
		return agentsv1.MCPServer{}, "", errors.New("that address is on this Mac; a helper in a greenhouse can't reach it")
	}
	// Its host goes on the greenhouse's allow-list as is: one plain site
	// name only (allowsite.go), never a whole domain, wildcard or address.
	u.Host = strings.ToLower(u.Host)
	if !plainHost(u.Hostname()) {
		return agentsv1.MCPServer{}, "", errNotOneServer
	}
	return agentsv1.MCPServer{Name: name, URL: u.String()}, u.Hostname(), nil
}

// errNotOneServer refuses an MCP address whose host isn't one plain site.
var errNotOneServer = errors.New("Use the server's address with one site's name, like https://mcp.example.com/mcp") //nolint:staticcheck // shown to the person as is

// addMCP adds the servers list doesn't have by name yet, and returns
// the longer list and the ones it added.
func addMCP(list, more []agentsv1.MCPServer) (all, added []agentsv1.MCPServer) {
	for _, m := range more {
		if !slices.ContainsFunc(list, func(x agentsv1.MCPServer) bool { return x.Name == m.Name }) {
			list = append(list, m)
			added = append(added, m)
		}
	}
	return list, added
}

// mcpHosts is the sites of web servers being added, for the greenhouse's
// allow-list: a helper can't reach a server whose site isn't on it,
// whether it was typed in or taken from this Mac. Addresses by number
// and odd names are left out: the allow-list takes plain sites only.
func mcpHosts(servers []agentsv1.MCPServer) []string {
	var hosts []string
	for _, m := range servers {
		u, err := url.Parse(m.URL)
		if err != nil || u.Scheme != "https" {
			continue
		}
		if h := u.Hostname(); net.ParseIP(h) == nil && plainHost(h) && !slices.Contains(hosts, h) {
			hosts = append(hosts, h)
		}
	}
	return hosts
}
