import test from 'node:test';
import assert from 'node:assert/strict';
import { availableAnnualLeaveSinceHire, annualLeaveApprovalPreview } from '../public/leave-balance.js';

test('cumulative availability uses imported annual leave once and applies net manual adjustments', () => {
  const employee = {
    id:'employee', joinDate:'2024-06-01', annualLeaveDays:21, currentLeaveBalance:42,
    historicalLeave:[{type:'إجازة سنوية',source:'jisr',date:'2025-01-01',end:'2025-03-02',days:61}],
    leaveBalanceAdjustments:[{at:'2026-11-30T22:00:00Z',days:3},{at:'2026-12-01T00:00:00Z',days:-1},
      {at:'2026-12-02T00:00:00Z',days:5}],
  };
  const today = '2026-12-01';
  const duplicate = {id:'duplicate',staffId:employee.id,type:'Annual leave',status:'Approved',date:'2025-01-01'};
  const pending = {id:'pending',staffId:employee.id,type:'Annual leave',status:'Pending',date:'2026-11-30',end:'2026-12-03'};
  const result = availableAnnualLeaveSinceHire(employee,today,[duplicate,pending]);
  assert.equal(result.earned.toFixed(2),'52.59');
  assert.equal(result.used,61);
  assert.equal(result.manual,2);
  assert.equal(result.available.toFixed(2),'-6.41');
  const preview = annualLeaveApprovalPreview(employee,today,[duplicate,pending],pending);
  assert.equal(preview.before.toFixed(2),'-6.41');
  assert.equal(preview.after.toFixed(2),'-8.41');
  assert.equal(availableAnnualLeaveSinceHire(employee,today,[duplicate,{...pending,status:'Approved'}]).available,preview.after);
});

