const queuesByStorage = new WeakMap();

export function createPunchQueue(storage, accountKey) {
  let accounts = queuesByStorage.get(storage);
  if (!accounts) {
    accounts = new Map();
    queuesByStorage.set(storage, accounts);
  }
  if (accounts.has(accountKey)) return accounts.get(accountKey);

  // Preserve the existing format so punches captured by the previous build still sync.
  const key = 'dawamkom:punch-queue:' + accountKey;
  const receiptKey = 'dawamkom:punch-receipts:' + accountKey;
  let writes = Promise.resolve();
  let flushing;
  const freshIds = new Set();
  const read = async name => JSON.parse((await storage.getItem(name)) ?? '[]');
  const persist = async (name, records) => {
    const payload = JSON.stringify(records);
    await storage.setItem(name, payload);
    if (await storage.getItem(name) !== payload) throw new Error('Could not verify punch storage');
  };
  const serial = operation => {
    const result = writes.then(operation);
    writes = result.catch(() => {});
    return result;
  };
  const snapshot = () => serial(async () => {
    const [items, receipts] = await Promise.all([read(key), read(receiptKey)]);
    const completed = new Set(receipts.map(r => r.id));
    return {pending: items.filter(item => !completed.has(item.id)), receipts};
  });

  const queue = {
    snapshot,
    async list() { return (await snapshot()).pending; },
    async last() { return (await snapshot()).pending.at(-1); },
    enqueue(punch) {
      return serial(async () => {
        const items = await read(key);
        const existing = items.find(item => item.id === punch.id);
        if (!existing) {
          await persist(key, [...items, punch]);
          freshIds.add(punch.id);
        }
        else if (JSON.stringify(existing) !== JSON.stringify(punch)) throw new Error('Conflicting punch ID');
      });
    },
    flush(send, onReceipt = () => {}) {
      if (flushing) return flushing;
      flushing = (async () => {
        while (true) {
          const punch = await serial(async () => (await read(key))[0]);
          if (!punch) return;
          let receipt = await serial(async () => (await read(receiptKey)).find(r => r.id === punch.id));
          const recovering = Boolean(receipt);
          if (!receipt) {
            try { receipt = await send(punch, freshIds.delete(punch.id)); } catch { return; }
          }
          if (receipt?.id !== punch.id || !['accepted', 'rejected'].includes(receipt.status)) return;
          if (!recovering && receipt.status === 'accepted' && Date.parse(receipt.punchTime) !== punch.capturedAt) return;
          await serial(async () => {
            const recent = await read(receiptKey);
            if (!recent.some(r => r.id === punch.id)) {
              const {id, kind, capturedAt, shiftStart, shiftEnd, flexible} = punch;
              const record = {id, kind, capturedAt, shiftStart, shiftEnd, flexible,
                status: receipt.status, receivedAt: receipt.receivedAt, punchTime: receipt.punchTime, error: receipt.error};
              // Save the outcome first. If the app closes between writes the next flush finishes removal.
              await persist(receiptKey, [...recent.slice(-127), record]);
            }
            const items = await read(key);
            await storage.setItem(key, JSON.stringify(items.filter(item => item.id !== punch.id)));
          });
          if (!recovering) onReceipt(receipt, punch);
        }
      })().finally(() => { flushing = undefined; });
      return flushing;
    },
  };
  accounts.set(accountKey, queue);
  return queue;
}
