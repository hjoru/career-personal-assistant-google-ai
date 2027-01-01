const express = require("express");
const { existsSync, readFileSync } = require("node:fs");
const { join } = require("node:path");

const distDir = join(__dirname, "web", "dist");
const port = Number(process.env.PORT) || 3000;
const host = "0.0.0.0";

if (!existsSync(join(distDir, "index.html"))) {
  console.error("Missing web/dist/index.html. Run `npm run build` first.");
  process.exit(1);
}

const DEFAULT_MODEL = "gemini-helium";
const FAST_MODEL = "gemini-3.5-flash-lite";
const TIER_MODELS = {
  complex: DEFAULT_MODEL,
  default: DEFAULT_MODEL,
  quick: FAST_MODEL,
};
const ALLOWED_MODELS = new Set([DEFAULT_MODEL, FAST_MODEL]);
const SEARCH_FALLBACK_NOTICE =
  "> ⚠️ 即時網頁搜尋目前受 Free Tier 配額限制（HTTP 429），以下內容改由 AI 既有知識整理，未附即時來源連結，請自行核實最新資訊。\n\n";

let genaiModulePromise = null;
async function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error("Default AI is not configured yet. Please check GEMINI_API_KEY in Settings > Secrets.");
    err.code = "no_api_key";
    err.status = 503;
    throw err;
  }
  genaiModulePromise ||= import("@google/genai");
  const { GoogleGenAI } = await genaiModulePromise;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function selectModel({ opts = {}, json = false, stream = false, turns = [] }) {
  const requestedModel = typeof opts.model === "string" ? opts.model.trim() : "";
  if (ALLOWED_MODELS.has(requestedModel)) return requestedModel;
  if (opts.modelTier === "quick") return FAST_MODEL;
  if (opts.modelTier === "complex") return DEFAULT_MODEL;
  if (opts.webSearch) return DEFAULT_MODEL;
  // Route structured extraction / scoring / classification JSON tasks to the fast model
  if (json && opts.effort !== "high") return FAST_MODEL;
  // Single-turn non-streaming low-effort tasks also benefit from the fast model
  if (!stream && opts.effort === "low" && (!Array.isArray(turns) || turns.length <= 1)) {
    return FAST_MODEL;
  }
  return DEFAULT_MODEL;
}

function isQuotaOrRateError(err) {
  const status = Number(err?.status || err?.statusCode || 0);
  const message = err?.message || String(err);
  return status === 429 || /RESOURCE_EXHAUSTED|exceeded your current quota|rate[ _-]?limit/i.test(message);
}

function buildInteractionInput(turns, images) {
  const cleanTurns = (Array.isArray(turns) ? turns : [])
    .map((t) => ({
      role: t?.role === "assistant" ? "assistant" : "user",
      content: String(t?.content ?? ""),
    }))
    .filter((t) => t.content.length > 0 || (images && images.length));

  if (!cleanTurns.length) {
    cleanTurns.push({ role: "user", content: "（開始）" });
  }

  const validImages = (Array.isArray(images) ? images : [])
    .filter((img) => img && typeof img.data === "string" && typeof img.mimeType === "string")
    .slice(0, 4);

  if (cleanTurns.length === 1 && cleanTurns[0].role === "user") {
    if (!validImages.length) {
      return cleanTurns[0].content;
    }
    return [
      ...validImages.map((img) => ({
        type: "image",
        mime_type: img.mimeType,
        data: img.data,
      })),
      { type: "text", text: cleanTurns[0].content },
    ];
  }

  return cleanTurns.map((t, idx) => {
    const content = [{ type: "text", text: t.content }];
    if (idx === cleanTurns.length - 1 && t.role === "user" && validImages.length) {
      for (const img of validImages) {
        content.unshift({
          type: "image",
          mime_type: img.mimeType,
          data: img.data,
        });
      }
    }
    return {
      type: t.role === "assistant" ? "model_output" : "user_input",
      content,
    };
  });
}

function extractSources(interaction) {
  const byUrl = new Map();
  for (const step of interaction?.steps ?? []) {
    if (step.type !== "model_output") continue;
    for (const block of step.content ?? []) {
      if (block.type !== "text") continue;
      for (const ann of block.annotations ?? []) {
        if (ann.type === "url_citation" && ann.url && !byUrl.has(ann.url)) {
          byUrl.set(ann.url, { url: ann.url, title: ann.title || ann.url });
        }
      }
    }
  }
  return Array.from(byUrl.values());
}

function mapGeminiError(err, { webSearch = false } = {}) {
  if (err?.code === "no_api_key") {
    return { status: 503, code: "api_error", message: err.message };
  }
  const status = Number(err?.status || err?.statusCode || 0);
  const message = err?.message || String(err);
  if (status === 402 || /prepayment credits are depleted/i.test(message)) {
    return {
      status: 402,
      code: "api_error",
      message: "Gemini API 預付額度已用盡（HTTP 402）。請到 Google AI Studio 的 Billing / Projects 頁面確認或切換成其他還有額度的 API key。",
    };
  }
  if (status === 401 || status === 403 || /API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(message)) {
    return {
      status: status || 401,
      code: "auth_failed",
      message: "Gemini API key 無效或沒有權限，請到 Settings > Secrets 確認。",
    };
  }
  if (isQuotaOrRateError(err)) {
    if (webSearch) {
      return {
        status: 429,
        code: "api_error",
        message: "Free Tier 目前無法使用或已達 Google 搜尋（grounding）配額上限（HTTP 429），請稍後再試或改用不需上網搜尋的功能。",
      };
    }
    return {
      status: 429,
      code: "api_error",
      message: "已超過目前 Free Tier 的呼叫頻率或配額上限（HTTP 429），請稍等片刻再試，或在「我的檔案 → 指定模型」改用 gemini-3.5-flash-lite。",
    };
  }
  if (status === 404 || /NOT_FOUND/i.test(message)) {
    return { status: 404, code: "model_not_found", message };
  }
  return { status: status >= 400 && status < 600 ? status : 500, code: "api_error", message };
}

const app = express();
app.use(express.json({ limit: "25mb" }));

app.get("/firebase-config.json", (req, res) => {
  const cfgPath = join(__dirname, "firebase-applet-config.json");
  if (!existsSync(cfgPath)) return res.status(404).json({ error: "Missing Firebase config" });
  try {
    const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
    res.json({
      projectId: cfg.projectId,
      appId: cfg.appId,
      apiKey: cfg.apiKey,
      authDomain: cfg.authDomain,
      storageBucket: cfg.storageBucket,
      messagingSenderId: cfg.messagingSenderId,
      measurementId: cfg.measurementId,
      oAuthClientId: cfg.oAuthClientId,
    });
  } catch {
    res.status(500).json({ error: "Invalid Firebase config" });
  }
});

app.get("/api/ai/status", (req, res) => {
  res.json({
    available: Boolean(process.env.GEMINI_API_KEY),
    provider: "builtin",
    defaultModel: DEFAULT_MODEL,
    fastModel: FAST_MODEL,
    tiers: TIER_MODELS,
  });
});

app.post("/api/ai/generate", async (req, res) => {
  const { turns, images, opts = {}, json = false, stream = false } = req.body || {};
  const model = selectModel({ opts, json, stream, turns });
  const wantsWebSearch = Boolean(opts.webSearch);

  const baseParams = {
    model,
    input: buildInteractionInput(turns, images),
    store: false,
  };
  if (opts.effort && ["low", "medium", "high"].includes(opts.effort)) {
    baseParams.generation_config = { thinking_level: opts.effort };
  }

  const withSearchParams = wantsWebSearch
    ? { ...baseParams, tools: [{ type: "google_search" }] }
    : json
      ? { ...baseParams, response_format: { type: "text", mime_type: "application/json" } }
      : baseParams;

  const fallbackParams = json
    ? { ...baseParams, response_format: { type: "text", mime_type: "application/json" } }
    : baseParams;

  if (stream && !json) {
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const writeEvent = (payload) => {
      if (!res.writableEnded) res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    let clientClosed = false;
    res.on("close", () => {
      if (!res.writableEnded) clientClosed = true;
    });

    const runStream = async (params, prefix = "") => {
      const ai = await getGeminiClient();
      const s = await ai.interactions.create({ ...params, stream: true });
      let text = "";
      let finalInteraction = null;
      let sentPrefix = false;
      for await (const event of s) {
        if (clientClosed || res.writableEnded) break;
        if (event.event_type === "step.delta" && event.delta?.type === "text" && event.delta.text) {
          if (prefix && !sentPrefix) {
            sentPrefix = true;
            text += prefix;
            writeEvent({ delta: prefix });
          }
          text += event.delta.text;
          writeEvent({ delta: event.delta.text });
        } else if (event.event_type === "interaction.completed") {
          finalInteraction = event.interaction || null;
        }
      }
      if (!text.trim() && finalInteraction?.output_text) {
        text = (prefix || "") + finalInteraction.output_text;
      }
      return { text, finalInteraction };
    };

    try {
      let result;
      let usedFallback = false;
      try {
        result = await runStream(withSearchParams);
      } catch (err) {
        if (wantsWebSearch && isQuotaOrRateError(err) && !clientClosed) {
          usedFallback = true;
          result = await runStream(fallbackParams, SEARCH_FALLBACK_NOTICE);
        } else {
          throw err;
        }
      }
      if (!clientClosed) {
        if (!result.text.trim()) {
          writeEvent({ error: { code: "empty_completion", message: "Empty response from Gemini." } });
        } else {
          writeEvent({
            done: true,
            text: result.text,
            sources: usedFallback ? [] : extractSources(result.finalInteraction),
            modelApplied: model,
            webSearchFallback: usedFallback,
          });
        }
      }
    } catch (err) {
      const mapped = mapGeminiError(err, { webSearch: wantsWebSearch });
      writeEvent({ error: { code: mapped.code, message: mapped.message } });
    } finally {
      if (!res.writableEnded) res.end();
    }
    return;
  }

  try {
    const ai = await getGeminiClient();
    let interaction;
    let usedFallback = false;
    try {
      interaction = await ai.interactions.create(withSearchParams);
    } catch (err) {
      if (wantsWebSearch && isQuotaOrRateError(err)) {
        usedFallback = true;
        interaction = await ai.interactions.create(fallbackParams);
      } else {
        throw err;
      }
    }
    let text = interaction?.output_text || "";
    if (!text.trim()) {
      return res.status(502).json({ code: "empty_completion", message: "Empty response from Gemini." });
    }
    if (usedFallback && !json) {
      text = SEARCH_FALLBACK_NOTICE + text;
    }
    res.json({
      text,
      sources: usedFallback ? [] : extractSources(interaction),
      modelApplied: model,
      webSearchFallback: usedFallback,
    });
  } catch (err) {
    const mapped = mapGeminiError(err, { webSearch: wantsWebSearch });
    res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
  }
});

app.use(express.static(distDir));

app.use((req, res, next) => {
  if (req.method !== "GET" || req.path.startsWith("/_blob/") || req.path.includes(".")) {
    return next();
  }
  res.sendFile(join(distDir, "index.html"));
});

app.listen(port, host, () => {
  console.log(`Career Personal Assistant running at http://${host}:${port}`);
});
