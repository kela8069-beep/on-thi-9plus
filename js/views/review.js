// Goes through the due cards one at a time.
import * as db from '../db.js';
import { SUBJECTS, topicName } from '../exam-format.js';
import { localDate, showDate } from '../dates.js';
import { esc, toast, typeset } from '../html.js';
import { cardBack, cardFront } from '../card.js';
import { answerInputs, readAnswer } from '../question.js';
import { afterReview, isDue } from '../schedule.js';
import { isComplete, scoreQuestion } from '../scoring.js';

export async function review(root) {
  const day = localDate();
  const queue = (await db.all('cards')).filter((c) => isDue(c, day)).sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  const total = queue.length;
  let right = 0;

  function next() {
    const card = queue.shift();
    if (!card) {
      root.innerHTML = `<main class="inner narrow"><div class="blank"><h1>${total ? 'Đã ôn xong' : 'Chưa có câu nào đến hạn'}</h1>
        <p>${total ? `Làm đúng ${right}/${total} câu. Câu sai sẽ quay lại vào ngày mai.` : 'Câu sai sẽ quay lại sau 1, 3, 7 và 21 ngày.'}</p><div class="row"><a class="btn" href="#/">Về hôm nay</a></div></div></main>`;
      return;
    }
    root.innerHTML = `<main class="inner narrow"><p class="hint">Câu ${total - queue.length}/${total}. ${SUBJECTS[card.subject].name}, ${esc(topicName(card.subject, card.topic))}</p>
      <article class="paper">${cardFront(card)}<form id="answer">${card.question ? answerInputs(card.question, null) : '<p class="hint">Làm ra giấy trước, rồi mở đáp án.</p>'}</form>
      <div id="after"><button class="btn" id="show">${card.question ? 'Kiểm tra' : 'Xem đáp án'}</button></div></article></main>`;
    typeset(root);
    window.scrollTo(0, 0);
    const form = root.querySelector('#answer');
    form.addEventListener('submit', (e) => e.preventDefault());

    const record = async (correct) => {
      const updated = { ...afterReview(card, correct, day), updatedAt: Date.now() };
      await db.put('cards', updated);
      if (correct) right += 1;
      return updated;
    };

    root.querySelector('#show').addEventListener('click', async () => {
      const after = root.querySelector('#after');
      if (!card.question) {
        after.innerHTML = `${cardBack(card)}<p><strong>Bạn làm có đúng không?</strong></p><div class="row"><button class="btn" data-ok="1">Đúng</button><button class="btn quiet" data-ok="">Vẫn sai</button></div>`;
        after.querySelectorAll('[data-ok]').forEach((b) => b.addEventListener('click', async () => { await record(!!b.dataset.ok); next(); }, { once: true }));
      } else {
        const answer = readAnswer(form, card.question);
        const incomplete = !isComplete(card.question, answer);
        if (incomplete) { toast('Hãy trả lời đủ trước khi kiểm tra.', true); return; }
        const { correct } = scoreQuestion(card.subject, card.question, answer);
        const updated = await record(correct);
        form.remove();
        after.innerHTML = `<p class="verdict ${correct ? 'right' : 'wrong'}">${correct ? 'Đúng' : 'Chưa đúng'}. ${updated.mastered ? 'Câu này đã thuộc.' : `Gặp lại ngày ${showDate(updated.dueOn)}.`}</p>${cardBack(card, answer)}<button class="btn" id="go">${queue.length ? 'Câu tiếp' : 'Xong'}</button>`;
        after.querySelector('#go').addEventListener('click', next);
      }
      typeset(after);
    });
  }
  next();
}
