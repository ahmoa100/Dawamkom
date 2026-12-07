
import { escapeHtml as esc } from './employee-experience.js';

const types = {short:'نص قصير',long:'نص طويل',choice:'اختيار من قائمة'};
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
    '<section class="job-form-fixed"><h3>بيانات التواصل</h3><p>الاسم الكامل، الجوال، البريد الإلكتروني، والمدينة (اختياري).</p></section>'+
    '<section class="job-form-builder-questions"><h3>أسئلة التقديم</h3><div data-job-form-questions></div>'+
    '<button class="button secondary" type="button" data-add-question>إضافة سؤال</button></section>'+
    '<label class="job-form-toggle"><input type="checkbox" name="active" '+(existing?.active??true?'checked':'')+'>استقبال الطلبات عبر الرابط</label>';
}

export function initializeApplicationEditor(form, campaigns, selected, existing) {
  const container = form.querySelector('[data-job-form-questions]');
  const add = form.querySelector('[data-add-question]');
  const updateLimit = () => { add.disabled=container.children.length>=15; };
  const appendQuestion = (question = {}) => {
    const row=document.createElement('fieldset');
    row.className='job-form-question';
    row.dataset.id=question.id ?? '';
    row.innerHTML='<label>نص السؤال<input name="question" maxlength="180" value="'+esc(question.label??'')+'" required></label>'+
      '<label>نوع الإجابة<select name="answerType">'+Object.entries(types).map(([kind,label])=>
        '<option value="'+kind+'"'+(question.type===kind?' selected':'')+'>'+label+'</option>').join('')+'</select></label>'+
      '<label data-choices>الخيارات <small>كل خيار في سطر</small><textarea name="choices" rows="3" maxlength="1210">'+
      esc((question.options??[]).join('\n'))+'</textarea></label>'+
      '<div class="job-form-question-footer"><label><input type="checkbox" name="required" '+(question.required??true?'checked':'')+'>مطلوب</label>'+
      '<button type="button" class="button secondary compact" data-remove-question>إزالة السؤال</button></div>';
    const type=row.querySelector('[name=answerType]'), choices=row.querySelector('[data-choices]');
    const updateType=()=>{choices.hidden=type.value!=='choice';choices.querySelector('textarea').required=!choices.hidden;};
    type.onchange=updateType;
    row.querySelector('[data-remove-question]').onclick=()=>{row.remove();updateLimit();add.focus();};
    container.append(row);
    updateType();updateLimit();
    return row;
  };
  for (const question of existing?.questions??[]) appendQuestion(question);
  add.onclick=()=>appendQuestion().querySelector('[name=question]').focus();
  const title=form.elements.title;
  const suggestTitle=()=>{
    const campaign=campaigns.find(item=>item.id===(selected||form.elements.campaignId.value));
    if(!title.value.trim()&&campaign)title.value='التقديم على '+(campaign.job || campaign.title);
  };
  form.elements.campaignId.onchange=suggestTitle;
  suggestTitle();
}

export function applicationEditorValues(form, selected) {
  return {
    operation:'save-application-form',
    campaignId:selected||form.elements.campaignId.value,
    form:{
      title:form.elements.title.value, introduction:form.elements.introduction.value, active:form.elements.active.checked,
      questions:[...form.querySelectorAll('.job-form-question')].map(row=>({
        id:row.dataset.id, label:row.querySelector('[name=question]').value, type:row.querySelector('[name=answerType]').value,
        options:row.querySelector('[name=choices]').value.split(/\r?\n/).map(value=>value.trim()).filter(Boolean),
        required:row.querySelector('[name=required]').checked,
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
    item.answers.filter(answer=>answer.value).map(answer=>'<div><dt>'+esc(answer.label)+'</dt><dd>'+esc(answer.value)+'</dd></div>').join('')+
    '</dl></article>').join('') : '<p class="hint">لا توجد نماذج تقديم لهذا الشخص.</p>';
}
