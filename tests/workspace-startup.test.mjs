import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = name => readFileSync(new URL('../public/' + name, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const workspace = code('app.js');
const employee = code('employee.js');
const startup = workspace.slice(workspace.indexOf('async function openManagerHome()'), workspace.indexOf('renderWorkspaceStartup();\nif (!await openManagerHome())'));
const session = employee.slice(employee.indexOf('async function api(action'), employee.indexOf('window.setInterval(refreshVisibleSession'));

function element() {
  const attributes = new Map();
  return {
    children: [], textContent: '', classList: {add() {}},
    setAttribute(key, value) { attributes.set(key, value); },
    getAttribute(key) { return attributes.get(key); },
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
  };
}

test('workspace timeout clears busy state and Retry fetches again without navigation', async () => {
  const main = element();
  const timeouts = [];
  const paths = [];
  let rendered = false;
  const context = vm.createContext({
    $: () => main, document: {createElement: element}, L: (ar, en) => en,
    AbortSignal: {timeout(ms) { timeouts.push(ms); return {}; }},
    companyPrefix: '/company/test', superAdmin: false, state: null,
    fetch: async (url, options) => {
      paths.push(url);
      assert.equal(options.cache, 'no-store');
      assert.equal(main.getAttribute('aria-busy'), 'true');
      assert.equal(main.children[0].getAttribute('role'), 'status');
      if (paths.length === 1) throw new DOMException('Timed out', 'TimeoutError');
      return {ok: true, json: async () => ({company: 'Fictional workspace'})};
    },
    render() { rendered = true; },
  });
  await vm.runInContext(startup + '\nloadMainWorkspace()', context);
  assert.equal(main.getAttribute('aria-busy'), 'false');
  assert.equal(main.children[0].children[0].getAttribute('role'), 'alert');
  const button = main.children[0].children[1];
  assert.equal(button.textContent, 'Retry');
  button.onclick();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(timeouts, [15000, 15000]);
  assert.deepEqual(paths, ['/company/test/api/state', '/company/test/api/state']);
  assert.equal(context.state.company, 'Fictional workspace');
  assert.equal(rendered, true);
  assert.equal(main.getAttribute('aria-busy'), 'false');
});

test('manager probe uses a five-second deadline and falls through after a timeout', async () => {
  for (const timeout of [true, false]) {
    let redirected;
    const context = {
      companyPrefix: '/company/test', isMobileDevice: () => true,
      location: {hash: '', replace: value => { redirected = value; }},
      AbortSignal: {timeout(ms) { assert.equal(ms, 5000); return {}; }},
      fetch: async (url, options) => {
        assert.equal(url, '/company/test/api/employee/session');
        assert.equal(options.cache, 'no-store');
        if (timeout) throw new DOMException('Timed out', 'TimeoutError');
        return {ok: true, json: async () => ({canReviewTeam: true})};
      },
    };
    assert.equal(await vm.runInNewContext(startup + '\nopenManagerHome()', context), !timeout);
    assert.equal(redirected, timeout ? undefined : '/company/test/employee');
  }
});

test('periodic refresh signs out on HTTP 401 and keeps the session during transient failures', async () => {
  for (const status of [401, 503, 'offline']) {
    const effects = [];
    const account = {ok: true};
    const context = vm.createContext({
      session: account, dashboard: {hidden: false}, window: {}, document: {hidden: false}, punchInFlight: false, AbortSignal,
      location: {pathname: '/company/test/employee', replace: url => effects.push(url)},
      correctionOutbox: {bind: actor => { assert.equal(actor, null); effects.push('review actor cleared'); }},
      clearNativePushRegistration: () => effects.push('push registration cleared'),
      seenAttendanceReminders: {clear: () => effects.push('reminders cleared')},
      publishOfflineAttendance: actor => { assert.equal(actor, null); effects.push('offline attendance cleared'); },
      documentNotices: {update: (items, actor) => { assert.equal(items.length, 0); assert.equal(actor, null); effects.push('notices cleared'); }},
      localStorage: {removeItem: key => effects.push(key)},
      fetch: async () => {
        if (status === 'offline') throw new TypeError('Network unavailable');
        return {ok: false, status, json: async () => { throw new SyntaxError('Non-JSON response'); }};
      },
    });
    await vm.runInContext(session + '\nrefreshVisibleSession()', context);
    if (status === 401) {
      assert.equal(context.session, null);
      assert.equal(context.dashboard.hidden, true);
      assert.deepEqual(effects, ['review actor cleared', 'push registration cleared', 'reminders cleared', 'notices cleared', 'offline attendance cleared', 'dawamkom-remembered-workspace', '/?signed-out=1']);
    } else {
      assert.equal(context.session, account);
      assert.equal(context.dashboard.hidden, false);
      assert.deepEqual(effects, []);
    }
  }
});
