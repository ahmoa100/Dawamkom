import ar from './public/ar.js';
import {dateText} from './public/date-format.js';
import {normalizeSearch} from './public/ux-model.js';
import {requestDisplayType} from './public/request-settings.js';

const statuses = ['Pending', 'Approved', 'Declined', 'Expired', 'Cancelled', 'All'];
const position = item => [item.submittedOn ?? '', String(item.submittedAt ?? ''), item.id];
const compare = (a, b) => {
  for (let index = 0; index < a.length; index++) {
    if (a[index] !== b[index]) return a[index] < b[index] ? 1 : -1;
  }
  return 0;
};
const encode = item => Buffer.from(JSON.stringify(position(item))).toString('base64url');
function decode(value) {
  if (!value) return null;
  try {
    if (value.length > 2048 || !/^[\w-]+$/.test(value)) return null;
    const key = JSON.parse(Buffer.from(value, 'base64url'));
    return Array.isArray(key) && key.length === 3 && key.every(part => typeof part === 'string') ? key : null;
  } catch { return null; }
}

export function browserRequestRows({deviceRequests, deviceHistory}) {
  return [
    ...deviceHistory.filter(item => item.requestId),
    ...deviceRequests.map(item => ({...item, status: 'Pending'})),
  ].map(item => ({...item, id: item.requestId, type: 'Browser change', browser: true}));
}

export function requestListRow(item) {
  const {id, staffId, name, type, status, browser, requestId, submittedOn, submittedAt, date, end,
    approverId, approverIds, approverRole, approvalIndex, approvalCount, punchSiteName, periodName,
    loanAmount, repaymentInstallments, excuseType, excuseTime, reason, correctionReason, proposedIn,
    proposedOut, note, rejectionNote, cancellationReason, attachmentName, autoApproved} = item;
  return {id, staffId, name, type, status, browser, requestId, submittedOn, submittedAt, date, end,
    approverId, approverIds, approverRole, approvalIndex, approvalCount, punchSiteName, periodName,
    loanAmount, repaymentInstallments, excuseType, excuseTime, reason, correctionReason, proposedIn,
    proposedOut, note, rejectionNote, cancellationReason, attachmentName, autoApproved,
    approvalSteps: item.approvalSteps?.map(() => null),
    approvalHistory: item.approvalHistory?.map(({status, stepIndex, approverId, accountOwnerAction}) =>
      ({status, stepIndex, approverId, accountOwnerAction})),
  };
}

export function managerRequestPage(items, staff, leaveTypes, query) {
  const filter = query.get('status') || 'Pending';
  const cursor = decode(query.get('cursor'));
  if (!statuses.includes(filter) || (query.has('cursor') && !cursor)) return null;
  const limit = Math.max(1, Math.min(50, Number(query.get('limit')) || 25)) | 0;
  const counts = Object.fromEntries(statuses.map(status => [status, 0]));
  const people = new Map(staff.map(person => [person.id, person]));
  const search = normalizeSearch((query.get('q') ?? '').slice(0, 200));
  const type = query.get('type');
  const from = query.get('from'), to = query.get('to');
  const branch = query.get('branch'), title = query.get('title');
  const employees = query.has('employees') ? new Set(query.get('employees').split(',')) : null;
  const selected = [];
  for (const item of items) {
    if (Object.hasOwn(counts, item.status)) counts[item.status]++;
    if (item.status !== 'Pending') counts.All++;
    if (filter === 'All' ? item.status === 'Pending' : item.status !== filter) continue;
    const person = people.get(item.staffId);
    if (branch && person?.branchId !== branch || title && person?.jobTitle !== title ||
        employees && !employees.has(item.staffId) || from && (item.submittedOn ?? '') < from ||
        to && (item.submittedOn ?? '') > to) continue;
    const displayed = requestDisplayType(item);
    const types = [item.type, displayed, leaveTypes.includes(item.type) ? 'Leave' : ''].filter(Boolean);
    if (type && !types.some(value => value === type || Object.hasOwn(ar, value) && ar[value] === type)) continue;
    if (search) {
      const manager = people.get(item.approverId ?? person?.managerId);
      const labels = [...types, item.status, item.reason, item.correctionReason, item.excuseType, item.approverRole];
      const fields = [item.id, item.name, person?.name, person?.nameAr, person?.nameEn, manager?.name, manager?.nameAr,
        manager?.nameEn, manager?.jobTitle, item.note, item.rejectionNote, item.cancellationReason, item.attachmentName,
        item.punchSiteName, item.periodName, item.excuseTime, item.proposedIn, item.proposedOut, item.loanAmount,
        item.date, dateText(item.date), item.end, dateText(item.end), item.submittedOn, dateText(item.submittedOn),
        ...labels, ...labels.map(label => Object.hasOwn(ar, label) ? ar[label] : '')];
      if (!normalizeSearch(fields.filter(Boolean).join(' ')).includes(search)) continue;
    }
    selected.push(item);
  }
  selected.sort((a, b) => compare(position(a), position(b)));
  const start = cursor ? selected.findIndex(item => compare(position(item), cursor) > 0) : 0;
  const eligible = start < 0 ? [] : selected.slice(start, start + limit);
  return {counts, total: selected.length, rows: eligible.map(requestListRow),
    next: start >= 0 && start + eligible.length < selected.length ? encode(eligible.at(-1)) : null};
}
