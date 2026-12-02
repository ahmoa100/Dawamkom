const day = 86400000;
const valid = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const iso = value => new Date(value).toISOString().slice(0, 10);
const requestDay = value => valid(value) ? Date.parse(value) :
  Math.floor((Date.parse(value) + 10800000) / day) * day;
export const futureAnnualLeave = 'Annual leave from future balance';
const usesAnnualBalance = type => type === 'Annual leave' || type === futureAnnualLeave;
export const isAnnualLeaveType = type => usesAnnualBalance(type) || /^(?:[اإ]جازة\s+)?(?:سنوية(?: من رصيد مستقبلي)?|اعتيادية|اضطرارية|طارئة)$/u.test(type?.trim());
export function leaveDeductedDays(item, duration) {
  if (Number.isFinite(item.deductedDays) && item.deductedDays >= 0) return item.deductedDays;
  return item.source === 'jisr' && Number.isFinite(item.days) ? item.days : duration;
}

function effectiveLeaveEndDate(person, today) {
  const settlement = person.leaveSettlement;
  return [person.termination?.date, Number.isFinite(settlement?.balance) ? settlement.date : null]
    .filter(date => valid(date) && date >= person.joinDate && date <= today).sort()[0];
}

export function annualLeaveBalance(person, today, requests = [], preferences = {}) {
  if (!valid(person.joinDate) || !valid(today)) return null;
  const joined = new Date(person.joinDate);
  const anniversary = month => {
    const year = joined.getUTCFullYear();
    const index = joined.getUTCMonth() + month;
    return Date.UTC(year, index, Math.min(joined.getUTCDate(), new Date(Date.UTC(year, index + 1, 0)).getUTCDate()));
  };
  const settlement = person.leaveSettlement;
  const endDate = effectiveLeaveEndDate(person, today);
  const settled = endDate !== undefined && endDate === settlement?.date && Number.isFinite(settlement.balance);
  const until = Date.parse(endDate ?? today);
  let currentYear = 0, currentUsed = 0, earned = 0, opening = 0;
  const entitlement = Number.isFinite(person.annualLeaveDays) ? person.annualLeaveDays : null;
  const mode = preferences.availability ?? 'full';
  const carry = value => preferences.remaining === 'reset' ? 0 : preferences.remaining === 'partial'
    ? Math.min(value, Math.max(0, Number(preferences.carryoverDays) || 0)) : value;
  const events = new Map();
  const add = (when, key, value) => {
    if (!Number.isFinite(when) || when < anniversary(0) || when > until) return;
    const event = events.get(when) ?? {};
    event[key] = ['used', 'refund', 'adjustment'].includes(key) ? (event[key] ?? 0) + Number(value) : value; events.set(when, event);
  };
  for (let year = 0; anniversary(year * 12) <= until; year++) add(anniversary(year * 12), 'year', year);
  // Credit each contractual calendar day, including the joining day. Derive the
  // total directly so the final day earns exactly the annual allowance.
  const earnedAt = when => {
    if(entitlement===null)return null;
    const start=anniversary(currentYear*12),end=anniversary(currentYear*12+12);
    const daysInYear=(end-start)/day;
    return Math.min(daysInYear,Math.max(0,(when-start)/day+1))*entitlement/daysInYear;
  };
  const snapshot = Number.isFinite(person.currentLeaveBalance) && valid(person.currentLeaveBalanceDate)
    && Date.parse(person.currentLeaveBalanceDate) <= until ? Date.parse(person.currentLeaveBalanceDate) : null;
  if (snapshot !== null) add(snapshot, 'snapshot', person.currentLeaveBalance);
  const snapshotAt = snapshot === null ? null : Date.parse(person.currentLeaveBalanceAt ?? (person.currentLeaveBalanceDate + 'T23:59:59.999+03:00'));
  for (const entry of person.leaveBalanceAdjustments ?? []) {
    const timestamp = Date.parse(entry.at);
    if (Number.isFinite(timestamp) && Number.isFinite(entry.days) && (snapshotAt === null || timestamp > snapshotAt))
      add(requestDay(entry.at), 'adjustment', entry.days);
  }
  for (const request of requests) {
    if (request.staffId !== person.id || request.status !== 'Approved') continue;
    if (request.type === 'Leave cancellation' && isAnnualLeaveType(request.originalLeaveType) && snapshotAt !== null &&
      Date.parse(request.originalApprovalAt) <= snapshotAt && Date.parse(request.decidedAt) > snapshotAt &&
      Number.isFinite(request.refundedDays)) {
      add(requestDay(request.decidedAt), 'refund', request.refundedDays);
    }
    if (!isAnnualLeaveType(request.type) || !valid(request.date) || !valid(request.end ?? request.date)) continue;
    const approvedAt = request.decidedAt ?? request.submittedAt ?? request.submittedOn ?? request.date;
    const timestamp = Date.parse(approvedAt);
    if (snapshotAt !== null && timestamp <= snapshotAt) continue;
    const lastDay = Date.parse(request.end ?? request.date);
    const firstDay = Date.parse(request.date);
    const duration = (lastDay - firstDay) / day + 1;
    const includedDays = ((endDate ? Math.min(lastDay, until) : lastDay) - firstDay) / day + 1;
    const bookedDays = duration > 0 ? leaveDeductedDays(request, duration) * includedDays / duration : 0;
    const approvalDay = requestDay(approvedAt);
    if (bookedDays > 0) add(endDate ? Math.min(approvalDay, until) : approvalDay, 'used', bookedDays);
  }
  for (const [when, event] of [...events].sort((a, b) => a[0] - b[0])) {
    earned = earnedAt(when);
    if (event.year !== undefined) {
      if (event.year > 0) {
        opening += carry(Math.max(0, (earned ?? 0) - currentUsed));
        currentUsed = Math.max(0, currentUsed - (earned ?? 0));
      }
      currentYear = event.year;
      earned = earnedAt(when);
    }
    if (event.snapshot !== undefined) {
      const current = currentYear > 0 ? Math.min(event.snapshot, earned ?? 0) : event.snapshot;
      opening = currentYear > 0 ? carry(Math.max(0, event.snapshot - current)) : 0;
      currentUsed = (earned ?? 0) - current;
    }
    if (event.used) {
      const fromOpening = Math.min(event.used, opening);
      opening -= fromOpening;
      currentUsed += event.used - fromOpening;
    }
    if (event.refund) {
      const intoCurrent = Math.min(Math.max(0, currentUsed), event.refund);
      currentUsed -= intoCurrent;
      const rest = event.refund - intoCurrent;
      if (currentYear > 0) opening += rest;
      else currentUsed -= rest;
    }
    currentUsed -= event.adjustment ?? 0;
  }
  earned = earnedAt(until);
  const started = until >= anniversary(0);
  if (settled && entitlement !== null) {
    opening = Math.min(opening, Math.max(0, settlement.balance));
    currentUsed = earned + opening - settlement.balance;
  }
  const current = entitlement === null ? null : settled
    ? settlement.balance - opening : started ? earned - currentUsed : 0;
  return { start: iso(anniversary(currentYear * 12)), end: iso(anniversary(currentYear * 12 + 12) - day),
    entitlement, earned, used: currentUsed, opening,
    openingExpires: currentYear > 0 ? iso(anniversary(currentYear * 12 + 12)) : null,
    currentExpires: iso(anniversary(currentYear * 12 + 24)), current,
    accrued: current === null ? null : opening + current,
    available: entitlement === null ? null : !started ? 0 : opening + (mode === 'full' && !endDate ? entitlement - currentUsed : current),
    endDate,
    remaining: current === null ? null : opening + current };
}

export function settlementLeaveBalance(person, end, requests, preferences) {
  return annualLeaveBalance({...person, termination:{date:end}},end,requests,preferences);
}

export function leaveBalanceBreakdown(person, balance, approvedAnnualLeaves, reservedDays = 0) {
  if (!Number.isFinite(balance?.available)) return null;
  const start = Date.parse(balance.endDate ? person.joinDate : balance.start);
  const end = Date.parse(balance.endDate ?? balance.end);
  const approved = approvedAnnualLeaves.reduce((sum, item) => {
    const first = Date.parse(item.date), last = Date.parse(item.end ?? item.date);
    if (!Number.isFinite(first) || !Number.isFinite(last) || last < first) return sum;
    const countedDays = Math.max(0, (Math.min(last, end) - Math.max(first, start)) / day + 1);
    const span = (last - first) / day + 1;
    return sum + leaveDeductedDays(item, span) * countedDays / span;
  }, 0);
  const reserved = balance.endDate ? 0 : reservedDays;
  const cents = value => Math.round(value * 100);
  const consumed = cents(approved + reserved);
  const available = cents(balance.available - reserved);
  return { consumed:consumed / 100, available:available / 100, due:(available + consumed) / 100, reserved };
}

export function annualLeaveRequired(requests, staffId, today, candidate, excludeId) {
  const intervals = requests.filter(item => item.id !== excludeId && item.staffId === staffId && item.type === 'Annual leave' &&
    item.status === 'Pending').map(item => ({...item, end: item.end ?? item.date,
      date: item.status === 'Approved' && item.date <= today ? iso(Date.parse(today) + day) : item.date}));
  intervals.push(candidate);
  const ranges = intervals.filter(item => valid(item.date) && valid(item.end ?? item.date))
    .map(item => [Date.parse(item.date), Date.parse(item.end ?? item.date)])
    .filter(([from, to]) => from <= to).sort((a, b) => a[0] - b[0]);
  let total = 0, through = -Infinity;
  for (const [from, to] of ranges) {
    const first = Math.max(from, through + day);
    if (first <= to) total += (to - first) / day + 1;
    through = Math.max(through, to);
  }
  return total;
}

// Validate an entered current balance against the unconsumed contractual allowance.
export function leaveBalancePreview(person,today,preferences={}) {
  const maximumBalance=annualLeaveBalance({...person,currentLeaveBalance:undefined,currentLeaveBalanceDate:undefined},today,[],preferences);
  if(!maximumBalance)return {balance:null};
  const maximum=maximumBalance.accrued;
  if(Number.isFinite(person.currentLeaveBalance)&&Number.isFinite(maximum)&&person.currentLeaveBalance>maximum+1e-8)
    return {balance:null,maximum,exceedsAccrued:true};
  return {balance:annualLeaveBalance(person,today,[],preferences),maximum};
}

// Contractual accrual and recorded use since hire, independent of yearly carryover.
export function cumulativeAnnualLeave(person, today, requests = []) {
  if (!valid(person.joinDate) || !valid(today) || !Number.isFinite(person.annualLeaveDays)) return null;
  const start = Date.parse(person.joinDate);
  const end = effectiveLeaveEndDate(person, today) ?? today;
  const through = Date.parse(end);
  if (through < start) return null;
  const joined = new Date(start);
  const anniversary = year => {
    const month = joined.getUTCMonth();
    const targetYear = joined.getUTCFullYear() + year;
    return Date.UTC(targetYear, month, Math.min(joined.getUTCDate(), new Date(Date.UTC(targetYear, month + 1, 0)).getUTCDate()));
  };
  let earned = 0;
  for (let year = 0; anniversary(year) <= through; year++) {
    const from = anniversary(year), until = anniversary(year + 1);
    earned += person.annualLeaveDays * (Math.min(through + day, until) - from) / (until - from);
  }
  const byDay = new Map();
  const record = item => {
    if (!isAnnualLeaveType(item.type) || !valid(item.date) || !valid(item.end ?? item.date)) return;
    const from = Date.parse(item.date), to = Date.parse(item.end ?? item.date);
    if (to < from) return;
    const duration = (to - from) / day + 1;
    const rate = leaveDeductedDays(item, duration) / duration;
    for (let when = Math.max(start, from); when <= Math.min(to, through); when += day) {
      byDay.set(when, Math.max(byDay.get(when) ?? 0, rate));
    }
  };
  for (const item of person.historicalLeave ?? []) if (item.source === 'jisr' || item.status === 'Approved') record(item);
  for (const item of requests) if (item.staffId === person.id && item.status === 'Approved') record(item);
  const priorUsed = Number.isFinite(person.priorDocumentedLeaveDays) ? person.priorDocumentedLeaveDays : 0;
  const used = [...byDay.values()].reduce((sum, days) => sum + days, priorUsed);
  return { earned, used, remaining: earned - used };
}

export function manualAnnualLeaveAdjustment(person, through) {
  if (!valid(through)) return null;
  const cutoff = Date.parse(through);
  const joined = valid(person.joinDate) ? Date.parse(person.joinDate) : -Infinity;
  return (person.leaveBalanceAdjustments ?? []).reduce((sum, entry) => {
    const when = requestDay(entry.at);
    return Number.isFinite(entry.days) && when >= joined && when <= cutoff ? sum + entry.days : sum;
  }, 0);
}

export function availableAnnualLeaveSinceHire(person, today, requests) {
  const cumulative = cumulativeAnnualLeave(person, today, requests);
  if (!cumulative) return null;
  const through = effectiveLeaveEndDate(person, today) ?? today;
  const manual = manualAnnualLeaveAdjustment(person, through);
  const settlement = person.leaveSettlement;
  const available = settlement?.date === through && Number.isFinite(settlement.balance)
    ? settlement.balance : cumulative.earned - cumulative.used + manual;
  return { ...cumulative, manual, available };
}

export function annualLeaveApprovalPreview(person, today, requests, request) {
  if (!person || request.status !== 'Pending' || !isAnnualLeaveType(request.type)) return null;
  const before = availableAnnualLeaveSinceHire(person, today, requests);
  const after = availableAnnualLeaveSinceHire(person, today, [
    ...requests.filter(item => item.id !== request.id),
    { ...request, staffId:person.id, status:'Approved' },
  ]);
  return before && after ? { before:before.available, after:after.available } : null;
}
