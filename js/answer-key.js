// Reads answer keys the way people type or paste them. "?" keeps the place of an answer that is still missing.

// "BACD", "1.B 2.A", "1B, 2A", "BA?D" -> ['B', 'A', null, ...]
export const readChoices = (text) => (text.toUpperCase().replace(/CÂU|ĐÁP ÁN/g, '').match(/[ABCD?]/g) || []).map((c) => (c === '?' ? null : c));

// "ĐSĐĐ", "a) Đúng b) Sai", "DSDD" -> groups of four, null for "?". rest: letters left over from an unfinished group.
export function readTrueFalse(text) {
  const plain = text.normalize('NFC').toLowerCase().replace(/câu\s*\d*/g, ' ').replace(/đúng/g, 'đ').replace(/sai/g, 's').replace(/[a-d]\s*\)|[abc]\s*[.:]|d\s*[.:]\s*(?=[đds?])/g, ' ');
  const letters = plain.match(/[đds?]/g) || [];
  const groups = [];
  for (let i = 0; i + 4 <= letters.length; i += 4) groups.push(letters.slice(i, i + 4).map((l) => (l === '?' ? null : l !== 's')));
  return { groups, rest: letters.length % 4 };
}

// "4,8; 0,88; 540" or one per line. The comma is a decimal comma, so it never separates answers.
export const readShorts = (text) => text.split(/[;\n]|\s{2,}/).map((t) => t.trim().replace(/^(câu\s*)?\d+\s*[:.)]\s+/i, '').trim()).filter(Boolean).map((t) => (t === '?' ? null : t));

export const showTrueFalse = (groups) => groups.map((g) => g.map((v) => (v === null ? '?' : v ? 'Đ' : 'S')).join('')).join(' ');
export const SHOW = {
  choice: (list) => list.map((v) => v ?? '?').join(''),
  truefalse: (list) => showTrueFalse(list.map((v) => v ?? [null, null, null, null])),
  short: (list) => list.map((v) => v ?? '?').join('; '),
};
export const isAnswered = (part, value) => (part === 'truefalse' ? !!value?.every((v) => v !== null) : value !== null && value !== undefined);
