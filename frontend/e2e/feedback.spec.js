import { test, expect } from '@playwright/test';

// The feedback sweep: on every screen, every button is clicked while the
// backend is slow, and the page must say it's working for as long as the
// work the click started is running — through the list's redraws too.
// A click whose work runs unannounced, or a second click that starts the
// same work again, fails here, named by screen and button.

test.describe.configure({ mode: 'parallel' });
test.use({ actionTimeout: 10000 });

const SLOW = 3200; // longer than a list redraw (2.5 s), so busy must survive one
// Reads the window repeats on its own clock; a click can't own them.
const POLL = new Set(['Fleet', 'Health', 'Monitor', 'Plans', 'Channels', 'Targets', 'Gardens', 'SetBadge', 'Local',
  'PhoneStatus', 'CheckUpdate', 'Updater', 'Runs', 'KeepGoing', 'Queue', 'Schedules', 'Suggestion', 'Version', 'GetSettings',
  'Startup', 'DemoSelect', 'MacSessions', 'Presets', 'Seen', 'ReadShown', 'Notify', 'TailnetStatus', 'Requests']);
// What counts as saying so: anything marked busy, a spinner, a skeleton.
// Toggles whose button shows its new state at once (the microphone is on
// the moment you press it); the native call behind them isn't waited on.
const TOGGLES = new Set(['StartDictation', 'StopDictation']);
const BUSY = '[aria-busy=true], .busy, .spin, .spinner, .skel, [role=progressbar], progress';

const openSettings = (page) => page.locator('.top-btn[data-view=settings]').click();
const openGreenhouses = async (page) => {
  await page.locator('#gh-switch').click();
  await page.locator('#gh-menu').getByRole('menuitem', { name: 'All greenhouses' }).click();
};
const openGarden = async (page, tab) => {
  await openGreenhouses(page);
  await page.locator('.gv-row .glink').first().click();
  await expect(page.locator('#gp')).toBeVisible();
  if (tab) await page.locator('#gh-bar').getByRole('tab', { name: tab }).click();
};

const SCREENS = [
  // The list: its filter row, and each row's in-row answer (a question's
  // options, Allow <site> for a helper whose error names it, Wake up,
  // Resume), the second once the greenhouse's refusals are read.
  { name: 'list', url: '/?ivyhost=registry.yarnpkg.com', open: (p) => p.locator('#rows .row-act', { hasText: 'Allow registry.yarnpkg.com' }).waitFor(), scope: '.list' },
  { name: 'top bar', url: '/', scope: '#top' },
  // The greenhouse bar: Helpers, Requests, the page's tabs, Read again, New.
  { name: 'greenhouse bar', url: '/', scope: '#gh-bar' },
  // The footer line: another greenhouse that needs you is a button.
  // (fresh: it switches greenhouse, kept across reloads; each click starts from the demo one again)
  { name: 'footer line', url: '/?second=1', fresh: true, open: async (p) => { await p.locator('#gh-switch').click(); await p.locator('#gh-menu [role=menuitem][data-key]', { hasText: 'Office' }).click(); await p.locator('#foot-others button').first().waitFor(); }, scope: '#foot' },
  { name: 'switcher', url: '/?second=1', open: (p) => p.locator('#gh-switch').click(), scope: '#gh-menu' },
  { name: 'switcher asleep', url: '/?asleep=1', open: async (p) => { await p.locator('#gh-switch .gh-dot.asleep').waitFor(); await p.locator('#gh-switch').click(); }, scope: '#gh-menu' },
  // The open helper's sub-bar: back to the list, its place, Next that needs you.
  { name: 'helper sub-bar', url: '/?select=s-sorrel', scope: '.tabbar', pick: '#back:visible, #prev:visible:enabled, #next:visible:enabled, #next-needs:visible' },
  // Each greenhouse row of the switcher, and its inline Try again.
  // (fresh: a row picks its greenhouse, kept across reloads; each click starts from the first again)
  { name: 'switcher rows', url: '/?second=1', fresh: true, open: (p) => p.locator('#gh-switch').click(), scope: '#gh-menu', pick: '[role=menuitem]:visible' },
  { name: 'switcher unreachable', url: '/', open: async (p) => { await p.evaluate(() => window.__unreachable()); await p.locator('#gh-switch .gh-dot.bad').waitFor(); await p.locator('#gh-switch').click(); }, scope: '#gh-menu' },
  { name: 'helper asking', url: '/?select=s-fern', scope: '#pane' },
  { name: 'helper waiting', url: '/?select=s-sorrel', scope: '#pane' },
  { name: 'helper changes', url: '/?select=s-sorrel', open: (p) => p.locator('.tabbar').getByText('Changes', { exact: true }).click(), scope: '#pane' },
  { name: 'helper files', url: '/?select=s-sorrel', open: (p) => p.locator('.tabbar').getByText('Files', { exact: true }).click(), scope: '#pane' },
  { name: 'helper menu', url: '/?select=s-sorrel', open: (p) => p.locator('.tabbar .icon-btn[aria-label=More]').click(), scope: '#menu' },
  { name: 'new menu', url: '/', open: (p) => p.locator('#new-btn').click(), scope: '#menu' },
  { name: 'new helper', url: '/', open: async (p) => { await p.locator('#new-btn').click(); await p.locator('#menu').getByRole('button', { name: 'New helper' }).click(); }, scope: '#new-dialog' },
  { name: 'settings', url: '/', open: (p) => openSettings(p), scope: '#settings-view' },
  { name: 'greenhouses', url: '/', open: (p) => openGreenhouses(p), scope: '#gv-list' },
  { name: 'greenhouses asleep', url: '/?asleep=1', open: (p) => openGreenhouses(p), scope: '#gv-list' },
  { name: 'greenhouse', url: '/', open: (p) => openGarden(p), scope: '#gp' },
  { name: 'greenhouse sign-ins', url: '/', open: (p) => openGarden(p, 'Sign-ins'), scope: '#gp' },
  { name: 'greenhouse people', url: '/', open: (p) => openGarden(p, 'People'), scope: '#gp' },
  { name: 'greenhouse internet', url: '/', open: (p) => openGarden(p, 'Internet'), scope: '#gp' },
  { name: 'greenhouse advanced', url: '/', open: (p) => openGarden(p, 'Advanced'), scope: '#gp' },
  // A run's own page: voting, and finished (its Clean up finished seats).
  { name: 'run', url: '/', open: (p) => p.locator('#rows .row.run[data-run$="/s-council"]').click(), scope: '#pane' },
  { name: 'finished run', url: '/', open: (p) => p.locator('#rows .row.run[data-run$="/s-panel"]').click(), scope: '#pane' },
  // The runs couldn't be read: the filter row says so, with Try again.
  { name: 'runs unread', url: '/?runs=fail', open: (p) => p.locator('#runs-note').waitFor(), scope: '#filters' },
  { name: 'map', url: '/', open: (p) => p.locator('.top-btn[data-view=map]').click(), scope: '#map-view' },
  { name: 'requests', url: '/', open: (p) => p.locator('.top-btn[data-view=requests]').click(), scope: '#requests-view' },
  { name: 'request', url: '/', open: async (p) => { await p.locator('.top-btn[data-view=requests]').click(); await p.locator('.rq-row').first().click(); await p.locator('.rq-thread .ask-card.draft').waitFor(); }, scope: '#requests-view' },
  { name: 'helper with a draft', url: '/?select=s-basil', open: (p) => p.locator('#pane-body .ask-card.draft').waitFor(), scope: '#pane' },
  { name: 'draft edit', url: '/?select=s-basil', open: async (p) => { await p.locator('#pane-body .ask-card.draft').getByRole('button', { name: 'Edit…' }).click(); }, scope: 'dialog[open]' },
  // A project's page, from its chip's Brief.
  { name: 'project', url: '/', open: async (p) => { await p.locator('#filters .chip[data-project="website"]').click(); await p.locator('#filter-brief').click(); }, scope: '#project-view' },
  { name: 'notifications', url: '/', open: async (p) => { await openGreenhouses(p); await p.locator('.notif-btn').first().click(); }, scope: '#notif-pop' },
  { name: 'help menu', url: '/', open: (p) => p.locator('#help').click(), scope: '#menu' },
  { name: 'add greenhouse', url: '/', open: async (p) => { await openGreenhouses(p); await p.locator('#add-garden').click(); }, scope: '#add-view' },
  // The page with This Mac chosen and a name typed: Create greenhouse starts a (pretend) setup.
  { name: 'add greenhouse details', url: '/?setup=ok', open: async (p) => { await openGreenhouses(p); await p.locator('#add-garden').click(); await p.locator('#add-where .add-place').first().click(); await p.locator('#add-details input[name=name]').fill('Studio'); }, scope: '#add-view' },
  // Each dialog the helper's … menu opens.
  ...['Rename…', 'Open for collaboration…', 'Move to project…', 'Restart…', 'Change size…', 'Schedule a message…', 'MCP servers…', 'Send to another helper…', 'Copy to another greenhouse…'].map((item) => ({
    name: `dialog ${item}`, url: '/?select=s-sorrel&second=1',
    open: async (p) => { await p.locator('.tabbar .icon-btn[aria-label=More]').click(); await p.locator('#menu').getByRole('button', { name: item }).click(); },
    scope: 'dialog[open]',
  })),
];

// Buttons that leave the app or only move focus; nothing to wait for.
const SKIP = /^(Read more|Got it|Close|Cancel)$/;

async function buttons(page, s) {
  await page.goto(s.url);
  if (!s.url.includes('asleep')) await page.locator('#rows .row:not(.skel)').first().waitFor({ state: 'attached' });
  if (s.open) await s.open(page);
  const scope = page.locator(s.scope).first();
  await scope.waitFor({ timeout: 10000 });
  return scope.locator(s.pick || 'button:visible:enabled');
}

for (const s of SCREENS) {
  test(`feedback: ${s.name}`, async ({ page }) => {
    test.setTimeout(6 * 60e3);
    if (s.fresh) await page.addInitScript(() => localStorage.removeItem('workspace'));
    const all = await buttons(page, s);
    const n = await all.count();
    const labels = [];
    for (let i = 0; i < n; i++) {
      const b = all.nth(i);
      labels.push(((await b.getAttribute('aria-label')) || (await b.textContent()) || (await b.getAttribute('title')) || '').trim().replace(/\s+/g, ' ').slice(0, 40));
    }
    const bad = [];
    for (let i = 0; i < n; i++) {
      const label = labels[i];
      if (SKIP.test(label)) continue;
      const list = await buttons(page, s);
      if ((await list.count()) <= i) continue;
      // The element itself, not a locator: a second click must land on the
      // same button even if the page has rebuilt around it.
      const b = await list.nth(i).elementHandle();
      const t0 = await page.evaluate((ms) => { window.__slow = ms; return performance.now(); }, SLOW);
      await b.click({ noWaitAfter: true, timeout: 2000 }).catch(() => {});
      // A second click a moment later: it must not start the work again.
      await page.waitForTimeout(60);
      if (await b.evaluate((e) => e.isConnected).catch(() => false)) await b.click({ noWaitAfter: true, timeout: 300 }).catch(() => {});
      const silent = [];
      for (const at of [400, 1500, 2900]) {
        await page.waitForTimeout(at - (await page.evaluate((t) => performance.now() - t, t0)));
        const r = await page.evaluate(({ t0, poll, toggles, busy }) => {
          const mine = window.__calls.filter((c) => c.start >= t0 && c.start <= t0 + 250 && !poll.includes(c.name) && !toggles.includes(c.name));
          const now = performance.now();
          const pending = mine.filter((c) => !c.end && now - c.start > 250).map((c) => c.name);
          const shown = [...document.querySelectorAll(busy)].some((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
          const counts = {};
          for (const c of mine) counts[c.name] = (counts[c.name] || 0) + 1;
          return { pending, shown, twice: Object.keys(counts).filter((k) => counts[k] > 1) };
        }, { t0, poll: [...POLL], toggles: [...TOGGLES], busy: BUSY });
        if (r.pending.length && !r.shown) silent.push(`${at}ms (${r.pending.join(',')})`);
        if (r.twice.length && at === 400) bad.push(`"${label}": second click ran ${r.twice.join(',')} again`);
      }
      if (silent.length) bad.push(`"${label}": nothing says it's working at ${silent.join(', ')}`);
      await page.evaluate(() => { window.__slow = 0; });
    }
    console.log(`SWEEP ${s.name}: ${n} buttons, ${bad.length} bad\n` + bad.map((b) => `  - ${b}`).join('\n'));
    expect(bad, `${s.name}: ${n} buttons`).toEqual([]);
  });
}
