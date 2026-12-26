// Choose single questions of one paper and practise just those.
import * as db from '../db.js';
import { PARTS, SUBJECTS, topicName } from '../exam-format.js';
import { ask, esc, figure, rich, toast, typeset } from '../html.js';
import { leaveTo } from '../places.js';
import { TIME_ERROR, limitField, readLimit } from '../exam-time.js';
import { LEVELS, getLevels, keyOf, levelOf } from '../level.js';
import { getRun, startChosen } from '../runs.js';

const STATUS = { new: 'Chưa làm', wrong: 'Lần gần nhất sai', right: 'Đã đúng', waiting: 'Đã làm, chờ đáp án' };

export async function pickView(root, params) {
  const [pack, attempts, levels, run] = await Promise.all([db.get('packs', params.get('id') || ''), db.all('attempts'), getLevels(), getRun()]);
  if (!pack) { location.replace('#/luyen'); return; }
  const last = new Map();
  [...attempts].sort((a, b) => a.finishedAt - b.finishedAt).forEach((a) => a.answers.forEach((x) => { if (x.packId === pack.id) last.set(x.questionId, x.points === x.max ? 'right' : 'wrong'); }));
  attempts.forEach((a) => a.waiting?.forEach((x) => { if (x.packId === pack.id) last.set(x.questionId, 'waiting'); }));
  const rows = pack.questions.map((q, i) => ({ q, i, level: levelOf(q, levels[keyOf(pack.id, q.id)]), status: last.get(q.id) || 'new' }));

  const sets = [
    ['Tất cả', () => true], ['Chưa làm', (r) => r.status === 'new'], ['Từng sai', (r) => r.status === 'wrong'], ['Câu 8+ và 9+', (r) => r.level >= 3],
    ...Object.entries(PARTS).map(([part, name]) => [name, (r) => r.q.part === part]),
  ].map(([name, fits]) => ({ name, fits, count: rows.filter(fits).length })).filter((s) => s.count);

  root.innerHTML = `<main class="inner"><h1>Chọn câu</h1><p>${SUBJECTS[pack.subject].name}: ${esc(pack.title)}</p>
    <form id="pick"><p class="hint">Bấm một nhóm để chọn nhanh, hoặc đánh dấu từng câu. Bấm Xem đề để đọc câu hỏi trước.</p>
      <div class="row">${sets.map((s, n) => `<button type="button" class="btn quiet small" data-set="${n}">${s.name} (${s.count})</button>`).join('')}<button type="button" class="btn text small" data-set="none">Bỏ chọn</button></div>
      <ul class="list pick-list">${rows.map(({ q, i, level, status }) => `<li><label class="check"><input type="checkbox" name="q" value="${i}">
        <span><b>Câu ${i + 1}</b><small>${[PARTS[q.part], topicName(pack.subject, q.topic), level && LEVELS[level], q.unsolved && status !== 'waiting' ? 'Chưa có đáp án' : STATUS[status]].filter(Boolean).map(esc).join('. ')}</small></span></label>
        <button type="button" class="btn text small" data-peek="${i}" aria-expanded="false" aria-label="Xem đề câu ${i + 1}">Xem đề</button><div class="peek" hidden></div></li>`).join('')}</ul>
      <div class="filters">${limitField}</div>
      <div class="sticky"><button class="btn" id="go" disabled>Chọn ít nhất một câu</button></div></form></main>`;

  const form = root.querySelector('#pick');
  const boxes = [...form.querySelectorAll('[name=q]')];
  const chosen = () => boxes.filter((b) => b.checked).map((b) => pack.questions[Number(b.value)]);
  const count = () => {
    const n = chosen().length;
    const go = form.querySelector('#go');
    go.disabled = !n;
    go.textContent = n ? `Làm ${n} câu đã chọn` : 'Chọn ít nhất một câu';
  };
  form.addEventListener('change', count);
  form.addEventListener('click', (e) => {
    const { set, peek } = e.target.dataset;
    if (set) {
      boxes.forEach((b) => { const row = rows[Number(b.value)]; b.checked = set !== 'none' && sets[Number(set)].fits(row); });
      count();
    }
    if (peek) {
      const box = e.target.nextElementSibling;
      const { q } = rows[Number(peek)];
      if (!box.innerHTML) {
        const parts = q.inImage ? [] : (q.options || q.statements?.map((s) => s.text) || []).map((t, n) => `<p><b>${(q.options ? 'ABCD' : 'abcd')[n]}${q.options ? '.' : ')'}</b> ${rich(t)}</p>`);
        box.innerHTML = `${q.stem ? `<p>${rich(q.stem)}</p>` : ''}${q.table ? `<div class="scroll"><table class="data">${q.table.map((r) => `<tr>${r.map((c) => `<td>${rich(c)}</td>`).join('')}</tr>`).join('')}</table></div>` : ''}${q.image ? figure(q.image, `Nội dung câu ${Number(peek) + 1}`) : ''}${parts.join('')}`;
        typeset(box);
      }
      box.hidden = !box.hidden;
      e.target.textContent = box.hidden ? 'Xem đề' : 'Ẩn đề';
      e.target.setAttribute('aria-expanded', String(!box.hidden));
    }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const minutes = readLimit(form.minutes.value);
    if (Number.isNaN(minutes)) { toast(TIME_ERROR, true); return; }
    if (run && !(await ask(`Bài "${run.title}" đang làm dở sẽ bị bỏ. Bắt đầu bài mới?`, 'Bắt đầu bài mới', true))) return;
    await startChosen(pack, chosen(), minutes);
    leaveTo(root, '#/lam');
  });
}
