import assert from 'node:assert/strict';
import {test} from 'node:test';
import {approvedTeamLeave} from '../src/request-list.mjs';

const today = '2026-12-19';
const leave = (id, fields = {}) => ({
  id, staffId: id, status: 'Approved', date: '2026-12-17', end: '2026-12-23',
  type: 'Annual leave', ...fields,
});
const manager = teamRequests => ({today, canReviewTeam: true, teamRequests});

test('manager home shows current and upcoming approvals from the team feed even when history omits them', () => {
  const week = leave('week', {submittedAt: '2026-12-10T08:15:00Z', approvalSteps: [{approver: 'Manager'}]});
  const singleDay = leave('single', {date: today, end: undefined, type: 'Custom company leave'});
  const endingToday = leave('ending', {end: today});
  const near = leave('near', {date: '2026-12-20'});
  const far = leave('far', {date: '2027-01-05', end: '2027-01-11'});
  const session = {
    ...manager([far, week, near, singleDay, endingToday, leave('pending', {status: 'Pending'}), leave('cancelled', {status: 'Cancelled'}),
      leave('shortened', {end: '2026-12-18'})]),
    teamRequestHistory: [],
    leaveTypes: ['Annual leave'],
  };
  assert.deepEqual(approvedTeamLeave(session).map(group => group.requests[0]), [week, endingToday, singleDay, near, far]);
  assert.equal(approvedTeamLeave(session)[0].requests[0], week);
});

test('manager home groups multiple leave requests for a single employee and shows future-only leave', () => {
  const employee = {staffId: 'employee', employee: 'Fictional Employee'};
  const current = leave('current', employee);
  const upcoming = leave('upcoming', {...employee, date: '2026-12-27', end: '2026-12-29'});
  assert.deepEqual(approvedTeamLeave(manager([upcoming, current])), [{...employee, requests: [current, upcoming]}]);
  assert.deepEqual(approvedTeamLeave(manager([upcoming])), [{...employee, requests: [upcoming]}]);
});

test('manager home hides approved leave with no matching request or no live team access', () => {
  const current = leave('current');
  assert.deepEqual(approvedTeamLeave(manager([leave('expired', {end: '2026-12-18'})])), []);
  assert.deepEqual(approvedTeamLeave({...manager([current]), canReviewTeam: false}), []);
  assert.deepEqual(approvedTeamLeave({...manager([current]), offlineSnapshot: true}), []);
});
