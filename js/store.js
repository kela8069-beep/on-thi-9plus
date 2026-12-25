// The exam store: exams the owner put online in kho-de/. Unlike de-chung/, nothing is fetched until the user asks for it.
// kho-de/danh-sach.json: [{ id, subject, title, count, bytes }], each exam is kho-de/<id>.json.
import * as db from './db.js';
import { checkPack } from './pack.js';

export async function storeList() {
  const response = await fetch('kho-de/danh-sach.json');
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()).filter((e) => /^[\w-]+$/.test(e?.id) && e.title);
}

export async function takeExam({ id }) {
  if (await db.get('packs', id)) return;      // an exam already here keeps the user's own changes
  const response = await fetch(`kho-de/${id}.json`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { pack, errors } = checkPack(await response.json());
  if (pack?.id !== id) throw new Error(errors.join('. ') || 'the id does not match the list');
  await db.put('packs', { ...pack, addedAt: Date.now(), updatedAt: Date.now() });
}
