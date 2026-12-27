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

// Asks for the time of an exam. Gives the minutes, or null when the user backs out.
export async function askExamTime(pack, run) {
  const standard = minutesFor(pack.subject, pack.questions);
  const school = isSchool(pack.subject);
  const counts = isFullExam(pack.subject, pack.questions) && !pack.sample && !school;
  const answer = askForm(`<p><b>${esc(pack.title)}</b></p>${run ? `<p>Bài "${esc(run.title)}" đang làm dở sẽ bị bỏ.</p>` : ''}
    <label class="field">Thời gian làm bài (phút)<input name="minutes" inputmode="numeric" maxlength="3" autocomplete="off" value="${standard}"></label>
    <p class="hint" id="time-note" aria-live="polite"></p>`, 'Vào thi', !!run);
  const form = document.querySelector('#ask form');
  const button = form.querySelector('[value=yes]');
  const check = () => {
    const minutes = readMinutes(form.minutes.value);
    button.disabled = !minutes;
    form.querySelector('#time-note').textContent = !minutes ? TIME_ERROR
      : school ? 'App ước tính theo số câu. Bạn sửa theo giờ thi của trường nhé.' : `Giờ chuẩn của đề này là ${standard} phút.${minutes > standard && counts ? ' Đặt nhiều hơn thì bài vẫn được chấm, nhưng không tính vào tổng điểm.' : ''}`;
  };
  form.minutes.addEventListener('input', check);
  check();
  button.focus();     // so a phone does not open its keyboard straight away
  const data = await answer;
  return data && readMinutes(data.get('minutes'));
}
