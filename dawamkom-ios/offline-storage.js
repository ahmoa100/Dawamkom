import * as Files from 'expo-file-system/legacy';

const root = Files.documentDirectory + 'offline-attendance-v1/';
const policyPath = root + 'policy.json';
const validId = id => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id);
const validStaff = id => typeof id === 'string' && /^[a-z0-9_-]{1,128}$/i.test(id);
let operations = Promise.resolve();

export function attendanceStorage(task) {
  const next = operations.then(async () => {
    await Files.makeDirectoryAsync(root, {intermediates:true});
    return task();
  });
  operations = next.catch(() => {});
  return next;
}

export async function readPolicy() {
  try { return JSON.parse(await Files.readAsStringAsync(policyPath)); }
  catch { return null; }
}

export async function writePolicy(snapshot) {
  if (!snapshot) return Files.deleteAsync(policyPath, {idempotent:true});
  await Files.writeAsStringAsync(policyPath, JSON.stringify(snapshot));
}

const validPunch = punch => validStaff(punch?.queuedStaffId) && validId(punch?.punchId) &&
  Number.isSafeInteger(punch.capturedAt) && punch.capturedAt > 0 && ['in','out'].includes(punch.kind);
async function readPunchFile(path,staffId,punchId) {
  try {
    const punch=JSON.parse(await Files.readAsStringAsync(path));
    return validPunch(punch) && punch.queuedStaffId===staffId && punch.punchId===punchId ? punch : null;
  } catch { return null; }
}
export async function readPunches(staffId) {
  if (!validStaff(staffId)) return [];
  const prefix=staffId+'.';
  const ids=new Set((await Files.readDirectoryAsync(root)).filter(name=>name.startsWith(prefix) && /\.(json|tmp)$/.test(name))
    .map(name=>name.slice(prefix.length,-(name.endsWith('.json')?5:4))).filter(validId));
  const entries=await Promise.all([...ids].map(async id=>{
    const path=root+prefix+id;
    const saved=await readPunchFile(path+'.json',staffId,id);
    if(saved)return saved;
    const staged=await readPunchFile(path+'.tmp',staffId,id);
    if(staged) {
      try { await Files.moveAsync({from:path+'.tmp',to:path+'.json'}); }
      catch { /* The complete staged record can still be sent. */ }
    }
    return staged;
  }));
  return entries.filter(Boolean).sort((a,b)=>a.capturedAt-b.capturedAt);
}

export async function savePunch(punch) {
  if(!validPunch(punch))throw Error('Invalid buffered punch');
  const path = root + punch.queuedStaffId + '.' + punch.punchId;
  const payload=JSON.stringify(punch);
  const existing=await readPunchFile(path+'.json',punch.queuedStaffId,punch.punchId);
  if(existing){
    const incoming=JSON.parse(payload);
    if(Object.keys(existing).length!==Object.keys(incoming).length ||
       Object.keys(incoming).some(key=>existing[key]!==incoming[key]))throw Error('Conflicting buffered punch');
    return;
  }
  await Files.writeAsStringAsync(path + '.tmp',payload);
  await Files.moveAsync({from:path + '.tmp',to:path + '.json'});
  if(await Files.readAsStringAsync(path+'.json')!==payload)throw Error('Could not verify saved punch');
}

export async function removePunches(staffId, ids) {
  if (!validStaff(staffId) || !Array.isArray(ids)) return;
  await Promise.all(ids.filter(validId).flatMap(id=>['.json','.tmp'].map(suffix=>
    Files.deleteAsync(root+staffId+'.'+id+suffix,{idempotent:true}))));
}

const auditStages = new Set(['captured','queued','blocked','failed']);
function auditDirectory(companyId, staffId) {
  if (!validStaff(staffId) || !(validId(companyId) || companyId === 'unscoped')) throw Error('Invalid attempt scope');
  return root + 'attempts/' + companyId + '/' + staffId + '/';
}
function auditFilename({attemptId,stage}) {
  if (!validId(attemptId) || !auditStages.has(stage)) throw Error('Invalid attempt stage');
  return attemptId + '.' + stage + '.json';
}

// Separate immutable stage files keep an acknowledgement from deleting a later outcome.
export async function saveAttempt(entry) {
  const dir = auditDirectory(entry.companyId, entry.staffId);
  const file = dir + auditFilename(entry);
  await Files.makeDirectoryAsync(dir, {intermediates:true});
  if ((await Files.getInfoAsync(file)).exists) return;
  await Files.writeAsStringAsync(file + '.tmp', JSON.stringify(entry));
  await Files.moveAsync({from:file + '.tmp',to:file});
}

async function* storedAttempts(companyId, staffId) {
  const dir = auditDirectory(companyId,staffId);
  if (!(await Files.getInfoAsync(dir)).exists) return;
  const files = (await Files.readDirectoryAsync(dir)).filter(name => name.endsWith('.json') || name.endsWith('.json.tmp')).sort();
  for (const name of files) {
    let entry;
    try {
      entry = JSON.parse(await Files.readAsStringAsync(dir + name));
      const finalName = auditFilename(entry);
      if (entry.companyId !== companyId || entry.staffId !== staffId) continue;
      if (name === finalName + '.tmp') {
        if ((await Files.getInfoAsync(dir + finalName)).exists) continue;
        await Files.moveAsync({from:dir + name,to:dir + finalName});
      } else if (name !== finalName) continue;
    } catch { continue; }
    yield entry;
  }
}

// Legacy offline snapshots have no tenant ID. A UUID in both punch histories proves the tenant before transfer.
export async function bindLegacyAttempts(companyId, staffId, punches) {
  if (!validId(companyId)) return;
  const confirmed = new Set(punches.map(punch => punch.punchId).filter(validId));
  if (!confirmed.size) return;
  for await (const entry of storedAttempts('unscoped',staffId)) {
    const {scopePunchId,...rest} = entry;
    if (!confirmed.has(scopePunchId) && !confirmed.has(entry.attemptId)) continue;
    await saveAttempt({...rest,companyId});
    await Files.deleteAsync(auditDirectory('unscoped',staffId) + auditFilename(entry), {idempotent:true});
  }
}

export async function readAttempts(companyId, staffId) {
  if (!validId(companyId)) return [];
  const entries = [];
  for await (const entry of storedAttempts(companyId,staffId)) {
    entries.push(entry);
    if (entries.length === 40) break;
  }
  return entries;
}

export async function acknowledgeAttempts(companyId, staffId, entries) {
  if (!validId(companyId) || !Array.isArray(entries)) return;
  const dir = auditDirectory(companyId,staffId);
  const files = entries.slice(0,40).map(entry => dir + auditFilename(entry));
  await Promise.all(files.map(file => Files.deleteAsync(file,{idempotent:true})));
}

