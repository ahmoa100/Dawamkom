const active = new Set();
const warn = event => {
  event.preventDefault();
  event.returnValue = '';
};

// Warn before leaving the page while any save is still on its way.
export function holdUnload() {
  const operation = Symbol();
  if (!active.size) window.addEventListener('beforeunload', warn);
  active.add(operation);
  return () => {
    active.delete(operation);
    if (!active.size) window.removeEventListener('beforeunload', warn);
  };
}

export async function saveInBackground(url, options) {
  const release = holdUnload();
  try {
    return await fetch(url, options);
  } finally {
    release();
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
