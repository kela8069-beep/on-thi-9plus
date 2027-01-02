import * as db from '../db.js';
import { localDate, showDate } from '../dates.js';
import { mainIds } from '../chosen.js';
import { SUBJECTS, subjectNames } from '../exam-format.js';
import { getGone } from '../gone.js';
import { num, pageHead, signed } from '../html.js';
import { countUp } from '../effects.js';
import { effortOf } from '../effort.js';
import { coin } from '../effort-view.js';
import { lineChart } from '../line-chart.js';
import { getLevels } from '../level.js';
import { countedCards, countedWork, getOff } from '../off.js';
import { scoreDays, streakOf, studyDays, totalNow, workDays } from '../progress.js';
import { getStars } from '../star.js';
import { bindTips } from '../small-charts.js';
import { levelPanel, mistakesPanel, pacePanel } from './progress-charts.js';

// On a phone the table has no room for the year.
const rowDate = (on) => showDate(on).replace(/(\/\d{4})$/, '<span class="year">$1</span>');
const ROWS = 30;

export async function progress(root) {
  const today = localDate();
  const [saved, cards, target, off, levels, stars] = await Promise.all([db.all('attempts'), db.all('cards'), db.getSetting('target'), getOff(), getLevels(), getStars()]);
  const attempts = countedWork(saved, off);
  const subjects = mainIds();
  const outOf = subjects.length * 10;
  const days = scoreDays(attempts, subjects);
  const now = totalNow(days, today, subjects);
  const worked = [...cards, ...await getGone(cards)];
  const work = workDays(attempts, worked);
  const effort = effortOf({ attempts, cards: worked, stars, levels }).days;
  const streak = streakOf(studyDays(attempts, worked), today);
  const goal = target * subjects.length;
  const totals = days.filter((d) => d.total !== null);
  const gap = now.total === null ? 0 : goal - now.total;

  root.innerHTML = `<main class="inner">${pageHead('Tiến bộ', ['#/', 'Hôm nay'])}
    <section class="panel">${now.total === null ? `<div><h3>Chưa tính được tổng /${outOf}</h3><p>Cần ít nhất một đề đầy đủ của mỗi môn. Còn thiếu: ${subjectNames(now.missing)}. Điểm đề giấy cũng được tính.</p>
        <div class="row"><a class="btn" href="#/luyen?mon=${now.missing[0]}">Làm đề ${SUBJECTS[now.missing[0]].name}</a><a class="btn quiet" href="#/diem-giay?mon=${now.missing[0]}">Ghi điểm đề giấy</a></div></div>`
      : `<p class="total"><strong id="total">${num(now.total)}</strong>/${outOf}</p>
        <p>${now.change === null ? 'Đây là tổng đầu tiên của bạn. Làm thêm đề để thấy mức thay đổi.' : `${now.change === 0 ? 'Không đổi' : `${now.change > 0 ? 'Tăng' : 'Giảm'} ${num(Math.abs(now.change))} điểm`} ${now.since ? `từ ngày ${showDate(now.since)}` : 'trong 7 ngày qua'}.`} ${gap > 0 ? `Còn thiếu ${num(gap)} điểm để đạt mục tiêu ${num(goal)}.` : `Đã đạt mục tiêu ${num(goal)}.`}</p>`}
      <p class="hint">Mỗi môn lấy trung bình 5 đề đầy đủ gần nhất, nên một đề quá dễ hoặc quá khó ít làm lệch kết quả. Đề đặt nhiều hơn giờ chuẩn không được tính. Tổng gồm ${subjectNames(subjects)}, <a href="#/cai-dat">chọn môn khác</a>.</p>
      ${totals.length > 1 ? '<div id="chart"></div>' : ''}</section>
    ${levelPanel(attempts, subjects, today, levels)}
    ${pacePanel(attempts, subjects, today)}
    ${mistakesPanel(countedCards(cards, off), subjects)}
    ${days.length ? `<section class="panel"><h2>Điểm theo ngày</h2><div class="scroll"><table class="parts days"><thead><tr><th>Ngày</th>${subjects.map((s) => `<th>${SUBJECTS[s].name}</th>`).join('')}<th>Tổng</th><th>Thay đổi</th></tr></thead>
      <tbody>${days.slice(-ROWS).reverse().map((d) => `<tr><td>${rowDate(d.on)}</td>${subjects.map((s) => `<td>${d.scores[s] === null ? '' : num(d.scores[s])}</td>`).join('')}<td><b>${d.total === null ? '' : num(d.total)}</b></td><td>${d.change === null ? '' : signed(d.change)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
    <section class="panel"><h2>Việc đã làm mỗi ngày</h2>${work.length ? `<p class="hint">${streak ? `Đã học ${streak} ngày liên tiếp. ` : ''}Ở trang Hôm nay, ô càng sáng là ngày đó làm càng nhiều câu. Cột Ôn lại là số câu sai đã làm lại đúng. Hiệu quả trên thang 1000, gồm số câu và chất lượng của các câu đó.</p><div class="scroll"><table class="parts days"><thead><tr><th>Ngày</th><th>Số câu</th><th>Đạt</th><th>Ôn lại</th><th>Hiệu quả</th></tr></thead>
      <tbody>${work.slice(0, ROWS).map((d) => `<tr><td>${d.on === today ? 'Hôm nay' : rowDate(d.on)}</td><td>${d.questions || ''}</td><td>${d.rate === null ? '' : `${d.rate}%`}</td><td>${d.reviews ? `${d.right}/${d.reviews}` : ''}</td><td>${effort.has(d.on) ? coin(effort.get(d.on).score) : ''}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="hint">Chưa có dữ liệu. Làm vài câu trong app thì ngày đó sẽ hiện ở đây.</p>'}</section></main>`;

  root.querySelectorAll('.plot').forEach(bindTips);
  if (now.total !== null) requestAnimationFrame(() => countUp(root.querySelector('#total'), now.total));
  if (totals.length > 1) {
    return lineChart(root.querySelector('#chart'), {
      points: totals.map((d) => ({ on: d.on, value: d.total, note: subjects.map((s) => `${SUBJECTS[s].name} ${num(d.scores[s])}`).join(', ') })),
      goal, top: outOf, unit: `/${outOf}`, label: `Tổng điểm từ ${num(totals[0].total)} ngày ${showDate(totals[0].on)} đến ${num(now.total)} ngày ${showDate(totals.at(-1).on)}. Số liệu từng ngày ở bảng bên dưới.`,
    });
  }
}
