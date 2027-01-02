import { isChosen, subjectEntries } from '../chosen.js';
import * as db from '../db.js';
import { PARTS, PART_ORDER, REASONS, SUBJECTS, topicName } from '../exam-format.js';
import { daysBetween, localDate, showDate } from '../dates.js';
import { ask, askForm, esc, options, pageHead, toast, typeset } from '../html.js';
import { chip } from '../icons.js';
import { cardBack, cardFront, cardTitle, hasNote, hasReason, isWaiting, lotsOf, noteLine, noteText, saidLine, wrongAnswers, wrongOf } from '../card.js';
import { LEVELS, getLevels, levelOf } from '../level.js';
import { deleteCards, getGone } from '../gone.js';
import { bindLevelFields, levelField } from '../level-field.js';
import { countedCards, countedWork, getOff, offNote } from '../off.js';
import { rankCards, reviewQueue } from '../review-queue.js';
import { dueDay } from '../schedule.js';
import { bindStars, getStars, starButton } from '../star.js';

const PAGE = 30;
const VIEWS = { chua: 'Chưa ghi lý do', da: 'Đã ghi', het: 'Tất cả' };
const dayName = (on, today) => { const n = on ? daysBetween(on, today) : NaN; return n === 0 ? 'thêm hôm nay' : n === 1 ? 'thêm hôm qua' : on ? `thêm ngày ${showDate(on)}` : 'không rõ ngày'; };

// Deleting many at once, by lots. Gives how many were deleted.
async function deleteLots(cards, today) {
  const exams = await Promise.all([...new Set(cards.map((c) => c.packId).filter(Boolean))].map((id) => db.get('packs', id)));
  const lots = lotsOf(cards, new Map(exams.filter(Boolean).map((p) => [p.id, p.title])));
  const answer = askForm(`<h2>Xóa nhiều câu</h2><p class="hint">Chọn phần muốn xóa khỏi sổ. Xóa rồi thì không lấy lại được.</p>
    <div class="ways lots">${lots.map((l, i) => `<label class="pick"><input type="checkbox" name="lot" value="${i}"><span><span>${SUBJECTS[l.subject].name}, ${dayName(l.on, today)}<small>${l.ids.length} câu. ${esc(l.from)}</small></span></span></label>`).join('')}</div>`, 'Xóa', true);
  const form = document.querySelector('#ask form');
  const button = form.querySelector('[value=yes]');
  const idsIn = (data) => data.getAll('lot').flatMap((i) => lots[i].ids);
  const count = () => { const n = idsIn(new FormData(form)).length; button.disabled = !n; button.textContent = n ? `Xóa ${n} câu` : 'Xóa'; };
  form.addEventListener('change', count);
  count();
  const data = await answer;
  const ids = new Set(data ? idsIn(data) : []);
  if (ids.size) await deleteCards(cards.filter((c) => ids.has(c.id)));
  return ids.size;
}

const partOf = (c) => (Object.hasOwn(PARTS, c.part || '') ? c.part : PART_ORDER[0]);

export async function mistakes(root, params, refresh) {
  const day = localDate();
  const [allCards, levels, allAttempts, examDate, limit, stars, off] = await Promise.all([db.all('cards'), getLevels(), db.all('attempts'), db.getSetting('examDate'), db.getSetting('dailyLimit'), getStars(), getOff()]);
  const attempts = countedWork(allAttempts, off);
  const level = params.get('kho') || '';
  const levelOfCard = (c) => (c.question ? levelOf(c.question, levels[c.id]) : c.level) || null;
  const subject = SUBJECTS[params.get('mon')] ? params.get('mon') : '';
  const whole = allCards.filter((c) => isChosen(c) || c.subject === subject);
  const cards = countedCards(whole, off);
  const reason = params.get('ly-do') || '';
  const status = params.get('tt') || 'dang-on';
  const fits = { 'tat-ca': () => true, 'da-thuoc': (c) => c.mastered, thieu: isWaiting, 'khong-tinh': (c) => off.has(c.id) }[status] || ((c) => !c.mastered);
  const inFilter = (status === 'khong-tinh' ? whole : cards).filter((c) => (!subject || c.subject === subject)
    && (!level || (level === 'sao' ? stars.has(c.id) : String(levelOfCard(c)) === level)) && fits(c));
  // One part of the book for each kind of question. In it the ones still without a reason come first. Writing one down moves the question to the other list.
  const book = Object.fromEntries(PART_ORDER.map((p) => {
    const het = inFilter.filter((c) => partOf(c) === p);
    return [p, { chua: het.filter((c) => !hasReason(c)), da: het.filter(hasReason), het }];
  }));
  const asked = Object.hasOwn(VIEWS, params.get('xem') || '') ? params.get('xem') : reason ? 'da' : '';
  const first = status === 'dang-on' ? 'chua' : 'het';
  const partWith = (v) => PART_ORDER.find((p) => book[p][v].length);
  const part = Object.hasOwn(PARTS, params.get('dang') || '') ? params.get('dang') : partWith(asked || first) || partWith('het') || PART_ORDER[0];
  const inView = book[part];
  const view = asked || (inView[first].length ? first : 'het');
  const here = new URLSearchParams([['dang', part], ['mon', subject], ['ly-do', view === 'chua' ? '' : reason], ['kho', level], ['tt', status === 'dang-on' ? '' : status], ['xem', view]].filter(([, v]) => v));
  const isFiltered = !!(level || reason || status !== 'dang-on');
  const linkTo = (changes) => { const to = new URLSearchParams(here); Object.entries(changes).forEach(([name, value]) => (value ? to.set(name, value) : to.delete(name))); return `#/loi-sai?${to}`; };
  const found = wrongAnswers(attempts);
  // By the day they come back, and on the same day the hardest for this user first.
  const rank = rankCards({ cards: whole, attempts, stars, levels, today: day });
  const shown = inView[view].filter((c) => !reason || view === 'chua' || c.reason === reason)
    .map((c) => ({ c, on: c.dueOn && c.dueOn < day ? day : c.dueOn || '9999', score: rank(c).score }))
    .sort((a, b) => a.on.localeCompare(b.on) || b.score - a.score).map(({ c }) => c);
  const gone = (await getGone(allCards)).filter(isChosen);
  const due = reviewQueue({ cards: cards.filter(isChosen), gone, attempts, today: day, examDate, limit, stars, levels }).now.length;
  const waiting = cards.filter(isWaiting).length;
  const notes = whole.filter((c) => hasNote(c) && (!subject || c.subject === subject)).length;

  const when = (c) => {
    if (off.has(c.id)) return 'Không tính';
    const on = dueDay(c, day, examDate);
    if (!on) return 'Đã thuộc';
    const n = daysBetween(day, on);
    return n <= 0 ? 'Đến hạn' : n === 1 ? 'Ngày mai' : `Sau ${n} ngày`;
  };

  root.innerHTML = `<main class="inner">
    ${pageHead('Sổ lỗi sai', null, `<a class="btn quiet" href="${esc(`#/them-loi?${new URLSearchParams([['mon', subject], ['dang', part], ['ve', here]].filter(([, v]) => v))}`)}">Thêm câu sai</a>`)}
    ${due || notes ? `<section class="panel"><ul class="tasks">${due ? `<li>${chip('again')}<div><h3>${due} câu cần ôn hôm nay</h3><p>Làm lại đúng lịch thì nhớ lâu hơn</p></div><a class="btn small" href="#/on-lai">Ôn ngay</a></li>` : ''}
      ${notes ? `<li>${chip('pencil')}<div><h3>${notes} ghi chú</h3><p>Đọc lại những điều cần nhớ</p></div><a class="btn quiet small" href="#/ghi-chu${subject ? `?mon=${subject}` : ''}">Xem</a></li>` : ''}</ul></section>` : ''}
    ${whole.length ? `<nav class="tabs split" aria-label="Dạng câu">${PART_ORDER.map((p) => `<a href="${esc(linkTo({ dang: p, ...(view === 'chua' && { xem: '' }) }))}"${p === part ? ' aria-current="true"' : ''}><span>${PARTS[p]}</span> <span>(${book[p].het.length})</span></a>`).join('')}</nav>
    <nav class="row views" aria-label="Lý do sai">${Object.entries(VIEWS).map(([id, name]) => `<a class="btn quiet small" href="${esc(linkTo({ xem: id, ...(id !== view && { 'ly-do': '' }) }))}"${id === view ? ' aria-current="true"' : ''}>${name} (${inView[id].length})</a>`).join('')}</nav>
    <form id="filter" class="filters${isFiltered ? ' all' : ''}"><input type="hidden" name="dang" value="${part}"><input type="hidden" name="xem" value="${view}">
      <label class="field">Môn<select name="mon"><option value="">Tất cả</option>${options(subjectEntries(subject), subject)}</select></label>
      <button type="button" class="btn quiet" id="more-filters">Lọc thêm</button>
      ${view === 'chua' ? '' : `<label class="field more">Lý do<select name="ly-do"><option value="">Tất cả</option>${options(Object.entries(REASONS), reason)}</select></label>`}
      <label class="field more">Độ khó<select name="kho"><option value="">Tất cả</option>${options([['sao', 'Có sao'], ...Object.entries(LEVELS)], level)}</select></label>
      <label class="field more">Trạng thái<select name="tt">${options([['dang-on', 'Đang ôn'], ['da-thuoc', 'Đã thuộc'], ['thieu', 'Chưa có đáp án'], ...(cards.length < whole.length || status === 'khong-tinh' ? [['khong-tinh', 'Không tính điểm']] : []), ['tat-ca', 'Tất cả']], status)}</select></label></form>
    ${cards.length > 1 ? '<div class="row end"><button class="btn text small" id="many">Xóa nhiều câu</button></div>' : ''}` : ''}
    ${!waiting ? '' : status === 'thieu' ? '<p class="note">Mở câu, bấm Sửa để điền đáp án.</p>' : `<div class="note waiting"><p>${waiting} câu chưa có đáp án.</p><a class="btn quiet small" href="#/loi-sai?tt=thieu&xem=het${subject ? `&mon=${subject}` : ''}">Điền đáp án</a></div>`}
    <div class="panel" id="cards"${whole.length ? '' : ' hidden'}></div>
    ${whole.length ? '' : `<div class="blank">${chip('book')}<h3>Sổ đang trống</h3><p>Câu sai trong app tự vào đây. Câu sai trên đề giấy thì chụp ảnh, hoặc chọn file Word, PDF rồi thêm vào.</p></div>`}
  </main>`;

  bindLevelFields(root);
  bindStars(root, stars);
  let visible = PAGE;
  const list = root.querySelector('#cards');
  const nothing = () => {
    const next = view === 'chua' && partWith('chua');
    const what = !inView.het.length || (view === 'da' && reason) ? `Không có câu ${PARTS[part]} nào ${isFiltered || subject ? 'khớp bộ lọc' : 'đang ôn'}.`
      : view === 'da' ? `Chưa có câu ${PARTS[part]} nào ghi lý do.` : `Không còn câu ${PARTS[part]} nào chưa ghi lý do.`;
    return `${what}${next ? ` <a href="${esc(linkTo({ dang: next }))}">Còn ${book[next].chua.length} câu ${PARTS[next]}</a>` : ''}`;
  };
  const draw = () => {
    if (!shown.length) { list.innerHTML = whole.length ? `<p class="hint">${nothing()}</p>` : ''; return; }
    list.innerHTML = shown.slice(0, visible).map((c) => `<details class="qa"><summary>${chip(c.subject)}
      <span>${cardTitle(c)}<small>${SUBJECTS[c.subject].name}, ${esc(topicName(c.subject, c.topic))}<br>${levelOfCard(c) ? `${LEVELS[levelOfCard(c)]}. ` : ''}${noteLine(c) || 'Chưa ghi lý do'}${isWaiting(c) ? '. Chưa có đáp án' : ''}</small></span><em>${when(c)}</em>${starButton(c.id, stars.has(c.id))}</summary>
      <div class="body" data-card="${esc(c.id)}"></div></details>`).join('')
      + (shown.length > visible ? `<button class="btn quiet" id="more">Xem thêm ${Math.min(PAGE, shown.length - visible)} câu</button>` : '');
    typeset(list);
    list.querySelector('#more')?.addEventListener('click', () => { visible += PAGE; draw(); });
    // Filled on opening, so a long list of photos stays light.
    list.querySelectorAll('details').forEach((d) => d.addEventListener('toggle', async () => {
      const body = d.querySelector('.body');
      if (!d.open || body.innerHTML) return;
      // Read again, its picture may have been replaced meanwhile.
      const card = await db.get('cards', body.dataset.card);
      if (!card || body.innerHTML) return;
      const wrong = wrongOf(card, found);
      body.innerHTML = `${off.has(card.id) ? offNote(card.id) : ''}${hasNote(card) ? `<div class="my-note"><h3>Ghi chú của bạn</h3>${noteText(card)}</div>` : ''}${cardFront(card)}${saidLine(card, wrong)}<details class="answer"><summary>Xem đáp án</summary>${cardBack(card, wrong)}</details>${card.question ? levelField(card.id, card.question, levels[card.id]) : ''}
        <div class="row"><a class="btn quiet" href="#/them-loi?id=${encodeURIComponent(card.id)}&ve=${encodeURIComponent(here)}">${hasReason(card) ? 'Sửa' : 'Ghi lý do'}</a><button class="btn text" data-remove>Xóa</button></div>`;
      typeset(body);
      body.querySelector('[data-remove]').addEventListener('click', async () => {
        if (!(await ask('Xóa câu này khỏi sổ lỗi sai?', 'Xóa câu', true))) return;
        await deleteCards([card]);
        toast('Đã xóa câu này khỏi sổ lỗi sai.');
        refresh();
      });
    }));
  };
  draw();

  root.querySelector('#many')?.addEventListener('click', async () => {
    const n = await deleteLots(cards.filter((c) => !subject || c.subject === subject), day);
    if (!n) return;
    toast(`Đã xóa ${n} câu khỏi sổ lỗi sai.`);
    refresh();
  });
  root.querySelector('#more-filters')?.addEventListener('click', () => root.querySelector('#filter').classList.add('all'));
  root.querySelector('#filter')?.addEventListener('change', (e) => {
    location.hash = `#/loi-sai?${new URLSearchParams([...new FormData(e.currentTarget)].filter(([, v]) => v))}`;
  });
}
