const active = new Set();
let indicator;
let timer;
let outcome = 'saved';
const warn = event => {
  event.preventDefault();
  event.returnValue = '';
};

function show(state) {
  if (!indicator) {
    indicator = document.createElement('aside');
    indicator.className = 'background-save';
    const notice = document.createElement('span');
    notice.setAttribute('role', 'status');
    indicator.append(notice);
    indicator.onclick = () => {
      if (!active.size) indicator.hidden = true;
    };
    document.body.append(indicator);
  }
  const ar = document.documentElement.lang.startsWith('ar');
  indicator.firstChild.textContent = {
    saving: ar ? 'جارٍ الحفظ… يمكنك متابعة العمل' : 'Saving… You can keep working',
    saved: ar ? 'تم الحفظ' : 'Saved',
    failed: ar ? 'تعذّر الحفظ. راجع المدخلات وحاول مجددًا.' : 'Save failed. Check your input and try again.',
    unknown: ar ? 'لم يصل تأكيد الحفظ. تحقّق من النتيجة قبل إعادة المحاولة.' : 'Save unconfirmed. Check the result before retrying.',
  }[state];
  indicator.dataset.state = state;
  indicator.hidden = false;
}

export async function saveInBackground(url, options) {
  const operation = Symbol();
  if (!active.size) {
    window.addEventListener('beforeunload', warn);
    outcome = 'saved';
  }
  active.add(operation);
  clearTimeout(timer);
  show('saving');
  try {
    const response = await fetch(url, options);
    const result = await response.clone().json().catch(() => null);
    if (response.status >= 500 || !result) outcome = 'unknown';
    else if ((!response.ok || result.ok === false) && outcome !== 'unknown') outcome = 'failed';
    return response;
  } catch (error) {
    outcome = 'unknown';
    throw error;
  } finally {
    active.delete(operation);
    if (!active.size) {
      window.removeEventListener('beforeunload', warn);
      show(outcome);
      if (outcome === 'saved') timer = setTimeout(() => { indicator.hidden = true; }, 2500);
    }
  }
}
