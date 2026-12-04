// Hand-written so the phone shows exactly what the website shows, whatever the device's Intl data.
const HOUR = 3600000;
const pad = n => String(n).padStart(2, '0');
const riyadh = ms => { const d = new Date(ms + 3 * HOUR); return {h: d.getUTCHours(), m: d.getUTCMinutes(), day: d.toISOString().slice(0, 10)}; };
export const riyadhDay = ms => riyadh(ms).day;
export const clock24 = ms => { const {h, m} = riyadh(ms); return pad(h) + ':' + pad(m); };
const part12 = ms => { const {h, m} = riyadh(ms); return {h: (h % 12) || 12, m, pm: h >= 12}; };
const dayPeriod = (pm, language) => language === 'ar' ? (pm ? 'م' : 'ص') :
  language === 'zh-CN' ? (pm ? '下午' : '上午') : (pm ? 'PM' : 'AM');
export function clock(ms, timeFormat, language = 'ar') {
  if (!Number.isFinite(ms)) return '—';
  if (timeFormat === '24') return clock24(ms);
  const {h, m, pm} = part12(ms);
  return pad(h) + ':' + pad(m) + ' ' + dayPeriod(pm, language);
}
export function clockRange(a, b, timeFormat, language = 'ar') {
  if (timeFormat === '24') return clock24(a) + '–' + clock24(b);
  const x = part12(a), y = part12(b);
  if (x.pm === y.pm) return x.h + ':' + pad(x.m) + '–' + y.h + ':' + pad(y.m) + ' ' + dayPeriod(y.pm, language);
  return x.h + ':' + pad(x.m) + ' ' + dayPeriod(x.pm, language) + ' – ' + y.h + ':' + pad(y.m) + ' ' + dayPeriod(y.pm, language);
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
export const weekdayOf = (day, language = 'ar') => {
  const date = new Date(day + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime())) return '';
  return language === 'ar' ? weekdays[date.getUTCDay()] :
    new Intl.DateTimeFormat(language, {weekday: 'long', timeZone: 'UTC'}).format(date);
};
export const monthLabel = month => months[Number(month.slice(5, 7)) - 1] + ' ' + month.slice(0, 4);
export function requestDates(request) {
  const start = Date.parse(request.date), end = Date.parse(request.end);
  if (!Number.isFinite(start)) return dateText(request.submittedOn) || '—';
  return end > start ? dateText(request.date) + ' — ' + dateText(request.end) : dateText(request.date);
}
export function recordedDuration(minutes, language = 'ar') {
  if (!Number.isFinite(minutes)) return '—';
  const h = Math.floor(Math.max(0, minutes) / 60), r = Math.floor(Math.max(0, minutes) % 60);
  if (language === 'zh-CN') return h + ' 小时' + (r ? ' ' + r + ' 分钟' : '');
  if (language === 'en') return h + ' h' + (r ? ' ' + r + ' min' : '');
  return h + ' س' + (r ? ' و' + r + ' د' : '');
}
export const hhmm = minutes => pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60);
export const riyadhHour = ms => riyadh(ms).h;
