// TeamX renderer. Developed by Datix AI (datixai.com).
'use strict';
const api = window.teamx;
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const D = window.DEMO;

const AGENTS = {
  chief: { name: 'Chief', role: 'Supervisor: plans, assigns, reviews', color: '#a855f7', init: 'CH' },
  archivist: { name: 'Archivist', role: 'Knowledge and memory', color: '#64748b', init: 'AR' },
  linkedin: { name: 'LinkedIn Agent', role: 'Company page, research, outreach drafts', color: '#0a66c2', init: 'in' },
  facebook: { name: 'Facebook Agent', role: 'Page posts, comments, Messenger', color: '#1877f2', init: 'fb' },
  social: { name: 'Insta + TikTok Agent', role: 'Reels, captions, comments, DMs', color: '#dd2a7b', init: 'IG' },
  leads: { name: 'Lead Desk', role: 'CRM, scoring, follow-ups', color: '#16a34a', init: 'LD' }
};
const COMPANY = {
  datix: { name: 'Datix AI', site: 'datixai.com', cta: 'Message us or visit datixai.com',
    profile: 'Datix AI: AI and data science company at the Software Technology Park, University of Kotli. Builds computer vision, LLM apps and chatbots, edge AI on Raspberry Pi and ESP32, IoT and embedded systems, Power BI, Tableau and Excel dashboards, data analytics, web and mobile apps. 20+ projects in 10+ countries (USA, UK, Italy, Australia). Voice: data first, outcome focused, a little technical. Public proof: FIRO wildfire detection on an $80 Raspberry Pi (97.5% accuracy), AI Tutor for Kids, camera visual search for a product catalog, wireless LoRa airflow system for an HVAC contractor, model train collision prevention, spreadsheets to live dashboards.' },
  xactgen: { name: 'XactGen AI', site: 'xactgenai.com', cta: 'Start a project at xactgenai.com',
    profile: 'XactGen AI: "Exact solutions for the next generation". Same services as Datix AI (AI, ML, computer vision, NLP, generative AI, BI, data analytics, web and app development, embedded systems) plus documentation and academic support. 20+ customers in 10+ countries. Voice: friendly, problem first, then the tech.' }
};
const RULES = 'Rules: never use the em dash or en dash characters. Never mention prices, contracts or client names. Never invent facts or results. LinkedIn personal profiles are never automated: you only draft text for a human to send. Facebook and Instagram DMs only go to people who messaged us first. Keep posts short: problem, what we built, result, call to action.';

const state = { view: 'home', ws: 'datix', store: null, models: [], leadFilter: 'All', inboxSel: null, chat: { datix: [], xactgen: [] }, busy: false };
const inWs = arr => arr.filter(x => x.ws === state.ws);
const co = () => COMPANY[state.ws];

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), 2600); }
function av(k, sz) { const a = AGENTS[k] || AGENTS.chief; return `<div class="av" style="background:${a.color}${sz ? ';width:' + sz + 'px;height:' + sz + 'px;font-size:' + Math.round(sz / 2.6) + 'px' : ''}">${a.init}</div>`; }
function pf(p) { return `<span class="pf ${esc(p)}">${esc(p)}</span>`; }
function log(agent, text) { D.activity.unshift({ agent, ws: state.ws, text, when: 'just now' }); }

/* ---------- local model ---------- */
let streamId = 0;
const sinks = {};
api.onChunk(({ id, text }) => sinks[id] && sinks[id](text));
async function ask(agent, messages, onText) {
  const id = 'r' + (++streamId);
  sinks[id] = onText;
  const model = state.store.settings.models[agent];
  try { return await api.call('ai:chat', { id, model, messages }); } finally { delete sinks[id]; }
}
const sys = agent => ({ role: 'system', content: `You are the ${AGENTS[agent].name} of TeamX, the AI growth team working for ${co().name}. Your job: ${AGENTS[agent].role}. Company profile: ${co().profile} ${RULES}` });
const clean = s => s.replace(/[\u2013\u2014]/g, ', ').replace(/ ,/g, ',');

/* ---------- views ---------- */
const V = {};

V.home = () => {
  const leads = inWs(D.leads), appr = inWs(D.approvals), posts = inWs(D.posts), inbox = inWs(D.inbox);
  const paused = state.store.paused;
  const tasks = {
    chief: `Reviewing ${appr.length} drafts and planning this week's ${posts.length} posts for ${co().name}.`,
    archivist: `Indexing ${state.store.settings.folders.length || 'no'} allowed folders. Add folders in Knowledge.`,
    linkedin: 'Drafting a company page post and 3 outreach notes for a human to send.',
    facebook: `Watching page comments and Messenger. ${inbox.filter(m => m.platform === 'Facebook').length} conversations open.`,
    social: 'Writing reel captions and checking this week\'s hashtag plan.',
    leads: `Scoring ${leads.filter(l => l.stage === 'New').length} new leads against the ideal client profile.`
  };
  const card = (k, extra) => {
    const st = paused ? ['stop', 'Stopped'] : k === 'archivist' && !state.store.settings.folders.length ? ['idle', 'Idle'] : k === 'chief' ? ['', 'Supervising'] : ['', 'Working'];
    return `<div class="agent ${extra || ''}" data-agent="${k}">
      <div class="status ${st[0]} ${st[0] ? '' : 'working'}"><span class="dot"></span>${st[1]}</div>
      <div class="head">${av(k)}<div><div class="name">${AGENTS[k].name}</div><div class="role">${AGENTS[k].role}</div></div></div>
      <div class="task">${esc(tasks[k])}</div>
      <div class="meta"><span class="tag">${esc(state.store.settings.models[k])}</span><span class="tag">${k === 'chief' ? 'Final reviewer' : k === 'linkedin' ? 'Drafts only for profiles' : 'Official APIs'}</span></div>
    </div>`;
  };
  return `
  <div class="hero ${state.ws}"><div class="tx-logo xl" style="width:64px;height:64px;font-size:26px;border-radius:16px">T<span>X</span></div>
    <div><h2>${esc(co().name)} growth team</h2><p>6 local agents finding and answering clients on LinkedIn, Facebook, Instagram and TikTok. Nothing is sent without passing the Chief and your approval.</p></div></div>
  <div class="kpis">
    <div class="kpi"><small>Leads in pipeline</small><b>${leads.filter(l => !['Won', 'Lost'].includes(l.stage)).length}</b><span class="trend">${leads.filter(l => l.stage === 'New').length} new</span></div>
    <div class="kpi"><small>Waiting for your approval</small><b>${appr.length}</b><span class="trend">${appr.filter(a => a.level === 0).length} to send yourself</span></div>
    <div class="kpi"><small>Posts this week</small><b>${posts.length}</b><span class="trend">${posts.filter(p => p.status === 'Scheduled').length} scheduled</span></div>
    <div class="kpi"><small>Open conversations</small><b>${inbox.filter(m => m.status !== 'Answered').length}</b><span class="trend">reply target: under 1 hour</span></div>
  </div>
  <div class="grid2">
    <div class="card"><h3>The team</h3><div class="agents">${card('chief', 'chief')}${['archivist', 'linkedin', 'facebook', 'social', 'leads'].map(k => card(k)).join('')}</div></div>
    <div class="card"><h3>Live activity</h3><div class="feed">${inWs(D.activity).map(a => `<div class="it">${av(a.agent, 26)}<div><p>${esc(a.text)}</p><small>${AGENTS[a.agent] ? AGENTS[a.agent].name : ''} · ${esc(a.when)}</small></div></div>`).join('') || '<div class="empty">No activity yet</div>'}</div></div>
  </div>`;
};

V.chief = () => {
  const msgs = state.chat[state.ws];
  return `<div class="vh">${av('chief')}<div><h2>Chief</h2><p>Talk to the supervisor of the ${esc(co().name)} team. Runs on ${esc(state.store.settings.models.chief)} on this PC.</p></div></div>
  <div class="chat"><div class="chat-log" id="chatLog">${msgs.length ? msgs.map(m => `<div class="bub ${m.role === 'user' ? 'me' : 'ai'}">${esc(m.content)}</div>`).join('') : `<div class="empty">Ask the Chief to plan the week, review a draft, or explain what each agent is doing.</div>`}</div>
  ${msgs.length ? '' : `<div class="sugs">${['Plan 5 LinkedIn posts for this week', 'Who is our ideal client?', 'Write a Facebook post about our dashboards work', 'What should each agent do today?'].map(s => `<button class="chip" data-sug="${esc(s)}">${esc(s)}</button>`).join('')}</div>`}
  <div class="chat-in"><textarea id="chatIn" placeholder="Message the Chief... (Enter to send, Shift+Enter for a new line)"></textarea><button class="btn primary" id="chatSend">${state.busy ? 'Stop' : 'Send'}</button></div></div>`;
};

V.approvals = () => {
  const list = inWs(D.approvals);
  return `<div class="vh"><div><h2>Approvals</h2><p>Every post, reply and outreach draft waits here. Approve, edit or reject. Publishing connects in Phase 2; for now approving logs the decision.</p></div></div>
  <div class="list">${list.map(a => `<div class="appr" data-id="${a.id}">${av(a.agent)}<div class="body">
    <div class="title">${esc(a.title)}</div>
    <div>${pf(a.platform)} <span class="tag">${esc(a.kind)}</span> <span class="muted">· ${AGENTS[a.agent] ? AGENTS[a.agent].name : ''} · ${esc(a.created)}</span> ${a.level === 0 ? '<span class="lvl">· Level 0: you send this yourself</span>' : ''}</div>
    <div class="text">${esc(a.text)}</div>
    <div class="acts"><button class="btn ok sm" data-act="approve">${a.level === 0 ? 'Copy and mark sent' : 'Approve'}</button><button class="btn sm" data-act="edit">Edit</button><button class="btn ai sm" data-act="improve">Improve with AI</button><div class="spacer"></div><button class="btn danger sm" data-act="reject">Reject</button></div>
  </div></div>`).join('') || '<div class="empty">All clear. Nothing is waiting for approval.</div>'}</div>`;
};

V.calendar = () => {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const now = new Date(); const monday = new Date(now); monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const posts = inWs(D.posts);
  return `<div class="vh"><div><h2>Content calendar</h2><p>This week for ${esc(co().name)}. Posts go out through Postiz once accounts are connected.</p></div><div class="spacer"></div><button class="btn ai" id="planWeek">Ask Chief to plan the week</button></div>
  <div class="cal">${days.map((d, i) => { const dt = new Date(monday); dt.setDate(monday.getDate() + i); const today = dt.toDateString() === now.toDateString();
    return `<div class="day ${today ? 'today' : ''}"><h4><span>${d}</span><span>${dt.getDate()}</span></h4>${posts.filter(p => p.day === i).sort((a, b) => a.time.localeCompare(b.time)).map(p => `<div class="post ${esc(p.status.split(' ')[0])}">${pf(p.platform)}<b>${esc(p.title)}</b><span class="st">${esc(p.time)} · ${esc(p.status)}</span></div>`).join('')}</div>`; }).join('')}</div>`;
};

V.leads = () => {
  const stages = ['All', 'New', 'Contacted', 'Replied', 'Meeting', 'Won', 'Lost'];
  const list = inWs(D.leads).filter(l => state.leadFilter === 'All' || l.stage === state.leadFilter).sort((a, b) => b.score - a.score);
  return `<div class="vh"><div><h2>Leads</h2><p>One shared CRM. A lead belongs to the company that found it first; the other company never contacts it.</p></div></div>
  <div class="filters">${stages.map(s => `<span class="chip ${state.leadFilter === s ? 'on' : ''}" data-stage="${s}">${s}</span>`).join('')}</div>
  <table class="tbl"><thead><tr><th>Lead</th><th>Source</th><th>Need</th><th>Why they fit</th><th>Score</th><th>Stage</th><th>Next step</th></tr></thead><tbody>
  ${list.map(l => `<tr><td><b>${esc(l.name)}</b><br><span class="muted">${esc(l.org)}</span></td><td>${pf(l.platform)}<br><small class="muted">${esc(l.when)}</small></td><td>${esc(l.need)}</td><td class="muted">${esc(l.why)}</td>
  <td><div class="score"><i><s style="width:${l.score}%"></s></i>${l.score}</div></td><td><span class="stage ${esc(l.stage)}">${esc(l.stage)}</span></td><td>${esc(l.next)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No leads in this stage</td></tr>'}
  </tbody></table>`;
};

V.inbox = () => {
  const list = inWs(D.inbox);
  const sel = list.find(m => m.id === state.inboxSel) || list[0];
  if (sel) state.inboxSel = sel.id;
  return `<div class="vh"><div><h2>Inbox</h2><p>Comments and DMs from all platforms. Messenger and Instagram DMs come through Chatwoot in Phase 3.</p></div></div>
  <div class="split"><div class="msgs">${list.map(m => `<div class="msg ${sel && m.id === sel.id ? 'on' : ''}" data-msg="${m.id}"><div class="row">${pf(m.platform)}<span class="tag">${esc(m.type)}</span>${m.status === 'New' ? '<span class="new"></span>' : ''}<div class="spacer"></div><small class="muted">${esc(m.when)}</small></div><b>${esc(m.from)}</b><p>${esc(m.text)}</p></div>`).join('') || '<div class="empty">No messages</div>'}</div>
  <div class="card">${sel ? `<h3>${pf(sel.platform)} ${esc(sel.type)} from ${esc(sel.from)}</h3><div class="appr" style="border:none;padding:0"><div class="body"><div class="text">${esc(sel.text)}</div>
    <h3 style="margin-top:16px">Reply draft</h3><textarea id="replyBox" rows="6" placeholder="Press Draft with AI to let the agent write a reply.">${esc(sel.draft || '')}</textarea>
    <div class="acts"><button class="btn ai" id="draftReply">Draft with AI</button><button class="btn ok" id="queueReply">Send to Approvals</button><div class="spacer"></div><span class="muted">Status: ${esc(sel.status)}</span></div></div></div>` : '<div class="empty">Select a message</div>'}</div></div>`;
};

V.knowledge = () => {
  const f = state.store.settings.folders;
  return `<div class="vh">${av('archivist')}<div><h2>Knowledge</h2><p>The Archivist only reads folders you allow here. It never edits, deletes or uploads files.</p></div><div class="spacer"></div><button class="btn primary" id="addFolder">+ Allow a folder</button></div>
  <div class="set-grid"><div class="card"><h3>Allowed folders</h3>${f.map((p, i) => `<div class="folder">&#128193; <span style="flex:1">${esc(p)}</span><button class="btn sm danger" data-rmf="${i}">Remove</button></div>`).join('') || '<div class="empty">No folders yet. Suggested: C:\\Datix AI and your project folders.</div>'}</div>
  <div class="card"><h3>Company profiles</h3>${Object.values(COMPANY).map(c => `<div class="row2"><label><b>${esc(c.name)}</b><small>${esc(c.profile.slice(0, 180))}...</small></label></div>`).join('')}<p class="muted">Full profiles: docs/companies in the project folder. Indexing with qwen3-embedding arrives in Phase 1.</p></div></div>`;
};

V.settings = () => {
  const s = state.store.settings;
  const opts = cur => (state.models.length ? state.models : [cur]).map(m => `<option ${m === cur ? 'selected' : ''}>${esc(m)}</option>`).join('');
  const lv = (key, label, help, lock) => `<div class="row2"><label>${label}<small>${help}</small></label><div class="lvls">${[0, 1, 2].map(n => `<button data-lv="${key}" data-n="${n}" class="${s.autonomy[key] === n ? 'on' : ''}" ${lock && n ? 'disabled' : ''}>${['0 Draft', '1 Approve', '2 Auto'][n]}</button>`).join('')}</div></div>`;
  const acct = (p, note) => `<div class="acct">${pf(p)}<span style="flex:1">${note}</span><button class="btn sm" disabled>Connect (Phase 2)</button></div>`;
  return `<div class="vh"><div><h2>Settings</h2><p>Local models, autonomy and accounts. Only you can raise an autonomy level; the Chief cannot.</p></div></div>
  <div class="set-grid">
    <div class="card"><h3>Local models (Ollama)</h3>
      <div class="row2"><label>Ollama address<small>This PC or the office server</small></label><input id="ollamaUrl" value="${esc(s.ollamaUrl)}" style="width:220px"></div>
      ${Object.keys(AGENTS).map(k => `<div class="row2"><label>${AGENTS[k].name}<small>${AGENTS[k].role}</small></label><select data-model="${k}">${opts(s.models[k])}</select></div>`).join('')}
    </div>
    <div class="card"><h3>Autonomy levels</h3>
      ${lv('posts', 'Posts', 'Scheduled page posts on all platforms')}
      ${lv('commentReplies', 'Comment replies', 'Answers to comments on our own posts')}
      ${lv('dmReplies', 'DM replies', 'Only to people who messaged us first')}
      ${lv('linkedinOutreach', 'LinkedIn personal outreach', 'Locked to Draft: LinkedIn forbids automation of profiles', true)}
      <h3 style="margin-top:18px">Accounts for ${esc(co().name)}</h3>
      ${acct('LinkedIn', 'Company page, official API (approval needed)')}${acct('Facebook', 'Page via Meta login')}${acct('Instagram', 'Business account via Meta login')}${acct('TikTok', 'Content Posting API (audit needed)')}
      <div class="row2"><label>Theme</label><select id="themeSel"><option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>Dark</option><option value="light" ${s.theme === 'light' ? 'selected' : ''}>Light</option></select></div>
    </div>
  </div>`;
};

/* ---------- render and events ---------- */
function counts() {
  const set = (id, n) => { const e = $(id); e.textContent = n || ''; };
  set('#navApprovals', inWs(D.approvals).length);
  set('#navLeads', inWs(D.leads).filter(l => l.stage === 'New').length);
  set('#navInbox', inWs(D.inbox).filter(m => m.status === 'New').length);
}
function render() {
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.view === state.view));
  document.querySelectorAll('#wsSwitch button').forEach(b => b.classList.toggle('on', b.dataset.ws === state.ws));
  $('#view').innerHTML = V[state.view]();
  $('#pausedBar').classList.toggle('hidden', !state.store.paused);
  $('#stopBtn').classList.toggle('hidden', state.store.paused);
  document.body.className = state.store.settings.theme;
  counts();
  const log = $('#chatLog'); if (log) log.scrollTop = log.scrollHeight;
}
function go(v) { state.view = v; render(); }
window.__teamx = { go, lastReply: () => { const m = state.chat[state.ws]; return m.length ? m[m.length - 1].content : ''; }, send: t => chiefSend(t) };

async function save(patch) { state.store = await api.call('store:set', patch); }

async function chiefSend(text) {
  if (!text.trim() || state.busy) return;
  const msgs = state.chat[state.ws];
  msgs.push({ role: 'user', content: text });
  msgs.push({ role: 'assistant', content: '' });
  state.busy = true; render();
  const bubbles = () => document.querySelectorAll('#chatLog .bub.ai');
  const target = msgs[msgs.length - 1];
  try {
    await ask('chief', [sys('chief'), ...msgs.slice(0, -1)], t => {
      target.content = clean(target.content + t);
      const b = bubbles(); if (b.length && state.view === 'chief') { b[b.length - 1].textContent = target.content; $('#chatLog').scrollTop = 1e9; }
    });
    if (!target.content) target.content = '(no answer)';
    log('chief', 'Answered a question in the Chief chat.');
  } catch (e) { target.content = 'Could not reach the local model: ' + e.message; }
  state.busy = false; render();
}

document.addEventListener('click', async e => {
  const t = e.target.closest('[data-view],[data-ws],[data-agent],[data-sug],[data-act],[data-stage],[data-msg],[data-lv],[data-rmf],button');
  if (!t) return;
  if (t.dataset.view) return go(t.dataset.view);
  if (t.dataset.ws) { state.ws = t.dataset.ws; state.inboxSel = null; save({ workspace: state.ws }); return render(); }
  if (t.dataset.agent) return go(t.dataset.agent === 'chief' ? 'chief' : t.dataset.agent === 'archivist' ? 'knowledge' : t.dataset.agent === 'leads' ? 'leads' : 'approvals');
  if (t.dataset.sug) return chiefSend(t.dataset.sug);
  if (t.dataset.stage) { state.leadFilter = t.dataset.stage; return render(); }
  if (t.dataset.msg) { state.inboxSel = t.dataset.msg; return render(); }
  if (t.dataset.lv) { const a = { ...state.store.settings.autonomy, [t.dataset.lv]: +t.dataset.n }; await save({ settings: { autonomy: a } }); toast('Autonomy updated'); return render(); }
  if (t.dataset.rmf) { const f = state.store.settings.folders.filter((_, i) => i !== +t.dataset.rmf); await save({ settings: { folders: f } }); return render(); }
  if (t.dataset.act) return approvalAction(t.closest('.appr').dataset.id, t.dataset.act, t);
  switch (t.id) {
    case 'stopBtn': await save({ paused: true }); state.busy = false; toast('All agents stopped'); return render();
    case 'resumeBtn': await save({ paused: false }); toast('Agents resumed'); return render();
    case 'chatSend': if (state.busy) { state.busy = false; return render(); } return chiefSend($('#chatIn').value);
    case 'planWeek': go('chief'); return chiefSend('Plan this week\'s posts for all four platforms: one line per post with day, platform, topic and hook.');
    case 'addFolder': { const p = await api.call('folder:pick'); if (p && !state.store.settings.folders.includes(p)) { await save({ settings: { folders: [...state.store.settings.folders, p] } }); log('archivist', 'Was given access to a new folder.'); render(); } return; }
    case 'draftReply': return draftReply(t);
    case 'queueReply': { const m = D.inbox.find(x => x.id === state.inboxSel); const txt = $('#replyBox').value.trim(); if (!m || !txt) return toast('Write or draft a reply first');
      D.approvals.unshift({ id: 'A' + Date.now(), ws: m.ws, agent: m.platform === 'Facebook' ? 'facebook' : m.platform === 'LinkedIn' ? 'linkedin' : 'social', kind: m.type + ' reply', platform: m.platform, title: 'Reply to ' + m.from, text: txt, level: m.platform === 'LinkedIn' && m.type === 'DM' ? 0 : 1, created: 'just now' });
      m.status = 'Drafted'; toast('Sent to Approvals'); return render(); }
  }
});
document.addEventListener('keydown', e => { if (e.target.id === 'chatIn' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); chiefSend(e.target.value); } });
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.model) { await save({ settings: { models: { ...state.store.settings.models, [t.dataset.model]: t.value } } }); toast('Model saved'); }
  if (t.id === 'ollamaUrl') { await save({ settings: { ollamaUrl: t.value.trim() } }); checkOllama(); }
  if (t.id === 'themeSel') { await save({ settings: { theme: t.value } }); render(); }
});

async function approvalAction(id, act, btn) {
  const i = D.approvals.findIndex(a => a.id === id); const a = D.approvals[i]; if (!a) return;
  const box = btn.closest('.appr');
  if (act === 'approve') {
    const ta = box.querySelector('textarea'); if (ta) a.text = ta.value;
    if (a.level === 0) { try { await navigator.clipboard.writeText(a.text); } catch { } }
    D.approvals.splice(i, 1); log('chief', `Approved: ${a.title} (${a.platform}).`);
    toast(a.level === 0 ? 'Copied. Paste it on ' + a.platform + ' yourself.' : 'Approved. It will publish once accounts are connected.');
    return render();
  }
  if (act === 'reject') { D.approvals.splice(i, 1); log('chief', `Rejected a draft: ${a.title}.`); toast('Rejected'); return render(); }
  if (act === 'edit') { const txt = box.querySelector('.text'); if (txt) txt.outerHTML = `<textarea>${esc(a.text)}</textarea>`; return; }
  if (act === 'improve') {
    const target = box.querySelector('.text') || box.querySelector('textarea');
    btn.disabled = true; btn.textContent = 'Improving...'; let out = '';
    try {
      await ask(a.agent in AGENTS ? a.agent : 'chief', [sys(a.agent in AGENTS ? a.agent : 'chief'), { role: 'user', content: `Improve this ${a.platform} ${a.kind.toLowerCase()} for ${co().name}. Keep it short and specific, end with: "${co().cta}". Reply with the final text only.\n\n${a.text}` }],
        t => { out = clean(out + t); target[target.tagName === 'TEXTAREA' ? 'value' : 'textContent'] = out; });
      if (out.trim()) a.text = out.trim();
    } catch (e) { toast(e.message); }
    btn.disabled = false; btn.textContent = 'Improve with AI';
  }
}

async function draftReply(btn) {
  const m = D.inbox.find(x => x.id === state.inboxSel); if (!m) return;
  const agent = m.platform === 'Facebook' ? 'facebook' : m.platform === 'LinkedIn' ? 'linkedin' : 'social';
  const box = $('#replyBox'); btn.disabled = true; btn.textContent = 'Drafting...'; let out = '';
  try {
    await ask(agent, [sys(agent), { role: 'user', content: `Write a short, warm, helpful reply to this ${m.platform} ${m.type.toLowerCase()} from ${m.from}. Answer their question honestly from the company profile, ask one question to understand their need, and invite them to continue. No prices. Reply text only.\n\nMessage: ${m.text}` }],
      t => { out = clean(out + t); box.value = out; });
    m.draft = out.trim();
  } catch (e) { toast(e.message); }
  btn.disabled = false; btn.textContent = 'Draft with AI';
}

async function checkOllama() {
  const el = $('#ollamaState');
  try {
    state.models = await api.call('ollama:status');
    el.className = 'ostate ok'; el.lastElementChild.textContent = `Local models ready (${state.models.length})`;
  } catch { el.className = 'ostate bad'; el.lastElementChild.textContent = 'Ollama not reachable'; }
  if (state.view === 'settings') render();
}
function tick() { $('#clock').textContent = new Date().toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }

(async function init() {
  state.store = await api.call('store:get');
  state.ws = state.store.workspace || 'datix';
  render(); tick(); setInterval(tick, 30000);
  checkOllama(); setInterval(checkOllama, 60000);
  setTimeout(() => $('#splash').classList.add('out'), 1400);
  setTimeout(() => $('#splash').remove(), 2000);
})();
