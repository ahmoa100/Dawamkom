import {officialHolidaysOn} from './official-holidays.js';
export const defaultPeriodIds = person => person.periodIds ?? (person.periodId ? [person.periodId] : []);
export const isFlexiblePeriod = period => period?.kind === 'flexible';
// Missing scope is a legacy shared period; new definitions carry explicit branches.
export const periodAvailableFor = (period, person) => (!Array.isArray(period?.branchIds) || period.branchIds.includes(person?.branchId)) && !period?.disabledBranchIds?.includes(person?.branchId);
export function periodOnDay(period, day) {
  if (!period || !day) return period;
  const prior = period.priorDefinitions?.find(version => day < version.until);
  return prior ? { ...period, ...prior.schedule } : period;
}
export function periodSchedule(period) {
  const { name, kind, flexible, start, end, duration, arrival, departure, weekdays } = period;
  return { name, nameEn: period.nameEn ?? '', kind: kind ?? null, flexible: flexible ?? false, start, end, duration,
    arrival: arrival ?? null, departure: departure ?? null, weekdays: weekdays ?? null, overtime: period.overtime ?? null };
}
export function scheduledOvertimeMinutes(range, punches) {
  const { overtime, duration } = range.period;
  if (!overtime) return 0;
  let opened = null;
  let worked = 0;
  let extra = 0;
  const limit = overtime.minutes * 60000;
  for (const punch of punches) {
    const at = Date.parse(punch.time);
    if (!Number.isFinite(at)) continue;
    if (punch.kind === 'in') { opened = at; continue; }
    if (punch.kind !== 'out' || opened === null || at < opened) continue;
    const threshold = overtime.mode === 'required' ? opened + Math.max(0, duration * 60000 - worked) : range.end;
    const end = overtime.mode === 'scheduled' ? Math.min(at, range.end + limit) : at;
    extra += Math.max(0, end - Math.max(opened, range.end, threshold));
    worked += at - opened;
    opened = null;
  }
  return Math.floor(Math.min(extra, limit) / 60000);
}
export function assignedStaffForPeriod(workspace, periodId, today) {
  const datedStaff = new Set((workspace.workAssignments ?? []).filter(entry =>
    entry.periodId === periodId && entry.date >= today && !entry.restDay).map(entry => entry.staffId));
  return (workspace.staff ?? []).filter(person => person.status !== 'Removed' &&
    (datedStaff.has(person.id) || defaultPeriodIds(person).includes(periodId)));
}
export function periodDurationMinutes(period) {
  if (!period) return 0;
  if (isFlexiblePeriod(period)) return Number(period.duration) || 0;
  const minutes = value => { const [h,m] = (value ?? '').split(':').map(Number); return h*60+m; };
  return (minutes(period.end)-minutes(period.start)+1440)%1440 || 0;
}
export function periodsOverlap(a,b) {
  if (!a || !b) return false;
  const minutes = value => { const [h,m] = (value ?? '').split(':').map(Number); return h*60+m; };
  const startA=minutes(a.start),startB=minutes(b.start);
  const length=p=>(minutes(p.end)-minutes(p.start)+1440)%1440;
  if (![startA,startB].every(Number.isFinite)) return true;
  return [-1440,0,1440].some(offset => startA < startB+offset+length(b) && startB+offset < startA+length(a));
}
export function periodBounds(period, day) {
  const midnight = Date.parse(day + 'T00:00:00+03:00');
  if (isFlexiblePeriod(period) && (!period.start || !period.end)) return { start: midnight, end: midnight + 86400000 };
  const start = Date.parse(day + 'T' + period.start + ':00+03:00');
  const end = Date.parse(day + 'T' + period.end + ':00+03:00') + (period.end < period.start ? 86400000 : 0);
  return { start, end };
}
export function periodPunchWindow(period, start, end) {
  const flexible = isFlexiblePeriod(period);
  return {start,end,flexible,
    arrivalStart:flexible ? start : start-(period.arrival?.before ?? 60)*60000,
    arrivalEnd:flexible ? end-1 : start+(period.arrival?.after ?? 60)*60000,
    departureStart:flexible ? start : end-(period.departure?.before ?? 60)*60000,
    departureEnd:flexible ? end-1 : end+(period.departure?.after ?? 60)*60000};
}
export const allowsAnywhere = (workspace, person) =>
  person?.attendanceMethods?.anywhere ?? Boolean(workspace.punchFromAnywhere);
export const allowsCompanyLocation = person => person?.attendanceMethods?.company ?? true;
export const scheduleWeekday = day => new Date(day + 'T00:00:00Z').getUTCDay();
export const periodActiveOn = (period,day) => !Array.isArray(period?.weekdays) || period.weekdays.includes(scheduleWeekday(day));
export const periodColors = [
  '#8754ac', '#ad681c', '#16805b', '#316dcc', '#b14165', '#698822', '#b3482b', '#5350a4',
  '#ce9a18', '#008a91', '#e4699d', '#993849', '#4a687a', '#784b33', '#77a9df', '#a7bd43',
];
export const validPeriodColor = color => typeof color === 'string' && /^#[\da-f]{6}$/i.test(color);
export const periodDefaultColor = index => periodColors[index % periodColors.length];
export const periodDisplayColor = (period, index) => validPeriodColor(period?.color) ? period.color : periodDefaultColor(index);
export function nextPeriodColor(periods) {
  const used = new Set(periods.map((period, index) => periodDisplayColor(period, index).toLowerCase()));
  return periodColors.find(color => !used.has(color)) ?? periodDefaultColor(periods.length);
}

export function isDefaultRestDay(workspace, person, weekday) {
  return Boolean(person.restWeekdays?.includes(weekday) ||
    workspace.workSchedule?.recurringRestDays?.includes(weekday) ||
    !workspace.workSchedule?.days?.includes(weekday));
}

export function periodOverrides(workspace, person, day) {
  return (workspace.workAssignments ?? []).filter(entry => entry.staffId === person.id && entry.date === day);
}

export function effectivePeriodIds(workspace, person, day) {
  if(officialHolidaysOn(workspace,person,day).length)return [];
  const overrides = periodOverrides(workspace, person, day);
  if (overrides.length) return overrides.map(entry => entry.periodId).filter(Boolean);
  return (!person.joinDate || day >= person.joinDate) && !isDefaultRestDay(workspace, person, scheduleWeekday(day))
    ? defaultPeriodIds(person).filter(id=>{const period=periodOnDay(workspace.workPeriods.find(p=>p.id===id),day);return periodAvailableFor(period,person)&&periodActiveOn(period,day);}) : [];
}

// Reclassify schedule metadata only; raw punch times, devices and locations remain intact.
export function reassignShiftPunches(workspace, person, days, period, requestId) {
  const periods = Array.isArray(period) ? period : [period];
  const starts = new Map();
  for (const day of days) for (const id of effectivePeriodIds(workspace, person, day)) {
    const previous = periodOnDay(workspace.workPeriods.find(item => item.id === id),day);
    if (previous) starts.set(periodBounds(previous, day).start, day);
  }
  const selected = new Set(days);
  for (const punch of workspace.punches) {
    if (punch.staffId !== person.id) continue;
    const assignedDay = punch.shiftStart == null ? punch.date :
      starts.get(punch.shiftStart) ?? new Date(punch.shiftStart + 10800000).toISOString().slice(0, 10);
    const day = selected.has(assignedDay) ? assignedDay : null;
    if (!day) continue;
    const time=Date.parse(punch.time);
    const target=periods.length===1 ? periods[0] : [...periods].sort((a,b)=>{
      const x=periodBounds(a,day),y=periodBounds(b,day);
      return Math.abs(time-(punch.kind==='in'?x.start:x.end))-Math.abs(time-(punch.kind==='in'?y.start:y.end));
    })[0];
    const bounds = periodBounds(target, day);
    (punch.shiftChanges ??= []).push({requestId, shiftStart: punch.shiftStart ?? null,
      shiftEnd: punch.shiftEnd ?? null, flexible: Boolean(punch.flexible)});
    punch.shiftStart = bounds.start;
    punch.shiftEnd = bounds.end;
    punch.flexible = isFlexiblePeriod(target);
  }
}

export function isScheduleRestDay(workspace, person, day) {
  if(officialHolidaysOn(workspace,person,day).length)return true;
  const overrides = periodOverrides(workspace, person, day);
  return overrides.length ? overrides.every(entry => !entry.periodId && entry.restDay !== false) :
    isDefaultRestDay(workspace, person, scheduleWeekday(day)) || (defaultPeriodIds(person).length>0 &&
      !defaultPeriodIds(person).some(id=>{const period=periodOnDay(workspace.workPeriods.find(p=>p.id===id),day);return periodAvailableFor(period,person)&&periodActiveOn(period,day);}));
}

// An unfinished historical shift remains incomplete; it is not today's open session.
export function punchSession(punches, windows, now, today) {
  const localDay = punch => new Date(Date.parse(punch.time) + 10800000).toISOString().slice(0, 10);
  const lastPunch = punches.reduce((last, punch) => Number.isFinite(Date.parse(punch.time)) &&
    (!last || Date.parse(punch.time) >= Date.parse(last.time)) ? punch : last, null);
  let openPunch = lastPunch?.kind === 'in' ? lastPunch : null;
  let departureClosesAt = null;
  if (openPunch) {
    const time = Date.parse(openPunch.time);
    const window = windows.find(w => openPunch.shiftStart != null ? w.start === openPunch.shiftStart :
      time >= w.arrivalStart && time <= w.arrivalEnd);
    const start = openPunch.shiftStart ?? window?.start ?? time;
    const end = openPunch.shiftEnd ?? window?.end;
    const laterShift = windows.some(w => w.start > start && now >= w.arrivalStart &&
      end != null && now >= end);
    const sameDay = localDay(openPunch) === today;
    departureClosesAt = checkoutClosesAt(window, openPunch.flexible ? end : undefined);
    const expired = departureClosesAt !== null && now >= departureClosesAt;
    const overnight = window && !expired && now >= time;
    if (expired || (departureClosesAt === null && laterShift) || (!sameDay && !overnight)) openPunch = null;
  }
  return {lastPunch, openPunch, departureClosesAt, nextPunch: openPunch ? 'out' : 'in'};
}

// The final millisecond of the configured checkout window is still valid.
export function checkoutClosesAt(window, fallback) {
  return Number.isFinite(window?.departureEnd) ? window.departureEnd + 1 : window?.end ?? fallback ?? null;
}

export function punchTiming(windows, now, nextPunch, openShiftStart, lastPunch) {
  if (lastPunch?.flexible) {
    if (nextPunch === 'out') {
      const window = windows.find(item => item.start === openShiftStart);
      const shiftEnd = window?.end ?? lastPunch.shiftEnd;
      const closesAt = checkoutClosesAt(window, shiftEnd);
      return {kind:'out',allowed:closesAt === null || now < closesAt,flexible:true,shiftStart:openShiftStart,shiftEnd};
    }
  }
  const isArrival = shift => now >= shift.arrivalStart && now <= shift.arrivalEnd;
  const isDeparture = shift => now >= shift.departureStart && now <= shift.departureEnd;
  const shift = windows.find(item => item.start === openShiftStart) ??
    windows.find(isArrival) ?? windows.find(isDeparture) ??
    windows.find(item => now >= item.start && now <= item.end) ??
    windows.find(item => item.start > now) ?? windows.at(-1);
  if (!shift) return { kind: nextPunch, allowed: true };
  if (shift.flexible) return { kind: nextPunch, allowed: now >= shift.start && now < shift.end, flexible: true, shiftStart: shift.start, shiftEnd: shift.end };
  const midpoint = (shift.start + shift.end) / 2;
  const kind = (isArrival(shift) && nextPunch !== 'out') || now < midpoint ? 'in' : 'out';
  const allowed = kind === 'in' ? isArrival(shift) :
    isDeparture(shift) && (openShiftStart == null || openShiftStart === shift.start);
  return { kind, allowed, shiftStart: shift.start };
}

// Save a real departure without inventing an arrival, within its scheduled
// checkout window. A second exit for the same shift is never accepted.
export function canRecordUnpairedCheckout(punches, windows, now, shiftStart) {
  const shift = windows.find(item => item.start === shiftStart);
  if (!shift || shift.flexible || now < shift.departureStart || now > shift.departureEnd) return false;
  return !punches.some(punch => punch.kind === 'out' && (punch.shiftStart != null
    ? punch.shiftStart === shift.start
    : Date.parse(punch.time) >= shift.start && Date.parse(punch.time) <= shift.departureEnd));
}

// The home card shows the first arrival and the last departure of the Riyadh day.
export function attendanceDayTimes(day, punches, recorded) {
  const start = Date.parse(day + 'T00:00:00+03:00');
  let arrival = recorded?.arrival ?? null, departure = recorded?.departure ?? null;
  for (const punch of punches) {
    if (punch.date && punch.date !== day) continue;
    const at = punch.capturedAt ?? Date.parse(punch.time);
    if (!Number.isFinite(at) || (!punch.date && !(at >= start && at < start + 86400000))) continue;
    if (punch.kind === 'in' && (arrival === null || at < arrival)) arrival = at;
    if (punch.kind === 'out' && (departure === null || at > departure)) departure = at;
  }
  return {arrival, departure};
}

export function flexibleDayTotals(punches, day, now, bounds) {
  const start = bounds?.start ?? Date.parse(day + 'T00:00:00+03:00');
  const windowEnd = bounds?.end ?? start + 86400000;
  const end = Math.min(windowEnd, now);
  let open;
  let completedMilliseconds = 0;
  for (const punch of [...punches].sort((a, b) => Date.parse(a.time) - Date.parse(b.time))) {
    if (punch.kind === 'in') {
      const dayOf = p => p.date ?? new Date(Date.parse(p.time) + 10800000).toISOString().slice(0,10);
      const differentShift = open && (punch.shiftStart != null && open.shiftStart != null ?
        punch.shiftStart !== open.shiftStart : dayOf(punch) !== dayOf(open));
      if (!open || differentShift) open = punch;
    }
    else if (punch.kind === 'out' && open) {
      if (open.flexible) completedMilliseconds += Math.max(0,
        Math.min(Date.parse(punch.time), open.shiftEnd ?? Infinity, end) - Math.max(Date.parse(open.time), start));
      open = undefined;
    }
  }
  return {
    completedMilliseconds,
    activeSince: open?.flexible && now < Math.min(open.shiftEnd ?? Infinity, windowEnd) &&
      Math.max(Date.parse(open.time), start) < end ? Math.max(Date.parse(open.time), start) : null,
    activeUntil: open?.flexible ? Math.min(open.shiftEnd ?? Infinity, windowEnd) : null,
  };
}

export function assignedToPunchLocation(branch, location, person) {
  const overrides = location.attendanceStaffOverrides;
  if (overrides && Object.hasOwn(overrides, person.id)) return overrides[person.id] === true;
  return branch.staffIds?.length ? branch.staffIds.includes(person.id) : !person.branchId || person.branchId === branch.id;
}

export function schedulePunchSites(workspace) {
  return workspace.locations.flatMap(branch => [branch, ...(branch.additionalLocations ?? [])]
    .filter(site => Number.isFinite(site.latitude) && Math.abs(site.latitude) <= 90 &&
      Number.isFinite(site.longitude) && Math.abs(site.longitude) <= 180 && site.radius > 0)
    .map(site => ({branch, site})));
}

export function scheduledPunchSiteId(workspace, person, day) {
  return periodOverrides(workspace, person, day).find(entry => entry.periodId && entry.punchSiteId)?.punchSiteId;
}

export function scheduledPunchAnywhere(workspace, person, day) {
  return periodOverrides(workspace, person, day).some(entry => entry.periodId && entry.punchAnywhere === true);
}

export function allowsScheduledPunchAnywhere(workspace, person, day) {
  return !scheduledPunchSiteId(workspace, person, day) &&
    (scheduledPunchAnywhere(workspace, person, day) || allowsAnywhere(workspace, person));
}
