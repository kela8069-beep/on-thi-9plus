// Finds the answer key inside a paper: tables, "1.B 2.A" lists, one line per question, or "Chọn B" in the solutions.
// The kind of answer tells the part: a letter A-D, four Đ/S, or a number.
// lines: [{ text, items: [{ x, w, str }], isRow, sheet, y, height }] in reading order. isRow: a row of a table, each item is one cell. sheet: the number of the drawn page.

import { readChoices, readTrueFalse } from './answer-key.js';
import { PART_ORDER } from './exam-format.js';
import { straighten } from './key-columns.js';
import { ESSAY, matchRows, questionOf, rowsOf, startOf } from './key-rows.js';
import { signsOf, tidy } from './key-signs.js';
import { answerIn, cleanNumber, isTorn } from './key-solutions.js';
import { tableReader } from './key-tables.js';
import { PART_SIGN, examNumber, headingIndex, isEssayHead, isRestOfNote, isShare, kindsNamed, partByHeading, partOfHeading, sectionOf } from './paper-parts.js';

const LEAD = /^(câu|hỏi|số|stt|tt|đáp|án|đ\/a|đa|chọn|trả|lời|kết|quả|mã|đề|thi|phần|:|\|)$/i;
const isLead = (t) => LEAD.test(t) || /^[a-d][).:]?$/.test(t);
const KEY_HEADING = /^(bảng\s+)?(đáp án|hướng dẫn|lời giải|key)|^[-–—_.\s]*hết[-–—_.\s]*$/i;
const SOLVING = /^\s*(?:lời\s+giải|hướng\s+dẫn|giải(?!\p{L}))/iu;
const IN_QUESTION = /^(lời giải|hướng dẫn giải|đáp án\s*[:=.])/i;     // under a question these open its own solution, not the key of the paper
const HEADING = new RegExp(`^(?:(?:(?:hướng dẫn\\s+|lời\\s+)?giải|(?:bảng\\s+)?đáp án)(?:\\s+chi tiết)?\\s*[:.–—-]?\\s*)?phần\\s*${PART_SIGN}[\\s.:)–-]*`, 'iu');
const PAPER_CODE = /mã\s+đề(?:\s+thi)?\s*[:.]?\s*(\d{3,4})(?!\d)/i;
const PAPER_LABEL = /(?:mã(?:\s+đề)?(?:\s+thi)?(?:\s+số)?\s*[:.]?\s*(\d{3,4})|^(?:đáp án\s+)?đề(?:\s+thi)?(?:\s+số)?\s*[:.]?\s*(\d{3}))(?!\d)/i;
const PAPER_NUMBER = /^đề\s+(?:thi\s+)?(?:số\s+)?0?(\d{1,2})\s*[.:]?$/i;
const QUESTION = /^(?:câu|bài)(?:\s+hỏi)?\s*(?:số\s*)?(\d{1,2})(?!\d)\s*(?:\([^)]{1,25}\)|\[[^\]]{1,25}\])?\s*[.:)–-]*\s*/iu;
const NUMBERED = /^(\d{1,2})\s*[.:)]\s*(?=\D)/;
const LONG = 30;             // a question or a solution, not an entry of a key
const PAGE_LINE = /^(?:.{0,60}[\s|–-])?trang\s*\d+(?:\s*\/\s*\d+)?(?:[\s|–-].{0,60})?$/i;     // "Trang 3/10 - Mã đề 0100"

// Raised digits, fractions and measurements make lines of numbers inside a solution. A row of a key comes from a ruled table, names its question, or has many entries.
const isKeyRow = (line, { signs, labels, shape }) => line.isRow || ((signs[0]?.isNamed || signs[0]?.isCode || labels.length > 0) && signs.length > 2 && !shape.includes('w')) || /^(?:N[CF]){3,}$/.test(shape)
  || (/^N{5,}$/.test(shape) && signs.every((s, i) => !i || s.n === signs[i - 1].n + 1));

// Lets plain text go through the same reader as a page.
export const textLines = (text) => text.split('\n').filter((t) => t.trim()).map((t) => ({ text: t.trim().replace(/\s+/g, ' '), items: [{ x: 0, w: t.length * 10, str: t }] }));

const fourTruths = (t) => {
  const s = t.replace(/[-–,;/\s]/g, '').toUpperCase().replace(/ĐÚNG/g, 'Đ').replace(/SAI/g, 'S');
  return /^[ĐDS]{4}$/.test(s) ? [...s].map((c) => c !== 'S') : null;
};

// In a collection the note of a question says where it comes from: "Câu 1. [Sở GD&ĐT Hà Nội, mã đề 1206, Câu 4]", "Nguồn: …". That code is no name of this paper, but the one in "ĐÁP ÁN (MÃ ĐỀ 101)" is.
const NOTE = /\[[^\]]*(?:\]|$)|\([^()]*(?:\)|$)|^[^[\]]*\]/g;
const SOURCE = /^(?:nguồn|trích|theo)(?!\p{L})/iu;
const withoutNotes = (text) => (SOURCE.test(text) || QUESTION.test(text) ? '' : text.replace(NOTE, (note) => (/\p{L}/u.test(note.replace(PAPER_LABEL, '')) ? ' ' : note)));

// The code printed on the paper itself, as "101", or "#1" for "Đề số 1".
export function paperCode(lines) {
  const first = lines.findIndex((l) => /^câu\s*1\s*[.:)]/i.test(l.text));
  const code = lines.slice(0, 60).map((l, i) => PAPER_CODE.exec(i < first ? l.text : withoutNotes(l.text))?.[1]).find(Boolean);
  if (code) return String(Number(code));
  const number = lines.slice(0, Math.max(0, first)).map((l) => PAPER_NUMBER.exec(l.text)?.[1] || examNumber(l.text)).find(Boolean);
  return number ? `#${Number(number)}` : null;
}

// Collects the answers. sure: 2 from a table or a list, 1 from the words of a solution. Two different ones make a doubt, the surer one stays.
// places: where the answer stands in the key. gaps: where an answer stands that could not be read, name -> [place, …].
// placeOf(part, n): the place of a question in the app when more than its kind and number are needed to tell, see key-rows.js. null: there is none, undefined: the two are enough.
function answerBook(parts, placeOf = () => undefined) {
  const found = { choice: new Map(), truefalse: new Map(), short: new Map() };
  const doubts = new Set();
  const places = new Map();
  const gaps = new Map();
  let statements = new Map();
  const before = { choice: 0, truefalse: parts.choice.count, short: parts.choice.count + parts.truefalse.count };
  // Parts II and III may start again from 1 or carry on from the part before.
  const atOf = (part, n) => { const own = placeOf(part, n); return own === undefined ? [n, n - before[part]].find((m) => m >= 1 && m <= parts[part]?.count) : own; };
  const keep = (map, name, boxes) => { const real = boxes.filter((b) => b?.sheet !== undefined); if (real.length) map.set(name, [...(map.get(name) || []), ...real]); };
  const book = {
    before, doubts, places, gaps,
    // An answer that is there, but that could not be read.
    miss(part, n, boxes = []) {
      const at = atOf(part, n);
      if (!at) return;
      keep(places, `${part}-${at}`, boxes);
      keep(gaps, `${part}-${at}`, boxes.slice(-1));
    },
    put(part, n, raw, sure, boxes = []) {
      const at = atOf(part, n);
      if (!at) return;
      keep(places, `${part}-${at}`, boxes);
      const value = part === 'short' ? cleanNumber(raw) : raw;
      const old = found[part].get(at);
      const isOther = old && JSON.stringify(old.value) !== JSON.stringify(value);
      if (isOther) book.doubt(part, n);
      if (!old || sure > old.sure || (sure === old.sure && isOther && sure < 2)) found[part].set(at, { value, sure: Math.max(sure, old?.sure || 0) });
    },
    doubt(part, n) { const at = atOf(part, n); if (at) doubts.add(`${part}-${at}`); },
    // One statement of a true/false question. It counts when all four are there.
    state(n, letter, value, boxes = []) {
      const own = statements.get(n) || { boxes: [] };
      own[letter] = value;
      own.boxes.push(...boxes);
      statements.set(n, own);
      if ('abcd'.split('').every((s) => s in own)) book.put('truefalse', n, 'abcd'.split('').map((s) => own[s]), 2, own.boxes);
    },
    turn() { statements = new Map(); },
    list: (part) => Array.from({ length: parts[part].count }, (_, i) => found[part].get(i + 1)?.value ?? null),
  };
  return book;
}

// The free place on a line after x, where the answer can be a picture.
const placeAfter = (line, x, next = Infinity) => ({ sheet: line.sheet, x0: x, x1: next, y0: line.y - line.height * 1.1, y1: line.y + line.height * 0.45, isInside: true });
const NOTHING = /(?:đáp\s*án|đáp\s*số|trả\s*lời|kết\s*quả|đs|kq)\s*(?:là\s*)?[:=.]?\s*[.;,]?\s*$/iu;
// "Đáp án: ." with nothing readable after it, or "Câu 3:" alone on its line: the place of the number. lines: of one solution.
function gapIn(lines) {
  const drawn = lines.filter(({ line }) => !line.isRow && line.sheet !== undefined && line.items.length);
  if (!drawn.length) return null;
  const { line, text } = drawn.findLast((l) => NOTHING.test(tidy(l.text))) || drawn[0];
  if (lines.length === 1 && !text.trim()) { const last = line.items.at(-1); return placeAfter(line, last.x + last.w); }
  if (!NOTHING.test(tidy(text))) return null;
  const at = line.items.findLastIndex((i) => /[\p{L}:=]/u.test(i.str));
  const { x, w, str } = line.items[at];
  return placeAfter(line, x + (str.trimEnd().replace(/[.;,]$/, '').length / str.length) * w, line.items[at + 1]?.x);
}

// Returns { choice: [...], truefalse: [...], short: [...] } with null where nothing was found,
// doubts: names like "choice-3" where the paper says two different things, codes: paper codes seen in a shared key.
// places, gaps: name -> boxes on the drawn pages, see answerBook.
// isKey: the lines are an answer file, not an exam. rows: of the exam, when its parts come back, see key-rows.js.
export function findAnswers(all, parts, code = null, isKey = false, rows = null) {
  const lines = straighten(all);
  if (!rows) return goThrough(lines, parts, code, isKey);
  // The first time only shows where the rows of the key begin.
  const own = rowsOf(goThrough(lines, parts, code, isKey, rows).numbers);
  const found = matchRows(own, rows);
  const begins = { on: new Map(), inside: new Map() };
  own.forEach(({ line, isInside }, i) => { const map = begins[isInside ? 'inside' : 'on']; map.set(line, [...(map.get(line) || []), found[i]]); });
  return goThrough(lines, parts, code, isKey, rows, begins);
}

const kindOf = (row) => { const kinds = new Set([...row.items.values()].map((q) => q.part)); return kinds.size === 1 ? [...kinds][0] : null; };

// begins: line -> the rows of the exam that are answered from there on. numbers, in what it returns: every question that is answered or solved here, see rowsOf.
function goThrough(lines, parts, code, isKey, rows = null, begins = null) {
  const used = PART_ORDER.filter((p) => parts[p].count);
  const single = used.length === 1 ? used[0] : null;     // a paper with one kind of question needs no headings
  let row;                 // of the exam: null for one it does not have, undefined when that is not known
  const book = answerBook(parts, (kind, n) => { const q = rows && questionOf(rows, row, kind, n); return q ? q.at : rows ? q : undefined; });
  const codes = new Set();
  const ask = lines.some((l) => QUESTION.test(l.text)) ? QUESTION : NUMBERED;
  const headings = new Set(lines.flatMap(({ text }) => { const sign = text.length < 160 && !isEssayHead(text) && HEADING.exec(text)?.[1]; return sign ? [headingIndex(sign)] : []; }).filter((i) => i !== null));
  let inKey = isKey;       // past a heading such as "ĐÁP ÁN"
  let isSolved = isKey;    // past the questions of the exam itself
  let asked = 0;
  const total = PART_ORDER.reduce((sum, p) => sum + parts[p].count, 0);
  let otherPaper = false;  // inside the answers of another paper code
  let part = single;
  let isHeaded = false;    // the parts have headings
  let round = 0;           // how many times the numbers of the questions started again
  let last = 0;
  // The question whose solution is being read: { n, lines: [{ line, text }], isEntry, isAsked }. isEntry: its answer stands beside its number. isAsked: the lines begin with the question itself.
  let current = null;
  let isLeft = false;      // inside a part that the exam does not have, such as its essay questions
  let section = null;      // the number of the last heading, from 0
  let opened = null;       // that heading, until the first number under it
  let here = null;         // the line that is being read
  const numbers = [];
  const note = (n, start = '') => {
    const old = numbers.at(-1);
    if (old?.n === n && old.spot === here) { old.start ||= start; return; }
    numbers.push({ n, section, start, spot: here, line: opened || here });
    opened = null;
  };
  // Side by side on one line: 1 2 3 4 | 1 2 3 4 5 6.
  const pass = (n) => { const inside = begins?.inside.get(here); if (inside?.length && n <= passed) row = inside.shift(); passed = n; note(n); };
  let passed = 0;
  const answers = {
    put(kind, n, ...rest) { pass(n); book.put(kind, n, ...rest); },
    miss(kind, n, ...rest) { pass(n); book.miss(kind, n, ...rest); },
    state(n, ...rest) { if (n !== passed) pass(n); book.state(n, ...rest); },
  };
  const tables = tableReader({ book: answers, parts, used, code, where: () => ({ part, inKey }), onCode: (c) => codes.add(c) });

  const partOf = (n) => (row ? row.items.get(n)?.part ?? null : part ?? (n > book.before.short ? 'short' : !isHeaded && round ? used[Math.min(round, used.length - 1)] : null));
  // What a heading says counts more than its number. In a paper without multiple choice "PHẦN I" and "PHẦN II" are its two parts.
  function partUnder(index, text) {
    const told = kindsNamed(text);
    if (told.length === 1 && parts[told[0]].count) return told[0];
    if (headings.size === used.length && headings.has(index)) return used[[...headings].sort((a, b) => a - b).indexOf(index)];
    return index > 2 ? null : PART_ORDER[partOfHeading(index, parts)];
  }
  function close() {
    if (current) {
      const own = partOf(current.n);
      const words = current.lines.map((l) => l.text).join('\n');
      const answers = answerIn(words, own, current.isAsked);
      if (answers.short !== null && isTorn(words, current.isAsked)) book.doubt('short', current.n);
      Object.entries(answers).forEach(([p, value]) => { if (value !== null) book.put(p, current.n, value, 1); });
      // In the exam itself a blank after "Đáp án:" is only the place to write in, unless a solution stands there.
      const from = current.isAsked ? current.lines.findIndex((l) => SOLVING.test(l.text)) : 0;
      const gap = own === 'short' && answers.short === null && from >= 0 && gapIn(current.lines.slice(from));
      if (gap) book.miss('short', current.n, [gap]);
    }
    current = null;
  }
  function turnTo(next) { close(); part = next; tables.heading(); book.turn(); }

  for (const [at, line] of lines.entries()) {
    let { text } = line;
    here = line;
    if (begins?.on.has(line)) { close(); [row] = begins.on.get(line); if (row) { part = kindOf(row); isLeft = false; } }
    passed = 0;
    if (text.length < 130 && PAGE_LINE.test(text)) continue;
    if (current && isShare(text, ` ${current.lines.map((l) => l.text).join(' ')}`, lines[at + 1]?.text)) { current.lines.push({ line, text }); continue; }
    let signs = signsOf(line);
    // "ĐÁP ÁN VÀ LỜI GIẢI" opens the key. "Đáp án B C A" is a row of it.
    if (KEY_HEADING.test(text) && text.length < 70 && !/[CFt]/.test(signs.shape) && !((current || isLeft) && IN_QUESTION.test(text)) && !isEssayHead(text)) {
      inKey = true;
      isSolved = true;
      if (!tables.isOpen()) { turnTo(row ? kindOf(row) : single); [isHeaded, isLeft, round, last, section] = [false, false, 0, 0, null]; }
    }

    const isNote = isRestOfNote(text, lines[at - 1]?.text);
    if (!isNote && isEssayHead(text)) { turnTo(null); [isLeft, section, opened] = [true, ESSAY, line]; continue; }
    const heading = !isNote && text.length < 160 && HEADING.exec(text);
    const index = heading ? headingIndex(heading[1]) : null;
    const isWordy = /w/.test(signs.shape) || (!signs.labels.length && /^N?(tt)?$/.test(signs.shape));     // not "Câu | Ý | Đúng | Sai"
    const kind = index !== null || isNote || !isWordy || ask.test(text) ? null : sectionOf(text)?.kind || (!current && text.length < 70 && !/[NCF]/.test(signs.shape.slice(1)) && partByHeading(text));
    if (index !== null || (kind && kind !== 'essay')) {
      const isSeveral = heading && HEADING.test(text.slice(heading[0].length));     // "PHẦN I | PHẦN II | PHẦN III" above one wide table
      const next = isSeveral ? single : index !== null ? partUnder(index, text) : kind;
      turnTo(row ? kindOf(row) : next);
      [isHeaded, isLeft, section, opened] = [true, next === null && !isSeveral, isSeveral ? null : index, line];
      if (index === null || isSeveral) continue;
      // "PHẦN I. 1.B 2.A 3.C": the answers can follow on the same line, or in the next cells.
      text = text.slice(heading[0].length);
      if (!text) continue;
      signs = signsOf(line.isRow && HEADING.test(line.items[0].str) ? { ...line, items: line.items.slice(1) } : textLines(text)[0]);
      if (!otherPaper && (rows ? row !== null : !isLeft) && tables.read(signs)) continue;
      if (!ask.test(text)) continue;
    }
    if (row === null || (isLeft && !rows)) continue;

    const isTable = /^K{2,}$/.test(signs.shape) || (tables.isOpen() && signs.shape.length > 4);
    const label = !isTable && (code?.startsWith('#') ? PAPER_NUMBER : PAPER_LABEL).exec(withoutNotes(text));
    if (label) {
      const name = `${code?.startsWith('#') ? '#' : ''}${Number(label[1] || label[2])}`;
      if (!code?.startsWith('#')) codes.add(name);
      otherPaper = !!code && name !== code;
      close();
      tables.close();
      book.turn();
      text = text.replace(label[0], '').replace(/^[\s:.\-–]+/, '');
      if (!text.trim()) continue;
      signs = signsOf(textLines(text)[0]);
    }
    if (otherPaper) continue;

    const question = !isNote && ask.exec(text);
    const n = question && Number(question[1]);
    if (question && (ask === QUESTION || n === last + 1 || n === 1)) {
      close();
      const isRead = tables.read(signs);
      if (isRead === 'table' || (isRead && !/^N(C|F|t{4}|[NMK])$/.test(signs.shape))) continue;
      note(n, isRead ? '' : startOf([text, ...lines.slice(at + 1, at + 4).map((l) => l.text)].join(' ')));
      if (n <= last) round += 1;
      last = n;
      if (!isRead) tables.close();
      if (text.length > LONG) inKey = false;     // full solutions follow, their tables are not the key
      asked += 1;
      if (asked > total) isSolved = true;
      current = { n, isEntry: !!isRead, isAsked: !isSolved, lines: isRead ? [] : [{ line, text: text.slice(question[0].length) }] };
      continue;
    }
    // What stands under a question belongs to its solution, unless it is a table or a list with numbers of its own.
    const mayBeRow = !current || (/[NK]/.test(signs.shape) && ((current.isEntry && !current.lines.length) || isKeyRow(line, signs)));
    if (mayBeRow && tables.read(signs)) { if (current) close(); continue; }
    if (current) { current.lines.push({ line, text }); if (text.length > LONG) inKey = false; }
  }
  close();
  return { choice: book.list('choice'), truefalse: book.list('truefalse'), short: book.list('short'), doubts: book.doubts, codes: [...codes], places: book.places, gaps: book.gaps, numbers };
}

// For questions collected from several papers: each is read alone, with what stands under it. list: [{ part, n, lines }], n: its number inside the part.
export function findInEach(list) {
  const all = { choice: [], truefalse: [], short: [], doubts: new Set(), codes: [], places: new Map(), gaps: new Map() };
  for (const { part, n, lines } of list) {
    if (!lines.length) continue;
    const at = Math.max(0, lines.findIndex((l) => QUESTION.test(l.text)));       // the sign of a root can stand above the first line
    const found = findAnswers([{ ...lines[at], text: `Câu 1. ${lines[at].text.replace(QUESTION, '')}` }, ...lines.filter((_, i) => i !== at)], Object.fromEntries(PART_ORDER.map((p) => [p, { count: Number(p === part) }])));
    all[part][n - 1] = found[part][0];
    if (found.doubts.size) all.doubts.add(`${part}-${n}`);
    for (const what of ['places', 'gaps']) if (found[what].has(`${part}-1`)) all[what].set(`${part}-${n}`, found[what].get(`${part}-1`));
  }
  return all;
}

// "1 2 3 … B A C …" (a table copied column by column) or "1 B 2 A 3 C …", whatever the line breaks.
function pairsIn(tokens, isValue) {
  const isNext = (i, step, k) => tokens[i + k * step] === String(Number(tokens[i]) + k);
  const pairs = [];
  for (let i = 0; i < tokens.length; i++) {
    if (!/^\d{1,2}$/.test(tokens[i])) continue;
    let run = 1;
    while (isNext(i, 1, run)) run += 1;
    let from = i + run;
    while (from < tokens.length && isLead(tokens[from]) && !isValue(tokens[from])) from += 1;
    const values = tokens.slice(from, from + run);
    if (run > 2 && values.length === run && values.every(isValue)) {
      values.forEach((v, k) => pairs.push([Number(tokens[i]) + k, v]));
      i = from + run - 1;
      continue;
    }
    let turns = 0;
    while (isNext(i, 2, turns) && isValue(tokens[i + turns * 2 + 1] ?? '')) turns += 1;
    if (turns > 2) for (let k = 0; k < turns; k++) pairs.push([Number(tokens[i]) + k, tokens[i + k * 2 + 1]]);
    if (turns > 2) i += turns * 2 - 1;
  }
  return pairs;
}

// Text typed or pasted by the user: everything findAnswers knows, tables that lost their shape, and bare rows such as "BACD", "ĐSĐĐ ĐSĐS" or "4,8; 540".
export function readTyped(text, parts, code = null, rows = null) {
  const clean = text.normalize('NFC');
  const result = findAnswers(textLines(`ĐÁP ÁN\n${clean}`), parts, code, false, rows);
  if (result.codes.length > 1) return result;
  const isEmpty = (part) => result[part].every((v) => v === null);
  const fill = (part, values) => { if (isEmpty(part)) values.slice(0, parts[part].count).forEach((v, i) => { result[part][i] = v; }); };
  const tokens = clean.replace(/(\d)\s*[.:)]\s+/g, '$1 ').split(/[\s;|]+/).filter(Boolean);
  const before = { choice: 0, truefalse: parts.choice.count, short: parts.choice.count + parts.truefalse.count };
  const kinds = { choice: (t) => /^[ABCD]$/.test(t), truefalse: (t) => !!fourTruths(t), short: (t) => /^[-−–]?\d+[.,]\d+$/.test(t) };
  for (const [part, isValue] of Object.entries(kinds)) {
    if (!isEmpty(part)) continue;
    for (const [n, v] of pairsIn(tokens, isValue)) {
      const at = [n, n - before[part]].find((m) => m >= 1 && m <= parts[part].count);
      if (at) result[part][at - 1] ??= part === 'choice' ? v : part === 'truefalse' ? fourTruths(v) : cleanNumber(v);
    }
  }
  const bare = { choice: '', truefalse: '', short: [] };
  for (const row of clean.split('\n').map((t) => t.replace(/^\s*phần\s*(i{1,3}|[123])\s*[.:)\-–]*/i, '').trim()).filter(Boolean)) {
    if (/^[abcd?\s,.;-]+$/i.test(row) && /[abcd]/i.test(row)) bare.choice += row;
    else if (/^[đds?\s,.;-]+$/i.test(row)) bare.truefalse += ` ${row}`;
    else if (/^[-−–]?\d+(?:[.,]\d+)?(?:\s*(?:[;\n]|\s)\s*(?:[-−–]?\d+(?:[.,]\d+)?|\?))*\s*;?$/.test(row)) bare.short.push(row);
  }
  fill('choice', readChoices(bare.choice));
  fill('truefalse', readTrueFalse(bare.truefalse).groups);
  fill('short', bare.short.join(';').split(/[;\s]+/).filter(Boolean).map((t) => (t === '?' ? null : cleanNumber(t))));
  return result;
}
