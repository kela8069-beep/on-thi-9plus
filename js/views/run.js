import * as db from '../db.js';
import { localDate } from '../dates.js';
import { effortOf, pointsIn, sumPoints } from '../effort.js';
import { coin, gainLine, win } from '../effort-view.js';
import { PARTS, SUBJECTS, topicName } from '../exam-format.js';
import { getGone } from '../gone.js';
import { ask, esc, toast, typeset } from '../html.js';
import { hasNote } from '../card.js';
import { noteAbove } from '../note-field.js';
import { answerInputs, answerReview, keyPicture, pointsText, questionBody, readAnswer } from '../question.js';
import { LEVELS, expectedMs, getLevels, keyOf, levelOf, ownLevel, showTime } from '../level.js';
import { cross, tick } from '../effects.js';
import { fixQuestion } from '../fix-question.js';
import { countedWork, followOff, getOff, offNote } from '../off.js';
import { withPicture } from '../pictures.js';
import { catchUp, dropRun, followOpenRuns, openRun, saveRun, savedRun, whereDone } from '../open-runs.js';
import { countOn, openClock, stopwatch } from '../run-clock.js';
import { finishRun } from '../runs.js';
import { isBlank, isComplete, scoreQuestion } from '../scoring.js';
import { bindStars, getStars, starButton, starIcon } from '../star.js';

const IDLE = 20000;       // ms without a touch or a key: the user is not working on this device

const clock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const isSameAnswer = (q, a, b) => (isBlank(q, a) ? isBlank(q, b) : JSON.stringify(a) === JSON.stringify(b));

export async function runView(root, params) {
  const { run, isAbsent } = await openRun(params.get('bai'));
  if (!run) {
    if (isAbsent) toast('Máy này chưa có đề của bài này. Chờ đồng bộ xong rồi mở lại nhé.', true);
    location.replace('#/luyen');
    return undefined;
  }
  const [stars, off] = await Promise.all([getStars(), getOff()]);
  const isExam = run.kind === 'exam';
  // In practice the notes from the last time stand above the question. An exam is a test, so there they stay away.
  const cards = isExam ? [] : await db.all('cards');
  const noted = new Map(cards.filter(hasNote).map((c) => [c.id, c]));
  // In practice every checked question shows at once what it brings for the effort score. In an exam that would tell whether it was right.
  const levels = await getLevels();
  const effort = isExam || run.sample ? null : effortOf({ attempts: countedWork(await db.all('attempts'), off), cards: [...cards, ...await getGone(cards)], stars, levels });
  const timed = !!run.minutes;
  openClock(run);
  const low = Math.min(5, (run.minutes || 90) / 5) * 60000;     // when the clock turns red
  let done = false;
  let isFixing = false;      // the user looks after a wrong picture, the clock waits
  let isAway = false;        // the user goes on with this set on another device, the clock waits too
  let touchedAt = 0;

  // Time counts while the page is in front. The question on screen gets it as long as its answer is open.
  const watch = stopwatch((ms) => { if (!done) countOn(run, ms); });
  const countTime = watch.tick;
  function showClock() {
    const el = root.querySelector('#clock');
    if (!el) return;
    el.textContent = clock(run.left);
    el.classList.toggle('low', run.left < low);
    el.classList.toggle('paused', !watch.isOn);
  }
  function pause() {
    if (!watch.isOn) return;
    watch.stop();
    if (!done) saveRun(run);
    showClock();
  }
  function resume() {
    if (document.hidden || done || isFixing) return;
    isAway = false;
    watch.start();
    showClock();
  }
  const onVisibility = () => (document.hidden ? pause() : resume());
  const onTouch = () => { touchedAt = Date.now(); resume(); };

  async function finish(timeUp = false) {
    if (done) return;
    countTime();
    done = true;
    if (timeUp) await saveRun(run);      // brings in what was answered on another device, see open-runs.js
    const attempt = await finishRun(run);
    if (!attempt) toast(`Bài "${run.title}" chưa làm câu nào nên không tính điểm.`);
    else if (timeUp) toast('Hết giờ, app đã nộp bài.');
    location.replace(attempt ? `#/ket-qua?id=${attempt.id}` : '#/luyen');
  }

  const keyIn = (item) => keyOf(item.packId, item.question.id);
  const isOff = (item) => off.has(keyIn(item));
  const stateOf = (item) => (item.unsure ? 'unsure' : isComplete(item.question, item.answer) ? 'done' : '');
  const classOf = (item) => `${stateOf(item)}${isOff(item) ? ' off' : ''}${stars.has(keyIn(item)) ? ' starred' : ''}`;
  function paintSheet() {
    run.items.forEach((item, i) => { const button = root.querySelector(`[data-go="${i}"]`); if (button) button.className = classOf(item); });
    root.querySelector('.runbar')?.style.setProperty('--done', finished());
  }

  // Questions left out of the score need no answer.
  const unfinished = () => run.items.filter((i) => !isOff(i) && !isComplete(i.question, i.answer)).length;
  const finished = () => 1 - unfinished() / run.items.length;
  // The points of every checked question, counted in the order of the set as on the page with the result.
  function gains() {
    const done = effort ? run.items.filter((i) => i.checked && !isOff(i)) : [];
    const points = done.length ? effort.preview(done.map(({ question: q, packId, answer, ms, subject = run.subject }) => {
      const key = keyOf(packId, q.id);
      const { points: got, max } = scoreQuestion(subject, q, answer);
      return { key, subject, topic: subject === run.subject ? q.topic : null, part: q.part, level: ownLevel(q), on: localDate(), share: got / max, ms, expectedMs: expectedMs(subject, q, levels[key]), isSkipped: isBlank(q, answer) };
    })) : [];
    return new Map(done.map((item, i) => [item, points[i]]));
  }
  const isRight = (i) => i.checked && scoreQuestion(i.subject || run.subject, i.question, i.answer).correct;
  // Right answers in a row, ending at the question on screen.
  function inARow() {
    let n = 0;
    while (run.pos - n >= 0 && isRight(run.items[run.pos - n])) n += 1;
    return n;
  }

  // how: "next" or "back" slides the question in, "checked" draws the mark
  const SLIDE = { next: ' slide-next', back: ' slide-back' };
  function draw(how = '') {
    const item = run.items[run.pos];
    const q = item.question;
    const last = run.pos === run.items.length - 1;
    const result = item.checked ? scoreQuestion(item.subject || run.subject, q, item.answer) : null;
    const row = result?.correct ? inARow() : 0;
    const won = gains();
    const total = pointsIn(sumPoints([...won.values()]));
    root.innerHTML = `<main class="run">
      <div class="runbar" style="--done:${finished()}"><div><strong>${SUBJECTS[run.subject].name}</strong> <span>${esc(run.title)}</span></div>${total ? coin(total) : ''}
        ${timed ? `<time id="clock" role="timer">${clock(run.left)}</time>` : ''}
        <button class="btn" id="submit">${isExam ? 'Nộp bài' : 'Kết thúc'}</button></div>
      <div class="desk">
        <article class="panel paper${SLIDE[how] || ''}">
          <div class="qhead"><h1>Câu ${run.pos + 1}</h1><p>${PARTS[q.part]}${isExam ? '' : `, ${esc(topicName(item.subject || run.subject, q.topic))}${levelOf(q) ? `, ${LEVELS[levelOf(q)].toLowerCase()}` : ''}`}</p></div>
          ${isOff(item) ? offNote(keyIn(item)) : q.unsolved ? '<p class="note">Câu này chưa có đáp án. App lưu bài làm và chưa tính điểm, khi bạn điền đáp án cho đề thì app chấm.</p>' : ''}
          ${noteAbove(noted.get(keyIn(item)))}${questionBody(q, keyIn(item))}
          <form id="answer">${item.checked
            ? `<p class="verdict ${result.correct ? 'right' : 'wrong'}">${result.correct ? tick(how === 'checked') : cross(how === 'checked')}<span>${result.correct ? 'Đúng' : 'Chưa đúng'}, ${pointsText(result.points, result.max)}, làm trong ${showTime(item.ms || 0)}${row >= 3 ? `<small>${row} câu đúng liên tiếp</small>` : ''}</span></p>${gainLine(won.get(item))}${answerReview(q, item.answer)}`
            : answerInputs(q, item.answer)}
            <div class="marks"><label class="check"><input type="checkbox" id="unsure"${item.unsure ? ' checked' : ''}><span>${q.unsolved ? 'Chưa chắc, có đáp án thì đưa vào sổ lỗi sai' : 'Chưa chắc, đưa vào sổ lỗi sai'}</span></label>${starButton(keyIn(item), stars.has(keyIn(item)), 'Câu khó')}</div>
          </form>
          ${isExam ? '' : keyPicture(q)}
          <div class="row between steer"><button class="btn quiet" id="prev"${run.pos ? '' : ' disabled'}>Câu trước</button>
            <div class="row">${isExam || item.checked || q.unsolved ? '' : '<button class="btn" id="check">Kiểm tra</button>'}
            ${last ? '' : '<button class="btn quiet" id="next">Câu sau</button>'}</div></div>
        </article>
        <nav class="panel sheet" aria-label="Phiếu trả lời">${run.items.map((it, i) => {
          const label = isOff(it) ? 'không tính điểm' : { unsure: 'chưa chắc', done: 'đã làm', '': 'chưa xong' }[stateOf(it)];
          return `<button class="${classOf(it)}" data-go="${i}"${i === run.pos ? ' aria-current="true"' : ''} aria-label="Câu ${i + 1}, ${label}${stars.has(keyIn(it)) ? ', câu khó' : ''}">${i + 1}${starIcon}</button>`;
        }).join('')}</nav>
      </div></main>`;
    typeset(root);
    if (how === 'checked') win(root.querySelector('.gain'));

    const form = root.querySelector('#answer');
    const change = (values) => Object.assign(item, values, { at: Math.max(Date.now(), (item.at || 0) + 1) });
    const store = () => {
      countTime();
      const answer = item.checked ? item.answer : readAnswer(form, q);
      const unsure = form.querySelector('#unsure').checked;
      if (unsure !== !!item.unsure || !isSameAnswer(q, answer, item.answer)) change({ answer, unsure });
      paintSheet();
      return saveRun(run);
    };
    const go = async (pos) => { await store(); const how = pos > run.pos ? 'next' : pos < run.pos ? 'back' : ''; run.pos = pos; await saveRun(run); draw(how); window.scrollTo(0, 0); };
    form.addEventListener('input', store);
    form.addEventListener('submit', (e) => e.preventDefault());
    root.querySelector('#prev').addEventListener('click', () => go(run.pos - 1));
    root.querySelector('#next')?.addEventListener('click', () => go(run.pos + 1));
    root.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => go(Number(b.dataset.go))));
    root.querySelector('#check')?.addEventListener('click', async () => { await store(); change({ checked: true }); await saveRun(run); draw('checked'); });
    root.querySelector('#submit').addEventListener('click', async () => {
      await store();
      const blank = run.items.filter((i) => isBlank(i.question, i.answer)).length;
      if (blank === run.items.length && !run.items.some((i) => i.checked)) {
        if (await ask('Bạn chưa làm câu nào. Bỏ bài này?', 'Bỏ bài', true)) { done = true; await dropRun(run.id); location.replace('#/luyen'); }
        return;
      }
      const open = unfinished();
      const message = isExam ? (open ? `Còn ${open} câu chưa làm xong. Nộp bài?` : 'Nộp bài và xem điểm?') : 'Kết thúc và xem kết quả?';
      if (await ask(message, isExam ? 'Nộp bài' : 'Kết thúc')) await finish();
    });
  }

  if (timed && run.left <= 0) { await finish(true); return undefined; }
  draw();
  bindStars(root, stars, paintSheet);
  root.addEventListener('click', async (e) => {
    const button = e.target.closest('[data-fix]');
    if (!button) return;
    e.stopPropagation();
    if (isFixing) return;
    isFixing = true;
    pause();
    await fixQuestion(button.dataset.fix, { withAnswer: !isExam && run.items[run.pos].checked });
    isFixing = false;
    if (root.isConnected) resume();
  });
  const onPictures = ({ detail }) => run.items.forEach((i) => { if (i.packId === detail.packId) i.question = withPicture(i.question, detail); });

  // Something came in from the user's other device.
  async function onOtherDevice(ids) {
    if (done || !ids.includes(run.id)) return;
    const saved = await savedRun(run.id);
    if (done) return;
    if (!saved) {
      done = true;
      document.getElementById('ask').close('no');
      const isHandedIn = !!(await db.get('attempts', run.id));
      toast(isHandedIn ? 'Bài này đã nộp ở máy kia.' : 'Bài này đã bỏ ở máy kia.');
      location.replace(isHandedIn ? `#/ket-qua?id=${run.id}` : '#/luyen');
      return;
    }
    let isOther = catchUp(run, saved);
    const where = whereDone(saved);
    if (where && Date.now() - touchedAt > IDLE && !isFixing && !document.getElementById('ask').open) {
      // Nobody works here, so this page follows the other one until it is touched.
      watch.stop();
      if (!isAway) toast(`Đã lấy phần vừa làm trên ${where}. Chạm vào bài để làm tiếp ở đây.`);
      isAway = true;
      isOther ||= run.pos !== saved.pos;
      run.pos = Math.min(saved.pos, run.items.length - 1);
    }
    if (isOther) draw(); else paintSheet();
    showClock();
  }
  const endOff = followOff(off, () => { if (!done) draw(); });
  const endOther = followOpenRuns(onOtherDevice);
  // Another window in front also counts as leaving. A tap brings the clock back should the browser not report the return.
  const listen = (how) => {
    document[how]('visibilitychange', onVisibility);
    ['blur', 'pagehide'].forEach((name) => window[how](name, pause));
    ['focus', 'pageshow'].forEach((name) => window[how](name, resume));
    ['pointerdown', 'keydown'].forEach((name) => window[how](name, onTouch));
    window[how]('pictures', onPictures);
  };
  listen('addEventListener');
  resume();

  const timer = setInterval(() => {
    countTime();
    if (!timed) return;
    showClock();
    if (run.left <= 0 && !isAway) {
      clearInterval(timer);
      document.getElementById('ask').close('no');
      finish(true);
    }
  }, 500);
  return () => { clearInterval(timer); listen('removeEventListener'); endOff(); endOther(); pause(); };
}
