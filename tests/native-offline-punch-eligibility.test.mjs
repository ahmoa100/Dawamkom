import assert from 'node:assert/strict';
import test from 'node:test';
import {offlinePositionError, offlinePunchPlan} from '../dawamkom-native/src/offline-punch-eligibility.mjs';

const today = '2026-12-03';
const at = (time, date = today) => Date.parse(date + 'T' + time + ':00+03:00');
const site = {latitude:28.4, longitude:36.5, radius:100};
const clockWindow = {start:at('09:00'), end:at('17:00'), arrivalStart:at('08:30'), arrivalEnd:at('09:30'),
  departureStart:at('16:30'), departureEnd:at('17:30')};
const policy = {staffId:'employee-a', today, serverNow:at('07:00'), expiresAt:at('00:00') + 86400000,
  windows:[clockWindow], punches:[], locations:{[today]:{anywhere:false, sites:[site]}}};
const history = {pending:[],receipts:[]};
const plan = (time, changes = {}, stored = history) => offlinePunchPlan({...policy,...changes}, stored, at(time), policy.staffId);
const pending = {id:'p1',kind:'in',capturedAt:at('09:00'),shiftStart:clockWindow.start};

test('offline validation requires a current policy for this employee and supplied shift and location rules', () => {
  for (const mismatch of [{staffId:'other'}, {serverNow:at('09:01')}, {expiresAt:at('09:00')}, {today:'2026-12-02'},
    {windows:undefined}, {windows:[{}]}, {punches:undefined}, {locations:{}}, {locations:{[today]:{sites:[]}}}]) {
    assert.equal(plan('09:00',mismatch),null);
  }
  assert.equal(offlinePunchPlan(null,history,at('09:00'),policy.staffId),null);
});

test('fixed arrival and departure use inclusive configured bounds; invalid or repeat punches are rejected', () => {
  assert.match(plan('08:29').error[1], /outside/i);
  for (const time of ['08:30','09:30']) assert.equal(plan(time).error,null);
  assert.match(plan('09:05',{}, {pending:[pending]}).error[1], /already clocked in/i);
  assert.match(plan('15:00',{}, {pending:[pending]}).error[1], /outside/i);
  for (const time of ['16:30','17:30']) {
    const result = plan(time);
    assert.equal(result.error,null); // The server permits one unpaired checkout in the departure window.
    assert.equal(result.timing.kind,'out');
  }
  const checkout = {id:'out',kind:'out',capturedAt:at('16:31'),shiftStart:clockWindow.start,status:'accepted'};
  assert.match(plan('17:00',{}, {receipts:[checkout]}).error[1], /already clocked out/i);
  assert.match(plan('17:31').error[1], /outside/i);
});

test('verified unscheduled policy alternates punches; unavailable or unconfigured sites cannot grant access', () => {
  assert.equal(plan('10:00',{windows:[]}).timing.kind,'in');
  assert.equal(plan('10:00',{windows:[]},{pending:[pending]}).timing.kind,'out');
  assert.match(plan('09:00',{locations:{[today]:{anywhere:false,sites:[]}}}).error[1], /location/i);
  assert.equal(plan('09:00',{locations:{[today]:{anywhere:true,sites:[]}}}).error,null);
});

test('a flexible arrival can be closed after the shift ends until the checkout window closes', () => {
  const flex = {...clockWindow, flexible:true, arrivalStart:clockWindow.start, arrivalEnd:clockWindow.end-1};
  assert.match(plan('08:59',{windows:[flex]}).error[1], /outside/i);
  assert.equal(plan('09:00',{windows:[flex]}).error,null);
  assert.match(plan('17:00',{windows:[flex]}).error[1], /outside/i);
  const legacyIn = {id:'old',kind:'in',capturedAt:at('10:00')};
  const lateOut = plan('17:10',{windows:[flex]},{pending:[legacyIn]});
  assert.equal(lateOut.timing.kind,'out');
  assert.equal(lateOut.error,null);
  assert.equal(lateOut.timing.shiftEnd,flex.end);
  assert.match(plan('20:00',{windows:[flex]},{pending:[legacyIn]}).error[1], /outside/i);
});

test('overnight departures use the originating shift location, including its anywhere flag', () => {
  const prior = '2026-12-02', night = {start:at('22:00',prior),end:at('08:00'),arrivalStart:at('21:30',prior),
    arrivalEnd:at('22:30',prior),departureStart:at('07:30'),departureEnd:at('08:30')};
  const inPunch = {kind:'in',time:new Date(night.start).toISOString(),shiftStart:night.start};
  const result = plan('08:00',{windows:[night],punches:[inPunch],locations:{...policy.locations,[prior]:{anywhere:true,sites:[]}}});
  assert.equal(result.error,null);
  assert.equal(result.timing.kind,'out');
  assert.equal(result.rules.anywhere,true);
  assert.equal(plan('08:00',{windows:[night],punches:[inPunch]}),null);
});

test('accepted receipts use official punch times; authoritative punch IDs override local copies and rejected receipts', () => {
  const receipt = {...pending,status:'accepted',capturedAt:at('07:00'),punchTime:new Date(at('09:00')).toISOString()};
  const inAlready = plan('09:08',{}, {receipts:[receipt]});
  assert.match(inAlready.error[1], /already clocked in/i);
  assert.equal(plan('09:08',{}, {receipts:[{...receipt,status:'rejected'}]}).error,null);
  const officialOut = {kind:'out',time:new Date(at('08:50')).toISOString(),punchId:pending.id};
  assert.equal(plan('09:08',{punches:[officialOut]}, {pending:[pending],receipts:[receipt]}).error,null);
});

test('a previous open session yields to the next assigned shift at its arrival window', () => {
  const second = {start:at('19:00'),end:at('23:00'),arrivalStart:at('18:30'),arrivalEnd:at('19:30'),
    departureStart:at('22:30'),departureEnd:at('23:30')};
  const result = plan('18:30',{windows:[clockWindow,second]},{pending:[pending]});
  assert.equal(result.error,null);
  assert.equal(result.timing.kind,'in');
  assert.equal(result.timing.shiftStart,second.start);
});

test('native geofence matches centre, radius, uncertainty, multiple sites and invalid device coordinates', () => {
  assert.equal(offlinePositionError([site],{...site,accuracy:100}),null);
  assert.match(offlinePositionError([site],{...site,accuracy:101})[1],/accuracy/i);
  const far = {...site,latitude:28.6};
  assert.match(offlinePositionError([site],{...far,accuracy:0})[1],/outside/i);
  assert.equal(offlinePositionError([site,far],{...far,accuracy:1}),null);
  for (const coords of [null, {latitude:91,longitude:0,accuracy:1}, {...site,accuracy:-1}, {...site,accuracy:NaN}]) {
    assert.match(offlinePositionError([site],coords)[1], /unavailable/i);
  }
});
