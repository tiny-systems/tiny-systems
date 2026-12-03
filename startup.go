package main

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"

	corev1 "k8s.io/api/core/v1"
	"sigs.k8s.io/controller-runtime/pkg/client"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

// startingPrefix marks OpenTerminal's "not yet" answer: the helper is
// still starting and the window should try again, showing the rest of the
// message as the step it's on.
const startingPrefix = "starting: "

// startStage says, in words, how far a helper's pod has got, and whether
// its agent container runs yet (only then can a terminal attach). node is
// the machine the pod landed on, when known: an image it doesn't hold yet
// is being downloaded, and img names it.
func startStage(p *corev1.Pod, node *corev1.Node) (stage string, ready bool, img string) {
	if p == nil {
		return "setting up", false, ""
	}
	for _, c := range p.Status.Conditions {
		if c.Type == corev1.PodScheduled && c.Status != corev1.ConditionTrue {
			if c.Reason == corev1.PodReasonUnschedulable && c.Message != "" {
				return "waiting for room on the greenhouse: " + c.Message, false, ""
			}
			return "waiting for a machine", false, ""
		}
	}
	if p.Spec.NodeName == "" {
		return "waiting for a machine", false, ""
	}
	held := map[string]bool{}
	if node != nil {
		for _, img := range node.Status.Images {
			for _, n := range img.Names {
				held[n] = true
			}
		}
	}
	images := map[string]string{}
	for _, c := range append(append([]corev1.Container{}, p.Spec.InitContainers...), p.Spec.Containers...) {
		images[c.Name] = c.Image
	}
	// An image some container of this pod already got is on the machine,
	// though its image list says so only a minute or so later: the init
	// container's agent image read as downloading twice.
	for _, cs := range append(append([]corev1.ContainerStatus{}, p.Status.InitContainerStatuses...), p.Status.ContainerStatuses...) {
		if cs.ImageID != "" {
			held[images[cs.Name]] = true
			held[cs.Image] = true
		}
	}
	step := func(cs corev1.ContainerStatus) (string, string, bool) {
		switch {
		case cs.State.Running != nil:
			return "", "", false
		case cs.State.Terminated != nil:
			return "", "", false
		}
		img := cs.Image
		if img == "" {
			img = images[cs.Name]
		}
		if node != nil && img != "" && !held[img] {
			return "downloading " + shortImage(img), img, true
		}
		return "", "", true
	}
	for _, cs := range p.Status.InitContainerStatuses {
		if cs.State.Running != nil {
			return "preparing the workspace", false, ""
		}
		if s, img, waiting := step(cs); waiting {
			if s == "" {
				s = "preparing the workspace"
			}
			return s, false, img
		}
	}
	for _, cs := range p.Status.ContainerStatuses {
		if cs.Name != "agent" {
			continue
		}
		if cs.State.Running != nil {
			return "", true, ""
		}
		if s, img, waiting := step(cs); waiting && s != "" {
			return s, false, img
		}
	}
	return "starting", false, ""
}

// shortImage drops the registry: ghcr.io/tiny-systems/agent:0.18.0 reads
// as agent:0.18.0.
func shortImage(img string) string {
	if i := strings.LastIndex(img, "/"); i >= 0 {
		return img[i+1:]
	}
	return img
}

// podStage looks the pod (and its machine) up and names the step.
func podStage(ctx context.Context, c *fleet.Client, pod string) (string, bool) {
	if pod == "" {
		return "setting up", false
	}
	p := &corev1.Pod{}
	if err := c.Kube.Client.Get(ctx, client.ObjectKey{Namespace: c.Kube.Namespace, Name: pod}, p); err != nil {
		return "starting", false
	}
	var node *corev1.Node
	if p.Spec.NodeName != "" {
		n := &corev1.Node{}
		if c.Kube.Client.Get(ctx, client.ObjectKey{Name: p.Spec.NodeName}, n) == nil {
			node = n
		}
	}
	stage, ready, img := startStage(p, node)
	if !ready {
		if pi := pulling(ctx, c, pod); pi != "" {
			img = pi
		}
		if img != "" {
			stage = downloadStage(ctx, img, node)
		}
		stage = plainStage(stage)
	}
	return stage, ready
}

// sizeMisses remembers images whose size couldn't be read, so a helper
// that polls every two seconds doesn't ask the registry each time.
var (
	sizeMu     sync.Mutex
	sizeMisses = map[string]time.Time{}
)

// downloadStage says what is downloading and how big it is: how much has
// arrived when the greenhouse is a VM on this Mac ("agent:0.19.40: 412 MB
// of 968 MB (42%)"), else its size from the registry ("agent:0.19.40
// (968 MB)"). The window adds how long it has taken.
func downloadStage(ctx context.Context, img string, node *corev1.Node) string {
	say := "downloading " + shortImage(img)
	if node == nil {
		return say
	}
	if vm := pullVM(node.Name); vm != "" {
		if done, total, ok := pullProgress(ctx, vm); ok {
			return pullDetail(say, done, total)
		}
	}
	sizeMu.Lock()
	missed := time.Since(sizeMisses[img]) < 10*time.Minute
	sizeMu.Unlock()
	if missed {
		return say
	}
	sctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	n, err := fleet.ImageSize(sctx, img, orDefault(node.Status.NodeInfo.Architecture, "amd64"))
	if err != nil {
		sizeMu.Lock()
		sizeMisses[img] = time.Now()
		sizeMu.Unlock()
		return say
	}
	return fmt.Sprintf("%s (%s)", say, fleet.HumanSize(n))
}

// pulling is the image the pod's newest event says is being downloaded,
// or "". Images tagged like :main are fetched again on every start even
// when the machine holds an older copy, which the node's image list
// can't tell.
func pulling(ctx context.Context, c *fleet.Client, pod string) string {
	evs := &corev1.EventList{}
	if c.Kube.Client.List(ctx, evs, client.InNamespace(c.Kube.Namespace),
		client.MatchingFields{"involvedObject.name": pod}) != nil {
		return ""
	}
	var last *corev1.Event
	for i := range evs.Items {
		if e := &evs.Items[i]; last == nil || eventAt(e).After(eventAt(last)) {
			last = e
		}
	}
	if last == nil || last.Reason != "Pulling" {
		return ""
	}
	if _, img, ok := strings.Cut(last.Message, `"`); ok {
		return strings.TrimSuffix(img, `"`)
	}
	return "its software"
}

func eventAt(e *corev1.Event) time.Time {
	switch {
	case !e.LastTimestamp.IsZero():
		return e.LastTimestamp.Time
	case !e.EventTime.IsZero():
		return e.EventTime.Time
	}
	return e.CreationTimestamp.Time
}
