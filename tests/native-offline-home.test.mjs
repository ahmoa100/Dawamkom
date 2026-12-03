import assert from 'node:assert/strict';
import test from 'node:test';
import {employeeRequest} from '../dawamkom-native/api.js';
import {captureHome, homeAccount, homeSnapshots, matchesHomeAccount, offlineHome} from '../dawamkom-native/src/offline-home.mjs';

const today = '2026-12-03';
const time = Date.parse(today + 'T08:00:00+03:00');
const workspace = {prefix: '/company/example'};
const scope = address => homeAccount('https://example.test', workspace, address);
const policy = {staffId: 'e1', today, windows: [], punches: [], locations: {}, serverNow: time, expiresAt: time + 16 * 3600000};
const session = {today, email: 'demo@example.test', staffId: 'e1', serverNow: time, clockOffset: 0, queuedPunchEnabled: true,
  offlinePunchPolicy: policy, todayPunchTimes: {arrival: time}, scheduledPeriods: [{name: 'Morning', start: time}],
  profile: {salary: 1000}, canReviewTeam: true, canViewDocuments: true, canManageFollowUp: true,
  attendanceTypes: ['Missed punch'], leaveTypes: ['Annual'], teamSummary:{staff:29,present:19,unrelated:'private'},
  teamRequests: [{name:'Another employee',status:'Pending'},{status:'Approved'}], deviceRequests:[{staffId:'other'}],
  homeRequests:[{reason:'private'}], ownRequests: [{reason: 'Private'}]};

test('cached native home includes only own attendance and preserves original policy validity across reopen', () => {
  const cached = captureHome(session);
  for (const key of ['profile', 'teamRequests', 'deviceRequests', 'homeRequests', 'ownRequests', 'email']) assert.equal(key in cached, false);
  const home = offlineHome(cached, time + 1000);
  assert.equal(home.session.offlineSnapshot, true);
  assert.deepEqual(home.session.offlinePunchPolicy, policy);
  assert.equal(home.punches.arrival.time, new Date(time).toISOString());
  assert.deepEqual(home.session.teamSummary, {staff:29,present:19});
  assert.equal(home.session.offlinePendingApprovals, 2);
  assert.equal(home.session.offlineHomeRequestCount, 1);
  assert.equal(home.session.canViewDocuments, true);
  assert.deepEqual(home.session.leaveTypes, ['Annual']);
  const next = offlineHome(cached, time + 86400000);
  assert.equal(next.session.today, '2026-12-04');
  assert.equal(next.session.offlinePunchPolicy, null);
  assert.equal(next.punches, null);
  assert.equal(next.session.scheduledPeriods, undefined);
  assert.deepEqual(next.session.teamSummary, {staff:29});
  assert.deepEqual(next.session.attendanceTypes, ['Missed punch']);
  assert.equal(captureHome({...session, staffId: 'e2'}).offlinePunchPolicy, null);
});

test('saved snapshots are isolated by origin, company and user; outstanding writes cannot resurrect logout', async () => {
  const values = new Map();
  const db = homeSnapshots({getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key)});
  const account = scope(session.email);
  const record = captureHome(session);
  await db.write(account, record);
  assert.deepEqual(await db.read(scope(' DEMO@example.test ')), record);
  assert.equal(await db.read(scope('other@example.test')), null);
  assert.equal(await db.read(homeAccount('https://example.test', {prefix:'/company/second'}, session.email)), null);
  assert.equal(await db.read(homeAccount('https://other.test', workspace, session.email)), null);
  account.staffId = 'e1';
  assert.equal(matchesHomeAccount(account, session), true);
  assert.equal(matchesHomeAccount(account, {...session, staffId:'e2'}), false);
  assert.equal(matchesHomeAccount(account, {...session, email:'other@example.test'}), false);
  const pending = db.write(account, record);
  account.invalid = true;
  await Promise.all([pending, db.clear(account), db.write(account, record)]);
  assert.equal(await db.read(account), null);
});

test('only the session GET requests the offline policy; authorization failure is distinguishable from transport loss', async t => {
  const calls = [];
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    calls.push(options);
    return new Response('{}', {headers:{'Content-Type':'application/json'}});
  });
  await employeeRequest(workspace,'session');
  await employeeRequest(workspace,'punches?date=' + today);
  await employeeRequest(workspace,'punch',{kind:'in'});
  assert.equal(new Headers(calls[0].headers).get('x-dawamkom-offline-attendance'), '1');
  assert.equal(new Headers(calls[1].headers).has('x-dawamkom-offline-attendance'), false);
  assert.equal(new Headers(calls[2].headers).has('x-dawamkom-offline-attendance'), false);
  fetch.mock.mockImplementation(async () => new Response('Denied', {status:403}));
  await assert.rejects(employeeRequest(workspace,'session'), error => error.status === 403 && !error.networkUnavailable);
  fetch.mock.mockImplementation(async () => { throw new TypeError('Offline'); });
  await assert.rejects(employeeRequest(workspace,'session'), error => error.networkUnavailable === true && !error.status);
});
