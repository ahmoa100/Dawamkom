// The device keeps unsent decisions. Once acknowledged, the server owns execution and Undo.
export function createReviewOutbox({storage, scope, actor, send, update, finish, uuid,
  later = setTimeout, cancel = clearTimeout}) {
  const prefix = 'dawamkom-review:' + encodeURIComponent(scope) + ':' + encodeURIComponent(actor) + ':';
  const entries = new Map();
  let stopped = false;
  let hydration;
  let hydrated = false;
  const current = item => !stopped && entries.get(item.data.id) === item;
  const persist = item => storage.setItem(prefix + item.data.key, JSON.stringify(item.data));
  const show = () => { if (!stopped) update([...entries.values()].filter(item => item.saved)
    .map(item => ({id: item.data.id, state: item.state, deadline: item.deadline}))); };
  const wait = (item, delay) => {
    cancel(item.timer);
    if (current(item)) item.timer = later(() => { void sync(item); }, delay);
  };
  async function sync(item) {
    if (!current(item) || !item.saved || item.busy) return;
    item.busy = true;
    const operation = item.data.operation;
    try {
      const result = await send({...item.data});
      if (!current(item) || operation !== item.data.operation) return;
      if (result.state === 'queued') {
        if (operation !== 'undo') item.data.operation = 'status';
        item.state = operation === 'undo' ? 'checking' : 'queued';
        item.deadline = result.runAt == null ? null : Date.now() + Math.max(0, result.runAt - result.now);
        await persist(item);
        show();
        wait(item, item.deadline == null ? 2000 : Math.max(500, Math.min(4000, item.deadline - Date.now() + 150)));
      } else if (['approved','forwarded','declined','undone','failed'].includes(result.state) ||
          result.terminal || [400,403,404].includes(result.status)) {
        await storage.removeItem(prefix + item.data.key);
        if (!current(item)) return;
        entries.delete(item.data.id); show();
        finish(result.state || 'failed', result.error);
      } else {
        item.state = result.status === 401 ? 'login' : (operation === 'enqueue' ? 'waiting' : 'checking');
        show(); wait(item, 5000);
      }
    } catch {
      if (current(item)) { item.state = operation === 'enqueue' ? 'waiting' : 'checking'; show(); wait(item, 5000); }
    } finally { item.busy = false; }
  }
  function restore() {
    if (!hydration && !stopped) hydration = (async () => {
      const keys = (await storage.getAllKeys()).filter(key => key.startsWith(prefix));
      const stored = await Promise.all(keys.map(key => storage.getItem(key)));
      const restoredIds = new Set();
      for (const value of stored) {
        if (!value || stopped) continue;
        let data;
        try { data = JSON.parse(value); } catch { continue; }
        if (data?.actor !== actor || !data.id || !data.key || entries.has(data.id)) continue;
        const item = {data, saved: true, state: data.operation === 'enqueue' ? 'waiting' : 'checking'};
        restoredIds.add(data.id);
        entries.set(data.id, item);
        void sync(item);
      }
      if (stored.length && !stopped) show();
      hydrated = true;
      return restoredIds;
    })().catch(error => { hydration = undefined; throw error; });
    return hydration ?? Promise.resolve();
  }
  return {
    restore,
    async decide(request, status, rejectionNote) {
      const wasHydrating = !hydrated;
      const restoredIds = await restore();
      if (stopped || entries.has(request.id) || (wasHydrating && restoredIds.has(request.id))) return;
      const data = {actor, id: request.id, stage: request.approvalIndex ?? 0, key: uuid(),
        operation: 'enqueue', status, ...(request.browser && {browser: true, staffId: request.staffId}),
        ...(status === 'Declined' && {rejectionNote: rejectionNote || ''}),
        correctionApproval: request.type === 'Missed punch' && status === 'Approved' && !request.browser};
      const item = {data, state: 'sending', saved: false};
      entries.set(data.id, item);
      try { await persist(item); }
      catch (error) { entries.delete(data.id); throw error; }
      item.saved = true; show(); void sync(item);
    },
    async undo(id) {
      const old = entries.get(id);
      if (!old || old.state !== 'queued' || (old.deadline != null && old.deadline <= Date.now())) return;
      cancel(old.timer);
      const item = {data: {...old.data, operation: 'undo'}, state: 'checking', saved: false};
      entries.set(id, item);
      try { await persist(item); }
      catch (error) { entries.set(id, old); wait(old, 0); throw error; }
      item.saved = true; show(); void sync(item);
    },
    async resume() {
      if (!hydrated) return restore();
      if (!stopped) for (const item of entries.values()) { cancel(item.timer); void sync(item); }
    },
    stop() { stopped = true; for (const item of entries.values()) cancel(item.timer); },
  };
}
