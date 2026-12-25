// Marks an exam done on paper. The app cannot read handwriting: the answers are typed, or read from the photos by Claude and pasted here.
import { SHOW, isAnswered, readChoices, readShorts, readTrueFalse } from './answer-key.js';
import { PARTS, PART_ORDER, SUBJECTS } from './exam-format.js';

const HEADS = { mine: 'BÀI LÀM', key: 'ĐÁP ÁN' };
const HOW = { choice: 'các chữ A, B, C, D viết liền', truefalse: 'mỗi câu 4 chữ Đ hoặc S viết liền, các câu cách nhau một dấu cách', short: 'các đáp số cách nhau bằng dấu chấm phẩy' };

// counts: questions per part when the paper is in the app, so Claude only reads the user's own answers.
export function promptFor(subject, counts = null) {
  const form = PART_ORDER.filter((part) => !counts || counts[part])
    .map((part) => `Phần ${PART_ORDER.indexOf(part) + 1}: (${counts ? `${counts[part]} câu, ` : ''}${HOW[part]})`).join('\n');
  return `Đây là ảnh bài làm trên giấy${counts ? '' : ' và đáp án'} của một đề ${SUBJECTS[subject].name}. Phần 1 là ${PARTS.choice}, phần 2 là ${PARTS.truefalse}, phần 3 là ${PARTS.short}.
Hãy đọc ảnh và trả lời đúng theo mẫu dưới đây, không thêm gì khác. Ghi đúng những gì có trong ảnh, không tự giải, không sửa câu sai. Câu bỏ trống hoặc không đọc rõ thì ghi dấu ?. Phần nào đề không có thì bỏ dòng đó.

${[HEADS.mine, ...(counts ? [] : [HEADS.key])].map((head) => `${head}\n${form}`).join('\n\n')}`;
}

// Reads a reply in that form. Gives { mine: { choice: 'BACD', ... }, key: { ... } }, only with the lines it has.
export function readReply(text) {
  const found = { mine: {}, key: {} };
  let side = 'mine';
  for (const line of text.normalize('NFC').replace(/[*`#>_]/g, '').split('\n').map((l) => l.trim())) {
    if (/^bài làm/i.test(line)) side = 'mine';
    else if (/^đáp án/i.test(line)) side = 'key';
    const hit = /^phần\s*(III|II|I|[123])\s*(?:\([^)]*\))?\s*[:.]\s*(?![\s(])(.+)$/i.exec(line);
    if (hit) found[side][PART_ORDER[(Number(hit[1]) || hit[1].length) - 1]] = hit[2].trim();
  }
  return found;
}

const EMPTY = { choice: () => null, truefalse: () => [null, null, null, null], short: () => null };
const read = (part, text) => (part === 'choice' ? { list: readChoices(text), rest: 0 } : part === 'short' ? { list: readShorts(text), rest: 0 } : { list: readTrueFalse(text).groups, rest: readTrueFalse(text).rest });

// The questions of a paper that is not in the app: only their answers are known.
export const bareQuestion = (part, place, answer) => ({ id: `${part}-${place}`, part, topic: null, level: null, inImage: true, stem: '', ...(part === 'truefalse' ? { statements: answer.map((a) => ({ text: '', answer: a })) } : { answer, options: ['', '', '', ''] }) });

// texts: { mine: { choice, truefalse, short }, key: { ... } }. pack: the paper when it is in the app, and then its own key counts.
// Gives the questions with the user's answers, and what still stops the marking.
export function matchAnswers(texts, pack = null) {
  const items = [];
  const problems = [];
  for (const part of PART_ORDER) {
    const mine = read(part, texts.mine[part] || '');
    let questions;
    if (pack) questions = pack.questions.filter((q) => q.part === part);
    else {
      const key = read(part, texts.key[part] || '');
      const open = key.list.map((v, i) => (isAnswered(part, v) ? 0 : i + 1)).filter(Boolean);
      if (key.rest) problems.push(`Đáp án phần ${PARTS[part]} còn thiếu ý ở câu cuối.`);
      if (open.length) problems.push(`Đáp án phần ${PARTS[part]} còn thiếu câu ${open.join(', ')}.`);
      questions = open.length ? [] : key.list.map((answer, i) => bareQuestion(part, i + 1, answer));
      if (open.length) continue;
    }
    if (mine.rest) problems.push(`Bài làm phần ${PARTS[part]} còn thiếu ý ở câu cuối. Ý bỏ trống ghi dấu ?.`);
    if (mine.list.length > questions.length) problems.push(`Phần ${PARTS[part]}: bài làm có ${mine.list.length} câu, đáp án có ${questions.length} câu.`);
    questions.forEach((question, i) => items.push({ question, place: i + 1, answer: mine.list[i] ?? EMPTY[part]() }));
  }
  return { items, problems };
}

export const showAnswer = (part, value) => (part === 'truefalse' ? SHOW.truefalse([value]) : value ?? '?');
export const rightAnswer = (q) => (q.part === 'truefalse' ? q.statements.map((s) => s.answer) : q.answer);
