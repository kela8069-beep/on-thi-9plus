// "Vào thi", on every page: asks for the time and opens the exam. One that is open already can go on instead.
import { askExamTime } from './exam-time.js';
import { choose } from './html.js';
import { aboutRun } from './open-box.js';
import { dropRun, isUntouched, openRuns, runPage } from './open-runs.js';
import { startExam } from './runs.js';

export async function beginExam(pack) {
  const open = (await openRuns()).find((r) => r.kind === 'exam' && r.packId === pack.id);
  if (open && !open.items.every(isUntouched)) {
    const way = await choose('Đề này đang làm dở', [['on', 'Làm tiếp', `${aboutRun(open)}.`], ['anew', 'Làm lại từ đầu', 'Các câu đã làm trong bài dở sẽ mất.']]);
    if (way === 'on') location.hash = runPage(open.id);
    if (way !== 'anew') return;
  }
  const minutes = await askExamTime(pack);
  if (!minutes) return;
  if (open) await dropRun(open.id);
  location.hash = runPage(await startExam(pack, minutes));
}
