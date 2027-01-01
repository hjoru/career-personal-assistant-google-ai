---
name: install-career-assistant
description: 安裝職涯秘書（Career Personal Assistant）到使用者選的 AI 平台。使用者說「幫我安裝職涯秘書」「install career assistant」，或要把這個 repo 的 app 裝到 claude.ai、Gemini、自己的網頁時使用。先問清楚平台，再照 platforms/ 裡對應的文件一步一步做，最後一定要驗證。
---

# 安裝職涯秘書

職涯秘書是一個單頁 app（`artifact/` 裡的 HTML 和 JS）。它需要「呼叫 AI」和「存資料」兩種能力，每個平台用不同方式提供，所以安裝步驟依平台而不同。

這份 skill 給 AI 代理（Claude Code 等能讀檔、執行指令的工具）照著做；使用者只要說「幫我安裝職涯秘書」。

## 第一步：問使用者用哪個平台

先問，不要自己猜。照下表說明差別，讓使用者選：

| 平台 | 要什麼 | AI 費用 | 文件 |
|---|---|---|---|
| claude.ai（建議） | claude.ai 帳號（Pro 以上）＋ Claude Code | 用 claude.ai 方案的額度，不用 API key | [platforms/claude-artifact.md](platforms/claude-artifact.md) |
| 網頁版 | Claude 或 Gemini 的 API key、Node.js | 使用者的 API 帳戶付費 | [platforms/web-api-key.md](platforms/web-api-key.md) |
| Gemini Canvas（實驗性） | Google 帳號 | 用登入的 Gemini 帳號，不用 API key | [platforms/gemini-canvas.md](platforms/gemini-canvas.md) |

使用者不確定時，問他：「你有 claude.ai 的付費帳號嗎？」有的話選 claude.ai；沒有、但有（或願意申請）API key 的話選網頁版；只有 Google 帳號、不想申請 key 的話選 Gemini Canvas，並先說清楚它是實驗性的。

## 每個平台都要遵守

- **不要碰使用者的 API key 或密碼**：不要請使用者把 key 貼進對話，也不要寫進檔案或指令。需要 key 的平台，請使用者自己在 app 的畫面裡填。
- **不要替使用者分享或公開**：建立出來的東西一開始只有使用者看得到；要不要分享由使用者自己決定。
- **檔案要完整**：`artifact/` 裡這 7 個檔案缺一不可：`index.html`、`app.js`、`lib.js`、`pii.js`、`skills.js`、`i18n.js`、`i18n-en.js`。少一個 app 就會壞（例如少了 `pii.js`，送給 AI 前的個資遮罩不能用）。
- **一定要驗證**：照該平台文件最後的「驗證」做完，確認真的打得開、AI 真的有回應，才算裝好。驗證失敗就照文件的「常見問題」處理，處理不了就老實告訴使用者卡在哪一步。
- **用使用者的語言回答**；跟使用者說話時，用「建立」「更新」，不要說「發布」（使用者會以為公開了）。

## 裝好之後告訴使用者

1. 打開的方式（連結或檔案），建議加到書籤。
2. 第一件事：到「我的檔案」上傳履歷、寫下想找的工作，再按「請 Claude 整理」（Gemini 平台按鈕一樣）。
3. 個資保護預設是開的：送給 AI 前會先把姓名、電話、Email 等換成代號。
4. 這個平台有哪些功能不能用（看該平台文件的「限制」）。
