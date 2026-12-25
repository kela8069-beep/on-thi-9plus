// Turns a PDF, a Word file or photos into page canvases, and finds where each question starts when the file has real text.
import { PART_ORDER } from './exam-format.js';
import { findMissed } from './paper-parts.js';
import { openWord } from './word-file.js';

const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/';
const PAGE_WIDTH = 1200;
const MAX_PAGES = 24;       // drawn as pictures
const MAX_TEXT_PAGES = 90;  // read for the answer key

const QUESTION = /^c[âa]u\s*(\d{1,2})(?!\d)\s*[.:)\]([]/i;
const END = /^(lời giải|hướng dẫn giải|bảng đáp án|đáp án|phần\s+(?:i{1,3}|[123])\b|[-–—_.\s]*hết[-–—_.\s]*$)/i;

const PART = /^ph[ầa]n\s+(i{1,3}|[123])(?![\p{L}\d])/iu;
const PAPER_END = /^[-–—_.\s]*hết[-–—_.\s]*$/i;

let loading;
function loadPdfJs() {
  loading ||= import(`${PDFJS}build/pdf.min.mjs`).then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = `${PDFJS}build/pdf.worker.min.mjs`;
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
function inkRows(ctx, width, height) {
  const { data } = ctx.getImageData(0, 0, width, height);
  const rows = new Uint8Array(height);
  let left = width;
  let right = 0;
  const dark = (x, y) => { const i = (y * width + x) * 4; return data[i] + data[i + 1] + data[i + 2] < 540; };
  for (let y = 0; y < height; y++) {
    let x = 0;
    while (x < width && !dark(x, y)) x += 2;
    if (x >= width) continue;
    rows[y] = 1;
    left = Math.min(left, x);
    let end = width - 1;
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

async function openPdf(file) {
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
      const scale = PAGE_WIDTH / page.getViewport({ scale: 1 }).width;
      const viewport = page.getViewport({ scale });
      const items = (await page.getTextContent()).items.filter((i) => i.str?.trim()).map((i) => {
        const [x, y] = viewport.convertToViewportPoint(i.transform[4], i.transform[5]);
        return { x, y, str: i.str, w: i.width * scale, h: Math.hypot(i.transform[2], i.transform[3]) * scale };
      });
      return { items, width: viewport.width, height: viewport.height, draw: (ctx) => page.render({ canvasContext: ctx, viewport }).promise };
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
const openPaper = async (file) => (await kindOf(file) === 'word' ? openWord(file, PAGE_WIDTH) : openPdf(file));

// The text of a separate answer file.
export async function readAnswerLines(file, onProgress = () => {}) {
  const doc = await openPaper(file);
  const all = [];
  try {
    const total = Math.min(doc.count, MAX_TEXT_PAGES);
    for (let n = 1; n <= total; n++) {
      onProgress(n, total);
      all.push(...linesOf((await doc.page(n)).items));
    }
  } finally { doc.close(); }
  return all;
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

// parts: the official parts of the subject. Pages are drawn until all questions are found and closed; later pages are only read.
export async function readPaper(file, parts, onProgress = () => {}) {
  const wanted = PART_ORDER.reduce((sum, p) => sum + parts[p].count, 0);
  let part;
  const doc = await openPaper(file);
  const text = [];
  const pages = [];
  const marks = [];
  let found = 0;
  let closed = false;
  try {
    const total = Math.min(doc.count, MAX_TEXT_PAGES);
    for (let n = 1; n <= total; n++) {
      onProgress(n, total);
      const page = await doc.page(n);
      const lines = linesOf(page.items);
      text.push(...lines);
      if (closed || n > MAX_PAGES) continue;
      const { canvas, ctx } = newCanvas(page.width, page.height);
      await page.draw(ctx);
      const printed = inkRows(ctx, canvas.width, canvas.height);
      const sheet = { canvas, ...printed, lines };
      pages.push(sheet);
      for (const line of lines) {
        const heading = PART.exec(line.text)?.[1].toLowerCase();
        if (heading) part = Math.max(part ?? 0, (Number(heading) || heading.length) - 1);
        const isQuestion = QUESTION.test(line.text);
        if (!isQuestion && !(END.test(line.text) && found && marks.at(-1)?.kind === 'question')) continue;
        if (isQuestion && found === wanted) {
          if (marks.at(-1).kind === 'question') marks.push({ page: pages.length - 1, y: gapAbove(line, sheet), kind: 'end' });
          closed = true;
          break;
        }
        marks.push({ page: pages.length - 1, y: gapAbove(line, sheet), kind: isQuestion ? 'question' : 'end', ...(isQuestion && { n: Number(QUESTION.exec(line.text)[1]), part }) });
        if (isQuestion) found += 1;
        else if (found === wanted || (PAPER_END.test(line.text) && found >= wanted * 0.6)) { closed = true; break; }
      }
    }
  } finally { doc.close(); }
  addMissed(pages, marks, parts);
  return { pages, marks, text, cutShort: doc.count > MAX_PAGES && !closed, unread: doc.unread };
}

export async function readPhotos(files) {
  const pages = [];
  for (const file of files) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, PAGE_WIDTH / bitmap.width);
    const { canvas, ctx } = newCanvas(bitmap.width * scale, bitmap.height * scale);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    pages.push({ canvas, ...inkRows(ctx, canvas.width, canvas.height), lines: [] });
  }
  return { pages, marks: [], text: [] };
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
