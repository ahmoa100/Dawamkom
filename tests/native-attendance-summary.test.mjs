import assert from 'node:assert/strict';
import test from 'node:test';
import {attendanceState, personalDepartureExcused, teamPeople, teamShiftBlocks} from '../dawamkom-native/src/attendance-model.mjs';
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

test('approved early departure fills only an empty checkout in the matching shift', () => {
  const morning = {scheduledStart:at('10:00'),scheduledEnd:at('13:00')};
  const evening = {scheduledStart:at('14:00'),scheduledEnd:at('22:00')};
  const punch = (shift,kind,time,flags={})=>({...shift,kind,time:new Date(at(time)).toISOString(),...flags});
  for (const [arrival,permission] of [['13:51','19:00'],['13:51','21:38'],['13:39','21:00']]) {
    const rows = [punch(evening,'in',arrival,{shiftStatus:'excused',approvedDepartureAt:at(permission),departureExcused:true})];
    const [block] = teamShiftBlocks(rows);
    assert.equal(block.departureExcused,true);
    assert.equal(block.last,undefined);
    assert.equal(block.minutes,null);
    assert.equal(personalDepartureExcused({periods:[{departureExcused:true}]}),true);
    assert.equal(personalDepartureExcused({attendedWithPermission:true}),true);
    assert.equal(teamShiftBlocks([...rows,punch(evening,'out',permission)])[0].departureExcused,false);
  }
  const split = teamShiftBlocks([punch(morning,'in','10:00'),punch(morning,'out','13:00'),
    punch(evening,'in','13:51',{shiftStatus:'excused'})]);
  assert.deepEqual(split.map(block=>block.departureExcused),[false,true]);
  assert.equal(split[0].minutes,180);
  assert.equal(teamShiftBlocks([punch(evening,'in','13:51')])[0].departureExcused,false);
  assert.equal(personalDepartureExcused({periods:[{arrivalExcused:true}]}),false);
});

test('the approved-arrival card is complete and keeps the recorded checkout and the morning minutes', () => {
  const morning = {staffId:'s',scheduledStart:at('10:00'),scheduledEnd:at('13:00'),shiftStatus:'complete'};
  const afternoon = {staffId:'s',scheduledStart:at('17:00'),scheduledEnd:at('22:00'),shiftStatus:'complete'};
  const punches = [{...morning,kind:'in',time:new Date(at('10:00')).toISOString()},
    {...morning,kind:'out',time:new Date(at('13:00')).toISOString()},
    {...afternoon,kind:'out',time:new Date(at('22:00')).toISOString(),arrivalExcused:true}];
  const [worker] = teamPeople({punches,statusByStaff:{s:'Present'}},'','ar');
  assert.equal(worker.status,'present');
  assert.equal(worker.withPermission,true);
  assert.equal(worker.completedWithArrivalPermission,true);
  const periods = teamShiftBlocks(worker.rows,{[at('10:00')]:179});
  assert.deepEqual(periods.map(period=>[period.arrivalExcused,period.minutes]),[[false,179],[true,null]]);
  assert.ok(periods.every(period=>!period.departureExcused));
  assert.equal(periods[1].last.time,punches[2].time);
  assert.equal(periods[1].first,undefined);
  const [otherMissing] = teamPeople({punches,statusByStaff:{s:'Incomplete record'}},'','ar');
  assert.equal(otherMissing.status,'incomplete');
  assert.equal(otherMissing.completedWithArrivalPermission,false);
});

test('the personal card reuses the team classification for complete, late, incomplete, absent, permission and leave', async () => {
 const {personalAttendanceCard,teamPeople}=await import('../dawamkom-native/src/attendance-model.mjs');
 const staff={staffId:'sample',name:'Sample'};
 const fixture=[
  ['Present',[{kind:'in',shiftStatus:'complete'},{kind:'out',shiftStatus:'complete'}]],
  ['Present',[{kind:'in',shiftStatus:'complete',lateArrival:true},{kind:'out',shiftStatus:'complete'}]],
  ['Incomplete record',[{kind:'in',shiftStatus:'incomplete'}]],
  ['Absent',[{shiftStatus:'absent',shiftClosed:true}]],
  ['Awaiting clock-in',[]],
  ['Present with permission',[{kind:'in',shiftStatus:'excused'}]],
  ['Present',[{kind:'out',arrivalExcused:true,shiftStatus:'complete'}]],
  ['Approved leave',[],'Annual leave']
 ];
 for(const [status,rows,leaveType] of fixture){
  const leaveTypes=leaveType?[leaveType]:[];
  const team=teamPeople({
   punches:rows.filter(row=>row.kind).map(row=>({...staff,...row})),
   absentShifts:rows.filter(row=>!row.kind).map(row=>({...staff,...row})),
   scheduledShifts:[staff],statusByStaff:{sample:status},
   approvedLeaves:leaveType?[{...staff,types:leaveTypes}]:[]
  },'','ar');
  const employee=personalAttendanceCard({leave:Boolean(leaveType),teamCard:{status,rows,hasScheduledShift:true,leaveTypes}});
  assert.equal(team.length,1);
  for(const key of ['status','withPermission','completedWithArrivalPermission','hasLeave','leaveTypes'])
   assert.deepEqual(employee[key],team[0][key],status+' / '+key);
 }
});
