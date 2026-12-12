import assert from 'node:assert/strict';
import test from 'node:test';
import {requestApprovalTrace} from '../dawamkom-native/src/request-approval-trace.mjs';

const trace = (request, language = 'en') => requestApprovalTrace(request, language, (ar, en) => language === 'ar' ? ar : en);

test('native request progress keeps visual stages in recorded order and distinguishes a reviewer from their role', () => {
  const request = {status: 'Pending', approvalSteps: [
    {name: 'المدير المباشر', nameEn: 'Direct manager', status: 'Approved', at: '2026-12-01T22:30:00Z',
      actorName: 'ريم السالم', actorNameEn: 'Reem Al Salem'},
    {name: 'شؤون الموظفين', nameEn: 'HR', status: 'Pending'}, {name: 'Finance', status: 'Waiting'},
  ]};
  assert.deepEqual(trace(request).rows, [
    {name: 'Direct manager', status: 'Approved', statusLabel: 'Approved', actor: 'Reem Al Salem', date: '02/12/2026 · 01:30'},
    {name: 'HR', status: 'Pending', statusLabel: 'Awaiting approval', actor: '', date: ''},
    {name: 'Finance', status: 'Waiting', statusLabel: 'Upcoming', actor: '', date: ''},
  ]);
  const ar = trace(request, 'ar').rows;
  assert.deepEqual(ar.map(step => step.name), ['المدير المباشر', 'شؤون الموظفين', 'Finance']);
  assert.equal(ar[0].actor, 'ريم السالم');
  assert.equal(ar[1].statusLabel, 'بانتظار الموافقة');
  assert.deepEqual(trace({status: 'Approved', autoApproved: true, decidedAt: '2026-12-03'}, 'ar').rows, [
    {name: 'النظام', status: 'Approved', statusLabel: 'معتمد', actor: '', date: '03/12/2026'},
  ]);
});

test('a declined step is identified separately from unreached or unrecorded stages', () => {
  const request = {status: 'Declined', approvalSteps: [
    {nameEn: 'Manager', status: 'Declined', actorNameEn: 'Account owner', at: '2026-12-03'},
    {name: 'HR', status: 'Not reached'}, {name: 'Finance', status: 'Not recorded'}, {name: 'Operations'},
  ]};
  const rows = trace(request, 'ar').rows;
  assert.deepEqual(rows.map(step => step.status), ['Declined', 'Not reached', 'Not recorded', 'Not recorded']);
  assert.equal(rows[0].actor, 'مالك الحساب');
  assert.equal(rows[0].date, '03/12/2026');
  assert.equal(rows[1].name, 'الموارد البشرية');
  assert.equal(rows[1].statusLabel, 'لم تصل لهذه المرحلة');
  assert.equal(rows[2].statusLabel, 'لا يوجد قرار مسجّل');
  assert.ok(rows.slice(1).every(row => !row.actor && !row.date));
});

test('missing approval history explains known status without inventing stages, reviewers or an age', () => {
  assert.deepEqual(trace({status:'Pending',submittedOn:'2026-12-03'}),{
    rows:[],summary:'The request is awaiting approval.\nApproval step details are unavailable.'});
  assert.deepEqual(trace({status:'Approved',decidedAt:'2026-12-03',approvalSteps:[]},'ar'),{
    rows:[],summary:'معتمد · 03/12/2026\nتفاصيل مراحل الموافقة غير متاحة.'});
  assert.equal(trace({status:'Declined'}).summary,'Declined\nApproval step details are unavailable.');
  assert.equal(trace({}).summary,'Approval step details are unavailable.');
});

test('native browser review displays only a supplied, valid pending step counter', () => {
  const request={browser:true,status:'Pending',approvalIndex:1,approvalCount:3};
  assert.deepEqual(trace(request,'ar'),{rows:[],summary:'مرحلة الموافقة 2 من 3'});
  for(const incomplete of [{approvalIndex:undefined},{approvalCount:0},{approvalIndex:3},{status:'Approved'}]) {
    assert.doesNotMatch(trace({...request,...incomplete}).summary,/step \d/i);
  }
});
