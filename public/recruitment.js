import { dateText } from './date-format.js';

const sources = { jadarat: 'جدارات', tamheer: 'تمهير', other: 'أخرى' };
const stageNames = { hr: 'مقابلة الموارد البشرية', language: 'اختبار اللغة', manager: 'مقابلة المدير العام', decision: 'مراجعة القرار' };
const priorities = { high: 'عالية', medium: 'متوسطة', low: 'منخفضة' };
const outcomes = { active: 'قيد الترشيح', later: 'مناسب لفرصة لاحقة', excluded: 'مستبعد من الترشيح', hired: 'تم التوظيف' };
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const stageName = stage => stage?.label || stageNames[stage?.id] || stage?.id || '—';
const options = (values, selected) => Object.entries(values).map(([id,label]) => '<option value="'+esc(id)+'"'+(id===selected?' selected':'')+'>'+esc(label)+'</option>').join('');
const field = (name, label, required = false, type = 'text') => '<label>'+label+'<input name="'+name+'" type="'+type+'"'+(required?' required':'')+'></label>';
const button = (name, action, primary = false) => '<button type="button" class="button '+(primary?'primary':'secondary')+'" data-recruit="'+action+'">'+name+'</button>';
const submit = name => '<button class="button primary" type="submit">'+name+'</button>';
const lookup = text => String(text ?? '').normalize('NFKC').toLowerCase().replace(/[أإآ]/g,'ا').trim();
const personDetails = ({specialty,language,experience,availability}) => [specialty,language,experience,availability].filter(Boolean);
let source = 'jadarat', mode = 'pool', campaignId = '', query = '';
const selected = new Map();

export function recruitmentMarkup() {
  return '<h1>التوظيف</h1><div id="recruitment-page" aria-live="polite"><p class="hint">جارٍ التحميل…</p></div>';
}

export async function mountRecruitment({companyPrefix, bindSideDrawer}) {
  const host = document.querySelector('#recruitment-page');
  if (!host) return;
  const endpoint = companyPrefix+'/api/recruitment';
  let data;
  const api = async body => {
    const response = await fetch(endpoint, body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {cache:'no-store'});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'تعذر حفظ التغيير.');
    return result;
  };
  try { data = await api(); } catch (error) { host.textContent = error.message; return; }
  if (!host.isConnected) return;
  const campaignsForSource = () => data.campaigns.filter(item => item.source === source);
  const campaign = () => data.campaigns.find(item => item.id === campaignId);
  const person = id => data.candidates.find(item => item.id === id);
  const history = id => data.campaigns.flatMap(item => item.members.filter(member => member.candidateId === id).map(member => ({campaign:item,member})));
  const suggested = (item, current) => {
    const previous = history(item.id);
    const evidence = personDetails(item).join(' ') + ' ' + previous.flatMap(({member}) => member.reviews.map(review => review.rating)).join(' ');
    const terms = current.criteria.split(/[,،\n]+/).map(lookup).filter(Boolean);
    const matched = terms.filter(term => lookup(evidence).includes(term));
    const missing = terms.filter(term => !matched.includes(term));
    if (item.excluded || current.members.some(member => member.candidateId === item.id) || (terms.length && !matched.length)) return null;
    const reviews = previous.filter(({campaign:old}) => lookup(old.job) === lookup(current.job)).flatMap(({member}) => member.reviews);
    const stage = current.stages.find(stage => missing.length || !reviews.some(review => review.stage === stage.id && ['اجتاز','مرتفع','متقدم'].includes(review.rating))) ?? current.stages.at(-1);
    return {item, stage, matched, missing};
  };
  const drawer = (title, content, onSubmit) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'catalog-dialog recruitment-drawer';
    dialog.setAttribute('aria-label', title);
    dialog.innerHTML = '<header><h2>'+esc(title)+'</h2><button type="button" class="button secondary compact" data-close aria-label="إغلاق">×</button></header>'+content;
    document.body.append(dialog);
    const close = bindSideDrawer(dialog, ()=>dialog.remove());
    dialog.querySelector('[data-close]').onclick = close;
    const form = dialog.querySelector('form');
    if (form && onSubmit) form.onsubmit = async event => {
      event.preventDefault();
      if (event.submitter.disabled) return;
      event.submitter.disabled = true;
      try { await onSubmit(new FormData(form), form); await close(); draw(); }
      catch (error) { form.querySelector('[role=alert]').textContent = error.message; }
      finally { event.submitter.disabled = false; }
    };
    dialog.showModal();
  };
  const update = async values => { data = await api({version:data.version,...values}); };
  const tabs = (items, chosen, action) => '<div class="recruitment-tabs" role="group">'+Object.entries(items).map(([id,label]) =>
    '<button type="button" class="button secondary" data-recruit="'+action+'" data-id="'+id+'" aria-pressed="'+(id===chosen)+'">'+label+'</button>').join('')+'</div>';
  const pool = () => {
    const people = data.candidates.filter(item => item.source === source && lookup(item.name+' '+item.phone).includes(lookup(query)));
    return '<section class="card"><div class="recruitment-toolbar">'+field('query','بحث بالاسم أو الجوال',false,'search')+
      (data.access.edit?button('إضافة شخص','candidate',true):'')+'</div><div id="recruitment-pool-table">'+poolTable(people)+'</div></section>';
  };
  const poolTable = people => '<div class="table-wrap"><table><thead><tr><th>الاسم</th><th>المصدر</th><th>تاريخ التسجيل</th><th>الحالة</th></tr></thead><tbody>'+
    people.map(item => '<tr><td><button type="button" class="table-action" data-recruit="person" data-id="'+esc(item.id)+'">'+esc(item.name)+'</button></td><td>'+sources[item.source]+'</td><td>'+esc(dateText(item.createdOn))+'</td><td>'+
    (item.excluded?'مستبعد من الترشيحات المستقبلية':history(item.id).some(({member})=>member.outcome==='later')?'مناسب لفرصة لاحقة':'مسجّل مبدئيًا')+'</td></tr>').join('')+
    '</tbody></table></div>'+(people.length?'':'<p class="empty">لا توجد أسماء مطابقة.</p>');
  const list = () => '<section class="card"><div class="recruitment-toolbar"><h2>الترشيحات</h2>'+
    (data.access.edit?button('ترشيح جديد','campaign',true):'')+'</div>'+campaignsForSource().map(item =>
    '<button class="recruitment-campaign button secondary" type="button" data-recruit="open" data-id="'+esc(item.id)+'"><strong>'+esc(item.title)+'</strong><span>'+esc(item.job)+' · '+esc(dateText(item.deadline))+' · '+item.members.length+' متقدم</span></button>').join('')+
    (campaignsForSource().length?'':'<p class="empty">لا توجد ترشيحات لهذا المصدر.</p>')+'</section>';
  const campaignView = current => {
    const matches = data.candidates.map(item => suggested(item,current)).filter(Boolean).sort((a,b)=>b.matched.length-a.matched.length);
    return '<div class="recruitment-toolbar"><div><h2>'+esc(current.title)+'</h2><p>'+esc(current.job)+'</p></div>'+
      button('العودة للترشيحات','back')+(data.access.edit?button('تعديل المراحل','stages'):'')+'</div>'+
      '<div class="recruitment-opportunity"><section class="card"><h2>معايير الفرصة</h2><p>الفرع · '+esc(data.branches.find(branch=>branch.id===current.branch)?.name)+'</p><p>تاريخ الإغلاق · '+esc(dateText(current.deadline))+'</p><p>'+esc(current.criteria || 'جميع المتقدمين المتاحين')+'</p></section>'+
      '<section class="card"><h2>أسماء مقترحة من القاعدة</h2><div class="table-wrap"><table><thead><tr><th>الاسم</th><th>المصدر</th><th>سبب الاقتراح</th><th>المرحلة المقترحة</th></tr></thead><tbody>'+
      matches.map(({item,stage,matched,missing}) => '<tr><td>'+(data.access.edit?'<input type="checkbox" data-pick="'+esc(item.id)+'" aria-label="تحديد '+esc(item.name)+'"'+(selected.has(item.id)?' checked':'')+'> ':'')+
      '<button type="button" class="table-action" data-recruit="person" data-id="'+esc(item.id)+'">'+esc(item.name)+'</button></td><td>'+sources[item.source]+
      '</td><td>'+esc(matched.join(' · ') || 'مسجّل في القاعدة')+(missing.length?'<small>يحتاج تحقق: '+esc(missing.join(' · '))+'</small>':'')+'</td><td>'+esc(stageName(current.stages.find(value=>value.id===selected.get(item.id))??stage))+'</td></tr>').join('')+
      '</tbody></table></div>'+(matches.length?'':'<p class="empty">لا توجد أسماء مطابقة.</p>')+(data.access.edit?button('إضافة المحددين','add',true):'')+'</section></div>'+
      '<div class="recruitment-board">'+current.stages.map(stage=>'<section class="card"><h3>'+esc(stageName(stage))+'</h3>'+
      current.members.filter(member=>member.stage===stage.id).map(member=>'<button type="button" class="recruitment-person priority-'+esc(member.priority)+'" data-recruit="person" data-id="'+esc(member.candidateId)+'"><strong>'+esc(person(member.candidateId)?.name)+'</strong><small>أولوية '+esc(priorities[member.priority])+' · '+esc(outcomes[member.outcome])+'</small></button>').join('')+'</section>').join('')+'</div>';
  };
  function draw() {
    host.innerHTML = tabs(sources,source,'source')+tabs({pool:'قاعدة التوظيف',campaigns:'الترشيحات'},mode,'mode')+
      (mode==='pool'?pool():campaign()?campaignView(campaign()):list())+'<p role="alert" data-recruit-error></p>';
    const input = host.querySelector('[name=query]');
    if (input) {
      input.value = query;
      input.oninput = () => { query = input.value; host.querySelector('#recruitment-pool-table').innerHTML =
        poolTable(data.candidates.filter(item=>item.source===source&&lookup(item.name+' '+item.phone).includes(lookup(query)))); };
    }
    const add = host.querySelector('[data-recruit=add]');
    if(add) add.disabled = !selected.size;
  }
  host.onchange = event => {
    const id = event.target.dataset.pick;
    if (!id) return;
    if (event.target.checked) selected.set(id,suggested(person(id),campaign()).stage.id);
    else selected.delete(id);
    host.querySelector('[data-recruit=add]').disabled = !selected.size;
  };
  const form = html => '<form>'+html+'<p role="alert"></p>'+submit('حفظ')+'</form>';
  const details = item => {
    const current = campaign(), record = current?.members.find(member=>member.candidateId===item.id);
    const match = current && suggested(item,current);
    const reviews = history(item.id).map(({campaign:old,member})=>'<section class="card"><h3>'+esc(old.title)+'</h3><p>'+esc(outcomes[member.outcome])+'</p>'+
      member.reviews.map(review=>'<p><strong>'+esc(review.label||stageNames[review.stage])+'</strong> · '+esc(review.by)+' · '+esc(dateText(review.date))+
      '</p><p>'+esc([review.rating,review.note].filter(Boolean).join(' · '))+'</p>').join('')+'</section>').join('');
    const stages = Object.fromEntries(current?.stages.map(stage=>[stage.id,stageName(stage)])??[]);
    drawer('بطاقة '+item.name,'<p>'+esc(item.phone)+' · '+sources[item.source]+'</p><p>'+esc(personDetails(item).join(' · '))+'</p>'+
      '<h3>التقييمات السابقة</h3>'+(reviews||'<p class="hint">لا توجد تقييمات سابقة.</p>')+
      (match?'<section class="card"><h3>المرحلة المقترحة: '+esc(stageName(match.stage))+'</h3><p>'+esc(match.matched.join(' · '))+'</p>'+(match.missing.length?'<p>يحتاج تحقق: '+esc(match.missing.join(' · '))+'</p>':'')+'</section>':'')+
      (record && data.access.edit && !item.excluded?form('<label>المرحلة<select name="stage">'+options(stages,record.stage)+'</select></label><label>الأولوية<select name="priority">'+options(priorities,record.priority)+'</select></label>'+
      (data.access.decide?'<label>النتيجة<select name="outcome">'+options(outcomes,record.outcome)+'</select></label><label><input type="checkbox" name="excludeFuture"> استبعاد من الترشيحات المستقبلية</label>':'')+
      '<label>نتيجة التقييم<select name="rating">'+options({'':'—','اجتاز':'اجتاز','متقدم':'متقدم','مرتفع':'مرتفع','متوسط':'متوسط','منخفض':'منخفض'},'')+'</select></label><label>ملاحظات التقييم<textarea name="note" maxlength="1000"></textarea></label>'):
      match && data.access.edit?form('<label>مرحلة الدخول<select name="stage">'+options(stages,selected.get(item.id)??match.stage.id)+'</select></label>'):''),
      async values => {
        if (record) await update({operation:'review',campaignId,candidateId:item.id,outcome:record.outcome,...Object.fromEntries(values),excludeFuture:values.has('excludeFuture')});
        else selected.set(item.id,values.get('stage'));
      });
  };
  host.onclick = async event => {
    const control = event.target.closest('[data-recruit]');
    if (!control) return;
    const {recruit:action,id} = control.dataset;
    if (action==='source' || action==='mode') {
      if(action==='source') source=id; else mode=id;
      campaignId='';selected.clear();draw();
    } else if (action==='open' || action==='back') {
      campaignId=id??'';selected.clear();draw();
    } else if (action==='person') {
      details(person(id));
    } else if (action==='candidate') {
      drawer('إضافة شخص',form(field('name','الاسم',true)+field('phone','الجوال',true,'tel')+
        '<label>المصدر<select name="source">'+options(sources,source)+'</select></label>'+field('specialty','التخصص')+
        field('language','مستوى اللغة')+field('experience','الخبرة')+field('availability','التفرغ')),async values=>{
        await update({operation:'candidate',...Object.fromEntries(values)});source=values.get('source');query='';
      });
    } else if (action==='campaign') {
      drawer('ترشيح جديد',form(field('title','اسم الترشيح',true)+field('job','الوظيفة',true)+
        '<label>الفرع<select name="branch" required>'+options(Object.fromEntries(data.branches.map(item=>[item.id,item.name])))+'</select></label>'+
        field('deadline','تاريخ الإغلاق',true,'date')+'<label>معايير الفرصة<textarea name="criteria" maxlength="500" placeholder="مثال: تدريس، متقدم"></textarea></label>'),
        async values=>{await update({operation:'campaign',source,...Object.fromEntries(values)});campaignId=data.campaigns.at(-1).id;});
    } else if (action==='stages') {
      const row = stage => '<div class="recruitment-stage-edit" data-stage="'+esc(stage.id)+'"><input aria-label="اسم المرحلة" required maxlength="70" value="'+esc(stage.id?stageName(stage):'')+'"><button type="button" class="button secondary compact" data-up aria-label="نقل لأعلى">↑</button><button type="button" class="button secondary compact" data-remove aria-label="حذف">×</button></div>';
      drawer('تعديل مسار الترشيح',form('<div data-stages>'+campaign().stages.map(row).join('')+'</div><button type="button" class="button secondary" data-stage-new>إضافة مرحلة</button>'),
        async (_,element)=>update({operation:'stages',campaignId,stages:[...element.querySelectorAll('[data-stage]')].map(stage=>({id:stage.dataset.stage,label:stage.querySelector('input').value}))}));
      const dialog = document.querySelector('dialog.recruitment-drawer[open]');
      dialog.addEventListener('click',e=>{
        const stage=e.target.closest('[data-stage]');
        if(e.target.closest('[data-stage-new]')) dialog.querySelector('[data-stages]').insertAdjacentHTML('beforeend',row({id:''}));
        if(e.target.closest('[data-up]')&&stage.previousElementSibling) stage.previousElementSibling.before(stage);
        if(e.target.closest('[data-remove]')) stage.remove();
      });
    } else if (action==='add') {
      control.disabled=true;
      try { await update({operation:'add',campaignId,members:[...selected].map(([id,stage])=>({id,stage}))});selected.clear();draw(); }
      catch(error){host.querySelector('[data-recruit-error]').textContent=error.message;control.disabled=false;}
    }
  };
  draw();
}
