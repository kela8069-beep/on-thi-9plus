// How a paper marks its questions: "Câu 5.", "Câu 5 (NB):", "Câu hỏi 5", "Câu 5 Cho …", "Câu 5" alone on its line, "Bài 5." or only "5.".
// All of them are written as "Câu 5. …" in the text of the line, so the rest of the app has one form to look for.
import { tableLines } from './key-columns.js';
import { isRestOfNote } from './paper-parts.js';

const PLAIN = /^c[âa]u\s*(\d{1,2})(?!\d)\s*[.:)\]([](?!\s*mỗi câu)/i;
const LOOSE = /^c[âaăầấã]u\s*(?:hỏi\s*)?(?:số\s*)?(?:[.:]\s*)?(\d{1,2})(?!\d)\s*([^\p{L}\p{N}\s]*)\s*/iu;
const EARLY = /^c\S?u\s*[.:]/i;        // "Câu . 5 cho …": the sign stands before the number
const EXERCISE = /^bài\s*(?:số\s*)?(\d{1,2})(?!\d)\s*([.:)([–—-])\s*/iu;
const NUMBER = /^(\d{1,2})\s*([.)])\s*(?=\D)/;
const OPTION = /^[A-D]\s*[.)]/;
const RESULT = /^[^\p{L}\p{N}]*(?:đáp\s*(?:số|án)|trả\s*lời|kết\s*quả)\s*[:.…]/iu;      // the line a number is written on
const LONG = 25;             // a shorter line is a table cell or an answer, not a question
const NOT_A_START = /^(và|đến|tới|ở|trên|dưới|là|trong|của|tiếp|thì|có đáp án|sai|đúng)(?!\p{L})/u;       // "Câu 3 và câu 4 dùng chung dữ kiện"
const OPENS = /^[\p{Lu}\p{N}“"([]/u;
const ALONE = { cau: /^c[âaăầấã]u\s*(?:hỏi\s*)?(?:số\s*)?(\d{1,2})\s*[.:)]?$/iu, bai: /^bài\s*(?:tập\s*)?(?:số\s*)?(\d{1,2})\s*[.:)]?$/iu };
const NEAR = 5;              // so many lines under a number that stands alone its question begins: labels of a figure can come in between
const TALL = 5;              // heights of a line; so much free space under the number holds a picture
// "Câu 1 B Câu 2 A Câu 3 C": a row of answers and no question.
const ANSWERS = /^(?:câu\s*\d{1,2}\s*[.:)]?\s*(?:[A-D]|[ĐS]{4}|(?:(?:đúng|sai|[đs])[\s,;–-]+){3}(?:đúng|sai|[đs])|[-−–]?\d+(?:[.,]\d+)?)(?:[\s,;]+|$)){2,}$/iu;

// lines: all lines of the paper. "cau", "bai" or "so".
export function styleOf(lines) {
  const count = (test) => lines.filter((l, at) => test(l.text, at)).length;
  if (count((t, at) => (t.length > LONG ? LOOSE.test(t) : ALONE.cau.test(t) && hasQuestion(lines, at, 'cau'))) >= 3) return 'cau';
  if (count((t, at) => (t.length > LONG ? EXERCISE.test(t) : ALONE.bai.test(t) && hasQuestion(lines, at, 'bai'))) >= 5) return 'bai';
  let last = 0;
  let row = 0;
  for (const { text } of lines) { const n = text.length > LONG && Number(NUMBER.exec(text)?.[1]); if (n && (n === last + 1 || n === 1)) { last = n; row += 1; } }
  // Numbers alone can also be those of a list. Under a question stand its options, its four statements or the line for its result.
  return row >= 6 && count((t) => OPTION.test(t) || /^d\s*[.)]/.test(t) || RESULT.test(t)) >= row * 0.4 ? 'so' : 'cau';
}

// Whether a question stands under a number that is alone on its line, and not the next cell of a table.
function hasQuestion(lines, at, style) {
  const { y, height } = lines[at];
  const isFar = (line) => line.y - y > height * TALL;
  const below = lines.slice(at + 1, at + 40);
  if (!below.length || isFar(below[0])) return y !== undefined;     // a picture, or the text comes on the next page
  const next = below.findIndex(({ text }) => ALONE[style].test(text));
  const near = below.slice(0, next < 0 ? NEAR : Math.min(next, NEAR));
  const long = near.find((l) => l.text.length > LONG);
  const opens = (line) => OPENS.test(line.text) && !NOT_A_START.test(line.text);
  return long ? opens(long) || opens(near.find((l) => /\p{L}{2}/u.test(l.text)) || long) : isFar(below[next < 0 ? below.length - 1 : next]);
}

// What it costs to go from question a to question b, compared with 1 for every question that is found.
// A missed question or two must not end the row, but a number out of a sentence should not begin one.
function step(a, b) {
  if (!a) return b === 1 ? 0 : b === 2 ? 0.2 : 1;
  const left = b - a - 1;
  if (left >= 0) return [0, 0.2][left] ?? 0.5 + 0.1 * left;
  if (b === 1) return a > 1 ? 0.3 : Infinity;
  return b <= 3 && a >= b + 3 ? 0.9 : Infinity;      // the first question of the next part was missed
}

// The numbers that fit together best. list: [{ n, isSure }] in reading order. All sure ones stay. Gives the places of those to take.
function bestRow(list) {
  const best = list.map(() => null);       // the best row that ends here: { price, from }
  const reach = (i) => {
    let out = null;
    for (let k = i - 1; k >= -1; k--) {
      const before = k < 0 ? { price: 0 } : best[k];
      const cost = step(list[k]?.n, list[i].n);
      const price = before && before.price + 1 - (list[i].isSure ? Math.min(cost, 1) : cost);
      if (before && price > -Infinity && (!out || price > out.price)) out = { price, from: k };
      if (list[k]?.isSure) break;
    }
    return out;
  };
  list.forEach((_, i) => { best[i] = reach(i); });
  let at = -1;
  for (let i = list.length - 1; i >= 0; i--) {
    if (best[i] && (at < 0 ? best[i].price > 0 : best[i].price >= best[at].price)) at = i;
    if (list[i].isSure) { if (at < 0) at = i; break; }
  }
  const taken = new Set();
  for (; at >= 0; at = best[at].from) taken.add(at);
  return taken;
}

// For papers that only number their questions: a list inside a question starts at 1 again too, but right away and without options in between.
function countedLines(pages) {
  let last = 0;
  let options = 0;          // since the last question, and the lines for a result
  return pages.map((lines) => {
    const heads = new Map();
    lines.forEach(({ text }, at) => {
      if (OPTION.test(text) || /^[a-d]\s*[.)]/.test(text) || RESULT.test(text)) options += 1;
      const m = text.length > LONG && NUMBER.exec(text);
      if (!m) return;
      const n = Number(m[1]);
      if ((n !== last + 1 && n !== last + 2 && (n !== 1 || last < 2 || !options)) || NOT_A_START.test(text.slice(m[0].length))) return;
      last = n;
      options = 0;
      heads.set(at, n);
    });
    return heads;
  });
}

// Finds the lines where a question starts, looking at the whole paper at once.
// pages: the lines of each page. Gives { style, heads }: for each page a map from the place of the line to the number of the question.
export function findHeads(pages) {
  const all = pages.flat();
  const tables = tableLines(all);
  const style = styleOf(tables.size ? all.filter((l) => !tables.has(l)) : all);
  if (style === 'so') return { style, heads: countedLines(pages) };
  const list = pages.flatMap((lines, page) => lines.flatMap((line, at) => {
    const { text, isSeen, own } = line;
    if (tables.has(line) || ANSWERS.test(text) || isRestOfNote(text, lines[at - 1]?.text)) return [];
    if (style === 'cau' && PLAIN.test(text)) return [{ page, at, n: Number(PLAIN.exec(text)[1]), isSure: !isSeen && !own }];      // a number that was only seen can be misread
    const alone = ALONE[style].exec(text);
    if (alone) return hasQuestion(lines, at, style) ? [{ page, at, n: Number(alone[1]) }] : [];
    const m = text.length > LONG && (style === 'bai' ? EXERCISE : LOOSE).exec(text);
    if (!m) return [];
    const rest = text.slice(m[0].length);
    if (NOT_A_START.test(rest) || (style === 'cau' && !m[2] && !EARLY.test(text) && !OPENS.test(rest))) return [];
    return [{ page, at, n: Number(m[1]) }];
  })).filter((c) => c.n > 0);
  const heads = pages.map(() => new Map());
  for (const i of bestRow(list)) heads[list[i].page].set(list[i].at, list[i].n);
  return { style, heads };
}

// The lines of one page with their questions written as "Câu 5. …".
export function withHeads(lines, heads) {
  if (!heads?.size) return lines;
  return lines.map((line, at) => {
    if (!heads.has(at) || PLAIN.test(line.text)) return line;
    const [{ length }] = LOOSE.exec(line.text) || EXERCISE.exec(line.text) || NUMBER.exec(line.text) || ALONE.bai.exec(line.text) || [''];
    return { ...line, text: `Câu ${heads.get(at)}. ${line.text.slice(length)}`.trim() };
  });
}
