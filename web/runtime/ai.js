// 網頁版呼叫 AI：走伺服端內建的 Gemini AI（/api/ai/generate），不需要使用者貼 API key。
// 介面跟 artifact 的 sample 一樣：
//   sample(輸入, { onText, signal, webSearch, images, effort, model, modelTier }) -> { text, sources, modelApplied }
//   sample.json(輸入, 同上) -> 解析好的 JSON
//   sample.limits() -> { webSearch, images }
// 輸入可以是一段文字，或對話陣列 [{ role: "user" | "assistant", content: "..." }]。

const STORE = "jh-ai";

export const TIERS = {
  builtin: { complex: "gemini-helium", default: "gemini-helium", quick: "gemini-3.5-flash-lite" },
};
export const PROVIDERS = {
  builtin: { name: "預設 AI（Gemini）", prefix: "gemini-" },
};

const err = (code, message) => Object.assign(new Error(message || code), { code });

export function loadConfig() {
  return { provider: "builtin", keys: {} };
}

export function saveConfig() {
  try { localStorage.removeItem(STORE); } catch {}
}

export async function fetchAiStatus() {
  const res = await fetch("/api/ai/status", { cache: "no-store" });
  if (!res.ok) throw err("api_error", `HTTP ${res.status}`);
  return res.json();
}

export async function toBase64(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}
export const IMG_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];

export function asTurns(input) {
  if (typeof input === "string") return [{ role: "user", content: input }];
  const turns = (Array.isArray(input) ? input : []).map((t) => ({ role: t.role === "assistant" ? "assistant" : "user", content: String(t.content ?? "") }));
  if (!turns.length || turns[0].role !== "user") turns.unshift({ role: "user", content: "（開始）" });
  return turns;
}

export function parseJson(text) {
  const t = String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try { return JSON.parse(t); } catch {}
  const starts = ["{", "["].map((c) => t.indexOf(c)).filter((i) => i >= 0);
  const i = starts.length ? Math.min(...starts) : -1;
  const j = Math.max(t.lastIndexOf("}"), t.lastIndexOf("]"));
  if (i >= 0 && j > i) try { return JSON.parse(t.slice(i, j + 1)); } catch {}
  throw err("invalid_json");
}

// ── 伺服端內建預設 Gemini AI ──
async function builtinSample(model, input, opts, { json } = {}) {
  const turns = asTurns(input);
  const blobs = (opts.images || []).filter((b) => IMG_TYPES.includes(b?.type)).slice(0, 4);
  const images = [];
  for (const b of blobs) {
    images.push({ mimeType: b.type, data: await toBase64(b) });
  }
  const wantStream = !json && typeof opts.onText === "function";

  let res;
  try {
    res = await fetch("/api/ai/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: opts.signal,
      body: JSON.stringify({
        turns,
        images,
        json: Boolean(json),
        stream: wantStream,
        opts: {
          model,
          modelTier: opts.modelTier,
          effort: opts.effort,
          webSearch: Boolean(opts.webSearch),
        },
      }),
    });
  } catch (e) {
    if (opts.signal?.aborted || e?.name === "AbortError") throw err("cancelled");
    throw err("network", e?.message || String(e));
  }

  if (wantStream && res.ok && res.headers.get("content-type")?.includes("text/event-stream") && res.body) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let text = "";
    let sources = [];
    let modelApplied = model;

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";
        for (const chunk of parts) {
          const line = chunk.split("\n").find((l) => l.startsWith("data:"));
          if (!line) continue;
          const payload = JSON.parse(line.slice(5).trim());
          if (payload.error) throw err(payload.error.code || "api_error", payload.error.message);
          if (payload.delta) {
            text += payload.delta;
            opts.onText?.({ text });
          }
          if (payload.done) {
            text = payload.text || text;
            sources = Array.isArray(payload.sources) ? payload.sources : [];
            modelApplied = payload.modelApplied || modelApplied;
          }
        }
      }
    } catch (e) {
      if (opts.signal?.aborted || e?.name === "AbortError") throw err("cancelled");
      if (e?.code) throw e;
      throw err("api_error", e?.message || String(e));
    }

    if (!text.trim()) throw err("empty_completion");
    return { text, sources, modelApplied };
  }

  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    throw err(data?.code || "api_error", data?.message || `HTTP ${res.status}`);
  }
  if (!data?.text?.trim()) throw err("empty_completion");
  return {
    text: data.text,
    sources: Array.isArray(data.sources) ? data.sources : [],
    modelApplied: data.modelApplied || model,
  };
}

// ── 對外的 sample ──
export function makeAi() {
  async function call(input, opts = {}, extra) {
    const requested = typeof opts.model === "string" && Object.values(TIERS.builtin).includes(opts.model.trim())
      ? opts.model.trim()
      : "";
    return builtinSample(requested, input, opts, extra);
  }
  const sample = (input, opts) => call(input, opts);
  sample.json = async (input, opts = {}) => parseJson((await call(input, opts, { json: true })).text);
  sample.limits = async () => ({ webSearch: true, images: true });
  return sample;
}

export async function listModels() {
  return [...new Set(Object.values(TIERS.builtin))];
}
