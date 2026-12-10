import {employeeText} from './employee-chinese.js';
import {dateText,parseDateText,readableDateText} from './date-format.js';
const installed=new WeakSet();
export function createPickerWheel(fields,title,values,initial) {
  const wheel = document.createElement('div');
  wheel.className = 'employee-time-wheel';
  wheel.tabIndex = 0;
  wheel.setAttribute('role','spinbutton');
  wheel.setAttribute('aria-label',title);
  wheel.setAttribute('aria-valuemin','1');
  wheel.setAttribute('aria-valuemax',values.length);
  const options = values.map(value=>{
    const option = document.createElement('button');
    option.type = 'button';
    option.tabIndex = -1;
    option.textContent = value;
    return option;
  });
  wheel.append(...options);
  fields.append(wheel);
  const rowHeight = () => options[0].offsetHeight;
  let active;
  const index = () => {
    const height = rowHeight();
    return height ? Math.max(0,Math.min(values.length-1,Math.round(wheel.scrollTop/height))) : active ?? initial;
  };
  const sync = () => {
    const selected = index();
    if (active===selected) return;
    options[active]?.classList.remove('selected');
    options[selected].classList.add('selected');
    active=selected;
    wheel.setAttribute('aria-valuenow',selected+1);
    wheel.setAttribute('aria-valuetext',values[selected]);
  };
  const move = next => {
    wheel.scrollTop = Math.max(0,Math.min(values.length-1,next))*rowHeight();
    sync();
  };
  options.forEach((option,i)=>option.onclick=()=>move(i));
  wheel.addEventListener('scroll',sync,{passive:true});
  wheel.onkeydown = event => {
    const delta = {ArrowUp:-1,ArrowDown:1,Home:-values.length,End:values.length}[event.key];
    if (delta===undefined) return;
    event.preventDefault();
    move(index()+delta);
  };
  return {initialize:()=>move(initial),index};
}

function formatTextDates(root){
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let node;
 while(node=walker.nextNode()){
  if(node.parentElement?.closest('script,style,textarea,code,pre,[data-raw-date]'))continue;
  const text=readableDateText(node.nodeValue);if(text!==node.nodeValue)node.nodeValue=text;
 }
}
function openWheel(original, trigger, commit) {
 const ar = document.documentElement.lang === 'ar';
 const text = (arabic, english) => ar ? arabic : english;
 const isDate = original.type === 'date';
 const pad = value => String(value).padStart(2, '0');
 const now = new Date();
 const today = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Riyadh'}).format(now);
 const defaultDate = original.max && today > original.max ? original.max : original.min && today < original.min ? original.min : today;
 const [year, month, day] = (original.value || defaultDate).split('-').map(Number);
 const [hours, minutes] = (original.value || pad(now.getHours()) + ':' + pad(now.getMinutes())).split(':').map(Number);
 const minYear = Number(original.min.slice(0, 4)) || Math.min(year, 1900);
 const maxYear = Number(original.max.slice(0, 4)) || Math.max(year, 2200);
 const range = (first, last) => Array.from({length:last - first + 1}, (_, index) => first + index);
 const number = new Intl.NumberFormat(ar ? 'ar-SA' : 'en-GB', {useGrouping:false});
 const monthName = new Intl.DateTimeFormat(ar ? 'ar-SA' : 'en-GB', {month:'short', calendar:'gregory', timeZone:'UTC'});
 const dialog = document.createElement('dialog');
 dialog.className = 'value-wheel-dialog';
 const title = document.createElement('h2');
 title.textContent = isDate ? text('اختيار التاريخ','Choose date') : text('اختيار الوقت','Choose time');
 dialog.setAttribute('aria-label',title.textContent);
 const wheels = document.createElement('div');
 wheels.className = 'value-wheels';
 wheels.dir = 'ltr';
 const button = (label, action) => {
  const item = document.createElement('button');
  item.type = 'button';
  item.textContent = label;
  item.onclick = action;
  return item;
 };
 const columns = [];
 const options = isDate ? [
  [text('اليوم','Day'), range(1,31), day, value => number.format(value)],
  [text('الشهر','Month'), range(1,12), month, value => monthName.format(new Date(Date.UTC(2024,value-1,1)))],
  [text('السنة','Year'), range(minYear,maxYear), year, value => number.format(value)]
 ] : [
  [text('الساعة','Hour'), range(1,12), hours % 12 || 12, value => number.format(value)],
  [text('الدقائق','Minutes'), range(0,59), minutes, value => new Intl.NumberFormat(ar ? 'ar-SA' : 'en-GB',{minimumIntegerDigits:2}).format(value)],
  [text('الفترة','Period'), [0,1], hours >= 12 ? 1 : 0, value => value ? text('م','PM') : text('ص','AM')]
 ];
 const status = document.createElement('p');
 status.className = 'value-wheel-status';
 status.setAttribute('role','status');
 function value() {
  const [a,b,c] = columns.map(column => column.values[column.index()]);
  return isDate ? String(c).padStart(4,'0') + '-' + pad(b) + '-' + pad(a) : pad(a % 12 + 12 * c) + ':' + pad(b);
 }
 const apply = button(text('تم','Done'), () => finish(value()));
 apply.className = 'button primary';
 function validate() {
  const selected = value();
  const candidate = original.cloneNode();
  candidate.value = selected;
  apply.disabled = candidate.value !== selected || !candidate.validity.valid;
  status.textContent = apply.disabled ? text('اختر قيمة ضمن النطاق المسموح.','Choose a value within the allowed range.') : '';
 }
 for (const [label, values, selected, format] of options) {
  const column = document.createElement('div');
  column.className = 'value-wheel-column';
  column.setAttribute('role','spinbutton');
  column.setAttribute('aria-label',label);
  column.setAttribute('aria-valuemin',values[0]);
  column.setAttribute('aria-valuemax',values.at(-1));
  column.tabIndex = 0;
  const initialIndex = Math.max(0,values.indexOf(selected));
  let highlighted;
  const index = () => {
   const height = column.firstElementChild.offsetHeight;
   return height ? Math.max(0, Math.min(values.length - 1, Math.round(column.scrollTop / height))) : highlighted ?? initialIndex;
  };
  const items = values.map((option, i) => {
   const item = button(format(option), () => move(i));
   item.tabIndex = -1;
   return item;
  });
  column.append(...items);
  function paint() {
   const current = index();
   if (highlighted !== undefined) items[highlighted].classList.remove('is-current');
   items[current].classList.add('is-current');
   highlighted = current;
   column.setAttribute('aria-valuenow',values[current]);
   column.setAttribute('aria-valuetext',format(values[current]));
   validate();
  }
  function move(i) {
   column.scrollTop = Math.max(0, Math.min(values.length - 1, i)) * items[0].offsetHeight;
   paint();
  }
  column.addEventListener('scroll',paint,{passive:true});
  column.addEventListener('keydown',event => {
   const target = {ArrowUp:index()-1, ArrowDown:index()+1, Home:0, End:values.length-1}[event.key];
   if (target === undefined) return;
   event.preventDefault();
   move(target);
  });
  columns.push({column,values,index,initialize:() => move(initialIndex)});
  wheels.append(column);
 }
 function finish(selected) {
  dialog.close();
  commit(selected);
 }
 const actions = document.createElement('div');
 actions.className = 'value-wheel-actions';
 const cancel = button(text('إلغاء','Cancel'),() => dialog.close());
 cancel.className = 'button secondary';
 actions.append(cancel);
 if (!original.required && original.value) {
  const clear = button(text('مسح','Clear'),() => finish(''));
  clear.className = 'button secondary';
  actions.append(clear);
 }
 actions.append(apply);
 dialog.append(title,wheels,status,actions);
 dialog.addEventListener('close',() => {dialog.remove(); trigger.focus();},{once:true});
 // Keep the modal inside its popover so the editor stays open.
 const container = trigger.closest('[popover]') ?? document.body;
 container.append(dialog);
 dialog.showModal();
 columns.forEach(column => column.initialize());
 columns[0].column.focus({preventScroll:true});
}

function attachDateWheel(picker,original,commit){
 const open=()=>{
  if(!picker.isConnected || original.disabled || original.readOnly || typeof HTMLDialogElement.prototype.showModal !== 'function')return;
  openWheel(original,picker,commit);
 };
 picker.onclick=open;
 return open;
}

function attachCalendar(wrapper,picker,original,commit){
 const panel=document.createElement('div');
 panel.className='date-calendar';
 panel.setAttribute('popover','auto');
 const arabic=()=>document.documentElement.lang==='ar';
 const words=(ar,en)=>employeeText(document.documentElement.lang, ar, en);
 const button=(text,label=text)=>{
  const item=document.createElement('button');
  item.type='button';item.textContent=text;item.setAttribute('aria-label',label);
  return item;
 };
 let month;
 const step=offset=>{
  month.setUTCMonth(month.getUTCMonth()+offset);
  draw();
  panel.querySelector(offset<0?'[data-prev]':'[data-next]').focus();
 };
 const bound=iso=>(!original.min||iso>=original.min)&&(!original.max||iso<=original.max);
 const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date());
 const choose=iso=>{
  panel.hidePopover();
  picker.focus();
  commit(iso);
 };
 function draw(){
  const locale=arabic() ? 'ar-SA' : document.documentElement.lang === 'zh-CN' ? 'zh-CN' : 'en-GB';
  const format=options=>new Intl.DateTimeFormat(locale,{timeZone:'UTC',calendar:'gregory',...options});
  const prev=button(arabic()?'›':'‹',words('الشهر السابق','Previous month'));
  const next=button(arabic()?'‹':'›',words('الشهر التالي','Next month'));
  prev.dir=next.dir='ltr';
  prev.dataset.prev='';next.dataset.next='';
  prev.onclick=()=>step(-1);next.onclick=()=>step(1);
  const title=document.createElement('button');
  title.type='button';
  title.className='date-calendar-month';
  title.setAttribute('aria-expanded','false');
  title.setAttribute('aria-live','polite');
  title.textContent=format({month:'long',year:'numeric'}).format(month);
  title.onclick=()=>{
   const expanded=title.getAttribute('aria-expanded')==='true';
   title.setAttribute('aria-expanded',String(!expanded));
   monthChooser.hidden=expanded;
   if(!expanded) monthSelect.focus();
  };
  const monthChooser=document.createElement('div');
  monthChooser.className='date-calendar-month-chooser';
  monthChooser.hidden=true;
  const monthSelect=document.createElement('select');
  monthSelect.setAttribute('aria-label',words('الشهر','Month'));
  for(let i=0;i<12;i++){
   const option=document.createElement('option');
   option.value=String(i);
   option.textContent=format({month:'long'}).format(new Date(Date.UTC(2024,i,1)));
   monthSelect.append(option);
  }
  monthSelect.value=String(month.getUTCMonth());
  const year=document.createElement('input');
  year.type='number';year.min='1';year.max='9999';year.value=String(month.getUTCFullYear());
  year.setAttribute('aria-label',words('السنة','Year'));
  const go=button(words('انتقال','Go'));
  go.onclick=()=>{
   if(!year.value||!year.validity.valid)return;
   month.setUTCFullYear(Number(year.value),Number(monthSelect.value),1);
   draw();
   panel.querySelector('.date-calendar-month').focus();
  };
  monthChooser.append(monthSelect,year,go);
  const header=document.createElement('div');
  header.className='date-calendar-header month-navigation';header.append(prev,title,next);
  const grid=document.createElement('div');grid.className='date-calendar-grid';
  for(let i=0;i<7;i++){
   const weekday=document.createElement('span');
   weekday.textContent=format({weekday:'narrow'}).format(new Date(Date.UTC(2024,0,7+i)));
   grid.append(weekday);
  }
  const todayIso=today();
  for(let i=0;i<42;i++){
   const date=new Date(month);
   date.setUTCDate(1-month.getUTCDay()+i);
   const iso=date.toISOString().slice(0,10);
   const day=button(String(date.getUTCDate()),format({dateStyle:'full'}).format(date));
   day.disabled=!bound(iso);
   day.classList.toggle('date-calendar-adjacent',date.getUTCMonth()!==month.getUTCMonth());
   day.setAttribute('aria-pressed',String(original.value===iso));
   if(iso===todayIso)day.setAttribute('aria-current','date');
   day.onclick=()=>choose(iso);
   grid.append(day);
  }
  const now=button(words('اليوم','Today'));now.disabled=!bound(todayIso)||original.value===todayIso;
  now.onclick=()=>choose(todayIso);
  panel.dir=arabic() ? 'rtl' : 'ltr';
  now.className='date-calendar-today';
  panel.replaceChildren(header,monthChooser,now,grid);
  if(wrapper.classList.contains('date-control-calendar-only') && !original.required && original.value){
   const clear=button(words('مسح التاريخ','Clear date'));
   clear.onclick=()=>choose('');
   panel.append(clear);
  }
 }
 wrapper.append(panel);
 function open(){
  if(!panel.showPopover||original.disabled||original.readOnly)return;
  if(panel.matches(':popover-open')){panel.hidePopover();return;}
  month=new Date((original.value||today()).slice(0,7)+'-01T00:00:00Z');
  draw();
  panel.showPopover();
  const rect=picker.getBoundingClientRect(),size=panel.getBoundingClientRect();
  panel.style.left=Math.max(8,Math.min(rect.right-size.width,innerWidth-size.width-8))+'px';
  panel.style.top=Math.max(8,rect.bottom+size.height+8<=innerHeight?rect.bottom+4:rect.top-size.height-4)+'px';
  (panel.querySelector('[aria-pressed=true]:enabled')??panel.querySelector('[data-prev]')).focus();
 }
 picker.onclick=open;
 if(!panel.showPopover){picker.hidden=true;wrapper.classList.add('date-control-text-only');}
 return open;
}
export function mountDateControls(root=document){
 for(const original of root.querySelectorAll('input[type=date]')){
  if(installed.has(original)||original.dataset.nativeDate==='true')continue;installed.add(original);
  const wrapper=document.createElement('span');wrapper.className='date-control';
  const display=document.createElement('input');display.type='text';display.className='date-control-display';display.placeholder='dd/mm/yyyy';display.inputMode='numeric';display.autocomplete='off';display.dir='ltr';display.maxLength=10;display.lang='en-GB';
  const labelText=original.getAttribute('aria-label')||[...original.labels??[]].map(l=>l.textContent.trim()).join(' ')||original.name||'Date';
  display.setAttribute('aria-label',labelText+' (dd/mm/yyyy)');
  const picker=document.createElement('button');picker.type='button';picker.className='date-control-picker';picker.setAttribute('aria-label',document.documentElement.lang==='ar'?'اختيار التاريخ من التقويم':'Choose date from calendar');picker.innerHTML='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4m8-4v4M4 11h16"/></svg>';
  original.before(wrapper);wrapper.append(display,original,picker);original.classList.add('date-control-native');original.tabIndex=-1;original.setAttribute('aria-hidden','true');
  const nativeValue=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
  const employeeDate = original.closest('.employee-portal') !== null;
  const supportsCalendar = typeof HTMLElement.prototype.showPopover === 'function';
  const calendarOnly = employeeDate || (supportsCalendar && original.dataset.calendarOnly === 'true');
  if (employeeDate) {
   wrapper.classList.add('date-control-calendar-only');
   display.tabIndex = -1;
   display.setAttribute('aria-hidden','true');
  }
  const sync=()=>{
   display.value=dateText(nativeValue.get.call(original));display.disabled=original.disabled;display.readOnly=original.readOnly||calendarOnly;display.required=original.required;
   picker.disabled=original.disabled||original.readOnly;
   display.setCustomValidity('');
   const label=original.getAttribute('aria-label');if(label)display.setAttribute('aria-label',label+' (dd/mm/yyyy)');
   if (employeeDate && calendarOnly) {
    const chinese = document.documentElement.lang === 'zh-CN';
    const currentLabel = chinese ? [...original.labels ?? []].map(item => item.textContent.trim()).join(' ') : '';
    picker.setAttribute('aria-label', chinese ? currentLabel || employeeText('zh-CN', 'اختيار التاريخ', 'Select date') : label || labelText);
   }
   if(original.id){display.id=original.id+'-display';if(!employeeDate)for(const label of document.querySelectorAll('label[for]'))if(label.htmlFor===original.id)label.htmlFor=display.id;}
  };
  Object.defineProperty(original,'value',{configurable:true,get(){return nativeValue.get.call(this);},set(value){nativeValue.set.call(this,value);sync();}});
  sync();
  const commit=type=>{
   const entered=display.value,iso=entered?parseDateText(entered):'';
   nativeValue.set.call(original,iso??'');
   const valid=iso!==null&&(!iso||(!original.min||iso>=original.min)&&(!original.max||iso<=original.max));
   display.setCustomValidity(valid?'':document.documentElement.lang==='ar'?'أدخل تاريخًا صحيحًا بصيغة يوم/شهر/سنة ضمن المدة المسموحة.':'Enter a valid dd/mm/yyyy date within the allowed range.');
   if(valid&&type==='change')display.value=dateText(iso);
   if(valid)original.dispatchEvent(new Event(type,{bubbles:true}));
  };
  display.addEventListener('input',e=>{e.stopPropagation();commit('input');});
  display.addEventListener('change',e=>{e.stopPropagation();commit('change');});
  display.addEventListener('blur',()=>{if(display.validity.valid)display.value=dateText(original.value);});
  const chooseDate=iso=>{
   display.value=dateText(iso);
   commit('change');
  };
  const openCalendar=employeeDate
   ? attachDateWheel(picker,original,chooseDate)
   : attachCalendar(wrapper,picker,original,chooseDate);
  if(calendarOnly){
   display.inputMode='none';
   display.addEventListener('click',openCalendar);
  }
  display.addEventListener('keydown',e=>{if((e.altKey&&e.key==='ArrowDown')||(calendarOnly&&['Enter',' '].includes(e.key))){e.preventDefault();openCalendar();}});

  original.addEventListener('input',e=>{if(e.isTrusted)sync();});original.addEventListener('change',e=>{if(e.isTrusted)sync();});
  original.form?.addEventListener('reset',()=>queueMicrotask(sync));
  new MutationObserver(sync).observe(original,{attributes:true,attributeFilter:['disabled','readonly','required','min','max','value','aria-label']});
 }
}
if(typeof document!=='undefined'){
 const chooseTime=event=>{
  const input=event.target;
  if(!input.matches?.('input[type=time]:enabled:not([readonly]):not([data-native-time=true])') || typeof HTMLDialogElement.prototype.showModal !== 'function')return;
  if(event.type==='keydown'&&!(event.altKey&&event.key==='ArrowDown'))return;
  event.preventDefault();
  openWheel(input,input,value=>{
   if(input.value===value)return;
   input.value=value;
   input.dispatchEvent(new Event('input',{bubbles:true}));
   input.dispatchEvent(new Event('change',{bubbles:true}));
  });
 };
 document.addEventListener('click',chooseTime,true);
 document.addEventListener('keydown',chooseTime,true);
 const start=()=>{mountDateControls();formatTextDates(document.body);new MutationObserver(records=>{if(records.some(r=>r.addedNodes.length))mountDateControls();formatTextDates(document.body);}).observe(document.body,{childList:true,characterData:true,subtree:true});};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
}
