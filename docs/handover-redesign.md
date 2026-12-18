# Handover: redesigning the Tiny Systems desktop app

Written 2026-12-17 at app **v0.1.65** (tiny v0.19.50), main = `497444a`.
For a fresh session whose job is the app's visual and interaction redesign.
Updated after one-focus phases 1 to 3 (phase 1 merged to main at
`4d636c6`, phase 2 at `906dcae`; phase 3 on branch `one-focus-phase3`,
not yet merged or released). The redesign's spec is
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
and above a footer line: the helper list (a dense table under a row of
project chips; a run is one row), one helper full window (Chat /
Changes / Files tabs, more in the … menu), a run's page, a project's page,
a greenhouse's page (one 44 px
bar with Back, name, state, tabs Overview · People · Sign-ins ·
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
- **Phase 3 (branch `one-focus-phase3`):** channels became **projects**
  in every word a person sees (code and the backend still say channel):
  a 40 px filter row of chips above the list, a project's page (topic,
  brief, New helper here, Archive). The list is a dense table, 32 px rows
  sorted by what needs the person, with simple answers in the row. One-click
  Allow only for one plain site name, held in Go by `App.AllowSite`. A run
  is one row and one full-window page; its lead and seats leave the list;
  the greenhouse page's Runs tab is gone. A helper's repository or folder
  is called **Code**; "project" means only the group.
- **Not done:** phases 4 and 5 of the spec (side sheets, a New run page:
  New run is still a dialog); Stop the run (no binding); greenhouse Rename
  and "Stop setup" (both need Go bindings that don't exist); channel feed
  and @mention routing; the backend's own texts that still say "channel";
  the desktop demo (`TINY_DEMO=1`, `demo_runs.go`) has no helper rows for
  run leads and seats, so its seat tiles read "not there"; a real visual
  system pass (spacing scale, component inventory); light mode never
  designed.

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
    `helperMenu`, `MODE_ORDER`, `renderPane`, `openNew`, `needsYou`,
    `needsRuntimeUpdate`.
  - The table (`#rows`, `role="table"`): `ROW_HEADS` / `ROW_CELLS` (Name ·
    State · Project · Assistant · Latest · When, plus Greenhouse while
    searching), `rowEl` (one 32 px `div.row`, `role="row"`, `tabindex=0`).
    `sortRows` orders families by their most urgent member's group
    (`ROW_GROUP` via `groupOf`: needs you 0, stuck 1, run 2, working 3,
    finished 4, idle 5, resting/asleep 6; `needsYou` forces 0), then newest
    first, children under their parent. `rowAction` picks the one in-row
    answer (short question's options, `Allow <site>` from `rowRefusal`,
    Resume, Wake up; first match wins; never for a run). `putRows` swaps the
    rows in and gives keyboard focus back to the same row (`rowId`, helper
    or run) or the same button in it; without it the ~1 s redraw drops
    focus. A row's button never opens the helper.
  - Projects: `#filters` (in `index.html`) holds `#chips` and the right end
    (plan rings, "Read N s ago", `#list-reread`); `renderFilters` draws the
    chips (holds while pressed — `filtersPressed`), `projectOf` is the
    project a row is listed under (its own, else its parent's up the
    chain), `dropGoneProject` falls back to All, `renderProject` /
    `openProject` / `openProjectNew` / `archiveProject` are the page and its
    dialog. State: `state.project`, `state.projectBy`, `state.projectSel`.
  - Runs: `wantRuns` / `rereadRuns` read the shown greenhouse's runs
    (`state.runs`, ≤ every 5 s); `runMembers` hides a run's lead and seats
    from the rows; `runRows` / `runRowEl` draw one `.row.run` per run
    (`data-run="<key>/<lead>"`, no `data-id`), whose state comes from
    `runState` (most urgent member). `showRun` / `renderRunPane` draw the
    run's page (`state.runSel`; redrawn only when its signature changes);
    `openSeat` opens a seat with `state.fromRun` for "‹ back to the run";
    `seatRun` / `placeId` keep a seat's place at its run in "N of M".
    `listOrder` holds `<key>/<name>` and `run:<key>/<lead>`; `openListed`
    opens either. `needCount` counts a run once. Clean up calls
    `App.CleanRuns`, which cleans every finished run in the greenhouse; the
    label says how many.
  - One-click Allow: `plainHost` exists twice, in `allowsite.go` and in
    `main.js`, and must stay the same rule. The JS one decides whether a
    button is offered at all (`freshRefusals`, `rowRefusal`,
    `signInNeeds`, the stuck card, the Internet tab's turned-away list);
    the Go one is the guard: `App.AllowSite` refuses anything but one plain
    site, because a site a helper names may have been steered by a page it
    read, and the greenhouse reads a leading dot as a whole domain (even
    `.com`). Every one-click path calls `AllowSite`; `AllowHost` is only for
    what the person types (it refuses a whole top-level name). If the two
    rules drift, the window offers a button Go refuses, or Go lets through
    what the window would never offer. `allowsite_test.go` holds the Go
    cases; the e2e tests hold the window's.
  - All greenhouses and a greenhouse's page: `renderGardens`, `gardenRow`,
    `gardenNotes`, `renderGardenPage`, `gpBar`, `GARDEN_TABS`, `gardenTabs`,
    `gpAbout`, `assistantsTab` (shown as Sign-ins), `internetTab`,
    `advancedTab`, `runtimeSection`, `rereadGarden` (no Runs tab: an old
    `'runs'` tab opens Overview). The page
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
  setup on the Add greenhouse page; phase 3 added `?many=N`,
  `?ivyhost=<site>`, `?runs=fail|orphan|over`, `?seatasks=1`,
  `?leadasks=1`, `?seatstuck=1`, `?kidnoproject=1`, `?spawnask=1`); Playwright e2e in `frontend/e2e/`
  (`app.spec.js` ~235 tests, about 280 Playwright tests in all, `feedback.spec.js` slows the backend and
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
