// Cuts a line of an answer key into signs, each with its place on the line: a number, a statement a to d, an answer, a label.
// The forms of all signs in a row make the shape of the line, "NCNC" for "1.B 2.A", so tables and lists can be told apart by their shape:
// N: a number from 1 to 99, K: three or four digits, M: any other number, a b c d: a statement, C: A to D, F: four Đ/S, t: one Đ or S, x: a tick, w: a word,
// P: a cell with something in it that is not understood, such as a formula that is a picture.
// box: where the sign is printed, { sheet, x0, x1, y0, y1 }. sheet: the number of the drawn page, or undefined.

const LABELS = 'câu(?:\\s+hỏi)?|(?:đáp|phương)\\s*án(?:\\s+(?:đúng|chọn|trả\\s+lời))?|đáp\\s*số|đ\\/a|đa|đs|chọn|trả\\s+lời|kết\\s+quả|kq|mã(?:\\s+đề)?(?:\\s+thi)?|đề(?:\\s+thi)?(?:\\s+số)?|phần|số|stt|tt|ý|lệnh(?:\\s+hỏi)?|mệnh\\s+đề|phát\\s+biểu|nhận\\s+định|khẳng\\s+định|nội\\s+dung|điểm';
const STATEMENT = '[ÝýYy]|[Ll]ệnh(?:\\s+hỏi)?|[Mm]ệnh\\s+đề|[Pp]hát\\s+biểu|[Nn]hận\\s+định|[Kk]hẳng\\s+định';
const isYes = (t) => /^[đd]/i.test(t);
const four = (t) => t.match(/đúng|sai|[đds]/giu).map(isYes);

const number = (m, more = {}) => {
  const raw = m[1].replace(/\s|%/g, '');
  const form = /^0?[1-9]$|^[1-9]\d$/.test(raw) ? 'N' : /^\d{3,4}$/.test(raw) ? 'K' : 'M';
  return { form, raw, n: form === 'N' ? Number(raw) : null, ...more };
};
// In this order. A rule without a second part is skipped.
const RULES = [
  [/[\s;,()[\]"“”*•+|]+/uy],
  [/mã(?:\s+đề)?(?:\s+thi)?(?:\s+số)?\s*[:.]?\s*(\d{3,4})(?!\d)/iuy, (m) => number(m, { isCode: true })],
  [/(?:câu|bài)(?:\s+hỏi)?\s*(?:số\s*)?(\d{1,2})(?![\d]|[.,]\d)\s*([.:)]*)/iuy, (m) => number(m, { isNamed: true, isLabel: !!m[2] })],
  [/(?:[đds]{4}|[ĐDS]{4}|[ĐS](?:\s*[-–,;./]\s*[ĐS]){3}|(?:Đúng|Sai)(?:\s*[-–,;./]\s*(?:Đúng|Sai)){3})(?!\p{L})/uy, (m) => ({ form: 'F', value: four(m[0]) })],
  [/(?:Đúng|ĐÚNG|đúng|Sai|SAI|sai|Đ|đ|S)(?!\p{L})/uy, (m) => ({ form: 't', value: isYes(m[0]) })],
  [new RegExp(`(?:(?:${STATEMENT})\\s*)?([a-d])(?![\\p{L}\\d])\\s*[.:)]*`, 'uy'), (m) => ({ form: m[1] })],
  [/([ABCD])(?![\p{L}\d])/uy, (m) => ({ form: 'C', value: m[1] })],
  [/([ABCD]{5,})(?![\p{L}\d])/uy, (m) => [...m[1]].map((value) => ({ form: 'C', value }))],
  [/([-−–]?\d+(?:[.,]\d+)?)(?:\s*%)?(\s*[.:)](?!\d))?/uy, (m) => number(m, { isLabel: !!m[2] })],
  [/[xX✓✔√☑☒](?![\p{L}\d])/uy, () => ({ form: 'x' })],
  [/(?:câu|đề|mã)(?:\s+đề|\s+hỏi)?\s*[\\/|]\s*(?:câu|đề|mã)(?:\s+đề|\s+hỏi)?(?!\p{L})/iuy, () => ({ form: '', label: 'câu' })],
  [new RegExp(`(?:${LABELS})(?!\\p{L})`, 'iuy'), (m) => ({ form: '', label: m[0].toLowerCase().replace(/\s+/g, ' ') })],
  [/[-–—.:=/\\_→⇒>]+/uy],
  [/\S+/uy, () => ({ form: 'w' })],
];

function scan(text) {
  const signs = [];
  let at = 0;
  while (at < text.length) {
    const start = at;
    for (const [rule, make] of RULES) {
      rule.lastIndex = at;
      const m = rule.exec(text);
      // "1-12" is question 1 and the answer 12, not minus 12.
      if (!m || (/^[-−–]\d/.test(m[0]) && /[\p{L}\d]/u.test(text[at - 1] || ''))) continue;
      const lead = m[1] ? m[0].indexOf(m[1]) : 0;
      if (make) [make(m)].flat().forEach((sign) => signs.push({ ...sign, from: at + lead, to: at + lead + (m[1] || m[0]).trimEnd().length }));
      at += m[0].length;
      break;
    }
    if (at === start) at += 1;       // a minus between two numbers
  }
  return signs;
}

// Fonts write Đ in several ways.
export const tidy = (text) => text.normalize('NFC').replace(/[\u00d0\u0189]/g, 'Đ').replace(/[\u00f0\u0256]/g, 'đ');

// The words of a line. A PDF cuts words into pieces, and pieces that touch belong together.
export function wordsOf(line) {
  const words = [];
  let end = null;
  for (const { x, w, h, str } of line.items) {
    for (const m of str.matchAll(/\S+/g)) {
      const from = x + (m.index / str.length) * w;
      const to = x + ((m.index + m[0].length) / str.length) * w;
      if (end !== null && !m.index && from - end < 0.13 * (h || 20)) { words.at(-1).text += m[0]; words.at(-1).to = to; } else words.push({ text: m[0], from, to });
      end = m.index + m[0].length === str.length && h ? to : null;
    }
  }
  return words;
}

const middle = (signs) => (signs[0].x + signs.at(-1).x) / 2;
export const around = (boxes) => ({ sheet: boxes[0].sheet, x0: Math.min(...boxes.map((b) => b.x0)), x1: Math.max(...boxes.map((b) => b.x1)), y0: Math.min(...boxes.map((b) => b.y0)), y1: Math.max(...boxes.map((b) => b.y1)) });
// "a) Đ b) S c) Đ d) S" is one answer.
function joinFours(signs) {
  const out = [];
  for (let i = 0; i < signs.length; i++) {
    const eight = signs.slice(i, i + 8);
    if (eight.map((s) => s.form).join('') === 'atbtctdt') { out.push({ form: 'F', value: eight.filter((s) => s.form === 't').map((s) => s.value), x: middle(eight), box: around(eight.map((s) => s.box)) }); i += 7; } else out.push(signs[i]);
  }
  return out;
}

// "(0,5 điểm)" is what a question counts, never its answer.
const POINTS = /[(\[]\s*\d+(?:[.,]\d+)?\s*(?:điểm|đ)\s*[)\]]/giu;
// What one cell may hold: a number, an answer, "1. B", "1a", "a) Đ b) S c) Đ d) S".
const CELL = /^(?:[NKMCFxabcdt]|N[abcd]|N(?:C|F|[NKM])|N?(?:[abcd]t)+|(?:N(?:C|F|[NKM]|[abcd]t)){2,}|[abcd]{2,4}|C{2,}|F{2,})$/;

// The signs of one cell. Words in it are left out: a unit, the text of a statement, a reason.
function cellSigns({ x, w, str, top, bottom, isPicture }, sheet) {
  const place = { x: x + w / 2, box: { sheet, x0: x, x1: x + w, y0: top, y1: bottom } };
  const all = scan(tidy(str).replace(POINTS, ' ').replace(/^\s*[≈≃=]\s*/, '').replace(/^(\s*[-−–]?\s*\d+),\s(\d{1,3}\s*)$/, '$1,$2')).map((s) => ({ ...s, ...place }));
  const labels = all.filter((s) => !s.form);
  const own = all.filter((s) => s.form);
  const forms = own.map((s) => s.form).join('');
  if (/\d\s*[/^]\s*[-−–]?\d/.test(str) && own.length < 4) return [...labels, { form: 'P', ...place }];         // "1/2", "10^2"
  if (!forms) return isPicture ? [...labels, { form: 'P', ...place }] : labels;
  if (forms === 'tttt') return [{ form: 'F', value: own.map((s) => s.value), ...place }];
  if (CELL.test(forms)) return all;
  if (/^[NKM]w{1,2}$/.test(forms)) return [...labels, own[0]];                                   // "12 cm"
  if (/^[wx][NKM]$/.test(forms) && /=/.test(str)) return [...labels, own[1]];                       // "x = 12"
  if (/^N?[abcd]w/.test(forms)) return own.slice(0, forms.indexOf('w'));                         // "a) Tế bào …"
  if (own[0].isNamed && /^N(?:[CF]|[NKM])?w/.test(forms)) return own.slice(0, forms.indexOf('w'));  // "Câu 5. B vì …"
  return (forms.match(/w/g)?.length || 0) > 2 ? [{ form: '', label: '(chữ)' }] : [{ form: 'P', ...place }];
}

// line.isRow: a row of a table, where each item is one cell. Returns the signs without the labels, the labels, the shape, and points: where the label "Điểm" stands.
export function signsOf(line) {
  let signs;
  if (line.isRow) signs = line.items.flatMap((cell) => cellSigns(cell, line.sheet));
  else {
    const words = wordsOf(line);
    let at = 0;
    const places = words.map((w) => { const start = at; at += tidy(w.text).length + 1; return { ...w, start, size: tidy(w.text).length }; });
    const xAt = (i) => { const w = places.findLast((p) => p.start <= i); return w.from + ((i - w.start) / w.size) * (w.to - w.from); };
    const [y0, y1] = [line.y - line.height, line.y + line.height * 0.35];
    signs = scan(words.map((w) => tidy(w.text)).join(' ').replace(POINTS, (m) => ' '.repeat(m.length))).map((s) => ({ ...s, x: (xAt(s.from) + xAt(s.to)) / 2, box: { sheet: line.sheet, x0: xAt(s.from), x1: xAt(s.to), y0, y1 } }));
  }
  const labels = signs.filter((s) => !s.form).map((s) => s.label);
  const points = signs.find((s) => s.label === 'điểm')?.x;
  signs = joinFours(signs.filter((s) => s.form));
  // Typed without accents, Đ is D.
  if (signs.some((s) => s.form === 't') && signs.every((s) => s.form !== 'C' || s.value === 'D')) signs = joinFours(signs.map((s) => (s.form === 'C' ? { ...s, form: 't', value: true } : s)));
  return { signs, labels, points, shape: signs.map((s) => s.form).join('') };
}
