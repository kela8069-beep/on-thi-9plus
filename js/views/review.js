// Goes through the due cards one at a time.
import { isChosen } from '../chosen.js';
import * as db from '../db.js';
import { getLevels, ownLevel } from '../level.js';
import { SUBJECTS, topicName } from '../exam-format.js';
import { localDate, showDate } from '../dates.js';
import { effortOf, pointsIn, sumPoints } from '../effort.js';
import { coin, gainLine, win } from '../effort-view.js';
import { getGone, takeOut } from '../gone.js';
import { esc, toast, typeset } from '../html.js';
import { chip } from '../icons.js';
import { cardBack, cardFront, saidLine, wrongAnswers, wrongOf } from '../card.js';
import { bindNotes, noteAbove, noteField } from '../note-field.js';
import { countedCards, countedWork, followOff, getOff } from '../off.js';
import { answerInputs, readAnswer } from '../question.js';
import { celebrate, circled, cross, tick } from '../effects.js';
import { streakOf, studyDays } from '../progress.js';
import { reviewQueue } from '../review-queue.js';
import { afterReview } from '../schedule.js';
import { isComplete, scoreQuestion } from '../scoring.js';
import { bindStars, getStars, starButton } from '../star.js';

export async function review(root, params, refresh) {
  const day = localDate();
  const [cards, allAttempts, examDate, limit, stars, levels, off] = await Promise.all([db.all('cards'), db.all('attempts'), db.getSetting('examDate'), db.getSetting('dailyLimit'), getStars(), getLevels(), getOff()]);
  const attempts = countedWork(allAttempts, off);
  const gone = (await getGone(cards)).filter(isChosen);
  const { now, later } = reviewQueue({ cards: countedCards(cards.filter(isChosen), off), gone, attempts, today: day, examDate, limit, stars, levels });
  bindStars(root, stars);
  const noted = bindNotes(root);
  const extra = params.has('them');     // more than today's share, on request
  const queue = extra ? [...now, ...later].slice(0, limit) : now;
  const waiting = now.length + later.length - queue.length;
  let total = queue.length;
  const found = wrongAnswers(attempts);
  const before = (card) => saidLine(card, wrongOf(card, found)).replace('Bạn đã trả lời', 'Lần trước bạn trả lời sai');
  const effort = effortOf({ attempts, cards: [...cards, ...await getGone(cards)], stars, levels });
  const tries = [];     // of the cards done, see tryOf in effort.js
  const gains = () => effort.preview(tries);
  const marks = [];     // true or false for each card done
  const missed = new Set();      // ids of the ones that went wrong,
  const deleted = new Set();     // and of those taken out of the book on this page
  let asked = null;     // id of the card on screen while it waits for an answer
  const steps = () => `<ol class="steps" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<li class="${marks[i] === undefined ? (i === marks.length ? 'now' : '') : marks[i] ? 'right' : 'wrong'}"></li>`).join('')}</ol>`;

  async function finish() {
    root.dataset.done = '#/loi-sai';
    if (!total) {
      root.innerHTML = `<main class="inner narrow"><div class="blank">${chip('check')}<h1>${later.length ? 'Đủ phần hôm nay' : 'Chưa có câu nào đến hạn'}</h1><p>${later.length ? `Bạn đã ôn đủ phần hôm nay. Còn ${later.length} câu để các ngày sau.` : 'Câu sai sẽ quay lại sau 1, 3, 7 và 21 ngày.'}</p><div class="row"><a class="btn" href="#/">Về hôm nay</a></div></div></main>`;
      return;
    }
    const right = marks.filter(Boolean).length;
    const back = [...missed].filter((id) => !deleted.has(id)).length;
    const told = [right === total && 'Đúng hết.', back && `${back} câu sai sẽ quay lại vào ngày mai.`, deleted.size && `Đã xóa ${deleted.size} câu khỏi sổ.`, waiting && `Còn ${waiting} câu để các ngày sau.`];
    const book = await db.all('cards');
    const streak = streakOf(studyDays(attempts, [...book, ...await getGone(book)]), day);
    root.innerHTML = `<main class="inner narrow">${steps()}<div class="panel mark"><p class="big"><span>${right}/${total}</span>${circled(true)}</p><div><h1>Đã ôn xong</h1>
      <p>${told.filter(Boolean).join(' ')}</p>${tries.length ? `<p class="gain">${coin(pointsIn(sumPoints(gains())), true)}<span>Điểm hiệu quả của lượt ôn này</span></p>` : ''}${streak > 1 ? `<p class="praise">${streak} ngày học liên tiếp.</p>` : ''}</div></div>
      <div class="row"><a class="btn" href="#/">Về hôm nay</a>${waiting ? '<a class="btn quiet" href="#/on-lai?them=1" id="more">Ôn thêm</a>' : ''}</div></main>`;
    // From an extra round to the next one the address stays the same, so the link alone would do nothing.
    if (extra) root.querySelector('#more')?.addEventListener('click', (e) => { e.preventDefault(); refresh(); });
    window.scrollTo(0, 0);
    setTimeout(celebrate, 500);
  }

  async function next() {
    let card = queue.shift();
    // The card may have been changed, deleted or left out while this page waited in another tab.
    while (card && (!(card = await db.get('cards', card.id)) || off.has(card.id))) { total -= 1; card = queue.shift(); }
    asked = card?.id || null;
    if (!card) { finish(); return; }
    root.innerHTML = `<main class="inner narrow">${steps()}<div class="qhead"><p class="hint">Câu ${total - queue.length}/${total}. ${SUBJECTS[card.subject].name}, ${esc(topicName(card.subject, card.topic))}</p>${starButton(card.id, stars.has(card.id), 'Câu khó')}</div>
      <article class="panel paper${marks.length ? ' slide-next' : ''}">${noteAbove(card)}${cardFront(card)}<form id="answer">${card.question ? answerInputs(card.question, null) : '<p class="hint">Làm ra giấy trước, rồi mở đáp án.</p>'}</form>
      <div id="after"><button class="btn" id="show">${card.question ? 'Kiểm tra' : 'Xem đáp án'}</button></div></article></main>`;
    typeset(root);
    window.scrollTo(0, 0);
    const form = root.querySelector('#answer');
    form.addEventListener('submit', (e) => e.preventDefault());

    const record = async (correct) => {
      const updated = { ...afterReview((await db.get('cards', card.id)) || card, correct, day, examDate), ...(!correct && card.question ? { wrong: { answer: readAnswer(form, card.question), on: day } } : {}), updatedAt: Date.now() };
      Object.assign(updated.history.at(-1), { at: updated.updatedAt });
      await db.put('cards', updated);
      asked = null;
      marks.push(!!correct);
      if (!card.sample) tries.push({ key: card.id, subject: card.subject, topic: card.topic, part: (card.question || card).part, level: card.level || (card.question ? ownLevel(card.question) : null), on: day, share: correct ? 1 : 0 });
      if (!correct) missed.add(card.id);
      root.querySelector('.steps').outerHTML = steps();
      return updated;
    };

    const gained = () => (card.sample ? null : gains().at(-1));
    const verdict = (correct, text = '') => `<p class="verdict ${correct ? 'right' : 'wrong'}">${correct ? tick(true) : cross(true)}<span>${text}<span id="when"></span></span><b class="stamp" id="stamp">Đã thuộc</b></p>${gainLine(gained())}`;
    const ending = `<div id="note"></div><div class="row"><button class="btn" id="go">${queue.length ? 'Câu tiếp' : 'Xong'}</button><button class="btn quiet" id="book"></button></div>`;
    // For a question that is done: when it comes back, what to write down after a wrong answer, and the way out of the book. Pressed again, the button puts it back.
    function bindEnding(after, correct, saved) {
      const $ = (s) => after.querySelector(s);
      let [isIn, isBusy] = [true, false];
      const draw = () => {
        $('#when').textContent = !isIn ? 'Đã xóa khỏi sổ.' : saved.mastered ? 'Làm đúng đủ các lần ôn.' : `Gặp lại ngày ${showDate(saved.dueOn)}.`;
        $('#stamp').hidden = !isIn || !saved.mastered;
        $('#note').innerHTML = isIn && !correct ? noteField(saved) : '';
        $('#book').textContent = isIn ? 'Xóa khỏi sổ' : 'Cho vào sổ';
      };
      async function move() {
        await noted();
        if (isIn) {
          saved = (await db.get('cards', saved.id)) || saved;       // with the note written meanwhile
          if (!(await takeOut(saved))) return;
          deleted.add(saved.id);
        } else {
          saved = { ...saved, updatedAt: Date.now() };
          await db.put('cards', saved);
          deleted.delete(saved.id);
        }
        isIn = !isIn;
        draw();
        toast(isIn ? 'Đã cho lại vào sổ lỗi sai.' : 'Đã xóa khỏi sổ lỗi sai.');
      }
      $('#go').addEventListener('click', next, { once: true });
      $('#book').addEventListener('click', async () => {
        if (isBusy) return;
        isBusy = true;
        try { await move(); } finally { isBusy = false; }
      });
      draw();
    }

    root.querySelector('#show').addEventListener('click', async () => {
      const after = root.querySelector('#after');
      if (!card.question) {
        after.innerHTML = `${before(card)}${cardBack(card)}<div id="ask-right"><p><strong>Bạn làm có đúng không?</strong></p><div class="row"><button class="btn" data-ok="1">Đúng</button><button class="btn quiet" data-ok="">Vẫn sai</button><button class="btn quiet" data-ok="1" data-out>Đúng, xóa khỏi sổ</button></div></div>`;
        after.querySelectorAll('[data-ok]').forEach((b) => b.addEventListener('click', async () => {
          after.querySelectorAll('[data-ok]').forEach((x) => { x.disabled = true; });
          const [correct, isOut] = [!!b.dataset.ok, b.hasAttribute('data-out')];
          const updated = await record(correct);
          if (correct && !isOut) {
            const won = gained();
            const told = [updated.mastered && 'Câu này đã thuộc.', won && `+${pointsIn(won)} điểm hiệu quả.`].filter(Boolean).join(' ');
            if (told) toast(told);
            next();
            return;
          }
          after.querySelector('#ask-right').outerHTML = `${verdict(correct)}${ending}`;
          bindEnding(after, correct, updated);
          win(after.querySelector('.gain'));
          if (isOut) after.querySelector('#book').click();
        }));
      } else {
        const answer = readAnswer(form, card.question);
        const incomplete = !isComplete(card.question, answer);
        if (incomplete) { toast('Hãy trả lời đủ trước khi kiểm tra.', true); return; }
        const { correct } = scoreQuestion(card.subject, card.question, answer);
        const updated = await record(correct);
        form.remove();
        after.innerHTML = `${verdict(correct, correct ? 'Đúng. ' : 'Chưa đúng. ')}${before(card)}${cardBack(card, answer)}${ending}`;
        bindEnding(after, correct, updated);
        win(after.querySelector('.gain'));
      }
      typeset(after);
    });
  }
  await next();

  // The question on screen was left out: on to the next one.
  return followOff(off, () => { if (off.has(asked) && root.isConnected) { total -= 1; next(); } });
}
