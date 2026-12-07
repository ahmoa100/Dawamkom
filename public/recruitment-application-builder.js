
import { escapeHtml as esc } from './employee-experience.js';
import { renderApplicationPage } from './recruitment-application-page.js';

const types = {short:'نص قصير',long:'نص طويل',yesNo:'نعم أو لا',choice:'اختيار إجابة واحدة',multiple:'اختيار عدة إجابات'};
const date = new Intl.DateTimeFormat('ar-SA-u-ca-gregory',{dateStyle:'medium',timeZone:'UTC'});
const formatDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) ? date.format(new Date(value+'T00:00:00Z')) : '';

export function applicationFormCards(campaigns, canEdit, companyPrefix) {
  const cards = campaigns.filter(item => item.applicationForm).map(item => {
    const form = item.applicationForm;
    const url = form.active ? new URL(companyPrefix+'/apply/'+form.id,location.origin).href : '';
    return '<article class="card job-form-card"><div class="job-form-card-title"><h3>'+esc(form.title)+'</h3>'+
      '<span class="badge '+(form.active?'green':'neutral')+'">'+(form.active?'يستقبل طلبات':'متوقف')+'</span></div>'+
      '<p>'+esc(item.job || item.title)+' · '+new Intl.NumberFormat('ar-SA').format(form.submissionCount)+' طلب</p>'+
      '<div class="job-form-actions">'+(url ? '<button type="button" data-recruit="copy-application-link" data-id="'+esc(item.id)+'" class="button primary">نسخ الرابط</button>'+
        '<a class="button secondary" href="'+esc(url)+'" target="_blank" rel="noopener">فتح النموذج</a>' : '')+
      (canEdit ? '<button type="button" data-recruit="edit-application-form" data-id="'+esc(item.id)+'" class="button secondary">تعديل النموذج</button>' : '')+
      '</div><p data-job-form-status role="status" hidden></p></article>';
  });
  return '<section class="job-forms-list"><header class="stitch-page-header"><div class="stitch-heading"><h1>نماذج التقديم</h1></div>'+
    (canEdit ? '<button type="button" data-recruit="edit-application-form" class="button primary">إنشاء نموذج تقديم</button>' : '')+
    '</header>'+(cards.length ? '<div class="job-forms-grid">'+cards.join('')+'</div>' : '<p class="card hint">لا توجد نماذج تقديم بعد.</p>')+'</section>';
}

export function applicationFormEditor(campaigns, selected, existing) {
  return '<label>الترشيح<select name="campaignId" required '+(selected?'disabled':'')+'><option value="">اختر الترشيح</option>'+
    campaigns.filter(item => selected ? item.id===selected : !item.applicationForm).map(item=>
      '<option value="'+esc(item.id)+'"'+(item.id===selected?' selected':'')+'>'+esc(item.title)+'</option>').join('')+'</select></label>'+
    '<label>عنوان النموذج<input name="title" maxlength="120" required value="'+esc(existing?.title??'')+'"></label>'+
    '<label>وصف للمتقدم <small>اختياري</small><textarea name="introduction" maxlength="600" rows="3">'+esc(existing?.introduction??'')+'</textarea></label>'+
    '<section class="job-form-fixed"><h3>بيانات التواصل</h3><p>الاسم الكامل، الجوال، البريد الإلكتروني، واختيار المدينة.</p></section>'+
    '<section class="job-form-builder-questions"><div class="job-form-actions"><h3>أسئلة التقديم</h3>'+
    '<button class="button secondary compact" type="button" data-preview-application>معاينة بالجوال</button></div>'+
    (!existing&&campaigns.some(item=>item.applicationForm)?'<label>نسخ أسئلة نموذج سابق<select data-copy-application><option value="">اختر نموذجًا</option>'+
      campaigns.filter(item=>item.applicationForm).map(item=>'<option value="'+esc(item.id)+'">'+esc(item.applicationForm.title)+'</option>').join('')+'</select></label>':'')+
    '<div data-job-form-questions></div><button class="button secondary" type="button" data-add-question>إضافة سؤال</button></section>'+
    '<label class="job-form-toggle"><input type="checkbox" name="active" '+(existing?.active??true?'checked':'')+'>استقبال الطلبات عبر الرابط</label>';
}

export function initializeApplicationEditor(form, campaigns, selected, existing, loadForm) {
  const container = form.querySelector('[data-job-form-questions]');
  const add = form.querySelector('[data-add-question]');
  const formCopy = form.querySelector('[data-copy-application]');
  const preview = form.querySelector('[data-preview-application]');
  const updateLimit = () => { add.disabled=container.children.length>=15; };
  const updateConditions = () => {
    const parents = [];
    for (const row of container.children) {
      const type=row.querySelector('[name=answerType]').value;
      const parent=row.querySelector('[name=conditionQuestion]');
      const answers=row.querySelector('[name=conditionValue]');
      const option=(value,label)=>new Option(label,value);
      const parentId=row.dataset.conditionQuestion;
      const parentRow=parents.find(item=>item.id===parentId);
      parent.replaceChildren(option('','دائمًا'),...parents.map(item=>option(item.id,item.label)));
      parent.disabled=!parents.length;
      parent.closest('label').hidden=!parents.length;
      parent.value=parentRow?.id??'';
      if (!parentRow) row.dataset.conditionQuestion='';
      answers.replaceChildren(option('','اختر الإجابة'),...(parentRow?.values??[]).map(value=>option(value,value)));
      answers.value=(parentRow?.values??[]).includes(row.dataset.conditionValue)?row.dataset.conditionValue:'';
      answers.disabled=!parentRow;
      answers.required=Boolean(parentRow);
      answers.closest('label').hidden=!parentRow;
      if (['yesNo','choice'].includes(type)) {
        const values = type==='yesNo'?['نعم','لا']:optionLines(row);
        if (values.length) parents.push({id:row.dataset.id,label:row.querySelector('[name=question]').value.trim()||'السؤال السابق',values});
      }
    }
  };
  const appendQuestion = (question = {}) => {
    const row=document.createElement('fieldset');
    row.className='job-form-question';
    row.dataset.id=question.id ?? crypto.randomUUID();
    row.dataset.conditionQuestion=question.condition?.questionId??'';
    row.dataset.conditionValue=question.condition?.value??'';
    row.innerHTML='<label>نص السؤال<input name="question" maxlength="180" value="'+esc(question.label??'')+'" required></label>'+
      '<label>نوع الإجابة<select name="answerType">'+Object.entries(types).map(([kind,label])=>
        '<option value="'+kind+'"'+(question.type===kind?' selected':'')+'>'+label+'</option>').join('')+'</select></label>'+
      '<label data-choices>الخيارات <small>كل خيار في سطر</small><textarea name="choices" rows="3" maxlength="1210">'+
      esc((question.options??[]).join('\n'))+'</textarea></label>'+
      '<label hidden>إظهار السؤال<select name="conditionQuestion" disabled></select></label>'+
      '<label hidden>عندما تكون الإجابة<select name="conditionValue" disabled></select></label>'+
      '<div class="job-form-question-footer"><label><input type="checkbox" name="required" '+(question.required??true?'checked':'')+'>مطلوب</label>'+
      '<button type="button" class="button secondary compact" data-remove-question>إزالة السؤال</button></div>';
    const type=row.querySelector('[name=answerType]'), choices=row.querySelector('[data-choices]');
    const updateType=()=>{
      choices.hidden=!['choice','multiple'].includes(type.value);
      choices.querySelector('textarea').required=!choices.hidden;
      updateConditions();
    };
    type.onchange=updateType;
    row.querySelector('[name=question]').oninput=updateConditions;
    row.querySelector('[name=choices]').oninput=updateConditions;
    row.querySelector('[name=conditionQuestion]').onchange=event=>{
      row.dataset.conditionQuestion=event.target.value;
      row.dataset.conditionValue='';
      updateConditions();
    };
    row.querySelector('[name=conditionValue]').onchange=event=>{row.dataset.conditionValue=event.target.value;};
    row.querySelector('[data-remove-question]').onclick=()=>{row.remove();updateLimit();updateConditions();add.focus();};
    container.append(row);
    updateType();updateLimit();
    return row;
  };
  for (const question of existing?.questions??[]) appendQuestion(question);
  add.onclick=()=>appendQuestion().querySelector('[name=question]').focus();
  const alert=form.querySelector('[role=alert]');
  if (formCopy) formCopy.onchange=async()=>{
    const campaign=formCopy.value;
    if (!campaign) return;
    if (container.children.length && !window.confirm('استبدال الأسئلة الحالية بأسئلة النموذج المختار؟')) {
      formCopy.value='';
      return;
    }
    alert.textContent='';
    formCopy.disabled=add.disabled=preview.disabled=true;
    const save=form.querySelector('[type=submit]');
    save.disabled=true;
    try {
      const copied=await loadForm(campaign);
      if (!form.isConnected) return;
      if (!copied) throw Error('هذا النموذج غير متاح.');
      container.replaceChildren();
      for (const question of copied.questions) appendQuestion(question);
    } catch (error) {alert.textContent=error.message;}
    finally {formCopy.disabled=preview.disabled=save.disabled=false;formCopy.value='';updateLimit();}
  };
  preview.onclick=()=>{
    if (!form.reportValidity()) return;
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
  const title=form.elements.title;
  const suggestTitle=()=>{
    const campaign=campaigns.find(item=>item.id===(selected||form.elements.campaignId.value));
    if(!title.value.trim()&&campaign)title.value='التقديم على '+(campaign.job || campaign.title);
  };
  form.elements.campaignId.onchange=suggestTitle;
  suggestTitle();
}

const optionLines = row => row.querySelector('[name=choices]').value.split(/\r?\n/).map(value=>value.trim()).filter(Boolean);

export function applicationEditorValues(form, selected) {
  return {
    operation:'save-application-form',
    campaignId:selected||form.elements.campaignId.value,
    form:{
      title:form.elements.title.value, introduction:form.elements.introduction.value, active:form.elements.active.checked,
      questions:[...form.querySelectorAll('.job-form-question')].map(row=>({
        id:row.dataset.id, label:row.querySelector('[name=question]').value, type:row.querySelector('[name=answerType]').value,
        options:optionLines(row),
        required:row.querySelector('[name=required]').checked,
        ...(row.querySelector('[name=conditionQuestion]').value?{condition:{
          questionId:row.querySelector('[name=conditionQuestion]').value,value:row.querySelector('[name=conditionValue]').value,
        }}:{}),
      })),
    },
  };
}

export function applicationResponses(contact) {
  const entries = contact.applications ?? [];
  return entries.length ? entries.slice().reverse().map(item=>
    '<article class="job-form-response"><h3>'+esc(item.job)+'</h3><p class="hint">'+esc(item.title)+' · '+esc(formatDate(item.date))+'</p>'+
    '<dl><div><dt>الاسم كما ورد في النموذج</dt><dd>'+esc(item.name)+'</dd></div>'+
    '<div><dt>الجوال في النموذج</dt><dd><bdi>'+esc(item.phone)+'</bdi></dd></div>'+
    '<div><dt>البريد الإلكتروني في النموذج</dt><dd><bdi>'+esc(item.email)+'</bdi></dd></div>'+
    (item.city?'<div><dt>المدينة</dt><dd>'+esc(item.city)+'</dd></div>':'')+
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
