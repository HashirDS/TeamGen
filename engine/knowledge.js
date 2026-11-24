// Archivist knowledge index: reads allowed folders (never writes to them) and stores embeddings locally.
'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.venv', 'venv', '__pycache__', 'out', 'tex-cache']);
const EXTS = new Set(['.md', '.txt', '.html', '.htm', '.tex', '.csv', '.json', '.py', '.js', '.ts', '.tsx', '.bib', '.yml', '.yaml', '.xml', '.ini', '.cfg']);
const MAX_SIZE = 300 * 1024, MAX_FILES = 1500, CHUNK = 1000, OVERLAP = 150, BATCH = 32;

const toB64 = v => Buffer.from(new Float32Array(v).buffer).toString('base64');
const fromB64 = s => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };

function chunkText(text, name) {
  const out = [];
  for (let i = 0; i < text.length; i += CHUNK - OVERLAP) {
    const c = text.slice(i, i + CHUNK).trim();
    if (c.length >= 80) out.push('[' + name + '] ' + c);
    if (i + CHUNK >= text.length) break;
  }
  return out;
}
function cosine(a, b) {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? d / Math.sqrt(na * nb) : 0;
}

class Knowledge {
  constructor(file, embedFn) {
    this.file = file; this.embedFn = embedFn; this.data = { chunks: [], files: {} };
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      this.data = { files: raw.files || {}, chunks: (raw.chunks || []).map(c => ({ ...c, vec: fromB64(c.vec) })) };
    } catch { /* no index yet */ }
  }

  async walk(dir, list) {
    let entries;
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (list.length >= MAX_FILES) return;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) await this.walk(full, list); }
      else if (e.isFile() && EXTS.has(path.extname(e.name).toLowerCase())) {
        try { const st = await fsp.stat(full); if (st.size <= MAX_SIZE) list.push({ file: full, mtime: st.mtimeMs }); } catch {}
      }
    }
  }

  async index(folders, onProgress) {
    const list = [];
    for (const f of folders) await this.walk(f, list);
    const keep = [], fresh = [], files = {};
    for (const { file, mtime } of list) {
      files[file] = mtime;
      if (this.data.files[file] === mtime) { keep.push(...this.data.chunks.filter(c => c.file === file)); continue; }
      try {
        let text = await fsp.readFile(file, 'utf8');
        if (/\.html?$/i.test(file)) text = text.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');
        text = text.replace(/\s+/g, ' ');
        for (const t of chunkText(text, path.basename(file))) fresh.push({ file, text: t, vec: null });
      } catch { delete files[file]; }
    }
    for (let i = 0; i < fresh.length; i += BATCH) {
      const batch = fresh.slice(i, i + BATCH);
      const vecs = await this.embedFn(batch.map(c => c.text));
      batch.forEach((c, j) => { c.vec = Float32Array.from(vecs[j] || []); });
      if (onProgress) onProgress({ done: Math.min(i + BATCH, fresh.length), total: fresh.length });
    }
    this.data = { files, chunks: [...keep, ...fresh.filter(c => c.vec && c.vec.length)] };
    await fsp.mkdir(path.dirname(this.file), { recursive: true });
    await fsp.writeFile(this.file + '.tmp', JSON.stringify({ files, chunks: this.data.chunks.map(c => ({ file: c.file, text: c.text, vec: toB64(c.vec) })) }));
    await fsp.rename(this.file + '.tmp', this.file);
    return { files: Object.keys(files).length, chunks: this.data.chunks.length, newChunks: fresh.length };
  }

  async search(query, k = 4) {
    if (!this.data.chunks.length) return [];
    const [q] = await this.embedFn([query]);
    return this.data.chunks.map(c => ({ file: c.file, text: c.text, score: Math.round(cosine(q, c.vec) * 1000) / 1000 }))
      .sort((a, b) => b.score - a.score).slice(0, k);
  }

  stats() { return { files: Object.keys(this.data.files).length, chunks: this.data.chunks.length }; }
}

module.exports = { Knowledge, chunkText };
