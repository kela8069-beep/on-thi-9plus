import { isChosen, subjectEntries } from '../chosen.js';
import * as db from '../db.js';
import { REASONS, SUBJECTS, topicName } from '../exam-format.js';
import { daysBetween, localDate } from '../dates.js';
import { ask, esc, options, toast, typeset } from '../html.js';
import { cardBack, cardFront, cardTitle, hasReason, isWaiting, saidLine, wrongAnswers, wrongOf } from '../card.js';
import { LEVELS, getLevels, levelOf } from '../level.js';
import { bindLevelFields, levelField } from '../level-field.js';
import { rankCards, reviewQueue } from '../review-queue.js';
import { dueDay } from '../schedule.js';
import { bindStars, getStars, starButton } from '../star.js';

const PAGE = 30;
const VIEWS = { chua: 'Chưa ghi lý do', da: 'Đã ghi', het: 'Tất cả' };

export async function mistakes(root, params, refresh) {
  const day = localDate();
  const [allCards, levels, attempts, examDate, limit, stars] = await Promise.all([db.all('cards'), getLevels(), db.all('attempts'), db.getSetting('examDate'), db.getSetting('dailyLimit'), getStars()]);
  const level = params.get('kho') || '';
  const levelOfCard = (c) => (c.question ? levelOf(c.question, levels[c.id]) : c.level) || null;
  const subject = SUBJECTS[params.get('mon')] ? params.get('mon') : '';
  const cards = allCards.filter((c) => isChosen(c) || c.subject === subject);
  const reason = params.get('ly-do') || '';
  const status = params.get('tt') || 'dang-on';
  const inFilter = cards.filter((c) => (!subject || c.subject === subject)
    && (!level || (level === 'sao' ? stars.has(c.id) : String(levelOfCard(c)) === level))
    && (status === 'tat-ca' || (status === 'da-thuoc' ? c.mastered : status === 'thieu' ? isWaiting(c) : !c.mastered)));
  // Questions still without a reason come first. Writing one down moves the question to the other list.
  const inView = { chua: inFilter.filter((c) => !hasReason(c)), da: inFilter.filter(hasReason), het: inFilter };
  const view = Object.hasOwn(VIEWS, params.get('xem') || '') ? params.get('xem') : reason ? 'da' : status === 'dang-on' && inView.chua.length ? 'chua' : 'het';
  const here = new URLSearchParams([['mon', subject], ['ly-do', view === 'chua' ? '' : reason], ['kho', level], ['tt', status === 'dang-on' ? '' : status], ['xem', view]].filter(([, v]) => v));
  const linkTo = (id) => { const to = new URLSearchParams(here); to.set('xem', id); if (id !== view) to.delete('ly-do'); return `#/loi-sai?${to}`; };
  const found = wrongAnswers(attempts);
  // By the day they come back, and on the same day the hardest for this user first.
  const rank = rankCards({ cards, attempts, stars, levels, today: day });
  const shown = inView[view].filter((c) => !reason || view === 'chua' || c.reason === reason)
    .map((c) => ({ c, on: c.dueOn && c.dueOn < day ? day : c.dueOn || '9999', score: rank(c).score }))
    .sort((a, b) => a.on.localeCompare(b.on) || b.score - a.score).map(({ c }) => c);
  const due = reviewQueue({ cards: cards.filter(isChosen), attempts, today: day, examDate, limit, stars, levels }).now.length;
  const waiting = cards.filter(isWaiting).length;

  const when = (c) => {
    const on = dueDay(c, day, examDate);
    if (!on) return 'Đã thuộc';
    const n = daysBetween(day, on);
    return n <= 0 ? 'Đến hạn' : n === 1 ? 'Ngày mai' : `Sau ${n} ngày`;
  };

  root.innerHTML = `<main class="inner">
    <div class="head"><h1>Sổ lỗi sai</h1><div class="row">${due ? `<a class="btn" href="#/on-lai">Ôn ${due} câu hôm nay</a>` : ''}<a class="btn quiet" href="#/them-loi${subject ? `?mon=${subject}` : ''}">Thêm câu sai</a></div></div>
    ${cards.length ? `<nav class="tabs" aria-label="Lý do sai">${Object.entries(VIEWS).map(([id, name]) => `<a href="${esc(linkTo(id))}"${id === view ? ' aria-current="true"' : ''}>${name} (${inView[id].length})</a>`).join('')}</nav>
    <form id="filter" class="filters"><input type="hidden" name="xem" value="${view}">
      <label class="field">Môn<select name="mon"><option value="">Tất cả</option>${options(subjectEntries(subject), subject)}</select></label>
      ${view === 'chua' ? '' : `<label class="field">Lý do<select name="ly-do"><option value="">Tất cả</option>${options(Object.entries(REASONS), reason)}</select></label>`}
      <label class="field">Độ khó<select name="kho"><option value="">Tất cả</option>${options([['sao', 'Có sao'], ...Object.entries(LEVELS)], level)}</select></label>
      <label class="field">Trạng thái<select name="tt">${options([['dang-on', 'Đang ôn'], ['da-thuoc', 'Đã thuộc'], ['thieu', 'Chưa có đáp án'], ['tat-ca', 'Tất cả']], status)}</select></label></form>` : ''}
    ${waiting ? `<div class="note waiting"><p>${waiting} câu bạn thêm chưa có đáp án. Mở câu, bấm Sửa để điền.</p>${status === 'thieu' ? '' : `<a class="btn quiet small" href="#/loi-sai?tt=thieu&xem=het${subject ? `&mon=${subject}` : ''}">Xem các câu này</a>`}</div>` : ''}
    <div id="cards"></div>
    ${cards.length ? '' : '<div class="blank"><h3>Sổ đang trống</h3><p>Câu sai trong app tự vào đây. Câu sai trên đề giấy thì chụp ảnh, hoặc chọn file Word, PDF rồi thêm vào.</p></div>'}
  </main>`;

  bindLevelFields(root);
  bindStars(root, stars);
  let visible = PAGE;
  const list = root.querySelector('#cards');
  const draw = () => {
    if (!shown.length) { list.innerHTML = cards.length ? `<p class="note">${view === 'chua' && !inView.chua.length ? 'Không còn câu nào chưa ghi lý do.' : 'Không có câu nào khớp bộ lọc.'}</p>` : ''; return; }
    list.innerHTML = shown.slice(0, visible).map((c) => `<details class="qa"><summary><b>${SUBJECTS[c.subject].name}</b>
      <span>${cardTitle(c)}<small>${esc(topicName(c.subject, c.topic))}<br>${levelOfCard(c) ? `${LEVELS[levelOfCard(c)]}. ` : ''}${c.reason ? esc(REASONS[c.reason] || '') : hasReason(c) ? 'Đã ghi chú' : 'Chưa ghi lý do'}${isWaiting(c) ? '. Chưa có đáp án' : ''}</small></span><em>${when(c)}</em>${starButton(c.id, stars.has(c.id))}</summary>
      <div class="body" data-card="${esc(c.id)}"></div></details>`).join('')
      + (shown.length > visible ? `<button class="btn quiet" id="more">Xem thêm ${Math.min(PAGE, shown.length - visible)} câu</button>` : '');
    typeset(list);
    list.querySelector('#more')?.addEventListener('click', () => { visible += PAGE; draw(); });
    // Filled on opening, so a long list of photos stays light.
    list.querySelectorAll('details').forEach((d) => d.addEventListener('toggle', () => {
      const body = d.querySelector('.body');
      if (!d.open || body.innerHTML) return;
      const card = shown.find((c) => c.id === body.dataset.card);
      const wrong = wrongOf(card, found);
      body.innerHTML = `${cardFront(card)}${saidLine(card, wrong)}<details class="answer"><summary>Xem đáp án</summary>${cardBack(card, wrong)}</details>${card.question ? levelField(card.id, card.question, levels[card.id]) : ''}
        <div class="row"><a class="btn quiet" href="#/them-loi?id=${encodeURIComponent(card.id)}&ve=${encodeURIComponent(here)}">${hasReason(card) ? 'Sửa' : 'Ghi lý do'}</a><button class="btn text" data-remove>Xóa</button></div>`;
      typeset(body);
      body.querySelector('[data-remove]').addEventListener('click', async () => {
        if (!(await ask('Xóa câu này khỏi sổ lỗi sai?', 'Xóa câu', true))) return;
        await db.remove('cards', card.id);
        toast('Đã xóa câu này khỏi sổ lỗi sai.');
        refresh();
      });
    }));
  };
  draw();

  root.querySelector('#filter')?.addEventListener('change', (e) => {
    location.hash = `#/loi-sai?${new URLSearchParams([...new FormData(e.currentTarget)].filter(([, v]) => v))}`;
  });
}
