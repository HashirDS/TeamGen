# TeamX strategy: from a growth team to a whole company office (2026-11-30)

Goal: TeamX runs everything for Datix AI and XactGen AI **except production** (we build the products ourselves). From finding a lead to signing and looking after the client, plus hiring and the admin around it. Two apps:

| | **TeamX HQ (desktop, office PC)** | **TeamX Admin (phone)** |
|---|---|---|
| Who | The agents and the models | The owner, anywhere |
| Does | All heavy work: models, agents, data, schedules, email, lead hunting | Manage only: see, approve, edit, reject, turn agents and models on or off, stop all, read messages |
| Runs on | Office PC with the GPU (Ollama, gpt-oss:20b and others) | Phone over Tailscale (no app store needed at first) |
| Never | Sends anything outside without a human approval (Level 0 and 1) | Runs agents or models itself |

Sources reviewed for this plan (all MIT): datixai/datix-lead-hunter, datixai/vibeshield, datixai/liftoff, msitarzewski/agency-agents, phuryn/product-engineering, aiagentwithdhruv/skills. Details: [REPOS.md section F](REPOS.md#f-repos-reviewed-2026-11-30).

---

## 1. The company: departments and agents

We are not limited to 5 agents. The GPU runs one model at a time, so agents take turns from one work queue; adding agents costs time, not money. Each company keeps its own cabinet (Datix AI: Chief Ahmed; XactGen AI: Chief Ashir).

| Department | Agent (role) | What it does | Status | Main source |
|---|---|---|---|---|
| **Management** | Chief (per company) | Plans the day, assigns work, reviews every output | Have | TeamX |
| | **Chief of Staff** | Filters what reaches the owner: escalate now, brief later, park. Writes the daily brief for the phone | New | agency-agents `specialized-chief-of-staff` |
| | **Compliance Officer** | Checks consent, unsubscribe, platform rules, privacy (PECA, GDPR, CAN-SPAM) before anything is sent | New | agency-agents `support-legal-compliance-checker`, lead-hunter RESPONSIBLE-USE |
| | **Strategist** (monthly) | Best customer segment, value proposition and offers per company, from real results | New | product-engineering `beachhead-segment`, `value-proposition`, `growth-loops` |
| **Marketing** | Content Planner | Weekly calendar per company and platform; no two posts on the same project in a week | New (split from Chief) | agency-agents `marketing-social-media-strategist` |
| | LinkedIn, Facebook, Instagram + TikTok agents | Posts, replies (as now) | Have | TeamX |
| | **Email Marketer** | Newsletters and nurture sequences to people who opted in; segments, exit rules, one-click unsubscribe | New | agency-agents `marketing-email-strategist` |
| | **SEO and Website Writer** | Blog posts and service pages for datixai.com and xactgenai.com | New | agency-agents `marketing-seo-specialist` |
| **Sales** | Scout | Job boards and HN "who is hiring" (as now) | Have | TeamX |
| | **Lead Hunter** | Local and country-wide business leads from OpenStreetMap (and Google Maps only if we accept its terms), website check, email check, score 0 to 100 with reasons | New | **datixai/datix-lead-hunter** (our own) |
| | **Intent Finder** | Reddit posts asking for what we sell, through the official Reddit API; read only | New | lead-hunter `reddit-intent-finder` |
| | Lead Desk (CRM) | One CRM, dedupe across both companies, lead split rule (as now) | Have | TeamX |
| | **Outbound Writer** | First notes and follow-ups for leads, signal based (why now), max 2 follow-ups | New (split from LinkedIn/Scout) | agency-agents `sales-outbound-strategist`, TeamX outreach playbook |
| | Proposal Writer | Proposals for Upwork, Fiverr, RFPs, email requests (as now, Proposals screen) | Have | TeamX, `sales-proposal-strategist` |
| | **Pipeline Analyst** (weekly) | Which sources and messages bring replies and wins; stuck deals | New | agency-agents `sales-pipeline-analyst` |
| **Client care** | Inbox Desk | Comments, DMs and email sorted into Action needed, Waiting, Reference; replies drafted | Grow from today's inbox | dhruv `gmail-label` idea |
| | **Client Onboarding** | When a lead is Won: welcome email, kickoff checklist, what we need from the client | New | dhruv `onboarding-kickoff`, `welcome-email` ideas |
| | **Account Manager** | Check-ins, review requests after delivery, repeat work ideas | New | agency-agents `customer-success-manager` |
| | Voice Receptionist (later) | Answers the office number, Urdu and English, hands over to a person | Planned | earlier design in this project |
| **HR** | **Recruiter** | Job posts, screens CVs of people who applied, interview questions | New | agency-agents `recruitment-specialist` |
| | **Staff Onboarding** | Checklists and first-week plan for new team members | New | agency-agents `hr-onboarding` |
| **Admin and finance (light)** | **Admin Assistant** | Invoice drafts and payment reminders, monthly summary. Never moves money | New | agency-agents `finance-bookkeeper-controller` (rules only) |
| **Knowledge and quality** | Archivist | Our files and memory (as now) | Have | TeamX |
| | **Quality Reviewer** | Second check on important outputs (proposals, emails to many people) | New | product-engineering `independent-review` idea |
| | **Security Check** | Runs VibeShield on our websites and on client work before handover | New | **datixai/vibeshield** (our own) |

About 25 roles. They share people names in the cabinet view (each person wears several hats, as today), grouped by department.

**Not taken (against platform rules or our safety rules):** dhruv `ghost-browser` (drives a logged-in browser to avoid bot detection), `upwork-apply` (scrapes Upwork), `skool-monitor` (automated posting in communities), any auto-sending of email replies (Instantly auto-reply), Google Maps scraping by default. Cloud-only services (PandaDoc, Instantly, Apify) are replaced by local tools.

---

## 2. How the full app will work

### 2.1 Agents become data, not code
Today the 7 agents are hard-coded in `engine/engine.js` and `renderer/app.js`. New: one file per agent in `agents/<department>/<id>.md` with
- name, department, seat (which person), model, tools, platforms, autonomy level, schedule
- a short playbook (under 60 lines) condensed from the source role, rewritten for our rules, with credit.

Long role files (agency-agents files are about 15 to 30 KB) are too big for a 20B local model, so we always condense. Adding an agent = adding a file; no engine change.

### 2.2 A work queue instead of one meeting
Today a "meeting" runs 2 to 5 tasks then stops. New: a **task board** (SQLite) shared by all agents.
- Every task: owner agent, company, priority, status (Queued, Working, Waiting for approval, Done, Failed), and a **handoff note** (context, what is needed, quality bar) from agency-agents `handoff-templates`.
- Agents can hand work to each other: Lead Hunter finds a clinic, Outbound Writer drafts the note, Compliance checks it, Chief reviews, owner approves.
- Schedules: Content Planner on Monday, Pipeline Analyst on Friday, Lead Hunter at night, Inbox Desk every hour.
- One GPU queue (already in `engine/llm.js`): calls run one at a time, phone actions and inbox replies first.
- Data moves from one JSON file per company to SQLite (planned in the README), with the same audit log.

### 2.3 The approval filter (Chief of Staff)
Every output gets a tier:
- **Escalate now** (push to phone): a hot lead, a client complaint, a blocked draft, anything with money or a deadline.
- **Brief later** (daily digest at 9:00): routine drafts, new leads under score 60, finished tasks.
- **Park**: ideas and nice-to-haves, visible on desktop only.
The owner can move the line per agent as trust grows (same idea as autonomy levels).

### 2.4 Email
- Each company's own mailbox (Gmail API or IMAP/SMTP), connected once by the owner.
- Inbox Desk sorts and drafts; Email Marketer writes sequences; **nothing is sent without approval** at first, Level 2 only for safe replies later.
- Every list records consent (date, source); every marketing email has one-click unsubscribe; sequences stop on reply, unsubscribe, bounce or after 2 follow-ups.
- Email check from lead-hunter (syntax, disposable, MX) before any address is used.

### 2.5 Lead Hunter inside TeamX
`datix-lead-hunter` is our own MIT tool (Python CLI, SQLite). TeamX runs it as a background job: area plus category plus offer, then imports the scored leads with their reasons into Leads and hands the top ones to the Outbound Writer. OpenStreetMap by default; Google Maps only if the owner ticks "I accept Google's terms" (the risk is ours).

### 2.6 Learning loop
- Weekly **retro** (product-engineering `retro`): what was rejected and why, what got replies, then one concrete change to a playbook or rule, shown to the owner for approval.
- Monthly **strategy** review per company (segments, value proposition, offers).

### 2.7 Portfolio update
Add our open-source tools to `docs/companies/portfolio.md` so agents can mention them truthfully: Datix Lead Hunter, VibeShield (17 of 17 planted issues caught in its benchmark), Liftoff, Overfit.

---

## 3. TeamX Admin (phone)

Manage only, no heavy work. Builds on the phone access already in TeamX (Tailscale only, secret key, audit log).

| Screen | What the owner does |
|---|---|
| **Today** | Daily brief per company from the Chief of Staff; counts; hot items first |
| **Approvals** | Approve, edit, reject, copy (as now), grouped by escalate now and brief later |
| **Messages** | Read inbox items and the drafted replies; approve the reply |
| **Leads** | Pipeline per company, change stage, add a note |
| **Team** | Every agent with status; **turn an agent on or off**; **change or revoke its model**; see the GPU queue |
| **Controls** | Stop all, resume, revoke phone links, autonomy levels (lower only from the phone; raising needs the desktop) |

Notifications: a self-hosted notifier (ntfy) or a Telegram bot sends "escalate now" items to the phone (idea from dhruv `send-telegram`). Later, the page becomes an installable app (PWA, then a native wrapper if needed).

---

## 4. Design (both apps)

The current look will be redesigned to a clean, modern style like Windows 11 and Apple apps. The owner is sending a design reference repository; the redesign follows it. Direction until then:
- One design system (colours, spacing, type, radius) shared by desktop and phone; light and dark.
- Desktop: Windows 11 feel (Segoe UI Variable, soft surfaces, clear left navigation grouped by department, calm colour, one accent per company).
- Phone: Apple-style large titles, bottom tab bar, big touch targets, swipe to approve or reject.
- Fewer things per screen; the cabinet view stays as the home, simplified.

---

## 5. Order of work

| Step | What | Done when |
|---|---|---|
| 0 | Save and secure | All current work committed; Ollama on the office PC reachable only over Tailscale; TeamX scanned with VibeShield |
| 1 | Redesign (design system, desktop and phone) | Both apps follow the new design; every screen checked |
| 2 | Agents as files and the task board (SQLite) | Today's 7 agents run from files; tasks hand off between agents |
| 3 | Sales department | Lead Hunter, Intent Finder, Outbound Writer, Pipeline Analyst working end to end with approvals |
| 4 | Email (mailboxes, Inbox Desk, Email Marketer, Compliance) | Real mailbox connected; drafts approved from the phone |
| 5 | Phone admin v2 (Today, Team on/off, model change, notifications) | Owner runs a full day from the phone |
| 6 | Client care and HR (Onboarding, Account Manager, Recruiter, Staff Onboarding) | A Won lead triggers onboarding drafts; a job post and CV screening work |
| 7 | Learning loop and Voice Receptionist | Weekly retro proposes changes; office number answered |

Platform work that runs alongside (owner): business email on both domains, privacy pages (product-engineering `legal-pages` can draft them), Meta, LinkedIn and TikTok developer apps.
