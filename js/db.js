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

export const all = (store) => run(store, 'readonly', (tx) => tx.objectStore(store).getAll());
export const get = (store, id) => run(store, 'readonly', (tx) => tx.objectStore(store).get(id));
export const put = (store, record) => run(store, 'readwrite', (tx) => tx.objectStore(store).put(record));
export const remove = (store, id) => run(store, 'readwrite', (tx) => tx.objectStore(store).delete(id));
export const clearAll = () => run(STORES, 'readwrite', (tx) => STORES.forEach((s) => tx.objectStore(s).clear()));

// Writes and deletes across stores in one step: all of it is saved, or none.
// changes: { put: { cards: [...] }, remove: { cards: [ids] } }
export const commit = (changes) => run(STORES, 'readwrite', (tx) => {
  for (const [store, records] of Object.entries(changes.put || {})) records.forEach((r) => tx.objectStore(store).put(r));
  for (const [store, ids] of Object.entries(changes.remove || {})) ids.forEach((id) => tx.objectStore(store).delete(id));
});

const DEFAULTS = { examDate: '2027-06-11', target: 9, dailyLimit: 15 };
export async function getSetting(id) {
  return (await get('settings', id))?.value ?? DEFAULTS[id] ?? null;
}
export const setSetting = (id, value) => put('settings', { id, value, at: Date.now() });

// crypto.randomUUID is missing on plain http, which a phone on the same Wi-Fi uses.
export const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
