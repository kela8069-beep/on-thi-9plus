import { subjectEntries, subjectOf } from '../chosen.js';
import * as db from '../db.js';
import { PARTS, REASONS, SUBJECTS } from '../exam-format.js';
import { localDate } from '../dates.js';
import { esc, options, toast, typeset } from '../html.js';
import { cardFront, hasReason, saidLine, wrongAnswers, wrongOf } from '../card.js';
import { cleanPaste, cleanText } from '../clean-text.js';
import { LEVELS } from '../level.js';
import { leaveTo } from '../places.js';
import { guessLevelAlone } from '../level-guess.js';
import { firstStep } from '../schedule.js';
import { showAnswer } from '../paper-work.js';
import { cropPhotos } from '../crop.js';
import { shrink } from '../photo.js';
import { guessTopic } from '../topic-guess.js';

const MAX_PICTURES = 4;

export async function mistakeForm(root, params) {
  const card = params.get('id') ? await db.get('cards', params.get('id')) : null;
  if (params.get('id') && !card) { location.replace('#/loi-sai'); return; }
  // From the result of a paper exam: ?bai= is the attempt, &cau= the place of the answer in it.
  const attempt = !card && params.get('bai') ? await db.get('attempts', params.get('bai')) : null;
  const missed = attempt?.answers[Number(params.get('cau'))];
  const fromPack = !!card?.question;
  const auto = new Set(card?.guessed || []);     // values the app filled in, still free to change by itself
  let image = card?.image || null;
  let pictures = [...(card?.noteImages || [])];      // for the reason
  const wrong = fromPack ? wrongOf(card, card.wrong ? null : wrongAnswers(await db.all('attempts'))) : undefined;
  let subject = card?.subject || attempt?.subject || subjectOf(params);

  const back = missed ? `#/ket-qua?id=${encodeURIComponent(attempt.id)}` : `#/loi-sai${params.get('ve') ? `?${new URLSearchParams(params.get('ve'))}` : ''}`;

  root.innerHTML = `<main class="inner narrow"><h1>${card ? 'Sửa câu sai' : 'Thêm câu sai'}</h1>${missed ? `<p class="note">${esc(attempt.title)}, ${PARTS[missed.part]} câu ${missed.place}</p>` : ''}
    <form id="form" class="stack">
      ${fromPack ? `<div class="paper">${cardFront(card)}${saidLine(card, wrong)}</div>` : `
        <label class="field">Môn<select name="subject">${options(subjectEntries(subject), subject)}</select></label>
        <div class="photo"><div id="preview"></div><div class="row"><label class="btn quiet" for="photo">Chụp hoặc chọn ảnh</label><input class="sr" type="file" id="photo" accept="image/*"><button type="button" class="btn text" id="nophoto">Bỏ ảnh</button></div></div>
        <label class="field">Nội dung câu hỏi<textarea name="text" rows="3" placeholder="Có ảnh thì không cần gõ. Gõ vài từ khóa giúp app đoán chuyên đề đúng hơn">${esc(card?.text)}</textarea></label>
        <label class="field">Đáp án sai của bạn<input name="mine" autocomplete="off" placeholder="Ví dụ: B" value="${esc(card?.mine ?? (missed && ![missed.answer].flat().every((v) => v === null) ? showAnswer(missed.part, missed.answer) : ''))}"></label>
        <label class="field">Đáp án và cách giải<textarea name="answer" rows="3" placeholder="Để trống nếu chưa có, điền sau cũng được">${esc(card?.answer ?? (missed ? `Đáp án: ${showAnswer(missed.part, missed.right)}` : ''))}</textarea></label>`}
      <label class="field">Chuyên đề<select name="topic"></select></label>
      ${fromPack ? '' : `<label class="field">Dạng câu<select name="part">${options(Object.entries(PARTS), card?.part || missed?.part)}</select></label>
        <label class="field">Độ khó<select name="level"><option value=""></option>${options(Object.entries(LEVELS), card?.level && !auto.has('level') ? String(card.level) : '')}</select></label>`}
      <label class="field">Lý do sai<select name="reason"><option value="">Chọn lý do</option>${options(Object.entries(REASONS), card?.reason)}</select></label>
      <label class="field">Ghi rõ lý do, lần sau cần nhớ gì<textarea name="note" rows="3" placeholder="Ví dụ: đổi đơn vị trước khi thay số">${esc(cleanText(card?.note))}</textarea></label>
      <div class="photo"><div id="pictures"></div><div class="row"><label class="btn quiet" for="more-pictures" id="add-picture">Thêm ảnh vào lý do</label><input class="sr" type="file" id="more-pictures" accept="image/*" multiple></div></div>
      <p class="hint">Công thức đặt giữa hai dấu $, ví dụ $x^2+1$.</p>
      <div class="row"><button class="btn">Lưu câu này</button><a class="btn quiet" data-cancel href="${esc(back)}">Hủy</a></div>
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
    try { const cropped = await cropPhotos([file]); if (cropped) { image = await shrink(cropped[0]); drawImage(); } } catch { toast('Không đọc được ảnh này. Hãy thử ảnh JPG hoặc PNG.', true); }
  });

  const drawPictures = () => {
    root.querySelector('#pictures').innerHTML = pictures.map((src, i) => `<figure><img class="figure" src="${esc(src)}" alt="Ảnh ${i + 1} kèm lý do sai"><button type="button" class="btn text small" data-drop="${i}">Bỏ ảnh này</button></figure>`).join('');
    root.querySelector('#add-picture').hidden = pictures.length >= MAX_PICTURES;
  };
  const addPictures = async (files) => {
    const room = MAX_PICTURES - pictures.length;
    if (files.length > room) toast(`Mỗi câu kèm tối đa ${MAX_PICTURES} ảnh.`, true);
    if (room < 1) return;
    try {
      for (const file of await cropPhotos(files.slice(0, room)) || []) pictures.push(await shrink(file));
      drawPictures();
    } catch { toast('Không đọc được ảnh này. Hãy thử ảnh JPG hoặc PNG.', true); }
  };
  drawPictures();
  root.querySelector('#more-pictures').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; if (files.length) addPictures(files); });
  root.querySelector('#pictures').addEventListener('click', (e) => { const i = e.target.dataset?.drop; if (i !== undefined) { pictures = pictures.filter((_, n) => n !== Number(i)); drawPictures(); } });
  cleanPaste(form.note, addPictures);
  ['text', 'answer', 'mine'].forEach((name) => form.elements[name] && cleanPaste(form.elements[name]));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = cleanText(form.text?.value).trim();
    if (!fromPack && !text && !image) { toast('Hãy thêm ảnh hoặc gõ nội dung câu hỏi.', true); return; }
    const day = localDate();
    const base = card || { id: db.newId(), packId: null, sample: false, history: [], createdOn: day, ...firstStep(day) };
    let own = { topic: form.topic.value };
    if (!fromPack) {
      const guessed = ['topic', 'level'].filter((name) => !form[name].value);
      const answer = cleanText(form.answer.value).trim();
      own = { subject, part: form.part.value, text, image, answer, mine: cleanText(form.mine.value).trim(),
        topic: form.topic.value || guess().topic, level: Number(form.level.value) || guess().level, guessed };
    }
    try {
      const saved = { ...base, ...own, reason: form.reason.value || null, note: cleanText(form.note.value).trim(), noteImages: pictures, ...(fromPack && wrong !== undefined && !card.wrong ? { wrong: { answer: wrong, on: day } } : {}), updatedAt: Date.now() };
      // The answer in the paper result now knows its topic and its place in the mistake book.
      const linked = missed && { ...attempt, updatedAt: Date.now(), answers: attempt.answers.map((a) => (a === missed ? { ...a, cardId: saved.id, topic: saved.topic === 'khac' ? null : saved.topic } : a)) };
      await db.commit({ put: { cards: [saved], attempts: linked ? [linked] : [] } });
    } catch { toast('Chưa lưu được, có thể máy đã hết chỗ trống.', true); return; }
    toast(card ? (!hasReason(card) && (form.reason.value || form.note.value.trim() || pictures.length) ? 'Đã lưu. Câu này chuyển sang mục Đã ghi, vẫn được nhắc ôn.' : 'Đã lưu.') : 'Đã lưu. Câu này sẽ quay lại vào ngày mai.');
    leaveTo(root, back);
  });
}
