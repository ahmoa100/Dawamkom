import {xlsxRows, delimitedRows} from './employee-import.js';
import { dateText } from './date-format.js';

const candidateLabels = {
  name:'الاسم',phone:'الجوال',email:'البريد الإلكتروني',city:'المدينة',nationality:'الجنسية',age:'العمر',
  gender:'الجنس',maritalStatus:'الحالة الاجتماعية',drives:'هل يقود سيارة؟',children:'عدد الأطفال',
  experience:'سنوات الخبرة في المجال',employed:'هل هو على رأس العمل؟',mixedWork:'هل يستطيع العمل في مكان مختلط؟',
  specialty:'التخصص الجامعي',language:'مستوى اللغة الإنجليزية',availability:'التفرغ',accommodation:'هل لدى المتقدم إعاقة أو يحتاج إلى تهيئة؟',
};
const aliases = {
  name:['اسم الباحث عن العمل','اسم المتقدم على التدريب','الإسم الثلاثي','اسم المتقدم','name'],
  phone:['رقم التواصل','رقم الجوال','رقم للتواصل مبتدئا ب 05','mobile','phone'],
  city:['مدينة الباحث عن العمل','هل تسكن/ين مدينة تبوك','city'],
  specialty:['اسم التخصص','التخصص العام','ماهو تخصصك الجامعي'],
  experience:['سنوات الخبرة','كم عدد سنين الخبرة في مجالك؟'],
  drives:['هل تقود/ين سيارة'],children:['كم عدد الأطفال؟'],
  employed:['على رأس عمل','هل انت على رأس العمل حاليا'],
  mixedWork:['هل تستطيع/ين العمل في مكان مختلط'],
  language:['اللغات','مستوى اللغة الإنجليزية "1 للمستوى المنخفض, 5 للمستوى المتقدم"'],
  accommodation:['حالة الإعاقة','هل المتقدم من ذوي الإحتياجات الخاصة؟'],
};
const normalizeHeader = value => lookup(value).replace(/[\u064b-\u065f\u0640]/g,'').replace(/[ة]/g,'ه').replace(/[^\p{L}\p{N}]/gu,'');
const phoneKey = phone => String(phone??'').normalize('NFKC').replace(/[٠-٩۰-۹]/g,digit=>String(digit.charCodeAt(0)%16)).replace(/[^0-9]/g,'').replace(/^(?:00966|966|0)(?=5\d{8}$)/,'');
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
let source = 'jadarat', mode = 'landing', campaignId = '', query = '';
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
  const sources = ()=>data.sources;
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
    '<button type="button" class="button secondary" data-recruit="'+action+'" data-id="'+id+'" aria-pressed="'+(id===chosen)+'">'+esc(label)+'</button>').join('')+'</div>';
  const pool = () => {
    const people = data.candidates.filter(item => item.source === source && lookup(item.name+' '+item.phone).includes(lookup(query)));
    return '<section class="card"><div class="recruitment-toolbar recruitment-pool-toolbar">'+field('query','بحث بالاسم أو الجوال',false,'search')+
      (data.access.edit?'<div class="recruitment-pool-actions">'+button('إضافة شخص','candidate',true)+button('إضافة من ملف','import')+'</div>':'')+'</div><div id="recruitment-pool-table">'+poolTable(people)+'</div></section>';
  };
  const poolTable = people => '<div class="table-wrap"><table><thead><tr><th>الاسم</th><th>المصدر</th><th>تاريخ التسجيل</th><th>المدينة</th></tr></thead><tbody>'+
    people.map(item => '<tr><td><button type="button" class="table-action" data-recruit="person" data-id="'+esc(item.id)+'">'+esc(item.name)+'</button></td><td>'+esc(sources()[item.source])+'</td><td>'+esc(dateText(item.createdOn))+'</td><td>'+
    esc(item.city || 'غير مذكور')+'</td></tr>').join('')+
    '</tbody></table></div>'+(people.length?'':'<p class="empty">لا توجد أسماء مطابقة.</p>');
  const list = () => '<section class="card"><div class="recruitment-toolbar"><h2>الترشيحات</h2>'+
    (data.access.edit?button('ترشيح جديد','campaign',true):'')+'</div>'+campaignsForSource().map(item =>
    '<button class="recruitment-campaign button secondary" type="button" data-recruit="open" data-id="'+esc(item.id)+'"><strong>'+esc(item.title)+'</strong><span>'+esc(item.job)+' · '+esc(dateText(item.deadline))+' · '+item.members.length+' متقدم</span></button>').join('')+
    (campaignsForSource().length?'':'<p class="empty">لا توجد ترشيحات لهذا المصدر.</p>')+'</section>';
  const campaignView = current => {
    const matches = data.candidates.map(item => suggested(item,current)).filter(Boolean).sort((a,b)=>b.matched.length-a.matched.length);
    return '<div class="recruitment-toolbar"><div><h2>'+esc(current.title)+'</h2><p>'+esc(current.job)+'</p></div>'+
      (data.access.edit?button('تعديل المراحل','stages'):'')+'</div>'+
      '<div class="recruitment-opportunity"><section class="card"><h2>معايير الفرصة</h2><p>الفرع · '+esc(current.branch==='all'?'كل الفروع':data.branches.find(branch=>branch.id===current.branch)?.name)+'</p><p>تاريخ الإغلاق · '+esc(dateText(current.deadline))+'</p><p>'+esc(current.criteria || 'جميع المتقدمين المتاحين')+'</p></section>'+
      '<section class="card"><h2>أسماء مقترحة من القاعدة</h2><div class="table-wrap"><table><thead><tr><th>الاسم</th><th>المصدر</th><th>سبب الاقتراح</th><th>المرحلة المقترحة</th></tr></thead><tbody>'+
      matches.map(({item,stage,matched,missing}) => '<tr><td>'+(data.access.edit?'<input type="checkbox" data-pick="'+esc(item.id)+'" aria-label="تحديد '+esc(item.name)+'"'+(selected.has(item.id)?' checked':'')+'> ':'')+
      '<button type="button" class="table-action" data-recruit="person" data-id="'+esc(item.id)+'">'+esc(item.name)+'</button></td><td>'+esc(sources()[item.source])+
      '</td><td>'+esc(matched.join(' · ') || 'مسجّل في القاعدة')+(missing.length?'<small>يحتاج تحقق: '+esc(missing.join(' · '))+'</small>':'')+'</td><td>'+esc(stageName(current.stages.find(value=>value.id===selected.get(item.id))??stage))+'</td></tr>').join('')+
      '</tbody></table></div>'+(matches.length?'':'<p class="empty">لا توجد أسماء مطابقة.</p>')+(data.access.edit?button('إضافة المحددين','add',true):'')+'</section></div>'+
      '<div class="recruitment-board">'+current.stages.map(stage=>'<section class="card"><h3>'+esc(stageName(stage))+'</h3>'+
      current.members.filter(member=>member.stage===stage.id).map(member=>'<button type="button" class="recruitment-person priority-'+esc(member.priority)+'" data-recruit="person" data-id="'+esc(member.candidateId)+'"><strong>'+esc(person(member.candidateId)?.name)+'</strong><small>أولوية '+esc(priorities[member.priority])+' · '+esc(outcomes[member.outcome])+'</small></button>').join('')+'</section>').join('')+'</div>';
  };
  function draw() {
    const home = '<div class="settings-grid recruitment-home">'+[
      ['pool','مصادر المتقدمين',Object.values(sources()).slice(0,3).join(' · ')],
      ['campaigns','الترشيحات','إنشاء ترشيح ومتابعة مراحله'],
      ['criteria','معايير الاختيار','المعايير المستخدمة في الترشيحات'],
    ].map(([id,title,description])=>'<button type="button" class="settings-tile" data-recruit="mode" data-id="'+id+'"><span><strong>'+title+'</strong><span class="hint">'+esc(description)+'</span></span></button>').join('')+'</div>';
    const section = {pool:'مصادر المتقدمين',campaigns:'الترشيحات',criteria:'معايير الاختيار'}[mode];
    const current = mode==='campaigns' ? campaign() : null;
    const divider = '<span aria-hidden="true">‹</span>';
    const back = section ? '<nav class="recruitment-breadcrumbs" aria-label="مسار التوظيف">' +
      '<button type="button" data-recruit="home">التوظيف</button>' + divider +
      (current ? '<button type="button" data-recruit="back">الترشيحات</button>' + divider +
        '<span aria-current="page">'+esc(current.title)+'</span>' : '<span aria-current="page">'+section+'</span>') +
      '</nav>' : '';
    const sourcesBar = (mode==='pool'||mode==='campaigns') ? '<div class="recruitment-toolbar">'+tabs(sources(),source,'source')+
      (mode==='pool'&&data.access.edit?button('+','new-source'):'')+'</div>' : '';
    const criteria = '<section class="card"><h2>معايير الاختيار</h2><p>'+esc(data.criteria || 'لم تُضف معايير بعد.')+'</p>'+
      (data.access.edit?button('تعديل المعايير','edit-criteria',true):'')+'</section>';
    host.innerHTML = back+sourcesBar+
      (mode==='landing'?home:mode==='criteria'?criteria:mode==='pool'?pool():campaign()?campaignView(campaign()):list())+'<p role="alert" data-recruit-error></p>';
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
    drawer('بطاقة '+item.name,'<p>'+esc(item.phone)+' · '+esc(sources()[item.source])+'</p><p>'+esc(personDetails(item).join(' · '))+'</p>'+
      '<dl class="request-detail-fields">'+Object.entries(candidateLabels).filter(([key])=>
        !['name','phone'].includes(key)&&(key!=='accommodation'||data.access.edit)).map(([key,label])=>
          '<div><dt>'+label+'</dt><dd>'+esc(item[key] || 'غير مذكور')+'</dd></div>').join('')+
      '</dl><h3>التقييمات السابقة</h3>'+(reviews||'<p class="hint">لا توجد تقييمات سابقة.</p>')+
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
  const openImport = () => {
    drawer('إضافة من ملف · '+sources()[source],form('<label>ملف Excel أو CSV<input type="file" accept=".xlsx,.csv,.tsv" required></label><div data-import-sheets></div><div data-import-mapping></div><div data-import-results></div>'),async (_,element)=>{
      const chosen=[...(dialog.recruitmentSelected??[])].map(index=>rows[index]);
      if(!chosen.length||chosen.length>100) throw new Error('حدد من ١ إلى ١٠٠ اسم للحفظ.');
      await update({operation:'import',source,rows:chosen});
    });
    const dialog=document.querySelector('dialog.recruitment-drawer[open]');
    const file=dialog.querySelector('[type=file]'), sheetHost=dialog.querySelector('[data-import-sheets]'),
      mappingHost=dialog.querySelector('[data-import-mapping]'), results=dialog.querySelector('[data-import-results]'),
      error=dialog.querySelector('[role=alert]'), save=dialog.querySelector('[type=submit]');
    let rows=[], revision=0;
    save.disabled=true;
    const prepare = raw => {
      const headers=raw[0]??[];
      if(!headers.length) throw new Error('الورقة فارغة.');
      const columnOptions=Object.fromEntries([['','تجاهل'],...Array.from(headers,(header,i)=>[String(i),header||'عمود '+(i+1)])]);
      let remembered={};
      try { remembered=JSON.parse(localStorage.getItem('dawamkom-recruit-import-'+source)??'{}'); } catch {}
      mappingHost.innerHTML='<details><summary>مطابقة الأعمدة</summary>'+Object.entries(candidateLabels).map(([key,label])=>{
        const names=[label,...(aliases[key]??[])].map(normalizeHeader);
        const stored=headers.indexOf(remembered[key]);
        const index=stored>=0?stored:headers.findIndex(header=>names.includes(normalizeHeader(header)));
        return '<label>'+label+'<select data-field="'+key+'">'+options(columnOptions,index>=0?String(index):'')+'</select></label>';
      }).join('')+'<button type="button" class="button secondary" data-remember>حفظ المطابقة لهذا المصدر</button></details>';
      const mapping=()=>Object.fromEntries([...mappingHost.querySelectorAll('select')].map(select=>[select.dataset.field,select.value]));
      const refresh=()=>{
        const columns=mapping(), existing=new Set(data.candidates.map(item=>phoneKey(item.phone)));
        let duplicates=0, invalid=0;
        rows=[];
        for(const row of raw.slice(1)){
          const candidate=Object.fromEntries(Object.entries(columns).filter(([,index])=>index!=='').map(([key,index])=>[key,String(row[Number(index)]??'').trim()]));
          if(normalizeHeader(headers[Number(columns.city)])===normalizeHeader('هل تسكن/ين مدينة تبوك')){
            candidate.city=/^(نعم|yes)$/i.test(candidate.city)?'تبوك':'';
          }
          const key=phoneKey(candidate.phone);
          if(!candidate.name||key.length<8||key.length>15){invalid++;continue;}
          if(existing.has(key)){duplicates++;continue;}
          existing.add(key);
          rows.push(candidate);
        }
        const perPage=100;
        let page=0;
        const checked=new Set();
        const drawPage=()=>{
          results.innerHTML='<p>'+rows.length+' جاهز · '+duplicates+' مكرر · '+invalid+' يحتاج تصحيح</p>'+
            (rows.length>perPage?'<div class="recruitment-toolbar"><button type="button" data-prev '+(!page?'disabled':'')+'>السابق</button><span>'+(page+1)+' / '+Math.ceil(rows.length/perPage)+'</span><button type="button" data-next '+((page+1)*perPage>=rows.length?'disabled':'')+'>التالي</button></div>':'')+
            '<div class="recruit-import-preview">'+rows.slice(page*perPage,(page+1)*perPage).map((item,i)=>{
              const index=page*perPage+i;
              return '<label><input type="checkbox" value="'+index+'" data-import-row'+(checked.has(index)?' checked':'')+'> '+esc(item.name)+' · '+esc(item.phone)+'</label>';
            }).join('')+'</div>';
          results.querySelector('[data-prev]')?.addEventListener('click',()=>{page--;drawPage();});
          results.querySelector('[data-next]')?.addEventListener('click',()=>{page++;drawPage();});
          for(const input of results.querySelectorAll('[data-import-row]'))input.onchange=()=>{if(input.checked)checked.add(Number(input.value));else checked.delete(Number(input.value));save.disabled=!checked.size||checked.size>100;};
        };
        save.disabled=true;drawPage();
        dialog.recruitmentSelected=checked;
      };
      mappingHost.onchange=refresh;
      mappingHost.querySelector('[data-remember]').onclick=()=>{
        try {localStorage.setItem('dawamkom-recruit-import-'+source,JSON.stringify(Object.fromEntries(Object.entries(mapping()).filter(([,index])=>index!=='').map(([key,index])=>[key,headers[Number(index)]]))));
          error.textContent='تم حفظ المطابقة على هذا المتصفح.';
        } catch {error.textContent='تعذر حفظ المطابقة على هذا المتصفح.';}
      };
      refresh();
      if(!rows.length) mappingHost.querySelector('details').open=true;
    };
    file.onchange=async()=>{
      const current=++revision, chosen=file.files[0];save.disabled=true;error.textContent='';results.replaceChildren();mappingHost.replaceChildren();sheetHost.replaceChildren();
      if(!chosen)return;
      try{
        if(chosen.size>20*1024*1024) throw new Error('الحد الأعلى للملف ٢٠ ميجابايت.');
        if(/\.xlsx$/i.test(chosen.name)){
          const sheets=await xlsxRows(chosen,{metadata:true});
          if(!sheets.length)throw new Error('لم نجد أوراقًا في الملف.');
          if(current!==revision)return;
          sheetHost.innerHTML='<label>الورقة<select>'+options(Object.fromEntries(sheets.map(item=>[item.path,item.name])))+'</select></label>';
          const select=sheetHost.querySelector('select');
          const read=async()=>{const rev=++revision;save.disabled=true;mappingHost.replaceChildren();results.replaceChildren();try{
            const raw=await xlsxRows(chosen,{worksheet:select.value,rowLimit:25001,xmlLimit:48*1024*1024});
            if(rev===revision)prepare(raw);
          }catch(e){if(rev===revision)error.textContent=e.message;}};
          select.onchange=read;await read();
        }else{
          const raw=delimitedRows(await chosen.text());
          if(current===revision)prepare(raw);
        }
      }catch(e){if(current===revision)error.textContent=e.message;}
    };
  };
  host.onclick = async event => {
    const control = event.target.closest('[data-recruit]');
    if (!control) return;
    const {recruit:action,id} = control.dataset;
    if(action==='home'){mode='landing';campaignId='';selected.clear();draw();}
    else if(action==='new-source'){drawer('إضافة مصدر',form(field('label','اسم المصدر',true)),async values=>{await update({operation:'source',label:values.get('label')});source=Object.keys(data.sources).at(-1);});}
    else if(action==='edit-criteria'){drawer('معايير الاختيار',form('<label>المعايير الافتراضية<textarea name="criteria" maxlength="500">'+esc(data.criteria)+'</textarea></label>'),async values=>update({operation:'criteria',criteria:values.get('criteria')}));}
    else if (action==='source' || action==='mode') {
      if(action==='source') source=id; else mode=id;
      campaignId='';selected.clear();draw();
    } else if (action==='open' || action==='back') {
      campaignId=id??'';selected.clear();draw();
    } else if (action==='person') {
      details(person(id));
    } else if (action==='import') {
      openImport();
    } else if (action==='candidate') {
      drawer('إضافة شخص',form(field('name','الاسم',true)+field('phone','الجوال',true,'tel')+
        '<label>المصدر<select name="source">'+options(sources(),source)+'</select></label>'+Object.entries(candidateLabels).filter(([key])=>!['name','phone'].includes(key)).map(([key,label])=>field(key,label)).join('')),async values=>{
        await update({operation:'candidate',...Object.fromEntries(values)});source=values.get('source');query='';
      });
    } else if (action==='campaign') {
      drawer('ترشيح جديد',form(field('title','اسم الترشيح',true)+field('job','الوظيفة',true)+
        '<label>الفرع<select name="branch" required>'+options({all:'كل الفروع',...Object.fromEntries(data.branches.map(item=>[item.id,item.name]))},data.branches[0]?.id??'all')+'</select></label>'+
        field('deadline','تاريخ الإغلاق',true,'date')+'<label>معايير الفرصة<textarea name="criteria" maxlength="500" placeholder="مثال: تدريس، متقدم">'+esc(data.criteria)+'</textarea></label>'),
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
