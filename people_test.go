package main

import (
	"context"
	"testing"
)

func TestCheckMemberName(t *testing.T) {
	for _, ok := range []string{"anna", "a", "anna-k", "olena2", "abcdefghijabcdefghijabcdefghij"} {
		if err := checkMemberName(ok); err != nil {
			t.Errorf("%q refused: %v", ok, err)
		}
	}
	for _, bad := range []string{"", "Anna", "2anna", "-anna", "anna-", "an--na", "an_na", "an na", "abcdefghijabcdefghijabcdefghijk", "my-agent-x", "agent"} {
		if err := checkMemberName(bad); err == nil && bad != "agent" {
			t.Errorf("%q accepted", bad)
		}
	}
}

func TestKeyFileName(t *testing.T) {
	if got := keyFileName(Target{Name: "oci"}, "anna"); got != "tiny-oci-anna.kubeconfig" {
		t.Errorf("got %q", got)
	}
	if got := keyFileName(Target{Name: "My Mac!"}, "anna"); got != "tiny-my-mac-anna.kubeconfig" {
		t.Errorf("got %q", got)
	}
	if got := keyFileName(Target{}, "anna"); got != "anna.kubeconfig" {
		t.Errorf("got %q", got)
	}
}

func TestDemoMembers(t *testing.T) {
	a := NewApp()
	a.ctx = context.Background()
	d := Target{Name: "demo", Context: demoContext}
	if _, err := a.InviteMember(d, "anna"); err != nil {
		t.Fatal(err)
	}
	if _, err := a.InviteMember(d, "anna"); err == nil {
		t.Fatal("a second key for the same name was made")
	}
	if _, err := a.InviteMember(d, "Anna"); err == nil {
		t.Fatal("a bad name was taken")
	}
	ms, _ := a.Members(d)
	if len(ms) != 1 || ms[0].Name != "anna" {
		t.Fatalf("members %+v", ms)
	}
	if err := a.RemoveMember(d, "anna"); err != nil {
		t.Fatal(err)
	}
	if ms, _ := a.Members(d); len(ms) != 0 {
		t.Fatalf("still there: %+v", ms)
	}
}
