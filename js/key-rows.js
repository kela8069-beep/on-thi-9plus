// Which question of the exam a number in its key means. In most papers the kind of an answer and its number say it: "3. B" is the third multiple choice question.
// In a collection the same kind comes back under another heading, and each of them counts from 1 again. Such a key is read row by row, and every row is matched with one of the exam.
// A row: { section, items }. section: 0 under "PHẦN I", ESSAY, or null without such a heading. items: the printed number -> { n, start, … }, in the exam also part and at, the place of the question in the app. start: its first words.
import { PART_ORDER } from './exam-format.js';
import { plainText } from './exam-kind.js';
import { partOfHeading, planParts } from './paper-parts.js';

export const ESSAY = -1;
const LETTERS = 90;          // of a question, to compare it with another one
const SAME = 28;             // so many equal ones at its beginning make it the same question

export const startOf = (words) => plainText(words.normalize('NFKC')).replace(/^\s*(?:cau|bai)\s*(?:hoi\s*)?(?:so\s*)?\d{1,2}(?!\d)/, '').replace(/[^a-z0-9]/g, '').slice(0, LETTERS);
const isSame = (a, b = '') => { let i = 0; while (i < a.length && a[i] === b[i]) i += 1; return i >= SAME; };

// list: [{ n, section, … }] in reading order. A new row begins under every heading and where the numbers start again. Without a section it is the one before.
// In a key each of them also has spot, the line it stands on, and line, which opens its row. isInside: a row that begins on the line where another one ends.
export function rowsOf(list) {
  const rows = [];
  let last = {};
  for (const q of list) {
    if (!q.n) continue;
    const row = rows.at(-1);
    if (!row || q.n <= last.n || (q.section !== undefined && q.section !== row.section)) rows.push({ section: q.section ?? null, items: new Map(), line: q.line, isInside: !!q.spot && q.spot === last.spot });
    rows.at(-1).items.set(q.n, q);
    last = q;
  }
  return rows;
}

// The rows of an exam that has to be read this way, or null for all others: when two rows hold questions of one kind with the same numbers, when a heading has another kind under it than usual, or when there is a fourth one.
// marks: the questions in reading order, words: of each.
export function examRows(marks, parts, words) {
  if (!marks.length) return null;
  const { places } = planParts(marks, parts);
  let last = 0;
  // A mark that the user set has no number, but it has a place in the row.
  const numberOf = (m, next) => { const n = m.n || (next?.n === last + 1 ? 0 : last + 1); last = n || last; return n; };
  const rows = rowsOf(marks.map((m, i) => ({ n: numberOf(m, marks[i + 1]), section: m.section, part: PART_ORDER[places[i].part], at: places[i].n, start: startOf(words[i] || '') })));
  const isTwice = rows.some((a, i) => rows.slice(i + 1).some((b) => [...a.items.values()].some((q) => b.items.get(q.n)?.part === q.part)));
  const isOdd = ({ section, items }) => section !== null && (section > 2 || [...items.values()].filter((q) => q.part !== PART_ORDER[partOfHeading(section, parts)]).length > items.size / 2);
  return isTwice || rows.some(isOdd) ? rows : null;
}

// A saved exam keeps its rows in its questions, so that a key can be matched with it later on, also on a device without its file.
// printed: { row, section, n, start }: the number of its row, the heading and the number above the question, and its first words.
export function printedIn(rows, part, at) {
  for (const [row, { section, items }] of (rows || []).entries()) for (const q of items.values()) if (q.part === part && q.at === at) return { row, section, n: q.n, start: q.start };
  return null;
}
export function rowsAgain(questions) {
  const rows = [];
  const count = {};
  for (const { part, printed } of questions) {
    const at = (count[part] || 0) + 1;
    count[part] = at;
    if (printed) (rows[printed.row] ||= { section: printed.section, items: new Map() }).items.set(printed.n, { n: printed.n, part, at, start: printed.start });
  }
  return rows.length ? rows.filter(Boolean) : null;
}

// The row of the exam for each row of a key: null when the exam does not have it, undefined when that cannot be told.
export function matchRows(own, rows) {
  const seen = own.map(({ items }) => {
    const told = [...items.values()].filter((q) => q.start.length >= SAME);
    const votes = rows.map((r) => told.filter((q) => isSame(q.start, r.items.get(q.n)?.start)).length);
    const best = Math.max(...votes);
    return { told: told.length, row: best && best >= told.length * 0.4 && votes.filter((v) => v === best).length === 1 ? rows[votes.indexOf(best)] : null };
  });
  const isRepeated = seen.some((s) => s.row);        // the key repeats the questions, so a row with other ones is not in the exam
  const isHeaded = rows.every((r) => r.section !== null);
  const found = own.map(({ section, items }, i) => {
    if (section === ESSAY) return null;
    if (seen[i].row) return seen[i].row;
    if (isRepeated && seen[i].told > items.size / 2) return null;
    if (!isHeaded || section === null) return undefined;
    const same = rows.filter((r) => r.section === section);
    return same.length > 1 ? undefined : same[0] || null;
  });
  if (found.some((row) => row !== undefined) || own.length % rows.length) return found;
  // Nothing but numbers: the rows come in the same order, perhaps once for the answers and once more for the solutions.
  const inOrder = own.map((_, i) => rows[i % rows.length]);
  return own.every(({ items }, i) => [...items.keys()].every((n) => inOrder[i].items.has(n))) ? inOrder : found;
}

// The question with this number: in its row, or when that is not known in the only one that has questions of this kind. null: there is none, undefined: it could be in several rows.
export function questionOf(rows, row, part, n) {
  if (row === null) return null;
  const own = row ? [row] : rows.filter((r) => [...r.items.values()].some((q) => q.part === part));
  if (own.length > 1) return undefined;
  const q = own[0]?.items.get(n);
  return q?.part === part ? q : null;
}
