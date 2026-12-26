import {permissionsFor} from './role-permissions.js';
import { normalizeSearch, scheduleWeekPlan } from './ux-model.js';
import { documentExpiryStatus, documentReminderDays } from './notification-preferences.js';
import { showWalletPreview, mountWalletCards, walletFileButton } from './document-wallet.js';

const q = (selector, root = document) => root.querySelector(selector);
const all = (selector, root = document) => [...root.querySelectorAll(selector)];
export const readPreference = (key, fallback) => { try { return JSON.parse(localStorage.getItem('dawamkom-ux:' + key)) ?? fallback; } catch { return fallback; } };
export const writePreference = (key, value) => { try { localStorage.setItem('dawamkom-ux:' + key, JSON.stringify(value)); } catch { /* Private mode is supported. */ } };
const el = (tag, text, className) => { const node = document.createElement(tag); if (text != null) node.textContent = text; if (className) node.className = className; return node; };
let latest;
let tableObservers=[];
const pageFilters = new Map();
export const readPageFilter = (key, fallback) => pageFilters.get(key) ?? fallback;
export const writePageFilter = (key, value) => pageFilters.set(key, value);
export const resetPageFilters = () => pageFilters.clear();
const words = (en, ar) => (latest?.language ?? document.documentElement.lang) === 'ar' ? ar : en;
const icons = {
  recruitment: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V4h8v3M3 12h18"/>',
  eye: '<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/>',
  renew: '<path d="M3 10a9 9 0 0 1 15-5l3 3M21 3v5h-5M21 14a9 9 0 0 1-15 5l-3-3M3 21v-5h5"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
  followup: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4h.01"/>',
  tasks: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="m7 9 2 2 3-4M13 10h4M7 16h10"/>',
  partners: '<path d="M3 21V3h12v18M15 9h6v12M6 7h6M6 11h6M6 15h6M8 21v-3h3v3"/>',
  edit: '<path d="m4 16 12-12 4 4L8 20l-5 1zM14 6l4 4"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
  user: '<circle cx="12" cy="7" r="4"/><path d="M4 21v-3a8 8 0 0 1 16 0v3"/>',
  key: '<circle cx="8" cy="8" r="5"/><path d="m12 12 9 9m-5-5 3-3m-6 0 3-3"/>',
  home: '<path d="m3 11 9-8 9 8M5 9v12h14V9M9 21v-8h6v8"/>',
  requests: '<path d="M7 3h10l4 4v14H7zM17 3v5h4M10 12h8M10 16h8M3 6v13"/>',
  staff: '<circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 5v2"/>',
  attendance: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  leaves: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6M17 2v6M3 10h18m-13 5 3 3 5-5"/>',
  reports: '<path d="M4 21V3h16v18zM8 16v-4M12 16V8M16 16v-6"/>',
  payroll: '<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M5 8h2M17 16h2"/>',
  documents: '<path d="M4 5h6l2 3h8v13H4zM4 8h16"/>',
  settings: '<circle cx="12" cy="12" r="4"/><path d="m9 2-1 3-3 1-3 3 2 3-1 4 3 2 3 4 3-1 4 1 2-4 3-2-1-4 2-3-3-3-3-1-1-3z"/>',
  organization: '<path d="M3 21V3h12v18M15 9h6v12M6 7h6M6 11h6M6 15h6M8 21v-3h3v3"/>',
  'punch-methods': '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0"/><circle cx="12" cy="10" r="2"/>',
  'work-schedule': '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6M17 2v6M3 10h18M7 14h3M14 17h3"/>',
  'staff-roles': '<circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 9-5m3 0 5 2v4l-5 3-5-3v-4z"/>',
  'approval-chain': '<path d="M4 5h5v5H4zM15 14h5v5h-5zM9 7h8v7M13 12l4 3 3-3"/>',
  notifications: '<path d="M5 17h14l-2-3V8a5 5 0 0 0-10 0v6zM10 21h4"/>',
};
export function icon(name) { return '<svg viewBox="0 0 24 24" class="ux-icon" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (icons[name] ?? icons.requests) + '</svg>'; }

const contactChannelPaths = {
  whatsapp:'<path fill="currentColor" d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.88-.79-1.48-1.76-1.65-2.05-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.08-.15-.67-1.62-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.49s1.07 2.88 1.22 3.08c.15.2 2.1 3.21 5.09 4.5.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.42.25-.69.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35ZM12 0a11.9 11.9 0 0 0-10.32 17.84L0 24l6.29-1.65A11.91 11.91 0 1 0 12 0Zm0 21.79c-1.77 0-3.51-.48-5.03-1.38l-.36-.21-3.73.98 1-3.64-.23-.37A9.93 9.93 0 1 1 12 21.79Z"/>',
  email:'<path d="M3 5h18v14H3Zm0 1 9 7 9-7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>'
};
export const contactChannelIcon = channel => '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">'+contactChannelPaths[channel]+'</svg>';

export function fieldError(field, message) {
  if (!field) return;
  field.setAttribute('aria-invalid', 'true');
  let note = field.parentElement.querySelector('.ux-field-error');
  if (!note) { note = el('span', '', 'ux-field-error'); note.id = 'field-error-' + crypto.randomUUID(); note.setAttribute('role', 'alert'); field.after(note); }
  note.textContent = message;
  const descriptions = new Set((field.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean)); descriptions.add(note.id);
  field.setAttribute('aria-describedby', [...descriptions].join(' '));
  field.focus();
}
export function actionError(message, root = q('dialog[open] form') ?? q('#main')) {
  if (!root) return;
  let note = q('.ux-action-error', root);
  if (!note) { note = el('p', '', 'ux-action-error'); note.setAttribute('role', 'alert'); root.prepend(note); }
  note.textContent = message;
}

function mountFilters(root, { key, items, target, groups = [], statuses = [], statusCounts, onFiltered }) {
  if (!root || q('.ux-list-toolbar', root)) return;
  const saved = readPageFilter(key, { search: '', branch: '', status: '' });
  const params=new URLSearchParams(location.hash.split('?')[1]??'');
  for(const name of ['search','branch','status'])if(params.has(name))saved[name]=params.get(name);
  if (['search','branch','status'].some(name=>params.has(name))) history.replaceState(history.state,'',location.pathname+location.hash.split('?')[0]);
  const toolbar = el('div', null, 'ux-list-toolbar');
  const input = el('input'); input.type = 'search'; input.value = saved.search;
  input.placeholder = words('Name, email or phone', 'الاسم، البريد أو الجوال'); input.setAttribute('aria-label', input.placeholder);
  const branch = el('select'); branch.setAttribute('aria-label', words('Branch', 'الفرع'));
  branch.append(new Option(words('All branches', 'كل الفروع'), ''), ...groups.map(item => new Option(item.name, item.id)));
  branch.value = saved.branch;
  const status = el('select'); status.setAttribute('aria-label', words('Status', 'الحالة'));
  status.append(new Option(words('All statuses', 'كل الحالات'), ''), ...statuses.map(([id, name]) => new Option(name, id))); status.value = saved.status;
  const reset = el('button', words('Reset filters', 'مسح المرشحات'), 'button secondary compact'); reset.type = 'button';
  const count = el('output', '', 'ux-result-count'); count.setAttribute('aria-live', 'polite');
  const tabs=statusCounts?el('div',null,'document-wallet-statuses'):null;
  if(tabs) {
    tabs.setAttribute('role','group');
    tabs.setAttribute('aria-label',words('Document status','حالة المستند'));
    const format = new Intl.NumberFormat(document.documentElement.lang || 'ar');
    for (const {value,text} of status.options) {
      const button=el('button',text,'button secondary compact');
      button.type='button'; button.dataset.walletStatus=value||'all';
      button.append(el('bdi',format.format(value ? statusCounts[value] : items.length),'ux-tab-count'));
      button.onclick=()=>{status.value=value;update();};
      tabs.append(button);
    }
  }
  toolbar.append(input); if (groups.length) toolbar.append(branch); if (statuses.length&&!tabs) toolbar.append(status); toolbar.append(reset, count);
  root.prepend(toolbar);
  const empty = el('p', words('No results. Try another name or clear filters.', 'لا توجد نتائج. جرّب اسمًا آخر أو امسح المرشحات.'), 'ux-no-results'); empty.hidden = true; root.append(empty);
  const update = () => {
    const query = normalizeSearch(input.value), filtered = Boolean(query || branch.value || status.value);
    const matches = [];
    for (const item of items) {
      const visible = (!query || normalizeSearch(item.search).includes(query)) && (!branch.value || item.branch === branch.value) && (!status.value || item.status === status.value);
      const row = target(item); if (row) row.hidden = !visible;
      if (visible) matches.push(item);
    }
    for (const group of all('[data-staff-branch]', root)) {
      const rows = all('.staff-profile-name', group).map(link => link.closest('tr'));
      const visible = rows.filter(row => !row.hidden).length;
      group.hidden = Boolean(branch.value && group.dataset.staffBranch !== branch.value);
      group.toggleAttribute('data-no-filter-matches', filtered && !visible);
      const format = new Intl.NumberFormat(document.documentElement.lang || 'ar');
      q('summary span', group).textContent = filtered
        ? words(format.format(visible) + ' of ' + format.format(rows.length), format.format(visible) + ' من ' + format.format(rows.length))
        : format.format(rows.length);
      if (filtered && visible) group.open = true;
    }
    empty.hidden = matches.length > 0 || (items.length === 0 && !(tabs && filtered));
    count.textContent = words(`${matches.length} of ${items.length}`, `${matches.length} من ${items.length}`) + (filtered ? words(' · filters active', ' · مرشحات مفعّلة') : '');
    reset.disabled = !filtered;
    if(tabs)for(const button of tabs.children)button.setAttribute('aria-pressed',String(button.dataset.walletStatus===(status.value||'all')));
    writePageFilter(key, { search: input.value, branch: branch.value, status: status.value });
    onFiltered?.(filtered, matches);
    root.dispatchEvent(new Event('ux-filtered'));
  };
  input.oninput = branch.onchange = status.onchange = update;
  reset.onclick = () => { input.value = branch.value = status.value = ''; history.replaceState(history.state,'',location.pathname+location.hash.split('?')[0]); update(); input.focus(); };
  if(tabs)toolbar.before(tabs);
  update();
}

export function mountAttendanceFilters(options=latest) {
  if(!options)return;latest=options;
  const filters=q('.daily-attendance-card .attendance-toolbar-filters');
  if(!filters)return;
  const key=options.companyPrefix+':attendance-status';
  const count=q('#ux-attendance-count');
  const metrics=q('.stitch-attendance-metrics');
  if(metrics){
    const statuses=all('#attendance-results [data-attendance-status]').map(badge=>badge.dataset.attendanceStatus);
    const tiles=[
      [words('Employees','الموظفون'),statuses.length,'staff'],
      [words('Present / at work','حاضر / على رأس العمل'),statuses.filter(status=>['Present','Present with permission','Working','Between shifts'].includes(status)).length,'attendance'],
      [words('Awaiting clock-in','بانتظار تسجيل الحضور'),statuses.filter(status=>['Awaiting clock-in','Pending attendance'].includes(status)).length,'followup'],
      [words('Absent','غياب'),statuses.filter(status=>status==='Absent').length,'leaves'],
    ];
    metrics.replaceChildren(...tiles.map(([label,value,mark])=>{
      const tile=el('div',null,'metric');
      const glyph=el('span',null,'stitch-metric-icon');
      glyph.setAttribute('aria-hidden','true');
      glyph.innerHTML=icon(mark);
      tile.append(glyph,el('span',label),el('strong',new Intl.NumberFormat(options.language).format(value)));
      return tile;
    }));
  }
  let select=q('#ux-attendance-status',filters);
  if(!select){
    select=el('select');select.id='ux-attendance-status';
    select.setAttribute('aria-label',words('Attendance status','حالة الحضور'));
    select.append(new Option(words('All attendance states','كل حالات الحضور'),''),
      ...['Not started','Awaiting clock-in','Working','Between shifts','Pending attendance','Present','Present with permission','Incomplete record','Insufficient hours','Absent','Approved leave','Not required'].map(status=>new Option(status==='Pending attendance'?words('Pending','قيد الانتظار'):options.t(status==='Working'?'At work':status),status)));
    const params=new URLSearchParams(location.hash.split('?')[1]??'');
    select.value=params.get('status')??readPageFilter(key,'');
    if(params.has('status'))history.replaceState(history.state,'',location.pathname+location.hash.split('?')[0]);
    filters.insertBefore(select,q('#attendance-select',filters));
  }
  const update=()=>{const rows=all('#attendance-results tbody tr').filter(row=>row.cells.length>1);let visible=0;for(const row of rows){row.hidden=Boolean(select.value&&q('[data-attendance-status]',row)?.dataset.attendanceStatus!==select.value);if(!row.hidden)visible++;}count.textContent=words(`${visible} employees`,`${visible} موظف`);writePageFilter(key,select.value);};select.onchange=()=>{history.replaceState(history.state,'',location.pathname+location.hash.split('?')[0]);update();};update();
}

function mountStaff(options) {
  const { state, companyPrefix, staffName, t } = options;
  const root = q('.staff-directory'); if (!root) return;
  const rows = new Map(all('.staff-profile-name', root).map(link => [link.getAttribute('href').split('/')[1], link.closest('tr')]));
  const directory=[...(state.staffDrafts??[]),...state.staff.filter(person=>person.status!=='Removed')];
  const statuses=[...new Set(directory.map(person=>person.status))].map(status=>[status,t(status)]);
  const copyGroup = el('div',null,'staff-copy-contacts');
  copyGroup.setAttribute('role','group');
  copyGroup.setAttribute('aria-label',words('Copy employee contacts','نسخ بيانات التواصل للموظفين'));
  const feedback = el('span',null,'staff-copy-feedback');
  feedback.setAttribute('role','status');
  let matches = [];
  const buttons = [['phone','whatsapp',words('Copy WhatsApp numbers','نسخ أرقام واتساب')],
    ['email','email',words('Copy email addresses','نسخ عناوين البريد الإلكتروني')]].map(([field,channel,label])=>{
    const button = el('button',null,'button secondary compact staff-copy-button');
    button.type='button';
    button.dataset.staffCopy=field;
    button.title=label;
    button.setAttribute('aria-label',label);
    button.innerHTML=contactChannelIcon(channel);
    button.onclick=async()=>{
      const values=[...new Set(matches.map(person=>person[field]?.trim()).filter(Boolean))];
      if(!values.length)return;
      try{
        await navigator.clipboard.writeText(values.join('\n'));
        const count=new Intl.NumberFormat(document.documentElement.lang).format(values.length);
        feedback.textContent=field==='phone'?words(count+' numbers copied','تم نسخ '+count+' من الأرقام'):
          words(count+' addresses copied','تم نسخ '+count+' من عناوين البريد');
      }catch{feedback.textContent=words('Could not copy. Try again.','تعذّر النسخ. حاول مرة أخرى.');}
    };
    copyGroup.append(button);
    return [field,button];
  });
  mountFilters(root, { key: companyPrefix + ':staff', groups: state.locations, statuses,
    items: directory.filter(p => rows.has(p.id)).map(p => ({ id: p.id, branch: p.branchId, status: p.status,
      email:p.email, phone:p.phone, search: [p.name,p.nameAr,p.nameEn,p.email,p.phone].join(' ') })),
    target: item => rows.get(item.id),
    onFiltered:(_,visible)=>{
      matches=visible.filter(person=>person.status!=='Incomplete profile');
      feedback.textContent='';
      for(const [field,button] of buttons)button.disabled=!matches.some(person=>person[field]?.trim());
    } });
  q('.ux-list-toolbar',root).append(copyGroup,feedback);
  const savedGroups = readPreference(companyPrefix + ':groups', []);
  for (const group of all('[data-staff-branch]', root)) {
    if (savedGroups.includes(group.dataset.staffBranch)) group.open = true;
    group.addEventListener('toggle', () => writePreference(companyPrefix + ':groups', all('[data-staff-branch][open]', root).map(g => g.dataset.staffBranch)));
  }
  for (const [id, row] of rows) {
    row.classList.add('ux-clickable-row');
  }
  const restore = readPreference(companyPrefix + ':staff-scroll', {});
  for (const [index, wrap] of all('.table-wrap', root).entries()) {
    wrap.scrollTop = restore[index] ?? 0;
    wrap.addEventListener('scroll', () => { restore[index] = wrap.scrollTop; writePreference(companyPrefix + ':staff-scroll', restore); }, { passive: true });
  }
}

function mountDocuments(options) {
  const { state, companyPrefix } = options, root = q('.document-wallet'); if (!root) return;
  const rows = new Map(all('[data-wallet-document]',root).map(cell=>[cell.dataset.walletDocument,cell.closest('tr')]));
  const lead = documentReminderDays(state.notificationSettings);
  const counts = { expired: 0, soon: 0, valid: 0, none: 0 };
  const items = (state.documents ?? []).map(document => {
    const expiry = documentExpiryStatus(document.expiresOn,state.today,lead,document.reminderOn);
    const status = expiry==='urgent'?'soon':expiry==='undated'?'none':expiry;
    counts[status]++; return { id:document.id, search: document.name, status,branch:document.branchId||'_company' };
  });
  const format=new Intl.NumberFormat(document.documentElement.lang||'ar');
  const groups=[{id:'_company',name:words('Company documents','مستندات المنشأة')},...state.locations];
  mountFilters(root, { key: companyPrefix + ':documents', items, target: item => rows.get(item.id), groups, statusCounts:counts, statuses: [
    ['expired', words('Expired', 'منتهية')], ['soon', words('Expiring soon', 'قريبة الانتهاء')], ['valid', words('Valid', 'سارية')], ['none', words('No expiry date', 'بدون تاريخ')],
  ], onFiltered:filtered=>{
    for(const group of all('[data-document-branch]',root)){
      const visible=all('tr:not([hidden]) [data-wallet-document]',group).length;
      group.hidden=filtered&&!visible;
      q('summary small',group).textContent=format.format(visible);
      if(filtered&&visible)group.open=true;
    }
  }});
  const toolbar=q('.ux-list-toolbar',root), controls=q('.document-wallet-controls',root);
  if(toolbar&&controls) controls.append(q('.document-wallet-statuses',root),toolbar);
  const search = q('.ux-list-toolbar input',root);
  if(search){search.placeholder=words('Search by document name','بحث باسم المستند');search.setAttribute('aria-label',search.placeholder);}
  const entries = [];
  for (const documentRecord of state.documents ?? []) {
    const actions = rows.get(documentRecord.id)?.querySelector('.document-actions');
    if (!actions || actions.querySelector('[data-wallet-row-preview],[data-wallet-row-renew]')) continue;
    const iconButton = (name,label) => {
      const button = el('button',null,'button secondary compact');
      button.type='button';button.title=label;button.setAttribute('aria-label',label);button.innerHTML=icon(name);
      return button;
    };
    if (root.dataset.canView === 'true') {
      const preview = iconButton('eye',words('Preview','معاينة'));
      preview.dataset.walletRowPreview = '';
      const url = companyPrefix+'/api/documents?id='+encodeURIComponent(documentRecord.id);
      const L = (ar,en)=>words(en,ar);
      const share = walletFileButton('share',url,documentRecord,L);
      share.classList.add('wallet-mobile-share');
      actions.prepend(preview,share);
      entries.push({row:rows.get(documentRecord.id),file:documentRecord,url});
      preview.onclick=()=>void showWalletPreview(documentRecord,url,L);
    }
    if (root.dataset.canManage !== 'true') continue;
    const replace = iconButton('renew',words('Replace / renew','استبدال / تجديد'));
    replace.dataset.walletRowRenew = '';
    actions.prepend(replace);
    replace.onclick=()=>{
      const dialog=q('#document-upload-dialog'),form=q('form',dialog);form.reset();form.dataset.replaceId=documentRecord.id;
      // A hidden required field blocks the submit without showing any message.
      form.elements.branchId.disabled=true;form.elements.branchId.closest('label').hidden=true;
      q('h2',dialog).textContent=words('Replace / renew document','استبدال / تجديد المستند'); form.elements.file.multiple=false;
      dialog.showModal();
    };
  }
  mountWalletCards(root,entries,(ar,en)=>words(en,ar),controls??root);
}

export function mountRequestFilters(options = latest) {
  if (!options) return;
  latest=options;
  const panel=q('#manager-device-requests');if(!panel||q('.ux-list-toolbar',panel))return;
  const remote=options.remote;
  const rows=all('tbody tr',panel),key=options.companyPrefix+':requests';
  const defaults={search:'',type:'',from:'',to:'',branch:'',title:'',employees:null};
  let filters={...defaults,...readPageFilter(key,{})};
  const toolbar=el('div',null,'ux-list-toolbar requests-list-toolbar');
  const search=el('input');
  search.type='search';
  search.placeholder=words('Search employee or request','ابحث بالموظف أو الطلب');
  search.setAttribute('aria-label',search.placeholder);
  search.value=filters.search;
  const select=el('button',words('Select','تحديد'),'button secondary');
  select.type='button';
  select.setAttribute('aria-haspopup','dialog');
  const reset=el('button',words('Reset filters','مسح المرشحات'),'button secondary compact');
  reset.type='button';
  const count=el('output');
  if(remote)count.dataset.requestTotal='';
  count.setAttribute('aria-live','polite');
  toolbar.append(search,select,reset,count);
  if(remote)toolbar.append(q('[data-request-pagination]',panel));
  const bulk=q('[data-queue-visible-approvals]',panel);
  if(bulk){const wrapper=bulk.parentElement;toolbar.append(bulk);wrapper.remove();}
  q('.request-filters',panel)?.after(toolbar);
  const people=new Map(options.state.staff.map(person=>[person.id,person]));
  const update=(initial=false)=>{
    let visible=0;
    const selected=filters.employees===null?null:new Set(filters.employees);
    const query=normalizeSearch(filters.search);
    for(const row of remote ? [] : rows){
      const meta=q('[data-request-date]',row);
      const date=meta?.dataset.requestDate??'',id=meta?.dataset.requestStaff;
      const person=people.get(id);
      row.hidden=!normalizeSearch(row.textContent).includes(query)||
        Boolean(filters.type&&!row.cells[1]?.textContent.includes(filters.type))||
        Boolean(filters.from&&date<filters.from)||Boolean(filters.to&&date>filters.to)||
        Boolean(filters.branch&&person?.branchId!==filters.branch)||
        Boolean(filters.title&&person?.jobTitle!==filters.title)||Boolean(selected&&!selected.has(id));
      if(!row.hidden)visible++;
    }
    const scoped=Boolean(filters.type||filters.from||filters.to||filters.branch||filters.title||selected);
    select.classList.toggle('primary',scoped);
    select.classList.toggle('secondary',!scoped);
    reset.hidden=!scoped&&!filters.search;
    if(remote){
      if(initial&&remote.total!=null)count.textContent=words(remote.total+' requests',remote.total+' طلب');
      remote.onChange({...filters},initial);
    }else count.textContent=words(visible+' requests',visible+' طلب');
    writePageFilter(key,filters);
  };
  search.oninput=()=>{filters.search=search.value;update();};
  reset.onclick=()=>{filters={...defaults};search.value='';update();};
  select.onclick=()=>{
    const dialog=el('dialog',null,'catalog-dialog request-selection-drawer');
    const header=el('header'),heading=el('h2',words('Select requests','تحديد الطلبات')),dismiss=el('button','×','button secondary compact');
    dialog.setAttribute('aria-label',heading.textContent);
    dismiss.type='button';dismiss.setAttribute('aria-label',words('Close','إغلاق'));
    header.append(heading,dismiss);
    const form=el('form');
    const field=(label,control)=>{const wrapper=el('label',label);wrapper.append(control);return wrapper;};
    const choices=(label,items,value)=>{
      const input=el('select');input.append(new Option(label,''),...items.map(([id,name])=>new Option(name,id)));input.value=value;return input;
    };
    const branch=choices(words('All branches','كل الفروع'),options.state.locations.map(site=>[site.id,site.name]),filters.branch);
    const titles=[...new Set([...people.values()].map(person=>person.jobTitle).filter(Boolean))];
    const title=choices(words('All job titles','كل المسميات الوظيفية'),titles.map(name=>[name,options.t(name)]),filters.title);
    const types=[...new Set([...(options.state.leaveTypes??[]),'Missed punch','Attendance excuse','Loan request','Shift change','Punch location change','Leave cancellation','Browser change'])];
    const type=choices(words('All request types','كل أنواع الطلبات'),types.map(value=>[remote?value:options.t(value),options.t(value)]),filters.type);
    const from=el('input'),to=el('input');
    from.type=to.type='date';from.value=filters.from;to.value=filters.to;
    const dates=el('div',null,'request-selection-dates');
    dates.append(field(words('Submitted from','من تاريخ'),from),field(words('Submitted to','إلى تاريخ'),to));
    const allBox=el('input');allBox.type='checkbox';
    const allLabel=el('label',words('Select all matching employees','اختيار كل الموظفين المطابقين'),'attendance-method-member');
    allLabel.append(allBox);
    const list=el('div',null,'attendance-method-members');
    const chosen=new Set(filters.employees??people.keys());
    const eligible=()=>{
      const dated = !remote && (from.value || to.value) ? new Set(rows.map(row=>q('[data-request-date]',row)?.dataset).filter(meta=>
        meta?.requestDate && (!from.value||meta.requestDate>=from.value) && (!to.value||meta.requestDate<=to.value)).map(meta=>meta.requestStaff)) : null;
      return [...people.values()].filter(person=>(!branch.value||person.branchId===branch.value)&&
        (!title.value||person.jobTitle===title.value)&&(!dated||dated.has(person.id)));
    };
    const syncAll=()=>{
      const visible=eligible(),n=visible.filter(person=>chosen.has(person.id)).length;
      allBox.checked=visible.length>0&&n===visible.length;allBox.indeterminate=n>0&&n<visible.length;allBox.disabled=!visible.length;
    };
    const showPeople=()=>{
      list.replaceChildren(...eligible().map(person=>{
        const row=el('div'),box=el('input');
        box.type='checkbox';box.checked=chosen.has(person.id);
        box.onchange=()=>{box.checked?chosen.add(person.id):chosen.delete(person.id);syncAll();};
        const label=field(options.staffName(person),box);label.className='attendance-method-member';row.append(label);return row;
      }));
      if(!list.children.length)list.append(el('p',words('No matching employees','لا يوجد موظفون مطابقون'),'hint'));
      syncAll();
    };
    branch.onchange=title.onchange=showPeople;
    allBox.onchange=()=>{for(const person of eligible())allBox.checked?chosen.add(person.id):chosen.delete(person.id);showPeople();};
    const actions=el('div',null,'side-drawer-actions'),apply=el('button',words('Apply','تطبيق'),'button primary'),cancel=el('button',words('Cancel','إلغاء'),'button secondary');
    apply.type='submit';cancel.type='button';actions.append(apply,cancel);
    form.append(dates,field(words('Branch','الفرع'),branch),field(words('Job title','المسمى الوظيفي'),title),field(words('Request type','نوع الطلب'),type),allLabel,list,actions);
    dialog.append(header,form);document.body.append(dialog);
    const close=options.bindSideDrawer(dialog,()=>{dialog.remove();select.focus();});
    dismiss.onclick=cancel.onclick=close;
    const validateDates=()=>to.setCustomValidity(from.value&&to.value&&from.value>to.value?
      words('Choose an end date on or after the start date.','اختر تاريخ نهاية يساوي تاريخ البداية أو يليه.'):'');
    from.onchange=to.onchange=()=>{validateDates();showPeople();};
    form.onsubmit=event=>{
      event.preventDefault();validateDates();if(!form.reportValidity())return;
      const visible=eligible(),ids=visible.filter(person=>chosen.has(person.id)).map(person=>person.id);
      filters={...filters,type:type.value,from:from.value,to:to.value,branch:branch.value,title:title.value,employees:ids.length===visible.length?null:ids};
      update();void close();
    };
    showPeople();dialog.showModal();
  };
  update(true);
}

export function columnChooser(options,root=document) {
  if(!location.hash.startsWith('#reports/')&&!location.hash.startsWith('#leaves'))return;
  for(const wrap of all('.table-wrap',root)){
    const table=q('table',wrap),headers=all('thead tr:last-child th',table);if(headers.length<4||q('.ux-columns',wrap.parentElement))continue;
    const key=options.companyPrefix+':columns:'+location.hash,hidden=new Set(readPreference(key,[]));
    const menu=el('details',null,'ux-columns');menu.append(el('summary',words('Columns','الأعمدة'),'button secondary compact'));
    const choices=el('div',null,'ux-column-options');menu.append(choices);
    const exportMenu=q('.report-toolbar-compact .report-export',wrap.parentElement);
    if(exportMenu)exportMenu.before(menu);else wrap.before(menu);
    const boxes=headers.map((header,index)=>{const label=el('label'),box=el('input');box.type='checkbox';box.disabled=index===0||(table.classList.contains('has-leave-balance-actions')&&index===headers.length-1);box.checked=box.disabled||!hidden.has(index);label.append(box,document.createTextNode(header.textContent));choices.append(label);return box;});
    const apply=()=>{const invisible=boxes.flatMap((box,index)=>box.checked?[]:[index]);for(const row of all('tbody tr,thead tr:last-child',table))[...row.cells].forEach((cell,index)=>cell.hidden=invisible.includes(index));for(const row of all('thead tr:not(:last-child)',table)){let index=0;for(const cell of row.cells){const original=Number(cell.dataset.uxColspan??cell.colSpan);cell.dataset.uxColspan=String(original);const visible=Array.from({length:original},(_,i)=>index+i).filter(i=>!invisible.includes(i)).length;cell.hidden=!visible;cell.colSpan=Math.max(1,visible);index+=original;}}writePreference(key,invisible);};boxes.forEach(box=>box.onchange=apply);apply();
  }
}

function mountPartners(options) {
  const root=q('.partners-card');if(!root)return;
  const rows=all('tbody tr',root),items=options.state.partners.map((p,index)=>({index,search:[p.name,p.email,p.contactName,p.phone].join(' '),status:p.suspended?'Suspended':p.active?'Active':'Pending activation'}));
  mountFilters(root,{key:'partners',items,target:item=>rows[item.index],statuses:['Active','Pending activation','Suspended'].map(status=>[status,options.t(status)])});
  const headers=all('thead th',root);if(headers[5])headers[5].textContent=words('Company access','إتاحة الحساب');if(headers[6])headers[6].textContent=words('Company actions','إجراءات الشركة');
}

function datePresets(options) {
  for(const form of all('dialog form')) {
    const start=form.elements.start,end=form.elements.end;
    if(!start||!end||start.type!=='date'||q('.ux-period-presets',form))continue;
    const label=el('label',words('Quick period','فترة سريعة'),'ux-period-presets'),select=el('select');
    select.append(new Option(words('Custom dates','تاريخ مخصص'),''),new Option(words('Current month','الشهر الحالي'),'0'),new Option(words('Previous month','الشهر السابق'),'1'),new Option(words('Last three months','آخر ثلاثة أشهر'),'3'));
    label.append(select);form.prepend(label);
    select.onchange=()=>{if(select.value==='')return;const date=new Date(options.state.today+'T00:00:00Z'),first=new Date(date);first.setUTCDate(1);if(select.value==='1')first.setUTCMonth(first.getUTCMonth()-1);if(select.value==='3')first.setUTCMonth(first.getUTCMonth()-2);const last=select.value==='1'?new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),0)):new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0));start.value=first.toISOString().slice(0,10);end.value=last.toISOString().slice(0,10);for(const field of [start,end]){field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}));}};
  }
}

function appearanceSettings() {
  all('.ux-appearance').forEach(card=>card.remove());
  const dropdown=q('.account-dropdown'),topbar=q('.management-topbar-actions');
  const host=q('#account-menu')?.hidden && location.pathname.includes('super-admin') ? topbar : dropdown;
  if(!host)return;
  let row=q('.ux-theme-menu',host);
  if(!row){
    row=el('div',null,'ux-theme-menu');
    const label=el('span');label.dataset.themeLabel='';
    if (window.ReactNativeWebView) {
      const toggle=el('button',null,'ux-theme-switch');toggle.type='button';toggle.dataset.themeToggle='';toggle.setAttribute('role','switch');toggle.append(el('span'));
      toggle.onclick=()=>window.dawamkomTheme?.set(window.dawamkomTheme.get()==='light'?'dark':'light');
      row.append(label,toggle);
    } else {
      const picker=el('div',null,'ux-theme-segments');picker.dataset.themeSegments='';picker.setAttribute('role','radiogroup');
      row.append(label,picker);
    }
    const language=q('#account-language-slot',host);if(language)language.after(row);else host.append(row);
  }
  q('[data-theme-label]',row).textContent=words('Appearance','المظهر');
  const picker=q('[data-theme-segments]',row);
  if(picker){
    picker.setAttribute('aria-label',words('Appearance','المظهر'));
    const current=window.dawamkomTheme?.get() || 'dark';
    picker.dataset.selected=current;
    picker.replaceChildren(...[['light',words('Light','فاتح')],['medium',words('Medium','متوسط')],['dark',words('Dark','داكن')]].map(([value,text])=>{
      const option=el('label',text), control=el('input');
      control.type='radio';control.name='dawamkom-appearance';control.value=value;
      control.dataset.themeOption='';control.checked=value===current;
      option.prepend(control);return option;
    }));
  }
  const toggle=q('[data-theme-toggle]',row);
  if(toggle){q('[data-theme-label]',row).textContent=words('Light mode','الوضع الفاتح');toggle.setAttribute('aria-label',words('Light mode','الوضع الفاتح'));toggle.setAttribute('aria-checked',String(window.dawamkomTheme?.get()==='light'));}
}

function scheduleTools(options) {
  const root = q('.weekly-schedule'); if (!root) return;
  const toolbar = el('div', null, 'schedule-toolbar'), copy = el('button', words('Copy last week…', 'نسخ الأسبوع السابق…'), 'button secondary');
  const assign = el('button', words('Assign schedule', 'إسناد دوام'), 'button primary'); copy.type = assign.type = 'button';copy.dataset.requiredPermission=assign.dataset.requiredPermission='schedules';
  const overflow = el('details', null, 'schedule-overflow');
  const trigger = el('summary', '⋯', 'button secondary');
  trigger.setAttribute('aria-label', words('Week actions', 'إجراءات الأسبوع'));
  overflow.append(trigger, copy);
  toolbar.append(assign, overflow);
  q('.schedule-filters', root).append(toolbar);
  const open = copying => {
    const dialog = el('dialog', null, 'catalog-dialog'); dialog.setAttribute('aria-label', copying ? copy.textContent : assign.textContent);
    const heading = el('h2', copying ? copy.textContent : assign.textContent), form = el('form');
    const start = new Date(options.state.today + 'T00:00:00Z'); start.setUTCDate(start.getUTCDate() - start.getUTCDay() + options.scheduleWeek * 7);
    const day = start.toISOString().slice(0,10);
    const range = offset => new Date(+start + offset * 86400000).toISOString().slice(0,10) + ' – ' + new Date(+start + (offset + 6) * 86400000).toISOString().slice(0,10);
    const date = el('p', copying ? words('Source: ', 'المصدر: ') + range(-7) : range(0), 'hint');
    const search = el('input'); search.type = 'search'; search.placeholder = words('Search employees', 'بحث الموظفين'); search.setAttribute('aria-label', search.placeholder);
    const people = el('fieldset', null, 'ux-bulk-people'); people.append(el('legend', words('Employees', 'الموظفون')));
    const branch = q('#schedule-branch', root)?.value;
    for (const person of options.state.staff.filter(p => (!branch || p.branchId === branch) && ['Active','Pending activation'].includes(p.status))) {
      const label = el('label'), box = el('input'); box.type = 'checkbox'; box.value = person.id; box.name = 'people'; label.append(box, document.createTextNode(options.staffName(person))); people.append(label);
    }
    const employeeLabels = all('label', people);
    const select = el('input'); select.type = 'checkbox';
    const selectLabel = el('label'), selectText = el('span');
    selectLabel.append(select, selectText);
    people.querySelector('legend').after(selectLabel);
    const visibleBoxes = () => employeeLabels.filter(label => !label.hidden).map(label => q('input', label));
    const syncSelection = () => {
      const visible = visibleBoxes(), checked = visible.filter(box => box.checked).length;
      select.disabled = !visible.length;
      select.checked = visible.length > 0 && checked === visible.length;
      select.indeterminate = checked > 0 && checked < visible.length;
      selectText.textContent = words('Select all results', 'تحديد كل نتائج البحث') + ' (' + visible.length + ')';
      if (copying) submit.textContent = words('Copy schedule', 'نسخ الجدول') + ' (' + employeeLabels.filter(label => q('input', label).checked).length + ')';
    };
    search.oninput = () => {
      employeeLabels.forEach(label => label.hidden = !normalizeSearch(label.textContent).includes(normalizeSearch(search.value)));
      syncSelection();
    };
    select.onchange = () => visibleBoxes().forEach(box => { box.checked = select.checked; });
    people.addEventListener('change', syncSelection);
    const periods = el('fieldset',null,'ux-bulk-periods'); periods.append(el('legend', words('Periods', 'الفترات')));
    for (const period of options.state.workPeriods ?? []) {
      const label=el('label',null,'ux-bulk-period'),box=el('input'),details=el('span');
      box.type='checkbox';box.name='periods';box.value=period.id;
      details.append(el('strong',period.name));
      if(period.start&&period.end)details.append(el('small',period.start+' – '+period.end));
      label.append(box,details);periods.append(label);
    }
    const submit=el('button',words('Apply','تطبيق'),'button primary'),cancel=el('button',words('Cancel','إلغاء'),'button secondary');
    submit.type='submit';cancel.type='button';cancel.onclick=()=>dialog.close();
    const actions=el('div',null,'ux-bulk-actions');actions.append(cancel,submit);
    form.append(search,people);if(!copying)form.append(periods);form.append(date);
    if (copying) form.append(el('p', words('Destination: ', 'الوجهة: ') + range(0), 'hint'));
    form.append(actions);
    syncSelection();
    dialog.append(heading,form);document.body.append(dialog);
    form.onsubmit=async event=>{
      event.preventDefault();
      const ids=all('input[name=people]:checked',form).map(box=>box.value),periodIds=all('input[name=periods]:checked',form).map(box=>box.value);
      if(!ids.length||(!copying&&!periodIds.length)){actionError(words('Choose employees and at least one period.','اختر الموظفين وفترة واحدة على الأقل.'),form);return;}
      const batch=scheduleWeekPlan(options.state,ids,day,{copy:copying,periodIds});
      submit.disabled=true;
      try{await options.save('work-assignments',{batch});form.dataset.uxDirty='';dialog.close();}
      catch(error){actionError(error.message,form);}
      finally{submit.disabled=false;}
    };
    dialog.addEventListener('close', () => dialog.remove()); dialog.showModal();
  };
  copy.onclick = () => { overflow.open = false; open(true); }; assign.onclick = () => open(false);
}


// Reflect server action grants before users fill a form or start a mutation.
const actionControlGroups=[
 ['staffCreate','#add-staff,#import-staff'],
 ['staffEdit','[data-edit-staff]'],['staffRemove','[data-remove-staff]'],
 ['staffAccess','#staff-password-form,[data-staff-send],[data-staff-link],[data-staff-recovery]'],
 ['periods','#add-period,#period-form,[data-edit-period],[data-delete-period],[data-duplicate-period],[data-period-branch]'],
 ['schedules','[data-required-permission="schedules"],.schedule-add:not(.has-periods),#schedule-assignment-form:not([data-location-only]),#location-form,[data-remove-assignment],[data-edit-location]'],
 ['attendanceLocations','#schedule-assignment-form[data-location-only],[data-edit-attendance-method],[data-attendance-staff],#save-anywhere'],
 ['scheduleOrLocation','.schedule-add.has-periods,[data-edit-assignment]'],
 ['requests','[data-decision],[data-device-staff]'],
 ['requestsSettings','[data-request-preference],[data-request-contracts],[data-holiday-toggle],[data-holiday-edit]'],
 ['notifications','[data-edit-notification],[data-notification-preference],#notification-settings-form,#encouragement-settings-form,#attendance-report-settings-form,#follow-up-mail-settings-form'],
 ['approvalChains','[data-edit-approval],#approval-chain-form'],
 ['documentsManage','#open-document-upload,#document-upload-form,.document-expiry-form,[data-delete-document]'],
 ['payrollEdit','[data-adjustment-category],[data-payroll-adjust],[data-payroll-salary],[data-remove-payroll-adjustment],#payroll-deduction-date'],
 ['payrollApprove','#approve-payroll'],['payrollExport','[data-payroll-export]'],['payrollPayment','[data-payroll-payment],#payroll-bank'],
 ['reports','#attendance-report-form,#absence-report-form'],
 ['catalogCreate','[data-create-catalog]:not([data-create-catalog=partner]),#create-role-form,#job-title-form'],
 ['owner','[data-remove-role],[data-remove-job-title],[data-job-title],#role-form,#time-format-form,#organization-form,#schedule-form,#leave-preferences-form,#leave-type-form,[data-leave-status],#add-branch,#add-branch-from-locations,[data-remove-location]'],
];
function reflectActionGrants(){
 if(!latest?.companyPrefix||latest.superAdmin||latest.state.isCompanyOwner)return;
 const person=latest.state.staff?.find(p=>p.id===latest.accountIdentity?.id);if(!person)return;
 const grants=permissionsFor(latest.state,person.role),denied=words('Your role does not allow this action.','لا يملك دورك صلاحية هذا الإجراء.');
 for(const [key,selector] of actionControlGroups){
  if(key==='scheduleOrLocation' && (grants.schedules || grants.attendanceLocations))continue;
  if((key==='catalogCreate'&&latest.state.canManageRolePermissions)||(key!=='owner'&&grants[key]))continue;
  for(const element of all(selector)){
   const controls=element.matches('form')?all('input,select,textarea,button[type="submit"],button:not([type])',element):[element];
   for(const control of controls){control.disabled=true;control.title=key==='owner'?words('Only the account administrator can change this company-wide setting.','هذا الإعداد العام متاح لمسؤول الحساب فقط.'):denied;}
  }
 }
 for(const control of all('[data-open-payroll]'))if(!grants.payrollEdit&&!latest.state.payrollRuns?.some(run=>run.month===control.dataset.openPayroll)){control.disabled=true;control.title=denied;}
 for(const control of all('[data-edit-branch]'))if(!grants.schedules&&!(location.hash==='#settings/organization'&&latest.state.canManageRolePermissions)){control.disabled=true;control.title=denied;}
}
let actionGrantObserver;

export function mountManagerUX(options) {
  latest = options;
  actionGrantObserver?.disconnect();
  reflectActionGrants();
  actionGrantObserver=new MutationObserver(reflectActionGrants);actionGrantObserver.observe(document.body,{childList:true,subtree:true});
  tableObservers.forEach(observer=>observer.disconnect());tableObservers=[];
  const { state, companyPrefix, superAdmin } = options;
  for (const wrap of all('.table-wrap')) { wrap.tabIndex = 0; wrap.setAttribute('role','region'); wrap.setAttribute('aria-label', (q('h1')?.textContent ?? words('Data','البيانات')) + ' · ' + words('Scrollable table','جدول قابل للتمرير')); }
  for(const table of all('.table-wrap table')){
    const first=q('thead tr:last-child th',table);
    if(first&&/^(Employee number|Staff ID|الرقم الوظيفي|رقم الموظف)$/i.test(first.textContent.trim())){
      table.classList.add('ux-freeze-two');
      const position=()=>table.style.setProperty('--ux-identity-offset',first.getBoundingClientRect().width+'px');
      const observer=new ResizeObserver(position);observer.observe(first);tableObservers.push(observer);position();
    }
  }
  for (const link of all('#nav a[href^="#"]')) { const name = link.hash.slice(1); const span = q('span[aria-hidden]',link); if (span) span.innerHTML = icon(name); }
  for (const link of all('.settings-tile')) { const span = q('.settings-icon',link); if (span) span.innerHTML = icon(link.hash.split('/').at(-1)); }
  for (const button of all('button[aria-label]')) if (!button.title && !q('input',button)) button.title = button.getAttribute('aria-label');
  for(const button of all('button')){
    const glyph=button.textContent.trim(),name=glyph==='✎'?'edit':glyph==='×'?'close':['⧉','⎘'].includes(glyph)?'copy':null;
    if(name){button.innerHTML=icon(name);if(!button.hasAttribute('aria-label'))button.setAttribute('aria-label',words(name==='close'?'Close':name==='edit'?'Edit':'Copy',name==='close'?'إغلاق':name==='edit'?'تعديل':'نسخ'));}
  }
  for(const [selector,name,label]of [['#account-profile-link','user',options.t('View personal profile')],['#account-password-link','key',options.t('Change password')]]){const link=q(selector);if(link)link.innerHTML=label+' '+icon(name);}
  const environment = q('#demo-label');
  if (environment) {
    environment.textContent = location.hostname.startsWith('dawamkom-design-staging.')
      ? words('Private preview','معاينة خاصة')
      : ['localhost','127.0.0.1'].includes(location.hostname) ? words('Local preview','معاينة محلية') : '';
  }
  if (environment?.textContent === '') environment.closest('.sidebar-foot').hidden = true;
  const topbar = q('.management-topbar-actions');
  q('.ux-scope')?.remove();
  if (!superAdmin && topbar) {
    const scope = el('span', state.isCompanyOwner ? words('Account administrator · all branches','مسؤول الحساب · كل الفروع') : words('Manager · assigned employees','مدير · الموظفون ضمن صلاحيتك'), 'ux-scope');
    const person=state.staff?.find(item=>item.id===options.accountIdentity?.id);if(!state.isCompanyOwner&&person){const ids=person.roleBranchIds?.[person.role]??(person.branchId?[person.branchId]:[]);scope.textContent=options.t(person.role)+' · '+(ids.map(id=>state.locations.find(site=>site.id===id)?.name).filter(Boolean).join('، ')||words('No branches assigned','لم تُسند فروع'));}
    scope.title = words('Lists and actions follow your assigned permissions.','تتبع القوائم والإجراءات نطاق صلاحياتك المسندة.'); topbar.prepend(scope);
  }
  mountStaff(options); mountDocuments(options); scheduleTools(options); mountRequestFilters(options); mountAttendanceFilters(options); columnChooser(options); mountPartners(options); datePresets(options);
  appearanceSettings();
  reflectActionGrants();
  document.documentElement.dataset.density = 'compact';
  all('.ux-density').forEach(button => button.remove());
  if (q('[data-request-preference], [data-notification-preference], [data-leave-status]')) q('#main h1')?.after(el('p',words('Switches save automatically. Other forms use the Save button.','تُحفظ المفاتيح تلقائيًا. استخدم زر الحفظ للنماذج الأخرى.'),'ux-save-note'));
  if (location.hash==='#settings/approval-chain') q('#main h1')?.after(el('p',words('Set who approves each request. Request availability is managed in Request and leave settings.','حدد من يعتمد كل طلب. تُدار إتاحة الطلبات من إعدادات الطلبات والإجازات.'),'hint'));
  if (location.hash==='#settings/requests') {
    const note=el('p',words('Availability controls what employees may submit; leave policy controls balances; Approval chains controls the reviewers.','الإتاحة تحدد ما يمكن للموظف تقديمه؛ وسياسة الإجازة تضبط الأرصدة؛ وسلسلة الموافقات تحدد المسؤولين.'),'hint'); q('#main h1')?.after(note);
    const link=el('a',words('Manage approval chains →','إدارة سلسلة الموافقات ←'),'settings-back');link.href='#settings/approval-chain';note.after(link);
  }
  if (location.hash==='#settings/staff-roles') q('#main h1')?.after(el('p',words('Account administrator: all branches. Managers: assigned employees and branches. Employees: their own records. Job titles and access roles are separate.','مسؤول الحساب: جميع الفروع. المدير: الموظفون والفروع المسندة. الموظف: سجلاته فقط. المسمى الوظيفي منفصل عن دور الصلاحية.'),'hint'));
  for (const hint of all('.weekly-schedule .hint, .staff-default-periods .hint')) if (hint.textContent.includes('عرّف فترة') || hint.textContent.includes('Define a period')) { const link=el('a',words(' Define period →',' تعريف فترة ←')); link.href='#settings/work-schedule';hint.append(link); }
}

// Guard drafts consistently, including dynamically created dialogs.
document.addEventListener('input', event => {
  const field = event.target, form = field.closest?.('form');
  if (!form || form.hasAttribute('data-ux-no-draft') || field.hasAttribute('data-ux-no-draft') || field.type==='search' || form.id==='employee-auth' || form.id==='workspace-search') return;
  form.dataset.uxDirty='true';
  if (field.getAttribute('aria-invalid')==='true') { field.removeAttribute('aria-invalid'); q('.ux-field-error',field.parentElement)?.remove(); }
  let indicator=q('.ux-unsaved',form);if(!indicator){indicator=el('p',words('Unsaved changes','تغييرات غير محفوظة'),'ux-unsaved');indicator.setAttribute('role','status');form.prepend(indicator);}
},true);
document.addEventListener('change',event=>{if(event.target.matches?.('input,select,textarea')&&event.target.type!=='search')event.target.dispatchEvent(new Event('input',{bubbles:true}));},true);
document.addEventListener('invalid', event => { if(event.target.closest('form'))fieldError(event.target,event.target.validationMessage); },true);
const dirtyForms=()=>all('form[data-ux-dirty=true]').filter(form=>!form.closest('[hidden]')&&(!form.closest('dialog')||form.closest('dialog').open));
function confirmDiscard(replay) {
  if(q('#ux-discard-dialog'))return;
  const dialog=el('dialog',null,'catalog-dialog');dialog.id='ux-discard-dialog';dialog.setAttribute('aria-labelledby','ux-discard-title');
  const title=el('h2',words('Unsaved changes','تغييرات غير محفوظة'));title.id='ux-discard-title';
  const note=el('p',words('You have changes that have not been saved. Continue editing or discard them?','لديك تغييرات لم تُحفظ. هل تتابع التعديل أم تتجاهلها؟'));
  const keep=el('button',words('Continue editing','متابعة التعديل'),'button primary'),discard=el('button',words('Discard changes','تجاهل التغييرات'),'button secondary');keep.type=discard.type='button';
  keep.onclick=()=>dialog.close();
  discard.onclick=()=>{for(const form of dirtyForms()){delete form.dataset.uxDirty;q('.ux-unsaved',form)?.remove();}dialog.close();replay();};
  dialog.append(title,note,keep,discard);dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();keep.focus();
}
document.addEventListener('click',event=>{
  const target=event.target.closest?.('a,button');
  if(!target||target.matches('[data-close-time-picker],[data-remove-phrase],[data-stage-remove],[data-stage-rule-remove]'))return;
  const leaving=target.matches('a[href^="#"],a[href^="/support"],a[href^="/privacy"], [data-attendance-tab], [data-organization-tab], [data-profile-tab]')||
    (target.type!=='submit'&&(target.textContent.trim()==='×'||target.getAttribute('aria-label')===words('Close','إغلاق')||(target.getAttribute('aria-label')===words('Back','رجوع')&&target.closest('dialog'))||/close|cancel/i.test(target.id+' '+Object.keys(target.dataset).join(' '))));
  if(leaving&&dirtyForms().length){event.preventDefault();event.stopImmediatePropagation();confirmDiscard(()=>target.isConnected&&target.click());}
},true);
document.addEventListener('cancel',event=>{const form=q('form[data-ux-dirty=true]',event.target);if(form){event.preventDefault();event.stopImmediatePropagation();const target=event.target;confirmDiscard(()=>{if(target.dispatchEvent(new Event('cancel',{cancelable:true})))target.close();});}},true);
window.addEventListener('beforeunload',event=>{if(dirtyForms().length){event.preventDefault();event.returnValue='';}});

document.addEventListener('reset',event=>{const form=event.target;delete form.dataset.uxDirty;form.querySelectorAll('.ux-unsaved,.ux-field-error,.ux-action-error').forEach(node=>node.remove());form.querySelectorAll('[aria-invalid]').forEach(node=>node.removeAttribute('aria-invalid'));},true);
