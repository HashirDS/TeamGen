// Contact importer: reads any CSV, TSV, Excel (.xlsx) or JSON file from a scraper, works out which column is
// what, cleans phones and emails, fills gaps, merges duplicates, scores every contact and writes a first message.
// Plain code only: no model calls, so thousands of rows cost no GPU time.
// Message pitches adapted from datixai/datix-lead-hunter (MIT, our own).
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const dns = require('dns').promises;

/* =================== reading files =================== */

function decodeText(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.slice(2).toString('utf16le');
  if (buf[0] === 0xfe && buf[1] === 0xff) { const b = Buffer.from(buf.slice(2)); b.swap16(); return b.toString('utf16le'); }
  let s = buf.toString('utf8');
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  return s;
}

// CSV or TSV with any of , ; tab | as separator; quoted fields, doubled quotes and line breaks inside quotes.
function parseDelimited(text) {
  const sample = text.slice(0, 20000);
  let best = ',', bestScore = -1;
  for (const d of [',', ';', '\t', '|']) {
    const counts = sample.split(/\r?\n/).slice(0, 20).filter(Boolean).map(l => splitLine(l, d).length);
    if (!counts.length) continue;
    const common = counts.sort((a, b) => counts.filter(x => x === b).length - counts.filter(x => x === a).length)[0];
    const score = common > 1 ? common * counts.filter(c => c === common).length : 0;
    if (score > bestScore) { bestScore = score; best = d; }
  }
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"' && cell === '') q = true;
    else if (c === best) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(v => String(v).trim() !== ''));
}
function splitLine(line, d) { // quick split for separator detection only
  const out = []; let cell = '', q = false;
  for (const c of line) { if (c === '"') q = !q; else if (c === d && !q) { out.push(cell); cell = ''; } else cell += c; }
  out.push(cell); return out;
}

// Minimal .xlsx reader: a zip of XML files. Reads the first sheet with shared and inline strings.
function readZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('This Excel file is damaged or not an .xlsx file');
  const count = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16);
  const files = {};
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20);
    const nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nl).toString('utf8');
    files[name] = () => {
      const lnl = buf.readUInt16LE(off + 26), lel = buf.readUInt16LE(off + 28);
      const data = buf.slice(off + 30 + lnl + lel, off + 30 + lnl + lel + size);
      return (method === 8 ? zlib.inflateRawSync(data) : data).toString('utf8');
    };
    p += 46 + nl + el + cl;
  }
  return files;
}
const unxml = s => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&');
const textOf = xml => [...String(xml).matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => unxml(m[1])).join('');
function colIndex(ref) { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; }
function parseXlsx(buf) {
  const z = readZip(buf);
  const shared = z['xl/sharedStrings.xml'] ? [...z['xl/sharedStrings.xml']().matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => textOf(m[1])) : [];
  let sheet = 'xl/worksheets/sheet1.xml';
  try {
    const rid = (z['xl/workbook.xml']().match(/<sheet\b[^>]*r:id="([^"]+)"/) || [])[1];
    const target = rid && (z['xl/_rels/workbook.xml.rels']().match(new RegExp('<Relationship[^>]*Id="' + rid + '"[^>]*Target="([^"]+)"')) || [])[1];
    if (target) sheet = 'xl/' + target.replace(/^\/?xl\//, '').replace(/^\//, '');
  } catch {}
  if (!z[sheet]) sheet = Object.keys(z).find(k => /^xl\/worksheets\/.*\.xml$/.test(k));
  if (!sheet) throw new Error('No sheet found in this Excel file');
  const rows = [];
  for (const rm of z[sheet]().matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1], inner = cm[2] || '';
      const ref = (attrs.match(/\br="([A-Z]+\d+)"/) || [])[1];
      const t = (attrs.match(/\bt="([^"]+)"/) || [])[1];
      const v = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      let val = '';
      if (t === 's') val = shared[+v] || '';
      else if (t === 'inlineStr') val = textOf(inner);
      else if (v != null) val = unxml(v);
      // Long numbers (phones) can be stored as 9.23001234567E11: write them out in full.
      if (!t && /^\d+(\.\d+)?E\+?\d+$/i.test(val)) val = BigInt(Math.round(Number(val))).toString();
      row[ref ? colIndex(ref) : row.length] = val;
    }
    rows.push(Array.from(row, v => v == null ? '' : v));
  }
  return rows.filter(r => r.some(v => String(v).trim() !== ''));
}

function parseJson(text) {
  let j = JSON.parse(text);
  if (!Array.isArray(j)) j = (Object.values(j).find(Array.isArray)) || [j];
  const keys = [...new Set(j.flatMap(o => o && typeof o === 'object' ? Object.keys(o) : []))];
  return [keys, ...j.map(o => keys.map(k => { const v = o && o[k]; return v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); }))];
}

// Returns { headers, rows } with a header row (made up when the file has none).
function readTable(buf, name) {
  const ext = path.extname(name || '').toLowerCase();
  let rows;
  if (ext === '.xlsx' || (buf[0] === 0x50 && buf[1] === 0x4b)) rows = parseXlsx(buf);
  else if (ext === '.xls') throw new Error('Old .xls files are not supported. Open it in Excel and save as .xlsx or .csv');
  else {
    const text = decodeText(buf);
    rows = ext === '.json' || /^\s*[[{]/.test(text) ? parseJson(text) : parseDelimited(text);
  }
  if (!rows.length) throw new Error('The file is empty');
  const width = Math.max(...rows.slice(0, 200).map(r => r.length));
  const first = rows[0].map(v => String(v).trim());
  const looksLikeData = v => EMAIL.test(v) || /^\+?[\d\s()-]{7,}$/.test(v) || /^(https?:\/\/|www\.)/i.test(v);
  const isHeader = first.filter(Boolean).length >= Math.min(2, width) && !first.some(looksLikeData);
  const headers = isHeader ? Array.from({ length: width }, (_, i) => first[i] || 'Column ' + (i + 1)) : Array.from({ length: width }, (_, i) => 'Column ' + (i + 1));
  return { headers, rows: (isHeader ? rows.slice(1) : rows).map(r => Array.from({ length: width }, (_, i) => String(r[i] == null ? '' : r[i]).trim())) };
}

/* =================== which column is what =================== */

const FIELDS = ['name', 'person', 'phone', 'whatsapp', 'email', 'website', 'city', 'address', 'category', 'rating', 'reviews', 'country', 'notes'];
const MULTI = new Set(['phone', 'whatsapp', 'email']);
const HEADER_WORDS = {
  name: /^(business|company|shop|store|firm|organi[sz]ation|brand|title|place|listing|business ?name|company ?name|name of business|نام)/i,
  person: /(owner|contact ?person|contact ?name|person|full ?name|first ?name|manager|ceo|founder|^name$)/i,
  whatsapp: /(whats ?app|wa ?number|wa$)/i,
  phone: /(phone|mobile|cell|tel|contact ?(no|number|#)|number|fon|فون|موبائل)/i,
  email: /(e-?mail|mail)/i,
  website: /(web ?site|url|link|domain|^web$|homepage)/i,
  city: /(city|town|district|tehsil|شہر)/i,
  address: /(address|street|location|area|pata|پتہ)/i,
  category: /(category|type|industry|niche|sector|business ?type|kind)/i,
  rating: /(rating|stars?|score)/i,
  reviews: /(reviews?|ratings? ?count|no\.? of reviews|review ?count)/i,
  country: /(country|nation)/i,
  notes: /(note|comment|description|about|remarks?)/i
};
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/;
const URL_RE = /^(https?:\/\/|www\.)\S+|^[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|pk|net|org|io|co|ai|biz|info|uk|us|de|ae|sa)(\/\S*)?$/i;

// Looks at headers AND values. Returns { mapping: { field: index or [indexes] }, confidence: { field: 0..1 } }.
function detectColumns(headers, rows) {
  const sample = rows.slice(0, 300);
  const stat = headers.map((h, i) => {
    const vals = sample.map(r => r[i]).filter(v => v !== '');
    const n = vals.length || 1;
    const frac = re => vals.filter(v => re.test(v)).length / n;
    return {
      filled: vals.length / (sample.length || 1),
      email: frac(EMAIL), url: frac(URL_RE),
      phone: vals.filter(v => { const d = v.replace(/\D/g, ''); return d.length >= 7 && d.length <= 15 && /^[\d\s+()./,;-]+$/.test(v); }).length / n,
      rating: frac(/^[0-5](\.\d)?$/), int: frac(/^\d{1,6}$/),
      text: frac(/[A-Za-z؀-ۿ]{3,}/), avgLen: vals.reduce((a, v) => a + v.length, 0) / n
    };
  });
  const scores = {}; // field -> [score per column]
  for (const f of FIELDS) scores[f] = headers.map((h, i) => {
    const s = stat[i]; let sc = HEADER_WORDS[f].test(h) ? 2 : 0;
    if (f === 'email') sc += s.email * 3;
    // A column is "WhatsApp" only when its header says so; any phone column still gives WhatsApp for mobiles.
    else if (f === 'whatsapp') sc = sc ? sc + s.phone * 2.5 - s.email * 2 : -1;
    else if (f === 'phone') sc += s.phone * 2.5 - s.email * 2;
    else if (f === 'website') sc += s.url * 3 - s.email * 2;
    else if (f === 'rating') sc += s.rating > .8 && /rat|star/i.test(h) ? 1 : 0;
    else if (f === 'reviews') sc += s.int > .8 && /review/i.test(h) ? 1 : 0;
    else if (['name', 'person', 'city', 'address', 'category', 'notes', 'country'].includes(f)) sc += s.text * (sc ? .5 : 0) - s.email - s.phone - s.url;
    return s.filled < .02 ? -1 : sc;
  });
  // whatsapp beats phone for its own column; person never takes a column that is clearly the business name
  const mapping = {}, confidence = {}, used = new Set();
  const order = ['email', 'whatsapp', 'website', 'phone', 'name', 'person', 'category', 'city', 'address', 'rating', 'reviews', 'country', 'notes'];
  for (const f of order) {
    const ranked = scores[f].map((s, i) => [s, i]).filter(([s, i]) => s >= 1 && !used.has(i)).sort((a, b) => b[0] - a[0]);
    if (!ranked.length) continue;
    if (MULTI.has(f)) {
      const top = ranked[0][0], take = ranked.filter(([s]) => s >= Math.max(1, top - .6)).map(([, i]) => i);
      take.forEach(i => used.add(i)); mapping[f] = take; confidence[f] = Math.min(1, top / 3);
    } else { const [s, i] = ranked[0]; used.add(i); mapping[f] = i; confidence[f] = Math.min(1, s / 3); }
  }
  // No header said "business" or "name": the longest text column that is not an address becomes the name.
  if (mapping.name == null) {
    const cand = headers.map((h, i) => [stat[i].text - stat[i].email - stat[i].phone - stat[i].url - (stat[i].avgLen > 60 ? .5 : 0), i]).filter(([s, i]) => s > .6 && !used.has(i)).sort((a, b) => b[0] - a[0])[0];
    if (cand) { mapping.name = cand[1]; confidence.name = .4; used.add(cand[1]); }
  }
  return { mapping, confidence };
}

/* =================== cleaning =================== */

const COUNTRY_CODES = { pakistan: '92', pk: '92', india: '91', 'united states': '1', usa: '1', us: '1', uk: '44', 'united kingdom': '44', uae: '971', 'saudi arabia': '966', canada: '1', australia: '61', germany: '49' };
// Phone numbers to international form. Pakistan (default) also tells mobile (WhatsApp) from landline.
function normalizePhone(raw, cc = '92') {
  const out = [];
  for (let part of String(raw || '').split(/[,;/|\n]|\bor\b|\band\b/i)) {
    part = part.replace(/(ext|x|extension)\.?\s*\d+$/i, '').trim();
    if (!part) continue;
    let d = part.replace(/[^\d+]/g, '');
    if (!d) continue;
    if (d.startsWith('+')) d = d.slice(1);
    else if (d.startsWith('00')) d = d.slice(2);
    else if (cc === '92' && /^03\d{9}$/.test(d)) d = '92' + d.slice(1);
    else if (cc === '92' && /^3\d{9}$/.test(d)) d = '92' + d;
    else if (d.startsWith('0')) d = cc + d.slice(1);
    else if (!d.startsWith(cc) && d.length <= 10) d = cc + d;
    d = d.replace(/\D/g, '');
    if (d.length < 8 || d.length > 15 || /^(\d)\1+$/.test(d)) continue;
    const mobile = d.startsWith('92') ? /^923\d{9}$/.test(d) : null; // null: other countries, unknown
    const pretty = d.startsWith('92') && d.length === 12 ? `+92 ${d.slice(2, 5)} ${d.slice(5)}` : '+' + d;
    out.push({ e164: '+' + d, digits: d, mobile, pretty });
  }
  return out;
}

const FREE_MAIL = new Set(['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'live.com', 'icloud.com', 'aol.com', 'ymail.com', 'msn.com', 'proton.me', 'protonmail.com', 'yandex.com', 'gmx.com', 'mail.com']);
const DISPOSABLE = new Set(['mailinator.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org', 'yopmail.com', 'trashmail.com', 'getnada.com', 'sharklasers.com', 'dispostable.com', 'maildrop.cc', 'throwawaymail.com']);
const TYPOS = { 'gmial.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmaill.com': 'gmail.com',
  'yahooo.com': 'yahoo.com', 'yaho.com': 'yahoo.com', 'yahoo.con': 'yahoo.com', 'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'outlok.com': 'outlook.com', 'outlook.con': 'outlook.com' };
const ROLE = /^(info|contact|sales|admin|hello|support|office|enquiries|inquiries|mail|team|help|booking|bookings|reception)@/;
function normalizeEmails(raw) {
  const out = [];
  for (const m of String(raw || '').matchAll(new RegExp(EMAIL.source, 'g'))) {
    let e = m[0].toLowerCase().replace(/^mailto:/, '').replace(/[.,;]+$/, '');
    let [user, dom] = e.split('@');
    dom = TYPOS[dom] || dom.replace(/\.(con|cmo|comm|om)$/, '.com');
    e = user + '@' + dom;
    let status = 'ok';
    if (/(example|test|domain|email)\.(com|org)$|^(no-?reply|noreply|test|user|abc|xyz)@/.test(e) || /\.(png|jpe?g|gif|webp|svg)$/.test(e)) status = 'invalid';
    else if (DISPOSABLE.has(dom)) status = 'disposable';
    if (!out.some(x => x.email === e)) out.push({ email: e, domain: dom, status, role: ROLE.test(e), free: FREE_MAIL.has(dom) });
  }
  return out;
}

function siteOf(raw) {
  const v = String(raw || '').trim().split(/[\s,;]+/)[0];
  if (!v || !URL_RE.test(v)) return '';
  const u = /^https?:\/\//i.test(v) ? v : 'https://' + v.replace(/^\/+/, '');
  try { const h = new URL(u).hostname.toLowerCase(); return /(^|\.)(facebook|fb|instagram|wa|whatsapp|linkedin|twitter|x|tiktok|youtube|google|goo)\.(com|me|gl|be)$/.test(h) ? '' : u; } catch { return ''; }
}
const isSocial = raw => /(facebook|fb|instagram|wa\.me|whatsapp|linkedin|tiktok)\./i.test(String(raw || ''));
const titleCase = s => s.replace(/[-_.]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b\w/g, c => c.toUpperCase());
function nameFromDomain(dom) {
  const base = String(dom || '').replace(/^www\./, '').split('.')[0];
  return base && base.length > 2 ? titleCase(base) : '';
}
// "Dr. Ahmed Khan Clinic" -> "Ahmed"; only plain, personal-looking first names.
function firstName(person) {
  const w = String(person || '').replace(/^(mr|mrs|ms|miss|dr|engr|eng|prof|sir|madam|syed|sayed|haji|hafiz|mian|ch|chaudhry|rana|malik)\.?\s+/gi, '').trim().split(/\s+/)[0] || '';
  // Job titles and placeholders are not names: greet without a name instead.
  if (/^(principal|manager|owner|admin|administrator|director|ceo|cfo|staff|reception|receptionist|sir|madam|team|sales|info|contact|office|unknown|na|none|null)$/i.test(w)) return '';
  return /^[A-Za-z][a-z]{1,15}$/.test(w) ? w : '';
}

/* =================== business type and message =================== */

const GROUPS = [
  [['restaurant', 'cafe', 'bakery', 'sweet', 'food', 'pizza', 'burger', 'tea', 'dhaba', 'biryani', 'catering'], 'food', 'an online menu with WhatsApp ordering and a page that turns Google searches into orders'],
  [['hotel', 'guest house', 'guesthouse', 'resort', 'motel', 'lodge', 'hostel'], 'stay', 'a booking page with room photos and direct WhatsApp bookings, so guests do not need a middleman'],
  [['hospital', 'clinic', 'doctor', 'dentist', 'dental', 'medical', 'laboratory', 'lab', 'pharmacy', 'chemist', 'physio', 'veterinar', 'health'], 'health', 'online appointment booking and automatic WhatsApp reminders for patients'],
  [['school', 'college', 'academy', 'institute', 'university', 'tuition', 'coaching', 'education'], 'education', 'an admissions page, online forms and a simple portal for results and fee updates'],
  [['salon', 'barber', 'beauty', 'parlour', 'parlor', 'spa', 'gym', 'fitness'], 'care', 'online booking with WhatsApp reminders and a gallery of your work'],
  [['real estate', 'property', 'estate agent', 'builder', 'construction', 'architect', 'marble', 'building material', 'cement'], 'property', 'a listings website and a lead form that sends every enquiry straight to WhatsApp'],
  [['car', 'motor', 'auto', 'tyre', 'tire', 'workshop', 'mechanic', 'petrol', 'fuel', 'bike'], 'auto', 'a service booking page and WhatsApp updates when the vehicle is ready'],
  [['lawyer', 'advocate', 'law', 'accountant', 'tax', 'insurance', 'consult', 'bank', 'finance'], 'professional', 'a professional website with a contact form that brings in new clients'],
  [['travel', 'tour', 'transport', 'courier', 'cargo'], 'travel', 'a website with your packages and instant WhatsApp enquiries'],
  [['wedding', 'marquee', 'banquet', 'event', 'photograph', 'studio', 'printing', 'press', 'tailor', 'boutique'], 'services', 'a portfolio website and an easy booking form for new customers'],
  [['software', 'agency', 'startup', 'saas', 'tech', 'it ', 'marketing', 'digital'], 'tech', 'AI features such as a chatbot that answers from your own documents, or automation of repetitive work']
];
const DEFAULT_PITCH = 'an online catalogue with WhatsApp ordering, so nearby customers can find and buy from you online';
function groupOf(...texts) {
  const t = ' ' + texts.join(' ').toLowerCase() + ' ';
  for (const [words, group, pitch] of GROUPS) if (words.some(w => t.includes(w))) return { group, pitch };
  return { group: 'shop', pitch: DEFAULT_PITCH };
}

// A short, honest first message from facts we really have. Never invents anything.
function message(c, company, channel) {
  const { pitch } = groupOf(c.category, c.name);
  const hi = c.firstName ? `Assalam o Alaikum ${c.firstName}!` : 'Assalam o Alaikum!';
  const where = c.city ? ` in ${c.city}` : '';
  const known = c.name && c.name !== 'Unknown business';
  const praise = c.rating >= 4 && c.reviews >= 10 ? ` Your ${Number(c.rating).toFixed(1)} star rating from ${c.reviews} reviews shows customers trust you.` : '';
  const site = c.website ? `I saw your website, and we can add ${pitch} to it.` : `We can build ${known ? c.name : 'your business'} a website with ${pitch}.`;
  const sign = `${company.name} (${company.site})`;
  if (channel === 'email') {
    const subject = known ? `${c.name}: ${c.website ? 'an idea for your website' : 'a website for your customers'}` : 'An idea for your business';
    const body = `${hi}\n\nI came across ${known ? c.name : 'your business'}${where}.${praise} ${site}\n\nWould you like to see a few examples of our work? A short reply is enough.\n\nBest regards,\n${company.name}\n${company.site}${company.contact && company.contact.whatsapp ? '\nWhatsApp: ' + company.contact.whatsapp : ''}\n\nIf you prefer not to hear from us, reply "stop" and we will not email you again.`;
    return { subject, body };
  }
  return { body: `${hi} I came across ${known ? c.name : 'your business'}${where}.${praise} ${site} We are ${sign}. Can I send you a few examples of our work? If you are not interested, reply "no" and we will not message again.` };
}
const waLink = (c, company) => c.whatsapp ? `https://wa.me/${c.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(message(c, company, 'whatsapp').body)}` : '';
function mailLink(c, company) {
  if (!c.email) return '';
  const m = message(c, company, 'email');
  return `mailto:${c.email}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`;
}

/* =================== score =================== */

function score(c) {
  let s = 0; const why = [];
  if (c.whatsapp) { s += 30; why.push('WhatsApp number'); } else if (c.phone) { s += 12; why.push('phone (landline)'); }
  if (c.email && c.emailStatus === 'ok') { s += 20; why.push(c.emailRole ? 'business email' : 'email'); }
  if (c.mx === false) { s -= 15; why.push('email domain cannot receive mail'); }
  if (c.name && c.name !== 'Unknown business') { s += 10; } else why.push('no business name');
  if (!c.website) { s += 15; why.push('no website yet'); } else s += 5;
  if (c.group && c.group !== 'shop') { s += 10; why.push(c.group + ' business'); }
  if (c.rating >= 4 && c.reviews >= 20) { s += 10; why.push(`${c.rating} stars, ${c.reviews} reviews`); }
  else if (c.reviews >= 5) s += 5;
  if (c.firstName) s += 5;
  return { score: Math.max(0, Math.min(100, s)), why };
}

/* =================== turning rows into contacts =================== */

function pick(row, idx) { return Array.isArray(idx) ? idx.map(i => row[i]).filter(Boolean).join(', ') : idx == null ? '' : (row[idx] || ''); }
function buildContact(row, mapping, opts = {}) {
  let cc = String(opts.cc || '92').replace(/\D/g, '') || '92';
  const country = pick(row, mapping.country).toLowerCase();
  if (COUNTRY_CODES[country]) cc = COUNTRY_CODES[country];
  const waRaw = pick(row, mapping.whatsapp), phRaw = pick(row, mapping.phone);
  const waNums = normalizePhone(waRaw, cc), phNums = normalizePhone(phRaw, cc);
  // Emails can hide in any column (notes, website, address): collect from the email columns first, then the rest.
  const emails = normalizeEmails(pick(row, mapping.email));
  if (!emails.length) emails.push(...normalizeEmails(row.join(' ')));
  const good = emails.filter(e => e.status === 'ok');
  const em = good.find(e => !e.free) || good[0] || emails[0] || null;
  const websiteRaw = pick(row, mapping.website);
  const website = siteOf(websiteRaw) || siteOf(row.find(v => URL_RE.test(v) && !EMAIL.test(v)) || '');
  const person = pick(row, mapping.person);
  let name = pick(row, mapping.name);
  if (!name || name === person) name = nameFromDomain(website && new URL(website).hostname) || (em && !em.free ? nameFromDomain(em.domain) : '') || (person ? person : 'Unknown business');
  const all = [...waNums.map(p => ({ ...p, wa: true })), ...phNums];
  const mobile = all.find(p => p.wa) || all.find(p => p.mobile === true) || all.find(p => p.mobile === null);
  const landline = all.find(p => p !== mobile);
  const c = {
    name: name.slice(0, 120), person: person.slice(0, 80), firstName: firstName(person),
    whatsapp: mobile ? mobile.e164 : '', whatsappPretty: mobile ? mobile.pretty : '', whatsappSure: !!(mobile && (mobile.wa || mobile.mobile === true)),
    phone: landline ? landline.e164 : (mobile ? mobile.e164 : ''), phones: [...new Set(all.map(p => p.e164))],
    email: em && em.status === 'ok' ? em.email : '', emails: emails.map(e => e.email), emailStatus: em ? em.status : 'none', emailRole: !!(em && em.role),
    website, social: isSocial(websiteRaw) ? websiteRaw.slice(0, 200) : '',
    city: pick(row, mapping.city).slice(0, 60), address: pick(row, mapping.address).slice(0, 200), category: pick(row, mapping.category).slice(0, 80),
    rating: parseFloat(pick(row, mapping.rating)) || 0, reviews: parseInt(String(pick(row, mapping.reviews)).replace(/\D/g, ''), 10) || 0,
    notes: pick(row, mapping.notes).slice(0, 300)
  };
  c.group = groupOf(c.category, c.name).group;
  return c;
}
const keysOf = c => [...c.phones.map(p => 'p' + p), ...c.emails.map(e => 'e' + e)];

// Merge rows of the same business (same phone or email) and keep the most complete values.
function mergeInto(a, b) {
  for (const k of Object.keys(b)) {
    if (Array.isArray(b[k])) a[k] = [...new Set([...(a[k] || []), ...b[k]])];
    else if ((a[k] === '' || a[k] == null || a[k] === 0 || a[k] === 'Unknown business' || a[k] === 'none') && b[k]) a[k] = b[k];
  }
  return a;
}

// Main entry: rows -> contacts. existing: contacts this company already has; others: key set of the other company.
function importRows(headers, rows, mapping, { cc = '92', existing = [], othersKeys = new Set(), limit = 50000 } = {}) {
  const byKey = new Map(), fresh = [];
  let noContact = 0, merged = 0;
  for (const row of rows.slice(0, limit)) {
    const c = buildContact(row, mapping, { cc });
    const keys = keysOf(c);
    if (!keys.length) { noContact++; continue; }
    const hit = keys.map(k => byKey.get(k)).find(Boolean);
    if (hit) { mergeInto(hit, c); keysOf(hit).forEach(k => byKey.set(k, hit)); merged++; continue; }
    keys.forEach(k => byKey.set(k, c)); fresh.push(c);
  }
  const existingKeys = new Map(); for (const e of existing) for (const k of keysOf(e)) existingKeys.set(k, e);
  const added = [], updated = [], otherCompany = [];
  for (const c of fresh) {
    const keys = keysOf(c);
    if (keys.some(k => othersKeys.has(k))) { otherCompany.push(c); continue; }
    const old = keys.map(k => existingKeys.get(k)).find(Boolean);
    if (old) { mergeInto(old, c); Object.assign(old, score(old)); updated.push(old); continue; }
    Object.assign(c, score(c));
    added.push(c);
  }
  return { added, updated, stats: { rows: Math.min(rows.length, limit), added: added.length, updated: updated.length, mergedInFile: merged, noContact, otherCompany: otherCompany.length, whatsapp: added.filter(c => c.whatsapp).length, email: added.filter(c => c.email).length } };
}

// Optional: check that each email domain can receive mail (MX record). Network only, a few at a time.
async function checkMx(contacts, { concurrency = 8, timeoutMs = 4000 } = {}) {
  const domains = [...new Set(contacts.filter(c => c.email).map(c => c.email.split('@')[1]))];
  const ok = new Map(); let i = 0;
  const worker = async () => {
    while (i < domains.length) {
      const d = domains[i++];
      if (FREE_MAIL.has(d)) { ok.set(d, true); continue; }
      try { const r = await Promise.race([dns.resolveMx(d), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeoutMs))]); ok.set(d, r.length > 0); }
      catch (e) { ok.set(d, e.code === 'ENOTFOUND' || e.code === 'ENODATA' ? false : null); }
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  for (const c of contacts) if (c.email) { c.mx = ok.get(c.email.split('@')[1]); Object.assign(c, score(c)); }
  return { domains: domains.length, bad: [...ok.values()].filter(v => v === false).length };
}

/* =================== storage (one file per company, kept apart from the main data) =================== */

class ContactStore {
  constructor(dir) { this.dir = dir; this.cache = {}; fs.mkdirSync(dir, { recursive: true }); }
  file(ws) { return path.join(this.dir, ws + '.contacts.json'); }
  get(ws) {
    if (!this.cache[ws]) { try { this.cache[ws] = JSON.parse(fs.readFileSync(this.file(ws), 'utf8')); } catch { this.cache[ws] = { contacts: [], imports: [] }; } }
    return this.cache[ws];
  }
  save(ws) { const f = this.file(ws); fs.writeFileSync(f + '.tmp', JSON.stringify(this.get(ws))); fs.renameSync(f + '.tmp', f); }
  keys(ws) { const s = new Set(); for (const c of this.get(ws).contacts) keysOf(c).forEach(k => s.add(k)); return s; }
}

const STATUSES = ['New', 'Sent', 'Replied', 'Interested', 'Not interested', 'Opted out', 'Wrong number'];

module.exports = { readTable, parseDelimited, parseXlsx, detectColumns, normalizePhone, normalizeEmails, buildContact, importRows, checkMx, score, message, waLink, mailLink, groupOf, firstName, ContactStore, FIELDS, STATUSES, keysOf };
