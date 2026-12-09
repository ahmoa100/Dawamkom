export async function deliverQueuedPunch(item, {companyId, staffId, request, isCurrent, fresh}) {
  // Older entries take their identity from the account-scoped queue key.
  if (!isCurrent() || (item.companyId != null && item.companyId !== companyId) ||
      (item.staffId != null && item.staffId !== staffId)) return;
  const receiptOf = result => {
    const {receipt} = result;
    if (!result.ok || receipt?.id !== item.id || !Number.isFinite(Date.parse(receipt.receivedAt))) return;
    if (receipt.status === 'rejected' && typeof receipt.error === 'string' ||
        receipt.status === 'accepted' && result.saved === true && Date.parse(result.punchTime) === item.capturedAt)
      return {...receipt, punchTime:result.punchTime};
  };
  if (!fresh) {
    const params = '?punchId=' + encodeURIComponent(item.id) + '&staffId=' + encodeURIComponent(staffId);
    const known = await request('punch-delivery' + params);
    if (!known.ok || known.receipt !== null) return receiptOf(known);
  }
  if (!isCurrent()) return;
  const {id, kind, capturedAt, shiftStart, shiftEnd, flexible, latitude, longitude, accuracy} = item;
  return receiptOf(await request('punch-delivery', {punchId:id, kind, capturedAt, shiftStart, shiftEnd, flexible,
    latitude, longitude, accuracy, queuedStaffId:staffId, companyId}));
}
