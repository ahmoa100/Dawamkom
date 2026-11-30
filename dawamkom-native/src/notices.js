// Same list the website's employeeNotices() builds for the bell (employee.js).
import {requestLabel, status} from './labels';
import {pendingTeamRequests} from './Home';

export function employeeNotices(latest, now = Date.now()) {
  const items = [];
  for (const comment of latest.followUpCommentAlerts ?? []) items.push({id: 'task-comment:' + comment.itemId + ':' + comment.commentId,
    action: false, title: 'تعليق جديد على مهمة', body: comment.name, date: comment.at});
  for (const task of latest.assignedTasks ?? []) {
    if (task.status === 'completed') continue;
    items.push({id: 'task:' + task.id + ':' + task.version, action: task.status === 'new',
      title: task.deliveryPending ? 'بانتظار اعتماد التسليم' : 'مهمة مسندة إليك', body: task.name, date: task.dueOn || task.expiresOn, task});
  }
  for (const r of pendingTeamRequests(latest)) items.push({id: r.browser ? 'browser:' + r.id + ':' + r.approvalIndex : 'approval:' + r.id,
    action: true, title: r.browser ? 'طلب تغيير متصفح' : 'طلب يحتاج موافقتك', body: r.employee + ' · ' + requestLabel(r.type), date: r.submittedOn, request: r});
  for (const alert of latest.documentAlerts ?? []) items.push({id: 'document:' + alert.id + ':' + alert.name + ':' + alert.expiresOn,
    documentAlert: true, action: true, title: 'مستند يحتاج انتباهك', body: alert.name, date: alert.expiresOn});
  for (const r of latest.ownRequests ?? []) items.push({id: 'request:' + r.id + ':' + r.status, action: false,
    title: requestLabel(r.type), body: status[r.status] ?? r.status, date: r.decidedAt || r.submittedOn || r.date, ownRequest: r});
  for (const r of latest.attendanceReminders ?? []) items.push({id: 'reminder:' + r.id + ':' + r.bodyAr, action: false,
    title: 'تذكير الدوام', body: r.bodyAr, expiresAt: r.expiresAt});
  return items.filter(i => !i.expiresAt || i.expiresAt > now);
}
