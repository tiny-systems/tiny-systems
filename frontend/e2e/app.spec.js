import { test, expect } from '@playwright/test';

// Every New button opens a menu: a helper or a run.
async function pickNew(page, button, what = 'New helper') {
  await button.click();
  await page.locator('#menu').getByRole('button', { name: what }).click();
}

// The assistant's screen, the shell and monitoring open from the helper's … menu.
async function openView(page, name) {
  await page.locator('.tabbar .icon-btn[aria-label=More]').click();
  await page.locator('#menu').getByRole('button', { name }).click();
}

// The greenhouse switcher in the top bar: open it, choose one by name.
async function switchTo(page, name) {
  await page.locator('#gh-switch').click();
  await page.locator('#gh-menu [role=menuitem][data-key]', { has: page.locator('.gh-name', { hasText: name }) }).click();
  await expect(page.locator('#gh-menu')).toBeHidden();
}

// The list and one helper are separate full-window views: open a helper
// by its name in the list, and go back to the list.
async function openHelper(page, name) {
  await page.locator('#rows .row', { has: page.locator('.rn', { hasText: name }) }).first().click();
  await expect(page.locator('#pane')).toBeVisible();
}
async function back(page) {
  await page.locator('#back').click();
  await expect(page.locator('#list')).toBeVisible();
}

// The helpers list, from anywhere: the greenhouse bar's Helpers, or, from
// a page about every greenhouse (where that bar is hidden), the greenhouse
// on show chosen again in the switcher.
async function toHelpers(page) {
  const helpers = page.locator('#gh-bar .top-btn[data-view=helpers]');
  if (await helpers.isVisible()) { await helpers.click(); return; }
  await page.locator('#gh-switch').click();
  await page.locator('#gh-menu [role=menuitem][aria-current=true]').click();
  await expect(page.locator('#gh-menu')).toBeHidden();
}

// All greenhouses opens from the switcher.
async function openGreenhouses(page) {
  await page.locator('#gh-switch').click();
  await page.locator('#gh-menu').getByRole('menuitem', { name: 'All greenhouses' }).click();
  await expect(page.locator('#gv-list')).toBeVisible();
}

test('the list shows the demo greenhouse, helpers that need you first', async ({ page }) => {
  await page.goto('/');
  const rows = page.locator('#rows .row');
  await expect(rows).toHaveCount(11);
  // Helpers that need you come first (each with the helpers it started),
  // in the whole list and in a project.
  // Basil waits on you for a request draft; Rue and Fern ask a question
  // (newest first).
  const ids = await rows.evaluateAll((rs) => rs.map((r) => (r.dataset.id || r.dataset.run).split('/').pop()));
  expect(ids.slice(0, 4)).toEqual(['s-basil', 's-sorrel', 's-rue', 's-fern']);
  await expect(rows.filter({ hasText: 'time zone' }).locator('.st')).toHaveText('Needs you');
  await page.locator('#filters .chip[data-project="website"]').click();
  await expect(rows).toHaveCount(2);
  await expect(rows.first().locator('.st')).toHaveText('Needs you');
  await page.locator('#filters .chip[data-project=""]').click();
  await expect(rows).toHaveCount(11);
  // A helper someone started stays under it.
  const names = await rows.locator('.rn').allTextContents();
  expect(names.findIndex((n) => n.startsWith('Welcome email link check'))).toBe(names.findIndex((n) => n.startsWith('Welcome email draft')) + 1);
});

test('answering a question with an option', async ({ page }) => {
  await page.goto('/?select=s-fern');
  const card = page.locator('.ask-card').first();
  await expect(card).toContainText('Pick one');
  await card.getByRole('button', { name: 'Pin to UTC' }).click();
  await expect(page.locator('.ask-card.answered')).toContainText('You answered Pin to UTC');
  // Still waiting: Rue's port and Basil's request draft.
  await expect(page.locator('#helpers-badge')).toHaveText('2');
  await expect(page.locator('#pane-body')).toContainText('Got it', { timeout: 5000 });
});

test('an open question ends the chat even when asked long ago', async ({ page }) => {
  await page.goto('/?select=s-fern');
  await expect(page.locator('.ask-card')).toContainText('Pick one');
  const last = page.locator('.chat-inner > .text.indent').last();
  await expect(last.locator('.ask-card')).toHaveCount(1);
});

test('monitoring names the model and its effort, and changes the effort', async ({ page }) => {
  await page.goto('/?select=s-basil');
  await openView(page, 'Monitoring');
  const m = page.locator('.monitor');
  await expect(m.locator('.mon-model')).toHaveText('Sonnet 5.5');
  await expect(m.locator('.mon-effort button[aria-pressed=true]')).toHaveText('high');
  await m.locator('.mon-effort button', { hasText: 'xhigh' }).click();
  await expect(page.locator('.toast').last()).toContainText(/xhigh effort|Not available/);
});

test('the × in search clears it and shows every helper again', async ({ page }) => {
  await page.goto('/');
  const x = page.locator('#search-clear');
  await expect(x).toBeHidden();
  await page.locator('#search').fill('welcome');
  await expect(x).toBeVisible();
  await x.click();
  await expect(page.locator('#search')).toHaveValue('');
  await expect(x).toBeHidden();
  await expect(page.locator('#rows .row')).toHaveCount(11);
  await page.locator('#search').fill('fern');
  await page.locator('#search').press('Escape');
  await expect(page.locator('#search')).toHaveValue('');
});

test('an image in Changes shows as a picture', async ({ page }) => {
  await page.goto('/?select=s-basil');
  await page.getByRole('button', { name: 'Changes' }).click();
  const row = page.locator('.ch-file', { hasText: 'header.png' });
  await expect(row.locator('.ch-size')).toHaveText('image');
  await row.click();
  await expect(page.locator('.ch-image img')).toBeVisible();
  await expect(page.locator('.ch-cap')).toContainText(/\d+ × \d+/);
});

test('files show folder sizes and the total', async ({ page }) => {
  await page.goto('/?select=s-basil');
  await page.locator('.tabbar .seg button', { hasText: 'Files' }).click();
  await expect(page.locator('.fl-total')).toContainText('in total');
  await expect(page.locator('.fl-total')).toContainText('.git');
  await expect(page.locator('.fl-row.dir', { hasText: 'emails' }).locator('.fl-size')).not.toHaveText('');
});

test('an answer you gave shows as your answer under its question', async ({ page }) => {
  await page.goto('/?select=s-basil');
  const a = page.locator('.msg-you.answered');
  await expect(a.locator('.ans-a')).toHaveText('From the team');
  await expect(a.locator('.ans-q')).toContainText('from the team or from you');
  await expect(page.locator('#pane-body')).not.toContainText('q-b1');
});

test('a Markdown file it showed opens rendered', async ({ page }) => {
  await page.goto('/?select=s-basil');
  const chip = page.locator('.shown-file', { hasText: 'welcome.md' });
  await chip.getByRole('button', { name: 'Open' }).click();
  const md = page.locator('#viewer-md');
  await expect(md).toBeVisible();
  await expect(md.locator('.h').first()).toHaveText('Welcome aboard');
});

test('sending a message', async ({ page }) => {
  await page.goto('/?select=s-basil');
  const box = page.getByPlaceholder('Message Welcome email draft');
  await box.fill('Keep it friendly');
  await box.press('Enter');
  await expect(page.locator('#pane-body')).toContainText('Keep it friendly');
  await expect(page.locator('#pane-body')).toContainText('Noted', { timeout: 5000 });
});

test('starting a new helper', async ({ page }) => {
  await page.goto('/');
  await pickNew(page, page.locator('#new-btn'));
  await page.locator('#new-form textarea[name=task]').fill('Tidy the README');
  await page.getByRole('button', { name: 'Start helper' }).click();
  await expect(page.locator('#rows .row')).toHaveCount(12);
  await expect(page.locator('#rows')).toContainText('Tidy the README');
});

test('the terminal opens and echoes typing', async ({ page }) => {
  await page.goto('/?select=s-basil');
  await openView(page, /screen$/);
  await expect(page.locator('.xterm')).toContainText('Welcome to Claude Code', { timeout: 5000 });
  await page.locator('.xterm').click();
  await page.keyboard.type('hello');
  await page.keyboard.press('Enter');
  await expect(page.locator('.xterm')).toContainText('hello', { timeout: 5000 });
});

test('adding a greenhouse signs in with the Claude account when there is none to copy', async ({ page }) => {
  await page.goto('/');
  await openGreenhouses(page);
  await page.locator('#add-garden').click();
  await page.locator('#add-where .add-place').first().click();
  await expect(page.locator('select[name=copyFrom]')).toHaveValue('account');
  await expect(page.locator('input[name=token]')).toBeHidden();
  await page.locator('select[name=copyFrom]').selectOption('paste');
  await expect(page.locator('input[name=token]')).toBeVisible();
  await page.locator('select[name=copyFrom]').selectOption('');
  await expect(page.locator('input[name=token]')).toBeHidden();
});

test('settings: Tailscale signs the app in to the tailnet and out again', async ({ page }) => {
  await page.goto('/');
  await page.locator('#settings-btn').click();
  const ts = page.locator('#sv .sv-card', { has: page.getByRole('heading', { name: 'Tailscale' }) });
  await expect(ts).toContainText('without the Tailscale app');
  await expect(ts.locator('.ts-status')).toHaveText('Not signed in');
  const signIn = ts.getByRole('button', { name: 'Sign in' });
  await signIn.click();
  // Signing in takes a while (the browser): the button says it's working.
  await expect(signIn).toHaveAttribute('aria-busy', 'true');
  await expect(ts.locator('.ts-status')).toHaveText('Connected to example.ts.net as tiny-systems-demo (100.100.7.7)');
  await expect(page.locator('#toast')).toContainText('On your tailnet');
  await ts.getByRole('button', { name: 'Sign out' }).click();
  await expect(ts.locator('.ts-status')).toHaveText('Not signed in');
  await expect(ts.getByRole('button', { name: 'Sign in' })).toBeVisible();
});

test('adding a greenhouse over SSH can join it to the tailnet', async ({ page }) => {
  await page.goto('/');
  await openGreenhouses(page);
  await page.locator('#add-garden').click();
  await page.locator('#add-where .add-place').nth(1).click();
  await page.locator('#add-details details.advanced summary').click();
  const key = page.locator('input[name=tailscaleAuthKey]');
  await expect(key).toBeVisible();
  await expect(key).toHaveAttribute('type', 'password');
  await expect(page.locator('a[href="https://login.tailscale.com/admin/settings/keys"]')).toBeVisible();
});

test('settings open from the top bar, not the help menu', async ({ page }) => {
  await page.goto('/');
  await page.locator('#help').click();
  await expect(page.locator('#menu')).not.toContainText('Settings');
  await page.locator('#search').click(); // closes the menu
  await expect(page.locator('#menu')).toBeHidden();
  await page.locator('#settings-btn').click();
  // A page of its own, not a window: the helper list makes way for it.
  const sv = page.locator('#settings-view');
  await expect(sv).toBeVisible();
  await expect(page.locator('#list')).toBeHidden();
  await expect(page.locator('#settings-btn')).toHaveAttribute('aria-current', 'true');
  await expect(sv).toContainText('Start this Mac’s greenhouses');
  await expect(sv.locator('input[name=startVMs]')).toBeChecked();
  // A switch saves the moment it changes.
  await sv.locator('input[name=openAtLogin]').click();
  await expect(page.locator('#toast')).toContainText('Saved');
  await toHelpers(page);
  await expect(sv).toBeHidden();
  await expect(page.locator('#list')).toBeVisible();
});

test('a dialog closes from the dimmed area, asking first when something was typed', async ({ page }) => {
  await page.goto('/');
  const dlg = page.locator('#new-dialog');
  const confirm = page.locator('#confirm-dialog');
  // Empty: a click outside closes it straight away.
  await pickNew(page, page.locator('#new-btn'));
  await expect(dlg).toBeVisible();
  await page.mouse.click(8, 8);
  await expect(dlg).toBeHidden();
  // Typed: it asks; Keep editing keeps the text, Discard closes.
  await pickNew(page, page.locator('#new-btn'));
  await dlg.locator('textarea[name=task]').fill('Tidy the README');
  await page.mouse.click(8, 8);
  await expect(confirm).toContainText('Discard what you entered?');
  await confirm.getByRole('button', { name: 'Keep editing' }).click();
  await expect(dlg.locator('textarea[name=task]')).toHaveValue('Tidy the README');
  await page.keyboard.press('Escape');
  await confirm.getByRole('button', { name: 'Discard' }).click();
  await expect(dlg).toBeHidden();
});

test('a new helper shows its startup step', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#rows .row').first()).toBeVisible();
  // No + of its own in the list: New is in the top bar.
  await expect(page.locator('#list .gadd')).toHaveCount(0);
  await pickNew(page, page.locator('#new-btn'));
  await expect(page.locator('#new-dialog')).toBeVisible();
  await page.locator('#new-form textarea[name=task]').fill('Tidy the README');
  await page.getByRole('button', { name: 'Start helper' }).click();
  await expect(page.locator('#pane .startup .su-step.is-now')).toContainText(/waiting for a machine/i);
});

test('a file the helper showed appears in the chat and opens large', async ({ page }) => {
  await page.goto('/');
  await page.locator('#rows .row', { hasText: 'Monday checkout test failure' }).click();
  const shot = page.locator('#pane .shown-img img');
  await expect(shot).toBeVisible();
  await shot.click();
  await expect(page.locator('#viewer')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#viewer')).toBeHidden();
});

test('the Changes tab lists what the helper changed and shows each diff', async ({ page }) => {
  await page.goto('/?select=s-fern');
  await page.getByRole('button', { name: 'Changes' }).click();
  await expect(page.locator('.ch-branch')).toHaveText('fix/monday-checkout');
  await expect(page.locator('.ch-file')).toHaveCount(3);
  await expect(page.locator('.diff')).toContainText('previousBusinessDay(now time.Time)');
  await page.locator('.ch-file').filter({ hasText: 'total_test.go' }).click();
  await expect(page.locator('.diff .dl.add')).toContainText(['A fixed Monday']);
  await expect(page.locator('.ch-file[aria-current=true]')).toContainText('total_test.go');
});

test('a permission request says what it does, and Allow carries it out', async ({ page }) => {
  await page.goto('/?select=s-rue');
  const card = page.locator('.ask-card.action');
  await expect(card).toContainText('Open port 5173');
  await card.getByRole('button', { name: 'Allow' }).click();
  await expect(page.locator('.ask-card.action.answered')).toContainText('You allowed it');
});

// "Code" is a helper's repository or folder; "project" is only the group.
test('a helper\'s code is called Code, not project, in Files and a permission request', async ({ page }) => {
  await page.goto('/?select=s-basil');
  await page.getByRole('button', { name: 'Files', exact: true }).click();
  const files = page.locator('.files');
  await expect(files.locator('.fl-head .seg button').first()).toHaveText('Code');
  await expect(files.locator('.fl-head .seg button').first()).toHaveAttribute('aria-pressed', 'true');
  await expect(files.locator('.fl-head')).not.toContainText(/project/i);
  await files.getByRole('button', { name: /emails/ }).click();
  await expect(files.locator('.fl-crumbs')).toContainText('Code/emails');
  await expect(files.locator('.fl-crumbs')).not.toContainText(/project/i);
  await expect(page.getByRole('button', { name: 'Files', exact: true })).toHaveAttribute('title', /code/);
  await expect(page.getByRole('button', { name: 'Files', exact: true })).not.toHaveAttribute('title', /project/i);

  await page.goto('/?select=s-rue&spawnask=1');
  const card = page.locator('.ask-card.action');
  await expect(card).toContainText('Start another helper');
  const dts = card.locator('.act-params dt');
  await expect(dts).toContainText(['Task', 'Code']);
  await expect(card.locator('.act-params')).toContainText('https://github.com/demo/pricing-site');
  await expect(card.locator('.act-params')).not.toContainText(/project/i);
});

test('the shell tab opens a plain shell', async ({ page }) => {
  await page.goto('/?select=s-basil');
  await openView(page, 'Shell');
  await expect(page.locator('.xterm')).toContainText('A shell on the helper', { timeout: 5000 });
  await page.getByRole('button', { name: 'Chat' }).click();
  await expect(page.locator('.composer .attach')).toBeVisible();
});

test('new helper options are under Advanced', async ({ page }) => {
  await page.goto('/');
  await pickNew(page, page.locator('#new-btn'));
  await page.locator('#new-form summary').click();
  await page.locator('#new-form input[name=cpu]').fill('2');
  await page.locator('#new-form input[name=memory]').fill('4');
  await page.locator('#new-form select[name=sandbox]').selectOption('gvisor');
  await page.getByRole('button', { name: 'Start helper' }).click();
  await expect(page.locator('#rows .row')).toHaveCount(12);
});

test('a helper started by another sits under it and folds away', async ({ page }) => {
  await page.goto('/?select=s-sorrel');
  await expect(page.locator('.tabbar .parent-link')).toContainText('started by Welcome email draft');
  await back(page);
  await expect(page.locator('#rows .row.child')).toHaveCount(1);
  await page.locator('#rows .row .kids').click();
  await expect(page.locator('#rows .row.child')).toHaveCount(0);
  await page.locator('#rows .row .kids').click();
  await expect(page.locator('#rows .row.child')).toHaveCount(1);
});

test('one message to several helpers', async ({ page }) => {
  await page.goto('/?select=s-basil');
  await page.locator('#many-btn').click();
  await page.locator('#wizard textarea').fill('Demo at 10');
  await page.locator('#wizard .many-list input').nth(1).uncheck();
  const send = page.locator('#wizard button[type=submit]');
  await expect(send).toHaveText(/Send to \d+/);
  await send.click();
  await expect(page.locator('#toast')).toContainText('Sent to');
  await expect(page.locator('#pane-body')).toContainText('Demo at 10');
});

test('a note passes from one helper to another', async ({ page }) => {
  await page.goto('/?select=s-fern');
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Send to another helper…' }).click();
  await page.locator('#wizard select').selectOption({ label: 'Welcome email draft · Greenhouse' });
  await page.locator('#wizard textarea').fill('the fix is in clock.go');
  await page.locator('#wizard button[type=submit]').click();
  await expect(page.locator('#toast')).toContainText('Sent to Welcome email draft');
  await back(page);
  await page.locator('#rows .row').filter({ hasText: 'Welcome email draft' }).click();
  await expect(page.locator('#pane-body')).toContainText('From s-fern: the fix is in clock.go');
});

test('a resting helper says messages wait for it', async ({ page }) => {
  await page.goto('/?select=s-sage');
  await expect(page.locator('.resting')).toContainText('is resting');
});

test('New helper can take a folder from this Mac instead of git', async ({ page }) => {
  await page.goto('/');
  await pickNew(page, page.locator('#new-btn'));
  await page.getByRole('button', { name: 'Folder on this Mac' }).click();
  await expect(page.locator('#new-repo')).toBeHidden();
  await expect(page.locator('#new-folder')).toBeVisible();
  await page.getByRole('button', { name: 'From git' }).click();
  await expect(page.locator('#new-repo')).toBeVisible();
});

test('greenhouse settings: the allow-list, a refused site and the key', async ({ page }) => {
  await page.goto('/');
  await openGreenhouses(page);
  // Notes fold into one (i) per garden row; the list opens in a window.
  await expect(page.locator('.gv-row .gv-note')).toHaveCount(0);
  // The (i) never shifts a row's columns, and the buttons still fit.
  const layout = await page.locator('.gv-row:has(.notif-btn)').first().evaluate((r) => {
    const at = () => [...r.children].map((c) => Math.round(c.getBoundingClientRect().left)).join(',');
    const a = r.querySelector('.gv-actions');
    const tips = r.querySelector('.notif-btn');
    const fits = a.scrollWidth <= a.clientWidth;
    const withTips = at();
    tips.style.display = 'none';
    const without = at();
    tips.style.display = '';
    return { same: withTips === without, fits };
  });
  expect(layout).toEqual({ same: true, fits: true });
  // Notifications: a bell with an unread count; opening the list reads them.
  const bell = page.locator('.notif-btn').first();
  await expect(bell.locator('.notif-n')).toBeVisible();
  await bell.click();
  const tips = page.locator('#notif-pop .notif-list');
  await expect(tips.locator('.notif.new')).not.toHaveCount(0);
  await expect(bell.locator('.notif-n')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#notif-pop')).toBeHidden();
  await page.reload();
  await openGreenhouses(page);
  await expect(page.locator('.notif-btn').first().locator('.notif-n')).toHaveCount(0);
  await page.locator('.notif-btn').first().click();
  await expect(tips.locator('.notif.new')).toHaveCount(0);
  await expect(tips.locator('.gv-note').filter({ hasText: 'turned away from 2 sites' })).toBeVisible();
  await tips.locator('.gv-note').filter({ hasText: 'turned away' }).getByRole('button', { name: 'Review' }).click();
  await expect(page.locator('#notif-pop')).toBeHidden();
  const gp = page.locator('#gp');
  await expect(page.locator('#gh-bar').getByRole('tab', { name: 'Internet' })).toHaveAttribute('aria-selected', 'true');
  // A settings tab carries no notices; Overview lists them.
  await expect(gp.locator('.gp-look')).toHaveCount(0);
  await expect(gp.getByRole('button', { name: 'Sites you allow' })).toHaveAttribute('aria-pressed', 'true');
  await expect(gp.locator('.gs-hosts')).toContainText('github.com');
  await gp.locator('.gs-refused li').filter({ hasText: 'registry.yarnpkg.com' }).getByRole('button', { name: 'Allow' }).click();
  await expect(gp.locator('.gs-hosts')).toContainText('registry.yarnpkg.com');
  await expect(gp.locator('.gs-refused')).not.toContainText('registry.yarnpkg.com');
  // A turned-away site goes in by the one-site check; only typing uses the wider one.
  const allowCalls = () => page.evaluate(() => ['AllowSite', 'AllowHost'].map((n) => window.__calls.filter((c) => c.name === n).length));
  expect(await allowCalls()).toEqual([1, 0]);
  await gp.getByRole('button', { name: 'Remove github.com' }).click();
  await expect(gp.locator('.gs-hosts')).not.toContainText('github.com');
  await gp.getByLabel('Site to allow').fill('https://bad.example/x');
  await gp.getByRole('button', { name: 'Allow', exact: true }).first().click();
  await expect(page.locator('#toast')).toContainText('like example.com');
  // Typed by hand, a whole top-level name is refused in plain words.
  await gp.getByLabel('Site to allow').fill('.com');
  await gp.getByRole('button', { name: 'Allow', exact: true }).first().click();
  await expect(page.locator('#toast')).toContainText('That would open every site ending in .com. Name a site or a company’s domain instead.');
  await expect(gp.locator('.gs-hosts li span', { hasText: /^\.com$/ })).toHaveCount(0);
  expect(await allowCalls()).toEqual([1, 2]);
  // A company's domain with its subdomains is still fine.
  await gp.getByLabel('Site to allow').fill('.example.com');
  await gp.getByRole('button', { name: 'Allow', exact: true }).first().click();
  await expect(gp.locator('.gs-hosts')).toContainText('.example.com');
  // The key lives in the filter, so leaving the allow-list is refused.
  await gp.getByRole('button', { name: 'Web only' }).click();
  await expect(page.locator('#toast')).toContainText('turn the gateway off first');
  await page.locator('#gh-bar').getByRole('tab', { name: 'Advanced' }).click();
  await gp.getByRole('button', { name: 'Give helpers the key again' }).click();
  await expect(gp).toContainText('Off. Each Claude helper holds the key');
  // Federation setup reads what the Console needs from the greenhouse:
  // a cluster only on this network goes in as Custom OIDC, keys pasted.
  await gp.getByText('Set up federation').click();
  const steps = gp.locator('.gs-fed-steps');
  await expect(steps).toContainText('choose Custom OIDC');
  await expect(steps.locator('.gs-fed-val', { hasText: 'Subject' })).toContainText('system:serviceaccount:tiny:tiny-session');
  await page.evaluate(() => { navigator.clipboard.writeText = async (v) => { window.__copied = v; }; });
  await steps.getByRole('button', { name: 'Copy keys' }).click();
  await expect(page.locator('#toast')).toContainText('Signing keys copied');
  const keys = await page.evaluate(() => JSON.parse(window.__copied));
  expect(Array.isArray(keys) && keys[0].kty).toBe('RSA');
  await page.locator('#gh-bar').getByRole('tab', { name: 'Sign-ins' }).click();
  await expect(gp.locator('.as-card[data-agent=claude]')).toContainText('With your Claude subscription');
  // All greenhouses again, from the switcher.
  await openGreenhouses(page);
  // The refused sites were dealt with: their notification is gone.
  await page.locator('.notif-btn').first().click();
  await expect(page.locator('#notif-pop')).not.toContainText('turned away');
});
test('a preset saves New helper choices and fills them back', async ({ page }) => {
  await page.goto('/');
  await pickNew(page, page.locator('#new-btn'));
  await expect(page.locator('#new-preset-row')).toBeHidden();
  await page.locator('#new-repo').fill('https://github.com/acme/shop');
  await page.locator('details.advanced summary').click();
  await page.locator('#new-form input[name=memory]').fill('8');
  await page.locator('#preset-name').fill('Shop work');
  await page.getByRole('button', { name: 'Save preset' }).click();
  await expect(page.locator('#toast')).toContainText('Preset Shop work saved');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Discard' }).click().catch(() => {});
  await pickNew(page, page.locator('#new-btn'));
  await expect(page.locator('#new-preset-row')).toBeVisible();
  await expect(page.locator('#new-repo')).toHaveValue('');
  await page.locator('#new-preset').selectOption('Shop work');
  await expect(page.locator('#new-repo')).toHaveValue('https://github.com/acme/shop');
  await expect(page.locator('#new-form input[name=memory]')).toHaveValue('8');
});

test('the chat shows the helper\'s own conversation: replies, steps and its to-do list', async ({ page }) => {
  await page.goto('/?select=s-fern');
  const body = page.locator('#pane-body');
  await expect(body).toContainText('local time zone');
  await expect(page.locator('.tstep').filter({ hasText: 'FAKE_DATE' })).toContainText('failed');
  await expect(page.locator('.todo')).toContainText('2 of 4 done');
  await page.locator('.tstep').filter({ hasText: 'delivery.ts' }).locator('.tstep-h').click();
  await expect(page.locator('.diff')).toContainText('getUTCDay');
});

test('the message box suggests slash commands, takes a pasted image and can stop a working helper', async ({ page }) => {
  await page.goto('/?select=s-basil');
  const box = page.getByPlaceholder(/Message Welcome email draft/);
  await box.fill('/co');
  await expect(page.locator('.slash')).toContainText('/compact');
  await box.press('Tab');
  await expect(box).toHaveValue('/compact');
  await box.fill('');
  await box.evaluate(async (ta) => {
    const c = document.createElement('canvas'); c.width = 8; c.height = 8;
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'shot.png', { type: 'image/png' }));
    ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('.pic')).toHaveCount(1);
  await expect(page.locator('.composer .stop')).toBeVisible();
});

test('monitoring shows how full its memory is, with compact and model switch', async ({ page }) => {
  await page.goto('/?select=s-fern');
  // Not nearly full: nothing about it in the header.
  await expect(page.locator('.tabbar .usage')).toHaveCount(0);
  await openView(page, 'Monitoring');
  const m = page.locator('.monitor');
  await expect(m).toContainText('Opus 5.5');
  await expect(m).toContainText('128k of 200k');
  await expect(m.getByRole('button', { name: 'Compact the conversation' })).toBeVisible();
  await expect(m.getByRole('button', { name: 'Switch to Sonnet' })).toBeVisible();
});

test('search finds words in the conversation, step output included', async ({ page }) => {
  await page.goto('/?select=s-fern');
  await expect(page.locator('#pane-body')).toContainText('local time zone');
  await page.locator('.find-btn').click();
  await page.locator('.findbar input').fill('monday');
  await expect(page.locator('.find-count')).toContainText('of');
  await expect(page.locator('mark.hit.cur')).toHaveCount(1);
  await expect(page.locator('.tstep.open pre.out mark.hit').first()).toBeVisible();
  await page.locator('.findbar input').press('Escape');
  await expect(page.locator('mark.hit')).toHaveCount(0);
});

test('a greenhouse has its own page: its computer, leftovers, helpers', async ({ page }) => {
  await page.goto('/');
  await page.locator('#gh-bar').getByRole('tab', { name: 'Overview' }).click();
  const gp = page.locator('#gp');
  await expect(gp).toBeVisible();
  await expect(gp.locator('.meter')).toHaveCount(3);
  await expect(gp).toContainText('1.3 of 4 cores busy');
  await expect(gp).toContainText('Downloading the assistant');
  // Leftovers are listed under Needs a look, with their button.
  const look = gp.locator('.gp-look');
  await expect(look).toContainText('3 old containers');
  const clean = look.getByRole('button', { name: 'Clean up' });
  await clean.click();
  // Removing takes a moment: the button says it's working meanwhile, and
  // can't be pressed twice.
  await expect(clean).toHaveAttribute('aria-busy', 'true');
  await expect(clean).toBeDisabled();
  await expect(clean).toHaveClass(/busy/);
  await expect(page.locator('.toast').last()).toContainText('Removed 3 old containers');
  await expect(gp).not.toContainText('old containers');
  await page.screenshot({ path: 'test-results/garden-page.png', fullPage: true });
  // What each helper uses is folded under the meters; a row opens its helper.
  await gp.getByText('What each helper uses').click();
  await gp.locator('button.gp-hrow').nth(0).click();
  await expect(page.locator('#gp')).toBeHidden();
  await expect(page.locator('#pane-body')).toBeVisible();
});

test('opening a helper that finished its turn clears its badge; a real question stays', async ({ page }) => {
  // Opened on another helper: Basil, who finished its turn, would open
  // first, and the badge goes the moment it's open.
  await page.goto('/?idle=s-basil&select=s-sorrel');
  await expect(page.locator('#helpers-badge')).toHaveText('3');
  await back(page);
  await page.locator('#rows .row').filter({ hasText: 'Welcome email draft' }).click();
  await expect(page.locator('#helpers-badge')).toHaveText('2');
  await back(page);
  await page.locator('#rows .row').filter({ hasText: 'time zone' }).click();
  await expect(page.locator('#helpers-badge')).toHaveText('2');
  await page.waitForTimeout(3000); // a refresh must not bring it back
  await expect(page.locator('#helpers-badge')).toHaveText('2');
});

test('a helper that finished its turn says nothing about it, without a spinner, once its card is seen', async ({ page }) => {
  await page.goto('/?idle=s-basil');
  const row = page.locator('#rows .row').filter({ hasText: 'Welcome email draft' });
  await row.click();
  // Waiting is the quiet default: no state word in the row or the header.
  await expect(row.locator('.st')).toHaveCount(0);
  await expect(page.locator('#pane-body .status')).toHaveText('');
  await expect(page.locator('#pane-body .working')).toHaveCount(0);
});

test('a greenhouse elsewhere is removed from the app; one on this Mac needs its name typed', async ({ page }) => {
  await page.goto('/?remote=1');
  await page.locator('#gh-bar').getByRole('tab', { name: 'Overview' }).click();
  const gp = page.locator('#gp');
  // Not in the bar or the About column: last on Advanced.
  await expect(gp.locator('.gp-about')).toBeVisible();
  await expect(page.locator('#gh-bar')).not.toContainText('Remove');
  await expect(gp.locator('.gp-about')).not.toContainText('Remove');
  await page.locator('#gh-bar').getByRole('tab', { name: 'Advanced' }).click();
  await gp.getByRole('button', { name: 'Remove…' }).click();
  const d = page.locator('#confirm-dialog');
  await expect(d).toContainText('from this app?');
  await expect(d).toContainText('Nothing is deleted');
  await expect(d.locator('#confirm-type')).toBeHidden();
  await d.getByRole('button', { name: 'Keep' }).click();
  await expect(d).toBeHidden();

  await page.goto('/');
  await page.locator('#gh-bar').getByRole('tab', { name: 'Overview' }).click();
  await page.locator('#gh-bar').getByRole('tab', { name: 'Advanced' }).click();
  await page.locator('#gp').getByRole('button', { name: 'Delete greenhouse…' }).click();
  await expect(d).toContainText('virtual machine');
  const ok = d.locator('#confirm-ok');
  await expect(ok).toBeDisabled();
  await d.locator('#confirm-type-input').fill('nope');
  await expect(ok).toBeDisabled();
  const name = (await d.locator('#confirm-type-label').textContent()).replace(/^Type | to confirm$/g, '');
  await d.locator('#confirm-type-input').fill(name);
  await expect(ok).toBeEnabled();
  await ok.click();
  await expect(page.locator('.toast').last()).toContainText('Not available in the demo');
});

test('a starting helper shows its stages and what Kubernetes reports', async ({ page }) => {
  await page.goto('/?select=s-moss');
  const box = page.locator('.startup');
  await expect(box.locator('.su-title')).toHaveText("Starting Summarising last week's support tickets");
  await expect(box.locator('.su-step')).toHaveCount(4);
  await expect(box.locator('.su-step.is-done .su-label')).toHaveText('Find a machine');
  await expect(box.locator('.su-step.is-now .su-detail')).toContainText('downloading agent');
  await box.locator('.su-more summary').click();
  await expect(box.locator('.su-events li').last()).toContainText('Pulling image');
});

test('greenhouse settings: more Claude accounts take over at the usage limit', async ({ page }) => {
  await page.goto('/');
  await openGreenhouses(page);
  await page.getByRole('button', { name: 'Greenhouse settings' }).click();
  const acc = page.locator('.as-card[data-agent=claude] .as-accounts');
  await expect(acc.locator('.acct-list li')).toHaveCount(2);
  await expect(acc).toContainText('Main account');
  await expect(acc).toContainText('carry on with the next');
  await acc.getByRole('button', { name: 'Add an account' }).click();
  await acc.getByLabel('Account name').fill('spare');
  await acc.getByLabel('Subscription token').fill('sk-ant-api03-wrong-kind');
  await acc.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('subscription token too');
  await acc.getByLabel('Subscription token').fill('sk-ant-oat01-spare');
  await acc.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('Account spare added');
  await expect(acc.locator('.acct-list li')).toHaveCount(3);
  await expect(acc.locator('.acct-name')).toHaveText(['Main account', 'spare', 'work']);
  await acc.locator('li', { hasText: 'work' }).getByRole('button', { name: 'Remove' }).click();
  await page.locator('#confirm-dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(acc.locator('.acct-list li')).toHaveCount(2);
  // Without the gateway, more accounts first need the key kept out of helpers.
  await page.locator('#gh-bar').getByRole('tab', { name: 'Advanced' }).click();
  await page.getByRole('button', { name: 'Give helpers the key again' }).click();
  await page.locator('#gh-bar').getByRole('tab', { name: 'Sign-ins' }).click();
  await expect(acc).toContainText('needs the key kept out of helpers');
  await acc.getByRole('button', { name: 'Keep the key out of helpers' }).click();
  await expect(acc.getByRole('button', { name: 'Add an account' })).toBeVisible();
});

test('greenhouse settings: Codex sign-in can be removed and added back with a key', async ({ page }) => {
  await page.goto('/');
  await openGreenhouses(page);
  await page.getByRole('button', { name: 'Greenhouse settings' }).click();
  const card = page.locator('.as-card[data-agent=codex]');
  await expect(card).toContainText('With your ChatGPT account');
  await card.getByRole('button', { name: 'Sign out' }).click();
  await page.locator('#confirm-dialog').getByRole('button', { name: 'Sign out' }).click();
  await expect(card).toContainText('Not signed in');
  await expect(card.getByRole('button', { name: 'Use this Mac’s ChatGPT login' })).toBeVisible();
  await card.getByRole('button', { name: 'Use an API key' }).click();
  await card.getByLabel('OpenAI API key').fill('sk-ant-api03-nope');
  await card.getByRole('button', { name: 'Use this key' }).click();
  await expect(page.locator('#toast')).toContainText('OpenAI key');
  await card.getByLabel('OpenAI API key').fill('sk-proj-demo');
  await card.getByRole('button', { name: 'Use this key' }).click();
  await expect(card).toContainText('With an OpenAI API key');
});
test('greenhouse settings: Gemini signs in with a Google account, nothing installed on the Mac', async ({ page }) => {
  await page.goto('/');
  await openGreenhouses(page);
  await page.getByRole('button', { name: 'Greenhouse settings' }).click();
  const card = page.locator('.as-card[data-agent=gemini]');
  await expect(card).toContainText('Not signed in');
  await expect(card).not.toContainText('Use this Mac’s Google login');
  await expect(page.locator('#gp')).not.toContainText('Terminal');
  await expect(card).toContainText('Add a Gemini API key');
  await card.getByRole('button', { name: 'Sign in with Google (Code Assist plans only)' }).click();
  await expect(card).toContainText('Finish signing in in your browser');
  await expect(card.getByRole('button', { name: 'Cancel' })).toBeVisible();
  await expect(card).toContainText('With your Google account');
  await expect(page.locator('#toast')).toContainText('sign in with Google');
});
test('new helper: the assistant is picked up front, remembered per greenhouse, and warns when not signed in', async ({ page }) => {
  await page.goto('/');
  await pickNew(page, page.locator('#new-btn'));
  const picker = page.locator('#new-agent');
  await expect(picker.locator('[aria-checked=true]')).toContainText('Claude Code');
  await picker.getByRole('radio', { name: /Codex/ }).click();
  await expect(picker.locator('[aria-checked=true]')).toContainText('Codex');
  await expect(page.locator('#new-agent-note')).toBeHidden();
  await page.locator('#new-form textarea[name=task]').fill('Tidy the README');
  await page.getByRole('button', { name: 'Start helper' }).click();
  await pickNew(page, page.locator('#new-btn'));
  await expect(picker.locator('[aria-checked=true]')).toContainText('Codex');
});

test('conversations on this Mac are picked from New helper by what was said, open read-only, and copy into a greenhouse', async ({ page }) => {
  await page.goto('/');
  // No "On this Mac" group in the helper list: they live in New helper.
  await expect(page.locator('.mac-group')).toHaveCount(0);
  await pickNew(page, page.locator('#new-btn'));
  const mode = page.locator('#new-mode');
  await expect(mode).toBeVisible();
  await mode.getByRole('button', { name: 'Continue from this Mac' }).click();
  const list = page.locator('#new-mac');
  await expect(list).toBeVisible();
  await expect(page.locator('#new-form textarea[name=task]')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Start helper' })).toBeHidden();
  const row = list.locator('.mac-pick-row', { hasText: 'storefront' });
  // Each conversation shows its last few lines and its assistant.
  await expect(row).toContainText('Keep the old card form behind a flag');
  await expect(row).toContainText('Apple Pay is in, behind APPLE_PAY=1');
  await expect(row.locator('.agent-claude')).toBeVisible();
  await expect(list.locator('.mac-pick-row', { hasText: 'api' }).locator('.agent-codex')).toBeVisible();
  // Long lines end in an ellipsis inside their row: nothing scrolls sideways.
  expect(await list.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  // Rows keep their full height in a long list: none is squeezed and cut.
  for (const r of await list.locator('.mac-pick-row').all()) {
    expect(await r.evaluate((e) => e.scrollHeight <= e.clientHeight + 1)).toBe(true);
  }
  for (const line of await list.locator('.mac-line').all()) {
    expect(await line.evaluate((e) => e.getBoundingClientRect().right <= e.closest('.mac-pick-row').getBoundingClientRect().right + 0.5)).toBe(true);
  }
  // Picking one opens what would be copied, with no box to type in.
  await row.click();
  await expect(page.locator('#new-dialog')).toBeHidden();
  const pane = page.locator('#pane-body');
  await expect(pane.locator('.mac-bar')).toContainText('storefront');
  await expect(pane.locator('.mac-bar')).toContainText('This Mac');
  await expect(pane.locator('.composer')).toHaveCount(0);
  await pane.getByRole('button', { name: 'Copy to greenhouse' }).click();
  await expect(page.locator('#new-dialog')).toBeVisible();
  await expect(page.locator('#new-form textarea[name=task]')).toBeVisible();
  await expect(page.locator('#new-folder-name')).toContainText('storefront');
  await expect(page.locator('#new-continue')).toBeChecked();
  await page.locator('#new-cancel').click();
  await page.getByRole('button', { name: 'Discard' }).click();

  // A Codex conversation copies with Codex picked and continues.
  await pickNew(page, page.locator('#new-btn'));
  await mode.getByRole('button', { name: 'Continue from this Mac' }).click();
  await list.locator('.mac-pick-row', { hasText: 'api' }).click();
  await expect(pane.locator('.mac-bar')).toContainText('api');
  await pane.getByRole('button', { name: 'Copy to greenhouse' }).click();
  await expect(page.locator('#new-agent').getByRole('radio', { name: /Codex/ })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#new-continue-label')).toHaveText('Continue its Codex conversation');
  await expect(page.locator('#new-continue')).toBeChecked();
  await page.locator('#new-cancel').click();
  await page.getByRole('button', { name: 'Discard' }).click();
  // Picking a helper leaves the Mac conversation.
  await back(page);
  await page.locator('.row').first().click();
  await expect(pane.locator('.mac-bar')).toHaveCount(0);
});

test('Gemini is the third assistant: not signed in on the demo greenhouse until a key is added', async ({ page }) => {
  await page.goto('/');
  // The greenhouse's site list predates Gemini: starting one asks to
  // allow its sites, then starts.
  await pickNew(page, page.locator('#new-btn'));
  await page.locator('#new-agent').getByRole('radio', { name: /Gemini/ }).click();
  await page.locator('#new-form textarea[name=task]').fill('Tidy the README');
  await page.getByRole('button', { name: 'Start helper' }).click();
  const confirm = page.locator('#confirm-dialog');
  await expect(confirm).toContainText('Let Gemini CLI reach its service?');
  await expect(confirm).toContainText('cloudcode-pa.googleapis.com');
  await confirm.getByRole('button', { name: 'Allow and start' }).click();
  await expect(page.locator('#rows')).toContainText('Tidy the README');

  await pickNew(page, page.locator('#new-btn'));
  await page.locator('#new-agent').getByRole('radio', { name: /Gemini/ }).click();
  const note = page.locator('#new-agent-note');
  await expect(note).toContainText('Gemini isn’t signed in on');
  await note.getByRole('button', { name: 'Sign it in…' }).click();
  // The garden's page, on its sign-ins.
  await expect(page.locator('#gh-bar').getByRole('tab', { name: 'Sign-ins' })).toHaveAttribute('aria-selected', 'true');
  const card = page.locator('.as-card[data-agent=gemini]');
  await card.getByRole('button', { name: 'Use an API key' }).click();
  await card.getByLabel('Gemini API key').fill('sk-nope');
  await card.getByRole('button', { name: 'Use this key' }).click();
  await expect(page.locator('#toast')).toContainText('OpenAI or Claude key');
  await card.getByLabel('Gemini API key').fill('AIzaSyDemo');
  await card.getByRole('button', { name: 'Use this key' }).click();
  // The demo greenhouse runs the allow-list: the key stays in its proxy.
  await expect(card).toContainText('With a Gemini API key, kept out of helpers');
  await expect(card).not.toContainText('doesn’t allow yet');
  // New sits on Overview, under What is in it.
  await page.locator('#gh-bar').getByRole('tab', { name: 'Overview' }).click();
  await pickNew(page, page.locator('#gp .gp-main').getByRole('button', { name: 'New', exact: true }));
  await page.locator('#new-agent').getByRole('radio', { name: /Gemini/ }).click();
  await expect(note).toBeHidden();
  await page.locator('#new-form textarea[name=task]').fill('Write the changelog');
  await page.getByRole('button', { name: 'Start helper' }).click();
  await expect(page.locator('#confirm-dialog')).not.toBeVisible();
  await expect(page.locator('#rows .row')).toHaveCount(13);
  await expect(page.locator('#rows')).toContainText('Write the changelog');
});

test('a greenhouse row opens its page from anywhere but its buttons', async ({ page }) => {
  await page.goto('/');
  await openGreenhouses(page);
  const row = page.locator('.gv-row').first();
  await row.locator('.cell').last().click();
  await expect(page.locator('#gh-bar').getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
  await openGreenhouses(page);
  await pickNew(page, row.getByRole('button', { name: 'New', exact: true }));
  await expect(page.locator('#new-dialog')).toBeVisible();
});

test('the new-helper dialog never scrolls sideways, Advanced open', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto('/');
  await pickNew(page, page.locator('#new-btn'));
  const d = page.locator('#new-dialog');
  await d.locator('details.advanced summary').click();
  await expect(d.locator('select[name="sandbox"]')).toBeVisible();
  const overflow = await d.evaluate((el) => {
    const form = el.querySelector('form') || el;
    return Math.max(el.scrollWidth - el.clientWidth, form.scrollWidth - form.clientWidth);
  });
  expect(overflow).toBeLessThanOrEqual(0);
});

test('a helper can be copied to this Mac from its menu; another greenhouse only when there is one', async ({ page }) => {
  await page.goto('/?select=s-basil');
  await page.getByRole('button', { name: 'More' }).click();
  const menu = page.locator('#menu');
  await expect(menu.getByRole('button', { name: 'Copy to this Mac…' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Copy to another greenhouse…' })).toHaveCount(0);
  await menu.getByRole('button', { name: 'Copy to this Mac…' }).click();
  await expect(page.locator('#toast')).toContainText('Not available in the demo');
});

test('each helper wears its assistant\'s mark, in the list and the header', async ({ page }) => {
  await page.goto('/?select=s-sorrel');
  await expect(page.locator('.tabbar .who .agent-codex')).toBeVisible();
  await back(page);
  await expect(page.locator('.row[data-id$="/s-basil"] .agent-claude')).toBeVisible();
  await expect(page.locator('.row[data-id$="/s-sorrel"] .agent-codex')).toBeVisible();
  await expect(page.locator('.row[data-id$="/s-rue"] .agent-gemini')).toBeVisible();
  await expect(page.locator('.row[data-id$="/s-rue"] .agent-gemini')).toHaveAttribute('aria-label', 'Gemini CLI');
});

test('after a copy, the new helper shows what arrived until dismissed', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('copied', JSON.stringify({ '__demo__/demo/s-basil': {
      files: 1204, bytes: 38 << 20, entries: ['src/', 'package.json', 'README.md'], more: 4, git: true, branch: 'main', changed: 3,
      from: 's-fern', fromKey: '__demo__/demo', conversation: 'Claude Code', leftBehind: true } }));
  });
  await page.goto('/?select=s-basil');
  const card = page.locator('.copied-card');
  await expect(card).toContainText('Copied from');
  await expect(card).toContainText('1,204 files, 38 MB');
  await expect(card).toContainText('on main, 3 uncommitted changes');
  await expect(card.locator('.copied-tree .dir')).toHaveText('src/');
  await expect(card).toContainText('+4 more');
  await expect(card).toContainText('Claude Code conversation: came along');
  await expect(card).toContainText('Stayed behind on purpose');
  await card.getByRole('button', { name: 'Dismiss what was copied' }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.copied-card')).toHaveCount(0);
});

test('the sandbox label explains itself on hover', async ({ page }) => {
  await page.goto('/');
  await page.locator('#gh-bar').getByRole('tab', { name: 'Overview' }).click();
  const fact = page.locator('.fact', { hasText: /sandboxed/i }).first();
  await expect(fact).toHaveAttribute('title', /kernel/);
});

test('the Files tab browses the code and what was sent, with what changed tagged', async ({ page }) => {
  await page.goto('/?select=s-basil');
  await page.getByRole('button', { name: 'Files', exact: true }).click();
  const files = page.locator('.files');
  await expect(files.locator('.fl-row')).toHaveCount(4);
  await expect(files.locator('.fl-row').first()).toContainText('emails/');
  await expect(files.locator('.fl-row', { hasText: 'emails/' }).locator('.fl-tag.changed')).toBeVisible();
  await files.getByRole('button', { name: /emails/ }).click();
  await expect(files.locator('.fl-crumbs')).toContainText('Code/emails');
  await files.getByRole('button', { name: /welcome\.md/ }).click();
  await expect(page.locator('#viewer-md')).toContainText('Welcome aboard');
  await page.locator('#viewer-close').click();
  await files.getByRole('button', { name: 'Sent to it' }).click();
  await expect(files).toContainText('notes-from-sales.txt');
  await files.getByRole('button', { name: 'Outbox' }).click();
  await expect(files).toContainText('welcome-email.bundle');
});

test('a helper shows CPU and memory of its size, and its size can be changed', async ({ page }) => {
  await page.goto('/?select=s-basil');
  await openView(page, 'Monitoring');
  await expect(page.locator('.monitor')).toContainText(/of 2 cores/);
  await page.locator('.monitor').getByRole('button', { name: 'Change size…' }).click();
  const d = page.locator('#wizard');
  await expect(d).toContainText('Change Welcome email draft’s size');
  const cpu = d.locator('input[name=cpu]');
  await expect(cpu).toHaveValue('2');
  await expect(cpu).toBeEnabled();
  await expect(d.locator('input[name=memory]')).toHaveValue('4');
  // The slider stops at the garden's biggest machine (4 cores, 8 GB).
  await expect(cpu).toHaveAttribute('max', '4');
  // Ticking "whatever the machine has" hands the size back to the garden.
  await d.locator('.size-pick').first().getByRole('checkbox').check();
  await expect(cpu).toBeDisabled();
  await expect(d.locator('.size-pick').first()).toContainText('Greenhouse default');
  await expect(d).toContainText('restarts with the new size');
  await d.getByRole('button', { name: 'Change size' }).click();
  await expect(page.locator('.toast').last()).toContainText('Not available in the demo');
});

test('voice input types what is said into the message box', async ({ page }) => {
  await page.goto('/?select=s-basil');
  const box = page.locator('.composer textarea');
  await box.fill('Please:');
  const mic = page.locator('.composer .mic');
  await mic.click();
  await expect(mic).toHaveClass(/on/);
  await expect(box).toHaveValue('Please: Make the welcome email shorter, people read it on a phone.');
  await expect(mic).not.toHaveClass(/on/);
  await expect(page.locator('.composer .send')).toBeEnabled();
});

test('any helper can be restarted from Monitoring, after a confirm', async ({ page }) => {
  await page.goto('/?select=s-basil');
  await openView(page, 'Monitoring');
  await page.locator('.monitor').getByRole('button', { name: 'Restart…' }).click();
  const d = page.locator('#confirm-dialog');
  await expect(d).toContainText('Restart Welcome email draft?');
  await expect(d).toContainText('files and conversation stay');
  await d.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(page.locator('.toast').last()).toContainText('Not available in the demo');
});

test('a helper that stopped on a refused site offers to allow it and start again', async ({ page }) => {
  await page.goto('/?select=s-ivy');
  const stuck = page.locator('#pane-body .problem.stuck');
  await expect(stuck).toContainText("isn't on this greenhouse's list");
  await expect(stuck.getByRole('button', { name: 'Allow registry.yarnpkg.com' })).toBeVisible();
  await expect(stuck.getByRole('button', { name: 'Start again' })).toBeVisible();
  await page.locator('.tabbar .icon-btn[aria-label=More]').click();
  await expect(page.locator('#menu')).toContainText('Start again');
});

test('changes keep themselves current: no Refresh, and no Pull beside Copy to this Mac', async ({ page }) => {
  await page.goto('/?select=s-basil');
  await page.getByRole('button', { name: 'Changes', exact: true }).click();
  const ch = page.locator('.changes');
  await expect(ch).toContainText('emails/welcome.md');
  await expect(ch.getByRole('button', { name: 'Refresh' })).toHaveCount(0);
  await expect(ch.getByRole('button', { name: /Pull/ })).toHaveCount(0);
});

test('a turned-away site can be dismissed; the sandbox has its own switch', async ({ page }) => {
  await page.goto('/');
  await page.locator('#gh-bar').getByRole('tab', { name: 'Overview' }).click();
  const gp = page.locator('#gp');
  // Needing you isn't a greenhouse problem: no state word beside the tabs.
  await expect(gp.locator('.gp-about')).toBeVisible();
  await expect(page.locator('#gh-bar-pill')).toBeHidden();
  await page.locator('#gh-bar').getByRole('tab', { name: 'Internet' }).click();
  const li = gp.locator('.gs-refused li', { hasText: 'telemetry.example.dev' });
  await li.getByRole('button', { name: 'Dismiss' }).click();
  await expect(gp.locator('.gs-refused')).not.toContainText('telemetry.example.dev');
  await expect(gp.locator('.gs-refused')).toContainText('registry.yarnpkg.com');
  await page.locator('#gh-bar').getByRole('tab', { name: 'Advanced' }).click();
  await expect(gp.locator('.gs-sec', { hasText: 'Sandbox' }).first()).toContainText('On.');
  // The runtime update is always reachable, not only through a note.
  const rt = gp.locator('.gs-sec', { hasText: 'Greenhouse runtime' });
  await expect(rt).toContainText('Up to date');
  await rt.getByRole('button', { name: 'Reinstall runtime' }).click();
  // While it runs the section says so; then it says when it finished.
  await expect(rt.getByRole('button', { name: 'Updating…' })).toBeDisabled();
  await expect(rt).toContainText('session definitions, admission policies');
  await expect(rt).toContainText('Updated at');
  await expect(rt.getByRole('button', { name: 'Reinstall runtime' })).toBeEnabled();
});

test('message several says who is left out and why', async ({ page }) => {
  await page.goto('/');
  await page.locator('#many-btn').click();
  const d = page.locator('#wizard');
  await expect(d.locator('.many-all')).toContainText('that can read it');
  await expect(d.locator('.many-left')).toContainText('left out');
  await expect(d.locator('.many-left')).toContainText('finished');
});

test('each greenhouse shows how much of its plans is used', async ({ page }) => {
  await page.goto('/');
  const rings = page.locator('#filters .plan');
  await expect(rings).toHaveCount(2);
  await expect(rings.first()).toHaveAttribute('title', /^Claude plan: 62% of the 5-hour limit used, resets .*; 31% of the week used/);
  await expect(rings.nth(1)).toHaveAttribute('title', /^ChatGPT plan: 18% of the 5-hour limit used/);
  // The fuller limit, as a number, so it reads as a meter.
  await expect(rings.first().locator('.plan-pct')).toHaveText('62%');
  await expect(rings.nth(1).locator('.plan-pct')).toHaveText('44%');
  await expect(rings.first()).not.toHaveClass(/stale/);
});

test('an old plan reading shows as a floor, not as current', async ({ page }) => {
  await page.goto('/?oldplan=1');
  const ring = page.locator('#filters .plan').first();
  await expect(ring).toHaveClass(/stale/);
  // Four days on, the 5-hour window has reset; the week only grew since.
  await expect(ring.locator('.plan-pct')).toHaveText('≥31%');
  await expect(ring).toHaveAttribute('title', /^Claude plan: the 5-hour limit has reset since; at least 31% of the week used/);
  await expect(ring).toHaveAttribute('title', /Last heard 4d ago, from .*likely higher/);
});

test('while this Mac is still joining its private network, a greenhouse shows as connecting, not unreachable', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#foot')).toContainText('here');
  await page.evaluate(() => { window.__joining = true; });
  await page.getByRole('button', { name: 'Read again' }).click();
  await page.waitForTimeout(2500);
  await expect(page.locator('#gh-bar-pill')).toBeHidden();
  await expect(page.locator('#foot')).not.toContainText('can’t be reached');
  // What it showed before stays while it reconnects.
  await expect(page.locator('#foot')).toContainText('here');
  await page.evaluate(() => { window.__joining = false; });
});

test('a helper that could not sign in to a server shows a Sign in bar, with the error in it', async ({ page }) => {
  await page.goto('/?signin=fail&select=s-basil');
  const bar = page.locator('.signin-bar');
  await expect(bar).toContainText('lumistack needs you to sign in before');
  await bar.getByRole('button', { name: 'Sign in' }).click();
  // The error stays in the bar, where the click was.
  await expect(bar.locator('.signin-note')).toContainText('port 47101 on this machine is busy');
  await expect(bar.getByRole('button', { name: 'Sign in' })).toBeEnabled();

  await page.goto('/?signin=ok&select=s-basil');
  await page.locator('.signin-bar').getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#toast')).toContainText('Signed in to lumistack');
  await expect(page.locator('.signin-bar')).toHaveCount(0);
});

test('a helper that ended its turn by talking, with nothing left to do, offers no Continue', async ({ page }) => {
  // Basil's last word is a reply, and it has no unfinished to-do list.
  await page.goto('/?idle=s-basil&select=s-basil');
  await expect(page.locator('.md.indent').last()).toBeVisible();
  await expect(page.locator('.keep .btn', { hasText: 'Continue once' })).toHaveCount(0);
});

test('a helper that stopped can be sent back to work, or keep going on its own', async ({ page }) => {
  await page.goto('/?select=s-sorrel');
  await page.locator('.keep .btn', { hasText: 'Continue once' }).click();
  await expect(page.locator('#toast')).toContainText('is back at it');
  // Codex has no stop hook to keep it going.
  await expect(page.locator('.keep .btn', { hasText: 'Don’t stop until done' })).toHaveCount(0);

  await page.goto('/?select=s-basil');
  await page.locator('[aria-label="More"]').first().click();
  await page.locator('#menu button', { hasText: 'Don’t stop until done' }).click();
  await expect(page.locator('.keep-on')).toContainText("Keeps going on its own until it says it's done");
  await page.locator('.keep .btn', { hasText: 'Stop keeping going' }).click();
  await expect(page.locator('.keep-on')).toHaveCount(0);
});

test('search finds what was said in every helper\'s conversation', async ({ page }) => {
  await page.goto('/');
  await page.locator('#search').fill('welcome');
  const hits = page.locator('.hit');
  await expect(hits.first()).toBeVisible();
  await expect(page.locator('.search-head')).toContainText('In conversations');
  await expect(hits.first().locator('mark').first()).toHaveText(/welcome/i);
  const who = (await hits.first().locator('.hit-top b').textContent()).trim();
  await hits.first().click();
  await expect(page.locator('.tabbar')).toContainText(who);
  await expect(page.locator('#pane-body .findbar input')).toHaveValue('welcome');
  await expect(page.locator('#pane-body .find-count')).not.toHaveText('');
});

test('a spinner rebuilt on refresh carries on instead of starting over', async ({ page }) => {
  await page.goto('/?select=s-basil');
  const spin = page.locator('#pane-body .working .spin');
  await expect(spin).toHaveCount(1);
  const first = await spin.elementHandle();
  // Wait for a refresh to rebuild the pane, then check the new spinner
  // runs on the page clock like the old one did.
  await expect.poll(async () => first.evaluate((n) => !n.isConnected), { timeout: 8000 }).toBe(true);
  const starts = await spin.evaluate((n) => n.getAnimations().map((a) => a.startTime));
  expect(starts).toEqual([0]);
});

test('a message can wait for the turn to end, then be sent now or taken back', async ({ page }) => {
  await page.goto('/?select=s-basil');
  const box = page.getByPlaceholder(/Message Welcome email draft/);
  const later = page.locator('.composer .later');
  await expect(later).toBeVisible();
  await box.fill('then update the changelog');
  await later.click();
  await expect(page.locator('#toast')).toContainText('Queued');
  const queue = page.locator('#pane-body .queue');
  await expect(queue).toContainText('Goes when Welcome email draft finishes its turn');
  await expect(queue.locator('.queue-item')).toHaveCount(1);
  await expect(queue).toContainText('then update the changelog');
  // Option-Enter queues too.
  await box.fill('and tag a release');
  await box.press('Alt+Enter');
  await expect(queue.locator('.queue-item')).toHaveCount(2);
  await expect(queue).toContainText('one per turn');
  await queue.locator('.queue-item').nth(0).getByRole('button', { name: 'Send now' }).click();
  await expect(queue.locator('.queue-item')).toHaveCount(1);
  await queue.getByRole('button', { name: 'Take back' }).click();
  await expect(page.locator('#pane-body .queue')).toHaveCount(0);
});

test('a helper that waits offers no queue', async ({ page }) => {
  await page.goto('/?select=s-fern');
  await expect(page.locator('.composer .later')).toBeHidden();
});

test('a helper can be given a message on a schedule, paused and deleted', async ({ page }) => {
  await page.goto('/?select=s-fern');
  await page.locator('[aria-label="More"]').click();
  await page.locator('#menu button', { hasText: 'Schedule a message…' }).click();
  const form = page.locator('#wizard form');
  await form.locator('textarea[name="text"]').fill('Check the overnight CI runs and tell me what broke.');
  await form.locator('select[name="repeat"]').selectOption('weekdays');
  await form.locator('input[name="at"]').fill('08:30');
  await expect(form.locator('select[name="every"]')).toBeHidden();
  await form.getByRole('button', { name: 'Schedule' }).click();
  await expect(page.locator('#toast')).toContainText('Scheduled: weekdays at 08:30');
  const box = page.locator('#pane-body .sched');
  await expect(box).toContainText('Weekdays at 08:30');
  await expect(box).toContainText(/next (today|tomorrow|\w+day) at/);
  await expect(box).toContainText('overnight CI');
  // A second, by the hour, from the list's Add.
  await box.getByRole('button', { name: 'Add' }).click();
  await form.locator('textarea[name="text"]').fill('Pull main and rerun the tests.');
  await form.locator('select[name="repeat"]').selectOption('every');
  await expect(form.locator('input[name="at"]')).toBeHidden();
  await form.locator('select[name="every"]').selectOption('120');
  await form.getByRole('button', { name: 'Schedule' }).click();
  await expect(box.locator('.sched-item')).toHaveCount(2);
  await expect(box).toContainText('Every 2 hours');
  await box.locator('.sched-item').nth(0).getByRole('button', { name: 'Pause' }).click();
  await expect(box.locator('.sched-item.paused')).toContainText('paused');
  await box.locator('.sched-item').nth(1).getByRole('button', { name: 'Delete schedule' }).click();
  await expect(box.locator('.sched-item')).toHaveCount(1);
  await box.getByRole('button', { name: 'Delete schedule' }).click();
  await expect(page.locator('#pane-body .sched')).toHaveCount(0);
});

test('search also finds conversations on this Mac', async ({ page }) => {
  await page.goto('/');
  await page.locator('#search').fill('colour');
  const hit = page.locator('.mac-hit');
  await expect(hit).toHaveCount(1);
  await expect(hit).toContainText('This Mac');
  await expect(hit.locator('mark')).toHaveText('colour');
  await hit.click();
  await expect(page.locator('#pane-body .mac-bar')).toContainText('shop');
  await expect(page.locator('#pane-body .msg-you').first()).toContainText('button colour');
  await expect(page.locator('#pane-body').getByRole('button', { name: 'Copy to greenhouse' })).toBeVisible();
  await page.locator('#search').fill('zzqx nothing');
  await expect(page.locator('.search-none')).toContainText('no conversation on this Mac');
});

test('a waiting helper\'s suggested next message goes in with Tab or a click', async ({ page }) => {
  await page.goto('/?select=s-sorrel');
  const chip = page.locator('.composer .suggest');
  await expect(chip).toContainText('Check the pricing and help links next');
  const box = page.getByPlaceholder(/Message Welcome email link check/);
  await box.focus();
  await box.press('Tab');
  await expect(box).toHaveValue('Check the pricing and help links next');
  await expect(chip).toBeHidden();
  await box.fill('');
  await expect(chip).toBeVisible();
  await chip.click();
  await expect(box).toHaveValue('Check the pricing and help links next');
});

test('a helper\'s MCP servers: add from this Mac, sign in, drop', async ({ page }) => {
  await page.goto('/?select=s-basil');
  await page.locator('[aria-label="More"]').click();
  await page.locator('#menu button', { hasText: 'MCP servers…' }).click();
  const form = page.locator('#wizard form');
  await expect(form).toContainText('only tiny’s own tools');
  await expect(form.locator('.mcp-row.off')).toHaveCount(2); // a key, and a program on this Mac
  await expect(form).toContainText('runs as a program on this Mac');
  await form.locator('label', { hasText: 'higgsfield' }).locator('input').check();
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#toast')).toContainText('restarts with its MCP servers');

  await page.locator('[aria-label="More"]').click();
  await page.locator('#menu button', { hasText: 'MCP servers…' }).click();
  const row = form.locator('.mcp-row.has', { hasText: 'higgsfield' });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#toast')).toContainText('Signed in to higgsfield');

  await page.locator('[aria-label="More"]').click();
  await page.locator('#menu button', { hasText: 'MCP servers…' }).click();
  await form.locator('.mcp-row.has input').uncheck();
  await form.getByRole('button', { name: 'Save' }).click();
  await page.locator('[aria-label="More"]').click();
  await page.locator('#menu button', { hasText: 'MCP servers…' }).click();
  await expect(form).toContainText('only tiny’s own tools');
});

test('a new helper can take MCP servers from this Mac along', async ({ page }) => {
  await page.goto('/');
  await pickNew(page, page.locator('#new-btn'));
  const field = page.locator('#new-mcp-field');
  await expect(field).toBeVisible();
  await expect(field.locator('input:checked')).toHaveCount(0); // from git: none ticked
  await expect(field.locator('input:disabled')).toHaveCount(2);
});

test('scrolled up, one click goes back to the latest', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 420 });
  await page.goto('/?select=s-fern');
  const chat = page.locator('#pane-body .chat');
  const btn = page.locator('.to-end');
  await expect(btn).toBeHidden();
  await chat.evaluate((c) => { c.scrollTop = 0; c.dispatchEvent(new Event('scroll')); });
  await expect(btn).toBeVisible();
  await btn.click();
  await expect.poll(() => chat.evaluate((c) => c.scrollHeight - c.scrollTop - c.clientHeight)).toBeLessThan(5);
  await expect(btn).toBeHidden();
});

test('a finished branch waiting in the outbox shows in the chat with its button', async ({ page }) => {
  await page.goto('/?select=s-basil');
  const card = page.locator('#pane-body .outbox-card');
  await expect(card).toContainText('welcome-email is finished and waiting to go to GitHub');
  await card.getByRole('button', { name: 'Open pull request' }).click();
  // Still sending after the pane redraws (switching tabs redraws it).
  await expect(card.getByRole('button', { name: 'Sending to GitHub…' })).toBeDisabled();
  await page.locator('.tabbar .seg button', { hasText: 'Files' }).click();
  await page.locator('.tabbar .seg button', { hasText: 'Chat' }).click();
  await expect(card.getByRole('button', { name: 'Sending to GitHub…' })).toBeDisabled();
  await expect(page.locator('#toast')).toContainText('Pull request #42 is up');
  await expect(card).toHaveCount(0);
  await expect(page.locator('#pane-body .pr-card')).toContainText('#42');
});

test('a helper\'s finished branch becomes a pull request, and failed checks go back to it', async ({ page }) => {
  await page.goto('/?select=s-basil');
  await page.locator('.tabbar .seg button', { hasText: 'Changes' }).click();
  await expect(page.locator('.ch-out')).toContainText('1 finished branch waiting to go to GitHub');
  await page.getByRole('button', { name: 'Open pull request' }).click();
  await expect(page.locator('#toast')).toContainText('Pull request #42 is up');
  await expect(page.getByRole('button', { name: 'Update pull request' })).toBeVisible();
  await page.locator('.tabbar .seg button', { hasText: 'Chat' }).click();
  const card = page.locator('#pane-body .pr-card');
  await expect(card).toContainText('#42 Welcome email for new customers');
  await expect(card).toContainText('1 failing: lint · 3 passed');
  await card.getByRole('button', { name: 'Send failures to Welcome email draft' }).click();
  await expect(page.locator('#toast')).toContainText('Welcome email draft has the failures');
});

test('a compaction summary is a folded note with its formatting drawn', async ({ page }) => {
  await page.goto('/?select=s-fern');
  const note = page.locator('#pane-body details.compacted');
  await expect(note).toHaveCount(1);
  await expect(note.locator('summary')).toHaveText('Conversation summary, from when it was compacted');
  await expect(page.locator('#pane-body .msg-you', { hasText: 'being continued' })).toHaveCount(0);
  await note.locator('summary').click();
  await expect(note.locator('.compacted-body')).toBeVisible();
  await expect(note.locator('.compacted-body')).not.toContainText('**');
  await expect(note.locator('.compacted-body')).toContainText('Primary request:');
  await expect(note.locator('.compacted-body')).not.toContainText('system-reminder');
  await expect(note.locator('.compacted-body')).not.toContainText('tools-used');
  await expect(note.locator('.compacted-body')).not.toContainText('being continued');
});

test('reading up the conversation, a refresh keeps what you see in place', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 420 });
  await page.goto('/?select=s-fern');
  const chat = page.locator('#pane-body .chat');
  await expect(page.locator('#pane-body .md.indent').first()).toBeVisible();
  // Scroll to an entry in the middle, then grow the content above it, as a
  // refresh would, and let the app's next refresh run.
  const before = await chat.evaluate((c) => {
    const target = [...c.querySelectorAll('.chat-inner > *')][4];
    c.scrollTop = target.offsetTop - 40;
    c.dispatchEvent(new Event('scroll'));
    return target.getBoundingClientRect().top;
  });
  await page.evaluate(() => { document.querySelector('.chat-inner').prepend(Object.assign(document.createElement('div'), { style: 'height:300px' })); });
  await page.waitForTimeout(4500);
  const after = await chat.evaluate((c) => [...c.querySelectorAll('.chat-inner > *')][4].getBoundingClientRect().top);
  expect(Math.abs(after - before)).toBeLessThan(6);
});

test('typing in the box while reading up, a refresh keeps what you see in place', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 420 });
  await page.goto('/?select=s-fern');
  const chat = page.locator('#pane-body .chat');
  await expect(page.locator('#pane-body .md.indent').first()).toBeVisible();
  await page.locator('.composer textarea').click();
  await page.keyboard.type('did you push');
  const before = await chat.evaluate((c) => {
    const target = [...c.querySelectorAll('.chat-inner > *')][4];
    c.scrollTop = target.offsetTop - 40;
    c.dispatchEvent(new Event('scroll'));
    return target.getBoundingClientRect().top;
  });
  await page.evaluate(() => { document.querySelector('.chat-inner').prepend(Object.assign(document.createElement('div'), { style: 'height:300px' })); });
  await page.waitForTimeout(4500);
  await page.keyboard.type(' the changes?');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('and the branch');
  const after = await chat.evaluate((c) => [...c.querySelectorAll('.chat-inner > *')][4].getBoundingClientRect().top);
  expect(Math.abs(after - before)).toBeLessThan(6);
  await expect(page.locator('.composer textarea')).toBeFocused();
});

test('a helper goes by its real name, and can be renamed and named back', async ({ page }) => {
  await page.goto('/?select=s-basil');
  const row = page.locator('#rows .row[data-id$="/s-basil"] .rn');
  await expect(row).toHaveText('Welcome email draft');
  // A helper whose agent gave no name yet goes by what it is doing.
  await expect(page.locator('#rows .row[data-id$="/s-moss"] .rn')).toHaveText("Summarising last week's support tickets");

  await page.locator('[aria-label="More"]').click();
  await page.getByText('Rename…').click();
  const d = page.locator('#wizard');
  await expect(d).toContainText('Rename Welcome email draft');
  await d.locator('input[name="name"]').fill('  Launch   email ');
  await d.getByRole('button', { name: 'Rename' }).click();
  await expect(page.locator('#toast')).toContainText('Renamed to Launch email');
  await expect(row).toHaveText('Launch email');
  await expect(page.locator('.tabbar .who-name')).toHaveText('Launch email');

  // Double-click the name in the header; an empty name brings the agent's back.
  await page.locator('.tabbar .who-name').dblclick();
  await d.locator('input[name="name"]').fill('');
  await d.getByRole('button', { name: 'Rename' }).click();
  await expect(page.locator('#toast')).toContainText('Name removed');
  await expect(row).toHaveText('Welcome email draft');
});

test('Stop shows only while a helper works', async ({ page }) => {
  await page.goto('/?select=s-basil');
  await expect(page.locator('.composer .stop')).toBeVisible();
  // Waiting for you: nothing to stop.
  await page.goto('/?select=s-sorrel');
  await expect(page.locator('.composer textarea')).toBeVisible();
  await expect(page.locator('.composer .stop')).toHaveCount(0);
});

test('a helper that fell asleep says so, and a message wakes it', async ({ page }) => {
  await page.goto('/?select=s-thyme');
  const row = page.locator('.row', { hasText: 'Release notes for 2.4' });
  await expect(row.locator('.st')).toHaveText('Asleep');
  await expect(page.locator('.resting')).toContainText('fell asleep after waiting a while');
  await page.locator('.composer textarea').fill('Make a shorter version for the email.');
  await page.locator('.composer textarea').press('Enter');
  await expect(page.locator('.toast')).toContainText('waking up to read it');
  // Until its agent is ready, it says it is waking, not waiting.
  await expect(row.locator('.st')).toHaveText('Waking up');
  await expect(page.locator('.working')).toContainText('Waking up');
  await expect(row.locator('.st', { hasText: /Asleep|Waking up/ })).toHaveCount(0, { timeout: 8000 });
});

test('the message box sends once, keeps drafts and brings back what was sent', async ({ page }) => {
  await page.goto('/?select=s-basil');
  const box = page.getByPlaceholder(/Message Welcome email draft/);
  const mine = page.locator('#pane-body .chat-inner').getByText('Only once please', { exact: true });
  // Enter twice in a row sends one message.
  await box.fill('Only once please');
  await box.evaluate((ta) => {
    for (let i = 0; i < 2; i++) ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  });
  await expect(mine).toHaveCount(1);
  await page.waitForTimeout(300);
  await expect(mine).toHaveCount(1);
  // Enter that confirms an input-method word does not send.
  await box.fill('こんにちは');
  await box.evaluate((ta) => ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })));
  await expect(box).toHaveValue('こんにちは');
  // ↑ in an empty box brings back the last message; ↓ returns to the draft.
  await box.fill('');
  await box.press('ArrowUp');
  await expect(box).toHaveValue('Only once please');
  await box.press('ArrowDown');
  await expect(box).toHaveValue('');
  // A draft waits through switching helpers and a restart.
  await box.fill('Half a thought');
  await back(page);
  await page.locator('#rows .row', { hasText: 'time zone' }).first().click();
  await expect(page.getByPlaceholder(/Message Welcome email draft/)).toHaveCount(0);
  await back(page);
  await page.locator('#rows .row', { hasText: 'Welcome email draft' }).first().click();
  await expect(box).toHaveValue('Half a thought');
  await page.reload();
  await expect(page.getByPlaceholder(/Message Welcome email draft/)).toHaveValue('Half a thought');
});

test('keyboard shortcuts move between helpers and tabs, and ⌘/ lists them', async ({ page }) => {
  await page.goto('/?select=s-basil');
  const current = page.locator('#rows .row[aria-current="true"] .rn');
  await expect(current).toHaveText('Welcome email draft');
  await page.keyboard.press('Meta+Alt+ArrowDown');
  await expect(current).not.toHaveText('Welcome email draft');
  await page.keyboard.press('Meta+Alt+ArrowUp');
  await expect(current).toHaveText('Welcome email draft');
  // ⌘J goes to a helper with a question for you.
  await page.keyboard.press('Meta+j');
  await expect(page.locator('#rows .row[aria-current="true"]')).toHaveClass(/needs/);
  // ⌘6 is Monitoring, ⌘1 Chat, ⌘L the message box.
  await page.keyboard.press('Meta+6');
  await expect(page.locator('.monitor')).toBeVisible();
  await page.keyboard.press('Meta+l');
  await expect(page.locator('#pane-body .composer textarea')).toBeFocused();
  // ⌘K the search box, ⌘, Settings, ⌘N a new helper.
  await page.keyboard.press('Meta+k');
  await expect(page.locator('#search')).toBeFocused();
  await page.keyboard.press('Meta+,');
  await expect(page.locator('#settings-view')).toBeVisible();
  await page.keyboard.press('Meta+n');
  await expect(page.locator('#new-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#new-dialog')).toBeHidden();
  // ⌘/ lists them all; again closes it.
  await page.keyboard.press('Meta+/');
  await expect(page.locator('#keys-dialog')).toContainText('Next helper that needs you');
  await expect(page.locator('#keys-dialog')).toContainText('Messages you sent before');
  await page.keyboard.press('Meta+/');
  await expect(page.locator('#keys-dialog')).toBeHidden();
});

test('an assistant’s own approval prompt is a card with its choices, not a message', async ({ page }) => {
  await page.goto('/?permission=s-sorrel&select=s-sorrel');
  const card = page.locator('.ask-card').filter({ hasText: 'Waiting on its own screen' });
  await expect(card).toBeVisible();
  await expect(page.locator('.ask-text').first()).toContainText('ls --color=never /tmp');
  await expect(page.locator('.keep')).toHaveCount(0);
  await card.getByRole('button', { name: 'Allow once' }).click();
  await expect(page.locator('.ask-card.answered')).toContainText('You answered Allow once');
});

test('a greenhouse page lists what needs a look on Overview, counted on its tab elsewhere', async ({ page }) => {
  await page.goto('/');
  await openGreenhouses(page);
  await page.locator('.gv-row .glink').first().click();
  const gp = page.locator('#gp');
  // No bell on the page: what needs a look is listed, not rung.
  await expect(gp.locator('.gp-look .gv-note')).not.toHaveCount(0);
  await expect(gp.locator('.notif-btn')).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/greenhouse-page.png` });
  // Seen on Overview, so another tab doesn't count them again.
  await page.locator('#gh-bar').getByRole('tab', { name: 'Advanced' }).click();
  await expect(page.locator('#gh-bar').getByRole('tab', { name: /^Overview/ }).locator('.gp-badge')).toHaveCount(0);
});

test('a starting helper’s Assistant tab shows the download on one line, then connects', async ({ page }) => {
  await page.goto('/?select=s-basil&downloading=1');
  await openView(page, /screen$/);
  const term = page.locator('.term .xterm-rows');
  await expect(term).toContainText('ready', { timeout: 15000 });
  const text = await term.innerText();
  expect(text.match(/downloading the assistant \(968 MB\)/g)).toHaveLength(1);
  expect(text).toMatch(/downloading the assistant \(968 MB\) · \ds…/);
});

test('switching helpers shows the new one at once, loading, never the old one’s chat', async ({ page }) => {
  await page.goto('/?select=s-fern&slow=1');
  const body = page.locator('#pane-body');
  await expect(body).toContainText('local time zone', { timeout: 5000 });
  await back(page);
  await page.locator('.row[data-id$="/s-basil"]').click();
  await expect(body).not.toContainText('local time zone');
  await expect(body.locator('.chat-skel')).toBeVisible();
  await expect(body.locator('.chat-skel')).toHaveCount(0, { timeout: 5000 });
});

test('a loading chat shimmers: a lighter band sweeps across its placeholder', async ({ browser }) => {
  // Motion on, as a person without reduced motion sees it.
  const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width: 1280, height: 820 }, reducedMotion: 'no-preference', storageState: test.info().project.use.storageState });
  const page = await ctx.newPage();
  await page.goto('/?select=s-fern&slow=1');
  const body = page.locator('#pane-body');
  await expect(body).toContainText('local time zone', { timeout: 5000 });
  await back(page);
  await page.locator('.row[data-id$="/s-basil"]').click();
  const bar = body.locator('.chat-skel .cs-bar').first();
  await expect(bar).toBeVisible();
  const look = await bar.evaluate((e) => {
    const cs = getComputedStyle(e);
    return { name: cs.animationName, img: cs.backgroundImage };
  });
  expect(look.name).toBe('sk-shine');
  const colours = [...new Set(look.img.match(/rgba?\([^)]*\)/g))];
  expect(colours.length).toBeGreaterThan(1);
  await ctx.close();
});

test('a helper whose log comes later stays loading, never a bare chat first', async ({ page }) => {
  await page.goto('/?select=s-fern&slow=1&slowtx=1');
  const body = page.locator('#pane-body');
  await expect(body).toContainText('local time zone', { timeout: 8000 });
  await back(page);
  await page.locator('.row[data-id$="/s-basil"]').click();
  // Its record is back after 1.5 s, its log after 3 s: still loading between.
  await page.waitForTimeout(2200);
  await expect(body.locator('.chat-skel')).toBeVisible();
  await expect(body.locator('.msg-you')).toHaveCount(0);
  if (process.env.SHOTS) await body.screenshot({ path: `${process.env.SHOTS}/chat-skel.png` });
  await expect(body.locator('.chat-skel')).toHaveCount(0, { timeout: 5000 });
  await expect(body.locator('.msg-you').first()).toBeVisible();
});

test('a message that hasn’t gone in says why, as the helper reports it', async ({ page }) => {
  const note = page.locator('.queued-note');
  await page.goto('/?select=s-basil&stuck=s-basil&why=input');
  await expect(note).toContainText(/^Stuck · 1m \d\ds · Claude Code’s input box has text tiny couldn’t clear/);
  // The wait counts up while you look.
  const first = await note.innerText();
  await expect(note).not.toHaveText(first, { timeout: 8000 });
  await expect(note).toHaveClass(/warn/);
  if (process.env.SHOTS) await page.locator('#pane-body').screenshot({ path: `${process.env.SHOTS}/wait-input.png` });
  await note.getByRole('button', { name: 'Open the Assistant tab' }).click();
  await expect(page.locator('#pane-body .tabbar .seg button', { hasText: 'Assistant' })).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/?select=s-basil&stuck=s-basil&why=starting');
  await expect(note).toContainText(/^Not delivered yet · 1m \d\ds · Claude Code is still starting$/);
  await page.goto('/?select=s-basil&stuck=s-basil&why=approval');
  await expect(note).toContainText('approval prompt is open. Answer it first');
  // No word from the helper: only how long it has waited, no made-up reason.
  await page.goto('/?select=s-basil&stuck=s-basil');
  await expect(note).toHaveText(/^Not delivered yet · 1m \d\ds$/);
});

test('a greenhouse still connecting shows placeholder rows, as many as it had', async ({ page }) => {
  await page.goto('/');
  const real = await page.locator('#rows .row:not(.skel)[data-id]').count();
  await page.goto('/?slowfleet=1');
  await expect(page.locator('.skel-label')).toContainText('helpers…');
  await expect(page.locator('#rows .row.skel')).toHaveCount(Math.min(real, 4));
  if (process.env.SHOTS) await page.locator('#rows').screenshot({ path: `${process.env.SHOTS}/skeleton.png` });
  await expect(page.locator('#rows .row.skel')).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator('.skel-label')).toHaveCount(0);
});

test('New helper: models by name, no greenhouse field with one, sizes capped at the biggest machine', async ({ page }) => {
  await page.goto('/');
  await pickNew(page, page.locator('#new-btn'));
  const dlg = page.locator('#new-dialog');
  // The demo has one greenhouse: nothing to pick.
  await expect(dlg.locator('#new-garden-row')).toBeHidden();
  const model = dlg.locator('#new-model-pick');
  await expect(model.locator('option')).toHaveText(['Default', 'Opus · most capable', 'Sonnet · balanced', 'Haiku · fastest', 'Other…']);
  await model.selectOption('sonnet');
  await expect(dlg.locator('#new-model')).toBeHidden();
  await expect(dlg.locator('#new-model')).toHaveValue('sonnet');
  // Gemini's names; one Claude's Gemini doesn't know falls back to Default.
  await dlg.locator('#new-agent button[data-agent=gemini]').click();
  await expect(model).toHaveValue('');
  await expect(model.locator('option')).toContainText(['Pro · most capable', 'Flash · faster']);
  await model.selectOption({ label: 'Other…' });
  await expect(dlg.locator('#new-model')).toBeVisible();
  await dlg.locator('#new-model').fill('gemini-3.1-pro-preview');
  // Sizes: the demo's machine has 4 cores and 8 GB.
  await dlg.locator('details.advanced summary').click();
  await expect(dlg.locator('#new-cpu')).toHaveAttribute('placeholder', 'default · up to 4');
  await dlg.locator('#new-cpu').fill('6');
  await expect(dlg.locator('#new-size-note')).toContainText('has 4 CPUs');
  if (process.env.SHOTS) await dlg.screenshot({ path: `${process.env.SHOTS}/new-helper.png` });
  await dlg.getByRole('button', { name: 'Start helper' }).click();
  await expect(dlg).toBeVisible(); // refused: no machine that big
  await dlg.locator('#new-cpu').fill('2');
  await expect(dlg.locator('#new-size-note')).toBeHidden();
});

test('a greenhouse failing its first asks after launch is connecting, not asleep', async ({ page }) => {
  await page.goto('/?fleetfail=2');
  // The filter row says how it stands, where the chips go.
  const st = page.locator('#filter-state');
  await expect(page.locator('.skel-label')).toBeVisible();
  await expect(st).toBeVisible();
  await expect(st).toContainText('connecting');
  await expect(st).not.toContainText('asleep');
  await expect(st.locator('.gdot')).not.toHaveClass(/asleep/);
  await expect(page.locator('#rows .row:not(.skel)[data-id]').first()).toBeVisible({ timeout: 6000 });
  await expect(page.locator('.skel-label')).toHaveCount(0);
});

test('going back to a helper shows its conversation at once', async ({ page }) => {
  await page.goto('/?select=s-fern');
  const body = page.locator('#pane-body');
  await expect(body).toContainText('local time zone');
  await back(page);
  await page.locator('.row[data-id$="/s-basil"]').click();
  await expect(body.locator('.chat-skel')).toHaveCount(0);
  await page.goto('/?select=s-basil&slow=1');
  await expect(body.locator('.chat-skel')).toHaveCount(0, { timeout: 8000 });
  await back(page);
  await page.locator('.row[data-id$="/s-fern"]').click();
  await expect(body).toContainText('local time zone', { timeout: 8000 });
  await back(page);
  await page.locator('.row[data-id$="/s-basil"]').click();
  // Seen a moment ago: no loading, though the greenhouse answers slowly.
  await expect(body.locator('.chat-skel')).toHaveCount(0, { timeout: 300 });
  await expect(body.locator('.msg-you').first()).toBeVisible({ timeout: 300 });
});

test('a message from another helper shows as theirs, not yours', async ({ page }) => {
  await page.goto('/?select=s-fern&peer=s-fern');
  const peer = page.locator('.msg-peer');
  await expect(peer).toBeVisible();
  await expect(peer.locator('.peer-who')).toHaveText(/^From /);
  await expect(peer.locator('.peer-text')).toHaveText('Can you review the checkout fix on branch fix-wait?');
  await expect(page.locator('.msg-you', { hasText: 'another coding agent' })).toHaveCount(0);
});

test('a run starts from New and its page shows its seats voting', async ({ page }) => {
  await page.goto('/');
  // The decided panel shows its winner and the summary; the open council is voting.
  await page.locator('#rows .row.run', { hasText: 'Review panel' }).click();
  const rp = page.locator('#run-page');
  await expect(page.locator('#pane-body .tabbar .run-pill')).toHaveText('Decided: approve');
  await expect(rp.locator('.run-summary')).toContainText('retry loop');
  // Clean up is offered for the finished run only.
  await rp.getByRole('button', { name: 'Clean up this run’s seats' }).click();
  await expect(rp.getByRole('button', { name: 'Clean up this run’s seats' })).toHaveCount(0);
  await page.locator('#back').click();
  await page.locator('#rows .row.run', { hasText: 'Council' }).click();
  await expect(page.locator('#pane-body .tabbar .run-pill')).toContainText('Voting');
  await expect(rp.locator('.run-seat:not(.lead)')).toHaveCount(3);
  await expect(rp.getByRole('button', { name: 'Clean up this run’s seats' })).toHaveCount(0);

  await pickNew(page, page.locator('#new-btn'), 'New run');
  const form = page.locator('#run-dialog .run-form');
  // A playbook this greenhouse can't run yet says why and can't be picked.
  const panelBook = form.locator('.run-book', { hasText: 'Review panel' });
  await expect(panelBook.locator('.run-why')).toHaveText('Needs Gemini sign-in');
  await expect(form.locator('.run-needs')).toContainText('Some playbooks can’t run here yet');
  await expect(form.locator('.run-needs li > span')).toHaveText(['Sign in to Gemini']);
  await expect(panelBook.locator('input')).toBeDisabled();
  await form.getByText('Dispute').click();
  // Checking first: an empty question is refused before anything starts.
  await form.getByRole('button', { name: 'Check' }).click();
  await form.locator('textarea').fill('Monorepo or split repos?');
  await form.getByRole('button', { name: 'Check' }).click();
  await expect(form.locator('.run-check')).toContainText('Monorepo or split repos?');
  await form.getByRole('button', { name: 'Start run' }).click();
  await expect(page.locator('#run-dialog')).not.toBeVisible();
  await expect(page.locator('#rows .row.run').first()).toContainText('Monorepo or split repos?');
});

test('every New button asks: a helper or a run', async ({ page }) => {
  await page.goto('/');
  await page.locator('#new-btn').click();
  const menu = page.locator('#menu');
  await expect(menu.getByRole('button')).toHaveText(['New helper', 'New run']);
  await menu.getByRole('button', { name: 'New run' }).click();
  const d = page.locator('#run-dialog');
  await expect(d.getByRole('heading', { name: 'New run' })).toBeVisible();
  await expect(d.locator('.run-book').first()).toBeVisible();
  await d.getByRole('button', { name: 'Cancel' }).click();
  await expect(d).not.toBeVisible();
});

test('New run: what keeps playbooks from running is said once, as steps with the way to each', async ({ page }) => {
  await page.goto('/?unready=many');
  await expect(page.locator('#rows .row').first()).toBeVisible();
  await pickNew(page, page.locator('#new-btn'), 'New run');
  const d = page.locator('#run-dialog');
  const needs = d.locator('.run-needs');
  await expect(needs).toContainText('No playbook can run in this greenhouse yet');
  // Each step once, in plain words, however many playbooks share it.
  await expect(needs.locator('li > span')).toHaveText(['Let Gemini reach the sites it needs', 'Sign in to Codex']);
  await expect(d).not.toContainText('googleapis.com');
  await expect(d).not.toContainText('tiny setup');
  // Each card says what it needs in a few words, in its words' column.
  const book = d.locator('.run-book').first();
  await expect(book.locator('.run-why')).toHaveText('Needs Gemini internet access and Codex sign-in');
  const words = await book.locator('b').boundingBox();
  const why = await book.locator('.run-why').boundingBox();
  expect(Math.abs(why.x - words.x)).toBeLessThan(2);
  expect((await d.boundingBox()).width).toBeGreaterThan(880);
  // A step's button opens the tab that takes it.
  await needs.getByRole('button', { name: 'Open Sign-ins' }).click();
  await expect(d).not.toBeVisible();
  await expect(page.locator('#gh-bar [role=tab]', { hasText: 'Sign-ins' })).toHaveAttribute('aria-selected', 'true');
});

test('the map shows each greenhouse with its runs, and offers ones found beside them', async ({ page }) => {
  await page.goto('/');
  await page.locator('.top-btn[data-view="map"]').click();
  const mv = page.locator('#mv');
  const zone = mv.locator('.mv-zone').first();
  await expect(zone.locator('.mv-star')).toHaveCount(2);
  // A run's seats sit on its ring; the council is still voting.
  await expect(zone.locator('.mv-star', { hasText: 'Council' }).locator('.mv-seat')).toHaveCount(3);
  await expect(zone.locator('.mv-star', { hasText: 'Council' }).locator('.mv-seat.s-pending')).toHaveCount(1);
  await expect(zone.locator('.mv-star', { hasText: 'Review panel' }).locator('rect.mv-seat')).toHaveCount(1);
  const found = mv.locator('.mv-found-row', { hasText: 'design-team' });
  await expect(found).toContainText('tiny 0.19.45');
  await found.getByRole('button', { name: 'Add' }).click();
  await expect(mv.locator('.mv-found-row')).toHaveCount(0);
  // Looking again is an icon in the heading's corner, not a text button.
  const again = mv.locator('.mv-found .gp-sec-head').getByRole('button', { name: 'Look again' });
  await expect(again).toBeVisible();
  await expect(again).toHaveText('');
  await again.click();
  await expect(mv.locator('.mv-found').getByRole('button', { name: 'Look again' })).toBeEnabled();
  // A run opens its own page.
  await zone.locator('.mv-star', { hasText: 'Council' }).click();
  await expect(page.locator('#run-page')).toBeVisible();
  await expect(page.locator('#pane-body .tabbar .who-name')).toHaveText('Council');
});

test('the list has a chip per project, and the switcher a row per greenhouse', async ({ page }) => {
  await page.goto('/');
  const chips = page.locator('#filters .chip[data-project]');
  await expect(chips).toHaveCount(3);
  await expect(chips.nth(1)).toContainText('emails');
  await expect(chips.nth(1).locator('.chip-n')).toHaveText('2');
  await expect(chips.nth(2)).toContainText('website');
  // A project chip hides the other helpers, not the chips.
  await chips.nth(1).click();
  await expect(page.locator('#rows .row', { hasText: 'New pricing page' })).toHaveCount(0);
  await expect(chips.nth(2)).toBeVisible();
  // The switcher has a row per greenhouse, and Add greenhouse.
  await page.locator('#gh-switch').click();
  const items = page.locator('#gh-menu [role=menuitem][data-key]');
  await expect(items.first().locator('.gh-name')).toHaveText('Greenhouse');
  await expect(items.first()).toHaveAttribute('aria-current', 'true');
  await page.locator('#gh-menu').getByRole('menuitem', { name: 'Add greenhouse' }).click();
  await expect(page.locator('#add-view')).toBeVisible();
  // The Add greenhouse page is no section's: nothing in the top bar is marked.
  await expect(page.locator('.top-btn[aria-current=true]')).toHaveCount(0);
});

test('greenhouses are not a section of their own: All greenhouses opens from the switcher', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.top-btn[data-view=gardens]')).toHaveCount(0);
  await openGreenhouses(page);
  await expect(page.locator('#gv-rows .gv-row, #gv-rows > *').first()).toBeVisible();
  // Its Back returns to the helpers, where it was opened from.
  await page.locator('#gv-list .back').click();
  await expect(page.locator('#list')).toBeVisible();
});

test('an old runtime is marked on the Advanced tab of the greenhouse bar, not with a button in the helper list', async ({ page }) => {
  await page.goto('/?oldruntime=1');
  await expect(page.locator('#rows .row').first()).toBeVisible();
  // Nothing about runtimes in the helper list, and no projects to pick.
  await expect(page.locator('#list').getByRole('button', { name: /Update/ })).toHaveCount(0);
  await expect(page.locator('#filters .chip[data-project]')).toHaveCount(1);
  await expect(page.locator('#filter-new')).toHaveCount(0);
  // The Advanced tab, where Update runtime is, carries a small mark that
  // says why, from the list already.
  const adv = page.locator('#gh-bar').getByRole('tab', { name: 'Advanced' });
  await expect(adv.locator('.gp-dot')).toBeVisible();
  await expect(adv).toHaveAttribute('title', /update/i);
  // And on its page.
  await openGreenhouses(page);
  await page.locator('#gv-rows .glink').first().click();
  await expect(adv.locator('.gp-dot')).toBeVisible();
});

test('a click in the helper list lands even when the list redraws between press and release', async ({ page }) => {
  await page.goto('/');
  const row = page.locator('#rows .row').nth(1);
  const name = await row.locator('.rn, b').first().textContent();
  const box = await row.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  // Longer than the list's refresh: without holding the redraw, the
  // pressed row is replaced and the click goes nowhere.
  await page.waitForTimeout(3000);
  await page.mouse.up();
  await expect(page.locator('#rows .row[aria-current=true]')).toContainText(name.trim());
});

test('opening a helper in another greenhouse switches the list to it', async ({ page }) => {
  await page.goto('/?second=1');
  await expect(page.locator('#gh-switch .gh-sw-name')).toHaveText('Greenhouse');
  await pickNew(page, page.locator('#new-btn'));
  await page.locator('#new-garden').selectOption({ label: 'Office' });
  await page.locator('#new-dialog textarea[name=task]').fill('Tidy the office wiki');
  await page.getByRole('button', { name: 'Start helper' }).click();
  await expect(page.locator('#gh-switch .gh-sw-name')).toHaveText('Office');
  await back(page);
  await expect(page.locator('#rows .row[aria-current=true]')).toContainText('Tidy the office wiki');
});

/* Projects (were channels): chips above the list filter it; a project's
   page holds its topic, brief, New helper here and Archive. */
test.describe('projects', () => {
  const chip = (page, name) => page.locator(`#filters .chip[data-project="${name}"]`);
  const ids = (page) => page.locator('#rows .row[data-id]').evaluateAll((rs) => rs.map((r) => r.dataset.id.split('/').pop()).sort());

  test('the list has project chips instead of sections', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#rows .row')).toHaveCount(11);
    const texts = (await page.locator('#filters .chip[data-project]').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim());
    expect(texts[0]).toBe('All 11');
    expect(texts).toContain('emails 2');
    expect(texts).toContain('website 2');
    await expect(chip(page, '')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#filter-new')).toHaveText('Project');
    const text = await page.locator('#list').innerText();
    expect(text).not.toMatch(/\bchannels?\b/i);
    expect(text).not.toMatch(/\bDirect\b/);
    await expect(page.locator('#rows .chan, #rows [class*="chan-"]')).toHaveCount(0);
    // No greenhouse header over the rows: the top bar names it. Its plan
    // rings sit at the right end of the filter row.
    await expect(page.locator('#rows .group')).toHaveCount(0);
    await expect(page.locator('#filters .plan')).toHaveCount(2);
    const box = await page.locator('#filters').boundingBox();
    expect(box.height).toBe(40);
  });

  test('a chip filters the list', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#rows .row')).toHaveCount(11);
    await chip(page, 'website').click();
    await expect(chip(page, 'website')).toHaveAttribute('aria-pressed', 'true');
    await expect(chip(page, '')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#rows .row')).toHaveCount(2);
    expect(await ids(page)).toEqual(['s-mint', 's-rue']);
    await chip(page, 'emails').click();
    await expect(page.locator('#rows .row')).toHaveCount(2);
    expect(await ids(page)).toEqual(['s-basil', 's-sorrel']);
    await chip(page, '').click();
    await expect(chip(page, '')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#rows .row')).toHaveCount(11);
  });

  test('a chip marks what needs you, and ⌘J reaches past the filter', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#rows .row')).toHaveCount(11);
    await chip(page, 'website').click();
    await expect(page.locator('#rows .row')).toHaveCount(2);
    // The emails chip lists a helper that needs you: it says so.
    await expect(chip(page, 'emails')).toHaveClass(/needs/);
    await expect(chip(page, 'emails').locator('.chip-need')).toBeVisible();
    await expect(chip(page, 'emails')).toHaveAttribute('aria-label', 'emails — 1 needs you');
    await expect(chip(page, 'emails')).toHaveAttribute('title', /1 needs you/);
    await expect(chip(page, '')).not.toHaveClass(/needs/);
    // From website's amber helper, the others still count, hidden or not.
    await page.locator('#rows .row[data-id$="/s-rue"]').click();
    await expect(page.locator('#pane')).toBeVisible();
    const next = page.locator('#next-needs');
    await expect(next).toBeVisible();
    await expect(next).toHaveText(/Next that needs you · [1-9]/);
    await page.keyboard.press('Meta+j');
    await expect(page.locator('#rows .row[aria-current="true"]')).toHaveAttribute('data-id', /\/s-basil$/);
    await expect(page.locator('#pane-body .tabbar .who-name')).toHaveText('Welcome email draft');
    await expect(chip(page, '')).toHaveAttribute('aria-pressed', 'true');
    await expect(chip(page, 'website')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#toast')).not.toContainText('No helper needs you');
  });

  test('a child follows its parent\'s project', async ({ page }) => {
    await page.goto('/?kidnoproject=1');
    await expect(chip(page, 'emails')).toHaveText(/emails\s*2/);
    await chip(page, 'emails').click();
    await expect(page.locator('#rows .row')).toHaveCount(2);
    expect(await ids(page)).toEqual(['s-basil', 's-sorrel']);
  });

  test('Brief opens the project\'s page', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#rows .row')).toHaveCount(11);
    await expect(page.locator('#filter-brief')).toBeHidden();
    await chip(page, 'website').click();
    const brief = page.locator('#filter-brief');
    await expect(brief).toBeVisible();
    await brief.click();
    const pv = page.locator('#project-view');
    await expect(pv).toBeVisible();
    await expect(page.locator('#list')).toBeHidden();
    await expect(pv.locator('h1')).toHaveText('website');
    await expect(pv.locator('input[name=title]')).toHaveValue('Website');
    await expect(pv.locator('textarea[name=topic]')).toHaveValue(/Vite \+ Vue/);
    await expect(pv.getByLabel('Topic', { exact: true })).toHaveValue('Website');
    await expect(pv.getByLabel('Brief', { exact: true })).toHaveValue(/Vite \+ Vue/);
    await expect(pv.getByRole('button', { name: 'New helper here' })).toBeVisible();
    await expect(pv.getByRole('button', { name: 'Archive' })).toBeVisible();
    // Its bar is the page's 44 px sub-bar.
    expect((await pv.locator('.gp-bar').boundingBox()).height).toBe(44);
    await pv.locator('.back').click();
    await expect(page.locator('#list')).toBeVisible();
    await expect(chip(page, 'website')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#rows .row')).toHaveCount(2);
  });

  test('New helper here starts a helper in the project', async ({ page }) => {
    await page.goto('/');
    await chip(page, 'website').click();
    await page.locator('#filter-brief').click();
    await page.locator('#project-view').getByRole('button', { name: 'New helper here' }).click();
    await expect(page.locator('#new-channel')).toHaveValue('website');
    await page.locator('#new-dialog textarea[name=task]').fill('Write the getting started page');
    await page.getByRole('button', { name: 'Start helper' }).click();
    await expect(page.locator('#pane')).toBeVisible();
    await back(page);
    await expect(chip(page, 'website')).toHaveText(/website\s*3/);
  });

  test('saving a brief answers at once and keeps what was typed', async ({ page }) => {
    await page.goto('/');
    await chip(page, 'website').click();
    await page.locator('#filter-brief').click();
    const pv = page.locator('#project-view');
    const ta = pv.locator('textarea[name=topic]');
    await ta.fill('The marketing site. Plain words; run npm test before saying done.');
    await page.evaluate(() => { window.__slow = 1500; });
    const save = pv.getByRole('button', { name: 'Save' });
    await save.click();
    await expect(save).toHaveAttribute('aria-busy', 'true');
    await expect(ta).toHaveValue('The marketing site. Plain words; run npm test before saying done.');
    await expect(save).not.toHaveAttribute('aria-busy', 'true', { timeout: 8000 });
    await page.evaluate(() => { window.__slow = 0; });
    const call = await page.evaluate(() => window.__calls.find((c) => c.name === 'UpdateChannel'));
    expect(call && call.end).toBeTruthy();
    await pv.locator('.back').click();
    await page.locator('#filter-brief').click();
    await expect(pv.locator('textarea[name=topic]')).toHaveValue('The marketing site. Plain words; run npm test before saying done.');
  });

  test('+ Project makes a project', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#rows .row')).toHaveCount(11);
    await page.locator('#filter-new').click();
    const d = page.locator('#chan-dialog');
    await expect(d).toBeVisible();
    expect((await d.boundingBox()).width).toBeGreaterThanOrEqual(480);
    await expect(d).not.toContainText(/channel/i);
    const go = d.getByRole('button', { name: 'Create project' });
    await d.locator('input[name=name]').fill('Web Site');
    await expect(d.locator('.hint.warn')).toContainText('lowercase');
    await expect(go).toBeDisabled();
    await d.locator('input[name=name]').fill('docs');
    await go.click();
    await expect(d).toBeHidden();
    await expect(chip(page, 'docs')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#list')).toBeVisible();
    await expect(page.locator('#rows .row')).toHaveCount(0);
    await expect(page.locator('#rows')).toContainText('No helpers in docs yet');
  });

  test('archiving the active project falls back to All', async ({ page }) => {
    await page.goto('/');
    await chip(page, 'emails').click();
    await page.locator('#filter-brief').click();
    await page.locator('#project-view').getByRole('button', { name: 'Archive' }).click();
    await expect(page.locator('#list')).toBeVisible();
    await expect(chip(page, '')).toHaveAttribute('aria-pressed', 'true');
    await expect(chip(page, 'emails')).toHaveCount(0);
    await expect(page.locator('#filter-brief')).toBeHidden();
    await expect(page.locator('#rows .row')).toHaveCount(11);
    // Archived projects wait behind Archived, where each can come back.
    await page.locator('#filter-archived').click();
    await page.locator('#menu').getByRole('button', { name: 'emails' }).click();
    await page.locator('#project-view').getByRole('button', { name: 'Unarchive' }).click();
    await expect(page.locator('#project-view').getByRole('button', { name: 'Archive' })).toBeVisible();
    await page.locator('#project-view .back').click();
    await expect(chip(page, 'emails')).toHaveCount(1);
    await expect(page.locator('#filter-archived')).toBeHidden();
  });

  test('Read again reads the list again', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#rows .row')).toHaveCount(11);
    const read = page.locator('#gh-read');
    await expect(read).toHaveText('Read just now');
    await page.evaluate(() => { window.__slow = 1500; });
    const again = page.locator('#gh-reread');
    await again.evaluate((b) => { b.dataset.mark = '1'; });
    await again.click();
    await expect(again).toHaveAttribute('aria-busy', 'true');
    await expect(again).not.toHaveAttribute('aria-busy', 'true', { timeout: 8000 });
    // The same button all along: the list's redraws leave the row alone.
    await expect(again).toHaveAttribute('data-mark', '1');
    await expect(read).toHaveText('Read just now');
    // Nothing read for a while: it counts.
    await page.evaluate(() => { window.__slow = 10000; });
    await expect(read).toHaveText(/^Read \d+ s ago$/, { timeout: 10000 });
    await page.evaluate(() => { window.__slow = 0; });
  });

  test('New helper names projects, not channels', async ({ page }) => {
    await page.goto('/');
    await chip(page, 'website').click();
    await pickNew(page, page.locator('#new-btn'));
    const row = page.locator('#new-channel-row');
    await expect(row).toBeVisible();
    const label = await row.evaluate((e) => e.firstChild.textContent.trim());
    expect(label).toBe('Project');
    const opts = await page.locator('#new-channel option').allTextContents();
    expect(opts[0]).toBe('No project');
    expect(opts).toContain('website');
    expect(opts.join(' ')).not.toMatch(/channel/i);
    await expect(page.locator('#new-dialog')).not.toContainText(/channel/i);
    // The project on show is the one picked.
    await expect(page.locator('#new-channel')).toHaveValue('website');
  });

  test('a helper moves into a project and out of it', async ({ page }) => {
    await page.goto('/');
    await openHelper(page, 'Monday');
    await page.locator('.tabbar .icon-btn[aria-label=More]').click();
    await page.locator('#menu').getByRole('button', { name: 'Move to project…' }).click();
    const d = page.locator('#chan-dialog');
    await expect(d).not.toContainText(/channel|direct/i);
    await d.locator('select').selectOption('website');
    await d.getByRole('button', { name: 'Move' }).click();
    await back(page);
    await expect(chip(page, 'website')).toHaveText(/website\s*3/);
    await openHelper(page, 'Monday');
    await page.locator('.tabbar .icon-btn[aria-label=More]').click();
    await page.locator('#menu').getByRole('button', { name: 'Move to project…' }).click();
    await d.locator('select').selectOption('');
    await d.getByRole('button', { name: 'Move' }).click();
    await back(page);
    await expect(chip(page, 'website')).toHaveText(/website\s*2/);
  });

  test('moving a helper whose project is archived keeps it there unless you pick another', async ({ page }) => {
    await page.goto('/');
    await chip(page, 'website').click();
    await page.locator('#filter-brief').click();
    await page.locator('#project-view').getByRole('button', { name: 'Archive' }).click();
    await openHelper(page, 'New pricing page');
    await page.locator('.tabbar .icon-btn[aria-label=More]').click();
    await page.locator('#menu').getByRole('button', { name: 'Move to project…' }).click();
    await expect(page.locator('#chan-dialog select')).toHaveValue('website');
  });
});

test.describe('help cards', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('a section explains itself the first time, and Got it puts it away for good', async ({ page }) => {
    await page.goto('/');
    const card = page.locator('#list .tip[data-tip=projects]');
    await expect(card).toContainText('every helper started in the project reads it');
    await card.getByRole('button', { name: 'Got it' }).click();
    await expect(card).toHaveCount(0);
    await page.reload();
    await expect(page.locator('#filters .chip[data-project="website"]')).toBeVisible();
    await expect(page.locator('#list .tip[data-tip=projects]')).toHaveCount(0);
  });

  test('? brings a card back and hides it again', async ({ page }) => {
    await page.goto('/');
    await page.locator('#list .tip[data-tip=projects]').getByRole('button', { name: 'Got it' }).click();
    const q = page.locator('#list .tip-btn[data-tip=projects]');
    await q.click();
    await expect(page.locator('#list .tip[data-tip=projects]')).toBeVisible();
    await expect(q).toHaveAttribute('aria-expanded', 'true');
    await page.locator('#list .tip-btn[data-tip=projects]').click();
    await expect(page.locator('#list .tip[data-tip=projects]')).toHaveCount(0);
  });

  test('Read more opens the matching docs page', async ({ page }) => {
    await page.goto('/');
    const popup = page.waitForEvent('popup');
    await page.locator('#list .tip[data-tip=projects]').getByRole('button', { name: 'Read more' }).click();
    expect((await popup).url()).toContain('tinysystems.dev/docs/channels/');
  });

  test('Show tips again in Settings brings every card back', async ({ page }) => {
    await page.goto('/');
    await page.locator('#list .tip[data-tip=projects]').getByRole('button', { name: 'Got it' }).click();
    await page.locator('.top-btn[data-view=settings]').click();
    await page.locator('#sv').getByRole('button', { name: 'Show tips again' }).click();
    await expect(page.locator('.toast').last()).toContainText(/tips/i);
    await toHelpers(page);
    await expect(page.locator('#list .tip[data-tip=projects]')).toBeVisible();
  });

  test('a helper, a project, a run, Map and Greenhouses each explain themselves', async ({ page }) => {
    await page.goto('/?select=s-basil');
    const helper = page.locator('#pane-body .tip[data-tip=helper]');
    await expect(helper).toContainText('Changes shows what it changed');
    await helper.getByRole('button', { name: 'Got it' }).click();
    await expect(helper).toHaveCount(0);
    await page.locator('#pane-body .tabbar .tip-btn[data-tip=helper]').click();
    await expect(page.locator('#pane-body .tip[data-tip=helper]')).toBeVisible();

    await back(page);
    await page.locator('#filters .chip[data-project="website"]').click();
    await page.locator('#filter-brief').click();
    await expect(page.locator('#project-view .tip[data-tip=project]')).toContainText('keep the old one');

    await page.locator('.top-btn[data-view=map]').click();
    await expect(page.locator('#mv .tip[data-tip=map]')).toBeVisible();

    await openGreenhouses(page);
    await expect(page.locator('#gv-list .tip[data-tip=greenhouses]')).toBeVisible();
    // A run's own page explains what a run is.
    await toHelpers(page);
    await page.locator('#filters .chip[data-project=""]').click();
    await page.locator('#rows .row.run').first().click();
    await expect(page.locator('#run-page .tip[data-tip=runs]')).toContainText('counts the votes');
  });
});

test('greenhouses show at once and say they are checking while a slow one answers', async ({ page }) => {
  await page.goto('/?slowhealth=1');
  await openGreenhouses(page);
  const row = page.locator('#gv-rows .gv-row').first();
  await expect(row).toBeVisible({ timeout: 1000 });
  await expect(row).toContainText('Checking');
  await expect(row.locator('.spin')).toHaveCount(1);
  await expect(row).toContainText('Sandboxed', { timeout: 5000 });
  await expect(row).not.toContainText('Checking');
});

test('the filter row has no plan ring that knows nothing', async ({ page }) => {
  await page.goto('/?deadplan=1');
  const g = page.locator('#filters');
  await expect(page.locator('#gh-switch .gh-sw-name')).toHaveText('Greenhouse');
  // A reading where every limit has reset since says nothing: no ring.
  await expect(g.locator('.plan')).toHaveCount(1);
  await expect(g.locator('.plan-pct')).not.toHaveText(/≥0%/);
});

test('a greenhouse without projects lists its helpers plainly, with + Project', async ({ page }) => {
  await page.goto('/?second=1');
  await switchTo(page, 'Office');
  await expect(page.locator('#gh-switch .gh-sw-name')).toHaveText('Office');
  await expect(page.locator('#filters .chip[data-project]')).toHaveCount(1);
  await expect(page.locator('#list')).not.toContainText('No projects yet');
  await page.locator('#filter-new').click();
  await expect(page.locator('#chan-dialog')).toBeVisible();
});

test('section help stays out of sight until you point at the section', async ({ page }) => {
  await page.goto('/');
  const head = page.locator('#filters');
  const q = head.locator('.tip-btn');
  await expect(q).toHaveCSS('opacity', '0');
  await head.hover();
  await expect(q).toHaveCSS('opacity', '1');
});

test('plan rings say their number only near the limit, so the chips fit', async ({ page }) => {
  await page.goto('/');
  const g = page.locator('#filters');
  await expect(g.locator('.plan')).toHaveCount(2);
  await expect(g.locator('.plan-pct').first()).toBeHidden();
  const chips = page.locator('#chips');
  expect(await chips.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
});

test('waking a greenhouse says so the whole time, through the list redrawing', async ({ page }) => {
  await page.goto('/?asleep=1');
  await openGreenhouses(page);
  const row = page.locator('.gv-row').first();
  await expect(row.locator('.pill')).toHaveText('Asleep', { timeout: 15000 });
  await row.getByRole('button', { name: 'Wake' }).click();
  const wake = row.getByRole('button', { name: /Wake/ });
  await expect(wake).toHaveAttribute('aria-busy', 'true');
  await expect(row.locator('.pill')).toHaveText('Waking…');
  // Past a list redraw (every 2.5 s) it is still busy, and says for how long.
  await page.waitForTimeout(3200);
  await expect(wake).toHaveAttribute('aria-busy', 'true');
  await expect(wake).toHaveAttribute('data-elapsed', /^\ds$/);
  await expect(page.locator('#toast')).toContainText('is awake', { timeout: 5000 });
  await expect(row.locator('.pill')).toHaveText('Awake', { timeout: 5000 });
});

test('work whose button has gone shows in the footer line until it ends', async ({ page }) => {
  await page.goto('/?select=s-sorrel&slowall=1500');
  await page.locator('.tabbar .icon-btn[aria-label=More]').click();
  await page.locator('#menu').getByRole('button', { name: 'Pause' }).click();
  const item = page.locator('#foot-work .foot-item');
  await expect(item).toContainText('Pause…');
  await expect(item).toHaveCount(0, { timeout: 5000 });
});

test('restarts by the greenhouse are one grey line, not your messages', async ({ page }) => {
  await page.goto('/?select=s-basil&restarts=s-basil');
  const body = page.locator('#pane-body');
  await expect(body.locator('.sys-note')).toHaveText('Restarted 3 times by the greenhouse · picked up where it left off');
  await expect(body.locator('.msg-you', { hasText: 'infrastructure restarted' })).toHaveCount(0);
  await expect(body.getByText('The task was already complete, so I’m stopping.')).toHaveCount(1);
});

/* Requests: threads between two people's helpers. Every message a helper
   wants to send is a draft card its person approves. */

const PRICING = 'A stable link to the pricing page for the welcome email';
async function openRequests(page) {
  await page.locator('.top-btn[data-view=requests]').click();
  await expect(page.locator('#requests-view')).toBeVisible();
}
async function openPricingRequest(page) {
  await openRequests(page);
  await page.locator('.rq-row', { hasText: PRICING }).click();
  await expect(page.locator('.rq-thread .rq-title')).toHaveText(PRICING);
}

test('a long request thread scrolls on its own: the list and the page heading stay put', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 520 });
  await page.goto('/');
  await openPricingRequest(page);
  const thread = page.locator('.rq-thread');
  const sizes = await thread.evaluate((e) => [e.scrollHeight, e.clientHeight]);
  expect(sizes[0]).toBeGreaterThan(sizes[1]);
  await thread.hover();
  await page.mouse.wheel(0, 600);
  await expect.poll(() => thread.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  expect(await page.locator('#requests-view').evaluate((e) => e.scrollTop)).toBe(0);
  await expect(page.locator('.rq-top h1')).toBeInViewport();
  await expect(page.locator('.rq-row', { hasText: PRICING })).toBeInViewport();
  // A refresh redraws the page and keeps the reader's place.
  const at = await thread.evaluate((e) => e.scrollTop);
  await thread.evaluate((e) => { e.dataset.old = '1'; });
  await page.locator('#gh-reread').click();
  await expect(page.locator('.rq-thread[data-old]')).toHaveCount(0);
  await expect.poll(() => page.locator('.rq-thread').evaluate((e) => e.scrollTop)).toBe(at);
  // A long name never scrolls the list sideways.
  const list = page.locator('.rq-list');
  expect(await list.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
});

test('requests list shows what waits for me', async ({ page }) => {
  await page.goto('/');
  const btn = page.locator('.top-btn[data-view=requests]');
  await expect(btn).toHaveAttribute('aria-label', 'Requests, 1 waits for you');
  await expect(btn.locator('.top-badge')).toHaveText('1');
  await openRequests(page);
  const row = page.locator('.rq-row', { hasText: PRICING });
  await expect(row.locator('.rq-kind')).toHaveText('feature');
  await expect(row.locator('.rq-other')).toHaveText('sam · New pricing page');
  await expect(row.locator('.rq-state')).toHaveText('proposed');
  await expect(row.locator('.rq-dot')).toHaveAttribute('title', 'Waits for you');
});

test('answering a draft with its suggestion sends it and the state moves', async ({ page }) => {
  await page.goto('/');
  await openPricingRequest(page);
  const thread = page.locator('.rq-thread');
  await expect(thread.locator('.rq-msg')).toHaveCount(2);
  const card = thread.locator('.ask-card.draft');
  // Options come from the draft's structure: the suggested one first, marked.
  const first = card.locator('.draft-opt').first();
  await expect(first.locator('.draft-sug')).toHaveText('suggested');
  await expect(first).toContainText('That works: /pricing is what the email will link to.');
  await expect(card.locator('.draft-opt').nth(1)).toContainText('When exactly does it ship?');
  await expect(card.getByRole('button', { name: 'Don’t send' })).toBeVisible();
  await first.getByRole('button', { name: 'Accept' }).click();
  await expect(thread.locator('.rq-head .rq-state')).toHaveText('agreed', { timeout: 5000 });
  await expect(thread.locator('.rq-msg')).toHaveCount(3);
  await expect(thread.locator('.rq-msg').last()).toContainText('That works: /pricing is what the email will link to.');
  await expect(thread.locator('.rq-msg').last()).toContainText('approved by alex');
  await expect(thread.locator('.rq-plan')).toContainText('/pricing for good');
  await expect(thread.locator('.ask-card.draft')).toHaveCount(0);
  await expect(page.locator('.top-btn[data-view=requests] .top-badge')).toBeHidden();
});

test('edit sends my own text', async ({ page }) => {
  await page.goto('/?select=s-basil');
  // The same card shows in the helper's chat.
  const card = page.locator('#pane-body .ask-card.draft');
  await expect(card.locator('.draft-opt').first().locator('.draft-sug')).toHaveText('suggested');
  await card.getByRole('button', { name: 'Edit…' }).click();
  const box = page.locator('#wizard textarea[name=text]');
  await expect(box).toHaveValue('That works: /pricing is what the email will link to.');
  await box.fill('Works for me. I’ll switch the email to /pricing tomorrow.');
  await page.locator('#wizard').getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('#wizard')).toBeHidden();
  await expect(page.locator('#pane-body .ask-card.draft.answered')).toContainText('You sent your own words', { timeout: 5000 });
  await openPricingRequest(page);
  const last = page.locator('.rq-thread .rq-msg').last();
  await expect(last).toContainText('Works for me. I’ll switch the email to /pricing tomorrow.');
});

test('don’t send leaves the thread unchanged', async ({ page }) => {
  await page.goto('/');
  await openPricingRequest(page);
  const thread = page.locator('.rq-thread');
  await thread.locator('.ask-card.draft').getByRole('button', { name: 'Don’t send' }).click();
  await expect(thread.locator('.ask-card.draft')).toHaveCount(0, { timeout: 5000 });
  await expect(thread.locator('.rq-msg')).toHaveCount(2);
  await expect(thread.locator('.rq-head .rq-state')).toHaveText('proposed');
  await expect(page.locator('.top-btn[data-view=requests] .top-badge')).toBeHidden();
});

test('opening a helper for collaboration asks what it can help with', async ({ page }) => {
  await page.goto('/?select=s-fern');
  await expect(page.locator('#rows .row[data-id$="/s-fern"] .collab-mark')).toHaveCount(0);
  await page.locator('.tabbar .icon-btn[aria-label=More]').click();
  await page.locator('#menu').getByRole('button', { name: 'Open for collaboration…' }).click();
  const about = page.locator('#wizard textarea[name=about]');
  await expect(about).toHaveValue('Fixing the checkout test that fails on Mondays');
  await expect(about).toHaveAttribute('maxlength', '200'); // tiny's limit
  await expect(page.locator('#wizard')).toContainText('everyone with access to this greenhouse');
  await about.fill('The checkout tests and the CI setup.');
  await page.locator('#wizard').getByRole('button', { name: 'Open' }).click();
  await expect(page.locator('#wizard')).toBeHidden();
  const mark = page.locator('#rows .row[data-id$="/s-fern"] .collab-mark');
  await expect(mark).toHaveAttribute('title', 'Open for collaboration: The checkout tests and the CI setup.', { timeout: 5000 });
  await page.locator('.tabbar .icon-btn[aria-label=More]').click();
  await expect(page.locator('#menu').getByRole('button', { name: 'Close for collaboration' })).toBeVisible();
  await page.locator('#menu').getByRole('button', { name: 'Close for collaboration' }).click();
  await expect(mark).toHaveCount(0, { timeout: 5000 });
});

test('a parked draft counts as needing you everywhere, while its helper still works', async ({ page }) => {
  await page.goto('/');
  // Fern's question, Rue's port and Basil's draft.
  await expect(page.locator('#helpers-badge')).toHaveText('3');
  await expect(page).toHaveTitle('Tiny Systems (3)');
  await page.locator('#gh-switch').click();
  await expect(page.locator('#gh-menu [data-key] .gh-need')).toHaveText('3 need you');
  await page.keyboard.press('Escape');
  await expect(page.locator('#gh-menu')).toBeHidden();
  const basil = page.locator('#rows .row[data-id$="/s-basil"]');
  await expect(basil.locator('.st')).toHaveText('Working');
  await expect(basil).toHaveClass(/needs/);
});

test('the chat card shows what the other side said last', async ({ page }) => {
  await page.goto('/?select=s-basil');
  const last = page.locator('#pane-body .ask-card.draft .draft-last');
  await expect(last).toContainText('sam · New pricing page');
  await expect(last).toContainText("I'll serve the page at /pricing for good");
});

test('a draft link that isn’t a web address shows as text, not a link', async ({ page }) => {
  await page.goto('/?select=s-basil&draftlink=' + encodeURIComponent('file:///etc/passwd'));
  const card = page.locator('#pane-body .ask-card.draft');
  await expect(card).toContainText('file:///etc/passwd');
  await expect(card.getByRole('button', { name: 'file:///etc/passwd' })).toHaveCount(0);
  await page.goto('/?select=s-basil&draftlink=' + encodeURIComponent('https://example.com/pr/1'));
  await expect(page.locator('#pane-body .ask-card.draft').getByRole('button', { name: 'https://example.com/pr/1' })).toBeVisible();
});

test('a greenhouse whose runtime has no requests says to update it, not the raw error', async ({ page }) => {
  await page.goto('/?requests=old');
  await openRequests(page);
  const note = page.locator('#rq .rq-note', { hasText: 'predates requests' });
  await expect(note).toContainText('This greenhouse’s runtime predates requests — update its runtime');
  await expect(page.locator('#rq')).not.toContainText('no matches for kind');
  await expect(page.locator('#rq')).not.toContainText('couldn’t read its requests');
});

test('an answered draft leaves the thread at once, even with a read already under way', async ({ page }) => {
  await page.goto('/');
  await openPricingRequest(page);
  const thread = page.locator('.rq-thread');
  await expect(thread.locator('.ask-card.draft')).toHaveCount(1);
  // A requests read starts before the answer and ends after it; nothing
  // else reads meanwhile (the fleet read is held too).
  await page.evaluate(() => { window.__hold.fleet = true; window.__hold.requests = true; });
  await page.locator('.top-btn[data-view=requests]').click();
  await thread.locator('.ask-card.draft').getByRole('button', { name: 'Don’t send' }).click();
  await expect(page.locator('.toast').last()).toContainText('Not sent');
  await page.evaluate(() => window.__release('requests'));
  await expect(thread.locator('.ask-card.draft')).toHaveCount(0, { timeout: 1500 });
  await page.evaluate(() => window.__release('fleet'));
});

test('tooltips show at once, styled, and leave the title in place afterwards', async ({ page }) => {
  await page.goto('/');
  const tile = page.locator('#many-btn');
  await expect(tile).toHaveAttribute('title', /several/);
  const label = await tile.getAttribute('title');
  await tile.hover();
  const tip = page.locator('#tip');
  await expect(tip).toBeVisible({ timeout: 300 });
  await expect(tip).toHaveText(label);
  // While shown, the native tooltip is held back.
  await expect(tile).not.toHaveAttribute('title', /./);
  await page.mouse.move(600, 400);
  await expect(tip).toBeHidden();
  await expect(tile).toHaveAttribute('title', label);
});

test('the top bar clears the window buttons, and pages sit under it', async ({ page }) => {
  await page.goto('/');
  // The traffic lights end about 78px from the window's left edge.
  const sw = await page.locator('#gh-switch').boundingBox();
  expect(sw.x).toBeGreaterThanOrEqual(84);
  await page.locator('.top-btn[data-view=settings]').click();
  const first = await page.locator('#sv h1').boundingBox();
  expect(first.y).toBeGreaterThanOrEqual(44);
});

test('a greenhouse is added from a file someone sent, with no Terminal', async ({ page }) => {
  await page.goto('/');
  await openGreenhouses(page);
  await page.locator('#add-garden').click();
  const wz = page.locator('#add-view');
  await wz.getByRole('button', { name: /A file someone sent you/ }).click();
  // The file is picked in Finder; what it holds is listed to choose from.
  await expect(wz.getByRole('heading', { name: 'Greenhouses in the file' })).toBeVisible();
  const row = wz.locator('.kf-row', { hasText: 'oci' });
  await expect(row).toContainText('100.64.0.7');
  await expect(row.locator('input[type=checkbox]')).toBeChecked();
  await row.locator('input[type=text]').fill('Oracle');
  await wz.getByRole('button', { name: 'Add greenhouse' }).click();
  // It says who the file logs in as, then the greenhouse is in the app.
  await expect(wz.locator('.kf-done')).toContainText('Connected as sam to Oracle');
  await wz.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('#gv-rows')).toContainText('Oracle');
});

test('an MCP server is added to a helper by its address, with no Claude Code on the Mac', async ({ page }) => {
  await page.goto('/?select=s-basil');
  await page.locator('.tabbar .icon-btn[aria-label=More]').click();
  await page.getByRole('button', { name: 'MCP servers…' }).click();
  const wz = page.locator('#wizard');
  await wz.getByRole('button', { name: 'Add by address' }).click();
  await wz.locator('input[name=mcp-name]').fill('Lumistack');
  await wz.locator('input[name=mcp-url]').fill('http://mcp.lumistack.example/mcp');
  await wz.getByRole('button', { name: 'Save' }).click();
  // A plain http address is refused with what to do instead.
  await expect(page.locator('.toast')).toContainText('https://');
  // Its site joins the allow-list, so it must be one site, never a whole
  // top-level name: refused, and nothing is allowed.
  const before = await page.evaluate(() => window.__allowList());
  await wz.locator('input[name=mcp-url]').fill('https://.com/mcp');
  await wz.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.toast').last()).toContainText("Use the server's address with one site's name, like https://mcp.example.com/mcp");
  expect(await page.evaluate(() => window.__allowList())).toEqual(before);
  await wz.locator('input[name=mcp-url]').fill('https://mcp.lumistack.example/mcp');
  await wz.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.toast').last()).toContainText('restarts with its MCP servers');
  expect(await page.evaluate(() => window.__allowList())).toEqual([...before, 'mcp.lumistack.example']);
  // Opened again, the helper has it, with Sign in beside it.
  await page.locator('.tabbar .icon-btn[aria-label=More]').click();
  await page.getByRole('button', { name: 'MCP servers…' }).click();
  const row = wz.locator('.mcp-row.has', { hasText: 'lumistack' });
  await expect(row).toContainText('mcp.lumistack.example');
});

test('an unreachable greenhouse has Try again, which asks at once and says the outcome', async ({ page }) => {
  await page.goto('/?asleep=1&fleetfail=999');
  await openGreenhouses(page);
  await page.locator('#gv-rows .glink').first().click();
  const again = page.locator('#gp').getByRole('button', { name: 'Try again' });
  await expect(again).toBeVisible();
  await again.click();
  await expect(again).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('.toast', { hasText: 'Still can’t reach' })).toBeVisible();
});


/* The top bar: the greenhouse switcher, its page, the sections. */

test.describe('top bar', () => {
  test('the rail is gone and the top bar names the greenhouse in full', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.rail')).toHaveCount(0);
    await expect(page.locator('#gh-switch')).toContainText(/\w{3,}/); // a full name, not one letter
    await expect(page.locator('#gh-switch')).toContainText('Greenhouse');
    await expect(page.locator('.rail-tile')).toHaveCount(0);
  });

  test('the switcher lists every greenhouse and switches the list', async ({ page }) => {
    await page.goto('/?second=1');
    await expect(page.locator('#rows .row').first()).toBeVisible();
    await page.click('#gh-switch');
    const items = page.locator('#gh-menu [role=menuitem][data-key]');
    await expect(items).toHaveCount(await page.evaluate(() => window.__targets().length));
    await expect(items).toHaveCount(2);
    await expect(items.first()).toHaveAttribute('aria-current', 'true');
    const second = items.nth(1);
    const name = await second.locator('.gh-name').textContent();
    await second.click();
    await expect(page.locator('#gh-menu')).toBeHidden();
    await expect(page.locator('#gh-switch')).toContainText(name);
    // The list is that greenhouse's: no header, its own chips.
    await expect(page.locator('#rows .group')).toHaveCount(0);
    await expect(page.locator('#filters .chip[data-project=""]')).toHaveText(/^All\s*0$/);
  });

  test('the switcher offers Add greenhouse and All greenhouses', async ({ page }) => {
    await page.goto('/');
    // An open Help menu goes away when the switcher opens.
    await page.locator('#help').click();
    await expect(page.locator('#menu')).toBeVisible();
    await page.click('#gh-switch');
    await expect(page.locator('#menu')).toBeHidden();
    const menu = page.locator('#gh-menu');
    await expect(menu).toHaveAttribute('role', 'menu');
    await expect(menu).toContainText('Add greenhouse');
    await expect(menu).toContainText('All greenhouses');
    await menu.getByRole('menuitem', { name: 'All greenhouses' }).click();
    await expect(menu).toBeHidden();
    await expect(page.locator('#gardens-view')).toBeVisible();
    await expect(page.locator('#gv-list')).toBeVisible();
  });

  test('a long name does not break the top bar at 900 px', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 700 });
    await page.goto('/?longname=1');
    await expect(page.locator('#gh-switch')).toContainText('My very long');
    const box = await page.locator('#top').boundingBox();
    expect(box.height).toBe(44);
    await expect(page.locator('#settings-btn')).toBeInViewport();
    // The name is cut short with …, and the whole of it is on hover.
    await expect(page.locator('#gh-switch')).toHaveAttribute('aria-label', /My very long greenhouse name for the office build machine/);
    const name = page.locator('#gh-switch .gh-sw-name');
    expect(await name.evaluate((n) => n.scrollWidth > n.clientWidth)).toBe(true);
  });

  test('an asleep greenhouse wakes from the switcher, which stays open until it is awake', async ({ page }) => {
    await page.goto('/?asleep=1');
    await expect(page.locator('#gh-switch .gh-dot.asleep')).toBeVisible({ timeout: 10000 });
    await page.click('#gh-switch');
    const row = page.locator('#gh-menu [role=menuitem][data-key]').first();
    await expect(row.locator('.gh-sub')).toContainText('asleep');
    const wake = row.getByRole('button', { name: /Wake/ });
    await wake.click();
    await expect(wake).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('#gh-menu')).toBeVisible();
    await expect(page.locator('#toast')).toContainText('is awake', { timeout: 8000 });
    await expect(page.locator('#gh-menu')).toBeVisible();
    await expect(page.locator('#gh-menu [data-key] .gh-sub')).toContainText('awake');
    await expect(page.locator('#gh-menu [data-key]').getByRole('button', { name: 'Wake' })).toHaveCount(0);
    await expect(page.locator('#gh-menu [data-key]').first()).toBeFocused();
  });

  test('a greenhouse that answers is awake, whatever an older look at its computer said', async ({ page }) => {
    await page.goto('/?stalevm=1');
    await expect(page.locator('#rows .row').first()).toBeVisible();
    await expect(page.locator('#gh-switch .gh-dot')).not.toHaveClass(/asleep|bad/);
    await page.click('#gh-switch');
    const row = page.locator('#gh-menu [role=menuitem][data-key]').first();
    await expect(row.locator('.gh-sub')).toContainText('awake');
    await expect(row.getByRole('button')).toHaveCount(0);
  });

  test('a computer that stops after launch offers Wake, not Try again', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#rows .row').first()).toBeVisible();
    await expect(page.locator('#gh-switch .gh-dot')).not.toHaveClass(/asleep|bad/);
    await page.evaluate(() => window.__stopVM());
    await expect(page.locator('#gh-switch .gh-dot.asleep')).toBeVisible({ timeout: 8000 });
    await page.click('#gh-switch');
    const row = page.locator('#gh-menu [role=menuitem][data-key]').first();
    await expect(row.locator('.gh-sub')).toContainText('asleep');
    await expect(row.getByRole('button', { name: 'Wake' })).toBeVisible();
    await expect(row.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  });

  test('the switcher closes on Esc and a click outside, and moves with the arrow keys', async ({ page }) => {
    await page.goto('/?second=1');
    await page.click('#gh-switch');
    const menu = page.locator('#gh-menu');
    await expect(menu.locator('[role=menuitem]').first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(menu.locator('[role=menuitem]').nth(1)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(page.locator('#gh-switch')).toBeFocused();
    await page.click('#gh-switch');
    await expect(menu).toBeVisible();
    await page.mouse.click(700, 500);
    await expect(menu).toBeHidden();
  });

  test('Helpers counts only the greenhouse on show, and a greenhouse page marks its tab', async ({ page }) => {
    await page.goto('/?second=1');
    await expect(page.locator('#helpers-badge')).toHaveText('3');
    await switchTo(page, 'Office');
    await expect(page.locator('#helpers-badge')).toBeHidden();
    // Another greenhouse needs you: the switcher says so.
    await expect(page.locator('#gh-switch .gh-others')).toBeVisible();
    await page.locator('#gh-bar').getByRole('tab', { name: 'Overview' }).click();
    await expect(page.locator('#gh-bar').getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.top-btn[aria-current=true]')).toHaveCount(0);
    await expect(page.locator('#gp h1')).toHaveText('Office');
    // Switching on a greenhouse page opens that greenhouse's page.
    await switchTo(page, 'Greenhouse');
    await expect(page.locator('#gp h1')).toHaveText('Greenhouse');
  });

  test('the version is the last line of the Help menu', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#rows .row').first()).toBeVisible();
    await page.locator('#help').click();
    await expect(page.locator('#menu > *').last()).toHaveText('Tiny Systems web demo');
  });

  test('with no greenhouse the switcher starts adding one', async ({ page }) => {
    await page.goto('/?empty=1');
    await expect(page.locator('#gh-switch')).toHaveText(/Add greenhouse/);
    // Add greenhouse opens on its own the first time; left for the list,
    // the switcher opens it again.
    const add = page.locator('#add-view');
    await expect(add).toBeVisible();
    await page.locator('#add-view .back').click();
    await expect(add).toBeHidden();
    await page.locator('#gh-switch').click();
    await expect(add).toBeVisible();
  });

  test('the switcher falls back to another greenhouse when the one on show is removed', async ({ page }) => {
    await page.goto('/?second=1');
    await switchTo(page, 'Office');
    await expect(page.locator('#gh-switch .gh-sw-name')).toHaveText('Office');
    await page.locator('#gh-bar').getByRole('tab', { name: 'Overview' }).click();
    await page.locator('#gh-bar').getByRole('tab', { name: 'Advanced' }).click();
    await page.locator('#gp').getByRole('button', { name: 'Remove…' }).click();
    await page.locator('#confirm-dialog').getByRole('button', { name: 'Remove' }).click();
    await expect(page.locator('#gh-switch .gh-sw-name')).toHaveText('Greenhouse', { timeout: 8000 });
    await page.locator('#gh-switch').click();
    await expect(page.locator('#gh-menu [role=menuitem][data-key]')).toHaveCount(1);
  });
});

test.describe('one thing at a time', () => {
  test('the list fills the window until a helper is opened', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#list')).toBeVisible();
    await expect(page.locator('#rows .row').first()).toBeVisible();
    await expect(page.locator('#pane')).toBeHidden();
    const w = await page.locator('#list').evaluate((n) => n.getBoundingClientRect().width);
    expect(w).toBeGreaterThan(await page.evaluate(() => innerWidth) - 2);
  });

  test('opening a helper fills the window and Back returns to the same scroll', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 300 });
    await page.goto('/');
    await expect(page.locator('#rows .row').nth(2)).toBeVisible();
    await page.locator('#rows').evaluate((n) => { n.scrollTop = 40; });
    expect(await page.locator('#rows').evaluate((n) => n.scrollTop)).toBe(40);
    await page.locator('#rows .row').nth(2).click();
    await expect(page.locator('#pane')).toBeVisible();
    await expect(page.locator('#list')).toBeHidden();
    await expect(page.locator('#back')).toHaveText(/Helpers/);
    await page.click('#back');
    await expect(page.locator('#list')).toBeVisible();
    await expect(page.locator('#pane')).toBeHidden();
    expect(await page.locator('#rows').evaluate((n) => n.scrollTop)).toBe(40);
  });

  test('previous and next walk the list order; position is shown', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#rows .row').first()).toBeVisible();
    const names = await page.locator('#rows .row .rn').allTextContents();
    await page.locator('#rows .row').first().click();
    await expect(page.locator('#pos')).toHaveText(`1 of ${names.length}`);
    await expect(page.locator('#prev')).toBeDisabled();
    await page.click('#next');
    await expect(page.locator('.tabbar .who-name')).toHaveText(names[1].trim());
    await expect(page.locator('#pos')).toHaveText(`2 of ${names.length}`);
    await expect(page.locator('#prev')).toBeEnabled();
    await page.click('#prev');
    await expect(page.locator('.tabbar .who-name')).toHaveText(names[0].trim());
    // The keys walk the same order, and the last one has no next.
    await page.keyboard.press('Alt+Meta+ArrowDown');
    await expect(page.locator('.tabbar .who-name')).toHaveText(names[1].trim());
    await page.locator('#rows .row').last().evaluate((b) => b.click());
    await expect(page.locator('#pos')).toHaveText(`${names.length} of ${names.length}`);
    await expect(page.locator('#next')).toBeDisabled();
  });

  test('Next that needs you jumps to a waiting helper and hides at zero', async ({ page }) => {
    await page.goto('/?select=s-sage'); // a helper that does not need you
    await expect(page.locator('#pane')).toBeVisible();
    await expect(page.locator('#next-needs')).toHaveText('Next that needs you · 3');
    await page.click('#next-needs');
    await expect(page.locator('.tabbar .who-name')).not.toHaveText('Spanish help pages');
    await expect(page.locator('#pane')).toContainText(/needs|asks|Allow|Continue|approve/i);
    // A search narrows the list to helpers that don't need you: none to jump to.
    await back(page);
    await page.locator('#search').fill('spanish');
    await openHelper(page, 'Spanish help pages');
    await expect(page.locator('#pos')).toHaveText('1 of 1');
    await expect(page.locator('#next-needs')).toBeHidden();
  });

  test('Esc goes back to the list, but not while a dialog or the composer has it', async ({ page }) => {
    await page.goto('/');
    await page.locator('#rows .row').first().click();
    await expect(page.locator('#pane')).toBeVisible();
    // The composer keeps Esc for itself.
    await page.locator('#pane-body .composer textarea').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#pane')).toBeVisible();
    await expect(page.locator('#list')).toBeHidden();
    // A dialog takes Esc first.
    await page.keyboard.press('Meta+/');
    await expect(page.locator('#keys-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#keys-dialog')).toBeHidden();
    await expect(page.locator('#pane')).toBeVisible();
    await page.locator('#pane-body .chat').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('#list')).toBeVisible();
    // ⌘[ goes back too, and the Helpers button.
    await page.locator('#rows .row').first().click();
    await page.locator('#pane-body .chat').click();
    await page.keyboard.press('Meta+BracketLeft');
    await expect(page.locator('#list')).toBeVisible();
    await page.locator('#rows .row').first().click();
    await page.locator('.top-btn[data-view=helpers]').click();
    await expect(page.locator('#list')).toBeVisible();
  });

  test('a helper found by search in another greenhouse moves the switcher', async ({ page }) => {
    await page.goto('/?second=1');
    await switchTo(page, 'Office');
    await expect(page.locator('#gh-switch .gh-sw-name')).toHaveText('Office');
    await page.locator('#search').fill('spanish');
    await openHelper(page, 'Spanish help pages');
    await expect(page.locator('#gh-switch .gh-sw-name')).toHaveText('Greenhouse');
    await back(page);
    const row = page.locator('#rows .row', { has: page.locator('.rn', { hasText: 'Spanish help pages' }) });
    await expect(row).toBeVisible();
    // While the search spans greenhouses, a column names each one's.
    await expect(row.locator('.c-gh')).toHaveText('Greenhouse');
    await page.locator('#search-clear').click();
    await expect(page.locator('#rows .c-gh')).toHaveCount(0);
    await expect(page.locator('#gh-switch .gh-sw-name')).toHaveText('Greenhouse');
    await expect(row).toBeVisible();
  });

  test('a greenhouse that stops answering leaves the open helper as it is, with Try again', async ({ page }) => {
    await page.goto('/');
    await openHelper(page, 'Spanish help pages');
    const box = page.locator('#pane-body .composer textarea');
    await box.fill('still typing');
    await expect(box).toBeFocused();
    await page.evaluate(() => window.__unreachable());
    const note = page.locator('#pane-body .quiet-note');
    await expect(note).toContainText('Greenhouse is not answering.', { timeout: 8000 });
    await expect(page.locator('#pane')).toBeVisible();
    await expect(page.locator('#list')).toBeHidden();
    await expect(box).toHaveValue('still typing');
    await expect(box).toBeFocused();
    // It answers again: Try again reads it at once, and the note goes.
    await page.evaluate(() => window.__reachable());
    await note.getByRole('button', { name: 'Try again' }).click();
    await expect(note).toHaveCount(0, { timeout: 8000 });
    await expect(page.locator('#pane')).toBeVisible();
    await expect(box).toHaveValue('still typing');
  });

  test('back from the assistant’s screen does not open it again out of sight', async ({ page }) => {
    await page.goto('/?select=s-basil');
    await expect(page.locator('#pane-body .tabbar')).toBeVisible();
    await openView(page, 'Shell');
    await expect(page.locator('#pane-body .term')).toHaveCount(1, { timeout: 8000 });
    await back(page);
    const opened = () => page.evaluate(() => window.__calls.filter((c) => c.name === 'OpenTerminal' || c.name === 'OpenShell').length);
    const before = await opened();
    await page.waitForTimeout(3500); // past a refresh
    expect(await opened()).toBe(before);
    await expect(page.locator('#pane-body .term')).toHaveCount(0);
    await expect(page.locator('#list')).toBeVisible();
  });

  test('a shortcut for the open helper brings it back from the list', async ({ page }) => {
    await page.goto('/?select=s-basil');
    await expect(page.locator('#pane-body .tabbar')).toBeVisible();
    await back(page);
    // ⌘5 opens the shell where it can be seen, not behind the list.
    await page.keyboard.press('Meta+5');
    await expect(page.locator('#pane')).toBeVisible();
    await expect(page.locator('#list')).toBeHidden();
    await expect(page.locator('#pane-body .term')).toHaveCount(1, { timeout: 8000 });
    await back(page);
    // ⌘F brings the helper back with its find bar.
    await page.keyboard.press('Meta+f');
    await expect(page.locator('#pane')).toBeVisible();
    await expect(page.locator('#pane-body .findbar')).toBeVisible();
    await page.locator('#back').click();
    await expect(page.locator('#list')).toBeVisible();
    // ⌘L brings it back with the message box focused.
    await page.keyboard.press('Meta+l');
    await expect(page.locator('#pane')).toBeVisible();
    await expect(page.locator('#pane-body .composer textarea')).toBeFocused();
  });

  test('a press on Back held across a refresh still goes back', async ({ page }) => {
    await page.goto('/?select=s-basil');
    await expect(page.locator('#pane-body .tabbar')).toBeVisible();
    const box = await page.locator('#back').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(3000); // a refresh comes and goes
    await page.mouse.up();
    await expect(page.locator('#list')).toBeVisible();
    await expect(page.locator('#pane')).toBeHidden();
  });

  test('while its greenhouse is not answering, a tab click keeps the helper open', async ({ page }) => {
    await page.goto('/');
    await openHelper(page, 'Spanish help pages');
    await page.evaluate(() => window.__unreachable());
    const note = page.locator('#pane-body .quiet-note');
    await expect(note).toContainText('Greenhouse is not answering.', { timeout: 8000 });
    await page.locator('.tabbar .seg button', { hasText: 'Changes' }).click();
    await expect(page.locator('#pane')).toBeVisible();
    await expect(page.locator('#list')).toBeHidden();
    await page.waitForTimeout(3000); // past a refresh
    await expect(page.locator('#pane')).toBeVisible();
    await expect(note).toBeVisible();
    // The footer line says so, not "0 here".
    await expect(page.locator('#foot-counts')).toHaveText('Greenhouse can’t be reached');
  });

  test('search typed on another page shows the list with what it finds', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#rows .row').first()).toBeVisible();
    await page.locator('.top-btn[data-view=map]').click();
    await expect(page.locator('#map-view')).toBeVisible();
    await page.locator('#search').fill('spanish');
    await expect(page.locator('#map-view')).toBeHidden();
    await expect(page.locator('#list')).toBeVisible();
    await expect(page.locator('#rows .row', { has: page.locator('.rn', { hasText: 'Spanish help pages' }) })).toBeVisible();
    await expect(page.locator('.top-btn[data-view=helpers]')).toHaveAttribute('aria-current', 'true');
  });

  test('a helper removed while open goes back to the list', async ({ page }) => {
    await page.goto('/');
    await openHelper(page, 'Spanish help pages');
    await page.evaluate(() => window.go.main.App.Delete(null, 's-sage'));
    await expect(page.locator('#list')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('#pane')).toBeHidden();
    await expect(page.locator('#rows .row', { has: page.locator('.rn', { hasText: 'Spanish help pages' }) })).toHaveCount(0);
  });

  test('with no greenhouse, the list says how to start once Add greenhouse is put away', async ({ page }) => {
    await page.goto('/?empty=1');
    const add = page.locator('#add-view');
    await expect(add).toBeVisible();
    await page.locator('#add-view .back').click();
    await expect(add).toBeHidden();
    await expect(page.locator('#list')).toBeVisible();
    await expect(page.locator('#rows .list-first')).toBeVisible();
    await expect(page.locator('#rows .list-first')).toContainText('Start your first helper');
  });

  test('a draft typed in the composer survives Back and reopening', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#rows .row').nth(1)).toBeVisible();
    const [first, second] = await page.locator('#rows .row .rn').allTextContents();
    await openHelper(page, first);
    const box = page.locator('#pane-body .composer textarea');
    await box.fill('half a thought');
    await back(page);
    await openHelper(page, first);
    await expect(box).toHaveValue('half a thought');
    // Through another helper and back again.
    await back(page);
    await openHelper(page, second);
    await expect(box).toHaveValue('');
    await back(page);
    await openHelper(page, first);
    await expect(box).toHaveValue('half a thought');
  });
});

/* The footer line, All greenhouses as its own page, and the greenhouse
   page's way back. */

test.describe('footer line and pages', () => {
  test('the footer line counts this greenhouse and names others that need you', async ({ page }) => {
    await page.goto('/?second=1');
    await expect(page.locator('#rows .row').first()).toBeVisible();
    await expect(page.locator('#foot-counts')).toHaveText(/\d+ here · \d+ needs? you · \d+ working/);
    await expect(page.locator('#foot-others button')).toHaveCount(0); // the only other one is empty
    await switchTo(page, 'Office');
    await expect(page.locator('#foot-counts')).toHaveText(/^0 here/);
    const other = page.locator('#foot-others button').first();
    await expect(other).toHaveText(/^Greenhouse: \d+ needs? you$/);
    const name = (await other.textContent()).split(':')[0];
    await other.click();
    await expect(page.locator('#gh-switch')).toContainText(name);
    await expect(page.locator('#list')).toBeVisible();
    await expect(page.locator('#foot-others button')).toHaveCount(0);
  });

  test('work under way shows in the footer line with elapsed time', async ({ page }) => {
    await page.goto('/?select=s-sorrel');
    await expect(page.locator('#pane-body .tabbar')).toBeVisible();
    await expect(page.locator('#activity')).toHaveCount(0); // no floating tray
    await page.evaluate(() => { window.__slow = 4500; });
    await page.locator('.tabbar .icon-btn[aria-label=More]').click();
    await page.locator('#menu').getByRole('button', { name: 'Copy to this Mac…' }).click();
    const work = page.locator('#foot-work');
    await expect(work).toContainText(/Copy/);
    await expect(work.locator('[aria-busy=true]')).toBeVisible();
    // After 3 s it says how long it has run.
    await expect(work.locator('.elapsed')).toHaveText(/^\ds$/, { timeout: 5000 });
    await expect(work.locator('[aria-busy=true]')).toHaveCount(0, { timeout: 8000 });
  });

  test('more work than fits is behind "N more", which lists the rest', async ({ page }) => {
    await page.goto('/?select=s-sorrel');
    await expect(page.locator('#pane-body .tabbar')).toBeVisible();
    await page.evaluate(() => { window.__slow = 4000; });
    await page.locator('.tabbar .icon-btn[aria-label=More]').click();
    await page.locator('#menu').getByRole('button', { name: 'Copy to this Mac…' }).click();
    await page.locator('.tabbar .icon-btn[aria-label=More]').click();
    await page.locator('#menu').getByRole('button', { name: 'Pause' }).click();
    const more = page.locator('#foot-work .foot-more');
    await expect(more).toHaveText('1 more');
    await more.click();
    await expect(page.locator('#menu')).toBeVisible();
    await expect(page.locator('#menu .menu-info')).toHaveCount(1);
  });

  test('Settings has no Greenhouses tab; All greenhouses opens from the switcher', async ({ page }) => {
    await page.goto('/');
    await page.click('#settings-btn');
    await expect(page.locator('#sv h1')).toHaveText('Settings');
    await expect(page.locator('#settings-view')).not.toContainText('Greenhouses');
    await expect(page.locator('#settings-view [role=tab]')).toHaveCount(0);
    await page.click('#gh-switch');
    await page.click('#gh-menu >> text=All greenhouses');
    await expect(page.locator('#gv-rows')).toBeVisible();
    await expect(page.locator('#gv-list h1')).toContainText('All greenhouses');
    await expect(page.locator('#gv-tabs')).toHaveCount(0);
    // No section is marked, nor the greenhouse page button.
    await expect(page.locator('#top [aria-current=true]')).toHaveCount(0);
    // Back returns to Settings, where it was opened from.
    await page.locator('#gv-list .back').click();
    await expect(page.locator('#settings-view')).toBeVisible();
  });

  test('from a greenhouse page, Helpers in the greenhouse bar goes back to the list', async ({ page }) => {
    await page.goto('/');
    const row = page.locator('#rows .row').first();
    const name = await row.locator('.rn').textContent();
    await row.click();
    await expect(page.locator('#pane')).toBeVisible();
    await page.locator('#gh-bar').getByRole('tab', { name: 'Overview' }).click();
    await expect(page.locator('#gp')).toBeVisible();
    await expect(page.locator('#gh-bar').getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.top-btn[aria-current=true]')).toHaveCount(0);
    // No Back on the page: the bar's Helpers is the way back.
    await expect(page.locator('#gp .back')).toHaveCount(0);
    await page.locator('#gh-bar .top-btn[data-view=helpers]').click();
    await expect(page.locator('#list')).toBeVisible();
    await expect(page.locator('#gh-bar [role=tab][aria-selected=true]')).toHaveCount(0);
    // All greenhouses, opened from a helper, goes back to it.
    await row.click();
    await expect(page.locator('#pane-body .tabbar')).toContainText(name);
    await page.click('#gh-switch');
    await page.click('#gh-menu >> text=All greenhouses');
    await expect(page.locator('#gv-rows')).toBeVisible();
    await page.locator('#gv-list .back').click();
    await expect(page.locator('#pane-body .tabbar')).toContainText(name);
  });

  test('back from All greenhouses goes to the list when the helper it came from is gone', async ({ page }) => {
    await page.goto('/?select=s-sorrel');
    await expect(page.locator('#pane-body .tabbar')).toBeVisible();
    await page.click('#gh-switch');
    await page.click('#gh-menu >> text=All greenhouses');
    await expect(page.locator('#gv-rows')).toBeVisible();
    // Removed from elsewhere while the page is open.
    await page.evaluate(() => window.go.main.App.Delete(window.__targets()[0], 's-sorrel'));
    // Once a refresh has read it gone (the list is drawn out of sight).
    await expect(page.locator('#rows .row[data-id$="/s-sorrel"]')).toHaveCount(0, { timeout: 8000 });
    await page.locator('#gv-list .back').click();
    await expect(page.locator('#list')).toBeVisible();
    await expect(page.locator('#pane')).toBeHidden();
  });

  test('pages sit right under the top bar, with no gap left for the window buttons', async ({ page }) => {
    await page.goto('/');
    await page.locator('#settings-btn').click();
    const h = await page.locator('#sv h1').boundingBox();
    expect(h.y).toBeGreaterThanOrEqual(44);
    expect(h.y).toBeLessThan(44 + 40);
  });
});

/* One greenhouse's own page: its tabs on the greenhouse bar, Overview
   with an About column. */

test.describe('greenhouse page', () => {
  // The greenhouse on show's page, from its Overview tab in the greenhouse
  // bar, read in full (not its loading line).
  async function openPage(page) {
    await page.locator('#gh-bar').getByRole('tab', { name: 'Overview' }).click();
    await expect(page.locator('#gp')).toBeVisible();
    await expect(page.locator('#gp .page-loading')).toHaveCount(0);
  }
  // The tabs' own words, without the counts and dots beside them.
  const tabWords = (page) => page.locator('#gh-bar .gp-tab').evaluateAll((ts) => ts.map((t) => [...t.childNodes].find((n) => n.nodeType === 3).textContent));

  test('the page has no bar of its own: its tabs are on the greenhouse bar', async ({ page }) => {
    await page.goto('/');
    await openPage(page);
    const bar = page.locator('#gh-bar');
    expect((await bar.boundingBox()).height).toBe(40);
    await expect(bar).toHaveAttribute('aria-label', 'Greenhouse: Greenhouse');
    await expect(page.locator('#gp h1')).toHaveText('Greenhouse');
    // Awake is the usual state: no word for it beside the tabs.
    await expect(bar.locator('.pill')).toBeHidden();
    await expect(bar.locator('[role=tablist] .gp-tab')).toHaveCount(5);
    expect(await tabWords(page)).toEqual(['Overview', 'People', 'Sign-ins', 'Internet', 'Advanced']);
    await expect(page.locator('#gh-bar').getByRole('tab', { name: /Assistants/ })).toHaveCount(0);
    // No header, back or tab strip on the page itself.
    await expect(page.locator('#gp .gp-bar, #gp .gp-head, #gp .gp-tabs, #gp .back, #gp [role=tab]')).toHaveCount(0);
  });

  test('Sign-ins shows what Assistants showed', async ({ page }) => {
    await page.goto('/');
    await openPage(page);
    await page.locator('#gh-bar').getByRole('tab', { name: 'Sign-ins' }).click();
    await expect(page.locator('#gp .as-card[data-agent=claude]')).toContainText('Signed in');
    await expect(page.locator('#gp .as-card')).toHaveCount(3);
    // "Sign it in…" from New helper lands on Sign-ins.
    await page.locator('#gh-bar .top-btn[data-view=helpers]').click();
    await pickNew(page, page.locator('#new-btn'));
    await page.locator('#new-agent').getByRole('radio', { name: /Gemini/ }).click();
    await page.locator('#new-agent-note').getByRole('button', { name: 'Sign it in…' }).click();
    await expect(page.locator('#gh-bar').getByRole('tab', { name: 'Sign-ins' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#gp .as-card[data-agent=gemini]')).toBeVisible();
  });

  test('People invites a person with a key file, and takes the key back', async ({ page }) => {
    await page.goto('/');
    await openPage(page);
    await page.locator('#gh-bar').getByRole('tab', { name: 'People' }).click();
    const list = page.locator('#gp .people-list');
    await expect(list.locator('.people-row')).toHaveCount(1);
    await expect(list.locator('.people-row').first()).toContainText('You');
    await page.getByRole('button', { name: 'Invite a person…' }).click();
    const name = page.locator('#wizard input[name=member]');
    await name.fill('Anna');
    await page.locator('#wizard').getByRole('button', { name: 'Make the key' }).click();
    await expect(page.locator('#toast')).toContainText('lowercase');
    await name.fill('anna');
    await page.locator('#wizard').getByRole('button', { name: 'Make the key' }).click();
    await expect(page.locator('#wizard')).toBeHidden();
    await expect(page.locator('#toast')).toContainText('A file someone sent you');
    const anna = list.locator('.people-row', { hasText: 'anna' });
    await expect(anna).toContainText('member since');
    await anna.getByRole('button', { name: 'Take back…' }).click();
    await expect(page.locator('#confirm-title')).toHaveText('Take back anna’s key?');
    await page.locator('#confirm-ok').click();
    await expect(anna).toHaveCount(0);
    await expect(page.locator('#toast')).toContainText('anna’s key no longer works');
  });

  test('Overview names the people with a key', async ({ page }) => {
    await page.goto('/?members=anna');
    await openPage(page);
    await expect(page.locator('#gp .gp-about .gp-fact', { hasText: 'People' })).toContainText('You and anna');
  });

  test('Overview has an About column', async ({ page }) => {
    await page.goto('/');
    await openPage(page);
    const about = page.locator('#gp .gp-about');
    await expect(about).toBeVisible();
    await expect(about.locator('.gp-fact', { hasText: 'Where' })).toContainText('This Mac');
    await expect(about.locator('.gp-fact', { hasText: 'Safety' })).toContainText('Sandboxed');
    await expect(about.locator('.gp-fact', { hasText: 'Internet' })).toContainText('Sites you allow');
    await expect(about.locator('.gp-fact', { hasText: 'Runtime' })).toContainText('Up to date');
    await expect(about.locator('.gp-fact', { hasText: 'People' })).toContainText('Only you');
    await expect(about.getByRole('button', { name: 'Put to sleep' })).toBeVisible();
    // It sits beside the main column, 280 px wide.
    const a = await about.boundingBox();
    const m = await page.locator('#gp .gp-main').boundingBox();
    expect(Math.round(a.width)).toBe(280);
    expect(a.x).toBeGreaterThan(m.x + m.width - 1);
    // Narrower than 860 px, it drops under the main column.
    await page.setViewportSize({ width: 820, height: 800 });
    const a2 = await about.boundingBox();
    const m2 = await page.locator('#gp .gp-main').boundingBox();
    expect(a2.y).toBeGreaterThanOrEqual(m2.y + m2.height - 1);
  });

  test('Overview counts helpers and shows them', async ({ page }) => {
    await page.goto('/?second=1');
    await switchTo(page, 'Office');
    await openGreenhouses(page);
    await page.locator('#gv-rows .gv-row', { hasText: 'Greenhouse' }).locator('.glink').click();
    const gp = page.locator('#gp');
    await expect(gp.locator('.gp-about')).toBeVisible();
    // The per-helper table is folded away; the counts line says how many.
    await expect(gp.locator('.gp-helpers:visible')).toHaveCount(0);
    await expect(gp.locator('details:not([open]) .gp-helpers')).toHaveCount(1);
    // Every helper, a run's lead and seats too.
    await expect(gp.locator('.gp-counts')).toContainText('18 helpers');
    await gp.getByRole('button', { name: 'Show them' }).click();
    await expect(page.locator('#list')).toBeVisible();
    await expect(page.locator('#gp')).toBeHidden();
    await expect(page.locator('#gh-switch .gh-sw-name')).toHaveText('Greenhouse');
  });

  test('Read again reads the page again', async ({ page }) => {
    await page.goto('/');
    await openPage(page);
    const again = page.locator('#gh-reread');
    await page.evaluate(() => { window.__slow = 1500; });
    await again.click();
    await expect(again).toBeDisabled();
    await expect(again).toHaveAttribute('aria-busy', 'true');
    await page.evaluate(() => { window.__slow = 0; });
    await expect(again).not.toHaveAttribute('aria-busy', 'true', { timeout: 10000 });
    await expect(again).toBeEnabled();
    await expect(page.locator('#gh-read')).toHaveText(/^Read (just now|\d+ s ago)$/);
  });

  test('five tabs fit on the greenhouse bar at 900 px, with a long name', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 700 });
    await page.goto('/?longname=1');
    await openPage(page);
    const r = await page.locator('#gh-bar').evaluate((b) => ({
      h: b.getBoundingClientRect().height,
      tops: [...b.querySelectorAll('.gp-tab')].map((t) => t.getBoundingClientRect().top),
      right: Math.max(...[...b.children].filter((c) => c.offsetParent).map((c) => c.getBoundingClientRect().right)), width: b.getBoundingClientRect().right,
    }));
    expect(r.h).toBe(40);
    expect(r.tops).toHaveLength(5);
    expect(new Set(r.tops).size).toBe(1);
    expect(r.right).toBeLessThanOrEqual(r.width + 0.5);
    // The whole name is on the bar's label.
    await expect(page.locator('#gh-bar')).toHaveAttribute('aria-label', /My very long greenhouse name for the office build machine/);
  });

  test('a greenhouse that falls asleep while a tab is open lands on Overview', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/');
    await openPage(page);
    await page.locator('#gh-bar').getByRole('tab', { name: 'Internet' }).click();
    await expect(page.locator('#gp .gs-hosts')).toBeVisible();
    await page.evaluate(() => window.__unreachable());
    const again = page.locator('#gp').getByRole('button', { name: 'Try again' });
    await expect(again).toBeVisible({ timeout: 10000 });
    // Its tabs stay, those that need it answering held until it does.
    await expect(page.locator('#gh-bar').getByRole('tab', { name: 'Internet' })).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('#gh-bar').getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    // Answering again, it shows Overview, not the tab it was on.
    await page.evaluate(() => window.__reachable());
    await again.click();
    await expect(page.locator('#gh-bar').getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true', { timeout: 10000 });
    expect(errors).toEqual([]);
  });

  // The sites a sign-in needs come from the greenhouse's own error: each
  // goes in by the one-site check, and one that would open a whole domain
  // is shown, never offered.
  test('a sign-in that needs plain sites allows them through the one-site check', async ({ page }) => {
    await page.goto('/?signinhosts=accounts.google.com');
    await openPage(page);
    await page.locator('#gh-bar').getByRole('tab', { name: 'Sign-ins' }).click();
    const card = page.locator('.as-card[data-agent=gemini]');
    await card.getByRole('button', { name: 'Sign in with Google (Code Assist plans only)' }).click();
    await expect(card).toContainText('Signing in needs these sites');
    await expect(card.locator('.hostlist')).toHaveText('accounts.google.com');
    await card.getByRole('button', { name: 'Allow and sign in' }).click();
    await expect(card).toContainText('With your Google account', { timeout: 10000 });
    const allowCalls = await page.evaluate(() => ['AllowSite', 'AllowHost'].map((n) => window.__calls.filter((c) => c.name === n).length));
    expect(allowCalls).toEqual([1, 0]);
  });

  test('a sign-in that needs a whole domain shows it, with no button', async ({ page }) => {
    await page.goto(`/?signinhosts=${encodeURIComponent('.com,accounts.google.com')}`);
    await openPage(page);
    await page.locator('#gh-bar').getByRole('tab', { name: 'Sign-ins' }).click();
    const card = page.locator('.as-card[data-agent=gemini]');
    await card.getByRole('button', { name: 'Sign in with Google (Code Assist plans only)' }).click();
    await expect(card.locator('.tech', { hasText: /^\.com$/ })).toBeVisible();
    await expect(card).toContainText('This would open more than one site; add it by hand under Internet if you mean to.');
    await expect(card.locator('.hostlist')).toContainText('accounts.google.com');
    await expect(card.getByRole('button', { name: 'Allow and sign in' })).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Cancel' })).toBeVisible();
    expect(await page.evaluate(() => window.__calls.filter((c) => c.name === 'AllowSite' || c.name === 'AllowHost').length)).toBe(0);
  });
});

test.describe('add greenhouse', () => {
  // Add greenhouse from the switcher.
  async function openAdd(page) {
    await page.locator('#gh-switch').click();
    await page.locator('#gh-menu').getByRole('menuitem', { name: 'Add greenhouse' }).click();
    await expect(page.locator('#add-view')).toBeVisible();
  }
  const add = (page) => page.locator('#add-view');
  // Choose where, type a name, create.
  async function create(page, where, name, more = {}) {
    await add(page).locator('#add-where').getByRole('button', { name: where }).click();
    const d = add(page).locator('#add-details');
    await d.locator('input[name=name]').fill(name);
    for (const [k, v] of Object.entries(more)) await d.locator(`input[name=${k}]`).fill(v);
    await d.getByRole('button', { name: 'Create greenhouse' }).click();
  }

  test('Add greenhouse opens a page, not a dialog', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#rows .row').first()).toBeVisible();
    await openAdd(page);
    await expect(page.locator('#wizard')).not.toHaveAttribute('open', '');
    await expect(page.locator('#top')).toBeVisible();
    await expect(page.locator('#list')).toBeHidden();
    const bar = add(page).locator('.add-bar');
    await expect(bar).toContainText('Add a greenhouse');
    expect((await bar.boundingBox()).height).toBe(44);
    await bar.locator('.back').click();
    await expect(add(page)).toBeHidden();
    await expect(page.locator('#list')).toBeVisible();
  });

  test('the three places and the details are on one page', async ({ page }) => {
    await page.goto('/');
    await openAdd(page);
    const where = add(page).locator('#add-where');
    await expect(where.getByRole('button')).toHaveCount(3);
    await where.getByRole('button', { name: /This Mac/ }).click();
    await expect(where.getByRole('button', { name: /This Mac/ })).toHaveAttribute('aria-pressed', 'true');
    const d = add(page).locator('#add-details');
    await expect(d.locator('input[name=name]')).toBeVisible();
    await expect(d.getByText('Sign helpers in')).toBeVisible();
    await expect(d.locator('details.advanced')).not.toHaveAttribute('open', '');
    await where.getByRole('button', { name: /Another computer/ }).click();
    await expect(where.getByRole('button', { name: /This Mac/ })).toHaveAttribute('aria-pressed', 'false');
    await expect(d.locator('input[name=host]')).toBeVisible();
    await expect(d.locator('input[name=user]')).toBeVisible();
    // No words a person shouldn't need: the one technical field is a "space".
    await d.locator('details.advanced summary').click();
    await expect(d).toContainText('Space name');
    await expect(d).not.toContainText(/namespace|kubernetes|cluster/i);
    // Until setup starts the right column says what it will do.
    await expect(add(page).locator('.add-right')).toContainText('Takes a few minutes. You can keep working.');
    await expect(add(page).locator('#add-steps')).toBeHidden();
  });

  test('setup shows its steps, time and log', async ({ page }) => {
    await page.goto('/?setup=ok');
    await openAdd(page);
    await page.evaluate(() => { navigator.clipboard.writeText = async (v) => { window.__copied = v; }; });
    // Each step's states, as they come (a step is active for a moment only).
    await page.evaluate(() => {
      window.__seen = {};
      new MutationObserver((ms) => { for (const m of ms) if (m.target.matches?.('#add-steps .step')) {
        const l = (window.__seen[m.target.dataset.step] ||= []);
        const c = m.target.className.replace('step', '').trim();
        if (c && l[l.length - 1] !== c) l.push(c);
      } }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
    });
    await create(page, /This Mac/, 'Studio');
    await expect(add(page).locator('#add-details input[name=name]')).toBeDisabled();
    const steps = add(page).locator('#add-steps .step');
    await expect(steps.first()).toHaveClass(/ok/);
    await expect(steps.first().locator('.st')).toHaveText(/^\d+s$/);
    await expect(add(page).locator('#add-progress')).not.toHaveAttribute('aria-valuenow', '0');
    await expect(add(page).locator('#add-log')).toContainText('creating');
    await expect(add(page).locator('#add-elapsed')).toHaveText(/\d+s/);
    await expect(add(page).locator('#add-title')).toHaveText('Studio is ready', { timeout: 10000 });
    for (const s of await steps.all()) { await expect(s).toHaveClass(/ok/); await expect(s.locator('.st')).toHaveText(/^\d+s$/); }
    // Every step went active, then ok.
    const seen = await page.evaluate(() => window.__seen);
    const ids = await steps.evaluateAll((rows) => rows.map((r) => r.dataset.step));
    for (const id of ids) expect(seen[id], id).toEqual(['active', 'ok']);
    const p = add(page).locator('#add-progress');
    await expect(p).toHaveAttribute('aria-valuenow', await p.getAttribute('aria-valuemax'));
    await expect(add(page).locator('#add-steps')).toContainText('Install the engine');
    await add(page).locator('#add-copy').click();
    expect(await page.evaluate(() => window.__copied)).toContain('creating');
    await expect(add(page).locator('#add-actions').getByRole('button', { name: 'Sign in with Claude' })).toBeVisible();
    await page.locator('#gh-switch').click();
    await expect(page.locator('#gh-menu [role=menuitem][data-key]', { hasText: 'Studio' })).toHaveCount(1);
  });

  test('setup can be left and found again', async ({ page }) => {
    await page.goto('/?setup=ok');
    await openAdd(page);
    await page.evaluate(() => { window.__slow = 1500; });
    await create(page, /This Mac/, 'Studio');
    await expect(add(page).locator('#add-steps .step.active')).toHaveCount(1, { timeout: 10000 });
    const okSteps = add(page).locator('#add-steps .step.ok');
    const before = await okSteps.count();
    await toHelpers(page);
    await expect(add(page)).toBeHidden();
    const item = page.locator('#foot-work button', { hasText: 'Setting up Studio' });
    await expect(item).toBeVisible();
    // Setup carries on while the page is away.
    await expect.poll(() => okSteps.count(), { timeout: 15000 }).toBeGreaterThan(before);
    await item.click();
    await expect(add(page)).toBeVisible();
    await expect(add(page).locator('#add-steps .step.ok').first()).toBeVisible();
    await expect(add(page).locator('#add-log')).toContainText('creating');
    await expect(add(page).locator('#add-details input[name=name]')).toHaveValue('Studio');
    await expect(add(page).locator('#add-details input[name=name]')).toBeDisabled();
    // Add greenhouse from the switcher shows the running setup too.
    await page.locator('.top-btn[data-view=map]').click();
    await openAdd(page);
    await expect(add(page).locator('#add-title')).toContainText('Studio');
    await expect(add(page).locator('#add-details input[name=name]')).toBeDisabled();
    await page.evaluate(() => { window.__slow = 0; });
    await expect(add(page).locator('#add-title')).toHaveText('Studio is ready', { timeout: 20000 });
    await expect(page.locator('#foot-work')).not.toContainText('Setting up');
    expect(await page.evaluate(() => window.__calls.filter((c) => c.name === 'InstallLocal').length)).toBe(1);
  });

  test('a sudo password and a Tailscale key go once setup has done well', async ({ page }) => {
    const sudo = 'sudo-secret-9417', ts = 'tskey-auth-secret-5528';
    await page.goto('/?setup=ok');
    await openAdd(page);
    await add(page).locator('#add-where').getByRole('button', { name: /Another computer/ }).click();
    await add(page).locator('#add-details details.advanced summary').click();
    await create(page, /Another computer/, 'Office', { host: '192.168.1.20', user: 'ubuntu', sudoPassword: sudo, tailscaleAuthKey: ts });
    await expect(add(page).locator('#add-title')).toHaveText('Office is ready', { timeout: 15000 });
    // Ready, no field on the page still holds either.
    const held = () => page.evaluate(([a, b]) => [...document.querySelectorAll('#add-view input')].filter((i) => i.value === a || i.value === b).length, [sudo, ts]);
    expect(await held()).toBe(0);
    // Leaving, the page is gone, and neither is anywhere in the window.
    await add(page).locator('#add-actions').getByRole('button', { name: 'Later' }).click();
    await expect(add(page)).toBeHidden();
    await expect(add(page).locator('input')).toHaveCount(0);
    const html = await page.evaluate(() => document.body.innerHTML);
    expect(html).not.toContain(sudo);
    expect(html).not.toContain(ts);
  });

  test('signing a new greenhouse in: a whole domain it needs is shown, not offered', async ({ page }) => {
    await page.goto(`/?setup=ok&signinhosts=${encodeURIComponent('.com,platform.claude.com')}`);
    await openAdd(page);
    await add(page).locator('#add-where').getByRole('button', { name: /This Mac/ }).click();
    await create(page, /This Mac/, 'Studio');
    await expect(add(page).locator('#add-title')).toHaveText('Studio is ready', { timeout: 15000 });
    await add(page).locator('#add-actions').getByRole('button', { name: 'Sign in with Claude' }).click();
    const wiz = page.locator('#wizard');
    await expect(wiz.getByRole('heading', { name: 'Allow the sign-in' })).toBeVisible();
    await expect(wiz.locator('.tech', { hasText: /^\.com$/ })).toBeVisible();
    await expect(wiz).toContainText('This would open more than one site; add it by hand under Internet if you mean to.');
    await expect(wiz.locator('.hostlist')).toContainText('platform.claude.com');
    await expect(wiz.getByRole('button', { name: 'Allow and sign in' })).toHaveCount(0);
    await expect(wiz.getByRole('button', { name: 'Back' })).toBeVisible();
    expect(await page.evaluate(() => window.__calls.filter((c) => c.name === 'AllowSite' || c.name === 'AllowHost').length)).toBe(0);
  });

  test('signing a new greenhouse in allows the plain sites it needs, one site at a time', async ({ page }) => {
    await page.goto('/?setup=ok&signinhosts=platform.claude.com');
    await openAdd(page);
    await add(page).locator('#add-where').getByRole('button', { name: /This Mac/ }).click();
    await create(page, /This Mac/, 'Studio');
    await expect(add(page).locator('#add-title')).toHaveText('Studio is ready', { timeout: 15000 });
    await add(page).locator('#add-actions').getByRole('button', { name: 'Sign in with Claude' }).click();
    const wiz = page.locator('#wizard');
    await expect(wiz.locator('.hostlist')).toHaveText('platform.claude.com');
    await wiz.getByRole('button', { name: 'Allow and sign in' }).click();
    await expect(page.locator('#toast')).toContainText('are signed in', { timeout: 10000 });
    const allowCalls = await page.evaluate(() => ['AllowSite', 'AllowHost'].map((n) => window.__calls.filter((c) => c.name === n).length));
    expect(allowCalls).toEqual([1, 0]);
  });

  test('with the Claude-account option, a new greenhouse offers signing in, not a helper', async ({ page }) => {
    await page.goto('/?setup=ok');
    await openAdd(page);
    await add(page).locator('#add-where').getByRole('button', { name: /This Mac/ }).click();
    await expect(add(page).locator('#add-details select[name=copyFrom]')).toHaveValue('account');
    await create(page, /This Mac/, 'Studio');
    await expect(add(page).locator('#add-title')).toHaveText('Studio is ready', { timeout: 15000 });
    const acts = add(page).locator('#add-actions');
    await expect(acts.getByRole('button', { name: 'Sign in with Claude' })).toBeVisible();
    await expect(acts.getByRole('button', { name: 'Start a helper' })).toHaveCount(0);
    // Signed in later, it offers the helper straight away.
    await acts.getByRole('button', { name: 'Add another' }).click();
    await add(page).locator('#add-where').getByRole('button', { name: /This Mac/ }).click();
    await add(page).locator('#add-details select[name=copyFrom]').selectOption('');
    await create(page, /This Mac/, 'Studio two');
    await expect(add(page).locator('#add-title')).toHaveText('Studio-two is ready', { timeout: 15000 });
    await expect(acts.getByRole('button', { name: 'Start a helper' })).toBeVisible();
    await expect(acts.getByRole('button', { name: 'Sign in with Claude' })).toHaveCount(0);
  });

  test('a setup behind "N more": the button holds still while it runs, and has no clock once done', async ({ page }) => {
    await page.goto('/?setup=ok&select=s-sorrel');
    await expect(page.locator('#pane-body .tabbar')).toBeVisible();
    // Slow work first, so the setup is the one behind "1 more".
    await page.evaluate(() => { window.__slow = 20000; });
    await page.locator('.tabbar .icon-btn[aria-label=More]').click();
    await page.locator('#menu').getByRole('button', { name: 'Copy to this Mac…' }).click();
    await page.evaluate(() => { window.__slow = 0; });
    await expect(page.locator('#foot-work')).toContainText('Copy');
    await openAdd(page);
    await create(page, /This Mac/, 'Studio');
    const more = page.locator('#foot-work .foot-more');
    await expect(more).toHaveText('1 more');
    // Steps and the page's clock change the item in place: the button
    // under a press is the same one a second later.
    await more.evaluate((b) => { b.dataset.mark = '1'; });
    await page.waitForTimeout(1500);
    await expect(add(page).locator('#add-title')).not.toHaveText('Studio is ready');
    await expect(page.locator('#foot-work .foot-more[data-mark="1"]')).toHaveCount(1);
    // Ready while away, its line in the menu says so with no time beside it.
    await toHelpers(page);
    await expect(page.locator('#toast')).toContainText('Studio is ready', { timeout: 15000 });
    await expect(page.locator('#foot-work')).toContainText('Copy');
    await page.locator('#foot-work .foot-more').click();
    await expect(page.locator('#menu .foot-menu-item')).toHaveText('Studio is ready');
  });

  test('a failed setup says why and can be tried again', async ({ page }) => {
    await page.goto('/?setup=fail');
    await openAdd(page);
    await create(page, /Another computer/, 'Office box', { host: '192.168.1.20', user: 'ubuntu' });
    await expect(add(page).locator('#add-title')).toHaveText('Setup stopped', { timeout: 10000 });
    const bad = add(page).locator('#add-steps .step.error');
    await expect(bad).toHaveCount(1);
    await expect(bad).toHaveAttribute('data-step', 'runtime');
    await expect(bad.locator('.sd')).not.toBeEmpty();
    const d = add(page).locator('#add-details');
    await expect(d.locator('input[name=name]')).toBeEnabled();
    await expect(d.locator('input[name=name]')).toHaveValue('Office box');
    await expect(d.locator('input[name=host]')).toHaveValue('192.168.1.20');
    await add(page).locator('#add-actions').getByRole('button', { name: 'Try again' }).click();
    await expect(add(page).locator('#add-steps .step.error')).toHaveCount(0);
    await expect(d.locator('input[name=name]')).toBeDisabled();
    await expect(add(page).locator('#add-title')).toHaveText('Setup stopped', { timeout: 10000 });
    expect(await page.evaluate(() => window.__calls.filter((c) => c.name === 'Install').length)).toBe(2);
  });

  test('Try again runs what the form holds now', async ({ page }) => {
    await page.goto('/?setup=fail');
    await openAdd(page);
    await create(page, /Another computer/, 'Office box', { host: '192.168.1.20', user: 'ubuntu' });
    await expect(add(page).locator('#add-title')).toHaveText('Setup stopped', { timeout: 10000 });
    await add(page).locator('#add-details input[name=host]').fill('10.0.0.9');
    await add(page).locator('#add-actions').getByRole('button', { name: 'Try again' }).click();
    await expect(add(page).locator('#add-details input[name=name]')).toBeDisabled();
    const reqs = await page.evaluate(() => window.__calls.filter((c) => c.name === 'Install').map((c) => c.req));
    expect(reqs.map((r) => r.host)).toEqual(['192.168.1.20', '10.0.0.9']);
  });

  test('a setup that ends while you are away says so in the footer until you look', async ({ page }) => {
    await page.goto('/?setup=ok');
    await openAdd(page);
    await create(page, /This Mac/, 'Studio');
    await toHelpers(page);
    const ready = page.locator('#foot-work button', { hasText: 'Studio is ready' });
    await expect(ready).toBeVisible({ timeout: 15000 });
    await expect(page.locator('#toast')).toContainText('Studio is ready');
    // Another page meanwhile keeps it.
    await page.locator('.top-btn[data-view=map]').click();
    await expect(ready).toBeVisible();
    await ready.click();
    await expect(add(page).locator('#add-title')).toHaveText('Studio is ready');
    await expect(add(page).locator('#add-actions').getByRole('button', { name: 'Sign in with Claude' })).toBeVisible();
    await expect(page.locator('#foot-work')).not.toContainText('Studio');
    // Seen, it's done with: leaving starts the page over.
    await toHelpers(page);
    await openAdd(page);
    await expect(add(page).locator('#add-run')).toBeHidden();
    await expect(add(page).locator('#add-details input[name=name]')).toHaveCount(0);
  });

  test('a setup that stops while you are away says so in the footer and keeps why', async ({ page }) => {
    await page.goto('/?setup=fail');
    await openAdd(page);
    await create(page, /Another computer/, 'Office box', { host: '192.168.1.20', user: 'ubuntu' });
    await toHelpers(page);
    const stopped = page.locator('#foot-work button', { hasText: 'Setup of Office-box stopped' });
    await expect(stopped).toBeVisible({ timeout: 15000 });
    await expect(page.locator('#toast')).toContainText('Setup of Office-box stopped');
    await expect(page.locator('#toast')).toHaveClass(/bad/);
    await stopped.click();
    await expect(add(page).locator('#add-title')).toHaveText('Setup stopped');
    await expect(add(page).locator('#add-steps .step.error .sd')).not.toBeEmpty();
    await expect(page.locator('#foot-work')).not.toContainText('Office');
    // A stopped setup isn't cleared by leaving.
    await toHelpers(page);
    await openAdd(page);
    await expect(add(page).locator('#add-title')).toHaveText('Setup stopped');
    await expect(add(page).locator('#add-details input[name=host]')).toHaveValue('192.168.1.20');
  });

  test('the host-key question waits in the footer while you are away', async ({ page }) => {
    await page.goto('/?setup=hostkey');
    await openAdd(page);
    await create(page, /Another computer/, 'Office', { host: '192.168.1.20', user: 'ubuntu' });
    await toHelpers(page);
    const ask = page.locator('#foot-work button', { hasText: 'Office needs you: trust its computer' });
    await expect(ask).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#toast')).toContainText('Office needs you: trust its computer');
    await ask.click();
    const trust = add(page).locator('#add-trust');
    await expect(trust).toBeVisible();
    await expect(trust).toContainText('SHA256:');
    // Seen but not answered, it still waits there.
    await page.locator('.top-btn[data-view=map]').click();
    await expect(ask).toBeVisible();
    await ask.click();
    await trust.getByRole('button', { name: 'Trust and continue' }).click();
    await expect(add(page).locator('#add-title')).toHaveText('Office is ready', { timeout: 10000 });
  });

  test('a first connection asks to trust the computer, in the page', async ({ page }) => {
    await page.goto('/?setup=hostkey');
    await openAdd(page);
    await create(page, /Another computer/, 'Office', { host: '192.168.1.20', user: 'ubuntu' });
    const trust = add(page).locator('#add-trust');
    await expect(trust).toBeVisible({ timeout: 10000 });
    await expect(trust).toContainText('SHA256:');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await trust.getByRole('button', { name: 'Trust and continue' }).click();
    await expect(add(page).locator('#add-title')).toHaveText('Office is ready', { timeout: 10000 });
    await expect(trust).toBeHidden();
  });

  test('with no greenhouse the app opens on Add greenhouse', async ({ page }) => {
    await page.goto('/?empty=1');
    await expect(add(page)).toBeVisible();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    // No greenhouse bar yet: Back is the way to the empty list.
    await expect(page.locator('#gh-bar')).toBeHidden();
    await expect(add(page).locator('.back')).toBeVisible();
    // This Mac's own conversations are read all the same.
    await expect.poll(() => page.evaluate(() => window.__calls.filter((c) => c.name === 'MacSessions').length)).toBeGreaterThan(0);
  });

  test('a file someone sent you is added from the page', async ({ page }) => {
    await page.goto('/');
    await openAdd(page);
    await add(page).locator('#add-where').getByRole('button', { name: /A file someone sent you/ }).click();
    const left = add(page).locator('.add-left');
    const row = left.locator('.kf-row', { hasText: 'oci' });
    await expect(row).toContainText('100.64.0.7');
    // Its space tells two on one server apart: the value only, as .tech.
    await expect(row.locator('.kf-info .tech')).toHaveText('tiny');
    await expect(row).not.toContainText(/namespace/i);
    await expect(row.locator('input[type=checkbox]')).toBeChecked();
    await row.locator('input[type=text]').fill('Oracle');
    await left.getByRole('button', { name: 'Add greenhouse' }).click();
    await expect(add(page).locator('.add-right')).toContainText('Connected as sam to Oracle');
    await page.locator('#gh-switch').click();
    await expect(page.locator('#gh-menu [role=menuitem][data-key]', { hasText: 'Oracle' })).toHaveCount(1);
  });
});

test.describe('plain words', () => {
  // Words a person shouldn't need to know. A genuine technical value a
  // support person would ask for may stay, inside an element marked .tech.
  // A channel is a project now, and "Direct" no section at all.
  const TECH = /kubernetes|kubeconfig|cluster|namespace|\bpods?\b|\bnodes?\b|\bchannels?\b|^Direct\b/i;
  // The visible text of the app (and the hints in its empty fields), with
  // every .tech element left out; each line that has a technical word.
  async function hits(page) {
    return page.evaluate((src) => {
      const re = new RegExp(src, 'i');
      const css = document.createElement('style');
      css.textContent = '.tech { display: none !important; }';
      document.head.append(css);
      const app = document.querySelector('#app');
      const lines = app.innerText.split('\n');
      for (const i of app.querySelectorAll('input[placeholder], textarea[placeholder]')) {
        if (i.offsetParent && !i.closest('.tech')) lines.push(`(placeholder) ${i.placeholder}`);
      }
      css.remove();
      return lines.map((l) => l.trim()).filter((l) => re.test(l));
    }, TECH.source);
  }
  async function noTechWords(page, where) {
    expect.soft(await hits(page), where).toEqual([]);
  }

  test('no page says Kubernetes words', async ({ page }) => {
    await page.goto('/?setup=ok');
    await expect(page.locator('#rows .row').first()).toBeVisible();
    await noTechWords(page, 'Helpers');
    // A project's page.
    await page.locator('#filters .chip[data-project="website"]').click();
    await page.locator('#filter-brief').click();
    await expect(page.locator('#project-view')).toBeVisible();
    await noTechWords(page, 'Project page');
    await page.locator('#project-view .back').click();
    await page.locator('#filters .chip[data-project=""]').click();
    // A run's page, and the note when runs can't be read.
    await page.locator('#rows .row.run').first().click();
    await expect(page.locator('#run-page .run-seat').first()).toBeVisible();
    await noTechWords(page, 'Run page');
    await page.locator('#back').click();

    await page.locator('.top-btn[data-view="map"]').click();
    await expect(page.locator('#mv .mv-found-row')).toHaveCount(1);
    // The connection a found one came through is its own name (.tech).
    await expect(page.locator('#mv .mv-found-row .tech')).toHaveCount(1);
    await noTechWords(page, 'Map');
    // A zone says where its greenhouse runs, as the switcher does.
    await page.locator('#gh-switch').click();
    const where = (await page.locator('#gh-menu [role=menuitem][data-key] .gh-sub').first().textContent()).split(' · ')[0];
    await page.keyboard.press('Escape');
    expect(where).not.toBe('');
    await expect(page.locator('#mv .mv-zone-head').first().locator('span').first()).toHaveText(where);

    await openGreenhouses(page);
    await expect(page.locator('#gv-list .page-loading')).toHaveCount(0);
    await noTechWords(page, 'All greenhouses');

    await toHelpers(page);
    await page.locator('#gh-bar').getByRole('tab', { name: 'Overview' }).click();
    await expect(page.locator('#gp')).toBeVisible();
    await noTechWords(page, 'greenhouse bar');
    for (const name of ['Overview', 'People', 'Sign-ins', 'Internet', 'Advanced']) {
      await page.locator('#gh-bar').getByRole('tab', { name }).click();
      await expect(page.locator('#gh-bar').getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('#gp .page-loading')).toHaveCount(0);
      // Fold-outs open, so what is inside them counts too.
      await page.locator('#gp details:not([open]) > summary').evaluateAll((ss) => ss.forEach((s) => s.click()));
      // Advanced's federation steps are read when they open; they name the
      // Claude Console's own tiles, which stay as the Console shows them.
      if (name === 'Advanced') await expect(page.locator('#gp .gs-fed-steps .gs-fed-val')).toHaveCount(3);
      await expect(page.locator('#gp .page-loading')).toHaveCount(0);
      await noTechWords(page, `greenhouse page, ${name}`);
    }

    await page.locator('#gh-switch').click();
    await page.locator('#gh-menu').getByRole('menuitem', { name: 'Add greenhouse' }).click();
    const add = page.locator('#add-view');
    await expect(add).toBeVisible();
    await noTechWords(page, 'Add greenhouse');
    for (const where of [/This Mac/, /Another computer/, /A file someone sent you/]) {
      await add.locator('#add-where').getByRole('button', { name: where }).click();
      await add.locator('details:not([open]) > summary').evaluateAll((ss) => ss.forEach((s) => s.click()));
      await expect(add.locator('#add-where').getByRole('button', { name: where })).toHaveAttribute('aria-pressed', 'true');
      await noTechWords(page, `Add greenhouse, ${where.source}`);
    }
    // Setup's steps say what they do in plain words too.
    await add.locator('#add-where').getByRole('button', { name: /This Mac/ }).click();
    await add.locator('#add-details input[name=name]').fill('Studio');
    await add.locator('#add-details').getByRole('button', { name: 'Create greenhouse' }).click();
    await expect(add.locator('#add-title')).toHaveText('Studio is ready', { timeout: 15000 });
    await noTechWords(page, 'Add greenhouse, setup');

    await page.locator('#settings-btn').click();
    await expect(page.locator('#settings-view')).toBeVisible();
    await noTechWords(page, 'Settings');
  });
});

test.describe('helpers table', () => {
  // A row's group, read from what it shows: needs you, stuck, (runs),
  // working, finished, idle, paused.
  const groups = (page) => page.locator('#rows .row[data-id]').evaluateAll((rs) => rs.map((r) => {
    const st = r.querySelector('.c-state .st')?.textContent.trim() || '';
    const g = r.classList.contains('needs') ? 0 : { Stuck: 1, Working: 3, Starting: 3, 'Waking up': 3, Finished: 4, '': 5, Resting: 6, Asleep: 6 }[st];
    return { id: r.dataset.id.split('/').pop(), g, child: r.classList.contains('child') };
  }));
  const calls = (page, name) => page.evaluate((n) => window.__calls.filter((c) => c.name === n).length, name);
  const rowOf = (page, id) => page.locator(`#rows .row[data-id$="/${id}"]`);

  test('rows are 32 px in six columns', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#rows')).toHaveAttribute('role', 'table');
    await expect(page.locator('#rows .thead [role=columnheader]')).toHaveText(['Name', 'State', 'Project', 'Assistant', 'Latest', 'When']);
    const rows = page.locator('#rows .row[data-id]');
    await expect(rows).toHaveCount(9);
    for (const h of await rows.evaluateAll((rs) => rs.map((r) => r.getBoundingClientRect().height))) expect(h).toBe(32);
    for (const c of ['.c-name', '.c-state', '.c-project', '.c-agent', '.c-latest', '.c-when']) await expect(rows.first().locator(c)).toHaveCount(1);
    await expect(rows.first()).toHaveAttribute('role', 'row');
    await expect(page.locator('#rows .group')).toHaveCount(0);
    await expect(page.locator('#rows').getByRole('button', { name: /^\+$/ })).toHaveCount(0);
  });

  test('needs you comes first, then stuck, working, finished, idle, paused', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#rows .row[data-id]')).toHaveCount(9);
    const gs = await groups(page);
    // A family (a helper and the helpers it started, directly under it)
    // sorts by its most urgent member.
    const fams = [];
    for (const r of gs) { if (r.child && fams.length) fams[fams.length - 1].push(r); else fams.push([r]); }
    const order = fams.map((f) => Math.min(...f.map((r) => r.g)));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(gs.map((r) => r.id)).toEqual(['s-basil', 's-sorrel', 's-rue', 's-fern', 's-ivy', 's-moss', 's-mint', 's-thyme', 's-sage']);
  });

  test('a simple question is answered in its row', async ({ page }) => {
    await page.goto('/');
    const fern = rowOf(page, 's-fern');
    await expect(fern).toHaveClass(/needs/);
    const acts = fern.locator('.c-latest .row-act');
    await expect(acts).toHaveText(['Pin to UTC', 'Every time zone']);
    await page.evaluate(() => { window.__slow = 1500; });
    await acts.first().click();
    await expect(acts.first()).toHaveAttribute('aria-busy', 'true');
    await expect(acts.nth(1)).toBeDisabled();
    await expect(page.locator('#app')).not.toHaveClass(/focus-item/);
    await expect(fern).not.toHaveClass(/needs/, { timeout: 6000 });
    await page.evaluate(() => { window.__slow = 0; });
    expect(await calls(page, 'Answer')).toBe(1);
  });

  test('an answer pressed across a redraw still answers', async ({ page }) => {
    await page.goto('/');
    const b = rowOf(page, 's-fern').locator('.row-act', { hasText: 'Pin to UTC' });
    const pressed = await b.elementHandle();
    await b.hover();
    await page.mouse.down();
    const down = await page.evaluate(() => performance.now());
    // A read of the list lands while the button is held: the redraw it
    // brings waits, and the pressed button is the same node still.
    await expect.poll(() => page.evaluate((t) => window.__calls.some((c) => c.name === 'Fleet' && c.start > t && c.end), down), { timeout: 6000 }).toBe(true);
    await page.waitForTimeout(100);
    expect(await pressed.evaluate((e) => e.isConnected)).toBe(true);
    await page.evaluate(() => { window.__slow = 1500; });
    await page.mouse.up();
    // On release the held redraw goes in; the answer's button is busy in it
    // until the answer lands.
    await expect.poll(() => pressed.evaluate((e) => e.isConnected)).toBe(false);
    await expect(rowOf(page, 's-fern').locator('.row-act', { hasText: 'Pin to UTC' })).toHaveAttribute('aria-busy', 'true');
    expect(await calls(page, 'Answer')).toBe(1);
    await expect(rowOf(page, 's-fern')).not.toHaveClass(/needs/, { timeout: 6000 });
    await page.evaluate(() => { window.__slow = 0; });
  });

  test('a long question has no row buttons', async ({ page }) => {
    await page.goto('/?longask=s-mint');
    const mint = rowOf(page, 's-mint');
    await expect(mint).toHaveClass(/needs/);
    await expect(mint.locator('.row-act')).toHaveCount(0);
    // Rue's port and Basil's draft open the helper too: what they allow is read there.
    await expect(rowOf(page, 's-rue').locator('.row-act')).toHaveCount(0);
    await expect(rowOf(page, 's-basil').locator('.row-act')).toHaveCount(0);
    await mint.click();
    await expect(page.locator('#app')).toHaveClass(/focus-item/);
    await expect(page.locator('.tabbar')).toContainText('Settings dark mode');
  });

  // The greenhouse's refusals name only a host: a row offers to allow it
  // only when its helper's own error names that host, shown whole.
  test('a refusal its helper names offers Allow <site> in its row', async ({ page }) => {
    await page.goto('/?ivyhost=registry.yarnpkg.com&stuck2=1');
    await page.evaluate(() => {
      window.__allowed = [];
      const app = window.go.main.App, f = app.AllowSite;
      app.AllowSite = (t, h) => { window.__allowed.push(h); return f(t, h); };
    });
    const allow = rowOf(page, 's-ivy').locator('.row-act');
    await expect(allow).toHaveText('Allow registry.yarnpkg.com');
    await expect(allow).toHaveAttribute('title', /registry\.yarnpkg\.com/);
    // Another stuck helper whose error doesn't name the site gets nothing.
    await expect(rowOf(page, 's-burdock')).toHaveCount(1);
    await expect(rowOf(page, 's-burdock').locator('.row-act')).toHaveCount(0);
    await page.evaluate(() => { window.__slow = 1500; });
    await allow.click();
    await expect(allow).toHaveAttribute('aria-busy', 'true');
    await page.evaluate(() => { window.__slow = 0; });
    await expect.poll(() => page.evaluate(() => window.__allowed)).toEqual(['registry.yarnpkg.com']);
    expect(await calls(page, 'AllowSite')).toBe(1);
    expect(await calls(page, 'AllowHost')).toBe(0);
    await expect(page.locator('#app')).not.toHaveClass(/focus-item/);
  });

  // The greenhouse's refusals have been read (its settings answered) and
  // the list drawn since: only then does "no button" mean anything.
  const refusalsRead = async (page) => {
    await expect.poll(() => page.evaluate(() => window.__calls.some((c) => c.name === 'GardenSettings' && c.end))).toBe(true);
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0))));
  };
  // One-click allows go through AllowSite (window.__allowed); the wider
  // AllowHost (window.__typed) is for what the person types.
  const recordAllows = (page) => page.addInitScript(() => {
    window.__allowed = [];
    window.__typed = [];
    const wrap = () => {
      const app = window.go?.main?.App;
      if (!app || app.__wrapped) return;
      const f = app.AllowSite, g = app.AllowHost;
      app.AllowSite = (t, h) => { window.__allowed.push(h); return f(t, h); };
      app.AllowHost = (t, h) => { window.__typed.push(h); return g(t, h); };
      app.__wrapped = true;
    };
    document.addEventListener('DOMContentLoaded', wrap);
  });

  test('a refusal not tied to its helper, or too long to show whole, has no row button', async ({ page }) => {
    // The demo's own error doesn't name the site it couldn't reach.
    await page.goto('/');
    await refusalsRead(page);
    await expect(rowOf(page, 's-ivy').locator('.row-act')).toHaveCount(0);
    await page.goto('/?ivyhost=downloads.a-very-long-mirror-name.example.org');
    await expect(rowOf(page, 's-ivy')).toContainText('downloads.a-very-long-mirror-name.example.org');
    await refusalsRead(page);
    await expect(rowOf(page, 's-ivy').locator('.row-act')).toHaveCount(0);
    // A refused site inside a longer name isn't the one the error names;
    // at the end of a sentence it is.
    await page.goto(`/?ivymsg=${encodeURIComponent('It could not reach registry.yarnpkg.com.evil.net today')}`);
    await refusalsRead(page);
    await expect(rowOf(page, 's-ivy').locator('.row-act')).toHaveCount(0);
    await page.goto(`/?ivymsg=${encodeURIComponent('It could not reach registry.yarnpkg.com.')}`);
    await expect(rowOf(page, 's-ivy').locator('.row-act')).toHaveText('Allow registry.yarnpkg.com');
  });

  test('a refused whole domain is never one click away', async ({ page }) => {
    await recordAllows(page);
    // Ivy's error names ".com", which the greenhouse turned away.
    await page.goto('/?ivyhost=.com');
    await refusalsRead(page);
    await expect(rowOf(page, 's-ivy')).toContainText('.com isn');
    await expect(rowOf(page, 's-ivy').locator('.row-act')).toHaveCount(0);
    // Its page lists it, says why, and offers no button for it.
    await rowOf(page, 's-ivy').click();
    const stuck = page.locator('#pane-body .problem.stuck');
    await expect(stuck.locator('.tech', { hasText: /^\.com$/ })).toBeVisible();
    await expect(stuck).toContainText('This would open more than one site; add it by hand under Internet if you mean to.');
    await expect(stuck.getByRole('button', { name: /^Allow \.com/ })).toHaveCount(0);
    expect(await page.evaluate(() => window.__allowed)).toEqual([]);
    // The plain site beside it still is (and the recorder sees it).
    await stuck.getByRole('button', { name: 'Allow registry.yarnpkg.com' }).click();
    await expect.poll(() => page.evaluate(() => window.__allowed)).toEqual(['registry.yarnpkg.com']);
    expect(await page.evaluate(() => window.__typed)).toEqual([]);
  });

  test('only a plain site name gets a one-click Allow in the turned-away list', async ({ page }) => {
    await recordAllows(page);
    const wide = ['.com', 'com', '.evil.com', 'evil.com.', '*.evil.com', 'evil.com:443', 'a@evil.com', '1.2.3.4', '::1', '-a.com', 'a..com'];
    await page.goto(`/?refusedhosts=${encodeURIComponent(['plain.example.org', ...wide].join(','))}`);
    await page.locator('#gh-bar').getByRole('tab', { name: 'Overview' }).click();
    const gp = page.locator('#gp');
    await page.locator('#gh-bar').getByRole('tab', { name: 'Internet' }).click();
    const item = (h) => gp.locator('.gs-refused li').filter({ has: page.locator('b', { hasText: new RegExp(`^${h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) });
    for (const h of ['registry.yarnpkg.com', 'plain.example.org']) await expect(item(h).getByRole('button', { name: 'Allow' })).toHaveCount(1);
    for (const h of wide) {
      await expect(item(h), h).toHaveCount(1);
      await expect(item(h).getByRole('button', { name: 'Allow' }), h).toHaveCount(0);
      await expect(item(h), h).toContainText('This would open more than one site');
      await expect(item(h).getByRole('button', { name: 'Dismiss' }), h).toHaveCount(1);
    }
    expect(await page.evaluate(() => window.__allowed)).toEqual([]);
    // The plain one is one click, through the one-site check.
    await item('plain.example.org').getByRole('button', { name: 'Allow' }).click();
    await expect.poll(() => page.evaluate(() => window.__allowed)).toEqual(['plain.example.org']);
    expect(await page.evaluate(() => window.__typed)).toEqual([]);
  });

  test('a paused helper offers Resume in its row', async ({ page }) => {
    await page.goto('/');
    const resume = rowOf(page, 's-sage').locator('.row-act');
    await expect(resume).toHaveText('Resume');
    await expect(rowOf(page, 's-thyme').locator('.row-act')).toHaveText('Wake up');
    await page.evaluate(() => { window.__slow = 3000; });
    const before = await resume.elementHandle();
    await resume.click();
    await expect(resume).toHaveAttribute('aria-busy', 'true');
    // Busy survives a redraw of the list (here, the All chip pressed), on the new button.
    await page.locator('#filters .chip[data-project=""]').click();
    expect(await before.evaluate((b) => b.isConnected)).toBe(false);
    await expect(rowOf(page, 's-sage').locator('.row-act')).toHaveAttribute('aria-busy', 'true');
    await page.evaluate(() => { window.__slow = 0; });
    expect(await calls(page, 'Resume')).toBe(1);
  });

  test('row buttons do not open the helper', async ({ page }) => {
    await page.goto('/');
    await rowOf(page, 's-thyme').locator('.row-act').click();
    await expect.poll(() => calls(page, 'Resume')).toBe(1);
    await expect(page.locator('#app')).not.toHaveClass(/focus-item/);
    // From the keyboard too: Enter on a button presses it, Enter on a row opens it.
    await rowOf(page, 's-sage').locator('.row-act').focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => calls(page, 'Resume')).toBe(2);
    // The keyboard goes to the row while its button works (a busy button
    // is disabled and can't keep it).
    expect(await page.evaluate(() => document.activeElement?.dataset.id)).toMatch(/s-sage$/);
    await expect(page.locator('#app')).not.toHaveClass(/focus-item/);
    await rowOf(page, 's-mint').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#app')).toHaveClass(/focus-item/);
    await expect(page.locator('.tabbar')).toContainText('Settings dark mode');
  });

  test('searching adds a Greenhouse column', async ({ page }) => {
    await page.goto('/?second=1&officerow=1');
    await expect(page.locator('#rows .thead [role=columnheader]', { hasText: 'Greenhouse' })).toHaveCount(0);
    await page.locator('#search').fill('spanish');
    await expect(page.locator('#rows .thead [role=columnheader]', { hasText: 'Greenhouse' })).toHaveCount(1);
    const rows = page.locator('#rows .row[data-id]');
    await expect(rows).toHaveCount(2);
    await expect(rows.locator('.c-gh')).toHaveText(['Office', 'Greenhouse']);
    await expect(page.locator('#rows .group')).toHaveCount(0);
  });

  test('sixty helpers fit at 900 px', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 820 });
    await page.goto('/?many=60');
    const rows = page.locator('#rows .row[data-id]');
    await expect(rows).toHaveCount(60);
    for (const h of await rows.evaluateAll((rs) => rs.map((r) => r.getBoundingClientRect().height))) expect(h).toBe(32);
    const m = await page.locator('#rows').evaluate((box) => ({ sw: box.scrollWidth, cw: box.clientWidth }));
    expect(m.sw).toBeLessThanOrEqual(m.cw);
    const clipped = await page.locator('#rows .row[data-id="__demo__/demo/s-many-14"]').evaluate((r) => ['.c-name .rn', '.c-latest .latest'].map((s) => {
      const e = r.querySelector(s);
      return getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth;
    }));
    expect(clipped).toEqual([true, true]);
    const out = await page.locator('#rows .row-act').evaluateAll((bs) => bs.filter((b) => {
      const a = b.getBoundingClientRect(), r = b.closest('.row').getBoundingClientRect();
      return a.left < r.left || a.right > r.right || a.top < r.top || a.bottom > r.bottom;
    }).length);
    expect(await page.locator('#rows .row-act').count()).toBeGreaterThan(8);
    expect(out).toBe(0);
  });

  test('from the list, next opens the highlighted helper first', async ({ page }) => {
    await page.goto('/');
    const mint = await rowOf(page, 's-mint').elementHandle();
    await mint.focus();
    // The keyboard stays on its row through the list's redraws.
    await expect.poll(() => mint.evaluate((b) => b.isConnected), { timeout: 4000 }).toBe(false);
    expect(await page.evaluate(() => document.activeElement?.dataset.id)).toMatch(/s-mint$/);
    await page.keyboard.press('Meta+Alt+ArrowDown');
    await expect(page.locator('#app')).toHaveClass(/focus-item/);
    await expect(page.locator('.tabbar')).toContainText('Settings dark mode');
  });

  test('the walk follows the table\'s order', async ({ page }) => {
    await page.goto('/');
    const ids = await page.locator('#rows .row[data-id]').evaluateAll((rs) => rs.map((r) => r.dataset.id));
    // Sorrel, under Basil, then Rue: the newest of those that need you.
    expect(ids[2]).toMatch(/s-rue$/);
    await page.locator('#rows .row[data-id]').nth(1).click();
    await page.locator('#next').click();
    await back(page);
    await expect(page.locator('#rows .row[aria-current="true"]')).toHaveAttribute('data-id', ids[2]);
  });
});

test.describe('runs', () => {
  // Runs and helpers in table order: a run as run:<lead>, a helper by its name.
  const order = (page) => page.locator('#rows .row').evaluateAll((rs) => rs.map((r) => (r.dataset.run ? `run:${r.dataset.run.split('/').pop()}` : r.dataset.id.split('/').pop())));
  const runRow = (page, lead) => page.locator(`#rows .row.run[data-run$="/${lead}"]`);
  const helperRow = (page, id) => page.locator(`#rows .row[data-id$="/${id}"]`);

  test('a run is one row and its seats are not rows', async ({ page }) => {
    await page.goto('/');
    const run = runRow(page, 's-council');
    await expect(run).toHaveCount(1);
    await expect(run.locator('.c-name .run-mark')).toHaveCount(1);
    await expect(run.locator('.rn')).toHaveText('Council');
    await expect(run.locator('.c-name')).toContainText('run · 3 seats');
    await expect(run.locator('.c-state .run-vote')).toHaveCount(1);
    await expect(run.locator('.c-state')).toContainText('2 of 3');
    // Neither its lead nor its seats are rows, nor the finished run's.
    for (const id of ['s-council', 's-c1', 's-c2', 's-c3', 's-panel', 's-p1', 's-p4']) await expect(helperRow(page, id)).toHaveCount(0);
    await expect(page.locator('#rows .row.run')).toHaveCount(2);
    // Nine helpers and two runs; All counts each run once.
    await expect(page.locator('#rows .row')).toHaveCount(11);
    await expect(page.locator('#filters .chip[data-project=""] .chip-n')).toHaveText('11');
    // Runs come after stuck and before working, newest first.
    const ids = await order(page);
    expect(ids.indexOf('run:s-council')).toBe(ids.indexOf('s-ivy') + 1);
    expect(ids.indexOf('run:s-panel')).toBe(ids.indexOf('run:s-council') + 1);
    // No maintenance in the list.
    await expect(page.locator('#rows').getByRole('button', { name: /clean up/i })).toHaveCount(0);
  });

  test('opening a run fills the window with it', async ({ page }) => {
    await page.goto('/');
    await runRow(page, 's-council').click();
    await expect(page.locator('#app')).toHaveClass(/focus-item/);
    const rp = page.locator('#run-page');
    await expect(rp).toBeVisible();
    await expect(page.locator('#pane-body .tabbar .run-mark')).toHaveCount(1);
    await expect(page.locator('#pane-body .tabbar .who-name')).toHaveText('Council');
    await expect(page.locator('#pos')).toHaveText('6 of 11');
    await expect(rp.locator('.run-what')).toContainText('A run puts');
    await expect(rp.locator('.run-q')).toHaveText('Should we commit vendor/ for the CLI?');
    await expect(rp.locator('.run-bar')).toHaveCount(2);
    await expect(rp.locator('.run-bar .run-quorum')).toHaveCount(2);
    // A tile per seat, and the lead's, marked.
    await expect(rp.locator('.run-seat')).toHaveCount(4);
    await expect(rp.locator('.run-seat.lead')).toHaveCount(1);
    await expect(rp.locator('.run-seat.lead')).toContainText('lead');
    await expect(rp.getByRole('button', { name: /Open the lead.s chat/ })).toBeVisible();
    // Still voting: no summary yet and nothing to clean up.
    await expect(rp.locator('.run-summary')).toHaveCount(0);
    await expect(rp.getByRole('button', { name: /clean up/i })).toHaveCount(0);

    // The finished run shows its lead's summary and cleans up its seats.
    await page.click('#next');
    await expect(page.locator('#pane-body .tabbar .who-name')).toHaveText('Review panel');
    await expect(rp.locator('.run-summary')).toContainText('retry loop');
    const clean = rp.getByRole('button', { name: 'Clean up this run’s seats' });
    await page.evaluate(() => { window.__slow = 1200; });
    await clean.click();
    await expect(clean).toHaveAttribute('aria-busy', 'true');
    await page.evaluate(() => { window.__slow = 0; });
    await expect(page.locator('#toast')).toContainText(/Deleted \d+ finished seats from 1 run; the counts are kept/);
    await expect(rp.getByRole('button', { name: 'Clean up this run’s seats' })).toHaveCount(0);
  });

  test('a seat’s chat goes back to the run', async ({ page }) => {
    // Short enough that the list scrolls (the two bars take 84 px).
    await page.setViewportSize({ width: 1280, height: 340 });
    await page.goto('/');
    const run = runRow(page, 's-council');
    await expect(run).toHaveCount(1);
    await page.locator('#rows').evaluate((n) => { n.scrollTop = 40; });
    expect(await page.locator('#rows').evaluate((n) => n.scrollTop)).toBe(40);
    await run.evaluate((b) => b.click());
    const rp = page.locator('#run-page');
    await rp.locator('.run-seat', { hasText: 'Codex' }).click();
    await expect(page.locator('#pane-body .tabbar .who-name')).toHaveText('Council seat Codex');
    const toRun = page.locator('#back-run');
    await expect(toRun).toHaveText(/back to the run/);
    await toRun.click();
    await expect(rp).toBeVisible();
    await expect(page.locator('#pane-body .tabbar .who-name')).toHaveText('Council');
    // The lead's chat comes back to the run too.
    await rp.getByRole('button', { name: /Open the lead.s chat/ }).click();
    await expect(page.locator('#pane-body .tabbar .who-name')).toHaveText('Council lead');
    await page.click('#back-run');
    await expect(rp).toBeVisible();
    // ‹ Helpers returns to the list where it was.
    await page.click('#back');
    await expect(page.locator('#list')).toBeVisible();
    expect(await page.locator('#rows').evaluate((n) => n.scrollTop)).toBe(40);
    // A helper opened from the list has no way back to a run.
    await page.locator('#rows .row[data-id]').first().click();
    await expect(page.locator('#back-run')).toHaveCount(0);
  });

  test('searching still finds a seat by name', async ({ page }) => {
    await page.goto('/');
    await expect(runRow(page, 's-council')).toHaveCount(1);
    await page.locator('#search').fill('Council seat Codex');
    await expect(helperRow(page, 's-c2')).toHaveCount(1);
    await expect(helperRow(page, 's-c2').locator('.rn')).toHaveText('Council seat Codex');
  });

  test('the greenhouse page has no Runs tab', async ({ page }) => {
    await page.goto('/');
    await page.locator('#gh-bar').getByRole('tab', { name: 'Overview' }).click();
    const tabs = await page.locator('#gh-bar .gp-tab').evaluateAll((ts) => ts.map((t) => [...t.childNodes].find((n) => n.nodeType === 3).textContent));
    expect(tabs).toEqual(['Overview', 'People', 'Sign-ins', 'Internet', 'Advanced']);
    // The Map's run opens the run's own page.
    await page.locator('.top-btn[data-view="map"]').click();
    await page.locator('#mv .mv-star', { hasText: 'Council' }).click();
    await expect(page.locator('#run-page')).toBeVisible();
    await expect(page.locator('#pane-body .tabbar .who-name')).toHaveText('Council');
  });

  test('New run is in + New', async ({ page }) => {
    await page.goto('/');
    await expect(runRow(page, 's-council')).toHaveCount(1);
    await pickNew(page, page.locator('#new-btn'), 'New run');
    const form = page.locator('#run-dialog .run-form');
    await form.getByText('Dispute').click();
    await form.locator('textarea').fill('Monorepo or split repos?');
    await form.getByRole('button', { name: 'Check' }).click();
    await expect(form.locator('.run-check')).toContainText('Monorepo or split repos?');
    await form.getByRole('button', { name: 'Start run' }).click();
    await expect(page.locator('#run-dialog')).not.toBeVisible();
    await expect(page.locator('#list')).toBeVisible();
    await expect(runRow(page, 's-new-run')).toHaveCount(1);
    await expect(runRow(page, 's-new-run')).toContainText('run · 3 seats');
    for (const id of ['s-new-run', 's-n1', 's-n2', 's-n3']) await expect(helperRow(page, id)).toHaveCount(0);
  });

  test('a run with a missing seat still draws', async ({ page }) => {
    await page.goto('/?runs=orphan');
    await runRow(page, 's-council').click();
    const rp = page.locator('#run-page');
    await expect(rp.locator('.run-seat')).toHaveCount(4);
    const gone = rp.locator('.run-seat', { hasText: 'Gemini' });
    await expect(gone).toContainText('not there');
    expect(await gone.evaluate((n) => n.tagName)).not.toBe('BUTTON');
    await expect(gone.locator('button')).toHaveCount(0);
    await gone.click();
    await expect(rp).toBeVisible();
    // The seats that are there still open.
    await expect(rp.locator('button.run-seat')).toHaveCount(3);
  });

  test('when runs cannot be read, helpers still list', async ({ page }) => {
    await page.goto('/?runs=fail');
    const note = page.locator('#runs-note');
    await expect(note).toContainText('Couldn’t read the runs');
    await expect(note).toHaveCount(1);
    for (const id of ['s-council', 's-c1', 's-c2', 's-c3', 's-panel']) await expect(helperRow(page, id)).toHaveCount(1);
    await expect(page.locator('#rows .row.run')).toHaveCount(0);
    const again = note.getByRole('button', { name: 'Try again' });
    await page.evaluate(() => { window.__runsMend = true; window.__slow = 1200; });
    await again.click();
    await expect(again).toHaveAttribute('aria-busy', 'true');
    await page.evaluate(() => { window.__slow = 0; });
    await expect(page.locator('#rows .row.run')).toHaveCount(2);
    await expect(note).toBeHidden();
    await expect(helperRow(page, 's-c1')).toHaveCount(0);
  });

  test('previous and next walk over runs too', async ({ page }) => {
    await page.goto('/');
    await expect(runRow(page, 's-council')).toHaveCount(1);
    const ids = await order(page);
    const before = ids[ids.indexOf('run:s-council') - 1];
    await helperRow(page, before).click();
    await page.click('#next');
    await expect(page.locator('#run-page')).toBeVisible();
    await expect(page.locator('#pane-body .tabbar .who-name')).toHaveText('Council');
    await page.click('#next');
    await expect(page.locator('#pane-body .tabbar .who-name')).toHaveText('Review panel');
    await page.click('#next');
    await expect(page.locator('#run-page')).toHaveCount(0);
    expect(await page.locator('#pane-body').getAttribute('data-for')).toMatch(new RegExp(`/${ids[ids.indexOf('run:s-panel') + 1]}$`));
    await page.keyboard.press('Alt+Meta+ArrowUp');
    await expect(page.locator('#pane-body .tabbar .who-name')).toHaveText('Review panel');
    // Back from a run marks its row in the list.
    await page.click('#back');
    await expect(runRow(page, 's-panel')).toHaveAttribute('aria-current', 'true');
  });
  test('a run row keeps the keyboard through a refresh', async ({ page }) => {
    await page.goto('/');
    const run = runRow(page, 's-council');
    await expect(run).toHaveCount(1);
    await run.focus();
    const t0 = await page.evaluate(() => performance.now());
    // A Fleet read that started after the focus has finished: the list was drawn again.
    await page.waitForFunction((t) => window.__calls.some((c) => c.name === 'Fleet' && c.start > t && c.end), t0);
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0))));
    expect(await page.evaluate(() => document.activeElement?.dataset?.run || '')).toMatch(/\/s-council$/);
    await page.keyboard.press('Enter');
    await expect(page.locator('#run-page')).toBeVisible();
    await expect(page.locator('#pane-body .tabbar .who-name')).toHaveText('Council');
  });

  test('a run waiting only on a teammate\'s seat is grey, not needs you', async ({ page }) => {
    await page.goto('/?teammate=1&select=s-sage');
    await expect(page.locator('#pane')).toBeVisible();
    await back(page);
    const run = runRow(page, 's-council');
    await expect(run).not.toHaveClass(/needs/);
    await expect(run.locator('.c-state .st-wait')).toHaveText('waiting on a teammate');
    await expect(run.locator('.c-state .st-ask')).toHaveCount(0);
    // Sorted with the runs, after the stuck helper; not counted.
    const ids = await order(page);
    expect(ids.indexOf('run:s-council')).toBe(ids.indexOf('s-ivy') + 1);
    const amber = await page.locator('#rows .row.needs').count();
    expect(amber).toBe(3);
    await expect(page.locator('#helpers-badge')).toHaveText(String(amber));
    await expect(page.locator('#foot-counts')).toContainText(`${amber} need you`);
    // Next that needs you walks the amber rows and never reaches the run.
    await helperRow(page, 's-sage').click();
    await expect(page.locator('#next-needs')).toHaveText(`Next that needs you · ${amber}`);
    for (let i = 0; i < amber + 1; i++) {
      await page.keyboard.press('Meta+j');
      await expect(page.locator('#pane')).toBeVisible();
      await expect(page.locator('#run-page')).toHaveCount(0);
    }
    // Its page still says who it waits on, without amber.
    await back(page);
    await run.click();
    const rp = page.locator('#run-page');
    await expect(rp.locator('.run-needs')).toHaveText('A teammate’s seat is waiting for an answer.');
    await expect(rp.locator('.run-needs')).not.toHaveClass(/ask/);
  });

  test('a run whose seat asks you needs you, once', async ({ page }) => {
    await page.goto('/?seatasks=1');
    const run = runRow(page, 's-council');
    await expect(run).toHaveClass(/needs/);
    await expect(run.locator('.c-state')).toContainText('a seat asks you');
    // Group 0: before the stuck helper, among the others that need you.
    const ids = await order(page);
    expect(ids.indexOf('run:s-council')).toBeLessThan(ids.indexOf('s-ivy'));
    // Counted once: the badge says as many as the list has amber rows.
    const amber = await page.locator('#rows .row.needs').count();
    await expect(page.locator('#helpers-badge')).toHaveText(String(amber));
    await expect(page.locator('#foot-counts')).toContainText(`${amber} need you`);
    // Next that needs you from the list: the run (newest first), its tile marked.
    await page.keyboard.press('Meta+j');
    const rp = page.locator('#run-page');
    await expect(rp).toBeVisible();
    await expect(rp.locator('.run-needs')).toContainText('Gemini’s seat asks you');
    const tile = rp.locator('.run-seat.asks');
    await expect(tile).toHaveCount(1);
    await expect(tile).toContainText('Gemini');
    await expect(tile).toContainText('asks you');
    await tile.click();
    await expect(page.locator('#pane-body .tabbar .who-name')).toHaveText('Council seat Gemini');
    await expect(page.locator('#back-run')).toBeVisible();
    // The seat sits at its run's place, and Next that needs you moves on.
    await expect(page.locator('#pos')).toHaveText(`${ids.indexOf('run:s-council') + 1} of ${ids.length}`);
    await page.click('#next-needs');
    await expect(page.locator('#run-page')).toHaveCount(0);
    await expect(page.locator('#pane-body .tabbar .who-name')).not.toHaveText(/Council/);
  });

  test('a finished run whose lead asks you needs you', async ({ page }) => {
    await page.goto('/?leadasks=1');
    const run = runRow(page, 's-panel');
    await expect(run).toHaveClass(/needs/);
    await expect(run.locator('.c-state')).toContainText('the lead asks you');
    await run.click();
    await expect(page.locator('#run-page .run-seat.lead.asks')).toContainText('asks you');
    await expect(page.locator('#run-page .run-needs')).toContainText('The lead asks you');
  });

  test('a run whose seat is stuck sorts with the stuck', async ({ page }) => {
    await page.goto('/?seatstuck=1');
    const run = runRow(page, 's-council');
    await expect(run.locator('.c-state')).toContainText('a seat is stuck');
    await expect(run).not.toHaveClass(/needs/);
    const ids = await order(page);
    // Stuck, newest first: the council (6m) just before Ivy (3h).
    expect(ids.indexOf('run:s-council')).toBe(ids.indexOf('s-ivy') - 1);
    await run.click();
    await expect(page.locator('#run-page .run-seat.stuck')).toContainText('Claude');
    await expect(page.locator('#run-page .run-needs')).toContainText('Claude’s seat is stuck');
    // From the stuck seat's chat, Next that needs you goes to a helper, not back to its run.
    await page.locator('#run-page .run-seat.stuck').click();
    await expect(page.locator('#pane-body .tabbar .who-name')).toHaveText('Council seat Claude');
    await page.click('#next-needs');
    await expect(page.locator('#pane-body .tabbar .who-name')).not.toHaveText(/Council/);
    await expect(page.locator('#run-page')).toHaveCount(0);
  });

  test('Clean up says whose seats it deletes', async ({ page }) => {
    await page.goto('/?runs=over');
    await runRow(page, 's-panel').click();
    const rp = page.locator('#run-page');
    const clean = rp.getByRole('button', { name: 'Clean up all finished runs’ seats (2 runs)' });
    await expect(clean).toBeVisible();
    await clean.click();
    await expect(page.locator('#toast')).toContainText(/Deleted \d+ finished seats from 2 runs; the counts are kept/);
    await expect(rp.getByRole('button', { name: /^Clean up/ })).toHaveCount(0);
  });
});
test('a run-once helper runs its task as one turn of claude -p and can\'t be messaged', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#rows .row').first()).toBeVisible();
  await pickNew(page, page.locator('#new-btn'));
  const once = page.locator('#new-once');
  await expect(page.locator('#new-once-row')).toBeVisible();
  // Only Claude Code runs once.
  await page.locator('#new-agent').getByRole('radio', { name: /Codex/ }).click();
  await expect(page.locator('#new-once-row')).toBeHidden();
  await page.locator('#new-agent').getByRole('radio', { name: /Claude Code/ }).click();
  await page.locator('#new-once-row').click();
  await expect(once).toBeChecked();
  // It needs a task: there is nothing to talk to afterwards.
  await page.getByRole('button', { name: 'Start helper' }).click();
  await expect(page.locator('.toast').last()).toContainText('needs a task');
  await page.locator('#new-form textarea[name=task]').fill('Summarise yesterday’s errors');
  await page.getByRole('button', { name: 'Start helper' }).click();
  // The new helper opens; its header and its list row are marked.
  await expect(page.locator('#pane-body .tabbar .once-mark')).toBeVisible();
  await expect(page.locator('#rows .row', { hasText: 'Summarise yesterday' }).locator('.once-mark')).toHaveCount(1);
  // Read-only: no message box, no assistant screen or shell.
  await expect(page.locator('#pane-body .composer textarea')).toHaveCount(0);
  await expect(page.locator('#pane-body .run-once-note')).toContainText('Runs once');
  await page.locator('.tabbar .icon-btn[aria-label=More]').click();
  await expect(page.locator('#menu').getByRole('button', { name: /screen$/ })).toHaveCount(0);
  await expect(page.locator('#menu').getByRole('button', { name: 'Schedule a message…' })).toHaveCount(0);
});


test('a helper started before the greenhouse was updated offers to restart and finish it', async ({ page }) => {
  await page.goto('/?select=s-basil&oldsidecar=1');
  const note = page.locator('#pane-body .old-sidecar');
  await expect(note).toContainText('started before Greenhouse was updated, so its questions can’t reach you yet');
  await note.getByRole('button', { name: 'Restart' }).click();
  await expect(page.locator('#toast')).toContainText('is starting again');
  await expect(note).toHaveCount(0);
  // Without the flag there's nothing to finish.
  await page.goto('/?select=s-fern');
  await expect(page.locator('#pane-body .chat')).toBeVisible();
  await expect(page.locator('#pane-body .old-sidecar')).toHaveCount(0);
});

test('content from a newer greenhouse shows plainly, with a way to a newer app', async ({ page }) => {
  await page.goto('/?newer=1&select=s-basil');
  const chat = page.locator('#pane');
  // An entry kind this app doesn't know.
  const sketch = chat.locator('.newer', { hasText: 'The helper sent a 3D sketch of the page' });
  await expect(sketch).toBeVisible();
  await expect(sketch).toContainText('A newer Tiny Systems shows this properly.');
  // A question that needs a newer content version: its words, no answer buttons.
  const q = chat.locator('.newer', { hasText: 'Pick a colour for the header' });
  await expect(q).toBeVisible();
  await q.getByRole('button', { name: 'Check for updates' }).click();
  await expect.poll(() => page.evaluate(() => window.__checkedUpdates || 0)).toBe(1);
  // A request message that needs more.
  await openPricingRequest(page);
  const m = page.locator('.rq-thread .rq-msg .newer', { hasText: 'A sketch of the pricing table' });
  await expect(m).toBeVisible();
});
