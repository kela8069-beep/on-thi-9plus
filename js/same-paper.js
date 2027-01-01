// A key is often the exam itself with somebody's handwriting on it. The pen hides some of the print and the questions move apart to make room for it,
// so not every "Câu 25" can be read there. But the exam knows its own words: its lines are looked for on the key, and around each one found stands the rest of its question.
import { plainText } from './exam-kind.js';

const FEW = 10;            // lines; with fewer in common it is another paper
const SHOWN = 0.5;         // the share of the long lines of the exam that has to be there
const LONG = 5;            // words
const NEAR = 160;          // pixels; two lines of the same paragraph

const wordsOf = (text) => [...new Set(plainText(text).split(/[^a-z0-9]+/).filter((w) => w.length > 1))];
const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

const rowsOf = (pages) => pages.flatMap(({ lines }, page) => lines.filter((l) => l.items.length).map((line) => {
  const [first, last] = [line.items[0], line.items.at(-1)];
  return { page, line, x: first.x, y: line.y, w: last.x + last.w - first.x, words: wordsOf(line.text) };
}));

// The lines both papers have, in the same order: pairs [a, b] with the most words in common.
function sameLines(mine, theirs) {
  const at = new Map();
  theirs.forEach((r, j) => r.words.forEach((w) => { if (!at.has(w)) at.set(w, []); at.get(w).push(j); }));
  const width = theirs.length + 1;
  const best = new Float32Array((mine.length + 1) * width);       // from row i and row j on
  const worth = mine.map(({ words }) => {
    const shared = new Map();
    words.forEach((w) => at.get(w)?.forEach((j) => shared.set(j, (shared.get(j) || 0) + 1)));
    return new Map([...shared].filter(([, n]) => n > 1 && n >= words.length * 0.5).map(([j, n]) => [j, (n * n) / words.length]));
  });
  for (let i = mine.length - 1; i >= 0; i--) for (let j = theirs.length - 1; j >= 0; j--) {
    const own = worth[i].get(j);
    best[i * width + j] = Math.max(best[(i + 1) * width + j], best[i * width + j + 1], own ? own + best[(i + 1) * width + j + 1] : 0);
  }
  const pairs = [];
  for (let i = 0, j = 0; i < mine.length && j < theirs.length;) {
    const now = best[i * width + j];
    const own = worth[i].get(j);
    if (own && now === Math.fround(own + best[(i + 1) * width + j + 1])) { pairs.push({ a: mine[i], b: theirs[j] }); i += 1; j += 1; } else if (now === best[(i + 1) * width + j]) i += 1; else j += 1;
  }
  return pairs;
}

// exam: { pages, marks } with the marks in reading order. pages: those of the key.
// Gives null when the key does not show the exam, or { spot, headOf }.
// spot({ page, x, y, h }): where a point of the exam is on the key, or null when nothing of its question was found. headOf(mark): the point where the text after a mark begins.
export function layOver(exam, pages) {
  const isBelow = (r, m) => r.page > m.page || (r.page === m.page && r.y > m.y);
  // What stands between two marks moves as one piece.
  const pieceAt = (r) => exam.marks.findLastIndex((m) => isBelow(r, m));
  const mine = rowsOf(exam.pages).map((r) => ({ ...r, piece: pieceAt(r) }));
  const all = sameLines(mine, rowsOf(pages));
  const long = mine.filter((r) => r.piece >= 0 && r.words.length >= LONG);
  if (all.length < FEW || all.filter(({ a }) => long.includes(a)).length < long.length * SHOWN) return null;

  const isTogether = (p, q) => p && q && p.a.piece === q.a.piece && p.a.page === q.a.page && p.b.page === q.b.page;
  const sizeX = middle(all.filter(({ a }) => a.words.length >= LONG).map(({ a, b }) => b.w / a.w));
  const steps = all.flatMap((p, i) => { const next = all[i + 1]; return isTogether(p, next) && next.a.y - p.a.y > 15 && next.a.y - p.a.y < NEAR ? [(next.b.y - p.b.y) / (next.a.y - p.a.y)] : []; });
  const sizeY = steps.length < FEW / 2 ? sizeX : middle(steps);
  // A line that stands off from both its neighbors, which agree with each other, only looks like the one of the exam.
  const offOf = ({ a, b }) => b.y - a.y * sizeY;
  const pairs = all.filter((p, i) => {
    const [before, next] = [all[i - 1], all[i + 1]];
    if (!isTogether(before, p) || !isTogether(p, next)) return true;
    const reach = p.a.line.height * sizeY;
    return Math.abs(offOf(before) - offOf(next)) > reach || Math.abs(offOf(p) - offOf(before)) < reach;
  });
  const lefts = new Map();
  const leftOf = (from, to) => {
    const name = `${from} ${to}`;
    if (!lefts.has(name)) {
      const own = pairs.filter(({ a, b }) => a.page === from && b.page === to);
      lefts.set(name, middle((own.length > 2 ? own : pairs).map(({ a, b }) => b.x - a.x * sizeX)));
    }
    return lefts.get(name);
  };
  const spot = ({ page, x, y, h }) => {
    const piece = pieceAt({ page, y });
    const near = pairs.filter(({ a }) => a.piece === piece && a.page === page).sort((p, q) => Math.abs(p.a.y - y) - Math.abs(q.a.y - y));
    for (const { a, b } of near) {
      const at = b.y + (y - a.y) * sizeY;
      if (at > 0 && at < pages[b.page].canvas.height) return { page: b.page, x: x * sizeX + leftOf(page, b.page), y: at, h: h * sizeY };
    }
    return null;
  };
  // Small signs above the line, such as the 2+ of an ion, are lines of their own.
  const headOf = (mark) => {
    const own = mine.filter((r) => r.piece === exam.marks.indexOf(mark));
    const [r] = own.filter((o) => o.page === own[0].page && o.y < own[0].y + own[0].line.height * 1.2).sort((a, b) => a.x - b.x);
    return r ? { page: r.page, x: r.x, y: r.y, h: r.line.items[0].h || r.line.height, line: r.line } : null;
  };
  return { spot, headOf };
}
