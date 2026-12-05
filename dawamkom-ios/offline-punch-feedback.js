// Never report an uncertain delivery as either a saved or a rejected punch.
export const punchMessages = {
  locating: ['جارٍ تحديد موقعك…', 'Finding your location…'],
  sending: ['جارٍ إرسال البصمة، انتظر التأكيد…', 'Sending your punch. Please wait for confirmation…'],
  offline: ['لم تُرسل البصمة: لا يوجد اتصال بالإنترنت. اتصل ثم حاول مجددًا.', 'Punch not sent: you are offline. Reconnect and try again.'],
  locationDenied: ['لم تُرسل البصمة: اسمح بالوصول إلى الموقع من إعدادات الجهاز أو المتصفح.', 'Punch not sent: allow location access in your device or browser settings.'],
  locationTimeout: ['لم تُرسل البصمة: انتهت مهلة تحديد الموقع. حاول مجددًا في مكان أوضح.', 'Punch not sent: location timed out. Try again with a clearer GPS signal.'],
  locationUnavailable: ['لم تُرسل البصمة: تعذّر تحديد موقعك. تأكد من تشغيل خدمة الموقع وحاول مجددًا.', 'Punch not sent: your location is unavailable. Turn on location services and try again.'],
  noLocation: ['لم تُرسل البصمة: لم تحدد الإدارة موقعًا مسموحًا للحضور. تواصل مع مديرك.', 'Punch not sent: your employer has not configured an attendance location. Contact your manager.'],
  outsideLocation: ['خارج موقع العمل المسموح', 'You are outside the approved workplace area.'],
  locationRulesUnavailable: ['تعذّر التحقق من مواقع الحضور المسموحة. اتصل بالإنترنت وحدّث الصفحة.', 'Could not verify the allowed attendance locations. Reconnect and refresh the page.'],
  alreadyQueued: ['هذه البصمة بانتظار المزامنة.', 'This punch is already waiting to sync.'],
  outside: ['لم تُسجل البصمة: الوقت خارج نافذة تسجيل البصمة المسموح بها. يمكنك تقديم طلب تصحيح بصمة.', 'Punch not recorded: outside the allowed time window. You can submit a punch correction request.'],
  missingIn: ['لم تُسجل بصمة الانصراف: لا توجد بصمة دخول سابقة. قدّم طلب تصحيح بصمة إذا حضرت.', 'Clock-out not recorded: there is no prior clock-in. Submit a punch correction if you attended.'],
  cooldown: ['لم تُسجل البصمة: انتظر قليلًا قبل تسجيل بصمة أخرى.', 'Punch not recorded: wait before recording another punch.'],
  uncertain: ['تعذّر تأكيد وصول البصمة بسبب مشكلة في الاتصال أو الخادم. راجع سجل الحضور قبل إعادة المحاولة؛ قد تكون وصلت.', 'Could not confirm your punch because of a connection or server problem. Check your attendance record before retrying; it may have arrived.'],
  localSaveUnverified: ['تعذّر التحقق من حفظ البصمة على هذا الجهاز. راجع سجل الحضور قبل إعادة المحاولة.', 'Could not verify that your punch was saved on this device. Check Attendance before trying again.'],
  clockInQueued: ['حُفظت بصمة الحضور على هذا الجهاز بانتظار المزامنة.', 'Clock-in saved on this device. Waiting to sync.'],
  clockOutQueued: ['حُفظت بصمة الانصراف على هذا الجهاز بانتظار المزامنة.', 'Clock-out saved on this device. Waiting to sync.'],
  clockInConfirmed: ['تم تأكيد بصمة الحضور.', 'Clock-in confirmed.'],
  clockOutConfirmed: ['تم تأكيد بصمة الانصراف.', 'Clock-out confirmed.'],
  outsideShiftReview: ['لم تُسجّل البصمة في الحضور. يمكنك تقديم طلب تغيير فترة لمراجعة المحاولة.', 'The punch was not recorded in Attendance. You can request a shift change to review the attempt.'],
  savedOutMissingIn: ['تم حفظ بصمة الانصراف، لكن بصمة الدخول مفقودة.', 'Your clock-out was saved, but your clock-in is missing.'],
};
export const punchSavedMessage = (kind, confirmed = false) =>
  punchMessages[(kind === 'out' ? 'clockOut' : 'clockIn') + (confirmed ? 'Confirmed' : 'Queued')];
const rejectionMessages = {
  'Outside the punch time window.': 'outside',
  'Clock in before clocking out.': 'missingIn',
  'Wait before recording another punch.': 'cooldown',
  'You have already clocked out.': ['لم تُسجل بصمة جديدة: لديك بصمة انصراف مسجلة لهذه الفترة. راجع سجل الحضور.', 'No new punch recorded: you have already clocked out for this shift. Check your attendance record.'],
  'You are outside the approved workplace area.': 'outsideLocation',
  'Location accuracy is too low. Move closer to the workplace centre and try again.': ['لم تُسجل البصمة: دقة الموقع غير كافية. اقترب من مركز موقع العمل وحاول مجددًا.', 'Punch not recorded: location accuracy is too low. Move closer to the workplace centre and try again.'],
  'You have already clocked in.': ['لم تُسجل بصمة جديدة: لديك بصمة حضور مسجلة مسبقًا. راجع سجل الحضور.', 'No new punch recorded: you have already clocked in. Check your attendance record.'],
};
export function queuedPunchRejection(error) {
  const reason = rejectionMessages[error];
  return punchMessages[reason] ?? reason ?? [
    'لم تُعتمد البصمة. راجع سجل الحضور وقدّم طلب تصحيح إذا لزم.',
    'The punch was not accepted. Check Attendance and request a correction if needed.',
  ];
}
export function attendanceClock(language, timeFormat) {
  return new Intl.DateTimeFormat(language, {
    timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', hourCycle: timeFormat === '24' ? 'h23' : 'h12',
  });
}
export function punchFeedbackText(message, punchedAt, clock) {
  return Number.isFinite(punchedAt) ? message + ' · ' + clock.format(punchedAt) : message;
}
export function punchLocationRulesFor(employee, timing, now) {
  const dayAt = time => new Date(time + 10800000).toISOString().slice(0, 10);
  if (dayAt(now) !== employee.today) return;
  return employee.punchLocationRules?.[dayAt(Number.isFinite(timing.shiftStart) ? timing.shiftStart : now)];
}

export function punchPositionError(sites, coords) {
  if (!Array.isArray(sites)) return punchMessages.locationRulesUnavailable;
  if (!sites.length) return punchMessages.noLocation;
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
  return inside ? queuedPunchRejection('Location accuracy is too low. Move closer to the workplace centre and try again.') :
    punchMessages.outsideLocation;
}

export async function submitPunch({timing, nextPunch, hasLocations, anywhere, sites, alreadyQueued, online, locate, send, enqueue, capturedAt, feedback, observe}) {
  const report = (key, tone='error', punchedAt) => feedback(punchMessages[key] ?? key, key === 'cooldown' ? 'notice' : tone, punchedAt);
  const blocked=(key,tone,coords)=>{observe?.('blocked',(punchMessages[key]??key)[1],coords);report(key,tone);};
  if (!online && !enqueue) { blocked('offline'); return; }
  if (enqueue && timing.allowed === false) { blocked('outside'); return; }
  if (enqueue && timing.cooldown) { blocked('cooldown'); return; }
  let coords = {};
  let locationIssue = !anywhere && !hasLocations ? 'noLocation' : undefined;
  if (!anywhere && hasLocations) {
    report('locating','pending');
    try { ({coords} = await locate()); }
    catch(error) { locationIssue = error?.code === 1 ? 'locationDenied' : error?.code === 3 ? 'locationTimeout' : 'locationUnavailable'; }
  }
  const values = {latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy,kind:timing.kind};
  if (!anywhere && !locationIssue) {
    const error = punchPositionError(sites, coords);
    if (error) { blocked(error,'error',coords); return; }
  }
  if (enqueue) {
    if (locationIssue) { blocked(locationIssue); return; }
    if (alreadyQueued) { blocked('alreadyQueued','notice',coords); return; }
    try { await enqueue({...values, capturedAt}); }
    catch {
      observe?.('failed','Could not save the punch on this device.',coords);
      report('localSaveUnverified');
      return;
    }
    observe?.('queued',undefined,coords);
    report(punchSavedMessage(timing.kind), 'queued', capturedAt);
    return {queued:true};
  }
  report('sending','pending');
  let result;
  try { result = await send(values); }
  catch { observe?.('failed','The server response could not be confirmed.',coords);report('uncertain'); return; }
  if (!result.ok) {
    observe?.('failed',locationIssue ? punchMessages[locationIssue][1] : result.error || 'The server response could not be confirmed.',coords);
    if (result.httpStatus >= 500) report('uncertain');
    else if (result.attemptRecorded) {
      const reason = rejectionMessages[result.error] ?? locationIssue;
      const pair = punchMessages[reason] ?? reason;
      if (Array.isArray(pair)) report(pair.map(message => message.replace(/^.*?:\s*/, '')));
      else report(['لم تُعتمد البصمة.', 'Punch not accepted.']);
    }
    else if ([401,403].includes(result.httpStatus) && !rejectionMessages[result.error])
      report(['لم تُسجل البصمة: تعذّر التحقق من صلاحية الدخول. حدّث الصفحة وسجّل الدخول مجددًا إذا طُلب منك.', 'Punch not recorded: your access could not be verified. Refresh and sign in again if prompted.']);
    else if (['You have already clocked in.', 'You have already clocked out.'].includes(result.error)) report(rejectionMessages[result.error], 'notice');
    else report(rejectionMessages[result.error] ?? [
      'لم تُسجل البصمة: ' + (result.error || 'رفض الخادم الطلب. تواصل مع مديرك.'),
      'Punch not recorded: ' + (result.error || 'The server rejected the request. Contact your manager.'),
    ]);
    return;
  }
  if (result.saved !== true) { observe?.('failed','The server response could not be confirmed.',coords);report('uncertain'); return; }
  const punchedAt = Date.parse(result.punchTime);
  if (result.outsideTimeWindow) {
    report('outsideShiftReview');
    return;
  }
  report(timing.kind === 'out' && nextPunch !== 'out' ? 'savedOutMissingIn' : punchSavedMessage(timing.kind,true),'success', punchedAt);
  return result;
}
