// Turns a PDF or photos into page canvases, and finds where each question starts when the PDF has real text.
import { PART_ORDER } from './exam-format.js';
import { findMissed } from './paper-parts.js';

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

function linesOf(content, viewport, scale) {
  const lines = [];
  for (const item of content.items) {
    if (!item.str?.trim()) continue;
    const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
    const height = Math.hypot(item.transform[2], item.transform[3]) * scale;
    let line = lines.find((l) => Math.abs(l.y - y) < 5);
    if (!line) lines.push(line = { y, height: 0, items: [] });
    line.items.push({ x, str: item.str, w: item.width * scale, h: height });
    line.height = Math.max(line.height, height);
  }
  return lines.sort((a, b) => a.y - b.y).map((l) => ({
    y: l.y, height: l.height, items: l.items.sort((a, b) => a.x - b.x),
    text: l.items.map((i) => i.str).join(' ').normalize('NFC').replace(/\s+/g, ' ').replace(/^c â u/i, 'Câu').trim(),
  }));
}

// Moves up from the line to the first clear gap, so a tall fraction on the first line is not cut.
function gapAbove(line, ink) {
  let y = Math.round(line.y - line.height * 0.6);
  const stop = Math.max(0, y - 90);
  let clear = 0;
  for (; y > stop; y--) {
    clear = ink[y] ? 0 : clear + 1;
    if (clear === 4) return y;
  }
  return Math.max(0, Math.round(line.y - line.height * 1.3));
}

async function openPdf(file) {
  const lib = await loadPdfJs();
  return lib.getDocument({
    data: await file.arrayBuffer(), isEvalSupported: false,
    cMapUrl: `${PDFJS}cmaps/`, cMapPacked: true, standardFontDataUrl: `${PDFJS}standard_fonts/`,
  }).promise;
}

async function readLines(page) {
  const scale = PAGE_WIDTH / page.getViewport({ scale: 1 }).width;
  const viewport = page.getViewport({ scale });
  return { viewport, lines: linesOf(await page.getTextContent(), viewport, scale) };
}

// The text of a separate answer file.
export async function readPdfLines(file) {
  const doc = await openPdf(file);
  const all = [];
  try {
    for (let n = 1; n <= Math.min(doc.numPages, MAX_TEXT_PAGES); n++) all.push(...(await readLines(await doc.getPage(n))).lines);
  } finally { doc.destroy(); }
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
    marks.push({ page, y: gapAbove(line, pages[page].ink), kind: 'question', n: hit.n, part: hit.part });
  }
}

// parts: the official parts of the subject. Pages are drawn until all questions are found and closed; later pages are only read.
export async function readPdf(file, parts, onProgress = () => {}) {
  const wanted = PART_ORDER.reduce((sum, p) => sum + parts[p].count, 0);
  let part;
  const doc = await openPdf(file);
  const text = [];
  const pages = [];
  const marks = [];
  let found = 0;
  let closed = false;
  try {
    const total = Math.min(doc.numPages, MAX_TEXT_PAGES);
    for (let n = 1; n <= total; n++) {
      onProgress(n, total);
      const page = await doc.getPage(n);
      const { viewport, lines } = await readLines(page);
      text.push(...lines);
      if (closed || n > MAX_PAGES) continue;
      const { canvas, ctx } = newCanvas(viewport.width, viewport.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      const printed = inkRows(ctx, canvas.width, canvas.height);
      const { ink } = printed;
      pages.push({ canvas, ...printed, lines });
      for (const line of lines) {
        const heading = PART.exec(line.text)?.[1].toLowerCase();
        if (heading) part = Math.max(part ?? 0, (Number(heading) || heading.length) - 1);
        const isQuestion = QUESTION.test(line.text);
        if (!isQuestion && !(END.test(line.text) && found && marks.at(-1)?.kind === 'question')) continue;
        if (isQuestion && found === wanted) {
          if (marks.at(-1).kind === 'question') marks.push({ page: pages.length - 1, y: gapAbove(line, ink), kind: 'end' });
          closed = true;
          break;
        }
        marks.push({ page: pages.length - 1, y: gapAbove(line, ink), kind: isQuestion ? 'question' : 'end', ...(isQuestion && { n: Number(QUESTION.exec(line.text)[1]), part }) });
        if (isQuestion) found += 1;
        else if (found === wanted || (PAPER_END.test(line.text) && found >= wanted * 0.6)) { closed = true; break; }
      }
    }
  } finally { doc.destroy(); }
  addMissed(pages, marks, parts);
  return { pages, marks, text, cutShort: doc.numPages > MAX_PAGES && !closed };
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
