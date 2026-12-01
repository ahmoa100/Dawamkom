const get=id=>document.getElementById(id);
const prefix=location.pathname.replace(/\/team-boards\/?$/,'');
const endpoint=prefix+'/api/team-boards';
let boards=[],people=[],actor,current=null,next=1,selected,hand=false,save;
const pending=new Map();
const button=(text,fn)=>Object.assign(document.createElement('button'),{type:'button',textContent:text,onclick:fn});
const board=()=>boards.find(item=>item.id===current);
const status=text=>get('status').textContent=text;
async function request(values){
  const response=await fetch(endpoint,values?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)}:{cache:'no-store'});
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'تعذّر الاتصال. حاول مجددًا.');
  return result;
}
function receive(result,savedId){
  const savedItems=boards.find(item=>item.id===savedId)?.items;
  actor=result.actor;
  people=result.people;
  boards=result.boards.map(item=>{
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
 for(const [label,shared] of [['لوحاتي',false],['لوحات مشاركة معي',true]]){
  const title=document.createElement('h3');title.textContent=label;list.append(title);
  boards.forEach(item=>{if((item.ownerId!==actor.id)!==shared)return;const b=button(item.name,()=>{current=item.id;selected=null;clearSelection();get('status').textContent='';render()});if(item.id===current){b.className='active';b.setAttribute('aria-current','true')}list.append(b)});
 }
}
function render(){
 renderBoards();
 const currentBoard=board();
 get('title').textContent=currentBoard?.name??'ما عندك لوحة بعد';
 get('meta').textContent=currentBoard?.invitedBy?'منشن من '+currentBoard.invitedBy.name:
   currentBoard?currentBoard.members.length+' مشاركين':'أنشئ لوحة لبدء العمل';
 const invite=button('@ منشن زميل',openInvite);invite.className='primary';
 const participants=currentBoard?[...currentBoard.members,...(currentBoard.ownerId!==actor.id&&currentBoard.owner?[currentBoard.owner]:[])]:[];
 get('people').replaceChildren(...participants.map(person=>{
   const b=button(person.name.split(' ').map(word=>word[0]).slice(0,2).join(''),()=>status(person.name+' · مشارك في اللوحة'));
   b.className='avatar';b.title=person.name;b.setAttribute('aria-label',person.name);return b;
 }));
 if(currentBoard?.ownerId===actor.id)get('people').append(invite);
 document.querySelectorAll('.toolbar button,.toolbar select,.toolbar input').forEach(control=>control.disabled=!currentBoard);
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
 const resize=(dx,dy,initial)=>{
  const children=ownerBoard.items.filter(note=>note.sectionId===item.id);
  const leftLimit=children.reduce((edge,note)=>Math.min(edge,note.x-8),Infinity);
  const bottom=children.reduce((edge,note)=>Math.max(edge,note.y+(elementFor(note.id)?.offsetHeight??0)+8),item.y);
  const right=initial.left+initial.width;
  item.x=clamp(initial.left+dx,Math.max(0,right-3000),Math.min(leftLimit,right-(item.type==='section'?150:115)));
  item.width=right-item.x;
  item.height=clamp(initial.height+dy,Math.max(item.type==='section'?100:92,bottom-item.y),3000);
  place(el,item);
  if(item.type==='note'&&item.sectionId){
   const parent=ownerBoard.items.find(candidate=>candidate.id===item.sectionId);
   const frame=parent&&elementFor(parent.id);
   if(frame){
    item.x=Math.max(item.x,parent.x+8);
    item.width=right-item.x;
    item.height=Math.min(item.height,parent.y+frame.offsetHeight-item.y-8);
    place(el,item);
   }
  }
 };
 const dimensions=()=>({left:item.x,top:item.y,width:el.offsetWidth,height:el.offsetHeight});
 el.onpointerdown=event=>{
  if(event.button!==0||!event.isPrimary)return;
  const resizing=Boolean(event.target.closest('.resize-item'));
  start={...dimensions(),pointer:event.pointerId,x:event.clientX,y:event.clientY,resizing,
   children:ownerBoard.items.filter(note=>note.sectionId===item.id).map(note=>({note,x:note.x,y:note.y}))};
  if(resizing){event.preventDefault();event.target.focus();el.setPointerCapture(event.pointerId);}
  else event.target.setPointerCapture(event.pointerId);
 };
 el.onpointermove=event=>{
  if(!start||event.pointerId!==start.pointer)return;
  const dx=event.clientX-start.x,dy=event.clientY-start.y;
  if(!start.moving&&Math.hypot(dx,dy)<5)return;
  if(!start.moving){
   start.moving=true;
   el.setPointerCapture(event.pointerId);
   if(!start.resizing){
    el.classList.add('is-dragging');
    if(el.contains(document.activeElement))document.activeElement.blur();
   }
   getSelection()?.removeAllRanges();
   pick(item,el);
  }
  event.preventDefault();
  if(start.resizing){resize(dx,dy,start);return;}
  const surface=get('surface');
  item.x=clamp(start.left+dx,0,Math.max(0,surface.clientWidth-el.offsetWidth));
  item.y=clamp(start.top+dy,0,Math.max(0,surface.clientHeight-el.offsetHeight));
  for(const {note,x,y} of start.children){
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
   if(!start.resizing&&item.type==='note')placeNoteInSection(item,el,ownerBoard.items);
   changed(ownerBoard);
  }
  start=null;
 };
 if(item.type==='note'||item.type==='section'){
  const handle=button('',()=>pick(item,el));handle.className='resize-item';
  handle.setAttribute('aria-label',label('تغيير الحجم','Resize'));
  handle.onkeydown=event=>{
   const delta={ArrowLeft:[-8,0],ArrowRight:[8,0],ArrowUp:[0,-8],ArrowDown:[0,8]}[event.key];
   if(!delta)return;
   event.preventDefault();resize(...delta,dimensions());changed(ownerBoard);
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
  const table=document.createElement('table');(item.cells??=[['البند','المسؤول'],['',''],['','']]).forEach((row,i)=>{const tr=table.insertRow();row.forEach((value,j)=>{const td=tr.insertCell();td.contentEditable='true';td.textContent=value;td.setAttribute('aria-label','خلية '+(i+1)+'، '+(j+1));td.oninput=()=>{item.cells[i][j]=td.textContent.slice(0,500);changed(ownerBoard)}})});el.append(table);
 }else{
  const field=document.createElement(item.type==='section'?'input':'textarea');
  field.value=item.text||'';
  field.placeholder=item.type==='section'?label('عنوان القسم','Section title'):item.type==='comment'?'اكتب تعليقًا':'اكتب ملاحظة';
  field.setAttribute('aria-label',field.placeholder);field.maxLength=item.type==='section'?120:4000;
  field.oninput=()=>{item.text=field.value;changed(ownerBoard)};el.append(field);
 }
 attachBoardGesture(el,item,ownerBoard);
 return el;
}


function add(type,paper){const offset=(board().items.length%5)*27;const item={id:next++,type,x:360+offset,y:110+offset,text:''};if(paper)item.paper=paper;if(type==='section'){item.x=220;item.y=150}board().items.push(item);changed(board());render();const el=get('surface').querySelector('[data-id="'+item.id+'"]');pick(item,el);el.querySelector('input,textarea,[contenteditable]')?.focus()}
function open(title,label,fields,fn){get('dialogTitle').textContent=title;get('submit').textContent=label;get('fields').replaceChildren(...fields);save=fn;get('editor').showModal();fields[0]?.focus()}
function openInvite(){
 const currentBoard=board();
 const select=document.createElement('select');select.setAttribute('aria-label','عضو الفريق');select.required=true;
 select.add(new Option('اختر عضوًا من الفريق',''));
 people.filter(person=>person.id!==actor.id&&!currentBoard.members.some(item=>item.id===person.id))
   .forEach(person=>select.add(new Option(person.name,person.id)));
 open('منشن زميل','دعوة للمشاركة',[select],async()=>{
   receive(await request({operation:'invite',id:currentBoard.id,memberId:select.value}));
   status('تمت مشاركة اللوحة مع '+select.selectedOptions[0].textContent+'.');
 });
}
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
const removeSelection=get('deleteSelection');
function showSelection(){
 for(const element of surface.querySelectorAll('.item')){
  element.classList.toggle('group-selected',selection.has(Number(element.dataset.id)));
 }
 removeSelection.hidden=!selection.size;
}
function clearSelection(){selection.clear();showSelection();}
let marquee;
surface.addEventListener('pointerdown',event=>{
 if(event.target!==surface||event.button!==0||!board())return;
 event.preventDefault();
 clearSelection();
 selected=null;
 surface.querySelector('.item.selected')?.classList.remove('selected');
 const bounds=surface.getBoundingClientRect();
 const box=document.createElement('div');
 box.className='selection-box';
 surface.append(box);
 marquee={box,pointer:event.pointerId,x:event.clientX-bounds.left,y:event.clientY-bounds.top};
 surface.setPointerCapture(event.pointerId);
});
surface.addEventListener('pointermove',event=>{
 if(marquee?.pointer!==event.pointerId)return;
 const bounds=surface.getBoundingClientRect();
 const x=event.clientX-bounds.left,y=event.clientY-bounds.top;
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
for(const event of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(event,()=>{
 if(!marquee)return;
 marquee.box.remove();marquee=null;
 if(event==='pointercancel')clearSelection();
});
function deleteSelection(){
 const active=board();
 if(!active||!selection.size)return;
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
 if(!selection.size||event.target.closest?.('input,textarea,[contenteditable],dialog'))return;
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
if(window.top!==window)document.documentElement.classList.add('embedded-board');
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
