const messages = {
  ar: {
    email: 'تسجيل الدخول بالبريد الإلكتروني', submit: 'متابعة', select: 'اختر المؤسسة',
    empty: 'لم نجد مؤسسة مفعّلة تطابق البيانات المدخلة.', error: 'تعذّر البحث. حاول مرة أخرى.',
    title: 'تسجيل الدخول | دوامكم',
  },
  en: {
    email: 'Sign in by email', submit: 'Continue', select: 'Choose your organization',
    empty: 'No active organization matches your search.', error: 'Search failed. Please try again.',
    title: 'Sign in | Dawamkom',
  },
};
const $ = id => document.getElementById(id);
const form = $('workspace-search');
const input = $('search-input');
const submit = $('search-submit');
const status = $('search-status');
const results = $('search-results');
let language = 'ar';
let matches = [];
let message = '';
let searchedEmail = '';
let search;

const passwordForm = $('workspace-password');
const browserChange = $('workspace-browser-change');
const passwordStatus = $('workspace-password-status');
const passwordSubmit = $('workspace-password-submit');
const back = $('workspace-back');
let selectedCompany;

function chooseCompany(company) {
  selectedCompany = company;
  form.hidden = status.hidden = results.hidden = Boolean(company);
  passwordForm.hidden = !company;
  browserChange.hidden = true;
  passwordStatus.textContent = '';
  passwordForm.reset();
  $('workspace-forgot').href = company
    ? '/forgot-password?company='+company.prefix.split('/').at(-1)+'&kind=all' : '/forgot-password';
  if (company) {
    $('workspace-company-name').textContent = company.name;
    passwordForm.elements.email.value = searchedEmail;
    passwordForm.elements.password.focus();
  } else results.querySelector('button')?.focus();
}

async function authenticate(requestChange = false) {
  const company = selectedCompany;
  if (!company || !passwordForm.reportValidity()) return;
  const {email,password,savePassword} = passwordForm.elements;
  const credentials = {email:email.value,password:password.value};
  const shouldSave = savePassword.checked;
  passwordSubmit.disabled = browserChange.disabled = back.disabled = true;
  passwordStatus.textContent = '';
  const post = url => fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...credentials,requestChange})});
  try {
    let response = company.admin && !requestChange ? await post(company.prefix+'/access') : null;
    const employee = company.employee && (!response || response.status === 401);
    if (employee) response = await post(company.prefix+'/api/employee/login');
    if (!response) return;
    const result = await response.json();
    if (result.changeRequired) {
      browserChange.hidden = false;
      passwordStatus.textContent = language==='ar' ? 'هذا المتصفح غير معتمد. قدّم طلب تغيير المتصفح.' : 'This browser needs approval. Request a browser change.';
      return;
    }
    if (!response.ok) throw new Error(result.error);
    const destination = company.prefix + (employee ? '/employee' : '/');
    const remember = shouldSave && (!employee || result.approved);
    try {
      if (remember) localStorage.setItem('dawamkom-remembered-workspace',destination);
      else localStorage.removeItem('dawamkom-remembered-workspace');
    } catch {}
    if (remember && window.PasswordCredential && navigator.credentials?.store) {
      try {
        await navigator.credentials.store(new PasswordCredential({id:credentials.email,password:credentials.password,name:company.name}));
      } catch {}
    }
    location.assign(destination);
  } catch (error) {
    passwordStatus.textContent = error.message || messages[language].error;
  } finally {
    passwordSubmit.disabled = browserChange.disabled = back.disabled = false;
  }
}

back.onclick = () => chooseCompany(null);
passwordForm.onsubmit = event => { event.preventDefault(); void authenticate(); };
browserChange.onclick = () => void authenticate(true);

function renderResults() {
  status.textContent = messages[language][message] ?? '';
  results.replaceChildren();
  const companies = new Map();
  for (const match of matches) {
    const prefix = match.url.match(/^(\/company\/[a-f0-9-]{36})\/(login|employee)$/)?.[1];
    if (!prefix) continue;
    const company = companies.get(prefix) ?? {prefix,name:match.name};
    company[match.role === 'admin' ? 'admin' : 'employee'] = true;
    companies.set(prefix,company);
  }
  for (const company of companies.values()) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button secondary';
    button.textContent = company.name;
    button.onclick = () => chooseCompany(company);
    results.append(button);
  }
}

function render() {
  const copy = messages[language];
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  document.title = copy.title;
  $('login-brand').textContent = language === 'ar' ? 'دوامكم' : 'Dawamkom';
  $('login-language').textContent = language === 'ar' ? '◎ EN' : '◎ العربية';
  $('login-language').lang = language === 'ar' ? 'en' : 'ar';
  $('search-label').textContent = copy.email;
  submit.textContent = copy.submit;
  $('workspace-forgot').textContent=language==='ar'?'نسيت كلمة المرور؟':'Forgot your password?';
  const arabic = language === 'ar';
  const localize = (ar, en) => arabic ? ar : en;
  const intro = document.querySelector('.workspace-login-intro');
  intro.querySelector('.workspace-login-kicker').textContent=localize('منصة الحضور والموارد البشرية','Attendance and HR platform');
  $('login-intro-title').textContent=localize('كل وردية وطلب ومسير راتب بوضوح كامل.','Every shift, request and payroll run in one place.');
  $('login-intro-description').textContent=localize('سجّل الدخول ببريدك الوظيفي المعتمد لفتح لوحة الإدارة أو بوابة الموظف في دوامكم بسهولة وأمان.','Sign in with your work email to open the dashboard or employee portal.');
  const benefits=[
    ['تحقق جغرافي دقيق للفروع واعتماد آمن للأجهزة','Branch location checks and secure device approvals'],
    ['اعتماد فوري للإجازات وتصحيح البصمة وسلاسل الموافقات','Leave approvals, punch corrections and approval chains'],
    ['مسيرات الرواتب وأرصدة الإجازات وتنبيهات انتهاء المستندات','Payroll, leave balances and document expiry reminders'],
  ];
  intro.querySelectorAll('li').forEach((item,index)=>{item.textContent=localize(...benefits[index]);});
  const appearance=document.querySelector('.workspace-login-appearance');
  appearance.setAttribute('aria-label',localize('المظهر','Appearance'));
  appearance.querySelectorAll('span').forEach((item,index)=>{item.textContent=localize(...[['داكن','Dark'],['فاتح','Light'],['متوسط','Medium']][index]);});
  back.textContent=localize('تغيير الشركة','Change company');
  $('workspace-password-label').textContent=localize('كلمة المرور','Password');
  $('workspace-save-label').textContent=localize('حفظ كلمة المرور على هذا الجهاز','Save password on this device');
  passwordSubmit.textContent=localize('دخول','Sign in');
  browserChange.textContent=localize('طلب تغيير المتصفح','Request browser change');
  $('workspace-demo').textContent=localize('معاينة لوحة التحكم التجريبية ←','Preview the demo dashboard →');
  renderResults();
}

$('login-language').onclick = () => {
  language = language === 'ar' ? 'en' : 'ar';
  render();
};
function resetSearch() {
  search?.abort();
  search = undefined;
  submit.disabled = false;
  matches = [];
  message = '';
  renderResults();
}
input.addEventListener('input', resetSearch);
function pastedEmail(text) {
  const addresses = text?.match(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?)+/gi);
  return addresses?.length === 1 && addresses[0].length <= input.maxLength ? addresses[0] : null;
}
input.addEventListener('paste', event => {
  const email = pastedEmail(event.clipboardData?.getData('text/plain'));
  if (!email) return;
  event.preventDefault();
  input.value = email;
  resetSearch();
});
input.addEventListener('input', event => {
  if (event.inputType !== 'insertFromPaste' || input.validity.valid) return;
  const email = pastedEmail(input.value);
  if (email) input.value = email;
});
form.onsubmit = async event => {
  event.preventDefault();
  resetSearch();
  const request = new AbortController();
  search = request;
  const value = input.value.trim();
  submit.disabled = true;
  try {
    const response = await fetch('/api/workspace-lookup', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: value }), signal: request.signal,
    });
    if (!response.ok) throw new Error('Search failed');
    const data = await response.json();
    if (search !== request) return;
    searchedEmail = value;
    matches = data.matches;
    message = matches.length ? 'select' : 'empty';
  } catch {
    if (search === request) message = 'error';
  } finally {
    if (search === request) {
      submit.disabled = false;
      renderResults();
      results.querySelector('button')?.focus();
    }
  }
};
render();
async function resumeWorkspace() {
  let redirecting = false;
  try {
    if (new URLSearchParams(location.search).get('signed-out') === '1') {
      localStorage.removeItem('dawamkom-remembered-workspace');
      return;
    }
    const path = localStorage.getItem('dawamkom-remembered-workspace');
    const match = path?.match(/^(\/company\/[a-f0-9-]{36})\/(employee)?$/);
    if (!match) return;
    if (match[2]) { redirecting = true; location.replace(path); return; }
    const endpoint = match[2] ? '/api/employee/session' : '/api/company-session';
    const response = await fetch(match[1] + endpoint, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
    if (response.ok && !input.value && !search) { redirecting = true; location.replace(path); return; }
    if ([401, 403, 404].includes(response.status)) localStorage.removeItem('dawamkom-remembered-workspace');
  } catch {}
  finally { if (!redirecting) document.documentElement.classList.remove('session-restoring'); }
}
void resumeWorkspace();
