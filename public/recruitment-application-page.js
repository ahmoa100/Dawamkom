const esc = value => String(value ?? '').replace(/[&<>"']/g,ch=>'&#'+ch.charCodeAt(0)+';');
const field = (label,name,type,attributes) =>
  '<label>'+label+'<input type="'+type+'" name="'+name+'" '+attributes+'></label>';

export const applicationQuestionLimit = 30;
export const applicationFields = Object.freeze({name:'الاسم الكامل',phone:'رقم الجوال',email:'البريد الإلكتروني',city:'المدينة'});
export const applicationShortCode = id => String(id??'').replace(/-/g,'').slice(0,8).toLowerCase();
export const applicationShortPath = id => '/a/'+applicationShortCode(id);
export const enabledApplicationFields = form => Object.keys(applicationFields).filter(key=>form?.contactFields?.includes(key)??true);

const cityPicker = '<div class="job-city"><span id="job-city-label">المدينة</span>'+
  '<input type="hidden" name="city"><button class="button secondary" type="button" data-city-picker aria-haspopup="dialog" aria-labelledby="job-city-label job-city-value"><span id="job-city-value">اختر المدينة</span><span aria-hidden="true">⌄</span></button></div>';
const cityDialog = '<dialog class="job-city-dialog" aria-labelledby="job-city-title"><div><h2 id="job-city-title">اختر المدينة</h2><button type="button" class="button secondary compact" data-city-close aria-label="إغلاق">×</button></div>'+
  '<label>ابحث عن مدينة<input type="search" data-city-search autocomplete="off"></label><p role="status" data-city-status></p><div data-city-options></div></dialog>';
const contactInputs = {
  name:field(applicationFields.name,'name','text','required maxlength="120" autocomplete="name"'),
  phone:field(applicationFields.phone,'phone','tel','required maxlength="40" autocomplete="tel" dir="ltr"'),
  email:field(applicationFields.email,'email','email','required maxlength="254" autocomplete="email" dir="ltr"'),
  city:cityPicker,
};

const verificationFields = '<aside class="job-identity" data-identity hidden>'+
  '<p data-identity-message>لدينا معلوماتك من طلب توظيف سابق. اضغط موافق للتحقق وتعبئة بياناتك تلقائياً.</p>'+
  '<fieldset class="job-identity-channels" data-identity-channels><legend>أرسل رمز التحقق إلى</legend></fieldset>'+
  '<div class="job-identity-actions" data-identity-actions><button class="button primary" type="button" data-identity-accept>موافق</button>'+
  '<button class="button secondary" type="button" data-identity-dismiss>لا، أكمل بنفسي</button></div>'+
  '<div data-code-fields hidden>'+field('رمز التحقق','verifyCode','text','maxlength="6" inputmode="numeric" autocomplete="one-time-code" dir="ltr" disabled')+
  '<div class="job-identity-actions"><button class="button primary" type="button" data-verify-code>تأكيد الرمز</button>'+
  '<button class="button secondary" type="button" data-resend-code>إعادة إرسال الرمز</button></div></div>'+
  '<p data-identity-status role="status"></p>'+
  '</aside>';

function questionMarkup({id,label,type,required,options,condition}) {
  const name = 'answer-'+esc(id);
  const heading = esc(label)+(required?'':' <small>اختياري</small>');
  const needed = required ? ' required' : '';
  const attributes = ' data-job-question="'+esc(id)+'"'+(condition
    ? ' data-condition="'+esc(JSON.stringify(condition))+'" hidden' : '');
  if (type==='multiple') return '<fieldset'+attributes+' data-multiple'+(required?' data-required':'')+'><legend>'+heading+'</legend>'+
    options.map(option=>'<label class="job-application-choice"><input type="checkbox" name="'+name+'" value="'+esc(option)+'">'+esc(option)+'</label>').join('')+'</fieldset>';
  const control = ['choice','yesNo'].includes(type)
    ? '<select name="'+name+'"'+needed+'><option value="">اختر إجابة</option>'+
      (type==='yesNo'?['نعم','لا']:options).map(option=>'<option value="'+esc(option)+'">'+esc(option)+'</option>').join('')+'</select>'
    : type==='long' ? '<textarea name="'+name+'" rows="4" maxlength="1000"'+needed+'></textarea>'
    : '<input name="'+name+'" maxlength="200"'+needed+'>';
  return '<label'+attributes+'>'+heading+control+'</label>';
}

function generalInfoMarkup(form) {
  const info = String(form.generalInfo ?? '').trim();
  if (!info) return form.introduction ? '<p class="job-form-intro">'+esc(form.introduction)+'</p>' : '';
  return '<div class="job-form-intro job-form-intro-row">'+(form.introduction?'<p>'+esc(form.introduction)+'</p>':'<p>قبل التقديم، اطّلع على المعلومات العامة.</p>')+
    '<button class="button secondary job-info-open" type="button" popovertarget="job-general-info">يرجى القراءة أولاً</button></div>'+
    '<div class="job-info-sheet" id="job-general-info" popover role="dialog" aria-labelledby="job-general-info-title"><div class="job-info-head"><h2 id="job-general-info-title">معلومات عامة</h2>'+
    '<button class="button secondary compact" type="button" popovertarget="job-general-info" popovertargetaction="hide" aria-label="إغلاق">×</button></div>'+
    '<p class="job-info-text">'+esc(info)+'</p>'+
    '<button class="button primary job-info-done" type="button" popovertarget="job-general-info" popovertargetaction="hide">قرأت المعلومات</button></div>';
}

export function renderApplicationPage({company,job,form,endpoint='',verification=false,preview=false,logo=''}) {
  const title = form?.title || 'رابط التقديم غير متاح';
  const contactFields = enabledApplicationFields(form);
  const verify = verification && !preview && (contactFields.includes('email') || contactFields.includes('phone'));
  return '<!doctype html><html lang="ar" dir="rtl" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta name="robots" content="noindex,nofollow"><title>'+esc(title)+'</title>'+
    '<link rel="stylesheet" href="/style.css"><script type="module" src="/public-job-application.js"></script></head>'+
    '<body class="public-job-application"><main><header>'+(logo?'<img class="job-application-logo" src="'+esc(logo)+'" alt="'+esc(company)+'">':'<p>'+esc(company)+'</p>')+'<h1>'+esc(title)+'</h1>'+
    (form ? '</header>'+
      (preview?'<p class="job-form-intro">معاينة فقط. لن يُحفظ أي طلب.</p>':'')+
      generalInfoMarkup(form)+
      '<form method="post" action="'+esc(endpoint)+'" data-job-application data-endpoint="'+esc(endpoint)+'" data-version="'+esc(form.version)+'"'+(preview?' data-preview':'')+'>'+
      (contactFields.length?'<section><h2>بيانات التواصل</h2>'+contactFields.map(key=>contactInputs[key]).join('')+
        (verify?verificationFields:'')+'</section>':'')+
      (form.questions.length?'<section><h2>أسئلة التقديم</h2>'+form.questions.map(questionMarkup).join('')+'</section>':'')+
      '<label hidden aria-hidden="true">اترك هذا الحقل فارغًا<input type="text" name="website" autocomplete="off" tabindex="-1"></label>'+
      '<p data-application-alert role="alert"></p><button class="button primary" type="submit">إرسال طلب التقديم</button></form>'+
      (contactFields.includes('city')?cityDialog:'')+
      '<section data-application-receipt hidden tabindex="-1"><h2>'+ (preview?'اكتملت تجربة التقديم':'تم استلام طلبك')+
      '</h2><p>'+(preview?'هذه معاينة للنموذج.':'شكرًا لتقديمك. سيتواصل معك فريق التوظيف عند متابعة الطلب.')+'</p></section>'
      : '</header><p>تواصل مع جهة التوظيف للحصول على رابط تقديم متاح.</p>')+'</main></body></html>';
}
