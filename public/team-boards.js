const get=id=>document.getElementById(id);
const prefix=location.pathname.replace(/\/team-boards\/?$/,'');
const endpoint=prefix+'/api/team-boards';
let boards=[],people=[],actor,current=null,next=1,selected,hand=false,save;
const pending=new Map();
const button=(text,fn)=>Object.assign(document.createElement('button'),{type:'button',textContent:text,onclick:fn});
const board=()=>boards.find(item=>item.id===current);
const status=text=>get('status').textContent=text;
let writeQueue=Promise.resolve();
function request(values){
 if(!values)return sendRequest();
 const write=writeQueue.then(()=>sendRequest(values));
 writeQueue=write.catch(()=>{});
 return write;
}
async function sendRequest(values){
  const response=await fetch(endpoint,values?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)}:{cache:'no-store'});
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'تعذّر الاتصال. حاول مجددًا.');
  return result;
}
function receive(result,savedId){
  const savedItems=boards.find(item=>item.id===savedId)?.items;
  const confirmedMembers=new Map(boards.map(item=>[item.id,item.members]));
  actor=result.actor;
  people=result.people;
  boards=result.boards.map(item=>{
    if(savedId&&confirmedMembers.has(item.id))item={...item,members:confirmedMembers.get(item.id)};
    const local=pending.get(item.id);
    return local?{...item,items:local.items,version:local.version}:item.id===savedId?{...item,items:savedItems??item.items}:item;
  });
  if(!boards.some(item=>item.id===current))current=boards.find(item=>item.id===new URLSearchParams(location.search).get('board'))?.id??boards[0]?.id??null;
  next=Math.max(next,1,...boards.flatMap(item=>item.items.map(element=>element.id+1)));
}
const draftKey=id=>'dawamkom-board-draft:'+prefix+':'+actor.id+':'+id;
function storeDraft(id,draft){
  try{
    if(draft)sessionStorage.setItem(draftKey(id),JSON.stringify({items:draft.items,version:draft.version}));
    else sessionStorage.removeItem(draftKey(id));
  }catch {/* Storage may be unavailable. */}
}
function changed(item){
  if(!canEdit())return;
  item=boards.find(candidate=>candidate.id===item?.id);
  if(!item)return;
  let draft=pending.get(item.id);
  if(!draft){draft={items:item.items,version:item.version,sequence:0};pending.set(item.id,draft)}
  draft.items=item.items;
  draft.sequence++;
  storeDraft(item.id,draft);
  clearTimeout(draft.timer);
  draft.timer=setTimeout(()=>void flush(item.id),350);
}
async function flush(id){
  const draft=pending.get(id);
  if(!draft||draft.saving||draft.conflict)return;
  draft.saving=true;
  const sequence=draft.sequence;
  try{
    const result=await request({operation:'save',id,version:draft.version,items:draft.items});
    draft.version=result.boards.find(item=>item.id===id).version;
    if(sequence===draft.sequence){pending.delete(id);storeDraft(id,null);status('');}
    else storeDraft(id,draft);
    receive(result,id);
  }catch(error){
    draft.conflict=true;
    status(error.message+' مسودتك محفوظة في هذه التبويبة.');
    const retry=button('التحقق وإعادة المحاولة',async()=>{
      retry.disabled=true;
      try{
        const result=await request();
        const saved=result.boards.find(item=>item.id===id);
        if(saved?.version!==draft.version){
          if(saved && JSON.stringify(saved.items)===JSON.stringify(draft.items)){
            pending.delete(id);storeDraft(id,null);receive(result);render();status('');return;
          }
          status('اللوحة تغيّرت على الخادم. بقيت مسودتك في هذه التبويبة.');return;
        }
        draft.conflict=false;
        await flush(id);
      }catch(failure){status(failure.message)}
      finally{retry.disabled=false}
      if(draft.conflict)get('status').append(' ',retry);
    });
    get('status').append(' ',retry);
  }finally{
    draft.saving=false;
    if(!draft.conflict&&pending.has(id)&&draft.sequence!==sequence)void flush(id);
  }
}
function renderBoards(){
 const list=get('boards');list.replaceChildren();
 for(const [heading,shared] of [['لوحاتي',false],['لوحات مشاركة معي',true]]){
  const title=document.createElement('h3');title.textContent=heading;list.append(title);
  for(const item of boards){
   if((item.ownerId!==actor.id)!==shared)continue;
   const row=document.createElement('div');row.className='board-row';
   const name=button(item.name,()=>{current=item.id;selected=null;clearSelection();status('');render();});
   if(item.id===current){name.className='active';name.setAttribute('aria-current','true');}
   row.append(name);
   if(!shared)row.append(removeControl(label('حذف اللوحة','Delete board'),item.name,async()=>{
    if(!confirm(label('حذف لوحة «'+item.name+'» وكل محتوياتها؟','Delete “'+item.name+'” and all its contents?')))return;
    receive(await request({operation:'delete',id:item.id}));
    clearTimeout(pending.get(item.id)?.timer);pending.delete(item.id);storeDraft(item.id,null);cameras.delete(item.id);
    selected=null;clearSelection();render();
   }));
   list.append(row);
  }
 }
}
function render(){
 renderBoards();
 const currentBoard=board();
 get('title').textContent=currentBoard?.name??'ما عندك لوحة بعد';
 renderPeople();
 paintCamera();
 document.querySelectorAll('.toolbar button,.toolbar select,.toolbar input').forEach(control=>control.disabled=control.id!=='hand'&&!canEdit());
 get('surface').replaceChildren(...(currentBoard?.items??[]).map(makeItem));
}
function pick(item,element){
 clearSelection();
 selected=item;document.querySelectorAll('.item.selected').forEach(el=>el.classList.remove('selected'));element.classList.add('selected');
 get('font').value=item.font||'Segoe UI';get('ink').value=item.ink||'#173a32';
}
const clamp=(value,min,max)=>Math.min(Math.max(value,min),Math.max(min,max));
const elementFor=id=>get('surface').querySelector('[data-id="'+id+'"]');
const place=(element,item)=>{
 element.style.left=item.x+'px';element.style.top=item.y+'px';
 if(item.width)element.style.width=item.width+'px';
 if(item.height)element.style.height=item.height+'px';
};
const boardEnglish=()=>{
 try{return localStorage.getItem(window.top===window?'dawamkom-employee-language':'dawamak-language')==='en';}
 catch{return false;}
};
const label=(ar,en)=>boardEnglish()?en:ar;
function sectionAtNote(note,element,items){
 const cx=note.x+element.offsetWidth/2,cy=note.y+element.offsetHeight/2;
 return [...items].reverse().find(candidate=>{
  if(candidate.type!=='section')return false;
  const frame=elementFor(candidate.id);
  return frame&&cx>=candidate.x&&cx<=candidate.x+frame.offsetWidth&&cy>=candidate.y&&cy<=candidate.y+frame.offsetHeight;
 });
}
function placeNoteInSection(note,element,items){
 const section=sectionAtNote(note,element,items);
 note.sectionId=section?.id;
 if(!section)return;
 const frame=elementFor(section.id);
 section.width=Math.max(frame.offsetWidth,element.offsetWidth+16);
 section.height=Math.max(frame.offsetHeight,element.offsetHeight+48);
 note.x=clamp(note.x,section.x+8,section.x+section.width-element.offsetWidth-8);
 note.y=clamp(note.y,section.y+38,section.y+section.height-element.offsetHeight-8);
 place(frame,section);place(element,note);
}
function attachBoardGesture(el,item,ownerBoard){
 let start, dropTarget;
 const showDropTarget=target=>{
  if(target===dropTarget)return;
  dropTarget?.removeAttribute('data-drop-label');
  dropTarget=target;
  if(dropTarget)dropTarget.dataset.dropLabel=label('أفلت الملاحظة هنا','Drop note here');
 };
 const resize=(dx,dy,initial,edge)=>{
  const parent=item.sectionId&&elementFor(item.sectionId);
  const children=ownerBoard.items.filter(note=>note.sectionId===item.id).map(note=>elementFor(note.id)).filter(Boolean);
  const right=initial.left+initial.width,bottom=initial.top+initial.height;
  const minWidth=item.type==='section'?150:115,minHeight=item.type==='section'?100:60;
  const boundLeft=parent?parent.offsetLeft+8:0,boundTop=parent?parent.offsetTop+38:0;
  const boundRight=parent?parent.offsetLeft+parent.offsetWidth-8:surface.clientWidth;
  const boundBottom=parent?parent.offsetTop+parent.offsetHeight-8:surface.clientHeight;
  const left=edge.includes('w')?clamp(initial.left+dx,Math.max(boundLeft,right-3000),Math.min(right-minWidth,...children.map(child=>child.offsetLeft-8))):initial.left;
  const top=edge.includes('n')?clamp(initial.top+dy,Math.max(boundTop,bottom-3000),Math.min(bottom-minHeight,...children.map(child=>child.offsetTop-38))):initial.top;
  const endX=edge.includes('e')?clamp(right+dx,Math.max(left+minWidth,...children.map(child=>child.offsetLeft+child.offsetWidth+8)),Math.min(boundRight,left+3000)):right;
  const endY=edge.includes('s')?clamp(bottom+dy,Math.max(top+minHeight,...children.map(child=>child.offsetTop+child.offsetHeight+8)),Math.min(boundBottom,top+3000)):bottom;
  Object.assign(item,{x:left,y:top,width:endX-left,height:endY-top});
  place(el,item);
 };
 const dimensions=()=>({left:item.x,top:item.y,width:el.offsetWidth,height:el.offsetHeight});
 el.onpointerdown=event=>{
  if(hand||event.button!==0||!event.isPrimary)return;
  const resizing=event.target.closest('.resize-item')?.dataset.edge;
  start={...dimensions(),original:{x:item.x,y:item.y,width:item.width??el.offsetWidth,height:item.height??el.offsetHeight},pointer:event.pointerId,x:event.clientX,y:event.clientY,resizing,
   children:ownerBoard.items.filter(note=>note.sectionId===item.id).map(note=>({note,x:note.x,y:note.y}))};
  if(event.shiftKey&&!resizing){
   event.preventDefault();
   document.activeElement?.blur();
   if(!selection.size&&selected)selection.add(selected.id);
   if(selection.has(item.id))selection.delete(item.id);else selection.add(item.id);
   selected=null;el.parentElement.querySelector('.selected')?.classList.remove('selected');
   showSelection();start=null;return;
  }
  if(!resizing&&selection.has(item.id)){
   const group=new Set(selection);
   for(const child of ownerBoard.items)if(group.has(child.sectionId))group.add(child.id);
   start.group=ownerBoard.items.filter(child=>child!==item&&group.has(child.id))
    .map(note=>({note,x:note.x,y:note.y}));
  }
  if(resizing){event.preventDefault();event.target.focus();el.setPointerCapture(event.pointerId);}
  else event.target.setPointerCapture(event.pointerId);
 };
 el.onpointermove=event=>{
  if(!start||event.pointerId!==start.pointer)return;
  const screenX=event.clientX-start.x,screenY=event.clientY-start.y;
  const dx=screenX/camera().scale,dy=screenY/camera().scale;
  if(!start.moving&&Math.hypot(screenX,screenY)<5)return;
  if(!start.moving){
   start.moving=true;
   el.setPointerCapture(event.pointerId);
   if(!start.resizing){
    el.classList.add('is-dragging');
    if(el.contains(document.activeElement))document.activeElement.blur();
   }
   getSelection()?.removeAllRanges();
   if(!start.group)pick(item,el);
  }
  event.preventDefault();
  if(start.resizing){resize(dx,dy,start,start.resizing);return;}
  const surface=get('surface');
  const companions=start.group??start.children;
  const minX=Math.max(0,...companions.map(child=>start.left-child.x));
  const minY=Math.max(0,...companions.map(child=>start.top-child.y));
  const maxX=Math.min(surface.clientWidth-el.offsetWidth,...companions.map(child=>start.left+surface.clientWidth-child.x-elementFor(child.note.id).offsetWidth));
  const maxY=Math.min(surface.clientHeight-el.offsetHeight,...companions.map(child=>start.top+surface.clientHeight-child.y-elementFor(child.note.id).offsetHeight));
  item.x=clamp(snap(start.left+dx),minX,maxX);
  item.y=clamp(snap(start.top+dy),minY,maxY);
  for(const {note,x,y} of start.group??start.children){
   note.x=x+item.x-start.left;note.y=y+item.y-start.top;
   const child=elementFor(note.id);
   if(child)place(child,note);
  }
  place(el,item);
  if(item.type==='note'){
   const section=sectionAtNote(item,el,ownerBoard.items);
   showDropTarget(section ? elementFor(section.id) : null);
  }
 };
 el.onpointerup=el.onpointercancel=event=>{
  if(!start||event.pointerId!==start.pointer)return;
  showDropTarget(null);
  el.classList.remove('is-dragging');
  if(start.moving){
   if(event.type==='pointercancel'){
    Object.assign(item,start.original);place(el,item);
    for(const {note,x,y} of start.group??start.children){Object.assign(note,{x,y});place(elementFor(note.id),note);}
   }else{
    const moved=[item,...(start.group??[]).map(entry=>entry.note)];
    for(const note of moved)if(!start.resizing&&note.type==='note'&&!moved.some(parent=>parent.id===note.sectionId))
     placeNoteInSection(note,elementFor(note.id),ownerBoard.items);
    changed(ownerBoard);
   }
  }
  start=null;
 };
 for(const [edge,ar,en] of [
  ['nw','أعلى اليسار','Top left'],['n','أعلى','Top'],['ne','أعلى اليمين','Top right'],
  ['w','يسار','Left'],['e','يمين','Right'],['sw','أسفل اليسار','Bottom left'],
  ['s','أسفل','Bottom'],['se','أسفل اليمين','Bottom right'],
 ]){
  const handle=button('',()=>pick(item,el));handle.className='resize-item';
  handle.dataset.edge=edge;
  handle.setAttribute('aria-label',label('تغيير الحجم · '+ar,'Resize · '+en));
  handle.onkeydown=event=>{
   const delta={ArrowLeft:[-8,0],ArrowRight:[8,0],ArrowUp:[0,-8],ArrowDown:[0,8]}[event.key];
   if(!delta)return;
   event.preventDefault();resize(...delta,dimensions(),edge);changed(ownerBoard);
  };
  el.append(handle);
 }
}
function makeItem(item){
 const ownerBoard=board();
 const el=document.createElement('article');el.className='item '+({table:'tableitem'}[item.type]||item.type);el.dataset.id=item.id;
 place(el,item);el.style.color=item.ink||'';el.style.fontFamily=item.font||'';
 if(item.type==='note')el.style.background=item.paper||'#ffedaa';
 el.addEventListener('focusin',()=>pick(item,el));el.addEventListener('click',()=>pick(item,el));
 if(item.type==='table'){
  const table=document.createElement('table');(item.cells??=[['البند','المسؤول'],['',''],['','']]).forEach((row,i)=>{const tr=table.insertRow();row.forEach((value,j)=>{const td=tr.insertCell();td.contentEditable=String(canEdit());td.textContent=value;td.setAttribute('aria-label','خلية '+(i+1)+'، '+(j+1));td.oninput=()=>{item.cells[i][j]=td.textContent.slice(0,500);changed(ownerBoard)}})});el.append(table);
 }else{
  const field=document.createElement(item.type==='section'?'input':'textarea');
  field.value=item.text||'';
  field.readOnly=!canEdit();
  field.placeholder=item.type==='section'?label('عنوان القسم','Section title'):item.type==='comment'?'اكتب تعليقًا':'اكتب ملاحظة';
  field.setAttribute('aria-label',field.placeholder);field.maxLength=item.type==='section'?120:4000;
  field.oninput=()=>{item.text=field.value;changed(ownerBoard)};el.append(field);
 }
 if(canEdit())attachBoardGesture(el,item,ownerBoard);
 return el;
}


function add(type,paper){
 const active=board();if(!active||!canEdit())return;
 const item={id:next++,type,x:0,y:0,text:''};if(paper)item.paper=paper;
 const el=makeItem(item);surface.append(el);
 const {x,y,scale}=camera();
 item.x=clamp(snap((canvas.clientWidth/2-x)/scale-el.offsetWidth/2),0,surface.clientWidth-el.offsetWidth);
 item.y=clamp(snap((canvas.clientHeight/2-y)/scale-el.offsetHeight/2),0,surface.clientHeight-el.offsetHeight);
 active.items.push(item);place(el,item);changed(active);pick(item,el);
 el.querySelector('input,textarea,[contenteditable]')?.focus();
}

function open(title,label,fields,fn){get('dialogTitle').textContent=title;get('submit').textContent=label;get('fields').replaceChildren(...fields);save=fn;get('editor').showModal();fields[0]?.focus()}
const isOwner=()=>board()?.access==='owner';
const canEdit=()=>['owner','edit'].includes(board()?.access);
const pendingMembers=[];
let savingMembers=false;
function displayedMembers(active){
 const members=new Map(active.members.map(person=>[person.id,person]));
 for(const change of pendingMembers){
  if(change.id!==active.id)continue;
  if(change.operation==='remove-member')members.delete(change.person.id);
  else if(change.operation==='invite'){
   if(!members.has(change.person.id)||members.get(change.person.id).access==='none')
    members.set(change.person.id,{...change.person,access:'view'});
  }else if(members.has(change.person.id))members.set(change.person.id,{...change.person,access:change.access});
 }
 return [...members.values()];
}
function changeMember(id,person,operation,access){
 pendingMembers.push({id,person,operation,access});
 renderPeople();
 void saveMembers();
}
async function saveMembers(){
 if(savingMembers)return;
 savingMembers=true;
 while(pendingMembers.length){
  const {id,person,operation,access}=pendingMembers[0];
  let error;
  try{
   receive(await request({id,memberId:person.id,operation,access}));
  }catch(failure){
   error=failure;
   try{receive(await request());}catch{/* Keep the last known permissions if the server is unreachable. */}
  }
  pendingMembers.shift();
  renderPeople();
  if(error)status(label('تعذّر تأكيد تغيير مشاركة ','Could not confirm the sharing change for ')+person.name+'. '+error.message);
 }
 savingMembers=false;
}
const accessIcons={
 eye:'<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/>',
 pen:'<path d="m4 20 1.5-6 10-10 4.5 4.5-10 10L4 20zm1.5-6 4.5 4.5M14 6l4.5 4.5"/>',
};
function removeControl(action,name,remove){
 const control=button('−',async()=>{
  control.disabled=true;
  try{await remove();}catch(error){status(error.message);}
  finally{control.disabled=false;}
 });
 control.className='remove-board-control';
 control.title=action+' · '+name;control.setAttribute('aria-label',control.title);
 return control;
}
function accessButton(person,type){
 const enabled=type==='eye'?person.access!=='none':person.access==='edit';
 const next=type==='eye'?(enabled?'none':'view'):(enabled?'view':'edit');
 const title=(type==='eye'?(enabled?label('إلغاء الوصول','Revoke access'):label('السماح بالمشاهدة','Allow viewing')):
  enabled?label('إيقاف التعديل','Disable editing'):label('السماح بالتعديل','Allow editing'))+' · '+person.name;
 const control=button('',()=>changeMember(board().id,person,'access',next));
 control.dataset.member=person.id;control.dataset.accessControl=type;
 control.className='access-button';
 control.title=title;control.setAttribute('aria-label',title);control.setAttribute('aria-pressed',String(enabled));
 control.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24">'+accessIcons[type]+(enabled?'':'<path d="M3 3l18 18"/>')+'</svg>';
 return control;
}
function renderPeople(){
 const currentBoard=board();
 const members=currentBoard?displayedMembers(currentBoard):[];
 const count=members.filter(person=>person.access!=='none').length;
 const {member,accessControl}=document.activeElement?.dataset??{};
 get('meta').textContent=currentBoard?.invitedBy?
  label('شاركها معك ','Shared by ')+currentBoard.invitedBy.name:
  currentBoard?count+label(' مشاركين',' participants'):label('أنشئ لوحة لبدء العمل','Create a board to get started');
 const participants=currentBoard?[...members,...(currentBoard.ownerId!==actor.id&&currentBoard.owner?[currentBoard.owner]:[])]:[];
 get('people').replaceChildren(...participants.map(person=>{
  const group=document.createElement('span');
  group.className='participant';
  const b=button(person.name.split(' ').map(word=>word[0]).slice(0,2).join(''),()=>status(person.name));
  b.className='avatar';b.title=person.name;b.setAttribute('aria-label',person.name);group.append(b);
  if(isOwner()){
   const name=document.createElement('span');name.textContent=person.name;group.append(name,accessButton(person,'eye'),accessButton(person,'pen'),
    removeControl(label('إزالة المشارك','Remove participant'),person.name,
     ()=>changeMember(currentBoard.id,person,'remove-member')));

  }
  return group;
 }));
 if(member&&accessControl)get('people').querySelector(`[data-member="${CSS.escape(member)}"][data-access-control="${accessControl}"]`)?.focus();
}
function mentionRange(field){
 if(field.matches('input,textarea'))return {text:field.value,caret:field.selectionStart};
 const selection=getSelection();
 if(!selection?.rangeCount||!field.contains(selection.anchorNode))return null;
 const before=selection.getRangeAt(0).cloneRange();
 before.selectNodeContents(field);before.setEnd(selection.anchorNode,selection.anchorOffset);
 return {text:field.textContent,caret:before.toString().length};
}
let mentionPopup, mentionField, mentionIndex;
function closeMentions(){
 mentionPopup?.remove();mentionPopup=null;mentionField=null;
}
function showMentions(field){
 if(!isOwner())return;
 const range=mentionRange(field);
 if(!range){closeMentions();return;}
 const match=range.text.slice(0,range.caret).match(/@([^@\n]{0,60})$/u);
 if(!match){closeMentions();return;}
 const query=match[1].trim().toLocaleLowerCase();
 closeMentions();
 const options=people.filter(person=>person.id!==actor.id&&person.name.toLocaleLowerCase().includes(query)).slice(0,10);
 if(!options.length)return;
 const activeBoard=board();
 const popup=document.createElement('div');popup.className='mention-popup';popup.setAttribute('role','listbox');
 popup.setAttribute('aria-label',label('أعضاء الفريق','Team members'));
 mentionPopup=popup;mentionField=field;mentionIndex=0;
 options.forEach((person,index)=>{
  const choice=button(person.name,()=>{
   const latest=mentionRange(field)??range;
   closeMentions();
   if(board()?.id!==activeBoard.id||!field.isConnected)return;
   if(latest.text.slice(0,range.caret)!==range.text.slice(0,range.caret))return;
   const from=range.caret-match[1].length-1;
   const inserted='@'+person.name+' ';
   const value=latest.text.slice(0,from)+inserted+latest.text.slice(range.caret);
   if(field.matches('input,textarea')){
    field.value=value;field.focus();field.setSelectionRange(from+inserted.length,from+inserted.length);
   }else{field.textContent=value;field.focus();}
   field.dispatchEvent(new Event('input',{bubbles:true}));
   closeMentions();
   if(!displayedMembers(board()).some(member=>member.id===person.id&&member.access!=='none'))
    changeMember(activeBoard.id,person,'invite');
  });
  choice.setAttribute('role','option');choice.setAttribute('aria-selected',String(index===0));
  choice.onpointerdown=event=>event.preventDefault();
  popup.append(choice);
 });
 // A dialog is a separate focus layer. Keep its suggestions inside that layer.
 (field.closest('dialog[open]')??document.body).append(popup);
 const rect=field.getBoundingClientRect(), width=popup.offsetWidth, height=popup.offsetHeight;
 popup.style.left=clamp(rect.left,8,innerWidth-width-8)+'px';
 popup.style.top=(rect.bottom+height+8<=innerHeight?rect.bottom+4:Math.max(8,rect.top-height-4))+'px';
}
document.addEventListener('input',event=>{
 if(event.target.matches('#surface input,#surface textarea,#surface [contenteditable=true]'))showMentions(event.target);
});
document.addEventListener('pointerdown',event=>{
 if(mentionPopup&&!mentionPopup.contains(event.target)&&event.target!==mentionField)closeMentions();
});
document.addEventListener('keydown',event=>{
 if(!mentionPopup||event.target!==mentionField)return;
 const choices=[...mentionPopup.children];
 if(event.key==='Escape'){event.preventDefault();closeMentions();return;}
 if(event.key==='Enter'){event.preventDefault();choices[mentionIndex].click();return;}
 if(!['ArrowUp','ArrowDown'].includes(event.key))return;
 event.preventDefault();mentionIndex=(mentionIndex+(event.key==='ArrowUp'?-1:1)+choices.length)%choices.length;
 choices.forEach((choice,index)=>choice.setAttribute('aria-selected',String(index===mentionIndex)));
 choices[mentionIndex].scrollIntoView({block:'nearest'});
});


get('form').onsubmit=async e=>{
 e.preventDefault();const submit=get('submit');if(submit.disabled)return;
 submit.disabled=true;const form=get('form');
 form.querySelector('[role=alert]')?.remove();
 try{await save();get('editor').close();render();}
 catch(error){const message=document.createElement('p');message.setAttribute('role','alert');message.textContent=error.message;form.append(message);}
 finally{submit.disabled=false}
};
get('cancel').onclick=()=>get('editor').close();
get('newBoard').onclick=()=>{const input=document.createElement('input');input.required=true;input.maxLength=80;input.placeholder='اسم اللوحة';open('لوحة جديدة','إنشاء',[input],async()=>{const id=crypto.randomUUID();receive(await request({operation:'create',id,name:input.value.trim()}));current=id;selected=null})};
for(const [id,type] of [['newComment','comment'],['newTable','table'],['newSection','section']])get(id).onclick=()=>add(type);
get('hand').onclick=()=>{hand=!hand;get('hand').setAttribute('aria-pressed',String(hand));get('surface').classList.toggle('moving',hand)};
for(const [control,prop,css] of [['font','font','fontFamily'],['ink','ink','color']])get(control).oninput=e=>{
 if(!selected)return;selected[prop]=e.target.value;
 get('surface').querySelector('[data-id="'+selected.id+'"]').style[css]=e.target.value;changed(board());
};
const sectionLabel=label('إضافة قسم','Add section');
get('newSection').setAttribute('aria-label',sectionLabel);
get('newSection').nextElementSibling.textContent=sectionLabel;
const selection=new Set();
const surface=get('surface');
const canvas=get('canvas');
const grid=17;
const snap=value=>Math.round(value/grid)*grid;
const cameras=new Map();
function camera(){
 if(!cameras.has(current))cameras.set(current,{x:0,y:0,scale:1});
 return cameras.get(current);
}
function paintCamera(){
 const {x,y,scale}=camera();
 surface.style.transform='translate('+x+'px,'+y+'px) scale('+scale+')';
 canvas.style.backgroundPosition=x+'px '+y+'px';
 canvas.style.backgroundSize=(grid*scale)+'px '+(grid*scale)+'px';
 get('zoomLevel').textContent=Math.round(scale*100)+'%';
}
function zoomAt(factor,x=canvas.clientWidth/2,y=canvas.clientHeight/2){
 const view=camera(),scale=clamp(view.scale*factor,.25,2.5),ratio=scale/view.scale;
 Object.assign(view,{x:x-(x-view.x)*ratio,y:y-(y-view.y)*ratio,scale});
 paintCamera();
}
get('zoomIn').onclick=()=>zoomAt(1.25);
get('zoomOut').onclick=()=>zoomAt(.8);
get('zoomLevel').onclick=()=>{
 const items=[...surface.querySelectorAll('.item')];
 if(!items.length){Object.assign(camera(),{x:0,y:0,scale:1});paintCamera();return;}
 const left=Math.min(...items.map(el=>el.offsetLeft)),top=Math.min(...items.map(el=>el.offsetTop));
 const width=Math.max(...items.map(el=>el.offsetLeft+el.offsetWidth))-left;
 const height=Math.max(...items.map(el=>el.offsetTop+el.offsetHeight))-top;
 const scale=clamp(Math.min((canvas.clientWidth-48)/width,(canvas.clientHeight-48)/height),.25,1);
 Object.assign(camera(),{scale,x:(canvas.clientWidth-width*scale)/2-left*scale,y:(canvas.clientHeight-height*scale)/2-top*scale});
 paintCamera();
};
canvas.addEventListener('wheel',event=>{
 if(event.target.closest('textarea,[contenteditable]')&&event.target===document.activeElement&&!event.ctrlKey)return;
 event.preventDefault();
 const bounds=canvas.getBoundingClientRect();
 if(event.ctrlKey||event.metaKey){
  const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?canvas.clientHeight:1);
  zoomAt(Math.exp(clamp(-delta*.0015,-.14,.14)),event.clientX-bounds.left,event.clientY-bounds.top);
 }
 else{camera().x-=event.deltaX;camera().y-=event.deltaY;paintCamera();}
},{passive:false});
const fingers=new Map();
let pan;
canvas.addEventListener('pointerdown',event=>{
 if(event.target.closest('.zoom-controls'))return;
 if(event.pointerType==='touch')fingers.set(event.pointerId,{x:event.clientX,y:event.clientY});
 if(fingers.size===2){
  for(const pointer of fingers.keys())if(canvas.contains(event.target))canvas.setPointerCapture(pointer);
  if(marquee){marquee.box.remove();marquee=null;clearSelection();}
 }
 if(!(hand&&event.button===0)&&event.button!==1&&fingers.size!==2)return;
 event.preventDefault();event.stopPropagation();
 canvas.setPointerCapture(event.pointerId);
 pan={id:event.pointerId,x:event.clientX,y:event.clientY};
 canvas.classList.add('panning');
},true);
canvas.addEventListener('pointermove',event=>{
 if(fingers.has(event.pointerId)){
  const before=fingers.get(event.pointerId);
  const other=[...fingers].find(([id])=>id!==event.pointerId)?.[1];
  fingers.set(event.pointerId,{x:event.clientX,y:event.clientY});
  if(other){
   const bounds=canvas.getBoundingClientRect();
   const dx=(event.clientX-before.x)/2,dy=(event.clientY-before.y)/2;
   camera().x+=dx;camera().y+=dy;
   zoomAt(Math.hypot(event.clientX-other.x,event.clientY-other.y)/Math.max(1,Math.hypot(before.x-other.x,before.y-other.y)),
    (event.clientX+other.x)/2-bounds.left,(event.clientY+other.y)/2-bounds.top);
   return;
  }
 }
 if(pan?.id!==event.pointerId)return;
 camera().x+=event.clientX-pan.x;camera().y+=event.clientY-pan.y;
 pan.x=event.clientX;pan.y=event.clientY;paintCamera();
});
for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,event=>{
 if(type!=='lostpointercapture'||event.target===canvas)fingers.delete(event.pointerId);
 if(pan?.id===event.pointerId){pan=null;canvas.classList.remove('panning');}
});
const removeSelection=get('deleteSelection');
function showSelection(){
 for(const element of surface.querySelectorAll('.item')){
  element.classList.toggle('group-selected',selection.has(Number(element.dataset.id)));
 }
 removeSelection.hidden=!selection.size;
}
function clearSelection(){selection.clear();showSelection();}
let marquee;
canvas.addEventListener('pointerdown',event=>{
 if((event.target!==surface&&event.target!==canvas)||event.button!==0||!canEdit()||hand)return;
 event.preventDefault();
 document.activeElement?.blur();
 clearSelection();
 selected=null;
 surface.querySelector('.item.selected')?.classList.remove('selected');
 const bounds=surface.getBoundingClientRect();
 const box=document.createElement('div');
 box.className='selection-box';
 surface.append(box);
 marquee={box,pointer:event.pointerId,x:(event.clientX-bounds.left)/camera().scale,y:(event.clientY-bounds.top)/camera().scale};
 canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove',event=>{
 if(marquee?.pointer!==event.pointerId)return;
 const bounds=surface.getBoundingClientRect();
 const x=(event.clientX-bounds.left)/camera().scale,y=(event.clientY-bounds.top)/camera().scale;
 const left=Math.min(x,marquee.x),top=Math.min(y,marquee.y);
 const width=Math.abs(x-marquee.x),height=Math.abs(y-marquee.y);
 Object.assign(marquee.box.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
 selection.clear();
 if(Math.hypot(width,height)>=5){
  for(const element of surface.querySelectorAll('.item')){
   if(element.offsetLeft<left+width&&element.offsetLeft+element.offsetWidth>left&&
      element.offsetTop<top+height&&element.offsetTop+element.offsetHeight>top)
    selection.add(Number(element.dataset.id));
  }
 }
 showSelection();
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,pointer=>{
 if(!marquee||marquee.pointer!==pointer.pointerId)return;
 marquee.box.remove();marquee=null;
 if(event==='pointercancel')clearSelection();
});
function deleteSelection(){
 const active=board();
 if(!active||!canEdit()||!selection.size)return;
 const count=selection.size;
 active.items=active.items.filter(item=>!selection.has(item.id));
 for(const item of active.items)if(selection.has(item.sectionId))delete item.sectionId;
 selected=null;
 clearSelection();
 changed(active);render();
 status(label('تم حذف '+count+' من العناصر','Deleted '+count+' items'));
}
removeSelection.onclick=deleteSelection;
document.addEventListener('keydown',event=>{
 if(event.target.closest?.('input,textarea,[contenteditable],dialog'))return;
 if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='a'&&canEdit()){
  event.preventDefault();
  selected=null;surface.querySelector('.selected')?.classList.remove('selected');
  for(const item of board().items)selection.add(item.id);
  showSelection();return;
 }
 if(!selection.size)return;
 if(event.key==='Escape')clearSelection();
 if(event.key==='Delete'){event.preventDefault();deleteSelection();}
});


const toolPanels = [['newNote','notePanel'],['pen','inkPanel']];
function closeToolPanels(restoreFocus = false) {
 for(const [id,panel] of toolPanels){
  if(restoreFocus&&!get(panel).hidden)get(id).focus();
  get(panel).hidden=true;
  get(id).setAttribute('aria-expanded','false');
 }
}
for(const [id,panel] of toolPanels)get(id).onclick=()=>{
 const open=get(panel).hidden;
 closeToolPanels();
 if(!open)return;
 if(id==='newNote'){
  get('recolorNote').hidden=selected?.type!=='note';
  get('recolorNote').setAttribute('aria-pressed','false');
 }
 get(panel).hidden=false;
 get(id).setAttribute('aria-expanded','true');
 get(panel).querySelector('button,input')?.focus();
};
get('recolorNote').onclick=event=>{
 const control=event.currentTarget;
 control.setAttribute('aria-pressed',String(control.getAttribute('aria-pressed')!=='true'));
 get('swatches').firstElementChild.focus();
};
for(const [name,paper] of [
 ['أصفر','#ffedaa'],['مشمشي','#ffd7aa'],['وردي','#ffcce2'],['بنفسجي','#e3d5ff'],
 ['أزرق','#cce8ff'],['فيروزي','#bdeee9'],['أخضر','#d2efbb'],['رمادي فاتح','#e6eaef'],
]){
 const swatch=button('',()=>{
  const recolor=get('recolorNote').getAttribute('aria-pressed')==='true'&&selected?.type==='note';
  closeToolPanels();
  if(!recolor){add('note',paper);return;}
  selected.paper=paper;
  get('surface').querySelector('[data-id="'+selected.id+'"]').style.backgroundColor=paper;
  changed(board());
  get('newNote').focus();
 });
 swatch.style.setProperty('--swatch',paper);
 swatch.title=name;
 swatch.setAttribute('aria-label',name);
 get('swatches').append(swatch);
}
document.addEventListener('pointerdown',event=>{if(!event.target.closest('.tool'))closeToolPanels();});
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&toolPanels.some(([,panel])=>!get(panel).hidden)){
  event.preventDefault();
  closeToolPanels(true);
 }
});
if(window.top===window&&prefix){get('back').hidden=false;get('back').href=prefix+'/employee#view/more';}
if(window.top!==window){
 document.documentElement.classList.add('embedded-board');
 document.addEventListener('pointerdown',()=>{
  window.parent.postMessage({type:'dawamkom-board-interaction'},location.origin);
 },true);
}
get('toggleBoards').onclick=()=>{
 const isCollapsed=get('boardLayout').classList.toggle('boards-collapsed');
 get('toggleBoards').setAttribute('aria-expanded',String(!isCollapsed));
};
setInterval(async()=>{
 const active=board();
 if(document.hidden||!active||active.access==='owner')return;
 try{
  const result=await request();
  const latest=result.boards.find(item=>item.id===active.id);
  if(board()?.id!==active.id||latest?.access===active.access&&(latest.version===active.version||pending.has(active.id)))return;
  if(latest?.access!==active.access&&latest?.access!=='edit'){
   const draft=pending.get(active.id);
   if(draft)clearTimeout(draft.timer);
   pending.delete(active.id);
   storeDraft(active.id,null);
  }
  receive(result);selected=null;clearSelection();closeMentions();render();
 }catch{}
},20000);
try{
 receive(await request());
 for(const item of boards){
   try{
     const draft=JSON.parse(sessionStorage.getItem(draftKey(item.id))||'null');
     if(!draft)continue;
     item.items=draft.items;
     pending.set(item.id,{...draft,sequence:1});
     if(draft.version!==item.version)status('هناك مسودة محلية تحتاج التحقق قبل إعادة الحفظ.');
     void flush(item.id);
   }catch {/* Ignore an unreadable draft. */}
 }
 render();
}catch(error){
 get('title').textContent=error.message;
 get('newBoard').disabled=true;
 document.querySelectorAll('.toolbar button,.toolbar select,.toolbar input').forEach(control=>control.disabled=true);
}
