// Pure helpers for the request details sheet: what a request asks for, by type.
const DAY = 86400000;
const iso = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

export function requestDayCount(request) {
  if (!iso(request?.date)) return null;
  const end = iso(request.end) && request.end >= request.date ? request.end : request.date;
  return Math.round((Date.parse(end) - Date.parse(request.date)) / DAY) + 1;
}

// Arabic counted noun: يوم واحد، يومان، ٣ أيام، ١١ يومًا.
export function dayWord(count, language = 'ar') {
  if (language === 'en') return count === 1 ? 'day' : 'days';
  if (language === 'zh-CN') return '天';
  if (count === 1) return 'يوم';
  if (count === 2) return 'يومان';
  return count >= 3 && count <= 10 ? 'أيام' : 'يوم';
}

export const leaveCancellation = 'Leave cancellation';
export const isLeaveRequest = (request, leaveTypes = []) =>
  Boolean(request) && (leaveTypes.includes(request.type) || / leave( |$)/i.test(request.type ?? '')) && request.type !== leaveCancellation;

// "08:00" or minutes since midnight → "08:00"; anything else → ''.
export function periodClock(value) {
  if (typeof value === 'string' && /^\d{1,2}:\d{2}$/.test(value)) return value.padStart(5, '0');
  if (Number.isFinite(value) && value >= 0) {
    const minutes = Math.round(value) % 1440;
    return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
  }
  return '';
}

export function periodRange(start, end) {
  const a = periodClock(start), b = periodClock(end);
  return a && b ? a + ' – ' + b : '';
}

// Pending decline: quick reasons first, then the manager's own words.
export function declineNote(reasons, note) {
  return [...reasons, String(note ?? '').trim()].filter(Boolean).join(' — ');
}
