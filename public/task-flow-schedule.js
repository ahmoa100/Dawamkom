const dayMs=86_400_000;
const asDay=date=>Date.parse(date+'T00:00:00Z')/dayMs;
const utcDate=day=>new Date(day*dayMs);
const validDay=day=>Number.isFinite(day);
export const stageColor=index=>['#a38dd5','#d9a54f','#64a4c5','#68ad87'][index%4];

function todayInRiyadh(){
  const fields=new Intl.DateTimeFormat('en',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'})
    .formatToParts().reduce((values,part)=>({...values,[part.type]:part.value}),{});
  return asDay(`${fields.year}-${fields.month}-${fields.day}`);
}

function monthStart(day,offset=0){
  const date=utcDate(day);
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth()+offset);
  return date.getTime()/dayMs;
}

function scheduleTicks(anchor,scale,monthStep=1){
  if(scale==='month'){
    return Array.from({length:7},(_,i)=>monthStart(anchor,i*monthStep));
  }
  const week=scale==='week';
  const first=week?anchor-utcDate(anchor).getUTCDay():anchor;
  return Array.from({length:week?9:15},(_,i)=>first+i*(week?7:1));
}

function timelineLanes(tasks){
  const ends=[];
  const entries=[...tasks].sort((a,b)=>a.start-b.start||a.end-b.end).map(task=>{
    let lane=ends.findIndex(end=>end<task.start);
    if(lane===-1)lane=ends.length;
    ends[lane]=task.end;
    return {...task,lane};
  });
  return {entries,lanes:Math.max(1,ends.length)};
}

export function renderTaskSchedule({mode,stages,tasks,label,openTask,state,el,action}){
  const gantt=mode==='gantt';
  const today=todayInRiyadh();
  const stageById=new Map(stages.map((stage,index)=>[stage.id,{title:stage.text,color:stageColor(index)}]));
  const dates=tasks.map(task=>{
    const {start,due}=task.data;
    return {...task,start:asDay(start||due),end:asDay(due||start),stage:stageById.get(task.sectionId)};
  });
  const scheduled=dates.filter(task=>validDay(task.start)&&validDay(task.end));
  const unscheduled=dates.filter(task=>!validDay(task.start)||!validDay(task.end));
  const controls=el('div','flow-schedule-controls');
  const calendar=el('div','flow-schedule-calendar');
  const scroll=el('div','flow-schedule-scroll');
  scroll.tabIndex=0;
  scroll.setAttribute('aria-label',gantt?label('جدول جانت','Gantt chart'):label('جدول الخط الزمني','Timeline calendar'));
  calendar.append(scroll);
  const range=el('span','flow-schedule-range');
  range.setAttribute('aria-live','polite');
  const locale=label('ar-SA-u-ca-gregory','en');
  const format=options=>new Intl.DateTimeFormat(locale,{timeZone:'UTC',...options});
  const compactDate=format({day:'numeric',month:'short'});
  const fullDate=format({day:'numeric',month:'short',year:'numeric'});
  const month=format({month:'short',year:'numeric'});
  const previous=action(label('السابق','Previous'),()=>page(-1));
  const next=action(label('التالي','Next'),()=>page(1));
  const scale=el('select');
  scale.setAttribute('aria-label',label('مقياس الوقت','Time scale'));
  for(const [value,title] of [['day',label('أيام','Days')],['week',label('أسابيع','Weeks')],['month',label('أشهر','Months')]]){
    scale.add(new Option(title,value));
  }
  scale.addEventListener('change',()=>{state.scale=scale.value;state.monthStep=1;draw();});
  controls.append(previous,action(label('اليوم','Today'),()=>{state.anchor=today;draw();}),next,
    range,scale,action(label('ملاءمة التواريخ','Fit dates'),fit));

  function page(direction){
    const ticks=scheduleTicks(state.anchor,state.scale,state.monthStep);
    state.anchor=direction>0?ticks.at(-1):state.scale==='month'
      ?monthStart(ticks[0],-6*state.monthStep)
      :ticks[0]-(ticks.at(-1)-ticks[0]);
    draw();
  }

  function fit(){
    const first=scheduled.length?Math.min(...scheduled.map(task=>task.start)):today;
    const last=scheduled.length?Math.max(...scheduled.map(task=>task.end)):today;
    state.anchor=first;
    state.scale=['day','week','month'].find(unit=>scheduleTicks(first,unit).at(-1)>last)??'month';
    const startDate=utcDate(first),endDate=utcDate(last);
    const months=(endDate.getUTCFullYear()-startDate.getUTCFullYear())*12+endDate.getUTCMonth()-startDate.getUTCMonth()+1;
    state.monthStep=Math.ceil(months/6);
    draw();
  }

  function draw(){
    const ticks=scheduleTicks(state.anchor,state.scale,state.monthStep);
    const from=ticks[0], to=ticks.at(-1);
    const percent=day=>(day-from)*100/(to-from);
    const visible=task=>task.end>=from&&task.start<to;
    const position=task=>[percent(Math.max(from,task.start)),percent(Math.min(to,task.end+1))];
    scale.value=state.scale;
    range.textContent=fullDate.formatRange(utcDate(from),utcDate(to-1));
    const grid=el('div','flow-schedule-grid');
    const title=el('strong','flow-schedule-label flow-schedule-heading',gantt?label('المهمة','Task'):label('المرحلة','Stage'));
    const axis=el('div','flow-schedule-axis');
    const tickLayer=el('div','flow-schedule-ticks');
    tickLayer.setAttribute('aria-hidden','true');
    for(const [index,day] of ticks.slice(0,-1).entries()){
      const tick=el('span','flow-schedule-tick',(state.scale==='month'?month:compactDate).format(utcDate(day)));
      tick.style.insetInlineStart=percent(day)+'%';
      tick.style.inlineSize=(percent(ticks[index+1])-percent(day))+'%';
      axis.append(tick);
      const line=el('i');
      line.style.insetInlineStart=tick.style.insetInlineStart;
      tickLayer.append(line);
    }
    if(today>=from&&today<to){
      const line=el('i','flow-schedule-today');
      line.style.insetInlineStart=percent(today)+'%';
      tickLayer.append(line);
    }
    grid.append(tickLayer,title,axis);
    const lanes=gantt?scheduled.map(task=>({name:task.data.title,color:task.stage?.color,task,entries:[{...task,lane:0}],lanes:1}))
      :stages.map((stage,index)=>({name:stage.text,color:stageColor(index),
        ...timelineLanes(scheduled.filter(task=>task.sectionId===stage.id&&visible(task)))}));
    const endpoints=new Map();
    for(const [rowIndex,row] of lanes.entries()){
      const heading=row.task?action('',()=>openTask(row.task),'flow-schedule-label flow-schedule-task-label')
        :el('div','flow-schedule-label');
      const dot=el('i');dot.style.background=row.color??'var(--muted)';
      const name=el('span','flow-schedule-name',row.name);
      if(row.task?.stage)name.append(el('small','',row.task.stage.title));
      heading.append(dot,name);
      heading.title=row.name;
      const track=el('div','flow-schedule-track');
      track.style.blockSize=(row.lanes*32+12)+'px';
      for(const task of row.entries.filter(visible)){
        const [left,right]=position(task);
        const description=`${task.data.title} · ${fullDate.formatRange(utcDate(task.start),utcDate(task.end))}`;
        const bar=action(task.data.title,()=>openTask(task),'flow-schedule-bar');
        bar.setAttribute('aria-label',description);bar.title=description;
        bar.style.setProperty('--bar-color',row.color??'var(--focus)');
        bar.style.insetInlineStart=left+'%';
        bar.style.inlineSize=(right-left)+'%';
        bar.style.insetBlockStart=(10+task.lane*32)+'px';
        track.append(bar);
        endpoints.set(task.id,{left:left*10,right:right*10,y:rowIndex*44+22,task});
      }
      grid.append(heading,track);
    }
    scroll.replaceChildren(grid);
    calendar.querySelector('.flow-schedule-message')?.remove();
    if(!scheduled.length||!scheduled.some(visible))calendar.append(el('p','flow-schedule-message',
      label('لا توجد مهام مجدولة ضمن هذه الفترة.','No scheduled tasks in this range.')));
    if(gantt&&endpoints.size)drawDependencies(grid,endpoints,lanes.length*44);
  }

  function drawDependencies(grid,endpoints,height){
    const namespace='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(namespace,'svg');
    svg.classList.add('flow-schedule-dependencies');
    svg.setAttribute('aria-hidden','true');
    svg.setAttribute('viewBox',`0 0 1000 ${height}`);
    svg.setAttribute('preserveAspectRatio','none');
    const bounded=x=>Math.max(0,Math.min(1000,x));
    for(const {left:x2,y:y2,task} of endpoints.values()){
      const predecessor=endpoints.get(task.data.predecessorId);
      if(!predecessor)continue;
      const {right:x1,y:y1}=predecessor;
      const end=bounded(x1+14), start=bounded(x2-9);
      const d=x2-x1>=24
          ?`M ${x1} ${y1} H ${(x1+x2)/2} V ${y2} H ${x2}`
          :`M ${x1} ${y1} H ${end} V ${(y1+y2)/2} H ${start} V ${y2} H ${x2}`;
      const path=document.createElementNS(namespace,'path');
      path.setAttribute('d',d+` M ${bounded(x2-4)} ${y2-3} L ${x2} ${y2} L ${bounded(x2-4)} ${y2+3}`);
      svg.append(path);
    }
    grid.append(svg);
  }

  const container=el('section','flow-schedule');
  container.append(controls,calendar);
  if(unscheduled.length){
    const list=el('div','flow-unscheduled');
    list.append(el('h3','',label('بلا تواريخ','Unscheduled')), ...unscheduled.map(task=>action(task.data.title,()=>openTask(task))));
    container.append(list);
  }
  if(state.anchor===undefined)fit();
  else draw();
  return container;
}
