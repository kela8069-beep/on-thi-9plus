// What the user writes down about a question that went wrong: the reason, some words and pictures.
// noteField is for writing, on the result page, after a review and in the list of notes. Every change is saved by itself. noteAbove is for reading, before the question is tried again.
import { hasNote, noteText } from './card.js';
import { cleanText, pasteClean } from './clean-text.js';
import { cropPhotos } from './crop.js';
import * as db from './db.js';
import { REASONS } from './exam-format.js';
import { esc, options, toast } from './html.js';
import { icon } from './icons.js';
import { shrink } from './photo.js';

const MOST_PICTURES = 4;
const PAUSE = 700;              // ms without a key before the words are saved
const FOLDED = 'noteFolded';

export const noteAbove = (card) => (card && hasNote(card) ? `<details class="my-note"${localStorage.getItem(FOLDED) ? '' : ' open'}><summary>Ghi chú của bạn</summary>${noteText(card)}</details>`
  : REASONS[card?.reason] ? `<p class="my-note">Lý do lần trước: ${REASONS[card.reason]}</p>` : '');
// Whoever folds it wants to try without it, so it stays folded for the next questions.
document.addEventListener('toggle', (e) => {
  if (!e.target.matches('details.my-note')) return;
  if (e.target.open) localStorage.removeItem(FOLDED); else localStorage.setItem(FOLDED, '1');
}, true);

export const isFull = (pictures) => pictures.length >= MOST_PICTURES;
export const pictureList = (pictures) => pictures.map((src, i) => `<figure><img class="figure" src="${esc(src)}" alt="Ảnh ${i + 1} kèm ghi chú"><button type="button" class="btn text small" data-drop="${i}">Bỏ ảnh này</button></figure>`).join('');
// Asks which part of each picture counts. Gives the pictures to add, none when the user backs out.
export async function morePictures(pictures, files) {
  const room = MOST_PICTURES - pictures.length;
  if (files.length > room) toast(`Mỗi câu kèm tối đa ${MOST_PICTURES} ảnh.`, true);
  try {
    const added = [];
    for (const file of room > 0 && await cropPhotos(files.slice(0, room)) || []) added.push(await shrink(file));
    return added;
  } catch { toast('Không đọc được ảnh này. Hãy thử ảnh JPG hoặc PNG.', true); return []; }
}

export function noteField(card) {
  const pictures = card.noteImages || [];
  const id = `note-file-${esc(card.id)}`;
  return `<div class="note-field" data-note="${esc(card.id)}">
    <label class="field">Lý do<select name="reason"><option value="">Chọn lý do</option>${options(Object.entries(REASONS), card.reason)}</select></label>
    <label class="field">Ghi chú<textarea name="note" rows="2" placeholder="Lần sau cần nhớ gì? Ví dụ: đổi đơn vị trước khi thay số">${esc(cleanText(card.note))}</textarea></label>
    <div class="pictures">${pictureList(pictures)}</div>
    <div class="row"><label class="btn quiet small" for="${id}"${isFull(pictures) ? ' hidden' : ''}>${icon('photo')}Thêm ảnh</label><input class="sr" type="file" id="${id}" accept="image/*" multiple><p class="saved" role="status"></p></div></div>`;
}

const typing = new Map();       // box -> { timer, now }, now() saves what was typed in it
document.addEventListener('visibilitychange', () => { if (document.hidden) [...typing.values()].forEach(({ now }) => now()); });

// changed(card): what else the page does once something was saved. Gives a function that resolves when all that was written so far is saved.
export function bindNotes(root, changed = () => {}) {
  let last = Promise.resolve();
  // One after the other, and always on the card as it is by then: a star or another device may have changed it. change gives the new values.
  const save = (box, change) => {
    last = last.then(async () => {
      const card = await db.get('cards', box.dataset.note);
      if (!card) { toast('Câu này không còn trong sổ lỗi sai nên chưa lưu được ghi chú.', true); return; }
      const values = change(card);
      const saved = { ...card, ...values, updatedAt: Date.now() };
      if (values) await db.put('cards', saved);
      box.querySelector('.saved').textContent = 'Đã lưu';
      if (values) changed(saved);
    }).catch((error) => { console.warn('The note was not saved:', error); toast('Chưa lưu được ghi chú, có thể máy đã hết chỗ trống.', true); });
  };
  const savePictures = (box, change) => save(box, (card) => {
    const noteImages = change(card.noteImages || []);
    box.querySelector('.pictures').innerHTML = pictureList(noteImages);
    box.querySelector('[for]').hidden = isFull(noteImages);
    return { noteImages };
  });
  const add = async (box, files) => {
    const card = await db.get('cards', box.dataset.note);
    const added = await morePictures(card?.noteImages || [], files);
    if (added.length) savePictures(box, (pictures) => [...pictures, ...added].slice(0, MOST_PICTURES));
  };
  const boxOf = (e) => e.target.closest?.('[data-note]');

  root.addEventListener('paste', (e) => { const box = e.target.name === 'note' && boxOf(e); if (box) pasteClean(e, (files) => add(box, files)); });
  root.addEventListener('input', (e) => {
    const box = e.target.name === 'note' && boxOf(e);
    if (!box) return;
    const text = e.target;
    clearTimeout(typing.get(box)?.timer);
    box.querySelector('.saved').textContent = '';
    const now = () => {
      clearTimeout(typing.get(box)?.timer);
      typing.delete(box);
      save(box, (card) => { const note = cleanText(text.value).trim(); return note === (card.note || '') ? null : { note }; });
    };
    typing.set(box, { now, timer: setTimeout(now, PAUSE) });
  });
  root.addEventListener('change', (e) => {
    const box = boxOf(e);
    if (!box) return;
    if (e.target.name === 'reason') save(box, () => ({ reason: e.target.value || null }));
    else if (e.target.name === 'note') typing.get(box)?.now();
    else if (e.target.type === 'file') { const files = [...e.target.files]; e.target.value = ''; if (files.length) add(box, files); }
  });
  root.addEventListener('click', (e) => {
    const at = e.target.dataset?.drop;
    const box = at !== undefined && boxOf(e);
    if (box) savePictures(box, (pictures) => pictures.filter((_, i) => i !== Number(at)));
  });
  return () => { [...typing.values()].forEach(({ now }) => now()); return last; };
}
