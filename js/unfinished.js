// The files of the exam that is being added, kept until it is saved. A phone may close the app in the background; the reading then starts again by itself.
// They have their own database: they belong neither in a backup nor in the sync.
const DAYS = 7;
let opening;

function open() {
  opening ||= new Promise((resolve, reject) => {
    const request = indexedDB.open('on-thi-9plus-dang-nhap', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('parts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { opening = null; reject(request.error); };
  });
  return opening;
}

async function run(mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('parts', mode);
    const request = work(tx.objectStore('parts'));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

// Without room for it the exam can still be added, only not picked up again.
const quietly = async (work) => { try { return await work(); } catch (error) { console.warn('Unfinished exam not kept:', error); return undefined; } };
// Contents, not File objects: Safari loses those.
const pack = (files) => Promise.all(files.map(async (f) => ({ name: f.name, type: f.type, data: await f.arrayBuffer() })));
const unpack = (list) => (list || []).map((f) => new File([f.data], f.name, { type: f.type }));

export const clearUnfinished = () => quietly(() => run('readwrite', (store) => store.clear()));

// A new round: documents as picked, photos already cropped.
export const startUnfinished = (docs, photos, tries = 0) => quietly(async () => {
  const [d, p] = [await pack(docs), await pack(photos)];
  await run('readwrite', (store) => {
    store.clear();
    store.put(d, 'docs');
    store.put(p, 'photos');
    store.put({ name: docs[0]?.name || 'Ảnh chụp đề', count: docs.length + photos.length, tries, at: Date.now() }, 'about');
  });
});

// More of the same round: { photos }, { key }, { edits }, what the user typed and chose, or { seen }, what a closer look at the pages found. Nothing happens when there is no round.
export const addUnfinished = (more) => quietly(async () => {
  const ready = await Promise.all(Object.entries(more).map(async ([name, value]) => [name, name === 'edits' || name === 'seen' ? value : await pack(value)]));
  await run('readwrite', (store) => { store.get('about').onsuccess = (e) => { if (e.target.result) ready.forEach(([name, value]) => store.put(value, name)); }; });
});

export const setTries = (tries) => quietly(() => run('readwrite', (store) => {
  store.get('about').onsuccess = (e) => { if (e.target.result) store.put({ ...e.target.result, tries }, 'about'); };
}));

export async function aboutUnfinished() {
  const about = await quietly(() => run('readonly', (store) => store.get('about')));
  if (about && Date.now() - about.at > DAYS * 86400000) { await clearUnfinished(); return null; }
  return about || null;
}

export async function loadUnfinished() {
  const about = await aboutUnfinished();
  if (!about) return null;
  const read = (name) => quietly(() => run('readonly', (store) => store.get(name)));
  const [docs, photos, key, edits, seen] = await Promise.all(['docs', 'photos', 'key', 'edits', 'seen'].map(read));
  return { about, docs: unpack(docs), photos: unpack(photos), key: unpack(key), edits: edits || null, seen: seen || [] };
}
