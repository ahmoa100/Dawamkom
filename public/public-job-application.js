import { recruitmentLookup } from './recruitment-contacts.js';
import { recruitmentPhoneKey } from './recruitment-phone.js';

const form = document.querySelector('[data-job-application]');
if (form) bindApplication(form);

function bindApplication(form) {
  const submissionKey = crypto.randomUUID();
  const cityPicker = bindCityPicker(form);
  const identity = bindIdentity(form,cityPicker);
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
    if (!form.reportValidity() || !cityPicker.check()) return;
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
  if (!field) return Object.assign(()=>{},{check:()=>true});
  const dialog = document.querySelector('.job-city-dialog');
  const open = form.querySelector('[data-city-picker]');
  const search = dialog.querySelector('[data-city-search]');
  const options = dialog.querySelector('[data-city-options]');
  const status = dialog.querySelector('[data-city-status]');
  const popular = ['تبوك','الرياض','جدة','مكة المكرمة','المدينة المنورة','الدمام','الخبر','أبها'];
  let cities;
  const missing = document.createElement('p');
  missing.className = 'job-city-missing';
  missing.setAttribute('role','alert');
  missing.textContent = 'اختر المدينة.';
  missing.hidden = true;
  open.after(missing);
  const set = value => {
    field.value = value;
    open.querySelector('#job-city-value').textContent = value || 'اختر المدينة';
    if (value) { missing.hidden = true; open.removeAttribute('aria-invalid'); }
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
    options.replaceChildren(...matches.slice(0,limit).map(name=>option(name)));
    status.textContent=!cities?'جارٍ تحميل المدن…':!matches.length?'لا توجد مدينة مطابقة.':
      matches.length>limit?'ضيّق البحث لعرض مدينتك.':'';
  };
  open.onclick=async()=>{
    search.value='';
    render();
    dialog.showModal();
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
  set.check = () => {
    if (field.value) return true;
    missing.hidden = false;
    open.setAttribute('aria-invalid','true');
    open.focus();
    open.scrollIntoView({block:'center'});
    return false;
  };
  return set;
}

const westernDigits = value => String(value ?? '').trim().replace(/[٠-٩۰-۹]/g,digit=>String(digit.charCodeAt(0)%16));

function fillAnswers(form,answers) {
  for (const question of form.querySelectorAll('[data-job-question]')) {
    const value = answers?.[question.dataset.jobQuestion];
    if (value===undefined) continue;
    const controls = [...question.querySelectorAll('input,textarea,select')];
    if (question.hasAttribute('data-multiple')) {
      if (controls.some(control=>control.checked)) continue;
      for (const control of controls) control.checked = value.includes(control.value);
    } else if (!controls[0].value) controls[0].value = value;
  }
}

function bindIdentity(form,setCity) {
  const panel=form.querySelector('[data-identity]');
  if (!panel) return {proofs:()=>[],clear:()=>{}};
  const message=panel.querySelector('[data-identity-message]');
  const actions=panel.querySelector('[data-identity-actions]');
  const channels=panel.querySelector('[data-identity-channels]');
  const accept=panel.querySelector('[data-identity-accept]');
  const dismiss=panel.querySelector('[data-identity-dismiss]');
  const codeFields=panel.querySelector('[data-code-fields]');
  const confirm=panel.querySelector('[data-verify-code]');
  const resend=panel.querySelector('[data-resend-code]');
  const code=form.elements.verifyCode;
  const status=panel.querySelector('[data-identity-status]');
  const emailField=form.elements.email, phoneField=form.elements.phone;
  const checked=new Set();
  let lookup='', challenge='', proof='', pending=false, closed=false, cooldown=0, timer=0;
  const buttons=[accept,dismiss,confirm,resend];
  const identity=()=>{
    const email=emailField&&emailField.value.trim()&&emailField.validity.valid?emailField.value.trim().toLowerCase():'';
    const phone=phoneField&&recruitmentPhoneKey(phoneField.value).length>=9?phoneField.value.trim():'';
    return {email,phone};
  };
  const tick=()=>{
    clearInterval(timer);
    const update=()=>{
      const left=Math.max(0,Math.ceil((cooldown-Date.now())/1000));
      resend.disabled=pending||left>0;
      resend.textContent=left?'إعادة الإرسال بعد '+left.toLocaleString('ar-SA')+' ث':'إعادة إرسال الرمز';
      if (!left) clearInterval(timer);
    };
    update();
    timer=setInterval(update,1000);
  };
  const perform=async callback=>{
    if (pending) return;
    pending=true;
    buttons.forEach(button=>button.disabled=true);
    try { await callback(); }
    catch(error) { status.textContent=readableError(error,'تعذّر التحقق. حاول مجددًا أو أكمل النموذج يدويًا.'); }
    finally {
      pending=false;
      buttons.forEach(button=>button.disabled=false);
      if (challenge) tick();
    }
  };
  const close=()=>{
    closed=true;
    panel.hidden=true;
    clearInterval(timer);
  };
  const clear=()=>{ proof=''; };
  const check=()=>{
    if (closed||pending||proof||lookup) return;
    const {email,phone}=identity();
    const key=email+'|'+recruitmentPhoneKey(phone);
    if ((!email&&!phone)||checked.has(key)) return;
    checked.add(key);
    void (async()=>{
      try {
        const result=await applicationRequest(form.dataset.endpoint+'/verification',{action:'lookup',email,phone});
        if (!result.found || closed || proof) return;
        lookup=result.lookup;
        const labels={whatsapp:'واتساب',email:'الإيميل'};
        channels.replaceChildren(channels.querySelector('legend'),...[...result.options].sort((a,b)=>(a.channel==='whatsapp'?0:1)-(b.channel==='whatsapp'?0:1)).map((option,index)=>{
          const label=document.createElement('label');
          label.className='job-application-choice job-identity-channel';
          const input=document.createElement('input');
          Object.assign(input,{type:'radio',name:'verifyChannel',value:option.channel,checked:index===0});
          const hint=document.createElement('bdi');
          hint.dir='ltr';
          const at=option.hint.indexOf('@');
          if (at>0) hint.append(option.hint.slice(0,at),document.createElement('wbr'),option.hint.slice(at));
          else hint.textContent=option.hint;
          const text=document.createElement('span');
          const name=document.createElement('strong');
          name.textContent=labels[option.channel];
          text.append(name,hint);
          label.append(input,text);
          return label;
        }));
        panel.hidden=false;
        message.hidden=actions.hidden=channels.hidden=false;
      } catch { /* lookup is optional: the applicant simply fills the form. */ }
    })();
  };
  emailField?.addEventListener('change',check);
  phoneField?.addEventListener('change',check);
  dismiss.onclick=close;
  const sendCode=()=>perform(async()=>{
    status.textContent='جارٍ إرسال رمز التحقق…';
    const channel=form.querySelector('[name=verifyChannel]:checked')?.value;
    const result=await applicationRequest(form.dataset.endpoint+'/verification',{action:'send',lookup,channel});
    challenge=result.challenge;
    cooldown=Date.now()+60000;
    message.hidden=actions.hidden=channels.hidden=true;
    codeFields.hidden=false;
    code.disabled=false;
    code.value='';
    const minutes=Number(result.minutes||10).toLocaleString('ar-SA');
    status.textContent=(result.channel==='whatsapp'
      ? 'أرسلنا رمز التحقق عبر واتساب إلى رقم الجوال الذي اخترته.'
      : 'أرسلنا رمز التحقق إلى البريد الإلكتروني الذي اخترته.')+' صلاحية الرمز '+minutes+' دقائق.';
    code.focus();
  });
  accept.onclick=()=>void sendCode();
  resend.onclick=()=>void sendCode();
  confirm.onclick=()=>{
    const digits=westernDigits(code.value);
    if (!/^\d{6}$/.test(digits)) { status.textContent='أدخل رمز التحقق المكوّن من ٦ أرقام.';code.focus();return; }
    void perform(async()=>{
      status.textContent='جارٍ التحقق…';
      let result;
      try { result=await applicationRequest(form.dataset.endpoint+'/verification',{action:'confirm',challenge,code:digits}); }
      catch(error) {
        if (/انتهت/.test(error.message)) { code.value=''; }
        throw error;
      }
      proof=result.proof;
      challenge='';
      const saved=result.contact??{};
      for (const key of ['name','phone','email']) {
        const input=form.elements[key];
        if (input && !input.value.trim() && saved[key]) input.value=saved[key];
      }
      if (saved.city && form.elements.city && !form.elements.city.value) setCity(saved.city);
      fillAnswers(form,result.answers);
      form.dispatchEvent(new Event('input',{bubbles:true}));
      codeFields.hidden=true;
      code.disabled=true;
      clearInterval(timer);
      status.textContent='تمت تعبئة بياناتك من طلبك السابق. راجعها وعدّل ما تريد، ثم أكمل الحقول الناقصة.';
      (form.elements.name??form.querySelector('[data-job-question]:not([hidden]) input, [data-job-question]:not([hidden]) select, [data-job-question]:not([hidden]) textarea'))?.focus();
    });
  };
  code.addEventListener('keydown',event=>{
    if (event.key==='Enter') { event.preventDefault();confirm.click(); }
  });
  return {proofs:()=>proof?[proof]:[],clear};
}
