import { test, expect } from '@playwright/test';

// MCP servers the greenhouse or a project gives every new helper.

const tab = (page, name) => page.locator('#gh-bar [role=tab]', { hasText: name });

async function helperServers(page) {
  await page.locator('.tabbar .icon-btn[aria-label=More]').click();
  await page.locator('#menu button', { hasText: 'MCP servers…' }).click();
  const names = await page.locator('#wizard .mcp-row.has b').allTextContents();
  await page.locator('#wizard').getByRole('button', { name: 'Cancel' }).click();
  return names;
}

test('the greenhouse gives every new helper its servers; one helper can leave one out', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#rows .row').first()).toBeVisible();
  await tab(page, 'Internet').click();
  const sec = page.locator('#gp .mcp-shared');
  await expect(sec.locator('h2.sec-h svg.ico-plug')).toHaveCount(1);
  await expect(sec).toContainText('None yet');
  await sec.getByRole('button', { name: 'Add…' }).click();
  const wz = page.locator('#wizard');
  await expect(wz.getByRole('heading')).toHaveText('MCP servers for every helper in Greenhouse');
  await wz.locator('label', { hasText: 'linear' }).locator('input').check();
  await wz.locator('label', { hasText: 'higgsfield' }).locator('input').check();
  await wz.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#toast')).toContainText('New helpers in Greenhouse start with these servers');
  await expect(sec.locator('.mcp-list b')).toHaveText(['higgsfield', 'linear']);

  // New helper lists them ticked; untick one and the helper goes without it.
  await page.locator('#new-btn').click();
  await page.locator('#menu').getByRole('button', { name: 'New helper' }).click();
  const field = page.locator('#new-shared-mcp-field');
  await expect(field).toBeVisible();
  await expect(field.locator('label')).toHaveText(['higgsfield from the greenhouse', 'linear from the greenhouse']);
  await expect(field.locator('input:checked')).toHaveCount(2);
  // Not offered again among this Mac's servers.
  await expect(page.locator('#new-mcp label:visible')).toHaveCount(2);
  await expect(page.locator('#new-mcp label', { hasText: 'linear' })).toBeHidden();
  await field.locator('label', { hasText: 'higgsfield' }).locator('input').uncheck();
  await page.locator('#new-form textarea[name=task]').fill('Triage the inbox');
  await page.getByRole('button', { name: 'Start helper' }).click();
  await expect(page.locator('#pane')).toBeVisible();
  expect(await helperServers(page)).toEqual(['linear']);
});

test('a project gives its helpers its servers, ahead of the greenhouse’s', async ({ page }) => {
  await page.goto('/?sharedmcp=1');
  await expect(page.locator('#rows .row').first()).toBeVisible();
  await page.locator('.chip', { hasText: 'website' }).first().click();
  await page.locator('#filter-brief').click();
  const pv = page.locator('#project-view');
  const sec = pv.locator('.mcp-shared');
  await expect(sec.locator('h2')).toHaveText('MCP servers for its helpers');
  await sec.getByRole('button', { name: 'Add…' }).click();
  const wz = page.locator('#wizard');
  await expect(wz.getByRole('heading')).toHaveText('MCP servers for helpers in website');
  // A server typed in has to be one https site.
  await wz.getByRole('button', { name: 'Add by address' }).click();
  await wz.getByLabel('Server name').fill('figma');
  await wz.getByLabel('Server address').fill('http://localhost:3845/mcp');
  await wz.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#toast')).toContainText('https://');
  await wz.getByLabel('Server address').fill('https://mcp.figma.com/mcp');
  await wz.getByRole('button', { name: 'Save' }).click();
  await expect(sec.locator('.mcp-list b')).toHaveText(['figma']);

  await pv.getByRole('button', { name: 'New helper here' }).click();
  const field = page.locator('#new-shared-mcp-field');
  await expect(field.locator('label')).toHaveText(['figma from website', 'linear from the greenhouse']);
  await page.locator('#new-form textarea[name=task]').fill('Fix the hero');
  await page.getByRole('button', { name: 'Start helper' }).click();
  await expect(page.locator('#pane')).toBeVisible();
  expect(await helperServers(page)).toEqual(['figma', 'linear']);
});
