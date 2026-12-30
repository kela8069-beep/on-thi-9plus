// A database apart from the one of the app, for files that belong neither in a backup nor in the sync.
// Gives run(mode, work): work gets the stores in the order of their names, the result is that of the request it returns.
export function ownDb(name, stores) {
  let opening;
  function open() {
    opening ||= new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => stores.forEach((s) => request.result.createObjectStore(s));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => { opening = null; reject(request.error); };
    });
    return opening;
  }
  return async function run(mode, work) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      const request = work(...stores.map((s) => tx.objectStore(s)));
      tx.oncomplete = () => resolve(request?.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  };
}

// Contents, not File objects: Safari loses those.
export const packFiles = (files) => Promise.all(files.map(async (f) => ({ name: f.name, type: f.type, data: await f.arrayBuffer() })));
export const unpackFiles = (list) => (list || []).map((f) => new File([f.data], f.name, { type: f.type }));
