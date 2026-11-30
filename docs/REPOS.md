# GitHub survey: who has built something like this (2026-11-25)

About 130 repos checked with GitHub search (topics: social-media-automation, social-media-agent, ai-marketing, lead-generation, sales-agent, plus keyword searches for LinkedIn, Facebook, Instagram, TikTok, SDR and LangGraph social agents). READMEs of the 14 most relevant were read in full (summaries made locally with gpt-oss:20b, spot-checked).

**Main finding: nobody has built our exact product.** No repo combines (1) several companies in one app, (2) a supervisor plus per-platform agents, (3) local models only, and (4) official APIs with approval. Most projects are single-platform, cloud-model only, and many automate logged-in browsers, which breaks LinkedIn, Meta and TikTok rules.

## A. Building blocks we will use

| Repo | Stars | License | Role in our app |
|------|------:|---------|-----------------|
| gitroomhq/postiz-app | 42.3k | AGPL-3.0 | Scheduling and publishing to all platforms |
| chatwoot/chatwoot | 40.5k | MIT core | Inbox for Messenger and Instagram DMs |
| cheaper-inference/OmniRoute (was diegosouzapw) | 90k | MIT | Model gateway in front of Ollama |
| browser-use/browser-use | 122k | MIT | Public web research only |
| langchain-ai/langgraph-supervisor-py | 1.7k | MIT | Supervisor pattern for the Chief |
| unclecode/crawl4ai | 87.8k | Apache-2.0 | Turning prospect websites into clean text for the agents |
| twentyhq/twenty | 61.4k | AGPL | Option if we outgrow our SQLite CRM |

## B. Closest projects to ours (ideas to borrow)

| Repo | Stars | What it does | Platform access | Local LLM | Approval | Borrow |
|------|------:|--------------|-----------------|-----------|----------|--------|
| eracle/OpenOutreach | 3.8k | Describe your product, it finds fitting people with a written reason each, writes emails | Licensed data provider, no browser, no social accounts | No | Unclear | "Reason why this lead fits" field on every lead; resumable runs |
| ethanplusai/sellbird | 7.2k | Outreach platform on your Claude/ChatGPT plan: finds prospects, writes emails, handles replies | Mixed | No | Yes | Reply handling flow |
| MeowAI-HK/meowus | 10 | Local agent: plans, schedules, approval, publishes | Browser profiles with manual login | Yes | Yes | Calendar plus approval screen layout |
| zackfounder/social-media-automation-agent | 5 | LinkedIn (profile + page), X, Bluesky | Logged-in browser (against LinkedIn rules) | Yes | Yes | Content gating before posting |
| fsferdows/OpenJarvis-Marketing-AI | 2 | Meta ads, comment replies, WhatsApp lead hand-off, Ollama | Meta Graph API + browser | Yes | Unclear | Comment to DM to lead hand-off |
| tanzeeldevAi/reddit-lead-generation-ai-agent | 1 | Finds Reddit/Quora threads where people have the problem you solve, drafts replies | Public pages + browser posting | No | Yes | "Problem-intent" search: find posts asking for what we sell |
| emcie-co/parlant | 18.3k | Rule-following customer agents | Channel adapters | Any provider | Yes | Written guidelines the Chief enforces on every reply |
| darkzOGx/youtube-automation-agent | 5.4k | Runs a YouTube channel end to end | Official YouTube API (OAuth) | No | Yes | Full content pipeline with approval; YouTube later |
| getopenpost/openpost | 1k | Write, design, edit video, schedule | Mixed | Optional | Yes | All-in-one content studio idea |
| SamurAIGPT/postiz-cheap | 1.4k | Postiz-like scheduler with AI writer | Third-party service (MuAPI) | No | Preview | Draft preview UX |
| Katzca/AutoSocial | 1.5k | Local TikTok/Instagram/YouTube posting dashboard | Playwright on logged-in accounts | Unclear | Unclear | Upload queue design (not its access method) |
| Agentfy-io/Agentfy | 615 | Multi-agent microservices for social tasks | Unclear | No | Unclear | MCP-based routing between agents |
| sergebulaev/linkedin-skills, instagram-skills | 6.2k / 0.9k | Writing skills for posts, hooks, carousels | n/a | n/a | n/a | Prompt patterns for our writer agents |

## C. Avoid

- Scrapers of logged-in LinkedIn/Instagram/TikTok data (joeyism/linkedin_scraper, kiryano/Scout, social-media-scraping lists): break platform terms, risk our accounts.
- Tools built on Unipile or similar unofficial LinkedIn access (AgentSDR's LinkedIn part).
- "Money printer" style mass video bots (MoneyPrinterV2/Turbo): spammy output, hurts brand.

## D. What we take from all this

1. Lead card = person + source + "why they fit" + suggested next step (OpenOutreach).
2. Problem-intent listening: search public posts for people asking for what we sell (reddit lead agent); add Reddit and Quora as a later channel since their APIs allow it.
3. Written rules the Chief checks on every outgoing text (Parlant).
4. Calendar plus approval queue as the centre of the app (Meowus, OpenPost, Postiz).
5. Keep official APIs only; that is our main difference and keeps both company accounts safe.

## E. diegosouzapw (OmniRoute author), 69 repositories checked (2026-11-25)

Mostly forks of coding-agent tools. Useful for TeamX:

| Repo | What | Use in TeamX |
|------|------|--------------|
| OmniRoute (now cheaper-inference/OmniRoute, MIT) | One OpenAI-compatible gateway in front of Ollama and other providers, fallback and usage stats | Planned model gateway (Phase 2); one-line base URL change in engine/llm.js |
| awesome-omni-skills (MIT, 4,700 skills) | Curated agent skills incl. cold-email, content-marketer, gtm-engineering, revops, video-outreach | Adapt cold-email and content-marketer playbooks into the agents' writing rules (with credit) |
| ESAA, Event Sourcing for Autonomous Agents (paper + code) | Append-only event log; agents emit intentions under contract, never act directly | Same idea as our approval flow; adopt an append-only audit log of every agent action |
| pixel (fork of pablodelucca/pixel-agents) | Game-style office where agents are visible characters | Inspiration for the cabinet table view |
| awesome-llm-apps (fork) | 100+ runnable agent and RAG examples, some sales and marketing agents | Ideas only |
| translateJS (fork) | Automatic page translation | Possible Urdu / Arabic post versions later |

Avoid: social-auto-upload (uploads to TikTok and others by automating a logged-in browser, against platform terms), wacli and WaCalls (unofficial WhatsApp clients, account ban risk), system_prompts_leaks, OBLITERATUS (removes model safety), openclaw-billing-proxy and CLIProxyAPI (route around provider billing and terms), OmniGlyph (cuts cloud Claude costs; TeamX runs on local models, so no gain).

### What was set up in TeamX 0.4.0 from this list
- **awesome-omni-skills** -> `docs/playbooks/` (outreach, posts, replies). Rewritten for our rules, MIT notice kept in `docs/playbooks/LICENSE-awesome-omni-skills.txt`. Each agent gets the playbooks for its job; Ahmed reviews each draft against the matching playbook.
- **OmniRoute** -> Settings, Model gateway. Any OpenAI-compatible gateway (OmniRoute at http://localhost:20128/v1); tool calling translated to the OpenAI format; API key encrypted with Windows DPAPI. Tested against Ollama's own /v1 endpoint. OmniRoute itself is not installed yet.
- **ESAA** -> `engine/audit.js` and the Audit log screen: append-only JSONL per company, each line hash-chained to the one before, Verify button finds any edit.
- **pixel-agents** -> cabinet animation: working members bob and show typing dots, a moving line links Ahmed to whoever he assigned.
- **translateJS** -> idea only. It translates pages through outside services, so TeamX translates drafts to Urdu or Arabic with the local model instead (private, free).
- **awesome-llm-apps** (ai_email_gtm_outreach_agent, ai_email_gtm_reachout_agent): ideas noted: a separate research step that collects 2 to 4 real facts from the prospect's site before writing, and a writing style choice. Not taken: guessing personal email addresses (privacy and anti-spam risk).

## F. Repos reviewed 2026-11-30

All MIT. Reviewed for what helps TeamX on local models only. Plan built from this: [STRATEGY.md](STRATEGY.md) (draft for discussion).

| Repo | What it is | Take | Skip |
|------|-----------|------|------|
| datixai/datix-lead-hunter (ours) | Python CLI: OpenStreetMap and Google Maps business leads, website check, email check, 0 to 100 score with reasons, Reddit intent, outreach drafts | Run as a background job; scoring by offer; email check; Reddit intent (official API); its message templates per business type (no AI needed) | Google Maps by default (against Google's terms; opt-in only) |
| datixai/vibeshield (ours) | Security scanner for AI-built apps (secrets, open Supabase/Firebase, weak JWT, payments) | Scan our sites, TeamX and client work before handover; a product the agents can market | |
| datixai/liftoff (ours) | Scores a skill repo out of 100 for launch readiness | A product the agents can market; launch checklist for our open-source releases | Not an agent inside TeamX |
| msitarzewski/agency-agents | About 150 agent role files in divisions (marketing, sales, support, HR, finance, strategy) plus handoff templates | Condensed roles: Chief of Staff (escalate, brief, park), Email Strategist rules (consent, exit rules), Outbound Strategist (signals), Pipeline Analyst, Recruiter, HR Onboarding, Customer Success, Compliance; handoff template | Whole files (15 to 30 KB each, too long for a 20B model); China-market and game roles |
| phuryn/product-engineering | 38 skills for building and shipping products | Strategy skills (beachhead segment, value proposition, growth loops), weekly retro, legal-pages (privacy policy needed for Meta and LinkedIn), work-humanizer | Code-shipping skills (not production work) |
| aiagentwithdhruv/skills | 38 skills, mostly cloud services (Instantly, Apify, PandaDoc, Gmail) | Ideas: inbox labels (Action, Waiting, Reference), client onboarding after a win, welcome email, LLM lead classification, casual names in emails, phone notifications | ghost-browser (evades bot detection), upwork-apply (scrapes Upwork), skool-monitor, auto-sending replies, paid cloud services |
