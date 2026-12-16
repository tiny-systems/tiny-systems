package main

import (
	"crypto/ecdsa"
	"crypto/ed25519"
	"crypto/elliptic"
	"crypto/rand"
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/knownhosts"
)

func knownHostsWith(t *testing.T, host string, keys ...ssh.PublicKey) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "known_hosts")
	var data []byte
	for _, k := range keys {
		data = append(data, knownhosts.Line([]string{knownhosts.Normalize(host)}, k)+"\n"...)
	}
	if err := os.WriteFile(path, data, 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func edKey(t *testing.T) ssh.PublicKey {
	pub, _, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	k, err := ssh.NewPublicKey(pub)
	if err != nil {
		t.Fatal(err)
	}
	return k
}

func ecKey(t *testing.T) ssh.PublicKey {
	p, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	k, err := ssh.NewPublicKey(&p.PublicKey)
	if err != nil {
		t.Fatal(err)
	}
	return k
}

// A host saved by OpenSSH with only its ed25519 key: the installer must
// ask for that key type, or Go negotiates ECDSA and calls it a changed key.
func TestKnownHostAlgorithmsEd25519(t *testing.T) {
	path := knownHostsWith(t, "100.111.238.30:22", edKey(t))
	got := knownHostAlgorithms(path, "100.111.238.30:22")
	if !reflect.DeepEqual(got, []string{ssh.KeyAlgoED25519}) {
		t.Fatalf("got %v", got)
	}
}

// Several saved types are all offered, in file order.
func TestKnownHostAlgorithmsSeveral(t *testing.T) {
	path := knownHostsWith(t, "box:22", ecKey(t), edKey(t))
	got := knownHostAlgorithms(path, "box:22")
	if !reflect.DeepEqual(got, []string{ssh.KeyAlgoECDSA256, ssh.KeyAlgoED25519}) {
		t.Fatalf("got %v", got)
	}
}

// A host never seen: no preference, the default negotiation stands.
func TestKnownHostAlgorithmsUnknown(t *testing.T) {
	path := knownHostsWith(t, "other:22", edKey(t))
	if got := knownHostAlgorithms(path, "box:22"); got != nil {
		t.Fatalf("got %v", got)
	}
}
