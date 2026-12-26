// Turns a PDF, a Word file or photos into page canvases, and finds where each question starts when the file has real text.
import { PART_ORDER } from './exam-format.js';
import { readHandMarks } from './hand-marks.js';
import { byName, takeMarkedOptions } from './marked-options.js';
import { examFilter, findMissed, fitParts, hasExams, partByHeading, partByWords, partOfHeading, planParts, sectionOf } from './paper-parts.js';
import { findRings, isPen } from './pen-marks.js';
import { labeller } from './question-lines.js';
import { readLines, stopReading, whiten } from './photo-text.js';
import { openPhoto } from './photo.js';
import { openWord } from './word-file.js';

// The legacy build also runs on phones that are a few years old.
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/';
const PAGE_WIDTH = 1200;
const SHARP_WIDTH = 1700;   // for reading the text in a scan
const PHOTO_SIDE = 2400;
const KEY_WIDTH = 1000;     // enough to see which option is marked in an answer file
const SOLUTION_WIDTH = 900;
const MAX_PAGES = 24;       // drawn as pictures
const MAX_TEXT_PAGES = 90;  // read for the answer key

const QUESTION = /^c[âa]u\s*(\d{1,2})(?!\d)\s*[.:)\]([]/i;
const END = /^(lời giải|hướng dẫn giải|bảng đáp án|đáp án|đáp số|<?\s*key\s*=|phần\s+(?:i{1,3}|iv|[1-4])\b|[-–—_.\s]*hết[-–—_.\s]*$)/i;

const PART = /^ph[ầa]n\s+(i{1,3}|[123])(?![\p{L}\d])/iu;
// "Lời giải Phần III" in a key is the heading of a part, not the solution of the question above it.
const KEY_PART = /^(?:(?:hướng dẫn\s+|lời\s+)?giải|(?:bảng\s+)?đáp án)(?:\s+chi tiết)?\s*[:.–—-]?\s*ph[ầa]n\s+(i{1,3}|[123])(?![\p{L}\d])/iu;
// How many questions a part has, as printed under its heading.
const COUNT = /từ\s+câu\s+(\d{1,2})\s+đến\s+(?:câu\s+)?(\d{1,2})(?!\d)/iu;
const PAPER_END = /^[-–—_.\s]*hết[-–—_.\s]*$/i;
const KEY_HEAD = /^(bảng\s+)?(đáp án|hướng dẫn (giải|chấm)|lời giải)(?!.*[.…_]{4})/i;
const EMPTY_LINE = /^(đáp án|đáp số)\s*[:.]/i;     // the place for the answer under one question, not the key of the paper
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

// Page headers and footers come back on most pages. Without this they end up inside questions that run over two pages.
function wipeRepeats(pages) {
  const seen = new Map();
  // Only lines at the same end of the page count: the last words of a sentence can stand at the bottom of one page and on top of the next.
  const place = (l, { height }) => (l.y < height * 0.09 ? 'top ' : l.y >= height * 0.92 ? 'end ' : '');
  const shape = (l) => l.text.replace(/\d+/g, '#');
  const both = (l, canvas) => place(l, canvas) + shape(l);
  for (const p of pages) for (const s of new Set(p.lines.filter((l) => place(l, p.canvas)).map((l) => both(l, p.canvas)))) if (s.length > 9 || s.slice(4) === '#') seen.set(s, (seen.get(s) || 0) + 1);
  for (const { canvas, ink, lines } of pages) {
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    for (const l of lines) {
      if (/^(câu|[a-d]\s*[.)])/i.test(l.text) || (seen.get(both(l, canvas)) || 0) < Math.max(2, pages.length * 0.6)) continue;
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
// Pages are drawn until all questions are found and closed; later pages are only read.
// from, to, tail: the pages of one exam in a file with several, and where the shared key begins. head, stop: the place, from 0, of the first line of this exam on page "from" and of the next one on page "to", when they are not at the top.
// style: how the questions are marked, see question-lines.js. count: how many there are, when that is known already.
// number: which exam this is in a key for several; without tail the whole file is that key. after: { part, found, n } of the pages read before, n: the last number, when more photos are added. asKey: an answer file, only its marks matter.
export async function readPaper(file, official, onProgress = () => {}, { from = 1, to = Infinity, tail = Infinity, head = null, stop = null, number = null, after = null, asKey = false, style = 'cau', count = 0 } = {}) {
  const parts = Object.fromEntries(PART_ORDER.map((p) => [p, { ...official[p] }]));
  const wantedNow = () => count || PART_ORDER.reduce((sum, p) => sum + parts[p].count, 0);
  let wanted = wantedNow();
  let part = after?.part;
  const doc = await openPaper(file, asKey ? KEY_WIDTH : PAGE_WIDTH);
  let blind = false;       // a picture whose text could not be read
  let pictures = 0;
  const text = [];
  const pages = [];
  const marks = [];
  const printed = {};
  let found = after?.found || 0;
  let lastNumber = after?.n || 0;
  let says = null;         // what the last heading says about its questions
  let isNewPart = false;   // a heading was seen since the last question
  let essay = false;       // inside a part the app does not use
  let closed = false;
  const relabel = labeller(style);
  const isMine = examFilter(number);
  // Where the lines of another exam begin.
  const endAt = (line, sheet) => { if (marks.length) marks.push({ page: pages.length - 1, y: gapAbove(line, sheet), kind: 'end', isSection: true }); };
  try {
    const total = Math.min(doc.count, MAX_TEXT_PAGES);
    const numbers = Array.from({ length: total }, (_, i) => i + 1).filter((n) => (n >= from && n <= to) || n >= tail);
    for (const [i, n] of numbers.entries()) {
      onProgress(i + 1, numbers.length);
      const page = await doc.page(n);
      let lines = linesOf(page.items);
      const isPicture = !lines.length && !!page.sharp;
      if (!isPicture && !asKey && n < tail) lines = relabel(lines);
      let others = [];       // the lines where another exam begins
      if (stop && n === to && lines[stop]) { others = [lines[stop]]; lines = lines.slice(0, stop); }
      if (head && n === from) lines = lines.slice(head);
      if (number && (asKey || n >= tail)) {
        const mine = lines.map(isMine);
        others = lines.filter((_, k) => !mine[k] && (!k || mine[k - 1]));
        lines = lines.filter((_, k) => mine[k]);
        if (!lines.length && !isPicture) {
          if (marks.length && pages.length && !marks.at(-1).isSection) marks.push({ page: pages.length - 1, y: pages.at(-1).canvas.height, kind: 'end', isSection: true });
          continue;
        }
      }
      if (!isPicture) text.push(...lines);
      if ((closed && !(isPicture && asKey)) || pages.length >= MAX_PAGES || n > to) continue;
      const { canvas, ctx } = newCanvas(page.width, page.height);
      let rings = null;
      if (!isPicture && (!asKey || pages.length < 3 || found || lines.some((l) => QUESTION.test(l.text) || /(^|\s)[A-Da-d]\s*[.)]/.test(l.text)))) await page.draw(ctx);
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
        while (others[0]?.y < line.y) endAt(others.shift(), sheet);
        const section = asKey || QUESTION.test(line.text) ? null : sectionOf(line.text);
        if (section && section.kind !== 'essay') essay = false;
        else if (section && found && !essay) { essay = true; marks.push({ page: pages.length - 1, y: gapAbove(line, sheet), kind: 'end' }); }
        if (essay) { if (PAPER_END.test(line.text)) { closed = true; break; } continue; }
        const heading = (PART.exec(line.text) || (asKey && KEY_PART.exec(line.text)))?.[1]?.toLowerCase();
        const before = part;
        // A key goes through the parts twice, once for the table and once for the solutions.
        if (heading) part = Math.max(asKey ? 0 : part ?? 0, partOfHeading((Number(heading) || heading.length) - 1, parts));
        else if (asKey && !found && KEY_HEAD.test(line.text)) part = undefined;
        const under = QUESTION.test(lines[at + 1]?.text) ? '' : lines[at + 1]?.text || '';
        if (heading) says = partByHeading(line.text) || partByHeading(under);
        else if (section) { says = section.kind; part = Math.max(part ?? 0, PART_ORDER.indexOf(says)); }
        if (heading || section) isNewPart = true;
        const [, first, last] = (heading && COUNT.exec(`${line.text} ${under}`)) || [];
        if (last && Number(last) >= Number(first)) { printed[part] = Number(last) - Number(first) + 1; parts[PART_ORDER[part]].count = printed[part]; wanted = wantedNow(); }
        const isQuestion = QUESTION.test(line.text);
        const number = isQuestion && Number(QUESTION.exec(line.text)[1]);
        if (asKey && heading && marks.length) { marks.push({ page: pages.length - 1, y: gapAbove(line, sheet), kind: 'end', isSection: true, ...(part !== before && { after: 'heading' }) }); continue; }
        if (!isQuestion && marks.at(-1)?.isSolution && SOLVED.test(line.text)) { marks.push({ page: pages.length - 1, y: gapAbove(line, sheet), kind: 'end' }); continue; }
        // The numbers start again without a heading: what the last heading said is over.
        if (number === 1 && lastNumber > 1 && !isNewPart && !asKey) says = null;
        if (isQuestion) isNewPart = false;
        if (!isQuestion && !((END.test(line.text) || section) && found && (marks.at(-1)?.kind ?? 'question') === 'question')) continue;
        if (isQuestion && found >= wanted && !(number > lastNumber && number <= lastNumber + 3) && marks.at(-1)?.after !== 'heading') {
          if ((marks.at(-1)?.kind ?? 'question') === 'question') marks.push({ page: pages.length - 1, y: gapAbove(line, sheet), kind: 'end' });
          closed = true;
          break;
        }
        // One heading for all solutions, and the numbers start again: the exam is over. With a heading under each question there are more of them.
        if (number === 1 && !asKey && found >= 5 && marks.at(-1).isKeyHead && marks.filter((m) => m.isKeyHead).length === 1) { closed = true; break; }
        marks.push({ page: pages.length - 1, y: gapAbove(line, sheet), kind: isQuestion ? 'question' : 'end', ...(!isQuestion && SOLVE.test(line.text) && { isSolution: true }), ...(!isQuestion && KEY_HEAD.test(line.text) && { isKeyHead: true }), ...(isQuestion && { n: number, part, ...(says && { says }) }), ...(heading && part !== before && { after: 'heading' }) });
        if (isQuestion) { found += 1; lastNumber = number; }
        else if ((found >= wanted && !marks.at(-1).isSolution && !marks.at(-1).after && !EMPTY_LINE.test(line.text)) || (PAPER_END.test(line.text) && found >= Math.min(5, wanted * 0.6))) { closed = true; break; }
      }
      if (!closed) others.forEach((line) => endAt(line, sheet));
    }
  } finally { doc.close(); if (pictures) stopReading(); }
  addMissed(pages, marks, parts, closed && marks.at(-1)?.kind === 'end' ? marks.at(-1) : null, count);
  if (!asKey) wipeRepeats(pages);
  return { pages, marks, text, parts, printed, blind, isPicture: pictures > 0, cutShort: Math.min(doc.count, to) - from >= MAX_PAGES && !closed, unread: doc.unread };
}

// The parts this paper really has, from what stands in each question. parts, printed: as readPaper gives them.
export function partsOf(pages, marks, parts, printed, isPicture) {
  const questions = sortMarks(marks).filter((m) => m.kind === 'question');
  return questions.length ? fitParts(questions, cutQuestions(pages, marks).map((q) => partByWords(q.words)), parts, { printed, unsure: isPicture }) : parts;
}

// Pictures of single questions in the key, for answers that could not be read. A question whose start was not found is shown with its neighbors.
function pictureIn(pages, marks, parts) {
  const { places } = planParts(marks.filter((m) => m.kind === 'question'), parts);
  const found = marks.filter((m) => m.kind === 'question');
  return (name) => {
    const [part, n] = [PART_ORDER.indexOf(name.split('-')[0]), Number(name.split('-')[1])];
    const next = places.findIndex((x) => x.part > part || (x.part === part && x.n > n));
    const at = (next < 0 ? places.length : next) - 1;
    if (at < 0) return null;
    const isThere = places[at].part === part && places[at].n === n;
    const mark = found[at];
    const end = (isThere ? marks.slice(marks.indexOf(mark) + 1).find((m) => !m.isSolution) : found[at + 1]) || endOf(pages);
    if (end.page - mark.page > 2) return null;
    return drawStrips(cutBetween(pages, mark, end).strips, true);
  };
}

// The part of the key that holds the answers of one part of the exam, for when a question is not there by itself: from the heading of the part, or of the whole key, to the first solution.
function areaIn(pages, marks) {
  const areas = new Map();
  const isHeading = (text) => PART.test(text) || KEY_PART.test(text) || KEY_HEAD.test(text);
  const rows = pages.flatMap((p, page) => p.lines.map((line) => ({ line, page })));
  const cut = (at) => {
    const from = rows[at];
    const next = rows.slice(at + 1).find((r, i) => i > 0 && isHeading(r.line.text));
    const start = { page: from.page, y: gapAbove(from.line, pages[from.page]) };
    const after = (m) => m.page > start.page || (m.page === start.page && m.y > start.y + from.line.height * 2);
    const ends = [next && { page: next.page, y: gapAbove(next.line, pages[next.page]) }, marks.find((m) => m.kind === 'question' && after(m)), { page: start.page, y: pages[start.page].canvas.height }].filter(Boolean);
    const end = ends.sort((a, b) => a.page - b.page || a.y - b.y)[0];
    return drawStrips(cutBetween(pages, start, end).strips, true);
  };
  return (name) => {
    const part = PART_ORDER.indexOf(name.split('-')[0]);
    if (!rows.length) return pages.length ? drawStrips(cutBetween(pages, { page: 0, y: 0 }, { page: 0, y: pages[0].canvas.height }).strips, true) : null;
    if (areas.has(part)) return areas.get(part);
    const numberOf = (text) => { const n = (PART.exec(text) || KEY_PART.exec(text))?.[1].toLowerCase(); return n ? (Number(n) || n.length) - 1 : -1; };
    const own = rows.findIndex(({ line }) => numberOf(line.text) === part || partByHeading(line.text) === PART_ORDER[part]);
    const head = rows.findIndex(({ line }) => KEY_HEAD.test(line.text));
    areas.set(part, cut(Math.max(0, own >= 0 ? own : head)));
    return areas.get(part);
  };
}

// A separate answer file: its text, and the options marked in color or underlined.
// sheet: { pages, marks } of the exam it belongs to.
// number: which exam it is, for a key that serves several.
// pictureOf(name): that question as it stands in the key. areaOf(name): the answers of its whole part. The pages stay until close() is called.
export async function readKeyFile(file, official, onProgress, sheet = null, number = null) {
  const isShared = number && !Array.isArray(file) && hasExams((await readTextPages(file)).flat(), number);
  const { pages, marks, text, parts, blind, isPicture } = await readPaper(file, official, onProgress, { asKey: true, ...(isShared && { number }) });
  sortMarks(marks);
  const exam = sheet && { pages: sheet.pages, marks: sortMarks([...sheet.marks]) };
  let hand = null;
  try { if (isPicture) hand = readHandMarks(pages, marks, parts, exam); } catch (error) { console.warn('Handwriting not read:', error); }
  let solutions = new Map();
  if (!isPicture) wipeRepeats(pages);
  try { solutions = cutSolutions(pages, marks, parts, isPicture, exam); } catch (error) { console.warn('Solutions not cut:', error); }
  const marked = takeMarkedOptions(pages, marks, parts, isPicture, exam);
  return { text, blind, isPicture, marked: [...marked.choice, ...marked.truefalse].some(Boolean) ? marked : null, hand, solutions, pictureOf: pictureIn(pages, marks, parts), areaOf: areaIn(pages, marks), close: () => freePages(pages) };
}

export const sortMarks = (marks) => marks.sort((a, b) => a.page - b.page || a.y - b.y);

// What stands between two marks, across pages if needed: the parts of the pages, and their words.
function cutBetween(pages, start, end) {
  const left = Math.min(...pages.map((p) => p.left));
  const right = Math.max(...pages.map((p) => p.right));
  const strips = [];
  let words = '';
  for (let p = start.page; p <= end.page; p++) {
    const { canvas, ink, lines } = pages[p];
    let from = p === start.page ? Math.round(start.y) : 0;
    let to = p === end.page ? Math.round(end.y) : canvas.height;
    words += ` ${lines.filter((l) => l.y > from && l.y <= to).map((l) => l.text).join(' ')}`;
    while (from < to && !ink[from]) from++;
    while (to > from && !ink[to - 1]) to--;
    if (to - from > 6) strips.push({ canvas, left, width: Math.min(right, canvas.width) - left, from: Math.max(0, from - 6), to: Math.min(canvas.height, to + 6) });
  }
  return { strips, words: words.trim() };
}

const endOf = (pages) => ({ page: pages.length - 1, y: pages.at(-1).canvas.height });

// One piece per question: from its mark to the next one.
export function cutQuestions(pages, marks) {
  return sortMarks([...marks]).flatMap((mark, i, all) => (mark.kind === 'question' ? [cutBetween(pages, mark, all[i + 1] || endOf(pages))] : []));
}

// small: for solutions, which are only looked at. WebP is about half the size, but not every browser can write it.
export function drawStrips(strips, small = false) {
  if (!strips.length) return null;
  const width = Math.max(...strips.map((s) => s.width));
  const scale = small ? Math.min(1, SOLUTION_WIDTH / width) : 1;
  const { canvas, ctx } = newCanvas(width * scale, strips.reduce((sum, s) => sum + s.to - s.from, 0) * scale);
  let y = 0;
  for (const s of strips) {
    const height = (s.to - s.from) * scale;
    ctx.drawImage(s.canvas, s.left, s.from, s.width, s.to - s.from, 0, y, s.width * scale, height);
    y += height;
  }
  const webp = small ? canvas.toDataURL('image/webp', 0.6) : '';
  const picture = webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', small ? 0.6 : 0.82);
  canvas.width = 0;
  return picture;
}

// How much is written with a pen, counted in squares of the height of the print, so it does not depend on the size of the page.
function penInk(strips, height) {
  let n = 0;
  for (const s of strips) {
    const { data } = s.canvas.getContext('2d').getImageData(s.left, s.from, s.width, s.to - s.from);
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
// name of the question -> picture. Questions with nothing but the answer are left out.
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
      if (words.replace(SOLVE, '').replace(SOLVE, '').replace(/[^\p{L}\d]/gu, '').length > 12) out.set(name, drawStrips(strips, true));
      continue;
    }
    const { strips, words } = cutBetween(pages, mark, end);
    if (isPicture) {
      const there = printed?.get(name);
      const before = there ? penInk(cutQuestions(exam.pages, exam.marks)[exam.marks.filter((m) => m.kind === 'question').indexOf(there)].strips, examSize) : 0;
      const ink = penInk(strips, size);
      const enough = NOTES[name.split('-')[0]];
      // A figure in color hides how much was written, so such a question is kept.
      if (ink > enough && (ink - before > enough || before > enough * 2)) out.set(name, drawStrips(strips, true));
    } else if (words.length > 40 && !isQuestionAgain(words, printed?.get(name), exam)) out.set(name, drawStrips(strips, true));     // a file with solutions only
  }
  return out;
}
