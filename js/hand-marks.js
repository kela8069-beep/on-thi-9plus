// Finds what somebody wrote by hand on a printed exam: Đ or S in front of the statements a) to d), and the number after "Đáp số" or in the margin.
import { plainText } from './exam-kind.js';
import { resultInk } from './hand-ink.js';
import { chancesOf, featuresOf, openNet } from './hand-letters.js';
import { readNumber } from './hand-numbers.js';
import { DIGITS, DIGITS_AGAIN, TRUE_FALSE } from './hand-weights.js';
import { besideOf, onHighlight } from './margin-marks.js';
import { byName } from './marked-options.js';
import { isPen } from './pen-marks.js';

const HUES = [(r, b) => r > b + 30, (r, b) => b > r + 30];
const ANY = [() => true];

function regionLines(pages, marks, mark) {
  const next = marks[marks.indexOf(mark) + 1] || { page: pages.length - 1, y: Infinity };
  return pages.flatMap((p, page) => (page < mark.page || page > next.page ? [] : p.lines.filter((l) => (page > mark.page || l.y > mark.y) && (page < next.page || l.y <= next.y)).map((line) => ({ line, page }))));
}

// The lines of the exam that start with a), b), c), d), each once and in order.
function statementsOf(lines) {
  const four = [];
  for (const at of lines) if (new RegExp(`^${'abcd'[four.length]}\\s*[.)]`).test(at.line.text)) { four.push(at); if (four.length === 4) break; }
  return four.length === 4 ? four : null;
}

// Takes long straight lines out of a mask: the frame around a question often has the color of the pen and runs close to what is written. size: height of the print.
function dropLines(mask, w, h, size) {
  const [long, some] = [size * 2.3, size * 0.35];
  const runs = [new Uint16Array(w * h), new Uint16Array(w * h)];      // how long the upright and the level stroke through each pixel is
  const count = (lines, length, step, side, out) => {
    for (let a = 0; a < lines; a++) for (let b = 0, from = 0; b <= length; b++) if (b === length || !mask[a * side + b * step]) { for (let k = from; k < b; k++) out[a * side + k * step] = b - from; from = b + 1; }
  };
  count(w, h, w, 1, runs[0]);
  count(h, w, 1, w, runs[1]);
  const kept = Uint8Array.from(mask);
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const [x, y] = [i % w, Math.floor(i / w)];
    for (const [k, step, at, end] of [[0, 1, x, w], [1, w, y, h]]) {
      // The soft edge of a line is not as straight as its middle.
      if (runs[k][i] >= long || (runs[k][i] >= some && [-2, -1, 1, 2].some((d) => at + d >= 0 && at + d < end && runs[k][i + d * step] >= long))) kept[i] = 0;
    }
  }
  return kept;
}

// The pen strokes in a box, as a mask. core: strokes that do not touch this inner box belong to something else.
// print: its height there. hues: each is looked at alone, and the one with the most ink counts.
export function strokesIn(canvas, box, core, print, hues = HUES) {
  const [x0, y0] = [Math.max(0, Math.round(box.x)), Math.max(0, Math.round(box.y))];
  const [w, h] = [Math.min(canvas.width - x0, Math.round(box.w)), Math.min(canvas.height - y0, Math.round(box.h))];
  if (w < 5 || h < 5) return null;
  const { data } = canvas.getContext('2d').getImageData(x0, y0, w, h);
  const isIn = (x, y) => x + x0 >= core.x && x + x0 < core.x + core.w && y + y0 >= core.y && y + y0 < core.y + core.h;
  let best = null;
  for (const inHue of hues) {
    let pen = new Uint8Array(w * h);
    for (let i = 0; i < pen.length; i++) if (isPen(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) && inHue(data[i * 4], data[i * 4 + 2])) pen[i] = 1;
    pen = dropLines(pen, w, h, print);
    const keep = new Uint8Array(w * h);
    let size = 0;
    let loose = 0;     // ink of strokes that only reach into the inner box
    for (let start = 0; start < pen.length; start++) {
      if (pen[start] !== 1) continue;
      const queue = [start];
      const points = [];
      pen[start] = 2;
      while (queue.length) {
        const i = queue.pop();
        points.push(i);
        const [x, y] = [i % w, Math.floor(i / w)];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const [nx, ny] = [x + dx, y + dy]; const at = ny * w + nx; if (nx >= 0 && ny >= 0 && nx < w && ny < h && pen[at] === 1) { pen[at] = 2; queue.push(at); } }
      }
      const inside = points.filter((i) => isIn(i % w, Math.floor(i / w))).length;
      if (points.length >= 8 && inside > points.length * 0.35) { points.forEach((i) => { keep[i] = 1; }); size += points.length; } else if (points.length >= 8) loose += inside;
    }
    if (size && (!best || size > best.size)) best = { mask: keep, w, h, size, loose, hue: inHue };
  }
  return best;
}

// The area closed in by the strokes. thick: 1 closes gaps of a pixel or two, but fills small loops.
function holeIn({ mask, w, h }, thick) {
  const [W, H] = [w + 4, h + 4];
  const wall = new Uint8Array(W * H);
  for (let i = 0; i < mask.length; i++) if (mask[i]) for (let dy = -thick; dy <= thick; dy++) for (let dx = -thick; dx <= thick; dx++) wall[(Math.floor(i / w) + 2 + dy) * W + (i % w) + 2 + dx] = 1;
  const queue = [0];
  wall[0] = 2;
  while (queue.length) {
    const i = queue.pop();
    for (const at of [i - 1, i + 1, i - W, i + W]) if (at >= 0 && at < wall.length && !wall[at] && Math.abs((at % W) - (i % W)) < 2) { wall[at] = 2; queue.push(at); }
  }
  return wall.reduce((n, v) => n + (v === 0), 0);
}

// Between a quarter and three quarters of the height a Đ has its stem and its bowl side by side, an S a single stroke. Gives the share of rows with two strokes.
function pairOf({ mask, w }) {
  const points = [...mask].flatMap((v, i) => (v ? [[i % w, Math.floor(i / w)]] : []));
  const rows = points.map((p) => p[1]);
  const [top, bottom] = [Math.min(...rows), Math.max(...rows)];
  const height = bottom - top + 1;
  const [from, to] = [Math.round(top + height * 0.22), Math.round(top + height * 0.78)];
  let two = 0;
  for (let y = from; y <= to; y++) {
    let runs = 0;
    for (let x = 0; x < w; x++) if (mask[y * w + x] && !(x && mask[y * w + x - 1])) runs += 1;
    if (runs > 1) two += 1;
  }
  return { pair: two / Math.max(1, to - from + 1), tall: height };
}

export function measure(strokes, h) {
  const { pair, tall } = pairOf(strokes);
  return { size: strokes.size / (h * h), hole: (holeIn(strokes, 0) + holeIn(strokes, 1)) / (h * h), pair, tall: tall / h };
}

export const markBox = ({ x, y, h }) => ({ x: x - h * 2.6, y: y - h * 1.9, w: h * 3.9, h: h * 3 });
export const markCore = ({ x, y, h }) => ({ x: x - h * 1.9, y: y - h * 1.2, w: h * 2.3, h: h * 1.6 });

// printed: the hues that the exam itself prints there.
const markIn = (canvas, place, printed) => strokesIn(canvas, markBox(place), markCore(place), place.h, HUES.filter((hue) => !printed.includes(hue)));

export function lookAtMark(canvas, place, printed = []) {
  const strokes = markIn(canvas, place, printed);
  if (!strokes) return null;
  const rows = [...strokes.mask].flatMap((v, i) => (v ? [Math.floor(i / strokes.w)] : []));
  const middle = Math.max(0, Math.round(markBox(place).y)) + (Math.min(...rows) + Math.max(...rows)) / 2;
  return { ...measure(strokes, place.h), middle, strokes };
}

// A blue "a)" of the exam is not a pen mark.
export function printedHues(canvas, place) {
  const first = markIn(canvas, place, []);
  if (!first) return [];
  return markIn(canvas, place, [first.hue]) ? HUES : [first.hue];
}

let nets;
const open = () => { nets ||= { letters: openNet(TRUE_FALSE), digits: [openNet(DIGITS), openNet(DIGITS_AGAIN)] }; return nets; };

// true for Đ, false for S, null when it is neither or not clear.
export function readTrueFalse(mark) {
  if (!mark || mark.size < 0.1 || mark.tall < 0.6 || mark.tall > 2.6) return null;
  const [yes] = chancesOf(open().letters, featuresOf(mark.strokes.mask, mark.strokes.w, mark.strokes.h));
  if (yes >= 0.6 || (yes >= 0.5 && mark.hole >= 0.1)) return true;
  if (yes <= 0.2 || (yes <= 0.4 && mark.hole < 0.05)) return false;
  return null;
}

// The number that these strokes are: { text, isSure }. asked: { line, decimals }, see readNumber.
export const readShort = (strokes, h, asked) => readNumber(open().digits, strokes, h, asked);

const COUNT = { mot: 1, hai: 2, ba: 3, bon: 4, nhat: 1 };
const ROUNDED = [
  [/hang phan (muoi|chuc|tram|nghin|ngan)/g, (m) => ({ muoi: 1, chuc: 1, tram: 2 })[m[1]] || 3],
  [/(\d|mot|hai|ba|bon) chu so (?:phan )?(?:thap phan|sau dau)/g, (m) => COUNT[m[1]] || Number(m[1])],
  [/chu so thap phan thu (nhat|hai|ba)/g, (m) => COUNT[m[1]]],
  [/hang don vi|phan nguyen|so nguyen gan nhat|den hang (?:chuc|tram|nghin|ngan)/g, () => 0],
];
// How many decimals a question asks for, or null when it does not say, or says more than one thing.
export function decimalsAsked(text) {
  const plain = plainText(text).replace(/\s+/g, ' ');
  const said = new Set(ROUNDED.flatMap(([words, countOf]) => [...plain.matchAll(words)].map(countOf)));
  return said.size === 1 ? [...said][0] : null;
}

// Without the exam beside it: the pen covers "a)", but the words after it stand in one column. A statement is a line of that column with a mark in front.
function ownStatements(pages, lines) {
  const heights = lines.map((l) => l.line.items[0].h).filter((h) => h > 12).sort((p, q) => p - q);
  const h = heights[Math.floor(heights.length / 2)];
  if (!h) return [];
  const placeAt = ({ line, page }, x) => {
    const place = { x: x - h * 1.2, y: line.y, h, page };
    const mark = lookAtMark(pages[page].canvas, place);
    return mark && mark.size > 0.12 && mark.tall > 0.6 && mark.tall < 2.6 ? { ...place, hue: mark.strokes.hue, middle: mark.middle, off: Math.abs(mark.middle + h * 0.35 - line.y), isClear: readTrueFalse(mark) !== null } : null;
  };
  const columns = lines.filter(({ line }) => line.items.length > 1 && line.items[0].w < h * 4 && /^\p{Lu}/u.test(line.items[1].str))
    .filter((at) => placeAt(at, at.line.items[1].x)?.isClear).map(({ line }) => line.items[1].x);
  const near = (x) => columns.filter((c) => Math.abs(c - x) < h * 0.4).length;
  const column = columns.reduce((best, x) => (best === null || near(x) > near(best) ? x : best), null);
  if (column === null || near(column) < 2) return [];
  const all = lines.map((at) => placeAt(at, column)).filter((p) => p && p.off < h);
  // Headings such as "Câu 20" may be printed in another color than the pen.
  const [hue] = [...HUES].sort((a, b) => all.filter((p) => p.hue === b).length - all.filter((p) => p.hue === a).length);
  // Two lines can reach the same mark. It belongs to the nearer one.
  const four = all.filter((p) => p.hue === hue).sort((a, b) => a.off - b.off)
    .reduce((kept, p) => (kept.some((o) => o.page === p.page && (Math.abs(o.middle - p.middle) < h * 0.6 || Math.abs(o.y - p.y) < h * 0.6)) ? kept : [...kept, p]), [])
    .sort((a, b) => a.page - b.page || a.y - b.y);
  return four.length === 4 ? four : [];
}

const isShortLine = ({ line }) => /dap\s*(so|an)/.test(plainText(line.text));

// Where a number is written: right after the words "Đáp số".
export function afterWords({ line, page }) {
  // A PDF may keep "Đáp số:" in several bits, so look for its colon.
  const from = Math.max(0, line.items.findIndex((i) => /^\W*d/.test(plainText(i.str))));
  const at = line.items.findIndex((i, k) => k >= from && i.str.includes(':'));
  const item = line.items[at >= 0 ? at : line.items.findIndex((i, k) => k > from && /^(so|an)/.test(plainText(i.str)))] || line.items.at(-1);
  const colon = item.str.indexOf(':');
  return { x: item.x + (colon >= 0 ? (item.w * (colon + 1)) / item.str.length : Math.min(item.w, item.h * 1.3)), y: line.y, h: item.h, page };
}

const PICTURE = 64;     // height of the cut-out picture

function pictureOf(pages, boxes) {
  const width = boxes.reduce((sum, b) => sum + Math.round((b.w / b.h) * PICTURE) + 6, -6);
  const canvas = Object.assign(document.createElement('canvas'), { width, height: PICTURE });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, PICTURE);
  let x = 0;
  boxes.forEach((b) => { const w = Math.round((b.w / b.h) * PICTURE); ctx.drawImage(pages[b.page].canvas, b.x, b.y, b.w, b.h, x, 0, w, PICTURE); x += w + 6; });
  const picture = canvas.toDataURL('image/jpeg', 0.85);
  canvas.width = 0;
  return picture;
}

const ZOOMS = [3, 4.5, 2];       // how much larger a part of a page is drawn to read a number in it

// A part of a page to read in. Photos cannot be drawn larger.
async function drawPart(sheet, { x, y, w, h }, zoom) {
  const box = { x0: Math.max(0, Math.round(x)), y0: Math.max(0, Math.round(y)), x1: Math.min(sheet.canvas.width, Math.round(x + w)), y1: Math.min(sheet.canvas.height, Math.round(y + h)) };
  if (box.x1 - box.x0 < 5 || box.y1 - box.y0 < 5) return null;
  if (sheet.enlarge) return sheet.enlarge(zoom, box);
  const canvas = Object.assign(document.createElement('canvas'), { width: box.x1 - box.x0, height: box.y1 - box.y0 });
  canvas.getContext('2d').drawImage(sheet.canvas, -box.x0, -box.y0);
  return canvas;
}

// The number in a part of a page: { value }, or null when nothing is written there. When it is not clear at once, it is read in other sizes too, and two of them have to say the same.
// inkOf(canvas, zoom): the strokes in it. size: height of the print. line: where the middle of the print stands in that part, or null.
async function numberIn(sheet, part, { inkOf, size, line = null, decimals }) {
  const said = [];
  for (const zoom of sheet.enlarge ? ZOOMS : [1]) {
    const canvas = await drawPart(sheet, part, zoom);
    const strokes = canvas && inkOf(canvas, zoom);
    if (canvas) canvas.width = 0;
    if (!strokes) break;
    said.push(readShort(strokes, size * zoom, { line: line === null ? null : line * zoom, decimals }));
    if (said[0].isSure) break;
  }
  const sure = said.find((s) => s.isSure && (s === said[0] || said.filter((o) => o.text === s.text).length > 1));
  return said.length ? { value: sure?.text ?? null } : null;
}

// The number behind the words "Đáp số": { value, box }, or null. When working is written there, its result counts.
async function numberBehind(pages, { x, y, h, page }, decimals) {
  const room = pages[page].canvas.width;
  const part = { x: Math.max(0, x - h * 1.4), y: Math.max(0, y - h * 3), w: h * 9.5, h: h * 4.6 };
  const line = y - h * 0.35 - part.y;
  const inkIn = (canvas, zoom, reach, hues) => strokesIn(canvas, { x: 0, y: 0, w: canvas.width, h: canvas.height }, { x: (x + h * 0.1 - part.x) * zoom, y: (y - h * 1.5 - part.y) * zoom, w: reach * zoom, h: h * 2.2 * zoom }, h * zoom, hues);
  let found = await numberIn(pages[page], part, { inkOf: (canvas, zoom) => inkIn(canvas, zoom, h * 6), size: h, line, decimals });
  let end = h * 14;
  if (found && !found.value) {
    const resultOf = (canvas, zoom) => { const ink = inkIn(canvas, zoom, room, ANY); const result = ink && resultInk(ink, h * zoom, line * zoom); if (result) end = Math.max(end, result.end / zoom + h); return result; };
    found = await numberIn(pages[page], { ...part, w: Math.min(h * 34, room - part.x) }, { inkOf: resultOf, size: h, decimals }) || found;
  }
  return found && { ...found, box: { x: x - h * 1.5, y: y - h * 2.2, w: Math.min(end, room - x + h * 1.5), h: h * 3.4, page } };
}

// The same for a number on a highlight in the margin. at: where "Câu 25" stands.
async function numberBeside(pages, at, decimals) {
  const part = besideOf(at);
  const found = await numberIn(pages[at.page], part, { inkOf: (canvas, zoom) => onHighlight(canvas, at.h * zoom), size: at.h, decimals });
  return found && { ...found, box: { ...part, w: part.w + at.h * 4, page: at.page } };
}

// What is written by hand in the second and third part of a key: name of the question -> { value, picture }. value is null when it cannot be read for sure.
// sheet: { pages, marks, over } of the exam, when it is there. over: see layOver in same-paper.js, or null when the key does not show the exam.
export async function readHandMarks(pages, marks, parts, sheet = null) {
  const found = new Map();
  const over = sheet?.over;
  const [here, there] = [byName(marks, parts), over ? byName(sheet.marks, parts) : new Map()];
  const startOf = ({ line, page }) => ({ x: line.items[0].x, y: line.y, h: line.items[0].h, page });
  for (const [name, mark] of here) {
    const part = name.split('-')[0];
    const lines = regionLines(pages, marks, mark);
    const printed = there.has(name) ? regionLines(sheet.pages, sheet.marks, there.get(name)) : [];
    if (part === 'truefalse') {
      const four = statementsOf(printed);
      let places = four ? four.map((at) => over.spot(startOf(at))) : [];
      if (!places.some(Boolean)) places = ownStatements(pages, lines);
      const looks = places.map((place, i) => {
        if (!place) return null;
        const origin = four && startOf(four[i]);
        return lookAtMark(pages[place.page].canvas, place, origin ? printedHues(sheet.pages[four[i].page].canvas, origin) : []);
      });
      const value = looks.map(readTrueFalse);
      if (value.some((v) => v !== null)) found.set(name, { value, picture: pictureOf(pages, places.filter(Boolean).map((p) => ({ x: p.x - p.h * 2.6, y: p.y - p.h * 1.7, w: p.h * 6, h: p.h * 2.6, page: p.page }))) });
    } else if (part === 'short') {
      const decimals = decimalsAsked(printed.map((at) => at.line.text).join(' '));
      const line = printed.findLast(isShortLine);
      const own = lines.findLast(isShortLine);
      const place = (line && over.spot(afterWords(line))) || (own && afterWords(own));
      const head = over && there.has(name) && over.headOf(there.get(name));
      const beside = head && over.spot(head);
      const numbers = [place && await numberBehind(pages, place, decimals), beside && await numberBeside(pages, beside, decimals)].filter(Boolean);
      if (!numbers.length) continue;
      // Two places that say different things leave it open.
      const values = [...new Set(numbers.map((n) => n.value).filter(Boolean))];
      const value = values.length === 1 ? values[0] : null;
      found.set(name, { value, picture: pictureOf(pages, numbers.filter((n) => !value || n.value).map((n) => n.box)) });
    }
  }
  return found;
}
