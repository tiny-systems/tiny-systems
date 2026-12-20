// Line icons for the bars: 16 px, drawn on a 16-unit grid with a 1.5
// stroke in currentColor and no fill, so each takes its button's colour
// (dim at rest, bright when on show). icon(name) returns a fresh <svg>,
// hidden from screen readers: the button's words say what it is.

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
};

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
