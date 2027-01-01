# 平台：claude.ai（Claude Artifact）

把 `artifact/` 建立成使用者自己的 Claude Artifact。AI 呼叫用使用者 claude.ai 方案的額度，不用 API key；資料存在 artifact 的資料庫，只有使用者自己看得到。功能最完整的平台。

## 需要

- claude.ai 帳號，建議 Pro 以上（分析、模擬面試都會用到額度）。
- Claude Code，用同一個 claude.ai 帳號登入，而且有 Claude Artifacts 的工具（工具名稱類似 `publish_files`、`declare_capabilities`）。[Claude 桌面版](https://claude.ai/download)上方的 **Code** 分頁就是 Claude Code。
- 只在 claude.ai 網頁上聊天、沒有 Claude Code 的話，沒辦法建立多檔案的 artifact。請使用者改用桌面版的 Code 分頁。

先檢查自己有沒有 Artifacts 工具；沒有的話停下來，告訴使用者要在 Claude 桌面版的 Code 分頁、用 claude.ai 帳號登入後再試。

## 步驟

1. **取得檔案**：在使用者選的資料夾裡下載 repo。

   ```bash
   git clone https://github.com/hjoru/career-personal-assistant.git
   ```

   沒有 git 的話，下載 `https://github.com/hjoru/career-personal-assistant/archive/refs/heads/main.zip` 解壓縮。

2. **建立 artifact**：把 `artifact/` 裡這 7 個檔案建立成一個 artifact，路徑保持原檔名：

   `index.html`、`app.js`、`lib.js`、`pii.js`、`skills.js`、`i18n.js`、`i18n-en.js`

   標題：「職涯秘書 Career Personal Assistant」。不要上傳 `*.test.js`、`capabilities.json`。

3. **宣告能力**：照 `artifact/capabilities.json` 宣告 capabilities（資料庫、呼叫 Claude、Gmail 和 Google 試算表、朗讀、語音輸入、附件）。內容照抄，不要增減。

4. **給使用者連結**：`https://claude.ai/artifact/...`。告訴使用者這份 artifact 只有他自己看得到。

## 驗證

建立完成後，用 Artifacts 工具確認，再請使用者自己打開確認：

1. 列出 artifact 的檔案，7 個都在，大小跟本機的檔案一致。
2. 請使用者打開連結：頁面是深藍色頂部、橘色按鈕的樣式，上方有「總覽、每週目標……我的檔案」等分頁。
3. 到「我的檔案」，往下捲應該看得到「個資保護」卡片（沒有的話是 `pii.js` 沒上傳）。
4. 在「我的檔案」貼一小段文字當履歷、按「請 Claude 整理」，第一次 claude.ai 會問要不要允許，允許後應該會開始產生摘要。

## 限制

- 只有 artifact 擁有者能用自己的資料；分享給別人時，別人看到的是他自己的空白資料。
- Gmail、Google 試算表要使用者在 claude.ai 連上對應的連接器（Settings → Connectors）才能用，沒連也不影響其他功能。

## 之後更新版本

在 repo 資料夾 `git pull`，再把有變動的檔案更新到**同一個** artifact（用原本的 artifact，不要新建；新建的話資料不會跟過去）。

## 常見問題

- **頁面一片空白或按鈕沒反應**：通常是少了某個檔案。列出 artifact 的檔案，對照上面 7 個補齊。
- **按 AI 功能說沒有權限**：capabilities 沒宣告完整，照 `capabilities.json` 重新宣告。
- **說找不到 Artifacts 工具**：不是在 Claude Code 裡，或沒用 claude.ai 帳號登入。
