# One focus at a time: app structure redesign

Date: 2026-12-17. App v0.1.65. Owner approved layout B on the design canvas
(https://claude.ai/artifact/Prz9ZDYD6ytQ7375ydxLCF, boards "Picked B · 1…7").

## Why

The owner's complaints about today's structure:

- The left rail shows greenhouses as single letters ("what does O mean?") and
  an always-present "+" tile. The rail itself is mostly empty space.
- Runs, helpers and channels are hard to tell apart. A channel is only a label
  with a brief; a run's seats look exactly like subagents in the list.
- Many actions show no loading state, no progress and offer no retry.
- Long or multi-field work happens in narrow dialogs (400–560 px), including
  the multi-minute greenhouse setup with its log.

## Goals

- One thing fills the window at a time: a list, or one helper, or one run, or
  one greenhouse's page.
- The app always works inside one named greenhouse; switching is a dropdown
  with full names.
- Three kinds of thing in the list, each visibly marked: helper, run, project.
- Every click answers at once; every screen can be re-read and retried.
- Dense: 32 px rows, 44 px bars, type scale unchanged (11/13/15/20).

## Non-goals

- New colours or a visual-system pass. Tokens in `style.css :root` stay.
- A channel feed or @mentions.
- Light mode.
- Requests stage 2 (People is a reserved, empty tab).
- Changes to the phone page.
- Any change in the `tiny` engine. Everything here is frontend plus, where
  needed, thin Go bindings that already exist.

## Anti-goals

- A dead click anywhere. The busy model (`running`, `actKey`, `showBusy`,
  `activity`, `run`) stays and is extended, never bypassed.
- Kubernetes or kubeconfig words in the UI.
- Maintenance buttons on the helper list (the owner rejected an Update button
  there). Status is a dot; the fix lives on the greenhouse page.
- Breaking macOS 12, or the web demo (`frontend/web/shim.js`).

## Approaches considered

- **Three columns (rail + list + pane), today's layout with a switcher.**
  Rejected by the owner: the icon strip is wasted space.
- **A. Two columns:** rail folded into a sidebar, list beside the chat.
  Cheapest. Not picked.
- **B. One column, pages (picked).** Top bar, then one thing fills the
  window. Best overview of many helpers; costs the glance at the list while
  chatting, paid back by in-row answers and "Next that needs you". Owner:
  "one focus at a time".

## Design

### Top bar (replaces the rail)

44 px, left padding 84 px for the traffic lights, draggable. Left to right:

1. **Greenhouse switcher**: status dot, full name, where ("This Mac", host).
   An amber dot when another greenhouse needs you. Opens a menu: one row per
   greenhouse (dot, name, where · state · helper count, "N need you"), with
   **Wake** inline on an asleep local one and **Try again** on an unreachable
   one; then "Add greenhouse" and "All greenhouses".
2. **Greenhouse page button** (sliders icon) with an amber dot when that
   greenhouse has something to look at (runtime update, missing sign-in,
   unseen refusals).
3. Sections: **Helpers** (count that need you, this greenhouse), **Requests**
   (count waiting for me), **Map**.
4. Right: search, **+ New** (New helper / New run / New project), Settings,
   Help.

The rail (`#rail`, `renderRail`, greenhouse tiles, "+" tile, logo mark) is
removed. The version tooltip moves to Help → About line.

### Helpers: the list page

Fills the window. `renderList` keeps its hold-while-pressed rule.

- **Filter row** (40 px): project chips (All N, one per live project, "+
  Project"), right: "Read N s ago" and a Read again button.
- **Table**, 32 px rows, columns Name · State · Project · Assistant · Latest ·
  When. Sort: needs you first (amber tint), then stuck, runs, working,
  finished, idle, paused; inside a group newest first.
  - A helper started by another helper is indented under its parent and can
    fold, as today.
  - A **run** is one row: run mark, name, "run · N seats", vote bar and
    "2 of 3" in State. Its lead and seats do not appear as separate rows.
  - **In-row actions** in Latest, only the single most useful one: the
    question's answer buttons (when it has simple options), "Allow the site"
    for a refusal, "Resume"/"Wake up", "Open pull request". Everything else
    is on the helper's page.
  - Row click opens the helper (or run, or nothing for a project chip).
- **Footer line** (30 px): counts for this greenhouse, other greenhouses that
  need you (click switches), and work under way (see Feedback).
- Search with text shows hits from every greenhouse plus conversations, as
  today, in the same table.

### One helper: full window

Sub-bar (44 px): "‹ Helpers" (returns to the list at the same scroll), state
dot, name, assistant · state, then Chat / Changes / Files, the … menu, then
"N of M", previous, next, and **Next that needs you · N** (hidden at 0).
Chat column is centred, max 860 px. Everything else in the pane (tabs,
composer, cards, hidden views in the … menu) behaves as today.

Keyboard: Esc or ⌘[ goes back to the list; ⌥⌘↑/↓ previous/next; ⌘J next that
needs you (now across the current greenhouse's sorted list).

### One run: full window

Same sub-bar with the run mark. Body: one-line explanation of a run, the
question, vote bar with quorum marker, seat tiles (lead included; click opens
that seat's chat with "‹ back to the run"), the lead's summary, "Open the
lead's chat", "Stop the run" / "Clean up" when finished. The greenhouse
page's Runs tab is removed; New run is in + New.

### Projects (were channels)

Rename in every user-facing string: "channel" → "project", "Direct" is gone
(no project = no chip). Code identifiers and the backend stay (`channel`,
`App.Channels`, `CreateChannel`). A project chip filters the list; a small
"Brief" button beside the active chip opens the project's page (topic/brief
edit, archive, "New helper here") full window. Membership uses one rule
everywhere: a helper's own project, else its parent's.

### Greenhouse page

Reached from the sliders button, the switcher's "All greenhouses", Map, and
deep links ("Sign it in…", "Internet settings"). Back returns to where the
user came from. The top bar highlights the sliders button, not Settings.

Sub-bar: back, name, state, tabs **Overview · People · Sign-ins · Internet ·
Advanced** (amber dots as today), "Read N s ago" + Read again.

- **Overview**: "Needs a look" notes with their action buttons (which stay
  busy for the whole operation), "Its computer" meters, "What is in it"
  counts with "Show them" (goes to the list). Right column "About it": where,
  safety, internet, runtime, people; "Put to sleep"/"Wake", "Rename".
  The helpers table is removed (the list is one click away).
- **People**: reserved. One line: "Only you. Inviting a person comes later."
- **Sign-ins**: today's Assistants tab, renamed.
- **Internet**, **Advanced**: unchanged content.
- Asleep/unreachable: banner with Try again, tabs hidden as today.

**All greenhouses** is its own page (today's Settings → Greenhouses list,
moved): rows with name, where, state, helper count, needs-you, disk; row
opens that greenhouse's page; "Add greenhouse" button. Settings keeps only
General.

### Add greenhouse: a page

Replaces `wizard()` + `stepWhere`/`stepFile`/`stepDetails`/`grow`/`finish`.
Two columns: left 380 px "1 · Where it lives" (On this Mac / On another
computer / A file someone sent you — same three as today, plus found
clusters where today offers them) and "2 · Details" (today's fields; Advanced
folded); right "3 · Setting up <name>": step list with per-step time,
progress bar, elapsed, and the log filling the remaining height with Copy.
Host-key trust appears inline in the right column. While setup runs the
fields lock and "Stop setup" shows. The user may leave the page: setup keeps
running, shows in the footer line, and clicking it returns to the page. On
finish: "Start a helper" and "Sign in" actions; on failure: the plain error,
"Try again", fields unlocked.

### Feedback (every click answers)

- The busy wrapper covers, besides `<button>` and forms: `[role=button]`,
  table rows, menu items, `<select>`/checkbox `change`, and Enter in the
  composer. A handler that returns a promise gets busy state on its element.
- Confirm-first actions: busy starts after the user confirms, and the tray
  label is the action ("Restarting…"), never the question.
- One helper `pane3(load, render)` for screens that read data: skeleton →
  content, or an error block with the plain reason, **Try again** and "Copy
  details". Used by: list, chat, Changes, Files, Mac pane, Requests, run
  page, greenhouse page (each tab), All greenhouses, Settings.
- Each of those screens shows "Read N s ago" and a Read again button.
- No silent catch: every loader listed as swallowed in the inventory either
  shows a one-line note where its content would be, or, when the content is
  optional (suggestions, plan rings), logs and hides.
- An unreachable greenhouse shows one banner under the top bar (tries, last
  try, age of what is shown) with Try again; stale rows stay, dimmed.
- **Footer line replaces the floating activity tray**: spinner, label,
  progress bar when the size is known, elapsed, Stop when stoppable, "N more"
  opening the full list.
- `feedback.spec.js` sweeps every new screen.

### Dialogs, sheets, pages

- **Dialog** only for a yes/no question or a single field (rename, confirm,
  type-the-name). Minimum width 480 px.
- **Side sheet** (440 px, right edge, the page stays visible, Esc closes, may
  be closed while its work continues): extra tools (MCP), schedule a message,
  message several helpers, send to another helper, copy to another
  greenhouse, change size, open for collaboration, edit a draft, account
  sign-in progress.
- **Page**: Add greenhouse, New run (playbooks, Check, Start with progress).
- New helper keeps its 760 px dialog.

## Wording

- "Assistant" means only the vendor (Claude Code, Codex, Gemini). The
  greenhouse tab is "Sign-ins"; the hidden terminal view is "<Agent>'s
  screen".
- "Project" for channels. "Run", "seat", "lead" for runs.
- "Code" is a helper's repository or folder (the Files tab's first place,
  the Changes tab, a request to start another helper, New helper's field);
  "project" means only the group (what the backend calls a channel).
  Decided by the owner 2026-12-17.
- "Read again" for refresh; "Try again" for retry after a failure.

## Phases

Each phase is its own plan, lands on the branch green (`scripts/check.sh`
prints "all checks passed"), and updates README + website docs + shim + e2e.

1. **Shell**: top bar and switcher replace the rail; list page and helper
   page become separate full-window views; back / previous / next / next
   that needs you; footer line; All greenhouses page; greenhouse page reach
   and back. The list stays in its current row markup, full width.
2. **Greenhouse pages**: greenhouse page restructure (tabs in sub-bar, About
   column, People, Sign-ins, no Runs tab, no helpers table); Add greenhouse
   as a page.
3. **List model**: dense table, sort, in-row actions, runs as one row + run
   page, projects (rename, chips, project page).
4. **Feedback sweep**: wrapper coverage, `pane3`, Read again everywhere, no
   silent catch, banner, confirm-first fix.
5. **Sheets**: side sheet component and the moves listed above; dialog
   minimum width; New run page.

## Left to the builder

- Exact DOM/class names, how `setView` is reshaped, test selectors.
- Whether the footer line reuses the tray's DOM.
- Scroll restoration mechanics.
- Icons: inline stroke SVG in the style of the existing ones.

## Calls made by the designer, not confirmed line by line by the owner

Runs tab leaves the greenhouse page; "Assistants" → "Sign-ins"; Settings
loses its Greenhouses tab; projects are chips plus a column (no folders);
leaving the setup page keeps setup running; the helpers table on Overview
becomes a count line; the floating tray becomes the footer line.

## Carried forward from phase 1 (found in review, not fixed)

Phase 1 (the shell) is on main as of 2026-12-17. Known small gaps, each
with the phase that should close it:

- While "<Greenhouse> is not answering." shows, a tab click keeps the helper
  open but nothing visible changes until it answers; leaving the Shell tab
  then shows a blank pane. Redraw the tab bar in place or disable tabs.
  (Phase 4)
- Opening a helper whose greenhouse is already failing returns to the list.
  (Phase 4)
- Typing in search on another page while the last helper was on a terminal
  tab opens and closes one stray terminal session; ⌘F from the list in
  terminal mode does the same. Call `showList()` before `setView('helpers')`.
  (Phase 4)
- A native drag of selected chat text that ends without pointerup can hold
  the pane's redraw until the next click or window blur (`panePressed`;
  `listPressed` has the same exposure). (Phase 4)
- A failed read of the greenhouses' computers (`readGardens`) is only logged.
  (Phase 4)
- Footer line: no progress bar and no Stop (`activity()` has no size or stop
  hook); the "N more" menu is a static snapshot without the inline item.
  (Phase 4)
- `state.from` is an unbounded chain; ⌘, does not clear it. Harmless today.
  (Phase 5, when pages and sheets multiply)
- ⌥⌘↓ from the list steps past the helper just left. (Phase 3, with the new
  list order)
- Map still says "Also in your clusters" and shows the namespace · context
  line; README has older Kubernetes words. (Phase 2 copy pass)
- Not verified in the real macOS window (traffic-light clearance, window
  drag on the top bar): only the web build was exercised.

## Phase 2 calls (made while planning, 2026-12-17)

- The Runs tab stays on the greenhouse page until phase 3 gives runs a row
  and a page; removing it earlier would leave runs with no home.
- No "Stop setup": nothing in the app can cancel a setup once started. The
  page locks its fields and can be left instead.
- Overview drops the helpers table but keeps the per-helper processor,
  memory and workspace numbers in a folded block; they exist nowhere else.

## Carried forward from phase 2 (found in review, not fixed)

Phase 2 (greenhouse page, Add greenhouse page, plain words) is on main as of
2026-12-17.

- No greenhouse Rename: nothing in the app renames a greenhouse (the
  existing rename is for helpers). Needs a Go binding or an app-only
  display name. (Owner's call)
- No "Stop setup": setup cannot be cancelled once started. Needs Go.
- A reload or restart forgets a setup that may still be running. Needs Go.
- A failed or trust-waiting setup that is left and never returned to keeps
  the typed passwords in the hidden page until the app closes. Add a time
  limit or clear on leave. (Phase 4)
- Read again on a greenhouse page says "Read just now" even when the read
  failed and facts show "—". (Phase 4)
- The reason on a failed setup step comes from the backend and can use
  technical words; the Map's rows for greenhouses not yet added show a raw
  technical name as their heading. (Phase 4)
- The plain-words test reads visible text only: not tooltips, toasts or
  closed dialogs. (Phase 4)
- No test clicks the moved controls: banner Wake / Delete greenhouse… /
  Remove…, Put to sleep and its confirmation. (Phase 4)
- A press on a greenhouse page with no pointerup can hold its redraw
  (`gpPressed`, like `listPressed`/`panePressed`). (Phase 4)
- Clicking a tab while a greenhouse page first loads can leave Overview
  content under another tab. (Phase 4)
- With the Claude-account option, closing the sign-in dialog outright
  leaves only Later / Add another on the finished page. (Phase 5)

## Phase 3 calls (made while planning, 2026-12-17)

- No Stop the run (no binding); Clean up acts on every finished run's
  seats and its label says so.
- Ruling: a run waiting only on a teammate's seat is grey 'waiting on a
  teammate', not counted as needs you (owner, 2026-12-18).
- New run stays today's dialog until phase 5; it is reached from + New.
- The per-greenhouse header in the list goes, with its "+"; the usage
  rings it carried move to the filter row. Searching across greenhouses
  adds a Greenhouse column instead.
- An in-row answer is offered only for a question with at most four short
  options; anything longer opens the helper.

## Carried forward from phase 3 (found in review, not fixed)

Phase 4 (feedback sweep):
- A passing `App.Channels` error resets the project filter to All (treated as gone).
- Picking a chip rebuilds the chip row and drops keyboard focus.
- Project page: typing during a save is lost; leaving with unsaved edits drops them silently; no redraw when the project is archived elsewhere (no test for that case).
- Read again reads only the shown greenhouse during a search; the fold count includes children the project filter hides.
- Search-hit buttons sit inside `role="table"` (accessibility pass); a marked chip's aria-label drops its row count.
- `readRefusals` never re-reads when the last known mode was not the allow-list.
- Stuck card's "allow it and start again" reads oddly when the only refusal is not a plain site; `.not-plain` has no CSS.
- Hand-typed IPv4 gets the generic error; the not-plain note says "add it by hand" even for a bare top-level name the hand field refuses.
- From the Map, a run page's Back returns to the list, not the Map.
- Footer, switcher and Overview count every helper while All counts a run once; Overview's "need you" and notifications use Go `f.needsYou`, not `needCount`; switcher overcounts run members in greenhouses not shown this session.
- Run page redraw drops keyboard focus on tiles; missing-seat explanation only in a title; a stuck run row has no row-level style.
- Clean up's N can understate (deadline passes between read and click; a half-finished earlier clean); the seat count in its toast includes teammate seats.
- "Sixty helpers fit at 900 px" measures helper rows only, not run rows.
- Leads and seats flash as plain helpers until the first runs read (rows carry no run marker; needs a Go field).
- ⌘J to a row a chip hides switches to All, not to that row's project.
- MCP address: `LOCALHOST` / `localhost.` get the one-site message instead of "on this Mac"; `127.x` prefix also refuses names like `127.0.0.1.nip.io`; userinfo stays in the stored URL.

Needs Go or the runtime (own branch):
- Stop the run; a per-run Clean up; greenhouse Rename; Stop setup.
- Backend texts, the command line and the helper's first-message prefix still say "channel"; website keeps `/docs/channels/` until a redirect lands.
- The Go desktop demo has no helper rows behind its runs (every seat tile says "not there").
- The engine keeps only the newest open question per session: a teammate question for someone else can hide the lead's own question.

## Two bars (after phase 3)

The owner: "this is too much for very top bar, leave there only global
things like toggle, settings, help — all greenhouse related should go to
second row".

```
Top bar (whole app):   [● Oci 100.111.238.30 ▾]        [Search all]  Map  (Message several helpers)  Settings  ?
Greenhouse bar:         Helpers  Requests  │ Overview  People  Sign-ins  Internet  Advanced    Read 17 s ago  Read again  [+ New ▾]
Page content:           (project chips row on Helpers; the rest as now)
```

- The top bar (`#top`) holds the switcher, search, Map, Message several
  helpers, Settings and Help: things about every greenhouse.
- The greenhouse bar (`#gh-bar`, 40 px) is about the greenhouse picked in
  the switcher. Its page tabs open that tab of the greenhouse's page; the
  one on show is `aria-selected`, and none is while Helpers or Requests is
  showing. One Read again (`#gh-reread`) re-reads whatever is showing,
  beside how long ago it was read (`#gh-read`). The sliders button
  (`#gh-page`) and its dot are gone: unread notes count on Overview, turned
  away sites on Internet, a dot on Sign-ins and Advanced as before.
- The greenhouse page has no bar of its own (no Back, name, pill or tabs);
  its name is a heading for screen readers. Asleep, Unreachable or
  Waking… shows as a pill beside the tabs, and the tabs other than
  Overview are disabled with a title saying why.
- Map, Settings, All greenhouses, Add greenhouse and a project's page hide
  the greenhouse bar, as does having no greenhouse yet. From them,
  choosing a greenhouse in the switcher goes to its helpers; Map and
  Settings gained a Back (to where you were), and Add greenhouse shows its
  Back even with no greenhouse yet (to the empty list, which says how to
  start), since the bar's Helpers isn't there to leave by.
- Opening a greenhouse's page (from All greenhouses, the Map) makes it the
  greenhouse picked in the switcher, so the bar above always speaks for
  the page under it.
- Narrow windows: both bars stay one row; the page tabs scroll sideways
  and "Read N s ago" hides under 1000 px before any button does.
