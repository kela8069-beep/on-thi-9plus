// The ink of a number that somebody wrote by hand: its separate pieces, what a ring holds, what stands behind "=", and the row the digits stand in.

export const wide = (p) => p.r - p.l + 1;
export const high = (p) => p.b - p.t + 1;
export const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
// Of two in the middle the smaller one: a comma stands lower than the digits beside it, so this keeps to the digits.
export const lowMedian = (list) => [...list].sort((a, b) => a - b)[(list.length - 1) >> 1];
const middleOf = (p) => (p.t + p.b) / 2;
const contains = (p, q) => q.l >= p.l && q.r <= p.r && q.t >= p.t && q.b <= p.b;
const overlap = (from, to, start, end) => Math.min(to, end) - Math.max(from, start) + 1;

export function boxOf(points) {
  const box = { l: Infinity, r: 0, t: Infinity, b: 0 };
  for (const [x, y] of points) { box.l = Math.min(box.l, x); box.r = Math.max(box.r, x); box.t = Math.min(box.t, y); box.b = Math.max(box.b, y); }
  return box;
}

// The separate pieces of ink: { points, l, r, t, b }. left, top: where the mask begins in the picture.
function piecesOf(mask, w, h, left = 0, top = 0) {
  const rest = Uint8Array.from(mask);
  const out = [];
  for (let start = 0; start < rest.length; start++) {
    if (!rest[start]) continue;
    const queue = [start];
    const points = [];
    rest[start] = 0;
    while (queue.length) {
      const i = queue.pop();
      const [x, y] = [i % w, Math.floor(i / w)];
      points.push([x + left, y + top]);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const [nx, ny] = [x + dx, y + dy]; const at = ny * w + nx; if (nx >= 0 && ny >= 0 && nx < w && ny < h && rest[at]) { rest[at] = 0; queue.push(at); } }
    }
    out.push({ points, ...boxOf(points) });
  }
  return out;
}

// What a piece closes in. holes: { l, r, t, b, size }. within(depth): a mask of W × H around the piece, 1 for what lies deeper than that under its outer edge.
export function closedBy(p) {
  const [W, H] = [wide(p) + 2, high(p) + 2];
  const kind = new Uint8Array(W * H);        // 0: not seen yet, 1: ink, 2: outside, 3: closed in
  const around = (i) => [i - 1, i + 1, i - W, i + W];
  for (const [x, y] of p.points) kind[(y - p.t + 1) * W + x - p.l + 1] = 1;
  const fill = (start, value) => {
    const cells = [start];
    kind[start] = value;
    for (let k = 0; k < cells.length; k++) for (const at of around(cells[k])) if (at >= 0 && at < kind.length && !kind[at]) { kind[at] = value; cells.push(at); }
    return cells;
  };
  fill(0, 2);
  const holes = [];
  for (let i = 0; i < kind.length; i++) if (!kind[i]) { const cells = fill(i, 3); holes.push({ ...boxOf(cells.map((c) => [(c % W) + p.l - 1, Math.floor(c / W) + p.t - 1])), size: cells.length }); }
  const within = (depth) => {
    const inner = Uint8Array.from(kind, (k) => (k === 2 ? 0 : 1));
    let edge = [...kind.keys()].filter((i) => kind[i] === 2);
    for (let d = 0; d < depth; d++) edge = edge.flatMap((i) => around(i).filter((at) => { if (!inner[at]) return false; inner[at] = 0; return true; }));
    return inner;
  };
  return { W, H, holes, within };
}

// The columns with ink in each row of a piece, as runs [from, to].
function runsOf(p) {
  const rows = Array.from({ length: high(p) }, () => []);
  for (const [x, y] of p.points) rows[y - p.t].push(x);
  return rows.map((list) => list.sort((a, b) => a - b).reduce((runs, x) => { if (runs.length && x <= runs.at(-1)[1] + 1) runs.at(-1)[1] = x; else runs.push([x, x]); return runs; }, []));
}

// The pieces inside a closed ring, or null when p is none. A digit often runs into the ring around it, so the rim is taken off and the ink that is left inside counts.
function insideOf(p, all, size) {
  // With a whole digit in it, a small ring is a ring too and no 0.
  const least = all.some((q) => q !== p && contains(p, q) && high(q) > high(p) * 0.35) ? size * 0.8 : size * 1.4;
  if (high(p) < least || high(p) > size * 5 || wide(p) < least * 0.9) return null;
  const { W, H, holes, within } = closedBy(p);
  const full = p.points.length + holes.reduce((sum, o) => sum + o.size, 0);
  if (full < wide(p) * high(p) * 0.62 || p.points.length > full * 0.55) return null;
  const sides = runsOf(p).slice(Math.round(high(p) * 0.3), Math.round(high(p) * 0.7)).flatMap((runs) => [runs[0], runs.at(-1)]).filter(Boolean);
  const inner = within(Math.ceil(median(sides.map(([from, to]) => to - from + 1)) * 1.4) + 1);
  const mask = new Uint8Array(W * H);
  for (const q of all) for (const [x, y] of q.points) { const [dx, dy] = [x - p.l + 1, y - p.t + 1]; if (dx >= 0 && dy >= 0 && dx < W && dy < H && inner[dy * W + dx]) mask[dy * W + dx] = 1; }
  const list = piecesOf(mask, W, H, p.l - 1, p.t - 1).sort((a, b) => a.l - b.l);
  const digits = list.filter((q) => high(q) > Math.max(Math.min(size * 0.4, high(p) * 0.4), high(p) * 0.3));
  if (!digits.length) return null;
  const [l, r, t, b] = [Math.min(...digits.map((q) => q.l)), Math.max(...digits.map((q) => q.r)), Math.min(...digits.map((q) => q.t)), Math.max(...digits.map((q) => q.b))];
  if (Math.abs(l + r - p.l - p.r) > wide(p) * 0.4 || Math.abs(t + b - p.t - p.b) > high(p) * 0.4) return null;
  // Beside or above the digits, a bit that hangs on the rim is an end of the ring itself.
  const isRim = new Set(p.points.map(([x, y]) => (y - p.t + 1) * W + x - p.l + 1).filter((at) => !inner[at]));
  const isEnd = (q) => (q.l > r || q.r < l || q.b < (t + b) / 2) && q.points.some(([x, y]) => { const at = (y - p.t + 1) * W + x - p.l + 1; return [at - 1, at + 1, at - W, at + W].some((i) => isRim.has(i)); });
  return list.filter((q) => digits.includes(q) || !isEnd(q));
}

// The same for a ring that does not close: pieces that stand free in it. When something ran into such a ring, nothing in it is sure.
function insideOpen(list, size) {
  const isAround = (p, q) => q !== p && contains(p, q) && high(q) > size * 0.4 && !p.points.some(([x, y]) => x >= q.l && x <= q.r && y >= q.t && y <= q.b);
  const ring = list.filter((p) => wide(p) > size && high(p) > size && list.some((q) => isAround(p, q))).sort((a, b) => wide(b) * high(b) - wide(a) * high(a))[0];
  if (!ring) return null;
  const inside = list.filter((q) => q !== ring && contains(ring, q) && !(wide(q) > wide(ring) * 0.8 && high(q) > high(ring) * 0.8));
  const big = inside.filter((q) => high(q) > size * 0.4);
  const rows = runsOf(ring).slice(Math.min(...big.map((q) => q.t)) - ring.t, Math.max(...big.map((q) => q.b)) - ring.t + 1);
  return rows.filter((runs) => runs.length > 2).length > rows.length * 0.3 ? [] : inside;
}

// "=" and "≈": two short level strokes, one above the other. Gives the right end of the last one in the row, or null.
function lastEqual(row, size) {
  const flat = row.filter((p) => wide(p) > size * 0.25 && wide(p) < size * 1.6 && high(p) < wide(p) * 0.62);
  const ends = flat.flatMap((p) => flat.filter((q) => middleOf(q) - middleOf(p) > size * 0.12 && middleOf(q) - middleOf(p) < size * 0.75 && overlap(p.l, p.r, q.l, q.r) > Math.min(wide(p), wide(q)) * 0.55).map((q) => Math.max(p.r, q.r)));
  return ends.length ? Math.max(...ends) : null;
}

// A tick is one long slanted stroke: no ink at its lower right (as in 6) nor at its upper left (as in 7), and one stroke alone in its upper half (4 has two).
function isTick(p, size) {
  if (wide(p) < size * 0.8 || high(p) < size * 0.9) return false;
  const share = (isThere) => p.points.filter(([x, y]) => isThere((x - p.l) / wide(p), (y - p.t) / high(p))).length / p.points.length;
  const upper = runsOf(p).slice(0, high(p) >> 1);
  return share((x, y) => x > 0.6 && y > 0.6) < 0.03 && share((x, y) => x < 0.4 && y < 0.25) < 0.03 && upper.filter((runs) => runs.length > 1).length < upper.length * 0.35;
}

// The pieces that stand side by side. line: the height where the row should be, or null; other notes can stand above and below it. reach: the widest gap between two of them. hasTicks: whether a tick can stand behind them.
function rowOf(all, size, line, reach = 2.4, hasTicks = true) {
  const isTall = (p) => high(p) > size * 0.45;
  const ticks = new Set(hasTicks ? all.filter((p) => isTick(p, size)) : []);
  const starts = all.filter((p) => isTall(p) && high(p) < size * 3.2 && !ticks.has(p) && (line === null || Math.abs(middleOf(p) - line) < size * 1.1));
  const isNext = (row, p) => {
    const most = Math.max(...row.map(high));
    const own = row.filter((q) => high(q) > most * 0.75);
    const [t, b] = [lowMedian(own.map((q) => q.t)), lowMedian(own.map((q) => q.b))];
    const tall = b - t + 1;
    if (high(p) > tall * 0.5 && Math.min(p.b, b) - Math.max(p.t, t) > Math.min(high(p), tall) * 0.45) return true;
    const isComma = p.t > t + tall * 0.35 && p.t < b + tall * 0.1 && high(p) < tall * 1.1 && wide(p) < tall * 0.55;
    return isComma || (high(p) <= tall * 0.75 && p.t > t - tall * 0.3 && p.b < b + tall * 0.4);
  };
  const rows = starts.map((first) => {
    const row = [first];
    const at = all.indexOf(first);
    for (const p of all.slice(at + 1)) {
      const end = Math.max(...row.map((q) => q.r));
      if (p.l - end > size * reach || (ticks.has(p) && p.l > end - size * 0.3)) break;
      if (isNext(row, p)) row.push(p);
    }
    for (const p of all.slice(0, at).reverse()) {
      if (Math.min(...row.map((q) => q.l)) - p.r > size * reach) break;
      if (isNext(row, p)) row.unshift(p);
    }
    return row.sort((a, b) => a.l - b.l);
  });
  const offOf = (row) => (line === null ? -row.reduce((sum, p) => sum + high(p), 0) : Math.abs(median(row.filter(isTall).map(middleOf)) - line) + row[0].l * 0.15);
  return rows.sort((a, b) => offOf(a) - offOf(b))[0] || [];
}

// No specks, no long lines.
const strokesOf = (mask, w, h, size) => piecesOf(mask, w, h)
  .filter((p) => p.points.length >= size * 0.1 && Math.max(wide(p), high(p)) > size * 0.12 && !(wide(p) > size * 1.5 && high(p) < Math.max(size * 0.35, wide(p) * 0.18)))
  .sort((a, b) => a.l - b.l);

// The pieces that can belong to a number, from left to right. With a ring, only what it holds. line: see rowOf.
export function numberInk({ mask, w, h }, size, line) {
  const list = strokesOf(mask, w, h, size);
  const ring = [...list].sort((a, b) => wide(b) * high(b) - wide(a) * high(a)).map((p) => insideOf(p, list, size)).find(Boolean);
  const inside = ring || insideOpen(list, size);
  if (inside) return rowOf(inside, size, ring ? null : line, 2.4, false);
  // Beside a line of print, strokes at the edge of the picture come from something else.
  return rowOf(line === null ? list : list.filter((p) => !((p.l === 0 || p.t === 0 || p.b === h - 1) && high(p) > size * 0.5)), size, line);
}

// The result at the end of a line of working such as "a + b = 14": what the last ring holds, or what stands behind the last "=".
// Gives { mask, w, h, end } with that ink alone, end: how far the row goes, or null when the row has neither.
export function resultInk({ mask, w, h }, size, line) {
  const all = strokesOf(mask, w, h, size);
  const row = rowOf(all, size, line, 3.2);
  if (!row.length || row[0].l > size * 5) return null;
  const end = Math.max(...row.map((p) => p.r));
  const ring = [...row].sort((a, b) => b.r - a.r).map((p) => insideOf(p, all, size)).find(Boolean);
  const equal = ring ? null : lastEqual(row, size);
  if (!ring && (equal === null || end > w - size)) return null;
  const own = new Uint8Array(w * h);
  (ring || row.filter((p) => p.l > equal)).forEach((p) => p.points.forEach(([x, y]) => { own[y * w + x] = 1; }));
  return own.some(Boolean) ? { mask: own, w, h, end } : null;
}

// A comma that ran into a digit hangs below the row. Gives the ways to take it off, { comma, before, after }: its own points and those of the digits on both sides.
export function hangingOf(p, top, bottom) {
  const tall = bottom - top + 1;
  if (p.b < bottom + tall * 0.18) return [];
  const rows = runsOf(p);
  const taken = [];          // [y, from, to], from its lower end upwards
  let [from, to] = rows.at(-1)[0];
  for (let y = p.b; y >= Math.max(p.t, top + tall * 0.3); y--) {
    const touching = rows[y - p.t].filter((run) => run[1] >= from - 1 && run[0] <= to + 1);
    if (!touching.length) break;
    const [l, r] = [touching[0][0], touching.at(-1)[1]];
    const isBelow = y > bottom + tall * 0.1;
    const usual = taken.length ? median(taken.map((x) => x[2] - x[1] + 1)) : 0;
    if (r - l + 1 > (isBelow ? tall * 0.35 : Math.max(usual * 1.6, usual + 2))) { if (isBelow) return []; break; }
    [from, to] = [l, r];
    taken.push([y, l, r]);
  }
  const partedAt = (lowest) => {
    const isTaken = new Map(taken.filter(([y]) => y > lowest).map(([y, l, r]) => [y, [l, r]]));
    const isComma = ([x, y]) => { const run = isTaken.get(y); return !!run && x >= run[0] && x <= run[1]; };
    return [p.points.filter(isComma), p.points.filter((at) => !isComma(at))];
  };
  const [comma, rest] = partedAt(-1);
  const middle = (from + to) / 2;
  let [before, after] = [rest.filter(([x]) => x < middle), rest.filter(([x]) => x >= middle)];
  if (before.length > rest.length * 0.8) [before, after] = [rest, []];
  else if (after.length > rest.length * 0.8) [before, after] = [[], rest];
  const ways = [{ comma, before, after }];
  // A digit that itself ends in a long stroke, 1, 7 or 9, goes down to the foot of the row.
  if (p.b > bottom + tall * 0.42 && wide(p) < tall) { const [tail, digit] = partedAt(bottom + tall * 0.04); if (tail.length && digit.length) ways.push({ comma: tail, before: digit, after: [] }); }
  return ways;
}
