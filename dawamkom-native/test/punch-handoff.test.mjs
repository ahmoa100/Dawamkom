import assert from 'node:assert/strict';
import test from 'node:test';
import {createPunchQueue} from '../src/punch-queue.mjs';
import {offlinePunchPlan} from '../src/offline-punch-eligibility.mjs';
import {attendanceState,teamAttendanceCard} from '../src/attendance-model.mjs';

const day='2026-12-06';
const at=time=>Date.parse(`${day}T${time}:00+03:00`);
const shift={start:at('09:00'),end:at('17:00'),arrivalStart:at('08:30'),arrivalEnd:at('09:30'),
  departureStart:at('17:00'),departureEnd:at('17:30')};
const clockIn={id:'test-in',kind:'in',capturedAt:at('09:20'),shiftStart:shift.start,shiftEnd:shift.end};
const clockOut={...clockIn,id:'test-out',kind:'out',capturedAt:at('17:00')};
const stored=(files, failWrite=false)=>({
  getItem:async key=>files.get(key)??null,
  setItem:async(key,value)=>{if(!failWrite)files.set(key,value);},
});
const accepted=item=>({id:item.id,status:'accepted',punchTime:new Date(item.capturedAt).toISOString()});

test('native queue requires read-back proof before a local save is confirmed',async()=>{
  const files=new Map();
  const failed=createPunchQueue(stored(files,true),'test');
  await assert.rejects(failed.enqueue(clockIn),/verify punch storage/);
  assert.deepEqual(await failed.list(),[]);
  const queue=createPunchQueue(stored(files),'test');
  await queue.enqueue(clockIn);
  await queue.enqueue(clockIn);
  await assert.rejects(queue.enqueue({...clockIn,capturedAt:at('09:21')}),/Conflicting punch ID/);
  assert.deepEqual(await createPunchQueue(stored(files),'test').list(),[clockIn]);
});

test('both stored punches survive reopening and a lost receipt after both windows close',async()=>{
  const files=new Map(), initial=createPunchQueue(stored(files),'test');
  const policy={staffId:'staff',today:day,serverNow:at('08:00'),expiresAt:at('23:59'),windows:[shift],
    punches:[],locations:{[day]:{anywhere:true,sites:[]}}};
  assert.equal(offlinePunchPlan(policy,await initial.snapshot(),clockIn.capturedAt,'staff').timing.allowed,true);
  await initial.enqueue(clockIn);
  assert.equal(offlinePunchPlan(policy,await initial.snapshot(),clockOut.capturedAt,'staff').timing.allowed,true);
  await initial.enqueue(clockOut);
  const reloaded=createPunchQueue(stored(files),'test');
  assert.equal(offlinePunchPlan(policy,await reloaded.snapshot(),at('18:00'),'staff').timing.allowed,false);
  const received=new Map();
  const attempts=[];
  await reloaded.flush(item=>{
    attempts.push(item);
    received.set(item.id,accepted(item));
    throw new Error('Reply lost after the server saved the arrival');
  });
  await reloaded.flush(item=>({...accepted(item),punchTime:undefined}));
  assert.deepEqual(await reloaded.list(),[clockIn,clockOut]);
  await reloaded.flush(item=>{
    attempts.push(item);
    if(!received.has(item.id))received.set(item.id,accepted(item));
    return received.get(item.id);
  });
  assert.deepEqual(attempts,[clockIn,clockIn,clockOut]);
  assert.deepEqual(await reloaded.list(),[]);
  assert.deepEqual([...received.values()],[accepted(clockIn),accepted(clockOut)]);
});

test('home and team stop the clock at checkout cutoff without inventing a departure',()=>{
  const session={today:day,shiftStartsAt:new Date(shift.start).toISOString(),shiftEndsAt:shift.end,punchedInAt:accepted(clockIn).punchTime,
    arrivalClosesAt:shift.arrivalEnd+1,departureClosesAt:shift.departureEnd+1,punchWindows:[shift]};
  const punches={day,arrival:{time:session.punchedInAt},departure:null};
  assert.equal(attendanceState(session,at('17:00'),punches).elapsed,460);
  assert.equal(attendanceState(session,shift.departureEnd,punches).elapsed,490);
  const after=attendanceState(session,shift.departureEnd+1,punches);
  assert.equal(after.working,false);
  assert.equal(after.checkoutMissing,true);
  assert.equal(after.logs.departure,null);
  assert.equal(after.elapsed,0);
  assert.equal(attendanceState({...session,punchedInAt:null},shift.arrivalEnd+1,null).absent,true);
  assert.equal(teamAttendanceCard([{kind:'in',lateArrival:true}], 'Incomplete record').status,'incomplete');
  assert.equal(teamAttendanceCard([{kind:'in',lateArrival:true},{kind:'out'}], 'Present').status,'late');
});
