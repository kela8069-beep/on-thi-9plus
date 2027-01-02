// Questions that left the mistake book. The reviews done with them are kept, so deleting a question changes neither today's share nor the streak, and the ranking still knows it was done right.
// Each question has a setting of its own, "gone/<id of the card>", so what was deleted on two devices adds up in the sync.
import { hasNote } from './card.js';
import * as db from './db.js';
import { ask } from './html.js';
import { ownLevel } from './level.js';

const START = 'gone/';
export const isGoneId = (id) => typeof id === 'string' && id.startsWith(START);
export const isGone = (setting) => isGoneId(setting?.id) && Array.isArray(setting.value?.history);

// A question is reviewed once a day at most.
const without = (history, other) => history.filter((h) => !other.some((x) => x.on === h.on));

// The setting for a card that is being deleted, null when it was never reviewed. before: the one from an earlier time it was deleted.
export function goneFrom(card, before) {
  const own = (card.history || []).filter((h) => !h.inRun);
  const history = [...without(before?.value?.history || [], own), ...own];
  // What kind of question it was, for the effort score
  const kind = { topic: card.topic, part: (card.question || card).part, level: card.level || (card.question ? ownLevel(card.question) : null) };
  return history.length && !card.sample ? { id: START + card.id, value: { subject: card.subject, ...kind, createdOn: card.createdOn, history }, at: Date.now() } : null;
}

// The kept reviews in the form of cards that hold nothing else. cards: the book. What is back in it with its reviews counts there.
export function asCards(settings, cards) {
  const book = new Map(cards.map((c) => [c.id, c.history || []]));
  return settings.filter(isGone).map(({ id, value }) => {
    const key = id.slice(START.length);
    return { ...value, id: key, history: without(value.history, book.get(key) || []) };
  }).filter((c) => c.history.length);
}
export const getGone = async (cards) => asCards(await db.startingWith('settings', START), cards);

export async function deleteCards(cards) {
  const before = new Map((await db.startingWith('settings', START)).map((s) => [s.id, s]));
  await db.commit({ put: { settings: cards.map((c) => goneFrom(c, before.get(START + c.id))).filter(Boolean) }, remove: { cards: cards.map((c) => c.id) } });
}

// The button for a single question. It asks first when a note of the user would go with it. Gives whether the question was deleted.
export async function takeOut(card) {
  if (hasNote(card) && !(await ask('Câu này có ghi chú của bạn. Xóa khỏi sổ lỗi sai thì ghi chú cũng mất.', 'Xóa khỏi sổ', true))) return false;
  await deleteCards([card]);
  return true;
}
