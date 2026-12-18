import test from 'node:test';
import assert from 'node:assert/strict';
import {createPunchQueue} from '../dawamkom-native/src/punch-queue.mjs';
import {forgetPunchAccount, rememberPunchAccount, syncPunchesInBackground} from '../dawamkom-native/src/punch-background.mjs';

const memoryStorage = () => {
  const data = new Map();
  return {getItem: async key => data.get(key) ?? null, setItem: async (key, value) => { data.set(key, value); }};
};
const prefix = '/company/11111111-1111-4111-8111-111111111111', staffId = 's1';
const punch = (id, kind, capturedAt) => ({id, companyId: prefix.slice(9), staffId, kind, capturedAt, latitude: 28, longitude: 36, accuracy: 5});

test('background sync delivers waiting punches and reports each server answer in the saved language', async () => {
  const storage = memoryStorage();
  await rememberPunchAccount(storage, {prefix, staffId, language: 'ar', timeFormat: '24'});
  const queue = createPunchQueue(storage, prefix + ':' + staffId);
  const at = Date.parse('2026-12-17T08:02:00+03:00');
  await queue.enqueue(punch('22222222-2222-4222-8222-222222222222', 'in', at));
  await queue.enqueue(punch('33333333-3333-4333-8333-333333333333', 'out', at + 3600000));
  const calls = [];
  const request = async (where, action, data) => {
    calls.push([where, action.split('?')[0], data ? 'POST' : 'GET']);
    if (!data) return {ok: true, receipt: null};
    return data.kind === 'in'
      ? {ok: true, saved: true, punchTime: new Date(data.capturedAt).toISOString(), receipt: {id: data.punchId, status: 'accepted', receivedAt: new Date().toISOString()}}
      : {ok: true, receipt: {id: data.punchId, status: 'rejected', receivedAt: new Date().toISOString(), error: 'Outside the punch time window.'}};
  };
  const notices = await syncPunchesInBackground({storage, request});
  assert.deepEqual(notices.map(n => n.accepted), [true, false]);
  assert.equal(notices[0].text, 'تم تأكيد بصمة الحضور. · 08:02');
  assert.match(notices[1].text, /^لم تُسجل البصمة: الوقت خارج نافذة/);
  assert.match(notices[1].text, / · 09:02$/);
  // Punches saved in this run are sent directly; each goes to the account's own company.
  assert.deepEqual(calls, [[prefix, 'punch-delivery', 'POST'], [prefix, 'punch-delivery', 'POST']]);
  assert.equal((await queue.list()).length, 0);
});

test('an unreachable server keeps the punch waiting; a signed-out account is not checked', async () => {
  const storage = memoryStorage();
  await rememberPunchAccount(storage, {prefix, staffId});
  const queue = createPunchQueue(storage, prefix + ':' + staffId);
  await queue.enqueue(punch('44444444-4444-4444-8444-444444444444', 'in', Date.now()));
  const offline = async () => { throw Object.assign(new Error('offline'), {networkUnavailable: true}); };
  assert.deepEqual(await syncPunchesInBackground({storage, request: offline}), []);
  assert.equal((await queue.list()).length, 1);
  await forgetPunchAccount(storage, prefix, staffId);
  let asked = false;
  assert.deepEqual(await syncPunchesInBackground({storage, request: async () => { asked = true; return {ok: true}; }}), []);
  assert.equal(asked, false);
  assert.equal((await queue.list()).length, 1);
});
