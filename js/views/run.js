import { PARTS, SUBJECTS, topicName } from '../exam-format.js';
import { ask, esc, typeset } from '../html.js';
import { answerInputs, answerReview, pointsText, questionBody, readAnswer } from '../question.js';
import { LEVELS, levelOf, showTime } from '../level.js';
import { dropRun, finishRun, getRun, saveRun } from '../runs.js';
import { isBlank, isComplete, scoreQuestion } from '../scoring.js';

const clock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export async function runView(root) {
  const run = await getRun();
  if (!run) { location.replace('#/luyen'); return undefined; }
  const isExam = run.kind === 'exam';
  let done = false;

  // Time counts for the question on screen, while the page is visible and the answer is still open.
  let since = document.hidden ? null : Date.now();
  function countTime() {
    if (since === null) return;
    const now = isExam ? Math.min(Date.now(), run.endsAt) : Date.now();
    const item = run.items[run.pos];
    if (!item.checked) item.ms = (item.ms || 0) + Math.max(0, now - since);
    since = Date.now();
  }
  function onVisibility() {
    if (document.hidden) { countTime(); since = null; if (!done) saveRun(run); } else since = Date.now();
  }

  async function finish() {
    if (done) return;
    countTime();
    done = true;
    const attempt = await finishRun(run);
    location.replace(attempt ? `#/ket-qua?id=${attempt.id}` : '#/luyen');
  }

  function draw() {
    const item = run.items[run.pos];
    const q = item.question;
    const last = run.pos === run.items.length - 1;
    const result = item.checked ? scoreQuestion(run.subject, q, item.answer) : null;
    root.innerHTML = `<main class="run">
      <div class="runbar"><div><strong>${SUBJECTS[run.subject].name}</strong> <span>${esc(run.title)}</span></div>
        ${isExam ? `<time id="clock" role="timer">${clock(run.endsAt - Date.now())}</time>` : ''}
        <button class="btn" id="submit">${isExam ? 'Nộp bài' : 'Kết thúc'}</button></div>
      <div class="desk">
        <article class="paper">
          <div class="qhead"><h1>Câu ${run.pos + 1}</h1><p>${PARTS[q.part]}${isExam ? '' : `, ${esc(topicName(run.subject, q.topic))}${levelOf(q) ? `, ${LEVELS[levelOf(q)].toLowerCase()}` : ''}`}</p></div>
          ${questionBody(q)}
          <form id="answer">${item.checked
            ? `<p class="verdict ${result.correct ? 'right' : 'wrong'}">${result.correct ? 'Đúng' : 'Chưa đúng'}, ${pointsText(result.points, result.max)}, làm trong ${showTime(item.ms || 0)}</p>${answerReview(q, item.answer)}`
            : answerInputs(q, item.answer)}
            <label class="check"><input type="checkbox" id="unsure"${item.unsure ? ' checked' : ''}><span>Chưa chắc chắn, đưa vào sổ lỗi sai</span></label>
          </form>
          <div class="row between"><button class="btn quiet" id="prev"${run.pos ? '' : ' disabled'}>Câu trước</button>
            <div class="row">${isExam || item.checked ? '' : '<button class="btn" id="check">Kiểm tra</button>'}
            ${last ? '' : '<button class="btn quiet" id="next">Câu sau</button>'}</div></div>
        </article>
        <nav class="sheet" aria-label="Phiếu trả lời">${run.items.map((it, i) => {
          const state = it.unsure ? 'unsure' : isComplete(it.question, it.answer) ? 'done' : '';
          const label = { unsure: 'chưa chắc', done: 'đã làm', '': 'chưa xong' }[state];
          return `<button class="${state}" data-go="${i}"${i === run.pos ? ' aria-current="true"' : ''} aria-label="Câu ${i + 1}, ${label}">${i + 1}</button>`;
        }).join('')}</nav>
      </div></main>`;
    typeset(root);

    const form = root.querySelector('#answer');
    const store = () => {
      countTime();
      if (!item.checked) item.answer = readAnswer(form, q);
      item.unsure = form.querySelector('#unsure').checked;
      const button = root.querySelector(`[data-go="${run.pos}"]`);
      button.className = item.unsure ? 'unsure' : isComplete(q, item.answer) ? 'done' : '';
      return saveRun(run);
    };
    const go = async (pos) => { await store(); run.pos = pos; await saveRun(run); draw(); window.scrollTo(0, 0); };
    form.addEventListener('input', store);
    form.addEventListener('submit', (e) => e.preventDefault());
    root.querySelector('#prev').addEventListener('click', () => go(run.pos - 1));
    root.querySelector('#next')?.addEventListener('click', () => go(run.pos + 1));
    root.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => go(Number(b.dataset.go))));
    root.querySelector('#check')?.addEventListener('click', async () => { await store(); item.checked = true; await saveRun(run); draw(); });
    root.querySelector('#submit').addEventListener('click', async () => {
      await store();
      const blank = run.items.filter((i) => isBlank(i.question, i.answer)).length;
      if (!isExam && blank === run.items.length && !run.items.some((i) => i.checked)) {
        if (await ask('Bạn chưa làm câu nào. Bỏ bài luyện này?', 'Bỏ bài', true)) { done = true; await dropRun(); location.replace('#/luyen'); }
        return;
      }
      const open = run.items.filter((i) => !isComplete(i.question, i.answer)).length;
      const message = isExam ? (open ? `Còn ${open} câu chưa làm xong. Nộp bài?` : 'Nộp bài và xem điểm?') : 'Kết thúc và xem kết quả?';
      if (await ask(message, isExam ? 'Nộp bài' : 'Kết thúc')) await finish();
    });
  }

  if (isExam && Date.now() >= run.endsAt) { await finish(); return undefined; }
  draw();
  document.addEventListener('visibilitychange', onVisibility);
  const stop = () => {
    document.removeEventListener('visibilitychange', onVisibility);
    if (!done) { countTime(); saveRun(run); }
  };
  if (!isExam) return stop;

  const timer = setInterval(() => {
    const left = run.endsAt - Date.now();
    const el = root.querySelector('#clock');
    if (el) { el.textContent = clock(left); el.classList.toggle('low', left < 5 * 60000); }
    if (left <= 0) {
      clearInterval(timer);
      document.getElementById('ask').close('no');
      finish();
    }
  }, 500);
  return () => { clearInterval(timer); stop(); };
}
