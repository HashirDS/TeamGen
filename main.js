// TeamX main process. Developed by Datix AI (datixai.com).
'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const vm = require('vm');
const llm = require('./engine/llm');
const { DB } = require('./engine/db');
const { Knowledge } = require('./engine/knowledge');
const { Engine, AGENTS } = require('./engine/engine');
const AGENT_IDS = Object.keys(AGENTS);
const { Audit } = require('./engine/audit');
const importer = require('./engine/importer');
const remote = require('./engine/remote');
const COMPANIES = require('./engine/companies');

const APP_DIR = __dirname;
if (process.env.TEAMX_USERDATA) app.setPath('userData', process.env.TEAMX_USERDATA);
const UD = () => app.getPath('userData');
const STORE_FILE = () => path.join(UD(), 'teamx-store.json');
const WS = ['datix', 'xactgen'];
// Company profiles and the GitHub portfolio are always part of the knowledge base.
const COMPANY_DOCS = () => path.join(APP_DIR, 'docs', 'companies');

const DEFAULTS = {
  settings: {
    ollamaUrl: 'http://127.0.0.1:11434',
    theme: 'light',
    models: {
      // One model for every agent: on a 16 GB GPU a second big model cannot stay loaded next to gpt-oss:20b,
      // so mixing models reloads the GPU in the middle of a meeting.
      chief: 'gpt-oss:20b', archivist: 'gpt-oss:20b', linkedin: 'gpt-oss:20b',
      facebook: 'gpt-oss:20b', social: 'gpt-oss:20b', leads: 'gpt-oss:20b', scout: 'gpt-oss:20b'
    },
    embedModel: 'nomic-embed-text',
    numCtx: 8192,
    modelProfile: 3,
    autonomy: { posts: 1, commentReplies: 1, dmReplies: 1, linkedinOutreach: 0 },
    autoRunHours: 0,
    // OpenAI-compatible model gateway (OmniRoute). Off by default: TeamX then talks to Ollama directly.
    gateway: { enabled: false, url: 'http://localhost:20128/v1', routes: {}, keyEnc: '' },
    // Phone access over Tailscale only. Off by default; the secret key is stored encrypted by Windows.
    remote: { enabled: false, port: 8790, keys: {} },
    keywords: {
      datix: 'computer vision, machine learning engineer, ai developer, raspberry pi, esp32, iot, embedded, llm, chatbot, object detection',
      xactgen: 'website developer, mobile app, data analysis, generative ai, chatbot, excel automation, thesis'
    },
    folders: []
  },
  paused: false,
  workspace: 'datix'
};
let store = JSON.parse(JSON.stringify(DEFAULTS));
let win = null, db = null, knowledge = null, engine = null, audit = null, contacts = null;
const streams = new Map();

function loadStore() {
  let savedProfile = 3; // a fresh install already has the current profile
  try {
    const s = JSON.parse(fs.readFileSync(STORE_FILE(), 'utf8'));
    savedProfile = (s.settings || {}).modelProfile || 1; // read before the defaults are merged in
    store = { ...DEFAULTS, ...s, settings: { ...DEFAULTS.settings, ...(s.settings || {}),
      models: { ...DEFAULTS.settings.models, ...((s.settings || {}).models || {}) },
      keywords: { ...DEFAULTS.settings.keywords, ...((s.settings || {}).keywords || {}) },
      gateway: { ...DEFAULTS.settings.gateway, ...((s.settings || {}).gateway || {}) },
      remote: { ...DEFAULTS.settings.remote, ...((s.settings || {}).remote || {}) },
      autonomy: { ...DEFAULTS.settings.autonomy, ...((s.settings || {}).autonomy || {}) } } };
  } catch { store = JSON.parse(JSON.stringify(DEFAULTS)); }
  store.settings.autonomy.linkedinOutreach = 0; // LinkedIn forbids automation of personal profiles
  // Profile 2 (16 GB GPU): agents that still use the old second model move to the main model, once.
  if (savedProfile < 3) { // 3: profile 2 was saved once without moving the models (bug in 0.4.3)
    for (const k of Object.keys(store.settings.models)) if (store.settings.models[k] === 'qwen2.5-coder:14b') store.settings.models[k] = 'gpt-oss:20b';
    store.settings.modelProfile = 3;
  }
  llm.tune({ numCtx: +store.settings.numCtx || 8192 });
}
function saveStore() {
  fs.mkdirSync(UD(), { recursive: true });
  fs.writeFileSync(STORE_FILE(), JSON.stringify(store, null, 2));
}
// The gateway API key is stored encrypted with Windows DPAPI (Electron safeStorage), never in plain text.
function gatewayConf() {
  const g = store.settings.gateway || {};
  let key = '';
  try { if (g.keyEnc && safeStorage.isEncryptionAvailable()) key = safeStorage.decryptString(Buffer.from(g.keyEnc, 'base64')); } catch {}
  return { enabled: !!g.enabled, url: g.url, routes: g.routes || {}, modelPrefix: g.modelPrefix || '', key };
}
const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };

function startEngine() {
  db = new DB(path.join(UD(), 'data'));
  contacts = new importer.ContactStore(path.join(UD(), 'data'));
  audit = new Audit(path.join(UD(), 'audit'));
  const box = { window: {} };
  try { vm.runInNewContext(fs.readFileSync(path.join(APP_DIR, 'renderer', 'data.js'), 'utf8'), box); } catch {}
  for (const ws of WS) db.seed(ws, box.window.DEMO || {});
  knowledge = new Knowledge(path.join(UD(), 'knowledge.json'), input => llm.embed({ url: store.settings.ollamaUrl, model: store.settings.embedModel, input }));
  // Short list of real projects per company: the only past work its agents may mention.
  // Datix AI: portfolio.md (from github.com/datixai). XactGen AI: portfolio-xactgen.md. A missing file means
  // no project list, so that company's agents may only use facts from its own profile.
  const PORTFOLIO_FILES = { datix: 'portfolio.md', xactgen: 'portfolio-xactgen.md' };
  const portfolio = {};
  for (const ws of WS) {
    portfolio[ws] = '';
    try { portfolio[ws] = fs.readFileSync(path.join(COMPANY_DOCS(), PORTFOLIO_FILES[ws]), 'utf8').split(/\r?\n/).filter(l => l.startsWith('- ')).map(l => l.replace(/\*\*/g, '')).join('\n').slice(0, 3500); } catch {}
  }
  // Writing playbooks adapted from awesome-omni-skills (MIT), see docs/playbooks.
  const playbooks = {};
  for (const k of ['posts', 'outreach', 'replies']) { try { playbooks[k] = fs.readFileSync(path.join(APP_DIR, 'docs', 'playbooks', k + '.md'), 'utf8').split(/\r?\n/).filter(l => !/^Adapted from/.test(l)).join('\n').trim(); } catch {} }
  engine = new Engine({ db, knowledge, chat: llm.chat, companies: COMPANIES, portfolio, playbooks, gateway: gatewayConf, audit, settings: () => store.settings, paused: () => store.paused });
  engine.on('status', e => send('engine:event', { type: 'status', ...e }));
  engine.on('changed', ws => send('engine:event', { type: 'changed', ws }));
  startRemote();
  // Keep the company docs and portfolio indexed (quick: only changed files are embedded again).
  setTimeout(() => knowledge.index([COMPANY_DOCS(), ...store.settings.folders]).catch(() => {}), 5000);
  // Optional auto runs: every N hours per company, one at a time.
  setInterval(() => {
    const h = +store.settings.autoRunHours;
    if (!h || store.paused || engine.busy) return;
    for (const ws of WS) {
      const last = db.get(ws).runs[0];
      if (!last || Date.now() - new Date(last.started).getTime() > h * 3600e3) { engine.runCycle(ws).catch(() => {}); return; }
    }
  }, 5 * 60e3);
}

const handle = (ch, fn) => ipcMain.handle(ch, async (_e, ...a) => {
  try { return { ok: true, data: await fn(...a) }; } catch (err) { return { ok: false, error: err.message }; }
});

const publicStore = () => ({ ...store, settings: { ...store.settings,
  gateway: { ...store.settings.gateway, keyEnc: undefined, hasKey: !!store.settings.gateway.keyEnc },
  remote: { enabled: !!store.settings.remote.enabled, port: store.settings.remote.port } }, companies: COMPANIES });

// Stop or resume every agent (top bar button, and the phone).
function setPaused(paused) {
  store.paused = !!paused; saveStore();
  if (audit) for (const w of WS) audit.append(w, 'you', paused ? 'stop.all' : 'resume', {});
  if (paused) { llm.abortAll(); for (const c of streams.values()) c.abort(); }
}
function startRun(ws, goal) {
  if (store.paused) throw new Error('All agents are stopped. Press Resume first.');
  if (engine.busy) throw new Error('The team is already working.');
  engine.runCycle(ws, goal).catch(() => {});
  return true;
}

/* ---------- phone access: TeamX Admin app (engine/remote.js, mobile/www) ---------- */
// Each company has its own phone key, so Ahmed's phone only ever sees Datix AI and Ashir's only XactGen AI.
let remoteServer = null, remoteError = '';
const remoteConf = () => { const r = store.settings.remote; r.keys = r.keys || {}; delete r.keyEnc; return r; };
function remoteKey(ws) {
  const enc = remoteConf().keys[ws];
  try { return enc && safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(enc, 'base64')) : ''; } catch { return ''; }
}
function setRemoteKey(ws) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows encryption is not available on this PC');
  remoteConf().keys[ws] = safeStorage.encryptString(remote.newKey()).toString('base64'); saveStore();
}
// Models on the GPU PC, refreshed every minute, so the phone can only pick a model that really exists.
let modelCache = [];
async function refreshModels() {
  try { const r = await fetch(store.settings.ollamaUrl + '/api/tags', { signal: AbortSignal.timeout(5000) }); if (r.ok) modelCache = ((await r.json()).models || []).map(m => m.name).filter(n => !/embed/i.test(n)).sort(); } catch {}
}
function setAgent(ws, id, { enabled, model }) {
  if (!AGENT_IDS.includes(id)) throw new Error('Unknown agent');
  const st = store.settings;
  if (enabled !== undefined) {
    if (id === 'chief' && !enabled) throw new Error('The Chief cannot be turned off');
    const off = new Set((st.agentsOff = st.agentsOff || {})[ws] || []);
    enabled ? off.delete(id) : off.add(id);
    st.agentsOff[ws] = [...off];
  }
  if (model !== undefined) ((st.companyModels = st.companyModels || {})[ws] = st.companyModels[ws] || {})[id] = model;
  saveStore(); engine.emit('changed', ws);
}
function setLead(ws, id, stage, note) {
  const ok = db.update(ws, d => { const l = d.leads.find(x => x.id === id); if (!l) return false; if (stage) l.stage = stage; if (note) l.next = note; return true; });
  if (!ok) throw new Error('Lead not found');
  engine.activity(ws, 'leads', 'Lead updated from the phone' + (stage ? ': ' + stage : '') + '.');
}
async function stopRemote() { if (remoteServer) { const s = remoteServer; remoteServer = null; await s.close(); } }
async function startRemote() {
  await stopRemote(); remoteError = '';
  if (!store.settings.remote.enabled) return;
  for (const w of WS) if (!remoteKey(w)) setRemoteKey(w);
  refreshModels();
  try {
    remoteServer = await remote.start({
      keys: () => Object.fromEntries(WS.map(w => [w, remoteKey(w)])), appDir: path.join(APP_DIR, 'mobile', 'www'), companies: COMPANIES,
      team: w => ({ chief: 'Ahmed', bizdev: 'Ashir', facebook: 'Asar', social: 'Seher', knowledge: 'Kashif', ...(COMPANIES[w].team || {}) }),
      getData: w => db.get(w), decide: (w, id, action, text) => engine.decide(w, id, action, text), setLead,
      agents: w => engine.agentList(w), setAgent, models: () => modelCache,
      run: (w, goal) => startRun(w, goal), setPaused, isPaused: () => !!store.paused, isBusy: () => engine.busy,
      log: (w, type, data) => { for (const x of (w ? [w] : WS)) audit.append(x, 'you (phone)', type, data || {}); }
    }, { port: +store.settings.remote.port || 8790 });
  } catch (err) { remoteError = err.code === 'EADDRINUSE' ? 'Port ' + store.settings.remote.port + ' is busy' : err.message; }
}
setInterval(() => { if (remoteServer) refreshModels(); }, 60e3);
const remoteStatus = () => ({ enabled: !!store.settings.remote.enabled, running: !!remoteServer, url: remoteServer ? remoteServer.url : '', error: remoteError });
handle('remote:status', () => remoteStatus());
handle('remote:set', async on => {
  store.settings.remote.enabled = !!on; saveStore();
  for (const w of WS) audit.append(w, 'you', on ? 'remote.on' : 'remote.off', {});
  await startRemote(); return remoteStatus();
});
// The link carries the company's key after "#": browsers never send that part to a server or keep it in logs.
handle('remote:link', ws => { if (!remoteServer) throw new Error('Phone access is off'); if (!WS.includes(ws)) throw new Error('Unknown company'); return remoteServer.url + '/m/#k=' + remoteKey(ws); });
handle('remote:newKey', async ws => {
  if (!WS.includes(ws)) throw new Error('Unknown company');
  setRemoteKey(ws); audit.append(ws, 'you', 'remote.newKey', {});
  return remoteStatus();
});
handle('store:get', () => publicStore());
handle('store:set', patch => {
  const keepKey = store.settings.gateway && store.settings.gateway.keyEnc;
  const keepRemote = store.settings.remote; // changed only through remote:* below
  const { paused, ...rest } = patch || {};
  store = { ...store, ...rest, settings: { ...store.settings, ...((patch && patch.settings) || {}) } };
  if (store.settings.gateway) { delete store.settings.gateway.hasKey; store.settings.gateway.keyEnc = keepKey || ''; }
  store.settings.remote = keepRemote;
  store.settings.autonomy.linkedinOutreach = 0;
  delete store.companies;
  saveStore();
  if (patch && 'paused' in patch) setPaused(paused);
  return publicStore();
});

handle('data:get', ws => { const cs = contacts.get(ws).contacts; return { ...db.get(ws), status: (engine.status[ws] || {}), busy: engine.busy, knowledge: knowledge.stats(), contactCount: { total: cs.length, new: cs.filter(c => c.status === 'New').length } }; });
handle('data:clearDemo', ws => { db.clearDemo(ws); return true; });
handle('team:run', (ws, goal) => startRun(ws, goal));
const scoutGoal = (ws, kw) => `Find new prospects for ${COMPANIES[ws].name}. Search 2 or 3 different sources (hn first, then remoteok, remotive, arbeitnow), one short phrase per search (for example "computer vision"), using words from: ${kw}. A good prospect is a company that needs work we do (they are hiring for it or seeking a freelancer). Then, for the 3 best results, call write_brief with a fit score, a brief and a short personal note offering our team as an outside partner. Call dismiss_prospect for clear non-fits (big tech, internships, unrelated roles). Do not finish before writing at least 2 briefs.`;
handle('prospects:find', (ws, words) => {
  if (store.paused) throw new Error('All agents are stopped. Press Resume first.');
  if (engine.busy) throw new Error('The team is already working.');
  const kw = words || (store.settings.keywords || {})[ws] || '';
  engine.runTask(ws, 'scout', scoutGoal(ws, kw)).catch(() => {});
  return true;
});
handle('prospect:dismiss', (ws, id) => { db.update(ws, d => { const p = (d.prospects || []).find(x => x.id === id); if (p) p.status = 'Dismissed'; }); return true; });
handle('proposal:draft', (ws, payload) => {
  if (store.paused) throw new Error('All agents are stopped. Press Resume first.');
  return engine.draftProposal(ws, payload);
});
handle('draft:translate', (ws, id, lang) => {
  if (!['Urdu', 'Arabic'].includes(lang)) throw new Error('Only Urdu and Arabic are set up');
  if (store.paused) throw new Error('All agents are stopped. Press Resume first.');
  return engine.translateDraft(ws, id, lang);
});
handle('approval:decide', (ws, id, action, text) => { engine.decide(ws, id, action, text); return true; });
handle('draft:human', (ws, draft) => {
  const id = engine.addDraft(ws, { ...draft, agent: draft.agent || 'chief' });
  db.update(ws, d => {
    const a = d.approvals.find(x => x.id === id); a.status = 'Pending'; a.review = 'Written by you';
    const m = draft.messageId && d.inbox.find(x => x.id === draft.messageId); if (m) { m.status = 'Drafted'; m.draft = a.text; }
  });
  engine.emit('changed', ws);
  return id;
});
handle('knowledge:index', async () => {
  const r = await knowledge.index([COMPANY_DOCS(), ...store.settings.folders], p => send('engine:event', { type: 'index', ...p }));
  for (const ws of WS) engine.activity(ws, 'archivist', `Indexed ${r.files} files (${r.newChunks} new passages).`);
  return r;
});
handle('knowledge:search', q => knowledge.search(q, 5));

handle('gateway:setKey', key => {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows encryption is not available on this PC');
  const g = { ...store.settings.gateway, keyEnc: key ? safeStorage.encryptString(String(key)).toString('base64') : '' };
  store.settings.gateway = g; saveStore(); return { ...store, companies: COMPANIES };
});
handle('gateway:keyFromClipboard', async () => {
  const k = String(await Promise.resolve(clipboard.readText()) || '').trim();
  if (!/^\S{16,}$/.test(k)) throw new Error('The clipboard does not hold an API key. Copy the key in OmniRoute first.');
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows encryption is not available on this PC');
  store.settings.gateway = { ...store.settings.gateway, keyEnc: safeStorage.encryptString(k).toString('base64') };
  saveStore(); clipboard.clear();
  return publicStore();
});
handle('gateway:test', async () => {
  const g = gatewayConf();
  const r = await fetch(g.url.replace(/\/+$/, '') + '/models', { headers: g.key ? { Authorization: 'Bearer ' + g.key } : {}, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error('Gateway answered ' + r.status);
  const j = await r.json();
  const names = (j.data || []).map(x => x.id);
  const reply = await llm.chat({ url: store.settings.ollamaUrl, model: store.settings.models.chief, messages: [{ role: 'user', content: 'Reply with the single word OK.' }], gateway: { ...g, enabled: true } });
  return { models: names.slice(0, 50), count: names.length, reply: String(reply).slice(0, 40) };
});
handle('audit:get', ws => ({ entries: audit.read(ws, 300), check: audit.verify(ws) }));
handle('gateway:stats', () => llm.stats);
handle('ollama:status', async () => {
  const r = await fetch(store.settings.ollamaUrl + '/api/tags', { signal: AbortSignal.timeout(4000) });
  if (!r.ok) throw new Error('Ollama answered ' + r.status);
  const j = await r.json();
  return (j.models || []).map(m => m.name).sort();
});

// Chief chat: streams a reply chunk by chunk to the window.
handle('ai:chat', async ({ id, model, messages }) => {
  if (store.paused) throw new Error('All agents are stopped. Press Resume to continue.');
  const ctrl = new AbortController();
  streams.set(id, ctrl);
  let full = '';
  try {
    const r = await fetch(store.settings.ollamaUrl + '/api/chat', {
      method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, stream: true, keep_alive: '10m' })
    });
    if (!r.ok) throw new Error('Model error ' + r.status + ': ' + (await r.text()).slice(0, 200));
    const dec = new TextDecoder();
    let buf = '';
    for await (const part of r.body) {
      buf += dec.decode(part, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line) continue;
        const t = (JSON.parse(line).message || {}).content || '';
        if (t) { full += t; send('ai:chunk', { id, text: t }); }
      }
    }
  } catch (err) {
    if (err.name !== 'AbortError') throw err;
  } finally { streams.delete(id); }
  return full;
});
handle('ai:stop', id => { const c = streams.get(id); if (c) c.abort(); return true; });

/* ---------- contacts: import scraped lists (engine/importer.js). Plain code, no model calls. ---------- */
// The file path only ever comes from the open dialog here, never from the window.
let pendingImport = null;
const todayStr = () => new Date().toISOString().slice(0, 10);
const SKIP_SEND = new Set(['Opted out', 'Not interested', 'Wrong number']);
function contactView(ws, c) {
  const co = COMPANIES[ws];
  return { ...c, waLink: importer.waLink(c, co), mailLink: importer.mailLink(c, co),
    waText: c.whatsapp ? importer.message(c, co, 'whatsapp').body : '', mail: c.email ? importer.message(c, co, 'email') : null };
}
handle('contacts:pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Import contacts', properties: ['openFile'], filters: [{ name: 'Contact lists', extensions: ['csv', 'xlsx', 'tsv', 'txt', 'json'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  const file = r.filePaths[0];
  if (fs.statSync(file).size > 50 * 1024 * 1024) throw new Error('This file is over 50 MB. Split it into smaller files.');
  const { headers, rows } = importer.readTable(fs.readFileSync(file), file);
  const det = importer.detectColumns(headers, rows);
  pendingImport = { file, headers, rows };
  return { name: path.basename(file), headers, sample: rows.slice(0, 6), rowCount: rows.length, ...det, fields: importer.FIELDS };
});
handle('contacts:import', async (ws, mapping, opts = {}) => {
  if (!pendingImport) throw new Error('Choose a file first');
  if (!WS.includes(ws)) throw new Error('Unknown company');
  const { file, headers, rows } = pendingImport;
  const store = contacts.get(ws);
  const others = new Set(); for (const w of WS) if (w !== ws) contacts.keys(w).forEach(k => others.add(k));
  const r = importer.importRows(headers, rows, mapping || {}, { cc: opts.cc || '92', existing: store.contacts, othersKeys: others });
  const at = new Date().toISOString(), batch = db.id('I');
  r.added.forEach(c => Object.assign(c, { id: db.id('C'), status: 'New', importedAt: at, batch }));
  if (opts.checkMx) { const mx = await importer.checkMx(r.added); r.stats.mxBad = mx.bad; }
  store.contacts = [...r.added, ...store.contacts];
  store.imports.unshift({ id: batch, file: path.basename(file), at, stats: r.stats });
  store.imports.length = Math.min(store.imports.length, 100);
  contacts.save(ws); pendingImport = null;
  audit.append(ws, 'you', 'contacts.import', { file: path.basename(file), ...r.stats });
  engine.activity(ws, 'leads', 'Imported ' + r.stats.added + ' new contacts from ' + path.basename(file) + ' (' + r.stats.whatsapp + ' with WhatsApp, ' + r.stats.email + ' with email).');
  return r.stats;
});
handle('contacts:list', (ws, q = {}) => {
  const all = contacts.get(ws).contacts;
  const text = String(q.q || '').toLowerCase().trim();
  let list = all.filter(c =>
    (!q.channel || (q.channel === 'whatsapp' ? !!c.whatsapp : q.channel === 'email' ? !!c.email : true)) &&
    (!q.status || q.status === 'All' || c.status === q.status) &&
    (!q.minScore || c.score >= +q.minScore) &&
    (!text || [c.name, c.person, c.city, c.category, c.email, c.whatsapp, c.phone].join(' ').toLowerCase().includes(text)));
  list = list.sort((a, b) => (b.score - a.score) || (a.name > b.name ? 1 : -1));
  const size = Math.min(200, +q.size || 50), page = Math.max(0, +q.page || 0);
  return {
    total: list.length, rows: list.slice(page * size, page * size + size).map(c => contactView(ws, c)),
    counts: { all: all.length, whatsapp: all.filter(c => c.whatsapp).length, email: all.filter(c => c.email).length, new: all.filter(c => c.status === 'New').length,
      sentToday: all.filter(c => (c.sentAt || '').startsWith(todayStr())).length },
    imports: contacts.get(ws).imports.slice(0, 5), statuses: importer.STATUSES
  };
});
handle('contacts:mark', (ws, id, status) => {
  if (!importer.STATUSES.includes(status)) throw new Error('Unknown status');
  const c = contacts.get(ws).contacts.find(x => x.id === id);
  if (!c) throw new Error('Contact not found');
  c.status = status;
  if (status === 'Sent' && !c.sentAt) c.sentAt = new Date().toISOString();
  contacts.save(ws);
  // People who reply or are interested become leads, so the Lead Desk and the phone app see them.
  if (status === 'Interested' || status === 'Replied') db.update(ws, d => {
    if (d.leads.some(l => l.contactId === c.id)) return;
    d.leads.unshift({ id: db.id('L'), name: c.firstName ? c.person : c.name, org: c.name, platform: c.whatsapp ? 'WhatsApp' : 'Email', need: c.category || 'Replied to our first message',
      why: (c.why || []).join(', '), score: c.score, stage: status === 'Interested' ? 'Meeting' : 'Replied', next: 'Reply and qualify', owner: 'leads', contactId: c.id, at: new Date().toISOString() });
  });
  engine.emit('changed', ws);
  return contactView(ws, c);
});
// Opens WhatsApp or the email app with the message ready. A person presses send: nothing is sent automatically.
handle('contacts:open', (ws, id, channel) => {
  const c = contacts.get(ws).contacts.find(x => x.id === id);
  if (!c) throw new Error('Contact not found');
  if (SKIP_SEND.has(c.status)) throw new Error('This contact is marked "' + c.status + '". Do not contact them.');
  const link = channel === 'email' ? importer.mailLink(c, COMPANIES[ws]) : importer.waLink(c, COMPANIES[ws]);
  if (!link) throw new Error(channel === 'email' ? 'No email address' : 'No WhatsApp number');
  shell.openExternal(link);
  return true;
});
handle('contacts:export', async (ws, kind) => {
  const co = COMPANIES[ws];
  const list = contacts.get(ws).contacts.filter(c => c.status === 'New' && (kind === 'email' ? c.email : c.whatsapp)).sort((a, b) => b.score - a.score);
  if (!list.length) throw new Error('Nobody to export: no new contacts with ' + (kind === 'email' ? 'an email' : 'a WhatsApp number'));
  const r = await dialog.showSaveDialog(win, { title: 'Save list', defaultPath: co.name.replace(/\s+/g, '-') + '-' + kind + '-' + todayStr() + '.csv', filters: [{ name: 'CSV', extensions: ['csv'] }] });
  if (r.canceled || !r.filePath) return null;
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const lines = kind === 'email'
    ? [['Business', 'Contact', 'Email', 'City', 'Score', 'Subject', 'Message'].map(q).join(','), ...list.map(c => { const m = importer.message(c, co, 'email'); return [c.name, c.person, c.email, c.city, c.score, m.subject, m.body].map(q).join(','); })]
    : [['Business', 'Contact', 'WhatsApp', 'City', 'Score', 'Open in WhatsApp', 'Message'].map(q).join(','), ...list.map(c => [c.name, c.person, c.whatsappPretty || c.whatsapp, c.city, c.score, importer.waLink(c, co), importer.message(c, co, 'whatsapp').body].map(q).join(','))];
  fs.writeFileSync(r.filePath, '﻿' + lines.join('\r\n'));
  audit.append(ws, 'you', 'contacts.export', { kind, count: list.length });
  return { count: list.length, file: path.basename(r.filePath) };
});

handle('folder:pick', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});

function createWindow() {
  win = new BrowserWindow({
    width: +(process.env.TEAMX_WIN || '1440x900').split('x')[0], height: +(process.env.TEAMX_WIN || '1440x900').split('x')[1], minWidth: 1100, minHeight: 640,
    title: 'TeamX', backgroundColor: '#0b1020', show: false, autoHideMenuBar: true,
    icon: path.join(APP_DIR, 'build', 'icon.png'),
    webPreferences: { preload: path.join(APP_DIR, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.loadFile(path.join(APP_DIR, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  if (process.env.TEAMX_ZOOM) win.webContents.on('did-finish-load', () => win.webContents.setZoomFactor(+process.env.TEAMX_ZOOM));
  if (process.env.TEAMX_SHOT) selfShot();
}

// Developer check: TEAMX_SHOT=<folder> saves a screenshot of every view and quits.
// TEAMX_RUN=<goal> also runs the team once for Datix AI first and prints the result.
function selfShot() {
  const wc = win.webContents;
  wc.on('console-message', e => { if (e.level === 'error') console.log('[renderer]', e.message); });
  wc.once('did-finish-load', async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    await wait(2600);
    if (process.env.TEAMX_RUN) {
      const run = await engine.runCycle('datix', process.env.TEAMX_RUN);
      console.log('RUN', JSON.stringify(run, null, 1).slice(0, 3000));
      console.log('GATEWAY STATS', JSON.stringify(llm.stats));
      const d = db.get('datix');
      console.log('NEW DRAFTS', JSON.stringify(d.approvals.filter(a => !a.demo).map(a => ({ kind: a.kind, platform: a.platform, status: a.status, review: a.review, text: a.text.slice(0, 300) })), null, 1));
      await wait(800);
    }
    if (process.env.TEAMX_SCOUT) {
      await knowledge.index([COMPANY_DOCS()]).catch(e => console.log('index', e.message));
      const run = await engine.runTask('datix', 'scout', scoutGoal('datix', store.settings.keywords.datix));
      console.log('SCOUT', JSON.stringify(run, null, 1).slice(0, 2500));
      const p = await engine.draftProposal('datix', { platform: 'Upwork', url: '', text: process.env.TEAMX_SCOUT });
      console.log('PROPOSAL', p.status, p.review, '\n', p.text);
    }
    for (const v of (process.env.TEAMX_VIEWS || 'home,prospects,proposals,chief,approvals,calendar,leads,inbox,knowledge,audit,settings').split(',')) {
      await wc.executeJavaScript(`window.__teamx.go('${v}')`);
      await wait(600);
      fs.writeFileSync(path.join(process.env.TEAMX_SHOT, v + '.png'), (await wc.capturePage()).toPNG());
    }
    app.quit();
  });
}

// One TeamX at a time: opening it again brings the existing window to the front.
if (!process.env.TEAMX_SHOT && !process.env.TEAMX_GATEWAY_SETUP && !app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
app.whenReady().then(async () => {
  loadStore();
  if (process.env.TEAMX_GATEWAY_SETUP) {
    const k = String(await Promise.resolve(clipboard.readText()) || '').trim();
    if (!/^\S{16,}$/.test(k)) { console.log('SETUP: no key on the clipboard'); return app.quit(); }
    store.settings.gateway = { ...store.settings.gateway, enabled: true, url: 'http://localhost:20128/v1', modelPrefix: 'ollama/', keyEnc: safeStorage.encryptString(k).toString('base64') };
    saveStore(); clipboard.clear();
    console.log('SETUP: key saved encrypted, clipboard cleared, gateway on');
    return app.quit();
  }
  startEngine(); createWindow();
});
app.on('window-all-closed', () => app.quit());
