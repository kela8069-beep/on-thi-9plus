// Reads a number that somebody wrote by hand. It finds the strokes that stand in one row, takes each for a digit, a comma or a minus in every way that fits, and weighs the readings against each other.
import { chancesOf, featuresOf } from './hand-letters.js';

const [JUNK, PERCENT] = [10, 11];      // classes of the networks after the ten digits
const WIDEST = [1, 0.85, 1.15, 0.95, 1.1, 0.95, 0.85, 1, 0.8, 0.8];     // how wide each digit gets for its height
const LONGEST = 4;         // signs in a short answer, with minus and comma

const wide = (p) => p.r - p.l + 1;
const high = (p) => p.b - p.t + 1;
const middleOf = (p) => (p.t + p.b) / 2;
const over = (n, limit) => Math.max(0, n - limit);
const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
const contains = (p, q) => q.l >= p.l && q.r <= p.r && q.t >= p.t && q.b <= p.b;

function boxOf(points) {
  const box = { l: Infinity, r: 0, t: Infinity, b: 0 };
  for (const [x, y] of points) { box.l = Math.min(box.l, x); box.r = Math.max(box.r, x); box.t = Math.min(box.t, y); box.b = Math.max(box.b, y); }
  return box;
}

// The separate pieces of ink: { points, l, r, t, b }.
function piecesOf(mask, w, h) {
  const left = Uint8Array.from(mask);
  const out = [];
  for (let start = 0; start < left.length; start++) {
    if (!left[start]) continue;
    const queue = [start];
    const points = [];
    left[start] = 0;
    while (queue.length) {
      const i = queue.pop();
      const [x, y] = [i % w, Math.floor(i / w)];
      points.push([x, y]);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const [nx, ny] = [x + dx, y + dy]; const at = ny * w + nx; if (nx >= 0 && ny >= 0 && nx < w && ny < h && left[at]) { left[at] = 0; queue.push(at); } }
    }
    out.push({ points, ...boxOf(points) });
  }
  return out;
}

// What can belong to a number, from left to right: no specks, no long lines, no ring around it. isCut: strokes at the edge come from something else.
function numberInk(mask, w, h, size, isCut) {
  const list = piecesOf(mask, w, h).filter((p) => p.points.length >= size * 0.1 && Math.max(wide(p), high(p)) > size * 0.12 && !(wide(p) > size * 1.5 && high(p) < Math.max(size * 0.35, wide(p) * 0.18)))
    .sort((a, b) => a.l - b.l);
  const isAround = (p, q) => q !== p && contains(p, q) && high(q) > size * 0.4 && !p.points.some(([x, y]) => x >= q.l && x <= q.r && y >= q.t && y <= q.b);
  const ring = list.filter((p) => wide(p) > size && high(p) > size && list.some((q) => isAround(p, q))).sort((a, b) => wide(b) * high(b) - wide(a) * high(a))[0];
  if (ring) return list.filter((q) => q !== ring && contains(ring, q) && !(wide(q) > wide(ring) * 0.8 && high(q) > high(ring) * 0.8));
  return isCut ? list.filter((p) => !((p.l === 0 || p.t === 0 || p.b === h - 1) && high(p) > size * 0.5)) : list;
}

// A tick is one long slanted stroke: no ink at its lower right (as in 4 or 6) nor at its upper left (as in 7).
function isTick(p, size) {
  const share = (isThere) => p.points.filter(([x, y]) => isThere((x - p.l) / wide(p), (y - p.t) / high(p))).length / p.points.length;
  return wide(p) > size * 0.8 && high(p) > size * 0.9 && share((x, y) => x > 0.6 && y > 0.6) < 0.03 && share((x, y) => x < 0.4 && y < 0.25) < 0.03;
}

// The pieces that stand side by side. line: the height where the row should be, or null; other notes can stand above and below it.
function rowOf(all, size, line) {
  const isTall = (p) => high(p) > size * 0.45;
  const starts = all.filter((p) => isTall(p) && high(p) < size * 3.2 && !isTick(p, size) && (line === null || Math.abs(middleOf(p) - line) < size * 1.1));
  const isNext = (row, p) => {
    const most = Math.max(...row.map(high));
    const own = row.filter((q) => high(q) > most * 0.75);
    const [t, b] = [median(own.map((q) => q.t)), median(own.map((q) => q.b))];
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
      if (p.l - end > size * 2.4 || (isTick(p, size) && p.l > end - size * 0.3)) break;
      if (isNext(row, p)) row.push(p);
    }
    for (const p of all.slice(0, at).reverse()) {
      if (Math.min(...row.map((q) => q.l)) - p.r > size * 2.4) break;
      if (isNext(row, p)) row.unshift(p);
    }
    return row.sort((a, b) => a.l - b.l);
  });
  const offOf = (row) => (line === null ? -row.reduce((sum, p) => sum + high(p), 0) : Math.abs(median(row.filter(isTall).map(middleOf)) - line) + row[0].l * 0.15);
  return rows.sort((a, b) => offOf(a) - offOf(b))[0] || [];
}

// nets: the networks, which vote together. size: height of the print beside the number. decimals: how many the question asks for, or null.
// Gives { text, isSure, all }. text: '-0,35'; all: the other readings, best first.
export function readNumber(nets, { mask, w, h }, size, { line = null, decimals = null } = {}) {
  const list = rowOf(numberInk(mask, w, h, size, line !== null), size, line);
  if (!list.length) return { text: '', isSure: false, all: [] };
  const most = Math.max(...list.map(high));
  const big = list.filter((p) => high(p) > most * 0.7);
  const [top, bottom] = [median(big.map((p) => p.t)), median(big.map((p) => p.b))];
  const tall = Math.max(size * 0.5, bottom - top + 1);

  const chancesIn = (points) => {
    const { l, r, t, b } = boxOf(points);
    const [bw, bh] = [r - l + 1, b - t + 1];
    const ink = new Uint8Array(bw * bh);
    for (const [x, y] of points) ink[(y - t) * bw + x - l] = 1;
    const features = featuresOf(ink, bw, bh);
    const votes = nets.map((net) => chancesOf(net, features));
    return { bw, bh, t, b, chances: votes[0].map((_, i) => votes.reduce((sum, v) => sum + v[i], 0) / votes.length) };
  };
  // The digits this ink can be: { text, low: its chance, score }. The score goes down when it does not stand like the others or is too wide.
  const digitsIn = (points, price) => {
    if (points.length < 6) return [];
    const { bw, bh, t, b, chances } = chancesIn(points);
    if (bh < tall * 0.4) return [];
    // A slim upright stroke is a 1, also when it could be a bracket or a bar elsewhere.
    if (bw < bh * 0.4) chances[1] += chances[JUNK] * 0.7;
    const misfit = over(Math.abs(Math.log(bh / tall)), 0.4) * 3 + over(Math.abs((t + b - top - bottom) / 2) / tall, 0.3) * 4 + over((t - top) / tall, 0.28) * 8;
    return chances.slice(0, 10).flatMap((low, n) => (low > 0.02 ? [{ text: `${n}`, low, score: Math.log(low) - misfit - over(bw / bh / WIDEST[n], 1) * 8 - price }] : []));
  };
  const joined = (a, b) => ({ text: a.text + b.text, low: Math.min(a.low, b.low), score: a.score + b.score });
  const best = (readings, count) => {
    const kept = new Map();
    for (const x of readings) if (!kept.has(x.text) || kept.get(x.text).score < x.score) kept.set(x.text, x);
    return [...kept.values()].sort((a, b) => b.score - a.score).slice(0, count);
  };
  const START = [{ text: '', low: 1, score: 0 }];

  // One piece cut into digits that touch. A cut costs more the more strokes it goes through.
  const cutUp = (p) => {
    if (wide(p) < tall * 0.75) return [];
    const columns = Array.from({ length: wide(p) }, () => []);
    p.points.forEach((at) => columns[at[0] - p.l].push(at));
    const step = Math.max(2, Math.round(size * 0.07));
    const cuts = [0];
    for (let x = step * 2; x < wide(p) - step; x += step) cuts.push(x);
    cuts.push(wide(p));
    const priceOf = (x) => { const rows = columns[x].map(([, y]) => y).sort((a, b) => a - b); return 0.25 + over(rows.filter((y, i) => !i || y > rows[i - 1] + 1).length, 1) * 0.9 + (rows.length / tall) * 1.2; };
    const upTo = [START];
    for (let i = 1; i < cuts.length; i++) {
      const isLast = i === cuts.length - 1;
      const found = [];
      for (let j = i - 1; j >= 0 && cuts[i] - cuts[j] <= tall * 1.2; j--) {
        if (!upTo[j].length || (j === 0 && isLast) || cuts[i] - cuts[j] < tall * 0.1) continue;
        const digits = digitsIn(columns.slice(cuts[j], cuts[i]).flat(), isLast ? 0 : priceOf(cuts[i]));
        found.push(...upTo[j].flatMap((a) => digits.filter((d) => d.low > 0.05).map((d) => joined(a, d))));
      }
      upTo.push(best(found, 6));
    }
    return upTo.at(-1);
  };
  // A comma begins below the middle of the digits and goes down to their end or further.
  const commaChance = (p) => Math.exp(-over(high(p) / tall, 0.85) * 8 - over(0.42, (p.t - top) / tall) * 10 - over((bottom - p.b) / tall, 0.15) * 10 - over(wide(p) / tall, 0.5) * 8);
  const isMinus = (p) => { const at = (middleOf(p) - top) / tall; return wide(p) > tall * 0.22 && wide(p) < tall * 1.7 && high(p) < Math.max(tall * 0.24, wide(p) * 0.42) && at > 0.15 && at < 0.85; };
  const isOne = (p, q) => Math.max(p.r, q.r) - Math.min(p.l, q.l) + 1 < tall * 1.15 && Math.min(p.r, q.r) - Math.max(p.l, q.l) > Math.min(wide(p), wide(q)) * 0.3;

  const upTo = [START, ...list.map(() => [])];
  list.forEach((p, i) => {
    upTo[i] = best(upTo[i], 12);
    if (!upTo[i].length) return;
    const [q, s] = [list[i + 1], list[i + 2]];
    const add = (count, readings, isAllowed = () => true) => upTo[i + count].push(...upTo[i].filter(isAllowed).flatMap((a) => readings.map((r) => joined(a, r))));
    const whole = digitsIn(p.points, 0);
    add(1, whole);
    if (wide(p) >= high(p) * 0.75 || !whole.some((d) => d.score > -0.35)) add(1, cutUp(p));
    // Two or three strokes of one digit. A comma under the end of a whole digit is not a part of it.
    if (q && isOne(p, q)) add(2, digitsIn([...p.points, ...q.points], 0.3 + (high(p) > tall * 0.75 ? commaChance(q) * 1.5 : 0)));
    if (s && isOne(p, q) && (isOne(q, s) || isOne(p, s))) add(3, digitsIn([...p.points, ...q.points, ...s.points], 0.6));
    if (i && q && commaChance(p) > 0.02) add(1, [{ text: ',', low: 1, score: Math.log(commaChance(p)) }], (a) => /\d$/.test(a.text) && !a.text.includes(','));
    if (!i && q && isMinus(p)) add(1, [{ text: '-', low: 1, score: -0.05 }]);
    if (Math.max(wide(p), high(p)) < tall * 0.25) add(1, [{ text: '', low: 1, score: -1.2 }]);
    if (i && list.length - i < 5) { const chance = chancesIn(list.slice(i).flatMap((x) => x.points)).chances[PERCENT] || 0; if (chance > 0.3) add(list.length - i, [{ text: '', low: 1, score: Math.log(chance) - 0.1 }], (a) => /\d$/.test(a.text)); }
  });
  // Nobody writes "075": the comma behind the 0 ran into a digit.
  const isNumber = ({ text }) => /^-?\d+(,\d+)?$/.test(text) && text.length <= LONGEST && (decimals === null || (text.split(',')[1] || '').length <= decimals);
  const all = best(upTo.at(-1).map((x) => ({ ...x, text: x.text.replace(/^(-?0)(?=\d)/, '$1,') })).filter(isNumber), 4);
  if (!all.length) return { text: '', isSure: false, all };
  const [first, second] = all;
  const isClear = first.low >= 0.5 && first.score > -2.2 && (!second || first.score - second.score >= 0.65);
  // Asked for decimals, a number without a comma may have lost it.
  return { text: first.text, isSure: isClear && !(decimals && !first.text.includes(',')), all };
}
