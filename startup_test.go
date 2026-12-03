package main

import (
	"strings"
	"testing"

	corev1 "k8s.io/api/core/v1"
)

func TestStartStageNamesEachStep(t *testing.T) {
	const img = "ghcr.io/tiny-systems/agent:0.18.0"
	unscheduled := &corev1.Pod{Status: corev1.PodStatus{Conditions: []corev1.PodCondition{{Type: corev1.PodScheduled, Status: corev1.ConditionFalse}}}}
	pulling := &corev1.Pod{
		Spec: corev1.PodSpec{NodeName: "n1",
			InitContainers: []corev1.Container{{Name: "inject-agent", Image: img}},
			Containers:     []corev1.Container{{Name: "agent", Image: img}}},
		Status: corev1.PodStatus{InitContainerStatuses: []corev1.ContainerStatus{{Name: "inject-agent",
			State: corev1.ContainerState{Waiting: &corev1.ContainerStateWaiting{Reason: "PodInitializing"}}}}},
	}
	running := &corev1.Pod{Spec: corev1.PodSpec{NodeName: "n1"}, Status: corev1.PodStatus{ContainerStatuses: []corev1.ContainerStatus{
		{Name: "agent", State: corev1.ContainerState{Running: &corev1.ContainerStateRunning{}}}}}}
	empty := &corev1.Node{}
	holds := &corev1.Node{Status: corev1.NodeStatus{Images: []corev1.ContainerImage{{Names: []string{img}}}}}

	for _, c := range []struct {
		name  string
		pod   *corev1.Pod
		node  *corev1.Node
		want  string
		ready bool
	}{
		{"no pod", nil, nil, "setting up", false},
		{"unscheduled", unscheduled, nil, "waiting for a machine", false},
		{"pulling", pulling, empty, "downloading agent:0.18.0", false},
		{"image held", pulling, holds, "preparing the workspace", false},
		{"running", running, holds, "", true},
	} {
		got, ready, _ := startStage(c.pod, c.node)
		if ready != c.ready || !strings.HasPrefix(got, c.want) {
			t.Errorf("%s: startStage = %q, %v; want %q…, %v", c.name, got, ready, c.want, c.ready)
		}
	}
}

func TestPlainStageNamesTinysImages(t *testing.T) {
	for in, want := range map[string]string{
		"downloading agent:0.19.27":                     "downloading the assistant (about 1 GB the first time)",
		"downloading agent:0.19.27 (968 MB)":            "downloading the assistant (968 MB)",
		"downloading agent:0.19.27, controller:0.19.27": "downloading the assistant (about 1 GB the first time), its controller",
		"downloading node:22":                           "downloading node:22",
		"waiting for a machine":                         "waiting for a machine",
	} {
		if got := plainStage(in); got != want {
			t.Errorf("plainStage(%q) = %q, want %q", in, got, want)
		}
	}
}

// An image one of the pod's containers already got is on the machine, even
// before the machine's list says so: the agent image read as downloading
// again after the init container had pulled it.
func TestStartStageKnowsWhatThePodAlreadyPulled(t *testing.T) {
	const img = "ghcr.io/tiny-systems/agent:0.19.40"
	p := &corev1.Pod{
		Spec: corev1.PodSpec{NodeName: "n1",
			InitContainers: []corev1.Container{{Name: "inject-agent", Image: img}},
			Containers:     []corev1.Container{{Name: "agent", Image: img}}},
		Status: corev1.PodStatus{
			InitContainerStatuses: []corev1.ContainerStatus{{Name: "inject-agent", Image: img, ImageID: "sha256:x",
				State: corev1.ContainerState{Terminated: &corev1.ContainerStateTerminated{}}}},
			ContainerStatuses: []corev1.ContainerStatus{{Name: "agent", Image: img,
				State: corev1.ContainerState{Waiting: &corev1.ContainerStateWaiting{Reason: "PodInitializing"}}}},
		},
	}
	got, ready, pulling := startStage(p, &corev1.Node{})
	if ready || pulling != "" || strings.HasPrefix(got, "downloading") {
		t.Fatalf("startStage = %q, %v, %q; the image is already here", got, ready, pulling)
	}
	// Before anything pulled it, the image is named.
	p.Status.InitContainerStatuses[0] = corev1.ContainerStatus{Name: "inject-agent",
		State: corev1.ContainerState{Waiting: &corev1.ContainerStateWaiting{Reason: "PodInitializing"}}}
	if got, _, pulling := startStage(p, &corev1.Node{}); pulling != img || got != "downloading agent:0.19.40" {
		t.Fatalf("startStage = %q, %q", got, pulling)
	}
}

func TestPullDetailReplacesTheRegistrySize(t *testing.T) {
	if got := pullDetail("downloading agent:0.19.40 (968 MB)", 412e6, 968e6); got != "downloading agent:0.19.40: 412 MB of 968 MB (42%)" {
		t.Fatalf("pullDetail = %q", got)
	}
}
