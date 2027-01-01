# 職涯秘書 Career Personal Assistant

**中文** | [English](README.en.md)

**把每一次面試、每一件成果，累積成下一步的籌碼。**

在 claude.ai 上用的個人職涯助理，做成一個 Claude Artifact。求職時幫你找職缺、分析職缺、研究公司、準備題庫、追蹤面試；在職時幫你記錄工作戰績、復盤重要面談、練習技能。每週目標和語音模擬演練則是兩種時候都用得到。全部在同一個頁面。不用 API key，Claude 的呼叫走你自己的 claude.ai 帳號額度。

介面有**中文和英文**兩種，右上角一鍵切換（預設跟著瀏覽器語言）；切成英文後，Claude 的分析、模擬面試和回饋也都改用英文。

每個分析功能請 Claude 做事的方式都寫成公開的 [Claude skill](#ai-指示skills)（`SKILL.md`）：可以在頁面裡直接改成你要的面試官、教練和分析方式，也可以單獨拿到 claude.ai 或 Claude Code 使用。

![總覽](docs/screenshots/overview.png)

> 截圖用的是範例資料。

## 快速開始（不用寫程式，約 5 分鐘）

1. 安裝 [Claude 桌面版](https://claude.ai/download)，用你的 claude.ai 帳號登入（建議 Pro 以上）。
2. 打開桌面版上方的 **Code** 分頁，選一個空資料夾（例如在「文件」裡新增一個「職涯秘書」資料夾）。
3. 把下面這段話整段貼上送出，中間跳出詢問時按「允許」：

   > 幫我安裝職涯秘書：從 https://github.com/hjoru/career-personal-assistant 下載，讀 install/SKILL.md，照裡面的步驟裝到我的 claude.ai。

   Claude 會照 repo 裡的[安裝 skill](install/SKILL.md) 建立你的 artifact、驗證，最後給你連結。

4. 打開它給你的連結，到「我的檔案」**上傳履歷**、寫下想找的工作，就可以開始用了（見下一節）。

把連結加到瀏覽器書籤，之後直接打開就好，不用再開 Code 分頁。遇到問題請看[詳細步驟與常見問題](#怎麼啟用建立你自己的一份)。

### 第一件事：上傳履歷

職涯秘書所有的分析和練習都以你的履歷為依據，**沒有履歷，給出來的建議和題目就只會是通用版本**。打開後先到「我的檔案」做三件事：

1. **上傳履歷**：支援 PDF、Word（.docx）、.txt、.md，點選或拖曳進去就好。掃描檔讀不到字時，可以展開「看／修改讀出來的文字」直接貼上履歷內容。
2. **寫下想找的工作**：目標職稱、年資、地點、期望薪資、想去和不考慮的產業。寫完按「儲存」。寫得越具體，職缺評分和練習題目越準。
3. **按「請 Claude 整理」**：Claude 會把履歷和目標整理成一份個人檔案摘要，之後每個功能都會讀這份摘要。

![我的檔案：上傳履歷、寫下想找的工作、請 Claude 整理成求職檔案摘要](docs/screenshots/resume.png)

履歷會用在這些地方：

| 功能 | 怎麼用你的履歷 |
|---|---|
| 職缺評分與職缺分析 | 對照職缺要求，找出符合和要補強的地方、履歷該怎麼改 |
| 模擬演練 | 面試官依你的經歷出題、追問；回饋用你真實的經歷示範更好的回答 |
| 重要面談復盤 | 「更好的答法」用你自己的經驗寫，不會幫你編經歷 |
| 技能練習 | 依你的目標職缺決定推薦哪些題型 |

之後有新的工作成果，記在「工作戰績」就好，它們會跟履歷一起被參考，不用每次都重新上傳履歷。

履歷檔只在你的瀏覽器裡讀成文字，**原始檔不會上傳**，文字存在你自己的 artifact 資料庫，只有你看得到。

## 有哪些功能

| 頁面 | 做什麼 |
|---|---|
| **總覽** | 投遞與面試數字、本週完成率、今天的任務、即將到來的面試；一句話丟給「AI 幫我填」，它會分到對應的頁面 |
| **每週目標** | 像 Excel 的每週追蹤表：做完打勾、目標與完成率自動算、每週紀錄；可以從 Excel、Google 試算表、截圖匯入；還有每週時段計畫 |
| **技能練習** | LeetCode：依目標職缺和弱項每天推薦題目（題型輪替、不重複）、間隔複習、從 LeetCode 同步寫完的題目、請 Claude 看你的解法 |
| **工作戰績** | 隨手記工作成果，Claude 整理成 STAR 故事和履歷條目；可以附檔、從檔案或 Claude 對話一次找出多筆 |
| **機會追蹤** | 每家公司一列；指定日期區間從 Gmail 讀面試邀約、感謝信、拒絕信，比對後提出更新 |
| **重要面談復盤** | 面試或績效面談、薪資談判等重要面談後用說的，Claude 整理成復盤、逐題回饋與更好的答法；統計弱項題型；可以匯入以前的筆記 |
| **職缺與公司** | 找新職缺（LinkedIn 搜尋連結、Gmail 通知信）並評分；職缺板管理每個職缺的狀態；每個職缺請 Claude 做適配分析；公司研究與面試題庫。[詳細介紹 ↓](#職缺與公司研究) |
| **模擬演練** | Claude 當面試官，用語音一題一題問、會追問，結束後逐題 STAR 回饋；可選面試官角色和嚴苛程度，每輪自動存檔、可以暫停之後接著練。[詳細介紹 ↓](#模擬演練) |
| **我的檔案** | 上傳履歷、寫想找的工作、選 Claude 模型、換模型後重新分析全部資料；查看與修改每個分析功能的 AI 指示；個資保護設定（送給 AI 前先遮個資，[詳細介紹 ↓](#個資保護送出前先遮回來再換回)）。[詳細介紹 ↓](#ai-指示skills) |

<table>
<tr><td><img src="docs/screenshots/plan.png" alt="每週目標：每週追蹤表"></td><td><img src="docs/screenshots/company.png" alt="職缺與公司"></td></tr>
<tr><td align="center">每週目標：每週追蹤表</td><td align="center">職缺與公司：找新職缺、職缺板</td></tr>
<tr><td><img src="docs/screenshots/retro.png" alt="重要面談復盤"></td><td><img src="docs/screenshots/leetcode.png" alt="技能練習"></td></tr>
<tr><td align="center">重要面談復盤與弱項題型</td><td align="center">技能練習：LeetCode 推薦與複習</td></tr>
<tr><td><img src="docs/screenshots/pipeline.png" alt="機會追蹤"></td><td><img src="docs/screenshots/wins.png" alt="工作戰績"></td></tr>
<tr><td align="center">機會追蹤與 Gmail 同步</td><td align="center">工作戰績</td></tr>
<tr><td><img src="docs/screenshots/practice-live.png" alt="模擬演練"></td><td><img src="docs/screenshots/pii.png" alt="個資保護"></td></tr>
<tr><td align="center">模擬演練：語音面試與追問</td><td align="center">個資保護：送給 AI 前先遮個資</td></tr>
</table>

手機上是底部圖示導覽：

![手機版](docs/screenshots/mobile.png)

## 職缺與公司研究

從找職缺、決定投不投，到面試前研究公司和準備題目，都在同一頁。

### 找新職缺

![找新職缺](docs/screenshots/company.png)

- **LinkedIn 搜尋**：輸入關鍵字和地點，一鍵開好幾個 LinkedIn 搜尋分頁。
- **讀 Gmail 職缺通知信**：整理最近 3 天 LinkedIn 和 Cake 的職缺通知信。
- Cake、Yourator、104 也有搜尋連結，看到想要的職缺可以用職缺板的「＋ 加一個職缺」收進來。
- 收進來的職缺都由 Claude 依你的求職檔案打 0–100 分，附一句理由。

### 職缺板

![職缺板](docs/screenshots/jobboard.png)

- **上方四個數字**：
  - 可投遞
  - 已投遞（共幾間公司）
  - 分析過（其中推薦投遞但還沒投的有幾個）
  - 待決定
- **分頁**：近 3 天新的、待決定、可投遞、已投遞、不投、全部。也可以用公司名稱搜尋，或只看 75 分以上的。
- **每個職缺一列**：
  - 分數、分析結論（推薦投遞／可以投／不建議）、目前狀態、來源和日期。
  - 一鍵標成「可投遞」「已投遞」「不投」。按「已投遞」會自動加進機會追蹤。
- **機會追蹤裡的投遞也會出現在這裡**，可以補做分析。
- **自己加職缺**：按「＋ 加一個職缺」，貼上職缺描述（JD）就會分析。沒有 JD，Claude 會先上網找。

### 看分析：這個職缺適不適合你

![職缺分析](docs/screenshots/job-fit.png)

按「分析」或「看分析」，Claude 會對照你的履歷、求職目標和工作戰績，寫一份給你本人看的分析：

- **適配分數和結論**：推薦投遞、可以投、不建議，加一句話說明為什麼。
- **這個職缺實際在做什麼**。
- **你符合的地方／缺少或要補強的**：會引用 JD 和你履歷裡的實際內容。
- **履歷要放進的關鍵字**和**履歷怎麼改**：具體到哪一段要改什麼。
- **可以拿來講的戰績**：從你的工作戰績裡挑出適合這個職缺的故事。
- **面試前要準備的**、**要留意的地方**（年資要求、輪班、全遠端等），以及**可以問面試官的問題**。
- 分析上方有一排按鈕：重新分析、標成可投遞、已投遞、研究這家公司、模擬面試，看完可以直接做下一步。

#### 從分析直接跳到模擬演練

看完分析覺得要投，下一步通常是準備面試。在分析上方按「模擬面試」，會直接跳到[模擬演練](#模擬演練)，而且已經幫你設定好：

![從職缺分析跳到模擬面試](docs/screenshots/fit-to-practice.png)

- **職缺已經選好**：公司和職稱自動帶入，不用再輸入一次。
- **有題庫就直接用題庫**：如果這個職缺已經整理過面試題庫，「重點」會自動切到「題庫指定題」，下面列出所有題目，勾選想被問的就好；不勾的話，面試官會自己從題庫挑。
- **右邊列出面試官會參考的資料**，跟這個職缺有關的都會自動帶進去：
  - 職缺分析：面試官會照職缺描述出題，至少追問一題你「要補強的地方」，也會設計題目讓你有機會講分析建議的戰績；練完的回饋會檢查你的回答有沒有對準這個職缺。
  - 公司簡報：面試官至少會問一題你對公司的了解。
  - 面試題庫與方向：照這家公司的面試流程和題型出題。
  - 你的重要面談復盤：在這家公司真的被問過、當時答得不好的題目，會優先再問。
  - 這個職缺練過的紀錄：會針對上次的待改進處設計題目。
  - 每一項都可以按「查看」先複習。
- 還沒研究公司或整理題庫也能直接練，面試官會依職缺和你的履歷出題。右邊也會提醒你還缺哪些資料，建議先補齊再練。
- 選好面試官角色和嚴苛程度，按「開始面試」就開始。

建議的順序：**看分析 → 研究這家公司 → 整理面試題庫 → 模擬演練**。前面做得越完整，面試官問得越像那家公司。

### 公司研究與面試準備

![公司研究](docs/screenshots/company-research.png)

**認識這家公司**：Claude 上網整理一份面試前簡報，每個事實都附來源連結。
- 最上面是「面試前一定要知道的 5 件事」。
- 接著是公司在做什麼、近況、文化與工作方式、可能的風險。
- 上網搜尋時不會帶上你的履歷或個人資料。

![面試題庫](docs/screenshots/company-prep.png)

**面試方向與題庫**：Claude 整理這一關會怎麼面、準備重點，再整理成題目清單。
- 來源包括 Glassdoor、Blind、PTT、Dcard、面試趣上的真實面試心得，也會參考上面那份公司簡報。
- 題目依行為題、系統設計、技術題分類。
- 每題附上面試官想看什麼、回答方向。
- 有出處的附連結；依職缺推測的標「推測」。
- 按「用這份題庫練習」直接到[模擬演練](#模擬演練)，可以勾選要被問哪幾題。面試官也會參考公司簡報出題。

### 匯入以前的分析

以前在 Claude 或 Claude Code 分析過的職缺、研究過的公司，可以從這些來源匯進來，Claude 會分好類，存成職缺分析、公司簡報或題庫：
- 檔案：Claude Code 的 session（.jsonl）、Markdown、PDF、Word、Excel。
- claude.ai 的分享連結。
- 直接貼上文字。

## 模擬演練

用講的練習重要的對話，目前支援面試。Claude 扮演面試官，一次問一題，聽完你的回答會追問細節，像真的面試一樣。結束後教練看逐字稿，逐題給分數、STAR 檢查和「更好的回答示範」。

![模擬面試進行中](docs/screenshots/practice-live.png)

### 練之前：選職缺、面試官和難度

![模擬面試設定](docs/screenshots/practice-setup.png)

- **針對職缺練**：從投遞中的職缺、收藏的職缺或研究過的公司挑一個，也可以不填，當作通用練習。
- **面試官會先做功課**：右邊列出面試官會參考的資料。
  - 公司簡報：至少問一題考你對公司產品和近況的了解。
  - 題庫。
  - 重要面談復盤：你在這家公司真的被問過的題目，當時答得不好的會優先再問。
  - 你上次練這個職缺時的待改進處：會設計題目看你有沒有改過來。
- **重點**：混合、行為題、技術題、弱項加強（依復盤統計出的弱項題型出題），或從題庫勾選指定題目。
- **面試官角色**：

  | 角色 | 會問什麼 |
  |---|---|
  | 依關卡自動 | 依職缺和面試關卡決定 |
  | 招募人員／HR | 動機、經歷概述、期望薪資、文化契合 |
  | 用人主管 | 做過什麼、怎麼交出結果、跟團隊合不合 |
  | 資深工程師 | 技術深度、系統設計與取捨、除錯，會出小型設計題 |
  | 跨部門夥伴（PM／業務） | 溝通、把技術講給非技術的人聽、需求衝突 |
  | 高階主管（總監／VP） | 影響力、判斷、長期方向 |
  | Bar raiser | 每個例子追問到細節，確認是你本人做的 |

- **嚴苛程度**：
  - 友善：會給提示。
  - 一般：像真實面試。
  - 嚴格：沒數字、沒講自己做了什麼就追問到底。
  - 壓力面試：語氣冷淡，會質疑、打斷你；仍然保持專業，不會人身攻擊。
- **中文或英文**都可以。

### 面試中

- 按「回答」開始說，說完再按一次送出；也可以直接打字。
- 面試官的話會朗讀出來，想打斷可以直接按「回答」。
- 每一輪對話都**自動存檔**。中途要離開就按「暫停，之後再繼續」，直接關掉分頁也不會丟。
- 之後在「練習紀錄」點那場沒做完的面試，按「接著練」。面試官會記得前面聊過的內容，先把剛才的問題重問一次再繼續。
- 練完的場次也可以「接著這場再練」，面試官會問新的題目。
- **還沒練完也能先看回饋**：面試中按「先看目前回饋」，教練會先評已經回答的題目，告訴你接下來幾題可以馬上改進什麼，面試不會中斷。沒練完就暫停的場次，也可以在練習紀錄裡按「先分析目前的回答」。初步回饋不會算進分數統計，練完會再寫一份完整的。

### 練完：逐題回饋

![模擬面試回饋](docs/screenshots/practice-feedback.png)

- **整體分數與總評**，加上做得好的地方，和依重要性排序的「最該改的」。
- **表達**：贅字、長度、結構、自信。
- **對這家公司的理解**：答案有沒有連到這家公司和職缺，旁邊有一鍵回去複習公司研究的按鈕。
- **逐題回饋**：每題分數、STAR 四個元素有沒有講到、評語，以及用你履歷上真實經歷寫的「更好的回答示範」（不會幫你編經歷）。
- 選了特定面試官角色時，會站在那個角色的角度評估；壓力面試另外評你被質疑時有沒有守住重點。
- 一鍵記到本週追蹤表（「中文／英文模擬面試」+1）。

### 看進步

「各職缺的練習狀況」把同一個職缺的練習放在一起，可以看到：
- 練了幾次、最近和最高分數、跟第一次比進步多少。
- 下次該改什麼。

點任何一場都能看當時的逐題回饋和完整逐字稿。

> 需要麥克風：用 Chrome 或新版 Claude 桌面版打開 artifact。不能語音的環境一樣可以打字練。

## AI 指示（Skills）

每個分析功能請 Claude 做事的方式，都寫成一份 [Claude skill](https://docs.claude.com/en/docs/agents-and-tools/agent-skills/overview)（`SKILL.md`），放在 [`skills/`](skills/)。artifact 預設就用這些 SKILL.md，你也可以在「我的檔案 → AI 指示（Skills）」改成自己的版本。

<p align="center"><img src="docs/screenshots/skills-editor.png" alt="我的檔案：AI 指示（Skills）編輯" width="820"></p>

| Skill | 用在 |
|---|---|
| [`mock-interviewer`](skills/mock-interviewer/SKILL.md) | 模擬演練的面試官：怎麼問、怎麼追問、各種面試官角色與嚴苛程度 |
| [`interview-coach`](skills/interview-coach/SKILL.md) | 模擬演練結束後（或中途）的回饋 |
| [`interview-retro`](skills/interview-retro/SKILL.md) | 重要面談復盤：逐題回饋與補評分 |
| [`job-fit`](skills/job-fit/SKILL.md) | 看分析：這個職缺適不適合你 |
| [`job-scoring`](skills/job-scoring/SKILL.md) | 新職缺評分 |
| [`company-research`](skills/company-research/SKILL.md) | 認識這家公司（上網搜尋） |
| [`interview-prep`](skills/interview-prep/SKILL.md) | 面試題庫與方向（上網搜尋） |
| [`weekly-review`](skills/weekly-review/SKILL.md) | 總覽的本週檢討 |
| [`weekly-plan`](skills/weekly-plan/SKILL.md) | 設計或調整每週目標 |
| [`profile-summary`](skills/profile-summary/SKILL.md) | 整理個人檔案摘要 |
| [`leetcode-recommend`](skills/leetcode-recommend/SKILL.md) | 推薦今天的 LeetCode |
| [`leetcode-review`](skills/leetcode-review/SKILL.md) | 檢查 LeetCode 解法 |
| [`win-story`](skills/win-story/SKILL.md) | 工作戰績整理成 STAR 與履歷條目 |
| [`resume-highlights`](skills/resume-highlights/SKILL.md) | 戰績整理成履歷亮點 |

**可以怎麼改（例子）**
- 面試官：「每題都要我用英文再講一次重點」、「系統設計題一定要問到成本和監控」、「壓力面試時每題至少質疑一次」。
- 教練回饋：「更好的回答控制在 60 秒講得完」、「每題都指出一個可以加數字的地方」。
- 職缺分析：「我不考慮需要輪班的職缺，看到就直接列為不建議」、「多評估這家公司的遠端政策」。
- 公司研究：「多查台灣的員工評價」、「加一段這家公司的主要競爭對手」。
- 週檢討：「口吻嚴格一點，不要安慰我」。

**在 artifact 裡改**
- 選一個 skill，直接改內容後按「儲存」，下次用到就照你的版本做；畫面會標「已自訂」。
- 「還原成預設」會回到 repo 裡的 SKILL.md；也可以下載或匯入 SKILL.md。
- 你改的是「怎麼做」。程式會另外附上資料（你的檔案、逐字稿、公司和職缺等）和要回傳的格式（JSON 欄位），這兩部分不能改，所以改了指示也不會讓畫面壞掉。
- 改面試官角色或嚴苛程度時，保留 `- **標籤**（代碼）：說明` 的格式，代碼要跟選單一樣，程式才找得到。

**單獨拿去用**：每份 SKILL.md 都是完整的 Claude skill，可以放進 Claude Code 的 `~/.claude/skills/<名稱>/`，或在 claude.ai 的「設定 → 功能 → Skills」上傳，不用這個 artifact 也能用（例如直接在對話裡請 Claude 模擬面試）。標題有「（獨立使用時）」的段落只在單獨使用時生效，artifact 會略過。

**英文版**：每個 skill 另有一份 `SKILL.en.md`。介面切成英文時用英文版，你在英文介面改過的指示也會分開存，不會蓋掉中文版。

**改預設版本**：改 `skills/<名稱>/SKILL.md`（或 `SKILL.en.md`）後執行 `node scripts/build-skills.mjs`，它會重新產生 `artifact/skills.js`，再更新 artifact。測試會檢查兩者是否一致。

## 怎麼啟用（建立你自己的一份）

每個人要建立**自己的一份** artifact，資料才會存在你自己的帳號裡。直接打開別人的 artifact 連結是不能用的：資料庫設定成只有擁有者能讀寫，別人打開只看得到空殼、也存不了資料（這也是為了讓每個人的履歷和面試紀錄保持私密）。

### 你需要

- claude.ai 帳號（Pro 以上比較夠用；分析和模擬面試都會用到你的 Claude 額度）
- Claude Code，用同一個 claude.ai 帳號登入，而且能使用 Claude Artifacts 的工具（用來把檔案建立成你的 artifact）。不用另外安裝：[Claude 桌面版](https://claude.ai/download)上方的 **Code** 分頁就是 Claude Code。

### 方法一：Claude 桌面版（不用碰終端機）

就是上面的[快速開始](#快速開始不用寫程式約-5-分鐘)。如果 Claude 沒辦法自己下載，可以手動下載：

1. 到 [GitHub 頁面](https://github.com/hjoru/career-personal-assistant)，按綠色的 **Code → Download ZIP**，解壓縮。
2. 在桌面版的 **Code** 分頁選剛剛解壓縮出來的資料夾。
3. 貼上下面「方法二」第 2 步那段話。

### 方法二：終端機

1. 下載這個 repo，在資料夾裡打開 Claude Code：

   ```bash
   git clone https://github.com/hjoru/career-personal-assistant.git
   cd career-personal-assistant
   claude
   ```

2. 跟 Claude Code 說：

   > 把 `artifact/` 裡的 index.html、app.js、lib.js、pii.js、skills.js、i18n.js、i18n-en.js 建立成我的 artifact，標題「職涯秘書 Career Personal Assistant」，然後照 `artifact/capabilities.json` 宣告 capabilities。

   它會回你一個 `claude.ai/artifact/...` 連結。這份 artifact 一開始只有你看得到。

3. 打開連結，到「我的檔案」：上傳履歷、寫下想找的工作，再按「請 Claude 整理」產生個人檔案摘要。第一次用到 Claude、Gmail、Google 試算表時，claude.ai 會問你要不要允許。

### 常見問題

- **Claude Code 是什麼？要付費嗎？** 它是 Claude 處理檔案的模式，桌面版的 Code 分頁就是。用的是你原本 claude.ai 方案的額度，不用另外付費，也不用 API key。
- **跳出很多「要不要允許」？** 建立 artifact、讀檔案時都會問，按允許即可。它只會動你選的那個資料夾。
- **建立好之後還需要 Claude Code 嗎？** 不需要。之後只要打開 artifact 連結，在 claude.ai 網頁或桌面版都能用。只有更新版本時才會再用到。
- **可以分享給朋友用嗎？** 把這份 README 傳給他，請他照快速開始建立自己的一份。直接給他你的 artifact 連結，他看不到你的資料，也存不了自己的資料。
- **手機可以用嗎？** 可以，用手機瀏覽器打開連結並登入 claude.ai；語音模擬演練建議用電腦的 Chrome 或桌面版。
- **資料會被別人看到嗎？** 不會，只有你自己的帳號能讀寫。詳見[資料存在哪裡](#資料存在哪裡)。

### 選用的連接

| 想用的功能 | 要做的事 |
|---|---|
| 從 Gmail 更新機會追蹤、讀職缺通知信 | 在 claude.ai 的「設定 → 連接器」連上 **Gmail** |
| 從 Google 試算表匯入每週追蹤 | 在 claude.ai 連上 **Google Sheets**，到「我的檔案 → 其他設定」貼上試算表連結 |
| 同步 LeetCode、匯入 claude.ai 分享連結 | 安裝 [Claude in Chrome](https://claude.ai/chrome)。頁面會給你一段指令，貼到 Chrome 的 Claude 側邊欄執行，結果會自動寫回職涯秘書 |
| 語音模擬演練、用說的復盤 | 用 Chrome 或新版 Claude 桌面版打開 artifact，允許麥克風 |

### 之後要更新版本

repo 有新版本時，`git pull` 之後在 Claude Code 說「用 `artifact/` 的檔案更新我的職涯秘書 artifact」，並給它你的 artifact 連結。資料存在 artifact 的資料庫裡，更新程式不會影響資料；你在 artifact 裡改過的 AI 指示也會保留，沒改過的會換成新版的 SKILL.md。

## 資料存在哪裡

- 資料存在 claude.ai 上這個 artifact 的資料庫，跟 artifact 綁在一起；換電腦、換瀏覽器或在手機的 Claude app 打開，看到的都是同一份。
- 權限是只有擁有者能讀寫。把 artifact 分享給別人，對方也讀不到你的資料。
- 履歷檔在瀏覽器裡讀成文字後只存文字，原始檔不會上傳；工作戰績的圖片和 PDF 附件會存成 artifact 的檔案。
- 請 Claude 分析時，相關資料會送給 Claude 處理，跟你在 claude.ai 對話一樣。需要上網搜尋的分析（例如找職缺描述、公司研究）不會帶上你的履歷或個人資料。

### 個資保護：送出前先遮，回來再換回

「我的檔案」的「個資保護」預設開著。每次呼叫 Claude 之前，會先把能認出你或別人的資料換成代號（例如 `⟦NAME_1⟧`），Claude 的回覆（包括逐字出現的串流和 JSON）再換回原文。代號和原文的對照表只在這次呼叫的瀏覽器記憶體裡，不會送出、也不會存檔。

![我的檔案：個資保護設定，列出要遮的姓名和詞，「試試看」直接顯示送出去會變成什麼](docs/screenshots/pii.png)

標準是美國衛福部 [HIPAA Safe Harbor 的 18 類識別資訊](https://www.hhs.gov/hipaa/for-professionals/special-topics/de-identification/index.html)，只遮「能指認到某個人」的資料：

| 會遮 | 怎麼認 |
|---|---|
| 你的姓名和別名、其他要遮的詞 | 你在設定裡列的詞表；可以按「從履歷找出我的名字」自動建議 |
| 信件寄件人的姓名 | Gmail 標頭的顯示名稱（像公司名稱的不遮，例如「Contoso Recruiting」） |
| 身分證、居留證 | 內政部的檢查碼；檢查碼不對但前面寫了「身分證」也遮 |
| 電話、傳真 | NCC 電信編碼（09 開頭手機、02–08 市話）、`+` 國碼的國際格式 |
| Email、IP、信用卡、美國 SSN、密碼欄位 | 改寫自 [redact-pii](https://github.com/solvvy/redact-pii) 的通用規則（MIT），信用卡加上 Luhn 檢查碼 |
| 完整地址 | 遮區、路、段、巷、弄、號、樓，保留縣市 |
| 個人頁面網址 | LinkedIn `/in/`、GitHub、個人社群頁面；職缺和公司網址不遮 |
| 護照、健保卡號、病歷號、銀行帳號、證照字號、車牌、裝置序號、生日 | 看前後文的關鍵字 |

**刻意不遮的**：學校、公司、職稱、技能、年資、縣市、薪資、面試時間。這些是分析需要的，例如有些公司偏好特定學校，遮掉就看不出來。這和 HIPAA 原文有兩處不同：HIPAA 連城市都要遮，這裡保留城市，因為比對職缺地點需要；HIPAA 要求和個人有關的日期只留年份，這裡只對生日和履歷的任職期間這樣做，面試時間保留，掃信才能填進追蹤表。

**做不到的**：圖片裡的文字和照片沒辦法自動遮，所以附圖送出前會先提醒。詞表沒列到的人名（例如面試復盤裡寫的面試官全名）不一定遮得到。這是減少個資外流的保護，不是保證；資料實際怎麼被處理，還是看 AI 服務商的條款。

想確認實際送出什麼，可以勾「每次送出前先讓我看遮好的內容」，或在「試試看」貼一段文字。開了預覽之後，每次送出前會列出換掉了哪些個資，以及實際送給 Claude 的完整內容，確認後才送出；附圖時也會在這裡提醒。

![送出前確認：列出每個代號對應的原文，下面是實際會送給 Claude 的內容](docs/screenshots/pii-preview.png)

## 開發

```
artifact/
  index.html         頁面與樣式
  app.js             所有頁面的邏輯（呼叫 Claude、Gmail、資料庫）
  lib.js             不依賴瀏覽器的計算：追蹤表解析、LeetCode 複習排程、弱項統計等
  lib.test.js        lib.js 的測試：node --test artifact/lib.test.js
  pii.js             送給 AI 前的個資遮罩：找出個資、換成代號、回覆再換回
  pii.test.js        pii.js 的測試（全部是虛構資料）：node --test artifact/pii.test.js
  skills.js          由 skills/*/SKILL.md 與 SKILL.en.md 產生的預設 AI 指示（不要手改）
  i18n.js            中英切換：依對照表翻譯畫面上的文字，英文介面時請 Claude 用英文回答
  i18n-en.js         英文對照表（key 是畫面上的中文原文）
  capabilities.json  artifact 要宣告的 capabilities
skills/              每個分析功能的 SKILL.md 與英文版 SKILL.en.md（artifact 的預設 AI 指示）
install/             安裝 skill：AI 代理照 SKILL.md 把職涯秘書裝到使用者選的平台
  platforms/         每個平台一份安裝步驟、驗證與限制
web/                 網頁版的執行環境（使用者自備 API key），見 web/README.md
  canvas/canvas.html Gemini Canvas 的載入頁（由 scripts/build-canvas.mjs 產生）
.github/workflows/   pages.yml：手動把網頁版部署到 GitHub Pages
scripts/
  build-skills.mjs   把 skills/ 打包成 artifact/skills.js
  build-web.mjs      產生網頁版 web/dist/
  build-canvas.mjs   產生 Gemini Canvas 的載入頁
docs/screenshots/    README 的截圖（範例資料；en/ 是英文版）
```

## 授權

[MIT](LICENSE)：可以自由使用、修改、商用和轉發，保留版權聲明即可。
