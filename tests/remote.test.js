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

const KEY = newKey();

async function serve(extra = {}) {
  const db = new DB(fs.mkdtempSync(path.join(os.tmpdir(), 'teamx-')));
  db.update('xactgen', d => {
    d.approvals.push({ id: 'A1', agent: 'facebook', kind: 'Comment reply', platform: 'Facebook', title: 'Reply to Sam', text: 'Happy to help.', status: 'Pending', level: 1 });
    d.approvals.push({ id: 'A2', agent: 'scout', kind: 'Outreach draft', platform: 'Email', title: 'Note', text: 'Hello', status: 'Pending', level: 0 });
    d.leads.push({ id: 'L1', name: 'Sam', platform: 'Facebook', stage: 'New', score: 70 });
  });
  const engine = new Engine({ db, knowledge: null, chat: async () => 'ok', companies, settings: () => ({}), paused: () => false });
  const calls = { run: [], paused: [] };
  let paused = false;
  const deps = {
    key: () => KEY, staticDir: path.join(__dirname, '..', 'renderer'), companies,
    team: w => companies[w].team, getData: w => db.get(w), decide: (w, id, a, t) => engine.decide(w, id, a, t),
    run: async (w, g) => { if (paused) throw new Error('All agents are stopped. Press Resume first.'); calls.run.push([w, g]); },
    setPaused: p => { paused = p; calls.paused.push(p); }, isPaused: () => paused, isBusy: () => false, ...extra
  };
  const server = http.createServer();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  server.on('request', createHandler(deps, { allowedHosts: [`127.0.0.1:${port}`] }));
  const req = (method, p, { body, key = KEY, host, type = 'application/json' } = {}) => new Promise((resolve, reject) => {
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
  return { req, db, calls, close: () => new Promise(r => server.close(r)) };
}

test('finds the Tailscale address and nothing else', () => {
  assert.strictEqual(tailscaleIp({ wifi: [{ family: 'IPv4', address: '192.168.0.11' }], ts: [{ family: 'IPv4', address: '100.112.10.79' }] }), '100.112.10.79');
  assert.strictEqual(tailscaleIp({ wifi: [{ family: 'IPv4', address: '192.168.0.11' }], cgn: [{ family: 'IPv4', address: '100.200.1.1' }] }), null);
  assert.strictEqual(tailscaleIp({}), null);
});

test('phone page loads without the key but holds no data', async () => {
  const s = await serve();
  try {
    const r = await s.req('GET', '/m', { key: '' });
    assert.strictEqual(r.code, 200);
    assert.match(r.text, /TeamX/);
    assert.doesNotMatch(r.text, /Happy to help|Sam/);
    assert.match(r.headers['content-security-policy'], /default-src 'self'/);
    assert.strictEqual((await s.req('GET', '/main.js', { key: '' })).code, 404, 'only the phone files are served');
    assert.strictEqual((await s.req('GET', '/m/../../main.js', { key: '' })).code, 404);
  } finally { await s.close(); }
});

test('data needs the right key and the right address', async () => {
  const s = await serve();
  try {
    assert.strictEqual((await s.req('GET', '/api/state?ws=xactgen', { key: '' })).code, 401);
    assert.strictEqual((await s.req('GET', '/api/state?ws=xactgen', { key: newKey() })).code, 401);
    assert.strictEqual((await s.req('GET', '/api/state?ws=xactgen', { host: 'evil.example:80' })).code, 403, 'Host header is checked');
    const ok = await s.req('GET', '/api/state?ws=xactgen');
    assert.strictEqual(ok.code, 200);
    assert.strictEqual(ok.body.team.chief, 'Ashir');
    assert.strictEqual(ok.body.counts.approvals, 2);
    assert.ok(!JSON.stringify(ok.body).includes(KEY), 'the key is never sent back');
    assert.strictEqual((await s.req('GET', '/api/state?ws=nope')).code, 400);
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
    let r = await s.req('POST', '/api/decide', { body: { ws: 'xactgen', id: 'A1', action: 'edit', text: 'Happy to help ' + String.fromCharCode(0x2014) + ' what do you need?' } });
    assert.strictEqual(r.code, 200);
    assert.strictEqual(s.db.get('xactgen').approvals.find(a => a.id === 'A1').text, 'Happy to help, what do you need?', 'same text rules as desktop');
    r = await s.req('POST', '/api/decide', { body: { ws: 'xactgen', id: 'A1', action: 'approve' } });
    assert.strictEqual(s.db.get('xactgen').approvals.find(a => a.id === 'A1').status, 'Approved');
    assert.strictEqual(r.body.counts.approvals, 1);
    await s.req('POST', '/api/decide', { body: { ws: 'xactgen', id: 'A2', action: 'reject' } });
    assert.strictEqual(s.db.get('xactgen').approvals.find(a => a.id === 'A2').status, 'Rejected');
    assert.strictEqual((await s.req('POST', '/api/decide', { body: { ws: 'xactgen', id: 'A1', action: 'delete' } })).code, 400, 'no other actions');
    assert.strictEqual((await s.req('POST', '/api/decide', { body: 'id=A1', type: 'application/x-www-form-urlencoded' })).code, 415, 'JSON only');
  } finally { await s.close(); }
});

test('stop, resume and meetings respect the stop switch', async () => {
  const s = await serve();
  try {
    await s.req('POST', '/api/pause', { body: { paused: true, ws: 'datix' } });
    const r = await s.req('POST', '/api/run', { body: { ws: 'datix', goal: 'x' } });
    assert.strictEqual(r.code, 400);
    assert.match(r.body.error, /stopped/);
    await s.req('POST', '/api/pause', { body: { paused: false } });
    assert.strictEqual((await s.req('POST', '/api/run', { body: { ws: 'datix', goal: 'Plan posts' } })).code, 200);
    assert.deepStrictEqual(s.calls.run, [['datix', 'Plan posts']]);
    assert.deepStrictEqual(s.calls.paused, [true, false]);
  } finally { await s.close(); }
});

test('large requests are refused', async () => {
  const s = await serve();
  try {
    const r = await s.req('POST', '/api/decide', { body: JSON.stringify({ ws: 'xactgen', id: 'A1', action: 'edit', text: 'x'.repeat(70 * 1024) }) }).catch(() => ({ code: 413 }));
    assert.strictEqual(r.code, 413);
  } finally { await s.close(); }
});
