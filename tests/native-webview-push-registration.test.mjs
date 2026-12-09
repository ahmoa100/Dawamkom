import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createPushRegistration} from '../public/push-registration.js';

const source=readFileSync(new URL('../public/employee.js',import.meta.url),'utf8');
const registration=source.slice(source.indexOf('let nativePushRegistration ='),source.indexOf("window.addEventListener('dawamkom-native-ready'"));
const logout=source.slice(source.indexOf("const logout = $('#employee-logout');"),source.indexOf("$('#employee-language').onchange"));

for(const succeeds of [true,false]){
 test('WebView logout waits for the current server registration, success='+succeeds,async()=>{
  const response=Promise.withResolvers(), started=Promise.withResolvers(), loggedOut=[];
  const element={reset(){},textContent:'',hidden:false};
  const context=vm.createContext({
   createPushRegistration, session:{ok:true,staffId:'staff'}, employeeLanguage:'ar',
   window:{dawamkomRequestNativePush:async()=>({token:'ExpoPushToken[the-current-token]'})},
   run:(_,action)=>action(), $:()=>element, supportsPush:true, employeeSalaryVisible:false, form:element, requestForm:element,
   employeeView:'home', homeTab:'personal', publishOfflineAttendance(){}, documentNotices:{update(){}}, localStorage:{removeItem(){}},
   navigator:{serviceWorker:{getRegistration:async()=>({pushManager:{getSubscription:async()=>({endpoint:'subscription'})}})}},
   location:{replace:path=>loggedOut.push(path)},
   api:async(action,body)=>{
    if(action==='native-push-token'){started.resolve();return response.promise;}
    assert.equal(action,'logout');loggedOut.push({...body});return {ok:true};
   },
  });
  vm.runInContext(registration+'\n'+logout,context);
  const sending=vm.runInContext('registerNativePush()',context);
  await started.promise;
  const signingOut=vm.runInContext('logout.onclick()',context);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(loggedOut,[]);
  response.resolve({ok:succeeds});
  await Promise.all([sending,signingOut]);
  assert.deepEqual(loggedOut,[{
    pushEndpoint:'subscription', nativePushToken:succeeds?'ExpoPushToken[the-current-token]':undefined,
  },'/?signed-out=1']);
 });
}

test('timed out registration settles logout, prevents queued work, and keeps the previous token',async()=>{
 const lifecycle=createPushRegistration({logoutTimeout:8});
 assert.equal(await lifecycle.register(()=> 'last confirmed token'),'last confirmed token');
 const gate=Promise.withResolvers(), active=Promise.withResolvers();
 let completedAfterLogout=false;
 const pending=lifecycle.register(async signal=>{
   active.resolve(signal);
   await gate.promise;
   if(!signal.aborted)completedAfterLogout=true;
   return 'late token';
 });
 const signal=await active.promise;
 const queued=lifecycle.register(()=>assert.fail('queued registration ran during logout'));
 assert.equal(await lifecycle.stop(),'last confirmed token');
 assert.equal(signal.aborted,true);
 assert.equal(await pending,undefined);
 assert.equal(await queued,undefined);
 gate.resolve();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(completedAfterLogout,false);
 assert.equal(lifecycle.token,'last confirmed token');
});
