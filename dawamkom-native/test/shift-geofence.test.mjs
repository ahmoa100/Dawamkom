import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createShiftGeofence, shiftGeofenceScope} from '../src/shift-geofence.mjs';

const origin = 'https://example.test';
const prefix = '/company/example';
const employeeId = 'staff-A';
const scope = shiftGeofenceScope(origin, prefix, employeeId);
const endsAt = 10000;
const base = {scope, prefix, staffId: employeeId, enabled: true, consentVersion: 'enable-A', clockOffset: 700, isCurrent: () => true,
  fence: {id: 'shift-A', latitude: 28.38, longitude: 36.56, radius: 180, endsAt, employeeId, workspaceId: 'example'}};

function fixture() {
  const store = new Map();
  const storage = {getItem: async key => store.get(key) ?? null,
    setItem: async (key, value) => store.set(key, value), removeItem: async key => store.delete(key)};
  let region, sequence = 0, clock = 1000;
  const state = {calls: [], registrations: [], stops: 0, permitted: true,
    send: async () => ({ok: true})};
  const platform = {
    permitted: async () => state.permitted,
    started: async () => Boolean(region),
    start: async next => { region = next; state.registrations.push(next); },
    stop: async () => { if (region) state.stops += 1; region = null; },
  };
  const instance = () => createShiftGeofence({storage, platform, uuid: () => String(++sequence), now: () => clock,
    send: async (prefix, event, signal) => { state.calls.push({prefix, event}); return state.send(signal); }});
  return {...state, state, instance, advance: now => { clock = now; }, exits: () => state.calls.filter(call => !call.event.kind),
    coverage: () => state.calls.filter(call => call.event.kind).map(call => call.event),
    consent: (controller, version = base.consentVersion) => controller.consent(scope, version, base.isCurrent)};
}

test('disclosure is claimed once per selected account and enable version, independent of OS permission', async () => {
  const f = fixture();
  const geofence = f.instance();
  const staffB = shiftGeofenceScope(origin, prefix, 'staff-B');
  assert.equal(await geofence.claimDisclosure(scope, null, base.isCurrent), false);
  assert.equal(await geofence.claimDisclosure(scope, base.consentVersion, () => false), false);
  assert.deepEqual(await Promise.all([
    geofence.claimDisclosure(scope, base.consentVersion, base.isCurrent),
    geofence.claimDisclosure(scope, base.consentVersion, base.isCurrent),
  ]), [true, false]);
  const reopened = f.instance();
  assert.equal(await reopened.claimDisclosure(scope, base.consentVersion, base.isCurrent), false);
  assert.equal((await reopened.reconcile(base)).status, 'off');
  assert.equal(await geofence.claimDisclosure(staffB, base.consentVersion, base.isCurrent), true);
  await f.consent(geofence, 'enable-B');
  assert.equal(await geofence.claimDisclosure(scope, 'enable-B', base.isCurrent), false);
  assert.equal(await geofence.claimDisclosure(scope, 'enable-C', base.isCurrent), true);
  assert.equal(f.registrations.length, 0);
});

test('an owner re-enable stops the old region and requires fresh affirmative consent', async () => {
  const f = fixture();
  const geofence = f.instance();
  await f.consent(geofence);
  await geofence.reconcile(base);
  await geofence.observe('1', 'enter');
  assert.equal((await geofence.reconcile({...base, enabled: false, consentVersion: null, fence: null})).status, 'off');
  const reenabled = {...base, consentVersion: 'enable-B', fence: {...base.fence, id: 'shift-B'}};
  assert.equal((await geofence.reconcile(reenabled)).status, 'off');
  assert.equal(await geofence.claimDisclosure(scope, reenabled.consentVersion, base.isCurrent), true);
  await geofence.observe('1', 'exit');
  assert.equal(f.exits().length, 0);
  assert.equal(f.state.stops, 1);
  assert.equal(f.registrations.length, 1);
  await f.consent(geofence, reenabled.consentVersion);
  assert.equal((await geofence.reconcile(reenabled)).status, 'monitoring');
  assert.equal(f.registrations.length, 2);
});

test('starts only for a consented, eligible, current shift and never registers twice', async () => {
  const f = fixture();
  const geofence = f.instance();
  assert.equal((await geofence.reconcile(base)).status, 'off');
  await f.consent(geofence);
  assert.equal((await geofence.reconcile({...base, enabled: false})).status, 'unavailable');
  assert.equal((await geofence.reconcile({...base, fence: null})).status, 'waiting');
  assert.equal((await geofence.reconcile({...base, fence: {...base.fence, employeeId: 'staff-B'}})).status, 'waiting');
  f.state.permitted = false;
  assert.equal((await geofence.reconcile(base)).status, 'permission');
  assert.equal(f.registrations.length, 0);
  f.state.permitted = true;
  assert.equal((await geofence.reconcile(base)).status, 'monitoring');
  assert.equal((await geofence.reconcile(base)).status, 'monitoring');
  assert.equal(f.registrations.length, 1);
  assert.equal(f.registrations[0].notifyOnEnter, true);
  assert.equal(f.registrations[0].notifyOnExit, true);
});

test('ignores initial outside state and wrong region; first real exit sends only shift ID and server time', async () => {
  const f = fixture();
  const geofence = f.instance();
  await f.consent(geofence);
  await geofence.reconcile(base);
  await geofence.observe('1', 'exit');
  await geofence.observe('other', 'enter');
  await geofence.observe('1', 'exit');
  assert.equal(f.exits().length, 0);
  assert.deepEqual(f.coverage(), [{id: 'shift-A', kind: 'registered', observedAt: 1700}]);
  await geofence.observe('1', 'enter');
  await Promise.all([geofence.observe('1', 'exit'), geofence.observe('1', 'exit')]);
  assert.equal(f.state.stops, 1);
  assert.deepEqual(f.exits(), [{prefix, event: {id: 'shift-A', observedAt: 1700}}]);
  assert.equal((await geofence.reconcile(base)).status, 'reported');
  assert.equal(f.registrations.length, 1);
});

test('keeps one pending observation after a lost response and retries the original event on reopen', async () => {
  const f = fixture();
  const geofence = f.instance();
  await f.consent(geofence);
  await geofence.reconcile(base);
  await geofence.observe('1', 'enter');
  f.state.send = async () => { throw new Error('Offline'); };
  await assert.rejects(geofence.observe('1', 'exit'), /Offline/);
  f.advance(2500);
  f.state.send = async () => ({ok: true, duplicate: true});
  const reopened = f.instance();
  assert.equal((await reopened.reconcile({...base, offline: true})).status, 'pending');
  assert.equal(f.exits().length, 1);
  assert.equal((await reopened.reconcile(base)).status, 'pending');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal((await reopened.reconcile(base)).status, 'reported');
  assert.equal(f.exits().length, 2);
  assert.deepEqual(f.exits()[0], f.exits()[1]);
});

test('permission loss after verified registration sends one coverage status, and resume ignores initial outside', async () => {
  const f = fixture();
  const geofence = f.instance();
  await f.consent(geofence);
  await geofence.reconcile(base);
  await geofence.observe('1', 'enter');
  f.advance(2600);
  f.state.permitted = false;
  assert.equal((await geofence.reconcile(base)).status, 'permission');
  await new Promise(resolve => setImmediate(resolve));
  await geofence.observe('1', 'exit');
  assert.equal(f.state.stops, 1);
  assert.deepEqual(f.coverage(), [{id: 'shift-A', kind: 'registered', observedAt: 1700},
    {id: 'shift-A', kind: 'unavailable', observedAt: 3300}]);
  f.state.permitted = true;
  await geofence.reconcile(base);
  await geofence.observe('2', 'exit');
  f.state.permitted = false;
  await geofence.reconcile(base);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.exits().length, 0);
  assert.equal(f.coverage().length, 2);
  assert.equal(f.registrations.length, 2);
});

test('needs observed registration and explicitly unavailable permission for a coverage interruption', async () => {
  const f = fixture();
  const geofence = f.instance();
  f.state.permitted = false;
  await geofence.reconcile(base);
  await f.consent(geofence);
  await geofence.reconcile(base);
  f.state.permitted = true;
  await geofence.reconcile(base);
  f.state.permitted = false;
  await geofence.reconcile(base);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.calls.length, 0);
});

test('recovers a lost registration receipt before reporting an offline coverage loss', async () => {
  const f = fixture();
  const geofence = f.instance();
  await f.consent(geofence);
  await geofence.reconcile(base);
  f.state.send = async () => ({status: 503});
  await geofence.observe('1', 'enter');
  f.advance(2000);
  f.state.permitted = false;
  await geofence.reconcile({...base, offline: true});
  assert.deepEqual(f.coverage(), [{id: 'shift-A', kind: 'registered', observedAt: 1700}]);
  f.state.send = async () => ({ok: true, accepted: true});
  await f.instance().reconcile(base);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(f.coverage(), [{id: 'shift-A', kind: 'registered', observedAt: 1700},
    {id: 'shift-A', kind: 'registered', observedAt: 1700}, {id: 'shift-A', kind: 'unavailable', observedAt: 2700}]);
  assert.equal(f.exits().length, 0);
});

test('cleans up without reporting departure or coverage loss at shift deadline, checkout or account switch', async () => {
  for (const stopReason of ['expiry', 'expiry timer', 'checkout', 'switch']) {
    const f = fixture();
    const geofence = f.instance();
    await f.consent(geofence);
    await geofence.reconcile(base);
    await geofence.observe('1', 'enter');
    if (stopReason === 'expiry') f.advance(endsAt - base.clockOffset);
    if (stopReason === 'expiry timer') {
      f.advance(endsAt - base.clockOffset);
      await geofence.expire(scope);
      assert.equal(f.state.stops, 1);
    }
    if (stopReason === 'checkout') await geofence.reconcile({...base, checkoutPending: true});
    if (stopReason === 'switch') await geofence.reconcile({...base, scope: shiftGeofenceScope(origin, prefix, 'staff-B'), staffId: 'staff-B'});
    await geofence.observe('1', 'exit');
    assert.equal(f.state.stops, 1, stopReason);
    assert.equal(f.exits().length, 0, stopReason);
    assert.deepEqual(f.coverage(), [{id: 'shift-A', kind: 'registered', observedAt: 1700}], stopReason);
  }
});
