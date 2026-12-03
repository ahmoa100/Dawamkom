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

function personStatus(rows, dayStatus, leaveTypes) {
  const punches = rows.filter(r => r.kind === 'in' || r.kind === 'out');
  if (!punches.length) return leaveTypes.length || dayStatus === 'Approved leave' ? 'leave' : 'absent';
  if (punches.some(r => r.shiftStatus === 'working')) return 'working';
  if (dayStatus === 'Incomplete record') return 'incomplete';
  if (dayStatus === 'Present with permission') return 'present';
  if (dayStatus === 'Insufficient hours') return 'shortfall';
  if (dayStatus === 'Working') {
    const last = punches.reduce((a, b) => Date.parse(a.time) > Date.parse(b.time) ? a : b);
    if (last.kind === 'in' && !last.shiftClosed) return 'working';
  }
  if (dayStatus === 'Between shifts') return 'between';
  if (!dayStatus && rows.some(r => r.shiftClosed && (r.shiftStatus === 'absent' || r.shiftStatus === 'incomplete'))) return 'incomplete';
  if (punches.some(r => r.shiftStatus === 'shortfall')) return 'shortfall';
  if (dayStatus === 'Awaiting clock-in' || punches.some(r => r.shiftStatus === 'pending')) return 'pending';
  if (punches.some(r => r.shiftStatus === 'excused')) return 'present';
  if (rows.some(r => r.lateArrival)) return 'late';
  return punches.some(r => r.kind === 'in') ? 'present' : 'incomplete';
}

export function teamPeople(data, branch, language) {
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
    return {id, name: name(leave ?? rows[0]), rows, leaveTypes, dayStatus, status: personStatus(rows, dayStatus, leaveTypes)};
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
    return {first, last, head, minutes, status: list.find(r => r.shiftStatus)?.shiftStatus,
      period: head?.periodName ?? list.find(r => r.periodName)?.periodName};
  });
}
