// Choose single questions of one paper and practise just those.
import * as db from '../db.js';
import { localDate } from '../dates.js';
import { PARTS, SUBJECTS, topicName } from '../exam-format.js';
import { ask, esc, figure, pageHead, rich, toast, typeset } from '../html.js';
import { leaveTo } from '../places.js';
import { TIME_ERROR, limitField, readLimit } from '../exam-time.js';
import { LEVELS, getLevels, keyOf, levelOf } from '../level.js';
import { countedCards, countedWork, followOff, getOff, offNote } from '../off.js';
import { rankFor } from '../rank.js';
import { getRun, startChosen } from '../runs.js';
import { getStars, starIcon } from '../star.js';

const STATUS = { new: 'Chưa làm', wrong: 'Lần gần nhất sai', right: 'Đã đúng', waiting: 'Đã làm, chờ đáp án' };

export async function pickView(root, params) {
  const [pack, saved, allCards, levels, run, stars, off] = await Promise.all([db.get('packs', params.get('id') || ''), db.all('attempts'), db.all('cards'), getLevels(), getRun(), getStars(), getOff()]);
  if (!pack) { location.replace('#/luyen'); return undefined; }
  const [attempts, cards] = [countedWork(saved, off), countedCards(allCards, off)];
  const last = new Map();
  [...saved].sort((a, b) => a.finishedAt - b.finishedAt).forEach((a) => a.answers.forEach((x) => { if (x.packId === pack.id) last.set(x.questionId, x.points === x.max ? 'right' : 'wrong'); }));
  saved.forEach((a) => a.waiting?.forEach((x) => { if (x.packId === pack.id) last.set(x.questionId, 'waiting'); }));
  const rank = rankFor(pack.subject, { attempts, cards, stars, levels, today: localDate() });
  const rows = pack.questions.map((q, i) => {
    const key = keyOf(pack.id, q.id);
    const { isHard, isLikely, starred } = rank.of(key, q);
    return { q, i, key, level: levelOf(q, levels[key]), status: last.get(q.id) || 'new', starred, isMine: isHard || isLikely };
  });
  const isIn = (r) => !off.has(r.key);
  const about = ({ q, key, level, status, isMine }) => [PARTS[q.part], topicName(pack.subject, q.topic), level && LEVELS[level], off.has(key) ? 'Không tính điểm' : q.unsolved && status !== 'waiting' ? 'Chưa có đáp án' : STATUS[status], isMine && 'Khó với bạn'].filter(Boolean).join('. ');

  // Groups to pick at once, by name. A question that was left out is in none of them.
  const SETS = { 'Tất cả': () => true, 'Chưa làm': (r) => r.status === 'new', 'Từng sai': (r) => r.status === 'wrong', 'Câu 8+ và 9+': (r) => r.level >= 3, 'Khó với bạn': (r) => r.isMine, 'Có sao': (r) => r.starred };
  const KINDS = Object.fromEntries(Object.entries(PARTS).map(([part, name]) => [name, (r) => r.q.part === part]).filter(([, fits]) => rows.some(fits)));
  const buttons = (groups, name) => Object.entries(groups).map(([label, fits]) => [label, rows.filter((r) => isIn(r) && fits(r)).length]).filter(([, count]) => count)
    .map(([label, count]) => `<button type="button" class="btn quiet small" data-${name}="${label}" aria-pressed="false">${label} (${count})</button>`).join('');
  const setButtons = () => `${buttons(SETS, 'set')}<button type="button" class="btn text small" data-set="">Bỏ chọn</button>`;

  root.innerHTML = `<main class="inner">${pageHead('Chọn câu', [`#/luyen?mon=${pack.subject}`, 'Luyện đề'])}<p>${SUBJECTS[pack.subject].name}: ${esc(pack.title)}</p>
    <form id="pick" class="panel"><p class="hint">Bấm nhóm để chọn nhanh${Object.keys(KINDS).length > 1 ? ', có thể ghép nhiều dạng' : ''}, hoặc đánh dấu từng câu. Bấm Xem đề để đọc câu hỏi trước.</p>
      <div class="row" id="sets">${setButtons()}</div>
      ${Object.keys(KINDS).length > 1 ? `<div class="row kinds" id="kinds">${buttons(KINDS, 'kind')}</div>` : ''}
      <ul class="list pick-list">${rows.map((row) => { const { i, starred } = row; return `<li><label class="check"><input type="checkbox" name="q" value="${i}">
        <span><b>Câu ${i + 1}${starred ? ` ${starIcon}<span class="sr">câu khó</span>` : ''}</b><small data-about="${i}">${esc(about(row))}</small></span></label>
        <button type="button" class="btn text small" data-peek="${i}" aria-expanded="false" aria-label="Xem đề câu ${i + 1}">Xem đề</button><div class="peek" hidden></div></li>`; }).join('')}</ul>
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
  // One group and any number of kinds: "Chưa làm" with "Trắc nghiệm" and "Trả lời ngắn" gives the questions of both kinds that were not done yet.
  let group = null;
  const chosenKinds = new Set();
  const show = () => {
    form.querySelectorAll('[data-set]:not([data-set=""])').forEach((b) => b.setAttribute('aria-pressed', String(group === b.dataset.set)));
    form.querySelectorAll('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', String(chosenKinds.has(b.dataset.kind))));
  };
  form.addEventListener('change', (e) => {
    if (e.target.name === 'q') { group = null; chosenKinds.clear(); show(); }
    count();
  });
  form.addEventListener('click', (e) => {
    const { set, kind, peek } = e.target.dataset;
    if (set !== undefined || kind) {
      if (set === '') { group = null; chosenKinds.clear(); }
      else if (set) group = group === set ? null : set;
      else if (!chosenKinds.delete(kind)) chosenKinds.add(kind);
      const isAny = group || chosenKinds.size;
      boxes.forEach((b) => { const row = rows[Number(b.value)]; b.checked = !!isAny && isIn(row) && (!group || SETS[group](row)) && (!chosenKinds.size || [...chosenKinds].some((k) => KINDS[k](row))); });
      show();
      count();
    }
    if (peek) {
      const box = e.target.nextElementSibling;
      const { q, key } = rows[Number(peek)];
      if (!box.innerHTML) {
        const parts = q.inImage ? [] : (q.options || q.statements?.map((s) => s.text) || []).map((t, n) => `<p><b>${(q.options ? 'ABCD' : 'abcd')[n]}${q.options ? '.' : ')'}</b> ${rich(t)}</p>`);
        box.innerHTML = `${off.has(key) ? offNote(key) : ''}${q.stem ? `<p>${rich(q.stem)}</p>` : ''}${q.table ? `<div class="scroll"><table class="data">${q.table.map((r) => `<tr>${r.map((c) => `<td>${rich(c)}</td>`).join('')}</tr>`).join('')}</table></div>` : ''}${q.image ? figure(q.image, `Nội dung câu ${Number(peek) + 1}`) : ''}${parts.join('')}`;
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

  return followOff(off, (key, on) => {
    const row = rows.find((r) => r.key === key);
    if (!row) return;
    const line = form.querySelector(`[data-about="${row.i}"]`);
    line.textContent = about(row);
    const peek = line.closest('li').querySelector('.peek');
    peek.querySelector('.note')?.remove();
    if (on && peek.innerHTML) peek.insertAdjacentHTML('afterbegin', offNote(key));
    form.querySelector('#sets').innerHTML = setButtons();
    if (form.querySelector('#kinds')) form.querySelector('#kinds').innerHTML = buttons(KINDS, 'kind');
    show();
  });
}
