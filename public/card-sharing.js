import {cardIcons,iconBox} from './employee-experience.js';

const activeLists = new WeakMap();
export function enableCardSharing(root, entries, {L, prepare, fallback}) {
  activeLists.get(root)?.();
  if (!entries.length) return;
  const events = new AbortController(), options = {signal:events.signal};
  const selected = new Map(), toggles = new Map();
  const dock = document.createElement('div'), share = document.createElement('button');
  const state = document.createElement('output');
  dock.className = 'card-share-dock'; dock.hidden = true;
  share.type = 'button';
  share.className = 'card-share-send';
  share.innerHTML = iconBox(cardIcons.share);
  share.title = L('مشاركة','Share');
  state.setAttribute('aria-live','polite');
  dock.append(share,state);root.append(dock);
  let press, held = false, busy = false, generation = 0, prepared;
  function stopPress() {
    clearTimeout(press?.timer); press = null;
  }
  function refresh() {
    generation++;prepared = null;busy = false;state.textContent = '';
    root.classList.toggle('selecting-cards',selected.size>0);
    for (const [entry,button] of toggles) {
      const on = selected.has(entry);
      button.setAttribute('aria-pressed',String(on));entry.row.classList.toggle('share-selected',on);
    }
    dock.hidden = !selected.size; share.disabled = false;
    share.setAttribute('aria-label',share.title+' ('+selected.size+')');
  }
  function warm(entry){
    const slot={controller:new AbortController()};
    selected.set(entry,slot);
    slot.work=Promise.resolve().then(()=>prepare(entry,slot.controller.signal)).then(file=>{slot.file=file;},error=>{slot.error=error;});
    return slot;
  }
  function toggle(entry) {
    if (busy) return;
    if(selected.has(entry)){selected.get(entry).controller.abort();selected.delete(entry);}
    else warm(entry);
    refresh();
  }
  function clear() { stopPress();for(const slot of selected.values())slot.controller.abort();selected.clear();refresh(); }
  root.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&selected.size){event.preventDefault();event.stopPropagation();clear();}
  },options);
  for (const entry of entries) {
    const row = entry.row;
    row.classList.add('shareable-card');
    const button = document.createElement('button');
    button.type = 'button';button.className = 'card-selection-toggle';
    button.setAttribute('aria-label',L('تحديد ','Select ')+entry.name);
    button.setAttribute('aria-pressed','false');
    (row.tagName==='TR'?row.cells[0]:row).append(button);toggles.set(entry,button);
    button.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();toggle(entry);},options);
    row.addEventListener('pointerdown',e=>{
      if (!e.isPrimary || e.button!==0 || e.target.closest('button,a,input,textarea,select,summary,label')) return;
      stopPress();held=false;
      press={id:e.pointerId,x:e.clientX,y:e.clientY,timer:setTimeout(()=>{
        if (!row.isConnected || !row.getClientRects().length) return;
        held=true;toggle(entry);
      },500)};
    },options);
    row.addEventListener('pointermove',e=>{
      if (press?.id===e.pointerId && Math.hypot(press.x-e.clientX,press.y-e.clientY)>9) stopPress();
    },options);
    for(const event of ['pointerup','pointercancel','pointerleave'])row.addEventListener(event,stopPress,options);
    row.addEventListener('contextmenu',e=>{if(!e.target.closest('a,button'))e.preventDefault();},options);
    row.addEventListener('click',e=>{
      if (e.target.closest('button,a,input,select,textarea,summary,label'))return;
      if (held||selected.size) {
        e.preventDefault();e.stopPropagation();
        if(!held)toggle(entry);
        held=false;
      }
    },{...options,capture:true});
  }
  async function deliver(files) {
    const payload={files};
    if (navigator.canShare?.(payload)) {
      await navigator.share(payload);return;
    }
    if (files.length===1 && window.dawamkomNativeWalletFile) {
      const file=files[0];
      const data=await new Promise((resolve,reject)=>{
        const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);
      });
      const result=await window.dawamkomNativeWalletFile({action:'share',name:file.name,mime:file.type,data});
      if(result?.error)throw Error();return;
    }
    await fallback(files,root,L);
  }
  share.onclick=async()=>{
    if(busy||!selected.size)return;
    const revision=generation;busy=true;share.disabled=true;
    try{
      if(!prepared){
        state.textContent=L('تجهيز الملفات…','Preparing files…');
        const slots=[...selected].map(([entry,slot])=>slot.error?warm(entry):slot);
        if(slots.some(slot=>!slot.file))await Promise.all(slots.map(slot=>slot.work));
        if(slots.some(slot=>!slot.file))throw Error('File preparation failed');
        const files=slots.map(slot=>slot.file);
        if(revision!==generation||!root.isConnected||!root.getClientRects().length)return;
        prepared=files;
        if(navigator.canShare?.({files})&&navigator.userActivation?.isActive===false){
          state.textContent=L('جاهزة للمشاركة','Ready to share');return;
        }
      }
      state.textContent='';
      await deliver(prepared);
      if(revision===generation)clear();
    }catch(error){
      if(revision!==generation)return;
      if(error.name==='NotAllowedError'&&prepared)state.textContent=L('اضغط مشاركة لفتح خيارات الإرسال.','Tap Share to open sharing options.');
      else if(error.name!=='AbortError')state.textContent=L('تعذّرت مشاركة الملفات. أعد المحاولة.','Could not share the files. Please retry.');
      else state.textContent='';
    }finally{if(revision===generation){busy=false;share.disabled=false;}}
  };
  root.closest('dialog')?.addEventListener('close',clear,options);
  root.addEventListener('toggle',e=>{if(!e.target.open&&[...selected.keys()].some(entry=>e.target.contains(entry.row)))clear();},{...options,capture:true});
  const cleanup=()=>{
    clear();events.abort();dock.remove();
    for(const [entry,button] of toggles){button.remove();entry.row.classList.remove('shareable-card','share-selected');}
    activeLists.delete(root);
  };
  activeLists.set(root,cleanup);
  return clear;
}

// Draw only the card's rendered boxes and text. The selection outline and other cards stay outside the PNG.
export async function attendanceCardImage({row,name,date}) {
  await document.fonts.ready;
  const bounds=row.getBoundingClientRect();
  if(!bounds.width||!bounds.height)throw Error('Card unavailable');
  const scale=Math.min(3,3000/Math.max(bounds.width,bounds.height));
  const image=document.createElement('canvas');
  image.width=Math.ceil(bounds.width*scale);image.height=Math.ceil(bounds.height*scale);
  const ctx=image.getContext('2d');ctx.scale(scale,scale);
  function draw(element){
    if(element.classList.contains('card-selection-toggle'))return;
    const r=element.getBoundingClientRect(),s=getComputedStyle(element);
    const x=r.left-bounds.left,y=r.top-bounds.top;
    const radius=s.borderTopLeftRadius.includes('%')?Math.min(r.width,r.height)/2:parseFloat(s.borderTopLeftRadius)||0;
    const border=parseFloat(s.borderTopWidth)||0;
    ctx.beginPath();ctx.roundRect(x+border/2,y+border/2,Math.max(0,r.width-border),Math.max(0,r.height-border),radius);
    if(element===row){
      const base=getComputedStyle(document.body).backgroundColor;
      ctx.fillStyle=base;ctx.fill();
    }
    ctx.fillStyle=s.backgroundColor;ctx.fill();
    if(border){ctx.strokeStyle=s.borderTopColor;ctx.lineWidth=border;ctx.stroke();}
    for(const node of element.childNodes){
      if(node.nodeType===Node.ELEMENT_NODE){draw(node);continue;}
      if(node.nodeType!==Node.TEXT_NODE||!node.textContent.trim())continue;
      ctx.font=s.fontWeight+' '+s.fontSize+' '+s.fontFamily;ctx.direction=s.direction;
      ctx.textAlign=s.direction==='rtl'?'right':'left';ctx.textBaseline='middle';ctx.fillStyle=s.color;
      const lines=[];const range=document.createRange();
      for(const token of node.textContent.matchAll(/\S+/gu)){
        range.setStart(node,token.index);range.setEnd(node,token.index+token[0].length);
        const box=range.getBoundingClientRect();if(!box.width)continue;
        let line=lines.at(-1);
        if(!line||Math.abs(box.top-line.top)>2){line={top:box.top,left:box.left,right:box.right,height:box.height,words:[]};lines.push(line);}
        line.left=Math.min(line.left,box.left);line.right=Math.max(line.right,box.right);line.words.push(token[0]);
      }
      for(const line of lines)ctx.fillText(line.words.join(' '),(s.direction==='rtl'?line.right:line.left)-bounds.left,line.top-bounds.top+line.height/2);
    }
  }
  draw(row);
  const blob=await new Promise(resolve=>image.toBlob(resolve,'image/png'));
  if(!blob)throw Error('Image unavailable');
  const safeName=name.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').slice(0,90);
  return new File([blob],safeName+' '+date+' '+row.dataset.staffId.slice(0,8)+'.png',{type:'image/png'});
}

export async function downloadSeparateFiles(files,root,L){
 // Browsers without file sharing offer a separate download for each original file.
 const dialog=document.createElement('dialog');dialog.className='share-downloads';
 const heading=document.createElement('h2');heading.textContent=L('حفظ الملفات','Save files');dialog.append(heading);
 const urls=[];
 for(const file of files){
  const link=document.createElement('a'),url=URL.createObjectURL(file);urls.push(url);
  link.href=url;link.download=file.name;link.textContent=file.name;dialog.append(link);
 }
 const close=document.createElement('button');close.textContent=L('إغلاق','Close');close.onclick=()=>dialog.close();dialog.append(close);
 dialog.onclose=()=>{urls.forEach(url=>URL.revokeObjectURL(url));dialog.remove();};
 root.append(dialog);dialog.showModal();return dialog;
}
