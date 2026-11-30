package main

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

// The keys `tiny setup` stores Gemini's sign-in under in tiny-agent-env.
const (
	keyGeminiOAuth = "TINY_GEMINI_OAUTH_JSON"
	keyGeminiKey   = "GEMINI_API_KEY"
	kindGoogle     = "google"
)

// GeminiSignIn says how a garden's Gemini helpers sign in: "google" (a
// Google login), "apikey" (a Gemini API key) or "" (they can't).
type GeminiSignIn struct {
	Kind string `json:"kind"`
}

// GeminiOnMac is what this Mac can offer: a Google login Gemini CLI saved
// to a file, and whether the gemini command is there to make one.
type GeminiOnMac struct {
	Login bool `json:"login"`
	CLI   bool `json:"cli"`
}

func geminiKind(data map[string][]byte) string {
	switch {
	case len(data[keyGeminiOAuth]) > 0:
		return kindGoogle
	case len(data[keyGeminiKey]) > 0:
		return kindAPIKey
	}
	return ""
}

// withGemini sets one Gemini credential and drops the other kind. Claude's
// and Codex's keys are kept.
func withGemini(data map[string][]byte, key string, value []byte) {
	delete(data, keyGeminiOAuth)
	delete(data, keyGeminiKey)
	if key != "" {
		data[key] = value
	}
}

func geminiCredsPath() string {
	home, _ := os.UserHomeDir()
	return filepath.Join(home, ".gemini", "oauth_creds.json")
}

// macGeminiLogin reads the Google login Gemini CLI saved on this Mac and
// checks it can be refreshed elsewhere (it carries a refresh token).
func macGeminiLogin() ([]byte, error) {
	raw, err := os.ReadFile(geminiCredsPath())
	if err != nil {
		return nil, errors.New("there's no Gemini login saved on this Mac yet: sign in with Google first")
	}
	var creds struct {
		RefreshToken string `json:"refresh_token"`
	}
	if json.Unmarshal(raw, &creds) != nil || creds.RefreshToken == "" {
		return nil, errors.New("this Mac's Gemini login can't be refreshed in a helper: sign in with Google again, or use an API key")
	}
	return raw, nil
}

// geminiAPIKey checks a pasted Gemini API key (Google AI Studio keys start
// with AIza).
func geminiAPIKey(key string) error {
	switch {
	case key == "":
		return errors.New("paste a Gemini API key first")
	case strings.ContainsAny(key, " \t\r\n"):
		return errors.New("that has spaces or line breaks in it: paste just the key")
	case !strings.HasPrefix(key, "AIza"):
		return errors.New("that doesn't look like a Gemini API key: it should start with AIza")
	}
	return nil
}

// GeminiOnThisMac says what this Mac can hand a garden for Gemini.
func (a *App) GeminiOnThisMac() GeminiOnMac {
	_, err := macGeminiLogin()
	_, cerr := geminiCLI()
	return GeminiOnMac{Login: err == nil, CLI: cerr == nil}
}

// GeminiUseMacLogin copies this Mac's Google login for Gemini into a
// garden, as `tiny setup` does. Gemini refreshes it in each helper.
func (a *App) GeminiUseMacLogin(t Target) error {
	if isDemo(t) {
		return errNotInDemo
	}
	raw, err := macGeminiLogin()
	if err != nil {
		return err
	}
	return a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		return editAgentEnv(ctx, c, func(d map[string][]byte) { withGemini(d, keyGeminiOAuth, raw) })
	})
}

// GeminiSignInKey stores a pasted Gemini API key for a garden's Gemini
// helpers. The key is never logged or returned.
func (a *App) GeminiSignInKey(t Target, key string) error {
	key = strings.TrimSpace(key)
	if err := geminiAPIKey(key); err != nil {
		return err
	}
	if isDemo(t) {
		return errNotInDemo
	}
	return a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		return editAgentEnv(ctx, c, func(d map[string][]byte) { withGemini(d, keyGeminiKey, []byte(key)) })
	})
}

// GeminiSignOut removes a garden's Gemini sign-in. Running helpers keep
// what they started with.
func (a *App) GeminiSignOut(t Target) error {
	if isDemo(t) {
		return errNotInDemo
	}
	return a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		return editAgentEnv(ctx, c, func(d map[string][]byte) { withGemini(d, "", nil) })
	})
}

// GeminiLogin opens Terminal running gemini with file storage forced, so
// the Google login it makes lands in ~/.gemini/oauth_creds.json (not the
// keychain) where the window can copy it. Gemini asks how to sign in on
// first start; the app never sees the password.
func (a *App) GeminiLogin() error {
	bin, err := geminiCLI()
	if err != nil {
		return err
	}
	script := `on run argv
tell application "Terminal"
	activate
	do script "GEMINI_FORCE_FILE_STORAGE=true " & (quoted form of (item 1 of argv))
end tell
end run`
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	return exec.CommandContext(ctx, "osascript", "-e", script, bin).Run()
}

// geminiCLI finds the gemini command the way claudeCLI finds claude.
func geminiCLI() (string, error) {
	if p, err := exec.LookPath("gemini"); err == nil {
		return p, nil
	}
	home, _ := os.UserHomeDir()
	for _, p := range []string{
		"/opt/homebrew/bin/gemini", "/usr/local/bin/gemini",
		filepath.Join(home, ".local", "bin", "gemini"),
		filepath.Join(home, ".npm-global", "bin", "gemini"),
	} {
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			return p, nil
		}
	}
	return "", errors.New("Gemini CLI isn't installed on this Mac: brew install gemini-cli, or paste an API key")
}
