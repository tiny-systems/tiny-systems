# One focus, phase 3: the list model — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The helpers list becomes a dense table with three visibly different kinds of thing — helper, run, project — each with its own page, so nobody has to guess which is which.

**Architecture:** Frontend only, in `frontend/src/main.js` and `style.css`. Channels are renamed "project" in every string a person sees (identifiers and `App.*Channel*` stay); channel sections in the list become a chip filter row plus a Project column. `renderList`/`rowEl` are rewritten as a table; `needsYouFirst` becomes a full sort. Runs are read alongside the fleet for the shown greenhouse, drawn as one row each (lead and seats leave the list), and open a run page built from `runCard`'s parts; the greenhouse page's Runs tab goes.

**Tech Stack:** Wails v2, vanilla JS (`el()` builder), one CSS file, Playwright e2e against the web demo (`frontend/web/shim.js`).

**Spec:** `docs/superpowers/specs/2026-12-17-one-focus-redesign-design.md` (sections "Helpers: the list page", "One run: full window", "Projects (were channels)", "Wording", both "Carried forward" sections).

## Global Constraints

- Every click answers at once: handlers that do async work return their promise; never bypass `run`, `activity`, `showBusy`. In-row buttons are real `<button>`s so the busy wrapper covers them.
- `renderList` redraws about once a second and holds while a press is under way (`listPressed`); keep that. A row's in-row button must survive a redraw under a press.
- Rows 32 px, bars 44 px, filter row 40 px, footer 30 px; type scale unchanged (11/13/15/20).
- No maintenance buttons on the list (no Update, no Clean up). An in-row action is only ever the single most useful answer to "what does this need from me".
- Colours and type only from tokens in `style.css :root`. Icons: inline stroke SVG, no emoji.
- Words: "greenhouse", "helper", "project", "run", "seat", "lead"; never "channel", "Direct", Kubernetes, cluster, namespace, pod, node in text a person sees (the test `no page says Kubernetes words` stays green; extend it with `/\bchannels?\b/i`).
- Code identifiers and backend stay: `channel`, `App.Channels`, `App.CreateChannel`, `App.UpdateChannel`, `App.ArchiveChannel`, `state.runs`, `App.Runs`, `App.StartRun`.
- No Go changes. If a binding seems needed, stop and report.
- Works in the web demo and on macOS 12 (Safari 15: no `:has()`, no container queries, no `structuredClone`, no `subgrid`).
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Decisions already made (do not reopen)

- The table is CSS grid on `div` rows (`role="table"`/`"row"`/`"cell"`), each row still one `<button class="row">`-like focus target; not a `<table>`.
- A run row replaces its lead and its seats in the list. They stay reachable from the run page. A search by name still finds them as helper rows.
- No "Stop the run" and no "Clean up": no binding exists. The run page offers "Open the lead's chat" and each seat's chat.
- New run stays the existing dialog in this phase (its page is phase 5); it is reached from + New.
- Project membership, one rule everywhere: a helper's own project, else its parent's.
- The per-greenhouse group header in the list goes (the top bar already names the greenhouse). Its "+" goes with it (+ New is in the top bar). The plan rings it carried move to the right end of the filter row. In search results, which span greenhouses, a Greenhouse column appears instead.
- ⌥⌘↑/↓ and "Next that needs you" walk rows in the table's order; from the list, ⌥⌘↓ opens the highlighted row first (closes a phase 1 leftover).

## Review Focus

1. A greenhouse with 60 helpers and several runs at 900 px wide: no horizontal scroll, Name and Latest ellipsize, in-row buttons stay inside their row, 32 px rows hold.
2. A question whose answer buttons are in the row: pressing one while the list redraws still answers (busy on that button, the row leaves "needs you" afterwards); a question without simple options shows no in-row buttons and opens on click.
3. A run whose lead or a seat was removed, or whose seats are not started yet: the run row and page still draw; a seat with no helper is not clickable and says so.
4. A project filter chip active when its last helper leaves or the project is archived: the filter falls back to All, no empty dead-end.
5. Runs cannot be read (error from `App.Runs`): helpers still list; the lead and seats show as ordinary helpers; one plain note with Try again, not a blank list.

---

### Task 1: Projects — rename, chips, project page

**Files:**
- Modify: `frontend/src/main.js` (`channelSections` and its head/menus, `openChannel`, the channel pane, New helper's channel field, every string with "channel"/"Direct", `renderList` filter row, `tips.js` if it names channels)
- Modify: `frontend/index.html` (`#filters` above `#rows`), `frontend/src/style.css`
- Test: `frontend/e2e/app.spec.js` (new `test.describe('projects')`), `frontend/e2e/feedback.spec.js`

**Interfaces:**
- Consumes: `state.channels[key]`, `App.Channels/CreateChannel/UpdateChannel/ArchiveChannel`, `openNew(target, channel)`, `markFrom()`, `goBack()`, `pageBack()`, `setView`, `renderList`, `listPressed`.
- Produces: `#filters` (40 px): `.chip[data-project]` buttons ("All N" first, one per live project with its count, then "+ Project"), `#filter-brief` button beside the active chip, right side `#list-read` ("Read N s ago") and `#list-reread`; `state.project` (`null` = All; persisted per greenhouse in memory only); `projectOf(r, rows)` → project name or `''` (own, else parent's); view `project` (`setView('project')`, `<section id="project-view">`) with `openProject(t, name)`; plan rings move into `#filters`.

- [ ] **Step 1: failing tests** in `test.describe('projects')`:
  - `the list has project chips instead of sections` — `#filters .chip` texts start with "All" + count and include each demo project; no element in `#list` reads "Direct" or matches /channel/i; no `.chan-*` section heads.
  - `a chip filters the list` — click a project chip: only helpers whose project (own, else parent's) is that one remain; chip has `aria-pressed="true"`; "All" restores.
  - `a child follows its parent's project` — a helper started by a helper in project X with no project of its own is listed under chip X.
  - `Brief opens the project's page` — `#filter-brief` visible only with a project chip active; click: `#project-view` visible with the project's name, topic and brief fields, "New helper here", "Archive"; `.back` returns to the list with the chip still active.
  - `saving a brief answers at once and keeps what was typed` — with `window.__slow`, Save is busy until done; reopening shows the new text; `App.UpdateChannel` recorded in `window.__calls`.
  - `+ Project makes a project` — the existing create flow (single field → dialog is fine, min width 480 px) reached from the "+ Project" chip; the new chip appears and is active.
  - `archiving the active project falls back to All` — after Archive on the page, the list shows with "All" pressed and the chip gone.
  - `Read again reads the list again` — `#list-reread` busy during a slowed read; `#list-read` says "Read just now" then counts.
  - `New helper names projects, not channels` — the New helper dialog's field label and options contain "project", never "channel".
  - extend `no page says Kubernetes words` to also fail on /\bchannels?\b/i and "Direct" as a section name, visiting the project page.
- [ ] **Step 2:** run, see them fail.
- [ ] **Step 3: implement.** Chips replace `channelSections`' headings (rows are no longer grouped by project in this task; the list is one flat, sorted list filtered by `state.project`). Everything the section head's menu offered (edit topic/brief, archive, new helper here) moves to the project page. `Read again` = `run`-wrapped refresh of the shown greenhouse's fleet and projects. The filter falls back to All when the active project no longer exists.
- [ ] **Step 4:** fix tests the change breaks (channel section tests), keeping intent.
- [ ] **Step 5:** `cd frontend && npm run build:web && npx playwright test --reporter=line` all pass; `npm run build` passes. (Port 4173: check `lsof -nP -iTCP:4173 -sTCP:LISTEN` first; never kill a server you did not start.)
- [ ] **Step 6:** commit `Projects: chips filter the list, a project has its page; no more channels`.

### Task 2: Dense table, sort, in-row actions

**Files:**
- Modify: `frontend/src/main.js` (`renderList`, `rowEl`, `needsYouFirst` → `sortRows`, `skeletonRows`, `searchEls`, `stepHelper`/`nextNeedsYou`/shortcut for ⌥⌘↓), `frontend/src/style.css`
- Test: `frontend/e2e/app.spec.js` (new `test.describe('helpers table')`), `frontend/e2e/feedback.spec.js`

**Interfaces:**
- Consumes: Task 1's `#filters`, `state.project`, `projectOf`; `answer(r, m, value)`, `App.AllowHost`, `App.Resume`, the existing wake and open-pull-request actions, `select(key, name)`, `listPressed`.
- Produces: `#rows` as `role="table"` with a 28 px header row `.thead` (Name · State · Project · Assistant · Latest · When; plus Greenhouse while searching); `.row` 32 px with cells `.c-name .c-state .c-project .c-agent .c-latest .c-when`; `.row.needs` (amber tint); `.row-act` buttons inside `.c-latest`; `sortRows(rows)` → needs you, stuck (`fail`), working (`grow`/`seed`/`wake`), finished (`done`), idle (`wait`), paused (`rest`/`sleep`), newest first inside a group, children kept directly under their parent; `rowAction(r)` → `{ label, run }[]` (0–4 buttons) — the single most useful action: a question's simple options (≤ 4 options, each ≤ 24 characters; otherwise none), "Allow the site" for a refusal, "Resume" for a paused helper, "Wake up" for a sleeping one, "Open pull request" when the helper has one and needs nothing.

- [ ] **Step 1: failing tests** in `test.describe('helpers table')`:
  - `rows are 32 px in six columns` — header cells read Name, State, Project, Assistant, Latest, When; every `.row` height is 32; no per-greenhouse group header or "+" in `#rows`.
  - `needs you comes first, then stuck, working, finished, idle, paused` — map each row to its group index; the sequence never decreases (children excepted, directly under their parent).
  - `a simple question is answered in its row` — the asking demo helper's row shows its option buttons; click one with `window.__slow`: that button is busy, others disabled, `App.Answer` recorded once; afterwards the row is no longer `.needs`.
  - `an answer pressed across a redraw still answers` — pointer down on the option, wait past one list refresh, pointer up: `App.Answer` recorded.
  - `a long question has no row buttons` — a question with free text or long options shows none; clicking the row opens the helper.
  - `a refusal offers Allow the site in its row`, `a paused helper offers Resume in its row` — each records its call and shows busy.
  - `row buttons do not open the helper` — after clicking a row action, `#app` is not `focus-item`.
  - `searching adds a Greenhouse column` (`?second=1`) — typing a query shows the column and hits from both greenhouses.
  - `sixty helpers fit at 900 px` (add shim switch `?many=60`) — `#rows.scrollWidth <= clientWidth`; `.c-name` and `.c-latest` ellipsize; every `.row-act` lies within its row's box.
  - `from the list, next opens the highlighted helper first` — select a row by keyboard/hover state used today, ⌥⌘↓ opens that helper, not the one after.
  - `the walk follows the table's order` — `#next` from the first helper lands on the table's second row.
- [ ] **Step 2:** run, see them fail.
- [ ] **Step 3: implement.** Grid columns: `minmax(160px, 1.3fr) 118px minmax(72px, .6fr) 92px minmax(180px, 2.2fr) 56px`; under 1000 px the Assistant column shows the mark only (28 px); under 820 px the Project column hides. State cell: glyph + state word in its colour. Name cell: indent for a child, fold toggle with count, repo chip, collaboration mark. Latest: today's `detail` text, then the action buttons right-aligned. `.row` stays one focusable element (`role="row"`, `tabindex="0"`, Enter opens); action buttons are real buttons inside it, so the row itself becomes a `div`, not a `button`. Skeleton rows match the new height and columns.
- [ ] **Step 4:** fix tests the change breaks (row markup, order, group header), keeping intent.
- [ ] **Step 5:** full suite and `npm run build` pass.
- [ ] **Step 6:** commit `Helpers are a dense table: sorted by what needs you, answered in the row`.

### Task 3: Runs — one row, one page

**Files:**
- Modify: `frontend/src/main.js` (runs read with the fleet for the shown greenhouse; `renderList` run rows; `runsTab`/`runCard`/`runForm`/`openRun`; `GARDEN_TABS`; `renderGardenPage`'s `runs` branch; Map's run links; `select`/`showItem`/`stepHelper` for a run; top-bar + New menu), `frontend/index.html`, `frontend/src/style.css`, `frontend/web/shim.js`
- Test: `frontend/e2e/app.spec.js` (new `test.describe('runs')`), `frontend/e2e/feedback.spec.js`

**Interfaces:**
- Consumes: `App.Runs(t)` (run: `title`, `playbook`, `input`, `inputKind`, `open`, `decided`, `decision`, `deadline`, `options`, `votes`, `quorum`, `seats[{who, role, state, decision, confidence, findings, human, by}]`, `lead`, `summary`, `error`), `runCard`'s vote bars and seat tiles, `openRun(target)` (the New run dialog), `openHelper(key, name)`, Task 2's table and `sortRows`.
- Produces: `state.runs[key] = { list, at, err }` refreshed at most every 5 s for the shown greenhouse; `runMembers(key)` → Set of helper names that are a lead or a seat of a listed run; `.row.run` (`data-run`), placed in the sort after "stuck" and before "working" unless it needs you (open and a human seat is waiting → needs you); `showRun(key, id)` filling the window in the same place a helper does (`#app.focus-item`, sub-bar with run mark, name, "N of M", previous/next); `#run-page` body; "‹ back to the run" in a seat's chat sub-bar when it was opened from a run.

- [ ] **Step 1: failing tests** in `test.describe('runs')` (extend the shim's demo runs as needed: one open run with three seats, one decided, switches `?runs=fail` and `?runs=orphan`):
  - `a run is one row and its seats are not rows` — the list has a `.row.run` with the run mark, its name, "run · 3 seats", a vote bar and "2 of 3" in State; no row for its lead or seats; "All" count counts the run once.
  - `opening a run fills the window with it` — click: `#run-page` shows one line saying what a run is, the question, the vote bar with the quorum marker, a tile per seat with the lead marked, the lead's summary when there is one, "Open the lead's chat".
  - `a seat's chat goes back to the run` — click a seat tile: that helper's chat with "‹ back to the run" in the sub-bar; it returns to the run page; "‹ Helpers" from the run returns to the list at the same scroll.
  - `searching still finds a seat by name` — typing a seat's name shows it as a helper row.
  - `the greenhouse page has no Runs tab` — tabs are Overview, People, Sign-ins, Internet, Advanced; the Map's run link opens the run page.
  - `New run is in + New` — top bar + New → New run opens the existing dialog; after starting (shim), the new run appears as a row.
  - `a run with a missing seat still draws` (`?runs=orphan`) — the page shows that seat's tile, not clickable, saying it is not there.
  - `when runs cannot be read, helpers still list` (`?runs=fail`) — rows for the lead and seats appear as helpers, one note "Couldn't read the runs" with Try again in the filter row area; Try again reads again and is busy meanwhile.
  - `previous and next walk over runs too` — from a helper before the run in table order, `#next` shows the run page.
- [ ] **Step 2:** run, see them fail.
- [ ] **Step 3: implement.** Remove `runsTab` and the `runs` tab id; anything that deep-linked to it (`openGarden(t, 'runs')`) opens the list or the run instead. The run page reuses `runCard`'s bars and seats, laid out full width (max 860 px column like the chat). Run identity: use the run's stable field (its name/id as `App.Runs` gives it; fall back to lead name) for `data-run` and `state.sel`.
- [ ] **Step 4:** fix tests the change breaks (Runs tab tests), keeping intent.
- [ ] **Step 5:** full suite and `npm run build` pass.
- [ ] **Step 6:** commit `A run is one row and one page; its seats leave the list`.

### Task 4: Docs and the gate

**Files:** `README.md`, `CHANGELOG.md` (Unreleased), `frontend/src/tips.js`, `docs/handover-redesign.md`, `~/Work/Current/tiny-systems/website/content/docs/fleet-screen.md`

- [ ] **Step 1:** README, website doc and handover describe the table (columns, order, in-row answers), projects (chips, Brief, the page; "channel" gone from user-facing text), runs (row, page, seats, + New → New run; no Runs tab), as shipped. Do not document Stop the run, Clean up, a New run page, side sheets.
- [ ] **Step 2:** tips that mention channels, sections, the Runs tab or the per-greenhouse "+" are rewritten or removed.
- [ ] **Step 3:** website: check out its branch `one-focus-redesign`, commit only `content/docs/fleet-screen.md` (never `.hugo_build.lock`), do not push, switch back to `main`.
- [ ] **Step 4:** `scripts/check.sh` ends with `all checks passed` (port rule as above).
- [ ] **Step 5:** commit `Docs for the helpers table, projects and runs`.
