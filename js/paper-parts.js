// Which part of the exam each question on the page belongs to, and which questions were not found.
// marks: question marks in reading order. n: the number printed on the paper (missing on marks added by hand). part: 0, 1, 2 under a "PHẦN I, II, III" heading.
import { PART_ORDER } from './exam-format.js';

// The number of a part, as in "PHẦN II", for a regular expression with the flags i and u. "PHẦN VI SINH VẬT" is about microbes.
export const PART_SIGN = '(i{1,3}|iv|v(?:i(?!\\s+sinh)|i{2,3})?|[1-4])(?![\\p{L}\\d])';
const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii'];
// "II" or "2" is 1. A fifth part and those after it have to be in capitals: null.
export function headingIndex(sign) {
  const at = ROMAN.indexOf(sign.toLowerCase());
  const index = at < 0 ? Number(sign) - 1 : at;
  return index > 3 && sign !== sign.toUpperCase() ? null : index;
}

// The rest of a note in brackets that began on the line above: "… Câu 4, / Phần III, mã đề 1206]". It is neither a heading nor a question.
export const isRestOfNote = (text, above = '') => /\[[^\]]*$/.test(above) && /^[^[]*\]/.test(text);

const LAST = PART_ORDER.length - 1;

// want: questions per part. A paper can leave a part out, then its count is 0.
const firstPart = (want) => Math.max(0, want.findIndex((n) => n > 0));
const partAfter = (part, want) => { const next = want.findIndex((n, p) => p > part && n > 0); return next < 0 ? part : next; };

// "PHẦN II" of a paper without true/false questions is its short answers. index: 0, 1, 2 as printed.
export function partOfHeading(index, parts) {
  const used = PART_ORDER.map((p, i) => i).filter((i) => parts[PART_ORDER[i]].count > 0);
  return used.find((i) => i >= index) ?? used.at(-1) ?? index;
}

// No useful numbers: fill the parts in order, each with its official length.
function inOrder(count, want) {
  const places = [];
  let part = firstPart(want);
  let n = 0;
  while (places.length < count) {
    if (n >= want[part] && partAfter(part, want) !== part) { part = partAfter(part, want); n = 0; continue; }
    places.push({ part, n: n += 1 });
  }
  return places;
}

// Numbers run on from 1 through all parts.
function runningOn(marks, want) {
  const total = want.reduce((a, b) => a + b, 0);
  const first = firstPart(want);
  let last = 0;
  const numbers = marks.map((m) => (last = m.n > last ? m.n : last + 1));
  if (last <= want[first] || last > total) return numbers.map((n) => ({ part: first, n }));
  return numbers.map((n) => (n <= want[0] ? { part: 0, n } : n <= want[0] + want[1] ? { part: 1, n: n - want[0] } : { part: 2, n: n - want[0] - want[1] }));
}

function byNumber(marks, want) {
  const headed = marks.some((m) => m.part > 0);
  const restarts = marks.filter((m) => m.n).some((m, i, all) => i && m.n <= all[i - 1].n);
  if (want.filter(Boolean).length === 1 || (!headed && !restarts)) return runningOn(marks, want);
  let part = firstPart(want);
  let last = 0;
  let printed = 0;
  let base = 0;       // for papers whose part II goes on counting from part I
  return marks.map((m, i) => {
    if (m.n) {
      const again = m.n === 1 && printed > 1 ? partAfter(part, want) : part;     // a heading can be missing or misread, a new Câu 1 is clear enough
      const next = headed && m.part !== undefined ? Math.max(again, m.part) : m.n <= printed ? partAfter(part, want) : part;
      if (next !== part) { base = m.n > printed ? printed : 0; part = next; last = 0; }
      last = Math.max(last + 1, m.n - base);
      printed = m.n;
    } else {
      const after = marks.slice(i + 1).find((x) => x.n);
      if (last >= want[part] && partAfter(part, want) !== part && (!after || after.part > part || after.n <= printed)) { part = partAfter(part, want); last = 0; base = 0; }
      last += 1;
      printed = last + base;
    }
    return { part, n: last };
  });
}

// Every question already has its part, by its words or by the user. Only the numbers inside each part are left to find.
function byPart(marks) {
  const last = [0, 0, 0];
  let [part, printed, base] = [marks[0].part ?? 0, 0, 0];
  return marks.map((m) => {
    if (m.place) return { part: m.part, n: m.place };
    if (m.isMoved) return { part: m.part, n: last[m.part] += 1 };
    const next = m.part ?? part;
    if (next !== part) { base = m.n > printed ? printed : 0; part = next; }
    const n = m.n ? m.n - base : 0;
    last[part] = n > last[part] && n <= last[part] + 4 ? n : last[part] + 1;
    printed = m.n || printed + 1;
    return { part, n: last[part] };
  });
}

// The numbers missing between the questions of each part.
const gapsIn = (numbers) => PART_ORDER.flatMap((part) => {
  const have = new Set(numbers[part]);
  return Array.from({ length: Math.max(0, ...have) }, (_, i) => i + 1).filter((n) => !have.has(n)).map((n) => ({ part, n }));
});

export function planParts(marks, parts) {
  if (marks.some((m) => m.isFixed)) {
    const places = byPart(marks);
    const numbers = Object.fromEntries(PART_ORDER.map((name, p) => [name, places.filter((x) => x.part === p).map((x) => x.n)]));
    return { numbered: true, places, numbers, gaps: marks.some((m) => m.section > 2) ? gapsIn(numbers) : [] };
  }
  const want = PART_ORDER.map((p) => parts[p].count);
  const total = want.reduce((a, b) => a + b, 0);
  const numbered = marks.length !== total && marks.filter((m) => m.n).length >= marks.length * 0.6 && marks.length > 0;
  const places = numbered ? byNumber(marks, want) : inOrder(marks.length, want);
  const numbers = Object.fromEntries(PART_ORDER.map((name, p) => [name, places.filter((x) => x.part === p).map((x) => x.n)]));
  return { numbered, places, numbers, gaps: numbered ? gapsIn(numbers) : [] };
}

// How many of the letters stand in the text in this order, each followed by "." or ")".
function lettersIn(words, letters) {
  let at = 0;
  let count = 0;
  for (const letter of letters) {
    const pattern = new RegExp(`(^|[^\\p{L}\\d])${letter}\\s*[.)${letter > 'Z' ? ':/' : ''}]`, 'gu');
    pattern.lastIndex = at;
    if (pattern.test(words)) { count += 1; at = pattern.lastIndex; }
  }
  return count;
}

// The part a question belongs to by its own words: options A to D, statements a to d, or neither. null when there is too little text to tell.
export function partByWords(words) {
  if (lettersIn(words, 'ABCD') >= 3) return 'choice';
  if (lettersIn(words, 'abcd') >= 3) return 'truefalse';
  return words.replace(/[^\p{L}]/gu, '').length > 12 ? 'short' : null;
}

// "ĐỀ SỐ 2", "ĐỀ THI THỬ CUỐI KÌ I – ĐỀ SỐ 2", "LỜI GIẢI ĐỀ 2": the number of the exam that starts there, or null.
const EXAM_NUMBER = [/^(?:(?:bảng\s+)?đáp án|(?:hướng dẫn\s+|lời\s+)?giải|hướng dẫn chấm)?(?:\s+chi tiết|\s+và lời giải)*\s*[:.–—-]?\s*đề\s+(?:thi\s+)?(?:số\s+)?0?(\d{1,2})\s*[.:]?$/i, /[–—:|-]\s*đề\s+(?:số\s+)?0?(\d{1,2})\s*[.:]?$/i];
export function examNumber(text) {
  if (text.length > 90) return null;
  const n = EXAM_NUMBER.map((r) => r.exec(text.trim())?.[1]).find(Boolean);
  return n ? Number(n) : null;
}

// Whether these lines hold several numbered exams and this one is among them.
export function hasExams(lines, number) {
  const seen = new Set(lines.map((l) => examNumber(l.text)).filter(Boolean));
  return seen.size > 1 && seen.has(number);
}

// Lets through the lines of one exam, and those before the first numbered heading. number: null for all.
export function examFilter(number) {
  let current = null;
  return (line) => {
    current = examNumber(line.text) ?? current;
    return !number || current === null || current === number;
  };
}

// The kinds of questions a heading names.
const NAMED = [['short', /trả lời ngắn/iu], ['truefalse', /đúng\s*([,/–-]|hoặc|hay)?\s*sai/iu], ['choice', /nhiều (phương án|lựa chọn)|một phương án/iu]];
export const kindsNamed = (text) => NAMED.filter(([, words]) => words.test(text)).map(([kind]) => kind);
// What a heading says about the questions under it, or null.
export const partByHeading = (text) => kindsNamed(text)[0] || null;

const SHARE = /^ph[ầa]n\s+(?:i{1,3}|iv|[1-4])(?![\p{L}\d])([\s.:)–—-]*)(.*)$/iu;
const ON_QUESTIONS = /(?:^|[^\p{L}])(?:câu|trắc nghiệm|tự luận|trả lời|thí sinh|phương án|lựa chọn|đúng\s*(?:[,/–-]|hoặc|hay)?\s*sai)(?!\p{L})|\d\s*(?:điểm|đ)(?!\p{L})|^\d{1,2}\s*[.:)–-]?\s*[A-DĐS]{1,4}(?![\p{L}\d])/iu;
const DIVIDES = /(?:^|[^\p{L}\d])(?:hai|ba|bốn|[2-4]|các|mỗi|từng|thành|làm)\s+phần(?!\s*(?:trăm|mười|nghìn|triệu|tử)|\p{L})|(?:^|[^\p{L}])phần\s+(?:bằng|đều|(?:i{1,3}|[1-4])(?![\p{L}\d]))/iu;
const STEP = /[=→⇒]|\d\s*(?:g|gam|kg|mol|m?l|lít|M|%)(?!\p{L})/u;
// "Phần 1: cho tác dụng với …" in a question that divides something, or a label under its figure: not the heading of a part.
// before: the words of the question it stands in, '' outside of questions. after: the next line.
export function isShare(text, before, after = '') {
  const [, sign, rest] = SHARE.exec(text) || [];
  if (rest === undefined || !before || /^PH/.test(text)) return false;
  if (SHARE.test(rest)) return true;
  if (ON_QUESTIONS.test(rest)) return false;
  if (!rest) return DIVIDES.test(before) && !/^câu\s*\d/i.test(after) && !ON_QUESTIONS.test(after);
  return DIVIDES.test(before) || /^p/.test(text) || (!sign.trim() && /^\p{Ll}/u.test(rest)) || STEP.test(rest) || rest.length > 40;
}

// "đáp án đúng trong các chất sau", "hết." as the last word of a sentence: a line in small letters goes on with the one above it and closes no question.
const GOES_ON = /^(?:hết[.\s]*$|(?:đáp án|lời giải|hướng dẫn giải)\s+(?!chi tiết|[A-D](?!\p{L}))\p{Ll})|^Đáp án nào(?!\p{L})/u;
export const goesOn = (text) => GOES_ON.test(text);

// Whether a question has its options only after the line that was taken for its end. own, after: the words before and after that line, up to the next question.
export const isEndedEarly = (own, after) => lettersIn(own, 'ABCD') < 2 && lettersIn(after, 'ABCD') === 4;

const BREAKS_OFF = /(?:[:,;]|(?:^|[^\p{L}])(?:và|hoặc|hay|của|với|trong|thì|các|những|cho|từ|vào|theo|khi|nếu|để|ở|tại|do|bởi|như|sau|mỗi|về|gồm))$/iu;
const WANTS_ANSWER = /(?:(?:^|[^\p{L}])(?:là|bằng|được|dần|số|án|đúng|sai)|=)\s*:$/iu;
const ANSWER_PLACE = /^[^\p{L}]*(?:đáp\s*(?:số|án)|đá\s*p\s*(?:số|án)|trả lời|kết quả|đ[sa]|kq)(?!\p{L})/iu;
// Whether a question breaks off in the middle of a sentence, or lacks its four statements. part: what it is. words, last: see cutQuestions.
export function isCutShort(part, words, last) {
  if (part === 'truefalse' && lettersIn(words, 'abcd') < 2) return true;
  return part !== 'choice' && !!last && last.under < 0.9 && BREAKS_OFF.test(last.text) && !WANTS_ANSWER.test(last.text) && !ANSWER_PLACE.test(last.text);
}

const SECTION_NUMBER = new RegExp(`^ph[ầa]n\\s+${PART_SIGN}\\s*[.:)–—-]*\\s*`, 'iu');
const SECTION_SIGN = /^(?:(?:[ivx]{1,4}|[a-d]|\d)\s*[.:)\/–—-]+|dạng\s+\d\s*[.:)–—-]*|phần\s+(?:thi\s+)?)\s*/iu;
// The heading of a part, however it is written: "PHẦN II. …", "II. TRẮC NGHIỆM ĐÚNG SAI", "DẠNG 3. Trả lời ngắn", "B. TỰ LUẬN".
// { index: from 0 as printed or null, kind: a part, 'essay' or null }, or null for any other line.
export function sectionOf(text) {
  if (text.length > 160) return null;
  const sign = SECTION_NUMBER.exec(text);
  const numbered = sign && headingIndex(sign[1]) !== null ? sign : null;
  const rest = text.slice((numbered || SECTION_SIGN.exec(text))?.[0].length || 0);
  const isLoud = rest === rest.toUpperCase() && rest.length > 6;
  if (/^(?:câu\s+hỏi\s+|bài\s+tập\s+|phần\s+)?tự\s+luận(?!\p{L})(?!.*trả\s+lời\s+ngắn)/iu.test(rest) && (numbered || isLoud || rest.length < 40)) return { index: null, kind: 'essay' };
  const kind = partByHeading(text);
  if (numbered) return { index: headingIndex(numbered[1]), kind };
  return kind && (isLoud || /^(?:câu\s+)?(?:hỏi\s+)?(?:trắc\s+nghiệm|trả\s+lời\s+ngắn\s*[.:(]?$)/iu.test(rest)) ? { index: null, kind } : null;
}

// The same for the essay questions in a key, where "Tự luận" alone can also be the name of a way to solve something.
const KEY_ESSAY = /^(?:(?:bảng\s+)?đáp\s+án|hướng\s+dẫn(?:\s+(?:chấm|giải))?|lời\s+giải)(?:\s+chi\s+tiết)?\s*[:.–—-]?\s*(?:phần\s+)?(?:(?:i{1,3}|iv|[1-4])\s*[.:–—-]*\s*)?tự\s+luận(?!\p{L})/iu;
export const isEssayHead = (text) => text.length < 160 && (KEY_ESSAY.test(text) || (sectionOf(text)?.kind === 'essay' && (SECTION_NUMBER.test(text) || /^(?:[IVX]{1,4}|[A-D]|\d)\s*[.:)/–—-]/u.test(text) || text === text.toUpperCase())));

// The counts of a paper with one kind of question.
export function wholeParts(marks, parts, whole) {
  let last = 0;
  marks.forEach((m) => { last = m.n > last ? m.n : last + 1; });
  const count = last > marks.length * 1.5 + 2 ? marks.length : last;
  return Object.fromEntries(PART_ORDER.map((p) => [p, { ...parts[p], count: p === whole ? count : 0 }]));
}

// Whether a paper has no parts at all: multiple choice, true/false and short questions take turns under numbers that run on.
// told: the kinds by the answers under the questions, see key-solutions.js. Where those are known, one kind that comes back is enough.
export function areMixed(marks, kinds, told = []) {
  const hasParts = marks.some((m, i) => ('heading' in m ? m.heading : m.part) > 0 || m.says || (i && m.n === 1));
  const turnsOf = (list) => list.filter(Boolean).filter((kind, i, all) => i && kind !== all[i - 1]).length;
  const isTold = told.filter(Boolean).length >= Math.max(3, marks.length * 0.8);
  return !hasParts && (turnsOf(kinds) > Math.max(2, marks.length * 0.2) || (isTold && turnsOf(told) >= new Set(told.filter(Boolean)).size));
}

// The numbers that are missing in a row of questions without parts.
export function lostNumbers(marks) {
  const all = marks.map((m) => m.n);
  if (!all.every((n, i) => n > (all[i - 1] || 0))) return [];
  return Array.from({ length: all.at(-1) || 0 }, (_, i) => i + 1).filter((n) => !all.includes(n));
}

// Whether these questions are better taken one by one than as a paper: there are only a few, or their numbers go up and down.
export function areCollected(marks, kinds) {
  const wild = marks.filter(({ n }, i) => i && n > 1 && marks[i - 1].n && (n <= marks[i - 1].n || n > marks[i - 1].n + 4)).length;
  return marks.length < 8 || wild > marks.length * 0.2 || areMixed(marks, kinds);
}

// The parts of such a paper: every question is what its own words say. It keeps its printed number as long as no other has the same.
export function collectedParts(marks, kinds, official) {
  const usual = PART_ORDER.map((p) => [kinds.filter((k) => k === p).length, p]).sort((a, b) => b[0] - a[0])[0][1];
  const isUnique = marks.every((m) => m.n) && new Set(marks.map((m) => m.n)).size === marks.length;
  const last = [0, 0, 0];
  marks.forEach((m, i) => {
    if (!('heading' in m)) m.heading = m.part;
    if (!m.isSet) m.part = PART_ORDER.indexOf(kinds[i] || usual);
    last[m.part] += 1;
    Object.assign(m, { isFixed: true, place: isUnique ? m.n : last[m.part] });
  });
  return Object.fromEntries(PART_ORDER.map((name, p) => [name, { ...official[name], count: Math.max(0, ...marks.filter((m) => m.part === p).map((m) => m.place)) }]));
}

const REORDERED = 1;        // short questions before the true/false ones
const NEW_PART = 1.5;       // a new part without a heading or a new Câu 1 needs more than one odd question
const LEFT_OUT = 0.5;       // a heading that starts no new part

// Which parts this paper really has. Most papers are left as they are; one with only multiple choice, or with ten true/false questions, gets its own counts.
// marks: question marks in reading order, says: what the heading above them says. kinds: partByWords of each.
// official: the parts of the subject, printed: { 0: 18 } the counts printed under the headings, which come first. unsure: the words were read from a picture.
// Returns the parts for this paper. Marks get the part they now belong to; what was printed stays in "heading".
// isFree: the subject has no official paper, so a school exam has as many questions as there are.
export function fitParts(marks, kinds, official, { printed = {}, unsure = false, isFree = false } = {}) {
  const parts = Object.fromEntries(PART_ORDER.map((name, p) => [name, { ...official[name], count: printed[p] ?? official[name].count }]));
  // A paper with other counts than usual: a part without a printed count has as many questions as there are.
  const isOther = PART_ORDER.some((name) => parts[name].count !== official[name].count);
  const total = marks.length;
  if (marks.some((m) => m.isSet)) {     // the user said what kind each question is
    const { numbers } = planParts(marks, parts);
    return Object.fromEntries(PART_ORDER.map((name) => [name, { ...parts[name], count: Math.max(0, ...numbers[name]) }]));
  }
  marks.forEach((m) => { if ('heading' in m) m.part = m.heading; delete m.isFixed; });
  if (!total) return parts;
  // Under a fourth heading every kind of question can come again. Each there is what its own options or statements show, or what the heading says.
  const later = marks.findIndex((m) => m.section > 2);
  if (later > 0) {
    const first = marks.slice(0, later);
    const own = fitParts(first, kinds.slice(0, later), official, { printed, unsure, isFree });
    const before = planParts(first, own).places.map((x) => x.part);
    marks.forEach((m, i) => {
      if (!('heading' in m)) m.heading = m.part;
      Object.assign(m, { part: i < later ? before[i] : PART_ORDER.indexOf((kinds[i] !== 'short' && kinds[i]) || m.says || 'short'), isFixed: true });
    });
    const { numbers } = planParts(marks, own);
    return Object.fromEntries(PART_ORDER.map((name, p) => [name, { ...own[name], count: Math.max(marks.slice(later).some((m) => m.part === p) ? 0 : own[name].count, ...numbers[name]) }]));
  }
  // In a file with real text the options are nearly always there to see, so a question without any is a short one.
  const isClear = !unsure && kinds.filter((k) => k && k !== 'short').length >= total * 0.5;
  const newPart = isClear ? 1 : NEW_PART;
  const plan = planParts(marks, parts).places.map((x) => x.part);
  const odd = (i, p) => {
    const says = marks[i].says && PART_ORDER.indexOf(marks[i].says) !== p ? 2 : 0;
    const kind = kinds[i];
    return says + (!kind || PART_ORDER.indexOf(kind) === p ? 0 : kind === 'short' && !isClear ? 0.5 : 1);
  };
  const isBreak = marks.map((m, i) => i > 0 && ((m.part !== undefined && m.part !== marks[i - 1].part) || (m.n && marks[i - 1].n && m.n <= marks[i - 1].n)));
  const priceOf = (places) => places.reduce((sum, p, i) => sum + odd(i, p) + (!i || p === places[i - 1] ? (isBreak[i] ? LEFT_OUT : 0) : isBreak[i] ? 0 : newPart), 0);
  let best = { places: plan, price: priceOf(plan) };
  const planPrice = best.price;
  for (let a = 0; a <= total; a++) for (let b = a; b <= total; b++) {
    for (const [second, third] of isClear && a < b && b < total ? [[1, 2], [2, 1]] : [[1, 2]]) {
      const places = marks.map((_, i) => (i < a ? 0 : i < b ? second : third));
      const price = priceOf(places) + (second === 2 ? REORDERED : 0);
      if (price < best.price) best = { places, price };
    }
  }
  const isUsual = PART_ORDER.every((name, p) => plan.filter((x) => x === p).length === parts[name].count);
  const margin = Math.max(isUsual ? 3 : 0.9, unsure || isUsual ? total * 0.12 : 0);
  const isNew = planPrice - best.price > margin;
  const places = isNew ? best.places : plan;
  // A school exam with 20 choices instead of 18: more questions than the official count, numbered without a gap.
  const isLonger = PART_ORDER.some((name, p) => { const own = marks.filter((m, i) => plan[i] === p && m.n); return own.length > parts[name].count && own.every((m, i) => !i || m.n === own[i - 1].n + 1); });
  if (!isFree && !isNew && !isLonger && !isOther && new Set(plan).size === PART_ORDER.length) return parts;

  // The number of the last question of each part, so one that was not found still leaves its place.
  const counts = [0, 0, 0];
  let [part, last, base, before] = [-1, 0, 0, 0];
  marks.forEach((m, i) => {
    if (places[i] !== part) { base = m.n > before ? before : 0; part = places[i]; last = 0; }
    last = m.n && m.n - base > last ? m.n - base : last + 1;
    before = m.n || before + 1;
    counts[part] = last;
  });
  PART_ORDER.forEach((_, p) => { const found = places.filter((x) => x === p).length; if (counts[p] > found * 1.5 + 2) counts[p] = found; });
  Object.entries(printed).forEach(([heading, count]) => {
    const under = places.filter((_, i) => marks[i].part === Number(heading));
    const p = under.length ? under[0] : Number(heading);
    if (under.every((x) => x === p) && (under.length || !isNew)) counts[p] = Math.max(counts[p], count);
  });
  const isOutOfOrder = places.some((p, i) => p < places[i - 1]);
  if (isNew) marks.forEach((m, i) => { if (!('heading' in m)) m.heading = m.part; m.part = places[i]; if (isOutOfOrder) m.isFixed = true; });
  return Object.fromEntries(PART_ORDER.map((name, p) => [name, { ...parts[name], count: counts[p] }]));
}

// Looks again, less strictly, for questions the first pass missed. between(from, to) gives the lines between two marks (undefined: start or end).
// Returns the line and its number, or null.
export function findMissed(marks, parts, between) {
  const { numbered, places, numbers, gaps } = planParts(marks, parts);
  if (!numbered) return null;
  const headed = marks.some((m) => m.part > 0);
  const tails = PART_ORDER.filter((part) => numbers[part].length && numbers[part].at(-1) < parts[part].count).map((part) => ({ part, n: numbers[part].at(-1) + 1, tail: true }));
  for (const { part, n, tail } of [...gaps, ...tails]) {
    const p = PART_ORDER.indexOf(part);
    const next = places.findIndex((x) => x.part > p || (x.part === p && x.n > n));
    const at = next < 0 ? marks.length : next;
    const near = marks[at - 1];
    const shift = near?.n && places[at - 1].part === p ? near.n - places[at - 1].n : 0;
    const name = `c\\s*[âa]\\s*u\\s*${n + shift}(?!\\d)`;
    const start = new RegExp(`^${name}${tail ? '\\s*[.:)]' : ''}`, 'i');
    const inside = new RegExp(`\\s${name.replace('c', 'C')}\\s*[.:)]\\s*\\S`);     // printed on the same line as something else
    const line = between(near, marks[at]).find((l) => start.test(l.text) || (!tail && inside.test(l.text)));
    if (line) return { line, n: n + shift, part: headed ? p : undefined };
  }
  return null;
}
