// Finds the answer key inside a paper: tables, "1.B 2.A" lists, one line per question, or "Chọn B" in the solutions.
// The kind of answer tells the part: a letter A-D, four Đ/S, or a number.
// lines: [{ text, items: [{ x, w, str }] }] in reading order.

import { readChoices, readTrueFalse } from './answer-key.js';
import { PART_ORDER } from './exam-format.js';
import { examNumber, partOfHeading } from './paper-parts.js';

const NUMBER = /^[-−–]?\d+(?:[.,]\d+)?$/;
const LEAD = /^(câu|hỏi|số|stt|tt|đáp|án|đ\/a|đa|chọn|trả|lời|kết|quả|mã|đề|thi|phần|:|\|)$/i;
const CORNER = /^(câu|đề|mã)[\\/|](câu|đề|mã)$/i;     // "Đề\câu" in the corner of a table
const isLead = (t) => LEAD.test(t) || CORNER.test(t) || /^[a-d][).:]?$/.test(t);
const KEY_HEADING = /^(bảng\s+)?(đáp án|hướng dẫn|lời giải|key)|^[-–—_.\s]*hết[-–—_.\s]*$/i;
const IN_QUESTION = /^(lời giải|hướng dẫn giải|đáp án\s*[:=.])/i;     // under a question these open its own solution, not the key of the paper
const PAPER_CODE = /mã\s+đề(?:\s+thi)?\s*[:.]?\s*(\d{3,4})(?!\d)/i;
const PAPER_NUMBER = /^đề\s+(?:thi\s+)?(?:số\s+)?0?(\d{1,2})\s*[.:]?$/i;

const wordsOf = (line) => line.items.flatMap(({ x, w, str }) => [...str.matchAll(/\S+/g)].map((m) => ({ text: m[0].normalize('NFC'), x: x + ((m.index + m[0].length / 2) / str.length) * w })));

// Lets plain text go through the same reader as a page.
export const textLines = (text) => text.split('\n').filter((t) => t.trim()).map((t) => ({ text: t.trim().replace(/\s+/g, ' '), items: [{ x: 0, w: t.length * 10, str: t }] }));

const oneTruth = (t) => (/^(đ|đúng)$/i.test(t) ? true : /^(s|sai)$/i.test(t) ? false : null);
const fourTruths = (t) => {
  const s = t.replace(/[-–,;/\s]/g, '').toUpperCase().replace(/ĐÚNG/g, 'Đ').replace(/SAI/g, 'S');
  return /^[ĐDS]{4}$/.test(s) ? [...s].map((c) => c !== 'S') : null;
};
const cleanNumber = (t) => t.replace(/[−–]/g, '-').replace('.', ',');

// The code printed on the paper itself, as "101", or "#1" for "Đề số 1".
export function paperCode(lines) {
  const first = lines.findIndex((l) => /^câu\s*1\s*[.:)]/i.test(l.text));
  const code = lines.slice(0, 60).map((l) => PAPER_CODE.exec(l.text)?.[1]).find(Boolean);
  if (code) return String(Number(code));
  const number = lines.slice(0, Math.max(0, first)).map((l) => PAPER_NUMBER.exec(l.text)?.[1] || examNumber(l.text)).find(Boolean);
  return number ? `#${Number(number)}` : null;
}

// Returns { choice: [...], truefalse: [...], short: [...] } with null where nothing was found,
// doubts: names like "choice-3" where the paper says two different things, codes: paper codes seen in a shared key.
export function findAnswers(lines, parts, code = null) {
  const found = { choice: new Map(), truefalse: new Map(), short: new Map() };
  const doubts = new Set();
  const codes = new Set();
  const before = { choice: 0, truefalse: parts.choice.count, short: parts.choice.count + parts.truefalse.count };

  // Parts II and III may start again from 1 or carry on from the part before.
  const place = (part, n) => [n, n - before[part]].find((m) => m >= 1 && m <= parts[part].count) || null;
  function put(part, n, value, sure) {
    const at = place(part, n);
    if (!at) return;
    const old = found[part].get(at);
    if (old && JSON.stringify(old.value) !== JSON.stringify(value)) {
      doubts.add(`${part}-${at}`);
      if (old.sure >= sure) return;
    }
    if (!old || sure > old.sure) found[part].set(at, { value, sure });
  }
  function putCell(n, text, sure = 2) {
    const four = fourTruths(text);
    if (/^[ABCD]$/.test(text)) put('choice', n, text, sure);
    else if (four) put('truefalse', n, four, sure);
    else if (NUMBER.test(text)) put('short', n, cleanNumber(text), sure);
    else return false;
    return true;
  }

  let inKey = false;       // past a heading such as "ĐÁP ÁN"
  let otherPaper = false;  // inside the answers of another paper code
  const used = PART_ORDER.filter((p) => parts[p].count);
  const single = used.length === 1 ? used[0] : null;     // a paper with one kind of question needs no headings
  let part = single;
  let table = null;
  let current = null;      // question whose solution is being read

  // One word per column goes in order; otherwise each word goes to the nearest column.
  const cellsOf = (words, columns) => {
    if (words.length === columns.length) return words.map((w) => w.text.replace(/^[a-d][).:]/, ''));
    const gap = Math.min(...columns.slice(1).map((c, i) => c.x - columns[i].x));
    const cells = columns.map(() => '');
    for (const w of words) {
      const best = columns.reduce((a, c, i) => (Math.abs(c.x - w.x) < Math.abs(columns[a].x - w.x) ? i : a), 0);
      if (Math.abs(columns[best].x - w.x) < gap * 0.55) cells[best] += w.text.replace(/^[a-d][).:]/, '');
    }
    return cells;
  };

  function readTableRow(words) {
    const label = words[0]?.text || '';
    if (table.byCode) {
      const [, digits, letter] = /^(\d{1,2})([a-d]?)[).:]?$/.exec(/^câu$/i.test(label) ? words[1]?.text || '' : label) || [];
      const cells = cellsOf(words.slice(/^câu$/i.test(label) ? 2 : 1), table.columns);
      if (!digits && !/^[a-d][).:]?$/.test(label)) return false;
      const n = digits ? Number(digits) : table.last;
      table.last = n;
      const column = table.columns.findIndex((c) => String(Number(c.text)) === code);
      if (column < 0) return true;
      const cell = cells[column];
      const truth = oneTruth(cell);
      if (truth !== null && (letter || !digits || table.rows)) {
        const statement = letter || label[0];
        table.rows = { ...(table.rows?.n === n ? table.rows : { n }), [statement]: truth };
        if ('abcd'.split('').every((s) => s in table.rows)) put('truefalse', n, 'abcd'.split('').map((s) => table.rows[s]), 2);
        return true;
      }
      return putCell(n, cell);
    }
    // Rows of several papers under one header: keep only the row of this paper.
    const rowCode = /^\d{3,4}$/.test(label) && words.length > table.columns.length ? String(Number(label)) : null;
    if (rowCode) {
      codes.add(rowCode);
      if (rowCode !== code) return true;
    }
    const answers = cellsOf(words.slice(rowCode ? 1 : 0).filter((w, i) => !(i < 3 && isLead(w.text)) && !/^[a-d][).:]?$/.test(w.text)), table.columns);
    const filled = answers.filter(Boolean);
    if (filled.length < table.columns.length / 2) return false;
    if (filled.every((t) => oneTruth(t) !== null)) {
      (table.truths ||= []).push(answers.map(oneTruth));
      if (table.truths.length === 4) table.columns.forEach((c, i) => { const four = table.truths.map((r) => r[i]); if (!four.includes(null)) put('truefalse', c.n, four, 2); });
      return true;
    }
    const kinds = new Set(filled.map((t) => (/^[ABCD]$/.test(t) ? 'choice' : fourTruths(t) ? 'truefalse' : NUMBER.test(t) ? 'short' : 'none')));
    if (kinds.has('none') || kinds.size > 1) return false;
    // Two rows of numbers without a label are an answer key only when they cover the whole part.
    if (kinds.has('short') && !table.named && table.columns.length !== parts.short.count) return false;
    table.columns.forEach((c, i) => answers[i] && putCell(c.n, answers[i]));
    return true;
  }

  function startTable(words) {
    const rest = words.filter((w, i) => !(i < 4 && isLead(w.text)));
    const named = rest.length < words.length;
    if (rest.length < 2 || !rest.every((w) => /^\d{1,4}$/.test(w.text)) || (!named && !inKey)) return false;
    const values = rest.map((w) => Number(w.text));
    if (rest.every((w) => w.text.length >= 3) && (/^(câu|mã|đề)$/i.test(words[0].text) || CORNER.test(words[0].text))) {
      values.forEach((v) => codes.add(String(v)));
      table = { byCode: true, columns: rest, misses: 0 };
      return true;
    }
    if (/^(đáp|đ\/a|đa|chọn|trả|kết)$/i.test(words[0].text) || !values.every((v, i) => !i || v === values[i - 1] + 1) || values.at(-1) > 99) return false;
    table = { columns: rest.map((w, i) => ({ n: values[i], x: w.x })), named, misses: 0 };
    return true;
  }

  // "1.B 2.A 3.C", "Câu 1: ĐSĐĐ", "1. a) Đ b) S c) Đ d) Đ", "Câu 1: 4,8; Câu 2: 540". The line must hold nothing else.
  function readPairs(text) {
    const t = text.replace(/Đúng|ĐÚNG/g, 'Đ').replace(/Sai|SAI/g, 'S').replace(/(\d)\s*([a-d])\s*[).:\-–]*\s*(?=[ĐS](?!\p{L}))/gu, '$1 $2)').replace(/(^|[\s,;ĐS])[a-d]\s*[).:\-–]\s*(?=[ĐS])/g, '$1');
    const tries = [
      [/(?:câu\s*)?(\d{1,2})\s*[.:)\-–]?\s*([ABCD])(?![\p{L}\d])/giu, (v) => (/[ABCD]/.test(v) ? v : null)],
      [/(?:câu\s*)?(\d{1,2})\s*[.:)\-–]?\s*((?:[ĐDS][\s,;\-–]*){4})(?!\p{L})/giu, (v) => v],
      [/câu\s*(\d{1,2})\s*[.:)\-–]?\s*([-−–]?\d+(?:[.,]\d+)?)(?![\d,.]*\d)/giu, (v) => v],
      ...(part === 'short' && inKey ? [[/(?:câu\s*)?(\d{1,2})\s*(?:[:)]|\.(?=\s))\s*([-−–]?\d+(?:[.,]\d+)?)(?=$|[\s;])/giu, (v) => v], [/^(\d{1,2})\s*[.:)\-–]?\s+([-−–]?\d+(?:[.,]\d+)?)$/gu, (v) => v]] : []),
    ];
    for (const [pattern, keep] of tries) {
      const pairs = [...t.matchAll(pattern)].map((m) => [Number(m[1]), keep(m[2])]).filter(([, v]) => v);
      if (!pairs.length || /[\p{L}\d]/u.test(t.replace(pattern, ''))) continue;
      if (pairs.length < 3 && !inKey && !/^câu/i.test(t)) continue;
      pairs.forEach(([n, v]) => putCell(n, v.replace(/[\s,;]+$/, '')));
      return true;
    }
    return false;
  }

  function readSolution(text) {
    const key = /<?\s*key\s*[=:]\s*([^\s>]+)/i.exec(text)?.[1];
    if (key && putCell(current.n, key)) return;
    const chosen = [...text.matchAll(/(?:chọn|Chọn|CHỌN|đáp án|Đáp án|ĐÁP ÁN)(?:\s+(?:đáp án|phương án|đúng|là))*\s*[:.]?\s*([ABCD])(?![\p{L}\d])(?!\s*(?:sai|không))/gu)].at(-1)?.[1];
    if (chosen && (!part || part === 'choice')) put('choice', current.n, chosen, 1);
    if (!part || part === 'truefalse') {
      for (const m of text.matchAll(/(?:^|[\s;,.(])([a-dA-D])\s*[).:\-–]\s*(Đúng|ĐÚNG|đúng|Sai|SAI|sai|Đ|S)(?![\p{L}\d])/gu)) current.truths[m[1].toLowerCase()] ??= oneTruth(m[2]);
      const four = 'abcd'.split('').map((s) => current.truths[s]);
      if (four.every((v) => typeof v === 'boolean')) put('truefalse', current.n, four, 1);
      const whole = /đáp án\s*[:.]?\s*((?:[ĐS][\s,;\-–]*){4})(?!\p{L})/iu.exec(text);
      if (whole && fourTruths(whole[1])) put('truefalse', current.n, fourTruths(whole[1]), 1);
    }
    if (part === 'short') {
      const value = /(?:đáp án|đáp số|trả lời|kết quả|đs)\s*[:=]\s*([-−–]?\s?\d+(?:[.,]\d+)?)/iu.exec(text)?.[1];
      if (value) put('short', current.n, cleanNumber(value.replace(/\s/g, '')), 1);
    }
  }

  for (const line of lines) {
    let { text } = line;
    let words = wordsOf(line);
    if (KEY_HEADING.test(text) && text.length < 70 && !(current && IN_QUESTION.test(text))) inKey = true;
    const heading = text.length < 160 && /^phần\s*(i{1,3}|[123])(?![\p{L}\d])/iu.exec(text);
    if (heading) {
      part = PART_ORDER[partOfHeading((Number(heading[1]) || heading[1].length) - 1, parts)];
      table = null;
      current = null;
      // "PHẦN I. 1.B 2.A 3.C": the answers can follow on the same line.
      readPairs(text.slice(heading[0].length).replace(/^[\s.:)\-–]+/, ''));
      continue;
    }
    if (startTable(words)) continue;
    const label = (code?.startsWith('#') ? PAPER_NUMBER : PAPER_CODE).exec(text);
    if (label) {
      const name = `${code?.startsWith('#') ? '#' : ''}${Number(label[1])}`;
      if (!code?.startsWith('#')) codes.add(name);
      otherPaper = !!code && name !== code;
      text = text.replace(label[0], '').replace(/^\s*[:.\-–]\s*/, '');
      words = words.slice(label[0].split(/\s+/).length);
      if (!text.trim()) continue;
    }
    if (otherPaper) continue;
    if (table) {
      if (readTableRow(words)) { table.misses = 0; continue; }
      if (++table.misses > 2) table = null;
    }
    if (readPairs(text)) continue;
    const question = /^câu\s*(\d{1,2})(?!\d)/i.exec(text);
    if (question) {
      current = { n: Number(question[1]), truths: {} };
      if (text.length > 30) inKey = false;     // full solutions follow, their tables are not the key
    }
    if (current) readSolution(text);
  }

  const list = (p) => Array.from({ length: parts[p].count }, (_, i) => found[p].get(i + 1)?.value ?? null);
  return { choice: list('choice'), truefalse: list('truefalse'), short: list('short'), doubts, codes: [...codes] };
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
export function readTyped(text, parts, code = null) {
  const clean = text.normalize('NFC');
  const result = findAnswers(textLines(`ĐÁP ÁN\n${clean}`), parts, code);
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
  const rows = clean.split('\n').map((t) => t.replace(/^\s*phần\s*(i{1,3}|[123])\s*[.:)\-–]*/i, '').trim()).filter(Boolean);
  const bare = { choice: '', truefalse: '', short: [] };
  for (const row of rows) {
    if (/^[abcd?\s,.;-]+$/i.test(row) && /[abcd]/i.test(row)) bare.choice += row;
    else if (/^[đds?\s,.;-]+$/i.test(row)) bare.truefalse += ` ${row}`;
    else if (/^[-−–]?\d+(?:[.,]\d+)?(?:\s*(?:[;\n]|\s)\s*(?:[-−–]?\d+(?:[.,]\d+)?|\?))*\s*;?$/.test(row)) bare.short.push(row);
  }
  fill('choice', readChoices(bare.choice));
  fill('truefalse', readTrueFalse(bare.truefalse).groups);
  fill('short', bare.short.join(';').split(/[;\s]+/).filter(Boolean).map((t) => (t === '?' ? null : cleanNumber(t))));
  return result;
}
