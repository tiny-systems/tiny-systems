import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

// The phone page, served as the Mac serves it, against a stubbed Mac: the
// fleet read returns one helper's request draft, and answers are recorded.
const PAGE = readFileSync(new URL('../phone/index.html', import.meta.url), 'utf8');

const draftQuestion = {
  name: 'q-draft', session: 's-basil', idle: false,
  text: 'A stable link · proposed\n> I\'ll serve the page at /pricing for good.\n> Ship date: Friday.\n\n[Accept] (accept) — suggested\n  That works.',
  options: ['Accept', 'Ask when', "Don't send"],
  action: { type: 'sendRequest', params: { request: 'r-1', session: 's-basil', suggested: 'Accept', drafts: '[]' } },
  request: {
    request: 'r-1', suggested: 'Accept',
    drafts: [
      { label: 'Ask when', intent: 'comment', text: 'When exactly does it ship?\nWe send on Monday.' },
      { label: 'Accept', intent: 'accept', text: 'That works: /pricing is what the email will link to.', link: 'https://example.com/pr/7' },
      { label: 'Point elsewhere', intent: 'comment', text: '<b>not bold</b>', link: 'javascript:alert(1)' },
    ],
  },
};

async function phone(page, question) {
  const answers = [];
  await page.route('**/phone-page/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGE }));
  await page.route('**/api/fleet', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify([
    { target: { context: 'demo', namespace: 'demo', name: 'Demo' }, rows: [{ name: 's-basil', title: 'Welcome email', phase: 'Running', question }], loose: [] },
  ]) }));
  await page.route('**/api/answer', (r) => { answers.push(JSON.parse(r.request().postData())); return r.fulfill({ contentType: 'application/json', body: '{}' }); });
  await page.goto('/phone-page/#k=test-key');
  return answers;
}

test('the phone shows a request draft in full and sends the tapped one', async ({ page }) => {
  const answers = await phone(page, draftQuestion);
  const card = page.locator('.card.waiting');
  await expect(card).toContainText('A stable link · proposed');
  await expect(card.locator('.rq-last')).toContainText("I'll serve the page at /pricing for good.");
  await expect(card.locator('.rq-last')).toContainText('Ship date: Friday.');
  // Every draft in full, the suggested one first and marked.
  const drafts = card.locator('.rq-draft');
  await expect(drafts).toHaveCount(3);
  await expect(drafts.first()).toContainText('Accept');
  await expect(drafts.first()).toContainText('suggested');
  await expect(drafts.first()).toContainText('That works: /pricing is what the email will link to.');
  await expect(drafts.nth(1)).toContainText('When exactly does it ship?');
  await expect(drafts.nth(1)).toContainText('We send on Monday.');
  // Text is text, and only web links are links.
  await expect(drafts.nth(2)).toContainText('<b>not bold</b>');
  await expect(drafts.first().getByRole('link', { name: 'https://example.com/pr/7' })).toHaveAttribute('href', 'https://example.com/pr/7');
  await expect(drafts.nth(2).getByRole('link')).toHaveCount(0);
  await expect(drafts.nth(2)).toContainText('javascript:alert(1)');
  // Not a permission request: no unknown-action warning, no Allow/Deny.
  await expect(card).not.toContainText('doesn’t know');
  await expect(card.getByRole('button', { name: 'Allow' })).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Deny' })).toHaveCount(0);
  const btns = card.locator('.opts button');
  await expect(btns).toHaveText(['Accept', 'Ask when', 'Point elsewhere', 'Don’t send']);
  await card.getByRole('button', { name: 'Ask when' }).click();
  await expect.poll(() => answers.length).toBe(1);
  expect(answers[0]).toMatchObject({ question: 'q-draft', answer: 'Ask when' });
});

test('the phone’s Don’t send sends exactly what the desktop sends', async ({ page }) => {
  const answers = await phone(page, draftQuestion);
  await page.locator('.card.waiting').getByRole('button', { name: 'Don’t send' }).click();
  await expect.poll(() => answers.length).toBe(1);
  expect(answers[0].answer).toBe("Don't send");
  await expect(page.locator('.toast')).toHaveText('Not sent');
});

test('a new request on the phone names who it goes to and its title', async ({ page }) => {
  const q = structuredClone(draftQuestion);
  q.text = 'New bug request to s-sam: Checkout loops\n\n[Report] (comment) — suggested\n  It loops.';
  q.request = { to: 's-sam', title: 'Checkout loops', suggested: 'Report', drafts: [{ label: 'Report', intent: 'comment', text: 'It loops.' }] };
  await phone(page, q);
  const card = page.locator('.card.waiting');
  await expect(card).toContainText('New request');
  await expect(card).toContainText('s-sam');
  await expect(card).toContainText('Checkout loops');
  await expect(card.locator('.rq-last')).toHaveCount(0);
});
