const stages = ['captured','queued','blocked','failed'];
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const scopeKey = scope => 'dawamkom:punch-audit:' + encodeURIComponent(scope.companyId) + ':' + encodeURIComponent(scope.staffId) + ':';

export function createPunchAudit({getScope,storage,send,acknowledge,clock=Date.now,makeId=()=>crypto.randomUUID()}) {
  const memory = new Map();
  let flushing = false;
  let changedDuringFlush = false;

  function store(scope,entry,fromNative=false) {
    if (!scope?.staffId || !scope.companyId || entry.staffId!==scope.staffId || entry.companyId!==scope.companyId ||
        !uuid.test(entry.attemptId) || !['in','out'].includes(entry.kind) || !stages.includes(entry.stage) ||
        !Number.isSafeInteger(entry.capturedAt) || entry.capturedAt<0 || !Number.isSafeInteger(entry.observedAt) || entry.observedAt<0) return;
    const {companyId,staffId,attemptId,kind,capturedAt,observedAt,stage}=entry;
    const body={companyId,staffId,attemptId,kind,capturedAt,observedAt,stage};
    if (typeof entry.reason==='string' && entry.reason) body.reason=entry.reason.replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,240);
    if (['web','ios','android'].includes(entry.platform)) body.platform=entry.platform;
    if (Number.isFinite(entry.latitude) && Math.abs(entry.latitude)<=90 && Number.isFinite(entry.longitude) && Math.abs(entry.longitude)<=180) {
      body.latitude=entry.latitude;
      body.longitude=entry.longitude;
      if (Number.isFinite(entry.accuracy) && entry.accuracy>=0 && entry.accuracy<=1000000) body.accuracy=entry.accuracy;
    }
    const key=scopeKey(scope)+attemptId+':'+stage;
    const value=JSON.stringify({body,fromNative});
    try { storage().setItem(key,value);memory.delete(key); }
    catch { memory.set(key,value); }
    if(flushing)changedDuringFlush=true;
  }

  function begin(kind,capturedAt=clock()) {
    const scope=getScope();
    if (!scope || !['in','out'].includes(kind)) return;
    let attemptId;
    try { attemptId=makeId(); } catch { return; }
    const observe=(stage,reason,coords)=>store(scope,{...scope,attemptId,kind,capturedAt,observedAt:clock(),stage,reason,
      latitude:coords?.latitude,longitude:coords?.longitude,accuracy:coords?.accuracy});
    observe('captured');
    return {attemptId,capturedAt,observe};
  }

  function restore(entries) {
    const scope=getScope();
    if (scope && Array.isArray(entries)) for(const entry of entries) if(entry) store(scope,entry,true);
  }
  function unconfirmedQueued(punch,reason) {
    const scope=getScope();
    if (!scope || punch.queuedStaffId!==scope.staffId) return;
    store(scope,{...scope,kind:punch.kind,attemptId:punch.punchId,capturedAt:punch.capturedAt,observedAt:clock(),
      stage:'failed',reason,latitude:punch.latitude,longitude:punch.longitude,accuracy:punch.accuracy});
  }

  async function flushBatch(scope,sent) {
    const prefix=scopeKey(scope), records=new Map(memory);
    try {
      const local=storage();
      for(let i=0;i<local.length;i++){
        const key=local.key(i);
        if(key?.startsWith(prefix) && !records.has(key)) records.set(key,local.getItem(key));
      }
    } catch { /* In-memory observations can still be delivered when storage is unavailable. */ }
    const pending=[];
    for(const [key,raw] of records){
      if (!key.startsWith(prefix) || !raw || sent.get(key)===raw) continue;
      try {
        const {body,fromNative}=JSON.parse(raw);
        if(body.staffId===scope.staffId && body.companyId===scope.companyId) pending.push({key,raw,body,fromNative});
      } catch { /* An unreadable local record cannot be submitted. */ }
    }
    pending.sort((a,b)=>a.body.capturedAt-b.body.capturedAt || stages.indexOf(a.body.stage)-stages.indexOf(b.body.stage));
    for(const {key,raw,body,fromNative} of pending.slice(0,40)) {
      const current=getScope();
      if(current?.companyId!==scope.companyId || current.staffId!==scope.staffId) return false;
      const response=await send(body);
      if(!response?.ok || response.attemptId!==body.attemptId || response.stage!==body.stage)return false;
      sent.set(key,raw);
      if(memory.get(key)===raw)memory.delete(key);
      try { const local=storage();if(local.getItem(key)===raw)local.removeItem(key); } catch {}
      if (fromNative) acknowledge?.(scope,[{attemptId:body.attemptId,stage:body.stage}]);
    }
    return pending.length>40 || changedDuringFlush;
  }
  async function flush() {
    const scope=getScope();
    if (flushing || !scope) return;
    flushing=true;
    try {
      const sent=new Map();
      do { changedDuringFlush=false; } while(await flushBatch(scope,sent));
    } catch { /* Keep unconfirmed observations for the next foreground or network event. */ }
    finally { flushing=false; }
  }
  return {begin,restore,unconfirmedQueued,flush};
}
