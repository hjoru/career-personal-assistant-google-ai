// 網頁版才有的畫面：「我的檔案」最上面的 AI 設定（選 Claude / Gemini、貼 API key）、資料備份，
// 還沒設定 key 時的提醒，以及藏起 artifact 才能用的功能（靠 Claude in Chrome 寫回資料庫的那些）。
import { fetchAiStatus, TIERS } from "./ai.js";
import { onGmailState, signInGmail, signOutGmail } from "./gmail.js";

const $ = (id) => document.getElementById(id);
const t = (s, v) => window.JH_I18N?.t?.(s, v) ?? s;

const GSI_STYLE_ID = "jh-gsi-style";
const GSI_CSS = `
.gsi-material-button{user-select:none;-webkit-user-select:none;background-color:#fff;border:1px solid #747775;border-radius:999px;box-sizing:border-box;color:#1f1f1f;cursor:pointer;font-family:Inter,"Roboto","Noto Sans TC",arial,sans-serif;font-size:14px;font-weight:500;height:40px;letter-spacing:.25px;outline:none;overflow:hidden;padding:0 16px 0 12px;position:relative;text-align:center;vertical-align:middle;white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;gap:10px;transition:background-color .2s,box-shadow .2s}
.gsi-material-button:hover:not(:disabled){box-shadow:0 1px 2px 0 rgba(60,64,67,.3),0 1px 3px 1px rgba(60,64,67,.15);background-color:#f8faff}
.gsi-material-button:disabled{cursor:default;opacity:.55}
.gsi-material-button .gsi-material-button-content-wrapper{display:flex;align-items:center;gap:10px}
.gsi-material-button .gsi-material-button-icon{height:18px;width:18px;min-width:18px;display:flex;align-items:center;justify-content:center}
.gsi-material-button .gsi-material-button-contents{font-weight:500;line-height:1}
.gmail-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;background:var(--sunk);border-radius:14px;padding:10px 14px;margin:10px 0}
.gmail-bar .gmail-info{font-size:13px;color:var(--sub);display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.gmail-bar .gmail-info b{color:var(--fg)}
.gmail-bar .gmail-dot{width:8px;height:8px;border-radius:50%;background:var(--muted);flex:none}
.gmail-bar .gmail-dot.on{background:var(--ok)}
.gmail-bar .gmail-err{width:100%;font-size:12.5px;color:var(--bad);margin:0}
:root[data-theme=dark] .gsi-material-button{background-color:#131314;border-color:#8e918f;color:#e3e3e3}
:root[data-theme=dark] .gsi-material-button:hover:not(:disabled){background-color:#1f2125}
@media(prefers-color-scheme:dark){:root:not([data-theme=light]) .gsi-material-button{background-color:#131314;border-color:#8e918f;color:#e3e3e3}:root:not([data-theme=light]) .gsi-material-button:hover:not(:disabled){background-color:#1f2125}}
`;

const GOOGLE_BTN_HTML = `<button class="gsi-material-button" type="button" data-gmail-signin>
  <div class="gsi-material-button-state"></div>
  <div class="gsi-material-button-content-wrapper">
    <div class="gsi-material-button-icon">
      <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style="display:block;width:18px;height:18px">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
        <path fill="none" d="M0 0h48v48H0z"></path>
      </svg>
    </div>
    <span class="gsi-material-button-contents">Sign in with Google</span>
    <span style="display:none">Sign in with Google</span>
  </div>
</button>`;

const BACKUP = `
  <details style="margin-top:14px;background:var(--sunk);border-radius:18px;padding:14px 16px">
    <summary style="cursor:pointer;font-weight:700">備份資料</summary>
    <p class="cap" style="margin:8px 0 10px">資料只存在這個瀏覽器裡。換電腦或清除瀏覽器資料之前，請先匯出備份；附件的原始檔不會包含在備份裡。</p>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm" type="button" id="web-export">匯出備份</button><label class="btn sm" for="web-import" style="cursor:pointer">匯入備份</label><input type="file" id="web-import" hidden accept=".json,application/json"><span class="cap" id="web-backup-status" style="margin:0"></span></div>
  </details>`;

// Gemini Canvas 版：AI 由 Canvas 提供，沒有 key 和模型可以設定
const CANVAS_CARD = `
<div class="card sec" id="web-ai-card">
  <div class="card-head" style="margin-bottom:8px"><span class="tile t2" aria-hidden="true">✦</span><div><h2>AI 設定</h2><p class="cap">這個版本在 Gemini Canvas 裡執行，由 Canvas 代為呼叫 Gemini，不用 API key，用的是你登入的 Gemini 帳號。模型由 Canvas 決定，不能指定。</p></div></div>
  <p class="notice hidden" id="web-memory">這個環境不能存資料：關掉或重新整理頁面，資料就會不見。請常用下面的「匯出備份」存一份，下次打開時再匯入。</p>
${BACKUP}
</div>`;

const CARD = `
<div class="card sec" id="web-ai-card">
  <div class="card-head" style="margin-bottom:8px"><span class="tile t2" aria-hidden="true">✦</span><div><h2>AI 設定</h2><p class="cap">已切換為內建預設 AI（Gemini），直接由伺服器呼叫，不用手動貼上 API key。</p></div></div>
  <div class="gmail-bar" style="margin-top:6px"><div class="gmail-info"><span class="gmail-dot" id="web-ai-dot"></span><span id="web-ai-status">正在檢查預設 AI…</span></div></div>
  <div style="margin-top:14px">
    <h3 style="font-size:14px;margin:0 0 6px">Gmail 連線（唯讀）</h3>
    <div data-gmail-slot></div>
  </div>
${BACKUP}
</div>`;

export function mountSettings({ exportAll, importAll, persistent = true }, { canvas = false } = {}) {
  const md = $("md-card");
  if (!md || $("web-ai-card")) return;
  if (canvas) {
    md.insertAdjacentHTML("beforebegin", CANVAS_CARD);
    md.classList.add("hidden");
    $("web-memory").classList.toggle("hidden", persistent);
    hideArtifactOnly();
    mountBackup(exportAll, importAll);
    return;
  }
  md.insertAdjacentHTML("beforebegin", CARD);

  // 我的檔案的說明：資料存在瀏覽器，不是 artifact
  const lede = md.closest("section")?.querySelector(".lede");
  if (lede) lede.textContent = "上傳履歷、寫下想找的工作，每週目標、職缺推薦、公司研究後的面試準備和模擬面試都會以這份檔案為依據。資料存在這台裝置的瀏覽器裡。";

  hideArtifactOnly();
  mountGmailBars();

  // 「指定模型」選單換成內建支援的 Gemini 模型
  const pick = $("st-model-pick");
  if (pick) {
    const keep = [...pick.options].filter((o) => o.value === "" || o.value === "custom").map((o) => o.outerHTML);
    const list = [...new Set(Object.values(TIERS.builtin))];
    pick.innerHTML = (keep[0] || `<option value="">用上面的等級</option>`) + list.map((id) => `<option value="${id}">${id}</option>`).join("");
    pick.dispatchEvent(new Event("jh-options"));
  }

  // 顯示伺服端預設 AI 狀態（不顯示或傳送任何金鑰）
  fetchAiStatus()
    .then((s) => {
      const dot = $("web-ai-dot");
      const st = $("web-ai-status");
      if (!st || !dot) return;
      if (s.available) {
        dot.classList.add("on");
        st.textContent = `使用中：${s.defaultModel}（已自動套用預設 AI）`;
      } else {
        st.textContent = "尚未設定預設 AI，請在 Settings > Secrets 確認 GEMINI_API_KEY。";
      }
    })
    .catch(() => {
      const st = $("web-ai-status");
      if (st) st.textContent = "無法確認預設 AI 狀態。";
    });

  mountBackup(exportAll, importAll);
}

function mountGmailBars() {
  if (!$(GSI_STYLE_ID)) {
    const st = document.createElement("style");
    st.id = GSI_STYLE_ID;
    st.textContent = GSI_CSS;
    document.head.appendChild(st);
  }
  // Insert inline Gmail connection controls inside Roles -> Job alerts and Pipeline -> Gmail sync
  const jbRow = $("jb-gmail")?.closest(".row");
  if (jbRow && !jbRow.previousElementSibling?.hasAttribute?.("data-gmail-slot")) {
    jbRow.insertAdjacentHTML("beforebegin", `<div data-gmail-slot></div>`);
  }
  const gmRow = $("gm-run")?.closest(".row");
  if (gmRow && !gmRow.previousElementSibling?.hasAttribute?.("data-gmail-slot")) {
    gmRow.insertAdjacentHTML("beforebegin", `<div data-gmail-slot></div>`);
  }

  let busy = false;
  function renderSlot(el, state) {
    const bar = document.createElement("div");
    bar.className = "gmail-bar";

    const info = document.createElement("div");
    info.className = "gmail-info";
    const dot = document.createElement("span");
    dot.className = `gmail-dot${state.connected ? " on" : ""}`;
    info.appendChild(dot);

    const text = document.createElement("span");
    if (!state.ready) {
      text.textContent = "正在檢查 Gmail 連線狀態…";
    } else if (state.connected) {
      const label = document.createElement("span");
      label.textContent = "已連結 Gmail：";
      const email = document.createElement("b");
      email.textContent = state.user?.email || "Google 帳號";
      text.append(label, email);
    } else if (state.hasUserWithoutToken) {
      text.textContent = "Gmail 存取授權已過期，請重新登入 Google 帳號以讀取信件。";
    } else {
      text.textContent = "連結 Gmail 後即可讀取 LinkedIn / Cake 職缺通知信與面試進度（僅唯讀）。";
    }
    info.appendChild(text);
    bar.appendChild(info);

    const actions = document.createElement("div");
    actions.className = "row";
    actions.style.gap = "8px";
    if (state.connected) {
      const outBtn = document.createElement("button");
      outBtn.type = "button";
      outBtn.className = "btn sm";
      outBtn.textContent = "中斷 Gmail 連線";
      outBtn.disabled = busy;
      outBtn.addEventListener("click", async () => {
        busy = true;
        try { await signOutGmail(); } finally { busy = false; }
      });
      actions.appendChild(outBtn);
    } else {
      const wrap = document.createElement("div");
      wrap.innerHTML = GOOGLE_BTN_HTML;
      const inBtn = wrap.firstElementChild;
      inBtn.disabled = busy;
      inBtn.addEventListener("click", async () => {
        busy = true;
        inBtn.disabled = true;
        try { await signInGmail(); } catch {} finally { busy = false; }
      });
      actions.appendChild(inBtn);
    }
    bar.appendChild(actions);

    if (state.notice) {
      const errP = document.createElement("p");
      errP.className = "gmail-err";
      errP.textContent = state.notice;
      bar.appendChild(errP);
    }

    el.replaceChildren(bar);
  }

  onGmailState((state) => {
    for (const el of document.querySelectorAll("[data-gmail-slot]")) {
      renderSlot(el, state);
    }
  });
}

function mountBackup(exportAll, importAll) {
  $("web-export").addEventListener("click", async () => {
    const data = await exportAll();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = `career-assistant-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    $("web-backup-status").textContent = t("已匯出。");
  });
  $("web-import").addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const st = $("web-backup-status");
    if (!confirm(t("匯入會覆蓋同一筆的資料，確定要匯入嗎？"))) return;
    try {
      const n = await importAll(JSON.parse(await f.text()));
      st.textContent = t("匯入了 {0} 筆資料。", [n]);
    } catch (err) {
      st.textContent = t("匯入失敗：{0}", [err.message || err.code]);
    }
  });
}

// 藏起只有 claude.ai artifact 能用的功能：它們靠 Claude in Chrome 把資料寫回 artifact 的資料庫
function hideArtifactOnly() {
  for (const h of document.querySelectorAll(".card h2")) {
    if (h.textContent.trim() === "從 LeetCode 自動同步") h.closest(".card")?.classList.add("hidden");
  }
  $("ci-links")?.parentElement?.classList.add("hidden");
  $("ls-chrome")?.closest("div[style]")?.classList.add("hidden");
}
