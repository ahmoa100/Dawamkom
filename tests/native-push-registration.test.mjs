import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createPushRegistration} from '../dawamkom-native/src/push-registration.mjs';

const pushSource=readFileSync(new URL('../dawamkom-native/src/push.js',import.meta.url),'utf8');
const registerCode=pushSource.slice(pushSource.indexOf('export async function registerPush'),pushSource.indexOf('// The server links')).replace('export ','');
const appSource=readFileSync(new URL('../dawamkom-native/App.js',import.meta.url),'utf8');
const logoutCode=appSource.slice(appSource.indexOf('  const logout = async () => {'),appSource.indexOf('  const openTab = (key'));
function platformRegistration(platform,{granted=true,canAskAgain=true,token='ExpoPushToken[for-this-phone]',getToken}={}){
 const calls=[];
 const context=vm.createContext({
  Platform:{OS:platform},Constants:{expoConfig:{extra:{eas:{projectId:'project-id'}}}},
  Notifications:{
   AndroidImportance:{HIGH:4},
   async setNotificationChannelAsync(id,options){calls.push(['channel',id,options.importance]);},
   async getPermissionsAsync(){calls.push(['permission']);return {granted,canAskAgain};},
   async requestPermissionsAsync(){calls.push(['prompt']);return {granted};},
   async getExpoPushTokenAsync({projectId}){calls.push(['token',projectId]);return {data:getToken?await getToken():token};},
  }
 });
 return {register:vm.runInContext(registerCode+'\nregisterPush',context),calls};
}

function appLogout(registration){
 const calls=[],workspace={prefix:'/company/test'},account={pushRegistration:registration};
 const logout=vm.runInNewContext(logoutCode+'\nlogout',{
  currentAccount:{current:account},workspace,AbortController,setTimeout,clearTimeout,
  setRestoring(value){calls.push(['restoring',value]);},
  closeAccount(value){assert.equal(value,account);calls.push(['close account']);},
  forgetLogin(){calls.push(['forget login']);},
  async employeeRequest(space,action,payload){
   assert.equal(space,workspace);
   calls.push([action,payload.nativePushToken]);
  },
 });
 return {logout,calls};
}

for(const platform of ['android','ios'])for(const success of [true,false]){
 test(platform+' logout sends the latest acknowledged token after the registration settles, success='+success,async()=>{
  const life=createPushRegistration();
  await life.register(()=> 'ExpoPushToken[previous]');
  const {register,calls}=platformRegistration(platform),started=Promise.withResolvers(),result=Promise.withResolvers();
  const registration=life.register(signal=>register(async(action,body)=>{
   assert.equal(action,'native-push-token');assert.equal(body.token,'ExpoPushToken[for-this-phone]');
   started.resolve();
   return result.promise;
  },'ar',signal));
  await started.promise;
  const app=appLogout(life),ongoing=app.logout();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(app.calls,[['restoring',true]]);
  assert.deepEqual(calls,platform==='android'?[['channel','attendance',4],['permission'],['token','project-id']]:
    [['permission'],['token','project-id']]);
  if(success)result.resolve({ok:true});
  else result.reject(new TypeError('Network failure'));
  await Promise.all([registration,ongoing]);
  assert.deepEqual(app.calls,[['restoring',true],['close account'],['forget login'],
   ['logout',success?'ExpoPushToken[for-this-phone]':'ExpoPushToken[previous]'],['restoring',false]]);
 });
}

test('permission denied and an empty Expo token still permit native logout',async()=>{
 for(const config of [{granted:false,canAskAgain:false},{token:null}]){
  const life=createPushRegistration(), {register}=platformRegistration('android',config);
  await life.register(signal=>register(()=>assert.fail('must not send a missing token'),'en',signal));
  const app=appLogout(life);
  await app.logout();
  assert.deepEqual(app.calls.at(-2),['logout',undefined]);
 }
});

test('logout is bounded if Expo never returns a token, and a late token cannot start registration',async()=>{
 const life=createPushRegistration({logoutTimeout:8}),gate=Promise.withResolvers(),started=Promise.withResolvers();
 const {register}=platformRegistration('android',{getToken:()=>{started.resolve();return gate.promise;}});
 let posts=0;
 const pending=life.register(signal=>register(async()=>{posts++;return {ok:true};},'en',signal));
 await started.promise;
 const app=appLogout(life);
 await app.logout();
 assert.deepEqual(app.calls.at(-2),['logout',undefined]);
 gate.resolve('ExpoPushToken[too-late]');
 await pending;
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(posts,0);
});
