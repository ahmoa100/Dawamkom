import {boardStickers,boardTemplates,boardPaperColors,validBoardColor,boardGrid as grid,libraryLayout,instantiateTemplate,withSectionContents} from './board-library.js';
import {sendWithRetry} from './optimistic-save.js';
import {boardConnectors} from '/board-connectors.js';
import {shapeGroups,shapes,connectorKinds,shapeIcon} from './board-shapes.js';
import {copyBoardItems,readBoardItems} from './board-clipboard.js';
import {boardHistory,boardOverview,expandGroups,stackOrder,reorder} from './board-editing.js';
import {createTaskFlow} from './task-flow.js';
import {boardFonts,boardFontSizes,boardTextTypes} from './board-sketch.js';
import {appendBoardMedia,mountThinking} from './board-thinking.js';
const get=id=>document.getElementById(id);
const prefix=location.pathname.replace(/\/team-boards\/?$/,'');
const params=new URLSearchParams(location.search);
const requestedBoard=params.get('board');
let requestedTask=params.has('task')?Number(params.get('task')):null;
const workflowSpace=params.get('space')==='workflow';
const boardQuery=new URLSearchParams();
if(params.get('audience')==='employee')boardQuery.set('audience','employee');
if(['workflow','boards'].includes(params.get('space')))boardQuery.set('space',params.get('space'));
const endpoint=prefix+'/api/team-boards'+(boardQuery.size?'?'+boardQuery:'');
let boards=[],people=[],actor,current=null,next=1,selected,hand=false,save,renderAfterSave;
let thinking, drawingInk;
const desktopMedia=matchMedia('(min-width:721px) and (hover:hover) and (pointer:fine)');
const desktopTools=()=>desktopMedia.matches&&!window.ReactNativeWebView;
const markDesktop=()=>document.documentElement.classList.toggle('desktop-board-tools',desktopTools());
markDesktop();desktopMedia.addEventListener('change',()=>{markDesktop();if(board())render();});
const pending=new Map();
const history=boardHistory();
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
  const body=values&&JSON.stringify(values);
  const keepalive=['save','flow-task','create'].includes(values?.operation) && new Blob([body]).size<=60*1024;
  // Saves are retried quietly with the same save id, so a repeat is never applied twice.
  const response=values
    ? await sendWithRetry(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body,keepalive})
    : await fetch(endpoint,{cache:'no-store',signal:AbortSignal.timeout(12000)});
  const result=await response.json();
  if(!response.ok)throw Object.assign(Error(result.error||'تعذّر الاتصال. حاول مجددًا.'),{httpStatus:response.status});
  return result;
}
function receive(result,savedId){
  const previous=new Map(boards.map(item=>[item.id,item]));
  const confirmedMembers=new Map(boards.map(item=>[item.id,item.members]));
  actor=result.actor;
  if(!workflowSpace)clearInaccessibleDrafts(result.boards);
  people=result.people;
  boards=result.boards.map(item=>{
    if(savedId&&confirmedMembers.has(item.id))item={...item,members:confirmedMembers.get(item.id)};
    const local=pending.get(item.id);
    const prior=previous.get(item.id);
    if(local&&['edit','owner'].includes(item.access))return {...item,items:local.items,version:local.version};
    if(prior&&prior.access===item.access&&(item.id===savedId||prior.version===item.version))return {...item,items:prior.items};
    history.reset(item.id,item.items);
    return item;
  });
  for(const id of previous.keys())if(!boards.some(b=>b.id===id))history.forget(id);
  if(!boards.some(item=>item.id===current)){
    let preferred=requestedBoard;
    if(!preferred&&workflowSpace)try{preferred=sessionStorage.getItem('dawamkom-flow:'+prefix+':'+actor.id);}catch{}
    if(!preferred&&!workflowSpace)try{preferred=localStorage.getItem('dawamkom-last-board:'+prefix+':'+actor.id);}catch{}
    current=boards.find(item=>item.id===preferred)?.id??(requestedBoard?null:boards[0]?.id??null);
  }
  next=Math.max(next,1,...boards.flatMap(item=>item.items.map(element=>element.id+1)));
}
const draftKey=id=>'dawamkom-board-draft:'+prefix+':'+actor.id+':'+id;
const recoveryPrefix=id=>draftKey(id)+':recovery:';
function storeDraft(id,draft){
  const text=JSON.stringify({items:draft.items,version:draft.version,journal:draft.journal,saveId:draft.saveId,
    attempted:draft.attempted,updatedAt:draft.updatedAt});
  try{sessionStorage.setItem(draftKey(id),text);}catch{}
  if(draft.recoverable)try{localStorage.setItem(recoveryPrefix(id)+draft.journal,text);}catch{}
}
function discardDraft(id,draft){
  if(!draft)return;
  clearTimeout(draft.timer);pending.delete(id);
  try{
    const stored=JSON.parse(sessionStorage.getItem(draftKey(id))||'null');
    if(stored?.journal===draft.journal && stored.saveId===draft.saveId)sessionStorage.removeItem(draftKey(id));
  }catch{}
  try{
    const key=recoveryPrefix(id)+draft.journal;
    const stored=JSON.parse(localStorage.getItem(key)||'null');
    if(stored?.saveId===draft.saveId)localStorage.removeItem(key);
  }catch{}
}
function readDraft(id){
  try{
    const local=JSON.parse(sessionStorage.getItem(draftKey(id))||'null');
    if(local)return local;
  }catch{}
  try{
    // Independent tabs keep distinct recovery records when they close mid-save.
    const prefix=recoveryPrefix(id);
    return Object.keys(localStorage).filter(key=>key.startsWith(prefix))
      .map(key=>JSON.parse(localStorage.getItem(key))).sort((a,b)=>b.updatedAt-a.updatedAt)[0];
  }catch{}
}
function clearInaccessibleDrafts(available){
 const editable=new Set(available.filter(item=>['owner','edit'].includes(item.access)).map(item=>item.id));
 for(const [id,draft] of pending)if(!editable.has(id))discardDraft(id,draft);
 const prefix=draftKey('');
 for(const storage of ['sessionStorage','localStorage']){
  try{
   const bucket=window[storage];
   for(const key of Object.keys(bucket)){
    if(key.startsWith(prefix)&&!editable.has(key.slice(prefix.length).split(':')[0]))bucket.removeItem(key);
   }
  }catch{}
 }
}
function acknowledged(saved,draft){
  return saved?.version===draft.version+1 && saved.lastSaveId && draft.attempted.includes(saved.lastSaveId);
}
let freshEditor=null;
function changed(item,edit=null){
  if(edit)freshEditor=null;
  if(!canEdit())return;
  item=boards.find(candidate=>candidate.id===item?.id);
  if(!item)return;
  history.record(item.id,item.items,edit);
  updateActions();
  let draft=pending.get(item.id);
  if(!draft){draft={items:item.items,version:item.version,sequence:0,journal:crypto.randomUUID(),attempted:[]};pending.set(item.id,draft)}
  draft.items=item.items;
  draft.sequence++;
  draft.saveId=crypto.randomUUID();
  draft.updatedAt=Date.now();
  storeDraft(item.id,draft);
  clearTimeout(draft.timer);
  draft.timer=setTimeout(()=>void flush(item.id),350);
}
function flush(id,exiting=false){
  const draft=pending.get(id);
  if(!draft||draft.conflict)return;
  if(draft.saving)return draft.saving;
  const sequence=draft.sequence;
  draft.saving=writeDraft(id,draft,sequence,exiting).finally(()=>{
    draft.saving=null;
    if(pending.get(id)===draft&&!draft.conflict&&(draft.sequence!==sequence||draft.resume)){
      draft.resume=false;void flush(id);
    }
  });
  return draft.saving;
}
async function writeDraft(id,draft,sequence,exiting){
  const saveId=draft.saveId;
  if(!draft.attempted.includes(saveId))draft.attempted.push(saveId);
  storeDraft(id,draft);
  try{
    const payload={operation:'save',editingVersion:1,id,version:draft.version,saveId,items:structuredClone(draft.items)};
    const result=await (exiting?sendRequest(payload):request(payload));
    if(pending.get(id)!==draft)return;
    draft.version=result.boards.find(item=>item.id===id).version;
    draft.attempted=[];
    if(sequence===draft.sequence){discardDraft(id,draft);status('');}
    else storeDraft(id,draft);
    receive(result,id);
  }catch(error){
    if(pending.get(id)!==draft)return;
    if(error.httpStatus===409){
      try{
        const result=await request(),stored=result.boards.find(b=>b.id===id);
        if(acknowledged(stored,draft)){
          draft.version=stored.version;draft.attempted=[];
          if(stored.lastSaveId===draft.saveId){discardDraft(id,draft);receive(result,id);}
          else{storeDraft(id,draft);draft.resume=true;}
          return;
        }
      }catch{/* Keep the draft if the refreshed state is unavailable. */}
    }
    draft.conflict=true;
    draft.retryable=!error.httpStatus||error.httpStatus>=500;
    status(error.httpStatus===409?'':error.message);
    const retry=button('التحقق وإعادة المحاولة',async()=>{
      retry.disabled=true;
      try{
        const result=await request();
        const saved=result.boards.find(item=>item.id===id);
        if(saved?.version!==draft.version){
          if(saved && JSON.stringify(saved.items)===JSON.stringify(draft.items)){
            discardDraft(id,draft);receive(result);render();status('');return;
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
  }
}
function renderBoards(){
 const list=get('boards');list.replaceChildren();
 const own=workflowSpace?label('مشاريعي','My projects'):label('لوحاتي','My boards');
 const sharedHeading=workflowSpace?label('مشاريع مشتركة معي','Projects shared with me'):label('لوحات مشاركة معي','Boards shared with me');
 for(const [heading,shared] of [[own,false],[sharedHeading,true]]){
  const entries=boards.filter(item=>(item.ownerId!==actor.id)===shared);
  if(!workflowSpace||(shared&&entries.length)){
   const title=document.createElement('h3');title.textContent=heading;list.append(title);
  }
  for(const item of entries){
   const row=document.createElement('div');row.className='board-row';
   const name=button(item.name,()=>{
    if(current!==item.id)void flush(current);
    current=item.id;framedBoard=null;selected=null;clearSelection();status('');render();
   });
   if(item.id===current){name.className='active';name.setAttribute('aria-current','true');}
   row.append(name);
   if(!shared)row.append(removeControl(label('حذف اللوحة','Delete board'),item.name,async()=>{
    if(!confirm(label('حذف لوحة «'+item.name+'» وكل محتوياتها؟','Delete “'+item.name+'” and all its contents?')))return;
    receive(await request({operation:'delete',id:item.id}));
    discardDraft(item.id,pending.get(item.id));cameras.delete(item.id);
    selected=null;clearSelection();render();
   }));
   list.append(row);
  }
 }
}
function render(){
 stopPlacement();closeToolPanels();closeTemplateMenu();overview.hide();
 if(!canEdit()&&library.open)library.close();
 renderBoards();
 const currentBoard=board();
 get('title').textContent=currentBoard?.name??(requestedBoard?'هذه اللوحة غير متاحة لحسابك':workflowSpace?label('لا توجد مشاريع','No projects yet'):'ما عندك لوحة بعد');
 renderPeople();
 const showFlow=currentBoard?currentBoard.space==='workflow':workflowSpace;
 presentBoardNavigation(showFlow);
 if(workflowSpace&&currentBoard)try{sessionStorage.setItem('dawamkom-flow:'+prefix+':'+actor.id,currentBoard.id);}catch{}
 if(currentBoard&&!showFlow)try{localStorage.setItem('dawamkom-last-board:'+prefix+':'+actor.id,currentBoard.id);}catch{}
 get('taskFlow').hidden=!showFlow;
 document.querySelector('.workspace').classList.toggle('show-task-flow',showFlow);
 if(showFlow){
   framedBoard=null;
   flow.draw(currentBoard);
   if(requestedTask!==null&&currentBoard?.id===requestedBoard){
     flow.openTask(currentBoard,requestedTask);
     requestedTask=null;
   }
   return;
 }
 const elements=currentBoard?.items??[];
 // A default sticky occupies ten by seven 17px grid cells. Keep older outlying items reachable.
 surface.style.width=desktopTools()?Math.max(50*10*grid,...elements.map(i=>i.x+(i.width||170)))+'px':'';
 surface.style.height=desktopTools()?Math.max(50*7*grid,...elements.map(i=>i.y+(i.height||119)))+'px':'';
 paintCamera();
 document.querySelectorAll('.toolbar button,.toolbar select,.toolbar input').forEach(control=>control.disabled=control.id!=='hand'&&!canEdit());
 arrows.reset();
 get('surface').replaceChildren(...(currentBoard?.items??[]).map(makeItem));
 for(const item of currentBoard?.items??[])fitWriting(item,elementFor(item.id),currentBoard.items);
 paintOrder();arrows.paint();showSelection();frameOnEntry();
}
function pick(item,element){
 arrows.deselect();
 clearSelection();
 selected=item;document.querySelectorAll('.item.selected').forEach(el=>el.classList.remove('selected'));
 if(item.groupId)for(const id of expandGroups(board().items,[item.id]))selection.add(id);
 element.classList.add('selected');showSelection();
 updateTextControls();
 showSectionPaint();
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
 try{return localStorage.getItem(params.get('audience')==='employee'?'dawamkom-employee-language':'dawamak-language')==='en';}
 catch{return false;}
};
const label=(ar,en)=>boardEnglish()?en:ar;
function sectionContentTop(frame){
 const title=frame.querySelector('.section-title');
 return Math.max(38,title ? title.offsetTop+title.offsetHeight+6 : 0);
}
function sectionAt(item,element,items,excluded){
 const cx=item.x+element.offsetWidth/2,cy=item.y+element.offsetHeight/2;
 let best=null,smallest=Infinity;
 for(const candidate of items){
  if(candidate.locked||candidate.type!=='section'||candidate.id===item.id||excluded?.has(candidate.id))continue;
  const frame=elementFor(candidate.id);
  if(!frame||cx<candidate.x||cx>candidate.x+frame.offsetWidth||cy<candidate.y||cy>candidate.y+frame.offsetHeight)continue;
  // A section can nest only when its frame fits inside the prospective parent.
  if(item.type==='section'&&(item.x<candidate.x||item.y<candidate.y+sectionContentTop(frame)||
    item.x+element.offsetWidth>candidate.x+frame.offsetWidth||item.y+element.offsetHeight>candidate.y+frame.offsetHeight))continue;
  const area=frame.offsetWidth*frame.offsetHeight;
  if(area<=smallest){best=candidate;smallest=area;}
 }
 return best;
}
const ceilGrid=value=>thinking?.active?Math.ceil(value):Math.ceil(value/grid)*grid;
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
 if(thinking?.active)return;
 const section=sectionAt(item,element,items,excluded);
 if(!section){delete item.sectionId;return;}
 item.sectionId=section.id;
 const frame=elementFor(section.id);
 section.width=Math.max(frame.offsetWidth,ceilGrid(element.offsetWidth+2*grid));
 const contentTop=sectionContentTop(frame);
 section.height=Math.max(frame.offsetHeight,ceilGrid(element.offsetHeight+Math.max(4*grid,contentTop+grid)));
 const x=boundedSnap(item.x,section.x+8,section.x+section.width-element.offsetWidth-8);
 const y=boundedSnap(item.y,section.y+contentTop,section.y+section.height-element.offsetHeight-8);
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
 const centerNote=Boolean(item.centerText&&item.type!=='section'&&field.tagName==='TEXTAREA');
 const oldHeight=field.style.height,oldMinHeight=field.style.minHeight;
 field.style.paddingBlockStart='';
 if(centerNote){field.style.height='0px';field.style.minHeight='0px';}
 const needed=field.tagName==='TABLE'?field.offsetHeight:field.scrollHeight;
 if(centerNote){field.style.height=oldHeight;field.style.minHeight=oldMinHeight;}
 if(needed+inset>element.offsetHeight+1){
  item.height=ceilGrid(needed+inset);place(element,item);
  if(field.tagName==='TEXTAREA')field.scrollTop=0;
  growParents(item,items);
 }
 if(centerNote)field.style.paddingBlockStart=Math.max(1,(field.clientHeight-needed)/2+1)+'px';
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
  const minWidth=Math.max(item.type==='section'?150:['arrow','line','stroke','image','text'].includes(item.type)?12:['stamp','sticker','shape'].includes(item.type)?grid*2:115,parseFloat(css.minWidth)||0);
  const minHeight=Math.max(item.type==='section'?100:['arrow','line','stroke','image','text'].includes(item.type)?12:['stamp','sticker','shape'].includes(item.type)?grid*2:60,parseFloat(css.minHeight)||0);
  const boundLeft=parent?parent.offsetLeft+8:0,boundTop=parent?parent.offsetTop+sectionContentTop(parent):0;
  const boundRight=parent?parent.offsetLeft+parent.offsetWidth-8:surface.clientWidth;
  const boundBottom=parent?parent.offsetTop+parent.offsetHeight-8:surface.clientHeight;
  const left=edge.includes('w')?boundedSnap(initial.left+dx,Math.max(boundLeft,right-3000),Math.min(right-minWidth,...children.map(child=>child.offsetLeft-8))):initial.left;
  const contentTop=children.length?sectionContentTop(el):0;
  const top=edge.includes('n')?boundedSnap(initial.top+dy,Math.max(boundTop,bottom-3000),Math.min(bottom-minHeight,...children.map(child=>child.offsetTop-contentTop))):initial.top;
  const endX=edge.includes('e')?boundedSnap(right+dx,Math.max(left+minWidth,...children.map(child=>child.offsetLeft+child.offsetWidth+8)),Math.min(boundRight,left+3000)):right;
  const endY=edge.includes('s')?boundedSnap(bottom+dy,Math.max(top+minHeight,...children.map(child=>child.offsetTop+child.offsetHeight+8)),Math.min(boundBottom,top+3000)):bottom;
  Object.assign(item,{x:left,y:top,width:endX-left,height:endY-top});
  place(el,item);
 };
 const dimensions=()=>({left:item.x,top:item.y,width:el.offsetWidth,height:el.offsetHeight});
 el.onpointerdown=event=>{
  if(hand||event.button!==0||!event.isPrimary)return;
  const resizing=event.target.closest('.resize-item')?.dataset.edge;
  const contents=withSectionContents(ownerBoard.items,expandGroups(ownerBoard.items,[item.id]));
  start={contents,...dimensions(),original:{x:item.x,y:item.y,width:item.width??el.offsetWidth,height:item.height??el.offsetHeight},pointer:event.pointerId,x:event.clientX,y:event.clientY,resizing,
   children:ownerBoard.items.filter(child=>child!==item&&contents.has(child.id)).map(note=>({note,x:note.x,y:note.y}))};
  if(event.shiftKey&&!resizing){
   event.preventDefault();
   document.activeElement?.blur();
   if(!selection.size&&selected)selection.add(selected.id);
   if(selection.has(item.id))selection.delete(item.id);else selection.add(item.id);
   selected=null;el.parentElement.querySelector('.selected')?.classList.remove('selected');
   showSelection();showSectionPaint();start=null;return;
  }
  if(!resizing&&(selection.has(item.id)||item.groupId)){
   const group=withSectionContents(ownerBoard.items,expandGroups(ownerBoard.items,selection.has(item.id)?selection:[item.id]));
   start.group=ownerBoard.items.filter(child=>child!==item&&group.has(child.id))
    .map(note=>({note,x:note.x,y:note.y}));
  }
  if((start.group??start.children).some(entry=>entry.note.locked)){start=null;return;}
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
    canvas.focus({preventScroll:true});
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
   const step=thinking?.active?(event.shiftKey?10:1):grid;
   const delta={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[event.key];
   if(!delta)return;
   event.preventDefault();resize(...delta,dimensions(),edge);fitWriting(item,el,ownerBoard.items);changed(ownerBoard);
  };
  el.append(handle);
 }
}
function notePaper(){
 const paper=document.createElement('span');
 paper.className='note-paper';paper.setAttribute('aria-hidden','true');
 return paper;
}
function applySectionPaper(element,paper){
 if(validBoardColor(paper))element.style.setProperty('--section-paper',paper);
 else element.style.removeProperty('--section-paper');
}
function makeItem(item){
 const ownerBoard=board();
 const el=document.createElement('article');el.className='item '+({table:'tableitem'}[item.type]||item.type);el.dataset.id=item.id;
 el.tabIndex=0;
 el.toggleAttribute('data-locked',!!item.locked);
 if(item.flipX||item.flipY){el.dataset.flip='';el.style.setProperty('--mirror-x',item.flipX?-1:1);el.style.setProperty('--mirror-y',item.flipY?-1:1);}
 place(el,item);applyBoardText(el,item);
 el.toggleAttribute('data-filled',!!item.filled);
 if(item.type==='note'){
  el.style.setProperty('--note-paper',item.paper||'#ffedaa');
  el.append(notePaper());
 }else if(item.type==='section')applySectionPaper(el,item.paper);
 el.addEventListener('focusin',()=>pick(item,el));
 el.addEventListener('focusout',()=>history.endEdit(ownerBoard.id));
 el.addEventListener('click',event=>{if(!event.shiftKey&&!event.target.closest('.link-port'))pick(item,el);});
 if(appendBoardMedia(el,item,label)){
  if(item.type!=='embed')el.setAttribute('aria-label',label('عنصر مرسوم','Drawing object'));
 }else if(item.type==='shape'){
  const glyph=shapeIcon(item.shape);glyph.setAttribute('preserveAspectRatio','none');el.append(glyph);el.setAttribute('aria-label',label(...shapes[item.shape]));
 }else if(item.type==='stamp'){
  el.append(stampIcon(item.stamp));el.tabIndex=0;el.setAttribute('aria-label',stampNames[item.stamp]);
 }else if(item.type==='sticker'){
  const [,ar,en]=boardStickers[item.sticker];
  el.append(stickerIcon(item.sticker));el.tabIndex=0;el.setAttribute('aria-label',label(ar,en));
 }else if(item.type==='table'){
  const table=document.createElement('table');
  (item.cells??=[['البند','المسؤول'],['',''],['','']]).forEach((row,i)=>{
   const tr=table.insertRow();
   row.forEach((value,j)=>{
    const td=tr.insertCell();td.contentEditable=canEdit()&&!item.locked?'plaintext-only':'false';td.textContent=value;
    td.setAttribute('aria-label','خلية '+(i+1)+'، '+(j+1));
    td.oninput=()=>{
     const text=td.innerText;
     item.cells[i][j]=text.slice(0,500);
     if(text.length>500){
      td.textContent=item.cells[i][j];getSelection()?.collapse(td,td.childNodes.length);
     }
     fitWriting(item,el,ownerBoard.items);changed(ownerBoard,td);
    };
   });
  });
  el.append(table);
 }else{
  const section=item.type==='section';
  const field=document.createElement('textarea');
  field.value=item.text||'';
  field.readOnly=!canEdit()||!!item.locked;
  field.placeholder=section?label('عنوان القسم','Section title'):item.type==='comment'?label('اكتب تعليقًا','Write a comment'):item.type==='text'?label('اكتب نصًا','Write text'):label('اكتب ملاحظة','Write a note');
  field.setAttribute('aria-label',field.placeholder);field.maxLength=section?120:4000;
  let measure;
  if(section){
   const title=document.createElement('div');title.className='section-title';
   measure=document.createElement('span');measure.setAttribute('aria-hidden','true');
   // A trailing zero-width character gives the final empty line its natural height.
   measure.textContent=(field.value||field.placeholder)+'\u200b';
   field.onbeforeinput=event=>{
    if(['insertLineBreak','insertParagraph'].includes(event.inputType))event.preventDefault();
   };
   title.append(measure,field);el.append(title);
  }else el.append(field);
  field.oninput=()=>{
   if(section && field.value.includes('\n')){
    const {selectionStart,selectionEnd}=field;
    field.value=field.value.replaceAll('\n',' ');field.setSelectionRange(selectionStart,selectionEnd);
   }
   item.text=field.value;
   if(measure)measure.textContent=(field.value||field.placeholder)+'\u200b';
   fitWriting(item,el,ownerBoard.items);changed(ownerBoard,field);
  };
 }
 if(canEdit()&&!item.locked){attachBoardGesture(el,item,ownerBoard);arrows.attach(el,item);}
 return el;
}


function add(type,paper,position,variant,persist=true){
 const active=board();if(!active||!canEdit())return;
 if(active.items.length>=200){status(label('وصلت اللوحة إلى حدّ 200 عنصر.','The board has reached its 200-item limit.'));return;}
 const item={id:next++,type,x:0,y:0,text:''};if(paper)item.paper=paper;if(type==='stamp')item.stamp=variant;
 if(type==='sticker')item.sticker=variant;
 if(type==='shape')item.shape=variant;
 const el=makeItem(item);surface.append(el);
 item.width=Math.ceil(el.offsetWidth/grid)*grid;
 item.height=Math.ceil(el.offsetHeight/grid)*grid;
 const {x,y,scale}=camera();
 item.x=boundedSnap(position?.x??((canvas.clientWidth/2-x)/scale-item.width/2),0,surface.clientWidth-item.width);
 item.y=boundedSnap(position?.y??((canvas.clientHeight/2-y)/scale-item.height/2),0,surface.clientHeight-item.height);
 active.items.push(item);paintOrder();place(el,item);
 attachToSection(item,el,active.items);
 if(type==='stamp'||type==='sticker'||type==='shape')el.focus({preventScroll:true});
 if(persist)changed(active);pick(item,el);
 freshEditor=el.querySelector('input,textarea,[contenteditable]');
 freshEditor?.focus({preventScroll:true});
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
function presentBoardNavigation(showFlow){
 const root=document.documentElement;
 const drawing=!showFlow;
 for(const tab of document.querySelectorAll('[data-workspace-space]')){
   if(tab.dataset.workspaceSpace===(showFlow?'workflow':'boards'))tab.setAttribute('aria-current','page');
   else tab.removeAttribute('aria-current');
 }
 if(get('back'))get('back').hidden=!(window.top===window&&prefix);
 if(root.classList.contains('drawing-board')===drawing)return;
 root.classList.toggle('drawing-board',drawing);
 const sidebar=get('boardSidebar'),header=document.querySelector('.boardhead'),toggle=get('toggleBoards');
 if(drawing){
  sidebar.querySelector('.sidehead').prepend(toggle);
  sidebar.append(header);
 }else{
  header.querySelector('.board-title').prepend(toggle);
  document.querySelector('.workspace').prepend(header);
 }
}
presentBoardNavigation(workflowSpace);
if(workflowSpace){
 const name=label('مشاريع','Projects');
 document.documentElement.lang=label('ar','en');
 document.documentElement.dir=label('rtl','ltr');
 document.documentElement.classList.add('task-flow-page');
 document.title=name;
 document.querySelector('#boardSidebar strong').textContent=label('مشاريعي','My projects');
 get('toggleBoards').setAttribute('aria-label',name);
 get('toggleBoards').title=name;
 const newFlow=label('مشروع جديد','New project');
 get('newBoard').textContent='+';
 get('newBoard').setAttribute('aria-label',newFlow);
 get('newBoard').title=newFlow;
 get('back').textContent=label('العودة إلى حسابي','Back to my account');
}
get('newBoard').onclick=()=>{
 const input=document.createElement('input');
 input.required=true;input.maxLength=80;
 input.placeholder=workflowSpace?label('اسم المشروع','Project name'):label('اسم اللوحة','Board name');
 const id=crypto.randomUUID();
 open(workflowSpace?label('مشروع جديد','New project'):label('لوحة جديدة','New board'),label('إنشاء','Create'),[input],async()=>{
  receive(await request({operation:'create',id,name:input.value.trim(),language:boardEnglish()?'en':'ar'}));
  current=id;selected=null;
 });
};
for(const [id,type] of [['newComment','comment'],['newTable','table']])get(id).onclick=()=>add(type);
get('hand').onclick=()=>{
 hand=!hand;get('hand').setAttribute('aria-pressed',String(hand));get('surface').classList.toggle('moving',hand);
 if(hand)closeToolPanels();
};
function editableTextItems(){
 const ids=new Set(selectedIds());
 return canEdit()?(board()?.items??[]).filter(item=>ids.has(item.id)&&!item.locked&&boardTextTypes.includes(item.type)):[];
}
function applyBoardText(element,item){
 element.style.color=item.ink||'';
 element.style.fontFamily=item.font||'';
 element.style.fontSize=item.fontSize?item.fontSize+'px':'';
 element.toggleAttribute('data-center-text',Boolean(item.centerText));
}
function updateTextControls(){
 const items=editableTextItems();
 const target=items[0];
 get('font').value=target?.font||'Segoe UI';
 get('fontSize').value=String(target?.fontSize||15);
 get('centerBoardText').setAttribute('aria-pressed',String(items.length>0&&items.every(item=>item.centerText)));
 for(const id of ['font','fontSize','centerBoardText'])get(id).disabled=!items.length;
 get('ink').value=target?.ink||drawingInk||'#173a32';
 get('ink').disabled=!canEdit();
}
function formatBoardText(prop,value){
 const active=board();
 const targets=editableTextItems();
 if(!active||!targets.length)return;
 for(const item of targets){
  item[prop]=value;
  const element=elementFor(item.id);
  applyBoardText(element,item);fitWriting(item,element,active.items);
 }
 changed(active);updateTextControls();
}
for(const font of boardFonts)get('font').append(new Option(font,font));
for(const size of boardFontSizes)get('fontSize').append(new Option(String(size),String(size)));
for(const [id,ar,en] of [['boardInkLabel','لون الخط','Ink color'],['boardFontLabel','الخط','Font'],
 ['boardFontSizeLabel','حجم الخط','Font size'],['centerBoardText','توسيط النص','Center text']])get(id).textContent=label(ar,en);
get('font').onchange=event=>formatBoardText('font',event.target.value);
get('fontSize').onchange=event=>formatBoardText('fontSize',Number(event.target.value));
get('ink').oninput=event=>{drawingInk=event.target.value;formatBoardText('ink',drawingInk);};
get('centerBoardText').onclick=()=>formatBoardText('centerText',get('centerBoardText').getAttribute('aria-pressed')!=='true');
const sectionLabel=label('إضافة قسم','Add section');
get('newSection').setAttribute('aria-label',sectionLabel);
get('newSection').nextElementSibling.textContent=sectionLabel;
const selection=new Set();
const surface=get('surface');
const canvas=get('canvas');
const snap=value=>Math.round(value/grid)*grid;
function boundedSnap(value,min,max){
 if(thinking?.active)return clamp(Math.round(value),min,max);
 const first=Math.ceil(min/grid)*grid,last=Math.floor(max/grid)*grid;
 return first<=last?clamp(snap(value),first,last):clamp(value,min,max);
}
const arrows=boardConnectors({surface,canvas,board,canEdit,elementFor,camera,grid,boundedSnap,changed,add:(type,paper,position)=>add(type,paper,position,undefined,false),label,
 toolKind:()=>placing==='connector'?chosenShape:null,finishTool:()=>stopPlacement()});
const cameras=new Map();
let framedBoard=null;
const overview=boardOverview(get('boardOverview').querySelector('svg'),canvas,surface,camera,(x,y)=>{
 const view=camera();
 view.x=canvas.clientWidth/2-x*view.scale;
 view.y=canvas.clientHeight/2-y*view.scale;
 paintCamera();
});
function camera(){
 if(!cameras.has(current))cameras.set(current,{x:0,y:0,scale:1});
 return cameras.get(current);
}
function paintCamera(){
 const view=camera();
 if(desktopTools()){
  view.x=clamp(view.x,Math.min(0,canvas.clientWidth-surface.clientWidth*view.scale),0);
  view.y=clamp(view.y,Math.min(0,canvas.clientHeight-surface.clientHeight*view.scale),0);
 }
 const {x,y,scale}=view;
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
 paintCamera();overview.show();
}
get('zoomIn').onclick=()=>zoomAt(1.25);
get('zoomOut').onclick=()=>zoomAt(.8);
function frameContent(opening=false){
 const items=[...surface.querySelectorAll('.item')];
 if(!items.length){Object.assign(camera(),{x:0,y:0,scale:1});paintCamera();return;}
 let left=Math.min(...items.map(el=>el.offsetLeft)),top=Math.min(...items.map(el=>el.offsetTop));
 let width=Math.max(...items.map(el=>el.offsetLeft+el.offsetWidth))-left;
 let height=Math.max(...items.map(el=>el.offsetTop+el.offsetHeight))-top;
 const fit=Math.min((canvas.clientWidth-48)/width,(canvas.clientHeight-48)/height);
 let scale=clamp(fit,.25,1);
 if(opening && fit<.55){
  // Scattered objects can leave the bounding-box centre completely empty.
  const focus=items.find(el=>!el.classList.contains('section'))??items[0];
  left=focus.offsetLeft;top=focus.offsetTop;
  width=focus.offsetWidth;height=focus.offsetHeight;
  scale=clamp(Math.min((canvas.clientWidth-48)/width,(canvas.clientHeight-48)/height),.65,1);
  width=Math.min(width,(canvas.clientWidth-48)/scale);height=Math.min(height,(canvas.clientHeight-48)/scale);
 }
 Object.assign(camera(),{scale,x:(canvas.clientWidth-width*scale)/2-left*scale,y:(canvas.clientHeight-height*scale)/2-top*scale});
 paintCamera();
}
function frameOnEntry(){
 if(!current || framedBoard===current || board()?.space==='workflow' || !canvas.clientWidth || !canvas.clientHeight)return;
 framedBoard=current;frameContent(true);
}
new ResizeObserver(frameOnEntry).observe(canvas);
get('zoomLevel').onclick=()=>{
 overview.show();frameContent();
};
canvas.addEventListener('wheel',event=>{
 if(event.target.closest('textarea,[contenteditable]')&&event.target===document.activeElement&&!event.ctrlKey){
  overview.hide();return;
 }
 event.preventDefault();
 const bounds=canvas.getBoundingClientRect();
 if(event.ctrlKey||event.metaKey){
  const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?canvas.clientHeight:1);
  zoomAt(Math.exp(clamp(-delta*.0015,-.14,.14)),event.clientX-bounds.left,event.clientY-bounds.top);
 }
 else{camera().x-=event.deltaX;camera().y-=event.deltaY;paintCamera();overview.show();}
},{passive:false});
const fingers=new Map();
let pan;
canvas.addEventListener('pointerdown',event=>{
 if(event.target.closest('.zoom-controls,#boardOverview'))return;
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
 if(event.button===1||fingers.size===2)overview.show(true);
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
 if(pan?.id!==event.pointerId||(pan.x===event.clientX&&pan.y===event.clientY))return;
 camera().x+=event.clientX-pan.x;camera().y+=event.clientY-pan.y;
 pan.x=event.clientX;pan.y=event.clientY;paintCamera();overview.show(true);
});
for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,event=>{
 if(type!=='lostpointercapture'||event.target===canvas)fingers.delete(event.pointerId);
 if(pan?.id===event.pointerId){pan=null;canvas.classList.remove('panning');overview.release();}
});
const removeSelection=get('deleteSelection');
function showSelection(){
 for(const element of surface.querySelectorAll('.item')){
  element.classList.toggle('group-selected',selection.has(Number(element.dataset.id)));
 }
 updateActions();
}
function clearSelection(){selection.clear();showSelection();}
let marquee;
canvas.addEventListener('pointerdown',event=>{
 if((event.target!==surface&&event.target!==canvas)||event.button!==0||!canEdit()||hand)return;
 arrows.deselect();
 event.preventDefault();
 document.activeElement?.blur();
 clearSelection();
 selected=null;updateActions();
 canvas.focus({preventScroll:true});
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
 else if(selection.size){for(const id of expandGroups(board().items,selection))selection.add(id);showSelection();showSectionPaint();canvas.focus({preventScroll:true});}
});
function paintOrder(){
 stackOrder(board()?.items??[]).forEach((item,index)=>{
  const el=elementFor(item.id);
  if(el)el.style.zIndex=String(2+index);
 });
}
function updateActions(){
 const ids=new Set(selectedIds());
 const items=board()?.items??[];
 removeSelection.disabled=!canEdit()||!items.some(i=>ids.has(i.id)&&!i.locked);
 get('undoBoard').disabled=!canEdit()||!history.available(current);
 get('redoBoard').disabled=!canEdit()||!history.canRedo(current);
 if(!get('sectionPaint').hidden&&!editablePaintSection())closeToolPanels();
 updateTextControls();thinking?.refresh();
}
function selectObjects(ids,showPalette=true){
 selected=null;selection.clear();
 for(const id of ids)selection.add(id);
 surface.querySelector('.selected')?.classList.remove('selected');
 arrows.deselect();showSelection();
 if(showPalette)showSectionPaint();
}
function restoreBoardRevision(action){
 if(!canEdit())return;
 const active=board(),items=history[action](active.id);
 if(!items)return;
 freshEditor=null;
 active.items=items;selectObjects([]);changed(active);render();status('');
 canvas.focus({preventScroll:true});
}
function deleteSelection(){
 const active=board();
 if(!active||!canEdit())return;
 const chosen=expandGroups(active.items,selectedIds());
 const ids=new Set(active.items.filter(i=>chosen.has(i.id)&&!i.locked).map(i=>i.id));
 if(!ids.size)return;
 active.items=active.items.filter(item=>!ids.has(item.id));
 for(const item of active.items){
  if(ids.has(item.sectionId))delete item.sectionId;
  if(item.links)item.links=item.links.filter(link=>!ids.has(link.target));
 }
 selectObjects([]);changed(active);render();
 status(label('تم حذف '+ids.size+' من العناصر','Deleted '+ids.size+' items'));
 canvas.focus({preventScroll:true});
}
removeSelection.onclick=deleteSelection;
get('undoBoard').onclick=()=>restoreBoardRevision('undo');
get('redoBoard').onclick=()=>restoreBoardRevision('redo');
function clipboardSelection(cut){
 const active=board();
 if(!desktopTools()||!canEdit()||active?.space==='workflow')return;
 const ids=withSectionContents(active.items,expandGroups(active.items,selectedIds()));
 if(!ids.size||(cut&&active.items.some(i=>ids.has(i.id)&&i.locked)))return;
 return {ids,text:copyBoardItems(active,ids)};
}
function objectClipboardTarget(target){
 return desktopTools()&&board()&&board().space!=='workflow'&&canEdit()&&!document.querySelector('dialog[open]')&&
  !target.closest?.('input,textarea,[contenteditable="true"],[contenteditable="plaintext-only"],select,aside,.people,.tool-panel');
}
for(const type of ['copy','cut'])document.addEventListener(type,event=>{
 if(!objectClipboardTarget(event.target)||!event.clipboardData)return;
 const payload=clipboardSelection(type==='cut');
 if(!payload)return;
 event.clipboardData.setData('text/plain',payload.text);event.preventDefault();
 if(type==='cut'){selectObjects(payload.ids);deleteSelection();}
});
let previousPaste=null;
function pasteItems(text,position){
 const active=board(),source=readBoardItems(text);
 if(!active||!canEdit()||!source)return false;
 if(active.items.length+source.items.length>200){
  status(label('تجاوز التحديد سعة اللوحة (٢٠٠ عنصر).','This selection exceeds the 200-item board limit.'));return false;
 }
 const layout=libraryLayout(source,grid,!boardEnglish()),view=camera();
 const repeated=previousPaste?.value===text&&previousPaste.board===current;
 const near=source.board===current&&source.x*view.scale+view.x>=0&&source.y*view.scale+view.y>=0&&
  source.x*view.scale+view.x<canvas.clientWidth&&source.y*view.scale+view.y<canvas.clientHeight;
 const base=position??(repeated?{x:previousPaste.x+grid,y:previousPaste.y+grid}:near?{x:source.x+grid,y:source.y+grid}:
  {x:(canvas.clientWidth/2-view.x)/view.scale-layout.width/2,y:(canvas.clientHeight/2-view.y)/view.scale-layout.height/2});
 const point={x:boundedSnap(base.x,0,surface.clientWidth-layout.width),y:boundedSnap(base.y,0,surface.clientHeight-layout.height)};
 const copies=instantiateTemplate(source.items,point,()=>next++);
 // Pasted objects keep their internal stacking order above the destination's existing content.
 const stack=[...stackOrder(active.items),...stackOrder(copies)];
 stack.forEach((item,index)=>{item.layer=index;});
 active.items.push(...copies);changed(active);render();selectObjects(copies.map(i=>i.id));
 previousPaste={value:text,board:current,...point};canvas.focus({preventScroll:true});return true;
}
document.addEventListener('paste',event=>{
 if(!objectClipboardTarget(event.target))return;
 if(pasteItems(event.clipboardData?.getData('text/plain')))event.preventDefault();
});
async function menuClipboard(cmd,point){
 const boardId=current;
 try{
  if(cmd==='paste'){
   const text=await navigator.clipboard.readText();
   if(current===boardId&&!pasteItems(text,point))status(label('انسخ عناصر من لوحة أولًا.','Copy board objects first.'));
  }else{
   const payload=clipboardSelection(cmd==='cut');if(!payload)return;
   const revision=board().items;
   await navigator.clipboard.writeText(payload.text);
   if(cmd==='cut'&&current===boardId&&canEdit()&&revision===board().items&&payload.text===copyBoardItems(board(),payload.ids)){
    selectObjects(payload.ids);deleteSelection();
   }
  }
 }catch{status(label('استخدم اختصار لوحة المفاتيح للوصول إلى الحافظة.','Use the keyboard shortcut to access the clipboard.'));}
}
const commands=[
 ['copy','نسخ','Copy','Ctrl+C','M8 8h12v13H8zM4 16H3V3h12v2'],
 ['cut','قص','Cut','Ctrl+X','M7 14 19 3M7 10l12 11M5 7a3 3 0 1 0 .1 0zM5 14a3 3 0 1 0 .1 0z'],
 ['paste','لصق','Paste','Ctrl+V','M8 5H5v16h14V5h-3M9 3h6v4H9z'],
 ['group','تجميع','Group','Ctrl+G','M3 3h7v7H3zM14 14h7v7h-7zM14 4h6v6M4 14v6h6'],
 ['ungroup','فك التجميع','Ungroup','Ctrl+Shift+G','M3 3h7v7H3zM14 14h7v7h-7zM16 8l5-5m-4 0h4v4'],
 ['front','إحضار إلى المقدمة','Bring to front',']','M4 10h10v10H4zM10 4h10v10h-4'],
 ['forward','تقديم خطوة','Bring forward','Ctrl+]','M4 10h10v10H4zM10 7l4-4 4 4M14 3v9'],
 ['backward','تأخير خطوة','Send backward','Ctrl+[','M4 4h10v10H4zM10 17l4 4 4-4M14 21v-9'],
 ['back','إرسال إلى الخلف','Send to back','[','M10 4h10v10H10zM7 10H4v10h10v-3'],
 ['lock','قفل / إلغاء القفل','Lock / unlock','Ctrl+Shift+L','M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3'],
 ['unlockAll','إلغاء قفل الكل','Unlock all objects','Ctrl+Alt+Shift+L','M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0'],
 ['flipX','قلب أفقي','Flip horizontally','Shift+H','M10 5 3 18h7zM14 5l7 13h-7z'],
 ['flipY','قلب رأسي','Flip vertically','Shift+V','M5 10l13-7v7zM5 14l13 7v-7z'],
];
function commandEnabled(cmd,picked){
 if(!canEdit())return false;
 if(cmd==='paste')return true;
 if(cmd==='copy')return !!picked.length;
 if(cmd==='cut')return !!clipboardSelection(true);
 if(cmd==='unlockAll')return board().items.some(i=>i.locked);
 if(!picked.length)return false;
 if(cmd==='lock')return true;
 if(picked.some(i=>i.locked))return false;
 if(cmd==='group')return picked.length>1&&(!picked[0].groupId||picked.some(i=>i.groupId!==picked[0].groupId));
 if(cmd==='ungroup')return picked.some(i=>i.groupId);
 return true;
}
function runCommand(cmd){
 const active=board();
 if(!active)return;
 const ids=expandGroups(active.items,selectedIds()),picked=active.items.filter(i=>ids.has(i.id));
 if(!commandEnabled(cmd,picked))return;
 if(cmd==='group'){
  const id=crypto.randomUUID();for(const item of picked)item.groupId=id;
 }else if(cmd==='ungroup'){for(const item of picked)delete item.groupId;}
 else if(cmd==='lock'||cmd==='unlockAll'){
  const withChildren=withSectionContents(active.items,ids);
  const targets=cmd==='unlockAll'?active.items:active.items.filter(i=>withChildren.has(i.id));
  const lock=cmd==='lock'&&picked.some(i=>!i.locked);
  for(const item of targets){if(lock)item.locked=true;else delete item.locked;}
 }else{
  const affected=withSectionContents(active.items,ids);
  const objects=active.items.filter(i=>affected.has(i.id));
  if(objects.some(i=>i.locked))return;
  if(cmd==='flipX'||cmd==='flipY'){
   const horizontal=cmd==='flipX',axis=horizontal?'x':'y';
   const size=i=>horizontal?elementFor(i.id).offsetWidth:elementFor(i.id).offsetHeight;
   const min=Math.min(...objects.map(i=>i[axis])),max=Math.max(...objects.map(i=>i[axis]+size(i)));
   if(objects.some(i=>min+max-i[axis]-size(i)>10000))return;
   for(const item of objects){
    item[axis]=min+max-item[axis]-size(item);
    if(item[cmd])delete item[cmd];else item[cmd]=true;
   }
   const swap=horizontal?{e:'w',w:'e'}:{n:'s',s:'n'};
   for(const item of active.items)for(const link of item.links??[]){
    if(affected.has(item.id))link.from=swap[link.from]??link.from;
    if(affected.has(link.target))link.to=swap[link.to]??link.to;
   }
  }else if(!reorder(active.items,affected,cmd))return;
 }
 changed(active);render();selectObjects(ids);canvas.focus({preventScroll:true});
}
document.addEventListener('keydown',event=>{
 if(board()?.space==='workflow'||!canEdit()||event.defaultPrevented||event.isComposing||document.querySelector('dialog[open]'))return;
 const target=event.target;
 const mod=event.ctrlKey||event.metaKey,key=event.code||event.key;
 const historyAction=desktopTools()&&mod&&!event.altKey&&!event.shiftKey&&
  ({z:'undo',y:'redo'}[event.key.toLowerCase()]??{KeyZ:'undo',KeyY:'redo'}[event.code]);
 if(target.closest?.('input:not([readonly]),textarea:not([readonly]),[contenteditable="true"],[contenteditable="plaintext-only"],select')){
  if(target===freshEditor&&historyAction==='undo'){event.preventDefault();restoreBoardRevision('undo');return;}
  if(event.key==='Escape'&&surface.contains(target)){event.preventDefault();canvas.focus({preventScroll:true});}
  return;
 }
 if(!board()||target.closest?.('aside,.people'))return;
 if(target.closest?.('.tool-panel')&&!(historyAction&&target.closest('#sectionPaint')))return;
 if(historyAction){
  event.preventDefault();restoreBoardRevision(historyAction);return;
 }
 if(mod&&key==='KeyA'){
  event.preventDefault();selectObjects(board().items.map(i=>i.id));return;
 }
 if(['Delete','Backspace'].includes(event.key)&&!mod&&!event.altKey){
  if(selectedIds().length){event.preventDefault();deleteSelection();}return;
 }
 const cmd=mod&&key==='KeyG'?(event.shiftKey?'ungroup':'group'):
  mod&&event.shiftKey&&key==='KeyL'?(event.altKey?'unlockAll':'lock'):
  !event.altKey&&!event.shiftKey&&key==='BracketRight'?(mod?'forward':'front'):
  !event.altKey&&!event.shiftKey&&key==='BracketLeft'?(mod?'backward':'back'):
  event.shiftKey&&!mod&&!event.altKey?({KeyH:'flipX',KeyV:'flipY'}[key]):null;
 if(cmd&&desktopTools()){event.preventDefault();runCommand(cmd);}
 else if(event.key==='Escape'&&selection.size)selectObjects([]);
});

const stampNames={good:'إعجاب',heart:'قلب',bad:'عدم إعجاب',star:'نجمة',question:'علامة استفهام'};
function stampIcon(stamp){
 const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
 icon.setAttribute('viewBox','0 0 32 32');icon.setAttribute('aria-hidden','true');icon.setAttribute('class','stamp-glyph');
 const use=document.createElementNS(icon.namespaceURI,'use');
 use.setAttribute('href','#stamp-'+stamp);icon.append(use);return icon;
}
const paperKey=()=> 'dawamkom-board-paper:'+prefix+':'+actor.id;
const placementTools={note:'newNote',stamp:'newStamp',sticker:'newStickers',template:'newTemplates',shape:'newShape',connector:'newShape'};
let chosenTemplate,chosenSticker,chosenShape='rectangle';
let chosenPaper='#ffedaa',chosenStamp='good',placing=null,placementPointer=null,lastPoint=null;
const placementGhost=document.createElement('div');
placementGhost.setAttribute('aria-hidden','true');
function restorePaper(){
 try{
  const saved=localStorage.getItem(paperKey());
  if([...get('swatches').children].some(b=>b.dataset.paper===saved))chosenPaper=saved;
 }catch{}
 get('newNote').style.setProperty('--dock-paper',chosenPaper);
}
function stopPlacement(){
 if(placing==='connector')arrows.cancel();
 placing=null;placementPointer=null;lastPoint=null;
 placementGhost.remove();canvas.classList.remove('placing','connecting');
 for(const id of Object.values(placementTools))get(id).setAttribute('aria-pressed','false');
}
function startPlacement(type){
 if(!canEdit())return;
 stopPlacement();placing=type;
 if(hand)get('hand').click();
 canvas.classList.add('placing');
 get(placementTools[type]).setAttribute('aria-pressed','true');
 if(type==='connector'){
  arrows.deselect();canvas.classList.add('connecting');
  return;
 }
 if(type==='note')restorePaper();
 for(const b of get('swatches').children)b.setAttribute('aria-pressed',String(b.dataset.paper===chosenPaper));
 for(const b of get('stampOptions').children)b.setAttribute('aria-pressed',String(b.dataset.stamp===chosenStamp));
 placementGhost.className='placement-ghost '+type;
 placementGhost.replaceChildren();
 if(type==='note'){
  placementGhost.style.setProperty('--note-paper',chosenPaper);
  placementGhost.append(notePaper());
 }else if(type==='stamp')placementGhost.append(stampIcon(chosenStamp));
 placementGhost.style.width='';placementGhost.style.height='';
 if(type==='shape'){
  placementGhost.replaceChildren(shapeIcon(chosenShape));
 }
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
 const variant=type==='sticker'?chosenSticker:type==='shape'?chosenShape:chosenStamp;
 add(type,type==='note'?chosenPaper:undefined,position,variant);
}
canvas.addEventListener('pointermove',e=>{
 if(!placing||placing==='connector'||fingers.size>1||pan||e.target.closest('.zoom-controls,#boardOverview'))return;
 if(e.pointerType==='touch'&&placementPointer!==e.pointerId)return;
 previewPlacement(e.clientX,e.clientY);
});
canvas.addEventListener('pointerleave',()=>{placementGhost.remove();lastPoint=null;});
canvas.addEventListener('pointerdown',e=>{
 if(!placing||!canEdit()||fingers.size>1||pan||!e.isPrimary||e.button!==0||e.target.closest('.zoom-controls,#boardOverview'))return;
 e.preventDefault();e.stopImmediatePropagation();
 const source=e.target.closest('.item');
 if(placing==='connector'){
  if(source)arrows.startFromItem(e,source,chosenShape);
  else arrows.cancel();
  return;
 }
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
 if(placing&&placing!=='connector'&&e.target===canvas&&e.key==='Enter'){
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
    width:100*(note.width??68)/layout.width+'%',height:100*(note.height??68)/layout.height+'%'});
  if(note.type==='section')applySectionPaper(tile,note.paper);
  else if(note.paper)tile.style.backgroundColor=note.paper;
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
 paintOrder();pick(items[0],first);changed(active);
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
function shapeChoice(key){
 const choice=button('',()=>{chosenShape=key;closeToolPanels();startPlacement(connectorKinds.includes(key)?'connector':'shape');canvas.focus({preventScroll:true});});
 choice.dataset.shape=key;choice.title=label(...shapes[key]);choice.setAttribute('aria-label',choice.title);
 choice.append(shapeIcon(key));return choice;
}
for(const key of [...connectorKinds,'rectangle','circle','diamond','triangle','inverted','pill','database'])
 get('quickShapes').append(shapeChoice(key));
const moreShapes=button(label('أشكال أكثر','More shapes'),()=>{
 const box=get('moreShapeGroups');box.hidden=!box.hidden;moreShapes.setAttribute('aria-expanded',String(!box.hidden));
 positionToolPanel();
});
moreShapes.id='moreShapes';moreShapes.setAttribute('aria-controls','moreShapeGroups');moreShapes.setAttribute('aria-expanded','false');
const flowChoices=button('',()=>{
 const list=get('moreShapeGroups');list.hidden=false;moreShapes.setAttribute('aria-expanded','true');
 const section=list.children[2];section.open=true;positionToolPanel();
 list.scrollTop+=section.getBoundingClientRect().top-list.getBoundingClientRect().top;
});
flowChoices.title=label('أشكال المخططات الانسيابية','Flowchart shapes');flowChoices.setAttribute('aria-label',flowChoices.title);
const flowGlyph=shapeIcon('process');flowGlyph.querySelector('path').setAttribute('d','M2 13h8v7H2zM22 3h8v7h-8zM22 23h8v7h-8zM10 16h6V7h6m-6 9v10h6');
flowChoices.append(flowGlyph);get('quickShapes').append(flowChoices,moreShapes);
for(const [ar,en,entries] of Object.values(shapeGroups)){
 const category=document.createElement('details');category.open=true;
 const summary=document.createElement('summary');summary.textContent=label(ar,en);
 const grid=document.createElement('div');grid.className='shape-grid';grid.append(...Object.keys(entries).map(shapeChoice));
 category.append(summary,grid);get('moreShapeGroups').append(category);
}
const toolPanels = [['newShape','shapePanel'],['newNote','notePanel'],['newStamp','stampPanel'],['pen','inkPanel'],
 ['newStickers','stickerPanel'],['newSection','sectionPaint']];
const toolbar=document.querySelector('.toolbar');
function positionToolPanel(){
 const panel=toolbar.querySelector('.tool-panel:not([hidden])');
 if(!panel)return;
 const bounds=canvas.getBoundingClientRect(),viewport=window.visualViewport;
 const vx=viewport?.offsetLeft??0,vy=viewport?.offsetTop??0;
 const left=Math.max(bounds.left,vx)+8,right=Math.min(bounds.right,vx+(viewport?.width??innerWidth))-8;
 const top=Math.max(bounds.top,vy)+8,bottom=Math.min(bounds.bottom,vy+(viewport?.height??innerHeight))-8;
 // The dock stays compact; its popovers can use the entire visible board.
 panel.style.marginLeft='0px';panel.style.marginBottom='0px';
 const base=panel.getBoundingClientRect().bottom;
 const height=Math.max(0,Math.min(base,bottom)-top),width=Math.max(0,right-left);
 panel.style.marginBottom=Math.max(0,base-bottom)+'px';
 panel.style.maxHeight=height+'px';
 panel.style.maxWidth=(panel.id==='stampPanel'?Math.min(width,height):width)+'px';
 const box=panel.getBoundingClientRect();
 panel.style.marginLeft=clamp(box.left,left,Math.max(left,right-box.width))-box.left+'px';
}
const panelResize=new ResizeObserver(positionToolPanel);
panelResize.observe(canvas);panelResize.observe(toolbar);
window.addEventListener('scroll',positionToolPanel,{passive:true});
window.visualViewport?.addEventListener('resize',positionToolPanel);
window.visualViewport?.addEventListener('scroll',positionToolPanel);
new MutationObserver(positionToolPanel).observe(document.documentElement,{attributes:true,attributeFilter:['dir']});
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
 if(id==='newSection'){
  if(hand)get('hand').click();
  add('section');
  return;
 }
 if(!open)return;
 if(id==='newShape'){
  get('moreShapeGroups').hidden=true;moreShapes.setAttribute('aria-expanded','false');
  for(const b of get('shapePanel').querySelectorAll('[data-shape]'))b.setAttribute('aria-pressed',String(b.dataset.shape===chosenShape));
 }
 if(id==='newNote'||id==='newStamp')startPlacement(id==='newNote'?'note':'stamp');
 if(id==='newNote'){
  get('recolorNote').hidden=selected?.type!=='note';
  get('recolorNote').setAttribute('aria-pressed','false');
 }
 get(panel).hidden=false;
 get(id).setAttribute('aria-expanded','true');
 const box=get(panel);positionToolPanel();
 (box.querySelector('[aria-pressed=true]')??box.querySelector('button,input'))?.focus({preventScroll:true});
};
const library=get('templatePanel'),contextMenu=get('templateMenu');
let libraryRequest=0,contextSelection=null,contextPoint=null;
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
 if(e.button!==2||!canEdit()||e.target.closest('.zoom-controls,#boardOverview'))return;
 // Keep the marquee selection when the secondary click lands on an editable note.
 e.preventDefault();
},true);
const contextButtons=new Map();
for(const [cmd,ar,en,shortcut,path] of commands){
 if(['group','front','lock','flipX'].includes(cmd))contextMenu.insertBefore(document.createElement('hr'),get('saveContextTemplate'));
 const control=button('',()=>{closeTemplateMenu();if(['cut','copy','paste'].includes(cmd))void menuClipboard(cmd,contextPoint);else runCommand(cmd);});
 control.setAttribute('role','menuitem');control.dataset.command=cmd;
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
 const icon=document.createElementNS(svg.namespaceURI,'path');icon.setAttribute('d',path);svg.append(icon);
 const hint=document.createElement('kbd');hint.textContent=shortcut;
 control.append(svg,label(ar,en),hint);contextButtons.set(cmd,control);contextMenu.insertBefore(control,get('saveContextTemplate'));
}
contextMenu.insertBefore(document.createElement('hr'),get('saveContextTemplate'));
contextMenu.addEventListener('keydown',e=>{
 if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
 e.preventDefault();const options=[...contextMenu.querySelectorAll('button:enabled')];
 const index=options.indexOf(document.activeElement);
 options[e.key==='Home'?0:e.key==='End'?options.length-1:(index+(e.key==='ArrowDown'?1:-1)+options.length)%options.length]?.focus();
});
canvas.addEventListener('contextmenu',e=>{
 if(!canEdit()||e.target.closest('.zoom-controls,#boardOverview'))return;
 const el=e.target.closest('.item'),id=el&&Number(el.dataset.id);
 const ids=id&&!selection.has(id)?[id]:selectedIds();
 if(!ids.length&&!desktopTools())return;
 const bounds=surface.getBoundingClientRect();contextPoint={x:(e.clientX-bounds.left)/camera().scale,y:(e.clientY-bounds.top)/camera().scale};
 e.preventDefault();stopPlacement();closeToolPanels();
 selectObjects(expandGroups(board().items,ids),false);
 contextSelection=sourceSelection(selectedIds());contextMenu.hidden=false;
 const picked=board().items.filter(i=>selection.has(i.id));
 for(const [cmd,control] of contextButtons)control.disabled=!commandEnabled(cmd,picked);
 get('saveContextTemplate').disabled=!picked.length;
 const x=e.clientX||canvas.getBoundingClientRect().left,y=e.clientY||canvas.getBoundingClientRect().top;
 Object.assign(contextMenu.style,{left:clamp(x,4,innerWidth-contextMenu.offsetWidth-4)+'px',top:clamp(y,4,innerHeight-contextMenu.offsetHeight-4)+'px'});
 (desktopTools()?contextMenu.querySelector('button:enabled'):get('saveContextTemplate'))?.focus({preventScroll:true});
});
document.addEventListener('pointerdown',e=>{if(!contextMenu.contains(e.target))closeTemplateMenu();},true);
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!contextMenu.hidden){
  e.preventDefault();closeTemplateMenu();canvas.focus({preventScroll:true});
 }
},true);
if(boardEnglish()){
 get('newShape').setAttribute('aria-label','Shapes');get('newShape').nextElementSibling.textContent='Shapes';
 get('boardOverview').querySelector('span').textContent='Board overview';
 get('boardOverview').querySelector('svg').setAttribute('aria-label','Board overview. Click a location or use the arrow keys to navigate.');
 for(const [id,name,hint] of [['deleteSelection','Delete selection','Delete'],['undoBoard','Undo','Ctrl+Z'],['redoBoard','Redo','Ctrl+Y']]){
  get(id).setAttribute('aria-label',name);get(id).title=name+' ('+hint+')';
 }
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
function editablePaintSection(){
 const ids=selectedIds();
 if(!canEdit()||ids.length!==1)return;
 return board().items.find(item=>item.id===ids[0]&&item.type==='section'&&!item.locked);
}
function showSectionPaint(){
 const section=editablePaintSection();
 if(!section||hand||placing)return;
 closeToolPanels();
 get('sectionPaint').hidden=false;
 get('newSection').setAttribute('aria-expanded','true');
 syncSectionSwatches(section);positionToolPanel();
}
function syncSectionSwatches(section){
 const paper=validBoardColor(section.paper)?section.paper.toLowerCase():'';
 for(const swatch of get('sectionSwatches').children)swatch.setAttribute('aria-pressed',String(swatch.dataset.paper===paper));
}
get('sectionPaintTitle').textContent=label('لون القسم','Section color');
get('sectionPaintOpacity').textContent=label('تعبئة ٢٠٪','20% fill');
get('sectionSwatches').setAttribute('aria-label',label('ألوان القسم','Section colors'));
for(const [ar,paper,en] of [['بدون لون','','No fill'],...boardPaperColors]){
 const swatch=button('',()=>{
  const section=editablePaintSection();
  if(get('sectionPaint').hidden||!section||(section.paper||'').toLowerCase()===paper)return;
  if(paper)section.paper=paper;
  else delete section.paper;
  applySectionPaper(elementFor(section.id),paper);
  syncSectionSwatches(section);changed(board());
 });
 swatch.dataset.paper=paper;
 swatch.toggleAttribute('data-clear',!paper);
 swatch.style.setProperty('--swatch',paper||'transparent');
 swatch.title=label(ar,en);
 swatch.setAttribute('aria-label',swatch.title);
 get('sectionSwatches').append(swatch);
}
for(const [ar,paper,en] of boardPaperColors){
 const swatch=button('',()=>{
  const recolor=get('recolorNote').getAttribute('aria-pressed')==='true'&&selected?.type==='note';
  closeToolPanels();
  chosenPaper=paper;
  get('newNote').style.setProperty('--dock-paper',chosenPaper);
  try{localStorage.setItem(paperKey(),paper);}catch{}
  if(recolor&&selected.locked)return;
  if(!recolor){startPlacement('note');canvas.focus({preventScroll:true});return;}
  selected.paper=paper;
  get('surface').querySelector('[data-id="'+selected.id+'"]').style.setProperty('--note-paper',paper);
  changed(board());
  get('newNote').focus();
 });
 swatch.style.setProperty('--swatch',paper);
 swatch.dataset.paper=paper;swatch.title=label(ar,en);
 swatch.setAttribute('aria-label',swatch.title);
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
if(prefix&&get('back'))get('back').href=params.get('audience')==='employee'?prefix+'/employee#view/more':prefix+'/';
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
   discardDraft(id,pending.get(id));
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
function flushOnExit(){
 for(const [id,draft] of pending){
  draft.recoverable=true;storeDraft(id,draft);clearTimeout(draft.timer);
  void flush(id,true);
 }
}
function finishBoardEdits(){
 const ids=[...pending.keys()].filter(id=>!pending.get(id).conflict);
 if(!ids.length)return null;
 for(const id of ids){
  const draft=pending.get(id);
  draft.recoverable=true;storeDraft(id,draft);clearTimeout(draft.timer);
 }
 const drain=async id=>{
  while(pending.has(id)&&!pending.get(id).conflict){
   await flush(id);
  }
 };
 // A slow network may outlive this page; the recoverable draft survives it.
 let timeout;
 return Promise.race([Promise.all(ids.map(drain)),new Promise(resolve=>{timeout=setTimeout(resolve,3000);})])
  .finally(()=>clearTimeout(timeout));
}
function insertThinkingObjects(objects,edit=false){
 const active=board();
 if(!canEdit()||!active||active.items.length+objects.length>200){
  status(label('وصلت اللوحة إلى حدّ 200 عنصر.','The board has reached its 200-item limit.'));
  return false;
 }
 const left=Math.max(0,...objects.map(i=>i.x+i.width-10000));
 const top=Math.max(0,...objects.map(i=>i.y+i.height-10000));
 const items=objects.map(values=>({...values,id:next++,x:Math.max(0,Math.round(values.x-left)),y:Math.max(0,Math.round(values.y-top))}));
 if(new Blob([JSON.stringify([...active.items,...items])]).size>470*1024){
  status(label('حجم اللوحة ممتلئ. احذف صورة أو استخدم صورة أصغر.','This board is full. Remove an image or use a smaller one.'));
  return false;
 }
 active.items.push(...items);
 render();
 if(edit&&items.length===1){
  const field=elementFor(items[0].id)?.querySelector('textarea');
  freshEditor=field;field?.focus({preventScroll:true});
 }else selectObjects(items.map(item=>item.id));
 changed(active);
 return true;
}
if(!workflowSpace){
 const mode=get('thinkingMode');mode.hidden=false;
 thinking=mountThinking({canvas,surface,classic:document.querySelector('.toolbar'),label,canEdit,
  boardItems:()=>board()?.items??null,selectedIds,camera,hand:()=>hand,
  setHand:value=>{if(hand!==value)get('hand').click();},
  modeChanged:()=>{stopPlacement();closeToolPanels();},
  insert:insertThinkingObjects,select:ids=>selectObjects(ids),
  erase:id=>{if(board()?.items.some(item=>item.id===id&&!item.locked)){selectObjects([id],false);deleteSelection();}},
  fill:id=>{
   const active=board(),item=active?.items.find(candidate=>candidate.id===id&&candidate.type==='shape'&&!candidate.locked);
   if(!item)return;
   item.filled=!item.filled;elementFor(id)?.toggleAttribute('data-filled',item.filled);
   changed(active);
  },
  dialog:open,status,format:get('pen').parentElement,
  center:()=>({ink:drawingInk||getComputedStyle(canvas).color.match(/\d+/g)?.slice(0,3).map(value=>Number(value).toString(16).padStart(2,'0')).join('').replace(/^/,'#')||'#173a32'}),
 });
}
window.dawamkomFinishBoardEdits=finishBoardEdits;
get('back')?.addEventListener('click',event=>{
 if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
 const saving=finishBoardEdits();
 if(saving){event.preventDefault();void saving.then(()=>location.assign(get('back').href));}
});
window.addEventListener('pagehide',flushOnExit);
window.addEventListener('pageshow',event=>{if(event.persisted){framedBoard=null;frameOnEntry();}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushOnExit();else void refreshBoards();});
window.addEventListener('online',()=>{
 for(const [id,draft] of pending)if(draft.retryable){draft.conflict=draft.retryable=false;void flush(id);}
});
const loadState=get('boardLoadState'),loadMessage=get('boardLoadMessage'),retryLoad=get('retryBoardLoad');
let loadingBoards=false;
async function loadBoards(){
 if(loadingBoards)return;
 loadingBoards=true;
 const newBoard=get('newBoard');
 loadState.hidden=false;retryLoad.hidden=true;
 loadMessage.textContent=label('جارٍ تحميل اللوحات…','Loading boards…');
 newBoard.disabled=true;
 document.querySelectorAll('.toolbar button,.toolbar select,.toolbar input').forEach(control=>control.disabled=true);
 thinking?.refresh();
 try{
  receive(await request());
  restorePaper();
  for(const item of boards){
   try{
     const draft=readDraft(item.id);
     if(!draft||pending.has(item.id)||!['owner','edit'].includes(item.access))continue;
     draft.journal??=crypto.randomUUID();draft.saveId??=crypto.randomUUID();draft.attempted??=[];
     draft.recoverable=true;
     if(acknowledged(item,draft)){
       if(draft.saveId===item.lastSaveId){discardDraft(item.id,draft);continue;}
       draft.version=item.version;draft.attempted=[];
     }
     item.items=draft.items;history.reset(item.id,item.items);
     pending.set(item.id,{...draft,sequence:1});
     void flush(item.id);
   }catch {/* Ignore an unreadable draft. */}
  }
  render();
  newBoard.disabled=false;
  loadState.hidden=true;
 }catch(error){
  loadMessage.textContent=error.httpStatus===401
    ?label('انتهت جلسة الدخول. سجّل دخولك ثم أعد المحاولة.','Your session expired. Sign in and try again.')
    :label('تعذّر تحميل اللوحات.','Could not load boards.');
  retryLoad.hidden=false;
 }finally{loadingBoards=false;}
}
retryLoad.textContent=label('إعادة المحاولة','Retry');
retryLoad.onclick=loadBoards;
window.addEventListener('online',()=>{if(!loadState.hidden)void loadBoards();});
await loadBoards();
