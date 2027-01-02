// Keeps this device and the user's other devices the same, through a private repository only the user can open (js/git-hub.js).
// Files there: cai-dat.json (settings), cau-sai.json (mistake cards), bai-lam/<month>.json (results), de.json (list of exams),
// de/<id>.json (one exam, unless it is an unchanged one of the exam store), anh/<sha>.txt (pictures of the cards),
// dang-lam.json (the sets that are not handed in yet, js/open-runs.js).
// mon-truong/: the same for the subjects only studied for school tests.
// Not shared: exams every device gets by itself (update time 0), and the token.
import * as db from './db.js';
import { isDaily } from './daily.js';
import { SUBJECTS, isSchool } from './exam-format.js';
import { isGone, isGoneId } from './gone.js';
import { isFlag, isFlagId } from './flags.js';
import { SyncError, blobSha, findRepo, gitHub } from './git-hub.js';
import { isOpenRun, joinRuns, openRecords, placeOf, tellOpenRuns } from './open-runs.js';
import { checkPack } from './pack.js';
import { repairExam } from './repair.js';
import { gradeWaiting } from './runs.js';
import { storeList } from './store.js';
import { planSync } from './sync-plan.js';

const FORMAT = 'on-thi-9plus-sync/2';
const READABLE = ['on-thi-9plus-sync/1', FORMAT];      // 2: also the pictures of questions the user added, and of the reasons
const SETTINGS = ['examDate', 'target', 'dailyLimit', 'subjects', 'levels', 'reminder', 'closePlaces'];
const SMALL = ['attempts', 'cards', 'settings'];
const PACK_LIST = 'de.json';
const RUN_LIST = 'dang-lam.json';
const AFTER_CHANGE = 15000;
const AFTER_ANSWER = 5000;           // a set that is being answered is sent sooner,
const BETWEEN_ANSWERS = 45000;       // but not more often than this: GitHub takes about 500 changes in an hour
const BETWEEN_LOOKS = 45000;
const LOOK_AGAIN = 10000;            // coming back to the app sooner than this does not look again
const TRIES = 4;

const isShareable = (s) => SETTINGS.includes(s?.id) || isFlag(s) || isGone(s);
const stampOf = { packs: (p) => p.updatedAt || 0, attempts: (a) => a.updatedAt || a.finishedAt || 0, cards: (c) => c.updatedAt || 0, settings: (s) => s.at || 0, runs: (r) => r.at };
const isShared = { packs: (p) => p.updatedAt > 0 && !isDaily(p), attempts: () => true, cards: () => true, settings: (s) => isShareable(s) && s.at > 0 };
// The subjects for school tests have files of their own. A device with an older app does not know them, and would write the shared files without their records.
const AT_SCHOOL = 'mon-truong/';
const folderOf = (r) => (isSchool(r.subject) ? AT_SCHOOL : '');
const isCardFile = (path) => path.endsWith('cau-sai.json');
// The files with many records each. Exams and pictures have a file of their own.
const isGroup = (path) => /^(cai-dat|de|dang-lam|(mon-truong\/)?(cau-sai|bai-lam\/[\w-]+))\.json$/.test(path);
const groupStore = (path) => ({ [PACK_LIST]: 'packs', [RUN_LIST]: 'runs', 'cai-dat.json': 'settings' })[path] || (isCardFile(path) ? 'cards' : 'attempts');
const KNOWS = 5;      // what this version reads: after an update from a version that knew less, all files are read again
const pathOf = { packs: () => PACK_LIST, attempts: (a) => `${folderOf(a)}bai-lam/${/^\d{4}-\d\d/.exec(a.on || '')?.[0] || 'khac'}.json`, cards: (c) => `${folderOf(c)}cau-sai.json`, settings: () => 'cai-dat.json' };
const storeOf = (key) => key.slice(0, key.indexOf('/'));
const idOf = (key) => key.slice(key.indexOf('/') + 1);
const fits = { attempts: (a) => Object.hasOwn(SUBJECTS, a?.subject) && Array.isArray(a.answers), cards: (c) => Object.hasOwn(SUBJECTS, c?.subject), settings: isShareable, packs: (p) => p?.at > 0, runs: (r) => r?.at > 0 && Object.hasOwn(SUBJECTS, r.run?.subject) && Array.isArray(r.run.items) };
const packFile = async (id) => `de/${/^[\w-]{1,80}$/.test(id) ? id : `x-${await blobSha(id)}`}.json`;
const isPicture = (v) => typeof v === 'string' && v.startsWith('data:image/');

// Status, also for the page that shows it
export const status = { running: false, step: '', error: null };
const watchers = new Set();
export const watchStatus = (fn) => { watchers.add(fn); return () => watchers.delete(fn); };
const tell = (changes) => { Object.assign(status, changes); watchers.forEach((fn) => fn(status)); };
// Something is not sent yet. Every change sets a new mark, and only a round that saw this very mark takes it away, so closing the app in the middle loses nothing.
const CHANGES = 'syncDirty';
const ANSWERS = 'syncAnswers';       // only in sets that are still open
const markOf = (key) => localStorage.getItem(key);
const mark = (key) => localStorage.setItem(key, db.newId());
const unmark = (key, seen) => { if (markOf(key) === seen) localStorage.removeItem(key); };
export const lastSync = () => Number(localStorage.getItem('syncAt')) || null;
export const connection = () => db.getSetting('sync');

const saveBase = (base) => ({ id: 'syncBase', value: { ...base, knows: KNOWS } });
const textOf = (items) => JSON.stringify({ format: FORMAT, items });
function itemsIn(text, path) {
  let data;
  try { data = JSON.parse(text); } catch { data = null; }
  if (!READABLE.includes(data?.format) || !Array.isArray(data.items)) throw new SyncError('format', path);
  return data.items;
}

async function eachOf(list, work, atOnce = 6) {
  const queue = [...list];
  await Promise.all(Array.from({ length: atOnce }, async () => { while (queue.length) await work(queue.shift()); }));
}

// Every picture of a card: in the question, of a question the user added and its answer, with the reason.
async function mapPictures(card, work) {
  const out = { ...card };
  for (const field of ['image', 'explainImage']) if (card.question?.[field]) out.question = { ...out.question, [field]: await work(card.question[field]) };
  for (const field of ['image', 'answerImage']) if (card[field]) out[field] = await work(card[field]);
  if (card.noteImages?.length) {
    out.noteImages = [];
    for (const image of card.noteImages) { const done = await work(image); if (done) out.noteImages.push(done); }
  }
  return out;
}

const pictures = new Map();       // read once, also when a first sync has to start over
async function withPicture(card, git, head, files) {
  return mapPictures(card, async (at) => {
    if (isPicture(at)) return at;
    if (!files[at]) return null;
    if (!pictures.has(at)) pictures.set(at, await git.read(at, head));
    return isPicture(pictures.get(at)) ? pictures.get(at) : null;
  });
}

// The sets that are still open, on both sides. They are kept as what another round finds here, so it does not matter when this one stops.
// Gives the records for the shared file: Map of key to { id, at, run }.
async function bringRuns(there, before, bodies) {
  const read = async () => new Map((await openRecords()).map((s) => [`runs/${s.value.id}`, s]));
  const here = await read();
  const handedIn = new Set();
  for (const key of new Set([...here.keys(), ...there.keys()])) if (await db.get('attempts', idOf(key))) handedIn.add(key);
  const plan = planSync(new Map([...here].map(([key, s]) => [key, s.at])), before, there);
  const changed = [];
  for (const key of new Set([...plan.take, ...plan.both])) {
    const body = bodies.get(key);
    if (!body || handedIn.has(key)) continue;
    const id = placeOf(idOf(key));
    // Answered here since the last round as well: both go together, and the next version is newer than either.
    await db.update('settings', id, (mine) => (!mine || mine.at === before.get(key) ? { id, value: body.run, at: body.at } : { id, value: joinRuns(mine, { value: body.run, at: body.at }), at: Math.max(mine.at, body.at) + 1 }), { quiet: true });
    changed.push(idOf(key));
  }
  for (const key of new Set([...plan.drop, ...handedIn])) {
    if (!here.has(key)) continue;
    await db.update('settings', placeOf(idOf(key)), (mine) => (handedIn.has(key) || mine?.at === before.get(key) ? null : undefined), { quiet: true });
    changed.push(idOf(key));
  }
  if (changed.length) tellOpenRuns(changed);
  return new Map([...await read()].filter(([key]) => !handedIn.has(key)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, s]) => [key, { id: s.value.id, at: s.at, run: s.value }]));
}

// One round: read what changed there, bring both sides together here, write back what is new. Gives whether anything changed on this device, apart from sets that are still open.
// isDirty: there is something to send. hasAnswers: in a set that is still open.
async function exchange(git, isDirty, hasAnswers) {
  // items: { key: [time, path, from the store?] } as in the repository. missing: exams listed there that this device does not have yet.
  const base = (await db.getSetting('syncBase')) || { head: null, tree: null, files: {}, items: {}, missing: [] };
  const head = await git.head();
  const isKnown = base.knows === KNOWS;
  if (isKnown && head === base.head && !isDirty && !hasAnswers && !base.missing.length) return false;
  const { tree, files } = head === base.head ? base : await git.files(head);

  const shared = new Map(Object.entries(base.items).filter(([, [, path]]) => isKnown && files[path] && files[path] === base.files[path]));
  const bodies = new Map();
  const moved = Object.keys({ ...base.files, ...files }).filter((p) => isGroup(p) && (!isKnown || files[p] !== base.files[p]));
  await eachOf(moved.filter((p) => files[p]), async (path) => {
    const store = groupStore(path);
    for (const item of itemsIn(await git.read(path, head), path)) {
      if (typeof item?.id !== 'string' || !fits[store](item)) continue;
      const key = `${store}/${item.id}`;
      shared.set(key, store === 'packs' ? [item.at, path, item.store ? 1 : 0] : [stampOf[store](item), path]);
      bodies.set(key, item);
    }
  });

  const missing = new Set(base.missing);
  const before = new Map(Object.entries(base.items).filter(([key]) => !missing.has(key)).map(([key, [at]]) => [key, at]));
  const sharedTimes = (test) => new Map([...shared].filter(([key]) => test(storeOf(key))).map(([key, [at]]) => [key, at]));

  const entries = [];
  const nextFiles = { ...files };
  const add = async (path, text) => {
    const sha = text === null ? null : await blobSha(text);
    if (sha === (nextFiles[path] ?? null)) return;
    entries.push(await git.entry(path, text));
    if (sha) nextFiles[path] = sha; else delete nextFiles[path];
  };
  const isRun = ([key]) => storeOf(key) === 'runs';
  const rest = [...shared].filter((entry) => !isRun(entry));
  const shareRuns = async () => {
    const there = sharedTimes((s) => s === 'runs');
    const runs = await bringRuns(there, before, bodies);
    if (runs.size !== there.size || [...runs].some(([key, r]) => there.get(key) !== r.at)) await add(RUN_LIST, runs.size ? textOf([...runs.values()]) : null);
    return [...runs].map(([key, r]) => [key, [r.at, RUN_LIST]]);
  };
  const finish = async (items, missingNow) => {
    const done = entries.length ? await git.write(head, tree, entries) : { head, tree };
    await db.commit({ put: { settings: [saveBase({ ...done, files: nextFiles, items: Object.fromEntries(items), missing: missingNow })] } }, { quiet: true });
  };

  // While a set is being answered nothing else has to be read, here or there. An exam that could not be copied waits for a round without answers.
  if (isKnown && !isDirty && moved.every((p) => p === RUN_LIST) && (hasAnswers || !base.missing.length)) {
    await finish([...rest, ...await shareRuns()], base.missing);
    return false;
  }

  const readSmall = async () => new Map((await Promise.all(SMALL.map(async (store) => (await db.all(store)).filter(isShared[store]).map((r) => [`${store}/${r.id}`, r])))).flat());
  const times = (records) => new Map([...records].map(([key, r]) => [key, stampOf[storeOf(key)](r)]));

  // Results, cards and settings
  let here = await readSmall();
  const seen = times(here);
  const plan = planSync(seen, before, sharedTimes((s) => SMALL.includes(s)));
  if (plan.take.length > 20) tell({ step: `Đang lấy ${plan.take.length} mục từ máy kia…` });
  const taken = new Map();
  await eachOf(plan.take, async (key) => { const body = bodies.get(key); if (body) taken.set(key, storeOf(key) === 'cards' ? await withPicture(body, git, head, files) : body); });
  if (plan.both.includes('settings/levels')) {       // levels set on both devices: keep all of them
    const [mine, theirs] = [here.get('settings/levels'), bodies.get('settings/levels')];
    if (theirs) taken.set('settings/levels', { id: 'levels', at: Math.max(mine.at, theirs.at) + 1, value: mine.at > theirs.at ? { ...theirs.value, ...mine.value } : { ...mine.value, ...theirs.value } });
  }
  here = await readSmall();
  // Something the user changed during the download stays, the next round sends it.
  const now = times(here);
  const same = (key) => now.get(key) === seen.get(key);
  const put = { attempts: [], cards: [], settings: [] };
  const remove = { attempts: [], cards: [] };
  taken.forEach((record, key) => { if (same(key)) { put[storeOf(key)].push(record); here.set(key, record); } });
  plan.drop.filter((key) => same(key) && remove[storeOf(key)]).forEach((key) => { remove[storeOf(key)].push(idOf(key)); here.delete(key); });
  // The open sets follow after this is saved. Until then their file counts as not read, or they would look deleted here when the app is closed in between.
  const known = { head: null, tree, files: { ...files, [RUN_LIST]: null }, items: Object.fromEntries([...rest, ...Object.entries(base.items).filter(isRun)]), missing: [...missing] };

  // Exams, by their times only: all of them together can be large
  const packTimes = new Map();
  const packAdded = new Map();
  await db.each('packs', (p) => { if (isShared.packs(p)) { packTimes.set(`packs/${p.id}`, p.updatedAt); packAdded.set(`packs/${p.id}`, p.addedAt); } });
  const packs = planSync(packTimes, before, sharedTimes((s) => s === 'packs'));
  known.missing = packs.take.filter((key) => !packTimes.has(key));
  await db.commit({ put: { ...put, settings: [...put.settings, saveBase(known)] }, remove: { ...remove, packs: packs.drop.map(idOf) } }, { quiet: true });
  let changed = [...Object.values(put), remove.attempts, remove.cards, packs.drop].some((l) => l.length);
  const runs = await shareRuns();
  Object.assign(known, { head, files, items: Object.fromEntries(shared) });

  // The exams of open sets first: the user may be waiting to go on with one.
  const needed = new Set((await openRecords()).flatMap((s) => s.value.items.map((i) => `packs/${i.packId}`)));
  packs.take.sort((a, b) => needed.has(b) - needed.has(a));
  let count = 0;
  for (const key of packs.take) {
    const [at, , fromStore] = shared.get(key);
    count += 1;
    tell({ step: `Đang lấy đề ${count}/${packs.take.length}…` });
    try {
      const file = fromStore ? await (await fetch(`kho-de/${idOf(key)}.json`)).json() : JSON.parse(await git.read(await packFile(idOf(key)), head));
      const { pack, errors } = checkPack(file);
      if (pack?.id !== idOf(key)) throw new Error(errors.join('. ') || 'the id does not match');
      const mine = await db.get('packs', pack.id);
      if (mine && isShared.packs(mine) && mine.updatedAt !== packTimes.get(key)) continue;      // changed here meanwhile
      known.missing = known.missing.filter((k) => k !== key);
      await db.commit({ put: { packs: [{ ...pack, addedAt: file.addedAt || at, updatedAt: at }], settings: [saveBase(known)] } }, { quiet: true });
      changed = true;
      await repairExam(pack.id).catch(() => null);
      if (needed.has(key)) tellOpenRuns([]);      // the sets are the same, but one can be opened now
    } catch (error) {
      if (error instanceof SyncError && error.code !== 'missing') throw error;
      console.warn(`Exam ${idOf(key)} was not copied:`, error.message);
    }
  }

  // Write back
  const items = new Map([...rest, ...runs]);
  // A setting is never deleted. One that is missing there was lost in a file written by an older app, which does not know it.
  const lost = plan.drop.filter((key) => storeOf(key) === 'settings');
  const sendSmall = [...new Set([...plan.send, ...lost, ...plan.both.filter((k) => k === 'settings/levels')])].filter((key) => here.has(key));
  const eraseSmall = plan.erase.filter((key) => !here.has(key));
  // An exam moved to another subject can take its records to another file, so the one they were in is written too.
  const touched = new Set([...sendSmall.flatMap((key) => [pathOf[storeOf(key)](here.get(key)), shared.get(key)?.[1] || []].flat()), ...eraseSmall.map((key) => shared.get(key)[1])]);
  eraseSmall.forEach((key) => items.delete(key));
  if (touched.size) {
    // A changed file is written whole. Records changed here since the plan was made go with it, with their own time.
    for (const path of touched) {
      const records = [...here].filter(([key, r]) => pathOf[storeOf(key)](r) === path).sort(([a], [b]) => (a < b ? -1 : 1));
      records.forEach(([key, r]) => items.set(key, [stampOf[storeOf(key)](r), path]));
      if (!isCardFile(path)) { await add(path, records.length ? textOf(records.map(([, r]) => r)) : null); continue; }
      const folder = `${path.startsWith(AT_SCHOOL) ? AT_SCHOOL : ''}anh/`;
      const used = new Set();
      const cards = [];
      for (const [, card] of records) {
        cards.push(await mapPictures(card, async (image) => {
          if (!isPicture(image)) return image;
          const at = `${folder}${await blobSha(image)}.txt`;
          if (!used.has(at)) { used.add(at); await add(at, image); }
          return at;
        }));
      }
      await add(path, textOf(cards));
      for (const old of Object.keys(nextFiles)) if (old.startsWith(folder) && !used.has(old)) await add(old, null);
    }
  }
  if (packs.send.length || packs.erase.length) {
    const inStore = new Set((await storeList().catch(() => [])).map((e) => e.id));
    count = 0;
    for (const key of packs.send) {
      const id = idOf(key);
      const at = packTimes.get(key);
      const untouched = inStore.has(id) && Math.abs(at - packAdded.get(key)) < 1000;
      const path = await packFile(id);
      count += 1;
      if (untouched) await add(path, null);
      else {
        tell({ step: `Đang gửi đề ${count}/${packs.send.length}…` });
        const pack = await db.get('packs', id);
        if (pack?.updatedAt !== at) continue;
        await add(path, JSON.stringify(pack));
      }
      items.set(key, [at, PACK_LIST, untouched ? 1 : 0]);
    }
    for (const key of packs.erase) { items.delete(key); await add(await packFile(idOf(key)), null); }
    const list = [...items].filter(([key]) => storeOf(key) === 'packs').sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, [at, , fromStore]]) => ({ id: idOf(key), at, ...(fromStore ? { store: true } : {}) }));
    await add(PACK_LIST, textOf(list));
  }
  await finish(items, known.missing);
  if (packs.take.length) await gradeWaiting();
  return changed;
}

let onChange = () => {};
let working = null;

async function round() {
  const link = await connection();
  if (!link) return false;
  const [changes, answers] = [CHANGES, ANSWERS].map(markOf);
  tell({ running: true, error: null, step: 'Đang đồng bộ…' });
  let changed = false;
  try {
    for (let n = 1; ; n += 1) {
      try { changed = (await exchange(gitHub(link), !!changes || n > 1, !!answers)) || changed; break; } catch (error) { if (error.code !== 'moved' || n === TRIES) throw error; changed = true; }
    }
    unmark(CHANGES, changes);
    unmark(ANSWERS, answers);
    localStorage.setItem('syncAt', String(Date.now()));
    tell({ running: false, step: '' });
  } catch (error) {
    console.warn('Sync stopped:', error.message);
    tell({ running: false, step: '', error: error.code || (error.name === 'QuotaExceededError' ? 'full' : 'server') });
  }
  if (changed) onChange();
  return !status.error;
}

// Never two at once, also not from two open tabs.
export function syncNow() {
  working ||= (navigator.locks ? navigator.locks.request('on-thi-sync', round) : round()).finally(() => { working = null; });
  return working;
}

export async function connect(token, name) {
  const link = { token, ...await findRepo(token, name) };
  const git = gitHub(link);
  const { files } = await git.files(await git.head());
  const names = Object.keys(files).filter((p) => p !== 'README.md');
  if (names.length && !names.some((p) => ['cai-dat.json', PACK_LIST, RUN_LIST].includes(p))) throw new SyncError('used');
  mark(CHANGES);
  await db.commit({ put: { settings: [{ id: 'sync', value: link }] }, remove: { settings: ['syncBase'] } }, { quiet: true });
  return syncNow();
}

// A new token for the same repository, for example when the old one ran out. What was synced so far is remembered.
export async function renew(token) {
  const link = await connection();
  await db.commit({ put: { settings: [{ id: 'sync', value: { token, ...await findRepo(token, link.repo) } }] } }, { quiet: true });
  return syncNow();
}

// The data stays on this device and in the repository, they just stop following each other.
export async function disconnect() {
  await working;
  await db.commit({ remove: { settings: ['sync', 'syncBase'] } }, { quiet: true });
  [CHANGES, ANSWERS, 'syncAt'].forEach((k) => localStorage.removeItem(k));
  tell({ running: false, step: '', error: null });
}

// changed: called after something new came in from another device.
export async function startSync(changed) {
  onChange = changed;
  let timer;
  let answerTimer = null;
  let sent = 0;
  let looked = 0;
  const look = () => { looked = Date.now(); return syncNow(); };
  // The phone is put away, so whatever is left goes now: also what is written while a round is on its way.
  const sendRest = async () => { for (let n = 0; n < 3 && (markOf(CHANGES) || markOf(ANSWERS)); n += 1) if (!(await look())) return; };
  db.onWrite((store, ids) => {
    const isAnswer = store === 'settings' && ids.some(isOpenRun);
    const isChange = store !== 'settings' || ids.some((id) => SETTINGS.includes(id) || isFlagId(id) || isGoneId(id));
    if (isAnswer) {
      mark(ANSWERS);
      answerTimer ||= setTimeout(() => { answerTimer = null; sent = Date.now(); look(); }, Math.max(AFTER_ANSWER, sent + BETWEEN_ANSWERS - Date.now()));
    }
    if (isChange) {
      mark(CHANGES);
      clearTimeout(timer);
      timer = setTimeout(look, AFTER_CHANGE);
    }
    if (document.hidden && (isAnswer || isChange)) sendRest();
  });
  const lookOnReturn = () => { if (!document.hidden && Date.now() - looked > LOOK_AGAIN) look(); };
  document.addEventListener('visibilitychange', () => (document.hidden ? sendRest() : lookOnReturn()));
  addEventListener('focus', lookOnReturn);
  addEventListener('online', look);
  setInterval(() => { if (!document.hidden && navigator.onLine) look(); }, BETWEEN_LOOKS);
  await look();
}
