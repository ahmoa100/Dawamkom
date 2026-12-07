
import { randomUUID } from 'node:crypto';
import { formatRecruitmentPhone, recruitmentPhoneKey } from './public/recruitment-phone.js';

const questionTypes = ['short', 'long', 'choice'];
const uuid = /^[a-f0-9-]{36}$/i;
const requireValue = (valid, message) => { if (!valid) throw new Error(message); };
const text = (value, max, required = false) => {
  const clean = typeof value === 'string' ? value.trim() : '';
  requireValue(typeof value === 'string' && clean.length <= max && (!required || clean.length), 'تحقق من الحقول المطلوبة وطول النص.');
  return clean;
};
const emailText = value => String(value ?? '').trim().toLowerCase();

export function saveApplicationForm(campaign, values) {
  requireValue(campaign && values && typeof values.active === 'boolean', 'اختر الترشيح وحالة استقبال الطلبات.');
  const existing = campaign.applicationForm;
  requireValue(Array.isArray(values.questions) && values.questions.length <= 15, 'يمكن إضافة ١٥ سؤالًا لكل نموذج.');
  const ids = new Set();
  const questions = values.questions.map(item => {
    requireValue(item && questionTypes.includes(item.type) && typeof item.required === 'boolean', 'نوع السؤال غير صالح.');
    const id = item.id && existing?.questions.some(question => question.id === item.id) ? item.id : randomUUID();
    requireValue(!ids.has(id), 'يوجد سؤال مكرر في النموذج.');
    ids.add(id);
    const options = item.type === 'choice' ? item.options : [];
    requireValue(Array.isArray(options) && (item.type !== 'choice' || options.length >= 2 && options.length <= 10), 'أضف خيارين إلى عشرة لكل سؤال اختياري.');
    const labels = options.map(value => text(value, 120, true));
    requireValue(new Set(labels).size === labels.length, 'خيارات الإجابة يجب أن تكون مختلفة.');
    return {id, label:text(item.label,180,true), type:item.type, required:item.required, options:labels};
  });
  campaign.applicationForm = {
    id:existing?.id ?? randomUUID(), version:(existing?.version ?? 0)+1,
    active:values.active, title:text(values.title,120,true), introduction:text(values.introduction,600),
    questions, submissionCount:existing?.submissionCount ?? 0,
  };
}

export function findApplicationForm(recruitment, id) {
  if (!uuid.test(id)) return;
  const campaign = recruitment?.campaigns?.find(item => item.applicationForm?.id === id && item.applicationForm.active);
  if (campaign) return { campaign, form:campaign.applicationForm };
}

export function submitApplication(recruitment, id, body, today) {
  const {campaign, form} = findApplicationForm(recruitment,id) ?? {};
  requireValue(form && body.version === form.version, 'تغيّر نموذج التقديم. أعد فتح الرابط للمحاولة.');
  const name = text(body.name,120,true), rawPhone = text(body.phone,40,true), email = emailText(text(body.email,254,true));
  const phone = recruitmentPhoneKey(rawPhone);
  requireValue(/^[+\d٠-٩۰-۹().\s-]+$/u.test(rawPhone) && /^\d{8,15}$/.test(phone) &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'أدخل رقم جوال وبريدًا إلكترونيًا صالحين.');
  const city = text(body.city ?? '',120);
  requireValue(body.answers && typeof body.answers === 'object' && !Array.isArray(body.answers), 'تحقق من إجابات النموذج.');
  const answers = form.questions.map(question => {
    const value = text(body.answers[question.id] ?? '',question.type === 'long' ? 1000 : 200,question.required);
    requireValue(question.type !== 'choice' || !value || question.options.includes(value), 'اختر إجابة من الخيارات المعروضة.');
    return {label:question.label,value};
  });
  // Keep the submitted snapshot and existing contact history independent.
  const matches = recruitment.candidates.filter(contact =>
    recruitmentPhoneKey(contact.phone || contact.number) === phone || emailText(contact.email) === email);
  requireValue(matches.length <= 1, 'تحقق من توافق رقم الجوال والبريد الإلكتروني ثم أعد المحاولة.');
  let contact = matches[0];
  if (contact?.applications?.some(application => application.campaignId === campaign.id)) return false;
  if (!contact) {
    contact={id:randomUUID(), name, phone:formatRecruitmentPhone(rawPhone), number:phone,
      email, city, source:'other', createdOn:today, intakeStatus:'form'};
    recruitment.candidates.push(contact);
  }
  (contact.applications ??= []).push({id:randomUUID(), campaignId:campaign.id, job:campaign.job || campaign.title,
    title:form.title, date:today, name, phone:formatRecruitmentPhone(rawPhone), email, city, answers});
  form.submissionCount++;
  recruitment.version++;
  return true;
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => '&#'+ch.charCodeAt(0)+';');
const field = (label, name, type, attributes) =>
  '<label>'+label+'<input type="'+type+'" name="'+name+'" '+attributes+'></label>';

export function applicationFormPage(company, campaign, form, endpoint) {
  const questions = form?.questions.map(({id,label,type,required,options}) => {
    const name = 'answer-'+id;
    const needed = required ? ' required' : '';
    const control = type === 'choice'
      ? '<select name="'+name+'"'+needed+'><option value="">اختر إجابة</option>'+options.map(option=>'<option>'+esc(option)+'</option>').join('')+'</select>'
      : type === 'long' ? '<textarea name="'+name+'" rows="4" maxlength="1000"'+needed+'></textarea>'
        : '<input name="'+name+'" maxlength="200"'+needed+'>';
    return '<label>'+esc(label)+(required ? '' : ' <small>اختياري</small>')+control+'</label>';
  }).join('');
  return '<!doctype html><html lang="ar" dir="rtl" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta name="robots" content="noindex,nofollow"><title>'+esc(form?.title ?? 'رابط التقديم غير متاح')+'</title>'+
    '<link rel="stylesheet" href="/style.css"><script type="module" src="/public-job-application.js"></script></head>'+
    '<body class="public-job-application"><main><header><p>'+esc(company)+'</p><h1>'+esc(form?.title ?? 'رابط التقديم غير متاح')+'</h1>'+
    (form ? '<p>'+esc(campaign.job || campaign.title)+'</p></header>'+
      (form.introduction ? '<p class="job-form-intro">'+esc(form.introduction)+'</p>' : '')+
      '<form method="post" action="'+esc(endpoint)+'" data-job-application data-endpoint="'+esc(endpoint)+'" data-version="'+form.version+'">'+
      '<section><h2>بيانات التواصل</h2>'+
      field('الاسم الكامل','name','text','required maxlength="120" autocomplete="name"')+
      field('رقم الجوال','phone','tel','required maxlength="40" autocomplete="tel" dir="ltr"')+
      field('البريد الإلكتروني','email','email','required maxlength="254" autocomplete="email" dir="ltr"')+
      field('المدينة <small>اختياري</small>','city','text','maxlength="120" autocomplete="address-level2"')+'</section>'+
      (questions ? '<section><h2>أسئلة التقديم</h2>'+questions+'</section>' : '')+
      '<label hidden aria-hidden="true">اترك هذا الحقل فارغًا<input type="text" name="website" autocomplete="off" tabindex="-1"></label>'+
      '<p role="alert"></p><button class="button primary" type="submit">إرسال طلب التقديم</button></form>'+
      '<section data-application-receipt hidden tabindex="-1"><h2>تم استلام طلبك</h2><p>شكرًا لتقديمك. سيتواصل معك فريق التوظيف عند متابعة الطلب.</p></section>'
      : '</header><p>تواصل مع جهة التوظيف للحصول على رابط تقديم متاح.</p>')+'</main></body></html>';
}
