// Words on screen in the person's language. English is the source: every
// phrase is written in English in the code, and that English is its key
// in the other languages' lists. A phrase a list lacks shows in English.
//
// tr('Rename {0}', name) fills {0}, {1}… with what follows.
// pl(n, 'helper', 'helpers') picks the word for a count: English has one
// and many, Ukrainian one, few and many (1 помічник, 2 помічники,
// 5 помічників), kept in the list under 'helper|helpers'.

import { UK } from './i18n-uk.js';

const LISTS = { uk: UK };

let back = null;

// LANGUAGES are the ones Settings offers, by code, in their own words.
export const LANGUAGES = [['en', 'English'], ['uk', 'Українська']];

let list = null;
let lang = 'en';

// pickLanguage is the language for a setting: 'system' (or empty) takes
// the first of this Mac's languages the app has, anything else names one.
// English when nothing fits. The menu bar (language.go) picks the same.
export function pickLanguage(choice, system = []) {
  if (choice && choice !== 'system') return choice === 'en' || LISTS[choice] ? choice : 'en';
  for (const l of system) {
    const c = String(l).toLowerCase().slice(0, 2);
    if (c === 'en' || LISTS[c]) return c;
  }
  return 'en';
}

// Many words are made once, as the page loads, before the app can ask
// this Mac. So the page keeps the language it last spoke and starts in
// it; when the setting or the Mac's languages say otherwise, the page
// switches and reloads (see main.js start).
const KEY = 'tiny.language';

function use(code) {
  lang = LISTS[code] ? code : 'en';
  list = LISTS[lang] || null;
  back = null;
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
}

try { use(localStorage.getItem(KEY) || 'en'); } catch { use('en'); }

// setLanguage speaks code from now on, and from the next load. It
// returns whether that changed anything.
export function setLanguage(code) {
  const was = lang;
  use(code);
  try { localStorage.setItem(KEY, lang); } catch { /* private mode: this load only */ }
  return lang !== was;
}

export const language = () => lang;

// english finds the English a translated phrase came from (itself when it
// is English already or has no entry).
export function english(text) {
  if (!list) return text;
  if (!back) {
    back = new Map();
    for (const [k, v] of Object.entries(list)) if (typeof v === 'string') back.set(v, k);
  }
  return back.get(text) ?? text;
}

const fill = (s, args) => (args.length ? s.replace(/\{(\d+)\}/g, (m, i) => (args[i] === undefined ? m : String(args[i]))) : s);

export function tr(key, ...args) {
  const s = (list && list[key]) || key;
  return fill(s, args);
}

// Ukrainian plural form for n: one (1, 21, 31…), few (2–4, 22–24…), many.
function ukForm(n) {
  const a = Math.abs(Math.trunc(Number(n) || 0));
  const d = a % 10, h = a % 100;
  if (d === 1 && h !== 11) return 0;
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return 1;
  return 2;
}

export function pl(n, one, many) {
  const forms = list && list[`${one}|${many}`];
  if (Array.isArray(forms)) return forms[lang === 'uk' ? ukForm(n) : Number(n) === 1 ? 0 : 1];
  return Number(n) === 1 ? one : many;
}

// translateDom puts the static page (index.html) in the language: text
// nodes and the placeholder, title and aria-label attributes. The English
// is kept on the element, so a second call starts from it.
const ATTRS = ['placeholder', 'title', 'aria-label'];
export function translateDom(root = document.body) {
  if (!list) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) texts.push(n);
  for (const n of texts) {
    if (n.parentElement?.closest('script, style, svg, .no-tr')) continue;
    const en = n._en ?? n.nodeValue;
    const core = en.trim();
    if (!core || !list[core]) continue;
    n._en = en;
    n.nodeValue = en.replace(core, list[core]);
  }
  for (const el of root.querySelectorAll(ATTRS.map((a) => `[${a}]`).join(','))) {
    for (const a of ATTRS) {
      if (!el.hasAttribute(a)) continue;
      const key = `trEn${a.replace(/-./g, (m) => m[1].toUpperCase()).replace(/^./, (c) => c.toUpperCase())}`;
      const en = el.dataset[key] ?? el.getAttribute(a);
      if (!list[en]) continue;
      el.dataset[key] = en;
      el.setAttribute(a, list[en]);
    }
  }
}
