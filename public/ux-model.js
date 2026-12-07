import {followUpItems,followUpReminderDeferred} from './follow-up.js';
import {hasEnglishPayrollName} from './payroll-model.js';
import {managesBranch,needsDirectManager} from './branch-roles.js';
import {hasRolePermission} from './role-permissions.js';
import {officialHolidaysOn} from './official-holidays.js';
import {displayLeaveType} from './request-settings.js';
import { checkoutClosesAt, effectivePeriodIds, periodBounds, periodOnDay, periodPunchWindow, isScheduleRestDay, isDefaultRestDay, isFlexiblePeriod } from './work-schedule.js';

export const normalizeSearch = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase()
  .replace(/[\u064b-\u065f\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();

export function approvedAttendanceLeaves(workspace, person) {
  const current=(workspace.requests??[]).filter(request=>request.staffId===person.id &&
    request.status==='Approved' && (workspace.leaveTypes??[]).includes(request.type));
  const historical=(person.historicalLeave??[]).filter(item=>item.source==='jisr');
  return [...current,...historical];
}
function leaveOnDay(leaves, day) {
  return leaves.filter(leave => leave.date <= day && (leave.end ?? leave.date) >= day);
}
export function approvedLeaveTypesOn(workspace, staffId, day) {
  const person=workspace.staff?.find(item=>item.id===staffId)??{id:staffId};
  return [...new Set(leaveOnDay(approvedAttendanceLeaves(workspace,person),day).map(request=>displayLeaveType(request.type)))];
}

function approvedDeparturesByShift(requests, staffId, day, ranges) {
  const departures = new Map();
  for (const request of requests ?? []) {
    if (request.staffId !== staffId || request.date !== day || request.status !== 'Approved' ||
        request.type !== 'Attendance excuse' || request.excuseType !== 'Early departure') continue;
    if (!ranges.length) { departures.set(null,null); continue; }
    // Older permissions without a time cover the last shift of the workday.
    const at = Date.parse(day + 'T' + request.excuseTime + ':00+03:00');
    const range = !request.excuseTime ? ranges.reduce((last, item) => item.end > last.end ? item : last) :
      ranges.find(({start,end}) => [at, at + 86400000].some(time => time > start && time <= end)) ??
      ranges.find(({start}) => at === start);
    if (!range) continue;
    if (!request.excuseTime) {
      if (!departures.has(range.start)) departures.set(range.start,null);
      continue;
    }
    const departureAt = at < range.start ? at + 86400000 : at;
    departures.set(range.start,Math.min(departures.get(range.start) ?? Infinity,departureAt));
  }
  return departures;
}

export function approvedEarlyDepartureStarts(requests, staffId, day, ranges) {
  return new Set(approvedDeparturesByShift(requests,staffId,day,ranges).keys());
}

function approvedArrivalsByShift(requests, staffId, day, ranges, excuseType = 'Late arrival') {
  const arrivals = new Map();
  for (const request of requests ?? []) {
    if (request.staffId !== staffId || request.date !== day || request.status !== 'Approved' ||
        request.type !== 'Attendance excuse' || request.excuseType !== excuseType) continue;
    if (!request.excuseTime) {
      if (ranges.length === 1 && !arrivals.has(ranges[0].start)) arrivals.set(ranges[0].start, ranges[0].start);
      continue;
    }
    const at = Date.parse(day + 'T' + request.excuseTime + ':00+03:00');
    const matches = ranges.flatMap(({start,end}) => [at,at + dayMs]
      .filter(time => time >= start && time < end).map(time => ({start,time})));
    if (matches.length !== 1) continue;
    const {start,time} = matches[0];
    arrivals.set(start, Math.min(arrivals.get(start) ?? Infinity,time));
  }
  return arrivals;
}

function arrivalPermissionCoversCheckout({records, start, end}, permissions, now) {
  const approvedAt = permissions.get(start);
  if (approvedAt === undefined || now < end || records.length !== 1 || records[0].kind !== 'out') return false;
  const checkout = Date.parse(records[0].time);
  return checkout >= approvedAt && checkout <= now;
}

const attendanceStatusOrder = new Map(['Present', 'Present with permission', 'Approved attendance permission', 'Working', 'Incomplete record', 'Insufficient hours', 'Absent',
  'Between shifts', 'Awaiting clock-in', 'Not started', 'Approved leave', 'Not required'].map((status, index) => [status, index]));

export function compareAttendanceRows(a, b, sort) {
  if (sort === 'status') return (attendanceStatusOrder.get(a.status) ?? attendanceStatusOrder.size) -
    (attendanceStatusOrder.get(b.status) ?? attendanceStatusOrder.size);
  if (sort !== 'schedule') return 0;
  if (!a.scheduled.length || !b.scheduled.length) return Number(!a.scheduled.length) - Number(!b.scheduled.length);
  for (let index = 0; index < Math.min(a.scheduled.length, b.scheduled.length); index++) {
    const first = a.scheduled[index], second = b.scheduled[index];
    const difference = (first.start || '24:00').localeCompare(second.start || '24:00') ||
      (first.end || '24:00').localeCompare(second.end || '24:00') || first.id.localeCompare(second.id);
    if (difference) return difference;
  }
  return a.scheduled.length - b.scheduled.length;
}

const minute = 60000;
const dayMs = 86400000;
const riyadhDate = time => new Date(time + 3 * 3600000).toISOString().slice(0,10);

// Build a read-only attendance index for this employee. Stored shift starts take
// precedence even when a schedule has subsequently changed.
export function attendanceReader(workspace, person, staffPunches) {
  const periods = new Map((workspace.workPeriods ?? []).map(p => [p.id,p]));
  const schedules = new Map();
  const buckets = new Map();
  const leaves = approvedAttendanceLeaves(workspace,person);
  const approved = (workspace.requests ?? []).filter(r => r.staffId === person.id && r.status === 'Approved');
  function schedule(day) {
    if (!schedules.has(day)) {
      const ranges = effectivePeriodIds(workspace,person,day).map(id => periodOnDay(periods.get(id),day)).filter(Boolean).map(period => {
        const {start,end} = periodBounds(period,day);
        return {...periodPunchWindow(period,start,end),period};
      });
      schedules.set(day,ranges);
    }
    return schedules.get(day);
  }
  for (const punch of staffPunches ?? workspace.punches ?? []) {
    if (punch.staffId !== person.id || !['in','out'].includes(punch.kind)) continue;
    const at = Date.parse(punch.time);
    if (!Number.isFinite(at)) continue;
    const day = Number.isFinite(punch.shiftStart) ? riyadhDate(punch.shiftStart) : punch.date || riyadhDate(at);
    if (!buckets.has(day)) buckets.set(day,[]);
    buckets.get(day).push(punch);
  }
  const assignments = new Map();
  function assignment(punch,day) {
    if (Number.isFinite(punch.shiftStart)) return {day,start:punch.shiftStart};
    if (assignments.has(punch)) return assignments.get(punch);
    const at = Date.parse(punch.time), isIn = punch.kind === 'in';
    const ranges = schedule(day);
    const candidates = [-1,0,1].flatMap(offset => {
      const date = new Date(Date.parse(day)+offset*dayMs).toISOString().slice(0,10);
      return schedule(date).filter(r => isIn ? at >= r.arrivalStart && at <= r.arrivalEnd : at >= r.departureStart && at <= r.departureEnd)
        .map(r => ({day:date,start:r.start}));
    });
    const fallback = isIn && ranges.length === 1 && at <= ranges[0].end ? ranges[0].start : null;
    const match = candidates.length === 1 ? candidates[0] : {day,start:candidates.length ? null : fallback};
    assignments.set(punch,match);
    return match;
  }
  return function read(day, now = Date.now()) {
    const ranges = schedule(day);
    const groups = new Map(ranges.map(r => [r.start,{...r,records:[]}]));
    const records = [];
    for (const offset of [-1,0,1]) {
      const date = new Date(Date.parse(day)+offset*dayMs).toISOString().slice(0,10);
      for (const punch of buckets.get(date) ?? []) {
        const match = assignment(punch,date);
        if (match.day !== day) continue;
        if (!groups.has(match.start)) groups.set(match.start,{start:match.start,records:[]});
        groups.get(match.start).records.push(punch);
        records.push(punch);
      }
    }
    const byTime = (a,b) => Date.parse(a.time)-Date.parse(b.time);
    records.sort(byTime);
    const excused = approvedDeparturesByShift(approved,person.id,day,ranges);
    const approvedArrivals = approvedArrivalsByShift(approved,person.id,day,ranges);
    const approvedDuringWork = approvedArrivalsByShift(approved,person.id,day,ranges,'During work');
    const missingKinds = new Set();
    let elapsed = 0;
    for (const group of groups.values()) {
      const rows = group.records.sort(byTime);
      group.arrival = rows.find(r => r.kind === 'in');
      group.departure = rows.findLast(r => r.kind === 'out');
      const hasApprovedDeparture = excused.has(group.start);
      group.arrivalWithPermission = Boolean(group.arrival && approvedArrivals.has(group.start) &&
        Date.parse(group.arrival.time) > group.start + (group.period?.arrival?.grace ?? 0) * minute);
      group.departureWithPermission = Boolean(group.departure && hasApprovedDeparture &&
        Date.parse(group.departure.time) < group.end);
      let open = null, orphanExit = false;
      group.elapsed = 0;
      for (const row of rows) {
        const at = Date.parse(row.time);
        if (row.kind === 'in') { open ??= at; continue; }
        if (open === null || at-open > dayMs) { orphanExit = true; continue; }
        group.elapsed += group.flexible ? Math.max(0,Math.min(at,group.end)-Math.max(open,group.start)) : at-open;
        open = null;
      }
      if (group.start === null && ranges.length) group.elapsed = 0;
      elapsed += group.elapsed;
      const paired = Boolean(group.arrival && group.departure && open === null && !orphanExit);
      group.shortfall = paired && group.flexible ? Math.max(0,(group.period.duration ?? 0)-Math.floor(group.elapsed/minute)) : 0;
      group.duringWorkExcused = !group.arrival && approvedDuringWork.has(group.start) && now >= group.start;
      const checkedOutWithPermission = group.duringWorkExcused && group.departure && Date.parse(group.departure.time) <= now;
      group.arrivalExcused = Boolean(checkedOutWithPermission || arrivalPermissionCoversCheckout(group,approvedArrivals,now));
      const recordedEnd = group.period ? undefined : rows.find(r => Number.isFinite(r.shiftEnd))?.shiftEnd;
      const shiftEnd = group.end ?? recordedEnd ?? (ranges.length === 1 ? ranges[0].end : undefined);
      const dayEnd = Date.parse(day+'T00:00:00+03:00')+dayMs;
      const closesAt = open === null && (orphanExit || group.shortfall) ? shiftEnd : checkoutClosesAt(group,shiftEnd);
      group.closed = now >= (closesAt ?? dayEnd);
      group.excused = hasApprovedDeparture && paired;
      group.departureExcused = hasApprovedDeparture && !group.departure && !group.closed;
      if (hasApprovedDeparture && group.arrival && Number.isFinite(excused.get(group.start))) group.approvedDepartureAt = excused.get(group.start);
      group.complete = group.excused || group.arrivalExcused || paired && group.shortfall === 0 && (group.start !== null || !ranges.length);
      group.issue = !group.complete && group.closed && !group.duringWorkExcused;
      const working = open !== null && open <= now && Number.isFinite(group.start) && group.start <= now && !group.closed && !orphanExit;
      group.status = group.excused ? 'excused' : group.complete ? 'complete' :
        group.issue ? (group.shortfall ? 'shortfall' : 'incomplete') : working ? 'working' : 'pending';
      if (group.issue && rows.length) {
        if (orphanExit) missingKinds.add('in');
        if (open !== null) missingKinds.add('out');
      }
    }
    const shifts = [...groups.values()];
    const dayLeaves = leaveOnDay(leaves,day);
    const leave = dayLeaves.length > 0;
    const leaveTypes = [...new Set(dayLeaves.map(item => item.type).filter(type => typeof type === 'string' && type.trim()))];
    const holidays = officialHolidaysOn(workspace,person,day);
    const allClosed = shifts.length && shifts.every(g => now > (g.departureEnd ?? -Infinity));
    const complete = records.length > 0 && shifts.every(g => g.complete || !g.records.length &&
      (g.duringWorkExcused || leave || holidays.length || person.attendanceExempt));
    const withPermission = complete && shifts.some(g => g.excused || g.duringWorkExcused);
    let status;
    if (records.length) {
      if (complete) status = withPermission ? 'Present with permission' : 'Present';
      else if (shifts.some(g => g.status === 'incomplete' && (g.records.length || !leave && !holidays.length && !person.attendanceExempt))) status = 'Incomplete record';
      else if (shifts.some(g => g.status === 'shortfall')) status = 'Insufficient hours';
      else if (shifts.some(g => g.status === 'working')) status = 'Working';
      else if (shifts.some(g => g.complete) && shifts.filter(g => !g.complete).every(g => !g.records.length && now < g.start)) status = 'Between shifts';
      else status = 'Awaiting clock-in';
    }
    else if (holidays.length) status = holidays.map(h => h.name).join(' / ');
    else if (leave) status = 'Approved leave';
    else if (!ranges.length || person.attendanceExempt) status = 'Not required';
    else if (shifts.some(g => g.duringWorkExcused) && shifts.every(g => g.duringWorkExcused || now < g.arrivalStart))
      status = 'Approved attendance permission';
    else if (allClosed) status = 'Absent';
    else status = ranges.every(r => now < r.start) ? 'Not started' : 'Awaiting clock-in';
    let required = 0, late = 0, excusedLate = 0, early = 0, excusedEarly = 0;
    const lateExcuse = approved.some(r => r.date === day && r.type === 'Attendance excuse' && r.excuseType === 'Late arrival');
    if (!leave) for (const shift of shifts) {
      if (!shift.period) continue;
      required += shift.flexible ? (shift.period.duration ?? (shift.end-shift.start)/minute)*minute : shift.end-shift.start;
      if (shift.flexible) continue;
      const arrivedLate = shift.arrival ? Math.max(0, Date.parse(shift.arrival.time)-shift.start) : 0;
      const leftEarly = shift.departure ? Math.max(0, shift.end-Date.parse(shift.departure.time)) : 0;
      if (lateExcuse) excusedLate += arrivedLate; else late += arrivedLate;
      if (excused.has(shift.start)) excusedEarly += leftEarly; else early += leftEarly;
    }
    return {records,shifts,ranges,status,complete,withPermission,hasApprovedLateArrival:lateExcuse,leave,leaveTypes,holidays,required,late,excusedLate,early,excusedEarly,missingKinds:[...missingKinds],workedMinutes:Math.floor(elapsed/minute)};
  };
}

export function attendanceCardState(day, employee, now) {
  const absent = new Set(), waiting = new Set(), upcoming = new Set(), attended = new Set();
  if (!day.leave && !day.holidays.length && !employee.attendanceExempt) for (const shift of day.shifts) {
    // Saved punches still belong to their original shift after schedule edits.
    const arrived = shift.records.some(punch => punch.kind === 'in' && Date.parse(punch.time) <= now);
    if (arrived || shift.arrivalExcused) attended.add(shift);
    else if (!shift.period || shift.duringWorkExcused) continue;
    else if (now > shift.arrivalEnd) absent.add(shift);
    else if (now >= shift.arrivalStart) waiting.add(shift);
    else upcoming.add(shift);
  }
  const scheduledStatus = day.status === 'Not started' && waiting.size ? 'Awaiting clock-in' : day.status;
  const status = !absent.size ? scheduledStatus : !attended.size ? 'Absent' :
    [...attended].some(shift => shift.status === 'working') ? 'Working' : 'Incomplete record';
  return {status, absent, waiting, upcoming};
}

export function attendanceState(workspace, person, day, now = Date.now()) {
  return attendanceReader(workspace,person)(day,now).status;
}

export function bankPaymentIssues(entries, bank) {
  if (!['snb', 'aljazira'].includes(bank)) return [{ staffId: null, fields: ['Bank template unavailable'] }];
  return entries.flatMap(entry => {
    const payment = entry.payment ?? {}, fields = [];
    const account = String(payment.account ?? '').replace(/\s/g, '').toUpperCase();
    if (!/^(?:SA\d{22}|\d{10,24})$/.test(account)) fields.push('Account / IBAN');
    if (!/^\d{10}$/.test(payment.identity ?? '')) fields.push('ID / Iqama');
    if (!/^[A-Z0-9]{4}$/.test(payment.bankCode ?? '')) fields.push('Bank code');
    if (!hasEnglishPayrollName(entry.nameEn)) fields.push('English name');
    if (bank === 'snb' && !payment.address?.trim()) fields.push('Employee address');
    return fields.length ? [{ staffId: entry.staffId, name: entry.name, nameEn: entry.nameEn, fields }] : [];
  });
}

export function scheduleWeekPlan(workspace, staffIds, start, { copy = false, periodIds = [], restDay = false } = {}) {
  const shiftDay = (day, amount) => new Date(Date.parse(day + 'T00:00:00Z') + amount * 86400000).toISOString().slice(0, 10);
  return staffIds.flatMap(staffId => {
    const person = workspace.staff.find(item => item.id === staffId);
    if (!person) return [];
    return Array.from({ length: 7 }, (_, index) => {
      const date = shiftDay(start, index), source = shiftDay(date, -7);
      return { staffId, date, periodIds: copy ? effectivePeriodIds(workspace, person, source) : restDay ? [] : periodIds,
        restDay: copy ? isScheduleRestDay(workspace, person, source) : restDay };
    });
  });
}

// All input is already server-scoped; enforce branch membership again for dashboard drill-downs.
export function homeReviewGroups(workspace,{viewer=null,owner=false,requestContext=null,now=Date.now()}={}) {
 const group=(id,ar,en,priority)=>({id,ar,en,priority,items:[]});
 const groups=[group('manager','بدون مدير مباشر','Without direct manager',6),group('schedule','بدون جدول دوام','Without work schedule',5),group('requests','طلبات تنتظر موافقتك','Awaiting your approval',2),group('punches','بصمات تحتاج تصحيح','Punches needing correction',3),group('activation','حسابات بانتظار التفعيل','Awaiting activation',7),group('staff','بيانات موظفين ناقصة','Missing employee information',4),group('documents','مستندات تحتاج تجديدًا','Documents requiring renewal',1),group('overdue','مهام متأخرة','Overdue tasks',0)];
 if(!owner&&!viewer)return groups;
 const today=workspace.today??new Date(now+10800000).toISOString().slice(0,10),shift=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
 const people=(workspace.staff??[]).filter(p=>['Active','Pending activation','Invitation draft'].includes(p.status)&&(owner||managesBranch(viewer,p.branchId))),allowed=new Set(people.map(p=>p.id)),byId=new Map(people.map(p=>[p.id,p]));
 const punchIndex=new Map();for(const punch of workspace.punches??[]){if(!punchIndex.has(punch.staffId))punchIndex.set(punch.staffId,[]);punchIndex.get(punch.staffId).push(punch);}
 const add=(id,item)=>groups.find(g=>g.id===id).items.push(item),profile=p=>'#staff/'+encodeURIComponent(p.id)+'/personal';
 for(const person of people){
  const staffPunches=punchIndex.get(person.id)??[];
  const base={id:person.id,staffId:person.id,name:person.nameAr||person.name,nameEn:person.nameEn,href:profile(person)};
  if(person.status==='Pending activation')add('activation',{...base,status:person.status});
  if(person.status!=='Active')continue;
  if(needsDirectManager(workspace,person))add('manager',base);
  if(person.attendanceExempt)continue;
  const days=Array.from({length:7},(_,i)=>shift(today,i)).filter(day=>(!person.joinDate||day>=person.joinDate)&&!isDefaultRestDay(workspace,person,new Date(day).getUTCDay())&&!officialHolidaysOn(workspace,person,day).length&&!(workspace.workAssignments??[]).some(a=>a.staffId===person.id&&a.date===day&&a.restDay===true)&&!(workspace.requests??[]).some(r=>r.staffId===person.id&&r.status==='Approved'&&(workspace.leaveTypes??[]).includes(r.type)&&r.date<=day&&(r.end??r.date)>=day));
  if(days.length&&!days.some(day=>effectivePeriodIds(workspace,person,day).some(id=>(workspace.workPeriods??[]).some(p=>p.id===id))))add('schedule',{...base,href:'#staff/'+encodeURIComponent(person.id)+'/overview',first:today,last:shift(today,6)});
  const punchDay=p=>p.shiftStart!=null?new Date(p.shiftStart+10800000).toISOString().slice(0,10):p.date;
  const dates=[...new Set(staffPunches.map(punchDay))].filter(d=>d>=shift(today,-29)&&d<=today);
  for(const day of dates){
   if(officialHolidaysOn(workspace,person,day).length||(workspace.requests??[]).some(r=>r.staffId===person.id&&r.status==='Approved'&&(workspace.leaveTypes??[]).includes(r.type)&&r.date<=day&&(r.end??r.date)>=day))continue;
   const periods=effectivePeriodIds(workspace,person,day).map(id=>periodOnDay((workspace.workPeriods??[]).find(p=>p.id===id),day)).filter(Boolean);
   const ranges=periods.map(period=>({...periodBounds(period,day),period,records:[]}));
   const excusedStarts=approvedEarlyDepartureStarts(workspace.requests,person.id,day,ranges);
   const approvedArrivals=approvedArrivalsByShift(workspace.requests,person.id,day,ranges);
   for(const punch of staffPunches){
    if(punch.shiftStart!=null&&punchDay(punch)!==day)continue;
    const assigned=ranges.find(range=>range.start===punch.shiftStart);
    if(assigned){assigned.records.push(punch);continue;}
    // A changed schedule can leave an old start on a punch. Use its time only
    // when it belongs to a single current window, so it cannot fill two shifts.
    const time=Date.parse(punch.time);
    const matches=ranges.filter(({start,end,period})=>time>=start-(period.arrival?.before??60)*60000&&time<=end+(period.departure?.after??60)*60000);
    if(matches.length===1)matches[0].records.push(punch);
   }
   if(ranges.length===1){
    const [{start,end,period,records}]=ranges;
    const departure=records.find(punch=>punch.kind==='out'&&Date.parse(punch.time)>=end-(period.departure?.before??0)*60000);
    if(departure&&!records.some(punch=>punch.kind==='in')){
     // An existing, unlinked early arrival can pair with the scheduled
     // departure on a single-shift day, even with a zero early-arrival window.
     const arrival=staffPunches.find(punch=>punch.kind==='in'&&punch.shiftStart==null&&punch.date===day&&Date.parse(punch.time)<start);
     if(arrival)records.push(arrival);
    }
   }
   if(ranges.some(({start,end,records})=>{
    const last=records.reduce((latest,punch)=>!latest||Date.parse(punch.time)>=Date.parse(latest.time)?punch:latest,null);
    if(last?.kind==='in')return now>=end&&!excusedStarts.has(start);
    return now>=end&&last?.kind==='out'&&!records.some(p=>p.kind==='in')&&
      !arrivalPermissionCoversCheckout({start,end,records},approvedArrivals,now);
   }))add('punches',{...base,id:person.id+':'+day,date:day,href:'#attendance'});
  }
 }
 const follows=followUpItems(workspace,today,owner?null:viewer).filter(i=>i.status!=='completed'&&!followUpReminderDeferred(i));
 for(const item of follows){
  if(item.kind==='staff'&&allowed.has(item.staffId))add('staff',{...item,href:'#staff/'+encodeURIComponent(item.staffId)+'/personal'});
  if(['document','residence','work-permit'].includes(item.kind)&&item.expiresOn&&(item.kind==='document'||allowed.has(item.staffId)))add('documents',{...item,href:'#followup'});
  if(item.overdue)add('overdue',{...item,href:'#followup'});
 }
 if(owner||hasRolePermission(workspace,viewer,'requests')){
  for(const r of requestContext?.requests??[])if(r.status==='Pending'&&allowed.has(r.staffId)&&(owner||!r.approvalSteps||(r.approverIds??[r.approverId]).includes(viewer.id)))add('requests',{...r,name:byId.get(r.staffId)?.nameAr||byId.get(r.staffId)?.name,nameEn:byId.get(r.staffId)?.nameEn,href:'#requests'});
  for(const r of requestContext?.deviceRequests??[])if(allowed.has(r.staffId))add('requests',{...r,id:r.requestId,type:'Browser change',href:'#requests'});
 }
 return groups.sort((a,b)=>a.priority-b.priority);
}
