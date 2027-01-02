// A mistake card is either a question from a pack (card.question) or one the user added by photo, file or text.
// wrong: the last wrong answer to a question from a pack. mine: the same for one the user added, as text.
// answerImage: a picture of the answer or the solution of a question the user added.
// reason, note, noteImages: why it went wrong.
import { cleanText } from './clean-text.js';
import { newId } from './db.js';
import { PARTS, REASONS } from './exam-format.js';
import { esc, figure, rich } from './html.js';
import { keyOf, levelOf } from './level.js';
import { rightAnswer, showAnswer } from './paper-work.js';
import { answerReview, questionBody, saidText } from './question.js';
import { firstStep } from './schedule.js';

// A card for a question that was cut out of a file. from: where it stood there, shown in lists. day: today.
export const cardFrom = (q, { subject, from, day }) => ({
  id: newId(), packId: null, sample: false, history: [], createdOn: day, ...firstStep(day), subject, part: q.part, text: from, image: q.image,
  answer: q.unsolved ? '' : `Đáp án: ${showAnswer(q.part, rightAnswer(q))}`, answerImage: q.explainImage || null, mine: '',
  topic: q.topic, level: levelOf(q), guessed: q.topic === 'khac' ? ['topic'] : [], reason: null, note: '', noteImages: [], updatedAt: Date.now(),
});

// A card for a question of an exam in the app.
export const packCard = ({ packId, sample, subject, question }, day) => ({
  id: keyOf(packId, question.id), packId, sample: !!sample, subject, topic: question.topic, part: question.part, question,
  note: '', noteImages: [], wrong: null, history: [], createdOn: day, reason: null, ...firstStep(day), updatedAt: Date.now(),
});
// The same for a question that was answered right and has a star, as the right answer can have been luck. byStar: nothing else speaks for this card.
export const starCard = (from, day) => ({ ...packCard(from, day), reason: 'chua-chac', byStar: true });
export const isOnlyStar = (card) => !!card.byStar && card.reason === 'chua-chac' && !card.note && !card.noteImages?.length && !card.history?.length;

// The questions of the book in lots: what came in on one day, in one subject, from one exam or file. Newest first, so a whole lot can be deleted at once.
// titles: Map of exam id to its title.
const FROM_FILE = new RegExp(`^(?:${Object.values(PARTS).join('|')}) câu \\d+, (.+)$`);
export function lotsOf(cards, titles = new Map()) {
  const lots = new Map();
  for (const c of cards) {
    const from = c.packId ? titles.get(c.packId) || 'Đề đã xóa' : FROM_FILE.exec(c.text || '')?.[1] || 'Tự thêm từng câu';
    const key = [c.createdOn, c.subject, c.packId || '', from].join('|');
    const lot = lots.get(key) || { on: c.createdOn, subject: c.subject, from, ids: [], last: 0 };
    lot.ids.push(c.id);
    lot.last = Math.max(lot.last, c.packId ? 0 : parseInt(c.id, 36) || 0, c.updatedAt || 0);
    lots.set(key, lot);
  }
  return [...lots.values()].sort((a, b) => (b.on || '').localeCompare(a.on || '') || b.last - a.last);
}

// Added by the user and still without an answer.
export const isWaiting = (card) => !card.question && !card.answer && !card.answerImage;
export const hasNote = (card) => !!(card.note || card.noteImages?.length);
export const hasReason = (card) => !!card.reason || hasNote(card);
// Older notes were saved as they were pasted, so the text is repaired when shown too.
const text = (value) => rich(cleanText(value));

// Map of card id to the last wrong answer in the saved results, for cards made before they kept it themselves.
export function wrongAnswers(attempts) {
  const found = new Map();
  [...attempts].sort((a, b) => a.finishedAt - b.finishedAt).forEach((a) => a.answers.forEach((x) => { if (x.points < x.max) found.set(x.cardId || `${x.packId}/${x.questionId}`, x.answer); }));
  return found;
}
// undefined when it is not known, or when it belongs to another kind of question: the exam was corrected after the user had worked on it.
export function wrongOf(card, found) {
  const answer = card.wrong ? card.wrong.answer : found?.get(card.id);
  const fits = !card.question || answer === null || Array.isArray(answer) === (card.question.part === 'truefalse');
  return fits ? answer : undefined;
}
export const saidLine = (card, answer) => {
  const said = card.question ? (answer === undefined ? '' : saidText(card.question, answer)) : cleanText(card.mine);
  return said ? `<p class="said">Bạn đã trả lời: <strong>${rich(said)}</strong></p>` : '';
};

export const cardFront = (card) => (card.question ? questionBody(card.question, card.packId && card.id)
  : `${card.text ? `<div class="stem">${text(card.text)}</div>` : ''}${card.image ? `${figure(card.image, 'Ảnh câu hỏi')}` : ''}`);

export const cardBack = (card, answer) => (card.question ? answerReview(card.question, answer)
  : `<div class="explain"><h3>Đáp án</h3>${isWaiting(card) ? '<p>Câu này chưa có đáp án. Vào Lỗi sai, bấm Sửa để điền.</p>' : ''}${card.answer ? `<p>${text(card.answer)}</p>` : ''}${card.answerImage ? figure(card.answerImage, 'Ảnh đáp án') : ''}</div>`);
// What the user wrote down about it: the reason, the words and the pictures.
export const noteText = (card) => `${REASONS[card.reason] ? `<p class="why">${REASONS[card.reason]}</p>` : ''}${card.note ? `<p>${text(card.note)}</p>` : ''}${(card.noteImages || []).map((src) => figure(src, 'Ảnh kèm ghi chú')).join('')}`;

// "short-3" is how the exams of the store count, "25" the ones the user imported.
const placeOf = ({ id }) => { const [, part, n] = /^(choice|truefalse|short)-(\d+)$/.exec(id) || []; return part ? `${PARTS[part]} câu ${n}` : `Câu ${id}`; };

// HTML of a text for a list: one line that is cut short, but never inside a formula.
const IN_A_LIST = 90;
function inShort(value) {
  const line = cleanText(value).replace(/\$\$/g, '$').replace(/\s+/g, ' ').trim();
  const end = line.slice(0, IN_A_LIST).split('$').length % 2 === 0 ? line.indexOf('$', IN_A_LIST) + 1 || IN_A_LIST : IN_A_LIST;
  return rich(line.length > end ? `${line.slice(0, end)}…` : line);
}
export const cardTitle = (card) => inShort(card.question?.stem || card.text) || (card.question?.inImage ? esc(placeOf(card.question)) : 'Câu hỏi bằng ảnh');
// The reason and the beginning of the note. Empty when nothing is written down.
export const noteLine = (card) => [REASONS[card.reason] || '', card.note ? inShort(card.note) : hasNote(card) ? 'có ảnh ghi chú' : ''].filter(Boolean).join(': ');
