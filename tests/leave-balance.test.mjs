import test from 'node:test';
import assert from 'node:assert/strict';
import { annualLeaveBalance as balance, availableAnnualLeaveSinceHire, annualLeaveRequired, futureAnnualLeave, leaveBalanceBreakdown } from '../public/leave-balance.js';

test('approved future annual leave creates debt and daily accrual repays it across renewal', () => {
  const person = {id:'borrower', joinDate:'2025-01-01', annualLeaveDays:30};
  const leave = {staffId:person.id, type:futureAnnualLeave, date:'2025-12-30', end:'2026-02-02', decidedAt:'2025-12-30T09:00:00Z'};
  const preferences = {availability:'accrued', remaining:'reset'};
  const result = (when,status='Approved') => balance(person,when,[{...leave,status}],preferences).available;
  assert.ok(result('2025-12-30','Pending') > 0);
  assert.ok(result('2025-12-30') < 0);
  assert.ok(result('2026-01-02') > result('2025-12-30') && result('2026-01-02') < 0);
  assert.ok(result('2026-04-01') > 0);
  assert.equal(result('2025-12-30','Cancelled'), result('2025-12-30','Pending'));
});
const employee = { id: 'a', joinDate: '2000-01-01', annualLeaveDays: 21 };
const leave = (date, end, extra = {}) => ({ id: 'request', staffId: 'a', type: 'Annual leave', status: 'Approved', date, end, ...extra });
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-12,`${actual} != ${expected}`);

test('a verified final balance replaces a stored starting point only from the last working day', () => {
  const endDate = '2026-11-30';
  const person = {id:'a', joinDate:'2025-07-05', annualLeaveDays:21,
    currentLeaveBalance:0.93, currentLeaveBalanceDate:'2026-11-19',
    leaveSettlement:{date:endDate, balance:-2.43}};
  const requests = [leave('2026-11-01','2026-11-02',{decidedAt:'2026-11-25T10:00:00Z'}),
    leave('2026-11-19','2026-11-19',{decidedAt:'2026-11-26T10:00:00Z'})];
  close(balance(person,'2026-11-29',requests).accrued,0.93+10*21/365-3);
  for (const today of [endDate,'2026-12-01','2027-07-05']) {
    const result = balance(person,today,requests);
    close(result.earned,149*21/365);
    assert.equal(result.endDate,endDate);
    assert.equal(result.accrued,-2.43);
    assert.equal(result.available,-2.43);
  }
});

test('since-hire availability honors the verified settlement and freezes the historical totals', () => {
  const date = '2026-11-30';
  const person = {id:'a', joinDate:'2026-01-01', annualLeaveDays:21,
    leaveSettlement:{date, balance:-2.43},
    leaveBalanceAdjustments:[{at:date, days:2}, {at:'2026-12-01', days:8}]};
  const requests = [leave(date,date), leave('2026-12-01','2026-12-01')];
  const before = availableAnnualLeaveSinceHire(person,'2026-11-29',requests);
  assert.equal(before.available,before.earned);
  const final = availableAnnualLeaveSinceHire(person,date,requests);
  assert.equal(final.available,-2.43);
  assert.equal(final.used,1);
  assert.equal(final.manual,2);
  assert.deepEqual(availableAnnualLeaveSinceHire(person,'2027-01-02',requests),final);
  const terminated = {...person,termination:{date:'2026-11-29'}};
  assert.deepEqual(availableAnnualLeaveSinceHire(terminated,'2026-12-01',requests),before);
});

test('desktop balance breakdown reconciles posted annual leave and pending reservations', () => {
  const person = { id:'a', joinDate:'2025-07-05', annualLeaveDays:21 };
  const initial = {available:26.63,start:'2026-07-05',end:'2027-07-04'};
  const archive = {date:'2026-07-05',end:'2026-07-06',source:'jisr',days:1.5};
  const records = [archive, leave('2026-11-01','2026-11-01'), leave('2026-07-04','2026-07-04')];
  assert.deepEqual(leaveBalanceBreakdown(person, initial, records, 2),
    {due:29.13,consumed:4.5,available:24.63,reserved:2});
  const settled = {available:-2.43,endDate:'2026-11-30'};
  const historical = [{date:'2025-09-01',end:'2025-10-02',source:'jisr',days:32}, leave('2026-12-01','2026-12-01')];
  assert.deepEqual(leaveBalanceBreakdown(person, settled, historical, 2),
    {due:29.57,consumed:32,available:-2.43,reserved:0});
  assert.equal(leaveBalanceBreakdown(person,null,records),null);
});

test('contract termination caps accrual and only charges leave through the last working day', () => {
  const endDate = '2001-02-10';
  const person = {...employee,termination:{date:endDate}};
  const requests = [leave('2001-02-09','2001-02-12',{decidedAt:'2001-02-11T10:00:00Z'}),
    leave('2001-02-13','2001-02-14',{decidedAt:'2001-02-08T10:00:00Z'})];
  const result = balance(person,'2002-01-01',requests,{remaining:'reset'});
  assert.equal(result.endDate,endDate);
  close(result.earned,41*21/365);
  close(result.accrued,41*21/365-2);
  assert.equal(result.available,result.accrued);
  close(balance(employee,'2001-02-08',requests,{remaining:'reset'}).accrued,39*21/365-2);
});
test('manual additions and deductions apply on their dates without double counting a later imported balance',()=>{
 const today='2001-05-01';
 const adjustments=[{at:'2001-04-30T17:00:00Z',days:2.5},{at:'2001-05-01T08:00:00Z',days:-1}];
 const adjusted={...employee,leaveBalanceAdjustments:adjustments};
 close(balance(adjusted,today).accrued-balance(employee,today).accrued,1.5);
 const snapshot={...adjusted,currentLeaveBalance:10,currentLeaveBalanceDate:today,currentLeaveBalanceAt:'2001-05-01T07:00:00Z'};
 close(balance(snapshot,today).accrued,9);
});
test('splits an imported balance using earned calendar days and preserves its exact total', () => {
  const result = balance({ ...employee, currentLeaveBalance: 10, currentLeaveBalanceDate: '2001-05-01' }, '2001-05-01');
  close(result.opening,10-121*21/365);close(result.current,121*21/365);assert.equal(result.accrued,10);
});
test('splits imported 30-day balance after 20 months with a 30-day allowance', () => {
  const result = balance({ ...employee, annualLeaveDays: 30, currentLeaveBalance: 30, currentLeaveBalanceDate: '2001-09-01' }, '2001-09-01');
  close(result.opening,30-244*30/365);close(result.current,244*30/365);assert.equal(result.accrued,30);
});
test('unused opening accumulates across anniversaries while the reference date advances', () => {
  const result = balance(employee, '2002-01-01');
  assert.equal(result.opening, 42);assert.equal(result.current,21/365);assert.equal(result.openingExpires,'2003-01-01');
  assert.equal(balance(employee, '2003-01-01').opening, 63);
});
test('reset and partial carryover policies', () => {
  assert.equal(balance(employee, '2001-01-01', [], { remaining: 'reset' }).opening, 0);
  assert.equal(balance(employee, '2001-01-01', [], { remaining: 'partial', carryoverDays: 5 }).opening, 5);
  assert.equal(balance(employee, '2002-01-01', [], { remaining: 'partial', carryoverDays: 5 }).opening, 10);
});
test('advance use makes earned balance negative but stays within full allowance', () => {
  const result = balance(employee, '2000-02-01', [leave('2000-01-02', '2000-01-06')]);
  close(result.accrued,32*21/366-5);assert.equal(result.available,16);
});
test('daily accrual, zero allowance and future joining dates', () => {
  assert.equal(balance(employee,'2000-02-01',[],{availability:'accrued'}).available,32*21/366);
  assert.equal(balance({ ...employee, annualLeaveDays: 0 }, '2001-05-01').available, 0);
  assert.equal(balance({ ...employee, joinDate: '2002-01-01' }, '2001-05-01').available, 0);
});
test('leap-day anniversary is clamped to February end', () => {
  assert.equal(balance({ ...employee, joinDate: '2000-02-29' }, '2001-02-28').opening, 21);
});
test('consumes opening first and does not repeat historical deductions after import', () => {
  const person = { ...employee, currentLeaveBalance: 10, currentLeaveBalanceDate: '2001-05-01' };
  const result = balance(person, '2001-05-03', [leave('2001-04-01', '2001-04-30'), leave('2001-05-02', '2001-05-03', { id: 'second' })]);
  close(result.opening,8-121*21/365);close(result.current,123*21/365);close(result.accrued,8+2*21/365);
});
test('reserves pending days and ignores already consumed approved days', () => {
  const requests = [leave('2001-04-01', undefined), leave('2001-05-03', '2001-05-04', { id: 'pending', status: 'Pending' })];
  assert.equal(annualLeaveRequired(requests, 'a', '2001-05-01', { date: '2001-05-05', end: '2001-05-05' }), 3);
});

test('approved bookings immediately reduce balance, shortening to two days restores 18', () => {
  const person = { ...employee, annualLeaveDays: 30, currentLeaveBalance: 30, currentLeaveBalanceDate: '2001-09-01' };
  const original = leave('2001-09-03', '2001-09-22', { decidedAt: '2001-09-02T10:00:00Z' });
  close(balance(person,'2001-09-02',[original]).accrued,10+30/365);
  close(balance(person,'2001-09-05',[{...original,end:'2001-09-04'}]).accrued,28+4*30/365);
});
test('refunds unused leave booked before an imported balance without double charging it', () => {
  const person = { ...employee, annualLeaveDays: 30, currentLeaveBalance: 10, currentLeaveBalanceDate: '2001-09-02' };
  const original = leave('2001-09-03', '2001-09-04', { decidedAt: '2001-09-01T10:00:00Z' });
  const cancellation = {staffId:'a',type:'Leave cancellation',status:'Approved',originalLeaveType:'Annual leave',
    originalApprovalAt:original.decidedAt,decidedAt:'2001-09-05T10:00:00Z',refundedDays:18};
  close(balance(person,'2001-09-05',[original,cancellation]).accrued,28+3*30/365);
});
test('negative imported balance remains a debt, accrues daily, and does not expire at anniversary',()=>{
 const person={...employee,currentLeaveBalance:-5,currentLeaveBalanceDate:'2001-05-01'};
 const initial=balance(person,'2001-05-01');assert.equal(initial.opening,0);assert.equal(initial.current,-5);assert.equal(initial.accrued,-5);
 close(balance(person,'2001-06-01').accrued,-5+31*21/365);
 const debt={...person,currentLeaveBalance:-30};close(balance(debt,'2002-01-01').accrued,-30+245*21/365);
 const zero={...person,annualLeaveDays:0};assert.equal(balance(zero,'2002-01-01').accrued,-5);
});

test('every contractual day earns an unrounded fraction; the last day is exactly the annual allowance',()=>{
 for(const [join,end,next,days] of [['2026-01-01','2026-12-31','2027-01-01',365],['2024-01-01','2024-12-31','2025-01-01',366],['2023-03-01','2024-02-29','2024-03-01',366]]) {
  for(const entitlement of [0,21,30]) {
   const person={id:'a',joinDate:join,annualLeaveDays:entitlement};
   assert.equal(balance(person,join).current,entitlement/days);
   assert.equal(balance(person,end).current,entitlement);
   assert.equal(balance(person,end,[],{availability:'accrued'}).available,entitlement);
   const rolled=balance(person,next);assert.equal(rolled.opening,entitlement);assert.equal(rolled.current,entitlement/365);
  }
 }
 const first=balance({...employee,joinDate:'2026-11-19'},'2026-11-19').current;
 assert.equal(first,21/365);assert.notEqual(first,Math.round(first*1e8)/1e8);
});

test('previous opening remains after the anniversary while the current year continues earning',()=>{
 const person={...employee,currentLeaveBalance:25,currentLeaveBalanceDate:'2001-12-31'};
 const last=balance(person,'2001-12-31');assert.equal(last.opening,4);assert.equal(last.current,21);
 const next=balance(person,'2002-01-01');assert.equal(next.opening,25);assert.equal(next.current,21/365);
});

test('imported balances on the joining date stay exact and then gain only subsequent daily accrual',()=>{
 for(const imported of [-5,0,10]) {
  const person={...employee,joinDate:'2026-11-19',currentLeaveBalance:imported,currentLeaveBalanceDate:'2026-11-19'};
  close(balance(person,'2026-11-19').accrued,imported);
  close(balance(person,'2026-11-20').accrued,imported+21/365);
 }
});

test('live entry preview splits imported balance, detects impossible surplus and preserves negative balances', async()=>{
 const {leaveBalancePreview}=await import('../public/leave-balance.js');
 const person={joinDate:'2024-11-19',annualLeaveDays:21,currentLeaveBalanceDate:'2026-11-19',currentLeaveBalance:10};
 const b=leaveBalancePreview(person,'2026-11-19').balance;
 assert.ok(Math.abs(b.current-21/365)<1e-10);assert.ok(Math.abs(b.opening-(10-21/365))<1e-10);
 assert.equal(b.openingExpires,'2027-11-19');assert.equal(b.currentExpires,'2028-11-19');
 assert.equal(leaveBalancePreview({...person,annualLeaveDays:30,currentLeaveBalance:60},'2026-11-19').balance.accrued,60);
 const surplus=leaveBalancePreview({...person,annualLeaveDays:30,currentLeaveBalance:61},'2026-11-19');
 assert.equal(surplus.exceedsAccrued,true);assert.ok(Math.abs(surplus.maximum-(60+30/365))<1e-10);
 assert.equal(leaveBalancePreview({...person,currentLeaveBalance:-5},'2026-11-19').balance.current,-5);
});
