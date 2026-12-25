// Exams that ship with the app: the ones written for it, and the ones the owner shares with everybody through de-chung/.
// de-chung/danh-sach.json: [{ "id": "<pack id>", "path": "de-chung/<file>.json" }]
// Each is added once, so one the user deletes does not come back. A paper the user already has is left alone.
import * as db from './db.js';
import { checkPack } from './pack.js';

const BUILT_IN = [{ id: 'ai-toan-01', path: 'de-tu-soan/toan-01.json' }];

const readJson = async (path) => {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
};

async function sharedList() {
  try { return (await readJson('de-chung/danh-sach.json')).filter((s) => s?.id && /^de-chung\/[\w-]+\.json$/.test(s.path)); } catch (error) {
    console.warn('The shared exams were not read:', error.message);
    return [];
  }
}

export async function addBuiltIn() {
  const added = (await db.getSetting('builtIn')) || [];
  let count = 0;
  for (const { id, path } of [...BUILT_IN, ...await sharedList()].filter((b) => !added.includes(b.id))) {
    try {
      const { pack, errors } = checkPack(await readJson(path));
      if (pack?.id !== id) throw new Error(errors.join('. ') || 'the id does not match the list');
      const isHere = !!(await db.get('packs', id));
      added.push(id);
      await db.commit({ put: { packs: isHere ? [] : [{ ...pack, addedAt: Date.now(), updatedAt: 0 }], settings: [{ id: 'builtIn', value: added }] } });
      if (!isHere) count += 1;
    } catch (error) { console.warn(`${path} was not added:`, error.message); }
  }
  return count;
}
