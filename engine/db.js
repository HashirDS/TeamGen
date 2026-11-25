// Per-company data store: one JSON file per workspace, written atomically after every change.
'use strict';
const fs = require('fs');
const path = require('path');

const EMPTY = () => ({ leads: [], approvals: [], posts: [], inbox: [], activity: [], tasks: [], memory: [], runs: [], prospects: [] });

class DB {
  constructor(dir) { this.dir = dir; this.cache = {}; fs.mkdirSync(dir, { recursive: true }); }
  file(ws) { return path.join(this.dir, ws + '.json'); }
  get(ws) {
    if (!this.cache[ws]) {
      try { this.cache[ws] = { ...EMPTY(), ...JSON.parse(fs.readFileSync(this.file(ws), 'utf8')) }; }
      catch { this.cache[ws] = EMPTY(); }
    }
    return this.cache[ws];
  }
  save(ws) {
    const f = this.file(ws);
    fs.writeFileSync(f + '.tmp', JSON.stringify(this.get(ws), null, 1));
    fs.renameSync(f + '.tmp', f);
  }
  // Apply a change and save in one step.
  update(ws, fn) { const d = this.get(ws); const r = fn(d); this.save(ws); return r; }
  id(prefix) { return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  // First run: fill a workspace with demo items (marked demo) so the screens are not empty.
  seed(ws, demo) {
    const d = this.get(ws);
    if (d.seeded) return;
    for (const k of ['leads', 'approvals', 'posts', 'inbox', 'activity']) {
      d[k] = (demo[k] || []).filter(x => x.ws === ws).map(x => ({ ...x, demo: true, status: x.status || (k === 'approvals' ? 'Pending' : x.status) }));
    }
    d.seeded = true;
    this.save(ws);
  }
  clearDemo(ws) {
    this.update(ws, d => { for (const k of ['leads', 'approvals', 'posts', 'inbox', 'activity']) d[k] = d[k].filter(x => !x.demo); });
  }
}

module.exports = { DB };
