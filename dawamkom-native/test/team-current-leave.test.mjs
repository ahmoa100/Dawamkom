import assert from 'node:assert/strict';
import {test} from 'node:test';
import {currentTeamLeave} from '../src/request-list.mjs';

const today = '2026-12-19';
const leave = (id, fields = {}) => ({
  id, staffId: id, status: 'Approved', date: '2026-12-17', end: '2026-12-23',
  type: 'Annual leave', ...fields,
});
const manager = teamRequests => ({today, canReviewTeam: true, teamRequests});

test('manager home uses the current approved leave feed even when request history omits the record', () => {
  const week = leave('week', {submittedAt: '2026-12-10T08:15:00Z', approvalSteps: [{approver: 'Manager'}]});
  const singleDay = leave('single', {date: today, end: undefined, type: 'Custom company leave'});
  const endingToday = leave('ending', {end: today});
  const session = {
    ...manager([week, singleDay, endingToday, leave('pending', {status: 'Pending'}), leave('cancelled', {status: 'Cancelled'}),
      leave('shortened', {end: '2026-12-18'}), leave('upcoming', {date: '2026-12-20'})]),
    teamRequestHistory: [],
    leaveTypes: ['Annual leave'],
  };
  assert.deepEqual(currentTeamLeave(session), [week, singleDay, endingToday]);
  assert.equal(currentTeamLeave(session)[0], week);
});

test('manager home keeps one card per employee and hides leave with no visible current record', () => {
  const current = leave('newest', {staffId: 'employee'});
  const duplicate = leave('older', {staffId: 'employee'});
  assert.deepEqual(currentTeamLeave(manager([current, duplicate])), [current]);
  assert.deepEqual(currentTeamLeave(manager([leave('future', {date: '2026-12-21'})])), []);
  assert.deepEqual(currentTeamLeave({...manager([current]), canReviewTeam: false}), []);
  assert.deepEqual(currentTeamLeave({...manager([current]), offlineSnapshot: true}), []);
});
