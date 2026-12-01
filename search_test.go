package main

import (
	"strings"
	"testing"
)

func TestDemoSearch(t *testing.T) {
	res := demoSearch("welcome")
	if len(res) == 0 {
		t.Fatal("the demo conversations hold no 'welcome'")
	}
	for i, h := range res {
		for _, hit := range h.Hits {
			if !strings.Contains(strings.ToLower(hit.Text), "welcome") {
				t.Errorf("%s: hit without the phrase: %q", h.Session, hit.Text)
			}
		}
		if i > 0 && h.Hits[0].At.After(res[i-1].Hits[0].At) {
			t.Errorf("helpers out of order at %d", i)
		}
	}
	if got := demoSearch("zzqx-no-such-words"); len(got) != 0 {
		t.Errorf("found %+v", got)
	}
}

func TestSnippet(t *testing.T) {
	long := strings.Repeat("word ", 100)
	s := snippet(long+"the welcome email\n"+long, "WELCOME")
	if !strings.HasPrefix(s, "…") || !strings.HasSuffix(s, "…") || !strings.Contains(s, "the welcome email") {
		t.Fatalf("snippet = %q", s)
	}
	if got := snippet("Short welcome", "welcome"); got != "Short welcome" {
		t.Fatalf("snippet = %q", got)
	}
}
