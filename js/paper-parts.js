// Which part of the exam each question on the page belongs to, and which questions were not found.
// marks: question marks in reading order. n: the number printed on the paper (missing on marks added by hand). part: 0, 1, 2 under a "PHẦN I, II, III" heading.
import { PART_ORDER } from './exam-format.js';

const LAST = PART_ORDER.length - 1;

// No useful numbers: fill the parts in order, each with its official length.
function inOrder(count, want) {
  const places = [];
  let part = 0;
  let n = 0;
  while (places.length < count) {
    if (n >= want[part] && part < LAST) { part += 1; n = 0; continue; }
    places.push({ part, n: n += 1 });
  }
  return places;
}

// Numbers run on from 1 through all parts.
function runningOn(marks, want) {
  const total = want.reduce((a, b) => a + b, 0);
  let last = 0;
  const numbers = marks.map((m) => (last = m.n > last ? m.n : last + 1));
  if (last <= want[0] || last > total) return numbers.map((n) => ({ part: 0, n }));
  return numbers.map((n) => (n <= want[0] ? { part: 0, n } : n <= want[0] + want[1] ? { part: 1, n: n - want[0] } : { part: 2, n: n - want[0] - want[1] }));
}

function byNumber(marks, want) {
  const headed = marks.some((m) => m.part > 0);
  const restarts = marks.filter((m) => m.n).some((m, i, all) => i && m.n <= all[i - 1].n);
  if (!headed && !restarts) return runningOn(marks, want);
  let part = 0;
  let last = 0;
  let printed = 0;
  let base = 0;       // for papers whose part II goes on counting from part I
  return marks.map((m, i) => {
    if (m.n) {
      const again = m.n === 1 && printed > 1 ? Math.min(LAST, part + 1) : part;     // a heading can be missing or misread, a new Câu 1 is clear enough
      const next = headed && m.part !== undefined ? Math.max(again, m.part) : m.n <= printed ? Math.min(LAST, part + 1) : part;
      if (next !== part) { base = m.n > printed ? printed : 0; part = next; last = 0; }
      last = Math.max(last + 1, m.n - base);
      printed = m.n;
    } else {
      const after = marks.slice(i + 1).find((x) => x.n);
      if (last >= want[part] && part < LAST && (!after || after.part > part || after.n <= printed)) { part += 1; last = 0; base = 0; }
      last += 1;
      printed = last + base;
    }
    return { part, n: last };
  });
}

export function planParts(marks, parts) {
  const want = PART_ORDER.map((p) => parts[p].count);
  const total = want.reduce((a, b) => a + b, 0);
  const numbered = marks.length !== total && marks.filter((m) => m.n).length >= marks.length * 0.6 && marks.length > 0;
  const places = numbered ? byNumber(marks, want) : inOrder(marks.length, want);
  const numbers = Object.fromEntries(PART_ORDER.map((name, p) => [name, places.filter((x) => x.part === p).map((x) => x.n)]));
  const gaps = !numbered ? [] : PART_ORDER.flatMap((part) => {
    const have = new Set(numbers[part]);
    return Array.from({ length: Math.max(0, ...have) }, (_, i) => i + 1).filter((n) => !have.has(n)).map((n) => ({ part, n }));
  });
  return { numbered, places, numbers, gaps };
}

// Looks again, less strictly, for questions the first pass missed. between(from, to) gives the lines between two marks (undefined: start or end).
// Returns the line and its number, or null.
export function findMissed(marks, parts, between) {
  const { numbered, places, numbers, gaps } = planParts(marks, parts);
  if (!numbered) return null;
  const headed = marks.some((m) => m.part > 0);
  const tails = PART_ORDER.filter((part) => numbers[part].length && numbers[part].at(-1) < parts[part].count).map((part) => ({ part, n: numbers[part].at(-1) + 1, tail: true }));
  for (const { part, n, tail } of [...gaps, ...tails]) {
    const p = PART_ORDER.indexOf(part);
    const next = places.findIndex((x) => x.part > p || (x.part === p && x.n > n));
    const at = next < 0 ? marks.length : next;
    const near = marks[at - 1];
    const shift = near?.n && places[at - 1].part === p ? near.n - places[at - 1].n : 0;
    const name = `c\\s*[âa]\\s*u\\s*${n + shift}(?!\\d)`;
    const start = new RegExp(`^${name}${tail ? '\\s*[.:)]' : ''}`, 'i');
    const inside = new RegExp(`\\s${name.replace('c', 'C')}\\s*[.:)]\\s*\\S`);     // printed on the same line as something else
    const line = between(near, marks[at]).find((l) => start.test(l.text) || (!tail && inside.test(l.text)));
    if (line) return { line, n: n + shift, part: headed ? p : undefined };
  }
  return null;
}
