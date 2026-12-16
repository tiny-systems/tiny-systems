package main

import (
	"strconv"
	"strings"
)

// localVMMinMajor is the macOS a greenhouse on this Mac needs: Lima runs
// it on Apple's Virtualization framework, which it uses from macOS 13.
// Older macOS would need QEMU, which the app doesn't bundle.
const localVMMinMajor = 13

// localVMNeedsNewerMac is what the app says on an older Mac instead of
// offering a greenhouse on it.
const localVMNeedsNewerMac = "A greenhouse on this Mac needs macOS 13 or later. On this Mac, add a greenhouse on another computer or a cloud server instead."

// localVMSupported says whether macOS version v (like "12.7.6") can run a
// greenhouse on this Mac. An unknown version doesn't block.
func localVMSupported(v string) bool {
	major, err := strconv.Atoi(strings.SplitN(v, ".", 2)[0])
	if err != nil {
		return true
	}
	return major >= localVMMinMajor
}
