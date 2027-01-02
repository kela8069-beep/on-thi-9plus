// Sorts the files picked in one go: which are exams, which are answer keys, which key belongs to which exam, and where each exam starts in a file with several.
import { paperCode } from './answer-reader.js';
import { plainText } from './exam-kind.js';
import { KEY_START, QUESTION, splitExams, startOf } from './exam-split.js';
import { hasExams } from './paper-parts.js';
import { readTextPages } from './paper-pages.js';
import { findHeads, withHeads } from './question-lines.js';
import { guessSubject } from './subject-guess.js';

export const DOCS = 'application/pdf,.pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.doc';
export const OLD_WORD = 'File .doc đời cũ hoặc file Word có mật khẩu thì app chưa đọc được. Hãy mở file đó, lưu lại thành .docx hoặc PDF rồi chọn lại.';
// What to tell the user when a file could not be read. other: when nothing is known about it.
export const whyNot = (error, other) => (error?.name === 'OldWord' ? OLD_WORD : error?.name === 'PasswordException' ? 'File PDF này có mật khẩu nên app không mở được.' : navigator.onLine ? other : 'Lần đầu đọc file cần có mạng. Hãy thử lại khi có mạng.');

const KEY_NAME = /\b(dap an|loi giai|huong dan (giai|cham)|hdg|hdc|giai chi tiet|viet tay|bvt|handover|key)\b/;      // bvt: bản viết tay, and a handover is what a teacher wrote on the exam
const BOTH = /\bde\b.*\b(va|kem|co|\+)\s+(dap an|loi giai|da)\b/;

const cleanName = (name) => name.normalize('NFC').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/(\d)-(?=\d)/g, '$1–').replace(/[-_+]+/g, ' ').replace(/\(\d+\)/g, ' ').replace(/\s+/g, ' ').trim();
// "ĐA" only at the start or the end: "Đa Phúc" and "Đà Nẵng" are places.
export function isKeyName(name) {
  const clean = cleanName(name);
  const plain = plainText(clean);
  return !BOTH.test(plain) && (KEY_NAME.test(plain) || /^(ĐA|DA|đa)\s|\s(ĐA|DA)$/.test(clean));
}

const WORDS_OUT = new Set(['de', 'da', 'dap', 'an', 'loi', 'giai', 'chi', 'tiet', 'hdg', 'hdc', 'key', 'huong', 'dan', 'cham', 'thi', 'viet', 'tay', 'bvt', 'handover', 'pdf']);
const CODE = /^(?=.*\d)[a-z].{3,}$/;       // "tap2c3"
// Long numbers are added by the site a file came from.
export const wordsOf = (name) => new Set(plainText(cleanName(name)).replace(/\d{8,}/g, ' ').split(/[^a-z0-9]+/).filter((w) => w && !WORDS_OUT.has(w)));
const share = (a, b) => { const same = [...a].filter((x) => b.has(x)).length; return same / Math.max(1, a.size + b.size - same); };
// "handover - TAP2C3" belongs to "TAP2C3 - Bài tập tổng hợp …": the short name is a part of the long one and holds its code.
const isPartOf = (a, b) => [...a].some((w) => CODE.test(w)) && [...a].every((w) => b.has(w));
const isSameName = (a, b) => share(a, b) === 1 || isPartOf(a, b) || isPartOf(b, a);

// "SINH_THPT_ĐỀ_02": which exam of a key for several this file is.
const numberInName = (name) => Number(/\b(?:de|so)\s+(?:so\s+)?0?(\d{1,2})\b/.exec(plainText(cleanName(name)))?.[1]) || null;

export function titleOf(name) {
  const clean = cleanName(name).replace(/\s\d{10,}(?=\s|$)/g, '').replace(/^(đề|đáp án|đa)\s+(?=\S)|\s+(đề|đáp án|đa)$/gi, '').trim() || cleanName(name);
  const isLoud = clean === clean.toUpperCase();
  const title = isLoud ? clean.split(' ').map((w) => (/^(HK|GK|CK|SGD|GD|THPT|TN|TP|KHTN|I+$|\d)/.test(w) || !/\p{L}{2}/u.test(w) ? w : w[0] + w.slice(1).toLowerCase())).join(' ') : clean;
  return title.slice(0, 80);
}

const SUBJECT_WORDS = { hoa: /\bhoa( hoc)?\b/, ly: /\bvat l[iy]\b/, sinh: /\bsinh hoc\b/, toan: /\btoan\b/ };
// The subjects only studied for school tests: behind the word "Môn", and in the name of a file.
const LAW = '(?:gd ?)?kt[ &-]*(?:va )?pl|giao duc kinh te|kinh te (?:va|&) phap luat|gdcd|giao duc cong dan';
const SCHOOL_HEADS = { su: 'lich su|su(?! dung)', dia: 'dia(?: l[iy])?', ktpl: LAW, tin: 'tin(?: hoc)?', cn: 'cong nghe' };
const SCHOOL_NAMES = { su: 'lich su|su 1[0-2]', dia: 'dia l[iy]|dia 1[0-2]', ktpl: LAW, tin: 'tin hoc|tin 1[0-2]', cn: 'cong nghe' };
const schoolBy = (words, text, before = '') => Object.keys(words).find((s) => new RegExp(`${before}\\b(?:${words[s]})\\b`).test(text));
const FIRST = /^cau\s*(?:hoi\s*)?1\s*[.:)]/;
// The questions themselves say it best: "Khánh Hòa" and "toàn trường" are no subjects, and many papers name none.
export function subjectIn(name, lines) {
  const head = lines.slice(0, 40).map((l) => plainText(l.text));
  // Only above the first question: one in a maths paper can be about pupils who take "môn Lịch sử".
  const first = head.findIndex((t) => FIRST.test(t));
  const school = head.slice(0, first < 0 ? 15 : first).map((t) => schoolBy(SCHOOL_HEADS, t, '\\bmon(?: thi| hoc)?(?: thanh phan)?\\s*:?\\s*')).find(Boolean);
  if (school) return school;
  const told = guessSubject(lines.map((l) => l.text));
  if (told) return told;
  const named = head.map((t) => /\bmon(?: thi)?\s*:?\s*(toan|hoa|vat l[iy]|sinh)/.exec(t)?.[1]).find(Boolean);
  if (named) return named === 'toan' || named === 'hoa' || named === 'sinh' ? named : 'ly';
  const inName = Object.keys(SUBJECT_WORDS).find((s) => SUBJECT_WORDS[s].test(plainText(cleanName(name))));
  return inName || Object.keys(SUBJECT_WORDS).find((s) => head.slice(0, 15).some((t) => SUBJECT_WORDS[s].test(t))) || schoolBy(SCHOOL_NAMES, plainText(cleanName(name))) || null;
}

const startsOf = (pages) => new Set(pages.flat().filter((l) => QUESTION.test(l.text) && l.text.length > 25).map((l) => startOf(l.text)));

async function scan(file, onProgress) {
  const found = await readTextPages(file, onProgress);
  const { heads } = findHeads(found);
  const pages = found.map((lines, i) => withHeads(lines, heads[i]));
  const lines = pages.flat();
  return { file, heads, pages, lines, subject: subjectIn(file.name, lines), code: paperCode(lines), starts: startsOf(pages), named: isKeyName(file.name), words: wordsOf(file.name), ...splitExams(pages) };
}

// How well a key fits an exam, 0 to 1. The same questions in both files say more than the names.
export function fits(key, exam) {
  if (key.subject && exam.subject && key.subject !== exam.subject) return 0;
  const same = [...key.starts].filter((s) => exam.starts.has(s)).length / Math.max(1, exam.starts.size);
  return Math.max(same, share(key.words, exam.words), isSameName(key.words, exam.words) ? 0.8 : 0);
}

// Returns { jobs, spare }: a job is one exam with its key, if there is one. spare: keys that fit no exam.
export async function sortFiles(files, onProgress = () => {}) {
  const seen = [];
  for (const [i, file] of files.entries()) seen.push(await scan(file, (n, total) => onProgress(i + 1, files.length, n, total)));
  // Two files with the same questions: the one that also explains them is the key, whatever it is called.
  const explains = (f) => f.lines.filter((l) => KEY_START.test(l.text)).length > 5;
  const repeats = (f) => explains(f) && seen.some((o) => o !== f && !explains(o) && o.starts.size > 5 && fits(f, o) > 0.7);
  // Pictures without any text beside a printed exam of the same name: somebody wrote on it.
  const isWrittenOn = (f) => !f.lines.length && seen.some((o) => o.starts.size >= 5 && !o.named && isSameName(f.words, o.words));
  const isKey = (f) => f.named || repeats(f) || isWrittenOn(f) || f.starts.size < 5 && f.lines.length > 0 && !f.exams.length;
  const exams = seen.filter((f) => !isKey(f));
  let keys = seen.filter(isKey);
  const pairs = keys.flatMap((key) => exams.map((exam) => ({ key, exam, score: fits(key, exam) }))).sort((a, b) => b.score - a.score);
  const keyOf = new Map();
  for (const { key, exam, score } of pairs) if (score >= 0.6 && keys.includes(key) && !keyOf.has(exam)) { keyOf.set(exam, key); keys = keys.filter((k) => k !== key); }
  if (keys.length === 1 && exams.length === 1 && !keyOf.size && !(keys[0].subject && exams[0].subject && keys[0].subject !== exams[0].subject)) { keyOf.set(exams[0], keys[0]); keys = []; }
  // Solutions repeat the questions, so without the exam itself they can stand in for it. So does an exam that was filled in by hand.
  const alone = keys.filter((k) => k.starts.size >= 10 || (!exams.length && !k.lines.length && /viet tay|\bbvt\b/.test(plainText(cleanName(k.file.name)))));
  const jobs = seen.filter((f) => exams.includes(f) || alone.includes(f)).flatMap((f) => {
    const parts = f.exams.length > 1 ? f.exams : [{ from: 1, to: Infinity, count: f.exams[0]?.count }];
    const numberOf = (range, i) => {
      const own = f.pages.slice(range.from - 1, Math.min(range.to, f.pages.length)).flat();
      const code = paperCode(own.slice(range.head || 0));
      return code?.startsWith('#') ? Number(code.slice(1)) : parts.length > 1 ? i + 1 : numberInName(f.file.name);
    };
    const shared = f.tail < Infinity ? f.pages.slice(f.tail - 1).flat() : [];
    const numbers = parts.map(numberOf);
    const nameOf = (i) => (new Set(numbers).size === parts.length ? numbers[i] : i + 1);
    return parts.map((range, i) => ({ range, i, number: numbers[i] })).map(({ range, i, number }) => ({ file: f.file, number, key: keyOf.get(f)?.file || null, subject: f.subject, title: `${titleOf(f.file.name)}${parts.length > 1 ? `, đề ${nameOf(i)}` : ''}`.slice(0, 80), range: { ...range, tail: f.tail, heads: f.heads, ...(hasExams(shared, number) && { number }) } }));
  });
  return { jobs, spare: keys.filter((k) => !alone.includes(k)).map((k) => k.file) };
}
