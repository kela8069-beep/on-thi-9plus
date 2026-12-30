// Exams taken from the store and changed there afterwards: the copy on this device gets the new pictures and levels.
// In the list of the store rev goes up with every corrected picture, and the exam itself says which one it holds. levels: see readLevels in level.js.
// No date changes, because every device does the same by itself.
import * as db from './db.js';
import { expectedMs, getLevels, keyOf, levelsOf, ownLevel, readLevels, relevel } from './level.js';
import { checkPack } from './pack.js';
import { putPictures } from './pictures.js';
import { storeList } from './store.js';

const DONE = 'storeRevs';       // { id: what the list said } of the exams that were compared, so they are not opened at every start
const stampOf = ({ rev = 0, levels = '' }) => `${rev}/${levels}`;
const levelText = (questions) => questions.map((q) => levelsOf(q).join('')).join(' ');

// Gives a Map of question id to its new picture.
async function newPictures(pack, { id, rev }) {
  const response = await fetch(`kho-de/${id}.json`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { pack: fresh, errors } = checkPack(await response.json());
  if (fresh?.id !== id) throw new Error(errors.join('. ') || 'the id does not match the list');
  const images = new Map(fresh.questions.filter((q) => {
    const old = pack.questions.find((x) => x.id === q.id);
    return q.image && old?.image && old.image !== q.image && !old.ownImage;
  }).map((q) => [q.id, q.image]));
  await putPictures(id, images, { rev });
  return images;
}

// One exam. images: null when the list has no newer ones. levels: Map of question id to its levels, for those the user left to the app.
async function renew(entry) {
  const before = await db.get('packs', entry.id);
  const images = entry.rev > (before.rev || 0) ? await newPictures(before, entry) : null;
  const pack = images ? await db.get('packs', entry.id) : before;
  const found = readLevels(pack.questions, entry.levels);
  const questions = pack.questions.map((q) => relevel(q, found));
  if (levelText(questions) !== levelText(pack.questions)) await db.commit({ put: { packs: [{ ...pack, questions }] } }, { quiet: true });
  return { title: pack.title, images, levels: new Map(questions.filter((q) => q.byWords).map((q) => [q.id, levelsOf(q)])) };
}

// Results and the mistake book hold levels of their own. exams: Map of exam id to its levels. Gives how many records changed.
async function spreadLevels(exams) {
  if (!exams.size) return 0;
  const [attempts, cards, chosen] = await Promise.all([db.all('attempts'), db.all('cards'), getLevels()]);
  const answer = (x, subject) => {
    const found = exams.get(x.packId);
    const levels = found?.get(x.questionId);
    if (!levels) return x;
    const q = relevel({ id: x.questionId, part: x.part, guessed: true, statements: levels.map(() => ({})) }, found);
    if (!q.byWords || (x.level === ownLevel(q) && x.split?.every((p, i) => p.level === levels[i]))) return x;
    return { ...x, level: ownLevel(q), expectedMs: expectedMs(subject, q, chosen[keyOf(x.packId, x.questionId)]), ...(x.split && { split: x.split.map((p, i) => ({ ...p, level: levels[i] })) }) };
  };
  const changed = {
    attempts: attempts.map((a) => ({ old: a, answers: a.answers.map((x) => answer(x, a.subject)) })).filter(({ old, answers }) => answers.some((x, i) => x !== old.answers[i])).map(({ old, answers }) => ({ ...old, answers })),
    cards: cards.filter((c) => c.question && exams.has(c.packId)).map((c) => ({ old: c.question, card: { ...c, question: relevel(c.question, exams.get(c.packId)) } })).filter(({ old, card }) => levelText([old]) !== levelText([card.question])).map(({ card }) => card),
  };
  await db.commit({ put: changed }, { quiet: true });
  return changed.attempts.length + changed.cards.length;
}

// For one exam: the new pictures, or null when there is nothing new or no connection.
export async function repairExam(id) {
  const [here, list] = await Promise.all([db.keys('packs'), storeList().catch(() => [])]);
  const entry = here.includes(id) && list.find((e) => e.id === id);
  return entry ? (await renew(entry)).images : null;
}

// For all exams here. pictures: [{ title, count }] of those that got new ones. hasNewLevels: what is on screen may show old ones.
export async function repairExams() {
  const [here, done] = [new Set(await db.keys('packs')), { ...await db.getSetting(DONE) }];
  const news = (await storeList()).filter((e) => (e.rev || e.levels) && here.has(e.id) && done[e.id] !== stampOf(e));
  const pictures = [];
  const exams = new Map();
  for (const entry of news) {
    try {
      const { title, images, levels } = await renew(entry);
      if (images?.size) pictures.push({ title, count: images.size });
      if (levels.size) exams.set(entry.id, levels);
      done[entry.id] = stampOf(entry);
    } catch (error) { console.warn(`${entry.id} was not corrected:`, error.message); }
  }
  await spreadLevels(exams);
  if (news.length) await db.commit({ put: { settings: [{ id: DONE, value: done }] } }, { quiet: true });
  return { pictures, hasNewLevels: exams.size > 0 };
}

// After a backup came in, its exams can be older than what was compared.
export const lookAgainAtAll = () => db.commit({ remove: { settings: [DONE] } }, { quiet: true });
