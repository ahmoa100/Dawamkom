// Copied from the website (public/punch-feedback.js) so the phone shows the same punch messages.
// Never report an uncertain delivery as either a saved or a rejected punch.
export const punchMessages = {
  locating: ['جارٍ تحديد موقعك…', 'Finding your location…', "正在定位…"],
  sending: ['جارٍ إرسال البصمة، انتظر التأكيد…', 'Sending your punch. Please wait for confirmation…', "正在发送打卡，请等待确认…"],
  offline: ['لم تُرسل البصمة: لا يوجد اتصال بالإنترنت. اتصل ثم حاول مجددًا.', 'Punch not sent: you are offline. Reconnect and try again.', "打卡未发送：网络已断开。请连接后重试。"],
  locationDenied: ['لم تُرسل البصمة: اسمح بالوصول إلى الموقع من إعدادات الجهاز أو المتصفح.', 'Punch not sent: allow location access in your device or browser settings.', "打卡未发送：请在设备设置中允许定位。"],
  locationTimeout: ['لم تُرسل البصمة: انتهت مهلة تحديد الموقع. حاول مجددًا في مكان أوضح.', 'Punch not sent: location timed out. Try again with a clearer GPS signal.', "打卡未发送：定位超时，请在信号更好的地方重试。"],
  locationUnavailable: ['لم تُرسل البصمة: تعذّر تحديد موقعك. تأكد من تشغيل خدمة الموقع وحاول مجددًا.', 'Punch not sent: your location is unavailable. Turn on location services and try again.', "打卡未发送：无法获取位置，请启用定位服务后重试。"],
  noLocation: ['لم تُرسل البصمة: لم تحدد الإدارة موقعًا مسموحًا للحضور. تواصل مع مديرك.', 'Punch not sent: your employer has not configured an attendance location. Contact your manager.', "打卡未发送：公司尚未配置考勤地点，请联系主管。"],
  outside: ['لم تُسجل البصمة: الوقت خارج نافذة تسجيل البصمة المسموح بها. يمكنك تقديم طلب تصحيح بصمة.', 'Punch not recorded: outside the allowed time window. You can submit a punch correction request.', "未记录打卡：已超出允许的时间范围。您可以申请更正。"],
  missingIn: ['لم تُسجل بصمة الانصراف: لا توجد بصمة دخول سابقة. قدّم طلب تصحيح بصمة إذا حضرت.', 'Clock-out not recorded: there is no prior clock-in. Submit a punch correction if you attended.', "未记录下班打卡：缺少上班记录。若您已出勤，请申请更正。"],
  cooldown: ['لم تُسجل البصمة: انتظر قليلًا قبل تسجيل بصمة أخرى.', 'Punch not recorded: wait before recording another punch.', "未记录打卡：请稍后再试。"],
  uncertain: ['تعذّر تأكيد وصول البصمة بسبب مشكلة في الاتصال أو الخادم. راجع سجل الحضور قبل إعادة المحاولة؛ قد تكون وصلت.', 'Could not confirm your punch because of a connection or server problem. Check your attendance record before retrying; it may have arrived.', "无法确认打卡是否送达。请先查看考勤记录，再决定是否重试。"],
  savedIn: ['تم حفظ بصمة الحضور بنجاح.', 'Your clock-in was saved successfully.', "上班打卡已保存。"],
  outsideShiftReview: ['لم تُسجّل البصمة في الحضور. يمكنك تقديم طلب تغيير فترة لمراجعة المحاولة.', 'The punch was not recorded in Attendance. You can request a shift change to review the attempt.', '此打卡未计入考勤。您可以申请调班以便审核。'],
  localSaveUnverified: ['تعذّر التحقق من حفظ البصمة على هذا الجهاز. راجع سجل الحضور قبل إعادة المحاولة.', 'Could not verify that your punch was saved on this device. Check Attendance before trying again.', '无法确认本机是否保存了打卡。重试前请查看考勤。'],
  clockInQueued: ['حُفظت بصمة الحضور على هذا الجهاز بانتظار المزامنة.', 'Clock-in saved on this device. Waiting to sync.', '上班打卡已保存到本机，等待同步。'],
  clockOutQueued: ['حُفظت بصمة الانصراف على هذا الجهاز بانتظار المزامنة.', 'Clock-out saved on this device. Waiting to sync.', '下班打卡已保存到本机，等待同步。'],
  clockInConfirmed: ['تم تأكيد بصمة الحضور.', 'Clock-in confirmed.', '上班打卡已确认。'],
  clockOutConfirmed: ['تم تأكيد بصمة الانصراف.', 'Clock-out confirmed.', '下班打卡已确认。'],
  savedOut: ['تم حفظ بصمة الانصراف بنجاح.', 'Your clock-out was saved successfully.', "下班打卡已保存。"],
  savedOutMissingIn: ['تم حفظ بصمة الانصراف، لكن بصمة الدخول مفقودة.', 'Your clock-out was saved, but your clock-in is missing.', "下班打卡已保存，但缺少上班记录。"],
};
const rejectionMessages = {
  'Outside the punch time window.': 'outside',
  'Clock in before clocking out.': 'missingIn',
  'Wait before recording another punch.': 'cooldown',
  'You have already clocked out.': ['لم تُسجل بصمة جديدة: لديك بصمة انصراف مسجلة لهذه الفترة. راجع سجل الحضور.', 'No new punch recorded: you have already clocked out for this shift. Check your attendance record.', "本班次已有下班打卡记录，请查看考勤。"],
  'You are outside the approved workplace area.': ['لم تُسجل البصمة: أنت خارج موقع العمل المسموح.', 'Punch not recorded: you are outside the approved workplace area.', "未记录打卡：您不在允许的工作区域内。"],
  'Location accuracy is too low. Move closer to the workplace centre and try again.': ['لم تُسجل البصمة: دقة الموقع غير كافية. اقترب من مركز موقع العمل وحاول مجددًا.', 'Punch not recorded: location accuracy is too low. Move closer to the workplace centre and try again.', "未记录打卡：定位精度不足。请靠近工作地点中心后重试。"],
  'You have already clocked in.': ['لم تُسجل بصمة جديدة: لديك بصمة حضور مسجلة مسبقًا. راجع سجل الحضور.', 'No new punch recorded: you have already clocked in. Check your attendance record.', "已有上班打卡记录，请查看考勤。"],
};
export async function submitPunch({timing, nextPunch, hasLocations, anywhere, online, locate, send, feedback, onLocationBlocked}) {
  const report = (key, tone='error') => feedback(punchMessages[key] ?? key, key === 'cooldown' ? 'notice' : tone);
  if (!online) { report('offline'); return; }
  const blockLocation = async key => {
    await onLocationBlocked?.(punchMessages[key]);
    report(key);
  };
  let coords;
  if (!anywhere) {
    if (!hasLocations) { await blockLocation('noLocation'); return; }
    report('locating','pending');
    try { coords = (await locate())?.coords; }
    catch (error) {
      await blockLocation(error?.code === 1 ? 'locationDenied' : error?.code === 3 ? 'locationTimeout' : 'locationUnavailable');
      return;
    }
    if (![coords?.latitude, coords?.longitude, coords?.accuracy].every(Number.isFinite) ||
        Math.abs(coords.latitude) > 90 || Math.abs(coords.longitude) > 180 || coords.accuracy < 0) {
      await blockLocation('locationUnavailable');
      return;
    }
  }
  report('sending','pending');
  let result;
  try { result = await send({latitude:coords?.latitude,longitude:coords?.longitude,accuracy:coords?.accuracy,kind:timing.kind}); }
  catch { report('uncertain'); return; }
  if (!result.ok) {
    if (result.httpStatus >= 500) report('uncertain');
    else if (result.attemptRecorded) {
      const reason = rejectionMessages[result.error];
      const pair = punchMessages[reason] ?? reason;
      if (Array.isArray(pair)) report(pair.map(message => message.replace(/^.*?:\s*/, '')));
      else report(['لم تُعتمد البصمة.', 'Punch not accepted.', "打卡未被接受。"]);
    }
    else if ([401,403].includes(result.httpStatus) && !rejectionMessages[result.error])
      report(['لم تُسجل البصمة: تعذّر التحقق من صلاحية الدخول. حدّث الصفحة وسجّل الدخول مجددًا إذا طُلب منك.', 'Punch not recorded: your access could not be verified. Refresh and sign in again if prompted.', "未记录打卡：无法验证访问权限。请刷新并根据提示重新登录。"]);
    else if (['You have already clocked in.', 'You have already clocked out.'].includes(result.error)) report(rejectionMessages[result.error], 'notice');
    else report(rejectionMessages[result.error] ?? [
      'لم تُسجل البصمة: ' + (result.error || 'رفض الخادم الطلب. تواصل مع مديرك.'),
      'Punch not recorded: the server rejected the request. Contact your manager.',
      '未记录打卡：服务器拒绝了请求，请联系主管。',
    ]);
    return;
  }
  if (result.saved !== true) { report('uncertain'); return; }
  if (result.outsideTimeWindow) {
    report('outsideShiftReview');
    return;
  }
  report(timing.kind === 'in' ? 'savedIn' : nextPunch !== 'out' ? 'savedOutMissingIn' : 'savedOut','success');
  return result;
}

export function queuedPunchRejection(error) {
  const reason=rejectionMessages[error];
  return punchMessages[reason] ?? reason ?? [
    'لم تُعتمد البصمة. راجع سجل الحضور أو قدّم طلب تصحيح.',
    'Your punch wasn’t accepted. Check attendance or submit a correction.',
    '打卡未被接受，请检查考勤或提交更正。',
  ];
}
