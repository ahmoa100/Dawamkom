import { attendancePermissionSubtype, requestChoiceTypes, requestDisplayType } from './request-settings.js';
import {beginSaveControl, saveInBackground} from './background-save.js';
import {sendWithRetry, optimisticAction} from './optimistic-save.js';
import {correctionApprovals} from './correction-approval.js';
import {employeeText} from './employee-chinese.js';
import {escapeHtml as esc,attendanceStaffName,requestCounts,filterRequests,availableLeave,cardIcons,requestIcon,iconBox,requestCardMarkup,recordedDuration,employeeActionDialog,enableCommentDismiss} from './employee-experience.js';
import {enableCardSharing,attendanceCardImage,downloadSeparateFiles} from './card-sharing.js';
import {renderDocumentWallet} from './document-wallet.js';
import {ticketNoticeLabel,ticketStageLabel} from './ticket-workflow-view.js';
import {showEmployeeFollowUp, showEmployeeFollowUpThread} from './employee-follow-up.js';
import {futureAnnualLeave} from './leave-balance.js';
import {documentAlertPresenter} from './document-alert-popup.js';
import {dateText,dateFormatter,notificationDateText} from './date-format.js';
import {createPickerWheel} from './date-controls.js';
import {submitPunch,punchMessages,punchSavedMessage,punchLocationRulesFor,punchPositionError,queuedPunchRejection,attendanceClock,punchFeedbackText} from './punch-feedback.js';
import {createPunchAudit} from './punch-audit.js';
import {createPushRegistration} from './push-registration.js';
import './ux.js';
import { displayProfileAvatar } from './profile-avatar.js';
document.addEventListener('profile-avatar-updated',event=>{if(session)session.photo=event.detail;});
import { isMobileDevice } from './device-interface.js';
import ar from './ar.js';
import { pickEmployeeGreeting } from './employee-greetings.js';
import { checkoutClosesAt, punchSession, punchTiming, attendanceDayTimes, periodDurationMinutes, periodsOverlap } from './work-schedule.js';

const $ = selector => document.querySelector(selector);
// Explicit presentation-only preview; server authorization remains unchanged.
const employeeQuery = new URLSearchParams(location.search);
const mobilePreviewMode = employeeQuery.get('mobile-preview') === '1';
const followUpTicket = employeeQuery.get('followUpTicket');
let openFollowUpFromTasks = /^ticket:[a-f0-9-]{36}(?::\d{4}-\d{2}-\d{2})?$/i.test(followUpTicket ?? '');
const form = $('#employee-auth');
try {
  const key = 'dawamkom-login-email:' + location.pathname;
  form.elements.email.value = sessionStorage.getItem(key) ?? '';
  sessionStorage.removeItem(key);
} catch {}
const status = $('#employee-status');
const punch = $('#employee-punch');
const change = $('#employee-change');
const refresh = $('#employee-refresh');
const dashboard = $('#employee-dashboard');
const requestForm = $('#employee-request');
const deviceList = $('#employee-device-list');
const requestDialog = $('#employee-request-dialog');
const messagesDialog = $('#employee-messages-dialog');
const requestTitle = $('#employee-requests-title');
const employeeClocks = new Map();
function employeeClock() {
  const timeFormat = session?.timeFormat;
  const key = employeeLanguage + ':' + timeFormat;
  if (!employeeClocks.has(key)) employeeClocks.set(key, attendanceClock(employeeLanguage, timeFormat));
  return employeeClocks.get(key);
}
const formatHour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', hourCycle: 'h23' });
const requestLabels = { 'Missed punch': 'تصحيح البصمة', 'Attendance excuse': 'الاستئذان', leave: 'إجازة', all: 'طلب جديد' };
const english = new Map([...Object.entries(ar).map(([key, value]) => [value, key]), ...Object.entries({
  'حالة الطلب':'Request status','التنقل':'Navigation','الوضع الفاتح':'Light mode','ملخص الفريق':'Team summary','الأمان والمساعدة':'Security and help','حسابي':'My account','طلباتي':'My requests','تعديل الصورة':'Edit photo','بياناتي':'My information','تفضيلاتي':'Preferences','رصيد الإجازات':'Leave balance','التفاصيل ‹':'Details ‹','الهوية والتواصل وبيانات العمل':'Identity, contact and employment','الرصيد والحالية والسابقة':'Balance, current and previous leave','كل طلب، وحالته، والخطوة التالية':'Every request, its status and next step','＋ طلب جديد':'+ New request','＋ إضافة طلب':'+ Add request','عرض الكل ‹':'View all ‹','طلبات تحتاج موافقتك':'Requests awaiting your approval','ما يخص فريقي':'My team','المكتملة':'Completed',
  'الرئيسية': 'Home', 'الحضور': 'Attendance', 'الطلبات': 'Requests', 'المزيد': 'More', 'عرض الملف الشخصي': 'View profile',
  'الملف الشخصي': 'Profile', 'تغيير كلمة المرور': 'Change password', 'كلمة المرور الحالية': 'Current password',
  'شروط كلمة المرور': 'Password requirements', '١٠ أحرف على الأقل': 'At least 10 characters',
  'حرف إنجليزي كبير مثل A': 'An uppercase English letter, such as A',
  'حرف إنجليزي صغير مثل a': 'A lowercase English letter, such as a',
  'رقم مثل 7': 'A number, such as 7', 'رمز مثل !': 'A symbol, such as !',
  'كلمة المرور الجديدة': 'New password', 'تأكيد كلمة المرور': 'Confirm password', 'كلمة المرور': 'Password', 'اللغة': 'Language',
  'البيانات الوظيفية': 'Employment details', 'تسجيل الخروج': 'Sign out', 'التنبيهات': 'Notifications', 'رجوع': 'Back',
  'الشهر السابق': 'Previous month', 'الشهر التالي': 'Next month',
  '3 دفعات': '3 installments',
  '4 دفعات': '4 installments',
  'الإجازات': 'Leave',
  'الانصراف': 'Clock-out',
  'الفترة المطلوبة': 'Requested shift',
  'جارٍ فتح حسابك…': 'Opening your account…',
  'هذا المتصفح غير معتمد. قدّم طلب تغيير الجوال.': 'This browser is not approved. Submit a device change request.',
  'الفرع': 'Branch',
  'المظهر': 'Appearance',
  'المهام': 'Tasks',
  'الموظف': 'Employee',
  'تحتاج انتباهك': 'Needs your attention',
  'عرض الكل': 'View all',
  'مستندات تحتاج متابعة': 'Documents need attention',
  'عرض المستندات': 'View documents',
  'لا توجد مستندات تحتاج متابعة.': 'No documents need attention.',
  'تعذّر إكمال الإجراء. حاول مرة أخرى.': 'Could not complete the action. Try again.',
  'حضوري اليوم': 'My attendance today',
  'خروج': 'Clock-out',
  'دخول': 'Clock-in',
  'دفعتين': '2 installments',
  'ساعات العمل': 'Hours worked',
  'طريقة السداد': 'Repayment method',
  'قيد المراجعة': 'Under review',
  'كامل المبلغ': 'Full amount',
  'لا توجد طلبات لعرضها.': 'No requests to display.',
  'مبلغ السلفة (ر.س)': 'Advance amount (SAR)',
  'محفوظ على هذا الجهاز': 'Saved on this device',
  'هل نسيت كلمة المرور؟': 'Forgot your password?',
  'الفترة الصباحية': 'Morning shift',
  'حضور مكتمل': 'Complete attendance', 'بصمة ناقصة أو غياب': 'Missing punch or absence',
  'غائب': 'Absent',
  'لا يلزم الحضور': 'Attendance not required', 'الفترة لم تكتمل بعد': 'Shift not yet complete',
  'إجازة معتمدة': 'Approved leave', 'تعذّر تحميل التقويم.': 'Could not load the calendar.',
  'حفظ': 'Save', 'طلب جديد': 'New request', 'عمليات سريعة': 'Quick actions', 'تصحيح البصمة': 'Correct a punch',
  'إضافة اختصارات': 'Add shortcuts',
  'محفظة المستندات': 'Document wallet',
  'إجازة': 'Leave', 'الاستئذان': 'Permission request', 'وقت الاستئذان': 'Permission time', 'النوع': 'Type', 'التاريخ': 'Date', 'بدء': 'Start date', 'انتهاء': 'End date',
  'إجمالي الأيام': 'Total days', 'العودة للدوام بتاريخ': 'Return to work on',
  'إرسال': 'Send', 'السبب': 'Reason', 'فئة السبب': 'Reason category', 'البريد الإلكتروني': 'Email', 'الشركة': 'Company',
  'المدير المباشر': 'Direct manager', 'المسمى الوظيفي': 'Job title', 'تاريخ الانضمام': 'Joining date',
  'تسجيل البصمة': 'Clock in', 'تسجيل الانصراف': 'Clock out', 'تسجيل الحضور': 'Clock-in', 'الحضور والانصراف': 'Attendance',
  'تسجيل حضور': 'Clock in', 'تسجيل خروج': 'Clock out',
  'تم تسجيل الحضور بنجاح.': 'Clock-in recorded successfully.', 'تم تسجيل الانصراف بنجاح.': 'Clock-out recorded successfully.',
  'أنت تقع خارج الحدود المكانية للتحضير': 'You are outside the approved attendance area.',
  'خارج المدة الزمنية': 'Outside the punch time window',
  'انتظر قبل تسجيل بصمة أخرى.': 'Wait before recording another punch.',
  'صباح الخير، ': 'Good morning, ', 'مساء الخير، ': 'Good evening, ', 'لا يوجد دوام مجدول اليوم': 'No shift scheduled today',
  'مدة الدوام منذ تسجيل الحضور': 'Time since clock-in', 'لا توجد طلبات بعد.': 'No requests yet.',
  'لا توجد بصمات مسجلة بعد.': 'No attendance records yet.', 'لا توجد تنبيهات بعد.': 'No notifications yet.',
  'تم تغيير كلمة المرور.': 'Password changed.', 'تم إرسال الطلب.': 'Request submitted.',
  'اختر النوع': 'Choose a type', 'نوع الإجازة': 'Leave type', 'نوع الطلب': 'Request type', 'اختر نوع الاستئذان': 'Choose a permission type',
  'اختر فئة السبب': 'Choose a reason category', 'اضغط لإرفاق ملف': 'Attach a file', 'اكتب الوصف…': 'Enter a description…',
  'وقت التصحيح المقترح': 'Proposed correction time', 'وقت الحضور المسجل': 'Recorded clock-in', 'وقت الانصراف المسجل': 'Recorded clock-out',
  'وقت الحضور المقترح': 'Proposed clock-in', 'وقت الانصراف المقترح': 'Proposed clock-out', 'الوصف': 'Description', 'الفترة الثانية': 'Second shift',
  'اختر السبب': 'Choose a reason', 'لا توجد بصمة مسجلة': 'No punch recorded', 'لم ينتهِ الدوام بعد': 'Shift still in progress',
  'تقنية السياج الجغرافي': 'Geofence', 'تعذّر تحميل بصمات اليوم.': 'Could not load punches for this date.',
  'جاري تحميل البصمات…': 'Loading attendance…',
  'طلب إلغاء إجازة': 'Leave cancellation', 'الإجازة المراد إلغاؤها': 'Leave to cancel',
  'اختر الإجازة': 'Choose leave', 'تاريخ العودة للدوام': 'Return to work date',
  'مستقبلية': 'Upcoming', 'حالية': 'Current', 'النوع': 'Type', 'الحالة': 'Status', 'المدة': 'Period', 'عدد الأيام': 'Days', 'لا يوجد': 'None',
  'الإجازات المجدولة والحالية': 'Scheduled and current leave', 'السابقة': 'Previous',
  'تفاصيل الإجازة السنوية': 'Annual leave details', 'الاستحقاق السنوي': 'Earned this contractual year to date', 'الرصيد المستحق حتى اليوم': 'Accrued balance to date',
  'الرصيد الافتتاحي للسنة': 'Year opening balance', 'تاريخ انتهاء الرصيد الافتتاحي': 'Opening balance expiry date',
  'المتاح للاستخدام': 'Available to use', 'لا توجد إجازات في هذه القائمة.': 'No leave in this list.',
  'البحث في الملف الشخصي': 'Search profile', 'ابحث عما تريد': 'Search for anything',
  'البيانات الشخصية': 'Personal data', 'تفعيل تسجيل الدخول بالبصمة': 'Enable biometric sign-in', 'ستتوفر لاحقًا': 'Coming later',
  'أقسام الملف الشخصي': 'Profile sections', 'الكل': 'All', 'الإعدادات': 'Settings',
  'شخصي': 'Personal', 'المعلومات الشخصية، الهوية، العنوان': 'Personal information, identity, address',
  'المعلومات الشخصية': 'Personal information', 'الهوية': 'Identity', 'العنوان': 'Address',
  'الراتب': 'Salary', 'الراتب والتفاصيل المالية': 'Salary and financial details',
  'الأرصدة والإجازات المجدولة والسابقة': 'Balances, scheduled and previous leave',
  'الاسم': 'Name', 'الجوال': 'Phone', 'تاريخ الميلاد': 'Date of birth', 'الجنسية': 'Nationality',
  'الجنس': 'Gender', 'رقم الهوية': 'Identity number', 'الراتب الأساسي': 'Base salary',
  'رقم الإقامة': 'Residence number', 'تاريخ انتهاء الإقامة': 'Residence expiry date',
  'البدلات': 'Allowances', 'الإجمالي الشهري': 'Monthly total', 'لا توجد نتائج مطابقة.': 'No matching results.',
  'مهامي المسندة':'My assigned tasks', 'طلباتي': 'My requests', 'لا توجد طلبات حالية.': 'No current requests.',
  'بطاقات الطلبات التجريبية': 'Sample request cards',
  'عرض الحضور': 'Attendance view', 'حضوري': 'My attendance', 'عرض الرئيسية': 'Home view', 'الفريق': 'Team', 'أنا': 'Me', 'فريقي': 'My team', 'الطلبات': 'Requests',
  'إجازات الفريق': 'Team leave', 'حضور اليوم': 'Attendance today', 'طلبات الفريق': 'Team requests', 'قادمة': 'Upcoming', 'جارية': 'In progress',
  'لا توجد إجازات قادمة للفريق.': 'No upcoming team leave.', 'لا توجد طلبات معلّقة للفريق.': 'No pending team requests.',
  'تم اعتماد الطلب.': 'Request approved.', 'تم رفض الطلب.': 'Request declined.',
  'تم تحويل الطلب لمسؤول الموافقة التالي.': 'Request forwarded to the next approver.',
  'تفعيل إشعارات الدوام والطلبات': 'Enable attendance and request notifications', 'تم تفعيل إشعارات الدوام.': 'Attendance notifications enabled.', 'تفعيل تذكيرات الدوام': 'Enable shift reminders', 'فعّل الإشعارات لتصلك تذكيرات بداية ونهاية الدوام.': 'Enable notifications to receive shift start and end reminders',
  'تم تفعيل إشعارات الاعتماد.': 'Approval notifications enabled.',
  'لم يتم السماح بالإشعارات.': 'Notifications permission was not granted.',
  'تعذّر تفعيل الإشعارات.': 'Could not enable notifications.',
  'في العمل': 'At work', 'خارج وقت العمل': 'Outside working hours',
  'حساب الموظف': 'Employee account', 'تفعيل حساب دوامكم': 'Activate your Dawamkom account', 'تفعيل الحساب': 'Activate account',
  'تسجيل الدخول': 'Sign in', 'تحقق من الموافقة': 'Check approval', 'طلب تغيير الجوال': 'Request browser change',
  'الطلبات: تغيير الجوال': 'Browser change requests', 'موافقة': 'Approve', 'رفض': 'Decline', 'إدارة': 'Management',
  'لم تحدد الشركة موقع عمل بعد. يتاح تسجيل الحضور والانصراف بعد تحديده.': 'Attendance will be available once the company adds a workplace.',
})]);
let employeeLanguage = 'ar';
try { const saved = localStorage.getItem('dawamkom-employee-language'); if (['ar', 'en', 'zh-CN'].includes(saved)) employeeLanguage = saved; } catch {}
const L = (arabic, english) => employeeText(employeeLanguage, arabic, english);
const tr = value => L(value, english.get(value) ?? value);
const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
const staticLabels = [];
for (let node = walker.nextNode(); node; node = walker.nextNode()) {
  if (english.has(node.textContent.trim()) || employeeText('zh-CN', node.textContent.trim()) !== node.textContent.trim()) staticLabels.push([node, node.textContent.trim()]);
}
const translatedAttributes = [...document.querySelectorAll('[aria-label], [placeholder]')].flatMap(element =>
  ['aria-label', 'placeholder'].filter(name => english.has(element.getAttribute(name)) || employeeText('zh-CN', element.getAttribute(name)) !== element.getAttribute(name)).map(name => [element, name, element.getAttribute(name)]));
function applyEmployeeLanguage() {
  document.documentElement.lang = employeeLanguage;
  const title = document.querySelector('title');
  if (title) title.textContent = employeeLanguage === 'zh-CN' ? '员工账户 | dawamkom' : 'حساب الموظف | dawamkom';
  document.documentElement.dir = employeeLanguage === 'ar' ? 'rtl' : 'ltr';
  for (const [node, label] of staticLabels) node.textContent = tr(label);
  for (const [element, name, value] of translatedAttributes) element.setAttribute(name, tr(value));
  for(const link of document.querySelectorAll('#employee-profile-settings-panel a')){const privacy=new URL(link.href).pathname==='/privacy';link.querySelector('strong').textContent=privacy ? L('سياسة الخصوصية','Privacy policy') : L('الدعم','Support');const url=new URL(link.href);url.searchParams.set('lang',employeeLanguage);url.searchParams.set('returnTo',location.pathname+'#profile-settings');link.href=url.href;}
}
applyEmployeeLanguage();
let employeeView = /^#view\/(home|attendance|requests|more|profile(?:-personal|-salary|-leaves)?)$/.test(location.hash)?location.hash.slice(6):location.hash === '#profile-settings' ? 'profile' : location.hash === '#requests' ? 'requests' : 'home';
let homeTab = 'personal';
const attendanceCard = $('.employee-attendance-card');
const homeView = $('[data-employee-view="home"]');
let toastTimeout;
function employeeToast(message, tone = 'success') {
  const toast = $('#employee-toast');
  clearTimeout(toastTimeout);
  toast.textContent = tr(message);
  toast.dataset.tone = tone;
  delete toast.dataset.leaving;
  toast.hidden = false;
  toastTimeout = setTimeout(() => {
    toast.dataset.leaving = '';
    toastTimeout = setTimeout(() => { toast.hidden = true; }, 350);
  }, 4200);
}

document.addEventListener('profile-photo-status',event=>employeeToast(event.detail.message,event.detail.tone));

function employeeRequestLabel(type, excuseType) {
  type = requestDisplayType({type, excuseType});
  if (attendancePermissionSubtype(type)) return L(ar[type], type, type === 'Late arrival permission' ? '迟到请假' : '早退请假');
  return type === futureAnnualLeave && employeeLanguage === 'en' ? type : tr(requestLabels[type] ?? ar[type] ?? type);
}
const walletShortcut = 'document-wallet';
const followUpShortcut = 'follow-up';
const staticShortcuts = ['Missed punch','leave',walletShortcut];
const defaultShortcuts = requestChoiceTypes(['Missed punch','leave','Attendance excuse',walletShortcut]);
const shortcutTypes = () => [...new Set([
  ...defaultShortcuts.filter(type => type === walletShortcut ? (session.canViewDocuments || session.canManageDocuments) :
    type === 'leave' ? session.leaveTypes.length : requestChoiceTypes(session.attendanceTypes,session.permissionRequestTypes).includes(type)),
  ...(session.canUseFollowUp ? [followUpShortcut] : []), ...session.leaveTypes, ...requestChoiceTypes(session.attendanceTypes,session.permissionRequestTypes),
])];
const shortcutLabel = type => type === walletShortcut ? tr('محفظة المستندات') :
  type === followUpShortcut ? (L('مركز المتابعة', 'Follow-up centre')) :
  type === 'leave' ? tr('إجازة') : employeeRequestLabel(type);
let shortcutAccount;
let extraShortcuts = [];
function renderExtraShortcuts() {
  const grid = $('.employee-quick-grid');
  const key = 'dawamkom-employee-shortcuts:' + location.pathname.replace(/\/$/,'') + ':' + session.email;
  if (shortcutAccount !== key) {
    shortcutAccount = key;
    extraShortcuts = [...defaultShortcuts,followUpShortcut];
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(saved)) extraShortcuts.push(...saved);
      else if (Array.isArray(saved?.selected)) extraShortcuts = saved.followUpIntroduced ? saved.selected : [...saved.selected,followUpShortcut];
    } catch {}
  }
  const choices = shortcutTypes();
  $('#employee-quick-customize').hidden = !choices.length;
  extraShortcuts = [...new Set(requestChoiceTypes(extraShortcuts))];
  const enabled = extraShortcuts.filter(type => choices.includes(type));
  for (const button of grid.querySelectorAll('[data-quick-request]:not([data-extra-shortcut]), #employee-document-wallet')) {
    button.hidden = !enabled.includes(button.dataset.quickRequest ?? walletShortcut);
  }
  const signature = JSON.stringify([employeeLanguage,enabled]);
  if (grid.dataset.extraShortcuts === signature) return;
  grid.dataset.extraShortcuts = signature;
  for (const button of grid.querySelectorAll('[data-extra-shortcut]')) button.remove();
  for (const type of enabled.filter(type => !staticShortcuts.includes(type))) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button secondary';
    button.dataset.extraShortcut = '';
    button.dataset.shortcutType = type;
    if(type===followUpShortcut)button.onclick=()=>void showEmployeeFollowUp(api,employeeLanguage);
    else button.dataset.quickRequest = type;
    button.setAttribute('aria-haspopup','dialog');
    button.innerHTML = iconBox(session.leaveTypes.includes(type) ? cardIcons.leave : attendancePermissionSubtype(type) ? cardIcons.excuse : requestIcon(type));
    button.append(shortcutLabel(type));
    grid.append(button);
  }
  for (const button of grid.querySelectorAll('[data-quick-request], #employee-document-wallet'))
    button.dataset.shortcutType = button.dataset.quickRequest ?? walletShortcut;
  const buttons = new Map([...grid.querySelectorAll('[data-shortcut-type]')].map(button=>[button.dataset.shortcutType,button]));
  for (const type of enabled) {
    const button = buttons.get(type);
    if (button) grid.append(button);
  }
}
const shortcutGrid = $('.employee-quick-grid');
let shortcutDrag, suppressShortcutClickUntil = 0;
function startShortcutDrag(button,x,y) {
  if (!button || shortcutDrag) return;
  shortcutDrag = {button,x,y,target:null,active:false,timer:setTimeout(()=>{
    if(!shortcutDrag)return;
    shortcutDrag.active=true;
    button.classList.add('employee-shortcut-dragging');
  },420)};
}
function moveShortcutDrag(event,x,y) {
  if(!shortcutDrag)return;
  if(!shortcutDrag.active){
    if(Math.hypot(x-shortcutDrag.x,y-shortcutDrag.y)>10)finishShortcutDrag(false);
    return;
  }
  if(event.cancelable)event.preventDefault();
  const target=document.elementFromPoint(x,y)?.closest('[data-shortcut-type]');
  shortcutDrag.target?.classList.remove('employee-shortcut-drop');
  shortcutDrag.target=target&&shortcutGrid.contains(target)&&target!==shortcutDrag.button?target:null;
  shortcutDrag.target?.classList.add('employee-shortcut-drop');
}
function finishShortcutDrag(commit) {
  if(!shortcutDrag)return;
  const {timer,active,button,target}=shortcutDrag;
  shortcutDrag=null;
  clearTimeout(timer);
  button.classList.remove('employee-shortcut-dragging');
  target?.classList.remove('employee-shortcut-drop');
  if(!active)return;
  suppressShortcutClickUntil=performance.now()+450;
  if(!commit||!target)return;
  const from=extraShortcuts.indexOf(button.dataset.shortcutType),to=extraShortcuts.indexOf(target.dataset.shortcutType);
  if(from<0||to<0)return;
  const [type]=extraShortcuts.splice(from,1);
  extraShortcuts.splice(to,0,type);
  saveShortcutSelection();
  renderExtraShortcuts();
}
function saveShortcutSelection(){
  try{localStorage.setItem(shortcutAccount,JSON.stringify({selected:extraShortcuts,followUpIntroduced:true}));}catch{}
}
shortcutGrid.addEventListener('touchstart',event=>{
  if(event.touches.length!==1){finishShortcutDrag(false);return;}
  const {clientX,clientY}=event.touches[0];
  startShortcutDrag(event.target.closest('[data-shortcut-type]'),clientX,clientY);
},{passive:true});
shortcutGrid.addEventListener('touchmove',event=>{
  if(event.touches.length!==1){finishShortcutDrag(false);return;}
  const {clientX,clientY}=event.touches[0];
  moveShortcutDrag(event,clientX,clientY);
},{passive:false});
shortcutGrid.addEventListener('touchend',()=>finishShortcutDrag(true));
shortcutGrid.addEventListener('touchcancel',()=>finishShortcutDrag(false));
shortcutGrid.addEventListener('pointerdown',event=>{
  if(event.pointerType==='mouse'&&event.button===0)startShortcutDrag(event.target.closest('[data-shortcut-type]'),event.clientX,event.clientY);
});
document.addEventListener('pointermove',event=>{if(event.pointerType==='mouse')moveShortcutDrag(event,event.clientX,event.clientY);});
document.addEventListener('pointerup',event=>{if(event.pointerType==='mouse')finishShortcutDrag(true);});
shortcutGrid.addEventListener('contextmenu',event=>{if(event.target.closest('[data-shortcut-type]'))event.preventDefault();});
shortcutGrid.addEventListener('click',event=>{
  if(performance.now()<suppressShortcutClickUntil&&event.target.closest('[data-shortcut-type]')){
    event.preventDefault();event.stopImmediatePropagation();
  }
},true);
function applyRequestAvailability() {
 const available=[...session.leaveTypes,...requestChoiceTypes(session.attendanceTypes,session.permissionRequestTypes)];
 for(const button of document.querySelectorAll('[data-quick-request]')) {
 const kind=button.dataset.quickRequest;
 button.hidden=kind==='all'?!available.length&&!session.canSubmitForStaff:kind==='leave'?!session.leaveTypes.length:!available.includes(kind);
 }
 renderExtraShortcuts();
}

$('#employee-quick-customize').onclick = () => {
  const dialog = employeeActionDialog(tr('إضافة اختصارات'),tr('إغلاق'),'employee-shortcut-dialog');
  const form = document.createElement('form');
  for (const type of shortcutTypes()) {
    const label = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.name = 'shortcut';
    check.value = type;
    check.checked = extraShortcuts.includes(type);
    label.append(check,shortcutLabel(type));
    form.append(label);
  }
  const save = document.createElement('button');
  save.type = 'submit';
  save.className = 'button primary';
  save.textContent = tr('حفظ');
  form.append(save);
  form.onsubmit = event => {
    event.preventDefault();
    const available = shortcutTypes();
    const selected = new FormData(form).getAll('shortcut');
    extraShortcuts = [...new Set([...extraShortcuts.filter(type => !available.includes(type)||selected.includes(type)),...selected])];
    saveShortcutSelection();
    renderExtraShortcuts();
    dialog.close();
  };
  dialog.append(form);
  dialog.showModal();
};

$('#employee-document-wallet').onclick = () => {
  const endpoint = location.pathname.replace(/\/employee\/?$/, '') + '/api/documents';
  const dialog = employeeActionDialog(tr('محفظة المستندات'), tr('إغلاق'), 'employee-wallet');
  dialog.showModal();
  void renderDocumentWallet(dialog, endpoint, employeeLanguage, {manage:true});
};

function fillHistory(panel, rows, empty) {
  panel.replaceChildren();
  for (const row of rows) {
    const item = document.createElement('p');
    item.textContent = row;
    panel.append(item);
  }
  if (!rows.length) panel.textContent = tr(empty);
}
const employeeScroll = new Map();
let restoringEmployeeHistory=false;
let returningToMenu = null;
let employeeSalaryVisible = false;
let selectedAttendanceScope = 'own';
let selectedTeamAttendanceDay;
let reloadTeamAttendance;
let refreshTeamArrivalWindow;
let reloadTeamAttendanceDialog;
function showEmployeeView(page, attendanceScope = selectedAttendanceScope, replaceEntry = false) {
  if(page==='more'&&!managerPreview())page='profile';
  if(page==='profile-salary')page='profile-personal';
  const previous=employeeView;
  if (previous !== page) {
    if (previous === 'requests') { employeeRequestFilter = 'pending'; requestScope='own'; teamRequestFilter='pending'; renderEmployeeRequests(); }
    if (previous === 'attendance') { attendanceMonth = attendanceDay = undefined; calendarLoad++; }
    if (previous === 'profile-leaves') { employeeLeaveTab = 'all'; renderEmployeeLeaveProfile(); }
    if (previous === 'profile') {
      employeeProfileTab = 'all';
      employeeProfileSearch = '';
      $('#employee-profile-search').value = '';
      filterEmployeeProfile();
    }
  }
  if (previous !== page && employeeSalaryVisible) {
    employeeSalaryVisible = false;
    if (session?.ok) renderPersonalProfile();
  }
  if (previous !== page) {
    employeeScroll.set(previous, window.scrollY);
    if (!restoringEmployeeHistory) {
      const root = managerPreview() ? 'more' : 'profile';
      const entry = {employeeView:page, profileTab:employeeProfileTab, leaveTab:employeeLeaveTab};
      const url = location.pathname + location.search + '#view/' + page;
      if (replaceEntry) {
        history.replaceState(entry, '', url);
      } else {
        const prior = history.state;
        if (page.startsWith('profile') && page !== root && (previous === root || prior?.menuRoot === root)) {
          entry.menuRoot = root;
          entry.menuDepth = previous === root ? 1 : prior.menuDepth + 1;
        }
        entry.previousView = previous;
        history.replaceState({...prior, employeeView:previous, scroll:window.scrollY}, '');
        history.pushState(entry, '', url);
      }
    }
  }
  employeeView = page;
  const preview = managerPreview();
  document.body.classList.toggle('manager-preview', preview);
  document.body.classList.toggle('mobile-attendance-card', mobileAttendanceCard());
  $('#manager-preview-more').hidden = !preview;
  $('[data-manager-more=documents]').hidden = !(session?.canViewDocuments || session?.canManageDocuments);
  $('[data-manager-more=followup]').hidden = !session?.canUseFollowUp;
  const employeeFollowUp=$('[data-staff-followup]');
  employeeFollowUp.hidden=preview||!session?.canUseFollowUp;
  employeeFollowUp.querySelector('strong').textContent=L('مركز المتابعة','Follow-up centre');
  employeeFollowUp.querySelector('[data-ticket-profile-icon]').innerHTML=cardIcons.request;
  $('#employee-bottom-nav [data-employee-page=profile]').hidden = preview;
  $('#employee-home-tabs').hidden = preview || page !== 'home' || !session?.ok || !session.canReviewTeam;
  void updatePunchAreaWatch();
  for (const view of dashboard.querySelectorAll('[data-employee-view]')) view.hidden = view.dataset.employeeView !== page;
  for (const button of $('#employee-bottom-nav').querySelectorAll('button')) {
    if (button.dataset.employeePage === (page.startsWith('profile') ? (preview ? 'more' : 'profile') : page)) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  if (page === 'attendance') showManagerAttendance(attendanceScope);
  if (page === 'home') homeView.insertBefore(attendanceCard, $(preview ? '#manager-preview-summary' : '#employee-personal-home'));
  if(previous!==page)requestAnimationFrame(()=>window.scrollTo({top:employeeScroll.get(page)??0}));
}
function openEmployeeMenu(root) {
  if (returningToMenu) return;
  employeeScroll.delete(root);
  if (employeeView === root) {
    window.scrollTo({top:0});
    return;
  }
  const entry = history.state;
  if (entry?.menuRoot === root && entry.menuDepth > 0) {
    returningToMenu = root;
    history.go(-entry.menuDepth);
    return;
  }
  // A link or saved URL can open a detail without a menu entry in this tab.
  showEmployeeView(root, selectedAttendanceScope, employeeView.startsWith('profile'));
}
const attendanceLabels = { complete: 'حضور مكتمل', issue: 'بصمة ناقصة أو غياب', missing: 'بصمة ناقصة', off: 'لا يلزم الحضور', pending: 'الفترة لم تكتمل بعد' };
function attendanceDayLabel(day){
  if(day.working)return L('في العمل','At work');
  if(day.officialHoliday?.length)return day.officialHoliday.map(name=>employeeLanguage==='ar'?(ar[name]??name):name).join(' / ');
  if(day.correctionApproved&&day.status==='complete')return L('تصحيح معتمد','Correction approved');
  if(day.date>session?.today)return tr('مستقبلية');
  if(day.leave)return tr('إجازة معتمدة');
  if(day.teamCard?.status==='Absent')return L('غياب','Absent');
  if(day.teamCard?.status==='Not started')return L('لم يبدأ الدوام','Shift not started');
  if(day.teamCard?.status==='Awaiting clock-in'&&!day.punches.length)return L('لم يسجل بعد','No clock-in yet');
  if(day.missingPunchKinds?.length)return L('بصمة ناقصة','Missing punch');
  if(day.teamCard?.status==='Approved attendance permission')return L('استئذان معتمد','Approved attendance permission');
  if(day.attendedWithPermission)return L('حاضر باستئذان','Present with permission');
  if(day.status==='complete'&&day.periods?.some(period=>period.arrivalExcused))return L('مكتمل','Complete');
  if(day.shortfallMinutes>0)return L('نقص ساعات','Insufficient hours')+' · '+recordedDuration(day.shortfallMinutes,employeeLanguage);
  if(day.status==='pending'&&day.punches.length)return L('قيد الانتظار','Pending');
  return tr(day.status==='issue'&&!day.punches.length?'غائب':attendanceLabels[day.status]);
}
let attendanceMonth, attendanceDay, attendanceCalendar;
let calendarLoad = 0;
const managerPreview = () => Boolean(session?.ok && session.canReviewTeam && (isMobileDevice() || mobilePreviewMode));
const mobileAttendanceCard = () => Boolean(session?.ok && (isMobileDevice() || mobilePreviewMode));
$('#manager-preview-all').onclick = () => {
  requestScope = 'team';
  showEmployeeView('requests');
  renderTeamRequestPage();
};

function showManagerAttendance(scope) {
  const manager = Boolean(session?.canReviewTeam && (isMobileDevice() || mobilePreviewMode));
  const team = manager && scope === 'team';
  const tabs = $('#manager-attendance-tabs');
  const panel = $('#manager-team-attendance');
  $('#manager-preview-attendance-date').replaceChildren();
  tabs.hidden = !manager;
  panel.hidden = !team;
  $('#manager-own-attendance').hidden = team;
  for (const button of tabs.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.managerAttendance === (team ? 'team' : 'own')));
  }
  selectedAttendanceScope = team ? 'team' : 'own';
  if (!team) { reloadTeamAttendance = refreshTeamArrivalWindow = undefined; panel.replaceChildren(); return loadAttendanceCalendar(); }
  panel.replaceChildren();
  showPresentStaff(L, panel);
}

$('#manager-attendance-tabs').onclick = event => {
  const button = event.target.closest('[data-manager-attendance]');
  if (button && button.getAttribute('aria-pressed') !== 'true') showManagerAttendance(button.dataset.managerAttendance);
};

function sampleCalendar(month, today) {
  const lastDay = new Date(month);
  lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
  return { today, days: Array.from({ length: lastDay.getUTCDate() }, (_, index) => {
    const number = index + 1;
    const date = month.toISOString().slice(0, 7) + '-' + String(number).padStart(2, '0');
    const leave = [7, 8, 21].includes(number);
    const status = leave ? 'off' : [4, 15, 25].includes(number) ? 'issue' : 'complete';
    return { date, leave, status, workedMinutes: status === 'complete' ? 480 : 0,
      periods: leave ? [] : [{ name: tr('الفترة الصباحية'), start: '09:00', end: '17:00', duration: 480 }],
      punches: status === 'complete' ? [
        { kind: 'in', time: date + 'T09:00:00+03:00' },
        { kind: 'out', time: date + 'T17:00:00+03:00' },
      ] : [] };
  }) };
}

function renderCalendarDay() {
 const details=$('#employee-calendar-details'),day=attendanceCalendar.days.find(item=>item.date===attendanceDay);if(!day)return;
 const heading=dateFormatter(employeeLanguage,{day:'numeric',month:'long',calendar:'gregory',timeZone:'UTC'}).format(Date.parse(day.date));
 const {tone,label}=personalAttendanceCard(day);
 details.classList.add('attendance-status-card');
 details.dataset.attendanceTone=tone;
 details.innerHTML='<header class="employee-section-heading"><h3>'+esc(L('ملخص ','Summary · ')+heading)+'</h3>'+
   '<span class="attendance-status-badges"><span data-status="'+tone+'">'+esc(label)+'</span>'+
   (day.teamCard?.hasApprovedLateArrival ? approvedLateArrivalBadge(L) : '')+'</span></header>';
 const punches = [...(day.punches ?? [])].sort((a,b) => Date.parse(a.time) - Date.parse(b.time));
 const arrival = punches.find(punch => punch.kind === 'in');
 const departure = punches.findLast(punch => punch.kind === 'out');
 const periods = day.periods ?? [];
 const permission = L('استئذان','Permission');
 const departureExcused = periods.some(period => period.departureExcused) ||
   day.teamCard?.rows?.some(row => row.departureExcused) || day.attendedWithPermission;
 const scheduledMinutes = period => period.duration ?? periodDurationMinutes(period);
 const required = periods.reduce((total, period) => total + scheduledMinutes(period), 0);
 const worked = day.workedMinutes ?? 0;
 const difference = worked - required;
 const duration = minutes => recordedDuration(minutes, employeeLanguage);
 const time = punch => punch ? employeeClock().format(Date.parse(punch.time)) : L('لا يوجد سجل','No record');
 const shiftTime = value => {
   const at = Date.parse(day.date + 'T' + value + ':00+03:00');
   return Number.isFinite(at) ? employeeClock().format(at) : '—';
 };
 const shifts = periods.map(period => '<div class="employee-calendar-shift"><strong>' +
   esc(employeePeriodName(period)) + '</strong><bdi>' + esc(shiftTime(period.start) + ' — ' + shiftTime(period.end)) +
   '</bdi><small>' + esc(duration(scheduledMinutes(period))) + '</small>' +
   (periods.length>1&&period.missedArrival?'<span data-status="absent">'+L('غياب','Absent')+'</span>':'') +
   '</div>' + (period.arrivalExcused ?
     '<div class="employee-day-summary"><div><span>' + L('حضور','Clock-in') + '</span><bdi>' + permission +
     '</bdi></div><div><span>' + L('انصراف','Clock-out') + '</span><bdi>' + esc(time({time:period.checkoutTime})) +
     '</bdi></div></div>' : periods.length > 1 && period.departureExcused ?
     '<div class="employee-day-summary"><div><span>' + L('انصراف','Clock-out') + '</span><bdi>' + permission +
     '</bdi></div></div>' : '')).join('');
 const tile = (label, value, tone = '') => '<div><span>' + label + '</span><bdi class="' + tone + '">' +
   esc(value) + '</bdi></div>';
 details.insertAdjacentHTML('beforeend', shifts + '<div class="employee-day-summary">' +
   tile(L('أول حضور','First clock-in'), time(arrival)) +
   tile(L('آخر انصراف','Last clock-out'), !departure && departureExcused ? permission : time(departure)) +
   tile(L('مدة العمل','Time worked'), arrival && departure ? duration(worked) : '—') +
   tile(L('الفرق','Difference'), required && day.date <= session.today && day.status !== 'pending' && day.status !== 'off' ?
     (difference < 0 ? '−' : difference > 0 ? '+' : '') + duration(Math.abs(difference)) : '—',
     difference < 0 ? 'employee-work-deficit' : '') + '</div>');
 if(day.date<=session.today&&session.attendanceTypes.includes('Missed punch')){
  const correction=document.createElement('button');correction.type='button';correction.className='employee-correction-link';correction.dataset.quickRequest='Missed punch';correction.dataset.correctionDate=day.date;correction.innerHTML=iconBox(cardIcons.correction)+'<span>'+L('توجد مشكلة؟ قدّم طلب تصحيح','Something wrong? Request a correction')+'</span>';details.append(correction);
 }
 for(const button of $('#employee-calendar-grid').querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.date===attendanceDay));
}

async function loadAttendanceCalendar(step = 0, background = false) {
  const current = session;
  if (!current?.ok) return;
  const month = new Date((attendanceMonth ?? current.today.slice(0, 7)) + '-01T00:00:00Z');
  month.setUTCMonth(month.getUTCMonth() + step);
  const selectedMonth = month.toISOString().slice(0, 7);
  if(background&&attendanceCalendar?.days[0]?.date.slice(0,7)!==selectedMonth)return;
  attendanceMonth = selectedMonth;
  const load = ++calendarLoad;
  const grid = $('#employee-calendar-grid');
  const details = $('#employee-calendar-details');
  const options = { calendar: 'gregory', timeZone: 'UTC' };
  $('#employee-calendar-month').textContent = new Intl.DateTimeFormat(employeeLanguage, { ...options, month: 'long', year: 'numeric' }).format(month);
  if(!background){
    grid.replaceChildren();
    details.textContent = tr('جاري تحميل البصمات…');
  }
  try {
    const result = sampleRequestPreview ? { ok: true, ...sampleCalendar(month, current.today) } :
      await api('calendar?month=' + encodeURIComponent(selectedMonth));
    if (load !== calendarLoad || current !== session) return;
    if (!result.ok) throw new Error();
    if(background&&JSON.stringify(attendanceCalendar)===JSON.stringify(result))return;
    const focusedDay=grid.contains(document.activeElement)?document.activeElement.dataset.date:null;
    grid.replaceChildren();
    attendanceCalendar = result;
    if (!result.days.some(day => day.date === attendanceDay)) {
      attendanceDay = result.today.startsWith(selectedMonth) ? result.today : result.days[0].date;
    }
    const weekdays = new Intl.DateTimeFormat(employeeLanguage, { ...options, weekday: 'short' });
    const number = new Intl.NumberFormat(employeeLanguage);
    for (let i = 0; i < 7; i++) {
      const label = document.createElement('small');
      label.textContent = weekdays.format(Date.UTC(2026, 0, 4 + i));
      grid.append(label);
    }
    for (let i = 0; i < month.getUTCDay(); i++) grid.append(document.createElement('span'));
    for (const day of result.days) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.date = day.date;
      button.dataset.dayStatus = day.missingPunchKinds?.length ? 'missing' : day.status;
      button.textContent = number.format(Number(day.date.slice(-2)));
      if(day.missingPunchKinds?.length){const flag=document.createElement('span');flag.className='employee-missing-flag';flag.textContent='!';flag.setAttribute('aria-hidden','true');button.append(flag);}
      button.setAttribute('aria-label', number.format(Number(day.date.slice(-2))) + '، ' + attendanceDayLabel(day));
      button.onclick = () => { attendanceDay = day.date; renderCalendarDay(); };
      grid.append(button);
    }
    renderCalendarDay();
    if(focusedDay)grid.querySelector('[data-date="'+focusedDay+'"]')?.focus({preventScroll:true});
  } catch {
    if (!background && load === calendarLoad && current === session) details.textContent = tr('تعذّر تحميل التقويم.');
  }
}

for (const button of document.querySelectorAll('[data-attendance-month]')) {
  button.onclick = () => loadAttendanceCalendar(Number(button.dataset.attendanceMonth));
}
function showHomeTab(tab) {
  homeTab = session.canReviewTeam ? tab : 'personal';
  const preview = managerPreview(), personal = homeTab !== 'team';
  attendanceCard.hidden = !personal;
  for (const selector of ['#manager-preview-date','#manager-preview-punch-head','#manager-preview-punch-totals']) {
    $(selector).hidden = !mobileAttendanceCard() || !personal;
  }
  $('#manager-preview-summary').hidden = !preview || !personal;
  $('#manager-preview-all').hidden = !preview;
  const pending = $('#employee-team-pending-section');
  if (preview && personal) $('#employee-personal-home').prepend(pending);
  else $('#employee-team-home').prepend(pending);
  if (mobileAttendanceCard()) {
    const weekday = new Intl.DateTimeFormat(employeeLanguage === 'ar' ? 'ar-SA' : employeeLanguage, {weekday:'long',timeZone:'UTC'}).format(Date.parse(session.today));
    $('#manager-preview-date').textContent = weekday+' '+dateText(session.today);
  }
  const taskPanel=$('#employee-assigned-tasks');
  if(homeTab==='team')$('#employee-team-home').insertBefore(taskPanel,$('#employee-team-attendance-section'));
  else $('#employee-personal-home').insertBefore(taskPanel,$('#employee-home-requests-list').parentElement);
  $('#employee-personal-home').hidden = homeTab !== 'personal';
  $('#employee-team-home').hidden = homeTab !== 'team';
  for (const button of $('#employee-home-tabs').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.employeeHome === homeTab));
  }
  if (preview) renderTeamHome();
}
const sampleRequestPreview = ['127.0.0.1', '192.168.1.42'].includes(location.hostname) &&
  new URLSearchParams(location.search).get('preview') === 'requests';
$('#employee-sample-requests').hidden = !sampleRequestPreview;
const reviewedSamples = new Set();

function requestSamples() {
  const today = session.today;
  const day = offset => new Date(Date.parse(today) + offset * 86400000).toISOString().slice(0, 10);
  return [
    { id: 'preview-leave-1', employee: 'سارة أحمد', type: 'Annual leave', status: 'Approved', submittedOn: day(-2), date: day(3), end: day(5) },
    { id: 'preview-leave-2', employee: 'عمر خالد', type: 'Annual leave', status: 'Approved', submittedOn: day(-4), date: day(7), end: day(9) },
    { id: 'preview-request-1', employee: 'نورة علي', type: 'Missed punch', status: 'Pending', submittedOn: today, date: today },
    { id: 'preview-request-2', employee: 'عمر خالد', type: 'Attendance excuse', status: 'Pending', submittedOn: today, date: day(1) },
    { id: 'preview-request-3', employee: 'سارة أحمد', type: 'Attendance excuse', status: 'Declined', submittedOn: day(-2), date: day(-1) },
    { id: 'preview-request-4', employee: 'نورة علي', type: 'Annual leave', status: 'Cancelled', submittedOn: day(-3), date: day(1), end: day(2) },
  ];
}

function showPresentStaff(L, panel) {
  const dialog = panel ?? employeeActionDialog(L('سجّلوا حضورًا اليوم','Clocked in today'),tr('إغلاق'),'employee-present-staff');
  const today = session.today;
  const toolbar = document.createElement('div');
  toolbar.className = 'employee-team-attendance-dates';
  const label = document.createElement('label');
  label.textContent = L('تاريخ الحضور','Attendance date');
  const picker = document.createElement('input');
  picker.type = 'date';
  picker.setAttribute('aria-label',label.textContent);
  picker.value = picker.max = today;
  label.append(picker);
  const stepButton = text => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button secondary compact';
    button.textContent = text;
    return button;
  };
  const previous = stepButton(L('السابق','Previous'));
  const next = stepButton(L('التالي','Next'));
  const filters = document.createElement('div');
  filters.className = 'employee-team-attendance-filters';
  filters.setAttribute('role','group');
  filters.setAttribute('aria-label',L('حالة الحضور','Attendance status'));
  const content = document.createElement('div');
  const status = document.createElement('p');
  status.setAttribute('role','status');
  status.hidden = true;
  toolbar.append(previous,label,next);
  if(panel) $('#manager-preview-attendance-date').append(toolbar);
  else dialog.append(toolbar);
  const branch = document.createElement('select');
  branch.setAttribute('aria-label', L('الفرع','Branch'));
  if (panel) {
    const field = document.createElement('label');
    field.className = 'manager-team-branch';
    field.append(L('الفرع','Branch'), branch);
    dialog.append(field);
  }
  dialog.append(filters,status,content);
  const isVisible = () => panel ? toolbar.isConnected && !panel.hidden && employeeView === 'attendance' : dialog.open;
  let load = 0;
  let selected = today;
  let filter = 'all';
  let attendance;
  let arrivalRefreshAt = Infinity;
  const render = () => {
    content.replaceChildren();
    if (attendance && panel) {
      renderManagerTeamCards(content,attendance,L,filter,filters,branch.value);
      const entries=[...content.querySelectorAll('.manager-preview-person')].map(row=>({
        row,name:row.querySelector('header strong').textContent,date:selected
      }));
      enableCardSharing(content,entries,{L,prepare:attendanceCardImage,fallback:downloadSeparateFiles});
    }
    else if (attendance) renderPresentStaff(content,attendance,L,filter);
  };
  branch.onchange = render;
  const workingFilter = ['working',L('في العمل','At work')];
  const shortfallFilter=['shortfall',L('نقص ساعات','Insufficient hours')];
  for (const [key,text] of (panel ? [['present',L('حاضر','Present')],workingFilter,['late',L('متأخر','Late')],['incomplete',L('غير مكتمل','Incomplete')],shortfallFilter,['between',L('بين الفترات','Between shifts')],['pending',L('قيد الانتظار','Pending')],['not-started',L('لم يبدأ الدوام','Shift not started')],['awaiting-arrival',L('لم يسجل بعد','No clock-in yet')],['permission',L('استئذان معتمد','Approved attendance permission')],['absent',L('غياب','Absent')],['all',L('الكل','All')]] : [['all',L('الكل','All')],workingFilter,['incomplete',L('غير مكتمل','Incomplete')],shortfallFilter,['absent',L('غياب','Absent')]])) {
    const button = stepButton(text);
    button.setAttribute('aria-pressed',String(key === filter));
    button.dataset.attendanceFilter=key;
    button.dataset.label=text;
    button.onclick = () => {
      if (filter === key) return;
      filter = key;
      filters.querySelector('[aria-pressed="true"]').setAttribute('aria-pressed','false');
      button.setAttribute('aria-pressed','true');
      render();
    };
    filters.append(button);
  }
  const display = result => {
    status.hidden = true;
    arrivalRefreshAt = result.nextArrivalChangeAt ?? Infinity;
    if(attendance&&JSON.stringify(attendance)===JSON.stringify(result))return;
    attendance = result;
    const previousBranch = branch.value;
    branch.replaceChildren(new Option(L('كل الفروع','All branches'), ''));
    for (const site of result.branches ?? []) branch.add(new Option(site.name, site.id));
    if ([...branch.options].some(option => option.value === previousBranch)) branch.value = previousBranch;
    render();
  };
  const select = async (day,background=false) => {
    const today=session.today;
    picker.max=today;
    if (!day || day > today) { picker.value = selected; return; }
    selected = picker.value = day;
    if (panel) selectedTeamAttendanceDay = day;
    const title = day === today ? L('سجّلوا حضورًا اليوم','Clocked in today') : L('سجل الحضور','Attendance history');
    if (!panel) {
      dialog.querySelector('h2').textContent = title;
      dialog.setAttribute('aria-label',title);
    }
    next.disabled = day >= today;
    const request = ++load;
    if(!background){
      attendance = null;
      content.replaceChildren();
      status.hidden = false;
      status.textContent = L('جارٍ تحميل الحضور…','Loading attendance…');
    }
    try {
      const result = await api('team-attendance?date=' + encodeURIComponent(day));
      if (request !== load || !isVisible()) return;
      if (result.ok === false) throw new Error('Could not load team attendance');
      display(result);
    } catch {
      if (!background && request === load && isVisible()) status.textContent = L('تعذّر تحميل الحضور لهذا اليوم.','Could not load attendance for this day.');
    }
  };
  const step = delta => void select(new Date(Date.parse(selected) + delta * 86400000).toISOString().slice(0,10));
  previous.onclick = () => step(-1);
  next.onclick = () => step(1);
  picker.onchange = () => void select(picker.value);
  const refreshDay=teamChanged=>{
    if(!isVisible())return;
    if(!session.canReviewTeam){if(panel)showManagerAttendance('own');else dialog.close();return;}
    picker.max=session.today;
    next.disabled=selected>=session.today;
    if(selected===session.today&&session.teamSummary){
      if(teamChanged&&attendance)display(session.teamSummary);
    }else if(teamChanged||attendance?.punches?.some(row=>['working','pending'].includes(row.shiftStatus))){
      return select(selected,true);
    }
  };
  if(panel){
    reloadTeamAttendance=refreshDay;
    refreshTeamArrivalWindow=now=>{
      if (document.hidden || !isVisible() || selected!==session.today || !attendance || now<arrivalRefreshAt) return;
      arrivalRefreshAt=now+30_000;
      void select(selected,true);
    };
  }
  else{
    reloadTeamAttendanceDialog=refreshDay;
    dialog.addEventListener('close',()=>{if(reloadTeamAttendanceDialog===refreshDay)reloadTeamAttendanceDialog=undefined;},{once:true});
    dialog.showModal();
  }
  void select(panel && selectedTeamAttendanceDay && selectedTeamAttendanceDay <= today ? selectedTeamAttendanceDay : today);
}

function teamAttendanceCardTone(rows,dayStatus){
    const punches = rows.filter(row => row.kind === 'in' || row.kind === 'out');
    if (dayStatus === 'Absent') return 'absent';
    if (dayStatus === 'Approved attendance permission') return 'permission';
    if (!punches.length) {
      if (rows.some(row=>row.shiftStatus==='absent')) return 'absent';
      return rows.some(row=>row.shiftStatus==='awaiting-arrival') ? 'awaiting-arrival' : 'not-started';
    }
    if (dayStatus === 'Working' || punches.some(row=>row.shiftStatus==='working')) return 'working';
    if (dayStatus === 'Between shifts') return 'between';
    if (dayStatus === 'Awaiting clock-in') return 'pending';
    if (dayStatus === 'Insufficient hours') return 'shortfall';
    if (dayStatus === 'Incomplete record') return 'incomplete';
    if (dayStatus === 'Present with permission' || dayStatus === 'Present' && punches.some(row=>row.arrivalExcused)) return 'present';
    if (!dayStatus && rows.some(row => row.shiftClosed && (row.shiftStatus === 'absent' || row.shiftStatus === 'incomplete'))) return 'incomplete';
    if (!dayStatus && punches.some(row=>row.shiftStatus==='shortfall')) return 'shortfall';
    if (!dayStatus && punches.some(row=>row.shiftStatus==='pending')) return 'pending';
    if (punches.some(row => row.shiftStatus === 'excused')) return 'present';
    if (punches.some(row => row.lateArrival)) return 'late';
    return punches.some(row => row.kind === 'in') ? 'present' : 'incomplete';
}

const teamAttendanceCardLabels=L=>({present:L('حاضر','Present'),working:L('في العمل','At work'),between:L('بين الفترات','Between shifts'),pending:L('قيد الانتظار','Pending'),
  'not-started':L('لم يبدأ الدوام','Shift not started'),
  'awaiting-arrival':L('لم يسجل بعد','No clock-in yet'),shortfall:L('نقص ساعات','Insufficient hours'),late:L('متأخر','Late'),
  absent:L('غياب','Absent'),incomplete:L('غير مكتمل','Incomplete'),permission:L('استئذان معتمد','Approved attendance permission')});
const approvedLateArrivalLabel = L => L('استئذان تأخر معتمد','Approved late-arrival permission');
const approvedLateArrivalBadge = L => '<span class="badge green">'+esc(approvedLateArrivalLabel(L))+'</span>';
function teamAttendanceCardLabel(tone,rows,allScheduledShiftsRecorded,L){
 if(tone==='present'){
  if(rows.some(row=>row.duringWorkExcused))return L('حاضر باستئذان','Present with permission');
  if(rows.some(row=>row.arrivalExcused))return L('مكتمل','Complete');
  if(rows.some(row=>row.shiftStatus==='excused'))return L('حاضر باستئذان','Present with permission');
  if(allScheduledShiftsRecorded&&rows.length&&rows.every(row=>row.shiftStatus==='complete'))return L('مكتمل','Complete');
 }
 return teamAttendanceCardLabels(L)[tone];
}

function personalAttendanceCard(day){
 if(day.date>session?.today||day.officialHoliday?.length||(day.leave&&!day.teamCard?.rows.some(row=>row.kind)))
  return {tone:'neutral',label:attendanceDayLabel(day)};
 const card=day.teamCard;
 if(card?.rows.length){
  const tone=teamAttendanceCardTone(card.rows,card.status);
  return {tone,label:teamAttendanceCardLabel(tone,card.rows,card.allScheduledShiftsRecorded,L)};
 }
 if(day.status==='complete')return {tone:'present',label:day.attendedWithPermission?L('حاضر باستئذان','Present with permission'):L('مكتمل','Complete')};
 if(day.status==='issue'){
  const tone=day.shortfallMinutes>0?'shortfall':day.punches?.length?'incomplete':'absent';
  return {tone,label:teamAttendanceCardLabels(L)[tone]};
 }
 return {tone:'neutral',label:attendanceDayLabel(day)};
}

function renderManagerTeamCards(content, summary, L, filter, filters, branchId) {
  const people = new Map();
  const punchedShifts = new Set((summary.punches ?? []).map(row => row.staffId+'@'+row.shiftStart));
  const waiting=(summary.scheduledShifts ?? []).filter(shift=>shift.beforeArrival||shift.awaitingArrival||
    shift.duringWorkExcused && !punchedShifts.has(shift.staffId+'@'+shift.shiftStart))
    .map(shift=>({...shift,shiftStatus:shift.duringWorkExcused?'permission':shift.beforeArrival?'not-started':'awaiting-arrival'}));
  for (const row of [...(summary.punches ?? []), ...(summary.absentShifts ?? []), ...waiting]) {
    if (branchId && row.branchId !== branchId) continue;
    if (!people.has(row.staffId)) people.set(row.staffId,{name:'',rows:[]});
    const person = people.get(row.staffId);
    person.name ||= attendanceStaffName(row,employeeLanguage);
    person.rows.push(row);
  }
  const counts={all:people.size};
  for(const person of people.values()){
    person.status=teamAttendanceCardTone(person.rows,summary.statusByStaff?.[person.rows[0]?.staffId]);
    counts[person.status]=(counts[person.status]??0)+1;
  }
  for (const button of filters.querySelectorAll('[data-attendance-filter]')){
    const key=button.dataset.attendanceFilter;
    const count=counts[key]??0;
    button.textContent=button.dataset.label+' '+count;
    button.hidden=['between','pending','shortfall','not-started','permission'].includes(key)&&count===0&&filter!==key;
  }
  const titles=teamAttendanceCardLabels(L);
  const format=time=>time ? employeeClock().format(Date.parse(time)) : '—';
  const schedules = new Map();
  for (const shift of summary.scheduledShifts ?? []) {
    const person = people.get(shift.staffId);
    if (!person) continue;
    person.name ||= attendanceStaffName(shift,employeeLanguage);
    if (!schedules.has(shift.staffId)) schedules.set(shift.staffId, []);
    schedules.get(shift.staffId).push(shift);
  }
  const nameOrder = new Intl.Collator(employeeLanguage, {sensitivity:'base'});
  const sortedPeople = [...people].sort(([,a],[,b]) => nameOrder.compare(a.name?.trim() ?? '',b.name?.trim() ?? ''));
  const digits = new Intl.NumberFormat(employeeLanguage === 'ar' ? 'ar-SA-u-nu-arab' : employeeLanguage, {useGrouping:false});
  const approvedLateArrivals = new Set(summary.approvedLateArrivalStaffIds);
  for (const [staffId,person] of sortedPeople){
    const state=person.status;
    if (filter!=='all' && filter!==state) continue;
    const periods = new Map((schedules.get(staffId) ?? []).map(shift => [shift.shiftStart,{shift,rows:[]}]));
    for (const row of person.rows) {
      const key = row.shiftStart ?? row.scheduledStart ?? null;
      if (!periods.has(key)) periods.set(key,{shift:row,rows:[]});
      periods.get(key).rows.push(row);
    }
    const grouped = [...periods.entries()].sort(([a],[b]) => (a??Infinity)-(b??Infinity));
    const multiple = grouped.length > 1;
    const shortfallLabel = rows => {
      const minutes = rows.find(row => row.shortfallMinutes > 0)?.shortfallMinutes;
      if (!minutes) return '';
      const duration = minutes < 60 ? minutes + L(' د', ' min') : recordedDuration(minutes, employeeLanguage);
      return L('ناقص ', 'Short by ') + duration;
    };
    const shortfall = !multiple && state === 'shortfall' ? shortfallLabel(grouped[0][1].rows) : '';
    const shiftTime = shift => Number.isFinite(shift.scheduledStart)&&Number.isFinite(shift.scheduledEnd)
      ? employeeClock().format(shift.scheduledStart)+' – '+employeeClock().format(shift.scheduledEnd) : '';
    const card=document.createElement('article');
    card.className='manager-preview-person attendance-status-card';
    card.dataset.staffId=staffId;
    card.dataset.attendanceTone = state;
    const badge=teamAttendanceCardLabel(state,person.rows,grouped.every(([,period])=>period.rows.length),L);
    card.innerHTML='<header><span aria-hidden="true">'+esc(person.name.match(/\p{L}/u)?.[0] ?? '—')+'</span><div><strong dir="auto">'+esc(person.name || L('اسم الموظف غير متوفر','Employee name unavailable'))+'</strong>'+
      (multiple?'':'<small>'+esc(shiftTime(grouped[0][1].shift))+'</small>')+'</div><span class="attendance-status-badges"><span data-status="'+(state==='not-started'?'neutral':state)+'">'+esc(badge)+
      (shortfall ? '<small class="manager-attendance-shortfall">'+esc(shortfall)+'</small>' : '')+'</span>'+
      (approvedLateArrivals.has(staffId) ? approvedLateArrivalBadge(L) : '')+'</span></header>';
    const formatWorked = worked => {
      if (!Number.isFinite(worked)) return '—';
      const hours = Math.floor(worked / 60), minutes = worked % 60;
      return [hours ? digits.format(hours) + L(' س',' h') : '', minutes || !hours ? digits.format(minutes) + L(' د',' min') : ''].filter(Boolean).join(' ');
    };
    const dayWorked = summary.workedMinutesByStaff?.[staffId];
    for (const [key,{shift,rows}] of grouped) {
      const total = formatWorked(multiple ? summary.workedMinutesByShift?.[staffId]?.[key] : dayWorked);
      const ordered = rows.filter(row=>row.time).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time));
      const checkout = ordered.findLast(row=>row.kind==='out');
      const departureExcused = shift.departureExcused || rows.some(row=>row.departureExcused || row.shiftStatus==='excused');
      const label = key===null ? L('بصمات غير مرتبطة بفترة','Punches without a shift') : (employeeLanguage !== 'ar' && shift.periodNameEn) || shift.periodName || L('فترة الدوام','Shift');
      const periodStatus = rows.some(row => row.shiftStatus === 'working') ? titles.working :
        rows.some(row => row.shiftStatus === 'permission') ? titles.permission :
        rows.some(row => row.shiftStatus === 'excused' || row.duringWorkExcused) ? L('حاضر باستئذان','Present with permission') :
        rows.some(row => row.shiftStatus === 'shortfall') ? [titles.shortfall,shortfallLabel(rows)].filter(Boolean).join(' · ') :
        rows.some(row => row.shiftStatus === 'incomplete') ? titles.incomplete :
        rows.some(row => row.shiftStatus === 'absent') ? titles.absent :
        rows.some(row => row.shiftStatus === 'awaiting-arrival') ? titles['awaiting-arrival'] :
        rows.some(row => row.shiftStatus === 'not-started') ? titles['not-started'] : '';
      card.insertAdjacentHTML('beforeend','<section class="manager-preview-person-shift">'+
        (multiple?'<small>'+esc([label,shiftTime(shift),periodStatus].filter(Boolean).join(' · '))+'</small>':'')+
        '<dl class="manager-attendance-total"><div><dt>'+L('حضور','Clock-in')+'</dt><dd>'+
        esc(rows.some(row=>row.arrivalExcused || row.duringWorkExcused) ? L('استئذان','Permission') : format(ordered.find(row=>row.kind==='in')?.time))+'</dd></div><div><dt>'+L('انصراف','Clock-out')+'</dt><dd>'+
        esc(!checkout && departureExcused ? L('استئذان','Permission') : format(checkout?.time))+'</dd></div>'+
        '<div><dt>'+L('إجمالي','Total')+'</dt><dd>'+esc(total)+'</dd></div></dl></section>');
    }
    if (multiple) {
      card.insertAdjacentHTML('beforeend','<dl class="manager-attendance-day-total"><div><dt>'+L('إجمالي اليوم','Day total')+
        '</dt><dd>'+esc(formatWorked(dayWorked))+'</dd></div></dl>');
    }
    content.append(card);
  }
  if (!content.childElementCount) content.textContent=L('لا توجد سجلات بهذا الاختيار.','No records for this selection.');
}

function renderPresentStaff(content,{punches, branches = [], absentShifts = []}, L, filter) {
  const rows = [...punches,...absentShifts].filter(row => filter === 'all' || (row.shiftStatus ?? 'incomplete') === filter);
  if (!rows.length) {
    const message = document.createElement('p');
    message.textContent = filter === 'all' ? L('لا توجد سجلات حضور لهذا اليوم.','No attendance records for this day.') :
      L('لا توجد سجلات بهذه الحالة لهذا اليوم.','No records with this status for this day.');
    content.append(message);
    return;
  }
  const table = document.createElement('table');
  table.className = 'employee-team-punch-table';
  const headings = table.createTHead().insertRow();
  for (const label of [L('الموظف','Employee'),L('الفترة','Shift'),L('وقت التحضير','Punch time')]) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = label;
    headings.append(cell);
  }
  const groups = new Map(branches.length > 1
    ? branches.map(({id,name}) => [id,{name,rows:[]}])
    : [[null,{rows:[]}]]);
  for (const row of rows) {
    const id = groups.has(row.branchId) ? row.branchId : null;
    if (!groups.has(id)) groups.set(id,{name:L('بدون فرع','No branch'),rows:[]});
    groups.get(id).rows.push(row);
  }
  const name = person => attendanceStaffName(person,employeeLanguage) || L('اسم الموظف غير متوفر','Employee name unavailable');
  const collator = new Intl.Collator(employeeLanguage);
  const statusLabels = {
    working:L('في العمل','At work'),
    pending:L('قيد الانتظار','Pending'),
    shortfall:L('نقص ساعات','Insufficient hours'),
    complete:L('مكتمل','Complete'),
    excused:L('حاضر باستئذان','Present with permission'),
    absent:L('غياب','Absent'),
    incomplete:L('غير مكتمل','Incomplete'),
  };
  let openBranch = null;
  for (const group of groups.values()) {
    if (!group.rows.length) continue;
    const body = table.createTBody();
    if (group.name) {
      const heading = document.createElement('th');
      heading.scope = 'rowgroup';
      heading.colSpan = 3;
      heading.className = 'employee-punch-branch';
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.textContent = group.name;
      toggle.className = 'employee-punch-branch-toggle';
      const setOpen = open => {
        toggle.setAttribute('aria-expanded', String(open));
        body.classList.toggle('employee-punch-branch-collapsed', !open);
      };
      toggle.onclick = () => {
        const wasOpen = openBranch === setOpen;
        openBranch?.(false);
        openBranch = wasOpen ? null : setOpen;
        openBranch?.(true);
      };
      if (!openBranch) {
        openBranch = setOpen;
        setOpen(true);
      } else setOpen(false);
      heading.append(toggle);
      const headerRow = body.insertRow();
      headerRow.className = 'employee-punch-branch-header';
      headerRow.append(heading);
    }
    const grouped = group.rows.sort((a,b) => Number(b.administrator) - Number(a.administrator) ||
      collator.compare(name(a),name(b)) || a.staffId.localeCompare(b.staffId) ||
      (a.shiftStart ?? Infinity) - (b.shiftStart ?? Infinity) || Date.parse(a.time) - Date.parse(b.time));
    const shifts = [];
    for (const punch of grouped) {
      const previous = shifts.at(-1);
      if (punch.shiftStart != null && previous?.[0].staffId === punch.staffId &&
          previous[0].shiftStart === punch.shiftStart) previous.push(punch);
      else shifts.push([punch]);
    }
    for (const shift of shifts) {
      const [punch] = shift;
      const spacer = body.insertRow();
      spacer.className = 'employee-punch-person-gap';
      spacer.setAttribute('aria-hidden', 'true');
      spacer.insertCell().colSpan = 3;
      const row = body.insertRow();
      const shiftStatus = punch.shiftStatus ?? 'incomplete';
      row.className = 'employee-punch-person employee-punch-person-start employee-punch-person-end';
      row.dataset.shiftStatus = shiftStatus;
      row.insertCell().textContent = name(punch);
      const period = row.insertCell();
      period.textContent = punch.periodName || '—';
      if (Number.isFinite(punch.scheduledStart) && Number.isFinite(punch.scheduledEnd)) {
        const hours = document.createElement('small');
        hours.className = 'employee-punch-shift-hours';
        for (const [index, endpoint] of [punch.scheduledStart, punch.scheduledEnd].entries()) {
          if (index) hours.append(' – ');
          const clock = document.createElement('bdi');
          clock.textContent = employeeClock().format(endpoint);
          hours.append(clock);
        }
        period.append(hours);
      }
      const status = document.createElement('small');
      status.textContent = statusLabels[shiftStatus]+(shiftStatus==='shortfall'&&punch.shortfallMinutes>0?' · '+recordedDuration(punch.shortfallMinutes,employeeLanguage):'');
      period.append(status);
      const timing = row.insertCell();
      if (!punch.kind) {
        timing.textContent = '—';
        continue;
      }
      for (const entry of shift) {
        const item = document.createElement('div');
        item.className = 'employee-punch-entry';
        const clock = document.createElement('bdi');
        const time = Date.parse(entry.time);
        clock.textContent = Number.isFinite(time) ? employeeClock().format(time) : '—';
        const kind = document.createElement('small');
        kind.textContent = entry.kind === 'in' ? L('دخول','Clock-in') : L('خروج','Clock-out');
        item.append(clock,kind);
        timing.append(item);
      }
    }
  }
  content.append(table);
}

function renderTeamHome() {
 if(!session.canReviewTeam)return;
 const requests=sampleRequestPreview?requestSamples().filter(r=>!reviewedSamples.has(r.id)):session.teamRequests??[];
 const pending=pendingTeamRequests(requests);
 const summary=session.teamSummary;
 const preview=managerPreview();
 const metrics=$('#employee-team-metrics');
 const metricPanel=$('#manager-preview-summary');
 if (preview && homeTab === 'personal') metricPanel.append(metrics);
 else $('#employee-team-attendance-section').append(metrics);
 const items=$('#manager-attendance-attention');
 items.replaceChildren();
 if (preview) {
   const absent = new Set((summary?.absentShifts ?? []).map(item => item.staffId));
   if (absent.size) {
     const button=document.createElement('button');
     button.type='button';
     button.innerHTML='<bdi>'+absent.size+'</bdi><span><strong>'+L('لم يسجل الحضور بعد','No clock-in yet')+
       '</strong><small>'+L('بعد انتهاء نافذة الحضور','Clock-in window ended')+'</small></span><span aria-hidden="true">‹</span>';
     button.onclick=()=>showPresentStaff(L);
     items.append(button);
   }
 }
 metrics.replaceChildren();
 for (const [value,label,open] of [
   [summary?.staff,L('موظفًا','Employees')],
   [summary?.present,L('سجّلوا حضورًا','Clocked in today'),preview
     ? () => showEmployeeView('attendance','team')
     : Array.isArray(summary?.punches) ? () => showPresentStaff(L) : null],
   [pending.length,L('بانتظارك','Awaiting you')],
 ]) {
   const item = document.createElement('div');
   const count = document.createElement('strong'), caption = document.createElement('small');
   count.textContent = Number.isFinite(value) ? new Intl.NumberFormat(employeeLanguage).format(value) : '—';
   caption.textContent = label;
   if (open) {
     const button = document.createElement('button');
     button.type = 'button';
     button.className = 'employee-team-metric-action';
     if (!preview) button.setAttribute('aria-haspopup','dialog');
     button.onclick = open;
     button.append(count,caption);
     item.append(button);
   } else item.append(count,caption);
   metrics.append(item);
 }
 $('#employee-team-requests-title').textContent=preview
   ? L('بانتظار اعتمادك','Awaiting your approval')
   : L('طلبات تحتاج موافقتك','Requests awaiting your approval')+' ('+pending.length+')';
 $('#manager-preview-all').textContent=L('عرض الكل','View all');
 const list=$('#employee-team-requests');list.replaceChildren();
 if(!pending.length){
   const empty=document.createElement('li');
   empty.className=preview?'employee-empty-state manager-approval-empty':'employee-empty-state';
   empty.textContent=preview?L('لا توجد طلبات بانتظار اعتمادك.','No requests awaiting your approval.'):tr('لا توجد طلبات معلّقة للفريق.');
   list.append(empty);
 }
 for(const request of pending){
  if (preview) { list.append(managerApprovalCard(request,L)); continue; }
  const item=document.createElement('li'),button=document.createElement('button');item.className='employee-home-approval';button.type='button';button.className='employee-approval-card';
  button.innerHTML='<span class="employee-card-top"><span class="employee-request-person"><span class="employee-initial" aria-hidden="true">'+esc(Array.from(request.employee?.trim()??'')[0]??'•')+'</span><strong>'+compactRequestName(request.employee)+'</strong></span><span class="badge neutral">'+esc(employeeRequestLabel(request.type, request.excuseType))+'</span></span><strong class="employee-approval-date">'+esc(requestDates(request))+'</strong>'+((request.excuseTime||request.proposedIn||request.proposedOut)?'<small>'+esc(L('الوقت المطلوب: ','Requested time: ')+(request.excuseTime||request.proposedIn||request.proposedOut))+'</small>':'')+'<span class="employee-card-foot"><span>'+esc(dateText(request.submittedOn)||'')+'</span><strong>'+L('مراجعة الطلب ‹','Review request ›')+'</strong></span>';
  button.onclick=()=>openTeamApproval(request);
  item.append(button,teamApprovalActions(request));list.append(item);
 }
 const leaves=requests.filter(r=>r.status==='Approved').sort((a,b)=>a.date.localeCompare(b.date));
 const leaveList=$('#employee-team-leave');leaveList.parentElement.hidden=!leaves.length;
 leaveList.replaceChildren(...leaves.map(request=>{const item=document.createElement('li'),button=document.createElement('button');button.type='button';button.className='employee-approval-card';button.innerHTML='<strong>'+esc(request.employee)+'</strong><small>'+esc(employeeRequestLabel(request.type, request.excuseType)+' · '+requestDates(request))+'</small>';button.onclick=()=>openRequestDetails(request);item.append(button);return item;}));
}

function managerApprovalCard(request,L,preview=true,tag='li',own=false) {
  const item=document.createElement(tag),button=document.createElement('button');
  item.className='employee-home-approval';
  button.type='button';
  button.className='employee-approval-card';
  const title=employeeRequestLabel(request.type, request.excuseType);
  const name=own ? session.name : request.employee;
  const status=own ? tr(ar[request.status]??request.status) : preview?L('قيد المراجعة','Pending'):title;
  button.innerHTML='<span class="employee-card-top"><span class="employee-request-person"><span class="employee-initial" aria-hidden="true">'+esc(Array.from(name?.trim()??'')[0]??'•')+'</span><span><strong>'+compactRequestName(name||title)+'</strong><small>'+esc(title)+'</small></span></span><span class="badge '+(request.status==='Pending'?'amber':'neutral')+'">'+esc(status)+'</span></span><strong class="employee-approval-date">'+esc(requestDates(request))+'</strong>';
  const time=request.excuseTime||request.proposedIn||request.proposedOut;
  if(time)button.insertAdjacentHTML('beforeend','<small>'+esc(L('الوقت المطلوب: ','Requested time: ')+time)+'</small>');
  if(preview&&request.note)button.insertAdjacentHTML('beforeend','<p class="manager-preview-request-note">'+esc(request.note)+'</p>');
  item.append(button);
  if(own){
    button.onclick=()=>openRequestDetails(request);
    return item;
  }
  button.onclick=()=>openTeamApproval(request);
  const actions=teamApprovalActions(request);
  actions.querySelector('.employee-team-actions .primary').textContent=L('اعتماد','Approve');
  item.append(actions);
  return item;
}

const correctionNotices = new Map();
function correctionNotice(id,state,remaining) {
  let notice = correctionNotices.get(id);
  if (state === 'hidden') {
    if (notice) { clearTimeout(notice.expiry); notice.row.remove(); correctionNotices.delete(id); }
    hiddenTeamDecisions.delete(id);
    return;
  }
  hiddenTeamDecisions.add(id);
  if (!notice) {
    const row = document.createElement('div');
    row.className = 'employee-decision-countdown';
    const status = document.createElement('span');
    status.setAttribute('role','status');
    const undo = document.createElement('button');
    undo.type = 'button';
    undo.className = 'button secondary compact';
    undo.textContent = L('تراجع','Undo');
    undo.onclick = () => correctionOutbox.undo(id);
    row.append(status,undo);
    let queue = document.querySelector('.employee-decision-queue');
    if (!queue) {
      queue = document.createElement('div');
      queue.className = 'employee-decision-queue';
      document.body.append(queue);
    }
    queue.append(row);
    notice = {row,status,undo};
    correctionNotices.set(id,notice);
  }
  const labels = {
    sending:L('جارٍ إرسال الاعتماد…','Sending approval…'),
    queued:L('وصل الاعتماد للخادم.','Approval received by the server.'),
    checking:L('جارٍ التحقق من نتيجة الاعتماد…','Checking approval…'),
    waiting:L('الاعتماد محفوظ على الجهاز بانتظار الاتصال.','Approval saved on this device, waiting for connection.'),
    login:L('سجّل الدخول بحسابك لإكمال الاعتماد.','Sign in to finish this approval.')
  };
  notice.status.textContent = labels[state];
  clearTimeout(notice.expiry);
  notice.undo.hidden = state !== 'queued' || remaining === 0;
  if (!notice.undo.hidden && remaining != null)
    notice.expiry = setTimeout(() => {notice.undo.hidden = true;},remaining);
}
const correctionOutbox = correctionApprovals({
  storage:() => window.localStorage, scope:location.pathname.replace(/\/$/,''),
  async send(body) {
    const base = location.pathname.replace(/\/employee\/?$/,'');
    const response = await fetch(base+'/api/employee/correction-approval',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),keepalive:true,signal:AbortSignal.timeout(15000)
    });
    const result = await response.json();
    return {...result,httpStatus:response.status,terminal:result.terminal || [400,403,404].includes(response.status)};
  },
  update:correctionNotice,
  finish(id,state,error) {
    correctionNotice(id,'hidden');
    const messages = {approved:L('تم اعتماد تصحيح البصمة.','Punch correction approved.'),
      forwarded:L('تم تحويل الطلب لمسؤول الموافقة التالي.','Sent to the next approver.'),
      undone:L('تم التراجع عن الاعتماد.','Approval canceled.')};
    employeeToast(messages[state] ?? tr(error || 'تعذّر اعتماد الطلب. راجع تفاصيله.'),state === 'failed' ? 'error' : 'success');
    void refreshVisibleSession().finally(() => {renderTeamHome();renderTeamRequestPage();});
  }
});
window.addEventListener('online',() => correctionOutbox.resume());
document.addEventListener('visibilitychange',() => {if (!document.hidden) correctionOutbox.resume();});


const queuedTeamDecisions = new Map();
const hiddenTeamDecisions = new Set();
const teamDecisionDelay = 5000;

function queueTeamDecision(request, decision, dialog) {
 if (queuedTeamDecisions.has(request.id) || hiddenTeamDecisions.has(request.id)) return;
 const notice = document.createElement('div');
 notice.className = 'employee-decision-countdown';
 const status = document.createElement('span');
 status.setAttribute('role','status');
 const undo = document.createElement('button');
 undo.type = 'button';
 undo.className = 'button secondary compact';
 undo.textContent = L('تراجع','Undo');
 notice.append(status,undo);
 let queue = document.querySelector('.employee-decision-queue');
 if (!queue) {
  queue = document.createElement('div');
  queue.className = 'employee-decision-queue';
  document.body.append(queue);
 }
 queue.append(notice);
 const deadline = Date.now()+teamDecisionDelay;
 const update = () => {
  const seconds = Math.max(0,Math.ceil((deadline-Date.now())/1000));
  const text = L('إرسال القرار خلال ','Sending decision in ')+seconds+L(' ث','s');
  if (status.textContent!==text) status.textContent=text;
 };
 update();
 const tick = setInterval(update,250);
 const cleanup = () => {
  clearInterval(tick);
  queuedTeamDecisions.delete(request.id);
  notice.remove();
  if (!queue.childElementCount) queue.remove();
 };
 const submit = async () => {
  cleanup();
  hiddenTeamDecisions.add(request.id);
  renderTeamHome();
  renderTeamRequestPage();
  let message;
  try { message = await decision(); }
  catch {
   hiddenTeamDecisions.delete(request.id);
   renderTeamHome();
   renderTeamRequestPage();
   employeeToast('تعذّر إكمال الإجراء. حاول مرة أخرى.','error');
   return;
  }
  if (message) employeeToast(message);
  try { if (!sampleRequestPreview) await show(); }
  finally {
   hiddenTeamDecisions.delete(request.id);
   renderTeamHome();
   renderTeamRequestPage();
  }
 };
 const timer = setTimeout(() => void submit().catch(() => {}),teamDecisionDelay);
 queuedTeamDecisions.set(request.id,timer);
 undo.onclick=()=>{
  clearTimeout(timer);
  cleanup();
  employeeToast(L('أُلغي إرسال القرار.','Decision canceled.'));
 };
 dialog?.close();
}

function pendingTeamRequests(requests=session.teamRequests??[]) {
 return requests.filter(r=>r.status==='Pending').concat((sampleRequestPreview?[]:session.deviceRequests??[]).map(r=>({id:r.requestId,staffId:r.staffId,employee:r.name,type:tr('طلب تغيير الجوال'),status:'Pending',submittedOn:r.submittedOn,submittedAt:r.submittedOn,browser:true,approvalIndex:r.approvalIndex,approvalCount:r.approvalCount}))).filter(r=>!hiddenTeamDecisions.has(r.id));
}

function openTeamApproval(request) {
 const dialog=openRequestDetails(request);
 dialog.append(teamApprovalActions(request,dialog));
 return dialog;
}

function teamApprovalActions(request,dialog) {
 const panel=document.createElement('div');
 panel.className='employee-approval-controls';
 if(request.leaveApproval){
  const number=new Intl.NumberFormat(employeeLanguage,{maximumFractionDigits:2});
  const balance=document.createElement('p');
  balance.className='hint';
  balance.textContent=L('المتاح اليوم: ','Available today: ')+number.format(request.leaveApproval.before)+
   ' · '+L('بعد الاعتماد حتى اليوم: ','After approval through today: ')+number.format(request.leaveApproval.after);
  panel.append(balance);
 }
 const actions=document.createElement('div');
 actions.className='employee-team-actions';
 const form=document.createElement('form');
 form.hidden=true;
 const label=document.createElement('label');
 label.textContent=L('تعليق للموظف (اختياري)','Comment for the employee (optional)');
 const note=document.createElement('textarea');
 note.rows=3;note.maxLength=2000;
 label.append(note);
 const button=(text,style='secondary')=>{
  const control=document.createElement('button');
  control.type='button';control.className='button '+style;control.textContent=text;
  return control;
 };
 const approve=button(tr('موافقة'),'primary'),reject=button(tr('رفض'));
 const confirm=button(L('تأكيد الرفض','Confirm rejection'),'primary'),cancel=button(L('إلغاء','Cancel'));
 confirm.type='submit';
 reject.setAttribute('aria-expanded','false');
 const setReject=open=>{
  form.hidden=!open;
  reject.setAttribute('aria-expanded',String(open));
  if(open)note.focus();else reject.focus();
 };
 const decide=status=>{
  const approved=status==='Approved';
  if (approved && request.type === 'Missed punch' && !sampleRequestPreview && /^\/company\//.test(location.pathname)) {
   try {
    correctionOutbox.approve(request.id,request.approvalIndex ?? 0);
    dialog?.close();
    renderTeamHome();
    renderTeamRequestPage();
   } catch { employeeToast(L('تعذّر حفظ قرار الاعتماد على الجهاز. أعد المحاولة.','Could not save this approval on the device. Please try again.'),'error'); }
   return;
  }
  const comment=approved?{}:{rejectionNote:note.value.trim()};
  queueTeamDecision(request,async()=>{
   if(sampleRequestPreview){
    reviewedSamples.add(request.id);
    return '';
   }
   const result=request.browser?
    await api('device-approval',{staffId:request.staffId,requestId:request.id,decision:approved?'approve':'reject',...comment}):
    await api('team-decision',{id:request.id,status,...comment});
   if(!result.ok)throw Error(result.error);
   return result.forwarded?'تم تحويل الطلب لمسؤول الموافقة التالي.':approved?'تم اعتماد الطلب.':'تم رفض الطلب.';
  },dialog);
 };
 approve.onclick=()=>decide('Approved');
 reject.onclick=()=>setReject(form.hidden);
 cancel.onclick=()=>setReject(false);
 form.onsubmit=event=>{event.preventDefault();decide('Declined');};
 form.append(label,confirm,cancel);
 actions.append(approve,reject);
 panel.append(actions,form);
 return panel;
}

function receiveTaskButton(task,onReceived){
 const button=document.createElement('button');button.type='button';button.className='button secondary compact';button.textContent=L('استلام', 'Receive');
 // The task shows as received at once; the save follows in the background.
 button.onclick=()=>optimisticAction({
  apply:()=>{
   const badge=document.createElement('span');badge.className='badge green';badge.textContent=L('قيد التنفيذ','In progress');
   button.replaceWith(badge);
   return ()=>{if(badge.isConnected)badge.replaceWith(button);};
  },
  send:async()=>{const result=await api('follow-up/receive',{itemId:task.id,expectedVersion:task.version});if(!result.ok)throw Object.assign(Error(result.error),{retryable:result.httpStatus>=500});return result;},
  onSaved:()=>{void show();onReceived?.();},
 }).catch(()=>{});
 return button;
}
function manageTaskButton(task){
 const button=document.createElement('button');button.type='button';button.className='button secondary compact';button.textContent=L('إدارة المهمة', 'Manage task');
 button.onclick=async()=>{
  if(task.kind==='ticket'){await showEmployeeFollowUp(api,employeeLanguage,task.id);return;}
  button.disabled=true;
  try{
   const data=await api('follow-up/options?itemId='+encodeURIComponent(task.id));if(!data.ok)throw Error(data.error);
   const dialog=document.createElement('dialog');dialog.className='employee-sheet employee-task-dialog';dialog.setAttribute('aria-label',L('إدارة المهمة','Manage task'));
   dialog.innerHTML='<header class="employee-section-heading"><h2>'+esc(data.name)+'</h2><button type="button" class="button secondary" data-close>'+L('إغلاق','Close')+'</button></header><form><label>'+L('إسناد إلى','Assign to')+'<select name="assigneeId" required><option value="">'+L('اختر المسؤول','Choose assignee')+'</option>'+data.assignees.map(p=>'<option value="'+esc(p.id)+'"'+(p.id===data.assigneeId?' selected':'')+'>'+esc(employeeLanguage!=='ar'?p.nameEn:p.name)+'</option>').join('')+'</select></label><label>'+L('الحالة','Status')+'<select name="status"><option value="'+esc(data.status)+'">'+(data.status==='in-progress'?L('قيد التنفيذ','In progress'):L('بانتظار الاستلام','Awaiting receipt'))+'</option></select></label><p role="status"></p><button class="button primary" type="submit">'+tr('حفظ')+'</button></form>';
   dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();
   dialog.querySelector('form').onsubmit=async event=>{event.preventDefault();const submit=event.submitter;submit.disabled=true;try{const form=event.currentTarget,result=await api('follow-up/update',{itemId:data.itemId,expectedVersion:data.version,assigneeId:form.elements.assigneeId.value,status:form.elements.status.value});if(!result.ok)throw Error(result.error);dialog.close();await show();}catch(error){dialog.querySelector('[role=status]').textContent=error.message;submit.disabled=false;}};
   if(data.deliveryPending){
    const pending=document.createElement('p');pending.className='hint';
    pending.textContent=L('بانتظار اعتماد التسليم','Awaiting delivery approval');
    dialog.append(pending);
   }
   if(data.canSubmitDelivery||data.canApproveDelivery){
    const delivery=document.createElement('button');delivery.type='button';delivery.className='button primary';
    delivery.textContent=data.canApproveDelivery?L('اعتماد التسليم','Approve delivery'):L('تسليم المهمة','Submit task');
    delivery.onclick=async()=>{
     delivery.disabled=true;
     try{
      const result=await api('follow-up/tickets',{itemId:data.itemId,expectedVersion:data.version,operation:data.canApproveDelivery?'approve-delivery':'submit-delivery'});
      if(!result.ok)throw Error(result.error);
      dialog.close();await show();
     }catch(error){dialog.querySelector('[role=status]').textContent=error.message;delivery.disabled=false;}
    };
    dialog.append(delivery);
   }
   document.body.append(dialog);dialog.showModal();
  }catch(error){employeeToast(error.message,'error');}finally{button.disabled=false;}
 };
 return button;
}
function renderAssignedTasks(latest=session){
 const panel=$('#employee-assigned-tasks'),list=$('#employee-assigned-tasks-list');if(!panel||!list)return;
 const tasks=(latest.assignedTasks??[]).filter(task=>task.workspaceTask||latest.canManageCompany);panel.hidden=!tasks.length;
 list.replaceChildren(...tasks.map(task=>{
  const item=document.createElement('li');item.className='employee-assigned-task-card';
  const state=task.workspaceTask?ticketStageLabel(task.stage,L):task.status==='in-progress'?L('قيد التنفيذ','In progress'):L('بانتظار الاستلام','Awaiting receipt');
  item.innerHTML='<div class="employee-card-top"><span class="badge '+(task.overdue?'red':task.status==='new'?'amber':'green')+'">'+esc(task.overdue?L('متأخرة','Overdue'):state)+'</span></div><strong>'+esc(({residence:L('تجديد الإقامة','Residence renewal'),'work-permit':L('تجديد رخصة العمل','Work permit renewal'),staff:L('استكمال البيانات','Complete information'),document:L('تجديد مستند','Renew document')}[task.kind]||'')+' · '+task.name)+'</strong><small>'+esc(L('موعد الإنجاز: ','Completion deadline: ')+(dateText(task.dueOn)||'—'))+'</small>'+(task.expiresOn?'<small>'+esc(L('تاريخ الانتهاء: ','Expiry date: ')+dateText(task.expiresOn))+'</small>':'');
  if(task.workspaceTask){
   item.querySelector('strong').textContent=task.name;
   const link=document.createElement('button');link.type='button';link.className='button secondary compact';
   link.textContent=L('فتح المهمة','Open task');link.onclick=()=>openWorkspaceTasks(task.id);item.append(link);
  }else if(latest.canManageFollowUp){const actions=document.createElement('div');actions.className='employee-task-actions';if(task.status==='new')actions.append(receiveTaskButton(task));actions.append(manageTaskButton(task));item.append(actions);}
  return item;
 }));
}
let employeeRequestFilter='pending';
function requestDates(request){
 const formatter=dateFormatter(employeeLanguage,{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
 const start=Date.parse(request.date),end=Date.parse(request.end);
 return Number.isFinite(start)?(end>start?formatter.formatRange(start,end):formatter.format(start)):(dateText(request.submittedOn)||'—');
}
function requestTitleLabel(request){return employeeRequestLabel(request.type, request.excuseType)+(request.punchSiteName?' · '+request.punchSiteName:'')+(request.periodName?' · '+request.periodName:'')+(request.loanAmount?' · '+request.loanAmount+' SAR · '+request.repaymentInstallments+' '+(L('دفعات', 'installments')):'');}
function requestProgress(request){
 const pending=request.approvalSteps?.find(step=>step.status==='Pending');
 if(request.status==='Pending')return pending?(L('لدى: ', 'With: '))+(employeeLanguage==='ar'?(ar[pending.name]??pending.name??'—'):(pending.nameEn||pending.name||'—')):tr(ar.Pending);
 return request.status==='Approved'?(L('اكتمل الطلب', 'Request completed')):(L('تاريخ التقديم: ', 'Submitted: '))+(dateText(request.submittedOn)||'—');
}
function ownRequestButton(request,compact=false){
 const button=document.createElement('button');button.type='button';button.className=compact?'employee-own-request-compact':'employee-own-request-card';
 button.innerHTML=requestCardMarkup(request,{label:requestTitleLabel(request),statusLabel:tr(ar[request.status]??request.status),dateLabel:requestDates(request),progress:requestProgress(request),compact});button.onclick=()=>openRequestDetails(request);return button;
}
let requestScope='own', teamRequestFilter='pending';
$('#manager-preview-request-search input').oninput = renderTeamRequestPage;
function compactRequestName(value) {
  const name = String(value ?? '').trim();
  const words = name.split(/\s+/);
  const short = words.length > 2 ? words[0]+' '+words.at(-1) : name;
  return '<bdi class="employee-request-short-name" title="'+esc(name)+'">'+esc(short)+'</bdi>';
}

function renderTeamRequestPage() {
 const scope=$('#employee-request-scope');
 const preview=managerPreview();
 const mobileOwn=mobileAttendanceCard()&&!preview;
 scope.hidden=preview||!session.canReviewTeam;
 if(preview)requestScope='team';
 else if(scope.hidden)requestScope='own';
 $('#employee-own-requests-panel').hidden=mobileOwn||requestScope!=='own';
 $('#employee-team-requests-panel').hidden=!mobileOwn&&requestScope!=='team';
 for(const button of scope.querySelectorAll('[data-request-scope]')){
  button.setAttribute('aria-pressed',String(button.dataset.requestScope===requestScope));
  button.onclick=()=>{requestScope=button.dataset.requestScope;teamRequestFilter='pending';renderTeamRequestPage();};
 }
 if(!mobileOwn&&requestScope!=='team')return;
 const history=mobileOwn?(session.ownRequests??[]):(session.teamRequestHistory??[]).filter(r=>!hiddenTeamDecisions.has(r.id));
 const pending=mobileOwn ? history.filter(r=>r.status==='Pending') : pendingTeamRequests(sampleRequestPreview?requestSamples().filter(r=>!reviewedSamples.has(r.id)):undefined);
 const approvedCount=history.filter(r=>r.status==='Approved').length;
 const declinedCount=history.filter(r=>r.status==='Declined').length;
 const actionable=new Set(pending.map(r=>r.id));
 const all=[...new Map([...pending,...history.filter(r=>!actionable.has(r.id))].map(r=>[r.id,r])).values()];
 for(const button of $('#employee-team-request-filters').querySelectorAll('button')){
  const key=button.dataset.teamRequestFilter;
  if(key==='pending')button.textContent=(preview||mobileOwn?L('بانتظار الاعتماد','Awaiting approval'):L('تحتاج موافقتي','Needs my approval'))+' · '+pending.length;
  if(key==='approved'||key==='declined'){button.hidden=!preview&&!mobileOwn;button.textContent=key==='approved'?L('معتمد','Approved')+' '+approvedCount:L('مرفوض','Rejected')+' '+declinedCount;}
  if(key==='all')button.hidden=preview||(mobileOwn&&!history.some(item=>!['Pending','Approved','Declined'].includes(item.status)));
  button.setAttribute('aria-pressed',String(key===teamRequestFilter));
  button.onclick=()=>{teamRequestFilter=key;renderTeamRequestPage();};
 }
 const panel=$('#employee-team-request-history');
 const search=$('#manager-preview-request-search');
 search.hidden=!preview&&!mobileOwn;
 const input=search.querySelector('input');
 input.placeholder=mobileOwn?L('ابحث بنوع الطلب','Search by request type'):L('ابحث باسم الموظف أو نوع الطلب','Search by employee or request type');
 const query=search.hidden?'':input.value.trim().toLocaleLowerCase();
 const rows=teamRequestFilter==='approved'?all.filter(row=>row.status==='Approved'):teamRequestFilter==='declined'?all.filter(row=>row.status==='Declined'):teamRequestFilter==='all'?all:pending;
 panel.replaceChildren(...rows.filter(item=>!query||[item.employee,employeeRequestLabel(item.type, item.excuseType)].some(value=>String(value??'').toLocaleLowerCase().includes(query))).map(item=>{
  if(mobileOwn)return managerApprovalCard(item,L,true,'article',true);
  const button=ownRequestButton(item,true);
  const detail=actionable.has(item.id)?L('مراجعة الطلب ‹','Review request ›'):tr(ar[item.status]??item.status);
  button.innerHTML='<strong>'+compactRequestName(item.employee)+'</strong><span class="badge neutral">'+esc(employeeRequestLabel(item.type, item.excuseType))+'</span><small>'+esc([requestDates(item)||dateText(item.submittedOn),detail].filter(Boolean).join(' · '))+'</small>';
  button.onclick=()=>actionable.has(item.id)?openTeamApproval(item):openRequestDetails(item);
  if(!preview)return button;
  if(actionable.has(item.id))return managerApprovalCard(item,L,true,'article');
  const card=document.createElement('article');
  card.className='employee-home-approval';
  card.append(button);
  if(item.note){
    const note=document.createElement('p');
    note.className='manager-preview-request-note';
    note.textContent=item.note;
    card.append(note);
  }
  return card;
 }));
 if(!panel.children.length){const empty=document.createElement('p');empty.className='employee-empty-state';empty.textContent=L('لا توجد طلبات لعرضها.','No requests to show.');panel.append(empty);}
}
function renderEmployeeRequests(){
 const own=session.ownRequests??[],counts=requestCounts(own);
 for(const button of $('#employee-request-filters').querySelectorAll('[data-request-filter]')){
  const key=button.dataset.requestFilter,label=key==='all'?tr('الكل'):key==='pending'?tr(ar.Pending):tr('المكتملة');button.replaceChildren(document.createTextNode(label+' '));const count=document.createElement('b');count.textContent=new Intl.NumberFormat(employeeLanguage).format(counts[key]);button.append(count);button.setAttribute('aria-pressed',String(employeeRequestFilter===key));button.onclick=()=>{employeeRequestFilter=key;renderEmployeeRequests();};
 }
 const limit=$('#employee-history-limit');limit.hidden=!session.ownRequestsTruncated;limit.textContent=L('تعرض القائمة آخر 30 طلبًا؛ الأعداد تخص الطلبات المعروضة.', 'Showing the latest 30 requests; counts apply to this list.');
 const filtered=filterRequests(own,employeeRequestFilter),panel=$('#employee-requests-history');panel.replaceChildren(...filtered.map(request=>ownRequestButton(request)));
 if(!filtered.length){const empty=document.createElement('p');empty.className='employee-empty-state';empty.textContent=tr('لا توجد طلبات لعرضها.');panel.append(empty);}
 renderAssignedTasks();
 const list=$('#employee-home-requests-list'),requests=sampleRequestPreview?requestSamples().slice(1):session.homeRequests??[];
 list.replaceChildren(...requests.slice(0,3).map(request=>{const item=document.createElement('li');item.append(ownRequestButton(request,true));return item;}));
 if(!requests.length){const empty=document.createElement('li');empty.className='employee-empty-state';empty.textContent=tr('لا توجد طلبات حالية.');list.append(empty);}
 renderTeamRequestPage();
}

function requestApprovalTimeline(request, showStepNumber = false) {
  const steps=request.autoApproved ? [{name:'النظام',nameEn:'System',status:'Approved',at:request.decidedAt}] : (request.approvalSteps??[]);
  if(!steps.length){
    const message=document.createElement('p');
    message.textContent=request.browser
      ? L('مرحلة الموافقة ','Approval step ')+((request.approvalIndex??0)+1)+L(' من ',' of ')+(request.approvalCount??1)
      : L('لم تُسجّل تفاصيل مسار الموافقة لهذا الطلب.','No approval steps were recorded for this request.');
    return message;
  }
  const timeline=document.createElement('ol');
  timeline.className='ux-request-timeline';
  timeline.dir=employeeLanguage==='ar'?'rtl':'ltr';
  const statuses={Approved:L('معتمد','Approved'),Declined:L('مرفوض','Declined'),Pending:L('بانتظار الموافقة','Awaiting approval'),
    Waiting:L('خطوة لاحقة','Upcoming step'),'Not reached':L('لم تصل لهذه المرحلة','Not reached'),'Not recorded':L('غير مسجّل','Not recorded')};
  for(const step of steps){
    const row=document.createElement('li'), name=document.createElement('strong'), state=document.createElement('span');
    const arabicName=step.name==='HR'?'الموارد البشرية':(ar[step.name]??step.name);
    name.textContent=L(arabicName,step.nameEn||step.name);
    state.textContent=(step.status==='Approved'?'✓ ':'')+(statuses[step.status]??statuses['Not recorded']);
    row.dataset.approvalStatus=step.status;
    if(step.status==='Pending') row.setAttribute('aria-current','step');
    if (showStepNumber) {
      const number=document.createElement('small');
      number.textContent=L('المرحلة ','Step ')+new Intl.NumberFormat(L('ar-SA-u-nu-arab','en')).format(timeline.children.length+1);
      row.append(number);
    }
    row.append(name,state);
    if(step.actorName){
      const actor=document.createElement('small');
      actor.textContent=L('بواسطة ','By ')+L(step.actorName,step.actorNameEn||step.actorName);
      row.append(actor);
    }
    if(step.at && Number.isFinite(Date.parse(step.at))){
      const time=document.createElement('time');
      time.dateTime=step.at;
      time.textContent=dateText(step.at)+' · '+employeeClock().format(Date.parse(step.at));
      row.append(time);
    }
    timeline.append(row);
  }
  return timeline;
}

function teamRequestSummary(request) {
  const summary = document.createElement('section');
  summary.className = 'employee-request-summary';
  const name = request.employee || L('غير متاح', 'Unavailable');
  summary.innerHTML = '<div class="employee-request-summary-heading">'+
    '<span class="employee-initial" aria-hidden="true">'+esc(name.trim()[0]??'')+'</span>'+
    '<div class="employee-request-summary-person"><small>'+L('مقدّم الطلب','Requested by')+'</small>'+
    '<strong dir="auto">'+esc(name)+'</strong></div>'+
    '<span class="employee-request-summary-status" data-status="'+esc(request.status)+'">'+esc(tr(ar[request.status]??request.status))+'</span></div>'+
    '<dl><dt>'+ (request.type==='Missed punch'?L('تاريخ البصمة','Punch date'):L('التاريخ','Date'))+
    '</dt><dd><bdi dir="ltr">'+esc(requestDates(request))+'</bdi></dd></dl>';
  return summary;
}

function teamCorrectionDetails(request) {
  const periods = request.periodCorrections?.length ? request.periodCorrections : [request];
  return periods.flatMap(period => {
    const edits = [
      { kind: 'in', before: period.originalIn, proposed: period.proposedIn },
      { kind: 'out', before: period.originalOut, proposed: period.proposedOut },
    ].filter(({proposed})=>proposed);
    if (!edits.length) return [];
    const panel = document.createElement('section');
    panel.className = 'employee-request-correction';
    const clock = employeeClock();
    edits.forEach(({ kind, before, proposed }, index) => {
      const arrival = kind === 'in';
      const heading = document.createElement('h3');
      heading.textContent = before === null
        ? (arrival ? L('إضافة بصمة حضور','Add clock-in punch') : L('إضافة بصمة انصراف','Add clock-out punch'))
        : (arrival ? L('تصحيح بصمة الحضور','Correct clock-in punch') : L('تصحيح بصمة الانصراف','Correct clock-out punch'));
      panel.append(heading);
      if (index === 0 && period.periodName) {
        const shift = document.createElement('p');
        shift.textContent = period.shiftStart && period.shiftEnd
          ? correctionPeriodLabel(period.periodName, period.shiftStart, period.shiftEnd) : period.periodName;
        panel.append(shift);
      }
      const original = before === null ? L('لا توجد بصمة','No recorded punch') :
        (before && Number.isFinite(Date.parse(before)) ? clock.format(new Date(before)) : L('غير متاح في الطلب','Unavailable in request'));
      const proposedTime = /^\d{2}:\d{2}$/.test(proposed) && request.date
        ? Date.parse(request.date+'T'+proposed+':00+03:00') : NaN;
      const pair = document.createElement('dl');
      pair.innerHTML = '<div><dt>'+(arrival?L('الحضور المسجّل','Recorded clock-in'):L('الانصراف المسجّل','Recorded clock-out'))+
        '</dt><dd><bdi>'+esc(original)+'</bdi></dd></div>'+
        '<div class="employee-request-correction-proposed"><dt>'+(arrival?L('الحضور المطلوب','Requested clock-in'):L('الانصراف المطلوب','Requested clock-out'))+
        '</dt><dd><bdi>'+esc(Number.isFinite(proposedTime)?clock.format(proposedTime):proposed)+'</bdi></dd></div>';
      panel.append(pair);
    });
    return [panel];
  });
}

function openRequestDetails(request) {
  const teamRequest = Boolean(request.staffId);
  const dialog=document.createElement('dialog');dialog.className='employee-sheet';dialog.setAttribute('aria-label',employeeRequestLabel(request.type, request.excuseType));
  const header=document.createElement('header'),heading=document.createElement('h2'),close=document.createElement('button');heading.textContent=employeeRequestLabel(request.type, request.excuseType);close.type='button';close.className='button secondary';close.textContent=L('إغلاق', 'Close');close.onclick=()=>dialog.close();header.append(heading,close);dialog.append(header);
  if (teamRequest) dialog.classList.add('employee-review-details');
  if (teamRequest) {
    dialog.append(teamRequestSummary(request));
    if (request.type === 'Missed punch') dialog.append(...teamCorrectionDetails(request));
  }
  const fields=[['الحالة',teamRequest?null:tr(ar[request.status]??request.status)],['الاعتماد',request.autoApproved?(L('اعتماد تلقائي بواسطة النظام — إداري دون مدير مباشر', 'Automatically approved by the system — administrator without a direct manager')):null],['المدة',teamRequest?null:requestDates(request)],['مكان التحضير',request.punchSiteName],
    ['الفترة',teamRequest && request.type!=='Missed punch'?request.periodName:null],
    [L('الوقت المطلوب','Requested time'),teamRequest?request.excuseTime:null],
    ['سبب تصحيح البصمة',teamRequest&&request.correctionReason?tr(ar[request.correctionReason]??request.correctionReason):null],
    ['السبب',request.note],['ملاحظات الرفض',request.rejectionNote]];
  for(const [label,value]of fields){if(!value)continue;const paragraph=document.createElement('p');paragraph.textContent=tr(label)+': '+value;dialog.append(paragraph);}
  for (const period of teamRequest ? [] : (request.periodCorrections ?? [])) {
    const card = document.createElement('fieldset'), legend = document.createElement('legend');
    card.className = 'employee-correction-period';
    legend.textContent = correctionPeriodLabel(period.periodName, period.shiftStart, period.shiftEnd);
    card.append(legend);
    for (const [label, original, proposed] of [
      [tr('دخول'), period.originalIn, period.proposedIn],
      [tr('خروج'), period.originalOut, period.proposedOut],
    ]) {
      if (!proposed) continue;
      const row = document.createElement('div');
      const before = original ? employeeClock().format(new Date(original)) : tr('لا توجد بصمة مسجلة');
      row.textContent = label + ' · ' + before + ' ⟶ ' + proposed;
      card.append(row);
    }
    dialog.append(card);
  }
  if(request.loanAmount){const note=document.createElement('p');note.textContent=request.loanAmount+' SAR · '+request.repaymentInstallments+' '+(L('دفعات', 'installments'));dialog.append(note);}
  const title=document.createElement('h3');title.textContent=L('مسار الموافقة', 'Approval progress');const timeline=requestApprovalTimeline(request,teamRequest);
  if (teamRequest) {
    const approval=document.createElement('section');
    approval.className='employee-request-approval';
    approval.append(title,timeline);
    dialog.append(approval);
  } else dialog.append(title,timeline);
  if(request.attachmentName){const attachment=document.createElement('a');attachment.href=location.pathname.replace(/\/employee\/?$/,'')+'/api/employee/request-attachment/'+encodeURIComponent(request.id);attachment.textContent=request.attachmentName;dialog.append(attachment);}
  dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();
  const current=timeline.querySelector('[aria-current="step"]');
  if(current && timeline.scrollWidth>timeline.clientWidth){
    const track=timeline.getBoundingClientRect(), stage=current.getBoundingClientRect();
    timeline.scrollLeft+=stage.left-track.left-(track.width-stage.width)/2;
  }
  return dialog;
}
let employeeLeaveTab = history.state?.leaveTab ?? 'all';
function renderEmployeeLeaveProfile() {
  $('#employee-leave-balance-summary').hidden = employeeLeaveTab !== 'all';
  const balance = session.leaveBalance;
  const number = new Intl.NumberFormat(employeeLanguage, { maximumFractionDigits: 2 });
  const value = amount => Number.isFinite(amount) ? number.format(amount) : '—';
  const days = new Intl.NumberFormat(employeeLanguage, { style: 'unit', unit: 'day', unitDisplay: 'long', maximumFractionDigits: 2 });
  $('#employee-leave-contract-label').textContent = L('الاستحقاق السنوي حسب العقد', 'Annual entitlement under the contract');
  $('#employee-leave-contract-entitlement').textContent = Number.isFinite(balance?.entitlement) ? days.format(balance.entitlement) : '—';
  $('#employee-leave-entitlement').textContent = value(balance?.earned);
  $('#employee-leave-entitlement').previousElementSibling.textContent = L('المكتسب في السنة التعاقدية حتى اليوم', 'Earned this contractual year to date');
  let explanation=$('#employee-leave-explanation');if(!explanation){explanation=document.createElement('p');explanation.id='employee-leave-explanation';explanation.className='hint';$('#employee-leave-balance-summary').append(explanation);}
  explanation.textContent=(L('المتاح = إجمالي الاستحقاق من تاريخ التعيين − الإجازة المستخدمة + صافي التعديلات اليدوية.', 'Available = entitlement since hire − leave used + net manual adjustments.'));
  $('#employee-leave-opening').textContent = value(balance?.opening);
  $('#employee-leave-expiry').textContent = balance?.openingExpires ?? '—';
  const available = availableLeave(balance);
  $('#employee-leave-available').textContent = value(available);
  $('#employee-leave-available-detail').textContent = value(available);
  $('#employee-leave-accrued').textContent = value(balance?.accrued);
  const maximum = (balance?.entitlement ?? 0) + (balance?.opening ?? 0);
  const currentProgress = maximum > 0 ? Math.max(0, Math.min(100, (balance?.current ?? 0) / maximum * 100)) : 0;
  const openingProgress = maximum > 0 ? Math.max(0, Math.min(100 - currentProgress, (balance?.opening ?? 0) / maximum * 100)) : 0;
  $('#employee-leave-gauge-value').style.strokeDasharray = currentProgress + ' 100';
  $('#employee-leave-gauge-opening').style.strokeDasharray = openingProgress + ' 100';
  $('#employee-leave-gauge-opening').style.strokeDashoffset = -currentProgress;
  for (const button of dashboard.querySelectorAll('[data-employee-leave-tab]'))
    button.setAttribute('aria-pressed', button.dataset.employeeLeaveTab === employeeLeaveTab ? 'true' : 'false');
  const list = $('#employee-profile-leaves');
  const leaves = (session.ownLeaveRequests ?? []).filter(item => {
    if (item.status !== 'Approved') return false;
    const current = (item.end ?? item.date) >= session.today;
    return employeeLeaveTab === 'all' || (employeeLeaveTab === 'current' ? current : !current);
  }).sort((a, b) => employeeLeaveTab === 'current' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date));
  list.replaceChildren();
  list.hidden = leaves.length === 0;
  for (const item of leaves) {
    const row = document.createElement('li');
    const details = document.createElement('dl');
    const end = item.end ?? item.date;
    const state = item.date > session.today ? 'upcoming' : end < session.today ? 'previous' : 'current';
    const badge = document.createElement('span');
    badge.className = 'employee-leave-status employee-leave-status-' + state;
    badge.textContent = tr(state === 'upcoming' ? 'مستقبلية' : state === 'current' ? 'حالية' : 'السابقة');
    const dateFormat = dateFormatter(employeeLanguage, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    const formatDate = date => dateFormat.format(new Date(date + 'T00:00:00Z'));
    const days = Number.isFinite(item.days) ? item.days : Math.round((Date.parse(end + 'T00:00:00Z') - Date.parse(item.date + 'T00:00:00Z')) / 86400000) + 1;
    for (const [label, content] of [['النوع', employeeRequestLabel(item.type, item.excuseType)], ['الحالة', badge],
      ['المدة', formatDate(item.date) + ' — ' + formatDate(end)], ['عدد الأيام', number.format(days)]]) {
      const field = document.createElement('div'), term = document.createElement('dt'), definition = document.createElement('dd');
      term.textContent = tr(label);
      if (typeof content === 'string') definition.textContent = content;
      else definition.append(content);
      field.append(term, definition); details.append(field);
    }
    row.append(details); list.append(row);
  }
}
let employeeProfileTab = history.state?.profileTab ?? (location.hash === '#profile-settings' ? 'settings' : 'all');
for (const link of document.querySelectorAll('#employee-profile-settings-panel a[href="/support"], #employee-profile-settings-panel a[href="/privacy"]')) {
  const url = new URL(link.href);
  url.searchParams.set('returnTo', location.pathname + '#profile-settings');
  link.href = url.href;
}
window.addEventListener('popstate',event=>{
  const root = returningToMenu;
  returningToMenu = null;
  if(!session?.ok)return;
  const data=event.state??{};
  restoringEmployeeHistory=true;
  showEmployeeView(data.employeeView??'home');
  restoringEmployeeHistory=false;
  const top = root === employeeView ? 0 : data.scroll ?? employeeScroll.get(employeeView) ?? 0;
  requestAnimationFrame(()=>window.scrollTo({top}));
});
let employeeProfileSearch = '';
const employeePeriodName = period => (employeeLanguage !== 'ar' ? period.nameEn : null) || period.name;
const employeeCompanyName = () => (employeeLanguage !== 'ar' ? session.companyNameEn : null) || session.company;
const employeeDisplayName = () => (employeeLanguage !== 'ar' ? session.nameEn : session.nameAr) || session.name;
let greetingPhrase = null;
let greetingEmployee = null;
let greetingDay = null;
let greetingAnimation;
let greetingTimeout;
let greetingExpiresAt = 0;
function renderEmployeeGreeting(animate = false) {
  if (greetingEmployee !== session.email) { greetingEmployee = session.email; greetingPhrase = null; }
  if (greetingPhrase && (Date.now() >= greetingExpiresAt || greetingDay !== session.today || session.encouragement?.enabled === false)) greetingPhrase = null;
  if (!greetingPhrase) clearTimeout(greetingTimeout);
  const heading = $('#employee-greeting');
  const hour = Number(formatHour.format(new Date(Date.now() + (session.clockOffset ?? 0))));
  const firstName = (employeeDisplayName() ?? '').trim().split(/\s+/u)[0];
  const text = greetingPhrase ? L(greetingPhrase.ar, greetingPhrase.en) :
    tr(hour < 12 ? 'صباح الخير، ' : 'مساء الخير، ').trimEnd() + (firstName ? ' ' + firstName : '');
  if (heading.textContent === text) return;
  greetingAnimation?.cancel();
  heading.textContent = text;
  heading.classList.toggle('is-encouragement', Boolean(greetingPhrase));
  if (animate && heading.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    greetingAnimation = heading.animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'translateY(0)' }],
      { duration: 1200, easing: 'ease-out' });
  }
}
function showPunchGreeting(kind) {
  const duration = 10_000;
  clearTimeout(greetingTimeout);
  greetingExpiresAt = Date.now() + duration;
  greetingDay = session.today;
  const hour = Number(formatHour.format(new Date(Date.now() + (session.clockOffset ?? 0))));
  greetingPhrase = pickEmployeeGreeting({ hour, kind, previousId: greetingPhrase?.id, phrases: session.encouragement?.phrases });
  renderEmployeeGreeting(true);
  greetingTimeout = setTimeout(() => {
    greetingPhrase = null;
    if (session?.ok) renderEmployeeGreeting(true);
  }, duration);
}

function filterEmployeeProfile() {
 $('#employee-profile-all-panel').hidden=false;
 $('#employee-profile-settings-panel').hidden=false;
 $('#employee-profile-personal-panel').hidden=true;
 $('#employee-profile-no-results').hidden=true;
}

function renderPersonalProfile() {
  displayProfileAvatar(session.photo);
  $('#employee-profile-name').textContent = employeeDisplayName();
  $('#employee-profile-company').textContent=employeeCompanyName()||'';
  $('#employee-profile-job').textContent = tr(ar[session.jobTitle] ?? session.jobTitle ?? '—');
  const profile = session.profile ?? {};
  const fill = (selector, fields) => {
    for (const list of document.querySelectorAll(selector)) {
      list.replaceChildren();
      for (const [label, value] of fields) {
        const term = document.createElement('dt'), definition = document.createElement('dd');
        term.textContent = tr(label); definition.textContent = dateText(value) || '—'; list.append(term, definition);
      }
    }
  };
  let nationality = profile.nationality;
  if (nationality) { try { nationality = new Intl.DisplayNames(employeeLanguage, { type: 'region' }).of(nationality); } catch {} }
  fill('#employee-personal-details, #employee-tab-personal-details', [['الاسم', employeeDisplayName()], ['البريد الإلكتروني', session.email],
    ['الجوال', profile.phone], ['تاريخ الميلاد', profile.birthDate], ['الجنس', employeeLanguage === 'ar' ? ar[profile.gender] ?? profile.gender : profile.gender]]);
  const residence=Boolean(profile.nationality&&profile.nationality!=='SA');
  fill('#employee-identity-details, #employee-tab-identity-details', [[residence?'رقم الإقامة':'رقم الهوية', profile.identityNumber],
    ...(residence?[['تاريخ انتهاء الإقامة',profile.residencyExpiryDate]]:[]),['الجنسية', nationality]]);
  const address = profile.address;
  $('#employee-address-details').textContent = typeof address === 'string' ? address || '—' :
    address && typeof address === 'object' ? [address.line1, address.line2, address.district, address.city, address.postalCode, address.country].filter(Boolean).join('، ') || '—' : '—';
  $('#employee-tab-address-details').textContent = $('#employee-address-details').textContent;
  const salary = profile.salary;
  const salaryToggle = $('#employee-salary-toggle');
  const salaryToggleLabel = employeeSalaryVisible ? L('إخفاء الراتب','Hide salary') : L('إظهار الراتب','Show salary');
  salaryToggle.setAttribute('aria-label', salaryToggleLabel);
  salaryToggle.setAttribute('aria-pressed', String(employeeSalaryVisible));
  salaryToggle.querySelector('span').textContent = salaryToggleLabel;
  salaryToggle.querySelector('.employee-salary-eye-slash').style.display = employeeSalaryVisible ? 'none' : '';
  const money = value => !employeeSalaryVisible ? '••••••' : Number.isFinite(value) ? new Intl.NumberFormat(employeeLanguage, { maximumFractionDigits: 2 }).format(value) + ' ' + (salary?.currency ?? 'SAR') : '—';
  fill('#employee-salary-details', [['الراتب الأساسي', money(salary?.monthlyBase)], ['البدلات', money(salary?.monthlyAllowances)],
    ['بدلات أخرى', money(salary ? salary.monthlyOtherAllowances ?? 0 : null)],
    ['الإجمالي الشهري', money(Number.isFinite(salary?.monthlyBase) && Number.isFinite(salary?.monthlyAllowances) ? salary.monthlyBase + salary.monthlyAllowances + (salary.monthlyOtherAllowances ?? 0) : null)]]);
  const balance=availableLeave(session.leaveBalance);
  $('#employee-account-leave-balance').textContent=Number.isFinite(balance)?new Intl.NumberFormat(employeeLanguage,{maximumFractionDigits:2}).format(balance)+(L(' يومًا', ' days')):'—';
  filterEmployeeProfile();
}
$('#employee-profile-search').addEventListener('input', event => { employeeProfileSearch = event.target.value; filterEmployeeProfile(); });
$('#employee-salary-toggle').onclick = () => {
  employeeSalaryVisible = !employeeSalaryVisible;
  renderPersonalProfile();
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden && employeeSalaryVisible) {
    employeeSalaryVisible = false;
    if (session?.ok) renderPersonalProfile();
  }
});
function renderEmployeeDetails() {
  documentNotices.update(session.documentAlerts,location.pathname+'|'+session.email);
  renderPersonalProfile();
  renderEmployeeLeaveProfile();
  renderEmployeeRequests();
  $('#employee-more-name').textContent = employeeDisplayName();
  $('#employee-more-title').textContent = tr(ar[session.jobTitle] ?? session.jobTitle ?? '—');
  $('#employee-more-company').textContent = employeeCompanyName();
  $('#employee-language').value = employeeLanguage;
  const details = $('#employee-job-details');
  details.replaceChildren();
  for (const [label, value] of [['المسمى الوظيفي', $('#employee-more-title').textContent], ['الشركة', employeeCompanyName()],
    ['البريد الإلكتروني', session.email], ['تاريخ الانضمام', session.joinDate], ['المدير المباشر', session.manager]]) {
    if (!value) continue;
    const term = document.createElement('dt'), definition = document.createElement('dd');
    term.textContent = tr(label);
    definition.textContent = value;
    details.append(term, definition);
  }
}

function renderScheduledPeriods() {
  const list = $('#employee-scheduled-periods');
  const periods = session.scheduledPeriods ?? [];
  const clock = employeeClock();
  list.hidden = !periods.length;
  list.replaceChildren(...periods.map(period => {
    const row = document.createElement('li');
    const name = document.createElement('strong');
    const hours = document.createElement('bdi');
    name.textContent = employeePeriodName(period);
    hours.textContent = clock.formatRange(period.start, period.end);
    row.append(name, hours);
    return row;
  }));
}

function updateTime() {
  if (!session?.ok) return;
  const now = new Date(Date.now() + (session.clockOffset ?? 0));
  refreshTeamArrivalWindow?.(now.getTime());
  const pending = pendingWebPunches(session);
  renderPunchSync(pending);
  retryPunchesAtCheckout(pending, now.getTime());
  const timing = currentPunchTiming(pending);
  const label = $('#employee-punch-label');
  const labels = session.punchWindows?.length || session.lastFlexiblePunch
    ? { in: 'تسجيل حضور', out: 'تسجيل خروج' }
    : { in: 'تسجيل البصمة', out: 'تسجيل الانصراف' };
  const queued = queuedPunchForCurrentShift(pending);
  const queuedWindow = queued && session.punchWindows?.find(window => window.start === queued.shiftStart);
  const checkoutDeadline = queued ? checkoutClosesAt(queuedWindow,queued.shiftEnd) : session.departureClosesAt;
  const cutoffPassed = checkoutDeadline != null && now >= checkoutDeadline;
  const times = attendanceDayTimes(session.today, pending.map(entry => entry.punch), session.todayPunchTimes);
  const absent = times.arrival === null && session.arrivalClosesAt != null && now >= session.arrivalClosesAt;
  const beforeArrivalWindow = times.arrival === null && session.arrivalOpensAt != null && now < session.arrivalOpensAt;
  const started = queuedWindow?.start ?? Date.parse(session.shiftStartsAt);
  const startPunch = queued ? (queued.kind === 'in' ? queued.capturedAt : NaN) : Date.parse(session.punchedInAt);
  const confirmedDeparture = session.todayPunchTimes?.departure;
  const paired = confirmedDeparture != null && confirmedDeparture >= startPunch;
  const syncingCheckout = queued?.kind === 'out';
  const missingCheckout = !syncingCheckout && (session.checkoutMissing || (cutoffPassed && Number.isFinite(startPunch) && !paired));
  const working = Number.isFinite(startPunch) && !paired && !cutoffPassed &&
    (!Number.isFinite(started) || now >= started);
  const checkoutClosed = missingCheckout && !working && !timing.allowed;
  const text = checkoutClosed ? L('انتهت نافذة الانصراف','Checkout window closed') : tr(labels[timing.kind]);
  if (label.textContent !== text) label.textContent = text;
  const punchDisabled = punchInFlight || checkoutClosed;
  if (punch.disabled !== punchDisabled) punch.disabled = punchDisabled;
  const outside = session.punchedOutToday || paired || (session.shiftEndsAt != null && now >= session.shiftEndsAt);
  const activeSince = (queued?.flexible ?? session.flexibleDay) && Number.isFinite(started) ? Math.max(started,startPunch) : startPunch;
  const activeMinutes = working ? Math.max(0, Math.floor((now - activeSince) / 60000)) : 0;
  const elapsed = (session.attendanceWork?.completedMinutes ?? 0) + activeMinutes;
  const remaining = Math.ceil((started - now) / 60000);
  const durationText = minutes => [Math.floor(minutes / 60), minutes % 60].map(value => String(value).padStart(2, '0')).join(':');
  const flexibleTarget = session.flexibleRequiredMinutes > 0 ? (L(' · المطلوب ', ' · Required ')) + durationText(session.flexibleRequiredMinutes) +
    (L(' · المتبقي ', ' · Remaining ')) + durationText(Math.max(0, session.flexibleRequiredMinutes - elapsed)) : '';
  const missingLabel = L('سجل غير مكتمل · لم تُسجّل بصمة خروج', 'Incomplete record · No clock-out');
  const syncingLabel = L('بانتظار مزامنة بصمة الخروج', 'Clock-out waiting to sync');
  const hint = syncingCheckout ? syncingLabel : missingCheckout && !working ? missingLabel : absent ? tr('غائب') :
    session.flexibleDay ? (L('إجمالي ساعات الدوام اليوم', 'Total working time today')) + flexibleTarget :
    working ? tr('في العمل') : outside ? tr('خارج وقت العمل') : !Number.isFinite(started) ? tr('لا يوجد دوام مجدول اليوم') :
    employeeLanguage === 'zh-CN' ? (remaining > 0 && remaining < 120 ? '距上班还有 ' + remaining + ' 分钟' : (remaining > 0 ? '上班时间 ' : '已于 ') + employeeClock().format(started) + (remaining > 0 ? '' : ' 开始上班')) :
    employeeLanguage === 'en' ? (remaining > 0 && remaining < 120 ? `Shift starts in ${remaining} min` : `Shift ${remaining > 0 ? 'starts' : 'started'} at ${employeeClock().format(started)}`) :
    remaining > 0 && remaining < 120 ? `يبدأ الدوام خلال ${remaining} دقيقة` :
      `${remaining > 0 ? 'يبدأ الدوام الساعة' : 'بدأ الدوام الساعة'} ${employeeClock().format(started)}`;
  const clock = [Math.floor(elapsed / 60), elapsed % 60].map(value => String(value).padStart(2, '0')).join(':');
  if ($('#employee-shift').textContent !== hint) $('#employee-shift').textContent = hint;
  const lateArrival = $('#employee-late-arrival-permission');
  lateArrival.hidden = !session.hasApprovedLateArrival;
  const permissionLabel = lateArrival.hidden ? '' : approvedLateArrivalLabel(L);
  if (lateArrival.textContent !== permissionLabel) lateArrival.textContent = permissionLabel;
  const mainClock=mobileAttendanceCard()?new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now):clock;
  if ($('#employee-timer').textContent !== mainClock) $('#employee-timer').textContent = mainClock;
  if (mobileAttendanceCard()) {
    const display = at => at == null ? '—' : employeeClock().format(at);
    $('#manager-preview-in').textContent=display(times.arrival);
    $('#manager-preview-out').textContent=display(times.departure);
    $('#manager-preview-work').textContent=(missingCheckout || syncingCheckout) && !elapsed ? '—' : clock;
    $('#manager-preview-punch-state').textContent=syncingCheckout ? syncingLabel : working ? tr('في العمل') :
      missingCheckout ? L('سجل غير مكتمل', 'Incomplete record') : absent ? tr('غائب') :
      times.departure != null ? tr('خارج وقت العمل') : times.arrival != null ? L('تم تسجيل الحضور', 'Clock-in recorded') :
      beforeArrivalWindow ? L('لم يبدأ الدوام', 'Shift not started') : L('لم تسجل بعد', 'Not clocked in');
  }
}
function queuedPunchForCurrentShift(entries) {
  const pending = entries.at(-1)?.punch;
  const dayStart = Date.parse(session.today + 'T00:00:00+03:00');
  return pending && (pending.capturedAt >= dayStart ||
    session.punchWindows?.some(window => window.start === pending.shiftStart && window.departureEnd >= dayStart)) ? pending : null;
}
function currentPunchTiming(entries = pendingWebPunches(session)) {
  const windows = session.punchWindows ?? [];
  const now = Date.now() + (session.clockOffset ?? 0);
  const pending = queuedPunchForCurrentShift(entries);
  if (pending) {
    const recent = {kind:pending.kind,time:new Date(pending.capturedAt).toISOString(),
      shiftStart:pending.shiftStart,shiftEnd:pending.shiftEnd,flexible:pending.flexible};
    const projected = punchSession([recent], windows, now, session.today);
    return punchTiming(windows, now, projected.nextPunch, projected.openPunch?.shiftStart, projected.openPunch);
  }
  if (session.departureClosesAt != null && now >= session.departureClosesAt) return punchTiming(windows, now, 'in', null, null);
  return punchTiming(windows, now,
    session.nextPunch, session.openShiftStart, session.lastFlexiblePunch);
}

let requestApplicantId='', requestApplicantOptions, requestApplicantPending=false, requestApplicantLoad=0;
const requestOptions=()=>requestApplicantOptions??session;
function fillRequestOptions(types, options) {
  requestForm.elements.punchSiteId.replaceChildren(new Option(L('اختر مكان التحضير','Choose attendance location'),''),
    ...(options.availablePunchSites??[]).map(site=>new Option(site.id==='anywhere'?L('أي مكان','Anywhere'):site.name,site.id)));
  requestForm.elements.leaveRequestId.replaceChildren(new Option(tr('اختر الإجازة'), ''),
    ...(options.cancellableLeaves??[]).map(item=>new Option(employeeRequestLabel(item.type, item.excuseType)+' · '+item.date+' — '+(item.end??item.date),item.id)));
  requestForm.elements.periodId.replaceChildren(new Option(tr('اختر الفترة'), ''),
    ...(options.availablePeriods??[]).map(period=>new Option(employeePeriodName(period)+(period.start&&period.end?' · '+period.start+' — '+period.end:''),period.id)));
  requestForm.elements.type.replaceChildren(...types.map(type=>new Option(employeeRequestLabel(type),type)));
  requestForm.elements.secondPeriodId.value='';
}
function resetRequestApplicant(kind) {
  requestApplicantLoad++;
  requestApplicantId='';requestApplicantOptions=undefined;requestApplicantPending=false;
  const panel=$('#employee-request-applicant'), mode=$('#employee-request-person-mode');
  const branch=$('#employee-request-branch'), person=$('#employee-request-person');
  panel.hidden=kind!=='all'||!session.canSubmitForStaff;
  branch.closest('label').hidden=person.closest('label').hidden=true;
  mode.replaceChildren(new Option(L('أنا','Me'),''),new Option(L('موظف آخر','Another employee'),'other'));
  const feedback=$('#employee-request-status');
  const resetFields=()=>{
    for(const name of ['date','end','note','attachment','loanAmount','repaymentInstallments','excuseTime','reason','correctionReason'])requestForm.elements[name].value='';
    const options=requestOptions();
    fillRequestOptions([...options.leaveTypes,...requestChoiceTypes(options.attendanceTypes,options.permissionRequestTypes)],options);
    requestForm.elements.type.prepend(new Option(tr('اختر النوع'),'',true,true));
    requestForm.elements.date.value=session.today;
    updateRequestFields();loadCorrectionTimes();
  };
  let branches=[];
  const fillStaff=()=>{
    const members=branches.find(item=>item.id===branch.value)?.staff??[];
    person.replaceChildren(new Option(L('اختر الموظف','Choose employee'),''),...members.map(item=>new Option(
      employeeLanguage==='ar'?(item.nameAr||item.name||item.nameEn):(item.nameEn||item.name||item.nameAr),item.id)));
    person.closest('label').hidden=!branch.value;
    void person.onchange();
  };
  branch.onchange=fillStaff;
  person.onchange=async()=>{
    const load=++requestApplicantLoad, id=person.value;
    requestApplicantId='';requestApplicantOptions=undefined;requestApplicantPending=true;
    feedback.textContent='';resetFields();
    if(!id)return;
    try{
      const result=await api('request-applicants?staffId='+encodeURIComponent(id));
      if(load!==requestApplicantLoad||!requestDialog.open)return;
      if(!result.ok)throw Error();
      requestApplicantId=id;requestApplicantOptions=result;requestApplicantPending=false;
      resetFields();
    }catch{if(load===requestApplicantLoad&&requestDialog.open)feedback.textContent=L('تعذّر تحميل إعدادات الموظف. أعد اختياره.','Could not load employee settings. Select the employee again.');}
  };
  mode.onchange=async()=>{
    const load=++requestApplicantLoad;
    requestApplicantId='';requestApplicantOptions=undefined;requestApplicantPending=Boolean(mode.value);
    branch.closest('label').hidden=person.closest('label').hidden=true;
    feedback.textContent='';resetFields();
    if(!mode.value)return;
    try{
      const result=await api('request-applicants');
      if(load!==requestApplicantLoad||!requestDialog.open)return;
      if(!result.ok)throw Error();
      branches=result.branches;
      if(!branches.length){feedback.textContent=L('لا توجد فروع متاحة.','No branches available.');return;}
      branch.replaceChildren(...(branches.length>1?[new Option(L('اختر الفرع','Choose branch'),'')]:[]),
        ...branches.map(item=>new Option(item.name,item.id)));
      branch.closest('label').hidden=false;fillStaff();
    }catch{if(load===requestApplicantLoad&&requestDialog.open)feedback.textContent=L('تعذّر تحميل الفروع.','Could not load branches.');}
  };
}
function updateRequestFields() {
  const type = requestForm.elements.type.value;
  const leave = requestForm.dataset.kind === 'leave' || requestOptions().leaveTypes.includes(type);
  const cancellation = type === 'Leave cancellation';
  const permissionSubtype = attendancePermissionSubtype(type);
  const excuse = Boolean(permissionSubtype);
  $('#employee-excuse-time span').textContent = permissionSubtype === 'Late arrival'
    ? L('وقت الحضور المتوقع','Expected arrival time','预计到岗时间')
    : L('وقت الانصراف المطلوب','Requested departure time','申请离岗时间');
  const correction = type === 'Missed punch';
  const loan = type === 'Loan request';
  const shiftChange = type === 'Shift change';
  const locationChange = type === 'Punch location change';
  const cancellableLeave = requestOptions().cancellableLeaves?.find(item=>item.id===requestForm.elements.leaveRequestId.value);
  const noCancellableLeave = cancellation && !requestOptions().cancellableLeaves?.length;
  requestForm.elements.date.max = correction ? session.today : cancellation ? (cancellableLeave?.end??cancellableLeave?.date??'') : '';
  requestForm.elements.date.min = cancellation || locationChange ? session.today : '';
  requestForm.elements.date.disabled = noCancellableLeave;
  requestForm.elements.type.disabled = requestApplicantPending;
  requestForm.querySelector('button[type="submit"]').disabled = requestApplicantPending || noCancellableLeave;
  $('#employee-cancel-leave-empty').hidden = !noCancellableLeave;
  $('#employee-cancel-leave-empty').textContent = L('لا توجد لديك إجازة معتمدة متاحة للإلغاء.', 'You have no approved leave available to cancel.');
  $('#employee-cancel-leave').hidden = !cancellation;
  requestForm.elements.leaveRequestId.disabled = !cancellation;
  requestForm.elements.leaveRequestId.required = cancellation;
  const showsNote = !correction || requestForm.elements.correctionReason.value === 'Other';
  $('#employee-request-note span').textContent = leave ? L('ملاحظات','Notes','备注') : tr(correction ? 'الوصف' : 'السبب');
  requestForm.elements.note.placeholder = leave ? L('اختياري','Optional','选填') : L('اكتب الوصف…','Enter a description…','输入说明…');
  $('#employee-request-date-label').textContent = tr(shiftChange ? 'من' : cancellation ? 'تاريخ العودة للدوام' : leave ? 'بدء' : 'التاريخ');
  $('#employee-request-end-label').textContent = tr(shiftChange ? 'إلى' : 'انتهاء');
  $('#employee-request-dates').classList.toggle('employee-request-date-range', shiftChange);
  requestForm.elements.end.min = requestForm.elements.date.value || session.today;
  for (const [id, name, visible, required] of [
    ['employee-shift-change', 'periodId', shiftChange, shiftChange],
    ['employee-punch-location-change','punchSiteId',locationChange,locationChange],
    ['employee-loan-amount','loanAmount',loan,loan], ['employee-loan-repayment','repaymentInstallments',loan,loan],
    ['employee-request-end', 'end', leave || shiftChange, leave || shiftChange], ['employee-excuse-time', 'excuseTime', excuse, excuse],
    ['employee-excuse-reason', 'reason', excuse, excuse],
    ['employee-attachment', 'attachment', excuse || correction || type === 'Sick leave', false],
    ['employee-correction-reason', 'correctionReason', correction, correction], ['employee-request-note', 'note', showsNote, showsNote && !leave],
  ]) {
    $('#' + id).hidden = !visible;
    requestForm.elements[name].disabled = !visible;
    requestForm.elements[name].required = required;
  }
  updateSecondShift(); updateLeaveSummary(); updateRequestPreview();
}

function updateSecondShift() {
  const first=requestOptions().availablePeriods?.find(p=>p.id===requestForm.elements.periodId.value);
  const select=requestForm.elements.secondPeriodId;
  const visible=requestForm.elements.type.value==='Shift change' && first && periodDurationMinutes(first)<480;
  $('#employee-shift-change-second').hidden=!visible;
  select.disabled=!visible;
  if (!visible) { select.value=''; return; }
  const previous=select.value;
  select.replaceChildren(new Option(tr('اختر الفترة'),''),...(requestOptions().availablePeriods??[]).map(period=>{
    const option=new Option(employeePeriodName(period)+' · '+period.start+' — '+period.end,period.id);
    option.disabled=period.id===first.id || periodsOverlap(first,period);
    return option;
  }));
  if ([...select.options].some(option=>option.value===previous && !option.disabled)) select.value=previous;
}
requestForm.elements.periodId.addEventListener('change',()=>{updateSecondShift();updateRequestPreview();});

function updateLeaveSummary() {
  const { type, date, end } = requestForm.elements;
  const summary = $('#employee-leave-summary');
  const startDay = date.valueAsNumber;
  const endDay = end.valueAsNumber;
  summary.hidden = !requestOptions().leaveTypes.includes(type.value) ||
    !Number.isFinite(startDay) || !Number.isFinite(endDay) || endDay < startDay;
  if (summary.hidden) return;
  const day = 86_400_000;
  const total = new Intl.NumberFormat(employeeLanguage).format((endDay - startDay) / day + 1);
  const returnDate = dateFormatter(employeeLanguage, {
    dateStyle: 'medium', calendar: 'gregory', timeZone: 'UTC',
  }).format(endDay + day);
  const [totalLabel, returnLabel] = summary.children;
  totalLabel.textContent = tr('إجمالي الأيام') + ': ' + total;
  returnLabel.textContent = tr('العودة للدوام بتاريخ') + ' ' + returnDate;
}

function updateRequestPreview(){
  let panel=$('#employee-request-preview');if(!panel){panel=document.createElement('p');panel.id='employee-request-preview';panel.className='ux-request-summary';panel.setAttribute('role','status');requestForm.querySelector('button[type=submit]').before(panel);}
  const values=requestForm.elements,type=values.type.value;panel.hidden=false;
  if(type==='Loan request'){const amount=Number(values.loanAmount.value),count=Number(values.repaymentInstallments.value)||1;const per=Math.round(amount/count*100)/100,last=Math.round((amount-per*(count-1))*100)/100;panel.textContent=amount>0?(L('تقدير السداد: ', 'Repayment estimate: '))+count+' × '+per.toFixed(2)+' SAR'+(last!==per?' ('+(L('الأخيرة ', 'last '))+last.toFixed(2)+')':'')+(L('، بدءًا من أقرب راتب مؤهل بعد الموافقة.', ' starting with the next eligible payroll after approval.')):(L('أدخل المبلغ لمعاينة الأقساط.', 'Enter an amount to preview installments.'));}
  else if(type==='Leave cancellation'){const leave=requestOptions().cancellableLeaves?.find(item=>item.id===values.leaveRequestId.value),returned=values.date.value;const used=leave&&returned?Math.max(0,Math.ceil((Date.parse(returned)-Date.parse(leave.date))/86400000)):0,refund=leave&&returned?Math.max(0,Math.floor((Date.parse(leave.end??leave.date)-Math.max(Date.parse(returned),Date.parse(leave.date)))/86400000)+1):0;panel.textContent=leave?(L('المستخدم حتى العودة: ', 'Used before return: '))+used+(L(' يوم · المتوقع إعادته: ', ' days · estimated refund: '))+refund+(L(' يوم. يتأكد بعد الموافقة.', ' days. Confirmed after approval.')):(L('اختر الإجازة وتاريخ العودة.', 'Choose leave and a return date.'));}
  else if(type==='Shift change'){const periods=[values.periodId.value,values.secondPeriodId.value].map(id=>requestOptions().availablePeriods?.find(p=>p.id===id)).filter(Boolean);panel.textContent=(periods.map(p=>p.name).join(' + ')||(L('اختر الفترة', 'Choose period')))+' · '+dateText(values.date.value)+' → '+dateText(values.end.value)+(L(' (شامل التاريخين، بعد جميع الموافقات)', ' (both dates inclusive, after all approvals)'));}
  else if((type==='Annual leave'||type===futureAnnualLeave))panel.textContent=L('بعد الموافقة، تُخصم أيام الإجازة من الرصيد السنوي. إذا أصبح الرصيد المستحق سالبًا، يغطيه الاستحقاق اليومي تدريجيًا.','After approval, the leave is deducted from your annual balance. Daily accrual gradually repays any negative accrued balance.');
  else panel.hidden=true;
}
requestForm.addEventListener('input',updateRequestPreview);requestForm.addEventListener('change',updateRequestPreview);
let correctionLoad, correctionPeriods = [];
const correctionLimitMessage = 'You have reached the monthly limit for approved punch corrections.';
function correctionPeriodLabel(name, start, end) {
  const clock = employeeClock();
  return name + ' · ' + clock.format(new Date(start)) + ' – ' + clock.format(new Date(end));
}
async function loadCorrectionTimes(focusMissing = false) {
  correctionLoad?.abort();
  const date = requestForm.elements.date.value;
  const correction = requestForm.elements.type.value === 'Missed punch';
  const fieldset = $('#employee-correction-times');
  fieldset.hidden = !correction || !date;
  const cards = $('#employee-correction-periods');
  cards.replaceChildren();
  correctionPeriods = [];
  if (fieldset.hidden) return;
  const controller = new AbortController();
  correctionLoad = controller;
  const feedback = $('#employee-correction-status');
  feedback.textContent = tr('جاري تحميل البصمات…');
  try {
    const prefix = location.pathname.replace(/\/employee\/?$/, '');
    const response = await fetch(prefix + '/api/employee/punches?date=' + encodeURIComponent(date) + (requestApplicantId ? '&staffId=' + encodeURIComponent(requestApplicantId) : ''), { signal: controller.signal });
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (controller.signal.aborted) return;
    const clock = employeeClock();
    correctionPeriods = data.periods?.length ? data.periods : [data];
    const missing = [];
    correctionPeriods.forEach((period, index) => {
      const card = document.createElement('fieldset'), legend = document.createElement('legend');
      card.className = 'employee-correction-period';
      legend.textContent = period.id ? correctionPeriodLabel(employeePeriodName(period), period.start, period.end) : tr('وقت التصحيح المقترح');
      card.append(legend);
      for (const [kind, entry, label, proposed] of [
        ['In', period.arrival, 'وقت الحضور المسجل', 'وقت الحضور المقترح'],
        ['Out', period.departure, 'وقت الانصراف المسجل', 'وقت الانصراف المقترح'],
      ]) {
        const row = document.createElement('div'), caption = document.createElement('label');
        const box = document.createElement('input'), time = document.createElement('input'), recorded = document.createElement('p');
        row.className = 'employee-correction-option';
        box.type = 'checkbox';
        time.type = 'hidden';
        time.name = 'proposed' + kind + index;
        time.disabled = true;
        const pick = document.createElement('button');
        pick.type = 'button';
        pick.className = 'button secondary correction-time';
        pick.hidden = true;
        pick.textContent = tr(proposed);
        pick.setAttribute('aria-label', tr(proposed));
        pick.onclick = () => {
          const dialog = employeeActionDialog(tr(proposed),tr('إغلاق'),'employee-time-picker');
          const fields = document.createElement('div');
          fields.className = 'employee-time-picker-fields';
          const [currentHour=0,currentMinute=0] = time.value ? time.value.split(':').map(Number) : [];
          const wheels = [
            [L('الساعة', 'Hour'),Array.from({length:12},(_,i)=>String(i+1)),(currentHour+11)%12],
            [L('الدقيقة', 'Minute'),Array.from({length:60},(_,i)=>String(i).padStart(2,'0')),currentMinute],
            [L('صباحًا أو مساءً', 'AM or PM'),[L('AM','AM'), L('PM','PM')],Number(currentHour>=12)],
          ].map(([title,values,initial]) => createPickerWheel(fields,title,values,initial));
          const confirm = document.createElement('button');
          confirm.type = 'button';
          confirm.className = 'button primary';
          confirm.textContent = L('اختيار الوقت', 'Select time');
          confirm.onclick = () => {
            const [hour,minute,meridiem] = wheels.map(wheel=>wheel.index());
            time.value = [(hour+1)%12+12*meridiem,minute].map(value=>String(value).padStart(2,'0')).join(':');
            pick.textContent = time.value;
            pick.setAttribute('aria-label',tr(proposed)+' '+time.value);
            pick.removeAttribute('aria-invalid');
            dialog.close();
          };
          dialog.append(fields,confirm);
          dialog.addEventListener('close',()=>pick.focus(),{once:true});
          dialog.showModal();
          wheels.forEach(wheel=>wheel.initialize());
        };
        const toggle = () => {
          pick.hidden = time.disabled = !box.checked;
          if (box.checked) pick.focus();
        };
        box.addEventListener('change', toggle);
        caption.append(box, tr(label));
        const inProgress = kind === 'Out' && period.inProgress;
        recorded.textContent = entry ? clock.format(new Date(entry.time)) : tr(inProgress ? 'لم ينتهِ الدوام بعد' : 'لا توجد بصمة مسجلة');
        if (!entry && !inProgress) missing.push(() => { box.checked = true; toggle(); });
        row.append(caption, recorded, time, pick);
        card.append(row);
      }
      cards.append(card);
    });
    if (focusMissing === true && missing.length === 1 && !data.correctionLimitReached) missing[0]();
    feedback.textContent = data.correctionLimitReached ? tr(ar[correctionLimitMessage]) : '';
  } catch {
    if (!controller.signal.aborted) feedback.textContent = tr('تعذّر تحميل بصمات اليوم.');
  }
}

function openRequest(kind, selectedDate) {
  requestForm.reset();
  resetRequestApplicant(kind);
  requestForm.dataset.kind = kind;
  $('#employee-request-status').textContent = '';
  const available = [...requestOptions().leaveTypes, ...requestChoiceTypes(requestOptions().attendanceTypes,requestOptions().permissionRequestTypes)];
  const types = kind === 'all' ? available : kind === 'leave' ? requestOptions().leaveTypes : [kind].filter(type=>available.includes(type));
  if(!types.length && (kind!=='all'||!session.canSubmitForStaff))return;
  fillRequestOptions(types,requestOptions());
  requestForm.elements.reason.replaceChildren(new Option(tr('اختر فئة السبب'), ''), ...session.excuseReasons.map(value => new Option(tr(ar[value] ?? value), value)));
  requestForm.elements.correctionReason.replaceChildren(new Option(tr('اختر السبب'), ''),
    ...session.correctionReasons.map(value => new Option(tr(ar[value] ?? value), value)));
  requestForm.elements.date.value = kind === 'Missed punch' ? selectedDate ?? '' :
    kind === 'Leave cancellation' ? '' : session.today;
  requestForm.elements.end.min = session.today;
  $('#employee-request-type').hidden = kind !== 'all' && kind !== 'leave';
  $('#employee-request-type span').textContent = tr(kind === 'leave' ? 'نوع الإجازة' : 'نوع الطلب');
  if (kind === 'leave' || kind === 'all') requestForm.elements.type.prepend(new Option(tr('اختر النوع'), '', true, true));
  requestTitle.textContent = employeeRequestLabel(kind);
  updateRequestFields();
  loadCorrectionTimes(kind === 'Missed punch' && Boolean(selectedDate));
  requestDialog.showModal();
}

$('#employee-home-tabs').addEventListener('click', event => {
  const home = event.target.closest('[data-employee-home]');
  if (!home || !session?.ok || !session.canReviewTeam) return;
  showHomeTab(home.dataset.employeeHome);
});

dashboard.addEventListener('click', event => {
  if(event.target.closest('[data-staff-tasks],[data-manager-more=tasks]')){openWorkspaceTasks();return;}
  if(event.target.closest('[data-staff-followup]')&&session?.canUseFollowUp){void showEmployeeFollowUp(api,employeeLanguage);return;}
  const more = event.target.closest('[data-manager-more]');
  if(more?.dataset.managerMore==='boards'){openTeamBoard();return;}
  if (more && managerPreview()) {
    switch(more.dataset.managerMore) {
      case 'settings': showEmployeeView('profile'); break;
      case 'documents': if(session.canViewDocuments || session.canManageDocuments) $('#employee-document-wallet').click(); break;
      case 'followup': if(session.canUseFollowUp) void showEmployeeFollowUp(api,employeeLanguage); break;
    }
    return;
  }
  const profileTab = event.target.closest('[data-profile-tab]');
  if (profileTab) { employeeProfileTab = profileTab.dataset.profileTab;history.replaceState({...history.state,employeeView,profileTab:employeeProfileTab},''); filterEmployeeProfile(); return; }
  const leaveTab = event.target.closest('[data-employee-leave-tab]');
  if (leaveTab) { employeeLeaveTab = leaveTab.dataset.employeeLeaveTab;history.replaceState({...history.state,employeeView,leaveTab:employeeLeaveTab},''); renderEmployeeLeaveProfile(); return; }
  const page = event.target.closest('[data-employee-page]');
  if (page) {
    const target = page.dataset.employeePage;
    if (page.closest('#employee-bottom-nav') && target === (managerPreview() ? 'more' : 'profile')) {
      openEmployeeMenu(target);
    } else if (page.getAttribute('aria-label')===tr('رجوع') && history.state?.previousView===target) {
      history.back();
    } else {
      showEmployeeView(target);
    }
  }
  const button = event.target.closest('[data-quick-request]');
  if (button && session?.ok) {
    openRequest(button.dataset.quickRequest, button.dataset.correctionDate);
    if (button.dataset.quickRequest === 'all') void refreshVisibleSession();
  }
  const close = event.target.closest('[data-employee-close]');
  if (close) close.closest('dialog').close();
});
requestForm.elements.type.addEventListener('change', () => {
  requestForm.elements.excuseTime.value = '';
  updateRequestFields();
  loadCorrectionTimes();
});
requestForm.elements.correctionReason.addEventListener('change', updateRequestFields);
requestForm.elements.leaveRequestId.addEventListener('change',()=>{
  const leave=requestOptions().cancellableLeaves?.find(item=>item.id===requestForm.elements.leaveRequestId.value);
  const selected=requestForm.elements.date.value;
  if(selected&&(selected<session.today||selected>(leave?.end??leave?.date??'')))requestForm.elements.date.value='';
  updateRequestFields();
});
requestForm.elements.date.addEventListener('input', () => {
  requestForm.elements.end.min = requestForm.elements.date.value;
  updateLeaveSummary();
});
requestForm.elements.date.addEventListener('change', loadCorrectionTimes);
requestForm.elements.end.addEventListener('input', updateLeaveSummary);
let nativePushRegistration = createPushRegistration();
let nativePushStaff;
function clearNativePushRegistration() {
  nativePushRegistration.cancel();
  nativePushRegistration = createPushRegistration();
  nativePushStaff = undefined;
}
const seenAttendanceReminders = new Set();
function showAttendanceReminders(latest) {
  for (const reminder of latest.attendanceReminders ?? []) {
    if (!seenAttendanceReminders.has(reminder.id) && Date.now() + (latest.clockOffset ?? 0) - reminder.createdAt < 120000) {
      employeeToast(L(reminder.bodyAr, reminder.bodyEn));
    }
    seenAttendanceReminders.add(reminder.id);
  }
}
function registerNativePush(requestPermission = false) {
  if (!window.dawamkomRequestNativePush || !session?.ok) return;
  const staffId = session.staffId;
  if (nativePushStaff !== staffId) {
    clearNativePushRegistration();
    nativePushStaff = staffId;
  }
  return nativePushRegistration.register(async signal => {
    const current = () => !signal.aborted && session?.staffId === staffId;
    try {
      const result = await window.dawamkomRequestNativePush(requestPermission);
      if (!current()) return;
      if (!result?.token) {
        if (requestPermission) employeeToast(tr(result?.error ? 'تعذّر تفعيل الإشعارات.' : 'لم يتم السماح بالإشعارات.'), 'error');
        return;
      }
      const saved = await api('native-push-token', {token: result.token, language: employeeLanguage}, signal);
      if (!current()) return;
      if (saved.ok) {
        $('#employee-reminder-optin').hidden = true;
        if (requestPermission) employeeToast(tr('تم تفعيل إشعارات الدوام.'));
        return result.token;
      }
    } catch {
      if (!current()) return;
    }
    if (requestPermission) employeeToast(tr('تعذّر تفعيل الإشعارات.'), 'error');
  });
}
window.addEventListener('dawamkom-native-ready', () => {
  if (session?.ok) { $('#employee-reminder-optin').hidden = Boolean(nativePushRegistration.token); void registerNativePush(); void refreshVisibleSession(); }
});
$('#employee-enable-reminders').onclick = () => run($('#employee-enable-reminders'), () => registerNativePush(true));
const supportsPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
function notificationReadStore(latest){
 const key='dawamkom-notification-read:'+location.pathname+':'+latest.email;
 let ids=[];try{ids=JSON.parse(localStorage.getItem(key)||'[]');}catch{}
 const read=new Set(Array.isArray(ids)?ids:[]);
 return {read,save(){try{localStorage.setItem(key,JSON.stringify([...read].slice(-250)));}catch{}}};
}
function openFollowUpCommentNotice(notice, onRead) {
 const dialog=employeeActionDialog(notice.name,L('إغلاق','Close'),'employee-task-dialog');
 enableCommentDismiss(dialog);
 dialog.showModal();
 void showEmployeeFollowUpThread({dialog,api,language:employeeLanguage,itemId:notice.itemId,focusComment:notice.commentId,onRead});
 return dialog;
}
function employeeNotices(latest) {
 const items=[];
 for(const notice of latest.ticketNotices??[])items.push({
  id:'ticket:'+notice.id+':'+notice.key,action:true,
  title:notice.closure?L('طلب إقفال','Closure requested'):L('تمت الإشارة إليك في تذكرة','You were mentioned in a ticket'),
  body:notice.name,date:notice.at,open:()=>showEmployeeFollowUp(api,employeeLanguage,notice.id),
 });
 for(const notice of latest.recruitmentRejections??[])items.push({
  id:notice.id,action:true,title:notice.overdue?L('تأخرت رسالة استبعاد مرشح','Candidate rejection message overdue'):L('رسالة استبعاد تحتاج الإرسال','Send candidate rejection message'),
  body:notice.name??'',date:notice.dueAt,
  open:notice.campaignId?()=>{
   const prefix=location.pathname.replace(/\/employee\/?$/,'');
   location.assign(prefix+'/#recruitment?'+new URLSearchParams({campaign:notice.campaignId,candidate:notice.candidateId}));
  }:undefined,
 });
 for(const notice of latest.recruitmentVisitResponses??[])items.push({
  id:notice.id,action:true,title:notice.overdue?L('تأخر الرد على المرشح','Candidate response overdue'):L('تذكير بالرد على المرشح','Reply to candidate'),
  body:notice.name??'',date:notice.dueAt,
  open:()=>{
   const prefix=location.pathname.replace(/\/employee\/?$/,'');
   location.assign(prefix+'/#recruitment?'+new URLSearchParams({campaign:notice.campaignId,candidate:notice.candidateId}));
  },
 });
 for(const notice of latest.ticketWorkflowNotices??[])items.push({id:'ticket-workflow:'+notice.itemId+':'+notice.id,action:notice.type!=='reminder',title:ticketNoticeLabel(notice,L),body:notice.name,date:notice.at,ticketWorkflowId:notice.itemId});
 for(const comment of latest.followUpCommentAlerts??[])items.push({
  id:'task-comment:'+comment.itemId+':'+comment.commentId,action:false,
  title:comment.mentioned?L('ذُكرت في دردشة مهمة','You were mentioned in a task chat'):L('تعليق جديد على مهمة','New task comment'),body:comment.name,
  date:comment.at,markAfterLoad:!comment.workspaceTask,open:comment.workspaceTask?()=>openWorkspaceTasks(comment.itemId):onRead=>openFollowUpCommentNotice(comment,onRead),
 });
 for(const board of latest.teamBoardInvites??[])items.push({id:'team-board:'+board.id+':'+(board.noticeId||board.at),action:true,title:L('إشارة إليك في لوحة','Board mention'),body:board.name,date:board.at,boardId:board.id});
 for(const task of latest.assignedTasks??[]){if(task.status==='completed')continue;items.push({id:'task:'+task.id+':'+(task.workspaceTask?task.stage:task.version),action:task.status==='new',title:task.deliveryPending?L('بانتظار اعتماد التسليم','Awaiting delivery approval'):L('مهمة مسندة إليك','Assigned task'),body:task.name,date:task.assignedAt||task.dueOn||task.expiresOn,...(task.workspaceTask?{open:()=>openWorkspaceTasks(task.id)}:{task})});}
 for(const r of pendingTeamRequests(latest.teamRequests??[]))items.push({id:r.browser?'browser:'+r.id+':'+r.approvalIndex:'approval:'+r.id,action:true,title:r.browser?L('طلب تغيير متصفح','Browser change request'):L('طلب يحتاج موافقتك','Request awaiting your approval'),body:r.employee+' · '+employeeRequestLabel(r.type, r.excuseType),employee:r.employee,requestType:r.browser?null:employeeRequestLabel(r.type, r.excuseType),date:r.submittedAt||r.submittedOn,open:()=>openTeamApproval(r)});
 for(const alert of latest.documentAlerts??[])items.push({id:'document:'+alert.id+':'+alert.name+':'+alert.expiresOn,documentAlert:true,action:true,title:L('مستند يحتاج انتباهك','Document needs attention'),body:alert.name,date:alert.expiresOn});
 for(const r of latest.ownRequests??[])items.push({id:'request:'+r.id+':'+r.status,action:false,title:employeeRequestLabel(r.type, r.excuseType),body:tr(ar[r.status]??r.status),date:r.decidedAt||r.submittedAt||r.submittedOn||r.date,open:()=>openRequestDetails(r)});
 for(const r of latest.attendanceReminders??[])items.push({id:'reminder:'+r.id+':'+r.bodyAr,action:false,title:L('تذكير الدوام','Attendance reminder'),body:L(r.bodyAr,r.bodyEn),date:r.createdAt,expiresAt:r.expiresAt});
 return items.filter(i=>!i.expiresAt||i.expiresAt>Date.now());
}
function openTeamBoard(id) {
 const prefix=location.pathname.replace(/\/employee\/?$/, '');
 const url=prefix+'/team-boards?audience=employee'+(id?'&board='+encodeURIComponent(id):'');
 if(window.ReactNativeWebView)location.assign(url);
 else window.open(url,'_blank','noopener');
}
function workspaceTasksUrl(id) {
 const prefix=location.pathname.replace(/\/employee\/?$/, '');
 const query=new URLSearchParams({audience:'employee',space:'tasks'});
 if(id)query.set('taskId',id);
 return prefix+'/team-boards?'+query;
}
function openWorkspaceTasks(id) {
 location.assign(workspaceTasksUrl(id));
}
function updateEmployeeBell(latest=session){
 const count=$('#employee-device-count');
 const read=latest?.ok?notificationReadStore(latest).read:new Set();
 const unread=latest?.ok?employeeNotices(latest).filter(i=>!read.has(i.id)):[];
 const total=unread.length;
 count.hidden=!total;count.textContent=total;
 const documents=unread.filter(item=>item.documentAlert).length;
 const card=$('#manager-document-attention-card');
 card.hidden=!documents;
 card.querySelector('bdi').textContent=documents;
 $('#manager-document-attention-empty').hidden=Boolean(documents);
 $('#employee-messages').setAttribute('aria-label',tr('التنبيهات')+(total?' ('+total+')':''));
}
$('#manager-document-attention-card').onclick = $('#manager-documents-view-all').onclick = () => openEmployeeNotices(true);
$('#employee-messages').onclick = () => run($('#employee-messages'), () => openEmployeeNotices());
async function openEmployeeNotices(documentsOnly = false) {
 const latest=documentsOnly ? session : await api('session');
 if(!latest?.ok){await show();return;}
 if(!documentsOnly)session=latest;
 const list=$('#employee-message-list'),store=notificationReadStore(latest);
 let expiryTimer;messagesDialog.addEventListener('close',()=>clearTimeout(expiryTimer),{once:true});
 let filter='focus';const toolbar=$('#employee-notification-toolbar');
 $('#employee-messages-title').textContent=documentsOnly ? L('مستندات تحتاج متابعة','Documents need attention') : L('التنبيهات','Notifications');
 toolbar.hidden=documentsOnly;
 const draw=()=>{
  clearTimeout(expiryTimer);const active=employeeNotices(session).filter(item=>!documentsOnly||item.documentAlert);
  const nextExpiry=Math.min(...active.filter(i=>i.expiresAt).map(i=>i.expiresAt));if(Number.isFinite(nextExpiry))expiryTimer=setTimeout(()=>{if(messagesDialog.open)draw();},Math.min(2147483647,Math.max(1,nextExpiry-Date.now())));
  const unread=active.filter(i=>!store.read.has(i.id)).length;
  updateEmployeeBell();
  toolbar.innerHTML='<div class="employee-notification-filters"><button type="button" data-notice-filter="focus" aria-pressed="'+(filter==='focus')+'">'+L('الجديدة','New')+' · '+unread+'</button><button type="button" data-notice-filter="all" aria-pressed="'+(filter==='all')+'">'+L('الكل','All')+'</button></div><button type="button" class="button secondary compact employee-notification-read">'+L('تعليم الكل كمقروء','Mark all as read')+'</button>';
  toolbar.querySelectorAll('[data-notice-filter]').forEach(button=>button.onclick=()=>{filter=button.dataset.noticeFilter;draw();});
  toolbar.querySelector('.employee-notification-read').onclick=()=>{active.forEach(i=>store.read.add(i.id));store.save();draw();};list.replaceChildren();
  const visible=active.filter(i=>documentsOnly||filter==='all'||!store.read.has(i.id)).sort((a,b)=>(new Date(b.date??0).getTime()||0)-(new Date(a.date??0).getTime()||0));
  if(!visible.length){const empty=document.createElement('p');empty.className='employee-empty-state';empty.textContent=documentsOnly ? L('لا توجد مستندات تحتاج متابعة.','No documents need attention.') : L('لا توجد تنبيهات هنا.','No notifications here.');list.append(empty);}
  for(const item of visible){const card=document.createElement('button');card.type='button';card.className='employee-notification-card'+(store.read.has(item.id)?' is-read':' is-unread');
   const compact=managerPreview();
   const title=compact ? item.requestType || item.title : item.title;
   const description=compact && item.requestType ? item.employee : item.body;
   const dateLabel=notificationDateText(item.date);
   card.innerHTML=(compact?'<span class="manager-notice-avatar" aria-hidden="true">'+esc(Array.from(String(item.employee||title).trim())[0]||'•')+'</span>':'')+
    '<span class="notice-copy"><strong>'+esc(title)+'</strong><small>'+esc(description||'')+
    (compact && dateLabel?' · <bdi>'+esc(dateLabel)+'</bdi>':'')+'</small>'+
    (!compact && dateLabel?'<time>'+esc(dateLabel)+'</time>':'')+'</span>'+(compact?'':'<span aria-hidden="true">‹</span>');
   card.onclick=()=>{
    const markRead=()=>{store.read.add(item.id);store.save();updateEmployeeBell();};
    if(!item.markAfterLoad)markRead();
    if(item.boardId){openTeamBoard(item.boardId);draw();return;}
    const detail=item.open?.(markRead)??employeeActionDialog(item.title,L('إغلاق','Close'),'employee-notice-detail');
    if(!item.open){
     const description=document.createElement('p');description.textContent=item.body;detail.append(description);
     if(item.date){const date=document.createElement('p');date.textContent=dateText(item.date);detail.append(date);}
     if(item.ticketWorkflowId){dialog.close();void showEmployeeFollowUp(api,employeeLanguage,item.ticketWorkflowId);return;}
     if(item.task&&session.canManageFollowUp){
      const actions=document.createElement('div');actions.className='employee-task-actions';
      if(item.task.status==='new')actions.append(receiveTaskButton(item.task,()=>detail.close()));
      actions.append(manageTaskButton(item.task));detail.append(actions);
     }
     detail.showModal();
    }
    detail.addEventListener('close',()=>{
     if(!messagesDialog.open)return;
     draw();
     (list.querySelector('.employee-notification-card')??toolbar.querySelector('[aria-pressed="true"]'))?.focus();
    },{once:true});
   };
   const row=document.createElement('div');row.className='employee-notice-row';row.append(card);
   if(!store.read.has(item.id)){
    const mark=document.createElement('button');mark.type='button';
    mark.className='button secondary compact employee-notification-read';
    mark.textContent=L('تعليم كمقروء','Mark as read');
    mark.setAttribute('aria-label',mark.textContent+' · '+item.title);
    mark.onclick=()=>{
     store.read.add(item.id);store.save();draw();
     (list.querySelector('.employee-notification-read')??toolbar.querySelector('[aria-pressed="true"]'))?.focus();
    };
    row.append(mark);
   }
   list.append(row);
  }
 };draw();messagesDialog.showModal();
}
window.setInterval(updateTime, 1000);

function renderDeviceRequests(requests) {
  updateEmployeeBell();
  $('#employee-device-inbox').hidden = !requests.length && !$('#employee-device-status').textContent;
  deviceList.replaceChildren();
  for (const request of requests) {
    const row = document.createElement('div');
    row.className = 'actions';
    const name = document.createElement('strong');
    name.textContent = request.name;
    row.append(name);
    for (const [decision, label] of [['approve', 'موافقة'], ['reject', 'رفض']]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button secondary compact';
      button.textContent = tr(label);
      button.onclick = () => run(button, async () => {
        const result = await api('device-approval', { staffId: request.staffId, requestId: request.requestId, decision });
        $('#employee-device-status').textContent = result.ok ? tr(result.forwarded?'تم تحويل الطلب لمسؤول الموافقة التالي.':'تم حفظ القرار.') : result.error;
        await show();
      });
      row.append(button);
    }
    deviceList.append(row);
  }
}
let token = new URLSearchParams(location.hash.slice(1)).get('activate');
let invitationLoad = 0;
window.addEventListener('hashchange', () => {
  const nextToken = new URLSearchParams(location.hash.slice(1)).get('activate');
  if (nextToken === token) return;
  token = nextToken;
  form.reset();
  status.textContent = '';
  void show();
});
let session;
const documentNotices=documentAlertPresenter(()=>employeeLanguage);
let punchInFlight = false;

async function api(action, body, timeoutOrSignal) {
  const write = body && !['login', 'logout', 'activate', 'punch', 'punch-area', 'punch-attempts', 'native-push-token', 'notification-language'].includes(action);
  // Quietly retried writes get a fresh time limit for every attempt.
  const perAttempt = write && typeof timeoutOrSignal === 'number' ? timeoutOrSignal : undefined;
  const signal = perAttempt ? undefined : typeof timeoutOrSignal === 'number' ? AbortSignal.timeout(timeoutOrSignal) : timeoutOrSignal;
  const response = await (write ? sendWithRetry : fetch)(location.pathname.replace(/\/employee\/?$/, '') + '/api/employee/' + action, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    ...(action === 'punch' && body.punchId ? {keepalive:true} : {}),
    ...(signal ? {signal} : {}),
  } : { cache: 'no-store', headers:{'X-Dawamkom-Request-Sites':'1', ...(window.dawamkomOfflineAttendance ? {'X-Dawamkom-Offline-Attendance':'1'} : {})}, signal: AbortSignal.timeout(15000) },
  ...(write ? [{timeout: perAttempt}] : []));
  if (action === 'session' && !response.ok) {
    if (response.status !== 401) throw new Error('Session temporarily unavailable');
    const data = await response.json().catch(() => null);
    return { ok: false, pending: data?.pending === true, httpStatus: 401 };
  }
  return { ok: response.ok, ...await response.json(), httpStatus: response.status };
}
let visibleSessionRefresh = 0;
async function refreshVisibleSession(afterPunch = false) {
  const current = session;
  if (!current?.ok || dashboard.hidden || (!afterPunch && (document.hidden || punchInFlight))) return;
  const refreshId = ++visibleSessionRefresh;
  try {
    const latest = await api('session');
    if (refreshId !== visibleSessionRefresh || current !== session || dashboard.hidden) return;
    if (latest.httpStatus === 401) {
      session = null;
      dashboard.hidden = true;
      correctionOutbox.bind(null);
      clearNativePushRegistration();
      seenAttendanceReminders.clear();
      documentNotices.update([], null);
      publishOfflineAttendance(null);
      try { localStorage.removeItem('dawamkom-remembered-workspace'); } catch {}
      location.replace('/?signed-out=1');
      return;
    }
    if (!latest.ok) return;
    publishOfflineAttendance(latest);
    const changed = JSON.stringify([current.homeRequests, current.ownRequests]) !== JSON.stringify([latest.homeRequests, latest.ownRequests]);
    const tasksChanged=JSON.stringify([current.assignedTasks,current.followUpCommentAlerts,current.ticketWorkflowNotices,current.teamBoardInvites])!==JSON.stringify([latest.assignedTasks,latest.followUpCommentAlerts,latest.ticketWorkflowNotices,latest.teamBoardInvites]);
    current.followUpCommentAlerts=latest.followUpCommentAlerts;
    current.recruitmentRejections=latest.recruitmentRejections;
    current.recruitmentVisitResponses=latest.recruitmentVisitResponses;
    current.ticketWorkflowNotices=latest.ticketWorkflowNotices;current.canUseFollowUp=latest.canUseFollowUp;
    const documentsChanged=JSON.stringify(current.documentAlerts)!==JSON.stringify(latest.documentAlerts);
    current.documentAlerts=latest.documentAlerts;documentNotices.update(latest.documentAlerts,location.pathname+'|'+current.email);
    const teamChanged = JSON.stringify([current.canReviewTeam, current.teamRequests, current.deviceRequests,current.teamSummary,current.teamRequestHistory]) !==
      JSON.stringify([latest.canReviewTeam, latest.teamRequests, latest.deviceRequests,latest.teamSummary,latest.teamRequestHistory]);
    const formatChanged = current.timeFormat !== latest.timeFormat;
    const leaveChanged = current.today !== latest.today || JSON.stringify(current.leaveBalance) !== JSON.stringify(latest.leaveBalance);
    const scheduleChanged = formatChanged || JSON.stringify(current.scheduledPeriods) !== JSON.stringify(latest.scheduledPeriods);
    Object.assign(current, { homeRequests: latest.homeRequests, ownRequests: latest.ownRequests,
      today: latest.today, leaveBalance: latest.leaveBalance,
      scheduledPeriods: latest.scheduledPeriods, punchFromAnywhere: latest.punchFromAnywhere, timeFormat: latest.timeFormat,
      hasLocations: latest.hasLocations, punchLocationRules: latest.punchLocationRules,
      offlinePunchPolicy: latest.offlinePunchPolicy, encouragement: latest.encouragement,
      nextPunch: latest.nextPunch, punchWindows: latest.punchWindows, openShiftStart: latest.openShiftStart,
      lastFlexiblePunch: latest.lastFlexiblePunch,
      flexibleDay: latest.flexibleDay,
      flexibleRequiredMinutes: latest.flexibleRequiredMinutes,
      leaveTypes: latest.leaveTypes, attendanceTypes: latest.attendanceTypes, permissionRequestTypes:latest.permissionRequestTypes, availablePunchSites:latest.availablePunchSites,
      canReviewTeam: latest.canReviewTeam, canViewDocuments: latest.canViewDocuments, canManageDocuments: latest.canManageDocuments, teamRequests: latest.teamRequests, deviceRequests: latest.deviceRequests, teamRequestHistory:latest.teamRequestHistory,
      clockOffset: Number.isFinite(latest.serverNow) ? latest.serverNow - Date.now() : 0,
      shiftStartsAt: latest.shiftStartsAt, shiftEndsAt: latest.shiftEndsAt, arrivalOpensAt:latest.arrivalOpensAt,
      arrivalClosesAt:latest.arrivalClosesAt, departureClosesAt:latest.departureClosesAt,
      attendanceWork:latest.attendanceWork, checkoutMissing:latest.checkoutMissing, hasApprovedLateArrival:latest.hasApprovedLateArrival,
      todayPunchTimes: latest.todayPunchTimes, punchedInAt: latest.punchedInAt, punchedOutToday: latest.punchedOutToday });
    current.attendanceReminders = latest.attendanceReminders;
    current.teamSummary=latest.teamSummary;current.ownRequestsTruncated=latest.ownRequestsTruncated;current.canManageFollowUp=latest.canManageFollowUp;current.assignedTasks=latest.assignedTasks;current.teamBoardInvites=latest.teamBoardInvites;current.canManageCompany=latest.canManageCompany;renderAssignedTasks(current);
    showAttendanceReminders(current);
    renderEmployeeGreeting();
    $('#employee-location-note').hidden = current.hasLocations;
    punch.disabled = punchInFlight;
    current.canSubmitForStaff=latest.canSubmitForStaff;
    applyRequestAvailability();
    if (requestDialog.open && requestForm.dataset.kind === 'all' && !requestApplicantId && !requestApplicantPending) {
      const select = requestForm.elements.type;
      const available = [...current.leaveTypes, ...requestChoiceTypes(current.attendanceTypes,current.permissionRequestTypes)];
      const displayed = [...select.options].map(option => option.value).filter(Boolean);
      if (JSON.stringify(available) !== JSON.stringify(displayed)) {
        const selected = select.value;
        select.replaceChildren(new Option(tr('اختر النوع'), ''), ...available.map(type => new Option(employeeRequestLabel(type), type)));
        select.value = available.includes(selected) ? selected : '';
        if (select.value !== selected) updateRequestFields();
      }
    }
    if (changed) renderEmployeeRequests();
    if(leaveChanged){renderPersonalProfile();if(employeeView==='profile-leaves')renderEmployeeLeaveProfile();}
    if (scheduleChanged) renderScheduledPeriods();
    if (employeeView === 'attendance' && selectedAttendanceScope === 'team') void reloadTeamAttendance?.(teamChanged);
    void reloadTeamAttendanceDialog?.(teamChanged);
    if (teamChanged||tasksChanged||documentsChanged) {
      showHomeTab(homeTab);
      renderTeamHome();
      renderTeamRequestPage();
      renderDeviceRequests(current.deviceRequests ?? []);
    }
    updateEmployeeBell(current);
    updateTime();
    if (employeeView === 'attendance' && selectedAttendanceScope === 'own' &&
      (afterPunch || attendanceCalendar?.days.some(day=>day.working || day.date===latest.today))) void loadAttendanceCalendar(0,true);
  } catch {
    // Keep the current display during a transient connection failure.
  }
}
window.setInterval(refreshVisibleSession, 30_000);
async function show(forceLogin = false) {
  const load = ++invitationLoad;
  document.documentElement.classList.add('employee-loading');
  try {
  form.hidden = true;
  status.textContent = tr('جارٍ فتح حسابك…');
  dashboard.hidden = true;
  const invitation = $('#employee-invitation');
  invitation.hidden = true;
  $('#invitation-email').textContent = '';
  $('#invitation-company').textContent = '';
  $('#employee-title').textContent = tr(token ? 'تفعيل حساب دوامكم' : 'حساب الموظف');
  if (token !== null) {
    const activeToken = token;
    const details = await api('invitation', { token: activeToken });
    if (load !== invitationLoad || token !== activeToken) return;
    if (!details.ok) {
      status.textContent = details.error;
      return;
    }
    $('#invitation-email').textContent = details.email;
    $('#invitation-company').textContent = details.company;
    invitation.hidden = false;
  }
  const activating = token !== null;
  const recoveryLink=$('#employee-forgot');
  const recoveryCompany=location.pathname.match(/^\/company\/([a-f0-9-]{36})\/employee/)?.[1];
  recoveryLink.hidden=activating;
  recoveryLink.href='/forgot-password'+(recoveryCompany?'?company='+recoveryCompany+'&kind=employee':'');
  try { session = activating || forceLogin === true ? null : await api('session'); }
  catch (error) {
    if (window.dawamkomOfflineAttendance) window.ReactNativeWebView.postMessage(JSON.stringify({type:'offline-attendance-unreachable'}));
    throw error;
  }
  if(!session?.ok)documentNotices.update([],null);
  if (load !== invitationLoad) return;
  correctionOutbox.bind(session?.ok ? session.staffId : null);
  if(session?.ok) syncPunchData();
  publishOfflineAttendance(session);
  if (!activating && !session?.ok && !session?.pending) {
    try { localStorage.removeItem('dawamkom-remembered-workspace'); } catch {}
    location.replace('/?signed-out=1');
    return;
  }
  if (session?.canManageCompany && !isMobileDevice() && !mobilePreviewMode && !openFollowUpFromTasks) {
    location.replace(location.pathname.replace(/\/employee\/?$/, '/#home'));
    return;
  }
  $('#employee-title').hidden = Boolean(session?.ok);
  $('#employee-messages').hidden = !session?.ok;
  $('#employee-home-tabs').hidden = employeeView !== 'home' || !session?.ok || !session.canReviewTeam;
  refresh.hidden = !session?.pending;
  if (session?.ok) {
    session.clockOffset = Number.isFinite(session.serverNow) ? session.serverNow - Date.now() : 0;
    if (!session.notificationLanguage && employeeLanguage !== 'ar')
      void api('notification-language',{language:'en',onlyIfUnset:true}).catch(()=>{});
    showAttendanceReminders(session);
    $('#employee-reminder-optin').hidden = !window.dawamkomRequestNativePush || Boolean(nativePushRegistration.token);
    void registerNativePush();
    session.clockOffset = Number.isFinite(session.serverNow) ? session.serverNow - Date.now() : 0;
    status.textContent = '';
    dashboard.hidden = false;
    renderEmployeeGreeting();
    renderDeviceRequests(session.deviceRequests ?? []);
    $('#employee-location-note').hidden = session.hasLocations;
    punch.disabled = punchInFlight;
    applyRequestAvailability();
    renderScheduledPeriods();
    updateTime();
    renderEmployeeDetails();
    showHomeTab(homeTab);
    renderTeamHome();
    showEmployeeView(employeeView);
    if(openFollowUpFromTasks){
      openFollowUpFromTasks=false;
      void showEmployeeFollowUp(api,employeeLanguage,followUpTicket,{onClose:()=>location.replace(workspaceTasksUrl())});
    }
    return;
  }
  status.textContent = session?.pending ? L('تم إرسال طلب تغيير الجهاز، وهو بانتظار الموافقة.', 'Your device change request has been sent and is awaiting approval.') : '';
  $('#employee-email').hidden = activating;
  $('#employee-password-rules').hidden = !activating;
  if (activating) form.elements.password.setAttribute('aria-describedby', 'employee-password-rules');
  else form.elements.password.removeAttribute('aria-describedby');
  $('#employee-confirm').hidden = !activating;
  form.elements.email.required = !activating;
  form.elements.confirmation.required = activating;
  form.elements.password.autocomplete = activating ? 'new-password' : 'current-password';
  form.elements.password.minLength = activating ? 10 : 0;
  $('#employee-submit').textContent = tr(activating ? 'تفعيل الحساب' : 'تسجيل الدخول');
  change.hidden = true;
  form.hidden = Boolean(session?.pending);
  } finally {
    if (load === invitationLoad) document.documentElement.classList.remove('employee-loading');
  }
}
async function authenticate(requestChange = false) {
  if (!form.reportValidity()) return;
  const credentials = Object.fromEntries(new FormData(form));
  const result = await api(token ? 'activate' : 'login', { ...credentials, token, requestChange });
  if (result.changeRequired) {
    status.textContent = tr('هذا المتصفح غير معتمد. قدّم طلب تغيير الجوال.');
    change.hidden = false;
  } else if (!result.ok) {
    status.textContent = result.error;
  } else {
    const activated = token !== null;
    if (result.approved && /^\/company\/[a-f0-9-]{36}\/employee$/.test(location.pathname)) {
      try {
        localStorage.setItem('dawamkom-remembered-workspace', location.pathname);
      } catch {}
    }
    const activatedEmail = $('#invitation-email').textContent;
    if (activated) history.replaceState(null, '', location.pathname + location.search);
    token = null;
    form.reset();
    if (activated) form.elements.email.value = activatedEmail;
    await show(activated);
  }
}
async function run(control, action, feedback = status) {
  const finishControl = beginSaveControl(control);
  if (!finishControl) return;
  try { await action(); }
  catch { feedback.textContent = tr('تعذّر إكمال الإجراء. حاول مرة أخرى.');if(!$('#employee-retry')){const retry=document.createElement('button');retry.id='employee-retry';retry.type='button';retry.className='button secondary';retry.textContent=L('إعادة المحاولة', 'Retry');retry.onclick=()=>{retry.remove();run(control,action,feedback);};feedback.after(retry);} }
  finally { finishControl(); }
}
form.onsubmit = event => {
  event.preventDefault();
  run($('#employee-submit'), () => authenticate());
};
change.onclick = () => run(change, () => authenticate(true));
refresh.onclick = () => run(refresh, show);
const logout = $('#employee-logout');
logout.onclick = () => run(logout, async () => {
  const push = nativePushRegistration;
  const registeredToken = push.stop();
  try {
    const registration = supportsPush ? await navigator.serviceWorker.getRegistration().catch(() => null) : null;
    const subscription = await registration?.pushManager.getSubscription().catch(() => null);
    const result = await api('logout', { pushEndpoint: subscription?.endpoint, nativePushToken: await registeredToken });
    if (!result.ok) throw new Error(result.error);
  } catch (error) {
    if (nativePushRegistration === push) push.resume();
    throw error;
  }
  clearNativePushRegistration();
  seenAttendanceReminders.clear();
  employeeSalaryVisible = false;
  form.reset();
  requestForm.reset();
  employeeView = 'home';
  homeTab = 'personal';
  $('#employee-request-status').textContent = '';
  $('#employee-device-status').textContent = '';
  try { localStorage.removeItem('dawamkom-remembered-workspace'); } catch {}
  publishOfflineAttendance(null);
  session = null;documentNotices.update([],null);
  location.replace('/?signed-out=1');
});
$('#employee-language').onchange = event => {
  employeeLanguage = event.target.value;
  try { localStorage.setItem('dawamkom-employee-language', employeeLanguage); } catch {}
  applyEmployeeLanguage();
  if (session?.ok) {
    void api('notification-language',{language:employeeLanguage==='ar'?'ar':'en'}).catch(()=>{});
    void show();
  }
};
const passwordDialog = $('#employee-password-dialog');
const passwordForm = $('#employee-password-form');
const passwordStatus = $('#employee-password-status');
$('#employee-password-open').onclick = () => { passwordForm.reset(); passwordStatus.textContent = ''; passwordDialog.showModal(); };
passwordForm.onsubmit = event => {
  event.preventDefault();
  run(event.submitter, async () => {
    const result = await api('password', Object.fromEntries(new FormData(passwordForm)));
    if (!result.ok) { passwordStatus.textContent = tr(result.error); return; }
    passwordForm.reset();
    passwordDialog.close();
    employeeToast('تم تغيير كلمة المرور.');
  }, passwordStatus);
};
// Native validation bubbles are not reliably visible inside the mobile WebView.
requestForm.noValidate = true;
requestForm.onsubmit = event => {
  event.preventDefault();
  if(requestApplicantPending)return;
  const message = $('#employee-request-status');
  message.textContent = '';
  for (const control of requestForm.querySelectorAll('[aria-invalid]')) control.removeAttribute('aria-invalid');
  const invalid = [...requestForm.elements].find(control => control.willValidate &&
    (!control.validity.valid || (control.name==='note' && control.required && !control.value.trim())));
  if (invalid) {
    const names = {date:['تاريخ الطلب','request date'],end:['تاريخ الانتهاء','end date'],
      correctionReason:['سبب تصحيح البصمة','correction reason'],proposedIn:['وقت الحضور المقترح','proposed clock-in time'],
      proposedOut:['وقت الانصراف المقترح','proposed clock-out time'],note:requestForm.elements.type.value==='Missed punch'
        ? ['وصف الطلب','request description'] : ['سبب الطلب','request reason'],
      type:['نوع الطلب','request type'],periodId:['الفترة المطلوبة','requested shift'],punchSiteId:['مكان التحضير','attendance location'],
      leaveRequestId:['الإجازة المطلوب إلغاؤها','leave to cancel'],excuseType:['نوع الاستئذان','permission type'],excuseTime:['وقت الاستئذان','permission time'],
      reason:['السبب','reason'],loanAmount:['مبلغ السلفة','loan amount'],repaymentInstallments:['طريقة السداد','repayment plan']};
    const label=names[invalid.name.replace(/^(proposedIn|proposedOut)\d+$/, '$1')] ?? ['الخانة المطلوبة','required field'];
    message.textContent=employeeLanguage==='zh-CN' ? '请为「'+L(...label)+'」填写有效值。' : employeeLanguage==='en'?'Check the '+label[1]+'. Fill it in with a valid value.':'تحقّق من '+label[0]+' وأدخل قيمة صحيحة.';
    (invalid.closest('label') ?? invalid).before(message);
    invalid.setAttribute('aria-invalid','true');
    invalid.setAttribute('aria-describedby','employee-request-status');
    invalid.scrollIntoView({block:'center',behavior:'smooth'});
    invalid.focus({preventScroll:true});
    return;
  }
  const missingTime = [...requestForm.querySelectorAll('.employee-correction-option input[type=hidden]:enabled')]
    .find(control=>!control.value);
  if (missingTime) {
    const pick = missingTime.nextElementSibling;
    message.textContent = L('اختر الوقت المقترح.', 'Select the proposed time.');
    pick.setAttribute('aria-invalid','true');
    pick.setAttribute('aria-describedby','employee-request-status');
    pick.focus();
    return;
  }
  run(event.submitter, async () => {
    const values = Object.fromEntries(new FormData(requestForm));
    const permissionSubtype = attendancePermissionSubtype(values.type);
    if (permissionSubtype) Object.assign(values, {type:'Attendance excuse', excuseType:permissionSubtype});
    if(requestApplicantId)values.onBehalfOf=requestApplicantId;
    if (values.type === 'Missed punch') {
      const edits = correctionPeriods.flatMap((period, index) => {
        const proposedIn = values['proposedIn' + index], proposedOut = values['proposedOut' + index];
        delete values['proposedIn' + index];
        delete values['proposedOut' + index];
        return proposedIn || proposedOut ? [{
          periodId:period.id, shiftStart:period.start, shiftEnd:period.end, proposedIn, proposedOut,
        }] : [];
      });
      if (!edits.length) {
        message.textContent = tr(ar['Choose at least one valid proposed time.']);
        return;
      }
      if (edits[0].periodId) values.periodCorrections = edits;
      else Object.assign(values, {proposedIn:edits[0].proposedIn, proposedOut:edits[0].proposedOut});
    }
    const file = values.attachment;
    delete values.attachment;
    if (file?.size) {
      if (file.size > 2 * 1024 * 1024) { message.textContent = tr('حجم المرفق يتجاوز 2 ميجابايت.'); return; }
      const encoded = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      values.attachment = { name: file.name, data: encoded };
    }
    const result = await api('requests', values);
    if (result.ok) {
      requestForm.dataset.uxDirty='';requestForm.reset();requestForm.querySelector('.ux-unsaved')?.remove();requestDialog.close();
      await show();
      employeeToast('تم إرسال الطلب.');
    } else message.textContent = tr(ar[result.error] ?? result.error);
  }, message);
};
function showPunchFeedback(messages, tone, punchedAt) {
  const message = L(messages[0], messages[1]);
  employeeToast(punchFeedbackText(message, punchedAt, employeeClock()), tone);
}
let punchAreaSequence = 0;
let punchAreaWatch = null;
let punchAreaWatchGeneration = 0;
const canShowPunchArea = () => mobileAttendanceCard() && employeeView === 'home' && session.hasLocations && !document.hidden;
function hidePunchArea() {
  punchAreaSequence++;
  $('#manager-punch-area').hidden = true;
}
async function updatePunchAreaWatch() {
  const generation = ++punchAreaWatchGeneration;
  if (punchAreaWatch !== null) navigator.geolocation.clearWatch(punchAreaWatch);
  punchAreaWatch = null;
  hidePunchArea();
  if (!canShowPunchArea() || !navigator.geolocation) return;
  try {
    const nativeLocation = Boolean(window.ReactNativeWebView);
    const permission = nativeLocation ? null : await navigator.permissions?.query({name:'geolocation'});
    if (generation !== punchAreaWatchGeneration || !canShowPunchArea() || (!nativeLocation && permission?.state !== 'granted')) return;
    if (nativeLocation || !navigator.geolocation.watchPosition) {
      void refreshPunchArea();
      return;
    }
    punchAreaWatch = navigator.geolocation.watchPosition(
      position => { if (generation === punchAreaWatchGeneration) void refreshPunchArea(position); },
      () => { if (generation === punchAreaWatchGeneration) hidePunchArea(); },
      {enableHighAccuracy:true,timeout:10000,maximumAge:0}
    );
  } catch { /* Location is optional for the Home indicator. */ }
}
async function refreshPunchArea(position) {
  const indicator = $('#manager-punch-area');
  const sequence = ++punchAreaSequence;
  if (!canShowPunchArea()) { indicator.hidden = true; return; }
  try {
    if (!position) {
      const nativeLocation = Boolean(window.ReactNativeWebView);
      const permission = nativeLocation ? null : await navigator.permissions?.query({name:'geolocation'});
      if ((!nativeLocation && permission?.state !== 'granted') || !navigator.geolocation || !canShowPunchArea()) {
        if (sequence === punchAreaSequence) indicator.hidden = true;
        return;
      }
      position = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject,
        {enableHighAccuracy:true,timeout:10000,maximumAge:0}));
    }
    if (sequence !== punchAreaSequence || !canShowPunchArea()) return;
    const rules = punchLocationRulesFor(session, currentPunchTiming(), Date.now() + (session.clockOffset ?? 0));
    if (!rules) { indicator.hidden = true; return; }
    const issue = punchPositionError(rules.sites, position.coords);
    const outside = !rules.anywhere && issue === punchMessages.outsideLocation;
    indicator.hidden = Boolean(issue) && !outside;
    indicator.classList.toggle('outside-workplace', outside);
    indicator.textContent = outside ? L(...punchMessages.outsideLocation) : L('داخل النطاق الجغرافي', 'Inside the attendance area');
  } catch { if (sequence === punchAreaSequence) indicator.hidden = true; }
}
document.addEventListener('visibilitychange',()=>void updatePunchAreaWatch());
setInterval(() => {
  if (punchAreaWatch === null && canShowPunchArea()) void refreshPunchArea();
}, 15000);
const webPunchKey = employee => 'dawamkom:web-punch:' + location.pathname.replace(/\/$/, '') + ':' + employee.staffId + ':';
const mirroredPunches = new Map();
const validBufferedPunch = (punch,employee) => punch?.queuedStaffId === employee.staffId &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(punch.punchId) &&
  Number.isSafeInteger(punch.capturedAt) && punch.capturedAt > 0 && ['in','out'].includes(punch.kind);
function storeWebPunch(key,punch) {
  const payload=JSON.stringify(punch);
  localStorage.setItem(key,payload);
  if(localStorage.getItem(key)!==payload) throw Error('Could not verify saved punch');
}
function pendingWebPunches(employee) {
  if (!employee?.queuedPunchEnabled || !employee.staffId) return [];
  const prefix = webPunchKey(employee);
  const pending=new Map([...mirroredPunches].filter(([key])=>key.startsWith(prefix)));
  try {
    for(const key of Object.keys(localStorage).filter(key=>key.startsWith(prefix))){
      try {
        const punch = JSON.parse(localStorage.getItem(key));
        if(!pending.has(key) && validBufferedPunch(punch,employee) && punch.punchId===key.slice(prefix.length))pending.set(key,{key,punch});
      } catch { /* A damaged entry cannot block later punches. */ }
    }
  } catch { /* Native entries can still be sent from the verified file copy. */ }
  return [...pending.values()].sort((left,right)=>left.punch.capturedAt-right.punch.capturedAt);
}

let offlineHomeStyles;
let offlineHomeAssets;
let offlineHomeTimer;
const offlineHomeTags = new Set('a article b bdi button circle dd div dl dt g h1 h2 h3 header img li main nav p path polygon polyline rect section small span strong svg time ul'.split(' '));
const offlineHomeAttrs = new Set('id class hidden dir role aria-hidden aria-label aria-current aria-pressed data-employee-page viewBox d x y x1 x2 y1 y2 r rx ry cx cy width height points fill stroke stroke-width stroke-linecap stroke-linejoin'.split(' ').map(name=>name.toLowerCase()));
function offlineAsset(url) {
 return fetch(url).then(response=>{
  if(!response.ok)throw Error('Asset unavailable');
  return response.blob();
 }).then(blob=>new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);
 }));
}
function snapshotOfflineHome(employee, attempt=0) {
 clearTimeout(offlineHomeTimer);
 if(!employee?.offlinePunchPolicy||!window.dawamkomOfflineAttendance)return;
 offlineHomeTimer=setTimeout(async()=>{
  if(!session?.ok||session.staffId!==employee.staffId||dashboard.hidden)return;
  try{
   offlineHomeStyles??=Promise.all(['/style.css','/theme.css'].map(url=>fetch(url).then(response=>{
    if(!response.ok)throw Error('Styles unavailable');
    return response.text();
   }))).then(async styles=>{
    let css=styles.join('\n').replace(/<\/style/gi,'');
    const fonts=[...new Set(css.match(/\/font-[a-z0-9-]+\.woff2(?:\?v=[a-z0-9-]+)?/gi)??[])];
    const inline=await Promise.all(fonts.map(async url=>[url,await offlineAsset(url).catch(()=>null)]));
    for(const [url,data] of inline)if(data)css=css.replaceAll(url,data.replace(/;\s*charset=[^;]+(?=;base64,)/i,''));
    return css;
   });
   offlineHomeAssets??=Promise.all(['/punch-fingerprint.png','/apple-touch-icon.png'].map(url=>offlineAsset(url).catch(()=>null)));
   const [css,[fingerprint,logo]]=await Promise.all([offlineHomeStyles,offlineHomeAssets]);
   if(!session?.ok||session.staffId!==employee.staffId||dashboard.hidden)return;
   const copy=(source)=>{
    if(source.nodeType===Node.TEXT_NODE)return document.createTextNode(source.textContent);
    if(source.nodeType!==Node.ELEMENT_NODE||!offlineHomeTags.has(source.localName))return null;
    const target=source.namespaceURI==='http://www.w3.org/2000/svg'?document.createElementNS(source.namespaceURI,source.localName):document.createElement(source.localName);
    for(const attr of source.attributes)if(offlineHomeAttrs.has(attr.name.toLowerCase()))target.setAttribute(attr.name,attr.value);
    if(source.localName==='img'){
     if(!source.classList.contains('employee-punch-icon'))return null;
     if(!fingerprint)return null;
     target.src=fingerprint;target.alt='';
    }
    if(source.localName==='button'){
     target.type='button';
     if(source.id!=='employee-punch')target.setAttribute('aria-disabled','true');
    }
    for(const child of source.childNodes){const element=copy(child);if(element)target.append(element);}
    return target;
   };
   const header=copy(document.querySelector('.employee-topbar'));
   const brand=header.querySelector('.brand .mark');
   if(brand&&logo){brand.style.backgroundImage='url("'+logo+'")';brand.style.backgroundSize='cover';}
   const nav=copy($('#employee-bottom-nav'));
   for(const button of nav.querySelectorAll('[data-employee-page]')){
    if(button.dataset.employeePage==='home')button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
   }
   const source=dashboard.querySelector('[data-employee-view=home]');
   const home=copy(source);home.hidden=false;home.dataset.employeeView='home';
   // Keep the home cards and layout, excluding names and details of other employees.
   for(const id of ['employee-home-requests-list','employee-assigned-tasks-list','employee-team-requests','employee-team-leave','manager-attendance-attention']){
    const list=home.querySelector('#'+id);if(list)list.replaceChildren();
   }
   for(const id of ['manager-punch-area','employee-login-password'])home.querySelector('#'+id)?.remove();
   const root=document.documentElement;
   window.ReactNativeWebView.postMessage(JSON.stringify({
    type:'offline-home-template',staffId:employee.staffId,css,
    header:header.outerHTML,home:home.outerHTML,nav:nav.outerHTML,
    classes:Array.from(root.classList).filter(name=>name.startsWith('employee-')&&name!=='employee-loading').join(' '),
    theme:root.dataset.theme==='light'?'light':'dark',
    design:root.dataset.design==='local'?'local':'',language:employeeLanguage,
    manager:document.body.classList.contains('manager-preview'),mobile:document.body.classList.contains('mobile-attendance-card'),
   }));
  }catch{
   offlineHomeStyles=undefined;offlineHomeAssets=undefined;
   if(attempt<2&&session?.staffId===employee.staffId)snapshotOfflineHome(employee,attempt+1);
  }
 },600*(attempt+1));
}


function publishOfflineAttendance(employee) {
  if (!window.dawamkomOfflineAttendance) return;
  snapshotOfflineHome(employee);
  window.ReactNativeWebView.postMessage(JSON.stringify({
    type:'offline-attendance-policy', staffId:employee?.staffId,
    policy:employee?.offlinePunchPolicy, language:employeeLanguage, timeFormat:employee?.timeFormat,
    pending:pendingWebPunches(employee).filter(({key})=>!mirroredPunches.has(key)).map(({punch}) => punch),
  }));
}
window.dawamkomRestoreOfflinePunches = entries => {
  const employee = session;
  if (!window.dawamkomOfflineAttendance || !employee?.queuedPunchEnabled || !employee.staffId || !Array.isArray(entries)) return;
  for (const punch of entries) {
    if(!validBufferedPunch(punch,employee))continue;
    const key=webPunchKey(employee)+punch.punchId;
    mirroredPunches.set(key,{key,punch});
  }
  void syncWebPunches();
};
let syncingWebPunches = false;
let punchRetryTimer;
let punchRetryDelay=1000;
let punchSyncSignIn;
const reportedQueueFailures=new Set();
const checkoutRetriedPunches=new Set();
const punchAudit=createPunchAudit({
  storage:()=>localStorage,
  getScope:()=>{
    const companyId=location.pathname.match(/^\/company\/([^/]+)\/employee\/?$/)?.[1];
    return session?.ok && companyId && session.staffId ? {companyId,staffId:session.staffId,platform:'web'} : null;
  },
  send:entry=>api('punch-attempts',entry,10000),
  acknowledge:(scope,entries)=>window.ReactNativeWebView?.postMessage(JSON.stringify({
    type:'offline-attendance-audit-ack',companyId:scope.companyId,staffId:scope.staffId,entries,
  })),
});
function flushPunchAudit(){
  if(navigator.onLine!==false)return punchAudit.flush();
}
window.dawamkomRestoreOfflineAttempts=entries=>{
  punchAudit.restore(entries);
  void flushPunchAudit();
};
function renderPunchSync(pending) {
  const note=$('#employee-punch-sync');
  if(!note)return;
  note.hidden=!pending.length;
  if(note.hidden)return;
  const text=punchSyncSignIn===session ? L('بصماتك محفوظة هنا. سجّل الدخول على هذا الجهاز لاستكمال المزامنة.','Your punches are saved here. Sign in on this device to finish syncing.') :
    navigator.onLine===false ? L('بصماتك محفوظة هنا وستُرسل عند عودة الاتصال.','Your punches are saved here and will send when you reconnect.') :
      L('بصماتك محفوظة هنا بانتظار تأكيد الخادم.','Your punches are saved here and awaiting server confirmation.');
  if(note.textContent!==text)note.textContent=text;
}
function retryPunchesAtCheckout(pending, now) {
  if (document.hidden || navigator.onLine === false || syncingWebPunches) return;
  const due = pending.filter(({punch})=>{
    if (checkoutRetriedPunches.has(punch.punchId)) return false;
    const window = session.punchWindows?.find(item=>item.start===punch.shiftStart);
    const deadline = checkoutClosesAt(window, punch.flexible ? punch.shiftEnd : null);
    return deadline !== null && now >= deadline;
  });
  if (!due.length) return;
  for (const {punch} of due) checkoutRetriedPunches.add(punch.punchId);
  void syncWebPunches();
}
async function syncWebPunches() {
  const employee = session;
  if (syncingWebPunches || navigator.onLine === false || !employee?.queuedPunchEnabled) return;
  clearTimeout(punchRetryTimer);
  const pending = pendingWebPunches(employee);
  if (!pending.length) { punchRetryDelay=1000; return; }
  syncingWebPunches = true;
  let accepted = false;
  const unconfirmed=(punch,reason)=>{
    if(!reportedQueueFailures.has(punch.punchId)){
      punchAudit.unconfirmedQueued(punch,reason);
      reportedQueueFailures.add(punch.punchId);
    }
  };
  try {
    for (const {key,punch} of pending) {
      if (session !== employee) break;
      let result;
      try { result=await api('punch',punch,8000); }
      catch {
        if(session===employee)unconfirmed(punch,'The server response could not be confirmed.');
        break;
      }
      const receipt = result.receipt;
      const confirmedAt = Date.parse(result.punchTime);
      const acceptedReceipt = receipt?.status === 'accepted' && result.saved === true && confirmedAt === punch.capturedAt;
      if (!result.ok || receipt?.id !== punch.punchId || (!acceptedReceipt && receipt.status !== 'rejected')) {
        if(result.httpStatus===401) punchSyncSignIn=employee;
        if(session===employee)unconfirmed(punch,result.error||'The server response could not be confirmed.');
        break;
      }
      if (session !== employee) break;
      try{localStorage.removeItem(key);}catch{ /* A durable server receipt confirms this native copy. */ }
      mirroredPunches.delete(key);
      punchRetryDelay=1000;
      punchSyncSignIn=undefined;
      reportedQueueFailures.delete(punch.punchId);
      checkoutRetriedPunches.delete(punch.punchId);
      if (window.dawamkomOfflineAttendance) {
        window.ReactNativeWebView.postMessage(JSON.stringify({
          type:'offline-attendance-ack',staffId:employee.staffId,ids:[punch.punchId],
        }));
      }
      if (receipt.status === 'accepted') {
        employee.todayPunchTimes = attendanceDayTimes(employee.today, [punch], employee.todayPunchTimes);
        accepted = true;
        showPunchFeedback(punchSavedMessage(punch.kind,true),'success',confirmedAt);
      }
      else showPunchFeedback(queuedPunchRejection(receipt.error),'error');
      updateTime();
    }
  } catch {
    // Retry the same identifier after reconnecting or when the page is active again.
  } finally {
    syncingWebPunches=false;
    if(session?.ok) {
      const remaining=pendingWebPunches(session);
      renderPunchSync(remaining);
      if(remaining.length && navigator.onLine!==false) {
        const delay=session===employee ? punchRetryDelay : 0;
        punchRetryDelay=Math.min(30000,punchRetryDelay*2);
        punchRetryTimer=setTimeout(syncWebPunches,delay);
      }
    }
    if(accepted && session===employee) void refreshVisibleSession(true);
  }
}
function syncPunchData(){
  void syncWebPunches();
  void flushPunchAudit();
}
window.addEventListener('online',syncPunchData);
window.addEventListener('pageshow',syncPunchData);
window.addEventListener('focus',syncPunchData);
window.dawamkomResumePunchSync=syncPunchData;
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncPunchData(); });
window.addEventListener('storage',event=>{
  if(session?.ok && event.key?.startsWith(webPunchKey(session)))syncPunchData();
});
window.setInterval(() => { if (!document.hidden) void flushPunchAudit(); }, 5000);
punch.onclick = async () => {
  if (punchInFlight) return;
  punchInFlight = true;
  punch.disabled = true;
  punch.setAttribute('aria-busy', 'true');
  let attempt,recorded=false;
  try {
    const employee = session;
    attempt=punchAudit.begin(currentPunchTiming().kind);
    void flushPunchAudit();
    const now = () => Date.now() + (employee.clockOffset ?? 0);
    if (!punchLocationRulesFor(employee, currentPunchTiming(), now()) && navigator.onLine !== false)
      await refreshVisibleSession(true);
    if (session !== employee) { attempt?.observe('blocked','The employee session changed.');return; }
    const timing = currentPunchTiming();
    const capturedAt = Date.now() + (employee.clockOffset ?? 0);
    const rules = punchLocationRulesFor(employee, timing, capturedAt);
    if (!rules) { attempt?.observe('blocked',punchMessages.locationRulesUnavailable[1]);showPunchFeedback(punchMessages.locationRulesUnavailable, 'error'); return; }
    const queued = employee.queuedPunchEnabled && employee.staffId;
    if (navigator.userAgent.includes('DawamkomNativePunch/1') && (!queued || !window.dawamkomPersistPunch)) {
      attempt?.observe('failed',punchMessages.localSaveUnverified[1]);
      showPunchFeedback(punchMessages.localSaveUnverified,'error');
      return;
    }
    const previous = pendingWebPunches(employee).at(-1)?.punch;
    const alreadyQueued = previous?.kind === timing.kind && previous.shiftStart === timing.shiftStart &&
      previous.capturedAt >= Date.parse(employee.today + 'T00:00:00+03:00');
    const result = await submitPunch({
      timing, nextPunch: session.nextPunch, capturedAt, observe:attempt?.observe,
      hasLocations: rules.sites.length > 0, anywhere: rules.anywhere, sites: rules.sites, alreadyQueued,
      online: navigator.onLine !== false,
      locate: () => new Promise((resolve, reject) => {
        if (!navigator.geolocation) { reject(new Error('Location unavailable')); return; }
        // The native WebView bridge may not enforce the browser's timeout option.
        const timer = setTimeout(() => reject({code:3}), 15000);
        const finish = callback => value => { clearTimeout(timer); callback(value); };
        try { navigator.geolocation.getCurrentPosition(finish(position => { resolve(position); void refreshPunchArea(position); }), finish(reject), {enableHighAccuracy:true,timeout:15000,maximumAge:0}); }
        catch(error) { clearTimeout(timer); reject(error); }
      }),
      enqueue: queued ? async values => {
        if (session !== employee) throw new Error('Employee session changed');
        const punchId = attempt?.attemptId ?? crypto.randomUUID();
        const key = webPunchKey(employee) + punchId;
        const entry = {
          ...values, punchId, queuedStaffId:employee.staffId,
          shiftStart:timing.shiftStart,shiftEnd:timing.shiftEnd,flexible:timing.flexible,
        };
        if (window.dawamkomPersistPunch) {
          await window.dawamkomPersistPunch(entry);
          mirroredPunches.set(key,{key,punch:entry});
        } else storeWebPunch(key,entry);
      } : undefined,
      send: values => api('punch', {...values,...(attempt ? {attemptId:attempt.attemptId,capturedAt:attempt.capturedAt,staffId:employee.staffId} : {})}, 20000), feedback: showPunchFeedback,
    });
    recorded=Boolean(result?.queued || result?.saved);
    if (result?.queued) {
      publishOfflineAttendance(employee);
      updateTime();
      void syncWebPunches();
    } else if (result?.saved) {
      if (!result.outsideTimeWindow && session === employee) {
        employee.todayPunchTimes = attendanceDayTimes(employee.today, [{kind:timing.kind,time:result.punchTime}], employee.todayPunchTimes);
        updateTime();
      }
      // A failed dashboard refresh must never replace a confirmed saved result.
      await refreshVisibleSession(true);
      if (result.showEncouragement === true) showPunchGreeting(timing.kind);
    }
  } catch {
    if(!recorded){
      attempt?.observe('failed','The punch could not be confirmed.');
      showPunchFeedback(punchMessages.uncertain, 'error');
    }
  } finally {
    void flushPunchAudit();
    punchInFlight = false;
    punch.disabled = false;
    punch.removeAttribute('aria-busy');
  }
};
run($('#employee-submit'), show);
