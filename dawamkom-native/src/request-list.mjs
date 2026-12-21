export function pendingTeamRequests(session) {
  const requests = (session.teamRequests ?? []).filter(request => request.status === 'Pending');
  const devices = (session.deviceRequests ?? []).map(request => ({
    id: request.requestId, staffId: request.staffId, employee: request.name, type: 'Browser change request',
    status: 'Pending', submittedOn: request.submittedOn, browser: true, approvalSteps: request.approvalSteps,
    approvalIndex: request.approvalIndex, approvalCount: request.approvalCount,
  }));
  return requests.concat(devices);
}

export function currentTeamLeave(session) {
  if (!session.canReviewTeam || session.offlineSnapshot || !session.today) return [];
  // The server includes approved leave separately from pending requests in this feed.
  // The request history is capped, so a still-active leave may be absent from it.
  const byEmployee = new Map();
  for (const request of session.teamRequests ?? []) {
    if (request.status !== 'Approved' || !request.staffId || !request.date ||
        request.date > session.today || (request.end ?? request.date) < session.today ||
        byEmployee.has(request.staffId)) continue;
    byEmployee.set(request.staffId, request);
  }
  return [...byEmployee.values()];
}

export function requestListForScope(session, scope) {
  const teamPending = pendingTeamRequests(session);
  const teamHistory = session.teamRequestHistory ?? [];
  const canViewTeam = Boolean(session.canReviewTeam || teamPending.length || teamHistory.length);
  const team = scope === 'team' && canViewTeam;
  let rows = teamHistory;
  if (!team) {
    const personal = new Map((session.ownRequests ?? []).map(request => [request.id, request]));
    // The history is capped at 30. The home feed includes every pending personal request.
    for (const request of session.homeRequests ?? []) {
      if (request.status === 'Pending' && !personal.has(request.id)) personal.set(request.id, request);
    }
    rows = [...personal.values()];
  }
  return {
    team, canViewTeam,
    pending: team ? teamPending : rows.filter(request => request.status === 'Pending'),
    approved: rows.filter(request => request.status === 'Approved'),
    declined: rows.filter(request => request.status === 'Declined'),
  };
}
