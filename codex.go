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

	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"sigs.k8s.io/controller-runtime/pkg/client"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

// The keys `tiny setup` stores Codex's sign-in under, in the same
// tiny-agent-env Secret as Claude's.
const (
	keyCodexAuth = "TINY_CODEX_AUTH_JSON"
	keyOpenAI    = "OPENAI_API_KEY"
)

// Sign-in kinds the window shows.
const (
	kindChatGPT      = "chatgpt"
	kindAPIKey       = "apikey"
	kindSubscription = "subscription"
)

// CodexSignIn says how a garden's Codex helpers sign in: "chatgpt" (a
// ChatGPT login), "apikey" (an OpenAI API key) or "" (they can't).
type CodexSignIn struct {
	Kind string `json:"kind"`
}

// CodexOnMac is what this Mac can offer a garden: an existing ChatGPT
// login for Codex, and whether the codex command is there to make one.
type CodexOnMac struct {
	Login bool `json:"login"`
	CLI   bool `json:"cli"`
}

// codexKind reads the kind from tiny-agent-env's data.
func codexKind(data map[string][]byte) string {
	switch {
	case len(data[keyCodexAuth]) > 0:
		return kindChatGPT
	case len(data[keyOpenAI]) > 0:
		return kindAPIKey
	}
	return ""
}

// claudeStoredKind is which Claude credential tiny-agent-env holds.
func claudeStoredKind(data map[string][]byte) string {
	switch {
	case len(data[keyOAuth]) > 0:
		return kindSubscription
	case len(data[keyAPIKey]) > 0:
		return kindAPIKey
	}
	return ""
}

// agentEnv reads tiny-agent-env, nil when it doesn't exist.
func agentEnv(ctx context.Context, c *fleet.Client) (*corev1.Secret, error) {
	s := &corev1.Secret{}
	err := c.Kube.Client.Get(ctx, client.ObjectKey{Namespace: c.Kube.Namespace, Name: agentEnvSecret}, s)
	if apierrors.IsNotFound(err) {
		return nil, nil
	}
	return s, err
}

// editAgentEnv applies edit to tiny-agent-env's data, creating the Secret
// when it isn't there yet.
func editAgentEnv(ctx context.Context, c *fleet.Client, edit func(map[string][]byte)) error {
	s, err := agentEnv(ctx, c)
	if err != nil {
		return err
	}
	if s == nil {
		data := map[string][]byte{}
		edit(data)
		return c.Kube.Client.Create(ctx, &corev1.Secret{
			ObjectMeta: metav1.ObjectMeta{Namespace: c.Kube.Namespace, Name: agentEnvSecret},
			Data:       data,
		})
	}
	if s.Data == nil {
		s.Data = map[string][]byte{}
	}
	edit(s.Data)
	s.StringData = nil
	return c.Kube.Client.Update(ctx, s)
}

// withCodex sets one Codex credential and drops the other kind, so an old
// API key can't outrank a new ChatGPT login. Claude's keys are kept.
func withCodex(data map[string][]byte, key string, value []byte) {
	delete(data, keyCodexAuth)
	delete(data, keyOpenAI)
	if key != "" {
		data[key] = value
	}
}

func codexAuthPath() string {
	home, _ := os.UserHomeDir()
	return filepath.Join(home, ".codex", "auth.json")
}

// macCodexLogin reads this Mac's ChatGPT login for Codex and checks it is
// one: an auth.json holding only an API key, or something else, is refused.
func macCodexLogin() ([]byte, error) {
	raw, err := os.ReadFile(codexAuthPath())
	if err != nil {
		return nil, errors.New("there's no Codex login on this Mac yet: sign in with ChatGPT first")
	}
	var auth struct {
		Tokens *struct {
			RefreshToken string `json:"refresh_token"`
		} `json:"tokens"`
	}
	if json.Unmarshal(raw, &auth) != nil || auth.Tokens == nil || auth.Tokens.RefreshToken == "" {
		return nil, errors.New("this Mac's Codex login isn't a ChatGPT sign-in: use an OpenAI key instead")
	}
	return raw, nil
}

// openAIKey checks a pasted OpenAI API key.
func openAIKey(key string) error {
	switch {
	case key == "":
		return errors.New("paste an OpenAI key first")
	case strings.ContainsAny(key, " \t\r\n"):
		return errors.New("that has spaces or line breaks in it: paste just the key")
	case !strings.HasPrefix(key, "sk-"):
		return errors.New("that doesn't look like an OpenAI key: it should start with sk-")
	case strings.HasPrefix(key, "sk-ant-"):
		return errors.New("that's a Claude key: it goes in Claude sign-in")
	}
	return nil
}

// CodexOnThisMac says what this Mac can hand a garden for Codex.
func (a *App) CodexOnThisMac() CodexOnMac {
	_, err := macCodexLogin()
	_, cerr := codexCLI()
	return CodexOnMac{Login: err == nil, CLI: cerr == nil}
}

// CodexUseMacLogin copies this Mac's ChatGPT login for Codex into a
// garden, as `tiny setup` does. Codex refreshes it in each helper.
func (a *App) CodexUseMacLogin(t Target) error {
	if isDemo(t) {
		return errNotInDemo
	}
	raw, err := macCodexLogin()
	if err != nil {
		return err
	}
	return a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		return editAgentEnv(ctx, c, func(d map[string][]byte) { withCodex(d, keyCodexAuth, raw) })
	})
}

// CodexSignInKey stores a pasted OpenAI API key for a garden's Codex
// helpers. The key is never logged or returned.
func (a *App) CodexSignInKey(t Target, key string) error {
	key = strings.TrimSpace(key)
	if err := openAIKey(key); err != nil {
		return err
	}
	if isDemo(t) {
		return errNotInDemo
	}
	return a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		return editAgentEnv(ctx, c, func(d map[string][]byte) { withCodex(d, keyOpenAI, []byte(key)) })
	})
}

// CodexSignOut removes a garden's Codex sign-in. Running helpers keep
// what they started with.
func (a *App) CodexSignOut(t Target) error {
	if isDemo(t) {
		return errNotInDemo
	}
	return a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		return editAgentEnv(ctx, c, func(d map[string][]byte) { withCodex(d, "", nil) })
	})
}

// ClaudeSignOut removes the Claude key stored in a garden for its helpers
// (the window offers it only then; a gateway key is managed there).
func (a *App) ClaudeSignOut(t Target) error {
	if isDemo(t) {
		return errNotInDemo
	}
	return a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		return c.RemoveClaudeCredential(ctx)
	})
}

// CodexLogin opens Terminal running `codex login`: Codex signs in with
// ChatGPT in the browser and saves the login on this Mac, which the
// window then offers to copy. The app never sees the password.
func (a *App) CodexLogin() error {
	bin, err := codexCLI()
	if err != nil {
		return err
	}
	script := `on run argv
tell application "Terminal"
	activate
	do script (quoted form of (item 1 of argv)) & " login"
end tell
end run`
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	return exec.CommandContext(ctx, "osascript", "-e", script, bin).Run()
}

// codexCLI finds the codex command the way claudeCLI finds claude.
func codexCLI() (string, error) {
	if p, err := exec.LookPath("codex"); err == nil {
		return p, nil
	}
	home, _ := os.UserHomeDir()
	for _, p := range []string{
		"/opt/homebrew/bin/codex", "/usr/local/bin/codex",
		filepath.Join(home, ".local", "bin", "codex"),
		filepath.Join(home, ".npm-global", "bin", "codex"),
	} {
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			return p, nil
		}
	}
	return "", errors.New("Codex isn't installed on this Mac: brew install codex, or paste an OpenAI key")
}
