// Papers "with answers" often print the right option in color, highlighted or underlined, or somebody drew a ring around it. This finds those marks
// and then removes them from the page, so the pictures used for practice do not show the answer.
import { PART_ORDER } from './exam-format.js';
import { planParts } from './paper-parts.js';
import { circled, eraseRings, findRings, ringed } from './pen-marks.js';

const COLORS = { red: (r, g, b) => r > g + 60 && r > b + 60, blue: (r, g, b) => b > r + 60 && b > g + 20, green: (r, g, b) => g > r + 50 && g > b + 20, yellow: (r, g, b) => r > 190 && g > 190 && b < 150 };

// isLoose: in a photo the dot after the letter often gets lost, "C4" is "C. 4".
function optionLetters(line, small = false, isLoose = false) {
  if (isLoose) return line.items.flatMap(({ str, x, h }) => (/^[ABCD](?!\p{L})/u.test(str) ? [{ letter: str[0], x, y: line.y, h }] : []));
  const [one, any] = small ? [/^[abcd]$/, /(?:^|\s)([abcd])\s*[.)]/g] : [/^[ABCD]$/, /(?:^|\s)([ABCD])\s*[.)]/g];
  return line.items.flatMap((item, i) => {
    const single = one.test(item.str.trim()) && /^\s*[.)]/.test(line.items[i + 1]?.str || '');
    if (single) return [{ letter: item.str.trim(), x: item.x, y: line.y, h: item.h }];
    return [...item.str.matchAll(any)].map((m) => ({ letter: m[1], x: item.x + ((m.index + m[0].indexOf(m[1])) / item.str.length) * item.w, y: line.y, h: item.h }));
  });
}

function look(ctx, { x, y, h }) {
  const width = Math.max(4, Math.round(h * 0.7));
  const { data } = ctx.getImageData(Math.round(x), Math.round(y - h * 0.75), width, Math.max(2, Math.round(h * 0.75)));
  const seen = {};
  for (let i = 0; i < data.length; i += 4) for (const [name, is] of Object.entries(COLORS)) if (is(data[i], data[i + 1], data[i + 2])) { seen[name] = (seen[name] || 0) + 1; break; }
  const color = Object.entries(seen).find(([name, n]) => n >= (name === 'yellow' ? data.length / 16 : 6))?.[0] || 'plain';
  const below = Math.max(2, Math.round(h * 0.3));
  const under = ctx.getImageData(Math.round(x), Math.round(y) + 1, width, below).data;
  let line = -1;
  for (let row = 0; row < below && line < 0; row++) {
    let dark = 0;
    for (let col = 0; col < width; col++) if (under[(row * width + col) * 4] + under[(row * width + col) * 4 + 1] + under[(row * width + col) * 4 + 2] < 480) dark++;
    if (dark >= width * 0.85) line = Math.round(y) + 1 + row;
  }
  return { color, line };
}

const oddOne = (values) => {
  const i = values.findIndex((v) => values.filter((o) => o === v).length === 1);
  return i >= 0 && new Set(values).size === 2 ? i : -1;
};

function eraseLine(canvas, x, row) {
  const ctx = canvas.getContext('2d');
  const { data } = ctx.getImageData(0, row, canvas.width, 1);
  const dark = (c) => c >= 0 && c < canvas.width && data[c * 4] + data[c * 4 + 1] + data[c * 4 + 2] < 480;
  let from = Math.round(x) + 2;
  let to = from;
  while (dark(from - 1)) from--;
  while (dark(to + 1)) to++;
  ctx.fillStyle = '#fff';
  ctx.fillRect(from - 1, row - 1, to - from + 3, 4);
}

function dropColors(canvas) {
  const ctx = canvas.getContext('2d');
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    const low = Math.min(data[i], data[i + 1], data[i + 2]);
    if (Math.max(data[i], data[i + 1], data[i + 2]) - low < 40) continue;
    // Black on a yellow highlight: the edges of the letters keep their own gray, or the marked option would look bolder.
    if (Math.abs(data[i] - data[i + 1]) < 30 && data[i + 2] < data[i]) { data[i] = data[i + 1] = data[i + 2] = Math.max(data[i], data[i + 1]); continue; }
    const light = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11 > 190;
    data[i] = data[i + 1] = data[i + 2] = light ? 255 : low;
  }
  ctx.putImageData(image, 0, 0);
}

// The letters of each question, in reading order. In a photo one of the four can be misread, three still tell which one stands out.
function lettersOf(pages, marks, mark, small, isPicture, isLoose = false) {
  const next = marks[marks.indexOf(mark) + 1] || { page: pages.length - 1, y: Infinity };
  const letters = [];
  for (let p = mark.page; p <= next.page; p++) {
    for (const line of pages[p].lines) if ((p > mark.page || line.y > mark.y) && (p < next.page || line.y <= next.y)) optionLetters(line, small, isLoose).forEach((l) => letters.push({ ...l, page: p }));
  }
  const last = letters.slice(-4);
  const all = small ? 'abcd' : 'ABCD';
  const word = last.map((l) => l.letter).join('');
  if (word === all) return last;
  const three = letters.slice(-3);
  if (!isPicture || small) return [];
  const loose = isLoose ? [] : lettersOf(pages, marks, mark, small, isPicture, true);
  if (loose.length) return loose;
  return /^(ABC|ABD|ACD|BCD)$/.test(three.map((l) => l.letter).join('')) ? three : [];
}

const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
const QUESTION = /^c[âa]u/i;

// The mark of each question under its name in the exam, such as truefalse-2.
export function byName(marks, parts) {
  const questions = marks.filter((m) => m.kind === 'question');
  return new Map(planParts(questions, parts).places.map(({ part, n }, i) => [`${PART_ORDER[part]}-${n}`, questions[i]]));
}

// A key filled in by hand on the printed exam: the exam itself knows where the letters are, also when a ring or an unusual font makes them hard to read.
// The two are laid over each other by the questions both show. Gives a function for the letters of one question on the pages of the key: A to D, or a to d of a true/false question. [] when they are not known.
export function overlay(pages, marks, sheet, parts) {
  const byPlace = (list) => byName(list, parts);
  const headOf = (all, mark) => {
    const line = all[mark.page].lines.find((l) => l.y > mark.y && QUESTION.test(l.text));
    const word = line?.items.find((i) => QUESTION.test(i.str.trim()));
    return word && { x: word.x, y: line.y, page: mark.page };
  };
  const [there, here] = [byPlace(sheet.marks), byPlace(marks)];
  const pairs = [...there].flatMap(([name, mark]) => { const [a, b] = [headOf(sheet.pages, mark), here.has(name) && headOf(pages, here.get(name))]; return a && b ? [{ a, b }] : []; });
  const fits = sheet.pages.map((_, p) => {
    const onPage = pairs.filter(({ a }) => a.page === p);
    const page = middle(onPage.map(({ b }) => b.page));
    const same = onPage.filter(({ b }) => b.page === page);
    const slopes = same.flatMap((s, i) => same.slice(i + 1).filter((o) => o.a.y - s.a.y > 20).map((o) => (o.b.y - s.b.y) / (o.a.y - s.a.y)));
    if (!slopes.length) return null;
    const size = middle(slopes);
    const [left, top] = [middle(same.map(({ a, b }) => b.x - a.x * size)), middle(same.map(({ a, b }) => b.y - a.y * size))];
    const isClose = same.filter(({ a, b }) => Math.abs(a.y * size + top - b.y) < 8 && Math.abs(a.x * size + left - b.x) < 12).length;
    return isClose >= 2 && isClose > same.length / 2 ? { page, size, left, top } : null;
  });
  // spot: where a point of the exam is on the key, or null.
  const spot = ({ page: p, x, y, h }) => { const fit = fits[p]; return fit && { x: x * fit.size + fit.left, y: y * fit.size + fit.top, h: h * fit.size, page: fit.page }; };
  const lettersAt = (n, part = 'choice') => {
    const mark = there.get(`${part}-${n}`);
    const four = mark ? lettersOf(sheet.pages, sheet.marks, mark, part === 'truefalse', false) : [];
    return four.length === 4 && four.every((l) => fits[l.page]) ? four.map((l) => { const { page, size, left, top } = fits[l.page]; return { letter: l.letter, x: l.x * size + left, y: l.y * size + top, h: l.h * size, page }; }) : [];
  };
  return Object.assign(lettersAt, { spot });
}

// Letters in an unusual font are misread in a picture ("4. 8. G. 0."), but options stand in columns: one, two or four in a row.
const MISREAD = [/^[A4^Á#][.,]/, /^[B8ß][.,]/, /^[CG][.,]/i, /^[D0OÐ][.,]/];
function columnsOf(pages) {
  const rows = pages.flatMap((p) => p.lines).map((line) => line.items.flatMap((i) => { const at = MISREAD.findIndex((r) => r.test(i.str)); return at < 0 ? [] : [{ at, x: i.x }]; }));
  const [fours, twos] = ['0123', '01|23'].map((want) => rows.filter((r) => r.length > 1 && want.split('|').includes(r.map((t) => t.at).join(''))));
  const first = middle([...fours, ...twos].map((r) => r[0].x));
  const third = middle([...fours.map((r) => r[2].x), ...twos.map((r) => r[1].x)]);
  if (fours.length + twos.length < 3) return null;
  return [first, fours.length ? middle(fours.map((r) => r[1].x)) : (first + third) / 2, third, fours.length ? middle(fours.map((r) => r[3].x)) : third + (third - first) / 2];
}
function byLayout(pages, marks, mark, columns) {
  if (!columns) return [];
  const next = marks[marks.indexOf(mark) + 1] || { page: pages.length - 1, y: Infinity };
  const rows = [];
  for (let page = mark.page; page <= next.page; page++) for (const line of pages[page].lines) {
    if ((page === mark.page && line.y <= mark.y) || (page === next.page && line.y > next.y)) continue;
    const h = line.items[0]?.h || line.height;
    const starts = columns.map((c, i) => line.items.some((item, k) => item.x > c - h * 0.9 && item.x < c + h * 1.8 && (k ? line.items[k - 1].x + line.items[k - 1].w < item.x - h * 0.6 : !i)));
    if (starts.some(Boolean)) rows.push({ starts, y: line.y, h, page, isShort: (line.items[0]?.str.length || 0) <= 4 });
  }
  const place = (row, column, i) => ({ letter: 'ABCD'[i], x: columns[column], y: row.y, h: row.h, page: row.page });
  const wide = rows.filter((r) => r.starts.filter(Boolean).length >= 3).at(-1);
  if (wide) return [0, 1, 2, 3].map((i) => place(wide, i, i));
  const pairs = rows.filter((r) => r.starts[0] && r.starts[2]).slice(-2);
  if (pairs.length === 2) return [0, 1, 2, 3].map((i) => place(pairs[i >> 1], i % 2 ? 2 : 0, i));
  const single = rows.filter((r) => r.starts[0]);
  const four = single.length === 4 ? single : single.filter((r) => r.isShort);
  return four.length === 4 ? four.map((r, i) => place(r, 0, i)) : [];
}

// True/false questions: the statements that look different from most are the true ones.
function takeMarkedStatements(pages, marks, questions) {
  const all = questions.map((mark) => {
    const four = lettersOf(pages, marks, mark, true);
    return four.length ? four.map((l) => ({ ...l, ...look(pages[l.page].canvas.getContext('2d'), l) })) : null;
  });
  const seen = all.flat().filter(Boolean);
  const kinds = seen.map((s) => (s.line >= 0 ? 'line' : s.color));
  // A highlight or an underline is always a mark; a color only when it is the rarer one.
  const usual = [...new Set(kinds)].filter((k) => k !== 'yellow' && k !== 'line').sort((a, b) => kinds.filter((k) => k === b).length - kinds.filter((k) => k === a).length)[0];
  const isTrue = (s) => (s.line >= 0 ? 'line' : s.color) !== usual;
  const marked = seen.filter(isTrue);
  // Everything marked, or next to nothing: that is decoration, not a key.
  if (marked.length < 2 || marked.length < seen.length / 6 || !usual) return { answers: questions.map(() => null), marked: [] };
  return { answers: all.map((four) => four && four.map(isTrue)), marked };
}

// marks: sorted. parts: the parts of the paper; multiple choice comes first, then true/false.
// sheet: { pages, marks } of the exam, when this is its key in pictures. isKey: the marks may stay on the pages.
// Returns { choice, truefalse }: a letter or four true/false values under the printed number (Câu 1 first), null where nothing stands out.
export function takeMarkedOptions(pages, marks, parts, isPicture = false, sheet = null, isKey = false) {
  const count = parts.choice.count;
  const questions = marks.filter((m) => m.kind === 'question');
  // A question that was not found leaves its place empty, so the answers after it stay with their own numbers.
  const { numbers, places } = planParts(questions, parts);
  const inPart = (part) => questions.filter((_, i) => places[i].part === part);
  // Questions from several papers keep their printed numbers, so the last number says nothing about how many there are.
  const isCollected = questions.some((m) => m.place);
  const total = isCollected ? inPart(0).length : count;
  const second = takeMarkedStatements(pages, marks, inPart(1));
  const truefalse = Array(parts.truefalse.count).fill(null);
  numbers.truefalse.forEach((n, i) => { truefalse[n - 1] = second.answers[i]; });
  const answers = Array(count).fill(null);
  const lines = [];
  const rings = pages.flatMap((p, page) => (p.rings || findRings(p.canvas)).map((r) => ({ ...r, page })));
  const used = [];
  const placed = isPicture && sheet ? overlay(pages, marks, sheet, parts) : () => [];
  const columns = isPicture ? columnsOf(pages) : null;
  const byHand = rings.length >= Math.max(3, total / 3);
  let colored = false;
  inPart(0).forEach((mark, i) => {
    const n = numbers.choice[i] - 1;
    let known = placed(n + 1);
    const read = lettersOf(pages, marks, mark, false, isPicture);
    if (!known.length && !read.length && byHand) known = byLayout(pages, marks, mark, columns);
    const four = known.length ? known : read;
    if (!four.length) return;
    const hit = ringed(four, rings, known.length > 0);
    if (hit?.letter) { answers[n] = hit.letter; used.push(hit.ring); return; }
    // Between rings, a letter in the color of the pen is one that was crossed out.
    if (known.length && byHand) {
      const drawn = byLayout(pages, marks, mark, columns);
      const second = [read.length && ringed(read, rings), drawn.length && ringed(drawn, rings, true)].find((r) => r?.letter);
      if (second) used.push(second.ring);
      const canvasOf = (page) => pages[page].canvas;
      answers[n] = second?.letter || circled(four, canvasOf) || (drawn.length ? circled(drawn, canvasOf) : null);
      return;
    }
    const seen = four.map((l) => look(pages[l.page].canvas.getContext('2d'), l));
    const byColor = oddOne(seen.map((s) => s.color));
    const byLine = oddOne(seen.map((s) => s.line >= 0));
    if (byColor >= 0 && seen[byColor].color !== 'plain') { answers[n] = four[byColor].letter; colored = true; }
    if (byLine >= 0 && seen[byLine].line >= 0) { answers[n] ??= four[byLine].letter; lines.push({ ...four[byLine], line: seen[byLine].line }); }
  });
  // A few hits by chance are not an answer key.
  if (count && answers.filter(Boolean).length < (isCollected ? total / 4 : Math.max(3, count / 3))) return { choice: Array(count).fill(null), truefalse: [] };
  if (isKey) return { choice: answers, truefalse };
  second.marked.forEach((s) => { if (s.line >= 0) lines.push(s); else colored = true; });
  lines.forEach((l) => eraseLine(pages[l.page].canvas, l.x, l.line));
  pages.forEach((p, page) => eraseRings(p.canvas, rings.filter((r) => r.page === page && used.some((u) => u.color === r.color))));
  if (colored) pages.forEach((p) => dropColors(p.canvas));
  return { choice: answers, truefalse };
}
