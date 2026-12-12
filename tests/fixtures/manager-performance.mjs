import {createHash,scryptSync} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {cp,copyFile,mkdtemp,readdir,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';

const id = '68bec219-85bb-4fc1-9e92-41d130f62f4f';
const tokens = {owner:'a'.repeat(64), manager:'b'.repeat(64), other:'c'.repeat(64), ordinary:'d'.repeat(64)};
const today = new Date(Date.now()+10800000).toISOString().slice(0,10);
const day = offset=>new Date(Date.parse(today)+offset*86400000).toISOString().slice(0,10);
const salt = 'synthetic-workspace-fixture';
const passwordHash = scryptSync('FixtureOnly123!',salt,64).toString('hex');
const account = key=>{
  const sessionHash = createHash('sha256').update(tokens[key]).digest('hex');
  return {salt,passwordHash,browser:sessionHash,sessionHash,sessionExpires:Date.now()+3600000,employeeSessionExpires:Date.now()+3600000};
};
const person = (id,role,branchId,nameAr) => ({id,role,branchId,status:'Active',name:nameAr,nameAr,
  nameEn:'Fictional '+id,email:id+'@example.test',phone:'0500000000',jobTitle:'Fixture job',
  managerId:role==='Employee'?'manager':undefined,contractType:'Annual',joinDate:'2024-01-01',
  annualLeaveDays:21,periodIds:['day'],account:tokens[id]?account(id):undefined});
const history = index=>Array.from({length:4},(_,stepIndex)=>({status:'Approved',approverId:'manager',stepIndex,
  at:day(-30)+'T07:00:00Z',extra:`Private audit fixture ${index} ${stepIndex}`}));
function fixtureData() {
  const staff = [person('manager','Manager','a','مدير تجريبي'),person('other','Manager','b','مدير الفرع الثاني'),
    person('ordinary','Employee','a','موظف تجريبي'),
    ...Array.from({length:37},(_,index)=>person('employee-'+index,'Employee',index<32?'a':'b',
      index===30?'وفاء الاختبار البعيد':'موظف تجريبي '+index))];
  const requests = Array.from({length:1200},(_,index)=>{
    const staffId='employee-'+(index%37), submittedOn=day(-1-Math.floor(index/8));
    return {id:'history-'+String(index).padStart(5,'0'),staffId,type:index%2?'Sick leave':'Shift change',
      status:['Approved','Declined','Cancelled'][index%3],submittedOn,date:submittedOn,decidedBy:'manager',
      note:index===1103?'نتيجة بعيدة فريدة':'ملاحظة طلب تجريبي '+index,approvalHistory:history(index),
      ...(index===1103?{attachment:{name:'fictional.pdf',data:'RklDVElPTkFM'}}:{})};
  });
  for(const [index,staffId] of ['ordinary','employee-1','employee-2','employee-3','employee-36'].entries()){
    const approverId = staffId==='employee-36'?'other':'manager';
    requests.push({id:'pending-'+index,staffId,type:'Shift change',status:'Pending',date:day(1),
      submittedOn:today,submittedAt:new Date().toISOString(),approvalSteps:[approverId],approvalIndex:0,
      approvalHistory:[],periodId:'day',note:'طلب محلي تجريبي '+index});
  }
  const punches=Array.from({length:565},(_,index)=>day(-index)).flatMap(date=>staff.filter(person=>person.branchId==='a').flatMap(person=>
    ['in','out'].map((kind,index)=>({staffId:person.id,kind,date,time:date+(index?'T17:00:00+03:00':'T09:00:00+03:00'),
      site:'فرع تجريبي',device:'Fictional QA desktop'}))));
  const workspace={company:'شركة الاختبار المحلية',staff,requests,punches,
    staffRoles:['Employee','Manager'],rolePermissions:{Manager:{values:{payrollView:true}}},
    locations:[{id:'a',name:'الفرع الأول'},{id:'b',name:'الفرع الثاني'}],
    workPeriods:[{id:'day',name:'الفترة الصباحية',kind:'fixed',start:'09:00',end:'17:00'}],
    workSchedule:{days:[0,1,2,3,4,5,6]},workAssignments:[],leaveTypes:['Annual leave','Sick leave'],
    leaveSettings:{'Annual leave':{maxDays:30,active:true},'Sick leave':{maxDays:10,active:true}},
    payrollRuns:[0,-33,-64].map((offset,index)=>({id:'payroll-fixture-'+index,month:day(offset).slice(0,7),status:'Approved',
      entries:staff.map(person=>({staffId:person.id,base:1000,housing:0,other:0,adjustments:[],
        insuranceBase:0,insuranceRate:0,insuranceDays:30}))})),
    followUpAssignments:[],documents:[]};
  return {partners:[{id,name:workspace.company,email:'owner@example.test',account:account('owner'),workspace}],
    profile:{name:'Local fixture'},demoCompanyStatus:'deleted'};
}
export async function withManagerFixture(root, run) {
  const dir=await mkdtemp(path.join(tmpdir(),'dawamkom-manager-performance-'));
  let child;
  try {
    await Promise.all([
      ...((await readdir(root)).filter(file=>file.endsWith('.mjs')).map(file=>copyFile(path.join(root,file),path.join(dir,file)))),
      cp(path.join(root,'public'),path.join(dir,'public'),{recursive:true}),
    ]);
    const file=path.join(dir,'.dawamkom-partners.json');
    await writeFile(file,JSON.stringify(fixtureData()));
    // Only local test infrastructure is available to the fixture process.
    const env={Path:process.env.Path,SystemRoot:process.env.SystemRoot,TEMP:process.env.TEMP,TMP:process.env.TMP,
      PORT:'0',DAWAMAK_HOST:'127.0.0.1',DAWAMAK_RUNTIME_MODE:'live'};
    child=spawn(process.execPath,['server.mjs'],{cwd:dir,env,stdio:['ignore','pipe','pipe'],windowsHide:true});
    let logs='';
    child.stderr.on('data',chunk=>{logs+=chunk;});
    const port=await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('Local server timed out. '+logs)),15000);
      child.once('error',reject);
      child.once('exit',code=>{clearTimeout(timeout);reject(Error('Local server exited '+code+' '+logs));});
      child.stdout.on('data',chunk=>{
        const match=String(chunk).match(/port (\d+)/);
        if(match){clearTimeout(timeout);resolve(match[1]);}
      });
    });
    const base='http://127.0.0.1:'+port+'/company/'+id;
    const cookies = actor => actor==='owner'?{dawamkom_company:tokens.owner}:actor?
      {dawamkom_employee:tokens[actor],dawamkom_employee_session:tokens[actor]}:{};
    const call=(route,{actor='manager',headers={},body}={})=>fetch(base+route,{
      headers:{Cookie:Object.entries(cookies(actor)).map(([name,value])=>name+'='+value).join('; '),
        ...(body?{'Content-Type':'application/json'}:{}),...headers},
      ...(body?{method:'POST',body:JSON.stringify(body)}:{}),
    });
    await run({base,cookies,call,read:async()=>JSON.parse(await readFile(file,'utf8')).partners[0].workspace});
  } finally {
    if(child && child.exitCode===null && child.pid){const closed=once(child,'close');child.kill();await closed;}
    await rm(dir,{recursive:true,force:true});
  }
}
