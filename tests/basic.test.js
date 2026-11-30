'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

test('demo data loads and has both workspaces', () => {
  global.window = {};
  require(path.join(root, 'renderer', 'data.js'));
  const d = global.window.DEMO;
  for (const k of ['leads', 'approvals', 'posts', 'inbox', 'activity']) {
    assert.ok(Array.isArray(d[k]) && d[k].length, k + ' missing');
    assert.ok(d[k].some(x => x.ws === 'datix') && d[k].some(x => x.ws === 'xactgen'), k + ' needs both companies');
  }
});

test('no long dashes in app text and docs', () => {
  const files = ['README.md', 'CLAUDE.md', 'main.js', 'preload.js', 'renderer/index.html', 'renderer/app.js', 'renderer/styles.css', 'renderer/data.js', 'docs/RESEARCH.md', 'docs/REPOS.md', 'engine/engine.js', 'engine/rules.js', 'engine/knowledge.js', 'engine/companies.js', 'engine/llm.js', 'engine/db.js'];
  for (const f of files) {
    const txt = fs.readFileSync(path.join(root, f), 'utf8');
    assert.ok(!/[\u2013\u2014]/.test(txt), f + ' contains a long dash');
  }
});

test('LinkedIn personal outreach is locked to Draft in main process', () => {
  const src = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  assert.match(src, /linkedinOutreach = 0/);
});

test('old installs move to the one-model profile once (defaults must not hide the old setting)', () => {
  const src = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  assert.match(src, /savedProfile = \(s\.settings \|\| \{\}\)\.modelProfile \|\| 1/, 'the saved profile is read before defaults are merged');
  assert.match(src, /if \(savedProfile < 3\)/);
});
