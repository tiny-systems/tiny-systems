# Handover: redesigning the Tiny Systems desktop app

Written 2026-12-17 at app **v0.1.65** (tiny v0.19.50), main = `497444a`.
For a fresh session whose job is the app's visual and interaction redesign.
Updated after one-focus phases 1 and 2 (phase 1 merged to main at
`4d636c6`; phase 2 on branch `one-focus-phase2`, not yet merged or
released). The redesign's spec is
`docs/superpowers/specs/2026-12-17-one-focus-redesign-design.md`, its plans
are under `docs/superpowers/plans/`.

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

Main surfaces, one at a time under a top bar with a greenhouse switcher
and above a footer line: the helper list, one helper full window (Chat /
Changes / Files tabs, more in the … menu), a greenhouse's page (one 44 px
bar with Back, name, state, tabs Overview · Runs · People · Sign-ins ·
Internet · Advanced, "Read N s ago" and Read again; Overview has an "About
it" column), All greenhouses (from the switcher), Add greenhouse (a page:
where + details on the left, setup steps, progress and log on the right),
Requests (threads between two people's helpers, every outgoing message an
approval card), Map, Settings (the app's own settings only), the phone page
(`frontend/phone/index.html`, answers cards from a phone via a relay).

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
- **One-focus redesign, phase 1 (merged):** the left rail is gone; a top
  bar with the greenhouse switcher (`renderTop`, `switcherMenu`,
  `ghState`), the list and one helper as separate full-window views,
  previous / next / next that needs you, the footer line (`renderFoot`,
  `renderWork`; it replaced the floating activity tray), All greenhouses
  as a page from the switcher, Back to where you came from (`markFrom`,
  `goBack`, `pageBack`).
- **Phase 2 (branch `one-focus-phase2`):** the greenhouse page's single
  bar and tabs, the About column, People (one line, reserved) and Sign-ins
  (the old Assistants tab); Add greenhouse as a page that can be left and
  found again through the footer line; plain words on every page, checked
  by the e2e test `no page says Kubernetes words`.
- **Not done:** phases 3 to 5 of the spec (list as a dense table, runs as
  rows with their own page, channels renamed projects, side sheets);
  greenhouse Rename and "Stop setup" (both need Go bindings that don't
  exist); channel feed and @mention routing; a real visual system pass
  (spacing scale, component inventory); light mode never designed.

## What the owner has asked for (design direction, in his words or close)

1. **No modal windows for greenhouse add/edit — a dedicated page.** Done
   in phases 1 and 2: All greenhouses is a page, Add greenhouse is a full
   page (this Mac / another computer over SSH / *a file someone sent you*)
   with room for the setup log, each greenhouse page holds its settings,
   and its **People** tab is reserved for "Invite a person" (requests
   stage 2). Found greenhouses are added from the Map ("Also on your
   computers"), not from Add greenhouse.
2. **Nothing maintenance-like on the main screen.** Status belongs on the
   greenhouse page; the main screen only marks it (a dot on the greenhouse
   page button beside the switcher, a dot on the relevant tab). He
   explicitly rejected an Update button in the helper list.
3. **Every click answers at once.** Loading states, progress, skeletons, never
   a dead click (see "busy model" below). He has been burned repeatedly by
   buttons that "do nothing".
4. **Instant tooltips** (shipped; keep them: `#tip`, `title` moved to
   `data-held-title` while hovered).
5. **Respect macOS chrome:** traffic lights sit over the top-left; anything
   in the title-bar row needs ~84 px left clearance (the top bar, `#top`,
   pads 84 px on the left; pages sit under it).
6. Plain words for non-technical users (Yuliya): "greenhouse", "helper",
   "computer", "Sign in", "Read again" (refresh), "Try again" (retry); no
   Kubernetes, cluster, namespace, kubeconfig, pod or node in the UI; no
   Terminal steps. "Assistant" means only the vendor (Claude Code, Codex,
   Gemini). A genuine technical value a support person would ask for (an
   internal name, an address, a vendor's own option name) stays, inside an
   element with class `tech` (monospace); the e2e test `no page says
   Kubernetes words` reads every page's visible text minus `.tech`.
7. Dislikes: decorative clutter, emoji as icons, generic SaaS card look.

## Frontend architecture (what you'll touch)

- `frontend/src/main.js` (~8.5k lines, one file, vanilla JS, `el()`
  builder, no framework). Key anchors (grep these names):
  - Shell: `renderTop`, `switcherMenu`, `ghState`, `setView`, `renderFoot`,
    `renderWork`, `markFrom` / `goBack` / `pageBack`, `showList`.
  - List and helper: `renderList` (redraws ~1×/s; it **holds** while a
    press is under way — `listPressed` — don't break that),
    `renderFilters` (project chips; holds too — `filtersPressed`),
    `projectOf`, `renderProject`, `helperMenu`, `MODE_ORDER`, `renderPane`, `openNew`,
    `needsYou`, `needsRuntimeUpdate`.
  - All greenhouses and a greenhouse's page: `renderGardens`, `gardenRow`,
    `gardenNotes`, `renderGardenPage`, `gpBar`, `GARDEN_TABS`, `gardenTabs`,
    `gpAbout`, `assistantsTab` (shown as Sign-ins), `internetTab`,
    `advancedTab`, `runtimeSection`, `runsTab`, `rereadGarden`. The page
    holds its redraw while a press is under way too (`drawPage`,
    `gpPressed`).
  - Add greenhouse page: `addGreenhouse`, `renderAdd`, `detailsForm`,
    `formRequest`, `chooseFile`, `grow`, the module-level `setup` state,
    `drawSetup`, `setupFoot` / `setupNews` (the footer item and notice while
    the page is away), `leaveAdd`. `wizard()` and `#wizard` remain only for
    sign-in flows.
  - Elsewhere: `renderSettings`, `renderRequests`, `renderMap`, `mapFound`,
    `openModal`, `mcpDialog`.
- **Busy model** (top of main.js, `running`, `actKey`, `showBusy`,
  `clearBusy`, `activity`, `run(done, fn)`): busy state belongs to the
  *action*, keyed by host data-id/key + DOM path + label or `data-act`, so a
  rebuilt button stays busy; elapsed time after 3 s; the footer line covers
  work whose button disappears (`activity(label, promise)`, a plain item
  gone once the promise settles). A setup's item is its own (`setupFoot`):
  a button that opens Add greenhouse and stays, ready, stopped or asking to
  trust the computer, until its outcome is seen on the page. Handlers must
  **return their promise**.
  Every loader carries `aria-busy="true"`.
- `frontend/src/style.css` (~1.6k lines), `frontend/index.html` (static
  shells: views, dialogs), `plant.js` (helper state glyphs), `agents.js`
  (vendor marks), `tips.js` (help cards).
- **Web demo / tests:** `frontend/web/shim.js` fakes every Go binding
  (query params like `?oldruntime=1`, `?asleep=1`, `?fleetfail=N`,
  `?requests=old`, `?select=s-basil`, `?setup=ok|fail|hostkey` for a fake
  setup on the Add greenhouse page); Playwright e2e in `frontend/e2e/`
  (`app.spec.js` ~190 tests, `feedback.spec.js` slows the backend and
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

- Greenhouse add/edit as pages (above): done in phase 2, except greenhouse
  Rename and "Stop setup", which need Go bindings.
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
