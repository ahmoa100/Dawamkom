import {icon} from './ux.js';
import {bindCopyIndicator,confirmClipboardCopy,writeClipboardText} from './document-wallet.js';
import {beginSaveControl} from './background-save.js';
import {sendWithRetry} from './optimistic-save.js';

export function mountAccountWallet({companyPrefix,L,esc,bindSideDrawer,defaultAccounts}) {
  const panel=document.querySelector('[data-wallet-accounts]');
  if(!panel)return;
  const tabs=[...document.querySelectorAll('[data-wallet-tab]')];
  const documents=document.querySelector('.document-wallet');
  const documentActions=document.querySelector('.document-wallet-toolbar');
  const headerActions=document.querySelector('[data-wallet-account-actions]');
  const add=headerActions.querySelector('button');
  const list=panel.querySelector('[data-wallet-list]');
  const search=panel.querySelector('input');
  const feedback=panel.querySelector('[role=status]');
  const copyStatus=document.createElement('span');
  copyStatus.className='wallet-copy-status';
  copyStatus.setAttribute('role','status');
  panel.append(copyStatus);
  const endpoint=companyPrefix+'/api/wallet-accounts';
  const labels={url:L('رابط الموقع','Website URL'),username:L('اسم المستخدم','Username'),password:L('كلمة المرور','Password')};
  const masked='••••••••••••';
  const untitled=L('حساب بدون اسم','Unnamed account');
  let snapshot;
  let loaded;
  let active;
  let revealed='';
  let generation=0;

  async function request(params='',body) {
    const response=body
      ? await sendWithRetry(endpoint+params,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)},{timeout:15000})
      : await fetch(endpoint+params,{cache:'no-store',signal:AbortSignal.timeout(10000)});
    const data=await response.json().catch(()=>null);
    if(!response.ok||!data)throw Error(data?.error||L('تعذّر الوصول إلى الحسابات. حاول مرة أخرى.','Accounts are unavailable. Try again.'));
    return data;
  }

  const action=(name,label,attrs)=>'<button class="button secondary compact wallet-account-icon" type="button" '+attrs+
    ' title="'+esc(label)+'" aria-label="'+esc(label)+'">'+icon(name)+'</button>';
  const field=(key,value,available,extras='')=>'<div class="wallet-account-row'+(key==='url'?' wallet-account-site':'')+'"><div><dt>'+labels[key]+'</dt>'+
    (available&&key==='url'?'':'<dd><bdi data-account-value="'+key+'">'+esc(available?value:L('غير مضاف','Not set'))+'</bdi></dd>')+
    '</div><div class="wallet-account-tools">'+(available?extras+
    action('copy',L('نسخ ','Copy ')+labels[key],'data-account-copy="'+key+'"'):'')+'</div></div>';
  function card(account){
    return '<article class="wallet-account-card" data-wallet-id="'+esc(account.id)+'"><header><div><span class="wallet-account-mark">'+
      icon('key')+'</span><h2>'+esc(account.name||untitled)+'</h2></div>'+
      (snapshot.canManage?'<button type="button" class="button secondary compact" data-edit-account>'+icon('edit')+
        L('تعديل','Edit')+'</button>':'')+'</header>'+
      (snapshot.canView?'<dl>'+field('url',null,Boolean(account.url))+field('username',account.username,Boolean(account.username))+
        field('password',masked,account.hasPassword!==false,
        action('eye',L('إظهار كلمة المرور','Show password'),'data-account-reveal aria-pressed="false"'))+'</dl>':'')+'</article>';
  }
  function render(){
    if(!active||!panel.isConnected)return;
    add.hidden=!snapshot?.canManage;
    if(!snapshot)return;
    const term=search.value.trim().toLocaleLowerCase();
    const rows=snapshot.accounts.filter(item=>[item.name||untitled,item.url,item.username].some(value=>value?.toLocaleLowerCase().includes(term)));
    list.innerHTML=rows.length?rows.map(card).join(''):
      '<p class="hint">'+(term?L('لا توجد حسابات مطابقة.','No matching accounts.'):L('لا توجد حسابات بعد.','No accounts yet.'))+'</p>';
    for(const button of list.querySelectorAll('[data-account-copy]'))bindCopyIndicator(button);
  }
  function switchTab(accounts){
    active=accounts;
    generation++;
    revealed='';
    for(const tab of tabs)tab.setAttribute('aria-pressed',String((tab.dataset.walletTab==='accounts')===accounts));
    if(documents)documents.hidden=accounts;
    if(documentActions)documentActions.hidden=accounts;
    headerActions.hidden=!accounts;
    panel.hidden=!accounts;
    if(!accounts){
      list.replaceChildren();
      snapshot=undefined;
      loaded=undefined;
      return;
    }
    void load();
  }
  async function load(){
    feedback.textContent=L('جارٍ تحميل الحسابات…','Loading accounts…');
    add.hidden=true;
    const read=loaded=request();
    try{
      const response=await read;
      if(loaded!==read||!active||!panel.isConnected)return;
      snapshot=response;
      feedback.textContent='';
      render();
    }catch(error){
      if(loaded!==read||!active||!panel.isConnected)return;
      list.innerHTML='<button type="button" class="button secondary" data-wallet-retry>'+L('إعادة المحاولة','Retry')+'</button>';
      feedback.textContent=error.message;
    }
  }
  function openEditor(account){
    const title=account?L('تعديل الحساب','Edit account'):L('إضافة حساب','Add account');
    const dialog=document.createElement('dialog');
    dialog.className='catalog-dialog side-drawer wallet-account-editor';
    dialog.setAttribute('aria-label',title);
    const preserve=L('اتركه فارغًا للإبقاء على الحالي','Leave blank to keep the current value');
    const optional=L('اختياري','Optional');
    dialog.innerHTML='<header><h2>'+title+'</h2>'+action('close',L('إغلاق','Close'),'data-close')+'</header><form>'+
      '<label>'+L('اسم الموقع','Website name')+'<input name="name" placeholder="'+esc(optional)+'" maxlength="160" value="'+esc(account?.name??'')+'"></label>'+
      ['url','username','password'].map(key=>'<label>'+labels[key]+'<input name="'+key+'" dir="ltr" autocomplete="off" '+
        (key==='url'?'type="url" maxlength="2048"':key==='password'?'type="password" maxlength="1024"':'maxlength="512"')+
        ' placeholder="'+esc(account?preserve:optional)+'"'+
        ' value="'+esc(key==='password'?'':account?.[key]??'')+'"></label>').join('')+
      '<p role="alert"></p><div class="actions"><button type="submit" class="button primary">'+L('حفظ الحساب','Save account')+
      '</button><button class="button secondary" type="button" data-close>'+L('إلغاء','Cancel')+'</button></div></form>';
    document.body.append(dialog);
    const close=bindSideDrawer(dialog,()=>dialog.remove());
    const form=dialog.querySelector('form');
    for(const control of dialog.querySelectorAll('[data-close]'))control.onclick=close;
    const id=account?.id??crypto.randomUUID();
    form.onsubmit=async event=>{
      event.preventDefault();
      const done=beginSaveControl(event.submitter);
      if(!done)return;
      const values=Object.fromEntries(new FormData(form));
      const message=form.querySelector('[role=alert]');
      message.textContent='';
      if(account)for(const key of Object.keys(labels))if(values[key]==='')delete values[key];
      try{
        if(!account&&!Object.values(values).some(value=>value.trim()))
          throw Error(L('أدخل معلومة واحدة على الأقل لحفظ الحساب.','Enter at least one detail to save the account.'));
        snapshot=await request('',{operation:account?'edit':'create',id,version:account?.version,...values});
        clearReveal();
        await close();
        render();
        feedback.textContent=L('حُفظ الحساب.','Account saved.');
      }catch(error){message.textContent=error.message;}
      finally{done();}
    };
    dialog.showModal();
  }

  function clearReveal(){
    if(!revealed)return;
    const previous=list.querySelector('[data-wallet-id="'+CSS.escape(revealed)+'"]');
    if(previous){
      previous.querySelector('[data-account-value=password]').textContent=masked;
      const button=previous.querySelector('[data-account-reveal]');
      button.setAttribute('aria-pressed','false');
      button.setAttribute('aria-label',L('إظهار كلمة المرور','Show password'));
    }
    revealed='';
  }
  list.onclick=async event=>{
    if(event.target.closest('[data-wallet-retry]'))return load();
    const target=event.target.closest('button');
    const container=target?.closest('[data-wallet-id]');
    const account=container&&snapshot?.accounts.find(item=>item.id===container.dataset.walletId);
    if(!account)return;
    if(target.hasAttribute('data-edit-account'))return openEditor(account);
    const reveal=target.hasAttribute('data-account-reveal');
    const key=reveal?'password':target.dataset.accountCopy;
    if(!key)return;
    if(reveal&&revealed===account.id){clearReveal();return;}
    const stamp=generation;
    target.disabled=true;
    target.removeAttribute('data-copy-confirmed');
    feedback.textContent='';
    try{
      const value=key==='password'?request('?'+new URLSearchParams({id:account.id,password:'1'})).then(data=>{
        if(!active||stamp!==generation||!container.isConnected)throw Error();
        return data.password;
      }):account[key];
      if(reveal){
        const secret=await value;
        clearReveal();
        revealed=account.id;
        container.querySelector('[data-account-value=password]').textContent=secret;
        target.setAttribute('aria-pressed','true');
        target.setAttribute('aria-label',L('إخفاء كلمة المرور','Hide password'));
      }else{
        await writeClipboardText(value);
        if(stamp===generation&&target.isConnected)confirmClipboardCopy(target,copyStatus,L('تم النسخ.','Copied.'));
      }
    }catch(error){
      if(stamp===generation)feedback.textContent=error.message||L('تعذّر النسخ.','Could not copy.');
    }finally{target.disabled=false;}
  };
  add.onclick=()=>{if(snapshot?.canManage)openEditor(null);};
  search.oninput=()=>{generation++;clearReveal();render();};
  for(const tab of tabs)tab.onclick=()=>switchTab(tab.dataset.walletTab==='accounts');
  const hidden=()=>{if(!panel.isConnected){document.removeEventListener('visibilitychange',hidden);return;} if(document.hidden){generation++;clearReveal();}};
  document.addEventListener('visibilitychange',hidden);
  switchTab(defaultAccounts);
}
