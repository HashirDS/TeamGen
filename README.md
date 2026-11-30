# TeamX

**Version 0.5.0** (see [Changelog](#changelog)). Repository: https://github.com/datixai/teamx

A Windows desktop app that runs a team of local AI agents working as the strategic growth team for two companies, **Datix AI** and **XactGen**. Their one job: find clients, engage them on social media, schedule posts and keep every lead tracked. All thinking runs on local models (Ollama on the office GPU), routed through OmniRoute.

Status: **Phase 1 core done: the agent engine runs on the local models.** The Chief plans, workers act through tools, the Chief reviews, you approve. No social accounts connected yet (Phase 2), so approved items are scheduled inside TeamX only.

## How the agent engine works

```
Run the team (button, or automatic every N hours)
  1. Chief PLANS: reads live state (inbox, leads, approvals, calendar, team memory) and picks 2-5 tasks, one per worker
  2. Workers ACT: each runs a tool loop (max 7 steps, JSON tool calls) with only its own tools and platforms
       search_knowledge, remember, list_inbox, draft_reply, draft_post, list_leads, draft_outreach, add_lead, update_lead, finish
  3. Chief REVIEWS every draft: hard rules in code (no long dashes, no prices, no contact details, no unprovable claims,
       length limits, call to action) -> one rewrite if needed -> model review -> Pending (for you) or Blocked
  4. You DECIDE in Approvals: approve (schedules post / marks reply answered / moves lead to Contacted), edit, improve, reject
       Rejections are saved to team memory so the next plan avoids them
```

- Code: `engine/engine.js` (Chief and workers), `engine/rules.js` (hard rules), `engine/llm.js` (Ollama client, one GPU queue), `engine/knowledge.js` (Archivist index), `engine/db.js` (one JSON file per company, saved after every step), `engine/companies.js` (profiles).
- Guard rails in code, not just prompts: agents can only use their own tools and platforms; leads can only be added from a real inbox message; LinkedIn outreach is always Level 0; Stop all agents aborts the running model call.
- Archivist: indexes allowed folders read-only (text, code, Markdown, HTML, CSV and more), embeddings with `nomic-embed-text`, incremental (unchanged files are not embedded again).
- Why Node instead of a Python LangGraph sidecar: same pattern (supervisor, tools, saved state, human approval pause) without shipping a second runtime; LangGraph can still be added later if needed. Research: [docs/RESEARCH.md](docs/RESEARCH.md), GitHub survey: [docs/REPOS.md](docs/REPOS.md), company profiles: [docs/companies](docs/companies).

## Contacts: import scraped lists (no AI cost)

Contacts, Import file: any CSV, Excel (.xlsx) or JSON from your scraper, any column names (English or Urdu) or none at all. TeamX guesses each column and shows it for you to check, then:
- cleans phones to +92 form and tells mobiles (WhatsApp) from landlines; fixes email typos (gmial.com) and drops fake or throwaway addresses
- fills gaps: no business name? taken from the website or email domain; job titles are never used as names
- merges duplicates in the file, updates contacts you already have, and leaves out anyone the other company already has (lead split)
- scores every contact 0 to 100 with reasons, and writes a short WhatsApp message and an email per business type, signed by the company, with an opt-out line
- **you send**: Open in WhatsApp or Open in email opens the ready message for a person to press send; mark Sent, Replied, Interested (becomes a lead), Not interested, Opted out or Wrong number. Export WhatsApp or email lists to CSV

Plain code only: 5,000 rows import in under a second with no model calls. Nothing is sent automatically, because bulk messages to people who never wrote to you get WhatsApp numbers banned. Code: `engine/importer.js`.

## Phone app: TeamX Admin (Android)

Each company's owner manages their own company from the **TeamX Admin** Android app (see [mobile/README.md](mobile/README.md)): Today, Approvals (swipe to approve or reject), Messages with drafted replies, Leads, Team (agents on or off, model per agent), stop all. Each company has its own link and key, so one owner never sees the other company.

## Phone access (manage both companies from anywhere)

Settings, Phone access, On. TeamX then serves a small mobile page on this PC's **Tailscale address only** (port 8790), so it works from anywhere your phone has internet, and nobody on Wi-Fi or the internet can reach it.

1. Install Tailscale on the phone and sign in with the same account as this PC.
2. In TeamX Settings press **Copy link**, send it to your own phone, open it once, then delete the message. The phone keeps the key; the address bar does not.
3. On the phone: switch company, approve, edit or reject drafts, see leads and activity, start a meeting, stop or resume all agents.

Safety: off by default; a 32 character secret key on every request (stored encrypted by Windows); Host header check; 10 wrong keys block that address for 15 minutes; only the same actions a human has on the desktop; every phone decision is in the audit log as "you (phone)". **New link** makes every old link stop working (use it if a phone is lost). Code: `engine/remote.js`, `renderer/mobile.*`.

## Install (Windows)

Run `distTeamX Setup <version>.exe` (silent: add `/S`). It installs for the current user to `%LOCALAPPDATA%ProgramsTeamX` with Start menu and desktop shortcuts. Data stays in `%APPDATA%TeamX` (settings, encrypted gateway key, company data, audit log), so updates keep everything. Build a new installer with `npm run dist` (runs the tests first). Start OmniRoute first if the gateway is on (`C:Claud AIomniroutestart-omniroute.cmd`); without it TeamX falls back to Ollama.

## Run it (development)

```
npm install
npm start
```
Needs Ollama running on this PC (or set the address in Settings). Tests: `npm test`. Screenshot check of every screen: set `TEAMX_SHOT=<folder>` before `npm start`.

## What the app has now (v0.1.0)

| Screen | What it does |
|--------|--------------|
| Command Center | Company switch (Datix AI / XactGen AI), KPIs, the 6 agent cards with model and current task, live activity feed |
| Chief | Chat with the supervisor; streams from the local model with the company profile and rules built in |
| Approvals | Approve, edit, reject or "Improve with AI" every draft; Level 0 items are copied for you to send yourself |
| Calendar | Week view of posts per platform and status; "Ask Chief to plan the week" |
| Leads | Shared CRM with score, stage filter, "why they fit" and next step |
| Inbox | Comments and DMs; "Draft with AI" writes a reply, "Send to Approvals" queues it |
| Knowledge | Folders the Archivist may read (read-only), company profiles |
| Settings | Ollama address, model per agent, autonomy levels (LinkedIn outreach locked to Draft), accounts (Phase 2), theme |
| Stop all agents | One button stops every model call and drafting until Resume |

---

## 1. The team (6 agents)

| # | Agent | Role | Default model |
|---|-------|------|---------------|
| 1 | **Chief (Supervisor)** | Plans the day, assigns tasks, reviews every output, enforces limits and rules, reports to us. Nothing leaves the app without passing the Chief. | gpt-oss:20b |
| 2 | **Archivist (Knowledge and Memory)** | Reads allowed local folders (portfolio, case studies, proposals, brand files), builds the company knowledge base and the long-term memory all agents share. Read-only. | qwen2.5-coder:14b + qwen3-embedding:4b |
| 3 | **LinkedIn Agent** | Company page posts, comment replies, lead research, drafts of DMs and connection notes for a human to send. | gpt-oss:20b |
| 4 | **Facebook Agent** | Page posts, comment replies, Messenger replies to people who message first, group and post research. | gpt-oss:20b |
| 5 | **Instagram + TikTok Agent** | Reels, carousels and short videos (with local-media tools), captions, comment and DM replies, hashtag research. | gemma3:12b (copy), qwen2.5vl:7b (vision) |
| 6 | **Lead Desk (optional, recommended)** | One CRM for both companies: dedupes leads from all platforms, scores them against our ideal client profile, sets follow-ups, prepares a daily lead report. | qwen2.5-coder:14b |

The Chief is the user's "agent 5"; the Lead Desk is the suggested 6th member so lead data is not scattered across 4 social agents.

**Each company has its own Chief and cabinet** (set in `engine/companies.js`, `team`):

| Seat | Datix AI | XactGen AI |
|------|----------|------------|
| Chief | Ahmed | Ashir |
| Business development (Scout, LinkedIn) | Ashir | Ahmed |
| Facebook | Asar | Asar |
| Instagram and TikTok | Seher | Saiqa |
| Knowledge and CRM (Archivist, Lead Desk) | Kashif | Kashif |

## 2. Two companies, one app

Each company is a separate **workspace**: its own connected accounts, brand voice, ideal client profile, services list, knowledge base, CRM and posting calendar. Agents always work inside one workspace at a time, so Datix AI content never goes out on an XactGen account. A top bar switch changes the workspace; the Chief can run both on a schedule.

**Lead split rule (decided 2026-11-24):** both companies offer the same services, so leads are split by who found them, not by service. The Lead Desk keeps one shared CRM and checks every new lead against both companies before any contact: a lead belongs to the workspace whose account found or was contacted by it first, and the other company never contacts that person. If both find the same lead at once, the Chief asks us. Content is kept different per company (own voice, own examples) so the two pages do not post the same thing.

## 3. How work flows

```
Archivist  ->  knowledge + memory (services, case studies, past posts, what worked)
                    |
Chief  -> daily plan per company -> tasks to LinkedIn / Facebook / Insta+TikTok agents
                    |
Social agents -> LISTEN (comments, DMs, mentions, hashtags, public posts)
              -> FIND leads -> Lead Desk scores and stores them
              -> DRAFT posts, replies, outreach
                    |
Chief review (rules, tone, facts, limits)  ->  Approval Inbox (us)  ->  Publish via official API
                    |
Results (reach, replies, new leads) -> memory -> better plan tomorrow
```

## 4. Autonomy levels (set per action, per platform)

| Level | Meaning | Start with |
|-------|---------|------------|
| 0 Draft | Agent drafts, we copy and send ourselves | LinkedIn DMs and connection requests |
| 1 Approve | Agent prepares, one click in the Approval Inbox publishes | Posts, outbound replies, first replies to new leads |
| 2 Auto with limits | Sends alone inside daily caps, Chief reviews, we see the log | Replies to inbound comments and DMs (FAQ type) after 2-4 weeks of good results |

The Chief can never raise a level; only we can, in Settings.

## 5. Accounts and logins

- We log in to our own company accounts **once, through each platform's official login (OAuth)** inside the app. The app stores only the access tokens, encrypted in Windows Credential Manager. No passwords are stored or typed by agents.
- Platform access (see research for details):
  - **Facebook Page + Instagram Business**: Meta Graph API (posting, comments, replies to people who message us first).
  - **TikTok**: Content Posting API (public posting needs TikTok's audit; until then posts are private).
  - **LinkedIn**: company page through LinkedIn's official API (needs app approval). LinkedIn forbids bots on personal profiles, so personal outreach stays at Level 0 (agent drafts, we send).
  - **Scheduling layer**: self-hosted **Postiz** (open source) so one tested integration covers all four platforms, with its MCP server for the agents.

## 6. Tech stack

| Part | Choice | Why |
|------|--------|-----|
| Desktop shell | Electron, reusing patterns from our XAI Desktop app | Proven Ollama, MCP and approval code we already own |
| Agent engine | Built-in Node engine (`engine/`), LangGraph-style supervisor, tools, saved state, approval pause | Explicit control, state saved after every step, nothing extra to install |
| Model gateway | **OmniRoute** at `http://localhost:20128/v1` with Ollama as the provider | One OpenAI-compatible endpoint, per-agent routing, fallback and usage stats |
| Local models | Ollama: gpt-oss:20b, qwen2.5-coder:14b, qwen3-coder:30b, gemma3:12b, qwen2.5vl:7b, qwen3-embedding:4b | Already installed on this PC, free, private |
| Social posting | Postiz (self-hosted, Docker) + direct Graph API calls where Postiz lacks a feature | Open source, MCP ready |
| Inbox (comments and DMs) | Chatwoot (self-hosted, MIT), our agents plug in as its agent bot | Postiz has no inbox; Chatwoot covers Messenger and Instagram DMs |
| Web research | browser-use with a local model, public pages only | Reads prospect websites and public posts; never logs in to post |
| Media | local-media tools (FLUX images, Wan clips, Kokoro voice) | Reels and creatives without cloud cost |
| Data | SQLite: CRM, tasks, approvals, audit log; LanceDB or sqlite-vec for memory | Single file per workspace, easy backup |
| Secrets | Windows Credential Manager (keytar) | No tokens in files or git |

## 7. Safety rules built into the Chief

1. Official APIs only for posting and messaging. No bots on personal profiles, no scraping behind logins, no CAPTCHAs.
2. Daily caps per platform (posts, replies, DMs), with random spacing, well under platform limits.
3. Never send prices, contracts or commitments without our approval. Never share client names or private files.
4. Every action is logged (who, what, when, which account) and can be undone where the platform allows.
5. One **Stop all agents** button in the top bar.
6. The Archivist reads only folders we allow; it never writes, deletes or uploads files.
7. Writing rules: no long dashes, brand voice per company, no fake claims.

## 8. Build plan

| Phase | Goal | Done when |
|-------|------|-----------|
| 0 | Research and design | This README and docs/RESEARCH.md (done) |
| 1 Boot | App shell, workspaces, OmniRoute + Ollama, Chief + Archivist, memory, Approval Inbox, audit log, Stop button | Chief answers "what do we sell and to whom?" from our own files and plans a week of posts |
| 2 Publish | Postiz connected, calendar, post drafting for all 4 platforms with media | A week of approved posts goes out on schedule for both companies |
| 3 Engage | Comment and inbound DM replies via official APIs, Lead Desk CRM | Every new comment or DM is answered or queued within the hour, leads land in the CRM |
| 4 Prospect | Lead discovery (public research), scoring, follow-up drafts, daily report | Daily lead report with scored prospects and ready drafts |
| 5 Autonomy | Level 2 for safe actions, weekly strategy review by the Chief | Agreed KPIs met for 4 weeks |

## 9. Things we need from you before Phase 1

- XactGen profile drafted from xactgenai.com: [docs/companies/xactgen.md](docs/companies/xactgen.md) (confirm ideal clients). Lead split decided (section 2). Datix AI profile drafted from datixai.com: [docs/companies/datixai.md](docs/companies/datixai.md) (confirm ideal clients and which reviews belong to which company).
- XactGen's own project list: [docs/companies/portfolio-xactgen.md](docs/companies/portfolio-xactgen.md). Built from xactgenai.com/projects and the live municipal sanitation portal (suthrakashmir.com, credited to XactGen); sensitive and learning projects are left out. Confirm whether the kids' tutor is XactGen only (its site) or joint with Datix AI (Datix LinkedIn page).
- Which accounts exist: LinkedIn company pages, Facebook Pages, Instagram Business/Creator, TikTok Business, for each company.
- The local folders the Archivist may read (e.g. `C:\Datix AI`).
- Founder LinkedIn: https://www.linkedin.com/in/rajaahmedalikhan/ (personal profile, so Level 0 only: the LinkedIn agent drafts posts, comments, connection notes and DMs; the founder sends them). LinkedIn shows a sign-in wall to the app, so the profile is read from a "Save to PDF" export placed in `docs/companies/`.
- GitHub portfolio source: https://github.com/datixai (about 65 repos). The Archivist builds a "work we can show" list from the public showcase projects (e.g. SecretEye, FIRO-FYP, AI-Fitness-Trackers, fillfinder, lionchief-controller-AI-ESP32, SocialSafetyNetPlotly). Private repos and client websites are never named in posts; they are used only as anonymous examples ("a website for a wedding hall in AJK") after we approve each one.
- Meta, LinkedIn and TikTok developer app registrations (we do these together; you approve each one).

## 10. How we build it (local-first)

All development and runtime use the local models. Claude plans and reviews; bulk code, drafts and summaries go to the `local-llm` tools (qwen2.5-coder:14b for code, qwen3-coder:30b for hard code, gpt-oss:20b for reasoning and prose). See [CLAUDE.md](CLAUDE.md).

Developed by Datix AI.

## Changelog

### 0.5.0 (2026-11-30)
- New calm design for the desktop app, in the style of the Codex app: slim icon rail, a light sidebar with the company switcher, New meeting, a "Needs you" list (blue dots) and the team with live status; Home asks "What should the team work on?" with suggestions and a composer that starts a meeting
- Light theme by default (matching dark theme in Settings); Inter type bundled; black pill buttons, hairline borders, calm grey text on every screen
- Phone app main buttons and active tab follow the same monochrome style
- Fixes: every screen opens at the top; installs that still had a second model for the Archivist or Lead Desk now move to gpt-oss:20b (the earlier move never ran for existing installs)
- 44 automated tests

### 0.4.3 (2026-11-30)
- Contacts: import any scraper file (CSV, Excel, JSON; any columns), clean phones and emails, fill gaps, merge duplicates, score, ready WhatsApp and email messages that a person sends, export lists; interested contacts become leads
- TeamX Admin Android app (mobile/): Apple-style design, admin only, one company per sign-in; built with Capacitor 8 and tested on an Android 17 emulator (sign in, live data, swipe to approve)
- XactGen AI contact details (xactgen@gmail.com, WhatsApp +92 304 9111104); each company may only use its own
- Datix AI contact details in its profile (contact@datixai.com, WhatsApp +92 340 8226347); drafts may include the company's own email and number, every other email or number is still blocked
- Phone API v2: one key per company (an owner never sees the other company), lead stages, agents on or off and models per company from the phone
- Tuned for one 16 GB GPU: every agent uses gpt-oss:20b (12.7 GB, all on the GPU), so no model reloads in the middle of a meeting; existing settings move over once. Fixed 8K context and a 30 minute keep-alive
- Fewer model calls: drafts that make no claim about our work skip the fact check; all claims of a draft are checked in one call instead of one call each
- 43 automated tests

### 0.4.2 (2026-11-27)
- Phone access: manage both companies from a phone over Tailscale (approve, edit, reject, leads, activity, start a meeting, stop all), off by default, secret key, audit logged
- Each company has its own Chief: Ahmed chairs the Datix AI cabinet, Ashir chairs the XactGen AI cabinet (Ahmed takes business development and Saiqa runs Instagram and TikTok there). Agents introduce themselves with their own company's names, and the cabinet, menu, Chief chat, Prospects and Proposals screens follow the company switch
- Each company has its own project list: Datix AI uses docs/companies/portfolio.md, XactGen AI uses docs/companies/portfolio-xactgen.md, so XactGen drafts can no longer claim Datix AI work. XactGen's list has 21 real projects from xactgenai.com and the municipal sanitation portal; the XactGen profile now also lists RAG systems and model fine-tuning
- Ahmed's detail check now matches each claim to the right project by its full name (before, "AI Tutor for Kids" was checked against SecretEye and "Model train" against Drone Metropolis, so true claims could be blocked)
- Scout search no longer fails on words such as "c++" or "c#"; numeric HTML codes in job posts are decoded
- Lead split rule in code for inbox leads: a person who is already a lead of the other company is not added, and the owner is told
- A lead score can now be set to 0
- 27 automated tests

### 0.4.1 (2026-11-26)
- Ahmed's detail check: every claim about our work is listed, then checked against only that project's line in the portfolio, so wrong details (hardware, numbers, features, clients) are caught, not just invented projects
- Replies must answer what the person asked; off-topic replies are corrected or blocked
- General opening lines about the world are not treated as claims; Datix profile now says chatbots can answer from your own documents (XAI Desktop)
- Installable Windows app: NSIS installer (TeamX Setup 0.4.1.exe), TeamX icon, Start menu and desktop shortcuts, one window at a time; installed on the office PC
- OmniRoute starts as its own Windows process (start-omniroute.cmd), so it keeps running after a Claude session ends

### 0.4.0 (2026-11-25)
- Writing playbooks (docs/playbooks: outreach, posts, replies) adapted from awesome-omni-skills (MIT); every agent follows the ones for its job and Ahmed reviews drafts against them
- Model gateway: Settings can route all agent calls through an OpenAI-compatible gateway such as OmniRoute (tool calls converted, API key encrypted by Windows, Test button)
- Audit log (ESAA idea): append-only, hash-chained log of every plan, tool call, draft, review, decision and stop; new Audit log screen with Verify
- Cabinet animation (pixel-agents idea): working members bob, show typing dots, and a moving line links Ahmed to whoever he assigned
- Urdu and Arabic: one click translates any draft with the local model into a new draft for approval
- Notes from awesome-llm-apps outreach agents in docs/REPOS.md
- 12 automated tests
- Gateway tested live: a full meeting ran through OmniRoute (15 calls, 0 fallbacks, 37 s). Model names are mapped with the `ollama/` prefix; on an empty or failed gateway reply TeamX retries once, then falls back to Ollama directly; the key is imported from the clipboard and encrypted, never shown
- OmniRoute 3.8.54 installed for this PC in `C:\Claud AI\omniroute` (localhost only, API key required); setup steps in `C:\Claud AI\omniroute\README.md`

### 0.3.0 (2026-11-25)
- The cabinet: Command Center redesigned as a round table with five members: Ahmed (Chief), Ashir (business development: Scout and LinkedIn), Asar (Facebook), Seher (Instagram and TikTok), Kashif (knowledge and CRM); agents speak as these members
- Company logos: Datix AI logo, XactGen AI logo from xactgenai.com, shown in the header, the table and the company switch
- New Scout agent (Ashir) and Prospects screen: searches public sources with official access (Hacker News "Who is hiring" and "Seeking freelancer" threads, Remotive, Remote OK, Arbeitnow, all credited and rate limited), reads public company sites (robots.txt respected, private addresses blocked), writes a brief, a fit score and a note you send yourself
- New Proposals screen: paste an Upwork, Fiverr, Freelancer, Reddit, Quora or LinkedIn post and get a proposal or helpful reply (always Level 0, you submit it)
- Truth check: agents may only mention past work listed in docs/companies/portfolio.md (built from github.com/datixai); Ahmed rejects invented claims, a corrected draft must pass a second check or it is blocked
- Datix AI profile corrected: main work is AI products, computer vision, edge AI and IoT, LLM apps and web platforms; data analysis is a side service
- Company docs and portfolio are always in the knowledge index
- Research: diegosouzapw repositories reviewed (docs/REPOS.md section E)
- First promo reel: marketing/reel/teamx-reel.mp4 (demo data only)

### 0.2.0 (2026-11-25)
- Agent engine: Chief plans from live state, 5 workers act through permission-checked tools, Chief reviews every draft, human approval
- Hard rules in code for every draft; one automatic rewrite; blocked drafts shown in red with the reason
- Archivist knowledge index (read-only, incremental, local embeddings) and knowledge search screen; team memory with lessons from rejections
- All screens now use live data per company (saved in `%APPDATA%\TeamX\data`); demo data marked and removable in Settings
- "Run the team" with an optional goal, live agent status, run history, automatic runs every 2-24 hours (off by default)
- Workers use Ollama native tool calling (gpt-oss was returning empty replies in forced JSON mode); JSON-in-text fallback for models without tool support
- Every platform with unread messages always gets its own agent in the plan (enforced in code)
- Tested live on this PC: a full run with 5 agents takes about 45-60 seconds on gpt-oss:20b; all new messages got reviewed reply drafts
- 9 automated tests, including a full scripted run

### 0.1.0 (2026-11-25)
- First app interface (Electron, Datex style): Command Center, Chief chat, Approvals, Calendar, Leads, Inbox, Knowledge, Settings, Stop all agents
- Chief chat, reply drafting and "Improve with AI" stream from local Ollama models (per-agent model choice)
- Two company workspaces with profiles from datixai.com, xactgenai.com and the Datix AI LinkedIn page
- Research (docs/RESEARCH.md) and GitHub survey of similar projects (docs/REPOS.md)
- Demo data only; no social accounts connected yet
