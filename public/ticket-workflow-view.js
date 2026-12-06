import {addTicketWorkHours} from './ticket-workflow.js';

const e = value => String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const stages={
 new:['بانتظار الاستلام','Awaiting receipt'],'in-progress':['قيد العمل','In progress'],
 review:['بانتظار المراجعة','Awaiting review'], waiting:['مؤجلة','Deferred'],
 completed:['مكتملة','Completed'],cancelled:['ملغاة','Cancelled']
};
const phases={receipt:['الاستلام','Receipt'],delivery:['التسليم','Delivery'],review:['المراجعة','Review']};
export const ticketStageLabel=(key,L)=>stages[key]?L(...stages[key]):'—';
export const ticketPhaseLabel=(key,L)=>phases[key]?L(...phases[key]):'—';
export const ticketTime=(value,L)=>value?new Intl.DateTimeFormat(L('ar-SA-u-ca-gregory','en-GB'),{
 timeZone:'Asia/Riyadh',dateStyle:'medium',timeStyle:'short'
}).format(new Date(value)):'—';

const actions = {
 'ticket-receive':{label:['استلام','Receive']},
 'ticket-submit':{label:['تسليم للمراجعة','Submit for review'],note:['ملخص التسليم','Delivery summary']},
 'ticket-approve':{label:['اعتماد وإغلاق','Approve and close']},
 'ticket-return':{label:['إرجاع للتعديل','Return for changes'],note:['سبب الإرجاع','Reason for returning'],due:true},
 'ticket-request-extension':{label:['طلب تمديد','Request extension'],note:['سبب طلب التمديد','Reason for extension'],due:true},
 'ticket-approve-extension':{label:['اعتماد التمديد','Approve extension'],note:['سبب الاعتماد','Reason for approval']},
 'ticket-reject-extension':{label:['رفض التمديد','Decline extension'],note:['سبب الرفض','Reason for declining']},
 'ticket-defer':{label:['تأجيل التذكرة','Defer ticket'],note:['سبب التأجيل','Reason for deferral'],hours:true},
 'ticket-resume':{label:['استئناف العمل','Resume work']},
 'ticket-cancel':{label:['إلغاء التذكرة','Cancel ticket'],note:['سبب الإلغاء','Reason for cancellation']},
 'ticket-reopen':{label:['إعادة فتح التذكرة','Reopen ticket'],note:['سبب إعادة الفتح','Reason for reopening'],due:true}
};
const history = {
 details:['حُدّثت التذكرة','Ticket updated'],received:['استُلمت التذكرة','Ticket received'],
 comment:['أضيف تعليق أو مرفق','Comment or attachment added'],
 'ticket-auto-resume':['انتهى التأجيل واستؤنف العمل','Deferral ended and work resumed'],
 'request-close':['سُلّمت للمراجعة','Submitted for review'],
 'close-ticket':['أُغلقت التذكرة','Ticket closed'],'approve-close':['اعتُمد الإغلاق','Closure approved'],
 'reject-close':['أُرجعت التذكرة','Ticket returned'],
 'delivery-submitted':['سُلّمت المهمة','Task submitted'],
 'delivery-approved':['اعتُمد التسليم','Delivery approved'],
 'ticket-receive':['استُلمت التذكرة','Ticket received'],
 'ticket-submit':['سُلّمت للمراجعة','Submitted for review'],
 'ticket-approve':['اعتُمد التسليم وأُغلقت التذكرة','Delivery approved and ticket closed'],
 'ticket-return':['أُرجعت للتعديل','Returned for changes'],
 'ticket-request-extension':['طُلب تمديد الموعد','Extension requested'],
 'ticket-approve-extension':['اعتُمد التمديد','Extension approved'],
 'ticket-reject-extension':['رُفض التمديد','Extension declined'],
 'ticket-defer':['أُجّلت التذكرة','Ticket deferred'],
 'ticket-resume':['استؤنف العمل','Work resumed'],
 'ticket-cancel':['أُلغيت التذكرة','Ticket cancelled'],
 'ticket-reopen':['أُعيد فتح التذكرة','Ticket reopened']
};
export const ticketEventLabel=(type,L)=>history[type]?L(...history[type]):null;
export function ticketNoticeLabel(notice,L){
 if(notice.type==='assigned')return L('تذكرة مسندة إليك','Ticket assigned to you');
 if(notice.type==='submitted')return L('تذكرة بانتظار مراجعتك','Ticket awaiting your review');
 const phase=ticketPhaseLabel(notice.phase,L);
 return notice.type==='reminder'?L('تذكير بمهلة ','Deadline reminder · ')+phase:
  notice.type==='escalation'?L('تصعيد تأخر ','Escalation · ')+phase:L('فاتت مهلة ','Deadline missed · ')+phase;
}

export function ticketWorkflowSummary(workflow,L){
 const w=workflow;
 const cells=[
  ['receipt',L('مهلة الاستلام','Receipt deadline'),w.receiptAt,w.receivedAt],
  ['delivery',L('موعد التسليم','Delivery deadline'),w.dueAt,w.submission?.at],
  ['review',L('مهلة المراجعة','Review deadline'),w.submission?.reviewAt,w.completedAt]
 ];
 return (w.criteria?'<div class="ticket-wf-criteria"><strong>'+L('المطلوب لإنجاز التذكرة','Completion criteria')+'</strong><p dir="auto">'+e(w.criteria)+'</p></div>':'')+
 '<div class="ticket-wf-dates">'+cells.map(([key,label,due,actual])=>'<div'+(w.phase===key?' class="current"':'')+'><small>'+label+'</small><strong><bdi>'+e(ticketTime(due,L))+'</bdi></strong>'+(actual?'<small><bdi>'+e(ticketTime(actual,L))+'</bdi></small>':'')+'</div>').join('')+'</div>'+
 (w.submission?'<p class="ticket-wf-message '+(w.submission.onTime?'good':'danger')+'">'+(w.submission.onTime?w.stage==='in-progress'||w.stage==='waiting'?L('التسليم السابق تم في الموعد.','Previous delivery was on time.'):L('التسليم تم في الموعد.','Delivered on time.'):L('التسليم تم بعد الموعد.','Delivered after the deadline.'))+'</p>':'')+
 (w.overdue?'<p class="ticket-wf-message danger">'+L('فاتت مهلة ','Deadline missed · ')+ticketPhaseLabel(w.phase,L)+'</p>':'')+
 (w.wait?'<p class="ticket-wf-message">'+e(w.wait.reason)+' · '+L('الاستئناف ','Resume ')+e(ticketTime(w.wait.until,L))+'</p>':'')+
 (w.extension?'<p class="ticket-wf-message">'+L('طلب التمديد إلى ','Extension requested until ')+e(ticketTime(w.extension.dueAt,L))+' · '+e(w.extension.reason)+'</p>':'')+
 (w.cancellation?'<p class="ticket-wf-message">'+L('سبب الإلغاء · ','Cancellation reason · ')+e(w.cancellation.reason)+'</p>':'');
}

function actionLabels(operation,workspaceTask){
 if(!workspaceTask)return actions[operation];
 const overrides={
  'ticket-request-extension':{label:['طلب تأجيل','Request postponement'],note:['سبب طلب التأجيل','Reason for postponement']},
  'ticket-approve-extension':{label:['اعتماد التأجيل','Approve postponement']},
  'ticket-reject-extension':{label:['رفض التأجيل','Decline postponement']},
  'ticket-defer':{label:['تأجيل المهمة','Defer task']},
  'ticket-cancel':{label:['إلغاء المهمة','Cancel task']},
  'ticket-reopen':{label:['إعادة فتح المهمة','Reopen task']},
 };
 return {...actions[operation],...overrides[operation]};
}
export function ticketWorkflowButtons(available,L,disabled=false,workspaceTask=false){
 return available.map(operation=>'<button type="button" class="button '+(['ticket-receive','ticket-submit','ticket-approve','ticket-resume'].includes(operation)?'primary':'secondary')+'" data-ticket-operation="'+e(operation)+'"'+(disabled?' disabled':'')+'>'+L(...actionLabels(operation,workspaceTask).label)+'</button>').join('');
}

export function ticketLocalInput(date){
 return new Date(date+10_800_000).toISOString().slice(0,16);
}
export function ticketInputIso(value){
 const time=Date.parse(value+':00+03:00');
 return Number.isFinite(time)?new Date(time).toISOString():null;
}

export function runTicketWorkflowAction(operation,workflow,L,send,{workspaceTask=false}={}){
 if(!actions[operation])return;
 const action=actionLabels(operation,workspaceTask);
 if(!action.note)return send({operation});
 const dialog=document.createElement('dialog');
 dialog.className='catalog-dialog follow-up-dialog ticket-wf-action-dialog';
 if(workspaceTask)dialog.classList.add('workspace-task-action-dialog');
 const title=L(...action.label), caption=L(...action.note);
 dialog.setAttribute('aria-label',title);
 const defaultDue=ticketLocalInput(addTicketWorkHours(Math.max(Date.now(),Date.parse(workflow.dueAt)||0),4));
 dialog.innerHTML='<header><h2>'+title+'</h2></header><form><label>'+caption+
  '<textarea name="note" rows="3" maxlength="'+(action.hours?'300':'2000')+'" required autofocus></textarea></label>'+
  (action.due?'<label>'+L('موعد التسليم الجديد','New delivery deadline')+'<input type="datetime-local" name="dueAt" value="'+defaultDue+'" required></label>':'')+
  (action.hours?'<label>'+L('مدة التأجيل بساعات العمل','Deferral in working hours')+'<input name="hours" type="number" min="1" max="40" value="4" required></label>':'')+
  '<p role="status" class="inline-message"></p><div class="actions"><button type="submit" class="button primary">'+title+'</button><button type="button" class="button secondary" data-dismiss>'+L('رجوع','Back')+'</button></div></form>';
 const form=dialog.querySelector('form');
 const close=form.querySelector('[data-dismiss]');
 close.onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 form.onsubmit=async event=>{
  event.preventDefault();
  if(event.submitter.disabled)return;
  const data=new FormData(form);
  const payload={operation,note:data.get('note')};
  if(action.due)payload.dueAt=ticketInputIso(data.get('dueAt'));
  if(action.hours)payload.hours=Number(data.get('hours'));
  const status=form.querySelector('[role=status]');
  status.textContent='';
  event.submitter.disabled=close.disabled=true;
  dialog.oncancel=e=>e.preventDefault();
  try{await send(payload);dialog.close();}
  catch(error){status.textContent=error.message;}
  finally{event.submitter.disabled=close.disabled=false;dialog.oncancel=null;}
 };
 document.body.append(dialog);
 dialog.showModal();
}
