import * as db from '../db.js';
import { PARTS, PART_ORDER, REASONS, SUBJECTS, topicName } from '../exam-format.js';
import { ask, esc, num, options, typeset } from '../html.js';
import { showDate } from '../dates.js';
import { LEVELS, getLevels, isSlow, showTime } from '../level.js';
import { bindLevelFields, levelField } from '../level-field.js';
import { answerKept, answerReview, keyPicture, pointsText, questionBody } from '../question.js';
import { bareQuestion } from '../paper-work.js';
import { hasExtraTime } from '../exam-time.js';
import { outOfTen } from '../scoring.js';
import { celebrate, circled, countUp } from '../effects.js';
import { wholeExams } from '../stats.js';

const JUST_NOW = 15000;

export async function result(root, params) {
  const attempt = await db.get('attempts', params.get('id') || '');
  if (!attempt) { location.replace('#/luyen'); return; }
  const [packs, cards, levels, attempts, target] = await Promise.all([db.all('packs'), db.all('cards'), getLevels(), db.all('attempts'), db.getSetting('target')]);
  const questionOf = new Map(packs.flatMap((p) => p.questions.map((q) => [`${p.id}/${q.id}`, q])));
  const cardOf = new Map(cards.map((c) => [c.id, c]));
  const list = attempt.answers.map((a, i) => ({ ...a, no: a.place || i + 1, at: i, key: a.cardId || `${a.packId}/${a.questionId}` }));
  const isRight = (a) => a.points === a.max && !a.unsure;
  const review = list.filter((a) => !isRight(a));
  const slow = list.filter((a) => isRight(a) && isSlow(a));
  const right = list.filter((a) => isRight(a) && !isSlow(a));
  const minutes = attempt.startedAt ? Math.max(1, Math.round((attempt.took ?? attempt.finishedAt - attempt.startedAt) / 60000)) : null;
  const timed = list.some((a) => a.ms);
  const bare = !attempt.packId && list.some((a) => a.right !== undefined);     // a paper that is not in the app: only answers

  const row = (a) => {
    const card = cardOf.get(a.key);
    const q = questionOf.get(a.key) || card?.question || (a.right === undefined ? null : bareQuestion(a.part, a.place, a.right));
    const level = levels[a.key] || a.level;
    const facts = [level ? LEVELS[level] : '', a.ms ? `${showTime(a.ms)}${isSlow(a) ? `, dự kiến ${showTime(a.expectedMs)}` : ''}` : ''].filter(Boolean).join('. ');
    return `<details class="qa"><summary><b>Câu ${a.no}</b><span>${PARTS[a.part]}<small>${[a.topic ? esc(topicName(attempt.subject, a.topic)) : '', facts].filter(Boolean).join('<br>')}</small></span><em>${a.points < a.max ? pointsText(a.points, a.max) : a.unsure ? 'Đúng, chưa chắc' : isSlow(a) ? 'Đúng, chậm' : 'Đúng'}</em></summary>
      <div class="body">${q ? (bare ? '' : questionBody(q)) + answerReview(q, a.answer) : '<p>Đề này đã bị xóa.</p>'}
      ${bare && !isRight(a) ? `<div class="row">${card ? '<p class="hint">Đã có trong sổ lỗi sai.</p>' : `<a class="btn quiet small" href="#/them-loi?bai=${encodeURIComponent(attempt.id)}&cau=${a.at}">Chụp câu này vào sổ lỗi sai</a>`}</div>` : ''}
      <div class="filters">${card && !isRight(a) ? `<label class="field">Lý do sai<select data-reason="${esc(a.key)}"><option value="">Chọn lý do</option>${options(Object.entries(REASONS), card.reason)}</select></label>` : ''}${q && !bare ? levelField(a.key, q, levels[a.key]) : ''}</div></div></details>`;
  };

  const score = outOfTen(attempt);
  const fresh = Date.now() - attempt.finishedAt < JUST_NOW;
  const extraTime = hasExtraTime(attempt);
  const counts = attempt.full && !attempt.sample && !extraTime;
  const time = !minutes || attempt.kind === 'paper' ? '' : !attempt.minutes ? `, làm trong ${minutes} phút`
    : `, làm trong ${minutes}/${attempt.minutes} phút${attempt.standard && attempt.standard !== attempt.minutes ? `, giờ chuẩn ${attempt.standard} phút` : ''}`;
  const before = counts ? wholeExams(attempts, attempt.subject).filter((a) => a.finishedAt < attempt.finishedAt).map(outOfTen) : [];
  const best = before.length ? Math.max(...before) : null;
  const praise = !counts ? '' : [
    best === null ? `Đề đầy đủ đầu tiên ở môn ${SUBJECTS[attempt.subject].name}.` : score > best ? `Điểm cao nhất từ trước đến nay ở môn ${SUBJECTS[attempt.subject].name}, hơn lần tốt nhất ${num(score - best)} điểm.` : '',
    score >= target ? `Đã đạt mục tiêu ${num(target)}.` : '',
  ].filter(Boolean).join(' ');
  const allRight = list.length >= 5 && !review.length;
  const waiting = attempt.waiting || [];
  const waitingRow = (a) => {
    const q = questionOf.get(`${a.packId}/${a.questionId}`);
    return `<details class="qa"><summary><b>Câu ${a.place}</b><span>${PARTS[a.part]}<small>${esc(topicName(attempt.subject, a.topic))}</small></span><em>Chờ đáp án</em></summary>
      <div class="body">${q ? `${questionBody(q)}${answerKept(q, a.answer)}${keyPicture(q)}<div class="row"><a class="btn quiet small" href="#/nhap-de?id=${encodeURIComponent(a.packId)}">Điền đáp án</a></div>` : '<p>Đề này đã bị xóa.</p>'}</div></details>`;
  };

  root.innerHTML = `<main class="inner">
    <div class="mark">${attempt.max ? `<p class="big"><span id="score">${num(score)}</span>${circled(fresh)}</p>` : ''}<div><h1>${esc(attempt.title)}</h1>
      <p>${SUBJECTS[attempt.subject].name}, ${showDate(attempt.on)}${time}${!attempt.max ? '. Chưa có điểm vì các câu này chưa có đáp án' : attempt.max === 10 ? '' : `. Được ${pointsText(attempt.score, attempt.max)}, quy về thang 10`}${attempt.sample ? '. Đề mẫu, không tính vào thống kê' : ''}</p>${extraTime && attempt.full && !attempt.sample ? '<p>Đặt nhiều hơn giờ chuẩn nên không tính vào tổng điểm.</p>' : ''}${attempt.leftOut ? `<p>Còn ${attempt.leftOut} câu chưa làm, không tính điểm.</p>` : ''}${praise ? `<p class="praise">${praise}</p>` : ''}</div></div>
    ${list.length ? `<table class="parts"><thead><tr><th>Phần</th><th>Câu</th><th>Điểm</th><th>Mất</th>${timed ? '<th>Thời gian</th>' : ''}</tr></thead><tbody>${PART_ORDER.map((part) => {
      const mine = list.filter((a) => a.part === part);
      if (!mine.length) return '';
      const sum = (key) => mine.reduce((s, a) => s + (a[key] || 0), 0);
      return `<tr><td>${PARTS[part]}</td><td>${mine.length}</td><td>${num(sum('points'))}/${num(sum('max'))}</td><td class="lost">${num(sum('max') - sum('points'))}</td>${timed ? `<td>${showTime(sum('ms'))}</td>` : ''}</tr>`;
    }).join('')}</tbody></table>` : ''}
    ${waiting.length ? `<section><h2>${waiting.length} câu chờ đáp án</h2><p class="hint">Bài làm đã lưu, chưa tính điểm. Điền đáp án cho đề rồi lưu là app chấm các câu này.</p>${waiting.map(waitingRow).join('')}</section>` : ''}
    ${review.length ? `<section><h2>${review.length} câu cần xem lại</h2><p class="hint">${bare ? 'Đề này không có trong app. Mở từng câu và chụp câu hỏi để app nhắc bạn làm lại.' : 'Các câu này đã vào sổ lỗi sai và sẽ quay lại từ ngày mai. Chọn lý do sai để biết nên sửa thói quen nào.'}</p>${review.map(row).join('')}</section>` : list.length ? '<p class="note">Không mất điểm câu nào.</p>' : ''}
    ${slow.length ? `<section><h2>${slow.length} câu đúng nhưng chậm</h2><p class="hint">Lâu hơn gấp rưỡi thời gian dự kiến. Xem lời giải để tìm cách ngắn hơn.</p>${slow.map(row).join('')}</section>` : ''}
    ${right.length ? `<section><h2>${right.length} câu làm tốt</h2>${right.map(row).join('')}</section>` : ''}
    <div class="row"><a class="btn" href="#/">Về hôm nay</a><a class="btn quiet" href="#/luyen?mon=${attempt.subject}">Luyện tiếp</a><a class="btn quiet" href="#/lich-su?mon=${attempt.subject}">Lịch sử làm đề</a><button class="btn text" id="remove">Xóa bài này</button></div>
  </main>`;
  typeset(root);
  bindLevelFields(root);
  if (fresh && attempt.max) {
    requestAnimationFrame(() => countUp(root.querySelector('#score'), score));
    if ((best !== null && score > best) || (counts && score >= target) || allRight) setTimeout(celebrate, 900);
  }

  root.addEventListener('change', async (e) => {
    const id = e.target.dataset?.reason;
    if (!id) return;
    const card = await db.get('cards', id);
    if (card) await db.put('cards', { ...card, reason: e.target.value || null, updatedAt: Date.now() });
  });
  root.querySelector('#remove').addEventListener('click', async () => {
    if (!(await ask('Xóa điểm của bài này khỏi thống kê? Câu sai đã lưu vẫn được giữ.', 'Xóa bài', true))) return;
    await db.remove('attempts', attempt.id);
    location.hash = '#/lich-su?mon=' + attempt.subject;
  });
}
