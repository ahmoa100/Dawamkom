import test from 'node:test';
import assert from 'node:assert/strict';
import {createReviewOutbox} from '../dawamkom-native/src/review-outbox.mjs';
import {listenForNotificationTaps, notificationTarget} from '../dawamkom-native/src/notification-target.mjs';

const settle = () => new Promise(done => setImmediate(done));
function memory() {
  const records = new Map();
  return {getAllKeys: async () => [...records.keys()], getItem: async key => records.get(key),
    setItem: async (key, value) => records.set(key,value), removeItem: async key => records.delete(key)};
}
const row = {id: 'req-8', type: 'Missed punch', approvalIndex: 1};
const opts = {scope: 'workspace-a', actor: 'reviewer-a', update() {}, finish() {}, uuid: () => 'unique-key', later: () => 0, cancel() {}};

test('force quit before acknowledgement restores the same durable reviewer intent and stage in the same account', async () => {
  const storage = memory(), sent = [];
  const first = createReviewOutbox({...opts,storage,send: async body => {
    sent.push(body); assert.equal((await storage.getAllKeys()).length,1); throw Error('offline');
  }});
  await first.decide(row, 'Approved'); await settle(); first.stop();
  const other = createReviewOutbox({...opts,scope:'workspace-b',storage,send:async () => assert.fail('wrong tenant')});
  await other.restore(); other.stop();
  const resumed = createReviewOutbox({...opts,storage,send: async body => {sent.push(body); return {state:'forwarded'};}});
  await resumed.restore(); await settle();
  assert.deepEqual(sent[0],sent[1]); assert.equal(sent[0].stage,1); assert.equal(sent[0].correctionApproval,true);
  assert.deepEqual(await storage.getAllKeys(),[]);
});

test('server acknowledgement starts the undo window, preserves full browser decision identity and persists a cancellation', async () => {
  const storage = memory(), states=[], sent=[], results=[];
  const outbox = createReviewOutbox({...opts,storage,update:items=>states.push(items),finish:s=>results.push(s),
    send: async body => {sent.push(body); return body.operation === 'undo' ? {state:'undone'} : {state:'queued',now:1,runAt:4001};}});
  await outbox.decide({...row,browser:true,staffId:'applicant'},'Declined','Evidence missing'); await settle();
  assert.equal(states.at(-1)[0].state,'queued');
  await outbox.undo(row.id); await settle();
  assert.deepEqual(sent[1],{...sent[0],operation:'undo'});
  assert.equal(sent[1].staffId,'applicant'); assert.equal(sent[1].rejectionNote,'Evidence missing');
  assert.equal(sent[1].correctionApproval,false); assert.deepEqual(results,['undone']); assert.deepEqual(await storage.getAllKeys(),[]);
});

test('failure to persist the intention never sends a decision or shows a saved state', async () => {
  const storage = {...memory(),setItem:async () => {throw Error('storage unavailable');}};
  const outbox = createReviewOutbox({...opts,storage,send:()=>assert.fail('sent unsaved decision'),update:()=>assert.fail('showed unsaved decision')});
  await assert.rejects(outbox.decide(row, 'Approved'),/storage/);
});

test('a tap and a foreground event during startup preserve an earlier opposite decision and its idempotency key', async () => {
  const storage = memory(), first = createReviewOutbox({...opts, storage, send: async () => {throw Error('offline');}});
  await first.decide(row,'Approved'); await settle(); first.stop();
  const recorded = await storage.getAllKeys();
  let unblock, enumerated=0;
  const gated = {...storage, getAllKeys: () => {enumerated++; return new Promise(done => {unblock=()=>done(recorded);});}};
  const sent=[];
  const next = createReviewOutbox({...opts, storage:gated, uuid:()=>'new-incorrect-key', send: async data => {
    sent.push(data); return {state:'queued',now:100,runAt:4000};
  }});
  const restore=next.restore(), tap=next.decide(row,'Declined','Different choice'), foreground=next.resume();
  assert.equal(enumerated,1); assert.deepEqual(sent,[]); unblock();
  await Promise.all([restore,tap,foreground]); await settle();
  assert.equal(sent.length,1); assert.equal(sent[0].status,'Approved'); assert.equal(sent[0].key,'unique-key');
  assert.deepEqual(await storage.getAllKeys(),recorded); next.stop();
  const replaced=createReviewOutbox({...opts,storage:gated,send:()=>assert.fail('account changed')});
  const prior=replaced.decide(row,'Declined'); replaced.stop(); unblock(); await prior;
});

test('personal pushes carry their own request and company; listener, cold-start response and ordinary relaunch consume a tap once', async () => {
  const response = {notification:{request:{identifier:'delivery-1',content:{data:{url:'/company/abc/employee#requests',reminderId:'request-decision-id-9'}}}}};
  const storage = memory(); let listener; const seen=[];
  const notifications = {getLastNotificationResponseAsync:async()=>response,
    addNotificationResponseReceivedListener(fn){listener=fn;return {remove(){}};}};
  const stop=listenForNotificationTaps(notifications,storage,target=>seen.push(target));
  listener(response); await settle(); await settle(); stop();
  const again=listenForNotificationTaps(notifications,storage,target=>seen.push(target)); await settle(); again();
  assert.deepEqual(seen,[{tab:'requests',prefix:'/company/abc',requestId:'id-9'}]);
  assert.deepEqual(notificationTarget({notification:{request:{content:{data:{url:'/company/abc/employee#attendance'}}}}}),
    {tab:'attendance',prefix:'/company/abc'});
});
