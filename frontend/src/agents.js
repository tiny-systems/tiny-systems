// Which assistant runs a helper, as a small mark beside its name. The
// marks are simplified single-colour shapes, sized for a 12px slot.

const NS = 'http://www.w3.org/2000/svg';

export const AGENT_NAME = { claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini CLI', command: 'Command' };

function node(tag, attrs) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

const draw = {
  // Claude: a starburst of rounded rays.
  claude(svg) {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const r = i % 2 ? 7.5 : 10;
      svg.append(node('line', {
        x1: 12, y1: 12, x2: (12 + Math.cos(a) * r).toFixed(2), y2: (12 + Math.sin(a) * r).toFixed(2),
        stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round',
      }));
    }
  },
  // OpenAI / Codex: six interlocking loops around a hexagon.
  codex(svg) {
    for (let i = 0; i < 6; i++) {
      svg.append(node('ellipse', {
        cx: 12, cy: 7.6, rx: 3.4, ry: 5.6, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7,
        transform: `rotate(${i * 60} 12 12)`,
      }));
    }
  },
  // Gemini: a four-point sparkle.
  gemini(svg) {
    svg.append(node('path', { d: 'M12 1.5C12.6 7.2 16.8 11.4 22.5 12 16.8 12.6 12.6 16.8 12 22.5 11.4 16.8 7.2 12.6 1.5 12 7.2 11.4 11.4 7.2 12 1.5Z', fill: 'currentColor' }));
  },
  // A command helper: a prompt.
  command(svg) {
    svg.append(node('path', { d: 'M4 7l5 5-5 5M12 18h8', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  },
};

// agentMark is the mark for an assistant ("" or unknown reads as Claude).
export function agentMark(agent, size = 12) {
  const a = draw[agent] ? agent : 'claude';
  const svg = node('svg', { viewBox: '0 0 24 24', width: size, height: size, class: `agent-mark agent-${a}`, role: 'img' });
  svg.append(node('title', {}));
  svg.firstChild.textContent = AGENT_NAME[a];
  svg.setAttribute('aria-label', AGENT_NAME[a]);
  draw[a](svg);
  return svg;
}
