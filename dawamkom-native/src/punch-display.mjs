const localDate = ms => new Date(ms + 3 * 3600000).toISOString().slice(0, 10);
const occurredAt = event => {
  const serverTime = Date.parse(event.punchTime ?? event.time);
  return Number.isFinite(serverTime) ? serverTime : event.capturedAt;
};

export function homePunchDisplay(day, recorded, policy, journal) {
  const result = {day, arrival: null, departure: null, notices: {}};
  if (recorded?.day === day) Object.assign(result, recorded);
  const include = (kind, ms) => {
    if (!Number.isFinite(ms) || localDate(ms) !== day || !['in', 'out'].includes(kind)) return;
    const key = kind === 'in' ? 'arrival' : 'departure';
    const previous = Date.parse(result[key]?.time);
    if (!Number.isFinite(previous) || (kind === 'in' ? ms < previous : ms > previous)) {
      result[key] = {time: new Date(ms).toISOString()};
    }
  };
  const official = new Map();
  for (const event of policy?.punches ?? []) {
    if (event.punchId) official.set(event.punchId, event);
    include(event.kind, Date.parse(event.time));
  }
  for (const event of [...journal.receipts, ...journal.pending]) {
    const {kind, capturedAt} = event;
    if (!['in', 'out'].includes(kind) || !Number.isFinite(capturedAt)) continue;
    const serverEvent = official.get(event.id);
    const status = serverEvent ? 'accepted' : event.status ?? 'pending';
    const ms = occurredAt(serverEvent ?? event);
    if (status !== 'rejected' && (status !== 'accepted' || serverEvent || !policy ||
        !(Date.parse(event.receivedAt) <= policy.serverNow))) include(kind, ms);

    const received = Date.parse(event.receivedAt);
    if (localDate(capturedAt) !== day &&
        !(status === 'rejected' && Number.isFinite(received) && localDate(received) === day)) continue;
    const key = kind === 'in' ? 'arrival' : 'departure';
    if (result.notices[key]?.capturedAt > capturedAt) continue;
    const corrected = status === 'accepted' && Number.isFinite(ms) && Math.floor(ms / 60000) !== Math.floor(capturedAt / 60000);
    result.notices[key] = {status: corrected ? 'corrected' : status, capturedAt, time: ms, error: event.error};
  }
  return recorded?.day === day || policy?.today === day || result.arrival || result.departure || Object.keys(result.notices).length
    ? result : null;
}
