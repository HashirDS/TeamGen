// TeamX on the phone: approvals, leads and activity for both companies. Talks only to the TeamX phone-access server.
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LOGOS = { datix: '/assets/datix-logo.png', xactgen: '/assets/xactgen-mark.png' };
const SEAT = { chief: 'chief', scout: 'bizdev', linkedin: 'bizdev', facebook: 'facebook', social: 'social', archivist: 'knowledge', leads: 'knowledge' };

// The key arrives once in the link (#k=...), is kept on this phone only, and is removed from the address bar.
const m = location.hash.match(/k=([A-Za-z0-9_-]{20,})/);
if (m) { localStorage.setItem('teamxKey', m[1]); history.replaceState(null, '', '/m'); }
const key = () => localStorage.getItem('teamxKey') || '';

const ui = { ws: localStorage.getItem('teamxWs') || 'datix', tab: 'approvals', s: null, editing: null, sending: false };

async function api(pathname, body) {
  const r = await fetch(pathname, body
    ? { method: 'POST', headers: { Authorization: 'Bearer ' + key(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : { headers: { Authorization: 'Bearer ' + key() } });
  const j = await r.json().catch(() => ({ error: 'Bad reply' }));
  if (!r.ok) throw new Error(j.error || 'Error ' + r.status);
  return j;
}
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.remove('hidden'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.add('hidden'), 2800); }
function ago(at) {
  const s = (Date.now() - new Date(at).getTime()) / 1000;
  if (!at || isNaN(s)) return '';
  return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + 'm ago' : s < 86400 ? Math.floor(s / 3600) + 'h ago' : Math.floor(s / 86400) + 'd ago';
}
const who = agent => (ui.s && ui.s.team[SEAT[agent] || 'chief']) || agent;

async function load() {
  if (!key()) { $('#main').innerHTML = '<p class="muted center">Open the phone link from TeamX Settings on this phone once.</p>'; return; }
  try { ui.s = await api('/api/state?ws=' + ui.ws); render(); }
  catch (e) { $('#main').innerHTML = `<p class="muted center">${esc(e.message)}</p>`; }
}

function render() {
  const s = ui.s; if (!s) return;
  $('#cos').innerHTML = s.companies.map(c => `<button data-ws="${c.id}" class="${c.id === ui.ws ? 'on' : ''}"><img src="${LOGOS[c.id] || ''}" alt="">${esc(c.name)}<small>Chief: ${esc(c.chief)}</small></button>`).join('');
  const bar = $('#bar');
  bar.className = 'bar' + (s.paused ? '' : s.busy ? ' busy' : ' hidden');
  bar.innerHTML = s.paused ? 'All agents are stopped. <button data-resume>Resume</button>' : s.busy ? 'The team is working...' : '';
  $('#stopBtn').classList.toggle('hidden', s.paused);
  $('#nA').textContent = s.counts.approvals || '';
  $('#nL').textContent = s.counts.newLeads || '';
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === ui.tab));
  if (ui.editing && document.activeElement && document.activeElement.tagName === 'TEXTAREA') return; // do not wipe typing
  $('#main').innerHTML = (VIEWS[ui.tab] || VIEWS.approvals)(s);
}

const VIEWS = {
  approvals: s => `
    <div class="kpis"><div class="kpi"><b>${s.counts.approvals}</b><small>to approve</small></div><div class="kpi"><b>${s.counts.newLeads}</b><small>new leads</small></div><div class="kpi"><b>${s.counts.newMessages}</b><small>new messages</small></div></div>
    <div class="run"><input id="goal" placeholder="Agenda for ${esc(s.team.chief)} (optional)" maxlength="300"><button class="primary" id="runBtn" ${s.busy || s.paused ? 'disabled' : ''}>Start meeting</button></div>
    ${s.lastRun ? `<p class="muted" style="font-size:13px">Last meeting ${esc(ago(s.lastRun.started))}: ${esc(s.lastRun.error ? 'Error: ' + s.lastRun.error : s.lastRun.summary)}</p>` : ''}
    ${s.approvals.map(a => `<div class="card" data-id="${esc(a.id)}">
      <div class="meta"><span class="tag">${esc(a.platform)}</span><span class="tag">${esc(a.kind)}</span>${a.status === 'Blocked' ? '<span class="tag blocked">Blocked</span>' : ''}${a.level === 0 ? '<span class="tag lvl">You send this yourself</span>' : ''}${a.demo ? '<span class="tag">demo</span>' : ''}<span>${esc(who(a.agent))}</span></div>
      <h4>${esc(a.title)}</h4>
      ${ui.editing === a.id ? `<textarea id="edit-${esc(a.id)}">${esc(a.text)}</textarea>` : `<p>${esc(a.text)}</p>`}
      ${a.review ? `<p class="review">${esc(a.review)}</p>` : ''}
      <div class="acts">${ui.editing === a.id
        ? '<button class="primary" data-act="save">Save</button><button data-act="cancel">Cancel</button>'
        : `<button class="good" data-act="approve" ${a.status === 'Blocked' ? 'disabled' : ''}>Approve</button><button data-act="edit">Edit</button><button class="danger" data-act="reject">Reject</button>${a.level === 0 ? '<button data-act="copy">Copy</button>' : ''}`}</div>
    </div>`).join('') || '<p class="muted center">Nothing waiting for you.</p>'}`,
  leads: s => s.leads.map(l => `<div class="card"><div class="meta"><span class="tag">${esc(l.platform)}</span><span class="tag">${esc(l.stage)}</span><span>Score ${esc(l.score)}</span>${l.demo ? '<span class="tag">demo</span>' : ''}</div>
      <h4>${esc(l.name)}${l.org ? ', ' + esc(l.org) : ''}</h4><p>${esc(l.need)}</p><p class="muted">Next: ${esc(l.next)}</p></div>`).join('') || '<p class="muted center">No leads yet.</p>',
  activity: s => s.activity.map(a => `<div class="card"><div class="meta"><span>${esc(who(a.agent))}</span><span>${esc(ago(a.at))}</span></div><p>${esc(a.text)}</p></div>`).join('') || '<p class="muted center">No activity yet.</p>'
};

function copyText(t) {
  // The phone page is not https, so the clipboard API may be missing; fall back to a hidden text box.
  const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch {}
  ta.remove(); return ok;
}

async function act(body, msg) {
  if (ui.sending) return; ui.sending = true;
  try { ui.s = await api(body.path, body.data); ui.editing = null; toast(msg); render(); }
  catch (e) { toast(e.message); }
  finally { ui.sending = false; }
}

document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t || t.disabled) return;
  if (t.dataset.ws) { ui.ws = t.dataset.ws; localStorage.setItem('teamxWs', ui.ws); ui.editing = null; return load(); }
  if (t.dataset.tab) { ui.tab = t.dataset.tab; ui.editing = null; return render(); }
  if (t.dataset.resume !== undefined) return act({ path: '/api/pause', data: { paused: false, ws: ui.ws } }, 'Agents resumed');
  if (t.id === 'stopBtn') { if (confirm('Stop every agent now?')) act({ path: '/api/pause', data: { paused: true, ws: ui.ws } }, 'All agents stopped'); return; }
  if (t.id === 'runBtn') return act({ path: '/api/run', data: { ws: ui.ws, goal: $('#goal').value.trim() } }, ui.s.team.chief + ' started a meeting');
  const card = t.closest('.card'); const id = card && card.dataset.id; if (!id) return;
  const a = ui.s.approvals.find(x => x.id === id);
  switch (t.dataset.act) {
    case 'approve': return act({ path: '/api/decide', data: { ws: ui.ws, id, action: 'approve' } }, a.level === 0 ? 'Approved. Copy it and send it yourself.' : 'Approved');
    case 'reject': if (confirm('Reject this draft?')) act({ path: '/api/decide', data: { ws: ui.ws, id, action: 'reject' } }, 'Rejected'); return;
    case 'edit': ui.editing = id; render(); const box = $('#edit-' + CSS.escape(id)); if (box) box.focus(); return;
    case 'cancel': ui.editing = null; return render();
    case 'save': return act({ path: '/api/decide', data: { ws: ui.ws, id, action: 'edit', text: $('#edit-' + CSS.escape(id)).value } }, 'Saved');
    case 'copy': return toast(copyText(a.text) ? 'Copied' : 'Could not copy. Press and hold the text instead.');
  }
});

load();
setInterval(() => { if (!document.hidden && !ui.editing && !ui.sending) load(); }, 15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !ui.editing) load(); });
