# Project rules

- Read README.md and docs/RESEARCH.md first. Update README.md (status, build plan, changelog) on every change.
- Local-first: all bulk code, drafts and summaries go to the `local-llm` tools (qwen2.5-coder:14b default, qwen3-coder:30b for hard code, gpt-oss:20b for reasoning and prose) with `output_path`. Claude plans, writes briefs, reviews and runs tests.
- The app itself uses only local models through OmniRoute / Ollama. No cloud model keys in code.
- Official platform APIs only. No automation of personal LinkedIn profiles, no scraping behind logins, no CAPTCHA handling.
- Tokens and secrets live in Windows Credential Manager, never in files or git.
- No long dashes in any text or code. No client names or private data in demo data.
- Commit as the repo's own git identity, no AI attribution. Ask before every push.
