// 產生網頁版：把 artifact/ 的頁面和程式，加上 web/ 的執行環境，組成 web/dist/。
// artifact 和網頁版共用同一份 app.js、lib.js、pii.js、skills.js 和中英文對照表，改一次兩邊都有。
//   node scripts/build-web.mjs
// 本機預覽：cd web/dist && python3 -m http.server 8080，打開 http://localhost:8080
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "artifact");
const out = join(root, "web", "dist");

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

for (const f of ["app.js", "lib.js", "pii.js", "skills.js", "i18n.js", "i18n-en.js"]) cpSync(join(src, f), join(out, f));
cpSync(join(root, "web", "runtime"), join(out, "runtime"), { recursive: true });
cpSync(join(root, "web", "sw.js"), join(out, "sw.js"));

let html = readFileSync(join(src, "index.html"), "utf8");
const anchor = '<script src="lib.js"></script>';
if (!html.includes(anchor)) throw new Error(`index.html 裡找不到 ${anchor}`);
// 執行環境要在 app.js 之前就位
html = html.replace(anchor, '<script src="runtime/shim.js"></script>\n<script type="module" src="runtime/main.js"></script>\n' + anchor);
writeFileSync(join(out, "index.html"), html);

console.log(`網頁版已產生：${out}`);
