// Sends punches that are waiting on this phone while the app is closed or in the background.
// iOS decides when this runs (usually no more often than every 15 minutes, never after the app is
// swiped away or in Low Power Mode), so the app still retries every few seconds while it is open.
import {createPunchQueue} from './punch-queue.mjs';
import {deliverQueuedPunch} from './punch-delivery.mjs';
import {punchMessages, queuedPunchRejection} from './punch-feedback.js';
import {clock} from './format.js';

export const punchBackgroundTask = 'dawamkom-punch-sync';
const accountsKey = 'dawamkom:punch-background-accounts';
const validAccount = account => account && typeof account.prefix === 'string' && /^\/company\/[A-Za-z0-9-]+$/.test(account.prefix) &&
  typeof account.staffId === 'string' && account.staffId.length > 0;

async function readAccounts(storage) {
  try {
    const list = JSON.parse(await storage.getItem(accountsKey) ?? '[]');
    return Array.isArray(list) ? list.filter(validAccount) : [];
  } catch { return []; }
}

// Remember which signed-in account's queue to check, with its language and time format for the notice.
export async function rememberPunchAccount(storage, {prefix, staffId, language, timeFormat}) {
  const account = {prefix, staffId, language: language === 'en' ? 'en' : 'ar', timeFormat: timeFormat === '24' ? '24' : '12'};
  if (!validAccount(account)) return;
  const others = (await readAccounts(storage)).filter(item => item.prefix !== prefix || item.staffId !== staffId);
  await storage.setItem(accountsKey, JSON.stringify([...others, account].slice(-5)));
}

export async function forgetPunchAccount(storage, prefix, staffId) {
  const list = await readAccounts(storage);
  const rest = list.filter(item => item.prefix !== prefix || item.staffId !== staffId);
  if (rest.length !== list.length) await storage.setItem(accountsKey, JSON.stringify(rest));
}

// Delivers every waiting punch it can and returns one notice per server answer (confirmed or refused).
// A punch the server cannot be reached for stays in the queue for the next try.
export async function syncPunchesInBackground({storage, request}) {
  const notices = [];
  for (const account of await readAccounts(storage)) {
    const {prefix, staffId, language, timeFormat} = account;
    const queue = createPunchQueue(storage, prefix + ':' + staffId);
    if (!(await queue.list()).length) continue;
    const companyId = prefix.slice('/company/'.length);
    const pick = pair => pair[language === 'en' ? 1 : 0];
    await queue.flush((item, fresh) => deliverQueuedPunch(item, {
      companyId, staffId, fresh, isCurrent: () => true, request: (action, data) => request(prefix, action, data),
    }), (receipt, item) => {
      const accepted = receipt.status === 'accepted';
      const message = accepted ? punchMessages[item.kind === 'in' ? 'clockInConfirmed' : 'clockOutConfirmed'] : queuedPunchRejection(receipt.error);
      notices.push({accepted, text: pick(message) + ' · ' + clock(item.capturedAt, timeFormat, language)});
    }).catch(() => {});
  }
  return notices;
}
