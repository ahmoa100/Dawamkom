import assert from 'node:assert/strict';
import test from 'node:test';
import {pendingTeamRequests, requestListForScope} from '../dawamkom-native/src/request-list.mjs';

const correction = {
  id: 'my-correction', type: 'Missed punch', status: 'Pending', date: '2026-12-03',
  periodCorrections: [{periodId: 'morning', proposedIn: '09:00'}],
  note: 'Correct my arrival', attachmentName: 'arrival.pdf',
  approvalSteps: [{nameEn: 'Direct manager', status: 'Pending'}],
};

test('a regular employee sees their submitted correction and its details, including when the tab starts in team scope', () => {
  const approved = {id: 'approved', status: 'Approved'};
  const declined = {id: 'declined', status: 'Declined'};
  const cancelled = {id: 'expired', status: 'Cancelled'};
  const session = {ownRequests: [correction, approved, declined, cancelled], canReviewTeam: false};
  const expected = {team: false, canViewTeam: false, pending: [correction], approved: [approved], declined: [declined]};

  assert.deepEqual(requestListForScope(session, 'team'), expected);
  assert.deepEqual(requestListForScope(session, 'own'), expected);
  assert.deepEqual(pendingTeamRequests(session), []);
});

test('an older outstanding request survives the 30-row cap and stale home copies cannot reopen an approved request', () => {
  const approved = Array.from({length: 29}, (_, index) => ({id: 'decision-' + index, status: 'Approved'}));
  const older = {id: 'older-correction', type: 'Missed punch', status: 'Pending'};
  const session = {
    ownRequests: [correction, ...approved], ownRequestsTruncated: true,
    homeRequests: [{...correction, note: 'Stale details'}, {...approved[0], status: 'Pending'}, older, {...older}],
  };

  const list = requestListForScope(session, 'own');
  assert.deepEqual(list.pending, [correction, older]);
  assert.deepEqual(list.approved, approved);
});

test('reviewers see the scoped team queue including device approvals and can separately follow their own requests', () => {
  const teamCorrection = {...correction, id: 'reports-correction', staffId: 'report', employee: 'Team member'};
  const approved = {id: 'team-approved', status: 'Approved'};
  const declined = {id: 'team-declined', status: 'Declined'};
  const device = {requestId: 'device-request', staffId: 'report', name: 'Team member',
    submittedOn: '2026-12-03', approvalIndex: 1, approvalCount: 2,
    approvalSteps: [{nameEn: 'Manager', status: 'Approved'}, {nameEn: 'HR', status: 'Pending'}]};
  const session = {canReviewTeam: true, ownRequests: [correction], teamRequests: [teamCorrection, approved],
    teamRequestHistory: [teamCorrection, approved, declined], deviceRequests: [device]};
  const expectedDevice = {id: 'device-request', type: 'Browser change request', status: 'Pending',
    staffId: 'report', employee: 'Team member', submittedOn: '2026-12-03', browser: true,
    approvalSteps: device.approvalSteps, approvalIndex: 1, approvalCount: 2};

  assert.deepEqual(pendingTeamRequests(session), [teamCorrection, expectedDevice]);
  assert.deepEqual(requestListForScope(session, 'team'), {team: true, canViewTeam: true,
    pending: [teamCorrection, expectedDevice], approved: [approved], declined: [declined]});
  assert.deepEqual(requestListForScope(session, 'own'), {team: false, canViewTeam: true,
    pending: [correction], approved: [], declined: []});
});
