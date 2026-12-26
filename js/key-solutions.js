// Finds the answer in the solution of one question: "Chọn B", "a) Đúng. Vì …", "Đáp số: 12,5".
import { tidy } from './key-signs.js';

const ANSWER = '(?:chọn|đáp\\s*án|phương\\s*án|đ\\/a)(?:\\s+(?:đáp\\s*án|phương\\s*án|câu|ý|đúng|chính\\s+xác|cần\\s+chọn|là))*\\s*[:.=→⇒–-]*\\s*';
const CHOSEN = new RegExp(`${ANSWER}([A-Da-d])(?![\\p{L}\\d])`, 'giu');
const LEFT_OUT = /(?:loại|loại\s+bỏ|bỏ|không|chưa|các|những|hai|ba|cách)\s*$/iu;       // "loại đáp án B", "số cách chọn"
const NOT_THIS = /^\s*[.)]?\s*(?:,|;|\/|và|hoặc|hay)\s*[A-D](?![\p{L}\d])|^\s*[.)]?\s*(?:là\s+)?(?:sai|không|chưa)(?!\p{L})|^\s*[=+×·∩∪⊂∈<>≤≥′']/iu;       // "đáp án A, B", "đáp án B sai", "C = 1001"
const EXPLAINED = /^\s*là\s+(?!(?:đáp|phương)\s*án|đúng|chính\s+xác|câu\s|phù\s+hợp|thỏa)/iu;        // "phương án A là phép lai phân tích" tells about A
// A formula in a PDF often has a gap after its comma: "19, 4".
const NUMBER = '([-−–]?\\s?\\d{1,3}(?:[ .]\\d{3})+(?![\\d,.]*\\d)|[-−–]?\\s?\\d+(?:[.,]\\d+|,\\s\\d{1,3})?)(?![\\d]|[.,]\\d|\\s*[×^*/]|\\s*[.·x]\\s*10)';
const VALUES = [
  new RegExp(`(?:đáp\\s*án|đáp\\s*số|trả\\s*lời|đs)(?:\\s+(?:đúng|cần\\s+điền|cuối\\s+cùng|câu\\s+\\d+|là))*\\s*[:=.]?\\s*${NUMBER}`, 'giu'),
  new RegExp(`(?:kết\\s*quả|kq|điền)(?:\\s+(?:đúng|cần\\s+điền|cuối\\s+cùng|là|số))*\\s*[:=]?\\s*${NUMBER}`, 'giu'),
];

const VERDICT = '(Đúng|ĐÚNG|đúng|Sai|SAI|sai|Đ|S)(?![\\p{L}\\d])';
const STATEMENT = /(?:^|[\s;,.(:+•*–-])(?:(?:ý|lệnh\s+hỏi|mệnh\s+đề|phát\s+biểu|nhận\s+định|khẳng\s+định|câu)\s+)?\(?([a-d])(?:\s*[).:]|(?=\s*[-–]\s*[ĐS](?!\p{L}))|(?=\s+(?:là\s+)?(?:đúng|sai|Đúng|Sai|ĐÚNG|SAI)(?!\p{L})))/gu;
const AT_START = new RegExp(`^[\\s(\\[:.–-]*(?:là\\s+|(?:phát\\s+biểu|nhận\\s+định|mệnh\\s+đề|khẳng\\s+định|ý)\\s+(?:này\\s+)?)?${VERDICT}`, 'u');
const IN_BRACKETS = new RegExp(`[([]\\s*${VERDICT}\\s*[)\\]]`, 'gu');
const AT_END = new RegExp(`(?:[.;:!?)→⇒–-]|=>|->)\\s*(?:vậy|nên|suy\\s+ra|do\\s+đó|kết\\s+luận)?[\\s:,]*(?:(?:phát\\s+biểu|nhận\\s+định|mệnh\\s+đề|khẳng\\s+định|ý|câu)\\s+)?(?:[a-d]\\)?\\s+)?(?:là\\s+)?${VERDICT}[\\s.;,)]*$`, 'iu');
const AFTER_ARROW = new RegExp(`(?:→|⇒|=>|->)\\s*(?:[a-d]\\)?\\s+)?(?:là\\s+)?${VERDICT}`, 'gu');
const WHOLE = /đáp\s*án\s*[:.]?\s*((?:(?:Đúng|Sai|[ĐS])[\s,;.–-]*){4})(?!\p{L})/iu;
const TOGETHER = /((?:(?:^|[\s,;(])(?:ý\s+)?[a-d]\)?(?:\s*(?:,|;|và)|(?=\s)))+)\s*(?:đều\s+|là\s+|câu\s+|ý\s+)*(đúng|sai)(?!\p{L})/giu;     // "a, c đúng; b, d sai"

const FIRST_WORD = /^\s*(Đúng|ĐÚNG|Sai|SAI)(?=\s*[.:,;!]|\s*$|\s+vì(?!\p{L}))/u;

const isTrue = (t) => /^đ/iu.test(t);
// The comma is the decimal sign. "6.000" is six thousand, answers never have three decimals.
export const cleanNumber = (t) => { const s = t.replace(/[\s%]/g, '').replace(/[−–]/g, '-'); return /^-?[1-9]\d{0,2}\.\d{3}$/.test(s) ? s.replace('.', '') : s.replace('.', ','); };
const lastIn = (text, pattern) => [...text.matchAll(pattern)].at(-1);

// Whether the letter at this place opens the options of the question: "Chọn đáp án đúng. A. … B. … C. …".
function isOption(rest, letter) {
  const next = 'ABCD'['ABCD'.indexOf(letter) + 1];
  return !!next && /^\s*[.)]/.test(rest.slice(1)) && new RegExp(`(?:^|\\s)${next}\\s*[.)]`, 'u').test(rest);
}

function choiceIn(text) {
  const isMeant = (rest) => !NOT_THIS.test(rest.slice(1)) && !EXPLAINED.test(rest.slice(1)) && !isOption(rest, rest[0]);
  const start = text.trimStart();
  const first = /^[A-D](?![\p{L}\d])/u.test(start) && isMeant(start) && !(/^D\s*[.)]/.test(start) && /\sA\s*[.)]/.test(start)) ? start[0] : null;
  if (first && /^.\s*(?:[.:)]|$)/m.test(start)) return first;     // "Câu 1. B. Vì …"
  const all = [...text.matchAll(CHOSEN)].filter((m) => /[A-D]/.test(m[1]) && isMeant(text.slice(m.index + m[0].length - 1)) && !LEFT_OUT.test(text.slice(Math.max(0, m.index - 12), m.index)));
  return all.at(-1)?.[1] || first;
}

function verdictOf(words) {
  const at = AT_START.exec(words) || lastIn(words, IN_BRACKETS) || AT_END.exec(words) || lastIn(words, AFTER_ARROW);
  return at ? isTrue(at[1]) : null;
}

function truthsIn(text) {
  const whole = WHOLE.exec(text);
  if (whole) return whole[1].match(/đúng|sai|[đs]/giu).map(isTrue);
  const truths = {};
  const starts = [...text.matchAll(STATEMENT)];
  starts.forEach((m, i) => { const v = verdictOf(text.slice(m.index + m[0].length, starts[i + 1]?.index)); if (v !== null) truths[m[1]] = v; });
  if (Object.keys(truths).length < 4) for (const m of text.matchAll(TOGETHER)) for (const s of m[1].replace(/ý|và/giu, ' ').match(/[a-d]/g) || []) truths[s] ??= isTrue(m[2]);
  const four = [...'abcd'].map((s) => truths[s]);
  if (four.every((v) => v !== undefined)) return four;
  // A list without its letters: four lines that start with "Đúng" or "Sai".
  const firsts = Object.keys(truths).length ? [] : text.split('\n').map((t) => FIRST_WORD.exec(t)?.[1]).filter(Boolean);
  return firsts.length === 4 ? firsts.map(isTrue) : null;
}

// In the exam itself only what stands under the question counts: "điền 9 số" and "chọn A" can be words of the question.
const OPENING = /^\s*(?:lời\s+giải|hướng\s+dẫn|giải(?!\p{L})|đáp\s*(?:án|số)|đ\/[as]|đs(?!\p{L})|chọn(?!\s+(?:đáp|phương|câu|phát|khẳng|mệnh)\s*\p{L}+\s+(?:đúng|sai))|trả\s+lời|kết\s+quả|<?\s*key\s*[=:])/iu;
const LAST_WORDS = /(?:^|[\s.;])((?:chọn|đáp\s*án)\s*[:.]?\s*[A-D]\s*\.?\s*)$/iu;
function belowQuestion(text) {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => OPENING.test(l));
  return at >= 0 ? lines.slice(at).join('\n') : LAST_WORDS.exec(text)?.[1] || '';
}

// Whether a solution gives two different numbers as its answer: one of them may belong to a question that was not seen.
export function isTorn(raw, isExam = false) {
  const text = isExam ? belowQuestion(tidy(raw)) : tidy(raw);
  return new Set([...text.matchAll(VALUES[0])].map((m) => cleanNumber(m[1]))).size > 1;
}

// text: what stands after "Câu 5.", lines kept apart. part: when it is known. isExam: the question itself stands there, too.
// Returns { choice, truefalse, short }, null where nothing was found.
export function answerIn(raw, part, isExam = false) {
  const whole = tidy(raw);
  const text = isExam ? belowQuestion(whole) : whole;
  const key = /<?\s*key\s*[=:]\s*([^\s>]+)/i.exec(text)?.[1];
  const number = key ? new RegExp(`^${NUMBER}$`, 'u').exec(key)?.[1] : VALUES.map((v) => lastIn(text, v)?.[1]).find(Boolean);
  return {
    choice: part && part !== 'choice' ? null : key && /^[A-D]$/.test(key) ? key : choiceIn(text),
    truefalse: part && part !== 'truefalse' ? null : truthsIn(key ? `Đáp án: ${key}` : text) || (isExam ? truthsIn(whole) : null),
    short: part === 'short' && number ? cleanNumber(number) : null,
  };
}
