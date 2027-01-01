// The charts of the first page: how the scores move, how the work is shared out between the subjects, and where the points go.
// Each one gives its panel as HTML, or nothing while there is too little to show.
import { showDate } from '../dates.js';
import { PARTS, SUBJECTS, subjectNames, topicName } from '../exam-format.js';
import { esc, num } from '../html.js';
import { icon } from '../icons.js';
import { WORK_DAYS, biggestLosses, changeOf, lastScores, workBySubject } from '../insights.js';
import { columns, donut } from '../small-charts.js';
import { RECENT_DAYS } from '../stats.js';

const aboutChange = (change, count) => {
  if (!change) return count ? 'mới có 1 đề' : 'chưa có đề';
  const way = change.value > 0 ? `tăng ${num(change.value)}` : change.value < 0 ? `giảm ${num(-change.value)}` : 'không đổi';
  return `<b>${way}</b><br>${num(change.before)} → ${num(change.now)}`;
};

// The latest whole exams of every subject on one scale, so the subjects can be compared.
export function scorePanel(attempts, subjects, goal) {
  const rows = subjects.map((s) => ({ s, scores: lastScores(attempts, s) }));
  if (!rows.some((r) => r.scores.length > 1)) return '';
  const most = Math.max(...rows.map((r) => r.scores.length));
  return `<section class="panel plot rising"><div class="head"><h2>Tiến bộ từng môn</h2><a class="btn text small" href="#/tien-bo">Xem thêm</a></div>
    <p class="hint">Điểm ${most} đề đầy đủ gần nhất, mới nhất ở bên phải. Vạch đứt là mục tiêu ${num(goal)}.</p>
    <dl class="scores" style="--n:${subjects.length}">${rows.map(({ s, scores }) => {
      const change = changeOf(scores);
      const marks = scores.map((x) => ({ value: x.value, tip: `<b>${num(x.value)} điểm</b> ${showDate(x.on)}<br>${esc(x.title)}` }));
      return `<div><dt>${SUBJECTS[s].name}</dt><dd>${columns(s, marks, { goal, recent: change?.size || 1, label: `${SUBJECTS[s].name}: ${scores.map((x) => num(x.value)).join('; ') || 'chưa có đề'}` })}<small>${aboutChange(change, scores.length)}</small></dd></div>`;
    }).join('')}</dl>
    ${rows.some((r) => r.scores.length > 3) ? '<p class="hint">Cột đậm là các đề gần nhất, so với cùng số đề ngay trước đó.</p>' : ''}</section>`;
}

// others: the subjects for the tests at school, together in one part.
export function sharePanel(attempts, cards, subjects, others, today) {
  const work = workBySubject(attempts, cards, subjects, today).map((w) => ({ id: w.subject, name: SUBJECTS[w.subject].name, value: w.count }));
  const more = workBySubject(attempts, cards, others, today).reduce((sum, w) => sum + w.count, 0);
  const all = [...work, ...(more ? [{ id: 'other', name: 'Môn khác', value: more }] : [])];
  const total = all.reduce((sum, w) => sum + w.value, 0);
  if (!total || all.length < 2) return '';
  const share = (w) => `${Math.round((w.value / total) * 100)}%`;
  const byValue = (a, b) => b.value - a.value;
  const [most, least] = [[...all].sort(byValue)[0], [...work].sort(byValue).pop()];
  const none = work.filter((w) => !w.value).map((w) => w.id);
  const finding = none.length ? `Chưa học ${subjectNames(none)}` : most.value === least.value ? 'Các môn được học đều nhau' : `Học ${most.id === 'other' ? 'môn khác' : most.name} nhiều nhất, ${least.name} ít nhất`;
  return `<section class="panel plot"><h2>${finding}</h2><p class="hint">Số câu đã làm và ôn lại trong ${WORK_DAYS} ngày qua.</p>
    <div class="ring-row">${donut(all.map((w) => ({ id: w.id, value: w.value, tip: `<b>${w.name}</b> ${num(w.value)} câu, ${share(w)}` })), `<b>${num(total)}</b>câu`, all.map((w) => `${w.name} ${share(w)}`).join(', '))}
      <ul class="legend">${all.map((w) => `<li class="${w.id}">${w.id === 'other' ? '<i></i>' : icon(w.id)}<span>${w.name}</span><b>${num(w.value)}</b><small>${share(w)}</small></li>`).join('')}</ul></div></section>`;
}

export function lossPanel(attempts, subjects, today) {
  const { topics, total, part } = biggestLosses(attempts, subjects, today);
  if (!topics.length) return '';
  return `<section class="panel losses"><h2>Điểm đang mất ở đâu</h2>
    <p class="hint">${RECENT_DAYS} ngày qua mất ${num(total)} điểm${part ? `, nhiều nhất ở câu ${PARTS[part]}` : ''}. Bấm vào một chuyên đề để xem và luyện.</p>
    <ul class="bars">${topics.map((t) => `<li class="${t.subject}"><a class="bar" href="#/chuyen-de?mon=${t.subject}"><div class="label"><span>${icon(t.subject)}${esc(topicName(t.subject, t.id))}</span><strong>${num(t.lost)} điểm</strong></div>
      <div class="track"><i style="width:${(t.lost / topics[0].lost) * 100}%"></i></div><small>${SUBJECTS[t.subject].name}, đạt ${Math.round((1 - t.lost / t.max) * 100)}% số điểm của ${t.count} câu đã làm</small></a></li>`).join('')}</ul></section>`;
}
