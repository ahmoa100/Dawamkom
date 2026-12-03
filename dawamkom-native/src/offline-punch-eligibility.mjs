import {canRecordUnpairedCheckout, punchSession, punchTiming} from '../punch-timing.js';
import {punchMessages, queuedPunchRejection} from './punch-feedback.js';

const dayAt = time => new Date(time + 10800000).toISOString().slice(0, 10);
const coordinate = (value, limit) => Number.isFinite(value) && Math.abs(value) <= limit;
const validSite = site => site && coordinate(site.latitude, 90) && coordinate(site.longitude, 180)
  && Number.isFinite(site.radius) && site.radius > 0;
const validWindow = window => window && ['start', 'end', 'arrivalStart', 'arrivalEnd', 'departureStart', 'departureEnd']
  .every(key => Number.isFinite(window[key])) && window.end > window.start;

function punchesForPlan(policy, snapshot) {
  const punches = [...policy.punches];
  const known = new Set(punches.map(punch => punch.punchId).filter(Boolean));
  // A newer server snapshot supersedes local receipts, including punches payroll corrected or removed.
  const accepted = (snapshot.receipts ?? []).filter(item => item.status === 'accepted' &&
    !(Date.parse(item.receivedAt) <= policy.serverNow));
  for (const item of [...accepted, ...(snapshot.pending ?? [])]) {
    if (!item.id || known.has(item.id) || !['in', 'out'].includes(item.kind)) continue;
    const official = typeof item.punchTime === 'number' ? item.punchTime : Date.parse(item.punchTime);
    const at = Number.isFinite(official) ? official : item.capturedAt;
    if (!Number.isFinite(at)) continue;
    known.add(item.id);
    // Older buffered arrivals carried only the time and kind.
    const shift = item.kind === 'in' && item.shiftStart == null
      ? policy.windows.find(window => at >= window.arrivalStart && at <= window.arrivalEnd) : null;
    punches.push({kind:item.kind, time:new Date(at).toISOString(), punchId:item.id,
      shiftStart:item.shiftStart ?? shift?.start, shiftEnd:item.shiftEnd ?? shift?.end,
      flexible:item.flexible ?? shift?.flexible});
  }
  return punches;
}

export function offlinePunchPlan(policy, snapshot, now, staffId) {
  if (!policy || !staffId || policy.staffId !== staffId || !Number.isFinite(now)
    || !Number.isFinite(policy.serverNow) || !Number.isFinite(policy.expiresAt)
    || now < policy.serverNow || now >= policy.expiresAt || dayAt(now) !== policy.today
    || !Array.isArray(policy.windows) || !policy.windows.every(validWindow)
    || !Array.isArray(policy.punches) || !policy.punches.every(p => p && ['in','out'].includes(p.kind) && Number.isFinite(Date.parse(p.time)))) return null;

  const punches = punchesForPlan(policy, snapshot);
  const {openPunch, nextPunch} = punchSession(punches, policy.windows, now, policy.today);
  const lastArrival = openPunch && Date.parse(openPunch.time);
  const openStart = openPunch?.shiftStart ?? (openPunch && policy.windows.find(window =>
    lastArrival >= window.arrivalStart && lastArrival <= window.arrivalEnd)?.start);
  // The server permits alternating punches when a verified policy has an empty window list.
  const timing = punchTiming(policy.windows, now, nextPunch, openStart, openPunch);
  const rules = policy.locations?.[Number.isFinite(timing.shiftStart) ? dayAt(timing.shiftStart) : policy.today];
  if (!rules || typeof rules.anywhere !== 'boolean' || !Array.isArray(rules.sites) || !rules.sites.every(validSite)) return null;
  let error = null;
  if (!timing.allowed) error = punchMessages.outside;
  else if (timing.cooldown) error = punchMessages.cooldown;
  else if (timing.kind !== nextPunch && !(timing.kind === 'out' && !openPunch &&
    canRecordUnpairedCheckout(punches, policy.windows, now, timing.shiftStart))) {
    error = queuedPunchRejection(timing.kind === 'out' ? 'You have already clocked out.' : 'You have already clocked in.');
  } else if (!rules.anywhere && !rules.sites.length) error = punchMessages.noLocation;
  return {timing, rules, error};
}

export function offlinePositionError(sites, coords) {
  if (!coordinate(coords?.latitude, 90) || !coordinate(coords?.longitude, 180)
    || !Number.isFinite(coords?.accuracy) || coords.accuracy < 0) return punchMessages.locationUnavailable;
  const radians = degrees => degrees * Math.PI / 180;
  let inside = false;
  for (const site of sites) {
    const a = Math.sin(radians(coords.latitude - site.latitude) / 2) ** 2 +
      Math.cos(radians(site.latitude)) * Math.cos(radians(coords.latitude)) * Math.sin(radians(coords.longitude - site.longitude) / 2) ** 2;
    const metres = 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
    if (metres + coords.accuracy <= site.radius) return null;
    if (metres <= site.radius) inside = true;
  }
  return queuedPunchRejection(inside ? 'Location accuracy is too low. Move closer to the workplace centre and try again.' :
    'You are outside the approved workplace area.');
}
