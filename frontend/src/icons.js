// Line icons for the bars: 16 px, drawn on a 16-unit grid with a 1.5
// stroke in currentColor and no fill, so each takes its button's colour
// (dim at rest, bright when on show). icon(name) returns a fresh <svg>,
// hidden from screen readers: the button's words say what it is.

import { tr, english } from './i18n.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export const ICONS = {
  // Helpers: a small sprout.
  sprout: '<path d="M8 14V8.5"/><path d="M8 9.5C8 7 6.4 5.5 3.5 5.5 3.5 8 5 9.5 8 9.5Z"/><path d="M8 8C8 5 9.8 3 12.8 3 12.8 6 11 8 8 8Z"/><path d="M5.5 14h5"/>',
  // Requests: two speech bubbles.
  bubbles: '<path d="M10 4.6V3.5A1.5 1.5 0 0 0 8.5 2h-5A1.5 1.5 0 0 0 2 3.5v3A1.5 1.5 0 0 0 3.5 8H4v2l2.2-2"/><path d="M7.5 6.5h5A1.5 1.5 0 0 1 14 8v3a1.5 1.5 0 0 1-1.5 1.5H12v2l-2.5-2h-2A1.5 1.5 0 0 1 6 11V8a1.5 1.5 0 0 1 1.5-1.5Z"/>',
  // Overview: four tiles.
  grid: '<rect x="2" y="2" width="5" height="5" rx="1.3"/><rect x="9" y="2" width="5" height="5" rx="1.3"/><rect x="2" y="9" width="5" height="5" rx="1.3"/><rect x="9" y="9" width="5" height="5" rx="1.3"/>',
  // People: two heads.
  people: '<circle cx="6" cy="5.5" r="2.5"/><path d="M1.75 14c0-2.4 1.9-4.2 4.25-4.2s4.25 1.8 4.25 4.2"/><path d="M10.2 3.3a2.2 2.2 0 1 1 .6 4.3"/><path d="M11.6 9.9c1.6.3 2.7 1.9 2.7 4.1"/>',
  // Sign-ins: a key.
  key: '<circle cx="5" cy="11" r="3"/><path d="M7.2 8.8 14 2"/><path d="m11.2 4.8 2 2"/><path d="m9.4 6.6 1.4 1.4"/>',
  // Internet: a globe.
  globe: '<circle cx="8" cy="8" r="6"/><path d="M2 8h12"/><path d="M8 2c-1.7 1.7-2.5 3.7-2.5 6s.8 4.3 2.5 6c1.7-1.7 2.5-3.7 2.5-6S9.7 3.7 8 2Z"/>',
  // Advanced: sliders.
  sliders: '<path d="M2 4.5h6.25M11.75 4.5H14M2 11.5h2.25M7.75 11.5H14"/><circle cx="10" cy="4.5" r="1.75"/><circle cx="6" cy="11.5" r="1.75"/>',
  // Top bar and helper page.
  // Map: a folded map.
  map: '<path d="M1.8 4 6 2.3l4 1.7 4.2-1.7v9.7L10 13.7 6 12l-4.2 1.7Z"/><path d="M6 2.3V12M10 4v9.7"/>',
  // Settings: a gear.
  gear: '<circle cx="8" cy="8" r="2.1"/><path d="M8 1.8v1.6M8 12.6v1.6M14.2 8h-1.6M3.4 8H1.8M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1M12.4 12.4l-1.1-1.1M4.7 4.7 3.6 3.6"/><circle cx="8" cy="8" r="4.6"/>',
  // Chat: one speech bubble.
  bubble: '<path d="M3.5 2.5h9A1.5 1.5 0 0 1 14 4v6a1.5 1.5 0 0 1-1.5 1.5H8l-3.2 2.6v-2.6H3.5A1.5 1.5 0 0 1 2 10V4a1.5 1.5 0 0 1 1.5-1.5Z"/>',
  // Changes: plus and minus lines.
  diff: '<path d="M8 2.5v5M5.5 5h5"/><path d="M5.5 10h5"/><path d="M4 13.5h8"/>',
  // Files: a folder.
  folder: '<path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.8l1.5 1.6h4.7A1.5 1.5 0 0 1 14 6.1V12a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 12Z"/>',
  // Assistant's screen, Shell: a prompt.
  terminal: '<rect x="1.8" y="2.8" width="12.4" height="10.4" rx="1.5"/><path d="m4.5 6.2 2 1.8-2 1.8"/><path d="M8.2 10.2h3.3"/>',
  // Monitoring: a pulse line.
  pulse: '<path d="M1.8 8.5h2.7l1.6-4 2.4 8 1.8-5.5 1 1.5h2.9"/>',
  // Pull request: two branches meeting.
  pr: '<circle cx="4.5" cy="3.5" r="1.5"/><circle cx="4.5" cy="12.5" r="1.5"/><circle cx="11.5" cy="12.5" r="1.5"/><path d="M4.5 5v6"/><path d="M11.5 11V6.5A2 2 0 0 0 9.5 4.5H7.5"/><path d="m9 3 -1.5 1.5L9 6"/>',
  // Allowed sites: a tick in a circle.
  check: '<circle cx="8" cy="8" r="6"/><path d="m5.4 8.2 1.8 1.8 3.4-3.6"/>',
  // Turned away: a crossed circle.
  ban: '<circle cx="8" cy="8" r="6"/><path d="m3.8 12.2 8.4-8.4"/>',
  // Section headings on the greenhouse page and Settings.
  // MCP servers: a plug.
  plug: '<path d="M6 2v3M10 2v3"/><path d="M4 5h8v2.5a4 4 0 0 1-8 0Z"/><path d="M8 11.5V14"/>',
  // Name: a tag.
  tag: '<path d="M2.2 2.2h5.3l6.3 6.3-5.3 5.3-6.3-6.3Z"/><circle cx="5.2" cy="5.2" r="1"/>',
  // Needs a look: a warning triangle.
  alert: '<path d="M8 2.2 14.2 13H1.8Z"/><path d="M8 6.5v3"/><path d="M8 11.4v.1"/>',
  // Its computer(s): a chip.
  chip: '<rect x="4" y="4" width="8" height="8" rx="1.2"/><path d="M6.5 4V2M9.5 4V2M6.5 14v-2M9.5 14v-2M4 6.5H2M4 9.5H2M14 6.5h-2M14 9.5h-2"/>',
  // What is in it: a box.
  box: '<path d="M2.5 5 8 2.5 13.5 5v6L8 13.5 2.5 11Z"/><path d="M2.5 5 8 7.5 13.5 5"/><path d="M8 7.5v6"/>',
  // About it: an i in a circle.
  info: '<circle cx="8" cy="8" r="6"/><path d="M8 7.2V11"/><path d="M8 5v.1"/>',
  // Sandbox: a shield.
  shield: '<path d="M8 1.8 13 3.6v4c0 3-2.1 5.3-5 6.6-2.9-1.3-5-3.6-5-6.6v-4Z"/>',
  // Keep the key out of helpers: a padlock.
  lock: '<rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2"/>',
  // Federation: an ID card.
  idcard: '<rect x="1.8" y="3.2" width="12.4" height="9.6" rx="1.5"/><circle cx="5.6" cy="7.4" r="1.4"/><path d="M3.6 10.6c.4-1 1.1-1.5 2-1.5s1.6.5 2 1.5"/><path d="M9.5 6.8h2.8M9.5 9.2h2.8"/>',
  // Greenhouse runtime: layers.
  layers: '<path d="M8 2 14 5 8 8 2 5Z"/><path d="M2 8l6 3 6-3"/><path d="M2 11l6 3 6-3"/>',
  // Delete / remove: a bin.
  trash: '<path d="M2.5 4h11"/><path d="M6 4V2.5h4V4"/><path d="M3.8 4l.7 9.5h7l.7-9.5"/><path d="M6.6 6.8v4M9.4 6.8v4"/>',
  // This Mac: a laptop.
  laptop: '<rect x="3" y="3" width="10" height="7" rx="1"/><path d="M1.5 12.8h13"/>',
  // Updates: two turning arrows.
  refresh: '<path d="M13 6.5A5 5 0 0 0 3.8 4.6L2.5 6"/><path d="M2.5 2.8V6h3.2"/><path d="M3 9.5a5 5 0 0 0 9.2 1.9L13.5 10"/><path d="M13.5 13.2V10h-3.2"/>',
  // Tailscale: three linked dots.
  network: '<circle cx="8" cy="3.5" r="1.6"/><circle cx="3.5" cy="12" r="1.6"/><circle cx="12.5" cy="12" r="1.6"/><path d="M7.2 5 4.3 10.6M8.8 5l2.9 5.6M5.1 12h5.8"/>',
  // Phone: a phone.
  phone: '<rect x="4.5" y="1.8" width="7" height="12.4" rx="1.5"/><path d="M7.2 11.8h1.6"/>',
  // Help: a question mark in a circle.
  help: '<circle cx="8" cy="8" r="6"/><path d="M6.3 6.2a1.8 1.8 0 1 1 2.5 1.7c-.5.2-.8.6-.8 1.1v.4"/><path d="M8 11.3v.1"/>',
};

// SECTION_ICONS names the icon a section heading carries, by its words.
// A heading with no entry has none.
export const SECTION_ICONS = {
  'Needs a look': 'alert',
  'Its computer': 'chip',
  'Its computers': 'chip',
  'What is in it': 'box',
  'About it': 'info',
  'What helpers may reach': 'globe',
  'Name': 'tag',
  'MCP servers for every helper': 'plug',
  'MCP servers for its helpers': 'plug',
  'Sandbox': 'shield',
  'Keep the Claude key out of helpers': 'lock',
  'Claude Console federation': 'idcard',
  'Greenhouse runtime': 'layers',
  'Delete this greenhouse': 'trash',
  'Remove this greenhouse': 'trash',
  'This Mac': 'laptop',
  'Language': 'globe',
  'Updates': 'refresh',
  'Tailscale': 'network',
  'Phone': 'phone',
  'Help': 'help',
  'Also on your computers': 'laptop',
  'Allowed sites': 'check',
  'Turned away lately': 'ban',
};

// sectionHead is a section's <h2>: its icon, if it has one, then its words.
// The title may come in English or already in the person's language: the
// icon is looked up by the English.
export function sectionHead(title, tag = 'h2') {
  const h = document.createElement(tag);
  const en = english(title);
  const name = SECTION_ICONS[en];
  if (name) {
    h.className = 'sec-h';
    h.append(icon(name));
  }
  h.append(tr(en));
  return h;
}

export function icon(name) {
  const s = document.createElementNS(SVG_NS, 'svg');
  s.setAttribute('class', `ico ico-${name}`);
  s.setAttribute('viewBox', '0 0 16 16');
  s.setAttribute('width', '16');
  s.setAttribute('height', '16');
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.5');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('focusable', 'false');
  s.innerHTML = ICONS[name] || '';
  return s;
}

// withIcon puts an icon before a button's words and lays the two out in a
// row. It returns the button.
export function withIcon(b, name) {
  b.classList.add('with-ico');
  b.prepend(icon(name));
  return b;
}
