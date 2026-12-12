export function punchSession(punches, windows, now, today) {
  const localDay = punch => new Date(Date.parse(punch.time) + 10800000).toISOString().slice(0, 10);
  const lastPunch = punches.reduce((last, punch) => Number.isFinite(Date.parse(punch.time)) &&
    (!last || Date.parse(punch.time) >= Date.parse(last.time)) ? punch : last, null);
  let openPunch = lastPunch?.kind === 'in' ? lastPunch : null;
  if (openPunch) {
    const time = Date.parse(openPunch.time);
    const window = windows.find(w => openPunch.shiftStart != null ? w.start === openPunch.shiftStart :
      time >= w.arrivalStart && time <= w.arrivalEnd);
    const start = openPunch.shiftStart ?? window?.start ?? time;
    const end = openPunch.shiftEnd ?? window?.end;
    const laterShift = windows.some(w => w.start > start && now >= w.arrivalStart &&
      end != null && now >= end);
    const sameDay = localDay(openPunch) === today;
    const overnight = window && now <= window.departureEnd && now >= time;
    const closesAt = checkoutClosesAt(window, openPunch.flexible ? end : null);
    if (laterShift || (closesAt !== null && now >= closesAt) || (!sameDay && !overnight)) openPunch = null;
  }
  return {lastPunch, openPunch, nextPunch: openPunch ? 'out' : 'in'};
}

export function checkoutClosesAt(window, fallback) {
  return Number.isFinite(window?.departureEnd) ? window.departureEnd + 1 : window?.end ?? fallback ?? null;
}

export function punchTiming(windows, now, nextPunch, openShiftStart, lastPunch) {
  if (lastPunch?.flexible) {
    if (nextPunch === 'out') {
      const window = windows.find(item => item.start === openShiftStart);
      const shiftEnd = window?.end ?? lastPunch.shiftEnd;
      const closesAt = checkoutClosesAt(window, shiftEnd);
      return {kind:'out', allowed:closesAt === null || now < closesAt, flexible:true, shiftStart:openShiftStart, shiftEnd};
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
  return { kind, allowed, shiftStart: shift.start, shiftEnd:shift.end };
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
