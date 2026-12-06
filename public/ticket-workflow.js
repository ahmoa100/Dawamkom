const hour = 3_600_000;
const day = 24 * hour;
const offset = 3 * hour;
const firstHour = 9;
const lastHour = 17;
const ms = value => typeof value === 'string' ? Date.parse(value) : NaN;
const iso = value => new Date(value).toISOString();
export const ticketDay = time => iso(time+offset).slice(0,10);
const startOfDay = time => Math.floor((time+offset)/day)*day-offset;
const workingDay = dayStart => new Date(dayStart+offset).getUTCDay() < 5;

export const ticketPolicy = Object.freeze({receiptHours:2,reviewHours:4,remindHours:1,escalateHours:2});
export const ticketOperations = new Set([
 'ticket-receive','ticket-submit','ticket-approve','ticket-return','ticket-request-extension',
 'ticket-approve-extension','ticket-reject-extension','ticket-defer','ticket-resume','ticket-cancel','ticket-reopen'
]);

export function addTicketWorkHours(time, hours) {
 if(!Number.isFinite(time)||!Number.isFinite(hours))return NaN;
 let remaining = hours*hour;
 while (remaining > 0) {
  const start = startOfDay(time);
  if (!workingDay(start) || time >= start+lastHour*hour) {
   time = start+day+firstHour*hour;
   continue;
  }
  time = Math.max(time,start+firstHour*hour);
  const step = Math.min(remaining,start+lastHour*hour-time);
  time += step;
  remaining -= step;
 }
 return time;
}

function subtractTicketWorkHours(time,hours) {
 let remaining=hours*hour;
 while(remaining>0){
  const start=startOfDay(time);
  if(!workingDay(start)||time<=start+firstHour*hour){
   time=start-day+lastHour*hour;
   continue;
  }
  time=Math.min(time,start+lastHour*hour);
  const step=Math.min(remaining,time-start-firstHour*hour);
  time-=step;
  remaining-=step;
 }
 return time;
}

function workHoursBetween(from,to) {
 let total=0;
 for(let date=startOfDay(from);date<to;date+=day){
  if(workingDay(date))total+=Math.max(0,Math.min(to,date+lastHour*hour)-Math.max(from,date+firstHour*hour));
 }
 return total/hour;
}

const boundedText = (value,message,limit=2000) => {
 if(typeof value!=='string'||!value.trim()||value.trim().length>limit)throw Error(message);
 return value.trim();
};
const label = (value,message) => boundedText(value,message,300);
function deadline(value,now,label='Choose a deadline after the current time.') {
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value))throw Error(label);
 const time=ms(value);
 if(!Number.isFinite(time)||iso(time)!==value||time<=now||time>now+366*day)throw Error(label);
 return time;
}
const dayDeadline = dueOn => dueOn ? ms(dueOn+'T23:59:59.999+03:00'):NaN;
const ticketDue = (workflow,dueOn) => workflow?.dueAt==null?dayDeadline(dueOn):ms(workflow.dueAt);
const viewState=(record,workflow)=>record.status==='completed'?'completed':record.status==='cancelled'?'cancelled':
 workflow.wait?'waiting':workflow.submission||record.closureRequest||record.delivery?.state==='pending'?'review':
 record.status==='in-progress'?'in-progress':'new';

function projection(record) {
 const workflow=record.ticketWorkflow??{};
 const pending=record.closureRequest||record.delivery?.state==='pending'&&record.delivery;
 const submittedAt=workflow.submission?.at??(pending?pending.at??pending.submittedAt:undefined);
 const reviewer=workflow.submission?.reviewer??pending?.reviewerId;
 const due=ticketDue(workflow,record.dueOn);
 return {
  ...workflow, criteria:workflow.criteria??'',priority:workflow.priority??'normal',
  dueAt:Number.isFinite(due)?iso(due):null,
  receiptAt:workflow.receiptAt??(record.ticketWorkflow&&record.assigneeId&&Number.isFinite(ms(record.assignedAt))?iso(addTicketWorkHours(ms(record.assignedAt),ticketPolicy.receiptHours)):null),
  submission:Number.isFinite(ms(submittedAt))?{at:submittedAt,reviewer,reviewAt:workflow.submission?.reviewAt??iso(addTicketWorkHours(ms(submittedAt),ticketPolicy.reviewHours)),
   onTime:workflow.submission?.onTime??(!Number.isFinite(due)||ms(submittedAt)<=due),note:workflow.submission?.note??pending?.note}:null
 };
}

export function ticketWorkflowView(record,now=Date.now()){
 if(!record||record.snapshot?.kind!=='ticket')return null;
 const workflow=projection(record),stage=viewState(record,workflow);
 const deadlines={new:workflow.receiptAt,'in-progress':workflow.dueAt,review:workflow.submission?.reviewAt};
 const phase={new:'receipt','in-progress':'delivery',review:'review'}[stage]??null;
 const activeDeadline=deadlines[stage]??null;
 return {stage,phase,activeDeadline,overdue:Boolean(activeDeadline&&ms(activeDeadline)<now), criteria:workflow.criteria,
  priority:workflow.priority,dueAt:workflow.dueAt,receiptAt:workflow.receiptAt,receivedAt:record.receivedAt??null,
  submission:workflow.submission??workflow.lastSubmission??null,completedAt:record.completedAt??null,wait:workflow.wait??null,
  extension:workflow.extension??null,cancellation:workflow.cancellation??null};
}

export function initializeTicketWorkflow(body,now,{recurring=false,workspaceTask=false}={}){
 if(workspaceTask){
  const due=dayDeadline(body.dueOn);
  return {priority:'normal',dueAt:Number.isFinite(due)?iso(due):null,
   receiptAt:iso(Number.isFinite(due)?Math.min(due,addTicketWorkHours(now,ticketPolicy.receiptHours)):addTicketWorkHours(now,ticketPolicy.receiptHours)),cycle:1,notices:[]};
 }
 if(body.criteria===undefined&&body.priority===undefined&&body.dueAt===undefined)return undefined;
 const criteria=boundedText(body.criteria,'Enter the completion criteria.');
 if(!['normal','high'].includes(body.priority))throw Error('Choose a valid priority.');
 const due=body.dueAt==null?dayDeadline(body.dueOn):deadline(body.dueAt,recurring?dayDeadline(body.dueOn)-day:now);
 if(!Number.isFinite(due)||(!recurring&&due<=now)||ticketDay(due)!==body.dueOn)throw Error('Choose a completion deadline after the current time.');
 const receipt=Math.min(due,addTicketWorkHours(now,ticketPolicy.receiptHours));
 return {criteria,priority:body.priority,dueAt:iso(due),receiptAt:iso(receipt),cycle:1,notices:[]};
}

export function ticketCanManage(record,actor,scope){
 return Boolean(scope&&actor&&actor!==record.assigneeId&&
  (actor==='account-administrator'||actor===record.assignedBy||actor===record.createdBy||
    actor===record.ticketWorkflow?.submission?.reviewer||actor===record.delivery?.reviewerId));
}

export function ticketWorkflowActions(record,actor,scope){
 const view=ticketWorkflowView(record);
 if(!view)return [];
 const own=Boolean(actor&&record.assigneeId===actor);
 const manager=ticketCanManage(record,actor,scope);
 const actions=[];
 if(own&&view.stage==='new')actions.push('ticket-receive');
 if(own&&view.stage==='in-progress'){
  actions.push('ticket-submit');
  if(!view.extension)actions.push('ticket-request-extension');
 }
 if(manager){
  if(view.stage==='review')actions.push('ticket-approve','ticket-return');
  if(view.stage==='in-progress'){
   if(view.extension)actions.push('ticket-approve-extension','ticket-reject-extension');
   actions.push('ticket-defer');
  }
  if(view.stage==='waiting')actions.push('ticket-resume');
  if(view.stage==='completed')actions.push('ticket-reopen');
  if(!['completed','cancelled'].includes(view.stage))actions.push('ticket-cancel');
 }
 return actions;
}

function resume(record,workflow,at){
 const paused=workHoursBetween(ms(workflow.wait.from),at);
 if(workflow.dueAt){
  workflow.dueAt=iso(addTicketWorkHours(ms(workflow.dueAt),paused));
  record.dueOn=ticketDay(ms(workflow.dueAt));
 }
 workflow.wait=null;
 workflow.cycle++;
}

export function applyTicketAction(record,body,actor,scope,now=Date.now()){
 if(!Number.isSafeInteger(body.expectedVersion)||!ticketWorkflowActions(record,actor,scope).includes(body.operation))
  throw Error('This ticket action is unavailable.');
 const before={status:record.status,dueOn:record.dueOn};
 const workflow={cycle:1,notices:[],...projection(record)};
 const at=iso(now), operation=body.operation;
 let note;
 switch(operation){
  case 'ticket-receive':
   record.status='in-progress';
   record.receivedAt=at;record.receivedBy=actor;
   break;
  case 'ticket-submit': {
   note=boundedText(body.note,'Enter the delivery summary.');
   const reviewer=record.assignedBy&&record.assignedBy!==actor?record.assignedBy:record.createdBy&&record.createdBy!==actor?record.createdBy:'account-administrator';
   workflow.submission={at,note,reviewer,reviewAt:iso(addTicketWorkHours(now,ticketPolicy.reviewHours)),onTime:!workflow.dueAt||now<=ms(workflow.dueAt)};
   workflow.extension=null;
   break;
  }
  case 'ticket-approve':
   workflow.lastSubmission=workflow.submission;
   workflow.submission=null;
   record.completedAt=at;
   record.status='completed';
   record.completedClosure={by:actor,at,note:workflow.lastSubmission?.note??''};
   break;
  case 'ticket-return':
  case 'ticket-reopen':
   note=boundedText(body.note,'Enter the reason.');
   workflow.dueAt=iso(deadline(body.dueAt,now));
   workflow.cycle++;
   workflow.lastSubmission=workflow.submission??workflow.lastSubmission;
   workflow.submission=null;
   record.dueOn=ticketDay(ms(workflow.dueAt));
   record.status='in-progress';
   delete record.completedAt;
   delete record.completedClosure;
   break;
  case 'ticket-request-extension':
   note=boundedText(body.note,'Enter the extension reason.');
   workflow.extension={at,by:actor,reason:note,dueAt:iso(deadline(body.dueAt,Math.max(ms(workflow.dueAt)||0,now)))};
   break;
  case 'ticket-approve-extension':
  case 'ticket-reject-extension':
   note=boundedText(body.note,'Enter the decision reason.');
   if(operation==='ticket-approve-extension'){
    workflow.dueAt=iso(deadline(workflow.extension.dueAt,now));
    record.dueOn=ticketDay(ms(workflow.dueAt));
    workflow.cycle++;
   }
   workflow.extension=null;
   break;
  case 'ticket-defer':
   note=label(body.note,'Enter the reason for deferral.');
   if(!Number.isInteger(body.hours)||body.hours<1||body.hours>40)throw Error('Choose between 1 and 40 working hours.');
   workflow.wait={from:at,until:iso(addTicketWorkHours(now,body.hours)),reason:note};
   break;
  case 'ticket-resume':
   resume(record,workflow,now);
   break;
  case 'ticket-cancel':
   note=boundedText(body.note,'Enter the cancellation reason.');
   record.status='cancelled';
   workflow.wait=null;
   workflow.extension=null;
   workflow.lastSubmission=workflow.submission??workflow.lastSubmission;
   workflow.submission=null;
   workflow.cancellation={by:actor,at,reason:note};
   break;
 }
 delete record.closureRequest;
 delete record.delivery;
 record.ticketWorkflow=workflow;
 record.events.push({type:operation,by:actor,at,...(note?{note}:{}),from:before,to:{status:record.status,dueOn:record.dueOn}});
}

export function resetTicketWorkflow(record,now,dueOn,assigneeChanged){
 if(!record.ticketWorkflow)return;
 const workflow={...record.ticketWorkflow};
 if(record.dueOn!==dueOn)workflow.dueAt=dueOn?iso(dayDeadline(dueOn)):null;
 if(assigneeChanged){
  workflow.wait=null;
  workflow.extension=null;
  const receipt=addTicketWorkHours(ms(now),ticketPolicy.receiptHours);
  workflow.receiptAt=iso(Math.min(ticketDue(workflow,dueOn)||Infinity,receipt));
  workflow.cycle++;
 }
 record.ticketWorkflow=workflow;
}

export function ticketNotices(record,actor){
 return (record.ticketWorkflow?.notices??[]).filter(notice=>notice.recipient===actor);
}

export function advanceTicketWorkflows(workspace,at,managerEligible=person=>person?.status==='Active'){
 let changed=false;
 const staff=new Map((workspace.staff??[]).map(person=>[person.id,person]));
 const stamp=new Date(at).toISOString();
 for(const record of workspace.followUpAssignments??[]){
  if(!record.ticketWorkflow||record.waitsForTicket||record.snapshot.opensOn>ticketDay(at)||!record.assigneeId||
    ['cancelled','completed'].includes(record.status))continue;
  const workflow=record.ticketWorkflow;
  if(workflow.wait&&ms(workflow.wait.until)<=at){
   const resumeAt=workflow.wait.until;
   resume(record,workflow,ms(resumeAt));
   record.version++;
   record.events.push({type:'ticket-auto-resume',by:'system',at:resumeAt});
   changed=true;
  }
  const view=ticketWorkflowView(record,at), due=ms(view.activeDeadline);
  if(!Number.isFinite(due))continue;
  const reviewer=view.submission?.reviewer;
  const assignee=staff.get(record.assigneeId);
  const assignedManager=staff.get(assignee?.managerId);
  const reviewingManager=staff.get(staff.get(reviewer)?.managerId);
  const recipient=view.phase==='review'?(reviewer??'account-administrator'):record.assigneeId;
  const escalation=view.phase==='review'?reviewingManager:assignedManager;
  const escalationId=managerEligible(escalation,record.snapshot.branchId)&&escalation.id!==recipient?escalation.id:'account-administrator';
  const scheduled=[
   ['reminder',Math.max(subtractTicketWorkHours(due,ticketPolicy.remindHours),ms(view.phase==='review'?view.submission?.at:record.assignedAt)||0),recipient],
   ['late',due+1,recipient],
   ['escalation',addTicketWorkHours(due,ticketPolicy.escalateHours),escalationId]
  ];
  for(const [type,when,to] of scheduled){
   const id=[workflow.cycle,view.phase,due,type].join(':');
   const notices=workflow.notices??=[];
   if(at<when||notices.some(notice=>notice.id===id))continue;
   notices.push({id,type,phase:view.phase,recipient:to,at:stamp});
   if(notices.length>120)notices.shift();
   changed=true;
  }
 }
 return changed;
}
