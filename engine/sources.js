// Public prospect sources with official, free access. Each source is cached and rate limited
// to respect its terms (Remotive asks for at most 4 calls a day; job boards ask for credit and a link back).
'use strict';
const dns = require('dns').promises;
const net = require('net');

const UA = 'TeamX/0.3 (local business research tool; contact via datixai.com)';
const SOURCES = {
  hn: { name: 'Hacker News', credit: 'via Hacker News', minGapMs: 15 * 60e3 },
  remotive: { name: 'Remotive', credit: 'via Remotive (remotive.com)', minGapMs: 6 * 3600e3 },
  remoteok: { name: 'Remote OK', credit: 'via Remote OK (remoteok.com)', minGapMs: 6 * 3600e3 },
  arbeitnow: { name: 'Arbeitnow', credit: 'via Arbeitnow (arbeitnow.com)', minGapMs: 6 * 3600e3 }
};
const cache = {}; // key -> { at, data }

const strip = html => String(html || '')
  .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, ' ')
  .replace(/<br\s*\/?>|<\/p>|<\/li>|<\/h\d>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();

async function getJson(url, timeoutMs = 45000) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error(`${new URL(url).hostname} answered ${r.status}`);
  return r.json();
}

// Fetch a whole feed at most once per source gap (job boards return everything; we filter locally).
async function feed(source, url) {
  const c = cache[source];
  if (c && Date.now() - c.at < SOURCES[source].minGapMs) return c.data;
  const data = await getJson(url);
  cache[source] = { at: Date.now(), data };
  return data;
}

const STOP = new Set(['and', 'the', 'for', 'with', 'developer', 'engineer', 'senior', 'junior', 'remote']);
const words = q => String(q || '').toLowerCase().split(/[^a-z0-9+#.]+/).filter(w => w.length > 1 && !STOP.has(w));
// Relevance score: the phrase or its words in the title count most, then tags, then the description.
const esc = k => k.replace(/[.*+?^${}()|[]\]/g, '\function relevance(x, q) {');
const has = (str, k) => new RegExp('(^|[^a-z0-9])' + esc(k) + '($|[^a-z0-9])').test(str);
function relevance(x, q) {
  const w = words(q), title = (x.title || '').toLowerCase(), tags = (x.tags || '').toLowerCase(), text = (x.text || '').toLowerCase();
  const phrase = String(q || '').toLowerCase().trim();
  let s = phrase && (has(title, phrase) ? 6 : has(text, phrase) ? 2 : 0);
  if (!w.some(k => has(title, k) || has(tags, k))) return 0; // must be about it, not just mention it
  for (const k of w) s += (has(title, k) ? 3 : 0) + (has(tags, k) ? 2 : 0) + (has(text, k) ? 1 : 0);
  return s;
}

async function search(source, query, limit = 10) {
  const q = String(query || '').slice(0, 120);
  let out = [];
  if (source === 'hn') {
    const key = 'hn:' + q;
    if (!cache[key] || Date.now() - cache[key].at > SOURCES.hn.minGapMs) {
      const since = Math.floor(Date.now() / 1000) - 45 * 86400;
      cache[key] = { at: Date.now(), data: await getJson(`https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&tags=comment&numericFilters=created_at_i>${since}&hitsPerPage=100`) };
    }
    // Only the monthly threads where companies say what they need: "Who is hiring" and "Seeking freelancer" posts.
    out = (cache[key].data.hits || []).filter(h => {
      const st = h.story_title || '', body = strip(h.comment_text || '');
      if (/who is hiring/i.test(st)) return true;
      if (/seeking freelancer/i.test(st)) return /^\s*seeking freelancer/i.test(body);
      return false;
    }).map(h => {
      const body = strip(h.comment_text || '');
      const first = body.split('\n')[0].slice(0, 140);
      return { source, extId: 'hn' + h.objectID, url: `https://news.ycombinator.com/item?id=${h.objectID}`,
        title: first, org: (first.split('|')[0] || '').replace(/^seeking freelancer\s*[:|-]?\s*/i, '').trim().slice(0, 60) || 'HN poster',
        text: body.slice(0, 1500), at: h.created_at, kind: /seeking freelancer/i.test(h.story_title || '') ? 'freelance' : 'hiring' };
    });
  } else if (source === 'remotive') {
    const j = await feed('remotive', 'https://remotive.com/api/remote-jobs?limit=300');
    out = (j.jobs || []).map(x => ({ source, extId: 'rv' + x.id, url: x.url, title: x.title, org: x.company_name, text: strip(x.description).slice(0, 1500), at: x.publication_date, tags: (x.tags || []).join(', ') }));
  } else if (source === 'remoteok') {
    const j = await feed('remoteok', 'https://remoteok.com/api');
    out = (Array.isArray(j) ? j.slice(1) : []).map(x => ({ source, extId: 'ro' + x.id, url: x.url, title: x.position, org: x.company, text: strip(x.description).slice(0, 1500), at: x.date, tags: (x.tags || []).join(', ') }));
  } else if (source === 'arbeitnow') {
    const j = await feed('arbeitnow', 'https://www.arbeitnow.com/api/job-board-api');
    out = (j.data || []).map(x => ({ source, extId: 'an' + x.slug, url: x.url, title: x.title, org: x.company_name, text: strip(x.description).slice(0, 1500), at: x.created_at ? new Date(x.created_at * 1000).toISOString() : '', tags: (x.tags || []).join(', ') }));
  } else throw new Error('Unknown source. Use hn, remotive, remoteok or arbeitnow.');
  if (source !== 'hn') out = out.map(x => ({ ...x, rel: relevance(x, q) })).filter(x => x.rel >= 3).sort((a, b) => b.rel - a.rel);
  return out.slice(0, limit).map(({ rel, ...x }) => ({ ...x, credit: SOURCES[source].credit }));
}

/* ---------- reading public websites safely ---------- */
function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const v = ip.toLowerCase();
  return v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('::ffff:127.') || v.startsWith('::ffff:10.') || v.startsWith('::ffff:192.168.');
}
async function assertPublic(u) {
  if (!/^https?:$/.test(u.protocol)) throw new Error('Only http and https links');
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(u.hostname)) throw new Error('Local addresses are not allowed');
  const addrs = await dns.lookup(u.hostname, { all: true });
  if (addrs.some(a => privateIp(a.address))) throw new Error('Private network addresses are not allowed');
}
// Minimal robots.txt check for the "*" group.
async function robotsAllows(u) {
  try {
    const r = await fetch(`${u.protocol}//${u.host}/robots.txt`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return true;
    let applies = false; const dis = [], allow = [];
    for (const raw of (await r.text()).split('\n')) {
      const line = raw.split('#')[0].trim(); const i = line.indexOf(':'); if (i < 0) continue;
      const k = line.slice(0, i).trim().toLowerCase(), v = line.slice(i + 1).trim();
      if (k === 'user-agent') applies = v === '*';
      else if (applies && k === 'disallow' && v) dis.push(v);
      else if (applies && k === 'allow' && v) allow.push(v);
    }
    const p = u.pathname || '/';
    const longest = list => Math.max(-1, ...list.filter(x => p.startsWith(x.replace(/\*.*$/, ''))).map(x => x.length));
    return longest(allow) >= longest(dis);
  } catch { return true; }
}
async function readWebsite(url) {
  let u;
  try { u = new URL(/^https?:\/\//i.test(url) ? url : 'https://' + url); } catch { throw new Error('Not a valid link'); }
  await assertPublic(u);
  if (!(await robotsAllows(u))) throw new Error('This site asks robots not to read that page (robots.txt)');
  const r = await fetch(u, { headers: { 'User-Agent': UA, Accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
  await assertPublic(new URL(r.url));
  if (!r.ok) throw new Error(`Site answered ${r.status}`);
  const html = (await r.text()).slice(0, 1_000_000);
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
  const desc = (html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)/i) || [])[1] || '';
  return { url: r.url, title: strip(title).slice(0, 150), description: strip(desc).slice(0, 300), text: strip(html).slice(0, 4000) };
}

module.exports = { search, readWebsite, SOURCES, strip, privateIp, robotsAllows };
