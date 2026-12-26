// Finds what somebody wrote by hand on a printed exam: Đ or S in front of the statements a) to d), and the number after "Đáp số".
import { plainText } from './exam-kind.js';
import { chancesOf, featuresOf, openNet, readNumber } from './hand-letters.js';
import { DIGITS, DIGITS_AGAIN, TRUE_FALSE } from './hand-weights.js';
import { byName, overlay } from './marked-options.js';
import { isPen } from './pen-marks.js';

const HUES = [(r, b) => r > b + 30, (r, b) => b > r + 30];
const wordsIn = (text) => plainText(text).split(/[^a-z0-9]+/).filter((w) => w.length > 1);
const lastX = (line) => Math.max(...line.items.map((i) => i.x + i.w));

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

// Where a printed line of the exam stands on the key: the line with the same words. x is where it begins there.
function findLine(at, sheetPages, pages, there) {
  const want = wordsIn(at.line.text);
  const scored = there.map((o) => { const have = wordsIn(o.line.text); return { ...o, score: want.filter((w) => have.includes(w)).length / Math.max(1, want.length) }; }).sort((a, b) => b.score - a.score);
  const best = scored[0];
  if (!best || best.score < 0.4 || scored[1]?.score > best.score - 0.15) return null;
  const size = pages[best.page].canvas.width / sheetPages[at.page].canvas.width;
  const [left, width] = [at.line.items[0].x, lastX(at.line) - at.line.items[0].x];
  const text = plainText(at.line.text);
  const starts = best.line.items.flatMap((item) => {
    const word = plainText(item.str).replace(/[^a-z0-9]/g, '');
    const whole = word.length > 1 ? new RegExp(`(^|[^a-z0-9])${word}(?![a-z0-9])`).exec(text) : null;     // older iPhones know no lookbehind
    const i = whole ? whole.index + whole[1].length : -1;
    return i > 0 && i < 40 && text.indexOf(word, i + 1) < 0 ? [{ i, x: item.x - (i / text.length) * width * size }] : [];
  }).sort((a, b) => a.i - b.i);
  return starts.length ? { x: starts[0].x, y: best.line.y, h: at.line.items[0].h * size, page: best.page, left } : null;
}

// The pen strokes in a box, as a mask. core: strokes that do not touch this inner box belong to something else.
// skip: hues that are printed there.
export function strokesIn(canvas, box, core, skip = []) {
  const [x0, y0] = [Math.max(0, Math.round(box.x)), Math.max(0, Math.round(box.y))];
  const [w, h] = [Math.min(canvas.width - x0, Math.round(box.w)), Math.min(canvas.height - y0, Math.round(box.h))];
  if (w < 5 || h < 5) return null;
  const { data } = canvas.getContext('2d').getImageData(x0, y0, w, h);
  const isIn = (x, y) => x + x0 >= core.x && x + x0 < core.x + core.w && y + y0 >= core.y && y + y0 < core.y + core.h;
  let best = null;
  for (const inHue of HUES) {
    if (skip.includes(inHue)) continue;
    const pen = new Uint8Array(w * h);
    for (let i = 0; i < pen.length; i++) if (isPen(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) && inHue(data[i * 4], data[i * 4 + 2])) pen[i] = 1;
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

export function lookAtMark(canvas, place, skip = []) {
  const strokes = strokesIn(canvas, markBox(place), markCore(place), skip);
  if (!strokes) return null;
  const rows = [...strokes.mask].flatMap((v, i) => (v ? [Math.floor(i / strokes.w)] : []));
  const middle = Math.max(0, Math.round(markBox(place).y)) + (Math.min(...rows) + Math.max(...rows)) / 2;
  return { ...measure(strokes, place.h), middle, strokes };
}

// The hues the exam itself prints there: a blue "a)" is not a pen mark.
export function printedHues(canvas, box, core) {
  const first = strokesIn(canvas, box, core);
  if (!first) return [];
  return strokesIn(canvas, box, core, [first.hue]) ? HUES : [first.hue];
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

// Two networks have to read the same number, or it stays empty.
export function readShort(strokes, h) {
  if (strokes.loose > 6) return null;
  const [a, b] = open().digits.map((net) => readNumber(net, strokes, h));
  return a.text && a.text === b.text && a.text.length <= 4 && Math.min(a.sure, b.sure) >= 0.6 ? a.text : null;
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
function afterWords({ line, page }) {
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

// What is written by hand in the second and third part of a key: name of the question -> { value, picture }. value is null when it cannot be read for sure.
// sheet: { pages, marks } of the exam, when it is there.
export function readHandMarks(pages, marks, parts, sheet = null) {
  const found = new Map();
  const [here, there] = [byName(marks, parts), sheet ? byName(sheet.marks, parts) : new Map()];
  const placed = sheet && overlay(pages, marks, sheet, parts);
  for (const [name, mark] of here) {
    const part = name.split('-')[0];
    const lines = regionLines(pages, marks, mark);
    const printed = there.has(name) ? regionLines(sheet.pages, sheet.marks, there.get(name)) : [];
    if (part === 'truefalse') {
      const four = statementsOf(printed);
      let places = four ? four.map((at) => findLine(at, sheet.pages, pages, lines)) : [];
      if (!places.some(Boolean)) places = ownStatements(pages, lines);
      const looks = places.map((place, i) => {
        if (!place) return null;
        const item = four?.[i].line.items[0];
        const origin = item && { x: item.x, y: four[i].line.y, h: item.h };
        return lookAtMark(pages[place.page].canvas, place, origin ? printedHues(sheet.pages[four[i].page].canvas, markBox(origin), markCore(origin)) : []);
      });
      const value = looks.map(readTrueFalse);
      if (value.some((v) => v !== null)) found.set(name, { value, picture: pictureOf(pages, places.filter(Boolean).map((p) => ({ x: p.x - p.h * 2.6, y: p.y - p.h * 1.7, w: p.h * 6, h: p.h * 2.6, page: p.page }))) });
    } else if (part === 'short') {
      const line = printed.findLast(isShortLine);
      const own = lines.findLast(isShortLine);
      const place = (line && placed.spot({ ...afterWords(line) })) || (own && afterWords(own));
      if (!place) continue;
      const { x, y, h, page } = place;
      const strokes = strokesIn(pages[page].canvas, { x: x + h * 0.1, y: y - h * 2, w: h * 8, h: h * 3.3 }, { x: x + h * 0.2, y: y - h * 1.5, w: h * 6, h: h * 2.2 });
      if (strokes) found.set(name, { value: readShort(strokes, h), picture: pictureOf(pages, [{ x: x - h * 1.5, y: y - h * 2.2, w: Math.min(h * 14, pages[page].canvas.width - x + h * 1.5), h: h * 3.4, page }]) });
    }
  }
  return found;
}
