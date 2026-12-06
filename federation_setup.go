package main

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/url"
	"strings"

	"github.com/tiny-systems/tiny/pkg/fleet"
	"k8s.io/client-go/discovery"
)

// FederationSetup is what the Claude Console asks for when you register a
// garden for federation: its service-account issuer, the subject and
// audience helper tokens carry, and its public signing keys for when
// Anthropic can't fetch them itself. None of it is secret.
type FederationSetup struct {
	Issuer   string `json:"issuer"`
	Subject  string `json:"subject"`
	Audience string `json:"audience"`
	// Keys is the JSON list the Console's inline-keys field takes: the
	// array inside the cluster's JWKS, without the {"keys": …} wrapper.
	Keys string `json:"keys"`
	// Public says whether the issuer looks reachable from the internet.
	// When it isn't, the Console's Kubernetes tile refuses it and Custom
	// OIDC with inline keys is the way in.
	Public bool `json:"public"`
}

const federationAudience = "https://api.anthropic.com"

// FederationSetup reads a garden's issuer and signing keys for the Console.
func (a *App) FederationSetup(t Target) (FederationSetup, error) {
	if isDemo(t) {
		return demoFederationSetup(), nil
	}
	var out FederationSetup
	err := a.withStore(t, func(ctx context.Context, c *fleet.Client) error {
		dc, err := discovery.NewDiscoveryClientForConfig(c.Kube.RESTConfig)
		if err != nil {
			return err
		}
		issuer, keys, err := clusterOIDC(ctx, func(path string) ([]byte, error) {
			return dc.RESTClient().Get().AbsPath(path).DoRaw(ctx)
		})
		if err != nil {
			return err
		}
		out = FederationSetup{
			Issuer: issuer, Keys: keys, Public: issuerLooksPublic(issuer),
			Subject:  "system:serviceaccount:" + c.Kube.Namespace + ":tiny-session",
			Audience: federationAudience,
		}
		return nil
	})
	return out, err
}

// clusterOIDC reads the API server's issuer and its signing keys, the
// keys as an indented JSON list.
func clusterOIDC(ctx context.Context, get func(path string) ([]byte, error)) (issuer, keys string, err error) {
	raw, err := get("/.well-known/openid-configuration")
	if err != nil {
		return "", "", err
	}
	var doc struct {
		Issuer string `json:"issuer"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return "", "", err
	}
	if doc.Issuer == "" {
		return "", "", errors.New("this cluster doesn't publish a service-account issuer")
	}
	if raw, err = get("/openid/v1/jwks"); err != nil {
		return "", "", err
	}
	var set struct {
		Keys []json.RawMessage `json:"keys"`
	}
	if err := json.Unmarshal(raw, &set); err != nil {
		return "", "", err
	}
	if len(set.Keys) == 0 {
		return "", "", errors.New("this cluster publishes no signing keys")
	}
	b, err := json.MarshalIndent(set.Keys, "", "  ")
	if err != nil {
		return "", "", err
	}
	return doc.Issuer, string(b), nil
}

// issuerLooksPublic is false for issuers only a cluster's own network
// resolves: in-cluster service names, .local and .internal names,
// localhost and private addresses. k3s, kind, minikube and kubeadm
// default to https://kubernetes.default.svc.cluster.local.
func issuerLooksPublic(issuer string) bool {
	u, err := url.Parse(issuer)
	if err != nil || u.Scheme != "https" {
		return false
	}
	host := strings.ToLower(u.Hostname())
	if ip := net.ParseIP(host); ip != nil {
		return !(ip.IsPrivate() || ip.IsLoopback() || ip.IsLinkLocalUnicast())
	}
	if !strings.Contains(host, ".") || host == "localhost" {
		return false
	}
	for _, s := range []string{".local", ".internal", ".lan", ".home", ".svc", ".localhost"} {
		if strings.HasSuffix(host, s) {
			return false
		}
	}
	return true
}

func demoFederationSetup() FederationSetup {
	return FederationSetup{
		Issuer: "https://kubernetes.default.svc.cluster.local", Subject: "system:serviceaccount:tiny:tiny-session",
		Audience: federationAudience, Keys: `[
  {
    "use": "sig",
    "kty": "RSA",
    "kid": "demo",
    "alg": "RS256",
    "n": "0oSIyBP3R7ETxHgM",
    "e": "AQAB"
  }
]`,
	}
}
