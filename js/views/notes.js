// All notes on wrong questions in one place, by subject and topic. The question is there to open, and the note to change.
import { isChosen, subjectEntries } from '../chosen.js';
import * as db from '../db.js';
import { REASONS, SUBJECTS, topicName } from '../exam-format.js';
import { titleMatches } from '../exam-kind.js';
import { esc, options, pageHead, typeset } from '../html.js';
import { chip } from '../icons.js';
import { cardBack, cardFront, cardTitle, hasNote, noteText, saidLine, wrongAnswers, wrongOf } from '../card.js';
import { bindNotes, noteField } from '../note-field.js';
import { followOff, getOff, offNote } from '../off.js';

const PAGE = 30;

export async function notesView(root, params) {
  const subject = Object.hasOwn(SUBJECTS, params.get('mon') || '') ? params.get('mon') : '';
  const [cards, attempts, off] = await Promise.all([db.all('cards'), db.all('attempts'), getOff()]);
  const noted = cards.filter((c) => hasNote(c) && (isChosen(c) || c.subject === subject));
  const found = wrongAnswers(attempts);
  const subjects = subjectEntries(subject).filter(([id]) => id === subject || noted.some((c) => c.subject === id));
  // In the order of the lessons, the newest note of a lesson first.
  const placeOf = (c) => [subjects.findIndex(([id]) => id === c.subject), Object.keys(SUBJECTS[c.subject].topics).indexOf(c.topic)];
  const all = noted.filter((c) => !subject || c.subject === subject).map((c) => ({ c, at: placeOf(c), words: [c.note, REASONS[c.reason], c.question?.stem || c.text, topicName(c.subject, c.topic)].join(' ') }))
    .sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1] || (b.c.updatedAt || 0) - (a.c.updatedAt || 0));

  root.innerHTML = `<main class="inner">${pageHead('Ghi chú', ['#/loi-sai', 'Sổ lỗi sai'])}
    ${noted.length || subject ? `<div class="filters">${subjects.length > 1 ? `<label class="field">Môn<select id="subject"><option value="">Tất cả</option>${options(subjects, subject)}</select></label>` : ''}
      <label class="field">Tìm trong ghi chú<input type="search" id="find" placeholder="VD: đổi đơn vị" autocomplete="off" enterkeyhint="search"></label></div>` : ''}
    <p class="hint" id="sum" aria-live="polite"></p><div id="notes"></div></main>`;

  const $ = (s) => root.querySelector(s);
  let shown = PAGE;
  const item = (c) => `<li data-of="${esc(c.id)}"><div class="my-note">${noteText(c)}</div><details class="answer"><summary><span>${cardTitle(c)}</span></summary><div class="body"></div></details></li>`;
  const draw = () => {
    const text = $('#find')?.value.trim() || '';
    const list = text ? all.filter(({ words }) => titleMatches(words, text)) : all;
    const lessons = new Map();
    list.slice(0, shown).forEach(({ c }) => { const key = `${c.subject}/${c.topic}`; lessons.set(key, [...(lessons.get(key) || []), c]); });
    $('#sum').textContent = list.length ? `${list.length} ghi chú. Bấm vào câu hỏi bên dưới để xem lại hoặc sửa ghi chú.` : '';
    $('#notes').innerHTML = list.length ? [...lessons.values()].map((group) => `<section class="panel"><h2>${subjects.length > 1 ? `${SUBJECTS[group[0].subject].name}, ` : ''}${esc(topicName(group[0].subject, group[0].topic))}</h2><ul class="notes">${group.map(item).join('')}</ul></section>`).join('')
      + (list.length > shown ? `<div class="row"><button class="btn quiet" id="more">Xem thêm ${Math.min(PAGE, list.length - shown)} ghi chú</button></div>` : '')
      : `<div class="blank">${chip('pencil')}<h3>${noted.length ? 'Không có ghi chú nào khớp' : 'Chưa có ghi chú nào'}</h3><p>${noted.length ? 'Đổi môn hoặc từ cần tìm.' : 'Làm xong đề, mở câu sai và ghi điều cần nhớ. Ghi chú của mọi câu gom về đây để đọc lại.'}</p></div>`;
    typeset($('#notes'));
    // Filled on opening, so the page stays light.
    root.querySelectorAll('.notes details').forEach((d) => d.addEventListener('toggle', async () => {
      const body = d.querySelector('.body');
      if (!d.open || body.innerHTML) return;
      const card = await db.get('cards', d.parentElement.dataset.of);
      if (!card || body.innerHTML) return;
      const wrong = wrongOf(card, found);
      body.innerHTML = `<div data-off>${off.has(card.id) ? offNote(card.id) : ''}</div>${cardFront(card)}${saidLine(card, wrong)}${cardBack(card, wrong)}${noteField(card)}`;
      typeset(body);
    }));
  };
  draw();
  const rowOf = (id) => [...root.querySelectorAll('[data-of]')].find((li) => li.dataset.of === id);

  bindNotes(root, (card) => {
    const mine = all.find(({ c }) => c.id === card.id);
    if (mine) mine.c = card;
    const memo = rowOf(card.id)?.querySelector('.my-note');
    if (!memo) return;
    memo.innerHTML = noteText(card) || '<p>Đã bỏ ghi chú.</p>';
    typeset(memo);
  });
  $('#subject')?.addEventListener('change', (e) => { location.hash = `#/ghi-chu${e.target.value ? `?mon=${e.target.value}` : ''}`; });
  $('#find')?.addEventListener('input', () => { shown = PAGE; draw(); });
  $('#notes').addEventListener('click', (e) => { if (e.target.id === 'more') { shown += PAGE; draw(); } });

  return followOff(off, (key, on) => {
    const box = rowOf(key)?.querySelector('[data-off]');
    if (box) box.innerHTML = on ? offNote(key) : '';
  });
}
