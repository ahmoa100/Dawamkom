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
