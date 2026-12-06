import {renderTaskSchedule,stageColor} from './task-flow-schedule.js';

export function createTaskFlow({root,label,board,people,actor,save,refresh,invite,newProject}) {
  let mode='board', mine=false, query='', dragging=null, openedBoard, schedule={};
  const el=(tag,cls,text)=>{
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(text!==undefined)node.textContent=text;
    return node;
  };
  const action=(text,fn,cls)=>{
    const node=el('button',cls,text);
    node.type='button';
    node.addEventListener('click',fn);
    return node;
  };
  const message=el('p','flow-status');
  message.id='flow-status';
  message.setAttribute('role','status');
  const moveStatus=el('p','flow-move-status');
  moveStatus.setAttribute('role','status');
  const drawer=el('dialog','flow-drawer');
  document.body.append(drawer);
  const editable=b=>['owner','edit'].includes(b?.access);
  const priorityNames=()=>({'':label('بدون أولوية','No priority'),low:label('منخفضة','Low'),normal:label('متوسطة','Medium'),high:label('عالية','High')});
  const members=b=>people().filter(p=>p.id===b.ownerId||b.members.some(m=>m.id===p.id&&m.access!=='none'));
  const displayPerson=id=>people().find(p=>p.id===id)?.name||label('عضو سابق','Former member');
  const shortDate=iso=>new Intl.DateTimeFormat(label('ar-SA-u-ca-gregory','en'),{month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(iso+'T12:00:00Z'));
  const sections=b=>b.items.filter(i=>i.type==='section');
  const select=(choices,value)=>{
    const field=el('select');
    for(const [key,name] of choices)field.add(new Option(name,key));
    field.value=value;
    return field;
  };
  function showDialog(title,content){
    const heading=el('h3','',title);
    heading.id='flow-dialog-title';
    const top=el('header','flow-drawer-head');
    const close=action('×',()=>drawer.close());
    close.setAttribute('aria-label',label('إغلاق','Close'));
    top.append(heading,close);
    drawer.setAttribute('aria-labelledby',heading.id);
    drawer.replaceChildren(top,content);
    drawer.showModal();
  }
  function dataFor(task){
    return {title:task?.text??'',description:'',assigneeId:'',start:'',due:'',predecessorId:null,priority:'',...task?.flowTask};
  }
  function details(b,task,stageId){
    const values=dataFor(task), form=el('form','flow-form');
    const fields={};
    function field(key,name,input){
      const wrapper=el('label','flow-field');
      wrapper.append(el('span','',name),input);
      form.append(wrapper);
      fields[key]=input;
      input.disabled=!editable(b);
    }
    const title=el('input');
    title.required=true;title.maxLength=4000;title.value=values.title;
    field('title',label('اسم المهمة','Task name'),title);
    const stage=select(sections(b).map(s=>[s.id,s.text]),stageId);
    field('stageId',label('المرحلة','Stage'),stage);
    const choices=members(b).map(p=>[p.id,p.name]);
    if(values.assigneeId&&!choices.some(([id])=>id===values.assigneeId))choices.push([values.assigneeId,displayPerson(values.assigneeId)]);
    field('assigneeId',label('المسؤول','Assignee'),select([['',label('غير مسندة','Unassigned')],...choices],values.assigneeId));
    const start=el('input');start.type='date';start.value=values.start;
    field('start',label('تاريخ البدء','Start date'),start);
    const due=el('input');due.type='date';due.value=values.due;due.min=start.value;
    field('due',label('تاريخ الاستحقاق','Due date'),due);
    start.addEventListener('input',()=>{due.min=start.value;});
    const predecessors=b.items.filter(item=>item.type==='note'&&item.id!==task?.id);
    field('predecessorId',label('المهمة السابقة','Predecessor'),select(
      [['',label('بدون تبعية','No dependency')],...predecessors.map(item=>[item.id,dataFor(item).title])],
      values.predecessorId??''));
    field('priority',label('الأولوية','Priority'),select(Object.entries(priorityNames()),values.priority));
    const description=el('textarea');description.rows=4;description.maxLength=4000;description.value=values.description;
    field('description',label('الوصف','Description'),description);
    const error=el('p','flow-error');error.setAttribute('role','alert');
    const submit=el('button','primary',label('حفظ','Save'));
    submit.type='submit';
    const creationKey=task?undefined:crypto.randomUUID();
    let version=b.version;
    if(editable(b))form.append(error,submit);
    form.onsubmit=async event=>{
      event.preventDefault();
      if(!editable(board())||board().id!==b.id||submit.disabled)return;
      const payload=Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,input.value]));
      if(!payload.title.trim()){title.setCustomValidity(label('اكتب اسم المهمة','Enter a task name'));title.reportValidity();return;}
      submit.disabled=true;error.textContent='';
      try{
        await save({...payload,predecessorId:payload.predecessorId?Number(payload.predecessorId):null,
          stageId:Number(stage.value),operation:'flow-task',id:b.id,taskId:task?.id,creationKey,version});
        drawer.close();
      }catch(failure){
        error.textContent=failure.message;
        if(failure.httpStatus===409){
          try{
            await refresh();
            const latest=board(), saved=latest?.items.find(item=>item.id===task?.id);
            if(latest?.id===b.id && (!task || (saved && saved.sectionId===task.sectionId &&
                JSON.stringify(dataFor(saved))===JSON.stringify(values))))version=latest.version;
            else error.textContent=label('عدّل زميل هذه المهمة. نصك محفوظ هنا للنسخ. افتح المهمة مجددًا لمراجعة النسخة الأحدث.','A teammate changed this task. Copy your draft and reopen the task to review their changes.');
          }catch(readError){error.textContent=readError.message;}
        }
      }finally{submit.disabled=false;}
    };
    title.oninput=()=>title.setCustomValidity('');
    showDialog(task?label('تفاصيل المهمة','Task details'):label('مهمة جديدة','New task'),form);
    if(editable(b))title.focus();
  }
  function share(b){
    const options=people().filter(p=>p.id!==b.ownerId&&!b.members.some(m=>m.id===p.id&&m.access!=='none'));
    const container=el('div','flow-form');
    if(options.length){
      const field=select(options.map(p=>[p.id,p.name]),options[0].id);
      field.setAttribute('aria-label',label('عضو الفريق','Team member'));
      container.append(field,action(label('دعوة للمشاهدة','Invite to view'),()=>{
        invite(b.id,options.find(p=>p.id===field.value));drawer.close();
      },'primary'));
    }else container.append(el('p','',label('جميع أعضاء الفريق لديهم وصول.','All team members already have access.')));
    showDialog(label('مشاركة المشروع','Share project'),container);
  }
  function card(b,task){
    const item=action('',()=>details(b,task,task.sectionId),'flow-card');
    const data=dataFor(task);
    item.dataset.task=task.id;
    item.setAttribute('aria-label',data.title);
    item.append(el('strong','flow-name',data.title));
    const meta=el('span','flow-card-meta');
    if(data.priority){
      const tag=el('span','flow-priority',priorityNames()[data.priority]);tag.dataset.priority=data.priority;meta.append(tag);
    }
    if(data.due){const date=el('time','flow-date',shortDate(data.due));date.dateTime=data.due;date.title=data.due;meta.append(date);}
    if(data.assigneeId){
      const name=displayPerson(data.assigneeId);
      meta.append(el('span','flow-person',name));
    }
    if(meta.childNodes.length)item.append(meta);
    if(editable(b)){
      item.draggable=true;
      item.ondragstart=e=>{
        dragging={b,task};moveStatus.textContent='';
        e.dataTransfer.setData('text/plain',String(task.id));e.dataTransfer.effectAllowed='move';
        requestAnimationFrame(()=>{if(dragging?.task===task)item.classList.add('flow-card-dragging');});
      };
      item.ondragend=()=>{
        dragging=null;
        item.classList.remove('flow-card-dragging');
        root.querySelectorAll('.drop-target,.flow-drop-after,.flow-drop-before')
          .forEach(node=>node.classList.remove('drop-target','flow-drop-after','flow-drop-before'));
      };
    }
    return item;
  }
  function draw(b){
    const changedBoard=openedBoard!==b?.id;
    if(changedBoard){mine=false;query='';schedule={};message.textContent='';if(drawer.open)drawer.close();}
    openedBoard=b?.id;
    root.dir=label('rtl','ltr');
    root.replaceChildren(message,moveStatus);
    if(!b){
      const blank=el('div','flow-empty');
      blank.append(el('h3','',label('أنشئ أول مشروع لفريقك','Create your first team project')),
        action(label('مشروع جديد','New project'),newProject,'primary'));
      root.append(blank);return;
    }
    const stages=sections(b);
    const bar=el('div','flow-bar'), views=el('div','flow-views');
    views.setAttribute('role','group');views.setAttribute('aria-label',label('طريقة عرض المهام','Task view'));
    for(const [key,name] of [['board',label('كانبان','Kanban')],['list',label('قائمة','List')],
      ['timeline',label('الخط الزمني','Timeline')],['gantt',label('مخطط جانت','Gantt')]]){
      const tab=action(name,()=>{mode=key;draw(b);root.querySelector('[data-view="'+key+'"]').focus();});
      tab.dataset.view=key;tab.setAttribute('aria-pressed',String(mode===key));views.append(tab);
    }
    const filter=action(label('مهامي','My tasks'),()=>{mine=!mine;draw(b);root.querySelector('.flow-filter').focus();},'flow-filter');
    filter.setAttribute('aria-pressed',String(mine));
    const search=el('input','flow-search');
    search.type='search';search.placeholder=label('بحث عن مهمة','Search tasks');
    search.setAttribute('aria-label',search.placeholder);search.value=query;
    search.addEventListener('input',()=>{query=search.value;drawTasks(b,stages,content);});
    bar.append(views,search,filter);
    if(b.access==='owner')bar.append(action(label('مشاركة','Share'),()=>share(board())));
    if(stages.length&&editable(b))bar.append(action(label('+ مهمة','+ Task'),()=>details(board(),null,stages[0].id),'primary'));
    const content=el('div','flow-content');
    root.append(bar,content);
    drawTasks(b,stages,content);
  }
  function drawTasks(b,stages,content){
    const tasks=b.items.filter(i=>i.type==='note'&&(!mine||i.flowTask?.assigneeId===actor()?.id)&&
      dataFor(i).title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
    content.replaceChildren();
    if(mode==='timeline'||mode==='gantt'){
      content.className='flow-content flow-calendar-content';
      content.append(renderTaskSchedule({mode,stages,tasks:tasks.map(task=>({...task,data:dataFor(task)})),
        label,openTask:task=>details(b,task,task.sectionId),state:schedule,el,action}));
      return;
    }
    content.className='flow-content '+(mode==='list'?'flow-list':'flow-columns');
    for(const [index,stage] of stages.entries()){
      const group=el('section','flow-stage');
      group.dataset.stage=stage.id;group.style.setProperty('--stage-color',stageColor(index));
      const head=el('header','flow-stage-head'), included=tasks.filter(t=>t.sectionId===stage.id);
      head.append(el('h3','',stage.text),el('span','flow-count',String(included.length)));
      if(editable(b)){
        const add=action('+',()=>details(board(),null,stage.id),'flow-add');
        add.setAttribute('aria-label',label('إضافة مهمة في ','Add task in ')+stage.text);head.append(add);
        let dropMarker;
        function clearDrop(){
          group.classList.remove('drop-target');
          dropMarker?.classList.remove('flow-drop-before','flow-drop-after');
          dropMarker=null;
        }
        group.ondragover=e=>{
          if(dragging?.b.id!==b.id||dragging.task.sectionId===stage.id)return;
          e.preventDefault();
          e.dataTransfer.dropEffect='move';
          if(group.classList.contains('drop-target'))return;
          const order=b.items.indexOf(dragging.task);
          const next=included.find(task=>b.items.indexOf(task)>order);
          const nextCard=next?group.querySelector('[data-task="'+next.id+'"]'):null;
          const lastCard=included.length?group.querySelector('[data-task="'+included.at(-1).id+'"]'):null;
          dropMarker=nextCard??lastCard??head;
          group.classList.add('drop-target');
          dropMarker.classList.add(nextCard?'flow-drop-before':'flow-drop-after');
        };
        group.ondragleave=e=>{if(!group.contains(e.relatedTarget))clearDrop();};
        group.ondrop=async e=>{
          e.preventDefault();clearDrop();
          const source=dragging;dragging=null;
          if(source?.b.id!==b.id||source.task.sectionId===stage.id)return;
          const cards=()=>Array.from(root.querySelectorAll('.flow-columns [data-task]'));
          const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
          const before=reduceMotion?null:new Map(cards().map(card=>[card.dataset.task,card.getBoundingClientRect()]));
          try{
            await save({...dataFor(source.task),operation:'flow-task',id:b.id,version:source.b.version,taskId:source.task.id,stageId:stage.id});
            message.textContent='';
            if(board()?.id!==b.id)return;
            moveStatus.textContent=label('نُقلت المهمة إلى ','Task moved to ')+stage.text;
            const after=cards().map(card=>[card,card.getBoundingClientRect()]);
            for(const [card,box] of after){
              if(card.dataset.task===String(source.task.id)){
                card.classList.add('flow-card-arrived');
                setTimeout(()=>card.classList.remove('flow-card-arrived'),650);
                if(!reduceMotion)card.animate([{transform:'translateY(-4px) scale(.98)'},{transform:'none'}],
                  {duration:180,easing:'cubic-bezier(.16,1,.3,1)'});
              }else if(before?.has(card.dataset.task)){
                const old=before.get(card.dataset.task),offset=old.top-box.top;
                if(Math.abs(offset)>1)card.animate([{transform:'translateY('+offset+'px)'},{transform:'none'}],
                  {duration:210,easing:'cubic-bezier(.16,1,.3,1)'});
              }
            }
          }
          catch(error){message.textContent=error.message;if(error.httpStatus===409)await refresh().catch(()=>{});}
        };
      }
      group.append(head,...included.map(task=>card(b,task)));
      if(!included.length)group.append(el('p','flow-no-tasks',query.trim()?label('لا توجد مهام مطابقة','No matching tasks')
        :mine?label('لا توجد مهام مسندة إليك','No tasks assigned to you'):label('لا توجد مهام','No tasks')));
      content.append(group);
    }
  }
  return {draw,openTask(b,id){
    const task=b.items.find(item=>item.type==='note'&&item.id===id);
    if(task)details(b,task,task.sectionId);
  }};
}
