---
name: claude-artifact-to-aistudio
description: 將依賴 claude.ai Artifact 執行環境（window.claude.use、db、sample、mcp、dictation、tts）的靜態專案，改寫為運行於 Google AI Studio（Express 伺服端 + Gemini Interactions API + IndexedDB + Gmail OAuth）的網頁應用之方法與避坑指南。
---

# Claude Artifact 改寫為 Google AI Studio 網頁應用指南

這份 skill 整理將 `claude.ai` Artifact 專案（透過 `window.claude.use(cap)` 呼叫資料庫、AI、連接器與語音）遷移到 **Google AI Studio**（Node.js / Express + Gemini API）時的核心技巧、建築分層與實際踩坑清單。

## 核心原則

1. **優先用轉接層（Shim）隔離，盡量不改動上游核心檔案**：保留 `artifact/` 裡的商業邏輯、UI 與單元測試，在 `web/runtime/` 實作同介面能力的瀏覽器／伺服端轉接，透過建置腳本（`scripts/build-web.mjs`）在輸出 `web/dist/` 時注入。
2. **保留測試相容性**：若上游測試（如 `artifact/*.test.js`）使用 CommonJS `require()`，根目錄 `package.json` **不要**加上 `"type": "module"`；`server.js` 用 CommonJS，建置腳本用 `.mjs`，瀏覽器模組用 ESM。
3. **金鑰永遠留在伺服端**：不要在畫面中製作 API key 輸入框，也不要把 `GEMINI_API_KEY` 放進前端或 `localStorage`。在 AI Studio 由 **Settings > Secrets** 注入 `process.env.GEMINI_API_KEY`，並在 `metadata.json` 宣告 `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`。

## 步驟一：建立 `window.claude.use(cap)` 轉接層

在 `web/dist/index.html` 的主程式（`lib.js` / `app.js`）載入前，先注入 `runtime/shim.js` 與 `runtime/main.js`，逐一接上原本的 capabilities：

| Artifact Capability | AI Studio 替代實作 | 關鍵細節 |
|---|---|---|
| `db` / `assets` | 瀏覽器 IndexedDB（`db-local.js`、`idb.js`、`sw.js`） | 保持 Firestore 風格的 `doc`/`collection`/`onSnapshot` 介面，並加上 JSON 匯出／匯入備份。 |
| `sample` | Express `/api/ai/generate` + `@google/genai` Interactions API（`ai.interactions.create`） | 支援純文字、JSON、多輪對話、圖片與 SSE 串流，設定 `store: false`。 |
| `mcp`（Gmail） | Firebase Auth（Client-side Google OAuth）+ Gmail REST API | 申請 `gmail.readonly` 唯讀權限，access token **只保留在記憶體**（不寫入 `localStorage`/`sessionStorage`），實作上游需要的 `search_threads`（`THREAD_VIEW_IDS_ONLY` / `THREAD_VIEW_SUMMARY`）與 `get_thread`（MIME base64url 解碼與 HTML fallback）。 |
| `dictation` / `tts` | 瀏覽器 Web Speech API | 在 `metadata.json` 加入 `"requestFramePermissions": ["microphone"]`，並在 `onerror` 時**先送出 `state: "idle"` 再 reject**，避免錄音狀態卡死。 |

## 步驟二：伺服端 AI 路由與 Free Tier 容錯

1. **雙模型智慧分流**：
   - 單輪結構化 JSON 擷取／評分、或明確指定 `modelTier: "quick"` → 快速模型（如 `gemini-3.5-flash-lite`）。
   - 多輪對話（如模擬面試，**即使 `effort: "low"` 也要檢查 `turns.length > 1` 或 `stream`**）、深度分析與公司研究 → 主模型（如 `gemini-helium`）。
2. **即時網頁搜尋 429 自動備援**：
   - Free Tier 金鑰使用 `google_search` grounding 時容易遇到 HTTP `429`。
   - 偵測到 `wantsWebSearch && isQuotaOrRateError(err)` 時，自動移除 search tool 重試一次，回傳 `sources: []` 與 `webSearchFallback: true`，並在非 JSON 回應開頭加上明確提醒，讓使用者知道這份內容未附即時來源連結。
3. **健康狀態端點**：
   - 提供 `GET /api/ai/status`，只回傳 `{ available, provider, defaultModel, fastModel, tiers }`，**絕不回傳金鑰或敏感資訊**。

## 步驟三：建置期文案去品牌化（不破壞 i18n 與測試）

在 `scripts/build-web.mjs` 複製到 `web/dist/` 時，對 `index.html`、`app.js` 與 `i18n-en.js` 做一次性轉換：

1. **先保護必要識別字與匯入格式**：用暫存 placeholder 保護 `window.claude`、`self.claude`、`claude:search`、`Claude Code`、`claude.ai/share/`、`~/.claude/projects/`、對話角色解析規則（如 `我|Claude`）。
2. **再替換面向使用者的文案**：將獨立的 `Claude` 轉為中性的 `AI`（含 `Claude's` → `AI's`、`Claude 模型` → `AI 模型`、範例模型 ID 改為 Gemini 模型名稱）。
3. **保持中英文 key 同步**：因為 `i18n.js` 會拿中文原文去查 `i18n-en.js`，三個檔案必須套用同一組轉換邏輯。
4. **避免寬鬆正則誤傷**：例如保護對話標籤時要用 `/「Claude[:：]/g`，不要用 `/Claude[:：]/g`（否則會誤保英文 `instructs Claude:`）。

## 步驟四：實際踩過的雷（避坑檢查表）

- **Express 5 + Node 22 的 SSE 提前中斷（`empty_completion`）**
  - *原因*：`express.json()` 讀完 POST body 後，`req.destroyed` 已經是 `true`；若在串流迴圈檢查 `if (req.destroyed) break;`，會在讀到任何模型輸出前就中斷。
  - *解法*：改用 `let clientClosed = false; res.on("close", () => { if (!res.writableEnded) clientClosed = true; });`。
- **HTTP `402` 與 `429` 錯誤訊息誤判**
  - *原因*：`402 prepayment credits are depleted` 訊息裡常含 `"rate limits"`，而 `429` Free Tier 配額訊息裡常含 `"plan and billing details"`，太寬的 regex 會互相誤判。
  - *解法*：將 `402` 判斷收斂到 `status === 402 || /prepayment credits are depleted/i`，並且優先於 `429` 判斷。
- **跨語系 UI 隱藏與選單問題**
  - 隱藏網頁版不適用的功能卡片時，用**元素 ID**（如 `document.getElementById("lc-sync-copy")?.closest(".card")`），不要比對中文標題文字，避免英文預設瀏覽器下失效。
  - 重寫 `<select>` 預設選項時，直接寫入原始中文 `<option>` 文字，不要複製已被 `i18n.js` 翻譯過的 `outerHTML`。
- **測試與目錄分離**
  - 若專案的單元測試會掃描 `skills/` 底下每個資料夾驗證與 `artifact/skills.js` 是否一致，不要把與 App 無關的新 skill 放進 `skills/`，可改放在 `docs/skills/`。

## 步驟五：清理舊檔、驗證與文件更新

1. **清理未引用的殘留檔**：先 `grep` 確認零引用後，再移除舊平台的安裝檔、畫布載入頁、BYOK 文件與死分支（如 `install/`、`web/canvas/`、`web/runtime/canvas-*.js`、`scripts/build-canvas.mjs`、`artifact/capabilities.json`、`.github/`）。
2. **四層驗證**：
   - `npm run build` + `node --check` 檢查所有 JS（含 `web/dist/app.js` 與 `web/dist/i18n-en.js`）
   - `npm test` 確認所有單元測試通過
   - 實際呼叫 `/api/ai/status` 與 `/api/ai/generate`（測 JSON 快速分流、多輪 SSE 串流維持主模型、`webSearch` 429 備援）
   - 用 headless Chromium 驗證主要頁面截圖、確認沒有殘留不該出現的文案或未隱藏卡片
3. **更新 README 與截圖去識別化**：
   - 快速開始流程改為 Google AI Studio（`BUILD → New app` → `+` → `Import from GitHub` → 建立 API key → `Settings > Secrets` 設定 `GEMINI_API_KEY` → `Publish` 部署）。
   - 放入 README 的後台截圖務必先裁切／遮罩個人專案名稱、專案 ID、建立日期、帳號 Email 與其他 App 縮圖。
