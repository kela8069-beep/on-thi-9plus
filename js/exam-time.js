// Choosing how long a set of questions may take.
import { isFullExam, isSchool, minutesFor } from './exam-format.js';
import { askForm, esc } from './html.js';

const MAX_MINUTES = 300;
export const TIME_ERROR = `Thời gian phải là số phút từ 1 đến ${MAX_MINUTES}.`;

// A whole number of minutes, or NaN when the text is not one.
export function readMinutes(text) {
  const clean = String(text).trim();
  const n = /^\d{1,3}$/.test(clean) ? Number(clean) : NaN;
  return n >= 1 && n <= MAX_MINUTES ? n : NaN;
}

// Practice may run without a clock: an empty field gives null.
export const readLimit = (text) => (String(text).trim() ? readMinutes(text) : null);
export const limitField = '<label class="field">Thời gian (phút)<input name="minutes" inputmode="numeric" maxlength="3" autocomplete="off" placeholder="Không giới hạn"></label>';

// An exam taken with more than the official time says too little about the real score. School exams have no official time.
export const hasExtraTime = (attempt) => !isSchool(attempt.subject) && attempt.kind === 'exam' && attempt.minutes > attempt.standard;

const way = (value, name, about) => `<label class="pick"><input type="radio" name="clock" value="${value}"${value === 'on' ? ' checked' : ''}><span><span>${name}<small>${about}</small></span></span></label>`;

// Asks how to do an exam: against the clock or at leisure. Gives { minutes }, null without a clock, or null when the user backs out.
export async function askExamTime(pack) {
  const standard = minutesFor(pack.subject, pack.questions);
  const school = isSchool(pack.subject);
  const counts = isFullExam(pack.subject, pack.questions) && !pack.sample && !school;
  const answer = askForm(`<p><b>${esc(pack.title)}</b></p>
    <div class="ways">${way('on', 'Tính giờ', 'Như thi thật, hết giờ app tự nộp bài')}${way('off', 'Không tính giờ', 'Như đề ôn bình thường, làm xong câu nào xem đáp án câu đó')}</div>
    <label class="field">Thời gian làm bài (phút)<input name="minutes" inputmode="numeric" maxlength="3" autocomplete="off" value="${standard}"></label>
    <p class="hint" id="time-note" aria-live="polite"></p>`, 'Vào thi');
  const form = document.querySelector('#ask form');
  const button = form.querySelector('[value=yes]');
  const check = () => {
    const isTimed = form.clock.value === 'on';
    const minutes = readMinutes(form.minutes.value);
    form.querySelector('.field').hidden = !isTimed;
    button.textContent = isTimed ? 'Vào thi' : 'Bắt đầu làm';
    button.disabled = isTimed && !minutes;
    form.querySelector('#time-note').textContent = !isTimed ? 'Bài vẫn được chấm và lưu lại, câu sai vẫn vào sổ, nhưng không tính vào điểm trung bình.'
      : !minutes ? TIME_ERROR
      : school ? 'App ước tính theo số câu. Bạn sửa theo giờ thi của trường nhé.' : `Giờ chuẩn của đề này là ${standard} phút.${minutes > standard && counts ? ' Đặt nhiều hơn thì bài vẫn được chấm, nhưng không tính vào tổng điểm.' : ''}`;
  };
  form.addEventListener('input', check);
  check();
  button.focus();     // so a phone does not open its keyboard straight away
  const data = await answer;
  return data && { minutes: data.get('clock') === 'on' ? readMinutes(data.get('minutes')) : null };
}
