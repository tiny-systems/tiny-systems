package main

import "testing"

func TestMemQuantity(t *testing.T) {
	for in, want := range map[string]string{"4": "4Gi", " 8 ": "8Gi", "": "", "512Mi": "512Mi", "2G": "2G"} {
		if got := memQuantity(in); got != want {
			t.Errorf("memQuantity(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestDemoFilesMatchTheirTexts(t *testing.T) {
	if got := demoFiles("repo"); len(got) == 0 || !got[0].Dir {
		t.Fatalf("demo project = %+v, want folders first", got)
	}
	if demoChanges("s-basil").Files[0].Path != demoBasilFile {
		t.Fatal("Basil's changes don't list the email its chat says it wrote")
	}
}
