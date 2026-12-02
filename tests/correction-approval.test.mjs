import test from 'node:test';
import assert from 'node:assert/strict';
import {correctionApprovals} from '../public/correction-approval.js';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('offline correction approval survives app termination, stays account scoped and reuses its key after a lost reply',async()=>{
 const storage=Object.create({setItem(k,v){this[k]=v;},getItem(k){return this[k];},removeItem(k){delete this[k];}});
 const calls=[],finished=[];
 let result;
 const open=()=>correctionApprovals({scope:'fixture',storage,timer:()=>0,clear:()=>{},update:()=>{},
   send:async body=>{calls.push(body);if(!result)throw Error('offline');return result;},
   finish:(id,state)=>finished.push([id,state])});
 const app=open();
 app.bind('manager');app.approve('request',0);app.approve('request',0);
 await tick();assert.equal(calls.length,1);assert.equal(Object.keys(storage).length,1);
 const reopened=open();reopened.bind('colleague');await tick();assert.equal(calls.length,1);
 result={state:'queued',runAt:2000,now:1000};reopened.bind('manager');await tick();
 assert.equal(calls[1].key,calls[0].key);assert.equal(calls[1].operation,'enqueue');
 const final=open();result={state:'approved'};final.bind('manager');await tick();
 assert.equal(calls[2].operation,'status');assert.deepEqual(finished,[['request','approved']]);
 assert.equal(Object.keys(storage).length,0);
});
