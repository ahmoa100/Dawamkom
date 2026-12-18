import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const companyId = '11111111-1111-4111-8111-111111111111';
const otherCompanyId = '22222222-2222-4222-8222-222222222222';
const primary = {id:'primary',name:'Workplace',latitude:28.4,longitude:36.4,radius:100};
const secondary = {id:'secondary',name:'Workplace',latitude:28.6,longitude:36.6,radius:150};
const staffToken = 'a'.repeat(64), managerToken = 'b'.repeat(64), otherManagerToken = 'c'.repeat(64);
const ownerToken = 'd'.repeat(64);
const generalManagerToken = 'e'.repeat(64);
const generalManagerRole = 'مدير عام';
const fixtureConsent = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const enabledWithoutRegion = {enabled:true,consentVersion:fixtureConsent,geofence:null};
const noon = '2026-12-08T12:00:00+03:00';
const morning = '2026-12-08T07:30:00+03:00';
const sessionCookie = token => `dawamkom_employee=${token}; dawamkom_employee_session=${token}`;
const hash = value => createHash('sha256').update(value).digest('hex');

async function startFixture(t, {from = morning, period = {}, anywhere = false, staffEnabled = true,
  allowlist = companyId, secondOwnerActive = true, withGeneralManager = false} = {}) {
  const root = path.resolve(import.meta.dirname,'..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'dawamkom-shift-geofence-'));
  let child;
  t.after(async () => {
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill();
      await once(child,'close');
    }
    assert.equal(path.dirname(dir),path.resolve(os.tmpdir()));
    fs.rmSync(dir,{recursive:true,force:true});
  });
  for (const file of fs.readdirSync(root).filter(file => file.endsWith('.mjs'))) {
    fs.copyFileSync(path.join(root,file),path.join(dir,file));
  }
  fs.cpSync(path.join(root,'public'),path.join(dir,'public'),{recursive:true});
  const clockFile = path.join(dir,'clock.txt');
  const setTime = time => fs.writeFileSync(clockFile,String(Date.parse(time)));
  setTime(from);
  const clock = path.join(dir,'fixture-clock.mjs');
  fs.writeFileSync(clock,`import fs from 'node:fs'; const RealDate=Date;
    const now=()=>Number(fs.readFileSync(${JSON.stringify(clockFile)},'utf8'));
    globalThis.Date=class extends RealDate { constructor(...args) { super(...(args.length ? args : [now()])); }
      static now() { return now(); } };`);
  const account = token => ({passwordHash:'fictional',browser:hash(token),sessionHash:hash(token),
    employeeSessionExpires:Date.parse(from)+3*86400000});
  const monitoring = staffEnabled ? {shiftGeofenceEnabled:true,shiftGeofenceConsentVersion:fixtureConsent} : {};
  const workspace = {company:'Fictional Company', staffRoles:['Employee','Manager'],jobTitles:[],
    staff:[{id:'staff',name:'Sample Employee',nameAr:'موظف تجريبي',role:'Employee',status:'Active',
      branchId:primary.id,managerId:'manager',periodIds:['work'],account:account(staffToken),
      attendanceMethods:{company:true,anywhere},...monitoring},
    {id:'manager',name:'Direct manager',role:'Manager',status:'Active',branchId:primary.id,account:account(managerToken)},
    {id:'other-manager',name:'Other manager',role:'Manager',status:'Active',branchId:primary.id,jobTitle:'General manager',
      email:'other@example.com',account:account(otherManagerToken)},
    {id:'owner-manager',name:'Owner manager',role:'Manager',status:'Active',branchId:primary.id,
      email:'OWNER@example.com',jobTitle:'مدير عام'}],
    locations:[{...primary,additionalLocations:[secondary]}],requests:[],punches:[],
    workSchedule:{days:[0,1,2,3,4,5,6]},
    workPeriods:[{id:'work',name:'Work',kind:'fixed',start:'07:30',end:'15:30',...period}],
    workAssignments:[],leaveTypes:[],punchFromAnywhere:false};
  if (withGeneralManager) {
    workspace.staffRoles.push(generalManagerRole);
    workspace.rolePermissions = {
      Manager: {managePermissions:true},
      [generalManagerRole]: {administrator:true,values:{staffEdit:true}},
    };
    workspace.locations.push({id:'different-branch',name:'Outside assigned General Manager scope'});
    workspace.staff.push(
      {id:'scoped-gm',name:'Scoped General Manager',role:generalManagerRole,status:'Active',
        branchId:primary.id,roleBranchIds:{[generalManagerRole]:[primary.id]},email:'gm@example.test',
        jobTitle:'Service Manager',account:account(generalManagerToken)},
      {id:'other-branch-staff',name:'Other Branch Employee',role:'Employee',status:'Active',
        branchId:'different-branch',email:'other-branch-staff@example.test'});
  }
  const fixture = path.join(dir,'.dawamkom-partners.json');
  fs.writeFileSync(fixture,JSON.stringify({partners:[companyId,otherCompanyId].map(id =>
    ({id,name:'Fictional Company',email:'owner@example.com',workspace:id === companyId || secondOwnerActive ? workspace :
      {...workspace,staff:workspace.staff.map(person => person.id === 'owner-manager' ? {...person,status:'Removed'} : person)},
      account:{sessionHash:hash(ownerToken),sessionExpires:Date.parse(from)+3*86400000}})),
  profile:{name:'Fixture'},demoCompanyStatus:'deleted'}));
  const env = {...process.env,PORT:'0',DAWAMAK_HOST:'127.0.0.1',DAWAMAK_RUNTIME_MODE:'preview',
    DAWAMAK_SHIFT_GEOFENCE_COMPANIES:allowlist};
  for (const key of Object.keys(env)) {
    if (/AWS|STORAGE|SES|MAIL|OAUTH|GOOGLE|VAPID|PUSH|BOOTSTRAP|SAMPLE/.test(key) || key === 'DAWAMAK_PORT') delete env[key];
  }
  child = spawn(process.execPath,['--import',pathToFileURL(clock).href,'server.mjs'],{cwd:dir,env,stdio:['ignore','pipe','pipe']});
  const port = await new Promise((resolve,reject) => {
    const timeout = setTimeout(() => reject(Error('Server startup timed out')),20000);
    child.stdout.on('data',chunk => {
      const match = String(chunk).match(/port (\d+)/);
      if (match) { clearTimeout(timeout); resolve(match[1]); }
    });
    child.once('exit',code => { clearTimeout(timeout); reject(Error('Fixture server exited '+code)); });
  });
  const api = async (route, {body,token = staffToken,workspaceId = companyId,capable = true} = {}) => {
    const headers = {...(token ? {Cookie:token === ownerToken ? `dawamkom_company=${ownerToken}` : sessionCookie(token)} : {}),
      ...(capable ? {'X-Dawamkom-Shift-Geofence':'1'} : {}),
      ...(body === undefined ? {} : {'Content-Type':'application/json'})};
    const response = await fetch(`http://127.0.0.1:${port}/company/${workspaceId}/api/${route}`,{
      headers,method:body === undefined ? 'GET' : 'POST',body:body === undefined ? undefined : JSON.stringify(body)});
    return {status:response.status,body:await response.json()};
  };
  const punch = (kind,site = secondary,workspaceId) => api('employee/punch',{workspaceId,
    body:site ? {kind,latitude:site.latitude,longitude:site.longitude,accuracy:5} : {kind}});
  const geofence = async () => (await api('employee/shift-geofence')).body;
  const exit = (id,observedAt,options) => api('employee/shift-geofence/exit',{body:{id,observedAt},...options});
  const savedWorkspace = () => JSON.parse(fs.readFileSync(fixture,'utf8')).partners.find(item => item.id === companyId).workspace;
  return {api,geofence,exit,punch,setTime,savedWorkspace};
}

test('worksite exits are scoped to the accepted location, active account and direct manager, with one alert per shift', async t => {
  const {api,geofence,exit,punch,setTime,savedWorkspace} = await startFixture(t);
  assert.deepEqual(await geofence(),enabledWithoutRegion);
  assert.equal((await api('employee/shift-geofence',{token:null})).status,401);
  assert.equal((await punch('in',{latitude:29,longitude:36})).status,400);
  assert.deepEqual(await geofence(),enabledWithoutRegion);
  const checkIn = {kind:'in',punchId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',capturedAt:Date.parse(morning),
    queuedStaffId:'staff',companyId,latitude:secondary.latitude,longitude:secondary.longitude,accuracy:5};
  const sendCheckIn = () => api('employee/punch-delivery',{body:checkIn});
  assert.equal((await sendCheckIn()).body.receipt.status,'accepted');
  assert.equal((await sendCheckIn()).body.receipt.status,'accepted');
  assert.equal(savedWorkspace().punches.length,1);
  const {geofence:region} = await geofence();
  assert.deepEqual({...region,id:undefined},{id:undefined,latitude:secondary.latitude,longitude:secondary.longitude,
    radius:secondary.radius,endsAt:Date.parse('2026-12-08T15:30:00+03:00'),employeeId:'staff',workspaceId:companyId});
  assert.deepEqual((await api('employee/session')).body.shiftGeofence,{...enabledWithoutRegion,geofence:region});
  assert.equal((await api('employee/session',{capable:false})).body.shiftGeofence,undefined);
  assert.deepEqual((await api('employee/shift-geofence',{capable:false})).body,{enabled:false,geofence:null});

  setTime(noon);
  const at = Date.parse(noon);
  assert.equal((await exit(region.id,at,{token:null})).status,401);
  assert.equal((await exit(region.id,at,{capable:false})).status,400);
  assert.equal((await exit(region.id,'not a timestamp')).status,400);
  assert.deepEqual((await exit(region.id,at,{workspaceId:otherCompanyId})).body,{accepted:false});
  assert.deepEqual((await exit(region.id,at,{token:otherManagerToken})).body,{accepted:false});
  assert.deepEqual((await exit(region.id,Date.parse(morning)-1)).body,{accepted:false});
  const punchesBefore = savedWorkspace().punches;
  const responses = await Promise.all([exit(region.id,at),exit(region.id,at)]);
  assert.deepEqual(responses.map(({body}) => body.duplicate).sort(),[true,undefined]);
  assert.ok(responses.every(({status,body}) => status === 200 && body.accepted));
  const saved = savedWorkspace();
  assert.deepEqual(saved.punches,punchesBefore);
  assert.equal(saved.shiftGeofenceAlerts.length,1);
  assert.equal(saved.shiftGeofenceAlerts[0].managerId,'manager');
  assert.equal(saved.shiftGeofenceAlerts[0].latitude,undefined);
  for (const route of ['employee/session','requests?view=summary']) {
    const {body} = await api(route,{token:managerToken});
    assert.deepEqual(body.shiftGeofenceAlerts,[{id:saved.shiftGeofenceAlerts[0].id,
      bodyAr:saved.shiftGeofenceAlerts[0].bodyAr,bodyEn:'Sample Employee left the work area (Workplace).',
      createdAt:new Date(at).toISOString()}]);
    assert.deepEqual((await api(route,{token:otherManagerToken})).body.shiftGeofenceAlerts,[]);
  }
  const state = (await api('state',{token:managerToken})).body;
  assert.equal(state.shiftGeofenceArrivals,undefined);
  assert.equal(state.shiftGeofenceAlerts,undefined);

  setTime('2026-12-08T15:00:00+03:00');
  assert.equal((await punch('out')).body.saved,true);
  assert.deepEqual(await geofence(),enabledWithoutRegion);
  assert.deepEqual((await exit(region.id,at)).body,{accepted:false});
  assert.deepEqual(savedWorkspace().shiftGeofenceArrivals,[]);
});

test('overnight geofences remain active across Riyadh midnight and stop at scheduled end', async t => {
  const started = '2026-12-08T22:00:00+03:00';
  const end = '2026-12-09T06:00:00+03:00';
  const {geofence,punch,setTime,exit} = await startFixture(t,{from:started,period:{start:'22:00',end:'06:00'}});
  assert.equal((await punch('in')).body.saved,true);
  const {geofence:region} = await geofence();
  assert.equal(region.endsAt,Date.parse(end));
  const overnight = '2026-12-09T01:00:00+03:00';
  setTime(overnight);
  assert.equal((await geofence()).geofence.id,region.id);
  setTime(end);
  assert.deepEqual(await geofence(),enabledWithoutRegion);
  assert.deepEqual((await exit(region.id,Date.parse(overnight))).body,{accepted:false});
});

test('flexible shifts use the configured work area and end of their shift window', async t => {
  const end = '2026-12-08T22:00:00+03:00';
  const {geofence,punch,setTime} = await startFixture(t,{from:noon,period:{kind:'flexible',duration:480,end:'22:00'}});
  assert.equal((await punch('in')).body.saved,true);
  assert.equal((await geofence()).geofence.endsAt,Date.parse(end));
  setTime(end);
  assert.equal((await geofence()).geofence,null);
});

test('confirmed monitoring interruptions go only to the account owner staff profile', async t => {
  const {api,geofence,punch,exit,setTime,savedWorkspace} = await startFixture(t);
  assert.equal((await punch('in')).body.saved,true);
  const {geofence:region} = await geofence();
  const observedAt = Date.parse(noon);
  const report = (kind, options = {}) => api('employee/shift-geofence/exit',{
    ...options,body:{id:region.id,kind,observedAt,...options.body}});
  setTime(noon);
  assert.deepEqual((await report('unavailable')).body,{accepted:false});
  assert.equal(savedWorkspace().shiftGeofenceAlerts,undefined);
  assert.deepEqual((await report('registered',{workspaceId:otherCompanyId})).body,{accepted:false});
  assert.deepEqual((await report('registered')).body,{accepted:true});
  assert.deepEqual((await report('registered')).body,{accepted:true,duplicate:true});
  assert.equal(savedWorkspace().shiftGeofenceAlerts,undefined);
  assert.deepEqual((await report('unavailable',{body:{observedAt:observedAt-1}})).body,{accepted:false});

  const punchesBefore = savedWorkspace().punches;
  assert.deepEqual((await report('unavailable',{body:{reason:'revoked',latitude:1,longitude:1}})).body,{accepted:true});
  assert.deepEqual((await report('unavailable')).body,{accepted:true,duplicate:true});
  assert.deepEqual((await exit(region.id,observedAt)).body,{accepted:true});
  assert.deepEqual((await exit(region.id,observedAt)).body,{accepted:true,duplicate:true});
  const saved = savedWorkspace();
  assert.deepEqual(saved.punches,punchesBefore);
  assert.equal(saved.shiftGeofenceAlerts.length,1);
  assert.equal(saved.shiftGeofenceInterruptions.length,1);
  const interruption = saved.shiftGeofenceInterruptions[0];
  assert.equal(interruption.reason,undefined);
  assert.equal(interruption.latitude,undefined);
  assert.equal(interruption.longitude,undefined);
  const route = 'shift-geofence/staff?staffId=staff';
  assert.equal((await api(route,{token:managerToken})).status,403);
  assert.equal((await api(route,{token:staffToken})).status,401);
  const {body:owner} = await api(route,{token:ownerToken});
  assert.deepEqual(owner.interruptions,[{id:interruption.id,createdAt:new Date(observedAt).toISOString(),siteName:'Workplace',siteNameEn:'Workplace'}]);
  assert.deepEqual((await api('shift-geofence/staff?staffId=other-manager',{token:ownerToken})).body.interruptions,[]);
  assert.deepEqual((await api(route,{token:ownerToken,workspaceId:otherCompanyId})).body.interruptions,[]);
  for (const managerRoute of ['requests?view=summary','employee/session']) {
    const managerFeed = (await api(managerRoute,{token:managerToken})).body.shiftGeofenceAlerts;
    assert.equal(managerFeed.length,1);
    assert.equal(managerFeed[0].bodyEn,'Sample Employee left the work area (Workplace).');
  }
  assert.deepEqual((await api('employee/session',{token:otherManagerToken})).body.shiftGeofenceAlerts,[]);
  assert.equal((await api('state',{token:ownerToken})).body.shiftGeofenceInterruptions,undefined);
  setTime('2026-12-08T15:30:00+03:00');
  assert.deepEqual((await report('unavailable')).body,{accepted:false});
});

test('anywhere punches never register a region, and non-pilot workspaces remain disabled', async t => {
  const {api,geofence,punch,savedWorkspace} = await startFixture(t,{anywhere:true});
  assert.equal((await punch('in',null)).body.saved,true);
  assert.equal((await punch('in',null,otherCompanyId)).body.saved,true);
  assert.deepEqual(await geofence(),enabledWithoutRegion);
  const other = await api('employee/shift-geofence',{workspaceId:otherCompanyId});
  assert.deepEqual(other.body,{enabled:false,geofence:null});
  assert.equal(savedWorkspace().shiftGeofenceArrivals,undefined);
});

test('only the canonical active General Manager can opt one staff member in and revoke their existing consent generation', async t => {
  const {api,geofence,punch,exit,setTime,savedWorkspace} = await startFixture(t,{staffEnabled:false,allowlist:'',secondOwnerActive:false});
  const clockIns = () => savedWorkspace().punches;
  const change = (staffId,enabled,token = ownerToken,workspaceId) => api('shift-geofence/staff',{token,workspaceId,body:{staffId,enabled}});
  const off = {enabled:false,geofence:null};
  const ownerProfile = (staffId, options) => api('shift-geofence/staff?staffId='+staffId,{token:ownerToken,...options});
  assert.deepEqual(await geofence(),{enabled:false,geofence:null});
  assert.equal((await api('state',{token:ownerToken})).body.canManageShiftGeofence,true);
  assert.equal((await api('state',{token:managerToken})).body.canManageShiftGeofence,false);
  assert.equal((await change('staff',true,managerToken)).status,403);
  assert.equal((await change('staff',true,otherManagerToken)).status,403);
  assert.equal((await ownerProfile('staff',{token:otherManagerToken})).status,403);
  assert.equal((await change('staff',true,staffToken)).status,401);
  assert.equal((await change('staff',true,ownerToken,otherCompanyId)).status,403);
  assert.equal((await ownerProfile('staff',{workspaceId:otherCompanyId})).status,403);
  assert.equal((await change('unknown',true)).status,404);
  assert.equal((await change('staff','true')).status,400);
  const forged = await api('staff/update',{token:managerToken,
    body:{staffId:'staff',shiftGeofenceEnabled:true,shiftGeofenceConsentVersion:'forged'}});
  assert.equal(forged.status,200,JSON.stringify(forged));
  assert.deepEqual(await geofence(),off);
  const {body:first} = await change('staff',true);
  assert.equal(first.enabled,true);
  assert.match(first.consentVersion,/^[a-f0-9-]{36}$/);
  assert.deepEqual((await change('staff',true)).body,first);
  assert.deepEqual((await ownerProfile('staff')).body,{enabled:true,interruptions:[]});
  assert.deepEqual((await ownerProfile('other-manager')).body,{enabled:false,interruptions:[]});
  const managerStaff = (await api('state',{token:managerToken})).body.staff.find(person => person.id === 'staff');
  assert.equal(managerStaff.shiftGeofenceEnabled,undefined);
  assert.equal(managerStaff.shiftGeofenceConsentVersion,undefined);
  assert.equal((await api('state',{token:ownerToken})).body.staff.find(person => person.id === 'staff').shiftGeofenceEnabled,undefined);
  assert.deepEqual(await geofence(),{enabled:true,consentVersion:first.consentVersion,geofence:null});
  assert.deepEqual(clockIns(),[]);
  assert.equal((await punch('in')).body.saved,true);
  const {geofence:region} = await geofence();
  assert.equal(region.radius,secondary.radius);
  const previous = clockIns();
  assert.deepEqual((await change('staff',false)).body,{staffId:'staff',enabled:false,consentVersion:null});
  assert.deepEqual(await geofence(),off);
  assert.deepEqual((await exit(region.id,Date.parse(morning))).body,{accepted:false});
  const {body:second} = await change('staff',true);
  assert.notEqual(second.consentVersion,first.consentVersion);
  assert.deepEqual(await geofence(),{enabled:true,consentVersion:second.consentVersion,geofence:null});
  assert.deepEqual((await exit(region.id,Date.parse(morning))).body,{accepted:false});
  assert.deepEqual(clockIns(),previous);
  setTime('2026-12-09T07:30:00+03:00');
  assert.equal((await punch('in')).body.saved,true);
  assert.notEqual((await geofence()).geofence.id,region.id);
});

test('a signed-in General Manager role manages monitoring only within its assigned staff branches', async t => {
  const {api,geofence,savedWorkspace} = await startFixture(t,{staffEnabled:false,withGeneralManager:true});
  const staffing = (staffId,token) => api('shift-geofence/staff?staffId='+staffId,{token});
  const change = (staffId,enabled,token) => api('shift-geofence/staff',{token,body:{staffId,enabled}});
  const gmState = await api('state?view=staff',{token:generalManagerToken});
  assert.equal(gmState.status,200);
  assert.equal(gmState.body.isCompanyOwner,false);
  assert.equal(gmState.body.canManageShiftGeofence,true);
  assert.ok(gmState.body.staff.some(person => person.id === 'staff'));
  assert.ok(!gmState.body.staff.some(person => person.id === 'other-branch-staff'));
  assert.deepEqual(await staffing('staff',generalManagerToken),{status:200,body:{enabled:false,interruptions:[]}});
  assert.equal((await staffing('other-branch-staff',ownerToken)).status,200);
  assert.equal((await staffing('other-branch-staff',generalManagerToken)).status,403);
  assert.equal((await change('other-branch-staff',true,generalManagerToken)).status,403);

  const enabled = await change('staff',true,generalManagerToken);
  assert.equal(enabled.status,200,JSON.stringify(enabled));
  assert.equal(enabled.body.enabled,true);
  assert.match(enabled.body.consentVersion,/^[a-f0-9-]{36}$/);
  assert.deepEqual(await geofence(),{enabled:true,consentVersion:enabled.body.consentVersion,geofence:null});
  assert.deepEqual(await staffing('staff',generalManagerToken),{status:200,body:{enabled:true,interruptions:[]}});
  assert.equal(savedWorkspace().staff.find(person => person.id === 'other-branch-staff').shiftGeofenceEnabled,undefined);
  assert.equal((await change('staff',false,generalManagerToken)).status,200);
  assert.deepEqual(await geofence(),{enabled:false,geofence:null});

  assert.equal((await api('state?view=staff',{token:otherManagerToken})).body.canManageShiftGeofence,false);
  assert.equal((await staffing('staff',otherManagerToken)).status,403);
  assert.equal((await change('staff',true,otherManagerToken)).status,403);
});

test('a delegated contract editor cannot take ownership of the General Manager permission role or account', async t => {
  const {api,savedWorkspace} = await startFixture(t,{withGeneralManager:true});
  const managerAction = (route,body) => api(route,{token:managerToken,body});
  const originalStaff = savedWorkspace().staff;
  const staffRole = (staffId,permissionRole,expectedPermissionRole) => managerAction('staff/update',{
    staffId,permissionRole,expectedPermissionRole,
  });
  const password = 'Fixture!Password1';

  assert.equal((await staffRole('manager',generalManagerRole,'Manager')).status,403);
  assert.equal((await staffRole('staff',generalManagerRole,'Employee')).status,403);
  assert.equal((await staffRole('scoped-gm','Employee',generalManagerRole)).status,403);
  assert.equal((await managerAction('staff',{permissionRole:generalManagerRole,branchId:primary.id})).status,403);
  assert.equal((await managerAction('staff/update',{staffId:'scoped-gm',email:'changed@example.test'})).status,403);
  assert.equal((await managerAction('staff/password',{staffId:'scoped-gm',password,confirmation:password})).status,403);
  assert.equal((await managerAction('staff/recovery-link',{staffId:'scoped-gm'})).status,403);
  assert.equal((await managerAction('staff/activation-link',{staffId:'scoped-gm'})).status,403);
  assert.deepEqual(savedWorkspace().staff,originalStaff);
  assert.equal((await api('state?view=staff',{token:generalManagerToken})).body.canManageShiftGeofence,true);
});
