// The plan of a day on the first page: its lines among the tasks of today, and a panel of its own for tomorrow.
import { daysBetween, showDate } from '../dates.js';
import { coin } from '../effort-view.js';
import { SUBJECTS, topicName } from '../exam-format.js';
import { esc, num } from '../html.js';
import { chip } from '../icons.js';
import { LEVELS } from '../level.js';
import { runPage } from '../open-runs.js';

const inFives = (minutes) => Math.max(5, Math.round(minutes / 5) * 5);
function timeText(minutes) {
  const all = inFives(minutes);
  const hours = Math.floor(all / 60);
  return [hours && `${hours} giờ`, all % 60 && `${all % 60} phút`].filter(Boolean).join(' ');
}
const isDone = (item) => item.done >= item.count;

// Why the plan looks like this. isAhead: it is the one for tomorrow.
function reason({ need, last, on, items }, isAhead) {
  if (!last || !items.length) return '';
  const day = isAhead ? 'Ngày mai' : 'Hôm nay';
  const gap = daysBetween(last.on, on);
  if (need === 'again') return `${day} bắt đầu nhẹ để lấy lại nhịp sau ${gap - 1} ngày nghỉ.`;
  const before = `${isAhead ? 'Hôm nay' : gap === 1 ? 'Hôm qua' : `Ngày ${showDate(last.on)}`} được ${last.score} điểm hiệu quả`;
  const has = (kind) => items.some((i) => i.kind === kind);
  return {
    rest: `${before}, đã học rất nhiều. ${day} nhẹ hơn, tập trung vào câu sai và dạng còn yếu.`,
    quality: `${before}, phần lớn là câu dễ hoặc dạng đã quen. ${day} ưu tiên ${has('drill') ? 'dạng hay sai' : 'câu khó hơn'}.`,
    amount: `${before}, số câu còn ít. ${day} làm ${has('exam') ? 'thêm một đề đầy đủ' : 'nhiều câu hơn'}.`,
    keep: `${before}, đủ cả số lượng và chất lượng. ${day} giữ nhịp này.`,
  }[need];
}

const ABOUT = {
  review: (i) => ({ icon: 'again', title: `Ôn lại ${i.count} câu sai`, text: '' }),
  exam: (i) => ({ icon: i.subject, title: `Làm một đề ${SUBJECTS[i.subject].name}`, text: 'Đề ở mục Đề nên làm', act: 'Làm đề', end: `Đã làm một đề ${SUBJECTS[i.subject].name}`, got: i.score === null ? '' : `Được ${num(i.score)} điểm` }),
  drill: (i) => ({ icon: i.subject, title: `Luyện ${i.count} câu ${esc(topicName(i.subject, i.topic))}`, text: `${SUBJECTS[i.subject].name}, dạng hay sai, mức ${LEVELS[i.level].toLowerCase()}`, act: 'Luyện', end: `Đã luyện ${esc(topicName(i.subject, i.topic))}`, got: `${SUBJECTS[i.subject].name}, ${i.done} câu` }),
  mixed: (i) => ({ icon: i.subject, title: `Luyện ${i.count} câu ${SUBJECTS[i.subject].name}`, text: `Nhiều chuyên đề, mức ${LEVELS[i.level].toLowerCase()}`, act: 'Luyện', end: `Đã luyện ${i.done} câu ${SUBJECTS[i.subject].name}`, got: '' }),
};

// For the panel of today, where the mistakes have a line already. line(icon, title, text, action) makes one. A button carries the place of its item in data-plan.
// begun(item): the unfinished set that was started for it.
export const planLines = ({ items }, line, begun) => items.map((i, at) => {
  if (i.kind === 'review') return '';
  const { icon, title, text, act, end, got } = ABOUT[i.kind](i);
  if (isDone(i)) return line('check', end, got, '');
  const run = begun(i);
  return line(icon, title, `${text}, khoảng ${timeText(i.minutes)}${i.done ? `. Đã làm ${i.done}/${i.count} câu` : ''}`,
    run ? `<a class="btn quiet small" href="${runPage(run.id)}">Làm tiếp</a>` : `<button class="btn quiet small" data-plan="${at}">${act}</button>`);
}).filter(Boolean);

export const planReason = (plan) => (plan.items.length && plan.items.every(isDone) ? 'Đã xong lịch hôm nay.' : reason(plan, false));

export function tomorrowPanel(plan) {
  if (!plan.items.length) return '';
  const points = Math.round(plan.items.reduce((sum, i) => sum + i.points, 0) / 10) * 10;
  return `<section class="panel plan"><h2>Lịch học ngày mai</h2><p class="hint">${reason(plan, true)}</p>
    <ul class="tasks">${plan.items.map((i) => { const { icon, title, text } = ABOUT[i.kind](i); return `<li>${chip(icon)}<div><h3>${title}</h3><p>${[text, `khoảng ${timeText(i.minutes)}`].filter(Boolean).join(', ').replace(/^k/, 'K')}</p></div></li>`; }).join('')}</ul>
    <p class="gain">${coin(points)}<span>Điểm ước tính khi làm hết, mất khoảng ${timeText(plan.items.reduce((sum, i) => sum + inFives(i.minutes), 0))}</span></p></section>`;
}
