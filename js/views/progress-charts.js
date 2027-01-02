// What stands on the page Tiến bộ beside the scores: the share of the points won at each level, the time for a question, and the mistakes put right.
// Each one gives its panel as HTML, or nothing while there is too little to show.
import { PARTS, SUBJECTS } from '../exam-format.js';
import { num } from '../html.js';
import { mistakesOf, paceOf, shareByLevel } from '../insights.js';
import { LEVELS, LEVEL_IDS, showTime } from '../level.js';
import { STEPS } from '../schedule.js';
import { RECENT_DAYS } from '../stats.js';

export function levelPanel(attempts, subjects, today, levels) {
  const rows = subjects.map((s) => ({ s, shares: shareByLevel(attempts, s, today, levels) })).filter((r) => r.shares.some((x) => x.max));
  if (!rows.length) return '';
  return `<section class="panel plot"><h2>Tỉ lệ điểm đạt theo độ khó</h2>
    <p class="hint">Tính trên các câu đã làm trong ${RECENT_DAYS} ngày qua. Muốn đạt 9 thì cột ${LEVELS[1]} và ${LEVELS[2]} phải gần 100%.</p>
    <table class="parts by-level"><thead><tr><th>Môn</th>${LEVEL_IDS.map((l) => `<th>${LEVELS[l]}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(({ s, shares }) => `<tr><td>${SUBJECTS[s].name}</td>${shares.map((x) => (x.share === null ? '<td><small>chưa có</small></td>'
        : `<td data-tip="<b>${SUBJECTS[s].name}, câu ${LEVELS[x.id]}</b><br>Đạt ${num(x.max - x.lost)} trên ${num(x.max)} điểm"><b>${x.share}%</b><div class="track"><i style="width:${x.share}%"></i></div></td>`)).join('')}</tr>`).join('')}</tbody></table></section>`;
}

const NEAR = 0.1;     // this close to the expected time counts as on time
const aboutPace = ({ ms, expectedMs }) => {
  const off = ms / expectedMs - 1;
  return Math.abs(off) < NEAR ? 'đúng nhịp' : `${off > 0 ? 'chậm' : 'nhanh'} hơn ${Math.round(Math.abs(off) * 100)}%`;
};

export function pacePanel(attempts, subjects, today) {
  const rows = subjects.map((s) => ({ s, ...paceOf(attempts, s, today) })).filter((r) => r.count);
  if (!rows.length) return '';
  const top = Math.max(...rows.flatMap((r) => [r.ms, r.expectedMs]));
  const at = (ms) => `${((ms / top) * 100).toFixed(1)}%`;
  return `<section class="panel"><h2>Thời gian mỗi câu</h2>
    <p class="hint">Trung bình ${RECENT_DAYS} ngày qua. Vạch đứng là thời gian dự kiến, tính theo độ khó của chính các câu đó.</p>
    <ul class="bars">${rows.map((r) => `<li class="${r.s}"><div class="bar"><div class="label"><span>${SUBJECTS[r.s].name}</span><strong>${showTime(r.ms)}</strong></div>
      <div class="pace"><div class="track"><i style="width:${at(r.ms)}"></i></div><i class="due" style="left:${at(r.expectedMs)}"></i></div>
      <small>Dự kiến ${showTime(r.expectedMs)}, ${aboutPace(r)}.${r.slowest && r.slowest.ms / r.slowest.expectedMs - 1 >= NEAR ? ` Chậm nhất ở câu ${PARTS[r.slowest.part]}: ${showTime(r.slowest.ms)}, dự kiến ${showTime(r.slowest.expectedMs)}.` : ''}</small></div></li>`).join('')}</ul></section>`;
}

const STATES = [['learned', 'Đã thuộc'], ['better', 'Lần gần nhất đúng'], ['left', 'Chưa sửa được']];
export function mistakesPanel(cards, subjects) {
  const rows = subjects.map((s) => ({ s, ...mistakesOf(cards, s) })).filter((r) => r.all);
  if (!rows.length) return '';
  const fixed = rows.reduce((sum, r) => sum + r.learned + r.better, 0);
  const all = rows.reduce((sum, r) => sum + r.all, 0);
  return `<section class="panel"><h2>${fixed ? `Đã sửa được ${num(fixed)} trên ${num(all)} câu sai` : `${num(all)} câu sai chưa làm lại đúng lần nào`}</h2>
    <p class="hint">Sửa được là lần làm lại gần nhất đã đúng. Đúng ${STEPS.length} lần liền thì thành câu đã thuộc.</p>
    <p class="keys">${STATES.map(([id, name]) => `<span><i class="${id}"></i>${name}</span>`).join('')}</p>
    <ul class="bars">${rows.map((r) => `<li><div class="bar"><div class="label"><span>${SUBJECTS[r.s].name}</span><strong>${num(r.learned + r.better)}/${num(r.all)}</strong></div>
      <div class="stacked">${STATES.filter(([id]) => r[id]).map(([id]) => `<i class="${id}" style="flex-grow:${r[id]}"></i>`).join('')}</div>
      <small>${STATES.filter(([id]) => r[id]).map(([id, name]) => `${name.toLowerCase()} ${num(r[id])}`).join(', ').replace(/^./, (c) => c.toUpperCase())}</small></div></li>`).join('')}</ul></section>`;
}
