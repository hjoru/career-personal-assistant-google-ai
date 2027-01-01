# Career Personal Assistant (職涯秘書)

[中文](README.md) | **English**

**Turn every interview and every win into leverage for your next move.**

A personal career assistant running on **Google AI Studio** with the **Gemini API**. When you're exploring opportunities, it helps you find and analyze roles, research companies, build question banks and track conversations. While you're employed, it helps you log work wins, debrief important conversations and practice skills. Weekly goals and voice mock practice are useful either way. Everything lives on one page. The server reads `GEMINI_API_KEY` from **Settings > Secrets** (you never paste an API key into the app UI, though **you must configure `GEMINI_API_KEY` once before use**).

The interface comes in **English and Chinese**. Switch with one click in the top-right corner (it defaults to your browser language). In English mode, AI analyses, mock interviews and feedback are in English too.

The instructions behind every analysis are published as standard [`SKILL.md`](#ai-instructions-skills) files. You can rewrite the interviewer, coach and analysis right inside the page.

![Overview](docs/screenshots/overview.png)

> Screenshots use fictional sample data.

## Quick start (import from GitHub into Google AI Studio)

This app runs on Google AI Studio and calls Gemini from the server using **`GEMINI_API_KEY`** (never sent to the browser). Set it up in five steps:

### Step 1: Import the repo into Google AI Studio

1. Go to [Google AI Studio](https://aistudio.google.com/), sign in with Google, and choose **BUILD → New app** in the left sidebar.
2. In the prompt box, click **`+` (Add)** → **Import from GitHub**:

   ![Google AI Studio Import from GitHub](docs/screenshots/aistudio-import-github.png)

3. Paste or select **your own copy of this repo URL** (`<your-repo-url>` — do not import the legacy Claude Artifact repo), then click **Import repository**. Wait for the import and live preview to finish.

### Step 2: Create a Gemini API key

1. Go to [Google AI Studio — API keys](https://aistudio.google.com/apikey).
2. Click **Create a new project** / **Create API key** to get a Free Tier key:

   ![Google AI Studio Projects (de-identified)](docs/screenshots/aistudio-projects.png)

   > Project name, project ID, and creation date above are anonymized. **Free tier** is enough to get started.

> **⚠️ Privacy & Free Tier notice (important)**: Under Google's Gemini API terms, content submitted on the **Free Tier** may be used to improve products and models, and Google advises not submitting sensitive or personal data. This app sends resumes, work wins, interview notes, and email summaries — even when names, contact details, and API keys are masked, your work history still carries personal context. **If privacy matters, switch to a Paid Tier (Cloud Billing enabled)** and consider enabling "Show me the hidden version before every send."

> **Free Tier tip**: Daily scoring, JSON extraction, and multi-turn mock interviews work on the Free Tier. If Google Search grounding hits HTTP 429 during company research or question-bank prep, the server automatically falls back to AI knowledge and prepends a warning notice (without live source links).

### Step 3: Set `GEMINI_API_KEY` in Google AI Studio

1. Open **Settings** (`⚙️`) → **Secrets** in the top-right corner.
2. Add a secret named `GEMINI_API_KEY` with your API key as the value.
3. Save and restart the preview.

### Step 4: Verify connection in Profile

Open the **Profile** tab and check the **AI Settings** card at the top:

- **Not configured** (gray dot): `GEMINI_API_KEY` is missing or the preview hasn't restarted yet.

  ![AI Settings when GEMINI_API_KEY is missing](docs/screenshots/api-key-missing.png)

- **Connected** (green dot): Shows active smart routing (`gemini-3.5-flash-lite` for fast extraction/scoring, `gemini-helium` for mock interviews and deep analysis).

  ![AI Settings when GEMINI_API_KEY is ready](docs/screenshots/api-key-ready.png)

### Step 5: Publish and sync with GitHub

- **Publish**: Click **Publish** once the preview works as expected.
- **⚠️ Do not share your published URL publicly**: `/api/ai/generate` does not require user login (it only enforces same-origin checks and rate limiting). Anyone with the URL can consume your `GEMINI_API_KEY` quota. To share with others, **have each person import their own copy** and configure their own key.
- **Sync changes**: Manage GitHub push/pull under **Settings** (`⚙️`) → **GitHub**.

### First thing: upload your resume

Every analysis and practice session builds on your resume. **Without one, suggestions and questions stay generic.** Open the page and do three things under **Profile**:

1. **Upload your resume**: PDF, Word (.docx), .txt or .md; click or drag it in. If a scanned file can't be read, expand "View / edit the extracted text" and paste your resume.
2. **Describe what you're looking for**: target roles, experience, location, expected salary, industries you want and deal-breakers. Click "Save". The more specific, the better the role scores and practice questions.
3. **Click "Ask AI to organize"**: AI condenses your resume and goals into a profile summary that every feature reads afterwards.

![Profile: AI Settings, Gmail connection, AI model, and privacy protection](docs/screenshots/setup.png)

Where your resume is used:

| Feature | How it uses your resume |
|---|---|
| Role scoring and role analysis | Compares the requirements with your background: matches, gaps, and how to edit your resume |
| Mock Practice | The interviewer asks and follows up based on your experience; feedback shows stronger answers using your real experience |
| Debriefs | "Better answers" are written from your own experience; nothing is invented |
| Skills Practice | Your target roles decide which topics are recommended |

When you have new results at work, log them in **Wins**. They're considered alongside your resume, so you don't need to re-upload it.

Your resume is read into text inside your browser. **The original file is never uploaded**; the text is stored in your browser's IndexedDB, visible only on this device.

## Features

| Page | What it does |
|---|---|
| **Overview** | Pipeline and conversation counts, this week's completion, today's tasks, upcoming conversations; type a sentence into "AI fill-in" and it files each item on the right page |
| **Goals** | A spreadsheet-like weekly tracker: tick when done, targets and rates calculated automatically, weekly history; import from Excel, Google Sheets or screenshots; plus a recurring weekly schedule |
| **Skills** | LeetCode: daily recommendations based on target roles and weak spots (rotating topics, no repeats), spaced review, and AI reviewing your solution |
| **Wins** | Jot down work results; AI turns them into STAR stories and resume bullets; attach files, or extract several wins at once from files or chat logs |
| **Pipeline** | One row per company; read invitations, thank-you and rejection emails from Gmail for a date range and get proposed updates |
| **Debriefs** | After an interview or another important conversation (performance review, salary negotiation), talk it through; AI writes the debrief, per-question feedback and stronger answers; weak question types are tracked; import past notes |
| **Roles** | Find new roles (LinkedIn search links, Gmail alerts) with scores; a role board for each role's status; AI analyzes fit for any role; company research and question banks. [More ↓](#roles-and-company-research) |
| **Mock** | AI plays the interviewer by voice, one question at a time with follow-ups, then gives per-question STAR feedback; choose the interviewer role and strictness; every turn is autosaved and you can pause and resume. [More ↓](#mock-practice) |
| **Profile** | Upload your resume, describe what you want, choose an AI model, connect Gmail (read-only), export/import backups; re-analyze everything after switching models; view and edit the AI instructions for each feature; privacy protection settings (personal details are hidden before anything goes to the AI, [more ↓](#privacy-protection-hide-before-sending-restore-on-the-way-back)). [More ↓](#ai-instructions-skills) |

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

> Needs a microphone: open the app in Chrome or Edge with speech recognition support. Where voice isn't available, you can type.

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

**Using them on their own**: every `SKILL.md` is a standard Markdown instruction file that can be copied into other AI tools supporting custom instructions. Sections titled "(standalone use)" only apply when used on their own; the web app skips them.

**Changing the defaults**: edit `skills/<name>/SKILL.md` or `SKILL.en.md`, then run `node scripts/build-skills.mjs` to regenerate `artifact/skills.js`, and run `npm run build` to update the web bundle. The tests check that the two are in sync.

## Setup and FAQ

This version runs on **Google AI Studio (Gemini API + browser IndexedDB)**. By default your data stays in your browser's IndexedDB on this device.

### You need

- **Gemini API key**: create one in [Google AI Studio](https://aistudio.google.com/apikey) (Free Tier works to get started), and set it as `GEMINI_API_KEY` under **Settings > Secrets** following the [Quick start](#quick-start-import-from-github-into-google-ai-studio) above.
- **A modern browser**: Chrome, Edge, or Safari. For voice mock practice and voice debriefs, desktop Chrome or Edge is recommended.

### FAQ

- **Why don't I paste my API key into the app UI?** Storing `GEMINI_API_KEY` in AI Studio's **Settings > Secrets** keeps it strictly on the server instead of exposing it in the browser or `localStorage`.
- **My key is on the Free Tier and company research hits a quota error?** Google Search grounding has tighter Free Tier rate limits (HTTP 429). When triggered, the server automatically falls back to AI knowledge and prepends a warning notice (without live source links).
- **Will switching computers or clearing browser data lose my records?** Yes, because data lives in IndexedDB on this device. Use **Profile → AI Settings → Backup data** to export a JSON backup regularly and import it whenever needed.
- **Can I share my published URL with others?** **Do not share your published URL publicly.** `/api/ai/generate` does not require user login (it only applies same-origin checks and rate limiting), so anyone with the URL can consume your `GEMINI_API_KEY` quota. Share this repo instead so each person **imports their own copy** and sets their own `GEMINI_API_KEY` and Firebase project.
- **Does it work on a phone?** Yes, mobile browsers automatically switch to bottom icon navigation. Desktop Chrome or Edge gives the best voice interview experience.
- **How do I run tests?** Run `npm test` to verify tracker parsing, LeetCode spaced review, `SKILL.md` sync, HIPAA PII masking, and API key redaction.

### Optional connections

| To use | Do this |
|---|---|
| Update the Pipeline from Gmail, read job alerts | Click **Sign in with Google** in Profile, Roles, or Pipeline to grant read-only Gmail access (OAuth token stays in memory only, never saved to `localStorage`) |
| Voice mock practice, voice debriefs | Open in Chrome or Edge and allow the microphone; where voice isn't available, you can type |
| Export / import backups | Go to **Profile → AI Settings → Backup data** to download or restore a JSON backup |

### Create your own Firebase config file (for Gmail sign-in)

To avoid shipping the author's project configuration, this repo does **not** include `firebase-applet-config.json` (and it is listed in `.gitignore`). To enable read-only Gmail sync, **create this file yourself** with your own project settings:

1. Create or select a project in the [Firebase Console](https://console.firebase.google.com/) and enable **Authentication → Google**.
2. Under **Authentication → Settings → Authorized domains**, add your app's domain.
3. In [Google Cloud Console](https://console.cloud.google.com/), enable the **Gmail API**, and configure the OAuth consent screen with the read-only scope `https://www.googleapis.com/auth/gmail.readonly` and test users.
4. **Check browser API key restrictions (important)**: in Google Cloud Console under **APIs & Services → Credentials**, verify that your Firebase browser `apiKey` does **not** allow the Generative Language API and is **not** set to "Unrestricted" — restrict it to only the APIs needed for Firebase sign-in (e.g., `Identity Toolkit API` and `Token Service API`).
5. Create `firebase-applet-config.json` in the project root with your own Firebase Web App config (`projectId`, `appId`, `apiKey`, `authDomain`, `storageBucket`, `messagingSenderId`, `oAuthClientId`) and restart the app.

## Where your data lives

- Data is stored locally in your browser's IndexedDB, with JSON export/import under **Profile → Backup data**.
- Your resume is read into text in the browser and only the text is stored; the original file is never uploaded.
- When AI analyzes something, the relevant data is sent through the server to Gemini. Analyses that search the web (finding job descriptions, company research) never include your resume or personal data.
- **Free Tier privacy reminder**: content sent on the Gemini API Free Tier may be used by Google to improve products and models. If you are sending sensitive resumes, work wins, or emails, consider using a **Paid Tier (Cloud Billing enabled)** and turning on pre-send preview below.

### Privacy protection: hide before sending, restore on the way back

"Privacy protection" in Profile is on by default. Before every call to the AI, details that could identify you or someone else are replaced with placeholders (such as `⟦NAME_1⟧` or `⟦API_KEY_1⟧`), and the AI's reply (streamed text and JSON included) is switched back to the original. The table that maps placeholders to the original text lives only in the browser's memory for that one call. It is never sent or saved.

![Profile: privacy protection settings with the names and words to hide; "Try it" shows what would be sent](docs/screenshots/en/pii.png)

The standard is the [18 identifiers of the HIPAA Safe Harbor method](https://www.hhs.gov/hipaa/for-professionals/special-topics/de-identification/index.html) from the US Department of Health and Human Services, plus common API key formats. Only details that can point to a specific person or secret are hidden:

| Hidden | How it's found |
|---|---|
| Your name and nicknames, other words you list | The lists in settings; "Find my name in my resume" suggests entries |
| Email senders' names | Display names in Gmail headers (names that look like a company, such as "Contoso Recruiting", are kept) |
| Taiwan ID and resident certificate numbers | The Ministry of the Interior checksum; also hidden when the checksum fails but the text says it is an ID |
| Phone and fax numbers | Taiwan's NCC numbering plan (09 mobile, 02–08 landline) and international `+` formats |
| Email, IP, credit cards, US SSN, password fields | Adapted from the general rules in [redact-pii](https://github.com/solvvy/redact-pii) (MIT); credit cards also pass a Luhn check |
| API keys & access tokens | Auto-detects Google (`AIza...`), Claude (`sk-ant-...`), AWS (`AKIA...` / `aws_secret_access_key`), OpenAI (`sk-...`), GitHub (`ghp_...` / `github_pat_...`), `Bearer` tokens, and common `api_key=` assignments |
| Full addresses | District, road, section, lane, alley, number and floor are hidden; the city is kept |
| Personal profile URLs | LinkedIn `/in/`, GitHub and personal social pages; job and company URLs are kept |
| Passport, health insurance card, medical record, bank account, license and certificate numbers, license plates, device serial numbers, birth dates | Keywords around the number |

**Kept on purpose**: schools, companies, job titles, skills, years of experience, cities, salary and interview times. The analysis needs them; some companies favor certain schools, for example, and hiding the school would hide that. This differs from HIPAA in two places. HIPAA hides cities too, but the city is kept here because matching a role's location needs it. HIPAA keeps only the year of dates tied to a person; here that applies to birth dates and employment periods in the resume, while interview times are kept so email scanning can fill in the tracker.

**Not covered**: text and photos inside images can't be hidden automatically, so you get a reminder before an image is sent. Names that aren't on your lists (an interviewer's full name in a retro, for example) may not be caught. Even when names and keys are masked, resume experience itself can still reveal context. This reduces exposure; it is not a guarantee. How your data is handled is still governed by the AI provider's terms.

To see exactly what is sent, turn on "Show me the hidden version before every send", or paste text under "Try it". With previews on, every send first lists which details were replaced and shows the full text that will go to the AI, and nothing is sent until you confirm. Image reminders appear here too.

![Check before sending: each placeholder with its original text, then exactly what will be sent to the AI](docs/screenshots/en/pii-preview.png)

## Development

```
server.js            Express server entry: static web assets, /api/ai/status, and /api/ai/generate (Gemini Interactions API + smart model routing + Search 429 fallback)
.env.example         Environment variable template (GEMINI_API_KEY=)
artifact/
  index.html         Page and styles
  app.js             Logic for every page (AI, Gmail, database calls)
  lib.js             Browser-independent logic: tracker parsing, LeetCode review schedule, weak-spot stats, etc.
  lib.test.js        Tests for lib.js: node --test artifact/lib.test.js
  pii.js             Privacy masking before data goes to the AI: finds personal details & API keys, swaps in placeholders, restores the reply
  pii.test.js        Tests for pii.js (all invented data): node --test artifact/pii.test.js
  skills.js          Default AI instructions generated from skills/*/SKILL.md and SKILL.en.md (don't edit by hand)
  i18n.js            Language switching: translates on-screen text from a dictionary and asks AI to answer in English in English mode
  i18n-en.js         English dictionary (keys are the Chinese source text on screen)
skills/              SKILL.md and English SKILL.en.md for each feature (default AI instructions)
web/
  runtime/           Web runtime (IndexedDB database, AI client, read-only Gmail OAuth, speech, AI settings UI)
  dist/              Generated by scripts/build-web.mjs (don't edit by hand)
scripts/
  build-skills.mjs   Bundles skills/ into artifact/skills.js
  build-web.mjs      Builds web/dist/ (and neutralizes UI copy to "AI")
docs/screenshots/    README screenshots (sample data; en/ for English)
docs/skills/         Migration skill guide: rewriting a Claude Artifact into a Google AI Studio web app (SKILL.md)
```

## License

[MIT](LICENSE): free to use, modify, distribute and use commercially, as long as the copyright notice is kept.
