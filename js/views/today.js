import * as db from '../db.js';
import { chosenIds, isChosen, isChosenByUser, mainIds, schoolIds } from '../chosen.js';
import { SUBJECTS, subjectNames, topicName } from '../exam-format.js';
import { nextExams } from './next-exams.js';
import { addDays, daysBetween, localDate, showDate } from '../dates.js';
import { getGone } from '../gone.js';
import { esc, num } from '../html.js';
import { chip, icon } from '../icons.js';
import { dayPlan } from '../day-plan.js';
import { effortOf } from '../effort.js';
import { showBanner } from '../open-box.js';
import { openRuns } from '../open-runs.js';
import { aboutUnfinished } from '../unfinished.js';
import { getLevels } from '../level.js';
import { countedCards, countedWork, getOff } from '../off.js';
import { getStars } from '../star.js';
import { averageScore } from '../stats.js';
import { hasReason } from '../card.js';
import { reviewQueue } from '../review-queue.js';
import { ALL_TOPICS } from '../runs.js';
import { dayGrid } from '../day-grid.js';
import { bindTips, dial, spark } from '../small-charts.js';
import { scoreDays, streakOf, studyDays, totalNow } from '../progress.js';

import { isDaily } from '../daily.js';
import { savedStoreList } from '../store.js';
import { placeList, refreshNews, savedNews, unseenPapers } from '../news.js';
import { byInterest, joinCopies } from '../paper-source.js';
import { paperRow } from './news.js';
import { effortNote, effortPanel } from './effort-panel.js';
import { planLines, planReason, tomorrowPanel } from './plan-panel.js';
import { lossPanel, scorePanel, sharePanel } from './home-charts.js';

export async function today(root) {
  const day = localDate();
  const [allPacks, saved, allCards, open, examDate, target, lastBackup, levels, limit, reminder, inkedOn, stars, off, store] = await Promise.all([
    db.all('packs'), db.all('attempts'), db.all('cards'), openRuns(), db.getSetting('examDate'), db.getSetting('target'), db.getSetting('lastBackup'), getLevels(), db.getSetting('dailyLimit'), db.getSetting('reminder'), db.getSetting('inkedOn'), getStars(), getOff(), savedStoreList(),
  ]);
  const allAttempts = countedWork(saved, off);
  const [packs, attempts, cards] = [allPacks, allAttempts, countedCards(allCards, off)].map((list) => list.filter(isChosen));
  const subjects = mainIds();
  const gone = await getGone(allCards);
  const worked = [...allCards, ...gone];
  const { now: due, later, done, final } = reviewQueue({ cards, gone: gone.filter(isChosen), attempts, today: day, examDate, limit, stars, levels });
  const scored = scoreDays(attempts, subjects);
  const sum = totalNow(scored, day, subjects);
  const trend = scored.filter((d) => d.total !== null).slice(-20).map((d) => d.total);
  const moved = sum.change ? `${sum.change > 0 ? 'Tăng' : 'Giảm'} ${num(Math.abs(sum.change))} ${sum.since ? `từ ${showDate(sum.since)}` : 'trong 7 ngày'}` : '';
  const left = daysBetween(day, examDate);
  const studied = studyDays(allAttempts, worked);
  const effort = effortOf({ attempts: allAttempts, cards: worked, stars, levels });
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

  if (due.length) {
    const bySubject = chosenIds().map((s) => [s, due.filter((c) => c.subject === s).length]).filter(([, n]) => n).map(([s, n]) => `${n} câu ${SUBJECTS[s].name}`);
    tasks.push(line('again', `Làm lại ${due.length} câu sai hôm nay`, `${bySubject.join(', ')}${later.length ? `. Còn ${later.length} câu để các ngày sau` : ''}${final ? '. Lượt ôn cuối trước ngày thi, gồm cả câu đã thuộc' : ''}`, '<a class="btn small" href="#/on-lai">Ôn ngay</a>'));
  } else if (later.length) {
    tasks.push(line('check', 'Đã ôn đủ phần hôm nay', `Đã làm lại ${done} câu. Còn ${later.length} câu để các ngày sau`, '<a class="btn quiet small" href="#/on-lai?them=1">Ôn thêm</a>'));
  }

  const empty = !allPacks.some((p) => !isDaily(p)) && !allAttempts.length && !allCards.length;
  // The plan of a day takes an exam that was started before that day as done, so beginning one does not change it.
  const planFor = (on) => dayPlan({ on, subjects, packs, attempts, cards, gone: gone.filter(isChosen), off, stars, levels, store, target, examDate, limit, effort,
    open: open.filter((r) => r.packId && localDate(new Date(r.startedAt)) < on).map((r) => r.packId) });
  const plan = empty || left < 1 ? { items: [] } : planFor(day);
  const begun = ({ kind, subject, topic }) => open.find((r) => r.subject === subject && localDate(new Date(r.startedAt)) === day && (kind === 'exam' ? r.packId : r.title === (topic ? topicName(subject, topic) : ALL_TOPICS)));
  tasks.push(...planLines(plan, line, begun));
  const tomorrow = effort.days.has(day) && left > 1 ? tomorrowPanel(planFor(addDays(day, 1))) : '';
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
    <header class="cover"><div id="resume"></div>
      <h1>${left > 0 ? `Còn <b>${left}</b> ngày` : left === 0 ? 'Hôm nay thi' : 'Đã qua ngày thi'}</h1>
      <p>Thi tốt nghiệp ngày ${showDate(examDate)}. <a href="#/cai-dat">Sửa</a></p>
      ${left > 0 ? `${dayGrid(studied, day, examDate, freshInk)}<p class="streak">${icon('flame')}<span>${streakText}</span>${effortNote(effort, day)}</p>` : ''}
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
      <section class="panel now"><h2>Hôm nay</h2>${planReason(plan) ? `<p class="hint">${planReason(plan)}</p>` : ''}
        ${tasks.length ? '' : empty ? `<h3>Bắt đầu từ bài gần nhất của bạn</h3>
          <p>Chấm một đề giấy vừa làm, rồi chụp lại những câu sai. Từ ngày mai app sẽ nhắc bạn làm lại.</p>
          <div class="row"><a class="btn" href="#/them-loi">Thêm câu sai</a><a class="btn quiet" href="#/cham-bai">Chấm bài làm giấy</a><a class="btn quiet" href="#/nhap-de">Nhập đề</a></div>`
        : '<h3>Không còn câu sai nào đến hạn</h3><p>Làm tiếp một đề ở mục bên dưới.</p>'}
        ${work.length ? `<ul class="tasks">${work.join('')}</ul>` : ''}</section>
      <section class="panel" id="next"></section>
      ${lossPanel(attempts, subjects, day)}
      ${schoolIds().length ? `<section class="panel" id="school"><h2>Ôn giữa kì, cuối kì</h2><ul class="tasks">${schoolIds().map((s) => {
        const avg = averageScore(attempts, s);
        const exams = packs.filter((p) => p.subject === s).length;
        return line(s, SUBJECTS[s].name, `${avg ? `Trung bình ${num(avg.value)} điểm, ${avg.count} đề gần nhất` : exams ? `${exams} đề, chưa có điểm` : 'Chưa có đề'}`, `<a class="btn quiet small" href="#/${exams ? 'luyen' : 'nhap-de'}?mon=${s}">${exams ? 'Luyện đề' : 'Nhập đề'}</a>`);
      }).join('')}</ul></section>` : ''}
    </div>
    <div class="side">
      ${effortPanel(effort, day)}
      ${tomorrow}
      ${scorePanel(attempts, subjects, target)}
      ${sharePanel(allAttempts, worked, subjects, schoolIds(), day)}
      <section class="panel" id="news" hidden></section>
    </div>
  </main>`;

  root.querySelectorAll('.plot').forEach(bindTips);
  const next = nextExams(root.querySelector('#next'), { packs, attempts, cards: [...cards, ...gone], off, stars, levels, today: day, target, examDate, subjects, open: open.filter((r) => r.packId).map((r) => r.packId), store });

  root.querySelectorAll('[data-plan]').forEach((button) => button.addEventListener('click', async () => {
    const { kind, subject, topic = '', level, count, done } = plan.items[button.dataset.plan];
    const name = button.textContent;
    if (kind === 'exam') await next.exam(subject, button); else await next.practise(subject, topic, count - done, level);
    Object.assign(button, { disabled: false, textContent: name });      // an exam from the store says there that it is on its way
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
  return showBanner(root.querySelector('#resume'));
}
