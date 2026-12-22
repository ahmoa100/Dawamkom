import assert from 'node:assert/strict';
import test from 'node:test';
import {request} from '../dawamkom-native/api.js';
import {openSavedAccount, readWhenUnlocked, sessionRefused, untilActive} from '../dawamkom-native/src/restore-session.mjs';

const sleep = async () => {};
const failure = details => Object.assign(new Error('x'), details);
const attempts = (...results) => {
  const load = async () => { load.calls++; const next = results.length > 1 ? results.shift() : results[0]; if (next) throw next; };
  load.calls = 0;
  return load;
};
const fakeApp = state => {
  const listeners = new Set();
  return {currentState: state, listeners,
    addEventListener: (_, listener) => { listeners.add(listener); return {remove: () => listeners.delete(listener)}; },
    become(next) { this.currentState = next; for (const listener of [...listeners]) listener(next); }};
};

test('a background start waits for the person before touching the keychain or Face ID', async () => {
  const app = fakeApp('background');
  let opened = false;
  const waiting = untilActive(app).then(() => { opened = true; });
  app.become('inactive');
  await new Promise(done => setTimeout(done, 5));
  assert.equal(opened, false);
  app.become('active');
  await waiting;
  assert.equal(app.listeners.size, 0);
  await untilActive(fakeApp('active'));
});

test('a locked keychain is retried and never read as "nobody signed in"', async () => {
  let reads = 0;
  assert.equal(await readWhenUnlocked(async () => { if (++reads < 3) throw new Error('locked'); return 'saved'; }, {sleep}), 'saved');
  await assert.rejects(readWhenUnlocked(async () => { throw new Error('locked'); }, {sleep}), /locked/);
  assert.equal(await readWhenUnlocked(async () => null, {sleep}), null);
});

test('only the server refusing the session signs the person out', async () => {
  for (const status of [401, 403, 404, 410]) assert.equal(sessionRefused(failure({status, refused: true})), true);
  for (const error of [failure({status: 503, refused: true}), failure({status: 500, refused: true}), failure({status: 503}),
    failure({status: 403}), failure({networkUnavailable: true}), new Error('Session changed')]) assert.equal(sessionRefused(error), false);
});

test('a restarting server opens the saved copy; without one it keeps trying', async () => {
  const restarting = failure({status: 503});
  assert.equal(await openSavedAccount({load: attempts(restarting), showSaved: () => true, live: () => true, sleep}), 'offline');
  const load = attempts(restarting, failure({networkUnavailable: true}), null);
  assert.equal(await openSavedAccount({load, showSaved: () => false, live: () => true, sleep}), 'open');
  assert.equal(load.calls, 3);
  assert.equal(await openSavedAccount({load: attempts(restarting), showSaved: () => false, live: () => true, sleep, delays: [1, 1]}), 'unreachable');
});

test('a real refusal is reported at once, even though it closes the account', async () => {
  let live = true, shown = false;
  const load = async () => { live = false; throw failure({status: 401, refused: true}); };
  assert.equal(await openSavedAccount({load, showSaved: () => { shown = true; return true; }, live: () => live, sleep}), 'refused');
  assert.equal(shown, false);
  assert.equal(await openSavedAccount({load: async () => { throw new Error('Session changed'); }, showSaved: () => true, live: () => false, sleep}), 'stopped');
});

test('a Wi-Fi sign-in page or gateway error page is not a refusal', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  for (const status of [200, 403, 404, 503]) {
    globalThis.fetch = async () => new Response('<html></html>', {status, headers: {'content-type': 'text/html'}});
    await assert.rejects(request('/x'), error => !sessionRefused(error));
  }
});
