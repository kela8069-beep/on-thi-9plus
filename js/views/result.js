import * as db from '../db.js';
import { PARTS, PART_ORDER, REASONS, SUBJECTS, topicName } from '../exam-format.js';
import { ask, esc, num, options, typeset } from '../html.js';
import { showDate } from '../dates.js';
import { LEVELS, getLevels, isSlow, showTime } from '../level.js';
import { bindLevelFields, levelField } from '../level-field.js';
import { answerReview, pointsText, questionBody } from '../question.js';
import { outOfTen } from '../scoring.js';

export async function result(root, params) {
  const attempt = await db.get('attempts', params.get('id') || '');
  if (!attempt) { location.replace('#/luyen'); return; }
  const [packs, cards, levels] = await Promise.all([db.all('packs'), db.all('cards'), getLevels()]);
  const questionOf = new Map(packs.flatMap((p) => p.questions.map((q) => [`${p.id}/${q.id}`, q])));
  const cardOf = new Map(cards.map((c) => [c.id, c]));
  const list = attempt.answers.map((a, i) => ({ ...a, no: i + 1, key: `${a.packId}/${a.questionId}` }));
  const isRight = (a) => a.points === a.max && !a.unsure;
  const review = list.filter((a) => !isRight(a));
  const slow = list.filter((a) => isRight(a) && isSlow(a));
  const right = list.filter((a) => isRight(a) && !isSlow(a));
  const minutes = attempt.startedAt ? Math.max(1, Math.round((attempt.finishedAt - attempt.startedAt) / 60000)) : null;
  const timed = list.some((a) => a.ms);

  const row = (a) => {
    const card = cardOf.get(a.key);
    const q = questionOf.get(a.key) || card?.question;
    const level = levels[a.key] || a.level;
    const facts = [level ? LEVELS[level] : '', a.ms ? `${showTime(a.ms)}${isSlow(a) ? `, dự kiến ${showTime(a.expectedMs)}` : ''}` : ''].filter(Boolean).join('. ');
    return `<details class="qa"><summary><b>Câu ${a.no}</b><span>${PARTS[a.part]}<small>${esc(topicName(attempt.subject, a.topic))}${facts ? `<br>${facts}` : ''}</small></span><em>${a.points < a.max ? pointsText(a.points, a.max) : a.unsure ? 'Đúng, chưa chắc' : isSlow(a) ? 'Đúng, chậm' : 'Đúng'}</em></summary>
      <div class="body">${q ? questionBody(q) + answerReview(q, a.answer) : '<p>Đề này đã bị xóa.</p>'}
      <div class="filters">${card && !isRight(a) ? `<label class="field">Lý do sai<select data-reason="${esc(a.key)}"><option value="">Chọn lý do</option>${options(Object.entries(REASONS), card.reason)}</select></label>` : ''}${q ? levelField(a.key, q, levels[a.key]) : ''}</div></div></details>`;
  };

  root.innerHTML = `<main class="inner">
    <div class="mark"><p class="big">${num(outOfTen(attempt))}</p><div><h1>${esc(attempt.title)}</h1>
      <p>${SUBJECTS[attempt.subject].name}, ${showDate(attempt.on)}${minutes && attempt.kind !== 'paper' ? `, làm trong ${minutes} phút` : ''}${attempt.max === 10 ? '' : `. Được ${pointsText(attempt.score, attempt.max)}, quy về thang 10`}${attempt.sample ? '. Đề mẫu, không tính vào thống kê' : ''}</p></div></div>
    ${list.length ? `<table class="parts"><thead><tr><th>Phần</th><th>Câu</th><th>Điểm</th><th>Mất</th>${timed ? '<th>Thời gian</th>' : ''}</tr></thead><tbody>${PART_ORDER.map((part) => {
      const mine = list.filter((a) => a.part === part);
      if (!mine.length) return '';
      const sum = (key) => mine.reduce((s, a) => s + (a[key] || 0), 0);
      return `<tr><td>${PARTS[part]}</td><td>${mine.length}</td><td>${num(sum('points'))}/${num(sum('max'))}</td><td class="lost">${num(sum('max') - sum('points'))}</td>${timed ? `<td>${showTime(sum('ms'))}</td>` : ''}</tr>`;
    }).join('')}</tbody></table>` : ''}
    ${review.length ? `<section><h2>${review.length} câu cần xem lại</h2><p class="hint">Các câu này đã vào sổ lỗi sai và sẽ quay lại từ ngày mai. Chọn lý do sai để biết nên sửa thói quen nào.</p>${review.map(row).join('')}</section>` : list.length ? '<p class="note">Không mất điểm câu nào.</p>' : ''}
    ${slow.length ? `<section><h2>${slow.length} câu đúng nhưng chậm</h2><p class="hint">Lâu hơn gấp rưỡi thời gian dự kiến. Xem lời giải để tìm cách ngắn hơn.</p>${slow.map(row).join('')}</section>` : ''}
    ${right.length ? `<section><h2>${right.length} câu làm tốt</h2>${right.map(row).join('')}</section>` : ''}
    <div class="row"><a class="btn" href="#/">Về hôm nay</a><a class="btn quiet" href="#/luyen?mon=${attempt.subject}">Luyện tiếp</a><button class="btn text" id="remove">Xóa bài này</button></div>
  </main>`;
  typeset(root);
  bindLevelFields(root);

  root.addEventListener('change', async (e) => {
    const id = e.target.dataset?.reason;
    if (!id) return;
    const card = await db.get('cards', id);
    if (card) await db.put('cards', { ...card, reason: e.target.value || null, updatedAt: Date.now() });
  });
  root.querySelector('#remove').addEventListener('click', async () => {
    if (!(await ask('Xóa điểm của bài này khỏi thống kê? Câu sai đã lưu vẫn được giữ.', 'Xóa bài', true))) return;
    await db.remove('attempts', attempt.id);
    location.hash = '#/chuyen-de?mon=' + attempt.subject;
  });
}
