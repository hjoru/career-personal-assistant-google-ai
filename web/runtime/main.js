// 網頁版執行環境：提供 app.js 需要的 db、sample、tts、dictation、assets、mcp（Gmail）。
// Google 試算表連接器尚未啟用。
import { openLocalDb } from "./db-local.js";
import { makeAi } from "./ai.js";
import { makeTts, makeDictation } from "./speech.js";
import { mountSettings } from "./settings-ui.js";
import { createGmailMcp, initGmailAuth } from "./gmail.js";

const unavailable = (cap) => Object.assign(new Error(`${cap} 在網頁版還不能用`), { code: "unavailable" });

async function start() {
  initGmailAuth();
  let store = null;
  try {
    store = await openLocalDb();
  } catch (e) {
    console.error("資料庫打不開", e);
  }
  // 模擬面試時用那場設定的語言，其他地方跟著介面語言
  const dictLang = () => (location.hash === "#practice" ? document.getElementById("pr-lang")?.value : window.JH_I18N?.lang) === "en" ? "en-US" : "zh-TW";
  const caps = {
    db: store?.api || null,
    assets: store?.assets || null,
    sample: makeAi(),
    tts: makeTts(),
    dictation: makeDictation(dictLang),
    mcp: createGmailMcp(),
  };
  window.__jhRuntime.done({
    use: async (cap) => {
      if (!caps[cap]) throw unavailable(cap);
      return caps[cap];
    },
  });
  if (store) mountSettings(store);
  // 相對路徑：放在子路徑（例如 GitHub Pages 的 /repo/）也註冊得到；不過附件網址是 /_blob/…，只有放在網域根目錄時預覽得到
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch((e) => console.warn("附件預覽無法使用", e));
}

start();
