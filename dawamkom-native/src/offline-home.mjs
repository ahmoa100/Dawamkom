import {riyadhDay} from './format.js';

const dayFields = ['nextPunch', 'timingKind', 'openShiftStart', 'shiftStartsAt', 'shiftEndsAt',
  'arrivalClosesAt', 'departureClosesAt', 'checkoutMissing', 'punchedInAt', 'punchedOutToday', 'flexibleDay', 'flexibleActiveSince', 'flexibleActiveUntil',
  'flexibleCompletedMilliseconds', 'attendanceWork'];
const pick = (source, keys) => Object.fromEntries(keys.filter(key => source?.[key] != null).map(key => [key, source[key]]));
const emailOf = value => String(value || '').trim().toLowerCase();
const homeFields = ['staffId', 'name', 'nameAr', 'nameEn', 'timeFormat', 'clockOffset', 'queuedPunchEnabled',
  'canReviewTeam', 'canViewDocuments', 'canManageDocuments', 'canManageFollowUp'];

export function homeAccount(origin, space, email) {
  const address = emailOf(email);
  return {email: address, key: address ? 'dawamkom:native-home:v1:' + JSON.stringify([origin, space.prefix, address]) : null,
    prefix: space.prefix, staffId: null, invalid: false, sequence: 0};
}

export function matchesHomeAccount(account, result) {
  return Boolean(result?.staffId && (!account.email || account.email === emailOf(result.email)) &&
    (!account.staffId || account.staffId === result.staffId));
}

export function captureHome(session) {
  const policy = session.offlinePunchPolicy;
  return {
    ...pick(session, [...homeFields, 'today', 'punchFromAnywhere', 'hasLocations', ...dayFields]),
    attendanceTypes: (session.attendanceTypes ?? []).filter(type => typeof type === 'string'),
    ...(Array.isArray(session.permissionRequestTypes) && {
      permissionRequestTypes: session.permissionRequestTypes.filter(type => typeof type === 'string'),
    }),
    leaveTypes: (session.leaveTypes ?? []).filter(type => typeof type === 'string'),
    teamSummary: session.canReviewTeam ? pick(session.teamSummary, ['staff', 'present']) : null,
    offlinePendingApprovals: session.canReviewTeam
      ? (session.teamRequests ?? []).filter(item => item.status === 'Pending').length + (session.deviceRequests ?? []).length : 0,
    offlineHomeRequestCount: (session.homeRequests ?? []).length,
    scheduledPeriods: (session.scheduledPeriods ?? []).map(period => pick(period, ['name', 'start', 'end'])),
    lastFlexiblePunch: session.lastFlexiblePunch ? pick(session.lastFlexiblePunch, ['kind', 'time', 'shiftEnd', 'flexible']) : null,
    todayPunchTimes: pick(session.todayPunchTimes, ['arrival', 'departure']),
    offlinePunchPolicy: session.queuedPunchEnabled && policy?.staffId === session.staffId && policy.today === session.today ? policy : null,
  };
}

export function offlineHome(cached, now = Date.now()) {
  if (!cached?.staffId || !Number.isFinite(cached.clockOffset) || !/^\d{4}-\d{2}-\d{2}$/.test(cached.today)) return null;
  const today = riyadhDay(now + cached.clockOffset);
  const sameDay = today === cached.today;
  const session = sameDay ? {...cached} : {
    ...pick(cached, [...homeFields, 'attendanceTypes', 'permissionRequestTypes', 'leaveTypes', 'offlinePendingApprovals', 'offlineHomeRequestCount']),
    teamSummary: cached.canReviewTeam ? pick(cached.teamSummary, ['staff']) : null,
    today, nextPunch: 'in', offlinePunchPolicy: null,
  };
  session.offlineSnapshot = true;
  session.punchWindows = session.offlinePunchPolicy?.windows ?? [];
  const log = value => Number.isFinite(value) ? {time: new Date(value).toISOString()} : null;
  const times = session.todayPunchTimes;
  return {session, punches: times ? {day: today, arrival: log(times.arrival), departure: log(times.departure)} : null};
}

// Serialize a sign-out deletion after any previously queued snapshot write.
export function homeSnapshots(storage) {
  let pending = Promise.resolve();
  const change = task => { const next = pending.then(task); pending = next.catch(() => {}); return next; };
  return {
    async read(account) {
      if (!account.key) return null;
      await pending;
      try {
        const record = JSON.parse(await storage.getItem(account.key));
        return record?.key === account.key && record.home?.staffId ? record.home : null;
      } catch { return null; }
    },
    write(account, home) {
      return change(() => account.key && !account.invalid ? storage.setItem(account.key, JSON.stringify({key: account.key, home})) : undefined);
    },
    clear(account) { return change(() => account?.key ? storage.removeItem(account.key) : undefined); },
  };
}
