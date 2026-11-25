// Append-only, hash-chained audit log (idea from ESAA: Event Sourcing for Autonomous Agents).
// Every agent intention, tool call, draft, review and human decision is one line in <ws>.jsonl.
// Each line carries the hash of the previous line, so any edit or deletion breaks the chain and verify() finds it.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const sha = s => crypto.createHash('sha256').update(s).digest('hex');

class Audit {
  constructor(dir) { this.dir = dir; this.tail = {}; fs.mkdirSync(dir, { recursive: true }); }
  file(ws) { return path.join(this.dir, ws + '.jsonl'); }

  last(ws) {
    if (this.tail[ws]) return this.tail[ws];
    let prev = { seq: 0, hash: 'GENESIS' };
    try {
      const lines = fs.readFileSync(this.file(ws), 'utf8').trim().split('\n').filter(Boolean);
      if (lines.length) prev = JSON.parse(lines[lines.length - 1]);
    } catch {}
    return (this.tail[ws] = { seq: prev.seq, hash: prev.hash });
  }

  append(ws, actor, type, data) {
    const prev = this.last(ws);
    const body = { seq: prev.seq + 1, at: new Date().toISOString(), actor, type, data: data || {}, prev: prev.hash };
    const entry = { ...body, hash: sha(JSON.stringify(body)) };
    fs.appendFileSync(this.file(ws), JSON.stringify(entry) + '\n');
    this.tail[ws] = { seq: entry.seq, hash: entry.hash };
    return entry;
  }

  read(ws, limit = 200) {
    try { return fs.readFileSync(this.file(ws), 'utf8').trim().split('\n').filter(Boolean).slice(-limit).map(l => JSON.parse(l)).reverse(); }
    catch { return []; }
  }

  // Recompute the whole chain. Returns { ok, count, brokenAt, reason }.
  verify(ws) {
    let lines;
    try { lines = fs.readFileSync(this.file(ws), 'utf8').trim().split('\n').filter(Boolean); } catch { return { ok: true, count: 0 }; }
    let prev = 'GENESIS';
    for (let i = 0; i < lines.length; i++) {
      let e;
      try { e = JSON.parse(lines[i]); } catch { return { ok: false, count: lines.length, brokenAt: i + 1, reason: 'Unreadable line' }; }
      const { hash, ...body } = e;
      if (e.prev !== prev) return { ok: false, count: lines.length, brokenAt: e.seq || i + 1, reason: 'A line before this one was changed or removed' };
      if (sha(JSON.stringify(body)) !== hash) return { ok: false, count: lines.length, brokenAt: e.seq || i + 1, reason: 'This line was changed' };
      if (e.seq !== i + 1) return { ok: false, count: lines.length, brokenAt: e.seq, reason: 'Line numbers are out of order' };
      prev = hash;
    }
    return { ok: true, count: lines.length };
  }
}

module.exports = { Audit };
