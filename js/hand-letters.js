// A small network that tells handwritten digits, and Đ from S, apart. It runs on the device; its weights are in hand-weights.js.
const SIDE = 24;
const CELLS = 6;
const DIRS = 8;
export const INPUTS = CELLS * CELLS * DIRS + 1;

// Where strokes run in which direction, in a box around the mark. Thick and thin pens give nearly the same numbers.
export function featuresOf(mask, w, h) {
  let [l, r, t, b] = [w, -1, h, -1];
  for (let i = 0; i < mask.length; i++) if (mask[i]) { const x = i % w; const y = (i - x) / w; if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; }
  const out = new Float32Array(INPUTS);
  if (r < 0) return out;
  const [bw, bh] = [r - l + 1, b - t + 1];
  const scale = (SIDE - 4) / Math.max(bw, bh);
  const [left, top] = [(SIDE - bw * scale) / 2, (SIDE - bh * scale) / 2];
  const grey = new Float32Array(SIDE * SIDE);
  const STEPS = 3;
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    let n = 0;
    for (let j = 0; j < STEPS; j++) for (let i = 0; i < STEPS; i++) {
      const sx = Math.floor((x + (i + 0.5) / STEPS - left) / scale);
      const sy = Math.floor((y + (j + 0.5) / STEPS - top) / scale);
      if (sx >= 0 && sy >= 0 && sx < bw && sy < bh && mask[(sy + t) * w + sx + l]) n += 1;
    }
    grey[y * SIDE + x] = n / (STEPS * STEPS);
  }
  const soft = new Float32Array(SIDE * SIDE);
  for (let y = 1; y < SIDE - 1; y++) for (let x = 1; x < SIDE - 1; x++) {
    let sum = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sum += grey[(y + j) * SIDE + x + i] * (2 - Math.abs(i)) * (2 - Math.abs(j));
    soft[y * SIDE + x] = sum / 16;
  }
  const size = SIDE / CELLS;
  for (let y = 1; y < SIDE - 1; y++) for (let x = 1; x < SIDE - 1; x++) {
    const gx = soft[y * SIDE + x + 1] - soft[y * SIDE + x - 1];
    const gy = soft[(y + 1) * SIDE + x] - soft[(y - 1) * SIDE + x];
    const force = Math.hypot(gx, gy);
    if (force < 0.02) continue;
    const turn = ((Math.atan2(gy, gx) / (2 * Math.PI) + 1) * DIRS) % DIRS;
    const [cx, cy] = [(x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5];
    for (const [d, dw] of [[Math.floor(turn), 1 - (turn % 1)], [(Math.floor(turn) + 1) % DIRS, turn % 1]]) {
      for (const [ix, wx] of [[Math.floor(cx), 1 - (cx - Math.floor(cx))], [Math.floor(cx) + 1, cx - Math.floor(cx)]]) {
        for (const [iy, wy] of [[Math.floor(cy), 1 - (cy - Math.floor(cy))], [Math.floor(cy) + 1, cy - Math.floor(cy)]]) {
          if (ix >= 0 && iy >= 0 && ix < CELLS && iy < CELLS) out[(iy * CELLS + ix) * DIRS + (d % DIRS)] += force * dw * wx * wy;
        }
      }
    }
  }
  let sum = 0;
  for (let i = 0; i < INPUTS - 1; i++) sum += out[i];
  for (let i = 0; i < INPUTS - 1; i++) out[i] = Math.sqrt(out[i] / (sum || 1)) * 4;
  out[INPUTS - 1] = Math.max(-2, Math.min(2, Math.log(bw / bh)));
  return out;
}

// net: { hidden, classes, a, b } with a: hidden x (inputs + 1) and b: classes x (hidden + 1). Gives the chance of each class.
export function chancesOf(net, input) {
  const mid = new Float32Array(net.hidden);
  for (let i = 0, k = 0; i < net.hidden; i++) {
    let sum = 0;
    for (let j = 0; j < INPUTS; j++) sum += net.a[k++] * input[j];
    mid[i] = Math.max(0, sum + net.a[k++]);
  }
  const out = [];
  for (let i = 0, k = 0; i < net.classes; i++) {
    let sum = 0;
    for (let j = 0; j < net.hidden; j++) sum += net.b[k++] * mid[j];
    out.push(sum + net.b[k++]);
  }
  const top = Math.max(...out);
  const e = out.map((v) => Math.exp(v - top));
  const all = e.reduce((x, y) => x + y, 0);
  return e.map((v) => v / all);
}

const unpack = ({ top, data }) => Float32Array.from(new Int8Array(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer), (v) => (v / 127) * top);
export const openNet = (net) => ({ hidden: net.hidden, classes: net.classes.length, a: unpack(net.a), b: unpack(net.b) });

// The separate pieces of ink: { points, l, r, t, b }.
function piecesOf(mask, w, h) {
  const left = Uint8Array.from(mask);
  const out = [];
  for (let start = 0; start < left.length; start++) {
    if (!left[start]) continue;
    const queue = [start];
    left[start] = 0;
    const piece = { points: [], l: w, r: 0, t: h, b: 0 };
    while (queue.length) {
      const i = queue.pop();
      piece.points.push(i);
      const [x, y] = [i % w, Math.floor(i / w)];
      piece.l = Math.min(piece.l, x); piece.r = Math.max(piece.r, x); piece.t = Math.min(piece.t, y); piece.b = Math.max(piece.b, y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const [nx, ny] = [x + dx, y + dy]; if (nx >= 0 && ny >= 0 && nx < w && ny < h && left[ny * w + nx]) { left[ny * w + nx] = 0; queue.push(ny * w + nx); } }
    }
    if (piece.points.length >= 4) out.push(piece);
  }
  return out;
}

const wide = (p) => p.r - p.l + 1;
const high = (p) => p.b - p.t + 1;

// Takes away what is not part of the number: a ring or brackets around it, a line under or over it, a tick after it.
function numberInk(mask, w, h, size) {
  let list = piecesOf(mask, w, h).filter((p) => !(wide(p) > size * 1.5 && high(p) < Math.max(size * 0.35, wide(p) * 0.18)));
  const inside = (p, q) => q !== p && q.l > p.l && q.r < p.r && q.t > p.t && q.b < p.b;
  const ring = list.find((p) => wide(p) > size && high(p) > size && list.some((q) => inside(p, q) && high(q) > size * 0.4));
  if (ring) return list.filter((q) => inside(ring, q));
  const tall = Math.max(0, ...list.map(high));
  // Brackets: thin, the tallest pieces, one on each side.
  const [first, last] = [list.reduce((a, p) => (!a || p.l < a.l ? p : a), null), list.reduce((a, p) => (!a || p.r > a.r ? p : a), null)];
  const between = list.filter((p) => p !== first && p !== last);
  if (first !== last && between.some((p) => high(p) > size * 0.4) && [first, last].every((p) => high(p) > tall * 0.7 && wide(p) < high(p) * 0.45 && high(p) > 1.25 * Math.max(...between.map(high)))) list = between;
  return list.sort((a, b) => a.l - b.l);
}

const UNSURE = { text: '', sure: 0 };

// Reads the handwritten number in a mask of pen strokes. size: height of the print beside it. { text: '0,35', sure: 0 to 1 }.
export function readNumber(net, { mask, w, h }, size) {
  let list = numberInk(mask, w, h, size);
  if (!list.length) return UNSURE;
  // A tick is one long slanted stroke after the number: no ink at its lower right (as in 4 or 6) nor at its upper left (as in 7).
  const inkAt = (p, isThere) => p.points.filter((i) => isThere(((i % w) - p.l) / wide(p), (Math.floor(i / w) - p.t) / high(p))).length / p.points.length;
  const isTick = (p) => wide(p) > size * 0.8 && high(p) > size * 0.9 && inkAt(p, (x, y) => x > 0.6 && y > 0.6) < 0.03 && inkAt(p, (x, y) => x < 0.4 && y < 0.25) < 0.03;
  while (list.length > 1 && isTick(list.at(-1)) && list.at(-1).l > list.at(-2).r - size * 0.2) list = list.slice(0, -1);
  const tall = Math.max(...list.map(high));
  // A comma starts below the middle of the digit before it and is not first or last.
  const commas = list.filter((p, i) => i && i < list.length - 1 && high(p) < tall * 0.75 && wide(p) < tall * 0.42 && p.t > list[i - 1].t + high(list[i - 1]) * 0.45 && p.b > list[i - 1].b - tall * 0.1);
  const parts = list.filter((p) => !commas.includes(p));
  const look = (points) => {
    const ink = new Uint8Array(w * h);
    let [n, t, b] = [0, h, 0];
    for (const i of points) { ink[i] = 1; n += 1; const y = Math.floor(i / w); t = Math.min(t, y); b = Math.max(b, y); }
    if (n < 6 || b - t + 1 < tall * 0.45) return null;
    const chances = chancesOf(net, featuresOf(ink, w, h));
    const digit = chances.indexOf(Math.max(...chances.slice(0, 10)));
    return { digit, chance: chances[digit], b };
  };
  const one = (points, x, price) => { const d = look(points); return d && { score: Math.log(Math.max(1e-4, d.chance)) - 0.25 - price, digits: [{ ...d, x }] }; };
  // One piece of ink as a single digit, or cut into digits that touch. A cut through much ink costs more.
  const cutUp = (p) => {
    let whole = one(p.points, p.l, 0);
    if (wide(p) < tall * 0.7) return whole;
    const columns = new Map();
    p.points.forEach((i) => columns.set(i % w, [...(columns.get(i % w) || []), i]));
    const cuts = [p.l];
    for (let x = p.l + 4; x < p.r - 3; x += 2) cuts.push(x);
    cuts.push(p.r + 1);
    const best = cuts.map(() => null);
    best[0] = { score: 0, digits: [] };
    for (let i = 1; i < cuts.length; i++) for (let j = i - 1; j >= 0; j--) {
      if (cuts[i] - cuts[j] > tall * 1.3) break;
      if (!best[j] || (j === 0 && i === cuts.length - 1)) continue;
      const points = [];
      for (let x = cuts[j]; x < cuts[i]; x++) points.push(...(columns.get(x) || []));
      const d = one(points, cuts[j], i === cuts.length - 1 ? 0 : ((columns.get(cuts[i]) || []).length / size) * 1.2);
      if (d && (!best[i] || best[j].score + d.score > best[i].score)) best[i] = { score: best[j].score + d.score, digits: [...best[j].digits, ...d.digits] };
    }
    if (best.at(-1) && (!whole || best.at(-1).score > whole.score)) whole = best.at(-1);
    return whole;
  };
  // Pieces side by side are digits of their own, or two strokes of one digit.
  const upTo = [{ score: 0, digits: [] }, ...parts.map(() => null)];
  parts.forEach((p, i) => {
    const next = parts[i + 1];
    const add = (to, d) => { if (d && upTo[i] && (!upTo[to] || upTo[i].score + d.score > upTo[to].score)) upTo[to] = { score: upTo[i].score + d.score, digits: [...upTo[i].digits, ...d.digits] }; };
    add(i + 1, cutUp(p));
    if (next && next.l < p.r + size * 0.25 && Math.max(p.r, next.r) - p.l < tall * 1.3) add(i + 2, one([...p.points, ...next.points], p.l, 0));
  });
  const found = upTo.at(-1);
  if (!parts.length || !found) return UNSURE;
  const marks = [...found.digits.map((d) => ({ x: d.x, s: String(d.digit) })), ...commas.slice(0, 1).map((p) => ({ x: p.l, s: ',' }))].sort((a, b) => a.x - b.x);
  const text = marks.map((m) => m.s).join('');
  // A 0 with the comma joined to it looks like a 9 that hangs below the others.
  const hangs = found.digits.some((d, i) => d.digit === 9 && i < found.digits.length - 1 && d.b > found.digits[i + 1].b + tall * 0.15);
  const isNumber = !hangs && /^\d+(,\d+)?$/.test(text) && commas.length < 2;
  return { text, sure: isNumber ? Math.min(...found.digits.map((d) => d.chance)) : 0, digits: found.digits };
}
