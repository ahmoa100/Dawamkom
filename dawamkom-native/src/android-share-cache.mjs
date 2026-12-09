// Android's chooser returns when a target is selected. Its FileProvider serves
// the file in place, so the recipient must be able to open it after that return.
export const shareRetentionMs = 60 * 60 * 1000;

export function createAndroidShareCache({Directory, File, Paths, randomUUID, now = Date.now}) {
  const root = new Directory(Paths.cache, 'dawamkom-outgoing');
  const active = new Set();

  function prune() {
    try {
      if (!root.exists) return;
      for (const batch of root.list()) {
        if (!(batch instanceof Directory) || active.has(batch.uri)) continue;
        const match = /^(\d+)-[\da-f-]+$/i.exec(batch.name);
        if (!match) continue;
        try {
          const marker = new File(batch, '.handoff');
          const selectedAt = marker.exists && marker.modificationTime;
          if (now() - (selectedAt || Number(match[1])) >= shareRetentionMs) batch.delete();
        } catch {} // A cache entry can disappear while it is being inspected.
      }
    } catch {} // Cleanup is best effort; the next pass also covers process restarts.
  }

  async function share(prepare, canShare, present) {
    if (!canShare()) return false;
    prune();
    root.create({idempotent: true});
    const batch = new Directory(root, now() + '-' + randomUUID());
    batch.create();
    active.add(batch.uri);
    let presented = false;
    try {
      const copies = await prepare(batch);
      if (!copies.length || !canShare()) return false;
      // Even a cancelled/failed chooser callback cannot prove that no receiver
      // has the URI. Keep the isolated batch once the files have been exposed.
      presented = true;
      return await present(copies);
    } finally {
      active.delete(batch.uri);
      try {
        if (presented) new File(batch, '.handoff').create();
        else batch.delete();
      } catch {} // The batch timestamp is a fallback if its marker cannot be written.
    }
  }
  function shareAttendance(uris, canShare, present) {
    return share(async batch => {
      const copies = [];
      for (const uri of uris) {
        if (!canShare()) return [];
        const copy = new File(batch, 'Attendance-' + (copies.length + 1) + '.png');
        await new File(uri).copy(copy);
        copies.push(copy.uri);
      }
      return copies;
    }, canShare, present);
  }
  return {share, shareAttendance, prune};
}
