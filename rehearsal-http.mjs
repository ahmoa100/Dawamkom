import assert from 'node:assert/strict';
import {createHash, randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {performance} from 'node:perf_hooks';
import {writeFileSync} from 'node:fs';
import {openMysqlStorage} from './staging-mysql.mjs';

if (process.env.DAWAMAK_RUNTIME_MODE !== 'preview' || process.env.DAWAMAK_STORAGE_BUCKET)
  throw Error('Run this rehearsal with isolated MySQL and preview mode only.');

const hash = value => createHash('sha256').update(value).digest('hex');
const company = '11111111-1111-4111-8111-111111111111';
const batches = [10, 25, 50];
const now = Date.parse('2026-11-28T09:00:00+03:00');
const members = Array.from({length:85}, (_, index) => {
  const token = randomBytes(32).toString('hex');
  return {token, person:{id:'fake-'+index,name:'Synthetic employee '+(index+1),role:'Employee',
    status:'Active',branchId:'test-site',periodIds:['test-period'],
    account:{browser:hash(token),sessionHash:hash(token),employeeSessionExpires:now+3600000}}};
});
const workspace = {
  company:'Dawamkom isolated rehearsal',slug:company,staffRoles:['Employee'],jobTitles:[],
  staff:members.map(({person})=>person),locations:[{id:'test-site',name:'Synthetic test site',latitude:28,longitude:36,radius:150}],
  requests:[],punches:[],workSchedule:{days:[0,1,2,3,4,5,6]},
  workPeriods:[{id:'test-period',name:'Synthetic period',kind:'fixed',start:'08:00',end:'17:00'}],
  workAssignments:[],leaveTypes:[],
};
const store = await openMysqlStorage();
try {
  assert.equal(await store.read({bootstrap:true}),null,'The trial database must start empty.');
  await store.write({state:{...workspace,staff:[],locations:[]},partners:[{id:company,name:workspace.company,workspace}],
    profile:{name:workspace.company},demoCompanyStatus:'deleted'});
} finally {
  await store.close();
}

writeFileSync('rehearsal-clock.mjs',`const DateBase=Date; globalThis.Date=class extends DateBase {
 constructor(...args){super(...(args.length?args:[${now}]));} static now(){return ${now};}
};`);
const child = spawn(process.execPath,['--import','./rehearsal-clock.mjs','server.mjs'],{
  env:{...process.env,PORT:'0',DAWAMAK_HOST:'127.0.0.1',DAWAMAK_STORAGE_BOOTSTRAP:'0'},
  stdio:['ignore','pipe','inherit'],
});
try {
  const port = await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('Server startup timed out')),20000);
    child.stdout.on('data',value=>{
      const match=String(value).match(/port (\d+)/);
      if(match){clearTimeout(timeout);resolve(match[1]);}
    });
    child.once('exit',code=>{clearTimeout(timeout);reject(Error('Server stopped: '+code));});
  });
  const base=`http://127.0.0.1:${port}/company/${company}/api/employee`;
  const snapshot=await openMysqlStorage();
  try {
    let offset=0;
    for(const batch of batches){
      const group=members.slice(offset,offset+batch);
      const start=performance.now();
      const results=await Promise.all(group.map(async ({token})=>{
        try {
          const response=await fetch(base+'/punch',{method:'POST',headers:{'Content-Type':'application/json',
            Cookie:`dawamkom_employee=${token}; dawamkom_employee_session=${token}`},
            body:JSON.stringify({kind:'in',latitude:28,longitude:36,accuracy:5}),signal:AbortSignal.timeout(15000)});
          const body=await response.json();
          return {ok:response.ok&&body.saved===true,ms:performance.now()-start,status:response.status,error:body.error};
        } catch(error){return {ok:false,ms:performance.now()-start,error:error.message};}
      }));
      const current=await snapshot.read();
      assert.ok(current,'No new MySQL revision was found.');
      const staff=new Set(group.map(({person})=>person.id));
      const rows=current.partners[0].workspace.punches.filter(punch=>staff.has(punch.staffId));
      const unique=new Set(rows.map(punch=>punch.staffId)).size;
      const errors=results.filter(result=>!result.ok);
      console.log(JSON.stringify({batch,within5Seconds:results.filter(row=>row.ok&&row.ms<=5000).length,
        persisted:unique,duplicates:rows.length-unique,errors,lastResponseMs:Math.round(Math.max(...results.map(r=>r.ms)))}));
      assert.equal(unique,batch);
      assert.equal(rows.length,batch);
      assert.equal(errors.length,0);
      assert.ok(results.every(row=>row.ms<=5000));
      offset+=batch;
    }
  } finally {await snapshot.close();}
} finally {
  if (child.exitCode===null){child.kill();await once(child,'close');}
}
