// 中英切換：介面原文是中文，英文版用 i18n-en.js 的對照表在畫面上替換。
// - t(s)：程式裡要用的字串（confirm、複製的文字）
// - 畫面上的文字節點和 placeholder／title／aria-label 由 MutationObserver 自動翻譯；
//   標 translate="no" 或 data-noi18n 的區塊、輸入框內容、Markdown（shadow root）不翻。
// 語言：先看 localStorage，再看瀏覽器語言；app.js 讀到資料庫的設定後會呼叫 setLang 同步。
(() => {
  const DICT = window.JH_EN || {};
  const exact = new Map();
  const patterns = [];
  const HAN = /[\u3400-\u9fff]/;
  const norm = (s) => s.replace(/\s+/g, " ").trim();
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const [raw, en] of Object.entries(DICT)) {
    const zh = norm(raw);
    if (/\{\d+\}/.test(zh)) {
      const names = [];
      const src = zh.split(/(\{\d+\})/).map((p) => { const m = p.match(/^\{(\d+)\}$/); if (m) { names.push(+m[1]); return "([\\s\\S]*?)"; } return reEsc(p); }).join("");
      patterns.push({ re: new RegExp(`^${src}$`), names, en, weight: zh.replace(/\{\d+\}/g, "").length });
    } else exact.set(norm(zh), en);
  }
  patterns.sort((a, b) => b.weight - a.weight);

  function byPattern(k) {
    for (const p of patterns) {
      const m = p.re.exec(k);
      if (!m) continue;
      const vals = {};
      p.names.forEach((n, i) => { const v = m[i + 1]; vals[n] = lookup(v) ?? v; });
      return p.en.replace(/\{(\d+)\}/g, (_, n) => vals[n] ?? "");
    }
    return null;
  }
  function lookup(s) {
    const k = norm(s);
    if (!k || !HAN.test(k)) return null;
    if (exact.has(k)) return exact.get(k);
    const p = byPattern(k);
    if (p != null) return p;
    // 最後一招：用「・｜、」切開，逐段查（例：「主管面・Senior Backend Engineer」）
    const parts = k.split(/(\s*[・｜、]\s*)/);
    if (parts.length > 1) {
      let hit = false;
      const out = parts.map((x, i) => {
        if (i % 2) return x.includes("、") ? ", " : x.includes("｜") ? " | " : " · ";
        const t = x.trim();
        const v = HAN.test(t) ? (exact.get(t) ?? byPattern(t)) : null;
        if (v != null) { hit = true; return v; }
        return x;
      });
      if (hit) return out.join("");
    }
    return null;
  }

  let lang = "zh";
  try { lang = localStorage.getItem("jh-lang") || ""; } catch {}
  if (lang !== "zh" && lang !== "en") lang = /^zh/i.test(navigator.language || "") ? "zh" : "en";

  const t = (s, vars) => {
    let out = lang === "en" ? (lookup(String(s)) ?? String(s)) : String(s);
    if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
    return out;
  };

  // ── DOM ──
  const ATTRS = ["placeholder", "title", "aria-label", "alt"];
  const origText = new WeakMap(); // text node -> 原文
  const setText = new WeakMap(); // text node -> 我們寫進去的字
  const origAttr = new WeakMap(); // element -> {attr: 原文}
  const skip = (el) => !el || !!el.closest?.('[translate="no"],[data-noi18n],textarea,script,style,[contenteditable="true"]');
  const skipAttr = (el) => !el || !!el.closest?.('[translate="no"],[data-noi18n]');

  function doText(node) {
    if (setText.get(node) === node.data) return; // 我們自己改的
    const parent = node.parentElement;
    if (skip(parent)) return;
    origText.set(node, node.data); // 程式改了內容就當新的原文
    setText.delete(node);
    if (lang !== "en") return;
    const en = parent.dataset?.en && parent.childNodes.length === 1 ? parent.dataset.en : lookup(node.data);
    if (en == null) return;
    const lead = node.data.match(/^\s*/)[0], trail = node.data.match(/\s*$/)[0];
    const v = lead + en + trail;
    setText.set(node, v);
    node.data = v;
  }
  function doAttrs(el) {
    if (skipAttr(el)) return;
    let o = origAttr.get(el);
    for (const a of ATTRS) {
      if (!el.hasAttribute(a)) continue;
      const cur = el.getAttribute(a);
      if (o?.[a + ":set"] === cur) continue;
      o = o || {}; o[a] = cur; delete o[a + ":set"];
      origAttr.set(el, o);
      if (lang !== "en") continue;
      const en = lookup(cur);
      if (en == null) continue;
      o[a + ":set"] = en;
      el.setAttribute(a, en);
    }
  }
  function walk(root) {
    if (root.nodeType === 3) return doText(root);
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.nodeType === 1) { if (skipAttr(root)) return; doAttrs(root); }
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.nodeType === 3) doText(n); else doAttrs(n); }
  }
  const obs = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "characterData") doText(m.target);
      else if (m.type === "attributes") doAttrs(m.target);
      else for (const n of m.addedNodes) walk(n);
    }
  });
  obs.observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });

  function restoreAll() {
    const w = document.createTreeWalker(document, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (n.nodeType === 3) { if (origText.has(n) && setText.get(n) === n.data) { n.data = origText.get(n); setText.delete(n); } }
      else { const o = origAttr.get(n); if (o) for (const a of ATTRS) if (o[a + ":set"] != null && n.getAttribute(a) === o[a + ":set"]) { delete o[a + ":set"]; n.setAttribute(a, o[a]); } }
    }
  }
  const listeners = [];
  function apply() {
    document.documentElement.lang = lang === "en" ? "en" : "zh-Hant-TW";
    const title = document.querySelector("title");
    if (title) { title.dataset.zh = title.dataset.zh || title.textContent; document.title = lang === "en" ? (lookup(title.dataset.zh) ?? title.dataset.zh) : title.dataset.zh; }
  }
  function setLang(l) {
    if (l !== "zh" && l !== "en") return;
    try { localStorage.setItem("jh-lang", l); } catch {}
    if (l === lang) return;
    obs.disconnect();
    restoreAll();
    obs.takeRecords();
    lang = l;
    apply();
    if (lang === "en") walk(document.body || document.documentElement);
    obs.observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    for (const f of listeners) try { f(lang); } catch (e) { console.error(e); }
  }
  apply();
  document.addEventListener("DOMContentLoaded", () => { apply(); if (lang === "en") walk(document.body); });

  window.JH_I18N = {
    t, setLang, lookup,
    get lang() { return lang; },
    locale: () => (lang === "en" ? "en-US" : "zh-TW"),
    onChange: (f) => listeners.push(f),
  };
})();
