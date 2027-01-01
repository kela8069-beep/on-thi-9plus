// Everything lives in this browser's IndexedDB. Each record has an `id`.
export const STORES = ['packs', 'attempts', 'cards', 'settings'];
let opening;

function open() {
  opening ||= new Promise((resolve, reject) => {
    const request = indexedDB.open('on-thi-9plus', 1);
    request.onupgradeneeded = () => STORES.forEach((name) => request.result.createObjectStore(name, { keyPath: 'id' }));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening;
}

async function run(stores, mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const request = work(tx);
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

// fn(store, ids) runs after every write, except quiet ones. The sync uses it to know that there is something to send.
const listeners = [];
export const onWrite = (fn) => listeners.push(fn);
const told = async (write, touched, quiet) => {
  const result = await write;
  if (!quiet) touched.filter(([, ids]) => ids.length).forEach(([store, ids]) => listeners.forEach((fn) => fn(store, ids)));
  return result;
};

export const all = (store) => run(store, 'readonly', (tx) => tx.objectStore(store).getAll());
// The records whose id begins with these letters
export const startingWith = (store, start) => run(store, 'readonly', (tx) => tx.objectStore(store).getAll(IDBKeyRange.bound(start, `${start}\uffff`)));
export const get = (store, id) => run(store, 'readonly', (tx) => tx.objectStore(store).get(id));
export const keys = (store) => run(store, 'readonly', (tx) => tx.objectStore(store).getAllKeys());
export const put = (store, record) => told(run(store, 'readwrite', (tx) => tx.objectStore(store).put(record)), [[store, [record.id]]]);
export const remove = (store, id) => told(run(store, 'readwrite', (tx) => tx.objectStore(store).delete(id)), [[store, [id]]]);
// Reads and writes one record in a single step, so no other write comes between. change(record or undefined) gives the new record, null to delete it, or undefined to leave it.
export const update = (store, id, change, { quiet = false } = {}) => told(run(store, 'readwrite', (tx) => {
  const records = tx.objectStore(store);
  records.get(id).onsuccess = (e) => {
    const next = change(e.target.result);
    if (next) records.put(next); else if (next === null) records.delete(id);
  };
}), [[store, [id]]], quiet);
// Looks at the records one by one, without holding all of them in memory.
export const each = (store, look) => run(store, 'readonly', (tx) => {
  tx.objectStore(store).openCursor().onsuccess = (e) => { const cursor = e.target.result; if (cursor) { look(cursor.value); cursor.continue(); } };
});
export const clearAll = () => run(STORES, 'readwrite', (tx) => STORES.forEach((s) => tx.objectStore(s).clear()));

// Writes and deletes across stores in one step: all of it is saved, or none.
// changes: { put: { cards: [...] }, remove: { cards: [ids] } }
export const commit = (changes, { quiet = false } = {}) => told(run(STORES, 'readwrite', (tx) => {
  for (const [store, records] of Object.entries(changes.put || {})) records.forEach((r) => tx.objectStore(store).put(r));
  for (const [store, ids] of Object.entries(changes.remove || {})) ids.forEach((id) => tx.objectStore(store).delete(id));
}), [...Object.entries(changes.put || {}).map(([store, records]) => [store, records.map((r) => r.id)]), ...Object.entries(changes.remove || {})], quiet);

const DEFAULTS = { examDate: '2027-06-11', target: 9, dailyLimit: 15 };
export async function getSetting(id) {
  return (await get('settings', id))?.value ?? DEFAULTS[id] ?? null;
}
export const setSetting = (id, value) => put('settings', { id, value, at: Date.now() });

// crypto.randomUUID is missing on plain http, which a phone on the same Wi-Fi uses.
export const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
