import { isChosen, subjectEntries } from '../chosen.js';
import * as db from '../db.js';
import { REASONS, SUBJECTS, topicName } from '../exam-format.js';
import { daysBetween, localDate } from '../dates.js';
import { ask, esc, options, typeset } from '../html.js';
import { cardBack, cardFront, cardTitle, isWaiting } from '../card.js';
import { LEVELS, getLevels, levelOf } from '../level.js';
import { bindLevelFields, levelField } from '../level-field.js';
import { reviewQueue } from '../review-queue.js';
import { dueDay } from '../schedule.js';
import { saveBookForClaude } from '../solutions.js';

const PAGE = 30;

export async function mistakes(root, params, refresh) {
  const day = localDate();
  const [allCards, levels, attempts, examDate, limit] = await Promise.all([db.all('cards'), getLevels(), db.all('attempts'), db.getSetting('examDate'), db.getSetting('dailyLimit')]);
  const level = params.get('kho') || '';
  const levelOfCard = (c) => (c.question ? levelOf(c.question, levels[c.id]) : c.level) || null;
  const subject = SUBJECTS[params.get('mon')] ? params.get('mon') : '';
  const cards = allCards.filter((c) => isChosen(c) || c.subject === subject);
  const reason = params.get('ly-do') || '';
  const status = params.get('tt') || 'dang-on';
  const shown = cards.filter((c) => (!subject || c.subject === subject)
    && (!reason || (reason === 'chua' ? !c.reason : c.reason === reason))
    && (!level || String(levelOfCard(c)) === level)
    && (status === 'tat-ca' || (status === 'da-thuoc' ? c.mastered : !c.mastered)))
    .sort((a, b) => (a.dueOn || '9999').localeCompare(b.dueOn || '9999') || b.updatedAt - a.updatedAt);
  const due = reviewQueue({ cards: cards.filter(isChosen), attempts, today: day, examDate, limit }).now.length;
  const waiting = cards.filter(isWaiting).length;

  const when = (c) => {
    const on = dueDay(c, day, examDate);
    if (!on) return 'Đã thuộc';
    const n = daysBetween(day, on);
    return n <= 0 ? 'Đến hạn' : n === 1 ? 'Ngày mai' : `Sau ${n} ngày`;
  };

  root.innerHTML = `<main class="inner">
    <div class="head"><h1>Sổ lỗi sai</h1><div class="row">${due ? `<a class="btn" href="#/on-lai">Ôn ${due} câu hôm nay</a>` : ''}<a class="btn quiet" href="#/them-loi${subject ? `?mon=${subject}` : ''}">Thêm câu sai</a></div></div>
    ${cards.length ? `<form id="filter" class="filters">
      <label class="field">Môn<select name="mon"><option value="">Tất cả</option>${options(subjectEntries(subject), subject)}</select></label>
      <label class="field">Lý do<select name="ly-do"><option value="">Tất cả</option>${options([['chua', 'Chưa ghi'], ...Object.entries(REASONS)], reason)}</select></label>
      <label class="field">Độ khó<select name="kho"><option value="">Tất cả</option>${options(Object.entries(LEVELS), level)}</select></label>
      <label class="field">Trạng thái<select name="tt">${options([['dang-on', 'Đang ôn'], ['da-thuoc', 'Đã thuộc'], ['tat-ca', 'Tất cả']], status)}</select></label></form>` : ''}
    ${waiting ? `<div class="note waiting"><p>${waiting} câu bạn thêm chưa có đáp án.</p><button class="btn quiet small" id="solve">Nhờ Claude giải</button></div>` : ''}
    <div id="cards"></div>
    ${cards.length ? '' : '<div class="blank"><h3>Sổ đang trống</h3><p>Câu sai trong app tự vào đây. Câu sai trên đề giấy thì chụp ảnh rồi thêm vào.</p></div>'}
  </main>`;

  bindLevelFields(root);
  let visible = PAGE;
  const list = root.querySelector('#cards');
  const draw = () => {
    if (!shown.length) { list.innerHTML = cards.length ? '<p class="note">Không có câu nào khớp bộ lọc.</p>' : ''; return; }
    list.innerHTML = shown.slice(0, visible).map((c) => `<details class="qa"><summary><b>${SUBJECTS[c.subject].name}</b>
      <span>${cardTitle(c)}<small>${esc(topicName(c.subject, c.topic))}<br>${levelOfCard(c) ? `${LEVELS[levelOfCard(c)]}. ` : ''}${c.reason ? esc(REASONS[c.reason] || '') : 'Chưa ghi lý do'}${isWaiting(c) ? '. Chưa có đáp án' : ''}</small></span><em>${when(c)}</em></summary>
      <div class="body" data-card="${esc(c.id)}"></div></details>`).join('')
      + (shown.length > visible ? `<button class="btn quiet" id="more">Xem thêm ${Math.min(PAGE, shown.length - visible)} câu</button>` : '');
    typeset(list);
    list.querySelector('#more')?.addEventListener('click', () => { visible += PAGE; draw(); });
    // Filled on opening, so a long list of photos stays light.
    list.querySelectorAll('details').forEach((d) => d.addEventListener('toggle', () => {
      const body = d.querySelector('.body');
      if (!d.open || body.innerHTML) return;
      const card = shown.find((c) => c.id === body.dataset.card);
      body.innerHTML = `${cardFront(card)}<details class="answer"><summary>Xem đáp án</summary>${cardBack(card)}</details>${card.question ? levelField(card.id, card.question, levels[card.id]) : ''}
        <div class="row"><a class="btn quiet" href="#/them-loi?id=${encodeURIComponent(card.id)}">Sửa</a><button class="btn text">Xóa</button></div>`;
      typeset(body);
      body.querySelector('button').addEventListener('click', async () => {
        if (!(await ask('Xóa câu này khỏi sổ lỗi sai?', 'Xóa câu', true))) return;
        await db.remove('cards', card.id);
        refresh();
      });
    }));
  };
  draw();

  root.querySelector('#solve')?.addEventListener('click', async () => {
    if (await ask('App sẽ tải về một tệp chứa các câu chưa có đáp án. Sau đó bạn mở Claude trên máy này và nhắn: giải sổ lỗi sai. Giải xong, mở lại app là có đáp án.', 'Tải tệp')) saveBookForClaude(cards);
  });

  root.querySelector('#filter')?.addEventListener('change', (e) => {
    location.hash = `#/loi-sai?${new URLSearchParams([...new FormData(e.currentTarget)].filter(([, v]) => v))}`;
  });
}
