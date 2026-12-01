package main

import "testing"

func TestPullProgress(t *testing.T) {
	active := activeLayers("REF\tSIZE\tAGE\t\n" +
		"layer-sha256:bbb\t79.69MB\t3 seconds\t\n" +
		"config-sha256:zzz\t0B\tLess than a second\t\n")
	if len(active) != 1 || active["sha256:bbb"] != 79_690_000 {
		t.Fatalf("active = %v", active)
	}
	present, manifests := contentList("DIGEST\tSIZE\tAGE\tLABELS\n" +
		"sha256:aaa\t30MB\t1 second\t\n" +
		"sha256:man\t3.1kB\t1 second\tcontainerd.io/gc.ref.content.l.0=sha256:aaa,containerd.io/gc.ref.content.l.1=sha256:bbb,containerd.io/gc.ref.content.l.2=sha256:ccc\n")
	if !present["sha256:aaa"] || len(manifests["sha256:man"]) != 3 || !anyActive(manifests["sha256:man"], active) {
		t.Fatalf("present %v manifests %v", present, manifests)
	}
	raw := []byte(`{"layers":[{"digest":"sha256:aaa","size":30000000},{"digest":"sha256:bbb","size":200000000},{"digest":"sha256:ccc","size":770000000}]}`)
	done, total := manifestProgress(raw, present, active)
	if done != 109_690_000 || total != 1_000_000_000 {
		t.Fatalf("done %d total %d", done, total)
	}
	if got := pullDetail("downloading the assistant (about 1 GB the first time)", done, total); got != "downloading the assistant: 110 MB of 1.0 GB (10%)" {
		t.Fatalf("detail = %q", got)
	}
	if pullVM("lima-tiny-garden2") != "tiny-garden2" || pullVM("gke-node-1") != "" {
		t.Fatal("pullVM")
	}
}
