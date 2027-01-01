# Career Personal Assistant (職涯秘書)

[中文](README.md) | **English**

**Turn every interview and every win into leverage for your next move.**

A personal career assistant that runs on claude.ai, built as a single Claude Artifact. When you're exploring opportunities, it helps you find and analyze roles, research companies, build question banks and track conversations. While you're employed, it helps you log work wins, debrief important conversations and practice skills. Weekly goals and voice mock practice are useful either way. Everything lives on one page. There's no API key: Claude calls run on your own claude.ai plan.

The interface comes in **English and Chinese**. Switch with one click in the top-right corner (it defaults to your browser language). In English mode, Claude's analyses, mock interviews and feedback are in English too.

The instructions behind every analysis are published as [Claude skills](#ai-instructions-skills) (`SKILL.md`). You can rewrite the interviewer, coach and analysis right inside the page, or use the skills on their own in claude.ai or Claude Code.

![Overview](docs/screenshots/en/overview.png)

> Screenshots use fictional sample data.

## Quick start (no coding, about 5 minutes)

1. Install the [Claude desktop app](https://claude.ai/download) and sign in with your claude.ai account (Pro or above recommended).
2. Open the **Code** tab at the top of the app and pick an empty folder (for example, create a "Career Assistant" folder in Documents).
3. Paste this whole message and send it. Click "Allow" when asked:

   > Install Career Personal Assistant for me: download https://github.com/hjoru/career-personal-assistant, read install/SKILL.md and follow its steps to set it up on my claude.ai.

   Claude follows the repo's [install skill](install/SKILL.md): it creates your artifact, checks it works, and gives you the link.

4. Open the link, go to **Profile**, **upload your resume** and describe what you're looking for, and you're ready (see the next section).

Bookmark the link and open it directly from then on; you won't need the Code tab again. If anything goes wrong, see [detailed steps and FAQ](#setup-create-your-own-copy).

### First thing: upload your resume

Every analysis and practice session builds on your resume. **Without one, suggestions and questions stay generic.** Open the page and do three things under **Profile**:

1. **Upload your resume**: PDF, Word (.docx), .txt or .md; click or drag it in. If a scanned file can't be read, expand "View / edit the extracted text" and paste your resume.
2. **Describe what you're looking for**: target roles, experience, location, expected salary, industries you want and deal-breakers. Click "Save". The more specific, the better the role scores and practice questions.
3. **Click "Ask Claude to organize"**: Claude condenses your resume and goals into a profile summary that every feature reads afterwards.

![Profile: upload a resume, describe what you want, let Claude write the profile summary](docs/screenshots/en/resume.png)

Where your resume is used:

| Feature | How it uses your resume |
|---|---|
| Role scoring and role analysis | Compares the requirements with your background: matches, gaps, and how to edit your resume |
| Mock Practice | The interviewer asks and follows up based on your experience; feedback shows stronger answers using your real experience |
| Debriefs | "Better answers" are written from your own experience; nothing is invented |
| Skills Practice | Your target roles decide which topics are recommended |

When you have new results at work, log them in **Wins**. They're considered alongside your resume, so you don't need to re-upload it.

Your resume is read into text inside your browser. **The original file is never uploaded**; the text is stored in your own artifact's database, visible only to you.

## Features

| Page | What it does |
|---|---|
| **Overview** | Pipeline and conversation counts, this week's completion, today's tasks, upcoming conversations; type a sentence into "AI fill-in" and it files each item on the right page |
| **Goals** | A spreadsheet-like weekly tracker: tick when done, targets and rates calculated automatically, weekly history; import from Excel, Google Sheets or screenshots; plus a recurring weekly schedule |
| **Skills** | LeetCode: daily recommendations based on target roles and weak spots (rotating topics, no repeats), spaced review, syncing solved problems from LeetCode, and Claude reviewing your solution |
| **Wins** | Jot down work results; Claude turns them into STAR stories and resume bullets; attach files, or extract several wins at once from files or Claude conversations |
| **Pipeline** | One row per company; read invitations, thank-you and rejection emails from Gmail for a date range and get proposed updates |
| **Debriefs** | After an interview or another important conversation (performance review, salary negotiation), talk it through; Claude writes the debrief, per-question feedback and stronger answers; weak question types are tracked; import past notes |
| **Roles** | Find new roles (LinkedIn search links, Gmail alerts) with scores; a role board for each role's status; Claude analyzes fit for any role; company research and question banks. [More ↓](#roles-and-company-research) |
| **Mock** | Claude plays the interviewer by voice, one question at a time with follow-ups, then gives per-question STAR feedback; choose the interviewer role and strictness; every turn is autosaved and you can pause and resume. [More ↓](#mock-practice) |
| **Profile** | Upload your resume, describe what you want, choose a Claude model, re-analyze everything after switching models; view and edit the AI instructions for each feature; privacy protection settings (personal details are hidden before anything goes to the AI, [more ↓](#privacy-protection-hide-before-sending-restore-on-the-way-back)). [More ↓](#ai-instructions-skills) |

<table>
<tr><td><img src="docs/screenshots/en/plan.png" alt="Goals: weekly tracker"></td><td><img src="docs/screenshots/en/company.png" alt="Roles & Companies"></td></tr>
<tr><td align="center">Goals: weekly tracker</td><td align="center">Roles: find new roles, role board</td></tr>
<tr><td><img src="docs/screenshots/en/retro.png" alt="Debriefs"></td><td><img src="docs/screenshots/en/leetcode.png" alt="Skills Practice"></td></tr>
<tr><td align="center">Debriefs and weak question types</td><td align="center">Skills: LeetCode picks and review</td></tr>
<tr><td><img src="docs/screenshots/en/pipeline.png" alt="Pipeline"></td><td><img src="docs/screenshots/en/wins.png" alt="Work Wins"></td></tr>
<tr><td align="center">Pipeline with Gmail sync</td><td align="center">Work wins</td></tr>
<tr><td><img src="docs/screenshots/en/practice-live.png" alt="Mock practice"></td><td><img src="docs/screenshots/en/pii.png" alt="Privacy protection"></td></tr>
<tr><td align="center">Mock practice: voice interview with follow-ups</td><td align="center">Privacy protection: personal details hidden before AI</td></tr>
</table>

On a phone, navigation moves to icons at the bottom:

![Mobile](docs/screenshots/en/mobile.png)

## Roles and company research

From finding roles and deciding whether to pursue them to researching the company and preparing questions, it's all on one page.

### Find new roles

![Find new roles](docs/screenshots/en/company.png)

- **Search LinkedIn**: enter keywords and a location to open several LinkedIn searches at once.
- **Read Gmail job alerts**: collects LinkedIn and Cake alert emails from the last 3 days.
- Cake, Yourator and 104 have search links too; when you find a role you like, add it with "+ Add a role" on the role board.
- Every collected role gets a 0–100 score from Claude against your profile, with a one-line reason.

### Role board

![Role board](docs/screenshots/en/jobboard.png)

- **Four numbers at the top**:
  - Ready
  - Applied (number of companies)
  - Analyzed (how many recommended roles you haven't pursued yet)
  - Undecided
- **Tabs**: New (3 days), Undecided, Ready, Applied, Pass, All. Search by company name, or show only 75+.
- **One row per role**:
  - Score, verdict (Recommended / Worth pursuing / Not recommended), status, source and date.
  - Mark it Ready, Applied or Pass in one click. "Applied" adds it to the Pipeline automatically.
- **Roles from the Pipeline appear here too**, so you can analyze them later.
- **Add your own**: click "+ Add a role" and paste the job description (JD) to analyze it. Without a JD, Claude searches the web first.

### View analysis: is this role a fit?

![Role analysis](docs/screenshots/en/job-fit.png)

Click "Analyze" or "View analysis" and Claude compares the role with your resume, goals and work wins, writing an analysis addressed to you:

- **Fit score and verdict**: Recommended, Worth pursuing or Not recommended, with a one-line reason.
- **What the role actually does**.
- **Where you match / gaps to close**, quoting the JD and your resume.
- **Keywords to emphasize** and **resume edits**, down to which section to change.
- **Wins to talk about**: stories from your work wins that suit this role.
- **What to prepare**, **watch-outs** (experience requirements, shift work, fully remote and so on), and **questions to ask the interviewer**.
- A row of buttons above the analysis: Re-analyze, Mark as Ready, Applied, Research this company, Mock interview, so you can take the next step right away.

#### Jump from the analysis straight into mock practice

If the analysis says go, the next step is usually interview prep. Click "Mock interview" above the analysis to jump to [Mock Practice](#mock-practice) with everything set up:

![From role analysis to mock interview](docs/screenshots/en/fit-to-practice.png)

- **The role is already selected**: company and title are filled in.
- **The question bank is used if there is one**: if you've built a bank for this role, Focus switches to "From question bank" and lists every question; tick the ones you want to be asked, or leave them unticked and the interviewer picks from the bank.
- **The right side lists what the interviewer will use**, with everything related to this role brought in automatically:
  - Role analysis: questions follow the job description, at least one probes a gap, and some are designed to let you tell the suggested wins; the feedback checks whether your answers fit this role.
  - Company brief: at least one question tests your understanding of the company.
  - Question bank and angle: questions follow the company's interview process and style.
  - Your debriefs: questions you were really asked at this company and answered poorly come up first.
  - Past practice for this role: questions target last time's improvement points.
  - Click "View" on any item to review it first.
- You can practice even without research or a question bank; the interviewer works from the role and your resume. The right side also tells you what's missing so you can fill it in first.
- Choose the interviewer role and strictness, then click "Start interview".

Suggested order: **View analysis → Research the company → Build the question bank → Mock practice**. The more complete the earlier steps, the more the interviewer sounds like that company.

### Company research and interview prep

![Company research](docs/screenshots/en/company-research.png)

**Know the company**: Claude searches the web and writes a pre-interview brief with a source link for every fact.
- It starts with "5 things to know before the interview".
- Then what the company does, recent news, culture and ways of working, and possible risks.
- Your resume and personal data are never included in web searches.

![Question bank](docs/screenshots/en/company-prep.png)

**Interview angle and question bank**: Claude describes how this round works and what to prepare, then turns it into a question list.
- Sources include real interview reports on Glassdoor, Blind and local forums, plus the company brief above.
- Questions are grouped into behavioral, system design and technical.
- Each comes with what the interviewer is looking for and an answer angle.
- Sourced questions link to the source; ones inferred from the role are marked "Inferred".
- Click "Practice with this bank" to go to [Mock Practice](#mock-practice) and choose which questions to be asked. The interviewer also draws on the company brief.

### Import past analyses

Roles you analyzed and companies you researched in Claude or Claude Code can be imported from these sources; Claude sorts them into role analyses, company briefs or question banks:
- Files: Claude Code sessions (.jsonl), Markdown, PDF, Word, Excel.
- claude.ai share links.
- Pasted text.

## Mock practice

Practice important conversations out loud; interviews are supported today. Claude plays the interviewer, asks one question at a time and follows up on details like a real interviewer. Afterwards a coach reads the transcript and gives each question a score, a STAR check and a model answer.

![Mock interview in progress](docs/screenshots/en/practice-live.png)

### Before you start: role, interviewer and difficulty

![Mock interview setup](docs/screenshots/en/practice-setup.png)

- **Practice for a role**: pick from roles you're pursuing, saved roles or researched companies, or leave it blank for general practice.
- **The interviewer does their homework**: the right side lists what they'll use.
  - Company brief: at least one question on the company's product and recent news.
  - Question bank.
  - Debriefs: questions you were really asked at this company, with weak answers revisited first.
  - Last time's improvement points for this role: questions to see whether you've fixed them.
- **Focus**: mixed, behavioral, technical, weak spots (based on weak question types from your debriefs), or chosen questions from the bank.
- **Interviewer role**:

  | Role | What they ask |
  |---|---|
  | Auto by round | Decided from the role and interview round |
  | Recruiter / HR | Motivation, career overview, salary expectations, culture fit |
  | Hiring manager | What you've done, how you deliver results, team fit |
  | Senior engineer | Technical depth, system design and trade-offs, debugging; small design problems |
  | Cross-functional partner (PM / sales) | Communication, explaining technical things to non-technical people, conflicting requirements |
  | Executive (director / VP) | Influence, judgment, long-term direction |
  | Bar raiser | Digs into every example until it's clear you did it yourself |

- **Strictness**:
  - Friendly: gives hints.
  - Normal: like a real interview.
  - Strict: keeps digging when there are no numbers or no personal contribution.
  - Stress: cool and blunt, challenges and interrupts you; stays professional and never personal.
- **English or Mandarin**: the interview language defaults to the interface language and can be changed per session.

### During the interview

- Press "Answer" to start speaking and press again to send, or just type.
- The interviewer's lines are read aloud; press "Answer" to interrupt.
- Every turn is **autosaved**. Click "Pause for later" to leave mid-way; closing the tab loses nothing either.
- Later, open the unfinished session under practice history and click "Continue". The interviewer remembers the conversation and re-asks the last question before moving on.
- Finished sessions can also be continued with "Continue this session"; the interviewer asks new questions.
- **Feedback before you're done**: click "Feedback so far" during the interview and the coach reviews the answers so far and tells you what to improve in the next few questions, without interrupting the interview. Paused sessions also have "Analyze answers so far" in the history. Interim feedback isn't counted in score stats; a full report is written when you finish.

### Afterwards: per-question feedback

![Mock interview feedback](docs/screenshots/en/practice-feedback.png)

- **Overall score and summary**, what went well, and what to fix first, by importance.
- **Delivery**: filler words, length, structure, confidence.
- **Understanding of the company**: whether answers tied back to the company and role, with a one-click link to review the company research.
- **Per-question feedback**: a score for each question, which STAR parts were covered, comments, and a model answer built from real experience on your resume (never invented).
- With a specific interviewer role, the evaluation takes that role's perspective; stress interviews also assess whether you stayed on point when challenged.
- One click logs it to the weekly tracker ("Mandarin / English mock interview" +1).

### Track progress

"Practice by role" groups sessions for the same role so you can see:
- How many times you've practiced, the latest and best scores, and how far you've improved since the first.
- What to change next time.

Click any session to see its per-question feedback and full transcript.

> Needs a microphone: open the artifact in Chrome or the latest Claude desktop app. Where voice isn't available, you can type.

## AI instructions (Skills)

The instructions behind every analysis are written as a [Claude skill](https://docs.claude.com/en/docs/agents-and-tools/agent-skills/overview) (`SKILL.md`) in [`skills/`](skills/). Each skill has a Chinese `SKILL.md` and an English `SKILL.en.md`. The artifact uses the version matching the interface language, and you can replace it with your own under **Profile → AI instructions (Skills)**.

<p align="center"><img src="docs/screenshots/en/skills-editor.png" alt="Profile: editing AI instructions (Skills)" width="820"></p>

| Skill | Used in |
|---|---|
| [`mock-interviewer`](skills/mock-interviewer/SKILL.en.md) | The mock interviewer: how to ask and follow up, interviewer roles and strictness |
| [`interview-coach`](skills/interview-coach/SKILL.en.md) | Feedback after (or during) mock practice |
| [`interview-retro`](skills/interview-retro/SKILL.en.md) | Debriefs: per-question feedback and scoring |
| [`job-fit`](skills/job-fit/SKILL.en.md) | View analysis: is this role a fit? |
| [`job-scoring`](skills/job-scoring/SKILL.en.md) | Scoring new roles |
| [`company-research`](skills/company-research/SKILL.en.md) | Know the company (web search) |
| [`interview-prep`](skills/interview-prep/SKILL.en.md) | Interview angle and question bank (web search) |
| [`weekly-review`](skills/weekly-review/SKILL.en.md) | The weekly review on Overview |
| [`weekly-plan`](skills/weekly-plan/SKILL.en.md) | Designing or adjusting weekly goals |
| [`profile-summary`](skills/profile-summary/SKILL.en.md) | Writing the profile summary |
| [`leetcode-recommend`](skills/leetcode-recommend/SKILL.en.md) | Today's LeetCode picks |
| [`leetcode-review`](skills/leetcode-review/SKILL.en.md) | Reviewing a LeetCode solution |
| [`win-story`](skills/win-story/SKILL.en.md) | Turning a work win into STAR and resume bullets |
| [`resume-highlights`](skills/resume-highlights/SKILL.en.md) | Turning wins into resume highlights |

**Ideas for edits**
- Interviewer: "After each answer, ask me to restate the key point in one sentence", "Always ask about cost and monitoring in system design", "In stress mode, challenge every answer at least once".
- Coach feedback: "Keep model answers under 60 seconds", "Point out one place per answer where a number would help".
- Role analysis: "I won't take shift work; mark those Not recommended", "Look harder at the company's remote policy".
- Company research: "Add a section on main competitors".
- Weekly review: "Be stricter; don't reassure me".

**Editing in the artifact**
- Pick a skill, edit it and click "Save"; it's used from the next call and marked "Customized".
- "Restore default" goes back to the repo's SKILL.md; you can also download or import a SKILL.md.
- Edits made in the English interface are stored separately from the Chinese ones, so neither overwrites the other.
- You're editing the *how*. The app separately adds the data (your profile, transcript, company and role) and the response format (JSON fields), which can't be edited, so changing instructions won't break the page.
- When editing interviewer roles or strictness, keep the `- **Label** (code): description` format with the same codes as the menus so the app can find them.

**Using them on their own**: every SKILL.md is a complete Claude skill. Put it in Claude Code's `~/.claude/skills/<name>/`, or upload it under Settings → Capabilities → Skills on claude.ai, and use it without this artifact (for example, ask Claude for a mock interview in a chat). Sections titled "(standalone use)" only apply when used on their own; the artifact skips them.

**Changing the defaults**: edit `skills/<name>/SKILL.md` or `SKILL.en.md`, then run `node scripts/build-skills.mjs` to regenerate `artifact/skills.js`, and update the artifact. The tests check that the two are in sync.

## Setup (create your own copy)

Everyone creates **their own copy** of the artifact so data is stored in their own account. Opening someone else's artifact link doesn't work: the database is owner-only, so others see an empty shell and can't save anything (which also keeps everyone's resume and interview records private).

### You need

- A claude.ai account (Pro or above is more comfortable; analyses and mock interviews use your Claude quota)
- Claude Code, signed in with the same claude.ai account, with access to the Claude Artifacts tools (used to create the artifact from the files). No separate install: the **Code** tab in the [Claude desktop app](https://claude.ai/download) is Claude Code.

### Option 1: Claude desktop app (no terminal)

This is the [quick start](#quick-start-no-coding-about-5-minutes) above. If Claude can't download the files itself, download them manually:

1. On the [GitHub page](https://github.com/hjoru/career-personal-assistant), click the green **Code → Download ZIP** and unzip it.
2. In the desktop app's **Code** tab, pick the unzipped folder.
3. Paste the message from step 2 of Option 2 below.

### Option 2: terminal

1. Download the repo and open Claude Code in the folder:

   ```bash
   git clone https://github.com/hjoru/career-personal-assistant.git
   cd career-personal-assistant
   claude
   ```

2. Tell Claude Code:

   > Create my artifact from index.html, app.js, lib.js, pii.js, skills.js, i18n.js and i18n-en.js in `artifact/`, titled "職涯秘書 Career Personal Assistant", then declare capabilities from `artifact/capabilities.json`.

   It replies with a `claude.ai/artifact/...` link. The artifact starts out visible only to you.

3. Open the link and go to **Profile**: upload your resume, describe what you're looking for, and click "Ask Claude to organize" to create your profile summary. The first time the page uses Claude, Gmail or Google Sheets, claude.ai asks for permission.

### FAQ

- **What is Claude Code? Does it cost extra?** It's Claude's mode for working with files; the Code tab in the desktop app is Claude Code. It uses your existing claude.ai plan, with no extra cost and no API key.
- **Lots of permission prompts?** Creating the artifact and reading files ask for permission; click Allow. It only touches the folder you picked.
- **Do I still need Claude Code afterwards?** No. Just open the artifact link in claude.ai on the web or in the desktop app. You only need it again to update.
- **Can I share it with a friend?** Send them this README and have them create their own copy. If you share your artifact link, they can't see your data or save their own.
- **Does it work on a phone?** Yes: open the link in a mobile browser and sign in to claude.ai. For voice mock practice, Chrome or the desktop app on a computer works best.
- **Can anyone else see my data?** No; only your account can read or write it. See [Where your data lives](#where-your-data-lives).

### Optional connections

| To use | Do this |
|---|---|
| Update the Pipeline from Gmail, read job alerts | Connect **Gmail** under Settings → Connectors on claude.ai |
| Import the weekly tracker from Google Sheets | Connect **Google Sheets** on claude.ai and paste the sheet link under Profile → Other settings |
| Sync LeetCode, import claude.ai share links | Install [Claude in Chrome](https://claude.ai/chrome). The page gives you instructions to paste into the Claude side panel in Chrome, and results are written back automatically |
| Voice mock practice, voice debriefs | Open the artifact in Chrome or the latest Claude desktop app and allow the microphone |

### Updating later

When the repo has a new version, run `git pull`, then tell Claude Code "Update my Career Personal Assistant artifact with the files in `artifact/`" and give it your artifact link. Data lives in the artifact's database, so updating the code doesn't affect it. AI instructions you customized are kept; ones you didn't change switch to the new SKILL.md.

## Where your data lives

- Data is stored in this artifact's database on claude.ai and stays with the artifact. Switch computers, browsers or open it in the Claude mobile app and you see the same data.
- Access is owner-only. Sharing the artifact doesn't give anyone access to your data.
- Your resume is read into text in the browser and only the text is stored; the original file is never uploaded. Images and PDFs attached to work wins are stored as artifact files.
- When Claude analyzes something, the relevant data is sent to Claude, just like a claude.ai conversation. Analyses that search the web (finding job descriptions, company research) never include your resume or personal data.

### Privacy protection: hide before sending, restore on the way back

"Privacy protection" in Profile is on by default. Before every call to Claude, details that could identify you or someone else are replaced with placeholders (such as `⟦NAME_1⟧`), and Claude's reply (streamed text and JSON included) is switched back to the original. The table that maps placeholders to the original text lives only in the browser's memory for that one call. It is never sent or saved.

![Profile: privacy protection settings with the names and words to hide; "Try it" shows what would be sent](docs/screenshots/en/pii.png)

The standard is the [18 identifiers of the HIPAA Safe Harbor method](https://www.hhs.gov/hipaa/for-professionals/special-topics/de-identification/index.html) from the US Department of Health and Human Services. Only details that can point to a specific person are hidden:

| Hidden | How it's found |
|---|---|
| Your name and nicknames, other words you list | The lists in settings; "Find my name in my resume" suggests entries |
| Email senders' names | Display names in Gmail headers (names that look like a company, such as "Contoso Recruiting", are kept) |
| Taiwan ID and resident certificate numbers | The Ministry of the Interior checksum; also hidden when the checksum fails but the text says it is an ID |
| Phone and fax numbers | Taiwan's NCC numbering plan (09 mobile, 02–08 landline) and international `+` formats |
| Email, IP, credit cards, US SSN, password fields | Adapted from the general rules in [redact-pii](https://github.com/solvvy/redact-pii) (MIT); credit cards also pass a Luhn check |
| Full addresses | District, road, section, lane, alley, number and floor are hidden; the city is kept |
| Personal profile URLs | LinkedIn `/in/`, GitHub and personal social pages; job and company URLs are kept |
| Passport, health insurance card, medical record, bank account, license and certificate numbers, license plates, device serial numbers, birth dates | Keywords around the number |

**Kept on purpose**: schools, companies, job titles, skills, years of experience, cities, salary and interview times. The analysis needs them; some companies favor certain schools, for example, and hiding the school would hide that. This differs from HIPAA in two places. HIPAA hides cities too, but the city is kept here because matching a role's location needs it. HIPAA keeps only the year of dates tied to a person; here that applies to birth dates and employment periods in the resume, while interview times are kept so email scanning can fill in the tracker.

**Not covered**: text and photos inside images can't be hidden automatically, so you get a reminder before an image is sent. Names that aren't on your lists (an interviewer's full name in a retro, for example) may not be caught. This reduces exposure; it is not a guarantee. How your data is handled is still governed by the AI provider's terms.

To see exactly what is sent, turn on "Show me the hidden version before every send", or paste text under "Try it". With previews on, every send first lists which details were replaced and shows the full text that will go to Claude, and nothing is sent until you confirm. Image reminders appear here too.

![Check before sending: each placeholder with its original text, then exactly what will be sent to Claude](docs/screenshots/en/pii-preview.png)

## Development

```
artifact/
  index.html         Page and styles
  app.js             Logic for every page (Claude, Gmail, database calls)
  lib.js             Browser-independent logic: tracker parsing, LeetCode review schedule, weak-spot stats, etc.
  lib.test.js        Tests for lib.js: node --test artifact/lib.test.js
  pii.js             Privacy masking before data goes to the AI: finds personal details, swaps in placeholders, restores the reply
  pii.test.js        Tests for pii.js (all invented data): node --test artifact/pii.test.js
  skills.js          Default AI instructions generated from skills/*/SKILL.md and SKILL.en.md (don't edit by hand)
  i18n.js            Language switching: translates on-screen text from a dictionary and asks Claude to answer in English in English mode
  i18n-en.js         English dictionary (keys are the Chinese source text on screen)
  capabilities.json  Capabilities the artifact declares
skills/              SKILL.md and English SKILL.en.md for each feature (the artifact's default AI instructions)
install/             Install skill: an AI agent follows SKILL.md to set up the app on the platform the user picks
  platforms/         Install steps, checks and limits for each platform
web/                 Runtime for the web version (bring your own API key); see web/README.md
  canvas/canvas.html Loader page for Gemini Canvas (generated by scripts/build-canvas.mjs)
.github/workflows/   pages.yml: deploy the web version to GitHub Pages, run by hand
scripts/
  build-skills.mjs   Bundles skills/ into artifact/skills.js
  build-web.mjs      Builds the web version into web/dist/
  build-canvas.mjs   Builds the Gemini Canvas loader page
docs/screenshots/    README screenshots (sample data; en/ for English)
```

## License

[MIT](LICENSE): free to use, modify, distribute and use commercially, as long as the copyright notice is kept.
