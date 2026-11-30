// TeamX Admin: the owner's phone app. It only manages: every heavy task runs on the TeamX PC.
// It talks to ONE company's TeamX through that company's own key; the PC decides what this phone may see.
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const VERSION = '1.0.0';

/* ---------- icons (simple strokes, SF Symbols in spirit) ---------- */
const P = {
  today: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h5v-6h4v6h5V9.5"/>',
  approve: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.7 2.7L16.5 9.5"/>',
  messages: '<path d="M4 5h16v11H9l-5 4z"/>',
  leads: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c.6-3.6 3-5.6 6-5.6s5.4 2 6 5.6"/><path d="M16 4.6a3.2 3.2 0 0 1 0 6.4M18 14.6c1.7.7 2.7 2.4 3 5.4"/>',
  team: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 1.5v2.5M15 1.5v2.5M9 20v2.5M15 20v2.5M1.5 9h2.5M1.5 15h2.5M20 9h2.5M20 15h2.5"/><rect x="8.5" y="8.5" width="7" height="7" rx="1.5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', chev: '<path d="m9 5 7 7-7 7"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
  shield: '<path d="M12 3 5 6v6c0 4.2 3 7.6 7 9 4-1.4 7-4.8 7-9V6z"/><path d="m9 12 2 2 4-4"/>', wifi: '<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r=".8"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4.5M12 17.3v.2"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', out: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="m10 16-4-4 4-4M6 12h10"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/>', link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>'
};
const ic = (n, extra = '') => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true" ${extra}>${P[n] || ''}</svg>`;
const SEAT_COLOR = { chief: '#af52de', bizdev: '#ff9500', facebook: '#007aff', social: '#ff2d55', knowledge: '#34c759' };
const SEAT_OF = { chief: 'chief', scout: 'bizdev', linkedin: 'bizdev', facebook: 'facebook', social: 'social', archivist: 'knowledge', leads: 'knowledge' };
const LOGO = { datix: 'datix-logo.png', xactgen: 'xactgen-mark.png' };
const STAGES = ['New', 'Contacted', 'Replied', 'Meeting', 'Won', 'Lost'];

/* ---------- connection: the link from TeamX Settings holds the PC address and this company's key ---------- */
const native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const saved = () => ({ server: localStorage.getItem('teamx.server') || '', key: localStorage.getItem('teamx.key') || '' });
function parseLink(text) {
  const t = String(text || '').trim();
  const k = (t.match(/[#&?]k=([A-Za-z0-9_-]{20,})/) || [])[1];
  const u = (t.match(/https?:\/\/[^\s#/?]+/) || [])[0];
  return k && u ? { server: u, key: k } : null;
}
// Opened in a phone browser from the link itself: pair at once and hide the key from the address bar.
if (!native && /[#&]k=/.test(location.hash)) {
  const p = parseLink(location.origin + '/' + location.hash);
  if (p) { localStorage.setItem('teamx.server', location.origin); localStorage.setItem('teamx.key', p.key); }
  history.replaceState(null, '', location.pathname);
}
const base = () => native ? saved().server : (saved().server || location.origin);

async function api(path, body) {
  const { key } = saved();
  const opt = body ? { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : { headers: { Authorization: 'Bearer ' + key } };
  const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), 12000);
  let r;
  try { r = await fetch(base() + path, { ...opt, signal: ctrl.signal }); }
  catch { throw Object.assign(new Error('Cannot reach your TeamX PC. Check that it is on and that Tailscale is connected on this phone.'), { offline: true }); }
  finally { clearTimeout(tm); }
  const j = await r.json().catch(() => ({ error: 'Unexpected reply from the PC' }));
  if (r.status === 401) throw Object.assign(new Error(j.error), { unpaired: true });
  if (!r.ok) throw new Error(j.error || 'Error ' + r.status);
  return j;
}

/* ---------- state ---------- */
const S = { d: null, tab: localStorage.getItem('teamx.tab') || 'today', filter: { approvals: 'all', leads: 'active' }, offline: '', busyAct: false, sheet: null, loading: true };
const haptic = (ms = 8) => { try { navigator.vibrate && navigator.vibrate(ms); } catch {} };
function hud(text, err) {
  const h = $('#hud'); h.className = 'hud' + (err ? ' err' : ''); h.innerHTML = ic(err ? 'alert' : 'check') + '<span>' + esc(text) + '</span>';
  requestAnimationFrame(() => h.classList.add('show')); clearTimeout(hud.t); hud.t = setTimeout(() => h.classList.remove('show'), 2200);
}
function ago(at) {
  const s = (Date.now() - new Date(at).getTime()) / 1000;
  if (!at || isNaN(s)) return '';
  return s < 60 ? 'Just now' : s < 3600 ? Math.floor(s / 60) + 'm ago' : s < 86400 ? Math.floor(s / 3600) + 'h ago' : s < 172800 ? 'Yesterday' : Math.floor(s / 86400) + 'd ago';
}
const personOf = agent => (S.d && S.d.team[SEAT_OF[agent] || 'chief']) || 'Team';
const avatar = (agent, name) => { const n = name || personOf(agent); return `<div class="avatar" style="background:${SEAT_COLOR[SEAT_OF[agent]] || '#8e8e93'}">${esc(n[0] || '?')}</div>`; };
const greet = () => { const h = new Date().getHours(); return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

async function refresh(quiet) {
  if (!saved().key) return render();
  try { S.d = await api('/api/state'); S.offline = ''; }
  catch (e) {
    if (e.unpaired) { localStorage.removeItem('teamx.key'); S.d = null; hud(e.message, true); }
    else S.offline = e.message;
  }
  S.loading = false;
  if (!S.sheet || !quiet) render(); else renderTabbar();
}
async function act(path, body, okText) {
  if (S.busyAct) return; S.busyAct = true;
  try { S.d = await api(path, body); S.offline = ''; haptic(12); if (okText) hud(okText); closeSheet(); render(); }
  catch (e) { haptic(30); hud(e.message, true); }
  finally { S.busyAct = false; }
}

/* ---------- screens ---------- */
function pairScreen() {
  return `<div class="pair fade-in">
    <div class="logo">T<span>X</span></div>
    <h1>TeamX Admin</h1>
    <p class="lead">Manage your company's AI team from anywhere.</p>
    <textarea id="linkIn" placeholder="Paste the phone link from TeamX on your PC" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea>
    <div style="display:flex;gap:10px;margin-top:12px">
      ${navigator.clipboard && navigator.clipboard.readText ? '<button class="btn" data-a="paste" style="flex:1 1 0">Paste</button>' : ''}
      <button class="btn fill" data-a="pair" style="flex:2 1 0">Connect</button>
    </div>
    <div class="steps">
      <div><i>1</i><span>Install Tailscale on this phone and sign in with your company account.</span></div>
      <div><i>2</i><span>On the PC, open TeamX, Settings, Phone access, and copy the link for your company.</span></div>
      <div><i>3</i><span>Paste it here once. The link holds a secret key: delete the message afterwards.</span></div>
    </div>
  </div>`;
}

const TABS = [['today', 'Today', 'today'], ['approvals', 'Approvals', 'approve'], ['messages', 'Messages', 'messages'], ['leads', 'Leads', 'leads'], ['team', 'Team', 'team']];
function tabbarHtml() {
  const c = S.d ? S.d.counts : {};
  const badge = { approvals: c.approvals, messages: c.messages, leads: c.newLeads };
  return TABS.map(([id, label, icon]) => `<button class="${S.tab === id ? 'on' : ''}" data-tab="${id}">${ic(icon)}<span>${label}</span>${badge[id] ? `<em>${badge[id] > 99 ? '99+' : badge[id]}</em>` : ''}</button>`).join('');
}
function renderTabbar() { const t = $('.tabbar'); if (t) t.innerHTML = tabbarHtml(); }

function shell(title, sub, content, right = '') {
  return `<div class="scroll" id="scroll"><div class="ptr" id="ptr"><div class="spin"></div></div>
    <div class="navbar" id="navbar"><div class="side"></div><div class="small">${esc(title)}</div><div class="side r">${right}</div></div>
    <div class="large"><h1>${esc(title)}</h1>${sub ? `<p>${sub}</p>` : ''}</div>
    ${S.offline ? `<div class="offline">${ic('wifi')}<span>${esc(S.offline)}</span></div>` : ''}
    <div class="fade-in">${content}</div></div>
    <nav class="tabbar">${tabbarHtml()}</nav>`;
}

function statusPill(d) {
  return d.paused ? `<span class="pill stop"><i></i>Stopped</span>` : d.busy ? `<span class="pill busy"><i></i>Working</span>` : `<span class="pill ok"><i></i>Ready</span>`;
}

const V = {
  today(d) {
    const last = d.lastRun;
    return shell('Today', `${greet()}. Here is ${esc(d.company.name)} right now.`, `
      <div class="hero">
        <div class="co"><img src="${LOGO[d.company.id] || ''}" alt=""><div style="flex:1"><b>${esc(d.company.name)}</b><small>Chief: ${esc(d.team.chief)}</small></div>${statusPill(d)}</div>
        <div class="field"><input id="goal" maxlength="300" placeholder="Agenda for ${esc(d.team.chief)} (optional)" ${d.busy || d.paused ? 'disabled' : ''}>
          <button class="btn fill" data-a="run" ${d.busy || d.paused ? 'disabled' : ''}>${ic('play')}Start</button></div>
      </div>
      <div class="tiles">
        <button class="tile" data-tab="approvals"><div class="top"><b>${d.counts.approvals}</b>${ic('approve', 'style="color:var(--accent)"')}</div><span>To approve</span></button>
        <button class="tile" data-tab="messages"><div class="top"><b>${d.counts.messages}</b>${ic('messages', 'style="color:var(--blue)"')}</div><span>New messages</span></button>
        <button class="tile" data-tab="leads"><div class="top"><b>${d.counts.newLeads}</b>${ic('leads', 'style="color:var(--green)"')}</div><span>New leads</span></button>
        <button class="tile" data-tab="approvals" data-f="blocked"><div class="top"><b>${d.counts.blocked}</b>${ic('shield', 'style="color:var(--red)"')}</div><span>Blocked by rules</span></button>
      </div>
      <div class="section"><div class="hd">Last meeting</div><div class="group">
        <div class="row ind">${ic('clock', 'style="color:var(--text-2)"')}<div class="grow"><div class="t two">${last ? esc(last.error ? 'Stopped: ' + last.error : last.summary || 'Meeting held') : 'No meeting yet'}</div><div class="s">${last ? esc(ago(last.started)) : 'Press Start to run the team'}</div></div></div>
      </div></div>
      <div class="section"><div class="hd">Activity</div><div class="group">
        ${(d.activity || []).slice(0, 8).map(a => `<div class="row ind">${avatar(a.agent)}<div class="grow"><div class="t two" style="font-size:15px">${esc(a.text)}</div><div class="s">${esc(personOf(a.agent))}${a.at ? ' · ' + esc(ago(a.at)) : ''}</div></div></div>`).join('') || '<div class="row"><div class="s">No activity yet</div></div>'}
      </div></div>`, `<button class="iconbtn" data-a="settings" aria-label="Settings">${ic('gear')}</button>`);
  },

  approvals(d) {
    const f = S.filter.approvals;
    const list = d.approvals.filter(a => f === 'all' || (f === 'blocked' ? a.status === 'Blocked' : a.status !== 'Blocked'));
    const seg = `<div class="seg">${[['all', 'All'], ['ready', 'Ready'], ['blocked', 'Blocked']].map(([k, l]) => `<button class="${f === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>`;
    const cards = list.map(a => `<div class="swipe" data-id="${esc(a.id)}"><div class="under"><span class="a ok">${ic('check')}Approve</span><span class="a no">Reject${ic('x')}</span></div>
      <div class="card" data-open="${esc(a.id)}">
        <div class="meta">${avatar(a.agent).replace('class="avatar"', 'class="avatar" style="width:22px;height:22px;font-size:11px;background:' + (SEAT_COLOR[SEAT_OF[a.agent]] || '#8e8e93') + '"')}<span>${esc(personOf(a.agent))}</span>·<span class="tag acc">${esc(a.platform)}</span><span class="tag">${esc(a.kind)}</span>${a.status === 'Blocked' ? '<span class="tag red">Blocked</span>' : ''}${a.level === 0 ? '<span class="tag amber">You send</span>' : ''}${a.demo ? '<span class="tag">Demo</span>' : ''}</div>
        <h3>${esc(a.title)}</h3><p>${esc(a.text)}</p>
        ${a.review ? `<div class="why">${ic('shield', 'style="width:15px;height:15px"')}<span class="two">${esc(a.review)}</span></div>` : ''}
      </div></div>`).join('');
    return shell('Approvals', d.counts.approvals ? `${d.counts.approvals} waiting for you` : 'All caught up', seg + (list.length
      ? `<div class="cards">${cards}</div><p class="hint">Swipe right to approve, left to reject. Tap to read or edit.</p>`
      : `<div class="empty"><div class="big">${ic('approve')}</div><b>Nothing to approve</b>New drafts from the team appear here.</div>`));
  },

  messages(d) {
    const list = d.messages;
    return shell('Messages', list.length ? `${d.counts.messages} new` : 'Inbox is clear', list.length ? `<div class="section" style="margin-top:8px"><div class="group">
      ${list.map(m => `<button class="row ind" data-msg="${esc(m.id)}"><div class="avatar" style="background:var(--accent)">${esc((m.from || '?')[0])}</div>
        <div class="grow"><div style="display:flex;justify-content:space-between;gap:8px"><span class="t clip" style="font-weight:600">${esc(m.from)}</span><span class="v" style="font-size:13px;flex:none">${esc(ago(m.at))}</span></div>
        <div class="s two">${esc(m.text)}</div>
        <div style="margin-top:5px;display:flex;gap:6px"><span class="tag acc">${esc(m.platform)}</span><span class="tag">${esc(m.type)}</span>${m.status === 'Drafted' ? '<span class="tag" style="color:var(--green)">Reply ready</span>' : '<span class="tag amber">Waiting</span>'}</div></div>${ic('chev', 'class="i chev"')}</button>`).join('')}
    </div></div>` : `<div class="empty"><div class="big">${ic('messages')}</div><b>No new messages</b>Comments and DMs from your pages show here with the reply the team drafted.</div>`);
  },

  leads(d) {
    const f = S.filter.leads;
    const list = d.leads.filter(l => f === 'active' ? !['Won', 'Lost'].includes(l.stage) : l.stage === (f === 'won' ? 'Won' : 'Lost'));
    const seg = `<div class="seg">${[['active', 'Active'], ['won', 'Won'], ['lost', 'Lost']].map(([k, l]) => `<button class="${f === k ? 'on' : ''}" data-lf="${k}">${l}</button>`).join('')}</div>`;
    return shell('Leads', `${d.leads.filter(l => !['Won', 'Lost'].includes(l.stage)).length} in the pipeline`, seg + (list.length ? `<div class="section" style="margin-top:14px"><div class="group">
      ${list.map(l => `<button class="row ind" data-lead="${esc(l.id)}"><div class="avatar" style="background:${l.score >= 80 ? 'var(--green)' : l.score >= 60 ? 'var(--accent)' : '#8e8e93'}">${esc(l.score)}</div>
        <div class="grow"><div class="t clip" style="font-weight:600">${esc(l.name)}${l.demo ? ' <span class="tag">Demo</span>' : ''}</div><div class="s clip">${esc([l.org, l.need].filter(Boolean).join(' · '))}</div>
        <div style="margin-top:5px;display:flex;gap:6px"><span class="tag acc">${esc(l.stage)}</span><span class="tag">${esc(l.platform)}</span></div></div>${ic('chev', 'class="i chev"')}</button>`).join('')}
    </div></div>` : `<div class="empty"><div class="big">${ic('leads')}</div><b>No leads here</b>New leads from messages and prospect searches appear here.</div>`));
  },

  team(d) {
    const on = d.agents.filter(a => a.enabled).length;
    return shell('Team', `${on} of ${d.agents.length} agents on`, `
      <div class="section"><div class="hd">Agents</div><div class="group">
      ${d.agents.map(a => `<div class="row ind tap" data-agent="${esc(a.id)}">${avatar(a.id, a.person)}
        <div class="grow"><div class="t clip"><b style="font-weight:600">${esc(a.person)}</b> · ${esc(a.name)}</div>
        <div class="s clip">${a.state === 'working' ? '<span style="color:var(--accent)">Working: ' + esc(a.task) + '</span>' : esc(a.model)}</div></div>
        <button class="switch ${a.enabled ? 'on' : ''}" data-toggle="${esc(a.id)}" ${a.locked ? 'disabled' : ''} aria-label="Turn ${esc(a.name)} ${a.enabled ? 'off' : 'on'}"></button></div>`).join('')}
      </div><div class="ft">Agents that are off are left out of every meeting. The Chief always stays on. Tap an agent to change its model.</div></div>
      <div class="section"><div class="hd">All agents</div><div class="group">
        ${d.paused ? `<button class="row" data-a="resume"><div class="badge-ic" style="background:var(--green)">${ic('play')}</div><div class="grow t" style="color:var(--green);font-weight:600">Resume all agents</div></button>`
          : `<button class="row" data-a="stop"><div class="badge-ic" style="background:var(--red)">${ic('stop')}</div><div class="grow t" style="color:var(--red);font-weight:600">Stop all agents</div></button>`}
      </div><div class="ft">Stops every model call on the PC at once.</div></div>`);
  }
};

/* ---------- sheets ---------- */
function openSheet(html, after) {
  closeSheet(true);
  const dim = document.createElement('div'); dim.className = 'dim'; dim.dataset.a = 'close';
  const sh = document.createElement('div'); sh.className = 'sheet'; sh.innerHTML = '<div class="grab"></div>' + html;
  document.body.append(dim, sh); S.sheet = sh;
  requestAnimationFrame(() => { dim.classList.add('show'); sh.classList.add('show'); if (after) after(sh); });
  // Drag the handle down to close, like iOS.
  let y0 = null;
  sh.querySelector('.grab').parentElement.addEventListener('touchstart', e => { if (e.target.closest('.body') && sh.querySelector('.body').scrollTop > 0) return; y0 = e.touches[0].clientY; }, { passive: true });
  sh.addEventListener('touchmove', e => { if (y0 == null) return; const dy = Math.max(0, e.touches[0].clientY - y0); if (dy > 0 && !e.target.closest('textarea')) sh.style.transform = `translateY(${dy}px)`; }, { passive: true });
  sh.addEventListener('touchend', e => { if (y0 == null) return; const dy = e.changedTouches[0].clientY - y0; y0 = null; sh.style.transform = ''; if (dy > 110) closeSheet(); });
}
function closeSheet(now) {
  document.querySelectorAll('.dim, .sheet').forEach(el => {
    if (now) return el.remove();
    el.classList.remove('show'); setTimeout(() => el.remove(), 350);
  });
  S.sheet = null;
}
const head = (title, left = 'Close', right = '', rightAct = '') => `<div class="sh"><button class="lnk" data-a="close">${left}</button><b>${esc(title)}</b><button class="lnk r" ${rightAct ? `data-a="${rightAct}"` : ''}>${right}</button></div>`;

function approvalSheet(id) {
  const a = S.d.approvals.find(x => x.id === id); if (!a) return;
  openSheet(head(a.kind) + `<div class="body">
    <div class="section" style="margin-top:6px"><div class="card" style="border-radius:var(--r);padding:12px 14px">
      <div class="meta">${avatar(a.agent).replace('class="avatar"', 'class="avatar" style="width:22px;height:22px;font-size:11px;background:' + (SEAT_COLOR[SEAT_OF[a.agent]] || '#8e8e93') + '"')}<span>${esc(personOf(a.agent))}</span>·<span class="tag acc">${esc(a.platform)}</span>${a.level === 0 ? '<span class="tag amber">You send this yourself</span>' : ''}${a.status === 'Blocked' ? '<span class="tag red">Blocked</span>' : ''}</div>
      <h3 style="margin-bottom:0">${esc(a.title)}</h3></div></div>
    <div class="section" style="margin-top:12px"><div class="text sel">${esc(a.text)}</div>
      ${a.review ? `<div class="note">${ic('shield', 'style="width:17px;height:17px;flex:none"')}<span>${esc(a.review)}</span></div>` : ''}
      ${a.url ? `<div class="note">${ic('link', 'style="width:17px;height:17px;flex:none"')}<span class="sel" style="word-break:break-all">${esc(a.url)}</span></div>` : ''}</div>
    <div class="actions">
      <button class="btn green" data-a="approve" data-id="${esc(a.id)}" ${a.status === 'Blocked' ? 'disabled' : ''}>${ic('check')}Approve</button>
      <button class="btn red" data-a="reject" data-id="${esc(a.id)}">${ic('x')}Reject</button>
      <button class="btn" data-a="edit" data-id="${esc(a.id)}">${ic('edit')}Edit</button>
      <button class="btn" data-a="copy" data-id="${esc(a.id)}">${ic('copy')}Copy</button>
    </div>
    ${a.status === 'Blocked' ? '<p class="hint" style="margin:12px 24px 0">Blocked by the rules. Edit it to fix the problem, then approve.</p>' : ''}
  </div>`);
}
function editSheet(id) {
  const a = S.d.approvals.find(x => x.id === id); if (!a) return;
  openSheet(head('Edit', 'Cancel', 'Save', 'save') + `<div class="body"><div class="section" style="margin-top:6px"><textarea id="editBox" data-id="${esc(a.id)}">${esc(a.text)}</textarea>
    <div class="ft">Saved text goes back to the list. Long dashes are replaced automatically.</div></div></div>`, sh => { const t = sh.querySelector('textarea'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); });
}
function messageSheet(id) {
  const m = S.d.messages.find(x => x.id === id); if (!m) return;
  const a = S.d.approvals.find(x => x.messageId === m.id);
  openSheet(head(m.from) + `<div class="body">
    <div class="section" style="margin-top:6px"><div class="hd"><span>${esc(m.platform)} ${esc(m.type)}</span><b>${esc(ago(m.at))}</b></div><div class="text sel">${esc(m.text)}</div></div>
    ${a ? `<div class="section"><div class="hd"><span>Reply by ${esc(personOf(a.agent))}</span>${a.status === 'Blocked' ? '<span class="tag red">Blocked</span>' : ''}</div><div class="text sel" style="background:var(--accent-soft)">${esc(a.text)}</div>
        ${a.review ? `<div class="note">${ic('shield', 'style="width:17px;height:17px;flex:none"')}<span>${esc(a.review)}</span></div>` : ''}</div>
      <div class="actions"><button class="btn green" data-a="approve" data-id="${esc(a.id)}" ${a.status === 'Blocked' ? 'disabled' : ''}>${ic('check')}Send reply</button><button class="btn" data-a="edit" data-id="${esc(a.id)}">${ic('edit')}Edit</button></div>`
    : `<div class="section"><div class="text" style="color:var(--text-2)">No reply yet. The team answers new messages first in the next meeting.</div></div>
      <div class="actions" style="grid-template-columns:1fr"><button class="btn fill" data-a="run" ${S.d.busy || S.d.paused ? 'disabled' : ''}>${ic('play')}Start a meeting now</button></div>`}
  </div>`);
}
function leadSheet(id) {
  const l = S.d.leads.find(x => x.id === id); if (!l) return;
  openSheet(head(l.name) + `<div class="body">
    <div class="section" style="margin-top:6px"><div class="group">
      <div class="row"><div class="grow"><div class="s">Company</div><div class="t">${esc(l.org || 'Unknown')}</div></div><div class="pill ${l.score >= 60 ? 'ok' : ''}">Score ${esc(l.score)}</div></div>
      <div class="row"><div class="grow"><div class="s">Needs</div><div class="t">${esc(l.need || '-')}</div></div></div>
      ${l.why ? `<div class="row"><div class="grow"><div class="s">Why they fit</div><div class="t" style="font-size:15px">${esc(l.why)}</div></div></div>` : ''}
      <div class="row"><div class="grow"><div class="s">Next step</div><div class="t">${esc(l.next || '-')}</div></div></div>
      <div class="row"><div class="grow"><div class="s">Found on</div><div class="t">${esc(l.platform)}</div></div></div>
    </div></div>
    <div class="section"><div class="hd">Stage</div><div class="group">
      ${STAGES.map(s => `<button class="row" data-stage="${s}" data-id="${esc(l.id)}"><div class="grow t">${s}</div>${l.stage === s ? ic('check', 'class="i check"') : ''}</button>`).join('')}
    </div></div></div>`);
}
function agentSheet(id) {
  const a = S.d.agents.find(x => x.id === id); if (!a) return;
  const models = S.d.models.length ? S.d.models : [a.model];
  openSheet(head(a.person + ' · ' + a.name) + `<div class="body">
    <div class="section" style="margin-top:6px"><div class="group"><div class="row">${avatar(a.id, a.person)}<div class="grow"><div class="t" style="font-weight:600">${esc(a.person)}</div><div class="s">${esc(a.job)}</div></div></div></div></div>
    <div class="section"><div class="hd">Model</div><div class="group">
      ${models.map(m => `<button class="row" data-model="${esc(m)}" data-id="${esc(a.id)}"><div class="grow t">${esc(m)}</div>${a.model === m ? ic('check', 'class="i check"') : ''}</button>`).join('')}
    </div><div class="ft">Only models on your GPU PC are listed. One model for every agent is fastest: the GPU does not reload between agents.</div></div></div>`);
}
function settingsSheet() {
  const d = S.d;
  openSheet(head('Settings', 'Done') + `<div class="body">
    <div class="section" style="margin-top:6px"><div class="group">
      <div class="row"><img src="${LOGO[d.company.id] || ''}" alt="" style="width:40px;height:40px;border-radius:10px;background:#fff;padding:3px;object-fit:contain"><div class="grow"><div class="t" style="font-weight:600">${esc(d.company.name)}</div><div class="s">${esc(d.company.site)}</div></div></div>
      <div class="row"><div class="badge-ic" style="background:var(--blue)">${ic('wifi')}</div><div class="grow"><div class="t">Connected PC</div><div class="s clip">${esc(base().replace(/^https?:\/\//, ''))} over Tailscale</div></div></div>
      <div class="row"><div class="badge-ic" style="background:var(--green)">${ic('shield')}</div><div class="grow"><div class="t">Private to ${esc(d.company.name)}</div><div class="s">This phone can only see this company</div></div></div>
    </div></div>
    <div class="section"><div class="group">
      ${d.paused ? `<button class="row" data-a="resume"><div class="badge-ic" style="background:var(--green)">${ic('play')}</div><div class="grow t" style="color:var(--green)">Resume all agents</div></button>`
        : `<button class="row" data-a="stop"><div class="badge-ic" style="background:var(--red)">${ic('stop')}</div><div class="grow t" style="color:var(--red)">Stop all agents</div></button>`}
      <button class="row" data-a="signout"><div class="badge-ic" style="background:#8e8e93">${ic('out')}</div><div class="grow t">Sign out of this phone</div></button>
    </div><div class="ft">If this phone is lost, make a new link in TeamX Settings on the PC: the old one stops working everywhere.</div></div>
    <p class="hint" style="margin-top:24px">TeamX Admin ${VERSION} · Datix AI and XactGen AI</p>
  </div>`);
}
function confirmSheet(title, text, label, action, id) {
  openSheet(`<div class="body" style="padding:18px 16px 8px;text-align:center"><b style="font-size:19px">${esc(title)}</b><p style="color:var(--text-2);margin:8px 0 18px">${esc(text)}</p>
    <button class="btn redfill block" data-a="${action}" data-id="${esc(id || '')}" data-sure="1">${esc(label)}</button>
    <button class="btn block" style="margin-top:10px" data-a="close">Cancel</button></div>`);
}

/* ---------- render ---------- */
function render() {
  const app = $('#app');
  if (!saved().key) { document.body.className = ''; app.innerHTML = pairScreen(); return; }
  if (!S.d) { app.innerHTML = S.offline ? `<div class="empty" style="padding-top:30vh"><div class="big">${ic('wifi')}</div><b>Cannot reach your PC</b>${esc(S.offline)}<div style="margin-top:20px"><button class="btn fill" data-a="retry">Try again</button></div><div style="margin-top:10px"><button class="btn" data-a="signout">Use a different link</button></div></div>` : '<div class="empty" style="padding-top:40vh"><div class="spin" style="margin:0 auto"></div></div>'; return; }
  document.body.className = 'co-' + S.d.company.id;
  const sc = $('#scroll'), keepScroll = sc && sc.dataset.tab === S.tab ? sc.scrollTop : 0, goal = $('#goal') && $('#goal').value;
  app.innerHTML = V[S.tab](S.d);
  const ns = $('#scroll'); ns.dataset.tab = S.tab; ns.scrollTop = keepScroll;
  if (goal && $('#goal')) $('#goal').value = goal;
  onScroll(); bindSwipes(); bindPull();
}
function onScroll() { const s = $('#scroll'), n = $('#navbar'); if (s && n) n.classList.toggle('solid', s.scrollTop > 32); }
document.addEventListener('scroll', e => { if (e.target.id === 'scroll') onScroll(); }, true);

/* ---------- swipe to approve or reject ---------- */
function bindSwipes() {
  document.querySelectorAll('.swipe').forEach(sw => {
    const card = sw.querySelector('.card'); let x0 = null, y0 = 0, dx = 0, locked = null;
    card.addEventListener('pointerdown', e => { x0 = e.clientX; y0 = e.clientY; dx = 0; locked = null; try { card.setPointerCapture(e.pointerId); } catch {} });
    card.addEventListener('pointermove', e => {
      if (x0 == null) return;
      const mx = e.clientX - x0, my = e.clientY - y0;
      if (locked == null && Math.abs(mx) + Math.abs(my) > 8) locked = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
      if (locked !== 'x') return;
      dx = mx; card.classList.add('drag'); card.style.transform = `translateX(${dx}px)`;
      sw.classList.toggle('go-r', dx > 0); sw.classList.toggle('go-l', dx < 0);
      if (Math.abs(dx) > 100 && !sw.dataset.hit) { sw.dataset.hit = 1; haptic(10); } else if (Math.abs(dx) <= 100) delete sw.dataset.hit;
    });
    const end = () => {
      if (x0 == null) return; x0 = null; card.classList.remove('drag');
      const id = sw.dataset.id, a = S.d.approvals.find(x => x.id === id);
      if (locked === 'x' && dx > 100) {
        if (a && a.status === 'Blocked') { card.style.transform = ''; hud('Blocked by the rules. Open it and edit first.', true); return; }
        card.style.transform = 'translateX(110%)';
        setTimeout(() => act('/api/decide', { id, action: 'approve' }, a && a.level === 0 ? 'Approved. Copy it and send it yourself.' : 'Approved'), 180);
      } else if (locked === 'x' && dx < -100) {
        card.style.transform = ''; confirmSheet('Reject this draft?', 'The team learns from it and tries a different angle next time.', 'Reject', 'reject', id);
      } else card.style.transform = '';
      if (locked === 'x') sw.dataset.moved = Date.now();
    };
    card.addEventListener('pointerup', end); card.addEventListener('pointercancel', end);
  });
}

/* ---------- pull to refresh ---------- */
function bindPull() {
  const sc = $('#scroll'), ptr = $('#ptr'); if (!sc) return;
  let y0 = null;
  sc.addEventListener('touchstart', e => { y0 = sc.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
  sc.addEventListener('touchmove', e => { if (y0 == null) return; const dy = e.touches[0].clientY - y0; if (dy > 0) ptr.style.height = Math.min(70, dy / 2.2) + 'px'; }, { passive: true });
  sc.addEventListener('touchend', async () => {
    if (y0 == null) return; y0 = null;
    if (parseFloat(ptr.style.height) >= 55) { haptic(8); ptr.style.height = '56px'; await refresh(); hud('Up to date'); }
    const p = $('#ptr'); if (p) p.style.height = '0';
  });
}

/* ---------- taps ---------- */
function copyText(t) {
  if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(() => true, () => fallbackCopy(t));
  return Promise.resolve(fallbackCopy(t));
}
function fallbackCopy(t) { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch {} ta.remove(); return ok; }

document.addEventListener('click', async e => {
  const t = e.target.closest('[data-a],[data-tab],[data-f],[data-lf],[data-open],[data-msg],[data-lead],[data-agent],[data-toggle],[data-stage],[data-model]');
  if (!t || t.disabled) return;
  if (t.dataset.toggle) {
    e.stopPropagation(); const a = S.d.agents.find(x => x.id === t.dataset.toggle);
    t.classList.toggle('on'); haptic(8);
    return act('/api/agent', { id: a.id, enabled: !a.enabled }, `${a.person} · ${a.name} ${a.enabled ? 'off' : 'on'}`);
  }
  if (t.dataset.tab) { S.tab = t.dataset.tab; localStorage.setItem('teamx.tab', S.tab); if (t.dataset.f) S.filter.approvals = t.dataset.f; haptic(5); const sc = $('#scroll'); if (sc) sc.dataset.tab = ''; return render(); }
  if (t.dataset.f) { S.filter.approvals = t.dataset.f; return render(); }
  if (t.dataset.lf) { S.filter.leads = t.dataset.lf; return render(); }
  if (t.dataset.open) { const sw = t.closest('.swipe'); if (sw && sw.dataset.moved && Date.now() - sw.dataset.moved < 400) return; return approvalSheet(t.dataset.open); }
  if (t.dataset.msg) return messageSheet(t.dataset.msg);
  if (t.dataset.lead && !t.dataset.stage) return leadSheet(t.dataset.lead);
  if (t.dataset.agent && !t.dataset.model) return agentSheet(t.dataset.agent);
  if (t.dataset.stage) return act('/api/lead', { id: t.dataset.id, stage: t.dataset.stage }, 'Moved to ' + t.dataset.stage);
  if (t.dataset.model) return act('/api/agent', { id: t.dataset.id, model: t.dataset.model }, 'Model changed');
  const id = t.dataset.id;
  switch (t.dataset.a) {
    case 'close': return closeSheet();
    case 'settings': return settingsSheet();
    case 'retry': S.offline = ''; render(); return refresh();
    case 'paste': try { $('#linkIn').value = await navigator.clipboard.readText(); } catch { hud('Long-press the box and choose Paste', true); } return;
    case 'pair': {
      const p = parseLink($('#linkIn').value);
      if (!p) return hud('That is not a TeamX phone link', true);
      localStorage.setItem('teamx.server', p.server); localStorage.setItem('teamx.key', p.key);
      S.loading = true; render(); await refresh();
      if (S.d) { haptic(15); hud('Connected to ' + S.d.company.name); }
      return;
    }
    case 'run': {
      const g = $('#goal') ? $('#goal').value.trim() : '';
      return act('/api/run', { goal: g }, S.d.team.chief + ' started a meeting');
    }
    case 'approve': { const a = S.d.approvals.find(x => x.id === id); return act('/api/decide', { id, action: 'approve' }, a && a.level === 0 ? 'Approved. Copy it and send it yourself.' : 'Approved'); }
    case 'reject': if (!t.dataset.sure) return confirmSheet('Reject this draft?', 'The team learns from it and tries a different angle next time.', 'Reject', 'reject', id);
      return act('/api/decide', { id, action: 'reject' }, 'Rejected');
    case 'edit': return editSheet(id);
    case 'save': { const box = $('#editBox'); return act('/api/decide', { id: box.dataset.id, action: 'edit', text: box.value }, 'Saved'); }
    case 'copy': { const a = S.d.approvals.find(x => x.id === id); return hud((await copyText(a.text)) ? 'Copied' : 'Could not copy', false); }
    case 'stop': if (!t.dataset.sure) return confirmSheet('Stop all agents?', 'Every model call on the PC stops now. Nothing is drafted until you resume.', 'Stop all', 'stop');
      return act('/api/pause', { paused: true }, 'All agents stopped');
    case 'resume': return act('/api/pause', { paused: false }, 'Agents resumed');
    case 'signout': if (!t.dataset.sure) return confirmSheet('Sign out of this phone?', 'You need the link from the PC to connect again.', 'Sign out', 'signout');
      localStorage.removeItem('teamx.key'); S.d = null; closeSheet(); return render();
  }
});

/* ---------- start ---------- */
render();
refresh();
setInterval(() => { if (!document.hidden && saved().key) refresh(true); }, 15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && saved().key) refresh(true); });
