import * as db from '../db.js';
import { PARTS, REASONS, SUBJECTS } from '../exam-format.js';
import { localDate } from '../dates.js';
import { esc, options, toast, typeset } from '../html.js';
import { cardFront } from '../card.js';
import { LEVELS } from '../level.js';
import { guessLevelAlone } from '../level-guess.js';
import { firstStep } from '../schedule.js';
import { guessTopic } from '../topic-guess.js';

const MAX_SIDE = 1400;

async function shrink(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.82);
}

export async function mistakeForm(root, params) {
  const card = params.get('id') ? await db.get('cards', params.get('id')) : null;
  if (params.get('id') && !card) { location.replace('#/loi-sai'); return; }
  const fromPack = !!card?.question;
  const auto = new Set(card?.guessed || []);     // values the app filled in, still free to change by itself
  let image = card?.image || null;
  let subject = card?.subject || (SUBJECTS[params.get('mon')] ? params.get('mon') : 'toan');

  root.innerHTML = `<main class="inner narrow"><h1>${card ? 'Sửa câu sai' : 'Thêm câu sai'}</h1>
    <form id="form" class="stack">
      ${fromPack ? `<div class="paper">${cardFront(card)}</div>` : `
        <label class="field">Môn<select name="subject">${options(Object.entries(SUBJECTS).map(([id, s]) => [id, s.name]), subject)}</select></label>
        <div class="photo"><div id="preview"></div><div class="row"><label class="btn quiet" for="photo">Chụp hoặc chọn ảnh</label><input class="sr" type="file" id="photo" accept="image/*"><button type="button" class="btn text" id="nophoto">Bỏ ảnh</button></div></div>
        <label class="field">Nội dung câu hỏi<textarea name="text" rows="3" placeholder="Có ảnh thì không cần gõ. Gõ vài từ khóa giúp app đoán chuyên đề đúng hơn">${esc(card?.text)}</textarea></label>
        <label class="field">Đáp án và cách giải<textarea name="answer" rows="3" placeholder="Để trống nếu chưa có, rồi nhờ Claude giải ở Sổ lỗi sai">${esc(card?.answer)}</textarea></label>`}
      <label class="field">Chuyên đề<select name="topic"></select></label>
      ${fromPack ? '' : `<label class="field">Dạng câu<select name="part">${options(Object.entries(PARTS), card?.part)}</select></label>
        <label class="field">Độ khó<select name="level"><option value=""></option>${options(Object.entries(LEVELS), card?.level && !auto.has('level') ? String(card.level) : '')}</select></label>`}
      <label class="field">Lý do sai<select name="reason"><option value="">Chọn lý do</option>${options(Object.entries(REASONS), card?.reason)}</select></label>
      <label class="field">Lần sau cần nhớ<textarea name="note" rows="2" placeholder="Ví dụ: đổi đơn vị trước khi thay số">${esc(card?.note)}</textarea></label>
      <p class="hint">Công thức đặt giữa hai dấu $, ví dụ $x^2+1$.</p>
      <div class="row"><button class="btn">Lưu câu này</button><a class="btn quiet" href="#/loi-sai">Hủy</a></div>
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
      await db.put('cards', { ...base, ...own, reason: form.reason.value || null, note: form.note.value.trim(), updatedAt: Date.now() });
    } catch { toast('Chưa lưu được, có thể máy đã hết chỗ trống.', true); return; }
    toast(card ? 'Đã lưu.' : 'Đã lưu. Câu này sẽ quay lại vào ngày mai.');
    location.hash = '#/loi-sai';
  });
}
