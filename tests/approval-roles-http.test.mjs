import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';

test('role chain can be saved and any scoped holder advances exactly one stage, preserving legacy chains',async()=>{
 const root=path.resolve(import.meta.dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'dawamkom-role-chain-'));
 for(const f of fs.readdirSync(root).filter(f=>f.endsWith('.mjs')))fs.copyFileSync(path.join(root,f),path.join(dir,f));
 fs.cpSync(path.join(root,'public'),path.join(dir,'public'),{recursive:true});
 const id='11111111-1111-4111-8111-111111111111',actors=['e','hr1','hr2','other','manager'],tokens=actors.map((_,i)=>String(i+1).repeat(64)),owner='f'.repeat(64),hash=t=>createHash('sha256').update(t).digest('hex');
 const tomorrow=new Date(Date.now()+10800000+86400000).toISOString().slice(0,10);
 const staff=actors.map((id,i)=>({id,name:id,email:id+'@example.com',role:i===0?'Employee':i===4?'Manager':'HR',branchId:i===3?'b':'a',status:'Active',account:{browser:hash(tokens[i]),managerSessions:[hash(tokens[i])]},periodIds:['old']}));
 staff[0].managerId='manager';
 Object.assign(staff[2],{nameAr:'مراجع الموارد',nameEn:'HR reviewer'});
 const w={company:'Fictional',slug:id,staff,staffRoles:['Employee','HR','Manager'],jobTitles:[],rolePermissions:{HR:{values:{requests:true}}},locations:[{id:'a',name:'A'},{id:'b',name:'B'}],workSchedule:{days:[0,1,2,3,4,5,6]},workPeriods:[{id:'old',name:'Old',start:'09:00',end:'17:00'},{id:'new',name:'New',start:'10:00',end:'18:00'}],workAssignments:[],requests:[],punches:[],leaveTypes:[],approvalChains:{'Missed punch':['hr1']}};
 const decidedAt=new Date().toISOString();
 const inherited={staffId:'e',type:'Missed punch',status:'Approved',date:tomorrow,submittedOn:tomorrow,decidedAt};
 w.requests.push({...inherited,id:'old-untracked'}, {...inherited,id:'old-no-events',approvalSteps:['manager','role:HR']},
   {...inherited,id:'system-tracked',autoApproved:true,decidedBy:'system'},
   {...inherited,id:'owner-stage',approvalSteps:['manager'],approvalHistory:[{stepIndex:0,approverId:'manager',accountOwnerAction:true,status:'Approved',at:decidedAt}]});
 const file=path.join(dir,'.dawamkom-partners.json');
 fs.writeFileSync(file,JSON.stringify({partners:[{id,name:'Fictional',email:'owner@example.com',account:{passwordHash:'test-only',sessionHash:hash(owner),sessionExpires:Date.now()+3600000},workspace:w}],profile:{name:'QA'},demoCompanyStatus:'deleted'}));
 const env={...process.env,PORT:'0',DAWAMAK_HOST:'127.0.0.1',DAWAMAK_RUNTIME_MODE:'live'};
 for(const k of Object.keys(env))if(/AWS|STORAGE|SES|MAIL|OAUTH|GOOGLE|VAPID|PUSH|BOOTSTRAP|SAMPLE/.test(k)||k==='DAWAMAK_PORT')delete env[k];
 const child=spawn(process.execPath,['server.mjs'],{cwd:dir,env,stdio:['ignore','pipe','pipe']});
 try{
  const port=await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('Timeout')),15000);child.stdout.on('data',v=>{const m=String(v).match(/port (\d+)/);if(m){clearTimeout(t);resolve(m[1]);}});child.on('exit',c=>{clearTimeout(t);reject(Error('Exit '+c));});});
  const base='http://127.0.0.1:'+port+'/company/'+w.slug;
  const call=async(route,actor,body)=>{const token=tokens[actors.indexOf(actor)],r=await fetch(base+'/api/'+route,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Cookie:actor==='owner'?'dawamkom_company='+owner:'dawamkom_employee='+token+'; dawamkom_employee_session='+token},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()};};
  assert.equal((await call('approval-chains','owner',{type:'Shift change',steps:['role:HR','role:Manager']})).status,200);
  assert.equal((await call('approval-chains','owner',{type:'Shift change',steps:['role:Employee']})).status,400);
  assert.equal((await call('employee/requests','e',{type:'Shift change',date:tomorrow,end:tomorrow,periodId:'new'})).status,200);
  const snapshot=()=>JSON.parse(fs.readFileSync(file)).partners[0].workspace;
  const request=snapshot().requests.at(-1),decision={id:request.id,status:'Approved'};
  assert.deepEqual(request.approvalSteps,['role:HR','role:Manager']);
  assert.deepEqual(snapshot().approvalChains['Missed punch'],['hr1']);
  for(const actor of ['hr1','hr2'])assert.ok((await call('employee/session',actor)).data.teamRequests.some(r=>r.id===request.id));
  assert.ok(!(await call('employee/session','other')).data.teamRequests.some(r=>r.id===request.id));
  assert.notEqual((await call('employee/team-decision','other',decision)).status,200);
  assert.equal((await call('employee/team-decision','hr2',decision)).status,200);
  assert.equal(snapshot().requests.at(-1).approvalIndex,1);
  assert.notEqual((await call('employee/team-decision','hr1',decision)).status,200);
  const progress=(await call('employee/session','e')).data.homeRequests.find(r=>r.id===request.id);
  assert.equal(progress.approvalSteps[0].name,'HR');assert.equal(progress.approvalSteps[0].status,'Approved');assert.ok(progress.approvalSteps[0].at);
  assert.equal((await call('employee/team-decision','manager',decision)).status,200);
  assert.equal(snapshot().requests.at(-1).status,'Approved');
  assert.equal(snapshot().requests.at(-1).approvalHistory[0].approverId,'hr2');
  assert.notEqual((await call('employee/team-decision','hr2',decision)).status,200);
  // A new two-stage request is opened through both employee and reviewer mobile screens.
  assert.equal((await call('approval-chains','owner',{type:'Shift change',steps:['direct-manager','role:HR']})).status,200);
  const submit = async daysAhead => {
    const date=new Date(Date.now()+10800000+daysAhead*86400000).toISOString().slice(0,10);
    assert.equal((await call('employee/requests','e',{type:'Shift change',date,end:date,periodId:'new'})).status,200);
    return snapshot().requests.at(-1).id;
  };
  const session = async actor => (await call('employee/session',actor)).data;
  const card = (data,key,id) => data[key].find(record=>record.id===id);
  const id=await submit(2);
  const previous=await session('e');
  const ownCard=card(previous,'ownRequests',id),firstTeam=card(await session('manager'),'teamRequests',id);
  assert.deepEqual(ownCard.approvalSteps.map(stage=>[stage.name,stage.status]),[['manager','Pending'],['HR','Waiting']]);
  assert.deepEqual(ownCard.approvalSteps,card(previous,'homeRequests',id).approvalSteps);
  assert.deepEqual(firstTeam.approvalSteps,ownCard.approvalSteps);
  assert.equal(ownCard.approvalSteps[0].actorName,undefined);
  const managerHistory=await session('manager');
  for(const legacy of ['old-untracked','old-no-events','system-tracked','owner-stage']){
    assert.deepEqual(card(managerHistory,'teamRequestHistory',legacy).approvalSteps,card(previous,'ownRequests',legacy).approvalSteps);
  }
  assert.deepEqual(card(previous,'homeRequests','old-untracked').approvalSteps,[]);
  assert.deepEqual(card(previous,'homeRequests','old-no-events').approvalSteps.map(step=>step.status),['Not recorded','Not recorded']);
  assert.equal(card(managerHistory,'teamRequestHistory','system-tracked').autoApproved,true);
  assert.deepEqual(card(previous,'ownRequests','system-tracked').approvalSteps,[{name:'النظام',nameEn:'System',status:'Approved',at:decidedAt}]);
  assert.equal(card(previous,'ownRequests','owner-stage').approvalSteps[0].actorNameEn,'Account owner');
  assert.equal(card(await session('hr1'),'teamRequests',id),undefined);
  assert.equal((await call('employee/team-decision','manager',{id,status:'Approved'})).status,200);
  const waiting=card(await session('hr2'),'teamRequests',id);
  assert.deepEqual(waiting.approvalSteps.map(stage=>stage.status),['Approved','Pending']);
  assert.equal(waiting.approvalSteps[0].actorName,'manager');
  assert.ok(Number.isFinite(Date.parse(waiting.approvalSteps[0].at)));
  assert.deepEqual(waiting.approvalSteps,card(await session('manager'),'teamRequestHistory',id).approvalSteps);
  assert.equal((await call('employee/team-decision','hr2',{id,status:'Approved'})).status,200);
  const closed=card(await session('manager'),'teamRequestHistory',id);
  assert.deepEqual(closed.approvalSteps.map(stage=>stage.status),['Approved','Approved']);
  assert.deepEqual(closed.approvalSteps,card(await session('e'),'homeRequests',id).approvalSteps);
  assert.equal(closed.approvalSteps[1].actorName,'مراجع الموارد');
  assert.equal(closed.approvalSteps[1].actorNameEn,'HR reviewer');
  assert.ok(closed.decidedAt&&closed.approvalSteps[1].at);
  assert.doesNotMatch(JSON.stringify(closed.approvalSteps),/email|password|approverId|@/);
  for(const key of ['teamRequests','teamRequestHistory','ownRequests','homeRequests']) assert.equal(card(await session('other'),key,id),undefined);
  const declined=await submit(3);
  assert.equal((await call('employee/team-decision','manager',{id:declined,status:'Declined',rejectionNote:'Fixture reason'})).status,200);
  const rejected=card(await session('manager'),'teamRequestHistory',declined);
  assert.equal(rejected.rejectionNote,'Fixture reason');
  assert.deepEqual(rejected.approvalSteps.map(stage=>stage.status),['Declined','Not reached']);
  assert.equal(rejected.approvalSteps[1].actorName,undefined);
 }finally{child.kill();await new Promise(r=>child.once('close',r));assert.equal(path.dirname(path.resolve(dir)),path.resolve(os.tmpdir()));assert.ok(path.basename(dir).startsWith('dawamkom-role-chain-'));fs.rmSync(dir,{recursive:true,force:true});}
});
