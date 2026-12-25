import * as db from '../db.js';
import { PARTS, REASONS, SUBJECTS } from '../exam-format.js';
import { localDate } from '../dates.js';
import { esc, options, toast, typeset } from '../html.js';
import { cardFront } from '../card.js';
import { LEVELS } from '../level.js';
import { guessLevelAlone } from '../level-guess.js';
import { firstStep } from '../schedule.js';
import { showAnswer } from '../paper-work.js';
import { shrink } from '../photo.js';
import { guessTopic } from '../topic-guess.js';

export async function mistakeForm(root, params) {
  const card = params.get('id') ? await db.get('cards', params.get('id')) : null;
  if (params.get('id') && !card) { location.replace('#/loi-sai'); return; }
  // From the result of a paper exam: ?bai= is the attempt, &cau= the place of the answer in it.
  const attempt = !card && params.get('bai') ? await db.get('attempts', params.get('bai')) : null;
  const missed = attempt?.answers[Number(params.get('cau'))];
  const fromPack = !!card?.question;
  const auto = new Set(card?.guessed || []);     // values the app filled in, still free to change by itself
  let image = card?.image || null;
  let subject = card?.subject || attempt?.subject || (SUBJECTS[params.get('mon')] ? params.get('mon') : 'toan');

  const back = missed ? `#/ket-qua?id=${encodeURIComponent(attempt.id)}` : '#/loi-sai';

  root.innerHTML = `<main class="inner narrow"><h1>${card ? 'Sửa câu sai' : 'Thêm câu sai'}</h1>${missed ? `<p class="note">${esc(attempt.title)}, ${PARTS[missed.part]} câu ${missed.place}</p>` : ''}
    <form id="form" class="stack">
      ${fromPack ? `<div class="paper">${cardFront(card)}</div>` : `
        <label class="field">Môn<select name="subject">${options(Object.entries(SUBJECTS).map(([id, s]) => [id, s.name]), subject)}</select></label>
        <div class="photo"><div id="preview"></div><div class="row"><label class="btn quiet" for="photo">Chụp hoặc chọn ảnh</label><input class="sr" type="file" id="photo" accept="image/*"><button type="button" class="btn text" id="nophoto">Bỏ ảnh</button></div></div>
        <label class="field">Nội dung câu hỏi<textarea name="text" rows="3" placeholder="Có ảnh thì không cần gõ. Gõ vài từ khóa giúp app đoán chuyên đề đúng hơn">${esc(card?.text)}</textarea></label>
        <label class="field">Đáp án và cách giải<textarea name="answer" rows="3" placeholder="Để trống nếu chưa có, rồi nhờ Claude giải ở Sổ lỗi sai">${esc(card?.answer ?? (missed ? `Đáp án: ${showAnswer(missed.part, missed.right)}` : ''))}</textarea></label>`}
      <label class="field">Chuyên đề<select name="topic"></select></label>
      ${fromPack ? '' : `<label class="field">Dạng câu<select name="part">${options(Object.entries(PARTS), card?.part || missed?.part)}</select></label>
        <label class="field">Độ khó<select name="level"><option value=""></option>${options(Object.entries(LEVELS), card?.level && !auto.has('level') ? String(card.level) : '')}</select></label>`}
      <label class="field">Lý do sai<select name="reason"><option value="">Chọn lý do</option>${options(Object.entries(REASONS), card?.reason)}</select></label>
      <label class="field">Lần sau cần nhớ<textarea name="note" rows="2" placeholder="Ví dụ: đổi đơn vị trước khi thay số">${esc(card?.note)}</textarea></label>
      <p class="hint">Công thức đặt giữa hai dấu $, ví dụ $x^2+1$.</p>
      <div class="row"><button class="btn">Lưu câu này</button><a class="btn quiet" href="${back}">Hủy</a></div>
    </form></main>`;
  typeset(root);

  const form = root.querySelector('#form');
  const drawTopics = () => {
    form.topic.innerHTML = (fromPack ? '' : '<option value=""></option>') + options(Object.entries(SUBJECTS[subject].topics), auto.has('topic') ? '' : card?.topic);
    drawGuess();
  };
  const guess = () => ({ topic: guessTopic(subject, form.text.value), level: guessLevelAlone(subject, form.part.value, form.text.value) });
  const drawGuess = () => {
    if (fromPack) return;
    const { topic, level } = guess();
    form.topic.options[0].text = topic === 'khac' ? 'Chưa đoán được' : `App đoán: ${SUBJECTS[subject].topics[topic]}`;
    form.level.options[0].text = `App đoán: ${LEVELS[level]}`;
  };
  const drawImage = () => {
    const box = root.querySelector('#preview');
    if (!box) return;
    box.innerHTML = image ? `<img class="figure" src="${esc(image)}" alt="Ảnh câu hỏi đã chọn">` : '';
    root.querySelector('#nophoto').hidden = !image;
  };
  drawTopics();
  drawImage();

  form.text?.addEventListener('input', drawGuess);
  form.elements.part?.addEventListener('change', drawGuess);     // form.part alone is something else when there is no such field
  form.subject?.addEventListener('change', () => { subject = form.subject.value; drawTopics(); });
  root.querySelector('#nophoto')?.addEventListener('click', () => { image = null; drawImage(); });
  root.querySelector('#photo')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try { image = await shrink(file); drawImage(); } catch { toast('Không đọc được ảnh này. Hãy thử ảnh JPG hoặc PNG.', true); }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = form.text?.value.trim() || '';
    if (!fromPack && !text && !image) { toast('Hãy thêm ảnh hoặc gõ nội dung câu hỏi.', true); return; }
    const day = localDate();
    const base = card || { id: db.newId(), packId: null, sample: false, history: [], createdOn: day, ...firstStep(day) };
    let own = { topic: form.topic.value };
    if (!fromPack) {
      const guessed = ['topic', 'level'].filter((name) => !form[name].value);
      const answer = form.answer.value.trim();
      own = { subject, part: form.part.value, text, image, answer, answerBy: answer && answer === card?.answer ? card.answerBy || null : null,
        topic: form.topic.value || guess().topic, level: Number(form.level.value) || guess().level, guessed,
        rejected: card?.answerBy === 'claude' && answer !== card.answer ? card.answer : card?.rejected || null };
    }
    try {
      const saved = { ...base, ...own, reason: form.reason.value || null, note: form.note.value.trim(), updatedAt: Date.now() };
      // The answer in the paper result now knows its topic and its place in the mistake book.
      const linked = missed && { ...attempt, answers: attempt.answers.map((a) => (a === missed ? { ...a, cardId: saved.id, topic: saved.topic === 'khac' ? null : saved.topic } : a)) };
      await db.commit({ put: { cards: [saved], attempts: linked ? [linked] : [] } });
    } catch { toast('Chưa lưu được, có thể máy đã hết chỗ trống.', true); return; }
    toast(card ? 'Đã lưu.' : 'Đã lưu. Câu này sẽ quay lại vào ngày mai.');
    location.hash = back;
  });
}
