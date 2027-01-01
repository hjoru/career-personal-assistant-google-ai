# 平台：Gemini Canvas（實驗性）

在 Gemini 的 Canvas 裡執行職涯秘書，不用 API key：Canvas 會用使用者登入的 Gemini 帳號代為呼叫 Gemini。

**實驗性**：Canvas 代填 key 的做法 Google 沒有公開文件，接受哪些模型也會變，隨時可能不能用。要穩定的話，用 claude.ai 或網頁版。

## 為什麼不能直接把 app 貼進 Canvas

Canvas 裡的程式碼是 Gemini **生成**出來的。整個 app 約 640KB，Gemini 沒辦法原樣輸出，只會照它的理解重寫成另一個「類似的」app：風格不同、功能不同，個資遮罩也不是原本的規則。

所以只把 `web/canvas/canvas.html`（約 3KB 的載入頁）放進 Canvas。它負責呼叫 Gemini，其他頁面和程式從 jsDelivr 載入這個 repo 的原始檔，跟 claude.ai 版是同一份。

## 需要

- Google 帳號，能用 Gemini 的 Canvas（網頁版 gemini.google.com）。
- 不用 Node.js、不用 API key。

## 步驟

1. **拿到載入頁**：`web/canvas/canvas.html`。
   - 使用者直接用原作者的版本：用這份就好（程式來源是 `hjoru/career-personal-assistant` 的 `main`）。網址：https://github.com/hjoru/career-personal-assistant/blob/main/web/canvas/canvas.html ，按 Raw 全選複製。
   - 使用者有自己的 fork、或想固定在某個版本：`node scripts/build-canvas.mjs --repo 帳號/repo --ref <commit 或 tag>`，用產生出來的檔案。fork 必須是公開的（jsDelivr 只能讀公開 repo），而且已經 push。
2. **請使用者到 Gemini 開 Canvas，自己把載入頁貼進「程式碼」檢視**（建議做法：程式碼不經過 Gemini 生成，就不會被重寫）：
   1. 在電腦版 gemini.google.com 開一個 Canvas，隨便請它做個東西，例如「建立一個空白的 HTML 頁面」。
   2. Canvas 出現後，按右上角切到 **程式碼** 檢視，把裡面的程式碼全部刪掉，貼上載入頁的完整內容。
   3. 切回 **預覽**。畫面不對時，按右上角的「**顯示控制台**」看錯誤訊息。

   你（AI 代理）不能替使用者操作 Gemini：把載入頁內容和這幾步一起給使用者，請他自己做。

   **不要附加檔案、ZIP 或匯入整個 repo**：Gemini 讀 ZIP 只看得到檔案清單；就算讀得到完整程式碼，請它生成時也會重寫成另一個 app。只需要貼這個載入頁，其他程式它會自己從 jsDelivr 載入。

   找不到程式碼檢視時的備用做法：在對話裡貼上下面這段話，後面接載入頁的**文字**（不是檔案）：

   > 用下面這段 HTML 建立一個 Canvas 網頁。這是一個載入器，會從 jsDelivr 載入完整的 app，所以請不要重寫成別的 app，也不要加 React、Tailwind 或其他樣式。程式碼請照原樣使用。

   不要只要求「一字不改」：Gemini 會說 Canvas 是依指令生成網頁、不保證原樣；說明這是載入器比較有用。
3. **請使用者確認關鍵的部分還在**（用備用做法時特別要看）：註解、排版被改沒關係，但要有 `const apiKey = "";`、`const SRC = "https://cdn.jsdelivr.net/gh/...` 和 `fetch(SRC + "artifact/index.html")`。如果變成另一個 app（例如出現 React、Tailwind、`import React`），改用程式碼檢視自己貼。

## 驗證

1. 預覽先顯示「職涯秘書載入中…」，幾秒後變成深藍色頂部、橘色按鈕的介面，上方有「總覽、每週目標……我的檔案」等分頁。
2. 到「我的檔案」，最上面的「AI 設定」寫著「這個版本在 Gemini Canvas 裡執行……不用 API key」。
3. 往下捲看得到「個資保護」卡片。
4. 貼一小段文字當履歷、按「請 Claude 整理」（按鈕沿用 claude.ai 版的文字），應該會開始產生摘要。
5. 如果「AI 設定」下面出現「這個環境不能存資料」：功能可以用，但關掉頁面資料就沒了，提醒使用者常按「匯出備份」。

## 限制

- 分享 Canvas 給別人時，對方要登入自己的 Gemini 帳號才能用 AI 功能；資料存在各自的瀏覽器。
- Gmail、Google 試算表不能用。
- 靠 Claude in Chrome 的功能（LeetCode 自動同步、claude.ai 分享連結匯入）不提供，畫面上會藏起來。
- 不能選模型；回覆是一次整段出來，不是邊打邊出。
- 工作戰績的附件只能存、不能預覽。
- 資料會經過 Gemini app 處理。Gemini 的活動紀錄有開的話，對話可能被用來改善 Google 的模型；個資保護（預設開）會先把姓名、電話、Email 等換成代號再送出。

## 常見問題

- **一直停在「職涯秘書載入中…」或顯示「載入失敗」**：Canvas 擋掉了從 jsDelivr 載入程式，或使用者的網路連不到 jsDelivr。把畫面上的錯誤訊息記下來回報。
- **按 AI 功能出現「Gemini Canvas 不接受這些模型」**：Canvas 換了主推的模型。請使用者問 Gemini「Canvas 現在呼叫 Gemini API 用哪個模型名稱」，把名稱加到載入頁 `const MODELS = [...]` 的最前面，再請 Gemini 照樣更新 Canvas。
- **更新 repo 之後 Canvas 還是舊版**：jsDelivr 會快取分支一段時間（可能長達半天）。要立即生效，用 `--ref <commit>` 重新產生載入頁、貼一次新的。
- **畫面變成另一種風格（側欄、紫色）**：Gemini 重寫了程式碼。切到程式碼檢視，自己把載入頁貼回去。
