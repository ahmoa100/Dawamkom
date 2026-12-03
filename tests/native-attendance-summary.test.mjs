import assert from 'node:assert/strict';
import test from 'node:test';
import {attendanceState, teamMatchesStatus, teamPeople, teamShiftBlocks, teamStatusBoundaries} from '../dawamkom-native/src/attendance-model.mjs';
import {captureHome, offlineHome} from '../dawamkom-native/src/offline-home.mjs';

const day = '2026-12-03';
const at = time => Date.parse(day + 'T' + time + ':00+03:00');

test('Home keeps confirmed work after clock-out and across a same-day offline restart', () => {
  const session = {staffId: 'staff', today: day, clockOffset: 0, punchedOutToday: true,
    attendanceWork: {date: day, completedMinutes: 480}};
  const cached = captureHome(session);
  assert.equal(attendanceState(session, at('17:02')).elapsed, 480);
  assert.equal(attendanceState(offlineHome(cached, at('17:03')).session, at('17:03')).elapsed, 480);
  const tomorrow = at('17:03') + 86400000;
  assert.equal(attendanceState(offlineHome(cached, tomorrow).session, tomorrow).elapsed, 0);
});

test('Home adds the open interval once and preserves completed shift time during breaks', () => {
  const session = {today: day, attendanceWork: {date: day, completedMinutes: 300},
    flexibleDay: true, flexibleCompletedMilliseconds: 300 * 60000, flexibleActiveSince: at('17:00'),
    flexibleActiveUntil: at('19:00')};
  assert.equal(attendanceState(session, at('17:40')).elapsed, 340);
  assert.equal(attendanceState({...session, flexibleActiveSince: null}, at('17:40')).elapsed, 300);
  const fixed = {...session, flexibleActiveSince: null, shiftStartsAt: new Date(at('17:00')).toISOString(),
    shiftEndsAt: at('19:00'), punchedInAt: new Date(at('17:10')).toISOString()};
  assert.equal(attendanceState(fixed, at('17:40')).elapsed, 330);
});

test('a scheduled member without punches belongs to the explicitly assigned branch', () => {
  const scheduled = [{staffId: 's', branchId: 'a'}, {staffId: 's2', branchId: 'b'}];
  const payload = {scheduledShifts: scheduled};
  assert.equal(teamPeople(payload, '', 'ar').length, 2);
  assert.deepEqual(teamPeople(payload, 'a', 'ar').map(p => [p.id, p.status]), [['s', 'absent']]);
  assert.deepEqual(teamPeople(payload, 'b', 'ar').map(p => p.id), ['s2']);
});

test('team attendance displays approved leave by type and counts only genuinely unrecorded staff', () => {
  const staff = (staffId, branchId) => ({staffId, branchId, nameAr: 'موظف ' + staffId, nameEn: 'Member ' + staffId});
  const annual = staff('annual', 'a'), pending = staff('pending', 'a'), sickness = staff('sick', 'b');
  const payload = {
    scheduledShifts: [annual, annual, pending],
    absentShifts: [pending],
    statusByStaff: {annual: 'Approved leave', pending: 'Awaiting clock-in', sick: 'Approved leave'},
    approvedLeaves: [{...annual, types: ['Annual leave']}, {...sickness, types: ['إجازة خاصة بالمنشأة']}],
  };
  const members = teamPeople(payload, '', 'ar');
  const ids = (people, filter) => people.filter(person => teamMatchesStatus(person, filter)).map(person => person.id).sort();
  assert.deepEqual(ids(members, 'all'), ['annual', 'pending', 'sick']);
  assert.deepEqual(ids(members, 'absent'), ['pending']);
  assert.deepEqual(ids(members, 'leave'), ['annual', 'sick']);
  assert.deepEqual(members.find(person => person.id === 'annual').leaveTypes, ['Annual leave']);
  assert.deepEqual(members.find(person => person.id === 'sick').leaveTypes, ['إجازة خاصة بالمنشأة']);
  const branchB = teamPeople(payload, 'b', 'en');
  assert.deepEqual(branchB.map(person => [person.name, person.status]), [['Member sick', 'leave']]);
  assert.deepEqual(ids(branchB, 'absent'), []);
  assert.deepEqual(ids(teamPeople(payload, 'a', 'ar'), 'leave'), ['annual']);
});

test('live punches remain visible on approved leave and older server responses still exclude leave from unsigned staff', () => {
  const row = {staffId: 'm', branchId: 'a', name: 'Member', kind: 'in',
    time: new Date(at('10:00')).toISOString(), shiftStatus: 'working'};
  const [mixed] = teamPeople({punches: [row], statusByStaff: {m: 'Working'},
    approvedLeaves: [{staffId: 'm', branchId: 'a', types: ['Sick leave']}]}, '', 'en');
  assert.ok(teamMatchesStatus(mixed, 'leave'));
  assert.ok(teamMatchesStatus(mixed, 'working'));
  assert.ok(!teamMatchesStatus(mixed, 'absent'));
  assert.equal(teamShiftBlocks(mixed.rows)[0].first.time, row.time);
  assert.deepEqual(mixed.leaveTypes, ['Sick leave']);

  const [legacy] = teamPeople({scheduledShifts: [{staffId: 's', branchId: 'a'}],
    statusByStaff: {s: 'Approved leave'}}, 'a', 'ar');
  assert.ok(teamMatchesStatus(legacy, 'leave'));
  assert.ok(!teamMatchesStatus(legacy, 'absent'));
});

test('an approved departure gets the present filter while genuinely incomplete split days stay incomplete', () => {
  const punches = [{staffId: 's', kind: 'in', lateArrival: true, shiftStatus: 'excused'}];
  assert.equal(teamPeople({punches, statusByStaff: {s: 'Present with permission'}}, '', 'ar')[0].status, 'present');
  assert.equal(teamPeople({punches, statusByStaff: {s: 'Incomplete record'}}, '', 'ar')[0].status, 'incomplete');
  assert.equal(teamPeople({punches}, '', 'ar')[0].status, 'present');
});

test('team shift totals follow the server and pair only observed intervals on older responses', () => {
  const rows = [['in', '08:00'], ['out', '10:00'], ['in', '11:00'], ['out', '14:00'], ['in', '17:00'], ['out', '19:00']].map(([kind, time], i) => ({
    kind, time: new Date(at(time)).toISOString(), scheduledStart: at(i < 4 ? '08:00' : '17:00'),
    scheduledEnd: at(i < 4 ? '14:00' : '19:00'),
  }));
  assert.deepEqual(teamShiftBlocks(rows, {[at('08:00')]: 300, [at('17:00')]: 120}).map(b => b.minutes), [300, 120]);
  assert.deepEqual(teamShiftBlocks(rows, {[at('08:00')]: 295}).map(b => b.minutes), [295, null]);
  assert.deepEqual(teamShiftBlocks(rows).map(b => b.minutes), [300, 120]);
});

test('an actual open arrival is at work only within the assigned shift; an early checkout waits for closure', () => {
  const row = (kind, hm, extra = {}) => ({staffId: 's', kind, time: new Date(at(hm)).toISOString(),
    scheduledStart: at('09:00'), scheduledEnd: at('17:00'), ...extra});
  const arrival = row('in', '08:59');
  const checkout = row('out', '16:40');
  const status = (punches, hm, dayStatus) => teamPeople({punches, statusByStaff: {s:dayStatus}}, '', 'ar', at(hm))[0].status;
  assert.equal(status([arrival], '08:59', 'Present'), 'pending');
  assert.equal(status([arrival], '09:00', 'Present'), 'working');
  assert.equal(status([{...arrival, lateArrival:true}], '13:00'), 'working');
  assert.equal(status([{...arrival, shiftStatus:'working'}], '17:00', 'Working'), 'incomplete');
  assert.equal(status([checkout, arrival], '16:41', 'Present'), 'checkedOut');
  assert.equal(status([checkout, arrival], '17:00', 'Present'), 'present');
  assert.equal(status([{...checkout, shiftStatus:'complete', shiftClosed:false}, arrival], '17:05', 'Present'), 'checkedOut');
  assert.equal(status([{...checkout, shiftStatus:'complete', shiftClosed:true}, arrival], '17:30', 'Present'), 'present');
  assert.equal(status([{...checkout, shiftStatus:'working', shiftClosed:false}, arrival], '16:41', 'Working'), 'checkedOut');
  assert.equal(status([arrival, row('out', '11:00'), row('in', '12:00')], '12:15', 'Present'), 'working');
  assert.equal(status([checkout], '17:01'), 'incomplete');
  assert.equal(status([arrival, {...checkout,shiftClosed:true,lateArrival:true}], '17:30'), 'late');
});

test('a timed approved departure becomes effective on the clock; actual checkout and untimed legacy approvals are respected', () => {
  const start = at('09:00'), end = at('17:00'), permission = at('15:00');
  const arrival = {staffId:'s', kind:'in', time:new Date(start).toISOString(), scheduledStart:start,
    scheduledEnd:end, shiftStatus:'excused', approvedDepartureAt:permission};
  const result = (rows, time) => teamPeople({punches:rows, statusByStaff:{s:'Present with permission'}}, '', 'ar', time)[0];
  assert.deepEqual(teamStatusBoundaries({punches:[arrival]}), [end, permission, start]);
  const before=result([arrival], permission-1), after=result([arrival],permission);
  assert.equal(before.status, 'working'); assert.equal(before.withPermission,false);
  assert.equal(after.status,'present'); assert.equal(after.withPermission,true); assert.ok(teamMatchesStatus(after,'present'));
  const alreadyOut = result([arrival,{...arrival,kind:'out',time:new Date(at('14:00')).toISOString()}],permission-1);
  assert.equal(alreadyOut.status,'checkedOut'); assert.equal(alreadyOut.withPermission,false);
  assert.equal(result([{...arrival,approvedDepartureAt:undefined}], permission-1).withPermission,true);
});

test('team display crosses midnight at the actual shift end and does not reuse a previous split checkout', () => {
  const end = at('06:00') + 86400000;
  const night = {staffId:'s',kind:'in',time:new Date(at('22:00')).toISOString(),scheduledStart:at('22:00'),scheduledEnd:end};
  const morning = {staffId:'s',kind:'in',time:new Date(at('09:00')).toISOString(),scheduledStart:at('09:00'),scheduledEnd:at('16:00'),shiftClosed:true};
  const morningOut = {...morning,kind:'out',time:new Date(at('16:00')).toISOString()};
  const payload = {punches:[morningOut,night,morning]};
  assert.equal(teamPeople(payload,'','ar',end-1)[0].status,'working');
  assert.equal(teamPeople(payload,'','ar',end)[0].status,'incomplete');
});

test('team cards follow the current shift while preserving a previous shift’s missing checkout', () => {
  const first = {staffId:'s', kind:'in', scheduledStart:at('08:00'), scheduledEnd:at('12:00'),
    time:new Date(at('08:02')).toISOString(), shiftStatus:'incomplete', shiftClosed:true};
  const second = {...first, scheduledStart:at('16:00'), scheduledEnd:at('20:00'),
    time:new Date(at('16:07')).toISOString(), shiftStatus:'working', shiftClosed:false, lateArrival:true};
  const status = (punches, dayStatus) => teamPeople({punches, statusByStaff:{s:dayStatus}}, '', 'ar')[0].status;
  assert.equal(status([second], 'Working'), 'working');
  assert.equal(status([first, second], 'Incomplete record'), 'working');
  assert.deepEqual(teamShiftBlocks([first, second]).map(b => b.status), ['incomplete', 'working']);
  assert.equal(status([{...second, shiftStatus:'incomplete', shiftClosed:true}], 'Incomplete record'), 'incomplete');
  assert.equal(status([{...second, shiftStatus:'excused'}], 'Present with permission'), 'present');
  assert.equal(status([{...second, kind:'out', shiftStatus:'pending'}], 'Awaiting clock-in'), 'pending');
  const short = [{...second, shiftClosed:true, shiftStatus:'shortfall', shortfallMinutes:30},
    {...second, kind:'out', shiftClosed:true, shiftStatus:'shortfall', shortfallMinutes:30}];
  assert.equal(status(short, 'Insufficient hours'), 'shortfall');
  assert.equal(status([first, ...short], 'Incomplete record'), 'incomplete');
  assert.equal(status([{...first, shiftStatus:'complete'}], 'Between shifts'), 'between');
});
