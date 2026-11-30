// Phone access: a small web server so the owner can manage both companies from a phone.
// Safety: it listens only on this PC's Tailscale address (never on Wi-Fi or the internet), is off by default,
// needs a long secret key on every data request, checks the Host header, limits failed tries and body size,
// and can only do what the desktop app already allows a human to do (approve, reject, edit, run, stop).
'use strict';
const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const sha = s => crypto.createHash('sha256').update(String(s)).digest();
const sameKey = (a, b) => !!a && !!b && crypto.timingSafeEqual(sha(a), sha(b));
const newKey = () => crypto.randomBytes(24).toString('base64url');

// Tailscale gives every device an address in 100.64.0.0/10.
function tailscaleIp(ifaces = os.networkInterfaces()) {
  for (const list of Object.values(ifaces)) for (const a of list || []) {
    if (a.family !== 'IPv4' && a.family !== 4) continue;
    const [x, y] = a.address.split('.').map(Number);
    if (x === 100 && y >= 64 && y <= 127) return a.address;
  }
  return null;
}

const FILES = {
  '/m': ['mobile.html', 'text/html; charset=utf-8'],
  '/m.js': ['mobile.js', 'text/javascript; charset=utf-8'],
  '/m.css': ['mobile.css', 'text/css; charset=utf-8'],
  '/assets/datix-logo.png': ['assets/datix-logo.png', 'image/png'],
  '/assets/xactgen-mark.png': ['assets/xactgen-mark.png', 'image/png']
};
const HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'",
  'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store'
};
const MAX_BODY = 64 * 1024, MAX_FAILS = 10, FAIL_WINDOW = 10 * 60e3, BLOCK_MS = 15 * 60e3;

// deps: { key(), staticDir, companies, team(ws), getData(ws), decide(ws, id, action, text), run(ws, goal),
//         setPaused(bool), isPaused(), isBusy(), log(type, data) }
function createHandler(deps, { allowedHosts }) {
  const fails = new Map(); // ip -> { n, first, blockedUntil }
  const blocked = ip => { const f = fails.get(ip); return f && f.blockedUntil > Date.now(); };
  const fail = ip => {
    const now = Date.now(); let f = fails.get(ip);
    if (!f || now - f.first > FAIL_WINDOW) f = { n: 0, first: now, blockedUntil: 0 };
    if (++f.n >= MAX_FAILS) { f.blockedUntil = now + BLOCK_MS; deps.log && deps.log('remote.blocked', { ip }); }
    fails.set(ip, f);
  };
  const send = (res, code, body, type = 'application/json; charset=utf-8') => {
    res.writeHead(code, { ...HEADERS, 'Content-Type': type });
    res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
  };
  const readJson = req => new Promise((resolve, reject) => {
    let size = 0; const parts = [];
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { reject(Object.assign(new Error('Too large'), { code: 413 })); req.destroy(); } else parts.push(c); });
    req.on('end', () => { try { resolve(parts.length ? JSON.parse(Buffer.concat(parts).toString('utf8')) : {}); } catch { reject(Object.assign(new Error('Bad JSON'), { code: 400 })); } });
    req.on('error', reject);
  });
  const ws = v => { if (!deps.companies[v]) throw Object.assign(new Error('Unknown company'), { code: 400 }); return v; };

  // What the phone sees: short lists only, no settings, keys or file paths.
  const state = w => {
    const d = deps.getData(w);
    const open = (d.approvals || []).filter(a => ['Pending', 'Blocked', 'Review'].includes(a.status));
    return {
      ws: w, paused: deps.isPaused(), busy: deps.isBusy(),
      companies: Object.entries(deps.companies).map(([id, c]) => ({ id, name: c.name, chief: deps.team(id).chief })),
      team: deps.team(w),
      counts: { approvals: open.length, blocked: open.filter(a => a.status === 'Blocked').length,
        newLeads: (d.leads || []).filter(l => l.stage === 'New').length, newMessages: (d.inbox || []).filter(m => m.status === 'New').length },
      approvals: open.slice(0, 40).map(a => ({ id: a.id, kind: a.kind, platform: a.platform, title: a.title, text: a.text, status: a.status, review: a.review || '', level: a.level, agent: a.agent, url: a.url || '', demo: !!a.demo })),
      leads: (d.leads || []).slice(0, 40).map(l => ({ name: l.name, org: l.org, platform: l.platform, need: l.need, score: l.score, stage: l.stage, next: l.next, demo: !!l.demo })),
      activity: (d.activity || []).slice(0, 40).map(a => ({ agent: a.agent, text: a.text, at: a.at || '' })),
      lastRun: d.runs && d.runs[0] ? { started: d.runs[0].started, summary: d.runs[0].summary, error: d.runs[0].error || '' } : null
    };
  };

  return async (req, res) => {
    const ip = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
    try {
      const host = String(req.headers.host || '').toLowerCase();
      if (!allowedHosts.includes(host)) return send(res, 403, { error: 'Wrong address' });
      const url = new URL(req.url, 'http://x');
      if (req.method === 'GET' && FILES[url.pathname]) {
        const [file, type] = FILES[url.pathname];
        return send(res, 200, fs.readFileSync(path.join(deps.staticDir, file)), type);
      }
      if (req.method === 'GET' && url.pathname === '/') { res.writeHead(302, { ...HEADERS, Location: '/m' }); return res.end(); }
      if (!url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Not found' });
      if (blocked(ip)) return send(res, 429, { error: 'Too many wrong keys. Try again later.' });
      const auth = String(req.headers.authorization || '');
      if (!sameKey(auth.replace(/^Bearer /, ''), deps.key())) { fail(ip); return send(res, 401, { error: 'Wrong or old link. Open the newest link from TeamX Settings.' }); }
      fails.delete(ip);

      if (req.method === 'GET' && url.pathname === '/api/state') return send(res, 200, state(ws(url.searchParams.get('ws') || 'datix')));
      if (req.method !== 'POST') return send(res, 405, { error: 'Not allowed' });
      if (!/^application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'JSON only' });
      const b = await readJson(req);
      if (url.pathname === '/api/decide') {
        if (!['approve', 'reject', 'edit'].includes(b.action)) return send(res, 400, { error: 'Unknown action' });
        const text = b.text == null ? undefined : String(b.text).slice(0, 6000);
        deps.decide(ws(b.ws), String(b.id || ''), b.action, text);
        deps.log && deps.log('remote.decide', { ws: b.ws, id: b.id, action: b.action });
        return send(res, 200, state(b.ws));
      }
      if (url.pathname === '/api/run') { await deps.run(ws(b.ws), String(b.goal || '').slice(0, 300)); return send(res, 200, state(b.ws)); }
      if (url.pathname === '/api/pause') { deps.setPaused(!!b.paused); return send(res, 200, state(ws(b.ws || 'datix'))); }
      return send(res, 404, { error: 'Not found' });
    } catch (err) {
      return send(res, err.code >= 400 && err.code < 500 ? err.code : 400, { error: err.message });
    }
  };
}

// Start listening on the Tailscale address only. Returns { url, close() }.
function start(deps, { port = 8790, host = tailscaleIp(), extraHosts = [] } = {}) {
  if (!host) return Promise.reject(new Error('Tailscale is not running on this PC. Start Tailscale and try again.'));
  const allowedHosts = [`${host}:${port}`, ...extraHosts.map(h => `${h.toLowerCase()}:${port}`)];
  const server = http.createServer(createHandler(deps, { allowedHosts }));
  server.requestTimeout = 30e3; server.headersTimeout = 15e3;
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve({ url: `http://${host}:${port}/m`, host, port, close: () => new Promise(r => server.close(() => r())) }));
  });
}

module.exports = { start, createHandler, tailscaleIp, newKey, sameKey };
