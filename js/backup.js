// One JSON file holds everything. Importing merges, so it also carries data between a phone and a computer.
import * as db from './db.js';
import { localDate } from './dates.js';
import { download } from './html.js';
import { cleanSubjects, isChosen } from './chosen.js';
import { SUBJECTS } from './exam-format.js';
import { isGone } from './gone.js';
import { isFlag } from './flags.js';
import { getLevels, isLevel } from './level.js';
import { checkPack } from './pack.js';
import { asSaved, isOpenRun, openRecords, placeOf } from './open-runs.js';
import { lookAgainAtAll } from './repair.js';
import { gradeWaiting } from './runs.js';

const BACKUP_FORMAT = 'on-thi-9plus-backup/1';

export async function exportBackup() {
  const [packs, attempts, cards, settings] = await Promise.all(db.STORES.map(db.all));
  const data = { format: BACKUP_FORMAT, savedAt: Date.now(), packs, attempts, cards, settings: settings.filter((s) => !['news', 'newsSeen', 'lastBackup', 'inkedOn', 'sync', 'syncBase', 'publisher', 'storeRevs'].includes(s.id)) };
  download(new Blob([JSON.stringify(data)], { type: 'application/json' }), `on-thi-9plus-${localDate()}.json`);
  await db.setSetting('lastBackup', localDate());
}

const known = (r) => r && typeof r.id === 'string' && Object.hasOwn(SUBJECTS, r.subject);

// Adds what is missing here. When both sides have a record, the one changed last stays, so an old file cannot undo newer work.
async function importBackup(data) {
  const [packsHere, cardsHere, attemptsHere, settingsHere] = await Promise.all(['packs', 'cards', 'attempts', 'settings'].map(async (s) => new Map((await db.all(s)).map((r) => [r.id, r]))));
  const isNewer = (theirs, mine, key) => !mine || (theirs[key] || 0) >= (mine[key] || 0);

  const allPacks = (data.packs || []).map((p) => ({ addedAt: p?.addedAt || Date.now(), updatedAt: p?.updatedAt || 0, ...checkPack(p).pack })).filter((p) => p.id);
  const packs = allPacks.filter((p) => isNewer(p, packsHere.get(p.id), 'updatedAt'));
  const allCards = (data.cards || []).filter(known);
  const cards = allCards.filter((c) => isNewer(c, cardsHere.get(c.id), 'updatedAt'));
  const attempts = (data.attempts || []).filter((a) => known(a) && Array.isArray(a.answers) && isNewer(a, attemptsHere.get(a.id), 'updatedAt'));

  const theirs = new Map((data.settings || []).filter((s) => s?.id).map((s) => [s.id, s]));
  const settings = ['examDate', 'target', 'dailyLimit', 'subjects'].map((id) => theirs.get(id)).filter((s) => s && (s.id !== 'subjects' || cleanSubjects(s.value).length) && isNewer(s, settingsHere.get(s.id), 'at'));
  settings.push(...[...theirs.values()].filter((s) => (isFlag(s) || isGone(s)) && isNewer(s, settingsHere.get(s.id), 'at')));
  const levels = theirs.get('levels');
  const chosen = Object.fromEntries(Object.entries(levels?.value || {}).filter(([, v]) => isLevel(v)));
  if (Object.keys(chosen).length) {
    const mine = await getLevels();
    const newer = isNewer(levels, settingsHere.get('levels'), 'at');
    settings.push({ id: 'levels', at: Math.max(levels.at || 0, settingsHere.get('levels')?.at || 0), value: newer ? { ...mine, ...chosen } : { ...chosen, ...mine } });
  }
  // Sets that are not handed in yet move along, except a timed one of an older version: its clock kept running.
  const done = new Set([...attemptsHere.keys(), ...attempts.map((a) => a.id)]);
  const openHere = new Set((await openRecords()).map((s) => s.value.id));
  const withExams = new Map(packs.map((p) => [p.id, p]));
  for (const { id, value: run, at } of theirs.values()) {
    if ((id === 'run' || isOpenRun(id)) && known(run) && Array.isArray(run.items) && !run.endsAt && !done.has(run.id) && !openHere.has(run.id)) settings.push({ id: placeOf(run.id), value: await asSaved(run, withExams), at: at || Date.now() });
  }

  await db.commit({ put: { packs, attempts, cards, settings } });
  if (packs.length) await lookAgainAtAll();
  await gradeWaiting();
  const kept = allPacks.length - packs.length + allCards.length - cards.length;
  return { ok: true, message: `Đã khôi phục ${packs.length} đề, ${attempts.length} bài làm, ${cards.length} câu sai.${kept ? ` Giữ nguyên ${kept} mục trên máy này vì mới hơn.` : ''}` };
}

// One message for several files: counts for what went well, details only for what did not.
export function sumUp(results) {
  if (results.length < 3) return results.map((r) => r.message).join(' ');
  const known = results.filter((r) => r.known).length;
  const added = results.filter((r) => r.ok).length - known;
  const failed = results.filter((r) => !r.ok);
  return [added && `Đã nhập ${added} tệp.`, known && `${known} đề đã có sẵn trong app nên được giữ nguyên.`,
    failed.length && `${failed.length} tệp không nhập được: ${failed.slice(0, 3).map((r) => r.message).join(' ')}`].filter(Boolean).join(' ');
}

export async function importFile(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { return { ok: false, message: `${file.name}: không phải tệp JSON hợp lệ.` }; }
  if (data?.format === BACKUP_FORMAT) return importBackup(data);
  const { pack, errors, warnings } = checkPack(data);
  if (!pack) return { ok: false, message: `${file.name}: ${errors.slice(0, 6).join('. ')}${errors.length > 6 ? `, và ${errors.length - 6} lỗi khác` : ''}.` };
  if (await db.get('packs', pack.id)) return { ok: true, known: true, message: `"${pack.title}" đã có trong app nên bản của bạn được giữ nguyên. Muốn lấy bản trong tệp thì xóa đề đó rồi nhập lại.` };
  await db.put('packs', { ...pack, addedAt: Date.now(), updatedAt: Date.now() });
  return { ok: true, message: `Đã nhập "${pack.title}", ${pack.questions.length} câu.${warnings.length ? ` ${warnings.length} câu chưa rõ chuyên đề.` : ''}${isChosen(pack) ? '' : ` Môn ${SUBJECTS[pack.subject].name} đang ẩn, bật trong Cài đặt để thấy đề này.`}` };
}
