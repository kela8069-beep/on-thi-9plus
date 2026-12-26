import { shownSubjects, subjectOf } from '../chosen.js';
import * as db from '../db.js';
import { PARTS, REASONS, SUBJECTS, topicName } from '../exam-format.js';
import { localDate, showDate } from '../dates.js';
import { ask, esc, num, pickSubject } from '../html.js';
import { LEVELS, getLevels, showTime } from '../level.js';
import { RECENT_DAYS, hardForMe, lossesByLevel, lossesByPart, lossesByTopic, real } from '../stats.js';
import { getRun, pickQuestions, startPractice } from '../runs.js';
import { cardTitle } from '../card.js';
import { outOfTen } from '../scoring.js';
import { WORK_KINDS } from '../history.js';

const RECENT_WORK = 10;

const bars = (rows, unit) => {
  const top = Math.max(...rows.map((r) => r.value), 0.01);
  return `<ul class="bars">${rows.map((r) => `<li><div class="label"><span>${esc(r.name)}<small>${esc(r.detail || '')}</small></span><strong>${num(r.value)} ${unit}</strong></div>
    <div class="track"><i style="width:${(r.value / top) * 100}%"></i></div>${r.action || ''}</li>`).join('')}</ul>`;
};

export async function topics(root, params) {
  const subject = subjectOf(params);
  const day = localDate();
  const [packs, attempts, cards, run, levels] = await Promise.all([db.all('packs'), db.all('attempts'), db.all('cards'), getRun(), getLevels()]);
  const own = packs.filter((p) => !p.sample);
  const byTopic = lossesByTopic(attempts, subject, day);
  const lost = byTopic.filter((t) => t.lost > 0);
  const byPart = lossesByPart(attempts, subject, day);
  const byLevel = lossesByLevel(attempts, subject, day, levels);
  const lostAt = (ids) => byLevel.filter((l) => ids.includes(l.id)).reduce((s, l) => s + l.lost, 0);
  const easyLost = lostAt([1, 2]);
  const hardLost = lostAt([3, 4]);
  const leaning = Math.sign(Math.round((hardLost - easyLost) * 100));
  const questionOf = new Map(own.flatMap((p) => p.questions.map((q) => [`${p.id}/${q.id}`, q])));
  const tough = hardForMe(attempts, subject).filter((a) => questionOf.has(a.key));
  const mine = cards.filter((c) => c.subject === subject && !c.sample);
  const reasons = Object.entries(REASONS).map(([id, name]) => ({ name, value: mine.filter((c) => c.reason === id).length })).filter((r) => r.value).sort((a, b) => b.value - a.value);
  const open = new Map();
  mine.filter((c) => !c.mastered).forEach((c) => open.set(c.topic, (open.get(c.topic) || 0) + 1));
  const history = real(attempts).filter((a) => a.subject === subject).sort((a, b) => (a.on === b.on ? b.finishedAt - a.finishedAt : a.on < b.on ? 1 : -1));
  const untouched = Object.keys(SUBJECTS[subject].topics).filter((t) => t !== 'khac' && !byTopic.some((b) => b.id === t));

  root.innerHTML = `<main class="inner"><div class="head"><h1>Chuyên đề</h1><a class="btn quiet" href="#/tien-bo">Tiến bộ</a></div>${pickSubject(shownSubjects(subject), subject, (id) => `#/chuyen-de?mon=${id}`)}
    <section><h2>${lost.length ? `Mất điểm nhiều nhất ở ${esc(topicName(subject, lost[0].id))}` : 'Điểm mất theo chuyên đề'}</h2>
      ${lost.length ? `<p class="hint">Tổng điểm mất trong ${RECENT_DAYS} ngày qua, gồm thi thử và luyện trong app.</p>${bars(lost.map((t) => ({
        name: topicName(subject, t.id), value: t.lost, detail: `${t.count} câu đã làm, đạt ${Math.round(((t.max - t.lost) / t.max) * 100)}% số điểm`,
        action: pickQuestions(own, { subject, topic: t.id }).length ? `<button class="btn text" data-topic="${esc(t.id)}">Luyện chuyên đề này</button>` : '',
      })), 'điểm')}` : `<p class="note">${byTopic.length ? 'Chưa mất điểm ở chuyên đề nào.' : 'Chưa có dữ liệu. Làm một đề trong app để thấy chuyên đề nào đang mất điểm.'}</p>`}</section>
    ${byPart.some((p) => p.lost) ? `<section><h2>Theo dạng câu</h2>${bars(byPart.map((p) => ({ name: PARTS[p.id] || '', value: p.lost, detail: `trên ${num(p.max)} điểm đã làm` })), 'điểm')}</section>` : ''}
    ${byLevel.length ? `<section><h2>${leaning === 0 ? 'Điểm mất theo độ khó' : leaning < 0 ? 'Phần lớn điểm mất ở câu cơ bản và 7+' : 'Phần lớn điểm mất ở câu 8+ và 9+'}</h2>
      <p class="hint">${!easyLost && !hardLost ? 'Chưa mất điểm ở mức nào.' : leaning === 0 ? 'Câu cơ bản và câu khó đang mất điểm ngang nhau. Hãy sửa câu cơ bản trước vì lấy lại nhanh hơn.' : leaning < 0 ? 'Đây là phần lấy lại nhanh nhất. Hãy sửa lỗi ở câu cơ bản trước khi luyện câu khó.' : 'Phần cơ bản đã khá chắc. Hãy luyện thêm câu 8+ và 9+.'}</p>
      ${bars(byLevel.map((l) => ({ name: LEVELS[l.id], value: l.lost, detail: `trên ${num(l.max)} điểm đã làm${l.count ? `, trung bình ${showTime(l.ms / l.count)} mỗi câu` : ''}` })), 'điểm')}</section>` : ''}
    ${tough.length ? `<section><div class="head"><h2>${tough.length} câu khó với riêng bạn</h2><button class="btn quiet" id="tough">Luyện ${Math.min(10, tough.length)} câu</button></div>
      <p class="hint">Lần làm gần nhất bị sai, chưa chắc hoặc lâu hơn gấp rưỡi dự kiến.</p>
      <ul class="list">${tough.slice(0, 8).map((a) => `<li><div><h3>${cardTitle({ question: questionOf.get(a.key) })}</h3><p>${[a.wrong ? `mất ${num(a.max - a.points)} điểm` : a.unsure ? 'đúng nhưng chưa chắc' : 'đúng nhưng chậm', a.ms ? `làm ${showTime(a.ms)}${a.expectedMs ? `, dự kiến ${showTime(a.expectedMs)}` : ''}` : ''].filter(Boolean).join(', ')}</p></div></li>`).join('')}</ul></section>` : ''}
    ${reasons.length ? `<section><h2>Theo lý do sai</h2>${bars(reasons, 'câu')}</section>` : ''}
    ${open.size ? `<section><h2>Câu sai đang ôn</h2><p>${[...open].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${esc(topicName(subject, t))}: ${n}`).join('. ')}.</p></section>` : ''}
    ${byTopic.length && untouched.length ? `<section><h2>Chưa luyện trong ${RECENT_DAYS} ngày</h2><p>${untouched.map((t) => esc(topicName(subject, t))).join('. ')}.</p></section>` : ''}
    ${history.length ? `<section><div class="head"><h2>Bài làm gần đây</h2><a class="btn quiet" href="#/lich-su?mon=${subject}">Xem toàn bộ lịch sử</a></div><table class="parts"><thead><tr><th>Ngày</th><th>Bài</th><th>Loại</th><th>Điểm</th></tr></thead><tbody>${history.slice(0, RECENT_WORK).map((a) => `<tr><td>${showDate(a.on)}</td><td><a href="#/ket-qua?id=${encodeURIComponent(a.id)}">${esc(a.title)}</a></td><td>${WORK_KINDS[a.kind] || ''}</td><td>${a.max || !a.waiting?.length ? num(outOfTen(a)) : 'Chờ đáp án'}</td></tr>`).join('')}</tbody></table></section>` : ''}
  </main>`;

  const drill = async (filter) => {
    if (run && !(await ask(`Bài "${run.title}" đang làm dở sẽ bị bỏ. Bắt đầu bài mới?`, 'Bắt đầu bài mới', true))) return;
    const context = { levels, personal: new Set(tough.map((a) => a.key)) };
    if (await startPractice(own, { subject, ...filter }, 10, context)) location.hash = '#/lam';
  };
  root.querySelectorAll('[data-topic]').forEach((b) => b.addEventListener('click', () => drill({ topic: b.dataset.topic })));
  root.querySelector('#tough')?.addEventListener('click', () => drill({ level: 'mine' }));
}
