// The sets that are not handed in yet, as the user sees them: a banner on the first page, a list where exams are chosen.
import * as db from './db.js';
import { addDays, localDate, showDate } from './dates.js';
import { SUBJECTS } from './exam-format.js';
import { ask, esc, toast } from './html.js';
import { chip, icon } from './icons.js';
import { dropRun, followOpenRuns, isUntouched, openRuns, runPage, tellOpenRuns, whereDone } from './open-runs.js';

const doneIn = (run) => run.items.filter((i) => !isUntouched(i)).length;
// How far it is, and the time that is left.
export function aboutRun(run) {
  const done = doneIn(run);
  const minutes = Math.ceil((run.left ?? run.minutes * 60000) / 60000);
  return [done ? `Đã làm ${done}/${run.items.length} câu` : `Chưa làm câu nào trong ${run.items.length} câu`, !run.minutes ? '' : minutes > 1 ? `còn ${minutes} phút` : 'còn chưa tới 1 phút'].filter(Boolean).join(', ');
}

// isHere(run): whether this device has its exams. A set can arrive before them.
function banner([run, ...others], isHere) {
  if (!run) return '';
  const where = whereDone(run);
  const head = where ? `Bài đang làm trên ${where}` : run.kind === 'exam' ? 'Bài thi đang làm dở' : 'Bài luyện đang làm dở';
  const inside = (action) => `<span class="resume-text"><small>${head}</small><b>${esc(run.title)}</b><span>${SUBJECTS[run.subject].name}. ${aboutRun(run)}</span></span>${action}<i style="--done:${doneIn(run) / run.items.length}"></i>`;
  return `${isHere(run) ? `<a class="resume" href="${runPage(run.id)}">${inside(`<span class="btn">${icon('play')}Làm tiếp</span>`)}</a>` : `<div class="resume">${inside('<span class="wait">Đề đang tải về máy này</span>')}</div>`}
    ${others.length ? `<p class="resume-more"><a href="#/luyen?mon=${others[0].subject}">Còn ${others.length} bài khác đang làm dở</a></p>` : ''}`;
}

// The day it was worked on last, when that was not today.
function lastDay(at) {
  const on = localDate(new Date(at));
  return on === localDate() ? '' : on === addDays(localDate(), -1) ? ', làm hôm qua' : `, làm ngày ${showDate(on)}`;
}
const row = (run, isHere) => `<li>${chip('play')}<div><h3>${esc(run.title)}</h3><p>${SUBJECTS[run.subject].name}. ${aboutRun(run)}${whereDone(run) ? `, trên ${whereDone(run)}` : ''}${lastDay(run.at)}.</p></div>
  <div class="row">${isHere(run) ? `<a class="btn small" href="${runPage(run.id)}">Làm tiếp</a>` : '<small>Đề đang tải về</small>'}<button class="btn text small" data-drop-run="${esc(run.id)}">Bỏ</button></div></li>`;
const list = (runs, isHere) => (runs.length ? `<section class="panel"><h2>${runs.length > 1 ? `${runs.length} bài đang làm dở` : 'Bài đang làm dở'}</h2><ul class="tasks open-runs">${runs.map((r) => row(r, isHere)).join('')}</ul></section>` : '');

// Fills the box and keeps it up to date with the user's other devices. Gives the function that ends this.
async function keep(box, draw) {
  const show = async () => {
    const [runs, ids] = await Promise.all([openRuns(), db.keys('packs')]);
    const exams = new Set(ids);
    box.innerHTML = draw(runs, (run) => run.items.every((i) => typeof i.question !== 'string' || exams.has(i.packId)));
  };
  await show();
  return followOpenRuns(show);
}
export const showBanner = (box) => keep(box, banner);
export function showOpenRuns(box) {
  box.addEventListener('click', async (e) => {
    const id = e.target.closest('[data-drop-run]')?.dataset.dropRun;
    const run = id && (await openRuns()).find((r) => r.id === id);
    if (!run || !(await ask(`Bỏ bài "${run.title}"? ${doneIn(run) ? 'Các câu đã làm trong bài này sẽ mất, không tính điểm.' : 'Bài này chưa làm câu nào.'}`, 'Bỏ bài', true))) return;
    await dropRun(id);
    tellOpenRuns([id]);
    toast('Đã bỏ bài này.');
  });
  return keep(box, list);
}
