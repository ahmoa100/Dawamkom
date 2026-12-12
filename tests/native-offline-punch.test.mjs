import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createPunchQueue} from '../dawamkom-native/src/punch-queue.mjs';
import {homePunchDisplay} from '../dawamkom-native/src/punch-display.mjs';

const day = '2026-12-03';
const at = hm => Date.parse(day + 'T' + hm + ':00+03:00');
const iso = value => new Date(value).toISOString();
const entry = (id, kind, hour) => ({id, kind, capturedAt: at(hour)});
const policy = {today: day, punches: [], serverNow: at('16:00')};
function memoryStore(values = new Map()) {
  return {getItem: async k => values.get(k) ?? null, setItem: async (k, v) => { values.set(k, v); }};
}

test('previous native queue survives update and restart, shows separate unsynced punches, sends once on retry', async () => {
  const arrival = entry('a', 'in', '16:30'), departure = entry('b', 'out', '17:40');
  const data = new Map([['dawamkom:punch-queue:staff', JSON.stringify([arrival])]]);
  const queue = createPunchQueue(memoryStore(data), 'staff');
  await queue.enqueue(departure);
  await queue.flush(async () => { throw Error('network unavailable'); });
  const restarted = createPunchQueue(memoryStore(data), 'staff');
  const local = homePunchDisplay(day, null, policy, await restarted.snapshot());
  assert.equal(local.arrival, null);
  assert.equal(local.departure, null);
  assert.equal(local.notices.arrival.capturedAt, arrival.capturedAt);
  assert.equal(local.notices.departure.capturedAt, departure.capturedAt);
  assert.equal(local.notices.arrival.status, 'pending');
  assert.equal(local.notices.departure.status, 'pending');
  assert.deepEqual(await createPunchQueue(memoryStore(data), 'someone-else').list(), []);
  const sent = [];
  const sender = async item => {
    sent.push([item.id, item.capturedAt]);
    return {id: item.id, status: 'accepted', receivedAt: iso(at('18:20')), punchTime: iso(item.capturedAt)};
  };
  await Promise.all([restarted.flush(sender), restarted.flush(sender)]);
  assert.deepEqual(sent, [[arrival.id, arrival.capturedAt], [departure.id, departure.capturedAt]]);
  assert.equal((await restarted.list()).length, 0);
  const synced = homePunchDisplay(day, null, policy, await restarted.snapshot());
  assert.equal(synced.arrival.time, iso(at('16:30')));
  assert.equal(synced.notices.departure.status, 'accepted');
});

test('lost response preserves original id, and an interrupted receipt save resumes without resending', async () => {
  const store = memoryStore(), queue = createPunchQueue(store, 'employee');
  await queue.enqueue(entry('a', 'in', '16:30'));
  await queue.flush(async () => undefined);
  assert.equal((await queue.last()).id, 'a');
  const write = store.setItem;
  store.setItem = (key, value) => {
    if (key.includes('punch-queue')) throw Error('interrupted');
    return write(key, value);
  };
  await assert.rejects(queue.flush(async () => ({id: 'a', status: 'accepted', punchTime: iso(at('16:30'))})));
  assert.equal((await queue.list()).length, 0);
  store.setItem = write;
  let deliveries = 0;
  await queue.flush(async () => { deliveries++; });
  assert.equal(deliveries, 0);
  assert.deepEqual(JSON.parse(await store.getItem('dawamkom:punch-queue:employee')), []);
});

test('server correction replaces the provisional time and rejection never becomes a valid clock-out', async () => {
  const store = memoryStore(), q = createPunchQueue(store, 'employee');
  await q.enqueue(entry('a', 'in', '16:30'));
  await q.enqueue(entry('b', 'out', '17:40'));
  await q.flush(async item => item.kind === 'in'
    ? {id: 'a', status: 'accepted', punchTime: iso(at('16:30')), receivedAt: iso(at('18:20'))}
    : {id: 'b', status: 'rejected', error: 'Outside the punch time window.', receivedAt: iso(at('18:20'))});
  const display = homePunchDisplay(day, null, policy, await q.snapshot());
  assert.equal(display.arrival.time, iso(at('16:30')));
  assert.equal(display.notices.arrival.status, 'accepted');
  assert.equal(display.departure, null);
  assert.equal(display.notices.departure.error, 'Outside the punch time window.');
  const afterEdit = homePunchDisplay(day, null, {...policy, serverNow: at('19:00'), punches: [
    {punchId: 'a', kind: 'in', time: iso(at('16:35'))}]}, await q.snapshot());
  assert.equal(afterEdit.arrival.time, iso(at('16:35')));
  assert.equal(afterEdit.notices.arrival.status, 'corrected');
  const next = homePunchDisplay('2026-12-04', null, null, await q.snapshot());
  assert.equal(next, null);
});
