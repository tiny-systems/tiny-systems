package main

import "testing"

func TestWithGeminiKeepsOthers(t *testing.T) {
	d := map[string][]byte{keyOAuth: []byte("c"), keyCodexAuth: []byte("x"), keyGeminiKey: []byte("old")}
	withGemini(d, keyGeminiOAuth, []byte("{}"))
	if geminiKind(d) != kindGoogle || d[keyGeminiKey] != nil || string(d[keyOAuth]) != "c" || string(d[keyCodexAuth]) != "x" {
		t.Fatalf("got %v", d)
	}
	withGemini(d, "", nil)
	if geminiKind(d) != "" || len(d) != 2 {
		t.Fatalf("sign out left %v", d)
	}
}

func TestGeminiAPIKey(t *testing.T) {
	for key, ok := range map[string]bool{
		"AIzaSyDemo123": true,
		"AQ.Ab8RN6demo": true,
		"":              false,
		"sk-proj-x":     false,
		"AIza x":        false,
	} {
		if got := geminiAPIKey(key) == nil; got != ok {
			t.Errorf("%q: ok=%v, want %v", key, got, ok)
		}
	}
}
