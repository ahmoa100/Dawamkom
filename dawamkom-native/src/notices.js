// Same list the website's employeeNotices() builds for the bell (employee.js).
import {requestLabel, requestStatus} from './labels';
import {pendingTeamRequests} from './request-list.mjs';
import {clock} from './format';

export function employeeNotices(latest, now = Date.now(), language = 'ar') {
  const translate = (ar,en,zh) => language === 'ar' ? ar : language === 'zh-CN' ? zh : en;
  const items = [];
  for (const comment of latest.followUpCommentAlerts ?? []) items.push({id: 'task-comment:' + comment.itemId + ':' + comment.commentId,
    action: false, title: translate("تعليق جديد على مهمة", "New task comment", "任务有新评论"), body: comment.name, date: comment.at, followUpItemId: comment.itemId});
  for (const task of latest.assignedTasks ?? []) {
    if (task.status === 'completed') continue;
    items.push({id: 'task:' + task.id + ':' + task.version, action: task.status === 'new',
      title: task.deliveryPending ? translate("بانتظار اعتماد التسليم", "Awaiting delivery approval", "待验收") : translate("مهمة مسندة إليك", "Task assigned to you", "有任务分配给您"), body: task.name, date: task.dueOn || task.expiresOn, task});
  }
  for (const r of pendingTeamRequests(latest)) items.push({id: r.browser ? 'browser:' + r.id + ':' + r.approvalIndex : 'approval:' + r.id,
    action: true, title: r.browser ? translate("طلب تغيير متصفح", "Browser change request", "浏览器变更申请") : translate("طلب يحتاج موافقتك", "Request awaiting your approval", "有申请待您审批"), body: r.employee + ' · ' + requestLabel(r.type, language, r.excuseType), date: r.submittedOn, request: r});
  for (const alert of latest.documentAlerts ?? []) items.push({id: 'document:' + alert.id + ':' + alert.name + ':' + alert.expiresOn,
    documentAlert: true, action: true, title: translate("مستند يحتاج انتباهك", "Document needs attention", "有文档待处理"), body: alert.name, date: alert.expiresOn});
  for (const r of latest.ownRequests ?? []) items.push({id: 'request:' + r.id + ':' + r.status, action: false,
    title: requestLabel(r.type, language, r.excuseType), body: requestStatus(r.status, language), date: r.decidedAt || r.submittedOn || r.date, ownRequest: r});
  for (const r of latest.attendanceReminders ?? []) items.push({id: 'reminder:' + r.id + ':' + r.bodyAr, action: false,
    title: translate("تذكير الدوام", "Attendance reminder", "考勤提醒"), body: language === 'ar' ? r.bodyAr : language === 'en' ? r.bodyEn : undefined, expiresAt: r.expiresAt});
  for (const alert of latest.shiftGeofenceAlerts ?? []) items.push({id: 'shift-geofence:' + alert.id, action: false,
    title: translate('مغادرة نطاق العمل', 'Work area exit', '离开工作区域'),
    body: [language === 'ar' ? alert.bodyAr : alert.bodyEn, clock(Date.parse(alert.createdAt), latest.timeFormat, language)].filter(Boolean).join(' · '),
    date: alert.createdAt, workAreaExit: true});
  return items.filter(i => !i.expiresAt || i.expiresAt > now);
}
