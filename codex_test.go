package main

import "testing"

func TestWithCodexKeepsClaude(t *testing.T) {
	d := map[string][]byte{keyOAuth: []byte("c"), keyOpenAI: []byte("old")}
	withCodex(d, keyCodexAuth, []byte("{}"))
	if string(d[keyOAuth]) != "c" || d[keyOpenAI] != nil || string(d[keyCodexAuth]) != "{}" {
		t.Fatalf("got %v", d)
	}
	withCodex(d, "", nil)
	if codexKind(d) != "" || string(d[keyOAuth]) != "c" {
		t.Fatalf("sign out left %v", d)
	}
}

func TestOpenAIKey(t *testing.T) {
	for key, ok := range map[string]bool{
		"sk-proj-abc":    true,
		"":               false,
		"sk-ant-api03-x": false,
		"hello":          false,
		"sk-a b":         false,
	} {
		if got := openAIKey(key) == nil; got != ok {
			t.Errorf("%q: ok=%v, want %v", key, got, ok)
		}
	}
}

func TestKinds(t *testing.T) {
	if codexKind(map[string][]byte{keyOpenAI: []byte("k")}) != kindAPIKey {
		t.Error("api key")
	}
	if claudeStoredKind(map[string][]byte{keyOAuth: []byte("k"), keyAPIKey: []byte("k")}) != kindSubscription {
		t.Error("subscription wins")
	}
}
