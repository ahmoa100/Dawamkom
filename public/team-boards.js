import {boardStickers,boardTemplates,boardGrid as grid,libraryLayout,instantiateTemplate,withSectionContents} from './board-library.js';
import {boardConnectors} from '/board-connectors.js';
import {createTaskFlow} from './task-flow.js';
const get=id=>document.getElementById(id);
const prefix=location.pathname.replace(/\/team-boards\/?$/,'');
const params=new URLSearchParams(location.search);
const requestedBoard=params.get('board');
const workflowSpace=!requestedBoard && params.get('space')==='workflow';
const boardQuery=new URLSearchParams();
if(params.get('audience')==='employee')boardQuery.set('audience','employee');
if(!requestedBoard && ['workflow','boards'].includes(params.get('space')))boardQuery.set('space',params.get('space'));
const endpoint=prefix+'/api/team-boards'+(boardQuery.size?'?'+boardQuery:'');
let boards=[],people=[],actor,current=null,next=1,selected,hand=false,save,renderAfterSave;
const pending=new Map();
const button=(text,fn)=>Object.assign(document.createElement('button'),{type:'button',textContent:text,onclick:fn});
const board=()=>boards.find(item=>item.id===current);
const status=text=>(get('taskFlow').hidden?get('status'):get('flow-status')).textContent=text;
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
  if(!response.ok)throw Object.assign(Error(result.error||'تعذّر الاتصال. حاول مجددًا.'),{httpStatus:response.status});
  return result;
}
function receive(result,savedId){
  const previous=new Map(boards.map(item=>[item.id,item]));
  const confirmedMembers=new Map(boards.map(item=>[item.id,item.members]));
  actor=result.actor;
  if(window.top===window&&prefix)get('back').href=actor.id==='account-owner'?prefix+'/#tasks':prefix+'/employee#view/more';
  people=result.people;
  boards=result.boards.map(item=>{
    if(savedId&&confirmedMembers.has(item.id))item={...item,members:confirmedMembers.get(item.id)};
    const local=pending.get(item.id);
    const prior=previous.get(item.id);
    if(local&&['edit','owner'].includes(item.access))return {...item,items:local.items,version:local.version};
    if(prior&&prior.access===item.access&&(item.id===savedId||prior.version===item.version))return {...item,items:prior.items};
    return item;
  });
  if(!boards.some(item=>item.id===current)){
    let preferred=requestedBoard;
    if(!preferred&&workflowSpace)try{preferred=sessionStorage.getItem('dawamkom-flow:'+prefix+':'+actor.id);}catch{}
    current=boards.find(item=>item.id===preferred)?.id??(requestedBoard?null:boards[0]?.id??null);
  }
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
    status(error.httpStatus===409?'':error.message);
    const retry=button('التحقق وإعادة المحاولة',async()=>{
      retry.disabled=true;
      try{
        const result=await request();
        const saved=result.boards.find(item=>item.id===id);
        if(saved?.version!==draft.version){
          if(saved && JSON.stringify(saved.items)===JSON.stringify(draft.items)){
            pending.delete(id);storeDraft(id,null);receive(result);render();status('');return;
          }
          status('');
        }else{
          draft.conflict=false;
          await flush(id);
        }
      }catch(failure){status(failure.message)}
      finally{retry.disabled=false}
      if(draft.conflict)get('status').append(retry);
    });
    get('status').append(retry);
  }finally{
    draft.saving=false;
    if(!draft.conflict&&pending.has(id)&&draft.sequence!==sequence)void flush(id);
  }
}
function renderBoards(){
 const list=get('boards');list.replaceChildren();
 const own=workflowSpace?label('مساراتي','My task flows'):label('لوحاتي','My boards');
 const sharedHeading=workflowSpace?label('مسارات مشاركة معي','Task flows shared with me'):label('لوحات مشاركة معي','Boards shared with me');
 for(const [heading,shared] of [[own,false],[sharedHeading,true]]){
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
 stopPlacement();closeToolPanels();closeTemplateMenu();
 if(!canEdit()&&library.open)library.close();
 renderBoards();
 const currentBoard=board();
 get('title').textContent=currentBoard?.name??(requestedBoard?'هذه اللوحة غير متاحة لحسابك':workflowSpace?label('ما عندك مسار مهام بعد','No task flows yet'):'ما عندك لوحة بعد');
 renderPeople();
 const showFlow=currentBoard?currentBoard.space==='workflow':workflowSpace;
 if(workflowSpace&&currentBoard)try{sessionStorage.setItem('dawamkom-flow:'+prefix+':'+actor.id,currentBoard.id);}catch{}
 get('taskFlow').hidden=!showFlow;
 document.querySelector('.workspace').classList.toggle('show-task-flow',showFlow);
 if(showFlow){
   flow.draw(currentBoard);
   return;
 }
 paintCamera();
 document.querySelectorAll('.toolbar button,.toolbar select,.toolbar input').forEach(control=>control.disabled=control.id!=='hand'&&!canEdit());
 arrows.reset();
 get('surface').replaceChildren(...(currentBoard?.items??[]).map(makeItem));
 for(const item of currentBoard?.items??[])fitWriting(item,elementFor(item.id),currentBoard.items);
 arrows.paint();
}
function pick(item,element){
 arrows.deselect();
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
 arrows.invalidate();
};
const boardEnglish=()=>{
 try{return localStorage.getItem(window.top===window?'dawamkom-employee-language':'dawamak-language')==='en';}
 catch{return false;}
};
const label=(ar,en)=>boardEnglish()?en:ar;
function sectionAt(item,element,items,excluded){
 const cx=item.x+element.offsetWidth/2,cy=item.y+element.offsetHeight/2;
 let best=null,smallest=Infinity;
 for(const candidate of items){
  if(candidate.type!=='section'||candidate.id===item.id||excluded?.has(candidate.id))continue;
  const frame=elementFor(candidate.id);
  if(!frame||cx<candidate.x||cx>candidate.x+frame.offsetWidth||cy<candidate.y||cy>candidate.y+frame.offsetHeight)continue;
  // A section can nest only when its frame fits inside the prospective parent.
  if(item.type==='section'&&(item.x<candidate.x||item.y<candidate.y+grid*2||
    item.x+element.offsetWidth>candidate.x+frame.offsetWidth||item.y+element.offsetHeight>candidate.y+frame.offsetHeight))continue;
  const area=frame.offsetWidth*frame.offsetHeight;
  if(area<=smallest){best=candidate;smallest=area;}
 }
 return best;
}
const ceilGrid=value=>Math.ceil(value/grid)*grid;
function growParents(item,items){
 while(item.sectionId!==undefined){
  const parent=items.find(candidate=>candidate.id===item.sectionId);
  const frame=parent&&elementFor(parent.id),child=elementFor(item.id);
  if(!frame||!child)return;
  const width=Math.max(frame.offsetWidth,ceilGrid(item.x-parent.x+child.offsetWidth+grid));
  const height=Math.max(frame.offsetHeight,ceilGrid(item.y-parent.y+child.offsetHeight+grid));
  if(width===frame.offsetWidth&&height===frame.offsetHeight)return;
  Object.assign(parent,{width,height});place(frame,parent);item=parent;
 }
}
function attachToSection(item,element,items,excluded){
 const section=sectionAt(item,element,items,excluded);
 if(!section){delete item.sectionId;return;}
 item.sectionId=section.id;
 const frame=elementFor(section.id);
 section.width=Math.max(frame.offsetWidth,ceilGrid(element.offsetWidth+2*grid));
 section.height=Math.max(frame.offsetHeight,ceilGrid(element.offsetHeight+4*grid));
 const x=boundedSnap(item.x,section.x+8,section.x+section.width-element.offsetWidth-8);
 const y=boundedSnap(item.y,section.y+38,section.y+section.height-element.offsetHeight-8);
 if(item.type==='section'&&(x!==item.x||y!==item.y)){
  const contents=withSectionContents(items,[item.id]);
  for(const child of items)if(child!==item&&contents.has(child.id)){
   child.x+=x-item.x;child.y+=y-item.y;place(elementFor(child.id),child);
  }
 }
 Object.assign(item,{x,y});place(frame,section);place(element,item);
 growParents(section,items);
}
function fitWriting(item,element,items){
 const field=element.querySelector('textarea,table');
 if(!field)return;
 const style=getComputedStyle(element);
 const inset=element.offsetHeight-element.clientHeight+parseFloat(style.paddingTop)+parseFloat(style.paddingBottom);
 const needed=field.tagName==='TABLE'?field.offsetHeight:field.scrollHeight;
 if(needed+inset>element.offsetHeight+1){
  item.height=ceilGrid(needed+inset);place(element,item);
  if(field.tagName==='TEXTAREA')field.scrollTop=0;
  growParents(item,items);
 }
}
function attachBoardGesture(el,item,ownerBoard){
 let start, dropTarget;
 const showDropTarget=target=>{
  if(target===dropTarget)return;
  dropTarget?.removeAttribute('data-drop-label');
  dropTarget=target;
  if(dropTarget)dropTarget.dataset.dropLabel=label('أفلت العنصر هنا','Drop here');
 };
 const resize=(dx,dy,initial,edge)=>{
  const parent=item.sectionId&&elementFor(item.sectionId);
  const children=ownerBoard.items.filter(note=>note.sectionId===item.id).map(note=>elementFor(note.id)).filter(Boolean);
  const right=initial.left+initial.width,bottom=initial.top+initial.height;
  const css=getComputedStyle(el);
  const minWidth=Math.max(item.type==='section'?150:['stamp','sticker'].includes(item.type)?grid*2:115,parseFloat(css.minWidth)||0);
  const minHeight=Math.max(item.type==='section'?100:['stamp','sticker'].includes(item.type)?grid*2:60,parseFloat(css.minHeight)||0);
  const boundLeft=parent?parent.offsetLeft+8:0,boundTop=parent?parent.offsetTop+38:0;
  const boundRight=parent?parent.offsetLeft+parent.offsetWidth-8:surface.clientWidth;
  const boundBottom=parent?parent.offsetTop+parent.offsetHeight-8:surface.clientHeight;
  const left=edge.includes('w')?boundedSnap(initial.left+dx,Math.max(boundLeft,right-3000),Math.min(right-minWidth,...children.map(child=>child.offsetLeft-8))):initial.left;
  const top=edge.includes('n')?boundedSnap(initial.top+dy,Math.max(boundTop,bottom-3000),Math.min(bottom-minHeight,...children.map(child=>child.offsetTop-38))):initial.top;
  const endX=edge.includes('e')?boundedSnap(right+dx,Math.max(left+minWidth,...children.map(child=>child.offsetLeft+child.offsetWidth+8)),Math.min(boundRight,left+3000)):right;
  const endY=edge.includes('s')?boundedSnap(bottom+dy,Math.max(top+minHeight,...children.map(child=>child.offsetTop+child.offsetHeight+8)),Math.min(boundBottom,top+3000)):bottom;
  Object.assign(item,{x:left,y:top,width:endX-left,height:endY-top});
  place(el,item);
 };
 const dimensions=()=>({left:item.x,top:item.y,width:el.offsetWidth,height:el.offsetHeight});
 el.onpointerdown=event=>{
  if(hand||event.button!==0||!event.isPrimary)return;
  const resizing=event.target.closest('.resize-item')?.dataset.edge;
  const contents=withSectionContents(ownerBoard.items,[item.id]);
  start={contents,...dimensions(),original:{x:item.x,y:item.y,width:item.width??el.offsetWidth,height:item.height??el.offsetHeight},pointer:event.pointerId,x:event.clientX,y:event.clientY,resizing,
   children:ownerBoard.items.filter(child=>child!==item&&contents.has(child.id)).map(note=>({note,x:note.x,y:note.y}))};
  if(event.shiftKey&&!resizing){
   event.preventDefault();
   document.activeElement?.blur();
   if(!selection.size&&selected)selection.add(selected.id);
   if(selection.has(item.id))selection.delete(item.id);else selection.add(item.id);
   selected=null;el.parentElement.querySelector('.selected')?.classList.remove('selected');
   showSelection();start=null;return;
  }
  if(!resizing&&selection.has(item.id)){
   const group=withSectionContents(ownerBoard.items,selection);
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
  item.x=boundedSnap(start.left+dx,minX,maxX);
  item.y=boundedSnap(start.top+dy,minY,maxY);
  for(const {note,x,y} of start.group??start.children){
   note.x=x+item.x-start.left;note.y=y+item.y-start.top;
   const child=elementFor(note.id);
   if(child)place(child,note);
  }
  place(el,item);
  {
   const section=sectionAt(item,el,ownerBoard.items,start.contents);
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
    if(start.resizing)fitWriting(item,el,ownerBoard.items);
    else{
     const movingIds=withSectionContents(ownerBoard.items,moved.map(entry=>entry.id));
     for(const member of moved){
      if(movingIds.has(member.sectionId))continue;
      attachToSection(member,elementFor(member.id),ownerBoard.items,movingIds);
     }
    }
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
   const delta={ArrowLeft:[-grid,0],ArrowRight:[grid,0],ArrowUp:[0,-grid],ArrowDown:[0,grid]}[event.key];
   if(!delta)return;
   event.preventDefault();resize(...delta,dimensions(),edge);fitWriting(item,el,ownerBoard.items);changed(ownerBoard);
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
 if(item.type==='stamp'){
  el.append(stampIcon(item.stamp));el.tabIndex=0;el.setAttribute('aria-label',stampNames[item.stamp]);
 }else if(item.type==='sticker'){
  const [,ar,en]=boardStickers[item.sticker];
  el.append(stickerIcon(item.sticker));el.tabIndex=0;el.setAttribute('aria-label',label(ar,en));
 }else if(item.type==='table'){
  const table=document.createElement('table');
  (item.cells??=[['البند','المسؤول'],['',''],['','']]).forEach((row,i)=>{
   const tr=table.insertRow();
   row.forEach((value,j)=>{
    const td=tr.insertCell();td.contentEditable=canEdit()?'plaintext-only':'false';td.textContent=value;
    td.setAttribute('aria-label','خلية '+(i+1)+'، '+(j+1));
    td.oninput=()=>{
     const text=td.innerText;
     item.cells[i][j]=text.slice(0,500);
     if(text.length>500){
      td.textContent=item.cells[i][j];getSelection()?.collapse(td,td.childNodes.length);
     }
     fitWriting(item,el,ownerBoard.items);changed(ownerBoard);
    };
   });
  });
  el.append(table);
 }else{
  const field=document.createElement(item.type==='section'?'input':'textarea');
  field.value=item.text||'';
  field.readOnly=!canEdit();
  field.placeholder=item.type==='section'?label('عنوان القسم','Section title'):item.type==='comment'?'اكتب تعليقًا':'اكتب ملاحظة';
  field.setAttribute('aria-label',field.placeholder);field.maxLength=item.type==='section'?120:4000;
  field.oninput=()=>{item.text=field.value;fitWriting(item,el,ownerBoard.items);changed(ownerBoard)};el.append(field);
 }
 if(canEdit()){attachBoardGesture(el,item,ownerBoard);arrows.attach(el,item);}
 return el;
}


function add(type,paper,position,variant){
 const active=board();if(!active||!canEdit())return;
 if(active.items.length>=200){status(label('وصلت اللوحة إلى حدّ 200 عنصر.','The board has reached its 200-item limit.'));return;}
 const item={id:next++,type,x:0,y:0,text:''};if(paper)item.paper=paper;if(type==='stamp')item.stamp=variant;
 if(type==='sticker')item.sticker=variant;
 const el=makeItem(item);surface.append(el);
 item.width=Math.ceil(el.offsetWidth/grid)*grid;
 item.height=Math.ceil(el.offsetHeight/grid)*grid;
 const {x,y,scale}=camera();
 item.x=boundedSnap(position?.x??((canvas.clientWidth/2-x)/scale-item.width/2),0,surface.clientWidth-item.width);
 item.y=boundedSnap(position?.y??((canvas.clientHeight/2-y)/scale-item.height/2),0,surface.clientHeight-item.height);
 active.items.push(item);place(el,item);
 attachToSection(item,el,active.items);
 if(type==='stamp'||type==='sticker')el.focus({preventScroll:true});
 changed(active);pick(item,el);
 el.querySelector('input,textarea,[contenteditable]')?.focus({preventScroll:true});
 return item;
}

function open(title,label,fields,fn,redraw=true){renderAfterSave=redraw;get('dialogTitle').textContent=title;get('submit').textContent=label;get('fields').replaceChildren(...fields);save=fn;get('editor').showModal();fields[0]?.focus()}
const isOwner=()=>board()?.access==='owner';
const canEdit=()=>['owner','edit'].includes(board()?.access);
const pendingMembers=[];
let savingMembers=false;
function displayedMembers(active){
 const members=new Map(active.members.map(person=>[person.id,person]));
 for(const change of pendingMembers){
  if(change.id!==active.id)continue;
  if(change.operation==='remove-member')members.delete(change.person.id);
  else if(change.operation==='invite'||change.operation==='mention'){
   if(change.person.id===active.ownerId)continue;
   if(!members.has(change.person.id)||members.get(change.person.id).access==='none')
    members.set(change.person.id,{...change.person,access:'view'});
  }else if(members.has(change.person.id))members.set(change.person.id,{...change.person,access:change.access});
 }
 return [...members.values()];
}
function changeMember(id,person,operation,access){
 pendingMembers.push({id,person,operation,access,noticeId:operation==='mention'?crypto.randomUUID():undefined});
 renderPeople();
 void saveMembers();
}
async function saveMembers(){
 if(savingMembers)return;
 savingMembers=true;
 while(pendingMembers.length){
  const {id,person,operation,access,noticeId}=pendingMembers[0];
  let error;
  try{
   receive(await request({id,memberId:person.id,operation,access,noticeId}));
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
 if(!canEdit())return;
 const range=mentionRange(field);
 if(!range){closeMentions();return;}
 const match=range.text.slice(0,range.caret).match(/@([^@\n]{0,60})$/u);
 if(!match){closeMentions();return;}
 const query=match[1].trim().toLocaleLowerCase();
 closeMentions();
 const allowed=new Set([board().ownerId,...board().members.filter(m=>m.access!=='none').map(m=>m.id)]);
 const options=people.filter(person=>person.id!==actor.id&&(isOwner()||allowed.has(person.id))&&person.name.toLocaleLowerCase().includes(query)).slice(0,10);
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
   changeMember(activeBoard.id,person,'mention');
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
 if(event.target.matches('#surface input,#surface textarea,#surface [contenteditable]:not([contenteditable=false])'))showMentions(event.target);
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
 try{await save();get('editor').close();if(renderAfterSave)render();}
 catch(error){const message=document.createElement('p');message.setAttribute('role','alert');message.textContent=error.message;form.append(message);}
 finally{submit.disabled=false}
};
get('cancel').onclick=()=>get('editor').close();
if(workflowSpace){
 const name=label('مسار المهام','Task flow');
 document.title=name;
 document.querySelector('main h1').textContent=name;
 document.querySelector('#boardSidebar strong').textContent=name;
 get('toggleBoards').setAttribute('aria-label',name);
 get('toggleBoards').title=name;
 get('newBoard').textContent=label('+ مسار جديد','+ New flow');
}
get('newBoard').onclick=()=>{
 const input=document.createElement('input');
 input.required=true;input.maxLength=80;
 input.placeholder=workflowSpace?label('اسم المسار','Flow name'):label('اسم اللوحة','Board name');
 const id=crypto.randomUUID();
 open(workflowSpace?label('مسار مهام جديد','New task flow'):label('لوحة جديدة','New board'),label('إنشاء','Create'),[input],async()=>{
  receive(await request({operation:'create',id,name:input.value.trim(),language:boardEnglish()?'en':'ar'}));
  current=id;selected=null;
 });
};
for(const [id,type] of [['newComment','comment'],['newTable','table'],['newSection','section']])get(id).onclick=()=>add(type);
get('hand').onclick=()=>{hand=!hand;get('hand').setAttribute('aria-pressed',String(hand));get('surface').classList.toggle('moving',hand)};
for(const [control,prop,css] of [['font','font','fontFamily'],['ink','ink','color']])get(control).oninput=e=>{
 if(!selected)return;selected[prop]=e.target.value;
 const el=elementFor(selected.id);el.style[css]=e.target.value;fitWriting(selected,el,board().items);changed(board());
};
const sectionLabel=label('إضافة قسم','Add section');
get('newSection').setAttribute('aria-label',sectionLabel);
get('newSection').nextElementSibling.textContent=sectionLabel;
const selection=new Set();
const surface=get('surface');
const canvas=get('canvas');
const snap=value=>Math.round(value/grid)*grid;
function boundedSnap(value,min,max){
 const first=Math.ceil(min/grid)*grid,last=Math.floor(max/grid)*grid;
 return first<=last?clamp(snap(value),first,last):clamp(value,min,max);
}
const arrows=boardConnectors({surface,canvas,board,canEdit,elementFor,camera,grid,boundedSnap,changed,add,label});
const cameras=new Map();
function camera(){
 if(!cameras.has(current))cameras.set(current,{x:0,y:0,scale:1});
 return cameras.get(current);
}
function paintCamera(){
 const {x,y,scale}=camera();
 surface.style.transform='translate('+x+'px,'+y+'px) scale('+scale+')';
 surface.style.setProperty('--port-scale',1/scale);
 // Center each background tile's dot on the same origin as object coordinates.
 const halfCell=grid*scale/2;
 canvas.style.backgroundPosition=(x-halfCell)+'px '+(y-halfCell)+'px';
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
  arrows.cancel();placementPointer=null;placementGhost.remove();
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
 arrows.deselect();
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
 for(const item of active.items){
  if(selection.has(item.sectionId))delete item.sectionId;
  if(item.links)item.links=item.links.filter(link=>!selection.has(link.target));
 }
 selected=null;
 clearSelection();
 changed(active);render();
 status(label('تم حذف '+count+' من العناصر','Deleted '+count+' items'));
}
removeSelection.onclick=deleteSelection;
document.addEventListener('keydown',event=>{
 if(board()?.space==='workflow'||event.defaultPrevented||event.target.closest?.('input,textarea,[contenteditable],dialog'))return;
 if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='a'&&canEdit()){
  event.preventDefault();
  selected=null;surface.querySelector('.selected')?.classList.remove('selected');
  for(const item of board().items)selection.add(item.id);
  showSelection();return;
 }
 if(event.key==='Delete'&&canEdit()&&!event.defaultPrevented){
  if(!selection.size&&selected)selection.add(selected.id);
  if(selection.size){event.preventDefault();deleteSelection();}
 }else if(event.key==='Escape'&&selection.size)clearSelection();
});


const stampNames={good:'إعجاب',heart:'قلب',bad:'عدم إعجاب',star:'نجمة',question:'علامة استفهام'};
function stampIcon(stamp){
 const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
 icon.setAttribute('viewBox','0 0 32 32');icon.setAttribute('aria-hidden','true');icon.setAttribute('class','stamp-glyph');
 const use=document.createElementNS(icon.namespaceURI,'use');
 use.setAttribute('href','#stamp-'+stamp);icon.append(use);return icon;
}
const paperKey=()=> 'dawamkom-board-paper:'+prefix+':'+actor.id;
const placementTools={note:'newNote',stamp:'newStamp',sticker:'newStickers',template:'newTemplates'};
let chosenTemplate,chosenSticker;
let chosenPaper='#ffedaa',chosenStamp='good',placing=null,placementPointer=null,lastPoint=null;
const placementGhost=document.createElement('div');
placementGhost.setAttribute('aria-hidden','true');
function stopPlacement(){
 placing=null;placementPointer=null;lastPoint=null;
 placementGhost.remove();canvas.classList.remove('placing');
 for(const id of Object.values(placementTools))get(id).setAttribute('aria-pressed','false');
}
function startPlacement(type){
 if(!canEdit())return;
 stopPlacement();placing=type;
 if(hand)get('hand').click();
 canvas.classList.add('placing');
 get(placementTools[type]).setAttribute('aria-pressed','true');
 if(type==='note'){
  try{const saved=localStorage.getItem(paperKey());if([...get('swatches').children].some(b=>b.dataset.paper===saved))chosenPaper=saved;}catch{}
 }
 for(const b of get('swatches').children)b.setAttribute('aria-pressed',String(b.dataset.paper===chosenPaper));
 for(const b of get('stampOptions').children)b.setAttribute('aria-pressed',String(b.dataset.stamp===chosenStamp));
 placementGhost.className='placement-ghost '+type;
 placementGhost.replaceChildren(...(type==='stamp'?[stampIcon(chosenStamp)]:[]));
 placementGhost.style.backgroundColor=type==='note'?chosenPaper:'transparent';
 placementGhost.style.width='';placementGhost.style.height='';
 if(type==='sticker')placementGhost.replaceChildren(stickerIcon(chosenSticker));
 if(type==='template'){
  const layout=libraryLayout(chosenTemplate,grid,!boardEnglish());
  placementGhost.replaceChildren(templateDiagram(layout));
  placementGhost.style.width=layout.width+'px';placementGhost.style.height=layout.height+'px';
 }
}
function previewPlacement(x,y){
 surface.append(placementGhost);
 const rect=surface.getBoundingClientRect(),scale=camera().scale;
 const width=Math.ceil(placementGhost.offsetWidth/grid)*grid,height=Math.ceil(placementGhost.offsetHeight/grid)*grid;
 const position={x:boundedSnap((x-rect.left)/scale-width/2,0,surface.clientWidth-width),
                 y:boundedSnap((y-rect.top)/scale-height/2,0,surface.clientHeight-height)};
 Object.assign(placementGhost.style,{left:position.x+'px',top:position.y+'px',width:width+'px',height:height+'px'});
 lastPoint={x,y};
 return position;
}
function placeHere(position){
 const type=placing;
 stopPlacement();closeToolPanels();
 if(!canEdit())return;
 if(type==='template'){insertTemplate(chosenTemplate,position);return;}
 const variant=type==='sticker'?chosenSticker:chosenStamp;
 add(type,type==='note'?chosenPaper:undefined,position,variant);
}
canvas.addEventListener('pointermove',e=>{
 if(!placing||fingers.size>1||pan||e.target.closest('.zoom-controls'))return;
 if(e.pointerType==='touch'&&placementPointer!==e.pointerId)return;
 previewPlacement(e.clientX,e.clientY);
});
canvas.addEventListener('pointerleave',()=>{placementGhost.remove();lastPoint=null;});
canvas.addEventListener('pointerdown',e=>{
 if(!placing||!canEdit()||fingers.size>1||pan||!e.isPrimary||e.button!==0||e.target.closest('.zoom-controls'))return;
 e.preventDefault();e.stopImmediatePropagation();
 placementPointer=e.pointerId;canvas.setPointerCapture(e.pointerId);
 previewPlacement(e.clientX,e.clientY);
},true);
canvas.addEventListener('pointerup',e=>{
 if(!placing||placementPointer!==e.pointerId)return;
 e.preventDefault();placementPointer=null;
 const rect=canvas.getBoundingClientRect();
 if(e.clientX<rect.left||e.clientX>=rect.right||e.clientY<rect.top||e.clientY>=rect.bottom){placementGhost.remove();return;}
 placeHere(previewPlacement(e.clientX,e.clientY));
},true);
canvas.addEventListener('pointercancel',()=>{placementPointer=null;placementGhost.remove();});
canvas.addEventListener('keydown',e=>{
 if(placing&&e.target===canvas&&e.key==='Enter'){
  e.preventDefault();
   const bounds=canvas.getBoundingClientRect();
   placeHere(previewPlacement(lastPoint?.x??bounds.left+bounds.width/2,lastPoint?.y??bounds.top+bounds.height/2));
 }
});
for(const [stamp,name] of Object.entries(stampNames)){
 const choice=button('',()=>{
  chosenStamp=stamp;startPlacement('stamp');closeToolPanels();canvas.focus({preventScroll:true});
 });
 choice.dataset.stamp=stamp;choice.title=name;choice.setAttribute('aria-label',name);
 choice.append(stampIcon(stamp));get('stampOptions').append(choice);
}
function stickerIcon(key){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 100 100');svg.setAttribute('aria-hidden','true');svg.setAttribute('class','sticker-icon');
 const glyph=document.createElementNS(svg.namespaceURI,'text');
 glyph.setAttribute('x','50');glyph.setAttribute('y','77');glyph.setAttribute('text-anchor','middle');
 glyph.setAttribute('font-size','76');glyph.setAttribute('font-family','Apple Color Emoji, Segoe UI Emoji, Noto Color Emoji, sans-serif');
 glyph.textContent=boardStickers[key][0];svg.append(glyph);return svg;
}
function templateDiagram(layout){
 const diagram=document.createElement('span');
 diagram.className='template-diagram';diagram.setAttribute('aria-hidden','true');
 for(const note of layout.items){
  const tile=document.createElement('i');
  tile.dataset.kind=note.type;
  Object.assign(tile.style,{left:100*note.x/layout.width+'%',top:100*note.y/layout.height+'%',
    width:100*(note.width??68)/layout.width+'%',height:100*(note.height??68)/layout.height+'%',backgroundColor:note.paper??''});
  diagram.append(tile);
 }
 return diagram;
}
function insertTemplate(template,position){
 const active=board(),layout=libraryLayout(template,grid,!boardEnglish());
 if(active.items.length+layout.items.length>200){
  status(label('هذا القالب يتجاوز حدّ عناصر اللوحة.','This template exceeds the board’s item limit.'));return;
 }
 const items=instantiateTemplate(layout.items,position,()=>next++);
 active.items.push(...items);
 const elements=items.map(makeItem);surface.append(...elements);
 const inserted=new Set(items.map(item=>item.id));
 for(const [index,item] of items.entries()){
  if(item.sectionId===undefined)attachToSection(item,elements[index],active.items,inserted);
  fitWriting(item,elements[index],active.items);
 }
 const first=elements[0];
 (first.querySelector('input,textarea,[contenteditable]')??first).focus({preventScroll:true});
 pick(items[0],first);changed(active);
}
function chooseLibraryItem(type,value){
 if(type==='template'){chosenTemplate=value;get('templatePanel').close();}else chosenSticker=value;
 closeToolPanels();startPlacement(type);canvas.focus({preventScroll:true});
}
function templateChoice(template){
 const name=Array.isArray(template.name)?label(...template.name):template.name;
 const choice=button(name,()=>chooseLibraryItem('template',template));
 choice.prepend(templateDiagram(libraryLayout(template,grid,!boardEnglish())));return choice;
}
get('templateOptions').append(...boardTemplates.map(templateChoice));
for(const [key,[,ar,en]] of Object.entries(boardStickers)){
 const choice=button('',()=>chooseLibraryItem('sticker',key));
 choice.title=label(ar,en);choice.setAttribute('aria-label',choice.title);
 choice.append(stickerIcon(key));get('stickerOptions').append(choice);
}
for(const [id,options,ar,en] of [['newTemplates','templateOptions','قوالب','Templates'],['newStickers','stickerOptions','ستكرات','Stickers']]){
 const name=label(ar,en),tool=get(id);
 tool.setAttribute('aria-label',name);tool.nextElementSibling.textContent=name;get(options).setAttribute('aria-label',name);
}
const toolPanels = [['newNote','notePanel'],['newStamp','stampPanel'],['pen','inkPanel'],
 ['newStickers','stickerPanel']];
function closeToolPanels(restoreFocus = false) {
 for(const [id,panel] of toolPanels){
  if(restoreFocus&&!get(panel).hidden)get(id).focus();
  get(panel).hidden=true;
  get(id).setAttribute('aria-expanded','false');
 }
}
for(const [id,panel] of toolPanels)get(id).onclick=()=>{
 const open=get(panel).hidden;
 stopPlacement();closeToolPanels();
 if(!open)return;
 if(id==='newNote'||id==='newStamp')startPlacement(id==='newNote'?'note':'stamp');
 if(id==='newNote'){
  get('recolorNote').hidden=selected?.type!=='note';
  get('recolorNote').setAttribute('aria-pressed','false');
 }
 get(panel).hidden=false;
 get(id).setAttribute('aria-expanded','true');
 const box=get(panel);box.style.marginLeft='0px';
 const bounds=box.getBoundingClientRect();
 const toolbarBounds=get(id).closest('.toolbar').getBoundingClientRect();
 box.style.marginLeft=(Math.min(0,toolbarBounds.right-4-bounds.right)+Math.max(0,toolbarBounds.left+4-bounds.left))+'px';
 (box.querySelector('[aria-pressed=true]')??box.querySelector('button,input'))?.focus({preventScroll:true});
};
const library=get('templatePanel'),contextMenu=get('templateMenu');
let libraryRequest=0,contextSelection=null;
const selectedIds=()=>selection.size?[...selection]:selected?[selected.id]:[];
function closeTemplateMenu(){
 contextMenu.hidden=true;contextSelection=null;
}
async function loadMyTemplates(){
 const sequence=++libraryRequest,info=get('savedTemplateState');
 const list=get('savedTemplateOptions');list.replaceChildren();
 info.textContent=label('جارٍ تحميل القوالب…','Loading templates…');get('retryTemplates').hidden=true;
 try{
  const url=new URL(endpoint,location.origin);url.searchParams.set('library','templates');
  const response=await fetch(url,{cache:'no-store'});
  if(!response.ok)throw Error();
  const {templates}=await response.json();
  if(sequence!==libraryRequest||!library.open)return;
  list.replaceChildren(...templates.map(templateChoice));
  info.textContent=templates.length?'':label('لم تحفظ أي قوالب بعد.','No saved templates yet.');
 }catch{
  if(sequence!==libraryRequest||!library.open)return;
  info.textContent=label('تعذّر تحميل قوالبك.','Could not load your templates.');get('retryTemplates').hidden=false;
 }
}
get('newTemplates').onclick=()=>{
 if(!canEdit())return;
 stopPlacement();closeToolPanels();closeTemplateMenu();
 get('newTemplates').setAttribute('aria-expanded','true');library.showModal();void loadMyTemplates();
};
get('closeTemplates').onclick=()=>library.close();
get('retryTemplates').onclick=loadMyTemplates;
library.addEventListener('close',()=>{libraryRequest++;get('newTemplates').setAttribute('aria-expanded','false');});
const sourceSelection=(ids)=>({boardId:current,ids:[...ids]});
function nameTemplate(source){
 closeTemplateMenu();
 if(!canEdit()||!source||source.boardId!==current)return;
 if(!source.ids.length){
  if(library.open)library.close();
  status(label('ظلّل العناصر التي تريد حفظها، ثم اختر «حفظ كقالب» بزر الماوس الأيمن أو افتح «قوالب».',
   'Select the items, then right-click and choose Save as template, or open Templates.'));
  canvas.focus({preventScroll:true});return;
 }
 const templateId=crypto.randomUUID();
 const input=document.createElement('input');input.required=true;input.maxLength=80;
 input.placeholder=label('اسم القالب','Template name');input.setAttribute('aria-label',input.placeholder);
 open(label('حفظ كقالب','Save as template'),label('حفظ','Save'),[input],async()=>{
  const name=input.value.trim();
  if(!name)throw Error(label('اكتب اسم القالب.','Enter a template name.'));
  // Capture the selected revision, including edits queued just before opening the dialog.
  while(pending.has(source.boardId)){
   await flush(source.boardId);await writeQueue;
   if(pending.get(source.boardId)?.conflict)throw Error(label('تعذّر حفظ تغييرات اللوحة. تحقّق منها ثم أعد المحاولة.','Save your board changes, then retry.'));
  }
  const original=boards.find(b=>b.id===source.boardId);
  if(!original)throw Error(label('اللوحة غير متاحة.','Board unavailable.'));
  const {template}=await request({operation:'save-template',id:source.boardId,version:original.version,
   templateId,name,itemIds:source.ids});
  if(library.open)void loadMyTemplates();
  status(label('تم حفظ القالب «','Saved template “')+template.name+label('».','”.'));
 },false);
}
get('saveSelectionTemplate').onclick=()=>nameTemplate(sourceSelection(selectedIds()));
get('saveContextTemplate').onclick=()=>nameTemplate(contextSelection);
canvas.addEventListener('pointerdown',e=>{
 if(e.button!==2||!canEdit()||e.target.closest('.zoom-controls'))return;
 // Keep the marquee selection when the secondary click lands on an editable note.
 e.preventDefault();
},true);
canvas.addEventListener('contextmenu',e=>{
 if(!canEdit()||e.target.closest('.zoom-controls'))return;
 const el=e.target.closest('.item'),id=el&&Number(el.dataset.id);
 const ids=id&&!selection.has(id)?[id]:selectedIds();
 if(!ids.length)return;
 e.preventDefault();stopPlacement();closeToolPanels();
 contextSelection=sourceSelection(ids);contextMenu.hidden=false;
 const x=e.clientX||canvas.getBoundingClientRect().left,y=e.clientY||canvas.getBoundingClientRect().top;
 Object.assign(contextMenu.style,{left:clamp(x,4,innerWidth-contextMenu.offsetWidth-4)+'px',top:clamp(y,4,innerHeight-contextMenu.offsetHeight-4)+'px'});
 get('saveContextTemplate').focus({preventScroll:true});
});
document.addEventListener('pointerdown',e=>{if(!contextMenu.contains(e.target))closeTemplateMenu();},true);
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!contextMenu.hidden){
  e.preventDefault();closeTemplateMenu();canvas.focus({preventScroll:true});
 }
},true);
if(boardEnglish()){
 for(const [id,text] of Object.entries({templateHeading:'Templates',savedTemplateHeading:'My templates',readyTemplates:'Ready-made templates',
  saveContextTemplate:'Save as template',saveSelectionTemplate:'Add template from selection',retryTemplates:'Retry'}))get(id).textContent=text;
 get('closeTemplates').setAttribute('aria-label','Close');
}
get('recolorNote').onclick=event=>{
 const control=event.currentTarget;
 const recoloring=control.getAttribute('aria-pressed')!=='true';
 control.setAttribute('aria-pressed',String(recoloring));
 if(recoloring)stopPlacement();else startPlacement('note');
 get('swatches').firstElementChild.focus();
};
for(const [name,paper] of [
 ['أصفر','#ffedaa'],['مشمشي','#ffd7aa'],['وردي','#ffcce2'],['بنفسجي','#e3d5ff'],
 ['أزرق','#cce8ff'],['فيروزي','#bdeee9'],['أخضر','#d2efbb'],['رمادي فاتح','#e6eaef'],
]){
 const swatch=button('',()=>{
  const recolor=get('recolorNote').getAttribute('aria-pressed')==='true'&&selected?.type==='note';
  closeToolPanels();
  chosenPaper=paper;
  try{localStorage.setItem(paperKey(),paper);}catch{}
  if(!recolor){startPlacement('note');canvas.focus({preventScroll:true});return;}
  selected.paper=paper;
  get('surface').querySelector('[data-id="'+selected.id+'"]').style.backgroundColor=paper;
  changed(board());
  get('newNote').focus();
 });
 swatch.style.setProperty('--swatch',paper);
 swatch.dataset.paper=paper;swatch.title=name;
 swatch.setAttribute('aria-label',name);
 get('swatches').append(swatch);
}
document.addEventListener('pointerdown',event=>{
 if(canvas.contains(event.target)){
  if(!placing)closeToolPanels();return;
 }
 if(event.target.closest('.tool-panel,.tool>button[aria-controls]'))return;
 stopPlacement();
 if(!event.target.closest('.tool'))closeToolPanels();
},true);
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&placing){const trigger=get(placementTools[placing]);stopPlacement();closeToolPanels();trigger.focus();event.preventDefault();return;}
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
let refreshingBoards=false;
async function refreshBoards(){
 if(refreshingBoards||document.hidden||savingMembers||!actor)return;
 const id=current,active=board();
 refreshingBoards=true;
 try{
  const result=await request();
  if(current!==id||savingMembers)return;
  const latest=result.boards.find(item=>item.id===id);
  const catalog=items=>JSON.stringify(items.map(item=>[item.id,item.name,item.access,item.members]));
  const listChanged=catalog(result.boards)!==catalog(boards);
  const accessChanged=active?.access!==latest?.access;
  const contentChanged=active?.version!==latest?.version&&!pending.has(id);
  if(!listChanged&&!contentChanged)return;
  if(active&&accessChanged&&latest?.access!=='edit'&&latest?.access!=='owner'){
   clearTimeout(pending.get(id)?.timer);pending.delete(id);storeDraft(id,null);
  }
  // Event handlers on the current canvas retain these item references during edits.
  if(active&&latest&&!accessChanged&&!contentChanged)latest.items=active.items;
  receive(result);
  if(active&&board()?.id===id&&!accessChanged&&!contentChanged){renderBoards();renderPeople();return;}
  selected=null;clearSelection();closeMentions();render();
 }catch{/* Refresh on the next visit or poll. */}finally{refreshingBoards=false;}
}
const flow=createTaskFlow({
 root:get('taskFlow'), label, board, people:()=>people, actor:()=>actor,
 save:async payload=>{receive(await request(payload));render();},
 refresh:async()=>{receive(await request());render();},
 invite:(id,person)=>changeMember(id,person,'mention'),
 newProject:()=>get('newBoard').click()
});
setInterval(refreshBoards,15000);
window.addEventListener('focus',refreshBoards);
document.addEventListener('visibilitychange',refreshBoards);
try{
 receive(await request());
 for(const item of boards){
   try{
     const draft=JSON.parse(sessionStorage.getItem(draftKey(item.id))||'null');
     if(!draft||!['owner','edit'].includes(item.access))continue;
     item.items=draft.items;
     pending.set(item.id,{...draft,sequence:1});
     void flush(item.id);
   }catch {/* Ignore an unreadable draft. */}
 }
 render();
}catch(error){
 get('title').textContent=error.message;
 get('newBoard').disabled=true;
 document.querySelectorAll('.toolbar button,.toolbar select,.toolbar input').forEach(control=>control.disabled=true);
}
