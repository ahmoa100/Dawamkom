import test from 'node:test';
import assert from 'node:assert/strict';
import {createPunchAttemptJournal} from '../dawamkom-native/src/punch-attempt-journal.mjs';
import {recordNativePunch} from '../dawamkom-native/src/native-punch.mjs';
import {createPunchQueue} from '../dawamkom-native/src/punch-queue.mjs';

function storage(values=new Map()) {
  return {getItem:async k=>values.get(k)??null, setItem:async (k,v)=>values.set(k,v),
    removeItem:async k=>values.delete(k),getAllKeys:async()=>[...values.keys()]};
}
const today='2026-12-03', at=time=>Date.parse(today+'T'+time+':00+03:00');
const attempt=(id='a',time='09:00')=>({attemptId:id,kind:'in',capturedAt:at(time),platform:'ios · Phone'});
const site={latitude:28.4,longitude:36.5,radius:100};
const coordinates={latitude:site.latitude,longitude:site.longitude,accuracy:8};
const win={start:at('09:00'),end:at('17:00'),arrivalStart:at('08:30'),arrivalEnd:at('09:30'),departureStart:at('16:30'),departureEnd:at('17:30')};
const policy={staffId:'staff',today,serverNow:at('07:00'),expiresAt:at('23:59'),windows:[win],punches:[],locations:{[today]:{anywhere:false,sites:[site]}}};
const session={staffId:'staff',nextPunch:'in',hasLocations:true,punchWindows:[win],offlinePunchPolicy:policy};
function harness(options={}) {
  const mem=storage(),events=[],sent=[],ui=[];
  const journal=createPunchAttemptJournal(mem,'org','staff');
  const queue=createPunchQueue(mem,'org:staff');
  const input={session,attempt:attempt(),journal,queue,isCurrent:()=>true,locate:async()=>({coords:coordinates}),
    send:async b=>{sent.push(b);return {ok:true,saved:true,status:200};},
    feedback:(value,tone)=>ui.push([value,tone]),onQueued:async()=>ui.push('queued'),onSaved:async()=>ui.push('saved'),...options};
  return {input,events,sent,ui,queue,run:()=>recordNativePunch(input),async observations(){
    await journal.flush(async e=>{events.push(e);return {ok:true,attemptId:e.attemptId,stage:e.stage};});
    return events;
  }};
}

test('a tap interrupted before GPS survives restart, retries a lost acknowledgement, and never becomes an attendance submission', async ()=>{
  const disk=new Map(), first=createPunchAttemptJournal(storage(disk),'org','employee');
  await first.record(attempt(),'captured');
  const restarted=createPunchAttemptJournal(storage(disk),'org','employee'),seen=[];
  await restarted.flush(async e=>{seen.push(e);return {ok:true,attemptId:'other',stage:'captured'};});
  await restarted.flush(async e=>{seen.push(e);return {ok:true,attemptId:e.attemptId,stage:e.stage};});
  assert.equal(disk.size,0);
  assert.deepEqual(seen[0],seen[1]);
  assert.equal(seen[0].capturedAt,at('09:00'));assert.equal(seen[0].stage,'captured');
  assert.equal(seen[0].platform,'ios · Phone');assert.equal(seen[0].queuedStaffId,'employee');assert.equal(seen[0].latitude,undefined);
});

test('replay sends neither another employee’s attempts nor another workspace’s, and concurrent flushes share the first request',async ()=>{
  const disk=storage(),a=createPunchAttemptJournal(disk,'one','staff');
  await a.record(attempt(),'captured');
  await a.record(attempt(),'blocked','موقع غير متاح',{latitude:999,longitude:0,accuracy:1});
  const b=createPunchAttemptJournal(disk,'one','other'),c=createPunchAttemptJournal(disk,'two','staff');
  await b.flush(()=>assert.fail('cross-user send'));await c.flush(()=>assert.fail('cross-workspace send'));
  const sent=[];
  const send=async e=>{sent.push(e); return {ok:true,attemptId:e.attemptId,stage:e.stage};};
  await Promise.all([a.flush(send),a.flush(send)]);
  assert.deepEqual(sent.map(e=>e.stage),['captured','blocked']);assert.equal(sent[1].latitude,undefined);
});

test('valid offline punch and observations share one UUID, original time, GPS and one durable attendance write',async ()=>{
  const h=harness(); await h.run();
  const [tap,queued]=await h.observations(),[actual]=await h.queue.list();
  assert.equal(tap.stage,'captured');assert.equal(queued.stage,'queued');
  assert.equal(queued.attemptId,actual.id);assert.equal(tap.capturedAt,actual.capturedAt);
  assert.equal(queued.latitude,actual.latitude);assert.equal(queued.accuracy,8);
  assert.deepEqual(h.ui.filter(x=>typeof x==='string'),['queued']);assert.deepEqual(h.sent,[]);
});

for(const [name,options,reason] of [
  ['policy unavailable',{session:{...session,offlinePunchPolicy:null,offlineSnapshot:true}},/تحديث جدول/],
  ['outside shift',{attempt:attempt('b','11:00')},/خارج نافذة/],
  ['no configured site',{session:{...session,offlinePunchPolicy:{...policy,locations:{[today]:{anywhere:false,sites:[]}}}}},/لم تحدد الإدارة/],
  ['permission denied',{locate:async()=>{throw {code:1};}},/اسمح/],
  ['GPS timeout',{locate:async()=>{throw {code:3};}},/مهلة/],
  ['GPS unavailable',{locate:async()=>{throw {}; }},/تعذّر تحديد/],
  ['outside workplace',{locate:async()=>({coords:{...coordinates,latitude:30}})},/خارج موقع/],
  ['insufficient GPS precision',{locate:async()=>({coords:{...coordinates,accuracy:110}})},/دقة الموقع/],
]) {
  test('blocked native preflight records the tap and reason: '+name,async ()=>{
    const h=harness({...options});await h.run();
    const events=await h.observations();
    assert.deepEqual(events.map(e=>e.stage),['captured','blocked']);
    assert.match(events[1].reason,reason);
    assert.deepEqual(await h.queue.list(),[]);assert.deepEqual(h.sent,[]);
    if(name==='outside workplace')assert.equal(events[1].latitude,30);
  });
}

test('normal online Android/iOS fallback preserves server submission and never invents a second GPS lookup',async ()=>{
  let reads=0;
  const h=harness({queue:null,session:{...session,punchWindows:[],offlinePunchPolicy:null},locate:async()=>{reads++;return {coords:coordinates};}});
  await h.run();const events=await h.observations();
  assert.equal(reads,1);assert.equal(h.sent.length,1);assert.equal(h.sent[0].attemptId,'a');assert.equal(h.sent[0].queuedStaffId,'staff');
  assert.equal(h.sent[0].punchId,undefined);assert.equal(h.sent[0].capturedAt,undefined);
  assert.match(events[0].reason,/لا توجد نافذة/);assert.ok(h.ui.includes('saved'));
});

test('direct native punch blocks no configured locations, foreground permission denial and GPS failures',async ()=>{
  const cases=[
    [{session:{...session,hasLocations:false},locate:()=>assert.fail('do not request GPS without sites')},/لم تحدد الإدارة/],
    [{locate:async()=>{throw {code:1};}},/اسمح/],
    [{locate:async()=>{throw {code:3};}},/مهلة/],
    [{locate:async()=>{throw new Error('Location services off');}},/تعذّر تحديد/],
    [{locate:async()=>({coords:{latitude:NaN}})},/تعذّر تحديد/],
  ];
  for(const [options,reason] of cases) {
    const h=harness({queue:null,...options});
    await h.run();
    const events=await h.observations();
    assert.deepEqual(events.map(e=>e.stage),['captured','blocked']);
    assert.match(events[1].reason,reason);
    assert.match(h.ui.at(-1)[0][0],reason);
    assert.equal(h.ui.at(-1)[1],'error');
    assert.deepEqual(h.sent,[]);
    assert.ok(!h.ui.includes('saved') && !h.ui.includes('queued'));
  }
});

test('native anywhere punches skip foreground location permission and GPS in both paths',async ()=>{
  const anywhere={...policy,locations:{[today]:{anywhere:true,sites:[]}}};
  const options={session:{...session,hasLocations:false,punchFromAnywhere:true,offlinePunchPolicy:anywhere},
    locate:()=>assert.fail('do not ask location permission or GPS')};
  const direct=harness({...options,queue:null});
  await direct.run();
  assert.equal(direct.sent.length,1);
  assert.equal(direct.sent[0].latitude,undefined);
  assert.ok(direct.ui.includes('saved'));
  const buffered=harness(options);
  await buffered.run();
  assert.equal((await buffered.queue.list()).length,1);
  assert.equal((await buffered.queue.list())[0].latitude,undefined);
  assert.deepEqual(buffered.sent,[]);
  assert.ok(buffered.ui.includes('queued'));
});

test('failed online delivery is uncertain while a server rejection is attributed to the same observed tap',async ()=>{
  for(const [send,reason] of [[async()=>{throw Error('offline');},/تعذّر/],[async()=>({ok:false,status:400,error:'Synthetic rejection'}),/Synthetic rejection/]]){
    const h=harness({queue:null,send});await h.run();const events=await h.observations();
    assert.deepEqual(events.map(e=>e.stage),['captured','failed']);
    assert.match(events[1].reason,reason);assert.equal(events[1].longitude,coordinates.longitude);assert.ok(!h.ui.includes('saved'));
  }
});

test('a device observation storage failure does not block valid attendance, and a changed employee never sends a late punch',async ()=>{
  const h=harness({journal:{record:async()=>{throw Error('storage');}}});await h.run();assert.equal((await h.queue.list()).length,1);
  let active=true;
  const switched=harness({queue:null,isCurrent:()=>active,locate:async()=>{active=false;return {coords:coordinates};}});
  await switched.run();assert.equal(switched.sent.length,0);assert.ok(!switched.ui.includes('saved'));
});
