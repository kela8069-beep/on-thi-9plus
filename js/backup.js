// One JSON file holds everything. Importing merges, so it also carries data between a phone and a computer.
import * as db from './db.js';
import { localDate } from './dates.js';
import { SUBJECTS } from './exam-format.js';
import { getLevels, isLevel } from './level.js';
import { checkPack } from './pack.js';

const BACKUP_FORMAT = 'on-thi-9plus-backup/1';

export async function exportBackup() {
  const [packs, attempts, cards, settings] = await Promise.all(db.STORES.map(db.all));
  const data = { format: BACKUP_FORMAT, savedAt: Date.now(), packs, attempts, cards, settings: settings.filter((s) => !['run', 'news'].includes(s.id)) };
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  link.download = `on-thi-9plus-${localDate()}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  await db.setSetting('lastBackup', localDate());
}

const known = (r) => r && typeof r.id === 'string' && Object.hasOwn(SUBJECTS, r.subject);

async function importBackup(data) {
  const packs = (data.packs || []).map((p) => ({ addedAt: p?.addedAt || Date.now(), ...checkPack(p).pack })).filter((p) => p.id);
  const attempts = (data.attempts || []).filter((a) => known(a) && Array.isArray(a.answers));
  const mine = new Map((await db.all('cards')).map((c) => [c.id, c]));
  const cards = (data.cards || []).filter((c) => known(c) && !(mine.get(c.id)?.updatedAt >= c.updatedAt));
  const settings = (data.settings || []).filter((s) => ['examDate', 'target'].includes(s?.id));
  const theirs = Object.entries((data.settings || []).find((s) => s?.id === 'levels')?.value || {}).filter(([, v]) => isLevel(v));
  if (theirs.length) settings.push({ id: 'levels', value: { ...(await getLevels()), ...Object.fromEntries(theirs) } });
  await db.commit({ put: { packs, attempts, cards, settings } });
  return { ok: true, message: `Đã khôi phục ${packs.length} đề, ${attempts.length} bài làm, ${cards.length} câu sai.` };
}

export async function importFile(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { return { ok: false, message: `${file.name}: không phải tệp JSON hợp lệ.` }; }
  if (data?.format === BACKUP_FORMAT) return importBackup(data);
  const { pack, errors, warnings } = checkPack(data);
  if (!pack) return { ok: false, message: `${file.name}: ${errors.slice(0, 6).join('. ')}${errors.length > 6 ? `, và ${errors.length - 6} lỗi khác` : ''}.` };
  await db.put('packs', { ...pack, addedAt: Date.now() });
  return { ok: true, message: `Đã nhập "${pack.title}", ${pack.questions.length} câu.${warnings.length ? ` ${warnings.length} câu chưa rõ chuyên đề.` : ''}` };
}
