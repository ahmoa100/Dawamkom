const params = new URLSearchParams(location.search);
const prefix = location.pathname.replace(/\/team-boards\/?$/, '');
const employee = params.get('audience') === 'employee';
const space = !params.has('board') && params.get('space') === 'tasks' ? 'tasks'
  : params.get('space') === 'workflow' ? 'workflow' : 'boards';
let english = false;
try { english = localStorage.getItem(employee ? 'dawamkom-employee-language' : 'dawamak-language') === 'en'; }
catch { /* Keep the default language when storage is unavailable. */ }
const label = (ar, en) => english ? en : ar;
const make = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};
const button = (text, action, className) => {
  const control = make('button', className, text);
  control.type = 'button';
  control.onclick = action;
  return control;
};
function workspaceLink(values) {
  const query = new URLSearchParams(values);
  if (employee) query.set('audience', 'employee');
  return prefix + '/team-boards?' + query;
}

document.documentElement.lang = label('ar', 'en');
document.documentElement.dir = label('rtl', 'ltr');
document.querySelector('.workspace-head h1').textContent = label('مساحات العمل', 'Workspaces');
const back = document.getElementById('back');
back.textContent = label('العودة إلى حسابي', 'Back to my account');
if (prefix) {
  back.href = employee ? prefix + '/employee#view/more' : prefix + '/';
  back.hidden = window.top !== window;
}
const tabs = document.getElementById('workspaceTabs');
tabs.setAttribute('aria-label', label('مساحات العمل', 'Workspaces'));
for (const [key, name] of [
  ['boards', label('لوحات', 'Boards')], ['tasks', label('مهام', 'Tasks')], ['workflow', label('مشاريع', 'Projects')],
]) {
  const tab = make('a', '', name);
  tab.href = workspaceLink({ space: key });
  tab.dataset.workspaceSpace = key;
  if (key === space) tab.setAttribute('aria-current', 'page');
  tab.onclick = event => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const saving = window.dawamkomFinishBoardEdits?.();
    if (!saving) return;
    event.preventDefault();
    void saving.then(() => location.assign(tab.href));
  };
  tabs.append(tab);
}

function mountTasks() {
  document.title = label('مهام | دوامكم', 'Tasks | Dawamkom');
  document.documentElement.classList.add('workspace-tasks-page');
  document.getElementById('boardLayout').hidden = true;
  const root = document.getElementById('workspaceTasks');
  root.hidden = false;
  let view = 'all', page = 1, query = '', current, reading, searchTimer, saving = false, creationId;
  const pending = new Set();
  const filters = [
    ['all', label('الكل', 'All')], ['personal', label('مستقلة', 'Standalone')],
    ['projects', label('من المشاريع', 'From projects')], ['completed', label('منجزة', 'Completed')],
  ];
  const heading = make('div', 'workspace-tasks-heading');
  const title = make('h2', '', label('مهامي', 'My tasks'));
  const resultCount = make('p', 'muted');
  resultCount.setAttribute('role', 'status');
  const identity = make('div');
  identity.append(title, resultCount);
  const add = button(label('+ مهمة', '+ Task'), () => {
    if (!composer.open) composer.show();
    taskTitle.focus();
  }, 'primary');
  heading.append(identity, add);
  const tools = make('div', 'workspace-task-controls');
  const views = make('div', 'workspace-task-views');
  for (const [key, name] of filters) {
    const filter = button(name, () => {
      view = key;
      page = 1;
      for (const control of views.children) control.setAttribute('aria-pressed', String(control.dataset.view === view));
      void load();
    });
    filter.dataset.view = key;
    filter.setAttribute('aria-pressed', String(key === view));
    views.append(filter);
  }
  const search = make('input', 'flow-search');
  search.type = 'search';
  search.placeholder = label('بحث في المهام', 'Search tasks');
  search.setAttribute('aria-label', search.placeholder);
  search.oninput = () => {
    clearTimeout(searchTimer);
    query = search.value;
    page = 1;
    reading?.abort();
    searchTimer = setTimeout(load, 220);
  };
  tools.append(views, search);
  const status = make('p', 'workspace-task-status');
  status.setAttribute('role', 'status');
  const list = make('div', 'workspace-task-list');
  const pager = make('div', 'workspace-task-pager');
  root.append(heading, tools, status, list, pager);

  const composer = make('dialog', 'flow-drawer workspace-task-composer');
  composer.setAttribute('aria-labelledby', 'workspace-task-composer-title');
  const composerHeader = make('header', 'flow-drawer-head');
  const composerTitle = make('h3', '', label('مهمة مستقلة جديدة', 'New standalone task'));
  composerTitle.id = 'workspace-task-composer-title';
  const close = button('×', () => composer.close());
  close.setAttribute('aria-label', label('إغلاق', 'Close'));
  composerHeader.append(composerTitle, close);
  composer.onkeydown = event => { if (event.key === 'Escape') composer.close(); };
  const form = make('form', 'flow-form');
  const taskTitle = make('input');
  taskTitle.name = 'title'; taskTitle.maxLength = 240; taskTitle.required = true;
  const due = make('input'); due.name = 'due'; due.type = 'date';
  const description = make('textarea'); description.name = 'description'; description.rows = 3; description.maxLength = 1000;
  function field(name, input) {
    const wrap = make('label', 'flow-field');
    wrap.append(make('span', '', name), input);
    return wrap;
  }
  const error = make('p', 'flow-error');
  error.setAttribute('role', 'alert');
  const submit = make('button', 'primary', label('حفظ المهمة', 'Save task'));
  submit.type = 'submit';
  form.append(field(label('عنوان المهمة', 'Task title'), taskTitle), field(label('تاريخ الاستحقاق · اختياري', 'Due date · optional'), due),
    field(label('ملاحظات · اختياري', 'Notes · optional'), description), error, submit);
  composer.append(composerHeader, form);
  document.body.append(composer);

  async function request(payload, signal) {
    const searchParams = new URLSearchParams({ space: 'tasks', view, page: String(page), q: query });
    if (employee) searchParams.set('audience', 'employee');
    const response = await fetch(prefix + '/api/team-boards?' + searchParams, {
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(15000),
      ...(payload ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) } : {}),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error);
    return data;
  }
  function showReadError() {
    list.setAttribute('aria-busy', 'false');
    status.replaceChildren(document.createTextNode(label('تعذّر تحميل المهام.', 'Could not load tasks.')), button(label('إعادة المحاولة', 'Retry'), load));
  }
  async function load() {
    reading?.abort();
    const controller = new AbortController();
    reading = controller;
    list.setAttribute('aria-busy', 'true');
    if (!current) status.textContent = label('جارٍ تحميل المهام…', 'Loading tasks…');
    try {
      const result = await request(null, controller.signal);
      if (reading !== controller) return;
      current = result;
      page = result.page;
      if (status.querySelector('button') || status.textContent === label('جارٍ تحميل المهام…', 'Loading tasks…')) status.textContent = '';
      render(result);
    } catch (failure) {
      if (reading === controller && !controller.signal.aborted) showReadError();
    } finally {
      if (reading === controller) {
        reading = null;
        list.setAttribute('aria-busy', 'false');
      }
    }
  }
  function taskRow(task, today) {
    const row = make('article', 'workspace-task-row');
    const title = make('strong', '', task.title);
    const info = make('div', 'workspace-task-info');
    const meta = make('div', 'workspace-task-meta');
    if (task.kind === 'project') {
      const link = make('a', '', task.project);
      link.href = workspaceLink({ space: 'workflow', board: task.projectId, task: String(task.id) });
      const taskLink = make('a', 'workspace-task-title');
      taskLink.href = link.href;
      taskLink.append(title);
      info.append(taskLink);
      meta.append(link);
      if (task.stage) meta.append(make('span', '', task.stage));
      row.append(make('span', 'workspace-task-project-marker'));
    } else {
      const complete = button(task.completedAt ? '↶' : '✓', async () => {
        if (pending.has(task.id)) return;
        pending.add(task.id);
        complete.disabled = true;
        try {
          await request({ operation: 'set-personal-completed', id: task.id, completed: !task.completedAt });
          pending.delete(task.id);
          status.textContent = task.completedAt ? label('أُعيد فتح المهمة.', 'Task reopened.') : label('أُنجزت المهمة.', 'Task completed.');
          await load();
        } catch (failure) {
          status.textContent = failure.message || label('تعذّر تحديث المهمة. حاول مرة أخرى.', 'Could not update the task. Try again.');
        } finally {
          pending.delete(task.id);
          if (complete.isConnected) complete.disabled = false;
        }
      }, 'workspace-task-complete');
      if (!task.completedAt) complete.classList.add('workspace-task-open');
      complete.disabled = pending.has(task.id);
      complete.setAttribute('aria-label', (task.completedAt ? label('إعادة فتح ', 'Reopen ') : label('إنجاز ', 'Complete ')) + task.title);
      row.append(complete);
      info.append(title);
      meta.append(make('span', '', label('مهمة مستقلة', 'Standalone')));
    }
    if (task.description) info.append(make('p', 'workspace-task-description', task.description));
    info.append(meta);
    row.append(info);
    if (task.due) {
      const formatted = new Intl.DateTimeFormat(label('ar-SA-u-ca-gregory', 'en-GB'), { month: 'short', day: 'numeric', timeZone: 'UTC' });
      const time = make('time', 'workspace-task-due', formatted.format(new Date(task.due + 'T12:00:00Z')));
      time.dateTime = task.due;
      if (!task.completedAt && task.due < today) time.classList.add('workspace-task-overdue');
      row.append(time);
    }
    return row;
  }
  function render(data) {
    if (!data) return;
    const numbers = new Intl.NumberFormat(label('ar-SA', 'en'));
    resultCount.textContent = label('النتائج ', 'Results ') + numbers.format(data.total);
    list.replaceChildren();
    if (!data.tasks.length) list.append(make('p', 'workspace-task-empty', query
      ? label('لا توجد مهام مطابقة للبحث.', 'No matching tasks.')
      : label('لا توجد مهام في هذا العرض.', 'There are no tasks in this view.')));
    const groups = new Map();
    for (const task of data.tasks) {
      const name = task.completedAt ? label('منجزة', 'Completed') : !task.due ? label('بلا موعد', 'No due date')
        : task.due < data.today ? label('متأخرة', 'Overdue') : task.due === data.today ? label('اليوم', 'Today') : label('قادمة', 'Upcoming');
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(task);
    }
    for (const [name, tasks] of groups) {
      const section = make('section', 'workspace-task-group');
      section.append(make('h3', '', name), ...tasks.map(task => taskRow(task, data.today)));
      list.append(section);
    }
    pager.replaceChildren();
    if (data.pages > 1) {
      const previous = button(label('السابق', 'Previous'), () => { page = data.page - 1; void load(); });
      const next = button(label('التالي', 'Next'), () => { page = data.page + 1; void load(); });
      previous.disabled = data.page === 1;
      next.disabled = data.page === data.pages;
      pager.append(previous, make('bdi', '', numbers.format(data.page) + ' / ' + numbers.format(data.pages)), next);
    }
  }
  form.onsubmit = async event => {
    event.preventDefault();
    if (saving) return;
    if (!taskTitle.value.trim()) {
      taskTitle.setCustomValidity(label('اكتب عنوان المهمة.', 'Enter a task title.'));
      taskTitle.reportValidity();
      return;
    }
    creationId ??= crypto.randomUUID();
    saving = true;
    error.textContent = '';
    submit.disabled = true;
    submit.textContent = label('جارٍ الحفظ…', 'Saving…');
    const draft = Object.fromEntries(new FormData(form));
    for (const input of [taskTitle, due, description]) input.readOnly = true;
    try {
      await request({ operation: 'create-personal', id: creationId, ...draft });
      form.reset();
      creationId = null;
      composer.close();
      status.textContent = label('حُفظت المهمة.', 'Task saved.');
      await load();
    } catch (failure) {
      const message = failure.name === 'TimeoutError' || failure instanceof TypeError
        ? label('تعذّر تأكيد الحفظ. أعد المحاولة من نفس النموذج.', 'Save could not be confirmed. Retry from this form.') : failure.message;
      error.textContent = message;
      if (!composer.open) status.textContent = message;
    } finally {
      saving = false;
      for (const input of [taskTitle, due, description]) input.readOnly = false;
      submit.disabled = false;
      submit.textContent = label('حفظ المهمة', 'Save task');
    }
  };
  taskTitle.oninput = () => taskTitle.setCustomValidity('');
  void load();
}

if (space === 'tasks') mountTasks();
else await import('./team-boards.js');
