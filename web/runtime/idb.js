// 瀏覽器 IndexedDB 的小工具：資料庫和附件共用，service worker（sw.js）也用同一個名稱和版本。
export const IDB_NAME = "jh-web";
export const IDB_VERSION = 1;

export function openIdb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("docs")) db.createObjectStore("docs");
      if (!db.objectStoreNames.contains("assets")) db.createObjectStore("assets");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function tx(db, store, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const out = fn(t.objectStore(store));
    t.oncomplete = () => resolve(out?.result ?? out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export function readAll(db, store) {
  return new Promise((resolve, reject) => {
    const rows = [];
    const req = db.transaction(store).objectStore(store).openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return resolve(rows);
      rows.push([c.key, c.value]);
      c.continue();
    };
    req.onerror = () => reject(req.error);
  });
}
