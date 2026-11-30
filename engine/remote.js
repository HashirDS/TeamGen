// Phone access (TeamX Admin): a small web server so each company's owner can manage TeamX from a phone.
// Safety: it listens only on this PC's Tailscale address (never on Wi-Fi or the internet), is off by default,
// and every data request needs a secret key. Each key belongs to ONE company: the server decides the company
// from the key, so one owner can never see or change the other company's data, whatever the app sends.
// It checks the Host header, limits failed tries and body size, and only allows what the owner can do on the
// desktop (approve, reject, edit, change a lead's stage, turn an agent on or off, change its model, run, stop).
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

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'",
  'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store'
};
const MAX_BODY = 64 * 1024, MAX_FAILS = 10, FAIL_WINDOW = 10 * 60e3, BLOCK_MS = 15 * 60e3;
const STAGES = ['New', 'Contacted', 'Replied', 'Meeting', 'Won', 'Lost'];

// deps: { keys() -> { ws: key }, appDir (folder of the phone app), companies, team(ws), getData(ws),
//         decide(ws, id, action, text), setLead(ws, id, stage, note), agents(ws), setAgent(ws, id, { enabled, model }),
//         models() -> [names], run(ws, goal), setPaused(bool), isPaused(), isBusy(), log(ws, type, data) }
function createHandler(deps, { allowedHosts }) {
  const fails = new Map(); // ip -> { n, first, blockedUntil }
  const blocked = ip => { const f = fails.get(ip); return f && f.blockedUntil > Date.now(); };
  const fail = ip => {
    const now = Date.now(); let f = fails.get(ip);
    if (!f || now - f.first > FAIL_WINDOW) f = { n: 0, first: now, blockedUntil: 0 };
    if (++f.n >= MAX_FAILS) { f.blockedUntil = now + BLOCK_MS; deps.log && deps.log(null, 'remote.blocked', { ip }); }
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
  const bad = (msg, code = 400) => Object.assign(new Error(msg), { code });
  // Which company does this key belong to? Every key is compared, in constant time, so timing reveals nothing.
  const companyOf = key => { let found = null; for (const [ws, k] of Object.entries(deps.keys() || {})) if (sameKey(key, k)) found = ws; return found; };

  // What the phone sees: short lists of ONE company only, no settings, keys or file paths.
  const state = w => {
    const d = deps.getData(w), c = deps.companies[w];
    const open = (d.approvals || []).filter(a => ['Pending', 'Blocked', 'Review'].includes(a.status));
    const inbox = (d.inbox || []).filter(m => m.status === 'New' || m.status === 'Drafted');
    return {
      company: { id: w, name: c.name, site: c.site }, team: deps.team(w),
      paused: deps.isPaused(), busy: deps.isBusy(),
      counts: { approvals: open.length, blocked: open.filter(a => a.status === 'Blocked').length,
        newLeads: (d.leads || []).filter(l => l.stage === 'New').length, messages: inbox.filter(m => m.status === 'New').length },
      approvals: open.slice(0, 50).map(a => ({ id: a.id, kind: a.kind, platform: a.platform, title: a.title, text: a.text, status: a.status, review: a.review || '', level: a.level, agent: a.agent, url: a.url || '', messageId: a.messageId || '', at: a.at || '', demo: !!a.demo })),
      messages: inbox.slice(0, 50).map(m => ({ id: m.id, platform: m.platform, type: m.type, from: m.from, text: m.text, status: m.status, draft: m.draft || '', at: m.at || '', demo: !!m.demo })),
      leads: (d.leads || []).slice(0, 80).map(l => ({ id: l.id, name: l.name, org: l.org, platform: l.platform, need: l.need, why: l.why || '', score: l.score, stage: l.stage, next: l.next, demo: !!l.demo })),
      activity: (d.activity || []).slice(0, 40).map(a => ({ agent: a.agent, text: a.text, at: a.at || '' })),
      agents: deps.agents(w), models: deps.models(),
      lastRun: d.runs && d.runs[0] ? { started: d.runs[0].started, finished: d.runs[0].finished || '', summary: d.runs[0].summary, error: d.runs[0].error || '' } : null
    };
  };

  return async (req, res) => {
    const ip = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
    try {
      const host = String(req.headers.host || '').toLowerCase();
      if (!allowedHosts.includes(host)) return send(res, 403, { error: 'Wrong address' });
      const url = new URL(req.url, 'http://x');
      // The phone app's files, for opening it in a phone browser too. Only files inside the app folder.
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/m')) { res.writeHead(302, { ...HEADERS, Location: '/m/' }); return res.end(); }
      if (req.method === 'GET' && url.pathname.startsWith('/m/')) {
        const rel = decodeURIComponent(url.pathname.slice(3)) || 'index.html';
        const file = path.resolve(deps.appDir, rel);
        if (!file.startsWith(path.resolve(deps.appDir) + path.sep) || !TYPES[path.extname(file)] || !fs.existsSync(file)) return send(res, 404, { error: 'Not found' });
        return send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)]);
      }
      if (!url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Not found' });
      if (blocked(ip)) return send(res, 429, { error: 'Too many wrong keys. Try again later.' });
      const ws = companyOf(String(req.headers.authorization || '').replace(/^Bearer /, ''));
      if (!ws) { fail(ip); return send(res, 401, { error: 'This link is old or wrong. Copy a new link from TeamX Settings on the PC.' }); }
      fails.delete(ip);

      if (req.method === 'GET' && url.pathname === '/api/state') return send(res, 200, state(ws));
      if (req.method !== 'POST') return send(res, 405, { error: 'Not allowed' });
      if (!/^application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'JSON only' });
      const b = await readJson(req);
      const log = (type, data) => deps.log && deps.log(ws, type, data);
      switch (url.pathname) {
        case '/api/decide': {
          if (!['approve', 'reject', 'edit'].includes(b.action)) throw bad('Unknown action');
          deps.decide(ws, String(b.id || ''), b.action, b.text == null ? undefined : String(b.text).slice(0, 6000));
          log('remote.decide', { id: b.id, action: b.action });
          break;
        }
        case '/api/lead': {
          if (b.stage != null && !STAGES.includes(b.stage)) throw bad('Unknown stage');
          deps.setLead(ws, String(b.id || ''), b.stage, b.note == null ? undefined : String(b.note).slice(0, 300));
          log('remote.lead', { id: b.id, stage: b.stage });
          break;
        }
        case '/api/agent': {
          if (b.model != null && !deps.models().includes(String(b.model))) throw bad('That model is not on the PC');
          deps.setAgent(ws, String(b.id || ''), { enabled: b.enabled == null ? undefined : !!b.enabled, model: b.model == null ? undefined : String(b.model) });
          log('remote.agent', { id: b.id, enabled: b.enabled, model: b.model });
          break;
        }
        case '/api/run': await deps.run(ws, String(b.goal || '').slice(0, 300)); log('remote.run', { goal: b.goal || '' }); break;
        case '/api/pause': deps.setPaused(!!b.paused); log(b.paused ? 'remote.stop' : 'remote.resume', {}); break;
        default: return send(res, 404, { error: 'Not found' });
      }
      return send(res, 200, state(ws));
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
    server.listen(port, host, () => resolve({ url: `http://${host}:${port}`, host, port, close: () => new Promise(r => server.close(() => r())) }));
  });
}

module.exports = { start, createHandler, tailscaleIp, newKey, sameKey, STAGES };
