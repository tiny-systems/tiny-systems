package main

import (
	"strings"
	"testing"
)

func TestSetName(t *testing.T) {
	g2 := Target{Name: "garden2", Context: "garden2", Namespace: "tiny"}
	home := Target{Name: "home", Context: "tinybox", Namespace: "agents"}
	targets := []Target{g2, home}
	m := map[string]string{}

	if err := setName(m, targets, g2, "  Our   garden "); err != nil {
		t.Fatal(err)
	}
	if m["garden2/tiny"] != "Our garden" {
		t.Fatalf("name kept as %q, want spaces tidied", m["garden2/tiny"])
	}
	// Another greenhouse's shown name, its own or yours, is taken.
	if err := setName(m, targets, home, "our GARDEN"); err == nil || !strings.Contains(err.Error(), "already called Our garden") {
		t.Fatalf("same name as another greenhouse: %v", err)
	}
	if err := setName(m, targets, g2, "home"); err == nil {
		t.Fatal("the other greenhouse's own name was allowed")
	}
	if err := setName(m, targets, g2, strings.Repeat("x", 41)); err == nil {
		t.Fatal("a 41-character name was allowed")
	}
	// Empty, or its own name, takes yours away.
	if err := setName(m, targets, g2, ""); err != nil || m["garden2/tiny"] != "" {
		t.Fatalf("empty name: %v, left %q", err, m["garden2/tiny"])
	}
	_ = setName(m, targets, g2, "Shed")
	if err := setName(m, targets, g2, "Garden2"); err != nil {
		t.Fatal(err)
	}
	if _, ok := m["garden2/tiny"]; ok {
		t.Fatal("its own name was stored as yours")
	}
}
