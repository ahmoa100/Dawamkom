import assert from 'node:assert/strict';
import test from 'node:test';
import {loginOnDevice} from '../dawamkom-native/src/device-login.mjs';
import {notificationTarget} from '../dawamkom-native/src/notification-target.mjs';

test('a reviewer tapping a new-device notification goes to their organization’s pending team inbox', () => {
  const data = {url: '/company/example/employee#requests', reminderId: 'device-review-example-1'};
  assert.deepEqual(notificationTarget({notification: {request: {content: {data}}}}),
    {prefix: '/company/example', tab: 'requests', scope: 'team'});
});

test('ordinary native login queues a device request and checks it using the same cookie transport', async t => {
  const workspace = {prefix: '/company/example'};
  const expected = [
    [202, {pending: true, error: 'بانتظار الموافقة'}, 'pending'],
    [202, {pending: true}, 'pending'],
    [200, {approved: true}, 'approved'],
  ];
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(new URL(url).pathname, '/company/example/api/employee/login');
    assert.equal(options.credentials, 'include');
    const [status, json] = expected[calls++];
    assert.deepEqual(JSON.parse(options.body), {email: 'worker@example.test', password: 'fixture'});
    return Response.json(json, {status});
  });
  for (const [, , state] of expected) {
    const result = await loginOnDevice(workspace, 'worker@example.test', 'fixture');
    assert.equal(result.state, state);
  }
  assert.equal(calls, expected.length);
});

test('an unmarked legacy challenge never silently opts in to replacing the approved device', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async (_, options) => {
    assert.equal(JSON.parse(options.body).requestChange, undefined);
    return Response.json({changeRequired: true}, {status: 403});
  });
  assert.deepEqual(await loginOnDevice({prefix: '/company/example'}, 'employee@example.test', 'fixture'), {state: 'unavailable'});
  assert.equal(fetch.mock.callCount(), 1);
});

test('the marked administrator exception offers confirmation, and only confirmation sends requestChange', async t => {
  const workspace = {prefix: '/company/example'};
  const fetch = t.mock.method(globalThis, 'fetch', async (_, options) => {
    assert.equal(options.credentials, 'include');
    if (JSON.parse(options.body).requestChange === true) return Response.json({approved: true, autoApproved: true});
    return Response.json({changeRequired: true, explicitChangeAllowed: true}, {status: 403});
  });
  assert.deepEqual(await loginOnDevice(workspace, 'admin@example.test', 'fixture'), {state: 'confirm'});
  assert.equal(fetch.mock.callCount(), 1);
  assert.deepEqual(await loginOnDevice(workspace, 'admin@example.test', 'fixture', true), {state: 'approved'});
  assert.equal(fetch.mock.callCount(), 2);
});

test('invalid credentials and unavailable reviewers do not report a submitted device request', async t => {
  const errors = [[401, 'Invalid credentials'], [409, 'No eligible approver']];
  const responses = errors.values();
  t.mock.method(globalThis, 'fetch', async () => {
    const [status, error] = responses.next().value;
    return Response.json({error}, {status});
  });
  for (const [, message] of errors) {
    assert.deepEqual(await loginOnDevice({prefix: '/company/example'}, 'worker@example.test', 'fixture'),
      {state: 'error', message});
  }
});
