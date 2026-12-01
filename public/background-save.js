const active = new Set();
let indicator;
let notice;
let timer;
let outcome = 'saved';
let pendingTimer;
const warn = event => {
  event.preventDefault();
  event.returnValue = '';
};

function show(state) {
  if (!indicator) {
    indicator = document.createElement('aside');
    indicator.className = 'background-save';
    if (typeof indicator.showPopover === 'function') indicator.popover = 'manual';
    notice = document.createElement('span');
    notice.setAttribute('role', 'status');
    const spinner = document.createElement('span');
    spinner.className = 'background-save-spinner';
    spinner.setAttribute('aria-hidden', 'true');
    for (let index = 0; index < 8; index++) {
      const spoke = document.createElement('i');
      spoke.style.setProperty('--spoke', index);
      spinner.append(spoke);
    }
    indicator.append(spinner, notice);
    indicator.onclick = () => {
      if (!active.size) hide();
    };
    document.body.append(indicator);
  }
  const ar = document.documentElement.lang.startsWith('ar');
  notice.textContent = {
    saving: ar ? 'جارٍ الحفظ… يمكنك متابعة العمل' : 'Saving… You can keep working',
    saved: ar ? 'تم الحفظ' : 'Saved',
    failed: ar ? 'تعذّر الحفظ. راجع المدخلات وحاول مجددًا.' : 'Save failed. Check your input and try again.',
    unknown: ar ? 'لم يصل تأكيد الحفظ. تحقّق من النتيجة قبل إعادة المحاولة.' : 'Save unconfirmed. Check the result before retrying.',
  }[state];
  indicator.dataset.state = state;
  indicator.hidden = false;
  if (indicator.popover && !indicator.matches(':popover-open')) indicator.showPopover();
}

function hide() {
  if (indicator.popover && indicator.matches(':popover-open')) indicator.hidePopover();
  indicator.hidden = true;
}

export async function saveInBackground(url, options) {
  const operation = Symbol();
  if (!active.size) {
    window.addEventListener('beforeunload', warn);
    outcome = 'saved';
  }
  active.add(operation);
  clearTimeout(timer);
  if (active.size === 1) pendingTimer = setTimeout(() => show('saving'), 150);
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
      clearTimeout(pendingTimer);
      window.removeEventListener('beforeunload', warn);
      show(outcome);
      if (outcome === 'saved') timer = setTimeout(hide, 2500);
    }
  }
}

// Keep the operation's control busy without blocking unrelated controls.
export function ticketClosureDialog(L, request, submit) {
  const dialog = document.createElement('dialog');
  dialog.className = 'catalog-dialog employee-sheet';
  const title = request ? L('تسليم المهمة وطلب الإغلاق','Submit task for closure') : L('تسليم المهمة وإغلاق التذكرة','Submit and close ticket');
  dialog.setAttribute('aria-label',title);
  dialog.innerHTML = '<h2>'+title+'</h2><form><label>'+L('ملاحظة الإغلاق (اختيارية)','Closure note (optional)')+
    '<textarea name="closureNote" maxlength="2000" rows="3"></textarea></label><p role="alert"></p><div class="actions"><button type="submit" class="button primary">'+
    (request?L('إرسال طلب الإغلاق','Send closure request'):L('إغلاق التذكرة','Close ticket'))+
    '</button><button type="button" class="button secondary" data-cancel>'+L('إلغاء','Cancel')+'</button></div></form>';
  const form = dialog.querySelector('form');
  const error = form.querySelector('[role=alert]');
  form.querySelector('[data-cancel]').onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();
  form.onsubmit = async event => {
    event.preventDefault();
    const finish = beginSaveControl(event.submitter);
    if (!finish) return;
    error.textContent = '';
    try { await submit(form.elements.closureNote.value); if (dialog.open) dialog.close(); }
    catch (failure) { error.textContent = failure.message; }
    finally { finish(); }
  };
  document.body.append(dialog);
  dialog.showModal();
}

export function beginSaveControl(control) {
  if (!control || control.disabled) return null;
  const previousBusy = control.getAttribute('aria-busy');
  control.disabled = true;
  control.setAttribute('aria-busy', 'true');
  control.setAttribute('data-save-pending', '');
  return () => {
    control.removeAttribute('data-save-pending');
    if (previousBusy === null) control.removeAttribute('aria-busy');
    else control.setAttribute('aria-busy', previousBusy);
    control.disabled = false;
  };
}
