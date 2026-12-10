import {enableCardSharing,downloadSeparateFiles} from './card-sharing.js';
import {employeeText} from './employee-chinese.js';
import {escapeHtml as esc, cardIcons, iconBox, employeeActionDialog} from './employee-experience.js';
import {dateText} from './date-format.js';

export async function writeClipboardText(value) {
  if (navigator.clipboard?.write && typeof ClipboardItem === 'function') {
    const content = Promise.resolve(value).then(text => new Blob([text], {type:'text/plain'}));
    void content.catch(() => {});
    try {
      await navigator.clipboard.write([new ClipboardItem({'text/plain':content})]);
      return;
    } catch { /* Fall back to plain text where promise-backed writes fail. */ }
  }
  await navigator.clipboard.writeText(await value);
}

const copyConfirmationTimers = new WeakMap();
export function confirmClipboardCopy(button, status, message) {
  clearTimeout(copyConfirmationTimers.get(button));
  button.setAttribute('data-copy-confirmed', '');
  status.textContent = message;
  copyConfirmationTimers.set(button, setTimeout(() => {
    button.removeAttribute('data-copy-confirmed');
    if (status.textContent === message) status.textContent = '';
  }, 1800));
}

export function bindCopyIndicator(button) {
  button.insertAdjacentHTML('beforeend', '<svg class="wallet-copy-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>');
  button.classList.add('wallet-copy-control');
}

const walletExtensions = {'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg'};
async function fetchWalletFile(file, url, signal) {
  const response = await fetch(url,{redirect:'error',signal});
  const extension = walletExtensions[file.mime];
  if (!response.ok || !extension || response.headers.get('content-type')?.split(';')[0] !== file.mime) throw Error('Invalid document');
  const blob = await response.blob();
  if (!blob.size || blob.size > 10 * 1024 * 1024) throw Error('Invalid document size');
  const title = file.name.replace(/[\\/\u0000-\u001f\u007f]/g,'_').replace(/\.(pdf|png|jpe?g)$/i,'').trim();
  const encoder = new TextEncoder();
  let name = '';
  for (const character of title) {
    if (encoder.encode(name + character).length > 225) break;
    name += character;
  }
  return new File([blob],(name || 'document')+'.'+extension,{type:file.mime});
}

function downloadWalletFile(root,file) {
  const link=document.createElement('a');
  const url=URL.createObjectURL(file);
  link.href=url;
  link.download=file.name;
  root.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

async function walletArchive(files) {
  const encoder=new TextEncoder(), table=Uint32Array.from({length:256},(_,value)=>{
    for(let i=0;i<8;i++)value=value&1?0xedb88320^(value>>>1):value>>>1;
    return value>>>0;
  });
  const local=[], central=[], names=new Set();
  let offset=0, directory=0;
  for(const file of files){
    let filename=file.name;
    const dot=filename.lastIndexOf('.');
    for(let counter=2;names.has(filename.toLowerCase());counter++) filename=file.name.slice(0,dot)+' ('+counter+')'+file.name.slice(dot);
    names.add(filename.toLowerCase());
    const name=encoder.encode(filename), data=new Uint8Array(await file.arrayBuffer());
    let crc=0xffffffff;
    for(const byte of data)crc=table[(crc^byte)&255]^(crc>>>8);
    crc=(crc^0xffffffff)>>>0;
    const entry=new Uint8Array(30+name.length), item=new DataView(entry.buffer);
    item.setUint32(0,0x04034b50,true);item.setUint16(4,20,true);item.setUint16(6,0x800,true);
    item.setUint16(12,33,true);item.setUint32(14,crc,true);item.setUint32(18,data.length,true);
    item.setUint32(22,data.length,true);item.setUint16(26,name.length,true);entry.set(name,30);
    const record=new Uint8Array(46+name.length), index=new DataView(record.buffer);
    index.setUint32(0,0x02014b50,true);index.setUint16(4,20,true);
    record.set(entry.subarray(4,30),6);index.setUint32(42,offset,true);record.set(name,46);
    local.push(entry,data);central.push(record);
    offset+=entry.length+data.length;directory+=record.length;
  }
  const end=new Uint8Array(22), footer=new DataView(end.buffer);
  footer.setUint32(0,0x06054b50,true);footer.setUint16(8,files.length,true);footer.setUint16(10,files.length,true);
  footer.setUint32(12,directory,true);footer.setUint32(16,offset,true);
  return new File([...local,...central,end],'documents.zip',{type:'application/zip'});
}

export function mountWalletCards(root, entries, L) {
  if(!entries.length)return;
  for(const {row,file} of entries){row.classList.add('wallet-document-card');row.dataset.walletId=file.id;}
  if(root.closest('.document-wallet')&&matchMedia('(min-width:751px) and (pointer:fine)').matches)return;
  return enableCardSharing(root,entries.map(entry=>({...entry,name:entry.file.name})),{
    L,prepare:({file,url},signal)=>fetchWalletFile(file,url,signal),
    fallback:async(files,host,translate)=>{
      const dialog=await downloadSeparateFiles(files,host,translate);
      if(files.length<2)return;
      const download=document.createElement('button');download.type='button';download.textContent=L('تنزيل الكل بصيغة ZIP','Download all as ZIP');
      download.onclick=async()=>{download.disabled=true;try{downloadWalletFile(dialog,await walletArchive(files));}finally{download.disabled=false;}};
      dialog.append(download);
    }
  });
}

export function walletFileButton(action, documentUrl, file, L) {
  const control = document.createElement('button');
  const share = action === 'share';
  control.type = 'button';
  control.className = 'button secondary compact employee-wallet-icon';
  control.title = share ? L('إرسال الملف','Share file') : L('تحميل','Download');
  control.setAttribute('aria-label', control.title);
  control.innerHTML = iconBox(cardIcons[action]);
  control.onclick = async () => {
    const status = document.createElement('p');
    status.setAttribute('role','status');
    const dialog = control.closest('dialog, #shared-document-wallet');
    const isOpen = () => dialog.isConnected && (dialog.tagName !== 'DIALOG' || dialog.open);
    dialog.querySelector('.wallet-file-status')?.remove();
    status.className = 'wallet-file-status';
    status.textContent = L('جارٍ تجهيز الملف…','Preparing file…');
    dialog.querySelector('header').after(status);
    control.disabled = true;
    const failed = L('تعذّر فتح الملف. حاول مرة أخرى.','Could not open the file. Try again.');
    try {
      const response = await fetch(documentUrl, {redirect:'error'});
      if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== file.mime) throw Error();
      const blob = await response.blob();
      const extension = {'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg'}[file.mime];
      if (!extension || !blob.size || blob.size > 10 * 1024 * 1024) throw Error();
      const title = file.name.replace(/[\\/\u0000-\u001f\u007f]/g,'_').replace(/\.(pdf|png|jpe?g)$/i,'').trim();
      const encoder = new TextEncoder();
      let name = '';
      for (const character of title) {
        if (encoder.encode(name + character).length > 230) break;
        name += character;
      }
      name = (name || 'document') + '.' + extension;
      if (!isOpen()) return;
      if (window.dawamkomNativeWalletFile) {
        const data = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(',',2)[1]);
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
        if (!isOpen()) return;
        const result = await window.dawamkomNativeWalletFile({action,name,mime:file.mime,data});
        if (result.error) throw Error();
        status.textContent = result.saved ? L('تم حفظ الملف.','File saved.') : '';
        return;
      }
      const payload = {files:[new File([blob], name, {type:file.mime})]};
      if ((share || window.ReactNativeWebView) && navigator.canShare?.(payload)) {
        const openShare = async () => {
          try { await navigator.share(payload); status.remove(); }
          catch (error) {
            if (error.name === 'AbortError') status.remove();
            else if (error.name === 'NotAllowedError' && !status.querySelector('button')) showShareButton();
            else status.textContent = failed;
          }
        };
        const showShareButton = () => {
          const ready = document.createElement('button');
          ready.type = 'button';
          ready.className = 'button secondary compact';
          ready.textContent = share ? L('اختر تطبيق الإرسال','Choose app to share') : L('حفظ الملف','Save file');
          ready.onclick = () => void openShare();
          status.replaceChildren(ready);
        };
        if (navigator.userActivation?.isActive) await openShare();
        else showShareButton();
        return;
      }
      if (share || window.ReactNativeWebView) {
        status.textContent = window.ReactNativeWebView ? L('يتطلب هذا الخيار إصدارًا أحدث من التطبيق.','This action requires a newer app version.') :
          L('المشاركة غير متاحة في هذا المتصفح. حمّل الملف لإرساله من جهازك.','File sharing is unavailable in this browser. Download the file to share it from your device.');
        return;
      }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = name;
      dialog.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      status.remove();
    } catch { status.textContent = failed; }
    finally { control.disabled = false; }
  };
  return control;
}

export async function showWalletPreview(file, url, L) {
  const dialog = employeeActionDialog(file.name, L('إغلاق المعاينة','Close preview'), 'employee-wallet-preview');
  dialog.querySelector('header button').before(walletFileButton('download',url,file,L),walletFileButton('share',url,file,L));
  const status = document.createElement('p');
  status.setAttribute('role','status');
  const unavailable = L('تعذّرت المعاينة. يمكنك استخدام زر التحميل أعلاه.','Preview unavailable. You can use the download button above.');
  dialog.append(status);
  dialog.showModal();
  if (file.mime !== 'application/pdf') {
    const image = document.createElement('img');
    image.alt = file.name;
    image.onerror = () => {image.remove();status.textContent = unavailable;};
    image.src = url + '&view=1';
    dialog.append(image);
    return;
  }
  let task;
  dialog.addEventListener('close', () => {void task?.destroy().catch(() => {});}, {once:true});
  try {
    status.textContent = L('جارٍ تحميل المعاينة…','Loading preview…');
    const lib = await import('/vendor/document-reader/pdf.mjs');
    if (!dialog.open) return;
    lib.GlobalWorkerOptions.workerSrc = '/vendor/document-reader/pdf.worker.mjs';
    task = lib.getDocument({url:url + '&view=1',isEvalSupported:false,useSystemFonts:true});
    const pdf = await task.promise;
    if (!dialog.open) return;
    const canvas = document.createElement('canvas');
    const controls = document.createElement('div');
    controls.className = 'actions';
    controls.innerHTML = '<button type="button" class="button secondary compact">' + L('السابق','Previous') +
      '</button><button type="button" class="button secondary compact">' + L('التالي','Next') + '</button>';
    const [previous,next] = controls.children;
    if (pdf.numPages > 1) dialog.append(controls);
    dialog.append(canvas);
    const render = async number => {
      previous.disabled = next.disabled = true;
      try {
        const page = await pdf.getPage(number);
        if (!dialog.open) return;
        const base = page.getViewport({scale:1});
        const availableWidth = dialog.clientWidth - parseFloat(getComputedStyle(dialog).paddingInlineStart) -
          parseFloat(getComputedStyle(dialog).paddingInlineEnd);
        const viewport = page.getViewport({scale:Math.min(
          Math.max(1, availableWidth) * Math.max(2, window.devicePixelRatio || 1) / base.width,
          2400 / Math.max(base.width,base.height),
        )});
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        canvas.style.aspectRatio = `${base.width} / ${base.height}`;
        await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
        status.textContent = L('صفحة ','Page ') + number + ' / ' + pdf.numPages;
        previous.disabled = number === 1;
        next.disabled = number === pdf.numPages;
        previous.onclick = () => void render(number - 1);
        next.onclick = () => void render(number + 1);
      } catch {
        if (dialog.open) status.textContent = unavailable;
      }
    };
    await render(1);
  } catch {
    if (dialog.open) status.textContent = unavailable;
  }
}


export function bindDocumentLinkCopy(button, endpoint, L) {
  const feedback=document.createElement('div');
  feedback.className='document-link-feedback';
  feedback.hidden=true;
  const message=document.createElement('span');
  message.setAttribute('role','alert');
  const status=document.createElement('span');
  status.className='sr-only';
  status.setAttribute('role','status');
  const input=document.createElement('input');
  input.type='url';
  input.readOnly=true;
  input.dir='ltr';
  input.hidden=true;
  input.setAttribute('aria-label',L('رابط المستندات','Document link'));
  feedback.append(message,input);
  button.parentElement.append(status,feedback);
  bindCopyIndicator(button);
  button.onclick=async()=>{
    if(button.disabled)return;
    button.disabled=true;
    button.setAttribute('aria-busy','true');
    feedback.hidden=true;
    button.removeAttribute('data-copy-confirmed');
    status.textContent=L('جارٍ تجهيز الرابط…','Preparing the link…');
    const link=input.value&&!input.hidden?Promise.resolve(input.value):fetch(endpoint+'/shares',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action:'create',scope:'branch-documents'}),redirect:'error',signal:AbortSignal.timeout(12000),
    }).then(async response=>{
      const result=await response.json();
      if(!response.ok)throw Error(result.error||L('تعذّر إنشاء الرابط.','Could not create the link.'));
      return new URL(result.path,location.origin).href;
    });
    // Start the clipboard write in the click event to preserve Safari user activation.
    const copied=writeClipboardText(link).then(()=>true,()=>false);
    try {
      const url=await link;
      if(!(await copied)){
        input.value=url;
        input.hidden=false;
        message.textContent=L('الرابط جاهز. انسخه من الحقل.','The link is ready. Copy it from the field.');
        feedback.hidden=false;
        input.focus();
        input.select();
        return;
      }
      input.hidden=true;
      input.value='';
      confirmClipboardCopy(button,status,L('تم نسخ رابط مستندات الفروع.','Branch documents link copied.'));
    } catch(error){
      status.textContent='';
      message.textContent=error instanceof TypeError||error.name==='TimeoutError'
        ? L('تعذّر تجهيز الرابط. تحقق من الاتصال وحاول مرة أخرى.','Could not prepare the link. Check your connection and try again.')
        : error.message;
      feedback.hidden=false;
    } finally {
      button.disabled=false;
      button.removeAttribute('aria-busy');
    }
  };
}

export async function renderDocumentWallet(dialog, endpoint, language, { manage: managementEntry = false } = {}) {
  const L = (ar,en) => employeeText(language, ar, en);
  const status = document.createElement('p');
  status.setAttribute('role','status');
  status.textContent = L('جارٍ تحميل المستندات…','Loading documents…');
  dialog.append(status);
  try {
    const response = await fetch(endpoint + '/list');
    const {documents,canView,canManage} = await response.json();
    const manage = managementEntry && canManage;
    if (!response.ok) throw Error();
    if (!dialog.isConnected || (dialog.tagName === 'DIALOG' && !dialog.open)) return;
    if (!documents.length && !manage) {
      status.textContent = L('لا توجد مستندات.','No documents.');
      return;
    }
    const number = new Intl.NumberFormat(language);
    const state = file => file.expiryStatus ?? (file.expiresOn ? file.expiry || 'valid' : 'undated');
    const filters = [
      ['all',L('الكل','All')],
      ['soon',L('قريبة الانتهاء','Expiring soon')],
      ['undated',L('بدون تاريخ','No expiry date')],
      ['expired',L('منتهية','Expired')],
    ];
    const matchesStatus = (file, key) => key === 'all' || state(file) === key || key === 'soon' && state(file) === 'urgent';
    const count = key => documents.filter(file => matchesStatus(file,key)).length;
    const groups = new Map(), entries=[];
    for (const file of documents) {
      const branchId = file.branchId || '';
      if (!groups.has(branchId)) {
        groups.set(branchId, {
          name: file.branchName || (branchId ? L('فرع غير متاح','Unavailable branch') :
            L('مستندات المنشأة · بدون فرع','Company-wide or unassigned')),
          files: document.createElement('ul'),
        });
      }
      const url = endpoint + '?id=' + encodeURIComponent(file.id);
      const row = document.createElement('li');
      const [expiryLabel,tone] = ({
        expired:[L('منتهي','Expired'),'red'], urgent:[L('قارب جدًا على الانتهاء','Expires very soon'),'red'],
        soon:[L('قارب على الانتهاء','Expires soon'),'amber'], valid:[L('ساري','Valid'),'green'],
        undated:[L('لا يوجد تاريخ انتهاء','No expiry date'),''],
      })[file.expiryStatus ?? file.expiry ?? (file.expiresOn ? 'valid' : 'undated')];
      row.innerHTML = '<strong><bdi>' + esc(file.name) + '</bdi></strong><div class="employee-wallet-expiry"><small>' +
        L('تاريخ الانتهاء','Expiry date') + '</small><span class="employee-wallet-expiry-value"><bdi>' + esc(dateText(file.expiresOn) || '—') + '</bdi>' +
        '</span><span class="badge employee-wallet-expiry-badge ' + tone + '">' + esc(expiryLabel) + '</span>' +
        '</div><div class="actions"><button type="button" class="button secondary compact employee-wallet-icon" title="' +
        L('معاينة','Preview') + '" aria-label="' + L('معاينة','Preview') + '">' + iconBox(cardIcons.eye) +
        '</button></div>';
      row.dataset.walletId = file.id;
      if (canView) {
        row.querySelector('button').onclick = () => void showWalletPreview(file,url,L);
      } else row.querySelector('.actions').remove();
      groups.get(branchId).files.append(row);
      entries.push({row,file,url});
    }
    const panel = document.createElement('section');
    panel.className = 'mobile-wallet-panel';
    panel.innerHTML = '<div class="mobile-wallet-filters"></div><input type="search"><div class="mobile-wallet-results"><span role="status"></span></div><div class="mobile-wallet-groups"></div>';
    const search = panel.querySelector('input');
    search.placeholder = L('بحث باسم المستند','Search by document name');
    search.setAttribute('aria-label',search.placeholder);
    const pills = panel.querySelector('.mobile-wallet-filters');
    const results = panel.querySelector('.mobile-wallet-results span');
    let selected = 'all';
    for (const [key,label] of filters) {
      if (key === 'expired' && !count(key)) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button secondary compact';
      button.dataset.walletFilter = key;
      button.innerHTML = esc(label) + ' <small>' + number.format(count(key)) + '</small>';
      button.onclick = () => { selected=key; update(); };
      pills.append(button);
    }
    for (const group of groups.values()) {
      const section = document.createElement('details');
      section.className = 'employee-wallet-branch';
      const summary = document.createElement('summary');
      summary.innerHTML = '<span class="mobile-wallet-folder" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 5h7l2 2h9v13H3z"/></svg></span><strong></strong><small></small><span class="mobile-wallet-chevron" aria-hidden="true"></span>';
      summary.querySelector('strong').textContent = group.name;
      section.append(summary,group.files);
      panel.querySelector('.mobile-wallet-groups').append(section);
      group.section = section;
      group.count = summary.querySelector('small');
    }
    const byId = new Map(documents.map(file=>[file.id,file]));
    let clearSelection;
    function update() {
      clearSelection?.();
      const query = search.value.normalize('NFKC').trim().toLocaleLowerCase();
      let shown = 0;
      for (const group of groups.values()) {
        let visible = 0;
        for (const row of group.files.children) {
          const file = byId.get(row.dataset.walletId);
          row.hidden = !matchesStatus(file,selected) || !file.name.normalize('NFKC').toLocaleLowerCase().includes(query);
          if (!row.hidden) visible++;
        }
        group.section.hidden = !visible;
        if (visible && query) group.section.open = true;
        group.count.textContent = L(number.format(visible)+' مستندات',number.format(visible)+' documents');
        shown += visible;
      }
      for (const button of pills.querySelectorAll('[data-wallet-filter]')) button.setAttribute('aria-pressed',String(button.dataset.walletFilter===selected));
      results.textContent = L(number.format(shown)+' من '+number.format(documents.length),number.format(shown)+' of '+number.format(documents.length));
    }
    search.oninput = update;
    const intro = document.createElement('div');
    intro.className = 'mobile-wallet-intro';
    intro.innerHTML = '<h2>'+L('محفظة المستندات','Document wallet')+'</h2><p>'+esc(number.format(documents.length))+' '+L('مستندًا','documents')+' <span>·</span> <strong>'+esc(number.format(count('soon')))+' '+filters[1][1]+'</strong> <span>·</span> '+esc(number.format(count('undated')))+' '+filters[2][1]+'</p>';
    if (manage) {
      const toolbar = document.createElement('div');
      toolbar.className = 'mobile-wallet-toolbar';
      const workspace = endpoint.slice(0,-'/api/documents'.length);
      const copy = L('نسخ الرابط','Copy link');
      toolbar.innerHTML = (canView?'<button type="button" class="button secondary employee-wallet-icon" aria-label="'+esc(copy)+'" title="'+esc(copy)+'">'+iconBox(cardIcons.copy)+'</button>':'')+'<a class="button primary" href="'+esc(workspace+'/?walletUpload=1#documents')+'">'+iconBox(cardIcons.share)+L('رفع مستند','Upload document')+'</a>';
      const manageLink = document.createElement('a');
      manageLink.className = 'button secondary';
      manageLink.href = workspace + '/#documents';
      manageLink.textContent = L('إدارة المستندات','Manage documents');
      toolbar.append(manageLink);
      const share=toolbar.querySelector('button');
      if(share) bindDocumentLinkCopy(share,endpoint,L);
      intro.append(toolbar);
    }
    update();
    status.replaceWith(intro,panel);
    if (canView) clearSelection=mountWalletCards(panel, entries, L);
  } catch {
    status.textContent = L('تعذّر تحميل المستندات.','Could not load documents.');
  }
}

const sharedWallet = document.querySelector('#shared-document-wallet');
if (sharedWallet) {
  let language = 'ar';
  try { if (localStorage.getItem('dawamkom-employee-language') === 'en') language = 'en'; } catch {}
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  if (language === 'en') document.title = sharedWallet.querySelector('h1').textContent = 'Document wallet';
  void renderDocumentWallet(sharedWallet, sharedWallet.dataset.endpoint, language);
}
