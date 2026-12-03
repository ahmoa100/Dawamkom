export function notificationTarget(response) {
  const req = response?.notification?.request;
  const data = req?.content?.data;
  if (!data || typeof data.url !== 'string') return null;
  let url;
  try { url = new URL(data.url, 'https://www.dawamkom.net'); } catch { return null; }
  const match = url.pathname.match(/^(\/company\/[^/]+)\/employee\/?$/);
  if (!match) return null;
  const tab = url.hash === '#requests' ? 'requests' : url.hash === '#attendance' ? 'attendance' : 'home';
  if (tab === 'requests' && typeof data.reminderId === 'string' && data.reminderId.startsWith('device-review-')) {
    return {prefix: match[1], tab, scope: 'team'};
  }
  const decision = typeof data.reminderId === 'string' && data.reminderId.match(/^request-decision-(.+)$/);
  return {prefix: match[1], tab, ...(tab === 'requests' && decision && {requestId: decision[1]})};
}

export function listenForNotificationTaps(notifications, storage, handle) {
  let live = true, processing = Promise.resolve();
  const register = response => {
    processing = processing.then(async () => {
      if (!live) return;
      const target = notificationTarget(response);
      if (!target) return;
      const req = response.notification.request;
      const id = req.identifier || target.prefix + ':' + (req.content.data.reminderId || req.content.data.url) + ':' + response.notification.date;
      const key = 'dawamkom-opened-notification';
      const recent = JSON.parse(await storage.getItem(key) || '[]');
      if (!live || recent.includes(id)) return;
      await storage.setItem(key, JSON.stringify([...recent.slice(-39), id]));
      if (!live) return;
      handle(target);
      const last = await notifications.getLastNotificationResponseAsync();
      if (last?.notification?.request?.identifier === id) await notifications.clearLastNotificationResponseAsync?.();
    }).catch(() => {});
  };
  const sub = notifications.addNotificationResponseReceivedListener(register);
  notifications.getLastNotificationResponseAsync().then(register).catch(() => {});
  return () => { live = false; sub.remove(); };
}
