// A line over time with a goal line. Draws itself again when its width changes. Returns a function that stops it.
import { daysBetween, showDate } from './dates.js';
import { esc, num } from './html.js';

const HEIGHT = 230;
const PAD = { top: 26, right: 16, bottom: 28, left: 34 };

// points: [{ on, value, note }], oldest first, at least two
export function lineChart(box, { points, goal, top, unit, label }) {
  const low = Math.max(0, Math.floor(Math.min(...points.map((p) => p.value), goal) - 1));
  const step = Math.max(1, Math.ceil((top - low) / 4));
  const span = daysBetween(points[0].on, points.at(-1).on);
  box.classList.add('chart');

  const draw = () => {
    const width = box.clientWidth;
    if (!width) return;
    const x = (on) => PAD.left + (daysBetween(points[0].on, on) / span) * (width - PAD.left - PAD.right);
    const y = (v) => PAD.top + ((top - v) / (top - low)) * (HEIGHT - PAD.top - PAD.bottom);
    const ticks = [];
    for (let v = top; v >= low; v -= step) ticks.push(v);
    const last = points.at(-1);
    box.innerHTML = `<svg width="${width}" height="${HEIGHT}" role="img" aria-label="${esc(label)}">
      ${ticks.map((v) => `<line class="grid" x1="${PAD.left}" x2="${width - PAD.right}" y1="${y(v)}" y2="${y(v)}"/><text x="${PAD.left - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
      <line class="goal" x1="${PAD.left}" x2="${width - PAD.right}" y1="${y(goal)}" y2="${y(goal)}"/><text x="${PAD.left + 4}" y="${y(goal) - 6}">Mục tiêu ${num(goal)}</text>
      <text x="${PAD.left}" y="${HEIGHT - 8}">${showDate(points[0].on)}</text><text x="${width - PAD.right}" y="${HEIGHT - 8}" text-anchor="end">${showDate(last.on)}</text>
      <line class="cursor" y1="${PAD.top}" y2="${HEIGHT - PAD.bottom}" visibility="hidden"/>
      <polygon class="area" points="${x(points[0].on)},${y(low)} ${points.map((p) => `${x(p.on)},${y(p.value)}`).join(' ')} ${x(last.on)},${y(low)}"/>
      <polyline points="${points.map((p) => `${x(p.on)},${y(p.value)}`).join(' ')}"/>
      ${points.length <= 20 ? points.map((p) => `<circle cx="${x(p.on)}" cy="${y(p.value)}" r="4"/>`).join('') : ''}
      <circle class="end" cx="${x(last.on)}" cy="${y(last.value)}" r="6"/></svg><div class="tip" hidden></div>`;

    const tip = box.querySelector('.tip');
    const cursor = box.querySelector('.cursor');
    const show = (e) => {
      const at = e.clientX - box.getBoundingClientRect().left;
      const p = points.reduce((a, b) => (Math.abs(x(b.on) - at) < Math.abs(x(a.on) - at) ? b : a));
      tip.innerHTML = `<b>${num(p.value)}${unit}</b> ${showDate(p.on)}${p.note ? `<br>${esc(p.note)}` : ''}`;
      tip.hidden = false;
      tip.style.left = `${Math.min(Math.max(0, x(p.on) - tip.offsetWidth / 2), width - tip.offsetWidth)}px`;
      cursor.setAttribute('x1', x(p.on));
      cursor.setAttribute('x2', x(p.on));
      cursor.setAttribute('visibility', 'visible');
    };
    const svg = box.querySelector('svg');
    svg.addEventListener('pointermove', show);
    svg.addEventListener('pointerdown', show);
    svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { tip.hidden = true; cursor.setAttribute('visibility', 'hidden'); } });
  };
  let drawn = 0;
  const watch = new ResizeObserver(() => { if (box.clientWidth !== drawn) { drawn = box.clientWidth; draw(); } });
  watch.observe(box);
  return () => watch.disconnect();
}
