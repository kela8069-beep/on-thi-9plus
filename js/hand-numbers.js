// Reads a number that somebody wrote by hand. It takes the pieces of ink in a row for digits, commas or a minus in every way that fits, and weighs the readings against each other.
import { boxOf, closedBy, hangingOf, high, lowMedian, numberInk, wide } from './hand-ink.js';
import { chancesOf, featuresOf } from './hand-letters.js';

const [JUNK, PERCENT] = [10, 11];      // classes of the networks after the ten digits
const WIDEST = [1, 0.85, 1.15, 0.95, 1.1, 0.95, 0.85, 1, 0.8, 0.8];     // how wide each digit gets for its height
const LONGEST = 4;         // signs in a short answer, with minus and comma
const LOOP = 0.8;          // the price of a cut through a loop

const middleOf = (p) => (p.t + p.b) / 2;
const over = (n, limit) => Math.max(0, n - limit);
const pieceOf = (points) => ({ points, ...boxOf(points) });
const partOf = (text) => text.split(',')[1] || '';

// The width without a foot: 1 and 2 are often written with a long level stroke at their lower end.
function bodyOf(points, { l, r, b }, bh) {
  const tops = new Array(r - l + 1).fill(Infinity);
  for (const [x, y] of points) tops[x - l] = Math.min(tops[x - l], y);
  const isFoot = (y) => y > b - bh * 0.3;
  const from = tops.findIndex((y) => !isFoot(y));
  return tops.findLastIndex((y) => !isFoot(y)) - from + 1;
}

// Whether a slim piece is one straight stroke. Half of a 0 is bent.
function isStraight(points, { t }, bw, bh) {
  const [sum, count] = [new Array(bh).fill(0), new Array(bh).fill(0)];
  for (const [x, y] of points) { sum[y - t] += x; count[y - t] += 1; }
  const middle = sum.map((s, i) => (count[i] ? s / count[i] : null));
  const [first, last] = [0.12, 0.88].map((at) => Math.round((bh - 1) * at));
  if (middle[first] === null || middle[last] === null) return false;
  const lean = (middle[last] - middle[first]) / Math.max(1, last - first);
  return middle.every((x, i) => x === null || i < first || i > last || Math.abs(x - middle[first] - lean * (i - first)) < bh * 0.07);
}

// nets: the networks, which vote together. size: height of the print beside the number. line: where the middle of the row should be, or null. decimals: how many the question asks for, or null.
// Gives { text, isSure, all }. text: '-0,35'; all: the other readings, best first.
export function readNumber(nets, strokes, size, { line = null, decimals = null } = {}) {
  const list = numberInk(strokes, size, line);
  if (!list.length) return { text: '', isSure: false, all: [] };
  const most = Math.max(...list.map(high));
  const big = list.filter((p) => high(p) > most * 0.55);
  const [top, bottom] = [lowMedian(big.map((p) => p.t)), lowMedian(big.map((p) => p.b))];
  const tall = Math.max(size * 0.5, bottom - top + 1);

  const chancesIn = (points) => {
    const box = boxOf(points);
    const [bw, bh] = [wide(box), high(box)];
    const ink = new Uint8Array(bw * bh);
    for (const [x, y] of points) ink[(y - box.t) * bw + x - box.l] = 1;
    const features = featuresOf(ink, bw, bh);
    const votes = nets.map((net) => chancesOf(net, features));
    return { box, bw, bh, chances: votes[0].map((_, i) => votes.reduce((sum, v) => sum + v[i], 0) / votes.length) };
  };
  // The digits this ink can be: { text, low: its chance, score }. The score goes down when it does not stand like the others or is too wide.
  const digitsIn = (points, price, isCut = false) => {
    if (points.length < 6) return [];
    const { box, bw, bh, chances } = chancesIn(points);
    const { t, b } = box;
    if (bh < tall * 0.4) return [];
    // A slim upright stroke is a 1, also when it could be a bracket or a bar elsewhere.
    if (bw < bh * 0.4 && (!isCut || isStraight(points, box, bw, bh))) chances[1] += chances[JUNK] * 0.7;
    const body = bw < bh * 2 ? bodyOf(points, box, bh) : bw;
    const misfit = over(Math.abs(Math.log(bh / tall)), 0.4) * 3 + over(Math.abs((t + b - top - bottom) / 2) / tall, 0.3) * 4 + over((t - top) / tall, 0.28) * 8;
    return chances.slice(0, 10).flatMap((low, n) => (low > 0.02 ? [{ text: `${n}`, low, score: Math.log(low) - misfit - over((n === 1 || n === 2 ? body : bw) / bh / WIDEST[n], 1) * 8 - price }] : []));
  };
  const joined = (a, b) => ({ text: a.text + b.text, low: Math.min(a.low, b.low), score: a.score + b.score, isTied: a.isTied || b.isTied });
  const best = (readings, count) => {
    const kept = new Map();
    for (const x of readings) if (!kept.has(x.text) || kept.get(x.text).score < x.score) kept.set(x.text, x);
    return [...kept.values()].sort((a, b) => b.score - a.score).slice(0, count);
  };
  const START = [{ text: '', low: 1, score: 0 }];

  // Two loops side by side, as in "00", are two digits. Gives the columns between them.
  const betweenLoops = (p, holes) => {
    const loops = holes.filter((o) => high(o) > tall * 0.35 && wide(o) > tall * 0.2).sort((a, b) => a.l - b.l);
    return loops.slice(1).flatMap((o, i) => {
      const last = loops[i];
      const isBeside = o.l > last.r - tall * 0.05 && o.l < last.r + tall * 0.35 && Math.min(o.b, last.b) - Math.max(o.t, last.t) > Math.min(high(o), high(last)) * 0.5;
      return isBeside ? [Math.round((last.r + o.l) / 2) - p.l] : [];
    });
  };
  // One piece cut into digits that touch. A cut costs more the more strokes it goes through, and more through a loop: that is a digit of its own.
  const cutUp = (p, between, holes) => {
    const columns = Array.from({ length: wide(p) }, () => []);
    p.points.forEach((at) => columns[at[0] - p.l].push(at));
    const step = Math.max(2, Math.round(size * 0.07));
    const places = new Set([0, wide(p), ...between]);
    for (let x = step * 2; x < wide(p) - step; x += step) places.add(x);
    const cuts = [...places].sort((a, b) => a - b);
    const priceOf = (x) => {
      if (between.includes(x)) return 0.1;
      const rows = columns[x].map(([, y]) => y).sort((a, b) => a - b);
      const isInLoop = holes.some((o) => high(o) > tall * 0.25 && x + p.l > o.l + wide(o) * 0.2 && x + p.l < o.r - wide(o) * 0.2);
      return 0.25 + over(rows.filter((y, i) => !i || y > rows[i - 1] + 1).length, 1) * 0.9 + (rows.length / tall) * 1.2 + (isInLoop ? LOOP : 0);
    };
    const upTo = [START];
    for (let i = 1; i < cuts.length; i++) {
      const isLast = i === cuts.length - 1;
      const found = [];
      for (let j = i - 1; j >= 0 && cuts[i] - cuts[j] <= tall * 1.2 && !between.some((x) => x > cuts[j] && x < cuts[i]); j--) {
        if (!upTo[j].length || (j === 0 && isLast) || cuts[i] - cuts[j] < tall * 0.1) continue;
        const digits = digitsIn(columns.slice(cuts[j], cuts[i]).flat(), isLast ? 0 : priceOf(cuts[i]), true);
        found.push(...upTo[j].flatMap((a) => digits.filter((d) => d.low > 0.05).map((d) => joined(a, d))));
      }
      upTo.push(best(found, 6));
    }
    return upTo.at(-1);
  };
  // One piece as one digit or as several that touch.
  const readingsOf = (p) => {
    if (wide(p) < tall * 0.5) return digitsIn(p.points, 0);
    const { holes } = closedBy(p);
    const between = wide(p) > tall * 0.75 ? betweenLoops(p, holes) : [];
    return [...(between.length ? [] : digitsIn(p.points, 0)), ...cutUp(p, between, holes)];
  };
  // A comma begins below the middle of the digits and goes down to their end or further. One that hangs low can be longer.
  const commaChance = (p) => {
    const deep = over((p.b - bottom) / tall, 0);
    return Math.exp(-over(high(p) / tall, 0.85 + deep) * 8 - over(0.42 - deep * 0.5, (p.t - top) / tall) * 10 - over((bottom - p.b) / tall, 0.15) * 10 - over(wide(p) / tall, 0.5) * 8);
  };
  // A comma that ran into a digit. A question that asks for decimals makes it likely.
  const withComma = (p) => hangingOf(p, top, bottom).flatMap((way) => {
    const [before, after] = [way.before, way.after].map((points) => (points.length ? best(readingsOf(pieceOf(points)), 6) : START));
    const comma = { text: ',', low: 1, score: Math.log(commaChance(boxOf(way.comma))) - (decimals ? 0.3 : 0.5), isTied: true };
    return before.flatMap((a) => after.map((b) => joined(joined(a, comma), b)));
  });
  const isMinus = (p) => { const at = (middleOf(p) - top) / tall; return wide(p) > tall * 0.22 && wide(p) < tall * 1.7 && high(p) < Math.max(tall * 0.24, wide(p) * 0.42) && at > 0.15 && at < 0.85; };
  const isOne = (p, q) => Math.max(p.r, q.r) - Math.min(p.l, q.l) + 1 < tall * 1.15 && Math.min(p.r, q.r) - Math.max(p.l, q.l) > Math.min(wide(p), wide(q)) * 0.3;

  // Where "%" begins, when its strokes stand apart: it ends in a small circle at the lower right of a slim stroke.
  const percentAt = (() => {
    const [first, stroke, ring] = [list.at(-3), list.at(-2), list.at(-1)];
    if (!stroke || wide(stroke) > tall * 0.5 || high(stroke) < tall * 0.7 || high(ring) > tall * 0.5 || ring.t < top + tall * 0.5 || ring.l > stroke.r + tall * 0.15 || !closedBy(ring).holes.some((o) => o.size > tall * tall * 0.004)) return -1;
    return list.length - (first && high(first) < tall * 0.5 && first.b < bottom - tall * 0.3 ? 3 : 2);
  })();
  // Units such as "cm" are low, wide and open.
  const isUnit = (rest) => {
    const box = boxOf(rest.flatMap((p) => p.points));
    return wide(box) > tall * 1.2 && box.t > top + tall * 0.2 && box.b < bottom + tall * 0.3 && rest.every((p) => !closedBy(p).holes.some((o) => o.size > tall * tall * 0.01));
  };
  // How likely it is that the pieces from there on stand behind the number without being digits.
  const behindChance = (i) => {
    if (percentAt >= 0) return i === percentAt ? 0.8 : 0;
    const rest = list.slice(i);
    return Math.max(chancesIn(rest.flatMap((p) => p.points)).chances[PERCENT] || 0, isUnit(rest) ? 0.6 : 0);
  };

  const upTo = [START, ...list.map(() => [])];
  list.forEach((p, i) => {
    upTo[i] = best(upTo[i], 12);
    if (!upTo[i].length) return;
    const [q, s] = [list[i + 1], list[i + 2]];
    const add = (count, readings, isAllowed = () => true) => upTo[i + count].push(...upTo[i].flatMap((a) => readings.filter((r) => isAllowed(a, r)).map((r) => joined(a, r))));
    add(1, readingsOf(p));
    // Two or three strokes of one digit. A comma under the end of a whole digit is not a part of it.
    if (q && isOne(p, q)) add(2, digitsIn([...p.points, ...q.points], 0.3 + (high(p) > tall * 0.75 ? commaChance(q) * 1.5 : 0)));
    if (s && isOne(p, q) && (isOne(q, s) || isOne(p, s))) add(3, digitsIn([...p.points, ...q.points, ...s.points], 0.6));
    const isOnly = (a, r) => !a.text.includes(',') && (/^\d/.test(r.text) || /\d$/.test(a.text));
    if (i && q && commaChance(p) > 0.02) add(1, [{ text: ',', low: 1, score: Math.log(commaChance(p)) }], isOnly);
    add(1, withComma(p), isOnly);
    if (!i && q && isMinus(p)) add(1, [{ text: '-', low: 1, score: -0.05 }]);
    if (Math.max(wide(p), high(p)) < tall * 0.25) add(1, [{ text: '', low: 1, score: -1.2 }]);
    if (i && list.length - i < 5) { const chance = behindChance(i); if (chance > 0.3) add(list.length - i, [{ text: '', low: 1, score: Math.log(chance) - 0.1 }], (a) => /\d$/.test(a.text)); }
  });
  // Nobody writes "075": the comma behind the 0 ran into a digit.
  const hasAll = (text) => !!decimals && partOf(text).length === decimals;
  const isNumber = ({ text }) => /^-?\d+(,\d+)?$/.test(text) && text.length <= LONGEST + (hasAll(text) ? 1 : 0) && (decimals === null || partOf(text).length <= decimals);
  const hasComma = (x) => x.text.includes(',');
  const all = best(upTo.at(-1).map((x) => ({ ...x, isDrawn: hasComma(x), text: x.text.replace(/^(-?0)(?=\d)/, '$1,') })).filter(isNumber).map((x) => ({ ...x, score: x.score - (decimals && !hasComma(x) ? 1 : 0) })), 6);
  if (!all.length) return { text: '', isSure: false, all };
  // Asked for decimals, a number without a comma has lost it, unless it can be seen running into one of these digits. With too few behind such a comma, it was seen in the wrong place.
  const bare = (x) => x.text.replace(',', '');
  const isShort = !!decimals && !hasAll(all[0].text) && (!hasComma(all[0]) || !!all[0].isTied);
  const first = (isShort && all.find((x) => hasAll(x.text) && bare(x) === bare(all[0]) && x.score > all[0].score - 1.5)) || all[0];
  const second = all.find((x) => x !== first && !(decimals && bare(x) === bare(first)));
  // Whether a long tail under the row is a comma stays open more often.
  const isTail = (x) => !decimals && x !== first && bare(x) === bare(first) && (x.isTied || first.isTied) && first.score - x.score < 1.2;
  // Two digits that touch can look like one. So a reading with one digit more has to be far behind, and less so when that digit is a 1: this is often just a long stroke of its neighbour, or the comma.
  const digitsOf = (x) => x.text.replace(/\D/g, '');
  const own = digitsOf(first);
  const isOneMore = (text) => [...text].some((c, i) => c === '1' && text.slice(0, i) + text.slice(i + 1) === own);
  const isNear = (x) => digitsOf(x).length > own.length && x.isDrawn === first.isDrawn && (isOneMore(digitsOf(x)) ? first.score - x.score < 1.1 : x.low >= 0.3 && first.score - x.score < 1.6);
  // Each more digit may cost a little, for cuts between those that touch.
  const isClear = first.low >= 0.5 && first.score > -2.2 - over(own.length, 1) * 0.25 && (!second || first.score - second.score >= 0.65) && !all.some((x) => isNear(x) || isTail(x));
  return { text: first.text, isSure: isClear && !(isShort && first === all[0]), all };
}
