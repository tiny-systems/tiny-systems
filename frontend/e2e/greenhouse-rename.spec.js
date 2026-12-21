import { test, expect } from '@playwright/test';

// Renaming a greenhouse gives it your own name in this app; the greenhouse
// itself and tiny's name for it stay as they are.

const menu = (page) => page.locator('#gh-menu');
const tab = (page, name) => page.locator('#gh-bar [role=tab]', { hasText: name });

// Rename is under Name on the Advanced tab; the greenhouse menu has none.
async function openRename(page) {
  await tab(page, 'Advanced').click();
  await page.locator('#gp').getByRole('button', { name: 'Rename…' }).click();
}

test('a greenhouse is renamed from its Advanced tab and shows the new name everywhere', async ({ page }) => {
  await page.goto('/?second=1');
  await expect(page.locator('#rows .row').first()).toBeVisible();
  await openRename(page);
  const wz = page.locator('#wizard');
  await expect(wz.getByRole('heading', { name: 'Rename Greenhouse' })).toBeVisible();
  await wz.getByLabel('Name').fill('  Our   garden ');
  await wz.getByRole('button', { name: 'Rename' }).click();
  await expect(wz).not.toBeVisible();
  await expect(page.locator('#gh-switch')).toContainText('Our garden');
  // The page says whose name it is and what tiny still calls it.
  await expect(page.locator('#gp h1')).toHaveText('Our garden');
  await expect(page.locator('#gp')).toContainText('Shown as Our garden, your name for it');
  await expect(page.locator('#gp h2.sec-h', { hasText: 'Name' }).locator('svg.ico-tag')).toHaveCount(1);
});

test('a name another greenhouse shows is refused; an empty one brings its own back', async ({ page }) => {
  await page.goto('/?second=1');
  await expect(page.locator('#rows .row').first()).toBeVisible();
  await openRename(page);
  const wz = page.locator('#wizard');
  await wz.getByLabel('Name').fill('office');
  await wz.getByRole('button', { name: 'Rename' }).click();
  await expect(page.locator('#toast')).toContainText('another greenhouse is already called Office');
  await expect(wz).toBeVisible();
  await wz.getByLabel('Name').fill('Shed');
  await wz.getByRole('button', { name: 'Rename' }).click();
  await expect(page.locator('#gh-switch')).toContainText('Shed');
  await openRename(page);
  await wz.getByLabel('Name').fill('');
  await wz.getByRole('button', { name: 'Rename' }).click();
  await expect(page.locator('#gh-switch')).toContainText('Greenhouse');
});

test('the greenhouse menu has no Rename', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#rows .row').first()).toBeVisible();
  await page.locator('#gh-switch').click();
  await expect(menu(page).getByRole('menuitem', { name: /Rename/ })).toHaveCount(0);
});
