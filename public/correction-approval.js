// The phone holds only unconfirmed intentions. Once acknowledged, the server owns execution.
export function correctionApprovals({storage, scope, send, update, finish, timer = setTimeout, clear = clearTimeout}) {
  const deviceStore = () => typeof storage === 'function' ? storage() : storage;
  const active = new Map();
  let actor;
  const prefix = () => 'dawamkom-correction:' + encodeURIComponent(scope) + ':' + encodeURIComponent(actor) + ':';
  const save = entry => deviceStore().setItem(prefix() + entry.data.key, JSON.stringify(entry.data));
  const current = entry => active.get(entry.data.id) === entry;
  function schedule(entry, delay) {
    clear(entry.timer);
    entry.timer = timer(() => void sync(entry), delay);
  }
  async function sync(entry) {
    if (!current(entry) || entry.busy) return;
    entry.busy = true;
    const {data} = entry;
    try {
      const result = await send({...data,operation:data.operation});
      if (!current(entry)) return;
      if (result.state === 'queued') {
        data.operation = 'status';
        save(entry);
        entry.acknowledged = true;
        entry.failures = 0;
        const remaining = result.runAt == null ? null : Math.max(0,result.runAt-result.now);
        update(data.id,'queued',remaining);
        schedule(entry,remaining == null ? 3500 : Math.min(4500,Math.max(600,remaining+250)));
      } else if (['approved','forwarded','undone','failed'].includes(result.state) || result.terminal) {
        deviceStore().removeItem(prefix() + data.key);
        active.delete(data.id);
        finish(data.id,result.state ?? 'failed',result.error);
      } else if (result.httpStatus === 401) {
        update(data.id,'login');
      } else throw Error('Temporary approval transport failure');
    } catch {
      if (!current(entry)) return;
      entry.failures++;
      update(data.id,entry.acknowledged ? 'checking' : 'waiting');
      schedule(entry, Math.min(30000,1000 * 2 ** Math.min(5,entry.failures-1)));
    } finally { entry.busy = false; }
  }
  function attach(data) {
    const entry = {data,failures:0,acknowledged:data.operation !== 'enqueue'};
    active.set(data.id,entry);
    update(data.id,entry.acknowledged ? 'checking' : 'sending');
    void sync(entry);
  }
  return {
    bind(nextActor) {
      if (nextActor === actor) return;
      for (const entry of active.values()) {clear(entry.timer);update(entry.data.id,'hidden');}
      active.clear();
      actor = nextActor;
      if (!actor) return;
      let keys;
      try { keys = Object.keys(deviceStore()); } catch { return; }
      for (const key of keys) {
        if (!key.startsWith(prefix())) continue;
        try {
          const data = JSON.parse(deviceStore().getItem(key));
          if (data?.actor === actor && key === prefix()+data.key && typeof data.id === 'string') attach(data);
        } catch { /* Ignore an unreadable entry without affecting other decisions. */ }
      }
    },
    approve(id,stage) {
      if (!actor || active.has(id)) return;
      const data = {id,stage,actor,key:crypto.randomUUID(),operation:'enqueue'};
      save({data});
      attach(data);
    },
    undo(id) {
      const entry = active.get(id);
      if (!entry?.acknowledged || entry.data.operation !== 'status') return;
      entry.data.operation = 'undo';
      save(entry);
      update(id,'checking');
      // A status read in flight must not consume a newer undo intention.
      clear(entry.timer);
      active.delete(id);
      attach({...entry.data});
    },
    resume() {
      for (const entry of active.values()) {clear(entry.timer);void sync(entry);}
    }
  };
}
