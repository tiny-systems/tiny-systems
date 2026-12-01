package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os/exec"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// Kubernetes says an image is downloading but not how far it has got. On
// a garden in a VM on this Mac, the VM's containerd does know: each layer
// being fetched is an active ingest with its bytes so far, and the
// image's manifest, fetched first, names every layer with its size.

// pullVM is the Lima VM a node runs in, or "" for a machine elsewhere.
func pullVM(node string) string {
	if vm, ok := strings.CutPrefix(node, "lima-"); ok && strings.HasPrefix(vm, vmPrefix) {
		return vm
	}
	return ""
}

// pullProgress reads how much of the images being downloaded in a VM has
// arrived. ok is false when nothing is downloading or it can't tell.
func pullProgress(ctx context.Context, vm string) (done, total int64, ok bool) {
	bin, err := limactl()
	if err != nil {
		return 0, 0, false
	}
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, bin, "shell", vm, "sudo", "sh", "-c",
		"k3s ctr -n k8s.io content active; echo ===; k3s ctr -n k8s.io content ls").Output()
	if err != nil {
		return 0, 0, false
	}
	activeOut, lsOut, _ := strings.Cut(string(out), "===\n")
	active := activeLayers(activeOut)
	if len(active) == 0 {
		return 0, 0, false
	}
	present, manifests := contentList(lsOut)
	for digest, layers := range manifests {
		if !anyActive(layers, active) {
			continue
		}
		raw, err := exec.CommandContext(ctx, bin, "shell", vm, "sudo", "k3s", "ctr", "-n", "k8s.io", "content", "get", digest).Output()
		if err != nil {
			continue
		}
		d, t := manifestProgress(raw, present, active)
		done, total = done+d, total+t
	}
	return done, total, total > 0
}

// activeLayers reads `ctr content active`: layer digest -> bytes so far.
func activeLayers(out string) map[string]int64 {
	m := map[string]int64{}
	for line := range strings.SplitSeq(out, "\n") {
		f := strings.Split(line, "\t")
		if len(f) < 2 {
			continue
		}
		if digest, ok := strings.CutPrefix(f[0], "layer-"); ok {
			m[digest] = humanBytes(f[1])
		}
	}
	return m
}

var layerLabel = regexp.MustCompile(`containerd\.io/gc\.ref\.content\.l\.\d+=(sha256:[0-9a-f]+)`)

// contentList reads `ctr content ls`: the blobs already stored, and each
// manifest's layers (from its garbage-collection labels).
func contentList(out string) (present map[string]bool, manifests map[string][]string) {
	present, manifests = map[string]bool{}, map[string][]string{}
	for line := range strings.SplitSeq(out, "\n") {
		f := strings.Split(line, "\t")
		if len(f) < 1 || !strings.HasPrefix(f[0], "sha256:") {
			continue
		}
		present[f[0]] = true
		for _, m := range layerLabel.FindAllStringSubmatch(line, -1) {
			manifests[f[0]] = append(manifests[f[0]], m[1])
		}
	}
	return present, manifests
}

func anyActive(layers []string, active map[string]int64) bool {
	for _, l := range layers {
		if _, ok := active[l]; ok {
			return true
		}
	}
	return false
}

// manifestProgress sums an image manifest's layers: stored ones count in
// full, ones on their way by what has arrived.
func manifestProgress(raw []byte, present map[string]bool, active map[string]int64) (done, total int64) {
	var m struct {
		Layers []struct {
			Digest string `json:"digest"`
			Size   int64  `json:"size"`
		} `json:"layers"`
	}
	if json.Unmarshal(raw, &m) != nil {
		return 0, 0
	}
	for _, l := range m.Layers {
		total += l.Size
		if n, ok := active[l.Digest]; ok {
			done += min(n, l.Size)
		} else if present[l.Digest] {
			done += l.Size
		}
	}
	return done, total
}

// humanBytes reads ctr's sizes ("16.78MB", "0B"), decimal units.
func humanBytes(s string) int64 {
	s = strings.TrimSpace(s)
	for _, u := range []struct {
		suffix string
		mult   float64
	}{{"kB", 1e3}, {"MB", 1e6}, {"GB", 1e9}, {"TB", 1e12}, {"B", 1}} {
		if n, ok := strings.CutSuffix(s, u.suffix); ok {
			f, err := strconv.ParseFloat(n, 64)
			if err != nil {
				return 0
			}
			return int64(f * u.mult)
		}
	}
	return 0
}

// sizeSays words a byte count the way the download line does: "412 MB".
func sizeSays(n int64) string {
	if n >= 1e9 {
		return fmt.Sprintf("%.1f GB", float64(n)/1e9)
	}
	return fmt.Sprintf("%d MB", (n+5e5)/1e6)
}
