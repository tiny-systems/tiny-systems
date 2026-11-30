package main

import (
	"context"
	"strings"
	"testing"
)

// What a login hands back is checked before anything is stored: a helper
// must be able to keep each sign-in fresh on its own.
func TestStoreSignInRefusesWhatAHelperCannotUse(t *testing.T) {
	ctx := context.Background()
	for _, c := range []struct{ agent, value, want string }{
		{agentClaude, "sk-ant-api03-key", "subscription token"},
		{agentClaude, "not a token", "subscription token"},
		{agentCodex, `{"OPENAI_API_KEY":"sk-x","tokens":null}`, "refresh token"},
		{agentGemini, `{"access_token":"a"}`, "refresh token"},
		{"aider", "x", "no sign-in"},
	} {
		err := storeSignIn(ctx, nil, c.agent, "k", []byte(c.value))
		if err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s %q: err = %v, want %q", c.agent, c.value, err, c.want)
		}
	}
}

func TestLoginChecks(t *testing.T) {
	if checkCodexLogin([]byte(`{"tokens":{"refresh_token":"r"}}`)) != nil {
		t.Error("a ChatGPT login with a refresh token is fine")
	}
	if checkGeminiLogin([]byte(`{"access_token":"a","refresh_token":"r"}`)) != nil {
		t.Error("a Google login with a refresh token is fine")
	}
	if checkGeminiLogin([]byte(`not json`)) == nil || checkCodexLogin(nil) == nil {
		t.Error("garbage must not pass")
	}
}
