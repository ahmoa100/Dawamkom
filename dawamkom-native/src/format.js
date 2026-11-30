// Hand-written so the phone shows exactly what the website shows, whatever the device's Intl data.
const HOUR = 3600000;
const pad = n => String(n).padStart(2, '0');
const riyadh = ms => { const d = new Date(ms + 3 * HOUR); return {h: d.getUTCHours(), m: d.getUTCMinutes(), day: d.toISOString().slice(0, 10)}; };
export const riyadhDay = ms => riyadh(ms).day;
export const clock24 = ms => { const {h, m} = riyadh(ms); return pad(h) + ':' + pad(m); };
const part12 = ms => { const {h, m} = riyadh(ms); return {h: (h % 12) || 12, m, pm: h >= 12}; };
export function clock(ms, timeFormat) {
  if (!Number.isFinite(ms)) return '—';
  if (timeFormat === '24') return clock24(ms);
  const {h, m, pm} = part12(ms);
  return pad(h) + ':' + pad(m) + ' ' + (pm ? 'م' : 'ص');
}
export function clockRange(a, b, timeFormat) {
  if (timeFormat === '24') return clock24(a) + '–' + clock24(b);
  const x = part12(a), y = part12(b);
  if (x.pm === y.pm) return x.h + ':' + pad(x.m) + '–' + y.h + ':' + pad(y.m) + ' ' + (y.pm ? 'م' : 'ص');
  return x.h + ':' + pad(x.m) + ' ' + (x.pm ? 'م' : 'ص') + ' – ' + y.h + ':' + pad(y.m) + ' ' + (y.pm ? 'م' : 'ص');
}
const iso = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
export function dateText(value) {
  if (value === null || value === undefined || value === '') return '';
  if (iso(value)) return value.slice(8, 10) + '/' + value.slice(5, 7) + '/' + value.slice(0, 4);
  const ms = typeof value === 'number' ? value : Date.parse(value);
  if (!Number.isFinite(ms)) return String(value);
  const day = riyadh(ms).day;
  return day.slice(8, 10) + '/' + day.slice(5, 7) + '/' + day.slice(0, 4);
}
export const weekdays = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const months = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
export const weekdayOf = day => weekdays[new Date(day + 'T00:00:00Z').getUTCDay()];
export const monthLabel = month => months[Number(month.slice(5, 7)) - 1] + ' ' + month.slice(0, 4);
export function requestDates(request) {
  const start = Date.parse(request.date), end = Date.parse(request.end);
  if (!Number.isFinite(start)) return dateText(request.submittedOn) || '—';
  return end > start ? dateText(request.date) + ' — ' + dateText(request.end) : dateText(request.date);
}
export function recordedDuration(minutes) {
  if (!Number.isFinite(minutes)) return '—';
  const h = Math.floor(Math.max(0, minutes) / 60), r = Math.floor(Math.max(0, minutes) % 60);
  return h + ' س' + (r ? ' و' + r + ' د' : '');
}
export const hhmm = minutes => pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60);
export const riyadhHour = ms => riyadh(ms).h;
