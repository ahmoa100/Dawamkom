// Library templates expand into ordinary, editable board sections and notes.
export const boardGrid = 17;
export const boardPaperColors = [
  ['أصفر', '#ffedaa', 'Yellow'], ['مشمشي', '#ffd7aa', 'Apricot'],
  ['وردي', '#ffcce2', 'Pink'], ['بنفسجي', '#e3d5ff', 'Purple'],
  ['أزرق', '#cce8ff', 'Blue'], ['فيروزي', '#bdeee9', 'Turquoise'],
  ['أخضر', '#d2efbb', 'Green'], ['رمادي فاتح', '#e6eaef', 'Light gray'],
];
export const validBoardColor = value => typeof value === 'string' && /^#[a-f0-9]{6}$/i.test(value);
export const boardTemplates = [
  { id: 'scrum', name: ['مسار المهام', 'Task flow'], stages: [
    {name: ['قائمة المهام', 'Backlog'], paper: '#e3d5ff', notes: [
      ['جمع اقتراحات الفريق', 'Collect team suggestions'], ['مراجعة ملاحظات العملاء', 'Review customer feedback'],
      ['تحديد الأولويات', 'Prioritize requests'], ['تقدير الجهد', 'Estimate effort']]},
    {name: ['جاهز للتنفيذ', 'Ready'], paper: '#ffedaa', notes: [
      ['كتابة معايير القبول', 'Write acceptance criteria'], ['تجهيز بيانات الاختبار', 'Prepare test data'],
      ['مراجعة التصميم', 'Review the design'], ['توزيع المهام', 'Assign tasks']]},
    {name: ['قيد التنفيذ', 'In progress'], paper: '#cce8ff', notes: [
      ['بناء النموذج الأولي', 'Build the prototype'], ['تجربة المسار الرئيسي', 'Test the main flow'],
      ['معالجة الملاحظات', 'Address feedback'], ['مراجعة التغييرات', 'Review changes']]},
    {name: ['مكتمل', 'Done'], paper: '#d2efbb', notes: [
      ['اعتماد المتطلبات', 'Approve requirements'], ['تحديث دليل الفريق', 'Update the team guide'],
      ['تسليم النسخة', 'Deliver the release'], ['توثيق النتائج', 'Document outcomes']]},
  ] },
  { id: 'weekly', name: ['تخطيط أسبوعي', 'Weekly plan'], columns: 3, notes: [
    ['الأولويات', 'Priorities', '#ffedaa'], ['قيد التنفيذ', 'In progress', '#cce8ff'], ['مكتمل', 'Done', '#d2efbb'],
  ] },
  { id: 'meeting', name: ['اجتماع الفريق', 'Team meeting'], columns: 1, notes: [
    ['جدول الأعمال', 'Agenda', '#e3d5ff'], ['القرارات', 'Decisions', '#cce8ff'], ['الخطوات التالية', 'Next steps', '#bdeee9'],
  ] },
  { id: 'ideas', name: ['عصف ذهني', 'Brainstorm'], columns: 2, notes: [
    ['ما التحدي؟', 'What is the challenge?', '#ffd7aa'], ['أفكار الفريق', 'Team ideas', '#ffedaa'],
    ['ما الذي نريد تجربته؟', 'What should we try?', '#ffcce2'], ['كيف نقيس النجاح؟', 'How will we measure success?', '#bdeee9'],
  ] },
];

export const boardStickers = {
  rocket: ['🚀', 'انطلاقة', 'Rocket'],
  bulb: ['💡', 'فكرة', 'Idea'],
  target: ['🎯', 'هدف', 'Target'],
  trophy: ['🏆', 'إنجاز', 'Trophy'],
  confetti: ['🎉', 'احتفال', 'Celebration'],
  coffee: ['☕', 'استراحة', 'Coffee break'],
};

export function templateLayout(template, grid, rtl) {
  const columns = template.columns;
  const rows = Math.ceil(template.notes.length / columns);
  return {
    width: (columns * 10 + 1) * grid,
    height: (3 + rows * 7) * grid,
    notes: template.notes.map(([ar, en, paper], index) => {
      const column = index % columns;
      return {
        text: rtl ? ar : en, paper, width: 9 * grid, height: 6 * grid,
        x: (1 + (rtl ? columns - 1 - column : column) * 10) * grid,
        y: (3 + Math.floor(index / columns) * 7) * grid,
      };
    }),
  };
}


const defaultSize = {
  stroke:[120,80],line:[120,80],arrow:[120,80],text:[190,56],image:[200,160],embed:[280,180],
  note: [170, 119], table: [255, 136], comment: [187, 102],
  section: [272, 170], stamp: [51, 51], sticker: [68, 68], shape: [102, 102],
};

export function withSectionContents(items, ids) {
  const included = new Set(ids);
  const children = new Map();
  for (const item of items) {
    if (item.sectionId === undefined) continue;
    if (!children.has(item.sectionId)) children.set(item.sectionId, []);
    children.get(item.sectionId).push(item.id);
  }
  for (const id of included) {
    for (const child of children.get(id) ?? []) included.add(child);
  }
  return included;
}

export function captureTemplate(items, selectedIds) {
  const included = withSectionContents(items, selectedIds);
  const copies = structuredClone(items.filter(item => included.has(item.id)));
  const left = Math.min(...copies.map(item => item.x));
  const top = Math.min(...copies.map(item => item.y));
  for (const item of copies) {
    item.x -= left;
    item.y -= top;
    if (!included.has(item.sectionId)) delete item.sectionId;
    if (item.links) item.links = item.links.filter(link => included.has(link.target));
  }
  return copies;
}

export function libraryLayout(template, grid, rtl) {
  if (template.items) {
    const items = template.items;
    return {
      items,
      width: Math.max(...items.map(i => i.x + (i.width || defaultSize[i.type][0]))),
      height: Math.max(...items.map(i => i.y + (i.height || defaultSize[i.type][1]))),
    };
  }
  if (template.stages) {
    const count = template.stages.length;
    const stageWidth = 12 * grid;
    const items = [];
    let height = 0;
    for (const [index, stage] of template.stages.entries()) {
      const x = (rtl ? count - 1 - index : index) * (stageWidth + grid);
      const column = templateLayout({columns: 1, notes: stage.notes.map(pair => [...pair, stage.paper])}, grid, rtl);
      const sectionId = items.length + 1;
      height = Math.max(height, column.height);
      items.push({id: sectionId, type: 'section', text: stage.name[rtl ? 0 : 1], x, y: 0, width: stageWidth, height: column.height});
      for (const note of column.notes) {
        items.push({...note, id: items.length + 1, type: 'note', sectionId, x: x + grid, width: stageWidth - 2 * grid});
      }
    }
    return {items, width: count * stageWidth + (count - 1) * grid, height};
  }
  const {width, height, notes} = templateLayout(template, grid, rtl);
  const section = {id: 1, type: 'section', text: template.name[rtl ? 0 : 1], x: 0, y: 0, width, height};
  return {width, height, items: [section, ...notes.map((note, i) => ({...note, id: i+2, type: 'note', sectionId: 1}))]};
}

export function instantiateTemplate(items, position, nextId) {
  const ids = new Map(items.map(item => [item.id, nextId()]));
  const groups = new Map();
  return structuredClone(items).map(item => {
    if (item.groupId) {
      if (!groups.has(item.groupId)) groups.set(item.groupId, crypto.randomUUID());
      item.groupId = groups.get(item.groupId);
    }
    item.id = ids.get(item.id);
    item.x += position.x;
    item.y += position.y;
    if (item.sectionId !== undefined) item.sectionId = ids.get(item.sectionId);
    if (item.links) for (const link of item.links) link.target = ids.get(link.target);
    return item;
  });
}
