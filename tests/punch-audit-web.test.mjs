import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createPunchAudit} from '../public/punch-audit.js';
import {submitPunch} from '../public/punch-feedback.js';

function storage(){
  const rows=new Map();
  return {get length(){return rows.size;},getItem:key=>rows.get(key)??null,key:i=>[...rows.keys()][i],
    setItem:(key,value)=>rows.set(key,value),removeItem:key=>rows.delete(key)};
}
const scope={companyId:'company-a',staffId:'person-1',platform:'web'};
const ack=async body=>({ok:true,attemptId:body.attemptId,stage:body.stage});

test('a captured tap and a local GPS rejection survive reopening and sync to diagnostics once under the same ID',async()=>{
  const local=storage(), delivered=[];
  let validationStarted=false;
  const options={storage:()=>local,getScope:()=>scope,send:async body=>{delivered.push(body);return ack(body);}};
  const audit=createPunchAudit(options);
  const attempt=audit.begin('out',1000);
  assert.equal(local.length,1);
  await submitPunch({timing:{kind:'out',allowed:true},anywhere:false,hasLocations:true,sites:[{latitude:24,longitude:46,radius:50}],
    online:false,locate:async()=>{validationStarted=true;return {coords:{latitude:25,longitude:46,accuracy:5}};},
    enqueue:()=>assert.fail('a refused punch must not enter the attendance queue'),send:()=>assert.fail(),feedback(){},observe:attempt.observe});
  assert.ok(validationStarted);
  assert.equal(local.length,2);
  const reopened=createPunchAudit(options);
  await reopened.flush();await reopened.flush();
  assert.deepEqual(delivered.map(x=>[x.stage,x.attemptId,x.staffId,x.kind]),['captured','blocked'].map(stage=>[stage,attempt.attemptId,scope.staffId,'out']));
  assert.match(delivered[1].reason,/outside/i);
  assert.equal(delivered[1].latitude,25);assert.equal(delivered[1].accuracy,5);
  assert.equal(local.length,0);
});

test('each preflight exit reports its reason without changing punch feedback or submission',async()=>{
  const sites=[{latitude:24,longitude:46,radius:50}];
  const base={timing:{allowed:true,kind:'in'},anywhere:true,online:true,hasLocations:true,sites,feedback(){},
    locate:async()=>({coords:{latitude:24,longitude:46,accuracy:1}}),enqueue:()=>assert.fail(),send:()=>assert.fail()};
  for(const [change,stage,reason] of [
    [{enqueue:undefined,online:false},'blocked',/offline/i],
    [{timing:{kind:'in',allowed:false}},'blocked',/time window/i],
    [{timing:{kind:'in',allowed:true,cooldown:true}},'blocked',/wait/i],
    [{anywhere:false,hasLocations:false},'blocked',/not configured/i],
    [{anywhere:false,locate:async()=>{throw {code:1}}},'blocked',/location access/i],
    [{anywhere:false,locate:async()=>{throw {code:3}}},'blocked',/timed out/i],
    [{anywhere:false,locate:async()=>{throw {code:2}}},'blocked',/unavailable/i],
    [{anywhere:false,locate:async()=>({coords:{latitude:24,longitude:46,accuracy:100}})},'blocked',/accuracy/i],
    [{alreadyQueued:true},'blocked',/already/i],
    [{enqueue:()=>{throw Error('quota')}},'failed',/save/i],
    [{enqueue:undefined,send:async()=>{throw Error('network')}},'failed',/response/i],
    [{enqueue:undefined,send:async()=>({ok:true,saved:false})},'failed',/response/i],
  ]){
    const seen=[];
    await submitPunch({...base,...change,observe:(...args)=>seen.push(args)});
    assert.equal(seen.length,1);assert.equal(seen[0][0],stage);assert.match(seen[0][1],reason);
  }
  const queued=[],observed=[];
  await submitPunch({...base,capturedAt:1000,enqueue:row=>queued.push(row),observe:(...args)=>observed.push(args)});
  assert.equal(queued.length,1);assert.deepEqual(observed.map(args=>args[0]),['queued']);
});

test('unconfirmed acknowledgements retry, cross-account items stay private, native acks identify the exact stage',async()=>{
  const local=storage(),delivered=[],nativeAcks=[];
  let current=scope,confirmed=false;
  const audit=createPunchAudit({storage:()=>local,getScope:()=>current,acknowledge:(...args)=>nativeAcks.push(args),
    send:async body=>{delivered.push(body);return confirmed?ack(body):{ok:true,attemptId:body.attemptId,stage:'wrong'};}});
  const id=randomUUID(),entry={...scope,platform:'ios',attemptId:id,kind:'in',capturedAt:1000,observedAt:1000,stage:'captured'};
  audit.restore([entry,{...entry,staffId:'another'}, {...entry,companyId:'another'}]);
  await audit.flush();assert.equal(local.length,1);assert.equal(nativeAcks.length,0);
  current={...scope,staffId:'another'};await audit.flush();assert.equal(delivered.length,1);
  current=scope;confirmed=true;audit.restore([{...entry,stage:'blocked',reason:'Location disabled'}]);
  await audit.flush();
  assert.equal(local.length,0);
  assert.deepEqual(nativeAcks.map(([,acks])=>acks[0]),['captured','blocked'].map(stage=>({attemptId:id,stage})));
});

test('storage failure keeps a deliverable audit in memory without interrupting the normal action',async()=>{
  const log=[];
  const audit=createPunchAudit({getScope:()=>scope,storage:()=>{throw Error('unavailable')},send:async body=>{log.push(body);return ack(body);}});
  const attempt=audit.begin('in',500);
  attempt.observe('failed','Location unavailable');
  await audit.flush();await audit.flush();
  assert.deepEqual(log.map(item=>item.stage),['captured','failed']);
});

test('one flush drains multiple batches, including an outcome observed while a capture was being sent',async()=>{
  const local=storage(),records=[];
  let active;
  const audit=createPunchAudit({storage:()=>local,getScope:()=>scope,send:async body=>{
    records.push(body);if(records.length===1)active.observe('blocked','Outside workplace');return ack(body);
  }});
  for(let i=0;i<55;i++)active=audit.begin('in',1000+i);
  await audit.flush();
  assert.equal(records.length,56);
  assert.equal(records.filter(x=>x.stage==='blocked').length,1);
  assert.equal(local.length,0);
});

test('an uncertain queued sync is linked to the original tap and cannot replay attendance',async()=>{
  const local=storage(),seen=[];
  const audit=createPunchAudit({storage:()=>local,getScope:()=>scope,send:async item=>{seen.push(item);return ack(item);}});
  const punch={punchId:randomUUID(),queuedStaffId:scope.staffId,kind:'out',capturedAt:1000};
  audit.unconfirmedQueued({...punch,queuedStaffId:'other'},'Wrong identity');
  audit.unconfirmedQueued(punch,'Connection dropped');
  await audit.flush();
  assert.equal(seen.length,1);assert.equal(seen[0].attemptId,punch.punchId);assert.equal(seen[0].stage,'failed');
  assert.ok(!('punchId' in seen[0]));
});
