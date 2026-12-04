import assert from 'node:assert/strict';
import test from 'node:test';
import {personalAttendanceCard, teamMatchesStatus, teamPeople, teamStatusFilters} from '../src/attendance-model.mjs';

const day = '2026-12-05';
const at = time => Date.parse(`${day}T${time}:00+03:00`);
const morning = {staffId: 'morning', name: 'Morning', branchId: 'main', scheduledStart: at('09:00'), scheduledEnd: at('17:00')};
const afternoon = {staffId: 'afternoon', name: 'Afternoon', branchId: 'main', scheduledStart: at('14:00'), scheduledEnd: at('22:00')};
const onLeave = {staffId: 'leave', name: 'On leave', branchId: 'main', types: ['Annual leave']};

test('team cards count each employee only once their own shift has started', () => {
  for (const [morningStatus, afternoonStatus, expectedMissing] of [
    ['Not started', 'Not started', []],
    ['Awaiting clock-in', 'Not started', ['morning']],
    ['Awaiting clock-in', 'Awaiting clock-in', ['afternoon', 'morning']],
    ['Absent', 'Absent', ['afternoon', 'morning']],
  ]) {
    const people = teamPeople({scheduledShifts: [morning, afternoon], approvedLeaves: [onLeave],
      statusByStaff: {morning: morningStatus, afternoon: afternoonStatus, leave: 'Approved leave'}}, 'main', 'en');
    const {primary, optional} = teamStatusFilters(people);
    assert.deepEqual(people.filter(person => teamMatchesStatus(person, 'absent')).map(person => person.id), expectedMissing);
    assert.equal(primary.find(filter => filter.key === 'absent').count, expectedMissing.length);
    assert.equal(primary.find(filter => filter.key === 'all').count, 3);
    assert.deepEqual(optional, [{key: 'leave', count: 1}]);
    if (afternoonStatus === 'Not started') assert.equal(people.find(person => person.id === 'afternoon').status, 'notStarted');
  }
});

test('the employee summary also displays a future shift without marking it missing', () => {
  const daySummary = {teamCard: {status: 'Not started', rows: [afternoon], hasScheduledShift: true}};
  assert.equal(personalAttendanceCard(daySummary).status, 'notStarted');
});
