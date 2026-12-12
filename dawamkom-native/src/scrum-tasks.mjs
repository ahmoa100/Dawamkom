export function assignedScrumTasks(payload, staffId) {
  if (!payload?.ok || !staffId || payload.actor?.id !== staffId || !Array.isArray(payload.boards)) {
    throw new Error('Could not read this employee’s Task Flow boards.');
  }
  const assigned = [];
  for (const board of payload.boards) {
    if (board.space !== 'workflow' || !['owner', 'edit', 'view'].includes(board.access)) continue;
    const sections = new Map(board.items.filter(item => item.type === 'section').map(item => [item.id, item.text]));
    for (const item of board.items) {
      if (item.type !== 'note' || item.flowTask?.assigneeId !== staffId) continue;
      assigned.push({key: JSON.stringify([board.id, item.id]), title: item.text, board: board.name,
        stage: sections.get(item.sectionId), due: item.flowTask.due});
    }
  }
  return assigned;
}
