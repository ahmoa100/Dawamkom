import {dateText} from './public/date-format.js';
import {attendanceReportEmail} from './public/attendance-report-email.js';

import {annualLeaveBalance, annualLeaveRequired} from './public/leave-balance.js';
import {attendanceReader} from './public/ux-model.js';
import ar from './public/ar.js';

const dayMs = 86400000, minuteMs = 60000;
const localDay = now => new Date(now + 10800000).toISOString().slice(0,10);
const label = value => ar[value] ?? value ?? '—';
const requestState = (request, now) => request.status === 'Pending' && now -
  Date.parse(request.approvalStepStartedAt ?? request.submittedAt ?? (request.submittedOn ? request.submittedOn+'T00:00:00+03:00' : '')) >= 3*dayMs ? 'Cancelled' : request.status;
export function previousReportMonth(now) {
  const date = new Date(localDay(now)+'T00:00:00Z');
  date.setUTCDate(1); date.setUTCMonth(date.getUTCMonth()-1);
  return date.toISOString().slice(0,7);
}
function bounds(month) {
  const first = month+'-01';
  const next = new Date(first+'T00:00:00Z'); next.setUTCMonth(next.getUTCMonth()+1);
  return {first,last:new Date(next-dayMs).toISOString().slice(0,10),next:next.toISOString().slice(0,10)};
}

// Uses the same shift matching, pairing and excuse rules as the attendance report.
// A wholly absent day is kept separate from a partly recorded day.
export function monthlyEmployeeSummary(workspace, person, month, now=Date.now(), range=null) {
  const {first,last}=range??bounds(month);
  const readDay=attendanceReader(workspace,person);
  const result={requiredMinutes:0,workedMinutes:0,lateMinutes:0,excusedLateMinutes:0,
    earlyMinutes:0,excusedEarlyMinutes:0,absentDates:[],incompleteDates:[],shortfallDates:[],leaveDates:[],workedDays:0};
  let readyAt=Date.parse(bounds(month).next+'T09:00:00+03:00');
  for(let time=Date.parse(first);time<=Date.parse(last);time+=dayMs) {
    const day=new Date(time).toISOString().slice(0,10);
    if(person.joinDate && day<person.joinDate) continue;
    const daily = readDay(day,now);
    if(day===last) for(const shift of daily.ranges) readyAt=Math.max(readyAt,shift.end+(shift.period.departure?.after??60)*minuteMs);
    result.workedMinutes+=daily.workedMinutes;
    result.requiredMinutes+=daily.required/minuteMs;
    result.lateMinutes+=daily.late/minuteMs;
    result.excusedLateMinutes+=daily.excusedLate/minuteMs;
    result.earlyMinutes+=daily.early/minuteMs;
    result.excusedEarlyMinutes+=daily.excusedEarly/minuteMs;
    if(daily.leave) result.leaveDates.push(day);
    if(daily.status==='Absent') result.absentDates.push(day);
    else if(daily.status==='Incomplete record') result.incompleteDates.push(day);
    else if(daily.status==='Insufficient hours') result.shortfallDates.push(day);
    else if(daily.complete) result.workedDays++;
  }
  for(const key of ['requiredMinutes','workedMinutes','lateMinutes','excusedLateMinutes','earlyMinutes','excusedEarlyMinutes'])
    result[key]=Math.floor(result[key]);
  const requests=(workspace.requests??[]).filter(r=>r.staffId===person.id).map(r=>({...r,status:requestState(r,now)}));
  const submitted=requests.filter(r=>{
    const day=r.submittedOn ?? (r.submittedAt ? localDay(Date.parse(r.submittedAt)) : r.date);
    return day>=first && day<=last;
  });
  const leave=annualLeaveBalance(person,last,requests,workspace.leavePreferences);
  if(leave?.available!=null) leave.available-=annualLeaveRequired(requests,person.id,last,{});
  return {...result,month,first,last,readyAt,requests:submitted,leave};
}

export function monthlyEmployeeMessage(workspace, person, month, now) {
  const summary=monthlyEmployeeSummary(workspace,person,month,now);
  const duration=minutes=>`${Math.floor(minutes/60)} ساعة و${minutes%60} دقيقة`;
  const list=dates=>dates.length ? dates.join('، ') : 'لا يوجد';
  const leaveDays=value=>Number.isFinite(value)?new Intl.NumberFormat('en',{maximumFractionDigits:2}).format(value):'غير محدد';
  const statuses=['Approved','Declined','Pending','Cancelled','Expired'];
  const reportUrl=process.env.DAWAMAK_PUBLIC_ORIGIN ? new URL('/company/'+workspace.slug+'/employee#requests',process.env.DAWAMAK_PUBLIC_ORIGIN).href : null;
  const design=attendanceReportEmail(workspace,person,{kind:'monthly',first:summary.first,last:summary.last,cutoffLabel:'تُحتسب النتائج من سجلات الفترة حتى وقت إعداد التقرير، وقد تتغير بعد اكتمال السجلات أو اعتماد طلبات التصحيح. السجل الناقص لا يُعد غيابًا تلقائيًا.'},summary);
  return {summary, to:person.email, subject:design.subject, html:design.html,
    text:[`مرحبًا ${person.nameAr||person.name||person.nameEn}،`,
      `تقرير ${workspace.company} من ${summary.first} إلى ${summary.last}.`,
      `ساعات العمل المطلوبة: ${duration(summary.requiredMinutes)}`,
      `ساعات العمل المسجلة: ${duration(summary.workedMinutes)}`,
      `النقص عن الساعات المطلوبة: ${duration(Math.max(0,summary.requiredMinutes-summary.workedMinutes))}`,
      `إجمالي التأخير: ${summary.lateMinutes+summary.excusedLateMinutes} دقيقة`,
      `التأخير دون عذر معتمد: ${summary.lateMinutes} دقيقة`,
      `التأخير بعذر معتمد: ${summary.excusedLateMinutes} دقيقة`,
      `إجمالي الخروج المبكر: ${summary.earlyMinutes+summary.excusedEarlyMinutes} دقيقة`,
      `الخروج المبكر دون عذر معتمد: ${summary.earlyMinutes} دقيقة`,
      `الخروج المبكر بعذر معتمد: ${summary.excusedEarlyMinutes} دقيقة`,
      `أيام الغياب: ${summary.absentDates.length}\nالتواريخ: ${list(summary.absentDates)}`,
      `أيام عدم اكتمال البصمة: ${summary.incompleteDates.length}\nالتواريخ: ${list(summary.incompleteDates)}`,
      ...(summary.shortfallDates.length ? [`أيام نقص ساعات العمل: ${summary.shortfallDates.length}\nالتواريخ: ${list(summary.shortfallDates)}`] : []),
      `أيام العمل المكتملة: ${summary.workedDays}\nأيام الإجازات المعتمدة خلال الشهر: ${summary.leaveDates.length}`,
      summary.leave ? `رصيد الإجازة السنوية بنهاية الشهر:\nالافتتاحي: ${leaveDays(summary.leave.opening)} يوم\nالمستحق من السنة الحالية: ${leaveDays(summary.leave.current)} يوم\nالمتاح للاستخدام: ${leaveDays(summary.leave.available)} يوم` : '',
      'الطلبات المقدمة خلال الشهر:\n'+statuses.map(status=>`${label(status)}: ${summary.requests.filter(r=>r.status===status).length}`).join(' | '),
      ...summary.requests.map(r=>[`${label(r.type)} | ${dateText(r.date)} — ${dateText(r.end??r.date)} | ${label(r.status)}`,
        r.periodName?`الفترة: ${r.periodName}`:'', r.loanAmount?`مبلغ السلفة: ${r.loanAmount} ر.س — السداد: ${r.repaymentInstallments} دفعات`:'',
        r.excuseType?`نوع الاستئذان: ${label(r.excuseType)}`:'',r.proposedIn?`وقت الحضور المقترح: ${r.proposedIn}`:'',
        r.proposedOut?`وقت الانصراف المقترح: ${r.proposedOut}`:'', r.note?`السبب: ${r.note}`:'',r.rejectionNote?`ملاحظات الرفض: ${r.rejectionNote}`:''].filter(Boolean).join('\n')),
      !summary.requests.length?'لا توجد طلبات مقدمة خلال الشهر.':'',
      'يُحتسب الغياب على الأيام المجدولة فقط، ولا يُحتسب يوم الغياب نفسه مرة أخرى ضمن البصمات غير المكتملة. ',
      reportUrl?`لمراجعة طلباتك أو تقديم طلب تصحيح بصمة، افتح حسابك:\n${reportUrl}`:'تواصل مع مديرك لمراجعة السجلات أو تصحيحها.',
    ].filter(Boolean).join('\n\n')};
}

export function claimMonthlyMessages(partners, now, limit=5) {
  const current=localDay(now).slice(0,7),month=previousReportMonth(now),jobs=[];
  let changed=false;
  for(const company of partners) {
    if(company.suspended || !company.account?.passwordHash || !company.workspace) continue;
    if(!company.monthlyReportStartMonth) {company.monthlyReportStartMonth=current;changed=true;}
    for(const person of company.workspace.staff??[]) {
      if(person.status!=='Active' || !person.account || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(person.email??'')) continue;
      const reportSettings=company.workspace.branchAttendanceReportSettings?.[person.branchId]??company.workspace.attendanceReportSettings;
      if(reportSettings)continue;
      const queue=person.account.monthlyReports??=[];
      if(month>=company.monthlyReportStartMonth && (!person.joinDate || person.joinDate<=bounds(month).last) && !queue.some(r=>r.month===month)) {
        const message=monthlyEmployeeMessage({...company.workspace,slug:company.id},person,month,now);
        if(now>=message.summary.readyAt) {queue.push({month,status:'pending',attempts:0,nextAttemptAt:0,
          to:person.email,subject:message.subject,text:message.text,html:message.html,createdAt:now});changed=true;}
      }
      for(const job of queue) {
        // A crash after provider acceptance leaves delivery ambiguous. Do not resend automatically.
        if(job.status==='sending' && job.leaseUntil<now) {job.status='uncertain';changed=true;}
        if(jobs.length>=limit || job.status!=='pending' || job.nextAttemptAt>now) continue;
        if(!job.html){const message=monthlyEmployeeMessage({...company.workspace,slug:company.id},person,job.month,now);Object.assign(job,{subject:message.subject,text:message.text,html:message.html});}
        job.to=person.email;job.status='sending';job.attempts++;job.leaseUntil=now+10*minuteMs;
        jobs.push({companyId:company.id,staffId:person.id,month:job.month,attempt:job.attempts,
          to:job.to,subject:job.subject,text:job.text,html:job.html});changed=true;
      }
    }
  }
  return {jobs,changed};
}

export function finishMonthlyMessage(partners, job, outcome, now) {
  const person=partners.find(c=>c.id===job.companyId)?.workspace?.staff?.find(p=>p.id===job.staffId);
  const saved=person?.account?.monthlyReports?.find(r=>r.month===job.month);
  if(!saved || saved.status!=='sending' || saved.attempts!==job.attempt) return false;
  saved.status=outcome.sent?'sent':outcome.uncertain?'uncertain':'pending';
  if(outcome.sent) {saved.sentAt=now;saved.messageId=outcome.messageId;delete saved.text;delete saved.html;}
  else {saved.lastError=outcome.error;saved.nextAttemptAt=now+6*3600000;}
  delete saved.leaseUntil;
  return true;
}
