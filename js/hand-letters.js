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

