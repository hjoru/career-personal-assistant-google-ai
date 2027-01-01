// 送給 AI 之前的個資遮罩：以 HIPAA Safe Harbor 的 18 類識別資訊為標準，
// 把能指認到「某個人」的資料換成 ⟦NAME_1⟧ 這類代號，AI 回覆後再換回原文。
// 學校、公司、職稱、技能、年資、城市、薪資不遮，這些是分析需要的。
//
// 規則來源：
// - 台灣證號、電話、地址：內政部（身分證、居留證檢查碼）、NCC 電信編碼、中華郵政地址格式
// - Email、IP、信用卡、美國 SSN、帳號密碼欄位：改寫自 redact-pii 的通用規則
//   （https://github.com/solvvy/redact-pii，MIT License，Copyright (c) 2016 Solvvy）
// - 其他（病歷號、健保卡號、證照字號、車牌、裝置序號）：看前後文的關鍵字
//
// 頁面用 window.JH_PII；測試用 Node 的 require。
(function (root) {
  "use strict";

  const CJK = "\\u3400-\\u9fff\\uf900-\\ufaff";
  const OPEN = "⟦", CLOSE = "⟧";

  // ───────── 檢查碼 ─────────
  // 身分證、新式居留證（第二碼 8/9）、舊式居留證（第二碼 A–D）共用同一套加權
  const TW_LETTER = { A: 10, B: 11, C: 12, D: 13, E: 14, F: 15, G: 16, H: 17, I: 34, J: 18, K: 19, L: 20, M: 21, N: 22, O: 35, P: 23, Q: 24, R: 25, S: 26, T: 27, U: 28, V: 29, W: 32, X: 30, Y: 31, Z: 33 };
  function twIdValid(s) {
    s = String(s).toUpperCase();
    if (!/^[A-Z][A-D1289]\d{8}$/.test(s)) return false;
    const a = TW_LETTER[s[0]];
    const second = /[A-D]/.test(s[1]) ? TW_LETTER[s[1]] % 10 : +s[1];
    const d = [Math.floor(a / 10), a % 10, second, ...s.slice(2).split("").map(Number)];
    const w = [1, 9, 8, 7, 6, 5, 4, 3, 2, 1, 1];
    return d.reduce((t, x, i) => t + x * w[i], 0) % 10 === 0;
  }
  function luhn(s) {
    const d = String(s).replace(/\D/g, "");
    if (d.length < 13 || d.length > 19) return false;
    let sum = 0;
    for (let i = 0; i < d.length; i++) {
      let x = +d[d.length - 1 - i];
      if (i % 2) { x *= 2; if (x > 9) x -= 9; }
      sum += x;
    }
    return sum % 10 === 0;
  }
  // 美國 SSN：區碼不會是 000、666、9xx，組碼不會是 00，序號不會是 0000（SSA）
  const ssnValid = (a, g, s) => a !== "000" && a !== "666" && a[0] !== "9" && g !== "00" && s !== "0000";
  const digitCount = (s) => String(s).replace(/\D/g, "").length;

  // ───────── 規則 ─────────
  // group：只遮第幾個括號（前面是關鍵字，保留）；valid：額外檢查；ctx：前面出現這些字時，就算檢查碼不對也遮
  const DATE = String.raw`(?:民國\s*)?\d{2,4}\s*[年/.\-]\s*\d{1,2}\s*[月/.\-]\s*\d{1,2}\s*日?|\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}`;
  const ROAD_CH = `(?:(?![市縣區鄉鎮村里])[${CJK}0-9一二三四五六七八九十])`;
  const NUM_CH = "[0-9一二三四五六七八九十]";
  const RULES = [
    // API keys / access tokens（優先遮罩，避免金鑰被送給 AI）
    { type: "API_KEY", re: /(?<![A-Za-z0-9_-])sk-ant-[A-Za-z0-9_-]{20,}/g },
    { type: "API_KEY", re: /(?<![A-Za-z0-9_-])AIza[0-9A-Za-z_-]{35}(?![A-Za-z0-9_-])/g },
    { type: "API_KEY", re: /(?<![A-Za-z0-9])(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}(?![A-Za-z0-9])/g },
    { type: "API_KEY", re: /((?:aws_secret_access_key|aws\s+secret(?:\s+access)?\s+key)\s*[:=]\s*["']?)([A-Za-z0-9/+=]{40})(?=["'\s]|$)/dgi, group: 2 },
    { type: "API_KEY", re: /(?<![A-Za-z0-9_])(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{22,})/g },
    { type: "API_KEY", re: /(?<![A-Za-z0-9_-])sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}/g },
    { type: "API_KEY", re: /((?:Authorization\s*:\s*)?Bearer\s+)([A-Za-z0-9._~+/=-]{20,})/dgi, group: 2 },
    { type: "API_KEY", re: /((?:api[_ -]?key|access[_ -]?token|auth[_ -]?token|client[_ -]?secret)\s*[:=]\s*["']?)([A-Za-z0-9._~+/=-]{16,})(?=["'\s,;]|$)/dgi, group: 2 },
    // 6. Email（redact-pii 的規則，網域補上連字號）
    { type: "EMAIL", re: /[A-Za-z0-9_.+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g },
    // 14. 個人頁面網址：職缺和公司網址不是個人資訊，不遮
    { type: "URL", re: /(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com\/in\/|github\.com\/|gitlab\.com\/|medium\.com\/@|(?:twitter|x|instagram|facebook|threads)\.(?:com|net)\/@?|behance\.net\/|dribbble\.com\/|kaggle\.com\/|leetcode\.com\/u\/|leetcode\.cn\/u\/)[^\s)\]>"'，。、；）]+/gi },
    // 7. 身分證、居留證：檢查碼對，或前面寫了「身分證」之類
    { type: "TW_ID", re: /(?<![A-Za-z0-9])[A-Z][A-D1289]\d{8}(?![A-Za-z0-9])/gi, valid: (m) => twIdValid(m[0]), ctx: /(身分證|身份證|統一證號|居留證|證號|National\s*ID|ID\s*(?:No|Number|#))/i },
    { type: "PASSPORT", re: /((?:護照(?:號碼|號)?|passport(?:\s*(?:no\.?|number|#))?)\s*[:：#]?\s*)([A-Z]{0,2}\d{7,9})(?![A-Za-z0-9])/dgi, group: 2 },
    { type: "SSN", re: /(?<![\d-])(\d{3})[- .](\d{2})[- .](\d{4})(?![\d-])/g, valid: (m) => ssnValid(m[1], m[2], m[3]) },
    // 9. 健保卡號；8. 病歷號
    { type: "HEALTH_ID", re: /((?:健保卡(?:卡號|號碼|號)?|NHI\s*(?:card\s*)?(?:no\.?|number))\s*[:：#]?\s*)(\d{4}[- ]?\d{4}[- ]?\d{4})(?!\d)/dgi, group: 2 },
    { type: "MEDICAL_ID", re: /((?:病歷(?:號碼|編號|號)|MRN|medical\s+record(?:\s*(?:no\.?|number|#))?)\s*[:：#]?\s*)([A-Z0-9][A-Z0-9-]{3,20})/dgi, group: 2, valid: (m) => /\d/.test(m[2]) },
    // 10. 帳號：信用卡（Luhn，redact-pii 的規則）、銀行帳號（看關鍵字）
    { type: "CARD", re: /(?<!\d)(?:\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}(?:[ -]?\d{1,3})?|\d{4}[ -]?\d{6}[ -]?\d{4,5})(?!\d)/g, valid: (m) => luhn(m[0]) },
    { type: "ACCOUNT", re: /((?:銀行)?(?:帳號|帳戶|账号|account\s*(?:no\.?|number|#))\s*[:：#]?\s*)(\d[\d -]{6,24}\d)(?!\d)/dgi, group: 2, valid: (m) => digitCount(m[2]) >= 8 },
    { type: "ACCOUNT", re: /((?:IBAN)\s*[:：#]?\s*)([A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){2,7}(?:\s?[A-Z0-9]{1,4})?)/dgi, group: 2 },
    // redact-pii 的帳號密碼欄位
    { type: "CREDENTIAL", re: /((?:password|passphrase|passwd|pwd|secret|密碼)\s*[:：]\s*)(\S+)/dgi, group: 2 },
    // 11. 證照字號；12. 車牌、車身號碼；13. 裝置序號
    { type: "LICENSE_ID", re: /((?:證照|執照|證書|資格證)\s*(?:字號|號碼|編號)\s*[:：#]?\s*|(?:license|licence|certificate|certification|credential)\s*(?:id|no\.?|number|#)\s*[:：#]?\s*)([A-Z0-9][A-Z0-9-]{4,30})/dgi, group: 2, valid: (m) => /\d/.test(m[2]) },
    { type: "PLATE", re: /((?:車牌(?:號碼|號)?|license\s+plate|plate\s*(?:no\.?|number))\s*[:：#]?\s*)([A-Z0-9]{2,4}-[A-Z0-9]{2,4})/dgi, group: 2 },
    { type: "VEHICLE_ID", re: /((?:VIN|車身號碼|引擎號碼)\s*[:：#]?\s*)([A-HJ-NPR-Z0-9]{11,17})/dgi, group: 2 },
    { type: "DEVICE_ID", re: /((?:序號|序列號|serial\s*(?:no\.?|number|#)?|S\/N|IMEI|MEID|UDID)\s*[:：#]?\s*)([A-Z0-9][A-Z0-9-]{5,40})/dgi, group: 2, valid: (m) => /\d/.test(m[2]) },
    { type: "DEVICE_ID", re: /(?<![0-9A-Fa-f:-])(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}(?![0-9A-Fa-f:-])/g },
    // 15. IP（redact-pii 的規則，加上每段 0–255）
    { type: "IP", re: /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.])/g },
    { type: "IP", re: /(?<![0-9A-Fa-f:])(?:[0-9A-Fa-f]{1,4}:){7}[0-9A-Fa-f]{1,4}(?![0-9A-Fa-f:])/g },
    // 3. 生日（只遮日期，年份單獨出現時 HIPAA 允許保留）；89 歲以上的年齡
    { type: "DOB", re: new RegExp(String.raw`((?:生日|出生(?:日期|年月日)?|DOB|D\.O\.B\.|date\s+of\s+birth|birth\s?date|birthday|born(?:\s+on)?)\s*[:：]?\s*)(${DATE})`, "dgi"), group: 2 },
    { type: "AGE", re: /((?:年齡|age)\s*[:：]?\s*)(9\d|1[0-2]\d)(?!\d)/dgi, group: 2 },
    { type: "AGE", re: /(?<!\d)(?:9\d|1[0-2]\d)\s*(?:歲|years?\s+old)/gi },
    // 4、5. 電話、傳真：台灣手機與市話（NCC 編碼計畫）、+國碼的國際格式、美國格式
    { type: "PHONE", re: /(?<![\d+])(?:\(?\+?886\)?[-\s]?|0)9\d{2}[-\s]?\d{3}[-\s]?\d{3}(?!\d)/g },
    { type: "PHONE", re: /(?<![\d+])(?:\(?\+?886\)?[-\s]?\(?[2-8]\d{0,2}\)?|\(0[2-8]\d{0,2}\)|0[2-8]\d{0,2})[-\s]?\d{3,4}[-\s]?\d{3,4}(?:\s*(?:#|分機|ext\.?)\s*\d{1,6})?(?!\d)/gi, valid: (m) => { const n = digitCount(m[0].replace(/(?:#|分機|ext\.?)\s*\d+$/i, "")); return n >= 9 && n <= 13; } },
    { type: "PHONE", re: /(?<![\w+])\+(?!886)\d{1,3}[-\s.]?(?:\(?\d{1,4}\)?[-\s.]?){1,4}\d{2,4}(?!\d)/g, valid: (m) => { const n = digitCount(m[0]); return n >= 8 && n <= 15; } },
    { type: "PHONE", re: /(?<![\d+])\(?[2-9]\d{2}\)?[-.\s]\d{3}[-.]\d{4}(?!\d)/g },
    // 2. 地址：遮到「區／鄉／鎮」以下（路、段、巷、弄、號、樓），保留縣市
    { type: "ADDRESS", re: new RegExp(String.raw`(?:(?:(?![市縣])[${CJK}]){1,3}[區鄉鎮])?(?:(?:(?![市縣區鄉鎮])[${CJK}]){1,3}[村里])?(?:\d+鄰)?${ROAD_CH}{1,10}?(?:路|街|大道)(?:\s?${NUM_CH}+\s?段)?(?:\s?\d+\s?巷)?(?:\s?\d+\s?弄)?\s?\d+(?:[-之]\d+)?\s?號(?:[,，\s]*${NUM_CH}+\s?樓(?:之\d+)?)?(?:[,，\s]*\d+\s?室)?`, "g") },
    { type: "ADDRESS", re: /(?:\d+F\.?,?\s?(?:-\d+,?\s?)?)?\bNo\.\s?\d+(?:-\d+)?,?(?:\s?(?:Aly|Alley)\.?\s?\d+,?)?(?:\s?(?:Ln|Lane)\.?\s?\d+,?)?(?:\s?Sec(?:tion)?\.?\s?\d+,?)?\s?(?:[A-Z][\w'.-]*\s){0,4}(?:Rd|Road|St|Street|Ave|Avenue|Blvd|Boulevard)\b\.?(?:,\s?(?:[A-Z][\w'-]*\s?){1,3}(?:Dist|District|Township|Vil|Village)\b\.?)?/g },
    { type: "ADDRESS", re: new RegExp(String.raw`(?<!\d)\d{3}(?:\d{2,3})?(?=\s?(?:[${CJK}]{1,2})[縣市])`, "g") },
  ];

  // ───────── 姓名與自訂詞 ─────────
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const hasLatin = (s) => /[A-Za-z]/.test(s);
  function termRe(t) {
    // 英文名字前後不能接英文字母（Ann 不會遮到 Announcement）；空白和連字號可以互換
    const body = escRe(t).replace(/[\s-]+/g, "[\\s-]?");
    return new RegExp(hasLatin(t) ? `(?<![A-Za-z])${body}(?![A-Za-z])` : body, "gi");
  }
  const cleanList = (a) => [...new Set((a || []).map((x) => String(x || "").trim()).filter((x) => x.length >= 2 && x.length <= 60))];

  // 公用信箱只看網域認不出是誰，整個遮；公司信箱保留網域（公司不是個資，掃信時要靠它判斷是哪家公司）
  const FREEMAIL = /@(?:gmail|googlemail|yahoo|ymail|hotmail|outlook|live|msn|icloud|me|mac|aol|proton|protonmail|pm|gmx|mail|zoho|yandex|qq|163|126|naver|hinet|seed\.net|kimo)\./i;

  // 個人網域（例如 grantchen.example 這種用名字當網域的）只看網域就認得出是誰
  const letters = (x) => String(x).toLowerCase().replace(/[^a-z]/g, "");
  const nameInDomain = (email, names) => { const d = letters(email.slice(email.indexOf("@") + 1)); return names.some((n) => letters(n).length >= 4 && d.includes(letters(n))); };

  function findSpans(text, names, terms) {
    const spans = [];
    RULES.forEach((r, pri) => {
      r.re.lastIndex = 0;
      for (const m of text.matchAll(r.re)) {
        if (!m[0]) continue;
        let ok = !r.valid || r.valid(m);
        if (!ok && r.ctx) ok = r.ctx.test(text.slice(Math.max(0, m.index - 14), m.index));
        if (!ok) continue;
        let s = m.index, e = m.index + m[0].length;
        if (r.group) { [s, e] = m.indices[r.group]; }
        while (e > s && /\s/.test(text[e - 1])) e--;
        let type = r.type, value = text.slice(s, e);
        if (type === "PHONE" && /傳真|fax/i.test(text.slice(Math.max(0, s - 10), s))) type = "FAX";
        if (type === "EMAIL" && !FREEMAIL.test(value) && !nameInDomain(value, names)) { e = s + value.indexOf("@"); value = text.slice(s, e); }
        spans.push({ s, e, type, value, pri });
      }
    });
    const lists = [[names, "NAME"], [terms, "TERM"]];
    for (const [list, type] of lists) {
      for (const t of list) for (const m of text.matchAll(termRe(t))) spans.push({ s: m.index, e: m.index + m[0].length, type, value: m[0], pri: -1 });
    }
    // 重疊時：先開始的優先，同時開始取比較長的
    spans.sort((a, b) => a.s - b.s || (b.e - b.s) - (a.e - a.s) || a.pri - b.pri);
    const out = [];
    let end = -1;
    for (const sp of spans) if (sp.s >= end && sp.e > sp.s) { out.push(sp); end = sp.e; }
    return out;
  }

  // ───────── 遮罩器：一次 AI 呼叫用一個，對照表只在記憶體裡 ─────────
  const NUMERIC = new Set(["PHONE", "FAX", "TW_ID", "PASSPORT", "SSN", "HEALTH_ID", "CARD", "ACCOUNT"]);
  const keyOf = (type, v) => (NUMERIC.has(type) ? type + ":" + v.replace(/[^0-9A-Za-z]/g, "").toUpperCase() : (type === "NAME" || type === "TERM" ? "N:" : type + ":") + v.toLowerCase().replace(/[\s-]+/g, " ").trim());

  function createMasker({ names = [], terms = [] } = {}) {
    const nm = cleanList(names), tm = cleanList(terms).filter((t) => !nm.some((n) => n.toLowerCase() === t.toLowerCase()));
    const byKey = new Map(), byToken = new Map(), count = {};
    const tokenFor = (type, value) => {
      const k = keyOf(type, value);
      if (byKey.has(k)) return byKey.get(k);
      count[type] = (count[type] || 0) + 1;
      const tok = `${type}_${count[type]}`;
      byKey.set(k, tok);
      byToken.set(tok, value);
      return tok;
    };
    function mask(text) {
      if (typeof text !== "string" || !text) return text;
      const spans = findSpans(text, nm, tm);
      let out = "", at = 0;
      for (const sp of spans) { out += text.slice(at, sp.s) + OPEN + tokenFor(sp.type, sp.value) + CLOSE; at = sp.e; }
      return out + text.slice(at);
    }
    // 字串，或模擬面試那種 [{role, content}] 對話陣列
    function maskInput(input) {
      if (typeof input === "string") return mask(input);
      if (Array.isArray(input)) return input.map((m) => {
        if (!m || typeof m !== "object") return m;
        if (typeof m.content === "string") return { ...m, content: mask(m.content) };
        if (Array.isArray(m.content)) return { ...m, content: m.content.map((b) => (b && b.type === "text" && typeof b.text === "string" ? { ...b, text: mask(b.text) } : b)) };
        return m;
      });
      return input;
    }
    // 模型偶爾會多加空白或改用其他括號，寬鬆一點比對；對不上的代號保留原樣，不猜
    const TOKEN_RE = /[⟦【\[]{1,2}\s*([A-Z]+(?:_[A-Z]+)*)[\s_-]*(\d+)\s*[⟧】\]]{1,2}/g;
    const unmask = (text) => (typeof text === "string" ? text.replace(TOKEN_RE, (all, t, n) => byToken.get(`${t}_${n}`) ?? all) : text);
    function unmaskDeep(v) {
      if (typeof v === "string") return unmask(v);
      if (Array.isArray(v)) return v.map(unmaskDeep);
      if (v && typeof v === "object") { const o = {}; for (const k of Object.keys(v)) o[k] = unmaskDeep(v[k]); return o; }
      return v;
    }
    // 串流：結尾還沒收完的代號（⟦NAM）先不顯示，等收完整再換回原文
    function unmaskStream(text) {
      if (typeof text !== "string") return text;
      const open = Math.max(text.lastIndexOf(OPEN), text.lastIndexOf("【"));
      const close = Math.max(text.lastIndexOf(CLOSE), text.lastIndexOf("】"));
      const cut = open > close && text.length - open < 40 ? open : text.length;
      return unmask(text.slice(0, cut));
    }
    return {
      mask, maskInput, unmask, unmaskDeep, unmaskStream,
      get size() { return byToken.size; },
      entries: () => [...byToken.entries()].map(([token, value]) => ({ token: OPEN + token + CLOSE, value })),
    };
  }

  // 給 AI 的說明：代號照抄，不要猜
  const NOTE = {
    zh: "\n\n---\n個資保護：文中 ⟦NAME_1⟧、⟦EMAIL_1⟧、⟦PHONE_1⟧、⟦API_KEY_1⟧ 這類代號代表被隱藏的個人資料或金鑰。需要提到時，原封不動照抄代號（含 ⟦ ⟧），不要猜測真實內容，也不要翻譯或改寫代號。",
    en: "\n\n---\nPrivacy: placeholders such as ⟦NAME_1⟧, ⟦EMAIL_1⟧, ⟦PHONE_1⟧ or ⟦API_KEY_1⟧ stand for hidden personal details or credentials. When you need to refer to one, copy the placeholder exactly, brackets included. Do not guess what it hides, and do not translate or rewrite it.",
  };
  function withNote(input, lang) {
    const note = NOTE[lang] || NOTE.zh;
    if (typeof input === "string") return input + note;
    if (Array.isArray(input) && input.length && typeof input[0]?.content === "string") return [{ ...input[0], content: input[0].content + note }, ...input.slice(1)];
    return input;
  }

  // ───────── 任職期間只留年份（HIPAA：和個人有關的日期只保留年） ─────────
  const MONTHS = "Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?";
  function yearsOnly(text) {
    if (typeof text !== "string") return text;
    return text
      .replace(/(?<!\d)((?:19|20)\d{2})\s*年\s*(?:0?[1-9]|1[0-2])\s*月(?:\s*(?:[12]\d|3[01]|0?[1-9])\s*日)?/g, "$1年")
      .replace(/(?<!\d)((?:19|20)\d{2})\s*[./\-]\s*(?:0?[1-9]|1[0-2])(?!\d)(?:\s*[./\-]\s*(?:[12]\d|3[01]|0?[1-9])(?!\d))?/g, "$1")
      .replace(/(?<!\d)民國\s*(\d{2,3})\s*年\s*(?:0?[1-9]|1[0-2])\s*月(?:\s*(?:[12]\d|3[01]|0?[1-9])\s*日)?/g, "民國$1年")
      .replace(/(?<!\d)(\d{2,3})\s*年\s*(?:0?[1-9]|1[0-2])\s*月(?:\s*(?:[12]\d|3[01]|0?[1-9])\s*日)?/g, "$1年")
      .replace(new RegExp(String.raw`\b(?:${MONTHS})\.?\s+(?:(?:[12]\d|3[01]|0?[1-9]),?\s+)?((?:19|20)\d{2})\b`, "g"), "$1")
      .replace(/(?<![\d/])(?:0?[1-9]|1[0-2])\s*\/\s*((?:19|20)\d{2})(?!\d)/g, "$1");
  }

  // ───────── 從履歷推出本人的名字（給使用者確認，不會自動加） ─────────
  const NOT_NAME = /^(resume|curriculum|vitae|cv|profile|summary|contact|experience|education|skills|個人履歷|履歷表|履歷|簡歷|自傳)$/i;
  const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  function suggestNames(text) {
    const out = [];
    const add = (n) => { n = String(n || "").trim(); if (n.length >= 2 && !NOT_NAME.test(n) && !out.some((x) => x.toLowerCase() === n.toLowerCase())) out.push(n); };
    const addCjk = (n) => { add(n); if (n.length === 3) add(n.slice(1)); };
    const addLatin = (n) => { add(n); const first = n.split(/\s+/)[0]; if (first.length >= 3) add(first); };
    const s = String(text || "");
    const lines = s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 6);
    const cjkHead = new RegExp(`^([${CJK}]{2,4})(?=$|[\\s|｜/,，·・(（])`);
    const latinHead = /^([A-Z][a-z]+(?:[-'][A-Za-z][a-z]+)?(?:\s+[A-Z][a-z]+(?:[-'][A-Za-z][a-z]+)?){1,2})(?=$|[\s|｜/,，·・(（])/;
    for (const l of lines.slice(0, 3)) {
      const c = l.match(cjkHead); if (c) addCjk(c[1]);
      const rest = c ? l.slice(c[0].length).trim() : l;
      const e = rest.match(latinHead) || l.match(latinHead); if (e) addLatin(e[1]);
    }
    for (const m of s.matchAll(new RegExp(`(?:姓名|名字)\\s*[:：]\\s*([${CJK}]{2,4})`, "g"))) addCjk(m[1]);
    for (const m of s.matchAll(/\b(?:Name)\s*[:：]\s*([A-Z][a-z]+(?:[-\s][A-Z][a-z]+){1,2})/g)) addLatin(m[1]);
    for (const m of s.matchAll(/([A-Za-z]+(?:[._-][A-Za-z]+)+)(?:\d*)@/g)) {
      const parts = m[1].split(/[._-]/).filter((p) => p.length >= 2 && /^[A-Za-z]+$/.test(p));
      if (parts.length >= 2 && parts.length <= 3) addLatin(parts.map(cap).join(" "));
    }
    for (const m of s.matchAll(/linkedin\.com\/in\/([A-Za-z]+(?:-[A-Za-z]+)+)/gi)) {
      const parts = m[1].split("-").filter((p) => /^[A-Za-z]{2,}$/.test(p)).slice(0, 3);
      if (parts.length >= 2) addLatin(parts.map(cap).join(" "));
    }
    return out.slice(0, 12);
  }

  // 信件標頭的寄件人顯示名稱：像人名才遮；「Contoso Recruiting」「星河人力」這種是公司，要留給 AI 判斷是哪家公司
  const ORGISH = /(公司|企業|集團|科技|資訊|人力|銀行|大學|學院|團隊|招募|徵才|人資|客服|通知|服務|中心|平台|官方|\b(?:team|talent|recruit\w*|careers?|jobs?|hiring|hr|people|inc|ltd|llc|corp\w*|co|group|labs?|notifications?|no-?reply|support|info|admin|linkedin|indeed|glassdoor|google|calendar|zoom|via)\b)/i;
  function personFromDisplay(name) {
    let n = String(name || "").replace(/["']/g, "").replace(/[(（].*?[)）]/g, " ").split(/\s+(?:from|at|@|via)\s+|[|｜,，/]/i)[0].trim();
    if (!n || ORGISH.test(n)) return "";
    if (new RegExp(`^[${CJK}]{2,4}$`).test(n)) return n;
    if (/^[A-Z][a-zA-Z'-]+(?:\s+[A-Z][a-zA-Z'.-]+){0,2}$/.test(n)) return n;
    return "";
  }

  const api = { createMasker, withNote, yearsOnly, suggestNames, personFromDisplay, twIdValid, luhn, NOTE };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.JH_PII = api;
})(typeof window !== "undefined" ? window : globalThis);
