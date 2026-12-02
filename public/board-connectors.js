const directions={n:[0,-1],e:[1,0],s:[0,1],w:[-1,0]};
const opposite={n:'s',s:'n',w:'e',e:'w'};
const captions={n:['أعلى','top'],e:['يمين','right'],s:['أسفل','bottom'],w:['يسار','left']};
function anchor(rect,side){
 const [dx,dy]=directions[side];
 return {x:rect.x+rect.width*(1+dx)/2,y:rect.y+rect.height*(1+dy)/2};
}
function route(source,from,target,to,kind){
 const start=anchor(source,from),end=anchor(target,to);
 if(kind==='line'||kind==='arrow')return 'M'+start.x+' '+start.y+' L'+end.x+' '+end.y;
 if(kind==='curve'){
  const bend=Math.max(30,Math.hypot(end.x-start.x,end.y-start.y)/2);
  const control=(p,side)=>(p.x+bend*directions[side][0])+' '+(p.y+bend*directions[side][1]);
  return 'M'+start.x+' '+start.y+' C'+control(start,from)+' '+control(end,to)+' '+end.x+' '+end.y;
 }
 const extend=(p,side)=>({x:p.x+directions[side][0]*18,y:p.y+directions[side][1]*18});
 const a=extend(start,from),b=extend(end,to);
 const xs=[(a.x+b.x)/2,Math.min(a.x,b.x,source.x,target.x)-18,Math.max(a.x,b.x,source.x+source.width,target.x+target.width)+18];
 const ys=[(a.y+b.y)/2,Math.min(a.y,b.y,source.y,target.y)-18,Math.max(a.y,b.y,source.y+source.height,target.y+target.height)+18];
 const candidates=[[{x:a.x,y:b.y}],[{x:b.x,y:a.y}]];
 for(const x of xs)candidates.push([{x,y:a.y},{x,y:b.y}]);
 for(const y of ys)candidates.push([{x:a.x,y},{x:b.x,y}]);
 for(const x of xs)for(const y of ys){
  candidates.push([{x,y:a.y},{x,y},{x:b.x,y}],[{x:a.x,y},{x,y},{x,y:b.y}]);
 }
 // Prefer short elbow paths outside both endpoint boxes, including return paths
 // when the chosen ports face away from one another.
 function cost(points){
  let value=0,previousDirection='';
  for(let i=1;i<points.length;i++){
   const p=points[i-1],q=points[i],dx=q.x-p.x,dy=q.y-p.y;
   if(!dx&&!dy)continue;
   const dir=dx?(dx>0?'e':'w'):(dy>0?'s':'n');
   if(opposite[dir]===previousDirection)value+=100000;
   else if(previousDirection&&dir!==previousDirection)value+=7;
   previousDirection=dir;
   value+=Math.abs(dx)+Math.abs(dy);
   for(const r of [source,target]){
    const crosses=dx ? p.y>r.y&&p.y<r.y+r.height&&Math.max(p.x,q.x)>r.x&&Math.min(p.x,q.x)<r.x+r.width
     : p.x>r.x&&p.x<r.x+r.width&&Math.max(p.y,q.y)>r.y&&Math.min(p.y,q.y)<r.y+r.height;
    if(crosses)value+=100000;
   }
  }
  return value;
 }
 let best,score=Infinity;
 for(const corners of candidates){
  const path=[start,a,...corners,b,end],n=cost(path);
  if(n<score){best=path;score=n;}
 }
 const turns=[];
 for(const point of best){
  const last=turns.at(-1),before=turns.at(-2);
  if(last?.x===point.x&&last.y===point.y)continue;
  if(before&&((before.x===last.x&&last.x===point.x)||(before.y===last.y&&last.y===point.y)))turns.pop();
  turns.push(point);
 }
 let path='M'+start.x+' '+start.y;
 for(let i=1;i<turns.length-1;i++){
  const p=turns[i],prev=turns[i-1],next=turns[i+1];
  const radius=Math.min(9,Math.hypot(p.x-prev.x,p.y-prev.y)/2,Math.hypot(next.x-p.x,next.y-p.y)/2);
  const beforeX=p.x+Math.sign(prev.x-p.x)*radius,beforeY=p.y+Math.sign(prev.y-p.y)*radius;
  const afterX=p.x+Math.sign(next.x-p.x)*radius,afterY=p.y+Math.sign(next.y-p.y)*radius;
  path+=' L'+beforeX+' '+beforeY+' Q'+p.x+' '+p.y+' '+afterX+' '+afterY;
 }
 return path+' L'+end.x+' '+end.y;
}
function svg(tag,attributes={}){
 const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
 for(const [name,value] of Object.entries(attributes))el.setAttribute(name,value);
 return el;
}

export function boardConnectors({surface,canvas,board,canEdit,elementFor,camera,grid,boundedSnap,changed,add,label,toolKind,finishTool}){
 const layer=svg('svg',{class:'board-links',width:1,height:1});
 const defs=svg('defs');
 for(const [id,color] of [['board-tip','var(--fg)'],['board-tip-active','var(--focus)']]){
  const marker=svg('marker',{id,viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:7,markerHeight:7,orient:'auto'});
  marker.append(svg('path',{d:'M1 1 L9 5 L1 9',fill:'none',stroke:color,'stroke-width':1.6}));
  defs.append(marker);
 }
 const drawing=svg('g');
 layer.append(defs,drawing);
 const ghost=document.createElement('div');
 ghost.className='link-ghost';
 let frame=0,gesture=null,chosen=null,highlight=null;
 function rectangle(id){
  const el=elementFor(id);
  return el&&{x:el.offsetLeft,y:el.offsetTop,width:el.offsetWidth,height:el.offsetHeight};
 }
 function clearHighlight(){
  highlight?.removeAttribute('data-link-side');highlight=null;
 }
 function paint(){
  cancelAnimationFrame(frame);frame=0;
  if(layer.parentNode!==surface)surface.prepend(layer);
  const items=board()?.items??[],paths=document.createDocumentFragment();
  const boxes=new Map();
  function box(id){
   if(!boxes.has(id))boxes.set(id,rectangle(id));
   return boxes.get(id);
  }
  function line(start,from,end,to,owner,link,preview=false){
   if(!start||!end)return;
   const active=preview||chosen?.link===link;
   const kind=link?.kind??(preview?gesture?.kind:undefined);
   const d=route(start,from,end,to,kind);
   const path=svg('path',{class:'board-wire'+(active?' active':''),d,'marker-end':kind==='line'?'none':'url(#board-tip'+(active?'-active':'')+')'});
   paths.append(path);
   if(preview||!canEdit()||owner?.locked||items.find(i=>i.id===link?.target)?.locked)return;
   const hit=svg('path',{d,class:'wire-hit',tabindex:0,role:'button','aria-label':label('تحديد السهم','Select connector')});
   const select=()=>{chosen={owner,link};canvas.focus({preventScroll:true});paint();};
   hit.onclick=select;
   hit.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select();}};
   paths.append(hit);
   if(!active)return;
   for(const [which,r,side] of [['from',start,from],['to',end,to]]){
    const p=anchor(r,side),handle=svg('circle',{class:'wire-end',cx:p.x,cy:p.y,r:6});
    handle.onpointerdown=e=>begin(e,which==='to'?owner.id:link.target,which==='to'?from:to,{owner,link,which});
    paths.append(handle);
   }
  }
  for(const item of items)for(const link of item.links??[]){
   if(gesture?.edit?.link!==link)line(box(item.id),link.from,box(link.target),link.to,item,link);
  }
  if(gesture?.preview){
   const g=gesture,p=g.preview;
   if(g.edit?.which==='from')line(p.rect,p.side,box(g.id),g.side,null,null,true);
   else line(box(g.id),g.side,p.rect,p.side,null,null,true);
  }
  drawing.replaceChildren(paths);
 }
 function invalidate(){if(!frame)frame=requestAnimationFrame(paint);}
 function deselect(){if(chosen){chosen=null;invalidate();}}
 function cancel(){
  if(!gesture)return;
  const pointer=gesture.pointer;
  gesture=null;clearHighlight();ghost.remove();surface.classList.remove('linking');
  if(pointer!=null&&canvas.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer);
  invalidate();
 }
 function reset(){cancel();chosen=null;}
 function room(owner){return (owner.links?.length??0)<100;}
 function noteSize(){
  // The preview uses the same CSS and rounding as toolbar insertion.
  const sample=document.createElement('article');
  sample.className='item note';sample.style.visibility='hidden';surface.append(sample);
  const size={width:Math.ceil(sample.offsetWidth/grid)*grid,height:Math.ceil(sample.offsetHeight/grid)*grid};
  sample.remove();return size;
 }
 function point(e){
  const bounds=surface.getBoundingClientRect(),scale=camera().scale;
  return {x:(e.clientX-bounds.left)/scale,y:(e.clientY-bounds.top)/scale};
 }
 function update(e){
  const g=gesture;
  if(!g||(g.pointer!==null&&g.pointer!==e.pointerId))return;
  if(!g.moved&&Math.hypot(e.clientX-g.x,e.clientY-g.y)<4)return;
  g.moved=true;
  const cursor=point(e);
  const hit=document.elementFromPoint(e.clientX,e.clientY);
  const target=hit?.closest('.item[data-id]');
  const id=Number(target?.dataset.id),port=hit?.closest('[data-port]')?.dataset.port;
  clearHighlight();ghost.remove();g.preview=null;
  if(!canvas.contains(hit)||id===g.id){invalidate();return;}
  if(target){
   if(board().items.find(i=>i.id===id)?.locked){invalidate();return;}
   const rect=rectangle(id);
   const distance=side=>{const p=anchor(rect,side);return Math.hypot(p.x-cursor.x,p.y-cursor.y);};
   const side=port??Object.keys(directions).reduce((a,b)=>distance(a)<distance(b)?a:b);
   highlight=target;target.dataset.linkSide=side;
   g.preview={id,side,rect};
  }else if(g.tool){
   g.preview={rect:{...cursor,width:0,height:0},side:opposite[g.side]};
  }else if(!g.edit){
   const side=opposite[g.side],size=g.size;
   const corner=anchor({x:0,y:0,...size},side);
   const rect={...size,x:boundedSnap(cursor.x-corner.x,0,surface.clientWidth-size.width),
    y:boundedSnap(cursor.y-corner.y,0,surface.clientHeight-size.height)};
   g.preview={rect,side};
   Object.assign(ghost.style,{left:rect.x+'px',top:rect.y+'px',width:size.width+'px',height:size.height+'px',backgroundColor:g.color});
   surface.append(ghost);
  }
  invalidate();
 }
 function begin(e,id,side,edit,kind){
  if(!canEdit()||!e.isPrimary||e.button!==0)return;
  e.stopPropagation();e.preventDefault();cancel();
  const source=board().items.find(item=>item.id===id);
  if(!source||source.locked||(!edit&&!room(source)))return;
  gesture={pointer:e.pointerId,id,side,edit,tool:Boolean(kind)&&!edit,kind:kind??edit?.link.kind,x:e.clientX,y:e.clientY,color:source.paper||'#ffedaa',size:kind||edit?null:noteSize()};
  canvas.setPointerCapture(e.pointerId);surface.classList.add('linking');
 }
 function commit(g,p){
  const active=board(),source=active.items.find(item=>item.id===g.id);
  if(!source||!canEdit()||!p||(g.tool&&!p.id))return;
  if(!p.id&&active.items.length>=200)return;
  const target=p.id?active.items.find(item=>item.id===p.id):add('note',g.color,p.rect);
  if(!target)return;
  if(g.edit){
   const {owner,link,which}=g.edit;
   if(which==='to'){link.target=target.id;link.to=p.side;}
   else{
    if(owner!==target){
     if(!room(target))return;
     owner.links=owner.links.filter(value=>value!==link);(target.links??=[]).push(link);
    }
    link.from=p.side;chosen={owner:target,link};
   }
  }else (source.links??=[]).push({from:g.side,target:target.id,to:p.side,...(g.kind?{kind:g.kind}:{})});
  changed(active);invalidate();
 }
 function adjacent(id,side){
  const rect=rectangle(id),size=noteSize(),a=anchor(rect,side),b=anchor({x:0,y:0,...size},opposite[side]);
  return {side:opposite[side],rect:{x:a.x-b.x+directions[side][0]*grid*3,y:a.y-b.y+directions[side][1]*grid*3}};
 }
 canvas.addEventListener('pointermove',update);
 canvas.addEventListener('pointerup',e=>{
  if(gesture?.pointer!==e.pointerId)return;
  update(e);
  const g=gesture;
  if(g.tool&&!g.moved){
   g.pointer=null;
   if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
   return;
  }
  const p=g.moved?g.preview:!g.edit&&adjacent(g.id,g.side);
  cancel();
  if(g.tool&&!p?.id)return;
  commit(g,p);
  if(g.tool)finishTool();
 });
 for(const name of ['pointercancel','lostpointercapture'])canvas.addEventListener(name,e=>{
  if(e.target===canvas&&gesture?.pointer===e.pointerId)cancel();
 });
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){cancel();deselect();}
  if(!chosen||!canEdit()||!['Backspace','Delete'].includes(e.key)||e.target.closest?.('input,textarea,[contenteditable]'))return;
  e.preventDefault();e.stopImmediatePropagation();
  chosen.owner.links=chosen.owner.links.filter(link=>link!==chosen.link);
  chosen=null;changed(board());invalidate();
 },true);
 function tapPort(id,side,kind){
  const source=board()?.items.find(item=>item.id===id);
  if(!source||source.locked||!canEdit())return;
  if(gesture?.tool&&gesture.pointer===null){
   if(id===gesture.id)return;
   const g=gesture;
   cancel();commit(g,{id,side});finishTool();
  }else if(room(source)){
   cancel();gesture={id,side,kind,tool:true,pointer:null,moved:true};
   surface.classList.add('linking');
  }
 }
 function attach(el,item){
  for(const [side,[ar,en]] of Object.entries(captions)){
   const port=document.createElement('button');
   port.type='button';port.className='link-port';port.dataset.port=side;port.textContent='+';
   port.setAttribute('aria-label',label('ربط من '+ar,'Connect from '+en));
   port.onpointerdown=e=>begin(e,item.id,side,null);
   port.onclick=e=>{
    e.stopPropagation();
    if(e.detail!==0)return;
    const kind=toolKind();
    if(kind)tapPort(item.id,side,kind);
    else if(canEdit()&&room(item))commit({id:item.id,side,color:item.paper||'#ffedaa'},adjacent(item.id,side));
   };
   el.append(port);
  }
 }
 canvas.tabIndex=-1;
 function startFromItem(event,el,kind){
  const id=Number(el.dataset.id),r=el.getBoundingClientRect();
  const distances={w:event.clientX-r.left,e:r.right-event.clientX,n:event.clientY-r.top,s:r.bottom-event.clientY};
  const side=event.target.closest('[data-port]')?.dataset.port??Object.keys(distances).sort((a,b)=>distances[a]-distances[b])[0];
  if(gesture?.tool&&gesture.pointer===null)tapPort(id,side,kind);
  else begin(event,id,side,null,kind);
 }
 return {attach,paint,cancel,reset,deselect,invalidate,startFromItem};
}
