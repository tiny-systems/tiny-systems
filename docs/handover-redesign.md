# Handover: redesigning the Tiny Systems desktop app

Written 2026-12-17 at app **v0.1.65** (tiny v0.19.50), main = `497444a`.
For a fresh session whose job is the app's visual and interaction redesign.

## What the app is

A macOS desktop app (Wails v2: Go backend + vanilla JS frontend) for running
AI coding agents ("helpers": Claude Code, Codex, Gemini) inside sandboxed
Kubernetes namespaces ("greenhouses") — on this Mac (Lima VM), on another
computer over SSH, or a cluster someone shares. It is the front end of the
`tiny` engine (`~/Work/Current/tiny-systems/tiny`, Go module
`github.com/tiny-systems/tiny`, used via `pkg/fleet`).

Users today: Maksym (owner, developer) and Yuliya (product owner on lumistack,
**macOS 12.7.6** — the app must keep working there; Claude desktop and the
Tailscale app don't run on it, which is why the app has Tailscale built in).

Main surfaces: helper list + chat pane (Chat / Changes / Files tabs, more in
the … menu), greenhouse pages (Overview, Runs, Assistants, Internet,
Advanced), Requests (threads between two people's helpers, every outgoing
message an approval card), Map, Settings (General, Greenhouses), the phone
page (`frontend/phone/index.html`, answers cards from a phone via a relay).

## Design state

- **Direction chosen:** "C layout with A colours" from the design canvas
  artifact https://claude.ai/artifact/Prz9ZDYD6ytQ7375ydxLCF (boards: Main A,
  Workbench B, Channels C, **Merged** = the picked one). Read it first.
- **Phase 1 shipped (0.1.59–0.1.65):** quiet graphite palette, greenhouse
  tiles in the left rail, three helper tabs + … menu, restart-cycle folding,
  channel pane, instant tooltips, amber dot for "runtime needs update",
  page tabs clear of the traffic lights, Continue-from-this-Mac picker in New
  helper, Try again on unreachable greenhouses, Requests list/thread/cards.
- **Tokens** (`frontend/src/style.css` `:root`, top of file): `--bg #141619`,
  `--panel`, `--raised`, `--hover`, `--active`, `--line`/`--line-2`, text
  `--text/-2/-3`, accents `--leaf #5CC98A` (good/primary), `--amber #E9B04D`
  (needs you / attention), `--red`, `--petal`; type scale `--fs-1..4` =
  11/13/15/20; Geist / Geist Mono. Dark only today.
- **Not done (phase 2 ideas from the canvas):** channel feed and @mention
  routing; a real visual system pass (spacing scale, component inventory);
  light mode never designed.

## What the owner has asked for (design direction, in his words or close)

1. **No modal windows for greenhouse add/edit — a dedicated page.** Settings
   → Greenhouses becomes a list; Add greenhouse is a full page (on this Mac /
   over SSH / *a file someone sent you* / existing cluster) with room for the
   setup log; each greenhouse page holds its settings; a **People** section
   is reserved for "Invite a person" (requests stage 2). Today these are
   `wizard()` modals (`main.js`, `const wizard`, `stepWhere`, `stepFile`,
   `stepDetails`). Highest-priority redesign item.
2. **Nothing maintenance-like on the main screen.** Status belongs on the
   greenhouse page; the main screen only marks it (dot/icon on the rail tile,
   dot on the relevant tab). He explicitly rejected an Update button in the
   helper list.
3. **Every click answers at once.** Loading states, progress, skeletons, never
   a dead click (see "busy model" below). He has been burned repeatedly by
   buttons that "do nothing".
4. **Instant tooltips** (shipped; keep them: `#tip`, `title` moved to
   `data-held-title` while hovered).
5. **Respect macOS chrome:** traffic lights sit over the top-left; anything
   in the title-bar row needs ~84 px left clearance (`.gardens-view .sv-tabs`).
6. Plain words for non-technical users (Yuliya): "greenhouse", "helper",
   "Sign in", no kubeconfig/Kubernetes jargon in the UI; no Terminal steps.
7. Dislikes: decorative clutter, emoji as icons, generic SaaS card look.

## Frontend architecture (what you'll touch)

- `frontend/src/main.js` (~7.5k lines, one file, vanilla JS, `el()`
  builder, no framework). Key anchors (grep these names):
  `renderRail`, `renderList` (redraws ~1×/s; it **holds** while a press is
  under way — `listPressed` — don't break that), `channelSections`,
  `helperMenu`, `MODE_ORDER`, `setView`, `renderGardens`, `gardenTabs`,
  `runtimeSection`, `renderSettings`, `settingsTabs`, `renderRequests`,
  `renderMap`, `openModal`, `wizard`, `stepWhere`, `stepFile`, `mcpDialog`,
  `openNew`, `needsYou`, `needsRuntimeUpdate`.
- **Busy model** (top of main.js, `running`, `actKey`, `showBusy`,
  `clearBusy`, `activity`, `run(done, fn)`): busy state belongs to the
  *action*, keyed by host data-id/key + DOM path + label or `data-act`, so a
  rebuilt button stays busy; elapsed time after 3 s; the activity tray covers
  work whose button disappears. Handlers must **return their promise**.
  Every loader carries `aria-busy="true"`.
- `frontend/src/style.css` (~1.4k lines), `frontend/index.html` (static
  shells: views, dialogs), `plant.js` (helper state glyphs), `agents.js`
  (vendor marks), `tips.js` (help cards).
- **Web demo / tests:** `frontend/web/shim.js` fakes every Go binding
  (query params like `?oldruntime=1`, `?asleep=1`, `?fleetfail=N`,
  `?requests=old`, `?select=s-basil`); Playwright e2e in `frontend/e2e/`
  (`app.spec.js` ~170 tests, `feedback.spec.js` slows the backend and
  asserts every action shows busy, `phone.spec.js`). New screens must join
  the feedback sweep. The demo also publishes to tinysystems.io/app-demo.
- Go bindings regenerate with `wails generate module` (revert churn in
  `frontend/wailsjs/runtime`). Install wails **only** via
  `scripts/install-wails.sh` (plain `go install` fails on tsnet).

## How to work here (owner's rules — follow them)

- **Propose first, build after an explicit "go".** Show the design (canvas
  artifact or mockup) before code. Results, not process; terse replies; every
  reply ends with **"Your next step:"** and one concrete action.
- Work on a branch / worktree; merge to main yourself when green; never show
  merge/PR/keep menus.
- Gate: `scripts/check.sh` must print **"all checks passed"** (gofmt, vet,
  `-race` Go tests, frontend build, web-demo data, all Playwright). Kill a
  stale `python3 -m http.server 4173` first, or tests hit an old build.
- Commits as `Tiny Systems <dev@tinysystems.io>`, message ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Docs ship with the change: `README.md` here and the website
  (`~/Work/Current/tiny-systems/website/content/docs/fleet-screen.md`);
  never commit the website's `.hugo_build.lock`.
- **Release only when he says "release"**: `scripts/web-demo.sh`, check,
  push main, tag `vX.Y.Z`, watch the GitHub run to the end and bump the
  Homebrew cask (watcher script pattern: wait for success, rerun cancelled
  jobs, then update `tiny-systems/homebrew-tap` `Casks/tiny-systems.rb`
  version + sha256), push the website demo. CI runs on **`macos-15-intel`**
  (arm64 runners were capacity-starved). If tiny changes, tag tiny first and
  wait for its images.
- One background agent at most, and ask first.
- Never put secrets in output; don't touch live helpers without a go.

## Open items relevant to a redesign

- Greenhouse add/edit as pages (above) — requested, not started.
- Requests stage 2 (Yuliya's own invite flow, People section, stricter
  helper limits): spec `tiny/docs/superpowers/specs/2026-12-16-requests-design.md`.
- "not reported" CPU/memory for non-admin users (needs a metrics-API
  fallback in tiny's monitor; nodes/proxy is too powerful to grant).
- Tailscale version shows `1.96.0-ERR-BuildInfo` (build info not embedded).
- Deferred UI minors from the requests work: list ordering untested, card
  length not capped (fits-a-phone rule), unreadable draft params show no
  note, U+2028 not treated as a line break.

## Where things are

- App: `~/Work/Current/tiny-systems/tiny-systems-app` (GitHub
  `tiny-systems/tiny-systems`).
- Engine: `~/Work/Current/tiny-systems/tiny` (`tiny-systems/tiny`).
- Website: `~/Work/Current/tiny-systems/website`.
- Project memory (read MEMORY.md first):
  `~/.claude/projects/-Users-mtrofimenko-Work-Current-tiny-systems/memory/`
  — especially `tiny-systems-desktop-app.md`, `no-silent-clicks.md`,
  `requests-collab.md`, `oci-greenhouse.md`.
