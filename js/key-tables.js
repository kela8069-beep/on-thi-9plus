// Reads tables and lists of answers. Every line comes as signs (key-signs.js); the shape of a line says what it is.
// Every answer is put down together with its places on the page, so its picture can be shown.
import { around } from './key-signs.js';

const NEAR = 0.55;           // of the distance between two columns
const MISSES = 2;            // lines in a table that may be something else
const ANSWER_LABEL = /^(đáp|phương|đ\/a|đa|đs|chọn|trả|kết|kq)/;
const CODE_LABEL = /^(câu|mã|đề)/;
const ROW_LABEL = /^(đáp|phương|đ\/a|đa|đs|chọn|trả|kết|kq|câu|mã|đề|ý|lệnh|mệnh|phát|nhận|khẳng)/;
const letters = 'abcd';

const isValue = (s) => 'CFtNMKP'.includes(s.form);
const codeOf = (raw) => String(Number(raw));
const gapOf = (columns) => Math.min(...columns.slice(1).map((c, i) => c.x - columns[i].x));

// The sign that belongs to each column, or null when the line does not fit: a sign in no column, or two in one.
function spread(signs, columns) {
  if (signs.length === columns.length) return signs;
  if (columns.length < 2 || signs.length > columns.length) return null;
  const gap = gapOf(columns);
  const cells = columns.map(() => null);
  for (const s of signs) {
    const best = columns.reduce((a, c, i) => (Math.abs(c.x - s.x) < Math.abs(columns[a].x - s.x) ? i : a), 0);
    if (Math.abs(columns[best].x - s.x) >= gap * NEAR || cells[best]) return null;
    cells[best] = s;
  }
  return cells;
}

// book: { put(part, n, value, sure, places), state(n, letter, value, places), miss(part, n, places) }, see answer-reader.js. used: the parts this paper has.
// where(): { part, inKey } as the headings say. code: the paper code of the user. onCode(code): called for each code seen.
export function tableReader({ book, parts, used, code, where, onCode }) {
  let table = null;
  let stack = null;          // a true/false question with one statement per line
  let last = 0;              // number of the last question

  // label: the sign with the number of the question. part: for an answer that could not be read.
  const putSign = (n, s, label, part = null) => {
    const places = [label, s].flatMap((o) => (o?.box ? [o.box] : []));
    if (s.form === 'C') book.put('choice', n, s.value, 2, places);
    else if (s.form === 'F') book.put('truefalse', n, s.value, 2, places);
    else if (s.form === 'P') book.miss(part || where().part, n, places);
    else book.put('short', n, s.raw, 2, places);
  };

  // The number of a question often stands in the middle of its four rows, so it is known only when all are read.
  // values: a sign for each question in the row, or null. n: the sign with the number of the question, if there is one. more: signs that belong to the row.
  function pile(letter, values, n, more = [], names = null) {
    const columns = values.length;
    if (!stack || stack.columns !== columns || letters.indexOf(letter) <= stack.rows.length - 1) stack = { columns, rows: [], boxes: [], n: null };
    if (letters[stack.rows.length] !== letter) { stack = null; return false; }
    stack.rows.push(values);
    stack.boxes.push(...[n, ...more].flatMap((s) => (s?.box ? [s.box] : [])));
    if (n) stack.n = n.n;
    if (stack.rows.length < 4) return true;
    const from = stack.n ?? last + 1;
    values.forEach((_, k) => {
      const four = stack.rows.map((r) => r[k]);
      const places = [...stack.boxes, ...(names ? [names[k].box] : []), ...four.flatMap((s) => (s?.box ? [s.box] : []))];
      const at = names ? names[k].n : from;
      if (four.every((s) => typeof s?.value === 'boolean')) book.put('truefalse', at, four.map((s) => s.value), 2, places);
      else if (four.some(Boolean)) book.miss('truefalse', at, places);
    });
    last = from;
    stack = null;
    return true;
  }

  function header({ signs, labels, shape }) {
    if (signs.length < 2) return null;
    const { inKey } = where();
    const isNamed = labels.some((l) => ANSWER_LABEL.test(l) || CODE_LABEL.test(l)) || signs.some((s) => s.isNamed);
    if (/^K{2,}$/.test(shape) && (labels.some((l) => CODE_LABEL.test(l)) || signs[0].isCode)) return { by: 'code', columns: signs.map((s) => ({ x: s.x, code: codeOf(s.raw), box: s.box })) };
    if ((!isNamed && !inKey) || labels.some((l) => ANSWER_LABEL.test(l)) && !/^(abcd)+$/.test(shape)) return null;
    // "Câu 6: 7" is an answer, and so are "Câu 6 | 7" and "6 | 7" under "Câu | Đáp án". "Câu 6 7 8" is the top of a table.
    const marked = signs.filter((s) => s.isLabel).length;
    const isEntry = (signs.length === 2 && signs[0].isNamed && !signs[1].isNamed) || (table?.by === 'pair' && !labels.length && !(signs.length % 2) && !signs[1].isNamed);
    if (/^N{2,}$/.test(shape) && !isEntry && (!marked || marked === signs.length) && signs.every((s, i) => !i || s.n === signs[i - 1].n + 1 || s.n === 1)) {
      const starts = signs.filter((s, i) => !i || s.n === 1).length;
      let group = -1;
      return { by: 'number', isNamed, columns: signs.map((s, i) => { if (!i || s.n === 1) group += 1; return { x: s.x, n: s.n, box: s.box, part: starts > 1 ? used[group] : null }; }) };
    }
    if (/^(abcd)+$/.test(shape)) return { by: 'letter', columns: signs.map((s) => ({ x: s.x, letter: s.form, box: s.box })) };
    if (/^(NaNbNcNd)+$/.test(shape)) return { by: 'statement', columns: signs.flatMap((s, i) => (i % 2 ? [{ x: s.x, n: signs[i - 1].n, letter: s.form, box: s.box }] : [])) };
    if (/^(tt)+$/.test(shape) && labels.length && signs.every((s, i) => s.value === !(i % 2))) return { by: 'tick', columns: signs.map((s) => ({ x: s.x, value: s.value, box: s.box })) };
    return null;
  }

  // Rows under "Câu 1 2 3 …": answers, or one statement of every question. A row can belong to one paper code.
  function numberRow(row) {
    let { signs } = row;
    if (row.labels.some((l) => !ROW_LABEL.test(l))) return false;
    const { columns } = table;
    const start = columns[0].x - (columns.length > 1 ? gapOf(columns) * NEAR : 0);
    // A name of the row that is not known, or half of one: "Đáp" above "án".
    if (/^w{1,2}[CFt]+$/.test(row.shape) && signs[row.shape.lastIndexOf('w')].x < start) signs = signs.filter((s) => s.form !== 'w');
    const isBefore = signs[0]?.x < start;
    if (signs[0]?.form === 'K' && (signs.length === columns.length + 1 || (isBefore && signs.length > 1))) {
      const own = codeOf(signs[0].raw);
      onCode(own);
      if (own !== code) return true;
      signs = signs.slice(1);
    }
    const said = signs.filter((s) => letters.includes(s.form));
    if (said.some((s) => s.form !== said[0].form) || (said.length && !letters.includes(signs[0].form))) return false;
    signs = signs.filter((s) => !letters.includes(s.form));
    if (!signs.length || !signs.every(isValue)) return false;
    const cells = spread(signs, columns);
    if (!cells || signs.length < columns.length / 2) return false;
    if (signs.some((s) => s.form === 't') && signs.every((s) => 'tP'.includes(s.form))) return pile(said[0]?.form || letters[stack?.rows.length ?? 0], cells, null, said, columns);
    // An answer that is a picture has the kind of the others in its row.
    const kinds = cells.map((s) => (!s || s.form === 'P' ? '' : s.form === 'C' ? 'choice' : s.form === 'F' ? 'truefalse' : s.form === 't' ? 'none' : 'short'));
    const known = [...new Set(kinds.filter(Boolean))];
    // A row of nothing but pictures is a row of answers when it says so.
    if (!known.length && !row.labels.some((l) => ANSWER_LABEL.test(l))) return false;
    if (kinds.includes('none') || kinds.filter(Boolean).some((k, i, all) => i && used.indexOf(k) < used.indexOf(all[i - 1]))) return false;
    // Two rows of numbers without a label are a key only when they cover the whole part.
    if (kinds.every((k) => !k || k === 'short') && !table.isNamed && columns.length !== parts.short.count) return false;
    columns.forEach((c, i) => cells[i] && putSign(c.n, cells[i], c, c.part || (known.length === 1 ? known[0] : null)));
    table.isRead = true;
    return true;
  }

  // Rows under the paper codes: "1 A B C D", "1a Đ S Đ S", or one statement with the number in another row.
  function codeRow({ signs, shape }) {
    if (!/^N?[abcd]?[CFtNMKP]+$/.test(shape)) return false;
    const { columns } = table;
    const isLabel = signs[0].form === 'N' && (signs[0].isNamed || letters.includes(signs[1]?.form) || signs.length === columns.length + 1 || signs[0].x < columns[0].x - gapOf(columns) * NEAR);
    const label = isLabel ? signs[0] : null;
    const rest = signs.slice(isLabel ? 1 : 0);
    const letter = letters.includes(rest[0]?.form) ? rest.shift() : null;
    const cells = spread(rest, columns);
    if (!cells) return false;
    const mine = columns.findIndex((c) => c.code === code);
    const own = cells[mine];
    if (rest.some((s) => s.form === 't') && rest.every((s) => 'tP'.includes(s.form))) return pile(letter?.form || letters[stack?.rows.length ?? 0], [own || null], label, letter ? [letter] : []);
    if (!label || letter) return false;
    last = label.n;
    const kind = { C: 'choice', F: 'truefalse' }[rest.find((s) => s.form !== 'P')?.form] || (rest.some((s) => s.form !== 'P') ? 'short' : null);
    if (own) putSign(label.n, own, label, kind);
    return true;
  }

  // Rows under "Câu a b c d", also with several questions side by side.
  function letterRow({ signs, shape }) {
    if (!/^K?(N?[tP]{4})+$/.test(shape) || !shape.includes('t')) return false;
    let rest = signs;
    if (rest[0].form === 'K') { const own = codeOf(rest[0].raw); onCode(own); if (own !== code) return true; rest = rest.slice(1); }
    for (let i = 0; i < rest.length;) {
      const label = rest[i].form === 'N' ? rest[i++] : null;
      const four = rest.slice(i, i += 4);
      const places = [label, ...four].flatMap((s) => (s ? [s.box] : []));
      last = label?.n ?? last + 1;
      if (four.every((s) => s.form === 't')) book.put('truefalse', last, four.map((s) => s.value), 2, places); else book.miss('truefalse', last, places);
    }
    return true;
  }

  function statementRow({ signs }) {
    let rest = signs;
    if (rest[0]?.form === 'K') { const own = codeOf(rest[0].raw); onCode(own); if (own !== code) return true; rest = rest.slice(1); }
    const cells = rest.length && rest.every((s) => s.form === 't') && spread(rest, table.columns);
    if (!cells) return false;
    table.columns.forEach((c, i) => cells[i] && book.state(c.n, c.letter, cells[i].value, [c.box, cells[i].box]));
    return true;
  }

  // Rows under "Đúng Sai" with a tick in one of the two.
  function tickRow({ signs, shape }) {
    if (!/^N?[abcd].*x$/.test(shape)) return false;
    const label = signs[0].form === 'N' ? signs[0] : null;
    const letter = signs[label ? 1 : 0];
    const tick = signs.at(-1);
    const near = table.columns.reduce((a, c) => (Math.abs(c.x - tick.x) < Math.abs(a.x - tick.x) ? c : a));
    return pile(letter.form, [{ ...tick, value: near.value }], label, [letter, ...table.columns]);
  }

  // "1.B 2.A 3.C", "Câu 1: ĐSĐĐ", "Câu 1: 4,8; Câu 2: 540", "1a Đ 1b S". The line holds nothing else.
  function list({ signs, shape, labels }) {
    const { part, inKey } = where();
    if (/^(N[abcd]t)+$/.test(shape) && signs.length > 3) { for (let i = 0; i < signs.length; i += 3) book.state(signs[i].n, signs[i + 1].form, signs[i + 2].value, signs.slice(i, i + 3).map((s) => s.box)); last = signs.at(-3).n; return true; }
    // "1a | Đúng | Biết | Vì …": the level and the reason can stand beside each statement.
    if (inKey && /^N[abcd]t[wP]/.test(shape)) return pile(signs[1].form, [signs[2]], signs[0], [signs[1]]);
    if (/^N?[abcd][tP]$/.test(shape)) return (inKey || signs[0].isNamed || !!stack) && pile(signs.at(-2).form, [signs.at(-1)], signs[0].form === 'N' ? signs[0] : null, [signs.at(-2)]);
    if (shape === 'N' && stack && (!last || signs[0].n === last + 1)) { stack.n = signs[0].n; stack.boxes.push(signs[0].box); return true; }
    // "1 B Vì …" under "Câu | Đáp án | Giải thích".
    if (table?.hasReasons && /^N(?:C|F|[NMKP])w/.test(shape)) { putSign(signs[0].n, signs[1], signs[0]); last = signs[0].n; return true; }
    const entry = /N(?:C|F|tttt|[NMKP])/y;
    const found = [];
    for (let at = 0; at < shape.length; at = entry.lastIndex) {
      entry.lastIndex = at;
      const m = entry.exec(shape);
      if (!m) return false;
      const own = signs.slice(at + 1, entry.lastIndex);
      found.push([signs[at], own.length === 4 ? { form: 'F', value: own.map((s) => s.value), box: around(own.map((s) => s.box)) } : own[0]]);
    }
    if (!found.length) return false;
    const isNamed = signs[0].isNamed;
    if (found.length < 3 && !inKey && !isNamed) return false;
    const numbers = found.filter(([, s]) => 'NMK'.includes(s.form));
    if (found.every(([, s]) => s.form === 'P') && !isNamed && table?.by !== 'pair') return false;
    // Two numbers side by side are an answer only when the first one is clearly a question.
    const isClear = ([label]) => label.isNamed || (inKey && (table?.by === 'pair' || (part === 'short' ? label.isLabel || found.length === 1 : !part && label.n > parts.choice.count + parts.truefalse.count)));
    if (numbers.length && !numbers.every(isClear)) return false;
    if (numbers.length > 1 && labels.some((l) => ANSWER_LABEL.test(l)) && !isNamed) return false;
    const kinds = [...new Set(found.filter(([, s]) => s.form !== 'P').map(([, s]) => ({ C: 'choice', F: 'truefalse' }[s.form] || 'short')))];
    found.forEach(([label, s]) => { putSign(label.n, s, label, kinds.length === 1 ? kinds[0] : null); last = label.n; });
    return true;
  }

  // "BACDADBCBDAC" or "ĐSĐS SĐĐS …" for a whole part, without any numbers.
  function bare({ signs, shape }) {
    const { part, inKey } = where();
    if (!inKey) return false;
    const [kind, isAll] = /^C{5,}$/.test(shape) ? ['choice', part !== 'truefalse' && part !== 'short'] : /^F{2,}$/.test(shape) ? ['truefalse', part !== 'choice' && part !== 'short'] : /^[NMK]{2,}$/.test(shape) ? ['short', part === 'short'] : [];
    if (!kind || !isAll || signs.length !== parts[kind].count) return false;
    signs.forEach((s, i) => putSign(i + 1, s, null));
    return true;
  }

  return {
    // Returns "table" or "list" when the line was part of one, false for anything else.
    read(row) {
      if (/^w*$/.test(row.shape)) {
        // "Câu | Đáp án | Câu | Đáp án" above pairs of numbers and answers. "Điểm" and "Giải thích" can stand beside them.
        const isPair = row.labels.length > 1 && row.shape.length < 6 && row.labels.some((l) => ANSWER_LABEL.test(l)) && row.labels.some((l) => CODE_LABEL.test(l)) && where().inKey;
        if (isPair) table = { by: 'pair', misses: 0, points: row.points, hasReasons: !!row.shape || row.labels.includes('(chữ)') };
        if (isPair || !row.shape) return false;
      }
      // The points of each answer are not part of it.
      const beside = table?.points;
      if (beside !== undefined) { const signs = row.signs.filter((s) => Math.abs(s.x - beside) > 25); row = { ...row, signs, shape: signs.map((s) => s.form).join('') }; }
      const isAnswer = row.labels.some((l) => ANSWER_LABEL.test(l));
      const rows = { number: numberRow, code: codeRow, letter: letterRow, statement: statementRow, tick: tickRow };
      const readRow = () => { if (!rows[table?.by]?.(row)) return false; table.misses = 0; return true; };
      // A row of answers that are numbers looks like a header too, so a table that still waits for its answers comes first.
      if (table?.by === 'number' && !table.isRead && (isAnswer || row.signs.length !== table.columns.length ? isAnswer : where().part === 'short') && readRow()) return 'table';
      const next = header(row);
      if (next) {
        if (next.by === 'code') next.columns.forEach((c) => onCode(c.code));
        table = { ...next, misses: 0 };
        stack = null;
        return 'table';
      }
      if (readRow()) return 'table';
      const isRead = list(row) || bare(row);
      if (isRead && table?.by === 'pair') table.misses = 0;
      else if (table && !(table.hasReasons && row.shape.includes('w')) && (table.misses += 1) > MISSES) table = null;
      return isRead && 'list';
    },
    // A heading inside a table of several codes does not end it.
    heading() { if (table?.by !== 'code') table = null; stack = null; last = 0; },
    close() { table = null; stack = null; last = 0; },
    isOpen: () => !!table,
  };
}
