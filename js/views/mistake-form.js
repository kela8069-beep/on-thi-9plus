import { subjectEntries, subjectOf } from '../chosen.js';
import * as db from '../db.js';
import { PARTS, REASONS, SUBJECTS } from '../exam-format.js';
import { localDate } from '../dates.js';
import { esc, options, pageHead, toast, typeset } from '../html.js';
import { icon } from '../icons.js';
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
import { DOCS, importView } from './import.js';

const MAX_PICTURES = 4;
const BAD_PHOTO = 'Không đọc được ảnh này. Hãy thử ảnh JPG hoặc PNG.';

// given: what a new card already holds, after a look into a file.
export async function mistakeForm(root, params, refresh, given = null) {
  const card = params.get('id') ? await db.get('cards', params.get('id')) : null;
  if (params.get('id') && !card) { location.replace('#/loi-sai'); return undefined; }
  const start = card || given;
  // From the result of a paper exam: ?bai= is the attempt, &cau= the place of the answer in it.
  const attempt = !card && params.get('bai') ? await db.get('attempts', params.get('bai')) : null;
  const missed = attempt?.answers[Number(params.get('cau'))];
  const fromPack = !!card?.question;
  const auto = new Set(start?.guessed || []);     // values the app filled in, still free to change by itself
  const own = { image: start?.image || null, answerImage: start?.answerImage || null };
  let pictures = [...(start?.noteImages || [])];      // for the reason
  const wrong = fromPack ? wrongOf(card, card.wrong ? null : wrongAnswers(await db.all('attempts'))) : undefined;
  let subject = start?.subject || attempt?.subject || subjectOf(params);
  let inner = null;       // stops what took the place of this form: the questions of a file, or a new form after that

  const shown = new URLSearchParams(params.get('ve') || '');      // in the mistake book before
  const back = missed ? `#/ket-qua?id=${encodeURIComponent(attempt.id)}` : `#/loi-sai?${shown}`.replace(/\?$/, '');
  // A new question: where it stands in the book, without the other filters
  const placeOf = ({ part, subject: mon }) => `#/loi-sai?${new URLSearchParams({ dang: part, ...(shown.has('mon') && { mon }) })}`;

  root.innerHTML = `<main class="inner narrow">${pageHead(card ? 'Sửa câu sai' : 'Thêm câu sai', [back, missed ? 'Kết quả' : 'Sổ lỗi sai'])}${missed ? `<p class="note">${esc(attempt.title)}, ${PARTS[missed.part]} câu ${missed.place}</p>` : ''}
    <form id="form" class="panel stack">
      ${fromPack ? `<div class="paper">${cardFront(card)}${saidLine(card, wrong)}</div>` : `
        <label class="field">Môn<select name="subject">${options(subjectEntries(subject), subject)}</select></label>
        <div class="photo"><div id="image"></div><div class="row"><label class="btn quiet" for="image-file">${icon('camera')}Chụp hoặc chọn ảnh</label><input class="sr" type="file" id="image-file" accept="image/*">${card || missed ? '' : `<label class="btn quiet" for="docs">${icon('file')}Chọn file Word, PDF</label><input class="sr" type="file" id="docs" accept="${DOCS}" multiple>`}<button type="button" class="btn text" id="image-drop">Bỏ ảnh</button></div>${card || missed ? '' : '<p class="hint">File có nhiều câu thì app tự tách từng câu để bạn chọn.</p>'}</div>
        <label class="field">Nội dung câu hỏi<textarea name="text" rows="3" placeholder="Có ảnh thì không cần gõ. Gõ vài từ khóa giúp app đoán chuyên đề đúng hơn">${esc(start?.text)}</textarea></label>
        <label class="field">Đáp án sai của bạn<input name="mine" autocomplete="off" placeholder="Ví dụ: B" value="${esc(start?.mine ?? (missed && missed.points < missed.max && ![missed.answer].flat().every((v) => v === null) ? showAnswer(missed.part, missed.answer) : ''))}"></label>
        <label class="field">Đáp án và cách giải<textarea name="answer" rows="3" placeholder="Để trống nếu chưa có, điền sau cũng được">${esc(start?.answer ?? (missed ? `Đáp án: ${showAnswer(missed.part, missed.right)}` : ''))}</textarea></label>
        <div class="photo"><div id="answerImage"></div><div class="row"><label class="btn quiet" for="answerImage-file">${icon('photo')}Thêm ảnh đáp án</label><input class="sr" type="file" id="answerImage-file" accept="image/*"><button type="button" class="btn text" id="answerImage-drop">Bỏ ảnh đáp án</button></div></div>`}
      <label class="field">Chuyên đề<select name="topic"></select></label>
      ${fromPack ? '' : `<label class="field">Dạng câu<select name="part">${options(Object.entries(PARTS), start?.part || missed?.part || params.get('dang'))}</select></label>
        <label class="field">Độ khó<select name="level"><option value=""></option>${options(Object.entries(LEVELS), start?.level && !auto.has('level') ? String(start.level) : '')}</select></label>`}
      <label class="field">Lý do sai<select name="reason"><option value="">Chọn lý do</option>${options(Object.entries(REASONS), start?.reason)}</select></label>
      <label class="field">Ghi rõ lý do, lần sau cần nhớ gì<textarea name="note" rows="3" placeholder="Ví dụ: đổi đơn vị trước khi thay số">${esc(cleanText(start?.note))}</textarea></label>
      <div class="photo"><div id="pictures"></div><div class="row"><label class="btn quiet" for="more-pictures" id="add-picture">${icon('photo')}Thêm ảnh vào lý do</label><input class="sr" type="file" id="more-pictures" accept="image/*" multiple></div></div>
      <p class="hint">Công thức đặt giữa hai dấu $, ví dụ $x^2+1$.</p>
      <div class="row"><button class="btn">Lưu câu này</button><a class="btn quiet" data-cancel href="${esc(back)}">Hủy</a></div>
    </form></main>`;
  typeset(root);

  const form = root.querySelector('#form');
  const drawTopics = () => {
    form.topic.innerHTML = (fromPack ? '' : '<option value=""></option>') + options(Object.entries(SUBJECTS[subject].topics), auto.has('topic') ? '' : start?.topic);
    drawGuess();
  };
  const guess = () => ({ topic: guessTopic(subject, form.text.value), level: guessLevelAlone(subject, form.part.value, form.text.value) });
  const drawGuess = () => {
    if (fromPack) return;
    const { topic, level } = guess();
    form.topic.options[0].text = topic === 'khac' ? 'Chưa đoán được' : `App đoán: ${SUBJECTS[subject].topics[topic]}`;
    form.level.options[0].text = `App đoán: ${LEVELS[level]}`;
  };
  // The picture of the question and the one of its answer: a button to choose one, another to drop it.
  for (const [name, alt] of fromPack ? [] : [['image', 'Ảnh câu hỏi đã chọn'], ['answerImage', 'Ảnh đáp án đã chọn']]) {
    const drop = root.querySelector(`#${name}-drop`);
    const draw = () => { root.querySelector(`#${name}`).innerHTML = own[name] ? `<img class="figure" src="${esc(own[name])}" alt="${alt}">` : ''; drop.hidden = !own[name]; };
    draw();
    drop.addEventListener('click', () => { own[name] = null; draw(); });
    root.querySelector(`#${name}-file`).addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try { const cropped = await cropPhotos([file]); if (cropped) { own[name] = await shrink(cropped[0]); draw(); } } catch { toast(BAD_PHOTO, true); }
    });
  }
  drawTopics();

  form.text?.addEventListener('input', drawGuess);
  form.elements.part?.addEventListener('change', drawGuess);     // form.part alone is something else when there is no such field
  form.subject?.addEventListener('change', () => { subject = form.subject.value; drawTopics(); });

  // What stands in the fields. A topic or level left to the app is guessed.
  const fields = () => {
    const guessed = ['topic', 'level'].filter((name) => !form[name].value);
    return { subject, part: form.part.value, text: cleanText(form.text.value).trim(), ...own, answer: cleanText(form.answer.value).trim(), mine: cleanText(form.mine.value).trim(),
      topic: form.topic.value || guess().topic, level: Number(form.level.value) || guess().level, guessed };
  };
  const reasons = () => ({ reason: form.reason.value || null, note: cleanText(form.note.value).trim(), noteImages: pictures });

  // A file with one question fills the form, more of them are shown to choose from. What was typed so far stays.
  root.querySelector('#docs')?.addEventListener('change', async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    const typed = { ...fields(), ...reasons() };
    const again = async (more) => { inner?.(); scrollTo(0, 0); inner = await mistakeForm(root, params, refresh, { ...typed, ...more }); };
    const host = document.createElement('div');       // reading may go on in it for a moment after the user went back
    root.replaceChildren(host);
    scrollTo(0, 0);
    inner = await importView(host, params, refresh, {
      files, subject, back: () => again(), done: () => leaveTo(root, '#/loi-sai'),
      one: async (found) => {
        await again({ ...found, ...Object.fromEntries(['text', 'answer', 'mine', 'note', 'reason', 'noteImages'].filter((name) => typed[name]?.length).map((name) => [name, typed[name]])) });
        toast('Đã lấy câu hỏi từ file. Bạn ghi thêm lý do sai rồi lưu nhé.');
      },
    });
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
    } catch { toast(BAD_PHOTO, true); }
  };
  drawPictures();
  root.querySelector('#more-pictures').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; if (files.length) addPictures(files); });
  root.querySelector('#pictures').addEventListener('click', (e) => { const i = e.target.dataset?.drop; if (i !== undefined) { pictures = pictures.filter((_, n) => n !== Number(i)); drawPictures(); } });
  cleanPaste(form.note, addPictures);
  ['text', 'answer', 'mine'].forEach((name) => form.elements[name] && cleanPaste(form.elements[name]));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const now = fromPack ? { topic: form.topic.value } : fields();
    if (!fromPack && !now.text && !now.image) { toast('Hãy thêm ảnh hoặc gõ nội dung câu hỏi.', true); return; }
    const day = localDate();
    const base = card || { id: db.newId(), packId: null, sample: false, history: [], createdOn: day, ...firstStep(day) };
    const saved = { ...base, ...now, ...reasons(), ...(fromPack && wrong !== undefined && !card.wrong ? { wrong: { answer: wrong, on: day } } : {}), updatedAt: Date.now() };
    try {
      // The answer in the paper result now knows its topic and its place in the mistake book.
      const linked = missed && { ...attempt, updatedAt: Date.now(), answers: attempt.answers.map((a) => (a === missed ? { ...a, cardId: saved.id, topic: saved.topic === 'khac' ? null : saved.topic } : a)) };
      await db.commit({ put: { cards: [saved], attempts: linked ? [linked] : [] } });
    } catch { toast('Chưa lưu được, có thể máy đã hết chỗ trống.', true); return; }
    toast(!card ? 'Đã lưu. Câu này sẽ quay lại vào ngày mai.' : !hasReason(card) && hasReason(saved) ? 'Đã lưu. Câu này chuyển sang mục Đã ghi, vẫn được nhắc ôn.'
      : saved.part !== card.part ? `Đã lưu. Câu này chuyển sang phần ${PARTS[saved.part]}.` : 'Đã lưu.');
    leaveTo(root, card || missed ? back : placeOf(saved));
  });
  return () => inner?.();
}
