import {isDeepStrictEqual} from 'node:util';
import {browserChangeType,approvalRequestTypes,browserApprovalMembers,beginBrowserApproval,decideBrowserApproval} from './public/browser-approval.js';
import {monthlyEmployeeSummary} from './monthly-employee-mail.mjs';
import {documentAlerts} from './public/document-alerts.js';
import {documentMaxBytes,documentDisplayName} from './public/document-reader.js';
import {documentSuggestionTextLimit,suggestDocument} from './document-suggestions.mjs';
import {accountWallet} from './account-wallet.mjs';
import { recruitmentCriteria, recruitmentEnglishAssessments, recruitmentRejectionAlerts, recruitmentVisitResponseAlerts, recruitmentState, updateRecruitment, recruitmentSources, normalizeRecruitmentPhones, recruitmentContactPage, recruitmentSuggestions } from './recruitment.mjs';
import { recruitmentContactPhoneKeys, recruitmentPhoneKey } from './public/recruitment-phone.js';
import { contactDuplicateCounts, contactDuplicatePage, resolveContactDuplicate } from './recruitment-contact-merge.mjs';
import { recruitmentSuggestionHeaders, suggestRecruitmentColumns } from './recruitment-column-suggestions.mjs';
import {hasAdministration,hasRolePermission,hasDocumentWalletAccess,eligibleRequestApprover,canDistributePermissions,authorizeRoleAction,updateRolePermissions,permissionsFor,payrollNoticeEligible,approvalRole,approvalStepMembers,eligibleApprovalRoles} from './public/role-permissions.js';
import {enrichmentPatch} from './public/employee-enrichment.js';
import {advanceTicketWorkflows,ticketOperations,ticketWorkflowActions,ticketNotices,ticketWorkflowView} from './public/ticket-workflow.js';
import {activeFollowUpTicketCount,followUpItems,followUpCommentAlerts,followUpReminderDeferred,eligibleFollowUpAssignees,followUpMentionChoices,assignFollowUp,assignFollowUpBatch,receiveFollowUp,updateFollowUp,publicFollowUpRecords,createFollowUpTicket,deleteFollowUpTicket,materializeRecurringFollowUps,canManageTicketClosure} from './public/follow-up.js';
import {payrollMoney,payrollTotals} from './public/payroll-model.js';
import {workspaceTaskPeople,workspaceTaskCanInvite,workspaceTaskParticipant} from './public/follow-up.js';
import {claimAttendanceSummaryMessages,finishAttendanceSummaryMessage} from './attendance-summary-mail.mjs';
import {residencyAlerts} from './public/residency-alerts.js';
import {officialHolidays,holidaySettings,officialHolidaysOn,holidayCalendarSnapshot,refreshHolidayCalendar} from './public/official-holidays.js';
import {runtime, assertRuntimeWrite} from './runtime-mode.mjs';
import {effectiveNotificationPreferences,effectiveNotificationSettings,documentReminderDays,documentExpiryStatus} from './public/notification-preferences.js';
import {applyPunchCorrection, correctionPeriods, periodPunches} from './public/punch-correction.js';
import { applicantCodeMinutes, ApplicantIdentityVerification, maskedEmail, maskedPhone, applicationContactFields, applicationFormPage, applicationPreviousAnswers, applicationReviewPage, returningApplicant, WindowThrottle, deleteApplicationForm, findApplicationForm, findApplicationShortLink, resolveApplicationReview, saveApplicationForm, submitApplication, validApplicationEmail } from './recruitment-application-forms.mjs';
import { enabledApplicationFields } from './public/recruitment-application-page.js';
import {requestRecovery,consumeRecovery,RecoveryThrottle,recoveryMessage} from './password-recovery.mjs';
import {accountEmail,invitationEmail,payrollApprovedEmail,followUpAssignmentEmail,followUpMentionEmail,newEmploymentEmail,endedEmploymentEmail,activationEmailSent,recordActivationEmail} from './public/account-email.js';
import { ibanBank, normalizeIban, validSaudiIban } from './public/saudi-iban.js';
import {claimMonthlyMessages, finishMonthlyMessage} from './monthly-employee-mail.mjs';
import { attendanceReminders, recordAttendanceReminder, visibleAttendanceReminders } from './attendance-reminders.mjs';
import { validateNotificationDisplay } from './public/notification-display.js';
import { assignBranchRole, updateBranchAdministrators, managesBranch, roleBranches, eligibleDirectManager, isAdministrator, needsDirectManager } from './public/branch-roles.js';
import { employeeRequestTypes, employeeRequestEnabled, effectiveRequestPreferences, requestContractTypes, correctionMonthlyLimit, reachedCorrectionMonthlyLimit, loanRequestTerms, legacySickLeave, requestChoiceTypes, requestDisplayType, configuredRequestApproval } from './public/request-settings.js';
import { scheduleApprovedLoan } from './loans.mjs';
import { mutatePayroll, syncDraftPayrollSalary, publicPayrollRuns, canApprovePayrollRun, payrollAlerts, canConfigurePayrollNotices } from './payroll.mjs';
import { updatedCompanyCredentials } from './company-credentials.mjs';
import { encouragementSettings, validateEncouragementPhrases, dailyGreetingDecision } from './public/employee-greetings.js';
import { annualLeaveBalance, availableAnnualLeaveSinceHire, annualLeaveApprovalPreview, futureAnnualLeave, isAnnualLeaveType } from './public/leave-balance.js';
import { attendanceCardState, attendanceReader, homeReviewGroups } from './public/ux-model.js';
import { browserRequestRows, managerRequestPage, requestListRow } from './manager-request-page.mjs';
import { handleOta, otaReleaseFiles } from './ota.mjs';
import {validAttemptId, matchesAttemptActor, validateObservation, recordObservation, recordServerAttempt, noteRefusedReplay, listLocalPunchAttempts, visibleAttempt} from './attendance-attempts.mjs';
import { createServer } from 'node:http';
import { brotliCompress, constants as zlibConstants, gzip, gzipSync } from 'node:zlib';
import { readFileSync, readdirSync, writeFileSync, renameSync } from 'node:fs';
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { employeePage } from './employee-page.mjs';
import { handleAdmin, isAdmin, companyViewAccess, beginCompanyView, endCompanyView } from './admin-auth.mjs';
import { openStorage, storageConflict } from './storage.mjs';
import { notifyAttendance, validExpoPushToken, notifyRequestDecision, pushPublicKey, pushSubscription } from './push.mjs';
import { allowsScheduledPunchAnywhere, allowsCompanyLocation, assignedToPunchLocation, schedulePunchSites, scheduledPunchSiteId, scheduledPunchAnywhere, defaultPeriodIds, effectivePeriodIds, flexibleDayTotals, isDefaultRestDay, isFlexiblePeriod, isScheduleRestDay, nextPeriodColor, periodColors, periodDisplayColor,
  periodBounds, periodOnDay, periodSchedule, periodPunchWindow, punchTiming, punchSession, attendanceDayTimes, canRecordUnpairedCheckout, scheduleWeekday, periodActiveOn, validPeriodColor, reassignShiftPunches, periodDurationMinutes, periodsOverlap, periodAvailableFor, assignedStaffForPeriod } from './public/work-schedule.js';
import { annualLeaveDays, contractTerms, contractTypes, genders, jobTitles, nationalityCodes, probationDays, westernDigits } from './public/staff-options.js';
import { staffRoles, terminationReasons, endOfServiceAward, settlementItems, employmentSettlement } from './public/staff-options.js';

import {shapes,connectorKinds} from './public/board-shapes.js';
import {boardSketchTypes,validBoardPresentation} from './public/board-sketch.js';
import { boardStickers, boardTemplates, captureTemplate, libraryLayout, boardGrid, validBoardColor } from './public/board-library.js';

const releaseDigest = createHash('sha256');
releaseDigest.update('recruitment-column-suggestions.mjs')
  .update(readFileSync(new URL('./recruitment-column-suggestions.mjs',import.meta.url)));
releaseDigest.update('recruitment-application-forms.mjs')
  .update(readFileSync(new URL('./recruitment-application-forms.mjs',import.meta.url)));
releaseDigest.update('manager-request-page.mjs')
  .update(readFileSync(new URL('./manager-request-page.mjs',import.meta.url)));
for (const file of ['attendance-attempts.mjs', 'attendance-summary-mail.mjs', 'document-suggestions.mjs', 'recruitment-contact-merge.mjs', 'recruitment.mjs', 'server.mjs', 'password-recovery.mjs', 'runtime-mode.mjs', 'monthly-employee-mail.mjs', 'employee-page.mjs', 'attendance-reminders.mjs', 'push.mjs', 'loans.mjs', 'payroll.mjs', 'admin-auth.mjs', 'storage.mjs', 'mysql-storage.mjs', 'company-credentials.mjs', 'ota.mjs', ...otaReleaseFiles(), ...readdirSync(new URL('./public/', import.meta.url), {withFileTypes:true}).filter(entry => entry.isFile()).map(entry => 'public/' + entry.name)].sort()) {
  releaseDigest.update(file).update(readFileSync(new URL(file, import.meta.url)));
}
const releaseVersion = releaseDigest.digest('hex').slice(0,16);
const staticResponses = new Map();
const files = new Map([
  ['/font-inter-latin-400-800.woff2', ['font-inter-latin-400-800.woff2', 'font/woff2']],
  ['/font-tajawal-arabic-400.woff2', ['font-tajawal-arabic-400.woff2', 'font/woff2']],
  ['/font-tajawal-arabic-500.woff2', ['font-tajawal-arabic-500.woff2', 'font/woff2']],
  ['/font-tajawal-arabic-700.woff2', ['font-tajawal-arabic-700.woff2', 'font/woff2']],
  ['/font-tajawal-arabic-800.woff2', ['font-tajawal-arabic-800.woff2', 'font/woff2']],
  ['/font-tajawal-latin-400.woff2', ['font-tajawal-latin-400.woff2', 'font/woff2']],
  ['/font-tajawal-latin-500.woff2', ['font-tajawal-latin-500.woff2', 'font/woff2']],
  ['/font-tajawal-latin-700.woff2', ['font-tajawal-latin-700.woff2', 'font/woff2']],
  ['/font-tajawal-latin-800.woff2', ['font-tajawal-latin-800.woff2', 'font/woff2']],

  ['/forgot-password', ['password-recovery.html', 'text/html']],
  ['/reset-password', ['password-recovery.html', 'text/html']],
  ['/password-recovery.js', ['password-recovery.js', 'text/javascript']],
  ['/account-email.js', ['account-email.js', 'text/javascript']],
  ['/saudi-iban.js', ['saudi-iban.js', 'text/javascript']],
  ['/browser-approval.js', ['browser-approval.js', 'text/javascript']],
  ['/employee-chinese.js', ['employee-chinese.js', 'text/javascript']],
  ['/employee-experience.js', ['employee-experience.js', 'text/javascript']],
  ['/card-sharing.js', ['card-sharing.js', 'text/javascript']],
  ['/document-wallet.js', ['document-wallet.js', 'text/javascript']],
  ['/wallet-accounts.js', ['wallet-accounts.js', 'text/javascript']],
  ['/profile-avatar.js', ['profile-avatar.js', 'text/javascript']],
  ['/update-notice.js', ['update-notice.js', 'text/javascript']],
  ['/notification-display.js', ['notification-display.js', 'text/javascript']],
  ['/branch-roles.js', ['branch-roles.js', 'text/javascript']],
  ['/privacy', ['privacy.html', 'text/html']],
  ['/support', ['support.html', 'text/html']],
  ['/leave-balance.js', ['leave-balance.js', 'text/javascript']],
  ['/', ['index.html', 'text/html']],
  ['/demo', ['index.html', 'text/html']],
  ['/workspace-login.js', ['workspace-login.js', 'text/javascript']],
  ['/super-admin', ['index.html', 'text/html']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/request-settings.js', ['request-settings.js', 'text/javascript']],
  ['/official-holidays.js', ['official-holidays.js', 'text/javascript']],
  ['/bank-payroll.js', ['bank-payroll.js', 'text/javascript']],
  ['/payroll.js', ['payroll.js', 'text/javascript']],
  ['/team-boards', ['team-boards.html', 'text/html']],
  ['/board-shapes.js', ['board-shapes.js', 'text/javascript']],
  ['/board-clipboard.js', ['board-clipboard.js', 'text/javascript']],
  ['/board-editing.js', ['board-editing.js', 'text/javascript']],
  ['/board-library.js', ['board-library.js', 'text/javascript']],
  ['/task-flow.js', ['task-flow.js', 'text/javascript']],
  ['/task-flow-schedule.js', ['task-flow-schedule.js', 'text/javascript']],
  ['/task-flow.css', ['task-flow.css', 'text/css']],
  ['/workspaces.js', ['workspaces.js', 'text/javascript']],
  ['/board-connectors.js', ['board-connectors.js', 'text/javascript']],
  ['/team-boards.js', ['team-boards.js', 'text/javascript']],
  ['/board-sketch.js', ['board-sketch.js', 'text/javascript']],
  ['/board-thinking.js', ['board-thinking.js', 'text/javascript']],
  ['/recruitment.js', ['recruitment.js', 'text/javascript']],
  ['/public-job-application.js', ['public-job-application.js', 'text/javascript']],
  ['/recruitment-application-builder.js', ['recruitment-application-builder.js', 'text/javascript']],
  ['/recruitment-application-page.js', ['recruitment-application-page.js', 'text/javascript']],
  ['/recruitment-phone.js', ['recruitment-phone.js', 'text/javascript']],
  ['/recruitment-contacts.js', ['recruitment-contacts.js', 'text/javascript']],
  ['/recruitment-import-headers.js', ['recruitment-import-headers.js', 'text/javascript']],
  ['/recruitment-saudi-cities.js', ['recruitment-saudi-cities.js', 'text/javascript']],
  ['/recruitment-contacts-template.xlsx', ['recruitment-contacts-template.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']],
  ['/payroll-model.js', ['payroll-model.js', 'text/javascript']],
  ['/device-interface.js', ['device-interface.js', 'text/javascript']],
  ['/setup-guide.js', ['setup-guide.js', 'text/javascript']],
  ['/ar.js', ['ar.js', 'text/javascript']],
  ['/staff-options.js', ['staff-options.js', 'text/javascript']],
  ['/theme.js', ['theme.js', 'text/javascript']],
  ['/theme.css', ['theme.css', 'text/css']],
  ['/ux.js', ['ux.js', 'text/javascript']],
  ['/ux-model.js', ['ux-model.js', 'text/javascript']],
  ['/work-schedule.js', ['work-schedule.js', 'text/javascript']],
  ['/punch-correction.js', ['punch-correction.js', 'text/javascript']],
  ['/report-files.js', ['report-files.js', 'text/javascript']],
  ['/employee.js', ['employee.js', 'text/javascript']],
  ['/employee-follow-up.js', ['employee-follow-up.js', 'text/javascript']],
  ['/ticket-mentions.js', ['ticket-mentions.js', 'text/javascript']],
  ['/punch-feedback.js', ['punch-feedback.js', 'text/javascript']],
  ['/push-registration.js', ['push-registration.js', 'text/javascript']],
  ['/punch-audit.js', ['punch-audit.js', 'text/javascript']],
  ['/employee-greetings.js', ['employee-greetings.js', 'text/javascript']],
  ['/employee-notifications-sw.js', ['employee-notifications-sw.js', 'text/javascript']],
  ['/company-auth.js', ['company-auth.js', 'text/javascript']],
  ['/style.css', ['style.css', 'text/css']],
  ['/manager-stitch.css', ['manager-stitch.css', 'text/css']],
  ['/leaflet.css', ['leaflet.css', 'text/css']],
  ['/leaflet.js', ['leaflet.js', 'text/javascript']],
  ['/brand-reference.png', ['brand-reference.png', 'image/png']],
  ['/apple-touch-icon.png', ['apple-touch-icon.png', 'image/png']],
  ['/app-icon-192.png', ['app-icon-192.png', 'image/png']],
  ['/app-icon-512.png', ['app-icon-512.png', 'image/png']],
  ['/dawamkom-logo.svg', ['dawamkom-logo.svg', 'image/svg+xml']],
  ['/punch-fingerprint.png', ['punch-fingerprint.png', 'image/png']],
]);
for(const file of readdirSync(new URL('./public/vendor/document-reader/',import.meta.url))) {
 const extension=file.endsWith('.mjs')||file.endsWith('.js')?'text/javascript':file.endsWith('.wasm')?'application/wasm':'application/octet-stream';
 files.set('/vendor/document-reader/'+file,['vendor/document-reader/'+file,extension]);
}
files.set('/follow-up.js',['follow-up.js','text/javascript']);
files.set('/ticket-workflow.js',['ticket-workflow.js','text/javascript']);
files.set('/ticket-workflow-view.js',['ticket-workflow-view.js','text/javascript']);
files.set('/employee-template.js',['employee-template.js','text/javascript']);
files.set('/employee-import.js',['employee-import.js','text/javascript']);
files.set('/role-permissions.js',['role-permissions.js','text/javascript']);
files.set('/staff-financial.js',['staff-financial.js','text/javascript']);
files.set('/document-alerts.js',['document-alerts.js','text/javascript']);
files.set('/correction-approval.js',['correction-approval.js','text/javascript']);
files.set('/background-save.js',['background-save.js','text/javascript']);
files.set('/optimistic-save.js',['optimistic-save.js','text/javascript']);
files.set('/notification-preferences.js',['notification-preferences.js','text/javascript']);
files.set('/document-alert-popup.js',['document-alert-popup.js','text/javascript']);
files.set('/employee-enrichment.js',['employee-enrichment.js','text/javascript']);
files.set('/date-format.js',['date-format.js','text/javascript']);
files.set('/date-controls.js',['date-controls.js','text/javascript']);
files.set('/pdf-font-recovery.js',['pdf-font-recovery.js','text/javascript']);
files.set('/document-reader.js',['document-reader.js','text/javascript']);

const dataFile = new URL('./.dawamak-demo.json', import.meta.url);
const tempFile = new URL('./.dawamak-demo.tmp', import.meta.url);
const host = process.env.DAWAMAK_HOST || '127.0.0.1';
const privateManagerPreview = runtime.mode === 'preview' && process.env.DAWAMAK_ISOLATED_SERVICE === 'dawamkom-design-staging';
const hostedDemo = host !== '127.0.0.1';
const previewLifetime = 8 * 60 * 60;
const digest = (value) => createHash('sha256').update(value).digest();
const date = (at = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', dateStyle: 'short' }).format(new Date(at));
const queuedPunchEnabled = employee => Boolean(employee && (!process.env.DAWAMAK_QUEUED_PUNCH_TEST_EMAIL ||
  employee.email?.toLowerCase() === process.env.DAWAMAK_QUEUED_PUNCH_TEST_EMAIL.toLowerCase()));
const shiftGeofenceCompanies = new Set((process.env.DAWAMAK_SHIFT_GEOFENCE_COMPANIES ?? '').split(',').map(id => id.trim()).filter(Boolean));
const shiftGeofenceAvailable = companyId => Boolean(companyId && (!shiftGeofenceCompanies.size || shiftGeofenceCompanies.has(companyId)));
const shiftGeofenceCapability = req => req.headers['x-dawamkom-shift-geofence'] === '1';
const acceptsEncoding = (req, name) => (req.headers['accept-encoding'] ?? '').split(',').some(item => {
  const [encoding, ...params] = item.trim().toLowerCase().split(';');
  return encoding === name && !params.some(param => /^\s*q\s*=\s*0(?:\.0*)?\s*$/.test(param));
});
const acceptsGzip = req => acceptsEncoding(req, 'gzip');
const acceptsBrotli = req => acceptsEncoding(req, 'br');
const compressibleType = type => /^(text\/|image\/svg\+xml|application\/(?:javascript|json|manifest\+json))/.test(type);
const leavePolicies = [
  ['Annual leave', null, true],
  [futureAnnualLeave, null, false],
  ['Death of a spouse, ancestor or descendant', 5, false],
  ['Care for a child with special needs', 30, false, 'Starts immediately after birth and may be extended for one unpaid month.'],
  ['Hajj leave', 15, false],
  ['Marriage leave', 5, false],
  ['Maternity leave', 84, false, 'Six weeks are taken immediately after childbirth. The other six can start up to four weeks before the expected date.'],
  ['Newborn leave', 3, false, 'May be taken within seven days of birth.'],
  ['Death of a sibling', 3, false],
  ['Sick leave', 120, true],
  ['Exam leave', 0, false],
  ['Unpaid leave', 60, true],
  ['Widow leave', 130, false],
  ['Widow leave (non-Muslim)', 15, false],
];
const defaultLeaveTypes = leavePolicies.map(([name]) => name);
const defaultLeaveSettings = Object.fromEntries(leavePolicies.map(([name, maxDays, active, description]) =>
  [name, { maxDays, active, description }]));
const activeLeaveTypes = (workspace,person) => workspace.leaveTypes.filter(name => name !== futureAnnualLeave && employeeRequestEnabled(workspace,person,name));
const punchSiteChange = 'Punch location change';
const requestPunchSites = workspace => [
  ...schedulePunchSites(workspace).filter(({branch,site})=>branch===site).map(({branch})=>({id:branch.id,name:branch.name})),
  {id:'anywhere',name:'أي مكان'},
];
const permittedAttendanceExcuses = (workspace,person) => requestChoiceTypes(['Attendance excuse'])
  .filter(type=>employeeRequestEnabled(workspace,person,type));
const requestAttendanceTypes = (workspace,person,sitePicker=false) => [...attendanceTypes,'Leave cancellation'].filter(type=>
  (type==='Attendance excuse' ? permittedAttendanceExcuses(workspace,person).length>0 || employeeRequestEnabled(workspace,person,type)
    : employeeRequestEnabled(workspace,person,type)) && (type!==punchSiteChange || sitePicker));
const requestPeriods = (workspace,person) => workspace.workPeriods.filter(period=>periodAvailableFor(period,person)).map(({id,name,nameEn,start,end,kind,duration})=>({id,name,nameEn,start,end,kind,duration}));
const requestCancellableLeaves = (workspace,person,today,now) => {
  const own=workspace.requests.filter(item=>item.staffId===person.id);
  return own.filter(item=>item.status==='Approved'&&workspace.leaveTypes.includes(item.type)&&(item.end??item.date)>=today&&
    !own.some(other=>other.type==='Leave cancellation'&&other.leaveRequestId===item.id&&requestStatus(other,now)==='Pending'))
    .map(({id,type,date,end})=>({id,type,date,end}));
};
const attendanceTypes = ['Missed punch', 'Attendance excuse', 'Loan request', 'Shift change', punchSiteChange];
const directApprovalStep = 'direct-manager';
const eligibleApprover = (person,workspace) => eligibleRequestApprover(workspace,person);
const approvalQueueDelay = 4000;
function queuedDecisionReviewer(workspace, request, actor) {
  const members = request.approvalSteps ? approvalStepMembers(workspace, request) : null;
  if (actor === 'account-owner') {
    if (!members) return null;
    const reviewer = workspace.staff.find(person => members.includes(person.id));
    demand(reviewer, 'Only the current approver can decide this request.');
    return {...reviewer, accountOwnerAction:true};
  }
  const reviewer = workspace.staff.find(person => person.id === actor);
  demand(eligibleApprover(reviewer, workspace) && managesBranch(reviewer, workspace.staff.find(person => person.id === request.staffId)?.branchId)
    && (!members || members.includes(actor)), 'Only the current approver can decide this request.');
  return reviewer;
}
function mobileCorrectionReviewer(workspace, request, actor) {
  demand(request?.type === 'Missed punch', 'This request cannot be updated.');
  const reviewer = queuedDecisionReviewer(workspace, request, actor);
  const subject = workspace.staff.find(person => person.id === request.staffId);
  demand(request.approvalSteps || isDirectReport(subject, reviewer), 'الطلب مخصص للمدير المباشر.');
  return reviewer;
}
function reviewSubject(workspace, job) {
  if (job.browser) {
    const person = workspace.staff.find(item => item.id === job.staffId && item.status === 'Active' &&
      item.account?.pendingBrowser && item.account.requestedAt === job.id);
    return person && (person.account.pendingApprovalIndex ?? 0) === job.stage ? person : null;
  }
  const request = workspace.requests.find(item => item.id === job.id);
  return request && requestStatus(request) === 'Pending' && (request.approvalIndex ?? 0) === job.stage ? request : null;
}
function mobileDecisionReviewer(workspace, subject, job) {
  const reviewer = workspace.staff.find(item => item.id === job.actor && item.status === 'Active');
  if (job.browser) {
    demand(reviewer && subject.id !== job.actor && browserApprovalMembers(workspace,subject).includes(job.actor), 'هذا الطلب غير متاح لك.');
  } else {
    const person = workspace.staff.find(item => item.id === subject.staffId);
    demand(person && person.id !== job.actor && reviewer && managesBranch(reviewer,person.branchId) &&
      (subject.approvalSteps ? approvalStepMembers(workspace,subject).includes(job.actor) :
        canReviewTeam(reviewer,workspace) && isDirectReport(person,reviewer)), 'هذا الطلب غير متاح لك.');
    authorizeRoleAction(workspace,reviewer,'/api/decision',{id:job.id,status:job.status});
  }
  return reviewer;
}
function finishBrowserDecision(next,person,browserDecision,{id,status,rejectionNote},owner=false) {
  if (status === 'Approved') {
    person.account.browser = person.account.pendingBrowser;
    person.account.browserDevice = person.account.pendingDevice;
    delete person.account.sessionHash;
  }
  delete person.account.pendingBrowser;
  delete person.account.pendingDevice;
  (next.browserRequestHistory ??= []).push({ staffId: person.id, requestId: id,
    approverId:browserDecision.approverId, approvalHistory:browserDecision.approvalHistory,
    ...(owner ? { decidedByOwner: true } : {}),
    name: person.nameAr || person.name, submittedOn: person.account.requestedOn,
    status,
    ...(status === 'Declined' ? { rejectionNote: string(rejectionNote) } : {}) });
  for(const key of ['requestedOn','pendingApprovalSteps','pendingApprovalIndex','pendingApprovalHistory'])delete person.account[key];
  person.account.lastDeviceDecision = { decision: status === 'Approved' ? 'approve' : 'reject', at: new Date().toISOString() };
  if (status === 'Approved') delete person.account.pushSubscriptions;
}
function notifyBrowserReviewers(workspace, person, companyPrefix) {
  const reviewers = new Set(browserApprovalMembers(workspace, person));
  const event = {
    id: 'device-review-' + person.account.requestedAt + '-' + (person.account.pendingApprovalIndex ?? 0),
    bodyAr: 'طلب تغيير جهاز بانتظار موافقتك.',
    bodyEn: 'A device change request is waiting for your approval.',
    url: companyPrefix + '/employee#requests',
    ttl: 86400,
  };
  for (const reviewer of workspace.staff) {
    if (reviewers.has(reviewer.id) && reviewer.account) void notifyAttendance(reviewer.account, companyPrefix, event);
  }
}
function recordCorrectionReceipt(workspace, job, state, error) {
  if (!job.correctionKey) return;
  workspace.correctionReceipts = [...(workspace.correctionReceipts ?? []),
    {key:job.correctionKey, actor:job.actor, id:job.id, ...(job.intent ? {intent:job.intent} : {}), state, ...(error ? {error} : {})}];
}
function approvalQueueSnapshot(workspace, actor, manager, observedIds = []) {
  const observed = new Set(observedIds.slice(0,50));
  const visible = manager && new Set(workspace.staff.filter(person =>
    staffInManagerScope(person,manager)).map(person=>person.id));
  return {
    jobs:(workspace.pendingApprovals ?? []).filter(job=>job.actor===actor).map(({id,runAt,stage})=>({id,runAt,stage})),
    failure:(workspace.approvalQueueFailures ?? []).findLast(item=>item.actor===actor) ?? null,
    completed: observed.size ? (workspace.managerApprovalOutcomes ?? []).filter(item=>observed.has(item.id) && item.actor===actor &&
      (!visible || visible.has(item.row.staffId))).map(({actor,...result})=>result) : undefined,
    now:Date.now(),
  };
}
function managerDecisionResult(workspace, actor, body, browser) {
  if (!actor || !validAttemptId(body.decisionKey)) return null;
  const id = browser ? body.requestId : body.id;
  const intent = hash(JSON.stringify([browser,id,body.staffId,body.status ?? body.decision,body.rejectionNote,body.expectedStage,
    body.cancellationReason,body.clientCancellationId]));
  const prior = (workspace.managerDecisionReceipts ?? []).find(item=>item.actor===actor && item.key===body.decisionKey);
  return {prior, matches: !prior || prior.intent===intent, remember(next,result,staffId) {
    next.managerDecisionReceipts = [...(next.managerDecisionReceipts ?? []).slice(-249),
      {actor, key:body.decisionKey, intent, result, staffId}];
  }};
}
const currentApprover = request => request.approvalSteps?.[request.approvalIndex];
const systemApprovalActor = Object.freeze({id:'system'});
const autoApprovesOwnRequests = (workspace,person) => Boolean(person?.status==='Active' && isAdministrator(person,workspace) && !person.managerId);
function requestApprovalSteps(workspace, type, employeeId, { skipDirectManager = false } = {}) {
  if (type!=='Attendance excuse' && !approvalRequestTypes(workspace).includes(type)) return;
  const employee = workspace.staff.find(person => person.id === employeeId);
  const configured = configuredRequestApproval(workspace,type);
  const steps = (configured ?? [directApprovalStep]).filter(step => !skipDirectManager || step !== directApprovalStep).map(step =>
    step === directApprovalStep ? employee?.managerId : step);
  if (skipDirectManager && !steps.length) return;
  const members=step=>approvalStepMembers(workspace,{staffId:employeeId},step);
  if (!configured && !steps.some(step=>members(step).length)) return;
  demand(steps.every(step=>members(step).length),
    'An approver is unavailable. Check the approval chain.');
  const approvers = [...new Set(steps)].filter(id => id !== employeeId);
  demand(approvers.length, 'An approver is unavailable. Check the approval chain.');
  return approvers;
}
function deviceChangeApprovalSteps(workspace, person) {
  const managerError = 'تعذّر إرسال طلب تغيير الجهاز لعدم توفر مدير مباشر مؤهل. تواصل مع مسؤول المنشأة.';
  if (!person.managerId) {
    const configured = workspace.approvalChains?.[browserChangeType];
    demand(configured?.length && !configured.includes(directApprovalStep), managerError);
    return requestApprovalSteps(workspace, browserChangeType, person.id);
  }
  const manager = workspace.staff.find(item => item.id === person.managerId);
  demand(eligibleDirectManager(workspace, manager, person.branchId, person.id) && eligibleApprover(manager, workspace), managerError);
  const furtherSteps = requestApprovalSteps(workspace, browserChangeType, person.id, {skipDirectManager:true}) ?? [];
  return [...new Set([manager.id, ...furtherSteps])];
}
const excuseTypes = ['Late arrival', 'Early departure', 'During work'];
const excuseReasons = ['Personal', 'Medical', 'Other'];
const correctionReasons = ['Forgot to punch', 'Mobile app issue', 'Internet issue', 'Off-site visit', 'Other'];
const attachmentMaxBytes = 2 * 1024 * 1024;
const followUpDeleteError={403:'Follow-up centre permission is required.',404:'Ticket not found.',409:'Follow-up changed. Refresh and try again.'};
const attachmentBodyLimit = Math.ceil(attachmentMaxBytes / 3) * 4 + 8192;
const documentBase64Limit = Math.ceil(documentMaxBytes / 3) * 4;
const documentBodyLimit = documentBase64Limit + 8192;
const documentAiKey = process.env.DAWAMAK_DOCUMENT_AI_KEY?.trim();
const credentialsVault = accountWallet(process.env.DAWAMAK_WALLET_KEY);
const documentAiOllama = process.env.DAWAMAK_DOCUMENT_AI_OLLAMA_URL?.trim();
const documentAiModel = process.env.DAWAMAK_DOCUMENT_AI_MODEL?.trim() || (documentAiOllama ? '' : 'gpt-4.1-mini');
const documentAiProvider = documentAiOllama ? (documentAiModel ? 'Ollama' : null) : documentAiKey ? 'OpenAI' : null;
const dayMilliseconds = 86_400_000;
const requestTimestamp = (timestamp, fallbackDay) => Date.parse(timestamp ?? (fallbackDay ? fallbackDay + 'T00:00:00+03:00' : ''));
function requestStatus(request, now = Date.now()) {
  const pendingSince = requestTimestamp(request.approvalStepStartedAt ?? request.submittedAt, request.submittedOn);
  return request.status === 'Pending' && now - pendingSince >= 3 * dayMilliseconds ? 'Cancelled' : request.status;
}
function canReviewPendingTeamRequest(workspace, employee, request, directReport, now) {
  return requestStatus(request, now) === 'Pending' &&
    (request.approvalSteps ? eligibleApprover(employee,workspace) && approvalStepMembers(workspace,request).includes(employee.id) : directReport);
}
function employeeLeaveHistory(employee, ownRequests, leaveTypes, now) {
  const dated = item => validDate(item.date) && validDate(item.end ?? item.date);
  const row = (item, id, status) => ({
    id, type:item.type, date:item.date, end:item.end ?? item.date, status,
    ...(Number.isFinite(item.days) ? {days:item.days} : {}),
    ...(Number.isFinite(item.deductedDays) ? {deductedDays:item.deductedDays} : {}),
  });
  const rows = ownRequests.filter(item => dated(item) && (leaveTypes.includes(item.type) || isAnnualLeaveType(item.type)))
    .map(item => row(item, item.id, requestStatus(item, now)));
  const ids = new Set(rows.map(item => item.id));
  for (const [index, item] of (employee.historicalLeave ?? []).entries()) {
    if (!dated(item) || (item.source !== 'jisr' && item.status !== 'Approved')) continue;
    const id = item.id ?? 'archived-leave-' + index;
    if (ids.has(id)) continue;
    rows.push(row(item, id, item.status ?? 'Approved'));
    ids.add(id);
  }
  return rows;
}
const requestSummary = ({ attachment, clientCancellationId, ...item },workspace,now) => ({
  ...item, status: requestStatus(item,now),
  approverId: item.status === 'Pending' ? currentApprover(item) : item.decidedBy,
  approverIds: item.status === 'Pending'&&workspace ? approvalStepMembers(workspace,item) : [],
  approverRole: approvalRole(currentApprover(item)),
  ...(attachment ? { attachmentName: attachment.name } : {}),
});
let state = {
  company: 'XYZ Company', slug: 'xyz', site: 'Main office', latitude: null, longitude: null, radius: 100,
  staff: [
    { id: 'demo', name: 'Sara Ahmed', email: 'sara@example.com', role: 'Employee', status: 'Active' },
    { id: 'omar', name: 'Omar Khalid', email: 'omar@example.com', role: 'Manager', status: 'Active' },
    { id: 'noura', name: 'Noura Ali', email: 'noura@example.com', role: 'Employee', status: 'Active' },
  ],
  punches: [],
  leaveTypes: defaultLeaveTypes,
  leaveSettings: defaultLeaveSettings,
  jobTitles: [...jobTitles],
  staffRoles: [...staffRoles],
  workSchedule: { days: [0, 1, 2, 3, 4, 6], start: '09:00', end: '17:00' },
  workPeriods: [],
  workAssignments: [],
  requests: [{ id: 'sample', staffId: 'noura', type: 'Annual leave', date: date(), end: date(), note: 'Personal appointment', status: 'Pending' }],
};
const partnersFile = new URL('./.dawamkom-partners.json', import.meta.url);
const partnersTemp = new URL('./.dawamkom-partners.tmp', import.meta.url);
let partners = [];
let platformProfile = { name: 'Dawamkom' };
let demoCompanyStatus = 'active';
try {
  const saved = JSON.parse(readFileSync(partnersFile, 'utf8'));
  partners = Array.isArray(saved) ? saved : saved.partners;
  platformProfile = saved.profile ?? platformProfile;
  demoCompanyStatus = saved.demoCompanyStatus ?? 'active';
}
catch (error) { if (error.code !== 'ENOENT') throw error; }
async function persistPlatform(nextPartners, profile, nextDemoStatus = demoCompanyStatus, punchAttempts = []) {
  assertRuntimeWrite();
  if (storage) {
    await storage.write({ state, partners: nextPartners, profile, demoCompanyStatus: nextDemoStatus }, {punchAttempts});
  } else {
    writeFileSync(partnersTemp, JSON.stringify({ partners: nextPartners, profile, demoCompanyStatus: nextDemoStatus }, null, 2));
    renameSync(partnersTemp, partnersFile);
  }
  partners = nextPartners;
  platformProfile = profile;
  demoCompanyStatus = nextDemoStatus;
}
const demoSeed = structuredClone({ ...state, locations: [] });
function samplePreview(now) {
  const preview = structuredClone(demoSeed);
  preview.company = 'شركة أفق التجريبية';
  preview.organization = { name: preview.company, nameEn: 'Horizon Demo Company' };
  preview.site = 'فرع الرياض';
  preview.locations = [{id:'demo-riyadh',name:'فرع الرياض'},{id:'demo-jeddah',name:'فرع جدة'}];
  const names = [
    ['سارة أحمد','Sara Ahmed','sara'], ['عمر خالد','Omar Khalid','omar'],
    ['نورة علي','Noura Ali','noura'], ['ريم صالح','Reem Saleh','reem'],
    ['خالد حسن','Khalid Hassan','khalid'], ['ليان محمد','Layan Mohammed','layan'],
    ['فيصل إبراهيم','Faisal Ibrahim','faisal'], ['هند عبدالله','Hind Abdullah','hind'],
  ];
  preview.staff = names.map(([nameAr,nameEn,username],index)=>({
    id:index===0?'demo':username,name:nameEn,nameAr,nameEn,email:username+'@dawamkom.example',
    phone:'+1 202 555 '+String(100+index).padStart(4,'0'),employeeNumber:String(101+index),
    branchId:preview.locations[index<4?0:1].id,role:index===1?'Manager':'Employee',
    status:'Active',managerId:index===1?undefined:'omar',
  }));
  const localDay = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',dateStyle:'short'}).format(now);
  const dayAt = offset => new Date(Date.parse(localDay+'T00:00:00Z')+offset*dayMilliseconds).toISOString().slice(0,10);
  const riyadhClock = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',timeStyle:'short'}).format(now);
  for(let offset=-20;offset<=0;offset++){
    const day=dayAt(offset);
    if (offset!==0 && new Date(day+'T00:00:00Z').getUTCDay()===5) continue;
    for(const [index,person] of preview.staff.entries()){
      if ((index+offset+20)%11===0) continue;
      const late = (index+offset+20)%5===0;
      const arrival = late?'09:17':'08:'+String(51+index).padStart(2,'0');
      const site=preview.locations.find(branch=>branch.id===person.branchId).name;
      const add = (kind,time) => preview.punches.push({staffId:person.id,kind,date:day,
        time:day+'T'+time+':00+03:00',site,device:index%2?'Android':'iPhone'});
      if(offset<0 || arrival<=riyadhClock) add('in',arrival);
      if((index+offset+20)%13!==0 && (offset<0 || '17:05'<=riyadhClock)) add('out','17:05');
    }
  }
  const request = (id,staffId,type,offset,status,note,details={})=>({
    id,staffId,type,date:dayAt(offset),end:dayAt(offset),status,note,submittedOn:localDay,
    submittedAt:new Date(now).toISOString(),...details,
  });
  preview.requests = [
    request('demo-excuse','noura','Attendance excuse',0,'Pending','موعد شخصي',{excuseType:'Early departure',excuseTime:'15:30',reason:'Personal'}),
    request('demo-excuse-approved','reem','Attendance excuse',-2,'Approved','موعد طبي',{excuseType:'During work',excuseTime:'13:30',reason:'Medical'}),
    request('demo-correction','khalid','Missed punch',-1,'Pending','نسيت تسجيل الانصراف',{proposedOut:'17:05',reason:'Forgot to punch'}),
    request('demo-leave','hind','Annual leave',2,'Approved','إجازة سنوية',{end:dayAt(3)}),
    request('demo-leave-pending','layan','Annual leave',5,'Pending','إجازة شخصية'),
  ];
  const recruitment = preview.recruitment = recruitmentState({});
  const demoAccess = {view:true,edit:true,decide:true};
  const addRecruitment = body => updateRecruitment(recruitment,{version:recruitment.version,...body},
    'مسؤول المعاينة',localDay,preview.locations,demoAccess,'public-demo');
  addRecruitment({operation:'candidate',source:'jadarat',name:'أمل فهد',phone:'+1 202 555 0110',
    email:'amal@dawamkom.example',city:'الرياض',specialty:'تدريس الإنجليزية',intakeStatus:'pool'});
  addRecruitment({operation:'campaign',source:'jadarat',title:'ترشيح معلمي اللغة الإنجليزية',
    job:'معلم لغة إنجليزية',branch:'all',deadline:dayAt(14),criteria:'',
    scorecard:[{id:'english',weight:600},{id:'communication',weight:400}]});
  addRecruitment({operation:'add',campaignId:recruitment.campaigns[0].id,
    members:[{id:recruitment.candidates[0].id,stage:'hr'}]});
  return preview;
}
const demos = new Map();
const demoSessionId = req => req.headers.cookie?.match(/(?:^|;\s*)dawamak_demo=([a-f0-9-]{36})(?:;|$)/)?.[1];
function demoWorkspace(req) {
  const now = Date.now();
  for (const [id, demo] of demos) {
    if (demo.expires <= now) demos.delete(id);
  }
  const id = demoSessionId(req);
  if (demos.has(id)) return { demo: demos.get(id) };
  if (demos.size >= 250) demos.delete(demos.keys().next().value);
  const newId = randomUUID();
  const demo = { state: samplePreview(now), expires: now + previewLifetime * 1000 };
  demos.set(newId, demo);
  return { demo, cookie: `dawamak_demo=${newId}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${previewLifetime}${host === '127.0.0.1' ? '' : '; Secure'}` };
}
try { state = JSON.parse(readFileSync(dataFile, 'utf8')); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const storage = await openStorage();
function consolidateSickLeave(workspace) {
  if (!workspace.leaveTypes?.some(legacySickLeave) && !workspace.requests?.some(request => legacySickLeave(request.type))) return;
  workspace.leaveTypes = [...new Set((workspace.leaveTypes ?? []).map(type => legacySickLeave(type) ? 'Sick leave' : type))];
  workspace.leaveSettings = { 'Sick leave': { ...defaultLeaveSettings['Sick leave'] }, ...workspace.leaveSettings };
  for (const request of workspace.requests ?? []) {
    if (legacySickLeave(request.type)) request.type = 'Sick leave';
  }
}
function applyStorage(saved) {
  if (!saved) return;
  ({ state, partners, profile: platformProfile, demoCompanyStatus } = saved);
  consolidateSickLeave(state);
  for (const partner of partners) consolidateSickLeave(partner.workspace);
}
const initialSnapshot = await storage?.read({ bootstrap: process.env.DAWAMAK_STORAGE_BOOTSTRAP === '1' });
applyStorage(initialSnapshot);
if (!initialSnapshot) {
  consolidateSickLeave(state);
  for (const partner of partners) consolidateSickLeave(partner.workspace);
}
state.locations ??= state.latitude === null ? [] : [{
  id: 'original', name: state.site, latitude: state.latitude, longitude: state.longitude, radius: state.radius,
}];
state.leaveTypes = [...new Set([...defaultLeaveTypes, ...(state.leaveTypes ?? [])])];
state.leaveSettings = Object.fromEntries(state.leaveTypes.map(name => [name,
  (Object.hasOwn(state.leaveSettings ?? {}, name) && state.leaveSettings[name]) ||
  (Object.hasOwn(defaultLeaveSettings, name) && defaultLeaveSettings[name]) ||
  { maxDays: null, active: true },
]));
state.jobTitles ??= [...jobTitles];
state.staffRoles ??= [...staffRoles];
state.workSchedule ??= structuredClone(demoSeed.workSchedule);
state.workPeriods ??= [];
for (const period of state.workPeriods) period.id ??= randomUUID();
state.workAssignments ??= [];

async function migrateRecruitmentPhones() {
  for (let attempt = 0; ; attempt++) {
    const stateChanged = normalizeRecruitmentPhones(state);
    let partnersChanged = false;
    for (const partner of partners) {
      if (normalizeRecruitmentPhones(partner.workspace)) partnersChanged = true;
    }
    if (!runtime.writes || (!stateChanged && !partnersChanged)) return;
    if (!storage) {
      if (stateChanged) await persist(state);
      if (partnersChanged) await persistPlatform(partners, platformProfile);
      return;
    }
    try {
      await persistPlatform(partners, platformProfile);
      return;
    } catch (error) {
      if (!storageConflict(error) || attempt >= 2) throw error;
      applyStorage(await storage.read());
    }
  }
}
await migrateRecruitmentPhones();

function demand(condition, message) {
  if (!condition) throw new Error(message);
}
class PunchRejected extends Error {
  constructor(message, attempt) {
    super(message);
    this.attempt = attempt;
  }
}
function distance(lat, lng, site) {
  const rad = (degrees) => degrees * Math.PI / 180;
  const a = Math.sin(rad(lat - site.latitude) / 2) ** 2 +
    Math.cos(rad(site.latitude)) * Math.cos(rad(lat)) * Math.sin(rad(lng - site.longitude) / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
}
const coordinate = (value, max) => Number.isFinite(value) && Math.abs(value) <= max;
function scheduledRange(assignment, period) {
  return { assignment, ...periodBounds(period, assignment.date), period };
}
const shiftDayBy = (day, offset) => new Date(Date.parse(day) + offset * dayMilliseconds).toISOString().slice(0, 10);
function effectiveRanges(workspace, person, day) {
  return effectivePeriodIds(workspace, person, day).flatMap(id => {
    const period = periodOnDay(workspace.workPeriods.find(item => item.id === id), day);
    return period ? [scheduledRange({ date: day }, period)] : [];
  });
}
function employeePunchWindows(workspace, person, today) {
  if (person.attendanceExempt) return [];
  const dayStart = Date.parse(today + 'T00:00:00+03:00');
  return [-2, -1, 0, 1].flatMap(offset => effectiveRanges(workspace, person, shiftDayBy(today, offset)))
    .map(({ start, end, period }) => periodPunchWindow(period,start,end))
    .filter(shift => (shift.start >= dayStart && shift.start < dayStart + dayMilliseconds) ||
      (shift.start < dayStart && shift.departureEnd >= dayStart) ||
      shift.arrivalStart < dayStart + dayMilliseconds && shift.start >= dayStart + dayMilliseconds)
    .sort((a, b) => a.start - b.start);
}
function openPunchShift(windows, lastPunch) {
  if (lastPunch?.kind !== 'in') return null;
  if (lastPunch.shiftStart != null) return lastPunch.shiftStart;
  const time = Date.parse(lastPunch.time);
  return windows.find(shift => time >= shift.arrivalStart && time <= shift.arrivalEnd)?.start ?? null;
}
function attendanceCardPunch(shift,punch,missedArrival) {
  const flags={kind:punch.kind,shiftStatus:missedArrival?'absent':shift.status,shiftClosed:shift.closed};
  if(shift.arrivalExcused)flags.arrivalExcused=true;
  if(shift.duringWorkExcused)flags.duringWorkExcused=true;
  if(shift.departureExcused)flags.departureExcused=true;
  if(shift.arrivalWithPermission&&punch===shift.arrival)flags.arrivalWithPermission=true;
  if(shift.departureWithPermission&&punch===shift.departure)flags.departureWithPermission=true;
  if(punch===shift.arrival&&shift.period&&!shift.flexible&&
    Date.parse(punch.time)>shift.start+(shift.period.arrival?.grace??0)*60000)flags.lateArrival=true;
  return flags;
}

function employeeCalendar(workspace, employee, firstDay, today, now) {
  const readDay = attendanceReader(workspace,employee);
  const correctedDates = new Set(workspace.requests
    .filter(request => request.staffId === employee.id && request.type === 'Missed punch' && request.status === 'Approved')
    .map(request => request.date));
  const days = [];
  for (let day = firstDay; day.slice(0, 7) === firstDay.slice(0, 7); day = shiftDayBy(day, 1)) {
    const result = readDay(day,now);
    const {ranges,records,leave:isLeave,holidays} = result;
    const {status,absent,waiting}=attendanceCardState(result,employee,now);
    const off = !records.length && (isLeave || employee.attendanceExempt || holidays.length || !ranges.length);
    const calendarStatus = off ? 'off' : day > today ? 'pending' :
      absent.size || ['Incomplete record','Insufficient hours','Absent'].includes(status) ? 'issue' :
      result.complete ? 'complete' : 'pending';
    const shortfallMinutes = result.shifts.reduce((sum,shift)=>sum+(shift.status==='shortfall'?shift.shortfall:0),0);
    const punchPeriods = new Map(result.shifts.flatMap(group => group.records.map(record => [record,group.period?.name])));
    const cardRows=result.shifts.flatMap(shift=>shift.records.length
      ? shift.records.map(punch=>({...attendanceCardPunch(shift,punch,absent.has(shift)),time:punch.time}))
      : shift.duringWorkExcused ? [{duringWorkExcused:true,shiftClosed:shift.closed}]
        : absent.has(shift) || waiting.has(shift)
          ? [{shiftStatus:absent.has(shift)?'absent':'awaiting-arrival',shiftClosed:shift.closed}] : []);
    const teamCard={status,rows:cardRows,leaveTypes:result.leaveTypes,hasScheduledShift:!employee.attendanceExempt&&ranges.length>0,
      hasApprovedLateArrival:result.hasApprovedLateArrival,
      allScheduledShiftsRecorded:result.shifts.every(shift=>!shift.period||shift.records.length>0)};
    days.push({ date:day, status:calendarStatus, teamCard, ...(status === 'Working' ? {working:true} : {}), ...(result.withPermission && !off ? {attendedWithPermission:true} : {}),
      correctionApproved:correctedDates.has(day), missingPunchKinds:off ? [] : result.missingKinds, leave:isLeave,
      ...(shortfallMinutes && status==='Insufficient hours' ? {shortfallMinutes} : {}),
      officialHoliday:holidays.map(h=>h.name),
      periods:ranges.map(({period,start})=>{
        const shift = result.shifts.find(item => item.start === start);
        return {name:period.name,nameEn:period.nameEn,duration:period.duration,start:period.start,end:period.end,
          flexible:isFlexiblePeriod(period),
          ...(absent.has(shift) ? {missedArrival:true} : {}),
          ...(waiting.has(shift) ? {awaitingArrival:true} : {}),
          ...(shift?.arrivalExcused ? {arrivalExcused:true,checkoutTime:shift.departure.time} : {}),
          ...(shift?.duringWorkExcused ? {duringWorkExcused:true} : {}),
          ...(shift?.arrivalWithPermission ? {arrivalWithPermissionTime:shift.arrival.time} : {}),
          ...(shift?.departureWithPermission ? {departureWithPermissionTime:shift.departure.time} : {}),
          ...(shift?.departureExcused ? {departureExcused:true} : {})};
      }),
      workedMinutes:result.workedMinutes,
      punches: records.map(entry => {
        const { kind, time, site, device } = entry;
        const period = punchPeriods.get(entry);
        return { kind, time, ...(site?{site}:{}), ...(device?{device}:{}), ...(period?{period}:{}) };
      }) });
  }
  return { today, days };
}
function teamAttendanceSummary(workspace,employee,metricStaff,branchManager,signedIntoCompany,today,now) {
  metricStaff = metricStaff.filter(person => !person.attendanceExempt);

  const teamBranchIds = new Set(metricStaff.map(person => person.branchId).filter(Boolean));
  const teamBranches = workspace.locations.filter(site => signedIntoCompany ||
    (branchManager ? managesBranch(branchManager, site.id) : teamBranchIds.has(site.id) || managesBranch(employee, site.id)))
    .map(({id,name}) => ({id,name}));
  const byStaff = new Map(metricStaff.map(p=>[p.id,[]]));
  for (const punch of workspace.punches) byStaff.get(punch.staffId)?.push(punch);
  const arrivals = new Set(), teamPunches = [], absentShifts = [], scheduledShifts = [];
  const approvedLeaves = [];
  let nextArrivalChangeAt = Infinity;
  const workedMinutesByStaff = Object.create(null), workedMinutesByShift = Object.create(null);
  const statusByStaff = Object.create(null), approvedLateArrivalStaffIds = [];
  for (const person of metricStaff) {
    const day = attendanceReader(workspace,person,byStaff.get(person.id))(today,now);
    const {status,absent,waiting,upcoming}=attendanceCardState(day,person,now);
    statusByStaff[person.id] = status;
    if (day.hasApprovedLateArrival) approvedLateArrivalStaffIds.push(person.id);
    const identity = {staffId:person.id,name:person.name,nameAr:person.nameAr,nameEn:person.nameEn,branchId:person.branchId ?? null};
    if (day.leave) approvedLeaves.push({...identity,types:day.leaveTypes});
    const metadata = {...identity,administrator:isAdministrator(person,workspace)};
    if (day.workedMinutes > 0) workedMinutesByStaff[person.id] = day.workedMinutes;
    for (const shift of day.shifts) {
      const period = shift.period;
      const times = {shiftStart:shift.start,periodName:period?.name ?? null,periodNameEn:period?.nameEn,
        scheduledStart:period?.start && period?.end ? shift.start : null,scheduledEnd:period?.start && period?.end ? shift.end : null,
        ...(shift.departureExcused ? {departureExcused:true} : {}),
        ...(shift.duringWorkExcused ? {duringWorkExcused:true} : {})};
      const missedArrival=absent.has(shift);
      if (period) {
        const awaitingArrival=waiting.has(shift), beforeArrival=upcoming.has(shift);
        if (beforeArrival || awaitingArrival) nextArrivalChangeAt = Math.min(nextArrivalChangeAt,
          beforeArrival ? shift.arrivalStart : shift.arrivalEnd + 1);
        scheduledShifts.push({...metadata,...times,...(awaitingArrival ? {awaitingArrival:true} : beforeArrival ? {beforeArrival:true} : {})});
      }
      if (!shift.records.length) {
        if (missedArrival) absentShifts.push({...metadata,...times,shiftStatus:'absent',shiftClosed:shift.closed});
        continue;
      }
      if (shift.arrival && !missedArrival) arrivals.add(person.id);
      if (shift.elapsed > 0) (workedMinutesByShift[person.id] ??= Object.create(null))[shift.start] = Math.floor(shift.elapsed/60000);
      for (const punch of shift.records) {
        const row = {...metadata,...times,...attendanceCardPunch(shift,punch,missedArrival),time:punch.time};
        if (shift.approvedDepartureAt !== undefined) row.approvedDepartureAt = shift.approvedDepartureAt;
        if (shift.closed && shift.shortfall && !shift.excused) row.shortfallMinutes = shift.shortfall;
        teamPunches.push(row);
      }
    }
  }
  teamPunches.sort((a,b) => Date.parse(b.time) - Date.parse(a.time));
  const presentStaff = metricStaff.filter(person => arrivals.has(person.id)).map(({name,nameAr,nameEn}) => ({name,nameAr,nameEn}));
  return {staff:metricStaff.length,present:arrivals.size,presentStaff,punches:teamPunches,branches:teamBranches,absentShifts,scheduledShifts,approvedLeaves,workedMinutesByStaff,workedMinutesByShift,statusByStaff,approvedLateArrivalStaffIds,
    nextArrivalChangeAt:Number.isFinite(nextArrivalChangeAt) ? nextArrivalChangeAt : null};
}
function validateWorkOverlap(workspace, person, overrideDay) {
  function validateDay(schedule, staff, day) {
    const ranges = effectiveRanges(schedule, staff, day);
    const nextDay = effectiveRanges(schedule, staff, shiftDayBy(day, 1));
    for (const range of ranges) {
      demand(![...ranges, ...nextDay].some(other => other !== range &&
        range.start < other.end && other.start < range.end), 'Assigned periods cannot overlap.');
    }
  }
  if (!overrideDay) {
    const baseline = { ...workspace, workAssignments: [], workPeriods: workspace.workPeriods.map(period => ({ ...period, priorDefinitions: undefined })) };
    for (let day = 0; day < 7; day++) validateDay(baseline, { ...person, joinDate: null }, shiftDayBy('2000-01-02', day));
  }
  const dates = overrideDay ? [overrideDay] : [...new Set(workspace.workAssignments
    .filter(entry => entry.staffId === person.id).map(entry => entry.date))];
  for (const day of dates) {
    validateDay(workspace, person, shiftDayBy(day, -1));
    validateDay(workspace, person, day);
  }
}
const validDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const string = (value) => typeof value === 'string' ? value.trim() : '';
function staffPhoneKey(value) {
  const digits = westernDigits(string(value)).replace(/[\s()-]/g, '')
    .replace(/^(?:\+|00)/, '');
  return /^0?5\d{8}$/.test(digits) ? '966' + digits.replace(/^0/, '') : digits;
}
function recruitmentStaffDraft(workspace,campaign,candidate,hireType,manager,createdBy) {
  demand(['tamheer','contract'].includes(hireType), 'اختر نوع التوظيف.');
  demand(campaign && candidate && !candidate.removedFromContactsOn && !candidate.doNotContact, 'المرشح غير متاح للتوظيف.');
  const branchId=campaign.branch==='all'?manager?.branchId??null:campaign.branch;
  demand((!branchId||workspace.locations.some(site=>site.id===branchId))&&(!manager||managesBranch(manager,branchId)),
    'التوظيف متاح للفرع الذي تملك صلاحية إضافة موظفين فيه.');
  const email=string(candidate.email).toLowerCase(), phone=string(candidate.phone), phoneKey=staffPhoneKey(phone);
  const duplicate=[...workspace.staff,...(workspace.staffDrafts??[])].some(person=>person.status!=='Removed' &&
    (person.recruitmentCandidateId===candidate.id ||
      (email&&string(person.email).toLowerCase()===email) || (phoneKey&&staffPhoneKey(person.phone)===phoneKey)));
  demand(!duplicate, 'يوجد ملف موظف مسجّل لهذا المرشح. راجع دليل الموظفين.');
  const name=string(candidate.name), arabic=/\p{Script=Arabic}/u.test(name);
  const gender=Object.entries({Male:'Male',Female:'Female','ذكر':'Male','أنثى':'Female'}).find(([key])=>key===candidate.gender)?.[1];
  return {id:randomUUID(),name,nameAr:arabic&&name.length<=120?name:'',nameEn:!arabic&&name.length<=120?name:'',
    email,phone,gender,nationality:nationalityCodes.includes(candidate.nationality)?candidate.nationality:undefined,branchId,
    jobTitle:(workspace.jobTitles??jobTitles).includes(campaign.job)?campaign.job:'',
    contractType:hireType==='tamheer'?'Tamheer':'Annual',
    recruitmentCandidateId:candidate.id,campaignId:campaign.id,createdBy,createdAt:new Date().toISOString()};
}

const logoMaxBytes = 5 * 1024 * 1024;
const organizationBodyLimit = Math.ceil(logoMaxBytes / 3) * 4 + 8192;
function organizationProfile(body, previous = {}) {
  const profile = {};
  for (const field of ['name', 'city', 'country', 'region', 'email', 'contactName', 'phone', 'address']) {
    profile[field] = string(body[field]);
    demand(profile[field].length <= 300, 'Organization information is too long.');
  }
  demand(profile.name && profile.name.length <= 120, 'Enter a company name.');
  demand(!profile.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email), 'Enter a valid email.');
  profile.nameEn = Object.hasOwn(body, 'nameEn') ? string(body.nameEn) : previous.nameEn ?? '';
  demand(profile.nameEn.length <= 120, 'The English company name is too long.');
  profile.logo = previous.logo ?? '';
  if (body.logo !== undefined) {
    const logo = body.logo;
    demand(typeof logo === 'string' && logo.length <= organizationBodyLimit &&
      (logo === '' || /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(logo)),
    'Choose a PNG, JPEG or WebP image up to 5 MB.');
    if (logo) demand(Buffer.byteLength(logo.slice(logo.indexOf(',') + 1), 'base64') <= logoMaxBytes,
      'Choose a PNG, JPEG or WebP image up to 5 MB.');
    profile.logo = logo;
  }
  return profile;
}

function validateLeaveOverlap(workspace, staffId, start, end, reviewingId) {
  const conflict = workspace.requests.some(request =>
    request.id !== reviewingId && request.staffId === staffId &&
    workspace.leaveTypes.includes(request.type) &&
    (request.status === 'Approved' || (!reviewingId && requestStatus(request) === 'Pending')) &&
    request.date <= end && (request.end ?? request.date) >= start);
  demand(!conflict, reviewingId
    ? 'These dates overlap with another approved leave.'
    : 'These dates overlap with another pending or approved leave. Choose different dates.');
}

// An employee may take annual leave when they have a yearly entitlement, or when
// days were added to their balance manually (e.g. a Tamheer employee with 0/year).
function validateAnnualLeaveEntitlement(person, end, workspace) {
  const today = date();
  const hasBalance = () => {
    const since = availableAnnualLeaveSinceHire(person, today, workspace?.requests ?? []);
    const yearly = annualLeaveBalance(person, today, workspace?.requests ?? [], workspace?.leavePreferences);
    return since?.available > 0 || yearly?.accrued > 0;
  };
  demand(person && validDate(person.joinDate) && person.joinDate <= today &&
    (person.annualLeaveDays > 0 || hasBalance()),
    'The employee must have an annual leave entitlement to borrow from.');
  demand(!person.leaveSettlement || end <= person.leaveSettlement.date,
    'Annual leave cannot extend beyond the last working day.');
}
function applyLeaveCancellation(original, cancellation, cancelledFrom) {
  const originalEnd = original.end ?? original.date;
  cancellation.refundedDays = (Date.parse(originalEnd) - Date.parse(cancelledFrom)) / dayMilliseconds + 1;
  cancellation.originalApprovalAt = original.decidedAt ?? original.submittedAt ?? original.submittedOn ?? original.date;
  cancellation.originalLeaveType = original.type;
  original.originalEnd ??= originalEnd;
  original.cancelledFrom = cancelledFrom;
  original.cancellationRequestId = cancellation.id;
  if (cancelledFrom <= original.date) original.status = 'Cancelled';
  else original.end = shiftDayBy(cancelledFrom, -1);
}
function leaveProfileForCompany(person, companyId) {
  return companyId === '7387c1fa-9b73-4e33-b39e-135b0ee306de' && person?.id === 'be076281-690a-4920-865b-6fe73a82ec27'
    ? { ...person, priorDocumentedLeaveDays: 161.16 } : person;
}

function mutate(next, path, body, employeeId = 'demo', reviewer, salaryRestricted = false, queuedPunch = null, companyId) {
  switch (path) {
    case '/api/official-holidays': {
      demand(Object.hasOwn(officialHolidays,body.id) && typeof body.enabled==='boolean' &&
        (body.days===null || (Number.isInteger(body.days)&&body.days>=1&&body.days<=365)), 'Choose valid holiday settings.');
      demand(!body.enabled || body.days!==null, 'Set the holiday duration first.');
      if(Object.hasOwn(body,'startOverride')) demand(Number.isInteger(body.year)&&body.year>=2000&&body.year<=2100&&(body.startOverride===null||validDate(body.startOverride)&&body.startOverride.startsWith(String(body.year))), 'Choose a valid holiday date.');
      const previous=holidaySettings(next,body.scopeBranchId)[body.id];
      const settings={...previous,enabled:body.enabled,days:body.days};
      if(Object.hasOwn(body,'startOverride')){settings.startOverrides={...previous.startOverrides};if(body.startOverride===null)delete settings.startOverrides[body.year];else settings.startOverrides[body.year]=body.startOverride;}

      if(body.scopeBranchId) next.branchOfficialHolidaySettings={...next.branchOfficialHolidaySettings,[body.scopeBranchId]:{...next.branchOfficialHolidaySettings?.[body.scopeBranchId],[body.id]:settings}};
      else next.officialHolidaySettings={...next.officialHolidaySettings,[body.id]:settings};
      break;
    }
    case '/api/attendance-report-settings': {
      demand(body.enabled===undefined||typeof body.enabled==='boolean','Choose a valid report setting.');
      const previous=next.branchAttendanceReportSettings?.[body.scopeBranchId]??next.attendanceReportSettings;
      const frequency=body.frequency??previous?.frequency??'monthly';
      demand(['monthly','both'].includes(frequency),'Choose a valid report frequency.');
      const enabled=body.enabled??previous?.enabled??true;
      const settings={frequency,enabled,startsOn:previous?.enabled?previous.startsOn??date():date()};
      if(body.scopeBranchId)next.branchAttendanceReportSettings={...next.branchAttendanceReportSettings,[body.scopeBranchId]:settings};
      else next.attendanceReportSettings=settings;
      break;
    }
    case '/api/employment-mail-settings': {
      const {enabled,recipientIds}=body;
      demand((enabled===undefined||typeof enabled==='boolean') &&
        (recipientIds===undefined||Array.isArray(recipientIds)) &&
        (enabled!==undefined||recipientIds!==undefined),'Choose valid employment message settings.');
      const eligible=new Set(next.staff.filter(person=>person.status==='Active'&&hasAdministration(next,person)).map(person=>person.id));
      demand(recipientIds===undefined||recipientIds.every(id=>eligible.has(id)),'Choose active administrators as recipients.');
      const previous=next.employmentMailSettings;
      const recipients=[...new Set(recipientIds??previous?.recipientIds??[])].filter(id=>eligible.has(id));
      const active=enabled??previous?.enabled??false;
      demand(!active||recipients.length,'Choose at least one recipient.');
      next.employmentMailSettings={enabled:active,recipientIds:recipients};
      break;
    }
    case '/api/follow-up-mail-settings': {
      const {enabled,reassignments,scopeBranchId}=body;
      demand((typeof enabled==='boolean'||typeof reassignments==='boolean')&&
        (enabled===undefined||typeof enabled==='boolean')&&(reassignments===undefined||typeof reassignments==='boolean'),'Choose a valid follow-up mail setting.');
      const settings={...followUpMailSettings(next,scopeBranchId),...(enabled===undefined?{}:{enabled}),...(reassignments===undefined?{}:{reassignments})};
      if(scopeBranchId)next.branchFollowUpMailSettings={...next.branchFollowUpMailSettings,[scopeBranchId]:settings};
      else next.followUpMailSettings=settings;
      break;
    }
    case '/api/request-preferences': {
      demand(employeeRequestTypes(next).includes(body.type) && (typeof body.enabled === 'boolean' || Array.isArray(body.contractTypes) || Object.hasOwn(body,'correctionMonthlyLimit')),'Choose a valid request type.');
      if(Object.hasOwn(body,'contractTypes')) {
        demand(Array.isArray(body.contractTypes)&&body.contractTypes.every(value=>['Annual','Tamheer'].includes(value)), 'Choose valid contract types.');
        const values=[...new Set(body.contractTypes)];
        if(body.scopeBranchId) next.branchRequestContracts={...next.branchRequestContracts,[body.scopeBranchId]:{...next.branchRequestContracts?.[body.scopeBranchId],[body.type]:values}};
        else next.requestContracts={...next.requestContracts,[body.type]:values};
      }
      if(Object.hasOwn(body,'correctionMonthlyLimit')){
        const limit=body.correctionMonthlyLimit;
        demand(body.type==='Missed punch'&&(limit===null||Number.isSafeInteger(limit)&&limit>=0),
          'Enter a valid monthly correction limit.');
        if(body.scopeBranchId)next.branchCorrectionMonthlyLimits={...next.branchCorrectionMonthlyLimits,[body.scopeBranchId]:limit};
        else next.correctionMonthlyLimit=limit;
      }
      if(typeof body.enabled!=='boolean')break;
      if(body.scopeBranchId) next.branchRequestPreferences={...next.branchRequestPreferences,[body.scopeBranchId]:{...next.branchRequestPreferences?.[body.scopeBranchId],[body.type]:body.enabled}};
      else next.requestPreferences={...next.requestPreferences,[body.type]:body.enabled};
      break;
    }
    case '/api/setup-guide': {
      demand(Number.isInteger(body.step) && body.step >= 0 && body.step <= 21, 'Invalid setup step.');
      next.setupGuide = { ...(body.step === 0 ? {} : next.setupGuide), step: body.step, ...(body.branchId ? { branchId: body.branchId } : {}) };
      break;
    }
    case '/api/encouragement-settings': {
      const previous = body.scopeBranchId ? next.branchEncouragementSettings?.[body.scopeBranchId] : next.encouragementSettings;
      const settings = { ...previous };
      if (Object.hasOwn(body, 'enabled')) {
        demand(typeof body.enabled === 'boolean', 'Choose a valid notification preference.');
        settings.enabled = body.enabled;
      }
      if (Object.hasOwn(body, 'phrases')) settings.phrases = validateEncouragementPhrases(body.phrases);
      if (body.scopeBranchId) next.branchEncouragementSettings = { ...next.branchEncouragementSettings, [body.scopeBranchId]: settings };
      else next.encouragementSettings = settings;
      break;
    }
    case '/api/payroll-notification-settings': {
      const previous = next.payrollNotificationSettings ?? {enabled:false, inApp:true, email:true, recipientIds:[]};
      const {enabled=previous.enabled,inApp=previous.inApp,email=previous.email,recipientIds=previous.recipientIds} = body;
      demand([enabled,inApp,email].every(value=>typeof value==='boolean') && Array.isArray(recipientIds) &&
        recipientIds.length<=50 && (!enabled || ((inApp || email) && recipientIds.length)),
        'Choose payroll notification recipients and at least one delivery method.');
      const eligible = new Set(next.staff.filter(person=>payrollNoticeEligible(next,person)).map(person=>person.id));
      demand(recipientIds.every(id=>eligible.has(id)), 'Choose payroll recipients with payroll access.');
      next.payrollNotificationSettings={enabled,inApp,email,recipientIds:[...new Set(recipientIds)]};
      break;
    }
    case '/api/notification-preferences': {
      const { key, enabled } = body;
      demand(['attendance', 'documents'].includes(key) && typeof enabled === 'boolean', 'Choose a valid notification preference.');
      if(body.scopeBranchId) next.branchNotificationPreferences={...next.branchNotificationPreferences,
        [body.scopeBranchId]:{...next.branchNotificationPreferences?.[body.scopeBranchId],[key]:enabled}};
      else next.notificationPreferences = { ...next.notificationPreferences, [key]: enabled };
      break;
    }
    case '/api/notification-settings': {
      const { key, rules, recipients } = body;
      const settings = { ...(body.scopeBranchId ? next.branchNotificationSettings?.[body.scopeBranchId] : next.notificationSettings) };
      if (key === 'display') {
        const display = validateNotificationDisplay(body.display);
        if (body.scopeUserId) next.notificationDisplayByUser = { ...next.notificationDisplayByUser, [body.scopeUserId]: display };
        else settings.display = display;
      } else if (key === 'attendance') {
        const names = ['beforeStart', 'beforeDeduction', 'beforeEnd', 'afterEnd'];
        demand(rules && names.every(name => typeof rules[name]?.enabled === 'boolean' &&
          Number.isInteger(rules[name].minutes) && rules[name].minutes >= 0 && rules[name].minutes <= 1440),
        'Choose reminder times from 0 to 1440 minutes.');
        settings.attendance = Object.fromEntries(names.map(name => [name,
          { enabled: rules[name].enabled, minutes: rules[name].minutes }]));
      } else {
        const eligible = new Set(['account-owner',...next.staff.filter(person => person.status === 'Active'&&isAdministrator(person,next)).map(person => person.id)]);
        demand(key === 'documents' && (recipients === null ||
          (Array.isArray(recipients) && recipients.every(id => eligible.has(id)))), 'Choose valid notification recipients.');
        demand(body.documentAlertMode===undefined||['normal','prominent'].includes(body.documentAlertMode),'Choose a valid document alert style.');
        settings.documentRecipients = recipients === null ? null : [...new Set(recipients)];
        settings.documentAlertMode=body.documentAlertMode??settings.documentAlertMode??'normal';
        demand(body.documentReminderDays===undefined||(Number.isInteger(body.documentReminderDays)&&body.documentReminderDays>=0&&body.documentReminderDays<=365),'Choose a reminder lead time from 0 to 365 days.');
        if(body.documentReminderDays!==undefined)settings.documentReminderDays=body.documentReminderDays;
        const second=body.documentSecondReminderDays;
        const effective={...effectiveNotificationSettings(next,body.scopeBranchId),...settings};
        demand(second===undefined||second===null||(Number.isInteger(second)&&second>=0&&second<documentReminderDays(effective)), 'The second reminder must be closer to expiry than the first.');
        demand(body.documentSecondAlertMode===undefined||['normal','prominent'].includes(body.documentSecondAlertMode),'Choose a valid document alert style.');
        if(second!==undefined)settings.documentSecondReminderDays=second;
        if(body.documentSecondAlertMode!==undefined)settings.documentSecondAlertMode=body.documentSecondAlertMode;
        if(body.enabled!==undefined)mutate(next,'/api/notification-preferences',
          {key,enabled:body.enabled,scopeBranchId:body.scopeBranchId});
      }
      if(body.scopeBranchId) next.branchNotificationSettings={...next.branchNotificationSettings,[body.scopeBranchId]:settings};
      else next.notificationSettings = settings;
      break;
    }
    case '/api/staff/assign-direct-manager': {
      const { staffIds, managerId } = body;
      demand(Array.isArray(staffIds) && staffIds.length > 0 && staffIds.length <= next.staff.length &&
        new Set(staffIds).size === staffIds.length, 'Select employees to assign.');
      const staff = new Map(next.staff.map(person => [person.id, person]));
      const manager = staff.get(managerId);
      const selected = staffIds.map(id => staff.get(id));
      demand(selected.every(person => needsDirectManager(next, person)), 'The employee list changed. Reload and try again.');
      demand(selected.every(person => eligibleDirectManager(next, manager, person.branchId, person.id)),
        'Choose a direct manager eligible for all selected employees.');
      for (const person of selected) person.managerId = managerId;
      break;
    }
    case '/api/documents': {
      const { name, mime, data, expiresOn, suggestedExpiresOn = '', suggestedHijri = '' } = body;
      const title = documentDisplayName(string(name));
      demand(title && title.length <= 180 && !/[\u0000-\u001f]/.test(title) &&
        ['application/pdf', 'image/png', 'image/jpeg'].includes(mime) &&
        typeof data === 'string' && data.length <= documentBase64Limit &&
        data.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(data) &&
        (expiresOn === '' || validDate(expiresOn)) && (suggestedExpiresOn === '' || validDate(suggestedExpiresOn)) && (suggestedHijri === '' || (typeof suggestedHijri==='string' && /^1[34]\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|30)$/.test(suggestedHijri))), 'Choose a PDF, PNG or JPEG up to 10 MB and a valid expiry date.');
      const file = Buffer.from(data, 'base64');
      const signature = { 'application/pdf': '255044462d', 'image/png': '89504e470d0a1a0a', 'image/jpeg': 'ffd8ff' }[mime];
      demand(file.length <= documentMaxBytes && file.subarray(0, signature.length / 2).toString('hex') === signature,
        'Choose a PDF, PNG or JPEG up to 10 MB and a valid expiry date.');
      next.documents ??= [];
      const existing = body.replaceId ? next.documents.find(item=>item.id===body.replaceId) : null;
      demand(!body.replaceId || existing, 'Document not found.');
      const branchId = body.branchId;
      demand(branchId === undefined || branchId === '' || branchId === existing?.branchId ||
        next.locations.some(branch => branch.id === branchId), 'Choose an available branch.');
      const fields = {name:title,mime,data,expiresOn,suggestedExpiresOn,suggestedHijri,
        ...(branchId === undefined ? {} : {branchId:branchId || null})};
      if(existing) {
        Object.assign(existing,fields,{updatedAt:new Date().toISOString()});
        delete existing.expiryConfirmedAt;
        if (!expiresOn || existing.reminderOn > expiresOn) delete existing.reminderOn;
      }
      else next.documents.unshift({id:randomUUID(),...fields});
      break;
    }
    case '/api/documents/rename': {
      const document = next.documents?.find(item => item.id === body.id);
      demand(document, 'Document not found.');
      const name = documentDisplayName(string(body.name));
      demand(name && name.length <= 180 && !/[\u0000-\u001f]/.test(name), 'Enter a valid document name.');
      demand(document.name === body.expectedName, 'The document name changed. Reopen it and try again.');
      if (body.expiresOn !== undefined) {
        demand(body.expiresOn === '' || validDate(body.expiresOn), 'Choose a valid expiry date.');
        demand((document.expiresOn || '') === body.expectedExpiresOn, 'The document changed. Reopen it and try again.');
        document.expiresOn = body.expiresOn;
        document.expiryConfirmedAt = new Date().toISOString();
      }
      if (body.reminderOn !== undefined) {
        demand((document.reminderOn || '') === body.expectedReminderOn &&
          (document.expiresOn || '') === (body.expiresOn ?? body.expectedExpiresOn),
          'The document changed. Reopen it and try again.');
        demand(body.reminderOn === '' || (validDate(body.reminderOn) &&
          document.expiresOn && body.reminderOn <= document.expiresOn), 'Choose a reminder date on or before expiry.');
        document.reminderOn = body.reminderOn;
      }
      if (!document.expiresOn || document.reminderOn > document.expiresOn) delete document.reminderOn;
      if (body.branchId !== undefined) {
        demand(document.branchId === body.branchId || body.branchId === '' ||
          next.locations.some(branch => branch.id === body.branchId), 'Choose an available branch.');
        demand((document.branchId || '') === body.expectedBranchId, 'The document changed. Reopen it and try again.');
        document.branchId = body.branchId || null;
      }
      document.name = name;
      break;
    }
    case '/api/documents/remove': {
      demand(next.documents?.some(item=>item.id===body.id),'Document not found.');
      next.documents=next.documents.filter(item=>item.id!==body.id);
      break;
    }
    case '/api/documents/expiry': {
      const document = next.documents?.find(item => item.id === body.id);
      demand(document && (body.expiresOn === '' || validDate(body.expiresOn)), 'Choose a valid expiry date.');
      if (body.expectedExpiresOn !== undefined) demand((document.expiresOn || '') === body.expectedExpiresOn &&
        !document.expiryConfirmedAt && document.suggestedExpiresOn === body.expectedSuggestedExpiresOn,
        'The document changed. Reopen it and try again.');
      document.expiresOn = body.expiresOn;
      document.expiryConfirmedAt=new Date().toISOString();
      if (!document.expiresOn || document.reminderOn > document.expiresOn) delete document.reminderOn;
      break;
    }
    case '/api/issued-reports': {
      const { type = 'attendance-follow-up', format, language, start, end, rows } = body;
      const titles = {
        'attendance-follow-up': ['تقرير متابعة الحضور والانصراف', 'Attendance follow-up report'],
        'attendance-summary': ['تقرير الحضور والانصراف', 'Attendance and clock-out report'],
        'attendance-performance': ['لوحة أداء الحضور والانصراف', 'Attendance performance dashboard'],
        'attendance-records': ['تقرير سجلات الحضور والغياب', 'Attendance and absence records'],
        overtime: ['تقرير العمل الإضافي', 'Overtime report'],
      };
      demand(Object.hasOwn(titles, type) && ['xlsx', 'pdf'].includes(format) && ['ar', 'en'].includes(language) &&
        validDate(start) && validDate(end) && start <= end && Array.isArray(rows) && rows.length > 1 &&
        Array.isArray(rows[0]) && rows[0].length >= 3 && rows[0].length <= 368 &&
        rows.every(row => Array.isArray(row) && row.length === rows[0].length &&
          row.every(cell => typeof cell === 'string' && cell.length <= 250)), 'Invalid report data.');
      const title = titles[type][language === 'ar' ? 0 : 1];
      next.issuedReports ??= [];
      next.issuedReports.unshift({ id: randomUUID(), createdAt: new Date().toISOString(),
        type, title, format, language, start, end, rows });
      break;
    }
    case '/api/job-titles/assign': {
      const { jobTitle, staffIds } = body;
      demand(next.jobTitles.includes(jobTitle) && Array.isArray(staffIds), 'Choose a valid job title and employees.');
      const staff = next.staff.filter(person => person.status !== 'Removed');
      const eligible = new Set(staff.map(person => person.id));
      demand(staffIds.every(id => eligible.has(id)), 'Choose a valid job title and employees.');
      const selected = new Set(staffIds);
      for (const person of staff) {
        if (selected.has(person.id)) person.jobTitle = jobTitle;
        else if (person.jobTitle === jobTitle) person.jobTitle = null;
      }
      break;
    }
    case '/api/staff/roles/create': {
      const name = string(body.name).normalize('NFC');
      demand(name && name.length <= 120, 'Enter a role name of up to 120 characters.');
      demand(!next.staffRoles.some(role => role.toLowerCase() === name.toLowerCase()), 'This role already exists.');
      demand(body.administrator===undefined||typeof body.administrator==='boolean','Choose valid role permissions.');
      demand(body.createJobTitle===undefined||typeof body.createJobTitle==='boolean','Choose valid role permissions.');
      next.staffRoles.push(name);
      if(body.createJobTitle&&!next.jobTitles.some(title=>title.toLowerCase()===name.toLowerCase()))next.jobTitles.push(name);
      updateRolePermissions(next,{role:name,expectedVersion:0,administrator:body.administrator??false,values:permissionsFor({},name)});
      break;
    }
    case '/api/job-titles/remove': {
      demand(next.jobTitles.includes(body.name), 'Job title not found.');
      next.jobTitles = next.jobTitles.filter(name => name !== body.name);
      for (const person of next.staff) {
        if (person.jobTitle === body.name) person.jobTitle = null;
      }
      break;
    }
    case '/api/staff/roles/remove': {
      const { role } = body;
      demand(next.staffRoles.includes(role), 'Role not found.');
      next.staffRoles = next.staffRoles.filter(name => name !== role);
      if(next.rolePermissions)delete next.rolePermissions[role];
      const removedManagers = new Set(next.staff.filter(person => role === 'Manager' && person.role === role).map(person => person.id));
      for (const person of next.staff) {
        if (person.role === role) person.role = null;
        if (removedManagers.has(person.managerId)) person.managerId = null;
      }
      break;
    }
    case '/api/job-titles': {
      const name = string(body.name).normalize('NFC');
      demand(name && name.length <= 120, 'Enter a job title of up to 120 characters.');
      demand(!next.jobTitles.some(title => title.toLowerCase() === name.toLowerCase()), 'This job title already exists.');
      next.jobTitles.push(name);
      break;
    }
    case '/api/work-periods/branch': {
      const period=next.workPeriods.find(p=>p.id===body.id);
      demand(period && next.locations.some(branch=>branch.id===body.branchId) && typeof body.enabled==='boolean', 'Choose valid branches for this period.');
      const scope=period.branchIds ?? next.locations.map(branch=>branch.id);
      period.branchIds=[...new Set(body.enabled ? [...scope,body.branchId] : scope)];
      period.disabledBranchIds=[...new Set((period.disabledBranchIds??[]).filter(id=>id!==body.branchId).concat(body.enabled?[]:[body.branchId]))];
      break;
    }
    case '/api/work-periods': {
      const name = string(body.name);
      const { start, end, flexible, arrival, departure } = body;
      const flexibleDay = body.kind === 'flexible';
      demand(name && name.length <= 80, 'Enter a period name.');
      const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
      demand((typeof start === 'string' && typeof end === 'string' && time.test(start) && time.test(end) && start !== end),
        'Choose different start and end times.');
      const validWindow = (window) => ['before', 'grace', 'after'].every(key =>
        Number.isInteger(window?.[key]) && window[key] >= 0 && window[key] <= 720);
      demand(flexibleDay || ((flexible === undefined || typeof flexible === 'boolean') && validWindow(arrival) && validWindow(departure)), 'Enter valid punch settings.');
      const toMinutes = (value) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
      const windowDuration = (toMinutes(end) - toMinutes(start) + 1440) % 1440;
      const duration = flexibleDay ? body.duration : windowDuration;
      demand(!flexibleDay || (Number.isInteger(duration) && duration > 0 && duration <= windowDuration), 'Choose flexible hours within the period window.');
      const index = next.workPeriods.findIndex(period => period.id === body.id);
      demand(body.id === undefined || index >= 0, 'Period not found.');
      demand(body.applyFrom === undefined || ['retroactive','today','tomorrow'].includes(body.applyFrom), 'Choose when the period change applies.');
      demand(index < 0 || body.applyFrom || !assignedStaffForPeriod(next, body.id, date()).length,
        'Choose when the period change applies.');
      const weekdays=Object.hasOwn(body,'weekdays') ? body.weekdays : (index>=0 ? next.workPeriods[index].weekdays : undefined) ?? [0,1,2,3,4,5,6];
      demand(Array.isArray(weekdays)&&weekdays.length>0&&weekdays.length<=7&&new Set(weekdays).size===weekdays.length&&weekdays.every(day=>Number.isInteger(day)&&day>=0&&day<=6),'Choose at least one valid period weekday.');
      const branchIds=body.branchIds ?? (index>=0 ? next.workPeriods[index].branchIds : next.locations.map(site=>site.id));
      demand(branchIds===undefined || (Array.isArray(branchIds) && branchIds.length>0 && new Set(branchIds).size===branchIds.length && branchIds.every(id=>next.locations.some(site=>site.id===id))), 'Choose valid branches for this period.');
      demand(body.color === undefined || validPeriodColor(body.color), 'Choose a valid period color.');
      const overtime = Object.hasOwn(body,'overtime') ? body.overtime : next.workPeriods[index]?.overtime ?? null;
      demand(overtime === null || (['required','scheduled'].includes(overtime?.mode) &&
        Number.isInteger(overtime.minutes) && overtime.minutes >= 1 && overtime.minutes <= 720), 'Enter valid overtime settings.');
      const period = flexibleDay ? { id: body.id ?? randomUUID(), name, kind: 'flexible', start, end, duration } :
        { id: body.id ?? randomUUID(), name, start, end, duration,
          flexible: flexible ?? next.workPeriods[index]?.flexible ?? false, arrival, departure };
      period.nameEn = Object.hasOwn(body, 'nameEn') ? string(body.nameEn) : next.workPeriods[index]?.nameEn ?? '';
      demand(period.nameEn.length <= 80, 'The English period name is too long.');
      period.color = body.color ?? (index < 0 ? nextPeriodColor(next.workPeriods) : periodDisplayColor(next.workPeriods[index], index));
      period.weekdays=[...weekdays].sort((a,b)=>a-b);
      if (overtime) period.overtime = { mode: overtime.mode, minutes: overtime.minutes };
      if (branchIds!==undefined) period.branchIds=[...branchIds];
      if (index>=0 && next.workPeriods[index].disabledBranchIds) period.disabledBranchIds=[...next.workPeriods[index].disabledBranchIds];
      if (index >= 0) {
        const previous = next.workPeriods[index];
        const mode = body.applyFrom ?? 'today';
        const effective = mode === 'retroactive' ? null : shiftDayBy(date(), mode === 'tomorrow' ? 1 : 0);
        if (effective) period.priorDefinitions = [
          ...(previous.priorDefinitions ?? []).filter(version => version.until < effective),
          { until: effective, schedule: periodSchedule(periodOnDay(previous, shiftDayBy(effective, -1))) },
        ];
        const people = next.staff.filter(item => item.status !== 'Removed' &&
          (defaultPeriodIds(item).includes(period.id) || next.workAssignments.some(entry => entry.staffId === item.id && entry.periodId === period.id)));
        const byId = new Map(people.map(person => [person.id, person]));
        const punches = next.punches.filter(punch => {
          const person = byId.get(punch.staffId);
          if (!person || punch.shiftStart == null) return false;
          const day = new Date(punch.shiftStart + 10800000).toISOString().slice(0,10);
          return (!effective || day >= effective) && effectivePeriodIds(next, person, day).includes(period.id) &&
            periodBounds(periodOnDay(previous, day), day).start === punch.shiftStart;
        });
        next.workPeriods[index] = period;
        if (previous.priorDefinitions?.length || previous.start !== period.start || previous.end !== period.end || previous.kind !== period.kind || JSON.stringify(previous.weekdays)!==JSON.stringify(period.weekdays)) {
          for (const person of people) {
            validateWorkOverlap(next, person);
            if (effective) validateWorkOverlap(next, person, effective);
          }
        }
        for (const punch of punches) {
          const day = new Date(punch.shiftStart + 10800000).toISOString().slice(0,10);
          const bounds = periodBounds(period, day);
          if (punch.shiftStart === bounds.start && punch.shiftEnd === bounds.end && Boolean(punch.flexible) === isFlexiblePeriod(period)) continue;
          (punch.shiftChanges ??= []).push({ reason: 'period-edit', shiftStart: punch.shiftStart,
            shiftEnd: punch.shiftEnd ?? null, flexible: Boolean(punch.flexible) });
          punch.shiftStart = bounds.start;
          punch.shiftEnd = bounds.end;
          punch.flexible = isFlexiblePeriod(period);
        }
      }
      else next.workPeriods.push(period);
      break;
    }
    case '/api/work-periods/duplicate': {
      const index = next.workPeriods.findIndex(period => period.id === body.id);
      demand(index >= 0, 'Period not found.');
      const source = next.workPeriods[index];
      const suffix = ' نسخة';
      const sourceColor = periodDisplayColor(source, index).toLowerCase();
      const suggestedColor = nextPeriodColor(next.workPeriods);
      const color = suggestedColor === sourceColor ? periodColors.find(item => item !== sourceColor) : suggestedColor;
      const { priorDefinitions, ...definition } = structuredClone(source);
      next.workPeriods.push({ ...definition, ...(body.branchIds ? {branchIds:body.branchIds} : {}), id: randomUUID(), name: source.name.slice(0, 80 - suffix.length).trimEnd() + suffix, color });
      break;
    }
    case '/api/work-periods/remove': {
      const { id } = body;
      demand(next.workPeriods.some(period => period.id === id), 'Period not found.');
      demand(!assignedStaffForPeriod(next, id, date()).length,
        'This period cannot be edited or deleted while employees are assigned to it.');
      next.workPeriods = next.workPeriods.map((period, index) => ({
        ...period, color: periodDisplayColor(period, index),
      })).filter(period => period.id !== id);
      for (const person of next.staff) {
        const ids = defaultPeriodIds(person);
        if (!ids.includes(id)) continue;
        person.periodIds = ids.filter(periodId => periodId !== id);
        person.periodId = person.periodIds[0] ?? '';
      }
      const assignmentKey = entry => JSON.stringify([entry.staffId, entry.date]);
      const remainingDates = new Set(next.workAssignments.filter(entry => entry.periodId !== id).map(assignmentKey));
      next.workAssignments = next.workAssignments.flatMap(entry => {
        if (entry.periodId !== id) return [entry];
        if (remainingDates.has(assignmentKey(entry))) return [];
        return [{ ...entry, periodId: null, restDay: false }];
      });
      break;
    }
    case '/api/work-assignments/location': {
      const {staffId,date,punchSiteId,punchAnywhere} = body;
      const person = next.staff.find(item => item.id === staffId && ['Active','Pending activation'].includes(item.status));
      demand(person && validDate(date) && Object.keys(body).every(key=>['staffId','date','punchSiteId','punchAnywhere'].includes(key)),
        'Choose an employee and a valid date.');
      demand(typeof punchAnywhere === 'boolean' && (punchSiteId === '' || (!punchAnywhere &&
        schedulePunchSites(next).some(({site})=>site.id===punchSiteId))), 'Choose an available workplace location.');
      const periods=effectivePeriodIds(next,person,date);
      demand(periods.length && !isScheduleRestDay(next,person,date), 'Choose an available period.');
      let entries=next.workAssignments.filter(entry=>entry.staffId===staffId && entry.date===date && entry.periodId);
      if (!entries.length) {
        if (!punchSiteId && !punchAnywhere) break;
        entries=periods.map(periodId=>({staffId,date,periodId}));
        next.workAssignments.push(...entries);
      }
      for (const entry of entries) {
        if (punchSiteId) entry.punchSiteId=punchSiteId; else delete entry.punchSiteId;
        if (punchAnywhere) entry.punchAnywhere=true; else delete entry.punchAnywhere;
      }
      break;
    }
    case '/api/work-assignments': {
      if (body.batch !== undefined) {
        demand(Array.isArray(body.batch) && body.batch.length > 0 && body.batch.length <= 3500 && body.batch.every(item => item && !Object.hasOwn(item,'batch')), 'Choose up to 500 employees for one week.');
        demand(new Set(body.batch.map(item=>JSON.stringify([item.staffId,item.date]))).size === body.batch.length, 'Choose unique employee dates.');
        for (const item of body.batch) mutate(next, path, item, employeeId, reviewer);
        break;
      }
      const { staffId, date, periodId } = body;
      const person = next.staff.find(item => item.id === staffId && ['Active', 'Pending activation'].includes(item.status));
      demand(validDate(date) && person, 'Choose an employee and a valid date.');
      const sameDay = entry => entry.staffId === staffId && entry.date === date;
      const removesManualPeriod = typeof body.removePeriodId === 'string' &&
        next.workAssignments.some(entry => sameDay(entry) && entry.periodId === body.removePeriodId);
      if (body.useDefault === true || removesManualPeriod) {
        next.workAssignments = next.workAssignments.filter(entry =>
          !sameDay(entry) || (body.useDefault !== true && entry.periodId !== body.removePeriodId));
        validateWorkOverlap(next, person, date);
        break;
      }
      const ids = body.restDay === true ? [] : typeof body.removePeriodId === 'string' ? effectivePeriodIds(next, person, date).filter(id => id !== body.removePeriodId) :
        body.periodIds ?? (periodId === '' ? [] : [periodId]);
      const available = new Set(next.workPeriods.filter(period=>periodAvailableFor(period,person)).map(period => period.id));
      demand(Array.isArray(ids) && ids.every(id => available.has(id)), 'Choose an available period.');
      if (Object.hasOwn(body, 'punchSiteId')) demand(body.punchSiteId === '' ||
        (ids.length && schedulePunchSites(next).some(({site}) => site.id === body.punchSiteId)), 'Choose an available workplace location.');
      if (Object.hasOwn(body, 'punchAnywhere')) demand(typeof body.punchAnywhere === 'boolean' &&
        (!body.punchAnywhere || (ids.length && !body.punchSiteId)), 'Choose an available workplace location.');
      const activeIds=day=>ids.filter(id=>periodActiveOn(periodOnDay(next.workPeriods.find(period=>period.id===id), day),day));
      demand(!ids.length||activeIds(date).length===ids.length,'This period is not active on the selected weekday.');
      const repeat = body.restDay === true ? 1 : body.repeat ?? 1;
      demand(Number.isInteger(repeat) && repeat >= 1 && repeat <= 366, 'Enter between 1 and 366 working days.');
      demand(repeat === 1 || next.workSchedule.days.some(day => !isDefaultRestDay(next, person, day)&&(!ids.length||ids.some(id=>{const p=next.workPeriods.find(p=>p.id===id);return !Array.isArray(p.weekdays)||p.weekdays.includes(day);}))), 'Set working days and hours.');
      const dates = new Set([date]);
      for (let day = shiftDayBy(date, 1); dates.size < repeat; day = shiftDayBy(day, 1)) {
        demand(validDate(day), 'Choose an employee and a valid date.');
        demand(Date.parse(day)-Date.parse(date)<366*7*dayMilliseconds,'Choose available working days for this period.');
        if (!isDefaultRestDay(next, person, scheduleWeekday(day))&&(!ids.length||activeIds(day).length)) dates.add(day);
      }
      const punchRulesByDay = new Map([...dates].map(day => {
        const site = body.punchAnywhere === true ? '' : body.punchSiteId ?? scheduledPunchSiteId(next, person, day);
        return [day, {site, anywhere: !site && (body.punchAnywhere ?? (!Object.hasOwn(body,'punchSiteId') && scheduledPunchAnywhere(next, person, day)))}];
      }));
      next.workAssignments = next.workAssignments.filter(entry => entry.staffId !== staffId || !dates.has(entry.date));
      for (const day of dates) {
        const selected = ids.length ? [...new Set(activeIds(day))] : [null];
        const {site,anywhere} = punchRulesByDay.get(day);
        next.workAssignments.push(...selected.map(periodId => ({
          staffId, date: day, periodId,
          ...(periodId && site ? {punchSiteId: site} : {}),
          ...(periodId && anywhere ? {punchAnywhere: true} : {}),
          ...(periodId === null && body.restDay === false ? { restDay: false } : {}),
        })));
      }
      for (const day of dates) validateWorkOverlap(next, person, day);
      break;
    }
    case '/api/work-schedule': {
      const { days, start, end } = body;
      const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
      demand(Array.isArray(days) && days.length && days.every(day => Number.isInteger(day) && day >= 0 && day <= 6) &&
        typeof start === 'string' && typeof end === 'string' && time.test(start) && time.test(end) && start < end,
      'Choose working days and an end time after the start time.');
      const recurringRestDays = (next.workSchedule.recurringRestDays ?? []).filter(day => !days.includes(day));
      next.workSchedule = { days: [...new Set(days)].sort(), start, end, recurringRestDays };
      for (const person of next.staff.filter(item => item.status !== 'Removed')) {
        validateWorkOverlap(next, person);
      }
      break;
    }
    case '/api/leave-types': {
      const name = string(body.name);
      demand(name && name.length <= 60 && !legacySickLeave(name) && ![...next.leaveTypes, ...attendanceTypes, ...requestChoiceTypes(attendanceTypes)].some(type => type.toLowerCase() === name.toLowerCase()),
        'Enter a new leave type name.');
      next.leaveTypes.push(name);
      const maxDays = body.maxDays === '' || body.maxDays == null ? null : Number(body.maxDays);
      demand(maxDays === null || (Number.isSafeInteger(maxDays) && maxDays >= 0), 'Enter a valid maximum number of days.');
      Object.defineProperty(next.leaveSettings, name, { value: { maxDays, active: true }, enumerable: true, writable: true });
      break;
    }
    case '/api/leave-types/status': {
      const { name, active } = body;
      demand(next.leaveTypes.includes(name) && typeof active === 'boolean', 'Choose a valid leave type.');
      next.leaveSettings[name].active = active;
      break;
    }
    case '/api/leave-preferences': {
      demand(['full', 'accrued'].includes(body.availability) && ['reset', 'all', 'partial'].includes(body.remaining) &&
        Number.isFinite(body.carryoverDays) && body.carryoverDays >= 0 && body.carryoverDays <= 99999, 'Choose valid leave settings.');
      next.leavePreferences = { availability: body.availability, remaining: body.remaining, carryoverDays: body.carryoverDays };
      break;
    }
    case '/api/time-format': {
      demand(body.format === '12' || body.format === '24', 'Choose a valid time format.');
      next.timeFormat = body.format;
      break;
    }
    case '/api/organization': {
      next.organization = organizationProfile(body, next.organization);
      next.company = next.organization.name;
      break;
    }
    case '/api/organization/name': {
      const name=string(body.name);
      demand(name&&name.length<=120,'Enter a company name.');
      demand(body.expectedName===next.company,'Company name changed. Reload and try again.');
      next.company=name;next.organization={...next.organization,name};
      break;
    }
    case '/api/organization/branch': {
      updateBranchAdministrators(next,body,reviewer?.id??'account-owner');
      break;
    }
    case '/api/settings': {
      const company = string(body.company), slug = string(body.slug).toLowerCase();
      demand(company && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug), 'Enter a company and valid subdomain.');
      Object.assign(next, { company, slug });
      break;
    }
    case '/api/attendance-methods': {
      if (body.changes !== undefined) {
        const message = 'Choose valid employees for this location.';
        demand(body.method === 'anywhere' && Array.isArray(body.changes) && body.changes.length > 0 &&
          body.changes.length <= next.staff.length, message);
        const staff = new Map(next.staff.filter(person => person.status !== 'Removed').map(person => [person.id, person]));
        const seen = new Set();
        for (const change of body.changes) {
          demand(change && staff.has(change.staffId) && typeof change.enabled === 'boolean' && !seen.has(change.staffId), message);
          seen.add(change.staffId);
        }
        for (const {staffId, enabled} of body.changes) {
          const person = staff.get(staffId);
          person.attendanceMethods = {...person.attendanceMethods, anywhere:enabled};
        }
        break;
      }
      const person = next.staff.find(item => item.id === body.staffId && item.status !== 'Removed');
      demand(person && ['company', 'anywhere'].includes(body.method) && typeof body.enabled === 'boolean',
        'Choose valid employees for this location.');
      if (body.branchId !== undefined || body.locationId !== undefined) {
        const branch = next.locations.find(site => site.id === body.branchId);
        const location = branch && (body.locationId === branch.id ? branch :
          branch.additionalLocations?.find(site => site.id === body.locationId));
        demand(body.method === 'company' && location &&
          coordinate(location.latitude, 90) && coordinate(location.longitude, 180), 'Choose valid employees for this location.');
        location.attendanceStaffOverrides = { ...location.attendanceStaffOverrides, [person.id]: body.enabled };
        if (!body.enabled) break;
      }
      person.attendanceMethods = { ...person.attendanceMethods, [body.method]: body.enabled };
      break;
    }
    case '/api/locations/anywhere': {
      demand(typeof body.enabled === 'boolean', 'Choose a valid status.');
      next.punchFromAnywhere = body.enabled;
      break;
    }
    case '/api/locations/branch': {
      const name = string(body.name);
      demand(name && name.length <= 120, 'Enter a workplace name.');
      const site = next.locations.find(item => item.id === body.id);
      demand(body.id === undefined || site, 'Workplace location not found.');
      if (site) site.name = name;
      else next.locations.push({ id: randomUUID(), name });
      break;
    }
    case '/api/locations': {
      const { latitude, longitude, radius, staffIds } = body;
      const site = body.id === undefined ? null : next.locations.find(item => item.id === body.id);
      demand(body.id === undefined || site, 'Workplace location not found.');
      const additional = body.addAdditional === true || body.additionalId !== undefined;
      demand(!additional || site, 'Workplace location not found.');
      const extra = additional && body.additionalId !== undefined
        ? site.additionalLocations?.find(item => item.id === body.additionalId) : null;
      demand(body.additionalId === undefined || extra, 'Workplace location not found.');
      const name = body.name === undefined ? (additional ? extra?.name : site?.name) : string(body.name);
      demand(name && name.length <= 120, 'Enter a workplace name.');
      demand(coordinate(latitude, 90) && coordinate(longitude, 180) && Number.isInteger(radius) && radius >= 10 && radius <= 5000, 'Enter valid coordinates and a radius between 10 and 5,000 metres.');
      const staff = new Set(next.staff.filter(person => person.status !== 'Removed').map(person => person.id));
      demand(staffIds === undefined || (Array.isArray(staffIds) && staffIds.every(id => staff.has(id))), 'Choose valid employees for this location.');
      const details = { name, latitude, longitude, radius, staffIds: [...new Set(staffIds ?? site?.staffIds ?? [])] };
      if (extra) Object.assign(extra, { name, latitude, longitude, radius });
      else if (additional) (site.additionalLocations ??= []).push({ id: randomUUID(), name, latitude, longitude, radius });
      else if (site) Object.assign(site, details);
      else next.locations.push({ id: randomUUID(), ...details });
      break;
    }
    case '/api/locations/remove-geofence': {
      const branch = next.locations.find(site=>site.id===body.id);
      const site = branch && (body.additionalId===undefined ? branch :
        branch.additionalLocations?.find(item=>item.id===body.additionalId));
      demand(site && schedulePunchSites(next).some(entry=>entry.site===site), 'Workplace location not found.');
      demand(!next.workAssignments.some(assignment=>assignment.punchSiteId===site.id && assignment.date>=date()),
        'Reassign this location in current and future schedules before removing it.');
      if (site!==branch) branch.additionalLocations=branch.additionalLocations.filter(item=>item!==site);
      else {
        delete branch.latitude;
        delete branch.longitude;
        delete branch.radius;
        delete branch.attendanceStaffOverrides;
      }
      if (next.shiftGeofenceArrivals) next.shiftGeofenceArrivals = next.shiftGeofenceArrivals.filter(entry => entry.siteId !== site.id);
      break;
    }
    case '/api/locations/remove': {
      const index = next.locations.findIndex((site) => site.id === body.id);
      demand(index !== -1, 'Workplace location not found.');
      next.locations.splice(index, 1);
      for (const person of next.staff) {
        if (person.branchId === body.id) person.branchId = null;
      }
      break;
    }
    case '/api/staff/password': {
      const person = next.staff.find(item => item.id === body.staffId && item.status === 'Active');
      demand(person, 'Employee not found.');
      const { password, confirmation } = body;
      demand(typeof password === 'string' && password.length >= 10 && password.length <= 128 &&
        /[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password) && /[\p{P}\p{S}]/u.test(password),
        'Use 10–128 characters with uppercase, lowercase, a number and a symbol.');
      demand(password === confirmation, 'Passwords do not match.');
      const salt = secret();
      person.account = { ...person.account, salt, passwordHash: scryptSync(password, salt, 64).toString('hex'),
        sessionHash: null, managerSessions: [], managerSessionExpirations: {} };
      for (const key of ['pendingBrowser', 'pendingDevice', 'requestedAt', 'requestedOn','pendingApprovalSteps','pendingApprovalIndex','pendingApprovalHistory', 'activationHash', 'activationExpires'])
        delete person.account[key];
      break;
    }
    case '/api/staff/update':
    case '/api/staff': {
      const editing = path === '/api/staff/update';
      const person = editing ? next.staff.find(item => item.id === body.staffId && item.status !== 'Removed') : null;
      demand(!editing || person, 'Employee not found.');
      if (Object.hasOwn(body,'attendanceExempt')) demand(typeof body.attendanceExempt === 'boolean', 'Choose a valid attendance exemption.');
      if((body.contractType??person?.contractType)==='Tamheer')for(const key of ['salary','allowances','otherAllowances','iban','gosiScheme','gosiBase','gosiSaned'])delete body[key];
      const patch = body;
      if (Object.hasOwn(patch, 'iban')) {
        demand(typeof patch.iban === 'string', 'Enter a valid Saudi IBAN.');
        patch.iban = normalizeIban(patch.iban);
        demand(!patch.iban || validSaudiIban(patch.iban), 'Enter a valid Saudi IBAN.');
      }
      const changed = (...fields) => !person || fields.some(field => Object.hasOwn(patch, field));
      if (Object.hasOwn(patch,'gosiScheme')) demand(['','old','new','none'].includes(patch.gosiScheme), 'Choose valid insurance settings.');
      if (Object.hasOwn(patch,'gosiSaned')) demand(['yes','no'].includes(patch.gosiSaned), 'Choose valid insurance settings.');
      if (Object.hasOwn(patch,'gosiBase')) demand(patch.gosiBase === '' || (typeof patch.gosiBase === 'string' && /^\d{1,5}(?:\.\d{1,2})?$/.test(patch.gosiBase) && Number(patch.gosiBase)<=45000), 'Choose valid insurance settings.');
      const administrator = isAdministrator({role: body.permissionRole ?? person?.role}, next);
      const requiredIdentity = new Set(['nameAr', 'nameEn', 'email', 'phone']);
      const check = (fields, valid, message) => demand(!changed(...fields) || valid ||
        (administrator && fields.every(field => !requiredIdentity.has(field) && (body[field] == null || body[field] === ''))), message);
      if (person) body = { ...person, periodId: person.periodId ?? '', probation: person.probationDays,
        annualLeave: person.annualLeaveDays, salary: person.salary ? String(person.salary.monthlyBase) : '',
        allowances: person.salary ? String(person.salary.monthlyAllowances) : '', ...body };
      if (['old','new'].includes(body.gosiScheme)) demand(body.gosiBase != null && body.gosiBase !== '', 'Choose valid insurance settings.');
      const email = string(body.email).toLowerCase();
      const nameAr = string(body.nameAr), nameEn = string(body.nameEn), phone = string(body.phone);
      const { birthDate, gender, jobTitle, managerId, branchId, joinDate, periodId } = body;
      const { contractTerm, contractMonths, salary } = body;
      const nationality = string(body.nationality), identityNumber = string(body.identityNumber);
      const residencyExpiryDate=nationality==='SA'?'':string(body.residencyExpiryDate);
      check(['nationality','residencyExpiryDate'],nationality==='SA'||body.residencyExpiryDate===undefined||
        (typeof body.residencyExpiryDate==='string'&&(!residencyExpiryDate||validDate(residencyExpiryDate))), 'Enter a valid residence expiry date.');
      const { contractType } = body;
      const isTamheer = contractType === 'Tamheer';
      const probation = isTamheer ? 0 : body.probation;
      const annualLeave = isTamheer ? 0 : body.annualLeave;
      check(['nationality'], nationalityCodes.includes(nationality), 'Enter a nationality and valid identity number.');
      check(['identityNumber'], /^[\p{Nd}]{5,20}$/u.test(identityNumber), 'Enter a nationality and valid identity number.');
      const contractError = 'Choose a contract type, probation period and annual leave allowance.';
      check(['contractType'], contractTypes.includes(contractType), contractError);
      check(['probation'], probationDays.includes(probation), contractError);
      check(administrator ? ['annualLeave'] : ['contractType', 'annualLeave'], annualLeaveDays.includes(annualLeave), contractError);
      const hasCurrentBalance = Object.hasOwn(patch, 'currentLeaveBalance');
      const currentBalance = body.currentLeaveBalance;
      if (hasCurrentBalance && currentBalance !== '') {
        demand((typeof currentBalance === 'string' || typeof currentBalance === 'number') &&
          /^-?\d{1,5}(?:\.\d{1,2})?$/.test(String(currentBalance)) &&
          Number(currentBalance) >= -99999 && Number(currentBalance) <= 99999,
          'Enter a valid current leave balance.');
      }

      check(['nameAr'], nameAr && nameAr.length <= 120, 'Enter both employee names.');
      check(['nameEn'], nameEn && nameEn.length <= 120, 'Enter both employee names.');
      check(['email'], email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Enter a valid email.');
      const digits = phone.replace(/[\s()-]/g, '');
      check(['phone'], /^\+?\p{Nd}{7,15}$/u.test(digits), 'Enter a valid phone number.');
      check(['birthDate'], validDate(birthDate) && birthDate <= date(), 'Enter valid birth and joining dates.');
      check(['joinDate'], validDate(joinDate), 'Enter valid birth and joining dates.');
      check(['birthDate', 'joinDate'], !birthDate || !joinDate || joinDate >= birthDate, 'Enter valid birth and joining dates.');
      check(['gender'], genders.includes(gender), 'Choose a gender and job title.');
      check(['jobTitle'], (next.jobTitles ?? jobTitles).includes(jobTitle), 'Choose a gender and job title.');
      check(['managerId','branchId'], managerId == null || managerId === '' || (managerId !== person?.id &&
        eligibleDirectManager(next,next.staff.find(item=>item.id===managerId),branchId,person?.id)), 'Choose a direct manager.');
      check(['branchId'], branchId == null || branchId === '' || next.locations.some(branch => branch.id === branchId),
        'Choose an available branch.');
      const periodIds = patch.periodIds ?? (Object.hasOwn(patch, 'periodId') || !person
        ? (periodId ? [periodId] : []) : defaultPeriodIds(person));
      check(['periodIds', 'periodId'], Array.isArray(periodIds) &&
        periodIds.every(id => next.workPeriods.some(period => period.id === id && periodAvailableFor(period,{branchId}))), 'Choose an available period.');
      check(['contractTerm', 'contractMonths'], contractTerms.includes(contractTerm) && (contractTerm !== 'Custom' ||
        (Number.isInteger(contractMonths) && contractMonths >= 1 && contractMonths <= 600)), 'Choose a valid contract term.');
      const money = value => typeof value === 'string' && /^\d{1,9}(?:\.\d{1,2})?$/.test(value);
      check(administrator ? ['salary'] : ['salary','contractType'], salaryRestricted || isTamheer || money(salary) && Number(salary) > 0, 'Enter valid salary amounts.');
      check(administrator ? ['allowances'] : ['allowances','contractType'], salaryRestricted || isTamheer || money(body.allowances), 'Enter valid salary amounts.');
      if (Object.hasOwn(patch, 'otherAllowances')) demand(body.otherAllowances === '' || money(body.otherAllowances), 'Enter valid salary amounts.');
      const otherStaff = next.staff.filter(item => item.id !== person?.id && item.status !== 'Removed');
      const duplicateEmail = changed('email') && otherStaff.some(item => string(item.email).toLowerCase() === email);
      const phoneKey = staffPhoneKey(phone);
      const duplicatePhone = changed('phone') && otherStaff.some(item => staffPhoneKey(item.phone) === phoneKey);
      demand(!(duplicateEmail && duplicatePhone), 'That email and phone number are already on the staff list.');
      demand(!duplicateEmail, 'That email is already on the staff list.');
      demand(!duplicatePhone, 'That phone number is already on the staff list.');
      const details = { email, nameAr, nameEn, phone, birthDate, gender, jobTitle, nationality, identityNumber,
        contractType, managerId: managerId || null, branchId: branchId || null, joinDate, contractTerm };
      const managerTitle = isGeneralManager({ jobTitle }) || ['مدير خدمة', 'service manager'].includes(string(jobTitle).toLowerCase());
      const defaultRole = managerTitle && next.staffRoles.includes('Manager') ? 'Manager' : 'Employee';
      const record = person ?? { id: randomUUID(), role: next.staffRoles.includes(defaultRole) ? defaultRole : null,
        status: 'Pending activation', restWeekdays: [5] };
      if (person?.status === 'Pending activation' && changed('email') && email !== person.email && person.account) {
        delete person.account.activationHash;
        delete person.account.activationExpires;
      }
      for (const [key, value] of Object.entries(details)) if (changed(key)) record[key] = value;
      if (Object.hasOwn(patch,'attendanceExempt')) record.attendanceExempt = patch.attendanceExempt;
      if(changed('nationality','residencyExpiryDate'))record.residencyExpiryDate=residencyExpiryDate;
      if (Object.hasOwn(patch, 'iban')) {
        record.iban = patch.iban;
        if (record.bankPayment) record.bankPayment = {...record.bankPayment,account:patch.iban};
      }
      if (Object.hasOwn(patch,'gosiScheme')) record.gosiScheme = patch.gosiScheme;
      if (Object.hasOwn(patch,'gosiSaned')) record.gosiSaned = patch.gosiSaned === 'yes';
      if (Object.hasOwn(patch,'gosiBase')) record.gosiBase = patch.gosiBase === '' ? null : Number(patch.gosiBase);
      if (changed('periodIds', 'periodId')) {
        record.periodIds = [...new Set(periodIds)];
        record.periodId = record.periodIds[0] ?? '';
      }
      if (changed('periodIds', 'periodId', 'joinDate')) validateWorkOverlap(next, record);
      if (changed('nameEn')) record.name = nameEn;
      if (changed('contractTerm', 'contractMonths')) record.contractMonths = contractTerm === 'Custom' ? contractMonths : null;
      if (changed('contractType', 'probation', 'annualLeave')) Object.assign(record, { probationDays: probation, annualLeaveDays: annualLeave });
      if (hasCurrentBalance) {
        if (currentBalance === '') {
          delete record.currentLeaveBalance;
          delete record.currentLeaveBalanceDate;
          delete record.currentLeaveBalanceAt;
        } else if (!person || Number(currentBalance) !== person.currentLeaveBalance) {
          record.currentLeaveBalance = Number(currentBalance);
          record.currentLeaveBalanceDate = date();
          record.currentLeaveBalanceAt = new Date().toISOString();
        }
      }
      if (!salaryRestricted && !isTamheer && changed('salary', 'allowances', 'otherAllowances') && (!administrator || salary || body.allowances || Number(body.otherAllowances) || record.salary)) {
        const previousSalary = record.salary;
        record.salary = { ...previousSalary, currency: previousSalary?.currency ?? 'SAR' };
        if (changed('salary')) record.salary.monthlyBase = Number(salary);
        if (changed('allowances')) record.salary.monthlyAllowances = Number(body.allowances);
        if (changed('otherAllowances')) record.salary.monthlyOtherAllowances = Number(body.otherAllowances);
        if (person) syncDraftPayrollSalary(next, record, previousSalary);
      }
      if (!person) next.staff.push(record);
      break;
    }
    case '/api/staff/roles': {
      const { role, staffIds } = body;
      if (body.branchAssignments) {
        demand(next.staffRoles.includes(role), 'Choose a valid role and employees.');
        assignBranchRole(next, role, body.branchAssignments);
        break;
      }
      demand(next.staffRoles.includes(role) && Array.isArray(staffIds), 'Choose a valid role and employees.');
      const staff = next.staff.filter(person => person.status !== 'Removed');
      const selected = new Set(staffIds);
      const eligible = new Set(staff.map(person => person.id));
      demand(staffIds.every(id => eligible.has(id)), 'Choose a valid role and employees.');
      for (const person of staff) {
        if (selected.has(person.id)) person.role = role;
        else if (person.role === role && role !== 'Employee') person.role = next.staffRoles.includes('Employee') ? 'Employee' : null;
      }
      break;
    }
    case '/api/staff/remove': {
      const person = next.staff.find(item => item.id === body.staffId && item.status !== 'Removed');
      demand(person, 'Employee not found.');
      const { id, name, nameAr, nameEn, role } = person;
      if(body.terminationMailRecipientIds!==undefined)
        demand(Array.isArray(body.terminationMailRecipientIds)&&body.terminationMailRecipientIds.every(id=>typeof id==='string'&&id.length>0&&id.length<=128),'Invalid employment mail recipients.');
      const structured=Object.hasOwn(body,'terminationParty') || Object.hasOwn(body,'terminationReason');
      if (Object.hasOwn(body, 'details') || structured) {
        const details = string(body.details).trim();
        const {terminationParty:party,terminationReason:reason}=body;
        demand(!structured || (['employee','management'].includes(party) &&
          terminationReasons.some(([id,,,side])=>id===reason && (!side || side===party))), 'Choose a valid termination party and reason.');
        demand((structured || details) && details.length <= 1000, 'Enter the employment end details.');
        const end=body.terminationEndDate;
        demand(end===undefined || (structured && validDate(end) && end<=date() && (!validDate(person.joinDate)||end>=person.joinDate)),
          'Choose an employment end date between the start of service and today.');
        const award=end===undefined?null:endOfServiceAward(person,end,reason);
        let settlement;
        if (body.settlement !== undefined) {
          const selection=body.settlement;
          demand(person.status!=='Removed' && end && selection && Array.isArray(selection.items) &&
            selection.items.length===new Set(selection.items).size &&
            selection.items.every(id=>settlementItems.some(([key])=>key===id)), 'Choose valid settlement items.');
          demand(!selection.items.includes('wages') || (Number.isFinite(selection.wages) && selection.wages>=0 &&
            selection.wages<=999999999 && Number(selection.wages.toFixed(2))===selection.wages), 'Enter valid unpaid wages.');
          const balance=availableAnnualLeaveSinceHire(leaveProfileForCompany(person,companyId),end,next.requests);
          settlement=employmentSettlement(person,end,reason,balance?.available,selection);
          demand(settlement.total!==null && Array.isArray(selection.expectedItems) &&
            settlement.items.length===selection.expectedItems.length &&
            settlement.items.every((item,index)=>item.id===selection.expectedItems[index]?.id &&
              item.amount===selection.expectedItems[index]?.amount), 'Settlement amounts changed or are unavailable. Review the employee record and retry.');
        }
        const { account, ...profile } = person;
        next.staff[next.staff.indexOf(person)] = { ...profile, status: 'Removed', termination: {
          date:end??date(),details,...(structured?{party,reason}:{}),...(award?{award}:{}),...(settlement?{settlement}:{}),
        } };
        createFollowUpTicket(next, {
          requestId: randomUUID(),
          name: ('إكمال إجراءات إنهاء عقد '+(nameAr||name||nameEn||'الموظف')).slice(0,180),
          branchId: next.locations.some(branch=>branch.id===person.branchId)?person.branchId:null,
          assigneeId:null, dueOn:null,
        }, null, date(), undefined, null, {unassigned:true});
      } else {
        next.staff[next.staff.indexOf(person)] = { id, name, nameAr, nameEn, role, status: 'Removed' };
      }
      next.workAssignments = next.workAssignments.filter(entry => entry.staffId !== id || entry.date < date());
      for (const member of next.staff) if (member.managerId === id) member.managerId = null;
      break;
    }
    case '/api/punch': {
      const person = next.staff.find(item => item.id === employeeId && item.status === 'Active');
      demand(person, 'Employee not found.');
      const { latitude, longitude, accuracy, kind } = body;
      demand(['in', 'out'].includes(kind), 'Invalid punch type.');
      const now = queuedPunch?.capturedAt ?? Date.now();
      const today = date(now);
      const windows = employeePunchWindows(next, person, today);
      const {openPunch: last, nextPunch} = punchSession(next.punches.filter(entry => entry.staffId === employeeId), windows, now, today);
      const timing = punchTiming(windows, now, nextPunch, openPunchShift(windows, last), last);
      const punchDay = punchScheduleDay(today, timing.shiftStart);
      const location = allowsScheduledPunchAnywhere(next, person, punchDay) ? {} :
        verifyPunchLocation(next, employeeId, latitude, longitude, accuracy, punchDay);
      const requirePunch = (condition, message, awaitingShiftReview = false) => {
        if (!condition) throw new PunchRejected(message, {
          staffId: employeeId, branchId: person.branchId, kind, date: today, time: new Date(now).toISOString(),
          ...(queuedPunch ? {punchId:queuedPunch.id, receivedAt:queuedPunch.receivedAt} : {}),
          ...(location.site ? {site: location.site} : {}),
          ...(timing.shiftStart == null ? {} : {shiftStart: timing.shiftStart}),
          ...(timing.shiftEnd == null ? {} : {shiftEnd: timing.shiftEnd}),
          reason: message,
          ...(awaitingShiftReview ? {awaitingShiftReview, device:body.device,
            ...(body.deviceDetails ? {deviceDetails:body.deviceDetails} : {})} : {}),
        });
      };
      requirePunch(!location.error, location.error);
      requirePunch(timing.allowed && (!windows.length || kind === timing.kind), 'Outside the punch time window.', true);
      requirePunch(!timing.cooldown, 'Wait before recording another punch.');
      const unpairedCheckout = kind === 'out' && !last &&
        canRecordUnpairedCheckout(next.punches.filter(entry => entry.staffId === employeeId), windows, now, timing.shiftStart);
      requirePunch(kind === nextPunch || unpairedCheckout, kind === 'out' ? 'You have already clocked out.' : 'You have already clocked in.');
      const time = new Date(now).toISOString();
      next.punches.push({ staffId: employeeId, kind, date: today, time,
          ...(queuedPunch ? {punchId:queuedPunch.id, receivedAt:queuedPunch.receivedAt} : {}),
        ...(location.site ? { site: location.site } : {}),
        ...(timing.shiftStart == null ? {} : { shiftStart: timing.shiftStart }),
        ...(timing.shiftEnd == null ? {} : { shiftEnd: timing.shiftEnd }),
        ...(timing.flexible ? { flexible: true } : {}),
        device: body.device, ...(body.deviceDetails ? {deviceDetails:body.deviceDetails} : {}) });
      const consentVersion = shiftGeofenceConsentVersion(person);
      if (kind === 'in' && location.siteId && consentVersion && timing.shiftStart != null && shiftGeofenceAvailable(companyId)) {
        next.shiftGeofenceArrivals = [...(next.shiftGeofenceArrivals ?? []).filter(entry =>
          entry.staffId !== employeeId && Date.parse(entry.time) > now - 2 * dayMilliseconds),
          {staffId:employeeId, siteId:location.siteId, time, shiftStart:timing.shiftStart, consentVersion}];
      } else if (kind === 'out' && next.shiftGeofenceArrivals?.some(entry => entry.staffId === employeeId)) {
        next.shiftGeofenceArrivals = next.shiftGeofenceArrivals.filter(entry => entry.staffId !== employeeId);
      }
      break;
    }
    case '/api/approval-chains': {
      const { type, steps } = body;
      demand(approvalRequestTypes(next).includes(type) && Array.isArray(steps) && steps.length > 0 &&
        new Set(steps).size === steps.length &&
        steps.every(step => step === directApprovalStep || eligibleApprovalRoles(next).includes(approvalRole(step)) || eligibleApprover(next.staff.find(person => person.id === step),next)),
      'Choose distinct approvers with request approval permission.');
      const previous = next.approvalChains?.[type];
      (next.approvalChains ??= {})[type] = steps;
      if (steps.length !== 1 || !(next.leaveTypes.includes(type) || type === 'Missed punch') ||
          (previous && previous[0] !== steps[0])) break;
      const restarted = new Set();
      for (const request of next.requests) {
        if (request.type !== type || requestStatus(request) !== 'Pending' || request.approvalSteps?.length <= 1 ||
            !request.approvalSteps) continue;
        const managerId = next.staff.find(person => person.id === request.staffId)?.managerId;
        const approver = steps[0] === directApprovalStep ? managerId : steps[0];
        if (request.approvalSteps[0] !== approver || !approvalStepMembers(next, request, approver).length) continue;
        request.approvalSteps = [approver];
        if (request.approvalIndex > 0) {
          request.supersededApprovalHistory = [...(request.supersededApprovalHistory ?? []),
            ...(request.approvalHistory ?? [])];
          request.approvalHistory = [];
          request.approvalIndex = 0;
          request.approvalStepStartedAt = new Date().toISOString();
          restarted.add(request.id);
        }
      }
      if (restarted.size && next.pendingApprovals) {
        const first = new Set();
        for (const job of next.pendingApprovals) if (restarted.has(job.id)) recordCorrectionReceipt(next, job, 'failed', 'تغيّر مسار الموافقة. افتح الطلب من جديد.');
        next.pendingApprovals = next.pendingApprovals.filter(job => !restarted.has(job.id)).map(job => {
          if (first.has(job.actor)) return job;
          first.add(job.actor);
          return job.runAt == null ? {...job,runAt:Date.now()+approvalQueueDelay} : job;
        });
      }
      break;
    }
    case '/api/requests': {
      const applicant=next.staff.find(person=>person.id===employeeId && person.status==='Active');
      demand(applicant, 'Employee not found.');
      const { type, date: start, end } = body;
      const note = string(body.note);
      const leave = next.leaveTypes.includes(type);
      demand(leave || type === 'Leave cancellation' || attendanceTypes.includes(type), 'Choose a request type.');
      const approvalType=requestDisplayType({type,excuseType:body.excuseType});
      demand(employeeRequestEnabled(next,applicant,approvalType),'This request type is disabled.');
      const correction = type === 'Missed punch' && body.correctionReason != null;
      // Older iOS builds submit shift changes without a note field.
      const legacyShiftForm = type === 'Shift change' && !Object.hasOwn(body,'note');
      demand(validDate(start) && note.length <= 1000 &&
        (leave || note || legacyShiftForm || (correction && body.correctionReason !== 'Other')),
        'Enter a valid date and a reason.');
      if(type==='Missed punch')demand(!reachedCorrectionMonthlyLimit(next,applicant,start),'You have reached the monthly limit for approved punch corrections.');
      if (type === 'Missed punch') {
        demand(!next.requests.some(item => item.staffId === employeeId && item.type === type &&
          item.date === start && requestStatus(item) === 'Pending'),
          'A punch correction is already awaiting approval for this date.');
      }
      demand(!(leave || type === 'Shift change') || (validDate(end) && end >= start), 'Enter an end date on or after the start date.');
      const maxDays = leave ? next.leaveSettings[type].maxDays : null;
      demand(!(maxDays > 0) || (Date.parse(end) - Date.parse(start)) / 86400000 + 1 <= maxDays,
        'The request exceeds the maximum number of days.');
      if (leave) validateLeaveOverlap(next, employeeId, start, end);
      if (type === 'Annual leave' || type === futureAnnualLeave) validateAnnualLeaveEntitlement(applicant, end, next);
      const details = type === 'Loan request' ? loanRequestTerms(body) : {};
      if (type === punchSiteChange) {
        const site = requestPunchSites(next).find(location=>location.id===body.punchSiteId);
        demand(site, 'Choose an available workplace location.');
        demand(start >= date() && effectivePeriodIds(next,applicant,start).length, 'Choose a scheduled work date from today onward.');
        Object.assign(details,{punchSiteId:site.id,punchSiteName:site.name});
      }
      if (type === 'Shift change') {
        demand((Date.parse(end) - Date.parse(start)) / dayMilliseconds < 366, 'Choose a date range of up to 366 days.');
        const period = periodOnDay(next.workPeriods.find(item => item.id === body.periodId), start);
        demand(period && periodAvailableFor(period,next.staff.find(p=>p.id===employeeId)), 'Choose an available period.');
        const second=body.secondPeriodId ? periodOnDay(next.workPeriods.find(item=>item.id===body.secondPeriodId), start) : null;
        demand(!body.secondPeriodId || (second && periodAvailableFor(second,next.staff.find(p=>p.id===employeeId))), 'Choose an available period.');
        demand(!second || (periodDurationMinutes(period)<480 && period.id!==second.id && !periodsOverlap(period,second)), 'Choose non-overlapping periods.');
        const selected=second?[period,second]:[period];
        let active=false;
        for(let day=start;day<=end;day=shiftDayBy(day,1))if(selected.some(period=>periodActiveOn(period,day))){active=true;break;}
        demand(active,'This period is not active on the selected weekday.');
        Object.assign(details, { periodId: period.id, periodIds:selected.map(p=>p.id), periodName: selected.map(p=>p.name).join(' + ') });
      }
      if (type === 'Leave cancellation') {
        const original = next.requests.find(item => item.id === body.leaveRequestId && item.staffId === employeeId &&
          item.status === 'Approved' && next.leaveTypes.includes(item.type));
        demand(original && start >= date() && start <= (original.end ?? original.date), 'Choose an approved leave and a valid return date.');
        demand(!next.requests.some(item => item.type === 'Leave cancellation' && item.leaveRequestId === original.id &&
          requestStatus(item) === 'Pending'), 'A cancellation request is already pending for this leave.');
        Object.assign(details, { leaveRequestId: original.id, originalDate: original.date, originalEnd: original.end ?? original.date });
      }
      if (correction) {
        demand(correctionReasons.includes(body.correctionReason) && start <= date(), 'Choose a valid date and correction reason.');
        const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
        const { proposedIn, proposedOut } = body;
        const validTimes = edit => edit && (edit.proposedIn || edit.proposedOut) &&
          [edit.proposedIn, edit.proposedOut].every(value => value == null || (typeof value === 'string' && time.test(value)));
        const ranges=correctionPeriods(next,applicant,start);
        const recorded = entry => entry?.time ?? null;
        Object.assign(details, {correctionReason:body.correctionReason});
        if(body.periodCorrections != null || ranges.length>1) {
          const edits=body.periodCorrections;
          demand(Array.isArray(edits) && edits.length>0 && edits.length<=2 && edits.every(validTimes) &&
            new Set(edits.map(edit=>edit.periodId)).size===edits.length, 'Choose at least one valid proposed time.');
          details.periodCorrections=edits.map(edit=>{
            const range=ranges.find(item=>item.period.id===edit.periodId && item.start===edit.shiftStart && item.end===edit.shiftEnd);
            demand(range,'The work schedule changed. Submit a new correction request.');
            const logs=periodPunches(next,applicant,range);
            return {periodId:range.period.id,periodName:range.period.name,shiftStart:range.start,shiftEnd:range.end,
              ...(edit.proposedIn ? {proposedIn:edit.proposedIn,originalIn:recorded(logs.find(p=>p.kind==='in'))} : {}),
              ...(edit.proposedOut ? {proposedOut:edit.proposedOut,originalOut:recorded(logs.findLast(p=>p.kind==='out'))} : {})};
          });
          applyPunchCorrection({ ...next, punches:[...next.punches] },applicant,{date:start,...details});
        } else {
          demand(validTimes({proposedIn,proposedOut}), 'Choose at least one valid proposed time.');
          Object.assign(details,{proposedIn,proposedOut});
        }
      }
      if (type === 'Attendance excuse') {
        if (body.excuseTime != null) {
          demand(typeof body.excuseTime === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(body.excuseTime), 'Choose a valid permission time.');
          details.excuseTime = body.excuseTime;
        }
        for (const [field, choices] of [['excuseType', excuseTypes], ['reason', excuseReasons]]) {
          if (body[field] == null) continue;
          demand(choices.includes(body[field]), 'Choose a valid permission type and reason.');
          details[field] = body[field];
        }
      }
      if (type !== 'Missed punch') {
        const requestEnd = (leave || type === 'Shift change') ? end : start;
        const distinguishingFields = ['periodId','secondPeriodId','punchSiteId','leaveRequestId','excuseType','reason','loanAmount','repaymentInstallments'];
        const duplicate = next.requests.some(request => request.staffId===employeeId && request.type===type &&
          request.date===start && (request.end??start)===requestEnd &&
          ['Pending','Approved'].includes(requestStatus(request)) &&
          distinguishingFields.every(field => (request[field]??null)===(details[field]??null)));
        demand(!duplicate, 'A matching request is already pending or approved for this date.');
      }
      if (body.attachment != null) {
        const { name, data } = body.attachment;
        demand(typeof name === 'string' && name.length <= 180 && !/[\u0000-\u001f/\\]/u.test(name) && /\.(svg|png|jpe?g|pdf|docx?|gif)$/i.test(name) &&
          typeof data === 'string' && data.length <= Math.ceil(attachmentMaxBytes / 3) * 4 && data.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(data) &&
          Buffer.from(data, 'base64').length <= attachmentMaxBytes, 'Choose a supported attachment up to 2 MB.');
        details.attachment = { name, data };
      }
      const skipDirectManager = !reviewer && autoApprovesOwnRequests(next,applicant);
      const approvalSteps = requestApprovalSteps(next, approvalType, employeeId, { skipDirectManager });
      const automatic = skipDirectManager && !approvalSteps;
      if (approvalSteps) Object.assign(details, { approvalSteps, approvalIndex: 0 });
      const submitted = { id: randomUUID(), staffId: employeeId, type, date: start, end: (leave || type === 'Shift change') ? end : start, note,
        status: 'Pending', submittedOn: date(), submittedAt: new Date().toISOString(), ...details,
        ...(reviewer ? { submittedByStaffId: reviewer.id } : {}) };
      next.requests.push(submitted);
      if(automatic){
        mutate(next,'/api/decision',{id:submitted.id,status:'Approved'},employeeId,systemApprovalActor);
        submitted.autoApproved=true;submitted.autoApprovalReason='administrator-without-direct-manager';
        submitted.approvalHistory=[{approverId:'system',status:'Approved',at:submitted.decidedAt}];
      }
      break;
    }
    case '/api/decision': {
      if(reviewer&&reviewer!==systemApprovalActor&&!reviewer.accountOwnerAction)authorizeRoleAction(next,reviewer,'/api/decision',body);
      const request = next.requests.find((item) => item.id === body.id);
      if (body.status === 'Cancelled') {
        const note = string(body.cancellationReason);
        demand(reviewer && reviewer !== systemApprovalActor && request?.status === 'Approved' &&
          next.leaveTypes.includes(request.type), 'This request cannot be updated.');
        demand(note && note.length <= 2000, 'Enter a cancellation reason up to 2000 characters.');
        const now = new Date().toISOString();
        const cancellation = {
          id: randomUUID(), staffId: request.staffId, type: 'Leave cancellation', status: 'Approved',
          leaveRequestId: request.id, date: request.date, originalDate: request.date,
          originalEnd: request.end ?? request.date, note, submittedOn: date(), submittedAt: now, decidedAt: now,
          approverId: reviewer.id,
          ...(body.clientCancellationId ? {clientCancellationId:body.clientCancellationId} : {}),
        };
        applyLeaveCancellation(request, cancellation, request.date);
        request.cancellationReason = note;
        next.requests.push(cancellation);
        break;
      }
      demand(request && requestStatus(request) === 'Pending' && ['Approved', 'Declined'].includes(body.status), 'This request cannot be updated.');
      demand(body.rejectionNote === undefined || (typeof body.rejectionNote === 'string' && body.rejectionNote.length <= 2000),
        'Enter notes up to 2000 characters.');
      if (body.status === 'Approved' && next.leaveTypes.includes(request.type)) {
        validateLeaveOverlap(next, request.staffId, request.date, request.end ?? request.date, request.id);
      }
      if (body.status === 'Approved' && (request.type === 'Annual leave' || request.type === futureAnnualLeave)) {
        validateAnnualLeaveEntitlement(next.staff.find(person => person.id === request.staffId), request.end ?? request.date, next);
      }
      if (request.approvalSteps) {
        demand((reviewer?.accountOwnerAction||eligibleApprover(reviewer,next)) && approvalStepMembers(next,request).includes(reviewer.id),
          'Only the current approver can decide this request.');
        request.approvalHistory ??= [];
        request.approvalHistory.push({ stepIndex:request.approvalIndex, approverId: reviewer.id, status: body.status, at: new Date().toISOString(),
          ...(reviewer.accountOwnerAction ? {accountOwnerAction:true} : {}) });
        if (body.status === 'Approved' && request.approvalIndex + 1 < request.approvalSteps.length) {
          request.approvalIndex++;
          request.approvalStepStartedAt = new Date().toISOString();
          break;
        }
      }
      if (body.status === 'Approved' && request.type === 'Missed punch') {
        const person=next.staff.find(item=>item.id===request.staffId && item.status==='Active');
        demand(person,'Employee is not active.');
        demand(!reachedCorrectionMonthlyLimit(next,person,request.date),'You have reached the monthly limit for approved punch corrections.');
        applyPunchCorrection(next,person,request);
        for (const previous of next.requests) {
          if (previous.id === request.id || previous.staffId !== request.staffId ||
              previous.type !== request.type || previous.date !== request.date || previous.status !== 'Approved') continue;
          previous.status = 'Cancelled';
          previous.supersededBy = request.id;
          previous.supersededAt = new Date().toISOString();
        }
      }
      if (body.status === 'Approved' && request.type === 'Leave cancellation') {
        const original = next.requests.find(item => item.id === request.leaveRequestId && item.staffId === request.staffId && item.status === 'Approved');
        demand(original && request.date >= request.submittedOn && request.date <= (original.end ?? original.date),
          'Choose an approved leave and a valid return date.');
        applyLeaveCancellation(original, request, request.date < original.date ? original.date : request.date);
      }
      if (body.status === 'Approved' && request.type === punchSiteChange) {
        const person = next.staff.find(item=>item.id===request.staffId && item.status==='Active');
        demand(request.punchSiteId==='anywhere' || schedulePunchSites(next).some(({site})=>site.id===request.punchSiteId), 'Choose an available workplace location.');
        const periodIds = person ? effectivePeriodIds(next,person,request.date) : [];
        demand(request.date >= date() && periodIds.length, 'Choose a scheduled work date from today onward.');
        const existing = next.workAssignments.filter(item=>item.staffId===person.id && item.date===request.date);
        next.workAssignments = next.workAssignments.filter(item=>item.staffId!==person.id || item.date!==request.date);
        for (const periodId of periodIds) {
          const assignment = existing.find(item=>item.periodId===periodId);
          const anywhere=request.punchSiteId==='anywhere';
          const updated={...assignment,staffId:person.id,date:request.date,periodId,punchAnywhere:anywhere};
          if (anywhere) delete updated.punchSiteId;
          else updated.punchSiteId=request.punchSiteId;
          next.workAssignments.push(updated);
        }
      }
      if (body.status === 'Approved' && request.type === 'Shift change') {
        const person = next.staff.find(item => item.id === request.staffId && item.status === 'Active');
        const selectedIds=request.periodIds??[request.periodId];
        const periods=selectedIds.map(id=>next.workPeriods.find(item=>item.id===id));
        demand(person && periods.length>=1 && periods.length<=2 && periods.every(p=>p && periodAvailableFor(p,person)), 'Choose an available period.');
        demand(periods.length===1 || (periodDurationMinutes(periods[0])<480 && periods[0].id!==periods[1].id && !periodsOverlap(periods[0],periods[1])), 'Choose non-overlapping periods.');
        const end = request.end ?? request.date;
        demand(validDate(end) && end >= request.date && (Date.parse(end) - Date.parse(request.date)) / dayMilliseconds < 366,
          'Choose a date range of up to 366 days.');
        const days = [];
        for (let day = request.date; day <= end; day = shiftDayBy(day, 1)) days.push(day);
        const activePeriods = day => periods.map(period => periodOnDay(period, day)).filter(period => periodActiveOn(period, day));
        demand(days.some(day=>activePeriods(day).length),'This period is not active on the selected weekday.');
        for(const day of days){const active=activePeriods(day);if(active.length)reassignShiftPunches(next,person,[day],active,request.id);}
        next.workAssignments = next.workAssignments.filter(item => item.staffId !== person.id || item.date < request.date || item.date > end);
        for (let day = request.date; day <= end; day = shiftDayBy(day, 1)) {
          const active=activePeriods(day);
          next.workAssignments.push(...(active.length?active.map(period=>({staffId:person.id,date:day,periodId:period.id})):[{staffId:person.id,date:day,periodId:null}]));
        }
        for (let day = request.date; day <= end; day = shiftDayBy(day, 1)) validateWorkOverlap(next, person, day);
        const approvedStarts = new Set(days.flatMap(day => effectiveRanges(next, person, day).map(range => range.start)));
        const attempts = (next.rejectedPunchAttempts ?? []).filter(attempt =>
          attempt.staffId === person.id && attempt.awaitingShiftReview && !attempt.shiftChangeRequestId)
          .sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
        for (const attempt of attempts) {
          const time = Date.parse(attempt.time);
          if (attempt.date < shiftDayBy(request.date, -1) || attempt.date > shiftDayBy(end, 1)) continue;
          const windows = employeePunchWindows(next, person, attempt.date).filter(shift => approvedStarts.has(shift.start));
          const shift = windows.find(window => {
            const start = attempt.kind === 'in' ? window.arrivalStart : window.departureStart;
            const finish = attempt.kind === 'in' ? window.arrivalEnd : window.departureEnd;
            return time >= start && time <= finish;
          });
          if (!shift) continue;
          const existing = next.punches.filter(punch => punch.staffId === person.id && punch.shiftStart === shift.start);
          const nearest = existing.reduce((latest, punch) => Date.parse(punch.time) <= time &&
            (!latest || Date.parse(punch.time) > Date.parse(latest.time)) ? punch : latest, null);
          if (shift.flexible ? nearest?.kind === attempt.kind : existing.some(punch => punch.kind === attempt.kind)) continue;
          const {staffId, kind, date, site, device, deviceDetails} = attempt;
          next.punches.push({staffId, kind, date, time: attempt.time, site, device, deviceDetails,
            shiftStart: shift.start, shiftEnd: shift.end, flexible: shift.flexible});
          attempt.shiftChangeRequestId = request.id;
        }
      }
      request.status = body.status;
      if (body.status === 'Declined') request.rejectionNote = string(body.rejectionNote);
      if (reviewer) request.decidedBy = reviewer.id;
      request.decidedAt = new Date().toISOString();
      scheduleApprovedLoan(next,request,date());
      break;
    }
    default: throw new Error('Unknown action.');
  }
}

const punchScheduleDay = (today, shiftStart) =>
  Number.isFinite(shiftStart) ? new Date(shiftStart + 10800000).toISOString().slice(0, 10) : today;

function punchLocations(workspace, employeeId, day = date()) {
  const person = workspace.staff.find(item => item.id === employeeId);
  if (!person) return [];
  const override = scheduledPunchSiteId(workspace, person, day);
  if (!override && !allowsCompanyLocation(person)) return [];
  return schedulePunchSites(workspace)
    .filter(({branch,site}) => override ? site.id === override : assignedToPunchLocation(branch, site, person))
    .map(({site}) => site);
}
function verifyPunchLocation(workspace, employeeId, latitude, longitude, accuracy, day) {
  const locations = punchLocations(workspace, employeeId, day);
  if (!locations.length) return {error:'Ask your employer to set a workplace location first.'};
  if (!coordinate(latitude, 90) || !coordinate(longitude, 180) || !Number.isFinite(accuracy) || accuracy < 0)
    return {error:'Your phone did not return a valid location.'};
  const nearby = locations.map(site => ({site, metres: distance(latitude, longitude, site)}))
    .filter(({site, metres}) => metres <= site.radius).sort((a, b) => a.metres - b.metres);
  if (!nearby.length) return {error:'You are outside the approved workplace area.'};
  const match = nearby.find(({site, metres}) => metres + accuracy <= site.radius);
  return match ? {site:match.site.name, siteId:match.site.id} :
    {error:'Location accuracy is too low. Move closer to the workplace centre and try again.'};
}

function shiftGeofenceConsentVersion(person) {
  return person?.shiftGeofenceEnabled === true && typeof person.shiftGeofenceConsentVersion === 'string'
    ? person.shiftGeofenceConsentVersion : null;
}

function shiftGeofenceManager(workspace, person) {
  const manager = workspace.staff.find(item => item.id === person.managerId);
  return eligibleDirectManager(workspace,manager,person.branchId,person.id) && canReviewTeam(manager,workspace)
    ? manager : null;
}

function currentShiftGeofence(workspace, employee, companyId, sessionHash, now, today, openPunch, windows) {
  const disabled = {enabled:false, geofence:null};
  const consentVersion = shiftGeofenceConsentVersion(employee);
  if (!sessionHash || !shiftGeofenceAvailable(companyId) || !consentVersion) return disabled;
  const enabled = {enabled:true, consentVersion, geofence:null};
  if (employee.attendanceExempt || !shiftGeofenceManager(workspace,employee)) return enabled;
  const day = punchScheduleDay(today,openPunch?.shiftStart);
  if (allowsScheduledPunchAnywhere(workspace,employee,day)) return enabled;
  if (!openPunch || openPunch.shiftStart == null) return enabled;
  const startsAt = Date.parse(openPunch.time);
  const window = windows.find(item => item.start === openPunch.shiftStart);
  const endsAt = window?.end;
  if (!Number.isFinite(endsAt) || now >= endsAt || now < startsAt) return enabled;
  const arrival = (workspace.shiftGeofenceArrivals ?? []).find(item => item.staffId === employee.id &&
    item.time === openPunch.time && item.shiftStart === openPunch.shiftStart && item.consentVersion === consentVersion);
  if (!arrival) return enabled;
  const site = punchLocations(workspace,employee.id,day).find(item => item.id === arrival.siteId);
  if (!site || !Number.isFinite(site.radius)) return enabled;
  const {latitude,longitude,radius} = site;
  const shiftKey = hash(JSON.stringify([employee.id,openPunch.time,openPunch.shiftStart]));
  const id = hash(JSON.stringify([companyId,sessionHash,consentVersion,shiftKey,site.id,latitude,longitude,radius,endsAt]));
  return {enabled:true, consentVersion, geofence:{id,latitude,longitude,radius,endsAt,employeeId:employee.id,workspaceId:companyId},
    shiftKey, startsAt, site, arrival};
}

const geofenceAlertRetention = 7 * dayMilliseconds;
function visibleShiftGeofenceAlerts(workspace, viewer, now) {
  if (!viewer) return [];
  return (workspace.shiftGeofenceAlerts ?? []).filter(alert => alert.managerId === viewer.id &&
    alert.observedAt >= now - geofenceAlertRetention).flatMap(alert => {
    const employee = workspace.staff.find(item => item.id === alert.staffId && item.status === 'Active');
    if (!employee || shiftGeofenceManager(workspace,employee)?.id !== viewer.id) return [];
    const {id,bodyAr,bodyEn,observedAt} = alert;
    return [{id,bodyAr,bodyEn,createdAt:new Date(observedAt).toISOString()}];
  });
}

async function persist(next) {
  assertRuntimeWrite();
  if (storage) {
    await storage.write({ state: next, partners, profile: platformProfile, demoCompanyStatus });
  } else {
    writeFileSync(tempFile, JSON.stringify(next, null, 2));
    renameSync(tempFile, dataFile);
  }
  state = next;
}
const secret = () => randomBytes(32).toString('hex');
const hash = value => digest(value).toString('hex');
const browserKey = req => req.headers.cookie?.match(/(?:^|;\s*)dawamkom_employee=([a-f0-9]{64})(?:;|$)/)?.[1];
const employeeCookie = (value, prefix) => `dawamkom_employee=${value}; Path=${prefix}/; HttpOnly; SameSite=Strict; Max-Age=31536000${host === '127.0.0.1' ? '' : '; Secure'}`;
const employeeSessionKey = req => req.headers.cookie?.match(/(?:^|;\s*)dawamkom_employee_session=([a-f0-9]{64})(?:;|$)/)?.[1];
const signedInSessionAge = 400 * 86400;
const employeeSessionCookie = (value, prefix, age = 0) =>
  `dawamkom_employee_session=${value}; Path=${prefix}/; HttpOnly; SameSite=Strict; Max-Age=${age}${hostedDemo ? '; Secure' : ''}`;
function addManagerSession(account, sessionHash, age, replace) {
  account.managerSessions = [...(account.managerSessions ?? []).filter(key => key !== replace), sessionHash].slice(-20);
  account.managerSessionExpirations = Object.fromEntries(account.managerSessions.flatMap(key => {
    const expires = key === sessionHash ? Date.now() + age * 1000 : account.managerSessionExpirations?.[key];
    return expires ? [[key, expires]] : [];
  }));
}
const isGeneralManager = person => ['مدير عام', 'general manager'].includes(string(person.jobTitle).toLowerCase());
const isGeneralManagerRole = role => ['مدير عام', 'المدير العام', 'general manager'].includes(string(role).toLowerCase());
function hasOwnerGeneralManager(partner) {
  const email = string(partner?.email).toLowerCase();
  return Boolean(email && partner.workspace.staff.some(person => person.status === 'Active' &&
    string(person.email).toLowerCase() === email && isGeneralManagerRole(person.jobTitle)));
}
const salaryFields = ['salary', 'allowances', 'otherAllowances', 'gosiBase', 'gosiScheme', 'gosiSaned', 'iban', 'bankPayment'];
const canReviewTeam = (person,workspace) => workspace?hasRolePermission(workspace,person,'requests'):person.role==='Manager'||isGeneralManager(person);
function deviceRequestInbox(workspace, approver, includeAll = false, includeHistory = true) {
  const permits = id => includeAll || Boolean(approver && id === approver.id);
  const deviceRequests = workspace.staff.flatMap(person => {
    if (person.status !== 'Active' || !person.account?.pendingBrowser ||
      (!includeAll && person.branchId && !managesBranch(approver, person.branchId))) return [];
    const members=browserApprovalMembers(workspace,person);
    if(!includeAll&&!members.includes(approver?.id))return [];
    const manager=workspace.staff.find(p=>p.id===members[0]);
    return [{ staffId: person.id, requestId: person.account.requestedAt, name: person.nameAr || person.name,
      submittedOn: person.account.requestedOn, approverId: manager?.id, approverIds:members, approvalIndex:person.account.pendingApprovalIndex??0, approvalCount:person.account.pendingApprovalSteps?.length??1 }];
  });
  const deviceHistory = !includeHistory ? [] : (workspace.browserRequestHistory ?? []).filter(item => permits(item.approverId) &&
    (includeAll || workspace.staff.some(person =>
      person.id === item.staffId && managesBranch(approver, person.branchId))));
  return { deviceRequests, deviceHistory };
}
const staffInManagerScope = (person,manager) => person.id===manager.id || managesBranch(manager,person.branchId);
function branchWorkspace(workspace, manager) {
  const canViewSalary = hasRolePermission(workspace,manager,'staffSalary');
  const canViewPayroll = hasRolePermission(workspace,manager,'payrollView');
  const canManagePayrollNotices = canConfigurePayrollNotices(workspace, manager);
  const canViewTerminationDetails = hasRolePermission(workspace,manager,'staffRemove');
  const staff = workspace.staff.filter(person => staffInManagerScope(person,manager)).map(person => {
      if (canViewSalary && (canViewTerminationDetails || !person.termination)) return person;
      const visible = {...person};
      if (!canViewSalary) for (const field of salaryFields) delete visible[field];
      if (person.termination && !canViewTerminationDetails) visible.termination = { date: person.termination.date };
      else if (person.termination && !canViewSalary) {
        const {award,settlement,...termination}=person.termination;
        visible.termination=termination;
      }
      return visible;
    });
  const ids = new Set(staff.map(person => person.id));
  return { ...workspace, staff,
    staffDrafts:(workspace.staffDrafts??[]).filter(person=>managesBranch(manager,person.branchId)),
    followUpAssigneeChoices:workspace.staff.filter(person=>person.status==='Active'&&hasRolePermission(workspace,person,'tasks')&&roleBranches(person).some(id=>managesBranch(manager,id))).map(person=>({id:person.id,name:person.name,nameAr:person.nameAr,nameEn:person.nameEn,role:person.role,status:person.status,branchId:managesBranch(manager,person.branchId)?person.branchId:null,roleBranchIds:{[person.role]:roleBranches(person).filter(id=>managesBranch(manager,id))}})), directManagerChoices:workspace.staff.filter(person=>person.status==='Active'&&isAdministrator(person,workspace)&&roleBranches(person).some(id=>managesBranch(manager,id))).map(({id,name,nameAr,nameEn,role,roleBranchIds,branchId,status})=>({id,name,nameAr,nameEn,role,status,branchId:managesBranch(manager,branchId)?branchId:null,roleBranchIds:{[role]:roleBranches({role,roleBranchIds,branchId}).filter(id=>managesBranch(manager,id))}})), followUpDocuments:(workspace.documents??[]).filter(d=>documentAlerts(workspace,date(),manager).some(a=>a.id===d.id)||(workspace.followUpAssignments??[]).some(r=>r.snapshot?.kind==='document'&&r.snapshot?.sourceId===d.id&&r.assigneeId===manager.id)).map(({id,name,expiresOn,reminderOn,expiryConfirmedAt})=>({id,name,expiresOn,reminderOn,expiryConfirmedAt})), followUpAssignments:(workspace.followUpAssignments??[]).filter(record=>followUpItems(workspace,date(),manager).some(item=>item.id===record.itemId)).map(record=>record.snapshot?.kind==='document'&&record.assigneeId!==manager.id?{...record,comments:[],events:[],history:[]}:record), notificationDisplayByUser: undefined,
    notificationPreferences: effectiveNotificationPreferences(workspace,manager.branchId), branchNotificationPreferences: undefined,
    notificationSettings: { ...effectiveNotificationSettings(workspace,manager.branchId), display: workspace.notificationDisplayByUser?.[manager.id] ?? workspace.notificationSettings?.display },
    branchNotificationSettings: undefined, encouragementSettings: encouragementSettings(workspace, manager.branchId),
    branchEncouragementSettings: undefined, setupGuide: undefined,
    officialHolidaySettings: holidaySettings(workspace,manager.branchId), branchOfficialHolidaySettings: undefined,
    attendanceReportSettings:workspace.branchAttendanceReportSettings?.[manager.branchId]??workspace.attendanceReportSettings,branchAttendanceReportSettings:undefined,
    followUpMailSettings:followUpMailSettings(workspace,manager.branchId),branchFollowUpMailSettings:undefined,
    employmentMailSettings:{enabled:workspace.employmentMailSettings?.enabled===true},
    correctionMonthlyLimit:correctionMonthlyLimit(workspace,manager.branchId), branchCorrectionMonthlyLimits:undefined,
    requestContracts:Object.fromEntries(employeeRequestTypes(workspace).map(type=>[type,requestContractTypes(workspace,type,manager.branchId)])), branchRequestContracts:undefined,
    requestPreferences: effectiveRequestPreferences(workspace,manager.branchId), branchRequestPreferences: undefined,
    loanSchedules: (workspace.loanSchedules??[]).filter(schedule=>ids.has(schedule.staffId)),
    canViewStaffSalary: canViewSalary,
    canManagePayrollNotices,
    payrollNotificationSettings:canManagePayrollNotices ? workspace.payrollNotificationSettings : {enabled:workspace.payrollNotificationSettings?.enabled===true},
    canViewPayroll,
    canEditPayroll: hasRolePermission(workspace,manager,'payrollEdit'),
    payrollRuns: canViewPayroll ? (workspace.payrollRuns ?? []).map(run => ({ ...run, bank: run.banks?.[manager.branchId] ?? run.bank, banks: undefined, employmentSupport: Object.fromEntries(Object.entries(run.employmentSupport ?? {}).filter(([branchId]) => managesBranch(manager, branchId)).map(([branchId, invoice]) => [branchId, { ...invoice, rows: invoice.rows.filter(row => ids.has(row.staffId)) }])), canApprove: run.status === 'Draft' && canApprovePayrollRun(workspace, run, manager), entries: run.entries.filter(entry => ids.has(entry.staffId)) })) : [],
    locations: workspace.locations.filter(site => managesBranch(manager, site.id)),
    workPeriods: workspace.workPeriods.filter(period=>!Array.isArray(period.branchIds) || period.branchIds.some(id=>managesBranch(manager,id))),
    requests: workspace.requests.filter(request => ids.has(request.staffId)),
    punches: workspace.punches.filter(punch => ids.has(punch.staffId)),
    workAssignments: workspace.workAssignments.filter(entry => ids.has(entry.staffId)),
    browserRequestHistory: (workspace.browserRequestHistory ?? []).filter(entry => ids.has(entry.staffId)),
    issuedReports: (workspace.issuedReports ?? []).filter(report => canViewPayroll || report.type !== 'payroll').filter(report => report.branchIds?.length
      ? report.branchIds.every(branchId => managesBranch(manager, branchId))
      : managesBranch(manager, report.branchId)),
    documents: hasDocumentWalletAccess(workspace,manager) ? workspace.documents??[] : [],
  };
}
function authorizeBranchAction(workspace, manager, path, body) {
  if (['/api/staff/roles/create','/api/job-titles'].includes(path)) {
    demand(canDistributePermissions(workspace,manager), 'Only the account administrator or a permission administrator can create roles and job titles.');
    return;
  }
  if (path === '/api/payroll-notification-settings') {
    demand(canConfigurePayrollNotices(workspace, manager), 'Payroll notification settings require permission for all company branches.');
    return;
  }
  if (path === '/api/payroll') demand(hasRolePermission(workspace,manager,'payrollView'), 'This action is not allowed by your role permissions.');
  if (!hasRolePermission(workspace,manager,'staffSalary')) {
    if (['/api/staff', '/api/staff/update'].includes(path)) demand(!salaryFields.some(field => Object.hasOwn(body,field)),
      'This action is not allowed by your role permissions.');
  }
  if(path==='/api/follow-up/create'){demand(managesBranch(manager,body.branchId),'This action is outside your branch permissions.');return;}
  if(path==='/api/follow-up/delete')return;
  if(path==='/api/follow-up/receive'){authorizeRoleAction(workspace,manager,path,body);return;}
  authorizeRoleAction(workspace,manager,path,body);
  if(path==='/api/staff/assign-direct-manager'){
    const scope=new Set(workspace.staff.filter(person=>managesBranch(manager,person.branchId)).map(person=>person.id));
    demand(Array.isArray(body.staffIds)&&body.staffIds.every(id=>scope.has(id)),'This action is outside your branch permissions.');
    return;
  }
  if(path.startsWith('/api/documents'))return;
  if(path==='/api/approval-chains')return;
  if(path==='/api/follow-up/assign-bulk'){
    const visible=new Set(followUpItems(workspace,date(),manager).map(i=>i.id));
    demand(Array.isArray(body.items)&&body.items.length>0&&body.items.every(i=>i&&visible.has(i.itemId)),'This action is outside your branch permissions.');return;
  }
  if(path==='/api/role-permissions'&&canDistributePermissions(workspace,manager))return;
  if(path==='/api/locations/branch'){demand(managesBranch(manager,body.id),'This action is outside your branch permissions.');return;}
  if(path==='/api/organization/branch'){demand(canDistributePermissions(workspace,manager)&&managesBranch(manager,body.id),'Permission distribution access is required for this branch.');return;}
  if(['/api/follow-up/assign','/api/follow-up/update'].includes(path)){demand(followUpItems(workspace,date(),manager).some(item=>item.id===body.itemId),'This action is outside your branch permissions.');return;}
  const permitted = new Set(branchWorkspace(workspace, manager).staff.map(person => person.id));
  const branchId = body.branchId || manager.branchId || roleBranches(manager)[0];
  const error = 'This action is outside your branch permissions.';
  if (path === '/api/attendance-methods' && body.changes !== undefined) {
    demand(Array.isArray(body.changes) && body.changes.every(change => change && permitted.has(change.staffId)), error);
    return;
  }
  if (path==='/api/work-periods/branch') {
    const period=workspace.workPeriods.find(p=>p.id===body.id);
    demand(managesBranch(manager,body.branchId) && period && (!Array.isArray(period.branchIds) || period.branchIds.some(id=>managesBranch(manager,id))),error);
    return;
  }
  if (['/api/work-periods','/api/work-periods/duplicate','/api/work-periods/remove'].includes(path)) {
    const branches=roleBranches(manager).filter(id=>workspace.locations.some(site=>site.id===id));
    demand(branches.length>0,error);
    const previous=body.id && workspace.workPeriods.find(period=>period.id===body.id);
    if (body.id) demand(previous && (!Array.isArray(previous.branchIds) || previous.branchIds.every(id=>branches.includes(id))),error);
    if (body.branchIds!==undefined) demand(Array.isArray(body.branchIds) && body.branchIds.length>0 && body.branchIds.every(id=>branches.includes(id)),error);
    if (!body.id || path==='/api/work-periods/duplicate') body.branchIds ??= branches;
    return;
  }
  if (path === '/api/notification-settings' && body.key === 'display') return;
  if (path === '/api/notification-preferences') {
    demand(manager.branchId && ['attendance','documents'].includes(body.key),error);
    return;
  }
  if (path === '/api/notification-settings') {
    demand(manager.branchId && ['attendance','documents'].includes(body.key),error);
    if(body.key==='documents' && body.recipients!==null)
      demand(Array.isArray(body.recipients)&&body.recipients.every(id=>eligibleDirectManager(workspace,workspace.staff.find(p=>p.id===id),manager.branchId)),error);
    return;
  }
  const staffActions = ['/api/staff/update', '/api/staff/enrich', '/api/staff/remove', '/api/staff/activation-link', '/api/staff/recovery-link', '/api/staff/password', '/api/leave-balances/adjust',
    '/api/work-assignments', '/api/work-assignments/location', '/api/attendance-methods'];
  if (['/api/payroll','/api/request-preferences','/api/official-holidays','/api/attendance-report-settings','/api/follow-up-mail-settings'].includes(path)) { demand(manager.branchId, error); return; }
  if (path === '/api/encouragement-settings') { demand(manager.branchId, error); return; }
  if (path === '/api/work-assignments' && body.batch !== undefined) {
    demand(Array.isArray(body.batch) && body.batch.length > 0 && body.batch.length <= 3500, error);
    for (const entry of body.batch) { demand(entry && !Object.hasOwn(entry,'batch'),error); authorizeBranchAction(workspace,manager,path,entry); }
    return;
  }
  if (staffActions.includes(path)) {
    demand(permitted.has(body.staffId), error);
    if (path==='/api/staff/remove' && body.settlement!==undefined) demand(hasRolePermission(workspace,manager,'staffSalary'),error);
    if (path === '/api/work-assignments' && (Object.hasOwn(body,'punchSiteId') || Object.hasOwn(body,'punchAnywhere')))
      demand(hasRolePermission(workspace,manager,'attendanceLocations'),error);
    if ((path === '/api/work-assignments' || path === '/api/work-assignments/location') && body.punchSiteId)
      demand(schedulePunchSites(workspace).some(({branch,site}) => site.id === body.punchSiteId && managesBranch(manager,branch.id)),error);
    if (Object.hasOwn(body, 'branchId')) demand(managesBranch(manager, body.branchId), error);
    if (body.managerId) demand(eligibleDirectManager(workspace,workspace.staff.find(p=>p.id===body.managerId),body.branchId??workspace.staff.find(p=>p.id===body.staffId)?.branchId,body.staffId),error);
    return;
  }
  if (path === '/api/staff') {
    demand(managesBranch(manager, branchId), error);
    body.branchId = branchId;
    if (body.managerId) demand(eligibleDirectManager(workspace,workspace.staff.find(p=>p.id===body.managerId),branchId),error);
    return;
  }
  if (path === '/api/decision') {
    demand(permitted.has(workspace.requests.find(request => request.id === body.id)?.staffId), error);
    return;
  }
  if (path === '/api/issued-reports') {
    demand(manager.branchId, error);
    return;
  }
  if (path === '/api/locations' || path === '/api/locations/remove-geofence') {
    demand(managesBranch(manager, body.id), error);
    if (body.staffIds !== undefined) {
      demand(hasRolePermission(workspace,manager,'attendanceLocations') && Array.isArray(body.staffIds) &&
        body.staffIds.every(id=>permitted.has(id)) && (workspace.locations.find(site=>site.id===body.id)?.staffIds??[]).every(id=>permitted.has(id)),error);
    }
    return;
  }
  throw new Error(error);
}
const isDirectReport = (person, manager) => person && person.status === 'Active' &&
  person.id !== manager.id && person.managerId === manager.id;
const canUseMultipleDevices = (workspace,person) => hasRolePermission(workspace,person,'anyBrowser');
function signedInEmployee(workspace, browser, sessionHash) {
  const now = Date.now();
  return workspace.staff.find(person => person.status === 'Active' && person.account && (
    (canUseMultipleDevices(workspace,person) && sessionHash && person.account.managerSessions?.includes(sessionHash) &&
      (person.account.managerSessionExpirations?.[sessionHash] ?? Infinity) > now) ||
    (browser && person.account.browser === browser &&
      (person.account.sessionHash === undefined || (sessionHash && person.account.sessionHash === sessionHash &&
        (person.account.employeeSessionExpires ?? Infinity) > now)))
  ));
}
function deviceLabel(req) {
  const agent = req.headers['user-agent'] ?? '';
  const platform = ['iPhone', 'iPad', 'Android', 'Windows', 'Macintosh', 'Linux'].find(name => agent.includes(name));
  const browser = [['Edg', 'Edge'], ['Firefox', 'Firefox'], ['Chrome', 'Chrome'], ['Safari', 'Safari']]
    .find(([token]) => agent.includes(token))?.[1];
  return [platform, browser].filter(Boolean).join(' · ') || 'Unknown device';
}
function punchDeviceDetails(req) {
  const agent = String(req.headers['user-agent'] ?? '').slice(0,1000);
  const ios = agent.match(/(?:CPU (?:iPhone )?OS|iPhone OS) ([\d_]+)/);
  const android = agent.match(/Android ([\d.]+)/);
  const windows = agent.match(/Windows NT ([\d.]+)/);
  const mac = agent.match(/Mac OS X ([\d_]+)/);
  const model = agent.includes('iPhone') ? 'Apple iPhone' : agent.includes('iPad') ? 'Apple iPad' : deviceLabel(req);
  const os = ios ? 'iOS '+ios[1].replaceAll('_','.') : android ? 'Android '+android[1] :
    windows ? 'Windows NT '+windows[1] : mac ? 'macOS '+mac[1].replaceAll('_','.') : null;
  return {model, ...(os ? {os} : {})};
}
const publicState = workspace => ({
  ...workspace,
  recruitment: undefined,
  teamBoards: undefined,
  teamBoardTemplates: undefined,
  personalWorkspaceTasks: undefined,
  walletAccounts: undefined,
  documentShares: undefined,
  pendingApprovals: undefined,
  approvalQueueFailures: undefined,
  managerApprovalOutcomes: undefined,
  managerDecisionReceipts: undefined,
  correctionReceipts: undefined,
  rejectedPunchAttempts: undefined,
  punchAttempts: undefined,
  shiftGeofenceArrivals: undefined,
  shiftGeofenceAlerts: undefined,
  shiftGeofenceInterruptions: undefined,
  officialHolidayCalendar:holidayCalendarSnapshot(Number(date().slice(0,4))),
  payrollRuns: publicPayrollRuns(workspace.payrollRuns),
  followUpAssignments:publicFollowUpRecords(workspace.followUpAssignments),
  recurringFollowUps:undefined,
  documents: (workspace.documents ?? []).map(({ data, ...document }) => document),
  documentAiProvider,
  issuedReports: (workspace.issuedReports ?? []).map(({ rows, exportReceipt, ...report }) => report),
  requests: workspace.requests.map(item=>requestSummary(item,workspace)),
  staffDrafts:(workspace.staffDrafts??[]).map(({id,name,nameAr,nameEn,email,phone,gender,nationality,branchId,jobTitle,contractType})=>
    ({id,name,nameAr,nameEn,email,phone,gender,nationality,branchId,jobTitle,contractType,status:'Incomplete profile'})),
  staff: workspace.staff.map(({ account, leaveBalanceAdjustments, leaveSettlement, recruitmentCandidateId,
    shiftGeofenceEnabled, shiftGeofenceConsentVersion, ...person }) => ({
    ...person, approvedDevice: canUseMultipleDevices(workspace,person) ? null : account?.browserDevice ?? null,
    leaveBalanceAdjustments: leaveBalanceAdjustments?.map(({at, days}) => ({at, days})),
    leaveSettlement: leaveSettlement && {id:leaveSettlement.id, date:leaveSettlement.date, balance:leaveSettlement.balance},
    canCopyActivation: person.status === 'Pending activation' && Boolean(account),
    activationLinkExpiresAt: person.status === 'Pending activation' ? account?.activationExpires ?? null : null,
    activationEmailSent: person.status === 'Pending activation' && activationEmailSent(account,person.email),
  })),
  today: date(),
});
const managerStateViews = ['home','requests','staff','attendance','documents','payroll','recruitment','account'];
function managerWorkspaceView(workspace, view, viewer, owner, payrollMonth) {
  if (view === 'home' || view === 'requests' || view === 'account' || view === 'recruitment') {
    const {requests, punches, workAssignments, documents, payrollRuns, issuedReports, browserRequestHistory,
      followUpAssignments, followUpDocuments, loanSchedules, staffDrafts, ...base} = workspace;
    const today = date(), yesterday = shiftDayBy(today, -1), tomorrow = shiftDayBy(today, 1);
    const earliestReviewDay=shiftDayBy(today,-31), earliestShift=Date.parse(earliestReviewDay+'T00:00:00+03:00');
    const staff = workspace.staff.map(({id, name, nameAr, nameEn, role, roleBranchIds, status, branchId, managerId,
      jobTitle, contractType, periodIds, periodId, joinDate, attendanceExempt, restDays, account}) =>
      ({id, name, nameAr, nameEn, role, roleBranchIds, status, branchId, managerId, jobTitle, contractType,
        periodIds, periodId, joinDate, attendanceExempt, restDays, account}));
    return {...base, staff, requests: view === 'home' ? requests.filter(item => requestStatus(item) === 'Pending' ||
      item.status==='Approved' && item.date<=today && (item.end??item.date)>=yesterday) : [],
      punches: view === 'home' ? punches.filter(item => item.date >= yesterday && item.date <= today) : [],
      workAssignments: view === 'home' ? workAssignments.filter(item => item.date >= yesterday && item.date <= tomorrow) : [],
      managerHomeReview: view === 'home' ? homeReviewGroups({...workspace,today,punches:punches.filter(punch=>
        punch.date>=earliestReviewDay || punch.shiftStart>=earliestShift)}, {viewer, owner}).map(group=>({...group,
        items:group.items.map(({id,staffId,name,nameEn,href,status,date,first,last,type,expiresOn,dueOn,fields})=>
          ({id,staffId,name,nameEn,href,status,date,first,last,type,expiresOn,dueOn,fields}))})) : undefined};
  }
  if (view === 'attendance') return {...workspace, payrollRuns: [], documents: [], issuedReports: [], browserRequestHistory: undefined};
  if (view === 'staff') return {...workspace, payrollRuns: [], documents: [], issuedReports: [], browserRequestHistory: undefined,
    requests: [], punches: []};
  if (view === 'documents') return {...workspace, payrollRuns: [], issuedReports: [], browserRequestHistory: undefined, punches: [], requests: [], workAssignments: []};
  if (view === 'payroll') {
    const runs = workspace.payrollRuns ?? [];
    const draft = payrollMonth && runs.some(run=>run.month===payrollMonth && run.status!=='Approved');
    return {...workspace, documents:[],browserRequestHistory:undefined, issuedReports:[],
      requests:draft ? workspace.requests : [],punches:draft ? workspace.punches : [],
      workAssignments:draft ? workspace.workAssignments : [],
      payrollRuns:runs.map(run=>run.month===payrollMonth ? run : {
        id:run.id,month:run.month,status:run.status,approvedAt:run.approvedAt,approvedBy:run.approvedBy,
        deductionDate:run.deductionDate,entries:[],managerListNet:payrollMoney(run.entries.reduce((sum,entry)=>sum+payrollTotals(entry).net,0)),
      })};
  }
  return workspace;
}
const invalidInvitation = 'رابط التفعيل غير صالح أو منتهي.';
function invitedEmployee(workspace, token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return;
  const tokenHash = hash(token);
  return workspace.staff.find(person => person.status === 'Pending activation' &&
    person.account?.activationHash === tokenHash && person.account.activationExpires > Date.now());
}

async function deliverInvitation({ email, name, introduction, url, employee=false }) {
  if (!runtime.delivery) return {delivery:'manual',url};
  const message={to:email,...invitationEmail({name,introduction,url,employee})};
  const sender = process.env.DAWAMAK_SES_FROM;
  const endpoint = process.env.DAWAMAK_MAIL_WEBHOOK;
  if (sender && process.env.DAWAMAK_PUBLIC_ORIGIN) {
    try {
      const { SESv2Client, SendEmailCommand } = await import('@aws-sdk/client-sesv2');
      const client = new SESv2Client({ region: process.env.DAWAMAK_SES_REGION || 'us-east-1' });
      try {
        await client.send(new SendEmailCommand({
          FromEmailAddress: sender,
          Destination: { ToAddresses: [message.to] },
          Content: { Simple: {
            Subject: { Charset: 'UTF-8', Data: message.subject },
            Body: { Text: { Charset: 'UTF-8', Data: message.text }, Html:{Charset:'UTF-8',Data:message.html} },
          } },
        }), { abortSignal: AbortSignal.timeout(5000) });
        return { delivery: 'sent', url };
      } finally {
        client.destroy();
      }
    } catch (error) {
      console.error('SES invitation failed:', error.name);
      return { delivery: 'manual', url };
    }
  }
  if (endpoint && process.env.DAWAMAK_PUBLIC_ORIGIN) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (process.env.DAWAMAK_MAIL_TOKEN ?? '') },
        body: JSON.stringify(message),
      });
      if (response.ok) return { delivery: 'sent', url };
    } catch { /* Keep the account and provide the link for manual delivery. */ }
  }
  return { delivery: 'manual', url };
}

async function deliverRecoveryMail(job, changed=false) {
  if(!runtime.delivery)return false;
  const label=job.kind==='company'?'مسؤول الحساب':'الموظف';
  const subject=changed?'تم تغيير كلمة مرور حسابك في دوامكم':'إعادة تعيين كلمة المرور | دوامكم';
  const text=changed?'تم تغيير كلمة مرور حساب '+label+' في '+job.company+'. إذا لم تقم بهذا التغيير، تواصل معنا فورًا.':
    'وصلنا طلب لإعادة تعيين كلمة مرور حساب '+label+' في '+job.company+'. استخدم الرابط أدناه لتعيين كلمة مرور جديدة.';
  const note=changed?'سجّل الدخول باستخدام كلمة المرور الجديدة. لا نرسل كلمات المرور عبر البريد.':'الرابط صالح لمدة ساعة واحدة ويُستخدم مرة واحدة فقط. إذا لم تطلب التغيير، تجاهل هذه الرسالة؛ لن تتغير كلمة مرورك.';
  const message={to:job.email,subject,text:[text,changed?'':job.url,note].filter(Boolean).join('\n\n'),html:accountEmail({title:subject,name:job.name,text,url:changed?undefined:job.url,note})};
  try {
    if(process.env.DAWAMAK_SES_FROM){
      const {SESv2Client,SendEmailCommand}=await import('@aws-sdk/client-sesv2');
      const client=new SESv2Client({region:process.env.DAWAMAK_SES_REGION||'us-east-1',maxAttempts:1});
      try {await client.send(new SendEmailCommand({FromEmailAddress:process.env.DAWAMAK_SES_FROM,ReplyToAddresses:['info@dawamkom.net'],Destination:{ToAddresses:[message.to]},Content:{Simple:{Subject:{Charset:'UTF-8',Data:subject},Body:{Text:{Charset:'UTF-8',Data:message.text},Html:{Charset:'UTF-8',Data:message.html}}}}}),{abortSignal:AbortSignal.timeout(10000)});}
      finally {client.destroy();}
    }else if(process.env.DAWAMAK_MAIL_WEBHOOK){
      const response=await fetch(process.env.DAWAMAK_MAIL_WEBHOOK,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json',Authorization:'Bearer '+(process.env.DAWAMAK_MAIL_TOKEN??'')},body:JSON.stringify(message)});
      if(!response.ok)return false;
    }
    else return false;
    return true;
  }catch(error){console.error('Password recovery mail unavailable:',error.name);return false;}
}
const recoveryThrottle=new RecoveryThrottle();
const applicationThrottle=new RecoveryThrottle();
const applicationMailAvailable=Boolean(runtime.delivery && (process.env.DAWAMAK_SES_FROM || process.env.DAWAMAK_MAIL_WEBHOOK));
const applicationWhatsAppAvailable=Boolean(runtime.delivery && (process.env.TEEMI_OTP_KEY ||
  (process.env.DAWAMAK_WHATSAPP_TOKEN && process.env.DAWAMAK_WHATSAPP_PHONE_ID)));
const applicationVerificationAvailable=applicationMailAvailable||applicationWhatsAppAvailable;
const applicationVerification=new ApplicantIdentityVerification({dailyLimit:Number(process.env.DAWAMAK_APPLICANT_CODES_PER_DAY)||300});
const applicationLookupThrottle=new WindowThrottle(10,15*60000);
const applicationLookupDailyThrottle=new WindowThrottle(30,24*3600000);
const applicationCodeThrottle=new WindowThrottle(5,3600000);
// WhatsApp Cloud API authentication template (copy-code button). The code goes in the body and in the button.
async function deliverWhatsAppCode(to,code) {
  // Teemi (WhatsApp provider) sends the code with the approved authentication template.
  if (process.env.TEEMI_OTP_KEY) {
    try {
      const response=await fetch(process.env.TEEMI_OTP_URL||'https://teemi.net/api/otp/send',{method:'POST',redirect:'error',
        signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json',Authorization:'Bearer '+process.env.TEEMI_OTP_KEY},
        body:JSON.stringify({phone:to,code})});
      if (!response.ok) console.error('Teemi code unavailable:',response.status,(await response.text().catch(()=>'')).slice(0,120));
      return response.ok;
    } catch(error) {console.error('Teemi code unavailable:',error.name);return false;}
  }
  const version=process.env.DAWAMAK_WHATSAPP_API_VERSION||'v23.0';
  const url='https://graph.facebook.com/'+encodeURIComponent(version)+'/'+encodeURIComponent(process.env.DAWAMAK_WHATSAPP_PHONE_ID)+'/messages';
  try {
    const response=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+process.env.DAWAMAK_WHATSAPP_TOKEN},
      body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',to,type:'template',template:{
        name:process.env.DAWAMAK_WHATSAPP_TEMPLATE||'otp_code_ar',
        language:{code:process.env.DAWAMAK_WHATSAPP_TEMPLATE_LANGUAGE||'ar'},
        components:[{type:'body',parameters:[{type:'text',text:code}]},
          {type:'button',sub_type:'url',index:'0',parameters:[{type:'text',text:code}]}],
      }})});
    if (!response.ok) {
      const detail=await response.json().catch(()=>null);
      console.error('WhatsApp code unavailable:',response.status,detail?.error?.code??'',detail?.error?.error_subcode??'');
      return false;
    }
    return true;
  } catch(error) {console.error('WhatsApp code unavailable:',error.name);return false;}
}
const applicantCodeChannels=contact=>{
  const phone=recruitmentPhoneKey(contact.phone||contact.number), email=String(contact.email??'').trim().toLowerCase();
  return [
    ...(applicationWhatsAppAvailable && /^\d{8,15}$/.test(phone) && maskedPhone(phone) ? [{channel:'whatsapp',hint:maskedPhone(phone)}] : []),
    ...(applicationMailAvailable && validApplicationEmail(email) && maskedEmail(email) ? [{channel:'email',hint:maskedEmail(email)}] : []),
  ];
};
const applicationVerifyRoute = /^\/api\/job-application\/([a-f0-9-]{36})\/verification$/i;

function employmentMailRecipients(workspace, endingStaffId) {
  const settings=workspace.employmentMailSettings;
  if(!settings?.enabled)return [];
  const configured=new Set(settings.recipientIds), addresses=new Map();
  for(const person of workspace.staff){
    if(person.id===endingStaffId||!configured.has(person.id)||person.status!=='Active'||!hasAdministration(workspace,person))continue;
    const email=person.email?.trim().toLowerCase();
    if(!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||addresses.has(email))continue;
    addresses.set(email,{id:person.id,name:person.name,nameAr:person.nameAr,nameEn:person.nameEn,email});
  }
  return [...addresses.values()];
}

async function notifyEmployment(workspace,person,addedOn,recipientIds) {
  if(!runtime.delivery||(addedOn&&!['Annual','Tamheer'].includes(person.contractType))||
    !(process.env.DAWAMAK_SES_FROM||process.env.DAWAMAK_MAIL_WEBHOOK))return;
  const permitted=recipientIds===undefined?null:new Set(recipientIds);
  const recipients=employmentMailRecipients(workspace,addedOn?undefined:person.id)
    .filter(recipient=>!permitted||permitted.has(recipient.id));
  if(!recipients.length)return;
  const branch=workspace.locations.find(branch=>branch.id===person.branchId)?.name;
  const account=person.iban??person.bankPayment?.account;
  const iban=addedOn&&validSaudiIban(account)?normalizeIban(account):'';
  const company=workspace.company;
  const message=addedOn?newEmploymentEmail({person,addedOn,iban,bank:ibanBank(iban),branch,company}):
    endedEmploymentEmail({person,branch,company,leaveDays:person.termination.settlement?.leaveDays ??
      availableAnnualLeaveSinceHire(person,person.termination.date,workspace.requests)?.available});
  for(const {email:to} of recipients){
    const result=await deliverMonthlyEmployeeMail({to,...message});
    if(!result.sent)console.error('Employment mail unavailable:',result.error);
  }
}

function publicTicketMentionChoices(workspace) {
  return followUpMentionChoices(workspace).map(p=>({id:p.id,name:p.nameAr||p.name,nameEn:p.nameEn||p.name}));
}

function canReadEmployeeFollowUpThread(item, employee) {
  return item.kind !== 'document' || item.assignment?.assigneeId === employee.id;
}

function employeeFollowUpThread(workspace, item, employee) {
  const record = item.assignment;
  const canRead = canReadEmployeeFollowUpThread(item, employee);
  const canReply = canRead && !item.autoCompleted && (item.kind !== 'ticket' || !['completed','cancelled'].includes(item.status));
  const result = {name:item.name, number:item.number, ticketStatus:item.status, dueOn:item.dueOn,ticketWorkflow:item.ticketWorkflow,
    version:record?.version ?? 0, viewerId:employee.id, canReadThread:canRead, canReply, events:[], comments:[],
    mentionChoices:canReply && item.kind === 'ticket' && !item.workspaceTask ? publicTicketMentionChoices(workspace) : []};
  if (!canRead || !record) return result;
  const people = new Map(workspace.staff.map(person => [person.id, person]));
  function names(id, prefix) {
    const person = people.get(id);
    const owner = id === 'account-administrator';
    if(id==='system')return {[prefix+'Name']:'النظام',[prefix+'NameEn']:'System'};
    return {[prefix+'Name']:owner ? 'مسؤول الحساب' : person?.nameAr || person?.name || person?.nameEn || null,
      [prefix+'NameEn']:owner ? 'Account administrator' : person?.nameEn || person?.name || person?.nameAr || null};
  }
  function eventState(state) {
    const fields = {};
    for (const key of ['status','dueOn','reminderOn','assigneeId']) {
      if (Object.hasOwn(state, key)) fields[key] = state[key];
    }
    if (Object.hasOwn(fields, 'assigneeId')) Object.assign(fields, names(fields.assigneeId, 'assignee'));
    return fields;
  }
  return {...result, branchName:workspace.locations.find(branch => branch.id === item.branchId)?.name ?? null,
    assigneeId:record.assigneeId ?? null, ...names(record.assigneeId,'assignee'),
    createdBy:record.createdBy ?? null, ...names(record.createdBy,'createdBy'),
    comments:(record.comments ?? []).map(({id,at,by,text,attachment,attachments,mentionIds}) => ({id,at,by,text,
      ...names(by,'actor'), ...(mentionIds ? {mentionIds} : {}),
      ...(attachment ? {attachment:{name:attachment.name,mime:attachment.mime}} : {}),
      ...(attachments?.length?{attachments:attachments.map(({name,mime})=>({name,mime}))}:{})})),
    events:(record.events ?? []).map(({type,at,by,from,to,note}) => ({type,at,by,...names(by,'actor'),
      ...(from ? {from:eventState(from)} : {}), ...(to ? {to:eventState(to)} : {}), ...(note ? {note} : {})}))
      .sort((a,b) => Date.parse(a.at) - Date.parse(b.at))};
}

function followUpMailSettings(workspace, branchId) {
  return {enabled:true,reassignments:true,...workspace.followUpMailSettings,...workspace.branchFollowUpMailSettings?.[branchId]};
}

function visibleTicketNotices(workspace,today,viewer){
  const actor=viewer?.id??'account-administrator';
  return followUpItems(workspace,today,viewer).flatMap(item=>{
    const record=item.assignment;
    if(!record?.ticketWorkflow||item.workspaceTask)return [];
    const notices=ticketNotices(record,actor);
    if(item.ticketWorkflow.stage==='new'&&record.assigneeId===actor)
      notices.push({id:'assigned:'+record.assignedAt,type:'assigned',at:record.assignedAt});
    if(item.ticketWorkflow.stage==='review'&&item.ticketWorkflow.submission?.reviewer===actor)
      notices.push({id:'submitted:'+item.ticketWorkflow.submission.at,type:'submitted',at:item.ticketWorkflow.submission.at});
    return notices.map(notice=>({id:notice.id,type:notice.type,phase:notice.phase,at:notice.at,itemId:item.id,name:item.name}));
  })
    .sort((a,b)=>b.at.localeCompare(a.at)).slice(0,100);
}

async function notifyFollowUpAssignments(previous, workspace, companyPrefix) {
  if (!runtime.delivery || !(process.env.DAWAMAK_SES_FROM || process.env.DAWAMAK_MAIL_WEBHOOK)) return;
  const oldAssignments=new Map((previous?.followUpAssignments??[]).filter(record=>!record.waitsForTicket).map(record=>[record.itemId,record.assigneeId]));
  const oldMentions=new Map((previous?.followUpAssignments??[]).filter(record=>!record.waitsForTicket&&record.mentionIds?.length).map(record=>[record.itemId,new Set(record.mentionIds)]));
  const staff=new Map(workspace.staff.map(person=>[person.id,person]));
  const origin=process.env.DAWAMAK_PUBLIC_ORIGIN;
  const url=origin?new URL(workspace.slug?'/company/'+encodeURIComponent(workspace.slug)+'/#followup':'/#followup',origin).href:undefined;
  const mentionUrl=new URL((companyPrefix??'')+'/#followup',origin||'https://www.dawamkom.net').href;
  for (const record of workspace.followUpAssignments??[]) {
    if (!record.waitsForTicket && record.status!=='completed' && record.snapshot?.number) {
      for (const id of record.mentionIds??[]) {
        if (oldMentions.get(record.itemId)?.has(id)) continue;
        const person=staff.get(id);
        const to=person?.email?.trim();
        if (person?.status!=='Active' || !to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || !hasRolePermission(workspace,person,'tasks')) continue;
        const result=await deliverMonthlyEmployeeMail({to,...followUpMentionEmail({person,number:record.snapshot.number,url:mentionUrl})});
        if (!result.sent) console.error('Follow-up mention mail unavailable:',result.error);
      }
    }
    const oldAssignee=oldAssignments.get(record.itemId);
    if (record.waitsForTicket || !record.assigneeId || oldAssignee===record.assigneeId || record.status==='completed') continue;
    const settings=followUpMailSettings(workspace,record.snapshot?.branchId);
    if (!settings.enabled || (oldAssignee && !settings.reassignments)) continue;
    const person=staff.get(record.assigneeId);
    const to=person?.email?.trim();
    if (person?.status!=='Active' || !to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) continue;
    const message = followUpAssignmentEmail({
      name: person.nameAr || person.nameEn || person.name,
      number: record.snapshot?.number,
      task: record.snapshot?.name,
      dueOn: record.dueOn,
      url,
    });
    const result=await deliverMonthlyEmployeeMail({to,...message});
    if (!result.sent) console.error('Follow-up assignment mail unavailable:',result.error);
  }
}

const invitationOrigin = () => process.env.DAWAMAK_PUBLIC_ORIGIN ??
  (!hostedDemo ? 'http://127.0.0.1:' + server.address().port : '');
const demoCompanyId = 'xyz-demo';
const sampleCompanyConfig = process.env.DAWAMAK_SAMPLE_COMPANY;
const activatedEmployeeCount = workspace => (workspace?.staff ?? []).filter(person=>person.status==='Active'&&person.account?.passwordHash).length;
const publicPartners = () => [
  ...(sampleCompanyConfig || demoCompanyStatus === 'deleted' ? [] : [{
    id: demoCompanyId, name: state.company, email: state.organization?.email,
    phone: state.organization?.phone, contactName: state.organization?.contactName,
    active: true, suspended: demoCompanyStatus === 'suspended', employeeAccounts:activatedEmployeeCount(state),
  }]),
  ...partners.map(({ id, name, email, phone, contactName, account, suspended, workspace }) =>
    ({ id, name, email, phone, contactName, employeeAccounts:activatedEmployeeCount(workspace), active: Boolean(account?.passwordHash), suspended: Boolean(suspended),activationEmailSent:activationEmailSent(account,email),
      activationLinkExpiresAt: account?.passwordHash ? null : account?.activationExpires ?? null })),
];
const partnerOrganization = ({ name, email, phone, contactName }, profile) =>
  ({ name, phone, contactName: contactName ?? '', ...profile, email: profile?.email || email });
const newPartnerWorkspace = (company, slug) => ({
  ...structuredClone(demoSeed), staff: [], requests: [], company, slug, jobTitles: [...jobTitles],
});
if (sampleCompanyConfig && !initialSnapshot) {
  const profile = JSON.parse(sampleCompanyConfig);
  const email = string(profile.email).toLowerCase();
  const sample = { id: string(profile.id) || randomUUID(), name: string(profile.name),
    email, phone: string(profile.phone), contactName: string(profile.contactName) };
  if (!partners.some(item => item.id === sample.id || item.email === email)) {
    const workspace = newPartnerWorkspace(sample.name, sample.id);
    let account = {};
    if (profile.snapshot) {
      const { workspace: saved, account: savedAccount } = profile.snapshot;
      const credentials = ({ salt, passwordHash } = {}) =>
        /^[a-f0-9]{64}$/.test(salt) && /^[a-f0-9]{128}$/.test(passwordHash) ? { salt, passwordHash } : null;
      account = credentials(savedAccount);
      if (!account || !Array.isArray(saved?.staff) || saved.slug !== sample.id) {
        throw new Error('The sample company snapshot needs a matching workspace and company credentials.');
      }
      Object.assign(workspace, saved, { company: sample.name, slug: sample.id });
      workspace.staff = saved.staff.map(({ account: savedStaffAccount, canCopyActivation, approvedDevice, ...person }) => {
        if (person.status === 'Pending activation') return { ...person, account: {} };
        if (person.status !== 'Active') return person;
        const staffAccount = credentials(savedStaffAccount);
        if (!staffAccount) throw new Error('The sample company snapshot is missing credentials for an active employee.');
        return { ...person, account: staffAccount };
      });
    }
    workspace.organization = partnerOrganization(sample, workspace.organization);
    const seededPartners = [...partners, { ...sample, workspace, account, suspended: false }];
    if (storage) partners = seededPartners;
    else await persistPlatform(seededPartners, platformProfile);
  }
}
if (storage && !initialSnapshot) {
  await storage.write({ state, partners, profile: platformProfile, demoCompanyStatus });
}
const escape = value => value.replace(/[&<>"']/g, char => '&#' + char.charCodeAt(0) + ';');

const documentShareDuration=90*86400000;
function sendWalletDocument(res, document, view) {
  const extension = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg' }[document.mime];
  const name = document.name.replace(/\.(pdf|png|jpe?g)$/i, '') + '.' + extension;
  const disposition = view && extension ? 'inline' : 'attachment';
  res.writeHead(200, { 'Content-Type': document.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
    'Referrer-Policy':'no-referrer',
    'Content-Disposition': disposition + "; filename*=UTF-8''" + encodeURIComponent(name.toWellFormed()).replace(/['()]/g, character => '%' + character.charCodeAt(0).toString(16)) });
  return res.end(Buffer.from(document.data, 'base64'));
}
function sharedDocumentPage(documents, branches) {
  const heading=documents?.length?'المستندات المشتركة':'الرابط غير متاح';
  const list=files=>'<ul class="wallet-public-files">'+files.map(({id,name})=>{
    const file='?id='+encodeURIComponent(id);
    return '<li><bdi>'+escape(name)+'</bdi><div class="actions">'+
      '<a class="button secondary compact" href="'+file+'&amp;view=1">عرض</a>'+
      '<a class="button secondary compact" href="'+file+'">تحميل</a></div></li>';
  }).join('')+'</ul>';
  let content='<p>انتهت صلاحية الرابط أو لم تعد المستندات المشتركة متاحة.</p>';
  if(documents.length){
    if(branches){
      const groups=Map.groupBy(documents,file=>file.branchId);
      content=branches.filter(({id})=>groups.has(id)).map(({id,name})=>
        '<section class="wallet-public-branch"><h2>'+escape(name)+'</h2>'+list(groups.get(id))+'</section>').join('');
    }else content=list(documents);
  }
  return '<!doctype html><html lang="ar" dir="rtl" class="employee-page" data-theme="dark"><head><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">'+
    '<title>'+heading+' | دوامكم</title><script src="/theme.js"></script>'+
    '<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/theme.css"></head>'+
    '<body class="employee-portal shared-wallet-page"><main id="shared-document-wallet" class="employee-sheet employee-wallet">'+
    '<header class="employee-section-heading"><h1>'+heading+'</h1></header>'+content+'</main></body></html>';
}
function sharedWalletDocuments(workspace, share) {
  if (!share || share.expiresAt<=Date.now()) return [];
  const issuer=share.issuerId && workspace.staff.find(person=>person.id===share.issuerId && person.status==='Active');
  if (share.issuerId && !(issuer && hasRolePermission(workspace,issuer,'documents') &&
    hasRolePermission(workspace,issuer,'documentsManage'))) return [];
  const files=new Map(share.files.map(file=>[file.id,file]));
  const branches=share.scope==='branch-documents'?new Set((workspace.locations??[]).map(branch=>branch.id)):null;
  return (workspace.documents??[]).filter(file=>{
    const shared=files.get(file.id);
    return shared && shared.updatedAt===(file.updatedAt??null) &&
      (!branches||(shared.branchId===file.branchId&&branches.has(file.branchId)));
  });
}
const companyPage = (name, email, activate, unified = false, logo = '') => {
  return '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta name="theme-color" content="#103c45"><link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">' +
    '<meta name="apple-mobile-web-app-title" content="دوامكم"><script src="/theme.js"></script><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/theme.css"><title>دوامكم</title>' +
    '<body class="workspace-login company-access"><main class="workspace-login-main preview-access">' +
    '<div class="workspace-login-brand brand">' + (logo ? '<span class="company-login-logo"><img src="' + escape(logo) +
      '" alt=""></span>' : '<span class="mark" aria-hidden="true"></span><span>دوامكم</span>') + '</div><h1>' +
    escape(name) + '</h1>' + (activate ? '<p><bdi>' + escape(email) + '</bdi></p>' : '') + '<form id="company-auth" data-action="' +
    (activate ? 'activate' : unified ? 'access' : 'login') + '"' + (activate ? '' : ' hidden') + '>' +
    (unified ? '<label id="company-access-email">البريد الإلكتروني<input name="email" type="email" autocomplete="username" required></label>' : '') +
    '<div class="auth-password-field"><div class="auth-password-heading"><label for="company-password">كلمة المرور</label>' +
    (activate ? '' : '<a href="/forgot-password" data-company-forgot>هل نسيت كلمة المرور؟</a>') +
    '</div><input id="company-password" name="password" type="password" autocomplete="' + (activate ? 'new-password' : 'current-password') + '" maxlength="128" required></div>' +
    (activate ? '<p>استخدم 10 أحرف على الأقل مع حرف إنجليزي كبير وصغير ورقم ورمز.</p><label>تأكيد كلمة المرور<input name="confirmation" type="password" autocomplete="new-password" maxlength="128" required></label>' : '') +
    '<button class="button primary">' + (activate ? 'تفعيل الشركة' : 'دخول') +
    '</button>' + (unified ? '<button id="company-access-change" class="button secondary" type="button" hidden>طلب تغيير المتصفح</button>' : '') +
    '<p role="status"></p></form></main><script type="module" src="/company-auth.js"></script></body></html>';
};
function appManifest(startUrl, scope) {
  return JSON.stringify({
    id: startUrl,
    name: 'دوامكم',
    short_name: 'دوامكم',
    lang: 'ar',
    dir: 'rtl',
    start_url: startUrl,
    scope,
    display: 'standalone',
    theme_color: '#17353c',
    background_color: '#131d21',
    icons: [192, 512].map(size => ({
      src: '/app-icon-' + size + '.png',
      sizes: size + 'x' + size,
      type: 'image/png',
    })),
  });
}
export async function handleRequest(req, res, punchBatch) {
  const url = new URL(req.url, 'http://localhost');
  const companyRoute = url.pathname.match(/^\/company\/([a-f0-9-]{36})(\/.*)?$/);
  const path = companyRoute ? companyRoute[2] || '/' : url.pathname;
  const applicationSubmitRoute = path.match(/^\/api\/job-application\/([a-f0-9-]{36})$/i);
  if (privateManagerPreview && !companyRoute &&
      ['/demo','/preview-access','/super-admin'].includes(path.replace(/\/+$/g,''))) {
    res.writeHead(404, { 'Cache-Control': 'no-store' });
    return res.end('Not found');
  }
  const requestPartners = punchBatch?.partners ?? partners;
  const partner = companyRoute && requestPartners.find(item => item.id === companyRoute[1]);
  const companyPrefix = partner ? '/company/' + partner.id : '';
  const companyCredential = req.headers.cookie?.match(/(?:^|;\s*)dawamkom_company=([a-f0-9]{64})(?:;|$)/)?.[1];
  const companyView = Boolean(partner && companyViewAccess(req,partner.id));
  const signedIntoCompany = companyView || Boolean(partner && companyCredential && partner.account?.sessionHash === hash(companyCredential) &&
    partner.account.sessionExpires > Date.now());
  const key = browserKey(req);
  const browser = key && hash(key);
  const sessionKey = employeeSessionKey(req);
  const sessionHash = sessionKey && hash(sessionKey);
  const companyEmployee = partner && signedInEmployee(partner.workspace, browser, sessionHash);
  const canManageCompany = hasAdministration(partner?.workspace??{},companyEmployee);
  const hasCompanyAccess = signedIntoCompany || canManageCompany;
  const applicationShortRoute = !companyRoute && req.method === 'GET' && path.match(/^\/a\/([a-f0-9]{8})\/?$/i);
  if (applicationShortRoute) {
    const target = findApplicationShortLink(requestPartners, applicationShortRoute[1]);
    res.writeHead(target ? 302 : 404, target ? { Location: target, 'Cache-Control': 'no-store' } :
      { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(target ? '' : 'رابط التقديم غير متاح.');
  }
  if (!companyRoute && req.method === 'GET' && path === '/health') {
    res.writeHead(200, { 'Cache-Control': 'no-store' });
    return res.end('OK');
  }
  let cookie;
  const sendNow = (code, value, type = 'application/json') => {
    if (partner && type === 'application/json' && Array.isArray(value?.staff) && Object.hasOwn(value, 'isCompanyOwner')) {
      value = {...value, canAdjustLeaveBalances: signedIntoCompany || (canManageCompany &&
        hasRolePermission(partner.workspace, companyEmployee, 'staffEdit'))};
    }
    if(companyView && type==='application/json' && value && typeof value==='object' && !Array.isArray(value))value={...value,companyView:true};
    const headers = { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
    if (cookie) headers['Set-Cookie'] = cookie;
    let payload = type === 'application/json' ? JSON.stringify(value) : type === 'text/html'
      ? String(value).replaceAll('__DAWAMKOM_RELEASE__', releaseVersion).replace(/((?:src|href)=["'])\/(?!\/)([^"'?]+\.(?:js|css|png))(["'])/g,
        (_,prefix,file,quote)=>prefix+'/'+file+'?v='+releaseVersion+quote)
      : value;
    const staticAsset = req.method === 'GET' && code === 200 && files.get(path)?.[1] === type && type !== 'text/html' && !path.endsWith('-sw.js');
    if (staticAsset) {
      let cached = staticResponses.get(path);
      if (!cached) {
        if (type === 'text/javascript') payload = String(payload).replace(/((?:from\s*|import\s*\(?\s*)["'])(\.\.?\/[^"'?]+\.js)(["'])/g, '$1$2?v='+releaseVersion+'$3');
        if (type === 'text/css') payload = String(payload).replace(/(url\(["']?)(\/font-[^\s"')?]+\.woff2)(["']?\))/g, '$1$2?v='+releaseVersion+'$3');
        const raw = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
        cached = {raw, etag:'W/"'+createHash('sha256').update(raw).digest('hex')+'"'};
        if (compressibleType(type) && raw.length > 1024) {
          cached.gzip = gzipSync(raw);
          // Brotli is about a fifth smaller than gzip; build it off the main thread and serve gzip until it is ready.
          brotliCompress(raw, {params:{[zlibConstants.BROTLI_PARAM_QUALITY]:11,[zlibConstants.BROTLI_PARAM_SIZE_HINT]:raw.length}},
            (error, compressed) => { if (!error) cached.br = compressed; });
        }
        staticResponses.set(path,cached);
      }
      headers['Cache-Control'] = url.searchParams.get('v') === releaseVersion ? 'public, max-age=31536000, immutable' : 'public, no-cache';
      headers.ETag = cached.etag;
      headers.Vary = 'Accept-Encoding';
      if (req.headers['if-none-match']?.split(',').some(tag=>tag.trim()===cached.etag || tag.trim()==='*')) {
        res.writeHead(304,headers);return res.end();
      }
      payload = acceptsBrotli(req) && cached.br ? cached.br : acceptsGzip(req) && cached.gzip ? cached.gzip : cached.raw;
      if (payload === cached.br) headers['Content-Encoding']='br';
      else if (payload === cached.gzip) headers['Content-Encoding']='gzip';
    }
    const conditionalRequests = req.method === 'GET' && path === '/api/requests' && code === 200 &&
      ['summary', 'page'].includes(url.searchParams.get('view'));
    if (conditionalRequests) {
      const etag = 'W/"' + hash(payload) + '"';
      headers.ETag = etag;
      headers.Vary = 'Cookie, Accept-Encoding';
      if (req.headers['if-none-match']?.split(',').some(tag => tag.trim() === etag)) {
        res.writeHead(304, headers);
        return res.end();
      }
    }
    if (!staticAsset && req.method !== 'HEAD' && compressibleType(type) && payload?.length >= 1024) {
      // Pages and data replies shrink 4-8x; phones on mobile data feel this most.
      if (!/\bAccept-Encoding\b/.test(headers.Vary ?? '')) headers.Vary = headers.Vary ? headers.Vary + ', Accept-Encoding' : 'Accept-Encoding';
      const brotli = acceptsBrotli(req);
      if (brotli || acceptsGzip(req)) {
        const done = (error, compressed) => {
          if (res.destroyed) return;
          if (!error) headers['Content-Encoding'] = brotli ? 'br' : 'gzip';
          res.writeHead(code, headers);
          res.end(error ? payload : compressed);
        };
        return brotli ? brotliCompress(payload, {params:{[zlibConstants.BROTLI_PARAM_QUALITY]:5}}, done) : gzip(payload, done);
      }
    }
    res.writeHead(code, headers);
    res.end(payload);
  };
  const send = punchBatch
    ? (code, value, type) => { punchBatch.reply = () => sendNow(code, value, type); }
    : sendNow;
  try {
    if (!companyRoute && req.method === 'GET' && path === '/api/version') return send(200, {version: releaseVersion});
    if(!companyRoute && ['/api/password-recovery','/api/password-reset'].includes(path)){
      if(req.method!=='POST')return send(405,{error:'Method not allowed.'});
      if(!req.headers['content-type']?.startsWith('application/json'))return send(415,{error:'Expected JSON.'});
      const started=Date.now();
      let size=0;const chunks=[];
      for await(const chunk of req){size+=chunk.length;if(size>4096)return send(413,{error:'Request too large.'});chunks.push(chunk);}
      let body;try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return send(400,{error:'الطلب غير صالح.'});}
      if(!body||typeof body!=='object'||Array.isArray(body))return send(400,{error:'الطلب غير صالح.'});
      const origin=process.env.DAWAMAK_PUBLIC_ORIGIN||(!hostedDemo?'http://127.0.0.1:'+server.address().port:null);
      if(!origin)return send(503,{error:'الخدمة غير متاحة حاليًا.'});
      if(req.headers.origin && req.headers.origin!==new URL(origin).origin)return send(403,{error:'الطلب غير صالح.'});
      const source=hash(String(req.headers['x-forwarded-for']??req.socket.remoteAddress??'').split(',')[0].trim());
      const allowed=recoveryThrottle.allow(source);
      if(path==='/api/password-recovery'){
        const email=string(body.email).toLowerCase(),kind=body.kind??'all';
        if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!['all','company','employee'].includes(kind)||body.companyId!==undefined&&!/^[a-f0-9-]{36}$/.test(body.companyId))return send(400,{error:'أدخل بريدًا إلكترونيًا صحيحًا.'});
        if(allowed){
          const next=structuredClone(partners);
          const jobs=requestRecovery(next,{email},{origin});
          if(jobs.length){await persistPlatform(next,platformProfile);for(const job of jobs)setImmediate(()=>void deliverRecoveryMail(job)).unref();}
        }
        await new Promise(resolve=>setTimeout(resolve,Math.max(0,350-(Date.now()-started))));
        return send(200,{message:recoveryMessage});
      }
      if(!allowed)return send(429,{error:'محاولات كثيرة. حاول لاحقًا.'});
      const next=structuredClone(partners);let notice;
      try{notice=consumeRecovery(next,body);}catch(error){await new Promise(resolve=>setTimeout(resolve,Math.max(0,350-(Date.now()-started))));return send(400,{error:error.message});}
      await persistPlatform(next,platformProfile);
      setImmediate(()=>void deliverRecoveryMail(notice,true)).unref();
      return send(200,{message:'تم تغيير كلمة المرور. سجّل الدخول بكلمة المرور الجديدة.'});
    }
    if (!companyRoute && req.method === 'GET' && path === '/dawamkom.webmanifest') {
      return send(200, appManifest('/', '/'), 'application/manifest+json');
    }
    if (companyRoute) {
      if (!partner) return send(404, { error: 'الشركة غير موجودة.' });
      if (partner.suspended) return send(403, { error: 'تم إيقاف الوصول إلى حساب الشركة.' });

      const documentShare=path.match(/^\/documents\/shared\/([^/]*)\/?$/);
      if (req.method==='GET' && documentShare) {
        const tokenHash=/^[a-f0-9]{64}$/.test(documentShare[1])?hash(documentShare[1]):null;
        const share=tokenHash&&partner.workspace.documentShares?.find(item=>item.tokenHash===tokenHash);
        const documents=sharedWalletDocuments(partner.workspace,share);
        if (url.searchParams.has('id')) {
          const document=documents.find(item=>item.id===url.searchParams.get('id'));
          if (!document) return send(404,{error:'Document not found.'});
          return sendWalletDocument(res,document,url.searchParams.get('view')==='1');
        }
        return send(documents.length?200:404,sharedDocumentPage(documents,
          share?.scope==='branch-documents'?(partner.workspace.locations??[]):null),'text/html');
      }
      const organizationLogo=/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(partner.workspace.organization?.logo??'');
      if (req.method === 'GET' && path === '/organization-logo') {
        if (!organizationLogo) return send(404,{error:'Logo not found.'});
        res.writeHead(200,{'Content-Type':organizationLogo[1],'X-Content-Type-Options':'nosniff','Cache-Control':'public, max-age=86400'});
        return res.end(Buffer.from(organizationLogo[2],'base64'));
      }
      const applicationRoute = path.match(/^\/apply\/([a-f0-9-]{36})\/?$/i);
      if (req.method === 'GET' && applicationRoute) {
        const active = findApplicationForm(partner.workspace.recruitment, applicationRoute[1]);
        return send(active ? 200 : 404, applicationFormPage(partner.name,active?.campaign,active?.form,
          companyPrefix+'/api/job-application/'+applicationRoute[1],applicationVerificationAvailable,
          organizationLogo?companyPrefix+'/organization-logo?v='+hash(organizationLogo[2]).slice(0,12):''),'text/html');
      }
      const verifyRoute=path.match(applicationVerifyRoute);
      if (req.method==='POST' && verifyRoute) {
        const recruitment=partner.workspace.recruitment;
        const application=findApplicationForm(recruitment,verifyRoute[1]);
        const identityFields=application?enabledApplicationFields(application.form).filter(key=>key==='email'||key==='phone'):[];
        if (!identityFields.length) return send(404,{error:'التحقق غير متاح لهذا النموذج.'});
        if (!applicationVerificationAvailable) return send(503,{error:'التحقق غير متاح الآن. يمكنك متابعة التقديم يدويًا.'});
        if (!req.headers['content-type']?.startsWith('application/json')) return send(415,{error:'الطلب غير صالح.'});
        let size=0;
        const chunks=[];
        for await (const chunk of req) {
          size+=chunk.length;
          if (size>4096) return send(413,{error:'الطلب غير صالح.'});
          chunks.push(chunk);
        }
        let input;
        try {input=JSON.parse(Buffer.concat(chunks).toString('utf8'));}
        catch {return send(400,{error:'الطلب غير صالح.'});}
        const scope=partner.id+'|'+verifyRoute[1];
        const source=hash(String(req.headers['x-forwarded-for']??req.socket.remoteAddress??'').split(',').at(-1).trim());
        if (input?.action==='lookup') {
          const email=identityFields.includes('email')&&typeof input.email==='string'?input.email.trim().toLowerCase():'';
          const phone=identityFields.includes('phone')&&typeof input.phone==='string'?input.phone.trim().slice(0,40):'';
          const phoneKey=phone?recruitmentPhoneKey(phone):'';
          const usable={email:validApplicationEmail(email)?email:'',phone:/^\d{8,15}$/.test(phoneKey)?phone:''};
          if (!usable.email && !usable.phone) return send(400,{error:'أدخل بريدًا إلكترونيًا أو رقم جوال صحيحًا.'});
          if (!applicationLookupThrottle.allow(partner.id+'|'+source) || !applicationLookupDailyThrottle.allow(partner.id+'|'+source))
            return send(200,{found:false});
          const contact=returningApplicant(recruitment,usable);
          const options=contact?applicantCodeChannels(contact):[];
          if (!options.length) return send(200,{found:false});
          return send(200,{found:true,options,
            lookup:applicationVerification.lookup(scope,contact.id,options.map(item=>item.channel))});
        }
        if (input?.action==='send') {
          if (!applicationCodeThrottle.allow(partner.id+'|'+source)) return send(429,{error:'محاولات كثيرة. حاول لاحقًا أو أكمل النموذج يدويًا.'});
          let issued;
          try { issued=applicationVerification.issue(scope,input.lookup,input.channel); }
          catch(error) {return send(429,{error:error.message});}
          const contact=recruitment.candidates.find(item=>item.id===issued.contactId);
          let sent=false;
          if (contact && issued.channel==='whatsapp') sent=await deliverWhatsAppCode(recruitmentPhoneKey(contact.phone||contact.number),issued.code);
          else if (contact && issued.channel==='email') sent=(await deliverMonthlyEmployeeMail({to:String(contact.email).trim().toLowerCase(),
            subject:'رمز التحقق لنموذج التقديم | دوامكم',
            text:'رمز التحقق هو '+issued.code+'\nصالح لمدة '+applicantCodeMinutes+' دقائق. لا تشاركه مع أحد. إذا لم تطلب الرمز، تجاهل هذه الرسالة.'})).sent;
          if (!sent) return send(503,{error:'تعذّر إرسال الرمز. حاول بعد دقيقة أو أكمل النموذج يدويًا.'});
          return send(200,{challenge:issued.id,channel:issued.channel,minutes:applicantCodeMinutes});
        }
        if (input?.action==='confirm') {
          try {
            const verified=applicationVerification.verify(scope,input.challenge,input.code);
            const current=partners.find(item=>item.id===partner.id);
            const published=current&&!current.suspended&&findApplicationForm(current.workspace.recruitment,verifyRoute[1]);
            if (!published) return send(404,{error:'رابط التقديم غير متاح.'});
            const saved=current.workspace.recruitment.candidates.find(item=>item.id===verified.contactId&&!item.removedFromContactsOn);
            return send(200,{proof:verified.proof,contact:applicationContactFields(saved,published.form),
              answers:applicationPreviousAnswers(saved,published.form,published.campaign.id)});
          } catch (error) {return send(400,{error:error.message});}
        }
        return send(400,{error:'الطلب غير صالح.'});
      }
      if (req.method === 'GET' && path === '/api/company-session') {
        return send(hasCompanyAccess ? 200 : 401, { signedIn: hasCompanyAccess });
      }
      if (req.method === 'GET' && path === '/employee.webmanifest') {
        return send(200, appManifest(companyPrefix + '/employee', companyPrefix + '/'), 'application/manifest+json');
      }
      if (req.method === 'GET' && ['/activate', '/login', '/access'].includes(path)) {
        if (path === '/access' && url.searchParams.get('view') === 'documents' && (hasCompanyAccess || companyEmployee)) {
          if (!signedIntoCompany && !hasRolePermission(partner.workspace, companyEmployee, 'documents')) {
            return send(403, 'ليست لديك صلاحية عرض ملفات محفظة المستندات.', 'text/plain');
          }
          return send(200, '<!doctype html><html lang="ar" dir="rtl" class="employee-page" data-theme="dark"><head><meta charset="utf-8">' +
            '<meta name="viewport" content="width=device-width, initial-scale=1">' +
            '<title>محفظة المستندات</title><script src="/theme.js"></script>' +
            '<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/theme.css">' +
            '<script type="module" src="/document-wallet.js"></script></head><body class="employee-portal shared-wallet-page">' +
            '<main id="shared-document-wallet" class="employee-sheet employee-wallet" data-endpoint="' + companyPrefix + '/api/documents">' +
            '<header class="employee-section-heading"><h1>محفظة المستندات</h1></header>' +
            '</main></body></html>', 'text/html');
        }
        if (path !== '/activate' && companyEmployee) {
          res.writeHead(303, { Location: companyPrefix + '/employee', 'Cache-Control': 'no-store' });
          return res.end();
        }
        if (path !== '/activate' && hasCompanyAccess) {
          res.writeHead(303, { Location: companyPrefix + '/', 'Cache-Control': 'no-store' });
          return res.end();
        }
        return send(200, companyPage(partner.workspace.organization?.name || partner.workspace.company || partner.name,
          partner.email, path === '/activate', path === '/access', partner.workspace.organization?.logo), 'text/html');
      }
      if (req.method === 'POST' && ['/activate', '/login', '/access'].includes(path)) {
        if (req.headers['content-type'] !== 'application/json') return send(415, { error: 'Expected JSON.' });
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 4096) return send(413, { error: 'Request too large.' });
          chunks.push(chunk);
        }
        let body;
        try { body = JSON.parse(Buffer.concat(chunks)); }
        catch { return send(400, { error: 'الطلب غير صالح.' }); }
        const current = partners.find(item => item.id === partner.id);
        if (!current) return send(404, { error: 'الشركة غير موجودة.' });
        if (current.suspended) return send(403, { error: 'تم إيقاف الوصول إلى حساب الشركة.' });
        const account = current.account;
        const password = body?.password;
        if (typeof password !== 'string' || password.length > 128) return send(400, { error: 'كلمة المرور غير صالحة.' });
        let credentials = account;
        if (path === '/activate') {
          if (typeof body.token !== 'string' || account?.activationHash !== hash(body.token) || account.activationExpires <= Date.now()) {
            return send(400, { error: invalidInvitation });
          }
          if (password.length < 10 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) ||
            !/[0-9]/.test(password) || !/[\p{P}\p{S}]/u.test(password) || password !== body.confirmation) {
            return send(400, { error: 'تأكد من شروط كلمة المرور وتطابقها.' });
          }
          const salt = secret();
          credentials = { salt, passwordHash: scryptSync(password, salt, 64).toString('hex') };
        } else if ((path === '/access' && string(body.email).toLowerCase() !== current.email) || !account?.passwordHash ||
          !timingSafeEqual(scryptSync(password, account.salt, 64), Buffer.from(account.passwordHash, 'hex'))) {
          return send(401, { error: 'بيانات الدخول غير صحيحة.' });
        }
        const session = secret();
        const age = signedInSessionAge;
        const updated = { ...current, account: { ...credentials, sessionHash: hash(session), sessionExpires: Date.now() + age * 1000 } };
        cookie = 'dawamkom_company=' + session + '; Path=' + companyPrefix + '/; HttpOnly; SameSite=Strict; Max-Age=' + age +
          (hostedDemo ? '; Secure' : '');
        if (path === '/access') {
          const manager = current.workspace.staff.find(person => person.email === current.email && person.status === 'Active' &&
            isGeneralManager(person) && person.account?.passwordHash);
          if (manager && timingSafeEqual(scryptSync(password, manager.account.salt, 64), Buffer.from(manager.account.passwordHash, 'hex'))) {
            const managerSession = secret();
            const account = { ...manager.account };
            addManagerSession(account, hash(managerSession), age);
            updated.workspace = { ...current.workspace, staff: current.workspace.staff.map(person => person.id === manager.id ? {
              ...person, account,
            } : person) };
            cookie = [cookie, employeeSessionCookie(managerSession, companyPrefix, age)];
          }
        }
        await persistPlatform(partners.map(item => item.id === current.id ? updated : item), platformProfile);
        return send(200, { url: companyPrefix + '/' });
      }
      if (path !== '/employee' && !path.startsWith('/api/employee/') &&
          !(req.method==='POST' && applicationSubmitRoute) &&
          !(companyEmployee?.status==='Active' && ['/team-boards','/api/team-boards'].includes(path))) {
        if (!hasCompanyAccess) {
          if (path.startsWith('/api/')) return send(401, { error: 'سجّل الدخول إلى حساب الشركة.' });
          res.writeHead(303, { Location: companyPrefix + '/login', 'Cache-Control': 'no-store' });
          return res.end();
        }
        if (req.method === 'POST' && path === '/logout') {
          if(companyView) {
            res.writeHead(303,{Location:'/super-admin#partners','Cache-Control':'no-store','Set-Cookie':endCompanyView(req,partner.id)});
            return res.end();
          }
          if (!signedIntoCompany) {
            const workspace = structuredClone(partner.workspace);
            const account = workspace.staff.find(person => person.id === companyEmployee.id).account;
            if (account.managerSessions?.includes(sessionHash)) {
              account.managerSessions = account.managerSessions.filter(key => key !== sessionHash);
              if (account.managerSessionExpirations) delete account.managerSessionExpirations[sessionHash];
            } else {
              account.sessionHash = null;
            }
            await persistPlatform(partners.map(item => item.id === partner.id ? { ...item, workspace } : item), platformProfile);
            res.writeHead(303, { Location: companyPrefix + '/employee', 'Cache-Control': 'no-store',
              'Set-Cookie': employeeSessionCookie('', companyPrefix) });
            return res.end();
          }
          const account = { ...partner.account };
          delete account.sessionHash;
          delete account.sessionExpires;
          const key = employeeSessionKey(req);
          const managerSession = key && hash(key);
          const manager = managerSession && partner.workspace.staff.find(person => person.email === partner.email &&
            person.account?.managerSessions?.includes(managerSession));
          const workspace = manager ? { ...partner.workspace, staff: partner.workspace.staff.map(person => person.id === manager.id ? {
            ...person, account: { ...person.account, managerSessions: person.account.managerSessions.filter(item => item !== managerSession) },
          } : person) } : partner.workspace;
          await persistPlatform(partners.map(item => item.id === partner.id ? { ...item, account, workspace } : item), platformProfile);
          const clearCompany = 'dawamkom_company=; Path=' + companyPrefix + '/; HttpOnly; Max-Age=0';
          res.writeHead(303, { Location: companyPrefix + '/login',
            'Set-Cookie': manager ? [clearCompany, employeeSessionCookie('', companyPrefix)] : clearCompany });
          return res.end();
        }
        if (!['/','/team-boards'].includes(path) && !path.startsWith('/api/')) return send(404, { error: 'Page not found.' });
      }
    }
    if (!partner && (path === '/super-admin' || path === '/api/partners' || path === '/api/platform-organization')) {
      if (hostedDemo && !isAdmin(req)) {
        if (path === '/super-admin') {
          res.writeHead(303, { Location: '/admin?next=super-admin', 'Cache-Control': 'no-store' });
          return res.end();
        }
        return send(403, { error: 'Administrator access required.' });
      }
      if (path !== '/super-admin') {
        if (req.method === 'GET') return send(200, { partners: publicPartners(), organization: platformProfile });
        if (req.method !== 'POST') return send(405, { error: 'Method not allowed.' });
        if (req.headers['content-type'] !== 'application/json') return send(415, { error: 'Expected JSON.' });
        let body;
        try {
          let size = 0;
          const chunks = [];
          for await (const chunk of req) {
            size += chunk.length;
            if (size > (path === '/api/partners' ? 4096 : organizationBodyLimit)) return send(413, { error: 'Request too large.' });
            chunks.push(chunk);
          }
          body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch { return send(400, { error: 'Expected JSON.' }); }
        if (path === '/api/platform-organization') {
          let profile;
          try { profile = organizationProfile(body ?? {}, platformProfile); }
          catch (error) { return send(400, { error: error.message }); }
          await persistPlatform(partners, profile);
          return send(200, { partners: publicPartners(), organization: platformProfile });
        }
        if(body?.operation==='view') {
          if(!isAdmin(req))return send(403,{error:'Administrator access required.'});
          const origin=process.env.DAWAMAK_PUBLIC_ORIGIN;
          if(req.headers.origin && origin && req.headers.origin!==new URL(origin).origin)return send(403,{error:'Invalid request origin.'});
          const company=partners.find(item=>item.id===body.id);
          if(!company || company.suspended)return send(404,{error:'Company access is unavailable.'});
          const account={...company.account,adminViewHistory:[...(company.account?.adminViewHistory??[]),{at:new Date().toISOString(),actor:'super-admin'}].slice(-100)};
          await persistPlatform(partners.map(item=>item.id===company.id?{...item,account}:item),platformProfile);
          cookie=beginCompanyView(req,company.id);
          return send(200,{url:'/company/'+company.id+'/'});
        }
        if (body?.operation === 'status' || body?.operation === 'delete') {
          if (body.operation === 'status' && typeof body.suspended !== 'boolean') {
            return send(400, { error: 'حالة الشركة غير صالحة.' });
          }
          if (body.id === demoCompanyId) {
            if (demoCompanyStatus === 'deleted') return send(404, { error: 'الشركة غير موجودة.' });
            const status = body.operation === 'delete' ? 'deleted' : body.suspended ? 'suspended' : 'active';
            await persistPlatform(partners, platformProfile, status);
            return send(200, { partners: publicPartners(), organization: platformProfile });
          }
          const current = partners.find(item => item.id === body.id);
          if (!current) return send(404, { error: 'الشركة غير موجودة.' });
          if (body.operation === 'delete') {
            await persistPlatform(partners.filter(item => item.id !== current.id), platformProfile);
          } else {
            const account = { ...current.account };
            if (body.suspended) {
              delete account.sessionHash;
              delete account.sessionExpires;
            }
            const updated = { ...current, suspended: body.suspended, account };
            await persistPlatform(partners.map(item => item.id === current.id ? updated : item), platformProfile);
          }
          return send(200, { partners: publicPartners(), organization: platformProfile });
        }
        const resend=body?.operation==='resend-activation';
        const manual = body?.operation === 'activation-link'||resend;
        const editing = body?.operation === 'update';
        const pending = manual ? partners.find(item => item.id === body.id && !item.suspended && !item.account?.passwordHash) : null;
        if (manual && !pending) return send(404, { error: 'الشركة غير متاحة للتفعيل.' });
        const details = pending ?? body;
        const name = string(details?.name), email = string(details?.email).toLowerCase(), phone = string(details?.phone);
        const contactName = string(details?.contactName);
        if (!contactName || contactName.length > 120) {
          return send(400, { error: 'أدخل اسم الشخص المخوّل (حتى 120 حرفًا).' });
        }
        if (!name || name.length > 120 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
          phone.length > 40 || !/^[+0-9٠-٩۰-۹().\s-]+$/.test(phone) || (phone.match(/[0-9٠-٩۰-۹]/g)?.length ?? 0) < 7) {
          return send(400, { error: 'Enter a company name, valid email and contact number.' });
        }
        if (editing) {
          const company = partners.find(item => item.id === body.id);
          if (!company) return send(404, { error: 'الشركة غير موجودة.' });
          if (partners.some(item => item.id !== company.id && item.email === email)) {
            return send(409, { error: 'البريد الإلكتروني مرتبط بشركة أخرى.' });
          }
          const profile = { name, email, phone, contactName };
          let account = company.email !== email && !company.account?.passwordHash ? {} : company.account;
          try { account = updatedCompanyCredentials(account, body.password, body.confirmation); }
          catch (error) { return send(400, { error: error.message }); }
          const record = { ...company, ...profile, account, workspace: { ...company.workspace, company: name,
            organization: { ...company.workspace.organization, ...profile } } };
          await persistPlatform(partners.map(item => item.id === company.id ? record : item), platformProfile);
          return send(200, { partners: publicPartners(), organization: platformProfile });
        }
        const origin = invitationOrigin();
        if (!origin) return send(503, { error: 'Configure the public invitation origin.' });
        const existing = partners.find(item => item.email === email);
        if (existing?.account?.passwordHash) return send(409, { error: 'هذه الشركة مفعّلة بالفعل.' });
        const token = secret(), id = existing?.id ?? randomUUID();
        const workspace = existing?.workspace ?? newPartnerWorkspace(name, id);
        const record = { id, name, email, phone, contactName, suspended: existing?.suspended ?? false,
          workspace: { ...workspace, organization: partnerOrganization({ name, email, phone, contactName }, existing?.workspace?.organization) },
          account: { activationHash: hash(token), activationExpires: Date.now() + 48 * 3600000 } };
        const nextPartners = [...partners.filter(item => item.id !== id), record];
        await persistPlatform(nextPartners, platformProfile);
        const url = new URL('/company/' + id + '/activate', origin);
        url.hash = 'activate=' + token;
        const invitation = manual&&!resend ? { url: url.href } : await deliverInvitation({
          email, name: contactName, url: url.href,
          introduction: 'تمت إضافة شركة ' + name + ' إلى دوامكم. فعّل حسابك لإدارة الشركة.',
        });
        if(invitation.delivery==='sent'&&recordActivationEmail(record.account,email))await persistPlatform(nextPartners,platformProfile);
        return send(201, { partners: publicPartners(), organization: platformProfile, invitation });
      }
    }
    if (path === '/admin' || path.startsWith('/admin/')) return await handleAdmin(req, res, url);
    if (!companyRoute && req.method === 'GET' && path === '/') {
      const login = readFileSync(new URL('./public/workspace-login.html', import.meta.url), 'utf8');
      return send(200, privateManagerPreview ? login.replace('id="workspace-demo"', 'id="workspace-demo" hidden') : login, 'text/html');
    }
    if (!companyRoute && path === '/api/workspace-lookup') {
      if (req.method !== 'POST') return send(405, { error: 'Method not allowed.' });
      if (req.headers['content-type'] !== 'application/json') return send(415, { error: 'Expected JSON.' });
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 1024) return send(413, { error: 'Request too large.' });
        chunks.push(chunk);
      }
      let input;
      try { input = JSON.parse(Buffer.concat(chunks)); }
      catch { return send(400, { error: 'Invalid request.' }); }
      const email = string(input?.email).toLowerCase();
      const name = string(input?.name).toLowerCase();
      if ((!email && !name) || (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) || name.length > 120) {
        return send(400, { error: 'Invalid search.' });
      }
      const matches = [];
      for (const company of partners) {
        if (company.suspended || !company.account?.passwordHash) continue;
        const prefix = '/company/' + company.id;
        const companyName = company.workspace.organization?.name || company.name;
        if (email ? company.email === email : companyName.toLowerCase() === name) {
          matches.push({ name: companyName, role: 'admin', url: prefix + '/login' });
        }
        if (email && company.workspace.staff.some(person => person.email === email && person.status === 'Active' && person.account?.passwordHash)) {
          matches.push({ name: companyName, role: 'employee', url: prefix + '/employee' });
        }
      }
      return send(200, { matches });
    }
    const previewRequest = !companyRoute && !isAdmin(req) && path.startsWith('/api/') &&
      !path.startsWith('/api/employee/') && (demos.get(demoSessionId(req))?.expires ?? 0) > Date.now();
    if (!companyRoute && !previewRequest && demoCompanyStatus !== 'active' && (path === '/employee' || path.startsWith('/api/'))) {
      const deleted = demoCompanyStatus === 'deleted';
      const message = deleted ? 'تم حذف الشركة التجريبية.' : 'تم إيقاف الشركة التجريبية.';
      if (path.startsWith('/api/')) return send(deleted ? 404 : 403, { error: message });
      return send(deleted ? 404 : 403, '<!doctype html><html lang="ar" dir="rtl" data-theme="dark"><meta charset="utf-8"><script src="/theme.js"></script><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/theme.css"><main><p>' +
        message + '</p><a href="/super-admin#partners">إدارة الشركات</a></main></html>', 'text/html');
    }
    if (!companyRoute && demoCompanyStatus === 'active' && req.method === 'GET' && path === '/employee.webmanifest') {
      return send(200, appManifest('/employee', '/'), 'application/manifest+json');
    }
    if (req.method === 'GET' && path === '/employee') return send(200, employeePage.replace('<!-- company-workspace-link -->', ''), 'text/html');
    if (path === '/preview-access') {
      res.writeHead(303, { Location: '/demo#staff', 'Cache-Control': 'no-store' });
      return res.end();
    }
    if (req.method === 'GET' && files.has(path)) {
      if (path === '/demo') ({ cookie } = demoWorkspace(req));
      const [file, type] = files.get(path);
      return send(200, staticResponses.get(path)?.raw ?? readFileSync(new URL('./public/' + file, import.meta.url)), type);
    }
    let demo;
    const admin = partner ? true : isAdmin(req);
    if (!partner && !admin && (hostedDemo || previewRequest) && path.startsWith('/api/') && !path.startsWith('/api/employee/')) ({ demo, cookie } = demoWorkspace(req));
    const workspace = partner
      ? { ...partner.workspace, leaveTypes: [...new Set([...(partner.workspace.leaveTypes ?? []), futureAnnualLeave])],
        leaveSettings: { [futureAnnualLeave]: { ...defaultLeaveSettings[futureAnnualLeave] }, ...partner.workspace.leaveSettings },
        organization: partnerOrganization(partner, partner.workspace.organization) }
      : demo?.state ?? state;
    const withPriorDocumentedLeave = person => leaveProfileForCompany(person,partner?.id);
    const employee = partner ? companyEmployee : signedInEmployee(workspace, browser, sessionHash);
    const branchManager = partner && !signedIntoCompany && canManageCompany ? { ...employee,
      branchId: managesBranch(employee, employee.branchId) ? employee.branchId : roleBranches(employee)[0] ?? null } : null;
    const visibleWorkspace = source => ({...(branchManager ? branchWorkspace(source, branchManager) : source),branchAdministratorChoices:branchManager&&canDistributePermissions(source,employee)?source.staff.filter(p=>p.status==='Active'&&isAdministrator(p,source)).map(p=>({id:p.id,name:p.name,nameAr:p.nameAr,nameEn:p.nameEn,role:p.role,status:p.status,roleBranchIds:{[p.role]:roleBranches(p).filter(id=>managesBranch(branchManager,id))}})):undefined,canManageRolePermissions:Boolean(signedIntoCompany||canDistributePermissions(source,employee)),canEditApprovalChains:Boolean(signedIntoCompany||!partner||hasRolePermission(source,employee,'approvalChains')),canViewWalletAccounts:walletCanView,canManageWalletAccounts:walletCanManage,canManageShiftGeofence});
    const walletOwner=Boolean(signedIntoCompany&&!companyView||demo);
    const walletAccess = key => walletOwner || Boolean(partner&&employee&&hasRolePermission(workspace,employee,key));

    const canShareDocuments=Boolean(partner && !companyView && (signedIntoCompany || employee?.status==='Active' &&
      hasRolePermission(workspace,employee,'documents') && hasRolePermission(workspace,employee,'documentsManage')));
    const shiftGeofenceOwner = Boolean(partner && signedIntoCompany && !companyView && hasOwnerGeneralManager(partner));
    const canManageShiftGeofenceAsStaff = Boolean(partner && !companyView && canManageCompany &&
      isGeneralManagerRole(employee?.role) && hasRolePermission(workspace, employee, 'staffEdit'));
    const canViewShiftGeofence = shiftGeofenceOwner || canManageShiftGeofenceAsStaff;
    const canManageShiftGeofence = canViewShiftGeofence && shiftGeofenceAvailable(partner.id);
    const canAccessShiftGeofenceStaff = person => shiftGeofenceOwner ||
      (canManageShiftGeofenceAsStaff && managesBranch(employee, person.branchId));
    const issuerId=signedIntoCompany?null:employee?.id;
    const activeDocumentShares=()=> (workspace.documentShares??[]).filter(share=>share.expiresAt>Date.now());
    const walletCanView = walletAccess('walletAccountsView');
    const walletCanManage = walletAccess('walletAccountsManage');
    const walletScope = partner?.id ?? demoSessionId(req);
    const walletRows = workspace.walletAccounts ?? [];
    const walletList = rows => ({
      accounts:credentialsVault.list(walletScope,rows,walletCanView),canView:walletCanView,canManage:walletCanManage,
      optionalFields:true
    });
    const indexedAttempts = Boolean(partner && storage?.getPunchAttempt);
    const getAttempt = async (staffId, attemptId) => {
      if (!indexedAttempts) return workspace.punchAttempts?.find(row => row.staffId === staffId && row.attemptId === attemptId);
      const staged = punchBatch?.attempts?.findLast(change => change.companyId === partner.id &&
        change.row.staffId === staffId && change.row.attemptId === attemptId);
      return staged?.row ?? await storage.getPunchAttempt(partner.id,staffId,attemptId);
    };
    const saveWorkspace = async (next, attempt) => {
      const changes = attempt && indexedAttempts ? [{companyId:partner.id,row:attempt}] : [];
      if (attempt && !indexedAttempts) {
        const rows = [...(next.punchAttempts ?? [])];
        const index = rows.findIndex(row => row.staffId === attempt.staffId && row.attemptId === attempt.attemptId);
        if (index < 0) rows.push(attempt);
        else rows[index] = attempt;
        next.punchAttempts = rows;
      }
      if (demo) { demo.state = next; return; }
      if (!partner) return persist(next);
      if (punchBatch) {
        const index = punchBatch.partners.indexOf(partner);
        punchBatch.partners[index] = { ...partner, workspace: next };
        punchBatch.attempts.push(...changes);
        punchBatch.changed = true;
        return;
      }
      await persistPlatform(partners.map(item => item.id === partner.id ? { ...item, ...(path==='/api/organization/name'?{name:next.company}:{}), workspace: next } : item), platformProfile, demoCompanyStatus, changes);
    };
    const boardActor = path==='/api/team-boards' && partner && (signedIntoCompany && url.searchParams.get('audience')!=='employee'
      ? {id:'account-owner',name:partner.contactName||partner.name}
      : employee?.status==='Active' ? {id:employee.id,name:employee.nameAr||employee.name} : null);
    const boardPeople = boardActor ? [ ...(workspace.staff??[]).filter(person=>person.status==='Active')
      .map(person=>({id:person.id,name:person.nameAr||person.name})), {id:'account-owner',name:partner.contactName||partner.name} ] : [];
    const boardAccess = (board, id) => board.ownerId === id ? 'owner' :
      Object.hasOwn(board.members, id) ? board.members[id].access ?? 'edit' : 'none';
    const boardNotices = actorId => !actorId?[]:(workspace.teamBoards??[]).flatMap(board=>{
      const member=board.ownerId===actorId?board.ownerMention:board.members?.[actorId];
      return member&&member.access!=='none'?[{id:board.id,name:board.name,at:member.mentionedAt??member.at,noticeId:member.noticeId}]:[];
    });
    const boardSpace = url.searchParams.get('space');
    const taskViewer=boardActor?.id==='account-owner'?null:employee;
    const taskActor=boardActor?.id==='account-owner'?'account-administrator':boardActor?.id;
    const canAssignTask=Boolean(boardActor&&(!taskViewer||hasRolePermission(workspace,taskViewer,'tasks')));
    const workspaceTaskRecords=(source=workspace)=>(source.followUpAssignments??[]).filter(record=>record.snapshot?.workspaceTask&&workspaceTaskParticipant(record,taskActor));
    const workspaceTaskDto=(record,people)=>({
      id:record.itemId,kind:'assigned',title:record.snapshot.name,description:workspaceTaskCanInvite(record,taskActor)?record.snapshot.description:undefined,
      assigneeName:people.get(record.assigneeId)?.nameAr||people.get(record.assigneeId)?.name,
      assigneeNameEn:people.get(record.assigneeId)?.nameEn||people.get(record.assigneeId)?.name,
      due:record.dueOn,stage:ticketWorkflowView(record).stage,
      completedAt:record.completedAt??record.ticketWorkflow?.cancellation?.at,joined:!workspaceTaskCanInvite(record,taskActor),
    });
    function workspaceTaskDirectory(record) {
      const people=record
        ? workspaceTaskCanInvite(record,taskActor)&&!['completed','cancelled'].includes(record.status)
          ? workspaceTaskPeople(workspace,record.snapshot.branchId) : []
        : canAssignTask?workspaceTaskPeople(workspace,null,taskViewer).filter(person=>person.id!==taskActor):[];
      const query=(url.searchParams.get('search')??'').trim().slice(0,150).toLocaleLowerCase();
      const matches=people.filter(person=>[person.name,person.nameAr,person.nameEn].some(name=>name?.toLocaleLowerCase().includes(query)));
      const size=25;
      const page=Math.min(Math.max(1,Math.ceil(matches.length/size)),Math.max(1,Math.trunc(Number(url.searchParams.get('page'))||1)));
      return {people:matches.sort((a,b)=>(a.nameAr||a.name||'').localeCompare(b.nameAr||b.name||'','ar')).slice((page-1)*size,page*size)
        .map(person=>({id:person.id,name:person.nameAr||person.name,nameEn:person.nameEn||person.name})),page,hasMore:page*size<matches.length};
    }
    function myWorkspaceTasks(source=workspace) {
      const people=new Map(source.staff.map(person=>[person.id,person]));
      const mine=(source.personalWorkspaceTasks??[]).filter(task=>task.ownerId===boardActor.id)
        .map(({ownerId,...task})=>({...task,kind:'personal'}));
      mine.push(...workspaceTaskRecords(source).map(record=>workspaceTaskDto(record,people)));
      const projects=(workspace.teamBoards??[]).filter(board=>board.space==='workflow'&&boardAccess(board,boardActor.id)!=='none')
        .flatMap(board=>{
          const stages=new Map(board.items.filter(item=>item.type==='section').map(item=>[item.id,item.text]));
          return board.items.filter(item=>item.type==='note'&&item.flowTask?.assigneeId===boardActor.id)
            .map(item=>({kind:'project',id:item.id,title:item.text,description:item.flowTask.description,
              due:validDate(item.flowTask.due)?item.flowTask.due:'',
              projectId:board.id,project:board.name,stage:stages.get(item.sectionId)??''}));
        });
      const view=url.searchParams.get('view');
      const assignedTickets=taskViewer&&(!view||['all','completed'].includes(view))
        ? followUpItems(source,date(),taskViewer).filter(item=>item.kind==='ticket'&&!item.workspaceTask&&
          item.assignment?.assigneeId===taskViewer.id&&item.status!=='cancelled'&&!followUpReminderDeferred(item))
          .map(item=>({kind:'followup-ticket',id:item.id,title:item.name,due:item.dueOn,
            stage:item.ticketWorkflow?.stage??item.status,completedAt:item.assignment.completedAt}))
        : [];
      mine.push(...assignedTickets);
      const tasks=view==='completed'?mine.filter(task=>task.completedAt):
        [...(view==='projects'?[]:mine.filter(task=>!task.completedAt)),...(view==='personal'?[]:projects)];
      const query=(url.searchParams.get('q')??'').trim().slice(0,250).toLocaleLowerCase();
      const matches=tasks.filter(task=>!query||[task.title,task.project].some(value=>value?.toLocaleLowerCase().includes(query)));
      matches.sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999')||a.title.localeCompare(b.title,'ar'));
      const size=25;
      const pages=Math.max(1,Math.ceil(matches.length/size));
      const page=Math.min(pages,Math.max(1,Math.trunc(Number(url.searchParams.get('page'))||1)));
      return {actor:boardActor,canAssign:canAssignTask,today:date(),total:matches.length,page,pages,tasks:matches.slice((page-1)*size,page*size)};
    }
    const boardPayload = boards => ({
      actor:boardActor,
      people:boardPeople,
      boards:boards.filter(board=>boardAccess(board,boardActor.id)!=='none' &&
        (!['workflow','boards'].includes(boardSpace) || (board.space??'boards')===boardSpace))
        .map(({members,ownerMention,lastSave,...board})=>({...board,owner:boardPeople.find(person=>person.id===board.ownerId)??null,
          ...(lastSave?.by===boardActor.id?{lastSaveId:lastSave.id}:{}),
          access:boardAccess({...board,members},boardActor.id),
          members:Object.keys(members).flatMap(id=>{
            const person=boardPeople.find(person=>person.id===id);
            const access=members[id].access??'edit';
            return person&&(access!=='none'||board.ownerId===boardActor.id)?[{...person,access}]:[];
          }),
          invitedBy:Object.hasOwn(members,boardActor.id) ? boardPeople.find(person=>person.id===members[boardActor.id].by)??null : null})),
    });
    if(req.method==='GET'&&path==='/api/team-boards'){
      if(!boardActor)return send(401,{error:'سجّل الدخول للوصول إلى اللوحات.'});
      if(boardSpace==='tasks'){
        const itemId=url.searchParams.get('taskId');
        const record=itemId?workspaceTaskRecords().find(item=>item.itemId===itemId):null;
        if(itemId&&!record)return send(404,{error:'المهمة غير متاحة.'});
        if(url.searchParams.has('directory'))return send(200,workspaceTaskDirectory(record));
        if(record){
          if(url.searchParams.has('file')){
            const index=url.searchParams.get('file');
            const comment=record.comments.find(message=>message.id===url.searchParams.get('commentId'));
            const file=/^[0-2]$/.test(index)?comment?.attachments?.[Number(index)]:null;
            if(!file)return send(404,{error:'المرفق غير متاح.'});
            const name=encodeURIComponent(file.name.toWellFormed()).replace(/['()]/g,ch=>'%'+ch.charCodeAt(0).toString(16));
            const mode=url.searchParams.get('view')==='inline'?'inline':'attachment';
            res.writeHead(200,{'Content-Type':file.mime,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store',
              'Content-Disposition':mode+"; filename*=UTF-8''"+name});
            return res.end(Buffer.from(file.data,'base64'));
          }
          if(url.searchParams.get('since')===String(record.version))return send(200,{unchanged:true});
          const ticketWorkflow=ticketWorkflowView(record);
          const item={...record.snapshot,assignment:record,ticketWorkflow,status:record.status,dueOn:record.dueOn};
          const thread=employeeFollowUpThread(workspace,item,{id:taskActor});
          const participant=workspaceTaskCanInvite(record,taskActor);
          if(!participant)return send(200,{name:thread.name,version:thread.version,viewerId:thread.viewerId,canReply:thread.canReply,
            canInvite:false,chatOnly:true,comments:thread.comments});
          return send(200,{...thread,description:record.snapshot.description,canInvite:thread.canReply,
            workflowActions:ticketWorkflowActions(record,taskActor,canAssignTask&&(!taskViewer||managesBranch(taskViewer,item.branchId)))});
        }
        return send(200,myWorkspaceTasks());
      }
      if(url.searchParams.get('library')==='templates'){
        return send(200,{templates:(workspace.teamBoardTemplates??[]).filter(t=>t.ownerId===boardActor.id)});
      }
      return send(200,boardPayload(workspace.teamBoards??[]));
    }
    const recruitmentAccess = {view: Boolean(demo || signedIntoCompany || hasRolePermission(workspace, employee, 'recruitmentView')),
      edit: Boolean(demo || signedIntoCompany || hasRolePermission(workspace, employee, 'recruitmentEdit')),
      decide: Boolean(demo || signedIntoCompany || hasRolePermission(workspace, employee, 'recruitmentDecide')),
      evaluatorId: demo || signedIntoCompany ? 'account-owner' : employee?.id ?? ''};
    recruitmentAccess.hire=Boolean(demo||signedIntoCompany||branchManager&&hasRolePermission(workspace,employee,'staffCreate'));
    recruitmentAccess.hireBranches=branchManager?workspace.locations.filter(site=>managesBranch(branchManager,site.id)).map(site=>site.id):null;
    recruitmentAccess.contactAcrossStages = Boolean(!demo && !signedIntoCompany && canManageCompany && employee &&
      recruitmentAccess.view && recruitmentAccess.edit && isGeneralManager(employee));
    const rejectionAlerts=(source,viewer)=>{
      const owner=viewer==='account-owner';
      if(!viewer||!owner&&!hasAdministration(source,employee))return [];
      return recruitmentRejectionAlerts(recruitmentState(source),viewer,{details:owner||recruitmentAccess.view});
    };
    const visitResponseAlerts=source=>recruitmentAccess.view
      ? recruitmentVisitResponseAlerts(recruitmentState(source),recruitmentAccess.evaluatorId,{branches:recruitmentAccess.hireBranches})
      : [];
    const recruitmentSuggestionKey = !demo && partner && (canManageCompany || signedIntoCompany) &&
      recruitmentAccess.view && recruitmentAccess.edit && process.env.DAWAMAK_GEMINI_API_KEY?.trim();
    const recruitmentContactOwners = (source,needsView=false) => (source.staff??[])
      .filter(person=>person.status==='Active' && hasRolePermission(source,person,'recruitmentEdit') &&
        (!needsView || hasRolePermission(source,person,'recruitmentView')))
      .map(({id,name,nameAr})=>({id,name:nameAr||name}));
    const recruitmentAccountOwner = {id:'account-owner',name:demo?'مسؤول المعاينة':partner?.contactName || 'مسؤول الحساب'};
    const recruitmentStageEvaluators = source => [
      recruitmentAccountOwner,
      ...recruitmentContactOwners(source,true),
    ];
    const recruitmentStageAssignees = source => [
      recruitmentAccountOwner,
      ...(source.staff??[]).filter(person=>person.status==='Active'&&hasAdministration(source,person))
        .map(({id,name,nameAr})=>({id,name:nameAr||name})),
    ];
    const recruitmentPayload = source => {
      const data = recruitmentState(source);
      const paginated = url.searchParams.get('view') === 'workspace';
      const campaignId = paginated ? url.searchParams.get('campaign') : null;
      const contactId = paginated ? url.searchParams.get('contact') : null;
      const active = campaignId ? data.campaigns.find(campaign => campaign.id === campaignId) : undefined;
      const ids = new Set(active?.members.map(member=>member.candidateId) ?? []);
      if (contactId) ids.add(contactId);
      const assessments = !paginated || ids.size ? recruitmentEnglishAssessments(data) : null;
      const assigned = new Set(data.campaigns.flatMap(campaign=>campaign.stages.map(stage=>stage.evaluatorId)));
      const stageAssignees = recruitmentStageAssignees(source).filter(person=>recruitmentAccess.edit||assigned.has(person.id));
      const candidates = (paginated ? data.candidates.filter(candidate=>ids.has(candidate.id)) : data.candidates).map(({number,accommodation,identityNumber,...candidate})=>({
        ...candidate,englishAssessment:assessments.get(candidate.id),
        ...(recruitmentAccess.edit?{accommodation}:{}),
        ...(recruitmentAccess.edit&&candidate.id===contactId&&identityNumber?{identityNumber}:{}),
      }));
      const campaigns=data.campaigns.map(({evaluationResets,members,removedMembers,applicationForm,...campaign})=>{
        if (applicationForm) {
          const {id,title,active:published,submissionCount,createdAt,version}=applicationForm;
          campaign.applicationForm={id,title,active:published,submissionCount,createdAt,version};
        }
        return paginated && campaign.id!==campaignId
          ? {...campaign,memberCount:members.length,members:contactId ? members.filter(member=>member.candidateId===contactId) : [],
            removedMembers:contactId ? removedMembers?.filter(member=>member.candidateId===contactId) : undefined}
          : {...campaign,members,removedMembers};
      });
      let contactCount=0;
      const contactCities=new Set();
      if (paginated) for (const item of data.candidates) if (!item.removedFromContactsOn) {
        contactCount++;
        if (item.city) contactCities.add(item.city);
      }
      const summary=paginated ? {version:data.version,criteria:data.criteria,contactCount,serverNow:Date.now(),
        contactCities:[...contactCities].sort((a,b)=>a.localeCompare(b,'ar')),loadedCampaign:active?.id} : data;
      return {...summary, applicationReviews:undefined, contactMerges:undefined, contactDuplicateDismissals:undefined,
        duplicateCounts:recruitmentAccess.edit?contactDuplicateCounts(data):undefined,
        criteriaLibrary:recruitmentCriteria(data), today:date(), sources:{...recruitmentSources,...data.sources}, candidates,campaigns,
        access:recruitmentAccess, importSuggestionsAvailable:Boolean(recruitmentSuggestionKey),
        contactOwners:recruitmentContactOwners(source), stageEvaluators:recruitmentStageEvaluators(source), stageAssignees,
        branches:(source.locations??[]).map(({id,name})=>({id,name}))};
    };
    const approvalActor = signedIntoCompany ? 'account-owner' : branchManager?.id;
    if (req.method === 'GET' && path === '/api/account') {
      if (!signedIntoCompany && !employee) return send(401, { error: 'سجّل الدخول أولًا.' });
      return send(200, signedIntoCompany ? { name: partner.contactName || partner.name, email: partner.email, owner: true, photo: partner.account.photo || '' } :
        { id: employee.id, name: employee.nameAr || employee.name, email: employee.email, owner: false, photo: employee.photo || '', notificationLanguage: employee.account?.notificationLanguage });
    }
    if (req.method === 'GET' && path === '/api/approval-queue') {
      if (!partner || !approvalActor) return send(403,{error:'Administrator access required.'});
      return send(200,approvalQueueSnapshot(workspace,approvalActor,branchManager,url.searchParams.getAll('observed')));
    }
    if (req.method === 'GET' && path === '/api/recruitment') {
      if (!demo && (!partner || (!canManageCompany && !signedIntoCompany) || !recruitmentAccess.view)) return send(403,{error:'لا تملك صلاحية الاطلاع على التوظيف.'});
      const view=url.searchParams.get('view');
      if (view==='contact-duplicates') {
        if (!recruitmentAccess.edit) return send(403,{error:'لا تملك صلاحية مراجعة التكرارات.'});
        return send(200,contactDuplicatePage(recruitmentState(workspace),url.searchParams));
      }
      if (view==='application-reviews') {
        if (!recruitmentAccess.edit) return send(403,{error:'لا تملك صلاحية مراجعة التكرارات.'});
        const result=applicationReviewPage(recruitmentState(workspace),url.searchParams);
        return result?send(200,result):send(404,{error:'حالة المراجعة غير متاحة.'});
      }
      if (view==='application-form') {
        if (!recruitmentAccess.edit) return send(403,{error:'لا تملك صلاحية تعديل نماذج التقديم.'});
        const campaign = recruitmentState(workspace).campaigns.find(item=>item.id===url.searchParams.get('campaign'));
        if (!campaign) return send(404,{error:'الترشيح غير موجود.'});
        return send(200,{form:campaign.applicationForm??null});
      }
      if (view==='contacts') {
        const data=recruitmentState(workspace);
        const result=recruitmentContactPage(data,date(),url.searchParams);
        return send(200,{...result,duplicateCounts:recruitmentAccess.edit?contactDuplicateCounts(data):undefined});
      }
      if (view==='suggestions') {
        const data=recruitmentState(workspace);
        const active=data.campaigns.find(campaign=>campaign.id===url.searchParams.get('campaign'));
        if (!active) return send(404,{error:'الترشيح غير موجود.'});
        const matches=recruitmentSuggestions(data,active,recruitmentEnglishAssessments(data));
        const page=Math.min(Math.max(0,Number.parseInt(url.searchParams.get('page'),10)||0),Math.max(0,Math.ceil(matches.length/50)-1));
        return send(200,{matches:matches.slice(page*50,(page+1)*50),total:matches.length,page});
      }
      if (view==='directory') {
        if (!recruitmentAccess.edit) return send(403,{error:'لا تملك صلاحية تعديل التوظيف.'});
        const key=url.searchParams.get('phone');
        const contacts=recruitmentState(workspace).candidates.filter(item=>!item.removedFromContactsOn&&(!key||recruitmentContactPhoneKeys(item).includes(key)))
          .map(({id,name,phone,number,phone2,source})=>({id,name,phone:phone||number,phone2,source}));
        return send(200,{contacts});
      }
      return send(200,recruitmentPayload(workspace));
    }
    if (req.method === 'GET' && path === '/api/state') {
      const view = url.searchParams.get('view');
      const month = url.searchParams.get('month');
      const payrollMonth = view==='payroll' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? '') ? month : undefined;
      const scoped = visibleWorkspace(demo?.state ?? workspace);
      const visible = publicState(managerWorkspaceView(scoped, view, employee, signedIntoCompany || Boolean(demo) || !partner,payrollMonth));
      if (partner?.id === '7387c1fa-9b73-4e33-b39e-135b0ee306de') {
        visible.staff = visible.staff.map(withPriorDocumentedLeave);
      }
      const today = visible.today;
      const managerView = managerStateViews.includes(view) ? payrollMonth ? 'payroll:'+payrollMonth : view : undefined;
      return send(200, { ...visible, admin, isCompanyOwner: Boolean(signedIntoCompany), canManageCompany, managerView,
        managerNav: managerView ? {openTickets:activeFollowUpTicketCount(followUpItems(scoped,today)),
          expiredDocuments:(scoped.documents??[]).filter(document=>document.expiresOn && document.expiresOn<today).length} : undefined });
    }
    if (req.method === 'GET' && path === '/api/leave-cancellation/payroll-impact') {
      if (!signedIntoCompany && !hasRolePermission(workspace, employee, 'requests'))
        return send(403, {error:'This action is not allowed by your role permissions.'});
      const source = demo?.state ?? workspace;
      const request = visibleWorkspace(source).requests.find(item => item.id === url.searchParams.get('id'));
      if (request?.status !== 'Approved' || !source.leaveTypes.includes(request.type))
        return send(404, {error:'This request cannot be updated.'});
      const first = request.date.slice(0,7), last = (request.end ?? request.date).slice(0,7);
      const months = request.type === 'Unpaid leave' ? (source.payrollRuns ?? []).filter(run =>
        run.status === 'Approved' && run.month >= first && run.month <= last &&
        run.entries.some(entry => entry.staffId === request.staffId && (entry.adjustments ?? []).some(adjustment =>
          adjustment.category === 'unpaid' && adjustment.amount > 0 && !adjustment.removedAt)
        )).map(run => run.month).sort() : [];
      return send(200,{months});
    }
    if (req.method === 'GET' && path === '/api/leave-balances/adjustments') {
      if (!partner || (!signedIntoCompany && !hasRolePermission(workspace, employee, 'staffEdit')))
        return send(403, {error:'Employee editing permission is required.'});
      const person = visibleWorkspace(workspace).staff.find(item => item.id === url.searchParams.get('staffId'));
      if (!person) return send(404, {error:'Employee not found.'});
      const names = new Map(workspace.staff.map(item => [item.id, item.nameAr || item.name]));
      const adjustments = (person.leaveBalanceAdjustments ?? []).slice(-30).reverse().map(({id, at, days, note, actor}) =>
        ({id, at, days, note, actor: actor === 'account-owner' ? null : names.get(actor) ?? ''}));
      const settlement = person.leaveSettlement;
      return send(200, {adjustments, settlement: settlement && {date:settlement.date, balance:settlement.balance,
        at:settlement.at, note:settlement.note, actor:settlement.actor === 'account-owner' ? null : names.get(settlement.actor) ?? ''}});
    }
    if (req.method === 'GET' && path === '/api/attendance/punch-attempts') {
      if (!partner || (!signedIntoCompany && !(branchManager && hasRolePermission(workspace,employee,'reports'))))
        return send(403,{error:'Attendance reports access required.'});
      const q = url.searchParams, day = q.get('date') ?? date(), branchId = q.get('branchId'), staffId = q.get('staffId');
      const outcome = q.get('outcome'), dateField = q.get('dateField') ?? 'captured';
      const offset = Number(q.get('offset') ?? 0), limit = Number(q.get('limit') ?? 50);
      if (!validDate(day) || (outcome && !['accepted','rejected','observed'].includes(outcome)) ||
          !['captured','received'].includes(dateField) || !Number.isSafeInteger(offset) || offset < 0 ||
          !Number.isInteger(limit) || limit < 1 || limit > 200 || (staffId?.length??0)>100 || (branchId?.length??0)>100)
        return send(400,{error:'Invalid attendance filters.'});
      if (branchManager && branchId && !managesBranch(branchManager,branchId)) return send(403,{error:'Branch access required.'});
      const branchIds = branchId ? [branchId] : branchManager ? roleBranches(branchManager) : null;
      const filters = {date:day,dateField,branchIds,staffId,outcome,offset,limit};
      const result = indexedAttempts ? await storage.listPunchAttempts(partner.id,filters) :
        listLocalPunchAttempts(workspace.punchAttempts ?? [],filters);
      return send(200,{attempts:result.attempts.map(visibleAttempt),total:result.total,offset,limit});
    }
    if (req.method === 'GET' && path === '/api/attendance/rejected-attempts') {
      if (!partner || (!signedIntoCompany && !branchManager)) return send(403, {error:'Attendance access required.'});
      const day = url.searchParams.get('date');
      if (!validDate(day)) return send(400, {error:'Choose a valid date.'});
      const attempts = (workspace.rejectedPunchAttempts ?? []).filter(attempt => attempt.date === day &&
        (!branchManager || managesBranch(branchManager, attempt.branchId)));
      return send(200, {attempts});
    }
    if (req.method === 'GET' && path === '/api/staff/termination-mail-recipients') {
      if(partner ? !signedIntoCompany&&!branchManager : !admin&&!demo)return send(403,{error:'Employment termination access required.'});
      const staffId=url.searchParams.get('staffId');
      if(branchManager){
        try{authorizeBranchAction(workspace,branchManager,'/api/staff/remove',{staffId});}
        catch{return send(403,{error:'Employment termination access required.'});}
      }
      if(!workspace.staff.some(person=>person.id===staffId&&person.status!=='Removed'))return send(404,{error:'Employee not found.'});
      return send(200,{enabled:workspace.employmentMailSettings?.enabled===true,recipients:employmentMailRecipients(workspace,staffId)});
    }

    if (req.method==='GET' && path==='/api/documents/shares') {
      if (!canShareDocuments) return send(403,{error:'ليست لديك صلاحية مشاركة المستندات.'});
      const shares=activeDocumentShares().filter(share=>signedIntoCompany||share.issuerId===issuerId)
        .flatMap(share=>{
          const documents=sharedWalletDocuments(workspace,share);
          return documents.length?[{id:share.id,expiresAt:share.expiresAt,names:documents.map(document=>document.name)}]:[];
        });
      return send(200,{shares});
    }
    if (req.method === 'GET' && path === '/api/documents/list') {
      if (!partner || (!signedIntoCompany && !hasDocumentWalletAccess(workspace, employee))) {
        return send(403, {error: 'ليست لديك صلاحية عرض ملفات محفظة المستندات.'});
      }
      const branch = !signedIntoCompany && employee &&
        (managesBranch(employee, employee.branchId) ? employee.branchId : roleBranches(employee)[0]);
      const lead = documentReminderDays(effectiveNotificationSettings(workspace, branch));
      const today = Date.parse(date() + 'T00:00:00Z');
      const branchNames = new Map(workspace.locations.map(({id,name}) => [id,name]));
      const documents = (workspace.documents ?? []).map(({id,name,mime,expiresOn,branchId,reminderOn}) => {
        const days = (Date.parse(expiresOn + 'T00:00:00Z') - today) / 86400000;
        const expiry = days < 0 ? 'expired' : days <= lead ? 'soon' : null;
        return {id,name,mime,expiresOn,expiry,expiryStatus:documentExpiryStatus(expiresOn,date(),lead,reminderOn),branchId,branchName:branchNames.get(branchId)};
      });
      return send(200, {documents, canView:signedIntoCompany || hasRolePermission(workspace,employee,'documents'),
        canManage:signedIntoCompany || hasRolePermission(workspace,employee,'documentsManage')});
    }
    if (req.method === 'GET' && path === '/api/wallet-accounts') {
      if (!walletCanView&&!walletCanManage) return send(403,{error:'ليست لديك صلاحية الحسابات.'});
      if (!credentialsVault||!walletScope) return send(503,{error:'الحسابات غير متاحة حاليًا.'});
      if (url.searchParams.has('password')) {
        if (!walletCanView) return send(403,{error:'ليست لديك صلاحية عرض بيانات الحساب.'});
        const row=walletRows.find(item=>item.id===url.searchParams.get('id'));
        if(!row)return send(404,{error:'الحساب غير موجود.'});
        return send(200,{password:credentialsVault.password(walletScope,row)});
      }
      return send(200,walletList(walletRows));
    }
    if (req.method === 'GET' && path === '/api/documents') {
      if (partner && !signedIntoCompany && !hasRolePermission(workspace,employee,'documents')) return send(404, {error:'Document not found.'});
      const document = visibleWorkspace(demo?.state ?? workspace).documents?.find(item => item.id === url.searchParams.get('id'));
      if (!document) return send(404, { error: 'Document not found.' });
      return sendWalletDocument(res,document,url.searchParams.get('view')==='1');
    }
    if(req.method==='GET'&&['/api/follow-up/attachment','/api/employee/follow-up/attachment'].includes(path)){
      const own=path.startsWith('/api/employee/');
      if(own&&!employee)return send(403,{error:'Follow-up centre permission is required.'});
      const items=own?followUpItems(workspace,date(),employee):followUpItems(visibleWorkspace(demo?.state??workspace),date());
      const item=items.find(i=>i.id===url.searchParams.get('itemId'));
      if(own&&!item&&!hasRolePermission(workspace,employee,'tasks'))return send(403,{error:'Follow-up centre permission is required.'});
      if(own&&item&&(!canReadEmployeeFollowUpThread(item,employee)||item.kind!=='ticket'&&!hasRolePermission(workspace,employee,'tasks')))return send(404,{error:'Attachment not found.'});
      const attachment=item?.assignment?.comments?.find(c=>c.id===url.searchParams.get('commentId'))?.attachment;
      if(!attachment)return send(404,{error:'Attachment not found.'});
      const preview=url.searchParams.get('view')==='inline'&&['application/pdf','image/png','image/jpeg'].includes(attachment.mime);
      res.writeHead(200,{'Content-Type':attachment.mime,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store','Content-Disposition':(preview?'inline':'attachment')+"; filename*=UTF-8''"+encodeURIComponent(attachment.name.toWellFormed()).replace(/['()]/g,c=>'%'+c.charCodeAt(0).toString(16))});
      return res.end(Buffer.from(attachment.data,'base64'));
    }
    if (req.method === 'GET' && path === '/api/payroll-attachment') {
      const run = visibleWorkspace(demo?.state ?? workspace).payrollRuns?.find(item => item.month === url.searchParams.get('month'));
      const entry = run?.entries.find(item => item.staffId === url.searchParams.get('staffId'));
      const attachment = entry?.adjustments.find(item => item.id === url.searchParams.get('id') && !item.removedAt)?.attachment;
      if (!attachment) return send(404, { error: 'Attachment not found.' });
      res.writeHead(200, { 'Content-Type': attachment.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
        'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(attachment.name.toWellFormed()).replace(/['()]/g, character => '%' + character.charCodeAt(0).toString(16)) });
      return res.end(Buffer.from(attachment.data, 'base64'));
    }
    if (req.method === 'GET' && path === '/api/issued-reports') {
      const report = visibleWorkspace(demo?.state ?? workspace).issuedReports?.find(item => item.id === url.searchParams.get('id'));
      if(!report)return send(404, { error: 'Report not found.' });
      const {exportReceipt,...document}=report;
      return send(200,document);
    }
    if (req.method === 'GET' && path === '/api/requests') {
      const source = demo?.state ?? workspace;
      const view = url.searchParams.get('view');
      const now = Date.now();
      const listing = view === 'page' || view === 'detail';
      const staff = listing && branchManager ? source.staff.filter(person => staffInManagerScope(person,branchManager)) : source.staff;
      const staffIds = listing && branchManager ? new Set(staff.map(person => person.id)) : null;
      const current = listing ? {...source, staff,
        requests: staffIds ? source.requests.filter(item => staffIds.has(item.staffId)) : source.requests}
        : visibleWorkspace(source);
      const devices = deviceRequestInbox(current, employee, signedIntoCompany,view!=='summary');
      const reviewer = signedIntoCompany
        ? source.staff.find(person => person.email?.toLowerCase() === partner?.email?.toLowerCase() && person.email && eligibleApprover(person,source))
        : employee;
      const requestReview={deviceReviewerId:employee?.id,reviewerId:eligibleApprover(reviewer,source)?reviewer.id:undefined,
        companyReviewer:signedIntoCompany};
      if (view === 'detail') {
        const id = url.searchParams.get('id');
        const browser = url.searchParams.get('browser') === '1';
        const item = browser ? browserRequestRows(devices).find(item => item.id === id)
          : current.requests.find(item => item.id === id);
        if (!item) return send(404, {error:'Request not found.'});
        const person = current.staff.find(person => person.id === item.staffId);
        const leaveApproval = !browser && person ? annualLeaveApprovalPreview(
          partner?.id === '7387c1fa-9b73-4e33-b39e-135b0ee306de' ? withPriorDocumentedLeave(person) : person,
          date(now), source.requests.filter(request => request.staffId === item.staffId).map(request => ({...request,status:requestStatus(request,now)})),
          {...item,status:requestStatus(item,now)}) : undefined;
        return send(200, {item: browser ? item : requestSummary(item, source, now), leaveApproval});
      }
      if (view === 'page') {
        const rows = current.requests.map(item => ({...item, status: requestStatus(item,now),
          approverId: item.status === 'Pending' ? currentApprover(item) : item.decidedBy,
          approverRole: approvalRole(currentApprover(item)), attachmentName: item.attachment?.name}));
        const page = managerRequestPage(rows.concat(browserRequestRows(devices)), current.staff, source.leaveTypes, url.searchParams);
        if (!page) return send(400, {error:'Invalid requests page.'});
        const requests = new Map(current.requests.map(item => [item.id, item]));
        page.rows = page.rows.map(row => {
          const request = !row.browser && requests.get(row.id);
          return request ? requestListRow(requestSummary(request, source, now)) : row;
        });
        return send(200, {...page,review:requestReview});
      }
      return send(200, { shiftGeofenceAlerts:visibleShiftGeofenceAlerts(source,employee,now),
        recruitmentRejections:rejectionAlerts(source,signedIntoCompany||demo?'account-owner':employee?.id),
        recruitmentVisitResponses:visitResponseAlerts(source),
        teamBoardInvites:boardNotices(signedIntoCompany?'account-owner':employee?.id), payrollAlerts:payrollAlerts(source,employee), documentAlerts:documentAlerts(demo?.state??workspace,date(),signedIntoCompany?null:employee),requests: view === 'summary' ?
          current.requests.filter(item => requestStatus(item,now) === 'Pending').map(item => {
            const {id, staffId, type, excuseType, status, submittedAt, submittedOn, approverId, approverIds, approvalSteps} = requestSummary(item, source, now);
            return {id, staffId, type, excuseType, status, submittedAt, submittedOn, approverId, approverIds, approvalSteps: approvalSteps ? [] : undefined};
          }) : current.requests.map(item=>requestSummary(item,source)), leaveTypes: current.leaveTypes,
        residencyAlerts: residencyAlerts(current,date(),signedIntoCompany?null:employee),
        followUpCommentAlerts:followUpCommentAlerts(source,date(),employee,signedIntoCompany).filter(item=>!item.workspaceTask),
        ticketWorkflowNotices:visibleTicketNotices(source,date(),signedIntoCompany?null:employee),
        followUpAlerts:followUpItems(current,date()).filter(i=>i.status!=='completed'&&(signedIntoCompany?i.overdue&&!followUpReminderDeferred(i)||i.assignment?.closureRequest:i.assignment?.assigneeId===employee?.id&&!followUpReminderDeferred(i)||i.assignment?.mentionIds?.includes(employee?.id)||(canManageTicketClosure(i.assignment,employee?.id)&&i.assignment?.closureRequest))).map(i=>({id:i.id,name:i.name,overdue:i.overdue,dueOn:i.dueOn,at:i.assignment?.closureRequest?.at??i.assignment?.assignedAt,version:i.assignment?.version??0,mentioned:!signedIntoCompany&&i.assignment?.mentionIds?.includes(employee?.id),closureRequested:Boolean(i.assignment?.closureRequest&&(signedIntoCompany||canManageTicketClosure(i.assignment,employee?.id))),receivable:!signedIntoCompany&&hasRolePermission(workspace,employee,'tasks')&&i.assignment?.assigneeId===employee?.id&&i.status==='new'})),
        deviceRequests: devices.deviceRequests, deviceHistory: view === 'summary' ? undefined : devices.deviceHistory, ...requestReview,
        staff: current.staff.map(({ id, name, nameAr, nameEn, jobTitle, managerId, branchId }) => ({ id, name, nameAr, nameEn, jobTitle, managerId, branchId })) });
    }
    if (req.method === 'GET' && (path.startsWith('/api/request-attachment/') || path.startsWith('/api/employee/request-attachment/'))) {
      const employeeRoute = path.startsWith('/api/employee/');
      const requestId = path.split('/').at(-1);
      let attachment;
      if (employeeRoute) {
        const request = employee && workspace.requests.find(item => item.id === requestId);
        if (request?.attachment) {
          const person = workspace.staff.find(item => item.id === request.staffId);
          const inScope = !branchManager || (person && managesBranch(branchManager,person.branchId));
          const directReport = canReviewTeam(employee,workspace) && isDirectReport(person,employee);
          if (request.staffId === employee.id || (inScope && (directReport ||
            canReviewPendingTeamRequest(workspace,employee,request,directReport,Date.now())))) {
            attachment = request.attachment;
          }
        }
      } else {
        attachment = visibleWorkspace(demo?.state ?? workspace).requests.find(item => item.id === requestId)?.attachment;
      }
      if (!attachment) return send(404, { error: 'Attachment not found.' });
      const filename = encodeURIComponent(attachment.name.toWellFormed()).replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16));
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': "attachment; filename*=UTF-8''" + filename,
        'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      return res.end(Buffer.from(attachment.data, 'base64'));
    }
    if (req.method === 'GET' && path === '/api/employee/team-attendance') {
      if (!employee || !canReviewTeam(employee,workspace)) return send(403,{error:'Team access required.'});
      const day = url.searchParams.get('date');
      if (!validDate(day) || day > date()) return send(400,{error:'Choose today or an earlier date.'});
      const people = canManageCompany ? visibleWorkspace(workspace).staff : workspace.staff.filter(person =>
        isDirectReport(person,employee) && (!branchManager || managesBranch(branchManager,person.branchId)));
      const metricStaff = people.filter(person => person.status === 'Active');
      return send(200,teamAttendanceSummary(workspace,employee,metricStaff,branchManager,signedIntoCompany,day,Date.now()));
    }
    const activeShiftGeofence = () => {
      if (!shiftGeofenceAvailable(partner.id)) return {enabled:false,geofence:null};
      const now = Date.now(), today = date(now);
      const windows = employeePunchWindows(workspace,employee,today);
      const {openPunch} = punchSession(workspace.punches.filter(item => item.staffId === employee.id),windows,now,today);
      return currentShiftGeofence(workspace,employee,partner.id,sessionHash,now,today,openPunch,windows);
    };
    if (req.method === 'GET' && path === '/api/shift-geofence/staff') {
      if (!canViewShiftGeofence) return send(403,{error:'General Manager access required.'});
      const staffId = url.searchParams.get('staffId');
      const person = workspace.staff.find(item => item.id === staffId);
      if (!person) return send(404,{error:'Employee not found.'});
      if (!canAccessShiftGeofenceStaff(person)) return send(403,{error:'This action is outside your branch permissions.'});
      const cutoff = Date.now() - geofenceAlertRetention;
      const interruptions = (workspace.shiftGeofenceInterruptions ?? []).filter(entry => entry.staffId === staffId && entry.observedAt >= cutoff)
        .sort((a,b) => b.observedAt - a.observedAt)
        .map(({id,observedAt,siteName,siteNameEn}) => ({id,createdAt:new Date(observedAt).toISOString(),siteName,siteNameEn}));
      return send(200,{enabled:Boolean(shiftGeofenceConsentVersion(person)),interruptions});
    }
    if (req.method === 'GET' && path === '/api/employee/shift-geofence') {
      if (!partner || !employee || !sessionHash) return send(401,{error:'Employee sign-in required.'});
      if (!shiftGeofenceCapability(req)) return send(200,{enabled:false,geofence:null});
      const {enabled,consentVersion,geofence} = activeShiftGeofence();
      return send(200,{enabled,consentVersion,geofence});
    }
    if (req.method === 'GET' && path === '/api/employee/session') {
      if (!employee) return send(401, { pending: Boolean(browser && workspace.staff.some(person => person.account?.pendingBrowser === browser)) });
      const today = date();
      const now = Date.now();
      const punchWindows = employeePunchWindows(workspace, employee, today);
      const ownPunches = workspace.punches.filter(entry => entry.staffId === employee.id);
      const {lastPunch, openPunch, nextPunch, departureClosesAt} = punchSession(ownPunches, punchWindows, now, today);
      const nextTiming = punchTiming(punchWindows, now, nextPunch, openPunchShift(punchWindows, openPunch), openPunch);
      const punchDay = punchScheduleDay(today, nextTiming.shiftStart);
      const punchFromAnywhere = allowsScheduledPunchAnywhere(workspace, employee, punchDay);
      const punchLocationRules = Object.fromEntries([today,shiftDayBy(today,-1)].map(day => [day,{
        anywhere:allowsScheduledPunchAnywhere(workspace,employee,day),
        sites:punchLocations(workspace,employee.id,day).map(({latitude,longitude,radius}) => ({latitude,longitude,radius})),
      }]));
      const midnight = Date.parse(today + 'T00:00:00+03:00');
      const shifts = (employee.attendanceExempt ? [] : [shiftDayBy(today, -1), today]).flatMap(day => effectiveRanges(workspace, employee, day))
        .filter(shift => periodPunchWindow(shift.period,shift.start,shift.end).departureEnd >= midnight)
        .sort((a, b) => a.start - b.start);
      const openShiftStart = openPunchShift(punchWindows, openPunch);
      const shift = shifts.find(item => item.start === openShiftStart) ?? shifts.find(item => item.end > now) ?? shifts.at(-1);
      const flexibleTotals = flexibleDayTotals(ownPunches, today, now,
        shift && isFlexiblePeriod(shift.period) ? shift : undefined);
      const scheduledPeriods = shifts.filter(item => item.assignment.date === today || item.end > now || item.start === openShiftStart)
        .map(({ period, start, end }) => ({ name: period.name, nameEn: period.nameEn, start, end, duration: period.duration, flexible: isFlexiblePeriod(period) }));
      const shiftStartsAt = shift ? new Date(shift.start).toISOString() : null;
      const shiftEndsAt = shift?.end ?? null;
      const readAttendance = attendanceReader(workspace,employee,ownPunches);
      const todayAttendance = readAttendance(today,now);
      const firstArrivalWindow = !todayAttendance.leave && !todayAttendance.holidays.length && !employee.attendanceExempt
        ? todayAttendance.shifts.find(item=>item.period && !item.arrivalExcused && !item.duringWorkExcused) : undefined;
      const arrivalOpensAt = firstArrivalWindow?.arrivalStart ?? null;
      const arrivalClosesAt = firstArrivalWindow ? firstArrivalWindow.arrivalEnd + 1 : null;
      const overnightShift = !shift || shift.assignment.date !== today || now < shift.start
        ? punchWindows.findLast(window => window.start < midnight && window.departureEnd >= midnight) : undefined;
      const overnightAttendance = overnightShift ? readAttendance(shiftDayBy(today,-1),now) : null;
      const ownRequests = workspace.requests.filter(item => item.staffId === employee.id).reverse();
      const linkedId = url.searchParams.get('ownRequestId');
      const linkedRequest = linkedId && ownRequests.find(item => String(item.id) === linkedId);
      const linkedBrowser = linkedId && !linkedRequest && workspace.browserRequestHistory?.find(item =>
        item.staffId === employee.id && String(item.requestId) === linkedId);
      const staffById = new Map(workspace.staff.map(person => [person.id, person]));
      const approvalTrace = request => {
        const decisionName = {name:'قرار الطلب', nameEn:'Request decision'};
        const system = {name:'النظام', nameEn:'System'};
        if (request.autoApproved) return [{...system, status:'Approved', at:request.decidedAt}];
        const stageName = id => {
          const person = staffById.get(id), role = approvalRole(id);
          return {name:role || person?.nameAr || person?.name || person?.nameEn || '—', nameEn:role || person?.nameEn || person?.name || person?.nameAr || '—'};
        };
        const decision = entry => {
          const actor = entry.accountOwnerAction ? {name:'مالك الحساب',nameEn:'Account owner'}
            : entry.approverId === 'system' ? system : staffById.has(entry.approverId) ? stageName(entry.approverId) : null;
          return {status:entry.status, at:entry.at, ...(actor && actor.name !== '—' ? {actorName:actor.name, actorNameEn:actor.nameEn} : {})};
        };
        const history = (request.approvalHistory ?? []).filter(entry => ['Approved','Declined'].includes(entry.status));
        if (!request.approvalSteps?.length) {
          if (history.length) return history.map(entry => ({...decisionName, ...decision(entry)}));
          if (request.decidedBy && ['Approved','Declined'].includes(request.status)) {
            return [{...decisionName, ...decision({approverId:request.decidedBy, status:request.status, at:request.decidedAt})}];
          }
          return [];
        }
        const current = request.approvalIndex ?? 0;
        return request.approvalSteps.map((id, index) => {
          const entry = history.find(item => item.stepIndex === index || (item.stepIndex === undefined && item.approverId === id));
          const name = stageName(id);
          if (entry) return {...name, ...decision(entry)};
          if (request.status === 'Pending' && index >= current) return {...name, status:index === current ? 'Pending' : 'Waiting'};
          const stopped = (request.status === 'Declined' && index > current) || (request.status === 'Cancelled' && index >= current);
          return {...name, status:stopped ? 'Not reached' : 'Not recorded'};
        });
      };
      const displayRequest = request => {
        const {id,type,date,end,status,submittedOn,submittedAt,loanAmount,repaymentInstallments,periodId,periodName,punchSiteName,note,rejectionNote,decidedAt,autoApproved,periodCorrections,excuseType,excuseTime} = request;
        return { id,type,date,end,status,submittedOn,submittedAt,loanAmount,repaymentInstallments,periodId,periodName,punchSiteName,note,rejectionNote,decidedAt,autoApproved,periodCorrections,excuseType,excuseTime,
          ...(request.attachment ? {attachmentName:request.attachment.name} : {}),
          approvalSteps:approvalTrace(request),
        };
      };
      const homeRequests = ownRequests.flatMap(request => {
        const status = requestStatus(request, now);
        const resolvedAt = status === 'Cancelled' && request.status === 'Pending'
          ? requestTimestamp(request.approvalStepStartedAt ?? request.submittedAt, request.submittedOn) + 3 * dayMilliseconds
          : requestTimestamp(request.decidedAt, request.submittedOn);
        return status === 'Pending' || (['Approved', 'Declined', 'Cancelled'].includes(status) && now - resolvedAt < 7 * dayMilliseconds)
          ? [displayRequest({ ...request, status })] : [];
      });
      const team = canReviewTeam(employee,workspace) ? new Map(workspace.staff.filter(person => isDirectReport(person, employee) &&
        (!branchManager || managesBranch(branchManager, person.branchId)))
        .map(person => [person.id, person])) : new Map();
      const scopedRequests = visibleWorkspace(workspace).requests;
      const teamRequestCard = request => {
        const {id,staffId,approvalIndex,type,date,end,status,submittedOn,submittedAt,note,loanAmount,repaymentInstallments,periodId,periodName,punchSiteName,proposedIn,proposedOut,periodCorrections,correctionReason,excuseType,excuseTime,
          autoApproved,decidedAt,rejectionNote} = request;
        const person = staffById.get(staffId);
        return {id,staffId,approvalIndex,type,date,end,status,submittedOn,submittedAt,note,loanAmount,repaymentInstallments,periodId,periodName,punchSiteName,proposedIn,proposedOut,periodCorrections,correctionReason,excuseType,excuseTime,
          autoApproved,decidedAt,rejectionNote,approvalSteps:approvalTrace(request),
          ...(request.attachment?.name ? {attachmentName:request.attachment.name} : {}),
          leaveApproval:annualLeaveApprovalPreview(withPriorDocumentedLeave(team.get(staffId) ?? person),today,workspace.requests,{id,staffId,type,date,end,status}),
          employee:person?.nameAr || person?.name};
      };
      const teamRequests = scopedRequests.filter(request =>
        canReviewPendingTeamRequest(workspace,employee,request,team.has(request.staffId),now) ||
        (request.status === 'Approved' && team.has(request.staffId) &&
          workspace.leaveTypes.includes(request.type) && (request.end ?? request.date) >= today))
        .reverse().map(teamRequestCard);
      const teamRequestHistory = scopedRequests.filter(request => team.has(request.staffId))
        .slice(-30).reverse().map(request => teamRequestCard({...request, status:requestStatus(request, now)}));
      const metricStaff = canReviewTeam(employee,workspace) ? (canManageCompany ? visibleWorkspace(workspace).staff : [...team.values()]).filter(person=>person.status==='Active') : [];
      const teamSummary = canReviewTeam(employee,workspace) ? teamAttendanceSummary(workspace,employee,metricStaff,branchManager,signedIntoCompany,today,now) : null;
      const sitePicker = req.headers['x-dawamkom-request-sites']==='1';
      return send(200, { staffId:employee.id, name: employee.nameAr || employee.name, today, leaveTypes: activeLeaveTypes(workspace,employee), attendanceTypes: requestAttendanceTypes(workspace,employee,sitePicker), permissionRequestTypes:permittedAttendanceExcuses(workspace,employee),
        excuseTypes:excuseTypes.filter(excuseType=>employeeRequestEnabled(workspace,employee,requestDisplayType({type:'Attendance excuse',excuseType}))), excuseReasons, correctionReasons,
        ...(sitePicker && employeeRequestEnabled(workspace,employee,punchSiteChange) ? {availablePunchSites:requestPunchSites(workspace)} : {}),
        availablePeriods: requestPeriods(workspace,employee),
        company: workspace.company, companyNameEn: workspace.organization?.nameEn, jobTitle: employee.jobTitle, email: employee.email, joinDate: employee.joinDate,
        notificationLanguage: employee.account?.notificationLanguage,
        nameAr: employee.nameAr, nameEn: employee.nameEn, photo: employee.photo || '',
        encouragement: encouragementSettings(workspace, employee.branchId),
        profile: { phone: employee.phone, birthDate: employee.birthDate, nationality: employee.nationality,
          gender: employee.gender, identityNumber: employee.identityNumber, residencyExpiryDate:employee.residencyExpiryDate, address: employee.address,
          salary: employee.salary ? { monthlyBase: employee.salary.monthlyBase,
            monthlyAllowances: employee.salary.monthlyAllowances, monthlyOtherAllowances: employee.salary.monthlyOtherAllowances, currency: employee.salary.currency } : null },
        leaveBalance: (() => {
          const requests = workspace.requests.map(item => ({ ...item, status: requestStatus(item, now) }));
          const balance = annualLeaveBalance(employee, today, requests, workspace.leavePreferences);
          if (!balance) return null;
          const cumulative = availableAnnualLeaveSinceHire(withPriorDocumentedLeave(employee), today, requests);
          return { ...balance, available:cumulative?.available ?? null };
        })(),
        ownLeaveRequests: employeeLeaveHistory(employee, ownRequests, workspace.leaveTypes, now),
        priorDocumentedLeaveDays: withPriorDocumentedLeave(employee).priorDocumentedLeaveDays,
        cancellableLeaves: requestCancellableLeaves(workspace,employee,today,now),
        pushPublicKey,
        attendanceReminders: visibleAttendanceReminders(workspace,employee,now),
        shiftGeofenceAlerts: visibleShiftGeofenceAlerts(workspace,employee,now),
        ...(partner && shiftGeofenceCapability(req) ? {shiftGeofence:(() => {
          const {enabled,consentVersion,geofence} = currentShiftGeofence(workspace,employee,partner.id,sessionHash,now,today,openPunch,punchWindows);
          return {enabled,consentVersion,geofence};
        })()} : {}),
        manager: workspace.staff.find(person => person.id === employee.managerId && person.status !== 'Removed')?.name,
        recentPunches: workspace.punches.filter(entry => entry.staffId === employee.id).slice(-15).reverse()
          .map(({ kind, time }) => ({ kind, time })),
        shiftStartsAt, shiftEndsAt, scheduledPeriods, punchWindows, openShiftStart, arrivalOpensAt, arrivalClosesAt, departureClosesAt:openPunch ? departureClosesAt : null, serverNow: now,
        hasApprovedLateArrival:todayAttendance.hasApprovedLateArrival,
        timeFormat: workspace.timeFormat,
        flexibleDay: scheduledPeriods.some(period => period.flexible) || Boolean(openPunch?.flexible),
        flexibleCompletedMilliseconds: flexibleTotals.completedMilliseconds,
        flexibleActiveSince: flexibleTotals.activeSince,
        flexibleActiveUntil: flexibleTotals.activeUntil,
        flexibleRequiredMinutes: scheduledPeriods.filter(period => period.flexible).reduce((total, period) => total + (period.duration ?? 0), 0),
        lastFlexiblePunch: openPunch?.flexible ? { kind: openPunch.kind, time: openPunch.time, shiftEnd: openPunch.shiftEnd, flexible: true } : null,
        todayPunchTimes: attendanceDayTimes(today, ownPunches),
        attendanceWork: {date:today, completedMinutes:todayAttendance.workedMinutes},
        checkoutMissing: todayAttendance.missingKinds.includes('out') || Boolean(overnightAttendance?.missingKinds.includes('out')),
        punchedInAt: openPunch?.time ?? null,
        punchedOutToday: lastPunch?.kind === 'out' && lastPunch.date === today && (!shift || Date.parse(lastPunch.time) >= shift.start),
        documentAlerts:documentAlerts(workspace,today,employee),
        followUpCommentAlerts:followUpCommentAlerts(workspace,today,employee),
        ticketWorkflowNotices:visibleTicketNotices(workspace,today,employee),
        canUseFollowUp:true,
        teamBoardInvites:boardNotices(employee.id),recruitmentRejections:rejectionAlerts(workspace,employee.id),
        recruitmentVisitResponses:visitResponseAlerts(workspace),
        offlinePunchPolicy: req.headers['x-dawamkom-offline-attendance'] === '1' && queuedPunchEnabled(employee) ? {
          staffId:employee.id, today, serverNow:now, expiresAt:midnight + dayMilliseconds,
          windows:punchWindows, arrivalClosesAt, workedMinutes:todayAttendance.workedMinutes,
          punches: ownPunches.filter(punch => Date.parse(punch.time) >= midnight - dayMilliseconds)
            .map(({kind,time,date,shiftStart,shiftEnd,flexible,punchId}) => ({kind,time,date,shiftStart,shiftEnd,flexible,punchId})),
          locations:punchLocationRules,
        } : undefined,
        queuedPunchEnabled:queuedPunchEnabled(employee),
        assignedTasks:followUpItems(workspace,today,employee).filter(item=>!['completed','cancelled'].includes(item.status)&&
          (item.workspaceTask
            ? item.assignment.assigneeId===employee.id||item.ticketWorkflow.submission?.reviewer===employee.id
            : hasAdministration(workspace,employee)&&(item.assignment?.assigneeId===employee.id||item.assignment?.delivery?.state==='pending'&&item.assignment.delivery.reviewerId===employee.id)&&(!followUpReminderDeferred(item)||item.assignment?.delivery?.state==='pending')))
          .map(({id,name,kind,expiresOn,dueOn,status,overdue,assignment,workspaceTask,ticketWorkflow})=>({id,name,kind,expiresOn,dueOn,status,overdue,assignedAt:assignment?.assignedAt,
            ...(workspaceTask?{workspaceTask:true,stage:ticketWorkflow.stage}:{}),deliveryPending:workspaceTask?ticketWorkflow.stage==='review':assignment?.delivery?.state==='pending',version:assignment?.version??0})),
        ticketNotices:hasRolePermission(workspace,employee,'tasks')?followUpItems(workspace,today,employee).filter(item=>item.kind==='ticket'&&!item.workspaceTask&&item.status!=='completed').flatMap(({id,name,assignment})=>{
          const mention=assignment.comments?.findLast(comment=>comment.mentionIds?.includes(employee.id));
          const closure=canManageTicketClosure(assignment,employee.id)?assignment.closureRequest:null;
          return [...(mention?[{id,name,key:mention.id,at:mention.at}]:[]),...(closure?[{id,name,key:closure.at,at:closure.at,closure:true}]:[])];
        }):[],
        canManageFollowUp:hasRolePermission(workspace,employee,'tasks'), canViewDocuments:Boolean(partner && hasRolePermission(workspace,employee,'documents')),
        canManageDocuments:Boolean(partner && hasRolePermission(workspace,employee,'documentsManage')),
        canViewWalletAccounts:Boolean(partner && employee && hasRolePermission(workspace,employee,'walletAccountsView')),
        canManageWalletAccounts:Boolean(partner && employee && hasRolePermission(workspace,employee,'walletAccountsManage')), ownRequestsTruncated:ownRequests.length>30, teamSummary,
        homeRequests, canReviewTeam: canReviewTeam(employee,workspace), canManageCompany,
        canSubmitForStaff:isAdministrator(employee,workspace), reviewerId: eligibleApprover(employee,workspace) ? employee.id : undefined, teamRequests, teamRequestHistory,
        ownRequests: ownRequests.slice(0, 30).map(request => displayRequest({ ...request, status: requestStatus(request, now) })),
        ...(linkedId && {linkedOwnRequest: linkedRequest ? displayRequest({...linkedRequest, status: requestStatus(linkedRequest, now)}) :
          linkedBrowser ? displayRequest({...linkedBrowser, id: linkedBrowser.requestId, type: 'Browser change request'}) : null}),
        canReviewDeviceRequests: canReviewTeam(employee,workspace),
        ...deviceRequestInbox(workspace, employee),
        punchFromAnywhere,
        punchLocationRules,
        hasLocations: punchFromAnywhere || punchLocations(workspace, employee.id, punchDay).length > 0,
        nextPunch });
    }
    if(req.method==='GET'&&path==='/api/follow-up/workflow'){
      const source=demo?.state??workspace,owner=signedIntoCompany||Boolean(demo)||(!partner&&!hostedDemo);
      if(!owner&&(!employee||!hasRolePermission(source,employee,'tasks')))return send(403,{error:'Follow-up centre permission is required.'});
      const today=date(),viewer=owner?null:employee;
      const records=followUpItems(source,today,viewer).filter(item=>item.kind==='ticket').map(item=>item.assignment);
      return send(200,{today,tickets:publicFollowUpRecords(records)});
    }
    if(req.method==='GET'&&path==='/api/employee/follow-up/tickets'){
      if(!employee)return send(403,{error:'Follow-up centre permission is required.'});
      const canManage=hasRolePermission(workspace,employee,'tasks');
      const branches=workspace.locations.filter(branch=>canManage&&managesBranch(employee,branch.id)).map(({id,name})=>({id,name}));
      const assignees=item=>eligibleFollowUpAssignees(workspace,item,employee).map(p=>({id:p.id,name:p.nameAr||p.name,nameEn:p.nameEn||p.name}));
      const items=followUpItems(workspace,date(),employee).filter(item=>!item.workspaceTask&&(canManage||item.kind==='ticket'&&item.assignment?.assigneeId===employee.id));
      const itemId=url.searchParams.get('itemId');
      if(itemId){
        const item=items.find(candidate=>candidate.id===itemId);
        if(!item)return send(404,{error:'Follow-up item not found.'});
        return send(200,employeeFollowUpThread(workspace,item,employee));
      }
      const names=new Map(workspace.staff.map(p=>[p.id,p]));
      const tickets=items.filter(item=>!followUpReminderDeferred(item)).map(({id,number,name,branchId,kind,status,dueOn,overdue,autoCompleted,assignment,recurring,ticketWorkflow})=>({
        id,number,name,branchId,kind,status,dueOn,overdue,recurring,ticketWorkflow,tracked:Boolean(assignment?.ticketWorkflow),
        branchName:workspace.locations.find(branch=>branch.id===branchId)?.name,
        assigneeName:names.get(assignment?.assigneeId)?.nameAr||names.get(assignment?.assigneeId)?.name,
        workflowActions:kind==='ticket'?ticketWorkflowActions(assignment,employee.id,canManage&&managesBranch(employee,branchId)):[],
        canClose:kind!=='ticket',editable:canManage&&!autoCompleted&&(kind==='ticket'?managesBranch(employee,branchId)&&!['review','waiting','cancelled','completed'].includes(ticketWorkflow.stage):(kind!=='document'||assignment?.assigneeId===employee.id)),
        closureRequested:Boolean(assignment?.closureRequest),closureNote:assignment?.closureRequest?.note??assignment?.completedClosure?.note,canCloseTicket:kind==='ticket'&&status!=='completed'&&managesBranch(employee,branchId)&&canManageTicketClosure(assignment,employee.id)&&!assignment?.closureRequest,canRequestClose:kind==='ticket'&&status!=='completed'&&assignment?.assigneeId===employee.id&&!assignment.closureRequest,canCancelClose:assignment?.closureRequest?.by===employee.id,canDecideClose:Boolean(assignment?.closureRequest&&managesBranch(employee,branchId)&&canManageTicketClosure(assignment,employee.id)),
        assigneeId:assignment?.assigneeId??null,version:assignment?.version??0,canReceive:status==='new'&&assignment?.assigneeId===employee.id,
      }));
      return send(200,{tickets,canManage,branches:branches.map(branch=>({...branch,assignees:assignees({kind:'ticket',branchId:branch.id})})),mentionChoices:canManage?publicTicketMentionChoices(workspace):[],today:date()});
    }
    if(req.method==='GET'&&path==='/api/employee/follow-up/options'){
      if(!employee||!hasRolePermission(workspace,employee,'tasks'))return send(403,{error:'Follow-up centre permission is required.'});
      const item=followUpItems(workspace,date(),employee).find(i=>i.id===url.searchParams.get('itemId'));
      if(!item||item.status==='completed')return send(404,{error:'Follow-up item is unavailable.'});
      const assignees=eligibleFollowUpAssignees(workspace,item,employee).map(p=>({id:p.id,name:p.nameAr||p.name,nameEn:p.nameEn||p.name}));
      return send(200,{itemId:item.id,name:item.name,status:item.status,assigneeId:item.assignment?.assigneeId??null,dueOn:item.dueOn??null,version:item.assignment?.version??0,assignees,deliveryPending:item.assignment?.delivery?.state==='pending',canSubmitDelivery:item.status==='in-progress'&&item.assignment?.assigneeId===employee.id&&item.assignment?.delivery?.state!=='pending',canApproveDelivery:item.assignment?.delivery?.state==='pending'&&item.assignment.delivery.reviewerId===employee.id&&item.assignment.assigneeId!==employee.id});
    }
    if (req.method === 'GET' && path === '/api/employee/calendar') {
      if (!employee) return send(401, { error: 'سجّل الدخول أولًا.' });
      const firstDay = (url.searchParams.get('month') ?? '') + '-01';
      if (!validDate(firstDay)) return send(400, { error: 'اختر شهرًا صحيحًا.' });
      return send(200, employeeCalendar(workspace, employee, firstDay, date(), Date.now()));
    }
    const canComposeForStaff = Boolean(signedIntoCompany || isAdministrator(employee,workspace));
    const delegatedApplicant = id => canComposeForStaff && workspace.staff.find(person=>
      person.id===id&&person.status==='Active'&&(signedIntoCompany||person.id===employee?.id||managesBranch(employee,person.branchId)));
    if (req.method === 'GET' && path === '/api/employee/request-applicants') {
      if (!canComposeForStaff) return send(403,{error:'Administrator access required.'});
      const id=url.searchParams.get('staffId');
      if (id!==null) {
        const person=delegatedApplicant(id);
        if(!person)return send(403,{error:'This action is outside your branch permissions.'});
        return send(200,{leaveTypes:activeLeaveTypes(workspace,person),attendanceTypes:requestAttendanceTypes(workspace,person,true),permissionRequestTypes:permittedAttendanceExcuses(workspace,person),
          availablePunchSites:employeeRequestEnabled(workspace,person,punchSiteChange)?requestPunchSites(workspace):[],
          availablePeriods:requestPeriods(workspace,person),cancellableLeaves:requestCancellableLeaves(workspace,person,date(),Date.now())});
      }
      const self = employee ?? workspace.staff.find(person=>signedIntoCompany&&person.status==='Active'&&person.email?.toLowerCase()===partner?.email?.toLowerCase());
      const directory = branchId => workspace.staff.filter(person=>person.id!==self?.id&&person.status==='Active'&&(person.branchId??null)===branchId)
          .map(({id,name,nameAr,nameEn})=>({id,name,nameAr,nameEn})),
        branches=workspace.locations.filter(branch=>signedIntoCompany||managesBranch(employee,branch.id)).map(({id,name})=>({id,name,staff:directory(id)}));
      if(signedIntoCompany&&directory(null).length)branches.push({id:'',name:'بدون فرع',staff:directory(null)});
      return send(200,{self:self?{id:self.id,name:self.name,nameAr:self.nameAr,nameEn:self.nameEn}:null,branches});
    }
    if (req.method === 'GET' && path === '/api/employee/punches') {
      if (!employee && !signedIntoCompany) return send(401, { error: 'سجّل الدخول أولًا.' });
      const day = url.searchParams.get('date');
      if (!validDate(day) || day > date()) return send(400, { error: 'اختر تاريخًا صحيحًا.' });
      const id=url.searchParams.get('staffId');
      const person=id===null?employee:delegatedApplicant(id);
      if(!person)return send(403,{error:'This action is outside your branch permissions.'});
      const attendance = attendanceReader(workspace,person)(day);
      const logs = attendance.records;
      const recorded = entry => entry ? { time: entry.time, geofence: Boolean(entry.site) } : null;
      const periods=correctionPeriods(workspace,person,day).map(range=>{
        const punches=periodPunches(workspace,person,range);
        return {id:range.period.id,name:range.period.name,nameEn:range.period.nameEn,start:range.start,end:range.end,
          arrival:recorded(punches.find(entry=>entry.kind==='in')),
          departure:recorded(punches.findLast(entry=>entry.kind==='out')),
          inProgress:attendance.shifts.some(shift=>shift.start===range.start && shift.status==='working')};
      });
      return send(200, { arrival: recorded(logs.find(entry => entry.kind === 'in')),
        departure: recorded(logs.findLast(entry => entry.kind === 'out')),
        inProgress: attendance.shifts.some(shift=>shift.status==='working'), periods,
        correctionLimitReached: reachedCorrectionMonthlyLimit(workspace,person,day) });
    }
    if (req.method === 'GET' && path === '/api/employee/punch-delivery') {
      if (!partner || !employee) return send(401, {error:'Employee sign-in required.'});
      if (url.searchParams.get('staffId') !== employee.id) return send(403, {error:'This punch belongs to a different employee.'});
      const id = url.searchParams.get('punchId');
      if (!validAttemptId(id)) return send(400, {error:'Invalid punch identifier.'});
      const attempt = await getAttempt(employee.id, id);
      const decision = attempt?.server;
      return send(200, !decision?.retryable && decision?.body?.receipt ? decision.body : {receipt:null});
    }
    if (req.method !== 'POST' || !path.startsWith('/api/')) return send(404, { error: 'Page not found.' });
    if (!punchBatch?.inputError && !req.headers['content-type']?.startsWith('application/json')) return send(415, { error: 'Expected JSON.' });
    let body = punchBatch?.body;
    if (!punchBatch) {
      let size = 0;
      const chunks = [];
      for await (const part of req) {
        size += part.length;
        if (size > (path === '/api/organization' ? organizationBodyLimit : path === '/api/documents' ? documentBodyLimit : path === '/api/recruitment' ? 1024 * 1024 : path === '/api/team-boards' ? (boardSpace==='tasks'&&boardActor&&url.searchParams.has('taskId')?3*attachmentBodyLimit:512*1024) : path === '/api/documents/suggest' ? 160000 : ['/api/account/avatar','/api/employee/avatar'].includes(path) ? 700000 : ['/api/follow-up/create','/api/employee/follow-up/tickets'].includes(path) ? 6 * attachmentBodyLimit : ['/api/employee/requests', '/api/payroll', '/api/work-assignments', '/api/follow-up/update','/api/follow-up/choices'].includes(path) ? attachmentBodyLimit :
          path.startsWith('/api/job-application/') ? 65536 : path === '/api/issued-reports' ? 2 * 1024 * 1024 : path === '/api/encouragement-settings' ? 256 * 1024 : 8192)) {
          return send(413, { error: 'Request too large.' });
        }
        chunks.push(part);
      }
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch { return send(400, { error: 'Invalid request.' }); }
    }
    if (partner && !(punchBatch?.partners ?? partners).includes(partner)) {
      const current = partners.find(item => item.id === partner.id);
      if (!current) return send(404, { error: 'الشركة غير موجودة.' });
      if (current.suspended) return send(403, { error: 'تم إيقاف الوصول إلى حساب الشركة.' });
      return send(409, { error: 'تغيّرت بيانات الشركة. أعد المحاولة.' });
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return send(400, { error: 'Invalid request.' });
    if (path === '/api/shift-geofence/staff') {
      if (!canManageShiftGeofence) return send(403,{error:'General Manager access to worksite monitoring required.'});
      const {staffId,enabled} = body;
      if (typeof staffId !== 'string' || typeof enabled !== 'boolean') return send(400,{error:'Invalid worksite monitoring setting.'});
      const person = workspace.staff.find(item => item.id === staffId && item.status !== 'Removed');
      if (!person) return send(404,{error:'Employee not found.'});
      if (!canAccessShiftGeofenceStaff(person)) return send(403,{error:'This action is outside your branch permissions.'});
      const previous = shiftGeofenceConsentVersion(person);
      const consentVersion = enabled ? previous ?? randomUUID() : null;
      if (consentVersion !== previous || (!enabled && person.shiftGeofenceEnabled === true)) {
        const updated = {...person,shiftGeofenceEnabled:enabled};
        if (consentVersion) updated.shiftGeofenceConsentVersion = consentVersion;
        else delete updated.shiftGeofenceConsentVersion;
        const next = {...workspace,staff:workspace.staff.map(item => item === person ? updated : item)};
        if (next.shiftGeofenceArrivals) next.shiftGeofenceArrivals = next.shiftGeofenceArrivals.filter(entry => entry.staffId !== staffId);
        await saveWorkspace(next);
      }
      return send(200,{staffId,enabled,consentVersion});
    }
    if (['/api/staff','/api/staff/update'].includes(path)) {
      delete body.shiftGeofenceEnabled;
      delete body.shiftGeofenceConsentVersion;
    }
    if (branchManager && !isGeneralManagerRole(employee.role) && ['/api/staff/update', '/api/staff/enrich', '/api/staff/password',
      '/api/staff/recovery-link', '/api/staff/activation-link'].includes(path)) {
      const person = workspace.staff.find(item => item.id === body.staffId);
      const changesCredentials = path === '/api/staff/update'
        ? Object.hasOwn(body,'email') && string(body.email).toLowerCase() !== string(person?.email).toLowerCase()
        : path !== '/api/staff/enrich' || (Array.isArray(body.fields) && body.fields.includes('email'));
      if (isGeneralManagerRole(person?.role) && changesCredentials)
        return send(403,{error:'Only the account owner or a General Manager may change General Manager credentials.'});
    }
    if (applicationSubmitRoute) {
      const token=applicationSubmitRoute[1];
      const current=partner && workspace.recruitment;
      const application=findApplicationForm(current,token);
      if (!application) return send(404,{error:'رابط التقديم غير متاح.'});
      if (body.website) return send(400,{error:'تحقق من بيانات النموذج.'});
      const source=hash(String(req.headers['x-forwarded-for']??req.socket.remoteAddress??'').split(',').at(-1).trim());
      if (!applicationThrottle.allow(partner.id+'|'+source)) return send(429,{error:'محاولات كثيرة. حاول لاحقًا.'});
      const recruitment=structuredClone(current);
      let changed;
      try {
        const verified=applicationVerification.people(partner.id+'|'+token,body.verification??[]);
        changed=submitApplication(recruitment,token,body,date(),verified);
      }
      catch(error){return send(400,{error:error.message});}
      if(changed)await saveWorkspace({...workspace,recruitment});
      return send(200,{ok:true});
    }

    if (path==='/api/documents/shares') {
      if (!canShareDocuments) return send(403,{error:'ليست لديك صلاحية مشاركة المستندات.'});
      const shares=activeDocumentShares();
      if (body.action==='revoke') {
        if (!shares.some(share=>share.id===body.id && (signedIntoCompany||share.issuerId===issuerId)))
          return send(404,{error:'الرابط غير متاح.'});
        await saveWorkspace({...workspace,documentShares:shares.filter(share=>share.id!==body.id)});
        return send(200,{revoked:true});
      }
      const wholeBranches=body.scope==='branch-documents';
      if (body.action!=='create' || (wholeBranches?Object.hasOwn(body,'ids'):
          (body.scope!==undefined || !Array.isArray(body.ids) || !body.ids.length ||
          body.ids.length>100 || new Set(body.ids).size!==body.ids.length)))
        return send(400,{error:'اختر المستندات التي تريد مشاركتها.'});
      const documents=workspace.documents??[];
      const branches=new Set((workspace.locations??[]).map(branch=>branch.id));
      const byId=new Map(documents.map(file=>[file.id,file]));
      const selected=wholeBranches?documents.filter(file=>branches.has(file.branchId)):body.ids.map(id=>byId.get(id));
      if(selected.some(file=>!file))
        return send(400,{error:'بعض المستندات لم تعد متاحة. أعد فتح القائمة.'});
      if (!selected.length) return send(400,{error:'لا توجد مستندات في الفروع لنسخ رابطها.'});
      if (shares.length>=100) return send(409,{error:'ألغِ أحد روابط المشاركة الحالية ثم حاول مرة أخرى.'});
      const token=secret();
      const expiresAt=Date.now()+documentShareDuration;
      const share={id:randomUUID(),tokenHash:hash(token),issuerId,expiresAt,
        ...(wholeBranches?{scope:body.scope}:{}),
        files:selected.map(file=>({id:file.id,updatedAt:file.updatedAt??null,...(wholeBranches?{branchId:file.branchId}:{})}))};
      await saveWorkspace({...workspace,documentShares:[share,...shares]});
      return send(201,{id:share.id,path:companyPrefix+'/documents/shared/'+token,expiresAt});
    }
    if(path==='/api/wallet-accounts'){
      if (!walletCanManage) return send(403,{error:'ليست لديك صلاحية تعديل الحسابات.'});
      if (!credentialsVault||!walletScope) return send(503,{error:'الحسابات غير متاحة حاليًا.'});
      let accounts;
      try{ accounts=credentialsVault.save(walletScope,walletRows,body); }
      catch(error){ return send(error.status??400,{error:error.message}); }
      if(accounts!==walletRows)await saveWorkspace({...workspace,walletAccounts:accounts});
      return send(200,walletList(accounts));
    }
    if(path==='/api/team-boards'){
      if(!boardActor)return send(401,{error:'سجّل الدخول للوصول إلى اللوحات.'});
      if(boardSpace==='tasks'){
        const tasks=workspace.personalWorkspaceTasks??[];
        if(body.operation==='comment'||ticketOperations.has(body.operation)){
          const record=workspaceTaskRecords().find(item=>item.itemId===body.itemId);
          if(!record)return send(404,{error:'المهمة غير متاحة.'});
          const messageId=body.messageId;
          if(body.operation==='comment'){
            if(typeof messageId!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(messageId)||body.attachment)return send(400,{error:'الرسالة غير صالحة.'});
            if(record.comments.some(comment=>comment.by===taskActor&&comment.messageId===messageId))return send(200,{saved:true});
          }
          if(body.expectedVersion!==record.version)return send(409,{error:'تحدّثت المهمة. أعد المحاولة.'});
          const updated={...workspace};
          try{
            const result=updateFollowUp(updated,body,taskViewer,date(),undefined,{workspaceTask:true});
            if(body.operation==='comment')result.comments.at(-1).messageId=messageId;
          }catch(error){return send(400,{error:error.message});}
          await saveWorkspace(updated);
          return send(200,{saved:true});
        }
        if(typeof body.id!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(body.id))
          return send(400,{error:'معرّف المهمة غير صالح.'});
        const existing=tasks.find(task=>task.id===body.id);
        if(existing&&existing.ownerId!==boardActor.id)return send(404,{error:'المهمة غير متاحة.'});
        let next;
        if(body.operation==='create-personal'){
          if(existing)return send(200,myWorkspaceTasks());
          const title=typeof body.title==='string'?body.title.trim():'';
          const description=body.description??'';
          const due=body.due??'';
          if(!title||title.length>240||typeof description!=='string'||description.length>1000||
              (due!==''&&!validDate(due)))
            return send(400,{error:'تحقق من العنوان وتاريخ الاستحقاق.'});
          const previous=(workspace.followUpAssignments??[]).find(record=>record.itemId==='ticket:'+body.id);
          if(previous){
            if(previous.snapshot.workspaceTask&&previous.createdBy===taskActor)return send(200,myWorkspaceTasks());
            return send(404,{error:'المهمة غير متاحة.'});
          }
          if(body.assigneeId&&body.assigneeId!==boardActor.id){
            const assignee=canAssignTask&&workspaceTaskPeople(workspace,null,taskViewer).find(person=>person.id===body.assigneeId);
            if(!assignee)return send(403,{error:'اختر موظفًا نشطًا ضمن صلاحياتك.'});
            const updated={...workspace};
            try{
              createFollowUpTicket(updated,{requestId:body.id,name:title,description:description.trim(),branchId:assignee.branchId,
                assigneeId:assignee.id,dueOn:due||null},taskViewer,date(),undefined,null,{workspaceTask:true});
            }catch(error){return send(400,{error:error.message});}
            await saveWorkspace(updated);
            return send(200,myWorkspaceTasks(updated));
          }
          next=[...tasks,{id:body.id,ownerId:boardActor.id,title,description:description.trim(),due,completedAt:null}];
        }else if(body.operation==='set-personal-completed'){
          if(!existing)return send(404,{error:'المهمة غير متاحة.'});
          if(typeof body.completed!=='boolean')return send(400,{error:'حالة المهمة غير صالحة.'});
          if(Boolean(existing.completedAt)===body.completed)return send(200,myWorkspaceTasks());
          next=tasks.map(task=>task===existing?{...task,completedAt:body.completed?new Date().toISOString():null}:task);
        }else return send(400,{error:'الإجراء غير صالح.'});
        const updated={...workspace,personalWorkspaceTasks:next};
        await saveWorkspace(updated);
        return send(200,myWorkspaceTasks(updated));
      }
      const boards=structuredClone(workspace.teamBoards??[]);
      let mentionRecipient;
      const index=boards.findIndex(board=>board.id===body.id);
      const board=boards[index];
      if(body.operation==='save-template'){
        if(!board||!['edit','owner'].includes(boardAccess(board,boardActor.id)))
          return send(403,{error:'تحتاج إلى صلاحية التعديل لحفظ قالب من اللوحة.'});
        const templates=workspace.teamBoardTemplates??[];
        const name=typeof body.name==='string'?body.name.trim():'';
        if(!name||name.length>80||typeof body.templateId!=='string'||!/^[a-f0-9-]{36}$/.test(body.templateId))
          return send(400,{error:'أدخل اسمًا صالحًا للقالب.'});
        const existing=templates.find(t=>t.id===body.templateId&&t.ownerId===boardActor.id);
        if(existing)return send(200,{template:existing});
        if(body.version!==board.version)return send(409,{error:'تغيّرت اللوحة. حدّثها ثم حدّد العناصر من جديد.'});
        if(!Array.isArray(body.itemIds)||!body.itemIds.length||body.itemIds.length>200||
           !body.itemIds.every(id=>board.items.some(item=>item.id===id)))
          return send(400,{error:'حدّد عناصر من هذه اللوحة لحفظ القالب.'});
        if(templates.filter(t=>t.ownerId===boardActor.id).length>=100)
          return send(400,{error:'وصلت إلى الحد الأقصى للقوالب المحفوظة.'});
        const template={id:body.templateId,name,ownerId:boardActor.id,items:captureTemplate(board.items,body.itemIds)};
        await saveWorkspace({...workspace,teamBoardTemplates:[...templates,template]});
        return send(200,{template});
      }
      if(body.operation==='delete'){
        if(!board||board.ownerId!==boardActor.id)return send(404,{error:'اللوحة غير متاحة.'});
        boards.splice(index,1);
      }else if(body.operation==='create'){
        if(typeof body.id!=='string'||!/^[a-f0-9-]{36}$/.test(body.id))
          return send(400,{error:'معرّف اللوحة غير صالح.'});
        if(board){
          if(board.ownerId!==boardActor.id)return send(404,{error:'اللوحة غير متاحة.'});
          return send(200,boardPayload(boards));
        }
        const name=typeof body.name==='string'?body.name.trim():'';
        if(!name||name.length>80||boards.filter(item=>item.ownerId===boardActor.id).length>=100)
          return send(400,{error:'أدخل اسمًا صالحًا للوحة. الحد الأقصى 100 لوحة لكل عضو.'});
        const workflow = boardSpace === 'workflow';
        const items = workflow ? libraryLayout(boardTemplates.find(t=>t.id==='scrum'),boardGrid,body.language!=='en').items : [];
        boards.push({id:body.id,name,ownerId:boardActor.id,members:{},items,version:0,...(workflow?{space:'workflow'}:{})});
      }else{
        if(!board||boardAccess(board,boardActor.id)==='none')
          return send(404,{error:'اللوحة غير متاحة.'});
        if(body.operation==='mention'){
          const target=boardPeople.find(person=>person.id===body.memberId);
          const senderAccess=boardAccess(board,boardActor.id);
          if(!target||target.id===boardActor.id||!['owner','edit'].includes(senderAccess)||
              (senderAccess!=='owner'&&boardAccess(board,target.id)==='none'))
            return send(403,{error:'لا تتوفر صلاحية الإشارة إلى هذا العضو.'});
          if(typeof body.noticeId!=='string'||!/^[a-f0-9-]{36}$/.test(body.noticeId))
            return send(400,{error:'معرّف الإشارة غير صالح.'});
          const at=new Date().toISOString(),isOwner=target.id===board.ownerId;
          const prior=isOwner?board.ownerMention:board.members[target.id];
          if(prior?.noticeId===body.noticeId||(prior?.recentNotices??[]).includes(body.noticeId))
            return send(200,boardPayload(boards));
          const member={...(prior&&prior.access!=='none'?{...prior,access:prior.access??'edit'}:{access:'view',by:boardActor.id,at}),
            mentionedAt:at,noticeId:body.noticeId,recentNotices:[...(prior?.recentNotices??[]),body.noticeId].slice(-20)};
          if(isOwner)board.ownerMention=member;
          else Object.defineProperty(board.members,target.id,{value:member,enumerable:true,configurable:true,writable:true});
          mentionRecipient=target.id==='account-owner'?partner.account:workspace.staff.find(person=>person.id===target.id)?.account;
        }else if(body.operation==='invite'){
          if(board.ownerId!==boardActor.id)return send(403,{error:'الدعوة متاحة لمالك اللوحة.'});
          if(!boardPeople.some(person=>person.id===body.memberId)||body.memberId===board.ownerId)
            return send(400,{error:'اختر عضوًا نشطًا من الفريق.'});
          if(boardAccess(board,body.memberId)!=='none')return send(200,boardPayload(boards));
          if(Object.hasOwn(board.members,body.memberId))board.members[body.memberId]={by:boardActor.id,at:new Date().toISOString(),access:'view'};
          else Object.defineProperty(board.members,body.memberId,{value:{by:boardActor.id,at:new Date().toISOString(),access:'view'},enumerable:true});
        }else if(body.operation==='remove-member'){
          if(board.ownerId!==boardActor.id)return send(403,{error:'إدارة الوصول متاحة لمالك اللوحة.'});
          delete board.members[body.memberId];
        }else if(body.operation==='access'){
          if(board.ownerId!==boardActor.id)return send(403,{error:'إدارة الوصول متاحة لمالك اللوحة.'});
          if(!Object.hasOwn(board.members,body.memberId)||!['none','view','edit'].includes(body.access)||
             !boardPeople.some(person=>person.id===body.memberId))
            return send(400,{error:'صلاحية المشاركة غير صالحة.'});
          const member=board.members[body.memberId];
          board.members[body.memberId]={...member,access:body.access,...(member.access==='none'&&body.access!=='none'?{at:new Date().toISOString()}:{})};
        }else if(body.operation==='flow-task'){
          if(board.space!=='workflow')return send(400,{error:'اختر مسار مهام.'});
          if(!['owner','edit'].includes(boardAccess(board,boardActor.id)))return send(403,{error:'تحتاج إلى صلاحية تعديل المسار.'});
          const creating=body.taskId===undefined;
          if(creating && (typeof body.creationKey!=='string'||!/^[a-f0-9-]{36}$/.test(body.creationKey)))
            return send(400,{error:'معرّف المهمة غير صالح.'});
          if(creating && board.items.some(item=>item.flowTask?.creationKey===body.creationKey))
            return send(200,boardPayload(boards));
          if(body.version!==board.version)return send(409,{error:'تغيّر المسار منذ فتح المهمة. راجع أحدث نسخة.'});
          const stage=board.items.find(item=>item.type==='section'&&item.id===body.stageId);
          const task=creating?null:board.items.find(item=>item.type==='note'&&item.id===body.taskId);
          if(!stage||(!creating&&!task))return send(400,{error:'اختر المهمة والمرحلة من هذا المسار.'});
          if(creating && board.items.length>=200)return send(400,{error:'وصل المسار إلى الحد الأقصى للعناصر.'});
          const {title,description,assigneeId,due,priority}=body;
          const start=body.start===undefined?(task?.flowTask?.start??''):body.start;
          const predecessorId=body.predecessorId===undefined?(task?.flowTask?.predecessorId??null):body.predecessorId;
          if(typeof title!=='string'||!title.trim()||title.length>4000||typeof description!=='string'||description.length>4000||
            typeof due!=='string'||(due&&!validDate(due))||!['','low','normal','high'].includes(priority)||
            typeof assigneeId!=='string'||(assigneeId && assigneeId!==task?.flowTask?.assigneeId &&
            !(boardPeople.some(p=>p.id===assigneeId)&&boardAccess(board,assigneeId)!=='none')))
            return send(400,{error:'تحقق من بيانات المهمة واختر المسؤول من أعضاء المسار.'});
          if(typeof start!=='string'||(start&&(!validDate(start)||(due&&start>due))))
            return send(400,{error:'يجب أن يكون تاريخ البدء صالحًا وألا يأتي بعد الاستحقاق.'});
          if(predecessorId!==null){
            const tasks=new Map(board.items.filter(item=>item.type==='note').map(item=>[item.id,item]));
            if(!Number.isSafeInteger(predecessorId)||!tasks.has(predecessorId))
              return send(400,{error:'اختر المهمة السابقة من هذا المسار.'});
            const visited=new Set(task?[task.id]:[]);
            for(let id=predecessorId;tasks.has(id);id=tasks.get(id).flowTask?.predecessorId){
              if(visited.has(id))return send(400,{error:'لا يمكن إنشاء تبعية دائرية بين المهام.'});
              visited.add(id);
            }
          }
          const item=task??{id:Math.max(0,...board.items.map(i=>i.id))+1,type:'note',x:stage.x+boardGrid,y:stage.y+3*boardGrid};
          item.text=title.trim();item.sectionId=stage.id;
          item.flowTask={description,assigneeId,due,priority,creationKey:creating?body.creationKey:task.flowTask?.creationKey,
            ...(start?{start}:{}),...(predecessorId!==null?{predecessorId}:{})};
          if(creating)board.items.push(item);
          board.version++;
        }else if(body.operation==='save'){
          if(board.space==='workflow')return send(400,{error:'استخدم محرر المهام لتعديل المسار.'});
          if(!['owner','edit'].includes(boardAccess(board,boardActor.id)))return send(403,{error:'لديك صلاحية مشاهدة اللوحة فقط.'});
          if(body.saveId!==undefined&&(typeof body.saveId!=='string'||!/^[a-f0-9-]{36}$/i.test(body.saveId)))return send(400,{error:'معرّف الحفظ غير صالح.'});
          if(body.saveId && board.lastSave?.by===boardActor.id && board.lastSave.id===body.saveId && board.version===body.version+1)
            return send(200,boardPayload(boards));
          if(body.version!==board.version)return send(409,{error:'حدّث زميلك اللوحة. احتفظنا بمسودتك.'});
          const items=body.items;
          const validText=(value,max)=>typeof value==='string'&&value.length<=max;
          if(!Array.isArray(items)||items.length>200||new Set(items.map(item=>item?.id)).size!==items.length||
            !items.every(item=>item&&Number.isSafeInteger(item.id)&&item.id>0&&
              ['note','section','table','comment','stamp','sticker','shape',...boardSketchTypes].includes(item.type)&&
              (item.type==='shape'?typeof item.shape==='string'&&Object.hasOwn(shapes,item.shape):item.shape===undefined)&&
              (item.type==='sticker'?typeof item.sticker==='string'&&Object.hasOwn(boardStickers,item.sticker):item.sticker===undefined)&&(item.type==='stamp'?['good','heart','bad','star','question'].includes(item.stamp):item.stamp===undefined)&&['x','y'].every(key=>Number.isFinite(item[key])&&item[key]>=0&&item[key]<=10000)&&
              validText(item.text??'',4000)&&[item.ink,item.paper].every(color=>color===undefined||validBoardColor(color))&&
              validBoardPresentation(item)&&
              ['width','height'].every(key=>item[key]===undefined||(Number.isFinite(item[key])&&item[key]>=0&&item[key]<=(key==='height'&&['note','table','section','comment'].includes(item.type)?200000:3000)))&&
              (item.cells===undefined||(item.type==='table'&&Array.isArray(item.cells)&&item.cells.length<=20&&
                item.cells.every(row=>Array.isArray(row)&&row.length<=10&&row.every(cell=>validText(cell,500)))))))
            return send(400,{error:'بعض عناصر اللوحة غير صالحة أو تجاوزت الحد المسموح.'});
          const sections=new Map(items.filter(item=>item.type==='section').map(item=>[item.id,item]));
          for(const item of items){
            let parentId=item.sectionId;
            const visited=new Set([item.id]);
            while(parentId!==undefined){
              if(!sections.has(parentId)||visited.has(parentId))return send(400,{error:'ارتباط العنصر بالقسم غير صالح.'});
              visited.add(parentId);
              parentId=sections.get(parentId).sectionId;
            }
          }
          const itemIds=new Set(items.map(item=>item.id));
          const previousItems=new Map(board.items.map(item=>[item.id,item]));
          const sides=new Set(['n','e','s','w']);
          const savedItems=[];
          for(const item of items){
            const {id,type,x,y,text,ink,paper,font,width,height,cells,sectionId,links,stamp,sticker}=item;
            const prior=previousItems.get(id);
            // Older clients omit links when saving a board or deleting an item.
            const outgoing=links??(body.editingVersion===1?[]:(prior?.links??[]).filter(link=>itemIds.has(link.target)));
            if(!Array.isArray(outgoing)||outgoing.length>100||outgoing.some(link=>!link||
              (link.kind!==undefined&&!connectorKinds.includes(link.kind))||!sides.has(link.from)||!sides.has(link.to)||!itemIds.has(link.target)||link.target===id))
              return send(400,{error:'ارتباط السهم بعناصر اللوحة غير صالح.'});
            const saved={id,type,x,y,text,ink,paper,font,width,height,cells,sectionId};
            for(const key of ['fontSize','centerText','filled','points','image','url']){
              const value=item[key]??prior?.[key];
              if(value!==undefined)saved[key]=value;
            }
            for(const key of ['groupId','layer','locked','flipX','flipY']){
              const value=item[key]??(body.editingVersion===1?undefined:prior?.[key]);
              if(value===undefined)continue;
              const valid=key==='groupId'?typeof value==='string'&&/^[a-f0-9-]{36}$/i.test(value):
                key==='layer'?Number.isInteger(value)&&value>=0&&value<200:typeof value==='boolean';
              if(!valid)return send(400,{error:'خصائص العنصر غير صالحة.'});
              saved[key]=value;
            }
            if(type==='stamp')saved.stamp=stamp;
            if(type==='sticker')saved.sticker=sticker;
            if(type==='shape')saved.shape=item.shape;
            if(outgoing.length)saved.links=outgoing.map(({from,target,to,kind})=>kind?{from,target,to,kind}:{from,target,to});
            savedItems.push(saved);
          }
          board.items=savedItems;
          if(body.saveId)board.lastSave={by:boardActor.id,id:body.saveId};
          else delete board.lastSave;
          board.version++;
        }else return send(400,{error:'الإجراء غير صالح.'});
      }
      await saveWorkspace({...workspace,teamBoards:boards});
      if(mentionRecipient){
        const query=new URLSearchParams({board:board.id});
        if(body.memberId!=='account-owner')query.set('audience','employee');
        void notifyAttendance(mentionRecipient,companyPrefix,{id:'board-'+body.noticeId,
          bodyAr:'تمت الإشارة إليك في لوحة «'+board.name+'».',bodyEn:'You were mentioned on '+board.name+'.',
          url:companyPrefix+'/team-boards?'+query}).catch(()=>{});
      }
      return send(200,boardPayload(boards));
    }
    if (path === '/api/recruitment/column-suggestions') {
      if (!partner || (!canManageCompany && !signedIntoCompany) || !recruitmentAccess.view || !recruitmentAccess.edit)
        return send(403,{error:'لا تملك صلاحية تعديل التوظيف.'});
      if (!recruitmentSuggestionKey) return send(503,{error:'اقتراح المطابقة غير متاح حاليًا.'});
      const headers=recruitmentSuggestionHeaders(body);
      if (!headers) return send(400,{error:'أرسل عناوين الأعمدة فقط.'});
      try {
        const result=await suggestRecruitmentColumns(headers,recruitmentSuggestionKey);
        if (result.quota) return send(429,{error:'وصلنا إلى حد طلبات Gemini. تقدر تكمل المطابقة يدويًا.'});
        return send(200,result);
      } catch {
        return send(502,{error:'تعذر جلب الاقتراحات. تقدر تكمل المطابقة يدويًا.'});
      }
    }
    if (path === '/api/recruitment') {
      if (!demo && (!partner || (!canManageCompany && !signedIntoCompany) || !recruitmentAccess.view || !recruitmentAccess.edit))
        return send(403,{error:'لا تملك صلاحية تعديل التوظيف.'});
      const moveOnly=body?.operation==='move-candidates';
      const recruitment=recruitmentState(workspace);
      const ids=moveOnly&&Array.isArray(body.candidateIds)?new Set(body.candidateIds):null;
      const next={...workspace,recruitment:moveOnly?{
        ...recruitment,campaigns:recruitment.campaigns.map(campaign=>campaign.id===body.campaignId
          ? {...campaign,members:campaign.members.map(member=>ids?.has(member.candidateId)?{...member}:member)}
          : campaign),
      }:structuredClone(recruitment)};
      if (!moveOnly && !['delete-application-form','resolve-contact-duplicate'].includes(body.operation)) normalizeRecruitmentPhones(next);
      const actor = demo ? 'مسؤول المعاينة' : signedIntoCompany ? partner.contactName || partner.name : employee.nameAr || employee.name;
      let result,staffDraft;
      try {
        if(body.operation==='finalize-nomination'&&body.outcome==='hired'&&typeof body.hireType==='string') {
          if(!recruitmentAccess.decide||!recruitmentAccess.hire)return send(403,{error:'تحتاج صلاحيتَي تسجيل القرار وإضافة الموظفين.'});
          staffDraft=recruitmentStaffDraft(workspace,recruitment.campaigns.find(item=>item.id===body.campaignId),
            recruitment.candidates.find(item=>item.id===body.candidateId),body.hireType,branchManager,
            signedIntoCompany||demo?'account-owner':employee.id);
        }
        if(body.operation==='save-application-form'){
          const campaign=next.recruitment.campaigns.find(item=>item.id===body.campaignId);
          const stale=Object.hasOwn(body,'formVersion')
            ? body.formVersion!==(campaign?.applicationForm?.version??null) ||
              (Object.hasOwn(body,'formId') && body.formId!==(campaign?.applicationForm?.id??null))
            : body.version!==next.recruitment.version;
          if(stale)return send(409,{error:'تغيّر نموذج التقديم. أعد فتحه وحاول مرة أخرى.'});
          saveApplicationForm(campaign,body.form);
          next.recruitment.version++;
        } else if(body.operation==='delete-application-form'){
          const campaign=next.recruitment.campaigns.find(item=>item.id===body.campaignId);
          if(!deleteApplicationForm(campaign,body.formId,body.formVersion))
            return send(409,{error:'تغيّر نموذج التقديم. حدّث الصفحة قبل حذفه.'});
          next.recruitment.version++;
        } else if (body.operation==='resolve-contact-duplicate') {
          if (body.version!==recruitment.version)
            return send(409,{error:'تغيّرت جهات الاتصال. حدّث المقارنة وحاول مرة أخرى.'});
          resolveContactDuplicate(next,body,actor,date());
        } else if (body.operation==='resolve-application-review') {
          resolveApplicationReview(next.recruitment,body);
        } else result=updateRecruitment(next.recruitment,body,actor,date(),workspace.locations??[],recruitmentAccess,
        demo ? 'public-demo' : signedIntoCompany ? `company:${partner.id}` : `employee:${employee.id}`,
        ...(moveOnly?[]:[recruitmentContactOwners(workspace),recruitmentStageEvaluators(workspace),recruitmentStageAssignees(workspace),staffDraft])); }
      catch (error) { return send(400,{error:error.message}); }
      if(staffDraft)next.staffDrafts=[...(workspace.staffDrafts??[]),staffDraft];
      await saveWorkspace(next);
      if(moveOnly)return send(200,{version:next.recruitment.version});
      return send(200,result?{...recruitmentPayload(next),bulkResult:result}:recruitmentPayload(next));
    }
    if (['/api/employee/correction-approval','/api/employee/review-decision'].includes(path) && req.method === 'POST') {
      if (!partner || !employee) return send(401,{error:'سجّل الدخول لإكمال الاعتماد.'});
      const {id, key, actor, stage, operation} = body;
      if (actor !== employee.id) return send(403,{error:'تغيّر الحساب. افتح الطلب من حسابك.'});
      if (typeof id !== 'string' || id.length > 100 || typeof key !== 'string' || !/^[a-f0-9-]{36}$/i.test(key) ||
          !Number.isInteger(stage) || stage < 0 || !['enqueue','status','undo'].includes(operation))
        return send(400,{error:'بيانات قرار الاعتماد غير صالحة.'});
      const review = path === '/api/employee/review-decision';
      if (review && (!['Approved','Declined'].includes(body.status) ||
          (body.browser !== undefined && typeof body.browser !== 'boolean') ||
          (body.browser && (typeof body.staffId !== 'string' || !body.staffId || body.staffId.length > 100)) ||
          (body.rejectionNote !== undefined && (typeof body.rejectionNote !== 'string' || body.rejectionNote.length > 2000))))
        return send(400,{error:'بيانات قرار الاعتماد غير صالحة.'});
      const decision = review ? {status:body.status, ...(body.browser ? {browser:true,staffId:body.staffId} : {}),
        ...(body.status === 'Declined' && body.rejectionNote ? {rejectionNote:body.rejectionNote} : {})} : {};
      const intent = review ? hash(JSON.stringify([id,stage,decision.status,Boolean(decision.browser),decision.staffId ?? '',decision.rejectionNote ?? ''])) : undefined;
      const jobData = {id,actor,stage,correctionKey:key,...decision,...(intent ? {intent} : {})};
      const conflict = () => send(409,{terminal:true,error:'تغيّرت بيانات القرار. افتح الطلب من جديد.'});
      const receipt = workspace.correctionReceipts?.find(item => item.key === key && item.actor === actor);
      if (receipt && (receipt.id !== id || receipt.intent !== intent)) return conflict();
      if (receipt) return send(200,{state:receipt.state,error:receipt.error});
      const jobs = [...(workspace.pendingApprovals ?? [])];
      const index = jobs.findIndex(job => job.actor === actor && job.correctionKey === key);
      if (index >= 0 && (jobs[index].id !== id || jobs[index].intent !== intent)) return conflict();
      const now = Date.now();
      if (index >= 0) {
        const job = jobs[index];
        if (operation !== 'undo' || (job.runAt != null && job.runAt <= now))
          return send(200,{state:'queued',runAt:job.runAt,now});
        jobs.splice(index,1);
        if (index === 0 && jobs.length) jobs[0] = {...jobs[0],runAt:now+approvalQueueDelay};
        const next = {...workspace,pendingApprovals:jobs};
        recordCorrectionReceipt(next,job,'undone');
        await saveWorkspace(next);
        return send(200,{state:'undone'});
      }
      if (operation !== 'enqueue' && !(review && operation === 'undo'))
        return send(409,{terminal:true,error:'افتح الطلب من جديد للتحقق من حالته.'});
      const subject = reviewSubject(workspace,jobData);
      if (!subject || (operation === 'enqueue' && jobs.some(job => job.id === id && Boolean(job.browser) === Boolean(decision.browser))))
        return send(409,{terminal:true,error:'تغيّرت حالة الطلب. راجع مسار الموافقة.'});
      try { if (review) mobileDecisionReviewer(workspace,subject,jobData); else mobileCorrectionReviewer(workspace,subject,actor); }
      catch { return send(403,{error:'الطلب غير متاح لك للاعتماد.'}); }
      if (review && operation === 'undo') {
        // Cancellation can arrive first when the client reconnects or retries on two connections.
        const next = {...workspace};
        recordCorrectionReceipt(next,jobData,'undone');
        await saveWorkspace(next);
        return send(200,{state:'undone'});
      }
      if (jobs.length >= 500) return send(503,{error:'حاول مجددًا بعد قليل.'});
      const runAt = jobs.length ? null : now + approvalQueueDelay;
      jobs.push({...jobData,runAt});
      await saveWorkspace({...workspace,pendingApprovals:jobs});
      return send(200,{state:'queued',now,runAt});
    }
    if (path === '/api/approval-queue') {
      if (!partner || !approvalActor) return send(403,{error:'Administrator access required.'});
      const jobs = [...(workspace.pendingApprovals ?? [])];
      const next = {...workspace,pendingApprovals:jobs};
      if (body.operation === 'undo') {
        const index = jobs.findIndex(job=>job.id===body.id && job.actor===approvalActor);
        if (index < 0 || jobs[index].runAt !== null && jobs[index].runAt <= Date.now())
          return send(409,{error:'This request cannot be updated.'});
        const removed = jobs.splice(index,1)[0];
        recordCorrectionReceipt(next,removed,'undone');
        if (index === 0 && jobs.length) jobs[0] = {...jobs[0], runAt:Date.now()+approvalQueueDelay};
      } else if (body.operation === 'enqueue' && Array.isArray(body.ids) && body.ids.length > 0 && body.ids.length <= 150 &&
          body.ids.every(id=>typeof id==='string' && id.length<=100)) {
        try {
          for (const id of new Set(body.ids)) {
            if (jobs.some(job=>job.id===id)) continue;
            const request = workspace.requests.find(item=>item.id===id);
            demand(request && requestStatus(request)==='Pending','This request cannot be updated.');
            queuedDecisionReviewer(workspace,request,approvalActor);
            demand(jobs.length<500, 'Too many queued approvals.');
            jobs.push({id,actor:approvalActor,stage:request.approvalIndex??0,runAt:jobs.length ? null : Date.now()+approvalQueueDelay});
          }
        } catch (error) { return send(400,{error:error.message}); }
      } else return send(400,{error:'Invalid request.'});
      await saveWorkspace(next);
      return send(200,approvalQueueSnapshot(next,approvalActor,branchManager,url.searchParams.getAll('observed')));
    }
    if (path === '/api/documents/suggest') {
      if (!partner || (!signedIntoCompany && !hasRolePermission(workspace,employee,'documentsManage'))) {
        return send(403,{error:'Document wallet permission is required.'});
      }
      if (!documentAiProvider) return send(503,{error:'AI suggestions are unavailable.'});
      if (body.useAi !== true || typeof body.text !== 'string' || !body.text.trim() ||
        body.text.length > documentSuggestionTextLimit || !['ar','en'].includes(body.language)) {
        return send(400,{error:'Choose AI analysis and provide extracted document text.'});
      }
      // The provider does not read or mutate workspace state, so keep it outside the storage queue.
      void suggestDocument(body.text,body.language,{key:documentAiKey,model:documentAiModel,ollama:documentAiOllama}).then(
        suggestion => {if (!res.destroyed) send(200,suggestion);},
        () => {if (!res.destroyed) send(502,{error:'AI suggestions are unavailable.'});});
      return;
    }
    if(path==='/api/follow-up/choices'){
      const source=demo?.state??workspace,owner=signedIntoCompany||Boolean(demo)||(!partner&&!hostedDemo),viewer=owner?null:employee;
      if(!owner&&(!viewer||!hasRolePermission(source,viewer,'tasks')))return send(403,{error:'Follow-up centre permission is required.'});
      if(body.forNewTicket===true)return send(200,{mentionChoices:publicTicketMentionChoices(source)});
      if(!Array.isArray(body.items)||!body.items.length||body.items.length>1000||body.items.some(i=>!i||typeof i.itemId!=='string'||!Number.isSafeInteger(i.expectedVersion))||new Set(body.items.map(i=>i.itemId)).size!==body.items.length)return send(400,{error:'Choose valid follow-ups.'});
      const visible=followUpItems(source,date(),viewer),items=body.items.map(entry=>visible.find(i=>i.id===entry.itemId));
      if(items.some(i=>!i))return send(404,{error:'Follow-up item is unavailable or outside your branch permissions.'});
      if(items.some((item,index)=>(item.assignment?.version??0)!==body.items[index].expectedVersion))return send(409,{error:'Follow-up changed. Refresh and try again.'});
      if(viewer&&items.some(i=>i.kind==='document'&&i.assignment?.assigneeId!==viewer.id))return send(403,{error:'Only the assigned administrator can update this company document follow-up.'});
      const choices=items.map(item=>new Set(eligibleFollowUpAssignees(source,item,viewer).map(p=>p.id)));
      const common=eligibleFollowUpAssignees(source,items[0],viewer).filter(person=>choices.every(set=>set.has(person.id)));
      const ticket=items.length===1&&items[0].kind==='ticket'?items[0]:null;
      const mentionOnly=Boolean(ticket&&viewer&&!managesBranch(viewer,ticket.branchId));
      return send(200,{assignees:common.map(p=>({id:p.id,name:p.nameAr||p.name,nameEn:p.nameEn||p.name,role:p.role})),canManage:!mentionOnly,canComment:Boolean(ticket),mentionChoices:ticket&&ticket.status!=='completed'?publicTicketMentionChoices(source):[]});
    }
    if (path === '/api/account/avatar' || path === '/api/employee/avatar') {
      const employeePhoto = path === '/api/employee/avatar';
      if (employeePhoto ? !employee : (!signedIntoCompany && !employee)) return send(401, { error: 'سجّل الدخول أولًا.' });
      const photo=body.photo;
      if(typeof photo!=='string' || !/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(photo)) return send(400,{error:'اختر صورة PNG أو JPG صالحة.'});
      const image=Buffer.from(photo.slice(photo.indexOf(',')+1),'base64');
      const signature=photo.startsWith('data:image/png;')?'89504e470d0a1a0a':'ffd8ff';
      if(image.length>500000 || image.subarray(0,signature.length/2).toString('hex')!==signature) return send(400,{error:'الصورة غير صالحة أو حجمها أكبر من المسموح.'});
      if(signedIntoCompany && !employeePhoto) await persistPlatform(partners.map(item=>item.id===partner.id?{...item,account:{...item.account,photo}}:item),platformProfile);
      else {const changed=structuredClone(workspace);changed.staff.find(person=>person.id===employee.id).photo=photo;await saveWorkspace(changed);}
      return send(200,{saved:true,photo});
    }
    if (path === '/api/account/password') {
      if (!signedIntoCompany) return send(403, { error: 'سجّل الدخول بحساب مسؤول الحساب أولًا.' });
      const { password, confirmation } = body;
      const account = partner.account;
      if (typeof password !== 'string' || password.length < 10 || password.length > 128 || password !== confirmation ||
          !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[\p{P}\p{S}]/u.test(password))
        return send(400, { error: 'Use 10–128 characters with uppercase, lowercase, a number and a symbol.' });
      const salt = secret();
      await persistPlatform(partners.map(item => item.id === partner.id ? { ...item,
        account: { ...account, salt, passwordHash: scryptSync(password, salt, 64).toString('hex') } } : item), platformProfile);
      return send(200, { saved: true });
    }
    if (path.startsWith('/api/employee/')) {
      if (!partner && workspace !== state) return send(409, { error: 'تغيّرت بيانات الحساب. أعد المحاولة.' });
      if (path === '/api/employee/invitation') {
        const person = invitedEmployee(workspace, body.token);
        return person
          ? send(200, { email: person.email, company: person.account.company ?? workspace.company })
          : send(400, { error: invalidInvitation });
      }
      if (path === '/api/employee/punch-attempts') {
        if (!employee) return send(401,{error:'Employee sign-in required.'});
        if (!matchesAttemptActor(body,employee.id,partner?.id)) return send(403,{error:'This observation belongs to a different employee.'});
        const error = validateObservation(body);
        if (error) return send(400,{error});
        const previous = await getAttempt(employee.id,body.attemptId);
        const row = recordObservation(previous,employee,body,deviceLabel(req),Date.now());
        if (row !== previous) await saveWorkspace({...workspace},row);
        return send(200,{ok:true,attemptId:body.attemptId,stage:body.stage});
      }
      if (path === '/api/employee/shift-geofence/exit') {
        if (!partner || !employee || !sessionHash) return send(401,{error:'Employee sign-in required.'});
        const kind = body.kind ?? 'exit';
        if (!shiftGeofenceCapability(req) || !['exit','registered','unavailable'].includes(kind) ||
            typeof body.id !== 'string' || !/^[a-f0-9]{64}$/.test(body.id) ||
            !Number.isSafeInteger(body.observedAt) || body.observedAt < 0)
          return send(400,{error:'Invalid worksite monitoring observation.'});
        const current = activeShiftGeofence();
        const now = Date.now();
        if (current.geofence?.id !== body.id || body.observedAt < current.startsAt ||
            body.observedAt >= current.geofence.endsAt || body.observedAt > now + 5000)
          return send(200,{accepted:false});

        const registrations = current.arrival.registrations ?? [];
        const registration = registrations.find(entry => entry.id === body.id);
        if (kind === 'registered') {
          if (registration) return send(200,{accepted:true,duplicate:true});
          const arrival = {...current.arrival,registrations:[...registrations.slice(-19),{id:body.id,at:body.observedAt}]};
          const shiftGeofenceArrivals = workspace.shiftGeofenceArrivals.map(entry => entry === current.arrival ? arrival : entry);
          await saveWorkspace({...workspace,shiftGeofenceArrivals});
          return send(200,{accepted:true});
        }
        const siteEn = current.site.nameEn || current.site.name;
        if (kind === 'unavailable') {
          if (!registration || body.observedAt < registration.at) return send(200,{accepted:false});
          const recent = (workspace.shiftGeofenceInterruptions ?? []).filter(entry => entry.observedAt >= now - geofenceAlertRetention);
          if (recent.some(entry => entry.id === current.shiftKey)) return send(200,{accepted:true,duplicate:true});
          const interruption = {id:current.shiftKey,staffId:employee.id,observedAt:body.observedAt,
            siteName:current.site.name,siteNameEn:siteEn};
          await saveWorkspace({...workspace,shiftGeofenceInterruptions:[...recent,interruption]});
          return send(200,{accepted:true});
        }
        const recent = (workspace.shiftGeofenceAlerts ?? []).filter(alert => alert.observedAt >= now - geofenceAlertRetention);
        if (recent.some(alert => alert.id === current.shiftKey)) return send(200,{accepted:true,duplicate:true});
        const manager = shiftGeofenceManager(workspace,employee);
        const nameAr = employee.nameAr || employee.name || employee.nameEn;
        const nameEn = employee.nameEn || employee.name || employee.nameAr;
        const alert = {id:current.shiftKey,staffId:employee.id,managerId:manager.id,observedAt:body.observedAt,
          bodyAr:`غادر ${nameAr} نطاق موقع العمل (${current.site.name}).`,
          bodyEn:`${nameEn} left the work area (${siteEn}).`};
        await saveWorkspace({...workspace,shiftGeofenceAlerts:[...recent,alert]});
        if (manager.account) void notifyAttendance(manager.account,companyPrefix,{...alert,ttl:1800});
        return send(200,{accepted:true});
      }
      const next = punchBatch ? { ...workspace, punches: [...workspace.punches],
        rejectedPunchAttempts: [...(workspace.rejectedPunchAttempts ?? [])] } : structuredClone(workspace);
      if (path === '/api/employee/team-decision') {
        if (body.status === 'Cancelled') return send(400, { error: 'This request cannot be updated.' });
        if (!employee) return send(401, { error: 'سجّل الدخول أولًا.' });
        const request = next.requests.find(item => item.id === body.id);
        const person = next.staff.find(item => item.id === request?.staffId);
        if (!person || (branchManager && !managesBranch(branchManager, person.branchId)) ||
          (!request.approvalSteps && (!canReviewTeam(employee,workspace) || !isDirectReport(person, employee)))) {
          return send(403, { error: 'الطلب مخصص للمدير المباشر.' });
        }
        try { mutate(next, '/api/decision', body, employee.id, employee); }
        catch (error) { return send(400, { error: error.message }); }
        await saveWorkspace(next);
        void notifyRequestDecision(person.account, companyPrefix, request.id, request.status);
        return send(200, { saved: true, forwarded: request.status === 'Pending' });
      }
      if (path === '/api/employee/notification-language') {
        if (!employee?.account) return send(401, { error: 'سجّل الدخول أولًا.' });
        if (!['ar','en'].includes(body.language)) return send(400,{error:'Choose a supported language.'});
        if (employee.account.notificationLanguage !== body.language &&
          !(body.onlyIfUnset === true && employee.account.notificationLanguage)) {
          next.staff.find(person=>person.id===employee.id).account.notificationLanguage=body.language;
          await saveWorkspace(next);
        }
        return send(200,{saved:true});
      }
      if (path === '/api/employee/native-push-token') {
        if (!employee) return send(401, { error: 'سجّل الدخول أولًا.' });
        if (!validExpoPushToken(body.token)) return send(400, { error: 'تعذّر تفعيل الإشعارات.' });
        for (const person of next.staff) if (person.account?.nativePushTokens) {
          person.account.nativePushTokens = person.account.nativePushTokens.filter(item => item.token !== body.token);
        }
        const account = next.staff.find(person => person.id === employee.id).account;
        account.nativePushTokens = [...(account.nativePushTokens ?? []), { token: body.token, language: body.language === 'en' ? 'en' : 'ar', sessionKey: sessionHash }].slice(-4);
        if (partner) {
          const updated = partners.map(company => {
            if (company.id === partner.id) return { ...company, workspace: next };
            if (!company.workspace?.staff.some(person => person.account?.nativePushTokens?.some(item => item.token === body.token))) return company;
            const cleaned = structuredClone(company);
            for (const person of cleaned.workspace.staff) if (person.account?.nativePushTokens) person.account.nativePushTokens = person.account.nativePushTokens.filter(item => item.token !== body.token);
            return cleaned;
          });
          await persistPlatform(updated, platformProfile);
        } else await saveWorkspace(next);
        return send(200, { saved: true });
      }
      if (path === '/api/employee/push-subscription') {
        if (!employee) return send(401, { error: 'سجّل الدخول أولًا.' });
        if (!pushPublicKey) return send(503, { error: 'الإشعارات غير متاحة حاليًا.' });
        const subscription = pushSubscription(body.subscription, body.language);
        if (!subscription) return send(400, { error: 'تعذّر تفعيل الإشعارات.' });
        for (const person of next.staff) {
          if (person.account?.pushSubscriptions) {
            person.account.pushSubscriptions = person.account.pushSubscriptions.filter(item => item.endpoint !== subscription.endpoint);
          }
        }
        const account = next.staff.find(person => person.id === employee.id).account;
        account.pushSubscriptions = [...(account.pushSubscriptions ?? []), subscription].slice(-4);
        await saveWorkspace(next);
        return send(200, { saved: true });
      }
      if (path === '/api/employee/logout') {
        if (employee) {
          const account = next.staff.find(person => person.id === employee.id).account;
          if (account.nativePushTokens) account.nativePushTokens = account.nativePushTokens.filter(item => item.token !== body.nativePushToken && item.sessionKey !== sessionHash);
          if (account.pushSubscriptions) {
            account.pushSubscriptions = account.pushSubscriptions.filter(item => item.endpoint !== body.pushEndpoint);
          }
          if (account.managerSessions?.includes(sessionHash)) {
            account.managerSessions = account.managerSessions.filter(key => key !== sessionHash);
          } else {
            account.sessionHash = null;
          }
          await saveWorkspace(next);
        }
        cookie = employeeSessionCookie('', companyPrefix);
        return send(200, { signedOut: true });
      }
      if (path === '/api/employee/password') {
        if (!employee) return send(401, { error: 'سجّل الدخول أولًا.' });
        const { password, confirmation } = body;
        const account = next.staff.find(person => person.id === employee.id).account;
        if (typeof password !== 'string' || password.length < 10 || password.length > 128 || password !== confirmation ||
          !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[\p{P}\p{S}]/u.test(password)) {
          return send(400, { error: 'استخدم 10 أحرف على الأقل مع حرف كبير وحرف صغير ورقم ورمز، وتأكد من التطابق.' });
        }
        const credential = secret(), salt = secret();
        account.salt = salt;
        account.passwordHash = scryptSync(password, salt, 64).toString('hex');
        delete account.pendingBrowser;
        delete account.pendingDevice;
        delete account.requestedAt;
        delete account.requestedOn;
        const age = signedInSessionAge;
        if (canUseMultipleDevices(next,employee)) {
          account.managerSessions = [];
          addManagerSession(account, hash(credential), age);
          delete account.sessionHash;
          delete account.employeeSessionExpires;
        } else {
          account.sessionHash = hash(credential);
          account.employeeSessionExpires = Date.now() + age * 1000;
          delete account.managerSessions;
          delete account.managerSessionExpirations;
        }
        await saveWorkspace(next);
        cookie = employeeSessionCookie(credential, companyPrefix, age);
        return send(200, { saved: true });
      }
      if (path === '/api/employee/activate') {
        const person = invitedEmployee(next, body.token);
        if (!person) return send(400, { error: invalidInvitation });
        const { password, confirmation } = body;
        if (typeof password !== 'string' || password.length < 10 || password.length > 128 ||
            !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[\p{P}\p{S}]/u.test(password))
          return send(400, { error: 'استخدم من 10 إلى 128 حرفًا، مع حرف إنجليزي كبير وحرف صغير ورقم ورمز.' });
        if (password !== confirmation) return send(400, { error: 'كلمتا المرور غير متطابقتين.' });
        const salt = secret();
        person.account = { salt, passwordHash: scryptSync(body.password, salt, 64).toString('hex') };
        person.status = 'Active';
        await saveWorkspace(next);
        return send(200, { activated: true });
      }
      if (path === '/api/employee/login') {
        const person = next.staff.find(item => item.status === 'Active' && item.email === string(body.email).toLowerCase() && item.account?.passwordHash);
        if (typeof body.password !== 'string' || body.password.length > 128) return send(401, { error: 'بيانات الدخول غير صحيحة.' });
        const supplied = scryptSync(body.password, person?.account.salt ?? 'invalid-employee', 64);
        if (!person || !timingSafeEqual(supplied, Buffer.from(person.account.passwordHash, 'hex')))
          return send(401, { error: 'بيانات الدخول غير صحيحة.' });
        const age = signedInSessionAge;
        if (canUseMultipleDevices(next,person)) {
          const credential = secret();
          addManagerSession(person.account, hash(credential), age, sessionHash);
          for(const key of ['pendingBrowser','pendingDevice','requestedAt','requestedOn','pendingApprovalSteps','pendingApprovalIndex','pendingApprovalHistory'])delete person.account[key];
          await saveWorkspace(next);
          cookie = employeeSessionCookie(credential, companyPrefix, age);
          return send(200, { approved: true });
        }
        if (!person.account.browser || (browser && person.account.browser === browser)) {
          const credential = secret();
          const newBinding = !person.account.browser;
          if (newBinding) person.account.browser = hash(credential);
          person.account.browserDevice ??= deviceLabel(req);
          const sessionCredential = secret();
          person.account.sessionHash = hash(sessionCredential);
          person.account.employeeSessionExpires = Date.now() + age * 1000;
          await saveWorkspace(next);
          cookie = employeeSessionCookie(sessionCredential, companyPrefix, age);
          if (newBinding) cookie = [employeeCookie(credential, companyPrefix), cookie];
          return send(200, { approved: true });
        }
        // Released mobile clients display the error field for a pending login.
        const pendingReply = { pending:true, error:'طلب تغيير الجهاز بانتظار الموافقة. أعد تسجيل الدخول من هذا الجهاز بعد اعتماد الطلب.' };
        if (person.account.pendingBrowser) {
          if (browser && person.account.pendingBrowser === browser) return send(202, pendingReply);
          return send(409, { error:'يوجد طلب تغيير جهاز قيد المراجعة. استخدم الجهاز الذي أرسل الطلب أو انتظر قرار المسؤول.' });
        }
        if(autoApprovesOwnRequests(next,person)){
          if (body.requestChange !== true) return send(403, { changeRequired:true, explicitChangeAllowed:true });
          const now=new Date().toISOString(),requestId=randomUUID(),credential=secret(),sessionCredential=secret();
          (next.browserRequestHistory??=[]).push({staffId:person.id,requestId,name:person.nameAr||person.name,submittedOn:date(),status:'Approved',approverId:'system',autoApproved:true,autoApprovalReason:'administrator-without-direct-manager',decidedAt:now,approvalHistory:[{approverId:'system',status:'Approved',at:now}]});
          person.account.browser=hash(credential);person.account.browserDevice=deviceLabel(req);
          for(const key of ['pendingBrowser','pendingDevice','requestedAt','requestedOn','pendingApprovalSteps','pendingApprovalIndex','pendingApprovalHistory','managerSessions','managerSessionExpirations','pushSubscriptions'])delete person.account[key];
          person.account.sessionHash=hash(sessionCredential);person.account.employeeSessionExpires=Date.now()+age*1000;
          person.account.lastDeviceDecision={decision:'approve',at:now,by:'system'};
          await saveWorkspace(next);cookie=[employeeCookie(credential,companyPrefix),employeeSessionCookie(sessionCredential,companyPrefix,age)];
          void notifyRequestDecision(workspace.staff.find(item => item.id === person.id)?.account, companyPrefix, requestId, 'Approved');
          return send(200,{approved:true,autoApproved:true});
        }
        try{beginBrowserApproval(next,person,deviceChangeApprovalSteps(next,person));}
        catch(error){return send(409,{error:error.message});}
        const credential = secret();
        person.account.pendingBrowser = hash(credential);
        person.account.pendingDevice = deviceLabel(req);
        person.account.requestedAt = randomUUID();
        person.account.requestedOn = date();
        await saveWorkspace(next);
        notifyBrowserReviewers(next, person, companyPrefix);
        cookie = employeeCookie(credential, companyPrefix);
        return send(202, pendingReply);
      }
      if(path==='/api/employee/follow-up/tickets'){
        if(!employee)return send(403,{error:'Follow-up centre permission is required.'});
        const canManage=hasRolePermission(workspace,employee,'tasks');
        if(!canManage&&!ticketOperations.has(body.operation)&&body.operation!=='comment')return send(403,{error:'Follow-up centre permission is required.'});
        if(body.operation==='delete'){
          const status=deleteFollowUpTicket(next,body,employee,date());
          if(status!==200)return send(status,{error:followUpDeleteError[status]});
          await saveWorkspace(next);
          return send(200,{saved:true});
        }
        let record;
        try{
          if(body.operation==='create')record=createFollowUpTicket(next,body,employee,date());
          else if((ticketOperations.has(body.operation)||['details','comment','submit-delivery','approve-delivery','close-ticket','request-close','cancel-close','approve-close','reject-close'].includes(body.operation))&&Number.isSafeInteger(body.expectedVersion))record=updateFollowUp(next,body,employee,date());
          else return send(400,{error:'Choose a valid follow-up operation.'});
        }catch(error){return send(400,{error:error.message});}
        await saveWorkspace(next);
        void notifyFollowUpAssignments(workspace,next,companyPrefix);
        return send(200,{saved:true,number:record.snapshot.number});
      }
      if(path==='/api/employee/follow-up/update'){
        if(!employee||!hasRolePermission(workspace,employee,'tasks'))return send(403,{error:'Follow-up centre permission is required.'});
        const item=followUpItems(next,date(),employee).find(i=>i.id===body.itemId);
        if(!item||!['completed',item.status].includes(body.status))return send(400,{error:'Receive the task before starting it.'});
        try{updateFollowUp(next,{itemId:body.itemId,expectedVersion:body.expectedVersion,operation:'details',assigneeId:body.assigneeId,status:body.status,dueOn:item.dueOn??null},employee,date());}catch(error){return send(400,{error:error.message});}
        await saveWorkspace(next);
        void notifyFollowUpAssignments(workspace,next,companyPrefix);
        return send(200,{saved:true});
      }
      if(path==='/api/employee/follow-up/receive'){
        if(!employee)return send(401,{error:'Sign in first.'});
        try{receiveFollowUp(next,body,employee,date());}catch(error){return send(400,{error:error.message});}
        await saveWorkspace(next);return send(200,{saved:true});
      }
      if (path === '/api/employee/device-approval') {
        if (!employee && !signedIntoCompany) return send(401, { error: 'سجّل الدخول للموافقة على الطلب.' });
        const submitted = body.decisionKey === undefined ? null : managerDecisionResult(workspace, approvalActor, body, true);
        if (body.decisionKey !== undefined && !submitted?.matches)
          return send(400,{error:'Invalid request.'});
        if (submitted?.prior) {
          const person = workspace.staff.find(item=>item.id===submitted.prior.staffId);
          if (body.staffId!==person?.id || branchManager && !managesBranch(branchManager, person.branchId))
            return send(403,{error:'This action is outside your branch permissions.'});
          return send(200,submitted.prior.result);
        }
        const person = next.staff.find(item => item.id === body.staffId && item.account?.pendingBrowser &&
          item.account.requestedAt === body.requestId);
        if (!person || !['approve', 'reject'].includes(body.decision)) return send(400, { error: 'الطلب غير متاح.' });
        if (submitted && body.expectedStage !== undefined && body.expectedStage !== (person.account.pendingApprovalIndex??0))
          return send(409,{error:'This request cannot be updated.'});
        let browserDecision;
        try{browserDecision=decideBrowserApproval(next,person,employee,body.decision,signedIntoCompany);}
        catch(error){return send(403,{error:error.message});}
        if (branchManager && !managesBranch(branchManager, person.branchId))
          return send(403, { error: 'This action is outside your branch permissions.' });
        if (body.rejectionNote !== undefined && (typeof body.rejectionNote !== 'string' || body.rejectionNote.length > 2000))
          return send(400, { error: 'Enter notes up to 2000 characters.' });
        if(browserDecision.forwarded){
          const result = {saved:true,forwarded:true,...(submitted ? {row:null} : {})};
          submitted?.remember(next,result,person.id);
          await saveWorkspace(next);
          notifyBrowserReviewers(next, person, companyPrefix);
          return send(200,result);
        }
        const previousAccount = workspace.staff.find(item => item.id === person.id).account;
        finishBrowserDecision(next,person,browserDecision,{id:body.requestId,status:body.decision === 'approve' ? 'Approved' : 'Declined',rejectionNote:body.rejectionNote},signedIntoCompany);
        const result = {saved:true,...(submitted ? {row:requestListRow({...next.browserRequestHistory.at(-1),id:body.requestId,
          type:'Browser change',browser:true})} : {})};
        submitted?.remember(next,result,person.id);
        await saveWorkspace(next);
        void notifyRequestDecision(previousAccount, companyPrefix, body.requestId, body.decision === 'approve' ? 'Approved' : 'Declined');
        return send(200, result);
      }
      if (path === '/api/employee/punch-area') {
        if (!employee) return send(401, { error: 'سجّل الدخول أولًا.' });
        const { latitude, longitude, accuracy } = body;
        const now = Date.now(), today = date();
        const windows = employeePunchWindows(workspace, employee, today);
        const {openPunch,nextPunch} = punchSession(workspace.punches.filter(entry => entry.staffId === employee.id), windows, now, today);
        const timing = punchTiming(windows, now, nextPunch, openPunchShift(windows, openPunch), openPunch);
        const punchDay = punchScheduleDay(today, timing.shiftStart);
        if (scheduledPunchAnywhere(workspace, employee, punchDay) && allowsScheduledPunchAnywhere(workspace, employee, punchDay))
          return send(200, { inside: true });
        const match = verifyPunchLocation(workspace, employee.id, latitude, longitude, accuracy, punchDay);
        return send(200, { inside: Boolean(match.site) });
      }
      const durablePunch = path === '/api/employee/punch-delivery';
      const action = { '/api/employee/punch': '/api/punch', '/api/employee/punch-delivery': '/api/punch',
        '/api/employee/requests': '/api/requests' }[path];
      if (!action) return send(404, { error: 'Page not found.' });
      const delegated=action==='/api/requests'&&Object.hasOwn(body,'onBehalfOf');
      if (!employee && !(signedIntoCompany&&delegated)) return send(401, { error: 'يلزم استخدام المتصفح المعتمد.' });
      const applicant=delegated?delegatedApplicant(body.onBehalfOf):employee;
      if(!applicant)return send(403,{error:'This action is outside your branch permissions.'});
      const punch = action === '/api/punch';
      if (punch && !matchesAttemptActor(body,employee.id,partner?.id))
        return send(403,{error:'This punch belongs to a different employee.'});
      const validQueuedId = typeof body.punchId === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.punchId);
      if (durablePunch) {
        if (punchBatch?.inputError) return send(punchBatch.inputError.code, {error:punchBatch.inputError.error});
        if (!partner || body.queuedStaffId !== employee.id || body.companyId !== partner.id)
          return send(403, {error:'This punch belongs to a different employee.'});
        if (!validQueuedId || !['in','out'].includes(body.kind))
          return send(400, {error:'Invalid punch identifier or type.'});
      }
      const deliveryPayload = durablePunch ? JSON.stringify([
        body.kind, body.capturedAt, body.shiftStart, body.shiftEnd, body.flexible,
        body.latitude, body.longitude, body.accuracy,
      ]) : null;
      const candidateId = body.punchId ?? body.attemptId;
      const attemptId = punch && validAttemptId(candidateId) ? candidateId : punch ? randomUUID() : null;
      const previous = punch && validAttemptId(candidateId) ? await getAttempt(employee.id,attemptId) : null;
      const at = punchBatch?.receivedAt ?? Date.now();
      const device = deviceLabel(req);
      const receivedAt = new Date(at).toISOString();
      const rejectedReceipt = error => ({receipt:{id:attemptId,status:'rejected',receivedAt,error}});
      const finishPunch = async (code, response, outcome, reason = '', replayable = true, attendanceRecord) => {
        if (previous?.server && !previous.server.retryable) {
          const annotated = noteRefusedReplay(previous,body,device,at,code,reason);
          if (annotated !== previous) await saveWorkspace(next,annotated);
          return send(code,response);
        }
        const row = recordServerAttempt(previous,employee,body,attemptId,device,at,code,response,outcome,reason);
        if (durablePunch) row.server.deliveryPayload = deliveryPayload;
        if (!replayable) row.server.retryable = true;
        if (response.outsideTimeWindow || attendanceRecord?.awaitingShiftReview) row.awaitingShiftReview = true;
        if (attendanceRecord?.site) row.site = attendanceRecord.site;
        row.deviceDetails = punchDeviceDetails(req);
        if (outcome === 'accepted') row.punchTime = response.punchTime;
        await saveWorkspace(next,row);
        return send(code,response);
      };
      if (punch && punchBatch?.inputError) {
        const {code,error} = punchBatch.inputError;
        return await finishPunch(code,{error},'rejected',error,false);
      }
      let queuedPunch = null;
      const buffered = punch && Object.hasOwn(body,'punchId');
      if (buffered && !durablePunch && !queuedPunchEnabled(employee)) {
        const error = 'Buffered punches are not enabled for this account.';
        return await finishPunch(403,{error},'rejected',error,false);
      }
      if (buffered && !validQueuedId) {
        const error = 'Invalid punch identifier.';
        return await finishPunch(400,{error},'rejected',error,false);
      }
      if (previous?.server && !previous.server.retryable) {
        if (durablePunch && previous.server.deliveryPayload != null && previous.server.deliveryPayload !== deliveryPayload)
          return send(409, {error:'Punch identifier was already used for different punch data.'});
        if (previous.kind !== body.kind) {
          const error = 'Punch identifier was already used for a different punch.';
          return await finishPunch(409,{error},'rejected',error);
        }
        const {code,body:reply} = previous.server;
        if (buffered && !reply.receipt) {
          const receipt = {id:attemptId,status:previous.outcome,receivedAt:new Date(previous.receivedAt).toISOString()};
          return send(200,previous.outcome === 'accepted' ? {saved:true,punchTime:previous.punchTime,receipt} :
            {receipt:{...receipt,error:previous.reason}});
        }
        return send(code,reply);
      }
      if(buffered){
        const id=body.punchId, capturedAt=body.capturedAt;
        const existing=next.punches.find(p=>p.staffId===employee.id&&p.punchId===id);
        if(existing)return await finishPunch(200,{saved:true,punchTime:existing.time,receipt:{id,status:'accepted',receivedAt:existing.receivedAt}},'accepted','',true,existing);
        const rejected=next.rejectedPunchAttempts?.find(p=>p.staffId===employee.id&&p.punchId===id);
        if(rejected)return await finishPunch(200,{receipt:{id,status:'rejected',receivedAt:rejected.receivedAt,error:rejected.reason}},'rejected',rejected.reason,true,rejected);
        // A captured event may sync after midnight. The mutation checks the shift and
        // location at capture time; the age and ordering limits still apply to retries.
        if(!Number.isSafeInteger(capturedAt)||capturedAt<0||capturedAt>at+5000||at-capturedAt>86400000||
           next.punches.some(p=>p.staffId===employee.id&&Date.parse(p.time)>capturedAt))
          return await finishPunch(200,rejectedReceipt('Use an attendance correction for this punch.'),'rejected','Use an attendance correction for this punch.');
        queuedPunch={id,capturedAt,receivedAt};
      }
      try { mutate(next, action, { ...body, device, deviceDetails:punchDeviceDetails(req) }, applicant.id,
        applicant.id===employee?.id||(!employee&&applicant.email?.toLowerCase()===partner?.email?.toLowerCase())?undefined:employee??{id:'account-owner'},false,queuedPunch,punch ? partner?.id : undefined); }
      catch (error) {
        if (!(error instanceof PunchRejected)) {
          if (durablePunch) throw error;
          return punch ? await finishPunch(400,{error:error.message},'rejected',error.message) :
          send(400, { error: error.message });
        }
        (next.rejectedPunchAttempts ??= []).push(error.attempt);
        if(queuedPunch)return await finishPunch(200,{receipt:{id:queuedPunch.id,status:'rejected',receivedAt:queuedPunch.receivedAt,error:error.message}},'rejected',error.message,true,error.attempt);
        if (error.attempt.awaitingShiftReview) return await finishPunch(200,{saved:true, punchTime:error.attempt.time, outsideTimeWindow:true},'rejected',error.message,true,error.attempt);
        return await finishPunch(400,{error:error.message,attemptRecorded:true},'rejected',error.message,true,error.attempt);
      }
      let showEncouragement = false;
      if (action === '/api/punch' && encouragementSettings(next, employee.branchId).enabled) {
        if (punchBatch) next.staff = next.staff.map(item => item.id === employee.id ? structuredClone(item) : item);
        const person = next.staff.find(item => item.id === employee.id);
        const today = next.punches.at(-1).date;
        const account = person.account ??= {};
        const shownOn = account.encouragementShownOn ?? (account.encouragementWeek?.shownDates?.includes(today) ? today : null);
        const decision = dailyGreetingDecision(shownOn, today);
        account.encouragementShownOn = decision.shownOn;
        showEncouragement = decision.show;
      }
      if (action === '/api/requests') {
        await saveWorkspace(next);
        const submitted = next.requests.at(-1);
        if (submitted?.autoApproved) void notifyRequestDecision(applicant.account, companyPrefix, submitted.id, submitted.status);
        const row = hasCompanyAccess && url.searchParams.get('reply')==='row' ? requestListRow(requestSummary(submitted,next)) : undefined;
        return send(200, { saved:true, row });
      }
      return await finishPunch(200, { saved:true, punchTime:next.punches.at(-1).time, showEncouragement,
        ...(queuedPunch ? {receipt:{id:queuedPunch.id,status:'accepted',receivedAt:queuedPunch.receivedAt}} : {}) },'accepted','',true,next.punches.at(-1));
    }
    const source = demo?.state ?? workspace;
    const compactPreference = path === '/api/request-preferences' && body.compact === true;
    // The compact mutation replaces the affected settings maps without editing their original values.
    const next = compactPreference ? {...source} : structuredClone(source);
    const staffDraft=path==='/api/staff/update'?source.staffDrafts?.find(item=>item.id===body.staffId):null;
    if(path==='/api/staff/update'&&body.completeOnboarding===true&&!staffDraft)
      return send(409,{error:'ملف الموظف قيد الاستكمال غير متاح. حدّث الصفحة.'});
    if(staffDraft){
      if(body.completeOnboarding!==true)return send(400,{error:'استكمل الملف من شاشة تسجيل الموظف.'});
      if(branchManager&&(!managesBranch(branchManager,staffDraft.branchId)||!hasRolePermission(workspace,employee,'staffCreate')||
        !hasRolePermission(workspace,employee,'staffEdit')||
        staffDraft.contractType==='Annual'&&!hasRolePermission(workspace,employee,'staffSalary')))
        return send(403,{error:'This action is outside your branch permissions.'});
      if(Object.hasOwn(body,'permissionRole')||(Object.hasOwn(body,'contractType')&&body.contractType!==staffDraft.contractType))
        return send(400,{error:'نوع العقد محدد في قرار التوظيف. يمكن تعديل الصلاحيات بعد تسجيل الموظف.'});
      body={...body,contractType:staffDraft.contractType,branchId:body.branchId??staffDraft.branchId};
    }
    const changesPermissionRole=['/api/staff','/api/staff/update'].includes(path)&&Object.hasOwn(body,'permissionRole');
    if(changesPermissionRole){
      if(!signedIntoCompany&&!canDistributePermissions(workspace,employee)&&partner)return send(403,{error:'Permission distribution access required.'});
      if(!workspace.staffRoles.includes(body.permissionRole))return send(400,{error:'Choose a valid permission role.'});
      const previous=workspace.staff.find(p=>p.id===body.staffId);
      if(path==='/api/staff/update'&&(!previous||body.expectedPermissionRole!==(previous.role??null)))return send(409,{error:'Employee role changed. Reload and try again.'});
      if (!signedIntoCompany && partner && previous?.role !== body.permissionRole &&
        (isGeneralManagerRole(previous?.role) || isGeneralManagerRole(body.permissionRole)))
        return send(403,{error:'Only the account owner may assign or remove the General Manager role.'});
      if(!signedIntoCompany&&partner&&(workspace.rolePermissions?.[body.permissionRole]?.managePermissions||workspace.rolePermissions?.[previous?.role]?.managePermissions)&&previous?.role!==body.permissionRole)return send(403,{error:'Only the account owner may assign a permission-distribution role.'});
    }
    if (branchManager) {
      try { authorizeBranchAction(workspace, branchManager, staffDraft?'/api/staff':path, body); }
      catch (error) { return send(403, { error: error.message }); }
    }
    const submittedDecision = path === '/api/decision' && body.decisionKey !== undefined ?
      managerDecisionResult(source, approvalActor, body, false) : null;
    if (path === '/api/decision' && body.decisionKey !== undefined && !submittedDecision?.matches)
      return send(400,{error:'Invalid request.'});
    if (submittedDecision?.prior) return send(200,submittedDecision.prior.result);
    if (submittedDecision && body.expectedStage!==undefined &&
        body.expectedStage!==(source.requests.find(item=>item.id===body.id)?.approvalIndex??0))
      return send(409,{error:'This request cannot be updated.'});
    let exportReceipt;
    const issuingReport=path==='/api/issued-reports'||(path==='/api/payroll'&&body.operation==='export');
    if(issuingReport&&Object.hasOwn(body,'clientExportId')){
      if(!validAttemptId(body.clientExportId))return send(400,{error:'Invalid report identifier.'});
      const actor=signedIntoCompany||demo?'account-owner':employee?.id??'workspace-admin';
      exportReceipt={id:body.clientExportId,actor,fingerprint:hash(JSON.stringify(body))};
      const prior=(source.issuedReports??[]).find(report=>
        report.exportReceipt?.id===exportReceipt.id&&report.exportReceipt.actor===actor);
      if(prior){
        const visible=visibleWorkspace(source);
        if(!visible.issuedReports?.some(report=>report.id===prior.id))return send(403,{error:'Report not found.'});
        if(prior.exportReceipt.fingerprint!==exportReceipt.fingerprint)
          return send(409,{error:'This report was already issued with different details.'});
        const {exportReceipt:receipt,...issuedReport}=prior;
        return send(200,{...publicState(visible),admin,isCompanyOwner:Boolean(signedIntoCompany),canManageCompany,
          ...(path==='/api/payroll'?{payrollReportId:prior.id}:{}),issuedReport});
      }
    }
    if(path==='/api/decision'&&body.status==='Cancelled'&&Object.hasOwn(body,'clientCancellationId')){
      if(!validAttemptId(body.clientCancellationId))return send(400,{error:'Invalid request identifier.'});
      const actor=signedIntoCompany?'account-owner':employee?.id;
      const prior=actor&&source.requests.find(item=>item.type==='Leave cancellation'&&item.leaveRequestId===body.id&&
        item.approverId===actor&&item.clientCancellationId===body.clientCancellationId);
      if(prior){
        if(prior.note!==string(body.cancellationReason))return send(409,{error:'This cancellation was already saved with a different reason.'});
        return send(200,{...publicState(visibleWorkspace(source)),admin,isCompanyOwner:Boolean(signedIntoCompany),canManageCompany});
      }
    }
    if (path === '/api/leave-balances/adjust') {
      if (!partner || (!signedIntoCompany && !branchManager)) return send(403, {error:'Employee editing permission is required.'});
      const {operation, days, requestId} = body;
      const person = next.staff.find(item => item.id === body.staffId &&
        (item.status !== 'Removed' || (operation === 'settle' && item.termination)));
      const note = string(body.note).trim();
      const balance = person && annualLeaveBalance(person, date(), next.requests, next.leavePreferences);
      if (balance?.accrued == null || person.joinDate > date())
        return send(400, {error:'Set the employee contract and annual leave entitlement first.'});
      const actor = signedIntoCompany ? 'account-owner' : employee.id;
      if (operation === 'settle') {
        const {endDate, finalBalance, expectedSettlementId} = body;
        if (!validDate(endDate) || endDate < person.joinDate || endDate > date() ||
            (person.termination && endDate > person.termination.date) ||
            !Number.isFinite(finalBalance) || Math.abs(finalBalance) > 99999 ||
            Math.abs(finalBalance * 100 - Math.round(finalBalance * 100)) > 1e-7 ||
            !note || note.length > 1000 || typeof requestId !== 'string' || !/^[a-f0-9-]{36}$/i.test(requestId))
          return send(400, {error:'Enter a valid last working day, final balance and audit note.'});
        const previous = person.leaveSettlement;
        if (previous?.id === requestId) {
          if (previous.date !== endDate || previous.balance !== finalBalance || previous.note !== note || previous.actor !== actor)
            return send(409, {error:'This adjustment was already submitted with different details.'});
        } else {
          if ((previous?.id ?? null) !== expectedSettlementId)
            return send(409, {error:'The leave settlement changed. Reload and try again.'});
          person.leaveSettlement = {id:requestId, at:new Date().toISOString(), date:endDate, balance:finalBalance, note, actor};
          await saveWorkspace(next);
        }
        return send(200, {...publicState(visibleWorkspace(next)), admin, isCompanyOwner:Boolean(signedIntoCompany), canManageCompany});
      }
      if (balance.endDate)
        return send(409, {error:'Update the final leave settlement for this employee.'});
      if (operation === 'remove') {
        const entries = person.leaveBalanceAdjustments ?? [];
        const index = entries.findIndex(entry => entry.id && entry.id === body.adjustmentId);
        if (index < 0) {
          if ((person.removedLeaveBalanceAdjustments ?? []).some(entry => entry.id === body.adjustmentId))
            return send(200, {...publicState(visibleWorkspace(next)), admin, isCompanyOwner:Boolean(signedIntoCompany), canManageCompany});
          return send(404, {error:'This adjustment no longer exists. Reload and try again.'});
        }
        const [removed] = entries.splice(index, 1);
        (person.removedLeaveBalanceAdjustments ??= []).push({...removed, removedAt:new Date().toISOString(), removedBy:actor});
        await saveWorkspace(next);
        return send(200, {...publicState(visibleWorkspace(next)), admin, isCompanyOwner:Boolean(signedIntoCompany), canManageCompany});
      }
      if (!['add', 'deduct'].includes(operation) || !Number.isFinite(days) || days <= 0 || days > 99999 ||
          Math.abs(days * 100 - Math.round(days * 100)) > 1e-7 || !note || note.length > 1000 ||
          typeof requestId !== 'string' || !/^[a-f0-9-]{36}$/i.test(requestId))
        return send(400, {error:'Enter a valid number of days and a note up to 1000 characters.'});
      const entries = person.leaveBalanceAdjustments ??= [];
      const delta = operation === 'add' ? days : -days;
      const previous = entries.find(entry => entry.id === requestId);
      if (previous && (previous.days !== delta || previous.note !== note || previous.actor !== actor))
        return send(409, {error:'This adjustment was already submitted with different details.'});
      if (!previous) {
        entries.push({id:requestId, at:new Date().toISOString(), days:delta, note, actor});
        await saveWorkspace(next);
      }
      return send(200, {...publicState(visibleWorkspace(next)), admin, isCompanyOwner:Boolean(signedIntoCompany), canManageCompany});
    }
    if(path==='/api/follow-up/receive'){
      try{receiveFollowUp(next,body,employee,date());}catch(error){return send(400,{error:error.message});}
      if(demo)demo.state=next;else await saveWorkspace(next);
      return send(200,{...publicState(visibleWorkspace(next)),admin,isCompanyOwner:Boolean(signedIntoCompany),canManageCompany});
    }
    if(path==='/api/follow-up/create'){
      let ticket;
      try{ticket=createFollowUpTicket(next,body,branchManager,date());}catch(error){return send(400,{error:error.message});}
      if(demo)demo.state=next;else await saveWorkspace(next);
      if(!demo)void notifyFollowUpAssignments(workspace,next,companyPrefix);
      return send(200,{...publicState(visibleWorkspace(next)),admin,isCompanyOwner:Boolean(signedIntoCompany),canManageCompany,ticketNumber:ticket.snapshot.number});
    }
    if(path==='/api/follow-up/delete'){
      const status=deleteFollowUpTicket(next,body,branchManager,date());
      if(status!==200)return send(status,{error:followUpDeleteError[status]});
      if(demo)demo.state=next;else await saveWorkspace(next);
      return send(200,{...publicState(visibleWorkspace(next)),admin,isCompanyOwner:Boolean(signedIntoCompany),canManageCompany});
    }
    if(path==='/api/staff/enrich'){
      let patch;
      try{
        patch=enrichmentPatch(next.staff,body);
        if(branchManager)authorizeBranchAction(workspace,branchManager,'/api/staff/update',patch);
        mutate(next,'/api/staff/update',patch);
      }catch(error){return send(400,{error:error.message});}
      const person=next.staff.find(p=>p.id===patch.staffId);
      person.enrichmentHistory=[...(person.enrichmentHistory??[]).slice(-99),{at:new Date().toISOString(),by:signedIntoCompany?'account-owner':employee?.id,fields:Object.keys(patch).filter(k=>k!=='staffId')}];
      if(demo)demo.state=next;else await saveWorkspace(next);
      return send(200,{updated:true,fields:Object.keys(patch).filter(k=>k!=='staffId')});
    }
    if(path==='/api/staff/recovery-link'){
      const person=next.staff.find(p=>p.id===body.staffId&&p.status==='Active'&&p.account?.passwordHash);
      if(!partner||!person)return send(400,{error:'The employee must activate their account first.'});
      const origin=invitationOrigin();if(!origin)return send(503,{error:'Configure the public invitation origin.'});
      const jobs=requestRecovery([{...partner,workspace:next}],{email:person.email,companyId:partner.id,kind:'employee',staffId:person.id},{origin});
      if(!jobs.length)return send(429,{error:'A recovery link was requested recently. Try again in five minutes.'});
      await saveWorkspace(next);
      const delivered=await deliverRecoveryMail(jobs[0]);
      if(!delivered)return send(503,{error:'Could not send the recovery email. Try again later.'});
      return send(200,{sent:true});
    }
    if(path==='/api/role-permissions'){
      if(!signedIntoCompany&&!canDistributePermissions(workspace,employee))return send(403,{error:'Permission distribution access required.'});
      if(!signedIntoCompany&&Object.hasOwn(body,'managePermissions'))return send(403,{error:'Only the account owner may grant or revoke permission distribution.'});
      try{updateRolePermissions(next,body);}catch(error){return send(400,{error:error.message});}
      next.rolePermissions[body.role].updatedBy=signedIntoCompany?'account-owner':employee.id;
      if(demo)demo.state=next;else await saveWorkspace(next);
      return send(200,{...publicState(visibleWorkspace(next)),admin,isCompanyOwner:Boolean(signedIntoCompany),canManageCompany});
    }
    if (path === '/api/setup-guide' && !signedIntoCompany) return send(403, { error: 'Account administrator access required.' });
    if (path === '/api/notification-settings') body.scopeUserId = branchManager?.id ?? null;
    if (path === '/api/notification-settings') body.scopeBranchId = body.key==='display' ? null : branchManager?.branchId ?? null;
    if (path === '/api/notification-preferences') body.scopeBranchId = branchManager?.branchId ?? null;
    if (path === '/api/attendance-report-settings') body.scopeBranchId = branchManager?.branchId ?? null;
    if (path === '/api/follow-up-mail-settings') body.scopeBranchId = branchManager?.branchId ?? null;
    if (path === '/api/official-holidays') body.scopeBranchId = branchManager?.branchId ?? null;
    if (path === '/api/request-preferences') body.scopeBranchId = branchManager?.branchId ?? null;
    if (compactPreference) {
      try { mutate(next,path,body); }
      catch (error) { return send(400,{error:error.message}); }
      const keys=['requestPreferences','branchRequestPreferences','requestContracts','branchRequestContracts',
        'correctionMonthlyLimit','branchCorrectionMonthlyLimits'];
      const changed=keys.some(key=>!isDeepStrictEqual(source[key],next[key]));
      const started=performance.now();
      if(changed) {
        if(demo)demo.state=next;
        else await saveWorkspace(next);
      }
      const timing=res.getHeader('Server-Timing');
      res.setHeader('Server-Timing',[timing,'persist;dur='+(performance.now()-started).toFixed(1)].filter(Boolean).join(', '));
      const preference={enabled:employeeRequestEnabled(next,{branchId:body.scopeBranchId},body.type)};
      if(Object.hasOwn(body,'contractTypes'))preference.contractTypes=requestContractTypes(next,body.type,body.scopeBranchId);
      if(Object.hasOwn(body,'correctionMonthlyLimit'))preference.correctionMonthlyLimit=correctionMonthlyLimit(next,body.scopeBranchId);
      return send(200,{preference});
    }
    if (path === '/api/encouragement-settings') body.scopeBranchId = branchManager?.branchId ?? null;
    if(['/api/follow-up/assign','/api/follow-up/assign-bulk','/api/follow-up/update'].includes(path)){
      try{(path.endsWith('/assign-bulk')?assignFollowUpBatch:path.endsWith('/assign')?assignFollowUp:updateFollowUp)(next,body,branchManager??null,date());}catch(error){return send(400,{error:error.message});}
      if(demo)demo.state=next;else await saveWorkspace(next);
      if(!demo)void notifyFollowUpAssignments(workspace,next,companyPrefix);
      return send(200,{...publicState(visibleWorkspace(next)),admin,isCompanyOwner:Boolean(signedIntoCompany),canManageCompany});
    }
    if (path==='/api/employment-mail-settings'&&!signedIntoCompany&&!demo)
      return send(403,{error:'Only the account owner can configure company employment messages.'});
    if (path === '/api/payroll-notification-settings' && !signedIntoCompany && !demo && !canConfigurePayrollNotices(workspace, branchManager))
      return send(403,{error:'Payroll notification settings require permission for all company branches.'});
    if (path === '/api/payroll') {
      let payrollReportId;
      try { payrollReportId = mutatePayroll(next, body, { owner: signedIntoCompany || Boolean(demo) || (!partner && !hostedDemo), manager: branchManager }); }
      catch (error) { return send(400, { error: error.message }); }
      const issuedReport=exportReceipt&&next.issuedReports?.find(report=>report.id===payrollReportId);
      if(issuedReport)next.issuedReports[0]={...issuedReport,exportReceipt};
      if (demo) demo.state = next; else await saveWorkspace(next);
      if (!demo && body.operation === 'approve' && runtime.delivery) {
        const run = next.payrollRuns.find(item => item.month === body.month);
        if (run.payrollNotice?.email) {
          const url = new URL(companyPrefix + '/#payroll/' + run.month, process.env.DAWAMAK_PUBLIC_ORIGIN || 'https://www.dawamkom.net').href;
          for (const person of next.staff.filter(item => run.payrollNotice.ids.includes(item.id))) {
            const to = person.email?.trim();
            if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) continue;
            const link = hasRolePermission(next,person,'payrollView') ? url : undefined;
            void deliverMonthlyEmployeeMail({to,...payrollApprovedEmail({month:run.month,person,url:link})}).then(result=>{
              if (!result.sent) console.error('Payroll notification mail unavailable.');
            }).catch(()=>console.error('Payroll notification mail unavailable.'));
          }
        }
      }
      const visible=visibleWorkspace(next);
      return send(200, { ...publicState(visible), admin, isCompanyOwner: Boolean(signedIntoCompany), canManageCompany, payrollReportId,
        issuedReport: visible.issuedReports?.some(report=>report.id===payrollReportId)?issuedReport:undefined });
    }
    const staffLink = path === '/api/staff/activation-link';
    if (!demo && !partner && path === '/api/staff/update' && workspace !== state) {
      return send(409, { error: 'تغيّرت بيانات الحساب. أعد المحاولة.' });
    }
    if (staffLink) {
      if (demo) return send(403, { error: 'Administrator access required.' });
      if (!partner && workspace !== state) return send(409, { error: 'تغيّرت بيانات الحساب. أعد المحاولة.' });
    } else {
      const companyApprover = signedIntoCompany && path === '/api/decision'
        ? body.status === 'Cancelled' ? {id:'account-owner'} : next.staff.find(person => eligibleApprover(person,next) &&
          approvalStepMembers(next,next.requests.find(request => request.id === body.id) ?? {}).includes(person.id)) : employee;
      try { mutate(next, staffDraft?'/api/staff':path, body, undefined, signedIntoCompany&&companyApprover?{...companyApprover,accountOwnerAction:true}:companyApprover,
        Boolean(branchManager && !hasRolePermission(workspace,branchManager,'staffSalary')),null,partner?.id); }
      catch (error) { return send(400, { error: error.message }); }
      if(staffDraft){
        const person=next.staff.at(-1);
        Object.assign(person,{id:staffDraft.id,role:next.staffRoles.includes('Employee')?'Employee':null,recruitmentCandidateId:staffDraft.recruitmentCandidateId});
        next.staffDrafts=next.staffDrafts.filter(item=>item.id!==staffDraft.id);
      }
      if(branchManager&&path==='/api/staff')next.staff.at(-1).role=next.staffRoles.includes('Employee')?'Employee':null;
      if(changesPermissionRole){
        const person=path==='/api/staff'?next.staff.at(-1):next.staff.find(p=>p.id===body.staffId),previous=workspace.staff.find(p=>p.id===person.id);
        if(previous?.role!==body.permissionRole){
          person.role=body.permissionRole;person.roleBranchIds={...person.roleBranchIds,[person.role]:person.branchId?[person.branchId]:[]};
          person.permissionRoleHistory=[...(person.permissionRoleHistory??[]).slice(-99),{at:new Date().toISOString(),by:signedIntoCompany?'account-owner':employee?.id,from:previous?.role??null,to:person.role}];
        }
      }
      if (branchManager && path === '/api/issued-reports') next.issuedReports[0].branchId = branchManager.branchId;
    }
    if (!demo && (staffLink || path === '/api/staff' || staffDraft)) {
      const person = staffLink ? next.staff.find(item => item.id === body.staffId && item.status === 'Pending activation') : next.staff.at(-1);
      if (!person) return send(404, { error: invalidInvitation });
      const token = secret();
      const origin = invitationOrigin();
      if (!origin) return send(503, { error: 'Configure the public invitation origin.' });
      const url = new URL(companyPrefix + '/employee', origin);
      url.hash = 'activate=' + token;
      person.account = { activationHash: hash(token), activationExpires: Date.now() + 48 * 60 * 60 * 1000, company: next.company };
      await saveWorkspace(next);
      if(!staffLink)void notifyEmployment(next,person,date()).catch(error=>console.error('Employment mail unavailable:',error.name));
      const invitation = staffLink&&body.send!==true ? { url: url.href } : await deliverInvitation({
        email: person.email, name: person.nameAr || person.name, url: url.href, employee:true,
        introduction: 'أضافتك شركة ' + next.company + ' إلى برنامج دوامكم.',
      });
      if(invitation.delivery==='sent'&&recordActivationEmail(person.account,person.email))await saveWorkspace(next);
      const currentWorkspace = partner ? partners.find(item => item.id === partner.id)?.workspace : state;
      return send(200, { ...publicState(visibleWorkspace(currentWorkspace ?? next)), invitation: { ...invitation, staffId: person.id }, admin,
        isCompanyOwner: Boolean(signedIntoCompany), canManageCompany });
    }
    let issuedReport;
    if(path==='/api/issued-reports'&&exportReceipt){
      issuedReport=next.issuedReports[0];
      next.issuedReports[0]={...issuedReport,exportReceipt};
    }
    let decisionResult;
    if (submittedDecision) {
      const request = next.requests.find(item=>item.id===body.id);
      decisionResult = {saved:true,row:requestListRow(requestSummary(request,next))};
      submittedDecision.remember(next,decisionResult,request.staffId);
    }
    if (demo) {
      demo.state = next;
    } else {
      await saveWorkspace(next);
      if (path === '/api/staff/remove') {
        const person=next.staff.find(item=>item.id===body.staffId);
        if(person?.termination)void notifyEmployment(next,withPriorDocumentedLeave(person),undefined,body.terminationMailRecipientIds).catch(error=>console.error('Employment mail unavailable:',error.name));
      }
      if (path === '/api/decision' && ['Approved', 'Declined'].includes(body.status)) {
        const request = next.requests.find(item => item.id === body.id);
        const recipient = next.staff.find(person => person.id === request.staffId && person.status === 'Active');
        void notifyRequestDecision(recipient?.account, companyPrefix, request.id, request.status);
      }
    }
    if (decisionResult) return send(200,decisionResult);
    return send(200, { ...publicState(visibleWorkspace(next)), admin, isCompanyOwner: Boolean(signedIntoCompany), canManageCompany, issuedReport });
  } catch (error) {
    if (storageConflict(error)) return send(409, { error: 'تغيّرت البيانات أثناء الحفظ. أعد المحاولة.' });
    console.error(error);
    return send(500, { error: 'Dawamak could not complete the action.' });
  }
}
const workspaceReadPaths = new Set([
  '/', '/employee', '/api/company-session', '/api/account', '/api/state', '/api/requests',
  '/api/approval-queue', '/api/employee/session', '/api/employee/calendar',
  '/api/employee/punches', '/api/employee/team-attendance', '/api/employee/shift-geofence', '/api/shift-geofence/staff',
  '/api/recruitment', '/api/wallet-accounts',
]);
let requestQueue = Promise.resolve();
let readRefreshPending = false;
let lastReadRefresh = 0;
function refreshWorkspaceAfterRead() {
  if (!storage || readRefreshPending || performance.now() - lastReadRefresh < 1000) return;
  readRefreshPending = true;
  // Refresh only inside the write queue so the conditional-write token and committed state advance together.
  requestQueue = requestQueue.then(async () => {
    applyStorage(await storage.read());
  }).catch(error => console.error('Dawamkom read refresh failed:', error.name))
    .finally(() => {
      lastReadRefresh = performance.now();
      readRefreshPending = false;
    });
}
function failWorkspaceRequest(res, error) {
  console.error('Dawamkom workspace request failed:', error.name);
  if (res.destroyed || res.headersSent) return res.destroy();
  res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ error: 'تعذّر الوصول إلى البيانات. حاول مرة أخرى.' }));
}
const pendingPunches = [];
const maxPunchBatch = 64;
let readingPunches = 0;
let scheduledPunchFlush;
let punchFlushQueued = false;
function punchReply(res, status, body) {
  if (res.destroyed || res.headersSent) return;
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
function schedulePunchFlush() {
  if (scheduledPunchFlush || punchFlushQueued || !pendingPunches.length) return;
  // Let nearby clock-ins share one conditional snapshot write.
  scheduledPunchFlush = setTimeout(() => {
    scheduledPunchFlush = undefined;
    punchFlushQueued = true;
    let entries = [];
    requestQueue = requestQueue.then(async () => {
      // A fully received mobile POST can lose its response socket when the user backgrounds the app.
      // Commit its punch and audit together; retrying the same ID obtains the original decision.
      entries = pendingPunches.splice(0, maxPunchBatch);
      if (!entries.length) return;
      const started = performance.now();
      if (storage) applyStorage(await storage.read());
      const readTime = performance.now() - started;
      const batch = { partners: [...partners], changed: false, attempts:[] };
      const replies = [];
      for (const entry of entries) {
        batch.body = entry.body;
        batch.receivedAt = entry.receivedAt;
        batch.inputError = entry.inputError;
        batch.reply = undefined;
        await handleRequest(entry.req, entry.res, batch);
        replies.push(batch.reply);
      }
      const beforeSave = performance.now();
      if (batch.changed) await persistPlatform(batch.partners, platformProfile, demoCompanyStatus, batch.attempts);
      const saveTime = performance.now() - beforeSave;
      for (const [index, entry] of entries.entries()) {
        if (entry.res.destroyed) continue;
        entry.res.setHeader('Server-Timing', 'queue;dur='+(started-entry.queuedAt).toFixed(1)+
          ', storage;dur='+readTime.toFixed(1)+', persist;dur='+saveTime.toFixed(1));
        replies[index]?.();
      }
    }).catch(error => {
      console.error('Dawamkom punch batch could not save:', error.name);
      for (const {res} of entries) punchReply(res, storageConflict(error) ? 409 : 503,
        { error: 'تعذّر حفظ البصمة. تحقق من السجل قبل إعادة المحاولة.' });
    }).finally(() => {
      punchFlushQueued = false;
      schedulePunchFlush();
    });
  }, 75);
}
async function receivePunch(req, res) {
  // Apply admission control before parsing any body. Every admitted, fully received request gets a commit slot.
  if (readingPunches + pendingPunches.length >= maxPunchBatch * 4) {
    req.resume();
    return punchReply(res,503,{error:'تعذّر حفظ البصمة. تحقق من السجل قبل إعادة المحاولة.'});
  }
  let inputError = req.headers['content-type']?.startsWith('application/json') ? undefined : {code:415,error:'Expected JSON.'};
  const chunks = [];
  let size = 0;
  readingPunches++;
  try {
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 8192) inputError ??= {code:413,error:'Request too large.'};
      if (!inputError) chunks.push(chunk);
    }
  } finally { readingPunches--; }
  let body = {};
  if (!inputError) {
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { body = null; }
    if (!body || typeof body !== 'object' || Array.isArray(body)) { body={}; inputError={code:400,error:'Invalid request.'}; }
  }
  pendingPunches.push({ req, res, body, inputError, receivedAt:Date.now(), queuedAt: performance.now() });
  schedulePunchFlush();
}
// Quiet client retries send the same X-Dawamkom-Save-Id on every attempt.
// If an earlier attempt already finished here, answer with that same reply
// instead of applying the change a second time.
const savedReplies = new Map();
let savedReplyBytes = 0;
const savedReplyLimit = {entries: 300, bytes: 64 * 1024 * 1024, ms: 10 * 60 * 1000};
function saveReplyKey(req, path) {
  const id = req.headers['x-dawamkom-save-id'];
  if (req.method !== 'POST' || typeof id !== 'string' || !/^[A-Za-z0-9-]{8,80}$/.test(id)) return null;
  return hash(id + '|' + path + '|' + (req.headers.cookie ?? ''));
}
function forgetSavedReply(key) {
  const entry = savedReplies.get(key);
  if (!entry) return;
  savedReplyBytes -= entry.body.length;
  savedReplies.delete(key);
}
export function replaySavedReply(req, res, path) {
  const key = saveReplyKey(req, path);
  if (!key) return false;
  const entry = savedReplies.get(key);
  if (entry && entry.expires > Date.now()) {
    res.writeHead(entry.status, {...entry.headers, 'X-Dawamkom-Replayed': '1'});
    res.end(entry.body);
    return true;
  }
  forgetSavedReply(key);
  const writeHead = res.writeHead, end = res.end;
  let status = 200, headers = {};
  res.writeHead = function (code, ...rest) {
    status = code;
    const given = rest.find(value => value && typeof value === 'object' && !Array.isArray(value));
    if (given) headers = {...given};
    return writeHead.call(this, code, ...rest);
  };
  res.end = function (chunk, ...rest) {
    // Only remember finished answers; server errors stay retryable for real.
    if (status < 500) {
      const body = chunk == null ? Buffer.alloc(0) : Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      const {'Set-Cookie': _cookie, ...kept} = headers;
      for (const name of ['Content-Type', 'Content-Encoding', 'Cache-Control']) {
        const value = res.getHeader(name);
        if (value !== undefined && kept[name] === undefined) kept[name] = value;
      }
      savedReplies.set(key, {status, headers: kept, body, expires: Date.now() + savedReplyLimit.ms});
      savedReplyBytes += body.length;
      for (const [oldKey, entry] of savedReplies) {
        if (savedReplies.size <= savedReplyLimit.entries && savedReplyBytes <= savedReplyLimit.bytes && entry.expires > Date.now()) break;
        forgetSavedReply(oldKey);
      }
    }
    return end.call(this, chunk, ...rest);
  };
  return false;
}
const server = createServer((req, res) => {
  const path = req.url.split('?')[0];
  res.setHeader('X-Dawamkom-Mode', runtime.mode);
  if (!runtime.permits(req.method, path)) {
    res.writeHead(503, {'Content-Type': path.startsWith('/api/') ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8', 'Retry-After':'60', 'Cache-Control':'no-store'});
    return res.end(path.startsWith('/api/') ? JSON.stringify({error:'الخدمة متوقفة مؤقتًا للتحديث. حاول لاحقًا.'}) :
      '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>دوامكم</title><main style="font:20px system-ui;max-width:600px;margin:15vh auto;padding:24px"><h1>دوامكم</h1><p>يجري تحديث الخدمة. سنعود قريبًا، شكرًا لتفهمك.</p></main></html>');
  }
  // Phone app updates: public files, answered before the workspace queue.
  if (handleOta(req, res, path)) return;
  if (path === '/health' || path === '/api/version' || files.has(path) && !['/', '/demo', '/super-admin'].includes(path)) {
    return handleRequest(req, res);
  }
  const companyPath = path.match(/^\/company\/[a-f0-9-]{36}(\/.*)?$/i);
  if (req.method === 'POST' && ['/api/employee/punch','/api/employee/punch-delivery'].includes(companyPath?.[1])) {
    return receivePunch(req, res).catch(error => failWorkspaceRequest(res, error));
  }
  if (req.method==='POST' && applicationVerifyRoute.test(companyPath?.[1]??'')) {
    refreshWorkspaceAfterRead();
    return handleRequest(req,res).catch(error=>failWorkspaceRequest(res,error));
  }
  if (req.method === 'GET' && companyPath && workspaceReadPaths.has(companyPath[1] || '/')) {
    refreshWorkspaceAfterRead();
    return handleRequest(req, res).catch(error => failWorkspaceRequest(res, error));
  }
  // Read the latest snapshot and keep each read/modify/write sequence together within this process.
  const measure = req.method === 'POST' && path.endsWith('/api/request-preferences');
  const queuedAt = performance.now();
  requestQueue = requestQueue.then(async () => {
    if (res.destroyed && !(req.method==='POST' && (path.endsWith('/api/approval-queue') || path.endsWith('/api/employee/correction-approval') || path.endsWith('/api/employee/review-decision')))) return;
    const started = performance.now();
    if (storage) applyStorage(await storage.read());
    const storageTime = performance.now() - started;
    if (started - queuedAt > 1500 || storageTime > 1500) {
      console.warn('Slow workspace access:', req.method, 'queue_ms='+Math.round(started-queuedAt), 'storage_ms='+Math.round(storageTime));
    }
    if(measure)res.setHeader('Server-Timing','queue;dur='+(started-queuedAt).toFixed(1)+
      ', storage;dur='+(performance.now()-started).toFixed(1));
    if (replaySavedReply(req, res, path)) return;
    await handleRequest(req, res);
  }).catch(error => failWorkspaceRequest(res, error));
});
const port = Number(process.env.DAWAMAK_PORT || process.env.PORT || 4173);
server.listen(port, host, () => console.log('Dawamak is listening on port ' + server.address().port));
process.on('uncaughtExceptionMonitor', (error, origin) => {
  console.error('Dawamkom uncaught failure:', origin, error?.name, error?.code);
});
process.on('exit', code => console.error('Dawamkom process exit:', code));
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    console.error('Dawamkom stop signal:', signal);
    process.kill(process.pid, signal);
  });
}

let processingApprovals = false;
function runApprovalQueue() {
  if (!runtime.writes || processingApprovals || !partners.some(company=>!company.suspended &&
      company.account?.passwordHash && Number.isFinite(company.workspace?.pendingApprovals?.[0]?.runAt) &&
      company.workspace.pendingApprovals[0].runAt <= Date.now())) return;
  processingApprovals = true;
  requestQueue = requestQueue.then(async () => {
    if (storage) applyStorage(await storage.read());
    const nextPartners = [...partners];
    const notifications = [];
    const browserForwards = [];
    let changed = false;
    for (const [index,company] of partners.entries()) {
      const [job,...rest] = company.workspace?.pendingApprovals ?? [];
      if (!job || !Number.isFinite(job.runAt) || job.runAt > Date.now() || company.suspended || !company.account?.passwordHash) continue;
      let workspace = structuredClone(company.workspace);
      try {
        const subject = reviewSubject(workspace,job);
        demand(subject,'This request cannot be updated.');
        const reviewer = job.intent ? mobileDecisionReviewer(workspace,subject,job) :
          job.correctionKey ? mobileCorrectionReviewer(workspace,subject,job.actor) : queuedDecisionReviewer(workspace,subject,job.actor);
        const status = job.status ?? 'Approved';
        let state, account;
        if (job.browser) {
          const result = decideBrowserApproval(workspace,subject,reviewer,status === 'Approved' ? 'approve' : 'reject');
          state = result.forwarded ? 'forwarded' : status.toLowerCase();
          if (!result.forwarded) {
            account = company.workspace.staff.find(item => item.id === subject.id).account;
            finishBrowserDecision(workspace,subject,result,job);
          }
        } else {
          mutate(workspace,'/api/decision',{id:job.id,status,rejectionNote:job.rejectionNote},undefined,reviewer);
          state = subject.status === 'Pending' ? 'forwarded' : subject.status.toLowerCase();
          if (state !== 'forwarded') account = workspace.staff.find(person=>person.id===subject.staffId && person.status==='Active')?.account;
        }
        recordCorrectionReceipt(workspace,job,state);
        if (!job.browser && !job.correctionKey && !job.intent) {
          workspace.managerApprovalOutcomes = [...(workspace.managerApprovalOutcomes ?? []).slice(-149),
            {id:job.id,actor:job.actor,stage:job.stage,at:Date.now(),row:requestListRow(requestSummary(subject,workspace))}];
        }
        if (job.browser && state === 'forwarded') browserForwards.push({workspace, person:subject, prefix:'/company/'+company.id});
        if (account) notifications.push({account,prefix:'/company/'+company.id,id:job.id,status});
      } catch (error) {
        workspace = {...company.workspace, approvalQueueFailures:[...(company.workspace.approvalQueueFailures ?? []).slice(-49),
          {id:job.id,actor:job.actor,error:error.message,at:Date.now()}]};
        recordCorrectionReceipt(workspace,job,'failed',error.message);
      }
      if (rest.length) rest[0] = {...rest[0],runAt:Date.now()+approvalQueueDelay};
      workspace.pendingApprovals = rest;
      nextPartners[index] = {...company,workspace};
      changed = true;
    }
    if (changed) {
      await persistPlatform(nextPartners,platformProfile);
      for (const {workspace,person,prefix} of browserForwards) notifyBrowserReviewers(workspace,person,prefix);
      for (const {account,prefix,id,status} of notifications) void notifyRequestDecision(account,prefix,id,status);
    }
  }).catch(error=>console.error('Approval queue unavailable:',error.name))
    .finally(()=>{processingApprovals=false;});
}
setInterval(runApprovalQueue,500).unref();

let reminderTickRunning = false;
async function runAttendanceReminders() {
  if (!runtime.background || reminderTickRunning) return;
  reminderTickRunning = true;
  requestQueue = requestQueue.then(async () => {
    if (storage) applyStorage(await storage.read());
    const now = Date.now();
    const nextPartners = [...partners];
    const jobs = [];
    const recurringMail = [];
    const today = date();
    let recurringChanged = false, ticketChanged = false;
    for (const [index, company] of partners.entries()) {
      const current = company.workspace;
      if (company.suspended || !company.account?.passwordHash || !current) continue;
      const events = attendanceReminders(current, now);
      const recurringDue = current.recurringFollowUps?.some(series => series.nextOn <= today);
      const hasTrackedTickets=current.followUpAssignments?.some(record=>record.ticketWorkflow&&!['completed','cancelled'].includes(record.status));
      if (!events.length && !recurringDue && !hasTrackedTickets) continue;
      const workspace = {...current};
      if(hasTrackedTickets){
        workspace.followUpAssignments=current.followUpAssignments.map(record=>record.ticketWorkflow?structuredClone(record):record);
        const changed=advanceTicketWorkflows(workspace,now,(manager,branchId)=>manager?.status==='Active'&&hasRolePermission(workspace,manager,'tasks')&&managesBranch(manager,branchId));
        ticketChanged ||= changed;
        if(!changed&&!events.length&&!recurringDue)continue;
      }
      const queuedCompany = {...company,workspace};
      if (recurringDue) {
        workspace.recurringFollowUps = current.recurringFollowUps.map(series => ({...series}));
        workspace.followUpAssignments ??= [...(current.followUpAssignments ?? [])];
        if (materializeRecurringFollowUps(workspace,today)) {
          recurringChanged = true;
          recurringMail.push({previous: current, workspace});
        }
      }
      if (events.length) {
        const affected = new Set(events.map(event => event.staffId));
        workspace.staff = current.staff.map(person => affected.has(person.id) ? {...person, account: {...person.account}} : person);
        for (const event of events) {
          const person = workspace.staff.find(person => person.id === event.staffId);
          recordAttendanceReminder(person, event, now);
          jobs.push({account: person.account, prefix: '/company/' + company.id, event});
        }
      }
      nextPartners[index] = queuedCompany;
    }
    if (!jobs.length && !recurringChanged && !ticketChanged) return;
    await persistPlatform(nextPartners, platformProfile);
    for (const {previous,workspace} of recurringMail) void notifyFollowUpAssignments(previous,workspace);
    // Only send after the S3 conditional write succeeds. No duplicate push after a restart or write conflict.
    for (const job of jobs) void notifyAttendance(job.account, job.prefix, job.event);
  }).catch(error => { console.error('Attendance reminder cycle unavailable:', error.name); })
    .finally(() => { reminderTickRunning = false; });
}
setInterval(runAttendanceReminders, 30000).unref();


async function deliverMonthlyEmployeeMail(message) {
  if (!runtime.delivery) return {sent:false,error:'DeliveryDisabled'};
  if (process.env.DAWAMAK_SES_FROM) {
    let client;
    try {
      const {SESv2Client, SendEmailCommand} = await import('@aws-sdk/client-sesv2');
      client = new SESv2Client({region:process.env.DAWAMAK_SES_REGION || 'us-east-1',maxAttempts:1});
      const result = await client.send(new SendEmailCommand({FromEmailAddress:process.env.DAWAMAK_SES_FROM,
        Destination:{ToAddresses:[message.to]},Content:{Simple:{Subject:{Charset:'UTF-8',Data:message.subject},
          Body:{Text:{Charset:'UTF-8',Data:message.text},...(message.html?{Html:{Charset:'UTF-8',Data:message.html}}:{})}}}}),{abortSignal:AbortSignal.timeout(10000)});
      return {sent:true,messageId:result.MessageId};
    } catch(error) {
      return {sent:false,error:error.name,uncertain: ['TimeoutError','AbortError','RequestTimeout','NetworkingError'].includes(error.name) ||
        error.$metadata?.httpStatusCode >= 500};
    } finally {client?.destroy();}
  }
  try {
    const response=await fetch(process.env.DAWAMAK_MAIL_WEBHOOK,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+(process.env.DAWAMAK_MAIL_TOKEN??'')},
      body:JSON.stringify({to:message.to,subject:message.subject,text:message.text,...(message.html?{html:message.html}:{})})});
    return {sent:response.ok,uncertain:response.status>=500,error:response.ok?undefined:'HTTP '+response.status};
  } catch(error) {return {sent:false,uncertain:true,error:error.name};}
}
let monthlyMailRunning=false;
async function runMonthlyEmployeeMail() {
  if(!runtime.background || monthlyMailRunning) return;
  monthlyMailRunning=true;
  try {
    const claimed=requestQueue.then(async()=>{
      if(storage) applyStorage(await storage.read());
      const next=structuredClone(partners);
      const configured=Boolean(process.env.DAWAMAK_PUBLIC_ORIGIN && (process.env.DAWAMAK_SES_FROM || process.env.DAWAMAK_MAIL_WEBHOOK));
      const now=Date.now(),legacy=claimMonthlyMessages(next,now,configured?5:0),summary=claimAttendanceSummaryMessages(next,now,configured?Math.max(0,5-legacy.jobs.length):0);
      const result={jobs:[...legacy.jobs,...summary.jobs],changed:legacy.changed||summary.changed};
      if(result.changed) await persistPlatform(next,platformProfile);
      return result.jobs;
    });
    requestQueue=claimed.then(()=>{},error=>console.error('Monthly report claim unavailable:',error.name));
    for(const job of await claimed) {
      const outcome=await deliverMonthlyEmployeeMail(job);
      const completed=requestQueue.then(async()=>{
        if(storage) applyStorage(await storage.read());
        const next=structuredClone(partners);
        if((job.summaryReport?finishAttendanceSummaryMessage:finishMonthlyMessage)(next,job,outcome,Date.now())) await persistPlatform(next,platformProfile);
      });
      requestQueue=completed.catch(error=>console.error('Monthly report receipt unavailable:',error.name));
      await completed;
      if(!outcome.sent) console.error('Monthly employee report not delivered:',outcome.error);
      // Respect the current SES sandbox sending rate; do not hold the application write queue while waiting.
      await new Promise(resolve=>setTimeout(resolve,1100));
    }
  } catch(error) {console.error('Monthly employee report cycle unavailable:',error.name);}
  finally {monthlyMailRunning=false;}
}
setTimeout(runMonthlyEmployeeMail,5000).unref();
setInterval(runMonthlyEmployeeMail,60000).unref();

async function updateOfficialHolidayDates(){
  if(!runtime.background)return;
  const year=Number(date().slice(0,4));
  for(const y of [year,year+1])try{await refreshHolidayCalendar(y);}catch(error){console.error('Holiday calendar refresh unavailable:',error.name);}
}
setTimeout(updateOfficialHolidayDates,1000).unref();
setInterval(updateOfficialHolidayDates,86400000).unref();
