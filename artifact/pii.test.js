// node --test artifact/pii.test.js
// 測試資料全部是虛構的。
// 範例不能用真實可能存在的資料：
// - 身分證、居留證：repo 裡不寫死有效的號碼，只在測試執行時用演算法補上檢查碼
// - 手機：執行時隨機產生；市話用台北不可能存在的 0000 開頭用戶號碼；美國電話用保留給虛構用途的 555-01xx
// - Email 和網域用保留的 .example；地址用虛構的路名
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("./pii.js");

const withCheck = (body) => { for (let d = 0; d <= 9; d++) if (P.twIdValid(body + d)) return body + d; };
const ID = withCheck("Q20000000"); // 身分證格式
const ARC = withCheck("Q80000000"); // 新式居留證格式
const BAD = ID.slice(0, -1) + ((+ID.at(-1) + 1) % 10); // 檢查碼錯一位
const r8 = String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
const MOBILE = `09${r8.slice(0, 2)}-${r8.slice(2, 5)}-${r8.slice(5)}`;
const MOBILE_COMPACT = MOBILE.replace(/-/g, "");

const masked = (text, opts) => P.createMasker(opts).mask(text);

test("檢查碼：身分證、新式居留證、信用卡", () => {
  assert.equal(P.twIdValid(ID), true);
  assert.equal(P.twIdValid(BAD), false);
  assert.equal(P.twIdValid(ARC), true);
  assert.equal(P.twIdValid("Q300000000"), false); // 第二碼不能是 3
  assert.equal(P.luhn("4111 1111 1111 1111"), true);
  assert.equal(P.luhn("4111 1111 1111 1112"), false);
});

test("固定格式：證號、電話、email、網址", () => {
  const out = masked(`身分證 ${ID}，手機 ${MOBILE}，市話 (02)0000-0000 分機 12，+1 415 555 0134，信箱 grant.chen@gmail.example，https://www.linkedin.com/in/fictional-demo-0x0/ 、github.com/fictional-demo-0x0`);
  assert.equal(out, "身分證 ⟦TW_ID_1⟧，手機 ⟦PHONE_1⟧，市話 ⟦PHONE_2⟧，⟦PHONE_3⟧，信箱 ⟦EMAIL_1⟧，⟦URL_1⟧ 、⟦URL_2⟧");
});

test("檢查碼不對、但前面寫了「身分證」也遮；隨便一串英數不遮", () => {
  assert.equal(masked("身分證字號：B123456789"), "身分證字號：⟦TW_ID_1⟧");
  assert.equal(masked("工單 B123456789 已處理"), "工單 B123456789 已處理");
});

test("公司信箱保留網域；公用信箱和個人網域整個遮", () => {
  assert.equal(masked("寄件人 emily.carter@contoso.com"), "寄件人 ⟦EMAIL_1⟧@contoso.com");
  assert.equal(masked("聯絡 someone@gmail.example"), "聯絡 ⟦EMAIL_1⟧");
  assert.equal(masked("hi@grantchen.example", { names: ["Grant Chen"] }), "⟦EMAIL_1⟧");
});

test("看關鍵字的類別：生日、護照、健保卡、病歷、證照、車牌、序號、帳號、密碼、傳真", () => {
  const out = masked([
    "生日：1990/05/12", "護照號碼 312345678", "健保卡號 0000 1234 5678", "病歷號：MR-20931",
    "Credential ID ABC12345XYZ", "車牌 ABC-1234", "S/N: C02XK1ZZJG5H", "銀行帳號：012-345-678901",
    "password: hunter2", "傳真 02-0000-0001", "MAC 00:1A:2B:3C:4D:5E", "IP 192.168.10.24", "年齡：92",
  ].join("\n"));
  assert.equal(out, [
    "生日：⟦DOB_1⟧", "護照號碼 ⟦PASSPORT_1⟧", "健保卡號 ⟦HEALTH_ID_1⟧", "病歷號：⟦MEDICAL_ID_1⟧",
    "Credential ID ⟦LICENSE_ID_1⟧", "車牌 ⟦PLATE_1⟧", "S/N: ⟦DEVICE_ID_1⟧", "銀行帳號：⟦ACCOUNT_1⟧",
    "password: ⟦CREDENTIAL_1⟧", "傳真 ⟦FAX_1⟧", "MAC ⟦DEVICE_ID_2⟧", "IP ⟦IP_1⟧", "年齡：⟦AGE_1⟧",
  ].join("\n"));
});

test("地址：遮區以下，保留縣市；英文地址也遮", () => {
  assert.equal(masked("通訊地址：106台北市大安區範例路四段100號5樓之2"), "通訊地址：⟦ADDRESS_1⟧台北市⟦ADDRESS_2⟧");
  assert.equal(masked("新竹縣竹北市示範六路10號"), "新竹縣竹北市⟦ADDRESS_1⟧");
  assert.equal(masked("住台北市大安區範例路四段 100 號 5 樓"), "住台北市⟦ADDRESS_1⟧");
  assert.equal(masked("5F., No. 100, Sec. 4, Example E. Rd., Da'an Dist., Taipei City"), "⟦ADDRESS_1⟧, Taipei City");
  assert.equal(masked("期望地點：台北市、新竹，可遠端"), "期望地點：台北市、新竹，可遠端");
});

test("分析需要的內容不遮：年份、年薪、技能、學校、公司、職稱", () => {
  const s = "2019–2023 北風科技股份有限公司 資深工程師，國立清水大學資工碩士，期望年薪 1500000，帶領 6 人團隊，Python、Go、Kubernetes，版本 1.2.3.4.5，2024-05-06 面試";
  assert.equal(masked(s), s);
});

test("姓名詞表：中英文、大小寫、空白和連字號互換，不會遮到別的字", () => {
  const m = P.createMasker({ names: ["陳志明", "志明", "Grant Chen", "Ya-Ting Lin"], terms: ["曙光計畫"] });
  assert.equal(
    m.mask("陳志明（GRANT CHEN）你好，志明。Ya Ting Lin 也參與曙光計畫。Grantham 不是人名。"),
    "⟦NAME_1⟧（⟦NAME_2⟧）你好，⟦NAME_3⟧。⟦NAME_4⟧ 也參與⟦TERM_1⟧。Grantham 不是人名。",
  );
});

test("同一個值用同一個代號；還原逐字正確", () => {
  const m = P.createMasker({ names: ["陳志明"] });
  const s = `陳志明 ${MOBILE_COMPACT}；再說一次：陳志明 ${MOBILE}`;
  const out = m.mask(s);
  assert.equal(out, "⟦NAME_1⟧ ⟦PHONE_1⟧；再說一次：⟦NAME_1⟧ ⟦PHONE_1⟧");
  assert.equal(m.unmask("你好 ⟦NAME_1⟧，電話 ⟦PHONE_1⟧"), `你好 陳志明，電話 ${MOBILE_COMPACT}`);
});

test("模型改寫代號格式時寬鬆還原；不認得的代號保留", () => {
  const m = P.createMasker({ names: ["Emily Carter"] });
  m.mask("Emily Carter");
  assert.equal(m.unmask("Hi ⟦ NAME_1 ⟧, 【NAME 1】, [[NAME-1]], ⟦NAME_9⟧, [Step 1]"), "Hi Emily Carter, Emily Carter, Emily Carter, ⟦NAME_9⟧, [Step 1]");
});

test("JSON 回覆每個字串都還原", () => {
  const m = P.createMasker({ names: ["李宜蓁"] });
  m.mask("招募顧問李宜蓁 yi.li@starriver.example");
  assert.deepEqual(m.unmaskDeep({ note: "聯絡人 ⟦NAME_1⟧", list: ["⟦EMAIL_1⟧@starriver.example"], n: 3, ok: true, x: null }), { note: "聯絡人 李宜蓁", list: ["yi.li@starriver.example"], n: 3, ok: true, x: null });
});

test("串流：代號被切成兩段時先不顯示，收完整再換回", () => {
  const m = P.createMasker({ names: ["陳志明"] });
  m.mask("陳志明");
  assert.equal(m.unmaskStream("你好 ⟦NAM"), "你好 ");
  assert.equal(m.unmaskStream("你好 ⟦NAME_1⟧，"), "你好 陳志明，");
});

test("對話陣列：每則訊息都遮；說明加在第一則", () => {
  const m = P.createMasker({ names: ["陳志明"] });
  const msgs = m.maskInput([{ role: "user", content: "候選人陳志明" }, { role: "assistant", content: "陳志明你好" }]);
  assert.deepEqual(msgs.map((x) => x.content), ["候選人⟦NAME_1⟧", "⟦NAME_1⟧你好"]);
  const noted = P.withNote(msgs, "zh");
  assert.ok(noted[0].content.includes("個資保護"));
  assert.equal(noted[1].content, "⟦NAME_1⟧你好");
});

test("任職期間只留年份", () => {
  assert.equal(P.yearsOnly("2019/03 – 2023/08 北風科技"), "2019 – 2023 北風科技");
  assert.equal(P.yearsOnly("2019.03-2023.08、2019年3月至2023年8月、民國108年3月"), "2019-2023、2019年至2023年、民國108年");
  assert.equal(P.yearsOnly("Mar 2019 – Present, March 5, 2020, 03/2021"), "2019 – Present, 2020, 2021");
  assert.equal(P.yearsOnly("2019–2023，帶領 6 人，3 年經驗"), "2019–2023，帶領 6 人，3 年經驗");
});

test("寄件人顯示名稱：像人名才遮，公司和通知不遮", () => {
  assert.deepEqual(
    ["Emily Carter", "李宜蓁", "Emily from Contoso", "Tom (Contoso)", "Contoso Recruiting", "星河人力", "LinkedIn", "Northwind Talent Team", "no-reply", "jobs@contoso"].map(P.personFromDisplay),
    ["Emily Carter", "李宜蓁", "Emily", "Tom", "", "", "", "", "", ""],
  );
});

test("從履歷推出本人姓名", () => {
  const cv = "陳志明 Grant Chen\n資深後端工程師｜台北\ngrant.chen@example.com｜linkedin.com/in/grant-chen-0x0\n\n## 經歷\n北風科技";
  assert.deepEqual(P.suggestNames(cv), ["陳志明", "志明", "Grant Chen", "Grant"]);
  assert.deepEqual(P.suggestNames("RESUME\n姓名：林雅婷\nName: Ya-Ting Lin"), ["林雅婷", "雅婷", "Ya-Ting Lin", "Ya-Ting"]);
});

test("API key 與存取權杖遮罩（Claude、Google、AWS、GitHub、OpenAI、Bearer）", () => {
  // 動態組裝完全虛構的測試字串，避免觸發靜態金鑰掃描
  const fakeClaude = ["sk", "ant", "api03", "FakeTestKey1234567890abcdef"].join("-");
  const fakeGoogle = "AIza" + "Fake0Key1234567890abcdefghijABCDEFG".slice(0, 35);
  const fakeAwsId = "AKIA" + "IOSFODNN7EXAMPLE";
  const fakeAwsSecret = "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY";
  const fakeGh = "ghp_" + "FakeToken1234567890abcdEF";
  const fakeOpenAi = ["sk", "proj", "FakeOpenAiKey1234567890abcd"].join("-");
  const fakeBearer = "eyJhbGciOiJIUzI1NiIsFakeToken1234567890";

  const src = [
    `Claude: ${fakeClaude}`,
    `Google: ${fakeGoogle}`,
    `AWS: ${fakeAwsId}`,
    `aws_secret_access_key = ${fakeAwsSecret}`,
    `GitHub: ${fakeGh}`,
    `OpenAI: ${fakeOpenAi}`,
    `Authorization: Bearer ${fakeBearer}`,
    "api_key=myCustomSecretValue12345",
  ].join("\n");

  const m = P.createMasker();
  const out = m.mask(src);
  for (const raw of [fakeClaude, fakeGoogle, fakeAwsId, fakeAwsSecret, fakeGh, fakeOpenAi, fakeBearer, "myCustomSecretValue12345"]) {
    assert.ok(!out.includes(raw), `should mask ${raw.slice(0, 8)}...`);
  }
  assert.equal(out, [
    "Claude: ⟦API_KEY_1⟧",
    "Google: ⟦API_KEY_2⟧",
    "AWS: ⟦API_KEY_3⟧",
    "aws_secret_access_key = ⟦API_KEY_4⟧",
    "GitHub: ⟦API_KEY_5⟧",
    "OpenAI: ⟦API_KEY_6⟧",
    "Authorization: Bearer ⟦API_KEY_7⟧",
    "api_key=⟦API_KEY_8⟧",
  ].join("\n"));
  assert.equal(m.unmask(out), src);
});

