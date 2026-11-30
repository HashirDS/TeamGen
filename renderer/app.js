// TeamX renderer. Developed by Datix AI (datixai.com).
'use strict';
const api = window.teamx;
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const AGENTS = {
  chief: { name: 'Chief', role: 'Supervisor: plans, assigns, reviews', color: '#a855f7', init: 'CH' },
  archivist: { name: 'Archivist', role: 'Knowledge and memory', color: '#64748b', init: 'AR' },
  linkedin: { name: 'LinkedIn Agent', role: 'Company page, research, outreach drafts', color: '#0a66c2', init: 'in' },
  facebook: { name: 'Facebook Agent', role: 'Page posts, comments, Messenger', color: '#1877f2', init: 'fb' },
  social: { name: 'Insta + TikTok Agent', role: 'Reels, captions, comments, DMs', color: '#dd2a7b', init: 'IG' },
  leads: { name: 'Lead Desk', role: 'CRM, scoring, follow-ups', color: '#16a34a', init: 'LD' },
  scout: { name: 'Scout', role: 'Finds prospects in job posts and forums', color: '#f59e0b', init: 'SC' }
};
// The cabinet: five seats around the table, each wearing one or more agent hats.
// Who sits in each seat is set per company (companies.js, team), so each company has its own Chief.
const SEATS = [
  { id: 'chief', title: 'Chief', hats: ['chief'], color: '#a855f7', seat: 'head', view: 'chief' },
  { id: 'bizdev', title: 'Business development', hats: ['scout', 'linkedin'], color: '#f59e0b', seat: 'left-top', view: 'prospects' },
  { id: 'facebook', title: 'Facebook', hats: ['facebook'], color: '#1877f2', seat: 'right-top', view: 'inbox' },
  { id: 'social', title: 'Instagram and TikTok', hats: ['social'], color: '#dd2a7b', seat: 'left-bottom', view: 'calendar' },
  { id: 'knowledge', title: 'Knowledge and CRM', hats: ['archivist', 'leads'], color: '#16a34a', seat: 'right-bottom', view: 'leads' }
];
const DEFAULT_TEAM = { chief: 'Ahmed', bizdev: 'Ashir', facebook: 'Asar', social: 'Seher', knowledge: 'Kashif' };
const people = () => { const t = (state.store && co().team) || {}; return SEATS.map(s => ({ ...s, name: t[s.id] || DEFAULT_TEAM[s.id] })); };
const personOf = k => { const ps = people(); return ps.find(p => p.hats.includes(k)) || ps[0]; };
const nameOf = seat => people().find(p => p.id === seat).name;
const LOGOS = { datix: 'assets/datix-logo.png', xactgen: 'assets/xactgen-mark.png' };
const RULES = 'Rules: never use the em dash or en dash characters. Never mention prices, contracts or client names. Never invent facts or results. LinkedIn personal profiles are never automated: you only draft text for a human to send. Facebook and Instagram DMs only go to people who messaged us first.';

const state = { view: 'home', ws: 'datix', store: null, data: null, models: [], leadFilter: 'All', inboxSel: null, chat: { datix: [], xactgen: [] }, busy: false, indexing: null };
const D = () => state.data;
const co = () => state.store.companies[state.ws];
const open = a => a.status === 'Pending' || a.status === 'Blocked' || a.status === 'Review';

function ago(x) {
  if (x.when) return x.when;
  if (!x.at) return '';
  const s = (Date.now() - new Date(x.at).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  return Math.floor(s / 86400) + 'd ago';
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), 3000); }
function av(k, sz) { const p = personOf(k); return `<div class="av" title="${p.name}" style="background:${p.color}${sz ? ';width:' + sz + 'px;height:' + sz + 'px;font-size:' + Math.round(sz / 2.4) + 'px' : ''}">${p.name[0]}</div>`; }
const who = k => `${personOf(k).name} (${(AGENTS[k] || AGENTS.chief).name})`;
function pf(p) { return `<span class="pf ${esc(p)}">${esc(p)}</span>`; }
const demoTag = x => x.demo ? '<span class="tag">demo</span>' : '';

async function load() { state.data = await api.call('data:get', state.ws); }

/* ---------- local model chat (Chief) ---------- */
let streamId = 0;
const sinks = {};
api.onChunk(({ id, text }) => sinks[id] && sinks[id](text));
async function ask(agent, messages, onText) {
  const id = 'r' + (++streamId);
  sinks[id] = onText;
  try { return await api.call('ai:chat', { id, model: state.store.settings.models[agent], messages }); } finally { delete sinks[id]; }
}
const clean = s => s.replace(/\s*[\u2013\u2014]\s*/g, ', ');
function chiefSystem() {
  const d = D();
  return { role: 'system', content: `You are ${nameOf('chief')}, the Chief of TeamX, the AI growth team working for ${co().name}. You supervise the Archivist, LinkedIn Agent, Facebook Agent, Insta + TikTok Agent and Lead Desk. Company profile: ${co().profile} ${RULES}
Live state: ${d.inbox.filter(m => m.status === 'New').length} new inbox messages, ${d.leads.length} leads, ${d.approvals.filter(open).length} drafts waiting for approval, last run: ${d.runs[0] ? d.runs[0].summary || d.runs[0].error : 'none'}. The owner can press "Run the team" on the Command Center to make you plan and run tasks.` };
}

/* ---------- views ---------- */
const V = {};

const ICO = {
  approve: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.7 2.7L16.5 9.5"/></svg>',
  inbox: '<svg class="i" viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/></svg>',
  leads: '<svg class="i" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c.6-3.6 3-5.6 6-5.6s5.4 2 6 5.6"/></svg>',
  cal: '<svg class="i" viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
  search: '<svg class="i" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>',
  phone: '<svg class="i" viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z"/></svg>',
  up: '<svg class="i" viewBox="0 0 24 24"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg>',
  stop: '<svg class="i" viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>'
};
const VIEW_TITLE = { home: 'Home', approvals: 'Approvals', inbox: 'Inbox', leads: 'Leads', contacts: 'Contacts', prospects: 'Prospects', proposals: 'Proposals', calendar: 'Calendar', chief: 'Chief', knowledge: 'Knowledge', audit: 'Audit log', settings: 'Settings' };

// Home: one question, what needs you, and a composer that starts a meeting (calm, Codex-like layout).
V.home = () => {
  const d = D(), paused = state.store.paused, chief = nameOf('chief');
  const appr = d.approvals.filter(open), blocked = appr.filter(a => a.status === 'Blocked').length;
  const newMsgs = d.inbox.filter(m => m.status === 'New').length, newLeads = d.leads.filter(l => l.stage === 'New').length;
  const prospects = (d.prospects || []).filter(x => x.status === 'New').length, contactsNew = (d.contactCount || {}).new || 0;
  const pill = paused ? '<span class="state-pill stop"><i></i>All agents stopped</span>' : d.busy ? `<span class="state-pill busy"><i></i>${esc(chief)} and the team are working</span>` : `<span class="state-pill ok"><i></i>${esc(chief)} and the team are ready</span>`;
  const sug = (icon, html, attrs) => `<div class="sug" ${attrs}><span class="si">${icon}</span><span>${html}</span></div>`;
  const items = [
    appr.length ? sug(ICO.approve, `<b>${appr.length} draft${appr.length === 1 ? '' : 's'}</b> waiting for your approval${blocked ? `, ${blocked} blocked by the rules` : ''}`, 'data-view="approvals"') : '',
    newMsgs ? sug(ICO.inbox, `<b>${newMsgs} new message${newMsgs === 1 ? '' : 's'}</b> from your pages`, 'data-view="inbox"') : '',
    newLeads ? sug(ICO.leads, `<b>${newLeads} new lead${newLeads === 1 ? '' : 's'}</b> to qualify`, 'data-view="leads"') : '',
    contactsNew ? sug(ICO.phone, `<b>${contactsNew} imported contact${contactsNew === 1 ? '' : 's'}</b> not contacted yet`, 'data-view="contacts"') : '',
    prospects ? sug(ICO.search, `<b>${prospects} prospect${prospects === 1 ? '' : 's'}</b> waiting for a brief`, 'data-view="prospects"') : '',
    `<button class="sug sugbtn" id="planWeek"><span class="si">${ICO.cal}</span><span>Plan this week's posts for every platform</span></button>`
  ].filter(Boolean).slice(0, 5).join('');
  const last = d.runs[0];
  return `<div class="home">
    <div class="hero-ic"><img src="${LOGOS[state.ws]}" alt="${esc(co().name)}"></div>
    <h1>What should the team work on?</h1>
    <p class="sub">${esc(chief)} plans, the team drafts, ${esc(chief)} reviews, and you approve. Nothing leaves ${esc(co().name)} without you.</p>
    ${pill}
    <div class="sugs-list">${items}</div>
    <div class="composer">
      <textarea id="goalIn" placeholder="Give ${esc(chief)} an agenda, or leave it empty for a normal meeting" ${d.busy || paused ? 'disabled' : ''}></textarea>
      <div class="bar">
        <span class="tagbtn" data-view="chief">${ICO.inbox}Ask ${esc(chief)} instead</span>
        ${last ? `<span class="muted small">Last meeting ${esc(ago({ at: last.started }))}${last.error ? ': stopped' : ''}</span>` : ''}
        <div class="spacer"></div>
        <button class="send" id="runBtn" title="${d.busy ? 'The team is working' : 'Start meeting'}" ${d.busy || paused ? 'disabled' : ''}>${d.busy ? ICO.stop : ICO.up}</button>
      </div>
    </div>
    <div class="home-foot"><h3>Recent activity</h3>
      <div class="feed">${d.activity.slice(0, 8).map(a => `<div class="it">${av(a.agent, 26)}<div><p>${esc(a.text)}</p><small>${esc(who(a.agent))} · ${esc(ago(a))}</small></div></div>`).join('') || '<div class="empty">No activity yet. Start the first meeting above.</div>'}</div>
    </div>
  </div>`;
};

// Sidebar: what needs the owner (blue dots, like unread) and the team with live status.
function renderSide() {
  const d = D(), st = d.status || {}, paused = state.store.paused;
  $('#coName').textContent = co().name;
  $('#coLogo').src = LOGOS[state.ws];
  const needs = [
    ...d.approvals.filter(open).slice(0, 6).map(a => `<div class="side-item" data-view="approvals"><span class="t">${esc(a.title)} <i>${esc(a.platform)}</i></span><span class="bd ${a.status === 'Blocked' ? 'red' : ''}"></span></div>`),
    ...d.inbox.filter(m => m.status === 'New').slice(0, 4).map(m => `<div class="side-item" data-view="inbox"><span class="t">${esc(m.from)} <i>${esc(m.platform)}</i></span><span class="bd"></span></div>`),
    ...d.leads.filter(l => l.stage === 'New').slice(0, 3).map(l => `<div class="side-item" data-view="leads"><span class="t">${esc(l.name)} <i>new lead</i></span><span class="bd"></span></div>`)
  ];
  $('#sideNeeds').innerHTML = needs.join('') || '<div class="side-empty">All caught up</div>';
  $('#sideTeam').innerHTML = people().map(p => {
    const working = p.hats.find(h => (st[h] || {}).state === 'working');
    return `<div class="side-item" data-person="${p.id}" title="${esc(working ? st[working].task : p.title)}"><span class="pdot ${paused ? 'stop' : working ? 'working' : ''}"></span><span class="t">${esc(p.name)} <i>${esc(p.title)}</i></span></div>`;
  }).join('');
  const crumb = $('#crumb');
  if (crumb) crumb.innerHTML = `${esc(VIEW_TITLE[state.view] || '')} <span>· ${esc(co().name)}</span>`;
}

V.prospects = () => {
  const list = (D().prospects || []).filter(p => p.status !== 'Dismissed');
  const credit = { hn: 'via Hacker News', remotive: 'via Remotive', remoteok: 'via Remote OK', arbeitnow: 'via Arbeitnow' };
  return `<div class="vh">${av('scout')}<div><h2>Prospects</h2><p>${esc(nameOf('bizdev'))} searches public job boards and Hacker News, reads public company sites, and writes a brief plus a note that you send yourself.</p></div><div class="spacer"></div>
    <input id="kwIn" style="width:320px" value="${esc((state.store.settings.keywords || {})[state.ws] || '')}" title="Search words for this company"><button class="btn primary" id="findBtn" ${D().busy || state.store.paused ? 'disabled' : ''}>${D().busy ? 'Working...' : 'Find prospects'}</button></div>
  <table class="tbl"><thead><tr><th>Prospect</th><th>Source</th><th>What they posted</th><th>Brief</th><th>Fit</th><th>Status</th><th></th></tr></thead><tbody>
  ${list.map(p => `<tr><td><b>${esc(p.org || '-')}</b><br><span class="muted">${esc(p.title)}</span></td>
    <td><span class="tag">${esc(credit[p.source] || p.source)}</span><br><small class="muted">${esc(ago(p))}</small></td>
    <td class="muted" style="max-width:320px">${esc((p.text || '').slice(0, 220))}${p.url ? `<br><a class="lnk" data-href="${esc(p.url)}">Open original</a>` : ''}</td>
    <td style="max-width:300px">${esc(p.brief || '')}</td>
    <td>${p.score != null ? `<div class="score"><i><s style="width:${p.score}%"></s></i>${p.score}</div>` : ''}</td>
    <td><span class="stage">${esc(p.status)}</span></td>
    <td>${p.status === 'New' ? `<button class="btn sm danger" data-dismiss="${p.id}">Dismiss</button>` : p.approvalId && p.status === 'Briefed' ? '<button class="btn sm" data-view="approvals">See note</button>' : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No prospects yet. Press Find prospects.</td></tr>'}
  </tbody></table>
  <p class="muted">Sources used with their public APIs and credited: Hacker News (Algolia), Remotive, Remote OK, Arbeitnow. Reddit needs Reddit's approval; Quora, Upwork and Fiverr have no open API, so use Proposals for those.</p>`;
};

V.proposals = () => {
  const mine = D().approvals.filter(a => (a.kind === 'Proposal' || a.kind === 'Thread reply')).slice(0, 8);
  return `<div class="vh">${av('scout')}<div><h2>Proposals and replies</h2><p>Paste a job post from Upwork, Fiverr or Freelancer, or a Reddit, Quora or LinkedIn post. ${esc(nameOf('bizdev'))} writes a proposal or a helpful reply using our real projects. You submit it yourself.</p></div></div>
  <div class="set-grid"><div class="card"><h3>Paste the post</h3>
    <div class="row2"><label>Where is it from?</label><select id="ppPlatform">${['Upwork', 'Fiverr', 'Freelancer', 'Reddit', 'Quora', 'LinkedIn post', 'Other'].map(x => `<option>${x}</option>`).join('')}</select></div>
    <div class="row2"><label>Link (optional)</label><input id="ppUrl" style="width:60%" placeholder="https://..."></div>
    <textarea id="ppText" rows="12" placeholder="Paste the full job post or question here"></textarea>
    <div class="acts" style="margin-top:10px"><button class="btn ai" id="ppDraft">Draft with ${esc(nameOf('bizdev'))}</button><span class="muted" id="ppState"></span></div></div>
  <div class="card"><h3>Latest proposals</h3>${mine.map(a => `<div class="appr" style="margin-bottom:10px"><div class="body"><div class="title">${esc(a.title)}</div><div>${pf(a.platform)} <span class="tag">${esc(a.status)}</span></div>${a.review ? `<div class="review ${a.status === 'Blocked' ? 'bad' : ''}">${esc(a.review)}</div>` : ''}<div class="text">${esc(a.text)}</div>
    <div class="acts"><button class="btn sm" data-copy="${a.id}">Copy</button>${open(a) ? '<button class="btn sm" data-view="approvals">Approve in Approvals</button>' : ''}</div></div></div>`).join('') || '<div class="empty">No proposals yet.</div>'}</div></div>`;
};

V.chief = () => {
  const msgs = state.chat[state.ws];
  return `<div class="vh">${av('chief')}<div><h2>${esc(nameOf('chief'))}, Chief</h2><p>Talk to the supervisor of the ${esc(co().name)} team. Runs on ${esc(state.store.settings.models.chief)} on this PC.</p></div></div>
  <div class="chat"><div class="chat-log" id="chatLog">${msgs.length ? msgs.map(m => `<div class="bub ${m.role === 'user' ? 'me' : 'ai'}">${esc(m.content)}</div>`).join('') : `<div class="empty">Ask the Chief to plan the week, review a draft, or explain what each agent is doing.</div>`}</div>
  ${msgs.length ? '' : `<div class="sugs">${['Plan 5 LinkedIn posts for this week', 'Who is our ideal client?', 'What did the team do in the last run?', 'What should each agent do today?'].map(s => `<button class="chip" data-sug="${esc(s)}">${esc(s)}</button>`).join('')}</div>`}
  <div class="chat-in"><textarea id="chatIn" placeholder="Message the Chief... (Enter to send, Shift+Enter for a new line)"></textarea><button class="btn primary" id="chatSend">${state.busy ? 'Stop' : 'Send'}</button></div></div>`;
};

V.approvals = () => {
  const list = D().approvals.filter(open);
  return `<div class="vh"><div><h2>Approvals</h2><p>Every draft passes the Chief's rules and review, then waits for you. Publishing connects in Phase 2; approving now schedules it in TeamX.</p></div></div>
  <div class="list">${list.map(a => `<div class="appr ${a.status === 'Blocked' ? 'blocked' : ''}" data-id="${a.id}">${av(a.agent)}<div class="body">
    <div class="title">${esc(a.title)} ${demoTag(a)}</div>
    <div>${pf(a.platform)} <span class="tag">${esc(a.kind)}</span> <span class="muted">· ${esc(who(a.agent))} · ${esc(ago(a.at ? a : { when: a.created }))}</span> ${a.level === 0 ? '<span class="lvl">· Level 0: you send this yourself</span>' : ''}</div>
    ${a.review ? `<div class="review ${a.status === 'Blocked' ? 'bad' : ''}">${esc(a.review)}</div>` : ''}
    ${a.status === 'Review' ? '<div class="review">Chief is reviewing this draft...</div>' : ''}
    <div class="text">${esc(a.text)}</div>
    <div class="acts"><button class="btn ok sm" data-act="approve" ${a.status === 'Review' ? 'disabled' : ''}>${a.level === 0 ? 'Copy and mark sent' : 'Approve'}</button><button class="btn sm" data-act="edit">Edit</button><button class="btn ai sm" data-act="improve">Improve with AI</button><button class="btn sm" data-act="tr-ur">Urdu</button><button class="btn sm" data-act="tr-ar">Arabic</button><div class="spacer"></div><button class="btn danger sm" data-act="reject">Reject</button></div>
  </div></div>`).join('') || '<div class="empty">All clear. Nothing is waiting for approval. Press Run the team on the Command Center.</div>'}</div>`;
};

V.calendar = () => {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const now = new Date(); const monday = new Date(now); monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const posts = D().posts.filter(p => p.status !== 'Rejected');
  return `<div class="vh"><div><h2>Content calendar</h2><p>This week for ${esc(co().name)}. Approved posts go out through Postiz once accounts are connected.</p></div><div class="spacer"></div><button class="btn ai" id="planWeek" ${D().busy ? 'disabled' : ''}>Let the team draft this week's posts</button></div>
  <div class="cal">${days.map((d, i) => { const dt = new Date(monday); dt.setDate(monday.getDate() + i); const today = dt.toDateString() === now.toDateString();
    return `<div class="day ${today ? 'today' : ''}"><h4><span>${d}</span><span>${dt.getDate()}</span></h4>${posts.filter(p => p.day === i).sort((a, b) => a.time.localeCompare(b.time)).map(p => `<div class="post ${esc(p.status.split(' ')[0])}" ${p.approvalId ? 'data-view="approvals"' : ''}>${pf(p.platform)}<b>${esc(p.title)}</b><span class="st">${esc(p.time)} · ${esc(p.status)}</span></div>`).join('')}</div>`; }).join('')}</div>`;
};

V.leads = () => {
  const stages = ['All', 'New', 'Contacted', 'Replied', 'Meeting', 'Won', 'Lost'];
  const list = D().leads.filter(l => state.leadFilter === 'All' || l.stage === state.leadFilter).sort((a, b) => b.score - a.score);
  return `<div class="vh"><div><h2>Leads</h2><p>The Lead Desk adds leads only from real messages. A lead belongs to the company that found it first.</p></div></div>
  <div class="filters">${stages.map(s => `<span class="chip ${state.leadFilter === s ? 'on' : ''}" data-stage="${s}">${s}</span>`).join('')}</div>
  <table class="tbl"><thead><tr><th>Lead</th><th>Source</th><th>Need</th><th>Why they fit</th><th>Score</th><th>Stage</th><th>Next step</th></tr></thead><tbody>
  ${list.map(l => `<tr><td><b>${esc(l.name)}</b> ${demoTag(l)}<br><span class="muted">${esc(l.org)}</span></td><td>${pf(l.platform)}<br><small class="muted">${esc(ago(l))}</small></td><td>${esc(l.need)}</td><td class="muted">${esc(l.why)}</td>
  <td><div class="score"><i><s style="width:${+l.score || 0}%"></s></i>${+l.score || 0}</div></td><td><span class="stage ${esc(l.stage)}">${esc(l.stage)}</span></td><td>${esc(l.next)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No leads in this stage</td></tr>'}
  </tbody></table>`;
};

V.inbox = () => {
  const list = D().inbox;
  const sel = list.find(m => m.id === state.inboxSel) || list[0];
  if (sel) state.inboxSel = sel.id;
  return `<div class="vh"><div><h2>Inbox</h2><p>Comments and DMs from all platforms. Live messages arrive through Chatwoot and the page APIs in Phase 3.</p></div></div>
  <div class="split"><div class="msgs">${list.map(m => `<div class="msg ${sel && m.id === sel.id ? 'on' : ''}" data-msg="${m.id}"><div class="row">${pf(m.platform)}<span class="tag">${esc(m.type)}</span>${demoTag(m)}${m.status === 'New' ? '<span class="new"></span>' : ''}<div class="spacer"></div><small class="muted">${esc(ago(m))}</small></div><b>${esc(m.from)}</b><p>${esc(m.text)}</p></div>`).join('') || '<div class="empty">No messages</div>'}</div>
  <div class="card">${sel ? `<h3>${pf(sel.platform)} ${esc(sel.type)} from ${esc(sel.from)}</h3><div class="appr" style="border:none;padding:0"><div class="body"><div class="text">${esc(sel.text)}</div>
    <h3 style="margin-top:16px">Reply draft</h3><textarea id="replyBox" rows="6" placeholder="Press Draft with AI, or write your own reply.">${esc(sel.draft || '')}</textarea>
    <div class="acts"><button class="btn ai" id="draftReply">Draft with AI</button><button class="btn ok" id="queueReply" ${sel.status !== 'New' ? 'disabled' : ''}>Send to Approvals</button><div class="spacer"></div><span class="muted">Status: ${esc(sel.status)}</span></div></div></div>` : '<div class="empty">Select a message</div>'}</div></div>`;
};

V.audit = () => {
  const a = state.audit || { entries: [], check: { ok: true, count: 0 } };
  const label = { 'run.start': 'Meeting started', 'run.end': 'Meeting ended', plan: 'Plan', tool: 'Tool used', draft: 'Draft written', review: 'Review', decision: 'Your decision', 'stop.all': 'Stopped all agents', resume: 'Resumed' };
  const who = x => x === 'you' ? 'You' : x === 'chief' ? nameOf('chief') : (AGENTS[x] ? personOf(x).name : x);
  const sum = e => { const d = e.data || {}; return e.type === 'tool' ? `${d.tool}: ${String(d.result || '').slice(0, 140)}` : e.type === 'plan' ? d.summary : e.type === 'draft' ? `${d.kind} for ${d.platform}: ${String(d.text || '').slice(0, 120)}` : e.type === 'review' ? `${d.status}: ${d.note || ''}` : e.type === 'decision' ? `${d.action} ${d.id}` : e.type === 'run.end' ? (d.error ? 'Error: ' + d.error : (d.tasks || []).length + ' tasks done') : (d.goal || ''); };
  return `<div class="vh"><div><h2>Audit log</h2><p>Every plan, tool call, draft, review and decision, written once and never changed. Each line carries a fingerprint (SHA-256) of the line before it, so any edit or deletion is detected.</p></div><div class="spacer"></div><button class="btn" id="auditVerify">Verify chain</button></div>
  <div class="audit-state ${a.check.ok ? 'ok' : 'bad'}">${a.check.ok ? `Chain intact: ${a.check.count} entries checked` : `Chain broken at entry ${a.check.brokenAt}: ${esc(a.check.reason)}`}</div>
  <table class="tbl"><thead><tr><th>#</th><th>When</th><th>Who</th><th>What</th><th>Details</th><th>Fingerprint</th></tr></thead><tbody>
  ${a.entries.map(e => `<tr><td class="muted">${e.seq}</td><td class="muted">${esc(ago(e))}</td><td>${esc(who(e.actor))}</td><td><span class="tag">${esc(label[e.type] || e.type)}</span></td><td>${esc(sum(e))}</td><td class="muted mono">${e.hash.slice(0, 10)}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">Nothing logged yet. Start a meeting.</td></tr>'}
  </tbody></table>`;
};

V.knowledge = () => {
  const f = state.store.settings.folders, k = D().knowledge, ix = state.indexing;
  return `<div class="vh">${av('archivist')}<div><h2>Knowledge</h2><p>The Archivist only reads folders you allow here. It never edits, deletes or uploads files.</p></div><div class="spacer"></div><button class="btn" id="addFolder">+ Allow a folder</button><button class="btn primary" id="indexBtn" ${ix || !f.length ? 'disabled' : ''}>${ix ? `Indexing ${ix.done || 0}/${ix.total || '?'}...` : 'Index now'}</button></div>
  <div class="set-grid"><div class="card"><h3>Allowed folders</h3>${f.map((p, i) => `<div class="folder">&#128193; <span style="flex:1">${esc(p)}</span><button class="btn sm danger" data-rmf="${i}">Remove</button></div>`).join('') || '<div class="empty">No folders yet. Suggested: C:\\Datix AI and your project folders.</div>'}
    <p class="muted">Index: ${k.files} files, ${k.chunks} passages, embeddings by ${esc(state.store.settings.embedModel)}.</p></div>
  <div class="card"><h3>Ask the knowledge base</h3><div style="display:flex;gap:8px"><input id="kq" placeholder="e.g. wildfire detection accuracy" style="flex:1"><button class="btn" id="kSearch">Search</button></div><div id="kRes" style="margin-top:12px"></div>
    <h3 style="margin-top:18px">Team memory</h3>${D().memory.slice(-8).reverse().map(m => `<div class="row2"><label>${esc(m.text)}<small>${esc(who(m.agent))} · ${esc(ago(m))}</small></label></div>`).join('') || '<p class="muted">No notes yet. Agents save lessons here, and your rejections teach them.</p>'}</div></div>`;
};

V.settings = () => {
  const s = state.store.settings;
  const opts = (cur, filter) => { const list = state.models.filter(filter); return (list.length ? list : [cur]).map(m => `<option ${m === cur ? 'selected' : ''}>${esc(m)}</option>`).join(''); };
  const chatM = m => !/embed/i.test(m), embM = m => /embed/i.test(m);
  const lv = (key, label, help, lock) => `<div class="row2"><label>${label}<small>${help}</small></label><div class="lvls">${[0, 1, 2].map(n => `<button data-lv="${key}" data-n="${n}" class="${s.autonomy[key] === n ? 'on' : ''}" ${lock && n ? 'disabled' : ''}>${['0 Draft', '1 Approve', '2 Auto'][n]}</button>`).join('')}</div></div>`;
  const acct = (p, note) => `<div class="acct">${pf(p)}<span style="flex:1">${note}</span><button class="btn sm" disabled>Connect (Phase 2)</button></div>`;
  return `<div class="vh"><div><h2>Settings</h2><p>Local models, autonomy and accounts. Only you can raise an autonomy level; the Chief cannot.</p></div></div>
  <div class="set-grid">
    <div class="card"><h3>Local models (Ollama)</h3>
      <div class="row2"><label>Ollama address<small>This PC or the office server</small></label><input id="ollamaUrl" value="${esc(s.ollamaUrl)}" style="width:220px"></div>
      ${Object.keys(AGENTS).map(k => `<div class="row2"><label>${AGENTS[k].name}<small>${AGENTS[k].role}</small></label><select data-model="${k}">${opts(s.models[k], chatM)}</select></div>`).join('')}
      <div class="row2"><label>Embedding model<small>Used by the Archivist for the knowledge index</small></label><select id="embedSel">${opts(s.embedModel, embM)}</select></div>
      <p class="muted">Tip: one GPU loads one big model at a time. Using the same model for most agents makes runs faster.</p>
      <h3 style="margin-top:18px">Model gateway (OmniRoute)</h3>
      <div class="row2"><label>Use a gateway<small>Agents call an OpenAI-compatible gateway instead of Ollama directly (routing, fallback, usage stats)</small></label><select id="gwOn"><option value="0" ${!(s.gateway || {}).enabled ? 'selected' : ''}>Off</option><option value="1" ${(s.gateway || {}).enabled ? 'selected' : ''}>On</option></select></div>
      <div class="row2"><label>Gateway address<small>OmniRoute default: http://localhost:20128/v1</small></label><input id="gwUrl" value="${esc((s.gateway || {}).url || '')}" style="width:240px"></div>
      <div class="row2"><label>API key<small>${(s.gateway || {}).hasKey ? 'Saved, encrypted by Windows' : 'None saved'}</small></label><input id="gwKey" type="password" placeholder="Paste to save" style="width:160px"><button class="btn sm" id="gwKeySave">Save</button></div>
      <div class="row2"><label>Check the connection<small id="gwState">Not tested</small></label><button class="btn sm" id="gwTest">Test gateway</button></div>
    </div>
    <div class="card"><h3>Autonomy levels</h3>
      ${lv('posts', 'Posts', 'Scheduled page posts on all platforms')}
      ${lv('commentReplies', 'Comment replies', 'Answers to comments on our own posts')}
      ${lv('dmReplies', 'DM replies', 'Only to people who messaged us first')}
      ${lv('linkedinOutreach', 'LinkedIn personal outreach', 'Locked to Draft: LinkedIn forbids automation of profiles', true)}
      <div class="row2"><label>Automatic runs<small>The team runs on its own every few hours (one company at a time)</small></label><select id="autoRun">${[0, 2, 4, 8, 24].map(h => `<option value="${h}" ${+s.autoRunHours === h ? 'selected' : ''}>${h ? 'Every ' + h + ' hours' : 'Off'}</option>`).join('')}</select></div>
      <h3 style="margin-top:18px">Accounts for ${esc(co().name)}</h3>
      ${acct('LinkedIn', 'Company page, official API (approval needed)')}${acct('Facebook', 'Page via Meta login')}${acct('Instagram', 'Business account via Meta login')}${acct('TikTok', 'Content Posting API (audit needed)')}
      <div class="row2"><label>Theme</label><select id="themeSel"><option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>Dark</option><option value="light" ${s.theme === 'light' ? 'selected' : ''}>Light</option></select></div>
      <div class="row2"><label>Demo data<small>Remove the sample leads, posts and messages for ${esc(co().name)}</small></label><button class="btn sm danger" id="clearDemo">Clear demo data</button></div>
    </div>
    <div class="card"><h3>Phone access</h3>
      <p class="muted">Manage both companies from your phone: approve or edit drafts, see leads and activity, start a meeting, stop all agents. Works only over Tailscale: install Tailscale on the phone and sign in with the same account as this PC. Nobody on Wi-Fi or the internet can reach it.</p>
      <div class="row2"><label>Phone access<small id="remoteState">${esc(remoteText())}</small></label><select id="remoteOn"><option value="0" ${(state.remote || {}).enabled ? '' : 'selected'}>Off</option><option value="1" ${(state.remote || {}).enabled ? 'selected' : ''}>On</option></select></div>
      <div class="row2"><label>Phone link for ${esc(co().name)}<small>Only shows ${esc(co().name)}. Contains a secret key: send it only to that company's owner, paste it once in the app, then delete the message.</small></label><button class="btn sm" id="remoteCopy" ${(state.remote || {}).running ? '' : 'disabled'}>Copy link</button></div>
      <div class="row2"><label>New link for ${esc(co().name)}<small>Makes its old link stop working on every phone, for example if a phone is lost</small></label><button class="btn sm danger" id="remoteNew" ${(state.remote || {}).enabled ? '' : 'disabled'}>New link</button></div>
    </div>
  </div>`;
};

function remoteText() {
  const r = state.remote;
  if (!r) return 'Checking...';
  if (r.error) return 'Not running: ' + r.error;
  return r.running ? 'On at ' + r.url : 'Off';
}

/* ---------- contacts: imported lists with tap-to-send (engine/importer.js) ---------- */
const FIELD_LABEL = { name: 'Business name', person: 'Contact person', phone: 'Phone', whatsapp: 'WhatsApp', email: 'Email', website: 'Website', city: 'City', address: 'Address', category: 'Type of business', rating: 'Rating', reviews: 'Reviews', country: 'Country', notes: 'Notes' };
const MULTI_FIELDS = ['phone', 'whatsapp', 'email'];
state.cq = { q: '', channel: '', status: 'All', minScore: 0, page: 0 };
state.copen = null;
async function loadContacts() { state.cl = await api.call('contacts:list', state.ws, { ...state.cq, size: 50 }); }

V.contacts = () => {
  const cl = state.cl || { total: 0, rows: [], counts: { all: 0, whatsapp: 0, email: 0, new: 0, sentToday: 0 }, imports: [], statuses: [] };
  const c = cl.counts, q = state.cq, pages = Math.max(1, Math.ceil(cl.total / 50));
  const opt = (v, cur, label) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(label || v)}</option>`;
  const row = x => {
    const open = state.copen === x.id;
    return `<tr class="crow ${open ? 'open' : ''}" data-copen="${x.id}">
      <td><b>${esc(x.name)}</b>${x.person ? `<br><span class="muted">${esc(x.person)}</span>` : ''}</td>
      <td>${esc(x.category || '')}<br><span class="muted">${esc(x.city || '')}</span></td>
      <td>${x.whatsapp ? `<span class="wa">${esc(x.whatsappPretty || x.whatsapp)}</span>${x.whatsappSure ? '' : '<br><small class="muted">check it is on WhatsApp</small>'}` : x.phone ? `<span class="muted">${esc(x.phone)} (landline)</span>` : '<span class="muted">-</span>'}</td>
      <td>${x.email ? esc(x.email) : '<span class="muted">-</span>'}${x.mx === false ? '<br><small class="bad">domain has no mail server</small>' : ''}</td>
      <td title="${esc((x.why || []).join(', '))}"><div class="score"><i><s style="width:${x.score}%"></s></i>${x.score}</div></td>
      <td><span class="stage st-${esc(x.status.replace(/\s+/g, '-'))}">${esc(x.status)}</span></td></tr>
      ${open ? `<tr class="cdetail"><td colspan="6"><div class="cgrid">
        <div><h4>Why this score</h4><p class="muted">${esc((x.why || []).join(' · ') || '-')}</p>
          ${x.website ? `<p><a class="lnk" data-href="${esc(x.website)}">${esc(x.website)}</a></p>` : ''}${x.address ? `<p class="muted">${esc(x.address)}</p>` : ''}${x.notes ? `<p class="muted">${esc(x.notes)}</p>` : ''}
          <h4>Status</h4><div class="chips">${cl.statuses.map(s => `<button class="chip ${x.status === s ? 'on' : ''}" data-cmark="${x.id}|${esc(s)}">${esc(s)}</button>`).join('')}</div>
          <p class="muted small">Replied or Interested adds them to Leads. Opted out, Not interested and Wrong number are never contacted again.</p></div>
        ${x.whatsapp ? `<div><h4>WhatsApp message</h4><pre class="msg">${esc(x.waText)}</pre>
          <div class="acts"><button class="btn ok" data-cwa="${x.id}">Open in WhatsApp</button><button class="btn" data-ccopy="${x.id}|wa">Copy</button>${x.status === 'New' ? `<button class="btn" data-cmark="${x.id}|Sent">Mark sent</button>` : ''}</div></div>` : ''}
        ${x.email ? `<div><h4>Email</h4><p class="small"><b>${esc(x.mail.subject)}</b></p><pre class="msg">${esc(x.mail.body)}</pre>
          <div class="acts"><button class="btn ok" data-cmail="${x.id}">Open in email</button><button class="btn" data-ccopy="${x.id}|mail">Copy</button>${x.status === 'New' && !x.whatsapp ? `<button class="btn" data-cmark="${x.id}|Sent">Mark sent</button>` : ''}</div></div>` : ''}
      </div></td></tr>` : ''}`;
  };
  return `<div class="vh">${av('leads')}<div><h2>Contacts</h2><p>Import lists from your scraper (CSV, Excel or JSON, any columns). TeamX cleans them, fills gaps, removes duplicates, scores every contact and writes a first message. You press send yourself.</p></div><div class="spacer"></div>
    <button class="btn" data-cexport="whatsapp">Export WhatsApp list</button><button class="btn" data-cexport="email">Export email list</button><button class="btn primary" id="contactsImport">Import file</button></div>
  <div class="kpis">
    <div class="kpi"><small>Contacts</small><b>${c.all}</b><span class="trend">${c.new} not contacted yet</span></div>
    <div class="kpi"><small>With WhatsApp</small><b>${c.whatsapp}</b><span class="trend">Mobile numbers only</span></div>
    <div class="kpi"><small>With email</small><b>${c.email}</b><span class="trend">Checked for typos and fakes</span></div>
    <div class="kpi"><small>Sent today</small><b>${c.sentToday}</b><span class="trend ${c.sentToday > 50 ? 'warnt' : ''}">${c.sentToday > 50 ? 'Slow down: over 50 a day risks a WhatsApp ban' : 'Keep it under about 50 a day per number'}</span></div>
  </div>
  <div class="cfilters"><input id="cQ" placeholder="Search name, city, type, number or email" value="${esc(q.q)}" style="flex:1">
    <select id="cChannel">${opt('', q.channel, 'All channels')}${opt('whatsapp', q.channel, 'Has WhatsApp')}${opt('email', q.channel, 'Has email')}</select>
    <select id="cStatus">${opt('All', q.status, 'Any status')}${cl.statuses.map(s => opt(s, q.status)).join('')}</select>
    <select id="cMin">${[0, 40, 60, 80].map(n => opt(n, q.minScore, n ? 'Score ' + n + '+' : 'Any score')).join('')}</select></div>
  ${cl.total ? `<table class="tbl ctbl"><thead><tr><th>Business</th><th>Type and city</th><th>WhatsApp</th><th>Email</th><th>Score</th><th>Status</th></tr></thead><tbody>${cl.rows.map(row).join('')}</tbody></table>
    <div class="pager"><button class="btn sm" data-cpage="${q.page - 1}" ${q.page <= 0 ? 'disabled' : ''}>Previous</button><span class="muted">Page ${q.page + 1} of ${pages} · ${cl.total} contacts</span><button class="btn sm" data-cpage="${q.page + 1}" ${q.page + 1 >= pages ? 'disabled' : ''}>Next</button></div>`
    : `<div class="empty">${c.all ? 'No contacts match these filters.' : 'No contacts yet. Press <b>Import file</b> and choose a CSV, Excel or JSON file from your scraper.'}</div>`}
  ${cl.imports.length ? `<p class="muted small">Last imports: ${cl.imports.map(i => `${esc(i.file)} (${i.stats.added} new, ${i.stats.updated} updated, ${i.stats.mergedInFile} duplicates merged, ${i.stats.noContact} without contact${i.stats.otherCompany ? ', ' + i.stats.otherCompany + ' belong to the other company' : ''})`).join(' · ')}</p>` : ''}
  <p class="muted small">WhatsApp: messages open in WhatsApp for a person to send. Sending hundreds of automatic messages to people who never wrote to you gets numbers banned, so TeamX never sends them by itself.</p>`;
};

function showModal(html) { $('#modalBox').innerHTML = html; $('#modal').classList.remove('hidden'); }
function hideModal() { $('#modal').classList.add('hidden'); $('#modalBox').innerHTML = ''; }
function importModal(p) {
  const sel = f => {
    const cur = p.mapping[f], multi = MULTI_FIELDS.includes(f);
    const isSel = i => multi ? (cur || []).includes(i) : cur === i;
    return `<tr><td><b>${FIELD_LABEL[f]}</b>${p.confidence[f] != null && p.confidence[f] < .5 ? ' <span class="tag">check</span>' : ''}</td>
      <td><select data-map="${f}" ${multi ? 'multiple size="3"' : ''}>${multi ? '' : '<option value="">(none)</option>'}${p.headers.map((h, i) => `<option value="${i}" ${isSel(i) ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select></td></tr>`;
  };
  showModal(`<h3>Import ${esc(p.name)}</h3><p class="muted">${p.rowCount} rows. TeamX guessed what each column is: check it, then import. Phone, WhatsApp and Email can use several columns (Ctrl + click).</p>
    <div class="impgrid"><table class="maptbl">${p.fields.map(sel).join('')}</table>
    <div><h4>First rows</h4><div class="sample"><table class="tbl"><thead><tr>${p.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${p.sample.map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <div class="row2" style="margin-top:12px"><label>Country code for local numbers<small>92 for Pakistan: 0300... becomes +92 300...</small></label><input id="impCc" value="92" style="width:70px"></div>
      <div class="row2"><label>Check email domains<small>Looks up each domain's mail server (needs internet, takes a little longer)</small></label><input type="checkbox" id="impMx"></div></div></div>
    <div class="acts" style="justify-content:flex-end;margin-top:14px"><button class="btn" id="impCancel">Cancel</button><button class="btn primary" id="impGo">Import into ${esc(co().name)}</button></div>`);
}
async function contactsAction(t) {
  if (t.id === 'contactsImport') {
    try { const p = await api.call('contacts:pick'); if (p) { state.importPrev = p; importModal(p); } } catch (err) { toast(err.message); }
    return true;
  }
  if (t.id === 'impCancel') { hideModal(); return true; }
  if (t.id === 'impGo') {
    const mapping = {};
    document.querySelectorAll('[data-map]').forEach(s => {
      const f = s.dataset.map;
      if (MULTI_FIELDS.includes(f)) { const v = [...s.selectedOptions].map(o => +o.value); if (v.length) mapping[f] = v; }
      else if (s.value !== '') mapping[f] = +s.value;
    });
    t.disabled = true; t.textContent = 'Importing...';
    try {
      const r = await api.call('contacts:import', state.ws, mapping, { cc: $('#impCc').value.trim(), checkMx: $('#impMx').checked });
      hideModal(); toast(`${r.added} new contacts (${r.whatsapp} WhatsApp, ${r.email} email), ${r.updated} updated, ${r.mergedInFile} duplicates merged`);
      state.cq.page = 0; await loadContacts(); render();
    } catch (err) { toast(err.message); t.disabled = false; t.textContent = 'Import'; }
    return true;
  }
  if (t.dataset.copen && !t.closest('.cdetail')) { state.copen = state.copen === t.dataset.copen ? null : t.dataset.copen; render(); return true; }
  if (t.dataset.cpage != null) { state.cq.page = +t.dataset.cpage; state.copen = null; await loadContacts(); render(); return true; }
  if (t.dataset.cexport) { try { const r = await api.call('contacts:export', state.ws, t.dataset.cexport); if (r) toast(`Saved ${r.count} contacts to ${r.file}`); } catch (err) { toast(err.message); } return true; }
  const find = id => (state.cl.rows || []).find(x => x.id === id);
  if (t.dataset.cwa || t.dataset.cmail) {
    const id = t.dataset.cwa || t.dataset.cmail;
    try { await api.call('contacts:open', state.ws, id, t.dataset.cwa ? 'whatsapp' : 'email'); toast('Opened. Press send there, then mark it sent here.'); } catch (err) { toast(err.message); }
    return true;
  }
  if (t.dataset.ccopy) {
    const [id, kind] = t.dataset.ccopy.split('|'), x = find(id);
    try { await navigator.clipboard.writeText(kind === 'wa' ? x.waText : x.mail.subject + '\n\n' + x.mail.body); toast('Copied'); } catch { toast('Could not copy'); }
    return true;
  }
  if (t.dataset.cmark) {
    const [id, status] = t.dataset.cmark.split('|');
    try { await api.call('contacts:mark', state.ws, id, status); toast(status === 'Interested' || status === 'Replied' ? 'Marked ' + status + ' and added to Leads' : 'Marked ' + status); await loadContacts(); await load(); render(); } catch (err) { toast(err.message); }
    return true;
  }
  return false;
}

/* ---------- render and events ---------- */
function counts() {
  const set = (id, n) => { $(id).textContent = n || ''; };
  set('#navApprovals', D().approvals.filter(open).length);
  set('#navLeads', D().leads.filter(l => l.stage === 'New').length);
  set('#navInbox', D().inbox.filter(m => m.status === 'New').length);
  set('#navContacts', (D().contactCount || {}).new);
}
function render() {
  const keep = { goal: $('#goalIn') && $('#goalIn').value, reply: $('#replyBox') && $('#replyBox').value, chat: $('#chatIn') && $('#chatIn').value, focus: document.activeElement && document.activeElement.id };
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.view === state.view));
  document.querySelectorAll('#wsSwitch button').forEach(b => b.classList.toggle('on', b.dataset.ws === state.ws));
  const scroll = $('#view').scrollTop;
  $('#view').innerHTML = V[state.view]();
  $('#view').scrollTop = scroll;
  if (keep.goal && $('#goalIn')) $('#goalIn').value = keep.goal;
  if (keep.chat && $('#chatIn')) $('#chatIn').value = keep.chat;
  if (keep.focus && $('#' + keep.focus)) $('#' + keep.focus).focus();
  $('#pausedBar').classList.toggle('hidden', !state.store.paused);
  $('#stopBtn').classList.toggle('hidden', state.store.paused);
  document.body.className = state.store.settings.theme;
  const nc = $('#navChief'); if (nc) nc.textContent = 'Talk to ' + nameOf('chief');
  counts();
  renderSide();
  const log = $('#chatLog'); if (log) log.scrollTop = log.scrollHeight;
  drawLinks();
}
// Cabinet: draw a glowing line from the Chief to every member who is working (idea from pixel-agents).
function drawLinks() {
  const cab = document.querySelector('.cabinet'), svg = cab && cab.querySelector('svg.links');
  if (!svg) return;
  const box = cab.getBoundingClientRect(), c = el => { const r = el.getBoundingClientRect(); return [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2]; };
  const head = cab.querySelector('.seat.head .pav');
  svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
  svg.innerHTML = [...cab.querySelectorAll('.seat.working:not(.head) .pav')].map(el => { const [x1, y1] = c(head), [x2, y2] = c(el); return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`; }).join('');
}
window.addEventListener('resize', drawLinks);
async function go(v) {
  const changed = state.view !== v;
  state.view = v; await load();
  if (v === 'audit') state.audit = await api.call('audit:get', state.ws);
  if (v === 'contacts') await loadContacts();
  if (v === 'settings') state.remote = await api.call('remote:status').catch(() => null);
  render();
  if (changed) $('#view').scrollTop = 0; // a new screen always opens at the top
}
window.__teamx = { go, lastReply: () => { const m = state.chat[state.ws]; return m.length ? m[m.length - 1].content : ''; }, send: t => chiefSend(t) };

async function save(patch) { state.store = await api.call('store:set', patch); }

// Live updates from the engine. Do not redraw while the user is typing in an editor box.
let pending = null;
api.onEvent(async e => {
  if (e.type === 'index') { state.indexing = e; if (state.view === 'knowledge') { const b = $('#indexBtn'); if (b) b.textContent = `Indexing ${e.done}/${e.total}...`; } return; }
  if (e.ws && e.ws !== state.ws) return;
  clearTimeout(pending);
  pending = setTimeout(async () => {
    const typing = document.activeElement && ['TEXTAREA', 'INPUT'].includes(document.activeElement.tagName) && state.view !== 'home';
    await load();
    if (!typing && !state.busy) render(); else counts();
  }, 250);
});

async function chiefSend(text) {
  if (!text.trim() || state.busy) return;
  const msgs = state.chat[state.ws];
  msgs.push({ role: 'user', content: text });
  msgs.push({ role: 'assistant', content: '' });
  state.busy = true; render();
  const target = msgs[msgs.length - 1];
  try {
    await ask('chief', [chiefSystem(), ...msgs.slice(0, -1)], t => {
      target.content = clean(target.content + t);
      const b = document.querySelectorAll('#chatLog .bub.ai'); if (b.length && state.view === 'chief') { b[b.length - 1].textContent = target.content; $('#chatLog').scrollTop = 1e9; }
    });
    if (!target.content) target.content = '(no answer)';
  } catch (e) { target.content = 'Could not reach the local model: ' + e.message; }
  state.busy = false; render();
}

async function runTeam(goal) {
  try { await api.call('team:run', state.ws, goal || ''); toast('The team is working. Watch the activity feed.'); state.view = 'home'; await load(); render(); }
  catch (e) { toast(e.message); }
}

document.addEventListener('click', async e => {
  if (!e.target.closest('#wsSwitch,#coBtn')) { const m = $('#wsSwitch'); if (m) m.classList.add('hidden'); }
  const t = e.target.closest('[data-view],[data-ws],[data-agent],[data-person],[data-dismiss],[data-copy],[data-href],[data-sug],[data-act],[data-stage],[data-msg],[data-lv],[data-rmf],[data-copen],[data-cmark],[data-ccopy],[data-cwa],[data-cmail],[data-cexport],[data-cpage],button');
  if (!t || t.disabled) return;
  if (t.id !== 'coBtn' && !t.closest('#wsSwitch')) $('#wsSwitch').classList.add('hidden');
  if (t.id === 'coBtn') { $('#wsSwitch').classList.toggle('hidden'); return; }
  if (t.id === 'newMeeting') { await go('home'); const g = $('#goalIn'); if (g) g.focus(); return; }
  if (t.dataset.view) return go(t.dataset.view);
  if (await contactsAction(t)) return;
  if (t.dataset.ws) { state.ws = t.dataset.ws; state.inboxSel = null; state.copen = null; state.cq.page = 0; await save({ workspace: state.ws }); await load(); if (state.view === 'contacts') await loadContacts(); return render(); }
  if (t.dataset.agent) return go('approvals');
  if (t.dataset.person) return go(people().find(p => p.id === t.dataset.person).view);
  if (t.dataset.dismiss) { await api.call('prospect:dismiss', state.ws, t.dataset.dismiss); await load(); return render(); }
  if (t.dataset.copy) { const a = D().approvals.find(x => x.id === t.dataset.copy); try { await navigator.clipboard.writeText(a.text); toast('Copied'); } catch { toast('Could not copy'); } return; }
  if (t.dataset.href) { window.open(t.dataset.href); return; }
  if (t.dataset.sug) return chiefSend(t.dataset.sug);
  if (t.dataset.stage) { state.leadFilter = t.dataset.stage; return render(); }
  if (t.dataset.msg) { state.inboxSel = t.dataset.msg; return render(); }
  if (t.dataset.lv) { await save({ settings: { autonomy: { ...state.store.settings.autonomy, [t.dataset.lv]: +t.dataset.n } } }); toast('Autonomy updated'); return render(); }
  if (t.dataset.rmf) { await save({ settings: { folders: state.store.settings.folders.filter((_, i) => i !== +t.dataset.rmf) } }); return render(); }
  if (t.dataset.act) return approvalAction(t.closest('.appr').dataset.id, t.dataset.act, t);
  switch (t.id) {
    case 'stopBtn': await save({ paused: true }); state.busy = false; toast('All agents stopped'); await load(); return render();
    case 'resumeBtn': await save({ paused: false }); toast('Agents resumed'); return render();
    case 'findBtn': { const kw = $('#kwIn').value.trim(); await save({ settings: { keywords: { ...(state.store.settings.keywords || {}), [state.ws]: kw } } });
      try { await api.call('prospects:find', state.ws, kw); toast(nameOf('bizdev') + ' is searching. Results appear here as they come.'); } catch (err) { toast(err.message); } await load(); return render(); }
    case 'ppDraft': { const text = $('#ppText').value.trim(); if (text.length < 30) return toast('Paste the full post first');
      t.disabled = true; $('#ppState').textContent = ` ${nameOf('bizdev')} is writing and ${nameOf('chief')} is reviewing...`;
      try { await api.call('proposal:draft', state.ws, { platform: $('#ppPlatform').value, url: $('#ppUrl').value.trim(), text }); toast('Proposal ready'); $('#ppText').value = ''; } catch (err) { toast(err.message); }
      t.disabled = false; await load(); return render(); }
    case 'runBtn': return runTeam($('#goalIn').value.trim());
    case 'planWeek': return runTeam('Draft this week\'s posts: about 3 posts per platform, spread over the week, each from a different real project or service.');
    case 'chatSend': if (state.busy) { state.busy = false; return render(); } { const v = $('#chatIn').value; $('#chatIn').value = ''; return chiefSend(v); }
    case 'addFolder': { const p = await api.call('folder:pick'); if (p && !state.store.settings.folders.includes(p)) { await save({ settings: { folders: [...state.store.settings.folders, p] } }); render(); } return; }
    case 'indexBtn': state.indexing = { done: 0 }; render();
      try { const r = await api.call('knowledge:index'); toast(`Indexed ${r.files} files, ${r.chunks} passages`); } catch (err) { toast(err.message); }
      state.indexing = null; await load(); return render();
    case 'kSearch': { const q = $('#kq').value.trim(); if (!q) return; $('#kRes').innerHTML = '<p class="muted">Searching...</p>';
      try { const r = await api.call('knowledge:search', q); $('#kRes').innerHTML = r.map(h => `<div class="text" style="margin-bottom:8px"><small class="muted">${esc(h.file)} · ${h.score}</small><br>${esc(h.text.slice(0, 400))}</div>`).join('') || '<p class="muted">Nothing indexed yet.</p>'; }
      catch (err) { $('#kRes').innerHTML = `<p class="muted">${esc(err.message)}</p>`; } return; }
    case 'auditVerify': state.audit = await api.call('audit:get', state.ws); toast(state.audit.check.ok ? 'Audit chain intact' : 'Audit chain broken'); return render();
    case 'gwKeySave': { const k = $('#gwKey').value.trim(); state.store = await api.call('gateway:setKey', k); toast(k ? 'Key saved (encrypted)' : 'Key removed'); return render(); }
    case 'gwTest': { $('#gwState').textContent = 'Testing...'; try { const r = await api.call('gateway:test'); $('#gwState').textContent = `Connected: ${r.count} models, test reply "${r.reply}"`; } catch (err) { $('#gwState').textContent = 'Failed: ' + err.message; } return; }
    case 'clearDemo': await api.call('data:clearDemo', state.ws); toast('Demo data removed'); await load(); return render();
    case 'remoteCopy': try { await navigator.clipboard.writeText(await api.call('remote:link', state.ws)); toast('Phone link for ' + co().name + ' copied. Paste it into the TeamX Admin app on the owner phone.'); } catch (err) { toast(err.message); } return;
    case 'remoteNew': if (!confirm('Make a new phone link for ' + co().name + '? Its old link stops working on every phone.')) return;
      try { state.remote = await api.call('remote:newKey', state.ws); toast('New link ready. Copy it to your phone.'); } catch (err) { toast(err.message); } return render();
    case 'draftReply': return draftReply(t);
    case 'queueReply': { const m = D().inbox.find(x => x.id === state.inboxSel); const txt = $('#replyBox').value.trim(); if (!m || !txt) return toast('Write or draft a reply first');
      await api.call('draft:human', state.ws, { kind: m.type + ' reply', platform: m.platform, title: 'Reply to ' + m.from, text: txt, messageId: m.id, agent: m.platform === 'Facebook' ? 'facebook' : m.platform === 'LinkedIn' ? 'linkedin' : 'social' });
      toast('Sent to Approvals'); await load(); return render(); }
  }
});
document.addEventListener('keydown', e => {
  if (e.target.id === 'chatIn' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const v = e.target.value; e.target.value = ''; chiefSend(v); }
  if (e.target.id === 'kq' && e.key === 'Enter') $('#kSearch').click();
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (['cQ', 'cChannel', 'cStatus', 'cMin'].includes(t.id)) { state.cq = { q: $('#cQ').value, channel: $('#cChannel').value, status: $('#cStatus').value, minScore: +$('#cMin').value, page: 0 }; state.copen = null; await loadContacts(); return render(); }
  if (t.dataset.model) { await save({ settings: { models: { ...state.store.settings.models, [t.dataset.model]: t.value } } }); toast('Model saved'); }
  if (t.id === 'gwOn' || t.id === 'gwUrl') { await save({ settings: { gateway: { ...state.store.settings.gateway, enabled: $('#gwOn').value === '1', url: $('#gwUrl').value.trim() } } }); toast('Gateway settings saved'); }
  if (t.id === 'embedSel') { await save({ settings: { embedModel: t.value } }); toast('Embedding model saved. Index again to use it.'); }
  if (t.id === 'autoRun') { await save({ settings: { autoRunHours: +t.value } }); toast(+t.value ? 'Automatic runs on' : 'Automatic runs off'); }
  if (t.id === 'ollamaUrl') { await save({ settings: { ollamaUrl: t.value.trim() } }); checkOllama(); }
  if (t.id === 'remoteOn') { try { state.remote = await api.call('remote:set', t.value === '1'); toast(state.remote.running ? 'Phone access on' : state.remote.error ? 'Could not start: ' + state.remote.error : 'Phone access off'); } catch (err) { toast(err.message); } render(); }
  if (t.id === 'themeSel') { await save({ settings: { theme: t.value } }); render(); }
});

async function approvalAction(id, act, btn) {
  const a = D().approvals.find(x => x.id === id); if (!a) return;
  const box = btn.closest('.appr');
  const ta = box.querySelector('textarea');
  if (act === 'approve') {
    const text = ta ? ta.value : null;
    if (a.level === 0) { try { await navigator.clipboard.writeText(text || a.text); } catch { } }
    await api.call('approval:decide', state.ws, id, 'approve', text);
    toast(a.level === 0 ? 'Copied. Paste it on ' + a.platform + ' yourself.' : 'Approved and scheduled. It publishes once accounts are connected.');
    await load(); return render();
  }
  if (act === 'reject') { await api.call('approval:decide', state.ws, id, 'reject'); toast('Rejected. The team will remember this.'); await load(); return render(); }
  if (act === 'edit') { const txt = box.querySelector('.text'); if (txt) { txt.outerHTML = `<textarea>${esc(a.text)}</textarea>`; box.querySelector('textarea').focus(); } return; }
  if (act === 'tr-ur' || act === 'tr-ar') {
    btn.disabled = true; btn.textContent = 'Translating...';
    try { await api.call('draft:translate', state.ws, id, act === 'tr-ur' ? 'Urdu' : 'Arabic'); toast('Translated copy added to Approvals'); } catch (e) { toast(e.message); }
    await load(); return render();
  }
  if (act === 'improve') {
    const target = box.querySelector('.text') || ta;
    const agent = a.agent in AGENTS ? a.agent : 'chief';
    btn.disabled = true; btn.textContent = 'Improving...'; state.busy = true; let out = '';
    try {
      await ask(agent, [{ role: 'system', content: `You write for ${co().name}. ${co().profile} ${RULES}` }, { role: 'user', content: `Improve this ${a.platform} ${a.kind.toLowerCase()}. Keep it short and specific.${a.kind === 'Post' ? ` End with: "${co().cta}".` : ''} Reply with the final text only.\n\n${ta ? ta.value : a.text}` }],
        t => { out = clean(out + t); target[target.tagName === 'TEXTAREA' ? 'value' : 'textContent'] = out; });
      if (out.trim()) await api.call('approval:decide', state.ws, id, 'edit', out.trim());
    } catch (e) { toast(e.message); }
    state.busy = false; btn.disabled = false; btn.textContent = 'Improve with AI';
  }
}

async function draftReply(btn) {
  const m = D().inbox.find(x => x.id === state.inboxSel); if (!m) return;
  const agent = m.platform === 'Facebook' ? 'facebook' : m.platform === 'LinkedIn' ? 'linkedin' : 'social';
  const box = $('#replyBox'); btn.disabled = true; btn.textContent = 'Drafting...'; state.busy = true; let out = '';
  try {
    await ask(agent, [{ role: 'system', content: `You are the ${AGENTS[agent].name} for ${co().name}. ${co().profile} ${RULES}` }, { role: 'user', content: `Write a short, warm, helpful reply to this ${m.platform} ${m.type.toLowerCase()} from ${m.from}. Answer honestly from the company profile, ask one question to understand their need, and invite them to continue. No prices. Reply text only.\n\nMessage: ${m.text}` }],
      t => { out = clean(out + t); box.value = out; });
  } catch (e) { toast(e.message); }
  state.busy = false; btn.disabled = false; btn.textContent = 'Draft with AI';
}

async function checkOllama() {
  const el = $('#ollamaState');
  try {
    state.models = await api.call('ollama:status');
    el.className = 'ostate ok'; el.lastElementChild.textContent = `Local models ready (${state.models.filter(m => !/embed/i.test(m)).length})`;
  } catch { el.className = 'ostate bad'; el.lastElementChild.textContent = 'Ollama not reachable'; }
  if (state.view === 'settings') render();
}
function tick() { $('#clock').textContent = new Date().toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }

(async function init() {
  state.store = await api.call('store:get');
  state.ws = state.store.workspace || 'datix';
  await load();
  render(); tick(); setInterval(tick, 30000);
  setInterval(() => { if (state.view === 'home' && !state.busy) { const a = document.activeElement; if (!a || a.id !== 'goalIn') render(); } }, 60000);
  checkOllama(); setInterval(checkOllama, 60000);
  setTimeout(() => $('#splash').classList.add('out'), 1400);
  setTimeout(() => $('#splash').remove(), 2000);
})();

document.addEventListener('keydown', e => { if (e.target && e.target.id === 'goalIn' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const b = $('#runBtn'); if (b && !b.disabled) b.click(); } });
