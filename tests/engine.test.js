'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DB } = require('../engine/db');
const { Engine } = require('../engine/engine');
const { Knowledge } = require('../engine/knowledge');
const rules = require('../engine/rules');
const companies = require('../engine/companies');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'teamx-'));
const settings = { ollamaUrl: 'x', models: { chief: 'm', archivist: 'm', linkedin: 'm', facebook: 'm', social: 'm', leads: 'm' }, autonomy: { posts: 1, commentReplies: 1, dmReplies: 1, linkedinOutreach: 0 } };

// Scripted fake model: answers by looking at the last user message.
function fakeChat(script) {
  const calls = [];
  const chat = async ({ messages, json }) => {
    const sys = messages[0].content, last = messages[messages.length - 1].content;
    calls.push({ sys, last });
    for (const [match, reply] of script) if (match(sys, last, calls)) return typeof reply === 'function' ? reply(sys, last) : reply;
    return json ? { tool: 'finish', args: { summary: 'nothing to do' } } : 'ok';
  };
  chat.calls = calls;
  return chat;
}

function setup(script, paused = () => false) {
  const db = new DB(tmp());
  db.update('datix', d => { d.inbox.push({ id: 'M1', platform: 'Facebook', type: 'Comment', from: 'Sam', text: 'Can you build a Power BI dashboard for my shop?', status: 'New' }); });
  const chat = fakeChat(script);
  const engine = new Engine({ db, knowledge: null, chat, companies, settings: () => settings, paused });
  return { db, engine, chat };
}

test('rules fix long dashes and block prices', () => {
  const r = rules.check({ kind: 'Post', platform: 'LinkedIn', text: 'We build dashboards \u2014 fast. Only $99! Message us or visit datixai.com' }, companies.datix);
  assert.ok(!/[\u2013\u2014]/.test(r.text));
  assert.ok(r.problems.some(p => /price/i.test(p)));
  const ok = rules.check({ kind: 'Post', platform: 'LinkedIn', text: 'Live dashboards save hours. Message us or visit datixai.com' }, companies.datix);
  assert.deepStrictEqual(ok.problems, []);
  const noCta = rules.check({ kind: 'Post', platform: 'LinkedIn', text: 'Live dashboards save hours.' }, companies.datix);
  assert.ok(noCta.problems.some(p => /call to action/.test(p)));
});

test('full run: plan, worker tools, Chief review, human approval', async () => {
  let step = 0;
  const { db, engine } = setup([
    [(s, l) => /Plan this run/.test(l), { summary: 'Answer the dashboard question and add the lead', tasks: [{ agent: 'facebook', goal: 'Reply to new comments' }, { agent: 'leads', goal: 'Add leads from messages' }, { agent: 'chief', goal: 'not a worker' }] }],
    [(s, l) => /Facebook Agent/.test(s) && /Task from the Chief/.test(l), { tool: 'list_inbox', args: {} }],
    [(s, l) => /Facebook Agent/.test(s) && /Result: M1/.test(l), { tool: 'draft_reply', args: { message_id: 'M1', text: 'Yes \u2014 we build Power BI dashboards. What data do you track today?' } }],
    [(s, l) => /Lead Desk/.test(s) && /Task from the Chief/.test(l), { tool: 'add_lead', args: { name: 'Sam', org: 'Shop', need: 'Power BI dashboard', why: 'Retail with manual reports', score: 80, source_message_id: 'M1' } }],
    [(s, l) => /Lead Desk/.test(s) && /add_lead|Lead .* added/.test(l) && step++ < 5, { tool: 'add_lead', args: { name: 'Ghost', source_message_id: 'M999' } }],
    [(s, l) => /Review this draft/.test(l), { ok: true, note: 'Friendly and accurate' }]
  ]);
  const run = await engine.runCycle('datix', 'test');
  assert.ok(!run.error, run.error);
  assert.strictEqual(run.tasks.length, 2, 'chief is not a worker and must be dropped');
  const d = db.get('datix');
  const draft = d.approvals.find(a => a.messageId === 'M1');
  assert.ok(draft, 'reply draft created');
  assert.strictEqual(draft.status, 'Pending');
  assert.ok(!/[\u2013\u2014]/.test(draft.text));
  assert.match(draft.review, /Chief/);
  assert.strictEqual(d.inbox[0].status, 'Drafted');
  assert.strictEqual(d.leads.length, 1, 'only the real lead is added, invented one is refused');
  engine.decide('datix', draft.id, 'approve');
  assert.strictEqual(db.get('datix').inbox[0].status, 'Answered');
  assert.strictEqual(db.get('datix').approvals.find(a => a.id === draft.id).status, 'Approved');
  assert.ok(db.get('datix').runs.length === 1);
});

test('agents cannot use other platforms or tools', async () => {
  const { db, engine } = setup([
    [(s, l) => /Plan this run/.test(l), { summary: 's', tasks: [{ agent: 'social', goal: 'post' }] }],
    [(s, l) => /Task from the Chief/.test(l), { tool: 'draft_reply', args: { message_id: 'M1', text: 'hi' } }],
    [(s, l) => /not on your platform/.test(l), { tool: 'add_lead', args: { source_message_id: 'M1' } }],
    [(s, l) => /not available to you/.test(l), { tool: 'finish', args: { summary: 'blocked correctly' } }]
  ]);
  const run = await engine.runCycle('datix');
  assert.strictEqual(run.tasks.find(t => t.agent === 'social').result, 'blocked correctly');
  assert.ok(run.tasks.some(t => t.agent === 'facebook'), 'new Facebook message always gets the Facebook agent');
  assert.ok(!db.get('datix').approvals.some(a => a.agent === 'social'));
});

test('post drafts land in the calendar; bad drafts get one rewrite then are blocked', async () => {
  const { db, engine } = setup([
    [(s, l) => /Plan this run/.test(l), { summary: 's', tasks: [{ agent: 'linkedin', goal: 'post' }] }],
    [(s, l) => /Task from the Chief/.test(l), { tool: 'draft_post', args: { platform: 'Facebook', title: 'Dashboards', text: 'Our dashboards cost $50.', day: 'Wed', time: '09:00' } }],
    [(s, l) => /Rewrite this/.test(l), 'Still only $50 for a dashboard.'],
    [(s, l) => /sent to the Chief/.test(l), { tool: 'finish', args: { summary: 'drafted' } }]
  ]);
  await engine.runCycle('datix');
  const d = db.get('datix');
  const a = d.approvals[0];
  assert.strictEqual(a.platform, 'LinkedIn', 'LinkedIn agent cannot post to Facebook');
  assert.strictEqual(a.status, 'Blocked');
  const p = d.posts.find(x => x.approvalId === a.id);
  assert.strictEqual(p.day, 2);
  engine.decide('datix', a.id, 'reject');
  assert.strictEqual(db.get('datix').posts.find(x => x.approvalId === a.id).status, 'Rejected');
  assert.ok(db.get('datix').memory.some(m => /rejected/.test(m.text)), 'rejection becomes a lesson');
});

test('stop aborts the run', async () => {
  let stop = false;
  const { engine } = setup([[(s, l) => /Plan this run/.test(l), () => { stop = true; return { summary: 's', tasks: [{ agent: 'facebook', goal: 'x' }] }; }]], () => stop);
  const run = await engine.runCycle('datix');
  assert.strictEqual(run.error, 'Stopped');
  assert.strictEqual(engine.busy, false);
});

test('knowledge index is incremental and searchable', async () => {
  const dir = tmp(), src = path.join(dir, 'src');
  fs.mkdirSync(path.join(src, 'node_modules'), { recursive: true });
  fs.writeFileSync(path.join(src, 'a.md'), 'FIRO wildfire detection runs on a Raspberry Pi with 97.5% accuracy. '.repeat(5));
  fs.writeFileSync(path.join(src, 'b.txt'), 'Power BI dashboards replace manual spreadsheets for retail clients. '.repeat(5));
  fs.writeFileSync(path.join(src, 'node_modules', 'x.md'), 'should be skipped '.repeat(20));
  let embedded = 0;
  const embed = async list => { embedded += list.length; return list.map(t => [/wildfire|fire/i.test(t) ? 1 : 0, /dashboard/i.test(t) ? 1 : 0, 0.1]); };
  const k = new Knowledge(path.join(dir, 'k.json'), embed);
  const r = await k.index([src]);
  assert.strictEqual(r.files, 2);
  const first = embedded;
  await new Knowledge(path.join(dir, 'k.json'), embed).index([src]);
  assert.strictEqual(embedded, first, 'unchanged files are not embedded again');
  const k2 = new Knowledge(path.join(dir, 'k.json'), embed);
  const hits = await k2.search('wildfire', 1);
  assert.match(hits[0].file, /a\.md$/);
  assert.strictEqual(fs.readFileSync(path.join(src, 'a.md'), 'utf8').length > 0, true);
});

test('website reader refuses private and local addresses', () => {
  const { privateIp } = require('../engine/sources');
  for (const ip of ['127.0.0.1', '10.0.0.5', '192.168.1.9', '172.20.1.1', '169.254.1.1', '::1']) assert.ok(privateIp(ip), ip);
  for (const ip of ['8.8.8.8', '104.16.1.1']) assert.ok(!privateIp(ip), ip);
});

test('outreach, proposals and thread replies are always sent by a human', () => {
  const { engine } = setup([]);
  for (const k of ['Outreach draft', 'Proposal', 'Thread reply']) assert.strictEqual(engine.level(k, 'Email'), 0);
});

test('audit log is append-only and detects tampering', async () => {
  const { Audit } = require('../engine/audit');
  const dir = tmp();
  const audit = new Audit(dir);
  const db = new DB(tmp());
  db.update('datix', d => { d.inbox.push({ id: 'M1', platform: 'Facebook', type: 'Comment', from: 'Sam', text: 'Need a chatbot', status: 'New' }); });
  const chat = fakeChat([
    [(s, l) => /Plan this run/.test(l), { summary: 's', tasks: [{ agent: 'facebook', goal: 'reply' }] }],
    [(s, l) => /Task from the Chief/.test(l), { tool: 'draft_reply', args: { message_id: 'M1', text: 'Happy to help. What should it answer first?' } }],
    [(s, l) => /Review this draft/.test(l), { ok: true, note: 'Good' }]
  ]);
  const engine = new Engine({ db, knowledge: null, chat, companies, settings: () => settings, paused: () => false, audit });
  await engine.runCycle('datix');
  const draft = db.get('datix').approvals[0];
  engine.decide('datix', draft.id, 'approve');
  const types = audit.read('datix').map(e => e.type);
  for (const t of ['run.start', 'plan', 'tool', 'draft', 'review', 'run.end', 'decision']) assert.ok(types.includes(t), t);
  assert.ok(audit.verify('datix').ok);
  const f = path.join(dir, 'datix.jsonl');
  const lines = fs.readFileSync(f, 'utf8').trim().split('\n');
  lines[1] = lines[1].replace('"plan"', '"plan "');
  fs.writeFileSync(f, lines.join('\n') + '\n');
  const v = new Audit(dir).verify('datix');
  assert.strictEqual(v.ok, false);
  assert.strictEqual(v.brokenAt, 2);
});
