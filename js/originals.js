// The files an exam was made from. They stay on this device, so that the app can look at a question again when the user says its picture is wrong.
import * as db from './db.js';
import { ownDb, packFiles, unpackFiles } from './own-db.js';

const ONE = 60 * 1048576;       // larger files are not kept
const ALL = 200 * 1048576;      // all of them together; the oldest go first
const run = ownDb('on-thi-9plus-file-goc', ['about', 'files']);

// Everything else works without them.
const quietly = async (work) => { try { return await work(); } catch (error) { console.warn('Original files:', error); return null; } };
// Several exams can come from one file, which is then kept only once.
const nameOf = (files) => files.map((f) => `${f.name}|${f.size}|${f.lastModified}`).join('/');

// range, seen: as readPaper takes them. places: id of each question -> { page, y }, where it begins on the paper.
export const keepOriginal = (id, files, { range = {}, seen = null, places = {} } = {}) => quietly(async () => {
  const size = files.reduce((sum, f) => sum + f.size, 0);
  if (size > ONE) return;
  const name = nameOf(files);
  const contents = await run('readonly', (_, data) => data.getKey(name)) === undefined ? await packFiles(files) : null;
  await run('readwrite', (about, data) => { about.put({ id, name, size, range, seen, places, at: Date.now() }, id); if (contents) data.put(contents, name); });
  await tidyOriginals();
});

// { files, range, seen, places }, or null
export const originalOf = (id) => quietly(async () => {
  const found = await run('readonly', (about) => about.get(id));
  const files = found && unpackFiles(await run('readonly', (_, data) => data.get(found.name)));
  return files?.length ? { ...found, files } : null;
});

// The files of another exam that stood in the same file, for an exam without files of its own. The titles of such exams differ only in their number: "Bộ 15 đề, đề 5".
const setOf = (title) => { const [, before, after] = /^(.*đề )\d+(.*)$/i.exec(title) || []; return before && before + after; };
export const filesOfSet = (pack) => quietly(async () => {
  const several = setOf(pack.title) ? (await run('readonly', (about) => about.getAll())).filter(({ range }) => range.from > 1 || range.to < Infinity) : [];
  for (const { id } of several) if (setOf((await db.get('packs', id))?.title) === setOf(pack.title)) return (await originalOf(id))?.files || null;
  return null;
});

// Takes away the files of exams that are not here any more, and the oldest ones when there are too many.
export const tidyOriginals = () => quietly(async () => {
  const here = new Set(await db.keys('packs'));
  const kept = new Set();
  let room = ALL;
  const gone = (await run('readonly', (about) => about.getAll())).sort((a, b) => b.at - a.at).filter(({ id, name, size }) => {
    if (!here.has(id) || (!kept.has(name) && size > room)) return true;
    if (!kept.has(name)) { kept.add(name); room -= size; }
    return false;
  });
  const loose = (await run('readonly', (_, data) => data.getAllKeys())).filter((name) => !kept.has(name));
  if (gone.length || loose.length) await run('readwrite', (about, data) => { gone.forEach(({ id }) => about.delete(id)); loose.forEach((name) => data.delete(name)); });
});
