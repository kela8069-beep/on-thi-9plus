// Charts small enough to stand beside a number or a few words.
import { esc, num } from './html.js';

// A score out of ten as a ring in the color of its subject, with a notch where the goal is.
export const dial = (subject, value, goal) => `<div class="dial ${subject}"><svg class="ring" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="27"/>${value
  ? `<circle class="value" cx="32" cy="32" r="27" pathLength="10" stroke-dasharray="${value} 10"/>` : ''}<path class="goal" d="M32 1.2v7.6" transform="rotate(${goal * 36} 32 32)"/></svg><strong>${value === null ? '' : num(value)}</strong></div>`;

const WIDTH = 104;
const HEIGHT = 40;
const EDGE = 5;
// Which way a number goes over time, oldest first. The number itself stands beside it.
export function spark(values) {
  if (values.length < 3) return '';
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const x = (i) => EDGE + (i / (values.length - 1)) * (WIDTH - 2 * EDGE);
  const y = (v) => (high === low ? HEIGHT / 2 : EDGE + ((high - v) / (high - low)) * (HEIGHT - 2 * EDGE));
  const line = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return `<svg class="spark" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" aria-hidden="true"><polygon points="${x(0)},${HEIGHT} ${line} ${x(values.length - 1)},${HEIGHT}"/><polyline points="${line}"/><circle cx="${x(values.length - 1)}" cy="${y(values.at(-1))}" r="4"/></svg>`;
}

const RADIUS = 50;          // of the middle of the ring, in the units of its drawing
const GAP = 3;              // between two parts
// The parts of a whole as a ring, clockwise from the top. parts: [{ id, value, tip }], the id is the class with the color. tip: HTML, see bindTips.
export function donut(parts, middle, label) {
  const all = parts.reduce((sum, p) => sum + p.value, 0);
  const round = 2 * Math.PI * RADIUS;
  const shown = parts.filter((p) => p.value);
  const gap = shown.length > 1 ? GAP : 0;
  let from = gap / 2;
  const arcs = shown.map((p) => {
    const length = (p.value / all) * round;
    const arc = `<circle class="${p.id}" cx="60" cy="60" r="${RADIUS}" stroke-dasharray="${Math.max(1, length - gap).toFixed(2)} ${round.toFixed(2)}" stroke-dashoffset="${(-from).toFixed(2)}" data-tip="${esc(p.tip)}"/>`;
    from += length;
    return arc;
  });
  return `<div class="donut"><svg viewBox="0 0 120 120" role="img" aria-label="${esc(label)}">${arcs.join('')}</svg><p>${middle}</p></div>`;
}

// Scores out of ten side by side, the oldest first, with a line at the goal. recent: how many of the last ones stand out.
export const columns = (subject, scores, { goal, recent, label }) => `<div class="columns ${subject}" role="img" aria-label="${esc(label)}" style="--goal:${goal * 10}%">${scores
  .map((s, i) => `<span data-tip="${esc(s.tip)}"><i${i < scores.length - recent ? ' class="old"' : ''} style="height:${s.value * 10}%"></i></span>`).join('')}</div>`;

// A few words on the mark under the pointer, or under the finger after a tap. They come from data-tip, as HTML.
export function bindTips(box) {
  const tip = Object.assign(document.createElement('div'), { className: 'tip', hidden: true });
  box.append(tip);
  const show = (e) => {
    const mark = e.target.closest('[data-tip]');
    tip.hidden = !mark;
    if (!mark) return;
    tip.innerHTML = mark.dataset.tip;
    const own = box.getBoundingClientRect();
    const at = mark.getBoundingClientRect();
    // Above the mark, or above the pointer for a part of a ring, whose box is the whole ring.
    const [x, y] = mark.ownerSVGElement ? [e.clientX, e.clientY - 14] : [at.left + at.width / 2, at.top - 6];
    tip.style.left = `${Math.max(0, Math.min(x - own.left - tip.offsetWidth / 2, own.width - tip.offsetWidth))}px`;
    tip.style.top = `${y - own.top - tip.offsetHeight}px`;
  };
  box.addEventListener('pointermove', show);
  box.addEventListener('pointerdown', show);
  box.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') tip.hidden = true; });
}
