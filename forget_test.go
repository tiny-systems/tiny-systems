package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"k8s.io/client-go/tools/clientcmd"
	clientcmdapi "k8s.io/client-go/tools/clientcmd/api"
)

func TestRemoveProfileKeepsOthers(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.json")
	doc := `{"context":"moss","namespace":"agents","theme":"dark","profiles":{
		"moss":{"context":"moss","namespace":"agents"},
		"moss-again":{"context":"moss","namespace":"agents"},
		"moss-other-ns":{"context":"moss","namespace":"tiny"},
		"fern":{"context":"fern","namespace":"agents"}}}`
	if err := os.WriteFile(path, []byte(doc), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := removeProfileIn(path, Target{Name: "moss", Context: "moss", Namespace: "agents"}); err != nil {
		t.Fatal(err)
	}
	var got map[string]any
	b, _ := os.ReadFile(path)
	if err := json.Unmarshal(b, &got); err != nil {
		t.Fatal(err)
	}
	profiles := got["profiles"].(map[string]any)
	if _, ok := profiles["moss"]; ok {
		t.Error("moss still there")
	}
	if _, ok := profiles["moss-again"]; ok {
		t.Error("second profile for the same garden still there")
	}
	if _, ok := profiles["moss-other-ns"]; !ok {
		t.Error("another namespace on the same cluster was removed")
	}
	if _, ok := profiles["fern"]; !ok {
		t.Error("another garden was removed")
	}
	if _, ok := got["context"]; ok {
		t.Error("the pin still names the removed garden")
	}
	if got["theme"] != "dark" {
		t.Error("unrelated settings lost")
	}
}

func TestRemoveKubeContextOnlyItsOwnEntries(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config")
	cfg := clientcmdapi.NewConfig()
	cfg.Clusters["moss"] = &clientcmdapi.Cluster{Server: "https://127.0.0.1:6443"}
	cfg.AuthInfos["moss"] = &clientcmdapi.AuthInfo{Token: "x"}
	cfg.Contexts["moss"] = &clientcmdapi.Context{Cluster: "moss", AuthInfo: "moss"}
	cfg.Clusters["shared"] = &clientcmdapi.Cluster{Server: "https://10.0.0.1"}
	cfg.AuthInfos["shared"] = &clientcmdapi.AuthInfo{Token: "y"}
	cfg.Contexts["fern"] = &clientcmdapi.Context{Cluster: "shared", AuthInfo: "shared"}
	cfg.CurrentContext = "moss"
	if err := clientcmd.WriteToFile(*cfg, path); err != nil {
		t.Fatal(err)
	}
	if err := removeKubeContextIn(path, "moss"); err != nil {
		t.Fatal(err)
	}
	got, err := clientcmd.LoadFromFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if got.Contexts["moss"] != nil || got.Clusters["moss"] != nil || got.AuthInfos["moss"] != nil {
		t.Error("moss entries remain")
	}
	if got.Contexts["fern"] == nil || got.Clusters["shared"] == nil || got.AuthInfos["shared"] == nil {
		t.Error("another context's entries were removed")
	}
	if got.CurrentContext != "" {
		t.Errorf("current context = %q", got.CurrentContext)
	}
	if m, _ := filepath.Glob(path + ".bak-*"); len(m) != 1 {
		t.Errorf("backups: %v", m)
	}
	// A context that isn't there is not an error.
	if err := removeKubeContextIn(path, "nope"); err != nil {
		t.Fatal(err)
	}
}
