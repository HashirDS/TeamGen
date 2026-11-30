// Hard rules the Chief applies in code to every draft before a model even reviews it.
'use strict';

const LIMITS = { LinkedIn: 1300, Facebook: 1500, Instagram: 2200, TikTok: 2200, Website: 2000 };
const REPLY_LIMIT = 700;
const ODD_HYPHENS = new RegExp('[' + String.fromCharCode(0x2010, 0x2011, 0x2012, 0x2212) + ']', 'g');

function fixText(t) {
  return String(t || '')
    .replace(/\s*[\u2013\u2014]\s*/g, ', ')   // no long dashes
    .replace(ODD_HYPHENS, '-')               // non-breaking and other odd hyphens from some models
    .replace(/\*\*|__/g, '')                 // no Markdown bold in social text
    .replace(/,\s*,/g, ',')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

// Removes the company's own email and phone numbers (in any common writing) before the contact check.
const digits = v => String(v || '').replace(/\D/g, '');
function withoutOwnContact(text, company) {
  const c = (company && company.contact) || {};
  let t = String(text);
  if (c.email) t = t.replace(new RegExp(c.email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), ' ');
  const own = [c.phone, c.whatsapp].map(digits).filter(Boolean);
  if (!own.length) return t;
  // Same number written as +92 340..., 0092 340... or 0340...
  const forms = d => [d, d.replace(/^92/, '0'), d.replace(/^92/, '0092')];
  return t.replace(/\+?\d[\d\s()-]{8,}\d/g, m => own.some(o => forms(o).includes(digits(m))) ? ' ' : m);
}

// Returns { text, problems[] }. Problems block the draft until fixed.
function check(draft, company) {
  const text = fixText(draft.text);
  const problems = [];
  if (!text) problems.push('Empty text');
  if (/(\$|usd|rs\.?|pkr|€|£)\s?\d|\d\s?(usd|dollars|rupees)|\bprice[sd]?\b|\bpricing\b|\bdiscount\b/i.test(text)) problems.push('Mentions a price or discount; prices need a human');
  if (/\b(guarantee[d]?|100% accurate|best in the world|number one)\b/i.test(text)) problems.push('Makes a claim we cannot prove');
  // Our own public email and number are fine; any other email or phone number needs a human.
  const others = withoutOwnContact(text, company);
  if (/\b[\w.+-]+@[\w-]+\.\w+/.test(others) || /\+?\d[\d\s-]{9,}\d/.test(others)) problems.push('Contains an email address or phone number');
  const isPost = draft.kind === 'Post';
  const limit = isPost ? (LIMITS[draft.platform] || 1500) : REPLY_LIMIT;
  if (text.length > limit) problems.push(`Too long (${text.length} characters, limit ${limit})`);
  if (isPost && company && !text.toLowerCase().includes(company.site)) problems.push(`Post has no call to action with ${company.site}`);
  if (draft.kind === 'Outreach draft' && draft.platform === 'LinkedIn') draft.level = 0; // never automated
  return { text, problems };
}

module.exports = { check, fixText, LIMITS };
