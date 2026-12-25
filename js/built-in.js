// Exams that ship with the app. Each is added once, so one the user deletes does not come back.
import * as db from './db.js';
import { checkPack } from './pack.js';

const BUILT_IN = [{ id: 'ai-toan-01', path: 'de-tu-soan/toan-01.json' }];

export async function addBuiltIn() {
  const added = (await db.getSetting('builtIn')) || [];
  const missing = BUILT_IN.filter((b) => !added.includes(b.id));
  for (const { id, path } of missing) {
    const { pack } = checkPack(await (await fetch(path)).json());
    if (!pack) throw new Error(`${path} is not a valid pack`);
    added.push(id);
    await db.commit({ put: { packs: [{ ...pack, addedAt: Date.now(), updatedAt: 0 }], settings: [{ id: 'builtIn', value: added }] } });
  }
  return missing.length;
}
