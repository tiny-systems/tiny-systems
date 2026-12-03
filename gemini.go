package main

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"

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
	// Gateway: the API key is kept in the greenhouse's egress proxy, and
	// helpers hold only a placeholder.
	Gateway bool `json:"gateway"`
}

// GeminiOnMac is what this Mac can offer: a Google login Gemini CLI saved
// to a file, a shortcut past signing in again.
type GeminiOnMac struct {
	Login bool `json:"login"`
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
	if checkGeminiLogin(raw) != nil {
		return nil, errors.New("this Mac's Gemini login can't be refreshed in a helper: sign in with Google again, or use an API key")
	}
	return raw, nil
}

// checkGeminiLogin accepts Gemini CLI's oauth_creds.json only when a
// helper can refresh it: it carries a refresh token.
func checkGeminiLogin(raw []byte) error {
	var creds struct {
		RefreshToken string `json:"refresh_token"`
	}
	if json.Unmarshal(raw, &creds) != nil || creds.RefreshToken == "" {
		return errors.New("the Google sign-in came back without a refresh token")
	}
	return nil
}

// geminiAPIKey checks a pasted Gemini API key. Google has changed its key
// format before, so only catch what is plainly not one: nothing, stray
// whitespace, or another provider's key.
func geminiAPIKey(key string) error {
	switch {
	case key == "":
		return errors.New("paste a Gemini API key first")
	case strings.ContainsAny(key, " \t\r\n"):
		return errors.New("that has spaces or line breaks in it: paste just the key")
	case strings.HasPrefix(key, "sk-"):
		return errors.New("that's an OpenAI or Claude key: paste the key from Google AI Studio")
	}
	return nil
}

// GeminiOnThisMac says what this Mac can hand a garden for Gemini.
func (a *App) GeminiOnThisMac() GeminiOnMac {
	_, err := macGeminiLogin()
	return GeminiOnMac{Login: err == nil}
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
		return storeGeminiLogin(ctx, c, raw)
	})
}

// storeGeminiLogin stores a Google login for Gemini, dropping any API key,
// wherever it was kept.
func storeGeminiLogin(ctx context.Context, c *fleet.Client, raw []byte) error {
	if err := c.RemoveGeminiKey(ctx); err != nil {
		return err
	}
	return editAgentEnv(ctx, c, func(d map[string][]byte) { withGemini(d, keyGeminiOAuth, raw) })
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
	// tiny keeps it in the egress proxy when the greenhouse has one, so
	// helpers never hold it.
	return a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		_, err := c.StoreGeminiKey(ctx, key)
		return err
	})
}

// GeminiSignOut removes a garden's Gemini sign-in. Running helpers keep
// what they started with.
func (a *App) GeminiSignOut(t Target) error {
	if isDemo(t) {
		return errNotInDemo
	}
	return a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		if err := c.RemoveGeminiKey(ctx); err != nil {
			return err
		}
		return editAgentEnv(ctx, c, func(d map[string][]byte) { withGemini(d, "", nil) })
	})
}
