# One focus, phase 2: greenhouse pages — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The greenhouse page gets a sub-bar with its tabs and an "About it" column, and adding a greenhouse becomes a full page whose setup can be left and returned to.

**Architecture:** Frontend only. `renderGardenPage` in `frontend/src/main.js` is reshaped in place (same data reads, new layout). A new view `add` (`setView('add')`, `<section id="add-view">`) replaces the `wizard()`-based `stepWhere`/`stepFile`/`stepDetails`/`grow`/`finish` chain; the `#wizard` dialog and `wizard()` stay for sign-in flows. Setup state lives in one module object so the page can be left and redrawn.

**Tech Stack:** Wails v2, vanilla JS (`el()` builder), one CSS file, Playwright e2e against the web demo (`frontend/web/shim.js`).

**Spec:** `docs/superpowers/specs/2026-12-17-one-focus-redesign-design.md` (sections "Greenhouse page", "Add greenhouse: a page", "Wording", "Carried forward from phase 1").

## Global Constraints

- Every click answers at once: button handlers that do async work return their promise; never bypass `run`, `activity`, `showBusy`.
- Redraws must not replace a button under a press: `renderList` holds on `listPressed`, the pane on `panePressed`; a page that redraws on a timer needs the same care.
- Top bar 44 px, left padding 84 px, draggable except on controls. Sub-bars are 44 px.
- Colours and type only from tokens in `frontend/src/style.css :root`. Icons: inline stroke SVG, no emoji.
- Words: "greenhouse", "helper", "computer"; no Kubernetes, cluster, namespace, kubeconfig, pod or node in any text a person sees. "Read again" = refresh, "Try again" = retry. "Assistant" means only the vendor; the greenhouse tab is "Sign-ins".
- No Go changes. If a binding seems needed, stop and report.
- Works in the web demo and on macOS 12 (Safari 15: no `:has()`, no container queries, no `structuredClone`).
- Code identifiers stay (`assistants` tab id, `gardenSettings`, `App.*`).
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Decisions already made (do not reopen)

- **Runs tab stays** on the greenhouse page in this phase (it leaves in phase 3, when runs get a row and a page). Tab order: Overview · Runs · People · Sign-ins · Internet · Advanced.
- **No "Stop setup"**: there is no binding to cancel `Install`/`InstallLocal`. While setup runs the fields lock; the page says it can be left.
- **Per-helper usage is kept**: Overview drops the helpers table, but the Processor/Memory/Workspace numbers per helper stay reachable as a folded "What each helper uses" block inside "Its computer".
- The page for a greenhouse that is asleep or unreachable keeps today's rule: banner with Wake / Try again, tabs hidden, Remove reachable.

## Review Focus

1. Leaving the Add greenhouse page mid-setup and coming back (footer click, switcher → Add greenhouse): steps, times, log and host-key question are all still there; a second setup cannot be started meanwhile.
2. Setup fails at a step: the plain reason on that step, "Try again" restarts with the same values, fields unlock; nothing typed is lost.
3. First run with no greenhouse: the window opens on the Add greenhouse page (not a blank list plus a dialog), and Back is absent or inert because there is nowhere to go.
4. A long greenhouse name and all six tabs at 900 px wide: the sub-bar stays 44 px, tabs do not wrap, the name ellipsizes.
5. Greenhouse page open on a tab when the greenhouse falls asleep: lands on Overview with the banner, no stale tab content, no error thrown.

---

### Task 1: Greenhouse page: sub-bar, tabs, About column

**Files:**
- Modify: `frontend/src/main.js` (`renderGardenPage`, `gardenTabs`, `GARDEN_TABS`, `pageBack` use, Overview body)
- Modify: `frontend/src/style.css` (`.gp-*`)
- Modify: `frontend/web/shim.js` only if a test needs a hook
- Test: `frontend/e2e/app.spec.js` (new `test.describe('greenhouse page')`), `frontend/e2e/feedback.spec.js`

**Interfaces:**
- Consumes: `openGarden(t, tab)`, `goBack()`, `pageBack()`, `state.gardenTab`, `gardenHealth(g)`, `state.monitor`, `gardenNotes(...)`, `tryAgain(t)`, `showList()`, `pickWorkspace(t)`.
- Produces: `.gp-bar` (the 44 px sub-bar: `.back`, `.gp-name`, `.pill`, `[role=tablist]` with `.gp-tab`, `#gp-read` "Read N s ago", `#gp-reread` button); `.gp-about` (right column); `.gp-main` (left column); tab id `people`.

- [ ] **Step 1: failing tests** in `test.describe('greenhouse page')`:
  - `the page has one bar: back, name, state and its tabs` — `#gp .gp-bar` is 44 px high and contains `.back`, the greenhouse's name, a `.pill`, and tabs with exactly the texts Overview, Runs, People, Sign-ins, Internet, Advanced; no tab reads "Assistants".
  - `Sign-ins shows what Assistants showed` — click Sign-ins; the sign-in content that today's `assistants` tab draws is visible; `gardenSettings(t)` deep links (the list's "Sign it in" path) land with Sign-ins selected.
  - `People says only you` — People tab shows exactly "Only you. Inviting a person comes later."
  - `Overview has an About column` — `.gp-about` shows where it runs, safety, internet mode, the runtime's version and "Only you"; it holds "Put to sleep" for an awake greenhouse on this Mac and "Rename".
  - `Overview counts helpers and shows them` — no `.gp-helpers` table outside a closed `<details>`; a counts line; clicking "Show them" shows the helpers list (`#list` visible, this greenhouse selected).
  - `Read again reads the page again` — with `window.__slow` set, clicking `#gp-reread` disables it and marks it busy until the read ends; `#gp-read` then says "Read just now" or "Read N s ago".
  - `six tabs and a long name fit at 900 px` (`?longname=1`, viewport 900×700) — `.gp-bar` height 44, every tab's `offsetTop` equal, `.gp-name` has `scrollWidth > clientWidth` and a title or aria-label with the full name.
  - `a greenhouse that falls asleep while a tab is open lands on Overview` — open Internet, `window.__unreachable()`, wait for the banner; no tabs shown, Try again shown, no page error.
- [ ] **Step 2:** run them, see them fail.
- [ ] **Step 3: implement.**
  - `GARDEN_TABS = [['overview','Overview'],['runs','Runs'],['people','People'],['assistants','Sign-ins'],['internet','Internet'],['advanced','Advanced']]`.
  - Sub-bar replaces the separate back button + `.gp-head` + `.gp-tabs`: back, glyph, name, state pill, tabs, then on the right "Read N s ago" and Read again (`run`-wrapped: re-read health, settings, monitor for this greenhouse, then redraw). The primary action that sat in the head (New helper / Wake / Remove…) moves: New helper to the Overview "What is in it" section, Wake and Remove… to the asleep banner.
  - Overview: left `.gp-main` = "Needs a look" notes, "Its computer" meters (+ folded "What each helper uses" with today's table), "What is in it" (state counts, "Show them" → `pickWorkspace(t)` then helpers list, New helper). Right `.gp-about` (280 px) = Where, Safety, Internet, Runtime, People, then "Put to sleep"/"Wake" (local only, existing `App.StopVM`/`App.StartVM` through `run`) and "Rename" (the existing rename flow, moved or duplicated from Advanced — one implementation, two entry points at most).
  - Below 860 px wide the About column drops under the main column (flex-wrap; no container query).
  - The loading state (`pageLoading`) draws the same bar so the page does not jump.
  - Words: every "Kubernetes" in `diskSay`, `meter` comments excluded, tooltips and notes on this page is reworded ("the greenhouse stops starting helpers below about 10% free").
- [ ] **Step 4:** fix tests the change breaks (those that click "Assistants", read `.gp-head`, or use the helpers table); keep their intent.
- [ ] **Step 5:** `pkill -f "http.server 4173" || true; cd frontend && npm run build:web && npx playwright test --reporter=line` all pass; `npm run build` passes.
- [ ] **Step 6:** commit `Greenhouse page: one bar with tabs, About column`.

### Task 2: Add greenhouse is a page

**Files:**
- Modify: `frontend/index.html` (`<section id="add-view" hidden>` beside the other views)
- Modify: `frontend/src/main.js` (`addGreenhouse`, `setView`, `goBack`/`markFrom`, `start()` first-run path, `stepWhere`/`stepFile`/`stepDetails`/`grow`/`finish`/`markStep`/`install:event` handler rewritten; `activity` gets an optional third argument)
- Modify: `frontend/src/style.css` (`.add-*`; remove wizard rules only the add flow used)
- Modify: `frontend/web/shim.js` (fake setup)
- Test: `frontend/e2e/app.spec.js` (new `test.describe('add greenhouse')`), `frontend/e2e/feedback.spec.js`

**Interfaces:**
- Consumes: `setView(v)`, `markFrom()`, `goBack()`, `renderFoot()`/`renderWork()`, `activity(label, promise)`, `reloadTargets()`, `openNew(target)`, `accountSignIn(t, agent, done, back)`, `gardenSettings(t, 'assistants')`, `App.Local`, `App.Install`, `App.InstallLocal`, `App.PickKubeconfig`, `App.ReadKubeconfig`, `App.AddKubeconfig`, `App.SignedInAs`, event `install:event` (`{step, level, text, data}`; `level: 'hostkey'` carries `data.fingerprint`; `step: 'done'` ends).
- Produces: `addGreenhouse()` → `markFrom(); setView('add')`; `#add-view` with `.add-left` (380 px: `#add-where` three choices, `#add-details` form) and `.add-right` (`#add-steps`, `#add-progress`, `#add-elapsed`, `#add-trust`, `#add-log`, `#add-copy`, `#add-actions`); module state `setup = { req, where, steps: [{id,label,state,detail,startedAt,endedAt}], log, startedAt, endedAt, ok, error, trust, target }` (null when none); `activity(label, promise, { open })` — a footer work item with `open` is a button that calls it; shim: `?setup=ok|fail|hostkey` makes `Install`/`InstallLocal` emit a timed `install:event` sequence (about 300 ms per step) ending ok, failing at `runtime`, or asking for host-key trust first, and on ok adds the new greenhouse to the shim's targets; `window.__setupStep()` is not needed.

- [ ] **Step 1: failing tests** in `test.describe('add greenhouse')`:
  - `Add greenhouse opens a page, not a dialog` — switcher → Add greenhouse: `#add-view` visible, `#wizard` not open, top bar still there, a `.back` button returns to where the user was.
  - `the three places and the details are on one page` — choosing "This Mac" shows Name and "Sign helpers in" in `#add-details` with Advanced folded; choosing "Another computer" shows Address and SSH user; the right column says what will happen until setup starts.
  - `setup shows its steps, time and log` (`?setup=ok`) — submit: fields are disabled, `#add-steps .step` rows go active then ok in order, each finished step shows a time, `#add-progress` advances, `#add-elapsed` counts, `#add-log` fills and `#add-copy` copies it; at the end the title says "<Name> is ready" and "Start a helper" is offered; the switcher lists the new greenhouse.
  - `setup can be left and found again` (`?setup=ok`, slowed with `window.__slow`) — start, click Helpers: `#foot-work` shows "Setting up <name>" as a button; click it: `#add-view` again with the same steps and log; Add greenhouse from the switcher during setup shows the running setup, not an empty form.
  - `a failed setup says why and can be tried again` (`?setup=fail`) — the failing step is marked with the reason, title "Setup stopped", fields enabled with their values intact, "Try again" runs it again.
  - `a first connection asks to trust the computer, in the page` (`?setup=hostkey`) — `#add-trust` shows the fingerprint with "Trust and continue"; clicking continues to ready.
  - `with no greenhouse the app opens on Add greenhouse` (`?empty=1`) — `#add-view` visible, no dialog; replace the phase 1 test that expects `#wizard`.
  - `a file someone sent you is added from the page` — with the shim's file hooks (add them if missing), the list of greenhouses in the file shows in the left column with names editable, Add shows "Connected as … to …" lines in the right column.
- [ ] **Step 2:** run them, see them fail.
- [ ] **Step 3: implement.**
  - Layout: `#add-view` fills the window under the top bar; 44 px sub-bar (back, "Add a greenhouse"); two columns: left 380 px scrolls, right fills. Under 760 px wide the columns stack.
  - Left "1 · Where it lives" = today's three `.place` choices as a radio-like group (selected state via `aria-pressed`); "2 · Details" = today's `stepDetails` form unchanged in fields and submit mapping; "Create greenhouse" submits. The file choice replaces "Details" with the file's list (today's `stepFile` content) and "Add greenhouse".
  - Right "3 · Setting up <name>": before start, a short plain list of what setup does and "Takes a few minutes. You can keep working."; from start, the step list (filtered as today by `req`), each step with state icon and its time, a progress bar (steps done / steps), elapsed, the log in a `<pre>` filling the remaining height (visible, not folded) with Copy, and the actions row.
  - `STEPS` label "Install Kubernetes" becomes "Install the engine".
  - All progress is written to `setup` first, then drawn from it; `install:event` updates `setup` even when the page is not shown. Entering the page while `setup` exists and is unfinished shows it; a finished one is shown until the user starts over ("Add another") or leaves after success.
  - While running: one `activity('Setting up <name>', promise, { open: () => { markFrom(); setView('add'); } })` where the promise settles on the `done` event.
  - Finish ok: "Start a helper" (`reloadTargets()` then `openNew(target)`), "Sign in with Claude" when the account option was chosen (existing `accountSignIn`, which may still use the `#wizard` dialog), "Later" (goes back). Finish failed: reason on the step, "Try again" (`grow(setup.req)` equivalent).
  - First run (`start()` with no targets) and the switcher's "Add greenhouse" with none both go to the page.
  - Remove dead code: the add flow's use of `wizard()`, `#grow-*` ids, `$('#wizard').dataset.lock` if nothing else sets it. Keep `wizard()` itself.
- [ ] **Step 4:** fix tests the change breaks (anything that opened the add wizard); keep their intent.
- [ ] **Step 5:** full Playwright suite and `npm run build` pass (same commands as Task 1).
- [ ] **Step 6:** commit `Add greenhouse is a page; setup can be left and found again`.

### Task 3: Words, docs and the gate

**Files:**
- Modify: `frontend/src/main.js` (Map: "Also in your clusters" heading and the `${t.namespace} · ${t.context}` line), `frontend/src/tips.js`
- Modify: `README.md`, `CHANGELOG.md` (Unreleased), `~/Work/Current/tiny-systems/website/content/docs/fleet-screen.md`
- Test: `frontend/e2e/app.spec.js`

- [ ] **Step 1: failing test** `no page says Kubernetes words`: visit Helpers, Map, All greenhouses, a greenhouse's six tabs, Add greenhouse (each place), Settings; assert the visible text of `#app` matches none of `/kubernetes|kubeconfig|cluster|namespace|\bpods?\b|\bnodes?\b/i`. Advanced may keep a technical value only inside an element marked `.tech` (monospace detail a support person asks for); the test excludes `.tech`.
- [ ] **Step 2:** see it fail; reword every hit in plain words (Map heading: "Also on your computers"; the zone line shows where it runs, as the switcher does). Mark genuine technical values `.tech` rather than deleting information.
- [ ] **Step 3:** README and website doc describe the greenhouse page (bar, tabs, About column, People, Sign-ins) and the Add greenhouse page (two columns, leaving and returning, footer item) as they now are; remove older Kubernetes words from README's user-facing parts (developer sections may keep them). CHANGELOG Unreleased gets the entries. Website: check out its existing branch `one-focus-redesign`, commit only `content/docs/fleet-screen.md` (never `.hugo_build.lock`), do not push, switch back to `main`.
- [ ] **Step 4:** `pkill -f "http.server 4173" || true; scripts/check.sh` ends with `all checks passed`.
- [ ] **Step 5:** commit `Plain words on every page; docs for the greenhouse and Add greenhouse pages`.
