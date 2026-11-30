// TeamX agent engine: the Chief plans, worker agents act through tools, the Chief reviews,
// and every outgoing item stops in Approvals for a human. State is saved after every step.
'use strict';
const { EventEmitter } = require('events');
const rules = require('./rules');

const AGENTS = {
  chief: { seat: 'chief', name: 'Chief', job: 'supervise the team: plan tasks, review every draft, enforce the rules' },
  archivist: { seat: 'knowledge', name: 'Archivist', job: 'know our services, past projects and what worked; answer questions from the knowledge base and save useful notes', platforms: [] },
  linkedin: { seat: 'bizdev', name: 'LinkedIn Agent', job: 'grow the LinkedIn company page and find B2B clients; personal outreach is only drafted for a human to send', platforms: ['LinkedIn'] },
  facebook: { seat: 'facebook', name: 'Facebook Agent', job: 'run the Facebook page: posts, comment replies and Messenger replies to people who wrote first', platforms: ['Facebook'] },
  social: { seat: 'social', name: 'Insta + TikTok Agent', job: 'run Instagram and TikTok: reel and carousel ideas with captions, comment and DM replies', platforms: ['Instagram', 'TikTok'] },
  leads: { seat: 'knowledge', name: 'Lead Desk', job: 'keep the CRM clean: add real leads found in messages, score them against the ideal client, set next steps', platforms: [] },
  scout: { seat: 'bizdev', name: 'Scout', job: 'find businesses that need our services in public job posts and tech forums, read their public websites, and write a short brief plus a personal note that a human sends', platforms: [] }
};
// Default names per seat; each company can set its own in companies.js (team).
const DEFAULT_TEAM = { chief: 'Ahmed', bizdev: 'Ashir', facebook: 'Asar', social: 'Seher', knowledge: 'Kashif' };
const personOf = (company, agent) => {
  const seat = (AGENTS[agent] || AGENTS.chief).seat;
  return ((company && company.team) || {})[seat] || DEFAULT_TEAM[seat];
};
const WORKERS = ['archivist', 'linkedin', 'facebook', 'social', 'leads', 'scout'];
const SOURCE_IDS = ['hn', 'remotive', 'remoteok', 'arbeitnow'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const TOOLS = {
  search_knowledge: { who: 'all', args: '{"query": "what to look up"}', help: 'search our files and saved notes' },
  remember: { who: 'all', args: '{"note": "one useful fact or lesson"}', help: 'save a note to team memory' },
  list_inbox: { who: ['linkedin', 'facebook', 'social', 'leads'], args: '{}', help: 'open comments and DMs on your platforms' },
  draft_reply: { who: ['linkedin', 'facebook', 'social'], args: '{"message_id": "M1", "text": "reply"}', help: 'draft a reply that answers exactly what the person asked; mention only a project that fits their question' },
  draft_post: { who: ['linkedin', 'facebook', 'social'], args: '{"platform": "LinkedIn", "title": "short topic", "text": "full post", "day": "Mon-Sun", "time": "10:00"}', help: 'draft a post for the calendar' },
  list_leads: { who: ['linkedin', 'leads'], args: '{}', help: 'see current leads' },
  draft_outreach: { who: ['linkedin'], args: '{"lead_id": "L1", "text": "short personal note"}', help: 'draft a LinkedIn note a human will send' },
  add_lead: { who: ['leads'], args: '{"name": "", "org": "", "platform": "", "need": "", "why": "why they fit", "score": 0-100, "source_message_id": "M1"}', help: 'add a lead found in a real message (never invent people)' },
  update_lead: { who: ['leads'], args: '{"id": "L1", "stage": "New|Contacted|Replied|Meeting|Won|Lost", "score": 0-100, "next": "next step"}', help: 'update a lead' },
  find_prospects: { who: ['scout'], args: '{"source": "hn|remotive|remoteok|arbeitnow", "query": "search words"}', help: 'search a public source for people or companies that may need our services; new results are saved as prospects' },
  list_prospects: { who: ['scout'], args: '{}', help: 'see saved prospects that have no brief yet' },
  read_website: { who: ['scout'], args: '{"url": "https://..."}', help: 'read a public web page (company site, job post)' },
  write_brief: { who: ['scout'], args: '{"prospect_id": "S1", "fit_score": 0-100, "brief": "who they are, what they need, why we fit", "note": "short personal message a human will send", "channel": "Email|LinkedIn|HN reply|Website form"}', help: 'save a brief and a personal note for a prospect (a human sends it)' },
  dismiss_prospect: { who: ['scout'], args: '{"prospect_id": "S1", "reason": "why not a fit"}', help: 'mark a prospect as not a fit' },
  finish: { who: 'all', args: '{"summary": "what you did"}', help: 'end the task' }
};
const allowed = (agent, tool) => TOOLS[tool] && (TOOLS[tool].who === 'all' || TOOLS[tool].who.includes(agent));

// Native tool definitions (Ollama / OpenAI format) built from the TOOLS table.
function toolSchemas(agent) {
  return Object.entries(TOOLS).filter(([n]) => allowed(agent, n)).map(([name, t]) => {
    const keys = [...t.args.matchAll(/"(\w+)":/g)].map(m => m[1]);
    const properties = {};
    for (const k of keys) properties[k] = /score/.test(k) ? { type: 'number', description: '0-100' } : k === 'source' ? { type: 'string', enum: SOURCE_IDS } : { type: 'string', description: k === 'day' ? 'Mon, Tue, Wed, Thu, Fri, Sat or Sun' : k === 'stage' ? 'New, Contacted, Replied, Meeting, Won or Lost' : k.replace(/_/g, ' ') };
    return { type: 'function', function: { name, description: t.help, parameters: { type: 'object', properties, required: keys.filter(k => !['score', 'next', 'stage', 'org', 'source_message_id'].includes(k) || name === 'add_lead' && k === 'source_message_id') } } };
  });
}

// Portfolio lines look like "- Name (public): what it is". The name is the part before "(" or ":";
// "Fisicora / AI Fitness Tracker" gives two aliases.
const projectName = line => line.replace(/^- /, '').split(/[(:]/)[0].trim();
const GENERIC = new Set(['ai', 'the', 'for', 'and', 'our', 'with', 'app', 'apps', 'system', 'project', 'own', 'client']);
const sigWords = s => String(s).toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !GENERIC.has(w));
// Find the one portfolio line a claim is about. Matches the whole name first, then shared distinctive words.
// Returns null when nothing (or more than one line equally) fits, so the caller can fall back to the profile.
function pickProject(lines, project) {
  const p = String(project || '').toLowerCase().trim();
  if (!p || p === 'company' || p === 'none') return null;
  const entries = lines.map(line => ({ line, aliases: projectName(line).toLowerCase().split(/\s*\/\s*/).filter(Boolean) })).filter(e => e.aliases.length);
  const exact = entries.find(e => e.aliases.includes(p));
  if (exact) return exact.line;
  let best = null, bestLen = 0;
  for (const e of entries) for (const a of e.aliases) {
    if (a.length >= 4 && (p.includes(a) || a.includes(p)) && a.length > bestLen) { best = e.line; bestLen = a.length; }
  }
  if (best) return best;
  const want = new Set(sigWords(p));
  let top = 0, hits = [];
  for (const e of entries) {
    const n = [...new Set(e.aliases.flatMap(sigWords))].filter(w => want.has(w)).length;
    if (n > top) { top = n; hits = [e.line]; } else if (n && n === top) hits.push(e.line);
  }
  return hits.length === 1 ? hits[0] : null;
}

// Does a draft say anything about our own work that must be checked against the portfolio?
const CLAIM_WORDS = /\bwe(?:'ve| have| had)?\s+(?:already\s+)?(?:built|developed|created|delivered|made|launched|shipped|designed|deployed|helped|worked|completed|implemented)\b|\bour\s+(?:project|projects|client|clients|work|product|products|system|app|case stud)|\bfor (?:a|one of our|our) clients?\b|\bcase stud(?:y|ies)\b|\d+(?:\.\d+)?\s?%|\baccuracy\b/i;
function makesClaims(text, names) {
  const t = String(text || '');
  if (CLAIM_WORDS.test(t)) return true;
  const low = t.toLowerCase();
  return names.some(n => n.toLowerCase().split(/\s*\/\s*/).some(a => a.length >= 4 && low.includes(a)));
}

class Engine extends EventEmitter {
  // deps: { db, knowledge, chat, settings(), companies, paused() }
  constructor(deps) { super(); this.sources = require('./sources'); Object.assign(this, deps); this.busy = false; this.status = {}; }

  url() { return this.settings().ollamaUrl; }
  // Each company has its own list of real projects (OUR PROJECTS), so one company never claims the other's work.
  // A plain string is accepted too and then applies to every company.
  portfolioFor(ws) {
    const p = this.portfolio;
    return (p && typeof p === 'object' ? p[ws] : p) || '';
  }
  // Append-only audit trail (engine/audit.js). Long values are trimmed; nothing here is ever rewritten.
  log(ws, actor, type, data) {
    if (!this.audit) return;
    const trim = v => typeof v === 'string' ? v.slice(0, 600) : v && typeof v === 'object' ? JSON.parse(JSON.stringify(v, (k, x) => typeof x === 'string' ? x.slice(0, 600) : x)) : v;
    try { this.audit.append(ws, actor, type, trim(data)); } catch {}
  }
  // Per company: the owner of each company can turn its agents off and pick their model (phone or desktop).
  // settings.agentsOff = { ws: [agent ids] }, settings.companyModels = { ws: { agent: model } }.
  model(agent, ws) { const m = ((this.settings().companyModels || {})[ws] || {})[agent]; return m || this.settings().models[agent]; }
  isOn(ws, agent) { return agent === 'chief' || !(((this.settings().agentsOff || {})[ws]) || []).includes(agent); }
  agentList(ws) {
    const st = this.status[ws] || {};
    return Object.keys(AGENTS).map(id => ({ id, name: AGENTS[id].name, person: personOf(this.companies[ws], id), seat: AGENTS[id].seat,
      job: AGENTS[id].job, model: this.model(id, ws), enabled: this.isOn(ws, id), locked: id === 'chief',
      state: (st[id] || {}).state || 'idle', task: (st[id] || {}).task || '' }));
  }
  checkPaused() { if (this.paused()) throw new Error('Stopped'); }

  setStatus(ws, agent, state, task) {
    this.status[ws] = this.status[ws] || {};
    this.status[ws][agent] = { state, task: task || '' };
    this.emit('status', { ws, status: this.status[ws] });
  }
  activity(ws, agent, text) {
    this.db.update(ws, d => { d.activity.unshift({ agent, text, at: new Date().toISOString() }); d.activity.length = Math.min(d.activity.length, 300); });
    this.emit('changed', ws);
  }

  system(ws, agent) {
    const c = this.companies[ws];
    return `You are ${personOf(c, agent)}, the ${AGENTS[agent].name} in TeamX, the AI growth team of ${c.name} (${c.site}). Your job: ${AGENTS[agent].job}.
Company: ${c.profile}
Rules: Never use em dash or en dash characters. Never mention prices, discounts, contracts or client names. Never invent facts, numbers, people or results. Facebook and Instagram DMs only go to people who wrote first. LinkedIn personal messages are only drafted. Posts follow: real problem, what we build, result or pattern, call to action "${c.cta}". Write in clear, warm, professional English.${this.playbookFor(agent)}`;
  }

  // Writing playbooks (docs/playbooks) each agent follows.
  playbookFor(agent) {
    const p = this.playbooks || {};
    const map = { linkedin: ['posts', 'outreach', 'replies'], facebook: ['posts', 'replies'], social: ['posts', 'replies'], scout: ['outreach', 'replies'], leads: ['replies'] };
    const txt = (map[agent] || []).map(k => p[k]).filter(Boolean).join('\n\n');
    return txt ? '\n\nFollow these playbooks:\n' + txt : '';
  }
  playbookForKind(kind) {
    const p = this.playbooks || {};
    return (kind === 'Post' ? p.posts : kind === 'Outreach draft' ? p.outreach : p.replies) || '';
  }

  async ask(ws, agent, messages, json, tools) {
    this.checkPaused();
    return this.chat({ url: this.url(), model: this.model(agent, ws), messages: [{ role: 'system', content: this.system(ws, agent) }, ...messages], json, tools, gateway: this.gateway ? this.gateway() : null });
  }

  context(ws) {
    const d = this.db.get(ws);
    const open = d.inbox.filter(m => m.status === 'New');
    const pending = d.approvals.filter(a => a.status === 'Pending' || a.status === 'Blocked');
    const byPf = {};
    d.posts.filter(p => p.status !== 'Rejected').forEach(p => { byPf[p.platform] = (byPf[p.platform] || 0) + 1; });
    return [
      `Today: ${new Date().toDateString()}.`,
      `Inbox: ${open.length} new messages (${open.map(m => `${m.platform} ${m.type}`).join(', ') || 'none'}).`,
      `Leads: ${d.leads.filter(l => l.stage === 'New').length} new, ${d.leads.length} total.`,
      `Waiting for human approval: ${pending.length}.`,
      `Posts in calendar this week by platform: ${JSON.stringify(byPf)}.`,
      `Prospects: ${(d.prospects || []).filter(p => p.status === 'New').length} without a brief, ${(d.prospects || []).filter(p => p.status === 'Briefed').length} briefed. Search words for this company: ${(this.settings().keywords || {})[ws] || 'use the services in the profile'}.`,
      `Team memory (latest): ${d.memory.slice(-10).map(m => '- ' + m.text).join(' ') || 'none yet'}`
    ].join('\n');
  }

  /* ---------- the cycle ---------- */
  async runCycle(ws, goal) {
    if (this.busy) throw new Error('The team is already working. Wait for this run to finish.');
    this.busy = true;
    const run = { id: this.db.id('R'), started: new Date().toISOString(), goal: goal || '', tasks: [], summary: '' };
    const drafts = [];
    this.log(ws, 'chief', 'run.start', { run: run.id, goal: run.goal });
    try {
      this.setStatus(ws, 'chief', 'working', 'Planning the run');
      const plan = await this.plan(ws, goal);
      run.summary = plan.summary;
      this.log(ws, 'chief', 'plan', { run: run.id, summary: plan.summary, tasks: plan.tasks });
      this.activity(ws, 'chief', 'Plan: ' + plan.summary);
      for (const t of plan.tasks) {
        this.checkPaused();
        const r = await this.work(ws, t.agent, t.goal, drafts);
        run.tasks.push({ agent: t.agent, goal: t.goal, result: r, steps: this.lastSteps || [] });
      }
      this.setStatus(ws, 'chief', 'working', `Reviewing ${drafts.length} drafts`);
      for (const id of drafts) { this.checkPaused(); await this.review(ws, id); }
      this.activity(ws, 'chief', `Run finished: ${run.tasks.length} tasks, ${drafts.length} drafts sent to Approvals.`);
    } catch (err) {
      run.error = err.message;
      this.activity(ws, 'chief', err.message === 'Stopped' ? 'Run stopped by you.' : 'Run failed: ' + err.message);
    } finally {
      run.finished = new Date().toISOString();
      this.log(ws, 'chief', 'run.end', { run: run.id, error: run.error || null, tasks: run.tasks.map(t => ({ agent: t.agent, result: t.result })) });
      this.db.update(ws, d => { d.runs.unshift(run); d.runs.length = Math.min(d.runs.length, 50); });
      for (const a of Object.keys(AGENTS)) this.setStatus(ws, a, 'idle', '');
      this.busy = false;
      this.emit('changed', ws);
    }
    return run;
  }

  async plan(ws, goal) {
    const r = await this.ask(ws, 'chief', [{ role: 'user', content:
`Plan this run for the team. Workers: ${WORKERS.filter(a => this.isOn(ws, a)).map(a => `${a} (${AGENTS[a].job}${AGENTS[a].platforms.length ? '; platforms: ' + AGENTS[a].platforms.join(', ') : ''})`).join('; ')}.
Only the platform agents (linkedin, facebook, social) can reply to messages or draft posts. The archivist cannot draft anything.
Current state:
${this.context(ws)}
${goal ? 'Goal from the owner: ' + goal : 'No special goal: answer new inbox messages first, then keep each platform posting about 3 times a week, then grow leads.'}
Return JSON: {"summary": "one sentence", "tasks": [{"agent": "worker id", "goal": "clear task in one or two sentences"}]}. Use 2 to 5 tasks, at most one per worker.` }], true);
    const seen = new Set();
    const tasks = (Array.isArray(r.tasks) ? r.tasks : []).filter(t => t && WORKERS.includes(t.agent) && this.isOn(ws, t.agent) && t.goal && !seen.has(t.agent) && seen.add(t.agent)).slice(0, 5);
    // Guarantee in code: every platform with new messages gets its own agent, so nobody waits for a reply.
    const open = this.db.get(ws).inbox.filter(m => m.status === 'New');
    for (const agent of ['facebook', 'social', 'linkedin'].filter(a => this.isOn(ws, a))) { // agents turned off are skipped
      const mine = open.filter(m => AGENTS[agent].platforms.includes(m.platform));
      if (!mine.length) continue;
      const t = tasks.find(x => x.agent === agent);
      const need = `Reply to the ${mine.length} new ${AGENTS[agent].platforms.join('/')} message(s) in your inbox.`;
      if (!t) tasks.unshift({ agent, goal: need });
      else if (!/repl|inbox|message|comment|dm/i.test(t.goal)) t.goal = need + ' Then: ' + t.goal;
    }
    if (!tasks.length) throw new Error('The Chief returned no usable tasks');
    return { summary: String(r.summary || 'Run planned'), tasks };
  }

  toolList(agent) {
    return Object.entries(TOOLS).filter(([n]) => allowed(agent, n)).map(([n, t]) => `- ${n} ${t.args}: ${t.help}`).join('\n');
  }

  async work(ws, agent, goal, drafts) {
    this.setStatus(ws, agent, 'working', goal);
    this.activity(ws, agent, 'Started: ' + goal);
    const msgs = [{ role: 'user', content:
`Task from the Chief: ${goal}
Team state:
${this.context(ws)}
Your tools:
${this.toolList(agent)}
${AGENTS[agent].platforms.length ? 'You may only draft for: ' + AGENTS[agent].platforms.join(', ') + '.' : ''}
Work step by step: call one tool at a time. If you cannot call tools, reply with ONE JSON object like {"thought": "first see the open messages", "tool": "list_inbox", "args": {}}.
Call finish when done.` }];
    let summary = '';
    const steps = [];
    const schemas = toolSchemas(agent);
    const maxSteps = agent === 'scout' ? 12 : 7;
    for (let step = 0; step < maxSteps; step++) {
      let r;
      try { r = await this.ask(ws, agent, msgs, true, schemas); }
      catch (err) { if (err.message === 'Stopped' || /^Model error|not found|ECONNREFUSED|fetch failed/i.test(err.message)) throw err; steps.push({ tool: '(bad reply)', result: err.message });
        if (msgs[msgs.length - 1].role === 'user' && /^Your last reply/.test(msgs[msgs.length - 1].content)) continue;
        msgs.push({ role: 'user', content: 'Your last reply had no JSON object. Reply now with exactly one JSON object and nothing else, for example {"thought": "check messages", "tool": "list_inbox", "args": {}}' }); continue; }
      const tool = String(r.tool || r.action || r.name || '');
      const args = r.args || r.arguments || r.parameters || {};
      if (tool === 'finish') { summary = String(args.summary || r.thought || 'Done'); break; }
      let result;
      try {
        if (!allowed(agent, tool)) throw new Error(`Tool "${tool}" is not available to you. Use one of the listed tools, or finish.`);
        result = await this.tool(ws, agent, tool, args, drafts);
      } catch (err) { if (err.message === 'Stopped') throw err; result = 'Error: ' + err.message; }
      steps.push({ tool, result: String(result).slice(0, 200) });
      this.log(ws, agent, 'tool', { tool, args, result: String(result) });
      // Same call repeated: nudge the agent to move on.
      const repeat = steps.length >= 2 && steps[steps.length - 2].tool === tool && steps[steps.length - 2].result === steps[steps.length - 1].result;
      const nudge = repeat ? '\nYou already did this. Take the next action now (for example draft_reply or draft_post), or finish.' : '';
      if (r.native) msgs.push({ role: 'assistant', content: '', tool_calls: [{ function: { name: tool, arguments: args } }] }, { role: 'tool', tool_name: tool, content: String(result) + nudge });
      else msgs.push({ role: 'assistant', content: JSON.stringify({ thought: r.thought || '', tool, args }) }, { role: 'user', content: 'Result: ' + result + nudge + '\nNext step (JSON).' });
    }
    summary = summary || 'Stopped after the step limit';
    this.lastSteps = steps;
    this.activity(ws, agent, 'Done: ' + summary);
    this.setStatus(ws, agent, 'idle', '');
    return summary;
  }

  /* ---------- tools ---------- */
  async tool(ws, agent, name, a, drafts) {
    const d = this.db.get(ws);
    const pfs = AGENTS[agent].platforms;
    switch (name) {
      case 'search_knowledge': {
        const q = String(a.query || '').slice(0, 300);
        const hits = this.knowledge ? await this.knowledge.search(q, 3).catch(() => []) : [];
        const notes = d.memory.filter(m => q.split(/\W+/).some(w => w.length > 3 && m.text.toLowerCase().includes(w.toLowerCase()))).slice(-3);
        const out = [...hits.map(h => h.text.slice(0, 500)), ...notes.map(n => 'Note: ' + n.text)];
        return out.length ? out.join('\n---\n') : 'Nothing found. Use the company profile.';
      }
      case 'remember': {
        const note = rules.fixText(a.note).slice(0, 400);
        if (!note) throw new Error('Empty note');
        this.db.update(ws, x => { x.memory.push({ text: note, agent, at: new Date().toISOString() }); x.memory = x.memory.slice(-200); });
        return 'Saved.';
      }
      case 'list_inbox': {
        const list = d.inbox.filter(m => m.status === 'New' && (agent === 'leads' || pfs.includes(m.platform)));
        return list.length ? list.map(m => `${m.id} | ${m.platform} ${m.type} from ${m.from}: ${m.text}`).join('\n') : 'No new messages on your platforms.';
      }
      case 'draft_reply': {
        const m = d.inbox.find(x => x.id === a.message_id);
        if (!m) throw new Error('No message with that id');
        if (!pfs.includes(m.platform)) throw new Error('That message is not on your platform');
        if (m.status !== 'New') throw new Error('That message already has a reply');
        const id = this.addDraft(ws, { agent, kind: (m.type || 'Comment') + ' reply', platform: m.platform, title: 'Reply to ' + m.from, text: a.text, messageId: m.id });
        this.db.update(ws, x => { const mm = x.inbox.find(y => y.id === m.id); mm.status = 'Drafted'; mm.draft = rules.fixText(a.text); });
        drafts.push(id);
        return `Draft ${id} created and sent to the Chief for review.`;
      }
      case 'draft_post': {
        const platform = pfs.includes(a.platform) ? a.platform : pfs[0];
        let day = DAYS.findIndex(x => String(a.day || '').toLowerCase().startsWith(x.toLowerCase()));
        if (day < 0) day = Math.min(6, ((new Date().getDay() + 6) % 7) + 1);
        const time = /^\d{1,2}:\d{2}$/.test(a.time || '') ? a.time : '10:00';
        const id = this.addDraft(ws, { agent, kind: 'Post', platform, title: String(a.title || 'Post').slice(0, 80), text: a.text });
        this.db.update(ws, x => x.posts.push({ id: 'P' + id, approvalId: id, platform, day, time, title: String(a.title || 'Post').slice(0, 80), status: 'Needs approval' }));
        drafts.push(id);
        return `Post draft ${id} for ${platform} on ${DAYS[day]} ${time} sent to the Chief for review.`;
      }
      case 'list_leads':
        return d.leads.length ? d.leads.slice(0, 30).map(l => `${l.id} | ${l.name}, ${l.org} | ${l.platform} | ${l.need} | score ${l.score} | ${l.stage}`).join('\n') : 'No leads yet.';
      case 'draft_outreach': {
        const l = d.leads.find(x => x.id === a.lead_id);
        if (!l) throw new Error('No lead with that id');
        const id = this.addDraft(ws, { agent, kind: 'Outreach draft', platform: 'LinkedIn', title: 'Note to ' + l.name, text: a.text, leadId: l.id });
        drafts.push(id);
        return `Outreach draft ${id} created. A human will send it.`;
      }
      case 'add_lead': {
        const m = d.inbox.find(x => x.id === a.source_message_id);
        if (!m) throw new Error('Leads must come from a real inbox message: give source_message_id');
        if (d.leads.some(l => l.sourceMessageId === m.id)) throw new Error('A lead for that message already exists');
        // Lead split rule: a person who is already a lead of the other company stays with that company.
        const who = String(a.name || m.from).trim().toLowerCase();
        for (const w of Object.keys(this.companies)) {
          if (w === ws) continue;
          const other = this.db.get(w).leads.find(l => l.platform === m.platform && String(l.name || '').trim().toLowerCase() === who);
          if (other) {
            this.activity(ws, 'leads', `${a.name || m.from} (${m.platform}) is already a lead of ${this.companies[w].name}. Not added; ask the owner if both companies should talk to them.`);
            throw new Error(`This person is already a lead of ${this.companies[w].name}. Do not contact them; the owner decides.`);
          }
        }
        const id = this.db.id('L');
        this.db.update(ws, x => x.leads.push({ id, name: String(a.name || m.from), org: String(a.org || ''), platform: m.platform, need: String(a.need || ''), why: String(a.why || ''), score: Math.max(0, Math.min(100, +a.score || 50)), stage: 'New', next: 'Reply and qualify', owner: agent, sourceMessageId: m.id, at: new Date().toISOString() }));
        this.activity(ws, 'leads', `New lead: ${a.name || m.from} (${m.platform}).`);
        return `Lead ${id} added.`;
      }
      case 'update_lead': {
        const ok = this.db.update(ws, x => { const l = x.leads.find(y => y.id === a.id); if (!l) return false;
          if (['New', 'Contacted', 'Replied', 'Meeting', 'Won', 'Lost'].includes(a.stage)) l.stage = a.stage;
          if (a.score != null && a.score !== '' && Number.isFinite(+a.score)) l.score = Math.max(0, Math.min(100, +a.score));
          if (a.next) l.next = String(a.next); return true; });
        if (!ok) throw new Error('No lead with that id');
        return 'Lead updated.';
      }
      case 'find_prospects': {
        const source = SOURCE_IDS.includes(a.source) ? a.source : 'hn';
        const found = await this.sources.search(source, a.query || '', 12);
        // Lead split rule: skip anything either company already has.
        const known = new Set();
        for (const w of Object.keys(this.companies)) { const x = this.db.get(w); (x.prospects || []).forEach(p => known.add(p.url)); x.leads.forEach(l => l.url && known.add(l.url)); }
        const fresh = found.filter(f => f.url && !known.has(f.url)).slice(0, 8);
        if (!fresh.length) return `No new results on ${source} for "${a.query}". Try other words or another source.`;
        const added = fresh.map(f => ({ id: this.db.id('S'), ...f, status: 'New', foundBy: agent, query: String(a.query || ''), at: new Date().toISOString() }));
        this.db.update(ws, x => { x.prospects = [...added, ...(x.prospects || [])].slice(0, 400); });
        this.emit('changed', ws);
        return added.map(p => `${p.id} | ${p.title} | ${p.org} | ${p.text.slice(0, 220).replace(/\s+/g, ' ')}`).join('\n');
      }
      case 'list_prospects': {
        const list = (d.prospects || []).filter(p => p.status === 'New').slice(0, 10);
        return list.length ? list.map(p => `${p.id} | ${p.source} | ${p.title} | ${p.org} | ${p.url}`).join('\n') : 'No prospects waiting. Use find_prospects.';
      }
      case 'read_website': {
        const r = await this.sources.readWebsite(String(a.url || ''));
        return `${r.title}\n${r.description}\n${r.text.slice(0, 2500)}`;
      }
      case 'write_brief': {
        const p = (d.prospects || []).find(x => x.id === a.prospect_id);
        if (!p) throw new Error('No prospect with that id');
        if (p.status !== 'New') throw new Error('That prospect already has a brief');
        const score = Math.max(0, Math.min(100, +a.fit_score || 0));
        const brief = rules.fixText(a.brief).slice(0, 900);
        if (!brief) throw new Error('Brief is empty');
        if (score < 40) {
          this.db.update(ws, x => { const y = x.prospects.find(z => z.id === p.id); y.status = 'Low fit'; y.brief = brief; y.score = score; });
          return 'Saved as low fit. No message drafted.';
        }
        const channel = ['Email', 'LinkedIn', 'HN reply', 'Website form'].includes(a.channel) ? a.channel : 'Email';
        const id = this.addDraft(ws, { agent, kind: 'Outreach draft', platform: channel, title: `${p.org || p.title} (${this.sources.SOURCES[p.source] ? this.sources.SOURCES[p.source].name : p.source})`, text: a.note, prospectId: p.id, url: p.url });
        this.db.update(ws, x => { const y = x.prospects.find(z => z.id === p.id); y.status = 'Briefed'; y.brief = brief; y.score = score; y.approvalId = id; });
        drafts.push(id);
        return `Brief saved and note ${id} sent to the Chief for review. A human will send it.`;
      }
      case 'dismiss_prospect': {
        const ok = this.db.update(ws, x => { const y = (x.prospects || []).find(z => z.id === a.prospect_id); if (!y) return false; y.status = 'Dismissed'; y.brief = rules.fixText(a.reason).slice(0, 300); return true; });
        if (!ok) throw new Error('No prospect with that id');
        return 'Dismissed.';
      }
    }
    throw new Error('Unknown tool');
  }

  // Run one agent on one task (used by Find prospects), then the Chief reviews its drafts.
  async runTask(ws, agent, goal) {
    if (!this.isOn(ws, agent)) throw new Error(`${AGENTS[agent].name} is turned off for ${this.companies[ws].name}. Turn it on in Team.`);
    if (this.busy) throw new Error('The team is already working. Wait for this run to finish.');
    this.busy = true;
    const run = { id: this.db.id('R'), started: new Date().toISOString(), goal, tasks: [], summary: `${AGENTS[agent].name}: ${goal}` };
    this.log(ws, agent, 'run.start', { run: run.id, goal });
    const drafts = [];
    try {
      const r = await this.work(ws, agent, goal, drafts);
      run.tasks.push({ agent, goal, result: r, steps: this.lastSteps || [] });
      this.setStatus(ws, 'chief', 'working', `Reviewing ${drafts.length} drafts`);
      for (const id of drafts) { this.checkPaused(); await this.review(ws, id); }
    } catch (err) {
      run.error = err.message;
      this.activity(ws, agent, err.message === 'Stopped' ? 'Stopped by you.' : 'Failed: ' + err.message);
    } finally {
      run.finished = new Date().toISOString();
      this.log(ws, 'chief', 'run.end', { run: run.id, error: run.error || null, tasks: run.tasks.map(t => ({ agent: t.agent, result: t.result })) });
      this.db.update(ws, d => { d.runs.unshift(run); d.runs.length = Math.min(d.runs.length, 50); });
      for (const a of Object.keys(AGENTS)) this.setStatus(ws, a, 'idle', '');
      this.busy = false;
      this.emit('changed', ws);
    }
    return run;
  }

  // Paste-in proposal or reply for platforms without an open API (Upwork, Fiverr, Reddit, Quora, LinkedIn posts).
  async draftProposal(ws, { platform, url, text }) {
    const post = rules.fixText(text).slice(0, 6000);
    if (post.length < 30) throw new Error('Paste the full job post or thread text first');
    const isJob = /upwork|fiverr|freelancer|job/i.test(platform);
    const hits = this.knowledge ? await this.knowledge.search(post.slice(0, 500), 3).catch(() => []) : [];
    const kind = isJob ? 'Proposal' : 'Thread reply';
    const out = await this.ask(ws, 'scout', [{ role: 'user', content:
`${isJob ? `Write a short proposal for this ${platform} job post` : `Write a short, genuinely helpful reply to this ${platform} post. Answer the question first; mention ${this.companies[ws].name} only once at the end, softly`}.
Rules: under 180 words; open with their problem, not with us; show we understood it in one or two specific sentences; propose a clear first step${isJob ? ' (a quick call or a small first milestone)' : ''}; no prices; no long dashes; plain text, no Markdown.
Follow this playbook:
${this.playbooks && this.playbooks.replies || ''}
TRUTH RULE: you may only mention past work that appears in OUR PROJECTS below, described as it is written there. Never say we already built exactly what they ask for unless that project is in the list. If nothing matches closely, mention the closest real project and say what carries over (for example "we have shipped YOLO detection on Raspberry Pi in FIRO").
OUR PROJECTS:
${this.portfolioFor(ws) || this.companies[ws].profile}
${hits.length ? 'Extra notes from our files:\n' + hits.map(h => h.text.slice(0, 300)).join('\n---\n') + '\n' : ''}
Post:
${post}
Reply with the final text only.` }]);
    const prospect = { id: this.db.id('S'), source: platform, url: String(url || ''), title: post.split('\n')[0].slice(0, 100), org: platform, text: post.slice(0, 1500), status: 'Briefed', foundBy: 'you', at: new Date().toISOString() };
    this.db.update(ws, d => { d.prospects = [prospect, ...(d.prospects || [])]; });
    const id = this.addDraft(ws, { agent: 'scout', kind, platform, title: `${kind}: ${prospect.title.slice(0, 60)}`, text: out, prospectId: prospect.id, url: prospect.url });
    this.db.update(ws, d => { d.prospects.find(p => p.id === prospect.id).approvalId = id; });
    await this.review(ws, id);
    this.emit('changed', ws);
    return this.db.get(ws).approvals.find(a => a.id === id);
  }

  level(kind, platform) {
    const a = this.settings().autonomy;
    if (kind === 'Outreach draft' || kind === 'Proposal' || kind === 'Thread reply') return 0; // always sent by a human
    if (kind === 'Post') return a.posts;
    if (/DM/.test(kind)) return a.dmReplies;
    return a.commentReplies;
  }

  addDraft(ws, draft) {
    const id = this.db.id('A');
    const text = rules.fixText(draft.text);
    if (!text) throw new Error('Empty text');
    this.db.update(ws, d => d.approvals.unshift({ id, ...draft, text, status: 'Review', level: this.level(draft.kind, draft.platform), at: new Date().toISOString() }));
    this.log(ws, draft.agent, 'draft', { id, kind: draft.kind, platform: draft.platform, title: draft.title, text });
    this.emit('changed', ws);
    return id;
  }

  // Chief review: hard rules in code, one rewrite if needed, then a model check. Ends at Pending (human) or Blocked.
  async review(ws, id) {
    const c = this.companies[ws];
    const get = () => this.db.get(ws).approvals.find(a => a.id === id);
    const a = get(); if (!a) return;
    let { text, problems } = rules.check(a, c);
    if (problems.length) {
      const fixed = await this.ask(ws, a.agent, [{ role: 'user', content: `Rewrite this ${a.platform} ${a.kind.toLowerCase()} to fix: ${problems.join('; ')}. Reply with the final text only.\n\n${text}` }]);
      ({ text, problems } = rules.check({ ...a, text: fixed }, c));
    }
    let note = problems.length ? 'Blocked: ' + problems.join('; ') : '';
    const chiefCheck = t => this.ask(ws, 'chief', [{ role: 'user', content:
`Review this draft before a human sees it. ${a.platform} ${a.kind}: "${a.title}".
Check: true to our company profile, no invented facts or results, right tone, clear call to action for posts, short.
Facts and numbers stated in the company profile above are verified and public, so they may be used.
Also check the draft follows this playbook:
${this.playbookForKind(a.kind)}
Most important: every claim about past work or experience ("we built", "we delivered", "a similar solution", "for a client") must match a project in OUR PROJECTS below, for the same kind of problem. Saying we built "a similar" system when no listed project does that is an invented claim. If a claim is not in the list, set ok to false and remove or correct it in improved_text.
OUR PROJECTS:
${this.portfolioFor(ws) || '(see company profile)'}
Draft:
${t}
Return JSON: {"ok": true or false, "note": "one short sentence for the owner", "improved_text": "only if not ok: the corrected full text"}` }], true).catch(() => ({ ok: false, note: 'Review failed (model error)' }));
    // Detail check: every claim about our work is checked against only that project's line in the portfolio,
    // and a reply must answer what the person asked. Any failure turns the review into "not ok" with the reason.
    const question = a.messageId ? ((this.db.get(ws).inbox.find(m => m.id === a.messageId) || {}).text || '') : '';
    const fullCheck = async t => {
      const r = await chiefCheck(t);
      const fc = await this.factCheck(ws, t, question).catch(() => ({ bad: [], offTopic: false }));
      if (fc.bad.length || fc.offTopic) {
        const why = [...fc.bad.map(b => `"${b.claim}" is not supported (${b.detail || 'not in ' + b.project})`), fc.offTopic ? `it does not answer what they asked: "${question.slice(0, 120)}"` : ''].filter(Boolean).join('; ');
        return { ok: false, note: 'Detail check: ' + why, improved_text: '' };
      }
      return r;
    };
    if (!problems.length) {
      const r = await fullCheck(text);
      note = 'Chief: ' + rules.fixText(r.note || (r.ok ? 'Looks good' : 'Needs changes'));
      if (!r.ok) {
        // Use the Chief's corrected text, or ask the writer to fix it once; if neither works, block it.
        let fixed = r.improved_text ? rules.check({ ...a, text: r.improved_text }, c) : null;
        if (!fixed || fixed.problems.length || fixed.text === text) {
          const redo = await this.ask(ws, a.agent in AGENTS ? a.agent : 'chief', [{ role: 'user', content: `The Chief rejected this ${a.platform} ${a.kind.toLowerCase()}: "${r.note || 'not accurate'}". Rewrite it so every claim about our past work matches OUR PROJECTS exactly, word for word in its details; remove anything that does not.${question ? ` It must answer what they asked: "${question}"` : ''} Plain text only, reply with the final text.\nOUR PROJECTS:\n${this.portfolioFor(ws) || this.companies[ws].profile}\n\nDraft:\n${text}` }]).catch(() => '');
          fixed = redo ? rules.check({ ...a, text: redo }, c) : null;
        }
        // A corrected draft must pass the Chief a second time, or it is blocked.
        const again = fixed && !fixed.problems.length && fixed.text !== text ? await fullCheck(fixed.text) : null;
        if (again && again.ok) { text = fixed.text; note += ' Corrected and rechecked.'; }
        else { if (fixed && !fixed.problems.length) text = fixed.text; problems.push('The Chief could not confirm every claim is true. Edit before sending'); }
      }
    }
    this.db.update(ws, d => { const x = d.approvals.find(y => y.id === id); x.text = text; x.status = problems.length ? 'Blocked' : 'Pending'; x.review = note; });
    this.log(ws, 'chief', 'review', { id, status: problems.length ? 'Blocked' : 'Pending', note, text });
    this.activity(ws, 'chief', `${problems.length ? 'Blocked' : 'Reviewed'} "${a.title}" (${a.platform}). ${note}`);
  }

  // Two-step fact check. Step 1 lists the claims about us and which project each one is about (and, for replies,
  // whether the draft answers the question). Step 2 checks each claim against ONLY that project's portfolio line,
  // so details such as hardware, numbers, features and clients must appear in the source.
  async factCheck(ws, text, question) {
    const lines = String(this.portfolioFor(ws)).split('\n').filter(Boolean);
    const names = lines.map(projectName).filter(Boolean);
    // Saves GPU time: a draft that names none of our projects and makes no claim about our work
    // ("we built", "for a client", a percentage...) needs no fact check. Replies still get the topic check.
    if (!question && !makesClaims(text, names)) return { bad: [], offTopic: false, checked: 0, skipped: true };
    const step1 = await this.ask(ws, 'chief', [{ role: 'user', content:
`List every factual statement this draft makes about our company, our products or our past work. Ignore statements about the reader, questions, invitations, and general statements about the world or the customer's problem (for example "most cameras only record").
For each, give "project": the name from this list it is about, or "company" for general facts about what we do, or "none".
Project names: ${names.join('; ')}
${question ? `The draft replies to this message: "${question}". Also set "answers_question": true if the draft answers what they asked, false if it talks about something else.` : ''}
Draft:
${text}
Return JSON: {"claims": [{"claim": "short quote", "project": "name"}]${question ? ', "answers_question": true or false' : ''}}` }], true);
    const claims = (Array.isArray(step1.claims) ? step1.claims : []).filter(x => x && x.claim).slice(0, 6);
    const bad = [];
    if (claims.length) {
      // Step 2 in ONE call: each claim next to only its own project's line (was one call per claim).
      const items = claims.map((cl, i) => `${i + 1}. CLAIM: ${cl.claim}
   SOURCE: ${pickProject(lines, cl.project) || this.companies[ws].profile}`);
      const v = await this.ask(ws, 'chief', [{ role: 'user', content:
`For each numbered CLAIM, is every detail stated in, or directly implied by, its own SOURCE? Details such as hardware, devices, numbers, accuracy, features, clients, places and results must appear in that SOURCE. General skills listed in the SOURCE (for example "we build chatbots") count as supported.
${items.join('\n')}
Return JSON: {"results": [{"n": 1, "supported": true or false, "detail": "the unsupported detail, if any"}]}` }], true).catch(() => ({ results: [] }));
      for (const r of Array.isArray(v.results) ? v.results : []) {
        const cl = claims[(+r.n || 0) - 1];
        if (cl && r.supported === false) bad.push({ claim: String(cl.claim).slice(0, 140), project: cl.project, detail: rules.fixText(r.detail || '').slice(0, 120) });
      }
    }
    return { bad, offTopic: question ? step1.answers_question === false : false, checked: claims.length };
  }

  // Local translation of a draft (Urdu or Arabic). Adds a new draft; the English one stays as it is.
  async translateDraft(ws, id, lang) {
    const a = this.db.get(ws).approvals.find(x => x.id === id);
    if (!a) throw new Error('Draft not found');
    const agent = a.agent in AGENTS ? a.agent : 'chief';
    const out = await this.ask(ws, agent, [{ role: 'user', content: `Translate this ${a.platform} ${a.kind.toLowerCase()} into natural, warm ${lang}${lang === 'Urdu' ? ' (Urdu script, for readers in Pakistan)' : ' (Modern Standard Arabic)'}. Keep names of products, companies and websites in English letters. Keep the meaning exactly; add and remove nothing. Reply with the translation only.\n\n${a.text}` }]);
    if (!String(out).trim()) throw new Error('The model returned no translation');
    const nid = this.addDraft(ws, { agent, kind: a.kind, platform: a.platform, title: `${a.title} (${lang})`, text: out, lang, translatedFrom: a.id });
    this.db.update(ws, d => { const x = d.approvals.find(y => y.id === nid); x.status = 'Pending'; x.review = `Translated to ${lang} on this PC by the local model. Ask a native speaker to check it before sending.`; });
    this.log(ws, agent, 'translate', { from: a.id, to: nid, lang });
    this.emit('changed', ws);
    return nid;
  }

  /* ---------- human decisions ---------- */
  decide(ws, id, action, text) {
    let msg = '';
    this.db.update(ws, d => {
      const a = d.approvals.find(x => x.id === id);
      if (!a) throw new Error('Draft not found');
      if (text != null) a.text = rules.fixText(text);
      const post = d.posts.find(p => p.approvalId === id);
      const m = a.messageId && d.inbox.find(x => x.id === a.messageId);
      if (action === 'approve') {
        a.status = 'Approved'; a.decidedAt = new Date().toISOString();
        if (post) post.status = 'Scheduled';
        if (m) m.status = 'Answered';
        if (a.leadId) { const l = d.leads.find(x => x.id === a.leadId); if (l && l.stage === 'New') l.stage = 'Contacted'; }
        const p = a.prospectId && (d.prospects || []).find(x => x.id === a.prospectId);
        if (p) {
          p.status = 'Contacted';
          if (!d.leads.some(l => l.prospectId === p.id)) d.leads.push({ id: 'L' + Date.now().toString(36), name: p.org || p.title, org: p.org || '', platform: a.platform, need: p.title, why: p.brief || '', score: p.score || 60, stage: 'Contacted', next: 'Wait for a reply, follow up in 5 days', owner: 'scout', prospectId: p.id, url: p.url, at: new Date().toISOString() });
        }
        msg = `You approved "${a.title}" (${a.platform}).`;
      } else if (action === 'reject') {
        a.status = 'Rejected';
        if (post) post.status = 'Rejected';
        if (m) { m.status = 'New'; delete m.draft; }
        d.memory.push({ text: `Owner rejected a ${a.platform} ${a.kind.toLowerCase()} titled "${a.title}". Try a different angle next time.`, agent: 'chief', at: new Date().toISOString() });
        msg = `You rejected "${a.title}".`;
      } else if (action === 'edit') {
        msg = '';
      }
    });
    this.log(ws, 'you', 'decision', { id, action, text: text != null ? String(text) : undefined });
    if (msg) this.activity(ws, 'chief', msg);
    this.emit('changed', ws);
  }
}

module.exports = { Engine, AGENTS, TOOLS, WORKERS, pickProject, personOf, DEFAULT_TEAM, makesClaims };
