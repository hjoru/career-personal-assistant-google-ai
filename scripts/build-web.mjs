// 產生網頁版：把 artifact/ 的頁面和程式，加上 web/ 的執行環境，組成 web/dist/。
// 在輸出 web/dist/ 時把 UI 中的 Claude 文案轉成中性的 AI，不改動上游 artifact/。
//   node scripts/build-web.mjs
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "artifact");
const out = join(root, "web", "dist");

// 保留必要的技术識別字與外部匯入格式名稱（例如 .jsonl / 分享連結 / 執行期介面）
const PROTECTED_PATTERNS = [
  /self\.claude\b/g,
  /window\.claude\b/g,
  /claude:search/g,
  /~\/\.claude\/projects\//g,
  /https:\\\/\\\/claude\\\.ai\\\/share\\\//g,
  /https:\/\/claude\.ai\/share\//g,
  /claude\.ai/g,
  /Claude Code/g,
  /Claude in Chrome/g,
  /claude-(?:opus|sonnet|haiku|fable|mythos)-[0-9a-z.-]+/gi,
  /Claude (?:Opus|Sonnet|Haiku|Fable|Mythos) [0-9.]+/g,
  /「Claude[:：]/g,
  /\?\s*"Claude"\s*:/g,
  /:\s*"Claude"/g,
  /Me\|Claude/g,
  /我\|Claude/g,
];

function neutralizeClaudeCopy(text, { isHtml = false, isApp = false, isI18n = false } = {}) {
  const saved = [];
  const protect = (m) => {
    const token = `__JH_KEEP_${saved.length}__`;
    saved.push(m);
    return token;
  };

  let s = text;

  // 先把已知的 Claude 桌面版／對話／模型範例句型轉為中性說法
  if (isHtml) {
    s = s.replace(/<h2>Claude 模型<\/h2>/g, "<h2>AI 模型</h2>");
    s = s.replace(
      /<select id="st-model-pick">[\s\S]*?<\/select>/,
      `<select id="st-model-pick">
            <option value="">不指定，用左邊的等級</option>
            <option value="gemini-helium">gemini-helium（預設：面試／深度分析）</option>
            <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite（快速擷取／評分）</option>
          </select>`
    );
    s = s.replace(/placeholder="輸入模型 ID，例：claude-sonnet-5-6"/g, 'placeholder="輸入模型 ID，例：gemini-helium"');
    s = s.replace(/請用 Chrome 或新版 Claude 桌面版/g, "請用 Chrome 等支援語音輸入的瀏覽器");
  }
  if (isApp) {
    s = s.replace(/請用 Chrome 或新版 Claude 桌面版/g, "請用 Chrome 等支援語音輸入的瀏覽器");
    s = s.replace(/例：claude-sonnet-5-6。/g, "例：gemini-helium。");
    s = s.replace(/重新登入 claude\.ai。/g, "重新登入。");
  }
  if (isI18n) {
    s = s.replace(/Claude models/g, "AI models");
    s = s.replace(/Claude model/g, "AI model");
    s = s.replace(/Claude 模型/g, "AI 模型");
    s = s.replace(/請用 Chrome 或新版 Claude 桌面版/g, "請用 Chrome 等支援語音輸入的瀏覽器");
    s = s.replace(/Chrome or the latest Claude desktop app/g, "a browser that supports voice input such as Chrome");
    s = s.replace(/Claude desktop app/g, "a supported browser");
    s = s.replace(/e\.g\. claude-sonnet-5-6/g, "e.g. gemini-helium");
    s = s.replace(/例：claude-sonnet-5-6/g, "例：gemini-helium");
  }

  for (const re of PROTECTED_PATTERNS) {
    s = s.replace(re, protect);
  }

  // 把剩餘面對使用者的獨立 "Claude" 替換為 "AI"
  // 特別處理英文句中 "Claude " / "Claude's" / "Claude," 等，以及中文 "請 Claude "、"Claude 正在"、"Claude 的"
  s = s.replace(/請 Claude /g, "請 AI ");
  s = s.replace(/讓 Claude /g, "讓 AI ");
  s = s.replace(/給 Claude /g, "給 AI ");
  s = s.replace(/用 Claude /g, "用 AI ");
  s = s.replace(/和 Claude /g, "和 AI ");
  s = s.replace(/與 Claude /g, "與 AI ");
  s = s.replace(/由 Claude /g, "由 AI ");
  s = s.replace(/使用 Claude/g, "使用 AI");
  s = s.replace(/Claude's/g, "AI's");
  s = s.replace(/\bClaude\b/g, "AI");

  // 還原保留的識別字與格式名稱
  s = s.replace(/__JH_KEEP_(\d+)__/g, (_, i) => saved[Number(i)]);
  return s;
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

for (const f of ["lib.js", "pii.js", "skills.js", "i18n.js"]) {
  cpSync(join(src, f), join(out, f));
}

writeFileSync(join(out, "app.js"), neutralizeClaudeCopy(readFileSync(join(src, "app.js"), "utf8"), { isApp: true }));
writeFileSync(join(out, "i18n-en.js"), neutralizeClaudeCopy(readFileSync(join(src, "i18n-en.js"), "utf8"), { isI18n: true }));

cpSync(join(root, "web", "runtime"), join(out, "runtime"), { recursive: true });
cpSync(join(root, "web", "sw.js"), join(out, "sw.js"));

let html = readFileSync(join(src, "index.html"), "utf8");
const anchor = '<script src="lib.js"></script>';
if (!html.includes(anchor)) throw new Error(`index.html 裡找不到 ${anchor}`);
// 執行環境要在 app.js 之前就位
html = html.replace(anchor, '<script src="runtime/shim.js"></script>\n<script type="module" src="runtime/main.js"></script>\n' + anchor);
html = neutralizeClaudeCopy(html, { isHtml: true });
writeFileSync(join(out, "index.html"), html);

console.log(`網頁版已產生：${out}`);
