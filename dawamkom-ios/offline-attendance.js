import { canRecordUnpairedCheckout, punchSession, punchTiming } from './offline-schedule.js';
import { punchMessages, queuedPunchRejection } from './offline-punch-feedback.js';
export { punchPositionError as offlinePositionError } from './offline-punch-feedback.js';

const dayAt = time => new Date(time + 10800000).toISOString().slice(0, 10);

export function offlinePunchPlan(policy, pending, now) {
  if (!policy || now < policy.serverNow || now >= policy.expiresAt || dayAt(now) !== policy.today) return null;
  const known = new Set(policy.punches.map(punch => punch.punchId).filter(Boolean));
  const punches = [...policy.punches, ...pending.filter(punch => !known.has(punch.punchId)).map(punch => ({
    ...punch, time: new Date(punch.capturedAt).toISOString(),
  }))];
  const {openPunch, nextPunch, departureClosesAt} = punchSession(punches, policy.windows, now, policy.today);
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
  return { timing, rules, error, checkoutMissing: departureClosesAt != null && now >= departureClosesAt };
}

