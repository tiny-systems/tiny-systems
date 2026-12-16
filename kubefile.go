package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"
	"k8s.io/client-go/tools/clientcmd"
	clientcmdapi "k8s.io/client-go/tools/clientcmd/api"
)

/*
A greenhouse from a file someone sent you: a kubeconfig picked in Finder.
The app keeps its own copy (0600, in its own folder), so nobody has to
put files in ~/.kube or open Terminal; the copies join the kubeconfig the
app and tiny read. A context whose name is already in use gets a suffix
in the copy, or the merge would silently use the first one's credentials.
Removing the last greenhouse that uses a copy deletes it.
*/

func kubeStoreDir() string { return filepath.Join(appDir(), "kubeconfigs") }

// KubeFileContext is one greenhouse a file can add.
type KubeFileContext struct {
	Context   string `json:"context"`
	Server    string `json:"server"`
	User      string `json:"user"`
	Namespace string `json:"namespace"`
	// Known is set when this Mac already has a context by this name; the
	// copy gets a new one.
	Known bool `json:"known"`
	// Refused says why this greenhouse can't be added from a sent file.
	Refused string `json:"refused,omitempty"`
}

// unsafeInSentFile says why a context from someone else's file mustn't be
// used: a sent file is untrusted, so it may carry its server address, CA
// and credentials inline, and nothing that runs a program on this Mac
// (exec, auth providers), reads another local file, or reroutes traffic.
func unsafeInSentFile(cl *clientcmdapi.Cluster, au *clientcmdapi.AuthInfo) string {
	switch {
	case cl == nil || au == nil:
		return "its server or credentials are missing from the file"
	case au.Exec != nil || au.AuthProvider != nil:
		return "it signs in by running a program on this Mac, which a sent file may not do"
	case au.TokenFile != "" || au.ClientCertificate != "" || au.ClientKey != "" || cl.CertificateAuthority != "":
		return "it points at other files on this Mac; a sent file must carry its certificates inside"
	case cl.ProxyURL != "":
		return "it sends traffic through a proxy, which a sent file may not set"
	case cl.InsecureSkipTLSVerify:
		return "it turns off the server's certificate check"
	case len(au.ClientCertificateData) == 0 && au.Token == "":
		return "it carries no certificate or token to sign in with"
	}
	return ""
}

// KubeFile is what a picked file holds.
type KubeFile struct {
	Path     string            `json:"path"`
	Contexts []KubeFileContext `json:"contexts"`
}

func readKubeFile(path string, known map[string]bool) (KubeFile, error) {
	c, err := clientcmd.LoadFromFile(path)
	if err != nil || len(c.Contexts) == 0 {
		return KubeFile{}, errors.New("this file doesn't describe a greenhouse: pick the file you were sent (it usually ends in .kubeconfig or is named config)")
	}
	out := KubeFile{Path: path}
	for name, ctx := range c.Contexts {
		k := KubeFileContext{Context: name, User: ctx.AuthInfo, Namespace: orDefault(ctx.Namespace, "tiny"), Known: known[name]}
		cl := c.Clusters[ctx.Cluster]
		if cl != nil {
			k.Server = cl.Server
		}
		k.Refused = unsafeInSentFile(cl, c.AuthInfos[ctx.AuthInfo])
		out.Contexts = append(out.Contexts, k)
	}
	sort.Slice(out.Contexts, func(i, j int) bool { return out.Contexts[i].Context < out.Contexts[j].Context })
	return out, nil
}

type storedKube struct {
	Path    string
	Renamed map[string]string // context in the file → context in the copy
}

// storeKubeFile copies the picked contexts (with their clusters and users)
// into store, renaming any context, cluster or user whose name is taken.
func storeKubeFile(src, store string, contexts []string, taken map[string]bool) (storedKube, error) {
	c, err := clientcmd.LoadFromFile(src)
	if err != nil {
		return storedKube{}, err
	}
	if taken == nil {
		taken = map[string]bool{}
	}
	free := func(name string) string {
		if !taken[name] {
			taken[name] = true
			return name
		}
		for i := 2; ; i++ {
			n := fmt.Sprintf("%s-%d", name, i)
			if !taken[n] {
				taken[n] = true
				return n
			}
		}
	}
	out := *c.DeepCopy()
	out.Contexts, out.Clusters, out.AuthInfos = map[string]*clientcmdapi.Context{}, map[string]*clientcmdapi.Cluster{}, map[string]*clientcmdapi.AuthInfo{}
	res := storedKube{Renamed: map[string]string{}}
	for _, name := range contexts {
		ctx := c.Contexts[name]
		if ctx == nil {
			return storedKube{}, fmt.Errorf("the file has no greenhouse named %q", name)
		}
		cl, au := c.Clusters[ctx.Cluster], c.AuthInfos[ctx.AuthInfo]
		if why := unsafeInSentFile(cl, au); why != "" {
			return storedKube{}, fmt.Errorf("%q can't be added: %s", name, why)
		}
		nc := ctx.DeepCopy()
		newName := free(name)
		// A renamed greenhouse gets its own cluster entry too, so the merged
		// kubeconfig can't pair it with another file's server.
		if newName != name {
			taken[ctx.Cluster] = true
		}
		nc.Cluster, nc.AuthInfo = free(ctx.Cluster), free(ctx.AuthInfo)
		out.Contexts[newName], out.Clusters[nc.Cluster], out.AuthInfos[nc.AuthInfo] = nc, cl.DeepCopy(), au.DeepCopy()
		res.Renamed[name] = newName
	}
	out.CurrentContext = ""
	if err := os.MkdirAll(store, 0o700); err != nil {
		return storedKube{}, err
	}
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	res.Path = filepath.Join(store, strings.TrimSuffix(filepath.Base(src), filepath.Ext(src))+"-"+hex.EncodeToString(b)+".yaml")
	if err := clientcmd.WriteToFile(out, res.Path); err != nil {
		return storedKube{}, err
	}
	return res, os.Chmod(res.Path, 0o600)
}

// storedKubeFiles are the copies the app keeps, oldest first.
func storedKubeFiles(store string) []string {
	m, _ := filepath.Glob(filepath.Join(store, "*.yaml"))
	sort.Strings(m)
	return m
}

// kubeconfigEnv is KUBECONFIG with the stored copies added: env's files
// (or ~/.kube/config when env is empty and it exists), then the copies.
func kubeconfigEnv(env, home, store string) string {
	var paths []string
	if env != "" {
		paths = filepath.SplitList(env)
	} else if def := filepath.Join(home, ".kube", "config"); fileExists(def) {
		paths = []string{def}
	}
	for _, p := range storedKubeFiles(store) {
		if !contains(paths, p) {
			paths = append(paths, p)
		}
	}
	return strings.Join(paths, string(os.PathListSeparator))
}

func fileExists(p string) bool { _, err := os.Stat(p); return err == nil }

func contains(ss []string, s string) bool {
	for _, x := range ss {
		if x == s {
			return true
		}
	}
	return false
}

// useStoredKubeconfigs points this process's KUBECONFIG at the copies too.
func useStoredKubeconfigs() {
	home, _ := os.UserHomeDir()
	base := os.Getenv("KUBECONFIG")
	// Drop copies already in it, so a removed one goes.
	var keep []string
	for _, p := range filepath.SplitList(base) {
		if filepath.Dir(p) != kubeStoreDir() {
			keep = append(keep, p)
		}
	}
	if v := kubeconfigEnv(strings.Join(keep, string(os.PathListSeparator)), home, kubeStoreDir()); v != "" {
		_ = os.Setenv("KUBECONFIG", v)
	}
}

// forgetStoredContext deletes the stored copy holding context once no
// greenhouse uses any of its contexts any more.
func forgetStoredContext(store, context string, inUse func(string) bool) error {
	for _, p := range storedKubeFiles(store) {
		c, err := clientcmd.LoadFromFile(p)
		if err != nil || c.Contexts[context] == nil {
			continue
		}
		for name := range c.Contexts {
			if name != context && inUse(name) {
				return nil
			}
		}
		return os.Remove(p)
	}
	return nil
}

// PickKubeconfig asks for the file someone sent you.
func (a *App) PickKubeconfig() (string, error) {
	return runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{Title: "Choose the file you were sent", ShowHiddenFiles: true})
}

// ReadKubeconfig lists the greenhouses a picked file can add.
func (a *App) ReadKubeconfig(path string) (KubeFile, error) {
	known := map[string]bool{}
	for _, n := range a.Contexts() {
		known[n] = true
	}
	return readKubeFile(path, known)
}

// KubePick is one greenhouse to add from a file, with the name to show.
type KubePick struct {
	Context string `json:"context"`
	Name    string `json:"name"`
}

// AddKubeconfig copies the picked greenhouses into the app and adds them.
func (a *App) AddKubeconfig(path string, picks []KubePick) ([]Target, error) {
	if len(picks) == 0 {
		return nil, errors.New("pick at least one greenhouse to add")
	}
	f, err := readKubeFile(path, nil)
	if err != nil {
		return nil, err
	}
	ns := map[string]string{}
	for _, c := range f.Contexts {
		ns[c.Context] = c.Namespace
	}
	taken := map[string]bool{}
	if raw, err := clientcmd.NewDefaultClientConfigLoadingRules().Load(); err == nil {
		for n := range raw.Contexts {
			taken[n] = true
		}
		for n := range raw.Clusters {
			taken[n] = true
		}
		for n := range raw.AuthInfos {
			taken[n] = true
		}
	}
	names := make([]string, len(picks))
	for i, p := range picks {
		names[i] = p.Context
	}
	st, err := storeKubeFile(path, kubeStoreDir(), names, taken)
	if err != nil {
		return nil, err
	}
	useStoredKubeconfigs()
	used := map[string]bool{}
	for _, t := range a.Targets() {
		used[t.Name] = true
	}
	var out []Target
	for _, p := range picks {
		name := orDefault(strings.TrimSpace(p.Name), p.Context)
		for base, i := name, 2; used[name]; i++ {
			name = fmt.Sprintf("%s %d", base, i)
		}
		used[name] = true
		t := Target{Name: name, Context: st.Renamed[p.Context], Namespace: ns[p.Context]}
		if err := saveProfile(t); err != nil {
			return out, err
		}
		out = append(out, t)
	}
	return out, nil
}

// SignedInAs is who a greenhouse's credentials log in as.
func (a *App) SignedInAs(t Target) (string, error) {
	if isDemo(t) {
		return "you", nil
	}
	s, err := a.store(t)
	if err != nil {
		return "", err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	id, err := s.Me(ctx)
	return id.Username, err
}
