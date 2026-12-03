// A board revision is recorded once per gesture or uninterrupted text edit.
export function boardHistory(limit = 40) {
  const revisions = new Map();
  function reset(id, items) {
    revisions.set(id, { latest: JSON.stringify(items), steps: [], undone: [], edit: null });
  }
  function record(id, items, edit = null) {
    const entry = revisions.get(id);
    if (!entry) return reset(id, items);
    const latest = JSON.stringify(items);
    if (latest === entry.latest) return;
    entry.undone.length = 0;
    if (!edit || edit !== entry.edit) {
      entry.steps.push(entry.latest);
      if (entry.steps.length > limit) entry.steps.shift();
    }
    entry.latest = latest;
    entry.edit = edit;
  }
  function restore(id, from, to) {
    const entry = revisions.get(id);
    if (!entry?.[from].length) return;
    entry[to].push(entry.latest);
    entry.latest = entry[from].pop();
    entry.edit = null;
    return JSON.parse(entry.latest);
  }
  return { reset, record, undo: id => restore(id, 'steps', 'undone'), redo: id => restore(id, 'undone', 'steps'),
    available: id => !!revisions.get(id)?.steps.length,
    canRedo: id => !!revisions.get(id)?.undone.length,
    endEdit(id) { const entry = revisions.get(id); if (entry) entry.edit = null; },
    forget: id => revisions.delete(id) };
}

export function expandGroups(items, ids) {
  const result = new Set(ids);
  const groups = new Set(items.filter(i => result.has(i.id) && i.groupId).map(i => i.groupId));
  for (const i of items) if (i.groupId && groups.has(i.groupId)) result.add(i.id);
  return result;
}

export function stackOrder(items) {
  // Legacy boards painted sections below all other objects in document order.
  const rank = i => i.layer ?? (i.type === 'section' ? -1 : Infinity);
  return [...items].sort((a,b) => rank(a) - rank(b));
}

export function reorder(items, ids, command) {
  const order = stackOrder(items);
  const before = order.map(i => i.id).join(',');
  let result = order;
  if (command === 'front' || command === 'back') {
    const picked = order.filter(i => ids.has(i.id)), rest = order.filter(i => !ids.has(i.id));
    result = command === 'front' ? [...rest,...picked] : [...picked,...rest];
  } else {
    const forward = command === 'forward', step = forward ? -1 : 1;
    for (let n = forward ? order.length - 2 : 1; n >= 0 && n < order.length; n += step) {
      const other = n - step;
      if (ids.has(order[n].id) && !ids.has(order[other].id)) {
        [order[n],order[other]] = [order[other],order[n]];
      }
    }
  }
  if (result.map(i => i.id).join(',') === before) return false;
  result.forEach((item, index) => { item.layer = index; });
  return true;
}

// Fit the occupied board and current view together, even when panning outside the grid.
export function boardOverview(svg, canvas, surface, camera, centerOn) {
  let timer, frame, dismissEvents, boundary, held = false;
  const ns = 'http://www.w3.org/2000/svg';
  function rect(x,y,width,height,attributes) {
    const node = document.createElementNS(ns,'rect');
    for (const [k,v] of Object.entries({x,y,width,height,...attributes})) node.setAttribute(k,v);
    return node;
  }
  function draw() {
    frame = 0;
    const {x,y,scale} = camera();
    const view = {x:-x/scale,y:-y/scale,w:canvas.clientWidth/scale,h:canvas.clientHeight/scale};
    const items = [...surface.querySelectorAll('.item[data-id]')];
    const left = Math.min(0,view.x,...items.map(i=>i.offsetLeft));
    const top = Math.min(0,view.y,...items.map(i=>i.offsetTop));
    const right = Math.max(surface.clientWidth,view.x+view.w,...items.map(i=>i.offsetLeft+i.offsetWidth));
    const bottom = Math.max(surface.clientHeight,view.y+view.h,...items.map(i=>i.offsetTop+i.offsetHeight));
    const factor = Math.min(180/Math.max(1,right-left),100/Math.max(1,bottom-top));
    const ox = (200-(right-left)*factor)/2-left*factor, oy = (120-(bottom-top)*factor)/2-top*factor;
    const tiles = items.sort((a,b)=>Number(a.style.zIndex)-Number(b.style.zIndex)).map(i=>{
      const section = i.classList.contains('section');
      const appearance = section
        ? {fill:i.style.getPropertyValue('--section-paper') || 'none', 'fill-opacity':0.2, stroke:'var(--dots)'}
        : {fill:i.style.getPropertyValue('--note-paper') || i.style.backgroundColor || 'var(--dots)', stroke:'none'};
      return rect(ox+i.offsetLeft*factor,oy+i.offsetTop*factor,Math.max(2,i.offsetWidth*factor),Math.max(2,i.offsetHeight*factor),
        {rx:1,...appearance});
    });
    const viewport = rect(ox+view.x*factor,oy+view.y*factor,view.w*factor,view.h*factor,
      {class:'overview-viewport',rx:2});
    boundary=rect(ox,oy,surface.clientWidth*factor,surface.clientHeight*factor,{rx:2,fill:'var(--control)',stroke:'var(--line)'});
    svg.replaceChildren(boundary,...tiles,viewport);
  }
  svg.addEventListener('click',event=>{
    const bounds=boundary?.getBoundingClientRect();
    if(!bounds?.width||!bounds.height)return;
    event.stopPropagation();
    const fx=event.detail?(event.clientX-bounds.left)/bounds.width:0.5;
    const fy=event.detail?(event.clientY-bounds.top)/bounds.height:0.5;
    centerOn(fx*surface.clientWidth,fy*surface.clientHeight);
    hide();
  });
  svg.addEventListener('keydown',event=>{
    const view=camera();
    const dx=canvas.clientWidth/view.scale, dy=canvas.clientHeight/view.scale;
    const offsets={ArrowLeft:[-dx,0],ArrowRight:[dx,0],ArrowUp:[0,-dy],ArrowDown:[0,dy]};
    if(!offsets[event.key]&&event.key!=='Enter'&&event.key!==' ')return;
    event.preventDefault();event.stopPropagation();
    if(offsets[event.key]){
      const [x,y]=offsets[event.key];
      centerOn(-view.x/view.scale+dx/2+x,-view.y/view.scale+dy/2+y);
      show();
    }else{
      centerOn(surface.clientWidth/2,surface.clientHeight/2);
      hide();
    }
  });
  svg.addEventListener('pointerenter',()=>clearTimeout(timer));
  svg.addEventListener('pointerleave',()=>{if(!svg.parentElement.hidden)show();});
  svg.addEventListener('focus',()=>clearTimeout(timer));
  svg.addEventListener('blur',hide);
  function listenForDismissal() {
    dismissEvents = new AbortController();
    const options = {capture:true, passive:true, signal:dismissEvents.signal};
    // The desktop sidebar and header live outside the board's iframe.
    for (const doc of [document, window.frameElement?.ownerDocument].filter(Boolean)) {
      doc.addEventListener('pointerdown',event=>{if(!svg.contains(event.target))hide();},options);
      doc.addEventListener('keydown',event=>{
        if(!['Tab','Shift','Control','Alt','Meta'].includes(event.key)&&(!svg.contains(event.target)||event.key==='Escape'))hide();
      },options);
      doc.addEventListener('focusin',event=>{if(!svg.contains(event.target))hide();},options);
      doc.addEventListener('contextmenu',hide,options);
      doc.addEventListener('wheel',event => { if (!canvas.contains(event.target)) hide(); },options);
      // Keyboard and assistive activations can dispatch click without pointerdown.
      doc.addEventListener('click',event => { if (event.detail === 0&&!svg.contains(event.target)) hide(); },options);
    }
    window.addEventListener('blur',hide,{signal:dismissEvents.signal});
    window.addEventListener('pagehide',hide,options);
  }
  function show(hold = held) {
    if (!dismissEvents) listenForDismissal();
    held = hold;
    clearTimeout(timer);
    svg.parentElement.hidden = false;
    if (!frame) frame = requestAnimationFrame(draw);
    if (!held&&!svg.matches(':hover,:focus')) timer = setTimeout(hide,1800);
  }
  function hide() {
    dismissEvents?.abort();
    dismissEvents = undefined;
    held = false;
    clearTimeout(timer);
    cancelAnimationFrame(frame); frame = 0;
    svg.parentElement.hidden = true;
  }
  function release() {
    if (held) show(false);
  }
  return {show,hide,release};
}
