'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createHandler, tailscaleIp, newKey } = require('../engine/remote');
const { DB } = require('../engine/db');
const { Engine } = require('../engine/engine');
const companies = require('../engine/companies');

const KEYS = { datix: newKey(), xactgen: newKey() };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'teamx-'));

async function serve() {
  const db = new DB(tmp());
  db.update('xactgen', d => {
    d.approvals.push({ id: 'A1', agent: 'facebook', kind: 'Comment reply', platform: 'Facebook', title: 'Reply to Sam', text: 'Happy to help.', status: 'Pending', level: 1 });
    d.approvals.push({ id: 'A2', agent: 'scout', kind: 'Outreach draft', platform: 'Email', title: 'Note', text: 'Hello', status: 'Pending', level: 0 });
    d.leads.push({ id: 'L1', name: 'Sam', platform: 'Facebook', stage: 'New', score: 70 });
    d.inbox.push({ id: 'M1', platform: 'Facebook', type: 'Comment', from: 'Sam', text: 'Do you build apps?', status: 'New' });
  });
  db.update('datix', d => { d.leads.push({ id: 'L9', name: 'Datix secret client', platform: 'LinkedIn', stage: 'New', score: 90 }); });
  const settings = { models: { chief: 'gpt-oss:20b', facebook: 'gpt-oss:20b' }, agentsOff: {}, companyModels: {} };
  const engine = new Engine({ db, knowledge: null, chat: async () => 'ok', companies, settings: () => settings, paused: () => false });
  const calls = { run: [], paused: [] };
  let paused = false;
  const appDir = tmp();
  fs.writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><title>TeamX Admin</title>');
  fs.writeFileSync(path.join(tmp(), 'secret.txt'), 'never served');
  const deps = {
    keys: () => KEYS, appDir, companies, team: w => companies[w].team, getData: w => db.get(w),
    decide: (w, id, a, t) => engine.decide(w, id, a, t),
    setLead: (w, id, stage, note) => db.update(w, d => { const l = d.leads.find(x => x.id === id); if (!l) throw new Error('Lead not found'); if (stage) l.stage = stage; if (note) l.next = note; }),
    agents: w => engine.agentList(w), models: () => ['gpt-oss:20b', 'gemma3:12b'],
    setAgent: (w, id, { enabled, model }) => {
      if (enabled !== undefined) { const off = new Set(settings.agentsOff[w] || []); enabled ? off.delete(id) : off.add(id); settings.agentsOff[w] = [...off]; }
      if (model !== undefined) (settings.companyModels[w] = settings.companyModels[w] || {})[id] = model;
    },
    run: async (w, g) => { if (paused) throw new Error('All agents are stopped. Press Resume first.'); calls.run.push([w, g]); },
    setPaused: p => { paused = p; calls.paused.push(p); }, isPaused: () => paused, isBusy: () => false
  };
  const server = http.createServer();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  server.on('request', createHandler(deps, { allowedHosts: [`127.0.0.1:${port}`] }));
  const req = (method, p, { body, key = KEYS.xactgen, host, type = 'application/json' } = {}) => new Promise((resolve, reject) => {
    const headers = { Host: host || `127.0.0.1:${port}` };
    if (key) headers.Authorization = 'Bearer ' + key;
    if (body !== undefined) headers['Content-Type'] = type;
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers }, res => {
      let s = ''; res.on('data', c => s += c); res.on('end', () => { let j = null; try { j = JSON.parse(s); } catch {} resolve({ code: res.statusCode, body: j, text: s, headers: res.headers }); });
    });
    r.on('error', reject);
    if (body !== undefined) r.write(typeof body === 'string' ? body : JSON.stringify(body));
    r.end();
  });
  return { req, db, settings, engine, calls, close: () => new Promise(r => server.close(r)) };
}

test('finds the Tailscale address and nothing else', () => {
  assert.strictEqual(tailscaleIp({ wifi: [{ family: 'IPv4', address: '192.168.0.11' }], ts: [{ family: 'IPv4', address: '100.112.10.79' }] }), '100.112.10.79');
  assert.strictEqual(tailscaleIp({ wifi: [{ family: 'IPv4', address: '192.168.0.11' }], cgn: [{ family: 'IPv4', address: '100.200.1.1' }] }), null);
  assert.strictEqual(tailscaleIp({}), null);
});

test('app files load without a key, hold no data, and nothing outside the app folder is served', async () => {
  const s = await serve();
  try {
    const r = await s.req('GET', '/m/', { key: '' });
    assert.strictEqual(r.code, 200);
    assert.match(r.text, /TeamX Admin/);
    assert.match(r.headers['content-security-policy'], /default-src 'self'/);
    assert.strictEqual((await s.req('GET', '/', { key: '' })).code, 302);
    for (const p of ['/m/../main.js', '/m/..%2f..%2fmain.js', '/m/%2e%2e/secret.txt', '/main.js', '/m/nothing.html']) assert.strictEqual((await s.req('GET', p, { key: '' })).code, 404, p);
  } finally { await s.close(); }
});

test('each key sees only its own company', async () => {
  const s = await serve();
  try {
    assert.strictEqual((await s.req('GET', '/api/state', { key: '' })).code, 401);
    assert.strictEqual((await s.req('GET', '/api/state', { key: newKey() })).code, 401);
    assert.strictEqual((await s.req('GET', '/api/state', { host: 'evil.example:80' })).code, 403, 'Host header is checked');
    const x = await s.req('GET', '/api/state?ws=datix'); // asking for the other company changes nothing
    assert.strictEqual(x.code, 200);
    assert.strictEqual(x.body.company.id, 'xactgen');
    assert.strictEqual(x.body.team.chief, 'Ashir');
    assert.ok(!x.text.includes('Datix secret client'), 'XactGen never sees Datix leads');
    assert.ok(!x.text.includes(KEYS.xactgen) && !x.text.includes(KEYS.datix), 'keys are never sent back');
    assert.strictEqual(x.body.counts.approvals, 2);
    assert.strictEqual(x.body.messages[0].text, 'Do you build apps?');
    const d = await s.req('GET', '/api/state', { key: KEYS.datix });
    assert.strictEqual(d.body.company.id, 'datix');
    assert.strictEqual(d.body.team.chief, 'Ahmed');
    assert.ok(!d.text.includes('Reply to Sam'), 'Datix never sees XactGen drafts');
    // Datix cannot touch an XactGen draft even if it knows the id.
    const r = await s.req('POST', '/api/decide', { key: KEYS.datix, body: { ws: 'xactgen', id: 'A1', action: 'approve' } });
    assert.strictEqual(r.code, 400);
    assert.strictEqual(s.db.get('xactgen').approvals.find(a => a.id === 'A1').status, 'Pending');
  } finally { await s.close(); }
});

test('too many wrong keys block that address for a while', async () => {
  const s = await serve();
  try {
    for (let i = 0; i < 10; i++) await s.req('GET', '/api/state', { key: 'x'.repeat(30) });
    assert.strictEqual((await s.req('GET', '/api/state')).code, 429, 'even the right key waits after 10 wrong tries');
  } finally { await s.close(); }
});

test('approve, edit and reject from the phone work like the desktop', async () => {
  const s = await serve();
  try {
    let r = await s.req('POST', '/api/decide', { body: { id: 'A1', action: 'edit', text: 'Happy to help ' + String.fromCharCode(0x2014) + ' what do you need?' } });
    assert.strictEqual(r.code, 200);
    assert.strictEqual(s.db.get('xactgen').approvals.find(a => a.id === 'A1').text, 'Happy to help, what do you need?', 'same text rules as desktop');
    r = await s.req('POST', '/api/decide', { body: { id: 'A1', action: 'approve' } });
    assert.strictEqual(s.db.get('xactgen').approvals.find(a => a.id === 'A1').status, 'Approved');
    assert.strictEqual(r.body.counts.approvals, 1);
    await s.req('POST', '/api/decide', { body: { id: 'A2', action: 'reject' } });
    assert.strictEqual(s.db.get('xactgen').approvals.find(a => a.id === 'A2').status, 'Rejected');
    assert.strictEqual((await s.req('POST', '/api/decide', { body: { id: 'A1', action: 'delete' } })).code, 400, 'no other actions');
    assert.strictEqual((await s.req('POST', '/api/decide', { body: 'id=A1', type: 'application/x-www-form-urlencoded' })).code, 415, 'JSON only');
  } finally { await s.close(); }
});

test('lead stages, agents on or off and models, per company', async () => {
  const s = await serve();
  try {
    let r = await s.req('POST', '/api/lead', { body: { id: 'L1', stage: 'Meeting', note: 'Call on Friday' } });
    assert.strictEqual(r.code, 200);
    assert.strictEqual(r.body.leads.find(l => l.id === 'L1').stage, 'Meeting');
    assert.strictEqual((await s.req('POST', '/api/lead', { body: { id: 'L1', stage: 'Married' } })).code, 400);
    r = await s.req('POST', '/api/agent', { body: { id: 'facebook', enabled: false } });
    assert.strictEqual(r.body.agents.find(a => a.id === 'facebook').enabled, false);
    assert.strictEqual(s.engine.isOn('datix', 'facebook'), true, 'turning off for XactGen leaves Datix alone');
    r = await s.req('POST', '/api/agent', { body: { id: 'facebook', model: 'gemma3:12b' } });
    assert.strictEqual(r.body.agents.find(a => a.id === 'facebook').model, 'gemma3:12b');
    assert.strictEqual(s.engine.model('facebook', 'datix'), 'gpt-oss:20b', 'model change is per company');
    assert.strictEqual((await s.req('POST', '/api/agent', { body: { id: 'facebook', model: 'some-cloud-model' } })).code, 400, 'only models on the PC');
  } finally { await s.close(); }
});

test('stop, resume and meetings respect the stop switch', async () => {
  const s = await serve();
  try {
    await s.req('POST', '/api/pause', { body: { paused: true } });
    const r = await s.req('POST', '/api/run', { body: { goal: 'x' } });
    assert.strictEqual(r.code, 400);
    assert.match(r.body.error, /stopped/);
    await s.req('POST', '/api/pause', { body: { paused: false } });
    assert.strictEqual((await s.req('POST', '/api/run', { body: { ws: 'datix', goal: 'Plan posts' } })).code, 200);
    assert.deepStrictEqual(s.calls.run, [['xactgen', 'Plan posts']], 'the meeting runs for the key company, not the one asked for');
    assert.deepStrictEqual(s.calls.paused, [true, false]);
  } finally { await s.close(); }
});

test('turned-off agents are left out of plans', async () => {
  const s = await serve();
  s.settings.agentsOff.xactgen = ['facebook'];
  const seen = [];
  s.engine.chat = async ({ messages }) => { seen.push(messages[messages.length - 1].content); return { summary: 's', tasks: [{ agent: 'facebook', goal: 'reply' }, { agent: 'leads', goal: 'add leads' }] }; };
  try {
    const plan = await s.engine.plan('xactgen');
    assert.ok(!/facebook \(/.test(seen[0]), 'the Chief is not even offered the agent');
    assert.deepStrictEqual(plan.tasks.map(t => t.agent), ['leads'], 'and cannot assign it, even with new Facebook messages');
    await assert.rejects(s.engine.runTask('xactgen', 'facebook', 'x'), /turned off/);
  } finally { await s.close(); }
});

test('large requests are refused', async () => {
  const s = await serve();
  try {
    const r = await s.req('POST', '/api/decide', { body: JSON.stringify({ id: 'A1', action: 'edit', text: 'x'.repeat(70 * 1024) }) }).catch(() => ({ code: 413 }));
    assert.strictEqual(r.code, 413);
  } finally { await s.close(); }
});
