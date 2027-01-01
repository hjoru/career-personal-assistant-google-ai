// 網頁版的入口（一般 script，要在 app.js 之前載入）。
// app.js 開機時會呼叫 window.claude.use(...)；這裡先放一個等待中的版本，
// 等 main.js（module，會比較晚執行）準備好資料庫和 AI 之後再接上。
(() => {
  let done;
  const ready = new Promise((r) => (done = r));
  window.__jhRuntime = { ready, done };
  window.claude = { use: (cap) => ready.then((rt) => rt.use(cap)) };
})();
