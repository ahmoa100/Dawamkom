import {punchTiming} from '../punch-timing.js';
import {offlinePositionError, offlinePunchPlan} from './offline-punch-eligibility.mjs';
import {locatePunch, punchMessages} from './punch-feedback.js';

const stalePolicy = ['تحتاج إلى الاتصال لتحديث جدول الدوام ومواقع الحضور.', 'Reconnect to refresh your shift and attendance locations.', '请联网更新班次和考勤地点。'];

export async function recordNativePunch({session, companyId, attempt, queue, journal, useOfflinePolicy, isCurrent, locate, feedback, onQueued}) {
  let coords;
  function observe(stage, reason) {
    // Diagnostic writes never gate the attendance write or resend a punch.
    void Promise.resolve().then(() => journal?.record(attempt, stage, reason, coords)).catch(() => {});
  }
  const block = messages => {
    observe('blocked', messages[0]);
    feedback(messages, 'error');
  };
  const timing = punchTiming(session.punchWindows ?? [], attempt.capturedAt, session.nextPunch, session.openShiftStart, session.lastFlexiblePunch);
  attempt.kind = timing.kind;
  observe('captured', !session.offlineSnapshot && !session.punchWindows?.length ? 'لا توجد نافذة وردية في الجدول المتاح على الجهاز.' : undefined);
  if (!isCurrent()) return;
  if (session.offlineSnapshot && !useOfflinePolicy) { block(punchMessages.offline); return; }

  let history;
  try {
    if (!queue) throw new Error('Punch queue is unavailable');
    history = await queue.snapshot();
  } catch {
    observe('failed', punchMessages.localSaveUnverified[0]);
    feedback(punchMessages.localSaveUnverified, 'error');
    return;
  }
  if (!isCurrent()) return;
  const plan = useOfflinePolicy ? offlinePunchPlan(session.offlinePunchPolicy, history, attempt.capturedAt, session.staffId) : null;
  if (useOfflinePolicy && !plan) { block(stalePolicy); return; }
  const {kind, shiftStart, shiftEnd, flexible} = plan?.timing ?? timing;
  attempt.kind = kind;
  if (history.pending.some(item => item.kind === kind && item.shiftStart === shiftStart)) {
    feedback(punchMessages.pendingSync, 'pending');
    return;
  }
  if (plan?.error) { block(plan.error); return; }
  const anywhere = plan ? plan.rules.anywhere : session.punchFromAnywhere;
  if (!anywhere) {
    const sites = plan?.rules.sites;
    if (!(plan ? sites.length : session.hasLocations)) { block(punchMessages.noLocation); return; }
    feedback(punchMessages.locating, 'pending');
    const position = await locatePunch(locate);
    if (position.error) { block(position.error); return; }
    coords = position.coords;
    const siteError = plan && offlinePositionError(sites, coords);
    if (siteError) { block(siteError); return; }
  }
  if (!isCurrent()) return;
  const punch = {id:attempt.attemptId, companyId, staffId:session.staffId, capturedAt:attempt.capturedAt, kind,
    shiftStart, shiftEnd, flexible, latitude:coords?.latitude, longitude:coords?.longitude, accuracy:coords?.accuracy};
  try { await queue.enqueue(punch); }
  catch {
    observe('failed', punchMessages.localSaveUnverified[0]);
    feedback(punchMessages.localSaveUnverified, 'error');
    return;
  }
  observe('queued');
  if (isCurrent()) onQueued(punch);
}
