// One new hard question per subject each day. A scheduled Claude task appends them to cau-kho/*.json.
import * as db from './db.js';
import { SUBJECT_IDS } from './exam-format.js';
import { checkPack } from './pack.js';

const packId = (subject) => `cau-kho-${subject}`;
export const isDaily = (pack) => pack.id.startsWith('cau-kho-');

// Copies new questions into the app. A file with mistakes in it is skipped, so the last good copy stays.
export async function syncDaily() {
  let changed = false;
  for (const subject of SUBJECT_IDS) {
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

// The newest question of each subject, up to today. Question ids are dates.
export function dailyQuestions(packs, attempts, today) {
  const done = new Set(attempts.flatMap((a) => a.answers.map((x) => `${x.packId}/${x.questionId}`)));
  return SUBJECT_IDS.flatMap((subject) => {
    const pack = packs.find((p) => p.id === packId(subject));
    const question = pack?.questions.filter((q) => q.id <= today).sort((a, b) => (a.id < b.id ? 1 : -1))[0];
    return question ? [{ subject, pack, question, done: done.has(`${pack.id}/${question.id}`) }] : [];
  });
}
