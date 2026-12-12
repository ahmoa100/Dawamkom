import assert from 'node:assert/strict';
import test from 'node:test';
import {personalAttendanceCard, teamAttendanceCard, teamMatchesStatus, teamPeople, teamShiftBlocks, teamStatusFilters} from '../src/attendance-model.mjs';

const day = '2026-12-05';
const at = time => Date.parse(`${day}T${time}:00+03:00`);
const morning = {staffId: 'morning', name: 'Morning', branchId: 'main', scheduledStart: at('09:00'), scheduledEnd: at('17:00')};
const afternoon = {staffId: 'afternoon', name: 'Afternoon', branchId: 'main', scheduledStart: at('14:00'), scheduledEnd: at('22:00')};
const onLeave = {staffId: 'leave', name: 'On leave', branchId: 'main', types: ['Annual leave']};

test('team cards separate open check-in windows from confirmed absence', () => {
  for (const [morningStatus, afternoonStatus, expectedAwaiting, expectedAbsent] of [
    ['Not started', 'Not started', [], []],
    ['Awaiting clock-in', 'Not started', ['morning'], []],
    ['Absent', 'Awaiting clock-in', ['afternoon'], ['morning']],
    ['Absent', 'Absent', [], ['afternoon', 'morning']],
  ]) {
    const people = teamPeople({scheduledShifts: [morning, afternoon], approvedLeaves: [onLeave],
      statusByStaff: {morning: morningStatus, afternoon: afternoonStatus, leave: 'Approved leave'}}, 'main', 'en');
    const {primary, optional} = teamStatusFilters(people);
    assert.deepEqual(people.filter(person => teamMatchesStatus(person, 'absent')).map(person => person.id), expectedAbsent);
    assert.deepEqual(people.filter(person => teamMatchesStatus(person, 'awaitingArrival')).map(person => person.id), expectedAwaiting);
    assert.equal(primary.find(filter => filter.key === 'absent').count, expectedAbsent.length);
    assert.equal(primary.find(filter => filter.key === 'all').count, 3);
    assert.deepEqual(optional, [...(expectedAwaiting.length ? [{key: 'awaitingArrival', count: expectedAwaiting.length}] : []), {key: 'leave', count: 1}]);
    if (afternoonStatus === 'Not started') assert.equal(people.find(person => person.id === 'afternoon').status, 'notStarted');
  }
});

test('the employee summary also displays a future shift without marking it missing', () => {
  const daySummary = {teamCard: {status: 'Not started', rows: [afternoon], hasScheduledShift: true}};
  assert.equal(personalAttendanceCard(daySummary).status, 'notStarted');
});

test('closed arrival windows mark absence on the employee and team cards while preserving clock-out', () => {
  const checkout = {...morning, kind:'out', time:day+'T16:50:00+03:00', shiftStatus:'absent'};
  const own = personalAttendanceCard({teamCard:{status:'Absent', rows:[checkout], hasScheduledShift:true}});
  assert.equal(own.status,'absent');
  const team = teamAttendanceCard([checkout],'Absent');
  assert.equal(team.status,'absent');
  const [shift] = teamShiftBlocks(team.rows);
  assert.equal(shift.missedArrival,true);
  assert.equal(shift.last.time,checkout.time);
  assert.equal(personalAttendanceCard({teamCard:{status:'Awaiting clock-in',rows:[],hasScheduledShift:true}}).status,'awaitingArrival');
});
