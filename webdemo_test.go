package main

import (
	"encoding/json"
	"os"
	"strings"
	"testing"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

// webDemo is what the web build of the app (the one on tinysystems.io)
// serves instead of a backend: the same demo garden TINY_DEMO=1 shows, so
// the page and the app never drift apart.
type webDemo struct {
	Targets       []Target                  `json:"targets"`
	Fleet         Fleet                     `json:"fleet"`
	Gardens       []Garden                  `json:"gardens"`
	Health        fleet.Health              `json:"health"`
	Playbooks     []fleet.PlaybookInfo      `json:"playbooks"`
	Channels      []fleet.ChannelView       `json:"channels"`
	Runs          []fleet.RunView           `json:"runs"`
	Requests      []fleet.RequestView       `json:"requests"`
	Conversations map[string][]Message      `json:"conversations"`
	Shown         map[string]ShownFile      `json:"shown"`
	Changes       map[string]Changes        `json:"changes"`
	Patches       map[string]string         `json:"patches"`
	GardenSet     GardenSettings            `json:"gardenSettings"`
	Transcripts   map[string]TranscriptView `json:"transcripts"`
	Monitor       fleet.Monitor             `json:"monitor"`
	Plans         []PlanReading             `json:"plans"`
	// Files is the demo workspace by folder, FileTexts its files' text.
	Files     map[string][]fleet.FileEntry `json:"files"`
	FileTexts map[string]string            `json:"fileTexts"`
	// Images are the workspace's pictures, ready to show; Sizes each
	// folder's FolderSizes.
	Images map[string]ShownFile        `json:"images"`
	Sizes  map[string]fleet.FolderSize `json:"sizes"`
}

func buildWebDemo() webDemo {
	a := &App{}
	f := demoFleet()
	d := webDemo{
		Targets:       []Target{demoTarget()},
		Fleet:         f,
		Gardens:       []Garden{{Target: demoTarget(), Where: "This Mac", Local: true, VMStatus: "Running"}},
		Conversations: map[string][]Message{},
		Shown:         map[string]ShownFile{},
		Changes:       map[string]Changes{},
		Patches:       map[string]string{},
		Transcripts:   map[string]TranscriptView{},
		Monitor:       demoMonitor(),
		Plans:         demoPlans(),
		Files:         map[string][]fleet.FileEntry{},
		FileTexts:     map[string]string{},
		Images:        map[string]ShownFile{},
		Sizes:         map[string]fleet.FolderSize{},
	}
	for _, dir := range []string{"repo", "repo/emails", "repo/src", "uploads", "outbox"} {
		d.Files[dir] = demoFiles(dir)
		d.Sizes[dir] = demoFolderSizes(dir)
		for _, e := range d.Files[dir] {
			if strings.HasSuffix(e.Name, ".png") {
				d.Images[dir+"/"+e.Name], _ = a.OpenFile(demoTarget(), "s-basil", dir+"/"+e.Name)
			} else if !e.Dir {
				d.FileTexts[dir+"/"+e.Name] = demoFileText(dir + "/" + e.Name)
			}
		}
	}
	for k, v := range demoPatches {
		d.Patches[k] = v
	}
	d.Patches[demoBasilFile] = demoPatch("s-basil", demoBasilFile).Text
	d.Shown[demoChart], _ = demoShown(demoChart)
	d.Shown[demoBasilShown], _ = demoShown(demoBasilShown)
	d.Health, _ = a.Health(demoTarget())
	d.Playbooks = demoPlaybooks()
	d.Channels = a.demoChannelViews()
	d.Runs = demoSeeded()
	d.Requests = demoRequests()
	d.GardenSet, _ = a.GardenSettings(demoTarget())
	for _, r := range f.Rows {
		d.Conversations[r.Name] = demoConversation(r.Name)
		d.Changes[r.Name] = demoChanges(r.Name)
		if v := demoTranscript(r.Name, 0); !v.None {
			d.Transcripts[r.Name] = v
		}
	}
	return d
}

// TestWebDemoData writes the demo data for the web build when asked:
//
//	WEB_DEMO_OUT=frontend/web/demo.json go test -run TestWebDemoData .
func TestWebDemoData(t *testing.T) {
	d := buildWebDemo()
	if len(d.Fleet.Rows) == 0 || len(d.Conversations["s-fern"]) == 0 {
		t.Fatal("demo garden is empty")
	}
	out := os.Getenv("WEB_DEMO_OUT")
	if out == "" {
		return
	}
	b, err := json.MarshalIndent(d, "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(out, append(b, '\n'), 0o644); err != nil {
		t.Fatal(err)
	}
}
