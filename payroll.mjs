import { managesBranch, roleBranches } from './public/branch-roles.js';
import { hasRolePermission, payrollNoticeEligible } from './public/role-permissions.js';
import { randomUUID } from 'node:crypto';
import { bankPayrollRows } from './public/bank-payroll.js';
import { payrollBanks, payrollCategories, payrollEntry, payrollEntries, payrollExportEntries, payrollMoney, payrollMonthBounds, nextPayrollMonth, payrollReportRows, gosiRates, resolvedPayrollAbsenceIds, hasPayrollAbsenceInRange } from './public/payroll-model.js';
const requireValue = (condition, message) => { if (!condition) throw new Error(message); };
export function canApprovePayrollRun(workspace, run, manager) {
  if (!manager || !hasRolePermission(workspace, manager, 'payrollView') ||
      !hasRolePermission(workspace, manager, 'payrollApprove') || !run.entries.length) return false;
  const people = new Map(workspace.staff.map(person => [person.id, person]));
  return run.entries.every(entry => managesBranch(manager, entry.branchId) &&
    managesBranch(manager, people.get(entry.staffId)?.branchId));
}
export const canConfigurePayrollNotices = (workspace, manager) => Boolean(manager && manager.status === 'Active' &&
  ['notifications','payrollView','payrollApprove'].every(key => hasRolePermission(workspace, manager, key)) &&
  roleBranches(manager).length && workspace.locations.every(branch => managesBranch(manager, branch.id)));

export function payrollNoticeRecipients(workspace, run) {
  const settings = workspace.payrollNotificationSettings;
  if (!settings?.enabled) return [];
  const staff = new Map(workspace.staff.map(person => [person.id, person]));
  return settings.recipientIds.filter(id => {
    const person = staff.get(id);
    return payrollNoticeEligible(workspace, person) && run.entries.some(entry =>
      managesBranch(person, entry.branchId) && managesBranch(person, staff.get(entry.staffId)?.branchId));
  });
}

export function payrollAlerts(workspace, person) {
  if (!payrollNoticeEligible(workspace, person)) return [];
  const staff = new Map(workspace.staff.map(item => [item.id, item]));
  return (workspace.payrollRuns ?? []).filter(run => run.payrollNotice?.inApp &&
    run.payrollNotice.ids.includes(person.id) && run.entries.some(entry =>
      managesBranch(person, entry.branchId) && managesBranch(person, staff.get(entry.staffId)?.branchId)))
    .slice(-24).map(({id,month,approvedAt}) => ({id,month,approvedAt,canOpen:hasRolePermission(workspace,person,'payrollView')}));
}
export function syncDraftPayrollSalary(workspace, person, previous) {
  previous ??= {};
  const updates = [
    ['base', 'monthlyBase'], ['housing', 'monthlyHousing'], ['other', 'monthlyAllowances'], ['other', 'monthlyOtherAllowances'],
  ].filter(([,key]) => Number(previous[key] ?? 0) !== Number(person.salary?.[key] ?? 0));
  if (!updates.length) return;
  for (const run of workspace.payrollRuns ?? []) {
    if (run.status !== 'Draft') continue;
    const entry = run.entries.find(item => item.staffId === person.id);
    if (!entry) continue;
    const profile = payrollEntry(person, run.month);
    for (const [field] of updates) entry[field] = profile[field];
    if (updates.some(([field]) => field === 'other')) entry.profileOtherAllowances = profile.profileOtherAllowances;
    run.version = (run.version ?? 0) + 1;
  }
}

export function mutatePayroll(workspace, body, { owner, manager, now = new Date().toISOString() }) {
  const {month, operation} = body;
  const bounds = payrollMonthBounds(month);
  const currentMonth = new Date(Date.parse(now) + 3*60*60*1000).toISOString().slice(0,7);
  requireValue(['prepare','salary','payment','adjustment','edit-adjustment','remove-adjustment','approve','export','bank','employment-support','employment-support-receipt'].includes(operation), 'Invalid payroll action.');
  const runs = workspace.payrollRuns ??= [];
  let run = runs.find(item => item.month === month);
  const precedingApproval = month === nextPayrollMonth(currentMonth) &&
    runs.find(item => item.month === currentMonth && item.status === 'Approved');
  requireValue(month <= currentMonth || ((run?.createdFromApproval || precedingApproval) &&
    operation !== 'approve' && operation !== 'export'), 'Future payroll months cannot be prepared, approved or exported.');
  if (!run) { run = {id:randomUUID(),month,status:'Draft',createdAt:now,...(precedingApproval?{createdFromApproval:precedingApproval.id}:{}),entries:payrollEntries(workspace,month)}; runs.push(run); }
  const permitted = entry => owner || (managesBranch(manager ?? {}, entry.branchId) && workspace.staff.some(person => person.id === entry.staffId && managesBranch(manager, person.branchId)));
  requireValue(owner || roleBranches(manager ?? {}).length, 'This action is outside your branch permissions.');
  if (run.status !== 'Approved') run.entries=payrollEntries(workspace,month,Date.parse(now));
  if (operation === 'prepare') {
    if (run.status !== 'Approved') {
      const ids = new Set(run.entries.map(entry => entry.staffId));
      const additional = payrollEntries({ ...workspace, payrollRuns: [] }, month).filter(entry => !ids.has(entry.staffId));
      if (additional.length) { run.entries.push(...additional); run.version=(run.version??0)+1; }
    }
    return;
  }
  if (operation === 'employment-support-receipt') {
    requireValue(owner || hasRolePermission(workspace, manager, 'payrollEdit'), 'Payroll edit permission is required.');
    requireValue(workspace.locations.some(branch => branch.id === body.branchId) &&
      (owner || managesBranch(manager, body.branchId)), 'Choose a permitted branch.');
    requireValue(body.expectedVersion === (run.version ?? 0), 'Payroll changed. Refresh before saving.');
    requireValue(Number.isFinite(body.amount) && body.amount >= 0 && body.amount <= 100000000, 'Enter a valid received amount.');
    run.employmentSupport = { ...run.employmentSupport, [body.branchId]: {
      rows: [], ...run.employmentSupport?.[body.branchId], received: payrollMoney(body.amount)
    } };
    run.version = (run.version ?? 0) + 1;
    return;
  }
  if (operation === 'employment-support') {
    requireValue(owner, 'Only the company account owner can record support invoices.');
    requireValue(body.expectedVersion === (run.version ?? 0), 'Payroll changed. Refresh before saving.');
    const branchId = body.branchId;
    requireValue(workspace.locations.some(branch => branch.id === branchId), 'Choose a branch.');
    requireValue(Array.isArray(body.rows) && body.rows.length <= workspace.staff.length, 'Invalid support invoice.');
    const eligible = new Set(workspace.staff.filter(person => person.branchId === branchId && person.nationality === 'SA').map(person => person.id));
    const seen = new Set();
    const rows = body.rows.map(({ staffId, amount }) => {
      requireValue(eligible.has(staffId) && !seen.has(staffId) && Number.isFinite(amount) &&
        amount >= 0.01 && amount <= 1000000, 'Enter one valid support amount per Saudi employee.');
      seen.add(staffId);
      return { staffId, amount: payrollMoney(amount) };
    });
    run.employmentSupport = { ...run.employmentSupport, [branchId]: { ...run.employmentSupport?.[branchId], rows, updatedAt: now } };
    const overrides = body.dates ?? [];
    requireValue(Array.isArray(overrides) && overrides.length <= eligible.size, 'Invalid support dates.');
    const dates = new Map();
    const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
    for (const {staffId, start, end} of overrides) {
      requireValue(eligible.has(staffId) && !dates.has(staffId) && (!start || validDate(start)) &&
        (!end || validDate(end)) && (!start || !end || end >= start), 'Enter valid support dates.');
      dates.set(staffId, { start: start || '', end: end || '' });
    }
    const invoices = runs.filter(item => item.employmentSupport?.[branchId]?.updatedAt).sort((a,b)=>a.month.localeCompare(b.month));
    for (const person of workspace.staff.filter(person => eligible.has(person.id))) {
      const matches = invoices.filter(item => item.employmentSupport[branchId].rows.some(row => row.staffId === person.id));
      const first = matches[0]?.month;
      const last = matches.at(-1)?.month;
      const missing = last && invoices.find(item => item.month > last)?.month;
      const manual = dates.get(person.id) ?? person.employmentSupport?.manual;
      if (first || manual?.start || manual?.end) {
        const start = manual?.start || (first ? first + '-01' : '');
        const end = manual?.end || (missing ? missing + '-01' : '');
        requireValue(!start || !end || end >= start, 'Support end date must follow the start date.');
        person.employmentSupport = { start, end, manual };
      } else delete person.employmentSupport;
    }
    run.version = (run.version ?? 0) + 1;
    return;
  }
  if (operation === 'bank') {
    const bank = payrollBanks.find(item => item[0] === body.bankId);
    requireValue(bank, 'Choose Saudi National Bank or Bank AlJazira.');
    const selected = {id:bank[0],name:bank[1],nameEn:bank[2]};
    if (owner) run.bank=selected; else run.banks={...run.banks,[manager.branchId]:selected};
    return;
  }
  if (operation === 'export') {
    requireValue(['xlsx','pdf','csv'].includes(body.format) && ['ar','en'].includes(body.language), 'Invalid report data.');
    const branchId = body.branchId;
    if (branchId != null) {
      requireValue(typeof branchId === 'string' && (owner || managesBranch(manager, branchId)), 'This action is outside your branch permissions.');
    }
    const selectedBank = payrollBanks.find(item => item[0] === body.bankId);
    const savedBank = !owner && run.banks?.[manager.branchId] || run.bank;
    const template = body.bankTemplate ?? (body.format === 'csv' && savedBank?.id === 'snb');
    if (template && body.bankId != null) requireValue(selectedBank, 'Choose Saudi National Bank or Bank AlJazira.');
    const bank = selectedBank ? {id:selectedBank[0],name:selectedBank[1],nameEn:selectedBank[2]} : savedBank;
    if (template || body.bankTemplate == null) requireValue(bank, 'Choose a bank.');
    const entries = payrollExportEntries(run.entries.filter(entry => permitted(entry) && (branchId == null || entry.branchId === branchId)), workspace.staff, {bankTemplate:template,bankId:bank?.id});
    requireValue(entries.length, template ? 'لا يوجد موظفون مؤهلون للتصدير البنكي بعد استثناء تمهير.' : 'No employees in this payroll.');
    if (template && bank.id === 'aljazira') {
      const incomplete = entries.filter(({payment}) =>
        !payment?.identity?.trim() || !payment?.account?.trim() || !payment?.bankCode?.trim());
      requireValue(!incomplete.length, (body.language === 'ar'
        ? 'أكمل رقم الهوية أو الإقامة ورقم الحساب ورمز البنك في بيانات الدفع للموظفين قبل تصدير ملف بنك الجزيرة. عدد السجلات الناقصة: '
        : 'Complete the employee ID or Iqama, account and bank code before exporting Bank AlJazira. Incomplete records: ') + incomplete.length);
    }
    requireValue(!entries.some(entry=>entry.insuranceNeedsSetup),'Complete GOSI classification and contribution base before exporting payroll.');
    const title = (body.language === 'ar' ? 'كشف الرواتب' : 'Payroll statement') + ' — ' + month +
      (run.status === 'Approved' ? '' : body.language === 'ar' ? ' (مسودة)' : ' (Draft)');
    const report = {id:randomUUID(),createdAt:now,type:'payroll',title,company:workspace.company,...(template||body.bankTemplate==null?{bank}:{}),format:template?(bank.id==='snb'&&body.format==='csv'?'csv':'xlsx'):body.format,language:body.language,
      ...bounds,bankTemplate:template,rows:template?bankPayrollRows(entries,bank.id,month):payrollReportRows(entries,body.language),
      ...(owner?{}:{branchId:branchId??manager.branchId,branchIds:[...new Set(entries.flatMap(entry=>[
        entry.branchId,workspace.staff.find(person=>person.id===entry.staffId)?.branchId,
      ]))]})};
    (workspace.issuedReports ??= []).unshift(report); return report.id;
  }
  const paymentEntry = operation==='payment' && run.entries.find(item=>item.staffId===body.staffId);
  if (operation === 'payment') {
    requireValue(paymentEntry && permitted(paymentEntry),'This action is outside your branch permissions.');
    requireValue(body.expectedVersion===(run.version??0),'Payroll changed. Review it again before editing.');
    const payment={};
    for(const key of ['account','identity','bankCode','address']) {
      requireValue(typeof body[key]==='string'&&body[key].length<=120,'Enter valid payment details.');
      payment[key]=body[key].trim();
    }
    payment.bankCode=payment.bankCode.toUpperCase();
    paymentEntry.payment={...payment,updatedAt:now};
    const person=workspace.staff.find(item=>item.id===paymentEntry.staffId);
    if(person) person.bankPayment={...payment};

    run.version=(run.version??0)+1; return;
  }
  requireValue(run.status !== 'Approved', 'Approved payroll is locked.');
  if (operation === 'approve') {
    requireValue(owner || canApprovePayrollRun(workspace, run, manager),
      'Approving this payroll requires approval permission for every branch in the run.');
    requireValue(run.entries.length, 'No employees in this payroll.');
    requireValue(body.expectedVersion === (run.version ?? 0), 'Payroll changed. Review it again before approving.');
    requireValue(JSON.stringify(body.resolvedAbsenceIds ?? []) === JSON.stringify(resolvedPayrollAbsenceIds(run.entries)),
      'Attendance changed. Refresh and review the payroll before approving.');
    requireValue(!run.entries.some(entry=>entry.insuranceNeedsSetup),'Complete GOSI classification and contribution base before approving payroll.');
    const noticeIds = payrollNoticeRecipients(workspace, run);
    if (noticeIds.length) run.payrollNotice = {ids:noticeIds, inApp:workspace.payrollNotificationSettings.inApp,
      email:workspace.payrollNotificationSettings.email};
    run.status='Approved'; run.approvedAt=now; run.approvedBy=owner?'account-administrator':manager.id; run.version=(run.version??0)+1;
    const nextMonth = nextPayrollMonth(month);
    if (!runs.some(item => item.month === nextMonth)) {
      runs.push({id:randomUUID(),month:nextMonth,status:'Draft',createdAt:now,createdFromApproval:run.id,entries:payrollEntries(workspace,nextMonth,Date.parse(now))});
    }
    return;
  }
  requireValue(body.expectedVersion === (run.version ?? 0), 'Payroll changed. Review it again before editing.');
  const entry = run.entries.find(item => item.staffId === body.staffId);
  requireValue(entry && permitted(entry), 'This action is outside your branch permissions.');
  if (operation === 'salary') {
    if (body.insuranceScheme !== undefined) {
      requireValue(['manual','old','new','none'].includes(body.insuranceScheme) && typeof body.insuranceSaned === 'boolean','Choose valid insurance settings.');
      if (body.insuranceScheme !== 'manual') {
        requireValue(body.insuranceBase<=45000 && (!['old','new'].includes(body.insuranceScheme) || body.insuranceBase>0),'Choose valid insurance settings.');
        body.insuranceRate=gosiRates(body.insuranceScheme,month,body.insuranceSaned).total;
      }
    }
    entry.insuranceOverride=true;
    entry.insuranceNeedsSetup=false;
    const fields=['base','housing','other','insuranceBase','insuranceRate','insuranceDays'];
    requireValue(fields.every(key=>typeof body[key]==='number' && Number.isFinite(body[key]) && body[key]>=0 && body[key]<=100000000) &&
      body.insuranceRate<=100 && Number.isInteger(body.insuranceDays) && body.insuranceDays<=30,'Enter valid payroll amounts and insurance settings.');
    for (const key of fields) entry[key]=payrollMoney(body[key]);
    if (body.insuranceScheme !== undefined) {
      entry.insuranceScheme=body.insuranceScheme;
      entry.insuranceSaned=body.insuranceSaned;
    } else entry.insuranceScheme='manual';
  } else if (operation === 'adjustment' || operation === 'edit-adjustment') {
    const existing = body.adjustmentId === undefined ? null : entry.adjustments.find(item=>item.id===body.adjustmentId && !item.removedAt);
    if (body.adjustmentId !== undefined || operation === 'edit-adjustment')
      requireValue(existing && !existing.system && (body.category===undefined || existing.category===body.category), 'Payroll adjustment not found.');
    const category=payrollCategories.find(item=>item[0]===(existing?.category??body.category));
    requireValue(category && typeof body.amount==='number' && Number.isFinite(body.amount) && body.amount>0 && body.amount<=100000000,'Enter a valid adjustment amount.');
    requireValue(typeof body.description==='string' && body.description.trim() && body.description.length<=1000,'Enter a description of up to 1000 characters.');
    const attendanceDate = body.attendanceDate ?? existing?.attendanceDate ?? '';
    const attendanceEndDate = body.attendanceEndDate ?? existing?.attendanceEndDate ?? '';
    const lastAbsenceDate = attendanceEndDate || attendanceDate;
    if (attendanceDate || attendanceEndDate || (category[0] === 'absence' && (!existing || existing.attendanceDate))) {
      const today = new Date(Date.parse(now) + 10800000).toISOString().slice(0,10);
      const validDay = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;
      requireValue(category[0] === 'absence' && validDay(attendanceDate) && validDay(lastAbsenceDate) && typeof attendanceEndDate === 'string' &&
        attendanceDate <= lastAbsenceDate && lastAbsenceDate <= today &&
        Date.parse(lastAbsenceDate) - Date.parse(attendanceDate) < 366 * 86400000,
      'Choose a valid absence date or date range of up to 366 days, ending today or earlier.');
      if (!existing || (existing.attendanceDate && attendanceDate !== existing.attendanceDate) ||
          (existing.attendanceEndDate ?? '') !== attendanceEndDate) {
        const person = workspace.staff.find(item=>item.id===entry.staffId);
        requireValue(person && hasPayrollAbsenceInRange(workspace,person,attendanceDate,lastAbsenceDate,Date.parse(now)),
          'The employee does not have an absence in this date range.');
      }
      requireValue(!entry.adjustments.some(item=>item!==existing && !item.removedAt && item.category==='absence' &&
        item.attendanceDate && item.attendanceDate<=lastAbsenceDate &&
        (item.attendanceEndDate || item.attendanceDate)>=attendanceDate), 'This absence already has a payroll deduction.');
    }
    const attachment=body.attachment;
    if (attachment) requireValue(typeof attachment.name==='string' && attachment.name.length<=180 &&
      ['image/png','image/jpeg','application/pdf'].includes(attachment.mime) && typeof attachment.data==='string' &&
      /^[A-Za-z0-9+/]*={0,2}$/.test(attachment.data) && Buffer.from(attachment.data,'base64').length>0 && Buffer.from(attachment.data,'base64').length<=2*1024*1024,'Choose a PDF, PNG or JPEG up to 2 MB.');
    const actor=owner?'account-administrator':manager.id;
    const values={amount:payrollMoney(body.amount),description:body.description.trim(),
      ...(attendanceDate ? {attendanceDate,attendanceEndDate} : {}),
      ...(attachment?{attachment:{name:attachment.name,mime:attachment.mime,data:attachment.data}}:{})};
    if(existing) Object.assign(existing,values,{updatedAt:now,updatedBy:actor});
    else entry.adjustments.push({id:randomUUID(),category:category[0],kind:category[1],...values,createdAt:now,createdBy:actor});
  } else {
    const adjustment=entry.adjustments.find(item=>item.id===body.adjustmentId && !item.removedAt);
    requireValue(adjustment,'Payroll adjustment not found.');
    requireValue(!adjustment.system,'Automatic payroll adjustments cannot be removed manually.');
    adjustment.removedAt=now;
  }
  run.version=(run.version??0)+1; run.updatedAt=now;
}
export function publicPayrollRuns(runs=[]) {
  return runs.map(({payrollNotice, ...run})=>({...run,entries:run.entries.map(entry=>({...entry,adjustments:entry.adjustments.map(({attachment,...item})=>
    ({...item,...(attachment?{attachment:{name:attachment.name,mime:attachment.mime}}:{})}))}))}));
}
