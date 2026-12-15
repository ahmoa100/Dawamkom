import {recruitmentRejectionAlerts,recruitmentVisitResponseAlerts} from '../recruitment.mjs';
import {canReviewBrowserRequest} from '../public/browser-approval.js';
import {rolePermissionKeys} from '../public/role-permissions.js';
import {attendanceCardState,attendanceReader,attendanceState} from '../public/ux-model.js';
import {monthlyEmployeeSummary} from '../monthly-employee-mail.mjs';
import {createServer, request as httpRequest} from 'node:http';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawn} from 'node:child_process';import {createHash,scryptSync} from 'node:crypto';
const atTestTime = timestamp => ({NODE_OPTIONS:'--import=data:text/javascript,Date.now%3D()%3D%3E'+timestamp});
const observedRoute = '/api/employee/punch-attempts', registerRoute = '/api/employee/punch';
const attemptId = index => 'f34b5798-96cb-4ed9-9736-'+String(index).padStart(12,'0');
function auditFixture(workspace) {
 workspace.workPeriods=[];
 workspace.punches=[];
 for (const person of workspace.staff) {
   person.periodIds=[];
   person.attendanceMethods={anywhere:true};
 }
}
async function fixture(run,configure,extraEnv={}){
 const root=path.resolve(import.meta.dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'dawamkom-approved-ux-'));
 for(const f of fs.readdirSync(root).filter(f=>f.endsWith('.mjs')))fs.copyFileSync(path.join(root,f),path.join(dir,f));fs.cpSync(path.join(root,'public'),path.join(dir,'public'),{recursive:true});
 const id='11111111-1111-4111-8111-111111111111',tokens={owner:'a'.repeat(64),s:'b'.repeat(64),m:'c'.repeat(64),hr:'d'.repeat(64),other:'e'.repeat(64),g:'f'.repeat(64)},hash=v=>createHash('sha256').update(v).digest('hex');
 const account=t=>({salt:'fictional-test',passwordHash:scryptSync('FixtureOnly123!','fictional-test',64).toString('hex'),browser:hash(t),sessionHash:hash(t),sessionExpires:Date.now()+3600000,employeeSessionExpires:Date.now()+3600000});
 const person=(key,role,branchId='a')=>({id:key,name:key,email:key+'@example.com',status:'Active',role,branchId,managerId:'m',account:account(tokens[key]),nationality:'EG',residencyExpiryDate:'2026-12-01',joinDate:'2025-01-01',annualLeaveDays:21,periodIds:['day']});
 const today=new Date(Date.now()+10800000).toISOString().slice(0,10),yesterday=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);
 const workspace={company:'Fictional',staffRoles:['Employee','Manager','HR'],rolePermissions:{HR:{administrator:true,values:{requests:true,tasks:true}}},staff:[person('s','Employee'),person('m','Manager'),person('hr','HR'),person('other','HR','b')],locations:[{id:'a',name:'A'},{id:'b',name:'B'}],requests:[],punches:[{staffId:'s',kind:'in',date:yesterday,time:yesterday+'T09:00:00+03:00',site:'Fixture site',device:'iPhone'},{staffId:'s',kind:'out',date:yesterday,time:yesterday+'T17:00:00+03:00',site:'Fixture site',device:'iPhone'}],workPeriods:[{id:'day',name:'Day',kind:'fixed',start:'09:00',end:'17:00'}],workSchedule:{days:[0,1,2,3,4,5,6]},workAssignments:[],leaveTypes:['Annual leave'],leaveSettings:{'Annual leave':{maxDays:30,active:true}},followUpAssignments:[{itemId:'residence:s:2026-12-01',assigneeId:'m',status:'new',dueOn:'2026-11-28',version:1}],approvalChains:{'Device change':['role:HR','role:Manager']}};
 configure?.(workspace,{today,yesterday});
 const file=path.join(dir,'.dawamkom-partners.json');fs.writeFileSync(file,JSON.stringify({partners:[{id,name:'Fictional',email:'owner@example.com',account:account(tokens.owner),workspace}],profile:{name:'Fictional'},demoCompanyStatus:'deleted'}));
 const env={...process.env,PORT:'0',DAWAMAK_HOST:'127.0.0.1',DAWAMAK_RUNTIME_MODE:'live'};for(const key of Object.keys(env))if(/AWS|STORAGE|SES|MAIL|OAUTH|GOOGLE|VAPID|PUSH|BOOTSTRAP|SAMPLE/.test(key)||key==='DAWAMAK_PORT')delete env[key];
 const child=spawn(process.execPath,['server.mjs'],{cwd:dir,env:{...env,...extraEnv},stdio:['ignore','pipe','pipe']});
 try{
 const port=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('startup timeout')),15000);child.stdout.on('data',v=>{const m=String(v).match(/port (\d+)/);if(m){clearTimeout(timer);resolve(m[1]);}});child.on('exit',c=>reject(Error('exit '+c)));});
 const base=`http://127.0.0.1:${port}/company/${id}`,cookie=who=>who==='owner'?`dawamkom_company=${tokens.owner}`:`dawamkom_employee=${tokens[who]}; dawamkom_employee_session=${tokens[who]}`;
 const call=async(route,who,body,customCookie)=>{const response=await fetch(base+route,{...(body?{method:'POST',body:JSON.stringify(body)}:{}),headers:{'Content-Type':'application/json',Cookie:customCookie??(who?cookie(who):'')}});return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')};};
 await run({call,read:()=>JSON.parse(fs.readFileSync(file)).partners[0].workspace,edit:fn=>{const state=JSON.parse(fs.readFileSync(file));fn(state.partners[0].workspace);fs.writeFileSync(file,JSON.stringify(state));},hash,tokens,today,yesterday,base,dir});
 }finally{child.kill();await new Promise(resolve=>child.once('close',resolve));assert.equal(path.dirname(path.resolve(dir)),path.resolve(os.tmpdir()));assert.match(path.basename(dir),/^dawamkom-approved-ux-/);fs.rmSync(dir,{recursive:true,force:true});}
}
test('employee request attachment metadata and bytes follow request ownership and team approval scope',async()=>fixture(async({base,call,read,tokens,today})=>{
 const name='مرفق تجريبي.pdf', contents=Buffer.from('%PDF-1.4 test attachment');
 const posted=await call('/api/employee/requests','s',{type:'Sick leave',date:today,end:today,attachment:{name,data:contents.toString('base64')}});
 assert.equal(posted.status,200,JSON.stringify(posted.data));
 const id=read().requests.at(-1).id;
 const session=async who=>(await call('/api/employee/session',who)).data;
 const own=(await session('s')).ownRequests.find(row=>row.id===id);
 const review=(await session('hr')).teamRequests.find(row=>row.id===id);
 const history=(await session('m')).teamRequestHistory.find(row=>row.id===id);
 for(const row of [own,review,history]){
  assert.equal(row.attachmentName,name);
  assert.equal(row.attachment,undefined);
 }
 assert.equal((await session('m')).teamRequestHistory.find(row=>row.id==='no-file').attachmentName,undefined);
 const download=(who, requestId=id, companyRoute=false)=>fetch(base+(companyRoute?'/api/request-attachment/':'/api/employee/request-attachment/')+requestId,
  {headers:{Cookie:who==='owner'?'dawamkom_company='+tokens.owner:who?'dawamkom_employee='+tokens[who]+'; dawamkom_employee_session='+tokens[who]:''}});
 for(const [who,companyRoute] of [['s',false],['m',false],['hr',false],['owner',true]]){
  const response=await download(who,id,companyRoute);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.match(response.headers.get('content-disposition'),/^attachment;/);
  assert.ok(response.headers.get('content-disposition').includes(encodeURIComponent(name)));
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),contents);
 }
 assert.equal((await download('other')).status,404);
 assert.equal((await download(null)).status,404);
 assert.equal((await download('m','no-file')).status,404);
 assert.equal((await download('hr','not-current-approver')).status,404);
 assert.equal((await download('hr','other-branch')).status,404);
},(workspace,{yesterday})=>{
 workspace.leaveTypes.push('Sick leave');
 workspace.leaveSettings['Sick leave']={maxDays:10,active:true};
 workspace.approvalChains['Sick leave']=['role:HR','m'];
 const row={staffId:'s',type:'Sick leave',date:yesterday,status:'Pending',submittedAt:new Date().toISOString(),
  approvalSteps:['m','hr'],approvalIndex:0};
 const attachment={name:'fictional.pdf',data:Buffer.from('%PDF-1.4 fixture').toString('base64')};
 workspace.requests.push({...row,id:'no-file',status:'Declined'},
  {...row,id:'not-current-approver',attachment},
  {...row,id:'other-branch',staffId:'other',approvalSteps:['hr'],attachment});
}));

test('punch audit separates device stages from the authoritative decision and updates attendance once across concurrent retries',async()=>fixture(async({call,read,today})=>{
 const id=attemptId(1),capturedAt=Date.now(),body={attemptId:id,kind:'in',staffId:'s',capturedAt};
 const observed={...body,stage:'blocked',reason:'GPS unavailable',latitude:24.7,longitude:46.2,accuracy:40,platform:'iOS · iPhone'};
 assert.equal((await call(observedRoute,'s',{...observed,outcome:'accepted',server:{code:200,body:{saved:true}}})).status,200);
 assert.deepEqual(read().punches,[]);
 const get=async who=>(await call('/api/attendance/punch-attempts?date='+today,who)).data.attempts;
 let [row]=await get('owner');
 assert.equal(row.outcome,'observed');assert.equal(row.reason,'GPS unavailable');
 const later={...body,stage:'captured',observedAt:capturedAt+10000};
 await Promise.all([call(observedRoute,'s',later),call(observedRoute,'s',{...observed,reason:'overwritten'})]);
 [row]=await get('m');
 assert.equal(row.reason,'GPS unavailable');assert.equal(row.observations.length,2);
 const replies=await Promise.all([call(registerRoute,'s',body),call(registerRoute,'s',body),
   call(observedRoute,'s',{...body,stage:'queued'})]);
 assert.ok(replies.every(r=>r.status===200));assert.equal(replies[0].data.punchTime,replies[1].data.punchTime);
 const receipt=await call(registerRoute,'s',{...body,punchId:id,queuedStaffId:'s'});
 assert.equal(receipt.data.receipt.status,'accepted');
 [row]=await get('owner');assert.equal(row.outcome,'accepted');assert.equal(row.reason,'');
 assert.ok(row.receivedAt>=capturedAt);assert.equal(row.staffId,'s');assert.equal(row.branchId,'a');
 assert.equal(row.punchTime,replies[0].data.punchTime);assert.equal(row.observations.length,3);assert.equal(row.server,undefined);
 assert.equal(row.observations.find(v=>v.stage==='blocked').accuracy,40);assert.equal(read().punches.length,1);
 assert.equal(read().punchAttempts.filter(r=>r.attemptId===id).length,1);
 assert.equal((await call(registerRoute,'s',{...body,kind:'out'})).status,409);assert.equal(read().punches.length,1);
 assert.equal((await call(registerRoute,'s',{...body,kind:'out'})).status,409);
 assert.equal(read().punchAttempts[0].outcome,'accepted');assert.equal(read().punchAttempts[0].otherDecisions.length,1);
 assert.equal(read().punchAttempts[0].otherDecisions[0].kind,'out');
 assert.equal((await call('/api/state','owner')).data.punchAttempts,undefined);
 assert.equal((await call('/api/employee/session','s')).data.punchAttempts,undefined);
},auditFixture));

test('punch audit limits untrusted input and scope, filters and pages after branch authorization',async()=>fixture(async({call,read,today,yesterday})=>{
 const base={attemptId:attemptId(2),kind:'out',capturedAt:Date.parse(yesterday+'T12:00:00+03:00'),stage:'failed',reason:'Network unavailable'};
 for (const bad of [{attemptId:'x'},{kind:'wrong'},{stage:'accepted'},{reason:'x'.repeat(321)},
     {latitude:91,longitude:0},{accuracy:10},{latitude:0,longitude:0,accuracy:-1},{capturedAt:'9999-12-31T23:59:59Z'}])
   assert.equal((await call(observedRoute,'s',{...base,...bad})).status,400);
 assert.equal((await call(observedRoute,null,base)).status,401);
 assert.equal((await call(observedRoute,'s',{...base,queuedStaffId:'other'})).status,403);
 assert.equal((await call(observedRoute,'s',{...base,companyId:'different-company'})).status,403);
 assert.equal(read().punchAttempts,undefined);
 for (const [index,who] of ['s','s','other'].entries()) {
   const observation={...base,attemptId:attemptId(index+10),staffId:who,branchId:'spoof',staffName:'spoof'};
   assert.equal((await call(observedRoute,who,observation)).status,200);
 }
 const query='/api/attendance/punch-attempts?date='+yesterday;
 assert.equal((await call(query,'s')).status,401);
 assert.equal((await call(query,'hr')).status,403);
 const owned=(await call(query+'&limit=1','owner')).data, more=(await call(query+'&limit=1&offset=1','owner')).data;
 assert.equal(owned.total,3);assert.equal(more.total,3);assert.notEqual(owned.attempts[0].id,more.attempts[0].id);
 const manager=(await call(query+'&staffId=s&outcome=observed','m')).data;
 assert.equal(manager.total,2);assert.ok(manager.attempts.every(r=>r.branchId==='a'&&r.staffName==='s'));
 assert.equal((await call(query+'&staffId=other','m')).data.total,0);
 assert.equal((await call(query+'&branchId=b','m')).status,403);
 assert.equal((await call('/api/attendance/punch-attempts?date='+today+'&dateField=received','owner')).data.total,3);
 assert.equal((await call(query+'&limit=500','owner')).status,400);
 const originals=read().punches, attempts=read().punchAttempts;
 assert.equal((await call(registerRoute,'s',{...base,kind:'in',staffId:'other',latitude:23,longitude:45})).status,403);
 assert.deepEqual(read().punchAttempts,attempts);
 assert.deepEqual(read().punches,originals);
},auditFixture));

test('punch audit reconciles late device evidence across midnight while retaining immutable authoritative attendance and receipt time',async()=>fixture(async({call,read,today,yesterday})=>{
 const id=attemptId(50),capturedAt=Date.parse(yesterday+'T23:59:59+03:00');
 const result=await call(registerRoute,'s',{attemptId:id,kind:'in'});
 assert.equal(result.status,200);
 const initial=read().punchAttempts[0];
 assert.equal(initial.captureSource,'server');
 const reported={attemptId:id,kind:'in',capturedAt,stage:'captured',platform:'native iOS'};
 await call(observedRoute,'s',reported);
 await call(observedRoute,'s',{...reported,stage:'failed',reason:'Response timeout',latitude:24.5,longitude:46.5,accuracy:8});
 const [row]=read().punchAttempts;
 assert.equal(row.receivedAt,initial.receivedAt);assert.equal(row.date,yesterday);assert.equal(row.receivedDate,today);
 assert.equal(row.captureSource,'device');assert.equal(row.capturedAt,capturedAt);
 assert.equal(row.outcome,'accepted');assert.equal(row.reason,'');assert.equal(row.platform,'native iOS');
 assert.equal(row.latitude,24.5);assert.equal(row.accuracy,8);
 assert.equal(row.punchTime,result.data.punchTime);assert.equal(read().punches[0].time,result.data.punchTime);
 assert.equal((await call('/api/attendance/punch-attempts?date='+yesterday,'owner')).data.total,1);
},auditFixture));

test('punch audit records accepted, server-refused, malformed and buffered-gate results without crediting refused time',async()=>fixture(async({call,read,base,tokens})=>{
 const time=Date.now();
 const post=(who,payload)=>call(registerRoute,who,payload);
 const invalid=await post('s',{kind:'mistyped',attemptId:attemptId(20)});
 assert.equal(invalid.status,400);assert.match(invalid.data.error,/punch type/);
 const expired={kind:'in',capturedAt:time-86500000,punchId:attemptId(21)};
 assert.equal((await post('s',expired)).data.receipt.status,'rejected');
 assert.equal((await post('s',expired)).data.receipt.status,'rejected');
 const disabled=await post('m',{kind:'in',capturedAt:time,punchId:attemptId(22)});
 assert.equal(disabled.status,403);
 assert.equal((await post('s',{kind:'in',capturedAt:time,punchId:'invalid'})).status,400);
 for (const [type,raw,expected] of [['application/json','null',400],['application/json','{',400],
     ['application/json','x'.repeat(16384),413],['text/plain','invalid',415]]) {
   const invalidJson=await fetch(base+registerRoute,{method:'POST',headers:{'Content-Type':type,
     Cookie:'dawamkom_employee='+tokens.s+'; dawamkom_employee_session='+tokens.s},body:raw});
   assert.equal(invalidJson.status,expected);
 }
 assert.equal((await post('s',{kind:'in',attemptId:attemptId(23)})).status,200);
 const duplicate=await post('s',{kind:'in',attemptId:attemptId(24)});
 assert.equal(duplicate.data.attemptRecorded,true);
 const rows=read().punchAttempts;
 assert.equal(rows.length,10);assert.equal(rows.filter(row=>row.outcome==='accepted').length,1);
 assert.ok(rows.filter(row=>row.outcome==='rejected').every(row=>row.reason));
 assert.equal(rows.find(row=>row.attemptId===attemptId(20)).kind,'unknown');
 assert.equal(rows.find(row=>row.attemptId===attemptId(21)).reason,'Use an attendance correction for this punch.');
 assert.equal(read().punches.length,1);
 const allowedOnline=await post('m',{kind:'in',capturedAt:time,attemptId:attemptId(22)});
 assert.equal(allowedOnline.status,200);
 const recovered=read().punchAttempts.find(row=>row.attemptId===attemptId(22));
 assert.equal(recovered.outcome,'accepted');assert.equal(recovered.otherDecisions.length,1);
 assert.equal(recovered.otherDecisions[0].reason,disabled.data.error);
 assert.equal(read().punchAttempts.length,10);assert.equal(read().punches.length,2);
},auditFixture,{DAWAMAK_QUEUED_PUNCH_TEST_EMAIL:'s@example.com'}));

test('punch audit commits a fully received punch after disconnect and a retry obtains exactly one result',async()=>fixture(async({base,tokens,read,call})=>{
 const body={kind:'in',attemptId:attemptId(34),capturedAt:Date.now()};
 await new Promise((resolve,reject)=>{
   const req=httpRequest(base+registerRoute,{method:'POST',headers:{'Content-Type':'application/json',
     Cookie:'dawamkom_employee='+tokens.s+'; dawamkom_employee_session='+tokens.s}},()=>reject(Error('Expected client disconnect')));
   req.on('error',err=>{if(err.code==='ECONNRESET')resolve();else reject(err);});
   req.end(JSON.stringify(body),()=>setTimeout(()=>req.destroy(),20));
 });
 const deadline=Date.now()+3000;
 while(!read().punchAttempts?.length&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,20));
 assert.equal(read().punchAttempts?.[0]?.outcome,'accepted');
 assert.equal((await call(registerRoute,'s',body)).data.saved,true);
 assert.equal(read().punchAttempts.length,1);assert.equal(read().punches.length,1);
},auditFixture));

test('durable punch delivery reconciles a lost response, replays the original decision, and keeps one attendance record',async()=>fixture(async({base,tokens,read,call})=>{
 const route='/api/employee/punch-delivery';
 const body={kind:'in',punchId:attemptId(61),capturedAt:Date.now()-5000,queuedStaffId:'s',
   companyId:base.split('/').at(-1)};
 const lookup=route+'?punchId='+body.punchId+'&staffId=s';
 assert.deepEqual((await call(lookup,'s')).data,{receipt:null});
 await call(observedRoute,'s',{...body,attemptId:body.punchId,stage:'queued'});
 assert.deepEqual((await call(lookup,'s')).data,{receipt:null});
 assert.equal((await call(lookup,'other')).status,403);
 assert.equal((await call(lookup,'owner')).status,401);
 assert.equal((await call(route,'other',body)).status,403);
 assert.equal((await call(route,'s',{...body,companyId:'different-company'})).status,403);
 await new Promise((resolve,reject)=>{
   const req=httpRequest(base+route,{method:'POST',headers:{'Content-Type':'application/json',
     Cookie:'dawamkom_employee='+tokens.s+'; dawamkom_employee_session='+tokens.s}},()=>reject(Error('Expected client disconnect')));
   req.on('error',err=>{if(err.code==='ECONNRESET')resolve();else reject(err);});
   req.end(JSON.stringify(body),()=>setTimeout(()=>req.destroy(),20));
 });
 let reconciled;
 const deadline=Date.now()+3000;
 do {
   reconciled=(await call(lookup,'s')).data;
   if (reconciled.receipt) break;
   await new Promise(resolve=>setTimeout(resolve,20));
 } while(Date.now()<deadline);
 assert.equal(reconciled.receipt?.status,'accepted');
 assert.equal(Date.parse(reconciled.punchTime),body.capturedAt);
 const retries=await Promise.all([call(route,'s',body),call(route,'s',body)]);
 for(const retry of retries){assert.equal(retry.status,200);assert.deepEqual(retry.data,reconciled);}
 assert.equal((await call(route,'s',{...body,capturedAt:body.capturedAt+1})).status,409);
 assert.equal(read().punches.length,1);
 assert.equal(read().punches[0].punchId,body.punchId);
 assert.equal(read().punchAttempts.filter(row=>row.attemptId===body.punchId).length,1);
},auditFixture,{DAWAMAK_QUEUED_PUNCH_TEST_EMAIL:'pilot@example.com'}));

test('durable punch delivery stores exact clock-out and rejection receipts after their windows close',async()=>fixture(async({call,read,today,base})=>{
 const route='/api/employee/punch-delivery';
 const identity={queuedStaffId:'s',companyId:base.split('/').at(-1)};
 const body={...identity,kind:'out',punchId:attemptId(62),capturedAt:Date.parse(today+'T17:00:00+03:00')};
 const accepted=await call(route,'s',body);
 assert.equal(accepted.data.receipt?.status,'accepted',JSON.stringify(accepted));
 assert.equal(Date.parse(accepted.data.punchTime),body.capturedAt);
 const rejectedBody={...body,punchId:attemptId(63),capturedAt:Date.parse(today+'T18:30:00+03:00')};
 const rejected=await call(route,'s',rejectedBody);
 assert.equal(rejected.data.receipt?.status,'rejected',JSON.stringify(rejected));
 assert.match(rejected.data.receipt.error,/time window/i);
 const lookup=route+'?punchId='+rejectedBody.punchId+'&staffId=s';
 assert.deepEqual((await call(lookup,'s')).data,rejected.data);
 assert.deepEqual((await call(route,'s',rejectedBody)).data,rejected.data);
 assert.equal(read().punches.filter(p=>p.punchId===body.punchId).length,1);
 assert.equal(read().punches.some(p=>p.punchId===rejectedBody.punchId),false);
},(workspace,{today})=>{
 auditFixture(workspace);
 workspace.staff[0].periodIds=['day'];
 workspace.staff[0].account.employeeSessionExpires=Date.parse(today+'T23:59:59+03:00');
 workspace.workPeriods=[{id:'day',name:'Day',kind:'fixed',start:'09:00',end:'17:00'}];
 workspace.punches=[{staffId:'s',kind:'in',date:today,time:today+'T09:00:00+03:00'}];
},atTestTime(Date.parse(new Date(Date.now()+10800000).toISOString().slice(0,10)+'T19:00:00+03:00'))));

test('HTTP contract creation and termination email only the selected active administrators',async()=>{
 const received=[];
 const webhook=createServer(async(req,res)=>{
   let body='';
   for await(const chunk of req)body+=chunk;
   received.push(JSON.parse(body));
   res.writeHead(204).end();
 });
 await new Promise(resolve=>webhook.listen(0,'127.0.0.1',resolve));
 try{
   await fixture(async({call,read,today})=>{
     const details={nameAr:'سارة أحمد محمد العتيبي',nameEn:'Fictional Hire',email:'fictional-annual@example.com',
       phone:'0551112233',birthDate:'1990-01-01',gender:'Female',jobTitle:'Receptionist',nationality:'SA',
       identityNumber:'1234567890',branchId:'a',managerId:'',joinDate:'2025-01-01',contractTerm:'One year',
       probation:90,annualLeave:21,salary:'4000',allowances:'0',periodIds:[],iban:'SA0380000000608010167519'};
     const annual=await call('/api/staff','owner',{...details,contractType:'Annual'});
     assert.equal(annual.status,200,JSON.stringify(annual.data.error));
     const tamheer=await call('/api/staff','owner',{...details,contractType:'Tamheer',identityNumber:'1234567891',
       email:'fictional-tamheer@example.com',phone:'0551112234'});
     assert.equal(tamheer.status,200,JSON.stringify(tamheer.data.error));
     const staffId=read().staff.find(person=>person.email===details.email).id;
     const termination={staffId,terminationParty:'management',terminationReason:'expiry',terminationEndDate:today,details:'<ملاحظة>',
       settlement:{items:['wages'],wages:123.45,expectedItems:[{id:'wages',amount:123.45}]}};
     assert.equal((await call('/api/staff/remove','owner',termination)).status,200);
     assert.equal((await call('/api/staff/remove','owner',termination)).status,400);
     const messages=()=>received.filter(item=>/^دوامكم \| (إضافة|إنهاء) عقد/.test(item.subject??''));
     const deadline=Date.now()+2000;
     while(messages().length<3&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,20));
     assert.equal(messages().length,3);
     assert.ok(messages().every(item=>item.to==='other@example.com'));
     const annualMail=messages().find(item=>item.subject.includes('إضافة عقد سنوي'));
     const tamheerMail=messages().find(item=>item.subject.includes('تمهير'));
     for(const value of [details.nameAr,details.phone,details.email,details.iban,details.jobTitle,'الفرع — A','مصرف الراجحي'])
       assert.ok(annualMail.text.includes(value),value);
     assert.match(tamheerMail.text,/رقم الآيبان — غير مسجل/);
     const ended=messages().find(item=>item.subject.includes('إنهاء عقد'));
     assert.match(ended.text,/طرف الإنهاء — الإدارة/);
     assert.match(ended.text,/نهاية العقد/);
     assert.match(ended.html,/&lt;ملاحظة&gt;/);
     assert.match(ended.text,/إجمالي المبلغ المطلوب تحويله/);
     assert.match(ended.text,/مكافأة نهاية الخدمة التقديرية خارج التسوية/);
     assert.doesNotMatch(ended.text,/قيمة رصيد الإجازة/);
     assert.match(ended.text,/إجمالي المبلغ المطلوب تحويله — 123\.45/);
     assert.ok(messages().every(item=>item.html.includes('background:#1b4043')));
     assert.equal(read().staff.filter(item=>item.email.startsWith('fictional-')).length,2);
   },workspace=>{
     workspace.employmentMailSettings={enabled:true,recipientIds:['s','other','other']};
   },{DAWAMAK_MAIL_WEBHOOK:'http://127.0.0.1:'+webhook.address().port,DAWAMAK_PUBLIC_ORIGIN:'https://www.dawamkom.net'});
 }finally{await new Promise(resolve=>webhook.close(resolve));}
});
test('termination email preview and per-event selection honor company settings, branch grants and opt-out',async()=>{
 const received=[];
 const webhook=createServer(async(req,res)=>{
   let text='';for await(const chunk of req)text+=chunk;
   received.push(JSON.parse(text));res.writeHead(204).end();
 });
 await new Promise(resolve=>webhook.listen(0,'127.0.0.1',resolve));
 try{
   await fixture(async({call,read,today})=>{
     const preview='/api/staff/termination-mail-recipients?staffId=';
     const configured={enabled:true,recipientIds:['s','hr','other','m','other']};
     assert.equal((await call(preview+'s','s')).status,401);
     assert.equal((await call(preview+'other','m')).status,403);
     const response=await call(preview+'s','m');
     assert.equal(response.status,200);
     assert.deepEqual(response.data.recipients.map(p=>p.id).sort(),['hr','m','other']);
     const own=await call(preview+'m','owner');
     assert.ok(own.data.recipients.every(p=>p.id!=='m'&&!Object.hasOwn(p,'account')));
     const end=(staffId,ids)=>call('/api/staff/remove','owner',{staffId,terminationParty:'management',terminationReason:'expiry',terminationEndDate:today,details:'',terminationMailRecipientIds:ids});
     assert.equal((await end('s','other')).status,400);
     assert.equal((await end('s',['other','not-configured'])).status,200);
     assert.equal((await end('hr',[])).status,200);
     assert.deepEqual(read().employmentMailSettings,configured);
     assert.equal((await call('/api/employment-mail-settings','owner',{enabled:false})).status,200);
     assert.deepEqual((await call(preview+'m','owner')).data,{enabled:false,recipients:[]});
     const deadline=Date.now()+2000;
     while(!received.length&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,20));
     assert.deepEqual(received.filter(msg=>msg.subject?.includes('إنهاء عقد')).map(msg=>msg.to),['other@example.com']);
   },workspace=>{
     workspace.rolePermissions.Manager={administrator:true,values:{staffRemove:true}};
     workspace.employmentMailSettings={enabled:true,recipientIds:['s','hr','other','m','other']};
   },{DAWAMAK_MAIL_WEBHOOK:'http://127.0.0.1:'+webhook.address().port});
 }finally{await new Promise(resolve=>webhook.close(resolve));}
});
test('HTTP employment message settings accept eligible administrators across branches',async()=>fixture(async({call,read})=>{
 const route='/api/employment-mail-settings';
 assert.equal((await call(route,'hr',{enabled:false})).status,403);
 assert.equal((await call(route,'owner',{enabled:true})).status,400);
 assert.equal((await call(route,'owner',{recipientIds:['s']})).status,400);
 const result=await call(route,'owner',{enabled:true,recipientIds:['m','other','other']});
 assert.equal(result.status,200,JSON.stringify(result.data.error));
 assert.deepEqual(read().employmentMailSettings,{enabled:true,recipientIds:['m','other']});
 assert.equal((await call(route,'owner',{enabled:false})).status,200);
 assert.deepEqual(read().employmentMailSettings,{enabled:false,recipientIds:['m','other']});
}));
test('HTTP termination checks the initiating party and records the selected ground',async()=>fixture(async({call,read,today})=>{
 const route='/api/staff/remove';
 const body={staffId:'s',terminationParty:'management',terminationReason:'worker-81',details:'Recorded by HR'};
 assert.equal((await call(route,'owner',body)).status,400);
 assert.equal(read().staff[0].status,'Active');
 const result=await call(route,'owner',{...body,terminationReason:'employer-80'});
 assert.equal(result.status,200,JSON.stringify(result.data));
 assert.deepEqual(read().staff[0].termination,{date:today,details:'Recorded by HR',party:'management',reason:'employer-80'});
}));
test('HTTP termination records the chosen end date and recomputes the award from staff records',async()=>fixture(async({call,read})=>{
 const route='/api/staff/remove';
 const body={staffId:'s',terminationParty:'employee',terminationReason:'resignation',details:'',terminationEndDate:'2025-01-01',award:1};
 assert.equal((await call(route,'owner',{...body,terminationEndDate:'2099-01-01'})).status,400);
 assert.equal((await call(route,'owner',{...body,terminationEndDate:'2019-01-01'})).status,400);
 assert.equal((await call(route,'owner',body)).status,200);
 assert.deepEqual(read().staff[0].termination,{date:'2025-01-01',details:'',party:'employee',reason:'resignation',
   award:{wage:6000,serviceYears:5,amount:5000}});
},workspace=>Object.assign(workspace.staff[0],{
 joinDate:'2020-01-01',contractTerm:'Indefinite',salary:{monthlyBase:5000,monthlyAllowances:800,monthlyOtherAllowances:200},
})));
test('HTTP termination settlement validates recalculated leave debit and stores only selected amounts',async()=>fixture(async({call,read})=>{
 const body={staffId:'s',terminationParty:'management',terminationReason:'expiry',terminationEndDate:'2025-01-01',details:'Settlement',
   settlement:{items:['wages','leave'],wages:150,expectedItems:[{id:'wages',amount:150},{id:'leave',amount:-200}]}};
 const route='/api/staff/remove';
 const stale={...body,settlement:{...body.settlement,expectedItems:[{id:'wages',amount:150},{id:'leave',amount:200}]}};
 assert.equal((await call(route,'owner',stale)).status,400);
 assert.equal(read().staff[0].status,'Active');
 const saved=await call(route,'owner',body);
 assert.equal(saved.status,200,JSON.stringify(saved.data.error));
 const settlement=read().staff[0].termination.settlement;
 assert.deepEqual(settlement,{items:body.settlement.expectedItems,total:-50,transfer:0,leaveDays:-1,dailyWage:200});
},workspace=>Object.assign(workspace.staff[0],{
 contractType:'Annual',contractTerm:'One year',salary:{monthlyBase:6000},
 joinDate:'2024-01-02',priorDocumentedLeaveDays:22,
})));
test('HTTP termination uses the profile balance on the chosen date, including imported deductions and manual credits',async()=>fixture(async({call,read})=>{
 const route='/api/staff/remove';
 const body={staffId:'s',terminationParty:'management',terminationReason:'expiry',terminationEndDate:'2025-12-02',
   settlement:{items:['leave'],expectedItems:[{id:'leave',amount:5600}]}};
 assert.equal((await call(route,'owner',body)).status,400);
 assert.equal(read().staff[0].status,'Active');
 // Two full years earn 42 days. The import deducts 5, the approved request 1, and the manual credit adds 0.5.
 body.settlement.expectedItems=[{id:'leave',amount:4866.67}];
 const saved=await call(route,'owner',body);
 assert.equal(saved.status,200,JSON.stringify(saved.data.error));
 const settlement=read().staff[0].termination.settlement;
 assert.equal(settlement.leaveDays,36.5);
 assert.equal(settlement.transfer,4866.67);
},workspace=>{
 Object.assign(workspace.staff[0],{joinDate:'2023-12-03',salary:{monthlyBase:4000},historicalLeave:[
   {source:'jisr',type:'اعتيادية',date:'2025-02-01',end:'2025-02-06',days:6,deductedDays:5}],
   leaveBalanceAdjustments:[{days:0.5,at:'2025-03-01'},{days:3,at:'2025-12-03'}]});
 workspace.requests=[
   {id:'taken',staffId:'s',type:'Annual leave',status:'Approved',date:'2025-12-02'},
   {id:'future',staffId:'s',type:'Annual leave',status:'Approved',date:'2025-12-03'}];
}));
test('HTTP first ticket mention sends one private email after the comment is saved',async()=>{
 const received=[];
 const webhook=createServer(async(req,res)=>{
   let body='';
   for await(const chunk of req)body+=chunk;
   received.push(JSON.parse(body));
   res.writeHead(204).end();
 });
 await new Promise(resolve=>webhook.listen(0,'127.0.0.1',resolve));
 try {
   await fixture(async({call,read,today})=>{
     const requestId='490194de-0a4c-4813-a28d-3817c0618380';
     const created=await call('/api/follow-up/create','m',{requestId,name:'Private ticket',branchId:'a',assigneeId:'hr',dueOn:today,text:'Initial comment'});
     assert.equal(created.status,200,JSON.stringify(created.data));
     const itemId='ticket:'+requestId;
     const body={operation:'comment',itemId,expectedVersion:1,text:'Private comment for @Other',mentionIds:['other']};
     const route='/api/employee/follow-up/tickets';
     assert.equal((await call(route,'hr',body)).status,200);
     assert.ok(read().followUpAssignments.find(record=>record.itemId===itemId).mentionIds.includes('other'));
     assert.equal((await call(route,'hr',{...body,expectedVersion:2,text:'Mention again'})).status,200);
     const deadline=Date.now()+2000;
     while(!received.some(message=>message.to==='other@example.com')&&Date.now()<deadline)
       await new Promise(resolve=>setTimeout(resolve,20));
     const mentions=received.filter(message=>message.to==='other@example.com');
     assert.equal(mentions.length,1);
     assert.ok(mentions[0].subject.includes(created.data.ticketNumber));
     assert.ok(mentions[0].text.includes('/company/11111111-1111-4111-8111-111111111111/#followup'));
     assert.doesNotMatch(JSON.stringify(mentions[0]),/Private ticket|Private comment/);
     const initialId='290194de-0a4c-4813-a28d-3817c0618381';
     const initial={requestId:initialId,name:'New ticket',branchId:'a',assigneeId:'hr',dueOn:today,text:'Hello @other',mentionIds:['other','other']};
     const choices=await call('/api/follow-up/choices','m',{forNewTicket:true});
     assert.equal(choices.status,200);
     assert.deepEqual(choices.data.mentionChoices.find(person=>person.id==='other'),{id:'other',name:'other',nameEn:'other'});
     assert.ok(!choices.data.mentionChoices.some(person=>person.id==='s'));
     const mobileChoices=await call(route,'m');
     assert.deepEqual(mobileChoices.data.mentionChoices,choices.data.mentionChoices);
     assert.equal((await call('/api/follow-up/create','m',{...initial,mentionIds:['s']})).status,400);
     assert.ok(!read().followUpAssignments.some(record=>record.itemId==='ticket:'+initialId));
     const initialTicket=await call('/api/follow-up/create','m',initial);
     assert.equal(initialTicket.status,200);
     assert.equal((await call('/api/follow-up/create','m',initial)).status,200);
     const saved=read().followUpAssignments.find(record=>record.itemId==='ticket:'+initialId);
     assert.deepEqual(saved.mentionIds,['other']);
     assert.deepEqual(saved.comments[0].mentionIds,['other']);
     const session=await call('/api/employee/session','other');
     assert.ok(session.data.ticketNotices.some(notice=>notice.id===saved.itemId&&notice.key===saved.comments[0].id));
     const ticketDetails=await call(route+'?itemId='+encodeURIComponent(saved.itemId),'other');
     assert.ok(ticketDetails.data.comments.some(comment=>comment.text===initial.text));
     const initialMails=()=>received.filter(message=>message.to==='other@example.com'&&message.subject.includes(initialTicket.data.ticketNumber));
     const waitForEmail=Date.now()+2000;
     while(!initialMails().length&&Date.now()<waitForEmail)await new Promise(resolve=>setTimeout(resolve,20));
     assert.equal(initialMails().length,1);
   },undefined,{
     DAWAMAK_MAIL_WEBHOOK:'http://127.0.0.1:'+webhook.address().port,
     DAWAMAK_PUBLIC_ORIGIN:'https://www.dawamkom.net',
   });
 } finally { await new Promise(resolve=>webhook.close(resolve)); }
});
test('HTTP employment termination preserves the employee profile and punches and revokes employee access',async()=>fixture(async({call,read,today})=>{
 const before=read();
 assert.equal((await call('/api/staff/remove','owner',{staffId:'s',details:'  '})).status,400);
 const response=await call('/api/staff/remove','owner',{staffId:'s',details:'End of contract'});
 assert.equal(response.status,200,response.data.error);
 const after=read(),employee=after.staff.find(person=>person.id==='s');
 assert.deepEqual(employee.termination,{date:today,details:'End of contract'});
 const tickets=after.followUpAssignments.filter(record=>record.snapshot?.name.startsWith('إكمال إجراءات إنهاء عقد '));
 assert.equal(tickets.length,1);
 assert.equal(tickets[0].snapshot.branchId,employee.branchId);
 assert.equal(tickets[0].status,'new');
 assert.equal(tickets[0].assigneeId,null);
 assert.deepEqual(tickets[0].comments,[]);
 assert.equal((await call('/api/staff/remove','owner',{staffId:'s',details:'End of contract'})).status,400);
 assert.equal(read().followUpAssignments.filter(record=>record.snapshot?.name.startsWith('إكمال إجراءات إنهاء عقد ')).length,1);
 assert.equal(employee.branchId,before.staff.find(person=>person.id==='s').branchId);
 assert.equal(employee.email,before.staff.find(person=>person.id==='s').email);
 assert.equal(employee.account,undefined);
 assert.deepEqual(after.punches,before.punches);
 assert.equal((await call('/api/employee/session','s')).status,401);
}));
test('HTTP opens and submits employee requests on behalf of staff only within administrator branches',async()=>fixture(async({call,read,today,yesterday})=>{
 const people='/api/employee/request-applicants',requests='/api/employee/requests';
 assert.deepEqual((await call(people,'m')).data.branches.map(branch=>branch.id),['a']);
 assert.deepEqual((await call(people,'hr')).data.branches.map(branch=>branch.id),['a','b']);
 assert.equal((await call(people,'s')).status,403);
 assert.equal((await call(people+'?staffId=other','m')).status,403);
 assert.equal((await call(people+'?staffId=s','m')).status,200);
 assert.equal((await call('/api/employee/punches?date='+yesterday+'&staffId=s','m')).data.arrival.time,yesterday+'T09:00:00+03:00');
 assert.equal((await call('/api/employee/punches?date='+yesterday+'&staffId=other','m')).status,403);
 const body={type:'Attendance excuse',date:today,note:'Fixture',onBehalfOf:'s',excuseTime:'15:30'};
 assert.equal((await call(requests,'s',body)).status,403);
 assert.equal((await call(requests,'m',{...body,onBehalfOf:'other'})).status,403);
 assert.equal((await call(requests,'m',{...body,excuseTime:'24:10'})).status,400);
 const response=await call(requests,'m',body);
 assert.equal(response.status,200,response.data.error);
 const [request]=read().requests;
 assert.equal(request.staffId,'s');
 assert.equal(request.submittedByStaffId,'m');
 assert.equal(request.status,'Pending');
 assert.ok((await call('/api/employee/session','s')).data.ownRequests.some(item=>item.id===request.id));
},workspace=>{workspace.staff.find(p=>p.id==='hr').roleBranchIds={HR:['a','b']};}));
test('mobile follow-up shows the recorded thread, versioned replies and files to authorized employees',async()=>fixture(async({call,read,today,base,tokens})=>{
 const route='/api/employee/follow-up/tickets',requestId='767cc368-5c16-4839-a657-2a16361c75de',itemId='ticket:'+requestId;
 const detail=route+'?itemId='+encodeURIComponent(itemId);
 const initial=await call(route,'m',{operation:'create',requestId,name:'Fixture ticket',branchId:'a',assigneeId:'hr',dueOn:today,text:'Starting the ticket'});
 assert.equal(initial.status,200);
 const list=who=>call(route,who).then(r=>r.data.tickets.find(t=>t.id===itemId));
 assert.equal((await list('hr')).canReceive,true);
 assert.equal((await list('m')).canReceive,false);
 let thread=(await call(detail,'hr')).data;
 assert.equal(thread.version,1);
 assert.equal(thread.number,initial.data.number);
 assert.equal(thread.createdByName,'مدير أ');
 assert.equal(thread.createdByNameEn,'Manager A');
 assert.equal(thread.assigneeNameEn,'HR fixture');
 assert.equal(thread.branchName,'A');
 assert.equal(thread.dueOn,today);
 assert.equal(thread.ticketStatus,'new');
 assert.deepEqual(thread.events.map(e=>e.type),['details']);
 assert.equal(thread.events[0].to.assigneeNameEn,'HR fixture');
 assert.equal(thread.comments[0].actorName,'مدير أ');
 assert.equal((await call('/api/employee/follow-up/receive','hr',{itemId,expectedVersion:1})).status,200);
 const file={name:'تقرير.pdf',mime:'application/pdf',data:Buffer.from('%PDF fictional report').toString('base64')};
 const comment={operation:'comment',itemId,expectedVersion:2,text:'',attachment:file};
 assert.equal((await call(route,'hr',{...comment,expectedVersion:1})).status,400);
 assert.equal((await call(route,'hr',{...comment,attachment:{...file,data:'YWJj'}})).status,400);
 const attempts=await Promise.all([call(route,'hr',comment),call(route,'hr',comment)]);
 assert.equal(attempts.filter(r=>r.status===200).length,1);
 assert.ok(attempts.filter(r=>r.status!==200).every(r=>[400,409].includes(r.status)));
 assert.equal((await call(route,'hr',comment)).status,400);
 thread=(await call(detail,'hr')).data;
 assert.deepEqual(thread.events.map(e=>e.type),['details','received','comment']);
 assert.deepEqual(thread.events.map(e=>e.by),['m','hr','hr']);
 assert.deepEqual(thread.events.map(e=>e.at),read().followUpAssignments.find(r=>r.itemId===itemId).events.map(e=>e.at));
 assert.equal(thread.events[1].from.status,'new');
 assert.equal(thread.events[1].to.status,'in-progress');
 assert.equal(thread.comments.length,2);
 assert.deepEqual(thread.comments[1].attachment,{name:file.name,mime:file.mime});
 assert.doesNotMatch(JSON.stringify(thread),/passwordHash|sessionHash|notifyTo|@example\.com/);
 assert.ok(!JSON.stringify(thread).includes(file.data));
 const url=base+'/api/employee/follow-up/attachment?'+new URLSearchParams({itemId,commentId:thread.comments[1].id});
 const cookie=who=>'dawamkom_employee='+tokens[who]+'; dawamkom_employee_session='+tokens[who];
 const getFile=(cookieValue,query='')=>fetch(url+query,{headers:{Cookie:cookieValue}});
 for(const query of ['','&view=inline']){
   const response=await getFile(cookie('m'),query);
   assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),file.mime);
   assert.ok(response.headers.get('content-disposition').startsWith(query?'inline;':'attachment;'));
   assert.equal(await response.text(),'%PDF fictional report');
 }
 const concurrentOwner='; dawamkom_company='+tokens.owner;
 assert.equal((await call(detail,'other',null,cookie('other')+concurrentOwner)).status,404);
 assert.equal((await getFile(cookie('other')+concurrentOwner)).status,404);
 for(const denied of [cookie('s'),'dawamkom_company='+tokens.owner,'']){
   assert.equal((await getFile(denied)).status,403);
 }
 assert.equal((await call(route,'m',{operation:'comment',itemId,expectedVersion:3,text:'@Other',mentionIds:['other']})).status,200);
 assert.equal((await getFile(cookie('other'))).status,200);
 assert.equal((await call(route,'m',{operation:'close-ticket',itemId,expectedVersion:4,closureNote:'Work verified'})).status,200);
 thread=(await call(detail,'hr')).data;
 assert.equal(thread.canReply,false);
 assert.equal(thread.ticketStatus,'completed');
 assert.equal(thread.events.at(-1).note,'Work verified');
 assert.equal(thread.events.at(-1).actorNameEn,'Manager A');
 assert.equal((await call(route,'hr',{...comment,expectedVersion:5})).status,400);
 const doc='document:fixture:'+today;
 const restricted=(await call(route+'?itemId='+encodeURIComponent(doc),'m')).data;
 assert.equal(restricted.canReadThread,false);
 assert.equal(restricted.canReply,false);
 assert.deepEqual(restricted.comments,[]);assert.deepEqual(restricted.events,[]);
 assert.equal(restricted.createdBy,undefined);assert.equal(restricted.assigneeName,undefined);
 const docUrl=base+'/api/employee/follow-up/attachment?'+new URLSearchParams({itemId:doc,commentId:'attachment-1',view:'inline'});
 assert.equal((await fetch(docUrl,{headers:{Cookie:cookie('m')+concurrentOwner}})).status,404);
 assert.equal((await fetch(docUrl,{headers:{Cookie:cookie('hr')}})).status,200);
},(workspace,{today})=>{
 Object.assign(workspace.staff.find(p=>p.id==='m'),{nameAr:'مدير أ',nameEn:'Manager A'});
 Object.assign(workspace.staff.find(p=>p.id==='hr'),{nameEn:'HR fixture'});
 workspace.documents=[{id:'fixture',name:'Document notice',expiresOn:today}];
 workspace.notificationPreferences={documents:true};
 workspace.notificationSettings={documentRecipients:['m']};
 workspace.followUpAssignments.push({itemId:'document:fixture:'+today,snapshot:{id:'document:fixture:'+today,kind:'document',sourceId:'fixture',name:'Document notice',expiresOn:today},assigneeId:'hr',version:1,status:'new',
   events:[{type:'details',at:today+'T06:00:00Z',by:'hr'}],comments:[{id:'attachment-1',at:today+'T06:00:00Z',by:'hr',text:'Private',attachment:{name:'private.pdf',mime:'application/pdf',data:Buffer.from('%PDF private').toString('base64')}}]});
}));
test('HTTP creates a scoped, numbered follow-up ticket with attachments and idempotent retries',async()=>fixture(async({call,read,today,base,tokens})=>{
 const requestId='490194de-0a4c-4813-a28d-3817c0618380';
 const body={requestId,name:'Fixture ticket',branchId:'a',assigneeId:'hr',dueOn:today,text:'Fixture comment',attachments:[
  {name:'sample.pdf',mime:'application/pdf',data:Buffer.from('%PDF sample').toString('base64')},
  {name:'second.pdf',mime:'application/pdf',data:Buffer.from('%PDF second').toString('base64')},
 ]};
 const create=(who,fields={})=>call('/api/follow-up/create',who,{...body,...fields});
 assert.equal((await create('m',{branchId:'b'})).status,403);
 assert.equal((await create('m',{assigneeId:'other'})).status,400);
 const made=await create('m');assert.equal(made.status,200,JSON.stringify(made.data.error));
 assert.match(made.data.ticketNumber,/^\d{3}[A-Z]{3}$/);
 assert.equal((await create('m')).data.ticketNumber,made.data.ticketNumber);
 const records=read().followUpAssignments.filter(r=>r.itemId==='ticket:'+requestId);
 assert.equal(records.length,1);assert.equal(records[0].comments.length,2);
 const saved=made.data.followUpAssignments.find(r=>r.itemId===records[0].itemId);
 assert.equal(saved.comments[0].attachment.data,undefined);
 const url=base+'/api/follow-up/attachment?itemId='+encodeURIComponent(saved.itemId)+'&commentId=initial-0';
 const download=key=>fetch(url,{headers:{Cookie:'dawamkom_employee='+tokens[key]+'; dawamkom_employee_session='+tokens[key]}});
 const attachment=await download('hr');assert.equal(attachment.status,200);
 assert.match(attachment.headers.get('content-disposition'),/^attachment;/);
 const preview=key=>fetch(url+'&view=inline',{headers:{Cookie:'dawamkom_employee='+tokens[key]+'; dawamkom_employee_session='+tokens[key]}});
 const inline=await preview('hr');assert.equal(inline.status,200);
 assert.match(inline.headers.get('content-disposition'),/^inline;/);
 assert.equal(await inline.text(),await attachment.text());
 assert.equal((await preview('other')).status,404);
 assert.equal((await download('other')).status,404);
 const session=await call('/api/employee/session','hr');
 assert.ok(session.data.assignedTasks.some(task=>task.id===saved.itemId));
 const mobile='/api/employee/follow-up/tickets';
 assert.deepEqual((await call(mobile,'s')).data.tickets,[]);
 assert.ok((await call(mobile,'hr')).data.tickets.some(t=>t.id===saved.itemId&&t.editable));
 assert.ok(!(await call(mobile,'other')).data.tickets.some(t=>t.id===saved.itemId));
 const details=await call(mobile+'?itemId='+encodeURIComponent(saved.itemId),'hr');
 assert.equal(details.data.comments[0].attachment.name,'sample.pdf');
 assert.equal(details.data.comments[0].attachment.data,undefined);
 const edit={operation:'details',itemId:saved.itemId,expectedVersion:1,assigneeId:'hr',dueOn:today,status:'completed'};
 assert.equal((await call(mobile,'hr',edit)).status,400);
 const change=(who,operation,expectedVersion,fields={})=>call(mobile,who,{operation,itemId:saved.itemId,expectedVersion,...fields});
 assert.equal((await change('hr','comment',1,{text:'@Other',mentionIds:['s']})).status,400);
 assert.equal((await change('hr','comment',1,{text:'@Other',mentionIds:['other']})).status,200);
 assert.ok((await call(mobile,'other')).data.tickets.some(t=>t.id===saved.itemId&&!t.editable));
 assert.ok((await call('/api/employee/session','other')).data.ticketNotices.some(t=>t.id===saved.itemId));
 assert.equal((await change('other','comment',2,{text:'Reply'})).status,200);
 assert.equal((await change('hr','request-close',3)).status,200);
 assert.ok((await call('/api/employee/session','m')).data.ticketNotices.some(t=>t.id===saved.itemId&&t.closure));
 assert.equal((await change('other','approve-close',4)).status,400);
 assert.equal((await change('hr','comment',4,{text:'Still working'})).status,200);
 assert.equal((await change('hr','cancel-close',5)).status,200);
 assert.equal((await change('hr','request-close',6)).status,200);
 assert.equal((await change('m','reject-close',7)).status,200);
 assert.notEqual(read().followUpAssignments.find(r=>r.itemId===saved.itemId).status,'completed');
 assert.equal((await change('hr','request-close',8,{closureNote:'x'.repeat(2001)})).status,400);
 assert.equal((await change('hr','request-close',8,{closureNote:'  Delivered the report  '})).status,200);
 assert.ok((await call(mobile,'m')).data.tickets.some(ticket=>ticket.id===saved.itemId&&ticket.canDecideClose&&ticket.closureNote==='Delivered the report'));
 assert.equal((await change('m','approve-close',9)).status,200);
 assert.equal(read().followUpAssignments.find(record=>record.itemId===saved.itemId).completedClosure.note,'Delivered the report');
 const mobileNew=await call(mobile,'hr',{...body,requestId:'8dec1d86-7a01-4e31-b479-0664775233be',operation:'create'});
 assert.equal(mobileNew.status,200);
 assert.match(mobileNew.data.number,/^\d{3}[A-Z]{3}$/);
 const deletion={operation:'delete',itemId:saved.itemId,expectedVersion:10};
 assert.equal((await call(mobile,'other',deletion)).status,404);
 assert.equal((await call(mobile,'hr',{...deletion,expectedVersion:1})).status,409);
 assert.equal((await call(mobile,'hr',deletion)).status,200);
 assert.equal((await download('hr')).status,404);
 assert.ok(!(await call(mobile,'hr')).data.tickets.some(t=>t.id===saved.itemId));
 const newTicketId='ticket:8dec1d86-7a01-4e31-b479-0664775233be';
 const close={operation:'close-ticket',itemId:newTicketId,expectedVersion:1};
 assert.equal((await change('hr','close-ticket',9)).status,400);
 assert.ok((await call(mobile,'hr')).data.tickets.some(ticket=>ticket.id===newTicketId&&ticket.canCloseTicket));
 assert.notEqual((await call(mobile,'other',close)).status,200);
 assert.equal((await call(mobile,'hr',close)).status,200);
 assert.ok(read().followUpAssignments.some(record=>record.itemId===newTicketId&&record.status==='completed'&&record.events.at(-1).type==='close-ticket'));
 const ownerCreated=await call('/api/follow-up/create','owner',{...body,requestId:'585536eb-bdb1-447e-a842-15c31c0247cc'});
 assert.equal(ownerCreated.status,200);
 assert.equal((await call('/api/follow-up/update','owner',{...close,itemId:'ticket:585536eb-bdb1-447e-a842-15c31c0247cc'})).status,200);
 const reassignedId='ticket:31561e5c-00b6-4533-9a69-f7d8bad623bb';
 assert.equal((await create('owner',{requestId:reassignedId.slice(7)})).status,200);
 assert.equal((await call('/api/follow-up/update','hr',{itemId:reassignedId,expectedVersion:1,operation:'details',assigneeId:'m',dueOn:today,status:'new'})).status,200);
 assert.ok((await call(mobile,'hr')).data.tickets.some(ticket=>ticket.id===reassignedId&&ticket.canCloseTicket));
 assert.equal((await call('/api/employee/follow-up/receive','m',{itemId:reassignedId,expectedVersion:2})).status,200);
 assert.equal((await call(mobile,'m',{itemId:reassignedId,expectedVersion:3,operation:'submit-delivery'})).status,200);
 assert.equal((await call('/api/follow-up/update','m',{itemId:reassignedId,expectedVersion:4,operation:'close-ticket'})).status,400);
 assert.equal((await call('/api/follow-up/update','hr',{itemId:reassignedId,expectedVersion:4,operation:'close-ticket'})).status,200);
 assert.ok(read().followUpAssignments.some(record=>record.itemId===reassignedId&&record.delivery.state==='approved'&&record.status==='completed'));
 const desktopDelete={itemId:newTicketId,expectedVersion:2};
 assert.equal((await call('/api/follow-up/delete','other',desktopDelete)).status,404);
 assert.equal((await call('/api/follow-up/delete','owner',desktopDelete)).status,200);
 assert.ok(!read().followUpAssignments.some(r=>r.itemId===desktopDelete.itemId));
}));
test('HTTP adjusts annual leave once per request and keeps audit notes within the editing scope',async()=>fixture(async({call,read})=>{
 const route='/api/leave-balances/adjust';
 const history='/api/leave-balances/adjustments?staffId=s';
 const add={staffId:'s',requestId:'490194de-0a4c-4813-a28d-3817c0618380',operation:'add',days:2.5,note:'Fixture adjustment'};
 assert.equal((await call('/api/state','owner')).data.canAdjustLeaveBalances,true);
 assert.equal((await call('/api/state','m')).data.canAdjustLeaveBalances,true);
 assert.equal((await call('/api/state','hr')).data.canAdjustLeaveBalances,false);
 assert.equal((await call(route,'hr',add)).status,403);
 assert.equal((await call(route,'other',add)).status,403);
 assert.equal((await call(route,'m',{...add,staffId:'other'})).status,403);
 assert.equal((await call(route,'m',{...add,note:' '})).status,400);
 assert.equal((await call(route,'m',add)).status,200);
 assert.equal((await call(route,'m',add)).status,200);
 assert.equal((await call(route,'m',{...add,days:3})).status,409);
 const deduct={...add,requestId:'8dec1d86-7a01-4e31-b479-0664775233be',operation:'deduct',days:1};
 const saved=await call(route,'owner',deduct);
 assert.equal(saved.status,200);
 assert.deepEqual(read().staff[0].leaveBalanceAdjustments.map(({days,note,actor})=>({days,note,actor})),[
   {days:2.5,note:add.note,actor:'m'},{days:-1,note:add.note,actor:'account-owner'},
 ]);
 assert.ok(saved.data.staff.find(person=>person.id==='s').leaveBalanceAdjustments.every(entry=>!Object.hasOwn(entry,'note')));
 assert.equal((await call(history,'m')).data.adjustments.length,2);
 assert.equal((await call(history,'hr')).status,403);
 const remove={staffId:'s',operation:'remove',adjustmentId:deduct.requestId};
 assert.equal((await call(route,'hr',remove)).status,403);
 assert.equal((await call(route,'m',remove)).status,200);
 assert.equal((await call(route,'m',remove)).status,200);
 assert.equal((await call(route,'m',{...remove,adjustmentId:'missing'})).status,404);
 assert.deepEqual(read().staff[0].leaveBalanceAdjustments.map(({days})=>days),[2.5]);
 assert.deepEqual(read().staff[0].removedLeaveBalanceAdjustments.map(({days,removedBy})=>({days,removedBy})),[{days:-1,removedBy:'m'}]);
},workspace=>{
 workspace.staff[1].roleBranchIds={Manager:['a']};
 workspace.rolePermissions.HR.values.staffEdit=false;
}));
test('HTTP settles leave at the last working day with scoped, replay-safe audit and a frozen balance',async()=>fixture(async({call,read,today,yesterday})=>{
 const route='/api/leave-balances/adjust';
 const history='/api/leave-balances/adjustments?staffId=s';
 const settlement={staffId:'s',requestId:'490194de-0a4c-4813-a28d-3817c0618380',operation:'settle',
   endDate:yesterday,finalBalance:-2.43,expectedSettlementId:null,note:'Reconciled against the source leave ledger'};
 const before=read();
 assert.equal((await call(route,'m',{...settlement,staffId:'other'})).status,403);
 assert.equal((await call(route,'owner',{...settlement,endDate:'2099-01-01'})).status,400);
 const saved=await call(route,'owner',settlement);
 assert.equal(saved.status,200,saved.data.error);
 assert.deepEqual(saved.data.staff.find(person=>person.id==='s').leaveSettlement,
   {id:settlement.requestId,date:yesterday,balance:-2.43});
 assert.equal((await call(route,'owner',settlement)).status,200);
 assert.equal((await call(route,'owner',{...settlement,finalBalance:-2})).status,409);
 assert.equal((await call(route,'owner',{...settlement,requestId:'8dec1d86-7a01-4e31-b479-0664775233be'})).status,409);
 assert.equal((await call(history,'other')).status,403);
 const audit=(await call(history,'owner')).data.settlement;
 assert.equal(audit.note,settlement.note);
 assert.equal(audit.date,yesterday);
 assert.equal(audit.at.slice(0,10),new Date().toISOString().slice(0,10));
 const session=(await call('/api/employee/session','s')).data;
 assert.equal(session.leaveBalance.accrued,-2.43);
 assert.equal(session.leaveBalance.available,-2.43);
 assert.equal(session.leaveBalance.endDate,yesterday);
 assert.equal(session.today,today);
 const after=read();
 assert.deepEqual(after.requests,before.requests);
 assert.deepEqual(after.staff.find(person=>person.id==='s').account,before.staff.find(person=>person.id==='s').account);
},workspace=>{workspace.staff[1].roleBranchIds={Manager:['a']};}));
test('HTTP request toggles return only the persisted effective setting for the current scope',async()=>fixture(async({call,read})=>{
 const toggle=(who,enabled)=>call('/api/request-preferences',who,{type:'Shift change',enabled,compact:true});
 assert.deepEqual((await toggle('m',false)).data,{preference:{enabled:false}});
 assert.equal(read().branchRequestPreferences.a['Shift change'],false);
 assert.deepEqual((await toggle('m',true)).data,{preference:{enabled:true}});
 assert.equal((await toggle('s',false)).status,401);
 assert.deepEqual((await toggle('owner',false)).data,{preference:{enabled:false}});
 assert.deepEqual((await toggle('m',true)).data,{preference:{enabled:false}});
 assert.equal(read().requestPreferences['Shift change'],false);
}));
test('HTTP team leave supplies only scoped approved types, including unscheduled and punched employees', async () => {
  await fixture(async ({call,today,yesterday}) => {
    const path = '/api/employee/team-attendance?date=';
    const current = await call(path + today,'m');
    assert.equal(current.status,200);
    const byId = rows => Object.fromEntries(rows.map(row => [row.staffId,row]));
    const approved = byId(current.data.approvedLeaves);
    assert.deepEqual(Object.keys(approved).sort(),['hr','s']);
    assert.deepEqual(approved.s,{staffId:'s',name:'s',nameAr:'موظف تجريبي',nameEn:'Test employee',branchId:'a',types:['Annual leave']});
    assert.deepEqual(approved.hr.types,['Training leave','طارئة']);
    assert.equal(current.data.statusByStaff.s,'Approved leave');
    assert.equal(current.data.statusByStaff.hr,'Approved leave');
    assert.ok(!current.data.scheduledShifts.some(row => row.staffId === 'hr'));
    assert.ok(!current.data.absentShifts.some(row => row.staffId === 's' || row.staffId === 'hr'));
    assert.ok(!current.data.punches.some(row => row.staffId === 's' || row.staffId === 'hr'));
    assert.deepEqual((await call('/api/employee/session','m')).data.teamSummary.approvedLeaves,current.data.approvedLeaves);
    assert.equal((await call(path + today,'s')).status,403);

    const prior = (await call(path + yesterday,'m')).data;
    assert.deepEqual(prior.approvedLeaves.map(row => [row.staffId,row.types]),[['s',['Annual leave']]]);
    assert.equal(prior.statusByStaff.s,'Present');
    assert.deepEqual(prior.punches.filter(row => row.staffId === 's').map(row => row.kind).sort(),['in','out']);
    const beforeLeave = new Date(Date.parse(yesterday) - 86400000).toISOString().slice(0,10);
    assert.deepEqual((await call(path + beforeLeave,'m')).data.approvedLeaves,[]);
  }, (workspace,{today,yesterday}) => {
    workspace.leaveTypes.push('Training leave','Sick leave');
    const employee = workspace.staff.find(person => person.id === 's');
    Object.assign(employee,{nameAr:'موظف تجريبي',nameEn:'Test employee'});
    const unscheduled = workspace.staff.find(person => person.id === 'hr');
    unscheduled.periodIds = [];
    unscheduled.historicalLeave = [{source:'jisr',type:'طارئة',date:today,notes:'Private note'}];
    workspace.requests = [
      {staffId:'s',type:'Annual leave',status:'Approved',date:yesterday,end:today,reason:'Private reason'},
      {staffId:'s',type:'Sick leave',status:'Pending',date:today},
      {staffId:'m',type:'Sick leave',status:'Declined',date:today},
      {staffId:'hr',type:'Training leave',status:'Approved',date:today},
      {staffId:'hr',type:'Training leave',status:'Approved',date:today},
      {staffId:'other',type:'Sick leave',status:'Approved',date:today},
    ];
  });
});
test('HTTP team punches carry the earliest timed approval only for its matched shift, including overnight', async () => {
  const day = '2025-05-14', nextDay = '2025-05-15';
  const now = Date.parse(day + 'T23:30:00+03:00');
  const regular = {id:'day',kind:'fixed',start:'09:00',end:'12:00'};
  const overnight = {id:'night',kind:'fixed',start:'22:00',end:'06:00'};
  const recorded = (staffId,kind,time,shift) => ({
    staffId,kind,date:day,time:day+'T'+time+':00+03:00',shiftStart:Date.parse(day+'T'+shift.start+':00+03:00'),
  });
  const punches = [recorded('s','in','09:00',regular),recorded('s','out','12:00',regular),
    recorded('s','in','22:00',overnight),recorded('hr','in','09:00',regular)];
  await fixture(async ({call,read}) => {
    const result = await call('/api/employee/team-attendance?date='+day,'m');
    assert.equal(result.status,200);
    const rows = result.data.punches;
    const permitted = rows.find(row => row.staffId === 's' && row.shiftStart === punches[2].shiftStart);
    assert.equal(permitted.approvedDepartureAt,Date.parse(nextDay+'T02:30:00+03:00'));
    assert.equal(permitted.departureExcused,true);
    assert.equal(permitted.shiftStatus,'working');
    assert.equal(result.data.statusByStaff.s,'Working');
    assert.equal(result.data.workedMinutesByStaff.s,180);
    for (const row of rows.filter(row => row !== permitted)) assert.ok(!('approvedDepartureAt' in row));
    assert.equal(rows.find(row => row.staffId === 'hr').shiftStatus,'incomplete');
    assert.equal(rows.find(row => row.staffId === 'hr').departureExcused,undefined);
    const calendar = await call('/api/employee/calendar?month='+day.slice(0,7),'s');
    assert.equal(calendar.status,200);
    const personal = calendar.data.days.find(row => row.date === day);
    assert.deepEqual(personal.periods.map(period=>Boolean(period.departureExcused)),[false,true]);
    assert.equal(personal.workedMinutes,180);
    assert.deepEqual(read().punches,punches);
  }, workspace => {
    workspace.workPeriods = [regular,overnight];
    workspace.staff.find(person => person.id === 's').periodIds = ['day','night'];
    workspace.punches = punches;
    const permission = {staffId:'s',type:'Attendance excuse',excuseType:'Early departure',date:day,status:'Approved'};
    workspace.requests = [
      {...permission,excuseTime:'03:30'}, {...permission,excuseTime:'02:30'},
      {...permission,excuseTime:'01:00',status:'Pending'}, {...permission,staffId:'hr'},
    ];
  }, atTestTime(now));
});
test('HTTP team punches identify both managed branches and scope previous days',async()=>fixture(async({call,today,yesterday})=>{
 const {data}=await call('/api/employee/session','m');
 assert.deepEqual(data.teamSummary.branches,[{id:'a',name:'A'},{id:'b',name:'B'}]);
 assert.deepEqual(data.teamSummary.punches.map(({branchId})=>branchId),['a','b']);
 const route='/api/employee/team-attendance?date=';
 const past=await call(route+yesterday,'m');
 assert.equal(past.status,200);
 assert.deepEqual(past.data.punches.map(({staffId})=>staffId),['s','s','other']);
 assert.equal((await call(route+yesterday,'s')).status,403);
 assert.equal((await call(route+'9999-01-01','m')).status,400);
 assert.deepEqual((await call(route+today,'m')).data.punches,data.teamSummary.punches);
},(workspace,{today,yesterday})=>{
 workspace.staff.find(person=>person.id==='m').roleBranchIds={Manager:['a','b']};
 workspace.locations.push({id:'c',name:'C'});
 workspace.staff.push({id:'outside',name:'Outside',status:'Active',branchId:'c',managerId:'m'});
 for (const staffId of ['s','other','outside']) workspace.punches.push({staffId,kind:'in',date:today,time:today+'T09:00:00+03:00'});
 for (const staffId of ['other','outside']) workspace.punches.push({staffId,kind:'in',date:yesterday,time:yesterday+'T08:00:00+03:00'});
}));
test('HTTP active or ended shifts agree across team, calendar, correction and monthly summary at the same instant',async()=>{
 const day='2025-05-14',now=Date.parse(day+'T16:00:00+03:00');
 await fixture(async({call,read})=>{
  const original=read(), team=(await call('/api/employee/team-attendance?date='+day,'m')).data;
  const home=(await call('/api/employee/session','m')).data.teamSummary;
  assert.deepEqual(home.statusByStaff,team.statusByStaff);
  for(const [id,daily,shift,calendarStatus] of [
   ['s','Working','working','pending'],
   ['hr','Incomplete record','incomplete','issue'],
   ['m','Working','working','pending']
  ]){
   assert.equal(team.statusByStaff[id],daily);
   assert.equal(team.punches.find(p=>p.staffId===id).shiftStatus,shift);
   const calendar=(await call('/api/employee/calendar?month=2025-05',id)).data.days.find(row=>row.date===day);
   assert.equal(calendar.status,calendarStatus);assert.equal(Boolean(calendar.working),shift==='working');
   assert.deepEqual(calendar.missingPunchKinds,shift==='incomplete'?['out']:[]);
   const detail=(await call('/api/employee/punches?date='+day,id)).data;
   assert.equal(detail.inProgress,shift==='working');assert.equal(detail.periods[0].inProgress,detail.inProgress);
   const person=original.staff.find(p=>p.id===id);
   const summary=monthlyEmployeeSummary(original,person,'2025-05',now,{first:day,last:day});
   assert.deepEqual(summary.incompleteDates,shift==='incomplete'?[day]:[]);
   assert.equal(summary.workedMinutes,0);
  }
  assert.deepEqual(read().punches,original.punches);
 },w=>{
  w.workPeriods=[{id:'day',start:'09:00',end:'16:30'},{id:'ended',start:'09:00',end:'14:30',departure:{after:60}}];
  w.staff.find(p=>p.id==='hr').periodIds=['ended'];
  w.punches=['s','hr','m'].map(staffId=>({staffId,kind:'in',date:day,time:day+'T09:00:00+03:00'}));
  w.requests=[{id:'excuse',staffId:'m',type:'Attendance excuse',excuseType:'Early departure',excuseTime:'15:00',status:'Approved',date:day}];
 },atTestTime(now));
});
test('checkout closes at the configured deadline and a buffered exit keeps its original timestamp',async()=>{
 const day='2025-05-14', at=clock=>Date.parse(day+'T'+clock+'+03:00');
 const deadline=at('23:00:00');
 const arrival={staffId:'s',kind:'in',date:day,time:new Date(at('14:29:30')).toISOString(),shiftStart:at('07:00:00'),shiftEnd:deadline,flexible:true};
 for(const closed of [false,true]) await fixture(async({call,read})=>{
  const own=async()=>(await call('/api/employee/session','s')).data;
  const team=async()=>(await call('/api/employee/team-attendance?date='+day,'m')).data;
  const calendar=async()=>(await call('/api/employee/calendar?month=2025-05','s')).data.days.find(row=>row.date===day);
  const session=await own();
  assert.equal(session.punchedInAt,closed?null:arrival.time);
  assert.equal(session.departureClosesAt,closed?null:deadline);
  assert.equal(session.checkoutMissing,closed);
  assert.equal((await team()).statusByStaff.s,closed?'Incomplete record':'Working');
  assert.deepEqual((await calendar()).missingPunchKinds,closed?['out']:[]);
  assert.deepEqual(read().punches,[arrival]);
  if(!closed)return;
  const post=(id,capturedAt)=>call(registerRoute,'s',{kind:'out',punchId:attemptId(id),capturedAt});
  assert.equal((await post(100,deadline)).data.receipt.status,'rejected');
  assert.deepEqual(read().punches,[arrival]);
  const accepted=await post(101,at('22:00:00'));
  assert.equal(accepted.data.receipt.status,'accepted');
  assert.equal(accepted.data.punchTime,new Date(at('22:00:00')).toISOString());
  assert.deepEqual((await post(101,at('22:00:00'))).data,accepted.data);
  assert.equal((await own()).checkoutMissing,false);
  assert.equal((await team()).statusByStaff.s,'Present');
  assert.equal((await calendar()).status,'complete');
  assert.equal(read().punches.length,2);
 },workspace=>{
  workspace.workPeriods=[{id:'day',kind:'flexible',start:'07:00',end:'23:00',duration:420}];
  workspace.staff.find(person=>person.id==='s').attendanceMethods={anywhere:true};
  workspace.punches=[arrival];
 },atTestTime(closed?deadline:deadline-1));
});
test('fixed shift closes both windows and recovers a queued arrival and departure with their original times',async()=>{
 const day='2025-05-14', at=clock=>Date.parse(day+'T'+clock+'+03:00');
 const now=at('20:15:00')+1;
 await fixture(async({call,read})=>{
  const team=async()=>(await call('/api/employee/team-attendance?date='+day,'m')).data.statusByStaff;
  const own=async()=>(await call('/api/employee/session','s')).data;
  const session=await own();
  assert.equal(session.arrivalOpensAt,session.punchWindows.find(window=>window.start===at('14:00:00')).arrivalStart);
  assert.equal(session.arrivalClosesAt,at('14:15:00')+1);
  assert.equal((await team()).s,'Absent');
  assert.equal((await team()).hr,'Incomplete record');
  assert.equal((await call('/api/employee/punches?date='+day,'hr')).data.inProgress,false);
  const post=(kind,clock,id)=>call(registerRoute,'s',{kind,capturedAt:at(clock),punchId:attemptId(id)});
  assert.equal((await post('in','14:15:01',201)).data.receipt.status,'rejected');
  const arrival=await post('in','14:14:00',202);
  assert.equal(arrival.data.receipt.status,'accepted');
  assert.equal((await team()).s,'Incomplete record');
  assert.equal((await own()).checkoutMissing,true);
  assert.equal((await post('out','20:15:01',203)).data.receipt.status,'rejected');
  const departure=await post('out','20:14:00',204);
  assert.equal(departure.data.receipt.status,'accepted');
  assert.deepEqual((await post('in','14:14:00',202)).data,arrival.data);
  assert.deepEqual((await post('out','20:14:00',204)).data,departure.data);
  assert.equal((await own()).checkoutMissing,false);
  assert.equal((await team()).s,'Present');
  assert.equal((await team()).hr,'Incomplete record');
  assert.deepEqual(read().punches.map(p=>[p.staffId,p.kind,Date.parse(p.time)]),[
    ['hr','in',at('14:00:00')],['s','in',at('14:14:00')],['s','out',at('20:14:00')],
  ]);
 },workspace=>{
  workspace.workPeriods=[{id:'day',kind:'fixed',start:'14:00',end:'20:00',arrival:{after:15},departure:{after:15}}];
  workspace.staff.find(person=>person.id==='s').attendanceMethods={anywhere:true};
  workspace.punches=[{staffId:'hr',kind:'in',date:day,time:new Date(at('14:00:00')).toISOString()}];
 },atTestTime(now));
});
test('HTTP team attendance exempts approved full-day leave from absence and still reports a missed shift for pending leave', async () => {
  const first = '2025-05-13', last = '2025-05-14';
  const now = Date.parse(last + 'T14:00:00+03:00');
  await fixture(async ({call}) => {
    for (const day of [first,last]) {
      const {status, data} = await call('/api/employee/team-attendance?date=' + day, 'm');
      assert.equal(status, 200);
      assert.deepEqual(data.punches, []);
      for (const staffId of ['s', 'hr']) {
        assert.ok(data.scheduledShifts.some(row => row.staffId === staffId));
      }
      assert.equal(data.statusByStaff.s, 'Approved leave');
      assert.ok(!data.absentShifts.some(row => row.staffId === 's'));
      assert.equal(data.statusByStaff.hr, 'Absent');
      assert.ok(data.absentShifts.some(row => row.staffId === 'hr' && row.shiftStatus === 'absent'));
    }
  }, workspace => {
    workspace.punches = [];
    const leave = {type:'Annual leave', date:first, end:last};
    workspace.requests = [
      {...leave, id:'approved-leave', staffId:'s', status:'Approved'},
      {...leave, id:'pending-leave', staffId:'hr', status:'Pending'},
    ];
  }, atTestTime(now));
});
test('HTTP team attendance retains an approved early departure without filling a missing punch', async () => fixture(async ({call,read,yesterday}) => {
 const before=read().punches;
 const {status,data}=await call('/api/employee/team-attendance?date='+yesterday,'m');
 assert.equal(status,200);
 const rows=id=>data.punches.filter(row=>row.staffId===id);
 assert.deepEqual(rows('s').map(row=>[row.kind,row.shiftStatus]),[['in','incomplete'],['in','incomplete']]);
 assert.ok(rows('s')[0].approvedDepartureAt);
 assert.deepEqual(rows('m').map(row=>row.shiftStatus),['incomplete']);
 assert.ok(data.absentShifts.some(row=>row.staffId==='hr' && row.shiftStatus==='absent'));
 const schedule=data.scheduledShifts.find(row=>row.staffId==='hr');
 assert.deepEqual([schedule.name,schedule.nameAr,schedule.nameEn],['hr','اسم تجريبي','Example Staff']);
 assert.ok(data.scheduledShifts.every(row=>row.staffId!=='other'));
 assert.equal(data.workedMinutesByStaff.s,undefined);
 assert.deepEqual(read().punches,before);
},(workspace,{yesterday,today})=>{
 workspace.workPeriods.push({id:'evening',name:'Evening',kind:'fixed',start:'18:00',end:'22:00'});
 Object.assign(workspace.staff.find(p=>p.id==='hr'),{nameAr:'اسم تجريبي',nameEn:'Example Staff'});
 workspace.staff.find(p=>p.id==='s').periodIds=['day','evening'];
 workspace.punches=[['s','09:00'],['s','18:00'],['m','09:00']].map(([staffId,time])=>({staffId,kind:'in',date:yesterday,time:yesterday+'T'+time+':00+03:00'}));
 const approval={type:'Attendance excuse',excuseType:'Early departure',status:'Approved',date:yesterday};
 workspace.requests=[
  {...approval,id:'evening-excuse',staffId:'s',excuseTime:'20:00'},
  {...approval,id:'no-arrival',staffId:'hr',excuseTime:'16:00'},
  {...approval,id:'pending',staffId:'m',status:'Pending'},
  {...approval,id:'declined',staffId:'m',status:'Declined'},
  {...approval,id:'other-day',staffId:'m',date:today},
  {...approval,id:'other-kind',staffId:'m',excuseType:'During work'},
 ];
}));
test('approved early departure does not complete a closed shift missing a checkout',async()=>fixture(async({call,read,today,yesterday})=>{
 const punches=read().punches;
 for(const day of [yesterday,today]){
  const calendar=async()=>(await call('/api/employee/calendar?month='+day.slice(0,7),'s')).data.days.find(row=>row.date===day);
  const sent=await call('/api/employee/requests','s',{type:'Attendance excuse',date:day,excuseType:'Early departure',excuseTime:'17:00',reason:'Personal',note:'Fixture'});
  assert.equal(sent.status,200,JSON.stringify(sent.data));
  const id=read().requests.at(-1).id;
  for(const reviewer of ['m','hr']){
   const pending=await calendar();
   assert.notEqual(pending.status,'complete');
   if(day===yesterday)assert.deepEqual(pending.missingPunchKinds,['out']);
   assert.equal((await call('/api/employee/team-decision',reviewer,{id,status:'Approved'})).status,200);
  }
  const reviewed=await calendar();
  const closed=Date.now()>Date.parse(day+'T21:00:00+03:00');
  assert.equal(reviewed.status,closed?'issue':'pending');
  assert.equal(Boolean(reviewed.attendedWithPermission),false);
  assert.deepEqual(reviewed.missingPunchKinds,closed?['out']:[]);assert.equal(reviewed.workedMinutes,0);
  const team=(await call('/api/employee/team-attendance?date='+day,'m')).data;
  assert.equal(team.punches.find(row=>row.staffId==='s').shiftStatus,closed?'incomplete':
    Date.now()>=Date.parse(day+'T12:00:00+03:00')?'working':'pending');
  const state=read(), employee=state.staff.find(p=>p.id==='s');
  assert.equal(attendanceState(state,employee,day,Date.parse(day+'T17:00:00+03:00')),'Working');
  const report=monthlyEmployeeSummary(state,employee,day.slice(0,7),Date.now(),{first:day,last:day});
  assert.equal(report.workedDays,0);assert.deepEqual(report.incompleteDates,closed?[day]:[]);assert.equal(report.workedMinutes,0);
 }
 assert.deepEqual(read().punches,punches);
},(w,{today,yesterday})=>{
 Object.assign(w.workPeriods[0],{start:'12:00',end:'20:00'});
 w.approvalChains['Attendance excuse']=['m','hr'];
 w.punches=[yesterday,today].map(date=>({date,staffId:'s',kind:'in',time:date+'T12:00:00+03:00'}));
}));
test('HTTP team attendance requires a real checkout for both automatic and manager-approved early departures',async()=>fixture(async({call,yesterday})=>{
 const {status,data}=await call('/api/employee/team-attendance?date='+yesterday,'m');
 assert.equal(status,200);
 for(const staffId of ['s','hr']){
  const rows=data.punches.filter(row=>row.staffId===staffId);
  assert.deepEqual(rows.map(row=>[row.kind,row.shiftStatus,row.shiftClosed]),[['in','incomplete',true]]);
  assert.equal(data.workedMinutesByStaff[staffId],undefined);
 }
},(workspace,{yesterday})=>{
 workspace.workPeriods=[{id:'day',name:'Afternoon',kind:'fixed',start:'14:00',end:'22:00'}];
 workspace.punches=[['s','13:52'],['hr','13:55']].map(([staffId,time])=>({staffId,kind:'in',date:yesterday,time:yesterday+'T'+time+':00+03:00'}));
 workspace.requests=[['s','20:00',false],['hr','18:51',true]].map(([staffId,excuseTime,autoApproved])=>({
  id:'excuse-'+staffId,staffId,excuseTime,autoApproved,date:yesterday,type:'Attendance excuse',excuseType:'Early departure',status:'Approved'
 }));
}));
test('HTTP closed flexible shift exposes the exact shortfall across multiple punch pairs', async () => fixture(async ({call,read,yesterday}) => {
 const {status,data}=await call('/api/employee/team-attendance?date='+yesterday,'m');
 assert.equal(status,200);
 const rows=data.punches.filter(row=>row.staffId==='s');
 assert.equal(rows.length,6);
 assert.ok(rows.every(row=>row.shiftClosed && row.shiftStatus==='shortfall' && row.shortfallMinutes===6));
 assert.equal(data.statusByStaff.s,'Insufficient hours');
 assert.equal(data.workedMinutesByStaff.s,474);
 const calendar=(await call('/api/employee/calendar?month='+yesterday.slice(0,7),'s')).data.days.find(item=>item.date===yesterday);
 assert.equal(calendar.status,'issue');assert.equal(calendar.shortfallMinutes,6);assert.deepEqual(calendar.missingPunchKinds,[]);
 const workspace=read(),person=workspace.staff.find(p=>p.id==='s');
 const summary=monthlyEmployeeSummary(workspace,person,yesterday.slice(0,7),Date.now(),{first:yesterday,last:yesterday});
 assert.deepEqual(summary.shortfallDates,[yesterday]);assert.deepEqual(summary.incompleteDates,[]);
 assert.equal(summary.requiredMinutes,480);assert.equal(summary.workedMinutes,474);
}, (workspace,{yesterday})=>{
 workspace.workPeriods=[{id:'day',name:'Flexible',kind:'flexible',start:'08:00',end:'23:00',duration:480}];
 workspace.punches=['11:02','12:04','14:33','21:05','21:06','21:26'].map((time,index)=>({
  staffId:'s',kind:index%2?'out':'in',date:yesterday,time:yesterday+'T'+time+':00+03:00',
 }));
}));
test('HTTP password sign-in persists the employee session by default and logout revokes it',async()=>fixture(async({call,tokens})=>{
 const binding=`dawamkom_employee=${tokens.s}`;
 const login=await call('/api/employee/login',null,{email:'s@example.com',password:'FixtureOnly123!'},binding);
 assert.equal(login.status,200);
 assert.match(login.cookie,/Max-Age=34560000(?:;|$)/);
 const session=login.cookie.match(/dawamkom_employee_session=[^;]+/)[0];
 const cookie=`${binding}; ${session}`;
 assert.equal((await call('/api/employee/session',null,null,cookie)).status,200);
 const logout=await call('/api/employee/logout',null,{},cookie);
 assert.equal(logout.status,200);
 assert.match(logout.cookie,/Max-Age=0(?:;|$)/);
 assert.equal((await call('/api/employee/session',null,null,cookie)).status,401);
}));
test('HTTP genuine browser change follows configured role stages, binds only after final approval and never enters employee request types',async()=>fixture(async({call,read,hash,tokens})=>{
 const config=await call('/api/approval-chains','owner',{type:'Device change',steps:['role:HR','direct-manager']});assert.equal(config.status,200,JSON.stringify(config.data));
 const own=await call('/api/employee/session','s');assert.ok(!own.data.attendanceTypes.includes('Device change'));assert.ok(!own.data.leaveTypes.includes('Device change'));
 assert.equal((await call('/api/employee/requests','s',{type:'Device change',date:own.data.today,note:'Not manual'})).status,400);
 const login={email:'s@example.com',password:'FixtureOnly123!'};
 const started=await call('/api/employee/login',null,login);
 assert.equal(started.status,202,JSON.stringify(started.data));
 assert.equal(started.data.pending,true);assert.equal(started.data.changeRequired,undefined);assert.match(started.data.error,/بانتظار الموافقة/);
 const cookie=started.cookie.split(';')[0];
 const pending=read().staff.find(p=>p.id==='s').account,requestId=pending.requestedAt,candidate=pending.pendingBrowser;
 assert.notEqual(candidate,hash(tokens.s));assert.equal(pending.browser,hash(tokens.s));assert.deepEqual(pending.pendingApprovalSteps,['m','role:HR']);
 assert.equal((await call('/api/employee/session','m')).data.deviceRequests.length,1);
 for(const who of ['hr','other'])assert.equal((await call('/api/employee/session',who)).data.deviceRequests.length,0);
 const decision={staffId:'s',requestId,decision:'approve'};
 for(const who of ['hr','other'])assert.equal((await call('/api/employee/device-approval',who,decision)).status,403);
 const first=await call('/api/employee/device-approval','m',decision);assert.equal(first.status,200);assert.equal(first.data.forwarded,true);
 assert.equal(read().staff.find(p=>p.id==='s').account.browser,hash(tokens.s));assert.equal((await call('/api/employee/device-approval','m',decision)).status,403);
 assert.equal((await call('/api/employee/session','hr')).data.deviceRequests.length,1);
 const final=await call('/api/employee/device-approval','hr',decision);assert.equal(final.status,200,JSON.stringify(final.data));
 const saved=read().staff.find(p=>p.id==='s').account;
 assert.equal(saved.browser,candidate);assert.equal(saved.pendingBrowser,undefined);assert.equal(saved.pendingApprovalSteps,undefined);
 assert.deepEqual(read().browserRequestHistory.at(-1).approvalHistory.map(entry=>entry.approverId),['m','hr']);
 assert.equal((await call('/api/employee/device-approval','hr',decision)).status,400);
 assert.equal((await call('/api/employee/login',null,login,cookie)).data.approved,true);
 assert.equal((await call('/api/employee/session','s')).status,401);
}));
test('HTTP a rejected new device can request again while the original device remains approved',async()=>fixture(async({call,read})=>{
 const login={email:'s@example.com',password:'FixtureOnly123!'};
 const account=()=>read().staff.find(person=>person.id==='s').account;
 const first=await call('/api/employee/login',null,login);
 const original=account().browser,id=account().requestedAt,cookie=first.cookie.split(';')[0];
 const rejected=await call('/api/employee/device-approval','m',{staffId:'s',requestId:id,decision:'reject',rejectionNote:'Fictional device'});
 assert.equal(rejected.status,200,JSON.stringify(rejected.data));
 assert.equal(account().browser,original);assert.equal(account().pendingBrowser,undefined);
 assert.equal((await call('/api/employee/session','s')).status,200);
 const again=await call('/api/employee/login',null,login,cookie);
 assert.equal(again.status,202);assert.notEqual(account().requestedAt,id);
 assert.notEqual(again.cookie.split(';')[0],cookie);
 assert.equal((await call('/api/requests','m')).data.deviceRequests.length,1);
}));

test('HTTP a password reset cancels a pending device request and the replacement password can start a fresh approval',async()=>fixture(async({call,read})=>{
 const login=password=>call('/api/employee/login',null,{email:'s@example.com',password});
 const account=()=>read().staff.find(person=>person.id==='s').account;
 const initial=await login('FixtureOnly123!');
 assert.equal(initial.status,202);
 const initialId=account().requestedAt;
 const password='FictionalReplacement123!';
 const reset=await call('/api/staff/password','owner',{staffId:'s',password,confirmation:password});
 assert.equal(reset.status,200,JSON.stringify(reset.data));
 assert.equal(account().pendingBrowser,undefined);
 assert.equal((await call('/api/requests','m')).data.deviceRequests.length,0);
 assert.equal((await login('FixtureOnly123!')).status,401);
 assert.equal((await login(password)).status,202);
 assert.notEqual(account().requestedAt,initialId);
 assert.equal((await call('/api/requests','m')).data.deviceRequests[0].requestId,account().requestedAt);
}));

test('HTTP first device binding and authorized multi-device access do not create a browser change request',async()=>fixture(async({call,read})=>{
 for(const who of ['s','m']){
  const login=await call('/api/employee/login',null,{email:who+'@example.com',password:'FixtureOnly123!'});
  assert.equal(login.status,200);assert.equal(login.data.approved,true);
  assert.equal(read().staff.find(person=>person.id===who).account.pendingBrowser,undefined);
 }
 assert.equal((await call('/api/requests','owner')).data.deviceRequests.length,0);
},workspace=>{delete workspace.staff.find(person=>person.id==='s').account.browser;}));

test('HTTP device approval preserves an explicit role-only fallback for unassigned staff and blocks bypass of an ineligible assigned manager',async()=>fixture(async({call,read})=>{
 const login=email=>call('/api/employee/login',null,{email,password:'FixtureOnly123!'});
 const account=id=>read().staff.find(person=>person.id===id).account;
 for(const [id,email] of [['s','s@example.com'],['unavailable','unavailable@example.com'],['self','self@example.com']]){
  const failed=await login(email);
  assert.equal(failed.status,409);assert.match(failed.data.error,/مدير مباشر مؤهل/);
  assert.equal(failed.cookie,null);assert.equal(account(id).pendingBrowser,undefined);
 }
 const unassigned=await login('unassigned@example.com');
 assert.equal(unassigned.status,202);assert.deepEqual(account('unassigned').pendingApprovalSteps,['role:HR']);
 assert.equal((await call('/api/requests','hr')).data.deviceRequests[0].staffId,'unassigned');
 assert.equal((await call('/api/requests','other')).data.deviceRequests.length,0);
},workspace=>{
 const subject=workspace.staff.find(person=>person.id==='s');
 const extra=(id,managerId)=>({...structuredClone(subject),id,email:id+'@example.com',managerId});
 subject.managerId='other';
 workspace.staff.push(extra('unassigned',null),extra('unavailable','missing'),extra('self','self'));
 workspace.approvalChains['Device change']=['role:HR'];
}));

test('HTTP scoped team totals, truthful daily hours and mobile follow-up reassignment/receipt/close share permission checks',async()=>fixture(async({call,read,yesterday})=>{
 const summary=(await call('/api/employee/session','m')).data.teamSummary;assert.equal(summary.staff,3);
 const calendar=await call('/api/employee/calendar?month='+yesterday.slice(0,7),'s'),day=calendar.data.days.find(d=>d.date===yesterday);assert.equal(day.workedMinutes,480);assert.equal(day.punches[0].site,'Fixture site');assert.equal(day.punches[0].device,'iPhone');
 const itemId='residence:s:2026-12-01';assert.equal((await call('/api/employee/follow-up/options?itemId='+encodeURIComponent(itemId),'s')).status,403);
 const options=await call('/api/employee/follow-up/options?itemId='+encodeURIComponent(itemId),'m');assert.equal(options.status,200);assert.deepEqual(options.data.assignees.map(p=>p.id).sort(),['hr','m']);assert.ok(options.data.assignees.every(p=>!('email' in p)&&!('account' in p)));
 assert.equal((await call('/api/employee/follow-up/receive','hr',{itemId,expectedVersion:1})).status,400);
 const cross=await call('/api/employee/follow-up/update','m',{itemId,expectedVersion:1,assigneeId:'other',status:'new'});assert.equal(cross.status,400);assert.equal(read().followUpAssignments[0].version,1);
 const reassigned=await call('/api/employee/follow-up/update','m',{itemId,expectedVersion:1,assigneeId:'hr',status:'new'});assert.equal(reassigned.status,200);assert.equal((await call('/api/employee/follow-up/receive','m',{itemId,expectedVersion:2})).status,400);
 const values=Object.fromEntries(rolePermissionKeys.map(k=>[k,k==='requests']));
 assert.equal((await call('/api/role-permissions','owner',{role:'HR',expectedVersion:0,values,administrator:true})).status,200);
 const denied=await call('/api/employee/follow-up/receive','hr',{itemId,expectedVersion:2});assert.equal(denied.status,400);assert.match(denied.data.error,/permission/);assert.equal((await call('/api/employee/follow-up/options?itemId='+encodeURIComponent(itemId),'hr')).status,403);assert.equal(read().followUpAssignments[0].status,'new');
 values.tasks=true;assert.equal((await call('/api/role-permissions','owner',{role:'HR',expectedVersion:1,values,administrator:true})).status,200);
 assert.equal((await call('/api/employee/follow-up/receive','hr',{itemId,expectedVersion:2})).status,200);assert.equal(read().followUpAssignments[0].status,'in-progress');
 const version=read().followUpAssignments[0].version;
 const premature=await call('/api/employee/follow-up/update','hr',{itemId,expectedVersion:version,assigneeId:'hr',status:'completed'});
 assert.equal(premature.status,400);assert.equal(read().followUpAssignments[0].version,version);
 const route='/api/employee/follow-up/tickets';
 const submitted=await call(route,'hr',{itemId,expectedVersion:version,operation:'submit-delivery'});
 assert.equal(submitted.status,200,JSON.stringify(submitted.data));
 const delivery=read().followUpAssignments[0];assert.equal(delivery.status,'in-progress');assert.equal(delivery.delivery.reviewerId,'m');
 const approval={itemId,expectedVersion:delivery.version,operation:'approve-delivery'};
 assert.equal((await call(route,'hr',approval)).status,400);
 const closed=await call(route,'m',approval);
 assert.equal(closed.status,200,JSON.stringify(closed.data));assert.equal(read().followUpAssignments[0].status,'completed');
 assert.equal((await call('/api/employee/follow-up/options?itemId='+encodeURIComponent(itemId),'hr')).status,404);
}));

test('HTTP team punch rows show actual times and shifts in descending order within viewer scope',async()=>fixture(async({call})=>{
 const today='2025-05-14';
 const {data}=await call('/api/employee/session','m');
 assert.deepEqual(data.teamSummary.branches,[{id:'a',name:'A'}]);
 assert.equal(data.teamSummary.present,1);
 assert.deepEqual(data.teamSummary.punches.map(({administrator,shiftStart,shiftStatus,shiftClosed,scheduledStart,scheduledEnd,...punch})=>punch),[
   {staffId:'s',name:'s',branchId:'a',periodName:'Day',kind:'out',time:today+'T17:00:00+03:00'},
   {staffId:'s',name:'s',branchId:'a',periodName:'Day',kind:'in',time:today+'T09:35:00+03:00'},
   {staffId:'s',name:'s',branchId:'a',periodName:'Day',kind:'in',time:today+'T09:00:00+03:00'},
   {staffId:'hr',name:'hr',branchId:'a',periodName:null,kind:'out',time:today+'T09:00:00+03:00'},
 ]);
 assert.deepEqual(data.teamSummary.punches.map(({administrator,shiftStatus})=>[administrator,shiftStatus]),
   [[false,'complete'],[false,'complete'],[false,'complete'],[true,'incomplete']]);
 assert.equal((await call('/api/employee/session','s')).data.teamSummary,null);
},workspace=>{
 const today='2025-05-14';
 workspace.punches=[];
 workspace.punches.push({staffId:'s',kind:'in',date:today,time:today+'T09:35:00+03:00',shiftStart:Date.parse(today+'T09:00:00+03:00')});
 workspace.punches.push({staffId:'s',kind:'out',date:today,time:today+'T17:00:00+03:00'});
 for (const [staffId,kind] of [['s','in'],['hr','out'],['other','in']]) {
   workspace.punches.push({staffId,kind,date:today,time:today+'T09:00:00+03:00'});
 }
},atTestTime(Date.parse('2025-05-14T18:00:01+03:00'))));

test('HTTP calendar distinguishes missing punches without fabricating attendance',async()=>{
 for(const kind of ['in','out',null]) await fixture(async({call,read,yesterday})=>{
  const day=(await call('/api/employee/calendar?month='+yesterday.slice(0,7),'s')).data.days.find(d=>d.date===yesterday);
  assert.deepEqual(day.missingPunchKinds,kind?[kind==='in'?'out':'in']:[]);
  assert.equal(day.punches.length,kind?1:0);assert.equal(read().punches.length,kind?1:0);
 },w=>{w.punches=w.punches.filter(p=>p.kind===kind);});
 const today='2025-05-14';
 await fixture(async({call})=>{
  const day=(await call('/api/employee/calendar?month='+today.slice(0,7),'s')).data.days.find(d=>d.date===today);
  assert.deepEqual(day.missingPunchKinds,[]);assert.equal(day.working,true);
 },w=>{
  w.workPeriods[0].start='23:00';w.workPeriods[0].end='23:59';
  w.punches=[{staffId:'s',kind:'in',date:today,time:today+'T23:00:00+03:00'}];
 },atTestTime(Date.parse(today+'T23:30:00+03:00')));
});

test('HTTP fresh follow-up choices include authorized cross-branch administrators without exposing their employee profiles',async()=>fixture(async({call})=>{
 const state=(await call('/api/state','m')).data;assert.ok(!state.staff.some(p=>p.id==='hr'));assert.ok(!state.staff.some(p=>p.id==='gm'));assert.ok(state.followUpAssigneeChoices.some(p=>p.id==='hr'));assert.ok(state.followUpAssigneeChoices.some(p=>p.id==='gm'));assert.ok(state.followUpAssigneeChoices.every(p=>!('email' in p)&&!('salary' in p)&&!('account' in p)));
 const body={items:[{itemId:'residence:s:2026-12-01',expectedVersion:1}]};
 assert.ok([401,403].includes((await call('/api/follow-up/choices','s',body)).status));
 const options=await call('/api/follow-up/choices','m',body);assert.equal(options.status,200,JSON.stringify(options.data));assert.deepEqual(options.data.assignees.map(p=>p.id).sort(),['gm','hr','m']);assert.ok(options.data.assignees.every(p=>Object.keys(p).every(k=>['id','name','nameEn','role'].includes(k))));
 assert.equal((await call('/api/follow-up/choices','m',{items:[{itemId:'residence:other:2026-12-01',expectedVersion:0}]})).status,404);
 assert.equal((await call('/api/follow-up/choices','m',{items:[{...body.items[0],expectedVersion:99}]})).status,409);
 const bulk=await call('/api/follow-up/choices','owner',{items:[...body.items,{itemId:'residence:other:2026-12-01',expectedVersion:0}]});assert.deepEqual(bulk.data.assignees.map(p=>p.id),['hr']);
 const values=Object.fromEntries(rolePermissionKeys.map(k=>[k,false]));assert.equal((await call('/api/role-permissions','owner',{role:'General Manager',expectedVersion:0,values})).status,200);
 const fresh=await call('/api/follow-up/choices','m',body);assert.ok(!fresh.data.assignees.some(p=>p.id==='gm'));
},w=>{w.staff.find(p=>p.id==='hr').branchId='b';w.staff.find(p=>p.id==='hr').roleBranchIds={HR:['a','b']};w.staffRoles.push('General Manager');w.rolePermissions['General Manager']={values:{tasks:true}};w.staff.push({...w.staff.find(p=>p.id==='other'),id:'gm',name:'General manager fixture',role:'General Manager',roleBranchIds:{'General Manager':['a']},email:'gm@example.com'});}));

test('HTTP calendar recalculates legacy flexible punches against the effective period without editing records',async()=>{
 for(const scenario of ['complete','short','missing'])await fixture(async({call,read,yesterday})=>{
  const before=JSON.stringify(read().punches);
  const day=(await call('/api/employee/calendar?month='+yesterday.slice(0,7),'s')).data.days.find(d=>d.date===yesterday);
  assert.equal(day.status,scenario==='complete'?'complete':'issue');
  assert.equal(day.workedMinutes,scenario==='complete'?480:scenario==='short'?420:0);
  assert.deepEqual(day.missingPunchKinds,scenario==='missing'?['out']:[]);
  assert.equal(JSON.stringify(read().punches),before);
 },(w,{yesterday})=>{
  Object.assign(w.workPeriods[0],{kind:'flexible',start:'09:00',end:'22:00',duration:480});
  w.punches=['in',...(scenario==='missing'?[]:['out'])].map((kind,i)=>({staffId:'s',date:yesterday,kind,time:yesterday+'T'+(i?(scenario==='short'?'16:08':'17:08'):'09:08')+':00+03:00',shiftStart:Date.parse(yesterday+'T09:00:00+03:00'),flexible:false,device:'Unchanged legacy device'}));
 });
});

test('HTTP retroactive shift approval refreshes calendar color only after final approval and preserves raw punches',async()=>{
 for(const kind of ['fixed','flexible'])await fixture(async({call,read,yesterday})=>{
  const calendar=async()=>(await call('/api/employee/calendar?month='+yesterday.slice(0,7),'s')).data.days.find(d=>d.date===yesterday);
  const originals=read().punches.map(({kind,time,device})=>({kind,time,device}));
  assert.equal((await calendar()).status,'issue');
  const sent=await call('/api/employee/requests','s',{type:'Shift change',date:yesterday,end:yesterday,periodId:'replacement'});assert.equal(sent.status,200,JSON.stringify(sent.data));
  const request=(await call('/api/employee/session','s')).data.ownRequests.find(r=>r.type==='Shift change');
  assert.equal((await calendar()).status,'issue');
  assert.equal((await call('/api/employee/team-decision','m',{id:request.id,status:'Approved'})).status,200);
  assert.equal((await calendar()).status,'issue');
  assert.equal((await call('/api/employee/team-decision','hr',{id:request.id,status:'Approved'})).status,200);
  const day=await calendar();assert.equal(day.status,'complete');assert.equal(day.workedMinutes,480);assert.deepEqual(day.missingPunchKinds,[]);
  assert.deepEqual(read().punches.map(({kind,time,device})=>({kind,time,device})),originals);
 },(w,{yesterday})=>{
  Object.assign(w.workPeriods[0],{kind:'flexible',start:'09:00',end:'22:00',duration:540});
  w.workPeriods.push({id:'replacement',name:'Replacement',kind,start:kind==='fixed'?'10:00':'09:00',end:kind==='fixed'?'18:00':'22:00',duration:480});
  w.approvalChains['Shift change']=['m','hr'];
  w.punches=['in','out'].map((kind,i)=>({staffId:'s',date:yesterday,kind,time:yesterday+'T'+(i?'18:00':'10:00')+':00+03:00',shiftStart:Date.parse(yesterday+'T09:00:00+03:00'),flexible:true,device:'Original'}));
 });
});

test('HTTP administrators without an assigned direct manager auto-approve validated requests and keep system audit and loan effects',async()=>fixture(async({call,read,today,yesterday})=>{
 const send=async(body)=>{const r=await call('/api/employee/requests','hr',body);assert.equal(r.status,200,JSON.stringify(r.data));return read().requests.at(-1);};
 const leave=await send({type:'Annual leave',date:today,end:today,note:'Documentation'});assert.equal(leave.status,'Approved');assert.equal(leave.decidedBy,'system');assert.equal(leave.autoApproved,true);assert.equal(leave.approvalHistory[0].approverId,'system');
 const loan=await send({type:'Loan request',date:today,note:'Documentation',loanAmount:1000,repaymentInstallments:2});assert.equal(loan.status,'Approved');assert.equal(read().loanSchedules.find(s=>s.requestId===loan.id).amount,1000);
 const shift=await send({type:'Shift change',date:yesterday,end:yesterday,periodId:'day'});assert.equal(shift.status,'Approved');assert.ok(read().workAssignments.some(a=>a.staffId==='hr'&&a.date===yesterday));
 const corrected=await send({type:'Missed punch',date:yesterday,correctionReason:'Forgot to punch',proposedIn:'09:00',proposedOut:'17:00'});assert.equal(corrected.status,'Approved');assert.equal(read().punches.filter(p=>p.staffId==='hr').length,2);
 const before=JSON.stringify(read());assert.equal((await call('/api/employee/requests','hr',{type:'Loan request',date:today,note:'Invalid',loanAmount:-1,repaymentInstallments:2})).status,400);assert.equal(JSON.stringify(read()),before);
 const own=(await call('/api/employee/session','hr')).data.ownRequests;assert.ok(own.every(r=>r.autoApproved));
 const ordinary=await call('/api/employee/requests','s',{type:'Loan request',date:today,note:'Still reviewed',loanAmount:100,repaymentInstallments:1,autoApproved:true,decidedBy:'system'});assert.equal(ordinary.status,200);assert.equal(read().requests.at(-1).status,'Pending');assert.equal(read().requests.at(-1).autoApproved,undefined);
 const manager=await call('/api/employee/requests','m',{type:'Loan request',date:today,note:'Has direct manager',loanAmount:100,repaymentInstallments:1});assert.equal(manager.status,200);assert.equal(read().requests.at(-1).status,'Pending');
},w=>{w.staff.find(p=>p.id==='hr').managerId=null;w.staff.find(p=>p.id==='s').managerId=null;w.staff.find(p=>p.id==='m').managerId='hr';w.rolePermissions.HR.values.requests=false;w.approvalChains['Annual leave']=['direct-manager'];}));

test('HTTP annual leave is one option and an advance deducts only after approval',async()=>fixture(async({call,read,today})=>{
 const type='Annual leave from future balance';
 const request={type,date:today,end:today,note:'Fictional leave'};
 const initial=(await call('/api/employee/session','s')).data;
 assert.ok(!initial.leaveTypes.includes(type));
 assert.equal((await call('/api/employee/requests','s',request)).status,400);
 assert.ok((await call('/api/state','owner')).data.leaveTypes.includes(type));
 assert.equal((await call('/api/request-preferences','owner',{type,enabled:true})).status,200);
 const options=(await call('/api/employee/session','s')).data.leaveTypes;
 assert.equal(options.filter(option=>option==='Annual leave').length,1);
 assert.ok(!options.includes(type));
 assert.equal((await call('/api/employee/requests','s',{...request,type:'Annual leave'})).status,200);
 const pending=read().requests.at(-1);
 assert.equal(pending.status,'Pending');
 assert.equal((await call('/api/employee/session','s')).data.leaveBalance.accrued,0);
 assert.equal((await call('/api/decision','m',{id:pending.id,status:'Approved'})).status,200);
 assert.equal((await call('/api/employee/session','s')).data.leaveBalance.accrued,-1);
},(w,{today})=>{
 w.leavePreferences={availability:'accrued'};
 Object.assign(w.staff.find(p=>p.id==='s'),{currentLeaveBalance:0,currentLeaveBalanceDate:today,currentLeaveBalanceAt:today+'T00:00:00.000+03:00'});
}));

test('HTTP documented administrator browser change requires password and explicit request, audits automatic approval and revokes prior binding',async()=>fixture(async({call,read,tokens,hash})=>{
 const before=JSON.stringify(read());assert.equal((await call('/api/employee/login',null,{email:'hr@example.com',password:'Wrong123!',requestChange:true})).status,401);assert.equal(JSON.stringify(read()),before);
 const challenge=await call('/api/employee/login',null,{email:'hr@example.com',password:'FixtureOnly123!'});assert.equal(challenge.status,403);assert.equal(challenge.data.changeRequired,true);assert.equal(challenge.data.explicitChangeAllowed,true);assert.equal(JSON.stringify(read()),before);
 const approved=await call('/api/employee/login',null,{email:'hr@example.com',password:'FixtureOnly123!',requestChange:true});assert.equal(approved.status,200);assert.equal(approved.data.approved,true);assert.equal(approved.data.autoApproved,true);
 const w=read(),account=w.staff.find(p=>p.id==='hr').account;assert.notEqual(account.browser,hash(tokens.hr));assert.equal(account.pendingBrowser,undefined);assert.equal(account.managerSessions,undefined);assert.equal(w.browserRequestHistory.at(-1).approverId,'system');assert.equal(w.browserRequestHistory.at(-1).status,'Approved');
 assert.equal((await call('/api/employee/session','hr')).status,401);
 const ordinary=await call('/api/employee/login',null,{email:'s@example.com',password:'FixtureOnly123!',requestChange:true});assert.notEqual(ordinary.status,200);
},w=>{w.staff.find(p=>p.id==='hr').managerId=null;w.staff.find(p=>p.id==='s').managerId=null;w.rolePermissions.HR.values.anyBrowser=false;w.approvalChains['Device change']=['direct-manager'];}));

test('HTTP wallet links open without login and grant access only to explicitly shared file versions',async()=>fixture(async({call,read,base})=>{
 const route='/api/documents/shares';
 const open=link=>fetch(link,{redirect:'manual'});
 const make=(ids,who='owner')=>call(route,who,{action:'create',ids});
 assert.equal((await make(['first'],null)).status,401);
 assert.equal((await make(['first'],'m')).status,403);
 assert.equal((await make(['first'],'hr')).status,403);
 assert.equal((await make(['missing'])).status,400);
 assert.equal((await make(['first','first'])).status,400);
 const issuedAfter=Date.now();
 const created=await make(['first']);
 assert.equal(created.status,201);
 const {id,path,expiresAt}=created.data;
 const duration=90*86400000;
 assert.ok(expiresAt>=issuedAfter+duration-5000&&expiresAt<=Date.now()+duration+5000,
   'Expected a 90-day link, received '+(expiresAt-issuedAfter)/86400000+' days');
 const link=new URL(path,base).href;
 assert.match(path,/\/documents\/shared\/[0-9a-f]{64}$/);
 const page=await open(link);
 assert.equal(page.status,200);
 assert.equal(page.headers.get('cache-control'),'no-store');
 assert.equal(page.headers.get('referrer-policy'),'no-referrer');
 const html=await page.text();
 assert.match(html,/الترخيص التجريبي/);
 assert.doesNotMatch(html,/PRIVATE-FIXTURE|company-auth/);
 const file=await open(link+'?id=first&view=1');
 assert.equal(file.status,200);
 assert.match(file.headers.get('content-disposition'),/^inline;/);
 assert.match(await file.text(),/^%PDF-1.4/);
 assert.equal((await open(link+'?id=second')).status,404);
 assert.equal((await open(base+'/api/documents?id=first')).status,401);
 assert.equal((await open(link.slice(0,-1)+(link.endsWith('a')?'b':'a'))).status,404);
 const otherCompany=path.replace(/\/company\/[^/]+/,'/company/22222222-2222-4222-8222-222222222222');
 assert.equal((await open(new URL(otherCompany,base))).status,404);
 assert.equal((await call('/api/state','owner')).data.documentShares,undefined);
 assert.doesNotMatch(JSON.stringify(read().documentShares),new RegExp(path.split('/').at(-1)));
 assert.deepEqual((await call(route,'owner')).data.shares.map(row=>row.id),[id]);
 assert.equal((await call(route,'owner',{action:'revoke',id})).status,200);
 assert.equal((await open(link)).status,404);
 assert.equal((await open(link+'?id=first')).status,404);
 const stale=await make(['first']);
 assert.equal((await call('/api/documents','owner',{replaceId:'first',name:'الترخيص المجدد',mime:'application/pdf',
   data:Buffer.from('%PDF-1.4 renewed').toString('base64'),expiresOn:''})).status,200);
 assert.equal((await open(new URL(stale.data.path+'?id=first',base))).status,404);
 assert.equal((await open(base+'/documents/shared/'+'a'.repeat(64))).status,404);
 const copyBranches=(who,extra)=>call(route,who,{action:'create',scope:'branch-documents',...extra});
 assert.equal((await copyBranches(null)).status,401);
 assert.equal((await copyBranches('hr')).status,403);
 assert.equal((await copyBranches('owner',{ids:['company-only']})).status,400);
 const branches=await copyBranches('owner');
 assert.equal(branches.status,201);
 const branchLink=new URL(branches.data.path,base).href;
 const branchPage=await open(branchLink);
 assert.equal(branchPage.status,200);
 const branchHtml=await branchPage.text();
 assert.equal((branchHtml.match(/class="wallet-public-branch"/g)||[]).length,2);
 assert.match(branchHtml,/الترخيص المجدد/);
 assert.match(branchHtml,/PRIVATE-FIXTURE/);
 assert.doesNotMatch(branchHtml,/مستند الإدارة|company-auth/);
 assert.equal((await open(branchLink+'?id=first')).status,200);
 assert.equal((await open(branchLink+'?id=second')).status,200);
 assert.equal((await open(branchLink+'?id=company-only')).status,404);
 assert.equal((await call(route,'owner',{action:'revoke',id:branches.data.id})).status,200);
 assert.equal((await open(branchLink)).status,404);
},w=>{
 Object.assign(w.rolePermissions.HR.values,{documents:true,documentsManage:false});
 w.documentShares=[{id:'expired',tokenHash:createHash('sha256').update('a'.repeat(64)).digest('hex'),
   issuerId:null,expiresAt:Date.now()-1000,files:[{id:'first',updatedAt:null}]}];
 w.documents=[
  {id:'first',name:'الترخيص التجريبي',branchId:'a',mime:'application/pdf',data:Buffer.from('%PDF-1.4 fictional').toString('base64')},
  {id:'second',name:'PRIVATE-FIXTURE',branchId:'b',mime:'application/pdf',data:Buffer.from('%PDF-1.4 private').toString('base64')},
  {id:'company-only',name:'مستند الإدارة',mime:'application/pdf',data:Buffer.from('%PDF-1.4 internal').toString('base64')},
 ];
}));


test('HTTP document wallet is explicitly granted, covers company files, and revocation blocks metadata, download and mutation immediately',async()=>fixture(async({call,read,base,tokens})=>{
 const walletLink=base+'/access?view=documents';
 const signedOut=await fetch(walletLink,{redirect:'manual'});
 assert.equal(signedOut.status,200);
 assert.match(await signedOut.text(),/id="company-auth"/);
 const upload={name:'Fictional permit.pdf',mime:'application/pdf',data:Buffer.from('%PDF-1.4\nFictional fixture').toString('base64'),expiresOn:'2027-12-31'};
 assert.equal((await call('/api/documents','m',upload)).status,403);assert.equal((await call('/api/state','m')).data.documents.length,0);
 const values=Object.fromEntries(rolePermissionKeys.map(k=>[k,['documents','documentsManage','tasks','requests'].includes(k)]));
 assert.equal((await call('/api/role-permissions','owner',{role:'HR',expectedVersion:0,values,administrator:true})).status,200);
 const created=await call('/api/documents','hr',upload);assert.equal(created.status,200,JSON.stringify(created.data));const doc=read().documents[0];
 const headers={Cookie:`dawamkom_employee=${tokens.hr}; dawamkom_employee_session=${tokens.hr}`};
 const openWallet=await fetch(walletLink,{headers});
 assert.equal(openWallet.status,200);
 assert.equal((await call('/api/employee/session','hr')).data.canViewDocuments,true);
 assert.equal(openWallet.headers.get('cache-control'),'no-store');
 const html=await openWallet.text();
 assert.match(html,/id="shared-document-wallet" class="employee-sheet employee-wallet"/);
 assert.match(html,/src="\/document-wallet\.js\?v=[a-f\d]+"/);
 assert.doesNotMatch(html,/Fictional permit/);
 assert.doesNotMatch(html,/<form|<button/);
 const preview=await fetch(base+'/api/documents?id='+doc.id+'&view=1',{headers});
 assert.equal(preview.status,200);
 assert.match(preview.headers.get('content-disposition'),/^inline;/);
 const visible=(await call('/api/state','hr')).data;assert.equal(visible.documents[0].id,doc.id);assert.equal(visible.documents[0].data,undefined);assert.ok(!visible.staff.some(p=>p.id==='other'));
 assert.equal((await fetch(base+'/api/documents/list')).status,401);
 assert.equal((await call('/api/documents/list','m')).status,403);
 assert.equal((await call('/api/documents/suggest','m',{useAi:true,text:'Expiry 2027-12-31',language:'en'})).status,403);
 const list=async()=> (await call('/api/documents/list','hr')).data.documents;
 assert.deepEqual(await list(),[{id:doc.id,name:doc.name,mime:doc.mime,expiresOn:upload.expiresOn,expiry:null,expiryStatus:'valid'}]);
 const today=(await call('/api/employee/session','hr')).data.today;
 assert.equal((await call('/api/documents/expiry','hr',{id:doc.id,expiresOn:today})).status,200);
 assert.equal((await list())[0].expiry,'soon');
 assert.equal((await list())[0].expiryStatus,'urgent');
 for(const [days,status] of [[7,'urgent'],[8,'soon']]){
   const expiresOn=new Date(Date.parse(today)+days*86400000).toISOString().slice(0,10);
   assert.equal((await call('/api/documents/expiry','hr',{id:doc.id,expiresOn})).status,200);
   assert.equal((await list())[0].expiryStatus,status);
 }
 const yesterday=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);
 assert.equal((await call('/api/documents/expiry','hr',{id:doc.id,expiresOn:yesterday})).status,200);
 assert.equal((await list())[0].expiry,'expired');
 const original=structuredClone(read().documents[0]);
 const rename={id:doc.id,name:'  تصريح المنشأة  ',expectedName:doc.name,branchId:'b',expectedBranchId:''};
 assert.equal((await call('/api/documents/rename','m',rename)).status,403);
 assert.equal((await call('/api/documents/rename','hr',{...rename,name:'   '})).status,400);
 assert.equal((await call('/api/documents/rename','hr',{...rename,branchId:'missing'})).status,400);
 assert.equal((await call('/api/documents/rename','hr',rename)).status,200);
 assert.deepEqual(read().documents[0],{...original,name:'تصريح المنشأة',branchId:'b'});
 assert.deepEqual((await list()).map(({name,branchId,branchName})=>({name,branchId,branchName})),
   [{name:'تصريح المنشأة',branchId:'b',branchName:'B'}]);
 assert.equal((await call('/api/documents/rename','hr',rename)).status,400);
 const editDate={id:doc.id,name:'تصريح المنشأة',expectedName:'تصريح المنشأة',expiresOn:'2028-01-01',expectedExpiresOn:yesterday};
 assert.equal((await call('/api/documents/rename','m',editDate)).status,403);
 assert.equal((await call('/api/documents/rename','hr',{...editDate,expiresOn:'2028-02-30'})).status,400);
 assert.equal((await call('/api/documents/rename','hr',editDate)).status,200);
 assert.equal((await list())[0].expiresOn,'2028-01-01');
 assert.equal(read().documents[0].data,original.data);
 assert.equal((await call('/api/documents/rename','hr',editDate)).status,400);
 const download=await fetch(base+'/api/documents?id='+doc.id,{headers:{Cookie:`dawamkom_employee=${tokens.hr}; dawamkom_employee_session=${tokens.hr}`}});assert.equal(download.status,200);assert.match(await download.text(),/^%PDF/);
 assert.equal((await call('/api/documents','hr',{...upload,replaceId:doc.id,name:'Renewed.pdf',expiresOn:'',suggestedExpiresOn:'2029-01-01'})).status,200);
 assert.equal(read().documents[0].branchId,'b');
 assert.equal(read().documents[0].expiryConfirmedAt,undefined);
 const confirm={id:doc.id,expiresOn:'2029-01-01',expectedExpiresOn:'',expectedSuggestedExpiresOn:'2029-01-01'};
 assert.equal((await call('/api/documents/expiry','hr',confirm)).status,200);
 assert.ok(read().documents[0].expiryConfirmedAt);
 assert.equal((await call('/api/documents/expiry','hr',confirm)).status,400);
 const noExpiry={id:doc.id,name:read().documents[0].name,expectedName:read().documents[0].name,expiresOn:'',expectedExpiresOn:'2029-01-01'};
 assert.equal((await call('/api/documents/rename','hr',noExpiry)).status,200);
 assert.equal((await list())[0].expiresOn,'');
 assert.equal((await list())[0].expiry,null);
 assert.ok(read().documents[0].expiryConfirmedAt);
 values.documents=values.documentsManage=false;assert.equal((await call('/api/role-permissions','owner',{role:'HR',expectedVersion:1,values,administrator:true})).status,200);
 assert.equal((await fetch(walletLink,{headers})).status,403);
 assert.equal((await call('/api/documents/list','hr')).status,403);
 assert.equal((await call('/api/employee/session','hr')).data.canViewDocuments,false);
 assert.equal((await call('/api/state','hr')).data.documents.length,0);assert.equal((await call('/api/documents?id='+doc.id,'hr')).status,404);assert.equal((await call('/api/documents/remove','hr',{id:doc.id})).status,403);
 values.documents=values.documentsManage=true;assert.equal((await call('/api/role-permissions','owner',{role:'HR',expectedVersion:2,values,administrator:true})).status,200);assert.equal((await call('/api/documents/remove','hr',{id:doc.id})).status,200);assert.equal(read().documents.length,0);
}));

test('HTTP separates viewing company files from managing them and preserves the previous combined grant',async()=>fixture(async({call,read,base,tokens})=>{
 const endpoint='/api/documents';
 const upload={name:'Permit.pdf',mime:'application/pdf',data:Buffer.from('%PDF-1.4\nPermit').toString('base64'),expiresOn:''};
 const grants=(documents,documentsManage)=>Object.fromEntries(rolePermissionKeys.map(key=>[key,
   key==='documents'?documents:key==='documentsManage'?documentsManage:key==='tasks']));
 const saveRole=(expectedVersion,values)=>call('/api/role-permissions','owner',{role:'HR',expectedVersion,values});
 const list=async()=> (await call(endpoint+'/list','hr')).data;
 assert.equal((await list()).canManage,true);
 assert.equal((await call(endpoint,'hr',upload)).status,200);
 const id=read().documents[0].id;
 assert.equal((await saveRole(0,grants(true,false))).status,200);
 assert.equal((await list()).canView,true);
 assert.equal((await list()).canManage,false);
 const headers={Cookie:'dawamkom_employee='+tokens.hr+'; dawamkom_employee_session='+tokens.hr};
 assert.equal((await fetch(base+endpoint+'?id='+id,{headers})).status,200);
 for(const [suffix,body] of [['',upload],['',{...upload,replaceId:id}],['/expiry',{id,expiresOn:'2028-01-01'}],
    ['/rename',{id,name:'New name',expectedName:'Permit.pdf'}],['/remove',{id}],['/suggest',{text:'Permit'}]]){
   assert.equal((await call(endpoint+suffix,'hr',body)).status,403,suffix);
 }
 const legacy=grants(true,false);delete legacy.documentsManage;
 assert.equal((await saveRole(1,legacy)).status,200);
 assert.equal((await list()).canManage,false);
 assert.equal((await saveRole(2,grants(false,true))).status,200);
 const files=await list();
 assert.equal(files.canView,false);assert.equal(files.canManage,true);assert.equal(files.documents[0].data,undefined);
 const session=(await call('/api/employee/session','hr')).data;
 assert.equal(session.canManageDocuments,true);assert.equal(session.canViewDocuments,false);
 assert.equal((await call(endpoint+'?id='+id+'&view=1','hr')).status,404);
 assert.equal((await call(endpoint,'hr',{...upload,replaceId:id,name:'Renewed.pdf'})).status,200);
 assert.equal((await call(endpoint+'/remove','hr',{id})).status,200);
 assert.equal(read().documents.length,0);
},workspace=>{workspace.rolePermissions.HR.values.documents=true;}));

test('a personal notification can open an older decision only for the signed-in applicant', async () => fixture(async ({call}) => {
  const detail = path => '/api/employee/session?ownRequestId=' + path;
  const own = await call(detail('old-push'), 's');
  assert.equal(own.status, 200);
  assert.equal(own.data.ownRequests.some(row => row.id === 'old-push'), false);
  assert.equal(own.data.linkedOwnRequest.id, 'old-push');
  assert.equal(own.data.linkedOwnRequest.note, 'Personal decision');
  assert.equal((await call(detail('old-push'), 'hr')).data.linkedOwnRequest, null);
  assert.equal((await call(detail('browser-push'), 's')).data.linkedOwnRequest.type, 'Browser change request');
  assert.equal((await call(detail('browser-push'), 'hr')).data.linkedOwnRequest, null);
}, (workspace, today) => {
  const base = {staffId:'s', type:'Missed punch', status:'Approved', date:today, submittedOn:today};
  workspace.requests = [{...base,id:'old-push',note:'Personal decision'},
    ...Array.from({length:30}, (_,index)=>({...base,id:'recent-'+index}))];
  workspace.browserRequestHistory = [{staffId:'s',requestId:'browser-push',status:'Approved',submittedOn:today}];
}));

test('employee leave history shows personal archives and source deductions without modifying the balance or storing requests', async () => fixture(async ({call, read}) => {
  const before = read();
  const {status, data} = await call('/api/employee/session', 's');
  assert.equal(status, 200);
  const ids = data.ownLeaveRequests.map(row => row.id);
  assert.equal(ids.filter(id => id === 'annual-archive').length, 1);
  assert.deepEqual(data.ownLeaveRequests.find(row => row.id === 'annual-archive'), {
    id:'annual-archive', type:'Annual leave', date:'2026-05-01', end:'2026-05-03', status:'Approved', days:3, deductedDays:2,
  });
  assert.equal(data.ownLeaveRequests.find(row => row.id === 'exam-archive').deductedDays, 0);
  assert.ok(!ids.includes('another-person'));
  assert.equal(data.priorDocumentedLeaveDays, 5.25);
  assert.equal(data.ownRequests.some(row => row.id === 'annual-archive'), false);
  const otherSession = (await call('/api/employee/session', 'other')).data;
  assert.equal(otherSession.ownLeaveRequests.some(row => row.id === 'annual-archive'), false);
  assert.deepEqual(read().requests, before.requests);
  assert.deepEqual(read().staff[0].historicalLeave, before.staff[0].historicalLeave);
}, w => {
  const person = w.staff.find(p => p.id === 's');
  person.priorDocumentedLeaveDays = 5.25;
  const annual = {id:'annual-archive', source:'jisr', type:'Annual leave', date:'2026-05-01', end:'2026-05-03', days:3, deductedDays:2};
  person.historicalLeave = [annual, {...annual}, {id:'exam-archive', type:'Exam leave', status:'Approved', date:'2026-05-10', days:1, deductedDays:0}];
  w.staff.find(p => p.id === 'other').historicalLeave = [{...annual, id:'another-person'}];
}));

test('HTTP document upload accepts 10 MiB and rejects even one byte above it',async()=>fixture(async({call,base,tokens})=>{
 const max=10*1024*1024;
 const bytes=Buffer.alloc(max+1);
 bytes.write('%PDF-1.4\n');
 const upload={name:'Fictional large.pdf',mime:'application/pdf',expiresOn:''};
 const saved=await call('/api/documents','owner',{...upload,data:bytes.subarray(0,max).toString('base64')});
 assert.equal(saved.status,200,JSON.stringify(saved.data));
 const id=saved.data.documents[0].id;
 const denied=await call('/api/documents','owner',{...upload,replaceId:id,data:bytes.toString('base64')});
 assert.equal(denied.status,400);
 const download=await fetch(base+'/api/documents?id='+id,{headers:{Cookie:`dawamkom_company=${tokens.owner}`}});
 assert.equal(download.status,200);
 assert.equal((await download.arrayBuffer()).byteLength,max);
}));

test('HTTP bulk direct manager assignment validates every employee and changes only the selected manager fields',async()=>fixture(async({call,read})=>{
 const endpoint='/api/staff/assign-direct-manager',before=read().staff;
 assert.equal((await call(endpoint,'hr',{staffIds:['s'],managerId:'m'})).status,403);
 assert.equal((await call(endpoint,'m',{staffIds:['s','outside'],managerId:'m'})).status,403);
 assert.equal((await call(endpoint,'owner',{staffIds:['s','outside'],managerId:'m'})).status,400);
 assert.equal((await call(endpoint,'owner',{staffIds:['s','hr'],managerId:'m'})).status,400);
 assert.deepEqual(read().staff,before);
 const assigned=await call(endpoint,'m',{staffIds:['s','second'],managerId:'m'});
 assert.equal(assigned.status,200,JSON.stringify(assigned.data));
 assert.deepEqual(read().staff,before.map(person=>['s','second'].includes(person.id)?{...person,managerId:'m'}:person));
 assert.equal((await call(endpoint,'owner',{staffIds:['s'],managerId:'hr'})).status,400);
},workspace=>{
 const person=workspace.staff[0];
 person.managerId=null;
 workspace.staff.push({...person,id:'second',email:'second@example.com',account:undefined},
   {...person,id:'outside',email:'outside@example.com',branchId:'b',account:undefined});
}));

test('HTTP structure editor renames company and atomically assigns existing administrators per branch without changing roles or employees',async()=>fixture(async({call,read})=>{
 const before=structuredClone(read()),ids=w=>w.staff.filter(p=>p.status==='Active'&&['Manager','HR'].includes(p.role)&&(p.roleBranchIds?.[p.role]??[p.branchId]).includes('b')).map(p=>p.id).sort();
 const body={id:'b',name:'Renamed B',expectedName:'B',expectedAdministratorIds:ids(before),administratorIds:['m','hr','other']};
 assert.equal((await call('/api/organization/branch','m',body)).status,403);
 assert.equal((await call('/api/organization/branch','owner',{...body,administratorIds:['s']})).status,400);assert.deepEqual(read(),before);
 const saved=await call('/api/organization/branch','owner',body);assert.equal(saved.status,200,JSON.stringify(saved.data));
 assert.equal(read().locations.find(b=>b.id==='b').name,'Renamed B');assert.deepEqual(ids(read()),['hr','m','other']);
 for(const person of before.staff){const after=read().staff.find(p=>p.id===person.id);assert.equal(after.role,person.role);assert.equal(after.branchId,person.branchId);assert.deepEqual(after.account,person.account);}
 assert.deepEqual(read().staff.find(p=>p.id==='m').roleBranchIds.Manager,['a','b']);
 const snapshot=JSON.stringify(read());assert.equal((await call('/api/organization/branch','owner',body)).status,400);assert.equal(JSON.stringify(read()),snapshot);
 const rename={name:'New company display',expectedName:'Fictional'};assert.equal((await call('/api/organization/name','m',rename)).status,403);
 assert.equal((await call('/api/organization/name','owner',rename)).status,200);assert.equal(read().company,rename.name);assert.equal(read().organization.name,rename.name);assert.equal(read().organization.address,'Preserved address');assert.equal(read().organization.logo,'');
 assert.equal((await call('/api/organization/name','owner',rename)).status,400);
},w=>{w.organization={name:'Fictional',address:'Preserved address',logo:''};}));

 test('HTTP delegated permission distributor can configure branch administrators only in assigned branches, with minimal directory and immediate revocation',async()=>fixture(async({call,read})=>{
 const state=(await call('/api/state','m')).data;assert.equal(state.canManageRolePermissions,true);assert.deepEqual(state.branchAdministratorChoices.map(p=>p.id).sort(),['hr','m','other']);assert.ok(state.branchAdministratorChoices.every(p=>!('account' in p)&&!('email' in p)));assert.deepEqual(state.branchAdministratorChoices.find(p=>p.id==='other').roleBranchIds.HR,[]);
 const body={id:'a',name:'A',expectedName:'A',expectedAdministratorIds:['m','hr'],administratorIds:['m','hr','other']};
 assert.equal((await call('/api/organization/branch','m',{...body,id:'b',expectedName:'B',expectedAdministratorIds:['other']})).status,403);
 const saved=await call('/api/organization/branch','m',body);assert.equal(saved.status,200,JSON.stringify(saved.data));assert.deepEqual(read().staff.find(p=>p.id==='other').roleBranchIds.HR,['b','a']);assert.equal(read().locations[0].administratorHistory.at(-1).by,'m');
 assert.equal((await call('/api/organization/name','m',{name:'Changed',expectedName:'Fictional'})).status,403);
 assert.equal((await call('/api/role-permissions','owner',{role:'Manager',expectedVersion:0,values:Object.fromEntries(rolePermissionKeys.map(k=>[k,true])),managePermissions:false})).status,200);
 assert.equal((await call('/api/state','m')).data.branchAdministratorChoices,undefined);assert.equal((await call('/api/organization/branch','m',{...body,expectedAdministratorIds:['m','hr','other']})).status,403);
 },w=>{w.rolePermissions.Manager={managePermissions:true,administrator:true,values:{}};}));

test('HTTP schedule grant permits assigned branch rename, denies other branches and branch creation, and revokes immediately',async()=>fixture(async({call,read})=>{
 assert.equal((await call('/api/locations/branch','m',{id:'a',name:'Renamed A'})).status,200);assert.equal(read().locations[0].name,'Renamed A');
 assert.equal((await call('/api/locations/branch','m',{id:'b',name:'Wrong'})).status,403);assert.equal((await call('/api/locations/branch','m',{name:'New'})).status,403);
 const values=Object.fromEntries(rolePermissionKeys.map(k=>[k,false]));
 assert.equal((await call('/api/role-permissions','owner',{role:'Manager',expectedVersion:0,values})).status,200);
 assert.equal((await call('/api/locations/branch','m',{id:'a',name:'Wrong'})).status,403);assert.equal(read().locations[0].name,'Renamed A');
}));

test('HTTP employee permission roles have an assignment path with delegation, scope, stale checks and owner-only distribution membership',async()=>fixture(async({call,read})=>{
 const change={staffId:'s',permissionRole:'HR',expectedPermissionRole:'Employee'};
 assert.equal((await call('/api/staff/update','hr',change)).status,403);
 assert.equal((await call('/api/staff/update','m',{...change,staffId:'other',expectedPermissionRole:'HR'})).status,403);
 assert.equal((await call('/api/staff/update','m',change)).status,200);const person=read().staff.find(p=>p.id==='s');assert.equal(person.role,'HR');assert.deepEqual(person.roleBranchIds.HR,['a']);assert.equal(person.permissionRoleHistory.at(-1).by,'m');
 assert.equal((await call('/api/staff/update','m',change)).status,409);
 assert.equal((await call('/api/staff/update','m',{staffId:'s',permissionRole:'Manager',expectedPermissionRole:'HR'})).status,403);
 assert.equal((await call('/api/staff/update','m',{staffId:'m',permissionRole:'HR',expectedPermissionRole:'Manager'})).status,403);
 assert.equal((await call('/api/staff/update','owner',{staffId:'s',permissionRole:'Manager',expectedPermissionRole:'HR'})).status,200);assert.equal(read().staff.find(p=>p.id==='s').role,'Manager');
 assert.equal((await call('/api/staff/update','m',{staffId:'s',permissionRole:'Missing',expectedPermissionRole:'Manager'})).status,400);
 const added=await call('/api/staff','owner',{nameAr:'موظف تجريبي',nameEn:'Fictional hire',email:'new@example.com',phone:'0551112233',birthDate:'1990-01-01',gender:'Male',jobTitle:'Receptionist',nationality:'SA',identityNumber:'1234567890',branchId:'a',managerId:'',joinDate:'2025-01-01',contractTerm:'One year',contractType:'Annual',probation:90,annualLeave:21,salary:'4000',allowances:'0',periodIds:[],permissionRole:'HR'});
 assert.equal(added.status,200,JSON.stringify(added.data));assert.equal(read().staff.at(-1).role,'HR');assert.deepEqual(read().staff.at(-1).roleBranchIds.HR,['a']);
},w=>{w.jobTitles=['Receptionist'];w.rolePermissions.Manager={managePermissions:true,administrator:true,values:{staffEdit:true}};}));

test('HTTP browser requests expose every current role reviewer to desktop and mobile, and a second role holder advances one stage',async()=>fixture(async({call,read,hash,tokens})=>{
 const sent=await call('/api/employee/login',null,{email:'s@example.com',password:'FixtureOnly123!',requestChange:true});assert.equal(sent.status,202,JSON.stringify(sent.data));const requestId=read().staff.find(p=>p.id==='s').account.requestedAt;
 const manager=await call('/api/employee/device-approval','m',{staffId:'s',requestId,decision:'approve'});assert.equal(manager.data.forwarded,true);
 for(const who of ['hr','other']){const inbox=await call('/api/requests',who);assert.equal(inbox.status,200);const request=inbox.data.deviceRequests.find(r=>r.requestId===requestId);assert.ok(request);assert.deepEqual(request.approverIds,['hr','other']);assert.equal(canReviewBrowserRequest(request,inbox.data.deviceReviewerId,inbox.data.companyReviewer),true);const mobile=(await call('/api/employee/session',who)).data;assert.equal(mobile.deviceRequests[0].requestId,requestId);}
 assert.equal((await call('/api/requests','m')).data.deviceRequests.length,0);assert.equal((await call('/api/requests','s')).status,401);
 const step=await call('/api/employee/device-approval','other',{staffId:'s',requestId,decision:'approve'});assert.equal(step.status,200);assert.equal(step.data.forwarded,true);assert.equal(read().staff.find(p=>p.id==='s').account.browser,hash(tokens.s));
 assert.equal((await call('/api/requests','hr')).data.deviceRequests.length,0);const next=(await call('/api/requests','m')).data;assert.equal(next.deviceRequests.length,1);assert.equal(canReviewBrowserRequest(next.deviceRequests[0],next.deviceReviewerId),true);
 assert.equal((await call('/api/employee/device-approval','m',{staffId:'s',requestId,decision:'approve'})).status,200);assert.equal((await call('/api/requests','m')).data.deviceRequests.length,0);
 assert.equal(canReviewBrowserRequest({approverId:'legacy'},'legacy'),true);assert.equal(canReviewBrowserRequest({approverId:'legacy'},undefined),false);assert.equal(canReviewBrowserRequest({approverIds:[],approverId:'legacy'},'legacy'),false);
},w=>{w.staff.find(p=>p.id==='other').branchId='a';}));
for (const delivery of ['direct','queued']) {
 test('HTTP browser-change push reaches only current stage reviewers once across '+delivery+' decisions',async()=>fixture(async({call,read,dir,base})=>{
  const pushFile=path.join(dir,'.test-expo-push.jsonl');
  const messages=()=>fs.existsSync(pushFile)?fs.readFileSync(pushFile,'utf8').trim().split('\n').flatMap(line=>JSON.parse(line)):[];
  const until=async(check,description)=>{
   const end=Date.now()+15000;
   while(!check()&&Date.now()<end)await new Promise(resolve=>setTimeout(resolve,50));
   assert.ok(check(),description);
  };
  const token=person=>'ExpoPushToken[fictional_local_'+person+']';
  const login=(body,cookie)=>call('/api/employee/login',null,
    {email:'s@example.com',password:'FixtureOnly123!',...body},cookie);
  const wrong=await login({password:'Wrong-password'});
  assert.equal(wrong.status,401);
  assert.equal((await call('/api/requests','owner')).data.deviceRequests.length,0);
  assert.deepEqual(messages(),[]);

  const attempts=await Promise.all([login({}),login({})]);
  assert.deepEqual(attempts.map(result=>result.status).sort(),[202,409]);
  const unrecognized=attempts.find(result=>result.status===409);
  assert.equal(unrecognized.cookie,null);assert.match(unrecognized.data.error,/قيد المراجعة/);
  const submitted=attempts.find(result=>result.status===202);
  assert.equal(submitted.status,202);
  const id=read().staff.find(person=>person.id==='s').account.requestedAt;
  const pendingCookie=submitted.cookie.split(';')[0];
  const received=stage=>messages().filter(event=>event.data.reminderId==='device-review-'+id+'-'+stage);
  const verifyStage=async(stage,recipients)=>{
   await until(()=>received(stage).length>=recipients.length,'Expected reviewer push at stage '+stage);
   assert.deepEqual(received(stage).map(event=>event.to).sort(),recipients.map(token).sort());
   for(const event of received(stage)){
    assert.equal(event.ttl,86400);
    assert.equal(event.data.url,new URL(base).pathname+'/employee#requests');
    assert.match(event.body,event.to===token('backup')?/جهاز|متصفح/:/device|browser/i);
   }
  };
  assert.equal((await login({requestChange:true},pendingCookie)).status,202);
  assert.equal((await login({},pendingCookie)).status,202);
  assert.equal((await login({requestChange:true})).status,409);
  await verifyStage(0,['m']);
  assert.equal((await call('/api/requests','m')).data.deviceRequests[0].requestId,id);
  assert.equal((await call('/api/employee/session','m')).data.deviceRequests[0].requestId,id);
  assert.equal((await call('/api/requests','owner')).data.deviceRequests[0].requestId,id);
  for(const who of ['hr','other'])assert.equal((await call('/api/requests',who)).data.deviceRequests.length,0);

  async function approve(actor,stage,state){
   if(delivery==='direct'){
    const res=await call('/api/employee/device-approval',actor,{staffId:'s',requestId:id,decision:'approve'});
    assert.equal(res.status,200);
    assert.equal(Boolean(res.data.forwarded),state==='forwarded');
   }else{
    const intent={actor,stage,id,staffId:'s',status:'Approved',browser:true,operation:'enqueue',key:crypto.randomUUID()};
    const post=()=>call('/api/employee/review-decision',actor,intent);
    assert.equal((await post()).data.state,'queued');
    assert.equal((await post()).data.state,'queued');
    await until(()=>!read().pendingApprovals?.length,'Expected review queue to finish');
    assert.equal((await post()).data.state,state);
   }
  }
  await approve('m',0,'forwarded');
  const retry=await login({requestChange:true},pendingCookie);
  assert.equal(retry.status,202);
  assert.equal(read().staff.find(person=>person.id==='s').account.pendingApprovalIndex,1);
  assert.equal((await call('/api/requests','hr')).data.deviceRequests[0].requestId,id);
  assert.equal((await call('/api/requests','other')).data.deviceRequests.length,0);
  await verifyStage(1,['hr','backup']);
  await approve('hr',1,'approved');
  await until(()=>messages().some(event=>event.to===token('s')),'Expected final push to the applicant');
  assert.deepEqual(messages().map(event=>event.to).sort(),['s','m','hr','backup'].map(token).sort());
 },w=>{
  const hr=w.staff.find(person=>person.id==='hr');
  w.staff.push({...hr,id:'backup',name:'Backup HR',email:'backup@example.com',account:{...hr.account}});
  for(const person of w.staff)
   person.account.nativePushTokens=[{token:'ExpoPushToken[fictional_local_'+person.id+']',language:person.id==='backup'?'ar':'en'}];
  w.approvalChains['Device change']=['role:HR'];
 },{NODE_OPTIONS:'--import='+new URL('./fixtures/record-expo-push.mjs',import.meta.url).href}));
}
test('HTTP adds and edits a branch attendance location without replacing its primary site',async()=>fixture(async({call,read})=>{
 const base={id:'a',name:'Primary',latitude:28,longitude:36,radius:100};
 assert.equal((await call('/api/locations','owner',base)).status,200);
 const extra={id:'a',name:'Additional site',latitude:29,longitude:37,radius:150};
 assert.equal((await call('/api/locations','owner',{...extra,addAdditional:true})).status,200);
 const saved=read().locations.find(site=>site.id==='a');
 assert.equal(saved.latitude,28);
 assert.equal(read().locations.length,2);
 const additionalId=saved.additionalLocations[0].id;
 assert.equal((await call('/api/locations','owner',{...extra,radius:200,additionalId})).status,200);
 assert.equal(read().locations.find(site=>site.id==='a').additionalLocations[0].radius,200);
 assert.equal((await call('/api/locations','owner',{...extra,id:'b',additionalId})).status,400);
 }));
test('HTTP saves from-anywhere assignments together and rejects an invalid or out-of-scope batch in full',async()=>fixture(async({call,read})=>{
 const endpoint='/api/attendance-methods';
 const added={staffId:'s',enabled:true}, removed={staffId:'other',enabled:false};
 const batch={method:'anywhere',changes:[added,removed]};
 const settings=()=>read().staff.map(person=>person.attendanceMethods);
 const before=settings();
 assert.equal((await call(endpoint,'m',batch)).status,403);
 for(const invalid of [{staffId:'missing',enabled:true},{staffId:'other',enabled:null},added]){
   assert.equal((await call(endpoint,'owner',{...batch,changes:[added,invalid]})).status,400);
 }
 assert.deepEqual(settings(),before);
 assert.equal((await call(endpoint,'owner',batch)).status,200);
 const saved=settings();
 assert.deepEqual(saved,[{company:false,anywhere:true},before[1],before[2],{anywhere:false}]);
 assert.equal((await call(endpoint,'owner',batch)).status,200);
 assert.deepEqual(settings(),saved);
},workspace=>{
 workspace.staff.find(person=>person.id==='s').attendanceMethods={company:false};
 workspace.staff.find(person=>person.id==='other').attendanceMethods={anywhere:true};
}));
test('HTTP location checkboxes update only the chosen site, including authorized cross-branch sites',async()=>fixture(async({call,read})=>{
 const update={staffId:'s',method:'company',branchId:'a',locationId:'annex',enabled:false};
 assert.equal((await call('/api/attendance-methods','owner',update)).status,200);
 const branch=read().locations[0];
 assert.equal(branch.additionalLocations[0].attendanceStaffOverrides.s,false);
 assert.equal(branch.attendanceStaffOverrides,undefined);
 assert.notEqual(read().staff.find(person=>person.id==='s').attendanceMethods?.company,false);
 assert.equal((await call('/api/attendance-methods','m',{...update,branchId:'b',locationId:'b',enabled:true})).status,403);
 assert.equal((await call('/api/attendance-methods','owner',{...update,branchId:'b',locationId:'b',enabled:true})).status,200);
 assert.equal(read().locations[1].attendanceStaffOverrides.s,true);
 assert.equal((await call('/api/attendance-methods','owner',{...update,enabled:true})).status,200);
 assert.equal(read().locations[0].additionalLocations[0].attendanceStaffOverrides.s,true);
 },workspace=>{
 Object.assign(workspace.locations[0],{latitude:28,longitude:36,radius:100,additionalLocations:[{id:'annex',name:'Annex',latitude:29,longitude:37,radius:100}]});
 Object.assign(workspace.locations[1],{latitude:29,longitude:37,radius:100});
 }));
test('HTTP attendance location delegation is independent of period assignment and respects branch scope',async()=>fixture(async({call,read,today})=>{
 const location='/api/work-assignments/location', schedules='/api/work-assignments', methods='/api/attendance-methods';
 const day={staffId:'s',date:today}, site={...day,punchSiteId:'a',punchAnywhere:false};
 const assigned=()=>read().workAssignments.filter(entry=>entry.staffId==='s'&&entry.date===today);
 const update={method:'company',branchId:'a',locationId:'a',staffId:'s',enabled:true};
 const saved=await call(location,'hr',site);
 assert.equal(saved.status,200,JSON.stringify(saved.data.error));
 assert.deepEqual(assigned().map(e=>[e.periodId,e.punchSiteId]),[['day','a']]);
 assert.equal((await call(methods,'hr',update)).status,200);
 assert.equal((await call(methods,'hr',{...update,branchId:'b',locationId:'b'})).status,403);
 assert.equal((await call(location,'hr',{...site,staffId:'other'})).status,403);
 assert.equal((await call(location,'hr',{...site,punchSiteId:'b'})).status,403);
 assert.notEqual((await call(location,'hr',{...site,periodIds:[]})).status,200);
 assert.equal((await call(schedules,'hr',{...day,periodIds:['day']})).status,403);
 const values=Object.fromEntries(rolePermissionKeys.map(key=>[key,key==='schedules']));
 assert.equal((await call('/api/role-permissions','owner',{role:'HR',administrator:true,expectedVersion:0,values})).status,200);
 assert.equal((await call(location,'hr',site)).status,403);
 assert.equal((await call(methods,'hr',update)).status,403);
 const override={...day,periodIds:['day'],punchSiteId:'',punchAnywhere:true};
 assert.equal((await call(schedules,'hr',override)).status,403);
 assert.equal((await call(schedules,'hr',{batch:[override]})).status,403);
 assert.equal((await call(schedules,'hr',{...day,periodIds:['day']})).status,200);
 assert.equal(assigned()[0].punchSiteId,'a');
},workspace=>{
 workspace.rolePermissions.HR.values={attendanceLocations:true,schedules:false};
 for(const site of workspace.locations)Object.assign(site,{latitude:28,longitude:36,radius:100});
}));

test('HTTP compact request settings enforce the approved correction cap at submission and final approval',async()=>fixture(async({call,read,yesterday})=>{
 const settings={type:'Missed punch',contractTypes:['Annual','Tamheer'],correctionMonthlyLimit:1,compact:true};
 const saved=await call('/api/request-preferences','owner',settings);
 assert.equal(saved.status,200);
 assert.deepEqual(saved.data,{preference:{enabled:true,contractTypes:['Annual','Tamheer'],correctionMonthlyLimit:1}});
 assert.equal(read().correctionMonthlyLimit,1);
 const beforeRetry=read();
 const retry=await call('/api/request-preferences','owner',settings);
 assert.deepEqual(retry.data,saved.data);
 assert.deepEqual(read(),beforeRetry);
 assert.equal((await call('/api/employee/punches?date='+yesterday,'s')).data.correctionLimitReached,true);
 const request=await call('/api/employee/requests','s',{type:'Missed punch',date:yesterday,correctionReason:'Forgot to punch',proposedIn:'09:00',proposedOut:'17:00'});
 assert.equal(request.status,400);
 assert.match(request.data.error,/monthly limit/);
 const decision=await call('/api/decision','owner',{id:'pending-correction',status:'Approved'});
 assert.equal(decision.status,400);
 assert.match(decision.data.error,/monthly limit/);
 assert.equal(read().requests.find(r=>r.id==='pending-correction').status,'Pending');
 assert.equal((await call('/api/request-preferences','owner',{...settings,correctionMonthlyLimit:null})).data.preference.correctionMonthlyLimit,null);
 assert.equal((await call('/api/employee/punches?date='+yesterday,'s')).data.correctionLimitReached,false);
 },(workspace,{yesterday})=>{
 workspace.staff.find(p=>p.id==='s').contractType='Annual';
 workspace.requests.push({id:'approved-correction',staffId:'s',type:'Missed punch',status:'Approved',date:yesterday},
 {id:'pending-correction',staffId:'s',type:'Missed punch',status:'Pending',date:yesterday});
 }));

test('HTTP self-request from an administrator skips only the unassigned direct manager and waits for the configured HR role',async()=>fixture(async({call,read,yesterday})=>{
 const result=await call('/api/employee/requests','m',{type:'Missed punch',date:yesterday,correctionReason:'Forgot to punch',proposedIn:'09:00',proposedOut:'17:00'});
 assert.equal(result.status,200,JSON.stringify(result.data));
 const pending=read().requests.at(-1);
 assert.equal(pending.status,'Pending');
 assert.equal(pending.autoApproved,undefined);
 assert.deepEqual(pending.approvalSteps,['role:HR']);
 assert.equal(read().punches.filter(p=>p.staffId==='m').length,0);
 assert.equal((await call('/api/decision','hr',{id:pending.id,status:'Approved'})).status,200);
 assert.equal(read().requests.at(-1).status,'Approved');
 assert.equal(read().punches.filter(p=>p.staffId==='m').length,2);
},w=>{
 const manager=w.staff.find(person=>person.id==='m');
 manager.managerId=null;
 w.staff.find(person=>person.id==='hr').branchId=manager.branchId;
 w.staff.find(person=>person.id==='hr').roleBranchIds={HR:[manager.branchId]};
 w.approvalChains['Missed punch']=['direct-manager','role:HR'];
}));

test('leave notes are optional and updated attendance forms require a reason',async()=>fixture(async({call,read,today,yesterday})=>{
 const route='/api/employee/requests';
 const annual=await call(route,'s',{type:'Annual leave',date:today,end:today});
 assert.equal(annual.status,200,JSON.stringify(annual.data));
 assert.equal((await call(route,'s',{type:'Training leave',date:yesterday,end:yesterday,note:'   '})).status,200);
 const excuse={type:'Attendance excuse',date:today,excuseType:'Late arrival',excuseTime:'09:30',reason:'Personal'};
 assert.equal((await call(route,'s',{...excuse,note:'  '})).status,400);
 assert.equal((await call(route,'s',{...excuse,note:'مراجعة موعد'})).status,200);
 const shift={type:'Shift change',date:today,end:today,periodId:'day'};
 assert.equal((await call(route,'s',{...shift,note:'  '})).status,400);
 assert.equal((await call(route,'s',{...shift,note:'تغطية الفترة'})).status,200);
 assert.equal(read().requests.find(item=>item.type==='Annual leave').note,'');
 assert.equal(read().requests.find(item=>item.type==='Training leave').note,'');
 assert.equal(read().requests.find(item=>item.type==='Shift change').note,'تغطية الفترة');
},workspace=>{
 workspace.leaveTypes.push('Training leave');
 workspace.leaveSettings['Training leave']={maxDays:3,active:true};
}));

test('HTTP account owner can compose requests for self and staff across company branches',async()=>fixture(async({call,read,today})=>{
 const endpoint='/api/employee/request-applicants';
 const directory=await call(endpoint,'owner');
 assert.equal(directory.status,200);
 assert.equal(directory.data.self.id,'m');
 assert.deepEqual(directory.data.branches.map(branch=>branch.id),['a','b']);
 assert.equal((await call(endpoint+'?staffId=other','owner')).status,200);
 const created=await call('/api/employee/requests','owner',{type:'Attendance excuse',date:today,note:'Fixture',onBehalfOf:'other'});
 assert.equal(created.status,200,JSON.stringify(created.data));
 assert.equal(read().requests.at(-1).submittedByStaffId,'account-owner');
 const own=await call('/api/employee/requests','owner',{type:'Attendance excuse',date:today,note:'Fixture',onBehalfOf:'m'});
 assert.equal(own.status,200,JSON.stringify(own.data));
 assert.equal(read().requests.at(-1).autoApproved,true);
},w=>{const person=w.staff.find(p=>p.id==='m');person.email='owner@example.com';person.managerId=null;}));
test('Desktop cancels an approved leave with a scoped and audited refund',async()=>fixture(async({call,read})=>{
 const decide='/api/decision', payload={id:'approved-leave',status:'Cancelled',cancellationReason:'Schedule corrected'};
 assert.equal((await call(decide,'s',payload)).status,401);
 assert.equal((await call(decide,'other',payload)).status,403);
 assert.equal((await call(decide,'owner',{...payload,cancellationReason:' '})).status,400);
 const result=await call(decide,'owner',payload);
 assert.equal(result.status,200,JSON.stringify(result.data));
 assert.equal((await call(decide,'owner',payload)).status,400);
 const original=read().requests.find(item=>item.id===payload.id);
 assert.equal(original.status,'Cancelled');
 assert.equal(original.cancellationReason,payload.cancellationReason);
 const cancel=read().requests.find(item=>item.id===original.cancellationRequestId);
 assert.equal(cancel.refundedDays,3);
 assert.equal(cancel.originalLeaveType,'Annual leave');
 assert.equal(cancel.approverId,'account-owner');
},(w,{yesterday})=>{
 w.requests.push({id:'approved-leave',type:'Annual leave',staffId:'s',status:'Approved',
  date:new Date(Date.parse(yesterday)-2*86400000).toISOString().slice(0,10),end:yesterday,submittedOn:yesterday});
}));

test('A lost desktop leave cancellation response retries the same audit entry',async()=>fixture(async({call,read})=>{
 const route='/api/decision';
 const body={id:'approved-leave-retry',status:'Cancelled',cancellationReason:'Fictional cancellation',clientCancellationId:attemptId(910)};
 const first=await call(route,'owner',body);
 const retry=await call(route,'owner',body);
 assert.equal(first.status,200);
 assert.equal(retry.status,200);
 const original=read().requests.find(item=>item.id===body.id);
 assert.equal(original.status,'Cancelled');
 assert.equal(read().requests.filter(item=>item.leaveRequestId===body.id&&item.type==='Leave cancellation').length,1);
 const audit=retry.data.requests.find(item=>item.id===original.cancellationRequestId);
 assert.equal(audit.clientCancellationId,undefined);
 assert.equal((await call(route,'other',body)).status,403);
 assert.equal((await call(route,'owner',{...body,cancellationReason:'Different reason'})).status,409);
},(workspace,{yesterday})=>{
 workspace.requests.push({id:'approved-leave-retry',type:'Annual leave',staffId:'s',status:'Approved',date:yesterday,end:yesterday});
}));

test('A repeated report export key returns the same report and keeps its receipt private',async()=>fixture(async({call,read,today})=>{
 const route='/api/issued-reports';
 const body={type:'attendance-records',format:'xlsx',language:'ar',start:today,end:today,
  rows:[['الاسم','اليوم','الوقت'],['موظف تجريبي',today,'09:00']],clientExportId:attemptId(911)};
 const pair=await Promise.all([call(route,'owner',body),call(route,'owner',body)]);
 assert.deepEqual(pair.map(result=>result.status),[200,200]);
 const [first,second]=pair.map(result=>result.data);
 assert.equal(first.issuedReport.id,second.issuedReport.id);
 assert.deepEqual(first.issuedReport.rows,body.rows);
 assert.equal(read().issuedReports.length,1);
 assert.equal(first.issuedReport.exportReceipt,undefined);
 assert.equal(first.issuedReports[0].exportReceipt,undefined);
 assert.equal((await call(route+'?id='+first.issuedReport.id,'owner')).data.exportReceipt,undefined);
 assert.equal((await call(route,'owner',{...body,format:'pdf'})).status,409);
}));

test('Leave submission blocks overlapping pending and approved leave across types', async()=>fixture(async({call,today})=>{
 const shift = days => new Date(Date.parse(today)+days*86400000).toISOString().slice(0,10);
 for(const [start,end] of [[2,4],[6,8]]){
   const response=await call('/api/employee/requests','s',{type:'Sick leave',date:shift(start),end:shift(end),note:'Fixture'});
   assert.equal(response.status,400);
   assert.match(response.data.error,/overlap with another pending or approved leave/);
 }
 const separate=await call('/api/employee/requests','s',{type:'Sick leave',date:shift(9),end:shift(9),note:'Fixture'});
 assert.equal(separate.status,200,JSON.stringify(separate.data));
 const existing=await call('/api/decision','owner',{id:'legacy-overlap',status:'Approved'});
 assert.equal(existing.status,400);
 assert.match(existing.data.error,/overlap with another approved leave/);
},(w,{today})=>{
 const shift = days => new Date(Date.parse(today)+days*86400000).toISOString().slice(0,10);
 w.leaveTypes.push('Sick leave');
 w.leaveSettings['Sick leave']={active:true,maxDays:30};
 w.requests.push(
   {id:'approved-range',staffId:'s',type:'Annual leave',status:'Approved',date:shift(1),end:shift(2)},
   {id:'pending-range',staffId:'s',type:'Annual leave',status:'Pending',date:shift(5),end:shift(6)},
   {id:'legacy-overlap',staffId:'s',type:'Sick leave',status:'Pending',date:shift(2),end:shift(3),approvalSteps:['m'],approvalIndex:0}
 );
}));

test('Leave cancellation warns only for approved payroll with an unpaid deduction', async()=>fixture(async({call})=>{
 const route='/api/leave-cancellation/payroll-impact?id=';
 assert.deepEqual((await call(route+'unpaid','owner')).data.months,['2026-10','2026-11']);
 assert.deepEqual((await call(route+'paid','owner')).data.months,[]);
 assert.equal((await call(route+'unpaid','other')).status,404);
},w=>{
 w.leaveTypes.push('Unpaid leave');
 w.requests.push(...[['unpaid','Unpaid leave'],['paid','Annual leave']].map(([id,type])=>
   ({id,type,staffId:'s',status:'Approved',date:'2026-10-29',end:'2026-12-02'})));
 w.payrollRuns=['2026-10','2026-11','2026-12'].map(month=>({month,status:month==='2026-12'?'Draft':'Approved',
   entries:[{staffId:'s',adjustments:[{category:'unpaid',amount:100}]}]}));
}));

test('Removing the last leave approver returns previously approved manager steps for fresh review',async()=>fixture(async({call,read})=>{
 const result=await call('/api/approval-chains','owner',{type:'Annual leave',steps:['direct-manager']});
 assert.equal(result.status,200,JSON.stringify(result.data));
 const requests=Object.fromEntries(read().requests.map(item=>[item.id,item]));
 assert.equal(requests.untouched.status,'Pending');
 assert.deepEqual(requests.untouched.approvalSteps,['m']);
 assert.equal(requests.reviewed.status,'Pending');
 assert.equal(requests.reviewed.approvalIndex,0);
 assert.deepEqual(requests.reviewed.approvalHistory,[]);
 assert.deepEqual(requests.reviewed.approvalSteps,['m']);
 assert.equal(requests.reviewed.supersededApprovalHistory[0].approverId,'m');
 assert.equal(requests.conflict.status,'Pending');
 assert.equal((await call('/api/decision','m',{id:'reviewed',status:'Approved'})).status,200);
 assert.equal(read().requests.find(item=>item.id==='reviewed').status,'Approved');
 assert.equal((await call('/api/approval-chains','owner',{type:'Missed punch',steps:['direct-manager']})).status,200);
 const correction=read().requests.find(item=>item.id==='old-correction');
 assert.equal(correction.status,'Pending');
 assert.equal(correction.approvalIndex,0);
 assert.deepEqual(correction.approvalSteps,['m']);

},(w,{today})=>{
 w.approvalChains['Annual leave']=['direct-manager','role:HR'];
 w.approvalChains['Missed punch']=['direct-manager'];
 const range=n=>new Date(Date.parse(today)+n*86400000).toISOString().slice(0,10);
 const history=[{stepIndex:0,approverId:'m',status:'Approved'}];
 const leave=(id,n,approvalIndex)=>({id,staffId:'s',type:'Annual leave',date:range(n),end:range(n),
  submittedOn:today,status:'Pending',approvalSteps:['m','role:HR'],approvalIndex,
  ...(approvalIndex?{approvalHistory:history}:{})});
 w.requests.push(leave('untouched',1,0),leave('reviewed',2,1),leave('conflict',3,1),
   {...leave('old-correction',-1,1),type:'Missed punch'},
   {id:'booked',staffId:'s',type:'Annual leave',date:range(3),end:range(3),status:'Approved'});
}));

test('HTTP pending corrections block duplicates and final approval supersedes the previous approval', async () => fixture(async ({call,read,yesterday}) => {
 const body={type:'Missed punch',date:yesterday,correctionReason:'Forgot to punch',proposedIn:'09:15'};
 const submit=()=>call('/api/employee/requests','s',body);
 const replaced=()=>read().requests.find(r=>r.id==='earlier-approved');
 assert.equal((await submit()).status,200);
 const replacement=read().requests.at(-1);
 assert.equal(replacement.status,'Pending');
 assert.equal(replaced().status,'Approved');
 const blocked=await submit();
 assert.equal(blocked.status,400);
 assert.match(blocked.data.error,/awaiting approval/);
 const decision=await call('/api/decision','m',{id:replacement.id,status:'Approved'});
 assert.equal(decision.status,200,JSON.stringify(decision.data));
 assert.equal(read().requests.at(-1).status,'Approved');
 assert.equal(replaced().status,'Cancelled');
 assert.equal(replaced().supersededBy,replacement.id);
 assert.equal(read().punches.find(p=>p.correctionRequestId===replacement.id)?.kind,'in');
}, (w,{yesterday}) => {
 w.approvalChains['Missed punch']=['direct-manager'];
 w.requests.push({id:'earlier-approved',status:'Approved',staffId:'s',type:'Missed punch',date:yesterday,proposedIn:'09:00'});
}));

test('HTTP company app reads are served while a write request is still uploading', async () => fixture(async ({call,base,tokens}) => {
 const {request}=await import('node:http');
 const pending=request(base+'/api/employee/requests',{method:'POST',headers:{
  'Content-Type':'application/json','Content-Length':100,
  Cookie:'dawamkom_employee='+tokens.s+'; dawamkom_employee_session='+tokens.s,
 }});
 pending.on('error',()=>{});
 try {
  pending.write('{');
  await new Promise(resolve=>setTimeout(resolve,100));
  const response=await fetch(base+'/api/employee/session',{headers:{
   Cookie:'dawamkom_employee='+tokens.s+'; dawamkom_employee_session='+tokens.s,
  },signal:AbortSignal.timeout(1200)});
  assert.equal(response.status,200);
  assert.equal((await response.json()).name,'s');
  assert.equal((await call('/api/state',null)).status,401);
 } finally {pending.destroy();}
}));
test('HTTP burst punches persist once per employee before acknowledgment and respect session scope',async()=>fixture(async({base,read})=>{
 const send=(token,body)=>fetch(base+'/api/employee/punch',{method:'POST',headers:{
  'Content-Type':'application/json',Cookie:'dawamkom_employee='+token+'; dawamkom_employee_session='+token,
 },body:JSON.stringify(body)});
 const ids=Array.from({length:50},(_,i)=>'burst-'+i);
 const tokens=ids.map((_,i)=>(i+1024).toString(16).padStart(64,'0'));
 const responses=await Promise.all([...tokens.map(token=>send(token,{kind:'in'})),
  send(tokens[0],{kind:'in'}),send('f'.repeat(64),{kind:'in'})]);
 assert.deepEqual([responses[0].status,responses[50].status].sort((a,b)=>a-b),[200,400]);
 const stored=read().punches.filter(punch=>ids.includes(punch.staffId));
 for(const [i,result] of responses.entries()){
  if(result.status!==200)continue;
  const staffId=ids[i===tokens.length?0:i];
  assert.deepEqual(await result.json(),{saved:true,showEncouragement:true,punchTime:stored.find(p=>p.staffId===staffId).time});
  assert.match(result.headers.get('server-timing'),/persist;dur=/);
 }
 assert.equal(responses.filter(response=>response.status===200).length,50);
 assert.equal(responses[51].status,401);
 assert.equal(stored.length,50);
 assert.deepEqual(new Set(stored.map(punch=>punch.staffId)),new Set(ids));
},workspace=>{
 for(let i=0;i<50;i++){
  const token=(i+1024).toString(16).padStart(64,'0');
  const credential=createHash('sha256').update(token).digest('hex');
  workspace.staff.push({id:'burst-'+i,name:'Synthetic '+i,status:'Active',role:'Employee',branchId:'a',
   attendanceExempt:true,attendanceMethods:{anywhere:true},
   account:{browser:credential,sessionHash:credential,employeeSessionExpires:Date.now()+60000}});
 }
}));

test('HTTP recruitment moves selected candidates atomically and returns only the confirmed version',async()=>fixture(async({call,read})=>{
 const path='/api/recruitment';
 const move={operation:'move-candidates',campaignId:'campaign',stage:'decision',version:0};
 const before=read().recruitment;
 const rejected=await call(path,'owner',{...move,candidateIds:['one','blocked']});
 assert.equal(rejected.status,400);
 assert.deepEqual(read().recruitment,before);
 assert.equal((await call(path,'m',{...move,candidateIds:['one']})).status,403);
 assert.equal((await call(path,'owner',{...move,candidateIds:['one','one']})).status,400);
 assert.equal((await call(path,'owner',{...move,stage:'missing',candidateIds:['one']})).status,400);
 const saved=await call(path,'owner',{...move,candidateIds:['one','two']});
 assert.equal(saved.status,200);
 assert.deepEqual(saved.data,{version:1});
 const members=read().recruitment.campaigns[0].members;
 assert.deepEqual(members.map(member=>[member.candidateId,member.stage]),[
  ['one','decision'],['two','decision'],['untouched','language'],['blocked','hr'],
 ]);
 assert.deepEqual(members[0].reviews,before.campaigns[0].members[0].reviews);
 assert.equal(members[0].priority,'medium');
 assert.equal((await call(path,'owner',{...move,candidateIds:['untouched']})).status,400);
},(workspace,{today})=>{
 const candidates=['one','two','untouched','blocked'];
 workspace.recruitment={version:0,candidates:candidates.map(id=>({id,name:id,excluded:id==='blocked'})),campaigns:[{
  id:'campaign',title:'Fixture campaign',deadline:today,stages:[{id:'hr'},{id:'language'},{id:'decision'}],
  members:candidates.map(id=>({candidateId:id,stage:['two','untouched'].includes(id)?'language':'hr',priority:'medium',
   outcome:'active',reviews:id==='one'?[{stage:'hr',by:'Fixture',date:today,note:'Retain this review'}]:[]})),
 }]};
}));

test('HTTP recruitment decisions classify exclusions, preserve reviews, and complete employee drafts before sending activation', async()=>{
 const received=[];
 const webhook=createServer(async(req,res)=>{
   let data='';
   for await(const chunk of req)data+=chunk;
   received.push(JSON.parse(data));
   res.writeHead(200).end();
 });
 await new Promise(resolve=>webhook.listen(0,'127.0.0.1',resolve));
 try{
   await fixture(async({call,read})=>{
     const api='/api/recruitment',staffApi='/api/staff/update';
     const decision=(candidateId,outcome,fields={})=>({
       operation:'finalize-nomination',campaignId:'campaign',candidateId,outcome,version:read().recruitment.version,...fields
     });
     const before=read();
     assert.equal((await call(api,'owner',decision('early','hired',{hireType:'contract'}))).status,400);
     assert.equal((await call(api,'owner',decision('contract','hired'))).status,400);
     assert.equal((await call(api,'owner',decision('contract','hired',{hireType:'formerEmployee'}))).status,400);
     assert.equal((await call(api,'owner',decision('contract','hired',{hireType:'contract',exclusionReason:'formerEmployee'}))).status,400);
     assert.equal((await call(api,'owner',decision('duplicate','hired',{hireType:'contract'}))).status,400);
     assert.equal((await call(api,'hr',decision('contract','hired',{hireType:'contract'}))).status,403);
     assert.equal((await call(api,'owner',decision('blocked','excluded',{exclusionReason:'constructor'}))).status,400);
     assert.deepEqual(read(),before);
     for(const [candidateId,exclusionReason,source] of [
       ['blocked','inappropriateConduct','blocked-tab'],['former','formerTamheer','former-tamheer'],['former-worker','formerEmployee','former-employee'],
       ['unsuitable','unsuitable','jadarat'],['no-review','unsuitable','jadarat']
     ]){
       const decisionNote='ملاحظة تخص '+candidateId;
       const scoped=api+'?view=workspace&campaign=campaign&contact='+candidateId;
       let response=await call(scoped,'owner',decision(candidateId,'excluded',{exclusionReason,decisionNote}));
       assert.equal(response.status,200,JSON.stringify(response.data));
       if(!['former-worker','no-review'].includes(candidateId)){
         const campaign=response.data.campaigns[0];
         const pending=campaign.members.find(item=>item.candidateId===candidateId).pendingRejection;
         const first=pending.firstEvaluatedAt;
         assert.equal(first,before.recruitment.campaigns[0].members.find(item=>item.candidateId===candidateId).reviews[0].at);
         const due=Date.parse(pending.dueAt),day=86400000;
         assert.equal(due-Date.parse(first),14*day);
         assert.equal(response.data.candidates.find(item=>item.id===candidateId).source,'jadarat');
         assert.equal(recruitmentRejectionAlerts(read().recruitment,'hr',{now:due-3*day-1}).length,0);
         assert.equal(recruitmentRejectionAlerts(read().recruitment,'hr',{now:due-3*day})[0].overdue,false);
         assert.equal(recruitmentRejectionAlerts(read().recruitment,'hr',{now:due})[0].overdue,true);
         assert.equal(recruitmentRejectionAlerts(read().recruitment,'other',{now:due}).length,0);
         assert.equal((await call('/api/requests','owner')).data.recruitmentRejections.length,1);
         assert.equal((await call('/api/requests','hr')).data.recruitmentRejections.length,1);
         assert.equal((await call('/api/requests','other')).data.recruitmentRejections.length,0);
         const confirm={operation:'confirm-rejection-notice',version:read().recruitment.version,campaignId:'campaign',candidateId,message:'رسالة الاستبعاد المعدلة'};
         assert.equal((await call(scoped,'other',confirm)).status,400);
         assert.equal((await call(scoped,'hr',{...confirm,message:' '})).status,400);
         assert.equal((await call(api,'owner',{operation:'remove-candidates',version:confirm.version,campaignId:'campaign',candidateIds:[candidateId]})).status,400);
         response=await call(scoped,'hr',confirm);
         assert.equal(response.status,200,JSON.stringify(response.data));
         assert.equal((await call('/api/requests','hr')).data.recruitmentRejections.length,0);
         assert.equal(response.data.campaigns[0].removedMembers.find(item=>item.candidateId===candidateId).rejectionNotice.message,confirm.message);
         assert.equal((await call(scoped,'hr',confirm)).status,400);
       }
       const contact=response.data.candidates.find(item=>item.id===candidateId);
       assert.equal(contact.source,source);
       assert.equal(Boolean(contact.doNotContact),candidateId==='blocked');
       assert.equal(contact.contactHistory.at(-1).note,decisionNote);
       assert.equal(contact.lastContactOn,undefined);
       const archived=response.data.campaigns[0].removedMembers.find(item=>item.candidateId===candidateId);
       assert.equal(archived.exclusionReason,exclusionReason);
       assert.equal(archived.decisionNote,decisionNote);
       assert.deepEqual(archived.reviews,before.recruitment.campaigns[0].members.find(item=>item.candidateId===candidateId).reviews);
     }
     const add=id=>call(api,'owner',{operation:'add-contacts-to-stage',version:read().recruitment.version,
       campaignId:'campaign',stage:'hr',contactIds:[id]});
     assert.equal((await add('blocked')).status,400);
     const restored=await add('former');
     assert.equal(restored.status,200);
     const member=restored.data.campaigns[0].members.find(item=>item.candidateId==='former');
     assert.equal(member.removalHistory.at(-1).decisionNote,'ملاحظة تخص former');
     assert.equal(member.decisionNote,undefined);
     const newCampaign=await call(api,'owner',{operation:'add-contacts-to-stage',version:read().recruitment.version,
       campaignId:'another-campaign',stage:'hr',contactIds:['unsuitable','no-review']});
     assert.equal(newCampaign.status,200,JSON.stringify(newCampaign.data));
     assert.deepEqual(newCampaign.data.campaigns.find(item=>item.id==='another-campaign').members.map(item=>item.candidateId),['unsuitable','no-review']);
     assert.deepEqual(newCampaign.data.campaigns.find(item=>item.id==='campaign').removedMembers.find(item=>item.candidateId==='unsuitable').reviews,
       before.recruitment.campaigns[0].members.find(item=>item.candidateId==='unsuitable').reviews);
     const drafts=[];
     for(const hireType of ['tamheer','contract']){
       const response=await call(api,'owner',decision(hireType,'hired',{hireType,decisionNote:'أُقرّ التوظيف'}));
       assert.equal(response.status,200,JSON.stringify(response.data));
       const archived=response.data.campaigns[0].removedMembers.find(item=>item.candidateId===hireType);
       assert.equal(archived.hireType,hireType);
       assert.equal(archived.decisionNote,'أُقرّ التوظيف');
       assert.equal(archived.reviews[0].note,'Existing evaluation');
       const state=await call('/api/state','owner');
       const draft=state.data.staffDrafts.find(item=>item.id===archived.staffDraftId);
       assert.ok(draft);
       assert.equal(draft.status,'Incomplete profile');
       assert.equal(draft.contractType,hireType==='tamheer'?'Tamheer':'Annual');
       assert.equal(draft.nameAr,'مرشح '+hireType);
       assert.equal(draft.nameEn,'');
       assert.equal(draft.account,undefined);
       assert.equal(draft.branchId,'a');
       assert.ok(!state.data.staff.some(person=>person.id===draft.id));
       assert.equal((await call('/api/staff/activation-link','owner',{staffId:draft.id,send:true})).status,404);
       assert.equal((await call('/api/state','other')).data.staffDrafts.length,0);
       drafts.push(draft);
     }
     assert.equal(received.length,0);
     assert.deepEqual(read().staff,before.staff);
     const plan={nameEn:'Fictional Staff',birthDate:'1995-01-02',gender:'Female',nationality:'SA',
       identityNumber:'1234567890',jobTitle:'General Manager',branchId:'a',joinDate:'2026-12-09',
       contractTerm:'One year',managerId:'',periodIds:[],probation:90,annualLeave:21,salary:'4000',allowances:'0'};
     for(const draft of drafts){
       const body={...plan,staffId:draft.id,completeOnboarding:true,nameAr:draft.nameAr,email:draft.email,phone:draft.phone};
       assert.equal((await call(staffApi,'owner',{...body,email:''})).status,400);
       assert.equal((await call(staffApi,'owner',{...body,contractType:draft.contractType==='Annual'?'Tamheer':'Annual'})).status,400);
       assert.equal((await call(staffApi,'owner',{...body,permissionRole:'Manager'})).status,400);
       assert.equal((await call(staffApi,'other',body)).status,403);
       assert.equal((await call(staffApi,'owner',{...body,completeOnboarding:false})).status,400);
       if(draft.contractType==='Annual')assert.equal((await call(staffApi,'owner',{...body,salary:''})).status,400);
       if(draft.contractType==='Tamheer'){delete body.salary;delete body.allowances;delete body.probation;delete body.annualLeave;}
       const completed=await call(staffApi,'owner',body);
       assert.equal(completed.status,200,JSON.stringify(completed.data));
       assert.equal(completed.data.invitation.delivery,'sent');
       assert.equal(completed.data.invitation.staffId,draft.id);
       const employee=completed.data.staff.find(item=>item.id===draft.id);
       assert.equal(employee.status,'Pending activation');
       assert.equal(employee.role,'Employee');
       assert.equal(employee.contractType,draft.contractType);
       assert.equal(employee.activationEmailSent,true);
       assert.equal(completed.data.staffDrafts.some(item=>item.id===draft.id),false);
       assert.equal((await call(staffApi,'owner',body)).status,409);
     }
     assert.equal(received.length,2);
     for(const message of received){
       assert.match(message.text,/https:\/\/apps\.apple\.com\/app\/id6835782637/);
       assert.match(message.html,/https:\/\/play\.google\.com\/apps\/testing\/net\.dawamkom\.app/);
       assert.match(message.html,/#activate=[a-f0-9]{64}/);
     }
   },(workspace,{today})=>{
     Object.assign(workspace.rolePermissions.HR.values,{recruitmentView:true,recruitmentEdit:true,recruitmentDecide:false,staffCreate:false});
     const ids=['blocked','former','former-worker','tamheer','contract','early','duplicate','unsuitable','no-review'];
     workspace.recruitment={version:0,sources:{'blocked-tab':'القائمة السوداء','former-tamheer':'تمهير سابق معنا','former-employee':'موظف سابق معنا'},
       candidates:ids.map((id,i)=>({id,name:'مرشح '+id,source:'jadarat',email:id==='duplicate'?'s@example.com':id+'@example.test',
         phone:'96650000020'+i})),
       campaigns:[{id:'campaign',title:'ترشيح تجريبي',job:'General Manager',deadline:today,branch:'a',
         stages:[{id:'hr',evaluatorId:'hr'},{id:'final',label:'مراجعة القرار'}],members:ids.map(candidateId=>({
           candidateId,stage:candidateId==='early'?'hr':'final',priority:'medium',outcome:'active',
           reviews:['former-worker','no-review'].includes(candidateId)?[]:[{stage:'hr',by:'Fixture',date:today,at:new Date(Date.now()-12*86400000).toISOString(),note:'Existing evaluation'}]
         }))},{id:'another-campaign',title:'ترشيح آخر',deadline:today,branch:'a',stages:[{id:'hr'}],members:[]}]
     };
   },{DAWAMAK_MAIL_WEBHOOK:'http://127.0.0.1:'+webhook.address().port,DAWAMAK_PUBLIC_ORIGIN:'https://www.dawamkom.net'});
 }finally{await new Promise(resolve=>webhook.close(resolve));}
});

test('HTTP recruitment removes selected campaign members atomically and retains contacts and prior evaluations',async()=>fixture(async({call,read})=>{
 const path='/api/recruitment';
 const selected={operation:'remove-candidates',campaignId:'campaign',version:0,candidateIds:['one','two']};
 const before=read().recruitment;
 assert.equal((await call(path,'m',selected)).status,403);
 assert.equal((await call(path,'hr',selected)).status,400);
 assert.equal((await call(path,'owner',{...selected,candidateIds:['one','missing']})).status,400);
 assert.equal((await call(path,'owner',{...selected,candidateIds:['one','one']})).status,400);
 assert.deepEqual(read().recruitment,before);
 const saved=await call(path,'owner',selected);
 assert.equal(saved.status,200);
 assert.deepEqual(saved.data.campaigns[0].members.map(item=>item.candidateId),['stay']);
 assert.deepEqual(saved.data.candidates.map(item=>item.id),['one','two','stay']);
 assert.equal(saved.data.candidates[0].englishAssessment.value,12);
 assert.equal(saved.data.campaigns[0].removedMembers[0].removedBy.includes('company:'),true);
 assert.equal((await call(path,'owner',selected)).status,400);
 const readded=await call(path,'owner',{operation:'add-contacts-to-stage',campaignId:'campaign',version:1,stage:'language',contactIds:['one']});
 assert.equal(readded.status,200);
 const member=readded.data.campaigns[0].members.find(item=>item.candidateId==='one');
 assert.equal(member.stage,'language');
 assert.deepEqual(member.reviews,before.campaigns[0].members[0].reviews);
 assert.equal(member.removalHistory.length,1);
},(workspace,{today})=>{
 Object.assign(workspace.rolePermissions.HR.values,{recruitmentView:true,recruitmentEdit:true});
 workspace.recruitment={version:0,candidates:['one','two','stay'].map(id=>({id,name:id})),campaigns:[{
  id:'campaign',title:'Fixture campaign',deadline:today,stages:[{id:'hr'},{id:'language'}],
  members:['one','two','stay'].map(id=>({candidateId:id,stage:'hr',priority:'medium',outcome:id==='two'?'hired':'active',
   reviews:id==='one'?[{stage:'hr',by:'Fixture',date:today,scores:{english:12},englishScale:'levels-20'}]:[]})),
 }]};
}));

test('HTTP bulk evaluation reset archives only the selected candidates in the current nomination',async()=>fixture(async({call,read})=>{
 const path='/api/recruitment';
 const reset={operation:'reset-evaluations',campaignId:'campaign',version:0,candidateIds:['one','two']};
 const original=read().recruitment;
 assert.equal((await call(path,'hr',reset)).status,400);
 assert.equal((await call(path,'owner',{...reset,candidateIds:['one','one']})).status,400);
 assert.equal((await call(path,'owner',{...reset,candidateIds:['one','missing']})).status,400);
 assert.deepEqual(read().recruitment,original);
 const saved=await call(path,'owner',reset);
 assert.equal(saved.status,200);
 assert.equal(Object.hasOwn(saved.data.campaigns[0],'evaluationResets'),false);
 assert.deepEqual(saved.data.campaigns[0].members.map(member=>member.reviews.length),[0,0,1]);
 assert.deepEqual(saved.data.campaigns[0].members.map(member=>[member.stage,member.outcome]),[['hr','active'],['language','later'],['hr','active']]);
 assert.deepEqual(saved.data.campaigns[1].members,original.campaigns[1].members);
 assert.equal(saved.data.candidates[0].englishAssessment.value,12);
 const archive=read().recruitment.campaigns[0].evaluationResets[0];
 assert.deepEqual(archive.candidates,original.campaigns[0].members.slice(0,2).map(({candidateId,reviews})=>({candidateId,reviews})));
 assert.ok(archive.by&&archive.at);
 assert.equal((await call(path,'owner',{...reset,version:1})).status,400);
 assert.equal(read().recruitment.campaigns[0].evaluationResets.length,1);
},(workspace,{today})=>{
 Object.assign(workspace.rolePermissions.HR.values,{recruitmentView:true,recruitmentEdit:true,recruitmentDecide:false});
 const candidates=['one','two','stay'].map(id=>({id,name:id}));
 candidates[0].englishAssessment={value:12,scale:'levels-20',by:'Fixture',date:today};
 const review={stage:'hr',by:'Fixture',date:today,stageStars:8};
 const members=candidates.map(({id})=>({candidateId:id,stage:id==='two'?'language':'hr',priority:'medium',
  outcome:id==='two'?'later':'active',reviews:[review]}));
 const campaign={title:'Fixture campaign',deadline:today,stages:[{id:'hr'},{id:'language'}]};
 workspace.recruitment={version:0,candidates,campaigns:[{...campaign,id:'campaign',members},
  {...campaign,id:'other',members:[members[0]]}]};
}));

test('HTTP recruitment stage evaluators record separate scores that follow the candidate',async()=>fixture(async({call,read})=>{
 const route='/api/recruitment';
 let data=(await call(route,'owner')).data;
 const save=async(body,who='owner')=>{
  const result=await call(route,who,{version:data.version,campaignId:'campaign',candidateId:'candidate',...body});
  if(result.status===200)data=result.data;
  return result;
 };
 const criteria=[{id:'communication',maxPoints:20}];
 const stages=[
  {id:'hr',label:'First screening',evaluatorId:'hr',criteria},
  {id:'language',label:'Second interview',evaluatorId:'m',criteria:[{id:'teaching',maxPoints:30}]},
  {id:'decision',label:'Final interview',evaluatorId:'hr',criteria:[{id:'specialty',maxPoints:50}]},
 ];
 assert.ok(data.stageEvaluators.some(person=>person.id==='hr'));
 assert.ok(data.stageEvaluators.some(person=>person.id==='m'));
 assert.ok(!data.stageEvaluators.some(person=>person.id==='s'));
 assert.deepEqual(data.stageAssignees.find(person=>person.id==='other'),{id:'other',name:'other'});
 assert.ok(!data.stageAssignees.some(person=>['s','retired'].includes(person.id)));
 assert.ok(!data.stageEvaluators.some(person=>person.id==='other'));
 assert.equal((await save({operation:'stages',stages:[{...stages[0],evaluatorId:'s'},...stages.slice(1)]})).status,400);
 assert.equal((await save({operation:'stages',stages:[{...stages[0],criteria:[...criteria,...criteria]},...stages.slice(1)]})).status,400);
 assert.equal((await save({operation:'stages',stages})).status,200);
 assert.deepEqual(data.campaigns[0].stages,stages);
 const review={operation:'review',stage:'language',priority:'high',outcome:'active',rating:'',note:''};
 assert.equal((await save({...review,assessorId:'hr',stageScores:{communication:18}},'m')).status,400);
 assert.equal((await save({...review,assessorId:'s',stageScores:{communication:18}},'hr')).status,400);
 assert.equal((await save({...review,stageScores:{communication:21}},'hr')).status,400);
 const score={...review,stage:'hr',priority:data.campaigns[0].members[0].priority};
 assert.equal((await save({...score,stageScores:{communication:18},stageStars:11},'hr')).status,400);
 assert.equal((await save({...score,stageStars:8},'hr')).status,400);
 assert.equal((await save({...score,stage:'language',stageScores:{communication:18},stageStars:8},'hr')).status,400);
 assert.equal((await save({...score,stageCriterionStars:{communication:11},stageStars:8},'hr')).status,400);
 assert.equal((await save({...score,assessorId:'m',stageCriterionStars:{communication:9},stageStars:8},'hr')).status,400);
 assert.equal((await save({...score,stageCriterionStars:{communication:9},stageStars:8},'hr')).status,200);
 assert.equal(data.campaigns[0].members[0].stage,'hr');
 assert.equal((await save(review,'hr')).status,200);
 assert.equal(data.campaigns[0].members[0].stage,'language');
 assert.equal((await save({...review,stage:'decision',assessorId:'hr',stageScores:{teaching:26}},'m')).status,200);
 assert.equal((await save({...review,stage:'decision',stageScores:{specialty:42}},'hr')).status,200);
 assert.equal((await save({operation:'stages',stages:[{...stages[0],label:'Updated screening',criteria:[{id:'communication',maxPoints:25}]},...stages.slice(1)]})).status,200);
 const member=read().recruitment.campaigns[0].members[0];
 assert.equal(member.stage,'decision');
 assert.equal(member.reviews[0].stageStars,9);
 assert.equal(member.reviews[0].stageEvaluation[0].stars,9);
 assert.equal(member.reviews[0].assessorName,undefined);
 assert.equal(member.reviews[1].assessorId,'hr');
 assert.equal(member.reviews[1].assessorName,'hr');
 assert.equal(member.reviews[1].actorId,'employee:m');
 assert.deepEqual(member.reviews.map(row=>[row.stage,row.by,row.label,row.stageEvaluation[0].points,row.stageEvaluation[0].maxPoints]),[
  ['hr','hr','First screening',18,20],['language','m','Second interview',26,30],['decision','hr','Final interview',42,50],
 ]);
 const reassigned=data.campaigns[0].stages.map(stage=>stage.id==='decision'?{...stage,evaluatorId:'other'}:stage);
 assert.equal((await save({operation:'stages',stages:reassigned})).status,200);
 assert.equal(data.campaigns[0].stages[2].evaluatorId,'other');
 assert.deepEqual(data.campaigns[0].members[0].reviews,member.reviews);
 assert.equal((await call(route,'other')).status,403);
 assert.equal((await save({...review,stage:'decision',stageScores:{specialty:42}},'other')).status,403);
 const reordered=[reassigned[2],reassigned[0],reassigned[1]];
 assert.equal((await save({operation:'stages',stages:reordered})).status,200);
 assert.deepEqual(data.campaigns[0].stages,reordered);
 assert.deepEqual(data.campaigns[0].members[0],member);
 assert.equal((await save({operation:'stages',stages:reordered.slice(1)})).status,400);
 assert.deepEqual(read().recruitment.campaigns[0].stages,reordered);
 assert.equal((await save({operation:'stages',stages:reordered.slice(0,2)})).status,200);
 assert.deepEqual(data.campaigns[0].stages,reordered.slice(0,2));
 assert.deepEqual(data.campaigns[0].members[0],member);
},(workspace,{today})=>{
 workspace.rolePermissions.Manager={administrator:true,values:{recruitmentView:true,recruitmentEdit:true}};
 workspace.rolePermissions.HR.values.recruitmentView=true;
 workspace.rolePermissions.HR.values.recruitmentEdit=true;
 workspace.rolePermissions.Scheduler={administrator:false,values:{schedules:true}};
 workspace.staff.find(person=>person.id==='other').role='Scheduler';
 workspace.staff.push({id:'retired',name:'Retired manager',role:'Manager',status:'Inactive',branchId:'a'});
 workspace.recruitment={version:0,candidates:[{id:'candidate',name:'Candidate',source:'other'}],campaigns:[{
  id:'campaign',title:'Fixture campaign',deadline:today,stages:[{id:'hr'},{id:'language'},{id:'decision'}],
  members:[{candidateId:'candidate',stage:'hr',priority:'medium',outcome:'active',reviews:[]}],
 }]};
}));

test('HTTP recruitment records upcoming evaluations under their assigned stages without moving the candidate',async()=>fixture(async({call,read})=>{
 const route='/api/recruitment';
 const readMember=()=>read().recruitment.campaigns[0].members[0];
 const original=readMember();
 const submit=(who,body)=>call(route,who,{operation:'review',version:read().recruitment.version,campaignId:'campaign',
  candidateId:'candidate',stage:'hr',priority:'medium',outcome:'active',rating:'',note:'',
  evaluationStageId:'manager',stageCriterionStars:{teaching:7,professional:9},...body});
 assert.equal((await submit('hr')).status,400);
 assert.equal((await submit('m',{evaluationStageId:'unassigned'})).status,400);
 assert.equal((await submit('m',{evaluationStageId:'message'})).status,400);
 assert.equal((await submit('m',{evaluationStageId:'hr'})).status,400);
 assert.equal((await submit('m',{stage:'manager'})).status,400);
 assert.equal((await submit('m',{priority:'high'})).status,400);
 assert.equal((await submit('m',{assessorId:'hr'})).status,400);
 assert.equal((await submit('m',{stageCriterionStars:{communication:8}})).status,400);
 assert.deepEqual(readMember(),original);
 assert.equal((await submit('m',{note:'تقييم مقابلة المدير العام'})).status,200);
 assert.equal((await submit('other',{evaluationStageId:'final',stageCriterionStars:{specialty:6}})).status,200);
 const saved=readMember();
 assert.deepEqual({...saved,reviews:saved.reviews.slice(0,1)},original);
 assert.deepEqual(saved.reviews.slice(1).map(review=>[review.stage,review.actorId,review.stageStars]),
  [['manager','employee:m',8],['final','employee:other',6]]);
 assert.equal((await call(route,'hr',{operation:'move-candidates',version:read().recruitment.version,campaignId:'campaign',
  candidateIds:['candidate'],stage:'manager'})).status,200);
 assert.deepEqual(readMember(),{...saved,stage:'manager'});
 assert.equal((await submit('m',{stage:'manager'})).status,400);
 assert.deepEqual(readMember().reviews,saved.reviews);
},(workspace,{today})=>{
 for(const role of ['Manager','HR'])workspace.rolePermissions[role]={administrator:true,values:{recruitmentView:true,recruitmentEdit:true}};
 workspace.recruitment={version:0,candidates:[{id:'candidate',name:'Candidate',source:'other'}],campaigns:[{
  id:'campaign',title:'Upcoming evaluations fixture',deadline:today,stages:[
   {id:'hr',label:'HR interview',evaluatorId:'hr',criteria:[{id:'communication',maxPoints:10}]},
   {id:'message',kind:'communication',channel:'email',evaluatorId:'m'},
   {id:'manager',label:'General manager interview',evaluatorId:'m',criteria:[{id:'teaching',maxPoints:10},{id:'professional',maxPoints:10}]},
   {id:'final',label:'Final interview',evaluatorId:'other',criteria:[{id:'specialty',maxPoints:10}]},
   {id:'unassigned',label:'Unassigned',criteria:[{id:'teaching',maxPoints:10}]},
  ],members:[{candidateId:'candidate',stage:'hr',priority:'medium',outcome:'active',reviews:[{
   stage:'hr',by:'HR',actorId:'employee:hr',date:today,note:'Existing HR review',scores:{},criteriaScores:{},
  }]}],
 }]};
}));

test('HTTP recruitment lets the authorized general manager record visits for stages assigned to someone else',async()=>fixture(async({call,read})=>{
 const route='/api/recruitment';
 const state=async who=>(await call(route,who)).data;
 const before=read().recruitment.campaigns[0].stages;
 const move=(who,body)=>call(route,who,{operation:'move-candidates',version:read().recruitment.version,
  campaignId:'campaign',candidateIds:['candidate'],contactStageId:'wa',stage:'email',...body});
 const attend=(who,body)=>call(route,who,{operation:'record-visit-attendance',version:read().recruitment.version,
  campaignId:'campaign',candidateId:'candidate',stageId:'wa',nextStageId:'email',
  id:'12345678-1234-4123-8123-123456789abc',...body});
 assert.equal((await state('m')).access.contactAcrossStages,true);
 assert.equal((await state('hr')).access.contactAcrossStages,false);
 assert.equal((await state('other')).access.contactAcrossStages,false);
 assert.equal((await state('s')).access.contactAcrossStages,false);
 assert.equal((await move('s')).status,403);
 assert.equal((await move('other',{contactAcrossStages:true})).status,400);
 assert.equal((await move('m',{stage:'interview'})).status,400);
 assert.equal((await move('m',{candidateIds:['blocked']})).status,400);
 assert.equal((await move('m')).status,400);
 assert.equal((await attend('s')).status,403);
 assert.equal((await attend('other')).status,400);
 assert.equal((await attend('m')).status,200);
 assert.equal((await attend('m')).status,400);
 assert.equal((await move('m',{contactStageId:'email',stage:'interview'})).status,200);
 assert.equal((await attend('hr',{candidateId:'assigned',id:'12345678-1234-4123-8123-123456789abd'})).status,200);
 const score=await call(route,'m',{operation:'review',version:read().recruitment.version,campaignId:'campaign',
  candidateId:'candidate',stage:'interview',priority:'medium',outcome:'active',rating:'',note:'',stageCriterionStars:{communication:8}});
 assert.equal(score.status,400);
 assert.match(score.data.error,/مسؤول هذه المرحلة/);
 const saved=read().recruitment.campaigns[0];
 assert.deepEqual(saved.stages,before);
 assert.deepEqual(saved.members.map(row=>[row.candidateId,row.stage]),[['candidate','interview'],['assigned','email'],['blocked','wa']]);
},(workspace,{today})=>{
 for(const role of ['Manager','HR'])workspace.rolePermissions[role]={administrator:true,values:{recruitmentView:true,recruitmentEdit:true}};
 workspace.staff.find(person=>person.id==='m').jobTitle='مدير عام';
 workspace.staffRoles.push('Recruitment viewer');
 workspace.rolePermissions['Recruitment viewer']={administrator:true,values:{recruitmentView:true}};
 Object.assign(workspace.staff.find(person=>person.id==='s'),{jobTitle:'General Manager',role:'Recruitment viewer'});
 const ids=['candidate','assigned','blocked'];
 workspace.recruitment={version:0,candidates:ids.map(id=>({id,name:id,source:'other',doNotContact:id==='blocked'})),campaigns:[{
  id:'campaign',title:'Communication fixture',deadline:today,stages:[
   {id:'wa',kind:'communication',channel:'whatsapp',evaluatorId:'hr'},
   {id:'email',kind:'communication',channel:'email',evaluatorId:'hr'},
   {id:'interview',evaluatorId:'hr',criteria:[{id:'communication',maxPoints:10}]},
  ],members:ids.map(candidateId=>({candidateId,stage:'wa',priority:'medium',outcome:'active',reviews:[]})),
 }]};
}));

test('HTTP recruitment persists communication channels and message templates independently from evaluation criteria',async()=>fixture(async({call,read})=>{
 const route='/api/recruitment';
 const evaluation={id:'hr',label:'المقابلة',criteria:[{id:'communication',maxPoints:10}]};
 const communication={label:'موعد الزيارة',kind:'communication',channel:'whatsapp',evaluatorId:'account-owner',
   messageTemplate:'عزيزي {{الاسم}}، ننتظرك الساعة {{الوقت}}.'};
 const save=(stages,version)=>call(route,'owner',{operation:'stages',campaignId:'campaign',version,stages});
 assert.equal((await save([evaluation,{...communication,channel:'sms'}],0)).status,400);
 assert.equal((await save([evaluation,{...communication,criteria:evaluation.criteria}],0)).status,400);
 assert.equal((await save([evaluation,{...communication,messageTemplate:'ن'.repeat(1001)}],0)).status,400);
 assert.equal((await save([{...evaluation,messageTemplate:'نص'},communication],0)).status,400);
 const result=await save([communication,evaluation],0);
 assert.equal(result.status,200);
 const [saved]=result.data.campaigns[0].stages;
 assert.deepEqual(saved,{id:saved.id,...communication});
 const legacyEdit=await save([evaluation,{id:saved.id,label:saved.label,channel:'email'}],result.data.version);
 assert.equal(legacyEdit.status,200);
 assert.deepEqual(read().recruitment.campaigns[0].stages,[evaluation,{...saved,channel:'email'}]);
},(workspace,{today})=>{
 workspace.recruitment={version:0,candidates:[],campaigns:[{id:'campaign',title:'Fixture campaign',
  deadline:today,stages:[{id:'hr',label:'المقابلة'}],scorecard:[],members:[]}]};
}));

test('HTTP recruitment keeps a stage without criteria free of inherited ratings and preserves recorded reviews',async()=>fixture(async({call,read})=>{
 const route='/api/recruitment';
 const initial=read().recruitment.campaigns[0].members[0].reviews;
 const input={operation:'review',version:0,campaignId:'campaign',candidateId:'candidate',stage:'contact',
   priority:'medium',outcome:'active',rating:'',note:'تم إرسال موعد الزيارة.'};
 assert.equal((await call(route,'owner',{...input,stageCriterionStars:{communication:8}})).status,400);
 assert.deepEqual(read().recruitment.campaigns[0].members[0].reviews,initial);
 assert.equal((await call(route,'owner',input)).status,200);
 const reviews=read().recruitment.campaigns[0].members[0].reviews;
 assert.deepEqual(reviews.slice(0,-1),initial);
 assert.equal(reviews.at(-1).note,input.note);
 assert.deepEqual(reviews.at(-1).criteriaScores,{});
 assert.equal(reviews.at(-1).stageStars,undefined);
 assert.equal(reviews.at(-1).stageEvaluation,undefined);
},(workspace,{today})=>{
 workspace.recruitment={version:0,candidates:[{id:'candidate',name:'Candidate',source:'jadarat'}],campaigns:[{
  id:'campaign',title:'Fixture campaign',deadline:today,stages:[{id:'contact',label:'رسالة الواتساب بموعد الزيارة',criteria:[]}],
  scorecard:[{id:'communication'}],members:[{candidateId:'candidate',stage:'contact',outcome:'active',priority:'medium',
    reviews:[{stage:'contact',criteriaScores:{communication:7},by:'Previous evaluator',date:today,stageStars:7}]}],
 }]};
}));

test('HTTP recruitment archives selection criteria, keeps scores, and saves selections without weights',async()=>fixture(async({call,read})=>{
 const route='/api/recruitment';
 let data=(await call(route,'owner')).data;
 const save=async(operation,values,who='owner')=>{
  const result=await call(route,who,{version:data.version,campaignId:'campaign',operation,...values});
  if(result.status===200)data=result.data;
  return result.status;
 };
 assert.equal(await save('delete-criterion',{criterionId:'communication'},'m'),403);
 assert.equal(await save('add-criterion',{label:'Teamwork',icon:'★'}),200);
 const added=data.criteriaLibrary.find(criterion=>criterion.label==='Teamwork');
 assert.ok(added.id);
 assert.equal(await save('scorecard',{scorecard:[{id:'communication'},{id:added.id}]}),200);
 assert.deepEqual(data.campaigns[0].scorecard.map(row=>row.id),['communication',added.id]);
 assert.ok(data.campaigns[0].scorecard.every(row=>!Object.hasOwn(row,'weight')));
 assert.equal(await save('delete-criterion',{criterionId:'communication'}),200);
 assert.equal(data.criteriaLibrary.find(criterion=>criterion.id==='communication').archived,true);
 assert.equal(await save('delete-criterion',{criterionId:'digital'}),200);
 assert.equal(await save('scorecard',{scorecard:[{id:'communication'},{id:'digital'}]}),400);
 assert.equal(await save('scorecard',{scorecard:[{id:'communication'},{id:'communication'}]}),400);
 const review={candidateId:'candidate',stage:'hr',priority:'medium',outcome:'active',note:'',rating:''};
 assert.equal(await save('review',{...review,criteriaScores:{[added.id]:11}}),400);
 assert.equal(await save('review',{...review,criteriaScores:{[added.id]:10}}),200);
 assert.equal(await save('scorecard',{scorecard:[{id:added.id}]}),200);
 assert.equal(await save('scorecard',{scorecard:[{id:'communication'},{id:added.id}]}),400);
 assert.equal(await save('delete-criterion',{criterionId:added.id}),200);
 assert.equal(data.criteriaLibrary.find(criterion=>criterion.id===added.id).archived,true);
 assert.deepEqual(read().recruitment.campaigns[0].members[0].reviews.map(row=>row.criteriaScores),[{communication:8},{[added.id]:10}]);
},(workspace,{today})=>{
 workspace.recruitment={version:0,candidates:[{id:'candidate',name:'Candidate'}],campaigns:[{
  id:'campaign',title:'Fixture campaign',deadline:today,stages:[{id:'hr'}],scorecard:[{id:'communication',weight:1000}],
  members:[{candidateId:'candidate',stage:'hr',priority:'medium',outcome:'active',
   reviews:[{stage:'hr',by:'Fixture reviewer',date:today,criteriaScores:{communication:8}}]}],
 }]};
}));

test('HTTP recruitment adds picked contacts directly to a stage without changing intake status',async()=>fixture(async({call})=>{
 const path='/api/recruitment';
 const search=async query=>(await call(path+'?view=contacts&campaign=campaign&query='+encodeURIComponent(query),'owner')).data;
 const matched=await search('٠٥٠١٢٣٤٥٦٨ +966 50 123 4567،0501234569\n00966501234568');
 assert.deepEqual(matched.contacts.map(contact=>contact.id),['completed','new']);
 assert.equal(matched.unmatchedPhones,1);
 assert.equal((await search('1234567')).contacts[0].id,'new');
 assert.equal((await search('Completed Form')).contacts[0].id,'completed');
 assert.equal((await search(Array(101).fill('0501234567').join(' '))).phoneLimit,100);
 const add={operation:'add-contacts-to-stage',campaignId:'campaign',stage:'hr',version:0};
 const mixed=await call(path,'owner',{...add,contactIds:['new','blocked']});
 assert.equal(mixed.status,400);
 assert.deepEqual((await call(path,'owner')).data.campaigns[0].members,[]);
 assert.equal((await call(path,'m',{...add,contactIds:['new']})).status,403);
 assert.equal((await call(path,'owner',{...add,stage:'missing',contactIds:['new']})).status,400);
 const result=await call(path,'owner',{...add,contactIds:['new','completed']});
 assert.equal(result.status,200);
 assert.deepEqual(result.data.campaigns[0].members.map(item=>[item.candidateId,item.stage]),[['new','hr'],['completed','hr']]);
 assert.deepEqual(result.data.candidates.map(item=>item.intakeStatus),['contact','form','pool']);
 const searchAgain=await search('٠٥٠١٢٣٤٥٦٨, ‎+966 (0) 50 123-4567؛ 0509، "٠٥٠١٢٣٤٥٦٩"');
 assert.deepEqual(searchAgain.contacts.map(({id,alreadyAdded,stage})=>[id,alreadyAdded,stage.id]),[
  ['completed',true,'hr'],['new',true,'hr'],
 ]);
 assert.equal(searchAgain.unmatchedPhones,1);
 const one=await search('0501234568');
 assert.equal(one.contacts[0].alreadyAdded,true);
 assert.equal((await search('')).total,0);
},(workspace,{today})=>{
 workspace.recruitment={version:0,candidates:[
  {id:'new',name:'New Contact',source:'jadarat',phone:'966501234567',intakeStatus:'contact'},
  {id:'completed',name:'Completed Form',source:'tamheer',phone:'966501234568',intakeStatus:'form'},
  {id:'blocked',name:'Blocked Contact',source:'other',phone:'966501234569',intakeStatus:'pool',doNotContact:true},
 ],campaigns:[{id:'campaign',title:'Stage selection',deadline:today,members:[],stages:[{id:'hr'}]}]};
}));

test('HTTP recruitment applies bulk contact actions across filtered pages without duplicating nominations',async()=>fixture(async({call,read})=>{
 const route='/api/recruitment';
 const bulk=(version,action,selection,extra={})=>({operation:'bulk-contacts',version,action,selection,...extra});
 const filters={source:'jadarat',city:'تبوك',owner:'',status:'all',query:'مشترك'};
 const all={count:104,filters,excludedIds:['contact-0']};
 const move=bulk(0,'move-to-tab',all,{source:'custom',contactNote:'  متابعة ملف التوظيف  '});
 const initial=read().recruitment;
 assert.equal((await call(route,'m',move)).status,403);
 assert.equal((await call(route,'owner',{...move,selection:{...all,count:105}})).status,400);
 assert.equal((await call(route,'owner',{...move,source:'unknown'})).status,400);
 assert.equal((await call(route,'owner',{...move,contactNote:'ن'.repeat(501)})).status,400);
 assert.deepEqual(read().recruitment,initial);
 const moved=await call(route,'owner',move);
 assert.equal(moved.status,200);
 assert.deepEqual(moved.data.bulkResult,{changed:104,already:0,blocked:0});
 assert.equal(moved.data.candidates.filter(item=>item.source==='custom').length,104);
 assert.equal(moved.data.candidates[0].source,'jadarat');
 assert.equal(moved.data.candidates.at(-1).source,'jadarat');
 assert.equal(moved.data.candidates[1].contactHistory.at(-1).previousSource,'jadarat');
 assert.deepEqual(moved.data.candidates[0].contactHistory,undefined);
 assert.ok(moved.data.candidates.filter(item=>item.source==='custom').every(item=>
  item.contactHistory.at(-1).note==='متابعة ملف التوظيف' && item.lastContactOn===undefined));
 assert.equal((await call(route,'owner',move)).status,400);
 const block=bulk(1,'do-not-contact',{count:1,ids:['contact-2']});
 const blocked=await call(route,'owner',block);
 assert.deepEqual(blocked.data.bulkResult,{changed:1,already:0,blocked:0});
 assert.equal(blocked.data.candidates[2].doNotContact,true);
 assert.equal(blocked.data.candidates[2].contactHistory.at(-1).doNotContact,true);
 const add=bulk(2,'add-to-campaign',{count:104,filters:{...filters,source:'custom'},excludedIds:[]},{campaignId:'campaign',stage:'manager'});
 assert.equal((await call(route,'owner',{...add,stage:'invalid'})).status,400);
 const added=await call(route,'owner',add);
 assert.equal(added.status,200);
 assert.deepEqual(added.data.bulkResult,{changed:102,already:1,blocked:1});
 assert.equal(added.data.campaigns[0].members.length,103);
 assert.equal(added.data.campaigns[0].members[0].stage,'hr');
 const restored=added.data.campaigns[0].members.find(item=>item.candidateId==='contact-3');
 assert.equal(restored.stage,'manager');
 assert.equal(restored.reviews[0].note,'Retained review');
 assert.deepEqual(added.data.candidates,blocked.data.candidates);
 const repeated=await call(route,'owner',{...add,version:3});
 assert.deepEqual(repeated.data.bulkResult,{changed:0,already:103,blocked:1});
},(workspace,{today})=>{
 workspace.recruitment={version:0,sources:{custom:'تبويب مخصص'},candidates:[
  ...Array.from({length:105},(_,i)=>({id:'contact-'+i,name:'اسم مشترك '+i,source:'jadarat',city:'تبوك',intakeStatus:'contact'})),
  {id:'independent',name:'اسم آخر',source:'jadarat',city:'تبوك',intakeStatus:'contact'},
 ],campaigns:[{id:'campaign',title:'Fixture campaign',deadline:today,stages:[{id:'hr'},{id:'manager'}],
  members:[{candidateId:'contact-1',stage:'hr',priority:'medium',outcome:'active',reviews:[]}],
  removedMembers:[{candidateId:'contact-3',stage:'hr',priority:'medium',outcome:'active',removedAt:today,removedBy:'owner',
   reviews:[{by:'Fixture',date:today,note:'Retained review'}]}],
 }]};
}));

test('HTTP recruitment persists candidate history and campaign stages behind explicit grants',async()=>fixture(async({call,today})=>{
 const path='/api/recruitment';
 let data=(await call(path,'owner')).data;
 const save=async(body,who='owner')=>{
  const result=await call(path,who,{version:data.version,...body});
  if(result.status===200)data=result.data;
  return result;
 };
 assert.equal((await call(path,'s')).status,401);
 assert.equal((await call(path,'m')).status,403);
 const candidate={operation:'candidate',name:'Fictional Candidate',phone:'0501234567',source:'jadarat',specialty:'Teaching',language:'Advanced',experience:'3 years',availability:'January'};
 assert.equal((await save(candidate)).status,200);
 assert.equal(data.candidates[0].number,undefined);
 assert.equal((await save({...candidate,phone:'+966501234567'})).status,400);
 assert.equal((await save({operation:'campaign',source:'jadarat',job:'English Teacher',title:'Fictional January',branch:'a',deadline:today,criteria:'Teaching',requirements:[{category:'english',minimum:4,required:true}]})).status,200);
 const campaignId=data.campaigns[0].id, candidateId=data.candidates[0].id;
 assert.equal(data.candidates[0].intakeStatus,'contact');
 const add={operation:'add',campaignId,members:[{id:candidateId,stage:'hr'}]};
 assert.equal((await save(add)).status,400);
 assert.equal((await save({operation:'intake',candidateId,intakeStatus:'form',doNotContact:false})).status,200);
 assert.equal((await save(add)).status,400);
 assert.equal((await save({operation:'intake',candidateId,intakeStatus:'pool',doNotContact:true})).status,200);
 assert.equal((await save(add)).status,400);
 assert.equal((await save({operation:'intake',candidateId,intakeStatus:'pool',doNotContact:false})).status,200);
 assert.equal((await save({...add,members:[{id:candidateId,stage:''}]})).status,400);
 assert.equal((await save({operation:'add',campaignId,members:[{id:candidateId,stage:'hr'}]})).status,200);
 const review={operation:'review',campaignId,candidateId,stage:'language',priority:'high',outcome:'later',rating:'اجتاز',note:'Fictional interview',scores:{english:4,teaching:5}};
 assert.equal((await save(review,'hr')).status,400);
 assert.equal((await save({...review,scores:{english:7}})).status,400);
 assert.equal((await save(review)).status,200);
 assert.deepEqual(data.campaigns[0].members[0].reviews[0].scores,{english:4,teaching:5});
 assert.deepEqual(data.campaigns[0].requirements,[{category:'english',minimum:4,required:true}]);
 assert.equal((await call(path,'owner')).data.campaigns[0].members[0].reviews[0].note,'Fictional interview');
 const keep={operation:'campaign',source:'other',job:'Teacher',title:'Other campaign',branch:'a',deadline:today,criteria:''};
 assert.equal((await save(keep)).status,200);
 const otherCampaign=data.campaigns[1];
 const remove={operation:'delete-campaign',campaignId};
 assert.equal((await save({...remove,version:data.version-1})).status,400);
 assert.equal((await call(path,'other')).data.access.edit,false);
 assert.equal((await save(remove,'other')).status,403);
 assert.equal((await save(remove,'hr')).status,200);
 const remaining=(await call(path,'owner')).data;
 assert.deepEqual(remaining.campaigns,[otherCampaign]);
 assert.equal(remaining.candidates[0].id,candidateId);
 assert.equal((await save(remove)).status,400);
 assert.equal((await call('/api/state','owner')).data.recruitment,undefined);
 assert.equal((await call('/api/state','m')).data.recruitment,undefined);
},workspace=>{
 workspace.rolePermissions.HR.values.recruitmentView=true;workspace.rolePermissions.HR.values.recruitmentEdit=true;
 workspace.staffRoles.push('Recruitment viewer');
 workspace.staff.find(person=>person.id==='other').role='Recruitment viewer';
 workspace.rolePermissions['Recruitment viewer']={administrator:true,values:{recruitmentView:true}};
}));

test('recruitment normalizes Saudi phones, rejects duplicates across tabs and routes by Tamheer eligibility',async()=>fixture(async({call,read})=>{
 const route='/api/recruitment';
 const initial=(await call(route,'owner')).data;
 assert.deepEqual(initial.candidates.map(contact=>contact.phone),['966501234567','+1 202 555 0101']);
 assert.equal(read().recruitment.candidates[0].number,'966501234567');
 assert.equal(read().recruitment.candidates[0].phone,'966501234567');
 const candidate={operation:'candidate',name:'Different imported spelling',phone:'+966 50 123 4567',source:'jadarat'};
 const save=(data,body)=>call(route,'owner',{version:data.version,...body});
 assert.equal((await save(initial,candidate)).status,400);
 const crossSource=await save(initial,{operation:'import',source:'tamheer',rows:[candidate]});
 assert.equal(crossSource.status,400);
 assert.match(crossSource.data.error,/جدارات/);
 assert.equal((await save(initial,{...candidate,source:'tamheer',phone:'٠٥٠١٢٣٤٥٦٧'})).status,400);
 assert.deepEqual((await call(route,'owner')).data.candidates,initial.candidates);
 const eligible=await save(initial,{...candidate,name:'Eligible applicant',phone:'0501234568',tamheerEligible:true});
 assert.equal(eligible.status,200);
 const eligibleContact=eligible.data.candidates.at(-1);
 assert.equal(eligibleContact.source,'tamheer');
 assert.equal(eligibleContact.phone,'966501234568');
 const ineligible=await save(eligible.data,{...candidate,source:'tamheer',phone:'0501234569',tamheerEligible:false});
 assert.equal(ineligible.status,200);
 assert.equal(ineligible.data.candidates.at(-1).source,'jadarat');
 const moved=await save(ineligible.data,{operation:'intake',candidateId:'legacy-saudi',intakeStatus:'contact',doNotContact:false,tamheerEligible:true});
 assert.equal(moved.status,200);
 assert.equal(moved.data.candidates.length,4);
 assert.equal(moved.data.candidates[0].source,'tamheer');
 assert.equal(moved.data.candidates[0].id,'legacy-saudi');
 assert.equal(moved.data.candidates[0].name,'Original legacy name');
 assert.equal(moved.data.candidates[0].contactHistory.at(-1).previousSource,'jadarat');
 assert.equal((await save(moved.data,{...candidate,source:'other',phone:'0501234570',tamheerEligible:true})).status,400);
 const custom=await save(moved.data,{operation:'source',label:'الاستقطاب'});
 assert.equal(custom.status,200);
 const source=Object.keys(custom.data.sources).find(key=>custom.data.sources[key]==='الاستقطاب');
 const newContact={...candidate,name:'New applicant',phone:'٠٠٩٦٦٥٠١٢٣٤٥٧٠',source};
 const added=await save(custom.data,newContact);
 assert.equal(added.status,200);
 assert.equal(added.data.candidates.at(-1).phone,'966501234570');
 const beforeDuplicate=read().recruitment;
 const repeated=[{...newContact,phone:'0501234571'},{...newContact,phone:'+966 50 123 4571'}];
 assert.equal((await save(added.data,{operation:'import',source,rows:repeated})).status,400);
 assert.deepEqual(read().recruitment,beforeDuplicate);
 const edit={operation:'intake',candidateId:'legacy-saudi',doNotContact:false};
 assert.equal((await save(added.data,{...edit,source:'unavailable-tab'})).status,400);
 const relocated=await save(added.data,{...edit,source,contactNote:'تمت المراجعة'});
 assert.equal(relocated.status,200);
 const originals=relocated.data.candidates.filter(contact=>contact.phone==='966501234567');
 assert.equal(originals.length,1);
 assert.equal(originals[0].id,'legacy-saudi');
 assert.equal(originals[0].source,source);
 assert.equal(originals[0].contactHistory.at(-1).previousSource,'tamheer');
 assert.equal(originals[0].contactHistory.at(-1).note,'تمت المراجعة');
 const returned=await save(relocated.data,{...edit,source:'jadarat'});
 assert.equal(returned.status,200);
 assert.equal(returned.data.candidates.find(contact=>contact.id==='legacy-saudi').source,'jadarat');
},workspace=>{
 workspace.recruitment={version:2,campaigns:[],candidates:[
  {id:'legacy-saudi',name:'Original legacy name',phone:'050 123 4567',number:'501234567',source:'jadarat'},
  {id:'legacy-international',name:'International applicant',phone:'+1 202 555 0101',number:'12025550101',source:'other'},
 ]};
}));

test('contact import moves only explicitly selected matches and preserves their records',async()=>fixture(async({call,read})=>{
 const route='/api/recruitment';
 const initial=(await call(route,'owner')).data;
 const move={existingContactId:'jade',previousSource:'jadarat',phone:'050 111 2233'};
 const fresh={name:'New import',phone:'0501112240',city:'Tabuk'};
 const send=(version,rows,actor='owner')=>call(route,actor,{operation:'import',source:'tamheer',version,rows});
 assert.equal((await send(initial.version,[move],'m')).status,403);
 assert.equal((await send(initial.version,[move,{...move,existingContactId:'other'}])).status,400);
 assert.equal((await send(initial.version,[move,move])).status,400);
 assert.deepEqual((await call(route,'owner')).data.candidates,initial.candidates);
 const saved=await send(initial.version,[fresh,move]);
 assert.equal(saved.status,200);
 const stored=read().recruitment;
 const moved=stored.candidates.find(item=>item.id==='jade');
 assert.equal(moved.source,'tamheer');
 assert.equal(moved.name,'Original name');
 assert.equal(moved.contactOwnerId,'owner');
 assert.equal(moved.lastContactOn,'2026-01-01');
 assert.equal(moved.englishAssessment.value,4);
 assert.equal(moved.contactHistory.at(-1).previousSource,'jadarat');
 assert.equal(moved.contactHistory.at(-1).source,'tamheer');
 assert.equal(stored.candidates.find(item=>item.id==='other').source,'other');
 assert.equal(stored.candidates.filter(item=>item.phone==='966501112233').length,1);
 assert.equal(stored.candidates.find(item=>item.name==='New import').source,'tamheer');
 assert.equal(stored.campaigns[0].members[0].candidateId,moved.id);
 assert.equal((await send(initial.version,[move])).status,400);
 assert.equal((await send(saved.data.version,[move])).status,400);
 assert.deepEqual(read().recruitment,stored);
},(workspace,{today})=>{
 workspace.recruitment={version:1,candidates:[
  {id:'jade',name:'Original name',phone:'966501112233',source:'jadarat',contactOwnerId:'owner',
   lastContactOn:'2026-01-01',englishAssessment:{value:4,by:'Fixture',date:today},intakeStatus:'pool'},
  {id:'other',name:'Unselected contact',phone:'966501112234',source:'other'},
 ],campaigns:[{id:'campaign',deadline:today,stages:[{id:'hr'}],
  members:[{candidateId:'jade',stage:'hr',outcome:'active',reviews:[]}]}]};
}));

test('contact deletion requires edit access and preserves earlier campaign membership',async()=>fixture(async({call,read,today})=>{
 const route='/api/recruitment';
 const send=async(body,who='owner')=>{
  const {data}=await call(route,'owner');
  return call(route,who,{version:data.version,...body});
 };
 const remove=id=>({operation:'delete-contact',candidateId:id});
 assert.equal((await send(remove('retained'),'m')).status,403);
 assert.equal((await send({operation:'intake',candidateId:'retained',doNotContact:false,contactNote:'تم التواصل'})).status,200);
 assert.equal(read().recruitment.candidates[0].intakeStatus,'pool');
 assert.equal((await send(remove('retained'))).status,200);
 assert.equal(read().recruitment.candidates[0].removedFromContactsOn,today);
 assert.deepEqual(read().recruitment.campaigns[0].members.map(member=>member.candidateId),['retained']);
 assert.equal((await send({operation:'add',campaignId:'campaign',members:[{id:'retained',stage:'hr'}]})).status,400);
 assert.equal((await send(remove('unassigned'))).status,200);
 assert.deepEqual(read().recruitment.candidates.map(contact=>contact.id),['retained']);
 assert.equal((await send(remove('retained'))).status,400);
},(workspace,{today})=>{
 workspace.recruitment={version:0,candidates:[
  {id:'retained',name:'Campaign contact',phone:'966501234567',source:'jadarat',intakeStatus:'pool'},
  {id:'unassigned',name:'Unassigned contact',phone:'966501234568',source:'other'},
 ],campaigns:[{id:'campaign',deadline:today,stages:[{id:'hr'}],
  members:[{candidateId:'retained',stage:'hr',outcome:'hired',reviews:[]}]}]};
}));

test('recruitment distinguishes imported language from a verified assessment across campaigns',async()=>fixture(async({call,read,today})=>{
 const route='/api/recruitment';
 let data=(await call(route,'owner')).data;
 const save=async(body,who='owner')=>{
  const result=await call(route,who,{version:data.version,...body});
  if(result.status===200)data=result.data;
  return result;
 };
 const raw={name:'Example Candidate',phone:'0501234560',language:'متقدم',intakeStatus:'pool'};
 assert.equal((await save({operation:'import',source:'jadarat',rows:[{...raw,englishAssessment:{value:6}}]})).status,200);
 const candidateId=data.candidates[0].id;
 assert.equal(data.candidates[0].englishAssessment,undefined);
 const assessment={operation:'english-assessment',candidateId,level:4};
 assert.equal((await save(assessment,'other')).status,403);
 assert.equal((await save({...assessment,level:7})).status,400);
 assert.equal((await save(assessment,'hr')).status,200);
 assert.equal(data.candidates[0].language,raw.language);
 assert.equal(data.candidates[0].intakeStatus,'pool');
 assert.equal(data.candidates[0].englishAssessment.value,4);
 assert.equal(data.candidates[0].englishAssessment.date,today);
 assert.equal(data.candidates[0].englishAssessment.by,'hr');
 const newerVersion=data.version;
 assert.equal((await save({...assessment,version:newerVersion-1,level:6})).status,400);

 for(const title of ['First opening','Second opening']){
  assert.equal((await save({operation:'campaign',source:'other',job:'Teacher',title,branch:'a',deadline:today,criteria:''})).status,200);
  assert.equal((await save({operation:'add',campaignId:data.campaigns.at(-1).id,members:[{id:candidateId,stage:'hr'}]})).status,200);
 }
 const campaignId=data.campaigns[0].id;
 assert.equal((await save({operation:'review',campaignId,candidateId,stage:'hr',priority:'high',outcome:'active',
  rating:'',note:'',scores:{english:2}})).status,200);
 assert.equal(data.candidates[0].englishAssessment.value,2);
 assert.equal(data.campaigns[0].members[0].reviews[0].scores.english,2);
 assert.equal(data.candidates[0].englishAssessment.scale,undefined);
 const numericAssessment={...assessment,englishScale:'levels-20'};
 for(const level of [0,21,4.5])assert.equal((await save({...numericAssessment,level})).status,400);
 for(const level of [1,20]){
  assert.equal((await save({...numericAssessment,level})).status,200);
  assert.equal(data.candidates[0].englishAssessment.value,level);
  assert.equal(data.candidates[0].englishAssessment.scale,'levels-20');
 }
 const numericReview={operation:'review',campaignId,candidateId,stage:'hr',priority:'high',outcome:'active',
  rating:'',note:'',englishScale:'levels-20'};
 assert.equal((await save({...numericReview,scores:{english:17,teaching:6}})).status,400);
 assert.equal((await save({...numericReview,scores:{english:17,teaching:5}})).status,200);
 const history=data.campaigns[0].members[0].reviews;
 assert.deepEqual(history.map(review=>[review.scores.english,review.englishScale]),[[2,undefined],[17,'levels-20']]);
 assert.equal(data.candidates[0].englishAssessment.value,17);
 assert.equal(data.candidates[0].englishAssessment.scale,'levels-20');
 assert.equal((await save({operation:'delete-campaign',campaignId})).status,200);
 assert.equal(data.campaigns[0].title,'Second opening');
 assert.equal(data.candidates[0].englishAssessment.value,17);
 assert.equal(data.candidates[0].englishAssessment.scale,'levels-20');
 assert.equal(read().recruitment.candidates[0].language,raw.language);
},workspace=>{
 workspace.rolePermissions.HR.values.recruitmentView=true;
 workspace.rolePermissions.HR.values.recruitmentEdit=true;
 workspace.staffRoles.push('Recruitment viewer');
 workspace.staff.find(person=>person.id==='other').role='Recruitment viewer';
 workspace.rolePermissions['Recruitment viewer']={administrator:true,values:{recruitmentView:true}};
}));

test('recruitment sends only eligible headings to Gemini and keeps import decisions local',async()=>fixture(async({call,read})=>{
 const path='/api/recruitment/column-suggestions', before=read();
 const get=who=>call('/api/recruitment',who);
 assert.equal((await get('owner')).data.importSuggestionsAvailable,true);
 assert.equal((await get('other')).data.importSuggestionsAvailable,false);
 const headers=['رقم التواصل البديل','مقر السكن','الرقم'];
 assert.equal((await call(path,'other',{headers})).status,403);
 assert.equal((await call(path,'s',{headers})).status,401);
 assert.equal((await call(path,null,{headers})).status,401);
 for(const invalid of [
   {headers,rows:[['اسم تجريبي','0500000111']]},
   {headers:['name@example.test']},{headers:['Personal phone 0500000111']},
   {headers:['Contact email\nname@example.test']},{headers:['سارة علي']},
   {headers:['هاتف خاص','هاتف خاص']},{headers:[]},
 ]) assert.equal((await call(path,'owner',invalid)).status,400);
 const result=await call(path,'owner',{headers});
 assert.equal(result.status,200);
 assert.deepEqual(result.data,{mappings:[{index:0,field:'phone'},{index:1,field:'city'}]});
 const quota=await call(path,'owner',{headers:['Company email']});
 assert.equal(quota.status,429);
 assert.match(quota.data.error,/المطابقة يدويًا/);
 assert.deepEqual(read(),before);
},workspace=>{
 workspace.staffRoles.push('Recruitment viewer');
 workspace.staff.find(p=>p.id==='other').role='Recruitment viewer';
 workspace.rolePermissions['Recruitment viewer']={administrator:true,values:{recruitmentView:true}};
},{
 DAWAMAK_GEMINI_API_KEY:'fixture-gemini-key',
 NODE_OPTIONS:'--import=data:text/javascript,'+encodeURIComponent(String.raw`
   const originalFetch=globalThis.fetch;
   globalThis.fetch=async (url,options)=>{
     if (!String(url).startsWith('https://generativelanguage.googleapis.com/')) return originalFetch(url,options);
     const payload=JSON.parse(options.body);
     const body=JSON.parse(payload.contents[0].parts[0].text);
     if (Object.keys(body).join()!=='headers' || payload.contents.length!==1 ||
         payload.contents[0].parts.length!==1 || options.headers['x-goog-api-key']!=='fixture-gemini-key' ||
         !String(url).endsWith('/gemini-3.1-flash-lite:generateContent')) throw Error('Unexpected provider request');
     if (body.headers.join('|')==='Company email') return new Response('{}',{status:429});
     if (body.headers.join('|')!=='رقم التواصل البديل|مقر السكن|الرقم') throw Error('Unexpected data in provider request');
     const mappings=[
       {index:0,field:'phone'},{index:1,field:'city'},
       {index:2,field:'number'},{index:9,field:'name'},
       {index:2,field:'experience'},{index:2,field:'language'},
     ];
     return Response.json({candidates:[{content:{parts:[{thought:true,text:'internal'},{text:JSON.stringify({mappings})}]}}]});
   };
 `),
}));

test('HTTP previous-day buffered attendance keeps its workday, is idempotent, and retains the age and ordering limits',async()=>fixture(async({call,read,today,yesterday})=>{
 const route='/api/employee/punch';
 const midnight=Date.parse(today+'T00:00:00+03:00');
 const capturedAt=midnight-1;
 const originals=read().punches;
 const event={punchId:'db9f7c40-05b5-4aac-8eb3-b71c1fff1051',kind:'in',capturedAt,queuedStaffId:'s'};
 const send=async body=>(await call(route,'s',body)).data;
 const first=await send(event);
 assert.equal(first.receipt.status,'accepted',JSON.stringify(first));
 const row=read().punches.find(p=>p.punchId===event.punchId);
 assert.equal(row.date,yesterday);
 assert.equal(Date.parse(row.time),capturedAt);
 assert.deepEqual((await send(event)).receipt,first.receipt);
 for(const [i,time] of [capturedAt-1,Date.now()+60000,Date.now()-86460000].entries()){
   const result=await send({...event,punchId:'db9f7c40-05b5-4aac-8eb3-b71c1fff106'+i,capturedAt:time});
   assert.equal(result.receipt.status,'rejected');
 }
 assert.deepEqual(read().punches,[...originals,row]);
},workspace=>{
 workspace.workPeriods=[];workspace.staff[0].periodIds=[];workspace.staff[0].attendanceMethods={anywhere:true};
},{DAWAMAK_QUEUED_PUNCH_TEST_EMAIL:'s@example.com'}));

test('HTTP home confirmed minutes match the calendar across breaks and split periods',async()=>fixture(async({call,today})=>{
 const session=(await call('/api/employee/session','s')).data;
 const calendar=(await call('/api/employee/calendar?month='+today.slice(0,7),'s')).data;
 assert.deepEqual(session.attendanceWork,{date:today,completedMinutes:420});
 assert.equal(calendar.days.find(day=>day.date===today).workedMinutes,session.attendanceWork.completedMinutes);
},(workspace,{today})=>{
 workspace.workPeriods=[{id:'a',name:'Morning',kind:'fixed',start:'08:00',end:'14:00'},
   {id:'b',name:'Evening',kind:'fixed',start:'17:00',end:'19:00'}];
 workspace.staff[0].periodIds=['a','b'];
 workspace.punches=[['in','08:00'],['out','10:00'],['in','11:00'],['out','14:00'],['in','17:00'],['out','19:00']].map(([kind,time],i)=>({
   kind,date:today,time:today+'T'+time+':00+03:00',staffId:'s',shiftStart:Date.parse(today+'T'+(i<4?'08:00':'17:00')+':00+03:00'),
 }));
}));

test('HTTP buffered punch preserves the tap time and returns one durable receipt for concurrent retries',async()=>fixture(async({call,read,base,tokens,today})=>{
 const route='/api/employee/punch', capturedAt=Date.now()-20000;
 const punchId='ce9d6ae4-1e09-4e4b-a49c-a8475b974bd3';
 const policyRequest=token=>fetch(base+'/api/employee/session',{
   headers:{Cookie:'dawamkom_employee='+token+'; dawamkom_employee_session='+token,'X-Dawamkom-Offline-Attendance':'1'},
 }).then(response=>response.json());
 const session=await policyRequest(tokens.s);
 assert.equal(session.offlinePunchPolicy.staffId,'s');
 assert.equal(session.offlinePunchPolicy.today,today);
 assert.equal(session.offlinePunchPolicy.locations[today].anywhere,true);
 assert.equal(session.offlinePunchPolicy.punches.length,2);
 assert.equal((await policyRequest(tokens.other)).offlinePunchPolicy,undefined);
 assert.equal((await call('/api/employee/session','s')).data.offlinePunchPolicy,undefined);
 const payload={kind:'in',punchId,capturedAt};
 assert.equal((await call(route,'other',payload)).status,403);
 const [first,retry]=await Promise.all([call(route,'s',payload),call(route,'s',payload)]);
 assert.equal(first.status,200,JSON.stringify(first.data));
 assert.equal(first.data.receipt.status,'accepted',JSON.stringify(first.data));
 assert.deepEqual(retry.data.receipt,first.data.receipt);
 const matches=read().punches.filter(p=>p.punchId===punchId);
 assert.equal(matches.length,1);
 assert.equal(Date.parse(matches[0].time),capturedAt);
 assert.equal(first.data.punchTime,matches[0].time);
 assert.equal(retry.data.punchTime,matches[0].time);
 assert.ok(Date.parse(matches[0].receivedAt)>capturedAt);
 assert.ok((await policyRequest(tokens.s)).offlinePunchPolicy.punches.some(punch=>punch.punchId===punchId));
},workspace=>{
 workspace.workPeriods=[];
 workspace.staff[0].periodIds=[];
 workspace.staff[0].attendanceMethods={anywhere:true};
},{DAWAMAK_QUEUED_PUNCH_TEST_EMAIL:'s@example.com'}));

test('employee location change lists configured sites across branches and applies only after approval',async()=>fixture(async({call,read,today,tokens,base})=>{
 const type='Punch location change';
 const session=await fetch(base+'/api/employee/session',{
   headers:{Cookie:'dawamkom_employee='+tokens.s+'; dawamkom_employee_session='+tokens.s,'X-Dawamkom-Request-Sites':'1'},
 }).then(response=>response.json());
 assert.ok(session.attendanceTypes.includes(type));
 assert.deepEqual(session.availablePunchSites,[{id:'a',name:'A'},{id:'b',name:'B'},{id:'anywhere',name:'أي مكان'}]);
 assert.ok(!(await call('/api/employee/session','s')).data.attendanceTypes.includes(type));
 const payload={type,date:today,note:'Cover another site',punchSiteId:'b'};
 assert.equal((await call('/api/employee/requests','s',{...payload,punchSiteId:'unknown'})).status,400);
 assert.equal((await call('/api/employee/requests','s',{...payload,punchSiteId:'remote-b'})).status,400);
 const submitted=await call('/api/employee/requests','s',payload);
 assert.equal(submitted.status,200,JSON.stringify(submitted.data));
 const request=read().requests.find(item=>item.type===type);
 assert.equal(request.punchSiteName,'B');
 assert.equal(read().workAssignments.length,0);
 const result=await call('/api/decision','owner',{id:request.id,status:'Approved'});
 assert.equal(result.status,200,JSON.stringify(result.data));
 assert.deepEqual(read().workAssignments,[{staffId:'s',date:today,periodId:'day',punchSiteId:'b',punchAnywhere:false}]);
 assert.equal(read().staff[0].branchId,'a');
 assert.equal((await call('/api/locations/remove-geofence','owner',{id:'b'})).status,400);
 const anywhere=await call('/api/employee/requests','s',{...payload,punchSiteId:'anywhere'});
 assert.equal(anywhere.status,200,JSON.stringify(anywhere.data));
 const latest=read().requests.at(-1);
 assert.equal((await call('/api/decision','owner',{id:latest.id,status:'Approved'})).status,200);
 assert.deepEqual(read().workAssignments,[{staffId:'s',date:today,periodId:'day',punchAnywhere:true}]);
 assert.equal((await call('/api/locations/remove-geofence','owner',{id:'b',additionalId:'remote-b'})).status,200);
 assert.equal((await call('/api/locations/remove-geofence','owner',{id:'b'})).status,200);
 assert.equal((await call('/api/locations/remove-geofence','owner',{id:'a'})).status,200);
 assert.deepEqual(read().locations.map(site=>[site.id,site.latitude,site.additionalLocations?.length]),[['a',undefined,undefined],['b',undefined,0]]);
 assert.equal(read().staff[0].branchId,'a');
},workspace=>{
 Object.assign(workspace.locations[0],{latitude:28,longitude:36,radius:100});
 Object.assign(workspace.locations[1],{latitude:28.02,longitude:36.02,radius:100});
 workspace.locations[1].additionalLocations=[{id:'remote-b',name:'Annex',latitude:28.01,longitude:36.01,radius:100}];
}));

test('workspace sections keep existing boards and seed new task flows once',async()=>fixture(async({call})=>{
 const api='/api/team-boards', boardId='4afede41-ed46-4e8f-bbec-ebcd836eb609', flowId='91403273-8420-48ff-8dbd-92fc09369005';
 const ordinary=await call(api,'owner',{operation:'create',id:boardId,name:'Existing board'});
 assert.deepEqual(ordinary.data.boards[0].items,[]);
 const flow={operation:'create',id:flowId,name:'My flow'};
 for(let attempt=0;attempt<2;attempt++){
   const result=await call(api+'?space=workflow','owner',flow);
   assert.equal(result.status,200);
   assert.deepEqual(result.data.boards.map(b=>b.id),[flowId]);
   const items=result.data.boards[0].items;
   assert.equal(items.filter(i=>i.type==='section').length,4);
   assert.equal(items.filter(i=>i.type==='note').length,16);
 }
 assert.deepEqual((await call(api+'?space=boards','owner')).data.boards.map(b=>b.id),[boardId]);
 assert.equal((await call(api,'owner')).data.boards.length,2);
 assert.deepEqual((await call(api+'?space=workflow','s')).data.boards,[]);
}));

test('workspace task feed shows only personal and assigned accessible project tasks',async()=>fixture(async({call})=>{
 const feed='/api/team-boards?space=tasks', boards='/api/team-boards?space=workflow';
 const id='4afede41-ed46-4e8f-bbec-ebcd836eb609';
 const project=(await call(boards,'owner',{operation:'create',id,name:'Project alpha'})).data.boards[0];
 const stageId=project.items.find(item=>item.type==='section').id;
 await call(boards,'owner',{operation:'invite',id,memberId:'s'});
 assert.equal((await call(boards,'owner',{operation:'flow-task',id,stageId,version:0,title:'Assigned project task',
   creationKey:'19ee0547-a6d4-4a6f-9780-a277be12d6ab',description:'Project details',assigneeId:'s',priority:'',due:''})).status,200);
 const personal={operation:'create-personal',id:'91403273-8420-48ff-8dbd-92fc09369005',title:'Standalone task',due:'2026-12-07'};
 assert.equal((await call(feed,'s',personal)).status,200);
 assert.equal((await call(feed,'s',personal)).data.total,27);
 const selected=(await call(feed+'&q=task','s')).data;
 assert.deepEqual(selected.tasks.map(task=>task.kind),['personal','project']);
 assert.equal(selected.tasks[1].projectId,id);
 assert.equal((await call(feed+'&page=2','s')).data.tasks.length,2);
 assert.equal((await call(feed,'owner')).data.total,0);
 assert.equal((await call(feed,'m')).data.total,0);
 assert.equal((await call(feed,'owner',{operation:'set-personal-completed',id:personal.id,completed:true})).status,404);
 assert.equal((await call(feed,'s',{operation:'set-personal-completed',id:personal.id,completed:true})).status,200);
 assert.equal((await call(feed+'&view=completed','s')).data.tasks[0].id,personal.id);
 assert.equal((await call('/api/state','owner')).data.personalWorkspaceTasks,undefined);
 await call(boards,'owner',{operation:'access',id,memberId:'s',access:'none'});
 assert.equal((await call(feed+'&view=projects','s')).data.total,0);
},workspace=>{
 workspace.personalWorkspaceTasks=Array.from({length:25},(_,i)=>({
   id:'fixture-'+i,ownerId:'s',title:'Fictional entry '+i,description:'',due:'',completedAt:null,
 }));
}));

test('employee task list includes assigned follow-up tickets without exposing other staff tickets',async()=>fixture(async({call})=>{
 const feed='/api/team-boards?space=tasks&audience=employee';
 const ticketId='5410a497-92ab-44d4-b6e5-8f22dd585ece';
 const dueAt=new Date(Date.now()+3*86400000).toISOString();
 const dueOn=new Date(Date.parse(dueAt)+3*3600000).toISOString().slice(0,10);
 const created=await call('/api/follow-up/create','owner',{requestId:ticketId,name:'Check the training schedule',
   criteria:'Verify training slots',assigneeId:'s',branchId:'a',dueOn,dueAt,priority:'normal'});
 assert.equal(created.status,200);
 const itemId='ticket:'+ticketId;
 const session=(await call('/api/employee/session','s')).data;
 assert.ok(session.ticketWorkflowNotices.some(notice=>notice.itemId===itemId));
 const matching=(await call(feed+'&q=training','s')).data.tasks;
 assert.deepEqual(matching.map(({id,kind,stage})=>({id,kind,stage})),[{id:itemId,kind:'followup-ticket',stage:'new'}]);
 assert.ok(!(await call(feed+'&view=personal','s')).data.tasks.some(task=>task.id===itemId));
 assert.ok(!(await call(feed+'&view=projects','s')).data.tasks.some(task=>task.id===itemId));
 assert.ok(!(await call(feed,'other')).data.tasks.some(task=>task.id===itemId));
 const detail='/api/employee/follow-up/tickets?itemId='+encodeURIComponent(itemId);
 assert.equal((await call(detail,'s')).status,200);
 assert.equal((await call(detail,'other')).status,404);
}));

test('assigned workspace tasks support review, postponement, scoped mentions and attachments',async()=>fixture(async({call,base,tokens})=>{
 const feed='/api/team-boards?space=tasks', id='19ee0547-a6d4-4a6f-9780-a277be12d6ab';
 const itemId='ticket:'+id, details=feed+'&taskId='+itemId;
 const read=async who=>(await call(details,who)).data;
 const create={operation:'create-personal',id,title:'Review training records',assigneeId:'s'};
 assert.equal((await call(feed+'&directory=assignees','m')).data.people.some(person=>person.id==='s'),true);
 assert.equal((await call(feed,'s',{...create,assigneeId:'m'})).status,403);
 assert.equal((await call(feed,'m',{...create,assigneeId:'other'})).status,403);
 assert.equal((await call(feed,'m',create)).status,200);
 assert.equal((await call(feed,'m',create)).data.total,1);
 assert.equal((await call(feed,'s')).data.tasks[0].id,itemId);
 assert.equal((await call(details,'other')).status,404);
 const session=(await call('/api/employee/session','s')).data;
 assert.ok(session.assignedTasks.some(task=>task.id===itemId&&task.workspaceTask));
 assert.deepEqual((await read('s')).workflowActions,['ticket-receive']);
 const action=async(who,operation,fields={})=>call(feed,who,{operation,itemId,expectedVersion:(await read(who)).version,...fields});
 assert.equal((await action('s','ticket-receive')).status,200);
 const later=new Date(Date.now()+3*86400000).toISOString();
 assert.equal((await action('s','ticket-request-extension',{note:'Need a supplier response',dueAt:later})).status,200);
 assert.equal((await read('m')).ticketWorkflow.extension.reason,'Need a supplier response');
 assert.equal((await action('m','ticket-approve-extension',{note:'Approved'})).status,200);
 const comment={operation:'comment',itemId,expectedVersion:(await read('s')).version,text:'Can you check the schedule?',
   messageId:'91403273-8420-48ff-8dbd-92fc09369005',mentionIds:['g']};
 assert.equal((await call(details,'g')).status,404);
 assert.equal((await call(feed,'s',{...comment,mentionIds:['other']})).status,400);
 assert.equal((await call(feed,'s',comment)).status,200);
 assert.equal((await call(feed,'s',comment)).status,200);
 assert.equal((await read('g')).comments.length,1);
 assert.equal((await read('g')).ticketWorkflow,undefined);
 assert.equal((await read('g')).chatOnly,true);
 assert.equal((await read('g')).canInvite,false);
 assert.equal((await action('g','ticket-submit',{note:'Unavailable to chat participants'})).status,400);
 const file=Buffer.from('%PDF-1.4\nFictional test attachment');
 const attachment={name:'schedule.pdf',mime:'application/pdf',data:file.toString('base64')};
 const replyId='81403273-8420-48ff-8dbd-92fc09369005';
 assert.equal((await action('g','comment',{messageId:replyId,attachments:[{...attachment,mime:'text/html'}]})).status,400);
 const reply=await action('g','comment',{messageId:replyId,attachments:[attachment]});
 assert.equal(reply.status,200);
 const posted=(await read('s')).comments.at(-1);
 assert.deepEqual(posted.attachments,[{name:attachment.name,mime:attachment.mime}]);
 const fileUrl=base+details+'&commentId='+encodeURIComponent(posted.id)+'&file=0';
 const download=who=>fetch(fileUrl,{headers:{Cookie:`dawamkom_employee=${tokens[who]}; dawamkom_employee_session=${tokens[who]}`}});
 assert.equal((await download('other')).status,404);
 const response=await download('s');
 assert.match(response.headers.get('content-disposition'),/^attachment;/);
 assert.deepEqual(Buffer.from(await response.arrayBuffer()),file);
 const guestSession=(await call('/api/employee/session','g')).data;
 assert.ok(guestSession.followUpCommentAlerts.some(alert=>alert.itemId===itemId&&alert.mentioned));
 assert.equal((await action('s','ticket-submit',{note:'Training schedule attached in the workspace.'})).status,200);
 assert.equal((await read('m')).ticketWorkflow.submission.reviewer,'m');
 assert.equal((await action('m','ticket-approve')).status,200);
 assert.equal((await read('s')).ticketWorkflow.stage,'completed');
 assert.equal((await read('s')).canReply,false);
 assert.equal((await call(feed+'&view=completed','s')).data.tasks[0].id,itemId);
},workspace=>{
 const original=workspace.staff.find(person=>person.id==='s');
 const hash=createHash('sha256').update('f'.repeat(64)).digest('hex');
 workspace.staff.push({...original,id:'g',name:'Guest',email:'guest@example.test',account:{...original.account,browser:hash,sessionHash:hash}});
}));

test('task flows persist stage and task fields with project access, conflict and retry checks',async()=>fixture(async({call})=>{
 const api='/api/team-boards?space=workflow',id='4afede41-ed46-4e8f-bbec-ebcd836eb609';
 const mutate=(who,data)=>call(api,who,{id,...data});
 const created=await mutate('owner',{operation:'create',name:'Project'});
 const project=created.data.boards[0], [first,second]=project.items.filter(i=>i.type==='section');
 const create={operation:'flow-task',creationKey:'19ee0547-a6d4-4a6f-9780-a277be12d6ab',version:0,
   stageId:first.id,title:'Review handover',description:'Check the schedule',assigneeId:'s',priority:'high',due:'2026-12-14'};
 assert.equal((await mutate('owner',create)).status,400);
 assert.equal((await mutate('owner',{operation:'invite',memberId:'s'})).status,200);
 assert.equal((await mutate('s',create)).status,403);
 assert.equal((await mutate('owner',{...create,due:'2026-02-31'})).status,400);
 const stored=await mutate('owner',create);
 assert.equal(stored.status,200);
 const task=stored.data.boards[0].items.at(-1);
 assert.equal(task.flowTask.assigneeId,'s');
 assert.equal((await mutate('owner',create)).data.boards[0].version,1);
 const move={...create,taskId:task.id,stageId:second.id};
 assert.equal((await mutate('owner',move)).status,409);
 assert.equal((await mutate('owner',{operation:'access',memberId:'s',access:'edit'})).status,200);
 assert.equal((await mutate('s',{...move,version:1})).status,200);
 const saved=(await call(api,'owner')).data.boards[0].items.at(-1);
 assert.equal(saved.sectionId,second.id);
 assert.equal(saved.flowTask.due,create.due);
 assert.equal(saved.flowTask.description,create.description);
 assert.equal((await mutate('owner',{operation:'save',version:2,items:[]})).status,400);
}));

test('task flow schedules validate dates and dependencies and survive legacy edits',async()=>fixture(async({call,base})=>{
 const api='/api/team-boards?space=workflow',id='4afede41-ed46-4e8f-bbec-ebcd836eb609';
 const mutate=data=>call(api,'owner',{id,...data});
 const project=(await mutate({operation:'create',name:'Schedule'})).data.boards[0];
 const [first,second]=project.items.filter(item=>item.type==='section');
 const item={operation:'flow-task',stageId:first.id,title:'Prepare release',description:'',assigneeId:'',priority:'',due:'2026-12-14'};
 const firstTask=(await mutate({...item,version:0,creationKey:'19ee0547-a6d4-4a6f-9780-a277be12d6ab'})).data.boards[0].items.at(-1);
 const planned={...item,version:1,creationKey:'15ee0547-a6d4-4a6f-9780-a277be12d6ab',title:'Roll out release',
   start:'2026-12-11',predecessorId:firstTask.id};
 for(const invalid of [{start:'2026-12-15'},{start:'2026-02-31'},{predecessorId:second.id},{predecessorId:9999}])
   assert.equal((await mutate({...planned,...invalid})).status,400);
 const secondTask=(await mutate(planned)).data.boards[0].items.at(-1);
 assert.equal(secondTask.flowTask.start,planned.start);
 assert.equal(secondTask.flowTask.predecessorId,firstTask.id);
 assert.equal((await mutate({...item,version:2,taskId:firstTask.id,predecessorId:secondTask.id})).status,400);
 assert.equal((await mutate({...item,version:2,taskId:firstTask.id,predecessorId:firstTask.id})).status,400);
 assert.equal((await mutate({...item,version:2,taskId:secondTask.id,stageId:second.id})).status,200);
 const moved=(await call(api,'owner')).data.boards[0].items.at(-1);
 assert.equal(moved.sectionId,second.id);
 assert.equal(moved.flowTask.start,planned.start);
 assert.equal(moved.flowTask.predecessorId,firstTask.id);
 const cleared=(await mutate({...item,version:3,taskId:secondTask.id,start:'',predecessorId:null})).data.boards[0].items.at(-1);
 assert.equal(cleared.flowTask.start,undefined);
 assert.equal(cleared.flowTask.predecessorId,undefined);
 const module=await fetch(new URL('/task-flow-schedule.js',base));
 assert.equal(module.status,200);
 assert.match(module.headers.get('content-type'),/javascript/);
}));

test('team board arrows retain edge bindings, survive legacy edits and cannot point outside the board',async()=>fixture(async({call})=>{
 const route='/api/team-boards',id='4afede41-ed46-4e8f-bbec-ebcd836eb609';
 await call(route,'owner',{operation:'create',id,name:'روابط'});
 const a={id:1,type:'note',x:17,y:34},b={id:2,type:'table',x:238,y:119};
 const links=[{from:'e',target:2,to:'w'},{from:'n',target:2,to:'n'}];
 const save=(version,items)=>call(route,'owner',{operation:'save',id,version,items});
 assert.equal((await save(0,[{...a,links},b])).status,200);
 assert.deepEqual((await call(route,'owner')).data.boards[0].items[0].links,links);
 for(const link of [{from:'q',target:2,to:'w'},{from:'n',target:7,to:'w'},{from:'n',target:1,to:'s'}])
  assert.equal((await save(1,[{...a,links:[link]},b])).status,400);
 assert.deepEqual((await save(1,[a,b])).data.boards[0].items[0].links,links);
 assert.equal((await save(2,[a])).data.boards[0].items[0].links,undefined);
}));

test('board departure saves can be retried after reload without overwriting a collaborator or bypassing access',async()=>fixture(async({call})=>{
 const route='/api/team-boards',id='89deb0fe-8293-445a-96c8-ae54c91611e6';
 await call(route,'owner',{operation:'create',id,name:'حفظ التغييرات'});
 await call(route,'owner',{operation:'mention',id,memberId:'s',noticeId:id});
 const note={id:1,type:'note',text:'before leaving',x:17,y:34};
 const write={operation:'save',id,version:0,editingVersion:1,saveId:id,items:[note]};
 const first=(await call(route,'owner',write)).data.boards[0];
 assert.equal(first.version,1);assert.equal(first.lastSaveId,id);
 assert.equal((await call(route,'owner',write)).data.boards[0].version,1);
 assert.equal((await call(route,'s')).data.boards[0].lastSaveId,undefined);
 assert.equal((await call(route,'s',write)).status,403);
 await call(route,'owner',{operation:'access',id,memberId:'s',access:'edit'});
 assert.equal((await call(route,'s',write)).status,409);
 const changed=await call(route,'s',{...write,version:1,saveId:'4afede41-ed46-4e8f-bbec-ebcd836eb609',items:[{...note,text:'colleague edit'}]});
 assert.equal(changed.status,200);
 assert.equal((await call(route,'owner',write)).status,409);
 assert.equal((await call(route,'owner')).data.boards[0].items[0].text,'colleague edit');
}));

test('board editor keeps shape, connector and group properties through saves and clears them on undo',async()=>fixture(async({call})=>{
 const route='/api/team-boards',id='184cede0-294c-4a5a-8afc-aafcca3adc23';
 await call(route,'owner',{operation:'create',id,name:'مخطط'});
 const item={id:1,type:'shape',shape:'database',x:17,y:17};
 const second={id:2,type:'note',x:170,y:17};
 const editable={...item,layer:1,groupId:id,flipX:true,locked:true,links:[{from:'e',to:'w',target:2,kind:'curve'}]};
 const save=(version,items,opts={editingVersion:1})=>call(route,'owner',{operation:'save',id,version,items,...opts});
 assert.equal((await save(0,[editable,second])).status,200);
 const legacy=await save(1,[item,second],{});
 assert.deepEqual(legacy.data.boards[0].items[0],editable);
 for(const invalid of [{shape:'unknown'},{locked:7},{layer:200},{groupId:12},{links:[{from:'e',to:'w',target:2,kind:'unexpected'}]}])
  assert.equal((await save(2,[{...editable,...invalid},second])).status,400);
 const undo=await save(2,[item,second]);
 assert.deepEqual(undo.data.boards[0].items[0],item);
}));

test('team board mentions reach each recipient and open the board with current permissions',async()=>fixture(async({call,base,tokens})=>{
 const route='/api/team-boards',id='71403273-8420-48ff-8dbd-92fc09369005';
 await call(route,'owner',{operation:'create',id,name:'خطة العمل'});
 const mention=(sender,memberId,noticeId)=>call(route,sender,{operation:'mention',id,memberId,noticeId});
 const first='ed45dfce-592c-4f12-a293-d8ea39d10812',second='ad45dfce-592c-4f12-a293-d8ea39d10812';
 const notices=async()=> (await call('/api/employee/session','s')).data.teamBoardInvites;
 assert.equal((await mention('owner','s',first)).status,200);
 const original=await notices();
 assert.equal(original.length,1);assert.equal(original[0].noticeId,first);
 assert.equal((await mention('owner','s',first)).status,200);
 assert.deepEqual(await notices(),original);
 const both=await fetch(base+route+'?audience=employee',{headers:{Cookie:'dawamkom_company='+tokens.owner+'; dawamkom_employee='+tokens.s+'; dawamkom_employee_session='+tokens.s}});
 const shared=await both.json();assert.equal(shared.actor.id,'s');assert.equal(shared.boards[0].access,'view');
 assert.equal((await mention('s','other',second)).status,403);
 await call(route,'owner',{operation:'access',id,memberId:'s',access:'edit'});
 assert.equal((await mention('owner','s',second)).data.boards[0].members[0].access,'edit');
 assert.equal((await notices())[0].noticeId,second);
 assert.equal((await mention('s','account-owner',first)).status,200);
 assert.equal((await call('/api/requests','owner')).data.teamBoardInvites[0].noticeId,first);
 assert.deepEqual((await call('/api/employee/session','other')).data.teamBoardInvites,[]);
 const stamps=['good','heart','bad','star','question'].map((stamp,i)=>({id:i+1,type:'stamp',stamp,x:17*i,y:34}));
 assert.deepEqual((await call(route,'s',{operation:'save',id,version:0,items:stamps})).data.boards[0].items.map(i=>i.stamp),stamps.map(i=>i.stamp));
 assert.equal((await call(route,'s',{operation:'save',id,version:1,items:[{...stamps[0],stamp:'other'}]})).status,400);
 await call(route,'owner',{operation:'remove-member',id,memberId:'s'});
 assert.deepEqual(await notices(),[]);assert.deepEqual((await call(route,'s')).data.boards,[]);
}));

test('team board stores sticker choices and editable template sections with their notes',async()=>fixture(async({call})=>{
 const route='/api/team-boards',id='98240acc-294c-4a5a-8afc-aafcca3adc23';
 await call(route,'owner',{operation:'create',id,name:'لوحة التخطيط'});
 const section={id:1,type:'section',x:34,y:51,width:340,height:289,text:'عصف ذهني'};
 const note={id:2,type:'note',x:51,y:102,width:153,height:102,paper:'#ffedaa',text:'فكرة الفريق',sectionId:1};
 const sticker={id:3,type:'sticker',sticker:'rocket',x:85,y:119,width:68,height:68};
 const save=(version,items)=>call(route,'owner',{operation:'save',id,version,items});
 assert.equal((await save(0,[section,note,sticker])).status,200);
 const items=(await call(route,'owner')).data.boards[0].items;
 assert.equal(items[1].sectionId,section.id);assert.equal(items[2].sticker,'rocket');
 for(const invalid of ['unknown','constructor',null]){
  assert.equal((await save(1,[{...sticker,sticker:invalid}])).status,400);
 }
 assert.equal((await save(1,[{...note,sectionId:undefined,sticker:'rocket'}])).status,400);
 assert.equal((await save(1,[section,{...note,text:'اقتراح جديد'},sticker])).status,200);
}));

test('board sections keep every component, nested templates and tall written content',async()=>fixture(async({call})=>{
 const {boardTemplates,libraryLayout,captureTemplate,instantiateTemplate}=await import('../public/board-library.js');
 const route='/api/team-boards',id='b2bd8588-631b-4baa-8702-5196fe22bccb';
 await call(route,'owner',{operation:'create',id,name:'Sections'});
 const scrum=boardTemplates.find(entry=>entry.id==='scrum');
 for(const rtl of [false,true]){
  const {items}=libraryLayout(scrum,17,rtl);
  const stages=items.filter(i=>i.type==='section');
  assert.equal(stages.length,4);
  assert.equal(stages[0].x>stages[3].x,rtl);
  for(const stage of stages)assert.equal(items.filter(i=>i.sectionId===stage.id).length,4);
 }
 const items=[
  {type:'note',id:3,sectionId:2,x:34,y:102,height:4000,text:'a'},
  {type:'section',id:2,sectionId:1,x:17,y:51,height:4165},
  {type:'section',id:1,x:0,y:0,height:4250},
  {type:'table',id:4,sectionId:1,x:85,y:119,cells:[['one\ntwo']]},
  {type:'comment',id:5,sectionId:2,x:51,y:102,text:'comment'},
  {type:'stamp',id:6,sectionId:2,x:170,y:153,stamp:'heart'},
  {type:'sticker',id:7,sectionId:2,x:204,y:153,sticker:'target'},
 ];
 const save=(version,items)=>call(route,'owner',{operation:'save',id,version,items});
 assert.equal((await save(0,items)).status,200);
 const restored=(await call(route,'owner')).data.boards[0].items;
 let sequence=100;
 const copies=instantiateTemplate(captureTemplate(restored,[1]),{x:17,y:17},()=>++sequence);
 assert.equal(copies.length,7);
 assert.equal(copies[0].sectionId,copies[1].id);
 assert.equal(copies[1].sectionId,copies[2].id);
 assert.equal(copies[3].sectionId,copies[2].id);
 assert.equal(copies[0].height,4000);
 assert.equal((await save(1,items.map(i=>i.id===1?{...i,sectionId:2}:i))).status,400);
 assert.equal((await save(1,items.map(i=>i.id===4?{...i,sectionId:6}:i))).status,400);
}));

test('board section fills persist on reopen and in named templates, and clearing them restores transparency',async()=>fixture(async({call})=>{
 const route='/api/team-boards', id=crypto.randomUUID(), templateId=crypto.randomUUID();
 await call(route,'owner',{operation:'create',id,name:'Section colors'});
 const section={id:1,type:'section',x:0,y:0,text:'Ideas'};
 const note={id:2,type:'note',sectionId:1,x:17,y:51,text:'Next steps',paper:'#ffedaa'};
 const custom={...section,id:3,x:170,paper:'#a1B2c3'};
 const write=(version,first)=>call(route,'owner',{operation:'save',id,version,editingVersion:1,items:[first,note,custom]});
 const readItems=async()=> (await call(route,'owner')).data.boards.find(board=>board.id===id).items;
 assert.equal((await write(0,section)).status,200);
 assert.deepEqual(await readItems(),[section,note,custom]);
 const tinted={...section,paper:'#e3d5ff'};
 assert.equal((await write(1,tinted)).status,200);
 assert.deepEqual(await readItems(),[tinted,note,custom]);
 for(const paper of ['#fff','#ffcce233','transparent',['#ffedaa'],null])
   assert.equal((await write(2,{...section,paper})).status,400);
 assert.deepEqual(await readItems(),[tinted,note,custom]);
 const saveTemplate=await call(route,'owner',{operation:'save-template',id,version:2,name:'Tinted sections',templateId,itemIds:[1,3]});
 assert.equal(saveTemplate.status,200,JSON.stringify(saveTemplate.data));
 assert.equal((await write(2,section)).status,200);
 assert.deepEqual(await readItems(),[section,note,custom]);
 const library=(await call(route+'?library=templates','owner')).data.templates;
 assert.deepEqual(library.find(t=>t.id===templateId).items,[tinted,note,custom]);
}));

test('named board templates privately capture the exact saved selection and survive changes to its board',async()=>fixture(async({call})=>{
 const route='/api/team-boards',id='56f88510-b0d2-477f-bcb1-c335bf38bd11';
 const templateId='69aa868d-eed1-4d4c-b263-15218e5c8ede';
 await call(route,'owner',{operation:'create',id,name:'Source'});
 const items=[
  {id:1,type:'section',x:17,y:34,text:'قسم'},
  {id:2,type:'note',x:34,y:85,sectionId:1,text:'ملاحظة',links:[{target:3,from:'e',to:'w'},{target:4,from:'s',to:'n'}]},
  {id:3,type:'table',x:204,y:85,cells:[['A','B']]},
  {id:4,type:'comment',x:408,y:153,text:'خارج القالب'},
 ];
 await call(route,'owner',{operation:'save',id,version:0,items});
 const create={operation:'save-template',id,templateId,name:'اجتماع أسبوعي',version:1,itemIds:[1,3]};
 const library=who=>call(route+'?library=templates',who);
 await call(route,'owner',{operation:'invite',id,memberId:'s'});
 assert.equal((await call(route,'s',create)).status,403);
 assert.equal((await call(route,'owner',{...create,itemIds:[99]})).status,400);
 assert.equal((await call(route,'owner',{...create,version:0})).status,409);
 assert.equal((await call(route,'owner',create)).status,200);
 assert.equal((await call(route,'owner',create)).status,200);
 assert.deepEqual((await library('s')).data.templates,[]);
 assert.equal((await call('/api/state','owner')).data.teamBoardTemplates,undefined);
 await call(route,'owner',{operation:'delete',id});
 const templates=(await library('owner')).data.templates;
 assert.equal(templates.length,1);assert.equal(templates[0].name,create.name);
 const captured=templates[0].items;
 assert.deepEqual(captured.map(i=>i.id),[1,2,3]);
 assert.equal(captured[0].x,0);assert.equal(captured[0].y,0);assert.equal(captured[1].sectionId,1);
 assert.deepEqual(captured[1].links,[items[1].links[0]]);
 assert.deepEqual(captured[2].cells,[['A','B']]);
}));

test('HTTP team boards persist edits, share with a mentioned employee, and isolate other accounts',async()=>fixture(async({call,read,base,tokens})=>{
 const route='/api/team-boards',id='79d47bc0-a139-4c2e-8095-a7fae53b5c50';
 assert.equal((await call(route)).status,401);
 assert.equal((await call(route,'owner',{operation:'create',id,name:'لوحة الاختبار'})).status,200);
 assert.deepEqual((await call(route,'s')).data.boards,[]);
 const items=[{id:1,type:'note',x:20,y:40,text:'ملاحظة محفوظة',paper:'#ffedaa'}];
 assert.equal((await call(route,'owner',{operation:'save',id,version:0,items})).status,200);
 assert.equal((await call(route,'other',{operation:'save',id,version:1,items:[]})).status,404);
 const invited=await call(route,'owner',{operation:'invite',id,memberId:'s'});
 assert.equal(invited.status,200);
 assert.deepEqual(invited.data.boards[0].members,[{id:'s',name:'s',access:'view'}]);
 const shared=(await call(route,'s')).data.boards[0];
 assert.equal(shared.id,id);
 assert.equal(shared.invitedBy.id,'account-owner');
 assert.equal(shared.items[0].text,items[0].text);
 assert.equal((await call(route,'s',{operation:'invite',id,memberId:'other'})).status,403);
 assert.deepEqual((await call(route,'other')).data.boards,[]);
 assert.equal((await call('/api/state','owner')).data.teamBoards,undefined);
 assert.equal((await call('/api/employee/session','s')).data.teamBoardInvites[0].id,id);
 assert.equal(shared.access,'view');
 assert.equal((await call(route,'s',{operation:'save',id,version:1,items:[]})).status,403);
 assert.equal((await call(route,'s',{operation:'access',id,memberId:'s',access:'edit'})).status,403);
 const grant=access=>call(route,'owner',{operation:'access',id,memberId:'s',access});
 assert.equal((await grant('edit')).status,200);
 assert.equal((await call(route,'s',{operation:'save',id,version:1,items:[]})).status,200);
 assert.equal((await call(route,'owner',{operation:'save',id,version:1,items})).status,409);
 assert.equal((await grant('view')).status,200);
 assert.equal((await call(route,'s',{operation:'save',id,version:2,items:[]})).status,403);
 assert.equal((await grant('none')).status,200);
 assert.deepEqual((await call(route,'s')).data.boards,[]);
 assert.deepEqual((await call('/api/employee/session','s')).data.teamBoardInvites,[]);
 assert.equal((await call(route,'s',{operation:'save',id,version:2,items:[]})).status,404);
 assert.equal((await call(route,'owner',{operation:'invite',id,memberId:'s'})).data.boards[0].members[0].access,'view');
 assert.deepEqual(read().teamBoards[0].items,[]);
 const page=await fetch(base+'/team-boards',{headers:{Cookie:'dawamkom_company='+tokens.owner}});
 assert.equal(page.status,200);
 const entry=(await page.text()).match(/src="([^"]*\/workspaces\.js[^"]*)"/)?.[1];
 assert.ok(entry);
 const module=await fetch(new URL(entry,base));
 assert.equal(module.status,200);
 assert.match(await module.text(),/import\('\.\/team-boards\.js/);
}));

test('each attendance surface keeps original shift ownership after changes and across workdays', async()=>fixture(async({call,read,yesterday,today})=>{
  const state=read(), raw=JSON.stringify(state.punches);
  const calendar=(await call('/api/employee/calendar?month='+yesterday.slice(0,7),'s')).data.days.find(d=>d.date===yesterday);
  const team=(await call('/api/employee/team-attendance?date='+yesterday,'m')).data;
  for (const [id,status,minutes] of [['s','Incomplete record',480],['m','Incomplete record',0],['hr','Present',489]]) {
    const person=state.staff.find(p=>p.id===id);
    const monthly=monthlyEmployeeSummary(state,person,yesterday.slice(0,7),Date.now(),{first:yesterday,last:yesterday});
    assert.equal(attendanceState(state,person,yesterday),status);
    assert.equal(team.statusByStaff[id],status);
    assert.equal(team.workedMinutesByStaff[id]??0,minutes);
    assert.equal(monthly.workedMinutes,minutes);
    assert.equal(monthly.incompleteDates.includes(yesterday),status==='Incomplete record');
  }
  assert.equal(calendar.status,'issue');
  assert.equal(calendar.workedMinutes,480);
  assert.equal(calendar.punches.length,3);
  assert.deepEqual(calendar.missingPunchKinds,['out']);
  assert.deepEqual((await call('/api/employee/team-attendance?date='+today,'m')).data.punches.filter(p=>p.staffId==='m').map(p=>p.kind),['out','in']);
  assert.equal(JSON.stringify(read().punches),raw);
},(w,{today,yesterday})=>{
  const at=(d,t)=>Date.parse(d+'T'+t+':00+03:00');
  const row=(staffId,date,kind,time,start)=>({staffId,date,kind,time:new Date(at(date,time)).toISOString(),shiftStart:start?at(date,start):null});
  w.workPeriods.push({id:'noon',start:'12:00',end:'20:00',arrival:{before:0,after:30}});
  w.staff.find(p=>p.id==='hr').periodIds=['noon'];
  w.punches=[row('s',yesterday,'in','09:00','09:00'),row('s',yesterday,'in','14:01','14:00'),row('s',yesterday,'out','17:00','09:00'),
    row('m',yesterday,'in','14:00','14:00'),row('m',today,'in','10:02','10:00'),row('m',today,'out','13:01','10:00'),
    row('hr',yesterday,'in','11:51',null),row('hr',yesterday,'out','20:00','12:00')];
}));

test('mobile correction approvals finish without a connected client and replay exactly one decision',async()=>{
 await fixture(async({call,read})=>{
   const endpoint='/api/employee/correction-approval';
   const intent=(id,actor='m',stage=0)=>({id,actor,stage,key:crypto.randomUUID(),operation:'enqueue'});
   const correction=intent('mobile-correction'), canceled=intent('cancel-correction');
   const submit=(data,actor=data.actor)=>call(endpoint,actor,data);
   assert.equal((await submit(correction,'s')).status,403);
   assert.equal((await submit({...correction,actor:'other'},'other')).status,403);
   assert.equal((await submit({...correction,stage:1})).status,409);
   assert.equal((await submit(canceled)).data.state,'queued');
   assert.equal((await submit({...canceled,operation:'undo'})).data.state,'undone');
   assert.equal((await submit(canceled)).data.state,'undone');
   const [first,retry]=await Promise.all([submit(correction),submit(correction)]);
   assert.equal(first.data.state,'queued');
   assert.equal(retry.data.runAt,first.data.runAt);
   assert.equal(read().pendingApprovals.length,1);
   // Simulate leaving the app: only inspect the committed fixture file, without contacting the server.
   const until=Date.now()+15000;
   while(read().pendingApprovals.length && Date.now()<until) await new Promise(resolve=>setTimeout(resolve,200));
   const state=read();
   assert.equal(state.requests.find(q=>q.id===correction.id).status,'Approved');
   assert.equal(state.requests.find(q=>q.id===canceled.id).status,'Pending');
   assert.equal(state.punches.filter(p=>p.correctionRequestId===correction.id).length,1);
   assert.equal((await submit(correction)).data.state,'approved');
   assert.equal((await submit({...correction,operation:'undo'})).data.state,'approved');
   assert.equal(read().punches.filter(p=>p.correctionRequestId===correction.id).length,1);
   const multi=intent('multi-stage');
   assert.equal((await submit(multi)).data.state,'queued');
   const end=Date.now()+15000;
   while(read().pendingApprovals.length && Date.now()<end) await new Promise(resolve=>setTimeout(resolve,200));
   assert.equal((await submit(multi)).data.state,'forwarded');
   assert.equal((await submit({...multi,key:crypto.randomUUID()})).status,409);
   assert.equal(read().requests.find(q=>q.id===multi.id).approvalIndex,1);
 },(workspace,{today,yesterday})=>{
   workspace.punches=[];
   for (const id of ['mobile-correction','cancel-correction','multi-stage'])
     workspace.requests.push({id,staffId:'s',type:'Missed punch',date:yesterday,proposedIn:'09:00',
       submittedOn:today,submittedAt:new Date().toISOString(),status:'Pending',
       ...(id==='multi-stage'?{approvalIndex:0,approvalSteps:['m','hr']}: {})});
 });
});

test('mobile review decision persists intent, reversible offline undo and a single regular decision',async()=>fixture(async({call,read})=>{
 const endpoint='/api/employee/review-decision';
 const post=(data,actor=data.actor)=>call(endpoint,actor,data);
 const make=id=>({id,key:crypto.randomUUID(),actor:'m',stage:0,operation:'enqueue',browser:false,status:'Declined',rejectionNote:'Fixture reason'});
 const a=make('regular-review'),cancel=make('undo-review'),raced=make('race-review');
 assert.equal((await post(a,'s')).status,403);
 assert.equal((await post({...a,actor:'other'})).status,403);
 assert.equal((await post({...a,actor:'s'})).status,403);
 assert.equal((await post({...a,status:'Cancelled'})).status,400);
 assert.equal((await post({...a,stage:1})).status,409);
 assert.equal((await post({...a,id:'unknown'})).status,409);
 assert.equal((await post({...raced,operation:'undo'})).data.state,'undone');
 assert.equal((await post(raced)).data.state,'undone');
 assert.equal((await post({...raced,id:'regular-review'})).status,409);
 assert.equal((await post(cancel)).data.state,'queued');
 const late={...cancel,key:crypto.randomUUID()};
 assert.equal((await post({...late,operation:'undo'})).data.state,'undone');
 assert.equal((await post({...cancel,operation:'undo'})).data.state,'undone');
 assert.equal((await post(late)).data.state,'undone');
 const [first,replay]=await Promise.all([post(a),post(a)]);
 assert.equal(first.data.state,'queued',JSON.stringify(first.data));
 assert.equal(replay.data.runAt,first.data.runAt);
 assert.equal((await post({...a,status:'Approved'})).status,409);
 assert.equal((await post({...a,rejectionNote:'changed'})).status,409);
 assert.equal((await post({...a,key:crypto.randomUUID()})).status,409);
 assert.equal((await call('/api/employee/correction-approval','m',{...a,operation:'undo'})).status,409);
 assert.equal(read().pendingApprovals.length,1);
 const until=Date.now()+15000;
 while(read().pendingApprovals.length && Date.now()<until)await new Promise(r=>setTimeout(r,150));
 const q=read().requests.find(row=>row.id===a.id);
 assert.equal(q.status,'Declined');
 assert.equal(q.rejectionNote,'Fixture reason');
 assert.equal(q.approvalHistory.length,1);
 assert.equal((await post({...a,operation:'status'})).data.state,'declined');
 assert.equal((await post(a)).data.state,'declined');
 assert.equal(read().requests.find(row=>row.id===raced.id).status,'Pending');
 assert.equal(read().requests.find(row=>row.id===cancel.id).status,'Pending');
},(w,{today})=>{
 for(const id of ['regular-review','undo-review','race-review'])
   w.requests.push({id,staffId:'s',type:'Attendance excuse',date:today,submittedOn:today,status:'Pending',approvalSteps:['m'],approvalIndex:0});
}));

test('mobile review decision rechecks current browser approver, commits only final step and preserves rejection history',async()=>fixture(async({call,read})=>{
 const path='/api/employee/review-decision',id='browser-fixture',post=(data,actor=data.actor)=>call(path,actor,data);
 const intent=(actor,stage,status)=>({id,actor,stage,status,key:crypto.randomUUID(),browser:true,staffId:'s',operation:'enqueue'});
 const first=intent('m',0,'Approved');
 assert.equal((await post({...first,actor:'other'})).status,403);
 assert.equal((await post({...first,actor:'hr'})).status,403);
 assert.equal((await post({...first,staffId:'else'})).status,409);
 assert.equal((await post({...first,stage:1})).status,409);
 assert.equal((await post(first)).data.state,'queued');
 async function finish(){const until=Date.now()+15000;while(read().pendingApprovals.length && Date.now()<until)await new Promise(r=>setTimeout(r,150));}
 await finish();
 assert.equal((await post({...first,operation:'status'})).data.state,'forwarded');
 const account=read().staff.find(p=>p.id==='s').account;
 assert.equal(account.pendingApprovalIndex,1);
 assert.equal(account.pendingBrowser,'fixture-new');
 assert.notEqual(account.browser,'fixture-new');
 const last={...intent('hr',1,'Declined'),rejectionNote:'Ticket declined'};
 assert.equal((await post(last)).data.state,'queued');
 await finish();
 assert.equal((await post(last)).data.state,'declined');
 const state=read(),staff=state.staff.find(p=>p.id==='s');
 assert.equal(staff.account.pendingBrowser,undefined);
 assert.equal(staff.account.browser,account.browser);
 assert.equal(state.browserRequestHistory.length,1);
 assert.equal(state.browserRequestHistory[0].rejectionNote,'Ticket declined');
 assert.equal(state.browserRequestHistory[0].approvalHistory.length,2);
},(w,{today})=>{
 const subject=w.staff.find(p=>p.id==='s').account;
 Object.assign(subject,{pendingBrowser:'fixture-new',requestedAt:'browser-fixture',requestedOn:today,pendingApprovalSteps:['m','hr'],pendingApprovalIndex:0});
}));

test('mobile review decision reevaluates revoked approval permissions before execution',async()=>fixture(async({call,read})=>{
 const endpoint='/api/employee/review-decision',intent={operation:'enqueue',id:'revoked-review',actor:'hr',key:crypto.randomUUID(),stage:0,status:'Approved'};
 assert.equal((await call(endpoint,'hr',intent)).data.state,'queued');
 const values=Object.fromEntries(rolePermissionKeys.map(key=>[key,false]));
 assert.equal((await call('/api/role-permissions','owner',{role:'HR',expectedVersion:0,administrator:true,values})).status,200);
 const until=Date.now()+15000;while(read().pendingApprovals.length && Date.now()<until)await new Promise(r=>setTimeout(r,150));
 assert.equal((await call(endpoint,'hr',{...intent,operation:'status'})).data.state,'failed');
 assert.equal(read().requests.find(item=>item.id===intent.id).status,'Pending');
 assert.equal(read().requests.find(item=>item.id===intent.id).approvalHistory,undefined);
},(w,{today})=>{
 w.requests.push({id:'revoked-review',staffId:'s',type:'Attendance excuse',date:today,submittedOn:today,status:'Pending',approvalSteps:['role:HR'],approvalIndex:0});
}));

test('mobile review decision binds an approved device once and keeps the prior device decision isolated',async()=>fixture(async({call,read})=>{
 const endpoint='/api/employee/review-decision',intent={operation:'enqueue',id:'browser-approve-fixture',browser:true,staffId:'s',actor:'m',key:crypto.randomUUID(),stage:0,status:'Approved'};
 assert.equal((await call(endpoint,'m',intent)).data.state,'queued');
 const until=Date.now()+15000;while(read().pendingApprovals.length && Date.now()<until)await new Promise(r=>setTimeout(r,150));
 assert.equal((await call(endpoint,'m',intent)).data.state,'approved');
 const account=read().staff.find(p=>p.id==='s').account;
 assert.equal(account.browser,'fixture-approved-browser');
 assert.equal(account.pendingBrowser,undefined);
 assert.equal(account.sessionHash,undefined);
 assert.deepEqual(account.browserDevice,{label:'Fixture'});
 assert.equal(read().browserRequestHistory.length,1);
 assert.equal(read().browserRequestHistory[0].status,'Approved');
 assert.equal((await call(endpoint,'other',{...intent,actor:'other',operation:'status'})).status,409);
},(w,{today})=>{
 Object.assign(w.staff.find(p=>p.id==='s').account,{pendingBrowser:'fixture-approved-browser',pendingDevice:{label:'Fixture'},requestedAt:'browser-approve-fixture',requestedOn:today,pendingApprovalSteps:['m'],pendingApprovalIndex:0});
}));

test('the team and employee APIs agree on approved arrival without changing recorded punches', async () => fixture(async ({call,read,yesterday}) => {
  const before=read().punches;
  const team=(await call('/api/employee/team-attendance?date='+yesterday,'m')).data;
  const day=(await call('/api/employee/calendar?month='+yesterday.slice(0,7),'s')).data.days.find(row=>row.date===yesterday);
  const personal=day.periods.find(period=>period.arrivalExcused);
  const afternoon=team.punches.find(row=>row.staffId==='s'&&row.arrivalExcused);
  assert.equal(team.statusByStaff.s,'Present');
  assert.equal(day.teamCard.status,team.statusByStaff.s);
  assert.equal(day.teamCard.hasScheduledShift,true);
  assert.equal(day.teamCard.allScheduledShiftsRecorded,true);
  const cardFlags=({kind,shiftStatus,shiftClosed,arrivalExcused,lateArrival})=>JSON.stringify({kind,shiftStatus,shiftClosed,arrivalExcused,lateArrival});
  assert.deepEqual(day.teamCard.rows.map(cardFlags).sort(),team.punches.filter(row=>row.staffId==='s').map(cardFlags).sort());
  assert.equal(afternoon.shiftStatus,'complete');
  assert.equal(afternoon.kind,'out');
  assert.equal(personal.start,'17:00');
  assert.equal(personal.checkoutTime,afternoon.time);
  assert.ok(day.periods.every(period=>!period.departureExcused));
  assert.equal(day.status,'complete');
  assert.deepEqual(day.missingPunchKinds,[]);
  assert.equal(day.workedMinutes,179);
  assert.equal(team.workedMinutesByStaff.s,179);
  assert.equal(day.punches.length,3);
  assert.equal(team.punches.filter(row=>row.staffId==='s').length,3);
  assert.deepEqual(read().punches,before);
}, (workspace,{yesterday})=>{
  Object.assign(workspace.workPeriods[0],{start:'10:00',end:'13:00'});
  workspace.workPeriods.push({id:'pm',kind:'fixed',name:'Evening',start:'17:00',end:'22:00'});
  workspace.staff.find(row=>row.id==='s').periodIds=['day','pm'];
  workspace.requests=[{id:'approved-late-arrival',staffId:'s',type:'Attendance excuse',excuseType:'Late arrival',excuseTime:'17:30',status:'Approved',date:yesterday}];
  workspace.punches=[['in','10:00:25','10:00'],['out','13:00:00','10:00'],['out','22:00:00','17:00']].map(([kind,time,start])=>({
    staffId:'s',date:yesterday,kind,time:yesterday+'T'+time+'+03:00',shiftStart:Date.parse(yesterday+'T'+start+':00+03:00'),
  }));
}));

test('both attendance cards honor check-in windows, keep recorded times and mark split-period absence',async()=>{
  const day='2025-05-14';
  const at=clock=>Date.parse(day+'T'+clock+'+03:00');
  const period=(id,start,end,after)=>({id,name:id,start,end,arrival:{before:30,after}});
  for(const [clock,status] of [['08:29:59.999','Not started'],['08:30:00.000','Awaiting clock-in'],
    ['10:00:00.000','Awaiting clock-in'],['10:00:00.001','Absent'],['16:00:00.000','Absent'],['21:00:00.000','Absent']]){
    await fixture(async({call,read})=>{
      const original=read();
      const team=(await call('/api/employee/team-attendance?date='+day,'m')).data;
      const calendar=async id=>(await call('/api/employee/calendar?month='+day.slice(0,7),id)).data.days.find(row=>row.date===day);
      const own=await calendar('s');
      const teamShift=team.scheduledShifts.find(shift=>shift.staffId==='s');
      assert.equal(team.statusByStaff.s,status);
      const employee=original.staff.find(person=>person.id==='s');
      const web=attendanceReader(original,employee)(day,at(clock));
      assert.equal(attendanceCardState(web,employee,at(clock)).status,status);
      assert.equal(web.hasApprovedLateArrival,true);
      assert.deepEqual(team.approvedLateArrivalStaffIds,['s']);
      assert.equal(own.teamCard.hasApprovedLateArrival,true);
      assert.equal(own.workedMinutes,0);
      assert.deepEqual(own.punches,[]);
      assert.equal(Boolean(teamShift.beforeArrival),status==='Not started');
      assert.equal(Boolean(teamShift.awaitingArrival),status==='Awaiting clock-in');
      if (status!=='Absent') assert.equal(team.nextArrivalChangeAt,at(status==='Not started'?'08:30:00.000':'10:00:00.001'));
      assert.equal(own.teamCard.status,status);
      assert.equal(Boolean(own.periods[0].missedArrival),status==='Absent');
      assert.equal(Boolean(own.periods[0].awaitingArrival),status==='Awaiting clock-in');
      assert.equal(own.status,status==='Absent'?'issue':'pending');
      if (status==='Not started') assert.deepEqual(own.teamCard.rows,[]);
      else {
        assert.equal(own.teamCard.rows[0].shiftStatus,status==='Absent'?'absent':'awaiting-arrival');
        assert.equal(own.teamCard.rows[0].shiftClosed,clock.startsWith('21:'));
      }
      assert.equal(team.absentShifts.some(row=>row.staffId==='s'),status==='Absent');
      const split=await calendar('hr');
      assert.equal(split.teamCard.hasApprovedLateArrival,false);
      assert.deepEqual(split.periods.map(shift=>Boolean(shift.missedArrival)),[status==='Absent',clock.startsWith('21:')]);
      assert.equal(split.teamCard.status,team.statusByStaff.hr);
      const manager=await calendar('m');
      assert.equal(manager.periods[0].missedArrival,undefined);
      if(clock.startsWith('16:')){
        assert.equal(split.teamCard.status,'Working');
        assert.equal(split.punches[0].time,day+'T14:00:00+03:00');
        assert.equal(manager.punches[0].time,day+'T10:00:00+03:00');
        const outsider=(await call('/api/employee/calendar?month='+day.slice(0,7),'other')).data.days.find(row=>row.date===day);
        assert.equal(outsider.teamCard.status,'Absent');
        assert.deepEqual(outsider.punches.map(row=>[row.kind,row.time]),[['out',day+'T15:45:00+03:00']]);
      }
      assert.deepEqual(read().punches,original.punches);
      assert.deepEqual(read().requests,original.requests);
    },workspace=>{
      workspace.workPeriods=[period('day','09:00','17:00',60),period('am','09:00','13:00',60),period('pm','14:00','20:00',20)];
      workspace.staff.find(person=>person.id==='hr').periodIds=['am','pm'];
      workspace.requests=[
        {staffId:'s',type:'Attendance excuse',excuseType:'Late arrival',status:'Approved',date:day},
        {staffId:'hr',type:'Attendance excuse',excuseType:'Late arrival',status:'Pending',date:day},
        {staffId:'m',type:'Attendance excuse',excuseType:'Late arrival',status:'Approved',date:'2025-05-13'},
      ];
      workspace.punches=[{staffId:'m',kind:'in',date:day,time:day+'T10:00:00+03:00',shiftStart:at('09:00:00')}];
      if(clock.startsWith('16:'))workspace.punches.push(
        {staffId:'hr',kind:'in',date:day,time:day+'T14:00:00+03:00',shiftStart:at('14:00:00')},
        {staffId:'other',kind:'out',date:day,time:day+'T15:45:00+03:00',shiftStart:at('09:00:00')},
      );
    },atTestTime(at(clock)));
  }
});

test('permission card metadata points to the actual matching punch in both attendance APIs',async()=>fixture(async({call,read,yesterday})=>{
 const original=read().punches;
 const getDay=async date=>{
   const team=(await call('/api/employee/team-attendance?date='+date,'m')).data;
   const personal=(await call('/api/employee/calendar?month='+date.slice(0,7),'s')).data.days.find(day=>day.date===date);
   const metadata=rows=>rows.filter(r=>r.arrivalWithPermission||r.departureWithPermission)
     .map(({kind,time})=>[kind,time]).sort();
   assert.deepEqual(metadata(team.punches.filter(punch=>punch.staffId==='s')),metadata(personal.teamCard.rows));
   return {team,personal,flags:metadata(personal.teamCard.rows)};
 };
 const {team,personal,flags}=await getDay(yesterday);
 assert.equal(team.statusByStaff.s,'Present with permission');
 assert.deepEqual(flags,[['in',yesterday+'T10:00:43+03:00'],['out',yesterday+'T20:00:08+03:00']]);
 assert.equal(personal.periods[0].arrivalWithPermissionTime,flags[0][1]);
 assert.equal(personal.periods[0].departureWithPermissionTime,undefined);
 assert.equal(personal.periods[1].departureWithPermissionTime,flags[1][1]);
 assert.equal(personal.periods[1].arrivalWithPermissionTime,undefined);
 assert.equal(personal.workedMinutes,539);
 const previous=new Date(Date.parse(yesterday)-86400000).toISOString().slice(0,10);
 assert.deepEqual((await getDay(previous)).flags,[]);
 assert.deepEqual(read().punches,original);
},(workspace,{yesterday})=>{
 Object.assign(workspace.workPeriods[0],{start:'09:00',end:'13:00'});
 workspace.workPeriods.push({id:'pm',kind:'fixed',name:'Evening',start:'14:00',end:'22:00'});
 workspace.staff.find(person=>person.id==='s').periodIds=['day','pm'];
 const previous=new Date(Date.parse(yesterday)-86400000).toISOString().slice(0,10);
 workspace.punches=[yesterday,previous].flatMap(date=>[
   ['in','10:00:43','09:00'],['out','13:00:00','09:00'],['in','14:00:00','14:00'],['out','20:00:08','14:00'],
 ].map(([kind,time,start])=>({staffId:'s',kind,time:date+'T'+time+'+03:00',date,
   shiftStart:Date.parse(date+'T'+start+':00+03:00')})));
 workspace.requests=[yesterday,previous].flatMap((date,i)=>[
   ['Late arrival','10:00'],['Early departure','20:00'],
 ].map(([excuseType,excuseTime],j)=>({id:'card-permission-'+i+'-'+j,staffId:'s',type:'Attendance excuse',
   date,excuseType,excuseTime,status:i?'Pending':'Approved'})));
}));

test('tracked ticket allows an ordinary assignee to receive and deliver, then a scoped manager reviews',async()=>fixture(async({call,read,today})=>{
 const path='/api/employee/follow-up/tickets', id='da8dec6a-993f-4a44-93e8-123b0b16c485';
 const itemId='ticket:'+id, dueOn=new Date(Date.parse(today)+86400000*5).toISOString().slice(0,10);
 const dueAt=new Date(dueOn+'T16:00:00+03:00').toISOString();
 const payload={requestId:id,name:'Scoped workflow',branchId:'a',assigneeId:'s',dueOn,dueAt,criteria:'Confirm the updated list',priority:'high'};
 const create=await call('/api/follow-up/create','m',payload);
 assert.equal(create.status,200,create.data.error);
 const list=async who=>(await call(path,who)).data;
 const get=async who=>(await list(who)).tickets.find(ticket=>ticket.id===itemId);
 const change=(who,operation,expectedVersion,values={})=>call(path,who,{itemId,operation,expectedVersion,...values});
 const state=()=>read().followUpAssignments.find(r=>r.itemId===itemId);
 const expect=async (reply,status=200)=>{const result=await reply;assert.equal(result.status,status,result.data.error);return result;};
 assert.equal((await list('s')).canManage,false);
 assert.deepEqual((await list('s')).branches,[]);
 assert.equal((await get('s')).ticketWorkflow.stage,'new');
 assert.equal(await get('other'),undefined);
 assert.equal((await call(path+'?itemId='+encodeURIComponent(itemId),'other')).status,404);
 assert.equal((await call('/api/employee/session','s')).data.ticketWorkflowNotices.find(n=>n.itemId===itemId).type,'assigned');
 await expect(change('s','ticket-submit',1,{note:'Too early'}),400);
 await expect(change('s','ticket-receive',1));
 await expect(change('s','ticket-submit',1,{note:'Stale version'}),400);
 await expect(change('s','ticket-request-extension',2,{note:'Needs input',dueAt:new Date(Date.parse(dueAt)+86400000).toISOString()}));
 assert.equal(state().ticketWorkflow.dueAt,dueAt);
 await expect(change('m','ticket-approve-extension',3,{note:'Adjusted with the vendor'}));
 await expect(change('m','ticket-defer',4,{note:'Vendor response pending',hours:3}));
 assert.equal((await get('s')).ticketWorkflow.stage,'waiting');
 assert.equal((await get('m')).ticketWorkflow.overdue,false);
 await expect(change('m','ticket-resume',5));
 await expect(change('s','ticket-submit',6,{note:'List attached in the discussion'}));
 assert.equal((await get('m')).ticketWorkflow.stage,'review');
 assert.equal((await get('m')).ticketWorkflow.submission.onTime,true);
 assert.equal((await call('/api/employee/session','m')).data.ticketWorkflowNotices.find(n=>n.itemId===itemId).type,'submitted');
 await expect(change('s','ticket-approve',7),400);
 await expect(change('m','approve-delivery',7),400);
 await expect(change('m','ticket-return',7,{note:'Confirm both branches',dueAt}));
 assert.equal((await get('s')).ticketWorkflow.stage,'in-progress');
 await expect(change('s','ticket-submit',8,{note:'Both branches confirmed'}));
 await expect(change('m','ticket-approve',9));
 assert.equal((await get('s')).ticketWorkflow.stage,'completed');
 await expect(change('m','ticket-reopen',10,{note:'New list version',dueAt}));
 await expect(change('m','ticket-cancel',11,{note:'Merged with another ticket'}));
 assert.equal((await get('s')).ticketWorkflow.stage,'cancelled');
 assert.equal(state().ticketWorkflow.cancellation.reason,'Merged with another ticket');
 assert.deepEqual(state().events.slice(-3).map(e=>e.type),['ticket-approve','ticket-reopen','ticket-cancel']);
 await expect(change('m','delete',12),403);
 assert.equal(state().status,'cancelled');
}));
test('wallet accounts encrypt secrets and keep reading, copying, and management scoped',async()=>fixture(async({call,read})=>{
 const route='/api/wallet-accounts';
 const id=attemptId(313);
 const values={id,operation:'create',name:'Example portal',url:'https://wallet.example',username:'fixture@example.com',password:'Fictional password #123'};
 const secretRoute=route+'?password=1&id='+id;
 assert.equal((await call(route,'m')).status,403);
 assert.equal((await call(route,'m',values)).status,403);
 assert.equal((await call(route,'owner',{...values,url:'javascript:alert(1)'})).status,400);
 assert.equal((await call(route,'owner',{...values,url:'https://hidden:pass@wallet.example'})).status,400);
 assert.equal((await call(route,'owner',values)).status,200);
 assert.equal((await call(route,'owner',values)).status,200);
 const stored=read().walletAccounts;
 assert.equal(stored.length,1);
 assert.notEqual(stored[0].sealed,undefined);
 assert.ok(['url','username','password'].every(field=>!JSON.stringify(stored).includes(values[field])));
 assert.equal((await call('/api/state','owner')).data.walletAccounts,undefined);
 assert.equal((await call('/api/employee/session','s')).data.walletAccounts,undefined);
 const view=(await call(route,'hr')).data;
 assert.equal(view.canManage,false);
 assert.deepEqual(view.accounts,[{id,name:values.name,url:values.url,username:values.username,version:1,hasPassword:true}]);
 assert.deepEqual((await call(secretRoute,'hr')).data,{password:values.password});
 assert.equal((await call(route,'hr',{operation:'edit',id,name:'Unauthorized',version:1})).status,403);
 const edit=(await call(route,'s')).data;
 assert.deepEqual(edit.accounts,[{id,name:values.name,version:1}]);
 assert.equal((await call(secretRoute,'s')).status,403);
 const changed=await call(route,'s',{operation:'edit',id,version:1,name:'Edited portal'});
 assert.deepEqual(changed.data.accounts,[{id,name:'Edited portal',version:2}]);
 assert.equal((await call(route,'s',{operation:'edit',id,version:1,name:'Stale'})).status,409);
 assert.equal((await call(secretRoute,'owner')).data.password,values.password);
 assert.equal((await call(route,'hr')).data.accounts[0].name,'Edited portal');
},workspace=>{
 workspace.rolePermissions.HR.values.walletAccountsView=true;
 workspace.rolePermissions.Employee={values:{walletAccountsManage:true}};
},{DAWAMAK_WALLET_KEY:'34'.repeat(32)}));

test('wallet account creation accepts any single field and preserves omitted fields on edit',async()=>fixture(async({call,read})=>{
 const route='/api/wallet-accounts';
 const values={name:'Portal',url:'https://wallet.example',username:'test@example.com',password:'Test-only password'};
 const submitted=Object.entries(values);
 for(const [index,[field,value]] of submitted.entries()){
   const id=attemptId(350+index);
   const created=await call(route,'owner',{operation:'create',id,[field]:value});
   assert.equal(created.status,200);
   const row=created.data.accounts.find(item=>item.id===id);
   assert.equal(row.name,field==='name'?value:'');
   assert.equal(row.url,field==='url'?value:'');
   assert.equal(row.username,field==='username'?value:'');
   assert.equal(row.hasPassword,field==='password');
   const secret=await call(route+'?password=1&id='+id,'owner');
   assert.equal(secret.data.password,field==='password'?value:'');
 }
 const id=attemptId(360);
 assert.equal((await call(route,'owner',{operation:'create',id,name:'  ',url:'',username:'',password:''})).status,400);
 assert.equal((await call(route,'owner',{operation:'create',id,username:17})).status,400);
 assert.equal((await call(route,'owner',{operation:'create',id,url:'ftp://wallet.example',name:'Portal'})).status,400);
 assert.equal(read().walletAccounts.length,submitted.length);
 const changed=await call(route,'owner',{operation:'edit',id:attemptId(353),name:'Renamed portal',version:1});
 assert.equal(changed.status,200);
 assert.equal(changed.data.accounts.at(-1).hasPassword,true);
 assert.equal((await call(route+'?password=1&id='+attemptId(353),'owner')).data.password,values.password);
},undefined,{DAWAMAK_WALLET_KEY:'34'.repeat(32)}));


test('during-work permission removes absence only after final approval and preserves the checkout',async()=>fixture(async({call,read,yesterday})=>{
  const endpoint='/api/employee/team-attendance?date='+yesterday;
  const review=reviewer=>call('/api/employee/team-decision',reviewer,{id:'during-work-permission',status:'Approved'});
  const team=async()=>{
    const response=await call(endpoint,'m');
    assert.equal(response.status,200);
    return response.data;
  };
  const raw=read().punches;
  assert.equal((await team()).statusByStaff.s,'Absent');
  assert.equal((await review('m')).status,200);
  assert.equal(read().requests[0].status,'Pending');
  assert.equal((await team()).statusByStaff.s,'Absent');
  assert.equal((await review('hr')).status,200);
  assert.equal(read().requests[0].status,'Approved');
  const summary=await team();
  assert.equal(summary.statusByStaff.s,'Present with permission');
  assert.equal(summary.workedMinutesByStaff.s,undefined);
  assert.equal(summary.punches.filter(p=>p.staffId==='s').length,1);
  const checkout=summary.punches.find(p=>p.staffId==='s');
  assert.equal(checkout.kind,'out');
  assert.equal(checkout.time,raw[0].time);
  assert.equal(checkout.duringWorkExcused,true);
  const response=await call('/api/employee/calendar?month='+yesterday.slice(0,7),'s');
  const day=response.data.days.find(d=>d.date===yesterday);
  assert.equal(day.teamCard.status,summary.statusByStaff.s);
  assert.equal(day.workedMinutes,0);
  assert.deepEqual(day.missingPunchKinds,[]);
  assert.deepEqual(read().punches,raw);
},(w,{yesterday})=>{
  w.punches=w.punches.filter(p=>p.kind==='out');
  w.requests=[{id:'during-work-permission',staffId:'s',type:'Attendance excuse',excuseType:'During work',excuseTime:'09:00',
    date:yesterday,status:'Pending',approvalSteps:['m','hr'],approvalIndex:0}];
}));

test('during-work permission excuses an empty shift without recording attendance or covering other shifts',()=>{
  const day='2026-12-07',timestamp=time=>Date.parse(day+'T'+time+':00+03:00'),now=timestamp('23:00');
  const person={id:'s',periodIds:['am']};
  const w={workPeriods:[{id:'am',start:'09:00',end:'13:00'},{id:'pm',start:'14:00',end:'17:00'}],
    workSchedule:{days:[0,1,2,3,4,5,6]},punches:[],requests:[
      {staffId:'s',date:day,type:'Attendance excuse',excuseType:'During work',excuseTime:'09:00',status:'Approved'}]};
  const read=()=>attendanceReader(w,person)(day,now);
  const approved=read();
  assert.equal(attendanceCardState(approved,person,now).status,'Approved attendance permission');
  assert.equal(approved.complete,false);
  assert.equal(approved.workedMinutes,0);
  assert.deepEqual(approved.records,[]);
  person.periodIds.push('pm');
  const split=attendanceCardState(read(),person,now);
  assert.equal(split.status,'Absent');
  assert.deepEqual([...split.absent].map(shift=>shift.period.id),['pm']);
});

const visitAttendanceTestTime=Date.now()-60_000;
test('recruitment keeps scheduled visits in place until attendance starts the response deadline',async()=>fixture(async({call,read})=>{
 const route='/api/recruitment';
 const save={operation:'save-stage-appointment',version:0,campaignId:'visit',candidateId:'candidate',
   stageId:'invite',date:'2026-12-13',time:'16:00'};
 const before=read().recruitment;
 assert.equal((await call(route,'s',save)).status,401);
 for(const patch of [{stageId:'hr'},{date:'2026-02-30'},{time:'24:00'},{candidateId:'blocked'}]){
   assert.equal((await call(route,'hr',{...save,...patch})).status,400);
 }
 assert.deepEqual(read().recruitment,before);
 assert.equal((await call(route,'hr',save)).status,200);
 const saved=read().recruitment.campaigns[0].members[0];
 assert.deepEqual(saved.stageAppointments.invite,{
   date:save.date,time:save.time,updatedAt:saved.stageAppointments.invite.updatedAt,updatedBy:'employee:hr',
 });
 assert.ok(Date.parse(saved.stageAppointments.invite.updatedAt));
 assert.equal(saved.stage,'invite');
 assert.deepEqual(saved.reviews,before.campaigns[0].members[0].reviews);
 const stale=await call(route,'hr',{...save,time:'17:00'});
 assert.equal(stale.status,400);
 assert.match(stale.data.error,/تغيّرت بيانات التوظيف/);
 const attend={operation:'record-visit-attendance',version:1,campaignId:'visit',candidateId:'candidate',
   stageId:'invite',nextStageId:'hr',
   id:'12345678-1234-4123-8123-123456789abc'};
 for(const [actor,patch] of [['other',{}],['hr',{nextStageId:'different'}],['hr',{candidateId:'blocked'}],
   ['hr',{id:'invalid'}],['hr',{operation:'record-visit-invitation'}]]){
   assert.equal((await call(route,actor,{...attend,...patch})).status,400);
 }
 assert.deepEqual(read().recruitment.campaigns[0].members[0],saved);
 assert.equal((await call(route,'hr',attend)).status,200);
 const after=read().recruitment.campaigns[0].members[0];
 assert.equal(after.stage,'hr');
 assert.deepEqual(after.stageAppointments,saved.stageAppointments);
 assert.equal(after.visitResponse.id,attend.id);
 assert.equal(after.visitResponse.attendedBy,'employee:hr');
 const attendedAt=Date.parse(after.visitResponse.attendedAt);
 const day=86_400_000, due=attendedAt+14*day;
 assert.equal(attendedAt,visitAttendanceTestTime);
 assert.equal(Date.parse(after.visitResponse.dueAt),due);
 assert.equal((await call(route,'hr',{...attend,version:2})).status,400);
 assert.deepEqual(read().recruitment.campaigns[0].members[0].visitResponse,after.visitResponse);
 const alerts=(actor,at,branches)=>
   recruitmentVisitResponseAlerts(read().recruitment,actor,{now:at,branches});
 assert.deepEqual(alerts('hr',due-3*day-1,['a']),[]);
 assert.equal(alerts('hr',due-3*day,['a'])[0].overdue,false);
 assert.equal(alerts('account-owner',due)[0].overdue,true);
 assert.deepEqual(alerts('hr',due,['b']),[]);
 assert.deepEqual(alerts('other',due,['a','b']),[]);
 const decided=read().recruitment;
 decided.campaigns[0].members[0].outcome='hired';
 assert.deepEqual(recruitmentVisitResponseAlerts(decided,'account-owner',{now:due}),[]);
 assert.equal((await call(route,'hr',{...save,version:2,time:'17:00'})).status,400);
},workspace=>{
 Object.assign(workspace.rolePermissions.HR.values,{recruitmentView:true,recruitmentEdit:true});
 workspace.recruitment={version:0,candidates:[
   {id:'candidate',name:'Fictional candidate',phone:'966500001230',source:'jadarat'},
   {id:'blocked',name:'Fictional blocked contact',phone:'966500001231',source:'jadarat',doNotContact:true},
 ],campaigns:[{id:'visit',title:'Fictional nomination',branch:'a',
   stages:[{id:'invite',kind:'communication',channel:'whatsapp',evaluatorId:'hr'},{id:'hr'}],
   members:['candidate','blocked'].map(candidateId=>({candidateId,stage:'invite',outcome:'active',reviews:[]})),
 }]};
},atTestTime(visitAttendanceTestTime)));



test('contact profile saves English names and keeps identity numbers in authorized contact details',async()=>fixture(async({call,read})=>{
 const route='/api/recruitment';
 const created=await call(route,'owner',{operation:'candidate',version:0,name:'مريم عبدالله البلوي',phone:'0500000100',
  source:'other',city:'تبوك',identityNumber:'٠٠٩٩٩٠٠١'});
 assert.equal(created.status,200,JSON.stringify(created.data));
 const added=read().recruitment.candidates.find(item=>item.phone==='966500000100');
 assert.equal(added.nameEn,'Maryam Abdullah Al-Balawi');
 assert.equal(added.nameEnGenerated,true);
 assert.equal(added.identityNumber,'00999001');
 const edit={operation:'edit-contact',candidateId:'legacy',version:1,name:'سارة محمد الشمري',nameEn:'Sara Mohammed Al Shammari',
  phone:'0500000101',phone2:'0500000102',email:'sara@example.test',city:'الرياض',specialty:'إدارة الأعمال',
  source:'other',doNotContact:false,contactNote:'تحديث تجريبي',identityNumber:'۰۰۹۹۹۰۰۲'};
 assert.equal((await call(route,'s',edit)).status,401);
 assert.equal((await call(route,'owner',{...edit,phone:'0500000100'})).status,400);
 assert.equal((await call(route,'owner',{...edit,phone2:edit.phone})).status,400);
 assert.equal((await call(route,'owner',{...edit,identityNumber:'00999A02'})).status,400);
 const campaigns=read().recruitment.campaigns;
 assert.equal((await call(route,'owner',edit)).status,200);
 const existing=read().recruitment.candidates.find(item=>item.id==='legacy');
 assert.equal(existing.nameEn,edit.nameEn);
 assert.equal(existing.nameEnGenerated,false);
 assert.equal(existing.phone,'966500000101');
 assert.equal(existing.phone2,'966500000102');
 assert.equal(existing.email,edit.email);
 assert.equal(existing.city,edit.city);
 assert.equal(existing.specialty,edit.specialty);
 assert.equal(existing.identityNumber,'00999002');
 assert.equal(existing.contactHistory.at(-1).note,edit.contactNote);
 assert.deepEqual(read().recruitment.campaigns,campaigns);
 const directory=await call(route+'?view=directory&query=Sara%20Mohammed','owner');
 assert.equal(directory.data.contacts[0].id,'legacy');
 assert.equal(directory.data.contacts[0].identityNumber,undefined);
 const contactRoute=route+'?view=workspace&contact=legacy';
 const detail=await call(contactRoute,'owner');
 assert.equal(detail.status,200);
 assert.equal(detail.data.candidates.find(item=>item.id==='legacy').identityNumber,'00999002');
 assert.ok(Number.isFinite(detail.data.serverNow));
 const readOnly=await call(contactRoute,'hr');
 assert.equal(readOnly.status,200);
 assert.equal(readOnly.data.candidates.find(item=>item.id==='legacy').identityNumber,undefined);
 const board=await call(route+'?view=workspace&campaign=test','owner');
 assert.equal(board.data.candidates.find(item=>item.id==='legacy').identityNumber,undefined);
 const renamed=await call(route,'owner',{operation:'edit-contact',version:2,candidateId:'legacy',name:'نورة سلمان البلوي',doNotContact:false});
 assert.equal(renamed.status,200);
 assert.equal(read().recruitment.candidates.find(item=>item.id==='legacy').nameEn,edit.nameEn);
 assert.equal(read().recruitment.candidates.find(item=>item.id==='legacy').identityNumber,'00999002');
 const regenerated=await call(route,'owner',{operation:'edit-contact',version:3,candidateId:'legacy',nameEn:'',doNotContact:false});
 assert.equal(regenerated.status,200);
 assert.equal(read().recruitment.candidates.find(item=>item.id==='legacy').nameEn,'Noura Salman Al-Balawi');
 const cleared=await call(route,'owner',{operation:'edit-contact',version:4,candidateId:'legacy',identityNumber:'',doNotContact:false});
 assert.equal(cleared.status,200);
 assert.equal((await call(contactRoute,'owner')).data.candidates.find(item=>item.id==='legacy').identityNumber,undefined);
},workspace=>{
 workspace.rolePermissions.HR.values.recruitmentView=true;
 workspace.recruitment={version:0,candidates:[{id:'legacy',name:'سارة الشمري',phone:'966500000109',source:'other',
  contactHistory:[{note:'سجل سابق'}]}],campaigns:[{id:'test',title:'ترشيح تجريبي',job:'اختبار',branch:'a',stages:[{id:'hr'}],
  members:[{candidateId:'legacy',stage:'hr',outcome:'active',reviews:[{stage:'hr',note:'تقييم سابق'}]}]}]};
}));

test('contact duplicate reviews count groups globally and merge history across nominations',async()=>fixture(async({call,read})=>{
 const path='/api/recruitment';
 const queue=path+'?view=contact-duplicates';
 const before=read();
 assert.equal((await call(queue,'s')).status,401);
 assert.equal((await call(queue,'hr')).status,403);
 assert.equal((await call(path,'hr',{operation:'resolve-contact-duplicate'})).status,403);
 const first=await call(queue,'owner');
 assert.equal(first.status,200);
 assert.deepEqual(first.data.counts,{contacts:2,applications:1});
 assert.deepEqual(first.data.pair.contacts.map(item=>item.id),['one','two']);
 assert.equal(first.data.pair.contacts[1].evaluations,3);
 assert.equal(first.data.pair.contacts[1].accommodation,undefined);
 const filtered=await call(path+'?view=contacts&city=none','owner');
 assert.equal(filtered.data.total,0);
 assert.deepEqual(filtered.data.duplicateCounts,first.data.counts);
 const decision={operation:'resolve-contact-duplicate',version:first.data.version,pairId:first.data.pair.id,decision:'merge',keepId:'one'};
 assert.equal((await call(path,'owner',{...decision,keepId:'three'})).status,400);
 assert.deepEqual(read().recruitment,before.recruitment);
 const results=await Promise.all([call(path,'owner',decision),call(path,'owner',decision)]);
 assert.deepEqual(results.map(row=>row.status).sort(),[200,409]);
 const saved=results.find(row=>row.status===200).data;
 assert.deepEqual(saved.duplicateCounts,{contacts:1,applications:1});
 assert.equal(saved.contactMerges,undefined);
 assert.equal(saved.contactDuplicateDismissals,undefined);
 const after=read();
 const one=after.recruitment.candidates.find(item=>item.id==='one');
 assert.equal(after.recruitment.candidates.some(item=>item.id==='two'),false);
 assert.equal(one.phone,'966500001234');
 assert.equal(one.email,'second@example.test');
 assert.equal(one.source,'blacklist');
 assert.equal(one.doNotContact,true);
 assert.deepEqual(one.contactHistory.slice(0,2),before.recruitment.candidates.slice(0,2).flatMap(item=>item.contactHistory));
 assert.deepEqual(one.applications,before.recruitment.candidates.slice(0,2).flatMap(item=>item.applications));
 const [campaign,previousCampaign]=after.recruitment.campaigns;
 assert.equal(campaign.members.length,1);
 assert.equal(campaign.members[0].candidateId,'one');
 assert.deepEqual(campaign.members[0].reviews,before.recruitment.campaigns[0].members.flatMap(member=>member.reviews));
 assert.equal(campaign.removedMembers[0].candidateId,'one');
 assert.deepEqual(campaign.removedMembers[0].reviews,before.recruitment.campaigns[0].removedMembers[0].reviews);
 assert.equal(campaign.evaluationResets[0].candidates[0].candidateId,'one');
 assert.equal(previousCampaign.members[0].candidateId,'one');
 assert.equal(after.staffDrafts[0].recruitmentCandidateId,'one');
 assert.deepEqual(after.recruitment.applicationReviews[0].matches[0].reasons,['الاسم','الجوال']);
 assert.equal(after.recruitment.contactMerges[0].from.id,'two');
 const next=(await call(queue,'owner')).data;
 const separate={operation:'resolve-contact-duplicate',version:next.version,pairId:next.pair.id,decision:'separate'};
 assert.equal((await call(path,'owner',separate)).status,200);
 assert.deepEqual((await call(queue,'owner')).data.counts,{contacts:0,applications:1});
 assert.equal(read().recruitment.candidates.length,3);
 const submit=(await call(path+'?view=application-reviews&id=application','owner')).data;
 assert.deepEqual(submit.matches.map(item=>item.id),['one']);
},workspace=>{
 Object.assign(workspace.rolePermissions.HR.values,{recruitmentView:true,recruitmentEdit:false});
 const date='2026-11-01',later='2026-11-02';
 const one={id:'one',name:'سارة عبدالله العتيبي',phone:'0500001234',city:'تبوك',source:'jadarat',
  contactHistory:[{note:'first note',date}],applications:[{id:'one-application',date}]};
 const two={id:'two',name:'سارة العتيبي',phone:'+966 50 000 1234',email:'second@example.test',city:'تبوك',
  source:'blacklist',accommodation:'private fixture value',contactHistory:[{note:'second note',date:later}],
  applications:[{id:'two-application',date:later}]};
 const member=(candidateId,note,day=date)=>({candidateId,stage:'hr',priority:'medium',outcome:'active',
  reviews:[{stage:'hr',date:day,at:day+'T10:00:00.000Z',by:'Fixture',note}]});
 workspace.staffDrafts=[{id:'linked',recruitmentCandidateId:'two'}];
 workspace.recruitment={version:0,sources:{blacklist:'القائمة السوداء'},candidates:[one,two,
  {id:'three',name:'نورة محمد السالم',city:'تبوك',email:'Noura@example.test'},
  {id:'four',name:'نورة السالم',city:'تبوك',email:'noura@example.test'}],
  applicationReviews:[{id:'application',application:{name:'سارة',email:'',phone:''},
    matches:[{id:'one',reasons:['الاسم']},{id:'two',reasons:['الجوال']}]}],
  campaigns:[{id:'current',title:'حالي',stages:[{id:'hr'}],members:[member('one','first review'),member('two','second review',later)],
    removedMembers:[{...member('two','archived review'),removedAt:later}],
    evaluationResets:[{candidates:[{candidateId:'two',reviews:[]}]}]},
  {id:'previous',title:'آخر',stages:[{id:'hr'}],members:[member('two','another campaign')]}]};
}));

test('recruitment stores a second phone, searches both numbers and merges only selected fields',async()=>fixture(async({call,read})=>{
 const path='/api/recruitment';
 const queue=path+'?view=contact-duplicates';
 let state=(await call(path,'owner')).data;
 const add={operation:'candidate',name:'مها تجريبية',source:'other',phone:'0500003000',phone2:'٠٥٠٠٠٠٣٠٠١',version:state.version};
 assert.equal((await call(path,'owner',{...add,phone2:'+966500003000'})).status,400);
 const added=await call(path,'owner',add);
 assert.equal(added.status,200,JSON.stringify(added.data.error));
 const person=added.data.candidates.find(item=>item.name===add.name);
 assert.equal(person.phone2,'966500003001');
 for(const query of ['0500003000','0500003001','+966 50 000 3001']) {
   const result=await call(path+'?view=contacts&query='+encodeURIComponent(query),'owner');
   assert.deepEqual(result.data.contacts.map(item=>item.id),[person.id]);
 }
 const lookup=await call(path+'?view=directory&phone=966500003001','owner');
 assert.deepEqual(lookup.data.contacts.map(item=>item.id),[person.id]);
 assert.equal((await call(path,'owner',{...add,version:added.data.version,phone:'0500003001',phone2:''})).status,400);
 const candidateLookup=await call(path+'?view=contacts&campaign=campaign&phoneList=1&query=0500003000%200500003001','owner');
 assert.deepEqual(candidateLookup.data.contacts.map(item=>item.id),[person.id]);
 assert.equal(candidateLookup.data.unmatchedPhones,0);
 const editable={operation:'intake',candidateId:person.id,doNotContact:false,version:added.data.version};
 const changed=await call(path,'owner',{...editable,phone2:'0500003002'});
 assert.equal(changed.status,200);
 assert.equal(changed.data.candidates.find(item=>item.id===person.id).phone2,'966500003002');
 assert.equal((await call(path,'owner',{...editable,version:changed.data.version,phone2:'0500001111'})).status,400);
 const pending=(await call(queue,'owner')).data;
 assert.equal(pending.counts.contacts,1);
 const merge={operation:'resolve-contact-duplicate',decision:'merge',pairId:pending.pair.id,version:pending.version,keepId:'a'};
 const fields={name:'b',email:'a',source:'b',city:'a',phones:[{id:'b',field:'phone'},{id:'a',field:'phone'}]};
 assert.equal((await call(path,'owner',{...merge,choices:{...fields,email:'external'}})).status,400);
 assert.equal((await call(path,'owner',{...merge,choices:{...fields,phones:[{id:'a',field:'phone'},{id:'a',field:'phone'}]}})).status,400);
 assert.equal((await call(path,'owner',{...merge,choices:{...fields,phones:[]}})).status,400);
 const done=await call(path,'owner',{...merge,choices:fields});
 assert.equal(done.status,200,JSON.stringify(done.data.error));
 const kept=read().recruitment.candidates.find(item=>item.id==='a');
 assert.deepEqual([kept.name,kept.email,kept.source,kept.city,kept.phone,kept.phone2,kept.doNotContact],
  ['ساره محمد العتيبي','original@example.test','tamheer','تبوك','966500002222','966500001111',true]);
 assert.equal((await call(queue,'owner')).data.counts.contacts,0);
 assert.equal((await call(path+'?view=contacts&query=0500001111','owner')).data.contacts[0].id,kept.id);
},workspace=>{
 workspace.recruitment={version:0,sources:{blacklist:'القائمة السوداء'},candidates:[
  {id:'a',name:'سارة محمد العتيبي',phone:'0500001111',email:'original@example.test',city:'تبوك',source:'blacklist'},
  {id:'b',name:'ساره محمد العتيبي',phone:'0500002222',email:'alternate@example.test',city:'تبوك',source:'tamheer'},
 ],campaigns:[{id:'campaign',title:'ترشيح تجريبي',members:[],stages:[{id:'hr'}]}]};
}));
