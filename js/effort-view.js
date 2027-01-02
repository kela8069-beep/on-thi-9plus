// How effort points look: a gold coin with slanted figures of its own, so that nobody takes them for the marks of an exam.
import { calm } from './effects.js';
import { SIGNS, pointsIn } from './effort.js';
import { icon } from './icons.js';

// plus: what one question brought. Without it a sum.
export const coin = (n, plus = false) => `<span class="xp"><span class="sr">Điểm hiệu quả </span>${icon('bolt')}<b>${plus ? '+' : ''}${n}</b></span>`;

const reasons = (signs) => signs.map((s, i) => (i ? SIGNS[s][0].toLowerCase() + SIGNS[s].slice(1) : SIGNS[s])).join(', ');
// The points of one question, with the reason. Empty for a question that brought none because it was left empty.
export const gainLine = (points) => (points ? `<p class="gain">${coin(pointsIn(points), true)}<span>${reasons(points.signs) || 'Câu bình thường'}</span></p>` : '');

const ROLL = 450;       // ms
// Plays once when points are won: the coin pops up, sparks fly and the number runs up. box: what holds the coin.
export function win(box) {
  const el = box?.querySelector('.xp');
  if (!el || calm()) return;
  el.classList.add('won');
  const figure = el.querySelector('b');
  const text = figure.textContent;
  const [sign, value] = [text.startsWith('+') ? '+' : '', Number(text.replace('+', ''))];
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / ROLL);
    figure.textContent = t < 1 ? `${sign}${Math.round(value * t)}` : text;
    if (t < 1 && figure.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  setTimeout(() => { figure.textContent = text; }, ROLL + 150);     // a slow or hidden page must still end on the real number
}
