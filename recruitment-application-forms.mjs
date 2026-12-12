
import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { formatRecruitmentPhone, recruitmentPhoneKey, recruitmentContactPhoneKeys } from './public/recruitment-phone.js';
import { recruitmentLookup } from './public/recruitment-contacts.js';
import { saudiCities } from './public/recruitment-saudi-cities.js';
import { applicationFields, applicationQuestionLimit, enabledApplicationFields, renderApplicationPage } from './public/recruitment-application-page.js';

const questionTypes = ['short', 'long', 'yesNo', 'choice', 'multiple'];
const questionLimitLabel = new Intl.NumberFormat('ar-SA').format(applicationQuestionLimit);
const cityNames = new Set(saudiCities);
const uuid = /^[a-f0-9-]{36}$/i;
const requireValue = (valid, message) => { if (!valid) throw new Error(message); };
const text = (value, max, required = false) => {
  const clean = typeof value === 'string' ? value.trim() : '';
  requireValue(typeof value === 'string' && clean.length <= max && (!required || clean.length), 'تحقق من الحقول المطلوبة وطول النص.');
  return clean;
};
const emailText = value => String(value ?? '').trim().toLowerCase();
export const validApplicationEmail = value => typeof value === 'string' &&
  value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const contactPhone = contact => recruitmentPhoneKey(contact.phone || contact.number);
const choices = question => question.type === 'yesNo' ? ['نعم','لا'] : question.options;
const conditionalTypes = new Set(['yesNo','choice']);
const unnamedApplicant = 'متقدم بدون اسم';

export function saveApplicationForm(campaign, values) {
  requireValue(campaign && values && typeof values.active === 'boolean', 'اختر الترشيح وحالة استقبال الطلبات.');
  const existing = campaign.applicationForm;
  requireValue(Array.isArray(values.questions) && values.questions.length <= applicationQuestionLimit,
    'يمكن إضافة '+questionLimitLabel+' سؤالًا لكل نموذج.');
  const requested = values.contactFields === undefined ? enabledApplicationFields(existing) : values.contactFields;
  requireValue(Array.isArray(requested) && requested.length<=Object.keys(applicationFields).length &&
    new Set(requested).size===requested.length && requested.every(key=>typeof key==='string'&&Object.hasOwn(applicationFields,key)), 'اختر الحقول الأساسية من القائمة.');
  const contactFields = enabledApplicationFields({contactFields:requested});
  requireValue(contactFields.length||values.questions.length, 'أضف حقلًا أو سؤالًا واحدًا على الأقل.');
  const earlier = new Map();
  const questions = values.questions.map(item => {
    requireValue(item && questionTypes.includes(item.type) && typeof item.required === 'boolean', 'نوع السؤال غير صالح.');
    const key = item.id || randomUUID();
    requireValue(typeof key === 'string' && !earlier.has(key), 'يوجد سؤال مكرر في النموذج.');
    const id = existing?.questions.some(question => question.id === key) ? key : randomUUID();
    const hasChoices = ['choice','multiple'].includes(item.type);
    const options = hasChoices ? item.options : [];
    requireValue(Array.isArray(options) && (!hasChoices || options.length >= 2 && options.length <= 10), 'أضف خيارين إلى عشرة لكل سؤال اختياري.');
    const labels = options.map(value => text(value, 120, true));
    requireValue(new Set(labels).size === labels.length, 'خيارات الإجابة يجب أن تكون مختلفة.');
    const question = {id, label:text(item.label,180,true), type:item.type, required:item.required, options:labels};
    if (item.condition) {
      const parent = earlier.get(item.condition.questionId);
      requireValue(parent && conditionalTypes.has(parent.type) && choices(parent).includes(item.condition.value),
        'اختر إجابة متاحة من سؤال سابق لعرض سؤال المتابعة.');
      question.condition = {questionId:parent.id,value:item.condition.value};
    }
    earlier.set(key,question);
    return question;
  });
  campaign.applicationForm = {
    id:existing?.id ?? randomUUID(), version:(existing?.version ?? 0)+1,
    createdAt:existing ? existing.createdAt : new Date().toISOString(),
    active:values.active, title:text(values.title,120,true), introduction:text(values.introduction,600),
    contactFields, questions, submissionCount:existing?.submissionCount ?? 0,
  };
}

export function deleteApplicationForm(campaign,formId,formVersion) {
  const form=campaign?.applicationForm;
  if (!form || form.id!==formId || form.version!==formVersion) return false;
  delete campaign.applicationForm;
  return true;
}

export function findApplicationForm(recruitment, id) {
  if (!uuid.test(id)) return;
  const campaign = recruitment?.campaigns?.find(item => item.applicationForm?.id === id && item.applicationForm.active);
  if (campaign) return { campaign, form:campaign.applicationForm };
}

function submittedAnswers(form, input) {
  const values = new Map();
  return form.questions.flatMap(question => {
    const condition = question.condition;
    if (condition && values.get(condition.questionId) !== condition.value) return [];
    const raw = input[question.id];
    let value;
    if (question.type === 'multiple') {
      value = raw ?? [];
      requireValue(Array.isArray(value) && value.length <= question.options.length &&
        new Set(value).size === value.length && value.every(item => question.options.includes(item)) &&
        (!question.required || value.length), 'اختر الإجابات المطلوبة من الخيارات المعروضة.');
    } else {
      value = text(raw ?? '',question.type === 'long' ? 1000 : 200,question.required);
      requireValue(!conditionalTypes.has(question.type) || !value || choices(question).includes(value),
        'اختر إجابة من الخيارات المعروضة.');
    }
    values.set(question.id,value);
    return [{label:question.label,value}];
  });
}

export function applicationContactForEmail(recruitment,email) {
  const matches = recruitment.candidates.filter(contact => emailText(contact.email) === email);
  return matches.length === 1 && !matches[0].removedFromContactsOn ? matches[0] : null;
}

export function applicationContactFields(contact,form) {
  if(!contact)return null;
  const fields = {name:contact.name===unnamedApplicant?'':contact.name,phone:contact.phone||contact.number,
    email:contact.email,city:cityNames.has(contact.city)?contact.city:''};
  return Object.fromEntries(enabledApplicationFields(form).map(key=>[key,fields[key]??'']));
}

const nameKey = value => recruitmentLookup(value).replace(/[\u064b-\u065f\u0670ـ]/gu,'')
  .replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/\s+/g,' ');
const near = (a,b) => {
  if (!a || !b || Math.abs(a.length-b.length)>1) return false;
  let i=0,j=0,edits=0;
  while (i<a.length && j<b.length) {
    if (a[i]===b[j]) {i++;j++;continue;}
    if (++edits>1) return false;
    if (a.length>=b.length) i++;
    if (b.length>=a.length) j++;
  }
  return edits+a.length-i+b.length-j<=1;
};

function contactMatches(recruitment, applicant) {
  const name = nameKey(applicant.name), phone = contactPhone(applicant);
  if (!name&&!phone&&!applicant.email) return [];
  const nameWords = name.split(' ');
  const [emailName,emailDomain] = applicant.email.split('@');
  return recruitment.candidates.flatMap(contact => {
    const reasons = [];
    const previousPhones = recruitmentContactPhoneKeys(contact), previousEmail = emailText(contact.email);
    if (phone && previousPhones.includes(phone)) reasons.push('رقم الجوال مطابق');
    if (applicant.email && previousEmail === applicant.email) reasons.push('البريد الإلكتروني مطابق');
    if (!reasons.length && !contact.removedFromContactsOn) {
      const savedName = nameKey(contact.name), [savedEmailName,savedDomain] = previousEmail.split('@');
      if (nameWords.length>=3 && savedName===name) reasons.push('الاسم الكامل مطابق');
      else if (nameWords.length>=2 && (savedName===name || near(savedName,name)) &&
        (previousPhones.some(previous=>near(previous,phone)) || (emailDomain===savedDomain && near(emailName,savedEmailName))))
        reasons.push('تشابه في الاسم وبيانات التواصل');
    }
    return reasons.length ? [{id:contact.id,reasons}] : [];
  });
}

function newContact(recruitment, application) {
  const {name,phone,email,city,date} = application;
  const contact = {id:randomUUID(),name:name||unnamedApplicant,phone,number:contactPhone(application),email,city,
    source:'other',createdOn:date,intakeStatus:'form',applications:[application]};
  recruitment.candidates.push(contact);
  return contact;
}

const sameApplication = (a,b) => a.campaignId===b.campaignId && a.name===b.name &&
  contactPhone(a)===contactPhone(b) && emailText(a.email)===b.email && (a.city??'')===b.city &&
  JSON.stringify(a.answers)===JSON.stringify(b.answers);

function attachApplication(recruitment,contact,application,updateFields) {
  const previous = contact.applications?.find(item=>item.campaignId===application.campaignId);
  const changed = !previous || !sameApplication(previous,application);
  let contactChanged = false;
  if (updateFields) {
    const other = recruitment.candidates.filter(item=>item.id!==contact.id);
    const fields = {};
    if (application.name) fields.name = application.name;
    if (application.city) fields.city = application.city;
    const phone = contactPhone(application);
    if (phone && !recruitmentContactPhoneKeys(contact).includes(phone) &&
      !other.some(item=>recruitmentContactPhoneKeys(item).includes(phone))) {
      fields.phone = application.phone;
      fields.number = contactPhone(application);
    }
    if (application.email && !other.some(item=>emailText(item.email)===application.email)) fields.email = application.email;
    contactChanged = Object.entries(fields).some(([key,value])=>contact[key]!==value);
    Object.assign(contact,fields);
  }
  if (changed) {
    const history = contact.applications ??= [];
    if (!previous) history.push(application);
    else {
      const {previousSubmissions:prior=[],...snapshot}=previous;
      history[history.indexOf(previous)] = {...application,id:previous.id,previousSubmissions:[...prior.slice(-4),snapshot]};
    }
  }
  return {changed:changed||contactChanged,added:!previous};
}

export function submitApplication(recruitment, id, body, today, verifiedEmails = []) {
  const {campaign, form} = findApplicationForm(recruitment,id) ?? {};
  requireValue(form && body.version === form.version, 'تغيّر نموذج التقديم. أعد فتح الرابط للمحاولة.');
  const fields = new Set(enabledApplicationFields(form));
  const name = fields.has('name')?text(body.name,120,true):'';
  const rawPhone = fields.has('phone')?text(body.phone,40,true):'';
  const email = fields.has('email')?emailText(text(body.email,254,true)):'';
  requireValue(!rawPhone||(/^[+\d٠-٩۰-۹().\s-]+$/u.test(rawPhone) && /^\d{8,15}$/.test(recruitmentPhoneKey(rawPhone))),
    'أدخل رقم جوال صالحًا.');
  requireValue(!email||validApplicationEmail(email), 'أدخل بريدًا إلكترونيًا صالحًا.');
  const city = fields.has('city')?text(body.city ?? '',120):'';
  requireValue(!city || cityNames.has(city), 'اختر مدينة من القائمة أو اترك الحقل فارغًا.');
  requireValue(body.answers && typeof body.answers === 'object' && !Array.isArray(body.answers), 'تحقق من إجابات النموذج.');
  const submissionKey = body.submissionKey;
  requireValue(submissionKey===undefined||typeof submissionKey==='string'&&uuid.test(submissionKey), 'أعد فتح نموذج التقديم وحاول مرة أخرى.');
  if(submissionKey) {
    const previouslySaved = item=>item.campaignId===campaign.id &&
      (item.submissionKey===submissionKey||item.previousSubmissions?.some(previous=>previous.submissionKey===submissionKey));
    if(recruitment.applicationReviews?.some(item=>previouslySaved(item.application))||
       recruitment.candidates.some(item=>item.applications?.some(previouslySaved))) return false;
  }
  const application = {id:randomUUID(),campaignId:campaign.id,job:campaign.job||campaign.title,
    ...(submissionKey?{submissionKey}:{}),
    title:form.title,date:today,name,phone:formatRecruitmentPhone(rawPhone),email,city,answers:submittedAnswers(form,body.answers)};
  const matches = contactMatches(recruitment,application);
  const confirmed = fields.has('email')?verifiedEmails.map(address=>applicationContactForEmail(recruitment,address)).filter(Boolean):[];
  const contact = confirmed[0];
  if (contact && !matches.some(match=>match.id!==contact.id &&
      match.reasons.some(reason=>reason==='رقم الجوال مطابق'||reason==='البريد الإلكتروني مطابق')) &&
      confirmed.every(item=>item.id===contact.id) && verifiedEmails.includes(email)) {
    const pending = recruitment.applicationReviews ?? [];
    const resolved = pending.filter(item=>sameApplication(item.application,application));
    if (resolved.length) recruitment.applicationReviews=pending.filter(item=>!resolved.includes(item));
    const result = attachApplication(recruitment,contact,application,true);
    if (!result.changed && !resolved.length) return false;
    if (result.added && !resolved.length) form.submissionCount++;
  } else if (matches.length || contact) {
    const matchedIds = new Set(matches.map(match=>match.id));
    if (recruitment.candidates.some(item=>matchedIds.has(item.id) &&
      item.applications?.some(previous=>sameApplication(previous,application)))) return false;
    const pending = recruitment.applicationReviews ??= [];
    if (pending.some(item=>sameApplication(item.application,application))) return false;
    for (const known of confirmed) if (!matches.some(item=>item.id===known.id))
      matches.unshift({id:known.id,reasons:['البريد السابق متحقق منه']});
    pending.push({id:application.id,application,matches:matches.sort((a,b)=>
      Number(b.reasons.some(reason=>reason.endsWith('مطابق')&&reason!=='الاسم الكامل مطابق'))-
      Number(a.reasons.some(reason=>reason.endsWith('مطابق')&&reason!=='الاسم الكامل مطابق'))).slice(0,25)});
    form.submissionCount++;
  } else {
    newContact(recruitment,application);
    form.submissionCount++;
  }
  recruitment.version++;
  return true;
}

export const applicationFormPage = (company,campaign,form,endpoint,verification) =>
  renderApplicationPage({company,job:campaign?.job||campaign?.title,form,endpoint,verification});

export function applicationReviewPage(data,params) {
  const reviews = data.applicationReviews ?? [];
  const id = params.get('id');
  if (id) {
    const review = reviews.find(item=>item.id===id);
    if (!review) return null;
    const candidateIds = new Map(data.candidates.map(item=>[item.id,item]));
    const phone = contactPhone(review.application);
    const phoneOwners = phone?data.candidates.filter(item=>recruitmentContactPhoneKeys(item).includes(phone)).map(item=>item.id):[];
    const emailOwners = review.application.email?data.candidates.filter(item=>emailText(item.email)===review.application.email).map(item=>item.id):[];
    const matches = review.matches.flatMap(match => {
      const contact = candidateIds.get(match.id);
      if (!contact) return [];
      const {name,phone,number,email,city,removedFromContactsOn} = contact;
      return [{...match,name,phone:phone||number,email,city,archived:Boolean(removedFromContactsOn),
        phoneInAnotherContact:phoneOwners.some(id=>id!==contact.id),
        emailInAnotherContact:emailOwners.some(id=>id!==contact.id)}];
    });
    return {id,version:data.version,application:review.application,matches};
  }
  const limit = 12;
  const page = Math.min(Math.max(0,parseInt(params.get('page'),10)||0),Math.max(0,Math.ceil(reviews.length/limit)-1));
  const end = reviews.length-page*limit;
  const items = reviews.slice(Math.max(0,end-limit),end).reverse().map(({id,application}) =>
    ({id,name:application.name||application.email||application.phone||unnamedApplicant,job:application.job,date:application.date}));
  return {items,total:reviews.length,page};
}

export function resolveApplicationReview(data,{reviewId,candidateId,decision,version}) {
  requireValue(version===data.version,'تغيّرت جهات الاتصال. أعد فتح المراجعة وحاول مرة أخرى.');
  const review = data.applicationReviews?.find(item=>item.id===reviewId);
  requireValue(review && ['merge','separate'].includes(decision),'حالة المراجعة غير متاحة.');
  if (decision==='merge') {
    const contact = data.candidates.find(item=>item.id===candidateId && review.matches.some(match=>match.id===item.id));
    requireValue(contact,'جهة الاتصال غير متاحة.');
    attachApplication(data,contact,review.application,true);
  } else newContact(data,review.application);
  data.applicationReviews=data.applicationReviews.filter(item=>item!==review);
  data.version++;
}

export class ApplicationEmailVerification {
  challenges = new Map();
  proofs = new Map();
  lastSent = new Map();
  prune(now) {
    for (const entries of [this.challenges,this.proofs,this.lastSent]) {
      for (const [id,entry] of entries) if (entry.expires<=now) entries.delete(id);
    }
  }
  issue(scope,email,now=Date.now()) {
    this.prune(now);
    requireValue(this.challenges.size<10000 && this.lastSent.size<10000,'محاولات كثيرة. حاول مجددًا بعد قليل.');
    requireValue(!this.lastSent.has(email),'يمكن طلب رمز جديد بعد مرور دقيقة.');
    const id = randomUUID(), code = String(randomInt(0,1000000)).padStart(6,'0');
    this.lastSent.set(email,{expires:now+60000});
    this.challenges.set(id,{scope,email,code,expires:now+300000,attempts:0});
    return {id,code};
  }
  verify(scope,id,code,now=Date.now()) {
    this.prune(now);
    const entry = this.challenges.get(id);
    requireValue(entry?.scope===scope,'انتهت صلاحية الرمز. اطلب رمزًا جديدًا.');
    if (++entry.attempts>=5) this.challenges.delete(id);
    requireValue(typeof code==='string' && /^\d{6}$/.test(code) &&
      timingSafeEqual(Buffer.from(code),Buffer.from(entry.code)),'رمز التحقق غير صحيح.');
    this.challenges.delete(id);
    requireValue(this.proofs.size<10000,'تعذّر إكمال التحقق الآن. حاول مجددًا بعد قليل.');
    const proof = randomUUID();
    this.proofs.set(proof,{scope,email:entry.email,expires:now+1800000});
    return {proof,email:entry.email};
  }
  emails(scope,tokens,now=Date.now()) {
    this.prune(now);
    requireValue(Array.isArray(tokens) && tokens.length<=2,'بيانات التحقق غير صالحة.');
    return tokens.map(token=>{
      const entry=this.proofs.get(token);
      requireValue(entry?.scope===scope,'انتهت صلاحية التحقق. أعد التحقق أو أرسل الطلب للمراجعة.');
      return entry.email;
    });
  }
}
