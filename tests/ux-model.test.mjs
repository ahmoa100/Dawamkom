import test from 'node:test';
import assert from 'node:assert/strict';
import { approvedLeaveTypesOn, attendanceReader, attendanceState, compareAttendanceRows, normalizeSearch, bankPaymentIssues, scheduleWeekPlan } from '../public/ux-model.js';

test('approved Jisr history applies only to the matching employee and inclusive leave dates',()=>{
  const first={id:'first',branchId:'men',historicalLeave:[{source:'jisr',type:'سنوية',date:'2026-11-10',end:'2026-11-11'}]};
  const second={id:'second',branchId:'women',historicalLeave:[{source:'jisr',type:'إجازات مرضية - قديمة',date:'2026-11-12'}]};
  const workspace={staff:[first,second],requests:[],leaveTypes:[]};
  assert.deepEqual(approvedLeaveTypesOn(workspace,'first','2026-11-11'),['Annual leave']);
  assert.deepEqual(approvedLeaveTypesOn(workspace,'second','2026-11-12'),['Sick leave']);
  assert.deepEqual(approvedLeaveTypesOn(workspace,'first','2026-11-12'),[]);
  assert.deepEqual(workspace.requests,[]);
});

test('attendance sorts present first and groups matching schedules by start time', () => {
  const morning = {id:'morning', start:'08:00', end:'12:00'};
  const evening = {id:'evening', start:'16:00', end:'20:00'};
  const rows = [
    {id:'none', status:'Not required', scheduled:[]},
    {id:'pm', status:'Present', scheduled:[evening]},
    {id:'split', status:'Working', scheduled:[morning, evening]},
    {id:'am', status:'Present', scheduled:[morning]},
    {id:'am2', status:'Absent', scheduled:[morning]},
  ];
  const sorted = key => rows.toSorted((a,b) => compareAttendanceRows(a,b,key)).map(row => row.id);
  assert.deepEqual(sorted('status'), ['pm','am','split','am2','none']);
  assert.deepEqual(sorted('schedule'), ['am','am2','split','pm','none']);
});

test('attendance labels approved leave by type and respects the effective end date', () => {
  const leaveTypes = ['Annual leave', 'Sick leave'];
  const leave = {staffId:'s', type:'Annual leave', status:'Approved', date:'2026-11-19', end:'2026-11-20'};
  const workspace = {leaveTypes, requests:[leave, {...leave, type:'Sick leave', status:'Pending'}, {...leave, staffId:'other'}]};
  assert.deepEqual(approvedLeaveTypesOn(workspace, 's', '2026-11-20'), ['Annual leave']);
  assert.deepEqual(approvedLeaveTypesOn(workspace, 's', '2026-11-21'), []);
});
const person = { id: 'a', periodIds: ['shift'] };
const workspace = { staff: [person], workSchedule: { days: [0,1,2,3,4,5,6] }, workPeriods: [
  { id: 'shift', start: '09:00', end: '17:00', departure: { after: 30 } },
], punches: [], requests: [], leaveTypes: ['Annual leave'] };
const at = clock => Date.parse('2026-11-19T' + clock + ':00+03:00');
test('attendance distinguishes future, waiting, final absence and approved leave', () => {
  assert.equal(attendanceState(workspace, person, '2026-11-19', at('08:59')), 'Not started');
  assert.equal(attendanceState(workspace, person, '2026-11-19', at('09:00')), 'Awaiting clock-in');
  assert.equal(attendanceState(workspace, person, '2026-11-19', at('17:30')), 'Awaiting clock-in');
  assert.equal(attendanceState(workspace, person, '2026-11-19', at('17:31')), 'Absent');
  assert.equal(attendanceState({...workspace,requests:[{staffId:'a',type:'Annual leave',status:'Approved',date:'2026-11-19',end:'2026-11-20'}]},person,'2026-11-19',at('18:00')), 'Approved leave');
});
test('overnight shifts remain in progress through the checkout window', () => {
  const night = {...workspace,workPeriods:[{id:'shift',start:'22:00',end:'06:00'}],punches:[{staffId:'a',date:'2026-11-19',kind:'in',time:'2026-11-19T22:00:00+03:00'}]};
  assert.equal(attendanceState(night,person,'2026-11-19',Date.parse('2026-11-20T03:00:00+03:00')),'Working');
  assert.equal(attendanceState(night,person,'2026-11-19',Date.parse('2026-11-20T07:00:00+03:00')),'Working');
  assert.equal(attendanceState(night,person,'2026-11-19',Date.parse('2026-11-20T07:00:00.001+03:00')),'Incomplete record');
  night.punches.push({staffId:'a',date:'2026-11-20',kind:'out',time:'2026-11-20T06:00:00+03:00'});
  assert.equal(attendanceState(night,person,'2026-11-19',Date.parse('2026-11-20T07:00:00+03:00')),'Present');
});
test('a missing departure becomes incomplete after the checkout window, including approved early departure', () => {
  const day='2026-11-19';
  const punch=(kind,time)=>({staffId:'a',kind,date:day,time:day+'T'+time+':00+03:00',shiftStart:at('09:00')});
  for (const [kind,clock] of [['in','08:58'],['out','16:30']]) {
    const input={...workspace,punches:[punch(kind,clock)]};
    const read=attendanceReader(input, person);
    if(kind==='in'){
      assert.equal(read(day,at(clock)).shifts[0].status,'pending');
      assert.equal(read(day,at('09:00')).shifts[0].status,'working');
    }
    const boundary=kind==='in'?at('17:30')+1:at('17:00');
    const before=read(day,boundary-1), after=read(day,boundary);
    assert.equal(before.shifts[0].status,kind==='in'?'working':'pending');
    assert.deepEqual(before.missingKinds,[]);
    assert.equal(after.status,'Incomplete record');assert.equal(after.shifts[0].status,'incomplete');
    assert.deepEqual(after.missingKinds,kind==='in'?['out']:['in']);assert.equal(after.workedMinutes,0);
    const permission={staffId:'a',type:'Attendance excuse',excuseType:'Early departure',date:day,excuseTime:'16:30'};
    for(const status of ['Pending','Approved','Declined']){
      const approved=attendanceReader({...input,requests:[{...permission,status}]},person)(day,boundary);
      assert.equal(approved.status,'Incomplete record');
      assert.equal(approved.shifts[0].departureExcused,false);
      assert.equal(approved.workedMinutes,0);assert.deepEqual(approved.records,input.punches);
    }
  }
});
test('completed periods, active work and earlier missing punches are distinct on split shifts', () => {
  const day='2026-11-19';
  const worker={...person,periodIds:['am','pm']};
  const split={...workspace,workPeriods:[{id:'am',start:'09:00',end:'12:00'},{id:'pm',start:'16:00',end:'20:00'}]};
  const punch=(kind,time,shift)=>({staffId:'a',kind,date:day,time:day+'T'+time+':00+03:00',shiftStart:at(shift)});
  const morning=[punch('in','09:00','09:00'),punch('out','12:00','09:00')];
  const read=items=>attendanceReader({...split,punches:items},worker);
  assert.equal(read(morning)(day,at('14:00')).status,'Between shifts');
  assert.equal(read(morning)(day,at('16:10')).status,'Awaiting clock-in');
  const afternoon=punch('in','16:00','16:00');
  const active=read([...morning,afternoon])(day,at('16:10'));
  assert.equal(active.status,'Working');assert.equal(active.workedMinutes,180);
  const mixed=read([morning[0],afternoon])(day,at('16:10'));
  assert.equal(mixed.status,'Incomplete record');assert.deepEqual(mixed.shifts.map(g=>g.status),['incomplete','working']);
  assert.deepEqual(mixed.missingKinds,['out']);assert.equal(mixed.workedMinutes,0);
});
test('flexible periods use actual open sessions, retain earned time, and separate shortfalls from missing punches', () => {
  const day='2026-11-19';
  const flex={...workspace,workPeriods:[{id:'shift',kind:'flexible',start:'09:00',end:'17:00',duration:240}]};
  const pair=[['in','09:00'],['out','10:00']];
  const read=(rows,clock)=>attendanceReader({...flex,punches:rows.map(([kind,time])=>({
    staffId:'a',kind,date:day,time:day+'T'+time+':00+03:00',shiftStart:at('09:00')
  }))},person)(day,at(clock));
  const resting=read(pair,'11:00');
  assert.equal(resting.shifts[0].status,'pending');assert.equal(resting.workedMinutes,60);
  const reopened=read([...pair,['in','14:00']],'16:00');
  assert.equal(reopened.status,'Working');assert.equal(reopened.workedMinutes,60);
  const closed=read(pair,'17:00');
  assert.equal(closed.status,'Insufficient hours');assert.equal(closed.shifts[0].status,'shortfall');
  assert.equal(closed.shifts[0].shortfall,180);assert.deepEqual(closed.missingKinds,[]);
  const complete=read([...pair,['in','14:00'],['out','17:00']],'17:00');
  assert.equal(complete.status,'Present');assert.equal(complete.workedMinutes,240);
});
test('a missing punch takes precedence over a separate hours shortfall on the same workday',()=>{
  const day='2026-11-19',worker={...person,periodIds:['am','pm']};
  const periods=[{id:'am',kind:'flexible',start:'09:00',end:'13:00',duration:180},{id:'pm',start:'16:00',end:'20:00'}];
  const punches=[['in','09:00','09:00'],['out','10:00','09:00'],['in','16:00','16:00']].map(([kind,time,start])=>({
    staffId:'a',kind,date:day,time:day+'T'+time+':00+03:00',shiftStart:at(start)
  }));
  const dayResult=attendanceReader({...workspace,workPeriods:periods,punches},worker)(day,at('21:00')+1);
  assert.equal(dayResult.status,'Incomplete record');assert.deepEqual(dayResult.shifts.map(g=>g.status),['shortfall','incomplete']);
  assert.deepEqual(dayResult.missingKinds,['out']);assert.equal(dayResult.workedMinutes,60);
});
test('search normalizes Arabic and week copy respects per-day overrides', () => {
  assert.equal(normalizeSearch('أَحْمَد  علي'), normalizeSearch('احمد علي'));
  const plan = scheduleWeekPlan({...workspace,workAssignments:[{staffId:'a',date:'2026-11-12',periodId:null}]},['a'],'2026-11-19',{copy:true});
  assert.equal(plan.length,7);assert.deepEqual(plan[0].periodIds,[]);assert.equal(plan[0].restDay,true);
  assert.deepEqual(plan[1].periodIds,['shift']);
});
test('bank preflight reports every missing field and accepts matching template data', () => {
  assert.equal(bankPaymentIssues([{staffId:'a'}],'snb')[0].fields.length,5);
  assert.deepEqual(bankPaymentIssues([{staffId:'a',nameEn:'Test',payment:{account:'SA'+'1'.repeat(22),identity:'1'.repeat(10),bankCode:'NCBK',address:'Tabuk'}}],'snb'),[]);
});

test('an approved late arrival covers the matching missing arrival only after a recorded checkout and shift closure', () => {
  const day='2026-11-19', worker={...person,periodIds:['am','pm']};
  const workPeriods=[{id:'am',start:'10:00',end:'13:00'},{id:'pm',start:'17:00',end:'22:00'}];
  const punch=(kind,time,shift)=>({staffId:'a',kind,date:day,time:day+'T'+time+':00+03:00',shiftStart:at(shift)});
  const punches=[punch('in','10:00','10:00'),punch('out','13:00','10:00'),punch('out','22:00','17:00')];
  const permission={staffId:'a',type:'Attendance excuse',excuseType:'Late arrival',status:'Approved',date:day,excuseTime:'17:30'};
  const run=(request=permission,rows=punches,now=at('22:00'))=>attendanceReader({...workspace,workPeriods,punches:rows,requests:[request]},worker)(day,now);
  const result=run();
  assert.equal(result.status,'Present');
  assert.deepEqual(result.shifts.map(shift=>[shift.status,shift.arrivalExcused]),[['complete',false],['complete',true]]);
  assert.deepEqual(result.missingKinds,[]);
  assert.equal(result.workedMinutes,180);
  assert.deepEqual(result.records,punches);
  assert.equal(run(permission,punches,at('21:59')).complete,false);
  for (const invalid of [{status:'Pending'},{status:'Declined'},{excuseTime:'11:00'},{excuseTime:'15:00'},{excuseTime:undefined},{excuseType:'During work'}]) {
    const unexcused=run({...permission,...invalid});
    assert.equal(unexcused.status,'Incomplete record');
    assert.deepEqual(unexcused.missingKinds,['in']);
  }
  assert.equal(run(permission,punches.slice(0,2),at('23:01')).complete,false);
  assert.equal(run(permission,[...punches.slice(0,2),punch('out','17:20','17:00')]).complete,false);
  assert.equal(run(permission,[punches[0],punches[2]]).complete,false);
});
