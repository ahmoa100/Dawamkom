import { canRecordUnpairedCheckout, punchSession, punchTiming } from './offline-schedule.js';
import { punchMessages, queuedPunchRejection } from './offline-punch-feedback.js';

const dayAt = time => new Date(time + 10800000).toISOString().slice(0, 10);

export function offlinePunchPlan(policy, pending, now) {
  if (!policy || now < policy.serverNow || now >= policy.expiresAt || dayAt(now) !== policy.today) return null;
  const known = new Set(policy.punches.map(punch => punch.punchId).filter(Boolean));
  const punches = [...policy.punches, ...pending.filter(punch => !known.has(punch.punchId)).map(punch => ({
    ...punch, time: new Date(punch.capturedAt).toISOString(),
  }))];
  const {openPunch, nextPunch} = punchSession(punches, policy.windows, now, policy.today);
  const openShiftStart = openPunch?.shiftStart ?? (openPunch && policy.windows.find(window => {
    const time = Date.parse(openPunch.time);
    return time >= window.arrivalStart && time <= window.arrivalEnd;
  })?.start);
  const timing = punchTiming(policy.windows, now, nextPunch, openShiftStart, openPunch);
  const rules = policy.locations[Number.isFinite(timing.shiftStart) ? dayAt(timing.shiftStart) : policy.today];
  if (!rules) return null;
  const unpaired = timing.kind === 'out' && canRecordUnpairedCheckout(punches, policy.windows, now, timing.shiftStart);
  const error = !timing.allowed ? punchMessages.outside : timing.cooldown ? punchMessages.cooldown :
    timing.kind !== nextPunch && !unpaired ? queuedPunchRejection('You have already clocked out.') :
    !rules.anywhere && !rules.sites.length ? punchMessages.noLocation : null;
  return { timing, rules, error };
}

export function offlinePositionError(sites, coords) {
  if (![coords?.latitude, coords?.longitude, coords?.accuracy].every(Number.isFinite) ||
      Math.abs(coords.latitude) > 90 || Math.abs(coords.longitude) > 180 || coords.accuracy < 0)
    return punchMessages.locationUnavailable;
  const rad = degrees => degrees * Math.PI / 180;
  let inside = false;
  for (const site of sites) {
    const a = Math.sin(rad(coords.latitude - site.latitude) / 2) ** 2 +
      Math.cos(rad(site.latitude)) * Math.cos(rad(coords.latitude)) *
      Math.sin(rad(coords.longitude - site.longitude) / 2) ** 2;
    const metres = 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
    if (metres <= site.radius) inside = true;
    if (metres + coords.accuracy <= site.radius) return null;
  }
  return queuedPunchRejection(inside ? 'Location accuracy is too low. Move closer to the workplace centre and try again.' :
    'You are outside the approved workplace area.');
}

