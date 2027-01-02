// On the first screen: the exam to do next in each subject, and the topic to practise.
import * as db from '../db.js';
import { daysBetween } from '../dates.js';
import { SUBJECTS, topicName } from '../exam-format.js';
import { beginExam } from '../begin-exam.js';
import { esc, num, toast } from '../html.js';
import { chip } from '../icons.js';
import { LEVELS, ratingName } from '../level.js';
import { countedPacks } from '../off.js';
import { runPage } from '../open-runs.js';
import { rankFor } from '../rank.js';
import { startPractice } from '../runs.js';
import { storeList, takeExam } from '../store.js';
import { suggest } from '../suggest.js';

const QUESTIONS = { drill: 10, mixed: 20 };
const ABOUT_EQUAL = 0.15;       // two exams this close count as equally hard
const WEAK = 6.5;               // below this score a topic helps more than the next exam
const picked = new Map();       // subject -> the exam the user went on to with "Đề khác", until the app is closed

const daysAgo = (n) => (n <= 0 ? 'hôm nay' : n === 1 ? 'hôm qua' : `${n} ngày trước`);

// What the last score means for the next exam. Says only what is true of the exam that is offered.
function reason({ next: { rate }, last, wanted, isFinal, isNew, weak, hasHarder }, { today }) {
  if (isFinal && rate !== null && ratingName(rate) === '8+') return 'Sát ngày thi nên làm đề ngang đề thật.';
  if (!last) return isNew ? 'Đề đầu tiên của môn này, để app biết sức của bạn.' : 'Làm đúng giờ chuẩn để app biết sức của bạn.';
  const got = `Đề làm ${daysAgo(daysBetween(last.on, today))}${last.isRated ? ` (mức ${ratingName(last.rate)})` : ''} được ${num(last.score)}`;
  if (rate === null || !last.isRated) return `${got}.`;
  const more = Math.round((rate - last.rate) * 10) / 10;
  if (wanted - last.rate > ABOUT_EQUAL && !hasHarder) return `${got}. Chưa có đề khó hơn để làm tiếp.`;
  if (last.score < WEAK && more >= 0) return `${got}.${weak ? ' Nên luyện chuyên đề trước khi làm đề này.' : ''}`;
  return `${got}. Đề này ${Math.abs(more) <= ABOUT_EQUAL ? 'khó tương đương' : more > 0 ? 'khó hơn một chút để lên dần' : 'dễ hơn cho vừa sức'}.`;
}

// data: { packs, attempts, cards, off, stars, levels, today, target, examDate, subjects, open, store }. attempts, cards, off: see off.js. open: ids of the exams being done. store: the list of the exam store as it was last seen.
// Gives what starts them, for the plan of the day: exam(subject, button) the exam of a subject, practise(subject, topic, count, level) a set of questions.
export function nextExams(box, data) {
  const { attempts, cards, off, stars, levels, today, subjects } = data;
  let { packs, store } = data;
  let isLooking = !store.length;      // on a new device nothing is known about the store until its list arrives
  let list = [];
  const at = (subject) => list.find((s) => s.subject === subject);

  const row = (s, i) => {
    const { name } = SUBJECTS[s.subject];
    const { next } = s;
    if (!next && isLooking) return `<li data-subject="${s.subject}">${chip(s.subject)}<div><h3>${name}</h3><p>Đang xem trong Kho đề…</p></div></li>`;
    const level = next && next.rate !== null ? `, mức ${ratingName(next.rate)}` : '';
    const what = next ? `<p class="what">${esc(next.title)}</p><p>${reason(s, data)}${next.entry ? ` Đề này ở <a href="#/kho-de?mon=${s.subject}">Kho đề</a>, nặng ${num(Math.max(0.1, Math.round(next.entry.bytes / 1e5) / 10))} MB.` : ''}</p>`
      : s.unsolved ? `<p>Có ${s.unsolved} đề đang chờ đáp án. Điền đáp án xong là làm được.</p>`
      : `<p>Chưa có đề ${name} mới để làm. Tìm ở <a href="#/de-moi?mon=${s.subject}">Đề mới</a>, tải về rồi nhập vào app.</p>`;
    const forWhom = `<span class="sr">, ${name}</span>`;
    const act = next ? `<button class="btn small${i ? ' quiet' : ''}" data-do="exam">${next.entry ? 'Tải đề' : 'Vào thi'}${forWhom}</button>${s.choices.length > 1 ? `<button class="btn text small" data-do="other">Đề khác${forWhom}</button>` : ''}`
      : `${s.mixed ? `<button class="btn quiet small" data-do="mixed">Luyện ${Math.min(QUESTIONS.mixed, s.mixed.available)} câu${forWhom}</button>` : ''}
        ${s.unsolved ? `<a class="btn ${s.mixed ? 'text' : 'quiet'} small" href="#/luyen?mon=${s.subject}">Điền đáp án</a>` : `<a class="btn ${s.mixed ? 'text' : 'quiet'} small" href="#/nhap-de?mon=${s.subject}">Nhập đề</a>`}`;
    return `<li data-subject="${s.subject}">${chip(s.subject)}<div><h3>${name}${level}</h3>${what}<div class="row">${act}</div>
      ${s.weak ? `<div class="drill"><p><b>${esc(topicName(s.subject, s.weak.id))}</b>Nên luyện, mức ${LEVELS[s.weak.level].toLowerCase()}</p><button class="btn quiet small" data-do="drill">Luyện ${Math.min(QUESTIONS.drill, s.weak.available)} câu</button></div>` : ''}</div></li>`;
  };

  function draw() {
    list = suggest({ ...data, packs, store, picked });
    const counts = subjects.map((id) => [id, at(id).recent]);
    const about = [
      subjects.length > 1 && counts.some(([, n]) => n) && `Hai tuần qua: ${counts.map(([id, n]) => `${SUBJECTS[id].name} ${n} đề`).join(', ')}.`,
      `${subjects.length > 1 ? 'Môn làm ít hoặc còn xa mục tiêu xếp trước. ' : ''}Đề sau khó hơn sức hiện tại một chút, điểm lên thì đề khó dần lên.`,
    ].filter(Boolean).join(' ');
    box.innerHTML = `<h2>Đề nên làm</h2><p class="hint">${about}</p><ul class="tasks suggested">${list.map(row).join('')}</ul>`;
  }
  draw();

  async function practise(subject, topic, count, near) {
    const { next } = at(subject);
    const rank = rankFor(subject, { attempts, cards, stars, levels, today });
    const id = await startPractice(countedPacks(packs.filter((p) => !p.sample && p.id !== next?.id), off), { subject, topic }, count, { levels, rank, near });
    if (id) location.hash = runPage(id); else toast('Không còn câu phù hợp để luyện.', true);
  }

  const go = {
    drill: ({ subject, weak }) => practise(subject, weak.id, QUESTIONS.drill, weak.level),
    mixed: ({ subject, mixed }) => practise(subject, '', QUESTIONS.mixed, mixed.level),
    other({ subject, choices, next }) {
      picked.set(subject, choices[(choices.indexOf(next) + 1) % choices.length].id);
      draw();
      box.querySelector(`[data-subject=${subject}] [data-do=other]`)?.focus();
    },
    async exam({ subject, next }, button) {
      let { pack } = next;
      if (!pack) {
        button.disabled = true;
        button.textContent = 'Đang tải…';
        try { await takeExam(next.entry); } catch (error) {
          console.warn(`${next.id} was not added:`, error);
          toast('Chưa tải được đề. Kiểm tra mạng rồi thử lại.', true);
          draw();
          return;
        }
        pack = await db.get('packs', next.id);
        packs = [...packs, pack];
        picked.set(subject, pack.id);
        if (!box.isConnected) return;
        draw();
      }
      await beginExam(pack);
    },
  };
  box.addEventListener('click', (e) => {
    const button = e.target.closest('[data-do]');
    if (button) go[button.dataset.do](at(button.closest('li').dataset.subject), button);
  });

  async function look() {
    let newest = store;
    try { newest = await storeList(); } catch (error) { console.warn('The exam store was not read:', error.message); }
    if (!isLooking && JSON.stringify(newest) === JSON.stringify(store)) return;
    store = newest;       // the page may not be on screen yet, so this does not ask whether it is
    isLooking = false;
    draw();
  }
  look();
  return { practise, async exam(subject, button) { if (at(subject)?.next) await go.exam(at(subject), button); else toast(`Chưa có đề ${SUBJECTS[subject].name} mới để làm.`, true); } };
}
