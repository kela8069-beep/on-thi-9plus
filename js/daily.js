// Hard questions written for the app (cau-kho/*.json), one per subject and day until 27/12/2026. They are there for practice by topic and are no exam.
import * as db from './db.js';
import { MAIN_IDS } from './exam-format.js';
import { checkPack } from './pack.js';

const packId = (subject) => `cau-kho-${subject}`;
export const isDaily = (pack) => pack.id.startsWith('cau-kho-');

// Copies new questions into the app. A file with mistakes in it is skipped, so the last good copy stays.
export async function syncDaily() {
  let changed = false;
  for (const subject of MAIN_IDS) {
    try {
      const response = await fetch(`cau-kho/${subject}.json`);
      if (!response.ok) continue;
      const { pack, errors } = checkPack(await response.json());
      if (!pack || pack.id !== packId(subject) || pack.subject !== subject) { console.warn(`cau-kho/${subject}.json skipped:`, errors); continue; }
      const old = await db.get('packs', pack.id);
      if (old && JSON.stringify(old.questions) === JSON.stringify(pack.questions)) continue;
      await db.put('packs', { ...pack, addedAt: old?.addedAt || Date.now(), updatedAt: 0 });
      changed = true;
    } catch (error) { console.warn(`cau-kho/${subject}.json was not read:`, error.message); }
  }
  return changed;
}
