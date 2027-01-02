import * as db from '../db.js';
import { PARTS, PART_ORDER, SUBJECTS, isSchool, topicName } from '../exam-format.js';
import { effortOf, pointsIn, sumPoints } from '../effort.js';
import { coin, gainLine, win } from '../effort-view.js';
import { getGone, takeOut } from '../gone.js';
import { ask, esc, num, pageHead, toast, typeset } from '../html.js';
import { hasNote, isOnlyStar, noteLine, packCard, starCard } from '../card.js';
import { localDate, showDate } from '../dates.js';
import { LEVELS, getLevels, isSlow, showTime } from '../level.js';
import { bindLevelFields, levelField } from '../level-field.js';
import { bindNotes, noteField } from '../note-field.js';
import { countedWork, getOff, offNote } from '../off.js';
import { answerKept, answerReview, keyPicture, pointsText, questionBody } from '../question.js';
import { bareQuestion } from '../paper-work.js';
import { hasExtraTime } from '../exam-time.js';
import { originalPage } from '../file-pages.js';
import { outOfTen } from '../scoring.js';
import { celebrate, circled, countUp } from '../effects.js';
import { bindStars, getStars, starButton, starIcon } from '../star.js';
import { wholeExams } from '../stats.js';

const JUST_NOW = 15000;

export async function result(root, params) {
  const saved = await db.get('attempts', params.get('id') || '');
  if (!saved) { location.replace('#/luyen'); return; }
  const [packs, cards, levels, allAttempts, target, stars, off] = await Promise.all([db.all('packs'), db.all('cards'), getLevels(), db.all('attempts'), db.getSetting('target'), getStars(), getOff()]);
  const attempts = countedWork(allAttempts, off);
  const [attempt] = countedWork([saved], off);
  const packOf = new Map(packs.map((p) => [p.id, p]));
  const questionOf = new Map(packs.flatMap((p) => p.questions.map((q) => [`${p.id}/${q.id}`, q])));
  const cardOf = new Map(cards.map((c) => [c.id, c]));
  const list = attempt.answers.map((a, i) => ({ ...a, no: a.place || i + 1, at: i, key: a.cardId || `${a.packId}/${a.questionId}` }));
  const isRight = (a) => a.points === a.max && !a.unsure;
  const review = list.filter((a) => !isRight(a));
  // A right answer with a star can have been luck, so it is not among the good ones.
  const hard = list.filter((a) => isRight(a) && stars.has(a.key));
  const slow = list.filter((a) => isRight(a) && !stars.has(a.key) && isSlow(a));
  const right = list.filter((a) => isRight(a) && !stars.has(a.key) && !isSlow(a));
  const minutes = attempt.startedAt ? Math.max(1, Math.round((attempt.took ?? attempt.finishedAt - attempt.startedAt) / 60000)) : null;
  const timed = list.some((a) => a.ms);
  const bare = !attempt.packId && list.some((a) => a.right !== undefined);     // a paper that is not in the app: only answers
  // What each question brought for the effort score of that day: the answers in their order, then the ones without an answer to check with.
  const won = effortOf({ attempts, cards: [...cards, ...await getGone(cards)], stars, levels }).ofWork(attempt.id);
  const coinOf = (i) => (won[i] ? ` ${coin(pointsIn(won[i]), true)}` : '');

  // What the user writes down about a question that went wrong, that has a star, or that has a note from before
  const cardToNote = (a) => { const card = cardOf.get(a.key); return card && (!isRight(a) || stars.has(a.key) || hasNote(card)) ? card : null; };
  const lineOf = (a) => { const card = cardToNote(a); return card ? noteLine(card) || 'Chưa ghi lý do' : bare || isRight(a) ? '' : 'Không có trong sổ lỗi sai'; };
  const fieldOf = (a) => { const card = cardToNote(a); return card ? noteField(card) : ''; };
  // A slip says nothing about what the user knows, so they can take the question out of the mistake book. Its points stay lost.
  const bookText = (a) => (cardOf.has(a.key) ? 'Xóa khỏi sổ' : 'Cho vào sổ');
  const bookButton = (a) => (bare || isRight(a) || !(cardOf.has(a.key) || questionOf.has(a.key)) ? '' : `<button type="button" class="btn quiet small" data-book="${a.at}">${bookText(a)}</button>`);
  const missedCard = (a) => ({
    ...packCard({ packId: a.packId, sample: attempt.sample, subject: packOf.get(a.packId).subject, question: questionOf.get(a.key) }, localDate()),
    wrong: a.points < a.max ? { answer: a.answer ?? null, on: attempt.on } : null, reason: a.points < a.max ? null : 'chua-chac',
  });

  const row = (a) => {
    const card = cardOf.get(a.key);
    const q = questionOf.get(a.key) || card?.question || (a.right === undefined ? null : bareQuestion(a.part, a.place, a.right));
    const level = levels[a.key] || a.level;
    const button = bookButton(a);
    const facts = [level ? LEVELS[level] : '', a.ms ? `${showTime(a.ms)}${isSlow(a) ? `, dự kiến ${showTime(a.expectedMs)}` : ''}` : ''].filter(Boolean).join('. ');
    return `<details class="qa"><summary><b class="no ${a.points === a.max ? 'right' : 'wrong'}"><span class="sr">Câu </span>${a.no}</b><span>${PARTS[a.part]}${coinOf(a.at)}<small>${[a.topic ? esc(topicName(attempt.subject, a.topic)) : '', facts].filter(Boolean).join('<br>')}</small><small data-line="${a.at}">${lineOf(a)}</small></span>${button ? '<div class="act">' : ''}<em>${a.points < a.max ? pointsText(a.points, a.max) : a.unsure ? 'Đúng, chưa chắc' : isSlow(a) ? 'Đúng, chậm' : 'Đúng'}</em>${button ? `${button}</div>` : ''}${a.packId || a.cardId ? starButton(a.key, stars.has(a.key)) : ''}</summary>
      <div class="body">${gainLine(won[a.at])}${q ? (bare ? '' : questionBody(q, a.packId && a.key)) + answerReview(q, a.answer) : '<p>Đề này đã bị xóa.</p>'}
      ${bare ? `<div class="row">${card ? '<p class="hint">Đã có trong sổ lỗi sai.</p>' : `<a class="btn quiet small" href="#/them-loi?bai=${encodeURIComponent(attempt.id)}&cau=${a.at}">Chụp câu này vào sổ lỗi sai</a>`}</div>` : ''}
      <div data-field="${a.at}">${fieldOf(a)}</div>${q && !bare ? `<div class="filters">${levelField(a.key, q, levels[a.key])}</div>` : ''}</div></details>`;
  };

  const score = outOfTen(attempt);
  const fresh = Date.now() - attempt.finishedAt < JUST_NOW;
  const extraTime = hasExtraTime(attempt);
  const counts = attempt.full && !attempt.sample && !extraTime;
  const time = !minutes || attempt.kind === 'paper' ? '' : !attempt.minutes ? `, làm trong ${minutes} phút`
    : `, làm trong ${minutes}/${attempt.minutes} phút${attempt.standard && !isSchool(attempt.subject) && attempt.standard !== attempt.minutes ? `, giờ chuẩn ${attempt.standard} phút` : ''}`;
  const before = counts ? wholeExams(attempts, attempt.subject).filter((a) => a.finishedAt < attempt.finishedAt).map(outOfTen) : [];
  const best = before.length ? Math.max(...before) : null;
  const praise = !counts ? '' : [
    best === null ? `Đề đầy đủ đầu tiên ở môn ${SUBJECTS[attempt.subject].name}.` : score > best ? `Điểm cao nhất từ trước đến nay ở môn ${SUBJECTS[attempt.subject].name}, hơn lần tốt nhất ${num(score - best)} điểm.` : '',
    score >= target ? `Đã đạt mục tiêu ${num(target)}.` : '',
  ].filter(Boolean).join(' ');
  const allRight = list.length >= 5 && !review.length;
  const waiting = attempt.waiting || [];
  const waitingRow = (a, i) => {
    const q = questionOf.get(`${a.packId}/${a.questionId}`);
    return `<details class="qa"><summary><b class="no"><span class="sr">Câu </span>${a.place}</b><span>${PARTS[a.part]}${coinOf(list.length + i)}<small>${esc(topicName(attempt.subject, a.topic))}</small></span><em>Chờ đáp án</em>${starButton(`${a.packId}/${a.questionId}`, stars.has(`${a.packId}/${a.questionId}`))}</summary>
      <div class="body">${q ? `${questionBody(q, `${a.packId}/${a.questionId}`)}${answerKept(q, a.answer)}${keyPicture(q)}<div class="row"><a class="btn quiet small" href="#/nhap-de?id=${encodeURIComponent(a.packId)}">Điền đáp án</a></div>` : '<p>Đề này đã bị xóa.</p>'}</div></details>`;
  };

  const out = attempt.out || [];
  const outRow = (a) => {
    const key = `${a.packId}/${a.questionId}`;
    const q = questionOf.get(key) || cardOf.get(key)?.question;
    return `<details class="qa"><summary><b class="no"><span class="sr">Câu </span>${a.place}</b><span>${PARTS[a.part]}<small>${a.topic ? esc(topicName(attempt.subject, a.topic)) : ''}</small></span><em>Không tính</em></summary>
      <div class="body">${offNote(key)}${q ? questionBody(q, key) + (q.unsolved ? answerKept(q, a.answer) + keyPicture(q) : answerReview(q, a.answer)) : '<p>Đề này đã bị xóa.</p>'}</div></details>`;
  };
  const total = pointsIn(sumPoints(won));
  const noScore = waiting.length ? 'Chưa có điểm vì các câu này chưa có đáp án' : 'Không có câu nào được tính điểm';

  root.innerHTML = `<main class="inner">${pageHead('Kết quả', ['#/lich-su?mon=' + attempt.subject, 'Lịch sử làm đề'])}
    <section class="panel"><div class="mark">${attempt.max ? `<p class="big"><span id="score">${num(score)}</span>${circled(fresh)}</p>` : ''}<div><h2>${esc(attempt.title)}</h2>
      <p>${SUBJECTS[attempt.subject].name}, ${showDate(attempt.on)}${time}${!attempt.max ? `. ${noScore}` : attempt.max === 10 ? '' : `. Được ${pointsText(attempt.score, attempt.max)}, quy về thang 10`}${attempt.sample ? '. Đề mẫu, không tính vào thống kê' : ''}</p>${extraTime && attempt.full && !attempt.sample ? '<p>Đặt nhiều hơn giờ chuẩn nên không tính vào tổng điểm.</p>' : ''}${attempt.untimed && !attempt.sample ? '<p>Làm không tính giờ nên không tính vào điểm trung bình.</p>' : ''}${attempt.leftOut ? `<p>Còn ${attempt.leftOut} câu chưa làm, không tính điểm.</p>` : ''}${praise ? `<p class="praise">${praise}</p>` : ''}${total ? `<p class="gain">${coin(total, true)}<span>Điểm hiệu quả của bài này</span></p>` : ''}</div></div>
    ${list.length ? `<ul class="shares">${PART_ORDER.map((part) => {
      const mine = list.filter((a) => a.part === part);
      if (!mine.length) return '';
      const sum = (key) => mine.reduce((s, a) => s + (a[key] || 0), 0);
      const lost = sum('max') - sum('points');
      return `<li><p><span>${PARTS[part]}</span><span>${num(sum('points'))}/${num(sum('max'))}</span></p><div class="track"><i style="width:${(sum('points') / sum('max')) * 100}%"></i></div>
        <small>${mine.length} câu${lost > 0 ? `, <b class="lost">mất ${num(lost)} điểm</b>` : ', không mất điểm'}${timed ? `, làm trong ${showTime(sum('ms'))}` : ''}</small></li>`;
    }).join('')}</ul>` : ''}</section>
    ${bare ? '' : `<p class="hint about-star">${starIcon}<span>Bấm sao ở câu bạn thấy khó, kể cả câu đúng. App xếp câu đó lên trước và cho làm lại.</span></p>`}
    ${waiting.length ? `<section class="panel"><h2>${waiting.length} câu chờ đáp án</h2><p class="hint">Bài làm đã lưu, chưa tính điểm. Điền đáp án cho đề rồi lưu là app chấm các câu này.</p>${waiting.map(waitingRow).join('')}</section>` : ''}
    ${review.length ? `<section class="panel"><h2>${review.length} câu cần xem lại</h2><p class="hint">${bare ? 'Đề này không có trong app. Mở từng câu và chụp câu hỏi để app nhắc bạn làm lại.' : 'Các câu này đã vào sổ lỗi sai và sẽ quay lại từ ngày mai. Câu nào chỉ sai ẩu thì bấm Xóa khỏi sổ, điểm vẫn giữ nguyên. Câu nào cần nhớ thì mở ra ghi lý do và ghi chú, lúc làm lại app hiện cho bạn xem.'}</p>${review.map(row).join('')}</section>` : list.length ? '<p class="note">Không mất điểm câu nào.</p>' : ''}
    ${hard.length ? `<section class="panel"><h2>${hard.length} câu đúng nhưng bạn thấy khó</h2><p class="hint">Đúng đáp án chưa chắc đúng cách làm. So bài của bạn với lời giải, các câu này cũng vào sổ lỗi sai để làm lại.</p>${hard.map(row).join('')}</section>` : ''}
    ${slow.length ? `<section class="panel"><h2>${slow.length} câu đúng nhưng chậm</h2><p class="hint">Lâu hơn gấp rưỡi thời gian dự kiến. Xem lời giải để tìm cách ngắn hơn.</p>${slow.map(row).join('')}</section>` : ''}
    ${right.length ? `<section class="panel"><h2>${right.length} câu làm tốt</h2>${right.map(row).join('')}</section>` : ''}
    ${out.length ? `<section class="panel"><h2>${out.length} câu không tính điểm</h2><p class="hint">Điểm ở trên chỉ tính các câu còn lại.</p>${out.map(outRow).join('')}</section>` : ''}
    <div class="row"><a class="btn" href="#/">Về hôm nay</a><a class="btn quiet" href="#/luyen?mon=${attempt.subject}">Luyện tiếp</a>${packOf.has(attempt.packId) ? `<a class="btn quiet" href="${originalPage(attempt.packId, `#/ket-qua?id=${attempt.id}`)}">File gốc</a>` : ''}<button class="btn text" id="remove">Xóa bài này</button></div>
  </main>`;
  typeset(root);
  bindLevelFields(root);
  const paintLine = (a) => { const line = root.querySelector(`[data-line="${a.at}"]`); line.innerHTML = lineOf(a); typeset(line); };
  // After the card of a question came or went
  async function repaint(key) {
    const card = await db.get('cards', key);
    if (card) cardOf.set(key, card); else cardOf.delete(key);
    list.filter((a) => a.key === key).forEach((a) => {
      const field = root.querySelector(`[data-field="${a.at}"]`);
      if (!cardToNote(a) !== !field.innerHTML) field.innerHTML = fieldOf(a);     // what is being typed there stays
      paintLine(a);
      const button = root.querySelector(`[data-book="${a.at}"]`);
      if (button) button.textContent = bookText(a);
    });
  }
  const takenOut = new Map();       // on this page, so that they can go back with everything that was in them
  root.addEventListener('click', async (e) => {
    const button = e.target.closest('[data-book]');
    if (!button) return;
    e.preventDefault();       // inside a summary the tap would also open it
    const a = list[Number(button.dataset.book)];
    await noted();
    const card = await db.get('cards', a.key);
    if (card) {
      if (!(await takeOut(card))) return;
      takenOut.set(a.key, card);
      toast('Đã xóa khỏi sổ lỗi sai. Điểm của bài vẫn giữ nguyên.');
    } else {
      await db.put('cards', { ...(takenOut.get(a.key) || missedCard(a)), updatedAt: Date.now() });
      toast('Đã cho vào sổ lỗi sai, câu này sẽ quay lại để ôn.');
    }
    await repaint(a.key);
  });
  const noted = bindNotes(root, (card) => { cardOf.set(card.id, card); list.filter((a) => a.key === card.id).forEach(paintLine); });
  // With a star a right answer comes back for review like an unsure one. Without the star that review is not needed any more.
  bindStars(root, stars, async (key, on) => {
    const answer = list.find((a) => a.key === key);
    const card = await db.get('cards', key);
    const pack = on && !card && answer?.packId && await db.get('packs', answer.packId);
    const question = pack && pack.questions.find((q) => q.id === answer.questionId);
    if (question) {
      await db.put('cards', isRight(answer) ? starCard({ packId: pack.id, sample: attempt.sample, subject: pack.subject, question }, localDate()) : missedCard(answer));
      toast('Đã gắn sao. Câu này sẽ quay lại để ôn từ ngày mai.');
    } else if (!on && card && isOnlyStar(card)) {
      await db.remove('cards', key);
      toast('Đã bỏ sao. Câu này không quay lại nữa.');
    }
    await repaint(key);
  });
  if (fresh) win(root.querySelector('.mark .gain'));
  if (fresh && attempt.max) {
    requestAnimationFrame(() => countUp(root.querySelector('#score'), score));
    if ((best !== null && score > best) || (counts && score >= target) || allRight) setTimeout(celebrate, 900);
  }


  root.querySelector('#remove').addEventListener('click', async () => {
    if (!(await ask('Xóa điểm của bài này khỏi thống kê? Câu sai đã lưu vẫn được giữ.', 'Xóa bài', true))) return;
    await db.remove('attempts', attempt.id);
    location.hash = '#/lich-su?mon=' + attempt.subject;
  });
}
