// Gmail integration for the web runtime using Firebase Auth (client-side OAuth)
// and the Gmail REST API (gmail.readonly scope only).
// Access tokens are kept strictly in memory — never stored in localStorage/sessionStorage.

const FIREBASE_VERSION = "11.0.2";
const FIREBASE_APP_URL = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`;
const FIREBASE_AUTH_URL = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-auth.js`;

export const SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
];

const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";

let firebaseAuth = null;
let authMod = null;
let googleProvider = null;
let initPromise = null;

// Strictly in-memory token cache
let isSigningIn = false;
let cachedAccessToken = null;
let currentUser = null;
let authReady = false;
let authNotice = "";

const listeners = new Set();

const mcpError = (code, message) => Object.assign(new Error(message || code), { code });

function emit() {
  const state = getGmailState();
  for (const cb of listeners) {
    try { cb(state); } catch (e) { console.error(e); }
  }
}

export function getGmailState() {
  return {
    ready: authReady,
    connected: !!currentUser && !!cachedAccessToken,
    hasUserWithoutToken: !!currentUser && !cachedAccessToken,
    user: currentUser ? { email: currentUser.email || "", displayName: currentUser.displayName || "" } : null,
    notice: authNotice,
  };
}

export function onGmailState(cb) {
  listeners.add(cb);
  cb(getGmailState());
  return () => listeners.delete(cb);
}

async function ensureAuth() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const res = await fetch("/firebase-config.json", { cache: "no-store" });
    if (!res.ok) throw new Error("找不到 Firebase 設定檔（firebase-applet-config.json）。");
    const firebaseConfig = await res.json();

    const [appMod, aMod] = await Promise.all([
      import(FIREBASE_APP_URL),
      import(FIREBASE_AUTH_URL),
    ]);
    authMod = aMod;

    const app = appMod.getApps().length ? appMod.getApps()[0] : appMod.initializeApp(firebaseConfig);
    firebaseAuth = authMod.getAuth(app);

    googleProvider = new authMod.GoogleAuthProvider();
    for (const scope of SCOPES) {
      googleProvider.addScope(scope);
    }
    googleProvider.setCustomParameters({ prompt: "select_account" });

    authMod.onAuthStateChanged(firebaseAuth, (user) => {
      currentUser = user || null;
      if (user) {
        if (!cachedAccessToken && !isSigningIn) {
          cachedAccessToken = null;
        }
      } else {
        cachedAccessToken = null;
      }
      authReady = true;
      emit();
    });
  })().catch((err) => {
    initPromise = null;
    authReady = true;
    authNotice = err?.message || "無法初始化 Google 登入。";
    emit();
    throw err;
  });
  return initPromise;
}

export function initGmailAuth() {
  ensureAuth().catch(() => {});
}

export async function signInGmail() {
  await ensureAuth();
  isSigningIn = true;
  authNotice = "";
  emit();
  try {
    const result = await authMod.signInWithPopup(firebaseAuth, googleProvider);
    const credential = authMod.GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error("無法取得 Gmail 存取權杖，請再試一次。");
    }
    cachedAccessToken = credential.accessToken;
    currentUser = result.user;
    authNotice = "";
    emit();
    return getGmailState();
  } catch (err) {
    console.error("Google sign-in error:", err);
    if (err?.code === "auth/popup-blocked") {
      authNotice = "瀏覽器擋住了登入視窗，請允許彈出視窗後再試。";
    } else if (err?.code === "auth/popup-closed-by-user" || err?.code === "auth/cancelled-popup-request") {
      authNotice = "已取消登入。";
    } else {
      authNotice = `登入失敗：${err?.message || err?.code || "請再試一次。"}`;
    }
    emit();
    throw err;
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGmail() {
  cachedAccessToken = null;
  authNotice = "";
  if (firebaseAuth) {
    await firebaseAuth.signOut();
  } else {
    currentUser = null;
    emit();
  }
}

function handleUnauthorized() {
  cachedAccessToken = null;
  authNotice = "Gmail 授權已過期，請重新按「Sign in with Google」連結。";
  emit();
}

async function gmailFetch(path, params = {}) {
  if (!cachedAccessToken) {
    throw mcpError("held_export", "請先按「Sign in with Google」連結 Gmail 帳號，再讀取信件。");
  }
  const url = new URL(`${GMAIL_API}${path}`);
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v)) {
      for (const item of v) url.searchParams.append(k, String(item));
    } else {
      url.searchParams.set(k, String(v));
    }
  }
  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${cachedAccessToken}` },
  });
  if (res.status === 401) {
    handleUnauthorized();
    throw mcpError("held_export", "Gmail 授權已過期，請重新按「Sign in with Google」連結。");
  }
  if (res.status === 403) {
    let detail = "";
    try { detail = (await res.json())?.error?.message || ""; } catch {}
    if (/insufficient.*scope|permission/i.test(detail)) {
      handleUnauthorized();
      throw mcpError("held_export", "目前授權不包含讀取 Gmail 權限，請重新按「Sign in with Google」並勾選允許存取 Gmail。");
    }
    throw mcpError("tool_error", detail || "沒有權限讀取 Gmail。");
  }
  if (!res.ok) {
    let detail = "";
    try { detail = (await res.json())?.error?.message || ""; } catch {}
    throw mcpError("tool_error", detail || `Gmail API HTTP ${res.status}`);
  }
  return res.json();
}

// ── MIME & header helpers ──
function decodeBase64Url(data) {
  if (!data) return "";
  try {
    const b64 = String(data).replace(/-/g, "+").replace(/_/g, "/");
    const pad = b64.length % 4 ? "=".repeat(4 - (b64.length % 4)) : "";
    const bin = atob(b64 + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder("utf-8").decode(bytes);
  } catch {
    return "";
  }
}

function getHeader(headers, name) {
  const target = name.toLowerCase();
  const h = (headers || []).find((x) => String(x?.name || "").toLowerCase() === target);
  return h ? String(h.value || "") : "";
}

function parseAddress(raw) {
  const s = String(raw || "").trim();
  if (!s) return { displayName: "", emailAddress: "" };
  const m = /^(?:"?([^"]*)"?\s*)?<([^>]+)>$/.exec(s);
  if (m) {
    return { displayName: m[1].trim(), emailAddress: m[2].trim() };
  }
  return { displayName: "", emailAddress: s };
}

function parseAddressList(raw) {
  if (!raw) return [];
  return String(raw)
    .split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
    .map((x) => x.trim())
    .filter(Boolean);
}

function htmlToPlainText(html) {
  if (!html) return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const el of doc.querySelectorAll("script,style,head")) el.remove();
  for (const a of doc.querySelectorAll("a[href]")) {
    const href = a.getAttribute("href") || "";
    if (/linkedin\.com\/(?:comm\/)?jobs\/view\/\d+|cake\.me|cakeresume\.com/i.test(href)) {
      a.appendChild(doc.createTextNode(` ${href} `));
    }
  }
  return (doc.body?.innerText || doc.body?.textContent || "").replace(/\r\n/g, "\n");
}

function extractBody(payload) {
  if (!payload) return "";
  const plainParts = [];
  const htmlParts = [];

  function walk(part) {
    if (!part) return;
    const mime = String(part.mimeType || "").toLowerCase();
    if (part.body?.data) {
      if (mime === "text/plain") plainParts.push(decodeBase64Url(part.body.data));
      else if (mime === "text/html") htmlParts.push(decodeBase64Url(part.body.data));
    }
    for (const child of part.parts || []) walk(child);
  }
  walk(payload);

  const text = plainParts.length ? plainParts.join("\n") : htmlToPlainText(htmlParts.join("\n"));
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

function toIsoDate(rawDate, internalDate) {
  if (internalDate) {
    const d = new Date(Number(internalDate));
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  if (rawDate) {
    const d = new Date(rawDate);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return "";
}

function mapMessage(m, includeBody) {
  const headers = m?.payload?.headers || [];
  const from = parseAddress(getHeader(headers, "From"));
  const toRecipients = parseAddressList(getHeader(headers, "To"));
  const subject = getHeader(headers, "Subject");
  const date = toIsoDate(getHeader(headers, "Date"), m?.internalDate);
  const out = {
    id: m.id,
    threadId: m.threadId,
    labelIds: m.labelIds || [],
    snippet: m.snippet || "",
    subject,
    date,
    sender: from.emailAddress,
    addressDisplayNames: from.displayName || from.emailAddress ? [from] : [],
    toRecipients,
  };
  if (includeBody) {
    out.plaintextBody = extractBody(m.payload) || m.snippet || "";
  }
  return out;
}

async function mapPool(items, concurrency, fn) {
  const out = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const cur = idx++;
      out[cur] = await fn(items[cur], cur);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return out;
}

async function searchThreads(args = {}) {
  const query = String(args.query || "").trim();
  const maxResults = Math.max(1, Math.min(100, Number(args.pageSize) || 20));
  const data = await gmailFetch("/threads", {
    q: query || undefined,
    maxResults,
    pageToken: args.pageToken || undefined,
  });
  const list = data.threads || [];
  const nextPageToken = data.nextPageToken || "";

  if (args.view === "THREAD_VIEW_SUMMARY" && list.length) {
    const detailed = await mapPool(list, 8, async (item) => {
      try {
        const t = await gmailFetch(`/threads/${encodeURIComponent(item.id)}`, {
          format: "metadata",
          metadataHeaders: ["From", "To", "Subject", "Date"],
        });
        return {
          id: t.id || item.id,
          snippet: t.snippet || item.snippet || "",
          messages: (t.messages || []).map((m) => mapMessage(m, false)),
        };
      } catch (e) {
        if (e?.code === "held_export") throw e;
        return { id: item.id, snippet: item.snippet || "", messages: [] };
      }
    });
    return { payload: { threads: detailed, nextPageToken } };
  }

  return {
    payload: {
      threads: list.map((t) => ({ id: t.id, snippet: t.snippet || "" })),
      nextPageToken,
    },
  };
}

async function getThread(args = {}) {
  const id = String(args.threadId || "").trim();
  if (!id) throw mcpError("tool_error", "缺少 threadId");
  const data = await gmailFetch(`/threads/${encodeURIComponent(id)}`, { format: "full" });
  return {
    payload: {
      id: data.id || id,
      messages: (data.messages || []).map((m) => mapMessage(m, true)),
    },
  };
}

export function createGmailMcp() {
  return {
    async callTool(server, tool, args) {
      if (server !== "Gmail") {
        throw mcpError("held_export", `${server} 連接器目前還沒啟用；目前已支援 Gmail 讀取。`);
      }
      if (tool === "search_threads") return searchThreads(args);
      if (tool === "get_thread") return getThread(args);
      throw mcpError("blocked_by_policy", `Gmail 不支援工具：${tool}`);
    },
  };
}
