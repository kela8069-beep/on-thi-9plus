// Other pictures for questions of an exam, everywhere they are kept: in the exam, in the mistake book and in the set that is open.
import * as db from './db.js';
import { keyOf } from './level.js';

// change: { packId, images, isOwn, rev }, images: Map of question id -> picture. isOwn: the user chose them, so a later correction from the store leaves them alone.
export const withPicture = (q, { images, isOwn }) => (images.has(q.id) && (isOwn || !q.ownImage) ? { ...q, image: images.get(q.id), ...(isOwn && { ownImage: true }) } : q);

// Without isOwn they come from the store, with the number of that correction, and no date changes: every device gets them by itself.
export async function putPictures(packId, images, { isOwn = false, rev = 0 } = {}) {
  const [pack, run, ...cards] = await Promise.all([db.get('packs', packId), db.getSetting('run'), ...[...images.keys()].map((id) => db.get('cards', keyOf(packId, id)))]);
  const change = { packId, images, isOwn, rev };
  const date = isOwn ? { updatedAt: Date.now() } : {};
  const isOpen = run?.items.some((i) => i.packId === packId && images.has(i.question.id));
  if (isOpen) run.items.forEach((i) => { if (i.packId === packId) i.question = withPicture(i.question, change); });
  await db.commit({ put: {
    packs: pack ? [{ ...pack, ...(rev && { rev }), questions: pack.questions.map((q) => withPicture(q, change)), ...date }] : [],
    cards: cards.filter((c) => c?.question).map((c) => ({ ...c, question: withPicture(c.question, change), ...date })),
    settings: isOpen ? [{ id: 'run', value: run, at: Date.now() }] : [],
  } }, { quiet: !isOwn });
  // The page on screen shows them at once. One that holds copies of the questions listens, too.
  document.querySelectorAll('[data-fix]').forEach((button) => {
    const [key] = [...images.keys()].filter((id) => button.dataset.fix === keyOf(packId, id));
    const shown = key && button.closest('.asked')?.querySelector('img');
    if (shown) shown.src = images.get(key);
  });
  dispatchEvent(new CustomEvent('pictures', { detail: change }));
}
