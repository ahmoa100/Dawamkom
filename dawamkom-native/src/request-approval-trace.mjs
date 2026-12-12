import {clock24, dateText} from './format.js';
import {requestStatus} from './labels.js';

const roles = new Map([
  ['direct manager', 'المدير المباشر'], ['manager', 'المدير'], ['hr', 'الموارد البشرية'],
  ['human resources', 'الموارد البشرية'], ['account owner', 'مالك الحساب'], ['system', 'النظام'],
]);

function decisionDate(value) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return dateText(value);
  const instant = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(instant) ? dateText(instant) + ' · ' + clock24(instant) : '';
}

function localizedName(arabic, english, language) {
  if (language !== 'ar') return english || arabic || '';
  const name = arabic || english || '';
  return roles.get(name.toLowerCase()) || name;
}

export function requestApprovalTrace(request, language, label) {
  const steps = Array.isArray(request?.approvalSteps) ? request.approvalSteps : [];
  const specialStatuses = {
    Pending: label('بانتظار الموافقة', 'Awaiting approval'), Waiting: label('مرحلة لاحقة', 'Upcoming'), 'Not reached': label('لم تصل لهذه المرحلة', 'Not reached'),
    'Not recorded': label('لا يوجد قرار مسجّل', 'Not recorded'),
  };
  const rows = steps.filter(step => step && typeof step === 'object').map(step => {
    const status = step.status || 'Not recorded';
    return {
      name: localizedName(step.name, step.nameEn, language), status,
      statusLabel: specialStatuses[status] || requestStatus(status, language),
      actor: localizedName(step.actorName, step.actorNameEn, language),
      date: decisionDate(step.at),
    };
  });
  if (rows.length || !request) return {rows};
  if (request.autoApproved) {
    return {rows: [{name: label('النظام', 'System'), status: 'Approved', statusLabel: requestStatus('Approved', language),
      actor: '', date: decisionDate(request.decidedAt)}]};
  }
  const {approvalIndex, approvalCount, status, decidedAt} = request;
  if (request.browser && status === 'Pending' && Number.isInteger(approvalIndex) && approvalIndex >= 0 &&
      Number.isInteger(approvalCount) && approvalIndex < approvalCount) {
    return {rows, summary: label('مرحلة الموافقة ', 'Approval step ') + (approvalIndex + 1) + label(' من ', ' of ') + approvalCount};
  }

  const statusText = status === 'Pending' ? label('الطلب قيد المراجعة.', 'The request is awaiting approval.') :
    [requestStatus(status, language), decidedAt && dateText(decidedAt)].filter(Boolean).join(' · ');
  const missing = label('تفاصيل مراحل الموافقة غير متاحة.', 'Approval step details are unavailable.');
  return {rows, summary: [statusText, missing].filter(Boolean).join('\n')};
}
