// Finds one question of an exam in its files once more, and shows the paper around it.
import { PART_ORDER, SUBJECTS, isSchool } from './exam-format.js';
import { takeMarkedOptions } from './marked-options.js';
import { cutQuestions, drawStrips, freePages, kindOf, partsOf, readPaper, rowsOfPaper, sortMarks, stack, stripOf } from './paper-pages.js';
import { planParts } from './paper-parts.js';

const NEAR = 30;          // rows between two readings of the same line
const SURE = 0.95;        // from here on two pictures show the same print; other questions stay below 0.94
const LINE = 24;          // rows, about a line: what a picture must lack to count as cut short
const SHARE = 0.8;        // how much of the smaller picture has to be compared
const MOST_ROWS = 300;
const FIELDS = 48;        // a row is looked at in fields, as one line of print has the same height as any other
const FIELD_WIDTH = 24;

// How much is printed in each field of each row of a picture, from the first printed row to the last: FIELDS numbers for a row.
function printOf(canvas) {
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height);
  canvas.width = 0;
  const print = new Uint8Array(height * FIELDS);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) if (data[i] + data[i + 1] + data[i + 2] < 540) print[y * FIELDS + Math.min(FIELDS - 1, Math.floor(x / FIELD_WIDTH))] += 1;
  }
  const [first, last] = [print.findIndex((n) => n), print.findLastIndex((n) => n)];
  return first < 0 ? new Uint8Array(0) : print.subarray(first - (first % FIELDS), last - (last % FIELDS) + FIELDS);
}
const rowsOf = (print) => print.length / FIELDS;
const printOfPiece = ({ strips }) => (strips.length ? printOf(stack(strips)) : new Uint8Array(0));
async function printOfPicture(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight });
  canvas.getContext('2d', { willReadFrequently: true }).drawImage(image, 0, 0);
  return printOf(canvas);
}

// How alike two prints are where they fit best, up to 1. shift: row i of the first one stands beside row i + shift of the second.
export function alike(a, b) {
  const [high, low] = [rowsOf(a), rowsOf(b)];
  const need = Math.max(12, Math.round(SHARE * Math.min(high, low)));
  let best = { score: 0, shift: 0 };
  for (let shift = need - high; shift <= low - need; shift++) {
    const from = Math.max(0, -shift) * FIELDS;
    const to = Math.min(high, low - shift, from / FIELDS + MOST_ROWS) * FIELDS;
    let [sa, sb, aa, bb, ab] = [0, 0, 0, 0, 0];
    for (let i = from, k = from + shift * FIELDS; i < to; i++, k++) {
      const x = a[i];
      const y = b[k];
      sa += x; sb += y; aa += x * x; bb += y * y; ab += x * y;
    }
    const n = to - from;
    const spread = (n * aa - sa * sa) * (n * bb - sb * sb);
    const score = spread > 0 ? (n * ab - sa * sb) / Math.sqrt(spread) : 0;
    if (score > best.score) best = { score, shift };
  }
  return best;
}

// The paper of an exam once more: { pages, marks, ids, parts, isPicture, isKnown }. from: { files, range, seen, places }, see originals.js. questions: all of the exam, as far as they are known.
// ids: which question of the exam begins at each of its marks. isKnown: that was looked over when the exam was saved.
async function openAgain({ files, range = {}, seen = null, places = {} }, { subject, questions }, onProgress) {
  const isPhoto = await kindOf(files[0]) === 'photo';
  const official = SUBJECTS[subject].parts;
  const { pages, marks: read, printed, isPicture } = await readPaper(isPhoto ? files : files[0], official, onProgress, { ...range, seen });
  // Where the questions begin was looked over when the exam was saved. Where they end is taken from this reading.
  const known = Object.entries(places).flatMap(([id, { page, y }]) => {
    const p = pages.findIndex((x) => x.page === page);
    const same = read.find((m) => m.kind === 'question' && m.page === p && Math.abs(m.y - y) < NEAR);
    return p < 0 ? [] : [{ page: p, y, kind: 'question', id, ...(same && { n: same.n, section: same.section }) }];
  });
  const marks = sortMarks(known.length ? [...known, ...read.filter((m) => m.kind !== 'question' && !known.some((k) => k.page === m.page && Math.abs(k.y - m.y) < NEAR))] : read);
  const starts = marks.filter((m) => m.kind === 'question');
  const of = (part) => questions.filter((q) => q.part === part);
  const parts = known.length ? Object.fromEntries(PART_ORDER.map((part) => [part, { ...official[part], count: of(part).length }])) : partsOf(pages, marks, official, printed, isPicture, isSchool(subject));
  const plan = known.length ? [] : planParts(starts, parts).places;
  const ids = starts.map((m, i) => m.id || of(PART_ORDER[plan[i].part])[plan[i].n - 1]?.id || null);
  return { pages, marks, ids, parts, isPicture, isKnown: known.length > 0 };
}

// The paper of a saved exam for readKeyFile, which lays it over the key: { pages, marks, rows }.
export async function paperAgain(from, { subject, questions }) {
  const { pages, marks, ids, parts } = await openAgain(from, { subject, questions });
  const places = new Map(PART_ORDER.flatMap((part, p) => questions.filter((q) => q.part === part).map((q, i) => [q.id, { part: p, place: i + 1 }])));
  const starts = new Map(marks.filter((m) => m.kind === 'question').map((m, i) => [m, places.get(ids[i])]));
  const own = marks.filter((m) => m.kind !== 'question' || starts.get(m));
  const rows = rowsOfPaper(pages, own.map((m) => ({ ...m, ...starts.get(m), isFixed: true })), parts);
  return { pages, rows, marks: own.map((m) => (m.kind !== 'question' ? m : { ...m, part: starts.get(m).part, isFixed: true })) };
}

// Gives { pages, marks, pieces, ids, at, old, isSure }, or null when the question is not there. ids: which question of the exam each piece is. at: the place of the wanted one among them. old: the print of the picture it has now.
export async function findAgain(from, { subject, question, questions }, onProgress) {
  const { pages, marks, ids, parts, isPicture, isKnown } = await openAgain(from, { subject, questions }, onProgress);
  takeMarkedOptions(pages, marks, parts, isPicture);
  const pieces = cutQuestions(pages, marks);
  const old = await printOfPicture(question.image);
  let at = isKnown ? ids.indexOf(question.id) : -1;
  let isSure = at >= 0;
  if (!isSure) {
    const best = pieces.map((p, i) => ({ i, score: alike(old, printOfPiece(p)).score })).sort((a, b) => b.score - a.score)[0];
    isSure = best?.score >= SURE;
    at = isSure ? best.i : ids.indexOf(question.id);
  }
  if (at < 0 || !pieces[at].strips.length) { freePages(pages); return null; }
  return { pages, marks, pieces, ids, at, old, isSure };
}

// The strips to propose for it. When they come out as before, everything up to the next question is taken: a line can look like the end of a question without being it.
// change: 1 when there is more to see than in the old picture, -1 less, 0 the same.
export function proposal({ pages, marks, pieces, at, old }) {
  const compare = (piece) => { const more = rowsOf(printOfPiece(piece)) - rowsOf(old); return more > LINE ? 1 : more < -LINE ? -1 : 0; };
  const change = compare(pieces[at]);
  const longer = change || at === pieces.length - 1 ? null : cutQuestions(pages, marks.filter((m) => m.kind === 'question' || m.isSection))[at];
  return longer && compare(longer) > 0 ? { strips: longer.strips, change: 1 } : { strips: pieces[at].strips, change };
}

// Other questions of the exam whose picture ends too soon: Map of id to a whole picture.
export async function alsoCutShort({ pieces, ids, at }, questions) {
  const found = new Map();
  for (const [i, piece] of pieces.entries()) {
    const q = questions.find((x) => x.id === ids[i]);
    if (i === at || !q?.inImage || !q.image || q.ownImage || !piece.strips.length) continue;
    const [old, now] = [await printOfPicture(q.image), printOfPiece(piece)];
    const { score, shift } = rowsOf(now) - rowsOf(old) > LINE ? alike(old, now) : { score: 0 };
    if (score >= SURE && Math.abs(shift) < LINE) found.set(q.id, drawStrips(piece.strips));
  }
  return found;
}

// The paper from a bit above these strips to a bit below, without the margins between the pages, as one canvas. ink: its printed rows. t, b: where the strips are in it, 0 to 1.
export function around(pages, strips) {
  const left = Math.min(...pages.map((p) => p.left));
  const width = Math.min(Math.max(...pages.map((p) => p.right)), pages[0].canvas.width) - left;
  let height = 0;
  const slices = pages.map(({ canvas, ink }) => {
    const [first, last, start] = [ink.indexOf(1), ink.lastIndexOf(1), height];
    const [from, to] = first < 0 ? [0, 0] : [Math.max(0, first - 12), Math.min(canvas.height, last + 13)];
    height += to - from;
    return { canvas, ink, from, to, start };
  });
  const rowOf = (strip, y) => { const s = slices.find((x) => x.canvas === strip.canvas); return s.start + Math.min(s.to, Math.max(s.from, y)) - s.from; };
  const [t, b] = [rowOf(strips[0], strips[0].from), rowOf(strips.at(-1), strips.at(-1).to)];
  // It has to fit on the screen and still be large enough to read.
  const most = Math.round(Math.max(width * Math.min(1.6, innerHeight / innerWidth), b - t + 600));
  const bottom = Math.min(height, Math.max(0, Math.round(t - (most - b + t) * 0.3)) + most);
  const top = Math.max(0, bottom - most);
  const canvas = Object.assign(document.createElement('canvas'), { width, height: bottom - top });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, canvas.height);
  const ink = new Uint8Array(canvas.height);
  for (const s of slices) {
    const [from, to] = [Math.max(top, s.start), Math.min(bottom, s.start + s.to - s.from)];
    if (from >= to) continue;
    const y = s.from + from - s.start;
    ctx.drawImage(s.canvas, left, y, width, to - from, 0, from - top, width, to - from);
    ink.set(s.ink.subarray(y, y + to - from), from - top);
  }
  return { canvas, ink, t: (t - top) / canvas.height, b: (b - top) / canvas.height };
}

// The picture between two edges of that paper, or null when nothing is printed there.
export function pictureBetween({ canvas, ink }, { t, b }) {
  const strip = stripOf({ canvas, ink }, Math.round(t * canvas.height), Math.round(b * canvas.height), 0, canvas.width);
  return strip && drawStrips([strip]);
}
