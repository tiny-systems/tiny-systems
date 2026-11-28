// Package phonepage holds the phone page's files, so the app (direct over
// Tailscale or Wi-Fi) and the relay (phone.tinysystems.io) serve the same
// page.
package phonepage

import "embed"

//go:embed index.html sw.js icon.png geist.woff2
var FS embed.FS

// Manifest makes the page installable on a phone's Home Screen, which
// iPhone requires for notifications.
const Manifest = `{"name":"Tiny Systems","short_name":"Tiny Systems","start_url":"/","scope":"/","display":"standalone","background_color":"#111512","theme_color":"#111512","icons":[{"src":"/icon.png","sizes":"180x180","type":"image/png"}]}`

// CSP is the page's Content-Security-Policy. connect-src 'self' covers the
// relay's WebSocket on the same host.
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data: 'self'; font-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
