// Gemini Canvas 版呼叫 AI：不用 API key，由 Canvas 代為呼叫 Gemini。
// 實際的 fetch 寫在載入頁（web/canvas/canvas.html）裡，那裡有 Canvas 要的 `const apiKey = "";`；
// 這裡只組請求、換模型重試、整理回覆。介面跟 artifact 的 sample 一樣（見 ai.js 開頭）。
//
// Canvas 只接受它當時主推的模型，名稱不對會回 401/403/404。所以照載入頁的 MODELS 依序試，
// 試成功的記下來，下次先用。這個做法 Google 沒有公開文件，隨時可能改變。
import { asTurns, toBase64, IMG_TYPES, parseJson } from "./ai.js";

const STORE = "jh-canvas-model";
const err = (code, message) => Object.assign(new Error(message || code), { code });
const store = {
  get: () => { try { return localStorage.getItem(STORE) || ""; } catch { return ""; } },
  set: (v) => { try { localStorage.setItem(STORE, v); } catch {} },
};

export function makeCanvasAi(canvas) {
  let good = store.get();
  const order = () => [...new Set([good, ...(canvas?.models || [])].filter(Boolean))];

  async function post(model, body, signal) {
    let r;
    try {
      r = await canvas.ask(model, body, signal);
    } catch (e) {
      if (signal?.aborted || e?.name === "AbortError") throw err("cancelled");
      throw err("network", e?.message);
    }
    let j = {};
    try { j = await r.json(); } catch {}
    return { r, j };
  }

  async function call(input, opts = {}, { json } = {}) {
    if (!canvas?.ask) throw err("unavailable", "找不到 Canvas 的呼叫介面：請用 web/canvas/canvas.html 打開。");
    const contents = asTurns(input).map((t) => ({ role: t.role === "assistant" ? "model" : "user", parts: [{ text: t.content }] }));
    const images = (opts.images || []).filter((b) => IMG_TYPES.includes(b?.type)).slice(0, 4);
    for (const b of images) contents.at(-1).parts.unshift({ inlineData: { mimeType: b.type, data: await toBase64(b) } });

    const plain = { contents };
    if (json) plain.generationConfig = { responseMimeType: "application/json" };
    // 搜尋工具不能和 JSON 模式同時用；Canvas 不支援搜尋時，退回不搜尋
    const withSearch = opts.webSearch ? { contents, tools: [{ google_search: {} }] } : null;

    let last = null;
    for (const model of order()) {
      let { r, j } = await post(model, withSearch || plain, opts.signal);
      if (!r.ok && withSearch && r.status === 400) ({ r, j } = await post(model, plain, opts.signal));
      if (r.ok) {
        good = model;
        store.set(model);
        const cand = j?.candidates?.[0];
        if (["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII"].includes(cand?.finishReason) || j?.promptFeedback?.blockReason) throw err("refused");
        const text = (cand?.content?.parts || []).map((p) => p.text || "").join("");
        if (!text.trim()) throw err("empty_completion");
        if (!json) opts.onText?.({ text });
        const sources = new Map();
        for (const g of cand?.groundingMetadata?.groundingChunks || []) if (g.web?.uri && !sources.has(g.web.uri)) sources.set(g.web.uri, { url: g.web.uri, title: g.web.title || g.web.uri });
        return { text, sources: [...sources.values()], modelApplied: model };
      }
      last = { model, status: r.status, message: j?.error?.message || "" };
      if (![401, 403, 404].includes(r.status)) break; // 額度、伺服器錯誤：換模型也沒用
    }
    if (!last) throw err("model_not_found", "載入頁的 MODELS 是空的。");
    if ([401, 403, 404].includes(last.status)) throw err("model_not_found", `Gemini Canvas 不接受這些模型：${order().join("、")}。請問 Gemini「Canvas 現在用哪個模型」，把名稱加到載入頁 MODELS 的最前面。`);
    if (last.status === 429) throw err("rate_limited", last.message);
    throw err("api_error", `HTTP ${last.status} ${last.message}`.trim());
  }

  const sample = (input, opts) => call(input, opts);
  sample.json = async (input, opts = {}) => parseJson((await call(input, opts, { json: true })).text);
  sample.limits = async () => ({ webSearch: true, images: true });
  return sample;
}
