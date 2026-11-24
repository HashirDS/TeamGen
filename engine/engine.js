// TeamX agent engine: the Chief plans, worker agents act through tools, the Chief reviews,
// and every outgoing item stops in Approvals for a human. State is saved after every step.
'use strict';
const { EventEmitter } = require('events');
const rules = require('./rules');

const AGENTS = {
  chief: { name: 'Chief', job: 'supervise the team: plan tasks, review every draft, enforce the rules' },
  archivist: { name: 'Archivist', job: 'know our services, past projects and what worked; answer questions from the knowledge base and save useful notes', platforms: [] },
  linkedin: { name: 'LinkedIn Agent', job: 'grow the LinkedIn company page and find B2B clients; personal outreach is only drafted for a human to send', platforms: ['LinkedIn'] },
  facebook: { name: 'Facebook Agent', job: 'run the Facebook page: posts, comment replies and Messenger replies to people who wrote first', platforms: ['Facebook'] },
  social: { name: 'Insta + TikTok Agent', job: 'run Instagram and TikTok: reel and carousel ideas with captions, comment and DM replies', platforms: ['Instagram', 'TikTok'] },
  leads: { name: 'Lead Desk', job: 'keep the CRM clean: add real leads found in messages, score them against the ideal client, set next steps', platforms: [] }
};
const WORKERS = ['archivist', 'linkedin', 'facebook', 'social', 'leads'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const TOOLS = {
  search_knowledge: { who: 'all', args: '{"query": "what to look up"}', help: 'search our files and saved notes' },
  remember: { who: 'all', args: '{"note": "one useful fact or lesson"}', help: 'save a note to team memory' },
  list_inbox: { who: ['linkedin', 'facebook', 'social', 'leads'], args: '{}', help: 'open comments and DMs on your platforms' },
  draft_reply: { who: ['linkedin', 'facebook', 'social'], args: '{"message_id": "M1", "text": "reply"}', help: 'draft a reply to an inbox message' },
  draft_post: { who: ['linkedin', 'facebook', 'social'], args: '{"platform": "LinkedIn", "title": "short topic", "text": "full post", "day": "Mon-Sun", "time": "10:00"}', help: 'draft a post for the calendar' },
  list_leads: { who: ['linkedin', 'leads'], args: '{}', help: 'see current leads' },
  draft_outreach: { who: ['linkedin'], args: '{"lead_id": "L1", "text": "short personal note"}', help: 'draft a LinkedIn note a human will send' },
  add_lead: { who: ['leads'], args: '{"name": "", "org": "", "platform": "", "need": "", "why": "why they fit", "score": 0-100, "source_message_id": "M1"}', help: 'add a lead found in a real message (never invent people)' },
  update_lead: { who: ['leads'], args: '{"id": "L1", "stage": "New|Contacted|Replied|Meeting|Won|Lost", "score": 0-100, "next": "next step"}', help: 'update a lead' },
  finish: { who: 'all', args: '{"summary": "what you did"}', help: 'end the task' }
};
const allowed = (agent, tool) => TOOLS[tool] && (TOOLS[tool].who === 'all' || TOOLS[tool].who.includes(agent));

// Native tool definitions (Ollama / OpenAI format) built from the TOOLS table.
function toolSchemas(agent) {
  return Object.entries(TOOLS).filter(([n]) => allowed(agent, n)).map(([name, t]) => {
    const keys = [...t.args.matchAll(/"(\w+)":/g)].map(m => m[1]);
    const properties = {};
    for (const k of keys) properties[k] = k === 'score' ? { type: 'number', description: '0-100' } : { type: 'string', description: k === 'day' ? 'Mon, Tue, Wed, Thu, Fri, Sat or Sun' : k === 'stage' ? 'New, Contacted, Replied, Meeting, Won or Lost' : k.replace(/_/g, ' ') };
    return { type: 'function', function: { name, description: t.help, parameters: { type: 'object', properties, required: keys.filter(k => !['score', 'next', 'stage', 'org', 'source_message_id'].includes(k) || name === 'add_lead' && k === 'source_message_id') } } };
  });
}

class Engine extends EventEmitter {
  // deps: { db, knowledge, chat, settings(), companies, paused() }
  constructor(deps) { super(); Object.assign(this, deps); this.busy = false; this.status = {}; }

  url() { return this.settings().ollamaUrl; }
  model(agent) { return this.settings().models[agent]; }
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
    return `You are the ${AGENTS[agent].name} in TeamX, the AI growth team of ${c.name} (${c.site}). Your job: ${AGENTS[agent].job}.
Company: ${c.profile}
Rules: Never use em dash or en dash characters. Never mention prices, discounts, contracts or client names. Never invent facts, numbers, people or results. Facebook and Instagram DMs only go to people who wrote first. LinkedIn personal messages are only drafted. Posts follow: real problem, what we build, result or pattern, call to action "${c.cta}". Write in clear, warm, professional English.`;
  }

  async ask(ws, agent, messages, json, tools) {
    this.checkPaused();
    return this.chat({ url: this.url(), model: this.model(agent), messages: [{ role: 'system', content: this.system(ws, agent) }, ...messages], json, tools });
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
      `Team memory (latest): ${d.memory.slice(-10).map(m => '- ' + m.text).join(' ') || 'none yet'}`
    ].join('\n');
  }

  /* ---------- the cycle ---------- */
  async runCycle(ws, goal) {
    if (this.busy) throw new Error('The team is already working. Wait for this run to finish.');
    this.busy = true;
    const run = { id: this.db.id('R'), started: new Date().toISOString(), goal: goal || '', tasks: [], summary: '' };
    const drafts = [];
    try {
      this.setStatus(ws, 'chief', 'working', 'Planning the run');
      const plan = await this.plan(ws, goal);
      run.summary = plan.summary;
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
      this.db.update(ws, d => { d.runs.unshift(run); d.runs.length = Math.min(d.runs.length, 50); });
      for (const a of Object.keys(AGENTS)) this.setStatus(ws, a, 'idle', '');
      this.busy = false;
      this.emit('changed', ws);
    }
    return run;
  }

  async plan(ws, goal) {
    const r = await this.ask(ws, 'chief', [{ role: 'user', content:
`Plan this run for the team. Workers: ${WORKERS.map(a => `${a} (${AGENTS[a].job}${AGENTS[a].platforms.length ? '; platforms: ' + AGENTS[a].platforms.join(', ') : ''})`).join('; ')}.
Only the platform agents (linkedin, facebook, social) can reply to messages or draft posts. The archivist cannot draft anything.
Current state:
${this.context(ws)}
${goal ? 'Goal from the owner: ' + goal : 'No special goal: answer new inbox messages first, then keep each platform posting about 3 times a week, then grow leads.'}
Return JSON: {"summary": "one sentence", "tasks": [{"agent": "worker id", "goal": "clear task in one or two sentences"}]}. Use 2 to 5 tasks, at most one per worker.` }], true);
    const seen = new Set();
    const tasks = (Array.isArray(r.tasks) ? r.tasks : []).filter(t => t && WORKERS.includes(t.agent) && t.goal && !seen.has(t.agent) && seen.add(t.agent)).slice(0, 5);
    // Guarantee in code: every platform with new messages gets its own agent, so nobody waits for a reply.
    const open = this.db.get(ws).inbox.filter(m => m.status === 'New');
    for (const agent of ['facebook', 'social', 'linkedin']) {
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
    for (let step = 0; step < 7; step++) {
      let r;
      try { r = await this.ask(ws, agent, msgs, true, schemas); }
      catch (err) { if (err.message === 'Stopped') throw err; steps.push({ tool: '(bad reply)', result: err.message });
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
        const id = this.db.id('L');
        this.db.update(ws, x => x.leads.push({ id, name: String(a.name || m.from), org: String(a.org || ''), platform: m.platform, need: String(a.need || ''), why: String(a.why || ''), score: Math.max(0, Math.min(100, +a.score || 50)), stage: 'New', next: 'Reply and qualify', owner: agent, sourceMessageId: m.id, at: new Date().toISOString() }));
        this.activity(ws, 'leads', `New lead: ${a.name || m.from} (${m.platform}).`);
        return `Lead ${id} added.`;
      }
      case 'update_lead': {
        const ok = this.db.update(ws, x => { const l = x.leads.find(y => y.id === a.id); if (!l) return false;
          if (['New', 'Contacted', 'Replied', 'Meeting', 'Won', 'Lost'].includes(a.stage)) l.stage = a.stage;
          if (a.score != null) l.score = Math.max(0, Math.min(100, +a.score || l.score));
          if (a.next) l.next = String(a.next); return true; });
        if (!ok) throw new Error('No lead with that id');
        return 'Lead updated.';
      }
    }
    throw new Error('Unknown tool');
  }

  level(kind, platform) {
    const a = this.settings().autonomy;
    if (kind === 'Outreach draft' && platform === 'LinkedIn') return 0;
    if (kind === 'Post') return a.posts;
    if (/DM/.test(kind)) return a.dmReplies;
    return a.commentReplies;
  }

  addDraft(ws, draft) {
    const id = this.db.id('A');
    const text = rules.fixText(draft.text);
    if (!text) throw new Error('Empty text');
    this.db.update(ws, d => d.approvals.unshift({ id, ...draft, text, status: 'Review', level: this.level(draft.kind, draft.platform), at: new Date().toISOString() }));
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
    if (!problems.length) {
      const r = await this.ask(ws, 'chief', [{ role: 'user', content:
`Review this draft before a human sees it. ${a.platform} ${a.kind}: "${a.title}".
Check: true to our company profile, no invented facts or results, right tone, clear call to action for posts, short.
Facts and numbers stated in the company profile above are verified and public, so they may be used. Only flag facts that are NOT in the profile.
Draft:
${text}
Return JSON: {"ok": true or false, "note": "one short sentence for the owner", "improved_text": "only if not ok: the corrected full text"}` }], true).catch(() => ({ ok: true, note: 'Review skipped (model error)' }));
      if (!r.ok && r.improved_text) {
        const again = rules.check({ ...a, text: r.improved_text }, c);
        if (!again.problems.length) text = again.text;
      }
      note = 'Chief: ' + rules.fixText(r.note || (r.ok ? 'Looks good' : 'Improved'));
    }
    this.db.update(ws, d => { const x = d.approvals.find(y => y.id === id); x.text = text; x.status = problems.length ? 'Blocked' : 'Pending'; x.review = note; });
    this.activity(ws, 'chief', `${problems.length ? 'Blocked' : 'Reviewed'} "${a.title}" (${a.platform}). ${note}`);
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
    if (msg) this.activity(ws, 'chief', msg);
    this.emit('changed', ws);
  }
}

module.exports = { Engine, AGENTS, TOOLS, WORKERS };
