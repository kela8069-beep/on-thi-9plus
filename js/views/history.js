import { isChosen, subjectEntries } from '../chosen.js';
import * as db from '../db.js';
import { SUBJECTS } from '../exam-format.js';
import { localDate, addDays, showDate } from '../dates.js';
import { esc, num, openWork, options, pageHead, signed } from '../html.js';
import { icon } from '../icons.js';
import { askExamTime } from '../exam-time.js';
import { WORK_KINDS, byMonth, examScores, hasScore, minutesOf, pickRows, withTries } from '../history.js';
import { countedWork, getOff } from '../off.js';
import { isSolved } from '../pack.js';
import { getRun, startExam } from '../runs.js';
import { outOfTen } from '../scoring.js';

const PAGE = 30;

export async function historyView(root, params) {
  const [allPacks, saved, run, off] = await Promise.all([db.all('packs'), db.all('attempts'), getRun(), getOff()]);
  const attempts = countedWork(saved, off);
  const packs = new Map(allPacks.map((p) => [p.id, p]));
  const packId = params.get('de') || '';
  const subject = Object.hasOwn(SUBJECTS, params.get('mon') || '') ? params.get('mon') : '';
  const kind = Object.hasOwn(WORK_KINDS, params.get('loai') || '') ? params.get('loai') : '';
  const all = withTries(attempts);
  const rows = pickRows(packId || subject ? all : all.filter((r) => isChosen(r.attempt)), { subject, kind, packId });
  const today = localDate();
  const dayName = (on) => (on === today ? 'Hôm nay' : on === addDays(today, -1) ? 'Hôm qua' : showDate(on));

  const row = ({ attempt: a, no, change }) => {
    const pack = a.kind === 'practice' ? null : packs.get(a.packId);
    const minutes = minutesOf(a);
    const right = a.answers.filter((x) => x.points === x.max).length;
    const facts = [
      SUBJECTS[a.subject].name, WORK_KINDS[a.kind].toLowerCase(), a.answers.length ? `đúng trọn ${right}/${a.answers.length} câu` : '',
      a.waiting?.length ? `${a.waiting.length} câu chờ đáp án` : '', a.out ? `${a.out.length} câu không tính điểm` : '', minutes ? `${minutes} phút` : '', a.sample ? 'đề mẫu' : '',
    ].filter(Boolean).join(', ');
    const again = no > 1 ? `Lần ${no}${change === null ? '' : change === 0 ? ', bằng lần trước' : `, ${signed(change)} điểm so với lần trước`}.` : '';
    return `<li><strong class="mark-small${hasScore(a) ? '' : ' none'}">${hasScore(a) ? num(outOfTen(a)) : 'Chưa có điểm'}</strong>
      <div><h3><a href="#/ket-qua?id=${encodeURIComponent(a.id)}">${esc(a.title)}</a></h3><p>${dayName(a.on)}. ${facts}.${again ? ` <b>${again}</b>` : ''}</p></div>${icon('next')}
      ${pack && isSolved(pack, off) ? `<div class="row"><button class="btn quiet small" data-again="${esc(pack.id)}">Làm lại đề</button></div>` : ''}</li>`;
  };

  const title = packId ? packs.get(packId)?.title || rows[0]?.attempt.title : '';
  root.innerHTML = `<main class="inner">${pageHead('Lịch sử làm đề', [`#/luyen${subject ? `?mon=${subject}` : ''}`, 'Luyện đề'])}
    ${title ? `<p class="note">Các lần làm đề "${esc(title)}". <a href="#/lich-su">Xem tất cả</a></p>` : ''}
    ${openWork(run)}
    ${packId || !attempts.length ? '' : `<div class="filters">
      <label class="field">Môn<select id="subject"><option value="">Tất cả</option>${options(subjectEntries(subject), subject)}</select></label>
      <label class="field">Loại bài<select id="kind"><option value="">Tất cả</option>${options(Object.entries(WORK_KINDS), kind)}</select></label>
      <label class="field">Tìm theo tên<input type="search" id="find" placeholder="VD: Khánh Hòa" autocomplete="off"></label></div>`}
    <p class="hint" id="sum" aria-live="polite"></p><div id="works"></div></main>`;

  const $ = (s) => root.querySelector(s);
  let shown = PAGE;
  const draw = () => {
    const found = pickRows(rows, { text: $('#find')?.value });
    const scores = examScores(found);
    $('#sum').textContent = !found.length ? '' : `${found.length} bài đã làm.${scores ? ` ${scores.count} bài thi thử đủ đề, trung bình ${num(scores.average)}, cao nhất ${num(scores.best)}.` : ''}`;
    $('#works').innerHTML = found.length ? `${byMonth(found.slice(0, shown)).map(([month, list]) => `<section><h2>Tháng ${Number(month.slice(5))}/${month.slice(0, 4)}</h2><div class="panel"><ul class="list works">${list.map(row).join('')}</ul></div></section>`).join('')}
      ${found.length > shown ? `<div class="row"><button class="btn quiet" id="more">Xem thêm ${Math.min(PAGE, found.length - shown)} bài</button></div>` : ''}`
      : `<div class="blank"><h3>${attempts.length ? 'Không có bài nào khớp' : 'Chưa làm bài nào'}</h3><p>${attempts.length ? 'Đổi môn, loại bài hoặc tên cần tìm.' : 'Làm xong một đề là bài tự hiện ở đây, kèm điểm và từng câu đã chọn.'}</p>${attempts.length ? '' : '<div class="row"><a class="btn" href="#/luyen">Chọn đề để làm</a></div>'}</div>`;
  };
  draw();

  ['#subject', '#kind'].forEach((id) => $(id)?.addEventListener('change', () => { location.hash = `#/lich-su?mon=${$('#subject').value}&loai=${$('#kind').value}`; }));
  $('#find')?.addEventListener('input', () => { shown = PAGE; draw(); });
  $('#works').addEventListener('click', async (e) => {
    if (e.target.id === 'more') { shown += PAGE; draw(); return; }
    const pack = packs.get(e.target.dataset.again);
    const minutes = pack && await askExamTime(pack, await getRun());
    if (!minutes) return;
    await startExam(pack, minutes);
    location.hash = '#/lam';
  });
}
