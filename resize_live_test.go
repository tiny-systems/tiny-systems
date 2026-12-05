//go:build live

package main

import (
	"context"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"
)

// TestResizeRestartLive changes a throwaway helper's size and restarts
// it, checking each lands on a new pod and the workspace survives. Use a
// helper made for it; both restart the helper.
//
//	LIVE_CONTEXT=garden2 LIVE_NAMESPACE=tiny LIVE_SESSION=resize-check go test -tags live -run TestResizeRestartLive -v -timeout 15m .
func TestResizeRestartLive(t *testing.T) {
	ctxName, ns, session := os.Getenv("LIVE_CONTEXT"), os.Getenv("LIVE_NAMESPACE"), os.Getenv("LIVE_SESSION")
	if ctxName == "" || session == "" {
		t.Skip("LIVE_CONTEXT or LIVE_SESSION not set")
	}
	a := NewApp()
	a.ctx = context.Background()
	tg := Target{Name: "live", Context: ctxName, Namespace: ns}
	kc := func(args ...string) string {
		out, _ := exec.Command("kubectl", append([]string{"--context", ctxName, "-n", ns}, args...)...).CombinedOutput()
		return strings.TrimSpace(string(out))
	}
	pod := func() string {
		return kc("get", "pods", "-l", "tinysystems.io/session="+session, "--field-selector=status.phase=Running",
			"-o", "jsonpath={range .items[?(@.metadata.deletionTimestamp)]}{end}{.items[*].metadata.name}")
	}
	waitNew := func(old string) string {
		deadline := time.Now().Add(6 * time.Minute)
		for time.Now().Before(deadline) {
			p := pod()
			if p != "" && p != old && !strings.Contains(p, " ") {
				if kc("exec", p, "-c", "agent", "--", "cat", "/workspace/check.txt") != "" {
					return p
				}
			}
			time.Sleep(5 * time.Second)
		}
		t.Fatalf("no new running pod after %s (now %q)", old, pod())
		return ""
	}
	before := pod()
	t.Logf("pod before: %s", before)

	if err := a.Resize(tg, session, "1", "3"); err != nil {
		t.Fatal(err)
	}
	p1 := waitNew(before)
	res := kc("get", "pod", p1, "-o", `jsonpath={.spec.containers[?(@.name=="agent")].resources}`)
	t.Logf("after resize: %s %s", p1, res)
	if !strings.Contains(res, `"cpu":"1"`) || !strings.Contains(res, `"memory":"3Gi"`) {
		t.Errorf("resources not applied: %s", res)
	}

	if err := a.Restart(tg, session); err != nil {
		t.Fatal(err)
	}
	p2 := waitNew(p1)
	t.Logf("after restart: %s, check.txt = %q", p2, kc("exec", p2, "-c", "agent", "--", "cat", "/workspace/check.txt"))
	res2 := kc("get", "pod", p2, "-o", `jsonpath={.spec.containers[?(@.name=="agent")].resources}`)
	if !strings.Contains(res2, `"memory":"3Gi"`) {
		t.Errorf("restart lost the new size: %s", res2)
	}
}
