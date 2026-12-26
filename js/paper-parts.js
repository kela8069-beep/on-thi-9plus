// Which part of the exam each question on the page belongs to, and which questions were not found.
// marks: question marks in reading order. n: the number printed on the paper (missing on marks added by hand). part: 0, 1, 2 under a "PHẦN I, II, III" heading.
import { PART_ORDER } from './exam-format.js';

const LAST = PART_ORDER.length - 1;

// want: questions per part. A paper can leave a part out, then its count is 0.
const firstPart = (want) => Math.max(0, want.findIndex((n) => n > 0));
const partAfter = (part, want) => { const next = want.findIndex((n, p) => p > part && n > 0); return next < 0 ? part : next; };

// "PHẦN II" of a paper without true/false questions is its short answers. index: 0, 1, 2 as printed.
export function partOfHeading(index, parts) {
  const used = PART_ORDER.map((p, i) => i).filter((i) => parts[PART_ORDER[i]].count > 0);
  return used.find((i) => i >= index) ?? used.at(-1) ?? index;
}

// No useful numbers: fill the parts in order, each with its official length.
function inOrder(count, want) {
  const places = [];
  let part = firstPart(want);
  let n = 0;
  while (places.length < count) {
    if (n >= want[part] && partAfter(part, want) !== part) { part = partAfter(part, want); n = 0; continue; }
    places.push({ part, n: n += 1 });
  }
  return places;
}

// Numbers run on from 1 through all parts.
function runningOn(marks, want) {
  const total = want.reduce((a, b) => a + b, 0);
  const first = firstPart(want);
  let last = 0;
  const numbers = marks.map((m) => (last = m.n > last ? m.n : last + 1));
  if (last <= want[first] || last > total) return numbers.map((n) => ({ part: first, n }));
  return numbers.map((n) => (n <= want[0] ? { part: 0, n } : n <= want[0] + want[1] ? { part: 1, n: n - want[0] } : { part: 2, n: n - want[0] - want[1] }));
}

function byNumber(marks, want) {
  const headed = marks.some((m) => m.part > 0);
  const restarts = marks.filter((m) => m.n).some((m, i, all) => i && m.n <= all[i - 1].n);
  if (want.filter(Boolean).length === 1 || (!headed && !restarts)) return runningOn(marks, want);
  let part = firstPart(want);
  let last = 0;
  let printed = 0;
  let base = 0;       // for papers whose part II goes on counting from part I
  return marks.map((m, i) => {
    if (m.n) {
      const again = m.n === 1 && printed > 1 ? partAfter(part, want) : part;     // a heading can be missing or misread, a new Câu 1 is clear enough
      const next = headed && m.part !== undefined ? Math.max(again, m.part) : m.n <= printed ? partAfter(part, want) : part;
      if (next !== part) { base = m.n > printed ? printed : 0; part = next; last = 0; }
      last = Math.max(last + 1, m.n - base);
      printed = m.n;
    } else {
      const after = marks.slice(i + 1).find((x) => x.n);
      if (last >= want[part] && partAfter(part, want) !== part && (!after || after.part > part || after.n <= printed)) { part = partAfter(part, want); last = 0; base = 0; }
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

// How many of the letters stand in the text in this order, each followed by "." or ")".
function lettersIn(words, letters) {
  let at = 0;
  let count = 0;
  for (const letter of letters) {
    const pattern = new RegExp(`(^|[^\p{L}\d])${letter}\s*[.)]`, 'gu');
    pattern.lastIndex = at;
    if (pattern.test(words)) { count += 1; at = pattern.lastIndex; }
  }
  return count;
}

// The part a question belongs to by its own words: options A to D, statements a to d, or neither. null when there is too little text to tell.
export function partByWords(words) {
  if (lettersIn(words, 'ABCD') >= 3) return 'choice';
  if (lettersIn(words, 'abcd') >= 3) return 'truefalse';
  return words.replace(/[^\p{L}]/gu, '').length > 12 ? 'short' : null;
}

// What a heading says about the questions under it, or null.
export function partByHeading(text) {
  if (/trả lời ngắn/iu.test(text)) return 'short';
  if (/đúng\s*([,/–-]|hoặc|hay)?\s*sai/iu.test(text)) return 'truefalse';
  return /nhiều (phương án|lựa chọn)|một phương án/iu.test(text) ? 'choice' : null;
}

// The counts of a paper with one kind of question.
export function wholeParts(marks, parts, whole) {
  let last = 0;
  marks.forEach((m) => { last = m.n > last ? m.n : last + 1; });
  const count = last > marks.length * 1.5 + 2 ? marks.length : last;
  return Object.fromEntries(PART_ORDER.map((p) => [p, { ...parts[p], count: p === whole ? count : 0 }]));
}

const NEW_PART = 1.5;       // a new part without a heading or a new Câu 1 needs more than one odd question
const LEFT_OUT = 0.5;       // a heading that starts no new part

// Which parts this paper really has. Most papers are left as they are; one with only multiple choice, or with ten true/false questions, gets its own counts.
// marks: question marks in reading order, says: what the heading above them says. kinds: partByWords of each.
// parts: the official counts, printed: { 0: 18 } the counts printed under the headings. unsure: the words were read from a picture.
// Returns the parts for this paper. Marks get the part they now belong to; what was printed stays in "heading".
export function fitParts(marks, kinds, parts, { printed = {}, unsure = false } = {}) {
  const total = marks.length;
  marks.forEach((m) => { if ('heading' in m) m.part = m.heading; });
  if (!total) return parts;
  const plan = planParts(marks, parts).places.map((x) => x.part);
  const odd = (i, p) => {
    const says = marks[i].says && PART_ORDER.indexOf(marks[i].says) !== p ? 2 : 0;
    const kind = kinds[i];
    return says + (!kind || PART_ORDER.indexOf(kind) === p ? 0 : kind === 'short' ? 0.5 : 1);
  };
  const isBreak = marks.map((m, i) => i > 0 && ((m.part !== undefined && m.part !== marks[i - 1].part) || (m.n && marks[i - 1].n && m.n <= marks[i - 1].n)));
  const priceOf = (places) => places.reduce((sum, p, i) => sum + odd(i, p) + (!i || p === places[i - 1] ? (isBreak[i] ? LEFT_OUT : 0) : isBreak[i] ? 0 : NEW_PART), 0);
  let best = { places: plan, price: priceOf(plan) };
  const planPrice = best.price;
  for (let a = 0; a <= total; a++) for (let b = a; b <= total; b++) {
    const places = marks.map((_, i) => (i < a ? 0 : i < b ? 1 : 2));
    const price = priceOf(places);
    if (price < best.price) best = { places, price };
  }
  const isUsual = PART_ORDER.every((name, p) => plan.filter((x) => x === p).length === parts[name].count);
  const margin = Math.max(isUsual ? 3 : 0.9, unsure || isUsual ? total * 0.12 : 0);
  const isNew = planPrice - best.price > margin;
  const places = isNew ? best.places : plan;
  if (!isNew && new Set(plan).size === PART_ORDER.length) return parts;

  // The number of the last question of each part, so one that was not found still leaves its place.
  const counts = [0, 0, 0];
  let [part, last, base, before] = [-1, 0, 0, 0];
  marks.forEach((m, i) => {
    if (places[i] !== part) { base = m.n > before ? before : 0; part = places[i]; last = 0; }
    last = m.n && m.n - base > last ? m.n - base : last + 1;
    before = m.n || before + 1;
    counts[part] = last;
  });
  PART_ORDER.forEach((_, p) => { const found = places.filter((x) => x === p).length; if (counts[p] > found * 1.5 + 2) counts[p] = found; });
  Object.entries(printed).forEach(([heading, count]) => {
    const under = places.filter((_, i) => marks[i].part === Number(heading));
    const p = under.length ? under[0] : Number(heading);
    if (under.every((x) => x === p) && (under.length || !isNew)) counts[p] = Math.max(counts[p], count);
  });
  if (isNew) marks.forEach((m, i) => { if (!('heading' in m)) m.heading = m.part; m.part = places[i]; });
  return Object.fromEntries(PART_ORDER.map((name, p) => [name, { ...parts[name], count: counts[p] }]));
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
