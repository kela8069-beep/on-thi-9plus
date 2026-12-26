// Sorts the files picked in one go: which are exams, which are answer keys, which key belongs to which exam, and where each exam starts in a file with several.
import { paperCode } from './answer-reader.js';
import { plainText } from './exam-kind.js';
import { readTextPages } from './paper-pages.js';
import { guessSubject } from './subject-guess.js';

const KEY_NAME = /\b(dap an|loi giai|huong dan (giai|cham)|hdg|hdc|giai chi tiet|viet tay|bvt|key)\b/;      // bvt: bản viết tay
const BOTH = /\bde\b.*\b(va|kem|co|\+)\s+(dap an|loi giai|da)\b/;
const KEY_START = /^(bảng\s+)?(đáp án|hướng dẫn giải|hướng dẫn chấm|lời giải)/i;
const PAPER_HEAD = /^đề\s+(số|thi|ôn|kiểm|\d)|thời gian làm bài|^sở\s+(gd|giáo dục)/i;
const LATER_PART = /^phần\s+(ii|iii|2|3)(?![\p{L}\d])/iu;
const QUESTION = /^c[âa]u\s*(\d{1,2})(?!\d)\s*[.:)\]([]/i;

const cleanName = (name) => name.normalize('NFC').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/(\d)-(?=\d)/g, '$1–').replace(/[-_+]+/g, ' ').replace(/\(\d+\)/g, ' ').replace(/\s+/g, ' ').trim();
// "ĐA" only at the start or the end: "Đa Phúc" and "Đà Nẵng" are places.
export function isKeyName(name) {
  const clean = cleanName(name);
  const plain = plainText(clean);
  return !BOTH.test(plain) && (KEY_NAME.test(plain) || /^(ĐA|DA|đa)\s|\s(ĐA|DA)$/.test(clean));
}

const WORDS_OUT = new Set(['de', 'da', 'dap', 'an', 'loi', 'giai', 'chi', 'tiet', 'hdg', 'hdc', 'key', 'huong', 'dan', 'cham', 'thi', 'viet', 'tay', 'bvt', 'pdf']);
// Long numbers are added by the site a file came from.
const wordsOf = (name) => new Set(plainText(cleanName(name)).replace(/\d{8,}/g, ' ').split(/[^a-z0-9]+/).filter((w) => w && !WORDS_OUT.has(w)));
const share = (a, b) => { const same = [...a].filter((x) => b.has(x)).length; return same / Math.max(1, a.size + b.size - same); };

export function titleOf(name) {
  const clean = cleanName(name).replace(/\s\d{10,}(?=\s|$)/g, '').replace(/^(đề|đáp án|đa)\s+(?=\S)|\s+(đề|đáp án|đa)$/gi, '').trim() || cleanName(name);
  const isLoud = clean === clean.toUpperCase();
  const title = isLoud ? clean.split(' ').map((w) => (/^(HK|GK|CK|SGD|GD|THPT|TN|TP|KHTN|I+$|\d)/.test(w) || !/\p{L}{2}/u.test(w) ? w : w[0] + w.slice(1).toLowerCase())).join(' ') : clean;
  return title.slice(0, 80);
}

const SUBJECT_WORDS = { hoa: /\bhoa( hoc)?\b/, ly: /\bvat l[iy]\b/, sinh: /\bsinh hoc\b/, toan: /\btoan\b/ };
// The questions themselves say it best: "Khánh Hòa" and "toàn trường" are no subjects, and many papers name none.
export function subjectIn(name, lines) {
  const told = guessSubject(lines.map((l) => l.text));
  if (told) return told;
  const head = lines.slice(0, 40).map((l) => plainText(l.text));
  const named = head.map((t) => /\bmon(?: thi)?\s*:?\s*(toan|hoa|vat l[iy]|sinh)/.exec(t)?.[1]).find(Boolean);
  if (named) return named === 'toan' || named === 'hoa' || named === 'sinh' ? named : 'ly';
  const inName = Object.keys(SUBJECT_WORDS).find((s) => SUBJECT_WORDS[s].test(plainText(cleanName(name))));
  return inName || Object.keys(SUBJECT_WORDS).find((s) => head.slice(0, 15).some((t) => SUBJECT_WORDS[s].test(t))) || null;
}

// pages: the lines of each page. Returns [{ from, to }] and the page where a key shared by several exams begins.
export function splitExams(pages) {
  const exams = [];
  let seen = 0;            // questions of the exam being read
  let key = null;          // page of the answers after it
  let head = null;         // page where the head of a new exam was seen
  // "Đề thi thử … Trang 3" on top of every page is not the head of an exam.
  const shape = (text) => text.replace(/trang\s*\d+(\s*\/\s*\d+)?/i, '');
  const onPages = new Map();
  for (const lines of pages) for (const s of new Set(lines.map((l) => shape(l.text)))) onPages.set(s, (onPages.get(s) || 0) + 1);
  const isRunning = (text) => pages.length > 2 && !QUESTION.test(text) && onPages.get(shape(text)) > pages.length / 2;
  pages.forEach((lines, i) => {
    for (const { text } of lines) {
      if (isRunning(text)) continue;
      if (LATER_PART.test(text)) head = null;
      if (KEY_START.test(text) && seen >= 15 && text.length < 70) { key ??= i + 1; head = null; continue; }
      if (PAPER_HEAD.test(text)) { head ??= i + 1; continue; }
      const n = Number(QUESTION.exec(text)?.[1]);
      if (!n) continue;
      if (n === 1 && head && (seen >= 15 || !exams.length)) {
        if (exams.length) exams.at(-1).to = Math.max(exams.at(-1).from, head - 1);
        exams.push({ from: exams.length ? head : 1, to: Infinity });
        seen = 0;
        key = null;
      } else if (!exams.length) exams.push({ from: 1, to: Infinity });
      head = null;
      seen += 1;
    }
  });
  const tail = exams.length > 1 && key ? key : Infinity;
  if (tail < Infinity) exams.at(-1).to = tail;
  return { exams, tail };
}

const startsOf = (pages) => new Set(pages.flat().filter((l) => QUESTION.test(l.text) && l.text.length > 25).map((l) => plainText(l.text).replace(/[^a-z0-9]/g, '').slice(0, 45)));

async function scan(file, onProgress) {
  const pages = await readTextPages(file, onProgress);
  const lines = pages.flat();
  return { file, pages, lines, subject: subjectIn(file.name, lines), code: paperCode(lines), starts: startsOf(pages), named: isKeyName(file.name), words: wordsOf(file.name), ...splitExams(pages) };
}

// How well a key fits an exam, 0 to 1. The same questions in both files say more than the names.
export function fits(key, exam) {
  if (key.subject && exam.subject && key.subject !== exam.subject) return 0;
  const same = [...key.starts].filter((s) => exam.starts.has(s)).length / Math.max(1, exam.starts.size);
  return Math.max(same, share(key.words, exam.words));
}

// Returns { jobs, spare }: a job is one exam with its key, if there is one. spare: keys that fit no exam.
export async function sortFiles(files, onProgress = () => {}) {
  const seen = [];
  for (const [i, file] of files.entries()) seen.push(await scan(file, (n, total) => onProgress(i + 1, files.length, n, total)));
  // Two files with the same questions: the one that also explains them is the key, whatever it is called.
  const explains = (f) => f.lines.filter((l) => KEY_START.test(l.text)).length > 5;
  const repeats = (f) => explains(f) && seen.some((o) => o !== f && !explains(o) && o.starts.size > 5 && fits(f, o) > 0.7);
  const isKey = (f) => f.named || repeats(f) || f.starts.size < 5 && f.lines.length > 0 && !f.exams.length;
  const exams = seen.filter((f) => !isKey(f));
  let keys = seen.filter(isKey);
  const pairs = keys.flatMap((key) => exams.map((exam) => ({ key, exam, score: fits(key, exam) }))).sort((a, b) => b.score - a.score);
  const keyOf = new Map();
  for (const { key, exam, score } of pairs) if (score >= 0.6 && keys.includes(key) && !keyOf.has(exam)) { keyOf.set(exam, key); keys = keys.filter((k) => k !== key); }
  if (keys.length === 1 && exams.length === 1 && !keyOf.size && !(keys[0].subject && exams[0].subject && keys[0].subject !== exams[0].subject)) { keyOf.set(exams[0], keys[0]); keys = []; }
  // Solutions repeat the questions, so without the exam itself they can stand in for it. So does an exam that was filled in by hand.
  const alone = keys.filter((k) => k.starts.size >= 10 || (!exams.length && !k.lines.length && /viet tay|\bbvt\b/.test(plainText(cleanName(k.file.name)))));
  const jobs = seen.filter((f) => exams.includes(f) || alone.includes(f)).flatMap((f) => {
    const parts = f.exams.length > 1 ? f.exams : [{ from: 1, to: Infinity }];
    return parts.map((range, i) => ({ file: f.file, key: keyOf.get(f)?.file || null, subject: f.subject, title: `${titleOf(f.file.name)}${parts.length > 1 ? `, đề ${i + 1}` : ''}`.slice(0, 80), range: { ...range, tail: f.tail } }));
  });
  return { jobs, spare: keys.filter((k) => !alone.includes(k)).map((k) => k.file) };
}
