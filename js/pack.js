// An exam pack is one JSON file. checkPack() returns a clean copy, or the list of problems in it.
import { PARTS, SUBJECTS } from './exam-format.js';
import { keyOf } from './level.js';

export const PACK_FORMAT = 'on-thi-9plus/1';
const IMAGE = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/;
const text = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');

function checkQuestion(raw, subject, at, errors, warnings) {
  const fail = (message) => errors.push(`${at}: ${message}`);
  if (!raw || typeof raw !== 'object') return fail('không đọc được');
  const q = {
    id: text(raw.id), part: raw.part, topic: raw.topic, stem: text(raw.stem),
    explain: text(raw.explain), hard: text(raw.hard), origin: raw.origin === 'ai' ? 'ai' : 'goc',
  };
  if (raw.inImage === true) q.inImage = true;     // the picture holds the options and statements too
  if (raw.unsolved === true) q.unsolved = true;   // saved without an answer, not used until it has one
  if (raw.guessed === true) q.guessed = true;     // the level is the app's own guess
  if (raw.byWords === true) q.byWords = true;     // guessed from what the question asks, see level-guess.js
  if (raw.topicByHand === true) q.topicByHand = true;     // chosen by the user, so the app does not guess it again
  if (raw.answerBy === 'file') q.answerBy = 'file';
  if (raw.ownImage === true) q.ownImage = true;   // the user replaced the picture
  const { row, section, n, start } = raw.printed || {};       // where it stood on the paper, see key-rows.js
  if ([row, n].every((v) => Number.isInteger(v) && v >= 0 && v < 100)) q.printed = { row, section: Number.isInteger(section) ? section : null, n, start: text(start).slice(0, 100) };
  if (!q.id) fail('thiếu id');
  const level = (v) => {
    if (v === undefined || v === null) return null;
    if (![1, 2, 3, 4].includes(v)) fail('độ khó phải là 1, 2, 3 hoặc 4');
    return v;
  };
  q.level = level(raw.level);
  if (!q.stem && !raw.image) fail('thiếu nội dung câu hỏi');
  if (!Object.hasOwn(SUBJECTS[subject].topics, q.topic)) {
    warnings.push(`${at}: chuyên đề "${text(raw.topic)}" không có trong danh sách, xếp vào Chuyên đề khác`);
    q.topic = 'khac';
  }
  if (raw.image) IMAGE.test(raw.image) ? (q.image = raw.image) : fail('ảnh không hợp lệ');
  if (raw.explainImage) IMAGE.test(raw.explainImage) ? (q.explainImage = raw.explainImage) : fail('ảnh lời giải không hợp lệ');
  if (raw.table) {
    if (Array.isArray(raw.table) && raw.table.every(Array.isArray)) q.table = raw.table.map((row) => row.map(text));
    else fail('bảng số liệu không hợp lệ');
  }

  if (q.part === 'choice') {
    q.options = Array.isArray(raw.options) ? raw.options.map(text) : q.inImage ? ['', '', '', ''] : [];
    q.answer = text(raw.answer).toUpperCase();
    if (q.options.length !== 4 || (!q.inImage && q.options.some((o) => !o))) fail('cần đủ 4 phương án');
    if (!q.unsolved && !['A', 'B', 'C', 'D'].includes(q.answer)) fail('đáp án phải là A, B, C hoặc D');
  } else if (q.part === 'truefalse') {
    const list = Array.isArray(raw.statements) ? raw.statements : [];
    q.statements = list.map((s) => ({ text: text(s?.text), answer: s?.answer, level: level(s?.level) }));
    if (list.length !== 4 || q.statements.some((s) => (!s.text && !q.inImage) || (!q.unsolved && typeof s.answer !== 'boolean'))) fail('cần đủ 4 ý, mỗi ý có đáp án đúng hoặc sai');
  } else if (q.part === 'short') {
    q.answer = text(raw.answer);
    if (!q.answer && !q.unsolved) fail('thiếu đáp án');
  } else fail(`phần "${text(raw.part)}" không hợp lệ, chỉ nhận ${Object.keys(PARTS).join(', ')}`);
  return q;
}

export function checkPack(raw) {
  const errors = [];
  const warnings = [];
  if (raw?.format !== PACK_FORMAT) return { errors: ['Tệp này không phải đề của Ôn thi 9+'], warnings };
  if (!Object.hasOwn(SUBJECTS, raw.subject)) return { errors: [`Môn học phải là một trong: ${Object.keys(SUBJECTS).join(', ')}`], warnings };
  // rev: how often the exam was corrected in the store, see repair.js.
  const pack = { format: PACK_FORMAT, id: text(raw.id), subject: raw.subject, title: text(raw.title), source: text(raw.source), sample: raw.sample === true, ...(Number.isInteger(raw.rev) && raw.rev > 0 && { rev: raw.rev }) };
  if (!pack.id) errors.push('Đề thiếu id');
  if (!pack.title) errors.push('Đề thiếu tên');
  const list = Array.isArray(raw.questions) ? raw.questions : [];
  if (!list.length) errors.push('Đề không có câu hỏi nào');
  pack.questions = list.map((q, i) => checkQuestion(q, raw.subject, `Câu ${i + 1}`, errors, warnings));
  const ids = pack.questions.map((q) => q?.id);
  if (new Set(ids).size !== ids.length) errors.push('Có hai câu trùng id');
  return errors.length ? { errors, warnings } : { pack, errors, warnings };
}

// Whether it can be done as an exam. off: questions the user left out, see off.js; those need no answer.
export const isSolved = (pack, off = new Set()) => !pack.questions.some((q) => q.unsolved && !off.has(keyOf(pack.id, q.id)));
