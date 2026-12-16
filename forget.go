package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"k8s.io/client-go/tools/clientcmd"
)

// DeleteGarden takes a garden out of the app. withVM is for a garden on
// this Mac: its Lima VM is deleted, with every helper and workspace in it,
// and so are the kubeconfig entries the app added for it. A garden on
// another computer is only forgotten here: its profile leaves tiny's
// config, and nothing on that computer changes.
func (a *App) DeleteGarden(t Target, withVM bool) error {
	if isDemo(t) {
		return errors.New("the demo greenhouse can't be deleted")
	}
	if withVM {
		if !a.isLocalVM(t.Context) {
			return fmt.Errorf("%s isn't a virtual machine on this Mac", t.Name)
		}
		if err := a.limaRun(5*time.Minute, "delete", "--force", vmPrefix+t.Context); err != nil {
			return err
		}
		if err := removeKubeContext(t.Context); err != nil {
			return fmt.Errorf("the VM is deleted, but its kubeconfig entry stays: %w", err)
		}
	}
	if err := removeProfile(t); err != nil {
		return err
	}
	// A greenhouse added from a file someone sent: its copy goes once no
	// other greenhouse uses it.
	inUse := func(ctx string) bool {
		for _, o := range a.Targets() {
			if o.Context == ctx {
				return true
			}
		}
		return false
	}
	if !inUse(t.Context) {
		if err := forgetStoredContext(kubeStoreDir(), t.Context, inUse); err != nil {
			return fmt.Errorf("removed, but its copy of the file stays: %w", err)
		}
		useStoredKubeconfigs()
	}
	a.mu.Lock()
	delete(a.stores, t.Context+"/"+t.Namespace)
	a.mu.Unlock()
	return nil
}

func (a *App) isLocalVM(name string) bool {
	for _, v := range a.Local().VMs {
		if v.Name == name {
			return true
		}
	}
	return false
}

// removeProfile drops every tiny profile pointing at the garden, and the
// pinned context when it is this garden (tiny then falls back to the
// kubeconfig's current context). Other fields are kept.
func removeProfile(t Target) error {
	dir, err := os.UserConfigDir()
	if err != nil {
		return err
	}
	return removeProfileIn(filepath.Join(dir, "tiny", "config.json"), t)
}

func removeProfileIn(path string, t Target) error {
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	doc := map[string]any{}
	if err := json.Unmarshal(b, &doc); err != nil {
		return fmt.Errorf("%s isn't valid JSON; not touching it", path)
	}
	same := func(ctx, ns any) bool {
		c, _ := ctx.(string)
		n, _ := ns.(string)
		return c == t.Context && orDefault(n, "tiny") == t.Namespace
	}
	if profiles, ok := doc["profiles"].(map[string]any); ok {
		for name, p := range profiles {
			if m, ok := p.(map[string]any); ok && same(m["context"], m["namespace"]) {
				delete(profiles, name)
			}
		}
	}
	if same(doc["context"], doc["namespace"]) {
		delete(doc, "context")
		delete(doc, "namespace")
	}
	out, err := json.MarshalIndent(doc, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, append(out, '\n'), 0o600)
}

// removeKubeContext deletes the context, cluster and user the installer
// added for a VM (all three share its name), backing the file up first.
func removeKubeContext(name string) error {
	home, err := os.UserHomeDir()
	if err != nil {
		return err
	}
	return removeKubeContextIn(filepath.Join(home, ".kube", "config"), name)
}

func removeKubeContextIn(path, name string) error {
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	cfg, err := clientcmd.Load(b)
	if err != nil {
		return fmt.Errorf("parse %s: %w", path, err)
	}
	ctx := cfg.Contexts[name]
	if ctx == nil {
		return nil
	}
	// Only entries named for this garden go: the installer names all
	// three after it, and anything else may be shared with another context.
	if ctx.Cluster == name {
		delete(cfg.Clusters, name)
	}
	if ctx.AuthInfo == name {
		delete(cfg.AuthInfos, name)
	}
	delete(cfg.Contexts, name)
	if cfg.CurrentContext == name {
		cfg.CurrentContext = ""
	}
	if err := os.WriteFile(fmt.Sprintf("%s.bak-%d", path, time.Now().Unix()), b, 0o600); err != nil {
		return err
	}
	return clientcmd.WriteToFile(*cfg, path)
}
