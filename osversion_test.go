package main

import "testing"

// A greenhouse on this Mac runs on Apple's Virtualization framework,
// which Lima needs macOS 13 for; on Monterey the app works with
// greenhouses elsewhere only.
func TestLocalVMSupported(t *testing.T) {
	for v, want := range map[string]bool{
		"12.7.6": false,
		"12.0":   false,
		"11.7":   false,
		"13.0":   true,
		"13.6.1": true,
		"15.1":   true,
		"26.1":   true,
		"":       true, // unknown: don't block
		"junk":   true,
	} {
		if got := localVMSupported(v); got != want {
			t.Errorf("localVMSupported(%q) = %v, want %v", v, got, want)
		}
	}
}
