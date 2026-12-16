#!/bin/sh
# Install the wails CLI at the version go.mod uses, built against a newer
# golang.org/x/tools. Wails 2.11 pins x/tools v0.30, whose package loader
# fails on tailscale.com/tsnet ("package without types") during the
# build's embed scan; v0.54 reads it fine.
#
#   scripts/install-wails.sh   puts wails in $(go env GOPATH)/bin
set -eu
cd "$(dirname "$0")/.."
wv=$(go list -m -f '{{.Version}}' github.com/wailsapp/wails/v2)
tools=v0.54.0
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
(
  cd "$tmp"
  go mod init wailscli >/dev/null 2>&1
  printf 'package main\n\nimport _ "github.com/wailsapp/wails/v2/cmd/wails"\n' >tools.go
  go get "github.com/wailsapp/wails/v2@$wv" "golang.org/x/tools@$tools" >/dev/null 2>&1
  go mod tidy >/dev/null 2>&1
  go build -o "$(go env GOPATH)/bin/wails" github.com/wailsapp/wails/v2/cmd/wails
)
echo "wails $wv (x/tools $tools) -> $(go env GOPATH)/bin/wails"
