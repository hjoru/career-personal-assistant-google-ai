// 存在這台裝置瀏覽器裡的資料庫，介面跟 artifact 的 db（類似 Firestore）一樣：
//   db.doc("集合/id").get / set / update / delete / onSnapshot
//   db.collection("集合").orderBy(欄位, "desc").limit(n).onSnapshot / get
// 資料先全部讀進記憶體，寫入時同步存進 IndexedDB，並通知同一個瀏覽器的其他分頁。
// { memory: true }：不存檔，只放記憶體（給不能用 IndexedDB 的環境，例如某些內嵌預覽）；關掉頁面資料就沒了。
import { openIdb, tx, readAll } from "./idb.js";

const clone = (v) => (v === undefined ? undefined : structuredClone(v));
const err = (code, message) => Object.assign(new Error(message || code), { code });

function splitPath(path) {
  const parts = String(path).split("/");
  if (parts.length !== 2 || !parts[0] || !parts[1]) throw err("invalid_path", `資料路徑要是「集合/id」：${path}`);
  return parts;
}

function compare(a, b) {
  if (a === b) return 0;
  if (a === undefined || a === null) return 1; // 沒有值的排在最後
  if (b === undefined || b === null) return -1;
  return a < b ? -1 : 1;
}

export async function openLocalDb({ memory = false } = {}) {
  const idb = memory ? null : await openIdb();
  const save = (mode, fn) => (idb ? tx(idb, "docs", mode, fn) : Promise.resolve(undefined));
  const mem = new Map(idb ? await readAll(idb, "docs") : []); // "集合/id" -> 資料
  const docSubs = new Map(); // path -> Set(callback)
  const colSubs = new Map(); // 集合 -> Set({ q, cb })
  const chan = idb && "BroadcastChannel" in self ? new BroadcastChannel("jh-web-db") : null;
  const meta = { fromCache: false, hasPendingWrites: false };

  const docSnap = (path) => {
    const [, id] = splitPath(path);
    const exists = mem.has(path);
    return { id, exists, metadata: meta, data: () => (exists ? clone(mem.get(path)) : undefined) };
  };
  const querySnap = (col, q) => {
    let docs = [];
    for (const [path, data] of mem) {
      const [c, id] = path.split("/");
      if (c === col) docs.push({ id, data: () => clone(data), _d: data });
    }
    if (q.order) {
      const [field, dir] = q.order;
      docs.sort((x, y) => compare(x._d?.[field], y._d?.[field]) * (dir === "desc" ? -1 : 1));
    }
    if (q.limit != null) docs = docs.slice(0, q.limit);
    return { docs, size: docs.length, empty: !docs.length, metadata: meta };
  };

  function notify(path) {
    for (const cb of docSubs.get(path) || []) safe(cb, docSnap(path));
    const [col] = path.split("/");
    for (const s of colSubs.get(col) || []) safe(s.cb, querySnap(col, s.q));
  }
  function safe(cb, v) { try { cb(v); } catch (e) { console.error(e); } }

  async function write(path, data) {
    splitPath(path);
    if (data === undefined) {
      mem.delete(path);
      await save("readwrite", (st) => st.delete(path));
    } else {
      mem.set(path, data);
      await save("readwrite", (st) => st.put(data, path));
    }
    notify(path);
    chan?.postMessage({ path });
  }

  // 其他分頁改了資料：從 IndexedDB 重新讀那一筆
  if (chan) chan.onmessage = async ({ data }) => {
    const path = data?.path;
    if (!path) return;
    const v = await save("readonly", (st) => st.get(path)).catch(() => undefined);
    if (v === undefined) mem.delete(path); else mem.set(path, v);
    notify(path);
  };

  const docRef = (path) => {
    const [, id] = splitPath(path);
    return {
      id, path,
      toString: () => path,
      get: async () => docSnap(path),
      set: async (data) => write(path, clone(data)),
      update: async (patch) => {
        if (!mem.has(path)) throw err("not-found", `找不到這筆資料：${path}`);
        await write(path, { ...mem.get(path), ...clone(patch) });
      },
      delete: async () => write(path, undefined),
      onSnapshot(cb) {
        if (!docSubs.has(path)) docSubs.set(path, new Set());
        docSubs.get(path).add(cb);
        queueMicrotask(() => safe(cb, docSnap(path)));
        return () => docSubs.get(path)?.delete(cb);
      },
    };
  };

  const query = (col, q = {}) => ({
    orderBy: (field, dir = "asc") => query(col, { ...q, order: [field, dir] }),
    limit: (n) => query(col, { ...q, limit: n }),
    doc: (id) => docRef(`${col}/${id}`),
    get: async () => querySnap(col, q),
    onSnapshot(cb) {
      if (!colSubs.has(col)) colSubs.set(col, new Set());
      const s = { q, cb };
      colSubs.get(col).add(s);
      queueMicrotask(() => safe(cb, querySnap(col, q)));
      return () => colSubs.get(col)?.delete(s);
    },
  });

  const api = {
    doc: (path) => docRef(path),
    collection: (name) => query(name),
  };

  // 附件：原始檔存在 IndexedDB，sw.js 會用 /_blob/<id> 這個網址把檔案送給頁面
  const assets = {
    async upload(file) {
      const id = crypto.randomUUID();
      await tx(idb, "assets", "readwrite", (st) => st.put({ blob: file, type: file.type || "", name: file.name || "" }, id));
      return { id };
    },
    async delete(id) {
      await tx(idb, "assets", "readwrite", (st) => st.delete(id));
    },
  };

  // 備份：把所有資料匯出成 JSON（附件不含在內）；匯入會覆蓋同 id 的資料
  async function exportAll() {
    return { app: "career-personal-assistant", version: 1, exportedAt: new Date().toISOString(), docs: Object.fromEntries(mem) };
  }
  async function importAll(json) {
    const docs = json?.docs;
    if (!docs || typeof docs !== "object") throw err("invalid_backup", "這不是職涯秘書的備份檔。");
    let n = 0;
    for (const [path, data] of Object.entries(docs)) {
      try { splitPath(path); } catch { continue; }
      await write(path, data);
      n++;
    }
    return n;
  }

  return { api, assets: idb ? assets : null, exportAll, importAll, persistent: !!idb };
}
