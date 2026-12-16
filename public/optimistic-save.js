// Shared "show it now, save it quietly" helpers.
// A change is drawn on screen first, then sent to the server. Network drops and
// temporary server errors are retried a few times without telling the user.
// Only when every retry fails does a small notice with a retry button appear.
import {holdUnload} from './background-save.js';

export const quietRetryDelays = [1000, 2500, 5000];
const retryStatuses = new Set([408, 425, 429, 500, 502, 503, 504]);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export function newSaveId() {
  try { return crypto.randomUUID(); } catch { return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12); }
}

async function waitBeforeRetry(ms) {
  await wait(ms);
  if (typeof navigator === 'undefined' || navigator.onLine !== false) return;
  // Offline: wait for the connection to return, but never longer than 20 seconds.
  await new Promise(resolve => {
    const done = () => { clearTimeout(timer); window.removeEventListener('online', done); resolve(); };
    const timer = setTimeout(done, 20000);
    window.addEventListener('online', done);
  });
}

// The same save id travels with every attempt, so the server can answer a
// repeated attempt with the reply it already gave instead of saving twice.
export async function sendWithRetry(url, options = {}, {timeout, delays = quietRetryDelays, saveId = newSaveId()} = {}) {
  const release = holdUnload();
  const stopIndicator = showSlowSaveIndicator();
  const headers = {...(options.headers || {}), 'X-Dawamkom-Save-Id': saveId};
  let lastFailure;
  try {
    for (let attempt = 0; attempt <= delays.length; attempt++) {
      if (attempt) await waitBeforeRetry(delays[attempt - 1]);
      if (options.signal?.aborted) throw options.signal.reason ?? new DOMException('Aborted', 'AbortError');
      const signals = [options.signal, timeout ? AbortSignal.timeout(timeout) : null].filter(Boolean);
      try {
        const response = await fetch(url, {...options, headers, ...(signals.length ? {signal: signals.length > 1 ? AbortSignal.any(signals) : signals[0]} : {})});
        if (!retryStatuses.has(response.status)) return response;
        lastFailure = response;
      } catch (error) {
        if (options.signal?.aborted) throw error;
        lastFailure = error;
      }
    }
  } finally {
    release();
    stopIndicator();
  }
  if (lastFailure instanceof Response) return lastFailure;
  throw Object.assign(new Error(arabic() ? 'لم يُحفظ التغيير. تعذّر الاتصال بالخادم.' : 'The change was not saved. Could not reach the server.'), {retryable: true, cause: lastFailure});
}

// A quiet "Saving…" pill appears only when a save takes longer than usual
// (for example while it is being retried), so normal saves stay invisible.
let slowSaves = 0, indicatorTimer, indicator;
function showSlowSaveIndicator() {
  if (typeof document === 'undefined') return () => {};
  slowSaves++;
  if (slowSaves === 1) indicatorTimer = setTimeout(() => {
    indicator ??= Object.assign(document.createElement('div'), {className: 'background-save', role: 'status'});
    indicator.dataset.state = 'saving';
    indicator.innerHTML = '<span class="background-save-spinner" aria-hidden="true">' +
      Array.from({length: 8}, (_, spoke) => '<i style="--spoke:' + spoke + '"></i>').join('') + '</span><span></span>';
    indicator.lastChild.textContent = arabic() ? 'جارٍ الحفظ…' : 'Saving…';
    indicator.hidden = false;
    if (!indicator.isConnected) document.body.append(indicator);
  }, 1500);
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    if (--slowSaves) return;
    clearTimeout(indicatorTimer);
    if (indicator) indicator.hidden = true;
  };
}

export const isRetryable = error => Boolean(error?.retryable);
const arabic = () => typeof document === 'undefined' || (document.documentElement.lang || 'ar').startsWith('ar');

// Small notice in the corner. "Try again" only appears when retrying can help.
export function showSaveFailure(message, retry) {
  let host = document.getElementById('drawer-save-failures');
  if (!host) {
    host = document.createElement('div');
    host.id = 'drawer-save-failures';
    document.body.append(host);
  }
  const notice = document.createElement('aside');
  notice.className = 'drawer-save-failure save-retry-notice';
  const text = document.createElement('span');
  text.setAttribute('role', 'alert');
  text.textContent = message || (arabic() ? 'لم يُحفظ التغيير.' : 'The change was not saved.');
  notice.append(text);
  if (retry) {
    const again = document.createElement('button');
    again.type = 'button';
    again.className = 'button secondary compact';
    again.textContent = arabic() ? 'إعادة المحاولة' : 'Try again';
    again.onclick = () => { notice.remove(); retry(); };
    notice.append(again);
  }
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'save-retry-dismiss';
  close.setAttribute('aria-label', arabic() ? 'إغلاق' : 'Dismiss');
  close.textContent = '×';
  close.onclick = () => notice.remove();
  notice.append(close);
  host.append(notice);
  return notice;
}

// Generic optimistic action for pages that do not keep one shared state object.
// apply() changes the screen and returns an undo function; send() saves.
export function optimisticAction({apply, send, onSaved, failureMessage}) {
  let undo;
  try { undo = apply(); } catch { undo = null; }
  const attempt = () => Promise.resolve().then(send).then(result => { onSaved?.(result); return result; }, error => {
    try { undo?.(); } catch { /* The page may have changed since. */ }
    showSaveFailure(failureMessage?.(error) ?? error?.message, isRetryable(error) ? () => optimisticAction({apply, send, onSaved, failureMessage}) : null);
    throw error;
  });
  const job = attempt();
  job.catch(() => {});
  return job;
}
