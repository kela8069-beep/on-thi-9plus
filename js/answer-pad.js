// The answer sheet of an exam: big buttons to tap, one row per question, always in view.
import { esc } from './html.js';

const LETTERS = ['A', 'B', 'C', 'D'];
const button = (name, value, checked, label, spoken) => `<label class="tap"><input class="sr" type="radio" name="${name}" value="${value}"${checked ? ' checked' : ''} aria-label="${spoken}"><span>${label}</span></label>`;

// slot: { part, answer }, i: place of the question in the exam.
export function answerPad(slot, i) {
  if (slot.part === 'choice') return `<div class="pad" role="radiogroup" aria-label="Đáp án câu ${i + 1}">${LETTERS.map((l) => button(`q${i}-choice`, l, slot.answer === l, l, l)).join('')}</div>`;
  if (slot.part === 'truefalse') {
    return `<div class="pad four">${[0, 1, 2, 3].map((k) => `<div role="radiogroup" aria-label="Câu ${i + 1}, ý ${'abcd'[k]}"><b>${'abcd'[k]})</b>${button(`q${i}-s${k}`, 'true', slot.answer?.[k] === true, 'Đ', 'Đúng')}${button(`q${i}-s${k}`, 'false', slot.answer?.[k] === false, 'S', 'Sai')}</div>`).join('')}</div>`;
  }
  // A plain keyboard: the number pad of the iPhone has no minus sign.
  return `<div class="pad"><input data-short="${i}" type="text" inputmode="text" autocomplete="off" maxlength="12" aria-label="Đáp án câu ${i + 1}" placeholder="Ví dụ: -2,5" value="${esc(slot.answer ?? '')}"></div>`;
}
