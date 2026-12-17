# One focus redesign, phase 1: the shell — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the icon rail with a top bar and greenhouse switcher, and make the helper list and one helper two separate full-window views.

**Architecture:** The `.app` grid becomes rows (top bar / body / footer line). Inside the helpers view a new `state.focus` (`'list'` or `'item'`) decides whether `#list` or `#pane` fills the body; nothing else about how the list or pane render changes in this phase. `renderRail` becomes `renderTop`. The greenhouses list leaves Settings and becomes "All greenhouses", reached from the switcher.

**Tech Stack:** Wails v2, vanilla JS (`frontend/src/main.js`, `el()` builder), one CSS file, static shells in `frontend/index.html`, Playwright e2e against the web demo (`frontend/web/shim.js`).

**Spec:** `docs/superpowers/specs/2026-12-17-one-focus-redesign-design.md` (sections "Top bar", "One helper: full window", "Greenhouse page" reach/back, "All greenhouses", footer line). Design boards: "Picked B · 1, 2, 3" on the canvas linked in the spec. Background: `docs/handover-redesign.md`.

## Global Constraints

- Gate: `scripts/check.sh` must print `all checks passed`. Kill a stale `python3 -m http.server 4173` first.
- Every click answers at once: button handlers that do async work **return their promise**; never bypass `run`, `activity`, `showBusy`.
- `renderList` redraws about once a second and holds while a press is under way (`listPressed`); keep that.
- Top bar is 44 px high, left padding 84 px (macOS traffic lights), draggable (`--wails-draggable: drag`) except on its controls.
- Colours and type only from the existing tokens in `style.css :root`; no new colours. Icons: inline stroke SVG, no emoji.
- User-facing words: "greenhouse", "helper"; no Kubernetes words. "Read again" = refresh, "Try again" = retry.
- No change to Go code or to `tiny`. If a Go binding seems needed, stop and report.
- Must keep working in the web demo and on macOS 12 (no CSS/JS newer than Safari 15: no `:has()`, no container queries, no `structuredClone`).
- Commits as the repo's configured identity, message ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Out of scope here (later phases): the dense table, runs as one row, projects rename, greenhouse page content, Add greenhouse as a page, side sheets, the feedback sweep. The list keeps today's row markup, just full width. Add greenhouse still opens today's wizard dialog.

## Review Focus

1. **No greenhouse yet (first run):** the switcher reads "Add greenhouse" and one click starts adding; the list page shows the first-run empty state, not a blank window.
2. **The selected greenhouse goes away or is unreachable:** the switcher falls back to the first one left; an unreachable one still shows its last rows and the existing "trying again…" text.
3. **A long greenhouse name or a narrow window (900 px):** the top bar does not wrap or push controls off screen; the name truncates with an ellipsis and its tooltip gives the full name.
4. **Opening a helper from search that lives in another greenhouse:** the switcher follows to that greenhouse, and Back returns to a list that shows it.
5. **Back while something is open on the helper:** a terminal/shell tab closes cleanly (`closeTerminal`), an unsent composer draft for that helper is still there when it is reopened.

---

### Task 1: Top bar and greenhouse switcher replace the rail

**Files:**
- Modify: `frontend/index.html` (the `<nav class="rail">` block, lines ~10–32, and `.list-head`)
- Modify: `frontend/src/main.js` (`renderRail` ~464–490, `pickWorkspace`, `setView` ~5963–5977, `#help` menu, `renderBadge` ~6165)
- Modify: `frontend/src/style.css` (`.app` grid lines 52–54, `.rail*` 57–70 and 1353–1362)
- Test: `frontend/e2e/app.spec.js`

**Interfaces:**
- Produces: `renderTop()` (replaces `renderRail`; every existing caller is renamed), `switcherMenu(anchor)`, DOM ids `#top` (header), `#gh-switch` (switcher button), `#gh-page` (sliders button), `#gh-menu` (the open menu, `role="menu"`), `#helpers-badge` (was `#rail-badge`). Section buttons keep `data-view="helpers|requests|map"` and get class `top-btn`; `#settings-btn`, `#help`, `#rq-badge`, `#search`, `#new-btn`, `#many-btn` keep their ids and move into `#top`.
- Consumes: `state.targets`, `state.fleets`, `workspaceTarget()`, `pickWorkspace(t)`, `needsYou`, `needsRuntimeUpdate`, `openGarden(t)`, `App.Retry`, the existing Wake action used by `gardenRow`.

- [ ] **Step 1: Write failing tests** in `app.spec.js` (new `test.describe('top bar')`):

```js
test('the rail is gone and the top bar names the greenhouse in full', async ({ page }) => {
  await open(page);                      // the spec file's existing opener
  await expect(page.locator('.rail')).toHaveCount(0);
  await expect(page.locator('#gh-switch')).toContainText(/\w{3,}/);   // a full name, not one letter
  await expect(page.locator('.rail-tile')).toHaveCount(0);
});
test('the switcher lists every greenhouse and switches the list', async ({ page }) => {
  await open(page);
  await page.click('#gh-switch');
  const items = page.locator('#gh-menu [role=menuitem][data-key]');
  await expect(items).toHaveCount(await page.evaluate(() => window.__targets().length));
  const second = items.nth(1); const name = await second.locator('.gh-name').textContent();
  await second.click();
  await expect(page.locator('#gh-menu')).toBeHidden();
  await expect(page.locator('#gh-switch')).toContainText(name);
});
test('the switcher offers Add greenhouse and All greenhouses', async ({ page }) => {
  await open(page);
  await page.click('#gh-switch');
  await expect(page.locator('#gh-menu')).toContainText('Add greenhouse');
  await expect(page.locator('#gh-menu')).toContainText('All greenhouses');
});
test('a long name does not break the top bar at 900 px', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await open(page, '?longname=1');
  const box = await page.locator('#top').boundingBox();
  expect(box.height).toBe(44);
  await expect(page.locator('#settings-btn')).toBeInViewport();
});
test('with no greenhouse the switcher starts adding one', async ({ page }) => {
  await open(page, '?empty=1');
  await expect(page.locator('#gh-switch')).toHaveText(/Add greenhouse/);
});
```

Add to `frontend/web/shim.js` what these need: `window.__targets()` returning the shim's target list, `?longname=1` (first greenhouse named "My very long greenhouse name for the office build machine"), `?empty=1` (no targets) if the shim has no equivalent yet (check for an existing first-run switch first and use it).

- [ ] **Step 2: Run** `cd frontend && npm run build:web && npx playwright test -g "top bar" --reporter=line`. Expected: all five FAIL.

- [ ] **Step 3: Markup.** Replace the rail `<nav>` with `<header class="top" id="top">` holding, in order: `#gh-switch`, `#gh-page`, the three `.top-btn[data-view]` buttons (text labels "Helpers", "Requests", "Map", with `#helpers-badge` and `#rq-badge` spans inside), a flexible drag spacer, the search label, `#many-btn`, `#new-btn`, `#settings-btn` (text "Settings"), `#help` (text "?"). Remove `.list-head` from `#list` (its controls moved). `#rail-mark` goes; put the version in the Help menu as a disabled last line "Tiny Systems <version>".

- [ ] **Step 4: CSS.** `.app { display: grid; grid-template-rows: 44px 1fr; grid-template-columns: 1fr; height: 100vh }`; body area is one cell in which `#list`, `#pane` and the page views are shown one at a time (Task 2 wires list/pane; for this task keep list and pane side by side inside a wrapper so the app still works: `<div class="body" id="body">` with today's two-column grid). `.top` per the constraints; `.top-btn[aria-current=true]` uses `--active`. `#gh-switch` max-width 280 px, name `text-overflow: ellipsis`. Delete every `.rail*` rule. `#gh-menu`: absolute under the switcher, width 400 px, `--raised` background, rows min-height 48 px.

- [ ] **Step 5: `renderTop()` and `switcherMenu(anchor)`** in `main.js`.
  - Switcher button: status dot (leaf when read, red when `fleet.error` and not a stopped local VM, hollow when asleep), full `title(t.name)`, where-text, an amber dot when any *other* greenhouse has rows that need you, chevron. With no targets: text "Add greenhouse", click runs today's add flow.
  - `#gh-page`: amber dot when `needsRuntimeUpdate(t)` or the greenhouse page would show unread notes; click `openGarden(workspaceTarget())`; `aria-current` true while that page is shown.
  - Menu rows carry `data-key`, class `gh-name` on the name, sub-line "where · awake|asleep|can't be reached · N helpers", right side "N need you" (amber) and, inline, a **Wake** button for a stopped local VM or **Try again** (`App.Retry`) for an unreachable one — both return their promise and do not close the menu until done. Current greenhouse has a check mark and `aria-current`. Footer rows: "Add greenhouse" (same action as the old "+" tile), "All greenhouses" (`state.garden = null; setView('gardens')`). Esc, outside click and choosing a row close it; arrow keys move between rows.
  - Choosing a row: `pickWorkspace(t)`; if the view is not `helpers`, stay on the current view except on a greenhouse page, where it opens that greenhouse's page instead.
  - `#helpers-badge` counts rows that need you in the **current** greenhouse only.
  - `setView`: drop the "gardens highlights settings" rule; section buttons highlight their own view; none is highlighted on `gardens`/`settings` except `#settings-btn` on `settings`.

- [ ] **Step 6: Fix the tests the move breaks.** Replace selectors in `app.spec.js` / `feedback.spec.js`: `.rail-btn[data-view=x]` → `.top-btn[data-view=x]`, `#rail-badge` → `#helpers-badge`, `.rail-tile` clicks → open `#gh-switch` and click `#gh-menu [data-key="…"]` (add a helper `switchTo(page, name)` at the top of the spec file), the "+" tile → the menu's "Add greenhouse". Delete tests that only assert rail tiles exist; keep their intent where it maps (badge counts, amber dot → on the menu row / `#gh-page`).

- [ ] **Step 7: Run** `cd frontend && npm run build:web && npx playwright test --reporter=line`. Expected: all pass.

- [ ] **Step 8: Commit** `Top bar and greenhouse switcher replace the rail`.

### Task 2: List and helper are separate full-window views

**Files:**
- Modify: `frontend/src/main.js` (`select` ~1171, `renderPane` ~1827, `tabbar` ~2031, `openChannel`, Mac pane open, the list-resize block just above `setView`, keyboard shortcuts ~3083–3115)
- Modify: `frontend/src/style.css`, `frontend/index.html` (`.list-resize`, `.list-drag`, `.pane-drag`)
- Test: `frontend/e2e/app.spec.js`, `frontend/e2e/feedback.spec.js`

**Interfaces:**
- Consumes: `#top`, `renderTop()` from Task 1.
- Produces: `state.focus` (`'list' | 'item'`, default `'list'`), `showList()` (focus list, restore scroll, `closeTerminal()`), `showItem()` (focus item), `stepHelper(dir)` (`-1 | 1`, moves through the rows the list currently shows, in list order), `nextNeedsYou()`. `#app` carries class `focus-item` while an item fills the window. Sub-bar controls: `#back` ("‹ Helpers"), `#pos` ("3 of 8"), `#prev`, `#next`, `#next-needs` ("Next that needs you · N", hidden at 0).

- [ ] **Step 1: Write failing tests:**

```js
test('the list fills the window until a helper is opened', async ({ page }) => {
  await open(page);
  await expect(page.locator('#list')).toBeVisible();
  await expect(page.locator('#pane')).toBeHidden();
  const w = await page.locator('#list').evaluate((n) => n.getBoundingClientRect().width);
  expect(w).toBeGreaterThan(await page.evaluate(() => innerWidth) - 2);
});
test('opening a helper fills the window and Back returns to the same scroll', async ({ page }) => {
  await open(page);
  await page.locator('#rows').evaluate((n) => { n.scrollTop = 40; });
  await page.locator('#rows .row').nth(2).click();
  await expect(page.locator('#pane')).toBeVisible();
  await expect(page.locator('#list')).toBeHidden();
  await page.click('#back');
  await expect(page.locator('#list')).toBeVisible();
  expect(await page.locator('#rows').evaluate((n) => n.scrollTop)).toBe(40);
});
test('previous and next walk the list order; position is shown', async ({ page }) => {
  await open(page);
  const names = await page.locator('#rows .row .name').allTextContents();
  await page.locator('#rows .row').first().click();
  await expect(page.locator('#pos')).toHaveText(`1 of ${names.length}`);
  await page.click('#next');
  await expect(page.locator('#pane .who')).toContainText(names[1].trim());
  await expect(page.locator('#prev')).toBeEnabled();
});
test('Next that needs you jumps to a waiting helper and hides at zero', async ({ page }) => {
  await open(page, '?select=s-basil');           // a helper that does not need you
  await page.click('#next-needs');
  await expect(page.locator('#pane')).toContainText(/needs|asks|Allow|Continue/i);
});
test('Esc goes back to the list, but not while a dialog or the composer has it', async ({ page }) => {
  await open(page); await page.locator('#rows .row').first().click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#list')).toBeVisible();
});
test('a helper found by search in another greenhouse moves the switcher', async ({ page }) => { /* type a name from greenhouse 2, click the hit, expect #gh-switch to name greenhouse 2, Back shows it in the list */ });
test('a draft typed in the composer survives Back and reopening', async ({ page }) => { /* type, #back, reopen same row, expect the text */ });
```

Use the real row/name/who selectors found in `rowEl` and `tabbar`; the ones above name the intent.

- [ ] **Step 2: Run** the new tests; expected FAIL.

- [ ] **Step 3: Implement.**
  - `#body` shows exactly one of `#list` / `#pane` in the helpers view: `.app.focus-item #list { display: none }`, otherwise `#pane { display: none }`. List rows area is centred with no max-width (rows stretch); remove the list-resize handle, its handlers, `setListWidth` and the `--list-w` variable.
  - `select(row)` → `showItem()`; opening a channel pane or a Mac session → `showItem()` too. `showList()` on `#back`, on a click on the Helpers section button, on Esc and ⌘[ (only when no dialog/menu is open and focus is not in an input, textarea or the terminal).
  - With no selection the pane's "Pick a helper" empty state is never shown; the first-run "Start your first helper" block moves into the list page.
  - `tabbar`: prepend `#back`; append `#pos`, `#prev`, `#next`, `#next-needs` after the … menu. Order source for stepping = the helper rows `renderList` currently shows (current greenhouse, or search results), skipping headings. `#prev`/`#next` disabled at the ends.
  - Shortcuts ⌥⌘↑/↓ → `stepHelper`, ⌘J → `nextNeedsYou`; both open the item when on the list.
  - Chat/Changes/Files content gets `max-width: 860px; margin: 0 auto` for the chat column only; Changes and Files use the full width.
  - Per-helper composer drafts: keep whatever exists; if the draft is lost on re-render today, store it in a `Map` keyed by helper key+name.

- [ ] **Step 4: Fix tests the split breaks** (tests that click a row and then read the list, or expect the pane beside the list): add helpers `openHelper(page, name)` and `back(page)` to the spec file and use them. `feedback.spec.js`: add `#back`, `#prev`, `#next`, `#next-needs`, `#gh-switch` menu rows and the inline Wake / Try again to its sweep.

- [ ] **Step 5: Run** the full Playwright suite; expected all pass.

- [ ] **Step 6: Commit** `List and helper are separate full-window views`.

### Task 3: Footer line; All greenhouses leaves Settings; greenhouse page back

**Files:**
- Modify: `frontend/index.html` (add `<footer class="foot" id="foot">`; `#gv-tabs`, `.gv-head`)
- Modify: `frontend/src/main.js` (`activity` ~237 and its tray rendering, `settingsTabs` ~503, `renderSettings` ~6121, `renderGardens` ~4824, `renderGardenPage` ~5066–5095, `openGarden`, `gardenSettings`, `renderMap` links)
- Modify: `frontend/src/style.css`
- Test: `frontend/e2e/app.spec.js`, `frontend/e2e/feedback.spec.js`

**Interfaces:**
- Consumes: `renderTop()`, `showList()`, `state.focus`.
- Produces: `renderFoot()`; `state.from` — where a page was opened from (`{view, garden, focus}`), set by `openGarden`, `gardenSettings` and "All greenhouses"; `goBack()` restores it (default: helpers list). `#foot` regions: `#foot-counts`, `#foot-others`, `#foot-work`.

- [ ] **Step 1: Write failing tests:**

```js
test('the footer line counts this greenhouse and names others that need you', async ({ page }) => {
  await open(page);
  await expect(page.locator('#foot-counts')).toHaveText(/\d+ here/);
  const other = page.locator('#foot-others button').first();
  const name = (await other.textContent()).split(':')[0];
  await other.click();
  await expect(page.locator('#gh-switch')).toContainText(name);
});
test('work under way shows in the footer line with elapsed time', async ({ page }) => {
  await open(page, '?slow=1');                 // feedback.spec's slow-backend switch
  /* start an action whose button disappears (Copy to this Mac… from the … menu) */
  await expect(page.locator('#foot-work')).toContainText(/Copy/);
  await expect(page.locator('#foot-work [aria-busy=true]')).toBeVisible();
});
test('Settings has no Greenhouses tab; All greenhouses opens from the switcher', async ({ page }) => {
  await open(page);
  await page.click('#settings-btn');
  await expect(page.locator('#settings-view')).not.toContainText('Greenhouses');
  await page.click('#gh-switch'); await page.click('#gh-menu >> text=All greenhouses');
  await expect(page.locator('#gv-rows')).toBeVisible();
});
test('the greenhouse page goes back to where it was opened from', async ({ page }) => {
  await open(page); await page.locator('#rows .row').first().click();
  await page.click('#gh-page');
  await expect(page.locator('#gp')).toBeVisible();
  await expect(page.locator('#gh-page')).toHaveAttribute('aria-current', 'true');
  await page.click('#gp .back');
  await expect(page.locator('#pane')).toBeVisible();       // back on the helper, not on a list
});
```

- [ ] **Step 2: Run**; expected FAIL.

- [ ] **Step 3: Implement.**
  - `.app` grid rows `44px 1fr 30px`. `#foot` 30 px, `--fs-1`, text `--text-2`. `#foot-counts`: "N here · N need you · N working" for the current greenhouse. `#foot-others`: one button per other greenhouse with rows that need you, text "Name: N need you", click = `pickWorkspace` + `showList()`. `#foot-work`: the activity tray's items rendered inline — spinner (`aria-busy="true"`), label, elapsed after 3 s, "N more" opening a menu with the rest; remove the floating tray element and its CSS. `activity()` keeps its signature and its 200 ms delay.
  - `settingsTabs` and `#gv-tabs` are removed; Settings renders General only. The gardens list header reads "All greenhouses" with a `.back` button (`goBack`) on its left.
  - `renderGardenPage` back button: class `back`, label "‹ Back", calls `goBack()`. `openGarden(t)` and `gardenSettings(...)` record `state.from` before switching. Rewrite the copy that says "Settings → Greenhouses → Advanced" (tooltip on the old tile, any tip text in `tips.js`) to "the greenhouse's page → Advanced".
  - Every existing `setView('gardens')` caller that meant "the list" keeps working; the top bar highlights nothing for the list and `#gh-page` for one greenhouse's page.

- [ ] **Step 4: Fix broken tests** (those that reached greenhouses through Settings; those that read the floating tray): route them through `#gh-switch` → "All greenhouses" or `#gh-page`, and read `#foot-work`.

- [ ] **Step 5: Run** the full Playwright suite; expected all pass.

- [ ] **Step 6: Commit** `Footer line, All greenhouses page, greenhouse page back`.

### Task 4: Docs, demo data and the gate

**Files:**
- Modify: `README.md` (the sections that describe the rail, the list beside the chat, Settings → Greenhouses)
- Modify: `~/Work/Current/tiny-systems/website/content/docs/fleet-screen.md` (same descriptions; do not commit `.hugo_build.lock`; commit in that repo, do not push)
- Modify: `frontend/src/tips.js` (any tip that points at the rail or at the list beside the chat)
- Modify: `CHANGELOG.md` (Unreleased: "New layout: a top bar with a greenhouse switcher replaces the icon strip; the helper list and a helper each fill the window.")

- [ ] **Step 1:** Update the four files; describe what the user sees, in the docs' existing voice.
- [ ] **Step 2:** `pkill -f "http.server 4173" || true; scripts/check.sh`. Expected last line: `all checks passed`. Fix what fails.
- [ ] **Step 3: Commit** `Docs for the top bar and one-focus layout`.
