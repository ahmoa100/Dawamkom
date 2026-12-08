import { recruitmentLookup } from './recruitment-contacts.js';
import { recruitmentPhoneKey } from './recruitment-phone.js';

const form = document.querySelector('[data-job-application]');
if (form) bindApplication(form);

function bindApplication(form) {
  const submissionKey = crypto.randomUUID();
  const city = bindCityPicker(form);
  const identity = bindIdentity(form,city);
  const questions = [...form.querySelectorAll('[data-job-question]')];
  const answersFrom = () => {
    const answers = {};
    for (const question of questions) {
      const condition = question.dataset.condition && JSON.parse(question.dataset.condition);
      const hidden = Boolean(condition && answers[condition.questionId]!==condition.value);
      question.hidden = hidden;
      const controls = [...question.querySelectorAll('input,textarea,select')];
      controls.forEach(control=>control.disabled=hidden);
      if (hidden) continue;
      const multiple = question.hasAttribute('data-multiple');
      const value = multiple ? controls.filter(control=>control.checked).map(control=>control.value) : controls[0].value;
      if (multiple) controls[0].setCustomValidity(
        question.hasAttribute('data-required') && !value.length ? 'اختر إجابة واحدة على الأقل.' : '');
      answers[question.dataset.jobQuestion]=value;
    }
    return answers;
  };
  form.addEventListener('input',answersFrom);
  answersFrom();
  form.onsubmit = async event => {
    event.preventDefault();
    const submit = event.submitter;
    if (submit.disabled) return;
    const answers = answersFrom();
    if (!form.reportValidity()) return;
    submit.disabled = true;
    submit.textContent = 'جارٍ الإرسال…';
    const alert = form.querySelector('[data-application-alert]');
    alert.textContent = '';
    const {name,phone,email,city,website} = Object.fromEntries(new FormData(form));
    try {
      if (!form.hasAttribute('data-preview')) await applicationRequest(form.dataset.endpoint,
        {name,phone,email,city,website,answers,submissionKey,verification:identity.proofs(),version:Number(form.dataset.version)});
      form.hidden = true;
      const receipt = document.querySelector('[data-application-receipt]');
      receipt.hidden = false;
      receipt.focus();
    } catch (error) {
      if (error.message.startsWith('انتهت صلاحية التحقق')) identity.clear();
      alert.textContent = readableError(error,'تعذّر إرسال طلبك. تحقق من الاتصال وحاول مجددًا.');
    } finally {
      submit.disabled = false;
      submit.textContent = 'إرسال طلب التقديم';
    }
  };
}

const readableError = (error,fallback) => /[؀-ۿ]/u.test(error.message) ? error.message : fallback;
async function applicationRequest(endpoint,body) {
  const response = await fetch(endpoint,{
    method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',
    signal:AbortSignal.timeout(15000),body:JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function bindCityPicker(form) {
  const field = form.elements.city;
  if (!field) return ()=>{};
  const dialog = document.querySelector('.job-city-dialog');
  const open = form.querySelector('[data-city-picker]');
  const search = dialog.querySelector('[data-city-search]');
  const options = dialog.querySelector('[data-city-options]');
  const status = dialog.querySelector('[data-city-status]');
  const popular = ['تبوك','الرياض','جدة','مكة المكرمة','المدينة المنورة','الدمام','الخبر','أبها'];
  let cities;
  const set = value => {
    field.value = value;
    open.querySelector('#job-city-value').textContent = value || 'اختر المدينة';
  };
  const option = (name,label=name) => {
    const button = document.createElement('button');
    button.type='button';
    button.className='button secondary';
    button.textContent=label;
    button.setAttribute('aria-pressed',String(field.value===name));
    button.onclick=()=>{set(name);dialog.close();};
    return button;
  };
  const render = () => {
    const query=recruitmentLookup(search.value);
    const matches=query?(cities??popular).filter(name=>recruitmentLookup(name).includes(query)):popular;
    const limit=30;
    options.replaceChildren(...(!query?[option('','بدون تحديد')]:[]),...matches.slice(0,limit).map(name=>option(name)));
    status.textContent=!cities?'جارٍ تحميل المدن…':!matches.length?'لا توجد مدينة مطابقة.':
      matches.length>limit?'ضيّق البحث لعرض مدينتك.':'';
  };
  open.onclick=async()=>{
    search.value='';
    render();
    dialog.showModal();
    search.focus();
    if (cities) return;
    try {
      ({saudiCities:cities}=await import('./recruitment-saudi-cities.js'));
      render();
    } catch {
      status.textContent='تعذّر تحميل القائمة الكاملة. أغلق القائمة وافتحها للمحاولة مجددًا.';
    }
  };
  search.oninput=render;
  dialog.querySelector('[data-city-close]').onclick=()=>dialog.close();
  return set;
}

function bindIdentity(form,setCity) {
  const panel=form.querySelector('[data-identity]');
  if (!panel) return {proofs:()=>[],clear:()=>{}};
  const open=panel.querySelector('[data-identity-open]');
  const hint=panel.querySelector('[data-identity-hint]');
  const controls=panel.querySelector('[data-identity-controls]');
  const send=panel.querySelector('[data-send-code]');
  const confirm=panel.querySelector('[data-verify-code]');
  const manual=panel.querySelector('[data-manual-application]');
  const restore=panel.querySelector('[data-restore-contact]');
  const codeFields=panel.querySelector('[data-code-fields]');
  const email=form.elements.verifyEmail;
  const code=form.elements.verifyCode;
  const status=panel.querySelector('[data-identity-status]');
  const verified=new Map();
  const lower=value=>value.trim().toLowerCase();
  let challenge='';
  let matchedEmail='', contact=null, pending=false;
  const notify = () => {
    const draftEmail=form.elements.email;
    panel.hidden=!(draftEmail.value && draftEmail.validity.valid ||
      recruitmentPhoneKey(form.elements.phone?.value).length>=8 || verified.size);
    if (panel.hidden) return;
    hint.hidden=Boolean(verified.size);
    open.hidden=verified.has(lower(draftEmail.value));
    open.textContent=matchedEmail&&!verified.has(lower(draftEmail.value))&&draftEmail.value
      ? 'تحقق من البريد الجديد' : 'استرجاع بياناتي';
  };
  const collapse=()=>{
    controls.hidden=true;
    codeFields.hidden=true;
    email.disabled=code.disabled=true;
  };
  const clear=()=>{
    verified.clear();
    matchedEmail='';
    contact=null;
    restore.hidden=true;
    status.textContent='';
    collapse();
    notify();
  };
  form.elements.email.addEventListener('input',notify);
  form.elements.phone?.addEventListener('input',notify);
  open.onclick=()=>{
    controls.hidden=false;
    email.disabled=false;
    email.value=form.elements.email.value.trim();
    email.focus();
  };
  manual.onclick=()=>{
    clear();
    form.elements.email.focus();
  };
  restore.onclick=()=>{
    if (!contact) return;
    if(form.elements.name)form.elements.name.value=contact.name;
    if(form.elements.phone)form.elements.phone.value=contact.phone;
    if (!form.elements.email.value || lower(form.elements.email.value)===matchedEmail) form.elements.email.value=contact.email;
    if (contact.city) setCity(contact.city);
    restore.hidden=true;
    collapse();
    status.textContent='تمت تعبئة بياناتك. راجعها قبل الإرسال.';
    notify();
  };
  const perform=async callback=>{
    if (pending) return;
    pending=true;
    send.disabled=confirm.disabled=manual.disabled=open.disabled=true;
    try { await callback(); }
    catch(error) { status.textContent=readableError(error,'تعذّر التحقق. حاول مجددًا أو أكمل يدويًا.'); }
    finally {
      pending=false;
      send.disabled=confirm.disabled=manual.disabled=open.disabled=false;
    }
  };
  send.onclick=()=>{
    email.required=true;
    const valid=email.reportValidity();
    email.required=false;
    if (!valid) return;
    void perform(async()=>{
      status.textContent='جارٍ إرسال رمز التحقق…';
      const result=await applicationRequest(form.dataset.endpoint+'/verification',{action:'send',email:email.value.trim()});
      challenge=result.challenge;
      codeFields.hidden=false;
      code.disabled=false;
      code.value='';
      status.textContent='أرسلنا رمزًا إلى البريد الذي أدخلته. صلاحية الرمز ٥ دقائق.';
      code.focus();
    });
  };
  email.oninput=()=>{ challenge='';codeFields.hidden=true;code.disabled=true; };
  confirm.onclick=()=>{
    const digits=code.value.trim().replace(/[٠-٩۰-۹]/g,digit=>String(digit.charCodeAt(0)%16));
    if (!/^\d{6}$/.test(digits)) { status.textContent='أدخل رمز التحقق المكوّن من ٦ أرقام.';code.focus();return; }
    void perform(async()=>{
      status.textContent='جارٍ التحقق…';
      const result=await applicationRequest(form.dataset.endpoint+'/verification',{action:'confirm',challenge,code:digits});
      if (verified.size>=2 && !verified.has(result.email)) {
        const replace=[...verified.keys()].find(address=>address!==matchedEmail);
        verified.delete(replace);
      }
      verified.set(result.email,result.proof);
      codeFields.hidden=true;
      code.disabled=true;
      if (result.contact && (!matchedEmail || matchedEmail===result.email)) {
        contact=result.contact;
        matchedEmail=result.email;
        restore.hidden=false;
        status.textContent='وجدنا بياناتك المسجّلة. اضغط «تعبئة البيانات المحفوظة» لاسترجاعها.';
        restore.focus();
      } else {
        collapse();
        status.textContent='تم تأكيد البريد الإلكتروني. تقدر تكمل التقديم.';
        form.elements.email.focus();
      }
      notify();
    });
  };
  for (const [field,button] of [[email,send],[code,confirm]]) field.addEventListener('keydown',event=>{
    if (event.key==='Enter') { event.preventDefault();button.click(); }
  });
  notify();
  return {proofs:()=>[...verified.values()],clear};
}
