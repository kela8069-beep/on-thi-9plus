import * as db from '../db.js';
import { chosenIds, isChosen, isChosenByUser, mainIds, schoolIds } from '../chosen.js';
import { SUBJECTS, subjectNames, topicName } from '../exam-format.js';
import { addDays, daysBetween, localDate, showDate } from '../dates.js';
import { ask, esc, num } from '../html.js';
import { chip, icon } from '../icons.js';
import { aboutUnfinished } from '../unfinished.js';
import { askExamTime } from '../exam-time.js';
import { LEVELS, getLevels, rateExam } from '../level.js';
import { rankFor } from '../rank.js';
import { getStars } from '../star.js';
import { averageScore, planToday } from '../stats.js';
import { hasReason } from '../card.js';
import { reviewQueue } from '../review-queue.js';
import { dayGrid } from '../day-grid.js';
import { dial, spark } from '../small-charts.js';
import { scoreDays, streakOf, studyDays, totalNow } from '../progress.js';
import { getRun, startExam, startPractice, startSingle } from '../runs.js';
import { dailyQuestions, isDaily } from '../daily.js';
import { placeList, refreshNews, savedNews, unseenPapers } from '../news.js';
import { byInterest, joinCopies } from '../paper-source.js';
import { paperRow } from './news.js';

export async function today(root) {
  const day = localDate();
  const [allPacks, allAttempts, allCards, run, examDate, target, lastBackup, levels, limit, reminder, inkedOn, stars] = await Promise.all([
    db.all('packs'), db.all('attempts'), db.all('cards'), getRun(), db.getSetting('examDate'), db.getSetting('target'), db.getSetting('lastBackup'), getLevels(), db.getSetting('dailyLimit'), db.getSetting('reminder'), db.getSetting('inkedOn'), getStars(),
  ]);
  const [packs, attempts, cards] = [allPacks, allAttempts, allCards].map((list) => list.filter(isChosen));
  const subjects = mainIds();
  const { now: due, later, done, final } = reviewQueue({ cards, attempts, today: day, examDate, limit, stars, levels });
  const { weak, exam } = planToday({ packs, attempts, today: day, levels });
  const scored = scoreDays(attempts, subjects);
  const sum = totalNow(scored, day, subjects);
  const trend = scored.filter((d) => d.total !== null).slice(-20).map((d) => d.total);
  const moved = sum.change ? `${sum.change > 0 ? 'Tăng' : 'Giảm'} ${num(Math.abs(sum.change))} ${sum.since ? `từ ${showDate(sum.since)}` : 'trong 7 ngày'}` : '';
  const rated = exam && rateExam(exam, levels);
  const left = daysBetween(day, examDate);
  const daily = dailyQuestions(packs, attempts, day);
  const studied = studyDays(allAttempts, allCards);
  const streak = streakOf(studied, day);
  const doneToday = studied.get(day) || 0;
  const freshInk = doneToday > 0 && inkedOn !== day;     // the first look at today's square after studying
  if (freshInk) await db.setSetting('inkedOn', day);
  const streakText = doneToday ? `<b>${streak} ngày học liên tiếp.</b> Hôm nay đã làm ${doneToday} câu.`
    : streak ? `<b>${streak} ngày học liên tiếp.</b> Học hôm nay để giữ chuỗi.` : 'Mỗi ô là một ngày. Làm xong một bài hoặc ôn một câu để tô ô hôm nay.';

  const tasks = [];
  const adding = await aboutUnfinished();
  const line = (name, title, text, action) => `<li>${chip(name)}<div><h3>${title}</h3><p>${text}</p></div>${action}</li>`;
  if (adding) tasks.push(line('file', 'Đề đang nhập dở', `${esc(adding.name)}${adding.count > 1 ? ` và ${adding.count - 1} file nữa` : ''}`, '<a class="btn quiet small" href="#/nhap-de">Nhập tiếp</a>'));
  if (run) tasks.push(line('play', run.kind === 'exam' ? 'Bài thi đang làm dở' : 'Bài luyện đang làm dở', `${esc(SUBJECTS[run.subject].name)}: ${esc(run.title)}`, '<a class="btn small" href="#/lam">Làm tiếp</a>'));
  if (due.length) {
    const bySubject = chosenIds().map((s) => [s, due.filter((c) => c.subject === s).length]).filter(([, n]) => n).map(([s, n]) => `${n} câu ${SUBJECTS[s].name}`);
    tasks.push(line('again', `Làm lại ${due.length} câu sai hôm nay`, `${bySubject.join(', ')}${later.length ? `. Còn ${later.length} câu để các ngày sau` : ''}${final ? '. Lượt ôn cuối trước ngày thi, gồm cả câu đã thuộc' : ''}`, '<a class="btn small" href="#/on-lai">Ôn ngay</a>'));
  } else if (later.length) {
    tasks.push(line('check', 'Đã ôn đủ phần hôm nay', `Đã làm lại ${done} câu. Còn ${later.length} câu để các ngày sau`, '<a class="btn quiet small" href="#/on-lai?them=1">Ôn thêm</a>'));
  }
  if (weak && !run) tasks.push(line(weak.subject, `Luyện ${esc(topicName(weak.subject, weak.id))}`, `${SUBJECTS[weak.subject].name}, đã mất ${num(weak.lost)} điểm trong 60 ngày qua`, `<button class="btn quiet small" id="weak">Luyện ${Math.min(10, weak.available)} câu</button>`));
  if (exam && !run) tasks.push(line('timer', `Thi thử ${SUBJECTS[exam.subject].name}`, `${esc(exam.title)}${rated ? `, mức ${rated.name}` : ''}`, '<button class="btn quiet small" id="exam">Vào thi</button>'));

  const empty = !allPacks.some((p) => !isDaily(p)) && !allAttempts.length && !allCards.length;
  const reasonsMissing = cards.filter((c) => !hasReason(c) && !c.mastered).length;
  const since = lastBackup || [...allAttempts.map((a) => a.on), ...allCards.map((c) => c.createdOn)].sort()[0];
  const backupOld = since && daysBetween(since, day) >= 14;
  // Small things that keep the app useful, after the work of the day.
  const extras = [];
  if (reasonsMissing) extras.push(line('pencil', `${reasonsMissing} câu sai chưa ghi lý do`, 'Ghi rồi thì lần sau dễ tránh lỗi cũ', '<a class="btn quiet small" href="#/loi-sai?xem=chua">Ghi lý do</a>'));
  if (!isChosenByUser()) extras.push(line('gear', 'Chọn môn bạn học', `App đang hiện môn ${subjectNames(subjects)}. Có thêm Lý và các môn chỉ ôn giữa kì, cuối kì`, '<a class="btn quiet small" href="#/cai-dat">Chọn</a>'));
  if (cards.length && !reminder && left > 1) extras.push(line('bell', 'Đặt giờ nhắc ôn', 'Bạn chưa đặt nhắc ôn mỗi ngày', '<a class="btn quiet small" href="#/cai-dat">Đặt giờ</a>'));
  if (backupOld) extras.push(line('save', 'Sao lưu dữ liệu', 'Dữ liệu chỉ nằm trên máy này, đã hơn hai tuần chưa sao lưu', '<a class="btn quiet small" href="#/cai-dat">Sao lưu</a>'));
  const work = [...tasks, ...extras];

  root.innerHTML = `<main class="home">
    <header class="cover">
      <h1>${left > 0 ? `Còn <b>${left}</b> ngày` : left === 0 ? 'Hôm nay thi' : 'Đã qua ngày thi'}</h1>
      <p>Thi tốt nghiệp ngày ${showDate(examDate)}. <a href="#/cai-dat">Sửa</a></p>
      ${left > 0 ? `${dayGrid(studied, day, examDate, freshInk)}<p class="streak">${icon('flame')}<span>${streakText}</span></p>` : ''}
    </header>
    <section class="panel gauges" aria-label="Điểm trung bình từng môn"><p class="hint">Điểm trung bình, mục tiêu ${num(target)} mỗi môn</p>
      <dl class="scores n${subjects.length}" style="--n:${subjects.length}">${subjects.map((s) => {
        const avg = averageScore(attempts, s);
        const gap = avg ? target - avg.value : 0;
        return `<div><dt>${SUBJECTS[s].name}</dt><dd>${dial(s, avg ? avg.value : null, target)}<small>${avg ? (gap > 0 ? `thiếu ${num(gap)}` : 'đã đạt') : 'Chưa có điểm'}</small></dd></div>`;
      }).join('')}</dl>
      <a class="sum" href="#/tien-bo"><span>${sum.total === null ? `Để tính tổng /${subjects.length * 10} của ${subjectNames(subjects)}, cần thêm một đề đầy đủ môn ${subjectNames(sum.missing)}.`
        : `Tổng <b>${num(sum.total)}</b>/${subjects.length * 10}${moved ? `<small>${moved}</small>` : ''}`}</span>${spark(trend)}${icon('next')}<span class="sr">Xem tiến bộ</span></a>
    </section>
    <div class="todo">
      <div id="fresh" role="status"></div>
      <section class="panel"><h2>Hôm nay</h2>
        ${tasks.length ? '' : empty ? `<h3>Bắt đầu từ bài gần nhất của bạn</h3>
          <p>Chấm một đề giấy vừa làm, rồi chụp lại những câu sai. Từ ngày mai app sẽ nhắc bạn làm lại.</p>
          <div class="row"><a class="btn" href="#/them-loi">Thêm câu sai</a><a class="btn quiet" href="#/cham-bai">Chấm bài làm giấy</a><a class="btn quiet" href="#/nhap-de">Nhập đề</a></div>`
        : '<h3>Xong việc hôm nay</h3><p>Không còn câu nào đến hạn. Bạn có thể luyện thêm một chuyên đề.</p><div class="row"><a class="btn quiet" href="#/luyen">Luyện đề</a></div>'}
        ${work.length ? `<ul class="tasks">${work.join('')}</ul>` : ''}</section>
      ${schoolIds().length ? `<section class="panel" id="school"><h2>Ôn giữa kì, cuối kì</h2><ul class="tasks">${schoolIds().map((s) => {
        const avg = averageScore(attempts, s);
        const exams = packs.filter((p) => p.subject === s).length;
        return line(s, SUBJECTS[s].name, `${avg ? `Trung bình ${num(avg.value)} điểm, ${avg.count} đề gần nhất` : exams ? `${exams} đề, chưa có điểm` : 'Chưa có đề'}`, `<a class="btn quiet small" href="#/${exams ? 'luyen' : 'nhap-de'}?mon=${s}">${exams ? 'Luyện đề' : 'Nhập đề'}</a>`);
      }).join('')}</ul></section>` : ''}
    </div>
    <div class="side">
      ${daily.length ? `<section class="panel"><h2>Câu khó mỗi ngày</h2><ul class="tasks">${daily.map((d) => line(d.subject, `${SUBJECTS[d.subject].name}: ${esc(topicName(d.subject, d.question.topic))}`,
        `${d.question.id === day ? 'Câu hôm nay' : `Câu ngày ${showDate(d.question.id)}`}, mức ${LEVELS[d.question.level]}${d.done ? '. Đã làm' : ''}`,
        `<button class="btn quiet small" data-daily="${d.subject}">${d.done ? 'Làm lại' : 'Làm'}</button>`)).join('')}</ul></section>` : ''}
      <section class="panel" id="news" hidden></section>
    </div>
  </main>`;

  root.querySelectorAll('[data-daily]').forEach((b) => b.addEventListener('click', async () => {
    const pick = daily.find((d) => d.subject === b.dataset.daily);
    if (run && !(await ask(`Bài "${run.title}" đang làm dở sẽ bị bỏ. Làm câu này?`, 'Làm câu này', true))) return;
    await startSingle(pick, `Câu khó ngày ${showDate(pick.question.id)}`);
    location.hash = '#/lam';
  }));

  const drawNews = async (news) => {
    const fresh = await unseenPapers(news);
    const count = subjects.map((s) => [s, fresh.filter((i) => i.subject === s).length]).filter(([, n]) => n);
    const notable = fresh.filter((i) => i.trusted || i.hosts.length > 1).sort(byInterest).slice(0, 3);
    root.querySelector('#fresh').innerHTML = count.length ? `<p class="note"><b>Có ${fresh.length} đề mới.</b> ${count.map(([s, n]) => `<a href="#/de-moi?mon=${s}">${SUBJECTS[s].name}: ${n}</a>`).join(', ')}${notable.length ? `<br>Đáng chú ý: ${notable.map((i) => `<a href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">${esc(i.title)}</a>`).join('; ')}` : ''}</p>` : '';
    const urls = new Set(fresh.map((i) => i.url));
    const since = addDays(localDate(), -14);
    const exams = joinCopies(news.items.filter((i) => isChosen(i) && !i.older), await placeList());
    const newest = [...exams.filter((i) => i.date >= since).sort(byInterest), ...exams.filter((i) => i.date < since)].slice(0, 5);
    root.querySelector('#news').hidden = !newest.length;
    root.querySelector('#news').innerHTML = newest.length ? `<div class="head"><h2>Đề mới trên mạng</h2><a class="btn text" href="#/de-moi">Xem tất cả</a></div><ul class="list">${newest.map((i) => paperRow(i, urls.has(i.url))).join('')}</ul>` : '';
  };
  await drawNews(await savedNews());
  refreshNews().then(drawNews).catch((e) => console.warn('New papers were not read:', e.message));

  root.querySelector('#weak')?.addEventListener('click', async () => {
    const rank = rankFor(weak.subject, { attempts, cards, stars, levels, today: day });
    await startPractice(packs.filter((p) => !p.sample), { subject: weak.subject, topic: weak.id }, 10, { levels, rank });
    location.hash = '#/lam';
  });
  root.querySelector('#exam')?.addEventListener('click', async () => {
    const minutes = await askExamTime(exam, null);
    if (!minutes) return;
    await startExam(exam, minutes);
    location.hash = '#/lam';
  });
}
