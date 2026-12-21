import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { UK } from '../src/i18n-uk.js';
import { pl, setLanguage, tr } from '../src/i18n.js';

// Every phrase the app puts on screen through tr() has its Ukrainian. The
// phrases listed here stay as they are in every language: names of
// products and services, keys, commands, and the field names of the
// Claude Console, which is in English.
const SAME = new Set([
  'Claude Code', 'Claude', 'Codex', 'Sonnet', 'Opus', 'Anthropic', 'ChatGPT', 'OpenAI', 'Google', 'Tailscale', 'Kubernetes',
  'Tiny Systems', 'Tiny Systems ({0})', 'Tab', 'Esc', 'tiny {0}', ' · tiny {0}', 'cd {0} && {1}', '/effort {0}', '/model {0}',
  'sk-ant-…', 'sk-…', 'sk-ant-api…', 'fdrl_…', 'svac_…', 'wrkspc_…', 'tskey-auth-…',
  'Custom OIDC', 'Issuer URL', 'Subject', 'Audience',
]);

const phrases = () => {
  const src = ['main.js', 'tips.js', 'plant.js', 'icons.js'].map((f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')).join('\n');
  const keys = new Set();
  for (const m of src.matchAll(/\btr\(("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g)) keys.add(Function(`return ${m[1]}`)());
  return [...keys];
};

test('every phrase on screen has its Ukrainian', () => {
  const words = (k) => /[A-Za-z]/.test(k.replace(/\{\d+\}/g, ''));
  const missing = phrases().filter((k) => words(k) && !SAME.has(k) && !(k in UK));
  expect(missing).toEqual([]);
  // A translation keeps every {n} its English has.
  const holes = (s) => (s.match(/\{\d+\}/g) || []).sort().join();
  const broken = Object.entries(UK).filter(([k, v]) => typeof v === 'string' && holes(k) !== holes(v)).map(([k]) => k);
  expect(broken).toEqual([]);
});

test('Ukrainian counts take one, few and many forms', () => {
  setLanguage('uk');
  const say = (n) => `${n} ${pl(n, 'helper', 'helpers')}`;
  expect([1, 2, 4, 5, 11, 12, 14, 21, 22, 25, 101, 111].map(say)).toEqual([
    '1 помічник', '2 помічники', '4 помічники', '5 помічників', '11 помічників', '12 помічників', '14 помічників',
    '21 помічник', '22 помічники', '25 помічників', '101 помічник', '111 помічників',
  ]);
  expect(tr('Rename {0}', 'Basil')).toBe('Перейменувати Basil');
  setLanguage('en');
  expect(say(1)).toBe('1 helper');
  expect(say(3)).toBe('3 helpers');
  expect(tr('Rename {0}', 'Basil')).toBe('Rename Basil');
});

test('a Mac set to Ukrainian gets the app in Ukrainian, and Settings switches it back', async ({ page }) => {
  await page.goto('/?lang=uk');
  await expect(page.locator('html')).toHaveAttribute('lang', 'uk');
  await expect(page.getByRole('button', { name: 'Налаштування' })).toBeVisible();
  await page.getByRole('button', { name: 'Налаштування' }).click();
  await expect(page.getByRole('heading', { name: 'Налаштування', level: 1 })).toBeVisible();
  const pick = page.getByRole('combobox', { name: 'Мова' });
  await expect(pick).toHaveValue('system');
  await pick.selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
});

test('an English Mac gets English, and Українська in Settings switches it', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('combobox', { name: 'Language' }).selectOption('uk');
  await expect(page.locator('html')).toHaveAttribute('lang', 'uk');
  await expect(page.getByRole('button', { name: 'Помічники' })).toBeVisible();
});
