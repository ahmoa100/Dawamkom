import {attachTicketMentions} from './ticket-mentions.js';
import {beginSaveControl,ticketClosureDialog} from './background-save.js';
import {employeeText} from './employee-chinese.js';
import {employeeActionDialog,enableCommentDismiss,escapeHtml as esc} from './employee-experience.js';
import {runTicketWorkflowAction,ticketStageLabel,ticketPhaseLabel,ticketWorkflowButtons,ticketWorkflowSummary,ticketEventLabel,ticketInputIso} from './ticket-workflow-view.js';
import {dateText,notificationDateText} from './date-format.js';

const route='follow-up/tickets';
export async function showEmployeeFollowUp(api, language, itemId, {onClose} = {}) {
  const L=(ar,en)=>employeeText(language, ar, en);
  const mentionName=person=>(language==='ar'?person.name:person.nameEn)||person.name;
  const dialog=employeeActionDialog(L('مركز المتابعة','Follow-up centre'),L('إغلاق','Close'),'employee-follow-up');
  const content=document.createElement('section');
  const notice=document.createElement('p');
  notice.className='employee-ticket-confirmation';
  notice.setAttribute('role','status');
  notice.hidden=true;
  let noticeTimer;
  dialog.addEventListener('close',()=>clearTimeout(noticeTimer),{once:true});
  if(onClose)dialog.addEventListener('close',onClose,{once:true});
  dialog.append(notice,content);
  dialog.showModal();
  const labels={new:L('بانتظار الإجراء','Awaiting action'),'in-progress':L('قيد التنفيذ','In progress'),completed:L('مكتملة','Completed')};
  let data,filter='all',search='';
  function confirmAction(message){
    clearTimeout(noticeTimer);
    notice.textContent=message;notice.hidden=false;
    dialog.scrollTop=0;
    noticeTimer=setTimeout(()=>{notice.hidden=true;},5500);
  }
  const load=async()=>{
    content.textContent=L('جارٍ تحميل التذاكر…','Loading tickets…');
    try {
      data=await api(route);
      if(!dialog.open)return;
      if(!data.ok)throw Error(data.error);
      render();
    } catch(error) {
      if(!dialog.open)return;
      content.textContent=error.message;
      const retry=document.createElement('button');
      retry.type='button';retry.className='button secondary';retry.textContent=L('إعادة المحاولة','Retry');retry.onclick=load;
      content.append(retry);
    }
  };
  const render=()=>{
    const workflowLabels={...labels,review:ticketStageLabel('review',L),waiting:ticketStageLabel('waiting',L),cancelled:ticketStageLabel('cancelled',L),overdue:L('متأخرة','Overdue')};
    const tickets=data.tickets.filter(t=>(filter==='all'||(filter==='overdue'?t.overdue:(t.ticketWorkflow?.stage??t.status)===filter))&&(!search||[t.name,t.number].some(value=>String(value).toLowerCase().includes(search.toLowerCase()))));
    content.innerHTML=`<div class="employee-follow-up-tools"><label>${L('الحالة','Status')}<select>${Object.entries({all:L('الكل','All'),...workflowLabels}).map(([key,label])=>`<option value="${key}"${key===filter?' selected':''}>${label}</option>`).join('')}</select></label>
      ${data.canManage?'<button type="button" class="button primary" data-new'+(data.branches.some(b=>b.assignees.length)?'':' disabled')+'>'+L('فتح تذكرة','Open ticket')+'</button>':''}</div>
      <label class="ticket-wf-mobile-search">${L('البحث في التذاكر','Search tickets')}<input type="search" data-search value="${esc(search)}"></label>
      <div class="employee-follow-up-list">${tickets.length?tickets.map(ticket=>`<button class="card" type="button" data-ticket="${esc(ticket.id)}"><span class="employee-card-top"><bdi>${esc(ticket.number)}</bdi><span class="badge ${ticket.overdue?'red':ticket.status==='completed'?'green':'neutral'}">${ticket.ticketWorkflow?ticketStageLabel(ticket.ticketWorkflow.stage,L):ticket.overdue?L('متأخرة','Overdue'):labels[ticket.status]}</span></span>
      <strong>${esc(ticket.name)}</strong><small>${esc(ticket.branchName??data.branches.find(b=>b.id===ticket.branchId)?.name??L('المنشأة','Company'))} · ${esc(dateText(ticket.dueOn)||'—')}</small>
      ${ticket.ticketWorkflow?.overdue?'<small class="ticket-wf-message danger">'+L('تأخر ','Overdue · ')+ticketPhaseLabel(ticket.ticketWorkflow.phase,L)+'</small>':!ticket.ticketWorkflow&&ticket.closureRequested?`<small>${L('طلب إقفال','Closure requested')}</small>`:''}
      </button>`).join(''):`<p>${L('لا توجد تذاكر في هذه القائمة.','No tickets in this list.')}</p>`}</div>`;
    content.querySelector('select').onchange=event=>{filter=event.target.value;render();};
    const create=content.querySelector('[data-new]');if(create)create.onclick=()=>edit();
    const input=content.querySelector('[data-search]');input.oninput=()=>{
      const caret=input.selectionStart;search=input.value.trimStart();render();
      const next=content.querySelector('[data-search]');next.focus();
      if(caret!=null)next.setSelectionRange(caret,caret);
    };
    for(const button of content.querySelectorAll('[data-ticket]'))button.onclick=()=>edit(data.tickets.find(t=>t.id===button.dataset.ticket));
  };
  function edit(ticket) {
    const creating=!ticket;
    const requestId=creating?crypto.randomUUID():null;
    const editor=employeeActionDialog(creating?L('فتح تذكرة','Open ticket'):ticket.name,L('إغلاق','Close'),'employee-follow-up');
    if(!creating)enableCommentDismiss(editor);
    const branches=data.branches.filter(b=>b.assignees.length);
    const branch=data.branches.find(b=>b.id===ticket?.branchId);
    const form=document.createElement('form');
    form.innerHTML=`${creating?`<label>${L('الموضوع','Subject')}<input name="subject" maxlength="180" required></label><label>${L('الفرع','Branch')}<select name="branchId" required>${branches.map(b=>`<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('')}</select></label>`:''}
      <label>${L('إسناد إلى','Assign to')}<select name="assigneeId" ${creating?'required':''}></select></label>
      <label>${L('موعد الإنجاز','Completion deadline')}<input name="dueOn" type="date" value="${esc(ticket?.dueOn??'')}" ${creating?`min="${esc(data.today)}" required`:''}></label>
      ${creating?`<label>${L('المطلوب لإنجاز التذكرة','Completion criteria')}<textarea name="criteria" maxlength="2000" rows="2" required></textarea></label>
        <label>${L('الأولوية','Priority')}<select name="priority"><option value="normal">${L('عادية','Normal')}</option><option value="high">${L('عالية','High')}</option></select></label>
        <label>${L('وقت التسليم بتوقيت الرياض','Delivery time in Riyadh')}<input name="dueTime" type="time" value="17:00" required></label>
        <label>${L('تعليق','Comment')}<textarea name="text" maxlength="2000" rows="3"></textarea></label>
        <div class="employee-ticket-attachments"><label>${L('مرفقات اختيارية، حتى 3 ملفات بحجم 2 ميجابايت لكل ملف','Optional attachments, up to 3 files of 2 MB each')}<input name="files" type="file" accept="application/pdf,image/png,image/jpeg" multiple></label>
        <button type="button" class="button secondary" data-camera>${L('الكاميرا','Camera')}</button><input name="camera" type="file" accept="image/*" capture="environment" hidden></div><small data-camera-file aria-live="polite"></small>`:
        `<label>${L('الحالة','Status')}<select name="status">${Object.entries(labels).filter(([key])=>key!=='completed'||ticket.canClose!==false||ticket.status===key).map(([key,label])=>`<option value="${key}"${key===ticket.status?' selected':''}>${label}</option>`).join('')}</select></label>`}
      <p role="status"></p><div class="actions"><button type="submit" class="button primary">${creating?L('إرسال','Send'):L('حفظ','Save')}</button><button type="button" class="button secondary" data-cancel>${L('إلغاء','Cancel')}</button>${ticket?.kind==='ticket'&&!ticket.ticketWorkflow&&(!ticket.recurring||ticket.status==='completed')?`<button type="button" class="button secondary" data-delete>${L('حذف التذكرة','Delete ticket')}</button>`:''}</div>`;
    const {branchId,assigneeId}=form.elements;
    const selectedMentions=creating?attachTicketMentions(form.elements.text,()=>data.mentionChoices??[],mentionName):null;
    const initAssignees=()=>{
      const people=creating?branches.find(b=>b.id===branchId.value)?.assignees??[]:branch?.assignees??[];
      assigneeId.replaceChildren(new Option(creating?L('اختر المسؤول','Choose assignee'):L('غير مسند','Unassigned'),''),...people.map(p=>new Option(language==='ar'?p.name:p.nameEn,p.id)));
      if(ticket?.assigneeId){
        if(!people.some(p=>p.id===ticket.assigneeId))assigneeId.add(new Option(L('المسؤول الحالي','Current assignee'),ticket.assigneeId));
        assigneeId.value=ticket.assigneeId;
      }
      if(ticket?.kind==='document')assigneeId.disabled=true;
    };
    if(branchId)branchId.onchange=initAssignees;
    initAssignees();
    if(creating){
      const camera=form.elements.camera;
      form.querySelector('[data-camera]').onclick=()=>camera.click();
      camera.onchange=()=>{form.querySelector('[data-camera-file]').textContent=camera.files[0]?.name??'';};
    }
    form.querySelector('[data-cancel]').onclick=()=>editor.close();
    const deletion=form.querySelector('[data-delete]');
    if(deletion)deletion.onclick=()=>confirmDelete(ticket,editor);
    form.onsubmit=async event=>{
      event.preventDefault();event.stopPropagation();
      const submit=event.submitter,status=form.querySelector('[role=status]');
      const closeButtons=[editor.querySelector('header button'),form.querySelector('[data-cancel]'),...(deletion?[deletion]:[])];
      submit.disabled=true;closeButtons.forEach(button=>button.disabled=true);status.textContent='';
      editor.oncancel=event=>event.preventDefault();
      try{
        const fields=new FormData(form);
        const files=creating?[...form.elements.files.files]:[];
        if(creating&&form.elements.camera.files[0])files.push(await fitCameraImage(form.elements.camera.files[0],L));
        const payload=creating?{operation:'create',requestId,branchId:fields.get('branchId'),name:fields.get('subject'),dueAt:ticketInputIso(fields.get('dueOn')+'T'+fields.get('dueTime')),criteria:fields.get('criteria'),priority:fields.get('priority'),text:fields.get('text'),mentionIds:selectedMentions(),attachments:await readFiles(files,L)}:
          {operation:'details',itemId:ticket.id,expectedVersion:ticket.version,status:fields.get('status')};
        const result=await api(route,{...payload,assigneeId:assigneeId.value||null,dueOn:fields.get('dueOn')||null});
        if(!result.ok)throw Error(result.error);
        editor.close();filter='all';
        if(creating)confirmAction(L('تم رفع تذكرة الدعم بنجاح. رقم التذكرة: ','Support ticket submitted successfully. Ticket number: ')+result.number);
        await load();
      }catch(error){status.textContent=error.message;}finally{submit.disabled=false;closeButtons.forEach(button=>button.disabled=false);editor.oncancel=null;}
    };
    if(creating)editor.append(form);
    else if(ticket.editable){
      const fields=document.createElement('details'),summary=document.createElement('summary');
      summary.textContent=L('المسؤول وموعد الإنجاز والحالة','Assignee, deadline and status');
      fields.append(summary,form);editor.append(fields);
    }
    if(ticket?.ticketWorkflow){
      const summary=document.createElement('section');summary.className='employee-ticket-workflow';
      summary.innerHTML='<p class="ticket-wf-pill '+esc(ticket.ticketWorkflow.stage)+'">'+ticketStageLabel(ticket.ticketWorkflow.stage,L)+'</p>'+ticketWorkflowSummary(ticket.ticketWorkflow,L)+'<div class="actions ticket-wf-actions">'+ticketWorkflowButtons(ticket.workflowActions??[],L)+'</div><p role="status"></p>';
      editor.querySelector('header').after(summary);
      for(const control of summary.querySelectorAll('[data-ticket-operation]'))control.onclick=async()=>{
        const send=async payload=>{
          const result=await api(route,{...payload,itemId:ticket.id,expectedVersion:ticket.version});
          if(!result.ok)throw Error(result.error);
          editor.close();filter='all';await load();
          const current=data.tickets.find(item=>item.id===ticket.id);
          if(current&&dialog.open)edit(current);
        };
        const operation=control.dataset.ticketOperation;
        if(!['ticket-approve','ticket-resume','ticket-receive'].includes(operation)){
          runTicketWorkflowAction(operation,ticket.ticketWorkflow,L,send);return;
        }
        const finish=beginSaveControl(control);if(!finish)return;
        try{await send({operation});}catch(error){summary.querySelector('[role=status]').textContent=error.message;}
        finally{finish();}
      };
    }else if(ticket){
      const actions=document.createElement('div'),feedback=document.createElement('p');
      actions.className='actions';feedback.setAttribute('role','status');
      const addAction=(allowed,operation,label)=>{
        if(!allowed)return;
        const button=document.createElement('button');
        button.type='button';button.className='button secondary';button.textContent=label;
        button.onclick=async()=>{
          if(['close-ticket','request-close'].includes(operation)){
            ticketClosureDialog(L,operation==='request-close',async closureNote=>{
              const result=await api(route,{operation,itemId:ticket.id,expectedVersion:ticket.version,closureNote});
              if(!result.ok)throw Error(result.error);
              editor.close();await load();
            });
            return;
          }
          const finish=beginSaveControl(button);
          if(!finish)return;
          try{
            const result=operation==='receive'?await api('follow-up/receive',{itemId:ticket.id,expectedVersion:ticket.version}):await api(route,{operation,itemId:ticket.id,expectedVersion:ticket.version});
            if(!result.ok)throw Error(result.error);
            editor.close();await load();
          }catch(error){feedback.textContent=error.message;}
          finally{finish();}
        };
        actions.append(button);
      };
      addAction(ticket.canReceive,'receive',L('استلام المهمة','Receive task'));
      addAction(ticket.canCloseTicket,'close-ticket',L('إغلاق التذكرة','Close ticket'));
      addAction(ticket.canRequestClose&&!ticket.canCloseTicket,'request-close',L('تسليم المهمة وطلب الإغلاق','Submit task for closure'));
      addAction(ticket.canCancelClose,'cancel-close',L('إلغاء طلب الإقفال','Cancel closure request'));
      addAction(ticket.canDecideClose,'approve-close',L('الموافقة على الإقفال','Approve closure'));
      addAction(ticket.canDecideClose,'reject-close',L('رفض الإقفال','Reject closure'));
      if(ticket.closureNote){
        const note=document.createElement('p');
        note.textContent=L('ملاحظة الإغلاق: ','Closure note: ')+ticket.closureNote;
        editor.append(note);
      }
      if(actions.childElementCount)editor.append(actions,feedback);
    }
    editor.showModal();
    if(ticket)void showEmployeeFollowUpThread({dialog:editor,api,language,itemId:ticket.id,onSaved:async()=>{
      editor.close();
      await load();
      const updated=data.tickets.find(item=>item.id===ticket.id);
      if(updated&&dialog.open)edit(updated);
    }});
  }
  function confirmDelete(ticket,editor){
    const confirmation=employeeActionDialog(L('حذف التذكرة','Delete ticket'),L('إغلاق','Close'),'employee-follow-up');
    confirmation.insertAdjacentHTML('beforeend',`<p>${L('هل تريد حذف التذكرة','Delete ticket')} <bdi>${esc(ticket.number)}</bdi>؟</p><p role="status"></p><div class="actions"><button type="button" class="button primary" data-confirm>${L('حذف','Delete')}</button><button type="button" class="button secondary" data-cancel>${L('إلغاء','Cancel')}</button></div>`);
    const cancel=confirmation.querySelector('[data-cancel]'),submit=confirmation.querySelector('[data-confirm]');
    const buttons=[...confirmation.querySelectorAll('button')];
    cancel.onclick=()=>confirmation.close();
    submit.onclick=async()=>{
      buttons.forEach(button=>button.disabled=true);
      confirmation.oncancel=event=>event.preventDefault();
      try{
        const result=await api(route,{operation:'delete',itemId:ticket.id,expectedVersion:ticket.version});
        if(!result.ok)throw Error(result.error);
        confirmation.close();editor.close();
        confirmAction(L('تم حذف التذكرة.','Ticket deleted.'));
        await load();
      }catch(error){confirmation.querySelector('[role=status]').textContent=error.message;}
      finally{buttons.forEach(button=>button.disabled=false);confirmation.oncancel=null;}
    };
    confirmation.showModal();
  }
  await load();
  const selected=itemId&&data?.ok&&data.tickets.find(ticket=>ticket.id===itemId);
  if(selected&&dialog.open)edit(selected);
}

export async function showEmployeeFollowUpThread({dialog,api,language,itemId,focusComment,onRead,onSaved}){
  const L=(ar,en)=>employeeText(language,ar,en);
  const section=document.createElement('section');
  section.className='follow-up-conversation';
  dialog.append(section);
  const person=(entry,prefix)=>entry[language==='ar'?prefix+'Name':prefix+'NameEn']||entry[prefix+'Name']||L('إداري سابق','Former administrator');
  function message(comment,result){
    const mine=comment.by===result.viewerId;
    const prefix=location.pathname.replace(/\/employee\/?$/,'');
    const fileUrl=esc(prefix+'/api/employee/follow-up/attachment?'+new URLSearchParams({itemId,commentId:comment.id}));
    const file=comment.attachment?'<div class="follow-up-chat-attachment"><bdi>'+esc(comment.attachment.name)+'</bdi>'+
      '<a class="button secondary compact" href="'+fileUrl+'&amp;view=inline" target="_blank" rel="noopener">'+L('معاينة','Preview')+'</a>'+
      '<a class="button secondary compact" href="'+fileUrl+'" download>'+L('تحميل','Download')+'</a></div>':'';
    return '<article tabindex="-1" data-follow-up-comment="'+esc(comment.id)+'" class="follow-up-message'+(mine?' is-mine':'')+'"><strong>'+
      esc(mine?L('أنت','You'):person(comment,'actor'))+'</strong><div class="follow-up-bubble">'+
      (comment.text?'<p dir="auto">'+esc(comment.text)+'</p>':'')+file+'<time>'+esc(notificationDateText(comment.at))+'</time></div></article>';
  }
  const titles={
    details:L('حُدّثت المهمة','Task updated'),received:L('استُلمت المهمة','Task received'),
    'delivery-submitted':L('سُلّمت المهمة','Task submitted'),'delivery-approved':L('اعتُمد التسليم','Delivery approved'),
    'close-ticket':L('أُغلقت التذكرة','Ticket closed'),'request-close':L('طُلب إغلاق التذكرة','Closure requested'),
    'cancel-close':L('أُلغي طلب الإغلاق','Closure request cancelled'),'approve-close':L('اعتُمد إغلاق التذكرة','Ticket closure approved'),
    'reject-close':L('رُفض طلب الإغلاق','Closure request declined'),comment:L('أضيف تعليق أو مرفق','Comment or attachment added'),
    'comment-deleted':L('حُذف تعليق','Comment deleted'),
  };
  const statuses={new:L('بانتظار الإجراء','Awaiting action'),'in-progress':L('قيد التنفيذ','In progress'),completed:L('مكتملة','Completed')};
  const changedFields=[
    ['status',L('الحالة','Status'),s=>statuses[s.status]||s.status],
    ['assigneeId',L('المسؤول','Assignee'),s=>s.assigneeId?person(s,'assignee'):L('غير مسند','Unassigned')],
    ['dueOn',L('موعد الإنجاز','Deadline'),s=>dateText(s.dueOn)],
    ['reminderOn',L('موعد التذكير','Reminder date'),s=>dateText(s.reminderOn)],
  ];
  function activity(event){
    const changes=changedFields.filter(([key])=>event.from&&event.to&&Object.hasOwn(event.from,key)&&Object.hasOwn(event.to,key)&&event.from[key]!==event.to[key])
      .map(([,label,format])=>'<div class="follow-up-change"><strong>'+esc(label)+'</strong><span><bdi>'+esc(format(event.from)||'—')+
        '</bdi> '+(language==='ar'?'←':'→')+' <bdi>'+esc(format(event.to)||'—')+'</bdi></span></div>').join('');
    return '<article class="follow-up-timeline-event"><strong>'+esc(ticketEventLabel(event.type,L)||titles[event.type]||L('نشاط المهمة','Task activity'))+
      '</strong><small>'+esc(person(event,'actor'))+' · <bdi>'+esc(notificationDateText(event.at))+'</bdi></small>'+changes+
      (event.note?'<p dir="auto">'+esc(event.note)+'</p>':'')+'</article>';
  }
  async function load(){
    section.textContent=L('جارٍ التحميل…','Loading…');
    try{
      const result=await api(route+'?itemId='+encodeURIComponent(itemId));
      if(!dialog.open)return;
      if(!result.ok)throw Error(result.error);
      if(result.canReadThread===false){section.replaceChildren();return;}
      const fields=[
        [L('رقم التذكرة','Ticket number'),result.number],
        [L('الفرع','Branch'),result.branchName],
        [L('المسؤول','Assignee'),result.assigneeId?person(result,'assignee'):L('غير مسند','Unassigned')],
        [L('الحالة','Status'),result.ticketWorkflow?ticketStageLabel(result.ticketWorkflow.stage,L):statuses[result.ticketStatus]],
        [L('موعد الإنجاز','Deadline'),dateText(result.dueOn)],
      ];
      section.innerHTML='<dl class="employee-ticket-facts">'+fields.filter(([,value])=>value).map(([key,value])=>
        '<div><dt>'+esc(key)+'</dt><dd><bdi>'+esc(value)+'</bdi></dd></div>').join('')+'</dl>'+
        '<div class="follow-up-conversation-tabs" role="group"><button type="button" data-follow-tab="chat" aria-pressed="true">'+L('التعليقات والمرفقات','Comments and attachments')+
        '</button><button type="button" data-follow-tab="history" aria-pressed="false">'+L('سجل التغييرات','Activity history')+
        '</button></div><div data-pane="chat"><div class="follow-up-messages">'+
        (result.comments.map(comment=>message(comment,result)).join('')||'<p>'+L('لا توجد تعليقات بعد.','No comments yet.')+'</p>')+
        '</div></div><div data-pane="history" class="follow-up-timeline" hidden>'+((result.events??[]).map(activity).join('')||'<p>'+L('لا توجد تغييرات مسجلة.','No recorded changes.')+'</p>')+'</div>';
      for(const tab of section.querySelectorAll('[data-follow-tab]'))tab.onclick=()=>{
        for(const button of section.querySelectorAll('[data-follow-tab]'))button.setAttribute('aria-pressed',String(button===tab));
        for(const pane of section.querySelectorAll('[data-pane]'))pane.hidden=pane.dataset.pane!==tab.dataset.followTab;
      };
      if(result.canReply)composer(result);
      if(focusComment){
        const match=[...section.querySelectorAll('[data-follow-up-comment]')].find(node=>node.dataset.followUpComment===focusComment);
        if(match){match.classList.add('is-highlighted');match.focus({preventScroll:true});match.scrollIntoView({block:'center'});}
        focusComment=null;
      }
      onRead?.();onRead=null;
    }catch(error){
      if(!dialog.open)return;
      section.textContent=error.message;
      const retry=document.createElement('button');
      retry.type='button';retry.className='button secondary';retry.textContent=L('إعادة المحاولة','Retry');retry.onclick=load;
      section.append(retry);
    }
  }
  function composer(result){
    const form=document.createElement('form');
    form.className='follow-up-compose';
    form.innerHTML='<label>'+L('تعليق','Comment')+'<textarea name="text" maxlength="2000" rows="2"></textarea></label>'+
      '<label>'+L('إرفاق ملف','Attach a file')+'<input type="file" name="file" accept="application/pdf,image/png,image/jpeg"></label>'+
      '<button type="submit" class="button primary">'+L('إرسال','Send')+'</button><p role="status"></p>';
    section.querySelector('[data-pane="chat"]').append(form);
    const mentions=attachTicketMentions(form.elements.text,()=>result.mentionChoices??[],p=>(language==='ar'?p.name:p.nameEn)||p.name);
    form.onsubmit=async event=>{
      event.preventDefault();
      const finish=beginSaveControl(event.submitter);if(!finish)return;
      const feedback=form.querySelector('[role=status]');
      feedback.textContent='';
      try{
        const text=form.elements.text.value.trim(),[attachment]=await readFiles(form.elements.file.files,L);
        if(!text&&!attachment)throw Error(L('اكتب تعليقًا أو أرفق ملفًا.','Write a comment or attach a file.'));
        const reply=await api(route,{operation:'comment',itemId,expectedVersion:result.version,text,mentionIds:mentions(),...(attachment?{attachment}:{})});
        if(!reply.ok)throw Error(reply.error);
        form.reset();
        if(onSaved)await onSaved();else await load();
      }catch(error){feedback.textContent=error.message;}
      finally{finish();}
    };
  }
  await load();
}

async function fitCameraImage(file,L){
  if(file.size<=2*1024*1024&&['image/jpeg','image/png'].includes(file.type))return file;
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();image.src=url;
    await image.decode();
    const scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.8));
    if(!blob)throw Error();
    return new File([blob],file.name.replace(/\.[^.]*$/,'')+'.jpg',{type:'image/jpeg'});
  }catch{throw Error(L('تعذّر تجهيز صورة الكاميرا. جرّب صورة أخرى.','Could not prepare the camera image. Try another photo.'));}
  finally{URL.revokeObjectURL(url);}
}

export async function readFiles(files,L){
  if(files.length>3)throw Error(L('اختر ثلاثة مرفقات كحد أقصى.','Choose up to three attachments.'));
  return Promise.all([...files].map(async file=>{
    if(file.size>2*1024*1024||!['application/pdf','image/png','image/jpeg'].includes(file.type))throw Error(L('اختر PDF أو صورة حتى 2 ميجابايت.','Choose a PDF or image up to 2 MB.'));
    const data=await new Promise((resolve,reject)=>{
      const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(Error(L('تعذّرت قراءة المرفق.','Could not read attachment.')));reader.readAsDataURL(file);
    });
    return {name:file.name,mime:file.type,data};
  }));
}
