// A mistake card is either a question from a pack (card.question) or one the user added by photo or text.
// wrong: the last wrong answer to a question from a pack. mine: the same for one the user added, as text.
// reason, note, noteImages: why it went wrong.
import { cleanText } from './clean-text.js';
import { PARTS } from './exam-format.js';
import { esc, figure, rich } from './html.js';
import { answerReview, questionBody, saidText } from './question.js';

// Added by the user and still without an answer.
export const isWaiting = (card) => !card.question && !card.answer;
export const hasReason = (card) => !!(card.reason || card.note || card.noteImages?.length);
// Older notes were saved as they were pasted, so the text is repaired when shown too.
const text = (value) => rich(cleanText(value));

// Map of card id to the last wrong answer in the saved results, for cards made before they kept it themselves.
export function wrongAnswers(attempts) {
  const found = new Map();
  [...attempts].sort((a, b) => a.finishedAt - b.finishedAt).forEach((a) => a.answers.forEach((x) => { if (x.points < x.max) found.set(x.cardId || `${x.packId}/${x.questionId}`, x.answer); }));
  return found;
}
// undefined when it is not known
export const wrongOf = (card, found) => (card.wrong ? card.wrong.answer : found?.get(card.id));
export const saidLine = (card, answer) => {
  const said = card.question ? (answer === undefined ? '' : saidText(card.question, answer)) : cleanText(card.mine);
  return said ? `<p class="said">Bạn đã trả lời: <strong>${rich(said)}</strong></p>` : '';
};

export const cardFront = (card) => (card.question ? questionBody(card.question)
  : `${card.text ? `<div class="stem">${text(card.text)}</div>` : ''}${card.image ? `${figure(card.image, 'Ảnh câu hỏi')}` : ''}`);

export const cardBack = (card, answer) => `${card.question ? answerReview(card.question, answer)
  : `<div class="explain"><h3>Đáp án</h3><p>${card.answer ? text(card.answer) : 'Câu này chưa có đáp án. Vào Lỗi sai, bấm Sửa để điền.'}</p></div>`}
  ${card.note || card.noteImages?.length ? `<div class="explain"><h3>Lý do sai bạn đã ghi</h3>${card.note ? `<p>${text(card.note)}</p>` : ''}${(card.noteImages || []).map((src) => figure(src, 'Ảnh kèm lý do sai')).join('')}</div>` : ''}`;

// "short-3" is how the exams of the store count, "25" the ones the user imported.
const placeOf = ({ id }) => { const [, part, n] = /^(choice|truefalse|short)-(\d+)$/.exec(id) || []; return part ? `${PARTS[part]} câu ${n}` : `Câu ${id}`; };

// HTML for a list. A long question is cut short, but never inside a formula.
export const cardTitle = (card) => {
  const text = cleanText(card.question?.stem || card.text || '').replace(/\$\$/g, '$').replace(/\s+/g, ' ').trim();
  let end = 90;
  if (text.slice(0, end).split('$').length % 2 === 0) end = text.indexOf('$', end) + 1 || end;
  return text ? rich(text.length > end ? `${text.slice(0, end)}…` : text) : card.question?.inImage ? `${esc(placeOf(card.question))}` : 'Câu hỏi bằng ảnh';
};
