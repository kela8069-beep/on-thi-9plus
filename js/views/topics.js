import { shownSubjects, subjectOf } from '../chosen.js';
import * as db from '../db.js';
import { PARTS, PART_ORDER, REASONS, SUBJECTS, topicName } from '../exam-format.js';
import { localDate, showDate } from '../dates.js';
import { ask, esc, num, pageHead, pickSubject, typeset } from '../html.js';
import { icon } from '../icons.js';
import { LEVELS, getLevels, keyOf, showTime } from '../level.js';
import { countedCards, countedPacks, countedWork, getOff } from '../off.js';
import { rankFor } from '../rank.js';
import { RECENT_DAYS, lossesByLevel, lossesByPart, lossesByTopic, real } from '../stats.js';
import { bindStars, getStars, starButton } from '../star.js';
import { getRun, pickQuestions, startPractice } from '../runs.js';
import { cardTitle } from '../card.js';
import { outOfTen } from '../scoring.js';
import { WORK_KINDS, hasScore } from '../history.js';

const RECENT_WORK = 10;
const FEW = 8;              // questions shown first in a long list, and how many more at a time
const MORE = 20;
const SLOW_PACE = 1.25;     // times the expected time, over all answers of a group

const paceText = (g) => (g.count >= 3 && g.expectedMs && g.ms / g.expectedMs >= SLOW_PACE ? ', thường chậm hơn dự kiến' : '');

// Why a question is on the list: how it went, the time, and what the user often misses.
function whyHard({ last, misses, often }, subject, q) {
  const went = !last ? 'chưa làm' : last.isMissed ? (misses > 1 ? `sai ${misses} lần` : last.lost ? `mất ${num(last.lost)} điểm` : 'sai 1 lần')
    : last.unsure ? 'đúng nhưng chưa chắc' : last.isSlow ? 'đúng nhưng chậm' : misses ? `từng sai ${misses} lần` : 'đúng nhưng bạn thấy khó';
  const time = last?.ms ? `làm ${showTime(last.ms)}${last.expectedMs ? `, dự kiến ${showTime(last.expectedMs)}` : ''}` : '';
  const missed = often.both ? 'dạng này của chuyên đề' : [often.topic && 'chuyên đề này', often.kind && 'dạng câu này'].filter(Boolean).join(' và ');
  return `${esc(topicName(subject, q.topic))}, ${PARTS[q.part]}. ${[went, time].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase())}.${missed ? ` Bạn hay sai ${missed}.` : ''}`;
}

const bars = (rows, unit) => {
  const top = Math.max(...rows.map((r) => r.value), 0.01);
  return `<ul class="bars">${rows.map((r) => `<li><div class="bar"><div class="label"><span>${esc(r.name)}</span><strong>${num(r.value)} ${unit}</strong></div>
    <div class="track"><i style="width:${(r.value / top) * 100}%"></i></div>${r.detail ? `<small>${esc(r.detail)}</small>` : ''}</div>${r.action || ''}</li>`).join('')}</ul>`;
};

export async function topics(root, params) {
  const subject = subjectOf(params);
  const day = localDate();
  const [packs, saved, allCards, run, levels, stars, off] = await Promise.all([db.all('packs'), db.all('attempts'), db.all('cards'), getRun(), getLevels(), getStars(), getOff()]);
  const [attempts, cards] = [countedWork(saved, off), countedCards(allCards, off)];
  const own = countedPacks(packs.filter((p) => !p.sample), off);
  const byTopic = lossesByTopic(attempts, subject, day);
  const lost = byTopic.filter((t) => t.lost > 0);
  const byPart = lossesByPart(attempts, subject, day);
  const byLevel = lossesByLevel(attempts, subject, day, levels);
  const lostAt = (ids) => byLevel.filter((l) => ids.includes(l.id)).reduce((s, l) => s + l.lost, 0);
  const easyLost = lostAt([1, 2]);
  const hardLost = lostAt([3, 4]);
  const leaning = Math.sign(Math.round((hardLost - easyLost) * 100));
  const rank = rankFor(subject, { attempts, cards, stars, levels, today: day });
  const tough = own.filter((p) => p.subject === subject).flatMap((p) => p.questions.map((q) => ({ ...rank.of(keyOf(p.id, q.id), q), q })))
    .filter((r) => r.isHard).sort((a, b) => b.score - a.score);
  const kindsMissed = (topic) => PART_ORDER.filter((part) => rank.often({ topic, part }).both).map((part) => PARTS[part]).join(', ');
  const mine = cards.filter((c) => c.subject === subject && !c.sample);
  const reasons = Object.entries(REASONS).map(([id, name]) => ({ name, value: mine.filter((c) => c.reason === id).length })).filter((r) => r.value).sort((a, b) => b.value - a.value);
  const open = new Map();
  mine.filter((c) => !c.mastered).forEach((c) => open.set(c.topic, (open.get(c.topic) || 0) + 1));
  const history = real(attempts).filter((a) => a.subject === subject).sort((a, b) => (a.on === b.on ? b.finishedAt - a.finishedAt : a.on < b.on ? 1 : -1));
  const untouched = Object.keys(SUBJECTS[subject].topics).filter((t) => t !== 'khac' && !byTopic.some((b) => b.id === t));

  root.innerHTML = `<main class="inner">${pageHead('Chuyên đề', null, `<a class="btn quiet" href="#/tien-bo">${icon('rise')}Tiến bộ</a>`)}${pickSubject(shownSubjects(subject), subject, (id) => `#/chuyen-de?mon=${id}`)}
    <section class="panel"><h2>${lost.length ? `Mất điểm nhiều nhất ở ${esc(topicName(subject, lost[0].id))}` : 'Điểm mất theo chuyên đề'}</h2>
      ${lost.length ? `<p class="hint">Tổng điểm mất trong ${RECENT_DAYS} ngày qua, gồm thi thử và luyện trong app.</p>${bars(lost.map((t) => ({
        name: topicName(subject, t.id), value: t.lost, detail: `${t.count} câu đã làm, đạt ${Math.round(((t.max - t.lost) / t.max) * 100)}% số điểm${kindsMissed(t.id) ? `, hay sai nhất dạng ${kindsMissed(t.id)}` : ''}${paceText(t)}`,
        action: pickQuestions(own, { subject, topic: t.id }).length ? `<button class="btn quiet small" data-topic="${esc(t.id)}" aria-label="Luyện chuyên đề ${esc(topicName(subject, t.id))}">Luyện</button>` : '',
      })), 'điểm')}` : `<p>${byTopic.length ? 'Chưa mất điểm ở chuyên đề nào.' : 'Chưa có dữ liệu. Làm một đề trong app để thấy chuyên đề nào đang mất điểm.'}</p>`}</section>
    ${byPart.some((p) => p.lost) ? `<section class="panel"><h2>Theo dạng câu</h2>${bars(byPart.map((p) => ({ name: PARTS[p.id] || '', value: p.lost, detail: `trên ${num(p.max)} điểm đã làm${paceText(p)}` })), 'điểm')}</section>` : ''}
    ${byLevel.length ? `<section class="panel"><h2>${leaning === 0 ? 'Điểm mất theo độ khó' : leaning < 0 ? 'Phần lớn điểm mất ở câu cơ bản và 7+' : 'Phần lớn điểm mất ở câu 8+ và 9+'}</h2>
      <p class="hint">${!easyLost && !hardLost ? 'Chưa mất điểm ở mức nào.' : leaning === 0 ? 'Câu cơ bản và câu khó đang mất điểm ngang nhau. Hãy sửa câu cơ bản trước vì lấy lại nhanh hơn.' : leaning < 0 ? 'Đây là phần lấy lại nhanh nhất. Hãy sửa lỗi ở câu cơ bản trước khi luyện câu khó.' : 'Phần cơ bản đã khá chắc. Hãy luyện thêm câu 8+ và 9+.'}</p>
      ${bars(byLevel.map((l) => ({ name: LEVELS[l.id], value: l.lost, detail: `trên ${num(l.max)} điểm đã làm${l.count ? `, trung bình ${showTime(l.ms / l.count)} mỗi câu` : ''}` })), 'điểm')}</section>` : ''}
    ${tough.length ? `<section class="panel"><div class="head"><h2>${tough.length} câu khó với riêng bạn</h2><button class="btn quiet small" id="tough">Luyện ${Math.min(10, tough.length)} câu</button></div>
      <p class="hint">Câu sai, chưa chắc, làm chậm hoặc có sao. Câu cần luyện nhất ở trên, tính theo chuyên đề và dạng câu bạn hay sai, số lần sai và thời gian làm.</p>
      <div id="hard"></div></section>` : ''}
    ${reasons.length ? `<section class="panel"><h2>Theo lý do sai</h2>${bars(reasons, 'câu')}</section>` : ''}
    ${open.size ? `<section class="panel"><h2>Câu sai đang ôn</h2><p>${[...open].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${esc(topicName(subject, t))}: ${n}`).join('. ')}.</p></section>` : ''}
    ${byTopic.length && untouched.length ? `<section class="panel"><h2>Chưa luyện trong ${RECENT_DAYS} ngày</h2><p>${untouched.map((t) => esc(topicName(subject, t))).join('. ')}.</p></section>` : ''}
    ${history.length ? `<section class="panel"><div class="head"><h2>Bài làm gần đây</h2><a class="btn text small" href="#/lich-su?mon=${subject}">Xem toàn bộ lịch sử</a></div><table class="parts"><thead><tr><th>Ngày</th><th>Bài</th><th>Loại</th><th>Điểm</th></tr></thead><tbody>${history.slice(0, RECENT_WORK).map((a) => `<tr><td>${showDate(a.on)}</td><td><a href="#/ket-qua?id=${encodeURIComponent(a.id)}">${esc(a.title)}</a></td><td>${WORK_KINDS[a.kind] || ''}</td><td>${hasScore(a) || !(a.waiting?.length || a.out) ? num(outOfTen(a)) : a.waiting?.length ? 'Chờ đáp án' : 'Không tính'}</td></tr>`).join('')}</tbody></table></section>` : ''}
  </main>`;

  let shown = FEW;
  const drawHard = () => {
    const box = root.querySelector('#hard');
    if (!box) return;
    box.innerHTML = `<ul class="list">${tough.slice(0, shown).map((r, i) => `<li><div><h3>${i + 1}. ${cardTitle({ question: r.q })}</h3><p>${whyHard(r, subject, r.q)}</p></div>${starButton(r.key, stars.has(r.key))}</li>`).join('')}</ul>
      ${tough.length > shown ? `<button class="btn quiet" id="more">Xem thêm ${Math.min(MORE, tough.length - shown)} câu</button>` : ''}`;
    typeset(box);
    box.querySelector('#more')?.addEventListener('click', () => { shown += MORE; drawHard(); });
  };
  drawHard();
  bindStars(root, stars);

  const drill = async (filter) => {
    if (run && !(await ask(`Bài "${run.title}" đang làm dở sẽ bị bỏ. Bắt đầu bài mới?`, 'Bắt đầu bài mới', true))) return;
    if (await startPractice(own, { subject, ...filter }, 10, { levels, rank })) location.hash = '#/lam';
  };
  root.querySelectorAll('[data-topic]').forEach((b) => b.addEventListener('click', () => drill({ topic: b.dataset.topic })));
  root.querySelector('#tough')?.addEventListener('click', () => drill({ level: 'missed' }));
}
