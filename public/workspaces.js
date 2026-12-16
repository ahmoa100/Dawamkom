import {attachTicketMentions} from './ticket-mentions.js';
import {sendWithRetry, optimisticAction} from './optimistic-save.js';
import {readFiles} from './employee-follow-up.js';
import {runTicketWorkflowAction,ticketStageLabel,ticketTime,ticketWorkflowButtons} from './ticket-workflow-view.js';

const params = new URLSearchParams(location.search);
const prefix = location.pathname.replace(/\/team-boards\/?$/, '');
const employee = params.get('audience') === 'employee';
if (!employee) document.documentElement.dataset.stitchWorkspace = '';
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
  back.href = employee ? prefix + '/employee' : prefix + '/';
  back.hidden = window.top !== window;
}
function mountWorkspaceTabs() {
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
    if (current?.canAssign && !assigneeLoaded) void loadAssignees();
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
  const assigneeField=make('section','workspace-assignee');
  assigneeField.hidden=true;
  const assignee=make('input');
  assignee.type='hidden';assignee.name='assigneeId';
  const picker=make('details');
  const self=label('أنا','Me');
  const selected=make('summary','',self);
  const finder=make('input');finder.type='search';finder.placeholder=label('ابحث باسم الموظف','Search by employee name');
  const peopleList=make('div','workspace-assignee-list');
  const peopleStatus=make('p','muted');peopleStatus.setAttribute('role','status');
  picker.append(selected,field(label('أسماء الموظفين','Employees'),finder),peopleList,peopleStatus);
  assigneeField.append(make('strong','',label('إسناد إلى','Assign to')),assignee,picker);
  let assigneeLoaded=false,assigneeTimer,assigneeReading;
  function selectAssignee(person){
    assignee.value=person?.id??'';
    selected.textContent=person?(english?(person.nameEn||person.name):person.name):self;
    picker.open=false;
    selected.focus();
  }
  async function loadAssignees(directoryPage=1){
    assigneeReading?.abort();
    const controller=new AbortController();
    assigneeReading=controller;
    peopleStatus.textContent=label('جارٍ تحميل الأسماء…','Loading names…');
    try{
      const {people,page:loadedPage,hasMore}=await request(null,controller.signal,{directory:'assignees',search:finder.value,page:directoryPage});
      if(assigneeReading!==controller)return;
      assigneeLoaded=true;
      const choose=person=>button(english?(person.nameEn||person.name):person.name,()=>selectAssignee(person));
      peopleList.replaceChildren(button(self,()=>selectAssignee(null)),...people.map(choose));
      if(loadedPage>1)peopleList.append(button(label('السابق','Previous'),()=>loadAssignees(loadedPage-1)));
      if(hasMore)peopleList.append(button(label('التالي','Next'),()=>loadAssignees(loadedPage+1)));
      peopleStatus.textContent=people.length?'':label('لا توجد أسماء مطابقة.','No matching employees.');
    }catch{
      if(!controller.signal.aborted)peopleStatus.replaceChildren(button(label('إعادة تحميل الأسماء','Retry loading names'),()=>loadAssignees(directoryPage)));
    }
  }
  finder.oninput=()=>{
    assigneeReading?.abort();
    clearTimeout(assigneeTimer);
    assigneeTimer=setTimeout(loadAssignees,180);
  };
  error.setAttribute('role', 'alert');
  const submit = make('button', 'primary', label('حفظ المهمة', 'Save task'));
  submit.type = 'submit';
  form.append(field(label('عنوان المهمة', 'Task title'), taskTitle), assigneeField,field(label('تاريخ الاستحقاق · اختياري', 'Due date · optional'), due),
    field(label('ملاحظات · اختياري', 'Notes · optional'), description), error, submit);
  composer.append(composerHeader, form);
  document.body.append(composer);

  async function request(payload, signal, extra={}) {
    const searchParams = new URLSearchParams({ space: 'tasks', view, page: String(page), q: query });
    if (employee) searchParams.set('audience', 'employee');
    for(const [key,value] of Object.entries(extra))searchParams.set(key,String(value));
    // Saves are retried quietly; reads keep their single short attempt.
    const response = payload
      ? await sendWithRetry(prefix + '/api/team-boards?' + searchParams, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), ...(signal ? {signal} : {}),
      }, {timeout: 15000})
      : await fetch(prefix + '/api/team-boards?' + searchParams, {
        cache: 'no-store',
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(15000),
      });
    const data = await response.json();
    if (!response.ok) throw Object.assign(Error(data.error),{status:response.status});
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
      assigneeField.hidden=!result.canAssign;
      if(composer.open&&result.canAssign&&!assigneeLoaded)void loadAssignees();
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
    if(task.kind==='assigned'){
      const link=make('a','workspace-task-title');
      link.href=workspaceLink({space:'tasks',taskId:task.id});
      link.append(title);
      link.onclick=event=>{
        if(event.button!==0||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
        event.preventDefault();
        openTask(task.id);
      };
      row.append(make('span','workspace-task-project-marker'));
      info.append(link);
      meta.append(make('span','workspace-task-stage',ticketStageLabel(task.stage,label)));
      if(task.joined)meta.append(make('span','',label('مشارك في الدردشة','Chat participant')));
      else if(task.assigneeName)meta.append(make('span','',english?task.assigneeNameEn:task.assigneeName));
    }else if(task.kind==='followup-ticket'){
      const link=make('a','workspace-task-title');
      link.href=prefix+'/employee?'+new URLSearchParams({followUpTicket:task.id});
      link.append(title);
      info.append(link);
      meta.append(make('span','workspace-task-stage',ticketStageLabel(task.stage,label)),
        make('span','',label('مركز المتابعة','Follow-up centre')));
      row.append(make('span','workspace-task-project-marker'));
    }else if (task.kind === 'project') {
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
      // The tick changes at once; the save follows quietly in the background.
      const complete = button(task.completedAt ? '↶' : '✓', () => {
        if (pending.has(task.id)) return;
        pending.add(task.id);
        const completing = !task.completedAt;
        optimisticAction({
          apply: () => {
            complete.textContent = completing ? '↶' : '✓';
            complete.classList.toggle('workspace-task-open', !completing);
            row.toggleAttribute('data-completed', completing);
            return () => {
              complete.textContent = completing ? '✓' : '↶';
              complete.classList.toggle('workspace-task-open', completing);
              row.toggleAttribute('data-completed', !completing);
            };
          },
          send: async () => {
            try { return await request({ operation: 'set-personal-completed', id: task.id, completed: completing }); }
            catch (failure) { throw Object.assign(failure, {retryable: !failure.status || failure.status >= 500}); }
          },
          onSaved: () => {
            status.textContent = completing ? label('أُنجزت المهمة.', 'Task completed.') : label('أُعيد فتح المهمة.', 'Task reopened.');
            void load();
          },
          failureMessage: failure => failure.message || label('تعذّر تحديث المهمة.', 'Could not update the task.'),
        }).catch(() => {}).finally(() => pending.delete(task.id));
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
    assigneeField.inert=true;
    try {
      await request({ operation: 'create-personal', id: creationId, ...draft });
      form.reset();
      if(current?.canAssign)selectAssignee(null);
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
      assigneeField.inert=false;
      submit.disabled = false;
      submit.textContent = label('حفظ المهمة', 'Save task');
    }
  };
  taskTitle.oninput = () => taskTitle.setCustomValidity('');

  function openTask(id){
    const dialog=make('dialog','flow-drawer workspace-task-detail');
    const header=make('header','flow-drawer-head');
    const heading=make('h3','',label('تفاصيل المهمة','Task details'));
    heading.id='workspace-task-detail-title';
    dialog.setAttribute('aria-labelledby',heading.id);
    const close=button('×',()=>dialog.close());close.setAttribute('aria-label',label('إغلاق','Close'));
    header.append(heading,close);
    const body=make('div','workspace-task-detail-body');
    const facts=make('section','workspace-task-facts');
    const actions=make('div','workspace-task-action-bar');
    const feedback=make('p','muted');feedback.setAttribute('role','status');
    const chat=make('section','workspace-task-chat');
    const messages=make('div','workspace-task-messages');
    chat.append(make('h4','',label('الدردشة','Chat')),messages);
    const reply=make('form','workspace-task-reply');
    const message=make('textarea');message.rows=2;message.maxLength=2000;
    const replyTools=make('div','workspace-task-reply-tools');
    const attachments=make('div','workspace-task-attachments');
    const fileInput=make('input');
    fileInput.type='file';fileInput.multiple=true;fileInput.hidden=true;
    fileInput.accept='application/pdf,image/png,image/jpeg';
    const attach=button(label('إرفاق ملفات','Attach files'),()=>fileInput.click());
    attach.title=label('PDF أو PNG أو JPEG، حتى ٢ ميجابايت لكل ملف','PDF, PNG or JPEG, up to 2 MB per file');
    const mention=button('@',()=>{
      message.focus();
      message.setRangeText(message.selectionStart?' @':'@',message.selectionStart,message.selectionEnd,'end');
      message.dispatchEvent(new Event('input',{bubbles:true}));
    });
    mention.setAttribute('aria-label',label('الإشارة إلى موظف','Mention an employee'));
    const send=make('button','primary',label('إرسال','Send'));send.type='submit';
    const replyStatus=make('p','muted');replyStatus.setAttribute('role','status');
    const replyOptions=make('div');
    replyOptions.append(mention,attach,fileInput);
    replyTools.append(replyOptions,send);
    reply.append(field(label('الرسالة','Message'),message),attachments,replyTools,replyStatus);
    reply.hidden=true;
    chat.append(reply);
    body.append(facts,actions,feedback,chat);
    chat.hidden=true;
    dialog.append(header,body);
    document.body.append(dialog);
    dialog.showModal();
    const chatTimer=setInterval(()=>{
      if(task&&document.visibilityState==='visible'&&!writing&&!updating&&!document.querySelector('.workspace-task-action-dialog[open]'))
        void refresh(true).catch(()=>{});
    },15000);
    dialog.addEventListener('close',()=>{
      clearInterval(chatTimer);
      dialog.remove();
      if(params.get('taskId')===id)history.replaceState(history.state,'',workspaceLink({space:'tasks'}));
    },{once:true});
    let task,messageId,writing=false,updating=false,files=[];
    function renderFiles(){
      attachments.replaceChildren(...files.map((file,index)=>{
        const row=make('div');
        const name=make('bdi','',file.name);
        const remove=button('×',()=>{files=files.filter((_,i)=>i!==index);renderFiles();attach.focus();});
        remove.disabled=writing;
        remove.setAttribute('aria-label',label('إزالة ','Remove ')+file.name);
        row.append(name,remove);
        return row;
      }));
    }
    fileInput.onchange=()=>{
      const next=[...files,...fileInput.files];
      fileInput.value='';
      if(next.length>3){
        replyStatus.textContent=label('اختر ثلاثة مرفقات كحد أقصى.','Choose up to three attachments.');
        return;
      }
      if(next.some(file=>file.size>2*1024*1024||!['application/pdf','image/png','image/jpeg'].includes(file.type))){
        replyStatus.textContent=label('اختر PDF أو صورة PNG أو JPEG حتى ٢ ميجابايت لكل ملف.','Choose PDF, PNG or JPEG files up to 2 MB each.');
        return;
      }
      files=next;replyStatus.textContent='';renderFiles();
    };
    const mentions=attachTicketMentions(message,async search=>(await request(null,null,{taskId:id,directory:'mentions',search,page:1})).people,
      person=>english?(person.nameEn||person.name):person.name,{searchDirectory:true});
    async function refresh(checkForChanges=false){
      const result=await request(null,null,{taskId:id,...(checkForChanges?{since:task.version}:{})});
      if(!dialog.open||result.unchanged||result.version<task?.version)return;
      task=result;
      heading.textContent=task.name;
      const workflow=task.ticketWorkflow;
      facts.hidden=task.chatOnly===true;
      if(workflow){
        facts.replaceChildren(make('span','workspace-task-stage',ticketStageLabel(workflow.stage,label)));
        if(task.description)facts.append(make('p','workspace-task-notes',task.description));
        const metadata=make('dl');
        for(const [key,value] of [
          [label('إسناد إلى','Assigned to'),english?task.assigneeNameEn:task.assigneeName],
          [label('أسندها','Assigned by'),english?task.createdByNameEn:task.createdByName],
          [label('موعد التسليم','Delivery deadline'),workflow.dueAt&&ticketTime(workflow.dueAt,label)],
        ])if(value){
          const row=make('div');row.append(make('dt','',key),make('dd','',value));metadata.append(row);
        }
        facts.append(metadata);
        const delivery=workflow.submission??workflow.lastSubmission;
        if(delivery)facts.append(make('strong','',label('ملخص التسليم','Delivery summary')),make('p','workspace-task-notes',delivery.note));
        if(workflow.extension)facts.append(make('p','workspace-task-request',label('طلب تأجيل إلى ','Postponement requested until ')+ticketTime(workflow.extension.dueAt,label)+' · '+workflow.extension.reason));
        actions.innerHTML=ticketWorkflowButtons(task.workflowActions,label,updating,true);
        for(const control of actions.querySelectorAll('button'))control.onclick=async()=>{
          const operation=control.dataset.ticketOperation;
          if(['ticket-receive','ticket-approve','ticket-resume'].includes(operation)){
            try{await saveAction({operation});}catch(failure){feedback.textContent=failure.message;}
          }else runTicketWorkflowAction(operation,workflow,label,saveAction,{workspaceTask:true});
        };
      }
      messages.replaceChildren(...task.comments.map(comment=>{
        const mine=comment.by===task.viewerId;
        const article=make('article',mine?'is-mine':'');
        const name=mine?label('أنت','You'):(english?comment.actorNameEn:comment.actorName)||label('موظف سابق','Former employee');
        const meta=make('div');
        meta.append(make('strong','',name),make('time','',ticketTime(comment.at,label)));
        article.append(meta);
        if(comment.text){
          const text=make('p','',comment.text);text.dir='auto';
          article.append(text);
        }
        for(const [index,attachment] of (comment.attachments??[]).entries()){
          const url=new URLSearchParams({space:'tasks',taskId:id,commentId:comment.id,file:String(index)});
          if(employee)url.set('audience','employee');
          const link=make('a','workspace-task-file',attachment.name);
          link.href=prefix+'/api/team-boards?'+url;
          link.download=attachment.name;
          if(window.ReactNativeWebView){
            url.set('view','inline');
            link.onclick=event=>{
              event.preventDefault();
              const preview=make('dialog','workspace-task-preview');
              preview.setAttribute('aria-label',attachment.name);
              const bar=make('header','flow-drawer-head');
              bar.append(make('strong','',attachment.name),button(label('إغلاق','Close'),()=>preview.close()));
              const frame=make('iframe');
              frame.title=attachment.name;frame.src=prefix+'/api/team-boards?'+url;
              preview.append(bar,frame);
              document.body.append(preview);
              preview.addEventListener('close',()=>preview.remove(),{once:true});
              preview.showModal();
            };
          }
          link.dir='auto';
          article.append(link);
        }
        return article;
      }));
      if(!task.comments.length)messages.append(make('p','muted',label('لا توجد رسائل بعد.','No messages yet.')));
      reply.hidden=!task.canReply;
      mention.hidden=!task.canInvite;
      chat.hidden=false;
    }
    async function saveAction(payload){
      if(updating)throw Error(label('جارٍ حفظ إجراء آخر.','Another action is being saved.'));
      updating=true;
      actions.querySelectorAll('button').forEach(control=>control.disabled=true);
      feedback.textContent=label('جارٍ الحفظ…','Saving…');
      try{
        await request({...payload,itemId:id,expectedVersion:task.version});
        feedback.textContent=label('تم الحفظ.','Saved.');
        try{await refresh();}catch{feedback.textContent=label('تم الحفظ. تعذّر تحديث العرض.','Saved. The view could not be refreshed.');}
        void load();
      }catch(failure){
        feedback.textContent=failure.message;
        try{await refresh();}catch{}
        throw failure;
      }finally{
        updating=false;
        actions.querySelectorAll('button').forEach(control=>control.disabled=false);
      }
    }
    reply.onsubmit=async event=>{
      event.preventDefault();
      if(writing)return;
      if(!message.value.trim()&&!files.length){
        replyStatus.textContent=label('اكتب رسالة أو أرفق ملفًا.','Write a message or attach a file.');
        return;
      }
      writing=true;
      send.disabled=true;
      message.readOnly=true;mention.disabled=attach.disabled=true;renderFiles();
      messageId??=crypto.randomUUID();
      replyStatus.textContent=label('جارٍ الإرسال…','Sending…');
      try{
        const encoded=await readFiles(files,label);
        await request({operation:'comment',itemId:id,expectedVersion:task.version,messageId,text:message.value.trim(),mentionIds:mentions(),attachments:encoded},null,{taskId:id});
        message.value='';messageId=null;files=[];
        replyStatus.textContent=label('تم الإرسال.','Sent.');
        try{await refresh();messages.lastElementChild?.scrollIntoView({block:'nearest'});}
        catch{replyStatus.textContent=label('أُرسلت الرسالة. تعذّر تحديث المحادثة.','Message sent. The chat could not be refreshed.');}
      }catch(failure){
        replyStatus.textContent=failure.message||label('تعذّر تأكيد الإرسال. حاول مرة أخرى.','Could not confirm sending. Try again.');
        if(failure.status===409)try{await refresh();}catch{}
      }finally{
        writing=false;send.disabled=false;message.readOnly=false;mention.disabled=attach.disabled=false;renderFiles();
      }
    };
    async function start(){
      feedback.textContent=label('جارٍ تحميل المهمة…','Loading task…');
      try{await refresh();feedback.textContent='';}
      catch(failure){feedback.replaceChildren(document.createTextNode(failure.message+' '),button(label('إعادة المحاولة','Retry'),start));}
    }
    const pull=button(label('تحديث الدردشة','Refresh chat'),async()=>{
      if(pull.disabled)return;
      pull.disabled=true;
      try{await refresh();replyStatus.textContent='';}catch(failure){feedback.textContent=failure.message;}
      finally{pull.disabled=false;}
    });
    chat.firstElementChild.append(pull);
    void start();
  }
  const selectedTask=params.get('taskId');
  if(selectedTask)openTask(selectedTask);
  void load();
}

if (space === 'tasks') {
  document.getElementById('workspaceTabs').remove();
  mountTasks();
} else {
  if (space === 'boards') {
    document.getElementById('workspaceTabs').remove();
    back.remove();
  } else mountWorkspaceTabs();
  try { await import('./team-boards.js'); }
  catch {
    const loadState=document.getElementById('boardLoadState');
    const message=document.getElementById('boardLoadMessage');
    const retry=document.getElementById('retryBoardLoad');
    message.textContent=label('تعذّر تشغيل أدوات اللوحة.','Could not start the board tools.');
    retry.textContent=label('إعادة تحميل الصفحة','Reload page');
    retry.onclick=()=>location.reload();
    loadState.hidden=retry.hidden=false;
  }
}
