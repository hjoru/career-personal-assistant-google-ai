// 附件：頁面用 /_blob/<id> 顯示戰績的圖片和檔案（跟 artifact 一樣的網址），
// 這裡從瀏覽器的 IndexedDB 取出原始檔回傳。名稱和版本要跟 runtime/idb.js 一致。
const IDB_NAME = "jh-web";
const IDB_VERSION = 1;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith("/_blob/")) return;
  e.respondWith(serve(decodeURIComponent(url.pathname.slice("/_blob/".length))));
});

function openIdb() {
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

async function serve(id) {
  try {
    const db = await openIdb();
    const rec = await new Promise((resolve, reject) => {
      const req = db.transaction("assets").objectStore("assets").get(id);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (!rec) return new Response("Not found", { status: 404 });
    return new Response(rec.blob, {
      headers: {
        "Content-Type": rec.type || "application/octet-stream",
        // 使用者上傳的檔案一律不能執行程式碼（例如有人上傳 HTML）
        "Content-Security-Policy": "sandbox",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Error", { status: 500 });
  }
}
