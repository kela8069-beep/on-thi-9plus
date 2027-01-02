// The effort score of today on the first page, with the days before it.
import { addDays, showDate } from '../dates.js';
import { HALF, POINTS, TOP, gradeOf, judge } from '../effort.js';
import { coin } from '../effort-view.js';

const DAYS = 7;
const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const weekday = (on) => WEEKDAYS[new Date(`${on}T00:00:00Z`).getUTCDay()];

const half = (id, name, points, text) => `<li class="${id}"><div class="bar"><div class="label"><span>${name}</span><strong>${points}/${HALF}</strong></div><div class="track"><i style="width:${(points / HALF) * 100}%"></i></div><small>${text}</small></div></li>`;

// The latest days as columns of two parts, on one scale that ends at the highest score.
const column = (d, today) => {
  const tip = d.count ? `<b>${d.score} điểm</b> ${showDate(d.on)}<br>Số lượng ${d.amount}, chất lượng ${d.value}<br>${d.count} câu` : `<b>Không học</b> ${showDate(d.on)}`;
  return `<div data-tip="${tip}"><span>${d.value ? `<i class="worth" style="height:${(d.value / TOP) * 100}%"></i>` : ''}${d.amount ? `<i class="amount" style="height:${(d.amount / TOP) * 100}%"></i>` : ''}</span><small>${d.on === today ? '<b>Nay</b>' : weekday(d.on)}</small></div>`;
};

// effort: see effortOf. Nothing while the app has no work of the last days to show.
export function effortPanel(effort, today) {
  const week = Array.from({ length: DAYS }, (_, i) => { const on = addDays(today, i - DAYS + 1); return effort.days.get(on) || { on, amount: 0, value: 0, score: 0, count: 0, strong: 0 }; });
  const now = week[DAYS - 1];
  const before = week.slice(0, -1).filter((d) => d.count);
  if (!now.count && !before.length) return '';
  const usual = before.length ? Math.round(before.reduce((sum, d) => sum + d.score, 0) / before.length) : null;
  const beside = usual === null ? '' : !now.count ? `Các ngày học gần đây được trung bình ${usual} điểm.` : now.score >= usual * 1.1 ? `Cao hơn mức trung bình ${usual} của các ngày trước.` : now.score <= usual * 0.9 ? `Trung bình các ngày trước là ${usual}.` : `Ngang mức trung bình ${usual} của các ngày trước.`;
  return `<section class="panel plot effort"><h2>Hiệu quả hôm nay</h2>
    <p class="figure-xp">${coin(now.score)}<span>/${TOP}</span>${now.count ? `<b>${gradeOf(now.score)}</b>` : ''}</p>
    <p>${[now.count ? judge(now) : 'Hôm nay chưa làm câu nào.', beside].filter(Boolean).join(' ')}</p>
    <ul class="bars">${half('amount', 'Số lượng', now.amount, `${now.count} câu đã làm và ôn lại`)}${half('worth', 'Chất lượng', now.value, `${now.strong} câu khó, dạng hay sai hoặc dạng mới`)}</ul>
    ${before.length ? `<div class="weekly" role="img" aria-label="Điểm hiệu quả ${DAYS} ngày qua: ${week.map((d) => `${showDate(d.on)} ${d.score}`).join('; ')}">${week.map((d) => column(d, today)).join('')}</div>
    <p class="keys"><span><i class="amount"></i>Số lượng</span><span><i class="worth"></i>Chất lượng</span></p>` : ''}
    <details class="answer"><summary>Cách tính điểm</summary><div class="how-xp">
      <p>Mỗi câu làm thật được ${POINTS.amount} điểm số lượng. Câu khó (8+, 9+ hoặc có sao), dạng hay sai và dạng mới đều được thêm ${POINTS.strong} đến ${POINTS.strong + POINTS.extra} điểm chất lượng, câu còn lại thêm ${POINTS.easy} đến ${POINTS.usual}.</p>
      <p>Làm sai vẫn được nửa phần chất lượng. Một dạng đã đúng nhiều lần liền thì mỗi câu sau được ít dần. Mỗi phần tối đa ${HALF} điểm một ngày.</p>
      <p>Điểm này chỉ đo một ngày học, không tính vào điểm thi.</p></div></details></section>`;
}

// For the line with the number of questions done today
export const effortNote = (effort, today) => { const d = effort.days.get(today); return d ? `<a class="xp-link" href="#/tien-bo">${coin(d.score)}<span>/${TOP}</span></a>` : ''; };
