# Research notes (2026-11-24)

What was checked before designing the app, what it means for us, and what is still unknown.

## 1. Agent frameworks

| Option | Finding | Decision |
|--------|---------|----------|
| LangGraph | Most recommended in 2026 for stateful, supervisor-style workflows; works with Ollama (ChatOllama, OpenAI-compatible endpoints). | **Use** for the agent engine. |
| CrewAI | Fastest to prototype role-based crews; accepts Ollama models. Less control and audit detail. | Keep as fallback for quick experiments. |
| AutoGen | Microsoft now points to Microsoft Agent Framework as its successor. | Do not start new work on it. |
| browser-use | MIT, open-source browser agent, runs with Ollama; Python 3.11+ and Playwright. | Use for reading public pages only. |

Sources: dev.to framework comparisons (2026), Browser-Use/browser-use README.

## 2. Model gateway: OmniRoute

- Upstream repo: `diegosouzapw/OmniRoute` (MIT). Many GitHub results are forks; use only upstream.
- One OpenAI-compatible endpoint (default `http://localhost:20128/v1`), routing strategies, fallback tiers, MCP and A2A support, dashboard and analytics. Docker image `diegosouzapw/omniroute`.
- A fresh install has no providers; we add Ollama (`http://localhost:11434/v1`) as the provider and create one route per agent.
- To verify at install: current version, how it handles local Ollama, license of any bundled parts.

## 3. Open-source social and lead tools

| Project | What it is | Use for us |
|---------|-----------|------------|
| Postiz (`gitroomhq/postiz-app`, AGPL-3.0) | Self-hostable social scheduler for many platforms, with an official MCP server and an agent CLI. | Posting and calendar layer. AGPL is fine for internal use; do not ship its code inside a sold product without care. |
| OpenOutreach | Open-source LinkedIn automation for B2B leads. | Ideas only. It automates personal LinkedIn activity, which LinkedIn forbids. |
| OpenReply | Open-source lead-gen copilot with MCP. | Review its listening and scoring ideas. |
| No mature open-source Facebook or Instagram lead agent was found. | | We build our own on the Meta Graph API. |

## 4. Platform rules (the most important findings)

**LinkedIn**
- LinkedIn's help centre says it does not permit third-party software, bots or browser extensions that scrape or automate activity on the site. Accounts can be restricted or closed, and LinkedIn has sued bot users.
- Result: no automation of personal profiles. Company page posting goes through LinkedIn's official API (partner approval needed; scopes still to check). DMs and connection notes are drafted by the agent and sent by a human.

**Facebook and Instagram (Meta)**
- Access through Facebook Login for Business or Business Login for Instagram. Instagram Login no longer needs a linked Facebook Page.
- Messaging permissions include `pages_messaging`, `pages_manage_metadata`, `pages_read_engagement`, `business_management`, plus the Instagram messaging set. App Review is needed for live use.
- A person must start the conversation; cold DMs are not supported by the API. So the agent finds leads through comments, mentions and public posts, replies publicly or answers people who message us.

**TikTok**
- Content Posting API (Direct Post). Until the app passes TikTok's audit, posts are private only (third-party reports also mention a 5-user cap).
- Daily post cap per creator account (around 15 per day, shared across all apps).
- Reported audit needs: consent text before publishing, preview with explicit confirmation, and publish status tracking. Our Approval Inbox covers these.

## 5. Local models on this PC (checked)

Installed: gpt-oss:20b, qwen3-coder:30b, qwen2.5-coder:14b, gemma3:12b, qwen2.5vl:7b, qwen3-embedding:4b, nomic-embed-text. GPU: RTX 5070 Ti 16 GB, so only one large model fits at a time. The Chief must queue model calls (one heavy model loaded, short keep-alive) rather than run six agents in parallel.

## 6. Round 2 findings (2026-11-25)

**LinkedIn company pages (Community Management API)**
- Scopes: `w_organization_social` (post, comment, like as the page) and `r_organization_social` (read page posts, comments, engagement). The signed-in member must be an admin of the page.
- Every app starts in the Development tier (for building and testing, finish within 12 months), then applies for the Standard tier, which needs vetting: business email (no Gmail), legal company name, registered address, website, privacy policy, and a page super admin must verify. The app must not use LinkedIn or Microsoft names or logos.
- To do: datixai.com and xactgenai.com each need a privacy policy page, and we need business email addresses on both domains before applying.

**Postiz: posting only, no inbox**
- No confirmed comment or DM inbox (an open GitHub discussion asks for it; competitors say it has none). Its v2.25 "comments" are internal review notes on drafts.
- Result: Postiz for scheduling and publishing; a separate inbox for replies.

**Chatwoot: the inbox (new in the design)**
- MIT, self-hosted, one inbox for Facebook Messenger and Instagram DMs (plus email, WhatsApp, website chat and an API channel). Pages connect through Meta's official login.
- Has agent bots and its own AI helper (Captain). Our agents plug in as an agent bot: Chatwoot sends each new message to our Chief, the platform agent drafts the reply, approval, then Chatwoot sends it.
- Caveat: one report says self-hosted Instagram setup still goes through a Facebook app route; test early.

**Facebook lead finding is limited by Meta**
- Keyword search of public posts was removed from the Graph API ("Post search has been deprecated"); Meta cut third-party Groups API access in 2024.
- Result: on Facebook the agent works only on our own Pages (posts, comments, Messenger). Group prospecting stays manual: the agent suggests groups and drafts helpful answers, a human posts them.

**Instagram hashtag search**
- 30 unique hashtags per Business account in a rolling 7 days; needs App Review for Instagram Public Content Access. Results paginate at 50.
- The API cannot comment on media found by hashtag. So the agent uses hashtags for research only (who is asking for what), and engagement happens through our own content and inbound DMs.
- Two companies = two accounts = 60 hashtags a week. The Chief must plan the weekly hashtag list (fixed core plus rotating slots).

**OmniRoute in practice**
- Runs on port 20128; guides recommend binding to localhost only and turning on API-key enforcement. It routes to Ollama, it does not run models itself. `model: "auto"` triggers its combo router.
- Exact Ollama provider config is not in public docs we found; check the repo docs at install. Decision: start Phase 1 calling Ollama directly through an OpenAI-compatible client, and switch the base URL to OmniRoute once it is installed and tested (one-line change).

**LangGraph fits the Approval Inbox**
- `interrupt()` pauses the graph and saves state through a checkpointer; `Command(resume=...)` continues after our decision. A SQLite checkpointer package exists (`langgraph-checkpoint-sqlite`). The supervisor routes to specialist agents through handoff tools.
- Design: every "send" tool calls `interrupt()` unless that action is at Level 2.

**Open-source SDR agents**
- AgentSDR: MIT, Docker + Postgres, email, LinkedIn and WhatsApp campaigns, early v0.1, bring-your-own keys. Its LinkedIn part relies on Unipile (unofficial LinkedIn access), so we do not use that part. Worth reading for its reply-reading CRM and enrichment table ideas.
- ZeroGTM and Hermes AI SDR: self-hosted SDR/enrichment engines; n8n with its Ollama connector is a common local pattern. Ideas only; our core stays LangGraph.

## 7. What this means for getting clients

Platform rules block cold outreach on Facebook and Instagram and bots on LinkedIn profiles. So the agents win clients in three legal ways:
1. **Content that pulls** (the main engine): problem, build, result, call to action posts per company, scheduled through Postiz, plus reels from our own projects.
2. **Fast, smart replies**: every comment and DM answered or queued within the hour through Chatwoot and the page APIs; the Lead Desk scores each person.
3. **Research plus human send**: agents find prospects on public websites, job posts and hashtags, write a short brief and a personal draft; we send it from our own LinkedIn or email.

Updated stack: LangGraph + Ollama (OmniRoute later) + Postiz (publish) + Chatwoot (inbox) + SQLite CRM.

## 8. Still open

1. TikTok: is there any comment or DM API for business accounts outside the Research API? Not checked yet.
2. Instagram Business Discovery: does it count against the 30 hashtag limit? Not confirmed.
3. Chatwoot self-hosted Instagram setup: test with a real page.
4. Business email addresses and privacy policy pages for both domains (needed for LinkedIn Standard tier and Meta App Review).

## Sources

- https://github.com/diegosouzapw/OmniRoute
- https://github.com/gitroomhq/postiz-app
- https://mcpservers.org/servers/postiz-mcp
- https://github.com/Browser-Use/browser-use
- https://dev.to/pooyagolchian/ai-agents-in-2026-langgraph-vs-crewai-vs-smolagents-with-real-benchmarks-on-local-llms-4ma1
- https://syncgtm.com/blog/ai-lead-generation-agent-github
- https://www.linkedin.com/help/linkedin/answer/a1341387
- https://www.linkedin.com/help/linkedin/answer/90586
- https://developers.facebook.com/documentation/instagram-platform/overview
- https://developers.facebook.com/documentation/business-messaging/messenger-platform/overview
- https://developers.tiktok.com/doc/content-sharing-guidelines
- https://developers.tiktok.com/doc/content-posting-api-get-started
- https://learn.microsoft.com/en-us/linkedin/marketing/increasing-access
- https://learn.microsoft.com/en-us/linkedin/marketing/community-management/community-management-api-migration-guide
- https://github.com/gitroomhq/postiz-app/discussions/235
- https://github.com/chatwoot/chatwoot
- https://www.chatwoot.com/blog/instagram-channel-agent-bots-more
- https://techcrunch.com/2024/02/05/meta-cuts-off-third-party-access-to-facebook-groups-leaving-developers-and-customers-in-disarray/amp
- https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/hashtag-search
- https://instagit.com/diegosouzapw/OmniRoute/how-to-set-up-omniroute-local-ai-gateway/
- https://docs.langchain.com/oss/python/langgraph/human-in-the-loop
- https://aiindigo.com/blog/agentsdr-open-source-ai-sdr-for-email-linkedin-and-whatsapp-outreach
- https://contabo.com/blog/self-hosted-ai-sales-agent-lead-research-outreach/
