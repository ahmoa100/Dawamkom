import {punchTiming} from '../punch-timing.js';
import {offlinePositionError,offlinePunchPlan} from './offline-punch-eligibility.mjs';
import {punchMessages,submitPunch} from './punch-feedback.js';

const stalePolicy = ['تحتاج إلى الاتصال لتحديث جدول الدوام ومواقع الحضور.', 'Reconnect to refresh your shift and attendance locations.', '请联网更新班次和考勤地点。'];
const storageFailure = ['تعذّر حفظ البصمة على الجهاز. حاول مجددًا.','Could not save the punch on this device. Try again.','无法在本机保存打卡，请重试。'];
const locationReason = error => punchMessages[error?.code===1?'locationDenied':error?.code===3?'locationTimeout':'locationUnavailable'];

export async function recordNativePunch({session,attempt,queue,journal,isCurrent,locate,send,feedback,onQueued,onSaved}) {
  let coords;
  async function observe(stage, reason) {
    // A diagnostic write must never decide whether a real punch is accepted.
    try { await journal?.record(attempt,stage,reason,coords); } catch {}
  }
  async function currentPosition() {
    try {
      const position=await locate();
      coords=position.coords;
      return position;
    } catch (error) {
      await observe('blocked',locationReason(error)[0]);
      throw error;
    }
  }
  const noteUnscheduled=Array.isArray(session.punchWindows) && !session.punchWindows.length && !session.offlineSnapshot;
  await observe('captured',noteUnscheduled?'لا توجد نافذة وردية في الجدول المتاح على الجهاز.':undefined);
  try {
    if (!isCurrent()) return;
    if (queue && (session.offlinePunchPolicy || session.offlineSnapshot)) {
      const history=await queue.snapshot();
      const plan=offlinePunchPlan(session.offlinePunchPolicy,history,attempt.capturedAt,session.staffId);
      if (!plan) { await observe('blocked',stalePolicy[0]); feedback(stalePolicy,'error'); return; }
      attempt.kind=plan.timing.kind;
      if (plan.error) { await observe('blocked',plan.error[0]); feedback(plan.error,'error'); return; }
      if (!plan.rules.anywhere) {
        feedback(punchMessages.locating,'pending');
        try { await currentPosition(); }
        catch (error) { feedback(locationReason(error),'error'); return; }
        const error=offlinePositionError(plan.rules.sites,coords);
        if (error) { await observe('blocked',error[0]); feedback(error,'error'); return; }
      }
      if (!isCurrent()) return;
      const {kind,shiftStart,shiftEnd,flexible}=plan.timing;
      try {
        await queue.enqueue({id:attempt.attemptId,capturedAt:attempt.capturedAt,kind,shiftStart,shiftEnd,flexible,
          latitude:coords?.latitude,longitude:coords?.longitude,accuracy:coords?.accuracy});
      } catch {
        await observe('failed',storageFailure[0]); feedback(storageFailure,'error'); return;
      }
      await observe('queued');
      if (isCurrent()) await onQueued();
      return;
    }
    if (session.offlineSnapshot) { await observe('blocked',punchMessages.offline[0]); feedback(punchMessages.offline,'error'); return; }
    const timing=punchTiming(session.punchWindows ?? [],attempt.capturedAt,session.nextPunch,session.openShiftStart,session.lastFlexiblePunch);
    attempt.kind=timing.kind;
    if (!session.punchFromAnywhere&&!session.hasLocations) await observe('blocked',punchMessages.noLocation[0]);
    const result=await submitPunch({
      timing,nextPunch:session.nextPunch,hasLocations:session.hasLocations,anywhere:session.punchFromAnywhere,online:true,
      locate:currentPosition,feedback,
      send:async values=>{
        if (!isCurrent()) throw new Error('Account changed');
        let response;
        try { response=await send({...values,attemptId:attempt.attemptId,queuedStaffId:session.staffId}); }
        catch (error) { await observe('failed',punchMessages.uncertain[0]); throw error; }
        if (!response.ok || response.saved!==true) {
          const reason=response.status>=500?null:response.error;
          await observe('failed',reason || punchMessages.uncertain[0]);
        }
        return {...response,httpStatus:response.status};
      }
    });
    if (result?.saved && isCurrent()) await onSaved();
  } catch {
    await observe('failed',punchMessages.uncertain[0]);
    feedback(punchMessages.uncertain,'error');
  }
}
