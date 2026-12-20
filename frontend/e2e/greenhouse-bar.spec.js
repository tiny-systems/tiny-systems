import { test, expect } from '@playwright/test';

// Two bars: the top bar holds what is about the whole app (the switcher,
// search, map, messaging several helpers, settings, help); the greenhouse
// bar under it holds what is about the greenhouse picked in the switcher
// (its helpers and requests, its page's tabs, Read again, New).

async function switchTo(page, name) {
  await page.locator('#gh-switch').click();
  await page.locator('#gh-menu [role=menuitem][data-key]', { has: page.locator('.gh-name', { hasText: name }) }).click();
  await expect(page.locator('#gh-menu')).toBeHidden();
}

const bar = (page) => page.locator('#gh-bar');
const tab = (page, name) => bar(page).getByRole('tab', { name });

test('the top bar holds only what is about the whole app', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#rows .row').first()).toBeVisible();
  const ids = await page.locator('#top').evaluate((top) => [...top.querySelectorAll('button, input')]
    .filter((e) => e.offsetParent !== null)
    .map((e) => e.id || `${e.className}:${e.dataset.view || ''}`));
  expect(ids).toEqual(['gh-switch', 'search', 'top-btn with-ico:map', 'many-btn', 'settings-btn', 'help']);
  // Nothing about one greenhouse up there.
  for (const sel of ['[data-view=helpers]', '[data-view=requests]', '#new-btn', '[role=tab]', '#gh-page', '#gh-reread']) {
    await expect(page.locator('#top').locator(sel)).toHaveCount(0);
  }
});

test('the greenhouse bar: helpers, requests, the page tabs, Read again, New, in that order', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#rows .row').first()).toBeVisible();
  await expect(bar(page)).toBeVisible();
  await expect(bar(page)).toHaveAttribute('aria-label', /Greenhouse/);
  const words = await bar(page).evaluate((b) => [...b.querySelectorAll('button')]
    .filter((e) => e.offsetParent !== null)
    // Each one's own words, without the counts and marks beside them.
    .map((e) => [...e.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim()).textContent.trim()));
  expect(words).toEqual(['Helpers', 'Requests', 'Overview', 'People', 'Sign-ins', 'Internet', 'Advanced', 'Read again', 'New']);
  await expect(bar(page).locator('.top-btn[data-view=helpers]')).toHaveAttribute('aria-current', 'true');
  await expect(bar(page).locator('[role=tab][aria-selected=true]')).toHaveCount(0);
  // A tab opens that tab of the greenhouse's page, and is marked.
  await tab(page, 'Internet').click();
  await expect(page.locator('#gp')).toBeVisible();
  await expect(page.locator('#gp .gs-hosts')).toBeVisible();
  await expect(tab(page, 'Internet')).toHaveAttribute('aria-selected', 'true');
  await expect(bar(page).locator('[role=tab][aria-selected=true]')).toHaveCount(1);
  await expect(bar(page).locator('.top-btn[aria-current=true]')).toHaveCount(0);
  // No second bar on the page itself.
  await expect(page.locator('#gp .gp-bar, #gp .back')).toHaveCount(0);
  await tab(page, 'Overview').click();
  await expect(page.locator('#gp .gp-about')).toBeVisible();
  await expect(tab(page, 'Overview')).toHaveAttribute('aria-selected', 'true');
  // Helpers goes back to the list; no tab is marked.
  await bar(page).locator('.top-btn[data-view=helpers]').click();
  await expect(page.locator('#list')).toBeVisible();
  await expect(page.locator('#gp')).toBeHidden();
  await expect(bar(page).locator('[role=tab][aria-selected=true]')).toHaveCount(0);
  // Requests shows under the bar too.
  await bar(page).locator('.top-btn[data-view=requests]').click();
  await expect(page.locator('#requests-view')).toBeVisible();
  await expect(bar(page)).toBeVisible();
  await expect(bar(page).locator('[role=tab][aria-selected=true]')).toHaveCount(0);
});

test('the bar acts on the greenhouse picked in the switcher', async ({ page }) => {
  await page.goto('/?second=1');
  await expect(page.locator('#rows .row').first()).toBeVisible();
  await switchTo(page, 'Office');
  await tab(page, 'Advanced').click();
  await expect(page.locator('#gp')).toBeVisible();
  await expect(page.locator('#gp h1')).toHaveText('Office');
  await expect(tab(page, 'Advanced')).toHaveAttribute('aria-selected', 'true');
  // Switching on the page shows the other greenhouse's same tab.
  await switchTo(page, 'Greenhouse');
  await expect(page.locator('#gp h1')).toHaveText('Greenhouse');
  await expect(tab(page, 'Advanced')).toHaveAttribute('aria-selected', 'true');
  // Opened from All greenhouses, a greenhouse's page makes it the one on show.
  await page.locator('#gh-switch').click();
  await page.locator('#gh-menu').getByRole('menuitem', { name: 'All greenhouses' }).click();
  await expect(bar(page)).toBeHidden();
  await page.locator('#gv-rows .gv-row', { hasText: 'Office' }).locator('.glink').click();
  await expect(page.locator('#gp h1')).toHaveText('Office');
  await expect(page.locator('#gh-switch .gh-sw-name')).toHaveText('Office');
  await expect(bar(page)).toBeVisible();
});

test('whole-app pages hide the greenhouse bar; going back shows it', async ({ page }) => {
  await page.goto('/');
  await expect(bar(page)).toBeVisible();
  await page.locator('#top .top-btn[data-view=map]').click();
  await expect(page.locator('#map-view')).toBeVisible();
  await expect(bar(page)).toBeHidden();
  await page.locator('#settings-btn').click();
  await expect(page.locator('#settings-view')).toBeVisible();
  await expect(bar(page)).toBeHidden();
  // Settings' page sits right under the top bar.
  expect((await page.locator('#settings-view').boundingBox()).y).toBeLessThanOrEqual(45);
  // Picking a greenhouse in the switcher goes to it: its list, the bar back.
  await switchTo(page, 'Greenhouse');
  await expect(page.locator('#list')).toBeVisible();
  await expect(bar(page)).toBeVisible();
  // Back on Map and on Settings returns to where you were, the bar too.
  await page.locator('#top .top-btn[data-view=map]').click();
  await expect(bar(page)).toBeHidden();
  await expect(page.locator('#top .top-btn[data-view=map]')).toHaveAttribute('aria-current', 'true');
  await page.locator('#map-view .back').click();
  await expect(page.locator('#list')).toBeVisible();
  await expect(bar(page)).toBeVisible();
  await page.locator('.gp-tab', { hasText: 'People' }).click();
  await expect(page.locator('#gp .gp-people')).toBeVisible();
  await page.locator('#settings-btn').click();
  await expect(bar(page)).toBeHidden();
  await page.locator('#settings-view .back').click();
  await expect(page.locator('#gp .gp-people')).toBeVisible();
  await expect(bar(page)).toBeVisible();
  await expect(tab(page, 'People')).toHaveAttribute('aria-selected', 'true');
});

test('with no greenhouse yet there is no greenhouse bar', async ({ page }) => {
  await page.goto('/?empty=1');
  await expect(page.locator('#gh-switch')).toHaveText(/Add greenhouse/);
  await expect(bar(page)).toBeHidden();
});

test('one Read again, for whatever is showing, and it shows it is reading', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#rows .row').first()).toBeVisible();
  const again = page.locator('#gh-reread');
  await expect(page.getByRole('button', { name: 'Read again' })).toHaveCount(1);
  await expect(page.locator('#filters').getByRole('button', { name: 'Read again' })).toHaveCount(0);
  await expect(page.locator('#gh-read')).toHaveText(/^Read (just now|\d+ s ago)$/);
  // On the list.
  await page.evaluate(() => { window.__slow = 1500; });
  await again.click();
  await expect(again).toHaveAttribute('aria-busy', 'true');
  await page.evaluate(() => { window.__slow = 0; });
  await expect(again).not.toHaveAttribute('aria-busy', 'true', { timeout: 10000 });
  // On a greenhouse tab.
  await tab(page, 'Overview').click();
  await expect(page.locator('#gp .gp-about')).toBeVisible();
  await expect(page.locator('button:has-text("Read again")')).toHaveCount(1);
  await page.evaluate(() => { window.__slow = 1500; });
  const before = await page.evaluate(() => window.__calls.filter((c) => c.name === 'Health').length);
  await again.click();
  await expect(again).toHaveAttribute('aria-busy', 'true');
  await page.evaluate(() => { window.__slow = 0; });
  await expect(again).not.toHaveAttribute('aria-busy', 'true', { timeout: 10000 });
  expect(await page.evaluate(() => window.__calls.filter((c) => c.name === 'Health').length)).toBeGreaterThan(before);
  await expect(page.locator('#gh-read')).toHaveText(/^Read (just now|\d+ s ago)$/);
});

test('an asleep greenhouse keeps its bar; the tabs that need it awake are disabled and say why', async ({ page }) => {
  await page.goto('/?asleep=1');
  await expect(page.locator('#gh-switch .gh-dot.asleep')).toBeVisible({ timeout: 10000 });
  await expect(bar(page)).toBeVisible();
  await expect(bar(page).locator('.pill')).toHaveText('Asleep');
  await expect(tab(page, 'Overview')).toBeEnabled();
  for (const name of ['People', 'Sign-ins', 'Internet', 'Advanced']) {
    await expect(tab(page, name)).toHaveAttribute('aria-disabled', 'true');
    await expect(tab(page, name)).toHaveAttribute('title', /asleep/i);
  }
  // Still reachable from the keyboard, so why is heard; pressed, it says why.
  await tab(page, 'Internet').focus();
  await expect(tab(page, 'Internet')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#toast')).toContainText('asleep');
  await expect(page.locator('#gp .gs-hosts')).toHaveCount(0);
  await tab(page, 'Overview').click();
  await expect(page.locator('#gp').getByRole('button', { name: 'Wake' })).toBeVisible();
});

test('at 760 px each bar stays one row', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 700 });
  await page.goto('/?longname=1');
  await expect(page.locator('#rows .row').first()).toBeVisible();
  const heights = async () => [
    (await page.locator('#top').boundingBox()).height,
    (await bar(page).boundingBox()).height,
  ];
  expect(await heights()).toEqual([44, 40]);
  await expect(page.locator('#new-btn')).toBeInViewport();
  await expect(page.locator('#gh-reread')).toBeInViewport();
  await expect(page.locator('#help')).toBeInViewport();
  await tab(page, 'People').click();
  await expect(page.locator('#gp .gp-people')).toBeVisible();
  expect(await heights()).toEqual([44, 40]);
  await expect(page.locator('#new-btn')).toBeInViewport();
});

test('Map’s Back keeps focus and a held press through the map’s refreshes', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#rows .row').first()).toBeVisible();
  await page.locator('#top .top-btn[data-view=map]').click();
  const back = page.locator('#map-view .back');
  await back.focus();
  await back.evaluate((b) => { b.dataset.mark = '1'; });
  await page.waitForTimeout(6000); // past two refreshes
  await expect(back).toBeFocused();
  await expect(back).toHaveAttribute('data-mark', '1');
  // A press held past a refresh still goes back.
  const box = await back.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(3500);
  await page.mouse.up();
  await expect(page.locator('#list')).toBeVisible();
  await expect(bar(page)).toBeVisible();
});

test('going between Map and Settings does not stack Backs', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#rows .row').first()).toBeVisible();
  await tab(page, 'People').click();
  await expect(page.locator('#gp .gp-people')).toBeVisible();
  for (let i = 0; i < 3; i++) {
    await page.locator('#top .top-btn[data-view=map]').click();
    await expect(page.locator('#map-view')).toBeVisible();
    await page.locator('#settings-btn').click();
    await expect(page.locator('#settings-view')).toBeVisible();
  }
  // One Back returns to the greenhouse page it all started from.
  await page.locator('#settings-view .back').click();
  await expect(page.locator('#gp .gp-people')).toBeVisible();
  await expect(tab(page, 'People')).toHaveAttribute('aria-selected', 'true');
  await page.locator('#top .top-btn[data-view=map]').click();
  await page.locator('#map-view .back').click();
  await expect(page.locator('#gp .gp-people')).toBeVisible();
});

test('on Requests, how fresh is the oldest of the greenhouses read', async ({ page }) => {
  await page.goto('/?second=1');
  await expect(page.locator('#rows .row').first()).toBeVisible();
  await bar(page).locator('.top-btn[data-view=requests]').click();
  await expect(page.locator('#requests-view')).toBeVisible();
  await expect(page.locator('#gh-reread')).toHaveAttribute('title', /every greenhouse/);
  await expect(page.locator('#gh-read')).toHaveText(/^Read (just now|\d+ s ago)$/);
});

test('Requests with none shows only the note, no empty thread box', async ({ page }) => {
  await page.goto('/?requests=none');
  await page.locator('#gh-bar [data-view=requests]').click();
  await expect(page.locator('#rq .rq-note')).toContainText('No requests yet');
  await expect(page.locator('#rq .rq-thread')).toHaveCount(0);
});

test('the top bar icon button sits flat like its text neighbours', async ({ page }) => {
  await page.goto('/');
  const bg = await page.locator('#many-btn').evaluate((b) => getComputedStyle(b).backgroundColor);
  expect(bg).toBe('rgba(0, 0, 0, 0)');
});

test('every greenhouse bar button and tab wears a line icon in its own colour', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#rows .row').first()).toBeVisible();
  const items = bar(page).locator('.top-btn[data-view], [role=tab]');
  await expect(items).toHaveCount(7);
  const seen = await items.evaluateAll((bs) => bs.map((b) => {
    const svg = b.firstElementChild;
    const words = [...b.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
    return {
      svg: svg?.tagName.toLowerCase(),
      hidden: svg?.getAttribute('aria-hidden'),
      size: svg && [svg.getAttribute('width'), svg.getAttribute('height')],
      stroke: svg?.getAttribute('stroke'),
      fill: svg?.getAttribute('fill'),
      // Icon before the words.
      first: !!(svg && words && (svg.compareDocumentPosition(words) & Node.DOCUMENT_POSITION_FOLLOWING)),
    };
  }));
  for (const s of seen) expect(s).toEqual({ svg: 'svg', hidden: 'true', size: ['16', '16'], stroke: 'currentColor', fill: 'none', first: true });
  // The icon is drawn in the button's colour: dim at rest, bright on show.
  const sameColour = () => items.evaluateAll((bs) => bs.every((b) => getComputedStyle(b.querySelector('svg')).color === getComputedStyle(b).color));
  expect(await sameColour()).toBe(true);
  const colourOf = (loc) => loc.evaluate((b) => getComputedStyle(b.querySelector('svg')).color);
  const rest = await colourOf(tab(page, /Internet/));
  await tab(page, /Internet/).click();
  await expect(tab(page, /Internet/)).toHaveAttribute('aria-selected', 'true');
  await page.mouse.move(640, 600);
  expect(await colourOf(tab(page, /Internet/))).not.toBe(rest);
  expect(await sameColour()).toBe(true);
  // A mark on a tab redraws it; the icon stays.
  await bar(page).locator('.top-btn[data-view=helpers]').click();
  await expect(bar(page).locator('[role=tab] svg.ico')).toHaveCount(5);
});

test('a bar button’s tooltip sits under that button, not under the one beside it', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#rows .row').first()).toBeVisible();
  const helpers = bar(page).locator('.top-btn[data-view=helpers]');
  const requests = bar(page).locator('.top-btn[data-view=requests]');
  await requests.hover();
  const tipBox = page.locator('#tip');
  await expect(tipBox).toBeVisible();
  await expect(tipBox).toHaveText(/^Requests/);
  const t = await tipBox.boundingBox();
  const h = await helpers.boundingBox();
  const r = await requests.boundingBox();
  // Wider than its button, it still starts at the button, clear of Helpers.
  expect(t.width).toBeGreaterThan(r.width);
  expect(t.x).toBeGreaterThanOrEqual(r.x - 0.5);
  expect(t.x).toBeGreaterThanOrEqual(h.x + h.width);
  await helpers.hover();
  await expect(tipBox).toHaveText(/^Helpers/);
  const t2 = await tipBox.boundingBox();
  expect(t2.x).toBeGreaterThanOrEqual(h.x - 0.5);
});
