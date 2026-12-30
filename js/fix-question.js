// "Báo lỗi câu này": the app reads the exam once more and proposes a better picture of the question. The user can move its edges before it is saved.
// It looks into the exam store, the files kept on this device, or a file the user picks again. A new photo of the question does as well.
import { cropPhotos, pickFrame } from './crop.js';
import * as db from './db.js';
import { ask, esc, toast } from './html.js';
import { icon } from './icons.js';
import { keepOriginal, originalOf } from './originals.js';
import { DOCS, OLD_WORD, sortFiles, whyNot } from './paper-files.js';
import { freePages, kindOf } from './paper-pages.js';
import { shrink } from './photo.js';
import { putPictures } from './pictures.js';
import { alsoCutShort, around, findAgain, pictureBetween, proposal } from './question-again.js';
import { repairExam } from './repair.js';

const DRAG = 'Chưa đúng thì kéo mép trên hoặc mép dưới.';
const FOUND = {
  1: `App quét lại thì ảnh cũ bị cắt thiếu, phần sáng là ảnh mới. ${DRAG}`,
  [-1]: `App quét lại thì ảnh cũ bị thừa, phần sáng là ảnh mới. ${DRAG}`,
  0: 'App quét lại vẫn ra như ảnh cũ. Bạn kéo mép trên hoặc mép dưới cho đủ câu.',
};
const UNSURE = `App không chắc đây đúng là câu bạn báo, bạn xem kỹ nhé. ${DRAG}`;

const PATIENCE = 4000;      // ms for the store to answer; without a connection the search goes on
let isOpen = false;

// Opens the dialog and closes it when the work is done. until(promise): the same promise, but null as soon as the user closes the dialog or goes to another page.
async function withDialog(work) {
  if (isOpen) return null;
  isOpen = true;
  const dialog = Object.assign(document.createElement('dialog'), { className: 'crop fixing' });
  dialog.setAttribute('aria-label', 'Lấy lại ảnh câu hỏi');
  document.body.append(dialog);
  const stopped = new Promise((resolve) => { dialog.addEventListener('cancel', () => resolve(null)); });
  const leave = () => dialog.dispatchEvent(new Event('cancel'));
  addEventListener('hashchange', leave);
  try { return await work(dialog, (promise) => Promise.race([promise, stopped])); } finally {
    removeEventListener('hashchange', leave);
    if (dialog.open) dialog.close();
    dialog.remove();
    isOpen = false;
  }
}

// text is HTML. Gives a function that changes the text, and a promise of the files the user picked: null for "Hủy".
function show(dialog, text, { image = null, buttons = '' } = {}) {
  dialog.innerHTML = `<p role="status">${text}</p><div class="crop-stage">${image ? `<img src="${esc(image)}" alt="Ảnh hiện tại của câu này">` : ''}</div>
    <div class="row">${buttons}<button type="button" class="btn quiet" data-do="cancel">Hủy</button></div>`;
  if (!dialog.open) dialog.showModal();
  return {
    say: (now) => { dialog.querySelector('p').textContent = now; },
    files: new Promise((resolve) => {
      dialog.querySelector('[data-do=cancel]').addEventListener('click', () => resolve(null));
      dialog.querySelectorAll('input').forEach((input) => input.addEventListener('change', () => { if (input.files.length) resolve([...input.files]); }));
    }),
  };
}
const PICK = `<label class="btn" for="fix-file">${icon('file')}Chọn file hoặc ảnh</label><input class="sr" id="fix-file" type="file" accept="${DOCS},image/*">
  <label class="btn quiet touch" for="fix-camera">${icon('camera')}Chụp câu này</label><input class="sr" id="fix-camera" type="file" accept="image/*" capture="environment">`;

// The user sets the edges on the paper around the question. Gives the picture between them, or null.
async function setEdges(dialog, until, pages, strips, text, no) {
  const paper = around(pages, strips);
  const picked = await until(pickFrame(dialog, paper.canvas, { rows: true, frame: { l: 0, r: 1, t: paper.t, b: paper.b }, text, yes: 'Dùng ảnh này', no }));
  const image = picked && pictureBetween(paper, picked.frame);
  paper.canvas.width = 0;
  return image;
}

// For an exam that is being added: its pages are there already.
export const cutAgain = (pages, strips) => withDialog((dialog, until) => setEdges(dialog, until, pages, strips, 'Phần sáng là ảnh của câu này. Kéo mép trên hoặc mép dưới cho vừa đủ câu.', 'Hủy'));

// The question in these files. Of several exams in one file only the one that surely holds it counts.
async function search(from, isNew, of, say, isWanted) {
  const ranges = isNew ? (await sortFiles(from.files)).jobs.map((j) => j.range) : [];
  if (ranges.length < 2) return findAgain({ ...from, range: ranges[0] || from.range }, of, (n, total) => say(`Đang quét lại đề, trang ${n}/${total}…`)).then((found) => found && { ...found, range: ranges[0] || from.range });
  for (const [i, range] of ranges.entries()) {
    const found = await findAgain({ ...from, range }, of, () => say(`Đang tìm câu này trong file, đề ${i + 1}/${ranges.length}…`));
    if (found?.isSure) return { ...found, range };
    if (found) freePages(found.pages);
    if (!isWanted()) return null;
  }
  return null;
}

// Where each question begins, for the next time. Only when the file was split just like the exam in the app.
const placesIn = ({ pages, marks, ids }, questions) => (ids.length !== questions.length || ids.some((id) => !id) ? {}
  : Object.fromEntries(marks.filter((m) => m.kind === 'question').map((m, i) => [ids[i], { page: pages[m.page].page, y: Math.round(m.y) }])));

async function repairQuestion(key, dialog, until) {
  const cut = key.indexOf('/');
  const [packId, id] = [key.slice(0, cut), key.slice(cut + 1)];
  const pack = await db.get('packs', packId);
  const question = pack?.questions.find((q) => q.id === id) || (await db.get('cards', key))?.question;
  if (!question?.image) return;
  const { subject } = pack || await db.get('cards', key);
  const questions = pack?.questions || [];
  const save = async (image) => { await putPictures(packId, new Map([[id, image]]), { isOwn: true }); toast('Đã thay ảnh câu này.'); };

  let view = show(dialog, 'Đang xem lại câu này…', { image: question.image });
  const STOPPED = Symbol('stopped');
  const orStop = (promise) => until(Promise.race([promise.then((value) => ({ value })), view.files])).then((got) => (got ? got.value : STOPPED));

  // It may have been corrected in the store since it was taken from there.
  const fresh = await orStop(Promise.race([repairExam(packId).catch(() => null), new Promise((resolve) => { setTimeout(resolve, PATIENCE); })]));
  if (fresh === STOPPED) return;
  if (fresh?.has(id)) { toast('Đã thay ảnh mới của câu này từ Kho đề.'); return; }

  // Not while the exam is being done.
  const answers = questions.length && questions.every((q) => q.inImage) && !location.hash.startsWith('#/lam') ? ` Nếu đáp án sai thì <a href="#/nhap-de?id=${encodeURIComponent(packId)}&cau=${encodeURIComponent(id)}">sửa đáp án</a>.` : '';
  let from = await originalOf(packId);
  let isNew = false;
  let why = 'App chưa có file gốc của đề này.';
  for (;;) {
    if (!from) {
      view = show(dialog, `${why} Bạn chọn file đề để app quét lại, hoặc chụp ảnh riêng câu này.${answers}`, { image: question.image, buttons: PICK });
      const files = await until(view.files);
      if (!files) return;
      const kind = await kindOf(files[0]);
      if (kind === 'photo') {
        const photos = await cropPhotos(files);
        if (photos) { await save(await shrink(photos[0])); return; }
        continue;
      }
      if (kind === 'old-word') { why = OLD_WORD; continue; }
      [from, isNew] = [{ files }, true];
    }
    view = show(dialog, 'Đang mở file đề…', { image: question.image });
    let isWanted = true;
    const searching = search(from, isNew, { subject, question, questions }, view.say, () => isWanted);
    const found = await orStop(searching);
    if (found === STOPPED) { isWanted = false; searching.then((late) => late && freePages(late.pages), () => {}); return; }
    if (!found) { [from, why] = [null, `App không thấy câu này trong file ${esc(from.files[0].name)}.`]; continue; }
    try {
      const { strips, change } = proposal(found);
      const image = await setEdges(dialog, until, found.pages, strips, `${found.isSure ? FOUND[change] : UNSURE}${answers}`, 'Giữ ảnh cũ');
      if (!image) return;
      await save(image);
      if (isNew && found.isSure && pack) await keepOriginal(packId, from.files, { range: found.range, places: placesIn(found, questions) });
      view = show(dialog, 'Đang xem các câu khác của đề…');
      const others = await orStop(alsoCutShort(found, questions));
      if (others === STOPPED) return;
      dialog.close();
      const names = questions.flatMap((q, i) => (others.has(q.id) ? [`câu ${i + 1}`] : []));
      if (names.length && await ask(`App thấy ${names.join(', ')} của đề này cũng bị cắt thiếu. Sửa luôn?`, 'Sửa luôn')) {
        await putPictures(packId, others, { isOwn: true });
        toast(`Đã thay ảnh ${names.length + 1} câu.`);
      }
      return;
    } finally { freePages(found.pages); }
  }
}

// key: see keyOf in level.js.
export const fixQuestion = (key) => withDialog(async (dialog, until) => {
  try { await repairQuestion(key, dialog, until); } catch (error) { console.error(error); toast(whyNot(error, 'Chưa quét lại được câu này, bạn thử lại nhé.'), true); }
});
