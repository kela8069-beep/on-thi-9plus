// Finds the ruled tables on a drawn page and puts the words of the page into their cells.
import { joinCell } from './table-rows.js';

const REACH = 5;             // a ruled line is thinner than this, in pixels
const CONTRAST = 35;
const MIN_ACROSS = 24;       // longer than any stroke of a letter
const MIN_DOWN = 19;
const NEAR = 5;

// Straight lines in one direction: { at, from, to }. A line is darker than the paper on both sides of it, also in a colored row.
function rules(light, width, height, isAcross) {
  const [count, length, step, side, min] = isAcross ? [height, width, 1, width, MIN_ACROSS] : [width, height, width, 1, MIN_DOWN];
  const runs = [];
  for (let a = REACH; a < count - REACH; a++) {
    let start = -1;
    let miss = 0;
    for (let b = 0; b <= length; b++) {
      const i = a * side + b * step;
      const isLine = b < length && light[i] + CONTRAST < light[i - REACH * side] && light[i] + CONTRAST < light[i + REACH * side];
      if (isLine) { if (start < 0) start = b; miss = 0; continue; }
      if (start < 0) continue;
      if ((miss += 1) < 4 && b < length) continue;
      if (b - miss - start >= min) runs.push({ at: a, from: start, to: b - miss });
      start = -1;
      miss = 0;
    }
  }
  // Neighboring rows of pixels are one line, and so are its pieces between the cells.
  const lines = [];
  for (const r of runs) {
    const same = lines.find((l) => r.at - l.last <= 2 && r.from <= l.to + NEAR && r.to >= l.from - NEAR);
    if (same) { same.from = Math.min(same.from, r.from); same.to = Math.max(same.to, r.to); same.last = r.at; } else lines.push({ at: r.at, last: r.at, from: r.from, to: r.to });
  }
  return lines.map((l) => ({ at: (l.at + l.last) / 2, from: l.from, to: l.to }));
}

const steps = (values) => [...values].sort((a, b) => a - b).reduce((out, v) => { if (!out.length || v - out.at(-1) > NEAR) out.push(v); return out; }, []);

// Returns tables as lists of rows: { top, bottom, cells: [{ x0, x1, y0, y1 }] }. A cell over several rows is in each of them.
export function gridsOf(canvas) {
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height);
  const light = new Uint8Array(width * height);
  for (let i = 0; i < light.length; i++) light[i] = (data[i * 4] * 30 + data[i * 4 + 1] * 59 + data[i * 4 + 2] * 11) / 100;
  const across = rules(light, width, height, true);
  const down = rules(light, width, height, false);
  const meets = (h, v) => v.at > h.from - NEAR && v.at < h.to + NEAR && h.at > v.from - NEAR && h.at < v.to + NEAR;
  // Lines that touch belong to one table.
  const groups = [];
  const left = new Set([...across, ...down]);
  while (left.size) {
    const group = [left.values().next().value];
    left.delete(group[0]);
    for (const l of group) for (const o of across.includes(l) ? down : across) if (left.has(o) && meets(...(across.includes(l) ? [l, o] : [o, l]))) { left.delete(o); group.push(o); }
    groups.push(group);
  }
  return groups.map((group) => {
    const [hs, vs] = [group.filter((l) => across.includes(l)), group.filter((l) => down.includes(l))];
    const [ys, xs] = [steps(hs.map((l) => l.at)), steps(vs.map((l) => l.at))];
    if (ys.length < 2 || xs.length < 3) return null;
    const isWall = (x, y0, y1) => vs.some((v) => Math.abs(v.at - x) <= NEAR && v.from < (y0 + y1) / 2 && v.to > (y0 + y1) / 2);
    const isFloor = (y, x0, x1) => hs.some((h) => Math.abs(h.at - y) <= NEAR && h.from < (x0 + x1) / 2 && h.to > (x0 + x1) / 2);
    const seen = new Map();
    for (let r = 0; r < ys.length - 1; r++) for (let c = 0; c < xs.length - 1; c++) {
      if (seen.has(`${r} ${c}`)) continue;
      // Boxes without a line between them are one cell.
      const cell = { x0: xs[c], x1: xs[c + 1], y0: ys[r], y1: ys[r + 1] };
      const boxes = [[r, c]];
      seen.set(`${r} ${c}`, cell);
      for (const [i, j] of boxes) {
        const next = [[i, j + 1, !isWall(xs[j + 1], ys[i], ys[i + 1])], [i + 1, j, !isFloor(ys[i + 1], xs[j], xs[j + 1])], [i, j - 1, !isWall(xs[j], ys[i], ys[i + 1])]];
        for (const [a, b, isOpen] of next) if (isOpen && a < ys.length - 1 && b >= 0 && b < xs.length - 1 && !seen.has(`${a} ${b}`)) { seen.set(`${a} ${b}`, cell); boxes.push([a, b]); }
      }
      Object.assign(cell, { x0: xs[Math.min(...boxes.map(([, j]) => j))], x1: xs[Math.max(...boxes.map(([, j]) => j)) + 1], y0: ys[Math.min(...boxes.map(([i]) => i))], y1: ys[Math.max(...boxes.map(([i]) => i)) + 1] });
    }
    return ys.slice(0, -1).map((top, r) => ({ top, bottom: ys[r + 1], cells: [...new Set(xs.slice(0, -1).map((_, c) => seen.get(`${r} ${c}`)))].sort((a, b) => a.x0 - b.x0) }));
  }).filter(Boolean);
}

// The words of the page in the cells of its tables, in the form table-rows.js uses. Cells with print but without words are marked as pictures.
export function gridRows(canvas, lines) {
  const words = lines.flatMap((l) => l.items.flatMap(({ x, w, h, str }) => [...str.matchAll(/\S+/g)].map((m) => ({ str: m[0], x: x + (m.index / str.length) * w, w: (m[0].length / str.length) * w, h: h || l.height, y: l.y }))));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const filled = new Map();
  const fill = (cell) => {
    if (filled.has(cell)) return filled.get(cell);
    const all = words.filter((p) => p.x + p.w / 2 > cell.x0 && p.x + p.w / 2 < cell.x1 && p.y - p.h * 0.3 > cell.y0 && p.y - p.h * 0.3 < cell.y1);
    // Small digits are powers. "10" with a small 2 is not a number the app can take down.
    const tall = Math.max(...all.map((p) => p.h));
    const own = all.filter((p) => p.h > tall * 0.8 || !/^[-−–]?\d+$/.test(p.str));
    const rows = [];
    for (const p of own.sort((a, b) => a.y - b.y || a.x - b.x)) { const row = rows.at(-1); if (row && Math.abs(row[0].y - p.y) < 5) row.push(p); else rows.push([p]); }
    const str = joinCell(rows.map((row) => row.sort((a, b) => a.x - b.x).map((p, i) => (i && p.x - row[i - 1].x - row[i - 1].w > 0.13 * p.h ? ' ' : '') + p.str).join('')));
    const out = { x: cell.x0, w: cell.x1 - cell.x0, top: cell.y0, bottom: cell.y1, str };
    if (own.length < all.length && /^[-−–\d.,\s·×x]+$/.test(str)) Object.assign(out, { str: '', isPicture: true });
    else if (!str) out.isPicture = hasPrint(ctx, { x: cell.x0 + 4, y: cell.y0 + 4, w: cell.x1 - cell.x0 - 8, h: cell.y1 - cell.y0 - 8 });
    filled.set(cell, out);
    return out;
  };
  return gridsOf(canvas).flatMap((table) => table.map((row) => ({ ...row, cells: row.cells.map(fill) })));
}

// Whether something is printed in this box.
export function hasPrint(ctx, { x, y, w, h }) {
  if (w < 4 || h < 4) return false;
  const { data } = ctx.getImageData(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  const lights = [];
  for (let i = 0; i < data.length; i += 4) lights.push((data[i] * 30 + data[i + 1] * 59 + data[i + 2] * 11) / 100);
  const paper = [...lights].sort((a, b) => a - b)[Math.floor(lights.length * 0.8)];
  return lights.filter((v) => v < paper - 80).length >= 8;
}
