import { eraseRings } from './pen-marks.js';

// Reads printed text in photos and scanned pages, on the device itself. The reader (about 5 MB) is fetched the first time it is needed.
const CDN = 'https://cdn.jsdelivr.net/npm/';
const EDGE = 4;
const BLOCK = 40;     // pixels; larger than any letter, so each block shows some bare paper

// How many pages are read side by side. Each reader takes a few hundred MB, so only devices known to have enough of it get more than one.
export const READERS = navigator.deviceMemory >= 8 && navigator.hardwareConcurrency >= 4 ? (navigator.hardwareConcurrency >= 8 ? 3 : 2) : 1;
let readers = [];        // { worker, jobs, last }: last is done when the reader is free

const startWorker = async () => (await import(`${CDN}tesseract.js@5.1.1/dist/tesseract.esm.min.js`)).default.createWorker('vie', 1, {
  workerPath: `${CDN}tesseract.js@5.1.1/dist/worker.min.js`, corePath: `${CDN}tesseract.js-core@5.1.1`, langPath: `${CDN}@tesseract.js-data/vie@1.0.0/4.0.0_best_int`,
});

// Runs work(worker) on a reader that does nothing else meanwhile.
async function withReader(work) {
  let own = readers.find((r) => !r.jobs);
  if (!own && readers.length < READERS) readers.push(own = { worker: startWorker(), jobs: 0, last: Promise.resolve() });
  own ||= readers.reduce((a, b) => (b.jobs < a.jobs ? b : a));
  own.jobs += 1;
  own.worker.catch(() => { readers = readers.filter((r) => r !== own); });        // it could not start; the next photo tries again
  const run = own.last.then(async () => work(await own.worker));
  own.last = run.catch(() => {});
  try { return await run; } finally { own.jobs -= 1; }
}

// Gives the memory back. The next photo starts new readers, and what is still being read elsewhere in the app comes to its end.
export async function stopReading() {
  const running = readers;
  readers = [];
  await Promise.all(running.map(async (r) => { try { await r.last; await (await r.worker).terminate(); } catch { /* it never started */ } }));
}

// Makes the paper white: shadows and yellow light go, print and colors stay.
export function whiten(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = canvas;
  const image = ctx.getImageData(0, 0, width, height);
  const { data } = image;
  const cols = Math.ceil(width / BLOCK);
  const rows = Math.ceil(height / BLOCK);
  const paper = new Float32Array(cols * rows * 3);
  // Paper color of a block: the mean of its brightest pixels.
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const seen = [];
    for (let y = r * BLOCK; y < Math.min(height, (r + 1) * BLOCK); y += 4) for (let x = c * BLOCK; x < Math.min(width, (c + 1) * BLOCK); x += 4) seen.push((y * width + x) * 4);
    seen.sort((a, b) => data[b] + data[b + 1] + data[b + 2] - data[a] - data[a + 1] - data[a + 2]);
    const top = seen.slice(0, Math.max(1, seen.length >> 2));
    for (let k = 0; k < 3; k++) paper[(r * cols + c) * 3 + k] = top.reduce((sum, i) => sum + data[i + k], 0) / top.length;
  }
  // A dark figure can fill a whole block, so each block takes the brightest of its neighbors.
  const smooth = paper.map((_, i) => {
    const [cell, k] = [Math.floor(i / 3), i % 3];
    const [r, c] = [Math.floor(cell / cols), cell % cols];
    let best = 60;
    for (let y = Math.max(0, r - 1); y <= Math.min(rows - 1, r + 1); y++) for (let x = Math.max(0, c - 1); x <= Math.min(cols - 1, c + 1); x++) best = Math.max(best, paper[(y * cols + x) * 3 + k]);
    return best;
  });
  for (let y = 0; y < height; y++) {
    const fy = Math.max(0, Math.min(rows - 1, y / BLOCK - 0.5));
    const [r0, r1, ty] = [Math.floor(fy), Math.min(rows - 1, Math.floor(fy) + 1), fy % 1];
    for (let x = 0; x < width; x++) {
      const fx = Math.max(0, Math.min(cols - 1, x / BLOCK - 0.5));
      const c0 = Math.floor(fx);
      const c1 = Math.min(cols - 1, c0 + 1);
      const tx = fx - c0;
      const i = (y * width + x) * 4;
      for (let k = 0; k < 3; k++) {
        const above = smooth[(r0 * cols + c0) * 3 + k] * (1 - tx) + smooth[(r0 * cols + c1) * 3 + k] * tx;
        const below = smooth[(r1 * cols + c0) * 3 + k] * (1 - tx) + smooth[(r1 * cols + c1) * 3 + k] * tx;
        // Slightly past white, so the grain of the paper goes too.
        data[i + k] = Math.min(255, (data[i + k] / (above * (1 - ty) + below * ty)) * 285 - 12);
      }
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

// The reader gets lost in ruled tables, so it is given a copy without the long straight lines.
function withoutRules(canvas) {
  const { width, height } = canvas;
  const copy = document.createElement('canvas');
  copy.width = width;
  copy.height = height;
  const ctx = copy.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0);
  const image = ctx.getImageData(0, 0, width, height);
  const { data } = image;
  const dark = new Uint8Array(width * height);
  for (let i = 0; i < dark.length; i++) dark[i] = data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2] < 560 ? 1 : 0;
  // A printed line is a few pixels thick and never quite straight, so its edges go with it.
  const wipe = (i, side) => { for (let d = -EDGE; d <= EDGE; d++) { const at = (i + d * side) * 4; if (at >= 0 && at < data.length) data[at] = data[at + 1] = data[at + 2] = 255; } };
  const erase = (count, length, step, side, min) => {
    for (let a = 0; a < count; a++) {
      let run = 0;
      for (let b = 0; b <= length; b++) {
        const i = a * side + b * step;
        if (b < length && dark[i]) { run += 1; continue; }
        if (run >= min) for (let k = 1; k <= run; k++) wipe(i - k * step, side);
        run = 0;
      }
    }
  };
  erase(height, width, 1, width, Math.round(width / 20));
  erase(width, height, width, 1, Math.round(width / 24));
  ctx.putImageData(image, 0, 0);
  return copy;
}

// Specks at the edge of the paper become letters, and small marks go wrong: "Ề Cầu l," is "Câu 1." and "PHẨNI." is "PHẦN I."
const A = '[aăâáàảãạắằẳẵặấầẩẫậ]{1,2}';
const QUESTION = new RegExp(`^(?:[^\\p{L}]*|(?:\\S{1,2}\\s+){0,2})[Cc]${A}u\\s*([\\dlI]{1,2})\\s*[.,:;)]\\s*`, 'u');
const PART = new RegExp(`^[^\\p{L}]*PH${A}N\\s*([Il1|]{1,3}|[23])(?=[\\s.,:]|$)[.,:]?`, 'iu');
const STRAY = new RegExp(`^[^\\p{L}\\p{N}]+(?=[Cc]${A}u\\s*\\d)`, 'u');       // spots and the edge of a box before the number
export const fixStart = (text) => text.replace(STRAY, '').replace(QUESTION, (_, n) => `Câu ${n.replace(/[lI]/g, '1')}. `).replace(PART, (all, n) => `${/PH/.test(all) ? 'PHẦN' : /P/.test(all) ? 'Phần' : 'phần'} ${/[23]/.test(n) ? n : 'I'.repeat(n.length)}.`);

// The words of one saved question, in no particular layout.
export const readImageWords = (url) => withReader(async (reader) => {
  await reader.setParameters({ tessedit_pageseg_mode: '3' });
  return (await reader.recognize(url)).data.text.normalize('NFC').replace(/\s+/g, ' ');
});

// The signs in a small, clean picture of one line. Only those in allowed can come out.
export const readSigns = (canvas, allowed) => withReader(async (reader) => {
  await reader.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: allowed });
  try { return (await reader.recognize(canvas)).data.text; } finally { await reader.setParameters({ tessedit_char_whitelist: '' }); }
});

// Lines in the form paper-pages.js uses, and how far the page is tilted (radians). Sizes are pixels of the canvas.
// In a key every sign is a number or an answer: "l B" is "1 B", "I0 D" is "10 D", "(@" is a round C.
const tidySign = (t) => {
  if (/^[(\[]?[@€¢©G][)\]]?$/.test(t)) return 'C';
  if (/^[\dlI|\]!$]{1,2}$/.test(t)) return t.replace(/[lI|\]!]/g, '1').replace(/\$/g, '8');
  const pair = /^([\dlI]{1,2})[.:)]?([ABCD])$/.exec(t);
  return pair ? `${pair[1].replace(/[lI]/g, '1')}.${pair[2]}` : /^IL([ABCD])$/.test(t) ? `11.${t[2]}` : t;
};
export function tidyKey(lines) {
  const next = lines.map((l) => {
    if (/^(PHẦN|Câu \d+\.)/i.test(l.text)) return l;
    const items = l.items.map((i) => ({ ...i, str: tidySign(i.str) }));
    return { ...l, items, text: items.map((i) => i.str).join(' ') };
  });
  // "Câu 1 2 … 12" above a full row of answers: numbers that were misread or run together are filled in from the row below.
  next.forEach((l, k) => {
    const below = next[k + 1];
    if (!/^câu\s/i.test(l.text) || !/^(đáp|đ\/a|đa|trả|chọn)/i.test(below?.text || '')) return;
    const answers = below.items.filter((i) => /^([ABCD]|[ĐDS]{4}|[-−–]?\d+([.,]\d+)?)$/.test(i.str));
    const seen = l.items.slice(1).map((i) => i.str).filter((t) => /^\d{1,2}$/.test(t)).map(Number);
    const last = seen.at(-1);
    const first = last - answers.length + 1;
    if (answers.length < 2 || !seen.length || first < 1 || (seen[0] !== first && seen.length < answers.length / 2)) return;
    const items = [l.items[0], ...answers.map((a, i) => ({ ...a, str: String(first + i) }))];
    next[k] = { ...l, items, text: items.map((i) => i.str).join(' ') };
  });
  return next;
}

// asKey: an answer key, read as rows from edge to edge. rings: drawn around letters, left out so the letters can be read.
// asBlock: a second reading of a page takes it as one block of text, so it also sees lines that were left out as part of a figure.
export async function readLines(canvas, asKey = false, rings = [], asBlock = asKey) {
  const copy = withoutRules(canvas);
  eraseRings(copy, rings);
  const { data } = await withReader(async (reader) => {
    await reader.setParameters({ tessedit_pageseg_mode: asBlock ? '6' : '3' });
    return reader.recognize(copy);
  });
  copy.width = 0;
  const slopes = data.lines.filter((l) => l.bbox.x1 - l.bbox.x0 > canvas.width * 0.4 && l.confidence > 50).map(({ baseline: b }) => (b.y1 - b.y0) / (b.x1 - b.x0)).sort((a, b) => a - b);
  const tilt = Math.atan(slopes[slopes.length >> 1] || 0);
  // The box around a tilted line is taller than its letters.
  const tall = (l) => l.bbox.y1 - l.bbox.y0 - Math.abs(tilt) * (l.bbox.x1 - l.bbox.x0);
  const heights = data.lines.filter((l) => l.text.trim().length > 20).map(tall).sort((a, b) => a - b);
  const size = 0.8 * (heights[heights.length >> 1] || canvas.width / 40);
  const lines = data.lines.filter((l) => l.confidence > 25 && l.text.trim()).map((l) => {
    const height = Math.min(tall(l), size);
    const items = l.words.map((w) => ({ x: w.bbox.x0, w: w.bbox.x1 - w.bbox.x0, h: height, str: w.text }));
    const mid = (l.bbox.x0 + l.bbox.x1) / 2;
    const slope = (l.baseline.y1 - l.baseline.y0) / Math.max(1, l.baseline.x1 - l.baseline.x0);
    return { x: mid, y: l.baseline.y0 + slope * (mid - l.baseline.x0), height, items, text: fixStart(l.text.normalize('NFC').replace(/\s+/g, ' ').trim()) };
  });
  return { lines: asKey ? tidyKey(lines) : lines, tilt };
}
