export function createPunchQueue(storage, accountKey) {
  const key = 'dawamkom:punch-queue:' + accountKey;
  let writes = Promise.resolve();
  let flushing;

  const read = async () => JSON.parse(await storage.getItem(key) ?? '[]');
  const update = change => {
    const write = writes.then(async () => {
      const current = await read();
      const next = change(current);
      if (next !== current) await storage.setItem(key, JSON.stringify(next));
    });
    writes = write.catch(() => {});
    return write;
  };

  return {
    async last() {
      await writes;
      return (await read()).at(-1);
    },
    enqueue(punch) {
      return update(items => items.some(item => item.id === punch.id) ? items : [...items, punch]);
    },
    flush(send, onRejected = () => {}) {
      if (flushing) return flushing;
      flushing = (async () => {
        while (true) {
          await writes;
          const [punch] = await read();
          if (!punch) return;
          let receipt;
          try {
            receipt = await send(punch);
          } catch {
            return;
          }
          if (receipt?.id !== punch.id || !['accepted', 'rejected'].includes(receipt.status)) return;
          await update(items => items.filter(item => item.id !== punch.id));
          if (receipt.status === 'rejected') onRejected(receipt);
        }
      })().finally(() => { flushing = undefined; });
      return flushing;
    },
  };
}
