
const form = document.querySelector('[data-job-application]');
if (form) form.onsubmit = async event => {
  event.preventDefault();
  const submit = event.submitter;
  if (submit.disabled) return;
  submit.disabled = true;
  submit.textContent = 'جارٍ الإرسال…';
  const alert = form.querySelector('[role=alert]');
  alert.textContent = '';
  const values = Object.fromEntries(new FormData(form));
  const answers = Object.fromEntries(Object.entries(values)
    .filter(([name]) => name.startsWith('answer-')).map(([name,value]) => [name.slice(7),value]));
  try {
    const {name, phone, email, city, website} = values;
    const response = await fetch(form.dataset.endpoint,{
      method:'POST', headers:{'Content-Type':'application/json'}, credentials:'omit', signal:AbortSignal.timeout(15000),
      body:JSON.stringify({name,phone,email,city,website,answers,version:Number(form.dataset.version)}),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    form.hidden = true;
    const receipt = document.querySelector('[data-application-receipt]');
    receipt.hidden = false;
    receipt.focus();
  } catch (error) {
    alert.textContent = /[؀-ۿ]/u.test(error.message) ? error.message : 'تعذّر إرسال طلبك. تحقق من الاتصال وحاول مجددًا.';
  } finally {
    submit.disabled = false;
    submit.textContent = 'إرسال طلب التقديم';
  }
};
