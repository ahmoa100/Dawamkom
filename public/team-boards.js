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
  if(!item)return;
  let draft=pending.get(item.id);
  if(!draft){draft={items:item.items,version:item.version,sequence:0};pending.set(item.id,draft)}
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
  boards.forEach(item=>{if((item.ownerId!==actor.id)!==shared)return;const b=button(item.name,()=>{current=item.id;selected=null;get('status').textContent='';render()});if(item.id===current){b.className='active';b.setAttribute('aria-current','true')}list.append(b)});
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
 selected=item;document.querySelectorAll('.item.selected').forEach(el=>el.classList.remove('selected'));element.classList.add('selected');
 get('font').value=item.font||'Segoe UI';get('ink').value=item.ink||'#173a32';
}
function makeItem(item){
 const ownerBoard=board();
 const el=document.createElement('article');el.className='item '+({table:'tableitem'}[item.type]||item.type);el.dataset.id=item.id;
 el.style.left=item.x+'px';el.style.top=item.y+'px';el.style.color=item.ink||'';el.style.fontFamily=item.font||'';
 if(item.type==='note')el.style.background=item.paper||'#ffedaa';
 if(item.type==='section'){el.style.width=(item.width||270)+'px';el.style.height=(item.height||165)+'px'}
 const grip=button('⠿',()=>pick(item,el));grip.className='handle';grip.setAttribute('aria-label','مقبض التحريك');el.append(grip);
 el.addEventListener('focusin',()=>pick(item,el));el.addEventListener('click',()=>pick(item,el));
 if(item.type==='table'){
  const table=document.createElement('table');(item.cells??=[['البند','المسؤول'],['',''],['','']]).forEach((row,i)=>{const tr=table.insertRow();row.forEach((value,j)=>{const td=tr.insertCell();td.contentEditable='true';td.textContent=value;td.setAttribute('aria-label','خلية '+(i+1)+'، '+(j+1));td.oninput=()=>{item.cells[i][j]=td.textContent.slice(0,500);changed(ownerBoard)}})});el.append(table);
 }else{
  const field=document.createElement(item.type==='section'?'input':'textarea');field.value=item.text||'';field.placeholder=item.type==='section'?'عنوان السكشن':item.type==='comment'?'اكتب تعليقًا':'اكتب ملاحظة';field.setAttribute('aria-label',field.placeholder);field.maxLength=item.type==='section'?120:4000;field.oninput=()=>{item.text=field.value;changed(ownerBoard)};el.append(field);
  let ready=false;
  if(item.type==='section')new ResizeObserver(()=>{if(el.isConnected){if(item.width!==el.offsetWidth||item.height!==el.offsetHeight){item.width=el.offsetWidth;item.height=el.offsetHeight;if(ready)changed(ownerBoard)}ready=true}}).observe(el);
 }
 let start;
 el.onpointerdown=e=>{if(e.button!==0||(!hand&&e.target!==grip))return;e.preventDefault();pick(item,el);start={x:e.clientX,y:e.clientY,left:item.x,top:item.y};el.setPointerCapture(e.pointerId)};
 el.onpointermove=e=>{if(!start)return;const surface=get('surface');item.x=Math.max(0,Math.min(surface.clientWidth-el.offsetWidth,start.left+e.clientX-start.x));item.y=Math.max(0,Math.min(surface.clientHeight-el.offsetHeight,start.top+e.clientY-start.y));el.style.left=item.x+'px';el.style.top=item.y+'px'};
 el.onpointerup=el.onpointercancel=()=>{if(start&&(start.left!==item.x||start.top!==item.y))changed(ownerBoard);start=null};return el;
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
