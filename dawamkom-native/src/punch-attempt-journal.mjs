// These are observations of a button press. Only the separate punch API records attendance.
const journals = new WeakMap();
const order = ['captured', 'queued', 'blocked', 'failed'];

export function createPunchAttemptJournal(storage, scope, staffId) {
  if (!scope || !staffId) throw new Error('A signed-in employee is required');
  let accounts = journals.get(storage);
  if (!accounts) { accounts = new Map(); journals.set(storage, accounts); }
  const prefix = 'dawamkom:punch-attempt:v1:' + JSON.stringify([scope, staffId]) + ':';
  if (accounts.has(prefix)) return accounts.get(prefix);

  // Keep one small record per stage. An app killed during GPS leaves an original
  // captured observation; it must never be converted into a payroll punch on retry.
  const fallback = new Map();
  let io = Promise.resolve(), flushing;
  function serial(task) {
    const next = io.then(task);
    io = next.catch(() => {});
    return next;
  }
  const journal = {
    record(attempt, stage, reason, coords) {
      const {attemptId, kind, capturedAt, platform} = attempt;
      const event = {attemptId, queuedStaffId:staffId, kind, capturedAt, observedAt:Date.now(), stage, platform};
      if (reason) event.reason = String(reason).slice(0,320);
      if (Number.isFinite(coords?.latitude) && Math.abs(coords.latitude) <= 90 &&
          Number.isFinite(coords?.longitude) && Math.abs(coords.longitude) <= 180) {
        event.latitude = coords.latitude;
        event.longitude = coords.longitude;
        if (Number.isFinite(coords.accuracy) && coords.accuracy >= 0) event.accuracy = coords.accuracy;
      }
      const key = prefix + attemptId + ':' + stage;
      return serial(async () => {
        try { await storage.setItem(key, JSON.stringify(event)); fallback.delete(key); }
        catch { fallback.set(key,event); }
      });
    },
    flush(send) {
      if (flushing) return flushing;
      flushing = (async () => {
        const keys = await serial(async () => {
          const disk = await storage.getAllKeys().catch(() => []);
          return [...new Set([...disk.filter(key => key.startsWith(prefix)), ...fallback.keys()])];
        });
        // If a tap accumulated multiple observations offline, deliver capture first.
        keys.sort((a,b) => {
          const idA=a.slice(0,a.lastIndexOf(':')), idB=b.slice(0,b.lastIndexOf(':'));
          return idA.localeCompare(idB) || order.indexOf(a.slice(idA.length+1))-order.indexOf(b.slice(idB.length+1));
        });
        for (const key of keys) {
          const event = await serial(async () => fallback.get(key) ?? JSON.parse(await storage.getItem(key) || 'null'));
          if (!event || event.queuedStaffId !== staffId) continue;
          const reply = await send(event);
          // Preserve an individually invalid observation without starving other taps.
          if ([400,413,422].includes(reply?.status)) continue;
          if (!(reply?.ok && reply.attemptId === event.attemptId && reply.stage === event.stage)) return;
          await serial(async () => { await storage.removeItem(key); fallback.delete(key); });
        }
      })().finally(() => { flushing = undefined; });
      return flushing;
    },
  };
  accounts.set(prefix,journal);
  return journal;
}
