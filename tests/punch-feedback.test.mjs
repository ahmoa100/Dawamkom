import test from 'node:test';
import assert from 'node:assert/strict';
import {submitPunch,punchMessages,punchSavedMessage,punchLocationRulesFor,attendanceClock,punchFeedbackText} from '../public/punch-feedback.js';
const site={latitude:28,longitude:36,radius:100};
const fixture=(extra={})=>{
 const messages=[];let sends=0;
 const options={timing:{kind:'in',allowed:true},nextPunch:'in',hasLocations:true,anywhere:false,sites:[site],online:true,
 locate:async()=>({coords:{latitude:28,longitude:36,accuracy:5}}),
 send:async()=>{sends++;return {ok:true,saved:true};},feedback:(message,tone)=>messages.push({message,tone}),...extra};
 return {options,messages,sends:()=>sends};
};
test('buffered punches save before a network request, with the same message online and offline',async()=>{
 for(const online of [true,false])for(const kind of ['in','out']){
   const entries=[];
   const capturedAt=Date.parse('2026-12-02T23:59:59+03:00');
   const x=fixture({online,capturedAt,timing:{kind,allowed:true},enqueue:entry=>entries.push(entry),
     feedback:(message,tone,at)=>x.messages.push({message,tone,at})});
   assert.deepEqual(await submitPunch(x.options),{queued:true});
   assert.deepEqual(entries,[{latitude:28,longitude:36,accuracy:5,kind,capturedAt}]);
   assert.equal(x.sends(),0);
   assert.deepEqual(x.messages.at(-1),{message:punchSavedMessage(kind),tone:'queued',at:entries[0].capturedAt});
 }
});
test('saved feedback uses the recorded time, including when confirmation arrives in a later minute',async()=>{
 const punchTime='2026-12-02T21:04:58.000Z', capturedAt=Date.parse(punchTime)-62000;
 for(const kind of ['in','out']){
   const notices=[];
   await submitPunch(fixture({timing:{kind},nextPunch:kind,capturedAt,
     send:async()=>({ok:true,saved:true,punchTime}),
     feedback:(messages,tone,at)=>notices.push(punchFeedbackText(messages[1],at,attendanceClock('en','24'))),
   }).options);
   assert.equal(notices.at(-1),punchSavedMessage(kind,true)[1]+' · 00:04');
   assert.deepEqual(notices.slice(0,-1),[punchMessages.locating[1],punchMessages.sending[1]]);
 }
 const clock=attendanceClock('ar','12');
 const time=Date.parse(punchTime);
 assert.equal(punchFeedbackText(punchMessages.clockInQueued[0],time,clock),punchMessages.clockInQueued[0]+' · '+clock.format(time));
 assert.equal(punchFeedbackText('Punch saved',NaN,clock),'Punch saved');
});
test('buffered punches preserve GPS errors and report a failed local write',async()=>{
 const unavailable=fixture({online:false,locate:async()=>{throw {code:3};},enqueue:()=>assert.fail('GPS failed')});
 assert.equal(await submitPunch(unavailable.options),undefined);
 assert.deepEqual(unavailable.messages.at(-1),{message:punchMessages.locationTimeout,tone:'error'});
 const storage=fixture({enqueue:()=>{throw new Error('Storage full');}});
 assert.equal(await submitPunch(storage.options),undefined);
 assert.equal(storage.messages.at(-1).tone,'error');
 assert.equal(storage.sends(),0);
});
test('native save acknowledgement gates local confirmation, including on asynchronous failure',async()=>{
 for (const verified of [true,false]) {
   const storage=Promise.withResolvers();
   const x=fixture({anywhere:true,enqueue:()=>storage.promise});
   const result=submitPunch(x.options);
   assert.deepEqual(x.messages,[]);
   assert.equal(x.sends(),0);
   if(verified)storage.resolve();
   else storage.reject(new Error('Write could not be verified'));
   assert.deepEqual(await result,verified?{queued:true}:undefined);
   assert.equal(x.messages.at(-1).tone,verified?'queued':'error');
   if(!verified)assert.equal(x.messages.at(-1).message,punchMessages.localSaveUnverified);
 }
});
test('outside arrival and departure never enter the queue or show success, even on a repeated tap',async()=>{
 for(const online of [true,false]) for(const kind of ['in','out']) for(const alreadyQueued of [true,false]){
   const x=fixture({online,timing:{kind,allowed:true},alreadyQueued,
     locate:async()=>({coords:{latitude:28.5,longitude:36,accuracy:5}}),
     enqueue:()=>assert.fail('outside punch entered the queue')});
   assert.equal(await submitPunch(x.options),undefined);
   assert.deepEqual(x.messages.map(m=>m.tone),['pending','error']);
   assert.deepEqual(x.messages.at(-1).message,punchMessages.outsideLocation);
   assert.equal(x.sends(),0);
 }
 const direct=fixture({locate:async()=>({coords:{latitude:28.5,longitude:36,accuracy:5}})});
 await submitPunch(direct.options);assert.equal(direct.sends(),0);
 assert.deepEqual(direct.messages.at(-1).message,punchMessages.outsideLocation);
});
test('buffer checks accuracy, accepts a second assigned site and honors anywhere permission',async()=>{
 const low=fixture({locate:async()=>({coords:{latitude:28,longitude:36,accuracy:101}}),enqueue:()=>assert.fail()});
 await submitPunch(low.options);assert.match(low.messages.at(-1).message[1],/accuracy/i);
 for(const options of [{sites:[{...site,latitude:12},site]}, {anywhere:true,sites:[],locate:()=>assert.fail()}]){
   const entries=[];const x=fixture({...options,enqueue:v=>entries.push(v)});
   await submitPunch(x.options);assert.equal(entries.length,1);assert.equal(x.messages.at(-1).tone,'queued');
 }
});
test('after midnight the punch uses its shift’s location and yesterday’s cached session cannot authorize a new day',()=>{
 const today='2026-12-02', yesterday='2026-12-01', rules={anywhere:false,sites:[site]};
 const now=Date.parse(today+'T00:15:00+03:00'),shiftStart=now-2*3600000;
 const employee={today,punchLocationRules:{[yesterday]:rules,[today]:{anywhere:true,sites:[]}}};
 assert.equal(punchLocationRulesFor(employee,{shiftStart},now),rules);
 assert.equal(punchLocationRulesFor(employee,{},now),employee.punchLocationRules[today]);
 assert.equal(punchLocationRulesFor({...employee,today:yesterday},{shiftStart},now),undefined);
});
test('confirmed server save gives success, with progress and explicit coordinate properties',async()=>{
 let body;
 const coords=Object.create({latitude:28,longitude:36,accuracy:5});
 const x=fixture({locate:async()=>({coords}),send:async value=>{body=value;return {ok:true,saved:true};}});
 assert.equal((await submitPunch(x.options)).saved,true);
 assert.deepEqual(body,{latitude:28,longitude:36,accuracy:5,kind:'in'});
 assert.deepEqual(x.messages.map(x=>x.tone),['pending','pending','success']);
 assert.deepEqual(x.messages.at(-1).message,punchMessages.clockInConfirmed);
});
test('offline does not send, but the server records an out-of-window attempt',async()=>{
 const offline=fixture({online:false});await submitPunch(offline.options);assert.equal(offline.sends(),0);
 const x=fixture({timing:{kind:'in',allowed:false},send:async()=>({ok:true,saved:true,outsideTimeWindow:true})});
 assert.equal(await submitPunch(x.options),undefined);
 assert.deepEqual(x.messages.at(-1),{message:punchMessages.outsideShiftReview,tone:'error'});
});
test('missing arrival does not block checkout and confirmed success explains correction',async()=>{
 const x=fixture({timing:{kind:'out',allowed:true},nextPunch:'in',anywhere:true});
 assert.equal((await submitPunch(x.options)).saved,true);assert.equal(x.sends(),1);
 assert.deepEqual(x.messages.at(-1).message,punchMessages.savedOutMissingIn);
});
test('required punches with missing locations or failed GPS never send or enter the queue',async()=>{
 const cases=[
   [{hasLocations:false,sites:[]},'noLocation'],
   [{sites:[]},'noLocation'],
   [{sites:undefined},'locationRulesUnavailable'],
   [{locate:async()=>{throw {code:1};}},'locationDenied'],
   [{locate:async()=>{throw {code:2};}},'locationUnavailable'],
   [{locate:async()=>{throw {code:3};}},'locationTimeout'],
   [{locate:async()=>({coords:null})},'locationUnavailable'],
 ];
 for(const [options,key] of cases)for(const buffered of [false,true]){
   const observations=[];
   const x=fixture({locate:()=>assert.fail('GPS should not run without approved locations'),...options,
     observe:(...event)=>observations.push(event),
     ...(buffered?{enqueue:()=>assert.fail('blocked punch must not be queued')}:{})});
   assert.equal(await submitPunch(x.options),undefined);
   assert.equal(x.sends(),0);
   assert.deepEqual(x.messages.at(-1),{message:punchMessages[key],tone:'error'});
   assert.ok(x.messages.every(({message,tone})=>message!==punchMessages.sending && !['queued','success'].includes(tone)));
   assert.deepEqual(observations.map(e=>e.slice(0,2)),[['blocked',punchMessages[key][1]]]);
 }
});

test('an anywhere punch with no configured sites skips GPS for direct submission and queueing',async()=>{
 for(const buffered of [false,true]){
   const entries=[];
   const x=fixture({anywhere:true,hasLocations:false,sites:[],locate:()=>assert.fail('GPS should not run for an anywhere punch'),
     ...(buffered?{enqueue:entry=>entries.push(entry)}:{})});
   const result=await submitPunch(x.options);
   assert.equal(buffered?result.queued:result.saved,true);
   assert.equal(x.sends(),buffered?0:1);
   assert.equal(entries.length,buffered?1:0);
 }
});
test('dropped response, server failure and unconfirmed result never claim success or retry',async()=>{
 for(const send of [async()=>{throw new Error('timeout');},async()=>({ok:false,httpStatus:503}),async()=>({ok:true})]){
 let count=0;const x=fixture({send:async body=>{count++;return send(body);}});await submitPunch(x.options);assert.equal(count,1);assert.deepEqual(x.messages.at(-1).message,punchMessages.uncertain);assert.equal(x.messages.at(-1).tone,'error');}
});
test('server rejection is visible and anywhere punches skip GPS',async()=>{
 const x=fixture({anywhere:true,locate:async()=>assert.fail('GPS should be skipped'),send:async()=>({ok:false,httpStatus:400,error:'Clock in before clocking out.'})});
 await submitPunch(x.options);assert.deepEqual(x.messages.at(-1).message,punchMessages.missingIn);
 const y=fixture({timing:{kind:'out',allowed:true},nextPunch:'out',anywhere:true});await submitPunch(y.options);assert.deepEqual(y.messages.at(-1).message,punchMessages.clockOutConfirmed);
});

test('outside-window buffered punches stop before location or storage', async () => {
 for (const online of [true, false]) {
  const x = fixture({online, timing:{kind:'in',allowed:false},
    locate:()=>assert.fail('location must not run'), enqueue:()=>assert.fail('must not enqueue')});
  assert.equal(await submitPunch(x.options),undefined);
  assert.equal(x.sends(),0);
  assert.deepEqual(x.messages,[{message:punchMessages.outside,tone:'error'}]);
 }
});
