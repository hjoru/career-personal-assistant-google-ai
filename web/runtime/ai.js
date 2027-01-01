// 網頁版呼叫 AI：預設走伺服端內建的 Gemini AI（/api/ai/generate），不需要使用者貼 API key。
// 介面跟 artifact 的 sample 一樣：
//   sample(輸入, { onText, signal, webSearch, images, effort, model, modelTier }) -> { text, sources, modelApplied }
//   sample.json(輸入, 同上) -> 解析好的 JSON
//   sample.limits() -> { webSearch, images }
// 輸入可以是一段文字，或對話陣列 [{ role: "user" | "assistant", content: "..." }]。

const ANTHROPIC_SDK = "https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.25.0/+esm";
const STORE = "jh-ai";

export const TIERS = {
  builtin: { complex: "gemini-helium", default: "gemini-helium", quick: "gemini-3.5-flash-lite" },
  claude: { complex: "claude-fable-5-2", default: "claude-opus-5-6", quick: "claude-haiku-5-5" },
};
export const PROVIDERS = {
  builtin: { name: "預設 AI（Gemini）", prefix: "gemini-" },
  claude: { name: "Claude", keyUrl: "https://platform.claude.com/settings/keys", prefix: "claude-" },
};

const err = (code, message) => Object.assign(new Error(message || code), { code });

export function loadConfig() {
  try {
    const c = JSON.parse(localStorage.getItem(STORE) || "{}");
    const keys = c.keys && typeof c.keys === "object" ? c.keys : {};
    // 預設使用伺服端內建 Gemini AI；只有之前明確設定過 Claude key 且選了 claude 時才沿用
    if (c.provider === "claude" && keys.claude) {
      return { provider: "claude", keys };
    }
    return { provider: "builtin", keys };
  } catch {
    return { provider: "builtin", keys: {} };
  }
}

export function saveConfig(c) {
  localStorage.setItem(STORE, JSON.stringify({ provider: c.provider, keys: c.keys }));
}

export async function fetchAiStatus() {
  const res = await fetch("/api/ai/status", { cache: "no-store" });
  if (!res.ok) throw err("api_error", `HTTP ${res.status}`);
  return res.json();
}

function pickModel(provider, opts) {
  const m = String(opts.model || "");
  if (m && m.startsWith(PROVIDERS[provider].prefix)) {
    if (provider !== "builtin" || Object.values(TIERS.builtin).includes(m)) {
      return { model: m, fromTier: false };
    }
  }
  const tier = TIERS[provider][opts.modelTier] ? opts.modelTier : "default";
  return { model: TIERS[provider][tier], fromTier: true };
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

// ── 舊有 BYOK Claude 相容（僅在 localStorage 已有 Claude key 時使用） ──
let anthropicMod = null;
async function claudeSample(key, model, input, opts, { json } = {}) {
  anthropicMod ||= await import(ANTHROPIC_SDK);
  const Anthropic = anthropicMod.default;
  const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });

  const turns = asTurns(input);
  const messages = turns.map((t) => ({ role: t.role, content: t.content }));
  const images = (opts.images || []).filter((b) => IMG_TYPES.includes(b?.type)).slice(0, 4);
  if (images.length) {
    const blocks = [];
    for (const b of images) blocks.push({ type: "image", source: { type: "base64", media_type: b.type, data: await toBase64(b) } });
    messages[messages.length - 1] = { role: messages.at(-1).role, content: [...blocks, { type: "text", text: messages.at(-1).content }] };
  }

  const params = { model, max_tokens: 64000, messages };
  if (/^claude-(fable|mythos|opus-5|sonnet-5|haiku-5|opus-4-[5-8])/.test(model)) params.output_config = { effort: ["low", "medium", "high"].includes(opts.effort) ? opts.effort : "medium" };
  if (/^claude-(fable-5|opus-5|sonnet-5-[56])/.test(model)) Object.assign(params, { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" });
  if (opts.webSearch) params.tools = [{ type: "web_search_20260318", name: "web_search", max_uses: 8 }];

  let text = "";
  const sources = new Map();
  let used = model;
  try {
    for (let turn = 0; turn < 6; turn++) {
      const stream = client.beta.messages.stream(params, { signal: opts.signal });
      stream.on("text", (delta) => { text += delta; if (!json) opts.onText?.({ text }); });
      const msg = await stream.finalMessage();
      used = msg.model || used;
      for (const b of msg.content) {
        if (b.type === "text") for (const c of b.citations || []) if (c.type === "web_search_result_location" && c.url) sources.set(c.url, { url: c.url, title: c.title || c.url });
        if (b.type === "web_search_tool_result" && Array.isArray(b.content)) for (const r of b.content) if (r.url && !sources.has(r.url)) sources.set(r.url, { url: r.url, title: r.title || r.url });
      }
      if (msg.stop_reason === "refusal") throw err("refused");
      if (msg.stop_reason === "pause_turn") { params.messages = [...params.messages, { role: "assistant", content: msg.content }]; continue; }
      break;
    }
  } catch (e) {
    throw claudeError(anthropicMod.default, e, opts.signal);
  }
  if (!text.trim()) throw err("empty_completion");
  return { text, sources: [...sources.values()], modelApplied: used };
}

function claudeError(A, e, signal) {
  if (e?.code) return e;
  if (signal?.aborted || e instanceof A.APIUserAbortError) return err("cancelled");
  if (e instanceof A.AuthenticationError || e instanceof A.PermissionDeniedError) return err("auth_failed", e.message);
  if (e instanceof A.NotFoundError) return err("model_not_found", e.message);
  if (e instanceof A.RateLimitError) return err("rate_limited", e.message);
  if (e instanceof A.APIConnectionError) return err("network", e.message);
  if (e instanceof A.APIError) return err("api_error", e.error?.error?.message || e.message);
  return err("api_error", e?.message || String(e));
}

// ── 對外的 sample ──
export function makeAi() {
  async function call(input, opts = {}, extra) {
    const cfg = loadConfig();
    if (cfg.provider === "claude" && cfg.keys.claude) {
      const { model, fromTier } = pickModel("claude", opts);
      try {
        return await claudeSample(cfg.keys.claude, model, input, opts, extra);
      } catch (e) {
        const fallback = TIERS.claude.default;
        if (e.code === "model_not_found" && fromTier && model !== fallback) {
          return claudeSample(cfg.keys.claude, fallback, input, opts, extra);
        }
        throw e;
      }
    }
    const { model } = pickModel("builtin", opts);
    return builtinSample(model, input, opts, extra);
  }
  const sample = (input, opts) => call(input, opts);
  sample.json = async (input, opts = {}) => parseJson((await call(input, opts, { json: true })).text);
  sample.limits = async () => ({ webSearch: true, images: true });
  return sample;
}

export async function listModels() {
  return [...new Set(Object.values(TIERS.builtin))];
}
