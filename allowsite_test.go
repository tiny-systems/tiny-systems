package main

import (
	"strings"
	"testing"
)

func TestPlainHost(t *testing.T) {
	label63 := strings.Repeat("a", 63)
	label64 := strings.Repeat("a", 64)
	// 4 labels of 63 plus 3 dots is 255; trim to exactly 253 and 254.
	long := label63 + "." + label63 + "." + label63 + "." + label63[:58] + ".com" // 63*3+58+3+4 = 254
	if len(long) != 254 {
		t.Fatalf("long host is %d characters", len(long))
	}
	ok253 := long[1:]
	for _, c := range []struct {
		h  string
		ok bool
	}{
		{"registry.yarnpkg.com", true},
		{"xn--80ak6aa92e.com", true},
		{"a.co", true},
		{"a-b.c-d.example", true},
		{label63 + ".com", true},
		{ok253, true},
		{".com", false},
		{"com", false},
		{".evil.com", false},
		{"evil.com.", false},
		{"*.evil.com", false},
		{"evil.com:443", false},
		{"a@evil.com", false},
		{"1.2.3.4", false},
		{"::1", false},
		{"[::1]", false},
		{"-a.com", false},
		{"a-.com", false},
		{"a..com", false},
		{"Evil.com", false},
		{"evil.com ", false},
		{" evil.com", false},
		{"https://evil.com", false},
		{"evil.c", false},
		{"evil.c0m", false},
		{"under_score.com", false},
		{label64 + ".com", false},
		{long, false},
		{"", false},
		{".", false},
	} {
		if got := plainHost(c.h); got != c.ok {
			t.Errorf("plainHost(%q) = %v, want %v", c.h, got, c.ok)
		}
	}
}

func TestAllowSiteRefusesAllButOnePlainSite(t *testing.T) {
	a := &App{}
	for _, h := range []string{".com", ".evil.com", "*.evil.com", "evil.com:443", "1.2.3.4", "Evil.com", ""} {
		err := a.AllowSite(demoTarget(), h)
		if err == nil || err.Error() != "Only a single site can be allowed this way." {
			t.Errorf("AllowSite(%q) = %v", h, err)
		}
	}
	// A plain site passes the check and reaches the greenhouse, which in
	// the demo refuses every change.
	if err := a.AllowSite(demoTarget(), "registry.yarnpkg.com"); err != errNotInDemo {
		t.Errorf("AllowSite(plain) = %v, want the demo's refusal", err)
	}
}

func TestWholeTopLevelName(t *testing.T) {
	for _, c := range []struct {
		h    string
		want string // "" when allowed
	}{
		{".example.com", ""},
		{"example.com", ""},
		{"co.uk", ""},
		{".co.uk", ""},
		{"Example.COM", ""},
		{".com", "That would open every site ending in .com. Name a site or a company’s domain instead."},
		{"com", "That would open every site ending in .com. Name a site or a company’s domain instead."},
		{".", "Name a site or a company’s domain, like example.com."},
		{"", "Name a site or a company’s domain, like example.com."},
		{"..com", "Name a site or a company’s domain, like example.com."},
		{"1.2.3.4", "Name a site or a company’s domain, like example.com."},
		{"example.com.", "Name a site or a company’s domain, like example.com."},
	} {
		err := wholeTopLevel(c.h)
		got := ""
		if err != nil {
			got = err.Error()
		}
		if got != c.want {
			t.Errorf("wholeTopLevel(%q) = %q, want %q", c.h, got, c.want)
		}
	}
	// The binding checks before it reaches the greenhouse.
	a := &App{}
	if err := a.AllowHost(demoTarget(), ".com"); err == nil || !strings.Contains(err.Error(), "every site ending in .com") {
		t.Errorf("AllowHost(.com) = %v", err)
	}
	if err := a.AllowHost(demoTarget(), ".example.com"); err != errNotInDemo {
		t.Errorf("AllowHost(.example.com) = %v, want the demo's refusal", err)
	}
}
