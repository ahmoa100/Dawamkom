import {checkoutClosesAt} from '../punch-timing.js';

export function attendanceState(session, now, punches) {
  const logs = punches?.day === session.today ? punches : null;
  const pendingArrival = logs?.notices?.arrival?.status === 'pending' ? logs.notices.arrival.capturedAt : null;
  const serverArrival = session.flexibleActiveSince ?? Date.parse(session.punchedInAt);
  const arrival = Number.isFinite(serverArrival) && (!Number.isFinite(pendingArrival) || serverArrival > pendingArrival)
    ? serverArrival : pendingArrival ?? Date.parse(logs?.arrival?.time);
  const departure = Date.parse(logs?.departure?.time);
  const window = session.punchWindows?.find(item=>item.start===session.openShiftStart) ??
    session.punchWindows?.find(item=>arrival>=item.arrivalStart && arrival<=item.arrivalEnd);
  const started = window?.start ?? Date.parse(session.shiftStartsAt);
  const closesAt = session.departureClosesAt ?? checkoutClosesAt(window,session.flexibleActiveUntil ?? session.shiftEndsAt);
  const paired = Number.isFinite(departure) && departure >= arrival;
  const outside = closesAt !== null && now >= closesAt;
  const hasOpenArrival = Number.isFinite(arrival) && !paired && (!session.punchedOutToday || Number.isFinite(pendingArrival));
  const working = hasOpenArrival && !outside && now >= arrival && (!Number.isFinite(started) || now >= started);
  const checkoutMissing = !working && !paired && Boolean(session.checkoutMissing || (hasOpenArrival && outside));
  const absent = !Number.isFinite(arrival) && session.arrivalClosesAt != null && now >= session.arrivalClosesAt;
  const activeSince = (window?.flexible || session.flexibleActiveSince != null) && Number.isFinite(started) ? Math.max(started,arrival) : arrival;
  const active = working ? Math.max(0, now - activeSince) : 0;
  const work = session.attendanceWork;
  const completed = work?.date === session.today && Number.isFinite(work.completedMinutes)
    ? work.completedMinutes * 60000 : session.flexibleCompletedMilliseconds ?? 0;
  const elapsed = Math.floor((completed + active) / 60000);
  return {working, elapsed, logs, checkoutMissing, absent};
}

function personStatus(rows, dayStatus, hasLeave) {
  const punches = rows.filter(r => r.kind === 'in' || r.kind === 'out');
  if (dayStatus === 'Absent') return 'absent';
  if (dayStatus === 'Approved attendance permission') return 'permission';
  if (!punches.length) {
    if (hasLeave) return 'leave';
    if (dayStatus === 'Not started') return 'notStarted';
    return rows.some(row => row.shiftStatus === 'absent') ? 'absent' : 'awaitingArrival';
  }
  if (dayStatus === 'Incomplete record') return 'incomplete';
  if (dayStatus === 'Present with permission' || dayStatus === 'Present' && punches.some(row => row.arrivalExcused)) return 'present';
  if (!dayStatus && rows.some(r => r.shiftClosed && (r.shiftStatus === 'absent' || r.shiftStatus === 'incomplete'))) return 'incomplete';
  if (punches.some(r => r.shiftStatus === 'excused')) return 'present';
  if (rows.some(r => r.lateArrival && !r.arrivalWithPermission)) return 'late';
  return punches.some(r => r.kind === 'in') ? 'present' : 'incomplete';
}

export function teamAttendanceCard(rows,dayStatus,leaveTypes=[],hasLeave=false){
  hasLeave=hasLeave||dayStatus==='Approved leave';
  const status=personStatus(rows,dayStatus,hasLeave);
  const usedPermission=rows.some(row=>row.arrivalWithPermission||row.departureWithPermission);
  const completedWithArrivalPermission=!usedPermission&&status==='present'&&(dayStatus==='Present'||dayStatus==='Present with permission')&&
    rows.some(row=>row.arrivalExcused) && !rows.some(row=>row.duringWorkExcused);
  const withPermission=completedWithArrivalPermission||status==='present'&&(usedPermission||dayStatus==='Present with permission'||
    rows.some(row=>row.shiftStatus==='excused'));
  return {rows,status,hasLeave,leaveTypes,withPermission,completedWithArrivalPermission};
}

export function personalAttendanceCard(day){
  if(day.teamCard&&(day.teamCard.rows.length||day.teamCard.hasScheduledShift||day.leave)){
    const {status,rows,leaveTypes}=day.teamCard;
    return teamAttendanceCard(rows,status,leaveTypes,day.leave);
  }
  if(day.leave)return teamAttendanceCard([],'Approved leave',[],true);
  const punches=day.punches??[];
  if(!punches.length)return day.status==='issue'?teamAttendanceCard([],'Absent'):null;
  const status=day.status==='complete'?(day.attendedWithPermission?'Present with permission':'Present'):
    day.status==='issue'?'Incomplete record':undefined;
  const arrivalExcused=day.periods?.some(period=>period.arrivalExcused);
  const rows=day.status==='complete'?punches.map(punch=>({...punch,
    shiftStatus:day.attendedWithPermission&&!arrivalExcused?'excused':'complete',...(arrivalExcused?{arrivalExcused:true}:{})})):punches;
  return teamAttendanceCard(rows,status);
}

export function teamPeople(data, branch, language) {
  const name = r => (language === 'ar' ? r.nameAr || r.name || r.nameEn : r.nameEn || r.name || r.nameAr) || '';
  const attendanceRows = [...(data?.punches ?? []), ...(data?.absentShifts ?? [])]
    .filter(row => !branch || row.branchId === branch);
  const leaves = (data?.approvedLeaves ?? []).filter(row => !branch || row.branchId === branch);
  const leaveByStaff = new Map(leaves.map(row => [row.staffId, row]));
  const staffInBranch = new Set([...attendanceRows.map(row => row.staffId), ...leaveByStaff.keys()]);
  const scheduledRows = (data?.scheduledShifts ?? []).filter(row => !branch || row.branchId === branch ||
    (row.branchId === undefined && staffInBranch.has(row.staffId)));
  const rowsByStaff = new Map(leaves.map(row => [row.staffId, []]));
  for (const row of [...attendanceRows, ...scheduledRows]) {
    if (!rowsByStaff.has(row.staffId)) rowsByStaff.set(row.staffId, []);
    rowsByStaff.get(row.staffId).push(row);
  }
  return [...rowsByStaff].map(([id, rows]) => {
    const leave = leaveByStaff.get(id);
    const dayStatus = data.statusByStaff?.[id];
    return {id,name:name(leave??rows[0]),...teamAttendanceCard(rows,dayStatus,leave?.types??[],Boolean(leave))};
  }).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}

export function teamMatchesStatus(person, filter) {
  if (filter === 'all') return true;
  if (filter === 'leave') return person.hasLeave;
  if (filter === 'excused') return person.withPermission;
  if (filter === 'absent' && person.hasLeave) return false;
  return person.status === filter;
}

export function teamStatusFilters(people) {
  const count = key => people.filter(person => teamMatchesStatus(person, key)).length;
  const primary = ['all', 'present', 'late', 'incomplete', 'absent'].map(key => ({key, count: count(key)}));
  const optional = ['awaitingArrival', 'leave', 'permission', 'excused'].map(key => ({key, count: count(key)})).filter(filter => filter.count > 0);
  return {primary, optional};
}

// Older servers omit per-shift totals. Only elapsed time within matched pairs counts.
function pairedMinutes(punches) {
  let opened = null, elapsed = null;
  for (const punch of punches) {
    const time = Date.parse(punch.time);
    if (!Number.isFinite(time)) continue;
    if (punch.kind === 'in') {
      opened ??= time;
    } else if (punch.kind === 'out' && opened !== null) {
      if (time - opened <= 86400000) elapsed = (elapsed ?? 0) + time - opened;
      opened = null;
    }
  }
  return elapsed === null ? null : Math.floor(elapsed / 60000);
}

export function personalDepartureExcused(day) {
  return Boolean(day.attendedWithPermission || day.periods?.some(period => period.departureExcused) ||
    day.teamCard?.rows?.some(row => row.departureExcused));
}

export function permissionPunch(day,punch) {
  if(!punch)return punch;
  return day.teamCard?.rows?.find(row=>row.kind===punch.kind&&row.time===punch.time&&
    (row.arrivalWithPermission||row.departureWithPermission))??punch;
}

export function teamShiftBlocks(rows, workedByShift) {
  // One block per shift (like the live card): split by scheduled start, ordered by start time.
  const shifts = [...rows.reduce((map, r) => {
    const key = Number.isFinite(r.scheduledStart) ? r.scheduledStart : r.shiftStart ?? 'none';
    return map.set(key, [...(map.get(key) ?? []), r]);
  }, new Map()).values()].sort((a, b) => (a[0].scheduledStart ?? Infinity) - (b[0].scheduledStart ?? Infinity));
  return shifts.map(list => {
    const sorted = list.filter(r => r.kind).sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
    const first = sorted.find(r => r.kind === 'in'), last = sorted.filter(r => r.kind === 'out').at(-1);
    const head = list.find(r => Number.isFinite(r.scheduledStart) && Number.isFinite(r.scheduledEnd));
    const key = head?.scheduledStart ?? list[0].shiftStart;
    const minutes = workedByShift ? workedByShift[key] ?? null : pairedMinutes(sorted);
    return {first, last, head, minutes, arrivalExcused: !first && list.some(row => row.arrivalExcused || row.duringWorkExcused),
      missedArrival: list.some(row => row.shiftStatus === 'absent'),
      departureExcused: !last && list.some(row => row.departureExcused || row.shiftStatus === 'excused'),
      period: head?.periodName ?? list.find(r => r.periodName)?.periodName};
  });
}
