// The exam store: exams the owner put online in kho-de/. Unlike de-chung/, nothing is fetched until the user asks for it.
// kho-de/danh-sach.json: [{ id, subject, title, count, bytes, rating, rev, levels }], each exam is kho-de/<id>.json. rating: the score of rateExam, not there when some question has no level.
// rev: see repair.js. levels: better ones than those in the exam itself, see readLevels.
import * as db from './db.js';
import { readLevels, relevel } from './level.js';
import { checkPack } from './pack.js';

const LIST = 'kho-de/danh-sach.json';
const readList = async (response) => (await response.json()).filter((e) => /^[\w-]+$/.test(e?.id) && e.title);

export async function storeList() {
  const response = await fetch(LIST);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return readList(response);
}

// The list as it was last seen: at once and without a connection. Empty when the browser keeps no files for the app.
export async function savedStoreList() {
  try {
    const saved = await caches.match(LIST);
    return saved ? await readList(saved) : [];
  } catch { return []; }
}

export async function takeExam({ id, levels }) {
  if (await db.get('packs', id)) return;      // an exam already here keeps the user's own changes
  const response = await fetch(`kho-de/${id}.json`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { pack, errors } = checkPack(await response.json());
  if (pack?.id !== id) throw new Error(errors.join('. ') || 'the id does not match the list');
  const found = readLevels(pack.questions, levels);
  await db.put('packs', { ...pack, questions: pack.questions.map((q) => relevel(q, found)), addedAt: Date.now(), updatedAt: Date.now() });
}
