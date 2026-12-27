// Two charts small enough to stand beside a number.
import { num } from './html.js';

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
