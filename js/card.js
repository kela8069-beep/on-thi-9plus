// A mistake card is either a question from a pack (card.question) or one the user added by photo or text.
import { esc, figure, rich } from './html.js';
import { answerReview, questionBody } from './question.js';

// Added by the user and still without an answer.
export const isWaiting = (card) => !card.question && !card.answer;

export const cardFront = (card) => (card.question ? questionBody(card.question)
  : `${card.text ? `<div class="stem">${rich(card.text)}</div>` : ''}${card.image ? `${figure(card.image, 'Ảnh câu hỏi')}` : ''}`);

export const cardBack = (card, answer = null) => `${card.question ? answerReview(card.question, answer)
  : `<div class="explain"><h3>Đáp án</h3><p>${card.answer ? rich(card.answer) : 'Câu này chưa có đáp án. Vào Lỗi sai, bấm Sửa để điền hoặc Nhờ Claude giải.'}</p>${card.answerBy === 'claude' ? '<p class="hint">Claude giải câu này, không phải đáp án chính thức. Thấy sai thì vào Lỗi sai, bấm Sửa.</p>' : ''}</div>`}
  ${card.note ? `<div class="explain"><h3>Ghi chú của bạn</h3><p>${rich(card.note)}</p></div>` : ''}`;

// HTML for a list. A long question is cut short, but never inside a formula.
export const cardTitle = (card) => {
  const text = (card.question?.stem || card.text || '').replace(/\$\$/g, '$').replace(/\s+/g, ' ').trim();
  let end = 90;
  if (text.slice(0, end).split('$').length % 2 === 0) end = text.indexOf('$', end) + 1 || end;
  return text ? rich(text.length > end ? `${text.slice(0, end)}…` : text) : card.question?.inImage ? `Câu ${esc(card.question.id)} trong đề đã nhập` : 'Câu hỏi bằng ảnh';
};
