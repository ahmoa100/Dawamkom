import {effectiveNotificationSettings,documentReminderDays} from './notification-preferences.js';
import {documentAlerts} from './document-alerts.js';
import {hasAdministration,hasRolePermission} from './role-permissions.js';
import {automaticInsurance} from './payroll-model.js';
import {initializeTicketWorkflow,ticketWorkflowView,applyTicketAction,ticketOperations,resetTicketWorkflow} from './ticket-workflow.js';
import {isAdministrator,managesBranch} from './branch-roles.js';
function currentItems(workspace,today,viewer=null){
 if(viewer&&!hasAdministration(workspace,viewer))return [];
 const now=Date.parse(today+'T00:00:00Z'),items=[];
 const add=(kind,id,name,expiresOn,branchId,staffId,documentReminderOn)=>{
  const days=Math.round((Date.parse(expiresOn+'T00:00:00Z')-now)/86400000);
  const lead=documentReminderDays(effectiveNotificationSettings(workspace,branchId));
  if(!Number.isFinite(days)||((documentReminderOn ? today<documentReminderOn : days>lead)&&!(workspace.followUpAssignments??[]).some(r=>r.itemId===kind+':'+id+':'+expiresOn)))return;
  items.push({id:kind+':'+id+':'+expiresOn,sourceId:id,kind,name,expiresOn,days,branchId,staffId,documentReminderOn,category:days<=7?'urgent':'soon'});
 };
 const recipientDocuments=new Set(viewer?documentAlerts(workspace,today,viewer).map(d=>d.id):[]);
 // Company documents are visible to account administrators only, matching the wallet permissions.
 for(const document of [...(workspace.documents??[]),...(workspace.followUpDocuments??[])].filter((d,i,all)=>all.findIndex(x=>x.id===d.id)===i).filter(d=>!viewer||recipientDocuments.has(d.id)||(workspace.followUpAssignments??[]).some(r=>r.snapshot?.sourceId===d.id&&r.snapshot?.kind==='document'&&r.assigneeId===viewer.id))){
  if(document.expiresOn)add('document',document.id,document.name,document.expiresOn,null,null,document.reminderOn);
  else if(!document.expiryConfirmedAt) items.push({id:'document:'+document.id+':missing',kind:'document',sourceId:document.id,name:document.name,category:'missing',fields:['expiry'],branchId:null});
 }
 for(const person of workspace.staff??[]){
  if(person.status==='Removed'||(viewer&&!managesBranch(viewer,person.branchId)))continue;
  const foreign=person.nationality&&person.nationality!=='SA';
  if(foreign&&person.residencyExpiryDate)add('residence',person.id,person.nameAr||person.name,person.residencyExpiryDate,person.branchId,person.id);
  if(foreign&&person.workPermitExpiryDate)add('work-permit',person.id,person.nameAr||person.name,person.workPermitExpiryDate,person.branchId,person.id);
  const fields=['email','phone','identityNumber','nationality','joinDate','jobTitle',...(person.contractType==='Tamheer'?[]:['iban'])].filter(key=>!String(person[key]??'').trim());
  if(foreign&&!person.residencyExpiryDate)fields.push('residencyExpiryDate');
  if(automaticInsurance(person,today.slice(0,7)).insuranceNeedsSetup)fields.push('gosi');
  if(fields.length)items.push({id:'staff:'+person.id+':missing',kind:'staff',name:person.nameAr||person.name,staffId:person.id,branchId:person.branchId,category:'missing',fields});
 }
 return items;
}
export const followUpMentionChoices=workspace=>(workspace.staff??[]).filter(person=>person.status==='Active'&&hasAdministration(workspace,person)&&hasRolePermission(workspace,person,'tasks'));
function validMentionIds(workspace, ids = [], kind = 'ticket') {
 if(!Array.isArray(ids)||ids.length>30||(ids.length&&kind!=='ticket'))throw Error('Choose valid mentions.');
 if(!ids.length)return [];
 const eligible=new Set(followUpMentionChoices(workspace).map(person=>person.id));
 if(ids.some(id=>!eligible.has(id)))throw Error('Choose active administrators for mentions.');
 return [...new Set(ids)];
}
export const workspaceTaskParticipant=(record,actor)=>Boolean(actor&&
 (record.createdBy===actor||record.assigneeId===actor||record.mentionIds?.includes(actor)));
export function workspaceTaskPeople(workspace,branchId,viewer=null){
 return (workspace.staff??[]).filter(person=>person.status==='Active'&&
  (branchId==null||person.branchId===branchId)&&(!viewer||managesBranch(viewer,person.branchId)));
}
export function workspaceTaskCanInvite(record,actor){
 return actor===record.createdBy||actor===record.assigneeId;
}
const visibleItem=(workspace,item,viewer,record)=>item.workspaceTask
 ? !viewer||viewer.status==='Active'&&workspaceTaskParticipant(record,viewer.id)
 : !viewer||
 (item.kind==='ticket'&&viewer.status==='Active'&&record.assigneeId===viewer.id)||(hasAdministration(workspace,viewer)&&(item.kind==='ticket'?managesBranch(viewer,item.branchId)||(hasRolePermission(workspace,viewer,'tasks')&&record.mentionIds?.includes(viewer.id)):item.kind==='document'?record.assigneeId===viewer.id:workspace.staff.some(p=>p.id===item.staffId&&p.status!=='Removed'&&managesBranch(viewer,p.branchId))));
export function followUpTicketNumber(id) {
 let hash=2166136261;
 for(const char of id)hash=Math.imul(hash^char.codePointAt(0),16777619);
 const code=(hash>>>0)%(1000*26**3),letters=Math.floor(code/1000);
 return String(code%1000).padStart(3,'0')+String.fromCharCode(65+Math.floor(letters/676),65+Math.floor(letters/26)%26,65+letters%26);
}
export function followUpItems(workspace,today,viewer=null,now=Date.now()){
 const current=currentItems(workspace,today,viewer),records=workspace.followUpAssignments??[];
 const items=current.map(item=>({...item,assignment:records.find(r=>r.itemId===item.id)??null}));
 for(const record of records){
  if(record.waitsForTicket||items.some(item=>item.id===record.itemId)||!record.snapshot||record.snapshot.opensOn>today||!visibleItem(workspace,record.snapshot,viewer,record))continue;
  // Only archive when the source condition is actually resolved, not merely hidden or removed.
  const old=record.snapshot,person=workspace.staff.find(p=>p.id===old.staffId&&p.status!=='Removed');
  if(old.kind==='ticket'){items.push({...old,assignment:record});continue;}
  const document=[...(workspace.documents??[]),...(workspace.followUpDocuments??[])].find(d=>d.id===old.sourceId);
  const resolved=old.kind==='document'?!!document&&(old.expiresOn?document.expiresOn!==old.expiresOn&&Boolean(document.expiresOn||document.expiryConfirmedAt):Boolean(document.expiresOn||document.expiryConfirmedAt)):
   !!person&&(old.kind==='residence'?!!person.residencyExpiryDate&&person.residencyExpiryDate!==old.expiresOn:old.kind==='work-permit'?!!person.workPermitExpiryDate&&person.workPermitExpiryDate!==old.expiresOn:!current.some(i=>i.id===old.id));
  if(resolved)items.push({...old,assignment:record,autoCompleted:true});
 }
 const order={urgent:0,soon:1,missing:2};
 return items.map(item=>{
  const status=item.autoCompleted?'completed':item.assignment?.status??'new',dueOn=item.assignment?.dueOn??null;
  const days=item.kind==='ticket'&&dueOn?(Date.parse(dueOn)-Date.parse(today))/86400000:item.days;
  const reminderOn=item.assignment?.reminderOn??(dueOn&&item.expiresOn&&dueOn>item.expiresOn?dueOn:null);
  const reminderPending=Boolean((reminderOn&&today<reminderOn)||(item.documentReminderOn&&today<item.documentReminderOn));
  const reminderActive=!!reminderOn&&!reminderPending&&status!=='completed';
  const ticketWorkflow=ticketWorkflowView(item.assignment,now);
  return {...item,days,ticketWorkflow,reminderOn,reminderPending,reminderActive,number:item.number??followUpTicketNumber(item.id),status,dueOn,overdue:ticketWorkflow&&(item.assignment.ticketWorkflow||ticketWorkflow.stage==='review')?ticketWorkflow.overdue:status!=='completed'&&!!(dueOn?dueOn<today:item.expiresOn&&item.expiresOn<today)};
 }).sort((a,b)=>Number(a.status==='completed')-Number(b.status==='completed')||Number(b.overdue)-Number(a.overdue)||(order[a.category]??3)-(order[b.category]??3)||(a.days??0)-(b.days??0));
}
export function eligibleFollowUpAssignees(workspace,item,viewer=null){
 return (workspace.staff??[]).filter(person=>person.status==='Active'&&(item.kind==='ticket'&&person.branchId===item.branchId||hasRolePermission(workspace,person,'tasks')&&(!item.branchId||managesBranch(person,item.branchId)))&&(!viewer||item.kind!=='document'||person.id===viewer.id));
}
export function publicFollowUpRecords(records=[]){return records.filter(r=>!r.waitsForTicket&&!r.snapshot?.workspaceTask).map(r=>({...r,comments:(r.comments??[]).map(c=>({...c,...(c.attachment?{attachment:{name:c.attachment.name,mime:c.attachment.mime}}:{})}))}));}
function followUpAttachment(file){
 const signatures={'application/pdf':'25504446','image/png':'89504e470d0a1a0a','image/jpeg':'ffd8ff'};
 const bytes=typeof file?.data==='string'&&/^[A-Za-z0-9+/]+={0,2}$/.test(file.data)?Buffer.from(file.data,'base64'):null;
 if(typeof file?.name!=='string'||!file.name.trim()||file.name.length>180||!signatures[file.mime]||!bytes||bytes.length>2*1024*1024||!bytes.length||bytes.subarray(0,signatures[file.mime].length/2).toString('hex')!==signatures[file.mime])throw Error('Choose a PDF, PNG or JPEG up to 2 MB.');
 return {name:file.name,mime:file.mime,data:file.data};
}
const dayMs = 86400000;
const isoDay = value => new Date(value).toISOString().slice(0,10);
const validDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
 Number.isFinite(Date.parse(value)) && isoDay(value) === value;

function nextRecurringDay(day, frequency, anchor) {
 const value = new Date(day);
 if (frequency !== 'monthly') return isoDay(+value + (frequency === 'weekly' ? 7 : 1) * dayMs);
 value.setUTCDate(1);
 value.setUTCMonth(value.getUTCMonth()+1);
 const end = new Date(value);
 end.setUTCMonth(end.getUTCMonth()+1,0);
 value.setUTCDate(Math.min(anchor,end.getUTCDate()));
 return isoDay(value);
}

export function materializeRecurringFollowUps(workspace,today,now=new Date().toISOString()) {
 let changed=false, remaining=20;
 for (const series of workspace.recurringFollowUps??[]) {
  if(series.nextOn>today||!remaining)continue;
  const {id,frequency,firstOn,branchId,assigneeId,name,text,deadlineOffset}=series;
  if(!workspace.locations.some(branch=>branch.id===branchId)||
    !eligibleFollowUpAssignees(workspace,{kind:'ticket',branchId}).some(person=>person.id===assigneeId))continue;
  const occurrence=series.nextOn;
  const dueOn=isoDay(Date.parse(occurrence)+deadlineOffset*dayMs);
  const eligible=new Set(followUpMentionChoices(workspace).map(person=>person.id));
  const mentionIds=(series.mentionIds??[]).filter(id=>eligible.has(id));
  const dueAt=series.ticketDetails?.time?new Date(dueOn+'T'+series.ticketDetails.time+'+03:00').toISOString():null;
  const record=createFollowUpTicket(workspace,{requestId:id,name,branchId,assigneeId,dueOn,text,mentionIds,...series.ticketDetails,...(dueAt?{dueAt}:{})},null,occurrence,now,occurrence);
  record.snapshot.recurring=true;
  series.nextOn=nextRecurringDay(occurrence,frequency,Number(firstOn.slice(8)));
  changed=true;
  remaining--;
 }
 return changed;
}

export function createFollowUpTicket(workspace,body,viewer,today,now=new Date().toISOString(),occurrence=null,{unassigned=false,workspaceTask=false}={}){
 if(viewer&&!hasRolePermission(workspace,viewer,'tasks'))throw Error('Follow-up centre permission is required.');
 const {requestId,branchId,assigneeId,dueOn,attachments=[]}=body;
 const name=typeof body.name==='string'?body.name.trim():'';
 const text=typeof body.text==='string'?body.text.trim():'';
 if(typeof requestId!=='string'||!/^[-a-f0-9]{36}$/.test(requestId)||!name||name.length>(workspaceTask?240:180)||text.length>2000)throw Error('Enter a valid subject and comment.');
 if((!(unassigned&&branchId===null)&&!workspace.locations.some(branch=>branch.id===branchId))||(viewer&&!managesBranch(viewer,branchId)))throw Error('Choose an authorized branch.');
 const id='ticket:'+requestId+(occurrence?':'+occurrence:'');
 const records=workspace.followUpAssignments??[];
 const previous=records.find(record=>record.itemId===id);
 const actor=viewer?.id??'account-administrator';
 if(previous){
  if(previous.createdBy!==actor||Boolean(previous.snapshot.workspaceTask)!==workspaceTask||(!workspaceTask&&previous.snapshot.branchId!==branchId))throw Error('Ticket already exists.');
  return previous;
 }
 if(!occurrence&&(workspace.recurringFollowUps??[]).some(series=>series.id===requestId))throw Error('Ticket already exists.');
 const recurrence=body.recurrence;
 if(recurrence!=null&&(!['daily','weekly','monthly'].includes(recurrence.frequency)||
   !validDay(recurrence.firstOn)||recurrence.firstOn<today||dueOn<recurrence.firstOn))
  throw Error('Choose a valid recurring start date on or before the completion deadline.');
 const snapshot={id,kind:'ticket',name,branchId,...(workspaceTask?{workspaceTask:true,description:body.description}:{}),...(recurrence?{recurring:true,opensOn:recurrence.firstOn}:{})};
 if(!(unassigned&&assigneeId===null)&&!eligibleFollowUpAssignees(workspace,snapshot,viewer).some(person=>person.id===assigneeId))throw Error('Choose an active administrator authorized for this branch.');
 if(!((unassigned||workspaceTask)&&dueOn===null)&&(!validDay(dueOn)||dueOn<today))throw Error('Choose today or a future completion deadline.');
 if(!Array.isArray(attachments)||attachments.length>3)throw Error('Choose up to three attachments.');
 const mentionIds=validMentionIds(workspace,body.mentionIds);
 if(mentionIds.length&&!text)throw Error('Enter a valid subject and comment.');
 const mentions=mentionIds.length?{mentionIds}:{};
 const files=attachments.map(followUpAttachment);
 const used=new Set([...followUpItems(workspace,today).map(item=>item.number),...records.map(record=>record.snapshot?.number).filter(Boolean)]);
 let index=0;
 do{snapshot.number=followUpTicketNumber(id+':'+index++);}while(used.has(snapshot.number));
 const ticketWorkflow=initializeTicketWorkflow(body,recurrence?Math.max(Date.parse(now),Date.parse(recurrence.firstOn+'T09:00:00+03:00')):Date.parse(now),{recurring:Boolean(occurrence||recurrence),workspaceTask});
 const event={at:now,by:actor};
 const comments=files.length?files.map((file,index)=>({...event,id:'initial-'+index,text:index===0?text:'',...(index===0?mentions:{}),attachment:file})):
  text?[{...event,id:'initial-0',text,...mentions}]:[];
 const record={itemId:id,snapshot,...(ticketWorkflow?{ticketWorkflow}:{}),version:1,status:'new',assigneeId,dueOn,createdBy:actor,assignedBy:actor,assignedAt:now,comments,...mentions,
  events:[{...event,type:'details',from:{assigneeId:null,dueOn:null,status:'new'},to:{assigneeId,dueOn,status:'new'}}]};
 if(body.nextTicket!=null){
  const next=body.nextTicket;
  if(recurrence||occurrence||typeof next!=='object'||next.nextTicket!=null||next.recurrence!=null||
     next.requestId===requestId||records.some(item=>item.itemId==='ticket:'+next.requestId))
   throw Error('Choose two different linked tickets without a recurrence schedule.');
  const draft={...workspace,followUpAssignments:[...records,record]};
  const successor=createFollowUpTicket(draft,next,viewer,today,now);
  snapshot.linked=true;
  successor.waitsForTicket=id;
  workspace.followUpAssignments=draft.followUpAssignments;
 }else workspace.followUpAssignments=[...records,record];
 if(recurrence){
  const {frequency,firstOn}=recurrence;
  (workspace.recurringFollowUps??=[]).push({id:requestId,frequency,firstOn,branchId,assigneeId,name,text,...mentions,
   deadlineOffset:(Date.parse(dueOn)-Date.parse(firstOn))/dayMs,
   nextOn:nextRecurringDay(firstOn,frequency,Number(firstOn.slice(8))),...(ticketWorkflow?{ticketDetails:{criteria:ticketWorkflow.criteria,priority:ticketWorkflow.priority,time:new Date(Date.parse(ticketWorkflow.dueAt)+10_800_000).toISOString().slice(11,23)}}:{})});
 }
 return record;
}
export function followUpCommentRecipient(record, actor) {
 const recipient = actor===record.assigneeId
  ? record.createdBy ?? record.assignedBy
  : record.assigneeId;
 return recipient && recipient!==actor ? recipient : null;
}

export function followUpCommentAlerts(workspace, today, viewer, owner=false) {
 if(!owner && !viewer)return [];
 const recipient=owner?'account-administrator':viewer.id;
 const result=[];
 for(const item of followUpItems(workspace,today,owner?null:viewer)){
  const record=item.assignment;
  if(!record || (!owner && item.kind==='document' && record.assigneeId!==viewer.id))continue;
  for(const comment of record.comments??[]){
   if(item.workspaceTask){
    if(comment.by===recipient||!workspaceTaskParticipant(record,recipient))continue;
    const mentioned=comment.mentionIds?.includes(recipient);
    if(mentioned||record.createdBy===recipient||record.assigneeId===recipient)
     result.push({itemId:item.id,commentId:comment.id,name:item.name,by:comment.by,at:comment.at,workspaceTask:true,mentioned:Boolean(mentioned)});
    continue;
   }
   if(comment.notifyTo!==recipient || (comment.by!==record.assigneeId && !owner && record.assigneeId!==recipient))continue;
   result.push({itemId:item.id,commentId:comment.id,name:item.name,by:comment.by,at:comment.at});
  }
 }
 return result.sort((a,b)=>b.at.localeCompare(a.at)).slice(0,100);
}

export function followUpDeliveryReviewer(record) {
 const assignedBy=record?.assignedBy??record?.createdBy;
 return assignedBy&&assignedBy!==record.assigneeId?assignedBy:'account-administrator';
}

export function canManageTicketClosure(record, actor) {
 return Boolean(actor && (actor==='account-administrator'||actor===record?.createdBy||
   (actor!==record?.assigneeId&&(actor===record?.assignedBy||actor===record?.delivery?.reviewerId))));
}

export function updateFollowUp(workspace,body,viewer=null,today,now=new Date().toISOString(),{workspaceTask=false}={}){
 const item=followUpItems(workspace,today,viewer,Date.parse(now)).find(i=>i.id===body.itemId);
 if(item&&Boolean(item.workspaceTask)!==workspaceTask)throw Error('This task action is unavailable.');
 const manager=!viewer||hasRolePermission(workspace,viewer,'tasks');
 const assigned=Boolean(viewer&&item?.kind==='ticket'&&item.assignment?.assigneeId===viewer.id);
 const workspaceChat=item?.workspaceTask&&workspaceTaskParticipant(item.assignment,viewer?.id??'account-administrator')&&body.operation==='comment';
 if(!manager&&!workspaceChat&&!(assigned&&(ticketOperations.has(body.operation)||['comment','delete-comment'].includes(body.operation))))throw Error('Follow-up centre permission is required.');
 if(!item)throw Error('Follow-up item not found or outside your branch permissions.');
 const records=workspace.followUpAssignments??[],old=records.find(r=>r.itemId===item.id);
 if(viewer&&item.kind==='document'&&old?.assigneeId!==viewer.id)throw Error('Only the assigned administrator can update this company document follow-up.');
 if(body.expectedVersion!==undefined&&body.expectedVersion!==(old?.version??0))throw Error('Follow-up changed. Refresh and try again.');
 if(item.autoCompleted)throw Error('This follow-up was completed automatically after its source was updated.');
 const record={...old,itemId:item.id,snapshot:old?.snapshot??Object.fromEntries(Object.entries(item).filter(([key])=>!['assignment','status','dueOn','overdue','reminderOn','reminderPending','reminderActive'].includes(key))),version:(old?.version??0)+1,status:old?.status??'new',comments:[...(old?.comments??[])],events:[...(old?.events??[])]};
 const actor=viewer?.id??'account-administrator',event={at:now,by:actor};
 if(item.workspaceTask&&(!workspaceTaskParticipant(old,actor)||(!workspaceChat&&!ticketOperations.has(body.operation))))throw Error('This task action is unavailable.');
 const mentionOnly=viewer&&item.kind==='ticket'&&!managesBranch(viewer,item.branchId)&&viewer.id!==old?.assigneeId;
 if(mentionOnly&&!['comment','delete-comment'].includes(body.operation))throw Error('Mentioned administrators can only comment.');
 if(ticketOperations.has(body.operation)){
  if(item.kind!=='ticket')throw Error('Choose a ticket.');
  applyTicketAction(record,body,actor,manager&&(!viewer||managesBranch(viewer,item.branchId)),Date.parse(now));
 }else if(item.kind==='ticket'&&record.ticketWorkflow&&['submit-delivery','approve-delivery','close-ticket','request-close','cancel-close','approve-close','reject-close'].includes(body.operation)){
  throw Error('Use the ticket workflow to submit or approve this ticket.');
 }else if(body.operation==='details'){
  if(item.kind==='ticket'&&body.status!==item.status&&[item.status,body.status].includes('completed'))
   throw Error('Ticket closure requires an approved request.');
  if(item.kind==='ticket'&&record.ticketWorkflow&&((record.status!==body.status&&old?.assigneeId===body.assigneeId)||['review','waiting','cancelled','completed'].includes(item.ticketWorkflow.stage)))throw Error('Use the ticket workflow to change this ticket.');
  if(old?.closureRequest&&old.assigneeId!==body.assigneeId)throw Error('Resolve the closure request before reassigning the ticket.');

  if(old?.assigneeId && item.status!=='completed' && body.status==='completed')
   throw Error('The assignee must submit this task for approval before it can be closed.');
  if((body.assigneeId||record.ticketWorkflow)&&old?.assigneeId!==body.assigneeId&&body.status!=='completed')body={...body,status:'new'};
  if(viewer&&item.kind==='document'&&body.assigneeId!==viewer.id)throw Error('Only the account administrator can reassign company document follow-ups.');
  if(!['new','in-progress','completed'].includes(body.status))throw Error('Choose a valid follow-up status.');
  if(body.dueOn!==null&&(!/^\d{4}-\d{2}-\d{2}$/.test(body.dueOn??'')||!Number.isFinite(Date.parse(body.dueOn))||new Date(body.dueOn).toISOString().slice(0,10)!==body.dueOn))throw Error('Choose a valid due date.');
  if(body.reminderOn!=null&&(!/^\d{4}-\d{2}-\d{2}$/.test(body.reminderOn??'')||!Number.isFinite(Date.parse(body.reminderOn))||new Date(body.reminderOn).toISOString().slice(0,10)!==body.reminderOn))throw Error('Choose a valid reminder date.');
  const reminderOn=body.reminderOn===undefined?old?.reminderOn:body.reminderOn;
  const deadline=body.dueOn??item.expiresOn;
  if(reminderOn && deadline && reminderOn>deadline &&
    (reminderOn!==old?.reminderOn || body.dueOn!==(old?.dueOn??null)))
   throw Error('Choose a reminder date on or before the deadline.');
  const person=eligibleFollowUpAssignees(workspace,item,viewer).find(p=>p.id===body.assigneeId);
  if(body.assigneeId!==null&&!person)throw Error('Choose an active administrator authorized for this branch.');
  if(old?.assigneeId!==body.assigneeId){delete record.delivery;record.assignedAt=now;record.assignedBy=actor;delete record.receivedAt;delete record.receivedBy;record.history=[...(old?.history??[]),...(old?[{assigneeId:old.assigneeId,assignedAt:old.assignedAt,assignedBy:old.assignedBy}]:[])];}
  resetTicketWorkflow(record,now,body.dueOn,old?.assigneeId!==body.assigneeId);
  Object.assign(record,{assigneeId:body.assigneeId,dueOn:body.dueOn,status:body.status});
  if(body.reminderOn!==undefined)record.reminderOn=body.reminderOn;
  record.completedAt=body.status==='completed'?(old?.completedAt??now):null;
  record.events.push({...event,type:'details',from:{assigneeId:old?.assigneeId??null,dueOn:old?.dueOn??null,reminderOn:old?.reminderOn??null,status:old?.status??'new'},to:{assigneeId:record.assigneeId,dueOn:record.dueOn,reminderOn:record.reminderOn??null,status:record.status}});
 }else if(body.operation==='submit-delivery'){
  if(!viewer || old?.assigneeId!==viewer.id || item.status!=='in-progress' || old.delivery?.state==='pending')
   throw Error('Only the assignee can submit an in-progress task for approval.');
  record.delivery={state:'pending',submittedAt:now,submittedBy:actor,reviewerId:followUpDeliveryReviewer(old)};
  record.events.push({...event,type:'delivery-submitted'});
 }else if(body.operation==='approve-delivery'){
  if(old?.delivery?.state!=='pending' || old.delivery.reviewerId!==actor || actor===old.assigneeId)
   throw Error('Only the person who assigned this task can approve delivery.');
  record.delivery={...old.delivery,state:'approved',decidedAt:now,decidedBy:actor};
  record.status='completed';
  record.completedAt=now;
  record.events.push({...event,type:'delivery-approved'});
 }else if(['close-ticket','request-close','cancel-close','approve-close','reject-close'].includes(body.operation)){
  if(item.kind!=='ticket'||item.status==='completed'||body.expectedVersion===undefined)throw Error('Choose an open ticket.');
  const pending=old.closureRequest;
  const submitting=['close-ticket','request-close'].includes(body.operation);
  if(submitting&&body.closureNote!==undefined&&(typeof body.closureNote!=='string'||body.closureNote.length>2000))
   throw Error('Enter a closure note up to 2000 characters.');
  const note=submitting?body.closureNote?.trim():pending?.note;
  if(body.operation==='close-ticket'){
   if(!canManageTicketClosure(old,actor))throw Error('Only the ticket manager can close the ticket.');
   if(pending)throw Error('Resolve the pending closure request before closing this ticket.');
   record.status='completed';
   record.completedAt=now;
  }else if(body.operation==='request-close'){
   if(!viewer||viewer.id!==old.assigneeId||pending)throw Error('Only the assigned administrator can request closure.');
   record.closureRequest={by:actor,at:now,...(note?{note}:{})};
  }else{
   if(!pending)throw Error('There is no pending closure request.');
   if(body.operation==='cancel-close'){
    if(!viewer||pending.by!==actor)throw Error('Only the requester can cancel closure.');
   }else if(!canManageTicketClosure(old,actor))throw Error('Only the ticket manager can decide closure.');
   delete record.closureRequest;
   if(body.operation==='approve-close'){record.status='completed';record.completedAt=now;}
  }
  if(record.status==='completed'){
   if(old.delivery?.state==='pending')record.delivery={...old.delivery,state:'approved',decidedAt:now,decidedBy:actor};
   record.completedClosure={...event,note:note||''};
  }
  record.events.push({...event,type:body.operation,...(note?{note}:{}),from:{status:old.status},to:{status:record.status,assigneeId:record.assigneeId,dueOn:record.dueOn}});
 }else if(body.operation==='delete-comment'){
  if(body.expectedVersion===undefined)throw Error('Follow-up changed. Refresh and try again.');
  const message=record.comments.find(comment=>comment.id===body.commentId&&comment.by===actor);
  if(!message)throw Error('Only the author can delete this message.');
  record.comments=record.comments.filter(comment=>comment.id!==message.id);
  record.events.push({...event,type:'comment-deleted',commentId:message.id});
 }else if(body.operation!=='comment')throw Error('Choose a valid follow-up operation.');
 const comment=body.operation==='comment'?body:body.operation==='details'?body.comment:null;
 if(comment!=null){
  if(item.kind==='ticket'&&['completed','cancelled'].includes(item.status))throw Error('This ticket is closed.');
  const text=typeof comment.text==='string'?comment.text.trim():'';
  const files=item.workspaceTask?comment.attachments??[]:[];
  if(!Array.isArray(files)||files.length>3)throw Error('Choose up to three attachments.');
  if(text.length>2000||(!text&&!comment.attachment&&!files.length))throw Error('Enter a comment up to 2000 characters or attach a file.');
  if(record.comments.length>=100)throw Error('The comment limit for this follow-up has been reached.');
  const file=comment.attachment?followUpAttachment(comment.attachment):null;
  const attachments=files.map(followUpAttachment);
  let mentionIds;
  if(item.workspaceTask){
   const ids=comment.mentionIds??[];
   if(!Array.isArray(ids)||ids.length>30)throw Error('Choose valid mentions.');
   const people=workspaceTaskCanInvite(record,actor)?workspaceTaskPeople(workspace,item.branchId):[];
   if(ids.some(id=>!people.some(person=>person.id===id)))throw Error('Choose an active employee in this branch.');
   mentionIds=[...new Set(ids)];
  }else mentionIds=validMentionIds(workspace,comment.mentionIds??[],item.kind);
  if(mentionIds.length)record.mentionIds=[...new Set([...(record.mentionIds??[]),...mentionIds])];
  record.comments.push({...event,id:record.version+'-'+now,text,notifyTo:followUpCommentRecipient(record,actor),...(mentionIds.length?{mentionIds}:{}),...(file?{attachment:file}:{}),
   ...(attachments.length?{attachments}:{})});
  record.events.push({...event,type:'comment'});
 }
 workspace.followUpAssignments=[...records.filter(r=>r.itemId!==item.id),record];
 if(old?.status!=='completed'&&record.status==='completed'){
  workspace.followUpAssignments=workspace.followUpAssignments.map(successor=>{
   if(successor.waitsForTicket!==item.id)return successor;
   const {waitsForTicket,...opened}=successor;
   opened.assignedAt=now;
   resetTicketWorkflow(opened,now,opened.dueOn,true);
   if(!eligibleFollowUpAssignees(workspace,opened.snapshot).some(person=>person.id===opened.assigneeId))
    opened.assigneeId=null;
   return opened;
  });
 }
 return record;
}
export function assignFollowUp(workspace,{itemId,assigneeId},viewer=null,today,now=new Date().toISOString()){
 const old=(workspace.followUpAssignments??[]).find(r=>r.itemId===itemId);
 return updateFollowUp(workspace,{itemId,assigneeId,operation:'details',status:old?.status??'new',dueOn:old?.dueOn??null},viewer,today,now);
}
export function deleteFollowUpTicket(workspace,{itemId,expectedVersion},viewer,today){
 if(viewer&&!hasRolePermission(workspace,viewer,'tasks'))return 403;
 const item=followUpItems(workspace,today,viewer).find(item=>item.id===itemId&&item.kind==='ticket');
 if(item&&viewer&&!managesBranch(viewer,item.branchId))return 404;
 if(!item)return 404;
 if(item.assignment.version!==expectedVersion)return 409;
 if(item.assignment.ticketWorkflow||item.recurring&&item.status!=='completed')return 403;
 workspace.followUpAssignments=workspace.followUpAssignments.filter(record=>record.itemId!==item.id&&record.waitsForTicket!==item.id);
 return 200;
}
export function receiveFollowUp(workspace,{itemId,expectedVersion},viewer,today,now=new Date().toISOString()){
 const item=viewer&&followUpItems(workspace,today,viewer,Date.parse(now)).find(i=>i.id===itemId);
 if(item?.kind==='ticket'&&(item.assignment.ticketWorkflow||!hasRolePermission(workspace,viewer,'tasks'))){
  if(item.status==='in-progress'&&item.assignment.receivedAt&&item.assignment.assigneeId===viewer.id)return item.assignment;
  return updateFollowUp(workspace,{itemId,expectedVersion,operation:'ticket-receive'},viewer,today,now);
 }
 if(viewer&&!hasRolePermission(workspace,viewer,'tasks'))throw Error('Follow-up centre permission is required.');
 if(!item||item.assignment?.assigneeId!==viewer.id)throw Error('Only the assigned administrator can receive this task.');
 if(item.status==='completed')throw Error('This task is already completed.');
 if(item.status==='in-progress'&&item.assignment.receivedAt)return item.assignment;
 if(!Number.isSafeInteger(expectedVersion)||expectedVersion!==item.assignment.version)throw Error('Follow-up changed. Refresh and try again.');
 const record=updateFollowUp(workspace,{itemId,expectedVersion,operation:'details',assigneeId:viewer.id,status:'in-progress',dueOn:item.dueOn??null},viewer,today,now);
 record.receivedAt=now;record.receivedBy=viewer.id;record.events.at(-1).type='received';return record;
}
export function assignFollowUpBatch(workspace,{items,assigneeId},viewer=null,today,now=new Date().toISOString()){
 if(!Array.isArray(items)||!items.length||items.length>1000||typeof assigneeId!=='string'||!assigneeId||items.some(i=>!i||typeof i.itemId!=='string'||!Number.isSafeInteger(i.expectedVersion)||i.expectedVersion<0)||new Set(items.map(i=>i.itemId)).size!==items.length)throw Error('Choose valid follow-ups and an administrator.');
 const draft=structuredClone(workspace),visible=followUpItems(draft,today,viewer);
 for(const entry of items){
  const item=visible.find(i=>i.id===entry.itemId);
  if(!item||item.status==='completed')throw Error('A follow-up is completed, unavailable or outside your branch permissions. Refresh and try again.');
  updateFollowUp(draft,{...entry,assigneeId,operation:'details',status:item.status,dueOn:item.dueOn??null},viewer,today,now);
 }
 workspace.followUpAssignments=draft.followUpAssignments;
 return items.length;
}

export const followUpReminderDeferred = item => item.kind!=='ticket' && item.status!=='completed' && Boolean((item.assignment?.reminderOn || item.documentReminderOn) && item.reminderPending);
export const pendingFollowUpCount=(workspace,today,viewer=null)=>followUpItems(workspace,today,viewer).filter(item=>!['completed','cancelled'].includes(item.status)&&!followUpReminderDeferred(item)).length;
export const isArchivedFollowUpTicket = item => ['completed','cancelled'].includes(item?.ticketWorkflow?.stage);
export const activeFollowUpTicketCount = items =>
 items.filter(item=>item.kind==='ticket' && !isArchivedFollowUpTicket(item)).length;
