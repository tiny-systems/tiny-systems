// Help cards: one short explainer per section of the app. A section's
// card opens by itself the first time you see it; Got it puts it away for
// good on this Mac, and the section's ? brings it back. Settings has Show
// tips again, which forgets which ones you've seen.

import { tr } from './i18n.js';

const DOCS = 'https://tinysystems.dev/docs/';

export const TIPS = {
  projects: {
    title: 'Projects',
    text: 'A project groups helpers around one piece of work. Its brief says what the work is, its code and the conventions, and every helper started in the project reads it before its task, so you stop explaining it again. Pick a project to see only its helpers; Brief, beside it, opens its page to edit the brief or start a helper in it.',
    doc: 'channels/',
  },
  project: {
    title: 'A project',
    text: 'The brief is the first thing a helper started here reads. A helper reads it once, when it starts, so after you change the brief, helpers already here keep the old one until you tell them. Archiving hides the project and deletes nothing.',
    doc: 'channels/#in-the-desktop-app',
  },
  helper: {
    title: 'A helper',
    text: 'A helper is an AI assistant working on one task in its own sealed-off computer. Chat with it here. Changes shows what it changed, Files its code and what you sent it, Assistant its own screen, Shell a command line beside it. Amber means it needs you.',
    doc: 'fleet-screen/#reading-it',
  },
  runs: {
    title: 'A run',
    text: 'A run puts one question or pull request to several assistants at once, and to teammates if you add them. Each looks into it on its own and votes, and the run counts the votes. Use it for a second opinion or a review panel.',
    doc: 'playbooks/#from-the-app',
  },
  map: {
    title: 'Map',
    text: 'Each greenhouse is a zone. A run is a ring of seats taking their vote’s colour; the dots are its other helpers. Click a run for its page, a dot for that helper, a name for the greenhouse’s page. Below the zones: greenhouses on computers you already reach that you haven’t added, often a teammate’s.',
    doc: 'fleet-screen/#map',
  },
  greenhouses: {
    title: 'All greenhouses',
    text: 'A greenhouse is the computer your helpers live on, sealed off from the rest of your machine and network: a small one on this Mac, or another computer at home, in the office or online. Open one for its page: what it holds and how its computer is doing, the assistants signed in, what it may reach on the internet, and its runtime.',
    doc: 'fleet-screen/#a-greenhouses-page-in-the-desktop-app',
  },
};

const KEY = 'tipsSeen';

// seen is the set of cards you've put away; "all" means every one.
function seen() {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'all') return 'all';
    return new Set(JSON.parse(v || '[]'));
  } catch { return new Set(); }
}

const opened = new Set(); // cards reopened with ? this session

export function tipShown(id) {
  if (opened.has(id)) return true;
  const s = seen();
  if (s === 'all' || s.has(id)) return false;
  // One new card at a time where two would open together.
  const after = TIPS[id]?.after;
  return !after || s.has(after);
}

export function tipDismiss(id) {
  opened.delete(id);
  const s = seen();
  if (s === 'all') return;
  s.add(id);
  try { localStorage.setItem(KEY, JSON.stringify([...s])); } catch { /* private window: shows again next time */ }
}

export function tipsReset() {
  opened.clear();
  try { localStorage.removeItem(KEY); } catch { /* nothing kept */ }
}

// tipParts is a section's ? and the slot its card shows in. Got it and ?
// update both in place, so no section has to redraw for them; changed,
// if given, runs after either.
export function tipParts(el, open, id, changed) {
  const t = TIPS[id];
  const slot = el('div', 'tip-slot');
  const b = el('button', 'tip-btn', '?');
  b.type = 'button';
  b.dataset.tip = id;
  b.setAttribute('aria-label', tr('What is {0}?', tr(t.title)));
  b.title = tr('What is {0}?', tr(t.title).toLowerCase());
  const fill = () => {
    const on = tipShown(id);
    b.setAttribute('aria-expanded', String(on));
    slot.replaceChildren(...(on ? [card()] : []));
  };
  const card = () => {
    const c = el('aside', 'tip');
    c.dataset.tip = id;
    c.setAttribute('aria-label', tr('About {0}', tr(t.title)));
    c.append(el('p', '', tr(t.text)));
    const acts = el('div', 'tip-acts');
    const ok = el('button', 'btn small primary', tr('Got it'));
    ok.type = 'button';
    ok.onclick = (e) => { e.stopPropagation(); tipDismiss(id); fill(); changed?.(); };
    const more = el('button', 'btn small ghost', tr('Read more'));
    more.type = 'button';
    more.onclick = (e) => { e.stopPropagation(); open(DOCS + t.doc); };
    acts.append(ok, more);
    c.append(acts);
    return c;
  };
  b.onclick = (e) => {
    e.stopPropagation();
    if (tipShown(id)) tipDismiss(id); else opened.add(id);
    fill();
    changed?.();
  };
  fill();
  return [b, slot];
}
