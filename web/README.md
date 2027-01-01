# 網頁版（開發中）

讓沒有 claude.ai 帳號的人也能用職涯秘書。網頁版和 artifact 版共用同一份 `artifact/` 的頁面和程式；這個資料夾只放網頁版的「執行環境」，提供 artifact 原本由 claude.ai 給的能力。

| artifact 版（claude.ai） | 網頁版 |
|---|---|
| 呼叫 Claude，用 claude.ai 方案的額度 | 使用者自備 API key，可選 Claude 或 Gemini（`runtime/ai.js`） |
| artifact 的資料庫 | 這台裝置瀏覽器的 IndexedDB（`runtime/db-local.js`），可匯出／匯入備份 |
| 附件存成 artifact 的檔案 | 存在 IndexedDB，由 service worker 提供 `/_blob/<id>`（`sw.js`） |
| 朗讀、語音輸入 | 瀏覽器內建的 Web Speech API（`runtime/speech.js`） |
| Gmail、Google 試算表連接器 | 還沒有（之後接 Google 授權） |
| 靠 Claude in Chrome 的功能（LeetCode 同步、claude.ai 分享連結） | 不提供，畫面上會藏起來 |

## 本機執行

```bash
node scripts/build-web.mjs      # 產生 web/dist/
cd web/dist && python3 -m http.server 8080
```

打開 http://localhost:8080 ，到「我的檔案」最上面的 AI 設定貼上 API key。service worker 只能在 `localhost` 或 HTTPS 下運作。

## 隱私與安全

- API key 只存在使用者瀏覽器的 localStorage，直接從瀏覽器送到 Anthropic 或 Google，不經過其他伺服器。
- 資料存在使用者自己的瀏覽器；清除瀏覽器資料會一起刪掉，請提醒使用者匯出備份。
- 語音輸入用的是瀏覽器的語音辨識。Chrome 會把錄音送到 Google 的伺服器辨識。
- 使用者上傳的附件回傳時一律帶 `Content-Security-Policy: sandbox`，檔案裡的程式碼不會執行。

## 結構

```
web/
  runtime/
    shim.js         在 app.js 之前載入，先放好 window.claude.use
    main.js         組裝 db、sample、tts、dictation、assets
    db-local.js     類似 Firestore 介面的本機資料庫
    ai.js           Claude（@anthropic-ai/sdk）與 Gemini（@google/genai）
    speech.js       朗讀、語音輸入
    settings-ui.js  AI 設定、備份、還沒設定 key 的提醒（Canvas 版只有說明和備份）
    canvas-main.js  Gemini Canvas 版的入口：AI 由 Canvas 代為呼叫，不能存資料時改放記憶體
    canvas-ai.js    Gemini Canvas 版呼叫 Gemini：依序試載入頁的 MODELS，記住能用的
    idb.js          IndexedDB 小工具
  sw.js             附件的 service worker
  canvas/
    canvas.html     放進 Gemini Canvas 的載入頁（約 3KB），其他程式從 jsDelivr 載入；見 install/platforms/gemini-canvas.md
scripts/build-web.mjs
```
