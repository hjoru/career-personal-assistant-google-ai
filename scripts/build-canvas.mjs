// 產生 Gemini Canvas 用的載入頁：web/canvas/canvas.html。
// Canvas 的內容是 Gemini 生成出來的，整個 app（約 640KB）它沒辦法原樣輸出，只會重寫成別的東西。
// 所以 Canvas 裡只放這個幾 KB 的載入頁：它負責呼叫 Gemini（Canvas 會代填 key），
// 其他頁面和程式從 jsDelivr 載入這個 repo 的原始檔，跟 artifact 版是同一份。
//   node scripts/build-canvas.mjs                         預設：hjoru/career-personal-assistant 的 main
//   node scripts/build-canvas.mjs --repo 帳號/repo --ref <commit 或 tag>   用自己的 fork，或固定在某個版本
//   node scripts/build-canvas.mjs --out 檔案路徑           輸出到別的地方（預設 web/canvas/canvas.html）
//   node scripts/build-canvas.mjs --src http://localhost:8080/ --out …   本機測試：從 repo 根目錄的本機伺服器載入
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, def) => { const i = process.argv.indexOf(name); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : def; };
const repo = arg("--repo", "hjoru/career-personal-assistant");
const ref = arg("--ref", "main");
const out = resolve(arg("--out", join(root, "web", "canvas", "canvas.html")));
if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error(`--repo 要是「帳號/repo」：${repo}`);
if (!/^[\w./-]+$/.test(ref)) throw new Error(`--ref 格式不對：${ref}`);
const src = arg("--src", `https://cdn.jsdelivr.net/gh/${repo}@${ref}/`);
if (!/^https?:\/\/[^"\\\s]+\/$/.test(src)) throw new Error(`--src 要是結尾有 / 的網址：${src}`);

// Canvas 目前接受的模型名稱不公開，而且會換；這裡依序試，第一個成功的會被記住
const MODELS = ["gemini-2.5-flash-preview-05-20", "gemini-2.5-flash", "gemini-3-flash-preview", "gemini-3.5-flash", "gemini-3.8-flash", "gemini-flash-latest"];

const html = `<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>職涯秘書 Career Personal Assistant</title></head>
<body><p id="jh-boot" style="font:15px/1.6 system-ui,sans-serif;margin:24px">職涯秘書載入中…</p>
<script>
const apiKey = "";
// Gemini Canvas 只接受它目前主推的模型；全部失敗時，把 Canvas 能用的模型名稱加到最前面
const MODELS = ${JSON.stringify(MODELS)};
// 程式從這裡載入（${repo} 的 ${ref}），跟 claude.ai 版是同一份
const SRC = "${src}";
window.__jhCanvas = {
  models: MODELS,
  ask: (model, body, signal) => fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + apiKey, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal }),
};
// 不能用 localStorage 的環境：換成只放記憶體的版本，app 才不會壞
try { localStorage.setItem("jh-probe", "1"); localStorage.removeItem("jh-probe"); } catch (e) {
  const m = new Map();
  Object.defineProperty(window, "localStorage", { value: { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() } });
}
(() => { let done; const ready = new Promise((r) => (done = r)); window.__jhRuntime = { ready, done }; window.claude = { use: (cap) => ready.then((rt) => rt.use(cap)) }; })();
const fail = (e) => { const p = document.getElementById("jh-boot") || document.body.appendChild(document.createElement("p")); p.style.cssText = "font:15px/1.6 system-ui,sans-serif;margin:24px;color:#c0392b"; p.textContent = "職涯秘書載入失敗：" + (e?.message || e) + "。請把這段訊息告訴幫你安裝的人。"; };
const run = (s) => new Promise((ok, no) => {
  const el = document.createElement("script");
  if (s.module) el.type = "module";
  if (s.src) { el.src = s.src; el.onload = ok; el.onerror = () => no(new Error("載入不了 " + s.src)); } else el.textContent = s.text;
  document.body.appendChild(el);
  if (!s.src) ok();
});
(async () => {
  const res = await fetch(SRC + "artifact/index.html");
  if (!res.ok) throw new Error("讀不到頁面（HTTP " + res.status + "）");
  const doc = new DOMParser().parseFromString(await res.text(), "text/html");
  for (const a of doc.documentElement.attributes) document.documentElement.setAttribute(a.name, a.value);
  for (const el of doc.head.querySelectorAll("style, link")) document.head.appendChild(el);
  const list = [{ src: SRC + "web/runtime/canvas-main.js", module: true }];
  for (const s of doc.querySelectorAll("script")) {
    const src = s.getAttribute("src");
    if (src) list.push({ src: /^https?:/.test(src) ? src : SRC + "artifact/" + src });
    else if (s.type !== "module") list.push({ text: s.textContent }); // 只有 artifact 用的熱更新（module）不需要
    s.remove();
  }
  document.body.innerHTML = doc.body.innerHTML;
  for (const s of list) await run(s);
  document.dispatchEvent(new Event("DOMContentLoaded"));
})().catch(fail);
</script>
</body></html>
`;

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(`Canvas 載入頁已產生：${out}（${Buffer.byteLength(html)} bytes，程式來源 ${src}）`);
