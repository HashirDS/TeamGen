// TeamX main process. Developed by Datix AI (datixai.com).
'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');

const APP_DIR = __dirname;
if (process.env.TEAMX_USERDATA) app.setPath('userData', process.env.TEAMX_USERDATA);
const STORE_FILE = () => path.join(app.getPath('userData'), 'teamx-store.json');

const DEFAULTS = {
  settings: {
    ollamaUrl: 'http://127.0.0.1:11434',
    theme: 'dark',
    models: {
      chief: 'gpt-oss:20b', archivist: 'qwen2.5-coder:14b', linkedin: 'gpt-oss:20b',
      facebook: 'gpt-oss:20b', social: 'gemma3:12b', leads: 'qwen2.5-coder:14b'
    },
    autonomy: { posts: 1, commentReplies: 1, dmReplies: 1, linkedinOutreach: 0 },
    folders: []
  },
  paused: false,
  workspace: 'datix'
};
let store = JSON.parse(JSON.stringify(DEFAULTS));
let win = null;
const streams = new Map(); // id -> AbortController

function loadStore() {
  try {
    const s = JSON.parse(fs.readFileSync(STORE_FILE(), 'utf8'));
    store = { ...DEFAULTS, ...s, settings: { ...DEFAULTS.settings, ...(s.settings || {}),
      models: { ...DEFAULTS.settings.models, ...((s.settings || {}).models || {}) },
      autonomy: { ...DEFAULTS.settings.autonomy, ...((s.settings || {}).autonomy || {}) } } };
  } catch { store = JSON.parse(JSON.stringify(DEFAULTS)); }
  // LinkedIn personal outreach is always Level 0 (LinkedIn forbids automation of profiles).
  store.settings.autonomy.linkedinOutreach = 0;
}
function saveStore() {
  fs.mkdirSync(path.dirname(STORE_FILE()), { recursive: true });
  fs.writeFileSync(STORE_FILE(), JSON.stringify(store, null, 2));
}

const handle = (ch, fn) => ipcMain.handle(ch, async (_e, ...a) => {
  try { return { ok: true, data: await fn(...a) }; } catch (err) { return { ok: false, error: err.message }; }
});

handle('store:get', () => store);
handle('store:set', patch => {
  store = { ...store, ...patch, settings: { ...store.settings, ...((patch && patch.settings) || {}) } };
  store.settings.autonomy.linkedinOutreach = 0;
  saveStore();
  if (patch && 'paused' in patch) for (const c of streams.values()) c.abort();
  return store;
});

handle('ollama:status', async () => {
  const r = await fetch(store.settings.ollamaUrl + '/api/tags', { signal: AbortSignal.timeout(4000) });
  if (!r.ok) throw new Error('Ollama answered ' + r.status);
  const j = await r.json();
  return (j.models || []).map(m => m.name).filter(n => !/embed/i.test(n)).sort();
});

// Streams a local model reply chunk by chunk to the window.
handle('ai:chat', async ({ id, model, messages }) => {
  if (store.paused) throw new Error('All agents are stopped. Press Resume to continue.');
  const ctrl = new AbortController();
  streams.set(id, ctrl);
  let full = '';
  try {
    const r = await fetch(store.settings.ollamaUrl + '/api/chat', {
      method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, stream: true, keep_alive: '5m' })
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
        const j = JSON.parse(line);
        const t = (j.message && j.message.content) || '';
        if (t) { full += t; win && win.webContents.send('ai:chunk', { id, text: t }); }
      }
    }
  } catch (err) {
    if (err.name !== 'AbortError') throw err;
  } finally { streams.delete(id); }
  return full;
});
handle('ai:stop', id => { const c = streams.get(id); if (c) c.abort(); return true; });

handle('folder:pick', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
handle('open:external', url => { if (/^https:\/\//.test(url)) shell.openExternal(url); return true; });

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1100, minHeight: 640,
    title: 'TeamX', backgroundColor: '#0b1020', show: false, autoHideMenuBar: true,
    icon: path.join(APP_DIR, 'build', 'icon.png'),
    webPreferences: { preload: path.join(APP_DIR, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.loadFile(path.join(APP_DIR, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  if (process.env.TEAMX_SHOT) selfShot();
}

// Developer check: TEAMX_SHOT=<folder> saves a screenshot of every view and quits.
function selfShot() {
  const wc = win.webContents;
  wc.on('console-message', (_e, level, msg) => { if (level >= 2) console.log('[renderer]', msg); });
  wc.once('did-finish-load', async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    await wait(2600);
    if (process.env.TEAMX_AITEST) {
      await wc.executeJavaScript(`window.__teamx.go('chief'); window.__teamx.send(${JSON.stringify(process.env.TEAMX_AITEST)})`);
      console.log('AI reply:', String(await wc.executeJavaScript('window.__teamx.lastReply()')).slice(0, 600));
    }
    for (const v of ['home', 'chief', 'approvals', 'calendar', 'leads', 'inbox', 'knowledge', 'settings']) {
      await wc.executeJavaScript(`window.__teamx.go('${v}')`);
      await wait(500);
      fs.writeFileSync(path.join(process.env.TEAMX_SHOT, v + '.png'), (await wc.capturePage()).toPNG());
    }
    app.quit();
  });
}

app.whenReady().then(() => { loadStore(); createWindow(); });
app.on('window-all-closed', () => app.quit());
