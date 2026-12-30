// Finds the exams inside one file: where each starts and ends, how many questions it has, and where a key shared by all of them begins.
// Titles are not enough, many files have none or put the next exam in the middle of a page. So this looks at the questions themselves:
// the numbers start again, and multiple choice comes back after the true/false or short questions.
import { plainText } from './exam-kind.js';
import { examNumber, isShare, partByWords, sectionOf } from './paper-parts.js';

export const KEY_START = /^(bảng\s+)?(đáp án|hướng dẫn giải|hướng dẫn chấm|lời giải)/i;
export const QUESTION = /^c[âa]u\s*(\d{1,2})(?!\d)\s*[.:)\]([](?!\s*mỗi câu)/i;
const PAPER_HEAD = /^đề\s+(số|thi|ôn|kiểm|\d)|thời gian làm bài|^sở\s+(gd|giáo dục)/i;
const TOP_LINE = /^\(?(trường|phòng|tổ|cụm|bộ|mã đề|họ (và|,)|số báo danh|đề (thi )?(có|gồm)|môn|năm học|k[ìỳ] thi|trang)/i;      // may stand above the head of an exam
const ANSWER_LINE = /^(đáp án|đáp số|trả lời|kq|kết quả|đs|hết)\s*[:.]?/i;
const ENOUGH = 8;           // questions of one kind that make an exam by themselves

export const startOf = (text) => plainText(text).replace(/[^a-z0-9]/g, '').slice(0, 45);
const isTitle = (text) => TOP_LINE.test(text) || PAPER_HEAD.test(text) || examNumber(text) !== null || (text === text.toUpperCase() && /\p{L}{3}/u.test(text) && !/^[A-D]\s*[.)]/.test(text)) || (text.length < 60 && !/[.?:;…_%]$/.test(text) && !/^([a-d]\s*[.)]|\d)/i.test(text) && !ANSWER_LINE.test(text) && /^(bài|đề|kiểm tra|ôn)/i.test(text));

// Lines with their place, without what is printed on top or at the bottom of every page: "Đề thi thử … Trang 3" is not the head of an exam.
function rowsOf(pages) {
  const shape = (text) => text.replace(/trang\s*\d+(\s*\/\s*\d+)?/i, '');
  const onPages = new Map();
  for (const lines of pages) for (const s of new Set(lines.map((l) => shape(l.text)))) onPages.set(s, (onPages.get(s) || 0) + 1);
  const isRunning = (text) => pages.length > 2 && !QUESTION.test(text) && !/^[a-d]\s*[.):\/]/i.test(text) && !sectionOf(text) && onPages.get(shape(text)) > pages.length / 2;
  return pages.flatMap((lines, page) => lines.map(({ text }, at) => ({ text, page, at }))).filter((r) => !isRunning(r.text));
}

// Questions whose numbers go up, with what stands above the first one.
function runsOf(rows) {
  const runs = [];
  let run = null;
  let above = { from: 0 };
  let essay = false;
  let question = null;
  rows.forEach(({ text }, i) => {
    const n = Number(QUESTION.exec(text)?.[1]);
    if (!n) {
      const section = isShare(text, question?.words, rows[i + 1]?.text) ? null : sectionOf(text);
      if (section) { essay = section.kind === 'essay'; above.section = section; above.sectionAt = i; }
      else if (KEY_START.test(text) && text.length < 70 && !/^(đáp án|lời giải)\s*[:.]/i.test(text)) above.key ??= i;
      else if (PAPER_HEAD.test(text) || examNumber(text) !== null) { above.head ??= i; above.lastHead = i; essay = false; }
      if (question) question.words += ` ${text}`;
      return;
    }
    if (essay) return;
    if (!run || n === 1 || (n <= 3 && run.last >= n + 5)) { run = { questions: [], above, last: 0 }; runs.push(run); }
    else if (above.section?.kind) run.sections = [...(run.sections || []), above.section.kind];
    question = { i, n, words: text };
    run.questions.push(question);
    run.last = n;
    above = { from: i + 1 };
  });
  for (const r of runs) {
    const kinds = r.questions.map((q) => partByWords(q.words));
    const has = (kind) => kinds.filter((k) => k === kind).length;
    r.has = { choice: has('choice'), truefalse: has('truefalse'), short: has('short') };
    r.isChoice = r.has.choice > r.questions.length / 2;
  }
  return { runs, rest: above };
}

// The first line of an exam: its title and the lines around it, or the heading of its first part.
function headAt(rows, run) {
  const { above, questions } = run;
  let at = above.head ?? (above.section ? above.sectionAt : questions[0].i);
  while (at > above.from && isTitle(rows[at - 1].text) && !sectionOf(rows[at - 1].text)) at -= 1;
  return at;
}

// pages: the lines of each page, questions written as "Câu n.". Returns { exams, tail }.
// An exam: { from, to, count } with page numbers from 1. If it starts or ends inside a page, head or stop is the place of that line on the page, from 0.
// tail: the page where a key shared by several exams begins.
export function splitExams(pages) {
  const rows = rowsOf(pages);
  const exams = [];
  let now = null;
  let key = null;            // where the answers after the last exam begin
  const { runs, rest } = runsOf(rows);
  for (const run of runs) {
    const { above, questions, has } = run;
    const starts = questions.map((q) => startOf(q.words)).filter((s) => s.length > 20);
    if (above.key !== undefined && now?.count >= Math.min(ENOUGH, 5)) key ??= above.key;
    if (now) {
      const isAgain = starts.length > 0 && starts.slice(0, 6).filter((s) => exams.some((e) => e.starts.has(s))).length > Math.min(6, starts.length) / 2;      // solutions that repeat the questions
      const { section } = above;
      const isLater = section && (above.head === undefined || above.sectionAt > above.head) && (section.index > 0 || ['truefalse', 'short'].includes(section.kind));
      const isFirst = section && !isLater && above.sectionAt > (above.key ?? -1) && (section.index === 0 || section.kind === 'choice');
      // "ĐÁP ÁN … ĐỀ SỐ 1": the answers of an exam that is there already.
      const title = above.lastHead > (above.key ?? -1) ? rows[above.lastHead].text : null;
      const head = title !== null && !(key !== null && examNumber(title) && examNumber(title) <= exams.length);
      const isNew = !isAgain && !isLater && questions[0].n === 1 && (
        (head && (now.count >= 15 || (run.isChoice && now.count >= 5)))
        || (key !== null && title === null && run.isChoice && questions.length >= ENOUGH)
        || (key === null && run.isChoice && (isFirst || now.others >= 2 || (now.count >= ENOUGH && questions.length >= ENOUGH))));
      if (isAgain && key === null) key = questions[0].i;
      if (!isNew) {
        if (key === null) { now.count += questions.length; now.others += has.truefalse + has.short; starts.forEach((s) => now.starts.add(s)); }
        continue;
      }
    }
    now = { start: now ? headAt(rows, run) : 0, count: questions.length, others: has.truefalse + has.short, starts: new Set(starts) };
    exams.push(now);
    key = null;
  }
  if (key === null && now && rest.key !== undefined) key = rest.key;
  const tail = exams.length > 1 && key !== null ? rows[key].page + 1 : Infinity;
  const list = exams.map(({ start, count }, i) => {
    const { page, at } = i ? rows[start] : { page: 0, at: 0 };
    const isInside = rows.some((r) => r.page === page && r.at < at);
    return { from: page + 1, to: i < exams.length - 1 ? Infinity : tail, count, ...(isInside && { head: at }) };
  });
  list.slice(0, -1).forEach((exam, i) => {
    const next = list[i + 1];
    if (next.head) Object.assign(exam, { to: next.from, stop: next.head });
    else exam.to = Math.max(exam.from, next.from - 1);
  });
  return { exams: list, tail };
}
