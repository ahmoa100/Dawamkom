import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {punchMessages} from '../src/punch-feedback.js';
import {recordNativePunch} from '../src/native-punch.mjs';

const app = readFileSync(new URL('../App.js', import.meta.url), 'utf8');
const punch = app.slice(app.indexOf('  const punch = async'), app.indexOf('  const reviewSaveFailed'));
const now = Date.parse('2026-12-07T06:05:00Z');

async function runPunch({queued, sites, anywhere = false, denied = false, gps}) {
  const policy = {staffId: 'fictional', today: '2026-12-07', serverNow: now - 1000, expiresAt: now + 60000,
    windows: [], punches: [], locations: {'2026-12-07': {anywhere, sites}}};
  const session = {staffId: policy.staffId, clockOffset: 0, nextPunch: 'in', hasLocations: Boolean(sites.length),
    punchFromAnywhere: anywhere, offlinePunchPolicy: policy};
  const queue = {snapshot: async () => ({pending: [], receipts: []}), enqueue: async item => saves.push(item)};
  const saves = [], sends = [], feedback = [];
  let permissionRequests = 0;
  const run = vm.runInNewContext(punch + '\npunch', {
    Date: {now: () => now}, currentAccount: {current: {prefix:'/company/test',staffId:session.staffId}}, inFlight: {current: false},
    activeQueue: {current: queue}, punchQueue: queue, session, workspace: {prefix:'/company/test'},
    companyId:'test', staffId:session.staffId, attemptJournal:null, useOfflinePolicy:queued, Platform:{OS:'ios'},
    setBusy() {}, feedback: (message, tone) => feedback.push([message, tone]),
    translate: (...messages) => messages[0], clock: () => '09:05', language: 'ar',
    Location: {Accuracy: {High: 1},
      async requestForegroundPermissionsAsync() { permissionRequests++; return {granted: !denied}; },
      async getCurrentPositionAsync() { return gps(); }},
    Crypto: {randomUUID: () => 'unique-punch'}, setTimeout, clearTimeout,
    recordNativePunch, punchMessages,
    async refreshPunchView() {}, async flushPunches() { sends.push(saves.at(-1)); },
  });
  await run();
  return {saves, sends, feedback, permissionRequests};
}

const sites = [{latitude: 28.4, longitude: 36.6, radius: 100}];
for (const queued of [false, true]) {
  const path = queued ? 'offline policy' : 'standard';
  for (const [name, options, key, requests] of [
    ['no approved site', {sites: []}, 'noLocation', 0],
    ['permission denied', {sites, denied: true}, 'locationDenied', 1],
    ['GPS lookup fails', {sites, gps() { throw new Error('unavailable'); }}, 'locationUnavailable', 1],
    ['invalid GPS', {sites, gps() { return {coords: {latitude: NaN}}; }}, 'locationUnavailable', 1],
  ]) {
    test(path + ' punch blocks ' + name, async () => {
      const result = await runPunch({queued, ...options});
      assert.equal(result.permissionRequests, requests);
      assert.equal(result.saves.length, 0);
      assert.equal(result.sends.length, 0);
      assert.deepEqual(result.feedback.at(-1), [punchMessages[key], 'error']);
      assert.ok(result.feedback.every(([message, tone]) => message !== punchMessages.sending && tone !== 'success'));
    });
  }
  test(path + ' anywhere punch uses no GPS', async () => {
    const result = await runPunch({queued, sites: [], anywhere: true});
    assert.equal(result.permissionRequests, 0);
    assert.equal(result.saves.length, 1);
    assert.deepEqual(result.sends, result.saves);
    assert.equal(result.saves[0].latitude, undefined);
  });
}
