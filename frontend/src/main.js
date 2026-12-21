import './style.css';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import * as App from '../wailsjs/go/main/App.js';
import { EventsOn, EventsOff, BrowserOpenURL, OnFileDrop } from '../wailsjs/runtime/runtime.js';
import { glyph, mark, plantKind, STATE, helperName, nameHelpers, labelHelpers } from './plant.js';
import { agentMark, AGENT_NAME } from './agents.js';
import { tipParts, tipsReset, tipShown } from './tips.js';
import { icon, sectionHead, withIcon } from './icons.js';
import { tr, pl, setLanguage, pickLanguage, translateDom, language, LANGUAGES } from './i18n.js';

const $ = (s) => document.querySelector(s);

/* Instant tooltips. While the pointer is over an element with a title,
   its title moves aside (so the slow native tooltip never comes) and
   #tip shows it at once; leaving puts the title back. The tip starts
   at its element's left edge (or ends at its right edge, near the
   window's right side), never centred: a tip wider than a bar button,
   centred, sat under the button beside it and read as that one's. */
const tipEl = Object.assign(document.createElement('div'), { id: 'tip', hidden: true });
tipEl.setAttribute('role', 'tooltip');
document.addEventListener('DOMContentLoaded', () => document.body.append(tipEl));
if (document.body) document.body.append(tipEl);
let tipFor = null;
function hideTip() {
  if (tipFor && tipFor.dataset.heldTitle != null) { tipFor.setAttribute('title', tipFor.dataset.heldTitle); delete tipFor.dataset.heldTitle; }
  tipFor = null;
  tipEl.hidden = true;
}
document.addEventListener('mouseover', (e) => {
  const t = e.target.closest?.('[title]');
  if (!t || t === tipFor) return;
  const text = t.getAttribute('title');
  hideTip();
  if (!text) return;
  tipFor = t;
  t.dataset.heldTitle = text;
  t.removeAttribute('title');
  tipEl.textContent = text;
  tipEl.hidden = false;
  const r = t.getBoundingClientRect();
  const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
  let x = r.left + w > innerWidth - 4 ? r.right - w : r.left, y = r.bottom + 6;
  if (y + h > innerHeight - 4) y = r.top - h - 6;
  tipEl.style.left = `${Math.max(4, Math.min(x, innerWidth - w - 4))}px`;
  tipEl.style.top = `${Math.max(4, y)}px`;
});
document.addEventListener('mouseout', (e) => { if (tipFor && !tipFor.contains(e.relatedTarget)) hideTip(); });
for (const ev of ['mousedown', 'keydown', 'scroll', 'blur']) window.addEventListener(ev, hideTip, true);
// A redraw that replaces the hovered element takes its tooltip away.
setInterval(() => { if (tipFor && !tipFor.isConnected) { tipFor = null; tipEl.hidden = true; } }, 250);
// setTitle changes a title that a redraw keeps in place: while its
// tooltip shows, the title is held aside, so the held one changes.
function setTitle(e, text) {
  if (e.dataset.heldTitle != null) { if (e.dataset.heldTitle !== text) { e.dataset.heldTitle = text; tipEl.textContent = text; } } else if (e.getAttribute('title') !== text) e.setAttribute('title', text);
}
// The content version this app knows (see newerEl); a greenhouse item
// that needs more shows plainly, with a way to a newer app.
let contentVersion = 1;
const tooNew = (x) => (x?.needs || 0) > contentVersion;
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const REFRESH_MS = 2500;
// tip is a section's help ? and the slot its card shows in (see tips.js).
const tip = (id, changed) => tipParts(el, BrowserOpenURL, id, changed);

// A click is never silent. Any button's onclick that returns a promise
// disables the button at once (no double sends) and, if the work takes
// longer than a blink, marks it busy with a spinner until it settles. A
// failure nobody caught is said in a toast instead of vanishing.
//
// The busy state belongs to the action, not to the button element: the
// list and pages are rebuilt every few seconds, and a rebuilt button that
// stands for the same action (same row or page, same label) comes back
// busy. Work past a few seconds shows how long it has been running.
const running = new Map(); // action key -> { since, els: Set<button> }
// actKey names what a button does: its own data-act, or the row or page
// it sits in, where in it, and its label. Where-in-it tells apart two
// Remove buttons on one page (and a dialog's own Remove), while a rebuilt
// page puts the same button in the same place.
function actKey(b) {
  if (b.dataset.act) return b.dataset.act;
  const host = b.closest('[data-id], [data-key]');
  const where = host ? host.dataset.id || host.dataset.key : '';
  const path = [];
  for (let e = b; e && e !== host && e !== document.documentElement; e = e.parentElement) {
    let i = 0;
    for (let x = e.previousElementSibling; x; x = x.previousElementSibling) if (x.tagName === e.tagName) i++;
    path.push(`${e.tagName}${i}${e.id ? `#${e.id}` : ''}`);
  }
  const label = b.dataset.label || b.getAttribute('aria-label') || b.textContent.trim();
  return `${where}|${path.reverse().join('/')}|${label}`;
}
function showBusy(b, act) {
  if (b.getAttribute('aria-busy') === 'true') return;
  // Buttons sharing an action (a question's options) are held while one
  // of them runs; only the one clicked spins.
  if (b.dataset.act && act.label !== undefined && b.textContent.trim() !== act.label) {
    b.dataset.wasDisabled = b.disabled ? '1' : '';
    b.disabled = true;
    act.els.add(b);
    return;
  }
  b.dataset.wasDisabled = b.disabled ? '1' : '';
  b.disabled = true;
  b.setAttribute('aria-busy', 'true');
  act.els.add(b);
  // A button rebuilt mid-work shows the time at once, not a tick later.
  // and one rebuilt just before the 3 s mark gets it at the mark.
  const text = elapsedText(act);
  if (text) b.dataset.elapsed = text;
  else setTimeout(() => { if (b.getAttribute('aria-busy') === 'true' && !b.dataset.elapsed) b.dataset.elapsed = elapsedText(act) || '3s'; }, 3000 - (performance.now() - act.since) + 5);
  if (performance.now() - act.since > 120) b.classList.add('busy');
  else setTimeout(() => { if (b.getAttribute('aria-busy') === 'true') b.classList.add('busy'); }, 120 - (performance.now() - act.since));
}
function clearBusy(b) {
  b.classList.remove('busy');
  b.removeAttribute('aria-busy');
  delete b.dataset.elapsed;
  // A handler that re-enabled its own button when done has the last word.
  if (b.disabled) b.disabled = b.dataset.wasDisabled === '1';
  delete b.dataset.wasDisabled;
}
// Running work past 3 s says for how long, on every button showing it.
function elapsedText(act) {
  const s = Math.floor((performance.now() - act.since) / 1000);
  if (s < 3) return '';
  return s < 60 ? tr("{0}s", s) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
setInterval(() => {
  for (const act of running.values()) {
    const text = elapsedText(act);
    if (!text) continue;
    for (const b of act.els) if (b.isConnected) b.dataset.elapsed = text;
  }
}, 1000);
// A rebuilt button for an action still running picks its busy state up.
new MutationObserver((muts) => {
  if (!running.size) return;
  for (const m of muts) for (const n of m.addedNodes) {
    if (n.nodeType !== 1) continue;
    const bs = n.matches('button') ? [n] : n.querySelectorAll('button');
    for (const b of bs) { const act = running.get(actKey(b)); if (act) showBusy(b, act); }
  }
}).observe(document.documentElement, { childList: true, subtree: true });
{
  const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'onclick');
  const sub = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'onsubmit');
  // markBusy shows b's action working until promise r settles.
  const markBusy = (b, r, key = actKey(b)) => {
    const act = running.get(key) || { since: performance.now(), els: new Set(), label: b.textContent.trim() };
    running.set(key, act);
    showBusy(b, act);
    if (b.dataset.act) for (const o of document.querySelectorAll('button[data-act]')) if (o !== b && o.dataset.act === b.dataset.act) showBusy(o, act);
    const settle = () => {
      if (running.get(key) === act) running.delete(key);
      for (const e of act.els) clearBusy(e);
    };
    r.then(settle, settle);
  };
  // A form's submit button works the same way as a clicked one.
  Object.defineProperty(HTMLFormElement.prototype, 'onsubmit', {
    configurable: true,
    get() { return sub.get.call(this); },
    set(fn) {
      if (typeof fn !== 'function') { sub.set.call(this, fn); return; }
      sub.set.call(this, function submitted(e) {
        const b = e.submitter || this.querySelector('button[type=submit], button:not([type])');
        const key = b && actKey(b);
        if (b?.getAttribute('aria-busy') === 'true' || (key && running.has(key))) { e.preventDefault(); return false; }
        const r = fn.call(this, e);
        if (!r || typeof r.then !== 'function') return r;
        r.catch((err) => toast(friendly(err), true));
        if (b) markBusy(b, r, key);
        return undefined;
      });
    },
  });
  Object.defineProperty(HTMLButtonElement.prototype, 'onclick', {
    configurable: true,
    get() { return desc.get.call(this); },
    set(fn) {
      if (typeof fn !== 'function') { desc.set.call(this, fn); return; }
      desc.set.call(this, function clicked(e) {
        const b = this;
        const key = actKey(b);
        if (b.getAttribute('aria-busy') === 'true' || running.has(key)) return;
        const r = fn.call(b, e);
        if (!r || typeof r.then !== 'function') return r;
        r.catch((err) => toast(friendly(err), true));
        markBusy(b, r, key);
        return undefined;
      });
    },
  });
}

const state = {
  names: {},           // your own names for greenhouses, by context/namespace
  view: 'helpers',
  focus: 'list',       // helpers view: the list fills the window, or one item (helper, run, conversation on this Mac) does
  macSel: null,        // a conversation on this Mac open in the pane: { dir, agent, name, recent }
  runSel: null,        // a run open in the pane: { key, lead } (a run is named by its lead)
  fromRun: null,       // { key, lead, name }: helper name was opened from that run's page
  garden: null,        // key of the garden whose page is open, on the Gardens view
  gardenTab: 'overview', // that page's tab: overview | people | assistants (Sign-ins) | internet | advanced
  monitor: {},         // garden key -> { m: fleet.Monitor, at } or { err, at }
  targets: [],
  fleets: {},          // garden key -> Fleet
  plans: {},           // garden key -> { at, list }: plan limits used
  channels: {},        // garden key -> { channels, reason }: its projects (channels to the backend)
  project: null,       // the project chip on show in the list (null: All)
  projectBy: {},       // garden key -> its project chip, kept while the app runs
  projectSel: null,    // { key, name }: the project whose page is open
  readAt: {},          // garden key -> when its helpers were last read (ms)
  workspace: (() => { try { return localStorage.getItem('workspace') || ''; } catch { return ''; } })(), // the greenhouse the list shows
  search: { q: '', res: {}, asking: new Set() }, // conversations holding the search
  keep: { for: '', on: false, at: 0 }, // the selected helper's keep going switch
  queue: { for: '', list: [] }, // the selected helper's messages waiting for its turn to end
  sched: { for: '', list: [], at: 0 }, // the selected helper's recurring messages
  sug: { for: '', text: '', at: 0 }, // what a waiting helper suggests you say next
  findNext: null,      // { for, q }: open the find bar on this when that helper shows
  query: '',
  sel: null,           // {key, name}
  mode: 'chat',        // chat | changes | files | terminal | shell
  convo: [],           // messages of the selected helper
  convoFor: '',
  // The helper's own session log, as the full conversation: what it said
  // and each step it took. none = no log read; tiny's record is shown.
  trx: { for: '', version: 0, entries: [], earlier: false, none: true },
  startup: { for: '', data: null, more: false }, // a starting helper's stages, events and first output
  openSteps: new Set(), // expanded steps, by entry id
  find: { open: false, q: '', i: 0 }, // search in the conversation
  term: null,          // {id, key, name, kind, term, fit, host}
  changes: { for: '', data: null, sel: '', patch: null, error: '', at: 0 },
  files: { for: '', dir: 'repo', list: null, error: '', loading: false },
  collapsed: new Set(), // parents whose helpers are folded, by key/name
  health: {},          // garden key -> {h, at}
  requests: {},        // garden key -> { list, at } or { err, at }: requests either side of which you own
  rqSel: null,         // {key, name}: the request open on the Requests page
  gardens: [],
};

const keyOf = (t) => `${t.context}/${t.namespace}`;
const targetOf = (key) => state.targets.find((t) => keyOf(t) === key);
const title = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// gardenName is how a greenhouse is shown: your own name for it if you
// gave one (kept by the app on this Mac), else its own.
const gardenName = (t) => (t ? state.names?.[keyOf(t)] || title(t.name) : '');

// activity shows work whose button has gone (a menu item, a dialog that
// closed) in the footer line until promise r settles, with how long it has
// run. Quick work never shows. It returns r. (Setup's own item, which
// opens its page and outlives the work, is setupFoot's.)
const work = []; // what the footer line shows under way, oldest first
let workTick = 0;
function activity(label, r) {
  const item = el('span', 'foot-item');
  item.setAttribute('aria-busy', 'true');
  const w = { label, since: performance.now(), el: item, secs: el('span', 'elapsed') };
  item.append(el('span', 'spinner'), el('span', 'foot-label', label), w.secs);
  const show = setTimeout(() => { work.push(w); renderWork(); }, 200);
  const done = () => {
    clearTimeout(show);
    const i = work.indexOf(w);
    if (i >= 0) { work.splice(i, 1); renderWork(); }
  };
  r.then(done, done);
  return r;
}

const elapsedOf = (w) => {
  const s = Math.floor((performance.now() - w.since) / 1000);
  return s < 3 ? '' : s < 60 ? tr("{0}s", s) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// renderWork draws the footer line's work: the oldest piece inline, the
// rest behind "N more". A clock ticks while anything is under way.
function renderWork() {
  const box = $('#foot-work');
  if (!work.length) { box.replaceChildren(); clearInterval(workTick); workTick = 0; return; }
  const parts = [work[0].el];
  if (work.length > 1) {
    const more = el('button', 'foot-more', tr("{0} more", work.length - 1));
    more.type = 'button';
    more.onclick = (e) => {
      e.stopPropagation();
      openMenu(more, work.slice(1).map((w) => [[w.label, w.busy === false ? '' : elapsedOf(w)].filter(Boolean).join(' · '), 'foot-menu-item', w.open]));
    };
    parts.push(more);
  }
  box.replaceChildren(...parts);
  if (!workTick) workTick = setInterval(() => { for (const w of work) w.secs.textContent = w.busy === false ? '' : elapsedOf(w); }, 1000);
}

function toast(text, bad = false) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.toggle('bad', bad);
  t.hidden = false;
  replay(t);
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { t.hidden = true; }, bad ? 6000 : 2400);
}

// Restart an element's CSS entrance animation (toast, nudges).
function replay(node, cls = 'pop') {
  node.classList.remove(cls);
  void node.offsetWidth;
  node.classList.add(cls);
}

// The list and chat are rebuilt on every refresh, so entrance motion goes
// only on what is new since the last render: rows that appeared, rows whose
// state changed, messages that arrived while you watched.
const seen = { rows: null, kinds: new Map(), msgs: null, msgsFor: '' };

// Looping animations (sway, glow, shimmer, spinners) would restart on every
// rebuild and jump. After a render, each looping animation is pinned to the
// page's clock, so a rebuilt spinner carries on where the old one was.
let phaseQueued = false;
function syncPhase() {
  if (phaseQueued) return;
  phaseQueued = true;
  queueMicrotask(() => {
    phaseQueued = false;
    for (const a of document.getAnimations?.() || []) {
      if (a.effect?.getTiming?.().iterations === Infinity && a.startTime !== 0) a.startTime = 0;
    }
  });
}

function friendly(e) {
  const s = String(e).replace(/^Error: /, '');
  if (JOINING.test(s)) return tr('Still connecting to your private network: try again in a moment.');
  if (/connection refused|no such host|i\/o timeout|dial tcp/i.test(s)) return tr('That greenhouse can’t be reached right now.');
  if (/forbidden/i.test(s)) return tr('You don’t have permission to do that in this greenhouse.');
  return s;
}

// run does fn and says how it went. btn, if given, shows it's working
// (disabled, with busy as its label) until then, so a click is never silent.
// Without a button (after a confirm dialog has closed, say), busy names
// the work in the footer line while it runs.
async function run(done, fn, btn, busy) {
  const label = btn?.textContent;
  if (btn) { btn.disabled = true; if (busy) btn.textContent = busy; }
  let ended;
  if (!btn && busy) activity(busy, new Promise((ok) => { ended = ok; }));
  try { await fn(); if (done) toast(done); refresh(); } catch (e) { toast(friendly(e), true); } finally {
    ended?.();
    if (btn) { btn.disabled = false; btn.textContent = label; }
  }
}

// switchMode shows another tab of the open helper's pane.
function switchMode(m) {
  if (state.mode === m) return;
  if (state.term) closeTerminal();
  state.changes.for = '';
  state.files.for = '';
  state.mode = m;
  $('#pane-body').dataset.for = '';
  renderPane();
}

// waited says how long since iso, to the second: 45s, 2m 05s, 1h 10m.
function waited(iso) {
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (!isFinite(s)) return '';
  if (s < 60) return tr("{0}s", s);
  if (s < 3600) return tr("{0}m {1}s", Math.floor(s / 60), String(s % 60).padStart(2, '0'));
  return tr("{0}h {1}m", Math.floor(s / 3600), Math.floor((s % 3600) / 60));
}

// waitNote says under a message you sent why it hasn't reached the
// assistant yet, as the helper itself reports it (row.wait). Without a
// report (a runtime too old to say, or the first seconds) it says only
// how long it has waited: never a guess dressed as a reason.
function waitNote(r, m) {
  if (r.paused) return null; // the resting line above says it
  const who = AGENT_NAME[r.agent] || tr('Claude Code');
  const note = (cls, text) => el('div', `queued-note ${cls}`, text);
  if (r.asleep || r.waking) return note('', tr('Waking the helper to deliver this…'));
  const w = r.wait;
  const late = w && w.since ? tr(" · {0}", waited(w.since)) : '';
  switch (w && w.reason) {
    case 'starting': return note('', tr("Not delivered yet{0} · {1} is still starting", late, who));
    case 'busy': return note('', tr('Queued · goes in after the current step'));
    case 'approval': return note('warn', tr("Not delivered yet{0} · {1}’s approval prompt is open. Answer it first.", late, who));
    case 'input': {
      const n = note('warn', tr("Stuck{0} · {1}’s input box has text tiny couldn’t clear. Clear it in the Assistant tab and this goes in. ", late, who));
      if (r.attachable) {
        const b = el('button', 'linkish', tr('Open the Assistant tab'));
        b.onclick = () => switchMode('terminal');
        n.append(b);
      }
      return n;
    }
  }
  const age = m.at ? (Date.now() - new Date(m.at).getTime()) / 1000 : 0;
  return note('', age < 20 ? tr('Sending…') : tr("Not delivered yet · {0}", waited(m.at)));
}

// ageWord puts the greenhouse's short age (20s, 12m, 3h, 1d) in the
// person's language.
function ageWord(a) {
  const m = /^(\d+)([smhd])$/.exec(a || '');
  return m ? tr(`{0}${m[2]}`, m[1]) : (a || '');
}

function ago(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (!isFinite(s)) return '';
  if (s < 60) return tr('now');
  if (s < 3600) return tr("{0}m", Math.floor(s / 60));
  if (s < 86400) return tr("{0}h", Math.floor(s / 3600));
  return tr("{0}d", Math.floor(s / 86400));
}
function clock(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/* Data */

function allRows() {
  const out = [];
  for (const t of state.targets) {
    const f = state.fleets[keyOf(t)];
    for (const r of (f && f.rows) || []) out.push({ ...r, key: keyOf(t), kind: plantKind(r) });
  }
  return out;
}

function selectedRow() {
  if (!state.sel) return null;
  const f = state.fleets[state.sel.key];
  const r = (f?.rows || []).find((x) => x.name === state.sel.name);
  return r ? { ...r, key: state.sel.key, kind: plantKind(r) } : null;
}

// Each garden is asked on its own and shown as soon as it answers, so a
// slow or unreachable garden (up to 15s to give up) never holds back the
// others; a garden still being asked isn't asked again on top.
const inflight = new Set();

// A greenhouse that hasn't answered since launch is still connecting,
// not asleep, for this long: macOS holds a new app build off the local
// network for a few seconds while it checks it, and a greenhouse on the
// network failed its first asks after every update.
const CONNECT_GRACE_MS = 20000;
const JOINING = /still connecting to your private network/;
const launchedAt = Date.now();
const answered = new Set();

function refresh() {
  return Promise.all(state.targets.map((t) => askFleet(t)));
}

// askFleet reads greenhouse t; asked again while a read is under way, it
// answers with that read (so a caller can wait for what it brings).
const asking = new Map();
function askFleet(t) {
  const key = keyOf(t);
  if (inflight.has(key)) return asking.get(key);
  const p = readFleet(t, key);
  asking.set(key, p);
  return p;
}
async function readFleet(t, key) {
  inflight.add(key);
  if (!state.fleets[key] || state.fleets[key].error) renderList(); // show it's being asked
  let f;
  try {
    f = await App.Fleet(t);
  } catch (e) {
    f = { error: String(e?.message || e), rows: [] };
  } finally {
    inflight.delete(key);
  }
  // Still connecting (just launched, or this Mac's own Tailscale is
  // starting or reconnecting): no answer yet, so it shows as connecting,
  // keeping what it showed before, and asks again in a second.
  const joining = f.error && JOINING.test(f.error);
  if (f.error && (joining || (!answered.has(key) && Date.now() - launchedAt < CONNECT_GRACE_MS))) {
    if (state.fleets[key]?.error || !joining) delete state.fleets[key];
    renderList();
    setTimeout(() => askFleet(t), 1000);
    return;
  }
  // Answering or not changed: whether its computer is on may have too
  // (stopped or started outside the switcher), so read that again.
  const flipped = !!state.fleets[key]?.error !== !!f.error;
  state.fleets[key] = f;
  if (flipped) readGardens();
  if (!f.error) {
    answered.add(key);
    state.readAt[key] = Date.now();
    rememberCount(key, (f.rows || []).length);
    loadPlans(t);
    loadChannels(t);
    loadRequests(t);
  }
  await shown(key);
}

// loadChannels reads a greenhouse's projects alongside its helpers.
function loadChannels(t) {
  const key = keyOf(t);
  return App.Channels(t).then((res) => {
    state.channels[key] = res || { channels: [] };
    renderList();
  }).catch((e) => { state.channels[key] = { channels: [], reason: friendly(e) }; renderList(); });
}

// workspaceTarget is the greenhouse the list shows: the one picked last,
// else the first.
function workspaceTarget() {
  return state.targets.find((t) => keyOf(t) === state.workspace) || state.targets[0] || null;
}

// needsRuntimeUpdate says a greenhouse's runtime predates something this
// app uses (projects, requests) or is behind its release. It shows as a
// small mark on the Advanced tab in the greenhouse bar; the update itself
// is there, under Greenhouse runtime.
function needsRuntimeUpdate(key) {
  const h = state.health[key]?.h;
  return /update the runtime/i.test(state.channels[key]?.reason || '') || !!state.requests[key]?.old ||
    !!(h && (h.runtimeOutdated || (h.runtimeMissing || []).length));
}

// The top bar: which greenhouse the window shows (the switcher), and what
// is about the whole app. renderTop redraws what changes in it and in the
// greenhouse bar under it, in place, so a button under the pointer or with
// focus stays the same element.
let targetsKnown = false; // Targets has answered at least once
let appVersion = '';
const CHEVRON = '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="m7 10 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// ghState is how a greenhouse stands, as the switcher says it: its dot,
// a word, and whether Wake or Try again can help.
function ghState(t) {
  const key = keyOf(t);
  const f = state.fleets[key];
  const g = state.gardens.find((x) => keyOf(x.target) === key);
  const where = tr(g?.where || '');
  // A read that answered is the truth: the VM state is only read now and
  // then (readGardens), and may be older.
  if (f && !f.error) return { dot: '', word: 'awake', where, f };
  if (g && vmStopped(g)) return { dot: 'asleep', word: 'asleep', where, wake: true, f };
  if (f?.error) return { dot: 'bad', word: tr('can’t be reached'), where, retry: true, f };
  return { dot: 'wait', word: tr('connecting…'), where, f };
}


// unreadPageNotes are the notes on a greenhouse's Overview not read yet
// (from what its page last read): counted on its Overview tab.
function unreadPageNotes(t) {
  const key = keyOf(t);
  const g = state.gardens.find((x) => keyOf(x.target) === key);
  const c = state.health[key];
  const f = state.fleets[key];
  if (!g || !c || f?.error) return [];
  // The notes are built from what was read; built again only when that
  // changes (every list redraw asks).
  const sig = `${c.at}|${state.monitor[key]?.at || 0}|${needsRuntimeUpdate(key)}`;
  const cache = unreadPageNotes.cache[key];
  const notes = cache?.sig === sig && cache.f === f && cache.g === g ? cache.notes : gardenNotes(g, f, c.h, c.gs);
  unreadPageNotes.cache[key] = { sig, f, g, notes };
  return unreadNotes(t, notes);
}
unreadPageNotes.cache = {};

function renderTop() {
  const sw = $('#gh-switch');
  if (!sw) return;
  const t = workspaceTarget();
  sw.removeAttribute('aria-busy');
  if (!t) {
    sw.replaceChildren(el('span', 'gh-sw-name', targetsKnown ? tr('Add greenhouse') : tr('Reading greenhouses…')));
    if (!targetsKnown) sw.setAttribute('aria-busy', 'true');
    setTitle(sw, targetsKnown ? tr('Add a greenhouse: where your helpers live') : '');
    sw.setAttribute('aria-haspopup', targetsKnown ? 'dialog' : 'menu');
  } else {
    const st = ghState(t);
    const others = state.targets.some((x) => keyOf(x) !== keyOf(t) && needCount(keyOf(x)) > 0);
    const parts = [el('span', 'gh-dot' + (st.dot ? ` ${st.dot}` : '')), el('span', 'gh-sw-name', gardenName(t))];
    if (st.where) parts.push(el('span', 'gh-sw-where', st.where));
    if (others) parts.push(el('span', 'gh-others'));
    const chev = el('span', 'gh-chev');
    chev.innerHTML = CHEVRON;
    parts.push(chev);
    sw.replaceChildren(...parts);
    sw.setAttribute('aria-haspopup', 'menu');
    setTitle(sw, tr("{0}{1}, {2}{3}. Switch greenhouse", gardenName(t), st.where ? tr(", {0}", st.where) : '', st.word, others ? '. Another greenhouse needs you' : ''));
  }
  sw.setAttribute('aria-label', sw.dataset.heldTitle || sw.title || tr('Greenhouses'));
  renderGhBar();
  renderBadge();
  renderFoot();
}

// The greenhouse bar, under the top bar: the greenhouse picked in the
// switcher. It shows while that greenhouse's helpers, its requests or its
// page are on show, and not on the pages about every greenhouse (Map,
// Settings, All greenhouses, Add greenhouse, a project's page).
function ghBarShows() {
  if (!workspaceTarget()) return false;
  return state.view === 'helpers' || state.view === 'requests' || (state.view === 'gardens' && !!state.garden);
}

// ghTabWhy says why a tab of greenhouse t's page can't open now (it isn't
// answering), or '' when it can.
function ghTabWhy(t, id) {
  if (id === 'overview') return '';
  const key = keyOf(t);
  const g = state.gardens.find((x) => keyOf(x.target) === key);
  const f = state.fleets[key];
  if (g && vmStopped(g)) return tr("{0} is asleep: wake it from Overview to open this", gardenName(t));
  if (f?.error) return g?.local ? tr("{0} is asleep: wake it from Overview to open this", gardenName(t)) : tr("{0} can’t be reached, so this can’t be read: try again from Overview", gardenName(t));
  return '';
}

// renderGhBar redraws the greenhouse bar in place: which button or tab
// is on show, the state pill, the marks on the tabs, how fresh what is
// showing is. Its buttons are never replaced, so a press or focus on one
// survives every redraw.
function renderGhBar() {
  const bar = $('#gh-bar');
  const tabs = $('#gh-tabs');
  if (!bar || !tabs) return;
  bar.hidden = !ghBarShows();
  const t = workspaceTarget();
  if (!t) return;
  const key = keyOf(t);
  const name = gardenName(t);
  bar.setAttribute('aria-label', tr("Greenhouse: {0}", name));
  const g = state.gardens.find((x) => keyOf(x.target) === key);
  const f = state.fleets[key];
  const asleep = !!f?.error || !!(g && vmStopped(g));
  const waking = [...running.keys()].some((k) => k.startsWith(`${key}|`) && k.endsWith('|Wake'));
  // Asleep, unreachable or waking: said beside the tabs, on every page
  // the bar shows on. Awake is the usual state, and the switcher's dot.
  const pill = $('#gh-bar-pill');
  const word = waking ? tr('Waking…') : asleep ? (g?.local ? tr('Asleep') : tr('Unreachable')) : '';
  if (pill.textContent !== word) pill.textContent = word;
  pill.hidden = !word;
  if (waking) pill.setAttribute('aria-busy', 'true'); else pill.removeAttribute('aria-busy');
  // The page's tabs: the one on show marked; marks for what is new on
  // each (notes not read on Overview, sites turned away on Internet, no
  // sign-in on Sign-ins, a runtime update on Advanced).
  const onPage = state.view === 'gardens' && state.garden === key;
  const gs = state.health[key]?.gs;
  for (const b of tabs.children) {
    const id = b.dataset.tab;
    const label = b.dataset.label;
    const here = onPage && state.gardenTab === id;
    b.setAttribute('aria-selected', String(here));
    // A tab that can't open stays focusable, so its reason is heard and
    // shown; a click on it says why (the click handler).
    const why = ghTabWhy(t, id);
    if (why) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
    let mark = null;
    let says = '';
    if (!here && !why) {
      if (id === 'overview') {
        const unread = unreadPageNotes(t);
        if (unread.length) {
          mark = el('span', 'gp-badge' + (unread.some((n) => n.classList.contains('bad')) ? ' bad' : ''), String(unread.length));
          says = tr("{0} to look at", unread.length);
        }
      } else if (id === 'internet') {
        const n = unseenRefusals(t, gs).length;
        if (n) { mark = el('span', 'gp-badge', String(n)); says = tr("{0} {1} turned away", n, pl(n, 'site', 'sites')); }
      }
    }
    if (!why && id === 'assistants' && gs?.model?.mode === 'none') { mark = el('span', 'gp-dot'); says = tr('no sign-in yet'); }
    if (!why && id === 'advanced' && needsRuntimeUpdate(key)) { mark = el('span', 'gp-dot'); says = tr('its runtime needs an update'); }
    const sig = mark ? `${mark.className}|${mark.textContent}` : '';
    if (b.dataset.sig !== sig) {
      b.dataset.sig = sig;
      b.replaceChildren(b.ico, label, ...(mark ? [mark] : []));
    }
    const full = says ? tr("{0}, {1}", label, says) : label;
    if (says) b.setAttribute('aria-label', full); else b.removeAttribute('aria-label');
    setTitle(b, why || (says ? tr("{0}’s {1}: {2}", name, label, says) : tr("{0}’s {1}", name, label)));
  }
  // How fresh what is showing is, and one Read again for it.
  const read = $('#gh-read');
  const again = $('#gh-reread');
  let at = 0;
  let what = '';
  if (onPage) {
    const p = renderGhBar.page;
    at = p?.key === key && p.tab === state.gardenTab ? p.at : 0;
    what = asleep ? '' : tr("Read {0} again", name);
  } else if (state.view === 'requests') {
    // Every greenhouse's requests are listed and read again: as fresh as
    // the oldest of them.
    const ats = state.targets.map((x) => state.requests[keyOf(x)]?.at || 0);
    at = ats.length && ats.every(Boolean) ? Math.min(...ats) : 0;
    what = tr('Read every greenhouse’s requests again');
  } else {
    at = f && !f.error ? state.readAt[key] || 0 : 0;
    what = tr("Read {0}’s helpers and projects again", name);
  }
  if (at && what) { read.dataset.at = String(at); read.textContent = readAgo(at); } else { delete read.dataset.at; read.textContent = ''; }
  again.hidden = !what;
  if (what) setTitle(again, what);
}

// renderFoot draws the footer line's counts for the greenhouse on show,
// and a button for each other greenhouse with helpers that need you.
// It is drawn only when what it says changes, so a press on one of its
// buttons is never lost to a redraw.
function renderFoot() {
  const t = workspaceTarget();
  const f = t && state.fleets[keyOf(t)];
  const rows = (f?.rows || []).map((r) => ({ ...r, kind: plantKind(r) }));
  const need = t ? needCount(keyOf(t)) : 0;
  const counts = !f ? '' : f.error ? tr("{0} can’t be reached", gardenName(t))
    : tr("{0} here · {1} {2} you · {3} working", rows.length, need, pl(need, 'needs', 'need'), rows.filter((r) => r.kind === 'grow').length);
  const others = state.targets.filter((x) => keyOf(x) !== keyOf(t || {}) && needCount(keyOf(x)) > 0)
    .map((x) => { const n = needCount(keyOf(x)); return [x, tr("{0}: {1} {2} you", gardenName(x), n, pl(n, 'needs', 'need'))]; });
  const sig = counts + '|' + others.map(([x, label]) => `${keyOf(x)}=${label}`).join('|');
  if (renderFoot.sig === sig) return;
  renderFoot.sig = sig;
  $('#foot-counts').textContent = counts;
  $('#foot-others').replaceChildren(...others.map(([x, label]) => {
    const b = el('button', 'foot-other', label);
    b.type = 'button';
    b.title = tr("Switch to {0}", gardenName(x));
    b.onclick = () => goToList(x);
    return b;
  }));
}

// goToList shows greenhouse t's helper list, from wherever you are.
function goToList(t) {
  state.from = null;
  state.garden = null;
  pickWorkspace(t);
  if (state.view !== 'helpers') setView('helpers');
  showList();
  renderTop();
}

$('#gh-switch').onclick = (e) => {
  // It keeps its click to itself, so a Help or New menu open beside it
  // is closed here.
  e.stopPropagation();
  $('#menu').hidden = true;
  if (!state.targets.length) { if (targetsKnown) return addGreenhouse(); return; }
  if (!$('#gh-menu').hidden) { closeSwitcher(); return; }
  switcherMenu(e.currentTarget);
};
$('#gv-back').onclick = () => goBack();

// addGreenhouse opens the Add greenhouse page; its Back returns to where
// it was opened from. A setup under way shows there, not an empty form.
function addGreenhouse() {
  closeSwitcher();
  if (state.view === 'add') return;
  markFrom();
  state.garden = null;
  setView('add');
}

// allGreenhouses opens the page that lists every greenhouse; its Back
// returns to where it was opened from.
function allGreenhouses() {
  closeSwitcher();
  if (state.view !== 'gardens' || state.garden) markFrom();
  state.garden = null;
  setView('gardens');
}

// markFrom records where you are (state.from) before a page opens over
// it, so the page's Back returns there. The place before that is kept
// inside it, so Back from a greenhouse opened from All greenhouses
// returns to the list, and Back from the list to where that opened.
function markFrom() {
  state.from = {
    view: state.view, garden: state.garden, tab: state.gardenTab, focus: state.focus, workspace: state.workspace,
    sel: state.sel && { ...state.sel }, projectSel: state.projectSel, macSel: state.macSel, runSel: state.runSel, fromRun: state.fromRun, mode: state.mode, from: state.from,
  };
}

// goBack returns from a page to where it was opened from: a helper (the
// same one, open), the list, another page. A place that's gone since (its
// helper removed, its greenhouse forgotten) gives the helpers list.
function goBack() {
  const f = state.from;
  state.from = f?.from || null;
  state.garden = null;
  if (f?.view === 'gardens') {
    if (!f.garden || targetOf(f.garden)) {
      if (f.garden && f.garden !== keyOf(workspaceTarget() || {})) pickWorkspace(targetOf(f.garden));
      state.garden = f.garden;
      state.gardenTab = GARDEN_TABS.some(([id]) => id === f.tab) ? f.tab : 'overview';
      return setView('gardens');
    }
  } else if (f?.view === 'project') {
    state.projectSel = f.projectSel;
    return setView('project');
  } else if (f && f.view !== 'helpers') {
    return setView(f.view);
  } else if (f?.focus === 'item' && itemThere(f)) {
    // Its greenhouse is the one on show again, as it was.
    if (f.workspace !== state.workspace && targetOf(f.workspace)) pickWorkspace(targetOf(f.workspace));
    if (f.runSel) {
      setView('helpers');
      return showRun(f.runSel.key, f.runSel.lead);
    }
    const same = state.sel?.key === f.sel?.key && state.sel?.name === f.sel?.name;
    if (f.macSel || same) {
      state.sel = f.sel;
      state.macSel = f.macSel;
      state.fromRun = f.fromRun;
      showItem();
      return setView('helpers');
    }
    setView('helpers');
    state.fromRun = f.fromRun;
    return select(f.sel.key, f.sel.name, f.mode);
  }
  state.from = null;
  setView('helpers');
  showList();
}

// itemThere says the item a place had open is still there, as far as the
// app knows: a helper still in its greenhouse (one whose greenhouse
// isn't answering is taken to be), a conversation on this Mac, a run in
// a greenhouse still added (its page says if it has gone).
function itemThere(f) {
  if (f.macSel) return true;
  if (f.runSel) return !!targetOf(f.runSel.key);
  return !!f.sel && helperThere(f.sel);
}

// helperThere says helper sel is still in its greenhouse, as far as the
// app knows: one whose greenhouse isn't answering is taken to be.
function helperThere(sel) {
  if (!targetOf(sel.key)) return false;
  const f = state.fleets[sel.key];
  return !f || !!f.error || (f.rows || []).some((r) => r.name === sel.name);
}

function closeSwitcher(focus = false) {
  const m = $('#gh-menu');
  if (m.hidden) return;
  m.hidden = true;
  $('#gh-switch').setAttribute('aria-expanded', 'false');
  if (focus) $('#gh-switch').focus();
}

// switcherMenu drops the greenhouses down from the switcher: one row
// each, with Wake or Try again inline where one helps, then Add
// greenhouse and All greenhouses.
function switcherMenu(anchor) {
  const m = $('#gh-menu');
  const draw = () => {
    const ws = keyOf(workspaceTarget() || {});
    const rows = state.targets.map((t) => {
      const key = keyOf(t);
      const st = ghState(t);
      const row = el('div', 'gh-row');
      row.dataset.key = key;
      row.setAttribute('role', 'menuitem');
      row.tabIndex = -1;
      const check = el('span', 'gh-check');
      if (key === ws) { check.innerHTML = CHECK; row.setAttribute('aria-current', 'true'); }
      const text = el('span', 'gh-text');
      const n = (st.f?.rows || []).length;
      const sub = [st.where, st.word, st.f && !st.f.error ? `${n} ${pl(n, 'helper', 'helpers')}` : ''].filter(Boolean).join(' · ');
      text.append(el('span', 'gh-name', gardenName(t)), el('span', 'gh-sub', sub));
      row.append(check, el('span', 'gh-dot' + (st.dot ? ` ${st.dot}` : '')), text);
      const need = needCount(key);
      if (need) row.append(el('span', 'gh-need', tr("{0} {1} you", need, pl(need, 'needs', 'need'))));
      // Wake and Try again keep the menu open until they're done, then
      // it says how the greenhouse stands now.
      if (st.wake) {
        const b = el('button', 'btn small green', tr('Wake'));
        b.type = 'button';
        // The row says how it stands once the greenhouse has been read
        // again (not "can't be reached" from the read before it woke),
        // and focus goes back to it.
        b.onclick = (e) => {
          e.stopPropagation();
          return run(tr("{0} is awake", gardenName(t)), () => App.StartVM(t.context))
            .then(() => askFleet(t)).then(readGardens).then(() => { redraw(); refocus(key); });
        };
        row.append(b);
      } else if (st.retry) {
        const b = el('button', 'btn small', tr('Try again'));
        b.type = 'button';
        b.onclick = (e) => { e.stopPropagation(); return tryAgain(t).then(() => { redraw(); refocus(key); }); };
        row.append(b);
      }
      row.onclick = (e) => { if (!e.target.closest('button')) choose(t); };
      return row;
    });
    const foot = (label, fn) => {
      const b = el('button', 'gh-row foot', label);
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      b.tabIndex = -1;
      b.onclick = fn;
      return b;
    };
    m.replaceChildren(...rows, el('div', 'gh-sep'),
      foot(tr('Add greenhouse'), addGreenhouse),
      foot(tr('All greenhouses'), allGreenhouses));
  };
  const redraw = () => { if (!m.hidden) draw(); };
  const refocus = (key) => { if (!m.hidden) [...m.querySelectorAll('[role=menuitem][data-key]')].find((x) => x.dataset.key === key)?.focus(); };
  const choose = (t) => {
    closeSwitcher();
    const onPage = state.view === 'gardens' && state.garden;
    pickWorkspace(t);
    // On its page, the same tab of the one chosen; on its helpers or
    // requests, those; from a page about every greenhouse (or a project,
    // which belongs to the old one), the chosen one's helpers.
    if (onPage) openGarden(t, state.gardenTab);
    else if (state.view === 'helpers') showList();
    else if (state.view !== 'requests') goToList(t);
    renderTop();
  };
  draw();
  m.hidden = false;
  anchor.setAttribute('aria-expanded', 'true');
  const r = anchor.getBoundingClientRect();
  m.style.top = `${r.bottom + 4}px`;
  m.style.left = `${Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8))}px`;
  (m.querySelector('[role=menuitem][aria-current=true]') || m.querySelector('[role=menuitem]'))?.focus();
}

// The switcher's menu closes on Esc, a click outside it, or a choice;
// the arrow keys move between its rows, Enter chooses.
$('#gh-menu').addEventListener('keydown', (e) => {
  const items = [...$('#gh-menu').querySelectorAll('[role=menuitem]')];
  const i = items.indexOf(document.activeElement);
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSwitcher(true); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    // Nothing focused yet: down goes to the first, up to the last.
    const next = e.key === 'ArrowDown' ? (i + 1) % items.length : i < 0 ? items.length - 1 : (i - 1 + items.length) % items.length;
    items[next]?.focus();
  } else if ((e.key === 'Enter' || e.key === ' ') && document.activeElement?.matches('div[role=menuitem]')) {
    e.preventDefault();
    document.activeElement.click();
  }
});
// Pressing anywhere else closes it, even on a button that keeps its
// click to itself.
document.addEventListener('pointerdown', (e) => {
  if ($('#gh-menu').hidden || e.target.closest?.('#gh-menu, #gh-switch')) return;
  closeSwitcher();
}, true);

// tryAgain asks a greenhouse that isn't answering again, at once, and
// says how it went.
function tryAgain(t) {
  return run(null, async () => {
    try { await App.Retry(t); toast(tr("{0} answers", gardenName(t))); } catch (err) { toast(tr("Still can’t reach {0}: {1}", gardenName(t), friendly(err)), true); }
    await askFleet(t);
  });
}

// readGardens reads where each greenhouse lives and whether its computer
// is on, for the switcher; the greenhouses page reads it too.
function readGardens() {
  return App.Gardens().then((gs) => { state.gardens = gs || []; renderTop(); })
    .catch((e) => console.warn('reading greenhouses:', e));
}

function pickWorkspace(t) {
  if (!t) return;
  const key = keyOf(t);
  // Each greenhouse keeps its own project chip while the app runs.
  const was = keyOf(workspaceTarget() || {});
  if (key !== was) {
    state.projectBy[was] = state.project;
    state.project = state.projectBy[key] || null;
  }
  state.workspace = key;
  try { localStorage.setItem('workspace', state.workspace); } catch { /* private window */ }
  renderList();
}

// Plan limits are read from the helpers themselves, so once a minute is
// plenty; a garden being asked isn't asked again on top.
function loadPlans(t) {
  const key = keyOf(t);
  const was = state.plans[key];
  if (was && Date.now() - was.at < 60000) return;
  state.plans[key] = { at: Date.now(), list: was?.list || [] };
  App.Plans(t).then((list) => {
    state.plans[key] = { at: Date.now(), list: list || [] };
    renderList();
  }).catch(() => {});
}

const WEEK = 7 * 24 * 60;
function windowName(m) {
  if (m === 300) return tr('the 5-hour limit');
  if (m === WEEK) return tr('the week');
  return m >= 1440 ? tr("{0} days", Math.round(m / 1440)) : tr("{0} hours", Math.round(m / 60));
}
function whenReset(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const day = d.toDateString() === new Date().toDateString() ? '' : d.toLocaleDateString([], { weekday: 'short' }) + ' ';
  return tr("resets {0}{1}", day, clock(iso));
}

// planRing is one plan's limits beside a garden's name: the outer arc is
// the shortest window (5 hours), the inner one the longest (the week). A
// window whose reset has passed counts as unused again.
//
// A reading only says what the plan stood at when a helper last heard.
// Use since then (more helpers, Claude on this Mac, the same account
// anywhere) only adds to it until a reset, so an old reading is a floor:
// the ring dims and the number says "at least".
const planStale = 30 * 60 * 1000;
function planRing(p) {
  const now = Date.now();
  const stale = now - Date.parse(p.at) > planStale;
  const wins = [...(p.windows || [])].sort((a, b) => a.minutes - b.minutes)
    .map((w) => {
      const reset = w.resetsAt && Date.parse(w.resetsAt) < now;
      return { ...w, reset, used: reset ? 0 : Math.max(0, Math.min(100, w.used)) };
    });
  const top = Math.max(...wins.map((w) => w.used));
  // An old reading whose limits have all reset since knows nothing: no
  // ring rather than "≥0%".
  if (stale && !(top > 0)) return null;
  const b = el('span', 'plan' + (top >= 90 ? ' crit' : top >= 75 ? ' warn' : '') + (stale ? ' stale' : ''));
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('aria-hidden', 'true');
  const arc = (r, used, cls) => {
    const len = 2 * Math.PI * r;
    for (const [part, dash] of [['track', len], [cls, (used / 100) * len]]) {
      if (!dash) continue;
      const c = document.createElementNS(ns, 'circle');
      c.setAttribute('cx', '10'); c.setAttribute('cy', '10'); c.setAttribute('r', String(r));
      c.setAttribute('class', part);
      c.setAttribute('stroke-dasharray', `${dash} ${len}`);
      svg.append(c);
    }
  };
  if (wins[0]) arc(8, wins[0].used, 'short');
  if (wins.length > 1) arc(4.5, wins[wins.length - 1].used, 'long');
  // The number says it's a meter, not a label on the garden: the fuller of
  // the two limits, which is the one that stops work first.
  b.append(agentMark(p.agent, 11), svg, el('span', 'plan-pct', `${stale ? '≥' : ''}${Math.round(top)}%`));
  // The limits belong to the account, not the assistant: Codex runs on a
  // ChatGPT plan.
  const name = { claude: 'Claude', codex: 'ChatGPT' }[p.agent] || p.agent;
  const when = ago(p.at);
  if (stale) {
    const parts = wins.map((w) => w.reset ? tr("{0} has reset since", windowName(w.minutes))
      : tr("at least {0}% of {1} used{2}", Math.round(w.used), windowName(w.minutes), w.used ? tr(", {0}", whenReset(w.resetsAt)) : ''));
    b.title = tr("{0} plan: {1}.\nLast heard {2} ago, from {3}. Use since then elsewhere on the account isn’t counted, so it’s likely higher.", name, parts.join('; '), when, helperName(p.from));
  } else {
    const parts = wins.map((w) => tr("{0}% of {1} used{2}", Math.round(w.used), windowName(w.minutes), w.resetsAt && w.used ? tr(", {0}", whenReset(w.resetsAt)) : ''));
    b.title = tr("{0} plan: {1}.\nAs {2} last heard, {3}.", name, parts.join('; '), helperName(p.from), when === 'now' ? tr('just now') : tr("{0} ago", when));
  }
  b.setAttribute('aria-label', b.title);
  return b;
}

async function shown(key) {
  const looking = state.view === 'helpers' && state.focus === 'item' && state.sel?.key === key && document.hasFocus();
  if (looking) markSeen(key, state.sel.name);
  nameHelpers(allRows().map((r) => r.name));
  labelHelpers(allRows());
  renderList();
  renderBadge();
  renderFoot();
  notify();
  if (state.view === 'helpers') {
    if (!state.sel || state.sel.key === key) {
      await loadConvo();
      if (state.sel?.key === key) await loadMonitor(key);
      renderPane();
      // Changes keeps itself current while it's open, like chat does.
      const r = selectedRow();
      if (r && state.mode === 'changes' && state.changes.for === `${r.key}/${r.name}` && !state.changes.loading && Date.now() - state.changes.at > 8000) loadChanges(r, true, true);
    }
  } else if (state.view === 'map') {
    renderMap();
  } else if (state.view === 'requests') {
    renderRequests();
  } else if (state.garden === key && !!state.fleets[key]?.error !== ($('#gp').dataset.asleep === '1')) {
    // The greenhouse on the page stopped or started answering: its page
    // changes shape (banner, no tabs), whichever tab was open.
    renderGardens();
  } else if (!state.garden || state.gardenTab === 'overview') {
    // A settings tab redraws on its own changes: a refresh would wipe
    // whatever is half-typed there.
    renderGardens();
  }
}

/* Helper list */

// rememberCount keeps how many helpers a greenhouse had, for the
// placeholders shown while it's next asked.
function rememberCount(key, n) {
  try { localStorage.setItem(`rowsSeen:${key}`, String(n)); } catch { /* private window */ }
}

function skeletonRows(key, t) {
  let n = 1;
  try { const v = localStorage.getItem(`rowsSeen:${key}`); if (v !== null) n = Number(v) || 0; } catch { /* none */ }
  n = Math.min(n, 4);
  const out = [];
  for (let i = 0; i < n; i++) {
    const r = el('div', 'row skel');
    r.setAttribute('aria-hidden', 'true');
    for (const c of ROW_CELLS) { const d = el('div', c); d.append(el('span', 'sk-bar')); r.append(d); }
    out.push(r);
  }
  const label = el('div', 'skel-label');
  label.setAttribute('role', 'status');
  label.setAttribute('aria-busy', 'true');
  label.append(el('span', 'spin'), tr("Loading {0}’s helpers…", gardenName(t)));
  return n ? [label, ...out] : [label];
}

// The table's columns, in order; a search adds the greenhouse after the name.
const ROW_CELLS = ['c-name', 'c-state', 'c-project', 'c-agent', 'c-latest', 'c-when'];
const ROW_HEADS = [tr('Name'), tr('State'), tr('Project'), tr('Assistant'), tr('Latest'), tr('When')];

// tableHead is the table's 28 px header row.
function tableHead(gh) {
  const h = el('div', 'thead');
  h.setAttribute('role', 'row');
  ROW_HEADS.forEach((name, i) => {
    const c = el('div', ROW_CELLS[i], name);
    c.setAttribute('role', 'columnheader');
    h.append(c);
    if (gh && i === 0) { const g = el('div', 'c-gh', tr('Greenhouse')); g.setAttribute('role', 'columnheader'); h.append(g); }
  });
  return h;
}

function renderList() {
  syncPhase();
  renderTop();
  const rows = allRows();
  const q = state.query.toLowerCase();
  const show = rows.filter((r) => (!q || `${helperName(r.name)} ${r.title} ${r.task} ${r.activity}`.toLowerCase().includes(q)));
  const box = $('#rows');
  // Without a search the list is one greenhouse, the workspace, filtered
  // by its project chip; a search looks through every greenhouse, in one
  // table with a Greenhouse column.
  const ws = workspaceTarget();
  if (ws) dropGoneProject(keyOf(ws));
  renderFilters();
  let told = false; // the filter row says why the list is empty
  const skel = [], listed = [], kids = {}, project = new Map(), outside = [];
  for (const t of state.targets) {
    const key = keyOf(t);
    if (!q && ws && key !== keyOf(ws)) continue;
    const f = state.fleets[key];
    let mine = show.filter((r) => r.key === key);
    if (!mine.length && q) continue;
    if (!q && (!f || f.error)) told = true;
    // Not heard from yet: placeholder rows, as many as it had last time,
    // so its helpers don't drop in out of nowhere seconds later.
    if (!f && !q) skel.push(...skeletonRows(key, t));
    const byName = new Map((f?.rows || []).map((r) => [r.name, r]));
    // Each run is one row in place of its lead and its seats. A search
    // looks for helpers, so it finds them by name as helpers.
    let members = new Set();
    if (!q && f && !f.error) {
      wantRuns(t);
      members = runMembers(key);
      if (members.size) mine = mine.filter((r) => !members.has(r.name));
      mine.push(...runRows(key, byName));
      // A lead folded before it led a run: its row is the run's now, which
      // has no fold, so nothing stays folded under it.
      for (const run of listRuns(key)) state.collapsed.delete(`${key}/${run.lead}`);
    }
    for (const r of mine) project.set(`${key}/${r.name}`, projectOf(r, byName));
    if (!q && state.project) {
      // What the chip hides but needs you stays in reach of ⌘J.
      outside.push(...mine.filter((r) => project.get(`${key}/${r.name}`) !== state.project && rowNeedsYou(r)));
      mine = mine.filter((r) => project.get(`${key}/${r.name}`) === state.project);
    }
    for (const r of f?.rows || []) if (r.parent) kids[`${key}/${r.parent}`] = (kids[`${key}/${r.parent}`] || 0) + 1;
    // A stuck lead or seat counts too: its own page offers to allow the
    // site it was turned away from (its run's row offers nothing).
    if (!q) readRefusals(t, [...mine, ...(f?.rows || []).filter((r) => members.has(r.name)).map((r) => ({ ...r, kind: plantKind(r) }))]);
    listed.push(...mine);
  }
  // A folded helper's helpers (and theirs) stay out of the table.
  const hidden = new Set();
  const drawn = [];
  for (const r of sortRows(listed)) {
    const id = `${r.key}/${r.name}`, up = `${r.key}/${r.parent}`;
    if (r.level && !q && (hidden.has(up) || state.collapsed.has(up))) { hidden.add(id); continue; }
    drawn.push(r.kind === 'run' ? runRowEl(r, { project: project.get(id) || '' }) : rowEl(r, { kids: kids[id] || 0, project: project.get(id) || '', gh: !!q }));
  }
  const out = drawn.length || skel.length ? [tableHead(!!q), ...skel, ...drawn] : [];
  // #rows is a table while it holds one (conversation hits sit below it).
  box.classList.toggle('with-gh', !!q);
  if (out.length) box.setAttribute('role', 'table'); else box.removeAttribute('role');
  const found = searchEls();
  // The first helper starts here, on the list's own page.
  const wsf = ws && state.fleets[keyOf(ws)];
  if (!q && !rows.length && (!ws || (wsf && !wsf.error))) out.push(firstRunEl());
  else if (!out.length && !found.length && !told) out.push(el('div', 'list-empty', q ? tr('No helpers match.') : state.project ? tr("No helpers in {0} yet.", state.project) : tr('No helpers yet. Press New to start one.')));
  out.push(...found);
  // Previous, next and Next that needs you walk the helpers and runs as
  // listed here.
  listOrder = out.filter((b) => b.classList?.contains('row') && (b.dataset.id || b.dataset.run)).map(rowId);
  hiddenNeeds = sortRows(outside).map((r) => (r.kind === 'run' ? `run:${r.key}/${r.name}` : `${r.key}/${r.name}`));
  const first = seen.rows === null;
  const now = new Set();
  for (const b of out) {
    const id = b.dataset?.id;
    if (!id) continue;
    now.add(id);
    if (!first && !seen.rows.has(id)) b.classList.add('enter');
    else if (!first && seen.kinds.has(id) && seen.kinds.get(id) !== b.dataset.kind) b.classList.add('changed');
    seen.kinds.set(id, b.dataset.kind);
  }
  seen.rows = new Set([...(seen.rows || []), ...now]);
  // A redraw between press and release replaces the pressed button, and
  // the click goes nowhere: while a press is under way the new list waits
  // and goes in on release.
  if (listPressed) { listPending = out; return; }
  putRows(out);
}

// putRows puts a drawn list in, keeping the keyboard where it was: on the
// same row, or the same button in it.
function putRows(out) {
  const box = $('#rows');
  const a = document.activeElement;
  const row = a && box.contains(a) ? a.closest('.row[data-id], .row[data-run]') : null;
  const what = (b) => `${b.dataset.act || ''}|${b.textContent.trim()}`;
  const want = row && { id: rowId(row), btn: a === row ? '' : what(a) };
  box.replaceChildren(...out);
  if (!want) return;
  const back = [...box.querySelectorAll('.row[data-id], .row[data-run]')].find((r) => rowId(r) === want.id);
  if (!back) return;
  // The same button, unless its work is running (it will be disabled, and
  // a disabled button can't keep the keyboard): then the row keeps it.
  const b = want.btn && [...back.querySelectorAll('button')].find((x) => what(x) === want.btn && !x.disabled && !running.has(actKey(x)));
  (b || back).focus({ preventScroll: true });
}

// readRefusals reads greenhouse t's settings, for the sites it turned
// away, while one of its helpers shown is stuck (a stuck row may offer to
// allow the site). At most every 30 seconds, one read at a time, and not
// at all while its internet is last known not to be on the allow-list
// (no row could offer anything).
const refusalsAsking = new Set();
function readRefusals(t, rows) {
  const key = keyOf(t);
  const h = state.health[key];
  const mode = h?.gs?.egress?.mode;
  if (!rows.some((r) => r.kind === 'fail') || refusalsAsking.has(key) || (mode && mode !== 'allowlist') || (h && Date.now() - h.at < 30000)) return;
  refusalsAsking.add(key);
  gardenHealth({ target: t }).finally(() => { refusalsAsking.delete(key); renderList(); });
}
let listPressed = false, listPending = null;
// The pane holds the same way (renderPane): its bar carries Back, the tabs
// and the stepper.
let paneDrawn = ''; // `${key}/${name}` of the helper the pane last drew
let panePressed = false, panePending = false;

function firstRunEl() {
  const e = el('div', 'list-first');
  e.append(mark(34), el('h2', '', tr('Start your first helper')), el('p', '', tr('A helper is an AI that works on one task until it’s done.')), newButton('btn primary', null));
  return e;
}

/* One thing at a time: the list fills the window, or one item does (a
   helper, a run, a conversation on this Mac). Back returns to the list
   where it was scrolled to. */
let listOrder = []; // each row the list shows, in order: `${key}/${name}` for a helper, `run:${key}/${lead}` for a run
let hiddenNeeds = []; // ids as in listOrder: rows the project chip hides that need you
let listScroll = 0;
let paneScroll = null; // { for, top, end }: where the open item was scrolled to
const idParts = (id) => { const i = id.lastIndexOf('/'); return [id.slice(0, i), id.slice(i + 1)]; };

function showItem() {
  if (state.focus === 'item') return;
  listScroll = $('#rows').scrollTop;
  state.focus = 'item';
  $('#app').classList.add('focus-item');
  const body = $('#pane-body');
  const chat = body.querySelector('.chat');
  if (chat && paneScroll && paneScroll.for === body.dataset.for) chat.scrollTop = paneScroll.end ? chat.scrollHeight : paneScroll.top;
}

function showList() {
  closeTerminal();
  if (state.focus === 'list') return;
  const body = $('#pane-body');
  const chat = body.querySelector('.chat');
  paneScroll = chat ? { for: body.dataset.for, top: chat.scrollTop, end: chat.scrollHeight - chat.scrollTop - chat.clientHeight < 60 } : null;
  state.focus = 'list';
  $('#app').classList.remove('focus-item');
  const rows = $('#rows');
  rows.scrollTop = listScroll;
  // The helper you were on stays in sight, after stepping far from it.
  const cur = rows.querySelector('.row[aria-current="true"]');
  if (cur) {
    const a = cur.getBoundingClientRect(), b = rows.getBoundingClientRect();
    if (a.bottom <= b.top || a.top >= b.bottom) cur.scrollIntoView({ block: 'nearest' });
  }
}

// rowId is a row's place in listOrder; openId the open item's; openListed
// opens the helper or run listed as id.
const rowId = (b) => (b.dataset.run ? `run:${b.dataset.run}` : b.dataset.id);
const openId = () => (state.runSel ? `run:${state.runSel.key}/${state.runSel.lead}` : state.sel ? `${state.sel.key}/${state.sel.name}` : '');
// seatRun is the run the open helper was opened from (a seat or its lead):
// it sits at its run's place in the list.
const seatRun = () => {
  const fr = state.fromRun;
  return fr && !state.runSel && state.sel?.key === fr.key && state.sel?.name === fr.name ? fr : null;
};
const placeId = () => { const fr = seatRun(); return fr ? `run:${fr.key}/${fr.lead}` : openId(); };
function openListed(id) {
  if (id.startsWith('run:')) showRun(...idParts(id.slice(4)));
  else select(...idParts(id));
}

// listPlace is where the open helper or run is in the list, or -1.
function listPlace() {
  const id = placeId();
  return id ? listOrder.indexOf(id) : -1;
}

// stepHelper opens the previous (-1) or next (1) row in the list: a
// helper or a run.
function stepHelper(dir) {
  if (!listOrder.length) return;
  // From the list, the row you're on opens first: the one with the
  // keyboard, else the one last open.
  if (state.view === 'helpers' && state.focus === 'list') {
    const row = document.activeElement?.closest?.('#rows .row[data-id], #rows .row[data-run]');
    const on = (row && rowId(row)) || openId();
    if (on && listOrder.includes(on)) { openListed(on); return; }
  }
  const at = listPlace();
  const i = at < 0 ? (dir > 0 ? 0 : listOrder.length - 1) : at + dir;
  if (i < 0 || i >= listOrder.length) return;
  openListed(listOrder[i]);
}

// othersNeedingYou are the helpers and runs in the list, other than the
// open one, waiting on you: those listed, then those the project chip
// hides (⌘J shows All to reach one).
function othersNeedingYou() {
  const byId = new Map(allRows().map((r) => [`${r.key}/${r.name}`, r]));
  const cur = openId();
  // From a seat opened from its run, that run counts only for what else in
  // it asks you, not for the seat you are on.
  const fr = seatRun();
  const except = (id) => (fr && id === `run:${fr.key}/${fr.lead}` ? fr.name : '');
  const asks = (id) => id !== cur && (id.startsWith('run:') ? runNeedsYou(...idParts(id.slice(4)), except(id)) : byId.has(id) && needsYou(byId.get(id)));
  return [...listOrder.filter(asks), ...hiddenNeeds.filter((id) => !listOrder.includes(id) && asks(id))];
}

// nextNeedsYou opens the next helper or run in the list that needs you.
function nextNeedsYou() {
  const asks = othersNeedingYou();
  if (!asks.length) { toast(tr('No helper needs you right now')); return; }
  const at = listPlace();
  const id = asks.find((x) => listOrder.indexOf(x) > at) || asks.find((x) => !listOrder.includes(x)) || asks[0];
  // One the chip hides: the list shows All, then it opens.
  if (!listOrder.includes(id) && state.project) { state.project = null; renderList(); }
  openListed(id);
}

// Esc and ⌘[ go back to the list, unless something else has them: a
// dialog, a menu, or a field or terminal you're typing in.
function canGoBack() {
  if (state.view !== 'helpers' || state.focus !== 'item') return false;
  if (modals.some((d) => d.open) || !$('#menu').hidden || !$('#gh-menu').hidden) return false;
  if ($('#notif-pop') && !$('#notif-pop').hidden) return false;
  return !document.activeElement?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], .term-wrap');
}

const SVG_BACK = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="m14.5 6-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const SVG_UP = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="m6 14.5 6-6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const SVG_DOWN = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="m6 9.5 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// All greenhouses' Back wears the same arrow as every other Back.
$('#gv-back').innerHTML = SVG_BACK;
$('#gv-back').append(tr('Back'));

// backBtn is "‹ Helpers": back to the list, at the same scroll.
function backBtn() {
  const b = el('button', 'back-btn');
  b.id = 'back';
  b.type = 'button';
  b.innerHTML = SVG_BACK;
  b.append(tr('Helpers'));
  b.title = tr('Back to the list (Esc)');
  b.onclick = showList;
  return b;
}

// backToRun is "‹ back to the run" on a seat's chat opened from its run.
function backToRun(fr) {
  const b = el('button', 'back-btn to-run');
  b.id = 'back-run';
  b.type = 'button';
  b.innerHTML = SVG_BACK;
  b.append(tr('back to the run'));
  b.title = tr('Back to the run this helper sits in');
  b.onclick = () => showRun(fr.key, fr.lead);
  return b;
}

// stepper is the open item's place in the list, previous and next, and
// Next that needs you.
function stepper() {
  const n = listOrder.length;
  const at = listPlace();
  const pos = el('span', 'pos', at >= 0 ? tr("{0} of {1}", at + 1, n) : '');
  pos.id = 'pos';
  pos.hidden = at < 0;
  const arrow = (id, svg, label, dir, off) => {
    const b = el('button', 'icon-btn');
    b.id = id;
    b.type = 'button';
    b.innerHTML = svg;
    b.setAttribute('aria-label', label);
    b.title = label;
    b.disabled = off;
    b.onclick = () => stepHelper(dir);
    return b;
  };
  const prev = arrow('prev', SVG_UP, tr('Previous helper (⌥⌘↑)'), -1, !n || at === 0);
  const next = arrow('next', SVG_DOWN, tr('Next helper (⌥⌘↓)'), 1, !n || at === n - 1);
  const asks = othersNeedingYou().length;
  const needs = el('button', 'btn small next-needs', tr("Next that needs you · {0}", asks));
  needs.id = 'next-needs';
  needs.type = 'button';
  needs.title = tr('Open the next helper waiting on you (⌘J)');
  needs.hidden = !asks;
  needs.onclick = nextNeedsYou;
  return [pos, prev, next, needs];
}
$('#rows').addEventListener('pointerdown', () => { listPressed = true; });
const releaseList = () => {
  if (!listPressed) return;
  listPressed = false;
  // After the click has been dispatched to the button still in place.
  setTimeout(() => { if (listPending && !listPressed) { const out = listPending; listPending = null; putRows(out); } }, 0);
};
window.addEventListener('pointerup', releaseList, true);
window.addEventListener('pointercancel', releaseList, true);
$('#pane-body').addEventListener('pointerdown', () => { panePressed = true; });
const releasePane = () => {
  if (!panePressed) return;
  panePressed = false;
  setTimeout(() => { if (panePending && !panePressed) { panePending = false; renderPane(); } }, 0);
};
window.addEventListener('pointerup', releasePane, true);
window.addEventListener('pointercancel', releasePane, true);
window.addEventListener('blur', releasePane);

// projectOf is the project a helper is listed under: its own, else its
// parent's (and so on up). rows are its greenhouse's rows, or a Map of
// them by name. '' for none.
function projectOf(r, rows) {
  const byName = rows instanceof Map ? rows : new Map((rows || []).map((x) => [x.name, x]));
  for (let x = r, i = 0; x && i < 8; x = x.parent ? byName.get(x.parent) : null, i++) if (x.channel) return x.channel;
  return '';
}

// liveProjects are a greenhouse's projects not archived, once read; null
// while they haven't been, or when its runtime has none.
function liveProjects(key) {
  const ch = state.channels[key];
  if (!ch || ch.reason) return null;
  return (ch.channels || []).filter((c) => !c.archived);
}

// dropGoneProject puts the filter back on All when the project it shows
// has gone (archived, or not there any more) once its greenhouse's
// projects have been read.
function dropGoneProject(key) {
  if (!state.project) return;
  const ch = state.channels[key];
  if (!ch) return;
  if (ch.reason || !(ch.channels || []).some((c) => !c.archived && c.name === state.project)) state.project = null;
}

// ghMeta is how a greenhouse the list can't show yet stands: its dot and
// a word, as its header used to say it.
function ghMeta(t, f) {
  const key = keyOf(t);
  // Not answered yet but its computer is known to be off: asleep, as the
  // switcher and the greenhouse bar say, not "connecting…".
  const g = state.gardens.find((x) => keyOf(x.target) === key);
  const asleep = !!f?.error || (!f && !!g && vmStopped(g));
  // The dot breathes while it's being asked: connecting the first time,
  // or trying again to reach one that was asleep.
  const asking = inflight.has(key) && (!f || asleep);
  const dot = 'gdot' + (asleep ? ' asleep' : !f ? ' wait' : '') + (asking ? ' asking' : '');
  const meta = !f ? tr('connecting…') : asleep ? (asking ? tr('trying again…') : 'asleep') : '';
  return { dot, meta, asleep };
}

/* The filter row: All, a chip per project with its helpers, Brief beside
   the one on show, + Project; at its right end the plan rings. It is
   updated in place, and holds while a
   press on it is under way, so a chip under the pointer stays the same
   element through the list's redraws. */
const filterEls = new Map(); // id -> element, kept across redraws
let filtersPressed = false, filtersPending = false;
let filterTip = null; // { b, slot }: the projects card's ? and its slot
const PLUS_SVG = '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

function filterEl(id, make) {
  if (!filterEls.has(id)) filterEls.set(id, make());
  return filterEls.get(id);
}

// projectChip is All ('') or a project's chip, with how many helpers it lists.
function projectChip(name, n, hint, asks = 0) {
  const b = filterEl(`chip:${name}`, () => {
    const c = el('button', 'chip');
    c.type = 'button';
    c.dataset.project = name;
    c.onclick = () => { state.project = c.dataset.project || null; renderList(); };
    return c;
  });
  const sig = `${n}/${asks}`;
  if (b.dataset.sig !== sig) {
    b.dataset.sig = sig;
    const mark = asks ? [el('span', 'chip-need')] : [];
    mark.forEach((m) => m.setAttribute('aria-hidden', 'true'));
    b.replaceChildren(...mark, el('span', 'chip-name', name || tr('All')), ' ', el('span', 'chip-n', String(n)));
  }
  b.classList.toggle('needs', !!asks);
  b.setAttribute('aria-pressed', String((state.project || '') === name));
  // An amber mark, and words, when a row it lists needs you.
  const says = asks ? tr(" — {0} {1} you", asks, pl(asks, 'needs', 'need')) : '';
  if (says) b.setAttribute('aria-label', `${name}${says}`); else b.removeAttribute('aria-label');
  const title = name ? (hint ? tr("{0}: {1}", name, hint) : tr("Only {0}’s helpers", name)) : tr('Every helper in this greenhouse');
  setTitle(b, title + says);
  return b;
}

function renderFilters() {
  if (filtersPressed) { filtersPending = true; return; }
  const q = state.query.toLowerCase();
  const ws = workspaceTarget();
  const key = ws ? keyOf(ws) : '';
  const f = ws && state.fleets[key];
  const ok = !!f && !f.error;
  const live = ok ? liveProjects(key) : null;
  const items = [];
  if (ok && !q) {
    // A chip counts the rows it lists: a run once, its lead and seats not.
    const byName = new Map((f.rows || []).map((r) => [r.name, r]));
    const members = runMembers(key);
    const all = [...(f.rows || []).filter((r) => !members.has(r.name)), ...runRows(key, byName)];
    items.push(projectChip('', all.length));
    for (const c of live || []) {
      const its = all.filter((r) => projectOf(r, byName) === c.name);
      items.push(projectChip(c.name, its.length, c.title, its.filter(rowNeedsYou).length));
      if (state.project === c.name) {
        const brief = filterEl('brief', () => {
          const b = el('button', 'btn small ghost filter-brief', tr('Brief'));
          b.id = 'filter-brief';
          b.type = 'button';
          b.onclick = () => { const t = workspaceTarget(); if (t && state.project) openProject(t, state.project); };
          return b;
        });
        setTitle(brief, tr("Open {0}: its topic and brief, New helper here, Archive", c.name));
        items.push(brief);
      }
    }
    if (live) {
      items.push(filterEl('new', () => {
        const b = el('button', 'chip add');
        b.id = 'filter-new';
        b.type = 'button';
        b.title = tr('New project: helpers started in it read its brief first');
        b.innerHTML = PLUS_SVG;
        b.append(tr('Project'));
        b.onclick = () => { const t = workspaceTarget(); if (t) openProjectNew(t); };
        return b;
      }));
      const archived = (state.channels[key].channels || []).filter((c) => c.archived);
      if (archived.length) {
        const b = filterEl('archived', () => {
          const a = el('button', 'chip quiet');
          a.id = 'filter-archived';
          a.type = 'button';
          a.setAttribute('aria-haspopup', 'menu');
          a.onclick = (e) => {
            e.stopPropagation();
            const t = workspaceTarget();
            const gone = t ? (state.channels[keyOf(t)]?.channels || []).filter((c) => c.archived) : [];
            openMenu(a, gone.map((c) => [c.name, '', () => openProject(t, c.name)]));
          };
          return a;
        });
        const label = tr("Archived {0}", archived.length);
        if (b.textContent !== label) b.textContent = label;
        setTitle(b, tr('Archived projects: open one to bring it back'));
        items.push(b);
      }
      // The card that says what a project is: its ? here, the card under the row.
      if (!filterTip || !!filterTip.slot.firstChild !== tipShown('projects')) {
        const [b, slot] = tip('projects');
        filterTip = { b, slot };
        $('#filter-tip').replaceChildren(slot);
      }
      items.push(filterTip.b);
    }
  }
  const chips = $('#chips');
  const cur = chips.children;
  if (cur.length !== items.length || items.some((e, i) => cur[i] !== e)) chips.replaceChildren(...items);
  chips.hidden = !items.length;
  $('#filter-tip').hidden = !(items.length && live);
  // Not read yet, asleep or unreachable: the row says so where the chips go.
  const st = $('#filter-state');
  const m = ws && !q && !ok ? ghMeta(ws, f) : null;
  const sig = m ? `${m.dot}|${m.meta}|${gardenName(ws)}` : '';
  if (st.dataset.sig !== sig) {
    st.dataset.sig = sig;
    st.replaceChildren(...(m ? [el('span', m.dot), el('b', '', gardenName(ws)), el('span', 'gm', m.meta)] : []));
  }
  st.hidden = !m;
  // The runs couldn't be read: their helpers are listed one by one, and
  // one note says why, with Try again.
  const rn = $('#runs-note');
  const rerr = ok && !q ? state.runs[key]?.err || '' : '';
  rn.hidden = !rerr;
  setTitle(rn.querySelector('.runs-why'), rerr ? tr("Couldn’t read the runs: {0}", rerr) : '');
  // The plan rings of the greenhouse on show, before how fresh it is.
  const plans = $('#filter-plans');
  const list = ok ? state.plans[key]?.list || [] : [];
  const psig = `${key}|${JSON.stringify(list)}|${Math.floor(Date.now() / 60000)}`;
  if (plans.dataset.sig !== psig) {
    plans.dataset.sig = psig;
    plans.replaceChildren(...list.map(planRing).filter(Boolean));
  }
  renderGhBar();
}
$('#runs-again').onclick = () => {
  const t = workspaceTarget();
  return t ? rereadRuns(t) : undefined;
};
// Read again, on the greenhouse bar, reads what is showing again: the
// greenhouse's page, the requests, or its helpers and projects.
$('#gh-reread').onclick = () => {
  const t = workspaceTarget();
  if (!t) return undefined;
  const key = keyOf(t);
  if (state.view === 'gardens' && state.garden === key) {
    const g = state.gardens.find((x) => keyOf(x.target) === key);
    return g ? run(null, () => rereadGarden(g)) : undefined;
  }
  if (state.view === 'requests') return run(null, () => Promise.all(state.targets.map((x) => loadRequests(x, true))));
  return run(null, () => Promise.all([askFleet(t), loadChannels(t)]));
};
$('#filters').addEventListener('pointerdown', () => { filtersPressed = true; });
const releaseFilters = () => {
  if (!filtersPressed) return;
  filtersPressed = false;
  setTimeout(() => { if (filtersPending && !filtersPressed) { filtersPending = false; renderFilters(); } }, 0);
};
window.addEventListener('pointerup', releaseFilters, true);
window.addEventListener('pointercancel', releaseFilters, true);
window.addEventListener('blur', releaseFilters);

/* A project's page: one sub-bar (Back, its name, New helper here,
   Archive), then its topic and brief to edit. It is drawn when it opens
   and after its own changes, never under someone typing. */
function openProject(t, name) {
  if (state.view !== 'project') markFrom();
  closeSwitcher();
  state.projectSel = { key: keyOf(t), name };
  setView('project');
}

function renderProject() {
  const box = $('#project-view');
  const sel = state.projectSel;
  const t = sel && targetOf(sel.key);
  const c = t && (state.channels[sel.key]?.channels || []).find((x) => x.name === sel.name);
  const bar = el('header', 'gp-bar');
  bar.append(pageBack());
  if (!c) {
    const body = el('div', 'pv-body');
    body.append(el('p', 'hint', tr('This project is gone.')));
    box.replaceChildren(bar, body);
    return;
  }
  const name = el('h1', 'gp-name', c.name);
  name.title = c.name;
  const [q, slot] = tip('project');
  bar.append(name);
  if (c.archived) bar.append(el('span', 'pill off', tr('Archived')));
  bar.append(q, el('span', 'gp-bar-fill'));
  if (!c.archived) bar.append(gsBtn(tr('New helper here'), () => openNew(t, c.name), 'btn small primary'));
  bar.append(gsBtn(c.archived ? tr('Unarchive') : tr('Archive'), () => archiveProject(t, c)));
  const form = el('form', 'pv-form');
  const topic = el('input');
  topic.name = 'title';
  topic.maxLength = 80;
  topic.autocomplete = 'off';
  topic.value = c.title || '';
  topic.placeholder = tr('One line, e.g. The marketing site');
  const brief = el('textarea');
  brief.name = 'topic';
  brief.rows = 10;
  brief.value = c.topic || '';
  brief.placeholder = tr('What this project is: its code, the conventions, what done means. Every helper started here reads it first.');
  const count = el('span', 'hint');
  const save = el('button', 'btn small primary', tr('Save'));
  save.type = 'submit';
  const sync = () => {
    const n = brief.value.length;
    count.textContent = n > 4000 ? tr("{0} of 4000 characters: too long", n) : tr("{0} of 4000", n);
    count.classList.toggle('warn', n > 4000);
    save.disabled = n > 4000 || (brief.value === (c.topic || '') && topic.value === (c.title || ''));
  };
  topic.oninput = brief.oninput = sync;
  sync();
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await App.UpdateChannel(t, c.name, topic.value.trim(), brief.value.trim());
      toast(tr("{0} saved", c.name));
      await loadChannels(t);
      if (state.view === 'project' && state.projectSel === sel) renderProject();
    } catch (err) { toast(friendly(err), true); }
  };
  const field = (label, input) => { const l = el('label', 'field'); l.append(label, input); return l; };
  form.append(
    field(tr('Topic'), topic),
    field(tr('Brief'), brief),
    el('p', 'hint pv-hint', tr('A helper reads the brief once, when it starts here. Helpers already in the project keep the one they read.')),
    gsRow(save, count));
  const body = el('div', 'pv-body');
  body.append(slot, form, sharedMCPSection(t, c.name, c.mcpServers || []));
  box.replaceChildren(bar, body);
}

// archiveProject archives a project (back to the list, on All) or brings
// an archived one back (its page, live again). Nothing is deleted.
async function archiveProject(t, c) {
  const archiving = !c.archived;
  try {
    await App.ArchiveChannel(t, c.name, archiving);
    toast(archiving ? tr("{0} archived; nothing was deleted", c.name) : tr("{0} is back", c.name));
    await loadChannels(t);
  } catch (err) { toast(friendly(err), true); return; }
  if (state.view !== 'project' || state.projectSel?.name !== c.name) return;
  if (archiving) {
    if (state.project === c.name) state.project = null;
    goToList(t);
  } else renderProject();
}

// openProjectNew asks for a new project's name; its topic and brief are
// written on its page.
const CHANNEL_NAME = /^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$/;
function openProjectNew(t) {
  const d = $('#chan-dialog');
  const form = el('form', 'proj-form');
  form.append(el('h2', '', tr("New project in {0}", gardenName(t))));
  const name = el('input');
  name.name = 'name'; name.required = true; name.placeholder = 'website'; name.autocomplete = 'off'; name.spellcheck = false;
  const nameHint = el('span', 'hint', tr('Lowercase letters, digits and dashes, at most 40.'));
  const go = el('button', 'btn small primary', tr('Create project'));
  go.type = 'submit';
  const sync = () => {
    const v = name.value.trim();
    const okName = CHANNEL_NAME.test(v);
    nameHint.classList.toggle('warn', !!v && !okName);
    nameHint.textContent = v && !okName ? tr('Use lowercase letters, digits and dashes (not at either end), at most 40.') : tr('Lowercase letters, digits and dashes, at most 40.');
    go.disabled = !okName;
  };
  name.oninput = sync;
  const l = el('label', 'field');
  l.append(tr('Name'), name, nameHint);
  form.append(l, el('p', 'hint', tr('Its topic and brief go on its page: Brief, beside its chip.')), gsRow(go, gsBtn(tr('Cancel'), () => dismiss(d))));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const n = name.value.trim();
    try {
      await App.CreateChannel(t, n, '', '');
      d.close();
      toast(tr("{0} created", n));
      await loadChannels(t);
      pickWorkspace(t);
      state.project = n;
      if (state.view !== 'helpers') { state.from = null; setView('helpers'); }
      showList();
      renderList();
    } catch (err) { toast(friendly(err), true); sync(); }
  };
  sync();
  $('#chan-body').replaceChildren(form);
  openModal(d);
  name.focus();
}

// searchConversations asks every garden that answers for helpers whose
// conversations hold q; each garden's matches show as soon as it answers.
function searchConversations(q) {
  state.search = { q, res: {}, asking: new Set(), mac: [] };
  if (q.length < 2) { renderList(); return; }
  state.search.asking.add('mac');
  App.SearchMac(q).then((list) => {
    if (state.search.q === q) state.search.mac = list || [];
  }).catch(() => {}).finally(() => {
    if (state.search.q !== q) return;
    state.search.asking.delete('mac');
    renderList();
  });
  for (const t of state.targets) {
    const key = keyOf(t);
    if (!state.fleets[key] || state.fleets[key].error) continue;
    state.search.asking.add(key);
    App.Search(t, q).then((list) => {
      if (state.search.q === q) state.search.res[key] = list || [];
    }).catch(() => {}).finally(() => {
      if (state.search.q !== q) return;
      state.search.asking.delete(key);
      renderList();
    });
  }
  renderList();
}

// marked is text with each q in it marked.
function marked(text, q) {
  const span = el('span');
  const low = text.toLowerCase();
  const needle = q.toLowerCase();
  let at = 0;
  for (let i = low.indexOf(needle); i >= 0 && needle; i = low.indexOf(needle, at)) {
    span.append(text.slice(at, i), el('mark', '', text.slice(i, i + q.length)));
    at = i + q.length;
  }
  span.append(text.slice(at));
  return span;
}

// Replies are markdown; the code ticks and bold stars only get in the way here.
const plainHit = (t) => t.replace(/`|\*\*/g, '');

// searchEls are the conversation matches under the helper list.
function searchEls() {
  const s = state.search;
  if (s.q.length < 2 || s.q !== state.query.trim()) return [];
  const out = [];
  const head = el('div', 'search-head');
  head.append(el('span', '', tr('In conversations')));
  if (s.asking.size) head.append(el('span', 'spin'));
  out.push(head);
  let n = 0;
  for (const t of state.targets) {
    const key = keyOf(t);
    for (const h of s.res[key] || []) {
      n++;
      const r = (state.fleets[key]?.rows || []).find((x) => x.name === h.session);
      const b = el('button', 'hit');
      const top = el('div', 'hit-top');
      top.append(el('b', '', helperName(h.session)));
      if (r) top.append(agentMark(r.agent));
      if (state.targets.length > 1) top.append(el('span', 'chip', gardenName(t)));
      top.append(el('span', 'time', ago(h.hits[0].at)));
      b.append(top);
      for (const hit of h.hits.slice(0, 2)) {
        const line = el('div', 'hit-text' + (hit.kind === 'you' ? ' you' : ''));
        // Replies are markdown; the code ticks and bold stars only get in the way here.
        line.append(hit.kind === 'you' ? tr('You: ') : '', marked(hit.kind === 'you' ? hit.text : plainHit(hit.text), s.q));
        b.append(line);
      }
      if (h.hits.length > 2) b.append(el('div', 'hit-more', tr("{0} more", h.hits.length - 2)));
      b.onclick = () => { state.findNext = { for: `${key}/${h.session}`, q: s.q }; select(key, h.session); };
      out.push(b);
    }
  }
  for (const m of s.mac || []) {
    n++;
    const b = el('button', 'hit mac-hit');
    const top = el('div', 'hit-top');
    top.append(el('b', '', m.name), agentMark(m.agent || 'claude'), el('span', 'chip', tr('This Mac')), el('span', 'time', ago(m.hits[0].at)));
    b.append(top);
    for (const hit of m.hits.slice(0, 2)) {
      const line = el('div', 'hit-text' + (hit.kind === 'you' ? ' you' : ''));
      line.append(hit.kind === 'you' ? tr('You: ') : '', marked(hit.kind === 'you' ? hit.text : plainHit(hit.text), s.q));
      b.append(line);
    }
    if (m.hits.length > 2) b.append(el('div', 'hit-more', tr("{0} more", m.hits.length - 2)));
    b.title = m.dir;
    // Any match opens, not only the newest sessions listed under On this
    // Mac: its pane reads the folder afresh (and says so if it's gone).
    b.onclick = () => openMac({ dir: m.dir, agent: m.agent || 'claude', name: m.name });
    out.push(b);
  }
  if (!n && !s.asking.size) out.push(el('div', 'search-none', tr('Nobody said that: no running helper, and no conversation on this Mac from the last 90 days.')));
  return out;
}

// The table's groups, in order: needs you, stuck, runs, working,
// finished, idle, paused. A run needs you as a whole (r.needs).
const ROW_GROUP = { ask: 0, fail: 1, run: 2, seed: 3, grow: 3, wake: 3, done: 4, wait: 5, rest: 6, sleep: 6 };
const groupOf = (r) => (r.kind === 'run' ? (r.needs ? 0 : r.stuck ? ROW_GROUP.fail : ROW_GROUP.run) : needsYou(r) ? 0 : ROW_GROUP[r.kind] ?? 3);
// ageSecs reads a row's age ("45s", "12m", "3h", "2d") as seconds.
function ageSecs(age) {
  const m = /^(\d+)([smhd])$/.exec(age || '');
  return m ? Number(m[1]) * { s: 1, m: 60, h: 3600, d: 86400 }[m[2]] : age === 'now' ? 0 : Infinity;
}

// sortRows orders the table by what needs you: by group, newest first
// inside a group. A helper someone started stays directly under its
// parent (when that is shown too), each family sorted by its most urgent
// member, and gets r.level, how deep under a shown parent it sits.
function sortRows(rows) {
  const id = (r) => `${r.key}/${r.name}`;
  const byId = new Map(rows.map((r) => [id(r), r]));
  const under = new Map(); // parent id -> its shown children, in the order given
  const roots = [];
  for (const r of rows) {
    const up = r.parent && `${r.key}/${r.parent}`;
    if (up && byId.has(up) && up !== id(r)) { if (!under.has(up)) under.set(up, []); under.get(up).push(r); } else roots.push(r);
  }
  const family = (r, level, out, seen) => {
    if (seen.has(id(r))) return out;
    seen.add(id(r));
    r.level = level;
    out.push(r);
    for (const c of under.get(id(r)) || []) family(c, level + 1, out, seen);
    return out;
  };
  const seen = new Set();
  const head = (r, i) => {
    const members = family(r, 0, [], seen);
    return { members, i, group: Math.min(...members.map(groupOf)), age: ageSecs(r.age) };
  };
  const fams = roots.map(head);
  // A row caught in a loop of parents (never expected) heads its own family.
  for (const r of rows) if (!seen.has(id(r))) fams.push(head(r, fams.length));
  fams.sort((a, b) => a.group - b.group || a.age - b.age || a.i - b.i);
  return fams.flatMap((f) => f.members);
}

// rowAction is the single most useful answer to "what does this need
// from me" that a row can give in place, as 0–4 buttons ({ label, run }):
// a question's options when it has at most four, each at most 24
// characters (a request draft, a permission card or anything longer
// opens the helper instead); "Allow <site>" for a helper stuck on the one
// site its greenhouse turned away that it names itself (rowRefusal);
// Resume for a resting helper; Wake up for a sleeping one. Each carries a
// key (act) that stays the same across redraws, so a button pressed stays
// busy in the new row.
const ROW_OPTIONS = 4, ROW_OPTION_LEN = 24;
function rowAction(r) {
  const t = targetOf(r.key);
  const id = `${r.key}/${r.name}`;
  const who = helperName(r.name);
  const q = r.question;
  if (needsYou(r)) {
    const opts = q?.options || [];
    if (!q || q.idle || q.action || q.request || q.permission || !opts.length || opts.length > ROW_OPTIONS || opts.some((o) => o.length > ROW_OPTION_LEN)) return [];
    const m = { question: q.name, text: q.text, idle: false };
    return opts.map((o) => ({ label: o, act: `answer:${q.name}`, run: () => answer(r, m, o) }));
  }
  if (r.kind === 'fail') {
    const h = rowRefusal(r);
    if (!h) return [];
    return [{
      label: tr("Allow {0}", h), title: tr("Let {0}’s helpers reach {1}", gardenName(t), h), act: `allow:${r.key}|${h}`,
      run: () => run(tr("{0} allowed: helpers reach it within a minute or two", h), async () => { await App.AllowSite(t, h); delete state.health[r.key]; }),
    }];
  }
  const wake = (label) => [{ label, act: `${label}:${id}`, run: () => run(tr("{0} is waking up", who), () => App.Resume(t, r.name)) }];
  if (r.paused) return wake(tr('Resume'));
  if (r.asleep) return wake(tr('Wake up'));
  return [];
}

// rowRefusal is the site a stuck helper's row may offer to allow, or ''.
// The greenhouse's refusal records name only the host (no helper), so a
// refusal is tied to this helper only when its own failure message names
// that host; exactly one such host, and short enough (32 characters) to
// be shown whole on the button. Anything less certain opens the helper,
// whose card explains.
const ROW_HOST_LEN = 32;
function rowRefusal(r) {
  const msg = (r.message || '').toLowerCase();
  if (!msg) return '';
  const esc = (h) => h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // The host whole: a dot after it only where it ends a sentence.
  const named = freshRefusals(r.key, true).filter((h) => new RegExp(`(^|[^a-z0-9.-])${esc(h.toLowerCase())}($|[^a-z0-9.-]|\\.(\\s|$))`).test(msg));
  return named.length === 1 && named[0].length <= ROW_HOST_LEN && plainHost(named[0]) ? named[0] : '';
}

// rowEl is one helper's row of the table: one focusable row (Enter or a
// click opens the helper), with real buttons inside for its fold toggle
// and its in-row answer, which never open it.
function rowEl(r, { kids = 0, project = '', gh = false } = {}) {
  const id = `${r.key}/${r.name}`;
  const b = el('div', 'row' + (r.level > 0 ? ' child' : '') + (needsYou(r) ? ' needs' : ''));
  b.setAttribute('role', 'row');
  b.tabIndex = 0;
  b.dataset.id = id;
  b.dataset.kind = r.kind;
  b.setAttribute('aria-current', String(state.sel?.key === r.key && state.sel?.name === r.name));
  const cell = (cls, text) => { const c = el('div', cls, text); c.setAttribute('role', 'cell'); return c; };
  const name = cell('c-name');
  if (r.level) name.style.setProperty('--level', String(Math.min(r.level, 4)));
  const rn = el('span', 'rn', helperName(r.name));
  rn.title = helperName(r.name);
  name.append(rn);
  if (r.headless) { const m = el('span', 'once-mark', tr('once')); m.title = tr('Runs once: one turn of claude -p, then it finishes'); name.append(m); }
  const chipText = repoLabel(r.task) || (r.command ? 'command' : '');
  if (chipText) name.append(el('span', 'chip', chipText));
  if (r.collabOpen) name.append(collabMark(r));
  if (kids) {
    // A helper that started helpers: fold them away or show them.
    const folded = state.collapsed.has(id);
    const t = el('button', 'kids' + (folded ? ' folded' : ''));
    t.type = 'button';
    t.innerHTML = SVG_FOLD;
    t.append(String(kids));
    t.setAttribute('aria-expanded', String(!folded));
    t.title = folded ? tr("Show the {0} {1} it started", kids, pl(kids, 'helper', 'helpers')) : tr("Hide the {0} it started", pl(kids, 'helper', 'helpers'));
    t.setAttribute('aria-label', t.title);
    t.onclick = () => { if (folded) state.collapsed.delete(id); else state.collapsed.add(id); renderList(); };
    name.append(t);
  }
  const st = cell('c-state');
  st.append(glyph(r.kind, 14));
  // The state in its colour, except plain waiting: a helper that finished
  // its turn is the quiet default, and says nothing.
  if (r.kind !== 'wait') st.append(el('span', `st st-${r.kind}`, STATE[r.kind] || r.phase));
  st.title = STATE[r.kind] || r.phase;
  const ag = cell('c-agent');
  ag.append(agentMark(r.agent), el('span', 'agent-name', AGENT_NAME[r.agent] || AGENT_NAME.claude));
  const detail = r.question && r.kind === 'ask' ? (r.question.idle ? tr('finished its turn') : r.question.request ? tr('a request message waits for you') : r.question.text)
    : r.kind === 'fail' ? (r.message || '') : (r.kind === 'grow' && r.stage ? cap(r.stage) : '') || r.activity || r.title || r.task || '';
  const latest = cell('c-latest');
  const lt = el('span', 'latest', detail);
  lt.title = detail;
  latest.append(lt);
  const acts = rowAction(r);
  if (acts.length) {
    const box = el('span', 'row-acts');
    for (const a of acts) {
      const btn = el('button', 'row-act', a.label);
      btn.type = 'button';
      btn.dataset.act = a.act;
      if (a.title) btn.title = a.title;
      else if (a.label.length > 12) btn.title = a.label;
      // A busy button is disabled and can't keep the keyboard: it goes to
      // the row, which stays where it is through redraws.
      btn.onclick = () => { if (document.activeElement === btn) b.focus({ preventScroll: true }); return a.run(); };
      box.append(btn);
    }
    latest.append(box);
  }
  b.append(name);
  if (gh) b.append(cell('c-gh', gardenName(targetOf(r.key))));
  b.append(st, cell('c-project', project), ag, latest, cell('c-when', ageWord(r.age)));
  // A press on a button inside is the button's alone.
  b.onclick = (e) => { if (!e.target.closest('button')) select(r.key, r.name); };
  b.onkeydown = (e) => {
    if (e.target !== b || e.metaKey || e.altKey || e.ctrlKey || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    select(r.key, r.name);
  };
  return b;
}
const SVG_FOLD = '<svg viewBox="0 0 24 24" width="10" height="10" aria-hidden="true"><path d="m6 9.5 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function repoLabel(task) {
  const m = /github\.com\/[^/\s]+\/([^/\s]+)/.exec(task || '');
  return m ? m[1].replace(/\.git$/, '') : '';
}

function select(key, name, mode = 'chat') {
  // "‹ back to the run" stays only on the seat opened from the run's page.
  if (state.fromRun && !(state.fromRun.key === key && state.fromRun.name === name)) state.fromRun = null;
  // The helper already open, in the same tab: nothing to load again (the
  // refresh keeps it current), and a second click mustn't start a second
  // read on top of the first.
  if (state.sel?.key === key && state.sel?.name === name && state.mode === mode && !state.macSel && !state.runSel && state.view === 'helpers') {
    if (state.focus !== 'item') { showItem(); renderPane(); }
    return;
  }
  showItem();
  if (state.term && (state.term.key !== key || state.term.name !== name || state.term.kind !== mode)) closeTerminal();
  state.sel = { key, name };
  state.macSel = null;
  state.runSel = null;
  // The list shows one greenhouse: opening a helper elsewhere (a question,
  // the map, a new helper, a search) switches to its greenhouse so its row
  // is there when you go back.
  if (key !== keyOf(workspaceTarget() || {})) pickWorkspace(targetOf(key) || workspaceTarget());
  state.mode = mode;
  // Switch at once: the new helper's pane shows straight away, loading,
  // never the previous helper's conversation while this one's arrives.
  // One seen before this session shows what it showed last, at once, and
  // catches up underneath.
  const id = `${key}/${name}`;
  const seen = seenChats.get(id);
  state.convo = seen ? seen.convo : [];
  state.convoFor = seen ? id : '';
  if (seen) state.trx = seen.trx;
  markSeen(key, name);
  renderList();
  renderPane();
  loadConvo().then(renderPane);
}

// Opening a helper that only finished its turn is the acknowledgement, as
// attaching is in the CLI: the badge goes now and tiny's card is cleared in
// the background. The same holds while you're looking at it when a turn
// ends. A real question stays until it's answered.
function markSeen(key, name) {
  const f = state.fleets[key];
  const r = (f?.rows || []).find((x) => x.name === name);
  if (!r?.question?.idle) return;
  r.question = null;
  f.needsYou = Math.max(0, (f.needsYou || 0) - 1);
  App.Seen(targetOf(key), name).catch(() => {});
}

/* Claude Code conversations on this Mac, under the greenhouses: each can move
   into a greenhouse, its folder and conversation sent to a new helper that
   carries on from where it was. */
let macSessions = [];
async function loadMacSessions() {
  try { macSessions = (await App.MacSessions()) || []; } catch { macSessions = []; }
  renderList();
}
async function copyToGarden(m) {
  let info;
  try { info = await App.Folder(m.dir); } catch (e) { toast(friendly(e), true); return; }
  openNew();
  newFolder = info;
  setAgent(m.agent === 'codex' ? 'codex' : '');
  setSource('folder');
  showFolder();
}

/* A conversation on this Mac opens in the pane read-only, the part Copy
   to greenhouse would send, so you see what you're copying first. One
   still open in Claude Code or Codex is read again every few seconds. */
const macKey = (m) => (m ? `mac:${m.agent || 'claude'}:${m.dir}` : '');
let macView = { for: '', v: null, err: '' };
function openMac(m) {
  closeTerminal();
  state.sel = null;
  state.runSel = null;
  state.fromRun = null;
  state.macSel = { dir: m.dir, agent: m.agent || 'claude', name: m.name || m.dir.split('/').pop(), recent: !!m.recent };
  if (macView.for !== macKey(state.macSel)) macView = { for: '', v: null, err: '' };
  showItem();
  renderList();
  renderPane();
  loadMac();
}
async function loadMac() {
  const m = state.macSel;
  if (!m) return;
  const key = macKey(m);
  let got = { v: null, err: '' };
  try { got.v = await App.MacConversation(m.dir, m.agent); } catch (e) { got.err = friendly(e); }
  if (macKey(state.macSel) !== key) return;
  macView = { for: key, ...got };
  renderPane();
}
setInterval(() => { if (state.macSel?.recent && !document.hidden) loadMac(); }, 5000);

function renderMacPane(body) {
  const m = state.macSel;
  const key = macKey(m);
  const shown = body.dataset.for === key && body.querySelector('.mac-chat .chat-inner');
  if (shown) {
    const chat = body.querySelector('.mac-chat');
    const atEnd = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 60;
    const anchor = atEnd ? null : scrollAnchor(chat);
    renderMacChat(shown, m);
    if (atEnd) chat.scrollTop = chat.scrollHeight;
    else if (anchor) keepAnchor(chat, anchor);
    return;
  }
  body.dataset.for = key;
  body.dataset.kind = 'mac';
  const bar = el('div', 'tabbar mac-bar');
  const who = el('div', 'who');
  who.append(el('span', 'who-name', m.name), agentMark(m.agent, 13));
  const path = el('span', 'mac-path', tr("This Mac · {0}", m.dir));
  path.title = m.dir;
  bar.append(backBtn(), who, path, el('div', 'fill'));
  const chat = el('div', 'chat mac-chat enter');
  const inner = el('div', 'chat-inner');
  chat.append(inner, toEndEl(chat));
  renderMacChat(inner, m);
  const foot = el('div', 'mac-foot');
  const go = el('button', 'btn primary', tr('Copy to greenhouse'));
  go.type = 'button';
  go.onclick = () => copyToGarden(m);
  foot.append(el('p', '', tr("This conversation is on this Mac. A helper in a greenhouse can carry on from here; {0} on this Mac keeps its own.", AGENT_NAME[m.agent] || tr('Claude Code'))), go);
  body.replaceChildren(bar, chat, foot);
  chat.scrollTop = chat.scrollHeight;
}

function renderMacChat(inner, m) {
  const key = macKey(m);
  if (macView.for !== key) { inner.replaceChildren(chatSkeleton({ name: m.name })); return; }
  if (macView.err) { inner.replaceChildren(el('div', 'day', macView.err)); return; }
  const v = macView.v || { entries: [] };
  const who = AGENT_NAME[m.agent] || tr('Claude Code');
  const out = [];
  if (v.earlier) out.push(el('div', 'day', tr('Only the latest part shows here. The copy takes the whole conversation.')));
  if (!v.entries.length) out.push(el('div', 'day', tr('Nothing said in this conversation yet.')));
  let lastDay = '', lastAt = '', open = false, look = [];
  const flush = () => { if (look.length) out.push(look.length === 1 ? stepEl(look[0]) : lookEl(look)); look = []; };
  const head = (at) => {
    if (open) return;
    const h = el('div', 'msg-helper head');
    const meta = el('div', 'meta');
    meta.append(el('b', '', who), at ? clock(at) : '');
    h.append(agentMark(m.agent, 16), meta);
    out.push(h);
    open = true;
  };
  const lastTodo = [...v.entries].reverse().find((e) => e.kind === 'todo');
  for (const e of v.entries) {
    const at = e.at && !e.at.startsWith('0001') ? e.at : lastAt;
    lastAt = at;
    const day = at ? new Date(at).toDateString() : lastDay;
    if (day !== lastDay && at) {
      flush();
      lastDay = day;
      const today = day === new Date().toDateString();
      out.push(el('div', 'day', tr("{0} {1}", today ? tr('Today') : new Date(at).toLocaleDateString([], { month: 'short', day: 'numeric' }), clock(at))));
      open = false;
    }
    if (e.kind === 'tool' && LOOKING.has(e.tool.verb)) { head(at); look.push(e); continue; }
    flush();
    switch (e.kind) {
      case 'you': out.push(youEl(e.text)); open = false; break;
      case 'text': head(at); out.push(Object.assign(mdEl(e.text), { className: 'md indent' })); break;
      case 'tool': head(at); out.push(stepEl(e)); break;
      case 'todo': head(at); out.push(todoEl(e, e === lastTodo)); break;
      case 'note': out.push(el('div', 'day', e.text)); open = false; break;
      default: head(at); out.push(newerEl(e.text)); break;
    }
  }
  flush();
  inner.replaceChildren(...out);
}

/* Helper pane */

async function loadConvo() {
  const r = selectedRow();
  if (!r) { state.convo = []; return; }
  await Promise.all([
    (async () => {
      const id = `${r.key}/${r.name}`;
      let got = [];
      try { got = (await App.Conversation(targetOf(r.key), r.name)) || []; } catch { /* shows as empty */ }
      // Switched away meanwhile: this answer is for a helper not on screen.
      const now = selectedRow();
      if (!now || `${now.key}/${now.name}` !== id) return;
      state.convo = got;
      state.convoFor = id;
    })(),
    loadTranscript(r),
    loadStartup(r),
    loadKeep(r),
    loadQueue(r),
    loadSchedules(r),
    loadSuggestion(r),
    loadPR(r),
    loadOutbox(r),
  ]);
  // A queued message shows in the queue until it goes, not in the chat.
  const waiting = new Set(state.queue.list.map((q) => q.id));
  if (waiting.size) state.convo = state.convo.filter((m) => !waiting.has(m.id));
  const id = `${r.key}/${r.name}`;
  if (state.convoFor === id && state.trx.for === id) {
    seenChats.delete(id);
    seenChats.set(id, { convo: state.convo, trx: state.trx });
    if (seenChats.size > 12) seenChats.delete(seenChats.keys().next().value);
  }
}

// seenChats keeps the last conversations shown (helper -> record and log),
// newest last, so going back to one is instant.
const seenChats = new Map();

async function loadQueue(r) {
  const id = `${r.key}/${r.name}`;
  if (r.command) { state.queue = { for: id, list: [] }; return; }
  try {
    state.queue = { for: id, list: (await App.Queue(targetOf(r.key), r.name)) || [] };
  } catch {
    if (state.queue.for !== id) state.queue = { for: id, list: [] };
  }
}

// A waiting Claude Code helper often suggests what to say next, dim in
// its own input box; read every 8 seconds at most.
async function loadSuggestion(r) {
  const id = `${r.key}/${r.name}`;
  const waiting = (r.kind === 'wait' || !!r.question?.idle) && !r.command && !r.paused;
  if (!waiting) { state.sug = { for: id, text: '', at: Date.now() }; return; }
  if (state.sug.for === id && Date.now() - state.sug.at < 8000) return;
  try {
    state.sug = { for: id, text: (await App.Suggestion(targetOf(r.key), r.name)) || '', at: Date.now() };
  } catch {
    state.sug = { for: id, text: '', at: Date.now() };
  }
}
const suggestionFor = (r) => (state.sug.for === `${r.key}/${r.name}` ? state.sug.text : '');

// A helper's pull request and its checks, read through gh on this Mac
// every minute at most.
async function loadPR(r, force = false) {
  const id = `${r.key}/${r.name}`;
  if (r.command) { state.pr = { for: id, pr: null, at: Date.now() }; return; }
  if (!force && state.pr?.for === id && Date.now() - state.pr.at < 60000) return;
  try {
    state.pr = { for: id, pr: (await App.HelperPR(targetOf(r.key), r.name)) || null, at: Date.now() };
  } catch {
    if (state.pr?.for !== id) state.pr = { for: id, pr: null, at: Date.now() };
  }
}
const prFor = (r) => (state.pr?.for === `${r.key}/${r.name}` ? state.pr.pr : null);

// Finished branches waiting in a helper's outbox, read every 30 seconds at
// most, so the chat can offer to send them (helpers can't push).
async function loadOutbox(r, force = false) {
  const id = `${r.key}/${r.name}`;
  if (r.command || r.paused || r.asleep || r.phase !== 'Running') { state.outbox = { for: id, list: [], at: Date.now() }; return; }
  if (!force && state.outbox?.for === id && Date.now() - state.outbox.at < 30000) return;
  try {
    const files = (await App.Files(targetOf(r.key), r.name, 'outbox')) || [];
    state.outbox = { for: id, list: files.filter((f) => !f.dir && /\.bundle$/.test(f.name)).map((f) => f.name), at: Date.now() };
  } catch {
    if (state.outbox?.for !== id) state.outbox = { for: id, list: [], at: Date.now() };
  }
}

// outboxEl is a card under the conversation for each finished branch that
// hasn't gone to GitHub yet, with the button that sends it.
function outboxEl(r) {
  const o = state.outbox;
  if (!o || o.for !== `${r.key}/${r.name}` || !o.list.length) return null;
  const box = el('div', 'outbox-card');
  const pr = prFor(r);
  for (const name of o.list) {
    const row = el('div', 'outbox-row');
    row.append(el('span', '', tr("{0} is finished and waiting to go to GitHub.", name.replace(/\.bundle$/, ''))));
    // The pane redraws every few seconds: a push in flight must survive it.
    const busy = sendingPR.has(`${r.key}/${r.name}/${name}`);
    const b = withIcon(el('button', 'btn small primary', busy ? tr('Sending to GitHub…') : pr && pr.state === 'OPEN' ? tr('Update pull request') : tr('Open pull request')), 'pr');
    b.disabled = busy;
    b.title = tr('Push the branch with your GitHub sign-in on this Mac and open a pull request for it');
    b.onclick = () => openPR(r, name, b);
    row.append(b);
    box.append(row);
  }
  return box;
}

// sendingPR holds the bundles being pushed right now, by helper.
const sendingPR = new Set();

async function openPR(r, bundle, btn) {
  const id = `${r.key}/${r.name}/${bundle}`;
  if (sendingPR.has(id)) return;
  sendingPR.add(id);
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = tr('Sending to GitHub…');
  try {
    const p = await App.OpenPR(targetOf(r.key), r.name, bundle);
    state.pr = { for: `${r.key}/${r.name}`, pr: p, at: Date.now() };
    toast(tr("Pull request #{0} is up", p.number));
    if (state.outbox?.for === `${r.key}/${r.name}`) state.outbox.list = state.outbox.list.filter((n) => n !== bundle);
    loadChanges(r);
    refresh();
  } catch (e) { toast(friendly(e), true); btn.disabled = false; btn.textContent = label; } finally { sendingPR.delete(id); renderPane(); }
}

// prEl is the helper's pull request under its conversation: state, checks,
// and one click to hand failures back to it.
function prEl(r) {
  const p = prFor(r);
  if (!p) return null;
  const box = el('div', 'pr-card' + (p.failing?.length ? ' bad' : ''));
  const top = el('div', 'pr-top');
  const link = el('a', 'pr-link', `#${p.number} ${p.title}`);
  link.href = p.url;
  link.onclick = (e) => { e.preventDefault(); BrowserOpenURL(p.url); };
  const st = { OPEN: tr('Open'), MERGED: tr('Merged'), CLOSED: tr('Closed') }[p.state] || p.state;
  top.append(el('span', 'pr-state ' + (p.state || '').toLowerCase(), st), link);
  box.append(top);
  const checks = el('div', 'pr-checks');
  const bits = [];
  if (p.failing?.length) bits.push(tr("{0} failing: {1}", p.failing.length, p.failing.join(', ')));
  if (p.pending) bits.push(tr("{0} running", p.pending));
  if (p.passed) bits.push(tr("{0} passed", p.passed));
  checks.append(bits.length ? bits.join(' · ') : tr('No checks'));
  box.append(checks);
  if (p.failing?.length && p.state === 'OPEN') {
    const fix = el('button', 'btn small', tr("Send failures to {0}", helperName(r.name)));
    fix.title = tr('Sends the failed checks and the end of their logs, so it can fix them');
    fix.onclick = () => run(tr("{0} has the failures", helperName(r.name)), () => App.SendCIFailures(targetOf(r.key), r.name), fix, tr('Sending…'));
    box.append(fix);
  }
  return box;
}

// Schedules change only when you change them: read again every 30 seconds.
async function loadSchedules(r, force = false) {
  const id = `${r.key}/${r.name}`;
  if (r.command) { state.sched = { for: id, list: [], at: Date.now() }; return; }
  if (!force && state.sched.for === id && Date.now() - state.sched.at < 30000) return;
  try {
    state.sched = { for: id, list: (await App.Schedules(targetOf(r.key), r.name)) || [], at: Date.now() };
  } catch {
    if (state.sched.for !== id) state.sched = { for: id, list: [], at: Date.now() };
  }
}

const DAY = [tr('Sunday'), tr('Monday'), tr('Tuesday'), tr('Wednesday'), tr('Thursday'), tr('Friday'), tr('Saturday')];
const myZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };

// whenSays puts a schedule's repeat in words: "Weekdays at 09:00".
function whenSays(sc) {
  if (sc.everyMinutes) {
    const m = sc.everyMinutes;
    return m < 60 ? tr("Every {0} minutes", m) : m === 60 ? tr('Every hour') : tr("Every {0} hours", fmtNum(m / 60));
  }
  const days = [...(sc.days || [])].sort();
  let when = tr('Every day');
  if (days.join() === '1,2,3,4,5') when = tr('Weekdays');
  else if (days.join() === '0,6') when = tr('Weekends');
  else if (days.length === 1) when = tr("Every {0}", DAY[days[0]]);
  else if (days.length && days.length < 7) when = days.map((d) => DAY[d].slice(0, 3)).join(', ');
  const zone = sc.tz && sc.tz !== myZone() ? ` (${sc.tz})` : '';
  return tr("{0} at {1}{2}", when, sc.at, zone);
}

function nextSays(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const today = new Date();
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return tr("next today at {0}", hm);
  if (d.toDateString() === tomorrow.toDateString()) return tr("next tomorrow at {0}", hm);
  return tr("next {0} at {1}", DAY[d.getDay()], hm);
}

// scheduleEl lists the helper's recurring messages under its conversation.
function scheduleEl(r) {
  const list = state.sched.for === `${r.key}/${r.name}` ? state.sched.list : [];
  if (!list.length) return null;
  const t = targetOf(r.key);
  const box = el('div', 'sched');
  const head = el('div', 'sched-head');
  head.append(el('span', '', tr('Scheduled')));
  const add = el('button', 'sched-add', tr('Add'));
  add.onclick = () => scheduleDialog(r);
  head.append(add);
  box.append(head);
  const after = async (fn, done) => {
    try { await fn(); toast(done); await loadSchedules(r, true); renderPane(); } catch (e) { toast(friendly(e), true); }
  };
  for (const sc of list) {
    const row = el('div', 'sched-item' + (sc.paused ? ' paused' : ''));
    const words = el('div', 'sched-words');
    const when = el('div', 'sched-when');
    when.append(el('b', '', whenSays(sc)));
    if (sc.paused) when.append(el('span', '', tr(' · paused')));
    else if (sc.next) when.append(el('span', '', tr(" · {0}", nextSays(sc.next))));
    words.append(when, el('div', 'sched-text', sc.text));
    const pause = el('button', 'btn small ghost', sc.paused ? tr('Resume') : tr('Pause'));
    pause.onclick = () => after(() => App.PauseSchedule(t, r.name, sc.id, !sc.paused), sc.paused ? tr('Schedule resumed') : tr('Schedule paused'));
    const x = el('button', 'queue-x', '×');
    x.setAttribute('aria-label', tr('Delete schedule'));
    x.title = tr('Delete this schedule');
    x.onclick = () => after(() => App.RemoveSchedule(t, r.name, sc.id), tr('Schedule deleted'));
    row.append(words, pause, x);
    box.append(row);
  }
  return box;
}

function scheduleDialog(r) {
  const form = el('form');
  form.style.cssText = 'padding:0;display:flex;flex-direction:column;gap:13px';
  const msgL = el('label', 'field');
  const msg = el('textarea');
  msg.name = 'text';
  msg.rows = 3;
  msg.required = true;
  msg.placeholder = tr('Check the overnight CI runs and tell me what broke.');
  msgL.append(tr('Message'), msg);

  const repL = el('label', 'field');
  const rep = el('select');
  rep.name = 'repeat';
  for (const [v, label] of [['daily', tr('Every day')], ['weekdays', tr('Weekdays')], ['weekly', tr('Once a week')], ['every', tr('Every few hours')]]) rep.append(new Option(label, v));
  repL.append(tr('Repeat'), rep);

  const timeL = el('label', 'field');
  const time = el('input');
  time.type = 'time';
  time.name = 'at';
  time.value = '09:00';
  timeL.append(tr('At'), time);

  const dayL = el('label', 'field');
  const day = el('select');
  day.name = 'day';
  DAY.forEach((d, i) => day.append(new Option(d, String(i))));
  day.value = '1';
  dayL.append(tr('On'), day);

  const everyL = el('label', 'field');
  const every = el('select');
  every.name = 'every';
  for (const [m, label] of [[15, tr('15 minutes')], [30, tr('30 minutes')], [60, 'hour'], [120, tr('2 hours')], [240, tr('4 hours')], [480, tr('8 hours')]]) every.append(new Option(tr("Every {0}", label), String(m)));
  every.value = '60';
  everyL.append(tr('How often'), every);

  const row = el('div', 'row2');
  row.append(repL, timeL, dayL, everyL);
  const sync = () => {
    timeL.hidden = rep.value === 'every';
    dayL.hidden = rep.value !== 'weekly';
    everyL.hidden = rep.value !== 'every';
  };
  rep.onchange = sync;
  sync();
  form.append(msgL, row);
  form.append(el('p', 'hint', tr("{0} gets it like a message from you, once it finishes what it’s doing. It runs in the greenhouse, with this app closed. If {1} is resting then, it gets it when it wakes.", helperName(r.name), helperName(r.name))));
  const go = el('button', 'btn primary', tr('Schedule'));
  go.type = 'submit';
  form.append(actionsRow(wbtn(tr('Cancel'), 'ghost', () => dismiss($('#wizard'))), go));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const sc = { id: '', text: msg.value.trim(), tz: myZone() };
    if (rep.value === 'every') sc.everyMinutes = Number(every.value);
    else {
      sc.at = time.value;
      if (rep.value === 'weekdays') sc.days = [1, 2, 3, 4, 5];
      if (rep.value === 'weekly') sc.days = [Number(day.value)];
    }
    if (!sc.text) return;
    go.disabled = true;
    try {
      await App.AddSchedule(targetOf(r.key), r.name, sc);
      $('#wizard').close();
      toast(tr("Scheduled: {0}", whenSays(sc).toLowerCase()));
      await loadSchedules(r, true);
      renderPane();
    } catch (err) { toast(friendly(err), true); go.disabled = false; }
  };
  wizard(el('h2', '', tr("Schedule a message to {0}", helperName(r.name))), form);
  msg.focus();
}

// queueEl lists the messages waiting for the helper's turn to end, each
// with Send now and a way to take it back.
function queueEl(r) {
  const list = state.queue.for === `${r.key}/${r.name}` ? state.queue.list : [];
  if (!list.length) return null;
  const box = el('div', 'queue');
  box.append(el('div', 'queue-head', list.length === 1
    ? tr("Goes when {0} finishes its turn", helperName(r.name))
    : tr("Go one per turn when {0} finishes", helperName(r.name))));
  const t = targetOf(r.key);
  for (const q of list) {
    const row = el('div', 'queue-item');
    row.append(el('span', 'queue-text', q.text));
    const now = el('button', 'btn small ghost', tr('Send now'));
    now.title = tr('Send it at once; it reads it after the current step');
    now.onclick = () => run(tr('Sent'), () => App.SendQueuedNow(t, r.name, q.id), now, tr('Sending…'));
    const x = el('button', 'queue-x', '×');
    x.setAttribute('aria-label', tr('Take back'));
    x.title = tr('Take it back');
    x.onclick = () => run(tr('Taken back'), () => App.Unqueue(t, r.name, q.id), x);
    row.append(now, x);
    box.append(row);
  }
  return box;
}

// Keep going is a file in the helper, read again every 15 seconds at most.
const keepable = (r) => (r.agent || 'claude') === 'claude' && r.phase === 'Running' && !r.command;
async function loadKeep(r) {
  const id = `${r.key}/${r.name}`;
  if (!keepable(r)) { state.keep = { for: id, on: false, at: Date.now() }; return; }
  if (state.keep.for === id && Date.now() - state.keep.at < 15000) return;
  try {
    state.keep = { for: id, on: await App.KeepGoing(targetOf(r.key), r.name), at: Date.now() };
  } catch {
    state.keep = { for: id, on: false, at: Date.now() };
  }
}
const keepingOn = (r) => state.keep.for === `${r.key}/${r.name}` && state.keep.on;

async function setKeep(r, on) {
  try {
    await App.SetKeepGoing(targetOf(r.key), r.name, on);
    state.keep = { for: `${r.key}/${r.name}`, on, at: Date.now() };
    // Switched on while it waits: start it now rather than at its next stop.
    if (on && r.kind === 'wait') await App.KeepWorking(targetOf(r.key), r.name);
    toast(on ? tr("{0} keeps going until it says it's done", helperName(r.name)) : tr("{0} stops when it finishes a turn", helperName(r.name)));
    renderPane();
  } catch (e) { toast(friendly(e), true); }
}

async function keepWorking(r) {
  try {
    await App.KeepWorking(targetOf(r.key), r.name);
    toast(tr("{0} is back at it", helperName(r.name)));
    refresh();
  } catch (e) { toast(friendly(e), true); }
}

// The foot of a conversation: Keep working when the helper stopped, and
// a line while it keeps going on its own.
// It ended its turn saying the work is done, or that it waits on you:
// sending it back would only make it say so again.
const SAYS_DONE = /\b(idle until|waiting (?:for|on) (?:you|your|instructions|a task|the human)|until you (?:send|tell|pick|decide|reply)|needs your (?:call|decision|input|pick)|your call|let me know|tell me (?:which|what|if)|all done|nothing (?:left|more) to do|task (?:is )?(?:done|complete))/i;
function lastSaid(r) {
  if (state.trx.for !== `${r.key}/${r.name}`) return r.message || '';
  const t = [...state.trx.entries].reverse().find((e) => e.kind === 'text' || e.kind === 'you');
  return t?.kind === 'text' ? t.text : '';
}

// Whether its last turn was cut off: it stopped mid-step, or with its
// to-do list unfinished. A helper that ended by talking, with nothing
// left on its list, said what it wanted: sending it back adds nothing.
// Null when its conversation isn't loaded.
function cutOff(r) {
  if (state.trx.for !== `${r.key}/${r.name}`) return null;
  const es = state.trx.entries.filter((e) => e.kind !== 'other');
  if (!es.length) return null;
  const last = [...es].reverse().find((e) => e.kind !== 'todo');
  if (last?.kind !== 'text') return true;
  const todo = [...es].reverse().find((e) => e.kind === 'todo');
  return !!todo?.todos?.some((t) => t.status !== 'completed');
}

// The MCP servers a helper tried to sign in to and hasn't used since:
// it can't sign in on its own, so the bar offers the sign-in from here.
const AUTH_TOOL = /^(?:complete )?authenticat\w* \(([^)]+)\)$/;
function pendingSignIns(r) {
  if (state.trx.for !== `${r.key}/${r.name}`) return [];
  const need = new Map();
  state.trx.entries.forEach((e, i) => {
    if (e.kind !== 'tool') return;
    const target = e.tool?.target || '';
    const auth = AUTH_TOOL.exec(target);
    if (auth) { need.set(auth[1], i); return; }
    const used = /\(([^)]+)\)$/.exec(target);
    if (used && need.has(used[1]) && !e.tool.error) need.delete(used[1]);
  });
  // Signed in from here since: gone until it asks again.
  return [...need].filter(([name, i]) => !(i < (signedInAt.get(`${r.key}/${r.name}/${name}`) ?? -1))).map(([name]) => name);
}
const signedInAt = new Map(); // helper/server → its conversation's length when signed in

function signInBar(r) {
  if ((r.agent || 'claude') !== 'claude' || r.phase !== 'Running' || r.paused || r.asleep) return null;
  const names = pendingSignIns(r);
  if (!names.length) return null;
  const box = el('div', 'signin-bar');
  for (const name of names) {
    const row = el('div', 'signin-row');
    const words = el('span', 'signin-text', tr("{0} needs you to sign in before {1} can use it.", name, helperName(r.name)));
    const b = el('button', 'btn small', tr('Sign in'));
    b.title = tr('Sign in in your browser; the sign-in is saved in the helper');
    const note = el('div', 'signin-note hint');
    b.onclick = async () => {
      b.disabled = true;
      b.textContent = tr('Finish in your browser…');
      note.textContent = '';
      try {
        await App.SignInMCP(targetOf(r.key), r.name, name);
        signedInAt.set(`${r.key}/${r.name}/${name}`, state.trx.entries.length);
        toast(tr("Signed in to {0}. {1} restarts to use it.", name, helperName(r.name)));
        refresh();
      } catch (e) {
        note.textContent = friendly(e);
        b.disabled = false;
        b.textContent = tr('Sign in');
      }
    };
    row.append(words, b);
    box.append(row, note);
  }
  return box;
}

function keepEl(r) {
  const on = keepingOn(r);
  const stopped = r.kind === 'wait' || !!r.question?.idle;
  if (!on && !stopped) return null;
  if (!on && (cutOff(r) === false || SAYS_DONE.test(lastSaid(r)))) return null;
  const box = el('div', 'keep');
  if (on) {
    box.append(el('span', 'keep-on', tr("Keeps going on its own until it says it's done")));
    const off = el('button', 'btn small', tr('Stop keeping going'));
    off.onclick = () => setKeep(r, false);
    box.append(off);
  } else {
    const go = el('button', 'btn small', tr('Continue once'));
    go.title = tr('Send it back to its task for one more turn, without writing anything');
    go.onclick = () => keepWorking(r);
    box.append(go);
    if (keepable(r)) {
      const auto = el('button', 'btn small ghost', tr('Don’t stop until done'));
      auto.title = tr('From now on, each time it stops, send it back, until it says the task is done (at most 30 times)');
      auto.onclick = () => setKeep(r, true);
      box.append(auto);
    }
  }
  return box;
}

async function loadStartup(r) {
  const id = `${r.key}/${r.name}`;
  if (r.kind !== 'seed') { if (state.startup.for === id) state.startup.data = null; return; }
  try {
    const d = await App.Startup(targetOf(r.key), r.name);
    state.startup = { ...state.startup, for: id, data: d };
  } catch {
    if (state.startup.for !== id) state.startup = { for: id, data: null, more: false };
  }
}

/* What a starting helper is doing: four stages a person recognizes, then,
   one click away, what the greenhouse recorded about it and the first
   lines it printed. Its internal name (pod and node) stays as .tech, for
   support. */
function startupEl(r) {
  const su = state.startup;
  const d = su.for === `${r.key}/${r.name}` ? su.data : null;
  const box = el('div', 'startup');
  const head = el('div', 'su-head');
  const failed = d?.steps?.some((s) => s.state === 'fail') || !!d?.problem;
  head.append(failed ? el('span', 'su-bang', '!') : el('span', 'spin'));
  let title = failed ? tr("{0} can't start", helperName(r.name)) : tr("Starting {0}", helperName(r.name));
  head.append(el('span', 'su-title', title));
  if (d?.since && !d.since.startsWith('0001')) {
    const secs = Math.max(0, Math.round((Date.now() - new Date(d.since)) / 1000));
    head.append(el('span', 'su-time', secs < 60 ? tr("{0}s", secs) : tr("{0}m {1}s", Math.floor(secs / 60), String(secs % 60).padStart(2, '0'))));
  }
  box.append(head);
  if (!d) {
    box.append(el('div', 'su-detail', r.stage ? cap(r.stage) : tr('Asking the greenhouse…')));
    return box;
  }
  const ol = el('ol', 'su-steps');
  for (const s of d.steps || []) {
    const li = el('li', `su-step is-${s.state}`);
    li.append(el('span', 'su-dot'), el('span', 'su-label', s.label));
    if (s.detail) li.append(el('span', 'su-detail', s.detail));
    ol.append(li);
  }
  box.append(ol);
  if (d.problem) box.append(el('div', 'problem', d.problem));
  const events = d.events || [];
  const log = d.log || [];
  if (events.length || log.length) {
    const more = el('details', 'su-more');
    more.open = su.more || failed;
    more.ontoggle = () => { state.startup.more = more.open; };
    more.append(el('summary', '', tr('Details')));
    if (events.length) {
      const ul = el('ul', 'su-events');
      for (const e of events) {
        const li = el('li', e.warning ? 'warn' : '');
        li.append(el('time', '', new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })), el('span', 'tech', e.text));
        ul.append(li);
      }
      more.append(el('div', 'su-sub', tr('From the greenhouse')), ul);
    }
    if (log.length) {
      more.append(el('div', 'su-sub', tr("Output of {0}", d.logFrom || tr('the helper'))), el('pre', 'su-log tech', log.join('\n')));
    }
    if (d.pod) {
      const at = el('div', 'su-pod', tr('Where it runs: '));
      at.append(el('span', 'tech', d.pod));
      if (d.node) at.append(' on ', el('span', 'tech', d.node));
      more.append(at);
    }
    box.append(more);
  }
  return box;
}

async function loadTranscript(r) {
  const id = `${r.key}/${r.name}`;
  const t = state.trx;
  try {
    const v = await App.Transcript(targetOf(r.key), r.name, t.for === id ? t.version : 0);
    if (v.same) return;
    state.trx = { for: id, version: v.version, entries: v.entries || [], earlier: v.earlier, none: v.none, agent: v.agent || '', usage: v.usage || null };
  } catch {
    if (t.for !== id) state.trx = { for: id, version: 0, entries: [], earlier: false, none: true };
  }
}

function renderPane() {
  syncPhase();
  // The list is showing: the pane is out of sight and stays as it is (a
  // terminal closed by Back is not opened again behind the list). Every
  // way of opening an item calls showItem first.
  if (state.view === 'helpers' && state.focus !== 'item') return;
  // A press under way in the pane (on Back, a tab, the stepper) would land
  // on a button a redraw has replaced: the redraw waits for the release.
  if (panePressed) { panePending = true; return; }
  const body = $('#pane-body');
  if (state.runSel) { paneDrawn = ''; renderRunPane(body); return; }
  if (state.macSel) { paneDrawn = ''; renderMacPane(body); return; }
  const r = selectedRow();
  // The open helper's greenhouse isn't answering (or is still connecting):
  // the helper stays as it is, chat, typing and terminal untouched, with
  // a note to try again. Only a read that answered can say it's gone. What
  // was last drawn decides, not dataset.for: a tab click or a redraw asked
  // for clears that, and must not drop you on the list.
  const f = state.sel && state.fleets[state.sel.key];
  if (!r && state.sel && state.focus === 'item' && (!f || f.error) && paneDrawn === `${state.sel.key}/${state.sel.name}`) {
    quietNote(body, targetOf(state.sel.key));
    return;
  }
  body.querySelector('.quiet-note')?.remove();
  if (!r) {
    // Nothing open (or it has gone): the list is the page.
    paneDrawn = '';
    body.dataset.for = '';
    body.replaceChildren();
    if (state.focus === 'item') showList();
    return;
  }
  paneDrawn = `${r.key}/${r.name}`;
  // Opened from a search while already open: rebuild, so the find bar comes up.
  const switched = body.dataset.for !== `${r.key}/${r.name}` || state.findNext?.for === `${r.key}/${r.name}`;
  // While you type, the composer stays as it is (only the conversation is
  // redrawn). Otherwise, same helper, same state, chat open: update the
  // conversation in place. Either way keep where you've scrolled to
  // (following the end only if you were at it) and what you've expanded.
  const typing = !switched && state.mode === 'chat' && document.activeElement?.closest('#pane-body .composer') && body.querySelector('.chat-inner');
  const sameChat = typing || (!switched && state.mode === 'chat' && body.dataset.kind === r.kind && body.querySelector('.chat-inner'));
  if (sameChat) {
    const chat = body.querySelector('.chat');
    const atEnd = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 60;
    const before = chat.scrollHeight;
    const anchor = atEnd ? null : scrollAnchor(chat);
    if (!typing) body.querySelector('.tabbar').replaceWith(tabbar(r));
    renderChat(body.querySelector('.chat-inner'), r);
    body.querySelector('.composer')?.setSuggestion?.(suggestionFor(r));
    if (state.find.open && state.find.q) applyFind(false);
    else if (atEnd) chat.scrollTop = chat.scrollHeight;
    else if (anchor) keepAnchor(chat, anchor);
    // Something arrived below while you read further up: say so.
    if (!atEnd && chat.scrollHeight > before) chat.querySelector('.to-end')?.classList.add('news');
    return;
  }
  body.dataset.for = `${r.key}/${r.name}`;
  body.dataset.kind = r.kind;
  const live = isTermMode(state.mode) ? (state.term?.kind === state.mode && body.querySelector('.term-wrap'))
    : state.mode === 'changes' ? body.querySelector('.changes') : state.mode === 'files' ? body.querySelector('.files') : null;
  if (live && !switched) { body.querySelector('.tabbar').replaceWith(tabbar(r)); return; }
  const parts = [tabbar(r)];
  if (isTermMode(state.mode)) {
    const wrap = el('div', 'term-wrap' + (switched ? ' enter' : ''));
    wrap.id = 'term-wrap';
    parts.push(wrap);
    body.replaceChildren(...parts);
    openTerminal(r, wrap, state.mode);
    return;
  }
  if (state.mode === 'changes') {
    parts.push(changesEl(r));
    body.replaceChildren(...parts);
    if (state.changes.for !== `${r.key}/${r.name}`) loadChanges(r);
    return;
  }
  if (state.mode === 'monitor') {
    parts.push(monitorEl(r));
    body.replaceChildren(...parts);
    return;
  }
  if (state.mode === 'files') {
    parts.push(filesEl(r));
    body.replaceChildren(...parts);
    if (state.files.for !== `${r.key}/${r.name}`) loadFiles(r, 'repo');
    return;
  }
  if (switched) state.find = { open: false, q: '', i: 0 };
  // Opened from a search: the find bar comes up on what was searched.
  const next = state.findNext;
  if (next?.for === `${r.key}/${r.name}`) { state.find = { open: true, q: next.q, i: 0 }; state.findNext = null; }
  const chat = el('div', 'chat' + (switched ? ' enter' : ''));
  const inner = el('div', 'chat-inner');
  const card = copiedCard(r);
  if (card) chat.append(card);
  chat.append(inner, toEndEl(chat));
  renderChat(inner, r);
  parts.push(tip('helper', redrawHelper)[1], findBar(), chat, composer(r));
  body.replaceChildren(...parts);
  chat.scrollTop = chat.scrollHeight;
  if (state.find.open && state.find.q) applyFind(!!next);
}

// While you read up the conversation, a refresh can add or drop entries
// above what you're looking at (the log shows its latest stretch). The
// first entry in view is remembered by its text and kept where it was.
function scrollAnchor(chat) {
  const top = chat.getBoundingClientRect().top;
  for (const n of chat.querySelector('.chat-inner')?.children || []) {
    const r = n.getBoundingClientRect();
    if (r.bottom > top + 4) return { sig: anchorSig(n), off: r.top - top };
  }
  return null;
}
const anchorSig = (n) => `${n.className}|${(n.textContent || '').slice(0, 160)}`;
function keepAnchor(chat, a) {
  const top = chat.getBoundingClientRect().top;
  for (const n of chat.querySelector('.chat-inner')?.children || []) {
    if (anchorSig(n) === a.sig) { chat.scrollTop += n.getBoundingClientRect().top - top - a.off; return; }
  }
}

// toEndEl is the button that appears once you scroll up from the end of a
// conversation, and takes you back there in one click.
function toEndEl(chat) {
  const dock = el('div', 'to-end-dock');
  const b = el('button', 'to-end');
  b.type = 'button';
  b.setAttribute('aria-label', tr('Jump to the latest'));
  b.title = tr('Jump to the latest');
  b.innerHTML = '<span class="to-end-new">New messages</span><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  b.hidden = true;
  b.onclick = () => chat.scrollTo({ top: chat.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  chat.addEventListener('scroll', () => {
    const away = chat.scrollHeight - chat.scrollTop - chat.clientHeight > 240;
    b.hidden = !away;
    if (!away) b.classList.remove('news');
  }, { passive: true });
  dock.append(b);
  return dock;
}

// youEl is one of your messages. The summary Claude Code writes when it
// compacts a conversation arrives as a message from you: it shows as a
// folded note, its markdown drawn. A long message folds after a dozen
// lines.
const COMPACTED = 'This session is being continued from a previous conversation';
const openFolds = new Set();
// Claude Code's own notes to itself ride along in some messages; they
// are not words anyone wrote.
const unnoted = (t) => t.replace(/<(system-reminder|tools-used-before-summary|command-[\w-]+|local-command-[\w-]+)>[\s\S]*?<\/\1>/g, '').trim();
function compactedText(t) {
  return unnoted(t)
    .replace(/^This session is being continued from a previous conversation[^\n]*\n*/, '')
    .replace(/^Summary:\s*\n/, '')
    .trim();
}
// tiny's framing for a message from another session (images/agent notify.go
// framePeer): [Message|Reply … from session NAME, another coding agent …] text
const PEER_MSG = /^\[(?:Message|(Reply)[^\]]*?) from session ([a-z0-9][a-z0-9.-]*), another coding agent[^\]]*\] ([^]*)$/;

function youEl(raw) {
  const key = raw.slice(0, 120);
  const text = raw.startsWith(COMPACTED) ? compactedText(raw) : unnoted(raw) || raw;
  if (raw.startsWith(COMPACTED)) {
    const d = el('details', 'compacted');
    d.open = openFolds.has(key);
    d.ontoggle = () => { if (d.open) openFolds.add(key); else openFolds.delete(key); };
    d.append(el('summary', '', tr('Conversation summary, from when it was compacted')), Object.assign(mdEl(text), { className: 'md compacted-body' }));
    return d;
  }
  // tiny copies an answer into the inbox as 'Answer to your question
  // "q-…" (question): answer' for the agent. Shown as what it is: your
  // answer, under the question it answers.
  const ans = /^Answer to your question "q-[a-z0-9]+" \(([^]*?)\): ([^]*)$/.exec(text);
  if (ans) {
    const b = el('div', 'msg-you answered');
    b.append(el('div', 'ans-q', ans[1].trim()), el('div', 'ans-a', ans[2].replace(/\nResult: [^]*$/, '')));
    b.title = tr('Your answer to its question');
    return b;
  }
  // Another helper's message, typed in by tiny as one framed line: shown
  // as that helper's words, not yours.
  const peer = PEER_MSG.exec(text);
  if (peer) {
    const b = el('div', 'msg-peer');
    const who = el('div', 'peer-who', tr("{0} {1}", peer[1] ? tr('Reply from') : tr('From'), helperName(peer[2])));
    b.append(who, el('div', 'peer-text', peer[3]));
    b.title = tr('Sent by another helper with session_send, not by you');
    return b;
  }
  const b = el('div', 'msg-you', text);
  if (text.split('\n').length > 12 || text.length > 1200) {
    b.classList.add('long');
    if (openFolds.has(key)) b.classList.add('open');
    const more = el('button', 'msg-more', b.classList.contains('open') ? tr('Show less') : tr('Show all'));
    more.onclick = () => {
      const open = b.classList.toggle('open');
      if (open) openFolds.add(key); else openFolds.delete(key);
      more.textContent = open ? tr('Show less') : tr('Show all');
    };
    const wrap = el('div', 'msg-you-wrap');
    wrap.append(b, more);
    return wrap;
  }
  return b;
}

// quietNote says at the top of an open helper that its greenhouse isn't
// answering, with Try again. Drawn once; the next answer takes it away.
function quietNote(body, t) {
  if (!t || body.querySelector('.quiet-note')) return;
  const n = el('div', 'quiet-note');
  n.setAttribute('role', 'status');
  const again = el('button', 'btn small', tr('Try again'));
  again.type = 'button';
  again.onclick = () => tryAgain(t);
  n.append(el('span', '', tr("{0} is not answering.", gardenName(t))), again);
  const bar = body.querySelector('.tabbar');
  if (bar) bar.after(n); else body.prepend(n);
}

// redrawHelper rebuilds the open helper's pane, after its help card
// comes or goes.
function redrawHelper() {
  $('#pane-body').dataset.for = '';
  renderPane();
}

// modeOff says a helper can't show that tab now.
const MODE_ORDER = ['chat', 'changes', 'files', 'terminal', 'shell', 'monitor'];
function modeOff(r, m) {
  // A run-once helper (claude -p) has no screen to watch and no shell.
  if (r.headless && (m === 'terminal' || m === 'shell')) return true;
  return (m === 'terminal' && !r.attachable) || (m !== 'chat' && r.kind === 'seed') || (m === 'files' && (r.paused || r.asleep || r.phase !== 'Running'));
}

function tabbar(r) {
  const t = targetOf(r.key);
  const bar = el('div', 'tabbar');
  const who = el('div', 'who');
  const nm = el('span', 'who-name', helperName(r.name));
  nm.title = tr('Double-click to rename');
  nm.ondblclick = () => renameDialog(r);
  who.append(glyph(r.kind, 16), nm, agentMark(r.agent, 13));
  if (r.headless) { const m = el('span', 'once-mark', tr('once')); m.title = tr('Runs once: one turn of claude -p, then it finishes'); who.append(m); }
  who.append(el('span', 'where', tr("· {0}", gardenName(t))));
  if (r.parent) {
    const p = el('button', 'parent-link', tr("started by {0}", helperName(r.parent)));
    p.onclick = () => select(r.key, r.parent);
    who.append(p);
  }
  const st = el('div', `status ${r.kind}`);
  if (r.kind !== 'wait') st.append(el('span', 'sd'), STATE[r.kind]);
  const seg = el('div', 'seg');
  const agentName = AGENT_NAME[r.agent] || tr('Claude Code');
  // Three tabs: the conversation, what it changed, its files. The
  // assistant's own screen, a shell and monitoring live under …; the one
  // open shows as a fourth tab while it's open.
  const modes = [
    ['chat', tr('Chat'), ''],
    ['changes', tr('Changes'), tr('What it changed in its code')],
    ['files', tr('Files'), tr('Its code and the files you sent it')],
    ['terminal', tr('Assistant'), tr("{0} itself, live: its own screen, where you can type to it directly", agentName)],
    ['shell', tr('Shell'), tr('A plain command line in its code folder, beside the assistant. Doesn’t disturb it.')],
    ['monitor', tr('Monitoring'), tr('Processor, memory, its model’s memory and effort, and the plan')],
  ];
  const offTab = (m) => modeOff(r, m);
  for (const [m, label, hint] of modes.filter(([m], i) => i < 3 || state.mode === m)) {
    const b = withIcon(el('button', '', label), MODE_ICONS[m]);
    b.setAttribute('aria-pressed', String(state.mode === m));
    b.disabled = offTab(m);
    b.title = b.disabled ? tr('Available while the helper is running') : hint;
    b.onclick = () => switchMode(m);
    seg.append(b);
  }
  const more = el('button', 'icon-btn');
  more.setAttribute('aria-label', tr('More'));
  more.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="5" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="19" cy="12" r="1.7" fill="currentColor"/></svg>';
  const views = modes.slice(3).filter(([m]) => !offTab(m) && state.mode !== m).map(([m, label]) => [m === 'terminal' ? tr("{0}’s screen", agentName) : label, '', () => switchMode(m)]);
  more.onclick = (e) => openMenu(e.currentTarget, [...views, ...helperMenu(r)]);
  const use = usagePill(r);
  const find = el('button', 'icon-btn find-btn');
  find.setAttribute('aria-label', tr('Search the conversation'));
  find.title = tr('Search the conversation (⌘F)');
  find.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m15 15 4.5 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  find.onclick = openFind;
  find.hidden = state.mode !== 'chat';
  // The help card shows above the conversation (renderPane puts it there).
  const [q] = tip('helper', redrawHelper);
  q.hidden = state.mode !== 'chat';
  q.classList.add('in-bar');
  // Resources live in Monitoring; the bar keeps only a warning when its
  // model's memory is nearly full, since that needs acting on.
  // Opened from a run's page: the way back to it, beside the way to the list.
  const fr = state.fromRun;
  const toRun = fr && fr.key === r.key && fr.name === r.name ? backToRun(fr) : null;
  bar.append(backBtn(), ...(toRun ? [toRun] : []), who, st, el('div', 'fill'), ...(use?.classList.contains('full') ? [use] : []), find, q, seg, more, ...stepper());
  return bar;
}

/* Resources: what the helper uses of the size it was given, read with the
   garden's monitor (every 5s at most while it's open). A helper given no
   size takes what its machine has free, so it's measured against that. */
async function loadMonitor(key) {
  const mo = state.monitor[key];
  if (mo && Date.now() - mo.at < 5000) return;
  try { state.monitor[key] = { m: await App.Monitor(targetOf(key)), at: Date.now() }; } catch (e) { state.monitor[key] = { err: friendly(e), at: Date.now() }; }
}

function helperSize(r) {
  const m = state.monitor[r.key]?.m;
  const u = m?.helpers?.[r.name];
  const node = m?.nodes?.[0];
  if (!u) return null;
  return {
    cpu: u.cpu, mem: u.memGB,
    cpuOf: u.cpuSize || node?.cpuTotal || 0, memOf: u.memSizeGB || node?.memTotalGB || 0,
    sized: !!(u.cpuSize || u.memSizeGB), cpuSize: u.cpuSize || 0, memSize: u.memSizeGB || 0,
    maxCpu: Math.max(0, ...(m.nodes || []).map((n) => n.cpuTotal || 0)),
    maxMem: Math.max(0, ...(m.nodes || []).map((n) => n.memTotalGB || 0)),
  };
}

function sizeStrip(r) {
  if (r.kind === 'seed' || r.paused || r.asleep || r.command) return null;
  const z = helperSize(r);
  if (!z || z.cpu < 0 || z.mem < 0) return null;
  const b = el('button', 'size');
  const bar = (used, of) => {
    const pct = of > 0 ? Math.min(100, Math.round((used / of) * 100)) : 0;
    const s = el('span', 'u-bar' + (pct >= 90 ? ' full' : pct >= 75 ? ' warn' : ''));
    const i = el('i');
    i.style.width = `${pct}%`;
    s.append(i);
    return s;
  };
  b.append(el('span', 'size-k', 'CPU'), bar(z.cpu, z.cpuOf), el('span', 'size-k', tr('Mem')), bar(z.mem, z.memOf));
  b.title = tr("Processor: {0} of {1} cores{2}\nMemory: {3} of {4}{5}\nClick to change its size.", fmtCores(z.cpu), fmtNum(z.cpuOf), z.cpuSize ? '' : tr(' (its machine’s)'), fmtGB(z.mem), fmtGB(z.memOf), z.memSize ? '' : tr(' (its machine’s)'));
  b.setAttribute('aria-label', tr('Size: ') + b.title.replace(/\n/g, '. '));
  b.onclick = () => sizeDialog(r);
  return b;
}

/* Monitoring: everything the helper uses, in one tab. Its size (processor
   and memory, against what it was given or its machine's), its model's
   memory with the model and effort, and the garden's plan. Redrawn on each
   refresh; nothing here is typed into. */
function monitorEl(r) {
  const box = el('div', 'monitor');
  const card = (title, ...kids) => { const c = el('section', 'mon-card'); c.append(el('h3', '', title), ...kids); box.append(c); return c; };
  const meter = (label, used, of, says) => {
    const pct = of > 0 ? Math.min(100, Math.round((used / of) * 100)) : 0;
    const row = el('div', 'mon-meter' + (pct >= 90 ? ' full' : pct >= 75 ? ' warn' : ''));
    const bar = el('span', 'mon-bar');
    const i = el('i');
    i.style.width = `${pct}%`;
    bar.append(i);
    row.append(el('span', 'mon-k', label), bar, el('span', 'mon-v', says));
    return row;
  };
  const t = targetOf(r.key);
  const send = (cmd, done) => App.SendMessage(t, r.name, cmd).then(() => { toast(done); refresh(); }, (e) => toast(friendly(e), true));

  const z = helperSize(r);
  const sized = card(tr('Processor and memory'));
  if (r.paused) sized.append(el('p', 'hint', tr('It’s resting: nothing running to measure.')));
  else if (!z || z.cpu < 0) sized.append(state.monitor[r.key]?.err ? el('p', 'hint', state.monitor[r.key].err) : pageLoading(tr('Measuring…')));
  else {
    sized.append(
      meter(tr('Processor'), z.cpu, z.cpuOf, tr("{0} of {1} cores{2}", fmtCores(z.cpu), fmtNum(z.cpuOf), z.cpuSize ? '' : tr(' (its machine’s)'))),
      meter(tr('Memory'), z.mem, z.memOf, tr("{0} of {1}{2}", fmtGB(z.mem), fmtGB(z.memOf), z.memSize ? '' : tr(' (its machine’s)'))));
  }
  if (!r.command) sized.append(actionsRow(wbtn(tr('Change size…'), 'ghost small', () => sizeDialog(r)), wbtn(tr('Restart…'), 'ghost small', () => confirmRestart(r))));

  const tx = state.trx;
  const u = tx.for === `${r.key}/${r.name}` ? tx.usage : null;
  const mind = card(tr('Its model'));
  if (!u || !u.context) mind.append(el('p', 'hint', tr('Nothing measured yet: it shows once the assistant has answered.')));
  else {
    const win = u.window || ((tx.agent === 'gemini' || u.context > 200000) ? 1000000 : 200000);
    if (u.model) mind.append(el('div', 'mon-model', modelName(u.model)));
    mind.append(meter(tr('Memory'), u.context, win, tr("{0} of {1}{2}", kTokens(u.context), kTokens(win), u.window ? '' : tr(' (window assumed)'))),
      el('p', 'hint', tr("{0} tokens written so far. When its memory fills, compacting keeps a summary and frees room.", kTokens(u.output))));
    const claude = (tx.agent || 'claude') === 'claude';
    if (r.attachable && claude) {
      // Effort: how hard it thinks, from the next turn.
      const eff = el('div', 'mon-effort');
      eff.append(el('span', 'mon-k', tr('Effort')));
      const seg = el('div', 'seg small');
      for (const [lv, says] of EFFORTS) {
        const b = el('button', '', lv);
        b.type = 'button';
        b.title = says;
        b.setAttribute('aria-pressed', String(lv === u.effort));
        b.onclick = () => { if (lv !== u.effort) send(tr("/effort {0}", lv), tr("{0} works at {1} effort from its next turn", helperName(r.name), lv)); };
        seg.append(b);
      }
      eff.append(seg);
      mind.append(eff);
    }
    if (r.attachable) {
      const acts = [wbtn(tr('Compact the conversation'), 'ghost small', () => send(tx.agent === 'gemini' ? '/compress' : '/compact', tr("{0} will compact its conversation", helperName(r.name))))];
      if (claude) {
        for (const [id, label] of [['sonnet', tr('Sonnet')], ['opus', tr('Opus')]]) {
          if (!new RegExp(id).test(u.model || '')) acts.push(wbtn(tr("Switch to {0}", label), 'ghost small', () => send(tr("/model {0}", id), tr("{0} switches to {1}", helperName(r.name), label))));
        }
      }
      mind.append(actionsRow(...acts));
    }
  }

  const plans = state.plans[r.key]?.list || [];
  if (plans.length) {
    const plan = card(tr("{0}’s plans", gardenName(t)));
    const now = Date.now();
    for (const p of plans) {
      const name = { claude: 'Claude', codex: 'ChatGPT' }[p.agent] || p.agent;
      for (const w of [...(p.windows || [])].sort((a, b) => a.minutes - b.minutes)) {
        const used = w.resetsAt && Date.parse(w.resetsAt) < now ? 0 : Math.max(0, Math.min(100, w.used));
        plan.append(meter(tr("{0}, {1}", name, windowName(w.minutes)), used, 100, tr("{0}% used{1}", Math.round(used), w.resetsAt && used ? tr(", {0}", whenReset(w.resetsAt)) : '')));
      }
    }
    plan.append(el('p', 'hint', tr('Shared by every helper in the greenhouse on the same account.')));
  }
  return box;
}

// sizeDialog changes how much CPU and memory a helper gets. Its pod
// restarts with the new size; its files and conversation stay.
// renameGarden gives a greenhouse your own name, kept by the app on this
// Mac. The greenhouse itself, and the name tiny knows it by, stay as they
// are. Clearing the name brings its own back.
// peopleTab is who works in a greenhouse: you, and the people you gave a
// member's key. A member adds the greenhouse to their own app with the key
// file and works with their own helpers; the greenhouse refuses them its
// settings and everyone else's helpers.
function peopleTab(t) {
  const box = el('div', 'gp-people');
  box.append(el('p', 'gp-lead', tr('You own this greenhouse. A person you invite gets a key file: with it they add the greenhouse to their own Tiny Systems, start their own helpers and send requests to yours. They can’t change its settings or touch your helpers.')));
  const list = el('ul', 'people-list');
  list.setAttribute('aria-label', tr('People in {0}', gardenName(t)));
  const invite = gsBtn(tr('Invite a person…'), () => inviteDialog(t, draw), 'btn small primary');
  const draw = async () => {
    const you = el('li', 'people-row people-you');
    you.append(el('b', '', tr('You')), el('span', 'hint', tr('owner')));
    list.replaceChildren(you);
    let ms;
    try { ms = await App.Members(t); } catch (err) { list.append(el('li', 'people-row hint', tr("Couldn’t read who has a key: {0}", friendly(err)))); return; }
    for (const m of ms || []) {
      const row = el('li', 'people-row');
      const since = m.since ? new Date(m.since).toLocaleDateString(language(), { day: 'numeric', month: 'short', year: 'numeric' }) : '';
      const back = el('button', 'btn small ghost danger-text', tr('Take back…'));
      back.onclick = async () => {
        if (!(await ask({ title: tr("Take back {0}’s key?", m.name), body: tr('The key file stops working at once, wherever it is. Their helpers stay, and you can invite them again later.'), ok: tr('Take back') }))) return;
        back.disabled = true;
        try { await App.RemoveMember(t, m.name); toast(tr("{0}’s key no longer works", m.name)); } catch (err) { toast(friendly(err), true); }
        draw();
      };
      row.append(el('b', '', m.name), el('span', 'hint', since ? tr('member since {0}', since) : tr('member')), back);
      list.append(row);
    }
  };
  draw();
  box.append(list, gsRow(invite));
  return box;
}

// inviteDialog makes a member's key for a person and saves it on this Mac,
// for you to send them.
function inviteDialog(t, done) {
  const form = el('form');
  form.style.cssText = 'padding:0;display:flex;flex-direction:column;gap:13px';
  const f = field(tr('Their name'), 'member', { maxLength: 30, required: true, placeholder: tr('e.g. anna') });
  const input = f.querySelector('input');
  input.setAttribute('autocapitalize', 'off');
  input.spellcheck = false;
  form.append(f, el('p', 'hint', tr('Lowercase letters and digits, with single dashes between. It starts the name of every helper they start.')),
    el('p', 'hint', tr('You save a key file next. Send it to them privately: whoever holds it can work in this greenhouse as them. If you reach this greenhouse over Tailscale, share it with them in Tailscale too.')));
  const go = el('button', 'btn primary', tr('Make the key'));
  go.type = 'submit';
  form.append(actionsRow(wbtn(tr('Cancel'), 'ghost', () => dismiss($('#wizard'))), go));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    go.disabled = true;
    go.textContent = tr('Making the key…');
    try {
      const path = await App.InviteMember(t, name);
      $('#wizard').close();
      if (path) toast(tr("{0}’s key is saved in {1}. They add it with Add greenhouse → A file someone sent you.", name, path));
      else toast(tr('No key was made'));
      done?.();
    } catch (err) {
      toast(friendly(err), true);
      go.disabled = false;
      go.textContent = tr('Make the key');
    }
  };
  wizard(el('h2', '', tr("Invite a person to {0}", gardenName(t))), form);
  input.focus();
}

function renameGarden(t) {
  const form = el('form');
  form.style.cssText = 'padding:0;display:flex;flex-direction:column;gap:13px';
  const f = field(tr('Name'), 'name', { value: gardenName(t), maxLength: 40, required: false });
  const input = f.querySelector('input');
  input.setAttribute('autocapitalize', 'words');
  form.append(f, el('p', 'hint', tr("Only this app on this Mac shows it. Nothing in the greenhouse changes, and `tiny` in the terminal still calls it {0}. Leave it empty to go back to {1}.", t.name, title(t.name))));
  const go = el('button', 'btn primary', tr('Rename'));
  go.type = 'submit';
  form.append(actionsRow(wbtn(tr('Cancel'), 'ghost', () => dismiss($('#wizard'))), go));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const name = input.value.trim().replace(/\s+/g, ' ');
    go.disabled = true;
    try {
      await App.SetGardenName(t, name);
      await loadNames();
      $('#wizard').close();
      toast(name && name !== title(t.name) ? tr("Renamed to {0}", name) : tr("Back to {0}", title(t.name)));
      renderTop();
      refresh();
      if (state.view === 'gardens') renderGardens();
      if (state.view === 'map') renderMap();
    } catch (err) { toast(friendly(err), true); go.disabled = false; }
  };
  wizard(el('h2', '', tr("Rename {0}", gardenName(t))), form);
  input.select();
}

// renameDialog gives a helper your own name. Clearing it brings back the
// name its agent gave the conversation.
function renameDialog(r) {
  const form = el('form');
  form.style.cssText = 'padding:0;display:flex;flex-direction:column;gap:13px';
  const f = field(tr('Name'), 'name', { value: r.displayName || helperName(r.name), maxLength: 80, required: false });
  const input = f.querySelector('input');
  input.setAttribute('autocapitalize', 'sentences');
  input.spellcheck = true;
  form.append(f, el('p', 'hint', r.agent === 'claude'
    ? tr('Leave it empty to use the name Claude gave the conversation.')
    : tr('Leave it empty to go back to what it was asked to do.')));
  const go = el('button', 'btn primary', tr('Rename'));
  go.type = 'submit';
  form.append(actionsRow(wbtn(tr('Cancel'), 'ghost', () => dismiss($('#wizard'))), go));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const name = input.value.trim().replace(/\s+/g, ' ');
    go.disabled = true;
    try {
      await App.Rename(targetOf(r.key), r.name, name);
      $('#wizard').close();
      toast(name ? tr("Renamed to {0}", name) : tr('Name removed'));
      refresh();
    } catch (err) { toast(friendly(err), true); go.disabled = false; }
  };
  wizard(el('h2', '', tr("Rename {0}", helperName(r.name))), form);
  input.select();
}

function sizeDialog(r) {
  const z = helperSize(r) || { cpuSize: 0, memSize: 0, maxCpu: 0, maxMem: 0 };
  const form = el('form');
  form.style.cssText = 'padding:0;display:flex;flex-direction:column;gap:13px';
  // Each size is the machine's (ticked) or yours: untick and drag. The
  // slider stops at the biggest machine, so it can't ask for a size no
  // machine in the garden has.
  const pick = (label, name, cur, max, step, says) => {
    const box = el('div', 'size-pick');
    const head = el('div', 'size-head');
    const out = el('output', 'size-val');
    head.append(el('span', '', label), out);
    const slider = Object.assign(el('input'), { type: 'range', name, min: String(step), max: String(max), step: String(step) });
    slider.setAttribute('aria-label', label);
    const auto = Object.assign(el('input'), { type: 'checkbox', checked: !cur });
    const tick = el('label', 'size-auto');
    tick.append(auto, tr("Whatever the machine has free{0}", max ? tr(" (up to {0})", says(max)) : ''));
    slider.value = String(cur ? Math.min(cur, max) : Math.min(max, Math.max(step, Math.floor(max / 2 / step) * step)));
    const show = () => {
      slider.disabled = auto.checked;
      out.textContent = auto.checked ? tr('Greenhouse default') : says(Number(slider.value));
      box.classList.toggle('auto', auto.checked);
    };
    slider.oninput = show;
    auto.onchange = show;
    show();
    box.append(head, tick, slider);
    return box;
  };
  const cores = (n) => tr("{0} {1}", fmtNum(n), pl(n, 'core', 'cores'));
  const gb = (n) => tr("{0} GB", fmtNum(n));
  const maxCpu = Math.floor((z.maxCpu || 16) * 2) / 2;
  const maxMem = Math.floor((z.maxMem || 64) * 2) / 2;
  form.append(pick(tr('Processor'), 'cpu', z.cpuSize, maxCpu, maxCpu <= 4 ? 0.5 : 1, cores),
    pick(tr('Memory'), 'memory', z.memSize, maxMem, maxMem <= 8 ? 0.5 : 1, gb));
  form.append(el('p', 'hint', tr("{0} restarts with the new size, in about half a minute. Its files and conversation stay, and it carries on as it does after a rest.", helperName(r.name))));
  if (r.kind === 'grow') form.append(el('p', 'hint warn', tr("It’s in the middle of a turn: the restart interrupts it. Waiting until it finishes is safer.")));
  if (r.paused) form.append(el('p', 'hint', tr('It’s resting: the new size applies when you resume it.')));
  const go = el('button', 'btn primary', tr('Change size'));
  go.type = 'submit';
  form.append(actionsRow(wbtn(tr('Cancel'), 'ghost', () => dismiss($('#wizard'))), go));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const d = new FormData(form);
    go.disabled = true;
    try {
      // A disabled slider isn't in the form: the garden's default.
      await App.Resize(targetOf(r.key), r.name, d.get('cpu') || '', d.get('memory') || '');
      $('#wizard').close();
      delete state.monitor[r.key];
      toast(r.paused ? tr("{0} gets the new size when it resumes", helperName(r.name)) : tr("{0} is restarting with its new size", helperName(r.name)));
      refresh();
    } catch (err) { toast(friendly(err), true); go.disabled = false; }
  };
  wizard(el('h2', '', tr("Change {0}’s size", helperName(r.name))), form);
}

/* Usage: how full the helper's memory (its model's context window) is.
   Claude Code's log doesn't say how big the window is: 200k is assumed,
   1M once the conversation is past that. */
function modelName(id) {
  if (!id) return '';
  const m = /^claude-([a-z]+)-(\d+)-(\d+)/.exec(id);
  if (m) return tr("{0}{1} {2}.{3}", m[1][0].toUpperCase(), m[1].slice(1), m[2], m[3]);
  if (/^gpt-/i.test(id)) return `GPT-${id.slice(4)}`;
  return id;
}
const kTokens = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? tr("{0}k", Math.round(n / 1000)) : String(n));

const EFFORTS = [
  ['low', tr('quickest, for small edits')],
  ['medium', tr('everyday work')],
  ['high', tr('the usual default')],
  ['xhigh', tr('harder problems')],
  ['max', tr('slowest, thinks the longest')],
];

function usagePill(r) {
  const tx = state.trx;
  const u = tx.for === `${r.key}/${r.name}` ? tx.usage : null;
  if (!u || !u.context) return null;
  // Gemini's models hold a million tokens; Claude's 200k unless the
  // conversation has already passed that.
  const win = u.window || ((tx.agent === 'gemini' || u.context > 200000) ? 1000000 : 200000);
  const pct = Math.min(100, Math.round((u.context / win) * 100));
  const b = el('button', 'usage' + (pct >= 85 ? ' full' : pct >= 70 ? ' warn' : ''));
  b.title = tr('How full its memory is');
  const bar = el('span', 'u-bar');
  const fill = el('i');
  fill.style.width = `${pct}%`;
  bar.append(fill);
  if (u.model) b.append(el('span', 'u-model', modelName(u.model)));
  b.append(bar, el('span', 'u-pct', `${pct}%`));
  const t = targetOf(r.key);
  const send = (cmd, done) => App.SendMessage(t, r.name, cmd).then(() => { toast(done); refresh(); }, (e) => toast(friendly(e), true));
  b.onclick = (e) => {
    e.stopPropagation();
    const items = [];
    if (u.model) items.push([`${modelName(u.model)}${u.effort ? tr(", {0} effort", u.effort) : ''}`, 'strong', null]);
    items.push(
      [tr("{0} of {1} in its memory{2}", kTokens(u.context), kTokens(win), u.window ? '' : tr(' (window assumed)')), '', null],
      [tr("{0} tokens written so far", kTokens(u.output)), '', null],
    );
    if (r.attachable) {
      const compact = tx.agent === 'gemini' ? '/compress' : '/compact';
      items.push([tr('Compact the conversation'), '', () => send(compact, tr("{0} will compact its conversation", helperName(r.name)))]);
      if ((tx.agent || 'claude') === 'claude') {
        for (const [id, label] of [['sonnet', tr('Sonnet')], ['opus', tr('Opus')]]) {
          if (!new RegExp(id).test(u.model || '')) items.push([tr("Switch to {0}", label), '', () => send(tr("/model {0}", id), tr("{0} switches to {1}", helperName(r.name), label))]);
        }
        // How hard it thinks: more effort is slower and spends more of the plan.
        // Opened after this click has closed the first menu, or it closes this one too.
        items.push([tr("Effort{0}…", u.effort ? tr(": {0}", u.effort) : ''), '', () => setTimeout(() => openMenu(b, EFFORTS.map(([lv, says]) =>
          [tr("{0}{1}{2} · {3}", lv === u.effort ? '✓ ' : '', lv[0].toUpperCase(), lv.slice(1), says), '', lv === u.effort ? () => {} : () => send(tr("/effort {0}", lv), tr("{0} works at {1} effort from its next turn", helperName(r.name), lv))])))]);
      }
    }
    openMenu(b, items);
  };
  return b;
}

// asleepEl explains a helper that put itself to sleep after waiting for
// a message: writing to it wakes it, or the button does.
function asleepEl(r) {
  const n = el('div', 'resting');
  n.append(el('span', '', tr("{0} fell asleep after waiting a while, so it costs nothing now. Its code and conversation are kept. Writing to it wakes it up (about a minute).", helperName(r.name))));
  const b = el('button', 'btn small', tr('Wake up'));
  b.onclick = () => run(tr("{0} is waking up", helperName(r.name)), () => App.Resume(targetOf(r.key), r.name), b, tr('Waking…'));
  n.append(b);
  return n;
}

// wakingEl is the slow first reply after a sleep, said as what it is.
function wakingEl(r) {
  const w = el('div', 'working');
  w.append(el('span', 'spin'), tr("Waking up: {0} reads your message as soon as it's ready (about a minute).", helperName(r.name)));
  return w;
}

function helperMenu(r) {
  const t = targetOf(r.key);
  const items = [];
  items.push([tr('Rename…'), '', () => renameDialog(r)]);
  const chans = state.channels[r.key];
  if (chans && !chans.reason && (chans.channels || []).some((c) => !c.archived)) items.push([tr('Move to project…'), '', () => moveToChannelDialog(r)]);
  if (!r.command) {
    if (r.paused) items.push([tr('Resume'), '', () => run(tr("{0} is waking up", helperName(r.name)), () => App.Resume(t, r.name))]);
    else if (r.asleep) items.push([tr('Wake up'), '', () => run(tr("{0} is waking up", helperName(r.name)), () => App.Resume(t, r.name))]);
    else if (r.kind !== 'done') items.push([tr('Pause'), '', () => run(tr("{0} paused", helperName(r.name)), () => App.Pause(t, r.name))]);
  }
  if (!r.command) items.push([r.kind === 'fail' ? tr('Start again') : tr('Restart…'), '', () => (r.kind === 'fail' ? restart(r) : confirmRestart(r))]);
  if (!r.command) items.push([tr('Change size…'), '', () => sizeDialog(r)]);
  if (!r.command && !r.headless && r.phase !== 'Done') items.push([tr('Schedule a message…'), '', () => scheduleDialog(r)]);
  if (!r.command && r.phase !== 'Done') items.push([tr('MCP servers…'), '', () => mcpDialog(r)]);
  if (keepable(r) && !r.headless) items.push([keepingOn(r) ? tr('Stop keeping going') : tr('Don’t stop until done'), '', () => setKeep(r, !keepingOn(r))]);
  if (!r.command && !r.headless) {
    items.push(r.collabOpen
      ? [tr('Close for collaboration'), '', () => run(tr("{0} is closed for collaboration", helperName(r.name)), () => App.SetCollaboration(t, r.name, false, r.about || ''))]
      : [tr('Open for collaboration…'), '', () => collabDialog(r)]);
  }
  if (!r.headless) items.push([tr('Send to another helper…'), '', () => deliverDialog(r)]);
  if (!r.command && otherGardens(r.key).length) items.push([tr('Copy to another greenhouse…'), '', () => copyDialog(r)]);
  if (!r.command) items.push([tr('Copy to this Mac…'), '', () => copyHome(r)]);
  items.push([tr('Export conversation…'), '', () => App.ExportConversation(t, r.name).then((p) => { if (p) toast(tr("Saved to {0}", p.replace(/^\/Users\/[^/]+/, '~'))); }, (e) => toast(friendly(e), true))]);
  // The name tiny's command line knows it by (tiny attach, tiny logs);
  // "session ID" meant nothing to anyone not using the command line.
  items.push([tr('Copy name for the command line'), '', () => navigator.clipboard?.writeText(r.name).then(() => toast(tr("Copied {0}: use it as tiny attach {1}", r.name, r.name)))]);
  items.push([tr('Remove helper…'), 'danger', () => confirmRemove(r)]);
  return items;
}

// moveToChannelDialog picks a helper's own project; it keeps working.
function moveToChannelDialog(r) {
  const t = targetOf(r.key);
  const d = $('#chan-dialog');
  const form = el('form', 'proj-form');
  form.append(el('h2', '', tr("Move {0}", helperName(r.name))));
  const sel = el('select');
  sel.name = 'channel';
  const live = (state.channels[r.key]?.channels || []).filter((c) => !c.archived);
  sel.append(new Option(tr('No project'), ''), ...live.map((c) => new Option(c.name, c.name)));
  // Its project may be archived: keep it as the choice, not "none".
  if (r.channel && !live.some((c) => c.name === r.channel)) sel.append(new Option(tr("{0} (archived)", r.channel), r.channel));
  sel.value = r.channel || '';
  const l = el('label', 'field');
  l.append(tr('Project'), sel);
  const go = el('button', 'btn small primary', tr('Move'));
  go.type = 'submit';
  form.append(l, el('p', 'hint', tr('Only where it’s listed changes; the helper keeps working.')), gsRow(go, gsBtn(tr('Cancel'), () => dismiss(d))));
  form.onsubmit = async (e) => {
    e.preventDefault();
    go.disabled = true;
    try {
      await App.SetHelperChannel(t, r.name, sel.value);
      d.close();
      toast(sel.value ? tr("{0} moved to {1}", helperName(r.name), sel.value) : tr("{0} is in no project now", helperName(r.name)));
      await askFleet(t);
      await loadChannels(t);
    } catch (err) { toast(friendly(err), true); go.disabled = false; }
  };
  $('#chan-body').replaceChildren(form);
  openModal(d);
}

// chatSkeleton is the shape of a conversation while it loads.
function chatSkeleton(r) {
  const box = el('div', 'chat-skel');
  box.setAttribute('aria-label', tr("Loading {0}’s conversation", helperName(r.name)));
  box.setAttribute('role', 'status');
  box.setAttribute('aria-busy', 'true');
  for (const [who, widths] of [['helper', [72, 88, 40]], ['you', [46]], ['helper', [80, 64]], ['you', [34]]]) {
    const m = el('div', `cs-${who}`);
    if (who === 'helper') m.append(el('span', 'cs-tile'));
    const lines = el('div', 'cs-lines');
    for (const w of widths) lines.append(Object.assign(el('span', 'cs-bar'), { style: `width:${w}%` }));
    m.append(lines);
    box.append(m);
  }
  return box;
}

function renderChat(inner, r) {
  const tx = state.trx;
  const id = `${r.key}/${r.name}`;
  if (tx.for === id && !tx.none && tx.entries.length) { renderFullChat(inner, r, tx); return; }
  // Both halves first: tiny's record of it and its own log. Drawing the
  // record alone showed a bare version of the chat that the log then
  // replaced a moment later.
  if (state.convoFor !== id || tx.for !== id) {
    inner.replaceChildren(chatSkeleton(r));
    return;
  }
  const msgs = state.convo;
  const out = [];
  let lastDay = '';
  const lastYou = [...msgs].reverse().find((m) => m.from === 'you');
  for (const m of msgs) {
    const day = new Date(m.at).toDateString();
    if (day !== lastDay) {
      lastDay = day;
      const today = day === new Date().toDateString();
      out.push(el('div', 'day', tr("{0} {1}", today ? tr('Today') : new Date(m.at).toLocaleDateString([], { month: 'short', day: 'numeric' }), clock(m.at))));
    }
    const mid = `${m.at}|${m.from}|${m.question || m.file || ''}|${m.open ? 1 : 0}|${(m.text || '').slice(0, 60)}`;
    if (m.from === 'you') {
      out.push(Object.assign(youEl(m.text), { _mid: mid }));
      // Without its log nothing says which messages went in; a reason the
      // helper reported belongs under the newest one.
      if (r.wait && m === lastYou) {
        const note = waitNote(r, m);
        if (note) out.push(Object.assign(note, { _mid: `${mid}|wait|${r.wait.reason}|${waited(r.wait.since)}` }));
      }
      continue;
    }
    const h = el('div', 'msg-helper');
    const meta = el('div', 'meta');
    meta.append(el('b', '', helperName(r.name)), clock(m.at));
    const text = el('div', 'text');
    if (m.question && isDraft(m)) {
      text.append(draftCard(r, m, m.request));
    } else if (m.question && m.action) {
      text.append(m.text);
      text.append(actionCard(r, m));
    } else if (m.question) {
      text.append(m.idle ? tr('Finished a step and is waiting for you.') : m.permission ? Object.assign(el('div', 'ask-text'), { textContent: m.text }) : m.text);
      const card = el('div', 'ask-card' + (m.open ? '' : ' answered'));
      if (m.open && (m.options || []).length) {
        card.append(el('div', '', m.permission ? tr('Waiting on its own screen. Pick one:') : tr('Pick one, or type below:')));
        const opts = el('div', 'opts');
        for (const o of m.options) {
          const b = el('button', 'btn small', o);
          b.dataset.act = `answer:${m.question}`;
          b.onclick = () => answer(r, m, o);
          opts.append(b);
        }
        card.append(opts);
        text.append(card);
      } else if (m.open) {
        card.append(el('div', '', tr('Type your reply below.')));
        text.append(card);
      } else if (m.answer) {
        const a = el('div', 'answer');
        a.append(tr('You answered '), el('b', '', m.answer));
        card.append(a);
        text.append(card);
      }
    } else if (m.file) {
      if (m.text) text.append(m.text);
      text.append(shownEl(r, m.file));
    } else {
      text.append(m.text);
    }
    h.append(glyph(m.open ? 'ask' : 'grow', 16, { tile: true }), meta, text);
    h._mid = mid;
    out.push(h);
  }
  if (r.kind === 'grow') {
    const w = el('div', 'working');
    w.append(el('span', 'spin'), r.stage ? cap(r.stage) : r.activity || r.title || tr('Working…'));
    out.push(w);
  }
  if (r.kind === 'fail') out.push(stuckEl(r));
  if (r.paused) {
    // A resting helper reads nothing until it's resumed; say so where
    // the message just went.
    const n = el('div', 'resting');
    n.append(el('span', '', tr("{0} is resting. Messages wait in its inbox and it reads them when you resume it.", helperName(r.name))));
    const b = el('button', 'btn small', tr('Resume'));
    b.onclick = () => run(tr("{0} is waking up", helperName(r.name)), () => App.Resume(targetOf(r.key), r.name), b, tr('Waking…'));
    n.append(b);
    out.push(n);
  }
  if (r.asleep) out.push(asleepEl(r));
  if (r.waking) out.push(wakingEl(r));
  if (oldSidecarShown(r)) out.push(oldSidecarEl(r));
  if (r.kind === 'seed') out.push(startupEl(r));
  if (!msgs.length && r.kind !== 'grow' && r.kind !== 'seed') out.push(el('div', 'day', tr('No messages yet.')));
  const keep = keepEl(r);
  if (keep) out.push(keep);
  const queued = queueEl(r);
  if (queued) out.push(queued);
  const sched = scheduleEl(r);
  if (sched) out.push(sched);
  const outbox = outboxEl(r);
  if (outbox) out.push(outbox);
  const pr = prEl(r);
  if (pr) out.push(pr);
  const forId = `${r.key}/${r.name}`;
  const fresh = seen.msgsFor !== forId;
  const ids = new Set();
  for (const n of out) {
    if (!n._mid) continue;
    ids.add(n._mid);
    if (!fresh && !seen.msgs.has(n._mid)) n.classList.add('enter');
  }
  seen.msgs = ids;
  seen.msgsFor = forId;
  inner.replaceChildren(...out);
}

/* The full conversation, from the helper's own session log: your
   messages, its replies and each step it took, with tiny's question cards
   and shown files placed among them by time. */

const STEP_ICON = {
  Ran: '<path d="M5 7l4 5-4 5M12 17h7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  Edited: '<path d="M5 19h4L19 9l-4-4L5 15v4ZM13.5 6.5l4 4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  Wrote: '<path d="M7 3.5h7l4 4V20.5H7ZM14 3.5v4h4M10 13h5M10 16.5h5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  Read: '<path d="M3.5 6.5c3-1.5 6-1.5 8.5 0 2.5-1.5 5.5-1.5 8.5 0v12c-3-1.5-6-1.5-8.5 0-2.5-1.5-5.5-1.5-8.5 0ZM12 6.5v12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  find: '<circle cx="10.5" cy="10.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m15 15 4.5 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  web: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M4 12h16M12 4c2.5 2.5 2.5 13.5 0 16M12 4c-2.5 2.5-2.5 13.5 0 16" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  agent: '<circle cx="12" cy="9" r="3.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M5.5 19.5c1-3.5 3.5-5 6.5-5s5.5 1.5 6.5 5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  tool: '<path d="M14.5 5.5a4 4 0 0 0-5 5L4 16l4 4 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-.5-.5-2.5Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
};
const LOOKING = new Set([tr('Read'), tr('Searched for'), tr('Looked for files')]);
function stepIcon(verb) {
  const k = STEP_ICON[verb] ? verb : LOOKING.has(verb) ? 'find' : /web|Opened/.test(verb) ? 'web' : /sub-agent/.test(verb) ? 'agent' : 'tool';
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', 'tstep-ic');
  s.innerHTML = STEP_ICON[k] || STEP_ICON.find;
  return s;
}

// A small, safe Markdown: paragraphs, lists, headings, code blocks and
// inline code, bold and links. It builds nodes; text never becomes HTML.
function mdEl(text) {
  const root = el('div', 'md');
  const inline = (parent, line) => {
    const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\[[^\]]+\]\((https?:\/\/[^)\s]+)\))|(https?:\/\/[^\s)]+)/g;
    let last = 0, m;
    while ((m = re.exec(line))) {
      if (m.index > last) parent.append(line.slice(last, m.index));
      if (m[1]) parent.append(el('code', '', m[1].slice(1, -1)));
      else if (m[2]) parent.append(el('b', '', m[2].slice(2, -2)));
      else {
        const url = m[4] || m[5];
        const a = el('button', 'linkish', m[3] ? m[3].slice(1, m[3].indexOf(']')) : url);
        a.title = url;
        a.onclick = () => BrowserOpenURL(url);
        parent.append(a);
      }
      last = m.index + m[0].length;
    }
    if (last < line.length) parent.append(line.slice(last));
  };
  const lines = text.split('\n');
  let list = null, para = null;
  const flush = () => { list = null; para = null; };
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (/^\s*```/.test(ln)) {
      flush();
      const code = [];
      for (i++; i < lines.length && !/^\s*```/.test(lines[i]); i++) code.push(lines[i]);
      root.append(el('pre', 'code', code.join('\n')));
      continue;
    }
    if (!ln.trim()) { flush(); continue; }
    const h = /^(#{1,4})\s+(.*)$/.exec(ln);
    if (h) { flush(); const e = el('div', 'h'); inline(e, h[2]); root.append(e); continue; }
    const li = /^\s*(?:[-*]|\d+[.)])\s+(.*)$/.exec(ln);
    if (li) {
      if (!list) { list = el(/^\s*\d/.test(ln) ? 'ol' : 'ul'); root.append(list); para = null; }
      const item = el('li'); inline(item, li[1]); list.append(item);
      continue;
    }
    if (list && /^\s{2,}\S/.test(ln)) { inline(list.lastChild, ` ${ln.trim()}`); continue; }
    list = null;
    if (!para) { para = el('p'); root.append(para); } else para.append(el('br'));
    inline(para, ln);
  }
  return root;
}

function diffEl(text) {
  const pre = el('pre', 'diff');
  for (const ln of text.split('\n')) {
    const cls = ln.startsWith('+') ? 'add' : ln.startsWith('-') ? 'del' : ln.startsWith('…') ? 'more' : '';
    pre.append(el('span', cls, `${ln}\n`));
  }
  return pre;
}

// While searching, a step whose output or change matches opens, so the
// match can be seen.
const findHit = (...texts) => {
  const q = state.find.open && state.find.q.toLowerCase();
  return !!q && texts.some((t) => (t || '').toLowerCase().includes(q));
};

function stepEl(e) {
  const t = e.tool;
  const open = state.openSteps.has(e.id) || findHit(t.detail, t.output);
  const box = el('div', 'tstep' + (t.error ? ' bad' : '') + (open ? ' open' : ''));
  const head = el('button', 'tstep-h');
  head.append(stepIcon(t.verb), el('span', 'verb', t.verb));
  head.append(el('span', t.verb === 'Ran' ? 'target cmd' : 'target', t.target));
  if (t.added || t.removed) {
    const c = el('span', 'counts');
    if (t.added) c.append(el('span', 'add', `+${t.added}`));
    if (t.removed) c.append(el('span', 'del', `−${t.removed}`));
    head.append(c);
  }
  head.append(t.done ? el('span', t.error ? 'st bad' : 'st ok', t.error ? 'failed' : '') : el('span', 'spin'));
  const hasMore = t.detail || t.output;
  head.disabled = !hasMore;
  head.onclick = () => {
    if (state.openSteps.has(e.id)) state.openSteps.delete(e.id); else state.openSteps.add(e.id);
    box.replaceWith(stepEl(e));
  };
  box.append(head);
  if (open && hasMore) {
    const more = el('div', 'tstep-more');
    if (t.detail) more.append(/^[+-]/m.test(t.detail) && (t.added || t.removed) ? diffEl(t.detail) : el('pre', 'detail', t.detail));
    if (t.output) more.append(el('pre', 'out', t.output));
    box.append(more);
  }
  return box;
}

// Reads and searches in a row fold into one line: "Looked at 4 files".
function lookEl(group) {
  const id = `look:${group[0].id}`;
  const open = state.openSteps.has(id) || group.some((e) => findHit(e.tool.target, e.tool.detail, e.tool.output));
  const box = el('div', 'tstep look' + (open ? ' open' : ''));
  const head = el('button', 'tstep-h');
  const reads = group.filter((e) => e.tool.verb === 'Read').length;
  const label = reads === group.length ? tr("Read {0} files", reads) : tr("Looked through {0} files and searches", group.length);
  head.append(stepIcon(tr('Read')), el('span', 'verb', label));
  if (group.some((e) => !e.tool.done)) head.append(el('span', 'spin'));
  head.onclick = () => {
    if (state.openSteps.has(id)) state.openSteps.delete(id); else state.openSteps.add(id);
    box.replaceWith(lookEl(group));
  };
  box.append(head);
  if (open) {
    const list = el('div', 'tstep-more');
    for (const e of group) list.append(stepEl(e));
    box.append(list);
  }
  return box;
}

function todoEl(e, latest) {
  const box = el('div', 'todo' + (latest ? '' : ' old'));
  if (!latest) { box.append(el('span', 'verb', tr('Updated its to-do list'))); return box; }
  const done = e.todos.filter((t) => t.status === 'completed').length;
  box.append(el('div', 'todo-h', tr("To-do · {0} of {1} done", done, e.todos.length)));
  for (const t of e.todos) {
    const row = el('div', `todo-i ${t.status}`);
    row.append(el('span', 'box'), el('span', '', t.text));
    box.append(row);
  }
  return box;
}

// The helper image types a fixed message into the assistant after an
// infrastructure restart. It isn't yours; it shows as one grey line.
const RESTART_MSG = /^The infrastructure restarted your session\./;

// collapseRestarts turns each restart prompt into a 'restart' entry and
// folds runs of identical cycles (restart, the same reply) into the last
// one with a count, so three restarts are one line and one reply.
function collapseRestarts(list) {
  const cycles = [];
  let cur = null;
  for (const e of list) {
    if (e.kind === 'you' && RESTART_MSG.test(e.text || '')) {
      cur = { head: { kind: 'restart', at: e.at, count: 1 }, rest: [] };
      cycles.push(cur);
    } else if (cur && e.kind !== 'you') {
      cur.rest.push(e);
    } else {
      cur = null;
      cycles.push({ head: null, rest: [e] });
    }
  }
  const said = (c) => c.rest.filter((x) => x.kind === 'text').map((x) => x.text).join('\n');
  const out = [];
  for (let i = 0; i < cycles.length; i++) {
    const c = cycles[i], next = cycles[i + 1];
    if (c.head && next?.head && said(c) === said(next)) { next.head.count += c.head.count; continue; }
    if (c.head) out.push(c.head);
    out.push(...c.rest);
  }
  return out;
}

function renderFullChat(inner, r, tx) {
  const entries = collapseRestarts(tx.entries);
  // Your messages already in the log aren't repeated from tiny's record;
  // ones it hasn't reached yet (a resting helper's inbox) still show.
  const said = new Set(entries.filter((e) => e.kind === 'you').map((e) => e.text.trim()));
  const extra = state.convo.filter((m) => m.from === 'helper' ? (m.question || m.file) : !said.has((m.text || '').trim()));
  let lastAt = '';
  const items = entries.map((e) => {
    const at = e.at && !e.at.startsWith('0001') ? e.at : lastAt;
    lastAt = at;
    return { at, e };
  });
  // An open question goes last, beside the composer, whenever it was
  // asked: the helper may have carried on (ask_human timing out) and
  // buried the card under later work, leaving "Needs you" unexplained.
  for (const m of extra) items.push({ at: m.at, m, pin: !!(m.question && m.open && !m.idle) });
  const lastExtraYou = [...extra].sort((a, b) => (a.at < b.at ? -1 : 1)).reverse().find((m) => m.from === 'you');
  items.sort((a, b) => (!!a.pin - !!b.pin) || (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const lastTodo = [...entries].reverse().find((e) => e.kind === 'todo');

  const out = [];
  if (tx.earlier) out.push(el('div', 'day', tr('Earlier messages aren’t shown here. The whole conversation is in the Assistant tab.')));
  let lastDay = '', helperOpen = false, look = [];
  const flushLook = () => {
    if (!look.length) return;
    out.push(look.length === 1 ? stepEl(look[0]) : lookEl(look));
    look = [];
  };
  const helperHead = (at) => {
    if (helperOpen) return;
    const h = el('div', 'msg-helper head');
    const meta = el('div', 'meta');
    meta.append(el('b', '', helperName(r.name)), at ? clock(at) : '');
    h.append(glyph('grow', 16, { tile: true }), meta);
    out.push(h);
    helperOpen = true;
  };
  for (const it of items) {
    const day = it.at ? new Date(it.at).toDateString() : lastDay;
    if (it.pin) { flushLook(); helperOpen = false; } else if (day !== lastDay && it.at) {
      flushLook();
      lastDay = day;
      const today = day === new Date().toDateString();
      out.push(el('div', 'day', tr("{0} {1}", today ? tr('Today') : new Date(it.at).toLocaleDateString([], { month: 'short', day: 'numeric' }), clock(it.at))));
      helperOpen = false;
    }
    const e = it.e;
    if (e && e.kind === 'tool' && LOOKING.has(e.tool.verb)) { helperHead(it.at); look.push(e); continue; }
    flushLook();
    if (it.m) {
      // tiny's own: a question card, a shown file, or a message not yet read.
      const m = it.m;
      if (m.from === 'you') {
        out.push(Object.assign(el('div', 'msg-you queued'), { textContent: m.text }));
        // Messages wait in order: one note, under the newest, says why.
        const note = m === lastExtraYou ? waitNote(r, m) : null;
        if (note) out.push(note);
        helperOpen = false;
        continue;
      }
      helperHead(it.at);
      if (tooNew(m)) { out.push(newerEl(m.text)); continue; }
      const text = el('div', 'text indent');
      if (m.question && isDraft(m)) { text.append(draftCard(r, m, m.request)); } else if (m.question && m.action) { text.append(m.text, actionCard(r, m)); } else if (m.question) {
        text.append(m.idle ? tr('Finished a step and is waiting for you.') : m.permission ? Object.assign(el('div', 'ask-text'), { textContent: m.text }) : m.text);
        const card = el('div', 'ask-card' + (m.open ? '' : ' answered'));
        if (m.open && (m.options || []).length) {
          card.append(el('div', '', m.permission ? tr('Waiting on its own screen. Pick one:') : tr('Pick one, or type below:')));
          const opts = el('div', 'opts');
          for (const o of m.options) { const b = el('button', 'btn small', o); b.dataset.act = `answer:${m.question}`; b.onclick = () => answer(r, m, o); opts.append(b); }
          card.append(opts);
        } else if (m.open) card.append(el('div', '', tr('Type your reply below.')));
        else if (m.answer) { const a = el('div', 'answer'); a.append(tr('You answered '), el('b', '', m.answer)); card.append(a); }
        text.append(card);
      } else if (m.file) { if (m.text) text.append(m.text); text.append(shownEl(r, m.file)); }
      out.push(text);
      continue;
    }
    switch (e.kind) {
      case 'you': out.push(youEl(e.text)); helperOpen = false; break;
      case 'restart': out.push(el('div', 'sys-note', tr("Restarted{0} by the greenhouse · picked up where it left off", e.count > 1 ? tr(" {0} times", e.count) : ''))); helperOpen = false; break;
      case 'text': helperHead(it.at); out.push(Object.assign(mdEl(e.text), { className: 'md indent' })); break;
      case 'tool': helperHead(it.at); out.push(stepEl(e)); break;
      case 'todo': helperHead(it.at); out.push(todoEl(e, e === lastTodo)); break;
      case 'note': out.push(el('div', 'day', e.text)); helperOpen = false; break;
      // Content this app can't show: named in plain words, never dropped.
      default: helperHead(it.at); out.push(newerEl(e.text)); break;
    }
  }
  flushLook();
  const signIn = signInBar(r);
  if (signIn) out.push(signIn);
  const keep = keepEl(r);
  if (keep) out.push(keep);
  if (r.kind === 'seed') out.push(startupEl(r));
  if (r.kind === 'grow') {
    const w = el('div', 'working');
    w.append(el('span', 'spin'), r.stage ? cap(r.stage) : r.activity || tr('Working…'));
    out.push(w);
  }
  const queued = queueEl(r);
  if (queued) out.push(queued);
  const sched = scheduleEl(r);
  if (sched) out.push(sched);
  const outbox = outboxEl(r);
  if (outbox) out.push(outbox);
  const pr = prEl(r);
  if (pr) out.push(pr);
  if (r.kind === 'fail') out.push(stuckEl(r));
  if (r.paused) {
    const n = el('div', 'resting');
    n.append(el('span', '', tr("{0} is resting. Messages wait in its inbox and it reads them when you resume it.", helperName(r.name))));
    const b = el('button', 'btn small', tr('Resume'));
    b.onclick = () => run(tr("{0} is waking up", helperName(r.name)), () => App.Resume(targetOf(r.key), r.name), b, tr('Waking…'));
    n.append(b);
    out.push(n);
  }
  if (r.asleep) out.push(asleepEl(r));
  if (oldSidecarShown(r)) out.push(oldSidecarEl(r));
  if (r.waking) out.push(wakingEl(r));
  inner.replaceChildren(...out);
}

/* A helper that stopped on an error gets a way forward where the error
   is: allow the sites its greenhouse turned away (the usual cause when the
   greenhouse only lets helpers reach sites you allow), and start it again. */
// A helper that started before its greenhouse was updated can't reach you
// with questions until it restarts; nothing restarts it by itself.
const oldSidecarShown = (r) => r.oldSidecar && !r.paused && !r.asleep && r.kind !== 'fail';
function oldSidecarEl(r) {
  const n = el('div', 'resting old-sidecar');
  n.append(el('span', '', tr("{0} started before {1} was updated, so its questions can’t reach you yet. Restart it to finish the update; its files and conversation stay.", helperName(r.name), gardenName(targetOf(r.key)))));
  const b = el('button', 'btn small', tr('Restart'));
  b.onclick = () => restart(r, b);
  n.append(b);
  return n;
}

function stuckEl(r) {
  const box = el('div', 'problem stuck');
  box.append(el('p', '', r.message || tr("{0} stopped on an error.", helperName(r.name))));
  const t = targetOf(r.key);
  const hh = state.health[r.key];
  if (!hh?.gs) {
    // Read the greenhouse's settings once, then draw again with them.
    gardenHealth({ target: t }).then((h) => { if (h.gs && selectedRow()?.name === r.name) { $('#pane-body').dataset.for = ''; renderPane(); } });
  }
  const eg = hh?.gs?.egress;
  const hosts = freshRefusals(r.key);
  const acts = el('div', 'opts');
  if (hosts.length) {
    box.append(el('p', 'hint', hosts.length === 1
      ? tr("{0} turned away {1} lately. If {2} needs it, allow it and start again.", gardenName(t), hosts[0], helperName(r.name))
      : tr("{0} turned away these sites lately: {1}. Allow the ones {2} needs, then start again.", gardenName(t), hosts.join(', '), helperName(r.name))));
    // A site that isn't one plain name is listed, not offered.
    const wide = hosts.filter((h) => !plainHost(h));
    if (wide.length) {
      const p = el('p', 'hint');
      wide.forEach((h, i) => p.append(i ? ', ' : '', el('span', 'tech', h)));
      p.append(tr(": {0}", NOT_PLAIN));
      box.append(p);
    }
    for (const h of hosts.filter(plainHost)) {
      const b = el('button', 'btn small', tr("Allow {0}", h));
      b.onclick = () => run(tr("{0} allowed: helpers reach it within a minute or two", h), async () => {
        await App.AllowSite(t, h);
        delete state.health[r.key];
        $('#pane-body').dataset.for = '';
      }, b, tr('Allowing…'));
      acts.append(b);
    }
  }
  const again = el('button', 'btn small primary', tr('Start again'));
  again.title = tr('A fresh start on the same files and conversation');
  again.onclick = () => restart(r, again);
  acts.append(again);
  if (eg?.mode === 'allowlist') {
    const net = el('button', 'linkish', tr('Internet settings'));
    net.onclick = () => gardenSettings(t, 'internet');
    acts.append(net);
  }
  box.append(acts);
  return box;
}

// plainHost: h is one ordinary site name, safe to allow in one click from
// a refusal. Lowercase letters, digits and hyphens in dot-separated
// labels; at least one dot; no empty label, no leading or trailing dot or
// hyphen in a label; each label at most 63 characters; the last label
// alphabetic, two letters or more (no bare top-level name, no IP
// address); at most 253 characters. A leading dot (a whole domain and its
// subdomains), a wildcard, a port, a scheme, a user, brackets or spaces
// all fail. The Go side's plainHost (allowsite.go), behind App.AllowSite,
// is the same rule: keep the two in step.
function plainHost(h) {
  if (typeof h !== 'string' || !h || h.length > 253) return false;
  const labels = h.split('.');
  return labels.length >= 2 && labels.every((l) => l.length <= 63 && /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(l)) && /^[a-z]{2,}$/.test(labels[labels.length - 1]);
}
// A refused site that isn't one plain name is shown, with this, and no
// button: allowing it would open more than the one site.
const NOT_PLAIN = tr('This would open more than one site; add it by hand under Internet if you mean to.');

// signInNeeds lays out the sites a sign-in needs, as the greenhouse's own
// error named them: plain ones listed, any wider one shown with NOT_PLAIN.
// wide: some are wider, so nothing is offered in one click (signing in
// would only be refused again).
function signInNeeds(hosts) {
  const plain = hosts.filter(plainHost), wide = hosts.filter((h) => !plainHost(h));
  const els = [];
  if (plain.length) {
    const list = el('ul', 'hostlist');
    for (const h of plain) { const li = el('li'); li.append(el('code', '', h)); list.append(li); }
    els.push(list);
  }
  if (wide.length) {
    const p = el('p', 'hint not-plain');
    wide.forEach((h, i) => p.append(i ? ', ' : '', el('span', 'tech', h)));
    p.append(tr(": {0}", NOT_PLAIN));
    els.push(p);
  }
  return { els, wide: wide.length > 0 };
}

// freshRefusals are the sites greenhouse key turned away, not allowed or
// put aside since, around the same time as the newest one (older refusals
// are most likely some other helper's): at most three, once its settings
// have been read and while it lets helpers reach only sites you allow.
// all: every one of them, not only three.
function freshRefusals(key, all = false) {
  const t = targetOf(key);
  const gs = state.health[key]?.gs;
  const eg = gs?.egress;
  if (!t || eg?.mode !== 'allowlist') return [];
  const fresh = (gs.refused || []).filter((x) => !x.lookup && !allowedBy(eg.hosts, x.host) && !dismissedRefusal(t, x));
  const newest = Math.max(0, ...fresh.map((x) => Date.parse(x.last) || 0));
  const recent = fresh.filter((x) => newest - (Date.parse(x.last) || 0) < 10 * 60 * 1000);
  return (all ? recent : recent.slice(0, 3)).map((x) => x.host);
}

// Restart on demand: a fresh container on today's helper image, for a
// helper that's stuck or should pick up a new release.
async function confirmRestart(r) {
  const busy = r.kind === 'grow';
  const body = tr("{0} gets a fresh container on the latest helper software, in about half a minute. Its files and conversation stay.", helperName(r.name)) +
    (busy ? tr(' It’s in the middle of a turn: restarting interrupts it.') : '');
  if (await ask({ title: tr("Restart {0}?", helperName(r.name)), body, ok: tr('Restart'), keep: tr('Cancel') })) restart(r);
}

function restart(r, btn) {
  run(tr("{0} is starting again", helperName(r.name)), () => App.Restart(targetOf(r.key), r.name), btn, btn ? tr('Starting…') : tr("Restarting {0}", helperName(r.name)));
}

/* Search in the conversation: highlights every match in what's shown,
   steps included, and steps between Enter / ↑ ↓. */

function findBar() {
  const f = state.find;
  const bar = el('div', 'findbar');
  bar.hidden = !f.open;
  const input = el('input');
  input.placeholder = tr('Search this conversation');
  input.value = f.q;
  input.spellcheck = false;
  const count = el('span', 'find-count');
  const btn = (label, title, fn) => { const b = el('button', 'icon-btn small', label); b.title = title; b.setAttribute('aria-label', title); b.onclick = fn; return b; };
  const step = (d) => { f.i += d; applyFind(true); };
  input.oninput = () => {
    f.q = input.value; f.i = 0;
    const r = selectedRow();
    if (r) renderChat($('#pane-body .chat-inner'), r);
    applyFind(true);
  };
  input.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
    if (e.key === 'ArrowUp') { e.preventDefault(); step(-1); }
    if (e.key === 'Escape') { e.preventDefault(); closeFind(); }
  };
  bar.append(input, count, btn('↑', tr('Previous match'), () => step(-1)), btn('↓', tr('Next match'), () => step(1)), btn('×', tr('Close search'), closeFind));
  return bar;
}

function openFind() {
  if (state.mode !== 'chat' || !selectedRow()) return;
  state.find.open = true;
  const bar = $('#pane-body .findbar');
  if (!bar) return;
  bar.hidden = false;
  const input = bar.querySelector('input');
  input.focus();
  input.select();
  if (state.find.q) applyFind(true);
}

function closeFind() {
  state.find = { open: false, q: '', i: 0 };
  const bar = $('#pane-body .findbar');
  if (bar) { bar.hidden = true; bar.querySelector('input').value = ''; }
  const r = selectedRow();
  if (r && $('#pane-body .chat-inner')) renderChat($('#pane-body .chat-inner'), r);
}

// applyFind marks every match in the rendered conversation and brings the
// current one into view (scroll = jump to it).
function applyFind(scroll) {
  const f = state.find;
  const inner = $('#pane-body .chat-inner');
  const count = $('#pane-body .find-count');
  if (!inner) return;
  const q = f.q.trim().toLowerCase();
  const marks = [];
  if (q) {
    const walk = document.createTreeWalker(inner, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement.closest('textarea, mark, svg') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    const nodes = [];
    while (walk.nextNode()) nodes.push(walk.currentNode);
    for (const n of nodes) {
      const text = n.nodeValue;
      const low = text.toLowerCase();
      let at = low.indexOf(q);
      if (at < 0) continue;
      const frag = document.createDocumentFragment();
      let last = 0;
      while (at >= 0) {
        frag.append(text.slice(last, at));
        const m = el('mark', 'hit', text.slice(at, at + q.length));
        marks.push(m);
        frag.append(m);
        last = at + q.length;
        at = low.indexOf(q, last);
      }
      frag.append(text.slice(last));
      n.replaceWith(frag);
    }
  }
  if (count) count.textContent = q ? (marks.length ? tr("{0} of {1}", (((f.i % marks.length) + marks.length) % marks.length) + 1, marks.length) : tr('No matches')) : '';
  if (!marks.length) return;
  f.i = ((f.i % marks.length) + marks.length) % marks.length;
  const cur = marks[f.i];
  cur.classList.add('cur');
  if (scroll) cur.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/* Keyboard shortcuts. The same list drives the keys in the page, the app's
   menu bar (the Go side sends a 'shortcut' event for a menu click) and the
   ⌘/ sheet. A menu key equivalent can also reach the page as a keydown,
   so a shortcut that just ran ignores its echo. */

const SHORTCUTS = [
  { id: 'new', keys: '⌘N', what: tr('New helper'), match: (e) => e.key.toLowerCase() === 'n' && !e.shiftKey && !e.altKey },
  { id: 'settings', keys: '⌘,', what: tr('Settings'), match: (e) => e.key === ',' },
  { id: 'search', keys: '⌘K', what: tr('Search helpers and conversations'), match: (e) => e.key.toLowerCase() === 'k' },
  { id: 'find', keys: '⌘F', what: tr('Find in the conversation'), match: (e) => e.key.toLowerCase() === 'f' && !e.shiftKey },
  { id: 'prev', keys: '⌥⌘↑', what: tr('Previous helper'), match: (e) => e.altKey && e.key === 'ArrowUp' },
  { id: 'next', keys: '⌥⌘↓', what: tr('Next helper'), match: (e) => e.altKey && e.key === 'ArrowDown' },
  { id: 'needs', keys: '⌘J', what: tr('Next helper that needs you'), match: (e) => e.key.toLowerCase() === 'j' },
  { id: 'back', keys: tr('⌘[ or Esc'), what: tr('Back to the list'), match: (e) => e.key === '[' && !e.shiftKey && !e.altKey },
  { id: 'tab', keys: '⌘1–⌘6', what: tr('Chat, Changes, Files, Assistant, Shell, Monitoring'), match: (e) => /^Digit[1-6]$/.test(e.code) && !e.altKey && !e.shiftKey },
  { id: 'message', keys: '⌘L', what: tr('Go to the message box'), match: (e) => e.key.toLowerCase() === 'l' },
  { id: 'stop', keys: '⌘.', what: tr('Stop what the helper is doing'), match: (e) => e.key === '.' },
  { id: 'keys', keys: '⌘/', what: tr('Keyboard shortcuts'), match: (e) => e.key === '/' || e.key === '?' },
];
const MESSAGE_KEYS = [
  ['↩', tr('Send')], ['⇧↩', tr('New line')], ['⌥↩', tr('Send after this turn')], ['↑ / ↓', tr('Messages you sent before (in an empty box)')],
  [tr('Tab'), tr('Take the suggestion or slash command')], [tr('Esc'), tr('Close a dialog, or stop dictating')],
];

// One press can arrive twice, once from each side; only a repeat from the
// other side is an echo.
let lastShortcut = { id: '', from: '', at: 0 };
function runShortcut(id, arg, from) {
  const now = Date.now(), key = `${id}${arg ?? ''}`;
  if (lastShortcut.id === key && lastShortcut.from !== from && now - lastShortcut.at < 250) return;
  lastShortcut = { id: key, from, at: now };
  if (modals.some((d) => d.open) && id !== 'keys') return;
  const helpersView = () => { if (state.view !== 'helpers') { state.garden = null; setView('helpers'); } };
  // A key for the open helper (find, a tab, the message box) acts where it
  // can be seen: from the list it brings the helper back first, and with
  // no helper to bring back it does nothing.
  const onHelper = () => {
    if (state.view !== 'helpers' || !selectedRow()) return false;
    if (state.focus === 'item') return true;
    if (state.macSel) return false;
    showItem();
    renderPane();
    return true;
  };
  switch (id) {
    case 'new': openNew(); break;
    case 'settings': if (state.view !== 'settings' && state.view !== 'map') markFrom(); state.garden = null; setView('settings'); break;
    case 'search': helpersView(); $('#search').focus(); $('#search').select(); break;
    case 'find': if (onHelper()) { if (state.mode !== 'chat') tabTo(0); openFind(); } break;
    case 'prev': helpersView(); stepHelper(-1); break;
    case 'next': helpersView(); stepHelper(1); break;
    case 'needs': helpersView(); nextNeedsYou(); break;
    case 'back': if (canGoBack()) showList(); break;
    case 'tab': if (onHelper()) tabTo(Number(arg) - 1); break;
    case 'message': {
      if (!onHelper()) break;
      if (state.mode !== 'chat') tabTo(0);
      $('#pane-body .composer textarea')?.focus();
      break;
    }
    case 'stop': $('#pane-body .composer .stop')?.click(); break;
    case 'keys': shortcutSheet(); break;
  }
}
function tabTo(i) {
  const r = selectedRow();
  const m = MODE_ORDER[i];
  if (r && m && !modeOff(r, m)) switchMode(m);
}
function shortcutSheet() {
  const d = $('#keys-dialog');
  if (d.open) { dismiss(d); return; }
  const fill = (dl, pairs) => dl.replaceChildren(...pairs.flatMap(([k, what]) => [el('dt', '', k), el('dd', '', what)]));
  fill($('#keys-main'), SHORTCUTS.map((s) => [s.keys, s.what]));
  fill($('#keys-box'), MESSAGE_KEYS);
  openModal(d);
}
document.addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.isComposing) return;
  // A terminal that has focus keeps Ctrl for itself (Ctrl+C, Ctrl+L, …).
  if (e.ctrlKey && !e.metaKey && document.activeElement?.closest('.term-wrap')) return;
  const s = SHORTCUTS.find((x) => x.match(e));
  if (!s) return;
  e.preventDefault();
  runShortcut(s.id, s.id === 'tab' ? e.code.slice(5) : undefined, 'key');
});
EventsOn('shortcut', (id, arg) => runShortcut(id, arg, 'menu'));
// Esc on an open item goes back to the list. Dialogs, menus, the find
// bar and the composer take their Esc first.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || !canGoBack()) return;
  e.preventDefault();
  showList();
});

/* Files a helper showed you (show_user). They stay in the helper's pod;
   each is read once per session of the app and kept as a data URL, so the
   chat's re-renders don't fetch again. */

const shownCache = new Map();
const isImage = (type) => /^image\/(png|jpeg|gif|webp|svg\+xml|avif|bmp|x-icon|vnd\.microsoft\.icon)/.test(type || '');
const fileName = (p) => p.split('/').pop();
const sizeLabel = (n) => (n >= 1 << 20 ? tr("{0} MB", (n / (1 << 20)).toFixed(1)) : tr("{0} KB", Math.max(1, Math.round(n / 1024))));

function loadShown(r, file) {
  const k = `${r.key}/${r.name}|${file}`;
  let c = shownCache.get(k);
  if (c) return c;
  c = { state: 'loading' };
  shownCache.set(k, c);
  App.ReadShown(targetOf(r.key), r.name, file).then((f) => {
    Object.assign(c, { state: 'ok', type: f.type, size: f.size, url: `data:${f.type.split(';')[0]};base64,${f.data}` });
  }, (e) => {
    Object.assign(c, { state: 'error', error: friendly(e) });
    shownCache.delete(k); // try again on the next render
    shownCache.set(`${k}|failed`, c);
  }).finally(() => {
    for (const n of document.querySelectorAll('.shown')) if (n.dataset.k === k) n.replaceWith(shownEl(r, file));
  });
  return c;
}

// textOfData decodes a data: URL's base64 body as UTF-8.
function textOfData(url) {
  const b64 = url.slice(url.indexOf(',') + 1);
  return new TextDecoder().decode(Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)));
}

function saveShown(r, file) {
  return App.SaveShown(targetOf(r.key), r.name, file).then((dest) => { if (dest) toast(tr("Saved to {0}", dest.replace(/^\/Users\/[^/]+/, '~'))); }, (e) => toast(friendly(e), true));
}

function shownEl(r, file) {
  const k = `${r.key}/${r.name}|${file}`;
  const c = shownCache.get(k) || shownCache.get(`${k}|failed`) || loadShown(r, file);
  const box = el('div', 'shown');
  box.dataset.k = k;
  if (c.state === 'ok' && isImage(c.type)) {
    const img = el('img');
    img.src = c.url;
    img.alt = fileName(file);
    const b = el('button', 'shown-img');
    b.title = tr('Open');
    b.append(img);
    b.onclick = () => openViewer(r, file, c);
    box.append(b);
    return box;
  }
  const chip = el('div', 'shown-file');
  chip.append(el('span', 'shown-icon', (fileName(file).split('.').pop() || 'file').slice(0, 4)));
  const info = el('div', 'shown-info');
  info.append(el('b', '', fileName(file)), el('span', '',
    c.state === 'loading' ? tr('Loading…') : c.state === 'error' ? c.error : tr("{0} · {1}", sizeLabel(c.size), file)));
  chip.append(info);
  if (c.state === 'error') {
    const again = el('button', 'btn ghost', tr('Try again'));
    again.onclick = () => { shownCache.delete(`${k}|failed`); box.replaceWith(shownEl(r, file)); };
    chip.append(again);
  } else if (c.state === 'ok') {
    // Text and Markdown open in the viewer; anything else only saves.
    if (isText(c.type) || /\.(md|markdown|txt|csv|log)$/i.test(file)) {
      const open = el('button', 'btn ghost', tr('Open'));
      open.onclick = () => openViewer(r, file, { text: textOfData(c.url) });
      chip.append(open);
      chip.classList.add('openable');
      info.onclick = open.onclick;
    }
    const save = el('button', 'btn ghost', tr('Save…'));
    save.onclick = () => saveShown(r, file);
    chip.append(save);
  }
  box.append(chip);
  return box;
}

// openViewer shows an image (c.url) or a text file (c.text) full size.
function openViewer(r, file, c, save = () => saveShown(r, file)) {
  const d = $('#viewer');
  $('#viewer-name').textContent = fileName(file);
  const img = $('#viewer-img');
  const txt = $('#viewer-text');
  const md = $('#viewer-md');
  // Markdown reads rendered; other text as it is.
  const asMd = c.text != null && /\.(md|markdown)$/i.test(file);
  img.hidden = c.text != null;
  txt.hidden = c.text == null || asMd;
  md.hidden = !asMd;
  md.replaceChildren(...(asMd ? mdEl(c.text).childNodes : []));
  if (c.text != null) { txt.textContent = asMd ? '' : c.text; img.removeAttribute('src'); } else { img.src = c.url; img.alt = fileName(file); }
  $('#viewer-save').onclick = save;
  openModal(d);
}
$('#viewer-close').onclick = () => dismiss($('#viewer'));

function openQuestion() {
  // A permission prompt takes only its own choices: a typed message
  // waits in the inbox until the prompt is answered. A request draft
  // takes only its card's own buttons too: what you type to your helper
  // must never go to another person's helper as your reply.
  return [...state.convo].reverse().find((m) => m.question && m.open && !m.permission && !isDraft(m));
}

// Slash commands that make sense from here: their effect shows in the
// conversation (or starts a new one). Ones that open a menu in the CLI
// are left out; they belong in Terminal.
const SLASH = {
  claude: [
    ['/compact', 'Shorten the conversation to free up room'],
    ['/clear', 'Start a fresh conversation'],
    ['/model sonnet', 'Switch to Sonnet'],
    ['/model opus', 'Switch to Opus'],
    ['/effort high', 'Set how hard it thinks: low, medium, high, xhigh or max'],
    ['/review', 'Review the changes so far'],
    ['/init', 'Write a CLAUDE.md that explains the code'],
  ],
  codex: [
    ['/compact', 'Shorten the conversation to free up room'],
    ['/new', 'Start a fresh conversation'],
    ['/review', 'Review the changes so far'],
    ['/init', 'Write an AGENTS.md that explains the code'],
  ],
  gemini: [
    ['/compress', 'Shorten the conversation to free up room'],
    ['/clear', 'Start a fresh conversation'],
    ['/init', 'Write a GEMINI.md that explains the code'],
  ],
};

// Voice input. Speech turns into text in the message box as it's heard,
// after whatever was typed before. One dictation at a time, for the helper
// whose box started it; the box is looked up fresh, since a refresh
// redraws it.
const dict = { on: false, for: '', base: '' };
const dictBox = () => (dict.for && $(`.composer[data-for="${CSS.escape(dict.for)}"] textarea`)) || null;
function drawMic() {
  const b = dict.for && $(`.composer[data-for="${CSS.escape(dict.for)}"] .mic`);
  document.querySelectorAll('.composer .mic.on').forEach((m) => { if (m !== b || !dict.on) m.classList.remove('on'); });
  if (b && dict.on) b.classList.add('on');
}
function startDictation(r, ta) {
  if (dict.on) stopDictation();
  dict.on = true;
  dict.for = `${r.key}/${r.name}`;
  dict.base = ta.value && !/\s$/.test(ta.value) ? `${ta.value} ` : ta.value;
  drawMic();
  App.StartDictation();
}
function stopDictation() {
  if (!dict.on) return;
  dict.on = false;
  drawMic();
  App.StopDictation();
}
EventsOn('dictation', (d) => {
  const ta = dictBox();
  if (d.text && ta) {
    ta.value = dict.base + d.text;
    ta.oninput?.();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }
  if (!d.final) return;
  dict.on = false;
  drawMic();
  if (!d.error) return;
  if (d.error.startsWith('denied:')) {
    const which = d.error.slice(7);
    ask({
      title: which === 'mic' ? tr('Allow the microphone') : tr('Allow speech recognition'),
      body: tr("Voice input needs {0}, and macOS has it turned off for Tiny Systems. Turn it on in System Settings, then try again.", which === 'mic' ? tr('the microphone') : tr('speech recognition')),
      ok: tr('Open System Settings'), keep: tr('Not now'),
    }).then((yes) => { if (yes) App.OpenPrivacySettings(which); });
  } else toast(d.error, true);
});

// Drafts: what you typed for a helper waits for you when you come back,
// also after the app restarts. Pasted images are kept until you quit.
const drafts = (() => { try { return JSON.parse(localStorage.getItem('drafts') || '{}') || {}; } catch { return {}; } })();
const draftPics = new Map();
function saveDraft(key, text) {
  if (text) drafts[key] = text; else delete drafts[key];
  try { localStorage.setItem('drafts', JSON.stringify(drafts)); } catch { /* private window */ }
}

// Sent messages, newest last, per helper: ↑ in an empty box brings them
// back, as in a terminal.
const HISTORY_MAX = 50;
const sentLog = (() => { try { return JSON.parse(localStorage.getItem('sent') || '{}') || {}; } catch { return {}; } })();
function logSent(key, text) {
  const list = (sentLog[key] || []).filter((t) => t !== text);
  list.push(text);
  sentLog[key] = list.slice(-HISTORY_MAX);
  try { localStorage.setItem('sent', JSON.stringify(sentLog)); } catch { /* private window */ }
}

function composer(r) {
  if (r.headless) {
    const note = el('div', 'composer run-once-note');
    const done = r.kind === 'done' || r.kind === 'fail';
    note.append(el('span', '', done ? tr('Ran once (claude -p): this is what it did. It takes no messages.') : tr('Runs once (claude -p): it finishes on its own and takes no messages.')));
    return note;
  }
  const c = el('div', 'composer');
  const key = `${r.key}/${r.name}`;
  c.dataset.for = key;
  const inner = el('div', 'composer-inner');
  const ta = el('textarea');
  ta.rows = 1;
  ta.placeholder = tr("Message {0}{1}", helperName(r.name), r.kind === 'grow' ? tr(' (it reads this after the current step)') : '');
  const send = el('button', 'send');
  send.setAttribute('aria-label', tr('Send'));
  send.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  send.disabled = true;
  // While it works, a message can wait for the turn to end instead.
  const working = r.kind === 'grow' && !r.paused && !r.command;
  const later = el('button', 'later', tr('After this turn'));
  later.title = tr('Send when it finishes what it is doing (⌥↩)');
  later.hidden = !working;
  later.disabled = true;

  // Images pasted into the box wait here as thumbnails until Send. Each
  // remembers its upload, so a retry after a failed send skips it.
  const pics = draftPics.get(key) || [];
  draftPics.set(key, pics);
  const tray = el('div', 'pics');
  tray.hidden = true;
  const drawPics = () => {
    tray.replaceChildren(...pics.map((p, i) => {
      const t = el('div', 'pic');
      const img = el('img'); img.src = p.url; img.alt = tr('Pasted image');
      const x = el('button', 'pic-x', '×');
      x.setAttribute('aria-label', tr('Remove image'));
      x.onclick = () => { pics.splice(i, 1); drawPics(); sync(); };
      t.append(img, x);
      return t;
    }));
    tray.hidden = !pics.length;
  };
  const sync = () => { send.disabled = !ta.value.trim() && !pics.length; later.disabled = send.disabled; };
  ta.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData?.items || [])].filter((it) => it.kind === 'file' && it.type.startsWith('image/')).map((it) => it.getAsFile()).filter(Boolean);
    if (!files.length) return;
    e.preventDefault();
    for (const f of files) {
      const rd = new FileReader();
      rd.onload = () => { pics.push({ name: f.name || 'image.png', url: rd.result, data: String(rd.result).split(',')[1] }); drawPics(); sync(); };
      rd.readAsDataURL(f);
    }
  });

  // Slash commands: suggestions while the box holds just a command.
  const menu = el('div', 'slash');
  menu.hidden = true;
  let pick = 0, shown = [];
  const agent = (state.trx.for === `${r.key}/${r.name}` && state.trx.agent) || 'claude';
  const drawMenu = () => {
    const v = ta.value;
    shown = /^\/\S*( \S*)?$/.test(v) && !v.includes('\n') ? SLASH[agent].filter(([cmd]) => cmd.startsWith(v.trim()) && cmd !== v.trim()) : [];
    pick = Math.min(pick, Math.max(0, shown.length - 1));
    menu.replaceChildren(...shown.map(([cmd, what], i) => {
      const b = el('button', 'slash-i' + (i === pick ? ' on' : ''));
      b.append(el('b', '', cmd), el('span', '', what));
      b.onmousedown = (e) => { e.preventDefault(); choose(i); };
      return b;
    }));
    menu.hidden = !shown.length;
  };
  const choose = (i) => { ta.value = shown[i][0]; menu.hidden = true; sync(); ta.focus(); };

  // ↑/↓ walk through what was sent before; past the newest is your draft.
  let back = -1, held = '';
  ta.oninput = () => {
    sync();
    saveDraft(key, ta.value);
    back = -1;
    if (chip) chip.hidden = !suggestionFor(r) || !!ta.value;
    // Growing the box to fit briefly collapses it, which would drag the
    // conversation's scroll position up: put it back where it was.
    const chat = c.parentElement?.querySelector('.chat');
    const top = chat?.scrollTop ?? 0;
    const atEnd = chat ? chat.scrollHeight - top - chat.clientHeight < 60 : false;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 160)}px`;
    if (chat) chat.scrollTop = atEnd ? chat.scrollHeight : top;
    drawMenu();
  };
  let busy = false;
  const go = async (queue = false) => {
    if (busy) return; // Enter pressed again while the first send is out
    if (dict.on && dict.for === c.dataset.for) stopDictation();
    const typed = ta.value.trim();
    let v = typed;
    if (!v && !pics.length) return;
    busy = true;
    send.disabled = true;
    later.disabled = true;
    const q = queue ? null : openQuestion();
    try {
      if (pics.length) {
        const t = targetOf(r.key);
        for (const p of pics) if (!p.path) p.path = await App.AttachImage(t, r.name, p.name, p.data);
        const paths = pics.map((p) => p.path);
        v = tr("{0}\n\n{1}", v || tr('Take a look at this.'), paths.map((p) => `[Attached image: ${p}]`).join('\n'));
      }
      if (q) await App.Answer(targetOf(r.key), { name: q.question, session: r.name, text: q.text, idle: !!q.idle }, v);
      else if (queue) {
        const now = await App.QueueMessage(targetOf(r.key), r.name, v);
        toast(now
          ? tr("Sent at once: {0} runs an older tiny that can't hold a message for later.", gardenName(targetOf(r.key)))
          : tr("Queued. {0} gets it when it finishes its turn.", helperName(r.name)));
      } else await App.SendMessage(targetOf(r.key), r.name, v);
      if (r.paused) toast(tr("Delivered. {0} reads it when you resume it.", helperName(r.name)));
      else if (r.asleep) toast(tr("Delivered. {0} is waking up to read it (about a minute).", helperName(r.name)));
      if (typed) logSent(key, typed);
      ta.value = '';
      saveDraft(key, '');
      back = -1;
      ta.style.height = 'auto';
      pics.length = 0;
      drawPics();
      menu.hidden = true;
      await refresh();
    } catch (e) {
      toast(friendly(e), true);
    }
    busy = false;
    sync();
  };
  send.onclick = () => go();
  later.onclick = () => go(true);
  const recall = (i) => {
    const list = sentLog[key] || [];
    if (back === -1) held = ta.value;
    back = i;
    ta.value = i === -1 ? held : list[list.length - 1 - i];
    sync();
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 160)}px`;
    ta.setSelectionRange(ta.value.length, ta.value.length);
  };
  ta.onkeydown = (e) => {
    // Enter that confirms a word in a Japanese, Chinese or Korean input
    // method belongs to the input method, not to Send.
    if (e.isComposing || e.keyCode === 229) return;
    if (!menu.hidden && shown.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); pick = (pick + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length; drawMenu(); return; }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && shown[pick][0].startsWith(ta.value.trim()) && shown[pick][0] !== ta.value.trim())) { e.preventDefault(); choose(pick); return; }
      if (e.key === 'Escape') { e.preventDefault(); menu.hidden = true; return; }
    }
    if (e.key === 'Escape' && dict.on && dict.for === c.dataset.for) { e.preventDefault(); stopDictation(); return; }
    if (e.key === 'Tab' && !e.shiftKey && !ta.value && sug) { e.preventDefault(); useSug(); return; }
    const plain = !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey;
    const list = sentLog[key] || [];
    const firstLine = !ta.value.slice(0, ta.selectionStart).includes('\n');
    const lastLine = !ta.value.slice(ta.selectionEnd).includes('\n');
    if (plain && e.key === 'ArrowUp' && (!ta.value || (back !== -1 && firstLine)) && back < list.length - 1) { e.preventDefault(); recall(back + 1); return; }
    if (plain && e.key === 'ArrowDown' && back !== -1 && lastLine) { e.preventDefault(); recall(back - 1); return; }
    if (e.key === 'Enter' && e.altKey && working) { e.preventDefault(); go(true); return; }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); }
  };
  ta.onblur = () => { setTimeout(() => { menu.hidden = true; }, 100); };

  const attach = el('button', 'attach');
  attach.setAttribute('aria-label', tr('Send files'));
  attach.title = tr('Send files (or drop them here). Paste an image to add it to your message.');
  attach.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M20 11.5 12.6 19a5 5 0 0 1-7.1-7.1l7.8-7.8a3.3 3.3 0 0 1 4.7 4.7l-7.6 7.6a1.7 1.7 0 0 1-2.4-2.4l7-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  attach.onclick = () => upload(r, null);
  inner.prepend(attach);
  inner.append(ta);
  // Stop: while it works, end the current step the way Esc does in the CLI.
  // Only while it works: a helper waiting for you has nothing to stop.
  if (r.kind === 'grow' && r.attachable) {
    const stop = el('button', 'stop');
    stop.setAttribute('aria-label', tr('Stop'));
    stop.title = tr('Stop what it’s doing (like Esc). It keeps the conversation and waits for you.');
    stop.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/></svg>';
    stop.onclick = async () => {
      stop.disabled = true;
      try { await App.Interrupt(targetOf(r.key), r.name); toast(tr("{0} stopped. It’s waiting for your next message.", helperName(r.name))); await refresh(); } catch (e) { toast(friendly(e), true); stop.disabled = false; }
    };
    inner.append(stop);
  }
  // Voice input: click to talk, click again (or Esc) to stop.
  const mic = el('button', 'mic');
  mic.type = 'button';
  mic.setAttribute('aria-label', tr('Voice input'));
  mic.title = tr('Speak your message; click again or press Esc to stop. macOS turns it into text, on this Mac where your language allows.');
  mic.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  mic.onclick = () => { if (dict.on && dict.for === c.dataset.for) stopDictation(); else { startDictation(r, ta); ta.focus(); } };
  if (dict.on && dict.for === c.dataset.for) mic.classList.add('on');
  inner.append(mic, later, send);
  // What the helper suggests saying next: one click or Tab puts it in.
  // It can arrive after the box is drawn (a helper shows at once and
  // loads behind), so redraws fill it in through setSuggestion.
  let sug = '';
  const chip = el('button', 'suggest');
  chip.type = 'button';
  c.setSuggestion = (text) => {
    if (text === sug && chip.childElementCount) return;
    sug = text || '';
    chip.replaceChildren();
    if (sug) {
      chip.append(el('span', 'suggest-k', tr('Suggested')), el('span', 'suggest-t', sug), el('kbd', '', tr('Tab')));
      chip.title = tr("{0} suggests this. Click or press Tab to put it in the box.", helperName(r.name));
    }
    chip.hidden = !sug || !!ta.value;
  };
  c.setSuggestion(suggestionFor(r));
  const useSug = () => { ta.value = sug; chip.hidden = true; ta.oninput(); ta.focus(); ta.setSelectionRange(sug.length, sug.length); };
  chip.onclick = useSug;
  c.append(menu, tray, chip, inner);
  // Back to this helper: its draft and pasted images are where you left them.
  const draft = drafts[key] || '';
  if (draft || pics.length) {
    ta.value = draft;
    chip.hidden = !sug || !!ta.value;
    drawPics();
    sync();
    requestAnimationFrame(() => { ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight, 160)}px`; });
  }
  return c;
}

async function answer(r, m, value) {
  try {
    await App.Answer(targetOf(r.key), { name: m.question, session: r.name, text: m.text, idle: !!m.idle }, value);
    toast(tr('Sent'));
    await refresh();
  } catch (e) { toast(friendly(e), true); }
}

function confirmRemove(r) {
  ask({ title: tr("Remove {0}?", helperName(r.name)), body: tr('It stops, and its files and conversation are deleted. This can’t be undone.'), ok: tr('Remove') }).then((yes) => {
    if (!yes) return;
    closeTerminal();
    state.sel = null;
    run(tr("{0} removed", helperName(r.name)), () => App.Delete(targetOf(r.key), r.name), null, tr("Removing {0}", helperName(r.name)));
  });
}

// Deleting a garden on this Mac deletes its virtual machine: every helper,
// workspace and conversation in it. A garden elsewhere is only removed
// from this app (and tiny's profiles); its helpers keep running there.
async function deleteGarden(g, f, btn) {
  const t = g.target, name = gardenName(t);
  const n = (f?.rows || []).length;
  const helpers = tr("{0} {1}", n, pl(n, 'helper', 'helpers'));
  const yes = g.local
    ? await ask({
      title: tr("Delete {0}?", name),
      body: tr("This deletes the greenhouse’s virtual machine on this Mac, with {0} files and conversations. Work not pulled or pushed is lost. This can’t be undone.", n ? helpers + tr(', their') : 'all'),
      ok: tr('Delete greenhouse'), type: name,
    })
    : await ask({
      title: tr("Remove {0} from this app?", name),
      body: tr("Nothing is deleted on {0}: {1}you can add it again later. It also leaves tiny’s list of greenhouses on this Mac.", tr(g.where || '') || tr('that computer'), n ? tr("its {0} keep running there, and ", helpers) : ''),
      ok: tr('Remove'),
    });
  if (!yes) return;
  run(g.local ? tr("{0} deleted", name) : tr("{0} removed", name), async () => {
    await App.DeleteGarden(t, g.local);
    state.garden = null;
    if (state.sel?.key === keyOf(t)) state.sel = null;
    delete state.fleets[keyOf(t)];
    await reloadTargets();
  }, btn, g.local ? tr('Deleting…') : tr('Removing…'));
}

/* Permission requests: a helper asked to do something with your access
   (open a port, start another helper). The card says what, in words, and
   Allow carries it out as you. */

// Every parameter Allow will use is shown, by name: the card is the only
// place you see what you're authorizing. A custom container image or user
// gets a warning; parameters the app doesn't know are shown as they are.
const ACTION_LABELS = {
  exposePort: { title: (p) => tr("Open port {0}", p.port || '?'), fields: { port: tr('Port'), name: 'Name', pod: tr('Where it runs'), session: tr('Helper') } },
  createSession: { title: () => tr('Start another helper'), fields: { task: tr('Task'), repo: tr('Code'), image: tr('Container image'), cpu: 'CPUs', memory: tr('Memory'), user: tr('Runs as user'), name: 'Name' } },
  enableFeature: { title: (p) => tr("Turn on {0}", p.feature || tr('a feature')), fields: { feature: tr('Feature') } },
};

function actionDetails(a) {
  // Own properties only: a parameter named "constructor" or "toString"
  // must show like any other, not vanish into Object.prototype.
  const kind = Object.hasOwn(ACTION_LABELS, a.type) ? ACTION_LABELS[a.type] : null;
  const p = a.params || {};
  const rows = [];
  const warn = [];
  const known = kind?.fields || {};
  const isKnown = (k) => Object.hasOwn(known, k);
  for (const k of [...Object.keys(known), ...Object.keys(p).filter((k) => !isKnown(k)).sort()]) {
    if (!Object.hasOwn(p, k) || p[k] == null || p[k] === '') continue;
    const v = p[k];
    if (typeof v !== 'string') warn.push(tr("“{0}” isn’t plain text; it’s shown as sent.", k));
    rows.push([isKnown(k) ? known[k] : k, typeof v === 'string' ? v : JSON.stringify(v, null, 2)]);
  }
  if (a.type === 'createSession' && p.image) warn.push(tr('It asks for its own container image, not the greenhouse’s default.'));
  if (a.type === 'createSession' && p.user) warn.push(tr("It asks to run as user {0}.", p.user));
  if (!kind) warn.push(tr("The app doesn’t know “{0}” requests; read the details before allowing.", a.type));
  return { title: kind ? kind.title(p) : a.type, rows, warn };
}

function actionCard(r, m) {
  const { title: what, rows, warn } = actionDetails(m.action);
  const card = el('div', 'ask-card action' + (m.open ? '' : ' answered'));
  card.append(el('b', 'act-what', what));
  if (rows.length) {
    const dl = el('dl', 'act-params');
    for (const [k, v] of rows) dl.append(el('dt', '', k), el('dd', '', v));
    card.append(dl);
  }
  for (const w of warn) card.append(el('div', 'act-warn', w));
  if (m.open) {
    const opts = el('div', 'opts');
    const allow = el('button', 'btn small allow', tr('Allow'));
    allow.onclick = () => answer(r, m, 'allow');
    const deny = el('button', 'btn small', tr('Deny'));
    deny.onclick = () => answer(r, m, 'deny');
    allow.dataset.act = deny.dataset.act = `answer:${m.question}`;
    opts.append(allow, deny);
    card.append(opts);
  } else {
    const a = el('div', 'answer');
    const allowed = /^(allow|yes)$/i.test(m.answer || '');
    a.append(allowed ? tr('You allowed it') : m.answer ? tr('You denied it') : tr('No longer waiting'));
    const res = m.action.result || '';
    if (allowed && res) {
      a.append(': ');
      if (/^https?:\/\//.test(res)) {
        const link = el('button', 'linkish', res);
        link.onclick = () => BrowserOpenURL(res);
        a.append(link);
      } else a.append(res);
    }
    card.append(a);
  }
  return card;
}

/* Requests: a thread between two helpers of different people (a bug, a
   feature, a question). Nothing a helper writes goes to the other side
   until its person approves the draft card: a draft's label sends that
   draft, Edit… sends your own words, Don't send sends nothing. The card's
   options are read from the draft's structure (each option's label,
   intent, text and link), never out of the question's flat text. */

const DONT_SEND = tr("Don't send"); // the answer tiny reads as "send nothing"
const RQ_STATES = ['open', 'proposed', 'agreed', 'building', 'delivered', 'closed'];
const RQ_OLD = /predates requests|no matches for kind|could not find the requested resource/i;
function isDraft(m) { return m?.action?.type === 'sendRequest'; }
// needsYou: a helper with a card waiting on you. A parked request draft
// counts though its helper still shows as working (plantKind), so every
// count (Dock, greenhouse bar, title, notifications) agrees with its row.
function needsYou(r) { return (r.kind || plantKind(r)) === 'ask' || isDraft(r.question); }
// rowNeedsYou is needsYou for a list row: a run row by its state.
function rowNeedsYou(r) { return r.kind === 'run' ? !!r.needs : needsYou(r); }

// loadRequests reads a greenhouse's requests: at most every 10 s in the
// background (for the greenhouse bar's count), on every refresh while the Requests
// page is open, and at once when forced (after an answer). A forced read
// while one is under way reads again after it: the one under way started
// before the answer and can't show it.
function loadRequests(t, force = false) {
  const key = keyOf(t);
  const was = state.requests[key];
  if (was?.reading && force) return (was.again ||= was.reading.then(() => loadRequests(t, true)));
  if (was?.reading) return was.reading;
  if (!force && state.view !== 'requests' && was && Date.now() - was.at < 10000) return Promise.resolve();
  const reading = App.Requests(t).then((list) => {
    state.requests[key] = { list: list || [], at: Date.now() };
  }).catch((e) => {
    // A runtime from before requests has no Request kind: that's a
    // greenhouse to update, not an error.
    if (RQ_OLD.test(String(e))) state.requests[key] = { list: [], old: true, at: Date.now() };
    else state.requests[key] = { list: was?.list || [], err: friendly(e), at: Date.now() };
  }).finally(() => {
    renderRequestsBadge();
    if (state.view === 'requests') renderRequests();
  });
  state.requests[key] = { ...(was || { list: [], at: 0 }), reading };
  return reading;
}

const requestsOf = (key) => state.requests[key]?.list || [];
const requestByName = (key, name) => (name ? requestsOf(key).find((v) => v.Name === name) : null);

function renderRequestsBadge() {
  const n = state.targets.reduce((sum, t) => sum + requestsOf(keyOf(t)).filter((v) => v.WaitsForMe).length, 0);
  const btn = $('.top-btn[data-view=requests]');
  if (!btn) return;
  const b = $('#rq-badge');
  b.hidden = !n;
  b.textContent = String(n);
  const label = n ? tr("Requests, {0} {1} for you", n, pl(n, 'waits', 'wait')) : tr('Requests');
  btn.setAttribute('aria-label', label);
  setTitle(btn, label);
}

// partyName is a side of a request as people say it: whose helper, which.
function partyName(p) {
  if (!p) return '';
  const who = p.session ? helperName(p.session) : '';
  return [personName(p.owner), who].filter(Boolean).join(' · ');
}

// personName says who a greenhouse account is in plain words: a member by
// the name their key was given, anyone else as the owner.
function personName(owner) {
  if (!owner) return '';
  const m = /^system:serviceaccount:[^:]+:tiny-member-(.+)$/.exec(owner);
  if (m) return m[1];
  if (/^system:/.test(owner) || /^(kubernetes-admin|admin|default)$/.test(owner)) return tr('owner');
  return owner;
}
const otherSide = (v) => (v.MySide === 'to' ? v.From : v.To);
const mySide = (v) => (v.MySide === 'to' ? v.To : v.From);

function stateChip(st) {
  // A state from a newer greenhouse shows as its own word, uncoloured.
  const s = RQ_STATES.includes(st) ? st : 'other';
  return el('span', `rq-state rq-${s}`, st || 'open');
}

// The list: requests still going first, the ones waiting for you first
// among them; closed ones after. Newest activity first otherwise.
function sortedRequests() {
  const all = [];
  for (const t of state.targets) for (const v of requestsOf(keyOf(t))) all.push({ key: keyOf(t), v });
  const rank = ({ v }) => (v.State === 'closed' ? 2 : v.WaitsForMe ? 0 : 1);
  return all.sort((a, b) => rank(a) - rank(b) || String(b.v.Updated).localeCompare(String(a.v.Updated)));
}

function requestRow(key, v) {
  const b = el('button', 'rq-row' + (v.State === 'closed' ? ' closed' : ''));
  b.dataset.act = `rq:${key}/${v.Name}`;
  b.setAttribute('aria-current', String(state.rqSel?.key === key && state.rqSel?.name === v.Name));
  const top = el('div', 'rq-row-top');
  top.append(el('span', 'rq-row-title', v.Title || v.Name));
  if (v.WaitsForMe) {
    const dot = el('span', 'rq-dot');
    dot.title = tr('Waits for you');
    dot.setAttribute('aria-label', tr('Waits for you'));
    top.append(dot);
  }
  const meta = el('div', 'rq-row-meta');
  meta.append(el('span', 'rq-kind', v.Kind || 'request'), el('span', 'rq-other', partyName(otherSide(v))), stateChip(v.State));
  b.append(top, meta);
  b.onclick = () => openRequest(key, v.Name);
  return b;
}

// openRequest shows a request at once from the list and reads it again,
// so the thread is current; the row says it's reading meanwhile.
async function openRequest(key, name) {
  state.rqSel = { key, name };
  renderRequests();
  const t = targetOf(key);
  try {
    const v = await App.Request(t, name);
    const e = state.requests[key];
    if (e && v) {
      const i = e.list.findIndex((x) => x.Name === name);
      if (i >= 0) e.list[i] = v; else e.list.unshift(v);
    }
  } catch (err) { toast(friendly(err), true); }
  renderRequests();
}

function renderRequests() {
  if (state.view !== 'requests') return;
  const page = $('#rq');
  const head = el('header', 'gv-head rq-top');
  const hd = el('div');
  hd.append(el('h1', '', tr('Requests')), el('p', '', tr('Threads between your helpers and other people’s. Nothing reaches the other side until you approve its card.')));
  head.append(hd);
  const loaded = state.targets.some((t) => state.requests[keyOf(t)]?.at);
  if (!loaded) { page.replaceChildren(head, pageLoading(tr('Reading requests…'))); return; }
  const all = sortedRequests();
  if (state.rqSel && !requestByName(state.rqSel.key, state.rqSel.name)) state.rqSel = null;
  if (!state.rqSel) { const first = all.find((x) => x.v.WaitsForMe) || all[0]; if (first) state.rqSel = { key: first.key, name: first.v.Name }; }
  const list = el('div', 'rq-list');
  list.setAttribute('role', 'list');
  for (const { key, v } of all) list.append(requestRow(key, v));
  for (const t of state.targets) {
    const e = state.requests[keyOf(t)];
    if (e?.err) list.append(el('p', 'rq-note', tr("{0}: couldn’t read its requests ({1}).", gardenName(t), e.err)));
    if (e?.old) { const p = el('p', 'rq-note'); p.append(el('b', '', gardenName(t)), tr(' This greenhouse’s runtime predates requests — update its runtime.')); list.append(p); }
  }
  if (!all.length && !state.targets.some((t) => state.requests[keyOf(t)]?.old)) list.append(el('p', 'rq-note', tr('No requests yet. Open a helper for collaboration from its … menu, and other people’s helpers can ask it for things. Your helpers’ requests wait here as cards for you to approve.')));
  const pane = el('div', 'rq-thread');
  const sel = state.rqSel && requestByName(state.rqSel.key, state.rqSel.name);
  if (sel) pane.append(...requestEl(state.rqSel.key, sel));
  else pane.append(el('p', 'rq-note', all.length ? tr('Pick a request to read its thread.') : ''));
  const grid = el('div', 'rq-grid' + (all.length ? '' : ' empty'));
  // With no requests there is no thread to show: the note takes the row
  // and no empty box stands beside it.
  if (all.length) grid.append(list, pane); else grid.append(list);
  // A refresh redraws the page: the reader keeps their place in the list
  // and, on the same request, in its thread.
  const was = { list: page.querySelector('.rq-list')?.scrollTop || 0, thread: page.querySelector('.rq-thread')?.scrollTop || 0, sel: page.dataset.sel };
  const now = state.rqSel ? `${state.rqSel.key}/${state.rqSel.name}` : '';
  page.replaceChildren(head, grid);
  page.dataset.sel = now;
  list.scrollTop = was.list;
  if (was.sel === now) pane.scrollTop = was.thread;
}

function requestEl(key, v) {
  const out = [];
  const head = el('div', 'rq-head');
  head.append(el('h2', 'rq-title', v.Title || v.Name));
  const meta = el('div', 'rq-meta');
  meta.append(stateChip(v.State), el('span', 'rq-kind', v.Kind || 'request'), el('span', '', tr("with {0}", partyName(otherSide(v)) || tr('another helper'))));
  if (v.State === 'closed' && v.Resolution) meta.append(el('span', 'rq-res', v.Resolution));
  head.append(meta);
  out.push(head);
  if (v.Plan) {
    const p = el('div', 'rq-plan');
    p.append(el('b', '', tr('Plan')), el('div', '', v.Plan));
    out.push(p);
  }
  if (v.Delivered || v.State === 'delivered') {
    const d = el('div', 'rq-deliv');
    d.append(el('b', '', tr('Delivered')));
    if (v.Delivered) d.append(el('div', '', v.Delivered));
    const link = [...(v.Messages || [])].reverse().find((m) => m.intent === 'deliver' && m.link)?.link;
    if (link) d.append(linkButton(link));
    out.push(d);
  }
  if (v.HandledIn) out.push(el('p', 'rq-note', tr("Handled in another request: {0}.", requestByName(key, v.HandledIn)?.Title || v.HandledIn)));
  const msgs = el('div', 'rq-msgs');
  for (const m of v.Messages || []) msgs.append(requestMsg(v, m));
  if (!(v.Messages || []).length) msgs.append(el('p', 'rq-note', tr('No messages yet.')));
  out.push(msgs);
  for (const d of v.Drafts || []) out.push(pendingDraft(key, v, d));
  return out;
}

function requestMsg(v, m) {
  const mine = m.side === v.MySide;
  const box = el('div', `rq-msg${mine ? ' mine' : ''}`);
  const top = el('div', 'rq-msg-top');
  top.append(el('b', '', partyName(m.side === 'to' ? v.To : v.From) || m.side), el('span', 'rq-intent', m.intent));
  if (m.at) top.append(el('span', 'rq-time', clock(m.at)));
  box.append(top, tooNew(m) ? newerEl(m.text) : el('div', 'rq-msg-text', m.text));
  if (m.link) box.append(linkButton(m.link));
  if (m.approvedBy) box.append(el('div', 'rq-approved', tr("approved by {0}{1}", personName(m.approvedBy), m.chosen === 'edited' ? tr(', in their own words') : '')));
  return box;
}

// webURL is url when it is an absolute http(s) address, else ''. A link
// comes from another person's helper: anything else (file:, javascript:,
// an app's own scheme) is shown as text and never opened.
function webURL(url) {
  try { const u = new URL(url); return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : ''; } catch { return ''; }
}

function linkButton(url) {
  if (!webURL(url)) return el('span', 'rq-link plain', url);
  const b = el('button', 'linkish rq-link', url);
  b.type = 'button';
  b.onclick = () => BrowserOpenURL(webURL(url));
  return b;
}

// pendingDraft is a draft waiting for you on a request: the card its
// helper raised, from the helper's own question when the fleet has it.
function pendingDraft(key, v, d) {
  const row = (state.fleets[key]?.rows || []).find((r) => r.name === d.Session);
  const q = row?.question;
  const r = { ...(row || { name: d.Session }), key };
  if (q && q.name === d.Question && q.request) return draftCard(r, { question: q.name, text: q.text, open: true }, q.request);
  // The fleet hasn't caught up: what the request says of the draft.
  const req = { request: v.Name, title: v.Title, suggested: d.Suggested, drafts: [{ label: d.Suggested, intent: d.Intent, text: d.Text }] };
  return draftCard(r, { question: d.Question, text: d.Text, open: true }, req);
}

// draftCard is a helper's draft as a card: each option with its full
// text, the suggested one first; Edit… and Don't send. At most four.
function draftCard(r, m, req) {
  req = req || { drafts: [] };
  const drafts = [...(req.drafts || [])].sort((a, b) => (b.label === req.suggested) - (a.label === req.suggested)).slice(0, 4);
  const known = requestByName(r.key, req.request);
  const card = el('div', 'ask-card draft' + (m.open ? '' : ' answered'));
  const head = el('div', 'draft-head');
  const toRow = req.to && (state.fleets[r.key]?.rows || []).find((x) => x.name === req.to);
  const to = known ? partyName(otherSide(known)) : req.to ? partyName({ owner: toRow?.owner, session: req.to }) : '';
  const title = known?.Title || req.title || '';
  head.append(el('b', '', req.request ? tr('Reply') : tr('New request')));
  if (to) head.append(el('span', '', tr(" to {0}", to)));
  if (title) head.append(el('span', 'draft-on', tr(" on “{0}”", title)));
  if (known) head.append(stateChip(known.State));
  card.append(head);
  // What the other side said last, so a reply is never to something unseen.
  const theirs = known && [...(known.Messages || [])].reverse().find((x) => x.side !== known.MySide);
  if (theirs && m.open) {
    const last = el('div', 'draft-last');
    last.append(el('b', '', tr("{0}{1}: ", partyName(theirs.side === 'to' ? known.To : known.From) || tr('They'), theirs.intent ? ` (${theirs.intent})` : '')), theirs.text || '');
    last.title = theirs.text || '';
    card.append(last);
  }
  if (!m.open) {
    const a = el('div', 'answer');
    if (m.answer === DONT_SEND) a.append(tr('You didn’t send it'));
    else if (drafts.some((d) => d.label === m.answer)) a.append(tr('You sent '), el('b', '', m.answer));
    else if (m.answer) a.append(tr('You sent your own words'));
    else a.append(tr('No longer waiting'));
    card.append(a);
    return card;
  }
  card.append(el('div', 'draft-lead', tr("{0} wrote this for you to approve. Nothing is sent until you pick.", helperName(r.name))));
  for (const d of drafts) {
    const opt = el('div', 'draft-opt');
    const top = el('div', 'draft-top');
    // The button says what it does: sends this option.
    const b = el('button', 'btn small', tr('Send “{0}”', d.label));
    b.dataset.act = `answer:${m.question}`;
    b.onclick = () => answerDraft(r, m, d.label);
    top.append(b);
    if (d.label === req.suggested) top.append(el('span', 'draft-sug', tr('suggested')));
    if (d.intent) top.append(el('span', 'rq-intent', d.intent));
    opt.append(top, el('div', 'draft-text', d.text || ''));
    if (d.link) opt.append(linkButton(d.link));
    card.append(opt);
  }
  const acts = el('div', 'opts');
  const edit = el('button', 'btn small', tr('Edit…'));
  edit.onclick = () => editDraftDialog(r, m, req, drafts);
  const no = el('button', 'btn small ghost', tr('Don’t send'));
  no.dataset.act = `answer:${m.question}`;
  no.onclick = () => answerDraft(r, m, DONT_SEND);
  acts.append(edit, no);
  card.append(acts);
  return card;
}

async function answerDraft(r, m, value) {
  const t = targetOf(r.key);
  try {
    await App.Answer(t, { name: m.question, session: r.name, text: m.text, idle: false }, value);
    toast(value === DONT_SEND ? tr('Not sent') : tr('Sent'));
    await Promise.all([refresh(), loadRequests(t, true)]);
  } catch (e) { toast(friendly(e), true); }
}

// editDraftDialog sends your own words in place of the suggested draft,
// with its intent and link. Words that are an option's name would be read
// as that option, so they're refused.
function editDraftDialog(r, m, req, drafts) {
  const sug = drafts.find((d) => d.label === req.suggested) || drafts[0];
  const form = el('form');
  form.style.cssText = 'padding:0;display:flex;flex-direction:column;gap:13px';
  const l = el('label', 'field');
  const ta = el('textarea');
  ta.name = 'text';
  ta.rows = 6;
  ta.maxLength = 4000;
  ta.spellcheck = true;
  ta.value = sug?.text || '';
  l.append(tr('Your message'), ta);
  form.append(l, el('p', 'hint', sug
    ? tr("Sent as {0}’s “{1}”{2}{3}, in your words.", helperName(r.name), sug.label, sug.intent ? ` (${sug.intent})` : '', sug.link ? tr(', with its link') : '')
    : tr('Sent in your words.')));
  const go = el('button', 'btn primary', tr('Send'));
  go.type = 'submit';
  form.append(actionsRow(wbtn(tr('Cancel'), 'ghost', () => dismiss($('#wizard'))), go));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const v = ta.value.trim();
    if (!v) { toast(tr('Write something to send, or choose Don’t send'), true); return; }
    const reserved = [DONT_SEND, 'allow', 'yes', 'deny', ...drafts.map((d) => d.label)];
    if (reserved.some((w) => w.toLowerCase() === v.toLowerCase())) { toast(tr("“{0}” is the name of a choice: pick it on the card instead", v), true); return; }
    const t = targetOf(r.key);
    try {
      await App.Answer(t, { name: m.question, session: r.name, text: m.text, idle: false }, v);
      $('#wizard').close();
      toast(tr('Sent'));
      await Promise.all([refresh(), loadRequests(t, true)]);
    } catch (err) { toast(friendly(err), true); }
  };
  wizard(el('h2', '', tr('Send in your words')), form);
  ta.focus();
}

/* Collaboration: a helper open to requests from other people's helpers,
   with a line saying what it can be asked for. */

function collabMark(r) {
  const s = el('span', 'collab-mark');
  const label = r.about ? tr("Open for collaboration: {0}", r.about) : tr('Open for collaboration');
  s.title = label;
  s.setAttribute('aria-label', label);
  s.innerHTML = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><circle cx="6" cy="8" r="3.6" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="10" cy="8" r="3.6" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
  return s;
}

function collabDialog(r) {
  const t = targetOf(r.key);
  const form = el('form');
  form.style.cssText = 'padding:0;display:flex;flex-direction:column;gap:13px';
  const l = el('label', 'field');
  const ta = el('textarea');
  ta.name = 'about';
  ta.rows = 3;
  ta.maxLength = 200; // tiny's limit
  ta.spellcheck = true;
  ta.value = r.about || r.title || '';
  l.append(tr('What can it help with?'), ta);
  form.append(el('p', 'hint', tr('Other people’s helpers in this greenhouse can then send it bug reports, feature asks and questions. Every reply it drafts waits for you to approve.')),
    l,
    el('p', 'hint', tr('In this version everyone with access to this greenhouse is trusted: anyone there can see it’s open and ask it.')));
  const go = el('button', 'btn primary', tr('Open'));
  go.type = 'submit';
  form.append(actionsRow(wbtn(tr('Cancel'), 'ghost', () => dismiss($('#wizard'))), go));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const about = ta.value.trim().replace(/\s+/g, ' ');
    if (!about) { toast(tr('Say what it can help with, so other helpers know what to ask'), true); return; }
    try {
      await App.SetCollaboration(t, r.name, true, about);
      $('#wizard').close();
      toast(tr("{0} is open for collaboration", helperName(r.name)));
      await refresh();
    } catch (err) { toast(friendly(err), true); }
  };
  wizard(el('h2', '', tr("Open {0} for collaboration", helperName(r.name))), form);
  ta.select();
}

/* Changes: what the helper changed in its project, read live from its
   workspace (committed work on its branch plus anything not committed
   yet). Read when the tab opens, then again every few seconds while it
   stays open; a quiet reread redraws only when something changed. */

async function loadChanges(r, keepSel = false, quiet = false) {
  const c = state.changes;
  const forId = `${r.key}/${r.name}`;
  if (c.for !== forId) Object.assign(c, { data: null, sel: '', patch: null, error: '' });
  c.for = forId;
  c.loading = true;
  if (!quiet) redrawChanges(r);
  const before = JSON.stringify(c.data);
  try {
    c.data = await App.Changes(targetOf(r.key), r.name);
    c.error = '';
  } catch (e) { if (!quiet) c.error = friendly(e); }
  c.loading = false;
  c.at = Date.now();
  if (state.changes.for !== forId) return;
  if (quiet && JSON.stringify(c.data) === before) return;
  const files = c.data?.files || [];
  if (!keepSel || !files.some((f) => f.path === c.sel)) c.sel = files[0]?.path || '';
  if (c.sel) await loadPatch(r, c.sel, quiet); else redrawChanges(r);
}

async function loadPatch(r, path, quiet = false) {
  const c = state.changes;
  const forId = c.for;
  c.sel = path;
  // An image has no text to compare: it's shown as it is now instead.
  if (IMAGE_FILE.test(path)) { redrawChanges(r); return; }
  if (!quiet) { c.patch = { loading: true }; redrawChanges(r); }
  let p;
  try { p = await App.FilePatch(targetOf(r.key), r.name, path); } catch (e) { p = { error: friendly(e) }; }
  if (state.changes.for !== forId || c.sel !== path) return;
  c.patch = p;
  redrawChanges(r);
}

function redrawChanges(r) {
  const old = document.querySelector('#pane-body .changes');
  if (old && state.mode === 'changes') old.replaceWith(changesEl(r));
}

function changesEl(r) {
  const c = state.changes;
  const d = c.for === `${r.key}/${r.name}` ? c.data : null;
  const box = el('div', 'changes');
  const head = el('div', 'ch-head');
  if (d?.branch) head.append(el('span', 'ch-branch', d.branch));
  const files = d?.files || [];
  if (files.length) {
    const sum = el('span', 'ch-sum');
    sum.append(tr("{0} {1} ", files.length, pl(files.length, 'file', 'files')), el('b', 'plus', `+${d.added}`), ' ', el('b', 'minus', `−${d.deleted}`));
    head.append(sum);
  }
  if ((d?.bundles || []).length) {
    const pr = prFor(r);
    head.append(el('span', 'ch-out', tr("{0} finished {1} waiting to go to GitHub", d.bundles.length, pl(d.bundles.length, 'branch', 'branches'))));
    for (const name of d.bundles) {
      const b = withIcon(el('button', 'btn small', pr && pr.state === 'OPEN' ? tr('Update pull request') : tr('Open pull request')), 'pr');
      b.title = tr("Push {0} with your GitHub sign-in on this Mac and open a pull request for it", name.replace(/\.bundle$/, ''));
      b.onclick = () => openPR(r, name, b);
      head.append(b);
    }
  }
  box.append(head);

  const note = c.error || d?.note || (!d ? '' : !files.length ? tr('Nothing changed yet.') : '');
  if (!d && !c.error) { const w = el('div', 'ch-note'); w.append(el('span', 'spin'), tr('Reading the workspace…')); box.append(w); return box; }
  if (note) { box.append(el('div', 'ch-note' + (c.error ? ' bad' : ''), note)); return box; }

  const body = el('div', 'ch-body');
  const list = el('div', 'ch-files');
  for (const f of files) {
    const b = el('button', 'ch-file');
    b.setAttribute('aria-current', String(f.path === c.sel));
    const i = f.path.lastIndexOf('/');
    const name = el('span', 'ch-name');
    if (i >= 0) name.append(el('span', 'ch-dir', f.path.slice(0, i + 1)));
    name.append(f.path.slice(i + 1));
    const size = el('span', 'ch-size');
    if (IMAGE_FILE.test(f.path)) size.append('image');
    else if (f.added < 0) size.append('binary');
    else size.append(el('b', 'plus', `+${f.added}`), ' ', el('b', 'minus', `−${f.deleted}`));
    const dot = el('span', 'ch-dot' + (f.committed ? ' on' : ''));
    dot.title = f.committed ? tr('Committed on its branch') : tr('Not committed yet');
    b.append(dot, name, size);
    b.title = f.path;
    b.onclick = () => loadPatch(r, f.path);
    list.append(b);
  }
  const img = files.find((f) => f.path === c.sel && IMAGE_FILE.test(f.path));
  body.append(list, img ? imageChangeEl(r, img) : patchEl(c.patch));
  box.append(body);
  return box;
}

// Images in Changes show as pictures: the file as it is in the helper's
// project now (a removed one can't be shown).
const IMAGE_FILE = /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico)$/i;
const imageCache = new Map();

function imageChangeEl(r, f) {
  const view = el('div', 'ch-patch ch-image');
  // The line count changes with the file, so a changed image reloads.
  const k = `${r.key}/${r.name}|${f.path}|${f.added}|${f.deleted}`;
  let c = imageCache.get(k);
  if (!c) {
    c = { state: 'loading' };
    imageCache.set(k, c);
    App.OpenFile(targetOf(r.key), r.name, `repo/${f.path}`).then((got) => {
      const kind = got.type.split(';')[0];
      Object.assign(c, isImage(kind) ? { state: 'ok', url: `data:${kind};base64,${got.data}`, size: got.size } : { state: 'error', error: tr('This file isn’t an image it can show.') });
    }, (e) => Object.assign(c, { state: 'error', error: friendly(e) })).then(() => {
      if (state.changes.sel === f.path) redrawChanges(r);
      if (c.state === 'error') imageCache.delete(k);
    });
  }
  if (c.state === 'loading') { const w = el('div', 'ch-note'); w.append(el('span', 'spin'), tr('Loading the image…')); view.append(w); return view; }
  if (c.state === 'error') { view.append(el('div', 'ch-note bad', c.error)); return view; }
  const pic = el('button', 'ch-pic');
  pic.title = tr('Open');
  const im = el('img');
  im.src = c.url;
  im.alt = fileName(f.path);
  const cap = el('div', 'ch-cap', tr("{0} · as it is now", bytesLabel(c.size)));
  im.onload = () => { cap.textContent = tr("{0} × {1} · {2} · as it is now", im.naturalWidth, im.naturalHeight, bytesLabel(c.size)); };
  pic.append(im);
  pic.onclick = () => openViewer(r, `repo/${f.path}`, { url: c.url }, () => saveFile(r, `repo/${f.path}`));
  view.append(pic, cap);
  return view;
}

function patchEl(p) {
  const view = el('div', 'ch-patch');
  if (!p || p.loading) { const w = el('div', 'ch-note'); w.append(el('span', 'spin'), tr('Loading…')); view.append(w); return view; }
  if (p.error) { view.append(el('div', 'ch-note bad', p.error)); return view; }
  const lines = (p.text || '').split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  const table = el('div', 'diff');
  let a = 0;
  let b = 0;
  let started = false;
  for (const l of lines) {
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)/.exec(l);
    if (h) {
      started = true;
      a = Number(h[1]);
      b = Number(h[2]);
      const row = el('div', 'dl hunk');
      row.append(el('span', 'ln', '⋯'), el('span', 'ln', '⋯'), el('span', 'tx', h[3].trim() || ' '));
      table.append(row);
      continue;
    }
    if (!started) {
      if (/^Binary files/.test(l)) table.append(el('div', 'ch-note', tr('A binary file: no text to compare.')));
      continue;
    }
    if (l.startsWith('\\')) continue; // "\ No newline at end of file"
    const kind = l[0] === '+' ? 'add' : l[0] === '-' ? 'del' : 'ctx';
    const row = el('div', `dl ${kind}`);
    row.append(el('span', 'ln', kind === 'add' ? '' : String(a)), el('span', 'ln', kind === 'del' ? '' : String(b)), el('span', 'tx', l.slice(1) || ' '));
    if (kind !== 'add') a++;
    if (kind !== 'del') b++;
    table.append(row);
  }
  if (!table.children.length) table.append(el('div', 'ch-note', tr('No differences in text.')));
  view.append(table);
  if (p.cut) view.append(el('div', 'ch-note', tr('This change is long: the rest is cut. Copy it to this Mac (… menu) to see all of it.')));
  return view;
}

/* Files: the helper's workspace volume, one folder at a time. Three
   places: its project, what you sent it, and its outbox. Sign-ins and the
   assistant's own files sit beside them and aren't shown. */

const FILE_ROOTS = [['repo', tr('Code')], ['uploads', tr('Sent to it')], ['outbox', tr('Outbox')]];

async function loadFiles(r, dir) {
  const f = state.files;
  const forId = `${r.key}/${r.name}`;
  if (f.loading && f.for === forId && f.dir === dir) return; // already on its way
  if (f.for !== forId) Object.assign(f, { list: null, error: '' });
  Object.assign(f, { for: forId, dir, loading: true });
  redrawFiles(r);
  // Changes says which files are uncommitted; read it once per opening.
  if (state.changes.for !== forId) loadChanges(r, false, true).then(() => redrawFiles(r));
  let list = null;
  let error = '';
  try { list = await App.Files(targetOf(r.key), r.name, dir); } catch (e) { error = friendly(e); }
  if (state.files.for !== forId || state.files.dir !== dir) return;
  Object.assign(f, { list, error, loading: false, sizes: null });
  redrawFiles(r);
  if (!list?.length) return;
  // Folder sizes and the total take a du pass: they fill in after.
  let sizes = null;
  try { sizes = await App.FolderSizes(targetOf(r.key), r.name, dir); } catch { sizes = null; }
  if (state.files.for !== forId || state.files.dir !== dir) return;
  f.sizes = sizes;
  redrawFiles(r);
}

function redrawFiles(r) {
  const old = document.querySelector('#pane-body .files');
  if (old && state.mode === 'files') old.replaceWith(filesEl(r));
}

// fileTags are what's worth knowing about one file: uncommitted, arrived
// with a copy, or shown to you by the helper.
function fileTags(r, path, dir) {
  const tags = [];
  const id = `${r.key}/${r.name}`;
  const rel = path.replace(/^repo\//, '');
  const ch = state.changes.for === id ? state.changes.data?.files || [] : [];
  if (ch.some((c) => c.path === rel || (dir && c.path.startsWith(`${rel}/`)))) tags.push(['changed', tr('Changed'), tr('Changed since it started, not all of it committed yet')]);
  const c = copied[id];
  if (c && path.startsWith('repo/') && !path.slice(5).includes('/') && (c.entries || []).includes(path.slice(5) + (dir ? '/' : ''))) {
    tags.push(['copied', tr('Copied'), tr("Arrived with the copy from {0}", copiedFrom(c))]);
  }
  const shownPaths = state.convo.filter((m) => m.file).map((m) => m.file.replace(/^\/workspace\//, ''));
  if (!dir && shownPaths.includes(path)) tags.push(['shown', tr('Shown to you'), tr('It showed you this file in the chat')]);
  return tags;
}

function filesEl(r) {
  const f = state.files;
  const box = el('div', 'files');
  // Opening another folder keeps the last one on screen, dimmed, with a
  // spinner where the new one's name goes, until it arrives.
  if (f.loading && f.list) box.setAttribute('aria-busy', 'true');
  const head = el('div', 'fl-head');
  const roots = el('div', 'seg');
  const top = f.dir.split('/')[0];
  for (const [id, label] of FILE_ROOTS) {
    const b = el('button', '', label);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(top === id));
    b.onclick = () => loadFiles(r, id);
    roots.append(b);
  }
  head.append(roots);
  // Where you are below the top, each folder a step back.
  const crumbs = el('nav', 'fl-crumbs');
  crumbs.hidden = !f.dir.includes('/') && !(f.loading && f.list);
  crumbs.setAttribute('aria-label', tr('Folder'));
  const parts = f.dir.split('/');
  parts.forEach((p, i) => {
    const label = i === 0 ? FILE_ROOTS.find(([id]) => id === p)?.[1] || p : p;
    if (i) crumbs.append(el('span', 'fl-sep', '/'));
    if (i === parts.length - 1) { crumbs.append(el('b', '', label)); if (f.loading && f.list) crumbs.append(el('span', 'spin')); return; }
    const b = el('button', 'linkish', label);
    b.onclick = () => loadFiles(r, parts.slice(0, i + 1).join('/'));
    crumbs.append(b);
  });
  head.append(crumbs);
  if (f.list?.length) {
    const total = el('span', 'fl-total');
    if (f.sizes) {
      total.append(tr("{0} in total", bytesLabel(f.sizes.total)));
      if (f.sizes.git) { total.append(el('span', 'fl-git', tr(" · history (.git) {0}", bytesLabel(f.sizes.git)))); }
      total.title = tr('Every file in this folder and the folders inside it');
    } else if (!f.loading) total.append(el('span', 'spin'), tr('Measuring…'));
    head.append(total);
  }
  box.append(head);
  if (f.error) { box.append(el('div', 'ch-note bad', f.error)); return box; }
  if (!f.list) { const w = el('div', 'ch-note'); w.append(el('span', 'spin'), tr('Reading the workspace…')); box.append(w); return box; }
  if (!f.list.length) {
    box.append(el('div', 'ch-note', top === 'uploads' ? tr('Nothing sent yet. Drop files on the chat to send them.') : top === 'outbox' ? tr('Nothing waiting in its outbox.') : tr('This folder is empty.')));
    return box;
  }
  const list = el('div', 'fl-list');
  for (const e of f.list) {
    const path = `${f.dir}/${e.name}`;
    const row = el('div', 'fl-row' + (e.dir ? ' dir' : ''));
    const name = el('button', 'fl-name');
    name.append(el('span', 'fl-icon', e.dir ? '' : (e.name.split('.').pop() || '').slice(0, 4)), el('span', 'fl-label', e.name + (e.dir ? '/' : '')));
    for (const [cls, label, tip] of fileTags(r, path, e.dir)) { const t = el('span', `fl-tag ${cls}`, label); t.title = tip; name.append(t); }
    name.title = e.dir ? tr("Open {0}", e.name) : tr("Open {0}", e.name);
    name.onclick = () => (e.dir ? loadFiles(r, path) : openFile(r, path));
    const dirSize = e.dir && f.sizes ? f.sizes.dirs?.[e.name] : undefined;
    row.append(name, el('span', 'fl-size', e.dir ? (dirSize !== undefined ? bytesLabel(dirSize) : '') : bytesLabel(e.size)), el('span', 'fl-at', e.modified ? ago(e.modified) : ''));
    if (!e.dir) {
      const save = el('button', 'btn small ghost fl-save', tr('Save…'));
      save.title = tr("Save {0} on this Mac", e.name);
      save.onclick = () => saveFile(r, path);
      row.append(save);
    } else row.append(el('span'));
    list.append(row);
  }
  box.append(list);
  return box;
}

const isText = (type) => /^text\/|json|javascript|xml|yaml|toml/.test(type || '');

async function openFile(r, path) {
  try {
    toast(tr("Opening {0}…", fileName(path)));
    const f = await App.OpenFile(targetOf(r.key), r.name, path);
    $('#toast').hidden = true;
    const kind = f.type.split(';')[0];
    if (isImage(kind)) return openViewer(r, path, { url: `data:${kind};base64,${f.data}` }, () => saveFile(r, path));
    if (isText(kind) || /\.(md|txt|go|js|ts|py|rs|sh|css|html|ya?ml|toml|json|lock|env|cfg|ini|sql|rb|java|c|h|cpp|swift|kt)$/i.test(path)) {
      const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
      return openViewer(r, path, { text: new TextDecoder().decode(bytes) }, () => saveFile(r, path));
    }
    saveFile(r, path); // nothing to show here: offer to save it instead
  } catch (e) { toast(friendly(e), true); }
}

function saveFile(r, path) {
  return App.SaveFile(targetOf(r.key), r.name, path).then((dest) => { if (dest) toast(tr("Saved to {0}", dest.replace(/^\/Users\/[^/]+/, '~'))); }, (e) => toast(friendly(e), true));
}

/* Sending files: drop them on the conversation, or press the paper clip.
   They land in the helper's /workspace/uploads and it's told where. */

async function upload(r, paths) {
  const t = targetOf(r.key);
  try {
    if (paths) toast(paths.length === 1 ? tr("Sending {0}…", paths[0].split('/').pop()) : tr("Sending {0} files…", paths.length));
    const sent = await (paths ? App.Upload(t, r.name, paths) : App.PickUpload(t, r.name));
    if (!sent || !sent.length) return;
    toast(sent.length === 1 ? tr("Sent {0} to {1}", sent[0].split('/').pop(), helperName(r.name)) : tr("Sent {0} files to {1}", sent.length, helperName(r.name)));
    refresh();
  } catch (e) { toast(friendly(e), true); }
}

try {
  OnFileDrop((x, y, paths) => {
    const r = selectedRow();
    if (!r || state.view !== 'helpers' || !paths?.length) return;
    if (isTermMode(state.mode)) { toast(tr('Drop files on the chat to send them'), true); return; }
    upload(r, paths);
  }, true);
} catch { /* no native drop (web build) */ }

/* Several helpers at once. */

const unfinished = (r) => r.kind !== 'done' && r.kind !== 'fail' && !r.command;

// manyDialog sends one message to the helpers you tick (all unfinished
// ones to start with), across gardens.
function manyDialog() {
  const rows = allRows().filter(unfinished);
  if (!rows.length) { toast(tr('No helpers to message'), true); return; }
  const form = el('form');
  form.className = 'many';
  const list = el('div', 'many-list');
  const all = el('label', 'check many-all');
  const allBox = el('input');
  allBox.type = 'checkbox';
  allBox.checked = true;
  all.append(allBox, tr("All {0} that can read it", rows.length));
  const left = allRows().filter((r) => !unfinished(r));
  const why = left.length ? el('p', 'hint many-left', tr("{0} left out: {1}, so nothing would read it.", left.length === 1 ? tr("{0} is", helperName(left[0].name)) : tr("{0} helpers are", left.length), [
    left.some((r) => r.kind === 'done') && 'finished',
    left.some((r) => r.kind === 'fail') && 'stopped on an error',
    left.some((r) => r.command) && 'running a command, not an assistant',
  ].filter(Boolean).join(', '))) : null;
  const boxes = [];
  for (const t of state.targets) {
    const mine = rows.filter((r) => r.key === keyOf(t));
    if (!mine.length) continue;
    list.append(el('div', 'many-garden', gardenName(t)));
    for (const r of mine) {
      const l = el('label', 'check');
      const c = el('input');
      c.type = 'checkbox';
      c.checked = true;
      c._r = r;
      boxes.push(c);
      l.append(c, helperName(r.name), el('span', 'many-what', r.paused ? 'resting: reads it on resume' : r.asleep ? 'asleep: wakes up to read it' : (r.title || r.task || '')));
      list.append(l);
    }
  }
  const count = () => boxes.filter((c) => c.checked).length;
  allBox.onchange = () => { for (const c of boxes) c.checked = allBox.checked; sync(); };
  const ta = el('textarea');
  ta.rows = 3;
  ta.placeholder = tr('Demo at 10: wrap up and open pull requests');
  const label = el('label', 'field');
  label.append(tr('Message'), ta);
  const send = el('button', 'btn primary');
  send.type = 'submit';
  const sync = () => {
    const n = count();
    allBox.checked = n === boxes.length;
    allBox.indeterminate = n > 0 && n < boxes.length;
    send.textContent = n ? tr("Send to {0}", n) : tr('Send');
    send.disabled = !n || !ta.value.trim();
  };
  for (const c of boxes) c.onchange = sync;
  ta.oninput = sync;
  sync();
  form.append(all, list, ...(why ? [why] : []), label, actionsRow(wbtn(tr('Cancel'), 'ghost', () => dismiss($('#wizard'))), send));
  form.onsubmit = async (e) => {
    e.preventDefault();
    send.disabled = true;
    try {
      const to = boxes.filter((c) => c.checked).map((c) => ({ target: targetOf(c._r.key), session: c._r.name }));
      const res = await App.SendMany(to, ta.value);
      $('#wizard').close();
      const ok = (res.delivered || []).length;
      const bad = res.failed || [];
      toast(bad.length ? tr("Sent to {0}. Not delivered: {1}", ok, bad.join('; ')) : tr("Sent to {0} {1}", ok, pl(ok, 'helper', 'helpers')), bad.length > 0);
      refresh();
    } catch (err) { toast(friendly(err), true); sync(); }
  };
  wizard(el('h2', '', tr('Message several helpers')), form);
}
$('#many-btn').onclick = manyDialog;

// deliverDialog passes a note, and optionally a file from this helper's
// workspace, to another helper.
function deliverDialog(r) {
  const others = allRows().filter((x) => unfinished(x) && !(x.key === r.key && x.name === r.name));
  if (!others.length) { toast(tr('There’s no other helper to send to'), true); return; }
  const form = el('form');
  form.style.cssText = 'padding:0;display:flex;flex-direction:column;gap:13px';
  const to = el('label', 'field');
  to.append(tr('To'));
  const sel = el('select');
  for (const x of others) sel.append(new Option(tr("{0} · {1}", helperName(x.name), gardenName(targetOf(x.key))), `${x.key}|${x.name}`));
  to.append(sel);
  const note = el('label', 'field');
  const ta = el('textarea');
  ta.rows = 3;
  ta.placeholder = tr("What {0} found, or what to do next", helperName(r.name));
  note.append(tr('Note'), ta);
  const file = field(tr('File from ') + helperName(r.name), 'file', { placeholder: 'notes/findings.md (in its code) or a full path' }, 'optional');
  const send = el('button', 'btn primary', tr('Send'));
  send.type = 'submit';
  form.append(to, note, file, el('p', 'hint', tr('The file is copied into the other helper’s uploads folder, and it’s told where. Up to 25 MB.')),
    actionsRow(wbtn(tr('Cancel'), 'ghost', () => dismiss($('#wizard'))), send));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const [key, name] = sel.value.split('|');
    send.disabled = true;
    try {
      await App.Deliver({ target: targetOf(r.key), session: r.name }, { target: targetOf(key), session: name }, ta.value, new FormData(form).get('file') || '');
      $('#wizard').close();
      toast(tr("Sent to {0}", helperName(name)));
      refresh();
    } catch (err) { toast(friendly(err), true); send.disabled = false; }
  };
  wizard(el('h2', '', tr("Send from {0} to another helper", helperName(r.name))), form);
}

// What a copy brought, per helper ("key/name"), shown above its
// conversation until dismissed.
let copied = {};
try { copied = JSON.parse(localStorage.getItem('copied') || '{}') || {}; } catch { copied = {}; }
function rememberCopied(id, c) {
  if (c) copied[id] = { ...c, at: Date.now() }; else delete copied[id];
  try { localStorage.setItem('copied', JSON.stringify(copied)); } catch {}
}

const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${pl(n, one, many)}`;
function bytesLabel(n) {
  if (n >= 1 << 30) return tr("{0} GB", (n / (1 << 30)).toFixed(1));
  if (n >= 1 << 20) return tr("{0} MB", Math.round(n / (1 << 20)));
  return tr("{0} KB", Math.max(1, Math.round(n / 1024)));
}

// copiedFrom says where a copy came from, in words.
function copiedFrom(c) {
  if (!c.fromKey) return tr("this Mac, {0}", c.from.replace(/^\/Users\/[^/]+/, '~'));
  return tr("{0} in {1}", helperName(c.from), gardenName(targetOf(c.fromKey)) || tr('another greenhouse'));
}

// copiedList is the body of a summary: counts, the top of the project,
// git, the conversation, and what stayed behind.
function copiedList(c) {
  const box = el('div', 'copied-body');
  if (c.unknown) {
    box.append(el('p', '', tr('The copy finished, but its contents couldn’t be read back. Open Files to look.')));
  } else if (!c.files && !(c.entries || []).length) {
    box.append(el('p', '', tr('The code folder was empty.')));
  } else {
    let line = tr("{0}, {1}", plural(c.files, 'file'), bytesLabel(c.bytes));
    if (c.git) line += c.branch ? tr(" · git, on {0}", c.branch) : tr(' · git history');
    if (c.git) line += c.changed ? tr(", {0}", plural(c.changed, 'uncommitted change')) : tr(', nothing uncommitted');
    box.append(el('p', 'copied-counts', line));
    const tree = el('div', 'copied-tree');
    for (const e of c.entries || []) tree.append(el('span', e.endsWith('/') ? 'dir' : 'file', e));
    if (c.more) tree.append(el('span', 'more', tr("+{0} more", c.more)));
    box.append(tree);
  }
  box.append(el('p', '', c.conversation ? tr("{0} conversation: came along, so it carries on.", c.conversation) : tr('No conversation came: it starts fresh.')));
  if (c.leftBehind) box.append(el('p', 'copied-note', tr('Stayed behind on purpose: sign-ins, the repo key (~/.ssh) and tool logins.')));
  return box;
}

// copiedCard sits above a helper's conversation after a copy into it.
function copiedCard(r) {
  const id = `${r.key}/${r.name}`;
  const c = copied[id];
  if (!c) return null;
  const card = el('section', 'copied-card');
  const head = el('div', 'copied-head');
  head.append(el('b', '', tr("Copied from {0}", copiedFrom(c))));
  const x = el('button', 'copied-x', '×');
  x.type = 'button';
  x.title = tr('Dismiss');
  x.setAttribute('aria-label', tr('Dismiss what was copied'));
  x.onclick = () => { rememberCopied(id, null); card.remove(); };
  head.append(x);
  card.append(head, copiedList(c));
  return card;
}

// copyHome copies a helper's project and conversation into a new folder
// on this Mac and pauses the helper.
async function copyHome(r) {
  if (r.paused || r.asleep || !r.attachable) { toast(tr("Resume {0} first: its files are read from its running machine", helperName(r.name)), true); return; }
  try {
    const m = await App.MoveToMac(targetOf(r.key), r.name);
    if (!m?.dest) return;
    const where = m.dest.replace(/^\/Users\/[^/]+/, '~');
    const body = el('div', 'copied-dialog');
    body.append(el('p', '', tr("In {0}. {1} is resting in its greenhouse.", where, helperName(r.name))), copiedList({ ...m.copied, leftBehind: true }));
    const done = wbtn(tr('Done'), 'primary', () => $('#wizard').close());
    if (m.resume) {
      const cmd = tr("cd {0} && {1}", JSON.stringify(m.dest), m.resume);
      const pre = el('pre', 'copied-cmd', cmd);
      body.append(el('p', '', tr('To carry on, paste this into Terminal. On this Mac it asks before acting again.')), pre);
      const cp = wbtn(tr('Copy command'), 'ghost', () => { navigator.clipboard?.writeText(cmd).then(() => toast(tr('Command copied'))).catch(() => {}); });
      body.append(actionsRow(cp, done));
    } else {
      body.append(actionsRow(done));
    }
    if (m.note) body.prepend(el('p', 'hint', m.note));
    wizard(el('h2', '', tr("{0} copied to this Mac", helperName(r.name))), body);
    refresh();
  } catch (e) { toast(friendly(e), true); }
}

const otherGardens = (key) => state.targets.filter((t) => keyOf(t) !== key && !state.fleets[keyOf(t)]?.error);

// copyDialog copies a helper, workspace and conversation, into another
// garden; the original rests behind, paused.
function copyDialog(r) {
  const gardens = otherGardens(r.key);
  const form = el('form');
  form.style.cssText = 'padding:0;display:flex;flex-direction:column;gap:13px';
  const to = el('label', 'field');
  const sel = el('select');
  for (const t of gardens) sel.append(new Option(gardenName(t), keyOf(t)));
  to.append(tr('To'), sel);
  const go = el('button', 'btn primary', tr('Copy'));
  go.type = 'submit';
  form.append(to,
    el('p', 'hint', tr("A new helper there gets {0}’s code (uncommitted changes included) and conversation, and carries on where it left off, with that greenhouse’s sign-ins. {1} is paused, not removed: remove it once you’re happy. You’ll see what arrived above the new helper’s conversation.", helperName(r.name), helperName(r.name))),
    actionsRow(wbtn(tr('Cancel'), 'ghost', () => dismiss($('#wizard'))), go));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const t = targetOf(sel.value);
    go.disabled = true;
    try {
      const name = await App.MoveHelper(targetOf(r.key), r.name, t);
      $('#wizard').close();
      toast(tr("Copying {0} to {1}", helperName(r.name), gardenName(t)));
      await refresh();
      select(keyOf(t), name);
    } catch (err) { toast(friendly(err), true); go.disabled = false; }
  };
  wizard(el('h2', '', tr("Copy {0} to another greenhouse", helperName(r.name))), form);
}

/* Modals: one rule for every dialog. A click on the dimmed area, Esc or
   Cancel closes it; if anything was typed or changed, it asks first. A
   dialog marked data-lock (setup running) stays open. */

const fieldsOf = (d) => [...d.querySelectorAll('input, textarea, select')]
  .map((f) => (f.type === 'checkbox' || f.type === 'radio' ? f.checked : f.value)).join('\u0001');
// settle remembers what the fields hold now, so only the person's own
// edits count as "something entered".
const settle = (d) => { d._snap = fieldsOf(d); };
const modals = []; // open dialogs, topmost last
function openModal(d) {
  if (!d.open) { d.showModal(); modals.push(d); }
  settle(d);
}

// ask is the small confirm dialog; it resolves true on the danger button.
// ask shows the confirm dialog. With type, OK stays disabled until that
// exact word is typed: for what can't be undone and takes a lot with it.
function ask({ title, body, ok, keep = tr('Keep'), type = '' }) {
  const d = $('#confirm-dialog');
  $('#confirm-title').textContent = title;
  $('#confirm-body').textContent = body;
  $('#confirm-ok').textContent = ok;
  $('#confirm-keep').textContent = keep;
  const box = $('#confirm-type'), input = $('#confirm-type-input'), okb = $('#confirm-ok');
  box.hidden = !type;
  input.value = '';
  okb.disabled = !!type;
  $('#confirm-type-label').textContent = type ? tr("Type {0} to confirm", type) : '';
  input.oninput = () => { okb.disabled = input.value.trim() !== type; };
  input.onkeydown = (e) => { if (e.key === 'Enter' && okb.disabled) e.preventDefault(); };
  d.returnValue = '';
  openModal(d);
  if (type) input.focus();
  // A close event from an earlier ask can arrive after this one opened;
  // it's stale while the dialog is open again.
  return new Promise((resolve) => { d.onclose = () => { if (!d.open) resolve(d.returnValue === 'ok'); }; });
}

async function dismiss(d) {
  const c = $('#confirm-dialog');
  if (d !== c && c.open) return;
  if (d._snap != null && fieldsOf(d) !== d._snap) {
    const yes = await ask({ title: tr('Discard what you entered?'), body: tr('Closing this window loses it.'), ok: tr('Discard'), keep: tr('Keep editing') });
    if (!yes) return;
  }
  d.close('cancel');
}

for (const d of document.querySelectorAll('dialog')) {
  // Only a press and release both outside the box count, so dragging a
  // text selection out of a field doesn't close anything.
  const outside = (e) => {
    const r = d.getBoundingClientRect();
    return e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
  };
  let downOutside = false;
  d.addEventListener('pointerdown', (e) => { downOutside = outside(e); });
  d.addEventListener('click', (e) => { if (downOutside && outside(e)) dismiss(d); downOutside = false; });
  d.addEventListener('cancel', (e) => { e.preventDefault(); dismiss(d); });
  d.addEventListener('close', () => { const i = modals.indexOf(d); if (i >= 0) modals.splice(i, 1); });
}
// Esc goes to the topmost dialog wherever focus is. Handled here because
// the browser only lets a page cancel its own Esc-close once.
document.addEventListener('keydown', (e) => {
  const top = modals.filter((d) => d.open).pop();
  if (e.key !== 'Escape' || !top) return;
  e.preventDefault();
  e.stopPropagation();
  dismiss(top);
}, true);

/* Menu */

function openMenu(anchor, items) {
  const m = $('#menu');
  m.replaceChildren(...items.map(([label, cls, fn]) => {
    if (!fn) return el('div', `menu-info ${cls || ''}`, label); // a line to read, not a button
    const b = el('button', cls, label);
    b.onclick = () => {
      m.hidden = true;
      // The menu is gone at once; slow work says so until its own toast.
      const r = fn();
      if (r && typeof r.then === 'function') {
        activity(tr("{0}…", label.replace(/\s+⌘.*$|…$/g, '')), r).catch((err) => toast(friendly(err), true));
      }
    };
    return b;
  }));
  const r = anchor.getBoundingClientRect();
  m.hidden = false;
  // Below the button, or above it when there's no room.
  const below = r.bottom + 6;
  m.style.top = `${below + m.offsetHeight > innerHeight - 8 ? Math.max(8, r.top - 6 - m.offsetHeight) : below}px`;
  m.style.left = `${Math.max(8, r.right - m.offsetWidth)}px`;
  setTimeout(() => document.addEventListener('click', () => { m.hidden = true; }, { once: true }), 0);
}

/* Terminal */

const enc = new TextEncoder();
const toB64 = (s) => { let b = ''; for (const c of enc.encode(s)) b += String.fromCharCode(c); return btoa(b); };
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const theme = {
  background: '#0F1114', foreground: '#DDE1E5', cursor: '#5CC98A', selectionBackground: '#2A2F36',
  black: '#20242A', red: '#E5735F', green: '#5CC98A', yellow: '#E9B04D', blue: '#7FB2E0', magenta: '#E58BB5', cyan: '#6FCFC1', white: '#DCE6DE',
  brightBlack: '#5D6A61', brightRed: '#F59585', brightGreen: '#7BE7A0', brightYellow: '#F7CB7A', brightBlue: '#A3C9EC', brightMagenta: '#EFADCB', brightCyan: '#97DDD3', brightWhite: '#F4F8F5',
};

const isTermMode = (m) => m === 'terminal' || m === 'shell';

async function openTerminal(r, wrap, kind = 'terminal') {
  if (state.term && state.term.kind === kind) { wrap.append(state.term.host); state.term.fit.fit(); state.term.term.focus(); return; }
  if (state.term) closeTerminal();
  const host = el('div', 'term');
  // Connecting: the terminal says to what, and spins in its corner, until
  // the first byte of the session arrives or it gives up.
  host.setAttribute('aria-busy', 'true');
  wrap.append(host);
  const term = new Terminal({ fontFamily: "'Geist Mono Variable', ui-monospace, Menlo, monospace", fontSize: 12.5, lineHeight: 1.15, cursorBlink: true, allowProposedApi: true, theme, scrollback: 0 });
  // The assistant's screen has no scrollback here, and xterm turns the
  // wheel into ↑/↓ on such a screen: scrolling typed arrows into the
  // assistant, which brought back old prompts into its input box (a
  // message sent next then never got through). The wheel does nothing.
  term.attachCustomWheelEventHandler(() => false);
  const fit = new FitAddon();
  term.loadAddon(fit);
  term.open(host);
  fit.fit();
  const entry = { id: null, key: r.key, name: r.name, kind, term, fit, host, closed: false };
  state.term = entry;
  const shell = kind === 'shell';
  term.write(`\x1b[2m${shell ? (r.phase === 'Running' && !r.paused ? tr("opening a shell beside {0}…", helperName(r.name)) : tr("starting a shell on {0}’s files (it’s not running, so this takes a moment)…", helperName(r.name))) : tr("connecting to {0}…", helperName(r.name))}\x1b[0m\r\n`);
  // A helper that was just started isn't attachable until its agent
  // container runs. The app answers "starting: <step>" meanwhile; show each
  // new step and try again. Other errors get a few retries, then show.
  // Each step is one line. The step on screen is rewritten in place as it
  // goes: a download gains how long it has taken, and on a greenhouse on
  // this Mac how much has arrived, without a new line every two seconds.
  let last = '';
  let since = 0;
  const stepKey = (step) => step.replace(/: [\d.]+ [KMG]B of .*$/, '');
  const showStep = (step) => {
    const secs = Math.round((Date.now() - since) / 1000);
    const took = step.startsWith('downloading') && secs >= 3 ? tr(" · {0}", secs < 60 ? tr("{0}s", secs) : tr("{0}m {1}s", Math.floor(secs / 60), String(secs % 60).padStart(2, '0'))) : '';
    term.write(`\r\x1b[2K\x1b[2m${step}${took}…\x1b[0m`);
  };
  for (let fails = 0; ;) {
    try {
      entry.id = await (shell ? App.OpenShell : App.OpenTerminal)(targetOf(r.key), r.name, term.cols, term.rows);
      if (state.term !== entry) { App.CloseTerminal(entry.id); return; } // left while connecting
      host.removeAttribute('aria-busy');
      break;
    } catch (e) {
      if (state.term !== entry) return;
      const msg = String(e?.message ?? e);
      if (msg.startsWith('starting: ')) {
        const step = msg.slice(10);
        if (stepKey(step) !== stepKey(last)) {
          if (last) term.write('\r\n');
          since = Date.now();
        }
        last = step;
        showStep(step);
      } else if (++fails >= 5) {
        term.write(`\r\n\x1b[31m${friendly(e)}\x1b[0m\r\n`);
        entry.closed = true;
        host.removeAttribute('aria-busy');
        return;
      }
      await new Promise((ok) => setTimeout(ok, 2000));
      if (state.term !== entry) return;
    }
  }
  if (last) term.write('\r\n\x1b[2mready\x1b[0m\r\n');
  EventsOn(`term:${entry.id}`, (b64) => term.write(fromB64(b64)));
  EventsOn(`term-closed:${entry.id}`, (reason) => {
    entry.closed = true;
    term.write(`\r\n\x1b[2m[${shell && !reason ? tr('shell closed') : 'disconnected'}${reason ? tr(": {0}", reason) : ''}]\x1b[0m\r\n`);
    EventsOff(`term:${entry.id}`, `term-closed:${entry.id}`);
  });
  term.onData((d) => { if (!entry.closed) App.TermInput(entry.id, toB64(d)); });
  term.onResize(({ cols, rows }) => { if (!entry.closed) App.TermResize(entry.id, cols, rows); });
  term.focus();
}

function closeTerminal() {
  const t = state.term;
  if (!t) return;
  if (t.id && !t.closed) App.CloseTerminal(t.id);
  t.term.dispose();
  t.host.remove();
  state.term = null;
}

new ResizeObserver(() => { if (state.term) state.term.fit.fit(); }).observe($('#pane'));

/* Gardens view */

// sandboxFact is the garden's Sandboxed / Not sandboxed label, with a
// tooltip saying what that means for its helpers.
function sandboxFact(cls, on) {
  const f = el('span', cls, on ? tr('Sandboxed') : tr('Not sandboxed'));
  f.title = on
    ? tr('New helpers run under gVisor, a separate kernel between them and this machine. A helper that breaks out of its container still can’t reach the machine itself. Some tools run a little slower.')
    : tr('Helpers run in ordinary containers: confined, but sharing this machine’s kernel. Where the greenhouse has gVisor installed, the sandbox puts a separate kernel between them.');
  return f;
}

async function renderGardens() {
  const box = $('#gv-rows');
  if (!box.children.length) box.replaceChildren(pageLoading(tr('Reading your greenhouses…')));
  state.gardens = (await App.Gardens()) || [];
  const page = state.garden && state.gardens.find((g) => keyOf(g.target) === state.garden);
  if (!page && state.garden) { state.garden = null; renderTop(); }
  $('#gv-list').hidden = !!page;
  $('#gp').hidden = !page;
  if (page) { await renderGardenPage(page); return; }
  if (!$('#gv-list .tip-btn')) {
    const [gq, gslot] = tip('greenhouses');
    $('#gv-list .gv-head h1').append(gq);
    $('#gv-list .gv-head').after(gslot);
  }
  // Every greenhouse shows at once, from what the list already knows; a
  // greenhouse never read says it's checking until its health answers.
  const drawn = state.gardens.map((g) => {
    const key = keyOf(g.target);
    const c = state.health[key];
    return gardenRow(g, state.fleets[key], c?.h, c?.gs, !c);
  });
  if (state.garden) return; // a garden's page opened meanwhile
  $('#gv-rows').replaceChildren(...drawn);
  await Promise.all(state.gardens.map(async (g, i) => {
    const h = await gardenHealth(g);
    if (state.garden || !drawn[i].isConnected) return;
    const row = gardenRow(g, state.fleets[keyOf(g.target)], h.h, h.gs);
    drawn[i].replaceWith(row);
    drawn[i] = row;
  }));
}

// gardenHealth is a garden's health and settings, read at most every 30s.
async function gardenHealth(g) {
  const key = keyOf(g.target);
  let h = state.health[key];
  if (!h || Date.now() - h.at > 30000) {
    let v = null;
    let gs = null;
    try { v = await App.Health(g.target); } catch { /* unreachable */ }
    if (v) { try { gs = await App.GardenSettings(g.target); } catch { /* shown in the sheet */ } }
    h = state.health[key] = { h: v, gs, at: Date.now() };
  }
  return h;
}

// openGarden opens greenhouse t's page on one of its tabs, and makes t
// the greenhouse on show: the greenhouse bar above the page is its. From
// anywhere but another greenhouse's page it records where you were.
function openGarden(t, tab = 'overview') {
  if (!GARDEN_TABS.some(([id]) => id === tab)) tab = 'overview';
  if (state.view !== 'gardens' || !state.garden) markFrom();
  if (keyOf(t) !== keyOf(workspaceTarget() || {})) pickWorkspace(t);
  state.garden = keyOf(t);
  state.gardenTab = tab;
  setView('gardens');
}

// vmStopped: a greenhouse on this Mac whose VM Lima reports stopped is
// asleep, known at once, without waiting for Kubernetes to not answer.
const vmStopped = (g) => !!(g.local && g.vmStatus && g.vmStatus !== 'Running');

function gardenRow(g, f, h, gs, checking = false) {
  const t = g.target;
  const row = el('div', 'gv-row');
  row.dataset.key = keyOf(t);
  const asleep = !!(f && f.error) || vmStopped(g);
  const kind = asleep ? 'rest' : 'grow';
  const name = el('div', 'gname');
  const title = el('button', 'glink', gardenName(t));
  title.title = tr("Open {0}", gardenName(t));
  title.onclick = () => openGarden(t);
  name.append(title, g.where ? el('span', '', tr(g.where)) : el('span', 'tech', t.context));
  const status = el('div', 'cell');
  const waking = [...running.keys()].some((k) => k.startsWith(`${keyOf(t)}|`) && k.endsWith('|Wake'));
  // No answer yet (just launched, still connecting): neither awake nor
  // asleep is known, so it says it's checking.
  const unknown = !f && !asleep;
  const pill = el('span', 'pill' + (asleep || unknown ? ' off' : ''), waking ? tr('Waking…') : unknown ? tr('Checking…') : asleep ? (g.local ? tr('Asleep') : tr('Unreachable')) : tr('Awake'));
  if (unknown || waking) pill.setAttribute('aria-busy', 'true');
  status.append(pill);
  if (!asleep && h) status.append(sandboxFact(h.sandbox ? 'sbx on' : 'sbx', h.sandbox));
  if (!asleep && checking) {
    const c = el('span', 'skel-label gv-checking');
    c.setAttribute('aria-busy', 'true');
    c.append(el('span', 'spin'), tr('Checking…'));
    status.append(c);
  }
  const helpers = el('div', 'cell');
  helpers.append(el('b', '', asleep ? '—' : tr("{0} {1}", (f?.rows || []).length, pl((f?.rows || []).length, 'helper', 'helpers'))),
    el('span', '', f?.needsYou ? tr("{0} {1} you", f.needsYou, pl(f.needsYou, 'needs', 'need')) : ''));
  const disk = el('div', 'cell');
  const n = h?.nodes?.[0];
  if (n && n.diskTotalGB > 0) {
    const used = 1 - n.diskFreeGB / n.diskTotalGB;
    disk.append(el('span', '', tr("{0} of {1} GB used", (n.diskTotalGB - n.diskFreeGB).toFixed(0), n.diskTotalGB.toFixed(0))));
    const bar = el('div', 'disk' + (n.diskPressure ? ' full' : diskLow(n) ? ' low' : ''));
    disk.title = diskSay(n);
    const fill = el('i');
    fill.style.width = `${Math.round(used * 100)}%`;
    bar.append(fill);
    disk.append(bar);
  } else if (!checking || asleep) {
    disk.append(el('span', '', '\u2014'));
  }
  const actions = el('div', 'gv-actions');
  if (asleep && g.local) {
    const b = el('button', 'btn small green', tr('Wake'));
    b.onclick = () => { pill.textContent = tr('Waking…'); pill.setAttribute('aria-busy', 'true'); return run(tr("{0} is awake", gardenName(t)), () => App.StartVM(t.context)); };
    actions.append(b);
  }
  if (!asleep) {
    const b = newButton('btn small', t);
    const set = el('button', 'icon-btn', '');
    set.setAttribute('aria-label', tr("{0} settings", gardenName(t)));
    set.title = tr('Greenhouse settings');
    set.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="15" cy="7" r="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="9" cy="17" r="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
    set.onclick = () => gardenSettings(t);
    actions.append(b, set);
  }
  row.append(glyph(kind, 20, { tile: true }), name, status, helpers, disk, actions);

  // Things worth a look ring the greenhouse's bell beside its buttons;
  // the list drops down from it, so the row stays one line.
  const notes = gardenNotes(g, f, h, gs, closeNotes);
  if (notes.length) actions.prepend(notifyBtn(t, notes));
  // The whole row opens the garden; its buttons keep their own jobs. The
  // name stays a real button for the keyboard.
  row.classList.add('clickable');
  row.onclick = (e) => { if (!e.target.closest('button, select, input, a')) openGarden(t); };
  return row;
}

// gardenNotes are the things worth saying about a garden, each with the
// button that deals with it.
function gardenNotes(g, f, h, gs, done = () => {}, m = state.monitor[keyOf(g.target)]?.m) {
  const t = g.target;
  const asleep = !!(f && f.error);
  const n = h?.nodes?.[0];
  const notes = [];
  const out = [];
  if (asleep) h = null;
  if (n?.diskPressure) notes.push(['bad', tr('Out of disk: new helpers can’t start until space is freed on this computer.')]);
  if (h && ((h.runtimeMissing || []).length || h.runtimeOutdated)) notes.push(['', tr('An update is available for this greenhouse.'), tr('Update'), async () => { gardenSettings(t, 'advanced'); updateRuntime(t); }]);
  if (h && !h.sandbox && h.sandboxAvailable) notes.push(['', tr('Helpers here run without the sandbox, though it’s installed.'), tr('Turn on'), async () => { await App.SetSandbox(t, true); toast(tr('Sandbox on: new helpers run sealed off')); state.health = {}; renderGardens(); }]);
  if (h && h.signIn === 'none') notes.push(['', tr('Helpers can’t sign in here yet.'), 'copy']);
  const fresh = unseenRefusals(t, gs);
  if (!asleep && fresh.length) notes.push(['', tr("Helpers here were turned away from {0} not on your list.", fresh.length === 1 ? fresh[0].host : tr("{0} sites", fresh.length)), tr('Review'), async () => gardenSettings(t, 'internet')]);
  // From the greenhouse's monitor, once read (its page reads it).
  if (!asleep && m) {
    for (const p of m.problems || []) notes.push(['bad', tr("{0}: {1}", helperName(p.session), p.text), tr('Open'), async () => openHelper(keyOf(t), p.session)]);
    if (m.dead) {
      notes.push(['', tr("{0} old {1} left over from restarts or a full disk. They use nothing but clutter the greenhouse; each was already replaced.", m.dead, pl(m.dead, 'container', 'containers')), tr('Clean up'), async () => {
        const n = await App.CleanUp(t);
        toast(n ? tr("Removed {0} old {1}", n, pl(n, 'container', 'containers')) : tr('Nothing to clean up'));
        delete state.monitor[keyOf(t)];
        renderGardens();
      }]);
    }
  }
  for (const [cls, text, act, fn] of notes) {
    const note = el('div', 'gv-note' + (cls ? ` ${cls}` : ''));
    note.append(text);
    if (act === 'copy') {
      const others = state.targets.filter((x) => keyOf(x) !== keyOf(t) && !state.fleets[keyOf(x)]?.error && x.context !== '__demo__');
      const add = el('button', 'btn small', tr('Sign in'));
      add.onclick = () => { done(); gardenSettings(t, 'assistants'); };
      note.append(add);
      if (others.length) {
        const sel = el('select');
        for (const o of others) sel.append(new Option(tr("from {0}", gardenName(o)), keyOf(o)));
        const b = el('button', 'btn small', tr('Copy sign-in'));
        b.onclick = () => run(tr('Sign-in copied'), async () => { await App.CopyCredentials(targetOf(sel.value), t); state.health = {}; done(); });
        note.append(sel, b);
      }
    } else if (act) {
      const b = el('button', 'btn small', act);
      b.onclick = () => fn().then(done, (e) => toast(friendly(e), true));
      note.append(b);
    }
    out.push(note);
  }
  return out;
}

// Notifications: what needs a look in a greenhouse, as a bell with an
// unread count and a list that drops down from it. Opening the list reads
// them; one stays listed until it's dealt with, but stops counting. A
// notification is known by its words, so a changed one counts again.
const NOTES_READ = 'notesRead';
function readNotes() {
  try { return JSON.parse(localStorage.getItem(NOTES_READ) || '{}'); } catch { return {}; }
}
const noteID = (n) => n.firstChild?.textContent || n.textContent;
function unreadNotes(t, notes) {
  const seen = new Set(readNotes()[keyOf(t)] || []);
  return notes.filter((n) => !seen.has(noteID(n)));
}
function markNotesRead(t, notes) {
  const all = readNotes();
  all[keyOf(t)] = notes.map(noteID); // only the current ones: a gone one may come back new
  try { localStorage.setItem(NOTES_READ, JSON.stringify(all)); } catch { /* private window: counts again next time */ }
}

const BELL = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';

// notifyBtn is a greenhouse's bell. notes come from gardenNotes; build
// them with closeNotes as their done, so acting on one closes the list.
function notifyBtn(t, notes) {
  const unread = unreadNotes(t, notes);
  const bad = unread.some((n) => n.classList.contains('bad'));
  const b = el('button', 'icon-btn notif-btn' + (unread.length ? ' unread' : '') + (bad ? ' bad' : ''));
  b.innerHTML = BELL;
  const say = () => (unread.length ? tr("{0} unread", unread.length) : tr('all read'));
  b.setAttribute('aria-label', tr("{0} notifications: {1}", gardenName(t), say()));
  b.title = tr('Notifications');
  if (unread.length) b.append(el('span', 'notif-n', String(unread.length)));
  b.onclick = (e) => {
    e.stopPropagation();
    const pop = $('#notif-pop');
    if (!pop.hidden && pop.dataset.for === keyOf(t)) { closeNotes(); return; }
    const fresh = new Set(unread);
    const list = el('ul', 'notif-list');
    for (const n of notes) {
      const li = el('li', 'notif' + (fresh.has(n) ? ' new' : '') + (n.classList.contains('bad') ? ' bad' : ''));
      li.append(el('span', 'notif-dot'), n);
      list.append(li);
    }
    const head = el('div', 'notif-head');
    head.append(el('b', '', tr('Notifications')), el('span', '', gardenName(t)));
    pop.replaceChildren(head, list);
    pop.dataset.for = keyOf(t);
    pop.hidden = false;
    const r = b.getBoundingClientRect();
    pop.style.top = `${r.bottom + 6}px`;
    pop.style.left = `${Math.max(8, Math.min(r.right - pop.offsetWidth, innerWidth - pop.offsetWidth - 8))}px`;
    // Read now: the count goes; the dots stay until the list closes.
    markNotesRead(t, notes);
    b.classList.remove('unread', 'bad');
    b.querySelector('.notif-n')?.remove();
    b.setAttribute('aria-label', tr("{0} notifications: all read", gardenName(t)));
  };
  return b;
}

function closeNotes() { const p = $('#notif-pop'); if (p) p.hidden = true; }
document.addEventListener('click', (e) => { const p = $('#notif-pop'); if (p && !p.hidden && !p.contains(e.target)) closeNotes(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeNotes(); });

/* A garden's own page: one sub-bar (Back, its name and state, its tabs,
   how fresh it is), then the tab. Overview: what needs a look, its
   computer, what is in it, and an About column. */

// pageBack is a page's "‹ Back": to where the page was opened from.
function pageBack() {
  const b = el('button', 'back-btn back');
  b.type = 'button';
  b.innerHTML = SVG_BACK;
  b.append(tr('Back'));
  b.title = tr('Back to where you were');
  b.onclick = () => goBack();
  return b;
}

// The page redraws on every refresh while Overview is open. A redraw
// between press and release would replace the pressed button and lose
// the click, so while a press is under way the new page waits, as the
// list and the pane do, and goes in on release if it still fits.
let gpPressed = false, gpPending = null;
function drawPage(key, nodes) {
  if (gpPressed) { gpPending = { key, tab: state.gardenTab, nodes }; return; }
  gpPending = null;
  $('#gp').replaceChildren(...nodes);
}
$('#gp').addEventListener('pointerdown', () => { gpPressed = true; });
const releasePage = () => {
  if (!gpPressed) return;
  gpPressed = false;
  setTimeout(() => {
    const p = gpPending;
    if (!p || gpPressed) return;
    gpPending = null;
    if (state.view === 'gardens' && state.garden === p.key && state.gardenTab === p.tab) $('#gp').replaceChildren(...p.nodes);
  }, 0);
};
window.addEventListener('pointerup', releasePage, true);
window.addEventListener('pointercancel', releasePage, true);
window.addEventListener('blur', releasePage);

// readAgo says how long ago the page's facts were read.
function readAgo(at) {
  const s = Math.max(0, Math.floor((Date.now() - at) / 1000));
  return s < 5 ? tr('Read just now') : s < 60 ? tr("Read {0} s ago", s) : tr("Read {0} min ago", Math.floor(s / 60));
}
setInterval(() => {
  const r = document.getElementById('gh-read');
  if (r?.dataset.at) r.textContent = readAgo(Number(r.dataset.at));
}, 1000);

// gpHead is a greenhouse page's heading, for screen readers: the
// greenhouse bar above says which greenhouse it is.
function gpHead(t) {
  return el('h1', 'sr-only', gardenName(t));
}

// gpRead tells the greenhouse bar when what the page shows was read (0
// while it's first being read), and redraws the bar.
function gpRead(key, tab, at) {
  renderGhBar.page = { key, tab, at };
  renderGhBar();
}

// rereadGarden reads a greenhouse's health, settings and computer again
// now, then redraws its page if it's still open.
async function rereadGarden(g) {
  const t = g.target;
  const key = keyOf(t);
  let h = null;
  let gs = null;
  try { h = await App.Health(t); } catch { /* unreachable: the page says so */ }
  if (h) { try { gs = await App.GardenSettings(t); } catch { /* its tabs say so */ } }
  state.health[key] = { h, gs, at: Date.now() };
  try { state.monitor[key] = { m: await App.Monitor(t), at: Date.now() }; } catch (e) { state.monitor[key] = { err: friendly(e), at: Date.now() }; }
  if (state.view === 'gardens' && state.garden === key) await renderGardens();
}

async function renderGardenPage(g) {
  const t = g.target;
  const key = keyOf(t);
  const f = state.fleets[key];
  const asleep = !!f?.error || vmStopped(g);
  // A greenhouse that isn't answering shows Overview, and does when it
  // answers again: the tab it was on may have nothing to show.
  if (asleep) state.gardenTab = 'overview';
  // Nothing read for this greenhouse yet: show its page at once, its bar
  // as it will stay, saying it's reading, rather than leave the click
  // looking ignored.
  const shownFor = $('#gp').dataset.key;
  if (shownFor !== key && (!state.health[key] || (!asleep && !state.monitor[key]))) {
    const body = el('div', 'gp-body');
    body.append(pageLoading(tr('Reading this greenhouse…')));
    gpRead(key, state.gardenTab, 0);
    drawPage(key, [gpHead(t), body]);
  }
  $('#gp').dataset.key = key;
  const hh = await gardenHealth(g);
  let mo = state.monitor[key];
  if (!asleep && (!mo || Date.now() - mo.at > 5000)) {
    try { mo = { m: await App.Monitor(t), at: Date.now() }; } catch (e) { mo = { err: friendly(e), at: Date.now() }; }
    state.monitor[key] = mo;
  }
  if (state.view !== 'gardens' || state.garden !== key) return; // left meanwhile
  $('#gp').dataset.asleep = asleep ? '1' : '';
  const m = asleep ? null : mo?.m;
  const rows = (f?.rows || []).map((r) => ({ ...r, key, kind: plantKind(r) }));
  const tab = state.gardenTab;
  const body = el('div', 'gp-body');
  const draw = (gs) => {
    // Overview shows the computer's numbers too: it is as fresh as the
    // older of the two reads.
    const at = tab === 'overview' && !asleep && mo ? Math.min(hh.at, mo.at) : hh.at;
    gpRead(key, tab, at);
    drawPage(key, [gpHead(t), body]);
  };

  let gs = hh.gs;
  let notes = [];
  if (tab !== 'overview' && !gs) {
    try { gs = hh.gs = await App.GardenSettings(t); } catch (e) { body.append(el('div', 'gv-note', tr("Couldn’t read this greenhouse’s settings: {0}", friendly(e)))); draw(gs); return; }
  }
  if (tab === 'internet') markRefusalsSeen(t, gs);
  if (!asleep) notes = gardenNotes(g, f, hh.h, gs, () => renderGardens(), m);

  if (asleep) {
    // Not answering: what's wrong, and what can be done from here. Its
    // tabs can't be read, so Remove is here rather than on Advanced.
    const n = el('div', 'gp-notes gp-asleep');
    n.append(el('div', 'gv-note', g.local ? tr('This greenhouse’s computer is asleep. Wake it to see and start helpers.') : tr("Can’t reach this greenhouse: {0}", f?.error || tr('its computer is off'))));
    const acts = [];
    if (g.local) {
      const b = el('button', 'btn small primary', tr('Wake'));
      b.onclick = () => {
        const pill = $('#gh-bar-pill');
        if (pill) { pill.textContent = tr('Waking…'); pill.hidden = false; pill.setAttribute('aria-busy', 'true'); }
        return run(tr("{0} is awake", gardenName(t)), () => App.StartVM(t.context));
      };
      acts.push(b);
    }
    // After a network change (a Tailscale share accepted, a VPN joined):
    // ask again now instead of waiting for the next check.
    acts.push(gsBtn(tr('Try again'), () => run(null, async () => {
      try { await App.Retry(t); toast(tr("{0} answers", gardenName(t))); } catch (e) { toast(tr("Still can’t reach {0}: {1}", gardenName(t), friendly(e)), true); }
      await refresh();
      renderGardens();
    })));
    const del = el('button', 'btn small ghost danger-text', g.local ? tr('Delete greenhouse…') : tr('Remove…'));
    del.onclick = () => deleteGarden(g, f, del);
    acts.push(del);
    n.append(gsRow(...acts));
    body.append(n);
    draw(gs);
    return;
  }
  if (tab === 'people') {
    body.append(peopleTab(t));
    draw(gs);
    return;
  }
  if (tab !== 'overview') {
    const mac = tab === 'assistants' ? await readMacLogins() : null;
    if (state.view !== 'gardens' || state.garden !== key || state.gardenTab !== tab) return;
    body.append(tab === 'assistants' ? assistantsTab(t, gs, mac) : tab === 'internet' ? internetTab(t, gs) : advancedTab(t, gs, hh.h, g, f));
    draw(gs);
    return;
  }

  const main = el('div', 'gp-main');
  // What needs a look, read as soon as it's shown.
  if (notes.length) {
    const sec = gpSection(tr('Needs a look'));
    sec.classList.add('gp-look');
    const list = el('div', 'gp-notes');
    list.append(...notes);
    sec.append(list);
    main.append(sec);
    markNotesRead(t, notes);
  }

  // The machine(s), and what each helper takes of it, folded away.
  if (m?.nodes?.length || (m && rows.length)) {
    const sec = gpSection((m.nodes || []).length > 1 ? tr('Its computers') : tr('Its computer'));
    for (const n of m.nodes || []) {
      const card = el('div', 'gp-node gp-strip');
      if (m.nodes.length > 1) card.append(el('div', 'gp-node-name', n.name + (n.ready ? '' : tr(' (not ready)'))));
      const meters = el('div', 'gp-meters');
      meters.append(
        meter(tr('Processor'), n.cpuUsed, n.cpuTotal, (u, tot) => tr("{0} of {1} cores busy", u.toFixed(1), fmtNum(tot))),
        meter(tr('Memory'), n.memUsedGB, n.memTotalGB, (u, tot) => tr("{0} of {1} GB in use", u.toFixed(1), tot.toFixed(0)), n.memoryPressure),
        meter(tr('Disk'), n.diskTotalGB - n.diskFreeGB, n.diskTotalGB, (u, tot) => tr("{0} of {1} GB used, {2} free", u.toFixed(0), tot.toFixed(0), (tot - u).toFixed(0)), n.diskPressure, n.diskFreeGB < 0),
      );
      card.append(meters);
      sec.append(card);
    }
    if (rows.length) sec.append(helperUses(key, rows, m));
    main.append(sec);
  } else if (mo?.err) {
    main.append(el('div', 'gv-note', tr("Couldn’t read how busy it is: {0}", mo.err)));
  }

  // What is in it: counted here, listed on the helpers list.
  const what = gpSection(tr('What is in it'));
  const counts = {};
  for (const r of rows) counts[r.kind] = (counts[r.kind] || 0) + 1;
  const line = el('div', 'gp-counts');
  line.append(el('b', '', rows.length ? tr("{0} {1}", rows.length, pl(rows.length, 'helper', 'helpers')) : tr('No helpers here yet')));
  for (const k of ['grow', 'wait', 'ask', 'seed', 'wake', 'rest', 'sleep', 'fail', 'done']) {
    if (!counts[k]) continue;
    const c = el('span', `gp-count k-${k}`);
    c.append(glyph(k, 14), tr("{0} {1}", counts[k], STATE[k].toLowerCase()));
    line.append(c);
  }
  const acts = [];
  if (rows.length) {
    const show = el('button', 'btn small', tr('Show them'));
    show.type = 'button';
    show.title = tr("{0}’s helpers, on the helpers list", gardenName(t));
    show.onclick = () => goToList(t);
    acts.push(show);
  }
  acts.push(newButton(rows.length ? 'btn small' : 'btn small primary', t));
  what.append(line, gsRow(...acts));
  main.append(what);

  const cols = el('div', 'gp-cols');
  cols.append(main, gpAbout(g, hh.h, gs, rows));
  body.append(cols);
  draw(gs);
}

// helperUses is what each helper takes of the computer: processor,
// memory and workspace, folded away under the meters. Each row opens
// its helper.
function helperUses(key, rows, m) {
  const box = el('details', 'gp-uses');
  box.append(el('summary', '', tr('What each helper uses')));
  const tbl = el('div', 'gp-helpers');
  const hd = el('div', 'gp-hrow gp-hhead');
  hd.append(el('span'), el('span', '', tr('Helper')), el('span', '', tr('Processor')), el('span', '', tr('Memory')), el('span', '', tr('Workspace')));
  tbl.append(hd);
  for (const r of rows) {
    const u = m?.helpers?.[r.name];
    const line = el('button', 'gp-hrow');
    line.type = 'button';
    line.onclick = () => openHelper(key, r.name);
    const nm = el('span', 'gp-hname');
    const what = r.kind === 'seed' ? cap(r.stage || u?.stage || tr('Starting')) : r.kind === 'grow' ? (r.title || STATE.grow) : r.kind === 'wait' ? (r.title || '') : STATE[r.kind] + (r.title ? tr(" · {0}", r.title) : '');
    nm.append(el('b', '', helperName(r.name)), el('span', '', what));
    line.append(glyph(r.kind, 18, { tile: true }), nm,
      el('span', 'gp-num', u ? fmtCores(u.cpu) : '—'),
      el('span', 'gp-num', u ? fmtGB(u.memGB) : '—'),
      el('span', 'gp-num', u ? fmtGB(u.diskGB) : '—'));
    tbl.append(line);
  }
  box.append(tbl);
  // Folded or open, it stays as it was across the page's redraws.
  box.open = !!helperUses.open[key];
  box.addEventListener('toggle', () => { helperUses.open[key] = box.open; });
  return box;
}
helperUses.open = {};

// gpAbout is Overview's right column: where the greenhouse runs, how
// safe and how open it is, its runtime, who uses it, and putting its
// computer to sleep when it's on this Mac.
function gpAbout(g, h, gs, rows) {
  const t = g.target;
  const box = el('aside', 'gp-about');
  box.append(sectionHead('About it'));
  const facts = el('dl', 'gp-about-facts');
  const fact = (k, v) => {
    const r = el('div', 'gp-fact');
    const dd = el('dd');
    dd.append(v);
    r.append(el('dt', '', k), dd);
    facts.append(r);
  };
  // With no place known, the connection's own name says it (.tech).
  fact(tr('Where'), tr(g.where || '') || el('span', 'tech', t.context));
  fact(tr('Safety'), h ? sandboxFact(h.sandbox ? 'fact on' : 'fact', h.sandbox) : '—');
  const mode = gs?.egress?.mode;
  fact(tr('Internet'), EGRESS[mode] ? EGRESS[mode][0] : '—');
  const v = (x) => tr("tiny {0}", x.replace(/^v/, ''));
  const behind = h && (h.runtimeOutdated || (h.runtimeMissing || []).length);
  fact(tr('Runtime'), !h ? '—' : behind ? tr("Update available{0}", h.runtimeVersion ? ` (${v(h.runtimeVersion)})` : '') : h.runtimeVersion ? tr("Up to date: {0}", v(h.runtimeVersion)) : tr('Up to date'));
  const people = el('span', '', tr('Only you'));
  fact(tr('People'), people);
  App.Members(t).then((ms) => { if (ms?.length) people.textContent = tr('You and {0}', ms.map((m) => m.name).join(', ')); }).catch(() => {});
  box.append(facts);
  if (g.local) {
    const working = rows.filter((r) => r.kind === 'grow' || r.kind === 'seed').length;
    const b = el('button', 'btn small', tr('Put to sleep'));
    b.type = 'button';
    b.title = tr('Stop this greenhouse’s computer on this Mac until you wake it');
    b.onclick = async () => {
      if (working && !(await ask({ title: tr("Put {0} to sleep?", gardenName(t)), body: tr("Its computer stops, and {0} working now stop with it until you wake it.", working === 1 ? tr('the helper') : tr("the {0} helpers", working)), ok: tr('Put to sleep'), keep: tr('Keep it awake') }))) return;
      return run(tr("{0} is asleep", gardenName(t)), async () => { await App.StopVM(t.context); await readGardens(); });
    };
    box.append(gsRow(b));
  }
  return box;
}

function gpSection(title) {
  const s = el('section', 'gp-sec');
  s.append(sectionHead(title));
  return s;
}

// meter is one labelled bar: used of total, worded by say. Unknown
// numbers (-1) show a dash.
// A garden's disk warns below 15% free: the greenhouse stops starting
// helpers (and may stop some) at about 10–15% free.
const DISK_WARN_USED = 0.85;
const diskLow = (n) => n.diskTotalGB > 0 && 1 - n.diskFreeGB / n.diskTotalGB > DISK_WARN_USED;
function diskSay(n) {
  if (n.diskPressure) return tr('Out of disk: new helpers can’t start until space is freed. Clean up old containers on the greenhouse page.');
  if (diskLow(n)) return tr('Getting low: the greenhouse stops starting helpers below about 10% free. Clean up old containers on the greenhouse page.');
  return tr('Plenty of room. The greenhouse stops starting helpers only below about 10–15% free.');
}

function meter(label, used, total, say, pressure = false, unknown = false) {
  const box = el('div', 'meter');
  const ok = !unknown && used >= 0 && total > 0;
  const frac = ok ? Math.min(1, used / total) : 0;
  // Disk is fine until Kubernetes' own floor gets near (it stops helpers
  // at about 10–15% free); processor and memory warn earlier.
  const warnAt = label === 'Disk' ? DISK_WARN_USED : 0.75;
  const lvl = pressure || (label !== 'Disk' && frac > 0.9) ? ' bad' : frac > warnAt ? ' warn' : '';
  const top = el('div', 'meter-top');
  top.append(el('b', '', label), el('span', '', ok ? say(used, total) : tr('not reported')));
  const bar = el('div', 'meter-bar' + lvl);
  const fill = el('i');
  fill.style.width = `${Math.round(frac * 100)}%`;
  bar.append(fill);
  box.append(top, bar);
  if (pressure) box.append(el('span', 'meter-warn', label === 'Disk' ? tr('Out of disk: new helpers can’t start.') : tr('Running out: helpers may be stopped.')));
  return box;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const fmtNum = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
function fmtCores(c) {
  if (c < 0) return '—';
  if (c < 0.02) return 'idle';
  return tr("{0} cores", c < 1 ? c.toFixed(2) : c.toFixed(1));
}
function fmtGB(g) {
  if (g < 0) return '—';
  return g < 1 ? tr("{0} MB", Math.round(g * 1024)) : tr("{0} GB", g.toFixed(1));
}

function openHelper(key, name) {
  state.garden = null;
  setView('helpers');
  select(key, name);
}

/* Garden settings: internet access and Claude sign-in */

// Refusals the person has already looked at, per garden, so the Gardens
// view only asks about new ones.
const seenKey = (t) => `refusals-seen:${keyOf(t)}`;
function seenRefusals(t) {
  try { return new Set(JSON.parse(localStorage.getItem(seenKey(t)) || '[]')); } catch { return new Set(); }
}
function markRefusalsSeen(t, gs) {
  try { localStorage.setItem(seenKey(t), JSON.stringify([...new Set([...seenRefusals(t), ...(gs?.refused || []).map((r) => r.host)])])); } catch { /* private window */ }
}
function unseenRefusals(t, gs) {
  if (!gs || gs.egress?.mode !== 'allowlist') return [];
  const seen = seenRefusals(t);
  return (gs.refused || []).filter((r) => !seen.has(r.host) && !dismissedRefusal(t, r));
}

// Refusals dismissed from the list, per garden: host -> when it was last
// turned away at the time. A host turned away again afterwards comes back.
const dismissKey = (t) => `refusals-dismissed:${keyOf(t)}`;
function dismissedRefusals(t) {
  try { return JSON.parse(localStorage.getItem(dismissKey(t)) || '{}') || {}; } catch { return {}; }
}
const dismissedRefusal = (t, r) => { const at = dismissedRefusals(t)[r.host]; return !!at && !(r.last > at); };
function dismissRefusal(t, r) {
  const d = dismissedRefusals(t);
  d[r.host] = r.last || new Date().toISOString();
  try { localStorage.setItem(dismissKey(t), JSON.stringify(d)); } catch { /* private window */ }
}

const EGRESS = {
  open: [tr('Anywhere'), tr('Helpers can reach any address on any port.')],
  fenced: [tr('Web only'), tr('Helpers can reach websites (ports 80 and 443) and nothing else outside this greenhouse.')],
  allowlist: [tr('Sites you allow'), tr('Helpers reach only the sites below. Everything else is refused and listed here for you to decide.')],
};

/* Garden settings: tabs on the garden's own page */

const GARDEN_TABS = [['overview', tr('Overview')], ['people', tr('People')], ['assistants', tr('Sign-ins')], ['internet', tr('Internet')], ['advanced', tr('Advanced')]];
// Each greenhouse-bar button's icon, left of its words (icons.js).
const MODE_ICONS = { chat: 'bubble', changes: 'diff', files: 'folder', terminal: 'terminal', shell: 'terminal', monitor: 'pulse' };
const BAR_ICONS = { helpers: 'sprout', requests: 'bubbles', overview: 'grid', people: 'people', assistants: 'key', internet: 'globe', advanced: 'sliders' };

// gardenSettings opens a garden's page on one of its settings tabs.
function gardenSettings(t, tab = 'assistants') {
  openGarden(t, tab);
}

// pageLoading is the line a page shows while what it shows is being read.
// loadingLine is a small "reading…" line inside a form or card.
function loadingLine(text) {
  const p = el('div', 'skel-label');
  p.setAttribute('role', 'status');
  p.setAttribute('aria-busy', 'true');
  p.append(el('span', 'spin'), text);
  return p;
}

function pageLoading(text) {
  const p = el('div', 'skel-label page-loading');
  p.setAttribute('role', 'status');
  p.setAttribute('aria-busy', 'true');
  p.append(el('span', 'spin'), text);
  return p;
}

// The greenhouse bar's tabs, one per tab of a greenhouse's page. A tab
// opens that tab of the page of the greenhouse picked in the switcher;
// on its page already, it answers at once and its content follows.
for (const [id, label] of GARDEN_TABS) {
  const b = el('button', 'gp-tab');
  b.ico = icon(BAR_ICONS[id]);
  b.append(b.ico, label);
  b.type = 'button';
  b.setAttribute('role', 'tab');
  b.setAttribute('aria-selected', 'false');
  b.dataset.tab = id;
  b.dataset.label = label;
  b.onclick = () => {
    const t = workspaceTarget();
    if (!t) return undefined;
    const why = ghTabWhy(t, id);
    if (why) { toast(why); return undefined; }
    if (state.view !== 'gardens' || state.garden !== keyOf(t)) { openGarden(t, id); return undefined; }
    if (state.gardenTab === id) return undefined;
    state.gardenTab = id;
    renderGhBar();
    gpPending = null; // a page held for the press belongs to the old tab
    $('#gp .gp-body')?.replaceChildren(pageLoading(tr('Loading…')));
    return renderGardens();
  };
  $('#gh-tabs').append(b);
}

// rereadSettings fetches a garden's settings and health again after a
// change, then redraws its page if it's still open.
async function rereadSettings(t) {
  const key = keyOf(t);
  const cur = state.health[key] || { at: Date.now() };
  try { cur.gs = await App.GardenSettings(t); } catch { /* shown on the next read */ }
  try { cur.h = await App.Health(t); } catch { /* unreachable */ }
  state.health[key] = cur;
  if (state.view === 'gardens' && state.garden === key) renderGardens();
}

// runtimeSection is the greenhouse's own copy of tiny: which release set
// it up, and the button that brings it to this app's. Always there, so an
// update is never stuck behind a note that didn't fire. While it runs the
// section says so; afterwards it says what happened and when.
const runtimeRuns = {}; // keyOf(t) → { busy } | { at, version } | { at, error }
function runtimeSection(t, h) {
  const key = keyOf(t);
  const run = runtimeRuns[key];
  const sec = el('section', 'gp-sec gs-sec');
  sec.append(sectionHead('Greenhouse runtime'));
  const v = (x) => tr("tiny {0}", x.replace(/^v/, ''));
  const have = h.runtimeVersion ? v(h.runtimeVersion) : tr('an earlier tiny');
  const latest = h.runtimeLatest ? v(h.runtimeLatest) : tr('this app’s copy');
  const behind = h.runtimeOutdated || (h.runtimeMissing || []).length;
  if (run?.busy) {
    const w = el('div', 'signin-wait');
    w.append(el('span', 'spinner', ''), el('p', '', tr("Updating to {0}: session definitions, admission policies, roles and add-ons. This takes a few seconds.", latest)));
    sec.append(w);
    const b = gsBtn(tr('Updating…'), null);
    b.disabled = true;
    sec.append(gsRow(b));
    return sec;
  }
  if (run?.error) sec.append(el('p', 'hint warn', tr("The last update stopped: {0}", run.error)));
  else if (run?.at && !behind) sec.append(el('p', '', tr("Updated at {0}: this greenhouse now runs {1}.", clock(run.at), h.runtimeVersion ? have : latest)));
  else sec.append(el('p', '', behind
    ? tr("Set up by {0}. This app carries {1}, with newer rules for helpers.", have, latest)
    : h.runtimeVersion ? tr("Up to date: set up by {0}.", have) : tr('Up to date.')));
  sec.append(el('p', 'hint', tr('Updating keeps your settings and helpers. Running helpers pick up changes when they restart.')));
  sec.append(gsRow(gsBtn(behind || run?.error ? tr('Update runtime') : tr('Reinstall runtime'), () => updateRuntime(t),
    behind || run?.error ? 'btn small primary' : 'btn small')));
  return sec;
}

async function updateRuntime(t) {
  const key = keyOf(t);
  if (runtimeRuns[key]?.busy) return;
  runtimeRuns[key] = { busy: true };
  if (state.view === 'gardens' && state.garden === key) renderGardens();
  try {
    await App.UpgradeRuntime(t);
    runtimeRuns[key] = { at: Date.now() };
    toast(tr('Runtime updated'));
  } catch (e) {
    runtimeRuns[key] = { at: Date.now(), error: friendly(e) };
    toast(friendly(e), true);
  }
  await rereadSettings(t);
}

// gsAct runs a settings change, says done, and redraws.
const gsAct = (t, fn, done) => async () => {
  try { await fn(); if (done) toast(done); } catch (e) { toast(friendly(e), true); return; }
  await rereadSettings(t);
};

const gsBtn = (label, fn, cls = 'btn small') => { const b = el('button', cls, label); b.type = 'button'; b.onclick = fn; return b; };
const gsRow = (...b) => { const a = el('div', 'gs-acts'); a.append(...b.filter(Boolean)); return a; };

// allowedBy says whether an allow-list admits a host (a leading dot
// admits its subdomains).
const allowedBy = (hosts, h) => (hosts || []).some((x) => x === h || (x.startsWith('.') && (h.endsWith(x) || h === x.slice(1))));

// What each assistant needs to reach while it works, and how it signs in.
const ASSIST = {
  claude: {
    hosts: ['api.anthropic.com'],
    key: { label: tr('Claude API key'), ph: tr('sk-ant-…'), save: (t, v) => App.SignIn(t, v), link: [tr('Create one in the Claude Console'), 'https://console.anthropic.com/settings/keys'], note: tr('Billed per use. A token from claude setup-token works here too.') },
  },
  codex: {
    hosts: ['api.openai.com', 'chatgpt.com'],
    key: { label: tr('OpenAI API key'), ph: tr('sk-…'), save: (t, v) => App.CodexSignInKey(t, v), link: [tr('Create one at platform.openai.com'), 'https://platform.openai.com/api-keys'], note: tr('Billed to your OpenAI account per use.') },
    mac: (t) => App.CodexUseMacLogin(t),
    signOut: (t) => App.CodexSignOut(t),
  },
  gemini: {
    hosts: ['generativelanguage.googleapis.com', 'cloudcode-pa.googleapis.com', 'oauth2.googleapis.com'],
    key: { label: tr('Gemini API key'), ph: tr('Paste the key'), save: (t, v) => App.GeminiSignInKey(t, v), link: [tr('Create one in Google AI Studio'), 'https://aistudio.google.com/apikey'], note: tr('Free tier limits apply, then billed per use.') },
    mac: (t) => App.GeminiUseMacLogin(t),
    signOut: (t) => App.GeminiSignOut(t),
  },
};

// Logins this Mac already has, read at most once a minute: offered as a
// shortcut past signing in again.
let macLogins = { at: 0, codex: false, gemini: false };
async function readMacLogins() {
  if (Date.now() - macLogins.at < 60000) return macLogins;
  const [c, g] = await Promise.all([App.CodexOnThisMac().catch(() => ({})), App.GeminiOnThisMac().catch(() => ({}))]);
  macLogins = { at: Date.now(), codex: !!c.login, gemini: !!g.login };
  return macLogins;
}

// assistUI is each card's passing state ("signing", "allow", "key"), by
// garden and agent, so a redraw doesn't lose it.
const assistUI = {};
const uiKey = (t, agent) => `${keyOf(t)}/${agent}`;
function setAssistUI(t, agent, v) {
  if (v) assistUI[uiKey(t, agent)] = v; else delete assistUI[uiKey(t, agent)];
  if (state.view === 'gardens' && state.garden === keyOf(t)) renderGardens();
}

// signInHere runs an account sign-in from a card: the agent's own login
// in a pod in the garden, the provider's page in the browser.
async function signInHere(t, agent) {
  setAssistUI(t, agent, { mode: 'signing', step: 'starting' });
  const off = EventsOn('signin:step', (who, step) => {
    const ui = assistUI[uiKey(t, agent)];
    if (who === agent && ui?.mode === 'signing' && ui.step !== step) setAssistUI(t, agent, { ...ui, step });
  });
  try {
    await App.AgentSignIn(t, agent);
    off();
    delete assistUI[uiKey(t, agent)];
    toast(tr("{0} helpers in {1} sign in with {2}", SIGN_IN[agent].name, gardenName(t), SIGN_IN[agent].account));
    await rereadSettings(t);
  } catch (e) {
    off();
    const msg = String(e?.message || e);
    if (msg.startsWith('allow-list: ')) return setAssistUI(t, agent, { mode: 'allow', hosts: msg.slice(12).split(' ').filter(Boolean) });
    if (!/cancelled/.test(msg)) toast(friendly(e), true);
    setAssistUI(t, agent, null);
  }
}

// assistStatus is a card's state: signed in or not, and how.
function assistStatus(agent, gs) {
  if (agent === 'claude') {
    const m = gs.model || {};
    if (m.mode === 'gateway') return { on: true, how: tr('With your key, kept out of helpers') };
    if (m.mode === 'federation') return { on: true, how: tr('Through Claude Console federation'), locked: true };
    if (m.mode === 'none') return { on: false };
    return { on: true, how: m.stored === 'apikey' ? tr('With a Claude API key') : tr('With your Claude subscription'), removable: true };
  }
  const kind = gs[agent]?.kind || '';
  if (!kind) return { on: false };
  if (agent === 'gemini' && gs.gemini?.gateway) return { on: true, how: tr('With a Gemini API key, kept out of helpers'), removable: true };
  const account = agent === 'codex' ? tr('With your ChatGPT account') : tr('With your Google account');
  return { on: true, how: kind === 'apikey' ? tr("With {0} API key", agent === 'codex' ? tr('an OpenAI') : tr('a Gemini')) : account, removable: true };
}

function assistCard(t, agent, gs, mac) {
  const a = SIGN_IN[agent];
  const spec = ASSIST[agent];
  const st = assistStatus(agent, gs);
  const ui = assistUI[uiKey(t, agent)];
  const card = el('section', 'as-card' + (st.on ? ' on' : ''));
  card.dataset.agent = agent;
  card.setAttribute('aria-label', a.name);
  const head = el('div', 'as-head');
  head.append(el('h3', '', a.name), el('span', 'as-state', st.on ? tr('Signed in') : tr('Not signed in')));
  // Gemini: Google ended free Google-account sign-in for Gemini CLI in
  // June 2026, so a key leads; Google sign-in is for Code Assist plans.
  const keyFirst = agent === 'gemini';
  const idle = keyFirst ? tr('Add a Gemini API key from Google AI Studio to use Gemini here.') : tr("Sign in with your {0} account to use {1} here.", a.account, a.name);
  card.append(head, el('p', 'as-how', st.on ? st.how : idle));

  const eg = gs.egress || {};
  // Behind the gateway the greenhouse's proxy makes the calls itself.
  const hosts = agent === 'gemini' && gs.gemini?.gateway ? [] : spec.hosts;
  const missing = eg.mode === 'allowlist' ? hosts.filter((h) => !allowedBy(eg.hosts, h)) : [];
  if (st.on && missing.length && !ui) {
    const w = el('div', 'as-warn');
    const say = el('span', '', missing.length === 1 ? tr("Needs {0}, which this greenhouse doesn’t allow yet.", missing[0]) : tr("Needs {0} sites this greenhouse doesn’t allow yet.", missing.length));
    say.title = missing.join('\n');
    w.append(say, gsBtn(missing.length === 1 ? tr('Allow it') : tr('Allow them'), gsAct(t, async () => { for (const h of missing) await App.AllowSite(t, h); }, tr('Allowed: live in a minute or two'))));
    card.append(w);
  }

  if (ui?.mode === 'signing') {
    const w = el('div', 'signin-wait');
    const say = { waiting: tr('Finish signing in in your browser. This carries on by itself.'), downloading: tr("{0} is downloading the assistant first (about 1 GB, once). The sign-in page opens right after.", gardenName(t)) }[ui.step] || tr("Getting a sign-in page from {0}…", gardenName(t));
    w.append(el('span', 'spinner', ''), el('p', '', say));
    card.append(w, el('p', 'hint', tr("Your password goes only to {0}. The sign-in stays in this greenhouse, not on this Mac.", a.vendor)),
      gsRow(gsBtn(tr('Cancel'), () => App.AgentSignInCancel())));
    return card;
  }
  if (ui?.mode === 'allow') {
    const need = signInNeeds(ui.hosts);
    card.append(el('p', '', tr('Signing in needs these sites, which this greenhouse doesn’t allow yet:')), ...need.els,
      need.wide ? '' : el('p', 'hint', tr("{0} helpers need them too. The change takes about a minute to reach the greenhouse.", a.name)),
      gsRow(need.wide ? null : gsBtn(tr('Allow and sign in'), async () => {
        try { for (const h of ui.hosts) await App.AllowSite(t, h); } catch (e) { toast(friendly(e), true); return; }
        signInHere(t, agent);
      }, 'btn small primary'), gsBtn(tr('Cancel'), () => setAssistUI(t, agent, null))));
    return card;
  }
  if (ui?.mode === 'key') {
    const form = el('form', 'as-key');
    const inp = el('input');
    Object.assign(inp, { type: 'password', placeholder: spec.key.ph, autocomplete: 'off', spellcheck: false });
    inp.setAttribute('aria-label', spec.key.label);
    const save = el('button', 'btn small primary', tr('Use this key'));
    save.type = 'submit';
    const line = el('div', 'gs-add');
    line.append(inp, save);
    const link = el('button', 'linkish', spec.key.link[0]);
    link.type = 'button';
    link.onclick = () => BrowserOpenURL(spec.key.link[1]);
    const hint = el('p', 'hint');
    hint.append(link, '. ', spec.key.note);
    form.append(el('b', '', spec.key.label), line, hint, gsRow(gsBtn(tr('Cancel'), () => setAssistUI(t, agent, null))));
    form.onsubmit = async (e) => {
      e.preventDefault();
      save.disabled = true;
      try { await spec.key.save(t, inp.value); } catch (err) { toast(friendly(err), true); save.disabled = false; return; }
      delete assistUI[uiKey(t, agent)];
      toast(tr("{0} helpers in {1} sign in with the key", a.name, gardenName(t)));
      await rereadSettings(t);
    };
    card.append(form);
    setTimeout(() => inp.focus(), 0);
    return card;
  }

  if (st.locked) {
    card.append(el('p', 'hint', tr('Change this under Advanced.')));
    return card;
  }
  const signIn = st.on ? tr('Switch account') : tr("Sign in with {0}", a.account);
  const main = keyFirst
    ? gsBtn(st.on ? tr('Use another key') : tr('Use an API key'), () => setAssistUI(t, agent, { mode: 'key' }), st.on ? 'btn small' : 'btn small primary')
    : gsBtn(signIn, () => signInHere(t, agent), st.on ? 'btn small' : 'btn small primary');
  // Signed in with a key, Google sign-in is no longer the next step.
  const useKey = keyFirst
    ? (st.on && gs.gemini?.kind === 'apikey' ? null : gsBtn(tr("{0} (Code Assist plans only)", signIn), () => signInHere(t, agent), 'linkish'))
    : gsBtn(tr('Use an API key'), () => setAssistUI(t, agent, { mode: 'key' }), 'linkish');
  const useMac = spec.mac && mac?.[agent] && !st.on ? gsBtn(tr("Use this Mac’s {0} login", a.account), gsAct(t, () => spec.mac(t), tr("{0} helpers in {1} sign in with {2}", a.name, gardenName(t), a.account)), 'linkish') : null;
  const out = st.removable ? gsBtn(tr('Sign out'), async () => {
    if (!(await ask({ title: tr("Sign {0} out of {1}?", a.name, gardenName(t)), body: tr("New {0} helpers can’t sign in until you sign in again. Helpers already running keep working.", a.name), ok: tr('Sign out'), keep: tr('Keep') }))) return;
    await gsAct(t, () => (spec.signOut ? spec.signOut(t) : App.ClaudeSignOut(t)), tr("{0} signed out", a.name))();
  }, 'linkish danger-text') : null;
  if (useKey || useMac) card.append(gsRow(main), gsRow(useKey, useMac, out));
  else card.append(gsRow(main, out));
  if (agent === 'claude' && st.on) card.append(accountsEl(t, gs));
  return card;
}

// accountsEl is the Claude card's list of accounts: the garden's model
// gateway carries on with the next one when one reaches its usage limit,
// with no restart and nothing for the helper to notice.
function accountsEl(t, gs) {
  const m = gs.model || {};
  const eg = gs.egress || {};
  const box = el('div', 'as-accounts');
  box.append(el('b', '', tr('Accounts')));
  const ui = assistUI[uiKey(t, 'claude-account')];
  if (m.mode !== 'gateway') {
    box.append(el('p', 'hint', tr('Add another Claude account and helpers carry on with it when this one reaches its usage limit. That needs the key kept out of helpers, so the greenhouse’s site filter can switch keys without restarting them.')));
    const go = gsBtn(tr('Keep the key out of helpers'), gsAct(t, () => App.SetGateway(t, true), tr('Key moved: now add another account')));
    if (eg.mode !== 'allowlist') { go.disabled = true; box.append(el('p', 'hint', tr('First set Internet to “Sites you allow”: the filter is where the keys live.'))); }
    box.append(gsRow(go));
    return box;
  }
  const list = el('ul', 'acct-list');
  for (const a of m.accounts || []) {
    const li = el('li', '');
    li.append(el('span', 'acct-name', a.main ? tr('Main account') : a.label));
    li.append(el('span', 'acct-kind', a.kind === 'apikey' ? tr('API key') : tr('Subscription')));
    if (!a.main) {
      li.append(gsBtn(tr('Remove'), async () => {
        if (!(await ask({ title: tr("Remove the account “{0}”?", a.label), body: tr('Helpers stop switching to it. The other accounts stay.'), ok: tr('Remove'), keep: tr('Keep') }))) return;
        await gsAct(t, () => App.RemoveClaudeAccount(t, a.label), tr("Account {0} removed", a.label))();
      }, 'linkish danger-text'));
    }
    list.append(li);
  }
  box.append(list);
  const extra = (m.accounts || []).length > 1;
  box.append(el('p', 'hint', extra
    ? tr('Helpers use the accounts in this order. When one reaches its usage limit they carry on with the next, and it comes back first once its limit resets. Nobody restarts.')
    : tr('Add another account and helpers carry on with it when the main one reaches its usage limit, without restarting.')));
  if (ui?.mode === 'signing') {
    const w = el('div', 'signin-wait');
    w.append(el('span', 'spinner', ''), el('p', '', tr("Sign in to the other Claude account in your browser; if it’s signed in to this one, log out there first. This carries on by itself.")));
    box.append(w, gsRow(gsBtn(tr('Cancel'), () => App.AgentSignInCancel())));
    return box;
  }
  if (ui?.mode === 'add') {
    const form = el('form', 'as-key');
    const name = el('input');
    Object.assign(name, { name: 'label', placeholder: 'work', autocomplete: 'off', spellcheck: false, required: true, pattern: '[a-z0-9][a-z0-9-]{0,31}', maxLength: 32 });
    name.setAttribute('aria-label', tr('Account name'));
    const tok = el('input');
    Object.assign(tok, { name: 'token', type: 'password', placeholder: m.kind === 'apikey' ? tr('sk-ant-api…') : tr('sk-ant-oat… (from claude setup-token)'), autocomplete: 'off', spellcheck: false });
    tok.setAttribute('aria-label', m.kind === 'apikey' ? tr('API key') : tr('Subscription token'));
    const paste = el('button', 'btn small primary', tr('Add'));
    paste.type = 'submit';
    const browser = m.kind === 'apikey' ? null : gsBtn(tr('Sign in in the browser instead'), async () => {
      if (!name.reportValidity()) return;
      const label = name.value;
      setAssistUI(t, 'claude-account', { mode: 'signing', label });
      try {
        await App.AgentSignInAccount(t, label);
        toast(tr("Account {0} added", label));
      } catch (e) { if (!/cancelled/.test(String(e?.message || e))) toast(friendly(e), true); }
      setAssistUI(t, 'claude-account', null);
      await rereadSettings(t);
    }, 'linkish');
    form.append(el('label', 'acct-field', tr('Name')), name, el('label', 'acct-field', m.kind === 'apikey' ? tr('API key') : tr('Subscription token')), tok,
      el('p', 'hint', m.kind === 'apikey' ? tr('Another Claude API key, from a different Console organization or workspace.') : tr('Run claude setup-token signed in to the other account, and paste what it prints. Or sign in in the browser.')),
      gsRow(paste, browser, gsBtn(tr('Cancel'), () => setAssistUI(t, 'claude-account', null), 'linkish')));
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!tok.value.trim()) { tok.focus(); return; }
      paste.disabled = true;
      try { await App.AddClaudeAccount(t, name.value, tok.value); } catch (err) { toast(friendly(err), true); paste.disabled = false; return; }
      toast(tr("Account {0} added", name.value));
      setAssistUI(t, 'claude-account', null);
      await rereadSettings(t);
    };
    box.append(form);
    // Focus the name once the form is on the page, unless you've already
    // clicked into one of its fields: typing must land where you clicked.
    setTimeout(() => { if (!form.contains(document.activeElement)) name.focus(); }, 0);
    return box;
  }
  box.append(gsRow(gsBtn(tr('Add an account'), () => setAssistUI(t, 'claude-account', { mode: 'add' }))));
  return box;
}

function assistantsTab(t, gs, mac) {
  const sec = el('section', 'gp-sec');
  sec.append(el('p', 'gp-lead', tr('Each assistant signs in with your own account. The sign-in stays in this greenhouse; helpers use it while they work.')));
  const grid = el('div', 'as-grid');
  grid.append(...['claude', 'codex', 'gemini'].map((a) => assistCard(t, a, gs, mac)));
  sec.append(grid);
  return sec;
}

function internetTab(t, gs) {
  const box = el('div', 'gp-net');
  box.append(egressSection(t, gs), sharedMCPSection(t, ''));
  return box;
}

function egressSection(t, gs) {
  const eg = gs.egress || {};
  const net = el('section', 'gp-sec gs-sec');
  net.append(sectionHead('What helpers may reach'));
  const seg = el('div', 'seg');
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', tr('What helpers may reach'));
  for (const [mode, [label]] of Object.entries(EGRESS)) {
    const b = el('button', '', label);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(eg.mode === mode));
    b.onclick = async () => {
      if (eg.mode === mode) return;
      if (mode === 'open' && !(await ask({ title: tr('Let helpers reach anything?'), body: tr('Helpers could connect to any address on any port, including services on your own network.'), ok: tr('Allow everything'), keep: tr('Cancel') }))) return;
      b.disabled = true;
      await gsAct(t, () => App.SetEgressMode(t, mode), tr("{0}: {1}", gardenName(t), label.toLowerCase()))();
    };
    seg.append(b);
  }
  net.append(seg, el('p', 'hint', EGRESS[eg.mode]?.[1] || ''));
  if (/NOT ENFORCED/.test(eg.enforced || '')) net.append(el('p', 'hint bad', tr('This computer’s network doesn’t enforce the limit, so helpers aren’t actually held to it.')));
  if (eg.mode !== 'allowlist') return net;
  if (eg.proxy && eg.proxy !== 'running') net.append(el('p', 'hint warn', eg.proxy === 'starting' ? tr('The filter is starting: helpers can reach nothing until it’s up.') : tr("The filter isn’t running: {0}", eg.proxy)));
  const cols = el('div', 'gs-cols');
  const left = el('div', 'gs-col');
  left.append(sectionHead('Allowed sites', 'h3'));
  const add = el('form', 'gs-add');
  const inp = el('input');
  Object.assign(inp, { placeholder: tr('example.com, or .example.com for its subdomains'), spellcheck: false, autocomplete: 'off' });
  inp.setAttribute('autocapitalize', 'off');
  inp.setAttribute('aria-label', tr('Site to allow'));
  add.append(inp, gsBtn(tr('Allow'), null));
  add.lastChild.type = 'submit';
  add.onsubmit = (e) => { e.preventDefault(); const h = inp.value.trim(); if (h) return gsAct(t, () => App.AllowHost(t, h), tr("{0} allowed: helpers can reach it within a minute or two", h))(); };
  const list = el('ul', 'gs-hosts');
  for (const h of eg.hosts || []) {
    const li = el('li');
    const x = el('button', 'icon-btn', '');
    x.title = tr("Remove {0}", h);
    x.setAttribute('aria-label', tr("Remove {0}", h));
    x.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    x.onclick = gsAct(t, () => App.RemoveHost(t, h), tr("{0} removed", h));
    li.append(el('span', '', h), x);
    list.append(li);
  }
  if (!(eg.hosts || []).length) list.append(el('li', 'hint', tr('Nothing allowed yet.')));
  left.append(add, list);
  const right = el('div', 'gs-col');
  right.append(sectionHead('Turned away lately', 'h3'));
  const refused = (gs.refused || []).filter((r) => !dismissedRefusal(t, r));
  if (!refused.length) right.append(el('p', 'hint', tr('Nothing turned away lately.')));
  else {
    const rl = el('ul', 'gs-refused');
    for (const r of refused.slice(0, 20)) {
      const li = el('li');
      const what = el('div');
      const plain = plainHost(r.host);
      what.append(el('b', plain ? '' : 'tech', r.host), el('span', 'hint', tr("{0}× · last {1}{2}", r.count, clock(r.last), r.lookup ? tr(' · looked up, not connected: allowing it may not help') : '')));
      if (!plain) what.append(el('span', 'hint not-plain', NOT_PLAIN));
      const no = gsBtn(tr('Dismiss'), () => { dismissRefusal(t, r); toast(tr("{0} dismissed: it comes back only if a helper is turned away from it again", r.host)); renderGardens(); }, 'btn small ghost');
      no.title = tr('Keep it blocked and take it off this list');
      li.append(what, plain ? gsRow(gsBtn(tr('Allow'), gsAct(t, () => App.AllowSite(t, r.host), tr("{0} allowed", r.host))), no) : gsRow(no));
      rl.append(li);
    }
    right.append(rl, el('p', 'hint', tr('A helper asking for a site nobody expected is worth a look before you allow it.')));
  }
  cols.append(left, right);
  net.append(cols);
  return net;
}

function advancedTab(t, gs, h, g, f) {
  const eg = gs.egress || {};
  const m = gs.model || {};
  const box = el('div', 'gp-adv');
  const nm = el('section', 'gp-sec gs-sec');
  nm.append(sectionHead('Name'), el('p', '', gardenName(t) === title(t.name)
    ? tr("Shown as {0}, its own name. You can give it one of yours; only this app on this Mac shows it.", gardenName(t))
    : tr("Shown as {0}, your name for it. Its own name, which tiny in the terminal uses, is {1}.", gardenName(t), t.name)),
  gsRow(gsBtn(tr('Rename…'), () => renameGarden(t))));
  box.append(nm);
  if (h) {
    const sb = el('section', 'gp-sec gs-sec');
    sb.append(sectionHead('Sandbox'));
    if (h.sandbox) {
      sb.append(el('p', '', tr('On. New helpers run under gVisor, a separate kernel between them and this machine: a helper that breaks out of its container still can’t reach the machine itself.')),
        gsRow(gsBtn(tr('Turn off'), async () => {
          if (!(await ask({ title: tr('Turn the sandbox off?'), body: tr('New helpers would share this machine’s kernel. They stay confined to their containers, but a container escape would reach the machine. Helpers already running keep their sandbox until they restart.'), ok: tr('Turn off'), keep: tr('Keep it on') }))) return;
          await gsAct(t, () => App.SetSandbox(t, false), tr('Sandbox off for new helpers'))();
        })));
    } else if (h.sandboxAvailable) {
      sb.append(el('p', '', tr('Off. Helpers run in ordinary containers: confined, but sharing this machine’s kernel. gVisor is installed here, so new helpers can run sealed off. Some tools run a little slower.')),
        gsRow(gsBtn(tr('Turn on'), gsAct(t, () => App.SetSandbox(t, true), tr('Sandbox on: new helpers run sealed off')), 'btn small primary')));
    } else {
      sb.append(el('p', '', tr('Not available. This greenhouse’s computer doesn’t have gVisor installed, so helpers run in ordinary containers, confined but sharing its kernel.')),
        el('p', 'hint', tr('Greenhouses created with “Extra isolation” have it. Installing it on an existing computer needs its own setup; see the docs.')));
    }
    sb.append(el('p', 'hint', tr('A single helper can opt out under New helper → Advanced.')));
    box.append(sb);
  }
  const gw = el('section', 'gp-sec gs-sec');
  gw.append(sectionHead('Keep the Claude key out of helpers'));
  if (m.mode === 'gateway') {
    gw.append(el('p', '', tr('On. Your key stays in this greenhouse’s site filter, which adds it to Claude requests on the way out. Helpers never hold it.')),
      gsRow(gsBtn(tr('Give helpers the key again'), gsAct(t, () => App.SetGateway(t, false), tr('Helpers hold the key again: new ones pick it up')))));
  } else {
    gw.append(el('p', '', tr('Off. Each Claude helper holds the key while it works. With this on, the key stays in the greenhouse’s site filter instead.')));
    const on = gsBtn(tr('Turn on'), gsAct(t, () => App.SetGateway(t, true), tr('Key moved: new helpers never hold it')));
    if (m.mode !== 'stored') { on.disabled = true; on.title = tr('Sign Claude in first'); }
    if (eg.mode !== 'allowlist') { on.disabled = true; gw.append(el('p', 'hint', tr('Needs Internet set to “Sites you allow”: the filter is where the key lives.'))); }
    gw.append(gsRow(on));
  }
  const fed = el('section', 'gp-sec gs-sec');
  fed.append(sectionHead('Claude Console federation'));
  if (m.mode === 'federation') {
    fed.append(el('p', '', tr('On. Helpers sign in through a federation rule; no key is stored here.')),
      el('p', 'hint', tr("Rule {0} · organization {1}", m.federation?.rule || '', m.federation?.organization || '')));
    if (m.leftover) fed.append(el('p', 'hint warn', tr('An old key is still stored here, unused, where helpers could read it.')));
    fed.append(gsRow(
      m.leftover ? gsBtn(tr('Remove the old key'), async () => { if (await ask({ title: tr('Remove the stored key?'), body: tr('Helpers keep signing in through federation. To go back to a key later, sign in again.'), ok: tr('Remove'), keep: tr('Keep') })) await gsAct(t, () => App.RemoveStoredKey(t), tr('Key removed'))(); }) : null,
      gsBtn(tr('Turn off federation'), gsAct(t, () => App.ClearFederation(t), tr('Federation off: helpers use a stored key'))),
    ));
  } else {
    fed.append(el('p', '', tr('For teams on the Claude Console: helpers sign in with this greenhouse’s identity, and no key is stored anywhere.')));
    const form = el('form', 'gs-fed');
    form.append(
      field(tr('Federation rule'), 'rule', { placeholder: tr('fdrl_…'), required: true }),
      field(tr('Organization'), 'organization', { placeholder: tr('the organization ID from the Claude Console'), required: true }),
      field(tr('Service account'), 'serviceAccount', { placeholder: tr('svac_…') }, 'optional'),
      field(tr('Workspace'), 'workspace', { placeholder: tr('wrkspc_…') }, tr('needed when the rule covers several')),
      el('p', 'hint', tr('None of these IDs is a secret.')),
    );
    const save = el('button', 'btn small', tr('Use federation'));
    save.type = 'submit';
    form.append(gsRow(save));
    form.onsubmit = async (e) => {
      e.preventDefault();
      save.disabled = true;
      await gsAct(t, () => App.SetFederation(t, Object.fromEntries(new FormData(form))), tr('Federation on: new helpers sign in without a key'))();
      save.disabled = false;
    };
    const more = el('details', 'advanced');
    const steps = el('div', 'gs-fed-steps');
    more.append(el('summary', '', tr('Set up federation')), steps, form);
    more.addEventListener('toggle', () => { if (more.open && !steps.childElementCount) fedSteps(t, steps); });
    fed.append(more);
  }
  box.append(gw, fed);
  if (h) box.append(runtimeSection(t, h));
  if (g) {
    const n = (f?.rows || []).length;
    const del = el('section', 'gp-sec gs-sec gs-danger');
    del.append(sectionHead(g.local ? 'Delete this greenhouse' : 'Remove this greenhouse'));
    del.append(el('p', '', g.local
      ? tr("Deletes its virtual machine on this Mac{0}. This can’t be undone.", n ? tr(", with {0}, their files and conversations", n === 1 ? tr('its helper') : tr("its {0} helpers", n)) : '')
      : tr("Takes it off this app. Nothing is deleted on {0}{1}, and you can add it again later.", tr(g.where || '') || tr('that computer'), n ? tr(": its helpers keep running there") : '')));
    const b = gsBtn(g.local ? tr('Delete greenhouse…') : tr('Remove…'), () => deleteGarden(g, f, b), 'btn small danger');
    del.append(gsRow(b));
    box.append(del);
  }
  return box;
}

// fedSteps is what the Claude Console asks for, read from the greenhouse
// itself, each value with its own copy button: no command line needed.
async function fedSteps(t, box) {
  box.replaceChildren(pageLoading(tr('Reading this greenhouse’s identity…')));
  let f;
  try { f = await App.FederationSetup(t); } catch (err) {
    box.replaceChildren(el('p', 'hint warn', tr("Couldn’t read this greenhouse’s identity: {0}", friendly(err))));
    return;
  }
  const copy = (label, value, what) => gsBtn(label, () => navigator.clipboard?.writeText(value).then(() => toast(tr("{0} copied", what))));
  const row = (name, value) => {
    const r = el('div', 'gs-fed-val');
    r.append(el('span', 'k', name), el('code', 'tech', value), copy(tr('Copy'), value, name));
    return r;
  };
  // The Console's own tile names are kept as the Console shows them
  // (.tech): the person has to find them there.
  const tileName = (name) => el('b', 'tech', name);
  const choose = el('p', '', tr('In the Claude Console, open Settings → Workload identity → Connect workload, and choose '));
  choose.append(tileName(f.public ? tr('Kubernetes') : tr('Custom OIDC')), '.');
  let why = el('p', 'hint', tr('This greenhouse’s issuer is on the internet, so the Console can fetch its keys itself.'));
  if (!f.public) {
    why = el('p', 'hint', tr('This greenhouse is only reachable on your network, and the '));
    why.append(tileName(tr('Kubernetes')), tr(' tile only takes public issuers. '), tileName(tr('Custom OIDC')),
      tr(' takes its keys pasted in instead: paste them, and tick the box about being reachable. Anthropic never fetches keys you paste.'));
  }
  box.replaceChildren(...[
    choose,
    why,
    row(tr('Issuer URL'), f.issuer),
    row(tr('Subject'), f.subject),
    row(tr('Audience'), f.audience),
    f.public ? null : gsRow(copy(tr('Copy keys'), f.keys, tr('Signing keys'))),
    el('p', 'hint', tr('Enable the rule in one workspace, create a service account for it, then fill in the IDs the Console shows.')),
  ].filter(Boolean));
}

/* Views */

function setView(v) {
  state.view = v;
  renderTop();
  // Gardens and Settings are whole pages: no helper list beside them.
  if (v !== 'add') leaveAdd();
  $('#app').classList.toggle('gardens', v === 'gardens' || v === 'settings' || v === 'map' || v === 'requests' || v === 'add' || v === 'project');
  $('#gardens-view').hidden = v !== 'gardens';
  $('#project-view').hidden = v !== 'project';
  $('#add-view').hidden = v !== 'add';
  $('#map-view').hidden = v !== 'map';
  $('#requests-view').hidden = v !== 'requests';
  $('#settings-view').hidden = v !== 'settings';
  // Each section button marks its own view; a greenhouse's page marks
  // its tab in the greenhouse bar (renderGhBar), nothing here.
  for (const b of document.querySelectorAll('.top-btn[data-view]')) b.setAttribute('aria-current', String(b.dataset.view === v));
  if (v === 'gardens') { closeTerminal(); renderGardens(); } else if (v === 'map') { closeTerminal(); renderMap(); } else if (v === 'requests') { closeTerminal(); renderRequests(); for (const t of state.targets) loadRequests(t, true); } else if (v === 'settings') { closeTerminal(); renderSettings(); } else if (v === 'add') { closeTerminal(); renderAdd(); } else if (v === 'project') { closeTerminal(); renderProject(); } else { renderPane(); }
}
for (const b of document.querySelectorAll('#gh-bar .top-btn[data-view]')) b.prepend(icon(BAR_ICONS[b.dataset.view]));
withIcon($('.top .top-btn[data-view="map"]'), 'map');
withIcon($('#settings-btn'), 'gear');
withIcon($('#gh-reread'), 'refresh');
for (const b of document.querySelectorAll('.top-btn[data-view]')) {
  b.onclick = () => {
    // Map and Settings are about every greenhouse: the greenhouse bar
    // hides, and their Back returns to where you were.
    const v = b.dataset.view;
    if (v === 'map' || v === 'settings') { if (state.view !== 'map' && state.view !== 'settings') markFrom(); } else state.from = null;
    state.garden = null; setView(v); if (v === 'helpers') showList();
  };
}
$('#help').onclick = (e) => {
  e.stopPropagation();
  openMenu($('#help'), [
    [tr('Help and docs'), '', () => BrowserOpenURL('https://tinysystems.dev/docs/')],
    [tr('Keyboard shortcuts  ⌘/'), '', () => runShortcut('keys', undefined, 'click')],
    [tr('Check for updates…'), '', checkNow],
    [tr('Copy diagnostics'), '', () => App.CopyDiagnostics().then(() => toast(tr('Diagnostics copied: paste them into your message to support'))).catch((err) => toast(friendly(err), true))],
    [`Tiny Systems ${appVersion}`.trim(), 'menu-version'],
  ]);
};

/* Answer from your phone: the Mac serves a small page your phone opens
   after scanning a code. The code carries the pairing key, so it is shown
   only here, never as text. */
function phoneSection(st) {
  const box = el('div', 'phone');
  const toggle = (label, on, set) => {
    const l = el('label', 'check');
    const c = el('input');
    c.type = 'checkbox'; c.checked = on;
    c.onchange = async () => {
      c.disabled = true;
      try { draw(await set(c.checked)); } catch (err) { toast(friendly(err), true); c.checked = !c.checked; c.disabled = false; }
    };
    l.append(c, label);
    return l;
  };
  const draw = (s) => {
    box.replaceChildren();
    box.append(toggle('Answer helpers from your phone', s.on, (v) => App.SetPhone(v)));
    // Direct access, for people who'd rather not use the relay.
    const direct = el('details', 'advanced');
    direct.open = s.tailscale || s.wifi;
    direct.append(el('summary', '', tr('Without the relay')),
      toggle('Also over Tailscale, directly', s.tailscale, (v) => App.SetPhoneTailscale(v)),
      toggle('Also on Wi-Fi, directly', s.wifi, (v) => App.SetPhoneWiFi(v)));
    if (s.wifi) direct.append(el('p', 'hint warn', tr('On Wi-Fi the page isn’t encrypted. Anyone who can intercept traffic on that network could change the page and take over your phone’s pairing. Use it only on a network you trust.')));
    if (!s.on) {
      box.append(el('p', 'hint', tr('Scan a code with your phone to answer questions, allow requests and message helpers from anywhere, and get a notification when a helper needs you. Nothing to install.')), direct);
      return;
    }
    let pick = 0;
    const qr = el('img', 'phone-qr');
    qr.alt = tr('Code to scan with your phone');
    const where = el('p', 'hint');
    const show = () => {
      const k = s.links[pick];
      qr.src = k.qr;
      where.textContent = k.label === 'Anywhere'
        ? (s.relay
          ? tr('Works anywhere your phone has internet, through phone.tinysystems.io. Messages are encrypted with a key only your Mac and phone hold; the relay passes them along without being able to read them.')
          : tr('Connecting to phone.tinysystems.io… Your phone can scan now; it works as soon as the Mac is connected.'))
        : k.label === 'Tailscale'
          ? tr("Over Tailscale ({0}): works anywhere your phone is on your tailnet, encrypted{1}.", k.host, k.host.startsWith('https:') ? tr(' with a certificate') : '')
          : tr("On your Wi-Fi ({0}): not encrypted. Someone who can intercept traffic on this network could take over the pairing. Your phone forgets the code here.", k.host);
    };
    if (s.links.length > 1) {
      const seg = el('div', 'seg');
      s.links.forEach((k, i) => {
        const b = el('button', '', k.label);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(i === pick));
        b.onclick = () => { pick = i; for (const x of seg.children) x.setAttribute('aria-pressed', String(x === b)); show(); };
        seg.append(b);
      });
      box.append(seg);
    }
    show();
    const forget = el('button', 'btn small ghost', tr('Unpair phones'));
    forget.type = 'button';
    forget.onclick = async () => { try { draw(await App.ForgetPhone()); toast(tr('Phones paired before can’t do anything now; scan the new code')); } catch (err) { toast(friendly(err), true); } };
    const push = el('p', 'hint', s.notified
      ? tr("{0} {1} a notification when a helper needs you.", s.notified, pl(s.notified, 'phone gets', 'phones get'))
      : tr('For notifications, tap Turn on in the phone page. On iPhone, add the page to the Home Screen first.'));
    box.append(qr, where, push, el('p', 'hint', tr('Your Mac has to be awake and Tiny Systems open. Anyone holding a paired phone can answer for you.')), forget, direct);
    // The relay connects in the background; show when it does.
    if (!s.relay) setTimeout(async () => { if (box.isConnected) { try { const n = await App.PhoneStatus(); if (n.on) draw(n); } catch { /* next open */ } } }, 3000);
  };
  draw(st);
  return box;
}

// tsWords says where the app's own Tailscale node stands.
function tsWords(s) {
  const name = (s.name || '').split('.')[0];
  switch (s.state) {
    case 'connected': return tr("Connected to {0}{1}{2}", s.tailnet || tr('your tailnet'), name ? tr(" as {0}", name) : '', s.ip ? ` (${s.ip})` : '');
    case 'needsLogin': return tr('Waiting for you to sign in, in the browser');
    case 'needsApproval': return tr('Waiting for your tailnet’s admin to approve this Mac');
    case 'starting': return tr('Connecting…');
    default: return tr('Not signed in');
  }
}

// tailscaleSection is the app's own node on the user's tailnet: signed
// in, greenhouses at tailnet addresses are reached through it, with no
// Tailscale app and nothing opened to the internet.
function tailscaleSection(st) {
  const box = el('div', 'ts-box');
  const draw = (s) => {
    const line = el('p', 'ts-status', tsWords(s));
    line.dataset.state = s.state;
    const fallback = el('p', 'hint sv-hint ts-link');
    fallback.hidden = true;
    const showLink = (url) => {
      if (!url) return;
      const a = el('a', '', tr('open the sign-in page'));
      a.href = '#';
      a.onclick = (e) => { e.preventDefault(); BrowserOpenURL(url); };
      fallback.replaceChildren(tr('Sign in in the browser window that opened. Didn’t open? '), a, '.');
      fallback.hidden = false;
    };
    if (s.state === 'needsLogin') showLink(s.loginURL);
    const signIn = async () => {
      // The sign-in returns when the browser part is done; meanwhile the
      // page offers the login link in case no browser window opened.
      const poll = setInterval(async () => {
        try { const n = await App.TailnetStatus(); if (n.state === 'needsLogin') showLink(n.loginURL); } catch { /* next tick */ }
      }, 1500);
      try {
        const n = await App.TailnetSignIn();
        draw(n);
        toast(tr('On your tailnet: greenhouses there are reachable from the app'));
      } catch (err) {
        toast(friendly(err), true);
        try { draw(await App.TailnetStatus()); } catch { /* keep what's shown */ }
      } finally { clearInterval(poll); }
    };
    const signOut = async () => {
      try { draw(await App.TailnetSignOut()); toast(tr('Signed out of Tailscale')); } catch (err) { toast(friendly(err), true); }
    };
    const on = s.state === 'connected' || s.state === 'needsApproval';
    box.replaceChildren(line,
      el('p', 'hint sv-hint', tr('Reach greenhouses on your tailnet without the Tailscale app; nothing is opened to the internet. Only connections to tailnet addresses go through it.')),
      fallback,
      ...(s.error ? [el('p', 'hint sv-hint warn', s.error)] : []),
      gsRow(on ? gsBtn(tr('Sign out'), signOut) : gsBtn(tr('Sign in'), signIn, 'btn small primary')));
  };
  draw(st);
  return box;
}

// renderSettings draws the Settings page. Each switch saves the moment
// it changes: a page has no Save button to forget.
async function renderSettings() {
  const page = $('#sv');
  let cur, updater, phone, tailnet;
  try { [cur, updater, phone, tailnet] = await Promise.all([App.GetSettings(), App.Updater(), App.PhoneStatus(), App.TailnetStatus().catch(() => ({ state: 'off' }))]); } catch (err) {
    page.replaceChildren(el('p', 'gv-note', tr("Couldn’t read the settings: {0}", friendly(err))));
    return;
  }
  if (state.view !== 'settings') return;
  const vals = { openAtLogin: !!cur.openAtLogin, startVMs: !!cur.startVMs, checkUpdates: !!cur.checkUpdates, autoUpdate: !!cur.autoUpdate, language: cur.language || 'system' };
  // The language list names each language in its own words; System
  // follows this Mac. A change reloads the page in the new language.
  const langPick = () => {
    const sel = el('select', 'sv-lang');
    sel.name = 'language';
    sel.setAttribute('aria-label', tr('Language'));
    for (const [code, name] of [['system', tr('System')], ...LANGUAGES]) sel.append(new Option(name, code, false, code === vals.language));
    sel.onchange = async () => {
      const was = vals.language;
      vals.language = sel.value;
      try {
        await App.SaveSettings({ ...vals });
        const sys = await App.SystemLanguages().catch(() => []);
        if (!setLanguage(pickLanguage(vals.language, sys || []))) toast(tr('Saved'));
        else location.reload();
      } catch (err) { vals.language = was; sel.value = was; toast(friendly(err), true); }
    };
    return sel;
  };
  const check = (name, label) => {
    const l = el('label', 'check');
    const c = el('input');
    c.type = 'checkbox'; c.name = name; c.checked = vals[name];
    c.onchange = async () => {
      vals[name] = c.checked;
      try { await App.SaveSettings({ ...vals }); toast(tr('Saved')); } catch (err) { vals[name] = !c.checked; c.checked = !c.checked; toast(friendly(err), true); }
    };
    l.append(c, label);
    return l;
  };
  const head = el('header', 'gv-head');
  const words = el('div');
  const st = el('div', 'gv-title');
  st.append(pageBack(), el('h1', '', tr('Settings')));
  words.append(st, el('p', '', tr('How Tiny Systems behaves on this Mac.')));
  head.append(words);
  const section = (title, ...body) => {
    const sc = el('section', 'sv-card');
    sc.append(sectionHead(title), ...body);
    return sc;
  };
  page.replaceChildren(head,
    section(tr('This Mac'),
      check('openAtLogin', tr('Open Tiny Systems when you log in')),
      check('startVMs', tr('Start this Mac’s greenhouses when the app opens')),
      el('p', 'hint sv-hint', tr('Closing the window keeps Tiny Systems running, so helpers can still reach you. Quit with ⌘Q.'))),
    section(tr('Language'),
      langPick(),
      el('p', 'hint sv-hint', tr('The app’s language. System follows this Mac’s languages.'))),
    section(tr('Updates'),
      check('checkUpdates', tr('Tell me when a new version is out')),
      ...(updater ? [check('autoUpdate', tr('Install updates automatically when the app quits'))] : [])),
    section(tr('Tailscale'), tailscaleSection(tailnet)),
    section(tr('Phone'), phoneSection(phone)),
    section(tr('Help'),
      el('p', 'hint sv-hint', tr('Each part of the app has a ? that explains it, and opens that card by itself the first time you see it.')),
      gsRow(gsBtn(tr('Show tips again'), () => { tipsReset(); toast(tr('Tips will show again in each part of the app')); }))));
}

// renderBadge counts what needs you: the Helpers button for the
// greenhouse on show, the Dock and the window title for all of them.
function renderBadge() {
  const n = state.targets.reduce((a, x) => a + needCount(keyOf(x)), 0);
  const here = needCount(keyOf(workspaceTarget() || {}));
  const b = $('#helpers-badge');
  b.hidden = !here;
  b.textContent = String(here);
  const btn = b.closest('.top-btn');
  const label = here ? tr("Helpers, {0} {1} you", here, pl(here, 'needs', 'need')) : tr('Helpers');
  btn.setAttribute('aria-label', label);
  setTitle(btn, label);
  document.title = n ? tr("Tiny Systems ({0})", n) : tr('Tiny Systems');
  if (renderBadge.n !== n) { renderBadge.n = n; App.SetBadge(n).catch(() => {}); }
}

/* Filters and search */

let searchTimer = 0;
$('#search').oninput = (e) => {
  state.query = e.target.value;
  $('#search-clear').hidden = !state.query;
  // What a search finds is in the list, whatever page it was typed on.
  if (state.view !== 'helpers' && state.query) { state.from = null; state.garden = null; setView('helpers'); }
  if (state.view === 'helpers') showList();
  renderList();
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => searchConversations(state.query.trim()), 400);
};
// × (or Esc in the field) empties the search and shows every helper again.
function clearSearch() {
  const box = $('#search');
  box.value = '';
  box.dispatchEvent(new Event('input'));
  box.focus();
}
$('#search-clear').onclick = (e) => { e.preventDefault(); clearSearch(); };
$('#search').addEventListener('keydown', (e) => { if (e.key === 'Escape' && e.target.value) { e.stopPropagation(); clearSearch(); } });

/* Notifications */

const lastAsk = {};
function notify() {
  for (const t of state.targets) {
    const k = keyOf(t);
    const now = state.fleets[k]?.needsYou ?? 0;
    if (lastAsk[k] !== undefined && now > lastAsk[k]) App.Notify('Tiny Systems', `A helper in ${gardenName(t)} needs you`);
    lastAsk[k] = now;
  }
  watchRuns();
}

/* Playbook runs */

// state.runs[key] = { list, at, err } is the last read of a greenhouse's
// runs; runForms[key] is its new-run form while open.
state.runs = {};
const runForms = {};
const runDecided = {}; // `${key}/${lead}` → decision, for the notification

async function readRuns(key, t) {
  const cur = state.runs[key] || {};
  try {
    const list = await App.Runs(t);
    for (const r of list || []) {
      const id = `${key}/${r.lead}`;
      if (r.decided && runDecided[id] === null) {
        App.Notify('Tiny Systems', `${r.title || r.playbook} decided: ${r.decision} (${voteWords(r)})`);
        toast(tr("{0} decided: {1}", r.title || r.playbook, r.decision));
      }
      runDecided[id] = r.decided ? r.decision : null;
    }
    state.runs[key] = { list: list || [], at: Date.now() };
  } catch (e) {
    state.runs[key] = { ...cur, err: friendly(e), at: Date.now() };
  }
  return state.runs[key];
}

// watchRuns rereads, every half minute, the greenhouses with a run still
// voting, so its decision notifies even when its greenhouse isn't on show.
function watchRuns() {
  for (const t of state.targets) {
    const key = keyOf(t);
    const r = state.runs[key];
    if (r?.list?.some((x) => x.open) && Date.now() - r.at > 30000 && !r.reading) {
      r.reading = true;
      readRuns(key, t).finally(() => { if (state.runs[key]) state.runs[key].reading = false; });
    }
  }
}

function voteWords(r) {
  const n = Object.values(r.votes || {}).reduce((a, b) => a + b, 0);
  return tr("{0} of {1}, quorum {2}", r.votes?.[r.decision] || 0, n, r.quorum);
}

// The list reads the runs of the greenhouse on show at most every 5 s
// (wantRuns), one read at a time; rereadRuns reads them now. Either way
// the list, and the run's page if one is open, follow.
const RUNS_EVERY = 5000;
function wantRuns(t) {
  const r = state.runs[keyOf(t)];
  if (r?.reading || (r && Date.now() - r.at < RUNS_EVERY)) return;
  rereadRuns(t);
}
function rereadRuns(t) {
  const key = keyOf(t);
  const r = state.runs[key];
  state.runs[key] = { ...(r || {}), reading: true, at: r?.at || 0 };
  return readRuns(key, t).finally(() => {
    if (state.runs[key]) state.runs[key].reading = false;
    renderList();
    if (state.view === 'helpers' && state.runSel?.key === key) renderPane();
  });
}

// listRuns are greenhouse key's runs as last read: none before the first
// read, and a read that failed keeps the ones read before it.
const listRuns = (key) => state.runs[key]?.list || [];

// runMembers are the helpers that lead or sit in one of greenhouse key's
// runs, by name: the list shows their run in their place.
function runMembers(key) {
  const out = new Set();
  for (const run of listRuns(key)) {
    out.add(run.lead);
    for (const s of run.seats || []) if (!s.human) out.add(s.name);
  }
  return out;
}

const runName = (run) => run.title || run.playbook;
const runOptions = (run) => (run.options?.length ? run.options : Object.keys(run.votes || {}));
const votedCount = (run) => (run.seats || []).filter((s) => s.state === 'voted').length;
function runStatus(run) {
  if (run.decided) return { text: tr("Decided: {0}", run.decision), cls: 'ok' };
  if (run.open) return { text: tr("Voting · {0}", left(run.deadline)), cls: 'live' };
  return { text: tr('No decision'), cls: 'off' };
}

// runState is how a run stands for you, taking the most urgent state of
// its lead and seats (they have no rows of their own to say so), open or
// finished: one of them asks you (a question, a draft, a permission
// prompt): needs; else one of them is stuck: stuck; else, while it
// votes, a teammate's seat waits: waits (grey, not counted as needing
// you). why says it in words, who names the helper.
// except leaves one helper out (the seat you are on).
function runState(run, byName, except = '') {
  const members = [run.lead, ...(run.seats || []).filter((s) => !s.human).map((s) => s.name)]
    .filter((n) => n !== except && byName.has(n)).map((n) => ({ ...byName.get(n), kind: plantKind(byName.get(n)) }));
  const role = (r) => (r.name === run.lead ? tr('the lead') : tr('a seat'));
  const asks = members.find(needsYou);
  if (asks) return { needs: true, why: tr("{0} asks you", role(asks)), who: asks.name };
  const stuck = members.find((r) => r.kind === 'fail');
  if (stuck) return { stuck: true, why: tr("{0} is stuck", role(stuck)), who: stuck.name };
  // A teammate's seat is theirs to answer, not yours: said, in grey.
  if (run.open && (run.seats || []).some((s) => s.human && s.state === 'pending')) return { waits: true, why: tr('waiting on a teammate'), who: '' };
  return {};
}
const fleetByName = (key) => new Map((state.fleets[key]?.rows || []).map((r) => [r.name, r]));
function runNeedsYou(key, lead, except = '') {
  const run = listRuns(key).find((x) => x.lead === lead);
  return !!run && !!runState(run, fleetByName(key), except).needs;
}

// runRows are greenhouse key's runs as rows for sortRows: kind run, named
// by the lead, in the lead's project, as old as the run, standing as its
// most urgent member does.
function runRows(key, byName) {
  return listRuns(key).map((run) => ({
    key, name: run.lead, kind: 'run', run, ...runState(run, byName),
    channel: byName.has(run.lead) ? projectOf(byName.get(run.lead), byName) : '', age: ago(run.startedAt),
  }));
}

// needCount is how many things in greenhouse key need you, each once: a
// helper, or a run (however many of its lead and seats ask).
function needCount(key) {
  const rows = state.fleets[key]?.rows || [];
  const byName = new Map(rows.map((r) => [r.name, r]));
  const members = runMembers(key);
  return rows.filter((r) => !members.has(r.name) && needsYou(r)).length + runRows(key, byName).filter((r) => r.needs).length;
}

// The run mark: a lead with seats around it, as the map draws a run.
function runMark(size = 14) {
  const m = el('span', 'run-mark');
  m.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="13" r="3"/><circle cx="12" cy="3.8" r="1.8"/><circle cx="4" cy="18.6" r="1.8"/><circle cx="20" cy="18.6" r="1.8"/><path d="M12 5.6V10M5.6 17.6l3.8-2.6M18.4 17.6l-3.8-2.6"/></svg>`;
  return m;
}

// voteBar is a run's votes in a row: each option's share of the seats in
// its colour, and the quorum line.
function voteBar(run) {
  const opts = runOptions(run);
  const total = (run.seats || []).length || 1;
  const bar = el('span', 'run-vote');
  bar.setAttribute('aria-hidden', 'true');
  opts.forEach((o, i) => {
    const n = run.votes?.[o] || 0;
    if (!n) return;
    const seg = el('span', `run-vote-seg o${i % 4}`);
    seg.style.width = `${(n / total) * 100}%`;
    bar.append(seg);
  });
  const q = el('span', 'run-vote-q');
  q.style.left = `${Math.min(run.quorum / total, 1) * 100}%`;
  bar.append(q);
  return bar;
}

// The assistant a seat runs, from the name the run gives it.
const seatAgent = (s) => (/codex/i.test(s.who) ? 'codex' : /gemini/i.test(s.who) ? 'gemini' : 'claude');

// runRowEl is a run's row of the table: its mark, name and seats; the
// vote and how many have voted; its assistants; how it stands and its
// question. A click (or Enter) opens the run's page. No buttons.
function runRowEl(r, { project = '' } = {}) {
  const run = r.run;
  const b = el('div', 'row run' + (r.needs ? ' needs' : ''));
  b.setAttribute('role', 'row');
  b.tabIndex = 0;
  b.dataset.run = `${r.key}/${run.lead}`;
  b.dataset.kind = 'run';
  b.setAttribute('aria-current', String(state.runSel?.key === r.key && state.runSel?.lead === run.lead));
  if (r.stuck) b.dataset.kind = 'run-fail';
  const cell = (cls, text) => { const c = el('div', cls, text); c.setAttribute('role', 'cell'); return c; };
  const seats = (run.seats || []).length;
  const name = cell('c-name');
  const rn = el('span', 'rn', runName(run));
  rn.title = runName(run);
  name.append(runMark(), rn, el('span', 'run-sub', tr("run · {0} {1}", seats, pl(seats, 'seat', 'seats'))));
  const st = cell('c-state');
  const voted = votedCount(run);
  const votes = tr("{0} of {1} seats have voted; {2} votes decide", voted, seats, run.quorum);
  // One of its helpers asks you or is stuck: that, in words, before the vote.
  if (r.needs || r.stuck) {
    const kind = r.needs ? 'ask' : 'fail';
    st.append(glyph(kind, 14), el('span', `st st-${kind}`, r.why));
    st.title = tr("{0}{1}. {2}", cap(r.why), r.who ? ` (${helperName(r.who)})` : '', votes);
  } else if (r.waits) {
    st.append(glyph('wait', 14), el('span', 'st st-wait', r.why));
    st.title = tr("A teammate’s seat is waiting for an answer. {0}", votes);
  } else {
    st.append(voteBar(run), el('span', 'run-count', tr("{0} of {1}", voted, seats)));
    st.title = votes;
  }
  const ag = cell('c-agent');
  for (const a of [...new Set((run.seats || []).filter((s) => !s.human).map(seatAgent))]) ag.append(agentMark(a));
  const status = runStatus(run);
  const detail = tr("{0} · {1}", status.text, run.inputKind === 'pr' ? tr("on {0}", run.input) : run.input);
  const latest = cell('c-latest');
  const lt = el('span', 'latest', detail);
  lt.title = detail;
  latest.append(lt);
  b.append(name, st, cell('c-project', project), ag, latest, cell('c-when', ageWord(r.age)));
  b.onclick = () => showRun(r.key, run.lead);
  b.onkeydown = (e) => {
    if (e.target !== b || e.metaKey || e.altKey || e.ctrlKey || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    showRun(r.key, run.lead);
  };
  return b;
}

// showRun fills the window with a run, where a helper would be: from its
// row, previous and next, the map, or back from one of its seats.
function showRun(key, lead) {
  if (state.view !== 'helpers') { state.garden = null; setView('helpers'); }
  closeTerminal();
  showItem();
  state.sel = null;
  state.macSel = null;
  state.fromRun = null;
  state.runSel = { key, lead };
  if (key !== keyOf(workspaceTarget() || {})) pickWorkspace(targetOf(key) || workspaceTarget());
  const t = targetOf(key);
  if (t) wantRuns(t);
  renderList();
  renderPane();
}

// openSeat opens a helper of the run (a seat, or its lead) with a way
// back to the run.
function openSeat(key, lead, name) {
  state.fromRun = { key, lead, name };
  select(key, name);
}

// renderRunPane draws the open run: its sub-bar (back to the list, the
// run's mark, name and state, its place in the list) and its page.
function renderRunPane(body) {
  const { key, lead } = state.runSel;
  const t = targetOf(key);
  const got = state.runs[key];
  const run = (got?.list || []).find((x) => x.lead === lead);
  // A read that answered without it: the run has gone (its lead was
  // deleted). The list is the page again.
  if (!t || (!run && got?.list && !got.err && !got.reading)) {
    state.runSel = null;
    body.dataset.for = '';
    body.replaceChildren();
    if (state.focus === 'item') showList();
    renderList();
    return;
  }
  const id = `run:${key}/${lead}`;
  // Drawn again only when what it shows has changed, so the keyboard stays
  // where it is (and what you read stays put) through the refreshes.
  const rows = state.fleets[key]?.rows || [];
  const sig = JSON.stringify([run || null, run ? '' : got?.err || '', run && runStatus(run).text, gardenName(t),
    rows.filter((r) => r.name === lead || run?.seats?.some((s) => s.name === r.name)).map((r) => `${r.name}:${needsYou(r) ? 1 : 0}:${plantKind(r)}`).sort(),
    listRuns(key).filter((x) => x.over && !x.cleaned).length,
    listPlace(), listOrder.length, othersNeedingYou().length]);
  if (body.dataset.for === id && body.dataset.sig === sig && body.querySelector('#run-page')) return;
  body.dataset.sig = sig;
  const keep = body.dataset.for === id ? body.querySelector('#run-page')?.scrollTop : null;
  body.dataset.for = id;
  body.dataset.kind = 'run';
  const bar = el('div', 'tabbar run-tabbar');
  const who = el('div', 'who');
  const nm = el('span', 'who-name', run ? runName(run) : helperName(lead));
  who.append(runMark(16), nm, el('span', 'where', tr("· {0}", gardenName(t))));
  const st = run ? runStatus(run) : null;
  bar.append(backBtn(), who, st ? el('span', `pill run-pill ${st.cls}`, st.text) : '', el('div', 'fill'), ...stepper());
  const page = el('div', 'run-page');
  page.id = 'run-page';
  const col = el('div', 'run-col');
  if (run) col.append(...runPage(key, t, run));
  else if (got?.err) col.append(el('p', 'hint warn', tr("Couldn’t read the runs: {0}", got.err)), gsRow(gsBtn(tr('Try again'), () => rereadRuns(t))));
  else col.append(pageLoading(tr('Reading the run…')));
  page.append(col);
  body.replaceChildren(bar, page);
  if (keep != null) page.scrollTop = keep;
}

// runPage is a run's page: what a run is, its question, the votes against
// the quorum, a tile per seat (the lead's first), the lead's summary, and
// what you can do.
function runPage(key, t, run) {
  const out = [];
  const byName = new Map((state.fleets[key]?.rows || []).map((r) => [r.name, r]));
  const [rq, rslot] = tip('runs');
  const what = el('p', 'run-what', tr('A run puts one question to several assistants: each seat votes on its own, and enough matching votes decide.'));
  what.append(rq);
  out.push(what, rslot);
  out.push(el('p', 'run-kind', run.inputKind === 'pr' ? tr('Pull request') : tr('Question')), el('h2', 'run-q', run.input));

  const opts = runOptions(run);
  const total = (run.seats || []).length || 1;
  const bars = el('div', 'run-bars');
  opts.forEach((o, i) => {
    const n = run.votes?.[o] || 0;
    const b = el('div', 'run-bar' + (run.decided && run.decision === o ? ' won' : ''));
    const track = el('div', 'run-track');
    const fill = el('div', `run-fill o${i % 4}`);
    fill.style.width = `${(n / total) * 100}%`;
    const q = el('div', 'run-quorum');
    q.style.left = `${Math.min(run.quorum / total, 1) * 100}%`;
    q.title = tr("Quorum: {0}", run.quorum);
    track.append(fill, q);
    b.append(el('span', 'run-opt', o), track, el('span', 'run-n', String(n)));
    bars.append(b);
  });
  out.push(bars, el('p', 'hint', tr("{0} of {1} seats have voted. {2} votes for one answer decide.", votedCount(run), total, run.quorum)));

  // What makes its row amber (or stuck), said above the tiles: the tile
  // it names is marked, one click away.
  const why = runState(run, byName);
  if (why.who) {
    const whom = why.who === run.lead ? tr('The lead') : tr("{0}’s seat", (run.seats || []).find((s) => s.name === why.who)?.who || helperName(why.who));
    out.push(el('p', `run-needs ${why.needs ? 'ask' : 'fail'}`, why.needs ? tr("{0} asks you: open its tile to answer.", whom) : tr("{0} is stuck: open its tile to see why.", whom)));
  } else if (why.waits) out.push(el('p', 'run-needs wait', tr('A teammate’s seat is waiting for an answer.')));
  const seats = el('div', 'run-seats');
  seats.append(seatTile(key, run, { name: run.lead, lead: true }, byName));
  for (const s of run.seats || []) seats.append(seatTile(key, run, s, byName));
  out.push(seats);

  if (run.summary) {
    const sum = el('section', 'run-summary');
    sum.append(el('h3', '', tr('Lead’s summary')), el('p', '', run.summary));
    out.push(sum);
  }
  if (run.error) out.push(el('p', 'hint warn', run.error));
  const open = gsBtn(tr('Open the lead’s chat'), () => openSeat(key, run.lead, run.lead));
  if (!byName.has(run.lead)) { open.disabled = true; open.title = tr('Its lead isn’t in the greenhouse any more'); }
  // A finished run still holding its seats: delete them (each lead keeps
  // the count and its conversation).
  // Clean up deletes the seats of every finished run in the greenhouse,
  // and says so: this run's alone only when it is the only one.
  const held = listRuns(key).filter((x) => x.over && !x.cleaned);
  const only = held.length === 1 && held[0].lead === run.lead;
  const clean = run.over && held.length ? gsBtn(only ? tr('Clean up this run’s seats') : tr("Clean up all finished runs’ seats ({0} {1})", held.length, pl(held.length, 'run', 'runs')), () => cleanRuns(t, held.length)) : null;
  if (clean) clean.title = tr("Delete the seats of {0}; each run keeps its count and its lead", only ? tr('this finished run') : tr("the {0} finished runs in this greenhouse", held.length));
  out.push(gsRow(open, clean));
  return out;
}

// seatTile is one seat of a run (or its lead, marked): who, and how it
// voted. A seat whose helper is in the greenhouse opens its chat; one
// that isn't (not started, or removed) and a teammate's seat don't.
function seatTile(key, run, s, byName) {
  const opts = runOptions(run);
  const voted = s.state === 'voted';
  const there = !s.human && byName.has(s.name);
  const cls = s.lead ? 'lead' : voted ? `o${Math.max(0, opts.indexOf(s.decision)) % 4}` : `s-${(s.state || '').replace(/\s+/g, '-')}`;
  const tile = el(there ? 'button' : 'div', `run-seat ${cls}${there ? '' : ' off'}`);
  const who = s.lead ? helperName(run.lead) : s.human ? (s.by ? tr("Teammate {0}", s.by) : tr('Teammate')) : s.who;
  tile.append(el('b', '', who), el('span', '', s.lead ? tr('lead · counts the votes') : voted ? s.decision : s.state));
  if (!there && !s.human) tile.append(el('em', 'seat-gone', tr('not there')));
  // A lead or seat that asks you or is stuck says so on its tile.
  const row = there ? byName.get(s.name) : null;
  const mark = row && (needsYou(row) ? 'asks' : plantKind(row) === 'fail' ? 'stuck' : '');
  if (mark) {
    tile.classList.add(mark);
    tile.append(el('em', 'seat-flag', mark === 'asks' ? tr('asks you') : tr('stuck')));
  }
  const about = s.lead ? '' : [s.role, s.state, voted && !s.human ? `confidence ${s.confidence}, ${s.findings} findings` : '', s.by ? `by ${s.by}` : ''].filter(Boolean).join(' · ');
  if (there) {
    tile.type = 'button';
    tile.title = [about, tr('Open {0}’s chat', s.lead ? tr('the lead') : who)].filter(Boolean).join('\n');
    tile.onclick = () => openSeat(key, run.lead, s.name);
  } else {
    tile.title = [about, s.human ? 'A teammate’s seat: it is answered as a question, not by a helper'
      : run.cleaned ? 'Its helper was deleted when the finished seats were cleaned up'
        : 'No helper by this name in the greenhouse: it hasn’t started yet, or it was removed'].filter(Boolean).join('\n');
  }
  return tile;
}

// cleanRuns deletes the seats of greenhouse t's finished runs (runs of
// them), says what it did, and reads the runs and helpers again.
async function cleanRuns(t, runs) {
  try {
    const gone = await App.CleanRuns(t);
    toast(gone?.length ? tr("Deleted {0} finished {1} from {2} {3}; the counts are kept", gone.length, pl(gone.length, 'seat', 'seats'), runs, pl(runs, 'run', 'runs')) : tr('Nothing to clean'));
  } catch (err) { toast(friendly(err), true); }
  await rereadRuns(t);
  await askFleet(t);
}

function left(deadline) {
  const m = Math.round((new Date(deadline).getTime() - Date.now()) / 60000);
  if (!isFinite(m)) return '';
  if (m <= 0) return tr('time’s up');
  return m < 60 ? tr("{0}m left", m) : tr("{0}h {1}m left", Math.floor(m / 60), m % 60);
}

// usable: a playbook this greenhouse can run now, so it can be picked.
const usable = (b) => !b.error && !(b.unready || []).length;

// runNeed turns tiny's reason a playbook can't run here into a short step
// and the tab of the greenhouse's page that takes it. A reason it doesn't
// know keeps its own words.
function runNeed(w) {
  const raw = String(w || '').trim();
  let m = raw.match(/signed in to ([^;,.]+?)\s*[;,.]/i);
  if (m) return { key: `sign:${m[1].toLowerCase()}`, text: tr("Sign in to {0}", title(m[1].trim())), short: tr("{0} sign-in", title(m[1].trim())), tab: 'assistants', go: tr('Open Sign-ins'), raw };
  m = raw.match(/allow-list lacks hosts (\S+) needs/i);
  if (m) return { key: `net:${m[1].toLowerCase()}`, text: tr("Let {0} reach the sites it needs", title(m[1])), short: tr("{0} internet access", title(m[1])), tab: 'internet', go: tr('Open Internet'), raw };
  const text = raw.split(';')[0];
  return { key: `raw:${raw}`, text: title(text), short: text, raw };
}

function runForm(t, redraw, done) {
  const key = keyOf(t);
  const st = runForms[key];
  const sec = el('div', 'run-form');
  if (!st.books) {
    sec.append(pageLoading(tr('Reading playbooks…')));
    App.Playbooks(t).then((b) => { st.books = b || []; st.playbook = st.playbook || st.books.find(usable)?.name; redraw(true); })
      .catch((e) => { st.books = []; st.err = friendly(e); redraw(true); });
    return sec;
  }
  const form = el('form', 'run-fields');
  const pick = el('div', 'run-books');
  pick.setAttribute('role', 'radiogroup');
  pick.setAttribute('aria-label', tr('Playbook'));
  for (const b of st.books) {
    const l = el('label', 'run-book' + (usable(b) ? '' : ' broken') + (st.playbook === b.name ? ' on' : ''));
    const r = el('input');
    r.type = 'radio'; r.name = 'playbook'; r.value = b.name; r.checked = st.playbook === b.name; r.disabled = !usable(b);
    r.onchange = () => { st.playbook = b.name; st.check = st.checkErr = ''; redraw(); };
    const shape = b.error ? tr("Can’t be used: {0}", b.error) : tr("{0} {1}{2} · quorum {3} · up to {4} min", b.seats, pl(b.seats, 'assistant', 'assistants'), b.people ? tr(" + {0} {1}", b.people, pl(b.people, 'teammate', 'teammates')) : '', b.quorum, b.maxMinutes);
    l.append(r, el('b', '', b.title || b.name), el('span', '', b.description || ''), el('span', 'hint', shape + (b.team ? tr(' · this greenhouse’s own') : '')));
    // What it still needs, in a few words; the steps are above the list.
    if (b.unready?.length) {
      const why = el('span', 'hint warn run-why', tr("Needs {0}", b.unready.map((w) => runNeed(w).short).join(' and ')));
      why.title = b.unready.join('\n');
      l.append(why);
    }
    pick.append(l);
  }
  // What keeps playbooks from running here, each step once, with the
  // way to it, before the list.
  const needs = new Map();
  for (const b of st.books) if (!b.error) for (const w of b.unready || []) { const n = runNeed(w); if (!needs.has(n.key)) needs.set(n.key, n); }
  if (needs.size) {
    const none = !st.books.some(usable);
    const box = el('div', 'run-needs');
    box.append(el('p', 'run-needs-h', none ? tr('No playbook can run in this greenhouse yet. To run them:') : tr('Some playbooks can’t run here yet. To run them:')));
    const ul = el('ul');
    for (const n of needs.values()) {
      const li = el('li');
      li.title = n.raw;
      li.append(el('span', '', n.text));
      if (n.tab) {
        const b = el('button', 'btn small', n.go);
        b.type = 'button';
        b.onclick = () => { $('#run-dialog').close(); gardenSettings(t, n.tab); };
        li.append(b);
      }
      ul.append(li);
    }
    box.append(ul);
    form.append(box);
  }
  form.append(pick);
  const book = st.books.find((b) => b.name === st.playbook && usable(b));
  if (book) {
    const isPR = book.input === 'pr';
    const inp = isPR ? el('input') : el('textarea');
    inp.name = 'input';
    inp.required = true;
    inp.value = st.input || '';
    inp.placeholder = isPR ? 'owner/repo#123' : tr('The question to decide, e.g. Should we commit vendor/ for the CLI?');
    if (!isPR) inp.rows = 3;
    inp.oninput = () => { st.input = inp.value; st.check = st.checkErr = ''; };
    const l = el('label', 'field');
    l.append(isPR ? tr('Pull request') : tr('Question'), inp);
    form.append(l);
    const more = el('details', 'advanced');
    more.open = !!(st.seats || st.quorum || st.for);
    more.append(el('summary', '', tr('Seats and quorum')));
    const num = (label, k, ph) => { const f = field(label, k, { type: 'number', min: 1, max: 12, placeholder: String(ph), value: st[k] || '' }, 'optional'); f.querySelector('input').oninput = (e) => { st[k] = e.target.value; st.check = ''; }; return f; };
    const row = el('div', 'row2');
    row.append(num(tr('Assistant seats'), 'seats', book.seats), num(tr('Votes to decide'), 'quorum', book.quorum));
    more.append(row);
    if (book.people) {
      const f = field(tr('Teammate seats are for'), 'for', { placeholder: tr('anyone with access, or e.g. anna, group:backend'), value: st.for || '' }, 'optional');
      f.querySelector('input').oninput = (e) => { st.for = e.target.value; st.check = ''; };
      more.append(f);
    }
    form.append(more);
  }
  const req = () => ({ playbook: st.playbook, input: (st.input || '').trim(), seats: Number(st.seats) || 0, quorum: Number(st.quorum) || 0,
    for: (st.for || '').split(',').map((x) => x.trim()).filter(Boolean) });
  if (st.check) {
    const c = el('div', 'run-check');
    c.append(el('p', '', st.check));
    form.append(c);
  }
  if (st.checkErr) form.append(el('p', 'hint warn', st.checkErr));
  if (st.err) form.append(el('p', 'hint warn', st.err));
  const go = el('button', 'btn small primary', st.starting ? tr('Starting…') : st.check ? tr('Start run') : st.checking ? tr('Checking…') : tr('Check'));
  go.type = 'submit';
  go.disabled = !book || st.checking || st.starting;
  const cancel = gsBtn(tr('Cancel'), () => dismiss($('#run-dialog')));
  form.append(gsRow(go, cancel));
  if (st.check) form.append(el('p', 'hint', book?.input === 'pr' ? tr('The pull request is fetched with this Mac’s git access and copied into each seat; no helper gets a GitHub token.') : tr('Each seat is a helper in this greenhouse until the run is cleaned up.')));
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!st.check) {
      st.checking = true; st.checkErr = ''; redraw();
      try { st.check = await App.CheckRun(t, req()); } catch (err) { st.checkErr = friendly(err); }
      st.checking = false; redraw();
      return;
    }
    st.starting = true; redraw();
    try {
      await App.StartRun(t, req());
      toast(tr('Run started'));
      runForms[key] = { books: st.books };
      done();
      // Its row takes the place of its lead and seats: the runs first.
      await rereadRuns(t);
      await askFleet(t);
      return;
    } catch (err) {
      st.starting = false; st.check = ''; st.checkErr = friendly(err);
    }
    redraw();
  };
  sec.append(form);
  return sec;
}

// The New run dialog: opened from any New menu, so a run starts wherever
// you are. After it starts, its greenhouse's list shows it as a row.
let runFor = null;
function openRun(target) {
  const live = state.targets.filter((t) => !state.fleets[keyOf(t)]?.error);
  if (!live.length) { toast(tr('Add a greenhouse first: that’s where runs happen.'), true); return; }
  const pick = target ? keyOf(target) : state.garden || state.sel?.key;
  runFor = live.find((t) => keyOf(t) === pick) || live[0];
  const key = keyOf(runFor);
  runForms[key] = {}; // read playbooks afresh: a sign-in since last time changes what can run
  drawRun();
  openModal($('#run-dialog'));
}

function drawRun(loaded) {
  const d = $('#run-dialog');
  const t = runFor;
  const key = keyOf(t);
  const box = el('div', 'run-dlg');
  box.append(el('h2', '', tr('New run')));
  const live = state.targets.filter((x) => !state.fleets[keyOf(x)]?.error);
  if (live.length > 1) {
    const sel = el('select');
    sel.replaceChildren(...live.map((x) => new Option(gardenName(x), keyOf(x))));
    sel.value = key;
    sel.onchange = () => {
      runFor = live.find((x) => keyOf(x) === sel.value);
      runForms[sel.value] = {};
      drawRun();
    };
    const l = el('label', 'field');
    l.append(tr('Greenhouse'), sel);
    box.append(l);
  }
  box.append(runForm(t, drawRun, () => {
    d.close();
    goToList(t);
  }));
  $('#run-body').replaceChildren(box);
  // Playbooks just arrived: what they preselect isn't something typed.
  if (loaded) settle(d);
}

/* Map */

// The map draws every greenhouse at once: a zone per namespace, each run
// as its lead joined to its seats (coloured by vote as votes land), the
// other helpers as dots, and teammates as people. Under it, greenhouses
// found in the same clusters that aren't added yet.
const mapState = { found: null, finding: false, at: 0 };
const SVG_NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}) => { const n = document.createElementNS(SVG_NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };

async function renderMap() {
  if (state.view !== 'map') return;
  const mv = $('#mv');
  const targets = state.targets || [];
  // Runs for every reachable greenhouse, read at most every 10 s here. The
  // map draws now with what's known and again once they're in, so opening
  // it never waits on the slowest cluster.
  const reads = targets.map((t) => {
    const key = keyOf(t);
    const r = state.runs[key];
    if (state.fleets[key]?.error || (r && (r.reading || Date.now() - r.at < 10000))) return null;
    state.runs[key] = { ...(r || {}), reading: true, at: r?.at || 0 };
    return readRuns(key, t).finally(() => { if (state.runs[key]) state.runs[key].reading = false; });
  }).filter(Boolean);
  if (reads.length) Promise.allSettled(reads).then(() => renderMap());
  // A cluster that couldn't be reached is tried again on its own a while
  // later, so a blip at startup doesn't stay on screen.
  const stale = mapState.found && Object.keys(mapState.found.errors || {}).length && Date.now() - mapState.at > 30000;
  if ((!mapState.found || stale) && !mapState.finding) findGreenhouses();

  // Its heading, with Back, is built once and stays: the map redraws on
  // every refresh, and a Back with focus or under a press must survive.
  if (!renderMap.head) {
    const head = el('header', 'gv-head mv-head');
    const hd = el('div');
    const mh = el('h1', '', tr('Map'));
    const [mq, mslot] = tip('map');
    mh.append(mq);
    const mt = el('div', 'gv-title');
    mt.append(pageBack(), mh);
    hd.append(mt, el('p', '', tr('Every greenhouse you’ve added, live: who is working, which runs are voting, and who has answered.')));
    head.append(hd);
    renderMap.head = [head, mslot];
  }
  const [head, mslot] = renderMap.head;
  const zones = el('div', 'mv-zones');
  for (const t of targets) zones.append(mapZone(t));
  if (!targets.length) zones.append(el('p', 'runs-empty', tr('No greenhouses yet.')));
  if (mv.firstChild !== head || head.nextSibling !== mslot) mv.replaceChildren(head, mslot);
  while (mslot.nextSibling) mslot.nextSibling.remove();
  mv.append(zones, mapFound());
}

function mapZone(t) {
  const key = keyOf(t);
  const f = state.fleets[key];
  const runs = state.runs[key]?.list || [];
  const zone = el('section', 'mv-zone' + (f?.error ? ' off' : ''));
  const top = el('button', 'mv-zone-head');
  top.onclick = () => { const t = targetOf(key); if (t) openGarden(t); };
  const live = runs.filter((r) => r.open).length;
  top.append(el('b', '', gardenName(t)), el('span', '', ghState(t).where),
    el('span', 'mv-zone-count', f?.error ? 'unreachable' : tr("{0} {1}{2}", (f?.rows || []).length, pl((f?.rows || []).length, 'helper', 'helpers'), runs.length ? tr(" · {0}", live ? tr("{0} voting", live) : tr("{0} {1}", runs.length, pl(runs.length, 'run', 'runs'))) : '')));
  zone.append(top);
  if (f?.error) return zone;
  const body = el('div', 'mv-zone-body');
  const inRun = new Set();
  for (const r of runs) { inRun.add(r.lead); for (const s of r.seats || []) inRun.add(s.name); }
  const shown = runs.filter((r) => !r.cleaned || r.open).slice(0, 4);
  if (shown.length) {
    const stars = el('div', 'mv-stars');
    for (const r of shown) stars.append(runStar(key, r));
    body.append(stars);
  }
  const rows = (f?.rows || []).filter((r) => !inRun.has(r.name) && !inRun.has(r.parent));
  if (rows.length) {
    const dots = el('div', 'mv-dots');
    for (const r of rows) {
      const kind = plantKind(r);
      const d = el('button', `mv-dot k-${kind}`);
      d.title = tr("{0} · {1}{2}", helperName(r.name), STATE[kind], r.title ? tr(" · {0}", r.title) : '');
      d.onclick = () => openHelper(key, r.name);
      d.append(el('i'), el('span', '', helperName(r.name)));
      dots.append(d);
    }
    body.append(dots);
  }
  if (!shown.length && !rows.length) body.append(el('p', 'mv-quiet', tr('Quiet: no helpers or runs.')));
  zone.append(body);
  return zone;
}

// runStar draws a run: its lead in the middle, a seat on a ring around
// it, a line from each. A seat that voted takes its option's colour; a
// teammate is a rounded square; a pending seat breathes.
function runStar(key, run) {
  const W = 220, H = 196, cx = W / 2, cy = 92, R = 64;
  const wrap = el('button', 'mv-star');
  wrap.title = tr("{0}: {1}", run.title || run.playbook, run.input);
  wrap.onclick = () => { if (targetOf(key)) showRun(key, run.lead); };
  const s = svg('svg', { viewBox: tr("0 0 {0} {1}", W, H), width: W, height: H, role: 'img', 'aria-label': tr("{0}, {1}", run.title || run.playbook, run.decided ? tr("decided {0}", run.decision) : run.open ? 'voting' : tr('no decision')) });
  const opts = run.options?.length ? run.options : Object.keys(run.votes || {});
  const seats = run.seats || [];
  seats.forEach((seat, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(seats.length, 1);
    const x = cx + R * Math.cos(a), y = cy + R * Math.sin(a);
    const voted = seat.state === 'voted';
    const cls = voted ? `o${Math.max(0, opts.indexOf(seat.decision)) % 4}` : `s-${seat.state.replace(/\s+/g, '-')}`;
    s.append(svg('line', { x1: cx, y1: cy, x2: x, y2: y, class: `mv-edge ${cls}` }));
    const node = seat.human
      ? svg('rect', { x: x - 10, y: y - 10, width: 20, height: 20, rx: 6, class: `mv-seat ${cls}` })
      : svg('circle', { cx: x, cy: y, r: 10, class: `mv-seat ${cls}` });
    const tip = svg('title');
    tip.textContent = tr("{0}: {1}", seat.human ? (seat.by ? tr("Teammate {0}", seat.by) : tr('Teammate')) : seat.who, voted ? seat.decision : seat.state);
    node.append(tip);
    s.append(node);
    const label = svg('text', { x, y: y + (Math.sin(a) > 0.3 ? 24 : -15), class: 'mv-label', 'text-anchor': 'middle' });
    label.textContent = seat.human ? (seat.by || 'teammate') : seat.who.replace(/^Claude (?=\S)/, '');
    s.append(label);
  });
  const decided = run.decided ? `o${Math.max(0, opts.indexOf(run.decision)) % 4}` : run.open ? 'live' : 'off';
  s.append(svg('circle', { cx, cy, r: 25, class: `mv-lead ${decided}` }));
  const center = svg('text', { x: cx, y: cy + 4, class: 'mv-lead-text', 'text-anchor': 'middle' });
  center.textContent = run.decided ? run.decision : run.open ? `${Object.values(run.votes || {}).reduce((a, b) => a + b, 0)}/${run.quorum}` : '—';
  s.append(center);
  wrap.append(s, el('b', '', run.title || run.playbook), el('span', '', run.inputKind === 'pr' ? run.input : run.input.length > 48 ? run.input.slice(0, 46) + '…' : run.input));
  return wrap;
}

async function findGreenhouses() {
  mapState.finding = true;
  try { mapState.found = await App.Discover(); } catch (e) { mapState.found = { found: [], errors: { '': friendly(e) } }; }
  mapState.finding = false;
  mapState.at = Date.now();
  if (state.view === 'map') renderMap();
}

function mapFound() {
  const sec = el('section', 'gp-sec mv-found');
  const again = el('button', 'icon-btn mv-again' + (mapState.finding ? ' busy' : ''));
  again.title = mapState.finding ? tr('Looking…') : tr('Look again');
  again.setAttribute('aria-label', again.title);
  again.disabled = mapState.finding;
  again.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M19.5 4.5v4h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  again.onclick = () => findGreenhouses();
  const head = el('div', 'gp-sec-head');
  head.append(sectionHead('Also on your computers'), again);
  sec.append(head);
  const fr = mapState.found;
  if (!fr) { sec.append(pageLoading(tr('Looking on your computers for other greenhouses…'))); return sec; }
  const list = fr.found || [];
  if (!list.length) sec.append(el('p', 'hint', tr('No other greenhouses found on the computers you reach.')));
  for (const f of list) {
    const row = el('div', 'mv-found-row');
    const who = el('div');
    // The connection it was found through is its own name (.tech).
    const line = el('span');
    line.append(el('span', 'tech', f.context), `${f.version ? tr(" · tiny {0}", f.version.replace(/^v/, '')) : ''}${f.helpers >= 0 ? tr(" · {0} {1}", f.helpers, pl(f.helpers, 'helper', 'helpers')) : ''}`);
    who.append(el('b', '', f.namespace), line);
    row.append(who, gsBtn(tr('Add'), async (e) => {
      e.target.disabled = true;
      try {
        await App.AddFound(f);
        toast(tr("Added {0}", f.namespace));
        mapState.found = { ...fr, found: list.filter((x) => x !== f) };
        await reloadTargets();
      } catch (err) { toast(friendly(err), true); e.target.disabled = false; }
      renderMap();
    }));
    sec.append(row);
  }
  // A computer that didn't answer: its connection name and the raw
  // reason, kept as they are for support (.tech).
  for (const [ctx, err] of Object.entries(fr.errors || {})) {
    const p = el('p', 'hint warn', ctx ? tr('Couldn’t look on ') : tr('Couldn’t look for other greenhouses'));
    if (ctx) p.append(el('span', 'tech', ctx));
    p.append(': ', el('span', 'tech', String(err)));
    sec.append(p);
  }
  return sec;
}

/* New helper */

// Every New button asks which: a helper, or a run of several.
function newMenu(anchor, t) {
  openMenu(anchor, [
    [tr('New helper'), '', () => openNew(t)],
    [tr('New run'), '', () => openRun(t)],
  ]);
}
function newButton(cls, t, label = tr('New')) {
  const b = el('button', cls);
  b.append(label, caret());
  b.setAttribute('aria-haspopup', 'menu');
  b.onclick = (e) => { e.stopPropagation(); newMenu(e.currentTarget, t); };
  return b;
}
function caret() {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', '12'); s.setAttribute('height', '12');
  s.setAttribute('aria-hidden', 'true'); s.classList.add('caret');
  s.innerHTML = '<path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
  return s;
}

function openNew(target, channel) {
  $('#new-form').reset();
  const sel = $('#new-garden');
  const live = state.targets.filter((t) => !state.fleets[keyOf(t)]?.error);
  sel.replaceChildren(...live.map((t) => new Option(gardenName(t), keyOf(t))));
  const pick = target ? keyOf(target) : keyOf(workspaceTarget() || {});
  if (pick && live.some((t) => keyOf(t) === pick)) sel.value = pick;
  if (!live.length) { toast(tr('Add a greenhouse first: that’s where helpers live.'), true); return; }
  // One greenhouse: nothing to choose, so no field for it.
  $('#new-garden-row').hidden = live.length < 2;
  // The project on show (its page, or its chip on the list) is the one picked.
  const onShow = state.view === 'project' && state.projectSel?.key === sel.value ? state.projectSel.name
    : sel.value === keyOf(workspaceTarget() || {}) ? state.project || '' : '';
  channelOptions(channel ?? onShow);
  showWhere();
  sizeLimits();
  setSource('git');
  newFolder = null;
  $('#new-mode').hidden = !macSessions.length;
  setMode('new');
  showFolder();
  showMCP();
  showSharedMCP();
  loadPresets();
  setAgent(lastAgent(sel.value));
  openModal($('#new-dialog'));
}

/* The assistant a new helper runs. Each garden remembers the last one
   picked there, and the form says when the garden can't sign it in. */
const AGENT_NAMES = { '': tr('Claude Code'), codex: 'Codex', gemini: 'Gemini' };
function lastAgent(key) {
  try { return localStorage.getItem(`agent:${key}`) || ''; } catch { return ''; }
}
function rememberAgent(key, agent) {
  try { localStorage.setItem(`agent:${key}`, agent); } catch { /* private window */ }
}
function setAgent(agent) {
  if (!(agent in AGENT_NAMES)) agent = '';
  $('#new-agent-value').value = agent;
  for (const b of $('#new-agent').querySelectorAll('button')) b.setAttribute('aria-checked', String(b.dataset.agent === agent));
  modelOptions(agent);
  $('#new-once-row').hidden = agent !== '';
  if (agent !== '') $('#new-once').checked = false;
  showFolder();
  agentNote();
}

// The models each assistant takes by a short name that keeps meaning its
// newest of that kind. Codex has none it promises, so it gets Default and
// Other.
const MODELS = {
  '': [['opus', tr('Opus · most capable')], ['sonnet', tr('Sonnet · balanced')], ['haiku', tr('Haiku · fastest')]],
  gemini: [['pro', 'Pro · most capable'], ['flash', 'Flash · faster'], ['flash-lite', 'Flash Lite · fastest']],
  codex: [],
};
const MODEL_OTHER = '__other__';
function modelOptions(agent) {
  const pick = $('#new-model-pick');
  const keep = $('#new-model').value.trim();
  pick.replaceChildren(new Option(tr('Default'), ''), ...(MODELS[agent] || []).map(([v, label]) => new Option(label, v)), new Option(tr('Other…'), MODEL_OTHER));
  setModel((MODELS[agent] || []).some(([v]) => v === keep) || !keep ? keep : (pick.dataset.other === '1' ? keep : ''));
}
// setModel shows a model name: one of the list, or typed under Other.
function setModel(name) {
  const pick = $('#new-model-pick');
  const input = $('#new-model');
  const listed = [...pick.options].some((o) => o.value === name && o.value !== MODEL_OTHER);
  pick.value = listed ? name : MODEL_OTHER;
  pick.dataset.other = listed ? '' : '1';
  input.value = name;
  input.hidden = listed;
}
$('#new-model-pick').onchange = () => {
  const pick = $('#new-model-pick');
  if (pick.value === MODEL_OTHER) {
    pick.dataset.other = '1';
    $('#new-model').value = '';
    $('#new-model').hidden = false;
    $('#new-model').focus();
  } else setModel(pick.value);
};

// The Greenhouse row holds only a preset picker when the greenhouse field
// is hidden; with neither, it goes.
function showWhere() {
  $('#new-where').hidden = $('#new-garden-row').hidden && $('#new-preset-row').hidden && $('#new-channel-row').hidden;
}

// channelOptions fills the New helper form's project choice for the
// picked greenhouse; no projects there, no field.
function channelOptions(pick = '') {
  const key = $('#new-garden').value;
  const live = (state.channels[key]?.channels || []).filter((c) => !c.archived);
  const sel = $('#new-channel');
  sel.replaceChildren(new Option(tr('No project'), ''), ...live.map((c) => new Option(c.name, c.name)));
  sel.value = live.some((c) => c.name === pick) ? pick : '';
  $('#new-channel-row').hidden = !live.length;
}

// sizeLimits caps CPUs and memory at the greenhouse's biggest machine: a
// helper asking for more than any machine has never starts.
async function sizeLimits() {
  const key = $('#new-garden').value;
  const cpu = $('#new-cpu');
  const mem = $('#new-memory');
  const set = (maxCpu, maxMem) => {
    cpu.placeholder = maxCpu ? tr("default · up to {0}", fmtNum(maxCpu)) : 'default';
    mem.placeholder = maxMem ? tr("default · up to {0}", fmtNum(maxMem)) : 'default';
    cpu.dataset.max = maxCpu || '';
    mem.dataset.max = maxMem || '';
    checkSize();
  };
  set(0, 0);
  await loadMonitor(key);
  if (key !== $('#new-garden').value) return;
  const nodes = state.monitor[key]?.m?.nodes || [];
  set(Math.floor(Math.max(0, ...nodes.map((n) => n.cpuTotal || 0)) * 2) / 2,
    Math.floor(Math.max(0, ...nodes.map((n) => n.memTotalGB || 0)) * 2) / 2);
}
// checkSize says when a size is more than the biggest machine has, and
// keeps the form from starting such a helper.
function checkSize() {
  const note = $('#new-size-note');
  const bad = [];
  for (const [input, what] of [[$('#new-cpu'), 'CPUs'], [$('#new-memory'), tr('GB of memory')]]) {
    const max = Number(input.dataset.max) || 0;
    const v = Number(input.value);
    const over = !!(max && input.value.trim() && (!(v > 0) || v > max));
    input.setCustomValidity(over ? tr("Up to {0}", fmtNum(max)) : '');
    if (over) bad.push(tr("{0} {1}", fmtNum(max), what));
  }
  note.classList.toggle('warn', bad.length > 0);
  note.textContent = bad.length ? tr("The biggest machine in {0} has {1}. A helper asking for more never starts.", gardenName(targetOf($('#new-garden').value)), bad.join(' and ')) : '';
  note.hidden = !bad.length;
}
$('#new-cpu').addEventListener('input', checkSize);
$('#new-memory').addEventListener('input', checkSize);
async function agentNote() {
  const note = $('#new-agent-note');
  const key = $('#new-garden').value;
  const agent = $('#new-agent-value').value;
  note.hidden = true;
  const t = state.targets.find((x) => keyOf(x) === key);
  if (!t) return;
  let h = state.health[key]?.h;
  if (!h) { try { h = await App.Health(t); state.health[key] = { ...(state.health[key] || {}), h, at: Date.now() }; } catch { return; } }
  if (key !== $('#new-garden').value || agent !== $('#new-agent-value').value) return;
  const missing = agent === 'codex' ? !h.codex : agent === 'gemini' ? !h.gemini : h.signIn === 'none';
  if (!missing) return;
  const link = el('button', 'linkish', tr('Sign it in…'));
  link.type = 'button';
  link.onclick = () => {
    $('#new-dialog').close();
    gardenSettings(t, 'assistants');
  };
  note.replaceChildren(tr("{0} isn’t signed in on {1} yet, so it can’t work there. ", AGENT_NAMES[agent], gardenName(t)), link);
  note.hidden = false;
}
for (const b of $('#new-agent').querySelectorAll('button[data-agent]')) b.prepend(agentMark(b.dataset.agent || 'claude', 22));
$('#new-agent').onclick = (e) => {
  const b = e.target.closest('button[data-agent]');
  if (b) setAgent(b.dataset.agent);
};
$('#new-garden').addEventListener('change', () => { setAgent(lastAgent($('#new-garden').value)); sizeLimits(); channelOptions(); showWhere(); showSharedMCP(); });
$('#new-channel').addEventListener('change', () => showSharedMCP());

// Presets: saved New helper choices, kept on this Mac.
const PRESET_FIELDS = ['repo', 'agent', 'model', 'image', 'cpu', 'memory', 'sandbox'];
let presets = [];
async function loadPresets(pick = '') {
  try { presets = (await App.Presets()) || []; } catch { presets = []; }
  const sel = $('#new-preset');
  sel.replaceChildren(new Option(tr('None'), ''), ...presets.map((p) => new Option(p.name, p.name)));
  sel.value = presets.some((p) => p.name === pick) ? pick : '';
  $('#new-preset-row').hidden = !presets.length;
  showWhere();
  $('#preset-forget').hidden = !sel.value;
  $('#preset-name').value = sel.value;
}
$('#new-preset').onchange = () => {
  const p = presets.find((x) => x.name === $('#new-preset').value);
  const f = $('#new-form');
  for (const k of PRESET_FIELDS) if (f.elements[k]) f.elements[k].value = p?.[k] || '';
  setAgent(p ? p.agent || '' : lastAgent($('#new-garden').value));
  setModel(p?.model || '');
  checkSize();
  if (p?.repo) setSource('git');
  if (p && PRESET_FIELDS.some((k) => k !== 'repo' && k !== 'agent' && k !== 'model' && p[k])) f.querySelector('details.advanced').open = true;
  $('#preset-forget').hidden = !p;
  $('#preset-name').value = p?.name || '';
};
$('#preset-save').onclick = async () => {
  const f = $('#new-form');
  const p = { name: $('#preset-name').value.trim() };
  for (const k of PRESET_FIELDS) p[k] = (f.elements[k]?.value || '').trim();
  if (f.dataset.source === 'folder') p.repo = '';
  try { await App.SavePreset(p); toast(tr("Preset {0} saved", p.name)); await loadPresets(p.name); } catch (e) { toast(friendly(e), true); }
};
$('#preset-forget').onclick = async () => {
  const name = $('#new-preset').value;
  try { await App.DeletePreset(name); toast(tr("Preset {0} forgotten", name)); await loadPresets(); } catch (e) { toast(friendly(e), true); }
};
$('#new-btn').onclick = (e) => { e.stopPropagation(); newMenu(e.currentTarget, null); };
$('#new-btn').append(caret());

// Where the project comes from: a git URL, or a folder on this Mac (sent
// as it stands), optionally with its Claude Code conversation to continue.
/* New helper starts fresh or carries on a conversation from this Mac.
   The conversations are told apart by their last few lines, not their
   folder names, which repeat. Picking one opens it read-only, and Copy
   to greenhouse brings back this dialog filled in. */
function setMode(v) {
  const mac = v === 'mac';
  $('#new-form').dataset.mode = mac ? 'mac' : 'new';
  for (const b of document.querySelectorAll('#new-mode button')) b.setAttribute('aria-pressed', String(b.dataset.mode === (mac ? 'mac' : 'new')));
  $('#new-mac').hidden = !mac;
  if (mac) renderMacPick();
}
for (const b of document.querySelectorAll('#new-mode button')) b.onclick = () => setMode(b.dataset.mode);
function renderMacPick() {
  const box = $('#new-mac');
  if (!macSessions.length) { box.replaceChildren(el('p', 'hint', tr('No recent Claude Code or Codex conversations on this Mac.'))); return; }
  box.replaceChildren(...macSessions.map((m) => {
    const r = el('button', 'mac-pick-row');
    r.type = 'button';
    r.title = m.dir;
    const head = el('div', 'mac-pick-head');
    head.append(agentMark(m.agent || 'claude', 13), el('b', '', m.name), el('span', 'mac-at', m.recent ? tr('open now') : ago(m.at)));
    const lines = (m.last && m.last.length) ? m.last : (m.first ? [{ who: 'you', text: m.first }] : []);
    const said = el('div', 'mac-pick-lines');
    for (const l of lines) {
      const line = el('p', `mac-line ${l.who === 'you' ? 'you' : 'them'}`);
      line.append(el('span', 'mac-who', l.who === 'you' ? tr('You') : (AGENT_NAME[m.agent] || tr('Claude Code'))), document.createTextNode(' ' + l.text));
      said.append(line);
    }
    r.append(head, said);
    r.onclick = () => { $('#new-dialog').close(); openMac(m); };
    return r;
  }));
}
let newFolder = null;
function setSource(v) {
  for (const b of document.querySelectorAll('#new-source button')) b.setAttribute('aria-pressed', String(b.dataset.source === v));
  $('#new-repo').hidden = v !== 'git';
  $('#new-folder').hidden = v !== 'folder';
  $('#new-form').dataset.source = v;
  showMCP();
}
for (const b of document.querySelectorAll('#new-source button')) b.onclick = () => setSource(b.dataset.source);
// The MCP servers Claude Code uses on this Mac, as checkboxes. Ones a
// helper can reach are ticked when a folder is sent along; ones that send
// a key, or run as a program here, can't go and say why.
const MCP_WHY = { key: 'sends a key from your settings, which stays on this Mac', local: tr('runs as a program on this Mac') };
// macMCP reads the Mac's MCP servers for a folder once while a read is
// on its way: the dialog asks again as you switch source, and a second
// ask mustn't start a second read.
let macMCPRead = { dir: null, p: null, at: 0 };
function macMCP(dir) {
  if (macMCPRead.dir === dir && macMCPRead.p && performance.now() - macMCPRead.at < 2000) return macMCPRead.p;
  macMCPRead = { dir, at: performance.now(), p: App.MacMCPServers(dir) };
  return macMCPRead.p;
}
async function showMCP() {
  const box = $('#new-mcp');
  let list = [];
  // Usually instant; a slow read says so instead of the field popping in.
  const slow = setTimeout(() => { $('#new-mcp-field').hidden = false; box.replaceChildren(loadingLine(tr('Reading the MCP servers on this Mac…'))); }, 150);
  try { list = (await macMCP(newFolder?.path || '')) || []; } catch {}
  clearTimeout(slow);
  $('#new-mcp-field').hidden = !list.length;
  const ticked = $('#new-form').dataset.source === 'folder';
  // Filling the list isn't something you entered: keep "unchanged" true.
  const d = $('#new-dialog');
  const clean = d._snap != null && fieldsOf(d) === d._snap;
  box.replaceChildren(...list.map((m) => mcpCheck(m, ticked)));
  hideSharedFromMac();
  if (clean) d._snap = fieldsOf(d);
}
// showSharedMCP lists, in New helper, the servers the picked greenhouse
// and project give every helper, ticked: untick one to leave it out of
// this helper.
let sharedMCPRead = 0;
async function showSharedMCP() {
  const box = $('#new-shared-mcp');
  const key = $('#new-garden').value;
  const t = targetOf(key);
  const project = $('#new-channel').value;
  const read = ++sharedMCPRead;
  let gh = [];
  try { if (t) gh = (await App.GreenhouseMCP(t)) || []; } catch {}
  if (read !== sharedMCPRead) return;
  const ch = (state.channels[key]?.channels || []).find((c) => c.name === project)?.mcpServers || [];
  const seen = new Set();
  const rows = [];
  for (const [list, from] of [[ch, tr("from {0}", project)], [gh, tr('from the greenhouse')]]) {
    for (const m of list) {
      if (seen.has(m.name)) continue;
      seen.add(m.name);
      const l = el('label', 'check mcp-row');
      const c = el('input');
      c.type = 'checkbox'; c.checked = true; c.value = m.name; c.name = 'shared';
      const words = el('span');
      words.append(el('b', '', m.name), el('span', 'hint', ` ${from}`));
      l.append(c, words);
      rows.push(l);
    }
  }
  const d = $('#new-dialog');
  const clean = d._snap != null && fieldsOf(d) === d._snap;
  box.replaceChildren(...rows);
  $('#new-shared-mcp-field').hidden = !rows.length;
  hideSharedFromMac();
  if (clean) d._snap = fieldsOf(d);
}
// hideSharedFromMac drops a Mac server from New helper's list when the
// greenhouse or project already gives it to every helper.
function hideSharedFromMac() {
  const shared = new Set([...$('#new-shared-mcp').querySelectorAll('input')].map((c) => c.value));
  let shown = 0;
  for (const l of $('#new-mcp').querySelectorAll('label')) {
    const c = l.querySelector('input');
    l.hidden = shared.has(c.value);
    if (l.hidden) c.checked = false;
    else shown++;
  }
  if ($('#new-mcp').children.length) $('#new-mcp-field').hidden = !shown;
}
const skippedMCP = () => [...$('#new-shared-mcp').querySelectorAll('input:not(:checked)')].map((c) => c.value);

function mcpCheck(m, ticked) {
  const l = el('label', 'check mcp-row' + (m.kind === 'web' ? '' : ' off'));
  const c = el('input');
  c.type = 'checkbox';
  c.value = m.name;
  c.disabled = m.kind !== 'web';
  c.checked = ticked && m.kind === 'web';
  const words = el('span');
  words.append(el('b', '', m.name), el('span', 'hint', m.kind === 'web' ? ` ${m.url.replace(/^https?:\/\//, '')}` : ` ${MCP_WHY[m.kind]}`));
  l.append(c, words);
  l.title = m.kind === 'web' ? tr('If it needs you to sign in, the helper asks; sign in from its … menu') : MCP_WHY[m.kind];
  return l;
}
// sharedMCPSection lists the MCP servers every new helper in a greenhouse
// (project '') or a project starts with, and opens sharedMCPDialog to
// change them. A project's list comes with it; the greenhouse's is read.
function sharedMCPSection(t, project, list) {
  const sec = el('section', 'gp-sec gs-sec mcp-shared');
  sec.append(sectionHead(project ? 'MCP servers for its helpers' : 'MCP servers for every helper'));
  const body = el('div');
  sec.append(body);
  const draw = (servers) => {
    const where = project ? tr('in this project') : 'here';
    body.replaceChildren(el('p', 'hint', servers.length
      ? tr("Every new helper {0} starts with these, next to its own. Helpers already running keep what they started with.", where)
      : tr("None yet. Servers added here go to every new helper {0}; you can still leave one out for a helper in New helper.", where)));
    if (servers.length) {
      const ul = el('ul', 'mcp-list');
      for (const m of servers) {
        const li = el('li');
        li.append(el('b', '', m.name), el('span', 'hint', ` ${(m.url || [m.command, ...(m.args || [])].join(' ')).replace(/^https?:\/\//, '')}`));
        ul.append(li);
      }
      body.append(ul);
    }
    body.append(gsRow(gsBtn(servers.length ? tr('Change…') : tr('Add…'), () => sharedMCPDialog(t, project, servers, draw))));
  };
  if (list) draw(list);
  else {
    body.append(loadingLine(tr('Reading…')));
    App.GreenhouseMCP(t).then((l) => draw(l || [])).catch((e) => body.replaceChildren(el('p', 'hint warn', friendly(e))));
  }
  return sec;
}

// sharedMCPDialog keeps or drops each shared server, and adds from this
// Mac or by address. Helpers already running aren't touched.
async function sharedMCPDialog(t, project, have, redraw) {
  let mac = [];
  try { mac = (await App.MacMCPServers('')) || []; } catch (e) { toast(friendly(e), true); return; }
  const names = new Set(have.map((m) => m.name));
  const form = el('form');
  form.style.cssText = 'padding:0;display:flex;flex-direction:column;gap:13px';
  const mine = el('div', 'mcp-pick');
  for (const m of have) {
    const l = el('label', 'check mcp-row has');
    const c = el('input');
    c.type = 'checkbox'; c.checked = true; c.value = m.name; c.name = 'keep';
    const words = el('span');
    words.append(el('b', '', m.name), el('span', 'hint', ` ${(m.url || m.command || '').replace(/^https?:\/\//, '')}`));
    l.append(c, words);
    mine.append(l);
  }
  if (have.length) form.append(el('div', 'field-k', tr('Every new helper gets')), mine);
  const extra = mac.filter((m) => !names.has(m.name));
  const add = el('div', 'mcp-pick');
  for (const m of extra) add.append(mcpCheck(m, false));
  if (extra.length) form.append(el('div', 'field-k', tr('Add from this Mac')), add);
  const typed = el('div', 'mcp-typed');
  typed.hidden = !!extra.length || !!have.length;
  const tName = el('input'); tName.name = 'mcp-name'; tName.placeholder = 'linear'; tName.setAttribute('aria-label', tr('Server name')); tName.spellcheck = false; tName.setAttribute('autocapitalize', 'off');
  const tUrl = el('input'); tUrl.name = 'mcp-url'; tUrl.placeholder = 'https://mcp.example.com/mcp'; tUrl.setAttribute('aria-label', tr('Server address')); tUrl.spellcheck = false; tUrl.setAttribute('autocapitalize', 'off');
  typed.append(tName, tUrl, el('p', 'hint', tr('Its site is added to the greenhouse’s allowed sites.')));
  const open = wbtn(tr('Add by address'), 'small ghost', () => { typed.hidden = false; open.hidden = true; tName.focus(); });
  open.hidden = !typed.hidden;
  form.append(open, typed);
  form.append(el('p', 'hint', tr('A server that asks you to sign in asks each helper once; sign in from the helper’s … → MCP servers. Servers that need a key from this Mac can’t be shared: the key stays on this Mac.')));
  const go = el('button', 'btn primary', tr('Save'));
  go.type = 'submit';
  form.append(actionsRow(wbtn(tr('Cancel'), 'ghost', () => dismiss($('#wizard'))), go));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const keep = [...mine.querySelectorAll('input[name="keep"]:checked')].map((c) => c.value);
    const more = pickedMCP(add);
    const byAddress = !typed.hidden && (tName.value.trim() || tUrl.value.trim()) ? [{ name: tName.value, url: tUrl.value }] : [];
    go.disabled = true;
    try {
      await App.SetSharedMCP(t, project, keep, more, byAddress);
      $('#wizard').close();
      toast(project ? tr("New helpers in {0} start with these servers", project) : tr("New helpers in {0} start with these servers", gardenName(t)));
      if (project) { await loadChannels(t); if (state.view === 'project') renderProject(); }
      else redraw((await App.GreenhouseMCP(t)) || []);
    } catch (err) { toast(friendly(err), true); go.disabled = false; }
  };
  wizard(el('h2', '', project ? tr("MCP servers for helpers in {0}", project) : tr("MCP servers for every helper in {0}", gardenName(t))), form);
  if (!typed.hidden) tName.focus();
}

// mcpDialog shows a helper's MCP servers: keep or drop each, sign in to
// one, and add more from this Mac. Saving restarts the helper.
async function mcpDialog(r) {
  const t = targetOf(r.key);
  let have = [], mac = [];
  try { [have, mac] = await Promise.all([App.HelperMCP(t, r.name), App.MacMCPServers('')]); } catch (e) { toast(friendly(e), true); return; }
  have = have || [];
  const names = new Set(have.map((m) => m.name));
  const form = el('form');
  form.style.cssText = 'padding:0;display:flex;flex-direction:column;gap:13px';
  const mine = el('div', 'mcp-pick');
  if (!have.length) mine.append(el('p', 'hint', tr("{0} has only tiny’s own tools.", helperName(r.name))));
  for (const m of have) {
    const row = el('div', 'mcp-row has');
    const l = el('label', 'check');
    const c = el('input');
    c.type = 'checkbox'; c.checked = true; c.value = m.name; c.name = 'keep';
    const words = el('span');
    words.append(el('b', '', m.name), el('span', 'hint', ` ${(m.url || m.command || '').replace(/^https?:\/\//, '')}`));
    l.append(c, words);
    row.append(l);
    if (m.url && (r.agent || 'claude') === 'claude' && r.phase === 'Running' && !r.paused && !r.asleep) {
      const sign = el('button', 'btn small ghost', tr('Sign in'));
      sign.type = 'button';
      sign.title = tr('Sign in in your browser; the sign-in is saved in the helper');
      sign.onclick = async () => {
        sign.disabled = true;
        sign.textContent = tr('Finish in your browser…');
        try {
          await App.SignInMCP(t, r.name, m.name);
          if (state.trx.for === `${r.key}/${r.name}`) signedInAt.set(`${r.key}/${r.name}/${m.name}`, state.trx.entries.length);
          dismiss($('#wizard'));
          toast(tr("Signed in to {0}. {1} restarts to use it.", m.name, helperName(r.name)));
          refresh();
        } catch (e) { why.textContent = friendly(e); sign.disabled = false; sign.textContent = tr('Sign in'); }
      };
      const why = el('div', 'signin-note hint');
      row.append(sign);
      mine.append(row, why);
      continue;
    }
    mine.append(row);
  }
  form.append(el('div', 'field-k', tr('It has')), mine);
  const extra = mac.filter((m) => !names.has(m.name));
  const add = el('div', 'mcp-pick');
  for (const m of extra) add.append(mcpCheck(m, false));
  if (extra.length) form.append(el('div', 'field-k', tr('Add from this Mac')), add);
  // By address: for a server this Mac's Claude Code doesn't have, or a
  // Mac with no Claude Code at all.
  const typed = el('div', 'mcp-typed');
  typed.hidden = true;
  const tName = el('input'); tName.name = 'mcp-name'; tName.placeholder = 'lumistack'; tName.setAttribute('aria-label', tr('Server name')); tName.spellcheck = false; tName.setAttribute('autocapitalize', 'off');
  const tUrl = el('input'); tUrl.name = 'mcp-url'; tUrl.placeholder = 'https://mcp.example.com/mcp'; tUrl.setAttribute('aria-label', tr('Server address')); tUrl.spellcheck = false; tUrl.setAttribute('autocapitalize', 'off');
  typed.append(tName, tUrl, el('p', 'hint', tr('Its site is added to the greenhouse’s allowed sites. Once saved, Sign in appears beside it.')));
  const open = wbtn(tr('Add by address'), 'small ghost', () => { typed.hidden = false; open.hidden = true; tName.focus(); });
  form.append(open, typed);
  form.append(el('p', 'hint', tr("Saving restarts {0} with these servers, in about half a minute; files and conversation stay. A server that asks you to sign in has a Sign in button here once it’s added.", helperName(r.name))));
  const go = el('button', 'btn primary', tr('Save'));
  go.type = 'submit';
  form.append(actionsRow(wbtn(tr('Cancel'), 'ghost', () => dismiss($('#wizard'))), go));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const keep = [...mine.querySelectorAll('input[name="keep"]:checked')].map((c) => c.value);
    const more = pickedMCP(add);
    const byAddress = !typed.hidden && (tName.value.trim() || tUrl.value.trim()) ? [{ name: tName.value, url: tUrl.value }] : [];
    go.disabled = true;
    try {
      await App.SetHelperMCP(t, r.name, keep, more, byAddress);
      $('#wizard').close();
      toast(tr("{0} restarts with its MCP servers", helperName(r.name)));
      refresh();
    } catch (err) { toast(friendly(err), true); go.disabled = false; }
  };
  wizard(el('h2', '', tr("{0}’s MCP servers", helperName(r.name))), form);
}

const pickedMCP = (box) => [...box.querySelectorAll('input:checked')].map((c) => c.value);

function showFolder() {
  const f = newFolder;
  $('#new-folder-name').textContent = f ? f.path.replace(/^\/Users\/[^/]+/, '~') : tr('No folder chosen');
  // A Claude Code helper continues the folder's Claude Code conversation,
  // a Codex one its Codex conversation; Gemini starts fresh.
  const agent = $('#new-agent-value').value;
  const codex = agent === 'codex';
  const has = !!f && (codex ? f.codex : !agent && f.session);
  const recent = !!f && (codex ? f.codexRecent : f.recent);
  const who = codex ? tr('Codex') : tr('Claude Code');
  $('#new-continue-label').textContent = tr("Continue its {0} conversation", who);
  $('#new-continue-row').hidden = !has;
  $('#new-continue').checked = has;
  $('#new-continue-note').textContent = recent ? tr("{0} wrote to it seconds ago: quit it there first, or the two copies will drift apart.", who) : tr('The helper picks up the conversation where you left it.');
  $('#new-continue-note').classList.toggle('warn', recent);
}
$('#new-folder-pick').onclick = async () => {
  try {
    const p = await App.PickFolder('Send this folder to the helper');
    if (!p) return;
    newFolder = await App.Folder(p);
    showFolder();
    showMCP();
  } catch (e) { toast(friendly(e), true); }
};
$('#new-cancel').onclick = () => dismiss($('#new-dialog'));
$('#new-form').onsubmit = async (e) => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(e.target));
  const fromMac = e.target.dataset.source === 'folder';
  if (fromMac && !newFolder) { toast(tr('Choose a folder first'), true); return; }
  const headless = $('#new-once').checked && !d.agent;
  if (headless && !(d.task || '').trim()) { toast(tr('A run-once helper needs a task: it can’t be messaged afterwards'), true); return; }
  $('#new-dialog').close();
  const t = targetOf(d.garden);
  rememberAgent(d.garden, d.agent || '');
  // The dialog is gone: the footer line says a helper is on its way until the
  // greenhouse has it.
  let ended;
  activity(tr("Starting a helper in {0}", gardenName(t)), new Promise((ok) => { ended = ok; }));
  try {
    const task = (d.task || '').trim();
    const req = { task, repo: fromMac ? '' : d.repo, dir: fromMac ? newFolder.path : '', continue: fromMac && $('#new-continue').checked, mcp: pickedMCP($('#new-mcp')), mcpSkip: skippedMCP(), agent: d.agent, model: d.model, image: d.image, cpu: d.cpu || '', memory: d.memory || '', sandbox: d.sandbox || '', channel: d.channel || '', headless };
    let name;
    try {
      name = await App.NewSession(t, req);
    } catch (err) {
      // The greenhouse's list of allowed sites predates this assistant:
      // say which sites it needs and start once they're allowed.
      const msg = String(err?.message || err);
      if (!msg.startsWith('allow-list: ')) throw err;
      const hosts = msg.slice(12).split(' ').filter(Boolean);
      const who = AGENT_NAME[d.agent] || tr('Claude Code');
      const yes = await ask({
        title: tr("Let {0} reach its service?", who),
        body: tr("{0} lets helpers reach only the sites on its list, and {1} needs {2}, which aren’t on it. Allow them for every helper in this greenhouse?", gardenName(t), who, hosts.join(', ')),
        ok: tr('Allow and start'), keep: tr('Cancel'),
      });
      if (!yes) return;
      name = await App.NewSession(t, { ...req, allowHosts: true });
    }
    toast(tr("{0} started", helperName(name)));
    setView('helpers');
    await refresh();
    // No task: a blank session, so open straight into its terminal.
    select(keyOf(t), name, task || fromMac ? 'chat' : 'terminal');
  } catch (err) { toast(friendly(err), true); } finally { ended(); }
};

/* The small dialog for sign-ins and other short questions. */

const wizard = (...c) => { $('#wz').replaceChildren(...c); openModal($('#wizard')); };
const actionsRow = (...b) => { const a = el('div', 'actions'); a.append(...b); return a; };
const wbtn = (label, cls, fn) => { const b = el('button', `btn ${cls}`, label); b.type = 'button'; b.onclick = fn; return b; };
// slug turns whatever name was typed ("Home Garden") into the form
// computers and Kubernetes accept ("home-garden").
function slug(name) {
  return name.trim().toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'greenhouse';
}

function field(label, name, attrs = {}, opt) {
  const l = el('label', 'field');
  l.append(label);
  if (opt) l.append(' ', el('span', 'opt', opt));
  const i = el('input');
  i.name = name;
  // No macOS autocapitalize or autocorrect on names, hosts and paths.
  i.setAttribute('autocapitalize', 'off');
  i.setAttribute('autocorrect', 'off');
  i.spellcheck = false;
  Object.assign(i, attrs);
  l.append(i);
  return l;
}

// keyBlock is the "paste a key" field for Claude: a Console API key, or a
// subscription token someone already has. The key goes straight to the
// garden.
function keyBlock() {
  const box = el('div', 'keyblock');
  box.append(field(tr('Claude key'), 'token', { type: 'password', autocomplete: 'off', placeholder: tr('sk-ant-…') }));
  const how = el('p', 'hint');
  const api = el('button', 'linkish', tr('Create an API key'));
  api.type = 'button';
  api.onclick = () => BrowserOpenURL('https://console.anthropic.com/settings/keys');
  how.append(api, tr(' in the Claude Console (billed per use).'));
  box.append(how);
  return box;
}

// SIGN_IN names each agent's account sign-in for the window.
const SIGN_IN = {
  claude: { name: 'Claude Code', account: tr('Claude'), vendor: tr('Anthropic') },
  codex: { name: 'Codex', account: tr('ChatGPT'), vendor: tr('OpenAI') },
  gemini: { name: 'Gemini', account: tr('Google'), vendor: tr('Google') },
};

// accountSignIn signs a garden's helpers in with the person's own account.
// The agent's login runs inside the garden; the browser opens the sign-in
// page and comes back to it. done runs on success, back on cancel or error.
async function accountSignIn(t, agent, done, back) {
  const a = SIGN_IN[agent];
  const status = el('p', 'lead', tr("Getting a sign-in page from {0}…", gardenName(t)));
  const note = el('p', 'hint', tr("Your browser opens {0}’s sign-in page. Your password goes only to {1}; the greenhouse keeps the sign-in, not this Mac.", a.vendor, a.vendor));
  const spin = el('div', 'signin-wait');
  spin.append(el('span', 'spinner'), status);
  wizard(el('h2', '', tr("Sign in with {0}", a.account)), spin, note,
    actionsRow(wbtn(tr('Cancel'), 'ghost', () => { App.AgentSignInCancel(); })));
  $('#wizard').addEventListener('close', () => App.AgentSignInCancel(), { once: true });
  const off = EventsOn('signin:step', (who, step) => {
    if (who !== agent) return;
    if (step === 'waiting') status.textContent = tr('Finish signing in in your browser. This window carries on by itself.');
    if (step === 'downloading') status.textContent = tr("{0} is downloading the assistant first (about 1 GB, once)…", gardenName(t));
  });
  try {
    await App.AgentSignIn(t, agent);
    off();
    done();
  } catch (e) {
    off();
    const msg = String(e?.message || e);
    const hosts = msg.startsWith('allow-list: ') ? msg.slice(12).split(' ').filter(Boolean) : null;
    if (hosts) return allowForSignIn(t, agent, hosts, done, back);
    if (!/cancelled/.test(msg)) toast(friendly(e), true);
    back();
  }
}

// allowForSignIn explains that the garden's allowed sites block the
// sign-in and offers to allow the hosts it needs.
function allowForSignIn(t, agent, hosts, done, back) {
  const need = signInNeeds(hosts);
  const acts = actionsRow(wbtn(tr('Back'), 'ghost', back));
  if (!need.wide) {
    acts.append(wbtn(tr('Allow and sign in'), 'primary', async () => {
      try { for (const h of hosts) await App.AllowSite(t, h); } catch (e) { toast(friendly(e), true); return; }
      accountSignIn(t, agent, done, back);
    }));
  }
  wizard(el('h2', '', tr('Allow the sign-in')),
    el('p', 'lead', tr("{0} only lets helpers reach sites you allow. Signing in with {1} needs:", gardenName(t), SIGN_IN[agent].account)), ...need.els,
    need.wide ? '' : el('p', 'hint', tr('Helpers need these too once they’re signed in. The change takes about a minute to reach the greenhouse.')),
    acts);
}

/* Add a greenhouse: a page under the top bar. Left, where it lives and
   its details; right, what setup will do, then its steps with their
   times, progress, elapsed time and the log. Setup can't be stopped, but
   the page can be left: it carries on in the footer line, which brings
   the page back. */

const STEPS = [
  ['vm', tr('Create a virtual machine')], ['connect', tr('Connect')], ['preflight', tr('Check the computer')], ['tailnet', tr('Join your tailnet')], ['k3s', tr('Install the engine')],
  ['gvisor', tr('Install the sandbox')], ['kubeconfig', tr('Save the connection')], ['runtime', tr('Set up the greenhouse')], ['credentials', tr('Sign helpers in')],
  ['ports', tr('Close public ports')],
];

// setup is the one setup under way, waiting for a host key, or last
// finished; null when there is none. Progress is written here first and
// the page is drawn from it, so leaving the page loses nothing.
let setup = null;
// The page's own state: built (its DOM is kept while it's away), where
// (the place chosen) and filed (a file's greenhouses were added).
const addPage = { built: false, where: '', filed: false };

// dur says a span of milliseconds as 7s or 2:05.
function dur(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? tr("{0}s", s) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// renderAdd shows the page: as it was left, or a fresh one.
function renderAdd() {
  if (!addPage.built) buildAdd();
  drawSetup();
}

// leaveAdd runs as another view opens: a setup that finished well, or a
// file's greenhouses added, are done with; the next visit starts over,
// and the page's DOM (what was typed in it) goes now.
function leaveAdd() {
  if ((setup?.ok && setup.seen) || addPage.filed) { setup = null; addPage.built = false; $('#add-view').replaceChildren(); }
  setupFoot();
}

// setupWord says in a sentence how setup s stands once it isn't running:
// the footer line and the toast use the same words.
function setupWord(s) {
  const name = title(s.req.name);
  return s.trust ? tr("{0} needs you: trust its computer", name) : s.ok ? tr("{0} is ready", name) : tr("Setup of {0} stopped", name);
}

// setupNews says setup s ended, or stopped to ask, when the page isn't
// on show to say it.
function setupNews(s) {
  if (state.view !== 'add') toast(setupWord(s), !s.ok && !s.trust);
}

// setupFoot keeps one footer item for the setup from its start until its
// outcome has been seen on the page: working (spinner, clock), waiting to
// trust the computer, ready, or stopped. Each opens the page.
let setupWork = null;
function setupFoot() {
  const s = setup;
  const label = !s ? '' : s.running ? tr("Setting up {0}", title(s.req.name)) : s.trust || !s.seen ? setupWord(s) : '';
  if (!label) {
    const i = setupWork ? work.indexOf(setupWork) : -1;
    if (i >= 0) { work.splice(i, 1); renderWork(); }
    setupWork = null;
    return;
  }
  // The footer line is drawn again only when the item comes or changes
  // what it says: an install event or the page's clock alone changes it in
  // place, so a press on "N more" is never lost to a redraw.
  let changed = false;
  if (!setupWork) {
    const item = el('button', 'foot-item foot-open');
    item.type = 'button';
    item.onclick = () => addGreenhouse();
    setupWork = { label: '', since: performance.now(), el: item, secs: el('span', 'elapsed'), open: addGreenhouse, busy: true, spin: el('span', 'spinner'), text: el('span', 'foot-label') };
    item.append(setupWork.spin, setupWork.text, setupWork.secs);
    work.push(setupWork);
    changed = true;
  }
  const w = setupWork;
  const busy = !!s.running;
  if (w.label !== label || w.busy !== busy) changed = true;
  w.label = label;
  w.busy = busy;
  if (w.text.textContent !== label) w.text.textContent = label;
  w.el.title = tr("{0}: show it", label);
  w.el.classList.toggle('bad', !busy && !s.ok && !s.trust);
  w.el.classList.toggle('ask', !busy && !!s.trust);
  w.spin.hidden = !busy;
  if (busy) { w.spin.setAttribute('aria-busy', 'true'); w.since = performance.now() - (Date.now() - s.startedAt); } else { w.spin.removeAttribute('aria-busy'); w.secs.textContent = ''; }
  if (changed) renderWork();
}

function buildAdd() {
  Object.assign(addPage, { built: true, where: '', filed: false });
  const bar = el('header', 'add-bar');
  bar.append(pageBack(), el('h1', 'add-name', tr('Add a greenhouse')));

  const left = el('fieldset', 'add-left');
  left.id = 'add-left';
  const where = el('section', 'add-sec');
  const places = el('div', 'add-places');
  places.id = 'add-where';
  places.setAttribute('role', 'group');
  places.setAttribute('aria-label', tr('Where it lives'));
  const place = (id, icon, name, text, fn) => {
    const b = el('button', 'add-place');
    b.type = 'button';
    b.dataset.where = id;
    b.setAttribute('aria-pressed', 'false');
    const words = el('span', 'add-place-words');
    words.append(el('b', '', name), el('span', '', text));
    b.append(glyph(icon, 22, { tile: true }), words);
    b.onclick = fn;
    return b;
  };
  places.append(
    place('mac', 'grow', tr('This Mac'), tr('Quickest to start. Helpers work while the Mac is awake.'), () => chooseWhere('mac')),
    place('remote', 'done', tr('Another computer'), tr('A computer at home or in the office that stays on. Helpers keep working while you’re away.'), () => chooseWhere('remote')),
    place('file', 'ask', tr('A file someone sent you'), tr('Join a greenhouse someone else runs, with the file they sent. No Terminal needed.'), chooseFile));
  where.append(el('h2', 'add-h', tr('1 · Where it lives')), places);
  const details = el('section', 'add-sec');
  details.id = 'add-details';
  details.append(el('h2', 'add-h', tr('2 · Details')), el('p', 'hint', tr('Choose where it lives first.')));
  left.append(where, details);

  const right = el('div', 'add-right');
  const h = el('h2', 'add-title');
  h.id = 'add-title';
  const lead = el('p', 'add-lead');
  lead.id = 'add-lead';
  const before = el('div', 'add-before');
  before.id = 'add-before';
  const runBox = el('div', 'add-run');
  runBox.id = 'add-run';
  const steps = el('div', 'add-steps');
  steps.id = 'add-steps';
  const prog = el('div', 'add-prog');
  const bar2 = el('div', 'add-progress');
  bar2.id = 'add-progress';
  bar2.setAttribute('role', 'progressbar');
  bar2.setAttribute('aria-label', tr('Setup progress'));
  bar2.setAttribute('aria-valuemin', '0');
  bar2.append(el('i'));
  const elapsed = el('span', 'add-elapsed');
  elapsed.id = 'add-elapsed';
  prog.append(bar2, elapsed);
  const trust = el('div', 'add-trust');
  trust.id = 'add-trust';
  trust.hidden = true;
  const logHead = el('div', 'add-log-head');
  const copy = el('button', 'btn small ghost', tr('Copy'));
  copy.id = 'add-copy';
  copy.type = 'button';
  copy.title = tr('Copy the log');
  copy.onclick = () => navigator.clipboard?.writeText(setup?.log || '').then(() => toast(tr('Log copied')), (e) => toast(friendly(e), true));
  logHead.append(el('span', '', tr('Log')), copy);
  // The installer's own output, as it printed it (.tech: support reads it).
  const log = el('pre', 'add-log tech');
  log.id = 'add-log';
  runBox.append(steps, prog, trust, logHead, log);
  const acts = el('div', 'actions add-actions');
  acts.id = 'add-actions';
  right.append(h, lead, before, runBox, acts);

  const cols = el('div', 'add-cols');
  cols.append(left, right);
  $('#add-view').replaceChildren(bar, cols);
}

// pressWhere marks the place chosen. A setup that stopped or waits for
// a host key is put aside once another place is chosen.
function pressWhere(where) {
  if (setup && !setup.running && addPage.where !== where) setup = null;
  addPage.where = where;
  for (const b of document.querySelectorAll('#add-where .add-place')) b.setAttribute('aria-pressed', String(b.dataset.where === where));
}

function chooseWhere(where) {
  if (addPage.where === where) return; // what's typed stays
  pressWhere(where);
  $('#add-details').replaceChildren(el('h2', 'add-h', tr('2 · Details')), detailsForm(where));
  drawSetup();
}

// fromFile names the file the greenhouses came from; its name is the
// person's own file, kept as it is (.tech), whatever it ends in.
function fromFile(name) {
  const p = el('p', 'hint', tr('From '));
  p.append(el('span', 'tech', name), '. The app keeps its own copy of this file; you can delete the one you were sent.');
  return p;
}

/* A greenhouse from a file someone sent you: picked in Finder, its
   greenhouses listed to choose and name, then added and checked: who the
   file signs in as. The app keeps its own copy. */
async function chooseFile() {
  let path;
  try { path = await App.PickKubeconfig(); } catch (e) { toast(friendly(e), true); return; }
  if (!path) return;
  const d = $('#add-details');
  let f;
  try { f = await App.ReadKubeconfig(path); } catch (e) {
    pressWhere('file');
    d.replaceChildren(el('h2', 'add-h', tr('2 · The file')), el('p', 'hint warn', friendly(e)), actionsRow(wbtn(tr('Choose another file'), 'primary', chooseFile)));
    drawSetup();
    return;
  }
  pressWhere('file');
  const list = el('div', 'kf-list');
  for (const c of f.contexts || []) {
    const row = el('div', 'kf-row');
    const pick = el('input');
    pick.type = 'checkbox';
    pick.checked = true;
    pick.value = c.context;
    pick.setAttribute('aria-label', tr("Add {0}", c.context));
    const name = el('input');
    name.type = 'text';
    name.value = c.context;
    name.setAttribute('aria-label', tr("Name for {0}", c.context));
    name.spellcheck = false;
    const info = el('div', 'kf-info');
    // Its space (.tech, the value only) tells two on one server for one
    // person apart.
    const as = el('span', '', tr("as {0}", c.user || 'unknown'));
    if (c.namespace) as.append(' · ', el('span', 'tech', c.namespace));
    info.append(el('span', '', (c.server || '').replace(/^https?:\/\//, '')), as);
    if (c.known) info.append(el('span', 'warn', tr('This Mac already has one by this name; the copy gets its own.')));
    if (c.refused) { pick.checked = false; pick.disabled = true; name.disabled = true; info.append(el('span', 'warn', tr("Can't be added: {0}.", c.refused))); }
    row.append(pick, name, info);
    list.append(row);
  }
  const add = wbtn(tr('Add greenhouse'), 'primary', async () => {
    const picks = [...list.querySelectorAll('.kf-row')].filter((r) => r.querySelector('input[type=checkbox]').checked)
      .map((r) => ({ context: r.querySelector('input[type=checkbox]').value, name: r.querySelector('input[type=text]').value.trim() }));
    if (!picks.length) { toast(tr('Pick at least one greenhouse'), true); return; }
    let added;
    try { added = await App.AddKubeconfig(f.path, picks); } catch (e) { toast(friendly(e), true); return; }
    addPage.filed = true;
    $('#add-left').disabled = true;
    const done = el('div', 'kf-done');
    for (const t of added) {
      const line = el('p', '', tr("Checking {0}…", t.name));
      line.setAttribute('aria-busy', 'true');
      done.append(line);
      App.SignedInAs(t).then((who) => { line.textContent = tr("Connected as {0} to {1}.", who, t.name); line.className = 'ok'; },
        (e) => { line.textContent = tr("{0} was added, but doesn’t answer yet: {1}", t.name, friendly(e)); line.className = 'warn'; })
        .finally(() => line.removeAttribute('aria-busy'));
    }
    $('#add-before').replaceChildren(done);
    drawSetup();
    await reloadTargets();
  });
  d.replaceChildren(el('h2', 'add-h', tr('2 · Greenhouses in the file')),
    fromFile(path.split('/').pop()), list,
    el('p', 'hint', tr('If the greenhouse is on someone’s Tailscale network, sign in under Settings → Tailscale first.')),
    actionsRow(add));
  drawSetup();
}

// detailsForm is the form for a greenhouse on this Mac or another
// computer; it makes the same request setup has always had.
function detailsForm(where) {
  const form = el('form', 'add-form');
  form.append(field(tr('Name'), 'name', { required: true, placeholder: where === 'mac' ? tr('My Mac') : tr('Office') }));
  if (where === 'remote') {
    const r = el('div', 'row2');
    r.append(field(tr('Address'), 'host', { required: true, placeholder: '192.168.1.20' }), field(tr('SSH user'), 'user', { required: true, placeholder: 'ubuntu' }));
    form.append(r, el('p', 'hint', tr('Connects over SSH with the keys already on this Mac.')));
  }
  const creds = el('label', 'field');
  creds.append(tr('Sign helpers in'));
  const sel = el('select');
  sel.name = 'copyFrom';
  for (const [i, t] of state.targets.entries()) if (!state.fleets[keyOf(t)]?.error && t.context !== '__demo__') sel.append(new Option(tr("Same as {0}", gardenName(t)), String(i)));
  sel.append(new Option(tr('With my Claude account, once it’s ready'), 'account'));
  sel.append(new Option(tr('Paste a Claude key'), 'paste'));
  sel.append(new Option(tr('Later'), ''));
  if (sel.options.length === 3) sel.value = 'account'; // no greenhouse to copy from
  creds.append(sel);
  const key = keyBlock();
  const showKey = () => { key.hidden = sel.value !== 'paste'; };
  sel.onchange = showKey;
  showKey();
  form.append(creds, key);
  const adv = el('details', 'advanced');
  adv.append(el('summary', '', tr('Advanced')));
  const safety = el('label', 'check');
  const cb = el('input');
  cb.type = 'checkbox';
  cb.name = 'gvisor';
  cb.checked = true;
  safety.append(cb, tr('Extra isolation (recommended): helpers run in a sandbox, sealed off from the computer.'));
  adv.append(safety);
  if (where === 'mac') {
    const r = el('div', 'row3');
    r.append(field('CPUs', 'cpus', { type: 'number', value: '2', min: '1', max: '16' }), field(tr('Memory GB'), 'memoryGB', { type: 'number', value: '4', min: '2', max: '64' }), field(tr('Disk GB'), 'diskGB', { type: 'number', value: '40', min: '20', max: '500' }));
    adv.append(r);
  } else {
    const r = el('div', 'row2');
    r.append(field(tr('SSH port'), 'port', { type: 'number', value: '22', min: '1', max: '65535' }), field(tr('Key file'), 'keyFile', { placeholder: '~/.ssh/id_ed25519' }, 'optional'));
    adv.append(r, field(tr('Sudo password'), 'sudoPassword', { type: 'password', autocomplete: 'off', placeholder: tr('only if asked; never stored') }, 'optional'));
    // With a key, the computer joins the tailnet and is reached there;
    // public SSH is closed where that can be done safely.
    const keys = el('a', '', tr('Make a key'));
    keys.href = 'https://login.tailscale.com/admin/settings/keys';
    keys.onclick = (e) => { e.preventDefault(); BrowserOpenURL(keys.href); };
    const tsHint = el('p', 'hint');
    tsHint.append(tr('Joins the computer to your tailnet: the greenhouse is reached there, and public SSH is closed where that can be done safely. Used once, never stored. '), keys, tr(' (one-off, not reusable, is best).'));
    adv.append(field(tr('Tailscale auth key'), 'tailscaleAuthKey', { type: 'password', autocomplete: 'off', placeholder: tr('tskey-auth-…') }, 'optional'), tsHint);
  }
  adv.append(field(tr('Space name'), 'namespace', { placeholder: 'tiny' }, 'optional'), el('p', 'hint', tr('Leave empty unless someone told you a name.')));
  form.append(adv);
  const go = el('button', 'btn primary', tr('Create greenhouse'));
  go.type = 'submit';
  form.append(actionsRow(go));
  // The right column names the greenhouse as it's typed.
  form.querySelector('input[name=name]').addEventListener('input', drawSetup);
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (setup?.running) return;
    const req = await formRequest(form, where);
    if (req) return grow(req);
  };
  return form;
}

// formRequest makes the setup request from what form holds now, or says
// what's missing and gives null.
async function formRequest(form, where) {
  if (!form.reportValidity()) return null;
  const d = Object.fromEntries(new FormData(form));
  const copyFrom = ['', 'paste', 'account'].includes(d.copyFrom) ? null : state.targets[Number(d.copyFrom)];
  const account = d.copyFrom === 'account';
  const token = d.copyFrom === 'paste' ? (d.token || '').trim() : '';
  if (where === 'mac') {
    const l = await App.Local();
    if (!l.lima) { toast(l.hint || tr('This Mac can’t run greenhouses yet.'), true); return null; }
    return { local: true, name: slug(d.name), gvisor: !!d.gvisor, cpus: Number(d.cpus), memoryGB: Number(d.memoryGB), diskGB: Number(d.diskGB), copyFrom, token, account };
  }
  return { name: slug(d.name), host: d.host.trim(), user: d.user.trim(), port: Number(d.port) || 22, keyFile: (d.keyFile || '').trim(), sudoPassword: d.sudoPassword || '',
    namespace: (d.namespace || '').trim() || 'tiny', gvisor: !!d.gvisor, trustFingerprint: '', copyFrom, token, account,
    tailscaleAuthKey: (d.tailscaleAuthKey || '').trim() };
}

// grow starts setup with request req: one at a time. It settles once the
// setup has started; how it goes arrives as "install:event", and the
// footer line follows it (setupFoot).
function grow(req) {
  if (setup?.running) return Promise.resolve();
  const prev = setup;
  const steps = STEPS.filter(([id]) => (id !== 'gvisor' || req.gvisor) && (id !== 'vm' || req.local) && (!['tailnet', 'ports'].includes(id) || req.tailscaleAuthKey))
    .map(([id, label]) => ({ id, label, state: '', detail: '', startedAt: 0, endedAt: 0 }));
  // Trusting the computer carries on the same setup: its log goes on.
  const log = req.trustFingerprint && prev?.req.name === req.name ? prev.log : '';
  const s = { req, where: req.local ? 'mac' : 'remote', steps, log, startedAt: Date.now(), endedAt: 0, ok: false, error: '', trust: '', target: null, running: true, seen: false };
  setup = s;
  drawSetup();
  const call = req.local
    ? App.InstallLocal({ name: req.name, cpus: req.cpus, memoryGB: req.memoryGB, diskGB: req.diskGB, gvisor: req.gvisor, copyFrom: req.copyFrom, token: req.token })
    : App.Install(req);
  return call.then(() => {}, (e) => { if (setup === s) endSetup(false, friendly(e)); });
}

// finishStep marks step st of setup s finished (ok, warn, error) at now.
// A step that never said it began began when the one before it ended.
function finishStep(s, st, state, now) {
  if (!st.startedAt) { const i = s.steps.indexOf(st); st.startedAt = (i > 0 && s.steps[i - 1].endedAt) || s.startedAt; }
  st.state = state;
  st.endedAt = now;
}

// SECRET_FIELDS are what setup is given once and never keeps: a setup
// that did well needs no retry, so they go from the form and the request
// at once. A stopped setup, or one waiting to trust the computer, keeps
// them for its Try again or Trust and continue.
const SECRET_FIELDS = ['sudoPassword', 'tailscaleAuthKey', 'token'];
function forgetSecrets(s) {
  for (const k of SECRET_FIELDS) {
    delete s.req[k];
    for (const i of document.querySelectorAll(`#add-view input[name=${k}]`)) i.value = '';
  }
}

function endSetup(ok, text, target) {
  const s = setup;
  if (!s || !s.running) return;
  const now = Date.now();
  Object.assign(s, { running: false, endedAt: now, ok, target: target || null });
  if (ok) {
    for (const st of s.steps) if (!/ok|warn/.test(st.state)) finishStep(s, st, 'ok', now);
    forgetSecrets(s);
  } else {
    s.error = text;
    const st = s.steps.find((x) => x.state === 'active') || s.steps.find((x) => !/ok|warn/.test(x.state));
    if (st) { finishStep(s, st, 'error', now); st.detail = text; }
  }
  drawSetup();
  setupNews(s);
}

// Progress is written to setup even while the page is away.
EventsOn('install:event', (e) => {
  const s = setup;
  if (!s || !s.running) return;
  s.log += (e.level === 'log' ? '  ' : '• ') + e.text + '\n';
  if (e.level === 'hostkey') {
    // Setup has stopped to ask; trusting the computer starts it again.
    Object.assign(s, { running: false, endedAt: Date.now(), trust: e.data?.fingerprint || '' });
    const st = s.steps.find((x) => x.id === 'connect');
    if (st) { st.state = 'ask'; st.detail = tr('Waiting for you to trust this computer'); }
    drawSetup();
    setupNews(s);
    return;
  }
  if (e.step === 'done') {
    if (e.level === 'ok') { endSetup(true, '', e.data); reloadTargets().then(drawSetup, (err) => console.warn('reading greenhouses:', err)); } else endSetup(false, friendly(e.text));
    return;
  }
  const i = e.step === 'log' ? -1 : s.steps.findIndex((x) => x.id === e.step);
  if (i >= 0) {
    const now = Date.now();
    for (const p of s.steps.slice(0, i)) if (!/ok|warn|error/.test(p.state)) finishStep(s, p, 'ok', now);
    const st = s.steps[i];
    if (e.level === 'info') { st.state = 'active'; st.startedAt ||= now; } else finishStep(s, st, e.level, now);
    st.detail = e.level === 'warn' ? e.text.replace(/`/g, '') : '';
  }
  drawSetup();
});

// A running setup's clock ticks on the page.
setInterval(() => { if (setup?.running && state.view === 'add') drawSetup(); }, 1000);

const SETUP_WILL = {
  '': [tr('Choose where it lives, then give it a name.')],
  mac: [tr('Makes a small virtual computer on this Mac'), tr('Installs the engine and the sandbox in it'), tr('Sets up the greenhouse and signs helpers in')],
  remote: [tr('Connects to the computer with the SSH keys on this Mac'), tr('Checks it, then installs the engine and the sandbox'), tr('Saves the connection on this Mac'), tr('Sets up the greenhouse and signs helpers in')],
};

// drawSetup draws the right column from setup, in place: text and
// classes change, and buttons are made again only when what can be done
// changes (setup ending, a host key to trust), never under a press.
function drawSetup() {
  if (!addPage.built) return;
  const s = setup;
  // An ended setup on show has been seen: the footer lets it go.
  if (s && !s.running && state.view === 'add') s.seen = true;
  setupFoot();
  // The log follows its end, unless scrolled up to read, once the column
  // has its new size.
  const log = $('#add-log');
  const follow = log.scrollHeight - log.scrollTop - log.clientHeight < 24;
  // With no greenhouse yet, Back goes to the empty helper list, which
  // says how to start: the greenhouse bar's Helpers isn't there then.
  const typed = $('#add-details input[name=name]')?.value.trim();
  const name = s ? title(s.req.name) : typed ? title(slug(typed)) : '';
  const file = !s && addPage.where === 'file';
  const phase = s ? (s.running ? 'running' : s.ok ? 'ok' : s.trust ? 'trust' : 'error') : addPage.filed ? 'filed' : file ? 'file' : addPage.where || 'none';
  $('#add-title').textContent = phase === 'ok' ? tr("{0} is ready", name) : phase === 'error' ? tr('Setup stopped')
    : phase === 'filed' ? tr('Added') : file ? tr('3 · Adding from the file') : tr("3 · Setting up{0}", name ? ` ${name}` : '');
  const lead = {
    running: tr('You can leave this page: setup carries on, and the line at the bottom of the window brings you back.'),
    trust: tr('Setup waits for you: this is the first connection to the computer.'),
    ok: s?.req.account ? tr('Everything is set up. Sign helpers in with your Claude account, then give it its first helper.') : tr('Everything is set up. Give it its first helper.'),
    error: tr('Nothing is lost: running setup again picks up where it stopped.'),
  }[phase] || '';
  $('#add-lead').textContent = lead;
  $('#add-lead').hidden = !lead;
  // The left column is locked while setup runs, and once it has done.
  $('#add-left').disabled = phase === 'running' || phase === 'ok' || phase === 'filed';

  const before = $('#add-before');
  before.hidden = !!s;
  if (!s && !addPage.filed && before.dataset.for !== phase) {
    before.dataset.for = phase;
    if (file) {
      before.replaceChildren(el('p', '', tr('The greenhouses you pick join this app. Nothing is installed: they already run on someone’s computer.')),
        el('p', 'hint', tr('Then the app checks who the file signs you in as.')));
    } else {
      const ul = el('ul', 'add-will');
      for (const line of SETUP_WILL[addPage.where] || SETUP_WILL['']) ul.append(el('li', '', line));
      before.replaceChildren(ul, el('p', 'hint', tr('Takes a few minutes. You can keep working.')));
    }
  }
  $('#add-run').hidden = !s;
  if (s) drawSetupRun(s);
  drawSetupActions(phase, s);
  if (follow) log.scrollTop = log.scrollHeight;
}

function drawSetupRun(s) {
  const now = Date.now();
  const list = $('#add-steps');
  // A new setup gets its own rows; the same one has them changed in place.
  if (list.dataset.for !== String(s.startedAt)) {
    list.dataset.for = String(s.startedAt);
    list.replaceChildren(...s.steps.map((st) => {
      const row = el('div', 'step');
      row.dataset.step = st.id;
      row.append(el('span', 'ic'), el('span', 'sl', st.label), el('span', 'st'), el('span', 'sd'));
      return row;
    }));
    $('#add-log').textContent = '';
  }
  s.steps.forEach((st, i) => {
    const row = list.children[i];
    const cls = `step${st.state ? ` ${st.state}` : ''}`;
    if (row.className !== cls) row.className = cls;
    const time = st.endedAt ? dur(st.endedAt - st.startedAt) : st.state === 'active' ? dur(now - st.startedAt) : '';
    if (row.querySelector('.st').textContent !== time) row.querySelector('.st').textContent = time;
    if (row.querySelector('.sd').textContent !== st.detail) row.querySelector('.sd').textContent = st.detail;
  });
  const done = s.steps.filter((st) => /ok|warn/.test(st.state)).length;
  const bar = $('#add-progress');
  bar.setAttribute('aria-valuemax', String(s.steps.length));
  bar.setAttribute('aria-valuenow', String(done));
  bar.firstChild.style.width = `${(done / (s.steps.length || 1)) * 100}%`;
  $('#add-elapsed').textContent = tr("{0} elapsed", dur((s.endedAt || now) - s.startedAt));
  // The log grows by what's new.
  const log = $('#add-log');
  const have = log.textContent;
  if (have !== s.log) {
    if (s.log.startsWith(have)) log.append(s.log.slice(have.length)); else log.textContent = s.log;
  }
  const trust = $('#add-trust');
  trust.hidden = !s.trust;
  if (s.trust && trust.dataset.fp !== s.trust) {
    trust.dataset.fp = s.trust;
    const fp = s.trust;
    trust.replaceChildren(el('p', '', tr('First connection to this computer. Check its key fingerprint matches, then continue:')), el('code', '', fp),
      actionsRow(wbtn(tr('Trust and continue'), 'primary', () => grow({ ...setup.req, trustFingerprint: fp }))));
  }
  if (!s.trust) delete trust.dataset.fp;
}

// drawSetupActions puts what can be done now under the right column, made
// again only when that changes.
function drawSetupActions(phase, s) {
  const acts = $('#add-actions');
  const sig = `${phase}|${s?.startedAt || ''}`;
  if (acts.dataset.for === sig) return;
  acts.dataset.for = sig;
  const out = [];
  if (phase === 'ok') {
    const target = s.target;
    // A new helper starts in the new greenhouse's list.
    const plant = async () => {
      await reloadTargets();
      const t = targetOf(keyOf(target)) || target;
      goToList(t);
      openNew(t);
    };
    out.push(wbtn(tr('Later'), 'ghost', () => goBack()), wbtn(tr('Add another'), 'ghost', () => { setup = null; addPage.built = false; renderAdd(); }));
    // With the Claude-account option, signing in comes first: its end
    // starts the first helper, so no helper is offered without it.
    if (s.req.account) {
      out.push(wbtn(tr('Sign in with Claude'), 'primary', async () => {
        await reloadTargets();
        accountSignIn(target, 'claude', () => { toast(tr("Helpers in {0} are signed in", gardenName(target))); state.health = {}; plant(); },
          () => { $('#wizard').close(); gardenSettings(target, 'assistants'); });
      }));
    } else out.push(wbtn(tr('Start a helper'), 'primary', plant));
  } else if (phase === 'error') {
    // What the form holds now: a corrected address is what's tried.
    out.push(wbtn(tr('Try again'), 'primary', async () => {
      const form = $('#add-details form');
      const req = form ? await formRequest(form, setup.where) : setup.req;
      if (req) return grow(req);
    }));
  } else if (phase === 'filed') {
    out.push(wbtn(tr('Done'), 'primary', () => goBack()));
  }
  acts.replaceChildren(...out);
  acts.hidden = !out.length;
}

EventsOn('vms:started', () => { state.health = {}; refresh(); });
// A copy landed: remember what came, and redraw the pane if it's open.
function landed(key, name, c) {
  if (!c) return;
  rememberCopied(`${key}/${name}`, c);
  if ($('#pane-body').dataset.for === `${key}/${name}`) $('#pane-body').dataset.for = '';
}
const keyOfHelper = (name) => state.targets.map(keyOf).find((k) => (state.fleets[k]?.rows || []).some((r) => r.name === name));
EventsOn('ship:done', (name, c) => { landed(keyOfHelper(name), name, c); toast(tr("{0} has the folder ({1})", helperName(name), plural(c?.files || 0, 'file'))); refresh(); });
EventsOn('move:done', (name, from, note, c) => { landed(keyOfHelper(name), name, c); toast(note ? tr("{0} copied; {1}", helperName(name), note) : tr("{0} has the copy and carries on. {1} rests where it was.", helperName(name), helperName(from)), !!note); refresh(); });
EventsOn('move:failed', (name, from, why) => { toast(tr("The copy stopped: {0}. {1} is untouched.", why, helperName(from)), true); refresh(); });
EventsOn('ship:failed', (name, why) => { toast(tr("{0} didn’t get the folder: {1}", helperName(name), why), true); refresh(); });

async function loadNames() {
  state.names = (await App.GardenNames().catch((e) => { console.warn('reading greenhouse names:', e); return {}; })) || {};
}
async function reloadTargets() {
  state.targets = (await App.Targets()) || [];
  await loadNames();
  state.health = {};
  readGardens();
  refresh();
}
$('#add-garden').onclick = addGreenhouse;

/* Content from a newer greenhouse. Every item tiny sends may say the
   content version it needs (needs); an item this app doesn't know, or one
   that needs more than it knows, shows its plain words with a note that a
   newer app shows it properly, and a way to get it. */
App.ContentVersion?.().then((v) => { contentVersion = v || 1; }).catch(() => {});

function newerEl(text) {
  const box = el('div', 'newer indent');
  const top = el('div', 'newer-top');
  top.append(el('span', 'newer-note', tr('A newer Tiny Systems shows this properly.')));
  const b = el('button', 'btn small ghost', tr('Check for updates'));
  b.type = 'button';
  b.onclick = () => checkNow();
  top.append(b);
  box.append(top);
  if (text) box.append(el('div', 'newer-text', text));
  return box;
}

/* Updates. A release build has Sparkle, which checks, shows what's new
   and installs (Settings decides whether it waits to be asked). Without
   it (0.1.0, 0.1.1, development builds) a quiet note offers the
   download and the person decides. */

async function checkNow() {
  try { if (await App.CheckForUpdates()) return; } catch {}
  let u;
  try { u = await App.CheckUpdate(); } catch { u = null; }
  if (u && u.available) { try { localStorage.removeItem('update-skipped'); } catch {} checkUpdate(); return; }
  toast(tr("You have the latest version ({0})", await App.Version()));
}

async function checkUpdate() {
  let u;
  try { u = await App.CheckUpdate(); } catch { return; }
  if (!u || !u.available) return;
  let skipped = '';
  try { skipped = localStorage.getItem('update-skipped') || ''; } catch {}
  if (skipped === u.version) return;
  $('#update-text').textContent = tr("Tiny Systems {0} is available", u.version);
  $('#update-get').onclick = () => BrowserOpenURL(u.url);
  $('#update-close').onclick = () => {
    try { localStorage.setItem('update-skipped', u.version); } catch {}
    $('#update').hidden = true;
  };
  $('#update').hidden = false;
}

/* Start */

// syncLanguage speaks what the setting and this Mac's languages say. It
// returns true when the page is reloading into another language.
async function syncLanguage() {
  try {
    const [cur, sys] = await Promise.all([App.GetSettings(), App.SystemLanguages()]);
    if (setLanguage(pickLanguage(cur?.language, sys || []))) { location.reload(); return true; }
  } catch (err) {
    console.warn('reading the language:', err);
  }
  translateDom();
  return false;
}

async function start() {
  if (await syncLanguage()) return;
  App.Version().then((v) => { appVersion = v; }).catch((e) => console.warn('reading the version:', e));
  setView('helpers');
  state.targets = (await App.Targets()) || [];
  await loadNames();
  targetsKnown = true;
  renderTop();
  readGardens();
  // A first run opens on Add greenhouse; the greenhouse it adds is read
  // on the usual clock.
  if (!state.targets.length) { renderList(); addGreenhouse(); setInterval(refresh, REFRESH_MS); macSessionsClock(); return; }
  await refresh();
  const pick = await App.DemoSelect();
  if (pick === 'gardens') { setView('gardens'); setInterval(refresh, REFRESH_MS); return; }
  // The list fills the window; a helper opens first only when asked for.
  const first = pick && allRows().find((r) => r.name === pick);
  if (first) select(first.key, first.name);
  setInterval(refresh, REFRESH_MS);
  macSessionsClock();
}

// This Mac's own conversations are read now and every minute, whatever
// greenhouses there are (none yet, on a first run).
function macSessionsClock() {
  loadMacSessions();
  setInterval(loadMacSessions, 60 * 1000);
}

start();
checkUpdate();
setInterval(checkUpdate, 6 * 60 * 60 * 1000);
