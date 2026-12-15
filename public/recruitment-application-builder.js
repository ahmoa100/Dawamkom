import { escapeHtml as esc } from './employee-experience.js';
import { applicationFields, applicationQuestionLimit, applicationShortPath, enabledApplicationFields, renderApplicationPage } from './recruitment-application-page.js';
import { beginSaveControl } from './background-save.js';
import { icon } from './ux.js';

const types = {short:'نص قصير',long:'نص طويل',yesNo:'نعم أو لا',choice:'اختيار إجابة واحدة',multiple:'اختيار عدة إجابات'};
const date = new Intl.DateTimeFormat('ar-SA-u-ca-gregory',{dateStyle:'medium',timeZone:'UTC'});
const formatDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) ? date.format(new Date(value+'T00:00:00Z')) : '';
const creationDate = new Intl.DateTimeFormat('ar-SA-u-ca-gregory',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Riyadh'});
const number = new Intl.NumberFormat('ar-SA');

export function applicationFormCards(campaigns, canEdit, companyPrefix, feedback='') {
  const cards = campaigns.filter(item => item.applicationForm).map(item => {
    const form = item.applicationForm;
    const id = esc(item.id);
    const url = form.active ? new URL(applicationShortPath(form.id),location.origin).href : '';
    const dateLabel = form.createdAt && Number.isFinite(Date.parse(form.createdAt))
      ? '<time datetime="'+esc(form.createdAt)+'">'+esc(creationDate.format(new Date(form.createdAt)))+'</time>'
      : '<span class="hint">غير مسجّل</span>';
    const action=(name,verb,glyph)=>'<button type="button" class="button secondary job-form-card-icon" data-recruit="'+verb+
      '" data-id="'+id+'" title="'+name+'" aria-label="'+name+'">'+icon(glyph)+'</button>';
    return '<article class="job-form-card"><div class="job-form-card-title">'+
      '<span class="badge '+(form.active?'green':'neutral')+'">'+(form.active?'يستقبل طلبات':'متوقف')+'</span>'+
      '<div class="job-form-card-tools">'+(url?action('نسخ الرابط','copy-application-link','copy'):'')+
      (canEdit?action('حذف النموذج','delete-application-form','trash'):'')+'</div></div>'+
      '<div class="job-form-card-info"><h3>'+esc(form.title)+'</h3><p>'+esc(item.job || item.title)+'</p></div>'+
      '<p class="job-form-created"><span>تاريخ الإنشاء</span> '+dateLabel+'</p>'+
      '<footer class="job-form-card-footer"><span>'+number.format(form.submissionCount)+' طلب</span>'+
      '<div class="job-form-card-links">'+(canEdit?'<button type="button" data-recruit="edit-application-form" data-id="'+id+'">تعديل</button>':'')+
      (url?'<a href="'+esc(url)+'" target="_blank" rel="noopener">فتح النموذج</a>':'')+
      '</div></footer><div class="job-form-card-feedback" data-job-form-status role="status" hidden></div></article>';
  });
  return '<section class="job-forms-list"><header class="stitch-page-header"><div class="stitch-heading"><h1>نماذج التقديم</h1></div>'+
    (canEdit ? '<button type="button" data-recruit="edit-application-form" class="button primary">إنشاء نموذج تقديم</button>' : '')+
    '</header>'+(feedback?'<p class="job-forms-feedback" role="status">'+esc(feedback)+'</p>':'')+
    (cards.length ? '<div class="job-forms-grid">'+cards.join('')+'</div>' : '<p class="card hint">لا توجد نماذج تقديم بعد.</p>')+'</section>';
}

function basicFieldsMarkup(existing) {
  const current=new Set(enabledApplicationFields(existing));
  const fields=Object.entries(applicationFields);
  return '<div class="job-builder-basics">'+fields.map(([key,label])=>'<article data-base-field="'+key+'"'+
    (current.has(key)?'':' hidden')+'><div><strong>'+label+'</strong><small>'+'مطلوب'+'</small></div>'+
    '<button class="button secondary compact job-builder-remove" type="button" data-remove-base="'+key+'" aria-label="حذف '+label+'">حذف</button></article>').join('')+'</div>'+
    '<details class="job-builder-disclosure job-builder-base-restore" data-restore-basics'+(current.size===fields.length?' hidden':'')+
    '><summary>إضافة حقل أساسي</summary><div class="job-form-actions">'+fields.map(([key,label])=>
    '<button type="button" class="button secondary compact" data-add-base="'+key+'"'+(current.has(key)?' hidden':'')+'>'+label+'</button>').join('')+'</div></details>';
}

function editorMarkup(campaigns, selected, existing, title) {
  const eligible=campaigns.filter(item=>selected ? item.id===selected : !item.applicationForm);
  const previous=campaigns.filter(item=>item.applicationForm&&item.id!==selected);
  return '<form class="job-builder-layout" novalidate><header class="job-builder-header">'+
    '<div class="job-builder-header-inner"><div class="job-builder-heading">'+
    '<button type="button" class="button secondary job-builder-back" data-editor-close aria-label="العودة إلى التوظيف"><span aria-hidden="true">→</span></button>'+
    '<div><p>نماذج التقديم</p><h1 id="job-builder-title">'+title+'</h1></div></div>'+
    '<div class="job-builder-toolbar"><span class="ux-unsaved" role="status">تغييرات غير محفوظة</span>'+
    '<button class="button secondary" type="button" data-preview-application>معاينة بالجوال</button>'+
    '<button class="button primary" type="submit">حفظ النموذج</button></div></div></header>'+
    '<div class="job-builder-scroll"><div class="job-builder-content">'+
    '<div class="job-builder-main"><p class="job-builder-error" role="alert"></p>'+
    '<section class="job-builder-card job-builder-details"><h2>تفاصيل النموذج</h2><div class="job-builder-columns">'+
    '<label>الترشيح<select name="campaignId" aria-label="الترشيح" required '+(selected?'disabled':'')+'><option value="">اختر الترشيح</option>'+
    eligible.map(item=>'<option value="'+esc(item.id)+'"'+(item.id===selected?' selected':'')+'>'+esc(item.title)+'</option>').join('')+
    '</select></label>'+
    '<label>عنوان النموذج<input name="title" maxlength="120" required placeholder="مثل التقديم على موظف استقبال" value="'+esc(existing?.title??'')+'"></label></div>'+
    '<details class="job-builder-disclosure"'+(existing?.introduction?' open':'')+'><summary>وصف للمتقدم <small>اختياري</small></summary>'+
    '<textarea name="introduction" aria-label="وصف للمتقدم" rows="3" maxlength="600" placeholder="أضف تفاصيل يحتاجها المتقدم قبل البدء">'+
    esc(existing?.introduction??'')+'</textarea></details></section>'+
    '<section class="job-builder-questions" aria-labelledby="job-builder-questions-title"><div class="job-builder-section-heading">'+
    '<h2 id="job-builder-questions-title">أسئلة التقديم</h2><button class="button secondary" type="button" data-add-question>'+
    '<span aria-hidden="true">＋</span> إضافة سؤال</button></div>'+
    basicFieldsMarkup(existing)+
    '<p class="job-builder-empty" data-empty-questions>أضف الأسئلة التي يحتاجها فريقك لهذا الشاغر.</p>'+
    '<div data-job-form-questions></div><div class="job-builder-undo" data-question-undo hidden>'+
    '<span role="status">تمت إزالة السؤال.</span><button class="button secondary compact" type="button" data-undo-question>تراجع</button></div></section></div>'+
    '<aside class="job-builder-aside" aria-label="أدوات النموذج">'+
    '<section class="job-builder-card job-builder-publish"><h2>رابط التقديم</h2>'+
    '<label class="job-builder-switch"><span>استقبال الطلبات</span><input type="checkbox" role="switch" name="active" '+
    (existing?.active??true?'checked':'')+'><span class="job-builder-switch-track" aria-hidden="true"></span></label>'+
    '<p data-publish-hint></p></section>'+
    '<section class="job-builder-card job-builder-info"><h2>معلومات عامة</h2>'+
    '<p>تظهر للمتقدم عند الضغط على زر «يرجى القراءة أولاً» في صفحة التقديم.</p>'+
    '<textarea name="generalInfo" aria-label="معلومات عامة" rows="8" maxlength="3000" placeholder="مثل ساعات العمل، الراتب، المزايا، أو شروط التقديم">'+
    esc(existing?.generalInfo??'')+'</textarea></section>'+
    (previous.length?'<details class="job-builder-card job-builder-copy"><summary>نسخ من نموذج سابق</summary><label>'+
      '<span class="visually-hidden">نموذج سابق</span><select data-copy-application><option value="">اختر نموذجًا</option>'+
      previous.map(item=>'<option value="'+esc(item.id)+'">'+esc(item.applicationForm.title)+'</option>').join('')+
      '</select></label><button class="button secondary compact" type="button" data-copy-questions disabled>نسخ الأسئلة</button>'+
      '<p data-copy-questions-status role="status"></p></details>':'')+'</aside></div></div></form>';
}

export function openApplicationEditor({campaigns,selected,existing,loadForm,save,afterSave,trigger}) {
  const dialog=document.createElement('dialog');
  dialog.id='recruitment-application-editor';
  dialog.className='job-builder';
  dialog.setAttribute('aria-labelledby','job-builder-title');
  const title=existing?'تعديل نموذج التقديم':'إنشاء نموذج تقديم';
  dialog.innerHTML=editorMarkup(campaigns,selected,existing,title);
  const form=dialog.querySelector('form');
  const submit=form.querySelector('[type=submit]');
  const close=form.querySelector('[data-editor-close]');
  const alert=form.querySelector('[role=alert]');
  const scroll=form.querySelector('.job-builder-scroll');
  const fields=initializeApplicationEditor(form,campaigns,selected,existing,loadForm);
  let saving=false;
  close.onclick=()=>{if(!saving)dialog.close();};
  dialog.addEventListener('cancel',event=>{if(saving)event.preventDefault();});
  dialog.addEventListener('close',()=>{
    dialog.remove();
    if(trigger?.isConnected)trigger.focus();
  },{once:true});
  form.onsubmit=async event=>{
    event.preventDefault();
    if(saving||fields.copying()||!validateEditor(form))return;
    const finish=beginSaveControl(submit);
    if(!finish)return;
    const values=applicationEditorValues(form,selected);
    saving=true;
    form.setAttribute('aria-busy','true');
    scroll.inert=true;
    close.disabled=true;
    fields.preview.disabled=true;
    submit.textContent='جارٍ الحفظ…';
    alert.textContent='';
    try {
      await save({...values,formId:existing?.id??null,formVersion:existing?.version??null});
      delete form.dataset.uxDirty;
      dialog.close();
      afterSave(values);
    } catch(error) {
      alert.textContent=/[؀-ۿ]/u.test(error.message)?error.message:'تعذّر حفظ النموذج. حاول مرة أخرى.';
      scroll.scrollTo({top:0,behavior:'instant'});
    } finally {
      saving=false;
      close.disabled=false;
      scroll.inert=false;
      fields.preview.disabled=false;
      submit.textContent='حفظ النموذج';
      form.removeAttribute('aria-busy');
      finish();
    }
  };
  document.body.append(dialog);
  dialog.showModal();
  (selected?form.elements.title:form.elements.campaignId).focus({preventScroll:true});
}

function validateEditor(form) {
  const invalid=[...form.elements].find(control=>control.willValidate&&!control.validity.valid);
  if(!invalid) {
    if(form.querySelector('[data-base-field]:not([hidden]),.job-form-question'))return true;
    form.querySelector('[role=alert]').textContent='أضف حقلًا أو سؤالًا واحدًا على الأقل.';
    form.querySelector('[data-add-question]').focus();
    return false;
  }
  let ancestor=invalid.parentElement;
  while(ancestor&&ancestor!==form){
    if(ancestor instanceof HTMLDetailsElement)ancestor.open=true;
    ancestor=ancestor.parentElement;
  }
  invalid.reportValidity();
  return false;
}

function initializeApplicationEditor(form, campaigns, selected, existing, loadForm) {
  const container=form.querySelector('[data-job-form-questions]');
  const add=form.querySelector('[data-add-question]');
  const preview=form.querySelector('[data-preview-application]');
  const copySelect=form.querySelector('[data-copy-application]');
  const copyButton=form.querySelector('[data-copy-questions]');
  const undo=form.querySelector('[data-question-undo]');
  const empty=form.querySelector('[data-empty-questions]');
  const active=form.elements.active;
  const title=form.elements.title;
  const updatePublishHint=()=>{
    form.querySelector('[data-publish-hint]').textContent=active.checked
      ? (existing?.active?'يستقبل الرابط الطلبات الآن.':'يستقبل الرابط الطلبات بعد الحفظ.')
      : (existing?.active?'يتوقف استقبال الطلبات بعد الحفظ.':'الرابط متوقف.');
  };
  active.addEventListener('change',updatePublishHint);
  updatePublishHint();
  const dirty=()=>form.dispatchEvent(new Event('input',{bubbles:true}));
  const restoreBasics=form.querySelector('[data-restore-basics]');
  const setBasic=(key,enabled)=>{
    const row=form.querySelector('[data-base-field='+key+']');
    const restore=form.querySelector('[data-add-base='+key+']');
    row.hidden=!enabled;
    restore.hidden=enabled;
    restoreBasics.hidden=!restoreBasics.querySelector('[data-add-base]:not([hidden])');
    if(restoreBasics.hidden)restoreBasics.open=false;
    if(enabled)row.querySelector('button').focus();
    else restoreBasics.querySelector('summary').focus();
    const alert=form.querySelector('[role=alert]');
    if(alert.textContent==='أضف حقلًا أو سؤالًا واحدًا على الأقل.')alert.textContent='';
    updateQuestionList();
    dirty();
  };
  for(const button of form.querySelectorAll('[data-remove-base]'))button.onclick=()=>setBasic(button.dataset.removeBase,false);
  for(const button of form.querySelectorAll('[data-add-base]'))button.onclick=()=>setBasic(button.dataset.addBase,true);
  let removed, copying=false, suggestedTitle='';
  const updateQuestionList=()=>{
    const full=container.children.length>=applicationQuestionLimit;
    add.disabled=full||copying;
    add.title=full?'الحد الأقصى '+number.format(applicationQuestionLimit)+' سؤالًا':'';
    empty.hidden=container.children.length>0||Boolean(form.querySelector('[data-base-field]:not([hidden])'));
    const parents=[];
    for(const row of container.children) {
      row.querySelector('[data-duplicate-question]').disabled=full||copying;
      const question=readQuestion(row);
      const parent=row.querySelector('[name=conditionQuestion]');
      const condition=row.querySelector('[name=conditionValue]');
      const parentRow=parents.find(item=>item.id===row.dataset.conditionQuestion);
      parent.replaceChildren(new Option('دائمًا',''),...parents.map(item=>new Option(item.label,item.id)));
      parent.value=parentRow?.id??'';
      parent.disabled=!parents.length;
      row.querySelector('[data-condition-options]').hidden=!parents.length;
      condition.replaceChildren(new Option('اختر الإجابة',''),...(parentRow?.options??[]).map(value=>new Option(value,value)));
      condition.value=(parentRow?.options??[]).includes(row.dataset.conditionValue)?row.dataset.conditionValue:'';
      condition.disabled=!parentRow;
      condition.required=Boolean(parentRow);
      condition.closest('label').hidden=!parentRow;
      row.querySelector('[data-question-heading]').textContent=question.label.trim()||'سؤال جديد';
      row.querySelector('[data-question-meta]').textContent=[types[question.type],question.required?'مطلوب':'اختياري',parentRow?'حسب الإجابة':''].filter(Boolean).join(' · ');
      const options=question.type==='yesNo'?['نعم','لا']:question.options;
      if(['yesNo','choice'].includes(question.type)&&options.length)parents.push({id:question.id,label:question.label.trim()||'السؤال السابق',options});
    }
  };
  const append=(question={},before=null)=>{
    const row=createQuestion(question,{refresh:updateQuestionList,dirty,duplicate:source=>{
      if(container.children.length>=applicationQuestionLimit)return;
      const {id,...copy}=readQuestion(source);
      const duplicateRow=append(copy,source.nextElementSibling);
      duplicateRow.open=true;
      duplicateRow.querySelector('[name=question]').focus();
      dirty();
    },remove:source=>{
      removed={source,next:source.nextElementSibling};
      source.remove();
      undo.hidden=false;
      updateQuestionList();
      dirty();
      add.focus();
    }});
    container.insertBefore(row,before);
    updateQuestionList();
    return row;
  };
  const addQuestion=(question={})=>{
    const row=append(question);
    row.open=true;
    row.querySelector('[name=question]').focus();
    dirty();
  };
  for(const question of existing?.questions??[])append(question);
  if(container.firstElementChild)container.firstElementChild.open=true;
  updateQuestionList();
  add.onclick=()=>addQuestion();
  undo.querySelector('button').onclick=()=>{
    if(!removed)return;
    const {source,next}=removed;
    if(container.children.length>=applicationQuestionLimit) {
      form.querySelector('[role=alert]').textContent='احذف سؤالًا أولًا لاسترجاع السؤال السابق.';
      return;
    }
    container.insertBefore(source,next?.parentElement===container?next:null);
    source.open=true;
    source.querySelector('[name=question]').focus();
    removed=null;
    undo.hidden=true;
    updateQuestionList();
    dirty();
  };
  const suggestTitle=()=>{
    const campaign=campaigns.find(item=>item.id===(selected||form.elements.campaignId.value));
    if(!title.value.trim()||title.value===suggestedTitle){
      suggestedTitle=campaign?'التقديم على '+(campaign.job||campaign.title):'';
      title.value=suggestedTitle;
    }
  };
  form.elements.campaignId.onchange=suggestTitle;
  suggestTitle();

  if(copySelect){
    const copyStatus=form.querySelector('[data-copy-questions-status]');
    copySelect.onchange=()=>{
      copyStatus.textContent='';
      copyButton.textContent='نسخ الأسئلة';
      copyButton.disabled=!copySelect.value;
    };
    copyButton.onclick=async()=>{
      const campaign=copySelect.value;
      if(!campaign||copying)return;
      if(container.children.length&&copyButton.textContent==='نسخ الأسئلة'){
        copyButton.textContent='استبدال الأسئلة الحالية';
        copyStatus.textContent='سيحلّ النموذج المختار محلّ أسئلتك الحالية.';
        return;
      }
      copying=true;
      container.inert=true;
      copyStatus.textContent='جارٍ نسخ الأسئلة…';
      preview.disabled=copySelect.disabled=copyButton.disabled=true;
      const submit=form.querySelector('[type=submit]');
      submit.disabled=true;
      updateQuestionList();
      try {
        const source=await loadForm(campaign);
        if(!form.isConnected)return;
        if(!source)throw Error('هذا النموذج غير متاح.');
        container.replaceChildren();
        removed=null;
        undo.hidden=true;
        for(const question of source.questions)append(question);
        copyStatus.textContent='تم نسخ الأسئلة.';
        copySelect.value='';
        dirty();
      }catch(error){
        copyStatus.textContent=error.message;
      }finally{
        copying=false;
        container.inert=false;
        copyButton.textContent='نسخ الأسئلة';
        preview.disabled=copySelect.disabled=submit.disabled=false;
        copyButton.disabled=!copySelect.value;
        updateQuestionList();
      }
    };
  }
  preview.onclick=()=>{
    if(!validateEditor(form))return;
    const values=applicationEditorValues(form,selected);
    const campaign=campaigns.find(item=>item.id===values.campaignId);
    const dialog=document.createElement('dialog');
    dialog.className='job-phone-preview';
    dialog.setAttribute('aria-label','معاينة نموذج التقديم بالجوال');
    dialog.innerHTML='<header><h2>معاينة بالجوال</h2><button type="button" class="button secondary compact">العودة للتحرير</button></header>'+
      '<iframe title="نموذج التقديم كما يظهر للمتقدم"></iframe>';
    dialog.querySelector('iframe').srcdoc=renderApplicationPage({job:campaign?.job||campaign?.title,form:values.form,preview:true});
    dialog.querySelector('button').onclick=()=>dialog.close();
    dialog.onclose=()=>{dialog.remove();preview.focus();};
    document.body.append(dialog);
    dialog.showModal();
  };
  return {preview,copying:()=>copying};
}

function createQuestion(question,{refresh,dirty,duplicate,remove}) {
  const row=document.createElement('details');
  row.className='job-form-question';
  row.name='job-builder-question';
  row.dataset.id=question.id??crypto.randomUUID();
  row.dataset.conditionQuestion=question.condition?.questionId??'';
  row.dataset.conditionValue=question.condition?.value??'';
  row.innerHTML='<summary><span class="job-builder-question-copy"><strong data-question-heading></strong><small data-question-meta></small></span>'+
    '<span class="job-builder-question-chevron" aria-hidden="true">⌄</span></summary>'+
    '<div class="job-builder-question-body"><div class="job-builder-columns">'+
    '<label>نص السؤال<input name="question" maxlength="180" placeholder="اكتب السؤال" value="'+esc(question.label??'')+'" required></label>'+
    '<label>نوع الإجابة<select name="answerType" aria-label="نوع الإجابة">'+Object.entries(types).map(([kind,label])=>
      '<option value="'+kind+'"'+(question.type===kind?' selected':'')+'>'+label+'</option>').join('')+'</select></label></div>'+
    '<div data-question-options hidden><div class="job-builder-choice-items"></div>'+
    '<button class="button secondary compact" type="button" data-add-option>＋ إضافة خيار</button></div>'+
    '<details class="job-builder-disclosure" data-condition-options hidden><summary>إظهار حسب الإجابة</summary>'+
    '<div class="job-builder-columns"><label>إظهار السؤال<select name="conditionQuestion" disabled></select></label>'+
    '<label hidden>عندما تكون الإجابة<select name="conditionValue" disabled></select></label></div></details>'+
    '<div class="job-form-question-footer"><label class="job-builder-switch"><span>مطلوب</span><input type="checkbox" role="switch" name="required" '+
    (question.required??true?'checked':'')+'><span class="job-builder-switch-track" aria-hidden="true"></span></label><div class="job-form-actions">'+
    '<button type="button" class="button secondary compact" data-duplicate-question>نسخ السؤال</button>'+
    '<button type="button" class="button secondary compact job-builder-remove" data-remove-question>إزالة السؤال</button></div></div></div>';
  const type=row.querySelector('[name=answerType]');
  const options=row.querySelector('[data-question-options]');
  const choices=options.querySelector('.job-builder-choice-items');
  const add=options.querySelector('[data-add-option]');
  const validateChoices=()=>{
    const enabled=['choice','multiple'].includes(type.value);
    options.hidden=!enabled;
    const inputs=[...choices.querySelectorAll('input')];
    const values=inputs.map(input=>input.value.trim()).filter(Boolean);
    inputs.forEach((input,index)=>{
      input.disabled=!enabled;
      input.setCustomValidity(index||!enabled?'':values.length<2?'أدخل خيارين على الأقل.':
        new Set(values).size!==values.length?'اكتب خيارات مختلفة.':'');
    });
    add.disabled=inputs.length>=10;
    for(const button of choices.querySelectorAll('button'))button.disabled=inputs.length<=2;
  };
  const addChoice=value=>{
    const entry=document.createElement('div');
    const input=document.createElement('input');
    const removeButton=document.createElement('button');
    entry.className='job-builder-option';
    input.name='choiceOption';
    input.placeholder='اكتب الخيار';
    input.setAttribute('aria-label','نص الخيار');
    input.maxLength=120;
    input.value=value;
    removeButton.type='button';
    removeButton.className='button secondary compact';
    removeButton.setAttribute('aria-label','إزالة الخيار');
    removeButton.textContent='−';
    removeButton.onclick=()=>{entry.remove();validateChoices();refresh();dirty();add.focus();};
    input.oninput=()=>{validateChoices();refresh();};
    entry.append(input,removeButton);
    choices.append(entry);
    return input;
  };
  for(const option of question.options?.length?question.options:['',''])addChoice(option);
  add.onclick=()=>{addChoice('').focus();validateChoices();refresh();dirty();};
  const updateType=()=>{validateChoices();refresh();};
  type.onchange=updateType;
  row.querySelector('[name=question]').oninput=refresh;
  row.querySelector('[name=required]').onchange=refresh;
  row.querySelector('[name=conditionQuestion]').onchange=event=>{
    row.dataset.conditionQuestion=event.target.value;
    row.dataset.conditionValue='';
    refresh();
  };
  row.querySelector('[name=conditionValue]').onchange=event=>{row.dataset.conditionValue=event.target.value;refresh();};
  row.querySelector('[data-duplicate-question]').onclick=()=>duplicate(row);
  row.querySelector('[data-remove-question]').onclick=()=>remove(row);
  validateChoices();
  return row;
}

function readQuestion(row) {
  const type=row.querySelector('[name=answerType]').value;
  const parent=row.querySelector('[name=conditionQuestion]').value;
  return {id:row.dataset.id,label:row.querySelector('[name=question]').value,type,
    required:row.querySelector('[name=required]').checked,
    options:['choice','multiple'].includes(type)?[...row.querySelectorAll('[name=choiceOption]')].map(input=>input.value.trim()).filter(Boolean):[],
    ...(parent?{condition:{questionId:parent,value:row.querySelector('[name=conditionValue]').value}}:{})};
}

function applicationEditorValues(form,selected) {
  return {operation:'save-application-form',campaignId:selected||form.elements.campaignId.value,
    form:{title:form.elements.title.value,introduction:form.elements.introduction.value,generalInfo:form.elements.generalInfo.value,
      active:form.elements.active.checked,contactFields:[...form.querySelectorAll('[data-base-field]:not([hidden])')].map(row=>row.dataset.baseField),
      questions:[...form.querySelectorAll('.job-form-question')].map(readQuestion)}};
}

export function applicationResponses(contact) {
  const entries = contact.applications ?? [];
  return entries.length ? entries.slice().reverse().map(item=>
    '<article class="job-form-response"><h3>'+esc(item.job)+'</h3><p class="hint">'+esc(item.title)+' · '+esc(formatDate(item.date))+'</p>'+
    '<dl>'+Object.entries(applicationFields).filter(([key])=>item[key]).map(([key,label])=>
      '<div><dt>'+label+'</dt><dd><bdi>'+esc(item[key])+'</bdi></dd></div>').join('')+
    item.answers.map(({label,value})=>({label,value:Array.isArray(value)?value.join('، '):value}))
      .filter(answer=>answer.value).map(answer=>'<div><dt>'+esc(answer.label)+'</dt><dd>'+esc(answer.value)+'</dd></div>').join('')+
    '</dl></article>').join('') : '<p class="hint">لا توجد نماذج تقديم لهذا الشخص.</p>';
}

export function applicationComparison({application,matches}) {
  const fields={name:'الاسم',phone:'الجوال',email:'البريد الإلكتروني',city:'المدينة'};
  const card=(heading,item,other)=>'<article class="job-review-card"><h3>'+heading+'</h3><dl>'+
    Object.entries(fields).map(([key,label])=>'<div'+((item[key]||'')!==(other?.[key]||'')?' class="job-review-difference"':'')+
      '><dt>'+label+'</dt><dd><bdi>'+esc(item[key]||'—')+'</bdi></dd></div>').join('')+'</dl></article>';
  return {
    options:matches.map(item=>'<option value="'+esc(item.id)+'">'+esc(item.name)+' · '+esc(item.phone||item.email||'')+'</option>').join(''),
    cards:id=>{
      const contact=matches.find(item=>item.id===id);
      return (contact?'<p>'+esc(contact.reasons.join(' · '))+(contact.archived?' · جهة اتصال مؤرشفة':'')+'</p>':'')+
        '<div class="job-review-comparison">'+card('بيانات الطلب الجديد',application,contact)+
        (contact?card('جهة الاتصال الحالية',contact,application):'')+'</div>'+
        (contact&&(contact.phoneInAnotherContact||contact.emailInAnotherContact)?
          '<p class="hint">بيانات التواصل المرتبطة بملف آخر تبقى في الطلب فقط عند الدمج.</p>':'')+
        '<p class="hint">'+esc(application.job)+' · '+esc(formatDate(application.date))+'</p>';
    },
  };
}
