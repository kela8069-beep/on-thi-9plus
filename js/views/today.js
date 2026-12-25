import * as db from '../db.js';
import { SUBJECTS, SUBJECT_IDS, topicName } from '../exam-format.js';
import { daysBetween, localDate, showDate } from '../dates.js';
import { ask, esc, num } from '../html.js';
import { getLevels, rateExam } from '../level.js';
import { averageScore, planToday } from '../stats.js';
import { getRun, startExam, startPractice, startSingle } from '../runs.js';
import { dailyQuestions, isDaily } from '../daily.js';
import { refreshNews, savedNews } from '../news.js';
import { paperRow } from './news.js';

export async function today(root) {
  const day = localDate();
  const [packs, attempts, cards, run, examDate, target, lastBackup, levels] = await Promise.all([
    db.all('packs'), db.all('attempts'), db.all('cards'), getRun(), db.getSetting('examDate'), db.getSetting('target'), db.getSetting('lastBackup'), getLevels(),
  ]);
  const { due, weak, exam } = planToday({ packs, attempts, cards, today: day, levels });
  const rated = exam && rateExam(exam, levels);
  const left = daysBetween(day, examDate);
  const daily = dailyQuestions(packs, attempts, day);

  const tasks = [];
  if (run) tasks.push(`<li><div><h3>${run.kind === 'exam' ? 'Bài thi đang làm dở' : 'Bài luyện đang làm dở'}</h3><p>${esc(SUBJECTS[run.subject].name)}: ${esc(run.title)}</p></div><a class="btn" href="#/lam">Làm tiếp</a></li>`);
  if (due.length) {
    const bySubject = SUBJECT_IDS.map((s) => [s, due.filter((c) => c.subject === s).length]).filter(([, n]) => n).map(([s, n]) => `${n} câu ${SUBJECTS[s].name}`);
    tasks.push(`<li><div><h3>Làm lại ${due.length} câu sai đến hạn</h3><p>${bySubject.join(', ')}</p></div><a class="btn" href="#/on-lai">Ôn ngay</a></li>`);
  }
  if (weak && !run) tasks.push(`<li><div><h3>Luyện ${esc(topicName(weak.subject, weak.id))}</h3><p>${SUBJECTS[weak.subject].name}, đã mất ${num(weak.lost)} điểm trong 60 ngày qua</p></div><button class="btn quiet" id="weak">Luyện ${Math.min(10, weak.available)} câu</button></li>`);
  if (exam && !run) tasks.push(`<li><div><h3>Thi thử ${SUBJECTS[exam.subject].name}</h3><p>${esc(exam.title)}${rated ? `, độ khó ${num(rated.score)}/10` : ''}</p></div><button class="btn quiet" id="exam">Vào thi</button></li>`);

  const empty = !packs.some((p) => !isDaily(p)) && !attempts.length && !cards.length;
  const reasonsMissing = cards.filter((c) => !c.reason && !c.mastered).length;
  const since = lastBackup || [...attempts.map((a) => a.on), ...cards.map((c) => c.createdOn)].sort()[0];
  const backupOld = since && daysBetween(since, day) >= 14;

  root.innerHTML = `
    <header class="cover">
      <div class="inner">
        <h1>${left > 0 ? `Còn ${left} ngày` : left === 0 ? 'Hôm nay thi' : 'Đã qua ngày thi'}</h1>
        <p>Thi tốt nghiệp ngày ${showDate(examDate)}. <a href="#/cai-dat">Sửa</a></p>
        <dl class="scores">${SUBJECT_IDS.map((s) => {
          const avg = averageScore(attempts, s);
          const gap = avg ? target - avg.value : 0;
          return `<div><dt>${SUBJECTS[s].name}</dt><dd>${avg ? `<strong>${num(avg.value)}</strong>` : ''}
            <span>${avg ? (gap > 0 ? `thiếu ${num(gap)} để đạt ${num(target)}` : `đã đạt mốc ${num(target)}`) : 'Chưa có điểm. Làm một đề đầy đủ để biết mức hiện tại'}</span></dd></div>`;
        }).join('')}</dl>
      </div>
    </header>
    <main class="inner">
      <h2>Hôm nay</h2>
      ${tasks.length ? `<ul class="tasks">${tasks.join('')}</ul>` : empty ? `
        <div class="blank"><h3>Bắt đầu từ bài gần nhất của bạn</h3>
          <p>Ghi điểm một đề giấy vừa làm, rồi chụp lại những câu sai. Từ ngày mai app sẽ nhắc bạn làm lại.</p>
          <div class="row"><a class="btn" href="#/them-loi">Thêm câu sai</a><a class="btn quiet" href="#/diem-giay">Ghi điểm đề giấy</a><a class="btn quiet" href="#/nhap-de">Nhập đề</a></div></div>`
        : '<div class="blank"><h3>Xong việc hôm nay</h3><p>Không có câu nào đến hạn. Bạn có thể luyện thêm một chuyên đề.</p><div class="row"><a class="btn quiet" href="#/luyen">Luyện đề</a></div></div>'}
      ${reasonsMissing ? `<p class="note">${reasonsMissing} câu sai chưa ghi lý do. <a href="#/loi-sai?ly-do=chua">Ghi lý do</a></p>` : ''}
      ${backupOld ? '<p class="note">Dữ liệu chỉ nằm trên máy này, đã hơn hai tuần chưa sao lưu. <a href="#/cai-dat">Sao lưu</a></p>' : ''}
      ${daily.length ? `<section><h2>Câu khó mỗi ngày</h2><ul class="list">${daily.map((d) => `<li><div><h3>${SUBJECTS[d.subject].name}: ${esc(topicName(d.subject, d.question.topic))}</h3><p>${d.question.id === day ? 'Câu hôm nay' : `Câu ngày ${showDate(d.question.id)}`}, mức ${d.question.level}${d.done ? '. Đã làm' : ''}</p></div><button class="btn quiet" data-daily="${d.subject}">${d.done ? 'Làm lại' : 'Làm'}</button></li>`).join('')}</ul></section>` : ''}
      <section id="news"></section>
    </main>`;

  root.querySelectorAll('[data-daily]').forEach((b) => b.addEventListener('click', async () => {
    const pick = daily.find((d) => d.subject === b.dataset.daily);
    if (run && !(await ask(`Bài "${run.title}" đang làm dở sẽ bị bỏ. Làm câu này?`, 'Làm câu này', true))) return;
    await startSingle(pick, `Câu khó ngày ${showDate(pick.question.id)}`);
    location.hash = '#/lam';
  }));

  const drawNews = (news) => {
    const newest = news.items.filter((i) => i.kind === 'trial').sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 4);
    root.querySelector('#news').innerHTML = newest.length ? `<div class="head"><h2>Đề mới trên mạng</h2><a class="btn text" href="#/de-moi">Xem tất cả</a></div><ul class="list">${newest.map(paperRow).join('')}</ul>` : '';
  };
  drawNews(await savedNews());
  refreshNews().then(drawNews).catch((e) => console.warn('New papers were not read:', e.message));

  root.querySelector('#weak')?.addEventListener('click', async () => {
    await startPractice(packs.filter((p) => !p.sample), { subject: weak.subject, topic: weak.id }, 10);
    location.hash = '#/lam';
  });
  root.querySelector('#exam')?.addEventListener('click', async () => { await startExam(exam); location.hash = '#/lam'; });
}
