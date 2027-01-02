// Turns a PDF, a Word file or photos into page canvases, and finds where each question starts when the file has real text.
import { fromOldFonts } from './clean-text.js';
import { addSeen, boxLine, HEAD_SIGNS, isPoorText, turnBoxes, unreadBoxes } from './closer-look.js';
import { PART_ORDER } from './exam-format.js';
import { readHandMarks } from './hand-marks.js';
import { gridRows } from './key-grid.js';
import { closed, joinBoxes } from './key-proof.js';
import { signsOf } from './key-signs.js';
import { examRows, matchRows, rowsOf, startOf } from './key-rows.js';
import { byName, takeMarkedOptions } from './marked-options.js';
import { PART_SIGN, examFilter, findMissed, fitParts, goesOn, hasExams, headingIndex, isEndedEarly, isEssayHead, isRestOfNote, isShare, partByHeading, partByWords, partOfHeading, planParts, sectionOf } from './paper-parts.js';
import { findRings, isPen } from './pen-marks.js';
import { readPrinted } from './number-reader.js';
import { pageOrder } from './page-order.js';
import { findHeads, withHeads } from './question-lines.js';
import { READERS, readLines, readSigns, stopReading, whiten } from './photo-text.js';
import { openPhoto } from './photo.js';
import { layOver } from './same-paper.js';
import { withRows } from './table-rows.js';
import { openWord } from './word-file.js';

// The legacy build also runs on phones that are a few years old.
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/';
const PAGE_WIDTH = 1200;
const SHARP_WIDTH = 1700;   // for reading the text in a scan
const PHOTO_SIDE = 2400;
const KEY_WIDTH = 1000;     // enough to see which option is marked in an answer file
const SOLUTION_WIDTH = 900;
const PROOF_ZOOM = 2;       // pictures of single answers are small, so they are drawn larger
const NEIGHBORS = 2;        // questions in a row that may be shown together when their numbers were not read
const MAX_PAGES = 24;       // drawn as pictures
const MAX_TEXT_PAGES = 200; // read for the answer key
const TURN = 8;             // pages of a longer key that are drawn at a time after those: all of them at once would fill the memory of a phone

// "… từ câu 1 đến / câu 24. Mỗi câu hỏi chỉ chọn một phương án" is no question.
const QUESTION = /^c[âa]u\s*(\d{1,2})(?!\d)\s*[.:)\]([](?!\s*mỗi câu)/i;
const END = /^(lời giải|hướng dẫn giải|bảng đáp án|đáp án|đáp số|<?\s*key\s*=|phần\s+(?:i{1,3}|iv|[1-4])\b|[-–—_.\s]*hết[-–—_.\s]*$)/i;

const PART = new RegExp(`^ph[ầa]n\\s+${PART_SIGN}`, 'iu');
// "Lời giải Phần III" in a key is the heading of a part, not the solution of the question above it.
const KEY_PART = new RegExp(`^(?:(?:hướng dẫn\\s+|lời\\s+)?giải|(?:bảng\\s+)?đáp án)(?:\\s+chi tiết)?\\s*[:.–—-]?\\s*ph[ầa]n\\s+${PART_SIGN}`, 'iu');
// The number of such a heading from 0, or null.
const indexIn = (text) => { const sign = (PART.exec(text) || KEY_PART.exec(text))?.[1]; return sign ? headingIndex(sign) : null; };
// How many questions a part has, as printed under its heading.
const COUNT = /từ\s+câu\s+(\d{1,2})\s+đến\s+(?:câu\s+)?(\d{1,2})(?!\d)/iu;
const PAPER_END = /^[-–—_.\s]*hết[-–—_.\s]*$/i;
const KEY_HEAD = /^(bảng\s+)?(đáp án|hướng dẫn (giải|chấm)|lời giải)(?!.*[.…_]{4})/i;
const EMPTY_LINE = /^(đáp án|đáp số)\s*[:.]/i;     // the place for the answer under one question, not the key of the paper
// The title of a whole key, or the end of the exam before it. "Lời giải" can also stand under one question.
const isKeyTitle = (text) => PAPER_END.test(text) || (KEY_HEAD.test(text) && !/^(lời giải|hướng dẫn giải)/i.test(text) && !EMPTY_LINE.test(text));
// Where the solution of one question starts, and what comes after the last one.
const SOLVE = /^(lời giải|hướng dẫn giải|giải chi tiết|giải thích|giải\s*[:.]|hd(g|c)?\s*[:.]|phương pháp giải|(chọn|đáp án)\s*(đáp án)?\s*[:.]?\s*[A-D](?![\p{L}]))/iu;
const SOLVED = /^(phần\s+(?:i{1,3}|iv|[1-4])\b|bảng đáp án|[-–—_.\s]*hết[-–—_.\s]*$)/i;

let loading;
function loadPdfJs() {
  loading ||= import(`${PDFJS}legacy/build/pdf.min.mjs`).then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = `${PDFJS}legacy/build/pdf.worker.min.mjs`;
    return lib;
  }).catch((e) => { loading = null; throw e; });
  return loading;
}

function newCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

// rows: for each pixel row, 1 when something is printed on it. left, right: the printed columns, so white margins can go.
// from, to: look only between these columns, so the desk around a photographed page does not count.
function inkRows(ctx, width, height, from = 0, to = width) {
  const { data } = ctx.getImageData(0, 0, width, height);
  const rows = new Uint8Array(height);
  let left = width;
  let right = 0;
  const dark = (x, y) => { const i = (y * width + x) * 4; return data[i] + data[i + 1] + data[i + 2] < 540; };
  for (let y = 0; y < height; y++) {
    let x = from;
    while (x < to && !dark(x, y)) x += 2;
    if (x >= to) continue;
    rows[y] = 1;
    left = Math.min(left, x);
    let end = to - 1;
    while (end > x && !dark(end, y)) end -= 2;
    right = Math.max(right, end);
  }
  return { ink: rows, left: Math.max(0, left - 12), right: Math.min(width, right + 12) };
}

// Notes in color beside the text of a key: the columns they reach, and the rows with text or notes.
function notesBeside(ctx, { ink, left, right }, { width, height }) {
  const { data } = ctx.getImageData(0, 0, width, height);
  const columns = new Uint16Array(width);
  const notes = Uint8Array.from(ink);
  const isColor = (i) => Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) > 60;
  for (let y = 0; y < height; y++) {
    let n = 0;
    for (const [from, to] of [[0, left], [right, width]]) for (let x = from; x < to; x++) if (isColor((y * width + x) * 4)) { columns[x] += 1; n += 1; }
    if (n > 3) notes[y] = 1;
  }
  const reached = [...columns.keys()].filter((x) => columns[x] > 5);
  return { notes, wide: [Math.max(0, Math.min(left, ...reached.map((x) => x - 8))), Math.min(width, Math.max(right, ...reached.map((x) => x + 8)))] };
}

// A PDF cuts words into pieces ("Câu 1" + "0."), so a space goes in only where the paper shows a gap.
const joinPieces = (items) => items.map((piece, i) => {
  const before = items[i - 1];
  const gap = before && (before.w === undefined || piece.x - before.x - before.w > 0.13 * Math.min(piece.h || 20, before.h || 20));
  return (gap ? ' ' : '') + piece.str;
}).join('');

// "PHẦN I I. …" in wide print is "PHẦN II".
const WIDE_NUMBER = /^([Pp][Hh][Ầầ][Nn]) ((?:[IVX] )+[IVX])(?![\p{L}\d])/u;

export function linesOf(items) {
  const lines = [];
  for (const { x, y, str, w, h } of items) {
    let line = lines.find((l) => Math.abs(l.y - y) < 5);
    if (!line) lines.push(line = { y, height: 0, items: [] });
    line.items.push({ x, str, w, h });
    line.height = Math.max(line.height, h);
  }
  return lines.sort((a, b) => a.y - b.y).map((l) => ({
    y: l.y, height: l.height, items: l.items.sort((a, b) => a.x - b.x),
    text: joinPieces(l.items).normalize('NFC').replace(/\s+/g, ' ').replace(/^c â u/i, 'Câu').trim().replace(WIDE_NUMBER, (_, word, sign) => `${word} ${sign.replace(/ /g, '')}`),
  }));
}

// Moves up from the line to the first clear gap, so a tall fraction on the first line is not cut.
// It never goes past the text line above: on tightly set pages that line belongs to the question before.
export function gapAbove(line, { ink, lines }) {
  const start = Math.round(line.y - line.height * 0.6);
  const above = lines.filter((l) => l.y < line.y - line.height * 0.95 && l.text.length > 3).at(-1);
  const stop = Math.max(0, start - 90, above ? Math.round(above.y) + 1 : 0);
  let clear = 0;
  let widest = 0;
  let best = Math.max(stop, Math.round(line.y - line.height * 1.0));
  for (let y = start; y > stop; y--) {
    clear = ink[y] ? 0 : clear + 1;
    if (clear === 4) return y;
    if (clear > widest) { widest = clear; best = y; }
  }
  return Math.max(0, best);
}

const STAMP = 40;                // letters; a page with fewer holds only a page number or the name of the scanning app
const known = new WeakMap();     // file -> { texts, order, isScan, isOld }: the text of its pages and the order they belong in, for when it is opened again
const looked = new WeakMap();    // file -> what was read in the pictures of its pages, for the same reason: it takes long
const lookedAt = (file) => { if (!looked.has(file)) looked.set(file, new Map()); return looked.get(file); };

export async function openPdfFile(file) {
  const lib = await loadPdfJs();
  return lib.getDocument({
    data: await file.arrayBuffer(), isEvalSupported: false,
    cMapUrl: `${PDFJS}cmaps/`, cMapPacked: true, standardFontDataUrl: `${PDFJS}standard_fonts/`,
  }).promise;
}

async function openPdf(file, width, onRead = () => {}) {
  const doc = await openPdfFile(file);
  const own = known.get(file) || { texts: [], order: null, isScan: false, isOld: false };
  const lettersOn = (items) => items.map((i) => i.str).join('').replace(/[^\p{L}]/gu, '').length;
  // number: as in the file.
  async function read(number) {
    const page = await doc.getPage(number);
    const scale = width / page.getViewport({ scale: 1 }).width;
    const viewport = page.getViewport({ scale });
    own.texts[number] ||= (await page.getTextContent()).items.filter((i) => i.str?.trim());
    const isStamp = own.isScan && lettersOn(own.texts[number]) < STAMP;
    const items = isStamp ? [] : own.texts[number].map((i) => {
      const [x, y] = viewport.convertToViewportPoint(i.transform[4], i.transform[5]);
      return { x, y, str: own.isOld ? fromOldFonts(i.str) : i.str, w: i.width * scale, h: Math.hypot(i.transform[2], i.transform[3]) * scale };
    });
    return { page, scale, viewport, items };
  }
  if (!known.has(file)) {
    const pages = [];
    const total = Math.min(doc.numPages, MAX_TEXT_PAGES);
    for (let n = 1; n <= total; n++) { onRead(n, total); pages.push(linesOf((await read(n)).items)); }
    // A scan with a stamp on most pages, or a paper typed in an old font.
    own.isScan = pages.length > 0 && own.texts.slice(1).filter((items) => lettersOn(items) < STAMP).length > pages.length / 2;
    const long = pages.flat().filter((l) => l.text.length > 25);
    own.isOld = long.filter((l) => fromOldFonts(l.text) !== l.text).length > long.length * 0.4;
    own.order = pageOrder(pages);
    known.set(file, own);
  }
  return {
    count: doc.numPages,
    unread: 0,
    async page(n) {
      const { page, scale, viewport, items } = await read(own.order ? own.order[n - 1] + 1 : n);
      return { items, name: n, looked: lookedAt(file), width: viewport.width, height: viewport.height, draw: (ctx) => page.render({ canvasContext: ctx, viewport }).promise,
        async sharp() {
          const big = page.getViewport({ scale: scale * SHARP_WIDTH / width });
          const { canvas, ctx } = newCanvas(big.width, big.height);
          await page.render({ canvasContext: ctx, viewport: big }).promise;
          return canvas;
        },
        // A part of the page, drawn larger. turn: how much the page was turned around its middle to stand straight.
        async enlarge(zoom, { x0, y0, x1, y1 } = { x0: 0, y0: 0, x1: viewport.width, y1: viewport.height }, turn = 0) {
          const { canvas, ctx } = newCanvas((x1 - x0) * zoom, (y1 - y0) * zoom);
          const [cx, cy, sin, cos] = [(viewport.width / 2 - x0) * zoom, (viewport.height / 2 - y0) * zoom, Math.sin(turn), Math.cos(turn)];
          await page.render({ canvasContext: ctx, viewport: page.getViewport({ scale: scale * zoom, offsetX: -x0 * zoom, offsetY: -y0 * zoom }), ...(turn && { transform: [cos, sin, -sin, cos, cx - cos * cx + sin * cy, cy - sin * cx - cos * cy] }) }).promise;
          return canvas;
        } };
    },
    close: () => doc.destroy(),
  };
}

// The first bytes tell what a file is; phones often send files without a type or with a changed name.
export async function kindOf(file) {
  const b = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const starts = (...bytes) => bytes.every((v, i) => b[i] === v);
  if (starts(0x50, 0x4b, 3, 4)) return 'word';
  if (starts(0xd0, 0xcf, 0x11, 0xe0)) return 'old-word';
  if (starts(0x25, 0x50, 0x44, 0x46) || file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return 'pdf';
  return 'photo';
}
const openPhotos = (files, width) => ({
  count: files.length,
  unread: 0,
  async page(n) {
    const photo = await openPhoto(files[n - 1], PHOTO_SIDE);
    return { items: [], name: 1, looked: lookedAt(files[n - 1]), width, height: photo.height * width / photo.width, sharp: () => photo };
  },
  close() {},
});
// A page large enough to read the text in its picture.
async function largeOf(page) {
  if (page.sharp) return page.sharp();
  const zoom = SHARP_WIDTH / page.width;
  const { canvas, ctx } = newCanvas(SHARP_WIDTH, page.height * zoom);
  ctx.scale(zoom, zoom);
  await page.draw(ctx);
  return canvas;
}
// A Word file with nothing but screenshots is read like a scan.
async function openDocx(file, width) {
  const doc = await openWord(file, width);
  const page = (n) => ({ ...doc.page(n), name: n, looked: lookedAt(file) });
  return { ...doc, page: (n) => (doc.isBare ? { ...page(n), items: [], sharp: () => largeOf(page(n)) } : page(n)) };
}
// onRead(n, total): called for each page while the text of a new PDF is read.
const openPaper = async (file, width = PAGE_WIDTH, onRead = undefined) => (Array.isArray(file) ? openPhotos(file, width) : await kindOf(file) === 'word' ? openDocx(file, width) : openPdf(file, width, onRead));

// Only the text, page by page.
export async function readTextPages(file, onProgress = () => {}) {
  const doc = await openPaper(file, PAGE_WIDTH, onProgress);
  const all = [];
  try {
    const total = Math.min(doc.count, MAX_TEXT_PAGES);
    for (let n = 1; n <= total; n++) {
      onProgress(n, total);
      all.push(linesOf((await doc.page(n)).items));
    }
  } finally { doc.close(); }
  return all;
}

// The columns the text runs over. A few stray signs at the edges do not count.
function textColumns(lines, width) {
  const long = lines.filter((l) => l.text.length > 20);
  if (long.length < 4) return [0, width];
  const at = (list, share) => list.sort((a, b) => a - b)[Math.floor(share * (list.length - 1))];
  const from = at(long.map((l) => l.items[0].x), 0.1) - width * 0.02;
  const to = at(long.map((l) => l.items.at(-1).x + l.items.at(-1).w), 0.95) + width * 0.02;
  return [Math.max(0, Math.round(from)), Math.min(width, Math.round(to))];
}

// The text in the picture of a page, read only once.
async function readPicture(page, sharp, asKey, rings) {
  const name = `${page.name}${asKey ? ' key' : ''}`;
  if (!page.looked.has(name)) page.looked.set(name, await readLines(sharp, asKey, rings));
  return page.looked.get(name);
}

// Finds the text on a photo or a scanned page. Without the reader (no network yet) there is none. seen: what a closer look found there.
async function scan(page, asKey, seen = null) {
  const sharp = whiten(await largeOf(page));
  const rings = findRings(sharp);
  try { return { sharp, rings, found: seen || await readPicture(page, sharp, asKey, rings), failed: false }; } catch (error) { console.warn('No text reader:', error); return { sharp, rings, found: { lines: [], tilt: 0 }, failed: true }; }
}

// What is known about each page before it is opened: { lines }, what a closer look found, or what was read in its picture before.
async function knownPages(file, seen) {
  const isPhotos = Array.isArray(file);
  const texts = isPhotos ? file.map(() => []) : await readTextPages(file);
  const readBefore = (i) => { const old = isPhotos ? lookedAt(file[i]).get('1') : lookedAt(file).get(`${i + 1}`); return old && { ...old, lines: [...old.lines].sort((a, b) => a.y - b.y), isPicture: true }; };
  return texts.map((lines, i) => seen?.get(i + 1) || (seen && !lines.length && readBefore(i)) || { lines });
}

// Looks at these pages once more, as pictures, whatever text they have. isWanted(): false when nobody waits for it any more. asKey: they are answers, not an exam.
// Gives a map for readPaper: number of the page -> { lines, tilt, isPicture }. The lines of a picture have the measures of its large copy, the others those of the page.
export async function lookCloser(file, numbers, onProgress = () => {}, isWanted = () => true, asKey = false) {
  const doc = await openPaper(file, asKey ? KEY_WIDTH : PAGE_WIDTH);
  const left = (numbers || Array.from({ length: MAX_PAGES }, (_, i) => i + 1)).filter((n) => n <= doc.count);
  const total = left.length;
  const seen = new Map();
  let done = 0;
  onProgress(done, total);
  const work = async () => {
    for (let n = left.shift(); n && isWanted(seen); n = left.shift()) {
      const page = await doc.page(n);
      const sharp = whiten(await largeOf(page));
      const rings = page.items.length ? [] : findRings(sharp);
      const first = page.items.length ? null : await readPicture(page, sharp, asKey, rings);
      const boxes = turnBoxes(sharp);
      // The reader has two ways to find the lines. A page without text gets both, the way that was not used before comes second.
      const asBlock = first ? !asKey : asKey;
      const { lines, tilt } = await readLines(sharp, asKey, rings.filter((r) => !boxes.some((b) => r.x < b.x1 && r.x + r.w > b.x0 && r.y < b.y1 && r.y + r.h > b.y0)), asBlock);
      for (const box of unreadBoxes(boxes, lines)) {
        const { canvas, ctx } = newCanvas(box.x1 - box.x0 + 40, box.y1 - box.y0 + 24);
        ctx.drawImage(sharp, -box.x0 + 20, -box.y0 + 12);
        const line = boxLine(box, await readSigns(canvas, HEAD_SIGNS));
        canvas.width = 0;
        if (line) lines.push(line);
      }
      const scale = page.width / sharp.width;
      sharp.width = 0;
      const own = linesOf(asKey ? [...page.items, ...(page.formulas?.() || [])] : page.items);
      if (first) seen.set(n, { lines: addSeen(first.lines, lines), tilt: first.tilt, isPicture: true });
      else if (isPoorText(own, lines)) seen.set(n, { lines, tilt, isPicture: true });
      else seen.set(n, { lines: addSeen(own, lines.map((l) => ({ ...l, y: l.y * scale, height: l.height * scale, items: l.items.map((i) => ({ ...i, x: i.x * scale, w: i.w * scale, h: i.h * scale })) }))), isPicture: false });
      done += 1;
      onProgress(done, total);
    }
  };
  try { await Promise.all(Array.from({ length: READERS }, work)); } finally { doc.close(); stopReading(); }
  return seen;
}

// Draws what scan gave on the canvas of the page and sets it straight.
function setStraight({ sharp, rings, found, failed }, canvas) {
  const scale = canvas.width / sharp.width;
  const ctx = canvas.getContext('2d');
  const turn = Math.abs(found.tilt) > 0.003 && Math.abs(found.tilt) < 0.2 ? -found.tilt : 0;
  const [cx, cy, sin, cos] = [canvas.width / 2, canvas.height / 2, Math.sin(turn), Math.cos(turn)];
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(turn);
  ctx.drawImage(sharp, -cx, -cy, canvas.width, canvas.height);
  ctx.restore();
  sharp.width = 0;
  const place = (left, top) => { const [x, y] = [left * scale - cx, top * scale - cy]; return [x * cos - y * sin + cx, x * sin + y * cos + cy]; };
  const lines = found.lines.map((l) => {
    const y = l.y * scale - cy;
    return { y: place(l.x, l.y)[1], height: l.height * scale, text: l.text, items: l.items.map((i) => ({ str: i.str, h: i.h * scale, w: i.w * scale, x: (i.x * scale - cx) * cos - y * sin + cx })) };
  });
  const moved = rings.map((r) => { const [x, y] = place(r.x + r.w / 2, r.y + r.h / 2); const [w, h] = [r.w * scale, r.h * scale]; return { ...r, x: x - w / 2, y: y - h / 2, w, h }; });
  return { lines: lines.sort((a, b) => a.y - b.y), rings: moved, failed, turn };
}

// Adds the questions whose number is missing in the row, when their line can still be found.
// last: the mark that closes the exam, what comes after it are the answers. count: how many questions there are, when that is known.
function addMissed(pages, marks, parts, last, count) {
  const between = (from, next, to = next || last) => pages.flatMap((p, page) => p.lines.filter((l) => {
    const y = l.y - l.height * 0.3;
    return (!from || page > from.page || (page === from.page && y > from.y + l.height * 1.6)) && (!to || page < to.page || (page === to.page && y < to.y));
  }).map((line) => ({ line, page, text: line.text })));
  for (let i = 0; i < 40; i++) {
    const found = sortMarks(marks).filter((m) => m.kind === 'question');
    if (count && found.length >= count) return;
    const hit = findMissed(found, parts, between);
    if (!hit) return;
    const { line, page } = hit.line;
    marks.push({ page, y: gapAbove(line, pages[page]), kind: 'question', n: hit.n, part: hit.part });
  }
}

// Takes away the marks that closed a question before its options came. A solution or the end of the paper stays what it is.
function dropEarlyEnds(pages, marks) {
  sortMarks(marks);
  for (let i = marks.length - 2; i > 0; i--) {
    const [question, end, next] = [marks[i - 1], marks[i], marks[i + 1]];
    if (end.kind !== 'end' || end.isSolution || end.isSection || question.kind !== 'question' || next.kind !== 'question' || next.page - end.page > 1) continue;
    if (isEndedEarly(cutBetween(pages, question, end).words, cutBetween(pages, end, next).words)) marks.splice(i, 1);
  }
}

// Page headers and footers come back on most pages. Without this they end up inside questions that run over two pages. others: more pages of the same file, to tell.
function wipeRepeats(pages, others = []) {
  const seen = new Map();
  // Only lines at the same end of the page count: the last words of a sentence can stand at the bottom of one page and on top of the next.
  const place = (l, { height }) => (l.y < height * 0.09 ? 'top ' : l.y >= height * 0.92 ? 'end ' : '');
  const shape = (l) => l.text.replace(/\d+/g, '#');
  const both = (l, canvas) => place(l, canvas) + shape(l);
  const all = [...pages, ...others];
  for (const p of all) for (const s of new Set(p.lines.filter((l) => place(l, p.canvas)).map((l) => both(l, p.canvas)))) if (s.length > 9 || s.slice(4) === '#') seen.set(s, (seen.get(s) || 0) + 1);
  // In a longer file the left pages can have another one than the right pages.
  const often = Math.max(2, all.length * (all.length < 8 ? 0.6 : 0.4));
  for (const { canvas, ink, lines } of pages) {
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    for (const l of lines) {
      if (/^(câu|[a-d]\s*[.)])/i.test(l.text) || (seen.get(both(l, canvas)) || 0) < often) continue;
      const top = l.y < canvas.height * 0.09 && shape(l) !== '#';
      if (!top && l.y < canvas.height * 0.92) continue;
      const from = top ? 0 : Math.round(l.y - l.height * 0.95);
      const to = top ? Math.round(l.y + l.height * 0.75) : canvas.height;
      ctx.fillRect(0, from, canvas.width, to - from);
      ink.fill(0, from, to);
    }
  }
}

// Phones allow only so much canvas memory in total, so pages are given back as soon as they are not needed.
export const freePages = (pages) => pages.forEach((p) => { p.canvas.width = 0; p.canvas.height = 0; });

// official: the parts of the subject. The counts printed on the paper come first; the result says which were used, and as "printed" which of them the paper gives itself.
// A paper with more questions than usual goes on as long as its numbers do.
// Pages are drawn until all questions are found and closed; later pages are only read. rest: where they begin, when the file goes on with something that looks like a key.
// from, to, tail: the pages of one exam in a file with several, and where the shared key begins. head, stop: the place, from 0, of the first line of this exam on page "from" and of the next one on page "to", when they are not at the top.
// heads: the lines where a question starts, see question-lines.js. count: how many there are, when that is known already. seen: what a closer look at some pages found, see lookCloser.
// number: which exam this is in a key for several; without tail the whole file is that key. after: { part, found, n } of the pages read before, n: the last number, when more photos are added. asKey: an answer file, only its marks matter.
// below: with asKey, how far down page "from" the key begins, 0 to 1. The caller of a key calls close(); until then enlarge(sheet, zoom, box) draws a part of a page again.
// A key also gives doc, the open file, and after. With both of them another call goes on with later pages. before, of each page: the same for where the page begins.
export async function readPaper(file, official, onProgress = () => {}, { from = 1, to = Infinity, tail = Infinity, head = null, stop = null, below = 0, number = null, after = null, asKey = false, heads = null, count = 0, seen = null, doc: opened = null } = {}) {
  const parts = Object.fromEntries(PART_ORDER.map((p) => [p, { ...official[p] }]));
  const wantedNow = () => count || PART_ORDER.reduce((sum, p) => sum + parts[p].count, 0);
  let wanted = wantedNow();
  let part = after?.part;
  const looks = new Map();          // seen, and the pages in pictures as they were read before
  let starts = asKey || (!seen && Array.isArray(file)) ? [] : !seen && heads;
  if (asKey) seen?.forEach((page, n) => looks.set(n, page));
  if (!starts) {
    const all = await knownPages(file, seen);
    starts = findHeads(all.map((p) => p.lines)).heads;
    if (seen) all.forEach((p, i) => { if ('isPicture' in p) looks.set(i + 1, p.isPicture ? { ...p, lines: withHeads(p.lines, starts[i]) } : p); });
  }
  const doc = opened || await openPaper(file, asKey ? KEY_WIDTH : PAGE_WIDTH);
  let blind = false;       // a picture whose text could not be read
  let pictures = 0;
  const text = [];
  const pages = [];
  const marks = [];
  const printed = {};
  let found = after?.found || 0;
  let lastNumber = after?.n || 0;
  let says = after?.says ?? null;      // what the last heading says about its questions
  let place = after?.place;            // its number, from 0
  let isNewPart = false;   // a heading was seen since the last question
  let essay = !!after?.essay;          // inside a part the app does not use
  let opener = null;       // the last line that opened a key
  let asked = '';          // the words of the question that is open
  let closed = false;
  const passes = [];       // a key can go through all questions twice, first the answers and then the solutions
  const ahead = new Map();        // page number -> photos that are read while the ones before them are
  const isMine = examFilter(number);
  const standing = () => ({ part, found, n: lastNumber, place, says, essay });
  // In a key that goes through the parts once more: whether this heading stands before that question.
  const isBack = (m) => !!m && (place != null && m.section != null ? place < m.section : part < m.part);
  // Where the lines of another exam begin.
  const endAt = (line, sheet) => { if (marks.length) marks.push({ page: pages.length - 1, y: gapAbove(line, sheet), kind: 'end', isSection: true }); };
  try {
    const total = Math.min(doc.count, MAX_TEXT_PAGES);
    const numbers = Array.from({ length: total }, (_, i) => i + 1).filter((n) => (n >= from && n <= to) || n >= tail);
    const openEarly = async (n) => { const page = await doc.page(n); return { page, scan: page.items.length || !page.sharp || looks.has(n) ? null : scan(page, asKey).catch(() => null) }; };
    for (const [i, n] of numbers.entries()) {
      onProgress(i + 1, numbers.length);
      const early = await ahead.get(n);
      ahead.delete(n);
      const page = early?.page || await doc.page(n);
      // In a key the numbers that are formulas count as text, in the exam they are part of the pictures.
      const formulas = page.formulas?.() || [];
      const own = linesOf(asKey ? [...page.items, ...formulas] : page.items);
      const more = looks.get(n);
      let lines = !more ? own : more.isPicture ? [] : more.lines.map((l) => ({ ...l }));
      const isPicture = more ? more.isPicture : !lines.length && !!page.sharp;
      if (!isPicture && !asKey && n < tail) lines = withHeads(lines, starts[n - 1]);
      let others = [];       // the lines where another exam begins
      const placeOf = (at) => (more ? lines.findIndex((l) => l.y >= own[at]?.y) : at);       // a closer look adds lines
      if (stop && n === to && lines[placeOf(stop)]) { others = [lines[placeOf(stop)]]; lines = lines.slice(0, placeOf(stop)); }
      if (head && n === from) lines = lines.slice(placeOf(head));
      const isBelow = (l) => n > from || !below || l.y > below * page.height;
      lines = lines.filter(isBelow);
      if (number && (n >= tail || (asKey && tail === Infinity))) {
        const mine = lines.map(isMine);
        others = lines.filter((_, k) => !mine[k] && (!k || mine[k - 1]));
        lines = lines.filter((_, k) => mine[k]);
        if (!lines.length && !isPicture) {
          if (marks.length && pages.length && !marks.at(-1).isSection) marks.push({ page: pages.length - 1, y: pages.at(-1).canvas.height, kind: 'end', isSection: true });
          continue;
        }
      }
      const isDrawn = (!closed || (isPicture && asKey)) && pages.length < MAX_PAGES && (n <= to || (asKey && n >= tail));
      const sheet = isDrawn ? { page: n, formulas, ...(isPicture && { tops: page.tops?.() }), ...(asKey && { enlarge: page.enlarge, before: standing() }) } : undefined;
      const put = (list) => text.push(...list.map((l) => Object.assign(l, { page: n, sheet })));
      if (!isDrawn) { if (!isPicture) put(page.rows ? withRows(lines, page.rows()) : lines); continue; }
      const { canvas, ctx } = newCanvas(page.width, page.height);
      let rings = null;
      if (!isPicture && (!asKey || pages.length < 3 || found || lines.some((l) => QUESTION.test(l.text) || /(^|\s)[A-Da-d]\s*[.)]/.test(l.text)))) await page.draw(ctx);
      if (isPicture) {
        pictures += 1;
        const now = early?.scan || scan(page, asKey, more);
        for (const next of numbers.slice(i + 1, i + READERS)) if (!ahead.has(next)) ahead.set(next, openEarly(next).catch(() => null));
        const read = setStraight(await now || await scan(page, asKey), canvas);
        ({ lines, rings } = read);
        if (read.turn && sheet.enlarge) sheet.enlarge = (zoom, box) => page.enlarge(zoom, box, read.turn);
        lines = lines.filter(isBelow);
        blind ||= read.failed;
      }
      const rows = page.rows ? page.rows() : asKey && !isPicture && lines.some((l) => TABLE.test(signsOf(l).shape)) ? gridRows(canvas, lines) : [];
      put(rows.length ? withRows(lines, rows) : lines);
      const inked = inkRows(ctx, canvas.width, canvas.height, ...(isPicture ? textColumns(lines, canvas.width) : []));
      Object.assign(sheet, { canvas, ...inked, ...(isPicture && asKey && notesBeside(ctx, inked, canvas)), lines, rings });
      pages.push(sheet);
      for (const [at, line] of lines.entries()) {
        while (others[0]?.y < line.y) endAt(others.shift(), sheet);
        // "… Câu 4, / Phần III, mã đề 1206]" goes on with the note of the line above.
        const isNote = isRestOfNote(line.text, lines[at - 1]?.text);
        const isStart = !isNote && QUESTION.test(line.text);
        line.isShare = !isStart && (isNote || isShare(line.text, asked, lines[at + 1]?.text));
        asked = isStart ? line.text : asked && `${asked} ${line.text}`;
        if (line.isShare || (asked && !isStart && goesOn(line.text))) continue;
        const section = isStart ? null : !asKey ? sectionOf(line.text) : isEssayHead(line.text) ? { kind: 'essay' } : null;
        const index = PART.test(line.text) || asKey ? indexIn(line.text) : null;
        const heading = index !== null;
        if (section ? section.kind !== 'essay' : asKey && heading) essay = false;
        // What comes after the exam in the same file can begin with its essays.
        else if (section && (found || (asKey && (from > 1 || below))) && !essay) { essay = true; if (marks.length) marks.push({ page: pages.length - 1, y: gapAbove(line, sheet), kind: 'end', ...(asKey && { isSection: true }) }); }
        else if (essay && asKey && isKeyTitle(line.text)) [essay, part, place, says] = [false, undefined, undefined, null];
        if (essay) { if (!asKey && PAPER_END.test(line.text)) { closed = true; break; } continue; }
        const before = part;
        const isLater = heading && index > 2 && !(index <= place);      // a fourth part, where all kinds of questions can come again
        // A key goes through the parts twice, once for the table and once for the solutions.
        if (heading) part = Math.max(asKey ? 0 : part ?? 0, partOfHeading(index, parts));
        else if (asKey && !found && KEY_HEAD.test(line.text)) [part, place] = [undefined, undefined];
        const under = QUESTION.test(lines[at + 1]?.text) ? '' : lines[at + 1]?.text || '';
        if (heading) says = partByHeading(line.text) || partByHeading(under);
        else if (section) { says = section.kind; part = Math.max(part ?? 0, PART_ORDER.indexOf(says)); }
        if (asKey && says && heading && parts[says].count) part = PART_ORDER.indexOf(says);
        if (heading || section) [isNewPart, asked, place] = [true, '', heading ? index : null];
        const [, first, last] = (heading && index < 3 && COUNT.exec(`${line.text} ${under}`)) || [];
        if (last && Number(last) >= Number(first)) { printed[part] = Number(last) - Number(first) + 1; parts[PART_ORDER[part]].count = printed[part]; wanted = wantedNow(); }
        const isQuestion = isStart;
        const number = isQuestion && Number(QUESTION.exec(line.text)[1]);
        if (asKey && heading && marks.length) { marks.push({ page: pages.length - 1, y: gapAbove(line, sheet), kind: 'end', isSection: true, ...((part !== before || isLater) && { after: 'heading' }) }); continue; }
        if (!isQuestion && marks.at(-1)?.isSolution && SOLVED.test(line.text)) { marks.push({ page: pages.length - 1, y: gapAbove(line, sheet), kind: 'end' }); continue; }
        // The numbers start again without a heading: what the last heading said is over.
        if (number === 1 && lastNumber > 1 && !isNewPart && !asKey) says = null;
        if (isQuestion) isNewPart = false;
        if (!isQuestion && !((END.test(line.text) || section) && found && (marks.at(-1)?.kind ?? 'question') === 'question')) continue;
        const isAgain = found >= wanted && !(number > lastNumber && number <= lastNumber + 3) && marks.at(-1)?.after !== 'heading';
        if (isQuestion && (isAgain || (asKey && isBack(marks.findLast((m) => m.kind === 'question'))))) {
          if ((marks.at(-1)?.kind ?? 'question') === 'question') marks.push({ page: pages.length - 1, y: gapAbove(line, sheet), kind: 'end' });
          if (!asKey) { closed = true; break; }
          passes.push(marks.splice(0));
          [found, lastNumber] = [0, 0];
          if (isAgain) [part, place] = [undefined, undefined];
        }
        // One heading for all solutions, and the numbers start again: the exam is over. With a heading under each question there are more of them.
        const isRepeat = isQuestion && !asKey && marks.at(-1)?.isKeyHead && number === marks.find((m) => m.kind === 'question')?.n;
        if (isRepeat && (found >= 5 || lines[at - 1] === opener) && marks.filter((m) => m.isKeyHead).length === 1) { closed = true; break; }
        if (!isQuestion && KEY_HEAD.test(line.text)) opener = line;
        marks.push({ page: pages.length - 1, y: gapAbove(line, sheet), kind: isQuestion ? 'question' : 'end', ...(!isQuestion && SOLVE.test(line.text) && { isSolution: true }), ...(!isQuestion && KEY_HEAD.test(line.text) && { isKeyHead: true }), ...(isQuestion && { n: number, part, ...(place !== undefined && { section: place }), ...(says && { says }) }), ...(heading && (part !== before || isLater) && { after: 'heading' }) });
        if (isQuestion) { found += 1; lastNumber = number; }
        else if ((found >= wanted && !marks.at(-1).isSolution && !marks.at(-1).after && !EMPTY_LINE.test(line.text)) || (PAPER_END.test(line.text) && found >= Math.min(5, wanted * 0.6))) { closed = true; break; }
      }
      if (!closed) others.forEach((line) => endAt(line, sheet));
    }
  } catch (error) { if (!opened) doc.close(); throw error; } finally {
    if (pictures) stopReading();
    for (const early of ahead.values()) early.then((e) => e?.scan).then((s) => { if (s) s.sharp.width = 0; });
    if (!asKey) doc.close();
  }
  // A number alone on its line, or without a sign behind it, only counts when it fits in the row of all numbers. The pictures are known now, so they are gone through once more.
  if (pictures && !asKey && !seen && findHeads(pages.map((p) => p.lines)).heads.some((h, i) => [...h.keys()].some((at) => !QUESTION.test(pages[i].lines[at].text)))) {
    freePages(pages);
    return readPaper(file, official, onProgress, { from, to, tail, head, stop, below, number, after, heads, count, seen: new Map() });
  }
  if (passes.length) {
    // The first pass with more than a line or two under each question holds the solutions.
    const sizeOf = (list) => list.reduce((sum, m, i) => { const next = list[i + 1]; return sum + (m.kind !== 'question' || !next ? 0 : (next.page - m.page) * 1400 + next.y - m.y); }, 0) / list.filter((m) => m.kind === 'question').length;
    const all = [...passes, [...marks]];
    marks.splice(0, marks.length, ...(all.find((list) => sizeOf(list) > 70) || all.sort((a, b) => sizeOf(b) - sizeOf(a))[0]));
  }
  if (!asKey) dropEarlyEnds(pages, marks);
  if (!opened) addMissed(pages, marks, parts, closed && marks.at(-1)?.kind === 'end' ? marks.at(-1) : null, count);
  if (!asKey) wipeRepeats(pages);
  return { pages, marks, text, parts, printed, blind, isPicture: pictures > 0, cutShort: Math.min(doc.count, to) - from >= MAX_PAGES && !closed, unread: doc.unread,
    ...(asKey ? { doc, closed, after: standing(), close: () => doc.close() } : { rest: restOf(pages, marks, text, { from, to, tail, stop, number, count: Math.min(doc.count, MAX_TEXT_PAGES), isPicture: pictures > 0 }) }) };
}

// A line of a table of answers: "Câu 1 2 3", "a b c d", "101 102 103", "Đáp án B A C".
const TABLE = /N{3}|K{2}|abcd|C{3}|F{2}|t{3}|(?:N[CF]){2}/;

// Where the exam is over and the key begins in the same file: { from, below, … } for readPaper, or null when nothing like a key comes after it.
// With a solution under every question there is no such place.
function restOf(pages, marks, text, { from, to, tail, stop, number, count, isPicture }) {
  if (tail < Infinity) return { from: tail, to, tail, number, isRest: (l) => l.page >= tail };
  const end = sortMarks(marks).at(-1);
  if (end?.kind !== 'end' || marks.filter((m) => m.isSolution).length > 2) return null;
  const at = pages[end.page];
  const isRest = (l) => l.page > at.page || (l.page === at.page && l.y > end.y);
  const lines = text.filter(isRest);
  const isKey = (isPicture && at.page < Math.min(count, to)) || lines.some((l) => KEY_HEAD.test(l.text) || KEY_PART.test(l.text) || TABLE.test(signsOf(l).shape)) || lines.filter((l) => QUESTION.test(l.text)).length > 4;
  const hasNumbers = lines.some((l) => QUESTION.test(l.text) || TABLE.test(signsOf(l).shape));
  return isKey ? { from: Math.max(from, at.page), to, stop, below: end.y / at.canvas.height, isRest, hasNumbers } : null;
}

// The parts this paper really has, from what stands in each question. official: the parts of the subject. printed: as readPaper gives it.
export function partsOf(pages, marks, official, printed, isPicture, isFree) {
  const questions = sortMarks(marks).filter((m) => m.kind === 'question');
  return questions.length ? fitParts(questions, cutQuestions(pages, marks).map((q) => partByWords(q.words)), official, { printed, unsure: isPicture, isFree }) : official;
}

// The rows of an exam whose parts come back, or null, see key-rows.js.
export const rowsOfPaper = (pages, marks, parts) => examRows(sortMarks(marks).filter((m) => m.kind === 'question'), parts, cutQuestions(pages, marks).map((q) => q.words));

// The questions of a key get the place they have in such an exam. What is not in the exam is no question here.
function placeByRows(pages, marks, rows) {
  const words = cutQuestions(pages, marks).map((q) => q.words);
  const own = rowsOf(marks.filter((m) => m.kind === 'question').map((mark, i) => ({ n: mark.n, section: mark.section, start: startOf(words[i]), mark })));
  matchRows(own, rows).forEach((row, i) => own[i].items.forEach(({ mark, n }) => {
    const q = row?.items.get(n);
    Object.assign(mark, q ? { part: PART_ORDER.indexOf(q.part), place: q.at, isFixed: true } : { kind: 'end', isSection: true });
  }));
}

// Single questions as they stand in the key, for answers that could not be read. A question whose start was not found is shown with the one before it, but only when nothing else can be meant:
// a question far from its neighbors is not there at all, and the picture of another one would be taken for its answer.
function questionIn(pages, marks, parts) {
  const found = marks.filter((m) => m.kind === 'question');
  const { places } = planParts(found, parts);
  return (name) => {
    const [part, n] = [PART_ORDER.indexOf(name.split('-')[0]), Number(name.split('-')[1])];
    const next = places.findIndex((x) => x.part > part || (x.part === part && x.n > n));
    const at = (next < 0 ? places.length : next) - 1;
    if (at < 0) return [];
    const isThere = places[at].part === part && places[at].n === n;
    const mark = found[at];
    if (!isThere && (places[at].part !== part || n - places[at].n > NEIGHBORS)) return [];
    const end = (isThere ? marks.slice(marks.indexOf(mark) + 1).find((m) => !m.isSolution) : found[at + 1]) || endOf(pages);
    return end.page - mark.page > 2 ? [] : cutBetween(pages, mark, end).strips;
  };
}

// The key is the exam with something written on it: the questions of the exam, where they stand on the key. What else closes a question there, such as "Lời giải", stays.
// Words like "Hết" do not: the solution of the last question often goes on below them.
function marksOfExam(exam, pages, marks, parts) {
  const questions = exam.marks.filter((m) => m.kind === 'question');
  const { places } = planParts(questions, parts);
  const own = exam.marks.flatMap((m) => {
    const head = exam.over.headOf(m);
    const isHeading = m.kind !== 'question' && head && PART.test(head.line.text);
    const at = head && (m.kind === 'question' || isHeading) && exam.over.spot(head);
    if (!at) return [];
    const place = { page: at.page, y: gapAbove({ y: at.y, height: at.h }, pages[at.page]) };
    if (isHeading) return [{ ...place, kind: 'end', isSection: true }];
    const { part, n } = places[questions.indexOf(m)];
    return [{ ...place, kind: 'question', n: m.n, part, place: n, isFixed: true }];
  });
  const last = own.at(-1);
  // Pages that come after the last question are not its solution.
  if (last && last.page < pages.length - 1) own.push({ page: last.page, y: pages[last.page].canvas.height, kind: 'end', isSection: true });
  return sortMarks([...own, ...marks.filter((m) => m.kind !== 'question' && m.isSolution)]);
}

// The part of the key that holds the answers of one part of the exam, for when a question is not there by itself: from the heading of the part, or of the whole key, to the first solution.
function areaIn(pages, marks) {
  const areas = new Map();
  const isHeading = (text) => PART.test(text) || KEY_PART.test(text) || KEY_HEAD.test(text);
  const rows = pages.flatMap((p, page) => p.lines.filter((line) => !line.isShare).map((line) => ({ line, page })));
  const cut = (at) => {
    const from = rows[at];
    const next = rows.slice(at + 1).find((r, i) => i > 0 && isHeading(r.line.text));
    const start = { page: from.page, y: gapAbove(from.line, pages[from.page]) };
    const after = (m) => m.page > start.page || (m.page === start.page && m.y > start.y + from.line.height * 2);
    const ends = [next && { page: next.page, y: gapAbove(next.line, pages[next.page]) }, marks.find((m) => m.kind === 'question' && after(m)), { page: start.page, y: pages[start.page].canvas.height }].filter(Boolean);
    const end = ends.sort((a, b) => a.page - b.page || a.y - b.y)[0];
    return cutBetween(pages, start, end).strips;
  };
  return (name) => {
    const part = PART_ORDER.indexOf(name.split('-')[0]);
    if (!rows.length) return pages.length ? cutBetween(pages, { page: 0, y: 0 }, { page: 0, y: pages[0].canvas.height }).strips : [];
    if (areas.has(part)) return areas.get(part);
    const own = rows.findIndex(({ line }) => indexIn(line.text) === part || partByHeading(line.text) === PART_ORDER[part]);
    const head = rows.findIndex(({ line }) => KEY_HEAD.test(line.text));
    areas.set(part, cut(Math.max(0, own >= 0 ? own : head)));
    return areas.get(part);
  };
}

// Gives a function for the picture of one answer: its cells in the table and its solution, or all answers of its part when it is not found by itself.
// solutionOf(name), areaOf(name): pieces of the pages. It takes the name, the places of the answer (see answer-reader.js), and brief: only the cells. null when there is nothing to show.
function proofIn(solutionOf, areaOf) {
  let large = {};        // the last page that was drawn larger
  const enlarged = async (sheet) => {
    if (large.sheet !== sheet) {
      if (large.canvas) large.canvas.width = 0;
      large = { sheet, canvas: await sheet.enlarge(PROOF_ZOOM) };
    }
    return large.canvas;
  };
  return async (name, boxes = [], brief = false) => {
    const strips = [];
    const solution = brief ? [] : await solutionOf(name);
    const cells = solution.length ? boxes.filter((b) => !b.isInside) : boxes;
    for (const sheet of new Set(cells.map((b) => b.sheet))) {
      const own = cells.filter((b) => b.sheet === sheet).map((b) => closed(b)).filter((b) => b.x1 - b.x0 > 8);     // not an empty place
      const canvas = !own.length ? null : sheet.enlarge ? joinBoxes(await enlarged(sheet), own, PROOF_ZOOM) : joinBoxes(sheet.canvas, own);
      if (canvas) strips.push({ canvas, left: 0, width: canvas.width, from: 0, to: canvas.height });
    }
    if (brief) return drawStrips(strips, true);
    strips.push(...solution);
    return drawStrips(strips.length ? strips : areaOf(name), true);
  };
}

// The same for an exam with the answer under each question: what stands between the question and the next one.
export function proofInside(pages, marks, parts) {
  const sorted = sortMarks([...marks]);
  const own = byName(sorted, parts);
  const under = (name) => {
    const at = sorted.indexOf(own.get(name));
    const start = at < 0 ? null : sorted[at + 1];
    if (start?.kind !== 'end' || !start.isSolution) return [];
    return cutBetween(pages, start, sorted.slice(at + 2).find((m) => m.kind === 'question' || m.isSection) || endOf(pages)).strips;
  };
  return proofIn(under, () => []);
}

// Reads an answer that is a picture in the file: { value, isTyped }, or null. isTyped: a formula that says what it shows. Any other picture counts only when it reads the same in two sizes.
export async function readBox(place, part) {
  const { sheet, x0, x1, y0, y1 } = closed(place);
  const typed = (sheet.formulas || []).filter((f) => f.x < x1 && f.x + f.w > x0 && f.y > y0 && f.y - f.h / 2 < y1).map((f) => f.str.replace(/[.;°]$/, ''));
  if (typed.length === 1 && (part === 'choice' ? /^[A-D]$/ : /^[-−–]?\d+(?:[.,]\d+)?%?$/).test(typed[0])) return { value: typed[0], isTyped: true };
  const box = { x0: Math.max(0, x0 + 2), x1: Math.min(sheet.canvas.width, x1 - 2, x0 + 260), y0: Math.max(0, y0 + 2), y1: Math.min(sheet.canvas.height, y1 - 2) };
  if (box.x1 - box.x0 < 6 || box.y1 - box.y0 < 6) return null;
  const drawn = async (zoom) => {
    if (sheet.enlarge) return sheet.enlarge(zoom, box);
    const { canvas, ctx } = newCanvas((box.x1 - box.x0) * zoom, (box.y1 - box.y0) * zoom);
    ctx.drawImage(sheet.canvas, box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0, 0, 0, canvas.width, canvas.height);
    return canvas;
  };
  const first = await readPrinted(await drawn(3), part);
  return first !== null && first === await readPrinted(await drawn(4), part) ? { value: first, isTyped: false } : null;
}

// A picture that was drawn before, to be drawn again beside others.
async function stripFrom(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const { canvas, ctx } = newCanvas(image.naturalWidth, image.naturalHeight);
  ctx.drawImage(image, 0, 0);
  return { canvas, left: 0, width: canvas.width, from: 0, to: canvas.height };
}

// Goes on with the pages of a key after those that were drawn, until every question of the exam was seen.
// first: what readPaper gave. give(pages, marks): gives questions their place in the exam, null when their numbers say it. use(pages, marks, again): called for each turn. again: the name of a question that went on after the last page, here it is as a whole.
async function goOn(file, parts, first, seen, give, use, onProgress) {
  const end = Math.max(0, ...first.text.map((l) => l.page));
  const total = PART_ORDER.reduce((sum, p) => sum + parts[p].count, 0);
  const startsIn = ({ pages, marks }) => marks.filter((m) => m.kind === 'question').map((m) => ({ mark: { ...m }, page: pages[m.page].page }));
  let now = first;
  let starts = first.starts || startsIn(first);        // the questions so far as they were read
  const names = new Set(byName(sortMarks(first.marks), parts).keys());
  while (!now.closed && now.pages.length && now.pages.at(-1).page < end) {
    const { pages, marks } = now;
    const at = pages.at(-1).page;
    const isAll = names.size >= total;
    const last = marks.findLast((m) => m.kind === 'question' || m.isSection);
    const isOpen = last?.kind === 'question' && last.page > 0;
    if (isAll && !isOpen) break;
    const again = isOpen ? [...byName(marks, parts)].find(([, m]) => m === last)?.[0] : null;
    const from = isOpen ? pages[last.page].page : at + 1;
    const turn = await readPaper(file, parts, (i) => onProgress(Math.max(at, from + i - 1), end, true), { asKey: true, doc: first.doc, seen, from, to: Math.min(end, at + (isAll ? 1 : TURN)), after: isOpen ? pages[last.page].before : now.after });
    if (now !== first) freePages(pages);
    sortMarks(turn.marks);
    starts = starts.filter((s) => s.page < from);
    const own = startsIn(turn);
    if (give) give(turn.pages, turn.marks);
    else {
      const { places } = planParts([...starts, ...own].map((s) => s.mark), parts);
      turn.marks.filter((m) => m.kind === 'question').forEach((m, i) => { const { part, n } = places[starts.length + i]; Object.assign(m, { part, place: n, isFixed: true }); });
    }
    starts.push(...own);
    byName(turn.marks, parts).forEach((_, name) => names.add(name));
    use(turn.pages, turn.marks, again);
    now = turn;
    if (isAll) break;
  }
  if (now !== first) freePages(now.pages);
}

// The answers of one exam: their text, and the options marked in color or underlined.
// sheet: { pages, marks, rows } of the exam it belongs to, rows as rowsOfPaper gives them. For a saved exam { open, rows }: open gives its paper, or null when its file is gone. That takes a while, so it is called only when it is needed.
// number: which exam it is, for a key that serves several. rest: the key stands at the end of the exam file itself, see readPaper.
// proofOf: see proofIn. It works until close() is called, and so does readBox for the places in this key.
export async function readKeyFile(file, official, onProgress, sheet = null, number = null, rest = null, seen = null) {
  const isShared = !rest && number && !Array.isArray(file) && hasExams((await readTextPages(file)).flat(), number);
  const read = await readPaper(file, official, onProgress, { asKey: true, seen, ...(isShared && { number }), ...rest });
  const { pages, text, blind, isPicture, close } = read;
  let { marks, parts } = read;
  sortMarks(marks);
  const hasLater = text.some((l) => indexIn(l.text) > 2 && !isEssayHead(l.text));
  const paper = !sheet?.open ? sheet : isPicture || hasLater ? await sheet.open() : null;
  const rows = paper?.rows || sheet?.rows || null;
  const exam = paper && { pages: paper.pages, marks: sortMarks([...paper.marks]) };
  if (exam && isPicture) exam.over = layOver(exam, pages);
  // Questions from several papers go by their printed numbers.
  const printed = exam?.marks.some((m) => m.place) && new Map(exam.marks.filter((m) => m.kind === 'question').map((m) => [m.n, m]));
  const give = rows ? (p, all) => placeByRows(p, all, rows)
    : printed ? (_, all) => all.filter((m) => m.kind === 'question').forEach((m) => Object.assign(m, { part: printed.get(m.n)?.part ?? 0, place: printed.get(m.n)?.place ?? m.n, isFixed: true })) : null;
  if (exam?.over) [marks, parts] = [marksOfExam(exam, pages, marks, official), official];
  else if (give) { give(pages, marks); if (rows) parts = official; }

  let hand = null;
  try { if (isPicture) hand = await readHandMarks(pages, marks, parts, exam); } catch (error) { console.warn('Handwriting not read:', error); }
  let strips = new Map();
  if (!isPicture) wipeRepeats(pages);
  try { strips = cutSolutions(pages, marks, parts, isPicture, exam); } catch (error) { console.warn('Solutions not cut:', error); }
  const solutions = drawAll(strips);
  const marked = takeMarkedOptions(pages, marks, parts, isPicture, exam, true);
  const questionOf = questionIn(pages, marks, parts);
  const late = new Map();        // the answers on later pages, as pictures
  const take = (ownPages, ownMarks, again) => {
    wipeRepeats(ownPages, pages);
    const own = cutSolutions(ownPages, ownMarks, parts, false, exam);
    const pieceOf = questionIn(ownPages, ownMarks, parts);
    for (const name of byName(ownMarks, parts).keys()) {
      if (name !== again && (solutions.has(name) || late.has(name))) continue;
      const picture = drawStrips(own.get(name) || pieceOf(name), true);
      if (picture) late.set(name, picture);
      if (picture && own.has(name)) solutions.set(name, picture);
    }
    const more = takeMarkedOptions(ownPages, ownMarks, parts, false, exam, true);
    for (const part of ['choice', 'truefalse']) more[part].forEach((value, i) => { if (value) marked[part][i] ??= value; });
  };
  if (!isPicture && !isShared && !rest?.stop && !rest?.number) try { await goOn(file, parts, { ...read, marks }, seen, give, take, onProgress); } catch (error) { console.warn('Later pages not read:', error); }
  const pieceOf = async (name) => (late.has(name) ? [await stripFrom(late.get(name))] : strips.get(name) || questionOf(name));
  return { text, rows, blind, isPicture, numbers: pages.map((p) => p.page), marked: [...marked.choice, ...marked.truefalse].some(Boolean) ? marked : null, hand, solutions, proofOf: proofIn(pieceOf, areaIn(pages, marks)), close: () => { close(); freePages(pages); } };
}

// The solutions as pictures.
export const drawAll = (strips) => new Map([...strips].map(([name, list]) => [name, drawStrips(list, true)]));

export const sortMarks = (marks) => marks.sort((a, b) => a.page - b.page || a.y - b.y);

const PAD = 6;       // room around a piece. Where the line of a neighbor begins sooner, the rest of it is drawn white: above, below.
function padded(ink, from, to) {
  let [top, bottom] = [from, to];
  while (top > 0 && from - top < PAD && !ink[top - 1]) top--;
  while (bottom < ink.length && bottom - to < PAD && !ink[bottom]) bottom++;
  return { from: top, to: bottom, above: PAD - from + top, below: PAD - bottom + to };
}

// The printed rows between two others
function trimmed(ink, from, to) {
  while (from < to && !ink[from]) from++;
  while (to > from && !ink[to - 1]) to--;
  return [from, to];
}
const LEAST = 6;     // rows; less is a stray dot
// The printed part of a page between two rows, to be drawn. null when there is none.
export function stripOf({ canvas, ink, notes = ink }, start, end, left, width) {
  const [from, to] = trimmed(notes, start, end);
  return to - from > LEAST ? { canvas, left, width, ...padded(notes, from, to) } : null;
}

// What stands between two marks, across pages if needed: the parts of the pages, their words, and the last line. under: how much comes below that line, counted in lines.
function cutBetween(pages, start, end) {
  const left = Math.min(...pages.map((p) => p.wide?.[0] ?? p.left));
  const right = Math.max(...pages.map((p) => p.wide?.[1] ?? p.right));
  const strips = [];
  let words = '';
  let last = null;
  for (let p = start.page; p <= end.page; p++) {
    const { canvas, ink, lines } = pages[p];
    const from = p === start.page ? Math.round(start.y) : 0;
    const until = p === end.page ? Math.round(end.y) : canvas.height;
    const own = lines.filter((l) => l.y > from && l.y <= until);
    words += ` ${own.map((l) => l.text).join(' ')}`;
    const strip = stripOf(pages[p], from, until, left, Math.min(right, canvas.width) - left);
    if (!strip) continue;
    strips.push(strip);
    const [, to] = trimmed(ink, from, until);
    const line = own.findLast((l) => l.y - l.height * 0.5 < to && /\p{L}{2}/u.test(l.text));
    if (line || last) last = line ? { text: line.text, under: (to - line.y) / line.height } : { ...last, under: Infinity };
  }
  return { strips, words: words.trim(), last };
}

const endOf = (pages) => ({ page: pages.length - 1, y: pages.at(-1).canvas.height });

// One piece per question: from its mark to the next one.
export function cutQuestions(pages, marks) {
  return sortMarks([...marks]).flatMap((mark, i, all) => (mark.kind === 'question' ? [cutBetween(pages, mark, all[i + 1] || endOf(pages))] : []));
}

// The lines of each question and of everything under it, up to the next one. text: as readPaper gives it.
export function linesUnder(pages, marks, text) {
  const edges = sortMarks([...marks]).filter((m) => m.kind === 'question' || m.isSection);
  const isAfter = (line, m) => { const page = pages.indexOf(line.sheet); return page > m.page || (page === m.page && line.y > m.y); };
  return edges.flatMap((m, i) => (m.kind === 'question' ? [text.filter((l) => l.sheet && isAfter(l, m) && !(edges[i + 1] && isAfter(l, edges[i + 1])))] : []));
}

// Parts of pages one below the other
export function stack(strips, scale = 1) {
  const { canvas, ctx } = newCanvas(Math.max(...strips.map((s) => s.width)) * scale, strips.reduce((sum, s) => sum + (s.above || 0) + s.to - s.from + (s.below || 0), 0) * scale);
  let y = 0;
  for (const s of strips) {
    const height = (s.to - s.from) * scale;
    y += (s.above || 0) * scale;
    ctx.drawImage(s.canvas, s.left, s.from, s.width, s.to - s.from, 0, y, s.width * scale, height);
    y += height + (s.below || 0) * scale;
  }
  return canvas;
}

// small: for solutions, which are only looked at. WebP is about half the size, but not every browser can write it.
export function drawStrips(strips, small = false) {
  if (!strips.length) return null;
  const canvas = stack(strips, small ? Math.min(1, SOLUTION_WIDTH / Math.max(...strips.map((s) => s.width))) : 1);
  const webp = small ? canvas.toDataURL('image/webp', 0.6) : '';
  const picture = webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', small ? 0.6 : 0.82);
  canvas.width = 0;
  return picture;
}

// How much is written with a pen between the edges of the text, counted in squares of the height of the print, so it does not depend on the size of the page.
function penInk(strips, height, pages) {
  let n = 0;
  const [left, right] = [Math.min(...pages.map((p) => p.left)), Math.max(...pages.map((p) => p.right))];
  for (const s of strips) {
    const { data } = s.canvas.getContext('2d').getImageData(left, s.from, Math.min(right, s.canvas.width) - left, s.to - s.from);
    for (let i = 0; i < data.length; i += 4) if (isPen(data[i], data[i + 1], data[i + 2])) n += 1;
  }
  return n / (height * height);
}

const printHeight = (pages) => { const all = pages.flatMap((p) => p.lines.map((l) => l.height)).filter((h) => h > 8).sort((a, b) => a - b); return all[Math.floor(all.length / 2)] || 20; };
const NOTES = { choice: 2.5, truefalse: 6, short: 4 };     // more ink than the ring, the four Đ/S or the number alone

// A key often repeats the question and only marks the answer: the options are there, or nearly all words are those of the exam.
function isQuestionAgain(words, there, exam) {
  const verdicts = words.match(/(^|[^\p{L}])(đúng|sai)(?!\p{L})/giu)?.length || 0;
  if (verdicts < 3 && /(^|\s)a\s*[.)].*\sb\s*[.)].*\sc\s*[.)]/i.test(words)) return true;
  if (!there || /^câu\s*\d+\s*[.:)]\s*[A-D]\s*[.:)]/i.test(words)) return false;     // "Câu 18. B. Vì …" is a solution
  const known = new Set(cutQuestions(exam.pages, exam.marks)[exam.marks.filter((m) => m.kind === 'question').indexOf(there)].words.toLowerCase().split(/\s+/));
  const all = words.toLowerCase().split(/\s+/);
  return all.filter((w) => known.has(w)).length > all.length * 0.7;
}

// The solution of each question as a picture: what stands under "Lời giải", or the whole question when somebody solved it by hand on the paper.
// name of the question -> pieces of the pages. Questions with nothing but the answer are left out.
export function cutSolutions(pages, marks, parts, isPicture, exam = null) {
  const out = new Map();
  if (!pages.length) return out;
  const sorted = sortMarks([...marks]);
  const printed = exam && byName(exam.marks, parts);
  const [size, examSize] = [printHeight(pages), exam && printHeight(exam.pages)];
  for (const [name, mark] of byName(sorted, parts)) {
    const at = sorted.indexOf(mark);
    const end = sorted.slice(at + 1).find((m, i, rest) => m.kind === 'question' || m.isSection || (m.kind === 'end' && !m.isSolution && (rest[i - 1]?.isSolution || i > 0))) || endOf(pages);
    let start = null;
    for (let p = mark.page; p <= end.page && !start; p++) {
      const line = pages[p].lines.find((l) => (p > mark.page || l.y > mark.y) && (p < end.page || l.y <= end.y) && SOLVE.test(l.text) && !KEY_PART.test(l.text));
      if (line) start = { page: p, y: gapAbove(line, pages[p]) };
    }
    if (start) {
      const { strips, words } = cutBetween(pages, start, end);
      if (words.replace(SOLVE, '').replace(SOLVE, '').replace(/[^\p{L}\d]/gu, '').length > 12) out.set(name, strips);
      continue;
    }
    const { strips, words } = cutBetween(pages, mark, end);
    if (isPicture) {
      const there = printed?.get(name);
      const before = there ? penInk(cutQuestions(exam.pages, exam.marks)[exam.marks.filter((m) => m.kind === 'question').indexOf(there)].strips, examSize, exam.pages) : 0;
      const ink = penInk(strips, size, pages);
      const enough = NOTES[name.split('-')[0]];
      // A figure in color hides how much was written, so such a question is kept.
      if (ink > enough && (ink - before > enough || before > enough * 2)) out.set(name, strips);
    } else if (words.length > 40 && !isQuestionAgain(words, printed?.get(name), exam)) out.set(name, strips);     // a file with solutions only
  }
  return out;
}
