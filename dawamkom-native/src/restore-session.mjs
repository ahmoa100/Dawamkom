// Reopening the last account. Only the server's own answer may send someone back to the sign-in page:
// a locked phone, a background start, a restarting server or a bad connection must not look like a sign-out.
const wait = ms => new Promise(done => setTimeout(done, ms));

// iOS also starts the app without showing it (background punch sync, work-area alerts, applying an update).
// The keychain can be locked then and Face ID cannot be shown, so wait until the person is looking at the app.
export function untilActive(appState, {interval = 500} = {}) {
  if (appState.currentState === 'active') return Promise.resolve();
  return new Promise(resolve => {
    const done = () => { clearInterval(timer); subscription.remove(); resolve(); };
    const check = () => { if (appState.currentState === 'active') done(); };
    const subscription = appState.addEventListener('change', state => { if (state === 'active') done(); });
    const timer = setInterval(check, interval);
  });
}

// The phone can be active a moment before the keychain opens. An error is not the same as "nothing saved".
export async function readWhenUnlocked(read, {attempts = 5, delay = 400, sleep = wait} = {}) {
  for (let attempt = 1; ; attempt++) {
    try { return await read(); }
    catch (error) { if (attempt >= attempts) throw error; }
    await sleep(delay);
  }
}

// The server read the request and refused this session. Anything else is a temporary failure.
export const sessionRefused = error => error?.refused === true && [401, 403, 404, 410].includes(error.status);

// Loads the account, showing the copy saved on the phone (or retrying when there is none) while the server is unreachable.
// Resolves to 'open', 'offline', 'refused', 'unreachable' or 'stopped'.
export async function openSavedAccount({load, showSaved, live, delays = [1500, 3000, 6000, 10000, 15000], sleep = wait}) {
  for (let attempt = 0; ; attempt++) {
    try { await load(); return 'open'; }
    catch (error) {
      // Checked first: a refusal closes the account, so it is no longer live either.
      if (sessionRefused(error)) return 'refused';
      if (!live()) return 'stopped';
    }
    if (showSaved()) return 'offline';
    if (attempt >= delays.length) return 'unreachable';
    await sleep(delays[attempt]);
    if (!live()) return 'stopped';
  }
}
