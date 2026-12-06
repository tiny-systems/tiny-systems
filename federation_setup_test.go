package main

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
)

func TestClusterOIDC(t *testing.T) {
	get := func(path string) ([]byte, error) {
		switch path {
		case "/.well-known/openid-configuration":
			return []byte(`{"issuer":"https://kubernetes.default.svc.cluster.local","jwks_uri":"x"}`), nil
		case "/openid/v1/jwks":
			return []byte(`{"keys":[{"kty":"RSA","kid":"a","n":"n1","e":"AQAB"},{"kty":"RSA","kid":"b","n":"n2","e":"AQAB"}]}`), nil
		}
		return nil, errors.New("unexpected " + path)
	}
	issuer, keys, err := clusterOIDC(context.Background(), get)
	if err != nil || issuer != "https://kubernetes.default.svc.cluster.local" {
		t.Fatalf("issuer %q err %v", issuer, err)
	}
	var list []map[string]string
	if err := json.Unmarshal([]byte(keys), &list); err != nil || len(list) != 2 || list[1]["kid"] != "b" {
		t.Fatalf("keys must be the bare list the Console takes, got %s (%v)", keys, err)
	}

	empty := func(path string) ([]byte, error) {
		if path == "/openid/v1/jwks" {
			return []byte(`{"keys":[]}`), nil
		}
		return get(path)
	}
	if _, _, err := clusterOIDC(context.Background(), empty); err == nil {
		t.Fatal("no keys must be an error, not an empty list to paste")
	}
}

func TestIssuerLooksPublic(t *testing.T) {
	for issuer, want := range map[string]bool{
		"https://kubernetes.default.svc.cluster.local": false,
		"https://kubernetes.default.svc":               false,
		"https://10.0.0.1:6443":                        false,
		"https://localhost:6443":                       false,
		"https://k3s.internal":                         false,
		"http://oidc.example.com":                      false,
		"https://container.googleapis.com/v1/projects/p/locations/l/clusters/c": true,
		"https://oidc.eks.us-east-1.amazonaws.com/id/ABC":                       true,
		"https://203.0.113.7": true,
	} {
		if got := issuerLooksPublic(issuer); got != want {
			t.Errorf("%s: got %v, want %v", issuer, got, want)
		}
	}
}
