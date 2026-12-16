//go:build darwin

package main

import "syscall"

// macOSVersion is this Mac's version, like "14.6.1", or "" if unknown.
func macOSVersion() string {
	v, err := syscall.Sysctl("kern.osproductversion")
	if err != nil {
		return ""
	}
	return v
}
