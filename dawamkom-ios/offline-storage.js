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

export async function readPunches(staffId) {
  if (!validStaff(staffId)) return [];
  const files = (await Files.readDirectoryAsync(root)).filter(name => name.startsWith(staffId + '.') && name.endsWith('.json'));
  const entries = await Promise.all(files.map(async name => {
    try { return JSON.parse(await Files.readAsStringAsync(root + name)); }
    catch { return null; }
  }));
  return entries.filter(punch => punch?.queuedStaffId === staffId && validId(punch.punchId))
    .sort((a,b) => a.capturedAt - b.capturedAt);
}

export async function savePunch(punch) {
  if (!validStaff(punch?.queuedStaffId) || !validId(punch?.punchId) || !Number.isSafeInteger(punch.capturedAt)) {
    throw new Error('Invalid buffered punch');
  }
  const path = root + punch.queuedStaffId + '.' + punch.punchId;
  if ((await Files.getInfoAsync(path + '.json')).exists) return;
  await Files.writeAsStringAsync(path + '.tmp', JSON.stringify(punch));
  await Files.moveAsync({from:path + '.tmp',to:path + '.json'});
}

export async function removePunches(staffId, ids) {
  if (!validStaff(staffId) || !Array.isArray(ids)) return;
  await Promise.all(ids.filter(validId).map(id => Files.deleteAsync(root + staffId + '.' + id + '.json', {idempotent:true})));
}

