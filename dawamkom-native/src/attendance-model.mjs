export function attendanceState(session, now, punches) {
  const started = Date.parse(session.shiftStartsAt);
  const outside = session.punchedOutToday || (session.shiftEndsAt != null && now >= session.shiftEndsAt);
  const fixedActive = !outside && session.punchedInAt && (!Number.isFinite(started) || now >= started);
  const working = session.flexibleActiveSince != null || Boolean(fixedActive);
  const dayStart = Date.parse(session.today + 'T00:00:00+03:00');
  const active = session.flexibleActiveSince != null ? Math.max(0,
    Math.min(now, session.flexibleActiveUntil ?? dayStart + 86400000) - session.flexibleActiveSince) :
    fixedActive ? Math.max(0, now - Date.parse(session.punchedInAt)) : 0;
  const work = session.attendanceWork;
  const completed = work?.date === session.today && Number.isFinite(work.completedMinutes)
    ? work.completedMinutes * 60000 : session.flexibleCompletedMilliseconds ?? 0;
  const elapsed = Math.floor((completed + active) / 60000);
  const logs = punches?.day === session.today ? punches : null;
  return {working, elapsed, logs};
}

// Compare the latest punch in each period independently, including overnight or split shifts.
function shiftPhase(block, dayStatus, now) {
  const {latest, first, head, status} = block;
  if (!latest) return null;
  const start = head?.scheduledStart ?? latest.shiftStart;
  const end = head?.scheduledEnd ?? latest.shiftEnd;
  const hasClock = Number.isFinite(now);
  const ended = hasClock && Number.isFinite(end) && now >= end;
  const active = hasClock && Number.isFinite(start) && Number.isFinite(end) && start <= now && now < end;
  const approvedAt = latest.approvedDepartureAt ?? head?.approvedDepartureAt;
  const excused = Number.isFinite(approvedAt) || status === 'excused' || (!status && dayStatus === 'Present with permission');
  if (excused && (!Number.isFinite(approvedAt) || !hasClock || now >= approvedAt)) return 'excused';
  if (latest.kind === 'in') {
    if (latest.shiftClosed || ended) return 'incomplete';
    if (hasClock && (now < start || now < Date.parse(latest.time))) return 'pending';
    if (active || status === 'working' || dayStatus === 'Working') return 'working';
    return 'pending';
  }
  if (!first) return latest.shiftClosed || ended ? 'incomplete' : 'pending';
  if (status === 'shortfall' || status === 'incomplete') return status;
  if (latest.shiftClosed === true || (latest.shiftClosed == null && ended)) return 'complete';
  return 'checkedOut';
}

function personStatus(rows, dayStatus, leaveTypes, now) {
  const punches = rows.filter(r => r.kind === 'in' || r.kind === 'out');
  if (!punches.length) return leaveTypes.length || dayStatus === 'Approved leave' ? 'leave' : 'absent';
  const phases = teamShiftBlocks(rows).map(block => shiftPhase(block, dayStatus, now));
  if (phases.includes('working')) return 'working';
  if (dayStatus === 'Between shifts') return 'between';
  if (dayStatus === 'Incomplete record' || phases.includes('incomplete')) return 'incomplete';
  if (dayStatus === 'Insufficient hours' || phases.includes('shortfall')) return 'shortfall';
  if (!dayStatus && rows.some(r => r.shiftClosed && (r.shiftStatus === 'absent' || r.shiftStatus === 'incomplete'))) return 'incomplete';
  if (phases.includes('checkedOut')) return 'checkedOut';
  if (phases.includes('pending') || dayStatus === 'Awaiting clock-in') return 'pending';
  if (phases.includes('excused')) return 'excused';
  if (rows.some(r => r.lateArrival)) return 'late';
  return 'present';
}

// Crossing a boundary refreshes the visible cards even between API polls.
export function teamStatusBoundaries(data) {
  const times = new Set();
  for (const row of [...(data?.punches ?? []), ...(data?.scheduledShifts ?? [])]) {
    for (const time of [row.scheduledStart, row.scheduledEnd, row.shiftStart, row.shiftEnd, row.approvedDepartureAt, Date.parse(row.time)]) {
      if (Number.isFinite(time)) times.add(time);
    }
  }
  return [...times].sort((a, b) => b - a);
}

export function teamPeople(data, branch, language, now) {
  const name = r => (language === 'ar' ? r.nameAr || r.name || r.nameEn : r.nameEn || r.name || r.nameAr) || '';
  const approvedLeaves = (data?.approvedLeaves ?? []).filter(row => !branch || row.branchId === branch);
  const leaveByStaff = new Map(approvedLeaves.map(row => [row.staffId, row]));
  const attendanceRows = [...(data?.punches ?? []), ...(data?.absentShifts ?? [])]
    .filter(row => !branch || row.branchId === branch);
  const staffInBranch = new Set([...attendanceRows.map(row => row.staffId), ...leaveByStaff.keys()]);
  const scheduledRows = (data?.scheduledShifts ?? []).filter(row => !branch || row.branchId === branch ||
    (row.branchId === undefined && staffInBranch.has(row.staffId)));
  // A person on approved leave can have no punches and no scheduled periods.
  const rowsByStaff = new Map(approvedLeaves.map(row => [row.staffId, []]));
  for (const row of [...attendanceRows, ...scheduledRows]) {
    if (!rowsByStaff.has(row.staffId)) rowsByStaff.set(row.staffId, []);
    rowsByStaff.get(row.staffId).push(row);
  }
  return [...rowsByStaff].map(([id, rows]) => {
    const leave = leaveByStaff.get(id);
    const leaveTypes = leave?.types ?? [];
    const dayStatus = data.statusByStaff?.[id];
    const state = personStatus(rows, dayStatus, leaveTypes, now);
    return {id, name: name(leave ?? rows[0]), rows, leaveTypes, dayStatus,
      status: state === 'excused' ? 'present' : state, withPermission: state === 'excused'};
  }).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}

export function teamMatchesStatus(person, status) {
  return status === 'all' || person.status === status || (status === 'leave' && person.leaveTypes.length > 0);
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
    return {first, last, latest: sorted.at(-1), head, minutes, status: list.find(r => r.shiftStatus)?.shiftStatus,
      period: head?.periodName ?? list.find(r => r.periodName)?.periodName};
  });
}
