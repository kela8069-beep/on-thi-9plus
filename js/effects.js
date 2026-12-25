// Motion that marks real progress. Everything stays still for people who ask their device for less motion.
import { num } from './html.js';

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Pen strokes, drawn as if by hand. "draw" makes them appear stroke by stroke.
const stroke = (name, box, path, draw) => `<svg class="pen ${name}${draw ? ' draw' : ''}" viewBox="${box}" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="${path}"/></svg>`;
export const circled = (draw) => stroke('circled', '0 0 200 120', 'M150 13C92-4 16 13 9 58 3 103 70 116 118 112 172 108 198 84 192 52 187 21 138 5 82 13', draw);
export const tick = (draw) => stroke('tick', '0 0 40 40', 'M6 22C10 25 13 29 15 34 19 22 26 12 36 5', draw);
export const cross = (draw) => stroke('cross', '0 0 40 40', 'M8 8C16 15 25 24 33 33M32 7C24 15 15 25 7 33', draw);

export function countUp(el, value, ms = 900) {
  if (calm()) { el.textContent = num(value); return; }
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / ms);
    el.textContent = num(t < 1 ? Math.round(value * (1 - (1 - t) ** 3) * 10) / 10 : value);
    if (t < 1 && el.isConnected) requestAnimationFrame(step);
  };
  el.textContent = '0';
  requestAnimationFrame(step);
  setTimeout(() => { el.textContent = num(value); }, ms + 150);     // a slow or hidden page must still end on the real score
}

// Squares of the exercise book thrown up once, then gone.
export function celebrate() {
  if (calm()) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'party';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const scale = Math.min(2, devicePixelRatio || 1);
  const { clientWidth: width, clientHeight: height } = canvas;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  const colors = ['--party-1', '--party-2', '--party-3'].map((name) => { canvas.style.color = `var(${name})`; return getComputedStyle(canvas).color; });
  const pieces = Array.from({ length: Math.min(110, Math.round(width / 6)) }, (_, i) => ({
    x: width / 2 + (Math.random() - 0.5) * width * 0.3, y: height * 0.42,
    vx: (Math.random() - 0.5) * width * 1.3, vy: -height * (0.45 + Math.random() * 0.65),
    size: 6 + Math.random() * 7, turn: Math.random() * 6, spin: (Math.random() - 0.5) * 9, color: colors[i % colors.length],
  }));
  const start = performance.now();
  let before = start;
  const frame = (now) => {
    const dt = Math.min(0.04, (now - before) / 1000);
    before = now;
    const age = (now - start) / 1000;
    if (age > 2.2) { canvas.remove(); return; }
    ctx.clearRect(0, 0, width, height);
    ctx.globalAlpha = Math.min(1, (2.2 - age) * 2);
    for (const p of pieces) {
      p.vy += height * 1.5 * dt;
      p.vx *= 1 - dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.turn += p.spin * dt;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.turn);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, (-p.size / 2) * Math.cos(p.turn), p.size, p.size * Math.abs(Math.cos(p.turn)) + 1);
      ctx.restore();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
