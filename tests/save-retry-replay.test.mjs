import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';

test('a repeated save attempt with the same save id is answered once and never applied twice', async () => {
  const root = path.resolve(import.meta.dirname, '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawamkom-save-replay-'));
  for (const f of fs.readdirSync(root).filter(f => f.endsWith('.mjs'))) fs.copyFileSync(path.join(root, f), path.join(dir, f));
  fs.cpSync(path.join(root, 'public'), path.join(dir, 'public'), {recursive: true});
  const hash = value => createHash('sha256').update(value).digest('hex'), owner = 'f'.repeat(64), id = '11111111-1111-4111-8111-111111111111';
  const workspace = {company: 'Fictional', slug: id, staff: [], staffRoles: ['Employee', 'Manager'], jobTitles: ['Assistant'], locations: [{id: 'a', name: 'A'}],
    workSchedule: {days: [0, 1, 2, 3, 4, 6]}, workPeriods: [], workAssignments: [], requests: [], punches: [], leaveTypes: []};
  const file = path.join(dir, '.dawamkom-partners.json');
  fs.writeFileSync(file, JSON.stringify({partners: [{id, name: 'Fictional', email: 'owner@example.com',
    account: {passwordHash: 'test-only', sessionHash: hash(owner), sessionExpires: Date.now() + 3600000}, workspace}], profile: {name: 'QA'}, demoCompanyStatus: 'deleted'}));
  const env = {...process.env, PORT: '0', DAWAMAK_HOST: '127.0.0.1', DAWAMAK_RUNTIME_MODE: 'preview', DAWAMAK_PUBLIC_ORIGIN: 'https://example.test'};
  for (const k of Object.keys(env)) if (/AWS|STORAGE|SES|MAIL|OAUTH|GOOGLE|VAPID|PUSH|BOOTSTRAP|SAMPLE/.test(k) || k === 'DAWAMAK_PORT') delete env[k];
  const child = spawn(process.execPath, ['server.mjs'], {cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe']});
  try {
    const port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Timeout')), 15000);
      child.stdout.on('data', value => { const match = String(value).match(/port (\d+)/); if (match) { clearTimeout(timer); resolve(match[1]); } });
      child.on('exit', code => { clearTimeout(timer); reject(Error('Exit ' + code)); });
    });
    const base = 'http://127.0.0.1:' + port + '/company/' + id + '/api/';
    const create = saveId => fetch(base + 'job-titles', {method: 'POST',
      headers: {'Content-Type': 'application/json', Cookie: 'dawamkom_company=' + owner, ...(saveId ? {'X-Dawamkom-Save-Id': saveId} : {})},
      body: JSON.stringify({name: 'Coordinator'})});
    const first = await create('retry-test-0001');
    assert.equal(first.status, 200);
    const repeat = await create('retry-test-0001');
    assert.equal(repeat.status, 200, 'the repeated attempt gets the original answer, not "already exists"');
    assert.equal(repeat.headers.get('x-dawamkom-replayed'), '1');
    assert.equal((await repeat.json()).jobTitles.filter(name => name === 'Coordinator').length, 1);
    const stored = JSON.parse(fs.readFileSync(file)).partners[0].workspace.jobTitles;
    assert.equal(stored.filter(name => name === 'Coordinator').length, 1, 'the change was saved exactly once');
    const fresh = await create('retry-test-0002');
    assert.equal(fresh.status, 400, 'a different save is processed normally');
  } finally {
    child.kill();
    await new Promise(resolve => child.once('close', resolve));
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('quiet retries resend the same save id after network drops and server errors, then stop', async () => {
  const listeners = new Map();
  globalThis.window = {addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: name => listeners.delete(name)};
  const {sendWithRetry} = await import('../public/optimistic-save.js?retry-test');
  const seen = [];
  const replies = [() => { throw new TypeError('network down'); }, () => new Response('{}', {status: 503}), () => new Response('{"ok":true}', {status: 200})];
  globalThis.fetch = async (url, options) => { seen.push(options.headers['X-Dawamkom-Save-Id']); return replies[seen.length - 1](); };
  const response = await sendWithRetry('/api/x', {method: 'POST', headers: {}}, {delays: [0, 0, 0]});
  assert.equal(response.status, 200);
  assert.equal(seen.length, 3);
  assert.equal(new Set(seen).size, 1, 'every attempt carries the same save id');
  assert.equal(listeners.size, 0, 'the leave-page warning is removed once the save settles');

  seen.length = 0;
  globalThis.fetch = async (url, options) => { seen.push(options.headers['X-Dawamkom-Save-Id']); return new Response('{"error":"Invalid"}', {status: 400}); };
  assert.equal((await sendWithRetry('/api/x', {method: 'POST', headers: {}}, {delays: [0, 0, 0]})).status, 400);
  assert.equal(seen.length, 1, 'a refused change is not retried');

  seen.length = 0;
  globalThis.fetch = async () => { seen.push(1); throw new TypeError('offline'); };
  await assert.rejects(sendWithRetry('/api/x', {method: 'POST', headers: {}}, {delays: [0, 0, 0]}), error => error.retryable === true);
  assert.equal(seen.length, 4, 'one attempt plus three quiet retries');
});
