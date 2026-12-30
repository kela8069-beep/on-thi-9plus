// Puts an exam online for everybody, straight from the app. Only works on a device where the owner saved a token that may write to the repository of the app.
// de-chung/: comes into every app by itself. kho-de/: people take it from the exam store when they want it.
import { dataChanged } from './places.js';
import * as db from './db.js';
import { SyncError, checkWriting, gitHub } from './git-hub.js';
import { rateExam } from './level.js';
import { checkPack } from './pack.js';

const HOME = { owner: 'kela8069-beep', repo: 'on-thi-9plus', branch: 'main' };
export const PLACES = { all: 'de-chung', store: 'kho-de' };
const TRIES = 3;

const listPath = (place) => `${PLACES[place]}/danh-sach.json`;
const examPath = (place, id) => `${PLACES[place]}/${id}.json`;
const oneLine = (entry) => `  { ${Object.entries(entry).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ')} }`;
export const listText = (list) => (list.length ? `[\n${list.map(oneLine).join(',\n')}\n]\n` : '[]\n');
const sizeOf = (text) => new TextEncoder().encode(text).length;

export const publisher = () => db.getSetting('publisher');      // { token }, stays on this device: neither synced nor in a backup
export const forget = () => db.commit({ remove: { settings: ['publisher'] } });
export async function connectPublisher(token) {
  await checkWriting({ token, ...HOME });
  await db.setSetting('publisher', { token });
}

async function open() {
  const saved = await publisher();
  if (!saved) throw new SyncError('token', 'no token here');
  const git = gitHub({ token: saved.token, ...HOME });
  const head = await git.head();
  const { tree, files } = await git.files(head);
  const lists = {};
  for (const place of Object.keys(PLACES)) {
    try { lists[place] = JSON.parse(await git.read(listPath(place), head)); } catch (error) { if (error instanceof SyncError) throw error; }
    if (!Array.isArray(lists[place])) throw new SyncError('format', listPath(place));
  }
  return { git, head, tree, files, lists };
}

export const onlineExams = async () => (await open()).lists;

// Reads the newest state, changes it and writes it back. Starts again when somebody else wrote in between.
async function change(work, message) {
  for (let n = 1; ; n += 1) {
    const now = await open();
    const entries = await work(now);
    if (!entries.length) return;
    try { await now.git.write(now.head, now.tree, entries, message); dataChanged(); return; } catch (error) { if (error.code !== 'moved' || n >= TRIES) throw error; }
  }
}

// What has to be written so that this exam is not in the place any more
async function takeOut({ git, files, lists }, place, id) {
  const entries = [];
  const rest = lists[place].filter((e) => e.id !== id);
  if (rest.length < lists[place].length) entries.push(await git.entry(listPath(place), listText(rest)));
  const path = lists[place].find((e) => e.id === id)?.path || examPath(place, id);
  if (files[path]) entries.push(await git.entry(path, null));
  return entries;
}

// place: "all" or "store". An exam that is online already is replaced, and is never in both places.
export async function publish(raw, place) {
  const { pack } = checkPack(raw);
  if (!pack || !/^[\w-]{1,80}$/.test(pack.id)) throw new SyncError('exam');
  const { questions, ...head } = pack;
  const rating = rateExam(pack)?.score;
  await change(async (now) => {
    const list = now.lists[place];
    const at = list.findIndex((e) => e.id === pack.id);
    // An exam that goes to the store again is a correction, so those who have it get its pictures, see repair.js. For them these are not their own.
    const rev = place === 'store' && Math.max(pack.rev || 0, list[at]?.rev || 0) + (at < 0 ? 0 : 1);
    const text = JSON.stringify({ ...head, ...(rev && { rev }), questions: questions.map(({ ownImage, ...q }) => q) });
    const entry = place === 'all' ? { id: pack.id, path: examPath('all', pack.id) }
      : { id: pack.id, subject: pack.subject, title: pack.title, count: questions.length, bytes: sizeOf(text), ...(rating !== undefined && { rating }), ...(rev && { rev }) };
    const next = at < 0 ? [...list, entry] : list.map((e, i) => (i === at ? entry : e));
    return [await now.git.entry(examPath(place, pack.id), text), await now.git.entry(listPath(place), listText(next)), ...await takeOut(now, place === 'all' ? 'store' : 'all', pack.id)];
  }, 'Them de tu app');
}

// Apps that have the exam already keep it.
export const unpublish = (id) => change(async (now) => [...await takeOut(now, 'all', id), ...await takeOut(now, 'store', id)], 'Go de tu app');
