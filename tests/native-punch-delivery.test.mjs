import assert from 'node:assert/strict';
import test from 'node:test';
import {createPunchQueue} from '../dawamkom-native/src/punch-queue.mjs';
import {deliverQueuedPunch} from '../dawamkom-native/src/punch-delivery.mjs';
import {recordNativePunch} from '../dawamkom-native/src/native-punch.mjs';
import {punchMessages, queuedPunchRejection} from '../dawamkom-native/src/punch-feedback.js';

const companyId = 'workspace', staffId = 'employee';
const capturedAt = Date.parse('2026-12-09T06:00:00Z');
const id = '6c6a4170-f2b4-42ef-a01b-eef82e48dcd8';
const success = {ok:true,saved:true,punchTime:new Date(capturedAt).toISOString(),
  receipt:{id,status:'accepted',receivedAt:new Date(capturedAt+10000).toISOString()}};
const account = companyId + ':' + staffId;
const disk = (values = new Map()) => ({getItem:async key=>values.get(key)??null,setItem:async (key,value)=>{values.set(key,value);}});
const send = (request, isCurrent=()=>true) => (item,fresh) =>
  deliverQueuedPunch(item,{request,companyId,staffId,isCurrent,fresh});

async function capture(queue, onQueued, kind='in', attemptId=id) {
  const window = {start:capturedAt,end:capturedAt+8*3600000,arrivalStart:capturedAt-1800000,
    arrivalEnd:capturedAt+1800000,departureStart:capturedAt+7*3600000,departureEnd:capturedAt+9*3600000};
  await recordNativePunch({queue,companyId,session:{staffId,nextPunch:kind,punchWindows:kind==='in'?[window]:[],hasLocations:true},
    attempt:{attemptId,capturedAt,platform:'ios'},locate:async()=>({coords:{latitude:28.4,longitude:36.5,accuracy:8}}),
    isCurrent:()=>true,feedback:(messages,tone)=>assert.equal(tone,'pending'),onQueued});
}

test('a request that never reaches the server is retried with the original durable payload after restart', async () => {
  const storage=disk(), queue=createPunchQueue(storage,account), posts=[], stages=[];
  await capture(queue,()=>stages.push('pending'));
  await queue.flush(send(async(action,body)=>{
    assert.equal(action,'punch-delivery');
    const stored=JSON.parse(await storage.getItem('dawamkom:punch-queue:'+account))[0];
    assert.equal(stored.id,id);
    assert.equal(stored.staffId,staffId);
    assert.equal(stored.companyId,companyId);
    assert.equal(stored.capturedAt,capturedAt);
    assert.equal(stored.shiftStart,capturedAt);
    assert.equal(stored.accuracy,8);
    posts.push(body);
    throw new Error('offline before delivery');
  }),()=>assert.fail('no receipt'));
  assert.deepEqual(stages,['pending']);
  const restarted=createPunchQueue({...storage},account);
  assert.equal((await restarted.last()).id,id);
  const checks=[];
  await restarted.flush(send(async(action,body)=>{
    if (!body) { checks.push(action);return {ok:true,receipt:null}; }
    posts.push(body);return success;
  }),receipt=>stages.push(receipt.status));
  assert.deepEqual(checks,['punch-delivery?punchId='+id+'&staffId='+staffId]);
  assert.deepEqual(posts,[posts[0],posts[0]]);
  assert.deepEqual(stages,['pending','accepted']);
  assert.deepEqual(await restarted.list(),[]);
  assert.equal((await restarted.snapshot()).receipts[0].punchTime,success.punchTime);
});

test('a lost response reconciles by ID without resending, and another account cannot flush the punch', async () => {
  const storage=disk(), queue=createPunchQueue(storage,account);
  await capture(queue,()=>{},'out');
  let committed;
  await queue.flush(send(async(action,body)=>{committed=body;throw Error('response lost');}));
  assert.equal(committed.kind,'out');
  assert.equal(committed.punchId,id);
  const restarted=createPunchQueue({...storage},account);
  await createPunchQueue(storage,companyId+':other').flush(()=>assert.fail('different account'));
  await restarted.flush(send(()=>assert.fail('signed-out account'),()=>false));
  assert.equal((await restarted.last()).id,id);
  let current=true;
  await restarted.flush(send(async(action,body)=>{
    assert.equal(body,undefined);
    current=false;return {ok:true,receipt:null};
  },()=>current));
  assert.equal((await restarted.last()).id,id);
  await restarted.flush(send(async(action,body)=>{
    assert.match(action,/punchId=/);
    assert.equal(body,undefined);
    return success;
  }));
  assert.equal((await restarted.snapshot()).receipts[0].status,'accepted');
});

test('only a definitive receipt retires a pending punch and a rejection supplies a localized reason', async () => {
  const queue=createPunchQueue(disk(),account);
  const feedback=[];
  await capture(queue,()=>feedback.push(punchMessages.pendingSync[1]));
  await queue.flush(send(async()=>({ok:false,status:503,error:'Temporary failure'})));
  assert.equal((await queue.last()).id,id);
  await queue.flush(send(async(action,body)=>body ? {...success,punchTime:new Date(capturedAt+1).toISOString()} : {ok:true,receipt:null}));
  assert.equal((await queue.last()).id,id);
  const error='Outside the punch time window.';
  await queue.flush(send(async(action,body)=>body ? {ok:true,receipt:{id,status:'rejected',error,receivedAt:success.receipt.receivedAt}} : {ok:true,receipt:null}),
    receipt=>feedback.push(queuedPunchRejection(receipt.error)[1]));
  assert.equal(await queue.last(),undefined);
  assert.deepEqual(feedback,[punchMessages.pendingSync[1],punchMessages.outside[1]]);
  assert.equal((await queue.snapshot()).receipts[0].status,'rejected');
});
