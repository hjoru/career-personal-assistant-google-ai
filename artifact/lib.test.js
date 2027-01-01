// node --test artifact/lib.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const JH = require("./lib.js");

const SEP = "\n\n---------------------------------------------------------\n\n";

test("LinkedIn 通知信", () => {
  const body =
    "職缺配對通知：backend engineer／台灣\n3 個新職缺符合您的偏好。\n\nData Engineer - Fully Remote\nPebble Fintech\n台北\n\n本公司正在積極招募人才\n使用履歷與個人檔案應徵\n" +
    "查看職缺： https://www.linkedin.com/comm/jobs/view/1000000001/?trackingId=x" + SEP +
    "Backend Engineer\n範例科技\n台北\n\n本公司正在積極招募人才\n查看職缺： https://www.linkedin.com/comm/jobs/view/1000000002/?a=b" + SEP +
    "Senior Backend Engineer\nKestrel Media\n台北\n\n3 位公司前員工\n查看職缺： https://www.linkedin.com/comm/jobs/view/1000000003/?a=b" + SEP +
    "Product Manager\nSunfield Retail\n台北\n\n1 位學校校友\n查看職缺： https://www.linkedin.com/comm/jobs/view/1000000004/?trk=y" + SEP +
    "在 LinkedIn 上查看所有職缺： https://www.linkedin.com/comm/jobs/search-results/?keywords=cloud";
  const jobs = JH.parseLinkedInAlert(body);
  assert.deepEqual(jobs.map((j) => [j.id, j.title, j.company, j.location]), [
    ["linkedin-1000000001", "Data Engineer - Fully Remote", "Pebble Fintech", "台北"],
    ["linkedin-1000000002", "Backend Engineer", "範例科技", "台北"],
    ["linkedin-1000000003", "Senior Backend Engineer", "Kestrel Media", "台北"],
    ["linkedin-1000000004", "Product Manager", "Sunfield Retail", "台北"],
  ]);
});

const T = (task, d, plan, done, ...note) => [task, ...d.map(String), String(plan), String(done), "", ...note];
const ROWS = [
  ["排程範本（改這裡的 1）"], ["任務", "週一"], ["LeetCode", "1"],
  ["第 1 週"], ["任務", "週一", "週二", "週三", "週四", "週五", "週六", "週日", "目標", "完成", "完成率"],
  ["日期", "10/5", "10/6", "10/7", "10/8", "10/9", "10/10", "10/11"],
  T("LeetCode", [1, "", 1, 1, 1, 1, 1], 6, 6),
  T("投遞", ["", 1, "", "", "", 1, ""], 2, 2, "", "10/15 投遞 Cedar Games", "沒有面試，感謝信"),
  ["本週合計", "100%", "", "", "", "", "", "", "18", "18", "100%"],
  ["", "", "", "", "", "", "", "", "", "", "", "", "面試算聯繫人脈？"],
  ["第 9 週"], ["任務", "週一"], ["日期", "12/21", "11/3"],
  T("LeetCode", [1, "", "", "", "", "", ""], 6, 1, "", "12/22 Juniper Energy"),
  ["本週合計"],
  ["第 9 週"], ["任務", "週一"], ["日期", "12/28", "11/3", "", "", "", "", "", "", "", "", "", "這週先專心準備系統設計"],
  T("LeetCode", ["", "", "", "", "", "", ""], 6, 0),
  ["本週合計"], ["", "", "", "", "", "", "", "", "", "", "", "", "1/18 出差，那週投遞 Fernway Travel"],
];

test("每週追蹤區塊", () => {
  const weeks = JH.parseTracker(ROWS, new Date(2026, 11, 25));
  assert.deepEqual(weeks.map((w) => [w.week, w.start, w.end, w.inProgress, w.future]), [
    [1, "2026-10-05", "2026-10-11", false, false],
    [2, "2026-12-21", "2026-12-27", true, false],
    [3, "2026-12-28", "2027-01-03", false, true],
  ]);
  const w1 = weeks[0];
  assert.deepEqual(w1.tasks.map((t) => [t.task, t.row]), [["LeetCode", 7], ["投遞", 8]]);
  assert.deepEqual([w1.planned, w1.done, w1.rate], [8, 8, 1]);
  assert.deepEqual(w1.tasks[0].daily, [1, 0, 1, 1, 1, 1, 1]);
  assert.deepEqual(w1.notes, ["10/15 投遞 Cedar Games ｜ 沒有面試，感謝信", "面試算聯繫人脈？"]);
  assert.deepEqual(weeks[2].notes, ["這週先專心準備系統設計", "1/18 出差，那週投遞 Fernway Travel"]);
  assert.equal(JH.currentWeek(weeks).week, 2);
});

test("跨年", () => {
  const rows = [
    ["第 1 週"], ["任務"], ["日期", "12/28"], T("LeetCode", Array(7).fill(1), 7, 7), ["本週合計"],
    ["第 2 週"], ["任務"], ["日期", "1/4"], T("LeetCode", Array(7).fill(1), 7, 7), ["本週合計"],
  ];
  assert.deepEqual(JH.parseTracker(rows, new Date(2027, 0, 6)).map((w) => w.start), ["2026-12-28", "2027-01-04"]);
});

test("漏斗、id、試算表連結", () => {
  const a = (stage, status) => ({ stage, status });
  assert.deepEqual(JH.funnel([a("投遞", "等待回覆"), a("人資一面", "未錄取"), a("二面", "進行中"), a("錄取", "錄取")]).map((f) => f[1]), [4, 3, 2, 1]);
  assert.match(JH.keyOf("範例科技", "SRE"), /^k[0-9a-z]+$/);
  assert.equal(JH.keyOf("Google ", "x"), JH.keyOf("google", "X"));
  assert.equal(JH.sheetIdFrom("https://docs.google.com/spreadsheets/d/1AbC_def-123456789012345/edit#gid=0"), "1AbC_def-123456789012345");
  assert.equal(JH.sheetIdFrom("not a link"), "");
  assert.deepEqual(JH.findValues({ range: "x", values: [["a"]] }), [["a"]]);
  assert.deepEqual(JH.findValues({ valueRanges: [{ values: [["b"]] }] }), [["b"]]);
  assert.equal(JH.cleanApp({ company: " X ", stage: "亂寫" }).stage, "投遞");
  assert.equal(JH.safeUrl("javascript:alert(1)"), "");
});

test("每週求職計畫小計", () => {
  const slots = [
    { when: "週一晚", task: "漏斗檢討", hours: 1, leetcode: 1 },
    { when: "週二晚", task: "中文行為模擬", hours: "0.5", leetcode: 0 },
    { when: "週三晚", hours: 1, leetcode: 1 },
    { when: "週四晚", hours: 0.75, leetcode: 1 },
    { when: "週五晚", hours: 0.75, leetcode: 1 },
    { when: "週六上午", hours: 3, leetcode: 0 },
    { when: "週六下午", hours: 3.75, leetcode: 1 },
    { when: "週日", hours: 2.75, leetcode: 1 },
  ];
  const t = JH.planTotals(slots);
  assert.deepEqual(t.weekday, { hours: 4, leetcode: 4 });
  assert.deepEqual(t.weekend, { hours: 9.5, leetcode: 2 });
  assert.deepEqual(t.total, { hours: 13.5, leetcode: 6 });
  assert.deepEqual(["週日", "星期天", "禮拜三早上", "通勤時間"].map(JH.slotDay), [6, 6, 2, -1]);
  assert.deepEqual(JH.cleanSlot({ when: " 週一 ", hours: -2, leetcode: "abc" }), { when: "週一", task: "", hours: 0, leetcode: 0 });
  assert.equal(JH.todayIndex(new Date(2026, 11, 25)), 4); // 2026/12/25 是週五
  assert.equal(JH.slotsForDay(slots, 5).length, 2);
});

test("面試復盤統計", () => {
  const retros = [
    { questions: [{ q: "介紹一個衝突", category: "行為題", rating: 2 }, { q: "設計短網址", category: "系統設計", rating: 4 }, { q: "", rating: 5 }] },
    { questions: [{ q: "為什麼離職", category: "行為題", rating: 3 }, { q: "K8s 怎麼排錯", category: "技術題" }, { q: "亂寫", category: "不存在", rating: 9 }] },
  ];
  const s = JH.retroStats(retros);
  assert.equal(s.interviews, 2);
  assert.equal(s.questions, 5);
  assert.equal(s.weakest.category, "行為題");
  assert.equal(s.weakest.avg, 2.5);
  assert.deepEqual(s.cats.map((c) => c.category), ["行為題", "系統設計", "其他", "技術題"]);
  assert.equal(JH.cleanQuestion({ category: "亂寫", rating: 9 }).rating, 5);
});

test("模擬面試依職缺彙整", () => {
  const list = [
    { company: "Orbit Payments", role: "BE", overall: 5, createdAt: "2026-12-01T10:00", feedback: { improvements: ["講結果"] } },
    { company: "orbit payments ", role: "be", overall: 7, createdAt: "2026-12-05T10:00", feedback: { improvements: ["先講結論"] } },
    { company: "Northwind Data", role: "DE", overall: 6, createdAt: "2026-12-03T10:00" },
  ];
  const g = JH.practiceByJob(list);
  assert.deepEqual(g.map((x) => [x.company, x.count, x.latest, x.best, x.change]), [["orbit payments", 2, 7, 7, 2], ["Northwind Data", 1, 6, 6, null]]);
  assert.equal(g[0].nextFix, "先講結論");
  assert.equal(g[0].lastDate, "2026-12-05");
});

test("LeetCode 紀錄與間隔複習", () => {
  assert.equal(JH.lcSlug("https://leetcode.com/problems/two-sum/description/"), "two-sum");
  assert.equal(JH.lcSlug("146. LRU Cache"), "lru-cache");
  assert.equal(JH.lcNextReview([{ date: "2026-12-20", status: "stuck" }]), "2026-12-21");
  assert.equal(JH.lcNextReview([{ date: "2026-12-20", status: "ac" }]), "2026-12-23");
  assert.equal(JH.lcNextReview([{ date: "2026-12-01", status: "ac" }, { date: "2026-12-10", status: "ac" }]), "2026-12-17");
  const probs = [
    { slug: "two-sum", difficulty: "Easy", tags: ["Array", "Hash Table"], lastStatus: "ac", reviewAt: "2026-12-24", attempts: [{ date: "2026-12-21", status: "ac" }] },
    { slug: "lru-cache", difficulty: "Medium", tags: ["Hash Table", "Linked List"], lastStatus: "stuck", reviewAt: "2026-12-26", attempts: [{ date: "2026-12-24", status: "stuck" }, { date: "2026-12-25", status: "stuck" }] },
  ];
  const st = JH.lcStats(probs, "2026-12-25");
  assert.deepEqual([st.solved, st.total, st.week, st.today, st.streak], [1, 2, 3, 1, 2]);
  assert.deepEqual(st.due.map((p) => p.slug), ["two-sum"]);
  assert.deepEqual(st.weak, ["Hash Table"]);
});

test("Gmail 求職信過濾", () => {
  assert.equal(JH.isNoiseSender("jobalerts-noreply@linkedin.com"), true);
  assert.equal(JH.isNoiseSender("newsletter@substack.com"), true);
  assert.equal(JH.isNoiseSender("recruiter@example.com"), false);
  assert.equal(JH.isNoiseSender("jobs-noreply@linkedin.com", "小明，您的應徵資料已傳送到 Maple Health"), false);
  assert.equal(JH.isNoiseSender("jobs-noreply@linkedin.com", "你好，立即應徵「Lark Robotics Applications Developer」"), true);
  assert.equal(JH.isNoiseSender("calendar-notification@google.com"), false);
  const body = "Thank you, looking forward to it.\n\n<someone@example.com> 於 2026年12月14日週一 下午9:01寫道：\nHi, good luck!\n> quoted";
  assert.equal(JH.stripQuoted(body).trim(), "Thank you, looking forward to it.");
  assert.equal(JH.stripQuoted("Hi\n> old\nThanks").trim(), "Hi\nThanks");
});

test("每週追蹤：貼上的表格、存檔與統計", () => {
  const paste = [
    "第 9 週\t\t\t\t\t\t\t\t\t\t",
    "任務\t週一\t週二\t週三\t週四\t週五\t週六\t週日\t目標\t完成\t完成率",
    "日期\t12/21\t11/3\t11/4\t11/5\t11/6\t11/7\t11/8\t\t\t",
    "LeetCode\t1\t\t\t\t\t\t\t6\t1\t17%",
    "改履歷和看職缺\t1\t1\t1\t\t\t\t\t2\t3\t150%",
    "投遞\t\t1\t\t\t\t\t\t2\t1\t50%",
    "本週合計\t未達 50%\t\t\t\t\t\t\t10\t5\t50%",
  ].join("\n");
  const weeks = JH.parseTracker(JH.tsvRows(paste), new Date(2026, 11, 25));
  assert.equal(weeks.length, 1);
  assert.equal(weeks[0].start, "2026-12-21");
  assert.equal(weeks[0].label, "第 9 週");
  const doc = JH.weekToDoc(weeks[0]);
  assert.deepEqual(doc.tasks[1], { task: "改履歷和看職缺", target: 2, daily: [1, 1, 1, 0, 0, 0, 0] });
  const [w] = JH.trackerWeeks([{ id: "2026-12-21", ...doc }], new Date(2026, 11, 25));
  assert.equal(w.week, 9);
  assert.equal(w.inProgress, true);
  // 和試算表一樣，超過目標的照算（改履歷 3/2）
  assert.deepEqual([w.planned, w.done], [10, 5]);
  assert.equal(JH.mondayOf("2026-12-25"), "2026-12-21");
  assert.equal(JH.trackStatus(0.4), "未達 50%");
});

test("LeetCode 題型輪替：練很多又剛練過的題型排後面", () => {
  const today = "2026-12-25";
  const many = Array.from({ length: 20 }, () => ({ tags: ["Array"], attempts: [{ date: today, result: "ac" }] }));
  const picks = new Set();
  for (let i = 0; i < 30; i++) for (const t of JH.lcPickTopics(many, 3, Math.random, today)) picks.add(t);
  assert.equal(picks.has("Array"), false);
  assert.ok(picks.size >= 5, "多按幾次應該會輪到不同題型");
  assert.deepEqual(JH.lcPickTopics([], 2, () => 0, today).length, 2);
});

test("弱項題型：沒自評時用 Claude 的分數", () => {
  const st = JH.retroStats([
    { questions: [{ q: "介紹專案", category: "行為題", rating: 0 }, { q: "設計短網址", category: "系統設計", rating: 4 }], review: { answers: [{ index: 0, score: 2 }] } },
    { questions: [{ q: "為什麼想來", category: "公司與動機" }], aiScores: [{ index: 0, score: 3 }] },
    { questions: [{ q: "沒評過", category: "技術題" }] },
  ]);
  assert.equal(st.rated, 3);
  assert.equal(st.byAi, 2);
  assert.equal(st.unrated, 1);
  assert.equal(st.weakest.category, "行為題");
});

test("SKILL.md 解析：拿掉標題和獨立使用時的段落", () => {
  const md = "---\nname: demo\ndescription: 示範\n---\n\n# 示範\n\n說明。\n\n## 規則\n- 一\n\n## 輸出（獨立使用時）\n用表格。\n### 細節\n不要出現\n\n## 之後\n保留";
  const p = JH.parseSkill(md);
  assert.equal(p.name, "demo");
  assert.equal(p.description, "示範");
  assert.equal(p.title, "示範");
  assert.ok(p.body.includes("## 規則") && p.body.includes("保留"));
  assert.ok(!p.body.includes("用表格") && !p.body.includes("不要出現") && !p.body.includes("# 示範"));
});

test("skills/ 的 SKILL.md 格式正確，而且 skills.js 跟它們一致", async () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const dir = path.join(__dirname, "..", "skills");
  // 只看資料夾：macOS 的 .DS_Store 之類的檔案不是 skill
  for (const name of fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
    const p = JH.parseSkill(fs.readFileSync(path.join(dir, name, "SKILL.md"), "utf8"));
    assert.equal(p.name, name);
    assert.ok(p.description.length > 20 && p.body.length > 50, name);
  }
  const items = JH.skillItems(JH.parseSkill(fs.readFileSync(path.join(dir, "mock-interviewer", "SKILL.md"), "utf8")).body);
  assert.deepEqual(Object.keys(items).sort(), ["bar", "eng", "exec", "friendly", "hm", "hr", "normal", "stress", "strict", "xfn"]);
  const { bundle } = await import(path.join(__dirname, "..", "scripts", "build-skills.mjs"));
  assert.equal(fs.readFileSync(path.join(__dirname, "skills.js"), "utf8"), bundle(), "skills.js 過期了：執行 node scripts/build-skills.mjs");
});
