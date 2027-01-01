// Gemini Canvas 版的執行環境：跟 main.js 一樣提供 db、sample、tts、dictation，
// 差別是 AI 由 Canvas 代為呼叫（不用 API key），而且沒有 service worker（附件只能存、不能預覽）。
// 由 web/canvas/canvas.html 從 jsDelivr 載入。
import { openLocalDb } from "./db-local.js";
import { makeCanvasAi } from "./canvas-ai.js";
import { makeTts, makeDictation } from "./speech.js";
import { mountSettings } from "./settings-ui.js";

const unavailable = (cap) => Object.assign(new Error(`${cap} 在 Gemini Canvas 版還不能用`), { code: "unavailable" });

async function start() {
  let store = null;
  try {
    store = await openLocalDb();
  } catch (e) {
    // Canvas 的預覽可能不讓用 IndexedDB：改成只放記憶體，畫面上會提醒要匯出備份
    console.warn("IndexedDB 不能用，資料只放在記憶體", e);
    store = await openLocalDb({ memory: true });
  }
  const dictLang = () => (location.hash === "#practice" ? document.getElementById("pr-lang")?.value : window.JH_I18N?.lang) === "en" ? "en-US" : "zh-TW";
  const caps = {
    db: store.api,
    assets: store.assets,
    sample: makeCanvasAi(window.__jhCanvas),
    tts: makeTts(),
    dictation: makeDictation(dictLang),
    mcp: null,
  };
  window.__jhRuntime.done({
    use: async (cap) => {
      if (!caps[cap]) throw unavailable(cap);
      return caps[cap];
    },
  });
  mountSettings(store, { canvas: true });
}

start();
