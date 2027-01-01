# 平台：網頁版（自備 API key）

沒有 claude.ai 帳號、或想用 Gemini 的人用這個。同一套頁面和程式，加上 `web/runtime/` 的執行環境：AI 用使用者自己的 Claude 或 Gemini API key 呼叫，資料存在使用者瀏覽器的 IndexedDB。

## 需要

- Claude（Anthropic）或 Gemini（Google）的 API key。費用由使用者的 API 帳戶支付。
  - Claude：https://platform.claude.com/settings/keys
  - Gemini：https://aistudio.google.com/apikey
- Node.js 18 以上（用來產生網頁版）。
- 要放上網的話：GitHub 帳號（用 GitHub Pages），或任何靜態網站主機。

**API key 由使用者自己貼進網頁版的畫面，不要請使用者貼進對話、也不要寫進任何檔案或指令。** key 只存在使用者瀏覽器的 localStorage，直接從瀏覽器送到 Anthropic 或 Google。

## 先問使用者：只在自己電腦用，還是要放上網？

### A. 只在自己電腦用（最簡單）

```bash
git clone https://github.com/hjoru/career-personal-assistant.git
cd career-personal-assistant
node scripts/build-web.mjs
cd web/dist && python3 -m http.server 8080
```

請使用者打開 http://localhost:8080 。要用 `localhost` 打開，不要直接點開檔案（`file://` 下資料庫和附件不能用）。之後每次要用都要先啟動這個伺服器；關掉終端機就停了。

### B. 放上 GitHub Pages（換電腦也能打開）

1. 請使用者在 GitHub 上 **fork** `hjoru/career-personal-assistant`（右上角 Fork）。
2. 在 fork 的 **Settings → Pages**，Source 選 **GitHub Actions**。
3. 到 fork 的 **Actions** 分頁，選「Deploy web version to GitHub Pages」→ **Run workflow**。
4. 跑完後網址是 `https://<帳號>.github.io/career-personal-assistant/`。

這些步驟在使用者的 GitHub 帳號裡做；有 `gh` 指令而且使用者已登入的話，可以代為執行 `gh repo fork`、`gh workflow run pages.yml`，但開啟 Pages 的設定要請使用者自己在網頁上按。

注意：資料存在**瀏覽器**，不是網站上。換電腦或換瀏覽器時資料不會跟過去，要用「匯出備份／匯入備份」搬。

### C. 其他靜態主機

`node scripts/build-web.mjs` 產生的 `web/dist/` 是純靜態檔案，任何靜態主機都能放（Cloudflare Pages、Netlify、Firebase Hosting 等）。放在網域根目錄（例如自己的網域）時，附件預覽也能用。

## 設定 AI

請使用者打開網頁版 → **我的檔案** → 最上面的 **AI 設定**：

1. 選 Claude 或 Gemini。
2. 自己把 API key 貼進「API key」欄位。
3. 按 **儲存並測試**。

## 驗證

1. 頁面是深藍色頂部、橘色按鈕的樣式，上方有「總覽、每週目標……我的檔案」等分頁。
2. 按「儲存並測試」後，顯示「可以使用。這把 key 有 N 個模型可以選」。
3. 在「我的檔案」貼一小段文字當履歷、按「請 Claude 整理」，應該會開始產生摘要（用 Gemini 時按鈕文字一樣）。
4. 往下捲看得到「個資保護」卡片。

## 限制

- Gmail、Google 試算表還不能用（需要 Google 審核 OAuth，還在準備）。
- 靠 Claude in Chrome 的功能（LeetCode 自動同步、claude.ai 分享連結匯入）不提供，畫面上會藏起來。
- 放在子路徑（例如 GitHub Pages 的 `/career-personal-assistant/`）時，工作戰績的附件只能存、不能預覽。
- 語音輸入用瀏覽器的語音辨識；Chrome 會把錄音送到 Google 辨識。

## 常見問題

- **「這把 key 不能用」**：key 打錯、過期，或 API 帳戶沒有額度。請使用者到 key 的網站確認。
- **說找不到模型**：預設的模型可能下架了。到「我的檔案」的「指定模型」選一個列表裡有的。
- **資料不見了**：清除瀏覽器資料、換了瀏覽器，或從不同網址打開（`localhost:8080` 和 `127.0.0.1:8080` 是不同的資料）。
- **GitHub Actions 失敗在 deploy-pages**：Settings → Pages 的 Source 還沒設成 GitHub Actions。
