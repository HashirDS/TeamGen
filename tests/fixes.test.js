'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DB } = require('../engine/db');
const { Engine, pickProject } = require('../engine/engine');
const { relevance, strip } = require('../engine/sources');
const companies = require('../engine/companies');
const rules = require('../engine/rules');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'teamx-'));
// Same parsing as main.js: only "- " lines, bold markers removed.
const readPortfolio = f => fs.readFileSync(path.join(__dirname, '..', 'docs', 'companies', f), 'utf8')
  .split(/\r?\n/).filter(l => l.startsWith('- ')).map(l => l.replace(/\*\*/g, ''));

test('Scout search handles words with regex characters', () => {
  const job = { title: 'Senior C++ engineer (embedded)', tags: 'c++, esp32', text: 'We need C++ and node.js on a Raspberry Pi.' };
  for (const q of ['c++', 'c#', 'node.js', '(embedded)', 'a[b]', 'x\\y']) assert.doesNotThrow(() => relevance(job, q), q);
  assert.ok(relevance(job, 'c++') >= 3, 'c++ job is found for c++');
  assert.strictEqual(relevance(job, 'golang'), 0);
});

test('numeric HTML entities are decoded', () => {
  assert.strictEqual(strip('Caf&#233; &#38; bar &#x41;'), 'Café & bar A');
});

test('fact check picks the right portfolio line for each project', () => {
  const lines = readPortfolio('portfolio.md');
  const line = name => pickProject(lines, name) || '';
  assert.match(line('AI Tutor for Kids'), /AI Tutor for Kids/);
  assert.match(line('Model train collision prevention'), /Model train collision/);
  assert.match(line('model train'), /Model train collision/);
  assert.match(line('Drone Metropolis'), /Drone Metropolis/);
  assert.match(line('AI Fitness Tracker'), /Fisicora/);
  assert.match(line('Fisicora'), /Fisicora/);
  assert.match(line('Camera visual search'), /838-item/);
  assert.match(line('SecretEye'), /SecretEye/);
  assert.match(line('FIRO'), /^- FIRO \(public/);
  assert.strictEqual(pickProject(lines, 'company'), null);
  assert.strictEqual(pickProject(lines, 'none'), null);
  assert.strictEqual(pickProject(lines, 'Something we never built'), null);
});

test('each company is checked against its own portfolio', async () => {
  const db = new DB(tmp());
  const seen = [];
  const chat = async ({ messages }) => {
    const last = messages[messages.length - 1].content;
    if (/List every factual statement/.test(last)) { seen.push(last); return { claims: [] }; }
    if (/Review this draft/.test(last)) { seen.push(last); return { ok: true, note: 'Good' }; }
    return 'ok';
  };
  const portfolio = { datix: '- SecretEye (public): home security AI', xactgen: '- AI Tutor for Kids (built together with Datix AI): LLM teacher' };
  const settings = { ollamaUrl: 'x', models: {}, autonomy: { posts: 1, commentReplies: 1, dmReplies: 1 } };
  const engine = new Engine({ db, knowledge: null, chat, companies, portfolio, settings: () => settings, paused: () => false });
  const id = engine.addDraft('xactgen', { agent: 'facebook', kind: 'Post', platform: 'Facebook', title: 't', text: 'We built a patient tutor for kids. Start a project at xactgenai.com' });
  await engine.review('xactgen', id);
  assert.ok(seen.length >= 2);
  for (const s of seen) { assert.doesNotMatch(s, /SecretEye/, 'XactGen must not see Datix projects'); }
  assert.ok(seen.some(s => /AI Tutor for Kids/.test(s)));
  assert.strictEqual(engine.portfolioFor('datix'), portfolio.datix);
  assert.strictEqual(new Engine({ db, portfolio: 'one list' }).portfolioFor('xactgen'), 'one list');
});

test('XactGen portfolio file exists and does not copy Datix-only projects', () => {
  const x = readPortfolio('portfolio-xactgen.md').join('\n');
  for (const name of ['SecretEye', 'FIRO', 'Drone Metropolis', 'XAI Desktop']) assert.ok(!x.includes(name), name);
});

test('lead split: a lead of one company is not added to the other', async () => {
  const db = new DB(tmp());
  db.update('datix', d => { d.leads.push({ id: 'L1', name: 'Sam', platform: 'Facebook', stage: 'New' }); });
  db.update('xactgen', d => { d.inbox.push({ id: 'M1', platform: 'Facebook', type: 'Comment', from: 'Sam', text: 'Need an app', status: 'New' }); });
  const settings = { ollamaUrl: 'x', models: {}, autonomy: {} };
  const engine = new Engine({ db, knowledge: null, chat: async () => 'ok', companies, settings: () => settings, paused: () => false });
  await assert.rejects(engine.tool('xactgen', 'leads', 'add_lead', { name: 'Sam', source_message_id: 'M1' }, []), /already a lead of Datix AI/);
  assert.strictEqual(db.get('xactgen').leads.length, 0);
  db.update('xactgen', d => { d.inbox.push({ id: 'M2', platform: 'Facebook', type: 'Comment', from: 'Lena', text: 'Need a site', status: 'New' }); });
  await engine.tool('xactgen', 'leads', 'add_lead', { name: 'Lena', source_message_id: 'M2' }, []);
  assert.strictEqual(db.get('xactgen').leads.length, 1);
});

test('a lead score can be set to 0', async () => {
  const db = new DB(tmp());
  db.update('datix', d => { d.leads.push({ id: 'L1', name: 'Sam', platform: 'Facebook', stage: 'New', score: 70 }); });
  const engine = new Engine({ db, knowledge: null, chat: async () => 'ok', companies, settings: () => ({}), paused: () => false });
  await engine.tool('datix', 'leads', 'update_lead', { id: 'L1', score: 0 }, []);
  assert.strictEqual(db.get('datix').leads[0].score, 0);
  await engine.tool('datix', 'leads', 'update_lead', { id: 'L1', score: 'high' }, []);
  assert.strictEqual(db.get('datix').leads[0].score, 0, 'a non-number keeps the old score');
});

test('each company has its own Chief: Ahmed for Datix AI, Ashir for XactGen AI', async () => {
  const { personOf } = require('../engine/engine');
  assert.strictEqual(personOf(companies.datix, 'chief'), 'Ahmed');
  assert.strictEqual(personOf(companies.xactgen, 'chief'), 'Ashir');
  for (const ws of ['datix', 'xactgen']) {
    const names = ['chief', 'scout', 'facebook', 'social', 'archivist'].map(a => personOf(companies[ws], a));
    assert.strictEqual(new Set(names).size, 5, ws + ': five different people in five seats');
  }
  // The agents introduce themselves with their own company's names.
  const seen = [];
  const chat = async ({ messages }) => { seen.push(messages[0].content); return { summary: 's', tasks: [] }; };
  const engine = new Engine({ db: new DB(tmp()), knowledge: null, chat, companies, settings: () => ({ models: {} }), paused: () => false });
  await engine.plan('xactgen').catch(() => {});
  await engine.plan('datix').catch(() => {});
  assert.match(seen[0], /^You are Ashir, the Chief in TeamX, the AI growth team of XactGen AI/);
  assert.match(seen[1], /^You are Ahmed, the Chief in TeamX, the AI growth team of Datix AI/);
});

test('GPU saving: no fact check when a draft makes no claim, all claims checked in one call', async () => {
  const { makesClaims } = require('../engine/engine');
  assert.ok(!makesClaims('Most shop cameras only record. Message us or visit datixai.com', ['SecretEye']));
  assert.ok(makesClaims('We have delivered this for a client in the US.', []));
  assert.ok(makesClaims('SecretEye sends instant alerts.', ['SecretEye']));
  assert.ok(makesClaims('It reached 97.5% accuracy.', []));
  const calls = [];
  const chat = async ({ messages }) => {
    const last = messages[messages.length - 1].content; calls.push(last.slice(0, 40));
    if (/List every factual statement/.test(last)) return { claims: [{ claim: 'SecretEye detects weapons', project: 'SecretEye' }, { claim: 'FIRO reached 99% accuracy', project: 'FIRO' }, { claim: 'we build chatbots', project: 'company' }] };
    if (/For each numbered CLAIM/.test(last)) {
      assert.match(last, /1\. CLAIM: SecretEye detects weapons\n   SOURCE: - SecretEye/);
      assert.match(last, /2\. CLAIM: FIRO reached 99% accuracy\n   SOURCE: - FIRO/);
      return { results: [{ n: 1, supported: true }, { n: 2, supported: false, detail: '99%' }, { n: 3, supported: true }] };
    }
    return {};
  };
  const portfolio = { datix: '- SecretEye (public): detects weapons, violence and unknown faces\n- FIRO (public): wildfire detection, 97.5% accuracy' };
  const engine = new Engine({ db: new DB(tmp()), knowledge: null, chat, companies, portfolio, settings: () => ({ models: {} }), paused: () => false });
  const none = await engine.factCheck('datix', 'Most shop cameras only record. Message us or visit datixai.com', '');
  assert.strictEqual(none.skipped, true);
  assert.strictEqual(calls.length, 0, 'no model call for a draft without claims');
  const r = await engine.factCheck('datix', 'SecretEye detects weapons. FIRO reached 99% accuracy. We build chatbots.', '');
  assert.strictEqual(calls.length, 2, 'three claims checked with two calls in total (was four)');
  assert.deepStrictEqual(r.bad.map(b => b.claim), ['FIRO reached 99% accuracy']);
});

test('16 GB GPU profile: one main model, fixed context, long keep-alive', () => {
  const llm = require('../engine/llm');
  assert.strictEqual(llm.TUNING.numCtx, 8192);
  assert.strictEqual(llm.TUNING.keepAlive, '30m');
  const src = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  const models = src.match(/models: \{([\s\S]*?)\n    \}/)[1];
  assert.ok(!/qwen2\.5-coder|qwen3-coder/.test(models), 'no second big model in the defaults');
  assert.match(src, /modelProfile: 3/);
});

test('Datix may share its own email and number, never anyone else\'s', () => {
  const t = (text, co = companies.datix) => rules.check({ kind: 'Comment reply', platform: 'Facebook', text }, co).problems;
  assert.deepStrictEqual(t('Email us at contact@datixai.com or WhatsApp 0340 8226347.'), []);
  assert.deepStrictEqual(t('Call +92 340 8226347 any time.'), []);
  assert.deepStrictEqual(t('WhatsApp 0092-340-8226347'), []);
  assert.ok(t('Ask Sam at sam@gmail.com').length);
  assert.ok(t('Call 0340 8226347 or 0300 1234567').length, 'another number next to ours is still caught');
  assert.ok(t('WhatsApp 0340 8226347', companies.xactgen).length, 'XactGen cannot use the Datix number');
  assert.match(companies.datix.profile, /contact@datixai\.com/);
});

test('XactGen may share its own email and number, and not the Datix ones', () => {
  const t = (text, co) => rules.check({ kind: 'Comment reply', platform: 'Facebook', text }, co).problems;
  assert.deepStrictEqual(t('Email xactgen@gmail.com or WhatsApp 0304 9111104.', companies.xactgen), []);
  assert.deepStrictEqual(t('Call +92 304 9111104.', companies.xactgen), []);
  assert.ok(t('Email contact@datixai.com', companies.xactgen).length, 'XactGen cannot give the Datix email');
  assert.ok(t('WhatsApp 0304 9111104', companies.datix).length, 'Datix cannot give the XactGen number');
  assert.match(companies.xactgen.profile, /xactgen@gmail.com/);
});
