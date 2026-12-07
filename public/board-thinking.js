import { boardSketchTypes, diagramSource, guessBoardShape, insideLasso, sketchFromPoints, validBoardEmbed } from './board-sketch.js';
import { shapeIcon } from './board-shapes.js';

const svgNamespace = 'http://www.w3.org/2000/svg';
function svgNode(name, attrs = {}) {
  const node = document.createElementNS(svgNamespace, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}
const drawingTypes = ['rectangle', 'diamond', 'circle', 'line', 'arrow', 'stroke', 'frame', 'shape-from-draw', 'lasso', 'laser'];
const directTools = [
  ['hand', '✋', 'تحريك اللوحة', 'Pan'],
  ['select', '↖', 'تحديد', 'Select'],
  ['rectangle', '□', 'مستطيل', 'Rectangle'],
  ['diamond', '◇', 'معيّن', 'Diamond'],
  ['circle', '○', 'دائرة', 'Ellipse'],
  ['arrow', '→', 'سهم', 'Arrow'],
  ['line', '╱', 'خط', 'Line'],
  ['stroke', '✎', 'رسم حر', 'Free draw'],
  ['text', 'T', 'نص', 'Text'],
  ['note', '▤', 'ملاحظة', 'Sticky note'],
  ['eraser', '⌫', 'ممحاة', 'Eraser'],
];
const toolIcons = {
  lock:'M7 10V7a5 5 0 0 1 10 0v3M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2m6 5v2',
  hand:'M9 13V5a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v6a7 7 0 0 1-7 7h-1a6 6 0 0 1-4.7-2.3l-3.7-4.6A1.8 1.8 0 0 1 7 11.6l2 1.4z',
  select:'m4 3 15 9-7 1.3-3.4 6.2L4 3zm8 10 5 7',
  rectangle:'M4 5h16v14H4z',diamond:'m12 3 9 9-9 9-9-9z',circle:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  arrow:'M3 12h17m-6-6 6 6-6 6',line:'M4 20 20 4',stroke:'M3 19C7 19 5 5 10 5s3 11 8 10l3-3',
  text:'M4 6V4h16v2m-8-2v16m-3 0h6',note:'M7 3h12a2 2 0 0 1 2 2v10l-6 6H5a2 2 0 0 1-2-2V7l4-4zM15 21v-6h6M8 9h8m-8 4h4',
  eraser:'m3 13 10-10 8 8-9 9H9zm4-4 9 9m-4 2h9',
};
const shortcuts = {
  hand:'H', select:'V', rectangle:'R', diamond:'D', circle:'O', arrow:'A', line:'L',
  stroke:'P', text:'T', note:'N', eraser:'E', image:'9', frame:'F',
  'shape-from-draw':'Shift+X', laser:'K', fill:'B',
};
function markShortcut(control, tool) {
  const shortcut=shortcuts[tool];
  if(!shortcut)return;
  const key=document.createElement('kbd');
  key.setAttribute('aria-hidden','true');key.textContent=shortcut;control.append(key);
  control.setAttribute('aria-keyshortcuts',shortcut);
  control.title+=' ('+shortcut+')';
}
function paintToolIcon(button,tool) {
  const svg=svgNode('svg',{viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.65',
    'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'});
  svg.append(svgNode('path',{d:toolIcons[tool]}));button.replaceChildren(svg);
}
const extras = [
  ['image', 'إدراج صورة', 'Insert image'], ['frame', 'إطار', 'Frame'],
  ['embed', 'تضمين صفحة ويب', 'Web embed'], ['shape-from-draw', 'الرسم إلى شكل', 'Draw to shape'],
  ['laser', 'مؤشر ليزر', 'Laser pointer'], ['fill', 'تعبئة الشكل', 'Fill shape'],
  ['lasso', 'تحديد حر', 'Lasso selection'], ['text-diagram', 'النص إلى مخطط', 'Text to diagram'],
  ['mermaid', 'استيراد مخطط Mermaid', 'Import Mermaid flowchart'], ['export', 'تصدير الرسم إلى HTML', 'Export wireframe to HTML'],
];

export function boardPath(item) {
  const width=Math.max(12,...item.points.map(([x])=>x+4));
  const height=Math.max(12,...item.points.map(([,y])=>y+4));
  const bounds = svgNode('svg', { viewBox: '0 0 '+width+' '+height, preserveAspectRatio: 'none',
    'aria-hidden': 'true', class: 'board-sketch-path' });
  const line = svgNode('polyline', { points: item.points.map(point => point.join(',')).join(' '),
    fill:'none', stroke:'currentColor', 'stroke-width':2.25, 'stroke-linecap':'round', 'stroke-linejoin':'round',
    'vector-effect':'non-scaling-stroke' });
  bounds.append(line);
  if (item.type === 'arrow') {
    const [[ax,ay],[bx,by]] = item.points;
    const angle = Math.atan2(by-ay,bx-ax), size = Math.min(11,Math.hypot(bx-ax,by-ay)/2);
    const tips = [angle-.5,angle+.5].map(value => [bx-size*Math.cos(value),by-size*Math.sin(value)]);
    bounds.append(svgNode('polyline',{points:[tips[0],[bx,by],tips[1]].map(p=>p.join(',')).join(' '),
      fill:'none',stroke:'currentColor','stroke-width':2.25,'stroke-linecap':'round','stroke-linejoin':'round',
      'vector-effect':'non-scaling-stroke'}));
  }
  return bounds;
}

export function appendBoardMedia(element, item, label) {
  if (!boardSketchTypes.includes(item.type) || item.type === 'text') return false;
  if (item.type === 'image') {
    const image=document.createElement('img');image.src=item.image;image.alt=item.text||label('صورة على اللوحة','Board image');
    image.draggable=false;element.append(image);
  } else if (item.type === 'embed') {
    if(!validBoardEmbed(item.url))return true;
    const link=document.createElement('button');link.type='button';link.className='board-embed-open';
    let host;
    try { host = new URL(item.url).hostname; } catch { return true; }
    link.textContent=label('عرض الصفحة','Show page')+' · '+host;
    link.onclick=()=>{
      if (element.querySelector('iframe')) return;
      const frame=document.createElement('iframe');
      frame.title=host;frame.referrerPolicy='no-referrer';frame.setAttribute('sandbox','allow-scripts');
      frame.src=item.url;element.prepend(frame);link.hidden=true;
    };
    const outside=document.createElement('a');outside.href=item.url;outside.target='_blank';outside.rel='noopener noreferrer';
    outside.textContent=label('فتح في تبويب','Open tab');element.append(link,outside);
  } else element.append(boardPath(item));
  return true;
}

const pointInCanvas = (surface, scale, event) => {
  const rect=surface.getBoundingClientRect();
  return [Math.max(0,Math.min(10000,(event.clientX-rect.left)/scale)), Math.max(0,Math.min(10000,(event.clientY-rect.top)/scale))];
};
const boxFor = ([x,y],[toX,toY])=>({ x:Math.min(x,toX),y:Math.min(y,toY),
  width:Math.min(3000,Math.max(30,Math.abs(toX-x))),height:Math.min(3000,Math.max(30,Math.abs(toY-y))) });
const makeButton = (text,name,activate)=>{
  const button=document.createElement('button');
  button.type='button';button.textContent=text;button.title=name;button.setAttribute('aria-label',name);button.onclick=activate;
  return button;
};
function downloadWireframe(items, label) {
  const frame=document.implementation.createHTMLDocument(label('رسم اللوحة','Board wireframe'));
  frame.documentElement.lang=document.documentElement.lang;
  frame.documentElement.dir=document.documentElement.dir;
  const css=frame.createElement('style');
  css.textContent='body{margin:16px;font:15px system-ui;color:#17343b}main{position:relative;direction:ltr}div{position:absolute;box-sizing:border-box;white-space:pre-wrap;overflow:hidden}svg,img{width:100%;height:100%}img{object-fit:contain}';
  frame.head.append(css);
  const main=frame.body.appendChild(frame.createElement('main'));
  const originX=Math.min(0,...items.map(item=>item.x)),originY=Math.min(0,...items.map(item=>item.y));
  for (const item of items) {
    const div=main.appendChild(frame.createElement('div'));
    Object.assign(div.style,{left:item.x-originX+'px',top:item.y-originY+'px',width:(item.width??170)+'px',
      height:(item.height??108)+'px',color:item.ink??'',backgroundColor:item.paper??'',fontFamily:item.font??'',
      fontSize:item.fontSize?item.fontSize+'px':'',direction:'auto'});
    if(item.centerText)Object.assign(div.style,{display:'grid',placeItems:'center',textAlign:'center'});
    div.dir='auto';
    if (item.type==='shape') {
      const glyph=shapeIcon(item.shape); if(item.filled)glyph.setAttribute('fill','currentColor');div.append(glyph);
    } else if (['line','arrow','stroke'].includes(item.type)) div.append(boardPath(item));
    else if (item.type==='image') { const image=frame.createElement('img'); image.src=item.image;image.alt=item.text??'';div.append(image); }
    else if (item.type==='embed'&&validBoardEmbed(item.url)) { const link=frame.createElement('a'); link.href=item.url;link.textContent=item.url;div.append(link); }
    else {
      if(item.type==='section')div.style.border='1px dashed currentColor';
      div.textContent=item.cells?item.cells.map(row=>row.join(' | ')).join('\n'):item.text??'';
    }
  }
  const url=URL.createObjectURL(new Blob(['<!doctype html>'+frame.documentElement.outerHTML],{type:'text/html'}));
  const link=document.createElement('a');link.href=url;link.download='dawamkom-wireframe.html';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}

export function mountThinking({ canvas, surface, classic, label, canEdit, boardItems, selectedIds, camera, hand,
  setHand, modeChanged, insert, select, erase, fill, locked, dialog, status, format, center }) {
  let active=false,tool='select',gesture=null,initialHand=false,keepTool=false,openPanel=false,spacePan=false;
  const toolbar=document.getElementById('thinkingTools'),switcher=document.getElementById('thinkingMode');
  const tools=document.getElementById('thinkingPrimary'),extraPanel=document.getElementById('thinkingMore');
  const formatAnchor=document.createComment('text format position');
  format.before(formatAnchor);
  const controls=new Map();
  const placeholder=()=> pointInCanvas(surface,camera().scale,{clientX:canvas.getBoundingClientRect().left+canvas.clientWidth/2,
    clientY:canvas.getBoundingClientRect().top+canvas.clientHeight/2});
  const editor=()=>document.activeElement?.matches('input, textarea, select, [contenteditable]:not([contenteditable=false])');
  const showMore=show=>{openPanel=show;extraPanel.hidden=!show;more.setAttribute('aria-expanded',String(show));};
  const cancel=()=>{gesture?.preview.remove();gesture=null;};
  function choose(next, focusCanvas = true) {
    cancel();showMore(false);tool=next;
    spacePan=false;setHand(next==='hand');
    canvas.dataset.thinkingTool=next;
    for (const [name,control] of controls) control.setAttribute('aria-pressed',String(name===next));
    if(focusCanvas)canvas.focus({preventScroll:true});
  }
  function describeMode() {
    const name=active?label('العودة إلى أدوات اللوحة','Return to board tools'):label('أدوات التفكير','Thinking tools');
    switcher.setAttribute('aria-label',name);
    switcher.title=name;
  }
  function switchMode() {
    cancel();showMore(false);
    spacePan=false;active=!active;
    canvas.toggleAttribute('data-thinking',active);classic.hidden=active;toolbar.hidden=!active;
    describeMode();
    switcher.setAttribute('aria-expanded',String(active));
    if (active) {
      initialHand=hand();modeChanged(true);tools.append(format);choose('select');
    } else {
      setHand(initialHand);modeChanged(false);formatAnchor.after(format);
      delete canvas.dataset.thinkingTool;
    }
    switcher.focus({preventScroll:true});
  }
  describeMode();
  switcher.onclick=switchMode;
  const lock=makeButton('🔒',label('ثبّت الأداة','Keep tool active'),()=>{
    keepTool=!keepTool;lock.setAttribute('aria-pressed',String(keepTool));
  });
  lock.setAttribute('aria-pressed','false');paintToolIcon(lock,'lock');tools.append(lock);
  for (const [name,glyph,ar,en] of directTools) {
    const control=makeButton(glyph,label(ar,en),()=>choose(name));
    paintToolIcon(control,name);markShortcut(control,name);controls.set(name,control);tools.append(control);
  }
  const more=makeButton('⋯',label('المزيد من أدوات التفكير','More thinking tools'),()=>showMore(!openPanel));
  more.setAttribute('aria-controls',extraPanel.id);more.setAttribute('aria-expanded','false');tools.append(more);
  const upload=document.createElement('input');
  upload.type='file';upload.accept='image/png,image/jpeg,image/webp';upload.hidden=true;toolbar.append(upload);
  function addAtCenter(values) {
    const [x,y]=placeholder();
    return insert([{...values,x,y}]);
  }
  upload.onchange=async()=>{
    const file=upload.files?.[0];upload.value='';
    if(!file||!active||!canEdit())return;
    try {
      if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>10_000_000)throw Error();
      const bitmap=await createImageBitmap(file);
      const ratio=Math.min(1,720/Math.max(bitmap.width,bitmap.height));
      const imageCanvas=document.createElement('canvas');
      imageCanvas.width=Math.max(1,Math.round(bitmap.width*ratio));imageCanvas.height=Math.max(1,Math.round(bitmap.height*ratio));
      imageCanvas.getContext('2d').drawImage(bitmap,0,0,imageCanvas.width,imageCanvas.height);bitmap.close();
      let image=imageCanvas.toDataURL('image/webp',.78);
      if(image.length>200000)image=imageCanvas.toDataURL('image/jpeg',.55);
      if(image.length>200000)throw Error();
      const width=Math.max(48,Math.min(280,imageCanvas.width));
      if(active&&canEdit())addAtCenter({type:'image',image,width,height:Math.max(36,width*imageCanvas.height/imageCanvas.width),text:''});
    } catch { status(label('تعذّر إدراج الصورة. اختر PNG أو JPEG أو WebP أصغر.','Could not insert this image. Choose a smaller PNG, JPEG, or WebP.')); }
  };
  function importDiagram(mermaid) {
    const field=document.createElement('textarea');field.required=true;field.maxLength=4500;field.rows=8;field.dir='auto';
    field.placeholder=mermaid?'flowchart LR\n  A[Start] --> B[Review]':label('فكرة أولى → مراجعة → تنفيذ','First idea → Review → Implement');
    field.setAttribute('aria-label',mermaid?'Mermaid':label('نص المخطط','Diagram text'));
    dialog(mermaid?label('استيراد مخطط Mermaid','Import Mermaid flowchart'):label('النص إلى مخطط','Text to diagram'),label('إضافة','Add'),[field],()=>{
      const plan=diagramSource(field.value,mermaid);
      if (!plan?.nodes.length) throw Error(label('أدخل نصًا أو مخطط تدفق صالحًا.','Enter text or a supported Mermaid flowchart.'));
      const [left,top]=placeholder(),color=center().ink;
      const nodes=plan.nodes.map((node,i)=>{
        const column=plan.vertical?i%4:Math.floor(i/5),row=plan.vertical?Math.floor(i/4):i%5;
        return {type:'note',text:node.text,paper:'#cce8ff',centerText:true,width:140,height:72,
          x:left+(plan.vertical?column*174:row*174),y:top+(plan.vertical?row*106:column*106)};
      });
      const positions=new Map(plan.nodes.map((node,i)=>[node.id,nodes[i]]));
      const edges=plan.edges.flatMap(([from,to])=>{
        const a=positions.get(from),b=positions.get(to);if(!a||!b||a===b)return [];
        const vertical=plan.vertical&&a.y!==b.y;
        const start=vertical?[a.x+a.width/2,a.y+a.height]:[a.x+a.width,a.y+a.height/2];
        const end=vertical?[b.x+b.width/2,b.y]:[b.x,b.y+b.height/2];
        return [sketchFromPoints('arrow',[start,end],color)];
      });
      if(!insert([...nodes,...edges]))throw Error(label('لا توجد مساحة كافية للمخطط.','There is not enough space for this diagram.'));
    });
  }
  for (const [name,ar,en] of extras) {
    const control=makeButton(label(ar,en),label(ar,en),()=>{
      showMore(false);
      if (name==='export') {
        const ids=new Set(selectedIds());
        downloadWireframe(boardItems().filter(item=>!ids.size||ids.has(item.id)),label);return;
      }
      if(!canEdit()&&name!=='laser')return;
      if (name==='image') { upload.click();return; }
      if (name==='embed') {
        const field=document.createElement('input');field.type='url';field.required=true;field.placeholder='https://example.com';field.setAttribute('aria-label',label('رابط الصفحة','Page URL'));
        dialog(label(ar,en),label('إضافة','Add'),[field],()=>{
          if (!validBoardEmbed(field.value)) throw Error(label('أدخل رابط HTTPS صالحًا.','Enter a valid HTTPS URL.'));
          if(!addAtCenter({type:'embed',url:field.value,width:280,height:180,text:''}))throw Error(label('حجم اللوحة ممتلئ.','The board is full.'));
        });
        return;
      }
      if(name==='text-diagram'||name==='mermaid'){importDiagram(name==='mermaid');return;}
      choose(name);
    });
    control.dataset.thinkingExtra=name;
    markShortcut(control,name);extraPanel.append(control);
  }
  function refresh() {
    switcher.disabled=!boardItems();
    for (const [name,control] of controls) control.disabled=!canEdit()&&!['hand','select'].includes(name);
    for (const control of extraPanel.querySelectorAll('button')) control.disabled=!canEdit()&&!['laser','export'].includes(control.dataset.thinkingExtra);
    lock.disabled=!canEdit();
  }
  function consume(event){event.preventDefault();event.stopImmediatePropagation();}
  canvas.addEventListener('pointerdown',event=>{
    if(!active||spacePan||tool==='select'||tool==='hand'||event.button!==0||!event.isPrimary||
       event.target.closest('.zoom-controls,#boardOverview')||(!canEdit()&&tool!=='laser'))return;
    consume(event);document.activeElement?.blur();const point=pointInCanvas(surface,camera().scale,event);
    const id=Number(event.target.closest('[data-id]')?.dataset.id);
    if (tool==='eraser') { if(id)erase(id);return; }
    if (tool==='fill') { if(id)fill(id);return; }
    if(tool==='text'||tool==='note') {
      const note=tool==='note',settings=center();
      insert([{type:tool,x:point[0],y:point[1],width:note?170:190,height:note?110:56,text:'',
        centerText:true,...(note?{paper:'#ffedaa'}:{ink:settings.ink})}],true);
      if(!keepTool)choose('select',false);
      return;
    }
    if (!drawingTypes.includes(tool)) return;
    const preview=svgNode('svg',{class:'board-thinking-preview','aria-hidden':'true'});
    preview.append(svgNode('polyline',{fill:'none',stroke:'currentColor','stroke-width':2.5,'stroke-linecap':'round','stroke-linejoin':'round'}));
    preview.dataset.tool=tool;surface.append(preview);
    gesture={preview,points:[point],pointer:event.pointerId,tool};
    canvas.setPointerCapture(event.pointerId);
  },true);
  canvas.addEventListener('pointermove',event=>{
    if(gesture?.pointer!==event.pointerId)return;
    consume(event);
    const point=pointInCanvas(surface,camera().scale,event), points=gesture.points;
    if(points.length>=319)gesture.points=points.filter((_,i)=>i%2===0);
    gesture.points.push(point);
    let display=points;
    if(['line','arrow'].includes(tool))display=[points[0],point];
    if(['rectangle','frame','diamond','circle'].includes(tool)){
      const [x,y]=points[0], [a,b]=point;
      if(tool==='diamond')display=[[(x+a)/2,y],[a,(y+b)/2],[(x+a)/2,b],[x,(y+b)/2],[(x+a)/2,y]];
      else if(tool==='circle')display=Array.from({length:33},(_,i)=>[(x+a)/2+(a-x)/2*Math.cos(i*Math.PI/16),(y+b)/2+(b-y)/2*Math.sin(i*Math.PI/16)]);
      else display=[[x,y],[a,y],[a,b],[x,b],[x,y]];
    }
    gesture.preview.firstElementChild.setAttribute('points',display.map(p=>p.join(',')).join(' '));
  },true);
  canvas.addEventListener('pointerup',event=>{
    if(gesture?.pointer!==event.pointerId)return;
    consume(event);
    const {points,tool:kind,preview}=gesture;gesture=null;
    const end=pointInCanvas(surface,camera().scale,event);
    points.push(end);
    if (kind==='laser') { setTimeout(()=>preview.remove(),600);return; }
    preview.remove();
    if (kind==='lasso') {
      if(points.length>=4)select(boardItems().filter(i=>insideLasso(i.x+(i.width??170)/2,i.y+(i.height??108)/2,points)).map(i=>i.id));
      return;
    }
    if(Math.hypot(end[0]-points[0][0],end[1]-points[0][1])<2&&points.length<5)return;
    const settings=center();
    const shape=kind==='shape-from-draw'?guessBoardShape(points):kind;
    if (shape==='frame'||['rectangle','diamond','circle'].includes(shape)) {
      const box=kind==='shape-from-draw'?boxFor(
        [Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1]))],
        [Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))]):boxFor(points[0],end);
      insert([{...box,type:shape==='frame'?'section':'shape',...(shape==='frame'?{}:{shape}),text:'',ink:settings.ink}]);
    } else insert([sketchFromPoints(shape,shape==='stroke'?points:[points[0],end],settings.ink)]);
    if(!keepTool)choose('select');
  },true);
  for(const type of ['pointercancel','lostpointercapture'])canvas.addEventListener(type,event=>{if(gesture?.pointer===event.pointerId)cancel();});
  document.addEventListener('pointerdown',event=>{if(openPanel&&!toolbar.contains(event.target))showMore(false);});
  document.addEventListener('keydown',event=>{
    if(!active||event.defaultPrevented||event.isComposing||editor()||event.ctrlKey||event.metaKey||event.altKey||document.querySelector('dialog[open]'))return;
    if(event.code==='Space'&&event.target===canvas){
      event.preventDefault();
      if(!spacePan&&!gesture){spacePan=true;setHand(true);}
      return;
    }
    if(event.repeat)return;
    const physicalKey=event.code.match(/^(?:Key|Digit|Numpad)([A-Z0-9])$/)?.[1]??event.key.toUpperCase();
    const shortcut=(event.shiftKey?'Shift+':'')+physicalKey;
    if(event.key==='Escape'){choose('select');return;}
    const next=Object.keys(shortcuts).find(tool=>shortcuts[tool]===shortcut);
    if(!next||(!canEdit()&&!['laser','hand','select'].includes(next)))return;
    event.preventDefault();
    if(next==='image'){upload.click();return;}
    choose(next);
  });
  function endSpacePan(){
    if(!spacePan)return;
    spacePan=false;setHand(tool==='hand');
  }
  document.addEventListener('keyup',event=>{if(event.code==='Space')endSpacePan();});
  window.addEventListener('blur',endSpacePan);
  return { get active(){return active;}, refresh };
}
