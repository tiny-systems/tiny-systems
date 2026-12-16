package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"k8s.io/client-go/tools/clientcmd"
	clientcmdapi "k8s.io/client-go/tools/clientcmd/api"
)

// sentFile writes a kubeconfig like the one Yuliya was sent: one context
// "oci" with its own cluster and user.
func sentFile(t *testing.T, dir, ctx string) string {
	t.Helper()
	c := clientcmdapi.NewConfig()
	c.Clusters[ctx] = &clientcmdapi.Cluster{Server: "https://100.111.238.30:6443", CertificateAuthorityData: []byte("ca")}
	c.AuthInfos["yuliya-"+ctx] = &clientcmdapi.AuthInfo{ClientCertificateData: []byte("crt"), ClientKeyData: []byte("key")}
	c.Contexts[ctx] = &clientcmdapi.Context{Cluster: ctx, AuthInfo: "yuliya-" + ctx, Namespace: "tiny"}
	c.CurrentContext = ctx
	p := filepath.Join(dir, "sent.kubeconfig")
	if err := clientcmd.WriteToFile(*c, p); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestReadKubeFileListsContexts(t *testing.T) {
	p := sentFile(t, t.TempDir(), "oci")
	f, err := readKubeFile(p, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(f.Contexts) != 1 || f.Contexts[0].Context != "oci" || f.Contexts[0].Server != "https://100.111.238.30:6443" || f.Contexts[0].Namespace != "tiny" {
		t.Fatalf("got %+v", f)
	}
}

func TestReadKubeFileRefusesNonKubeconfig(t *testing.T) {
	p := filepath.Join(t.TempDir(), "notes.txt")
	_ = os.WriteFile(p, []byte("hello"), 0o600)
	if _, err := readKubeFile(p, nil); err == nil || !strings.Contains(err.Error(), "greenhouse") {
		t.Fatalf("err = %v", err)
	}
}

// The app keeps its own copy, so nothing in ~/.kube is needed. A name
// already in use (a second "oci") gets a suffix in the copy, or the
// merged kubeconfig would silently use the first one's credentials.
func TestStoreKubeFileCopiesAndRenamesClashes(t *testing.T) {
	src := sentFile(t, t.TempDir(), "oci")
	store := t.TempDir()
	got, err := storeKubeFile(src, store, []string{"oci"}, map[string]bool{"oci": true})
	if err != nil {
		t.Fatal(err)
	}
	if got.Renamed["oci"] != "oci-2" {
		t.Fatalf("renamed = %v", got.Renamed)
	}
	c, err := clientcmd.LoadFromFile(got.Path)
	if err != nil {
		t.Fatal(err)
	}
	ctx := c.Contexts["oci-2"]
	if ctx == nil || c.Clusters[ctx.Cluster] == nil || c.AuthInfos[ctx.AuthInfo] == nil || ctx.Cluster == "oci" {
		t.Fatalf("copy = %+v", c.Contexts)
	}
	if st, _ := os.Stat(got.Path); st.Mode().Perm() != 0o600 {
		t.Fatalf("mode %v", st.Mode())
	}
	if filepath.Dir(got.Path) != store {
		t.Fatalf("stored at %s", got.Path)
	}
}

// Stored files join the kubeconfig the app (and tiny inside it) reads,
// beside ~/.kube/config.
func TestKubeconfigEnvAddsStoredFiles(t *testing.T) {
	home, store := t.TempDir(), t.TempDir()
	def := filepath.Join(home, ".kube", "config")
	_ = os.MkdirAll(filepath.Dir(def), 0o700)
	_ = os.WriteFile(def, []byte("apiVersion: v1\nkind: Config\n"), 0o600)
	a := filepath.Join(store, "a.yaml")
	_ = os.WriteFile(a, []byte("apiVersion: v1\nkind: Config\n"), 0o600)
	got := kubeconfigEnv("", home, store)
	if want := def + string(os.PathListSeparator) + a; got != want {
		t.Fatalf("got %q want %q", got, want)
	}
	// No ~/.kube/config (Yuliya's Mac): only the stored file.
	if got := kubeconfigEnv("", t.TempDir(), store); got != a {
		t.Fatalf("got %q", got)
	}
}

// Removing the last greenhouse that uses a stored file deletes the file.
func TestForgetStoredContextDeletesUnusedFile(t *testing.T) {
	src := sentFile(t, t.TempDir(), "oci")
	store := t.TempDir()
	got, err := storeKubeFile(src, store, []string{"oci"}, nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := forgetStoredContext(store, "oci", func(string) bool { return false }); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(got.Path); !os.IsNotExist(err) {
		t.Fatalf("file still there: %v", err)
	}
}

// A sent file is untrusted: anything that runs a program, reads another
// local file or goes through a proxy is refused, before anything is
// stored or used.
func TestSentFileMayNotRunProgramsOrReadFiles(t *testing.T) {
	cases := map[string]func(*clientcmdapi.Cluster, *clientcmdapi.AuthInfo){
		"exec": func(_ *clientcmdapi.Cluster, a *clientcmdapi.AuthInfo) {
			a.Exec = &clientcmdapi.ExecConfig{Command: "/bin/sh"}
		},
		"auth-provider": func(_ *clientcmdapi.Cluster, a *clientcmdapi.AuthInfo) {
			a.AuthProvider = &clientcmdapi.AuthProviderConfig{Name: "gcp"}
		},
		"token file": func(_ *clientcmdapi.Cluster, a *clientcmdapi.AuthInfo) { a.TokenFile = "/etc/passwd" },
		"cert file":  func(_ *clientcmdapi.Cluster, a *clientcmdapi.AuthInfo) { a.ClientCertificate = "/tmp/x.crt" },
		"key file":   func(_ *clientcmdapi.Cluster, a *clientcmdapi.AuthInfo) { a.ClientKey = "/tmp/x.key" },
		"ca file":    func(c *clientcmdapi.Cluster, _ *clientcmdapi.AuthInfo) { c.CertificateAuthority = "/tmp/ca" },
		"proxy":      func(c *clientcmdapi.Cluster, _ *clientcmdapi.AuthInfo) { c.ProxyURL = "http://evil:8080" },
		"insecure":   func(c *clientcmdapi.Cluster, _ *clientcmdapi.AuthInfo) { c.InsecureSkipTLSVerify = true },
	}
	for name, spoil := range cases {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			p := sentFile(t, dir, "oci")
			c, _ := clientcmd.LoadFromFile(p)
			spoil(c.Clusters["oci"], c.AuthInfos["yuliya-oci"])
			_ = clientcmd.WriteToFile(*c, p)
			f, err := readKubeFile(p, nil)
			if err != nil {
				t.Fatal(err)
			}
			if f.Contexts[0].Refused == "" {
				t.Fatalf("not refused: %+v", f.Contexts[0])
			}
			store := t.TempDir()
			if _, err := storeKubeFile(p, store, []string{"oci"}, nil); err == nil {
				t.Fatal("stored a refused context")
			}
			if left := storedKubeFiles(store); len(left) != 0 {
				t.Fatalf("left %v", left)
			}
		})
	}
}
