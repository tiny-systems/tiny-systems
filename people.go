package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/tiny-systems/tiny/pkg/fleet"
	"github.com/wailsapp/wails/v2/pkg/runtime"
	corev1 "k8s.io/api/core/v1"
	"sigs.k8s.io/controller-runtime/pkg/client"
)

// People in a greenhouse: the owner (whoever updated it last), and the
// members the owner gave a key. A member's key is a file the owner sends
// them; with it they add the greenhouse to their own app and work with
// their own helpers. The greenhouse itself refuses them its settings and
// other people's helpers.

// memberLabel marks a member's account in the greenhouse (tiny's
// roles.MemberLabel).
const memberLabel = "tinysystems.io/member"

// Member is one person with a member's key.
type Member struct {
	Name  string    `json:"name"`
	Since time.Time `json:"since"`
}

// Members lists the people with a member's key to the greenhouse.
func (a *App) Members(t Target) ([]Member, error) {
	if isDemo(t) {
		a.mu.Lock()
		defer a.mu.Unlock()
		return slices.Clone(a.demoMembers), nil
	}
	var out []Member
	err := a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		var sas corev1.ServiceAccountList
		if err := c.Kube.Client.List(ctx, &sas, client.InNamespace(c.Kube.Namespace), client.HasLabels{memberLabel}); err != nil {
			return err
		}
		for _, sa := range sas.Items {
			out = append(out, Member{Name: sa.Labels[memberLabel], Since: sa.CreationTimestamp.Time})
		}
		return nil
	})
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out, err
}

// InviteMember makes a member's key for name and asks where to save it on
// this Mac. It returns where the file went, or "" when the save was
// cancelled: then the key is taken back, so no key exists that nobody
// holds.
func (a *App) InviteMember(t Target, name string) (string, error) {
	name = strings.TrimSpace(name)
	if err := checkMemberName(name); err != nil {
		return "", err
	}
	if isDemo(t) {
		a.mu.Lock()
		defer a.mu.Unlock()
		if slices.ContainsFunc(a.demoMembers, func(m Member) bool { return m.Name == name }) {
			return "", fmt.Errorf("%s already has a key; take it back first", name)
		}
		a.demoMembers = append(a.demoMembers, Member{Name: name, Since: time.Now()})
		return "~/Downloads/" + name + ".kubeconfig", nil
	}
	var raw []byte
	err := a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		k, err := c.AddMember(ctx, name)
		raw = k.Kubeconfig
		return err
	})
	if err != nil {
		return "", err
	}
	path, err := a.saveKeyFile(t, name, raw)
	if err != nil || path == "" {
		if rerr := a.RemoveMember(t, name); rerr != nil {
			err = errors.Join(err, fmt.Errorf("take the unsaved key back: %w", rerr))
		}
		return "", err
	}
	return path, nil
}

// saveKeyFile asks where to put a member's key and writes it, readable by
// this Mac's user only. "" means the person cancelled.
func (a *App) saveKeyFile(t Target, name string, raw []byte) (string, error) {
	home, _ := os.UserHomeDir()
	path, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title:            fmt.Sprintf("Save %s's key", name),
		DefaultDirectory: filepath.Join(home, "Downloads"),
		DefaultFilename:  keyFileName(t, name),
	})
	if err != nil || path == "" {
		return "", err
	}
	if err := os.WriteFile(path, raw, 0o600); err != nil {
		return "", fmt.Errorf("save the key: %w", err)
	}
	return path, nil
}

// keyFileName names a member's key after the greenhouse and the person,
// so a file sent on is recognisable: tiny-oci-anna.kubeconfig.
func keyFileName(t Target, name string) string {
	g := strings.Map(func(r rune) rune {
		if r >= 'a' && r <= 'z' || r >= '0' && r <= '9' || r == '-' {
			return r
		}
		return '-'
	}, strings.ToLower(t.Name))
	g = strings.Trim(g, "-")
	if g == "" {
		return name + ".kubeconfig"
	}
	return "tiny-" + g + "-" + name + ".kubeconfig"
}

// RemoveMember takes name's key back: the file stops working at once.
// Their helpers stay.
func (a *App) RemoveMember(t Target, name string) error {
	if isDemo(t) {
		a.mu.Lock()
		defer a.mu.Unlock()
		a.demoMembers = slices.DeleteFunc(a.demoMembers, func(m Member) bool { return m.Name == name })
		return nil
	}
	return a.withStore(t, func(ctx context.Context, c *fleet.Client) error { return c.RemoveMember(ctx, name) })
}

// memberName is tiny's rule for a member's name (roles.ValidMemberName):
// it starts their account and every helper of theirs.
var memberName = regexp.MustCompile(`^[a-z][a-z0-9]*(-[a-z0-9]+)*$`)

// checkMemberName says what's wrong with a name before anything is made.
func checkMemberName(name string) error {
	switch {
	case name == "":
		return errors.New("give them a name")
	case len(name) > 30:
		return errors.New("a name is at most 30 characters")
	case !memberName.MatchString(name):
		return errors.New("use lowercase letters and digits, with single dashes between, starting with a letter")
	case strings.Contains("-"+name+"-", "-agent-"):
		return errors.New("a name can't hold the word agent between dashes")
	}
	return nil
}
