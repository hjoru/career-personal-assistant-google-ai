// 職涯秘書 Career Personal Assistant：畫面與互動。資料存在 Artifact 的 db，Claude 用你的 claude.ai 額度（sample），
// Gmail 與 Google 試算表走你在 claude.ai 連好的連接器（mcp），語音用 dictation 與 tts。
{
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const link = (url, text) => (JH.safeUrl(url) ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : esc(text));
  const pct = (v) => (v == null || !Number.isFinite(v) ? "—" : `${Math.round(v * 100)}%`);
  const n = (v) => (Number.isFinite(+v) ? +(+v).toFixed(1) : 0);
  const SOURCE = { linkedin: "LinkedIn", cake: "Cake", yourator: "Yourator", other: "其他" };
  // 中英切換（i18n.js）：tr() 給 confirm／alert 等不在畫面上的字串用；畫面上的文字由 i18n.js 自動翻譯
  const I18N = window.JH_I18N || { t: (x) => x, lang: "zh", locale: () => "zh-TW", setLang() {}, onChange() {} };
  const tr = (x, v) => I18N.t(x, v);
  const GMAIL = "Gmail";
  const SHEETS = "Google Sheets";

  // ───────── 個資保護（pii.js） ─────────
  const PII = window.JH_PII;
  const piiCfg = () => {
    const p = S.settings.pii || {};
    return { on: p.on !== false, names: p.names || [], terms: p.terms || [], preview: !!p.preview, imgOk: !!p.imgOk };
  };
  const piiOn = () => !!PII && piiCfg().on;
  const PV = { skip: false, queue: Promise.resolve() };
  const cancelled = () => Object.assign(new Error("cancelled"), { code: "cancelled" });
  // 送出前確認：開了預覽，或這次附了圖片（圖片裡的個資沒辦法自動遮）。同一時間只開一個視窗
  function confirmSend(m, input, nImages) {
    const c = piiCfg();
    const preview = c.preview && !PV.skip, img = nImages > 0 && !c.imgOk;
    if (!preview && !img) return Promise.resolve();
    const run = PV.queue.then(() => askSend(m, input, nImages, preview, img));
    PV.queue = run.catch(() => {});
    return run;
  }
  function askSend(m, input, nImages, preview, img) {
    const dlg = $("pii-dlg");
    if (!dlg?.showModal) return Promise.resolve();
    $("pii-dlg-cap").textContent = m.size ? tr("已把 {0} 項個資換成代號，下面是實際會送出的內容。", [m.size]) : tr("這次沒有找到要遮的個資。");
    $("pii-dlg-img").textContent = img ? tr("這次附了 {0} 張圖片。圖片裡的文字和照片沒辦法自動遮個資，請確認裡面沒有不想給 AI 看的內容。", [nImages]) : "";
    $("pii-dlg-img").classList.toggle("hidden", !img);
    $("pii-dlg-imgok-row").classList.toggle("hidden", !img);
    $("pii-dlg-imgok").checked = false;
    $("pii-dlg-preview").classList.toggle("hidden", !preview);
    $("pii-dlg-skip").classList.toggle("hidden", !preview);
    if (preview) {
      $("pii-dlg-list").innerHTML = m.entries().map((e) => `<li><span><code>${esc(e.token)}</code> ← ${esc(e.value)}</span></li>`).join("") || `<li class="cap">${esc(tr("沒有要遮的個資。"))}</li>`;
      $("pii-dlg-text").textContent = typeof input === "string" ? input : (input || []).map((x) => `【${x.role}】\n${typeof x.content === "string" ? x.content : ""}`).join("\n\n");
    }
    return new Promise((ok, bad) => {
      const done = (send) => {
        dlg.removeEventListener("cancel", onCancel);
        $("pii-dlg-send").onclick = $("pii-dlg-cancel").onclick = $("pii-dlg-skip").onclick = null;
        if (send && img && $("pii-dlg-imgok").checked && S.db) S.db.doc("config/settings").set({ ...S.settings, pii: { ...(S.settings.pii || {}), imgOk: true } }).catch(() => {});
        dlg.close();
        send ? ok() : bad(cancelled());
      };
      const onCancel = (e) => { e.preventDefault(); done(false); };
      dlg.addEventListener("cancel", onCancel);
      $("pii-dlg-send").onclick = () => done(true);
      $("pii-dlg-cancel").onclick = () => done(false);
      $("pii-dlg-skip").onclick = () => { PV.skip = true; done(true); };
      dlg.showModal();
    });
  }

  const S = {
    db: null, mcp: null, sample: null, tts: null, dict: null, assets: null,
    settings: {}, settingsLoaded: false,
    jobs: [], apps: [], briefs: {}, preps: {}, practice: [], reviews: {}, skills: {},
    weeks: [], sheetWeeks: [], track: [], weeksSource: "sheet", weeksState: "idle", weeksError: "",
    company: { name: "", role: "", stage: "" },
    editing: null,
    plan: null, planLoaded: false, fits: {}, retros: [], resume: null, resumeLoaded: false, wins: [], lc: [], lcToday: null,
  };

  // ───────── 錯誤訊息 ─────────
  function sampleErr(e) {
    const m = {
      not_granted: "你還沒允許這個頁面使用 Claude，或是剛才按了不允許。",
      sampling_disabled: "這個帳號目前不能從頁面使用 Claude。",
      rate_limited: e?.reason === "usage_limit" ? "已經用到 Claude 方案的用量上限，請稍後再試。" : "請求太頻繁，請稍等一下再試。",
      session_expired: "登入已過期，請重新登入 claude.ai。",
      refused: "Claude 拒絕了這個請求，換個說法再試。",
      invalid_json: "Claude 的回覆格式不對，請再試一次。",
      prompt_too_large: "要給 Claude 的資料太多了，請減少一點。",
      empty_completion: "Claude 沒有回覆內容，請再試一次。",
      cancelled: "已停止。",
      // 網頁版（自備 API key）才會出現的
      no_api_key: "還沒設定 AI 的 API key：到「我的檔案」最上面的 AI 設定貼上你的 key。",
      auth_failed: "API key 不能用（打錯、過期或沒有權限）：到「我的檔案」的 AI 設定檢查。",
      model_not_found: "找不到指定的模型：到「我的檔案」換一個模型。",
      network: "連不上 AI 服務，請檢查網路後再試。",
    };
    if (e?.code === "api_error") return tr("AI 服務回報錯誤：{0}", [e.message || ""]);
    return m[e?.code] || `Claude 暫時沒有回應（${e?.code || "未知錯誤"}），請再試一次。`;
  }
  function mcpErr(e, server) {
    const m = {
      server_not_connected: `${server} 連接器沒有連上：請到 claude.ai 的「設定 → 連接器」加入或連接 ${server}。`,
      needs_reauth: `${server} 的授權過期了：請到 claude.ai 的「設定 → 連接器」重新連接。`,
      selection_required: `你有不只一個 ${server} 連接器，請在跳出的視窗選一個。`,
      not_in_manifest: `這個頁面沒有取得 ${server} 的使用許可，可以重新整理後再允許一次。`,
      approval_required: `使用 ${server} 需要你的同意，請在跳出的視窗按允許。`,
      blocked_by_policy: `${server} 的這個功能目前不能從頁面使用。`,
      server_unavailable: `${server} 暫時連不上，請稍後再試。`,
      held_export: e?.message || "這個頁面目前不能使用連接器。",
    };
    if (e?.code === "tool_error") return `${server} 回報錯誤：${e.message || ""}`;
    return m[e?.code] || `${server} 發生錯誤（${e?.code || "未知"}）。`;
  }

  // ───────── Markdown：清理後放進 shadow root ─────────
  if (window.DOMPurify) {
    DOMPurify.addHook("afterSanitizeAttributes", (node) => {
      if (node.tagName === "A") {
        if (!JH.safeUrl(node.getAttribute("href"))) node.removeAttribute("href");
        node.setAttribute("target", "_blank");
        node.setAttribute("rel", "noopener noreferrer");
      }
    });
  }
  const MD_CSS = `:host{display:block;color:inherit;font:15px/1.75 var(--sans)}
    h1,h2{font-family:var(--serif);font-weight:400;line-height:1.3}
    h1{font-size:24px}h2{font-size:20px;margin:24px 0 6px;padding-top:12px;border-top:1px solid var(--line)}h3{font-size:15px;font-weight:600;margin:16px 0 4px}
    a{color:var(--link)}ul,ol{padding-left:1.3em}table{border-collapse:collapse}td,th{border:1px solid var(--line);padding:4px 8px}
    code{background:var(--zone);padding:0 4px;border-radius:4px}`;
  function renderMd(host, md) {
    host.innerHTML = "";
    if (!md) return;
    const wrap = document.createElement("div");
    wrap.className = "mdwrap";
    const inner = document.createElement("div");
    wrap.append(inner);
    host.append(wrap);
    const root = inner.attachShadow({ mode: "open" });
    if (window.marked && window.DOMPurify) {
      const html = DOMPurify.sanitize(marked.parse(md), {
        FORBID_TAGS: ["style", "form", "input", "button", "textarea", "select", "img"],
        FORBID_ATTR: ["style", "color", "bgcolor"],
      });
      root.innerHTML = `<style>${MD_CSS}</style>${html}`;
    } else {
      const pre = document.createElement("div");
      pre.style.whiteSpace = "pre-wrap";
      pre.textContent = md;
      root.append(pre);
    }
  }

  {
    const h = new Date().getHours();
    $("greet").textContent = h < 5 ? "夜深了" : h < 11 ? "早安" : h < 14 ? "午安" : h < 18 ? "下午好" : "晚安";
  }

  // ───────── 路由 ─────────
  const VIEWS = ["overview", "plan", "leetcode", "wins", "pipeline", "retro", "company", "practice", "setup"];
  function route() {
    if (location.hash === "#jobs") history.replaceState(null, "", "#company"); // 每日職缺已併進職缺與公司
    const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "overview";
    document.querySelectorAll("section[data-view]").forEach((s) => s.classList.toggle("on", s.dataset.view === v));
    document.querySelectorAll("nav a").forEach((a) => (a.getAttribute("href") === "#" + v ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
    if (v === "practice") renderPracticeSetup();
  }
  addEventListener("hashchange", route);

  // ───────── 資料庫 ─────────
  function watchCollection(name, apply, query) {
    let timer = setTimeout(() => $("offline").classList.remove("hidden"), 10000);
    (query || S.db.collection(name)).onSnapshot(
      (snap) => {
        if (!snap.metadata.fromCache) {
          clearTimeout(timer);
          $("offline").classList.add("hidden");
        }
        apply(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        renderAll();
      },
      () => {
        clearTimeout(timer);
        $("offline").classList.remove("hidden");
      },
    );
  }

  const LANG_EN = `

---
Output language: the user is using the English interface. Write every human-readable part of your reply in natural English, including all free-text values inside JSON, even where the instructions above say 繁體中文. Keep JSON keys, IDs, URLs, and any fixed option values listed in the instructions (for example 推薦投遞｜可以投｜不建議, question categories, stage or status names) exactly as written there.`;

  async function boot() {
    route();
    renderAll();
    [S.db, S.mcp, S.sample, S.tts, S.dict, S.assets] = await Promise.all(
      ["db", "mcp", "sample", "tts", "dictation", "assets"].map((c) => window.claude?.use?.(c).catch(() => null) ?? Promise.resolve(null)),
    );
    // 套用「我的檔案」選的模型：包一層，每次呼叫都帶上等級／模型；各功能自己指定的設定優先
    if (S.sample) {
      const raw = S.sample;
      const pick = (opts = {}) => {
        const o = { ...opts };
        if (S.settings.modelTier && !o.modelTier) o.modelTier = S.settings.modelTier;
        if (S.settings.model && !o.model) { o.model = S.settings.model; if (!o.modelTier) o.modelTier = "default"; }
        return o;
      };
      const note = (r) => { if (r?.modelApplied) S.modelApplied = r.modelApplied; return r; };
      // 英文介面：在單次請求的最後加上語言指示（模擬面試是對話陣列，語言照那場設定，不另外加）
      const langed = (input) => (I18N.lang === "en" && typeof input === "string" ? input + LANG_EN : input);
      // 個資遮罩：送出前把姓名、電話、證號等換成代號，回覆（含串流和 JSON）再換回原文。對照表只在這次呼叫的記憶體裡
      const guard = async (input, opts = {}) => {
        const { piiNames, ...o } = opts;
        if (!piiOn()) return { input: langed(input), o, m: null };
        const m = PII.createMasker({ names: [...piiCfg().names, ...(piiNames || [])], terms: piiCfg().terms });
        let x = m.maskInput(langed(input));
        if (m.size) x = PII.withNote(x, I18N.lang);
        await confirmSend(m, x, o.images?.length || 0);
        if (o.onText) { const f = o.onText; o.onText = (ev) => f({ ...ev, text: m.unmaskStream(ev?.text) }); }
        return { input: x, o, m };
      };
      const wrapped = async (input, opts) => {
        const g = await guard(input, opts);
        const r = note(await raw(g.input, pick(g.o)));
        return g.m && r ? { ...r, text: g.m.unmask(r.text) } : r;
      };
      wrapped.json = async (input, opts) => {
        const g = await guard(input, opts);
        const r = await raw.json(g.input, pick(g.o));
        return g.m ? g.m.unmaskDeep(r) : r;
      };
      wrapped.limits = (...a) => raw.limits(...a);
      S.sample = wrapped;
    }
    if (!S.db) {
      $("ov-lede").textContent = "這個畫面讀不到資料庫：請在 claude.ai 登入後打開這個 Artifact。";
      return;
    }
    S.db.doc("config/settings").onSnapshot((snap) => {
      const first = !S.settingsLoaded && !snap.metadata.fromCache;
      S.settings = snap.exists ? { ...snap.data() } : {};
      if (!snap.metadata.fromCache) S.settingsLoaded = true;
      if (S.settings.lang && S.settings.lang !== I18N.lang) I18N.setLang(S.settings.lang);
      fillSettingsForm();
      if (first || (S.settings.sheetId && S.weeksState === "idle")) loadTracker();
      renderAll();
    });
    S.db.doc("config/plan").onSnapshot((snap) => {
      if (snap.metadata.fromCache && !snap.exists) return; // 快取裡沒有不代表真的沒有
      S.plan = snap.exists ? { ...snap.data() } : null;
      S.planLoaded = true;
      if (!P2.dirty) loadDraft(S.plan?.slots || []);
      renderAll();
    });
    S.db.doc("config/resume").onSnapshot((snap) => {
      if (snap.metadata.fromCache && !snap.exists) return;
      S.resume = snap.exists ? { ...snap.data() } : null;
      S.resumeLoaded = true;
      fillResume();
      renderAll();
    });
    watchCollection("jobs", (rows) => { S.jobs = rows.filter((r) => r.status !== "deleted"); }); // 刪除的職缺只留一筆空殼，讀通知信時才不會又收回來
    watchCollection("lcdaily", (rows) => (S.lcHist = rows));
    watchCollection("tracker", (rows) => { S.track = rows; computeWeeks(); });
    watchCollection("wins", (rows) => (S.wins = rows.sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.createdAt || "").localeCompare(a.createdAt || ""))));
    watchCollection("leetcode", (rows) => (S.lc = rows));
    S.db.collection("shareinbox").onSnapshot((snap) => { if (!snap.metadata?.fromCache) takeShareInbox(snap.docs.map((d) => ({ id: d.id, ...d.data() }))); });
    S.db.collection("lcinbox").onSnapshot((snap) => { if (!snap.metadata?.fromCache) drainLcInbox(snap.docs.map((d) => ({ id: d.id, ...d.data() }))); });
    S.db.doc(`lcdaily/${JH.today()}`).onSnapshot((snap) => { S.lcToday = snap.exists ? { ...snap.data() } : null; renderAll(); });
    watchCollection("retros", (rows) => (S.retros = rows.sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.createdAt || "").localeCompare(a.createdAt || ""))));
    watchCollection("apps", (rows) => (S.apps = rows));
    watchCollection("fits", (rows) => (S.fits = Object.fromEntries(rows.map((r) => [r.id, r]))));
    watchCollection("briefs", (rows) => (S.briefs = Object.fromEntries(rows.map((r) => [r.id, r]))));
    watchCollection("preps", (rows) => (S.preps = Object.fromEntries(rows.map((r) => [r.id, r]))));
    watchCollection("reviews", (rows) => (S.reviews = Object.fromEntries(rows.map((r) => [r.id, r]))));
    watchCollection("practice", (rows) => (S.practice = rows), S.db.collection("practice").orderBy("createdAt", "desc").limit(300));
    watchCollection("skills", (rows) => (S.skills = Object.fromEntries(rows.map((r) => [r.id, r]))));
  }

  // AI 指示（Skills）：預設是 repo 裡 skills/*/SKILL.md（打包在 skills.js），使用者改過的存在 db 的 skills/{name}
  // 英文介面用 SKILL.en.md，使用者改過的英文版存在 skills/{name}--en
  const SKILL_DEFAULTS = window.JH_SKILLS || {};
  const SKILL_DEFAULTS_EN = window.JH_SKILLS_EN || {};
  const skKey = (name) => (I18N.lang === "en" ? `${name}--en` : name);
  const skDefault = (name) => (I18N.lang === "en" && SKILL_DEFAULTS_EN[name]) || SKILL_DEFAULTS[name] || "";
  const skillMd = (name) => S.skills[skKey(name)]?.md || skDefault(name);
  const skill = (name) => JH.parseSkill(skillMd(name)).body;

  // 給 Claude 的求職者檔案：想找的工作 ＋ 摘要 ＋ 履歷原文（不會放進有網路搜尋的請求）
  const TARGET_FIELDS = [["roles", "目標職稱"], ["level", "年資與層級"], ["loc", "地點／遠端"], ["salary", "期望薪資"], ["ind", "想去的產業／公司類型"], ["no", "不考慮的"], ["note", "其他"]];
  const targetText = () => TARGET_FIELDS.filter(([k]) => S.settings.target?.[k]).map(([k, l]) => `- ${l}：${S.settings.target[k]}`).join("\n");
  // 開著個資保護時，履歷的任職期間只留年份（HIPAA：和個人有關的日期只保留年）
  const resumeForAi = (max) => { const t = S.resume.text.slice(0, max); return piiOn() ? PII.yearsOnly(t) : t; };
  const profile = () => {
    const parts = [];
    const t = targetText();
    if (t) parts.push("## 想找的工作\n" + t);
    if ((S.settings.profile || "").trim()) parts.push("## 求職檔案摘要\n" + S.settings.profile.trim());
    if (S.wins?.length) parts.push("## 近期工作戰績（可以當作面試故事的素材）\n" + JH.winsSummary(S.wins, 15));
    if (S.resume?.text) parts.push("## 履歷原文\n" + resumeForAi(9000));
    return parts.join("\n\n") || "（求職者還沒上傳履歷，也還沒寫想找的工作）";
  };

  // ───────── 每週追蹤（Google 試算表） ─────────
  async function loadTracker() {
    if (S.track.length) { computeWeeks(); return renderAll(); } // 已經改用 artifact 裡的紀錄
    const id = S.settings.sheetId;
    if (!id || !S.mcp) {
      S.weeksState = id ? "nomcp" : "unset";
      computeWeeks();
    renderAll();
      return;
    }
    S.weeksState = "loading";
    computeWeeks();
    renderAll();
    try {
      const tab = S.settings.trackerTab || "5週追蹤";
      const res = await S.mcp.callTool(SHEETS, "get_values", { spreadsheetId: id, range: `'${tab}'!A1:P1000` }, { cache: false });
      const values = JH.findValues(res.payload);
      S.sheetWeeks = JH.parseTracker(values);
      S.weeksState = "ok";
      S.weeksError = S.sheetWeeks.length ? "" : `「${tab}」分頁裡找不到「第 N 週 / 任務 / 日期」的區塊。`;
    } catch (e) {
      S.weeksState = "error";
      S.weeksError = e?.code === "tool_error" ? "讀不到試算表：請確認連結正確，而且是原生 Google 試算表（不是 .xlsx）。" : mcpErr(e, SHEETS);
    }
    computeWeeks();
    renderAll();
  }

  async function markTask(task, day = JH.today()) {
    if (S.weeksSource === "db") return markTrack(task, day);
    const week = S.weeks.find((w) => w.dates.includes(day));
    if (!week) throw new Error(`試算表裡找不到包含 ${day} 的週次區塊，請先在試算表新增這一週。`);
    const t = week.tasks.find((x) => x.task === task);
    if (!t) throw new Error(`第 ${week.week} 週沒有「${task}」這項任務。`);
    const k = week.dates.indexOf(day);
    const value = Math.round(t.daily[k]) + 1;
    const tab = S.settings.trackerTab || "5週追蹤";
    try {
      await S.mcp.callTool(SHEETS, "update_values", {
        spreadsheetId: S.settings.sheetId,
        range: `'${tab}'!${JH.DAY_COLS[k]}${t.row}`,
        values: [[value]],
      });
    } catch (e) {
      throw new Error(mcpErr(e, SHEETS));
    }
    await loadTracker();
    return { week: week.week, value };
  }

  // ───────── 總覽 ─────────
  function bars(rows, opts = {}) {
    const max = opts.max ?? Math.max(1, ...rows.map((r) => r.value));
    return rows
      .map((r) => {
        const w = opts.rate ? Math.min(100, (r.value / Math.max(1.1, max)) * 100) : (r.value / max) * 100;
        const tiers = opts.rate ? [0.5, 0.8, 1].map((t) => `<span class="tier" style="left:${(t / Math.max(1.1, max)) * 100}%"></span>`).join("") : "";
        return `<div class="bar" title="${esc(r.title || "")}"><span>${esc(r.label)}</span><span class="track"><span class="fill ${r.cls || ""}" style="width:${w}%"></span>${tiers}</span><span class="num">${esc(r.text ?? r.value)}</span></div>`;
      })
      .join("");
  }

  function renderOverview() {
    const apps = S.apps;
    const d = JH.today();
    const passed = apps.filter((a) => JH.stageLevel(a) >= 1).length;
    const r2 = apps.filter((a) => JH.stageLevel(a) >= JH.STAGES.indexOf("二面")).length;
    const active = apps.filter((a) => a.status === "進行中");
    const waiting = apps.filter((a) => a.status === "等待回覆");
    const done = JH.pastWeeks(S.weeks);
    const cur = JH.currentWeek(S.weeks);
    const closed = done.filter((w) => !w.inProgress);
    const last = closed.at(-1);
    const prevAvg = closed.length > 1 ? closed.slice(0, -1).reduce((s, w) => s + w.rate, 0) / (closed.length - 1) : null;

    $("ov-title").textContent = apps.length ? `投遞 ${apps.length} 家，${r2} 家進入二面以上` : "求職總覽";
    $("ov-lede").innerHTML =
      (apps.length ? `<b>${passed}</b> 家通過履歷關，<b>${active.length}</b> 家正在面試，<b>${waiting.length}</b> 家等待回覆。` : "還沒有投遞紀錄：到「機會追蹤」新增，或從試算表備註匯入。") +
      (last ? ` 上週（第 ${last.week} 週）計畫完成率 <b>${pct(last.rate)}</b>${prevAvg != null ? `，之前平均 <b>${pct(prevAvg)}</b>` : ""}。` : "") +
      (cur?.inProgress ? ` 本週目前 <b>${pct(cur.rate)}</b>（${n(cur.done)} / ${n(cur.planned)} 項）。` : "");

    const setup = [];
        if (S.weeksState === "unset" && S.settingsLoaded) setup.push(`還沒接上每週追蹤試算表：到 <a href="#setup">我的檔案</a> 的「其他設定」貼上 Google 試算表連結。`);
    if (S.weeksState === "error") setup.push(esc(S.weeksError) + ` <button class="btn sm" data-act="reload-sheet">重新讀取</button>`);
    if (S.weeksState === "ok" && S.weeksError) setup.push(esc(S.weeksError));
    $("ov-setup").innerHTML = setup.map((s) => `<p class="notice">${s}</p>`).join("");

    // 重點卡片：深藍主卡（本週完成率＋趨勢）、橘色進行中卡、其餘白卡
    const rates = done.map((w) => w.rate);
    const delta = cur && prevAvg != null ? cur.rate - prevAvg : null;
    const meter = (v) => `<span class="meter"><i style="width:${Math.round(Math.min(1, v || 0) * 100)}%"></i></span>`;
    const card = (l, v, sub, ratio, cls = "") => `<div class="kpi ${cls}"><span class="l">${l}</span><span class="n">${v}</span><span class="s">${sub}</span>${ratio != null ? meter(ratio) : ""}</div>`;
    $("ov-kpis").innerHTML =
      `<div class="hero"><div class="top"><span class="l">本週計畫完成率</span><span class="chip light">${done.length} 週紀錄</span></div>
        <div class="n">${cur ? pct(cur.rate) : "—"}${cur ? `<small>第 ${cur.week} 週</small>` : ""}</div>
        <div class="chips">${delta != null ? `<span class="chip">${delta >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(delta * 100))}%</span><span>比之前平均</span>` : ""}
          ${cur ? `<span class="chip light">${n(cur.done)} / ${n(cur.planned)} 項</span>` : `<span>接上 Google 試算表後會顯示</span>`}</div>
        ${spark(rates)}
        ${done.length ? `<div class="axis"><span>${JH.mmdd(done[0].start)}</span><span>${JH.mmdd(done.at(-1).start)}</span></div>` : ""}</div>` +
      card("已投遞", apps.length, `${waiting.length} 家等待回覆`, null) +
      card("進行中的面試", active.length, esc(active.map((a) => a.company).join("、")) || "目前沒有", null, "orange") +
      card("通過履歷關", passed, apps.length ? `通過率 ${pct(passed / apps.length)}` : "—", apps.length ? passed / apps.length : 0) +
      card("二面以上", r2, apps.length ? `佔投遞 ${pct(r2 / apps.length)}` : "—", apps.length ? r2 / apps.length : 0);

    // 本週任務
    const k = cur ? cur.dates.indexOf(d) : -1;
    $("ov-tasks").innerHTML =
      cur && k >= 0
        ? cur.tasks
            .map((t, i) => {
              const r = t.planned ? t.done / t.planned : 0;
              return `<li><span class="tile t${(i % 4) + 1}">${esc([...tr(t.task)][0] || "?")}</span>
              <span class="li-main"><b>${esc(t.task)}</b><small>完成 ${n(t.done)} / ${n(t.planned)}・今天 ${n(t.daily[k])}</small><span class="meter"><i class="${r < 0.5 ? "low" : r < 0.8 ? "mid" : ""}" style="width:${Math.round(Math.min(1, r) * 100)}%"></i></span></span>
              <span class="li-end ${r < 0.5 ? "bad" : ""}">${pct(r)}</span>
              <button class="btn plus" data-act="mark" data-task="${esc(t.task)}" aria-label="${esc(t.task)} 今天 +1">+</button></li>`;
            })
            .join("")
        : `<li class="empty">${S.weeksState === "ok" ? "試算表裡還沒有包含今天的週次區塊。" : S.weeksState === "loading" ? "讀取試算表中…" : "接上 Google 試算表後會顯示。"}</li>`;

    const CAL = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/></svg>`;
    const up = apps.filter((a) => a.nextAt && a.nextAt.slice(0, 10) >= d && a.status === "進行中").sort((a, b) => a.nextAt.localeCompare(b.nextAt));
    $("ov-upcoming").innerHTML = up.length
      ? up.map((a, i) => `<li><span class="tile ${i ? "soft" : "t4"}">${CAL}</span>
          <a href="#company" class="li-main" style="text-decoration:none;color:inherit" data-open-company="${esc(a.company)}" data-role="${esc(a.role)}" data-stage="${esc(a.next || a.stage)}"><b>${esc(a.company)}</b><small>${esc(a.next || a.stage)}${a.role ? "・" + esc(a.role) : ""}</small></a>
          <span class="li-end">${JH.mmdd(a.nextAt)}<small>${esc(a.nextAt.slice(11, 16))}</small></span>
          <a class="btn sm" href="#practice" data-practice="${esc(a.company)}" data-role="${esc(a.role)}">練習</a></li>`).join("")
      : `<li class="empty">沒有排定的面試。在「機會追蹤」填上下次面試時間，這裡就會提醒你。</li>`;

    const top = S.jobs.filter((j) => j.status === "new" && j.foundAt >= JH.addDays(d, -1) && (j.score ?? 0) >= 70).sort((a, b) => b.score - a.score).slice(0, 6);
    $("ov-topjobs").innerHTML = top.length
      ? top.map((j) => `<li><span class="score ${j.score >= 80 ? "hi" : "mid"}">${esc(j.score)}</span><span class="li-main"><b>${link(j.url, j.title)}</b><small>${esc(j.company)}・${esc(j.reason)}</small></span></li>`).join("")
      : `<li class="empty">今天還沒有 70 分以上的新職缺。到 <a href="#company">職缺與公司</a> 搜尋 LinkedIn 或讀通知信。</li>`;

    $("ov-weeks").innerHTML = done.length
      ? bars(done.map((w) => ({ label: `第 ${w.week} 週 · ${JH.mmdd(w.start)}`, value: w.rate, text: pct(w.rate), cls: w.inProgress ? "cur" : w.rate < 0.8 ? "low" : "", title: `完成 ${n(w.done)} / ${n(w.planned)} 項` })), { rate: true })
      : `<p class="cap">接上試算表後會顯示。</p>`;
    $("ov-funnel").innerHTML = bars(JH.funnel(apps).map(([label, value], i) => ({ label, value, cls: "p" + i })));
    $("ov-status").innerHTML = bars(["進行中", "等待回覆", "未錄取", "錄取"].map((s) => ({ label: s, value: apps.filter((a) => a.status === s).length, cls: s === "未錄取" ? "bad" : s === "等待回覆" ? "p2" : s === "進行中" ? "p3" : "p0" })));

    // 熱圖
    const tasks = [...new Set(done.flatMap((w) => w.tasks.map((t) => t.task)))];
    $("ov-heat").innerHTML = done.length
      ? `<thead><tr><th>任務</th>${done.map((w) => `<th>第${w.week}週</th>`).join("")}<th>合計</th></tr></thead><tbody>${tasks
          .map((task) => {
            let P = 0, D = 0;
            const cells = done.map((w) => {
              const t = w.tasks.find((x) => x.task === task);
              const p = t?.planned || 0, dd = t?.done || 0;
              P += p; D += dd;
              return heatCell(p, dd, `${task}｜第 ${w.week} 週`);
            });
            return `<tr><td>${esc(task)}</td>${cells.join("")}${heatCell(P, D, `${task}｜合計`)}</tr>`;
          })
          .join("")}</tbody>`
      : "";

    const plans = S.weeks.filter((w) => w.future || w.inProgress).flatMap((w) => w.notes.map((note) => ({ w, note })));
    $("ov-plans-wrap").classList.toggle("hidden", !plans.length);
    $("ov-plans").innerHTML = plans.map(({ w, note }, i) => `<li><span class="tile soft">${JH.mmdd(w.start)}</span><span class="li-main"><b>${JH.mmdd(w.start)} 那週</b><small>${esc(note)}</small></span></li>`).join("");

    const rv = cur && S.reviews[cur.start];
    if (rv && !reviewRunning) {
      renderMd($("rv-out"), rv.md);
      $("rv-status").textContent = `上次更新 ${new Date(rv.updatedAt).toLocaleString(I18N.locale())}`;
      $("rv-run").textContent = "重新產生本週檢討";
    }
  }
  function spark(rates) {
    if (rates.length < 2) return `<svg class="spark" viewBox="0 0 300 110" aria-hidden="true"></svg>`;
    const max = Math.max(1.1, ...rates);
    const pts = rates.map((r, i) => [6 + (i * 288) / (rates.length - 1), 100 - (r / max) * 92]);
    const line = pts.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ");
    const [lx, ly] = pts.at(-1);
    const y80 = (100 - (0.8 / max) * 92).toFixed(1);
    return `<svg class="spark" viewBox="0 0 300 110" role="img" aria-label="每週完成率趨勢：${rates.map((r) => pct(r)).join("、")}">
      <defs><linearGradient id="sg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff5a1f" stop-opacity=".35"/><stop offset="1" stop-color="#ff5a1f" stop-opacity="0"/></linearGradient></defs>
      <line x1="0" x2="300" y1="${y80}" y2="${y80}" stroke="rgba(255,255,255,.25)" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/>
      <polygon points="6,104 ${line} ${lx.toFixed(1)},104" fill="url(#sg)"/>
      <polyline points="${line}" fill="none" stroke="#ff5a1f" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
      <circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="5" fill="#fff" stroke="#ff5a1f" stroke-width="3" vector-effect="non-scaling-stroke"/></svg>`;
  }
  function heatCell(p, d, title) {
    if (!p) return `<td></td>`;
    const r = d / p;
    if (!d) return `<td><div class="c zero" title="${esc(title)}：0 / ${n(p)}">0%</div></td>`;
    const a = 0.15 + 0.85 * Math.min(1, r);
    return `<td><div class="c" title="${esc(title)}：${n(d)} / ${n(p)}" style="background:color-mix(in srgb,var(--c0) ${Math.round(a * 100)}%,transparent);color:${a > 0.55 ? "#fff" : "var(--fg)"}">${pct(r)}</div></td>`;
  }

  let reviewRunning = false;
  async function runReview() {
    if (!S.sample) return ($("rv-status").textContent = "這個畫面不能使用 Claude。");
    const cur = JH.currentWeek(S.weeks);
    const key = cur?.start || JH.today();
    const recent = JH.pastWeeks(S.weeks).slice(-4).map((w) => ({ week: w.week, range: `${w.start}~${w.end}`, inProgress: w.inProgress, rate: pct(w.rate), tasks: w.tasks.map((t) => `${t.task} ${n(t.done)}/${n(t.planned)}`), notes: w.notes }));
    const upcoming = S.weeks.filter((w) => w.future).flatMap((w) => w.notes.map((x) => `${w.start} 那週：${x}`));
    const practice = S.practice.filter((p) => p.overall).slice(0, 10).map((p) => ({ date: (p.createdAt || "").slice(0, 10), company: p.company, focus: p.focus, score: p.overall }));
    const apps = S.apps.map(({ date, company, role, stage, status, next, nextAt }) => ({ date, company, role, stage, status, next, nextAt }));
    const prompt = `${skill("weekly-review")}

今天是 ${JH.today()}。

<使用者檔案>
${profile()}
</使用者檔案>

最近四週的計畫完成度（最後一週可能還在進行中）：
${JSON.stringify(recent)}

之後幾週已經排定的事：
${upcoming.join("\n") || "（沒有）"}

投遞與面試紀錄：
${JSON.stringify(apps)}

最近的模擬面試成績：
${JSON.stringify(practice)}`;
    reviewRunning = true;
    $("rv-run").disabled = true;
    $("rv-status").textContent = "整理中…";
    try {
      const { text } = await S.sample(prompt, { cache: false, onText: ({ text }) => { $("rv-status").textContent = ""; renderMd($("rv-out"), text); } });
      await S.db.doc(`reviews/${key}`).set({ md: text, updatedAt: new Date().toISOString() });
      $("rv-status").textContent = "已儲存";
    } catch (e) {
      $("rv-status").textContent = sampleErr(e);
    } finally {
      reviewRunning = false;
      $("rv-run").disabled = false;
    }
  }


  // ───────── 求職任務：每週計畫 ─────────
  const TEMPLATE = [
    ["週一晚", "漏斗檢討、決定這週投哪幾家 ＋ LeetCode 1 題", 1, 1],
    ["週二晚", "中文行為模擬 20–30 分", 0.5, 0],
    ["週三晚", "LeetCode 1 題 ＋ 聯繫 1 個人", 1, 1],
    ["週四晚", "LeetCode 1 題（用英文講思路）", 0.75, 1],
    ["週五晚", "LeetCode 1 題", 0.75, 1],
    ["週六上午", "投遞 2 小時 ＋ 系統設計（或如何解決問題的案例）1 小時", 3, 0],
    ["週六下午", "Medium 2 小時 ＋ 面試故事 1 小時 ＋ LeetCode 1 題", 3.75, 1],
    ["週日", "LeetCode 1 題 ＋ 英文行為模擬 1 小時 ＋ 中文行為模擬 30 分 ＋ 聯繫人脈 30 分", 2.75, 1],
  ].map(([when, task, hours, leetcode]) => ({ when, task, hours, leetcode }));
  const P2 = { rows: [], dirty: false, draft: null, busy: false };
  const fmtH = (h) => (Math.round(h * 100) / 100).toFixed(2);

  function loadDraft(slots) {
    P2.rows = slots.map(JH.cleanSlot);
    P2.dirty = false;
    renderPlanRows();
  }
  function markDirty() {
    P2.dirty = true;
    renderPlanTotals();
  }
  function renderPlanRows() {
    const tb = $("pn-rows");
    if (!tb) return;
    tb.innerHTML = P2.rows.length
      ? P2.rows
          .map(
            (r, i) => `<tr data-i="${i}">
        <td data-l="時間"><input type="text" data-k="when" value="${esc(r.when)}" aria-label="第 ${i + 1} 列時間" placeholder="週一晚"></td>
        <td data-l="任務"><input type="text" data-k="task" value="${esc(r.task)}" aria-label="第 ${i + 1} 列任務" placeholder="要做什麼"></td>
        <td data-l="時數"><input type="number" class="est" data-k="hours" min="0" max="24" step="0.25" value="${r.hours}" aria-label="第 ${i + 1} 列時數"></td>
        <td data-l="LeetCode"><input type="number" class="est" data-k="leetcode" min="0" max="50" step="1" value="${r.leetcode}" aria-label="第 ${i + 1} 列 LeetCode 題數"></td>
        <td><div class="row" style="justify-content:flex-end;gap:4px">
          <button class="btn icon-btn" data-plan="up" aria-label="上移" ${i ? "" : "disabled"}>↑</button>
          <button class="btn icon-btn" data-plan="down" aria-label="下移" ${i < P2.rows.length - 1 ? "" : "disabled"}>↓</button>
          <button class="btn icon-btn" data-plan="del" aria-label="刪除這列">✕</button></div></td></tr>`,
          )
          .join("")
      : `<tr><td colspan="5" class="empty">${S.planLoaded ? "還沒有每週計畫。按「從範本開始」或「請 Claude 設計」，也可以自己新增一列。" : "載入中…"}</td></tr>`;
    renderPlanTotals();
  }
  function renderPlanTotals() {
    const t = JH.planTotals(P2.rows);
    const line = (label, g, cls = "") => `<tr class="${cls}"><td></td><td>${label}</td><td class="est num">${fmtH(g.hours)}</td><td class="est num">${g.leetcode}</td><td></td></tr>`;
    $("pn-foot").innerHTML = P2.rows.length
      ? line("平日小計（週一至週五）", t.weekday) + line("週末小計（週六、週日）", t.weekend) + (t.other.hours || t.other.leetcode ? line("沒寫星期幾的", t.other) : "") + line("合計", t.total, "total")
      : "";
    const card = (l, v, sub, cls = "") => `<div class="kpi ${cls}"><span class="l">${l}</span><span class="n">${v}</span><span class="s">${sub}</span></div>`;
    $("pn-kpis").innerHTML =
      card("每週合計", `${fmtH(t.total.hours)}<small style="font-size:15px;font-weight:500;color:inherit;opacity:.75"> 小時</small>`, `${P2.rows.length} 個時段`, "orange") +
      card("平日小計", fmtH(t.weekday.hours), "週一至週五（小時）") +
      card("週末小計", fmtH(t.weekend.hours), "週六、週日（小時）") +
      card("LeetCode", t.total.leetcode, `題／週・平日 ${t.weekday.leetcode}、週末 ${t.weekend.leetcode}`);
    $("pn-save").disabled = !P2.dirty || P2.busy;
    $("pn-revert").disabled = !P2.dirty;
    $("pn-status").textContent = P2.dirty ? "有還沒儲存的修改" : S.plan?.updatedAt ? `已儲存・${new Date(S.plan.updatedAt).toLocaleString(I18N.locale())}` : "";
  }

  async function savePlan() {
    if (!S.db || !S.planLoaded) return;
    P2.busy = true;
    renderPlanTotals();
    try {
      const slots = P2.rows.map(JH.cleanSlot).filter((r) => r.when || r.task);
      await S.db.doc("config/plan").set({ slots, rationale: P2.rationale ?? S.plan?.rationale ?? "", updatedAt: new Date().toISOString() });
      P2.dirty = false;
      P2.rationale = undefined;
    } catch (e) {
      $("pn-status").textContent = "儲存失敗，請再試一次。";
    } finally {
      P2.busy = false;
      renderPlanTotals();
    }
  }

  function planContext() {
    const recent = JH.pastWeeks(S.weeks).slice(-4).map((w) => ({ week: w.week, rate: pct(w.rate), tasks: w.tasks.map((t) => `${t.task} ${n(t.done)}/${n(t.planned)}`) }));
    const active = S.apps.filter((a) => a.status === "進行中" || a.status === "等待回覆").map(({ company, role, stage, status, next, nextAt }) => ({ company, role, stage, status, next, nextAt }));
    return `<求職者檔案（履歷、目標職缺）>
${profile().slice(0, 12000)}
</求職者檔案>

進行中與等待回覆的投遞：
${JSON.stringify(active)}

試算表最近四週各項任務的完成狀況（完成/計畫）：
${JSON.stringify(recent)}`;
  }
  const PLAN_FORMAT = `只回 JSON：{"rationale":"三到五句繁體中文，說明為什麼這樣排、跟原本比改了什麼","slots":[{"when":"","task":"","hours":1,"leetcode":0}]}`;

  async function askPlan(prompt, statusEl, btn, opts = {}) {
    if (!S.sample) return (statusEl.textContent = "這個畫面不能使用 Claude。");
    btn.disabled = true;
    statusEl.textContent = opts.label || "Claude 正在排計畫…";
    try {
      const r = await S.sample.json(prompt, { effort: "medium", ...(opts.images?.length ? { images: opts.images } : {}) });
      const slots = (Array.isArray(r?.slots) ? r.slots : []).map(JH.cleanSlot).filter((x) => x.when && x.task);
      if (!slots.length) throw { code: "invalid_json" };
      P2.draft = { slots, rationale: String(r?.rationale || "") };
      renderPlanDraft();
      statusEl.textContent = "排好了，在上面確認。";
      $("pn-draft").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (e) {
      statusEl.textContent = sampleErr(e);
    } finally {
      btn.disabled = false;
    }
  }
  function designPlan(e) {
    e.preventDefault();
    const budget = parseFloat($("pn-budget").value) || 13.5;
    const prompt = `${skill("weekly-plan")}

這次要做的事：重新設計。今天是 ${JH.today()}。
每週可以投入約 ${budget} 小時。
這陣子的重點：${$("pn-focus").value.trim() || "（沒有特別指定，依目標職缺判斷）"}
時間限制：${$("pn-limits").value.trim() || "（沒有）"}

${planContext()}

${P2.rows.length ? `目前的計畫：\n${JSON.stringify(P2.rows)}\n` : `可以參考這種排法：\n${JSON.stringify(TEMPLATE)}\n`}
${PLAN_FORMAT}`;
    askPlan(prompt, $("pn-design-status"), $("pn-design"));
  }
  function adjustPlan(e) {
    e.preventDefault();
    const ask = $("pn-adjust").value.trim();
    if (!ask) return ($("pn-adjust-status").textContent = "請先寫要怎麼調整。");
    if (!P2.rows.length) return ($("pn-adjust-status").textContent = "還沒有計畫可以調整，先用「請 Claude 設計」或「從範本開始」。");
    const prompt = `${skill("weekly-plan")}

這次要做的事：調整。今天是 ${JH.today()}。

使用者的要求：${ask}

目前的計畫：
${JSON.stringify(P2.rows)}

${planContext()}

${PLAN_FORMAT}`;
    askPlan(prompt, $("pn-adjust-status"), $("pn-adjust-go"));
  }
  function renderPlanDraft() {
    const d = P2.draft;
    $("pn-draft").classList.toggle("hidden", !d);
    if (!d) return;
    const t = JH.planTotals(d.slots);
    const before = JH.planTotals(P2.rows);
    $("pn-draft-sum").textContent = `合計 ${fmtH(t.total.hours)} 小時（平日 ${fmtH(t.weekday.hours)}、週末 ${fmtH(t.weekend.hours)}）・LeetCode ${t.total.leetcode} 題` + (P2.rows.length ? `；目前是 ${fmtH(before.total.hours)} 小時、${before.total.leetcode} 題` : "");
    $("pn-draft-why").textContent = d.rationale;
    $("pn-draft-list").innerHTML = d.slots
      .map((x) => {
        const day = JH.slotDay(x.when);
        return `<li><span class="tile ${day < 0 ? "soft" : day < 5 ? "t1" : "t4"}">${esc(day < 0 ? "?" : "一二三四五六日"[day])}</span><span class="li-main"><b>${esc(x.when)}</b><small>${esc(x.task)}</small></span><span class="li-end">${fmtH(x.hours)} h<small>LeetCode ${x.leetcode}</small></span></li>`;
      })
      .join("");
  }

  // 總覽：今天排到的時段
  function renderToday() {
    const el = $("ov-today");
    if (!el) return;
    const day = JH.todayIndex();
    const slots = JH.slotsForDay(S.plan?.slots, day);
    el.innerHTML = slots.length
      ? slots.map((x) => `<div class="today"><span class="tile t4">${"一二三四五六日"[day]}</span><span class="li-main"><b>今天排的：${esc(x.when)}・${fmtH(x.hours)} 小時</b><small>${esc(x.task)}</small></span></div>`).join("")
      : S.plan?.slots?.length
        ? `<div class="today"><span class="tile soft">休</span><span class="li-main"><b>今天沒有排任務</b><small>可以到 <a href="#plan">每週目標</a> 調整每週計畫。</small></span></div>`
        : `<div class="today"><span class="tile soft">＋</span><span class="li-main"><b>還沒有每週計畫</b><small>到 <a href="#plan">每週目標</a> 讓 Claude 依你的履歷和目標職缺設計一份。</small></span></div>`;
  }

  // ───────── 每日職缺 ─────────



  // LinkedIn 搜尋連結（用一般 <a> 開在瀏覽器，不經過 Claude）
  const LS = { touched: false };
  function lsDefaults() {
    if (LS.touched) return;
    const kw = S.settings.keywords || S.settings.target?.roles || "";
    if (document.activeElement?.id !== "ls-kw") $("ls-kw").value = kw;
    if (document.activeElement?.id !== "ls-loc") $("ls-loc").value = (S.settings.target?.loc || "台灣").split(/[,，、/]/)[0].trim();
  }
  function renderLinkedinLinks() {
    const kws = $("ls-kw").value.split(/[,，、;；\n]+/).map((x) => x.trim()).filter(Boolean).slice(0, 8);
    const loc = $("ls-loc").value.trim();
    const t = $("ls-time").value, wt = $("ls-remote").value;
    const url = (k) => {
      const p = new URLSearchParams({ keywords: k });
      const LOCS = { 台灣: "Taiwan", 臺灣: "Taiwan", 台北: "Taipei, Taiwan", 臺北: "Taipei, Taiwan", 台北市: "Taipei, Taiwan", 新北: "New Taipei City, Taiwan", 新竹: "Hsinchu, Taiwan", 台中: "Taichung, Taiwan", 臺中: "Taichung, Taiwan", 台南: "Tainan, Taiwan", 高雄: "Kaohsiung, Taiwan", 桃園: "Taoyuan, Taiwan" };
      if (loc) p.set("location", LOCS[loc] || loc);
      if (t) p.set("f_TPR", t);
      if (wt) p.set("f_WT", wt);
      return `https://www.linkedin.com/jobs/search/?${p}`;
    };
    $("ls-links").innerHTML = kws.length
      ? kws.map((k) => `<a class="btn ${kws.length === 1 ? "pri" : ""}" href="${esc(url(k))}" target="_blank" rel="noopener">🔎 ${esc(k)}</a>`).join("")
      : `<span class="cap">先輸入關鍵字，或到 <a href="#setup">我的檔案</a> 填目標職稱。</span>`;
    const q = encodeURIComponent(kws[0] || "");
    $("ls-more").innerHTML = kws.length ? `其他網站：<a href="https://www.cake.me/jobs/${q}" target="_blank" rel="noopener">Cake</a>・<a href="https://www.yourator.co/jobs?term[]=${q}" target="_blank" rel="noopener">Yourator</a>・<a href="https://www.104.com.tw/jobs/search/?keyword=${q}" target="_blank" rel="noopener">104</a>（用第一個關鍵字）。看到想要的職缺，用下面職缺板的「＋ 加一個職缺」收進來，貼上職缺描述就能分析。` : "";
  }

  async function ingest(jobs) {
    let added = 0;
    for (const j of jobs) {
      const ref = S.db.doc(`jobs/${j.id}`);
      const snap = await ref.get();
      if (snap.exists) continue; // 看過的職缺不重收，也不覆蓋狀態
      await ref.set({ source: j.source, title: j.title, company: j.company, location: j.location || "", url: j.url || "", salary: j.salary || "", tags: j.tags || "", foundAt: JH.today(), status: "new" });
      added++;
    }
    return added;
  }

  async function threadBodies(query) {
    const res = await S.mcp.callTool(GMAIL, "search_threads", { query, pageSize: 20, view: "THREAD_VIEW_IDS_ONLY" }, { cache: false });
    const ids = (res.payload?.threads || []).map((t) => t.id).filter(Boolean);
    const bodies = [];
    for (const id of ids) {
      const t = await S.mcp.callTool(GMAIL, "get_thread", { threadId: id, messageFormat: "PLAIN_TEXT" });
      for (const m of t.payload?.messages || []) if (m.plaintextBody) bodies.push(m.plaintextBody);
    }
    return bodies;
  }

  async function readGmail() {
    const out = $("jb-report");
    if (!S.mcp) return (out.textContent = "這個畫面不能使用連接器。");
    const btn = $("jb-gmail");
    btn.disabled = true;
    const report = [];
    try {
      out.textContent = "讀取 LinkedIn 通知信…";
      const li = (await threadBodies("from:(jobalerts-noreply@linkedin.com OR jobs-noreply@linkedin.com) newer_than:3d")).flatMap(JH.parseLinkedInAlert);
      report.push(`LinkedIn 新增 ${await ingest(li)} 筆`);
    } catch (e) {
      report.push(e?.code ? mcpErr(e, GMAIL) : `LinkedIn：${e.message || e}`);
    }
    try {
      out.textContent = report.join("；") + "。讀取 Cake 通知信…";
      const bodies = await threadBodies("from:(cake.me OR cakeresume.com) newer_than:3d");
      if (!bodies.length) report.push("Cake 近 3 天沒有通知信");
      else if (!S.sample) report.push("Cake 通知信要用 Claude 擷取，這個畫面不能使用 Claude");
      else {
        const list = await S.sample.json(
          `從下面的求職平台職缺通知信擷取職缺清單。只列出信裡真的有的職缺，不要編造；行銷文字與非職缺連結略過。
只回 JSON 陣列，每筆：{"title":"","company":"","location":"","url":"職缺頁完整網址","salary":""}，沒有的欄位用空字串。

${bodies.join("\n\n=====\n\n").slice(0, 60000)}`,
          { effort: "low" },
        );
        const jobs = (Array.isArray(list) ? list : [])
          .filter((j) => JH.safeUrl(j?.url) && j.title && j.company)
          .map((j) => ({ id: "cake-" + JH.hash(String(j.url).replace(/[?#].*$/, "")), source: "cake", title: String(j.title), company: String(j.company), location: String(j.location || ""), url: String(j.url), salary: String(j.salary || "") }));
        report.push(`Cake 新增 ${await ingest(jobs)} 筆`);
      }
    } catch (e) {
      report.push(e?.code && e.code in { invalid_json: 1, rate_limited: 1, not_granted: 1, refused: 1 } ? `Cake：${sampleErr(e)}` : e?.code ? mcpErr(e, GMAIL) : `Cake：${e.message || e}`);
    }
    out.textContent = report.join("；") + "。";
    btn.disabled = false;
    const pending = S.jobs.filter((j) => j.score == null && j.status !== "dismissed").length;
    if (pending) out.textContent += ` 有 ${pending} 筆還沒評分，按「評分」。`;
  }

  async function scoreJobs(all = false) {
    const out = $("jb-report");
    if (!S.sample) return (out.textContent = "這個畫面不能使用 Claude。");
    const pending = S.jobs.filter((j) => (all || j.score == null) && j.status !== "dismissed").slice(0, all ? 300 : 120);
    if (!pending.length) return (out.textContent = "所有職缺都評過分了。");
    const btn = $("jb-score");
    btn.disabled = true;
    let scored = 0;
    try {
      for (let i = 0; i < pending.length; i += 30) {
        out.textContent = `評分中… ${scored} / ${pending.length}`;
        const batch = pending.slice(i, i + 30).map(({ id, title, company, location, salary, tags }) => ({ id, title, company, location, salary, tags }));
        const ids = new Set(batch.map((b) => b.id));
        const res = await S.sample.json(
          `${skill("job-scoring")}

<求職者檔案>
${profile()}
</求職者檔案>

職缺：
${JSON.stringify(batch)}

只回 JSON 陣列，每個職缺一筆，id 原樣回傳：[{"id":"…","score":85,"reason":"一句話繁體中文，說明為什麼適合或不適合"}]`,
          { effort: "low" },
        );
        for (const r of Array.isArray(res) ? res : []) {
          if (!ids.has(r?.id)) continue;
          await S.db.doc(`jobs/${r.id}`).update({ score: JH.clamp(r.score, 0, 100), reason: String(r.reason || "") });
          scored++;
        }
      }
      out.textContent = `評分完成：${scored} 筆。`;
    } catch (e) {
      out.textContent = `已評 ${scored} 筆，之後停下來了：${sampleErr(e)}`;
    } finally {
      btn.disabled = false;
    }
  }

  function renderJobs() {
    lsDefaults();
    renderLinkedinLinks();
    const pending = S.jobs.filter((j) => j.score == null && j.status !== "dismissed").length;
    $("jb-score").textContent = pending ? `評分 ${pending} 筆` : "評分";
  }

  async function setJobStatus(id, status) {
    const job = S.jobs.find((j) => j.id === id);
    if (!job) return;
    if (status === "applied" && job.status !== "applied") {
      await saveApp({ date: JH.today(), company: job.company, role: job.title, link: job.url || "", stage: "投遞", status: "等待回覆", next: "", nextAt: "", note: `從每日職缺（${SOURCE[job.source] || job.source}）投遞` });
    }
    await S.db.doc(`jobs/${id}`).update({ status });
  }

  // ───────── 面試進度 ─────────
  const newId = () => "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  async function saveApp(a, id = newId()) {
    await S.db.doc(`apps/${id}`).set({ ...JH.cleanApp(a), updatedAt: new Date().toISOString() });
    return id;
  }

  function renderPipeline() {
    const f = $("pl-filter").value;
    const order = { 進行中: 0, 等待回覆: 1, 錄取: 2, 未錄取: 3, 放棄: 4 };
    const rows = S.apps
      .filter((a) => f === "all" || (f === "open" ? a.status === "進行中" || a.status === "等待回覆" : a.status === f))
      .sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || (b.date || "").localeCompare(a.date || ""));
    $("pl-count").textContent = `${rows.length} / ${S.apps.length} 筆`;
    const cls = (s) => (s === "進行中" || s === "錄取" ? "ok" : s === "未錄取" ? "bad" : "mute");
    $("pl-rows").innerHTML = rows.length
      ? rows
          .map(
            (a) => `<tr data-id="${esc(a.id)}">
        <td class="num">${a.date ? JH.mmdd(a.date) : "—"}</td>
        <td>${link(a.link, a.company)}${a.role ? `<span class="sub">${esc(a.role)}</span>` : ""}</td>
        <td>${esc(a.stage)}</td>
        <td><span class="pill ${cls(a.status)}">${esc(a.status)}</span></td>
        <td>${a.nextAt ? `<b class="num">${esc(a.nextAt)}</b> ` : ""}${esc(a.next)}</td>
        <td style="max-width:280px">${esc(a.note)}</td>
        <td><div class="row" style="justify-content:flex-end"><button class="btn sm" data-edit>編輯</button>
          <a class="btn sm" href="#company" data-open-company="${esc(a.company)}" data-role="${esc(a.role)}" data-stage="${esc(a.next || a.stage)}">準備</a>
          <a class="btn sm" href="#retro" data-new-retro="${esc(a.company)}" data-role="${esc(a.role)}" data-stage="${esc(a.stage)}">復盤</a></div></td></tr>`,
          )
          .join("")
      : `<tr><td colspan="7" class="cap">沒有資料。</td></tr>`;
  }

  function openEditor(a) {
    S.editing = a?.id || null;
    const v = a || { date: JH.today(), stage: "投遞", status: "等待回覆" };
    for (const k of ["company", "role", "date", "stage", "status", "next", "link", "note"]) $("pf-" + k).value = v[k] || "";
    $("pf-nextAt").value = (v.nextAt || "").replace(" ", "T");
    $("pf-delete").classList.toggle("hidden", !S.editing);
    $("pf-err").textContent = "";
    $("pl-form").classList.remove("hidden");
    $("pf-company").focus();
  }

  let importArmed = false;
  async function importNotes() {
    const st = $("pl-import-status");
    if (!S.sample) return (st.textContent = "這個畫面不能使用 Claude。");
    const notes = S.weeks.filter((w) => w.notes.length).map((w) => `### 第 ${w.week} 週（${w.start} ~ ${w.end}）\n${w.notes.join("\n")}`).join("\n\n");
    if (!notes) return (st.textContent = S.weeksState === "ok" ? "試算表裡沒有找到備註。" : "請先在設定接上每週追蹤試算表。");
    if (S.apps.length && !importArmed) {
      importArmed = true;
      $("pl-import").textContent = `已有 ${S.apps.length} 筆，確定再匯入一次？`;
      return;
    }
    importArmed = false;
    $("pl-import").textContent = "從試算表備註匯入舊紀錄";
    $("pl-import").disabled = true;
    st.textContent = "Claude 正在整理試算表備註…";
    try {
      const list = await S.sample.json(
        `你把求職者試算表的自由備註整理成投遞紀錄，一家公司（同一職缺）一筆。
備註的慣例：『日期 公司』那一列是投遞，下一列通常是職缺網址；同一列後面的格子是後續進度。
判斷規則：
- 「人資一面」「人資初步訪談」→ stage=人資一面；「二面」→ 二面；「三面邀約」→ 三面；「線上測驗」→ 線上測驗。
- 「感謝信」「感謝函」「拒絕」→ status=未錄取；還在面試中或等通知 → 進行中；只有投遞沒有後續 → 等待回覆。
- 「沒有人資一面，直接二面」→ stage=二面。
- 不是投遞的備註（例如「這週要多投幾家」「1/18 出差」、CV 檔名）不要列成投遞。
- 同一家公司不同日期投不同職缺要分開。
stage 只能是：${JH.STAGES.join("、")}；status 只能是：${JH.STATUSES.join("、")}。

只回 JSON 陣列，每筆：{"date":"YYYY-MM-DD（只寫月/日就用該週的年份）","company":"","role":"","link":"緊接在下一列的網址，沒有就空字串","stage":"","status":"","next":"","nextAt":"YYYY-MM-DD HH:mm 或空字串","note":"備註原文的重點"}

${notes}`,
        { effort: "high" },
      );
      const apps = (Array.isArray(list) ? list : []).map(JH.cleanApp).filter((a) => a.company);
      for (const a of apps) await saveApp(a, "imp-" + JH.keyOf(a.company, a.role, a.date));
      st.textContent = `已匯入 ${apps.length} 筆，請看一遍有沒有判斷錯的地方。`;
    } catch (e) {
      st.textContent = sampleErr(e);
    } finally {
      $("pl-import").disabled = false;
    }
  }


  // ───────── 面試復盤 ─────────
  const R = { id: null, data: null, dirty: false };
  const blankQ = () => ({ q: "", answer: "", category: "行為題", rating: 0, note: "" });
  const FEEL = ["還沒評", "很糟", "卡住幾題", "普通", "不錯", "很順"];

  function renderRetro() {
    const st = JH.retroStats(S.retros);
    const card = (l, v, sub, cls = "") => `<div class="kpi ${cls}"><span class="l">${l}</span><span class="n">${v}</span><span class="s">${sub}</span></div>`;
    $("rt-kpis").innerHTML =
      card("復盤次數", st.interviews, "場面試") +
      card("記錄的題目", st.questions, "題") +
      card("平均分數", st.avg == null ? "—" : st.avg.toFixed(1), st.byAi ? `滿分 5 分・含 ${st.byAi} 題 Claude 評分` : "滿分 5 分") +
      card("最該加強", st.weakest ? esc(st.weakest.category) : "—", st.weakest ? `平均 ${st.weakest.avg.toFixed(1)} 分・${st.weakest.count} 題` : "打分後會顯示", "orange");
    $("rt-list").innerHTML = S.retros.length
      ? S.retros.map((r) => {
          const qs = (r.questions || []).filter((q) => q.q);
          const feel = +r.feel || 0;
          return `<li><span class="tile ${feel && feel <= 2 ? "t4" : feel >= 4 ? "t1" : "t2"}">${feel || "–"}</span>
            <button type="button" class="li-main" data-retro="${esc(r.id)}" style="all:unset;flex:1;min-width:140px;cursor:pointer"><b>${esc(r.company)}${r.round ? "・" + esc(r.round) : ""}</b><small>${esc(r.date ? JH.mmdd(r.date) : "")} ${esc(r.role || "")}・${qs.length} 題${r.review ? "・已復盤" : ""}</small></button>
            <span class="li-end">${esc(FEEL[feel])}</span></li>`;
        }).join("")
      : `<li class="empty">還沒有復盤紀錄。面試一結束就按「新增復盤」。</li>`;
    $("rt-cats").innerHTML = st.cats.length
      ? bars(st.cats.map((c) => ({ label: `${c.category}（${c.count}）`, value: c.avg ?? 0, text: c.avg == null ? "未評" : c.avg.toFixed(1), cls: c.avg == null ? "cur" : c.avg < 3 ? "low" : "" })), { max: 5 })
      : `<p class="empty">記錄題目並自評後，這裡會列出你的弱項。</p>`;
    $("rt-autoscore").classList.toggle("hidden", !st.unrated);
    if (!RS.running) $("rt-autoscore-status").textContent = st.unrated ? `還有 ${st.unrated} 題沒有分數。` : st.byAi ? `其中 ${st.byAi} 題是 Claude 評的，自己點分數會優先採用。` : "";
  }
  // 幫沒評分的題目補分數（不改你的自評，也不覆蓋完整復盤）
  const RS = { running: false };
  async function autoScoreRetros() {
    const st = $("rt-autoscore-status");
    if (!S.sample) return (st.textContent = "這個畫面不能使用 Claude。");
    const todo = S.retros.map((r) => {
      const scored = new Set([...(r.review?.answers || []), ...(r.aiScores || [])].filter((a) => +a?.score >= 1).map((a) => a.index));
      const qs = (r.questions || []).map((q, index) => ({ index, q: q.q, answer: q.answer || "", category: q.category, note: q.note || "", rating: +q.rating || 0 })).filter((q) => q.q && !q.rating && !scored.has(q.index));
      return { r, qs };
    }).filter((x) => x.qs.length);
    if (!todo.length) return (st.textContent = "每一題都有分數了。");
    RS.running = true;
    $("rt-autoscore").disabled = true;
    let n = 0;
    try {
      for (const [i, { r, qs }] of todo.entries()) {
        st.textContent = `評分中… ${i + 1} / ${todo.length}：${r.company}`;
        const res = await S.sample.json(`${skill("interview-retro")}

這次只要替每一題打分數。
公司：${r.company}｜關卡：${r.round || "未填"}｜整體感覺：${FEEL[+r.feel || 0]}
${JSON.stringify(qs.map(({ index, q, answer, category, note }) => ({ index, q, answer: answer.slice(0, 1500), category, note: note.slice(0, 300) })))}
只回 JSON：{"scores":[{"index":0,"score":3,"comment":"一句話說少了什麼"}]}`, { effort: "low" });
        const ok = new Set(qs.map((q) => q.index));
        const add = (res?.scores || []).filter((a) => ok.has(a?.index) && +a.score >= 1).map((a) => ({ index: a.index, score: JH.clamp(Math.round(+a.score), 1, 5), comment: String(a.comment || "").slice(0, 300) }));
        if (add.length) { await S.db.doc(`retros/${r.id}`).update({ aiScores: [...(r.aiScores || []), ...add] }); n += add.length; }
      }
      st.textContent = `幫 ${n} 題評好分數了。`;
    } catch (e) {
      st.textContent = sampleErr(e);
    } finally {
      RS.running = false;
      $("rt-autoscore").disabled = false;
    }
  }

  function openRetro(r) {
    R.id = r?.id || null;
    R.data = r ? JSON.parse(JSON.stringify(r)) : { company: "", role: "", round: "", date: JH.today(), format: "視訊", feel: 0, questions: [blankQ(), blankQ(), blankQ()], good: "", bad: "", follow: "" };
    delete R.data.id;
    if (!R.data.questions?.length) R.data.questions = [blankQ()];
    R.dirty = false;
    $("rt-form-title").textContent = r ? `${r.company} ${r.round || ""} 復盤` : "新增復盤";
    for (const [k, id] of [["company", "rf-company"], ["role", "rf-role"], ["round", "rf-round"], ["date", "rf-date"], ["format", "rf-format"], ["good", "rf-good"], ["bad", "rf-bad"], ["follow", "rf-follow"]]) $(id).value = R.data[k] || "";
    $("rf-feel").value = String(R.data.feel || 0);
    $("rf-delete").classList.toggle("hidden", !R.id);
    $("rf-err").textContent = "";
    $("rf-status").textContent = "";
    renderQuestions();
    renderRetroReview();
    $("rt-form").classList.remove("hidden");
    $("rt-form").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function renderQuestions() {
    $("rf-qs").innerHTML = R.data.questions
      .map((q, i) => `<div class="qcard" data-q="${i}">
        <div class="qhead"><span class="qnum">${i + 1}</span>
          <input type="text" data-f="q" value="${esc(q.q)}" placeholder="面試官問了什麼" aria-label="第 ${i + 1} 題題目">
          <select data-f="category" aria-label="第 ${i + 1} 題題型">${JH.Q_CATS.map((c) => `<option value="${c}" ${c === q.category ? "selected" : ""}>${c}</option>`).join("")}</select>
          <span class="rate" role="group" aria-label="第 ${i + 1} 題自評">${[1, 2, 3, 4, 5].map((v) => `<button type="button" data-rate="${v}" aria-pressed="${q.rating === v}" aria-label="${v} 分">${v}</button>`).join("")}</span>
          <button type="button" class="btn icon-btn" data-delq aria-label="刪除第 ${i + 1} 題">✕</button></div>
        <textarea data-f="answer" placeholder="你當時怎麼回答（重點、例子、數字；卡住的地方也寫下來）" aria-label="第 ${i + 1} 題我的回答">${esc(q.answer)}</textarea>
        <input type="text" data-f="note" value="${esc(q.note)}" placeholder="面試官的反應或追問（選填）" style="margin-top:8px;width:100%" aria-label="第 ${i + 1} 題備註">
        <div data-fb></div></div>`)
      .join("");
    renderRetroReview();
  }

  function renderRetroReview() {
    const rv = R.data?.review;
    document.querySelectorAll("#rf-qs [data-fb]").forEach((el) => (el.innerHTML = ""));
    $("rf-ai").innerHTML = "";
    if (!rv) return;
    for (const a of rv.answers || []) {
      const el = document.querySelector(`#rf-qs [data-q="${a.index}"] [data-fb]`);
      if (!el) continue;
      el.innerHTML = `<div class="fb"><b>回饋・${a.score} / 5</b><p>${esc(a.comment)}</p></div><div class="fb better"><b>更好的答法</b><p>${esc(a.better)}</p></div>`;
    }
    $("rf-ai").innerHTML = `<div class="sec"><h3>Claude 的整體復盤</h3><p style="white-space:pre-wrap">${esc(rv.summary)}</p>
      ${rv.patterns?.length ? `<h3 style="margin-top:12px">反覆出現的問題</h3><ul>${rv.patterns.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
      ${rv.next?.length ? `<h3 style="margin-top:12px">下一關之前要做的事</h3><ol>${rv.next.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>` : ""}
      ${rv.likely?.length ? `<h3 style="margin-top:12px">下一關可能會問</h3><ul>${rv.likely.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}</div>`;
  }

  function collectRetro() {
    const d = R.data;
    for (const [k, id] of [["company", "rf-company"], ["role", "rf-role"], ["round", "rf-round"], ["date", "rf-date"], ["format", "rf-format"], ["good", "rf-good"], ["bad", "rf-bad"], ["follow", "rf-follow"]]) d[k] = $(id).value.trim();
    d.feel = +$("rf-feel").value || 0;
    d.questions = d.questions.map(JH.cleanQuestion);
    return d;
  }

  async function saveRetro(e) {
    e?.preventDefault();
    const d = collectRetro();
    if (!d.company) return ($("rf-err").textContent = "請填公司名稱"), false;
    const id = R.id || "r" + Date.now().toString(36);
    try {
      await S.db.doc(`retros/${id}`).set({ ...d, questions: d.questions.filter((q) => q.q || q.answer), createdAt: d.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() });
      R.id = id;
      R.dirty = false;
      $("rf-delete").classList.remove("hidden");
      $("rf-status").textContent = "已儲存";
      return true;
    } catch {
      $("rf-err").textContent = "儲存失敗，請再試一次。";
      return false;
    }
  }

  async function reviewRetro() {
    if (!S.sample) return ($("rf-status").textContent = "這個畫面不能使用 Claude。");
    const d = collectRetro();
    const qs = d.questions.map((q, index) => ({ index, ...q })).filter((q) => q.q);
    if (!qs.length) return ($("rf-status").textContent = "先記下至少一題。");
    const prep = S.preps[JH.keyOf(d.company, d.role)];
    const btn = $("rf-review");
    btn.disabled = true;
    $("rf-status").textContent = "Claude 正在逐題看你的回答…";
    try {
      const r = await S.sample.json(
        `${skill("interview-retro")}

<求職者檔案>
${profile().slice(0, 12000)}
</求職者檔案>
${prep?.md ? `\n<這家公司的面試方向>\n${prep.md.slice(0, 6000)}\n</這家公司的面試方向>\n` : ""}
公司：${d.company}｜職缺：${d.role || "未填"}｜關卡：${d.round || "未填"}｜形式：${d.format}｜整體感覺：${FEEL[d.feel]}
做得好的（自述）：${d.good || "—"}
下次要改的（自述）：${d.bad || "—"}
面試官透露的資訊：${d.follow || "—"}

題目與回答（index 原樣回傳）：
${JSON.stringify(qs.map(({ index, q, answer, category, rating, note }) => ({ index, q, answer, category, selfRating: rating, note })))}

只回 JSON：{"summary":"三到五句整體評估","patterns":["這場反覆出現的問題"],"next":["下一關之前要做的事，依重要性排序，最多 5 項"],"likely":["依這場的走向，下一關可能會問的題目，最多 5 題"],"answers":[{"index":0,"score":1到5,"comment":"這題答得怎麼樣、少了什麼","better":"更好的答法"}]}`,
        { effort: "high" },
      );
      const review = {
        summary: String(r?.summary || ""), patterns: (r?.patterns || []).map(String).slice(0, 8), next: (r?.next || []).map(String).slice(0, 5), likely: (r?.likely || []).map(String).slice(0, 5),
        answers: (r?.answers || []).filter((a) => Number.isInteger(a?.index) && qs.some((q) => q.index === a.index)).map((a) => ({ index: a.index, score: JH.clamp(a.score, 1, 5), comment: String(a.comment || ""), better: String(a.better || "") })),
        at: new Date().toISOString(),
      };
      R.data.review = review;
      renderRetroReview();
      if (await saveRetro()) $("rf-status").textContent = "復盤完成，已儲存";
    } catch (e) {
      $("rf-status").textContent = sampleErr(e);
    } finally {
      btn.disabled = false;
    }
  }

  async function retroToBank() {
    const d = collectRetro();
    const qs = d.questions.filter((q) => q.q);
    if (!d.company || !qs.length) return ($("rf-status").textContent = "要有公司名稱和至少一題。");
    const key = JH.keyOf(d.company, d.role);
    const cur = S.preps[key];
    const have = new Set((cur?.questions || []).map((q) => q.question));
    const catMap = { 自我介紹: "行為題", 反問: "公司與動機", 英文: "英文題", 其他: "行為題" };
    const add = qs.filter((q) => !have.has(q.q)).map((q, i) => {
      const fb = d.review?.answers?.find((a) => a.index === d.questions.indexOf(q));
      return { category: catMap[q.category] || q.category, question: q.q, why: "", source: `我的面試 ${d.date || ""} ${d.round || ""}`.trim(), hint: fb?.better || q.answer.slice(0, 200) };
    });
    if (!add.length) return ($("rf-status").textContent = "這些題目已經都在題庫裡了。");
    try {
      await S.db.doc(`preps/${key}`).set({ company: d.company, role: d.role, stage: cur?.stage || "", md: cur?.md || "", questions: [...(cur?.questions || []), ...add], updatedAt: new Date().toISOString() });
      $("rf-status").textContent = `已把 ${add.length} 題加進 ${d.company} 的題庫，模擬面試選「題庫指定題」就能練。`;
    } catch {
      $("rf-status").textContent = "加入題庫失敗，請再試一次。";
    }
  }

  // ───────── 公司研究與面試準備 ─────────
  function openCompany(name, role = "", stage = "") {
    S.company = { name: name.trim(), role: role.trim(), stage: stage.trim() };
    try { localStorage.setItem("jh-company", JSON.stringify(S.company)); } catch {}
    $("co-name").value = S.company.name;
    $("co-role").value = S.company.role;
    $("co-stage").value = tr(S.company.stage || "");
    renderCompany();
  }

  function renderCompany() {
    const { name, role } = S.company;
    $("co-title").textContent = name ? `${name}：公司研究與面試準備` : "公司研究與面試準備";
    const recent = [];
    const seen = new Set();
    for (const [c, r] of [...S.apps.filter((a) => a.status === "進行中" || a.status === "等待回覆").map((a) => [a.company, a.role]), ...Object.values(S.preps).map((p) => [p.company, p.role])]) {
      const k = JH.keyOf(c, r);
      if (c && !seen.has(k)) seen.add(k), recent.push([c, r || ""]);
    }
    $("co-recent").innerHTML = recent.slice(0, 16).map(([c, r]) => `<button class="btn sm" data-open-company="${esc(c)}" data-role="${esc(r)}">${esc(c)}${r ? "｜" + esc(r.slice(0, 22)) : ""}</button>`).join("");
    $("co-body").classList.toggle("hidden", !name);
    if (!name) return;
    $("co-practice").dataset.practice = name;
    $("co-practice").dataset.role = role;
    const brief = S.briefs[JH.keyOf(name)];
    if (!running.research) {
      renderMd($("co-brief"), brief?.md);
      renderSources($("co-brief-src"), brief?.sources);
      $("co-research").textContent = brief ? "重新研究" : "研究這家公司";
      $("co-research-status").textContent = brief ? `上次更新 ${new Date(brief.updatedAt).toLocaleString(I18N.locale())}` : "還沒研究過這家公司。";
    }
    const prep = S.preps[JH.keyOf(name, role)];
    if (!running.prep) {
      renderMd($("co-prep-out"), prep?.md);
      $("co-prep").textContent = prep ? "重新整理題庫" : "整理面試題庫";
      $("co-prep-status").textContent = prep ? `上次更新 ${new Date(prep.updatedAt).toLocaleString(I18N.locale())}` : "還沒整理題庫。建議先研究公司，題庫會參考那份簡報。";
    }
    const qs = prep?.questions || [];
    $("co-qs-wrap").classList.toggle("hidden", !qs.length);
    const cats = [...new Set(qs.map((q) => q.category))];
    $("co-qs").innerHTML = cats
      .map((c) => `<details open><summary><b>${esc(c)}</b>（${qs.filter((q) => q.category === c).length}）</summary><ul>${qs
        .filter((q) => q.category === c)
        .map((q) => `<li style="margin-bottom:8px">${esc(q.question)} ${JH.safeUrl(q.source) ? link(q.source, "出處") : `<span class="pill mute">推測</span>`}<span class="cap" style="display:block;margin:0">想看：${esc(q.why)}｜方向：${esc(q.hint)}</span></li>`)
        .join("")}</ul></details>`)
      .join("");
  }

  function renderSources(ul, sources) {
    ul.innerHTML = (sources || []).filter((s) => JH.safeUrl(s.url)).slice(0, 20).map((s) => `<li>${link(s.url, s.title || s.url)}</li>`).join("");
  }

  const running = { research: null, prep: null, fit: false };
  async function streamTask(kind, prompt, { onDone, statusEl, outEl, btn, stopBtn, srcEl }) {
    if (!S.sample) return (statusEl.textContent = "這個畫面不能使用 Claude。");
    const lim = await S.sample.limits().catch(() => null);
    const search = !!lim?.webSearch;
    const ctl = new AbortController();
    running[kind] = ctl;
    btn.disabled = true;
    stopBtn.classList.remove("hidden");
    statusEl.textContent = search ? "Claude 正在上網查資料，通常要一兩分鐘…" : "這個畫面不能上網搜尋，Claude 會用已知的資料回答（沒有來源）…";
    try {
      const res = await S.sample(prompt, { webSearch: search, cache: false, signal: ctl.signal, onText: ({ text }) => { statusEl.textContent = "撰寫中…"; renderMd(outEl, text); } });
      if (srcEl) renderSources(srcEl, res.sources);
      statusEl.textContent = "儲存中…";
      await onDone(res);
      statusEl.textContent = "已儲存";
    } catch (e) {
      statusEl.textContent = sampleErr(e);
      if (RA.running && ["rate_limited", "not_granted"].includes(e?.code)) throw e;
    } finally {
      running[kind] = null;
      btn.disabled = false;
      stopBtn.classList.add("hidden");
    }
  }

  function researchCompany() {
    const { name, role } = S.company;
    const prompt = `${skill("company-research")}

今天是 ${JH.today()}。
公司：${name}
應徵職缺：${role || "（未指定）"}`;
    return streamTask("research", prompt, {
      statusEl: $("co-research-status"), outEl: $("co-brief"), btn: $("co-research"), stopBtn: $("co-research-stop"), srcEl: $("co-brief-src"),
      onDone: (res) => S.db.doc(`briefs/${JH.keyOf(name)}`).set({ company: name, role, md: res.text, sources: (res.sources || []).slice(0, 30), updatedAt: new Date().toISOString() }),
    });
  }

  function researchInterview() {
    const { name, role, stage } = S.company;
    const brief = S.briefs[JH.keyOf(name)];
    const prompt = `${skill("interview-prep")}

今天是 ${JH.today()}。
公司：${name}
職缺：${role || "（未指定）"}
接下來的關卡：${stage || "（未指定）"}
${brief ? `\n<已整理的公司簡報>\n${brief.md.slice(0, 15000)}\n</已整理的公司簡報>` : ""}`;
    return streamTask("prep", prompt, {
      statusEl: $("co-prep-status"), outEl: $("co-prep-out"), btn: $("co-prep"), stopBtn: $("co-prep-stop"),
      onDone: async (res) => {
        $("co-prep-status").textContent = "把題目整理成清單…";
        let questions = [];
        try {
          const r = await S.sample.json(
            `把下面面試準備文件裡的題目整理成清單。只收文件裡真的有的題目，出處照抄文件（網址或「推測」）。
category 只能是：行為題、技術題、系統設計、履歷深挖、公司與動機、英文題。
只回 JSON：{"questions":[{"category":"","question":"","why":"面試官想從這題看出什麼，一句話","source":"網址或推測","hint":"回答方向"}]}

${res.text}`,
            { effort: "low" },
          );
          questions = (r?.questions || []).filter((q) => q?.question).map((q) => ({ category: String(q.category || "行為題"), question: String(q.question), why: String(q.why || ""), source: String(q.source || "推測"), hint: String(q.hint || "") }));
        } catch {}
        await S.db.doc(`preps/${JH.keyOf(name, role)}`).set({ company: name, role, stage, md: res.text, questions, updatedAt: new Date().toISOString() });
      },
    });
  }

  // ───────── 語音模擬面試 ─────────
  const P = { phase: "setup", turns: [], thinking: false, listening: false, speaking: false, startedAt: 0, finalText: "", partial: "", ctl: null, id: "", setup: null, createdAt: "", saving: Promise.resolve() };
  const formVals = () => ({
    company: $("pr-company").value.trim(), role: $("pr-role").value.trim(), language: $("pr-lang").value, focus: $("pr-focus").value,
    persona: $("pr-persona").value, strict: $("pr-strict").value,
    questions: $("pr-focus").value === "題庫指定題" ? [...document.querySelectorAll(".pr-q:checked")].map((c) => c.value) : [],
  });
  // 面試開始後設定就固定在 P.setup（接續練習時也從紀錄還原）
  const setupVals = () => (P.phase !== "setup" && P.setup ? P.setup : formVals());

  // 每一輪都自動存檔：沒按「結束」、關掉分頁或回饋失敗，逐字稿都還在，之後可以接著練
  const elapsedSec = () => (P.startedAt ? Math.round((Date.now() - P.startedAt) / 1000) : 0);
  function savePractice(extra = {}) {
    if (!P.id || !S.db) return Promise.resolve();
    const s = P.setup;
    const doc = {
      company: s.company, role: s.role, jobKey: JH.keyOf(s.company, s.role), usedBrief: !!companyContext(s.company, s.role).brief, usedFit: !!companyContext(s.company, s.role).fit,
      language: s.language, focus: s.focus, persona: s.persona || "auto", strict: s.strict || "normal", questions: s.questions || [],
      turns: P.turns, elapsedSec: elapsedSec(), status: "open", createdAt: P.createdAt, updatedAt: new Date().toISOString(),
      ...(P.feedback ? { feedback: P.feedback, overall: P.feedback.overall } : {}),
      ...(P.interim ? { interim: P.interim } : {}),
      ...extra,
    };
    // 同一份文件一次只寫一筆
    P.saving = P.saving.then(() => S.db.doc(`practice/${P.id}`).set(doc)).then(
      () => { $("pr-saved").textContent = `已自動存檔 ${new Date().toTimeString().slice(0, 5)}`; },
      (e) => { $("pr-saved").textContent = `存檔失敗：${e?.message || e}`; throw e; },
    );
    const p = P.saving;
    P.saving = P.saving.catch(() => {});
    return p;
  }
  const isOpen = (p) => p.status === "open" || p.status === "paused" || (!p.feedback && p.turns?.length);

  // 可以選來練習的職缺：投遞中 → 收藏／已投遞的每日職缺 → 研究過的公司
  function jobOptions() {
    const seen = new Set(), out = [];
    const push = (company, role, tag) => {
      company = (company || "").trim(); role = (role || "").trim();
      const k = JH.keyOf(company, role);
      if (!company || seen.has(k)) return;
      seen.add(k); out.push({ company, role, tag, key: k });
    };
    S.apps.filter((a) => a.status === "進行中").forEach((a) => push(a.company, a.role, `面試中・${a.next || a.stage}`));
    S.apps.filter((a) => a.status === "等待回覆").forEach((a) => push(a.company, a.role, "等待回覆"));
    S.jobs.filter((j) => j.status === "saved" || j.status === "applied").forEach((j) => push(j.company, j.title, j.status === "saved" ? "收藏" : "已投遞"));
    Object.values(S.preps).forEach((p) => push(p.company, p.role, "有題庫"));
    Object.values(S.briefs).forEach((b) => push(b.company, b.role, "研究過"));
    return out;
  }
  let jobSig = "";
  function sectionOf(md, re) {
    const m = new RegExp(`^##\\s*[^\\n]*${re}[^\\n]*\\n([\\s\\S]*?)(?=^##\\s|$(?![\\s\\S]))`, "m").exec(md || "");
    return m ? m[0].trim() : "";
  }
  function companyContext(company, role) {
    const prep = company ? S.preps[JH.keyOf(company, role)] : null;
    const brief = company ? S.briefs[JH.keyOf(company)] : null;
    const ck = (company || "").trim().toLowerCase();
    const retros = company ? S.retros.filter((r) => (r.company || "").trim().toLowerCase() === ck) : [];
    const past = company ? S.practice.filter((p) => p.id !== P.id && p.feedback && JH.keyOf(p.company || "", p.role || "") === JH.keyOf(company, role)) : [];
    // 職缺分析：先找同公司同職稱；沒填職稱、而這家公司剛好只分析過一個職缺時也用它
    let fit = company ? S.fits[JH.keyOf(company, role)] : null;
    if (!fit && company && !role) {
      const same = Object.values(S.fits).filter((f) => (f.company || "").trim().toLowerCase() === ck);
      if (same.length === 1) fit = same[0];
    }
    return { prep, brief, retros, past, fit };
  }

  function fitBlock(fit, forCoach = false) {
    if (!fit) return "";
    const list = (title, arr) => (arr?.length ? `${title}：\n${arr.map((x) => `- ${x}`).join("\n")}` : "");
    const jd = (fit.jd || S.jobs.find((j) => JH.keyOf(j.company, j.title) === JH.keyOf(fit.company, fit.title))?.jd || "").slice(0, forCoach ? 3000 : 6000);
    return [
      "<職缺分析>",
      `職缺：${fit.company}｜${fit.title || ""}　適配度：${fit.fit ?? "?"}／100`,
      fit.role ? `這個職缺實際在做什麼：${fit.role}` : "",
      list("候選人符合的地方", fit.match),
      list("候選人缺少或要補強的", fit.gaps),
      list("建議候選人拿來講的戰績或專案", fit.stories),
      list("面試前要準備的", fit.prep),
      forCoach ? list("職缺關鍵字", fit.keywords) : "",
      jd ? `職缺描述：\n${jd}` : "",
      "</職缺分析>",
    ].filter(Boolean).join("\n");
  }

  function renderPracticeSetup() {
    // 職缺下拉選單（內容有變才重建，避免蓋掉使用者的選擇）
    const opts = jobOptions();
    const sig = opts.map((o) => o.key + o.tag).join("|");
    if (sig !== jobSig) {
      jobSig = sig;
      const curKey = JH.keyOf($("pr-company").value, $("pr-role").value);
      $("pr-job").innerHTML = `<option value="">自己輸入／通用練習</option>` + opts.map((o, i) => `<option value="${i}" ${o.key === curKey ? "selected" : ""}>${esc(o.company)}${o.role ? "｜" + esc(o.role.slice(0, 30)) : ""}（${esc(o.tag)}）</option>`).join("");
    }
    const s = setupVals();
    const { prep, brief, retros, past, fit } = companyContext(s.company, s.role);
    // 題庫勾選
    const qs = [...(prep?.questions || []), ...retros.flatMap((r) => (r.questions || []).filter((q) => q.q).map((q) => ({ category: q.category, question: q.q })))];
    const uniq = [...new Map(qs.map((q) => [q.question, q])).values()];
    const checked = new Set([...document.querySelectorAll(".pr-q:checked")].map((c) => c.value));
    $("pr-picker").classList.toggle("hidden", s.focus !== "題庫指定題");
    $("pr-qs").innerHTML = uniq.length
      ? uniq.map((q, i) => { const v = `[${q.category}] ${q.question}`; return `<label class="row" style="font-size:15px;margin:4px 0;flex-wrap:nowrap;align-items:flex-start"><input type="checkbox" class="pr-q" id="pr-q${i}" value="${esc(v)}" style="min-height:auto;margin-top:4px" ${checked.has(v) ? "checked" : ""}> ${esc(v)}</label>`; }).join("")
      : `<p class="cap">這個職缺還沒有題目：到「公司研究」整理題庫，或在「重要面談復盤」記下被問過的題目。</p>`;
    const caps = [];
    if (!S.sample) caps.push("這個畫面不能使用 Claude");
    if (!S.dict) caps.push("這裡不能語音輸入（請用 Chrome 或新版 Claude 桌面版），可以打字作答");
    if (!S.tts) caps.push("這裡不能朗讀，面試官的話只會顯示文字");
    $("pr-caps").textContent = [P.notice, ...caps].filter(Boolean).join("；");

    // 面試官會參考的資料
    const go = (label) => `<a class="btn sm" href="#company" data-open-company="${esc(s.company)}" data-role="${esc(s.role)}">${label}</a>`;
    const item = (tile, title, sub, end) => `<li><span class="tile ${tile}">${[...tr(title)][0]}</span><span class="li-main"><b>${title}</b><small>${sub}</small></span>${end || ""}</li>`;
    $("pr-sources").innerHTML = !s.company
      ? `<li class="empty">選一個職缺或填公司名稱，這裡會列出這家公司的研究、題庫和你的復盤紀錄。沒填就是通用練習。</li>`
      : [
          brief ? item("t1", "公司簡報", `<span class="src-ok">已研究</span>・${new Date(brief.updatedAt).toLocaleDateString(I18N.locale())} 更新・面試官會問你對公司和產品的理解`, go("查看"))
                : item("soft", "公司簡報", `<span class="src-no">還沒研究</span>・建議先研究，面試官才問得出這家公司會問的問題`, go("去研究")),
          prep ? item("t2", "面試題庫與方向", `<span class="src-ok">${(prep.questions || []).length} 題</span>${prep.stage ? "・" + esc(prep.stage) : ""}・會照這家公司的面試流程和題型出題`, go("查看"))
               : item("soft", "面試題庫與方向", `<span class="src-no">還沒整理</span>`, go("去整理")),
          fit ? item("t1", "職缺分析", `<span class="src-ok">適配度 ${esc(String(fit.fit ?? "?"))}</span>・會依職缺描述出題，並追問你要補強的地方${fit.gaps?.[0] ? `：${esc(fit.gaps[0])}` : ""}`, "")
              : item("soft", "職缺分析", `<span class="src-no">還沒分析</span>・到「職缺與公司 → 職缺板」按「看分析」，面試官就能照職缺要求出題`, ""),
          retros.length ? item("t3", "我的面試復盤", `<span class="src-ok">${retros.length} 場</span>・${retros.reduce((n, r) => n + (r.questions || []).filter((q) => q.q).length, 0)} 題真實題目、上次答不好的會再追問`, "")
                        : item("soft", "我的面試復盤", `<span class="src-no">還沒有</span>・真的面過之後到「重要面談復盤」記錄`, ""),
          past.length ? item("t4", "這個職缺練過的", `<span class="src-ok">${past.length} 次</span>・會針對上次的待改進處追問：${esc(past[0]?.feedback?.improvements?.[0] || "—")}`, "")
                      : item("soft", "這個職缺練過的", `<span class="src-no">第一次練</span>`, ""),
        ].join("");
    const peek = sectionOf(brief?.md, "一定要知道");
    if (peek) renderMd($("pr-brief-peek"), peek); else $("pr-brief-peek").innerHTML = "";

    renderPracticeProgress();
  }

  let prFilter = "";
  function renderPracticeProgress() {
    const groups = JH.practiceByJob(S.practice);
    $("pr-hist-wrap").classList.toggle("hidden", !S.practice.length);
    $("pr-jobs").innerHTML = groups
      .map((g) => {
        const max = 10;
        const dots = g.scores.slice(-10).map((v) => `<i style="height:${Math.max(8, (v / max) * 100)}%" title="${v} 分"></i>`).join("");
        return `<button type="button" class="jobcard" data-prjob="${esc(g.key)}" aria-pressed="${prFilter === g.key}">
          <b>${esc(g.company || "通用練習")}</b><small>${esc(g.role || "")}${g.role ? "・" : ""}練了 ${g.count} 次・最近 ${JH.mmdd(g.lastDate)}</small>
          <div class="row" style="justify-content:space-between;align-items:flex-end"><span class="big">${g.latest ?? "—"}<small> / 10</small></span>
            ${g.change != null ? `<span class="delta ${g.change < 0 ? "down" : ""}">${g.change >= 0 ? "▲" : "▼"} ${Math.abs(g.change)}</span>` : ""}<span class="dots">${dots}</span></div>
          <small>最高 ${g.best ?? "—"} 分${g.nextFix ? `・下次改：${esc(g.nextFix)}` : ""}</small>
          <span class="row" style="margin-top:4px"><span class="btn sm" data-practice="${esc(g.company)}" data-role="${esc(g.role)}" role="link">再練一次</span></span></button>`;
      })
      .join("");
    const rows = prFilter ? S.practice.filter((p) => JH.keyOf(p.company || "", p.role || "") === prFilter) : S.practice;
    const g = groups.find((x) => x.key === prFilter);
    $("pr-hist-title").textContent = g ? `${g.company || "通用練習"}${g.role ? "｜" + g.role : ""} 的練習紀錄` : "所有練習紀錄";
    $("pr-hist-all").classList.toggle("hidden", !prFilter);
    $("pr-hist").innerHTML = rows
      .map((p) => `<tr data-past="${esc(p.id)}"><td class="num">${esc((p.createdAt || "").slice(0, 10))}</td><td>${esc(p.company || "通用練習")}<span class="sub">${esc(p.role || "")}</span></td><td>${esc(p.focus)}｜${p.language === "en" ? "英文" : "中文"}${personaLabel(p) ? `<span class="sub">${esc(personaLabel(p))}</span>` : ""}</td><td class="num">${isOpen(p) ? `<span class="pill">未完成</span>` : `<b>${esc(p.overall ?? "—")}</b> / 10`}</td><td style="max-width:420px">${isOpen(p) ? `已回答 ${(p.turns || []).filter((t) => t.role === "candidate").length} 題${p.interim ? `・初步回饋 ${esc(p.interim.overall)} / 10：${esc((p.interim.summary || "").slice(0, 60))}` : "，點開可以先分析或接著練"}` : esc(p.feedback?.summary || "")}</td></tr>`)
      .join("");
  }

  function showPast(id, fresh) {
    const p0 = S.practice.find((x) => x.id === id);
    const p = p0 && fresh ? { ...p0, interim: fresh } : p0;
    if (!p) return;
    const open = isOpen(p);
    $("pr-past").classList.remove("hidden");
    $("pr-past").dataset.id = id;
    $("pr-past-title").textContent = `${p.company || "通用練習"}${p.role ? "｜" + p.role : ""}`;
    $("pr-past-meta").textContent = `${(p.createdAt || "").slice(0, 10)}・${p.focus}・${p.language === "en" ? "英文" : "中文"}${personaLabel(p) ? "・" + personaLabel(p) : ""}・${open ? "未完成" : `${p.overall} / 10`}`;
    $("pr-past-resume").textContent = open ? "接著練" : "接著這場再練";
    $("pr-past-resume").classList.toggle("hidden", !(p.turns || []).length);
    const answeredN = (p.turns || []).filter((t) => t.role === "candidate").length;
    $("pr-past-analyze").classList.toggle("hidden", !open || !answeredN);
    $("pr-past-analyze").textContent = p.interim ? "重新分析目前的回答" : "先分析目前的回答";
    if (p.feedback && !open) renderFeedback(p.feedback, p, $("pr-past-fb"), false);
    else if (p.interim) {
      $("pr-past-fb").innerHTML = interimNote(p.interim) + `<div id="pr-past-fb-body"></div>`;
      renderFeedback(p.interim, p, $("pr-past-fb-body"), false);
    } else $("pr-past-fb").innerHTML = `<p class="cap">這場還沒結束：已回答 ${answeredN} 題。可以按「先分析目前的回答」看初步回饋，或按「接著練」從中斷的地方繼續，面試官會記得前面聊過的內容。</p>`;
    $("pr-past-chat").innerHTML = "";
    $("pr-past-chat").closest("details").open = open;
    for (const t of (p.turns || []).filter((t) => t.role !== "note")) {
      const b = document.createElement("div");
      b.className = `bubble ${t.role === "interviewer" ? "interviewer" : "candidate"}`;
      b.textContent = t.text;
      $("pr-past-chat").append(b);
    }
    $("pr-past").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // 面試官角色與嚴苛程度
  // 標籤給畫面用；角色和嚴苛程度的說明在 skills/mock-interviewer/SKILL.md，使用者可以改
  const PERSONA = { auto: ["面試官"], hr: ["招募人員"], hm: ["用人主管"], eng: ["資深工程師"], xfn: ["跨部門夥伴"], exec: ["高階主管"], bar: ["Bar raiser"] };
  const STRICT = { friendly: ["友善"], normal: ["一般"], strict: ["嚴格"], stress: ["壓力面試"] };
  const personaLabel = (s) => [s.persona && s.persona !== "auto" ? PERSONA[s.persona]?.[0] : "", STRICT[s.strict]?.[0] && s.strict !== "normal" ? STRICT[s.strict][0] : ""].filter(Boolean).join("・");

  function interviewerRules(s) {
    const { prep, brief, retros, past, fit } = companyContext(s.company, s.role);
    const lang = s.language === "en" ? "English" : "繁體中文（台灣口語）";
    const realQs = retros.flatMap((r) => (r.questions || []).filter((q) => q.q).map((q) => `- [${r.round || "面試"} ${r.date || ""}] ${q.q}${q.rating && q.rating <= 2 ? "（當時答得不好）" : ""}`));
    const likely = retros.flatMap((r) => r.review?.likely || []);
    const weak = JH.retroStats(S.retros).cats.filter((c) => c.avg != null && c.avg < 3).map((c) => c.category);
    const fixes = past.slice(0, 3).flatMap((p) => p.feedback?.improvements?.slice(0, 2) || []);
    const bankQs = (prep?.questions || []).slice(0, 40).map((q) => `- [${q.category}] ${q.question}`);
    const items = JH.skillItems(skill("mock-interviewer"));
    const who = s.persona && s.persona !== "auto" ? `${items[s.persona]?.label || PERSONA[s.persona]?.[0]}（${s.persona}）` : "依職缺和面試關卡決定（auto）";
    return [
      skill("mock-interviewer"),
      "",
      "<這場的設定>",
      `公司：${s.company || "一家科技公司"}｜職缺：${s.role || "工程師"}｜全程使用 ${lang}`,
      `面試官角色：${who}`,
      `嚴苛程度：${items[s.strict]?.label || STRICT[s.strict]?.[0] || "一般"}（${s.strict || "normal"}）`,
      `這場的重點：${s.focus}`,
      s.focus === "弱項加強" ? `候選人的弱項題型：${weak.join("、") || "行為題"}` : "",
      fixes.length ? `候選人上次練這個職缺時的待改進處：${fixes.join("；")}` : "",
      "</這場的設定>",
      "",
      "<候選人檔案>", profile().slice(0, 12000), "</候選人檔案>",
      s.questions.length ? `\n<指定要問的題目>\n${s.questions.join("\n")}\n</指定要問的題目>` : "",
      realQs.length ? `\n<候選人在這家公司真的被問過的題目>\n${realQs.slice(0, 30).join("\n")}\n</候選人在這家公司真的被問過的題目>` : "",
      likely.length ? `\n<上次復盤推測下一關可能會問>\n${likely.slice(0, 10).join("\n")}\n</上次復盤推測下一關可能會問>` : "",
      prep?.md ? `\n<題庫與面試方向>\n${prep.md.slice(0, 12000)}\n</題庫與面試方向>` : bankQs.length ? `\n<題庫>\n${bankQs.join("\n")}\n</題庫>` : "",
      brief ? `\n<公司簡報>\n${brief.md.slice(0, 8000)}\n</公司簡報>` : "",
      fit ? `\n${fitBlock(fit)}` : "",
      "",
      "（候選人已就座，請開始面試。）",
    ].filter((x) => x !== "").join("\n");
  }

  function bubble(role, text, extra = "") {
    const b = document.createElement("div");
    b.className = `bubble ${role} ${extra}`;
    b.textContent = text;
    $("pr-chat").append(b);
    b.scrollIntoView({ block: "nearest" });
    return b;
  }
  function renderChat() {
    $("pr-chat").innerHTML = "";
    P.turns.filter((t) => t.role !== "note").forEach((t) => bubble(t.role, t.text));
  }
  function refreshControls() {
    const live = P.phase === "live";
    const answered = P.turns.filter((t) => t.role === "candidate").length;
    $("pr-controls").classList.toggle("hidden", !live);
    $("pr-finish").classList.toggle("hidden", !live);
    $("pr-pause").classList.toggle("hidden", !live);
    $("pr-interim").classList.toggle("hidden", !live);
    $("pr-interim").disabled = !answered || P.listening || P.analyzing;
    $("pr-pause").disabled = P.listening;
    $("pr-clock").classList.toggle("hidden", !live);
    $("pr-again").classList.toggle("hidden", P.phase !== "feedback");
    $("pr-finish").disabled = !answered || P.thinking || P.listening;
    const mic = $("pr-mic");
    mic.classList.toggle("hidden", !S.dict);
    mic.disabled = P.thinking || !P.turns.length;
    mic.classList.toggle("on", P.listening);
    mic.textContent = P.listening ? "送出" : "回答";
    mic.setAttribute("aria-label", P.listening ? "結束回答並送出" : "開始用語音回答");
    $("pr-typed").disabled = P.thinking || P.listening || !P.turns.length;
    $("pr-skip").classList.toggle("hidden", !P.speaking);
    $("pr-hint").textContent = P.listening ? "聆聽中…說完再按一次送出" : P.speaking ? "面試官說話中，按「回答」可以直接打斷" : P.thinking ? "面試官思考中…" : S.dict ? "按「回答」開始說" : "";
  }
  setInterval(() => {
    if (P.phase !== "live") return;
    const s = Math.floor((Date.now() - P.startedAt) / 1000);
    $("pr-clock").textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}｜已回答 ${P.turns.filter((t) => t.role === "candidate").length} 題`;
  }, 1000);

  // 句尾：中文全形標點，或英文句點後面接空白（避免把 2.5 切開）
  const SENTENCE = /^[\s\S]*?(?:[。！？!?]|\.(?=\s))/;
  function say(text) {
    if (!S.tts || !$("pr-voice").checked || !text.trim()) return;
    const lang = setupVals().language === "en" ? "en" : "zh-TW";
    P.speaking = true;
    refreshControls();
    S.tts.add([{ text: text.trim(), language: lang }]).catch(() => {});
  }
  {
    // tts 狀態在拿到 namespace 之後才綁
    const bindTts = setInterval(() => {
      if (!S.tts) return;
      clearInterval(bindTts);
      S.tts.onState(({ state }) => { P.speaking = state === "speaking"; refreshControls(); });
    }, 500);
    setTimeout(() => clearInterval(bindTts), 120000);
  }

  async function interviewerTurn() {
    const s = setupVals();
    P.thinking = true;
    $("pr-err").textContent = "";
    refreshControls();
    const live = bubble("interviewer", "面試官思考中…", "interim");
    const input = [{ role: "user", content: interviewerRules(s) }];
    // 相鄰同角色的訊息合併（暫停後回來的提示會接在候選人或面試官後面）
    for (const t of P.turns) {
      const role = t.role === "interviewer" ? "assistant" : "user";
      const last = input.at(-1);
      if (last.role === role) last.content += "\n\n" + t.text;
      else input.push({ role, content: t.text });
    }
    let spoken = 0;
    P.ctl = new AbortController();
    try {
      const { text } = await S.sample(input, {
        cache: false, effort: "low", signal: P.ctl.signal,
        onText: ({ text }) => {
          live.textContent = text;
          live.className = "bubble interviewer";
          for (let m; (m = SENTENCE.exec(text.slice(spoken))); ) { say(m[0]); spoken += m[0].length; }
        },
      });
      say(text.slice(spoken));
      P.turns.push({ role: "interviewer", text: text.trim() });
      savePractice().catch(() => {});
    } catch (e) {
      if (e?.code !== "cancelled") $("pr-err").textContent = `面試官沒有回應：${sampleErr(e)}`;
    } finally {
      P.thinking = false;
      renderChat();
      refreshControls();
    }
  }

  function submitAnswer(text) {
    P.turns.push({ role: "candidate", text });
    savePractice().catch(() => {});
    renderChat();
    interviewerTurn();
  }

  let interimBubble = null;
  // 語音輸入只有一支麥克風：模擬面試、復盤、戰績共用，事件轉給目前在收音的地方
  const DICT = { target: null, bound: false, active: null };
  function bindDict() {
    if (DICT.bound || !S.dict) return;
    DICT.bound = true;
    S.dict.onPartial(({ text }) => DICT.target?.partial?.(text));
    S.dict.onFinal(({ text }) => DICT.target?.final?.(text));
    S.dict.onState(({ state }) => DICT.target?.state?.(state));
  }
  const PR_DICT = {
    partial(text) {
      P.partial = text;
      if (!interimBubble) interimBubble = bubble("candidate", "", "interim");
      interimBubble.textContent = (P.finalText + " " + text).trim();
    },
    final(text) {
      P.finalText = (P.finalText + " " + text).trim();
      P.partial = "";
      if (!interimBubble) interimBubble = bubble("candidate", "", "interim");
      interimBubble.textContent = P.finalText;
    },
    state(state) {
      P.listening = state === "listening";
      if (!P.listening && DICT.active === $("pr-mic")) DICT.active = null;
      refreshControls();
    },
  };
  // 一般文字框的語音輸入：講的內容接在原本文字後面
  function micFor(btn, ta, statusEl) {
    const label = btn.textContent;
    const setOn = (on) => { btn.classList.toggle("on", on); btn.textContent = on ? "■ 停止" : label; };
    btn.addEventListener("click", () => {
      if (!S.dict) return (statusEl.textContent = "這裡不能語音輸入（請用 Chrome 或新版 Claude 桌面版），可以直接打字。");
      bindDict();
      if (DICT.active === btn) { S.dict.stop().catch(() => {}); return; }
      if (DICT.active) return (statusEl.textContent = "另一個地方正在收音，先按那邊的停止。");
      S.tts?.stop?.();
      const base = ta.value.trim() ? ta.value.replace(/\s*$/, "") + "\n" : "";
      let acc = "";
      DICT.active = btn;
      DICT.target = {
        partial: (t) => { ta.value = base + (acc + " " + t).trim(); },
        final: (t) => { acc = (acc + " " + t).trim(); ta.value = base + acc; ta.dispatchEvent(new Event("input", { bubbles: true })); },
        state: (st) => {
          const on = st === "listening";
          setOn(on);
          statusEl.textContent = on ? "聆聽中…說完按「停止」" : "";
          if (!on && DICT.active === btn) DICT.active = null;
        },
      };
      // 必須在點擊當下直接呼叫 start
      S.dict.start().catch((e) => {
        DICT.active = null;
        setOn(false);
        statusEl.textContent = e?.code === "not_granted" ? "沒有取得語音輸入的許可，可以直接打字。" : e?.code === "busy" ? "語音正在使用中，請稍後再試。" : "語音輸入沒有啟動，請再按一次。";
      });
      setOn(true);
      statusEl.textContent = "聆聽中…";
    });
  }
  function micClick() {
    if (!S.dict) return;
    bindDict();
    if (!P.listening) {
      if (DICT.active && DICT.active !== $("pr-mic")) return ($("pr-err").textContent = "另一個地方正在收音，先按那邊的停止。");
      DICT.target = PR_DICT;
      DICT.active = $("pr-mic");
      S.tts?.stop?.();
      P.finalText = "";
      P.partial = "";
      // 必須在點擊當下直接呼叫 start，前面不能 await
      S.dict.start().catch((e) => {
        $("pr-err").textContent = e?.code === "not_granted" ? "沒有取得語音輸入的許可，請改用打字作答。" : "語音輸入沒有啟動，請再按一次或改用打字。";
        P.listening = false;
        refreshControls();
      });
      P.listening = true;
      refreshControls();
    } else {
      S.dict.stop().catch(() => {}).finally(() => {
        P.listening = false;
        const text = (P.finalText + " " + P.partial).trim();
        interimBubble?.remove();
        interimBubble = null;
        refreshControls();
        if (text) submitAnswer(text);
      });
    }
  }

  function startInterview() {
    if (!S.sample) return ($("pr-caps").textContent = "這個畫面不能使用 Claude，沒辦法開始。");
    const s = formVals();
    P.setup = s;
    P.id = `p${Date.now().toString(36)}`;
    P.createdAt = new Date().toISOString();
    P.feedback = null;
    P.interim = null;
    P.phase = "live";
    P.turns = [];
    P.startedAt = Date.now();
    openSession(s);
    interviewerTurn();
  }

  function openSession(s) {
    $("pr-saved").textContent = "";
    $("pr-past").classList.add("hidden");
    $("pr-setup").classList.add("hidden");
    $("pr-session").classList.remove("hidden");
    $("pr-fb").innerHTML = "";
    $("pr-who").textContent = s.company || "通用練習";
    $("pr-meta").textContent = [s.role, s.focus, personaLabel(s), s.language === "en" ? "英文" : "中文"].filter(Boolean).join("｜");
    renderChat();
    refreshControls();
    $("pr-session").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // 接著練：從紀錄還原設定和逐字稿，面試官會讀到前面的對話
  function resumePractice(id) {
    const p = S.practice.find((x) => x.id === id);
    if (!p || !(p.turns || []).length) return;
    if (!S.sample) return ($("pr-caps").textContent = "這個畫面不能使用 Claude，沒辦法繼續。");
    if (P.phase === "live") return ($("pr-err").textContent = "目前有一場面試在進行，先暫停或結束。");
    const finished = !isOpen(p);
    P.setup = { company: p.company || "", role: p.role || "", language: p.language || "zh", focus: p.focus || "混合", persona: p.persona || "auto", strict: p.strict || "normal", questions: p.questions || [] };
    P.id = p.id;
    P.createdAt = p.createdAt || new Date().toISOString();
    P.feedback = null; // 接著練之後要重新看回饋
    P.interim = p.interim || null;
    P.turns = (p.turns || []).map((t) => ({ role: t.role, text: t.text }));
    P.startedAt = Date.now() - (Number(p.elapsedSec) || 0) * 1000;
    P.phase = "live";
    P.notice = "";
    openSession(P.setup);
    const answered = P.turns.filter((t) => t.role === "candidate").length;
    P.turns.push({
      role: "note",
      text: finished
        ? `（上次這場已經結束，候選人隔了一段時間回來接著練。先用一句話說我們接著上次的面試，然後問新的題目，不要重複上面已經問過的題目；這次再問 4 到 5 題主題後收尾。）`
        : `（候選人暫停後回來繼續，前面已回答 ${answered} 題。先用一句話說歡迎回來；${P.turns.at(-1)?.role === "candidate" ? "接著回應他最後的回答並繼續面試" : "再把剛剛還沒回答的問題簡短重問一次"}，然後照原本的節奏繼續。）`,
    });
    savePractice({ status: "open" }).catch(() => {});
    interviewerTurn();
  }

  async function pauseInterview() {
    S.tts?.stop?.();
    P.ctl?.abort?.();
    if (P.listening) await S.dict.stop().catch(() => {});
    P.listening = false;
    try {
      await savePractice({ status: "paused" });
    } catch {
      return ($("pr-err").textContent = "暫停時存檔失敗，請再按一次「暫停」，或先別關掉這頁。");
    }
    P.phase = "setup";
    P.id = "";
    $("pr-session").classList.add("hidden");
    $("pr-setup").classList.remove("hidden");
    renderPracticeSetup();
    P.notice = "已暫停並存檔，之後在下方「練習紀錄」點這場就能接著練";
    renderPracticeSetup();
  }

  // 教練回饋：練完時寫完整回饋；還沒練完時可以先看到目前為止的初步回饋（partial）
  async function buildFeedback(s, turns, partial = false) {
    const lines = turns.filter((t) => t.role !== "note").map((t) => `${t.role === "interviewer" ? "面試官" : "候選人"}：${t.text}`).join("\n");
    const r = await S.sample.json(
      `${skill("interview-coach")}
${partial ? "\n這是中途回饋：面試還沒結束。\n" : ""}
<候選人檔案>
${profile().slice(0, 12000)}
</候選人檔案>

公司：${s.company || "未指定"}｜職缺：${s.role || "未指定"}｜重點：${s.focus}｜語言：${s.language}｜面試官角色：${PERSONA[s.persona]?.[0] || "面試官"}｜嚴苛程度：${STRICT[s.strict]?.[0] || "一般"}
${(() => { const f = companyContext(s.company, s.role).fit; return f ? `\n${fitBlock(f, true)}\n` : ""; })()}
${(() => { const b = companyContext(s.company, s.role).brief; return b ? `
<公司簡報（用來判斷候選人對公司的理解、答案有沒有連到這家公司）>
${b.md.slice(0, 6000)}
</公司簡報>
` : ""; })()}
逐字稿：
${lines}

只回 JSON：{"overall":1到10的整數,"summary":"兩三句總評","strengths":["…"],"improvements":["依重要性排序"],"delivery":"贅字、長度、結構、自信","companyFit":"有沒有展現對這家公司和職缺的理解、答案有沒有回應職缺要求、有沒有用到建議講的戰績、被問到要補強的地方時怎麼處理（沒有公司資料也沒有職缺分析就寫空字串）",
"answers":[{"question":"","score":1到10,"star":{"situation":true,"task":true,"action":true,"result":false},"comment":"","better":"更好的回答示範，口語、約 150 字，用候選人自己的經歷"}]}`,
      { effort: partial ? "medium" : "high" },
    );
    return {
      overall: JH.clamp(r?.overall, 1, 10), summary: String(r?.summary || ""),
      strengths: (r?.strengths || []).map(String), improvements: (r?.improvements || []).map(String), delivery: String(r?.delivery || ""), companyFit: String(r?.companyFit || ""),
      answers: (r?.answers || []).map((a) => ({ question: String(a?.question || ""), score: JH.clamp(a?.score, 1, 10), star: { situation: !!a?.star?.situation, task: !!a?.star?.task, action: !!a?.star?.action, result: !!a?.star?.result }, comment: String(a?.comment || ""), better: String(a?.better || "") })),
      ...(partial ? { partial: true, answered: turns.filter((t) => t.role === "candidate").length, at: new Date().toISOString() } : {}),
    };
  }
  const interimNote = (f) => `<p class="cap" style="margin:0 0 10px">這是還沒練完時的初步回饋（回答 ${f.answered ?? "?"} 題時，${esc(new Date(f.at || Date.now()).toLocaleString(I18N.locale()))}）。不會算進分數統計，練完按「結束並看回饋」會再寫一份完整的。</p>`;

  async function finishInterview() {
    S.tts?.stop?.();
    if (P.listening) await S.dict.stop().catch(() => {});
    P.phase = "feedback";
    refreshControls();
    const s = setupVals();
    const fb = $("pr-fb");
    fb.innerHTML = `<p class="cap">教練正在看逐字稿寫回饋…</p>`;
    savePractice({ status: "paused" }).catch(() => {}); // 先把逐字稿存起來，回饋失敗也不會不見
    try {
      const feedback = await buildFeedback(s, P.turns);
      P.feedback = feedback;
      renderFeedback(feedback, s);
      await savePractice({ status: "done", interim: null, finishedAt: new Date().toISOString() }).catch((e) => {
        fb.insertAdjacentHTML("beforeend", `<p class="err">回饋沒有存進練習紀錄：${esc(e?.message || String(e))}</p><button class="btn" data-act="retry-save">再存一次</button>`);
      });
    } catch (e) {
      fb.innerHTML = `<p class="err">${esc(sampleErr(e))}</p><button class="btn" data-act="retry-fb">再試一次</button>`;
    }
  }

  // 面試中先看初步回饋：不結束這場，看完可以繼續回答
  async function analyzeSoFar() {
    if (P.phase !== "live" || !P.turns.some((t) => t.role === "candidate")) return;
    const fb = $("pr-fb");
    const id = P.id;
    P.analyzing = true;
    refreshControls();
    fb.innerHTML = `<p class="cap">教練正在看目前的逐字稿…你可以繼續回答，不會打斷面試。</p>`;
    try {
      const f = await buildFeedback(P.setup, P.turns.slice(), true);
      if (P.id !== id) return void S.db.doc(`practice/${id}`).update({ interim: f }).catch(() => {}); // 分析途中暫停了
      P.interim = f;
      fb.innerHTML = `<h2 style="margin:0 0 6px">到目前為止的回饋</h2>${interimNote(f)}<div id="pr-fb-body"></div>`;
      renderFeedback(f, P.setup, $("pr-fb-body"), false);
      savePractice().catch(() => {});
    } catch (e) {
      fb.innerHTML = `<p class="err">${esc(sampleErr(e))}</p>`;
    } finally {
      P.analyzing = false;
      refreshControls();
    }
  }

  // 練習紀錄裡沒練完的場次：不用接著練，也能先分析目前的回答
  async function analyzePast(id) {
    const p = S.practice.find((x) => x.id === id);
    if (!p || !S.sample) return;
    const btn = $("pr-past-analyze");
    btn.disabled = true;
    $("pr-past-fb").innerHTML = `<p class="cap">教練正在看目前的逐字稿…</p>`;
    try {
      const s = { company: p.company || "", role: p.role || "", language: p.language || "zh", focus: p.focus || "混合", persona: p.persona || "auto", strict: p.strict || "normal" };
      const f = await buildFeedback(s, p.turns || [], true);
      await S.db.doc(`practice/${id}`).update({ interim: f });
      showPast(id, f);
    } catch (e) {
      $("pr-past-fb").innerHTML = `<p class="err">${esc(sampleErr(e))}</p>`;
    } finally {
      btn.disabled = false;
    }
  }

  function renderFeedback(f, s, target = $("pr-fb"), live = true) {
    const star = (ok, l) => `<span class="pill ${ok ? "ok" : "bad"} star">${l}</span>`;
    const task = s.language === "en" ? "英文模擬面試" : "中文模擬面試";
    target.innerHTML = `
      <div class="kpis" style="grid-template-columns:minmax(150px,1fr) 3fr"><div class="kpi orange"><span class="l">整體</span><span class="n">${f.overall} / 10</span></div><div class="kpi"><span class="l">總評</span><p style="margin:4px 0">${esc(f.summary)}</p></div></div>
      <div class="grid sec"><div class="card"><h2>做得好的</h2><ul>${f.strengths.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div><div class="card"><h2>最該改的</h2><ol>${f.improvements.map((x) => `<li>${esc(x)}</li>`).join("")}</ol></div></div>
      <div class="grid sec"><div class="card"><h2>表達</h2><p>${esc(f.delivery)}</p></div>${f.companyFit ? `<div class="card"><h2>對公司與職缺的理解</h2><p>${esc(f.companyFit)}</p>${s.company ? `<a class="btn sm" href="#company" data-open-company="${esc(s.company)}" data-role="${esc(s.role || "")}">複習公司研究</a>` : ""}</div>` : ""}</div>
      <div class="sec"><h2>逐題回饋</h2>${f.answers.map((a) => `<div class="card" style="margin-top:12px"><div class="row"><b class="grow">${esc(a.question)}</b><span class="score mid">${a.score}</span></div>
        <div style="margin:8px 0">${star(a.star.situation, "情境 S")}${star(a.star.task, "任務 T")}${star(a.star.action, "行動 A")}${star(a.star.result, "結果 R")}</div>
        <p>${esc(a.comment)}</p><details><summary>更好的回答示範</summary><p style="white-space:pre-wrap">${esc(a.better)}</p></details></div>`).join("")}</div>
      ${live ? `<div class="row sec"><button class="btn" data-act="log-practice" data-task="${esc(task)}">記到本週追蹤（${task} +1）</button><span class="cap" id="pr-logged" style="margin:0"></span></div>` : ""}`;
  }

  // ───────── 設定 ─────────
  function fillSettingsForm() {
    if (document.activeElement?.closest?.("#st-form")) return; // 正在編輯就不要蓋掉
    $("st-sheet").value = S.settings.sheetId ? `https://docs.google.com/spreadsheets/d/${S.settings.sheetId}/edit` : "";
    $("st-tab").value = S.settings.trackerTab || "";
    $("st-kw").value = S.settings.keywords || "";

    if (document.activeElement?.id !== "lc-user") $("lc-user").value = S.settings.lcUser || "";
    if (document.activeElement?.id !== "st-profile") $("st-profile").value = S.settings.profile || "";
    if (!document.activeElement?.closest?.("#tg-form")) {
      const t = S.settings.target || {};
      for (const [k] of TARGET_FIELDS) $("tg-" + k).value = t[k] || "";
    }
    fillPii();
  }
  // ───────── 個資保護設定 ─────────
  const piiLines = (id) => $(id).value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  function fillPii() {
    if (document.activeElement?.closest?.("#pii-card")) return;
    const c = piiCfg();
    $("pii-on").checked = c.on;
    $("pii-preview").checked = c.preview;
    $("pii-imgok").checked = c.imgOk;
    $("pii-names").value = c.names.join("\n");
    $("pii-terms").value = c.terms.join("\n");
    piiTry();
  }
  async function savePii() {
    const st = $("pii-status");
    if (!S.db) return (st.textContent = "這個畫面讀不到資料庫。");
    if (!S.settingsLoaded) return (st.textContent = "設定還在載入，請稍等再按一次。");
    const pii = { on: $("pii-on").checked, preview: $("pii-preview").checked, imgOk: $("pii-imgok").checked, names: [...new Set(piiLines("pii-names"))].slice(0, 50), terms: [...new Set(piiLines("pii-terms"))].slice(0, 200) };
    await S.db.doc("config/settings").set({ ...S.settings, pii, updatedAt: new Date().toISOString() });
    st.textContent = pii.on ? "已儲存" : "已儲存：個資保護目前關閉，資料會原封不動送給 AI。";
  }
  function suggestPii() {
    const st = $("pii-suggest-status");
    if (!S.resume?.text) return (st.textContent = "請先上傳履歷。");
    const have = new Set(piiLines("pii-names").map((x) => x.toLowerCase()));
    const add = PII.suggestNames(S.resume.text).filter((x) => !have.has(x.toLowerCase()));
    if (!add.length) return (st.textContent = "沒有找到新的名字，可以自己加。");
    $("pii-names").value = [...piiLines("pii-names"), ...add].join("\n");
    st.textContent = tr("加了 {0} 個，請檢查一下再按儲存：{1}", [add.length, add.join("、")]);
    piiTry();
  }
  function piiTry() {
    const t = $("pii-try").value;
    if (!t.trim() || !PII) return ($("pii-try-out").textContent = "");
    $("pii-try-out").textContent = PII.createMasker({ names: piiLines("pii-names"), terms: piiLines("pii-terms") }).mask(PII.yearsOnly(t));
  }
  async function saveSettings(e) {
    e.preventDefault();
    const st = $("st-status");
    if (!S.db) return (st.textContent = "這個畫面讀不到資料庫。");
    if (!S.settingsLoaded) return (st.textContent = "設定還在載入，請稍等再按一次。");
    const raw = $("st-sheet").value.trim();
    const sheetId = JH.sheetIdFrom(raw);
    if (raw && !sheetId) return (st.textContent = "看不懂這個試算表連結，請貼上網址列裡 /spreadsheets/d/… 的完整連結。");
    const next = { ...S.settings, sheetId, trackerTab: $("st-tab").value.trim() || "5週追蹤", keywords: $("st-kw").value.trim(), modelTier: $("st-tier").value, model: /^[a-z0-9.-]{3,60}$/i.test($("st-model").value.trim()) ? $("st-model").value.trim() : "", updatedAt: new Date().toISOString() };
    const sheetChanged = next.sheetId !== S.settings.sheetId || next.trackerTab !== S.settings.trackerTab;
    await S.db.doc("config/settings").set(next);
    st.textContent = "已儲存";
    if (sheetChanged) { S.settings = next; loadTracker(); }
  }


  // ───────── 我的求職檔案：履歷、想找的工作、摘要 ─────────
  function fillResume() {
    const r = S.resume;
    $("rs-drop").classList.toggle("done", !!r?.text);
    $("rs-drop-title").textContent = r?.text ? `已上傳：${r.fileName || "履歷"}` : "點這裡選擇履歷檔，或拖曳進來";
    $("rs-drop-sub").textContent = r?.text ? `${new Date(r.uploadedAt).toLocaleDateString(I18N.locale())} 更新・約 ${r.text.length} 字・點這裡換一份` : "支援 .pdf、.docx、.txt、.md";
    if (document.activeElement?.id !== "rs-text") $("rs-text").value = r?.text || "";
  }
  const loadScript = (src) => new Promise((ok, bad) => {
    if ([...document.scripts].some((x) => x.src === src)) return ok();
    const el = document.createElement("script");
    el.src = src; el.onload = ok; el.onerror = () => bad(new Error("load"));
    document.head.append(el);
  });
  async function fileToText(file) {
    const name = file.name.toLowerCase();
    if (name.endsWith(".pdf") || file.type === "application/pdf") {
      await loadScript("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js");
      pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
      const pages = [];
      for (let i = 1; i <= Math.min(pdf.numPages, 15); i++) {
        const c = await (await pdf.getPage(i)).getTextContent();
        let line = "", out = [];
        for (const it of c.items) { line += it.str; if (it.hasEOL) { out.push(line); line = ""; } }
        if (line) out.push(line);
        pages.push(out.join("\n"));
      }
      return pages.join("\n\n");
    }
    if (name.endsWith(".docx")) {
      await loadScript("https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js");
      return (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
    }
    if (/\.(xlsx|xlsm|xls|ods)$/.test(name)) {
      await loadScript("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js");
      const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: "array", cellDates: true });
      return wb.SheetNames.slice(0, 12).map((n) => {
        const ws = wb.Sheets[n];
        for (const k in ws) { const c = ws[k]; if (c && c.t === "d" && c.v instanceof Date && !isNaN(c.v)) { c.v = JH.ymd(c.v); c.t = "s"; delete c.w; } } // 日期統一成 YYYY-MM-DD
        const csv = XLSX.utils.sheet_to_csv(ws, { blankrows: false }).split("\n").filter((l) => l.replace(/,/g, "").trim()).slice(0, 800).join("\n");
        return `## 工作表：${n}\n${csv}`;
      }).join("\n\n");
    }
    if (name.endsWith(".pptx")) {
      await loadScript("https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js");
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).sort((a, b) => +a.match(/\d+/)[0] - +b.match(/\d+/)[0]);
      const out = [];
      for (const [i, f] of slides.slice(0, 80).entries()) {
        const xml = await zip.file(f).async("string");
        const t = [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join(" ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
        if (t.trim()) out.push(`## 第 ${i + 1} 頁\n${t}`);
      }
      return out.join("\n\n");
    }
    if (name.endsWith(".doc") || name.endsWith(".ppt")) throw new Error("舊版 Office 檔讀不了，請另存成新版格式（.docx／.pptx）或 PDF。");
    return await file.text();
  }
  async function saveResume(text, fileName) {
    const clean = String(text || "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 60000);
    await S.db.doc("config/resume").set({ text: clean, fileName: fileName || S.resume?.fileName || "貼上的履歷", uploadedAt: new Date().toISOString() });
    return clean;
  }
  async function handleResumeFile(file) {
    const st = $("rs-status");
    if (!file) return;
    if (!S.db) return (st.textContent = "這個畫面讀不到資料庫。");
    if (file.size > 15 * 1024 * 1024) return (st.textContent = "檔案太大了（上限 15 MB）。");
    st.textContent = "讀取履歷中…";
    try {
      const text = await fileToText(file);
      if (text.replace(/\s/g, "").length < 80) {
        st.textContent = "這份檔案讀不到文字（可能是掃描圖檔）。請打開下面的文字框，直接貼上履歷內容。";
        $("rs-details").open = true;
        return;
      }
      const clean = await saveResume(text, file.name);
      st.textContent = `已讀取並儲存（約 ${clean.length} 字）。接著填「想找的工作」，再按「請 Claude 整理」。`;
    } catch (e) {
      st.textContent = e?.message && !/^load$/.test(e.message) ? e.message : "讀不了這個檔案，請換成 PDF、.docx 或直接貼上文字。";
    } finally {
      $("rs-file").value = "";
    }
  }
  async function saveTarget(e) {
    e.preventDefault();
    if (!S.settingsLoaded) return ($("tg-status").textContent = "還在載入，請稍等再按一次。");
    const target = Object.fromEntries(TARGET_FIELDS.map(([k]) => [k, $("tg-" + k).value.trim()]));
    try {
      await S.db.doc("config/settings").set({ ...S.settings, target, updatedAt: new Date().toISOString() });
      $("tg-status").textContent = "已儲存";
    } catch { $("tg-status").textContent = "儲存失敗，請再試一次。"; }
  }
  async function saveProfileText() {
    if (!S.settingsLoaded) return;
    await S.db.doc("config/settings").set({ ...S.settings, profile: $("st-profile").value, updatedAt: new Date().toISOString() });
    $("pf-save-status").textContent = "已儲存";
  }
  async function generateProfile() {
    const st = $("pf-gen-status");
    if (!S.sample) return (st.textContent = "這個畫面不能使用 Claude。");
    if (!S.resume?.text && !targetText()) return (st.textContent = "請先上傳履歷或填寫想找的工作。");
    const btn = $("pf-gen");
    btn.disabled = true;
    st.textContent = "Claude 正在讀你的履歷…";
    try {
      const { text } = await S.sample(`${skill("profile-summary")}

<求職目標>
${targetText() || "（沒填）"}
</求職目標>

<履歷>
${S.resume?.text ? resumeForAi(20000) : "（沒有上傳履歷）"}
</履歷>`, { cache: false, ...($("pf-tier").value ? { modelTier: $("pf-tier").value } : {}), onText: ({ text }) => { st.textContent = "整理中…"; $("st-profile").value = text; } });
      if (S.modelApplied) st.textContent = `用 ${S.modelApplied} 整理。`;
      $("st-profile").value = text;
      await saveProfileText();
      st.textContent = "整理好並儲存了，可以再自己修改。";
    } catch (e) {
      st.textContent = sampleErr(e);
    } finally {
      btn.disabled = false;
    }
  }
  // 總覽上的新手步驟：還沒完成才顯示
  function renderOnboard() {
    const el = $("ov-onboard");
    if (!S.settingsLoaded || !S.resumeLoaded) return (el.innerHTML = "");
    const steps = [
      [!!S.resume?.text, "上傳履歷", "PDF 或 Word 都可以", "#setup"],
      [!!targetText(), "寫下想找的工作", "職稱、地點、產業、薪資", "#setup"],
      [!!(S.settings.profile || "").trim(), "讓 Claude 整理求職檔案", "推薦職缺與模擬面試的依據", "#setup"],
      [!!S.plan?.slots?.length, "設計每週目標", "依你的目標排出每週功課", "#plan"],
    ];
    if (steps.every((x) => x[0])) return (el.innerHTML = "");
    el.innerHTML = `<div class="onboard">${steps.map(([ok, t, sub, href], i) => `<a class="step ${ok ? "done" : ""}" href="${href}"><span class="tile ${ok ? "" : i === steps.findIndex((x) => !x[0]) ? "t4" : "soft"}">${ok ? "✓" : i + 1}</span><span><b>${t}</b><small>${ok ? "已完成" : sub}</small></span></a>`).join("")}</div>`;
  }

  // ───────── 面試進度：從 Gmail 讀進度 ─────────
  const GM = { items: [] };
  const gmDate = (d) => d.replaceAll("-", "/");
  function setGmRange(days) {
    $("gm-to").value = JH.today();
    $("gm-from").value = JH.addDays(JH.today(), -(days - 1));
  }
  async function gmailSync() {
    const st = $("gm-status");
    if (!S.mcp) return (st.textContent = "這個畫面不能使用連接器。");
    if (!S.sample) return (st.textContent = "這個畫面不能使用 Claude。");
    const from = $("gm-from").value, to = $("gm-to").value;
    if (!from || !to || from > to) return (st.textContent = "請選好起訖日期。");
    const btn = $("gm-run");
    btn.disabled = true;
    $("gm-results").classList.add("hidden");
    try {
      // 1. 這段期間所有信的主旨與摘要（不用關鍵字，避免漏掉「Introductory Call」這類信）
      const range = `after:${gmDate(from)} before:${gmDate(JH.addDays(to, 1))}`;
      // 第一輪專找投遞、招募系統的信（範圍長也找得完）；第二輪掃一般信件，補招募人員直接寄的信
      const passes = [
        [`${range} (subject:(應徵 OR 履歷 OR 面試 OR 面談 OR 錄取 OR application OR applying OR applied OR interview OR candidacy OR offer OR assessment) OR from:(myworkday.com OR lever.co OR greenhouse.io OR greenhouse-mail.io OR smartrecruiters.com OR icims.com OR ashbyhq.com OR successfactors.com OR taleo.net OR jobvite.com OR workable.com OR 104.com.tw OR cake.me OR yourator.co OR careers OR talent OR recruiting OR recruitment OR hiring))`, 12],
        [`${range} -category:promotions -category:social -category:forums`, 6],
      ];
      const heads = [];
      const seenT = new Set();
      // 信件標頭裡的人名（招募人員等第三方），送給 AI 前一併遮掉
      const people = new Set();
      const addPeople = (list) => { for (const w of list || []) { const p = PII?.personFromDisplay(w?.displayName); if (p) people.add(p); } };
      for (const [q, maxPages] of passes) {
       let pageToken = "";
       for (let page = 0; page < maxPages; page++) {
        st.textContent = `掃描信件主旨… ${heads.length} 封`;
        const res = await S.mcp.callTool(GMAIL, "search_threads", { query: q, pageSize: 50, view: "THREAD_VIEW_SUMMARY", ...(pageToken ? { pageToken } : {}) }, { cache: false });
        for (const t of res.payload?.threads || []) {
          if (seenT.has(t.id)) continue;
          seenT.add(t.id);
          const m = t.messages?.[0] || {};
          const who = m.addressDisplayNames?.[0];
          addPeople(m.addressDisplayNames);
          const sender = m.sender || who?.emailAddress || "";
          if (isNoise(sender, m.labelIds, m.subject)) continue;
          heads.push({ id: t.id, date: String(m.date || "").slice(0, 10), from: `${who?.displayName || ""} <${sender}>`, to: (m.toRecipients || []).join(","), subject: String(m.subject || "").slice(0, 160), snippet: String(m.snippet || "").replace(/[\u034f\s]+/g, " ").slice(0, 200) });
        }
        pageToken = res.payload?.nextPageToken;
        if (!pageToken) break;
       }
      }
      if (!heads.length) { st.textContent = "這段期間沒有信件。"; return; }
      // 2. Claude 從主旨挑出求職相關的信
      st.textContent = `Claude 正在從 ${heads.length} 封信挑出求職相關的…`;
      const known = [...new Set(S.apps.map((a) => a.company))].join("、");
      const picks = new Set();
      const appliedHeads = [];
      for (let i = 0; i < heads.length; i += 120) {
        const batch = heads.slice(i, i + 120);
        st.textContent = `Claude 正在分類信件… ${Math.min(i + 120, heads.length)} / ${heads.length}`;
        const r = await S.sample.json(`以下是求職者信箱裡的信件清單（主旨、寄件者、摘要）。分成兩類：
1. applied：光看主旨和摘要就知道是「他投遞了某公司某職缺」的確認信（例：「您的應徵資料已傳送到 X」「Thank you for applying to X」「We've received your application for Y」「Your application for Y」），直接寫出公司和職稱。
2. read：需要打開來讀的求職往來：招募人員或獵頭聯絡、約時間或日曆邀請（面試、Introductory Call、Phone Screen、Zoom／Meet）、面試確認或改期、線上測驗、狀態更新、感謝信或拒絕信、錄取、他寄給招募方的回信。
都不要挑：職缺推薦信（「立即應徵…」「…正在徵才」「類似的新職缺」「您可能很適合」）、電子報、技術文章、社群通知、帳單。
他正在進行的公司：${known || "（沒有）"}（這些公司的往來一律放 read）。
${JSON.stringify(batch.map((h, k) => ({ i: i + k, d: h.date, f: h.from, s: h.subject, p: h.snippet })))}
只回 JSON：{"applied":[{"i":編號,"company":"","role":""}],"read":[編號]}`, { effort: "low", piiNames: [...people] });
        for (const n of r?.read || []) if (heads[n]) picks.add(n);
        for (const a of r?.applied || []) if (heads[a?.i] && a.company) appliedHeads.push({ ...a, h: heads[a.i] });
      }
      // 已知公司名稱出現在主旨或寄件者的，一律補進來
      const knownRe = S.apps.map((a) => a.company).filter((c) => c && c.length >= 2).map((c) => c.toLowerCase());
      heads.forEach((h, n) => { const t = `${h.from} ${h.subject}`.toLowerCase(); if (knownRe.some((c) => t.includes(c))) picks.add(n); });
      const chosen = [...picks].map((n) => heads[n]).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 80);
      const dropped = Math.max(0, picks.size - chosen.length);
      if (!chosen.length && !appliedHeads.length) { st.textContent = `看了 ${heads.length} 封信，沒有跟求職有關的。`; return; }
      // 3. 只讀挑出來的信
      const mails = [];
      for (const [i, h] of chosen.entries()) {
        st.textContent = `讀信中… ${i + 1} / ${chosen.length}`;
        const t = await S.mcp.callTool(GMAIL, "get_thread", { threadId: h.id, messageFormat: "PLAIN_TEXT" });
        for (const m of (t.payload?.messages || []).slice(-6)) {
          const who = m.addressDisplayNames?.[0];
          addPeople(m.addressDisplayNames);
          mails.push({ thread: h.id, date: String(m.date || "").slice(0, 16), from: `${who?.displayName || ""} <${m.sender || who?.emailAddress || ""}>`, subject: m.subject || h.subject, body: JH.stripQuoted(m.plaintextBody || m.snippet || "").replace(/https?:\/\/\S+/g, "[連結]").replace(/[\u034f]+/g, "").replace(/\s+/g, " ").slice(0, 2500) });
        }
      }
      mails.sort((a, b) => a.date.localeCompare(b.date));
      // 4. 分批比對，避免太長被截掉
      const apps = S.apps.map(({ id, date, company, role, stage, status, next, nextAt }) => ({ id, date, company, role, stage, status, next, nextAt }));
      const chunks = [];
      let cur = [], len = 0;
      for (const m of mails) { const l = JSON.stringify(m).length; if (cur.length && len + l > 70000) { chunks.push(cur); cur = []; len = 0; } cur.push(m); len += l; }
      if (cur.length) chunks.push(cur);
      const found = [];
      for (const [i, chunk] of chunks.entries()) {
        st.textContent = chunks.length > 1 ? `Claude 正在比對第 ${i + 1} / ${chunks.length} 批信…` : `Claude 正在比對 ${mails.length} 封信和現有紀錄…`;
        const r = await S.sample.json(`你是求職者的秘書，從他的 Email 整理應徵與面試進度。今天是 ${JH.today()}。信裡「我」或寄件者是求職者本人的，是他寄出的回信。
對照現有紀錄：同一家公司（同職缺）就更新那筆（填 id），沒有的才新增（id 用 null）。資訊跟現有紀錄一樣就不要列。
stage 只能是：${JH.STAGES.join("、")}；status 只能是：${JH.STATUSES.join("、")}。
- 招募人員主動聯絡、Introductory Call、Phone Screen：stage=人資一面，status=進行中，nextAt 填約好的時間。
- 收到面試邀約或確認：stage 設成那一關、status=進行中，nextAt 填面試時間（YYYY-MM-DD HH:mm，換算成台北時間），next 寫哪一關。
- 面試時間已經過了、還沒有下一步：status=等待回覆。
- 感謝信或拒絕：status=未錄取。只有投遞確認：stage=投遞、status=等待回覆。
- 一家公司只列一筆，用最新的狀態；note 簡短寫經過（時間順序）。

現有紀錄：
${JSON.stringify(apps)}

信件（依時間排序）：
${JSON.stringify(chunk)}

只回 JSON 陣列：[{"id":"現有紀錄 id 或 null","company":"","role":"","date":"投遞或第一次聯絡日 YYYY-MM-DD","stage":"","status":"","next":"","nextAt":"","note":"一句話說發生什麼事","evidence":"依據哪封信：日期＋主旨"}]`, { effort: "medium", piiNames: [...people] });
        for (const x of Array.isArray(r) ? r : []) if (x?.company) found.push(x);
      }
      // 投遞確認信（只看主旨）先放，讀過內容的結果再蓋上去；同公司同職缺只留一筆
      const byCo = new Map();
      const keyFor = (c, r) => { const k = JH.keyOf(c, r || ""); if (byCo.has(k) || !r) return k; const bare = JH.keyOf(c, ""); return byCo.has(bare) ? bare : k; };
      for (const a of appliedHeads.sort((x, y) => x.h.date.localeCompare(y.h.date))) {
        const cur = S.apps.find((x) => JH.keyOf(x.company) === JH.keyOf(a.company) && (!a.role || !x.role || JH.keyOf(x.role) === JH.keyOf(a.role)));
        if (cur) continue; // 已經有紀錄的不用再說「已投遞」
        byCo.set(JH.keyOf(a.company, a.role), { id: null, company: a.company, role: a.role || "", date: a.h.date, stage: "投遞", status: "等待回覆", next: "", nextAt: "", note: "收到投遞確認信", evidence: `${a.h.date} ${a.h.subject}` });
      }
      for (const x of found) {
        const bare = JH.keyOf(x.company, "");
        const sameCo = [...byCo.keys()].filter((k) => JH.keyOf(byCo.get(k).company, "") === bare);
        const k = sameCo.length === 1 && !x.role ? sameCo[0] : keyFor(x.company, x.role);
        const prev = byCo.get(k);
        byCo.set(k, prev && !x.date ? { ...x, date: prev.date } : x);
      }
      GM.items = [...byCo.values()].map((x) => ({ ...JH.cleanApp(x), id: S.apps.some((a) => a.id === x.id) ? x.id : null, evidence: String(x.evidence || "") }));
      if (!GM.items.length) { st.textContent = `看了 ${heads.length} 封信，沒有需要更新的進度（現有紀錄都已經是最新的）。`; return; }
      GM.items.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
      renderGm();
      st.textContent = `看了 ${heads.length} 封信：${appliedHeads.length} 封投遞確認、讀了 ${chosen.length} 串往來信${dropped ? `（還有 ${dropped} 串較舊的沒讀，可以縮短區間再跑一次）` : ""}，找到 ${GM.items.length} 筆可以更新的進度，確認後按「套用」。`;
    } catch (e) {
      st.textContent = e?.code && e.code in { invalid_json: 1, rate_limited: 1, not_granted: 1, refused: 1, prompt_too_large: 1 } ? sampleErr(e) : e?.code ? mcpErr(e, GMAIL) : "讀取失敗，請再試一次。";
    } finally {
      btn.disabled = false;
    }
  }
  const isNoise = (sender, labels, subject) => JH.isNoiseSender(sender, subject) || (labels || []).includes("CATEGORY_PROMOTIONS") || (labels || []).includes("SPAM");
  function renderGm() {
    $("gm-results").classList.remove("hidden");
    $("gm-list").innerHTML = GM.items.map((x, i) => {
      const cur = x.id ? S.apps.find((a) => a.id === x.id) : null;
      const change = cur ? [cur.stage !== x.stage && `${cur.stage} → ${x.stage}`, cur.status !== x.status && `${cur.status} → ${x.status}`, x.nextAt && cur.nextAt !== x.nextAt && `下次 ${x.nextAt}`].filter(Boolean).join("・") || "補充紀錄" : `新增・${x.stage}・${x.status}${x.nextAt ? "・" + x.nextAt : ""}`;
      return `<li class="gm-item"><input type="checkbox" checked data-gm="${i}" aria-label="套用 ${esc(x.company)} 的更新"><span class="tile ${cur ? "soft" : "t4"}">${esc([...x.company][0])}</span>
        <span class="li-main"><b>${esc(x.company)}${x.role ? "・" + esc(x.role) : ""}</b><small>${esc(change)}</small><small>${esc(x.note)}</small><span class="ev">依據：${esc(x.evidence)}</span></span></li>`;
    }).join("");
  }
  async function applyGm() {
    const picks = [...document.querySelectorAll("[data-gm]:checked")].map((c) => GM.items[+c.dataset.gm]);
    let n = 0;
    for (const x of picks) {
      const cur = x.id ? S.apps.find((a) => a.id === x.id) : null;
      const note = [cur?.note, `${JH.today()} Gmail：${x.note}`].filter(Boolean).join("\n");
      const merged = cur ? { ...cur, stage: JH.stageLevel(x) >= JH.stageLevel(cur) ? x.stage : cur.stage, status: x.status, next: x.next || cur.next, nextAt: x.nextAt || cur.nextAt, role: cur.role || x.role, note } : { ...x, note: `${JH.today()} Gmail：${x.note}` };
      await saveApp(merged, cur?.id);
      n++;
    }
    GM.items = [];
    $("gm-results").classList.add("hidden");
    $("gm-status").textContent = `已更新 ${n} 筆。`;
  }


  // ───────── 面試復盤：用說的，Claude 整理 ─────────
  async function organizeTalk() {
    const st = $("vt-status");
    const talk = $("vt-talk").value.trim();
    if (talk.length < 20) return (st.textContent = "先講一下或寫一下面試經過。");
    if (!S.sample) return (st.textContent = "這個畫面不能使用 Claude。");
    const btn = $("vt-go");
    btn.disabled = true;
    st.textContent = "Claude 正在整理…";
    try {
      const known = S.apps.map((a) => `${a.company}｜${a.role || ""}｜${a.stage}`).join("\n");
      const r = await S.sample.json(`求職者剛面完試，用口語講了面試經過（語音辨識的逐字稿，可能有錯字、重複、順序亂）。把它整理成面試復盤紀錄，用繁體中文。
規則：
- 題目寫成面試官實際問的樣子；回答整理成求職者講的重點，保留他舉的例子和數字，不要替他美化或補沒說的內容。
- 有提到「卡住、答不好、忘記講」的要寫進那題的 note。
- 公司名稱盡量對應到下面已知的投遞紀錄（語音辨識可能把公司名拼錯）。
- 沒提到的欄位用空字串；feel 是 1–5 的整數（5 很順、1 很糟），聽不出來就 0。
- category 只能是：${JH.Q_CATS.join("、")}。

已知的投遞紀錄：
${known || "（沒有）"}

今天是 ${JH.today()}。逐字稿：
${talk.slice(0, 20000)}

只回 JSON：{"company":"","role":"","round":"","date":"YYYY-MM-DD","format":"視訊|電話|現場|線上測驗","feel":0,"questions":[{"q":"","answer":"","category":"","note":""}],"good":"","bad":"","follow":""}`, { effort: "medium" });
      const open = !$("rt-form").classList.contains("hidden") && R.data;
      if (!open) openRetro(null);
      collectRetro();
      const d = R.data;
      for (const k of ["company", "role", "round", "good", "bad", "follow"]) if (r?.[k] && !d[k]) d[k] = String(r[k]);
      if (r?.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date)) d.date = r.date;
      if (["視訊", "電話", "現場", "線上測驗"].includes(r?.format)) d.format = r.format;
      if (r?.feel && !d.feel) d.feel = JH.clamp(r.feel, 0, 5);
      const qs = (r?.questions || []).map(JH.cleanQuestion).filter((q) => q.q);
      d.questions = [...d.questions.filter((q) => q.q || q.answer), ...qs];
      if (!d.questions.length) d.questions = [blankQ()];
      d.talk = [d.talk, talk].filter(Boolean).join("\n\n");
      R.dirty = true;
      for (const [k, id] of [["company", "rf-company"], ["role", "rf-role"], ["round", "rf-round"], ["date", "rf-date"], ["format", "rf-format"], ["good", "rf-good"], ["bad", "rf-bad"], ["follow", "rf-follow"]]) $(id).value = d[k] || "";
      $("rf-feel").value = String(d.feel || 0);
      renderQuestions();
      $("rt-form").scrollIntoView({ behavior: "smooth", block: "start" });
      st.textContent = `整理好了：${qs.length} 題。看一下有沒有聽錯的地方，再按「儲存」或「請 Claude 復盤」。`;
      $("rf-status").textContent = "從語音整理的，記得幫每題自評 1–5 分。";
    } catch (e) {
      st.textContent = sampleErr(e);
    } finally {
      btn.disabled = false;
    }
  }

  // ───────── LeetCode ─────────
  const lcUrl = (slug) => `https://leetcode.com/problems/${encodeURIComponent(slug)}/`;
  const lcTitle = (slug) => slug.split("-").map((w) => w[0]?.toUpperCase() + w.slice(1)).join(" ");
  function planLcToday() {
    const n = JH.slotsForDay(S.plan?.slots, JH.todayIndex()).reduce((s, x) => s + (Number(x.leetcode) || 0), 0);
    return n;
  }
  function renderLeetcode() {
    const st = JH.lcStats(S.lc);
    const planToday = planLcToday();
    const planWeek = JH.planTotals(S.plan?.slots || []).total.leetcode;
    const card = (l, v, sub, cls = "", ratio = null) => `<div class="kpi ${cls}"><span class="l">${l}</span><span class="n">${v}</span><span class="s">${sub}</span>${ratio != null ? `<span class="meter"><i style="width:${Math.round(Math.min(1, ratio) * 100)}%"></i></span>` : ""}</div>`;
    $("lc-kpis").innerHTML =
      card("今天", `${st.today}${planToday ? `<small style="font-size:16px;font-weight:500;opacity:.75"> / ${planToday}</small>` : ""}`, planToday ? "今天計畫的題數" : "今天計畫沒排題目", "orange") +
      card("本週", `${st.week}${planWeek ? `<small style="font-size:16px;font-weight:500;color:var(--muted)"> / ${planWeek}</small>` : ""}`, planWeek ? "每週計畫的題數" : "到「每週目標」設定每週題數", "", planWeek ? st.week / planWeek : null) +
      card("連續天數", st.streak, "天天寫一點最有用") +
      card("已解出", st.solved, `Easy ${st.byDiff.Easy}・Medium ${st.byDiff.Medium}・Hard ${st.byDiff.Hard}`);
    const doneToday = new Set(S.lc.filter((p) => (p.attempts || []).some((a) => a.date === JH.today())).map((p) => p.slug));
    const rec = S.lcToday?.problems || [];
    $("lc-today-cap").textContent = S.lcToday?.note || `依你的目標與弱項挑的新題${planToday ? `，今天計畫 ${planToday} 題` : ""}。`;
    $("lc-recommend").textContent = rec.length ? "換一組" : "推薦今天的題目";
    const row = (p, sub, done) => `<li><span class="tile ${done ? "" : p.difficulty === "Hard" ? "t4" : p.difficulty === "Easy" ? "t2" : "t1"}" ${done ? 'style="background:var(--ok)"' : ""}>${done ? "✓" : esc(String(p.number || p.difficulty?.[0] || "?")).slice(0, 4)}</span>
        <span class="li-main"><b>${link(lcUrl(p.slug), p.title || lcTitle(p.slug))}</b><small>${sub}</small></span>
        <span class="diff ${esc(p.difficulty || "")}">${esc(p.difficulty || "")}</span>
        <button class="btn sm" data-lclog="${esc(p.slug)}">記錄</button></li>`;
    $("lc-rec").innerHTML = rec.length
      ? rec.map((p) => row(p, `${esc((p.tags || []).join("・"))}${p.why ? "｜" + esc(p.why) : ""}`, doneToday.has(p.slug))).join("")
      : `<li class="empty">按「推薦今天的題目」，Claude 會依你的目標職缺、面試中的公司和弱項題型挑題。</li>`;
    $("lc-due").innerHTML = st.due.length
      ? st.due.slice(0, 8).map((p) => row(p, `上次：${esc(JH.LC_STATUS[p.lastStatus] || "")}・${JH.mmdd(p.lastDate)}・該複習日 ${JH.mmdd(p.reviewAt)}`, doneToday.has(p.slug))).join("")
      : `<li class="empty">目前沒有到期要複習的題目。</li>`;
    $("lc-topics").innerHTML = st.topics.length
      ? bars(st.topics.slice(0, 14).map((g) => ({ label: `${g.tag}（${g.total}）`, value: g.rate, text: pct(g.rate), cls: g.total >= 2 && g.rate < 0.6 ? "low" : "" })), { max: 1 })
      : `<p class="empty">記錄幾題之後會顯示。</p>`;
    const list = S.lc.slice().sort((a, b) => (b.lastDate || "").localeCompare(a.lastDate || ""));
    $("lc-list").innerHTML = list.length
      ? list.map((p) => `<li data-lcrow="${esc(p.slug)}" style="cursor:pointer"><span class="tile ${p.lastStatus === "ac" ? "t1" : p.lastStatus === "hint" ? "t2" : "t4"}">${esc(String(p.number || "•")).slice(0, 4)}</span>
          <span class="li-main"><b>${esc(p.title || lcTitle(p.slug))}</b><small>${esc(JH.LC_STATUS[p.lastStatus] || "")}・寫過 ${(p.attempts || []).length} 次・${JH.mmdd(p.lastDate)}${p.reviewAt ? `・${JH.mmdd(p.reviewAt)} 複習` : "・已熟練"}</small></span>
          <span class="diff ${esc(p.difficulty || "")}">${esc(p.difficulty || "")}</span>
          ${lcOpen === p.slug ? `<div class="lc-detail">${(p.attempts || []).map((a, i) => [a, i]).reverse().map(([a, i]) => `<p><b>${esc(a.date)}</b> ${esc(JH.LC_STATUS[a.status] || "")}${a.minutes ? `・${a.minutes} 分鐘` : ""}${a.note ? `\n${esc(a.note)}` : ""}</p>${a.code ? `<details><summary>我的程式碼（${esc(a.lang || "")}）</summary><pre class="code">${esc(a.code)}</pre></details>` : ""}${a.review ? reviewHtml(a.review) : a.code ? `<button class="btn sm" data-lcreview="${i}">請 Claude 看解法</button>` : ""}<button class="btn sm" data-lcedit="${i}">編輯這次</button>`).join("")}<div class="row" style="margin-top:6px"><a class="btn sm" href="${esc(lcUrl(p.slug))}" target="_blank" rel="noopener noreferrer">開啟題目</a><button class="btn sm" data-lclog="${esc(p.slug)}">再記一次</button><button class="btn sm" data-lcdel="${esc(p.slug)}">刪除這題</button></div></div>` : ""}</li>`).join("")
      : `<li class="empty">還沒有紀錄。</li>`;
  }
  let lcOpen = "";
  // idx 有給就是編輯那一次的紀錄
  function openLcForm(slug, idx = -1) {
    const p = slug ? S.lc.find((x) => x.slug === slug) || [...(S.lcToday?.problems || [])].find((x) => x.slug === slug) : null;
    const a = idx >= 0 ? p?.attempts?.[idx] : null;
    const f = $("lc-form");
    f.dataset.edit = a ? p.slug : "";
    f.dataset.idx = a ? String(idx) : "";
    $("lf-head").textContent = a ? `編輯紀錄：${p.title || lcTitle(p.slug)}` : "記錄一題";
    $("lf-cap").textContent = a ? "改完按「儲存修改」。程式碼有改的話，Claude 會重新看一次。" : "貼上 LeetCode 題目網址，或輸入題號與題名。";
    $("lf-submit").textContent = a ? "儲存修改" : "記下來";
    $("lf-delete").classList.toggle("hidden", !a);
    $("lf-sheet-row").classList.toggle("hidden", !!a);
    $("lf-url").readOnly = !!a;
    $("lf-url").value = p ? lcUrl(p.slug) : "";
    $("lf-diff").value = p?.difficulty || "Medium";
    $("lf-tags").value = (p?.tags || []).join(", ");
    $("lf-status").value = a?.status || "ac";
    $("lf-min").value = a?.minutes || "";
    $("lf-note").value = a?.note || "";
    $("lf-code").value = a?.code || "";
    if (a?.lang) $("lf-lang").value = a.lang;
    $("lf-review").innerHTML = a?.review ? reviewHtml(a.review) : "";
    $("lf-date").value = a?.date || JH.today();
    $("lf-status-msg").textContent = "";
    f.dataset.title = p?.title || "";
    f.dataset.number = p?.number || "";
    $("lc-form").classList.remove("hidden");
    $("lc-form").scrollIntoView({ behavior: "smooth", block: "start" });
    $(p ? "lf-status" : "lf-url").focus();
  }
  // 一題加一次作答紀錄（手動記錄、AI 幫我填、LeetCode 同步共用）
  async function lcAddAttempt({ slug, title, number, difficulty, tags, attempt }) {
    slug = JH.lcSlug(slug || title);
    if (!slug) return null;
    const prev = S.lc.find((x) => x.slug === slug);
    if (attempt.subId && (prev?.attempts || []).some((a) => a.subId === attempt.subId)) return null; // 同步過的提交不重複記
    const allTags = [...new Set([...(prev?.tags || []), ...(tags || []).map(String).filter(Boolean)])].slice(0, 8);
    await lcWrite(slug, prev, [...(prev?.attempts || []), attempt], { title, number, difficulty, tags: allTags });
    return slug;
  }
  // 寫回一題的全部紀錄；沒有紀錄了就整題刪掉
  async function lcWrite(slug, prev, list, { title, number, difficulty, tags }) {
    const attempts = list.slice().sort((a, b) => a.date.localeCompare(b.date)).slice(-30);
    if (!attempts.length) return S.db.doc(`leetcode/lc-${slug}`).delete();
    const last = attempts.at(-1);
    await S.db.doc(`leetcode/lc-${slug}`).set({
      slug, title: String(title || prev?.title || lcTitle(slug)), number: String(number || prev?.number || ""),
      difficulty: ["Easy", "Medium", "Hard"].includes(difficulty) ? difficulty : prev?.difficulty || "Medium",
      tags: tags || prev?.tags || [], attempts, lastStatus: last.status, lastDate: last.date, reviewAt: JH.lcNextReview(attempts), updatedAt: new Date().toISOString(),
    });
  }
  // 編輯某一次紀錄（同時可以改題目的難度和題型）
  async function lcEditAttempt(slug, idx, attempt, { difficulty, tags }) {
    const prev = S.lc.find((x) => x.slug === slug);
    if (!prev?.attempts?.[idx]) throw new Error("找不到這筆紀錄");
    const list = prev.attempts.map((x, i) => (i === idx ? attempt : x));
    await lcWrite(slug, prev, list, { difficulty, tags: [...new Set(tags.map(String).filter(Boolean))].slice(0, 8) });
  }
  // Claude 看解法：正確性、複雜度、更好的寫法、面試怎麼講
  async function reviewCode({ title, slug, lang, code, status }) {
    return S.sample.json(`${skill("leetcode-review")}

題目：LeetCode「${title || slug}」（https://leetcode.com/problems/${slug}/）
他的結果：${JH.LC_STATUS[status] || "不確定"}。語言：${lang || "未指定"}。

<程式碼>
${String(code).slice(0, 12000)}
</程式碼>

只回 JSON：{"verdict":"一句話總評","pass":"likely|unsure|fail","time":"O(...)","space":"O(...)","bugs":["會出錯的情況，沒有就空陣列"],"improve":["可以改進的地方"],"better":"更好或面試更常見的解法（思路＋複雜度），已經最好就寫「已經是常見最佳解」","explain":"面試時講思路的順序，3–5 步","followups":["面試官可能追問的問題"],"score":1}`, { effort: "medium" });
  }
  function reviewHtml(r) {
    if (!r) return "";
    const li = (arr) => (arr || []).map((x) => `<li>${esc(x)}</li>`).join("");
    return `<div class="lc-review"><p><b>${esc(r.verdict || "")}</b>　<span class="pill ${r.pass === "likely" ? "ok" : r.pass === "fail" ? "bad" : "mute"}">${r.pass === "likely" ? "應該會過" : r.pass === "fail" ? "可能會錯" : "不確定"}</span>　時間 ${esc(r.time || "?")}・空間 ${esc(r.space || "?")}${r.score ? `・${esc(String(r.score))}/5` : ""}</p>
      ${r.bugs?.length ? `<p><b>會出錯的情況</b></p><ul>${li(r.bugs)}</ul>` : ""}${r.improve?.length ? `<p><b>可以改進</b></p><ul>${li(r.improve)}</ul>` : ""}
      ${r.better ? `<p><b>更好的解法</b>　${esc(r.better)}</p>` : ""}${r.explain ? `<p><b>面試時這樣講</b>　${esc(r.explain)}</p>` : ""}${r.followups?.length ? `<p><b>可能被追問</b></p><ul>${li(r.followups)}</ul>` : ""}</div>`;
  }
  async function saveLc(e) {
    e.preventDefault();
    const raw = $("lf-url").value.trim();
    const slug = JH.lcSlug(raw);
    const msg = $("lf-status-msg");
    if (!slug) return (msg.textContent = "看不懂這個題目，請貼 LeetCode 題目網址或輸入英文題名。");
    const btn = e.submitter;
    const title = (/^\d+\.\s*(.+)$/.exec(raw)?.[1]) || $("lc-form").dataset.title || S.lc.find((x) => x.slug === slug)?.title || lcTitle(slug);
    const code = $("lf-code").value.trim();
    const attempt = { date: $("lf-date").value || JH.today(), status: $("lf-status").value, minutes: Math.max(0, Math.round(+$("lf-min").value || 0)), note: $("lf-note").value.trim().slice(0, 2000) };
    if (code) Object.assign(attempt, { code: code.slice(0, 12000), lang: $("lf-lang").value });
    const f = $("lc-form");
    if (f.dataset.edit) {
      const eslug = f.dataset.edit, idx = +f.dataset.idx;
      const old = S.lc.find((x) => x.slug === eslug)?.attempts?.[idx];
      if (!old) return (msg.textContent = "找不到這筆紀錄，可能已經被刪掉了。");
      if (old.subId) attempt.subId = old.subId;
      const sameCode = (old.code || "") === (attempt.code || "") && (old.lang || "") === (attempt.lang || "");
      if (sameCode && old.review) attempt.review = old.review;
      if (btn) btn.disabled = true;
      try {
        if (code && !sameCode && S.sample) {
          msg.textContent = "程式碼改過了，Claude 正在重新看…";
          try { attempt.review = await reviewCode({ title: f.dataset.title, slug: eslug, lang: attempt.lang, code, status: attempt.status }); }
          catch (err) { msg.textContent = `解法檢查沒成功（${sampleErr(err)}），先只存修改。`; }
        }
        await lcEditAttempt(eslug, idx, attempt, { difficulty: $("lf-diff").value, tags: $("lf-tags").value.split(/[,，、]/).map((t) => t.trim()) });
        $("lf-review").innerHTML = attempt.review ? reviewHtml(attempt.review) : "";
        msg.textContent = "已儲存修改。";
        lcOpen = eslug;
        if (!attempt.review || sameCode) setTimeout(() => f.classList.add("hidden"), 900);
      } catch (err) { msg.textContent = `儲存失敗：${err.message || "請再試一次"}`; }
      finally { if (btn) btn.disabled = false; }
      return;
    }
    if (btn) btn.disabled = true;
    try {
      if (code && S.sample) {
        msg.textContent = "Claude 正在看你的解法…";
        try { attempt.review = await reviewCode({ title, slug, lang: attempt.lang, code, status: attempt.status }); }
        catch (err) { msg.textContent = `解法檢查沒成功（${sampleErr(err)}），先只記錄。`; }
      }
      await lcAddAttempt({ slug, title, number: /^(\d+)\./.exec(raw)?.[1] || $("lc-form").dataset.number, difficulty: $("lf-diff").value, tags: $("lf-tags").value.split(/[,，、]/).map((t) => t.trim()), attempt });
      if (attempt.review) {
        $("lf-review").innerHTML = reviewHtml(attempt.review);
        msg.textContent = "已記錄，Claude 的回饋在下面，之後也能在「寫過的題目」點開這題再看。";
      } else msg.textContent = "已記錄。";
      if ($("lf-sheet").checked && S.settings.sheetId && attempt.date === JH.today()) {
        const cur = JH.currentWeek(S.weeks);
        const task = cur?.tasks.find((t) => /leetcode/i.test(t.task));
        if (task) {
          try { await markTask(task.task); msg.textContent += ` 本週追蹤「${task.task}」+1。`; }
          catch (err) { msg.textContent += ` 試算表沒寫成功：${err.message}`; }
        }
      }
      if (!attempt.review) setTimeout(() => $("lc-form").classList.add("hidden"), 900);
    } catch {
      msg.textContent = "儲存失敗，請再試一次。";
    } finally {
      if (btn) btn.disabled = false;
    }
  }
  // 已記錄的作答，事後補請 Claude 看
  async function reviewAttempt(slug, idx, msgEl) {
    const p = S.lc.find((x) => x.slug === slug);
    const a = p?.attempts?.[idx];
    if (!a?.code || !S.sample) return;
    msgEl.textContent = "Claude 正在看你的解法…";
    try {
      const review = await reviewCode({ title: p.title, slug, lang: a.lang, code: a.code, status: a.status });
      const attempts = p.attempts.map((x, i) => (i === idx ? { ...x, review } : x));
      await S.db.doc(`leetcode/lc-${slug}`).update({ attempts });
    } catch (e) { msgEl.textContent = sampleErr(e); }
  }
  // ── 從 LeetCode 同步：Claude in Chrome 把最近通過的提交寫進 lcinbox，這裡併進紀錄
  function lcSyncPrompt() {
    const u = S.settings.lcUser || "（你的 LeetCode 帳號）";
    return `請用我的 Chrome（我已登入 LeetCode）幫我同步最近寫完的 LeetCode 題目到「職涯秘書」Artifact：
1. 打開 https://leetcode.com/u/${u}/ ，在頁面裡用 fetch 呼叫 https://leetcode.com/graphql （POST，JSON），查詢：
   query { recentAcSubmissionList(username: "${u}", limit: 20) { id title titleSlug timestamp lang } }
   如果呼叫失敗，就改讀個人頁上「Recent AC」清單。
2. 只要最近 14 天的。每一筆，打開 https://leetcode.com/submissions/detail/<id>/ 讀出我提交的程式碼（讀不到就略過程式碼）。
3. 寫進 Artifact 資料庫的 collection「lcinbox」，每筆一份文件：
   - 文件 id：sub-<id>，已存在就跳過
   - 欄位：subId（字串）、slug（titleSlug）、title、lang、timestamp（數字，秒）、status: "ac"、code（程式碼字串，沒有就空字串）
4. 不要改動其他資料，最後告訴我同步了幾筆。`;
  }
  async function drainLcInbox(rows) {
    if (!rows.length) return;
    let n = 0;
    for (const r of rows) {
      try {
        const ts = Number(r.timestamp);
        const date = ts ? JH.ymd(new Date(ts * (ts < 1e12 ? 1000 : 1))) : JH.today();
        const ok = await lcAddAttempt({ slug: r.slug, title: r.title, attempt: { date, status: r.status === "ac" || /accept/i.test(r.status || "") ? "ac" : "stuck", minutes: 0, note: `從 LeetCode 同步${r.lang ? `（${r.lang}）` : ""}`, subId: String(r.subId || r.id), ...(r.code ? { code: String(r.code).slice(0, 12000), lang: String(r.lang || "") } : {}) } });
        if (ok) n++;
        await S.db.doc(`lcinbox/${r.id}`).delete();
      } catch (e) { console.error(e); }
    }
    if (n) $("lc-sync-status").textContent = `從 LeetCode 同步了 ${n} 題。有附程式碼的題目，點開後可以按「請 Claude 看解法」。`;
  }
  async function recommendLc() {
    const st = $("lc-rec-status");
    if (!S.sample) return (st.textContent = "這個畫面不能使用 Claude。");
    const btn = $("lc-recommend");
    btn.disabled = true;
    st.textContent = "Claude 正在挑題…";
    const stats = JH.lcStats(S.lc);
    const count = Math.max(1, Math.min(4, planLcToday() || 2));
    // 推薦過的題目（每天的推薦 ＋ 今天換掉的）都不再推
    const recent = [...(S.lcHist || [])].sort((a, b) => String(b.id).localeCompare(String(a.id))).slice(0, 60);
    const shown = new Set(recent.flatMap((d) => [...(d.problems || []).map((p) => p.slug), ...(d.shown || [])]).filter(Boolean));
    const focus = $("lc-focus").value ? [$("lc-focus").value] : JH.lcPickTopics(S.lc, 2);
    const diff = $("lc-diff").value;
    const diffRule = diff === "mix" ? "Easy 和 Medium 各半" : diff ? `全部 ${diff}` : "以 Medium 為主，弱項題型可先給 Easy，偶爾一題 Hard";
    const companies = S.apps.filter((a) => a.status === "進行中" || a.status === "等待回覆").map((a) => `${a.company}（${a.role || ""}，${a.stage}）`);
    try {
      const r = await S.sample.json(`${skill("leetcode-recommend")}

今天是 ${JH.today()}，要挑 ${count} 題新題目。
這次的重點題型：${focus.join("、")}
難度：${diffRule}

<目標>
${targetText() || "（沒填，依履歷判斷）"}
${(S.settings.profile || "").slice(0, 1500)}
</目標>
面試中／等待回覆的公司：${companies.join("、") || "（沒有）"}
題型掌握度（寫過幾題、自己解出比例）：${JSON.stringify(stats.topics.slice(0, 20).map((g) => [g.tag, g.total, Math.round(g.rate * 100) + "%"]))}
弱項題型：${stats.weak.join("、") || "（資料還不夠）"}
已寫過的 slug：${S.lc.map((p) => p.slug).slice(-200).join(", ") || "（沒有）"}
最近推薦過、不要再推的 slug：${[...shown].slice(0, 250).join(", ") || "（沒有）"}
多挑幾題備用：回 ${count + 3} 題。

只回 JSON：{"note":"一句話說今天的練習重點","problems":[{"slug":"","number":1,"title":"英文題名","difficulty":"Easy|Medium|Hard","tags":["Array"],"why":"一句話說為什麼挑這題（跟目標或弱項的關係）"}]}`, { effort: "medium", cache: false });
      const done = new Set([...S.lc.map((p) => p.slug), ...shown]);
      const problems = (r?.problems || []).map((p) => ({ slug: JH.lcSlug(p?.slug || p?.title), number: String(p?.number || ""), title: String(p?.title || ""), difficulty: ["Easy", "Medium", "Hard"].includes(p?.difficulty) ? p.difficulty : "Medium", tags: (p?.tags || []).map(String).slice(0, 5), why: String(p?.why || "") })).filter((p, i, arr) => p.slug && !done.has(p.slug) && arr.findIndex((x) => x.slug === p.slug) === i).slice(0, count);
      if (!problems.length) throw new Error("Claude 推薦的題目都推過或寫過了，再按一次，或換個題型。");
      const prevShown = [...(S.lcToday?.shown || []), ...(S.lcToday?.problems || []).map((p) => p.slug)];
      await S.db.doc(`lcdaily/${JH.today()}`).set({ problems, note: String(r?.note || ""), focus, shown: [...new Set(prevShown)].slice(-100), createdAt: new Date().toISOString() });
      st.textContent = `這次的重點：${focus.join("、")}。題號和連結由 Claude 提供，萬一連結打不開，用題名在 LeetCode 搜尋。`;
    } catch (e) {
      st.textContent = e instanceof Error && !e.code ? e.message : sampleErr(e);
    } finally {
      btn.disabled = false;
    }
  }

  // ───────── 工作戰績 ─────────
  let winOpen = "";
  function renderWins() {
    const month = JH.today().slice(0, 7);
    const w = S.wins;
    const card = (l, v, sub, cls = "") => `<div class="kpi ${cls}"><span class="l">${l}</span><span class="n">${v}</span><span class="s">${sub}</span></div>`;
    $("wn-kpis").innerHTML =
      card("戰績總數", w.length, "筆", "orange") +
      card("這個月", w.filter((x) => (x.date || "").startsWith(month)).length, "筆") +
      card("已整理成 STAR", w.filter((x) => x.star).length, "可以直接當面試故事") +
      card("還缺數字", w.filter((x) => x.missing?.length).length, "補上成果數字更有說服力");
    if (!$("wn-filter").options.length) {
      $("wn-filter").innerHTML = `<option value="">全部類別</option>` + JH.WIN_CATS.map((c) => `<option value="${c}">${c}</option>`).join("");
      $("wn-cat").innerHTML = `<option value="">類別（Claude 判斷）</option>` + JH.WIN_CATS.map((c) => `<option value="${c}">${c}</option>`).join("");
    }
    const q = $("wn-q").value.trim().toLowerCase();
    const f = $("wn-filter").value;
    const rows = w.filter((x) => (!f || x.category === f) && (!q || JSON.stringify([x.raw, x.title, x.bullet, x.skills, (x.attachments || []).map((a) => a.name)]).toLowerCase().includes(q)));
    const cats = JH.WIN_CATS;
    $("wn-list").innerHTML = rows.length
      ? rows.map((x) => `<details class="win" data-win="${esc(x.id)}" ${winOpen === x.id ? "open" : ""}>
          <summary><span class="tile t${(cats.indexOf(x.category) % 4 + 4) % 4 + 1}">${esc([...tr(x.category || "戰")][0])}</span>
            <span class="li-main"><b>${esc(x.title || x.raw?.slice(0, 50) || x.attachments?.[0]?.name || "")}</b><small>${esc(JH.mmdd(x.date))}・${esc(x.category || "未分類")}${x.attachments?.length ? `・📎${x.attachments.length}` : ""}${x.impact ? "・" + esc(x.impact) : ""}${x.star ? "" : "・還沒整理"}</small></span>
            ${x.missing?.length ? `<span class="pill bad">缺數字</span>` : x.star ? `<span class="pill ok">STAR</span>` : ""}</summary>
          <div class="body">
            ${x.raw ? `<div><b style="font-size:13px;color:var(--muted)">原始紀錄</b><p style="margin:4px 0;white-space:pre-wrap">${esc(x.raw)}</p></div>` : ""}
            <div><b style="font-size:13px;color:var(--muted)">附件</b><div class="atts" style="margin-top:6px">${(x.attachments || []).map((a, i) => {
              const inner = `<span class="thumb">${a.id && /^image\//.test(a.type) ? `<img src="${blobUrl(a.id)}" alt="${esc(a.name)}" loading="lazy">` : fileIcon(a.type, a.name)}</span><span class="nm">${esc(a.name)}</span>`;
              return `<span class="att">${a.id ? `<a href="${blobUrl(a.id)}" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:none;display:contents">${inner}</a>` : inner}<button type="button" data-attdel="${i}" aria-label="移除 ${esc(a.name)}">×</button></span>`;
            }).join("")}<button class="btn sm" type="button" data-attadd style="align-self:center">＋ 加檔案</button></div></div>
            ${x.star ? `<div class="star"><b>S</b><span>${esc(x.star.s)}</span><b>T</b><span>${esc(x.star.t)}</span><b>A</b><span>${esc(x.star.a)}</span><b>R</b><span>${esc(x.star.r)}</span></div>` : ""}
            ${x.bullet ? `<div><b style="font-size:13px;color:var(--muted)">履歷條目</b><p style="margin:4px 0">${esc(x.bullet)}</p>${x.bulletEn ? `<p style="margin:4px 0;color:var(--sub)">${esc(x.bulletEn)}</p>` : ""}</div>` : ""}
            ${x.fits?.length ? `<div><b style="font-size:13px;color:var(--muted)">適合回答的面試題</b><p style="margin:4px 0">${x.fits.map(esc).join("；")}</p></div>` : ""}
            ${x.skills?.length ? `<div>${x.skills.map((t) => `<span class="pill mute" style="margin-right:4px">${esc(t)}</span>`).join("")}</div>` : ""}
            ${x.missing?.length ? `<div class="missing">還可以補：${x.missing.map(esc).join("；")}</div>` : ""}
            <textarea data-winadd placeholder="補充細節或數字（例：每月省下 3 萬元主機費用）" style="min-height:70px"></textarea>
            <div class="row"><button class="btn pri sm" data-winorg>${x.star ? "補充後重新整理" : "整理成 STAR"}</button><button class="btn sm" data-windel>刪除</button><span class="cap" data-winmsg style="margin:0"></span></div>
          </div></details>`).join("")
      : `<p class="empty">${w.length ? "沒有符合的戰績。" : "還沒有紀錄。做完一件事就記一筆，求職時會很感謝現在的自己。"}</p>`;
  }
  // ── 戰績附件：原始檔存進 assets，PDF／Word／文字檔順便讀出文字給 Claude
  const WN = { files: [] };
  const isImg = (f) => /^image\//.test(f.type || "");
  const blobUrl = (id) => "/_blob/" + encodeURIComponent(id);
  const fileIcon = (t, n) => (/pdf/.test(t) || /\.pdf$/i.test(n) ? "📄" : /word|\.docx$/i.test(t + n) ? "📝" : /csv|json|sheet/i.test(t + n) ? "📊" : "📎");
  const fmtSize = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB");
  function renderChips() {
    $("wn-chips").innerHTML = WN.files.map((f, i) => `<span class="chip">${isImg(f) ? "🖼" : fileIcon(f.type, f.name)}<span>${esc(f.name)}</span><small>${fmtSize(f.size)}</small><button type="button" data-chip="${i}" aria-label="移除 ${esc(f.name)}">×</button></span>`).join("");
  }
  function queueFiles(list) {
    for (const f of [...(list || [])]) {
      if (WN.files.length >= 8) { $("wn-status").textContent = "一次最多 8 個檔案。"; break; }
      if (f.size > 32 * 1024 * 1024) { $("wn-status").textContent = `${f.name} 超過 32 MB，略過。`; continue; }
      WN.files.push(f);
    }
    renderChips();
  }
  async function processFiles(files, statusEl) {
    const out = [];
    for (const [i, f] of files.entries()) {
      statusEl.textContent = `處理檔案 ${i + 1} / ${files.length}：${f.name}`;
      const att = { name: String(f.name).slice(0, 120), type: f.type || "", size: f.size, addedAt: new Date().toISOString() };
      if (S.assets && (isImg(f) || /pdf|^text\/|csv|json|markdown/.test(f.type || "") || /\.(pdf|txt|md|csv|json)$/i.test(f.name))) {
        try {
          const r = await S.assets.upload(f);
          att.id = r.id;
        } catch (e) {
          if (e?.code === "unsupported_type") att.err = e.message;
        }
      }
      if (!isImg(f) && /\.(pdf|docx|txt|md|csv|json|jsonl|xlsx|xlsm|xls|ods|pptx)$/i.test(f.name)) {
        try { att.text = (await fileToText(f)).replace(/\s+\n/g, "\n").trim().slice(0, 8000); } catch {}
      }
      if (att.id || att.text) out.push(att);
      else statusEl.textContent = `${f.name} 沒辦法儲存${att.err ? "：" + att.err : ""}。`;
    }
    return out;
  }
  async function addWin(raw, date, category, auto, statusEl, files = []) {
    raw = String(raw || "").trim();
    if (raw.length < 4 && !files.length) return (statusEl.textContent = "先寫一下完成了什麼，或附上檔案。"), null;
    const id = "w" + Date.now().toString(36);
    try {
      const attachments = files.length ? await processFiles(files, statusEl) : [];
      if (!raw && !attachments.length) return (statusEl.textContent = "檔案都沒辦法儲存，請改用文字描述。"), null;
      await S.db.doc(`wins/${id}`).set({ raw: raw.slice(0, 4000), date: date || JH.today(), category: category || "", attachments, createdAt: new Date().toISOString() });
      statusEl.textContent = files.length && !S.assets ? "記下來了（這個畫面不能存原始檔，只保留讀出來的文字）。" : "記下來了。";
      if (auto && S.sample) organizeWin(id, "", statusEl);
      return id;
    } catch {
      statusEl.textContent = "儲存失敗，請再試一次。";
      return null;
    }
  }
  async function addFilesToWin(id, files, statusEl) {
    const w = S.wins.find((x) => x.id === id);
    if (!w || !files.length) return;
    const atts = await processFiles(files, statusEl);
    if (!atts.length) return;
    await S.db.doc(`wins/${id}`).update({ attachments: [...(w.attachments || []), ...atts].slice(0, 20) });
    statusEl.textContent = `加入 ${atts.length} 個檔案。按「補充後重新整理」讓 Claude 把檔案內容寫進故事。`;
  }
  async function removeAttachment(id, idx) {
    const w = S.wins.find((x) => x.id === id);
    const att = w?.attachments?.[idx];
    if (!att) return;
    await S.db.doc(`wins/${id}`).update({ attachments: w.attachments.filter((_, i) => i !== idx) });
    if (att.id && S.assets) S.assets.delete(att.id).catch(() => {});
  }
  async function winImages(w) {
    if (!S.sample?.limits) return [];
    const lim = await S.sample.limits().catch(() => null);
    if (!lim?.images) return [];
    const imgs = [];
    for (const a of (w.attachments || []).filter((a) => a.id && /^image\//.test(a.type)).slice(0, 4)) {
      try { const r = await fetch(blobUrl(a.id)); if (r.ok) imgs.push(await r.blob()); } catch {}
    }
    return imgs;
  }
  async function organizeWin(id, extra, statusEl) {
    const w = S.wins.find((x) => x.id === id) || (await S.db.doc(`wins/${id}`).get().then((s) => (s.exists ? { id, ...s.data() } : null)));
    if (!w) return;
    if (!S.sample) return (statusEl.textContent = "這個畫面不能使用 Claude。");
    const raw = [w.raw, extra && `補充：${extra}`].filter(Boolean).join("\n");
    statusEl.textContent = "Claude 正在整理…";
    const images = await winImages(w);
    const attText = (w.attachments || []).filter((a) => a.text).map((a) => `<附件 名稱="${a.name}">\n${a.text.slice(0, 6000)}\n</附件>`).join("\n").slice(0, 24000);
    const attNames = (w.attachments || []).map((a) => a.name).join("、");
    try {
      const r = await S.sample.json(`${skill("win-story")}

分類只能是：${JH.WIN_CATS.join("、")}。

<求職目標>
${targetText() || "（沒填）"}
</求職目標>

紀錄（${w.date}）：
${raw || "（沒寫文字，請從附件判斷做了什麼）"}
${attNames ? `\n附件：${attNames}${images.length ? `（其中 ${images.length} 張圖片一併附上，可能是截圖、數據圖或感謝信）` : ""}` : ""}
${attText}

只回 JSON：{"title":"十個字左右的標題","category":"","impact":"成果的數字或影響，一句話，沒有就空字串","star":{"s":"情境","t":"任務","a":"你做了什麼（具體動作）","r":"結果"},"bullet":"一行履歷條目（動詞開頭、有數字更好）","bulletEn":"英文履歷條目","skills":["用到的技能"],"fits":["適合用這個故事回答的面試題，最多 3 題"],"missing":["還可以補的資訊，沒有就空陣列"]}`, { effort: "low", ...(images.length ? { images } : {}) });
      const clean = (v, n = 400) => String(v ?? "").slice(0, n);
      await S.db.doc(`wins/${id}`).update({
        raw: (raw || w.raw || "").slice(0, 4000), title: clean(r?.title, 60), category: JH.WIN_CATS.includes(r?.category) ? r.category : w.category || "其他", impact: clean(r?.impact, 200),
        star: { s: clean(r?.star?.s), t: clean(r?.star?.t), a: clean(r?.star?.a, 800), r: clean(r?.star?.r) },
        bullet: clean(r?.bullet, 300), bulletEn: clean(r?.bulletEn, 300), skills: (r?.skills || []).map((x) => clean(x, 40)).slice(0, 8),
        fits: (r?.fits || []).map((x) => clean(x, 120)).slice(0, 3), missing: (r?.missing || []).map((x) => clean(x, 120)).slice(0, 4), organizedAt: new Date().toISOString(),
      });
      statusEl.textContent = "整理好了。";
    } catch (e) {
      statusEl.textContent = sampleErr(e);
    }
  }
  async function winsToResume() {
    const out = $("wn-resume-out");
    if (!S.sample) return (out.textContent = "這個畫面不能使用 Claude。");
    if (!S.wins.length) return (out.innerHTML = `<p class="empty">先記幾筆戰績。</p>`);
    const btn = $("wn-resume");
    btn.disabled = true;
    out.innerHTML = `<p class="cap">Claude 正在整理…</p>`;
    try {
      const { text } = await S.sample(`${skill("resume-highlights")}

<求職目標>
${targetText() || "（沒填）"}
</求職目標>

戰績：
${JH.winsSummary(S.wins, 60)}`, { cache: false, onText: ({ text }) => renderMd(out, text) });
      renderMd(out, text);
      const b = document.createElement("div");
      b.className = "row";
      b.style.marginTop = "10px";
      b.innerHTML = `<button class="btn sm" type="button">附加到我的求職檔案摘要</button><span class="cap" style="margin:0"></span>`;
      b.querySelector("button").onclick = async () => {
        await S.db.doc("config/settings").set({ ...S.settings, profile: `${(S.settings.profile || "").trim()}\n\n## 近期履歷亮點（${JH.today()}）\n${text}`.trim(), updatedAt: new Date().toISOString() });
        b.querySelector("span").textContent = "已附加。";
      };
      out.append(b);
    } catch (e) {
      out.innerHTML = `<p class="err">${esc(sampleErr(e))}</p>`;
    } finally {
      btn.disabled = false;
    }
  }


  // ───────── 戰績：從 Claude 對話匯入 ─────────
  const IM = { convs: [], picked: new Set(), items: [] };
  const IM_PROMPT = `請把這個對話裡提到、我在工作上完成的事情，整理成條列清單。每一筆一行，格式：
日期（YYYY-MM-DD，不知道就寫大約月份）｜做了什麼｜用了什麼技術或方法｜結果或數字（沒有就寫「無」）
只列我實際做到的事，不要補沒提過的細節。`;
  function renderConvs() {
    const q = $("im-q").value.trim().toLowerCase();
    const rows = IM.convs.filter((c) => !q || c.search.includes(q)).slice(0, 200);
    $("im-conv-list").innerHTML = rows.length
      ? rows.map((c) => `<li class="gm-item"><input type="checkbox" data-conv="${c.i}" ${IM.picked.has(c.i) ? "checked" : ""} aria-label="選擇 ${esc(c.name)}"><span class="li-main"><b>${esc(c.name || "（未命名對話）")}</b><small>${esc(c.date)}・${c.count} 則訊息・約 ${Math.round(c.text.length / 1000)}k 字</small></span></li>`).join("")
      : `<li class="empty">沒有符合的對話。</li>`;
    $("im-status").textContent = IM.picked.size ? `已選 ${IM.picked.size} 個對話。` : "";
  }
  // 一則訊息的文字：字串，或 [{type:"text",text}] 陣列（略過工具呼叫與結果）
  const msgText = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.filter((x) => x && (x.type === "text" || (!x.type && x.text))).map((x) => x.text || "").join("\n") : "");
  // Claude Code 的 session（.jsonl，一行一個 JSON），也接受一般 {role, content} 的 JSONL
  function parseJsonl(raw, fileName) {
    const sessions = new Map();
    for (const line of raw.split(/\r?\n/)) {
      if (!line.trim()) continue;
      let o;
      try { o = JSON.parse(line); } catch { continue; }
      if (o.isMeta || o.isSidechain || o.isCompactSummary) continue;
      const m = o.message || o;
      const role = m.role || o.type;
      if (role !== "user" && role !== "assistant" && role !== "human") continue;
      let t = msgText(m.content ?? m.text).trim();
      if (!t || /^<(command-|local-command|system-reminder)/.test(t) || /^Caveat:/.test(t)) continue;
      t = t.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "").trim();
      if (!t) continue;
      const sid = o.sessionId || fileName;
      const ses = sessions.get(sid) || { msgs: [], first: "", date: "", cwd: o.cwd || "" };
      if (!ses.date && o.timestamp) ses.date = String(o.timestamp).slice(0, 10);
      if (!ses.first && role !== "assistant") ses.first = t.slice(0, 60);
      ses.msgs.push(`${role === "assistant" ? "Claude" : "我"}：${t.slice(0, 6000)}`);
      sessions.set(sid, ses);
    }
    return [...sessions.values()].filter((x) => x.msgs.length).map((x) => ({ name: (x.cwd ? x.cwd.split("/").pop() + "：" : "") + (x.first || fileName), date: x.date, msgs: x.msgs }));
  }
  function parseExport(raw) {
    const data = JSON.parse(raw);
    const arr = Array.isArray(data) ? data : data.conversations || [];
    return arr.map((c) => ({
      name: String(c.name || c.title || ""),
      date: String(c.created_at || c.updated_at || "").slice(0, 10),
      msgs: (c.chat_messages || c.messages || []).map((m) => {
        const t = m.text || msgText(m.content);
        return `${m.sender === "human" || m.role === "user" ? "我" : "Claude"}：${String(t || "").trim()}`;
      }).filter((x) => x.length > 8),
    }));
  }
  async function importFile(fileList) {
    const st = $("im-status");
    const files = [...(fileList || [])];
    if (!files.length) return;
    st.textContent = "讀取中…";
    const found = [];
    const texts = [];
    let bad = 0;
    for (const file of files.slice(0, 300)) {
      try {
        const raw = await file.text();
        if (/\.jsonl$/i.test(file.name) || (/\.json$/i.test(file.name) && /^\s*\{[^\n]*\}\s*\n\s*\{/.test(raw.slice(0, 20000)))) found.push(...parseJsonl(raw, file.name));
        else if (/\.json$/i.test(file.name)) found.push(...parseExport(raw));
        else texts.push(raw);
      } catch { bad++; }
    }
    if (texts.length) $("im-text").value = [$("im-text").value.trim(), ...texts].filter(Boolean).join("\n\n").slice(0, 200000);
    const base = IM.convs.length;
    const add = found.filter((c) => c.msgs.length).map((c, k) => {
      const text = c.msgs.join("\n\n");
      return { i: base + k, name: c.name, date: c.date, count: c.msgs.length, text, search: (c.name + "\n" + text).toLowerCase() };
    });
    IM.convs = [...IM.convs, ...add].sort((a, b) => b.date.localeCompare(a.date));
    if (IM.convs.length) { $("im-convs").classList.remove("hidden"); renderConvs(); }
    st.textContent = add.length
      ? `讀到 ${add.length} 段對話${bad ? `（${bad} 個檔案看不懂）` : ""}，用關鍵字篩選後勾選要匯入的。`
      : texts.length ? "已放進下面的文字框。" : "看不懂這些檔案。支援 Claude Code 的 .jsonl session、claude.ai 匯出的 conversations.json，或純文字。";
  }
  async function importFind() {
    const st = $("im-status");
    if (!S.sample) return (st.textContent = "這個畫面不能使用 Claude。");
    const parts = [...IM.picked].map((i) => IM.convs.find((c) => c.i === i)).filter(Boolean).map((c) => `<對話 標題="${c.name}" 日期="${c.date}">\n${c.text.slice(0, 40000)}\n</對話>`);
    const pasted = $("im-text").value.trim();
    // 長的內容（例如整份 Excel）依行切成幾段，每段各自交給 Claude
    if (pasted) {
      let buf = "";
      const flush = () => { if (buf.trim()) parts.push(`<貼上的內容>\n${buf}\n</貼上的內容>`); buf = ""; };
      for (const line of pasted.slice(0, 200000).split("\n")) { if (buf.length + line.length > 70000) flush(); buf += line.slice(0, 70000) + "\n"; }
      flush();
    }
    if (!parts.length) return (st.textContent = "先貼上內容，或上傳並勾選對話。");
    const btn = $("im-go");
    btn.disabled = true;
    $("im-results").classList.add("hidden");
    const chunks = [];
    let cur = "";
    for (const p of parts) { if (cur && cur.length + p.length > 90000) { chunks.push(cur); cur = ""; } cur += p.slice(0, 90000) + "\n"; }
    if (cur) chunks.push(cur);
    const existing = S.wins.slice(0, 80).map((w) => w.title || w.raw?.slice(0, 40)).filter(Boolean);
    IM.items = [];
    try {
      for (const [i, chunk] of chunks.entries()) {
        st.textContent = chunks.length > 1 ? `AI 正在讀第 ${i + 1} / ${chunks.length} 批…` : "AI 正在整理…";
        IM.items.push(...(await routeToActions(`以下是求職者和 Claude 過去的對話或他自己的紀錄。只收「求職者本人實際發生、做到的事」，Claude 的建議與一般問答不要收。已經記過的戰績不要重複：${existing.join("；") || "（沒有）"}\n\n${chunk}`, { source: "過去的 Claude 對話" })));
      }
      if (!IM.items.length) return (st.textContent = "沒有找到可以匯入的內容。");
      renderActions($("im-list"), IM.items, "im");
      $("im-results").classList.remove("hidden");
      st.textContent = `找到 ${IM.items.length} 項，確認後按「匯入」。`;
    } catch (e) {
      st.textContent = sampleErr(e) + (IM.items.length ? `（前面已找到 ${IM.items.length} 項）` : "");
    } finally {
      btn.disabled = false;
    }
  }
  async function importSave() {
    const picks = [...document.querySelectorAll("[data-im]:checked")].map((c) => IM.items[+c.dataset.im]);
    IM.items = [];
    $("im-results").classList.add("hidden");
    await applyActions(picks, $("im-status"));
  }

  // ───────── AI 幫我填：一段話／語音／檔案 → 分類後填到對應的地方 ─────────
  const DEST = { win: "工作戰績", app: "機會追蹤", retro: "重要面談復盤", leetcode: "技能練習", job: "職缺", target: "求職目標" };
  const DEST_HREF = { win: "#wins", app: "#pipeline", retro: "#retro", leetcode: "#leetcode", job: "#company", target: "#setup" };
  const AI = { files: [], items: [] };
  async function routeToActions(text, { images = [], source = "" } = {}) {
    const apps = S.apps.map(({ id, company, role, stage, status, nextAt }) => ({ id, company, role, stage, status, nextAt }));
    const r = await S.sample.json(`你是求職者的秘書。把下面的內容拆成一件件事，判斷每件事該填到職涯秘書的哪個地方，整理成要寫入的資料。今天是 ${JH.today()}（星期${"日一二三四五六"[new Date().getDay()]}）。
類型與欄位：
- app（面試進度：投遞、面試邀約、關卡變化、結果）：{"id":"現有紀錄 id 或 null","company":"","role":"","date":"投遞日","stage":"${JH.STAGES.join("|")}","status":"${JH.STATUSES.join("|")}","next":"下一步","nextAt":"YYYY-MM-DD HH:mm 或 YYYY-MM-DD","note":""}
- retro（面試復盤：講到某場面試被問了什麼、怎麼答）：{"company":"","role":"","round":"","date":"","format":"視訊|電話|現場|線上測驗","feel":0,"questions":[{"q":"","answer":"","category":"${JH.Q_CATS.join("|")}","rating":0,"note":""}],"good":"","bad":"","follow":""}
- leetcode（寫了某一題）：{"title":"英文題名","number":"題號","slug":"leetcode 網址 slug，不確定就空字串","difficulty":"Easy|Medium|Hard","status":"ac(自己解出)|hint(看提示)|solution(看解答)|stuck(沒解出)","minutes":0,"tags":["題型"],"note":"","date":""}
- win（工作上完成的事、成果）：{"date":"","title":"十個字左右","raw":"第一人稱寫清楚做了什麼與結果","category":"${JH.WIN_CATS.join("|")}","impact":"成果數字，沒有就空字串"}
- job（看到想投的職缺）：{"company":"","title":"","location":"","url":"https 開頭，沒有就空字串","salary":"","note":""}
- target（求職目標的改變，只填有提到的欄位）：{"roles":"","level":"","loc":"","salary":"","ind":"","no":"","note":""}
規則：
- 只用內容裡有的事實，不要編造。日期用 YYYY-MM-DD，「今天、昨天、下週三」換算成實際日期，推不出來就空字串。feel、rating 是 1–5，聽不出來就 0。
- 同一場面試：講到關卡或下一步 → 一筆 app；講到題目和回答 → 再加一筆 retro。
- 公司盡量對應到現有紀錄（語音可能拼錯），對得到就在 app 填那筆的 id。
- 計畫、想法、Claude 給的建議、一般問答都不要收。完全沒有可填的就回空陣列。
- summary 用一句話說要做什麼（例：「Orbit Payments 進到主管面，1/8 15:00」）。

現有面試紀錄：${JSON.stringify(apps)}
${images.length ? `另外附上 ${images.length} 張圖片，一併判讀。` : ""}
<內容${source ? ` 來源="${source}"` : ""}>
${text.slice(0, 90000)}
</內容>

只回 JSON：{"actions":[{"type":"app|retro|leetcode|win|job|target","summary":"","data":{}}]}`, { effort: "medium", ...(images.length ? { images } : {}) });
    return (r?.actions || []).filter((a) => DEST[a?.type] && a.data && typeof a.data === "object").map((a) => ({ type: a.type, summary: String(a.summary || "").slice(0, 200), data: a.data }));
  }
  function actionDetail(a) {
    const d = a.data;
    if (a.type === "app") {
      const cur = d.id && S.apps.find((x) => x.id === d.id);
      return cur ? `更新：${cur.company}・${[cur.stage !== d.stage && d.stage, cur.status !== d.status && d.status, d.nextAt].filter(Boolean).join("・") || "補充備註"}` : `新增：${d.company || ""}${d.role ? "・" + d.role : ""}・${d.stage || ""}・${d.status || ""}`;
    }
    if (a.type === "retro") return `${d.company || ""} ${d.round || ""}・${(d.questions || []).length} 題`;
    if (a.type === "leetcode") return `${d.number ? d.number + ". " : ""}${d.title || d.slug || ""}・${JH.LC_STATUS[d.status] || ""}${d.minutes ? `・${d.minutes} 分鐘` : ""}`;
    if (a.type === "win") return `${d.date || JH.today()}・${d.category || ""}${d.impact ? "・" + d.impact : ""}`;
    if (a.type === "job") return `${d.company || ""}・${d.title || ""}${d.location ? "・" + d.location : ""}`;
    if (a.type === "target") return TARGET_FIELDS.filter(([k]) => d[k]).map(([k, l]) => `${l}：${d[k]}`).join("；");
    return "";
  }
  function renderActions(listEl, items, prefix) {
    listEl.innerHTML = items.map((a, i) => `<li class="gm-item"><input type="checkbox" checked data-${prefix}="${i}" aria-label="填入 ${esc(a.summary)}"><span class="li-main"><b>${esc(a.summary || DEST[a.type])}</b><small>${esc(actionDetail(a))}</small></span><span class="dest">→ ${DEST[a.type]}</span></li>`).join("");
  }
  const ymdOr = (v, d = JH.today()) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? v : d);
  const quiet = { set textContent(v) {} };
  async function applyAction(a, files = []) {
    const d = a.data, now = new Date().toISOString();
    if (a.type === "app") {
      const x = JH.cleanApp(d);
      const cur = (d.id && S.apps.find((y) => y.id === d.id)) || S.apps.find((y) => JH.keyOf(y.company) === JH.keyOf(x.company) && (!x.role || !y.role || JH.keyOf(y.role) === JH.keyOf(x.role)));
      const line = `${JH.today()} AI：${a.summary}`;
      if (cur) return saveApp({ ...cur, stage: JH.stageLevel(x) >= JH.stageLevel(cur) ? x.stage : cur.stage, status: d.status ? x.status : cur.status, next: x.next || cur.next, nextAt: x.nextAt || cur.nextAt, role: cur.role || x.role, note: [cur.note, line].filter(Boolean).join("\n") }, cur.id);
      return saveApp({ ...x, date: ymdOr(d.date), note: [x.note, line].filter(Boolean).join("\n") });
    }
    if (a.type === "retro") {
      const qs = (d.questions || []).map(JH.cleanQuestion).filter((q) => q.q);
      return S.db.doc(`retros/r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`).set({ company: String(d.company || "").slice(0, 80), role: String(d.role || "").slice(0, 80), round: String(d.round || "").slice(0, 40), date: ymdOr(d.date), format: ["視訊", "電話", "現場", "線上測驗"].includes(d.format) ? d.format : "視訊", feel: JH.clamp(+d.feel || 0, 0, 5), questions: qs, good: String(d.good || ""), bad: String(d.bad || ""), follow: String(d.follow || ""), createdAt: now, updatedAt: now });
    }
    if (a.type === "leetcode") return lcAddAttempt({ slug: d.slug || d.title, title: d.title, number: d.number, difficulty: d.difficulty, tags: d.tags, attempt: { date: ymdOr(d.date), status: JH.LC_STATUS[d.status] ? d.status : "ac", minutes: Math.max(0, Math.round(+d.minutes || 0)), note: String(d.note || "").slice(0, 2000) } });
    if (a.type === "win") {
      const id = "w" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      const attachments = files.length ? await processFiles(files, $("ai-status")) : [];
      await S.db.doc(`wins/${id}`).set({ raw: String(d.raw || d.title || "").slice(0, 4000), title: String(d.title || "").slice(0, 60), date: ymdOr(d.date), category: JH.WIN_CATS.includes(d.category) ? d.category : "其他", impact: String(d.impact || "").slice(0, 200), attachments, createdAt: now });
      if (S.sample) organizeWin(id, "", quiet);
      return;
    }
    if (a.type === "job") {
      if (!d.company && !d.title) return;
      const id = "manual-" + JH.keyOf(d.company, d.title);
      const snap = await S.db.doc(`jobs/${id}`).get();
      if (snap.exists) return;
      return S.db.doc(`jobs/${id}`).set({ source: "manual", title: String(d.title || ""), company: String(d.company || ""), location: String(d.location || ""), url: JH.safeUrl(d.url) ? d.url : "", salary: String(d.salary || ""), tags: String(d.note || ""), foundAt: JH.today(), status: "new" });
    }
    if (a.type === "target") {
      const t = { ...(S.settings.target || {}) };
      for (const [k] of TARGET_FIELDS) if (d[k]) t[k] = k === "note" && t.note ? `${t.note}\n${d[k]}` : String(d[k]).slice(0, 500);
      S.settings = { ...S.settings, target: t };
      return S.db.doc("config/settings").set({ ...S.settings, updatedAt: now });
    }
  }
  async function applyActions(items, statusEl, files = []) {
    let n = 0, fail = 0, filesLeft = files;
    const counts = {};
    for (const a of items) {
      try {
        await applyAction(a, a.type === "win" ? filesLeft : []);
        if (a.type === "win") filesLeft = [];
        n++;
        counts[a.type] = (counts[a.type] || 0) + 1;
      } catch (e) { console.error(e); fail++; }
    }
    statusEl.innerHTML = `已填入 ${n} 項：${Object.entries(counts).map(([t, c]) => `<a href="${DEST_HREF[t]}">${DEST[t]} ${c}</a>`).join("、")}${fail ? `；${fail} 項失敗` : ""}`;
    return n;
  }
  function renderAiChips() {
    $("ai-chips").innerHTML = AI.files.map((f, i) => `<span class="chip">${isImg(f) ? "🖼" : fileIcon(f.type, f.name)}<span>${esc(f.name)}</span><button type="button" data-aichip="${i}" aria-label="移除 ${esc(f.name)}">×</button></span>`).join("");
  }
  async function aiRun() {
    const st = $("ai-status");
    if (!S.sample) return (st.textContent = "這個畫面不能使用 Claude。");
    let text = $("ai-text").value.trim();
    if (!text && !AI.files.length) return (st.textContent = "先說點什麼，或附上檔案。");
    const btn = $("ai-go");
    btn.disabled = true;
    $("ai-results").classList.add("hidden");
    try {
      const got = await filesToText(AI.files, st);
      const images = got.images;
      text += got.text;
      st.textContent = "AI 正在整理…";
      AI.items = await routeToActions(text, { images });
      if (!AI.items.length) return (st.textContent = "沒有找到可以填的內容，可以講具體一點（哪家公司、哪一題、做了什麼）。");
      renderActions($("ai-list"), AI.items, "ai");
      $("ai-results").classList.remove("hidden");
      st.textContent = `整理出 ${AI.items.length} 項，確認後按「填入」。`;
    } catch (e) {
      st.textContent = sampleErr(e);
    } finally {
      btn.disabled = false;
    }
  }
  function openAi(prefill) {
    if (prefill) $("ai-text").value = prefill;
    if (!$("ai-dlg").open) $("ai-dlg").showModal();
    if (prefill) aiRun(); else $("ai-text").focus();
  }


  // 工作戰績：從檔案（績效自評、週報、專案文件、截圖）一次找出多筆
  const WX = { items: [] };
  async function filesToText(files, statusEl) {
    let text = "";
    const images = [];
    const lim = files.some(isImg) ? await S.sample.limits?.().catch(() => null) : null;
    for (const f of files) {
      if (isImg(f)) { if (lim?.images && images.length < 4) images.push(f); continue; }
      statusEl.textContent = `讀取 ${f.name}…`;
      try {
        const raw = /\.jsonl$/i.test(f.name) ? parseJsonl(await f.text(), f.name).map((c) => c.msgs.join("\n")).join("\n\n") : await fileToText(f);
        text += `\n\n<檔案 ${f.name}>\n${raw.slice(0, 40000)}\n</檔案>`;
      } catch {}
    }
    return { text, images };
  }
  async function winsFromFiles() {
    const st = $("wn-status");
    if (!S.sample) return (st.textContent = "這個畫面不能使用 Claude。");
    if (!WN.files.length) return (st.textContent = "先按「附加檔案」選檔案，或拖曳進來。");
    const btn = $("wn-extract");
    btn.disabled = true;
    $("wn-results").classList.add("hidden");
    try {
      const { text, images } = await filesToText(WN.files, st);
      if (!text.trim() && !images.length) return (st.textContent = "這些檔案讀不到內容。");
      st.textContent = "AI 正在從檔案裡找戰績…";
      const existing = S.wins.slice(0, 80).map((w) => w.title || w.raw?.slice(0, 40)).filter(Boolean);
      const extra = $("wn-raw").value.trim();
      const acts = await routeToActions(`以下是求職者上傳的工作文件（例如績效自評、週報、專案報告、截圖）。主要找出他本人完成的工作成果，每件事一筆 win，數字照抄。文件裡如果也有面試、LeetCode 或職缺相關的事，照樣分類。已經記過的戰績不要重複：${existing.join("；") || "（沒有）"}${extra ? `\n求職者的補充說明：${extra}` : ""}\n${text}`, { images, source: WN.files.map((f) => f.name).join("、") });
      WX.items = acts;
      if (!acts.length) return (st.textContent = "沒有在檔案裡找到工作成果。");
      renderActions($("wn-rlist"), acts, "wx");
      $("wn-results").classList.remove("hidden");
      st.textContent = `找到 ${acts.length} 項，勾選後按「存入」。原始檔會附在第一筆戰績上。`;
    } catch (e) {
      st.textContent = sampleErr(e);
    } finally {
      btn.disabled = false;
    }
  }


  // ───────── 職缺板與職缺分析 ─────────
  const LABEL = { ready: "可投遞", applied: "已投遞", dismissed: "不投", saved: "收藏", new: "待決定" };
  const VERDICT_CLS = { 推薦投遞: "v1", 可以投: "v2", 不建議: "v3" };
  const JB2 = { tab: "todo", open: "" };
  // 每個職缺一列：每日職缺 ＋ 面試進度裡沒有對應職缺的投遞
  function boardRows() {
    const rows = [];
    const seen = new Set();
    const appByKey = new Map(S.apps.map((a) => [JH.keyOf(a.company, a.role), a]));
    for (const j of S.jobs) {
      const key = JH.keyOf(j.company, j.title);
      if (seen.has(key)) continue;
      seen.add(key);
      const app = appByKey.get(key);
      rows.push({ key, jobId: j.id, company: j.company, title: j.title, url: j.url, location: j.location, salary: j.salary, score: j.score, reason: j.reason, source: j.source, jd: j.jd, label: app ? "applied" : j.status || "new", app, date: j.foundAt });
    }
    for (const a of S.apps) {
      const key = JH.keyOf(a.company, a.role);
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({ key, company: a.company, title: a.role, url: a.link, label: "applied", app: a, date: a.date });
    }
    for (const r of rows) r.fit = S.fits[r.key];
    return rows;
  }
  // 時間篩選：用收進職缺板的日期（投遞的用投遞日期）；沒有日期的職缺在篩選時間時不列出
  function boardRange() {
    const v = $("jb2-when").value;
    $("jb2-range").classList.toggle("hidden", v !== "custom");
    if (!v) return null;
    if (v === "custom") {
      const from = $("jb2-from").value, to = $("jb2-to").value;
      return from || to ? { from, to } : null;
    }
    return { from: JH.addDays(JH.today(), -(+v - 1)), to: "" };
  }
  function renderBoard() {
    const range = boardRange();
    const inRange = (r) => !range || (!!r.date && (!range.from || r.date >= range.from) && (!range.to || r.date <= range.to));
    const rows = boardRows().filter(inRange);
    const n = (f) => rows.filter(f).length;
    const appliedCompanies = new Set(S.apps.map((a) => JH.keyOf(a.company))).size;
    const card = (l, v, sub, cls = "") => `<div class="kpi ${cls}"><span class="l">${l}</span><span class="n">${v}</span><span class="s">${sub}</span></div>`;
    $("jb2-kpis").innerHTML =
      card("可投遞", n((r) => r.label === "ready"), "分析過、決定要投", "orange") +
      card("已投遞", S.apps.length, `共 ${appliedCompanies} 間公司`) +
      card("分析過", n((r) => r.fit), `其中推薦投遞 ${n((r) => r.fit?.verdict === "推薦投遞" && r.label !== "applied")} 個還沒投`) +
      card("待決定", n((r) => r.label === "new" || r.label === "saved"), "還沒分析或還沒決定");
    const since3 = JH.addDays(JH.today(), -2);
    const TABS = [["fresh", "近 3 天新的", (r) => r.jobId && (r.date || "") >= since3 && r.label !== "applied" && r.label !== "dismissed"], ["todo", "待決定", (r) => r.label === "new" || r.label === "saved"], ["ready", "可投遞", (r) => r.label === "ready"], ["applied", "已投遞", (r) => r.label === "applied"], ["dismissed", "不投", (r) => r.label === "dismissed"], ["all", "全部", () => true]];
    $("jb2-tabs").innerHTML = TABS.map(([k, l, f]) => `<button type="button" role="tab" aria-selected="${JB2.tab === k}" data-jtab="${k}">${l}<small>${n(f)}</small></button>`).join("");
    const q = $("jb2-q").value.trim().toLowerCase();
    const f = (TABS.find((t) => t[0] === JB2.tab) || TABS[1])[2];
    const min = +$("jb2-min").value || 0;
    const list = rows.filter((r) => f(r) && (!min || (r.fit?.fit ?? r.score ?? 0) >= min) && (!q || `${r.company} ${r.title}`.toLowerCase().includes(q)))
      .sort((a, b) => (b.fit?.fit ?? b.score ?? -1) - (a.fit?.fit ?? a.score ?? -1) || String(b.date || "").localeCompare(String(a.date || "")));
    $("jb2-list").innerHTML = list.length
      ? list.slice(0, 120).map((r) => {
          const score = r.fit?.fit ?? r.score;
          return `<li data-jkey="${esc(r.key)}">
            <span class="tile ${r.label === "ready" ? "t4" : r.label === "applied" ? "" : "soft"}" ${r.label === "applied" ? 'style="background:var(--navy);color:#fff"' : ""}>${esc([...(r.company || "?")][0])}</span>
            <span class="li-main"><b>${r.url ? link(r.url, r.title || "（職稱未填）") : esc(r.title || "（職稱未填）")}</b><small>${esc(r.company || "")}${r.location ? "・" + esc(r.location) : ""}${r.salary ? "・" + esc(r.salary) : ""}${r.app ? `・${esc(r.app.stage)}・${esc(r.app.status)}` : ""}${r.source && r.source !== "manual" ? `・${esc(SOURCE[r.source] || r.source)} ${JH.mmdd(r.date)}` : ""}${r.fit?.summary ? "｜" + esc(r.fit.summary.slice(0, 60)) : r.reason ? "｜" + esc(r.reason.slice(0, 60)) : ""}</small></span>
            ${score != null ? `<b style="font-size:18px">${esc(String(score))}</b>` : ""}
            ${r.fit ? `<span class="verdict ${VERDICT_CLS[r.fit.verdict] || "v2"}">${esc(r.fit.verdict)}</span>` : ""}
            <span class="lab ${r.label}">${LABEL[r.label] || r.label}</span>
            <span class="row" style="gap:6px;flex-wrap:nowrap">
              <button class="btn sm ${r.fit ? "" : "pri"}" data-jact="fit">${r.fit ? "看分析" : "分析"}</button>
              ${r.label !== "applied" ? (r.label === "ready" ? `<button class="btn sm" data-jact="applied">已投遞</button>` : `<button class="btn sm" data-jact="ready">可投遞</button>`) : ""}
              ${r.label !== "applied" && r.label !== "dismissed" ? `<button class="btn sm" data-jact="dismissed" aria-label="不投">不投</button>` : ""}
              ${r.label === "dismissed" && r.jobId ? `<button class="btn sm" data-jact="new">還原</button>` : ""}
              ${r.app ? "" : `<button class="btn sm" data-jact="delete">刪除</button>`}
            </span></li>`;
        }).join("")
      : `<li class="empty">${JB2.tab === "fresh" ? "近 3 天沒有新職缺。用上面的「找新職缺」搜尋或讀通知信。" : JB2.tab === "ready" ? "還沒有標成可投遞的職缺。先分析，覺得適合就按「可投遞」。" : "這裡沒有職缺。"}</li>`;
    if (JB2.open) renderFit();
  }
  // 職缺標籤：沒有對應的每日職缺時（例如只在面試進度裡），建一筆手動職缺來放標籤
  async function setBoardLabel(r, label) {
    if (label === "applied") {
      if (r.jobId) return setJobStatus(r.jobId, "applied");
      await saveApp({ date: JH.today(), company: r.company, role: r.title, link: r.url || "", stage: "投遞", status: "等待回覆", next: "", nextAt: "", note: "從職缺板投遞" });
      return;
    }
    if (r.jobId) return S.db.doc(`jobs/${r.jobId}`).update({ status: label });
    const id = "manual-" + r.key;
    await S.db.doc(`jobs/${id}`).set({ source: "manual", title: r.title || "", company: r.company || "", location: "", url: r.url || "", salary: "", tags: "", foundAt: JH.today(), status: label });
  }
  // 刪除職缺：職缺內容和分析都清掉，只留 {status:"deleted"} 的空殼，讀 Gmail 通知信時才不會把同一個職缺又收回來
  // 已投遞的職缺在機會追蹤裡，從那裡刪
  async function deleteBoardRow(r) {
    const ids = S.jobs.filter((j) => JH.keyOf(j.company, j.title) === r.key).map((j) => j.id);
    await Promise.all(ids.map((id) => S.db.doc(`jobs/${id}`).set({ status: "deleted", deletedAt: new Date().toISOString() })));
    if (S.fits[r.key]) await S.db.doc(`fits/${r.key}`).delete().catch(() => {});
    if (JB2.open === r.key) { JB2.open = ""; $("fit-card").classList.add("hidden"); }
  }
  async function addManualJob(e) {
    e.preventDefault();
    const st = $("jd-form-status");
    const company = $("jd-company").value.trim(), title = $("jd-title").value.trim();
    if (!company || !title) return;
    const url = $("jd-url").value.trim();
    const key = JH.keyOf(company, title);
    const id = "manual-" + key;
    try {
      const snap = await S.db.doc(`jobs/${id}`).get();
      const prev = snap.exists && snap.data().status !== "deleted" ? snap.data() : null; // 刪掉後重新加，當成新的
      await S.db.doc(`jobs/${id}`).set({ ...(prev || {}), source: "manual", title, company, location: $("jd-loc").value.trim(), url: JH.safeUrl(url) ? url : "", salary: "", tags: "", foundAt: JH.today(), status: prev ? prev.status : "new", jd: $("jd-text").value.trim().slice(0, 30000) });
      $("jd-form").classList.add("hidden");
      $("jd-form").reset();
      st.textContent = "";
      JB2.tab = "todo";
      openFit(key, { company, title, url, jd: $("jd-text").value.trim() }, true);
    } catch {
      st.textContent = "儲存失敗，請再試一次。";
    }
  }
  function openFit(key, extra, run) {
    JB2.open = key;
    JB2.extra = extra || null;
    $("fit-card").classList.remove("hidden");
    renderFit();
    $("fit-card").scrollIntoView({ behavior: "smooth", block: "start" });
    if (run) analyzeFit();
  }
  function currentFitRow() {
    return boardRows().find((r) => r.key === JB2.open) || (JB2.extra ? { key: JB2.open, ...JB2.extra, label: "new", fit: S.fits[JB2.open] } : null);
  }
  function renderFit() {
    const r = currentFitRow();
    if (!r) return $("fit-card").classList.add("hidden");
    const f = r.fit;
    $("fit-title").textContent = `${r.company}・${r.title || ""}`;
    $("fit-sub").innerHTML = `${esc(LABEL[r.label] || "")}${r.app ? `・面試進度：${esc(r.app.stage)}・${esc(r.app.status)}` : ""}${f ? `・分析於 ${esc(new Date(f.updatedAt).toLocaleDateString(I18N.locale()))}` : ""}${r.url ? `・${link(r.url, "職缺頁面")}` : ""}`;
    $("fit-actions").innerHTML = [
      `<button class="btn ${f ? "" : "pri"}" data-fit="run">${f ? "重新分析" : "分析這個職缺"}</button>`,
      r.label !== "ready" && r.label !== "applied" ? `<button class="btn" data-fit="ready">標成可投遞</button>` : "",
      r.label !== "applied" ? `<button class="btn" data-fit="applied">已投遞</button>` : "",
      `<button class="btn" data-fit="company">研究這家公司</button>`,
      `<button class="btn" data-practice="${esc(r.company)}" data-role="${esc(r.title || "")}">模擬面試</button>`,
    ].join("");
    if (!f) return ($("fit-body").innerHTML = running.fit ? "" : `<p class="empty">還沒分析。Claude 會對照你的履歷、求職目標和工作戰績，判斷適不適合、缺什麼、履歷該強調什麼。${r.jd ? "" : "這個職缺沒有職缺描述，會先上網找。"}</p>`);
    const box = (t, arr) => (arr?.length ? `<div class="fitbox"><h3>${t}</h3><ul>${arr.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : "");
    $("fit-body").innerHTML = `<div class="fitscore"><span class="n">${esc(String(f.fit ?? "—"))}</span><span><span class="verdict ${VERDICT_CLS[f.verdict] || "v2"}">${esc(f.verdict || "")}</span><br><span style="font-size:15px">${esc(f.summary || "")}</span></span></div>
      ${f.role ? `<p class="cap" style="margin-top:10px">這個職缺在做什麼：${esc(f.role)}</p>` : ""}
      <div class="fitgrid">${box("你符合的地方", f.match)}${box("缺少或要補強的", f.gaps)}${box("履歷要強調／放進的關鍵字", f.keywords)}${box("履歷怎麼改", f.resumeTips)}${box("可以拿來講的戰績", f.stories)}${box("面試前要準備", f.prep)}${box("要留意的地方", f.redFlags)}${box("可以問面試官的問題", f.ask)}</div>
      ${f.jdSources?.length ? `<p class="cap" style="margin-top:10px">職缺描述來源：${f.jdSources.map((s) => link(s.url, s.title || s.url)).join("、")}</p>` : ""}`;
  }
  async function analyzeFit() {
    const r = currentFitRow();
    const st = $("fit-status");
    if (!r) return;
    if (!S.sample) return (st.textContent = "這個畫面不能使用 Claude。");
    running.fit = true;
    renderFit();
    try {
      let jd = r.jd || "";
      let jdSources = S.fits[r.key]?.jdSources || [];
      if (!jd && S.fits[r.key]?.jd) jd = S.fits[r.key].jd;
      if (!jd) {
        // 第一步：上網找職缺描述（不帶任何個人資料）
        st.textContent = "上網找這個職缺的描述…";
        const lim = await S.sample.limits?.().catch(() => null);
        const res = await S.sample(`找出這個職缺的職缺描述（工作內容、必備條件、加分條件、地點、薪資、團隊），整理成繁體中文條列。找不到這個確切職缺時，用同公司相近職缺或該公司的職缺頁面，並註明。只寫找到的內容，不要編造。
公司：${r.company}
職稱：${r.title || "（未指定）"}${r.url ? `\n職缺連結（無法直接打開，可用來判斷是哪個職缺）：${r.url}` : ""}`, { webSearch: !!lim?.webSearch, cache: false });
        jd = res.text || "";
        jdSources = (res.sources || []).filter((s) => JH.safeUrl(s.url)).slice(0, 6);
      }
      // 第二步：對照求職者檔案分析（不上網）
      st.textContent = "Claude 正在對照你的履歷分析…";
      const f = await S.sample.json(`${skill("job-fit")}

<職缺>
公司：${r.company}
職稱：${r.title || ""}${r.location ? `\n地點：${r.location}` : ""}${r.salary ? `\n薪資：${r.salary}` : ""}
${jd.slice(0, 20000) || "（找不到職缺描述，請依公司與職稱推測並註明是推測）"}
</職缺>

<求職者檔案>
${profile().slice(0, 14000)}
</求職者檔案>

只回 JSON：{"verdict":"推薦投遞|可以投|不建議","fit":0到100的整數,"summary":"一句話結論","role":"這個職缺實際在做什麼，一兩句","match":["符合的地方"],"gaps":["缺少或要補強的"],"keywords":["履歷要出現的關鍵字"],"resumeTips":["針對這個職缺履歷怎麼改，具體到哪一段"],"stories":["可以拿來講的戰績或專案，寫名稱＋要強調什麼"],"prep":["面試前要準備的"],"redFlags":["要留意的地方，例如年資要求、輪班、薪資、公司狀況；沒有就空陣列"],"ask":["可以問面試官的問題"]}`, { effort: "medium" });
      const arr = (v, n = 8) => (Array.isArray(v) ? v.map((x) => String(x).slice(0, 300)).slice(0, n) : []);
      await S.db.doc(`fits/${r.key}`).set({
        company: r.company, title: r.title || "", verdict: VERDICT_CLS[f?.verdict] ? f.verdict : "可以投", fit: JH.clamp(Math.round(+f?.fit || 0), 0, 100),
        summary: String(f?.summary || "").slice(0, 300), role: String(f?.role || "").slice(0, 400),
        match: arr(f?.match), gaps: arr(f?.gaps), keywords: arr(f?.keywords, 15), resumeTips: arr(f?.resumeTips), stories: arr(f?.stories, 6), prep: arr(f?.prep), redFlags: arr(f?.redFlags, 6), ask: arr(f?.ask, 6),
        jd: r.jd ? "" : jd.slice(0, 20000), jdSources, updatedAt: new Date().toISOString(),
      });
      if (r.jobId && Number.isFinite(+f?.fit)) S.db.doc(`jobs/${r.jobId}`).update({ score: JH.clamp(Math.round(+f.fit), 0, 100), reason: String(f?.summary || "").slice(0, 200) }).catch(() => {});
      st.textContent = "分析好了。覺得適合就按「標成可投遞」。";
    } catch (e) {
      st.textContent = sampleErr(e);
      if (RA.running && ["rate_limited", "not_granted"].includes(e?.code)) throw e; // 批次重新分析時遇到用量上限就停
    } finally {
      running.fit = false;
      renderFit();
    }
  }

  // ───────── 職缺與公司研究：匯入以前在 Claude 對話裡做的分析 ─────────
  const CI = { convs: [], picked: new Set(), items: [] };
  function renderCiConvs() {
    const q = $("ci-q").value.trim().toLowerCase();
    const rows = CI.convs.filter((c) => !q || c.search.includes(q)).slice(0, 200);
    $("ci-conv-list").innerHTML = rows.length
      ? rows.map((c) => `<li class="gm-item"><input type="checkbox" data-ciconv="${c.i}" ${CI.picked.has(c.i) ? "checked" : ""} aria-label="選擇 ${esc(c.name)}"><span class="li-main"><b>${esc(c.name || "（未命名對話）")}</b><small>${esc(c.date)}・${c.count} 則訊息・約 ${Math.round(c.text.length / 1000)}k 字</small></span></li>`).join("")
      : `<li class="empty">沒有符合的對話。</li>`;
  }
  async function ciFiles(fileList) {
    const st = $("ci-status");
    const files = [...(fileList || [])];
    if (!files.length) return;
    st.textContent = "讀取中…";
    const found = [];
    const texts = [];
    for (const f of files.slice(0, 300)) {
      try {
        if (/\.jsonl$/i.test(f.name)) found.push(...parseJsonl(await f.text(), f.name));
        else if (/\.json$/i.test(f.name)) found.push(...parseExport(await f.text()));
        else texts.push(`<檔案 ${f.name}>\n${(await fileToText(f)).slice(0, /\.(xlsx|xls|ods|csv)$/i.test(f.name) ? 150000 : 60000)}\n</檔案>`);
      } catch (e) { st.textContent = `${f.name} 讀不了${e?.message ? "：" + e.message : ""}`; }
    }
    if (texts.length) $("ci-text").value = [$("ci-text").value.trim(), ...texts].filter(Boolean).join("\n\n").slice(0, 200000);
    const base = CI.convs.length;
    const add = found.filter((c) => c.msgs.length).map((c, k) => {
      const text = c.msgs.join("\n\n");
      return { i: base + k, name: c.name, date: c.date, count: c.msgs.length, text, search: (c.name + "\n" + text).toLowerCase() };
    });
    CI.convs = [...CI.convs, ...add].sort((a, b) => b.date.localeCompare(a.date));
    if (CI.convs.length) { $("ci-convs").classList.remove("hidden"); renderCiConvs(); }
    st.textContent = add.length ? `讀到 ${add.length} 段對話，用公司名稱或「JD」「職缺」篩選後勾選。` : texts.length ? "已放進下面的文字框。" : "看不懂這些檔案。";
  }

  // claude.ai 分享連結：Claude in Chrome 讀完寫進 shareinbox，這裡接成可勾選的對話
  const shareLinks = (t) => [...new Set((String(t).match(/https:\/\/claude\.ai\/share\/[0-9a-f-]{20,}/gi) || []))];
  function shareImportPrompt(links) {
    return `請用我的 Chrome 幫我把這些 claude.ai 分享對話匯入「職涯秘書」Artifact：
${links.map((l) => "- " + l).join("\n")}

每個連結：
1. 打開連結，等對話完整載入（往下捲到底，確定看到最後一則訊息）。
2. 讀出整段對話：依序每則訊息標明是「我」（使用者）還是「Claude」，保留原文（含表格、條列、連結），不要摘要或改寫。
3. 寫進 Artifact 資料庫的 collection「shareinbox」，每個連結一份文件：
   - 文件 id：share-連結最後那段 id
   - 欄位：url（連結）、title（對話標題）、text（整段對話，格式為「我：…」「Claude：…」一則一段）、readAt（現在的 ISO 時間）
4. 打不開或需要登入的連結就跳過，最後告訴我成功幾個、哪些失敗。`;
  }
  function takeShareInbox(rows) {
    let added = 0;
    for (const r of rows) {
      if (!r.text || CI.convs.some((c) => c.shareId === r.id)) continue;
      const i = CI.convs.reduce((m, c) => Math.max(m, c.i + 1), 0);
      const text = String(r.text).slice(0, 400000);
      CI.convs.unshift({ i, shareId: r.id, name: `🔗 ${r.title || r.url || "分享的對話"}`, date: String(r.readAt || "").slice(0, 10), count: (text.match(/^(我|Claude)[:：]/gm) || []).length || 1, text, search: `${r.title || ""}\n${text}`.toLowerCase() });
      CI.picked.add(i);
      added++;
    }
    if (!added) return;
    $("ci-convs").classList.remove("hidden");
    $("ci-card").open = true;
    renderCiConvs();
    $("ci-link-status").textContent = `收到 ${added} 段分享的對話，已勾選，按「請 Claude 整理」。`;
  }
  async function ciFind() {
    const st = $("ci-status");
    if (!S.sample) return (st.textContent = "這個畫面不能使用 Claude。");
    const parts = [...CI.picked].map((i) => CI.convs.find((c) => c.i === i)).filter(Boolean).map((c) => `<對話 標題="${c.name}" 日期="${c.date}">\n${c.text.slice(0, 60000)}\n</對話>`);
    const pasted = $("ci-text").value.trim();
    if (pasted) parts.push(`<貼上的內容>\n${pasted.slice(0, 80000)}\n</貼上的內容>`);
    if (!parts.length) return (st.textContent = "先上傳並勾選對話，或貼上內容。");
    const btn = $("ci-go");
    btn.disabled = true;
    $("ci-results").classList.add("hidden");
    const chunks = [];
    let cur = "";
    for (const p of parts) { if (cur && cur.length + p.length > 80000) { chunks.push(cur); cur = ""; } cur += p.slice(0, 80000) + "\n"; }
    if (cur) chunks.push(cur);
    CI.items = [];
    try {
      for (const [i, chunk] of chunks.entries()) {
        st.textContent = chunks.length > 1 ? `Claude 正在讀第 ${i + 1} / ${chunks.length} 批…` : "Claude 正在整理以前的分析…";
        const r = await S.sample.json(`以下是求職者以前和 Claude 的對話，裡面有他做過的職缺分析、公司研究或面試準備。把它們整理出來，每個「公司＋職缺」一筆，用繁體中文。
只整理對話裡實際分析過的內容，保留原本的結論、數字和來源連結，不要補新的意見；沒提到的欄位留空。
verdict 依當時的結論：推薦投遞｜可以投｜不建議；沒有結論就空字串。fit 是 0–100，當時沒打分數就 null。
companyMd：當時對這家公司的研究（產品、營運、文化、近況、員工評價…），用 Markdown，保留 [來源](網址)；沒有就空字串。
questions：當時整理的面試題目。

${chunk}

只回 JSON：{"items":[{"company":"","title":"職稱，沒有就空字串","url":"職缺網址（https），沒有就空字串","date":"分析日期 YYYY-MM-DD","verdict":"","fit":null,"summary":"一句話結論","role":"職缺在做什麼","match":[],"gaps":[],"keywords":[],"resumeTips":[],"stories":[],"prep":[],"redFlags":[],"ask":[],"jd":"職缺描述重點，沒有就空字串","companyMd":"","questions":[{"category":"行為題|技術題|系統設計|公司與動機|英文題","question":"","hint":"回答方向"}],"decision":"當時是否決定投遞：ready（要投）｜applied（已投）｜dismissed（不投）｜空字串"}]}`, { effort: "medium" });
        for (const x of r?.items || []) if (x?.company) CI.items.push(x);
      }
      if (!CI.items.length) return (st.textContent = "沒有找到職缺或公司的分析。");
      $("ci-list").innerHTML = CI.items.map((x, i) => {
        const what = [x.verdict && `${x.verdict}${x.fit != null ? " " + x.fit : ""}`, x.companyMd && "公司研究", x.questions?.length && `題庫 ${x.questions.length} 題`, x.decision && LABEL[x.decision]].filter(Boolean).join("・");
        const exists = S.fits[JH.keyOf(x.company, x.title)] ? "（已有分析，會覆蓋）" : "";
        return `<li class="gm-item"><input type="checkbox" checked data-ci="${i}" aria-label="匯入 ${esc(x.company)}"><span class="li-main"><b>${esc(x.company)}${x.title ? "・" + esc(x.title) : ""}</b><small>${esc(what || "只有部分資訊")}${exists}</small><small>${esc(x.summary || "")}</small></span></li>`;
      }).join("");
      $("ci-results").classList.remove("hidden");
      st.textContent = `找到 ${CI.items.length} 筆，確認後按「匯入」。`;
    } catch (e) {
      st.textContent = sampleErr(e) + (CI.items.length ? `（前面已找到 ${CI.items.length} 筆）` : "");
    } finally {
      btn.disabled = false;
    }
  }
  async function ciSave() {
    const picks = [...document.querySelectorAll("[data-ci]:checked")].map((c) => CI.items[+c.dataset.ci]);
    const st = $("ci-status");
    const arr = (v, n = 8) => (Array.isArray(v) ? v.map((x) => String(x).slice(0, 300)).filter(Boolean).slice(0, n) : []);
    const now = new Date().toISOString();
    let n = 0;
    for (const x of picks) {
      try {
        const company = String(x.company).slice(0, 80), title = String(x.title || "").slice(0, 120);
        const key = JH.keyOf(company, title);
        const hasFit = x.verdict || x.summary || arr(x.match).length || arr(x.gaps).length;
        if (hasFit) {
          await S.db.doc(`fits/${key}`).set({
            company, title, verdict: VERDICT_CLS[x.verdict] ? x.verdict : "可以投", fit: Number.isFinite(+x.fit) && x.fit !== null ? JH.clamp(Math.round(+x.fit), 0, 100) : null,
            summary: String(x.summary || "").slice(0, 300), role: String(x.role || "").slice(0, 400), match: arr(x.match), gaps: arr(x.gaps), keywords: arr(x.keywords, 15), resumeTips: arr(x.resumeTips), stories: arr(x.stories, 6), prep: arr(x.prep), redFlags: arr(x.redFlags, 6), ask: arr(x.ask, 6),
            jd: String(x.jd || "").slice(0, 20000), jdSources: [], imported: true, updatedAt: /^\d{4}-\d{2}-\d{2}$/.test(x.date || "") ? `${x.date}T12:00:00.000Z` : now,
          });
          // 職缺板上要有這一列：沒有對應的每日職缺或投遞紀錄，就建一筆手動職缺
          const onBoard = S.jobs.some((j) => JH.keyOf(j.company, j.title) === key) || S.apps.some((a) => JH.keyOf(a.company, a.role) === key);
          if (!onBoard) await S.db.doc(`jobs/manual-${key}`).set({ source: "manual", title, company, location: "", url: JH.safeUrl(x.url) ? x.url : "", salary: "", tags: "", foundAt: JH.today(), status: ["ready", "dismissed"].includes(x.decision) ? x.decision : "new", jd: String(x.jd || "").slice(0, 30000) });
          if (x.decision === "applied" && !S.apps.some((a) => JH.keyOf(a.company, a.role) === key)) await saveApp({ date: JH.today(), company, role: title, link: JH.safeUrl(x.url) ? x.url : "", stage: "投遞", status: "等待回覆", next: "", nextAt: "", note: "從以前的 Claude 對話匯入" });
        }
        if (x.companyMd) {
          const bk = JH.keyOf(company);
          const old = S.briefs[bk];
          const md = old?.md ? `${old.md}\n\n## 以前在 Claude 對話裡的研究（匯入）\n${x.companyMd}` : x.companyMd;
          await S.db.doc(`briefs/${bk}`).set({ company, role: old?.role || title, md: md.slice(0, 60000), sources: old?.sources || [], updatedAt: now });
        }
        const qs = (x.questions || []).filter((q) => q?.question);
        if (qs.length) {
          const pk = JH.keyOf(company, title);
          const curP = S.preps[pk];
          const have = new Set((curP?.questions || []).map((q) => q.question));
          const add = qs.filter((q) => !have.has(q.question)).map((q) => ({ category: String(q.category || "行為題"), question: String(q.question).slice(0, 400), why: "", source: "以前的 Claude 對話", hint: String(q.hint || "").slice(0, 400) }));
          if (add.length) await S.db.doc(`preps/${pk}`).set({ company, role: title, stage: curP?.stage || "", md: curP?.md || "", questions: [...(curP?.questions || []), ...add], updatedAt: now });
        }
        n++;
      } catch (e) { console.error(e); }
    }
    for (const c of CI.convs.filter((c) => c.shareId && CI.picked.has(c.i))) S.db.doc(`shareinbox/${c.shareId}`).delete().catch(() => {});
    CI.convs = CI.convs.filter((c) => !(c.shareId && CI.picked.has(c.i)));
    renderCiConvs();
    CI.items = [];
    $("ci-results").classList.add("hidden");
    st.textContent = `已匯入 ${n} 筆。分析在上面的職缺板（按「看分析」），公司研究和題庫在下面的「公司研究與面試準備」。`;
  }


  // 求職任務：匯入現有的計畫
  const PI = { files: [] };
  function renderPiChips() {
    $("pi-chips").innerHTML = PI.files.map((f, i) => `<span class="chip">${isImg(f) ? "🖼" : fileIcon(f.type, f.name)}<span>${esc(f.name)}</span><button type="button" data-pichip="${i}" aria-label="移除 ${esc(f.name)}">×</button></span>`).join("");
  }
  async function importPlan() {
    const st = $("pi-status");
    if (!S.sample) return (st.textContent = "這個畫面不能使用 Claude。");
    let text = $("pi-text").value.trim();
    if (!text && !PI.files.length) return (st.textContent = "先選檔案或貼上計畫。");
    const kws = $("pi-kw").value.split(/[,，、\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
    const images = [];
    const lim = PI.files.some(isImg) ? await S.sample.limits?.().catch(() => null) : null;
    for (const f of PI.files) {
      st.textContent = `讀取 ${f.name}…`;
      try {
        if (isImg(f)) { if (lim?.images && images.length < 4) images.push(f); continue; }
        let raw;
        if (/\.jsonl$/i.test(f.name) || /\.json$/i.test(f.name)) {
          const convs = /\.jsonl$/i.test(f.name) ? parseJsonl(await f.text(), f.name) : parseExport(await f.text());
          raw = convs.map((c) => ({ c, t: c.msgs.join("\n") })).filter(({ c, t }) => !kws.length || kws.some((k) => (c.name + t).toLowerCase().includes(k))).map(({ c, t }) => `<對話 ${c.name} ${c.date}>\n${t.slice(-40000)}`).join("\n\n");
        } else raw = await fileToText(f);
        if (raw) text += `\n\n<檔案 ${f.name}>\n${raw.slice(0, 60000)}\n</檔案>`;
      } catch (e) { st.textContent = `${f.name} 讀不了${e?.message ? "：" + e.message : ""}`; }
    }
    if (!text.trim() && !images.length) return (st.textContent = "讀不到內容。");
    const merge = document.querySelector('input[name="pi-mode"]:checked')?.value === "merge";
    const prompt = `把求職者提供的現有每週求職計畫，整理成職涯秘書的格式。今天是 ${JH.today()}。
規則：
- 照原本的內容整理，不要自己加新任務或改時數；原本沒寫時數就合理估計並在 rationale 說明。
- 每一列是一個時段，when 用「週一晚」「週六上午」「週日」這種寫法；task 寫要做的事；hours 是小時數（數字）；leetcode 是這個時段要寫的 LeetCode 題數（沒有就 0）。
- 對話裡如果討論過好幾版，用最後定案的那一版。
- 表格裡的小計、合計列不要當成時段。
${merge && P2.rows.length ? `- 要和現在的計畫合併：同一個時段的任務合在一起（時數、題數相加），新的時段加進去。\n現在的計畫：${JSON.stringify(P2.rows)}` : ""}
${images.length ? `另外附上 ${images.length} 張圖片（可能是計畫表截圖），一併判讀。` : ""}

<現有計畫>
${text.slice(0, 90000)}
</現有計畫>

只回 JSON：{"rationale":"一兩句說明從哪裡整理、有沒有估計或調整的地方","slots":[{"when":"","task":"","hours":0,"leetcode":0}]}`;
    await askPlan(prompt, st, $("pi-go"), { images, label: "Claude 正在整理計畫…" });
    if (P2.draft) st.textContent = "整理好了，在上面確認後按「套用」。";
  }


  // ───────── 每週追蹤表（存在 artifact 裡；沒有紀錄時才用 Google 試算表） ─────────
  const TK = { start: JH.mondayOf(JH.today()), doc: null, timer: null, delArmed: false };
  function computeWeeks() {
    if (S.track.length) {
      S.weeks = JH.trackerWeeks(S.track);
      S.weeksSource = "db";
      S.weeksState = "ok";
      S.weeksError = "";
    } else {
      S.weeks = S.sheetWeeks;
      S.weeksSource = "sheet";
    }
  }
  const trackDoc = (start) => S.track.find((d) => d.start === start);
  function weekLabelFor(start) {
    const prev = [...S.track].filter((d) => d.start < start).sort((a, b) => b.start.localeCompare(a.start))[0];
    const n = parseInt(/\d+/.exec(prev?.label || "")?.[0], 10);
    if (prev && Number.isFinite(n)) return `第 ${n + Math.round((JH.parseYmd(start) - JH.parseYmd(prev.start)) / 6048e5)} 週`;
    return `第 ${S.track.filter((d) => d.start < start).length + 1} 週`;
  }
  function newWeekDoc(start) {
    const prev = [...S.track].filter((d) => d.start < start).sort((a, b) => b.start.localeCompare(a.start))[0] || [...S.track].sort((a, b) => b.start.localeCompare(a.start))[0];
    const tasks = prev?.tasks?.length ? prev.tasks.map((t) => ({ task: t.task, target: t.target, daily: [0, 0, 0, 0, 0, 0, 0] })) : (I18N.lang === "en" ? JH.DEFAULT_TRACK_EN : JH.DEFAULT_TRACK).map(([task, target]) => ({ task, target, daily: [0, 0, 0, 0, 0, 0, 0] }));
    return { start, label: weekLabelFor(start), note: "", tasks };
  }
  async function saveTrack(doc) {
    TK.doc = doc;
    $("tk-save").textContent = "儲存中…";
    try {
      await S.db.doc(`tracker/${doc.start}`).set({ start: doc.start, label: doc.label || "", note: doc.note || "", tasks: doc.tasks.map(JH.cleanTrackTask).filter((t) => t.task), updatedAt: new Date().toISOString() });
      $("tk-save").textContent = "已儲存";
    } catch {
      $("tk-save").textContent = "儲存失敗，請再試一次。";
    }
  }
  const saveTrackSoon = () => { clearTimeout(TK.timer); TK.timer = setTimeout(() => saveTrack(TK.doc), 600); };
  function renderTracker(force) {
    if (!force && document.activeElement?.closest?.("#tk-card") && document.activeElement.matches("input,textarea")) return;
    const doc = trackDoc(TK.start);
    TK.doc = doc ? JSON.parse(JSON.stringify(doc)) : null;
    const dates = [...Array(7)].map((_, k) => JH.addDays(TK.start, k));
    const today = JH.today();
    $("tk-title").textContent = doc?.label || weekLabelFor(TK.start);
    $("tk-sub").textContent = `${JH.mmdd(dates[0])} – ${JH.mmdd(dates[6])}${dates.includes(today) ? "・本週" : ""}`;
    const has = !!doc;
    $("tk-empty").classList.toggle("hidden", has);
    for (const id of ["tk-wrap", "tk-tools", "tk-note-wrap"]) $(id).classList.toggle("hidden", !has);
    if (!has) {
      $("tk-empty-text").textContent = TK.start > JH.mondayOf(today) ? "這一週還沒開始。" : "這一週還沒有紀錄。";
      const src = S.track.length ? "上一週的任務和目標" : "預設的任務清單（建好後可以自己改）";
      $("tk-create-hint").textContent = `會沿用${src}。`;
    } else {
      const W = "一二三四五六日";
      $("tk-head").innerHTML = `<tr><th style="text-align:left">任務</th>${dates.map((d, k) => `<th class="${d === today ? "tk-now" : ""}">週${W[k]}<small>${JH.mmdd(d)}</small></th>`).join("")}<th>目標</th><th>完成</th><th>完成率</th><th></th></tr>`;
      $("tk-rows").innerHTML = TK.doc.tasks.map((t, i) => {
        const done = t.daily.reduce((s, v) => s + (+v || 0), 0);
        const rate = t.target ? done / t.target : null;
        return `<tr data-ti="${i}"><td class="name"><input data-tk="task" value="${esc(t.task)}" aria-label="任務名稱"></td>
          ${dates.map((d, k) => { const v = +t.daily[k] || 0; return `<td><button type="button" class="tk-cell ${v ? "on" : ""} ${d === today ? "tk-now" : ""}" data-day="${k}" aria-label="${esc(t.task)} 週${W[k]}：${v}" aria-pressed="${v > 0}">${v === 1 ? "✓" : v > 1 ? v : ""}</button></td>`; }).join("")}
          <td><input class="tgt" data-tk="target" type="number" min="0" step="1" value="${t.target || 0}" aria-label="${esc(t.task)} 目標"></td>
          <td><b>${done}</b></td>
          <td class="tk-rate"><b style="color:${rate == null ? "var(--muted)" : rate >= 1 ? "var(--ok)" : rate >= 0.5 ? "inherit" : "var(--bad)"}">${rate == null ? "—" : pct(rate)}</b></td>
          <td><button type="button" class="tk-x" data-tk="del" aria-label="刪除 ${esc(t.task)}">✕</button></td></tr>`;
      }).join("");
      const P = TK.doc.tasks.reduce((s, t) => s + (+t.target || 0), 0);
      const D = TK.doc.tasks.reduce((s, t) => s + t.daily.reduce((a, v) => a + (+v || 0), 0), 0);
      const day = dates.map((_, k) => TK.doc.tasks.reduce((s, t) => s + (+t.daily[k] || 0), 0));
      $("tk-foot").innerHTML = `<tr><td class="name" style="padding-left:14px">本週合計・${JH.trackStatus(P ? D / P : 0)}</td>${day.map((v) => `<td>${v || ""}</td>`).join("")}<td>${P}</td><td>${D}</td><td>${P ? pct(D / P) : "—"}</td><td></td></tr>`;
      if (document.activeElement?.id !== "tk-note") $("tk-note").value = TK.doc.note || "";
    }
    // 每週紀錄
    const weeks = JH.trackerWeeks(S.track).slice().reverse();
    $("tk-history").innerHTML = weeks.length
      ? bars(weeks.slice(0, 20).map((w) => ({ label: `${w.label}・${JH.mmdd(w.start)}`, value: w.rate, text: `${w.done}/${w.planned}・${pct(w.rate)}`, cls: w.rate < 0.5 ? "low" : "" })), { max: 1 })
      : `<p class="empty">還沒有紀錄。建立本週，或從下面匯入以前的紀錄。</p>`;
    $("tk-history").querySelectorAll(".bar").forEach((el, i) => { el.style.cursor = "pointer"; el.dataset.start = weeks[i].start; el.classList.toggle("sel", weeks[i].start === TK.start); });
  }
  // 總覽的 ＋ 也寫到這裡
  async function markTrack(task, day) {
    const start = JH.mondayOf(day);
    const doc = trackDoc(start) ? JSON.parse(JSON.stringify(trackDoc(start))) : newWeekDoc(start);
    const t = doc.tasks.find((x) => x.task === task) || doc.tasks.find((x) => x.task === tr(task)); // 英文介面建的週，任務名是英文
    if (!t) throw new Error(tr(`${doc.label} 沒有「${task}」這項任務。`));
    const k = Math.round((JH.parseYmd(day) - JH.parseYmd(start)) / 864e5);
    t.daily[k] = (+t.daily[k] || 0) + 1;
    await saveTrack(doc);
    return { week: parseInt(/\d+/.exec(doc.label)?.[0], 10) || 0, value: t.daily[k] };
  }

  // ── 匯入每週紀錄
  const TI = { files: [], items: [] };
  async function xlsxRows(file) {
    await loadScript("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js");
    const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: "array", cellDates: true });
    return wb.SheetNames.map((n) => {
      const ws = wb.Sheets[n];
      for (const k in ws) { const c = ws[k]; if (c && c.t === "d" && c.v instanceof Date && !isNaN(c.v)) { c.v = `${c.v.getMonth() + 1}/${c.v.getDate()}`; c.t = "s"; delete c.w; } }
      return XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "" });
    });
  }
  const csvRows = (t) => String(t).replace(/\r/g, "").split("\n").map((l) => (l.includes("\t") ? l.split("\t") : l.split(",")));
  async function trackImportParse() {
    const st = $("ti-status");
    const found = [];
    let leftover = "";
    const images = [];
    for (const f of TI.files) {
      st.textContent = `讀取 ${f.name}…`;
      try {
        if (/\.(xlsx|xlsm|xls|ods)$/i.test(f.name)) { for (const rows of await xlsxRows(f)) found.push(...JH.parseTracker(rows)); }
        else if (/\.(csv|tsv)$/i.test(f.name)) found.push(...JH.parseTracker(csvRows(await f.text())));
        else if (isImg(f)) images.push(f);
        else if (/\.jsonl$/i.test(f.name)) leftover += "\n" + parseJsonl(await f.text(), f.name).map((c) => c.msgs.join("\n")).join("\n\n").slice(-60000);
        else if (/\.json$/i.test(f.name)) leftover += "\n" + parseExport(await f.text()).map((c) => c.msgs.join("\n")).join("\n\n").slice(-60000);
        else { const t = await fileToText(f); const w = JH.parseTracker(csvRows(t)); w.length ? found.push(...w) : (leftover += `\n<檔案 ${f.name}>\n${t.slice(0, 40000)}`); }
      } catch (e) { st.textContent = `${f.name} 讀不了${e?.message ? "：" + e.message : ""}`; }
    }
    const pasted = $("ti-text").value;
    if (pasted.trim()) { const w = JH.parseTracker(JH.tsvRows(pasted)); w.length ? found.push(...w) : (leftover += `\n${pasted}`); }
    let docs = found.map(JH.weekToDoc);
    // 看不出表格格式的（截圖、對話、空白分隔的文字）交給 Claude
    if ((leftover.trim() || images.length) && S.sample) {
      st.textContent = "Claude 正在整理…";
      const lim = images.length ? await S.sample.limits?.().catch(() => null) : null;
      const imgs = lim?.images ? images.slice(0, 4) : [];
      const r = await S.sample.json(`把下面的每週求職追蹤紀錄整理成 JSON。今天是 ${JH.today()}。
每一週：label（例「第 9 週」）、start（那週週一的日期 YYYY-MM-DD；只有月/日就推算年份，不會超過今天太多）、tasks（每項任務：task 名稱、target 這週目標次數、daily 週一到週日每天完成次數，共 7 個數字，空白是 0）、note（備註，沒有就空字串）。
「本週合計」列不是任務。只整理有的資料，不要編造。
${imgs.length ? `另外附上 ${imgs.length} 張截圖。` : ""}
<紀錄>
${leftover.slice(0, 90000)}
</紀錄>
只回 JSON：{"weeks":[{"label":"","start":"","note":"","tasks":[{"task":"","target":0,"daily":[0,0,0,0,0,0,0]}]}]}`, { effort: "medium", ...(imgs.length ? { images: imgs } : {}) });
      for (const w of r?.weeks || []) if (/^\d{4}-\d{2}-\d{2}$/.test(w?.start || "")) docs.push({ start: JH.mondayOf(w.start), label: String(w.label || "").slice(0, 20), note: String(w.note || "").slice(0, 2000), tasks: (w.tasks || []).map(JH.cleanTrackTask).filter((t) => t.task) });
    }
    const byStart = new Map();
    for (const d of docs) if (d.tasks.length) byStart.set(d.start, d);
    return [...byStart.values()].sort((a, b) => a.start.localeCompare(b.start));
  }
  function showTrackImport(docs) {
    TI.items = docs;
    if (!docs.length) return ($("ti-status").textContent = "沒有找到「第 N 週／任務／日期」格式的紀錄。從 Excel 複製時，請從「第 N 週」那一列選到「本週合計」。");
    $("ti-list").innerHTML = docs.map((d, i) => {
      const [w] = JH.trackerWeeks([d]);
      return `<li class="gm-item"><input type="checkbox" checked data-tiw="${i}" aria-label="匯入 ${esc(d.label || d.start)}"><span class="li-main"><b>${esc(d.label || "")} ${JH.mmdd(w.start)}–${JH.mmdd(w.end)}</b><small>${d.tasks.length} 項任務・完成 ${w.done}/${w.planned}（${pct(w.rate)}）${trackDoc(d.start) ? "・已有這一週，會覆蓋" : ""}</small></span></li>`;
    }).join("");
    $("ti-results").classList.remove("hidden");
    $("ti-status").textContent = `找到 ${docs.length} 週，確認後按「匯入」。`;
  }
  function renderTiChips() {
    $("ti-chips").innerHTML = TI.files.map((f, i) => `<span class="chip">${isImg(f) ? "🖼" : fileIcon(f.type, f.name)}<span>${esc(f.name)}</span><button type="button" data-tichip="${i}" aria-label="移除 ${esc(f.name)}">×</button></span>`).join("");
  }


  // 面試復盤：匯入以前的面試紀錄
  const RI = { files: [], items: [] };
  function renderRiChips() {
    $("ri-chips").innerHTML = RI.files.map((f, i) => `<span class="chip">${isImg(f) ? "🖼" : fileIcon(f.type, f.name)}<span>${esc(f.name)}</span><button type="button" data-richip="${i}" aria-label="移除 ${esc(f.name)}">×</button></span>`).join("");
  }
  async function retroImport() {
    const st = $("ri-status");
    if (!S.sample) return (st.textContent = "這個畫面不能使用 Claude。");
    let text = $("ri-text").value.trim();
    if (!text && !RI.files.length) return (st.textContent = "先選檔案或貼上面試筆記。");
    const kws = $("ri-kw").value.split(/[,，、\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
    const images = [];
    const lim = RI.files.some(isImg) ? await S.sample.limits?.().catch(() => null) : null;
    for (const f of RI.files) {
      st.textContent = `讀取 ${f.name}…`;
      try {
        if (isImg(f)) { if (lim?.images && images.length < 4) images.push(f); continue; }
        let raw;
        if (/\.jsonl?$/i.test(f.name)) {
          const convs = /\.jsonl$/i.test(f.name) ? parseJsonl(await f.text(), f.name) : parseExport(await f.text());
          raw = convs.map((c) => ({ c, t: c.msgs.join("\n") })).filter(({ c, t }) => !kws.length || kws.some((k) => (c.name + t).toLowerCase().includes(k))).map(({ c, t }) => `<對話 ${c.name} ${c.date}>\n${t.slice(0, 50000)}`).join("\n\n");
        } else raw = await fileToText(f);
        if (raw) text += `\n\n<檔案 ${f.name}>\n${raw.slice(0, 60000)}\n</檔案>`;
      } catch (e) { st.textContent = `${f.name} 讀不了${e?.message ? "：" + e.message : ""}`; }
    }
    const btn = $("ri-go");
    btn.disabled = true;
    $("ri-results").classList.add("hidden");
    const chunks = [];
    for (let i = 0; i < text.length; i += 80000) chunks.push(text.slice(i, i + 80000));
    if (!chunks.length) chunks.push("");
    RI.items = [];
    try {
      const have = S.retros.map((r) => `${r.company} ${r.round || ""} ${r.date || ""}`).join("；");
      for (const [i, chunk] of chunks.entries()) {
        st.textContent = chunks.length > 1 ? `Claude 正在整理第 ${i + 1} / ${chunks.length} 段…` : "Claude 正在整理…";
        RI.items.push(...(await routeToActions(`以下是求職者以前的面試紀錄（筆記、逐字稿、文件或和 Claude 的對話）。主要任務：每一場面試整理成一筆 retro，題目寫成面試官問的樣子，回答保留他自己講的重點和例子；對話裡 Claude 給的建議答案不要當成他的回答，可以放進那題的 note（標明「建議」）。面試進度如果看得出來（第幾關、結果），另外加一筆 app。其他類型的事不用收。
已經有的復盤（不要重複）：${have || "（沒有）"}
${chunk}`, { images: i === 0 ? images : [], source: "以前的面試紀錄" })).filter((a) => a.type === "retro" || a.type === "app"));
      }
      if (!RI.items.length) return (st.textContent = "沒有找到面試紀錄。");
      renderActions($("ri-list"), RI.items, "ri");
      $("ri-results").classList.remove("hidden");
      st.textContent = `找到 ${RI.items.filter((a) => a.type === "retro").length} 場面試${RI.items.some((a) => a.type === "app") ? `、${RI.items.filter((a) => a.type === "app").length} 筆面試進度` : ""}，確認後按「匯入」。`;
    } catch (e) {
      st.textContent = sampleErr(e);
    } finally {
      btn.disabled = false;
    }
  }


  // Claude 模型（我的檔案最上面）：改了就存
  const TIER_NAME = { complex: "最強", default: "標準", quick: "快速" };
  function renderModelCard() {
    if (!document.activeElement?.closest?.("#md-card")) {
      $("st-tier").value = S.settings.modelTier || "";
      const m = S.settings.model || "";
      const known = [...$("st-model-pick").options].some((o) => o.value === m && m !== "custom");
      $("st-model-pick").value = known ? m : "custom";
      $("st-model").value = known ? "" : m;
      $("st-model").classList.toggle("hidden", known);
    }
    const cur = S.settings.model ? `指定 ${S.settings.model}` : S.settings.modelTier ? TIER_NAME[S.settings.modelTier] : "自動";
    $("st-model-status").textContent = `目前：${cur}。` + (S.modelApplied ? `最近一次實際使用的模型：${S.modelApplied}。` : "");
    $("pf-tier").options[0].textContent = `用上面設定的模型（${cur}）`;
  }
  async function saveModel() {
    if (!S.settingsLoaded) return ($("st-model-status").textContent = "還在載入，請稍等再改一次。");
    const pick = $("st-model-pick").value;
    $("st-model").classList.toggle("hidden", pick !== "custom");
    if (pick === "custom" && !$("st-model").value.trim()) return $("st-model").focus();
    const id = pick === "custom" ? $("st-model").value.trim() : pick;
    if (id && !/^[a-z0-9.-]{3,60}$/i.test(id)) return ($("st-model-status").textContent = "模型 ID 只能有英文、數字、點和連字號，例：claude-sonnet-5-6。");
    S.settings = { ...S.settings, modelTier: $("st-tier").value, model: id, updatedAt: new Date().toISOString() };
    try { await S.db.doc("config/settings").set(S.settings); renderModelCard(); $("st-model-status").textContent += "已儲存。之後的分析都會用這個模型；以前的結果要更新，可以用下面的「重新分析」。"; $("ra-box").open = true; }
    catch { $("st-model-status").textContent = "儲存失敗，請再試一次。"; }
  }


  // 換模型後重新分析：求職檔案摘要、職缺評分、職缺分析、公司研究、面試題庫
  const RA = { stop: false, running: false };
  function raItems() {
    const jobs = S.jobs.filter((j) => j.status !== "dismissed").length;
    return [
      ["profile", "求職檔案摘要", S.settings.profile ? 1 : 0, true, "1 次"],
      ["scores", "職缺評分", Math.min(jobs, 300), true, `每 30 個職缺 1 次，約 ${Math.ceil(Math.min(jobs, 300) / 30)} 次`],
      ["fits", "職缺分析", Object.keys(S.fits).length, true, "每個 1 次；已經找過的職缺描述會沿用，不重新上網"],
      ["briefs", "公司研究", Object.keys(S.briefs).length, false, "每家都會重新上網查，最花額度"],
      ["preps", "面試題庫", Object.keys(S.preps).length, false, "每份都會重新上網查；會取代原本整理的題目"],
    ];
  }
  function renderReanalyze() {
    if (RA.running) return;
    const prev = new Map([...document.querySelectorAll("[data-ra]:not(:disabled)")].map((c) => [c.dataset.ra, c.checked]));
    $("ra-opts").innerHTML = raItems().map(([k, l, n, def, cost]) => `<label class="row" style="gap:8px;flex-wrap:nowrap;align-items:flex-start;cursor:pointer"><input type="checkbox" data-ra="${k}" ${n ? "" : "disabled"} ${n && (prev.has(k) ? prev.get(k) : def) ? "checked" : ""} style="width:20px;height:20px;min-height:0;flex:none;margin:2px 0 0;padding:0;accent-color:var(--orange)"><span><b>${l}</b>（${n} ${k === "profile" ? "份" : "筆"}）<small class="cap" style="display:block;margin:0">${cost}</small></span></label>`).join("");
  }
  async function reanalyzeAll() {
    const st = $("ra-status");
    if (!S.sample) return (st.textContent = "這個畫面不能使用 Claude。");
    const picks = new Set([...document.querySelectorAll("[data-ra]:checked")].map((c) => c.dataset.ra));
    if (!picks.size) return (st.textContent = "先勾選要重新分析的項目。");
    RA.running = true; RA.stop = false;
    $("ra-go").disabled = true; $("ra-stop").classList.remove("hidden");
    const done = [];
    const step = (t) => (st.textContent = `${t}（模型：${S.settings.model || TIER_NAME[S.settings.modelTier] || "自動"}）`);
    try {
      if (picks.has("profile") && !RA.stop) { step("重新整理求職檔案摘要…"); await generateProfile(); done.push("求職檔案摘要"); }
      if (picks.has("scores") && !RA.stop) { step("重新替職缺評分…"); await scoreJobs(true); done.push("職缺評分"); }
      if (picks.has("fits")) {
        const keys = Object.keys(S.fits);
        let n = 0;
        for (const key of keys) {
          if (RA.stop) break;
          const f = S.fits[key];
          step(`職缺分析 ${n + 1} / ${keys.length}：${f.company}・${f.title || ""}`);
          JB2.open = key;
          JB2.extra = { company: f.company, title: f.title || "", url: f.url || "", jd: f.jd || "" };
          await analyzeFit();
          n++;
        }
        if (n) done.push(`職缺分析 ${n} 筆`);
      }
      if (picks.has("briefs")) {
        const list = Object.values(S.briefs);
        let n = 0;
        for (const b of list) {
          if (RA.stop) break;
          step(`公司研究 ${n + 1} / ${list.length}：${b.company}`);
          openCompany(b.company || "", b.role || "");
          await researchCompany();
          n++;
        }
        if (n) done.push(`公司研究 ${n} 家`);
      }
      if (picks.has("preps")) {
        const list = Object.values(S.preps);
        let n = 0;
        for (const p of list) {
          if (RA.stop) break;
          step(`面試題庫 ${n + 1} / ${list.length}：${p.company}`);
          openCompany(p.company || "", p.role || "", p.stage || "");
          await researchInterview();
          n++;
        }
        if (n) done.push(`面試題庫 ${n} 份`);
      }
      st.textContent = `${RA.stop ? "已停止。" : "完成。"}${done.length ? "重新分析了：" + done.join("、") + "。" : ""}`;
    } catch (e) {
      st.textContent = `中斷了：${e?.code ? sampleErr(e) : e?.message || "請再試一次"}。${done.length ? "已完成：" + done.join("、") + "。" : ""}`;
    } finally {
      RA.running = false;
      $("ra-go").disabled = false; $("ra-stop").classList.add("hidden");
      JB2.open = ""; JB2.extra = null; $("fit-card").classList.add("hidden");
      renderReanalyze();
    }
  }

  // ───────── 全部重畫 ─────────
  function renderAll() {
    try { renderOverview(); renderToday(); renderOnboard(); } catch (e) { console.error(e); }
    try { renderTracker(); } catch (e) { console.error(e); }
    try { renderModelCard(); renderReanalyze(); } catch (e) { console.error(e); }
    try { renderSkills(); } catch (e) { console.error(e); }
    try { if (!P2.rows.length && !P2.dirty) renderPlanRows(); else renderPlanTotals(); } catch (e) { console.error(e); }
    try { renderJobs(); } catch (e) { console.error(e); }
    try { renderPipeline(); } catch (e) { console.error(e); }
    try { renderRetro(); } catch (e) { console.error(e); }
    try { renderLeetcode(); } catch (e) { console.error(e); }
    try { if (!document.activeElement?.closest?.("#wn-list")) renderWins(); } catch (e) { console.error(e); }
    try { renderCompany(); } catch (e) { console.error(e); }
    try { if (!document.activeElement?.closest?.("#jd-form")) renderBoard(); } catch (e) { console.error(e); }
    try { if (P.phase === "setup") renderPracticeSetup(); } catch (e) { console.error(e); }
  }

  // ───────── AI 指示（Skills）編輯 ─────────
  const SKILL_INFO = {
    "mock-interviewer": ["模擬演練：面試官", "這場的設定（公司、職缺、語言、面試官角色、嚴苛程度、重點）、你的檔案、指定題目、真的被問過的題目、題庫與公司簡報。面試官角色和嚴苛程度的清單請保留「- **標籤**（代碼）：說明」的格式，代碼要跟選單一樣（hr、hm、eng、xfn、exec、bar；friendly、normal、strict、stress）。"],
    "interview-coach": ["模擬演練：教練回饋", "你的檔案、這場的設定、公司簡報、逐字稿，以及回饋要填的 JSON 欄位格式。"],
    "interview-retro": ["重要面談復盤：逐題回饋與補評分", "這場面談的資料、你的檔案、這家公司的面試方向，以及 JSON 欄位格式。"],
    "job-fit": ["職缺與公司：看分析", "職缺描述、你的檔案，以及 JSON 欄位格式。"],
    "job-scoring": ["職缺與公司：新職缺評分", "你的檔案、職缺清單，以及 JSON 欄位格式。"],
    "company-research": ["職缺與公司：認識這家公司", "今天日期、公司和職缺名稱。這項會上網搜尋，所以不會附上你的履歷或個人資料。"],
    "interview-prep": ["職缺與公司：面試題庫", "今天日期、公司、職缺、關卡和公司簡報。這項會上網搜尋，所以不會附上你的履歷或個人資料。"],
    "weekly-review": ["總覽：本週檢討", "今天日期、你的檔案、最近四週完成度、排定的事、投遞紀錄和模擬面試成績。"],
    "weekly-plan": ["每週目標：設計或調整每週計畫", "這次是重新設計還是調整、每週時數、重點、你的檔案和完成狀況，以及 JSON 欄位格式。"],
    "profile-summary": ["我的檔案：請 Claude 整理", "你的求職目標和履歷。"],
    "leetcode-recommend": ["技能練習：推薦今天的題目", "題數、重點題型、難度、你的目標、題型掌握度、寫過和推薦過的題目，以及 JSON 欄位格式。"],
    "leetcode-review": ["技能練習：檢查解法", "題目、你的結果、程式碼，以及 JSON 欄位格式。"],
    "win-story": ["工作戰績：整理成 STAR", "分類清單、你的求職目標、這筆紀錄和附件，以及 JSON 欄位格式。"],
    "resume-highlights": ["工作戰績：整理成履歷亮點", "你的求職目標和戰績清單。"],
  };
  const SK = { cur: "", dirty: false, sig: "" };
  function renderSkills() {
    const names = Object.keys(SKILL_INFO).filter((n) => SKILL_DEFAULTS[n]);
    if (!names.length) return;
    if (!SK.cur) SK.cur = names[0];
    const sig = I18N.lang + names.map((n) => n + (S.skills[skKey(n)]?.md ? "*" : "")).join("|");
    if (sig !== SK.sig) {
      SK.sig = sig;
      $("sk-pick").innerHTML = names.map((n) => `<option value="${n}" ${n === SK.cur ? "selected" : ""}>${esc(JH.parseSkill(skDefault(n)).title)}｜${esc(tr(SKILL_INFO[n][0]))}${S.skills[skKey(n)]?.md ? tr("（已自訂）") : ""}</option>`).join("");
    }
    const custom = !!S.skills[skKey(SK.cur)]?.md;
    $("sk-state").textContent = custom ? "已自訂" : "預設（SKILL.md）";
    $("sk-state").className = `pill ${custom ? "ok" : "mute"}`;
    $("sk-desc").textContent = `用在：${SKILL_INFO[SK.cur][0]}。${JH.parseSkill(skillMd(SK.cur)).description}`;
    $("sk-locked").textContent = SKILL_INFO[SK.cur][1];
    if (!SK.dirty && document.activeElement?.id !== "sk-text") $("sk-text").value = skillMd(SK.cur);
  }
  async function saveSkill() {
    const st = $("sk-status");
    const text = $("sk-text").value.replace(/\r\n/g, "\n");
    const p = JH.parseSkill(text);
    if (!p.body) return (st.textContent = "內容是空的，沒有儲存。");
    if (p.name && p.name !== SK.cur) return (st.textContent = `最上面 name 要是 ${SK.cur}，沒有儲存。`);
    let warn = "";
    if (SK.cur === "mock-interviewer") {
      const items = JH.skillItems(p.body);
      const miss = ["hr", "hm", "eng", "xfn", "exec", "bar", "friendly", "normal", "strict", "stress"].filter((k) => !items[k]);
      if (miss.length) warn = `提醒：找不到這些角色或嚴苛程度的說明：${miss.join("、")}，選到它們時面試官只會看到名稱。`;
    }
    try {
      if (text.trim() === skDefault(SK.cur).trim()) await S.db.doc(`skills/${skKey(SK.cur)}`).delete();
      else await S.db.doc(`skills/${skKey(SK.cur)}`).set({ md: text, updatedAt: new Date().toISOString() });
      SK.dirty = false;
      st.textContent = `已儲存，下次用到就會照這份做。${warn}`;
    } catch (e) {
      st.textContent = `儲存失敗：${e?.message || e}`;
    }
  }
  async function resetSkill() {
    if (S.skills[skKey(SK.cur)]?.md && !confirm(tr("還原成預設的 SKILL.md？你改過的內容會刪掉。"))) return;
    await S.db.doc(`skills/${skKey(SK.cur)}`).delete().catch(() => {});
    SK.dirty = false;
    $("sk-text").value = skDefault(SK.cur);
    $("sk-status").textContent = "已還原成預設。";
  }
  $("sk-pick").addEventListener("change", () => {
    if (SK.dirty && !confirm(tr("這份還沒儲存，要放棄修改嗎？"))) return ($("sk-pick").value = SK.cur);
    SK.cur = $("sk-pick").value;
    SK.dirty = false;
    $("sk-status").textContent = "";
    $("sk-text").value = skillMd(SK.cur);
    renderSkills();
  });
  $("sk-text").addEventListener("input", () => { SK.dirty = true; $("sk-status").textContent = "還沒儲存"; });
  $("sk-save").addEventListener("click", saveSkill);
  $("sk-reset").addEventListener("click", resetSkill);
  $("sk-download").addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([$("sk-text").value], { type: "text/markdown" }));
    a.download = I18N.lang === "en" ? "SKILL.en.md" : "SKILL.md";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    $("sk-status").textContent = `下載的是 ${SK.cur}/SKILL.md，放進同名資料夾就能當 Claude 的 skill 用。`;
  });
  $("sk-file").addEventListener("change", async () => {
    const f = $("sk-file").files[0];
    if (!f) return;
    $("sk-text").value = (await f.text()).slice(0, 60000);
    $("sk-file").value = "";
    SK.dirty = true;
    $("sk-status").textContent = "已載入，確認內容後按「儲存」。";
  });

  // ───────── 語言切換 ─────────
  const langBtn = () => ($("lang-btn").textContent = I18N.lang === "en" ? "中文" : "EN");
  langBtn();
  $("lang-btn").addEventListener("click", async () => {
    const next = I18N.lang === "en" ? "zh" : "en";
    I18N.setLang(next);
    if (S.db && S.settingsLoaded) {
      S.settings = { ...S.settings, lang: next };
      await S.db.doc("config/settings").set(S.settings).catch(() => {});
    }
  });
  I18N.onChange(() => {
    langBtn();
    $("pr-lang").value = I18N.lang; // 模擬面試語言預設跟著介面
    if (!SK.dirty) { SK.sig = ""; if (SK.cur) $("sk-text").value = skillMd(SK.cur); }
    renderAll();
  });
  $("pr-lang").value = I18N.lang;

  // ───────── 事件 ─────────
  $("pf-stage").innerHTML = JH.STAGES.map((s) => `<option value="${s}">${s}</option>`).join("");
  $("pf-status").innerHTML = JH.STATUSES.map((s) => `<option value="${s}">${s}</option>`).join("");
  $("pl-filter").innerHTML += JH.STATUSES.map((s) => `<option value="${s}">${s}</option>`).join("");

  document.addEventListener("click", async (e) => {
    const nr = e.target.closest("[data-new-retro]");
    if (nr) {
      openRetro(null);
      $("rf-company").value = nr.dataset.newRetro;
      $("rf-role").value = nr.dataset.role || "";
      $("rf-round").value = nr.dataset.stage || "";
      return;
    }
    const t = e.target.closest("[data-open-company],[data-practice],[data-act],[data-job],[data-edit]");
    if (!t) return;
    if (t.dataset.openCompany != null) {
      openCompany(t.dataset.openCompany, t.dataset.role || "", t.dataset.stage || "");
      if (location.hash !== "#company") location.hash = "company";
      return;
    }
    if (t.dataset.practice != null) {
      $("pr-company").value = t.dataset.practice;
      $("pr-role").value = t.dataset.role || "";
      const prep = S.preps[JH.keyOf(t.dataset.practice, t.dataset.role || "")];
      if (prep?.questions?.length) $("pr-focus").value = "題庫指定題";
      jobSig = "";
      renderPracticeSetup();
      if (location.hash !== "#practice") location.hash = "practice";
      else $("pr-setup").scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (t.dataset.job) {
      t.disabled = true;
      await setJobStatus(t.closest("tr").dataset.id, t.dataset.job).catch(() => (t.disabled = false));
      return;
    }
    if (t.dataset.edit != null) {
      openEditor(S.apps.find((a) => a.id === t.closest("tr").dataset.id));
      return;
    }
    const act = t.dataset.act;
    if (act === "reload-sheet") loadTracker();
    if (act === "mark" || act === "log-practice") {
      const errEl = act === "mark" ? $("ov-tasks-err") : $("pr-logged");
      t.disabled = true;
      errEl.textContent = "";
      try {
        if (!S.settings.sheetId) throw new Error("還沒接上每週追蹤試算表，請到設定貼上連結。");
        const r = await markTask(t.dataset.task);
        if (act === "log-practice") errEl.textContent = `已在第 ${r.week} 週「${t.dataset.task}」今天那格記上 ${r.value}`;
      } catch (err) {
        errEl.textContent = err.message;
        t.disabled = false;
      }
    }
    if (act === "retry-fb") finishInterview();
    if (act === "retry-save") savePractice({ status: "done", finishedAt: new Date().toISOString() }).then(() => t.previousElementSibling?.remove(), () => {}).finally(() => t.remove());
  });

  $("rv-run").addEventListener("click", runReview);
  $("jb-gmail").addEventListener("click", readGmail);
  $("jb-score").addEventListener("click", () => scoreJobs());
  $("jb2-min").addEventListener("change", renderBoard);
  ["jb2-when", "jb2-from", "jb2-to"].forEach((id) => $(id).addEventListener("change", renderBoard));

  $("pl-add").addEventListener("click", () => openEditor(null));
  $("pl-filter").addEventListener("change", renderPipeline);
  $("pl-import").addEventListener("click", importNotes);
  $("pf-cancel").addEventListener("click", () => $("pl-form").classList.add("hidden"));
  $("pf-delete").addEventListener("click", async () => {
    const btn = $("pf-delete");
    if (btn.dataset.armed !== "1") { btn.dataset.armed = "1"; btn.textContent = "再按一次確定刪除"; return; }
    btn.dataset.armed = ""; btn.textContent = "刪除這筆";
    await S.db.doc(`apps/${S.editing}`).delete();
    $("pl-form").classList.add("hidden");
  });
  $("pl-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const a = Object.fromEntries(["company", "role", "date", "stage", "status", "next", "link", "note"].map((k) => [k, $("pf-" + k).value]));
    a.nextAt = $("pf-nextAt").value.replace("T", " ");
    if (!a.company.trim()) return ($("pf-err").textContent = "請填公司名稱");
    try {
      await saveApp(a, S.editing || undefined);
      $("pl-form").classList.add("hidden");
    } catch (err) {
      $("pf-err").textContent = err?.code === "quota_exceeded" ? "資料庫滿了，請刪掉一些舊資料。" : "儲存失敗，請再試一次。";
    }
  });


  // 職缺板
  $("jb2-tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-jtab]"); if (b) { JB2.tab = b.dataset.jtab; renderBoard(); } });
  $("jb2-q").addEventListener("input", renderBoard);
  $("jd-add-btn").addEventListener("click", () => { $("jd-form").classList.toggle("hidden"); $("jd-company").focus(); });
  $("jd-cancel").addEventListener("click", () => $("jd-form").classList.add("hidden"));
  $("jd-form").addEventListener("submit", addManualJob);
  $("jb2-list").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-jact]");
    if (!b) return;
    const r = boardRows().find((x) => x.key === b.closest("[data-jkey]").dataset.jkey);
    if (!r) return;
    if (b.dataset.jact === "fit") return openFit(r.key, null, !r.fit);
    if (b.dataset.jact === "delete") {
      if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = tr("再按一次確定刪除"); return; }
      b.disabled = true;
      return deleteBoardRow(r).catch((err) => { b.disabled = false; alert(tr(`刪除失敗：${err.message}`)); });
    }
    b.disabled = true;
    await setBoardLabel(r, b.dataset.jact).catch(() => (b.disabled = false));
  });
  $("fit-close").addEventListener("click", () => { JB2.open = ""; $("fit-card").classList.add("hidden"); });
  $("fit-actions").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-fit]");
    if (!b) return;
    const r = currentFitRow();
    if (!r) return;
    const act = b.dataset.fit;
    if (act === "run") return analyzeFit();
    if (act === "company") { openCompany(r.company, r.title || ""); return $("co-title").scrollIntoView({ behavior: "smooth" }); }
    b.disabled = true;
    try { await setBoardLabel(r, act); $("fit-status").textContent = act === "applied" ? "已標成已投遞，也加進機會追蹤了。" : "已標成可投遞。"; } catch { b.disabled = false; }
  });

  // 職缺與公司研究：匯入以前的分析
  $("ci-file").addEventListener("change", (e) => { ciFiles(e.target.files); e.target.value = ""; });
  $("ci-q").addEventListener("input", renderCiConvs);
  $("ci-conv-list").addEventListener("change", (e) => { const c = e.target.closest("[data-ciconv]"); if (!c) return; c.checked ? CI.picked.add(+c.dataset.ciconv) : CI.picked.delete(+c.dataset.ciconv); $("ci-status").textContent = `已選 ${CI.picked.size} 段對話。`; });
  $("ci-all").addEventListener("click", () => { const q = $("ci-q").value.trim().toLowerCase(); CI.convs.filter((c) => !q || c.search.includes(q)).slice(0, 200).forEach((c) => CI.picked.add(c.i)); renderCiConvs(); $("ci-status").textContent = `已選 ${CI.picked.size} 段對話。`; });
  $("ci-go").addEventListener("click", ciFind);
  $("ci-link-copy").addEventListener("click", () => {
    const links = shareLinks($("ci-links").value);
    if (!links.length) return ($("ci-link-status").textContent = "沒看到 https://claude.ai/share/… 的連結。");
    navigator.clipboard?.writeText(shareImportPrompt(links)).then(() => ($("ci-link-status").textContent = `已複製 ${links.length} 個連結的指令。到 Chrome 的 Claude 貼上執行，讀完會自動出現在下面。`)).catch(() => ($("ci-link-status").textContent = "沒辦法自動複製。"));
  });
  $("ci-save").addEventListener("click", () => ciSave().catch(() => ($("ci-status").textContent = "匯入失敗，請再試一次。")));
  $("ci-cancel").addEventListener("click", () => { CI.items = []; $("ci-results").classList.add("hidden"); $("ci-status").textContent = ""; });
  $("co-form").addEventListener("submit", (e) => { e.preventDefault(); openCompany($("co-name").value, $("co-role").value, $("co-stage").value); });
  $("co-research").addEventListener("click", researchCompany);
  $("co-prep").addEventListener("click", researchInterview);
  $("co-research-stop").addEventListener("click", () => running.research?.abort());
  $("co-prep-stop").addEventListener("click", () => running.prep?.abort());

  for (const id of ["pr-company", "pr-role", "pr-focus"]) $(id).addEventListener("change", () => { if (id !== "pr-focus") $("pr-job").value = ""; renderPracticeSetup(); });
  $("pr-start").addEventListener("click", startInterview);
  $("pr-finish").addEventListener("click", finishInterview);
  $("pr-pause").addEventListener("click", pauseInterview);
  $("pr-interim").addEventListener("click", analyzeSoFar);
  $("pr-past-analyze").addEventListener("click", () => analyzePast($("pr-past").dataset.id));
  $("pr-past-resume").addEventListener("click", () => resumePractice($("pr-past").dataset.id));
  $("pr-past-del").addEventListener("click", async () => {
    const id = $("pr-past").dataset.id;
    if (!id || !confirm(tr("刪除這場練習紀錄？"))) return;
    await S.db.doc(`practice/${id}`).delete().catch(() => {});
    $("pr-past").classList.add("hidden");
  });
  $("pr-again").addEventListener("click", () => { P.phase = "setup"; P.id = ""; $("pr-session").classList.add("hidden"); $("pr-setup").classList.remove("hidden"); renderPracticeSetup(); });
  $("pr-mic").addEventListener("click", micClick);
  $("pr-skip").addEventListener("click", () => { S.tts?.stop?.(); P.speaking = false; refreshControls(); });
  $("pr-typed").addEventListener("keydown", (e) => {
    const v = e.target.value.trim();
    if (e.key === "Enter" && !e.isComposing && v) { e.target.value = ""; submitAnswer(v); }
  });

  $("st-form").addEventListener("submit", saveSettings);
  $("pii-save").addEventListener("click", () => savePii().catch(() => ($("pii-status").textContent = "儲存失敗，請再試一次。")));
  $("pii-suggest").addEventListener("click", suggestPii);
  for (const id of ["pii-try", "pii-names", "pii-terms"]) $(id).addEventListener("input", piiTry);


  // 面試復盤
  $("rt-new").addEventListener("click", () => openRetro(null));
  $("rt-list").addEventListener("click", (e) => {
    const b = e.target.closest("[data-retro]");
    if (b) openRetro(S.retros.find((r) => r.id === b.dataset.retro));
  });
  $("rt-close").addEventListener("click", () => $("rt-form").classList.add("hidden"));
  $("rf-addq").addEventListener("click", () => {
    collectRetro();
    R.data.questions.push(blankQ());
    renderQuestions();
    $("rf-qs").querySelector(".qcard:last-child input")?.focus();
  });
  $("rf-qs").addEventListener("input", (e) => {
    const f = e.target.dataset.f;
    const i = +e.target.closest("[data-q]")?.dataset.q;
    if (f && Number.isInteger(i)) { R.data.questions[i][f] = e.target.value; R.dirty = true; }
  });
  $("rf-qs").addEventListener("change", (e) => {
    const f = e.target.dataset.f;
    const i = +e.target.closest("[data-q]")?.dataset.q;
    if (f && Number.isInteger(i)) R.data.questions[i][f] = e.target.value;
  });
  $("rf-qs").addEventListener("click", (e) => {
    const card = e.target.closest("[data-q]");
    if (!card) return;
    const i = +card.dataset.q;
    const rb = e.target.closest("[data-rate]");
    if (rb) {
      const v = +rb.dataset.rate;
      R.data.questions[i].rating = R.data.questions[i].rating === v ? 0 : v;
      card.querySelectorAll("[data-rate]").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.rate === R.data.questions[i].rating)));
      R.dirty = true;
    }
    if (e.target.closest("[data-delq]")) {
      collectRetro();
      R.data.questions.splice(i, 1);
      if (R.data.review) R.data.review = { ...R.data.review, answers: R.data.review.answers.filter((a) => a.index !== i).map((a) => ({ ...a, index: a.index > i ? a.index - 1 : a.index })) };
      if (!R.data.questions.length) R.data.questions.push(blankQ());
      renderQuestions();
    }
  });
  $("rt-form").addEventListener("submit", saveRetro);
  $("rf-review").addEventListener("click", reviewRetro);
  $("rf-tobank").addEventListener("click", retroToBank);
  $("rf-practice").addEventListener("click", () => {
    const d = collectRetro();
    $("pr-company").value = d.company;
    $("pr-role").value = d.role;
    $("pr-focus").value = "題庫指定題";
    renderPracticeSetup();
  });
  $("rf-delete").addEventListener("click", async () => {
    const b = $("rf-delete");
    if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "再按一次確定刪除"; return; }
    b.dataset.armed = ""; b.textContent = "刪除";
    await S.db.doc(`retros/${R.id}`).delete().catch(() => {});
    $("rt-form").classList.add("hidden");
  });


  // 模擬面試：選職缺、看各職缺紀錄
  $("pr-job").addEventListener("change", () => {
    const o = jobOptions()[+$("pr-job").value];
    $("pr-company").value = o?.company || "";
    $("pr-role").value = o?.role || "";
    renderPracticeSetup();
  });
  $("pr-jobs").addEventListener("click", (e) => {
    if (e.target.closest("[data-practice]")) return;
    const c = e.target.closest("[data-prjob]");
    if (!c) return;
    prFilter = prFilter === c.dataset.prjob ? "" : c.dataset.prjob;
    renderPracticeProgress();
  });
  $("pr-hist-all").addEventListener("click", () => { prFilter = ""; renderPracticeProgress(); });
  $("pr-hist").addEventListener("click", (e) => { const r = e.target.closest("[data-past]"); if (r) showPast(r.dataset.past); });
  $("pr-past-close").addEventListener("click", () => $("pr-past").classList.add("hidden"));


  // 我的求職檔案
  $("rs-file").addEventListener("change", (e) => handleResumeFile(e.target.files?.[0]));
  for (const t of ["dragenter", "dragover"]) $("rs-drop").addEventListener(t, (e) => { e.preventDefault(); $("rs-drop").classList.add("over"); });
  for (const t of ["dragleave", "drop"]) $("rs-drop").addEventListener(t, () => $("rs-drop").classList.remove("over"));
  $("rs-drop").addEventListener("drop", (e) => { e.preventDefault(); handleResumeFile(e.dataTransfer?.files?.[0]); });
  $("rs-save").addEventListener("click", async () => {
    const t = $("rs-text").value.trim();
    if (t.length < 50) return ($("rs-status").textContent = "履歷內容太短了。");
    await saveResume(t);
    $("rs-status").textContent = "履歷文字已儲存。";
  });
  $("tg-form").addEventListener("submit", saveTarget);
  $("pf-gen").addEventListener("click", generateProfile);
  $("st-tier").addEventListener("change", saveModel);
  $("ra-go").addEventListener("click", reanalyzeAll);
  $("rt-autoscore").addEventListener("click", autoScoreRetros);
  $("ra-stop").addEventListener("click", () => { RA.stop = true; $("ra-status").textContent = "跑完目前這一筆就停…"; for (const k of ["research", "prep"]) running[k]?.abort?.(); });
  $("st-model").addEventListener("change", saveModel);
  $("st-model-pick").addEventListener("change", saveModel);
  $("pf-save").addEventListener("click", () => saveProfileText().catch(() => ($("pf-save-status").textContent = "儲存失敗，請再試一次。")));
  // Gmail 進度
  setGmRange(14);
  document.querySelectorAll("[data-gmrange]").forEach((b) => b.addEventListener("click", () => setGmRange(+b.dataset.gmrange)));
  $("gm-run").addEventListener("click", gmailSync);
  $("gm-apply").addEventListener("click", applyGm);
  $("gm-cancel").addEventListener("click", () => { GM.items = []; $("gm-results").classList.add("hidden"); $("gm-status").textContent = ""; });


  // 復盤：用說的
  micFor($("vt-mic"), $("vt-talk"), $("vt-status"));
  $("vt-go").addEventListener("click", organizeTalk);
  // LeetCode
  $("lc-recommend").addEventListener("click", recommendLc);
  $("lc-focus").insertAdjacentHTML("beforeend", JH.LC_TOPICS.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join(""));
  $("lc-add").addEventListener("click", () => openLcForm(""));
  $("lf-delete").addEventListener("click", async () => {
    const f = $("lc-form"), slug = f.dataset.edit, idx = +f.dataset.idx;
    const p = S.lc.find((x) => x.slug === slug);
    if (!p?.attempts?.[idx]) return;
    const last = p.attempts.length === 1;
    if (!confirm(tr(last ? "這是這題唯一的紀錄，刪掉後整題會從列表移除。確定？" : "刪除這次紀錄？"))) return;
    try {
      await lcWrite(slug, p, p.attempts.filter((_, i) => i !== idx), {});
      if (last) lcOpen = "";
      f.classList.add("hidden");
    } catch (err) { $("lf-status-msg").textContent = `刪除失敗：${err.message}`; }
  });
  $("lc-close").addEventListener("click", () => $("lc-form").classList.add("hidden"));
  $("lc-form").addEventListener("submit", saveLc);
  $("lc-sync-copy").addEventListener("click", async () => {
    const u = $("lc-user").value.trim();
    if (!u) return ($("lc-sync-status").textContent = "先填你的 LeetCode 帳號。");
    if (u !== S.settings.lcUser && S.settingsLoaded) { S.settings = { ...S.settings, lcUser: u }; await S.db.doc("config/settings").set({ ...S.settings, updatedAt: new Date().toISOString() }); }
    navigator.clipboard?.writeText(lcSyncPrompt()).then(() => ($("lc-sync-status").textContent = "已複製。到 Chrome 的 Claude 側邊欄貼上執行，寫完的題目會自動出現在這裡。")).catch(() => ($("lc-sync-status").textContent = "沒辦法自動複製。"));
  });
  document.querySelector('section[data-view="leetcode"]').addEventListener("click", (e) => {
    const rv = e.target.closest("[data-lcreview]");
    if (rv) { e.stopPropagation(); rv.disabled = true; return reviewAttempt(lcOpen, +rv.dataset.lcreview, rv); }
    if (e.target.closest("details, pre")) return;
    const lg = e.target.closest("[data-lclog]");
    if (lg) { e.stopPropagation(); return openLcForm(lg.dataset.lclog); }
    const ed = e.target.closest("[data-lcedit]");
    if (ed) { e.stopPropagation(); return openLcForm(lcOpen, +ed.dataset.lcedit); }
    const del = e.target.closest("[data-lcdel]");
    if (del) {
      e.stopPropagation();
      const p = S.lc.find((x) => x.slug === del.dataset.lcdel);
      if (!p || !confirm(tr(`刪除「${p.title || lcTitle(p.slug)}」和它的 ${(p.attempts || []).length} 次紀錄？`))) return;
      lcOpen = "";
      return S.db.doc(`leetcode/lc-${p.slug}`).delete().catch((err) => alert(tr(`刪除失敗：${err.message}`)));
    }
    if (e.target.closest("a")) return;
    const r = e.target.closest("[data-lcrow]");
    if (r) { lcOpen = lcOpen === r.dataset.lcrow ? "" : r.dataset.lcrow; renderLeetcode(); }
  });
  // 工作戰績
  $("wn-date").value = JH.today();
  micFor($("wn-mic"), $("wn-raw"), $("wn-status"));
  $("wn-quick").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.submitter;
    if (btn) btn.disabled = true;
    const files = WN.files.slice();
    const ok = await addWin($("wn-raw").value, $("wn-date").value, $("wn-cat").value, $("wn-auto").checked, $("wn-status"), files);
    if (btn) btn.disabled = false;
    if (ok) { $("wn-raw").value = ""; WN.files = []; renderChips(); }
  });
  $("ov-win").addEventListener("submit", (e) => {
    e.preventDefault();
    const t = $("ov-win-text").value.trim();
    $("ov-win-text").value = "";
    openAi(t);
  });
  $("wn-file").addEventListener("change", (e) => { queueFiles(e.target.files); e.target.value = ""; });
  $("wn-chips").addEventListener("click", (e) => { const b = e.target.closest("[data-chip]"); if (b) { WN.files.splice(+b.dataset.chip, 1); renderChips(); } });
  for (const t of ["dragenter", "dragover"]) $("wn-quick").addEventListener(t, (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); $("wn-quick").classList.add("over"); } });
  for (const t of ["dragleave", "drop"]) $("wn-quick").addEventListener(t, () => $("wn-quick").classList.remove("over"));
  $("wn-quick").addEventListener("drop", (e) => { if (e.dataTransfer?.files?.length) { e.preventDefault(); queueFiles(e.dataTransfer.files); } });
  let attTarget = null;
  $("wn-addfile").addEventListener("change", async (e) => {
    const files = [...(e.target.files || [])].filter((f) => f.size <= 32 * 1024 * 1024).slice(0, 8);
    e.target.value = "";
    if (attTarget) await addFilesToWin(attTarget.id, files, attTarget.msg);
  });

  $("wn-extract").addEventListener("click", winsFromFiles);
  $("wn-rcancel").addEventListener("click", () => { WX.items = []; $("wn-results").classList.add("hidden"); $("wn-status").textContent = ""; });
  $("wn-rsave").addEventListener("click", async () => {
    const picks = [...document.querySelectorAll("[data-wx]:checked")].map((c) => WX.items[+c.dataset.wx]);
    if (!picks.length) return;
    $("wn-rsave").disabled = true;
    const n = await applyActions(picks, $("wn-status"), WN.files.slice());
    $("wn-rsave").disabled = false;
    WX.items = [];
    $("wn-results").classList.add("hidden");
    if (n) { WN.files = []; renderChips(); $("wn-raw").value = ""; }
  });
  $("wn-q").addEventListener("input", renderWins);
  $("wn-filter").addEventListener("change", renderWins);
  $("wn-resume").addEventListener("click", winsToResume);
  $("wn-list").addEventListener("toggle", (e) => { const d = e.target.closest?.("[data-win]"); if (d) winOpen = d.open ? d.dataset.win : winOpen === d.dataset.win ? "" : winOpen; }, true);
  $("wn-list").addEventListener("click", async (e) => {
    const d = e.target.closest("[data-win]");
    if (!d) return;
    const msg = d.querySelector("[data-winmsg]");
    if (e.target.closest("[data-attadd]")) { attTarget = { id: d.dataset.win, msg }; return $("wn-addfile").click(); }
    const ad = e.target.closest("[data-attdel]");
    if (ad) { e.preventDefault(); return removeAttachment(d.dataset.win, +ad.dataset.attdel).catch(() => (msg.textContent = "移除失敗。")); }
    if (e.target.closest("[data-winorg]")) {
      const extra = d.querySelector("[data-winadd]").value.trim();
      e.target.disabled = true;
      await organizeWin(d.dataset.win, extra, msg);
      e.target.disabled = false;
    }
    if (e.target.closest("[data-windel]")) {
      const b = e.target.closest("[data-windel]");
      if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "再按一次確定刪除"; return; }
      const w = S.wins.find((x) => x.id === d.dataset.win);
      await S.db.doc(`wins/${d.dataset.win}`).delete().then(() => { for (const a of w?.attachments || []) if (a.id && S.assets) S.assets.delete(a.id).catch(() => {}); }).catch(() => (msg.textContent = "刪除失敗。"));
    }
  });


  // 從 Claude 對話匯入
  $("im-prompt").textContent = IM_PROMPT;
  $("im-copy").addEventListener("click", () => navigator.clipboard?.writeText(IM_PROMPT).then(() => ($("im-copy").textContent = "已複製")).catch(() => ($("im-status").textContent = "沒辦法自動複製，請手動選取上面的文字。")));
  $("im-file").addEventListener("change", (e) => { importFile(e.target.files); e.target.value = ""; });
  $("im-q").addEventListener("input", renderConvs);
  $("im-conv-list").addEventListener("change", (e) => { const c = e.target.closest("[data-conv]"); if (!c) return; c.checked ? IM.picked.add(+c.dataset.conv) : IM.picked.delete(+c.dataset.conv); $("im-status").textContent = `已選 ${IM.picked.size} 個對話。`; });
  $("im-all").addEventListener("click", () => { const q = $("im-q").value.trim().toLowerCase(); IM.convs.filter((c) => !q || c.search.includes(q)).slice(0, 200).forEach((c) => IM.picked.add(c.i)); renderConvs(); });
  $("im-go").addEventListener("click", importFind);
  $("im-save").addEventListener("click", () => importSave().catch(() => ($("im-status").textContent = "匯入失敗，請再試一次。")));
  // AI 幫我填
  $("ai-open").addEventListener("click", () => openAi(""));
  micFor($("ai-mic"), $("ai-text"), $("ai-status"));
  $("ai-go").addEventListener("click", aiRun);
  $("ai-file").addEventListener("change", (e) => { for (const f of [...(e.target.files || [])]) if (AI.files.length < 8 && f.size <= 32 * 1024 * 1024) AI.files.push(f); e.target.value = ""; renderAiChips(); });
  $("ai-chips").addEventListener("click", (e) => { const b = e.target.closest("[data-aichip]"); if (b) { AI.files.splice(+b.dataset.aichip, 1); renderAiChips(); } });
  $("ai-apply").addEventListener("click", async () => {
    const picks = [...document.querySelectorAll("[data-ai]:checked")].map((c) => AI.items[+c.dataset.ai]);
    if (!picks.length) return;
    $("ai-apply").disabled = true;
    const n = await applyActions(picks, $("ai-status"), AI.files.slice());
    $("ai-apply").disabled = false;
    AI.items = [];
    $("ai-results").classList.add("hidden");
    if (n) { $("ai-text").value = ""; AI.files = []; renderAiChips(); }
  });
  $("ai-clear").addEventListener("click", () => { AI.items = []; $("ai-results").classList.add("hidden"); $("ai-status").textContent = ""; });
  $("ai-dlg").addEventListener("close", () => { if (DICT.active === $("ai-mic")) S.dict?.stop().catch(() => {}); });
  $("im-cancel").addEventListener("click", () => { IM.items = []; $("im-results").classList.add("hidden"); $("im-status").textContent = ""; });


  // 求職任務：匯入
  $("pi-file").addEventListener("change", (e) => { for (const f of [...(e.target.files || [])]) if (PI.files.length < 10 && f.size <= 32 * 1024 * 1024) PI.files.push(f); e.target.value = ""; renderPiChips(); });
  $("pi-chips").addEventListener("click", (e) => { const b = e.target.closest("[data-pichip]"); if (b) { PI.files.splice(+b.dataset.pichip, 1); renderPiChips(); } });
  $("pi-go").addEventListener("click", importPlan);

  // 每週追蹤表
  const tkGo = (d) => { TK.start = d; TK.delArmed = false; $("tk-del-week").textContent = "刪除這一週"; renderTracker(true); };
  $("tk-prev").addEventListener("click", () => tkGo(JH.addDays(TK.start, -7)));
  $("tk-next").addEventListener("click", () => tkGo(JH.addDays(TK.start, 7)));
  $("tk-today").addEventListener("click", () => tkGo(JH.mondayOf(JH.today())));
  $("tk-history").addEventListener("click", (e) => { const b = e.target.closest(".bar[data-start]"); if (b) tkGo(b.dataset.start); });
  $("tk-create").addEventListener("click", () => saveTrack(newWeekDoc(TK.start)));
  $("tk-rows").addEventListener("click", (e) => {
    if (!TK.doc) return;
    const tr = e.target.closest("[data-ti]");
    const cellBtn = e.target.closest(".tk-cell");
    if (cellBtn && tr) {
      const t = TK.doc.tasks[+tr.dataset.ti];
      const k = +cellBtn.dataset.day;
      const v = +t.daily[k] || 0;
      t.daily[k] = e.shiftKey || e.altKey ? Math.max(0, v - 1) : v >= 3 ? 0 : v + 1; // 點一下 +1（最多 3 次後歸零），Shift 點一下 -1
      saveTrack(TK.doc);
      return renderTracker(true);
    }
    if (e.target.closest('[data-tk="del"]') && tr) {
      TK.doc.tasks.splice(+tr.dataset.ti, 1);
      saveTrack(TK.doc);
      renderTracker(true);
    }
  });
  $("tk-rows").addEventListener("input", (e) => {
    const tr = e.target.closest("[data-ti]");
    if (!tr || !TK.doc) return;
    const t = TK.doc.tasks[+tr.dataset.ti];
    if (e.target.dataset.tk === "task") t.task = e.target.value;
    if (e.target.dataset.tk === "target") t.target = Math.max(0, +e.target.value || 0);
    saveTrackSoon();
  });
  $("tk-rows").addEventListener("focusout", () => setTimeout(() => { if (!document.activeElement?.closest?.("#tk-card")) renderTracker(true); }, 0));
  $("tk-note").addEventListener("input", () => { if (TK.doc) { TK.doc.note = $("tk-note").value; saveTrackSoon(); } });
  $("tk-add").addEventListener("click", () => { if (!TK.doc) return; TK.doc.tasks.push({ task: "新任務", target: 1, daily: [0, 0, 0, 0, 0, 0, 0] }); saveTrack(TK.doc); renderTracker(true); const ins = $("tk-rows").querySelectorAll('input[data-tk="task"]'); ins[ins.length - 1]?.select(); });
  $("tk-del-week").addEventListener("click", async () => {
    if (!TK.delArmed) { TK.delArmed = true; $("tk-del-week").textContent = "再按一次確定刪除"; return; }
    TK.delArmed = false;
    $("tk-del-week").textContent = "刪除這一週";
    await S.db.doc(`tracker/${TK.start}`).delete().catch(() => ($("tk-save").textContent = "刪除失敗。"));
  });
  // 匯入每週紀錄
  $("ti-file").addEventListener("change", (e) => { for (const f of [...(e.target.files || [])]) if (TI.files.length < 10 && f.size <= 32 * 1024 * 1024) TI.files.push(f); e.target.value = ""; renderTiChips(); });
  $("ti-chips").addEventListener("click", (e) => { const b = e.target.closest("[data-tichip]"); if (b) { TI.files.splice(+b.dataset.tichip, 1); renderTiChips(); } });
  $("ti-go").addEventListener("click", async () => {
    if (!TI.files.length && !$("ti-text").value.trim()) return ($("ti-status").textContent = "先貼上表格或選檔案。");
    $("ti-go").disabled = true;
    try { showTrackImport(await trackImportParse()); } catch (e) { $("ti-status").textContent = e?.code ? sampleErr(e) : "解析失敗，請再試一次。"; }
    finally { $("ti-go").disabled = false; }
  });
  $("ti-sheet").addEventListener("click", async () => {
    if (!S.settings.sheetId) return ($("ti-status").textContent = "還沒連結 Google 試算表（到「我的檔案 → 其他設定」貼上連結）。");
    if (!S.mcp) return ($("ti-status").textContent = "這個畫面不能使用連接器。");
    $("ti-status").textContent = "讀取試算表中…";
    try {
      const res = await S.mcp.callTool(SHEETS, "get_values", { spreadsheetId: S.settings.sheetId, range: `'${S.settings.trackerTab || "5週追蹤"}'!A1:P1000` }, { cache: false });
      showTrackImport(JH.parseTracker(JH.findValues(res.payload)).map(JH.weekToDoc));
    } catch (e) { $("ti-status").textContent = mcpErr(e, SHEETS); }
  });
  $("ti-save").addEventListener("click", async () => {
    const picks = [...document.querySelectorAll("[data-tiw]:checked")].map((c) => TI.items[+c.dataset.tiw]).filter(Boolean);
    $("ti-save").disabled = true;
    let n = 0;
    for (const d of picks) { try { await saveTrack(d); n++; } catch {} }
    $("ti-save").disabled = false;
    TI.items = []; TI.files = []; renderTiChips(); $("ti-text").value = "";
    $("ti-results").classList.add("hidden");
    $("ti-status").textContent = `已匯入 ${n} 週。之後打勾都記在這裡（不會再寫回試算表）。`;
    if (picks.length) tkGo(picks[picks.length - 1].start);
  });

  // 面試復盤：匯入
  $("ri-file").addEventListener("change", (e) => { for (const f of [...(e.target.files || [])]) if (RI.files.length < 10 && f.size <= 32 * 1024 * 1024) RI.files.push(f); e.target.value = ""; renderRiChips(); });
  $("ri-chips").addEventListener("click", (e) => { const b = e.target.closest("[data-richip]"); if (b) { RI.files.splice(+b.dataset.richip, 1); renderRiChips(); } });
  $("ri-go").addEventListener("click", retroImport);
  $("ri-cancel").addEventListener("click", () => { RI.items = []; $("ri-results").classList.add("hidden"); $("ri-status").textContent = ""; });
  $("ri-save").addEventListener("click", async () => {
    const picks = [...document.querySelectorAll("[data-ri]:checked")].map((c) => RI.items[+c.dataset.ri]);
    if (!picks.length) return;
    $("ri-save").disabled = true;
    const n = await applyActions(picks, $("ri-status"));
    $("ri-save").disabled = false;
    RI.items = [];
    $("ri-results").classList.add("hidden");
    if (n) { RI.files = []; renderRiChips(); $("ri-text").value = ""; }
  });

  // LinkedIn 搜尋
  for (const id of ["ls-kw", "ls-loc"]) $(id).addEventListener("input", () => { LS.touched = true; renderLinkedinLinks(); });
  for (const id of ["ls-time", "ls-remote"]) $(id).addEventListener("change", renderLinkedinLinks);
  // 求職任務
  $("pn-rows").addEventListener("input", (e) => {
    const k = e.target.dataset.k;
    const i = +e.target.closest("tr")?.dataset.i;
    if (!k || !Number.isInteger(i)) return;
    P2.rows[i] = { ...P2.rows[i], [k]: k === "hours" || k === "leetcode" ? parseFloat(e.target.value) || 0 : e.target.value };
    markDirty();
  });
  $("pn-rows").addEventListener("click", (e) => {
    const b = e.target.closest("[data-plan]");
    if (!b) return;
    const i = +b.closest("tr").dataset.i;
    const r = P2.rows;
    if (b.dataset.plan === "del") r.splice(i, 1);
    if (b.dataset.plan === "up" && i > 0) [r[i - 1], r[i]] = [r[i], r[i - 1]];
    if (b.dataset.plan === "down" && i < r.length - 1) [r[i + 1], r[i]] = [r[i], r[i + 1]];
    P2.dirty = true;
    renderPlanRows();
  });
  $("pn-add").addEventListener("click", () => {
    P2.rows.push({ when: "", task: "", hours: 0.5, leetcode: 0 });
    P2.dirty = true;
    renderPlanRows();
    $("pn-rows").querySelector("tr:last-child input")?.focus();
  });
  $("pn-save").addEventListener("click", savePlan);
  $("pn-revert").addEventListener("click", () => loadDraft(S.plan?.slots || []));
  $("pn-template").addEventListener("click", () => {
    P2.draft = { slots: TEMPLATE.map((x) => ({ ...x })), rationale: "這是一份常見的排法：平日晚上每天 LeetCode 1 題、穿插行為模擬與聯繫人脈；週末集中投遞、系統設計與面試故事。套用後可以依你的狀況改。" };
    renderPlanDraft();
    $("pn-draft").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("pn-apply").addEventListener("click", () => {
    P2.rows = P2.draft.slots.map((x) => ({ ...x }));
    P2.rationale = P2.draft.rationale;
    P2.draft = null;
    P2.dirty = true;
    renderPlanDraft();
    renderPlanRows();
    $("pn-rows").closest(".tablecard").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("pn-discard").addEventListener("click", () => { P2.draft = null; renderPlanDraft(); });
  $("pn-form").addEventListener("submit", designPlan);
  $("pn-adjust-form").addEventListener("submit", adjustPlan);
  addEventListener("beforeunload", (e) => { if (P2.dirty) e.preventDefault(); });


  try {
    const c = JSON.parse(localStorage.getItem("jh-company") || "null");
    if (c?.name) openCompany(c.name, c.role, c.stage);
  } catch {}
  boot();
}
