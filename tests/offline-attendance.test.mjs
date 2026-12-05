import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { offlinePunchPlan, offlinePositionError } from '../dawamkom-ios/offline-attendance.js';
import { attendanceDayTimes } from '../public/work-schedule.js';
import { punchMessages } from '../public/punch-feedback.js';

const read = path => readFileSync(new URL(path, import.meta.url),'utf8').replace(/^\uFEFF/,'').replaceAll('\r\n','\n').trim();
test('the native bundle uses the same shift rules and attendance messages as the website', () => {
  const schedule = read('../public/work-schedule.js');
  assert.equal(read('../dawamkom-ios/offline-schedule.js'),
    schedule.slice(schedule.indexOf('export function punchSession'),schedule.indexOf('export function flexibleDayTotals')).trim());
  assert.equal(read('../dawamkom-ios/offline-punch-feedback.js'),read('../public/punch-feedback.js'));
});

const today = '2026-11-30';
const at = hour => Date.parse(today + 'T' + hour + ':00+03:00');
test('home card keeps the first arrival and last departure across saved punches and pending sync', () => {
  const recorded = {arrival:at('08:00'),departure:at('12:00')};
  const queued = [{kind:'in',capturedAt:at('13:00')},{kind:'out',capturedAt:at('17:00')},
    {kind:'in',capturedAt:at('00:00')-1},{kind:'out',capturedAt:at('00:00')+86400000}];
  assert.deepEqual(attendanceDayTimes(today,queued,recorded),{arrival:at('08:00'),departure:at('17:00')});
  assert.deepEqual(attendanceDayTimes(today,[]),{arrival:null,departure:null});
  assert.deepEqual(attendanceDayTimes(today,[{kind:'in',capturedAt:at('09:00')}]),{arrival:at('09:00'),departure:null});
  assert.deepEqual(attendanceDayTimes(today,[{kind:'out',time:new Date(at('17:00')).toISOString()}]),{arrival:null,departure:at('17:00')});
});
const site = {latitude:28.4,longitude:36.5,radius:100};
const policy = {
  today, serverNow:at('07:00'),expiresAt:at('00:00')+86400000,
  punches:[], locations:{[today]:{anywhere:false,sites:[site]}},
  windows:[{start:at('09:00'),end:at('17:00'),arrivalStart:at('08:30'),arrivalEnd:at('09:30'),
    departureStart:at('16:30'),departureEnd:at('17:30')}],
};

test('offline attendance checks the configured window and projects a punch recovered from storage', () => {
  assert.equal(offlinePunchPlan(policy,[],at('09:00')).timing.kind,'in');
  assert.deepEqual(offlinePunchPlan(policy,[],at('18:00')).error,punchMessages.outside);
  const saved = {kind:'in',capturedAt:at('09:00'),shiftStart:at('09:00'),punchId:'original-punch'};
  const restored = offlinePunchPlan(policy,[saved],at('17:00'));
  assert.equal(restored.timing.kind,'out');
  assert.equal(restored.error,null);
  assert.equal(offlinePunchPlan(policy,[saved],at('17:30')).checkoutMissing,false);
  const closed=offlinePunchPlan(policy,[saved],at('17:30')+1);
  assert.equal(closed.checkoutMissing,true);
  assert.deepEqual(closed.error,punchMessages.outside);
  assert.equal(offlinePunchPlan(policy,[],policy.expiresAt),null);
  assert.equal(offlinePunchPlan(policy,[],policy.serverNow-1),null);
});

test('offline geofence rejects missing coordinates, low accuracy, and locations outside the site', () => {
  assert.deepEqual(offlinePositionError([site],{}),punchMessages.locationUnavailable);
  assert.equal(offlinePositionError([site],{...site,accuracy:50}),null);
  assert.match(offlinePositionError([site],{...site,accuracy:101})[1],/accuracy/i);
  assert.match(offlinePositionError([site],{latitude:28.5,longitude:36.5,accuracy:5})[1],/outside/i);
});

