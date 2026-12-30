// Questions the user left out: no points for them anywhere, and they do not come back for review.
// Their answers, notes and reviews stay saved as they are. Pages read them through the functions below, so a question can count again at any time.
import { getFlags, setFlag } from './flags.js';
import { esc, toast } from './html.js';
import { keyOf } from './level.js';
import { totalOf } from './scoring.js';

// Keys of these questions, see keyOf in level.js
export const getOff = () => getFlags('off');

export async function setOff(key, on) {
  await setFlag('off', key, on);
  dispatchEvent(new CustomEvent('off', { detail: { key, on } }));
  toast(on ? 'Đã bỏ câu này. Điểm chỉ tính trên các câu còn lại.' : 'Câu này lại được tính điểm.');
}

// For a page that stays as it is: keeps its set up to date and tells it what changed. Gives the function that ends this.
export function followOff(off, changed) {
  const hear = ({ detail: { key, on } }) => {
    if (on) off.add(key); else off.delete(key);
    changed(key, on);
  };
  addEventListener('off', hear);
  return () => removeEventListener('off', hear);
}

// Stands above such a question. The button works on every page, see app.js.
export const offNote = (key) => `<div class="note waiting"><p>Câu này không tính điểm.</p><button type="button" class="btn quiet small" data-count="${esc(key)}">Tính điểm lại</button></div>`;

export const countedCards = (cards, off) => (off.size ? cards.filter((c) => !off.has(c.id)) : cards);

// For choosing questions to practise. A whole exam keeps all of its questions.
export const countedPacks = (packs, off) => (off.size ? packs.map((p) => {
  const questions = p.questions.filter((q) => !off.has(keyOf(p.id, q.id)));
  return questions.length < p.questions.length ? { ...p, questions } : p;
}) : packs);

// The saved work as it counts. out: the answers that were left out, each with its place in the work. Only for reading, never saved like this.
export function countedWork(attempts, off) {
  if (!off.size) return attempts;
  const isOut = (x) => !!x.packId && off.has(keyOf(x.packId, x.questionId));
  return attempts.map((a) => {
    const waiting = a.waiting || [];
    if (![...a.answers, ...waiting].some(isOut)) return a;
    const placed = a.answers.map((x, i) => ({ ...x, place: x.place || i + 1 }));
    const answers = placed.filter((x) => !isOut(x));
    const { score, max } = totalOf(answers);
    // With most of it left out, an exam says too little about a whole one. Work of older versions has no word about that and stays without one.
    const full = max * 2 > a.max ? a.full : false;
    return { ...a, answers, score, max, full, waiting: waiting.filter((x) => !isOut(x)), out: [...placed, ...waiting].filter(isOut).sort((x, y) => x.place - y.place) };
  });
}
