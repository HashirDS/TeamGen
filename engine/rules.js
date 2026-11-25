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

// Returns { text, problems[] }. Problems block the draft until fixed.
function check(draft, company) {
  const text = fixText(draft.text);
  const problems = [];
  if (!text) problems.push('Empty text');
  if (/(\$|usd|rs\.?|pkr|€|£)\s?\d|\d\s?(usd|dollars|rupees)|\bprice[sd]?\b|\bpricing\b|\bdiscount\b/i.test(text)) problems.push('Mentions a price or discount; prices need a human');
  if (/\b(guarantee[d]?|100% accurate|best in the world|number one)\b/i.test(text)) problems.push('Makes a claim we cannot prove');
  if (/\b[\w.+-]+@[\w-]+\.\w+/.test(text) || /\+?\d[\d\s-]{9,}\d/.test(text)) problems.push('Contains an email address or phone number');
  const isPost = draft.kind === 'Post';
  const limit = isPost ? (LIMITS[draft.platform] || 1500) : REPLY_LIMIT;
  if (text.length > limit) problems.push(`Too long (${text.length} characters, limit ${limit})`);
  if (isPost && company && !text.toLowerCase().includes(company.site)) problems.push(`Post has no call to action with ${company.site}`);
  if (draft.kind === 'Outreach draft' && draft.platform === 'LinkedIn') draft.level = 0; // never automated
  return { text, problems };
}

module.exports = { check, fixText, LIMITS };
