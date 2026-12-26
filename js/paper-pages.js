// Turns a PDF, a Word file or photos into page canvases, and finds where each question starts when the file has real text.
import { PART_ORDER } from './exam-format.js';
import { readHandMarks } from './hand-marks.js';
import { takeMarkedOptions } from './marked-options.js';
import { findMissed } from './paper-parts.js';
import { findRings } from './pen-marks.js';
import { readLines, stopReading, whiten } from './photo-text.js';
import { openPhoto } from './photo.js';
import { openWord } from './word-file.js';

// The legacy build also runs on phones that are a few years old.
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/';
const PAGE_WIDTH = 1200;
const SHARP_WIDTH = 1700;   // for reading the text in a scan
const PHOTO_SIDE = 2400;
const KEY_WIDTH = 1000;     // enough to see which option is marked in an answer file
const MAX_PAGES = 24;       // drawn as pictures
const MAX_TEXT_PAGES = 90;  // read for the answer key

const QUESTION = /^c[âa]u\s*(\d{1,2})(?!\d)\s*[.:)\]([]/i;
const END = /^(lời giải|hướng dẫn giải|bảng đáp án|đáp án|đáp số|<?\s*key\s*=|phần\s+(?:i{1,3}|iv|[1-4])\b|[-–—_.\s]*hết[-–—_.\s]*$)/i;

const PART = /^ph[ầa]n\s+(i{1,3}|[123])(?![\p{L}\d])/iu;
// How many questions a part has, as printed under its heading.
const COUNT = /từ\s+câu\s+(\d{1,2})\s+đến\s+(?:câu\s+)?(\d{1,2})(?!\d)/iu;
const PAPER_END = /^[-–—_.\s]*hết[-–—_.\s]*$/i;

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

// A PDF cuts words into pieces ("Câu 1" + "0."), so a space goes in only where the paper shows a gap.
const joinPieces = (items) => items.map((piece, i) => {
  const before = items[i - 1];
  const gap = before && (before.w === undefined || piece.x - before.x - before.w > 0.13 * Math.min(piece.h || 20, before.h || 20));
  return (gap ? ' ' : '') + piece.str;
}).join('');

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
    text: joinPieces(l.items).normalize('NFC').replace(/\s+/g, ' ').replace(/^c â u/i, 'Câu').trim(),
  }));
}

// Moves up from the line to the first clear gap, so a tall fraction on the first line is not cut.
// It never goes past the text line above: on tightly set pages that line belongs to the question before.
export function gapAbove(line, { ink, lines }) {
  const start = Math.round(line.y - line.height * 0.6);
  const above = lines.filter((l) => l.y < line.y - line.height * 1.05 && l.text.length > 3).at(-1);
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

async function openPdf(file, width) {
  const lib = await loadPdfJs();
  const doc = await lib.getDocument({
    data: await file.arrayBuffer(), isEvalSupported: false,
    cMapUrl: `${PDFJS}cmaps/`, cMapPacked: true, standardFontDataUrl: `${PDFJS}standard_fonts/`,
  }).promise;
  return {
    count: doc.numPages,
    unread: 0,
    async page(n) {
      const page = await doc.getPage(n);
      const scale = width / page.getViewport({ scale: 1 }).width;
      const viewport = page.getViewport({ scale });
      const items = (await page.getTextContent()).items.filter((i) => i.str?.trim()).map((i) => {
        const [x, y] = viewport.convertToViewportPoint(i.transform[4], i.transform[5]);
        return { x, y, str: i.str, w: i.width * scale, h: Math.hypot(i.transform[2], i.transform[3]) * scale };
      });
      return { items, width: viewport.width, height: viewport.height, draw: (ctx) => page.render({ canvasContext: ctx, viewport }).promise,
        async sharp() {
          const big = page.getViewport({ scale: scale * SHARP_WIDTH / width });
          const { canvas, ctx } = newCanvas(big.width, big.height);
          await page.render({ canvasContext: ctx, viewport: big }).promise;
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
    return { items: [], width, height: photo.height * width / photo.width, sharp: () => photo };
  },
  close() {},
});
const openPaper = async (file, width = PAGE_WIDTH) => (Array.isArray(file) ? openPhotos(file, width) : await kindOf(file) === 'word' ? openWord(file, width) : openPdf(file, width));

// Only the text, page by page.
export async function readTextPages(file, onProgress = () => {}) {
  const doc = await openPaper(file);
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

// A photo or a scanned page: finds the text in the picture, and sets the page straight. Without the reader (no network yet) the page stays as it is.
async function readPicture(page, canvas, asKey) {
  const sharp = whiten(await page.sharp());
  const scale = canvas.width / sharp.width;
  const rings = findRings(sharp);
  let found = { lines: [], tilt: 0 };
  let failed = false;
  try { found = await readLines(sharp, asKey, rings); } catch (error) { console.warn('No text reader:', error); failed = true; }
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
  return { lines: lines.sort((a, b) => a.y - b.y), rings: moved, failed };
}

// Adds the questions whose number is missing in the row, when their line can still be found.
function addMissed(pages, marks, parts) {
  const between = (from, to) => pages.flatMap((p, page) => p.lines.filter((l) => {
    const y = l.y - l.height * 0.3;
    return (!from || page > from.page || (page === from.page && y > from.y + l.height * 1.6)) && (!to || page < to.page || (page === to.page && y < to.y));
  }).map((line) => ({ line, page, text: line.text })));
  for (let i = 0; i < 40; i++) {
    const hit = findMissed(sortMarks(marks).filter((m) => m.kind === 'question'), parts, between);
    if (!hit) return;
    const { line, page } = hit.line;
    marks.push({ page, y: gapAbove(line, pages[page]), kind: 'question', n: hit.n, part: hit.part });
  }
}

// Page headers and footers come back on most pages. Without this they end up inside questions that run over two pages.
function wipeRepeats(pages) {
  const seen = new Map();
  const shape = (l) => l.text.replace(/\d+/g, '#');
  for (const p of pages) for (const s of new Set(p.lines.map(shape))) if (s.length > 5 || s === '#') seen.set(s, (seen.get(s) || 0) + 1);
  for (const { canvas, ink, lines } of pages) {
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    for (const l of lines) {
      if (/^(câu|[a-d]\s*[.)])/i.test(l.text) || (seen.get(shape(l)) || 0) < Math.max(2, pages.length * 0.6)) continue;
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

// official: the parts of the subject. The counts printed on the paper come first; the result says which were used.
// Pages are drawn until all questions are found and closed; later pages are only read.
// from, to, tail: the pages of one exam in a file with several, and where the shared key begins. after: { part, found } of the pages read before, when more photos are added. asKey: an answer file, only its marks matter.
export async function readPaper(file, official, onProgress = () => {}, { from = 1, to = Infinity, tail = Infinity, after = null, asKey = false } = {}) {
  const parts = Object.fromEntries(PART_ORDER.map((p) => [p, { ...official[p] }]));
  const wantedNow = () => PART_ORDER.reduce((sum, p) => sum + parts[p].count, 0);
  let wanted = wantedNow();
  let part = after?.part;
  const doc = await openPaper(file, asKey ? KEY_WIDTH : PAGE_WIDTH);
  let blind = false;       // a picture whose text could not be read
  let pictures = 0;
  const text = [];
  const pages = [];
  const marks = [];
  let found = after?.found || 0;
  let closed = false;
  try {
    const total = Math.min(doc.count, MAX_TEXT_PAGES);
    const numbers = Array.from({ length: total }, (_, i) => i + 1).filter((n) => (n >= from && n <= to) || n >= tail);
    for (const [i, n] of numbers.entries()) {
      onProgress(i + 1, numbers.length);
      const page = await doc.page(n);
      let lines = linesOf(page.items);
      const isPicture = !lines.length && !!page.sharp;
      if (!isPicture) text.push(...lines);
      if ((closed && !(isPicture && asKey)) || i >= MAX_PAGES || n > to) continue;
      const { canvas, ctx } = newCanvas(page.width, page.height);
      let rings = null;
      if (!isPicture && (!asKey || lines.some((l) => /(^|\s)[A-Da-d]\s*[.)]/.test(l.text)))) await page.draw(ctx);
      if (isPicture) {
        pictures += 1;
        const read = await readPicture(page, canvas, asKey);
        ({ lines, rings } = read);
        blind ||= read.failed;
        text.push(...lines);
      }
      const printed = inkRows(ctx, canvas.width, canvas.height, ...(isPicture ? textColumns(lines, canvas.width) : []));
      const sheet = { canvas, ...printed, lines, rings };
      pages.push(sheet);
      for (const [at, line] of lines.entries()) {
        const heading = PART.exec(line.text)?.[1].toLowerCase();
        if (heading) part = Math.max(part ?? 0, (Number(heading) || heading.length) - 1);
        const [, first, last] = (heading && COUNT.exec(`${line.text} ${lines[at + 1]?.text || ''}`)) || [];
        if (last && Number(last) >= Number(first)) { parts[PART_ORDER[part]].count = Number(last) - Number(first) + 1; wanted = wantedNow(); }
        const isQuestion = QUESTION.test(line.text);
        if (!isQuestion && !(END.test(line.text) && found && (marks.at(-1)?.kind ?? 'question') === 'question')) continue;
        if (isQuestion && found === wanted) {
          if ((marks.at(-1)?.kind ?? 'question') === 'question') marks.push({ page: pages.length - 1, y: gapAbove(line, sheet), kind: 'end' });
          closed = true;
          break;
        }
        marks.push({ page: pages.length - 1, y: gapAbove(line, sheet), kind: isQuestion ? 'question' : 'end', ...(isQuestion && { n: Number(QUESTION.exec(line.text)[1]), part }) });
        if (isQuestion) found += 1;
        else if (found === wanted || (PAPER_END.test(line.text) && found >= wanted * 0.6)) { closed = true; break; }
      }
    }
  } finally { doc.close(); if (pictures) stopReading(); }
  addMissed(pages, marks, parts);
  if (!asKey) wipeRepeats(pages);
  return { pages, marks, text, parts, blind, isPicture: pictures > 0, cutShort: Math.min(doc.count, to) - from >= MAX_PAGES && !closed, unread: doc.unread };
}

// A separate answer file: its text, and the options marked in color or underlined.
// sheet: { pages, marks } of the exam it belongs to.
export async function readKeyFile(file, official, onProgress, sheet = null) {
  const { pages, marks, text, parts, blind, isPicture } = await readPaper(file, official, onProgress, { asKey: true });
  sortMarks(marks);
  const exam = sheet && { pages: sheet.pages, marks: sortMarks([...sheet.marks]) };
  let hand = null;
  try { if (isPicture) hand = readHandMarks(pages, marks, parts, exam); } catch (error) { console.warn('Handwriting not read:', error); }
  const marked = takeMarkedOptions(pages, marks, parts, isPicture, exam);
  freePages(pages);
  return { text, blind, isPicture, marked: marked.choice.some(Boolean) ? marked : null, hand };
}

export const sortMarks = (marks) => marks.sort((a, b) => a.page - b.page || a.y - b.y);

// One piece per question: from its mark to the next one, across pages if needed.
export function cutQuestions(pages, marks) {
  const left = Math.min(...pages.map((p) => p.left));
  const right = Math.max(...pages.map((p) => p.right));
  return sortMarks([...marks]).flatMap((mark, i, all) => {
    if (mark.kind !== 'question') return [];
    const next = all[i + 1] || { page: pages.length - 1, y: pages.at(-1).canvas.height };
    const strips = [];
    let words = '';
    for (let p = mark.page; p <= next.page; p++) {
      const { canvas, ink, lines } = pages[p];
      let from = p === mark.page ? Math.round(mark.y) : 0;
      let to = p === next.page ? Math.round(next.y) : canvas.height;
      words += ` ${lines.filter((l) => l.y > from && l.y <= to).map((l) => l.text).join(' ')}`;
      while (from < to && !ink[from]) from++;
      while (to > from && !ink[to - 1]) to--;
      if (to - from > 6) strips.push({ canvas, left, width: Math.min(right, canvas.width) - left, from: Math.max(0, from - 6), to: Math.min(canvas.height, to + 6) });
    }
    return [{ strips, words: words.trim() }];
  });
}

export function drawStrips(strips) {
  if (!strips.length) return null;
  const width = Math.max(...strips.map((s) => s.width));
  const { canvas, ctx } = newCanvas(width, strips.reduce((sum, s) => sum + s.to - s.from, 0));
  let y = 0;
  for (const s of strips) {
    ctx.drawImage(s.canvas, s.left, s.from, s.width, s.to - s.from, 0, y, s.width, s.to - s.from);
    y += s.to - s.from;
  }
  return canvas.toDataURL('image/jpeg', 0.82);
}
