// One square for each day until the exam, inked on the days something was done.
import { addDays, daysBetween } from './dates.js';

const MAX_PAST = 84;
const shade = (amount) => (amount >= 30 ? 3 : amount >= 10 ? 2 : 1);
let opened = false;     // the squares only roll in the first time the app is opened

export function dayGrid(days, today, examDate, freshInk) {
  const first = [...days.keys()].sort()[0] || today;
  const earliest = addDays(today, -MAX_PAST);
  const start = first < earliest ? earliest : first > today ? today : first;
  const count = daysBetween(start, examDate);
  if (count < 1) return '';
  const roll = !opened;
  opened = true;
  const squares = Array.from({ length: count }, (_, i) => {
    const on = addDays(start, i);
    const amount = days.get(on);
    const kind = amount ? `ink-${shade(amount)}` : on < today ? 'gone' : '';
    return `<i class="${kind}${on === today ? ` now${freshInk ? ' fresh' : ''}` : ''}"${roll ? ` style="--i:${i}"` : ''}></i>`;
  }).join('');
  return `<div class="squares${roll ? ' roll' : ''}" role="img" aria-label="Đã học ${days.size} ngày, còn ${Math.max(0, daysBetween(today, examDate))} ngày đến kỳ thi">${squares}</div>`;
}
