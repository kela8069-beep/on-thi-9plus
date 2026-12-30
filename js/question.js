// How one question looks: while answering, and afterwards with the right answer shown.
import { esc, figure, num, rich } from './html.js';
import { icon } from './icons.js';
import { LEVELS, isByPlace } from './level.js';
import { isBlank, normalizeShort } from './scoring.js';

const LETTERS = ['A', 'B', 'C', 'D'];

// For a question with a mistake in it: see fix-question.js. key: see keyOf in level.js.
const reportButton = (key) => `<button type="button" class="fix" data-fix="${esc(key)}">${icon('flag')}Báo lỗi câu này</button>`;
export const askedPicture = (src, alt, key) => `<div class="asked">${figure(src, alt)}<div class="under"><span>Bấm vào ảnh để phóng to</span>${reportButton(key)}</div></div>`;

// key: only for a question of an exam in the app.
export function questionBody(q, key = null) {
  const table = q.table ? `<div class="scroll"><table class="data">${q.table.map((row, i) => `<tr>${row.map((c) => (i ? `<td>${rich(c)}</td>` : `<th>${rich(c)}</th>`)).join('')}</tr>`).join('')}</table></div>` : '';
  const isAsked = !!q.image && q.inImage;
  const picture = !q.image ? '' : !isAsked ? figure(q.image, 'Hình của câu hỏi') : key ? askedPicture(q.image, `Nội dung câu ${q.id}`, key) : figure(q.image, `Nội dung câu ${q.id}`);
  return `<div class="stem">${rich(q.stem)}</div>${table}${picture}${key && !isAsked ? `<div class="under">${reportButton(key)}</div>` : ''}`;
}

const radio = (name, value, checked, label) => `<label class="pick"><input type="radio" name="${name}" value="${value}"${checked ? ' checked' : ''}><span>${label}</span></label>`;

export function answerInputs(q, answer) {
  if (q.part === 'choice') {
    return `<fieldset class="choices${q.inImage ? ' letters' : ''}"><legend class="sr">Chọn một phương án</legend>${q.options.map((o, i) => radio('choice', LETTERS[i], answer === LETTERS[i], `<b>${LETTERS[i]}</b><span>${rich(o)}</span>`)).join('')}</fieldset>`;
  }
  if (q.part === 'truefalse') {
    return `<div class="statements${q.inImage ? ' letters' : ''}">${q.statements.map((s, i) => `<fieldset><legend><b>${'abcd'[i]})</b> <span>${rich(s.text)}</span></legend>
      ${radio(`s${i}`, 'true', answer?.[i] === true, 'Đúng')}${radio(`s${i}`, 'false', answer?.[i] === false, 'Sai')}</fieldset>`).join('')}</div>`;
  }
  return `<label class="field short">Đáp án<input id="short" type="text" inputmode="text" autocomplete="off" maxlength="12" value="${esc(answer ?? '')}" placeholder="Ví dụ: -2,5"></label>`;
}

export function readAnswer(root, q) {
  if (q.part === 'choice') return root.querySelector('[name=choice]:checked')?.value ?? null;
  if (q.part === 'truefalse') {
    return q.statements.map((_, i) => {
      const v = root.querySelector(`[name=s${i}]:checked`)?.value;
      return v === undefined ? null : v === 'true';
    });
  }
  return root.querySelector('#short').value.trim();
}

const word = (v) => (v ? 'Đúng' : 'Sai');

// Without an answer (undefined) only the right one is shown.
export function answerReview(q, answer) {
  const known = answer !== undefined;
  let body;
  if (q.part === 'choice' && q.inImage) {
    const ok = answer === q.answer;
    body = `<ul class="review"><li class="${ok || !known ? 'right' : 'wrong'}"><span>Đáp án: <strong>${q.answer}</strong></span><em>${!known ? '' : isBlank(q, answer) ? 'bạn bỏ trống' : ok ? 'bạn chọn đúng' : `bạn chọn ${esc(answer)}`}</em></li></ul>`;
  } else if (q.part === 'choice') {
    body = `<ul class="review">${q.options.map((o, i) => {
      const letter = LETTERS[i];
      const right = letter === q.answer;
      const mine = letter === answer;
      const tag = right ? `<em>${mine ? 'Bạn chọn đúng' : 'Đáp án'}</em>` : mine ? '<em>Bạn chọn</em>' : '';
      return `<li class="${right ? 'right' : mine ? 'wrong' : ''}"><b>${letter}</b><span>${rich(o)}</span>${tag}</li>`;
    }).join('')}</ul>`;
  } else if (q.part === 'truefalse') {
    body = `<ul class="review">${q.statements.map((s, i) => {
      const ok = !known || answer?.[i] === s.answer;
      return `<li class="${ok ? 'right' : 'wrong'}"><b>${'abcd'[i]})</b><span>${rich(s.text)}${s.level && !isByPlace(q) ? `<small>${LEVELS[s.level]}</small>` : ''}</span><em>${word(s.answer)}${ok ? '' : typeof answer?.[i] === 'boolean' ? `, bạn chọn ${word(answer[i]).toLowerCase()}` : ', bạn bỏ trống'}</em></li>`;
    }).join('')}</ul>`;
  } else {
    const ok = !isBlank(q, answer) && normalizeShort(answer) === normalizeShort(q.answer);
    body = `<ul class="review"><li class="${ok || !known ? 'right' : 'wrong'}"><span>Đáp án: <strong>${esc(q.answer)}</strong></span><em>${!known ? '' : isBlank(q, answer) ? 'bạn bỏ trống' : `bạn điền ${esc(answer)}`}</em></li></ul>`;
  }
  const ai = q.origin === 'ai' ? '<p class="hint">Câu này do AI soạn, hãy đối chiếu nếu thấy đáp án lạ.</p>' : '';
  const hard = q.hard ? `<div class="explain"><h3>Khó ở đâu</h3><p>${rich(q.hard)}</p></div>` : '';
  return `${body}${hard}${q.explain ? `<div class="explain"><h3>Lời giải</h3><p>${rich(q.explain)}</p></div>` : ''}${q.explainImage ? `<div class="explain"><h3>Lời giải trong file đáp án</h3>${figure(q.explainImage, `Lời giải câu ${q.id}`)}</div>` : ''}${ai}`;
}

// The question in the answer file, for one whose answer the app could not read.
export const keyPicture = (q) => (q.unsolved && q.explainImage ? `<details class="answer"><summary>Xem ảnh đáp án</summary>${figure(q.explainImage, `Câu ${q.id} trong file đáp án`)}</details>` : '');

// What the user answered, in a few words.
export function saidText(q, answer) {
  if (isBlank(q, answer)) return 'bỏ trống';
  return q.part === 'truefalse' ? q.statements.map((_, i) => `${'abcd'[i]}) ${typeof answer[i] === 'boolean' ? word(answer[i]) : 'bỏ trống'}`).join(', ') : String(answer);
}

// The user's own answer to a question that has no right answer yet.
export function answerKept(q, answer) {
  if (q.part === 'choice' && !q.inImage) {
    return `<ul class="review">${q.options.map((o, i) => `<li><b>${LETTERS[i]}</b><span>${rich(o)}</span>${LETTERS[i] === answer ? '<em>Bạn chọn</em>' : ''}</li>`).join('')}</ul>`;
  }
  if (q.part === 'truefalse') {
    return `<ul class="review">${q.statements.map((s, i) => `<li><b>${'abcd'[i]})</b><span>${rich(s.text)}</span><em>${typeof answer?.[i] === 'boolean' ? `Bạn chọn ${word(answer[i]).toLowerCase()}` : 'Bạn bỏ trống'}</em></li>`).join('')}</ul>`;
  }
  return `<ul class="review"><li><span>${q.part === 'choice' ? 'Bạn chọn' : 'Bạn điền'}: <strong>${esc(answer)}</strong></span></li></ul>`;
}

export const pointsText = (points, max) => `${num(points)}/${num(max)} điểm`;
