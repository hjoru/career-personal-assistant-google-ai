// 求職秘書的純邏輯（不碰畫面）：試算表解析、通知信解析、日期與統計。
// 頁面用 window.JH；測試用 Node 的 require。
(function (root) {
  "use strict";

  // ───────── 日期（一律用本地日期，不用 toISOString） ─────────
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = (s) => {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  const addDays = (s, n) => {
    const d = parseYmd(s);
    d.setDate(d.getDate() + n);
    return ymd(d);
  };
  const today = () => ymd(new Date());
  const mmdd = (s) => (s && s.length >= 10 ? `${+s.slice(5, 7)}/${+s.slice(8, 10)}` : "—");

  // 文件 id 只能用英數與 _-.~:@+，公司名稱等中文字串先雜湊（FNV-1a）
  function hash(s) {
    let h = 0x811c9dc5;
    for (const ch of String(s)) {
      h ^= ch.codePointAt(0);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36);
  }
  const keyOf = (...parts) => "k" + hash(parts.map((p) => (p || "").trim().toLowerCase()).join("|"));

  // ───────── 「5週追蹤」分頁 ─────────
  // 一週一個區塊往下疊：第 N 週 / 任務 / 日期 / 任務列… / 本週合計；L 欄以後是自由備註。
  // 後面幾週的週次與日期是複製來的，所以週次依順序重編，日期只信週一那一格。
  const WEEK_RE = /^第\s*\d+\s*週$/;
  const DAY_COLS = ["B", "C", "D", "E", "F", "G", "H"];

  const num = (v) => {
    const n = parseFloat(String(v ?? "").replace("%", "").trim());
    return Number.isFinite(n) ? n : 0;
  };
  const cell = (rows, i, j) => String(rows[i]?.[j] ?? "").trim();

  function parseMonday(label, prev, now) {
    const m = /^(\d{1,2})\/(\d{1,2})$/.exec(label.trim());
    if (!m) return null;
    const month = +m[1], day = +m[2];
    let year = prev ? +prev.slice(0, 4) : month > now.getMonth() + 1 ? now.getFullYear() - 1 : now.getFullYear();
    let d = ymd(new Date(year, month - 1, day));
    if (prev && d < prev) d = ymd(new Date(year + 1, month - 1, day)); // 跨年
    return d;
  }

  function parseTracker(rows, now = new Date()) {
    const t = ymd(now);
    const weeks = [];
    let prevMonday = null;
    let i = 0;
    while (i < rows.length - 2) {
      if (!WEEK_RE.test(cell(rows, i, 0)) || cell(rows, i + 1, 0) !== "任務") {
        i++;
        continue;
      }
      const notes = [];
      const collect = (r) => {
        const text = (rows[r] || []).slice(11).map((c) => String(c ?? "").trim()).filter(Boolean).join(" ｜ ");
        if (text) notes.push(text);
      };
      collect(i);
      collect(i + 1);
      collect(i + 2);
      let monday = cell(rows, i + 2, 0) === "日期" ? parseMonday(cell(rows, i + 2, 1), prevMonday, now) : null;
      if (!monday && prevMonday) monday = addDays(prevMonday, 7);
      if (!monday) {
        i++;
        continue;
      }
      prevMonday = monday;
      const dates = [...Array(7)].map((_, k) => addDays(monday, k));
      const tasks = [];
      let j = i + 3;
      for (; j < rows.length; j++) {
        const name = cell(rows, j, 0);
        collect(j);
        if (name === "本週合計" || WEEK_RE.test(name)) break;
        if (name)
          tasks.push({
            task: name,
            row: j + 1,
            daily: [...Array(7)].map((_, k) => num(cell(rows, j, k + 1))),
            planned: num(cell(rows, j, 8)),
            done: num(cell(rows, j, 9)),
          });
      }
      // 合計列之後、下一個區塊之前的散落備註
      for (let k = j + 1; k < rows.length && !WEEK_RE.test(cell(rows, k, 0)); k++) collect(k);
      const planned = tasks.reduce((s, x) => s + x.planned, 0);
      const done = tasks.reduce((s, x) => s + x.done, 0);
      weeks.push({
        label: cell(rows, i, 0).replace(/\s+/g, " "),
        week: weeks.length + 1,
        start: dates[0],
        end: dates[6],
        dates,
        tasks,
        planned,
        done,
        rate: planned ? done / planned : 0,
        inProgress: dates[0] <= t && t <= dates[6],
        future: dates[0] > t,
        notes,
      });
      i = j;
    }
    return weeks;
  }

  const pastWeeks = (weeks) => weeks.filter((w) => !w.future);
  function currentWeek(weeks) {
    return weeks.find((w) => w.inProgress) || pastWeeks(weeks).at(-1) || null;
  }

  // ───────── LinkedIn 職缺通知信 ─────────
  // 純文字版很規律：職稱 / 公司 / 地點 / 雜訊 / 查看職缺： …/jobs/view/<id>/，區塊之間是一排減號。
  const NOISE = /^查看職缺|^View job|聯絡人|校友|員工|招募|應徵|connections?$|alumni|^職缺配對通知|個新職缺|^Actively/i;
  function parseLinkedInAlert(body) {
    const jobs = [];
    for (const block of String(body || "").split(/\n-{10,}\n/)) {
      const m = /linkedin\.com\/(?:comm\/)?jobs\/view\/(\d+)/.exec(block);
      if (!m) continue;
      const lines = block.slice(0, m.index).split("\n").map((l) => l.trim()).filter((l) => l && !NOISE.test(l));
      if (lines.length < 2) continue;
      const [title, company, location] = lines.length >= 3 ? lines.slice(-3) : [lines[0], lines[1], ""];
      jobs.push({ id: `linkedin-${m[1]}`, source: "linkedin", title, company, location, url: `https://www.linkedin.com/jobs/view/${m[1]}/` });
    }
    return jobs;
  }

  // ───────── 投遞紀錄 ─────────
  const STAGES = ["投遞", "線上測驗", "人資一面", "二面", "三面", "最終面", "錄取"];
  const STATUSES = ["進行中", "等待回覆", "未錄取", "錄取", "放棄"];
  const stageLevel = (a) => Math.max(0, STAGES.indexOf(a.stage));
  function funnel(apps) {
    const r2 = STAGES.indexOf("二面");
    return [
      ["投遞", apps.length],
      ["通過履歷關", apps.filter((a) => stageLevel(a) >= 1).length],
      ["真正面試（二面以上）", apps.filter((a) => stageLevel(a) >= r2).length],
      ["錄取", apps.filter((a) => a.status === "錄取").length],
    ];
  }
  // 把 Claude 回的 JSON 收斂成合法的投遞紀錄
  function cleanApp(a) {
    const s = (v) => (v == null ? "" : String(v)).trim();
    return {
      date: s(a.date), company: s(a.company), role: s(a.role), link: s(a.link),
      stage: STAGES.includes(a.stage) ? a.stage : "投遞",
      status: STATUSES.includes(a.status) ? a.status : "等待回覆",
      next: s(a.next), nextAt: s(a.nextAt), note: s(a.note),
    };
  }

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
  const safeUrl = (u) => (/^https:\/\//i.test(String(u || "")) ? String(u) : "");

  // 試算表連結或 ID 都接受
  function sheetIdFrom(input) {
    const s = String(input || "").trim();
    const m = /\/spreadsheets\/d\/([A-Za-z0-9_-]+)/.exec(s);
    return m ? m[1] : /^[A-Za-z0-9_-]{20,}$/.test(s) ? s : "";
  }

  // 連接器回傳的 values 位置可能不同，找出第一個二維陣列
  function findValues(payload) {
    if (!payload || typeof payload !== "object") return [];
    if (Array.isArray(payload.values)) return payload.values;
    for (const v of Object.values(payload)) {
      if (Array.isArray(v) && v.length && v[0] && typeof v[0] === "object" && Array.isArray(v[0].values)) return v[0].values;
      if (v && typeof v === "object" && !Array.isArray(v)) {
        const r = findValues(v);
        if (r.length) return r;
      }
    }
    return [];
  }


  // ───────── 每週求職計畫（時段 / 任務 / 時數 / LeetCode 題數） ─────────
  const DAY_CHARS = "一二三四五六日";
  // 「週六上午」→ 5；「週日」「週天」→ 6；看不出是哪天 → -1
  function slotDay(label) {
    const m = /[週周星期禮拜]\s*([一二三四五六日天])/.exec(String(label || ""));
    if (!m) return -1;
    return m[1] === "天" ? 6 : DAY_CHARS.indexOf(m[1]);
  }
  const round2 = (v) => Math.round(v * 100) / 100;
  function cleanSlot(x) {
    const num0 = (v, max) => {
      const n = parseFloat(v);
      return Number.isFinite(n) && n > 0 ? Math.min(max, round2(n)) : 0;
    };
    return {
      when: String(x?.when ?? "").trim().slice(0, 30),
      task: String(x?.task ?? "").trim().slice(0, 300),
      hours: num0(x?.hours, 24),
      leetcode: Math.round(num0(x?.leetcode, 50)),
    };
  }
  function planTotals(slots) {
    const t = { weekday: { hours: 0, leetcode: 0 }, weekend: { hours: 0, leetcode: 0 }, other: { hours: 0, leetcode: 0 }, total: { hours: 0, leetcode: 0 } };
    for (const raw of slots || []) {
      const s = cleanSlot(raw);
      const d = slotDay(s.when);
      const g = d < 0 ? t.other : d < 5 ? t.weekday : t.weekend;
      g.hours += s.hours; g.leetcode += s.leetcode;
      t.total.hours += s.hours; t.total.leetcode += s.leetcode;
    }
    for (const g of Object.values(t)) g.hours = round2(g.hours);
    return t;
  }
  // 今天（0=週一）排到的時段
  const todayIndex = (now = new Date()) => (now.getDay() + 6) % 7;
  const slotsForDay = (slots, day) => (slots || []).filter((s) => slotDay(s.when) === day);


  // ───────── 面試復盤 ─────────
  const Q_CATS = ["自我介紹", "行為題", "技術題", "系統設計", "履歷深挖", "公司與動機", "英文", "反問", "其他"];
  function cleanQuestion(q) {
    const s = (v, max) => String(v ?? "").trim().slice(0, max);
    return {
      q: s(q?.q, 500), answer: s(q?.answer, 6000), category: Q_CATS.includes(q?.category) ? q.category : "其他",
      rating: Math.max(0, Math.min(5, Math.round(Number(q?.rating) || 0))), note: s(q?.note, 1000),
    };
  }
  // 各題型的平均自評（只算有打分的題目），由弱到強排
  function retroStats(retros) {
    const by = new Map();
    let questions = 0, rated = 0, sum = 0;
    let byAi = 0;
    for (const r of retros || []) (r.questions || []).forEach((raw, i) => {
      const q = cleanQuestion(raw);
      if (!q.q) return;
      questions++;
      const g = by.get(q.category) || { category: q.category, count: 0, rated: 0, sum: 0 };
      g.count++;
      // 自評優先；沒自評就用 Claude 復盤或補評的分數
      const ai = [...(r.review?.answers || []), ...(r.aiScores || [])].find((a) => a?.index === i && +a.score >= 1);
      const v = q.rating || (ai ? Math.max(1, Math.min(5, Math.round(+ai.score))) : 0);
      if (v) { g.rated++; g.sum += v; rated++; sum += v; if (!q.rating) byAi++; }
      by.set(q.category, g);
    });
    const cats = [...by.values()].map((g) => ({ ...g, avg: g.rated ? g.sum / g.rated : null }))
      .sort((a, b) => (a.avg ?? 9) - (b.avg ?? 9) || b.count - a.count);
    return { interviews: (retros || []).length, questions, rated, byAi, unrated: questions - rated, avg: rated ? sum / rated : null, cats, weakest: cats.find((c) => c.avg != null) || null };
  }


  // ───────── 模擬面試：依職缺彙整練習狀況 ─────────
  // SKILL.md：frontmatter（name、description）＋內文。給 artifact 用時拿掉 H1 標題和「（獨立使用時）」的段落
  function parseSkill(md) {
    const s = String(md || "").replace(/\r\n/g, "\n");
    const m = s.match(/^---\n([\s\S]*?)\n---\n?/);
    const fm = {};
    if (m) for (const line of m[1].split("\n")) { const k = line.match(/^([\w-]+):\s*(.*)$/); if (k) fm[k[1]] = k[2].trim().replace(/^["']|["']$/g, ""); }
    const raw = m ? s.slice(m[0].length) : s;
    const title = (raw.match(/^#\s+(.+)$/m) || [])[1] || fm.name || "";
    const out = [];
    let skip = false;
    for (const line of raw.split("\n")) {
      const h = line.match(/^(#{1,6})\s+(.*)$/);
      if (h && h[1].length === 1) { skip = false; continue; }
      if (h && h[1].length === 2) skip = /獨立使用時|standalone/i.test(h[2]);
      if (!skip) out.push(line);
    }
    return { name: fm.name || "", description: fm.description || "", title: title.trim(), body: out.join("\n").replace(/\n{3,}/g, "\n\n").trim() };
  }
  // 「- **標籤**（key）：說明」或英文版「- **Label** (key): text」這種清單，例如面試官角色、嚴苛程度
  function skillItems(body) {
    const items = {};
    for (const m of String(body || "").matchAll(/^-\s+\*\*(.+?)\*\*\s*[（(]([\w-]+)[）)]\s*[：:]\s*(.+)$/gm)) items[m[2]] = { label: m[1].trim(), text: m[3].trim() };
    return items;
  }

  function practiceByJob(list) {
    const by = new Map();
    for (const p of list || []) {
      const key = keyOf(p.company || "", p.role || "");
      const g = by.get(key) || { key, company: p.company || "", role: p.role || "", sessions: [] };
      g.sessions.push(p);
      by.set(key, g);
    }
    return [...by.values()].map((g) => {
      const ss = g.sessions.slice().sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || ""));
      const scores = ss.map((x) => Number(x.overall)).filter((v) => Number.isFinite(v) && v > 0);
      const last = ss.at(-1);
      return {
        ...g, company: (last?.company || "").trim(), role: (last?.role || "").trim(), sessions: ss, scores,
        count: ss.length,
        latest: scores.at(-1) ?? null,
        best: scores.length ? Math.max(...scores) : null,
        change: scores.length > 1 ? scores.at(-1) - scores[0] : null,
        lastDate: (last?.createdAt || "").slice(0, 10),
        nextFix: last?.feedback?.improvements?.[0] || "",
      };
    }).sort((a, b) => b.lastDate.localeCompare(a.lastDate));
  }


  // ───────── LeetCode ─────────
  const LC_STATUS = { ac: "自己解出", hint: "看提示才解出", solution: "看解答", stuck: "沒解出" };
  // 從網址或題名取出 slug：https://leetcode.com/problems/two-sum/ → two-sum
  function lcSlug(input) {
    const s = String(input || "").trim();
    const m = /leetcode\.(?:com|cn)\/problems\/([a-z0-9-]+)/i.exec(s);
    if (m) return m[1].toLowerCase();
    return s.toLowerCase().replace(/^\d+\.\s*/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  }
  // 間隔複習：自己解出就把間隔拉長，沒解出就明天再來
  function lcNextReview(attempts, from) {
    let streak = 0;
    for (const a of attempts || []) streak = a.status === "ac" ? streak + 1 : a.status === "hint" ? Math.max(1, streak) : 0;
    const last = (attempts || []).at(-1);
    if (!last) return "";
    const gap = last.status === "stuck" || last.status === "solution" ? 1 : last.status === "hint" ? 3 : [3, 7, 21, 60][Math.min(3, streak - 1)];
    return streak >= 5 && last.status === "ac" ? "" : addDays(from || last.date, gap);
  }
  function lcStats(problems, today = ymd(new Date())) {
    const attempts = (problems || []).flatMap((p) => (p.attempts || []).map((a) => ({ ...a, p })));
    const monday = addDays(today, -((parseYmd(today).getDay() + 6) % 7));
    const days = new Set(attempts.map((a) => a.date));
    let streak = 0;
    for (let d = days.has(today) ? today : addDays(today, -1); days.has(d); d = addDays(d, -1)) streak++;
    const byDiff = { Easy: 0, Medium: 0, Hard: 0 };
    const topics = new Map();
    for (const p of problems || []) {
      if (p.lastStatus === "ac" || p.lastStatus === "hint") byDiff[p.difficulty] = (byDiff[p.difficulty] || 0) + 1;
      for (const t of p.tags || []) {
        const g = topics.get(t) || { tag: t, total: 0, ok: 0 };
        g.total++;
        if (p.lastStatus === "ac") g.ok++;
        topics.set(t, g);
      }
    }
    const topicList = [...topics.values()].map((g) => ({ ...g, rate: g.ok / g.total })).sort((a, b) => b.total - a.total);
    return {
      solved: (problems || []).filter((p) => p.lastStatus === "ac" || p.lastStatus === "hint").length,
      total: (problems || []).length,
      week: attempts.filter((a) => a.date >= monday && a.date <= today).length,
      today: attempts.filter((a) => a.date === today).length,
      streak, byDiff, topics: topicList,
      weak: topicList.filter((g) => g.total >= 2 && g.rate < 0.6).map((g) => g.tag),
      due: (problems || []).filter((p) => p.reviewAt && p.reviewAt <= today).sort((a, b) => a.reviewAt.localeCompare(b.reviewAt)),
    };
  }

  // ───────── 工作戰績 ─────────
  const WIN_CATS = ["專案交付", "問題排解", "效能／成本", "自動化", "領導與協作", "客戶／業務", "學習與分享", "其他"];
  function winsSummary(wins, limit = 20) {
    return (wins || []).slice(0, limit).map((w) => `- ${w.date || ""}｜${w.title || w.raw?.slice(0, 40) || ""}${w.impact ? `｜成果：${w.impact}` : ""}${w.bullet ? `｜${w.bullet}` : ""}`).join("\n");
  }


  // ───────── Gmail 求職信 ─────────
  // 明顯不是求職往來的寄件者：電子報、職缺推薦信、社群通知
  const NOISE_SENDER = /(jobalerts-noreply|notifications-noreply|newsletters?-noreply)@linkedin\.com|@substack\.com|noreply@medium\.com|@mail\.medium\.com|@quora|@facebookmail|@youtube\.com|news(letter)?@|digest@|marketing@|promo/i;
  // LinkedIn jobs-noreply 同時寄投遞確認和職缺推薦，要看主旨
  const LI_APPLIED = /已傳送|應徵進度|已查看您的應徵|application was sent|viewed your application|your application|application status/i;
  const isNoiseSender = (s, subject = "") => NOISE_SENDER.test(String(s || "")) || (/jobs-noreply@linkedin\.com/i.test(String(s || "")) && !LI_APPLIED.test(String(subject)));
  // 去掉回覆裡引用的舊信，省篇幅
  function stripQuoted(body) {
    let t = String(body || "");
    let cut = t.search(/(On .{5,120} wrote:|於 ?\d{4}年.{0,40}寫道[:：]|-{2,} ?Original Message|From: .{3,80}\n\s*Sent: )/);
    if (cut > 20) { cut = t.lastIndexOf("\n", cut); if (cut > 20) t = t.slice(0, cut); } // 從引用那一行的開頭截掉
    return t.split("\n").filter((l) => !/^\s*>/.test(l)).join("\n");
  }


  // ───────── 每週追蹤（存在 artifact 裡的版本） ─────────
  const mondayOf = (d) => { const x = parseYmd(d); return addDays(d, -((x.getDay() + 6) % 7)); };
  const DEFAULT_TRACK = [["LeetCode", 6], ["改履歷和看職缺", 2], ["投遞", 2], ["系統設計或案例", 1], ["Medium", 2], ["面試故事", 1], ["中文模擬面試", 2], ["英文模擬面試", 1], ["整理工作戰績和聯繫人脈", 1]];
  // 英文介面新建的週用這份（名稱要跟 i18n-en.js 的翻譯一致，模擬面試記到追蹤時才找得到）
  const DEFAULT_TRACK_EN = [["LeetCode", 6], ["Resume & role review", 2], ["Applications", 2], ["System design or cases", 1], ["Writing", 2], ["Interview stories", 1], ["Mandarin mock interview", 2], ["English mock interview", 1], ["Wins & networking", 1]];
  function cleanTrackTask(x) {
    const n = (v) => { const f = parseFloat(v); return Number.isFinite(f) && f > 0 ? Math.min(99, Math.round(f * 100) / 100) : 0; };
    const daily = [...Array(7)].map((_, k) => n(x?.daily?.[k]));
    return { task: String(x?.task ?? "").trim().slice(0, 60), target: n(x?.target ?? x?.planned), daily };
  }
  // 資料庫的一週 → 和 parseTracker 一樣的形狀，總覽可以共用
  function trackerWeeks(docs, now = new Date()) {
    const t = ymd(now);
    return [...(docs || [])].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.start || "")).sort((a, b) => a.start.localeCompare(b.start)).map((d, idx) => {
      const dates = [...Array(7)].map((_, k) => addDays(d.start, k));
      const tasks = (d.tasks || []).map(cleanTrackTask).filter((x) => x.task).map((x) => ({ task: x.task, daily: x.daily, planned: x.target, done: x.daily.reduce((s, v) => s + v, 0) }));
      const planned = tasks.reduce((s, x) => s + x.planned, 0);
      const done = tasks.reduce((s, x) => s + x.done, 0); // 和試算表一樣，超過目標的照算
      const no = parseInt(/\d+/.exec(d.label || "")?.[0], 10);
      return { id: d.id, label: d.label || `第 ${idx + 1} 週`, week: Number.isFinite(no) ? no : idx + 1, start: dates[0], end: dates[6], dates, tasks, planned, done, rate: planned ? done / planned : 0, inProgress: dates[0] <= t && t <= dates[6], future: dates[0] > t, notes: d.note ? [d.note] : [] };
    });
  }
  // 從 Excel 複製貼上的表格（tab 分隔）→ 二維陣列，交給 parseTracker
  const tsvRows = (text) => String(text || "").replace(/\r/g, "").split("\n").map((l) => l.split("\t"));
  // parseTracker 的結果 → 存進資料庫的形狀
  const weekToDoc = (w) => ({ start: w.start, label: w.label || "", note: (w.notes || []).join("\n").slice(0, 2000), tasks: w.tasks.map((x) => cleanTrackTask({ task: x.task, target: x.planned, daily: x.daily })) });
  const trackStatus = (rate) => (rate >= 1 ? "達標" : rate >= 0.8 ? "接近達標" : rate >= 0.5 ? "達 50%" : "未達 50%");

  // LeetCode 題型輪替：弱項、很久沒練、練得少的題型優先，加一點隨機，避免每次都推同一題
  const LC_TOPICS = ["Array", "Hash Table", "Two Pointers", "Sliding Window", "Stack", "Binary Search", "Linked List", "Tree", "Trie", "Heap (Priority Queue)", "Backtracking", "Graph", "Breadth-First Search", "Union Find", "Dynamic Programming", "Greedy", "Intervals", "Bit Manipulation", "Design", "Matrix", "String", "Topological Sort"];
  function lcPickTopics(problems, n = 2, rand = Math.random, now) {
    const t0 = now || today();
    const info = new Map(LC_TOPICS.map((t) => [t, { n: 0, last: "", fails: 0 }]));
    for (const p of problems || []) for (const tag of p.tags || []) {
      const k = LC_TOPICS.find((t) => t.toLowerCase() === String(tag).toLowerCase() || (t === "Heap (Priority Queue)" && /heap/i.test(tag)) || (t === "Breadth-First Search" && /bfs|breadth/i.test(tag)));
      if (!k) continue;
      const g = info.get(k);
      g.n++;
      const last = (p.attempts || []).map((a) => a.date || "").sort().pop() || "";
      if (last > g.last) g.last = last;
      g.fails += (p.attempts || []).filter((a) => a.result && a.result !== "ac").length;
    }
    const scored = LC_TOPICS.map((t) => {
      const g = info.get(t);
      const days = g.last ? Math.max(0, (parseYmd(t0) - parseYmd(g.last)) / 864e5) : 30;
      return { t, w: 1 + Math.min(days, 30) / 6 + 6 / (1 + g.n) + g.fails * 0.7 + rand() * 4 };
    }).sort((a, b) => b.w - a.w);
    return scored.slice(0, n).map((x) => x.t);
  }
  const api = {
    LC_TOPICS, lcPickTopics,
    ymd, parseYmd, addDays, today, mmdd, hash, keyOf, DAY_COLS, parseTracker, pastWeeks, currentWeek,
    parseLinkedInAlert, STAGES, STATUSES, stageLevel, funnel, cleanApp, clamp, safeUrl, sheetIdFrom, findValues,
    slotDay, cleanSlot, planTotals, todayIndex, slotsForDay,
    Q_CATS, cleanQuestion, retroStats, practiceByJob, parseSkill, skillItems,
    isNoiseSender, stripQuoted, mondayOf, DEFAULT_TRACK, DEFAULT_TRACK_EN, cleanTrackTask, trackerWeeks, tsvRows, weekToDoc, trackStatus,
    LC_STATUS, lcSlug, lcNextReview, lcStats, WIN_CATS, winsSummary,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.JH = api;
})(typeof window !== "undefined" ? window : globalThis);
