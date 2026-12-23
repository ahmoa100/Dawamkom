import {beginSaveControl} from './background-save.js';
import {runReportJob} from './report-files.js';
import {dateText,dateFormatter} from './date-format.js';
import { normalizeSearch } from './ux-model.js';
import { readPageFilter, writePageFilter, actionError } from './ux.js';
import { payrollBanks, payrollCategories, payrollEntries, payrollExportEntries, payrollMonths, payrollTotals, payrollMonthBounds, nextPayrollMonth, payrollMoney, gosiRates, activePayrollAdjustment, payrollAdjustmentChange, resolvedPayrollAbsenceIds } from './payroll-model.js';
let selectedEmployee = null;
let revealedPayrollPage = '';
const payrollPage = () => location.pathname + location.hash;
const balanceEye = '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/></svg>';
const payrollEye = label => '<button type="button" class="button secondary compact" data-payroll-eye aria-label="'+label+'" aria-pressed="false">'+balanceEye+'</button>';
const supportRows = (run, branch) => Object.entries(run?.employmentSupport ?? {}).filter(([id]) => !branch || branch===id).flatMap(([,invoice]) => invoice.rows);
const payrollReviewDot = '<span class="payroll-review-dot" aria-hidden="true"></span>';
const payrollReviewLabel = L => L('تعديلات للمراجعة','Changes to review');
const payrollReviewNote = (change,L,esc) => {
 const labels={added:L('مضاف','Added'),edited:L('معدّل','Edited'),removed:L('محذوف','Removed')};
 return change?'<small class="payroll-review-note">'+labels[change.type]+' · <time datetime="'+esc(change.at)+'">'+esc(dateText(change.at))+'</time></small>':'';
};

const expandedPayrollGroups=new Set();
const payrollPreference=key=>location.pathname+':payroll:'+key;
const payrollBranch=state=>{
 const branch=readPageFilter(payrollPreference('branch'),'');
 return state.locations?.some(location=>location.id===branch)?branch:'';
};
const visiblePayrollEntries=(state,month)=>{
 const entries=payrollExportEntries(payrollEntries(state,month),state.staff,{bankTemplate:true}),branch=payrollBranch(state);
 return branch?entries.filter(entry=>entry.branchId===branch):entries;
};
const monthFromRoute = () => location.hash.match(/^#payroll\/(\d{4}-(?:0[1-9]|1[0-2]))$/)?.[1];
const labelFor = (category, language) => category[language === 'ar' ? 2 : 3];
const number = value => new Intl.NumberFormat('en', { minimumFractionDigits:2, maximumFractionDigits:2 }).format(value);
const monthLabel = (month,language) => new Intl.DateTimeFormat(language==='ar'?'ar-SA-u-ca-gregory':'en',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z'));
export function payrollMarkup({state,language,esc}) {
 const ar=language==='ar', L=(a,b)=>ar?a:b, month=monthFromRoute();
 if(!month) {
  const monthStatusFilter = readPageFilter('payroll-month-status', 'all');
  const dateLabel=value=>dateFormatter(ar?'ar-SA-u-ca-gregory':'en',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z'));
  const rows=payrollMonths(state).map(value=>{
   const run=state.payrollRuns?.find(item=>item.month===value), status=run?.status??'NotPrepared';
   const bounds=payrollMonthBounds(value);
   const total=run?run.managerListNet??payrollMoney(run.entries.reduce((sum,entry)=>sum+payrollTotals(entry).net,0)):null;
   const label=L(status==='Approved'?'معتمد':status==='Draft'?'تحت الإنشاء':'غير مُعد',status==='Approved'?'Approved':status==='Draft'?'Draft':'Not prepared');
   return '<tr tabindex="0" aria-label="'+esc(L('فتح مسير ','Open payroll for ')+monthLabel(value,language))+'" data-payroll-month-status="'+status+'"'+(monthStatusFilter!=='all'&&monthStatusFilter!==status?' hidden':'')+'><td><button type="button" class="period-name" data-open-payroll="'+value+'">'+esc(monthLabel(value,language))+'</button><small class="hint payroll-month-range"><bdi>'+esc(dateLabel(bounds.start))+'</bdi> — <bdi>'+esc(dateLabel(bounds.end))+'</bdi></small></td><td><span class="badge '+(status==='Approved'?'green':status==='Draft'?'amber':'')+'">'+label+'</span>'+(run?.approvedAt?'<small class="hint">'+(run.approvedBy==='account-administrator'?L('بواسطة مسؤول الحساب','By the account administrator'):L('بواسطة معتمد المسير','By the payroll approver'))+'</small>':'')+'</td><td>'+esc(run?.deductionDate?dateLabel(run.deductionDate):'—')+'</td><td><bdi>'+(total===null?'—':number(total))+'</bdi></td></tr>';
  }).join('');
  return '<header class="stitch-page-header"><div class="stitch-heading"><h1>'+L('مسير الرواتب','Payroll')+'</h1></div>'+payrollEye(L('إظهار المبالغ','Show amounts'))+'</header><section class="card"><div class="payroll-heading"><h2>'+L('كل كشوف الرواتب','All payroll statements')+'</h2><label class="payroll-month-filter">'+L('المرشحات','Filters')+'<select id="payroll-month-status">'+[['all',L('كل الحالات','All statuses')],['NotPrepared',L('غير مُعد','Not prepared')],['Draft',L('تحت الإنشاء','Draft')],['Approved',L('معتمد','Approved')]].map(([key,label])=>'<option value="'+key+'"'+(readPageFilter('payroll-month-status','all')===key?' selected':'')+'>'+label+'</option>').join('')+'</select></label></div><div class="table-wrap payroll-months-wrap"><table class="payroll-months-table"><thead><tr>'+[L('الشهر','Month'),L('الحالة','Status'),L('يوم استقطاع الرواتب','Payroll deduction date'),L('الإجمالي','Total')].map(label=>'<th scope="col">'+label+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div><p class="hint" id="payroll-month-filter-empty" hidden>'+L('لا يوجد','No results')+'</p></section>';
 }
 const run=state.payrollRuns?.find(item=>item.month===month), entries=visiblePayrollEntries(state,month), locked=run?.status==='Approved';
 const branch=payrollBranch(state);
 const controls='<label class="payroll-branch-control">'+L('الفرع','Branch')+
  '<select id="payroll-branch"><option value="">'+L('كل الفروع','All branches')+'</option>'+
  (state.locations??[]).map(location=>'<option value="'+esc(location.id)+'"'+(location.id===branch?' selected':'')+'>'+esc(location.name)+'</option>').join('')+
  '</select></label>';
 const sums=entries.reduce((sum,entry)=>{const values=payrollTotals(entry);for(const key of Object.keys(sum))sum[key]=payrollMoney(sum[key]+values[key]);return sum;},{gross:0,additions:0,deductions:0,net:0});
 const support = payrollMoney(Object.entries(run?.employmentSupport??{}).filter(([id])=>!branch||id===branch).reduce((total,[,invoice])=>total+(invoice.received??invoice.rows.reduce((sum,row)=>sum+row.amount,0)),0));
 const afterSupport = payrollMoney(sums.net-support);
 const supportShare = sums.net > 0 ? Math.min(100, support / sums.net * 100) : 0;
 const eye = payrollEye(L('إظهار المبالغ','Show amounts'));
 const months=payrollMonths(state), monthIndex=months.indexOf(month);
 const monthArrow=(target,label,arrow)=>'<button type="button" class="button secondary compact" dir="ltr" aria-label="'+label+'" '+(target?'data-open-payroll="'+target+'"':'disabled')+'>'+arrow+'</button>';
 const monthNavigator='<nav class="payroll-month-nav month-navigation" aria-label="'+L('التنقل بين أشهر المسير','Navigate payroll months')+'">'+
  monthArrow(monthIndex>=0?months[monthIndex+1]:null,L('الشهر السابق','Previous month'),ar?'›':'‹')+
  '<span'+(month===state.today.slice(0,7)?' class="payroll-month-latest" aria-current="date"':'')+'>'+esc(monthLabel(month,language))+'</span>'+
  monthArrow(monthIndex>0?months[monthIndex-1]:null,L('الشهر التالي','Next month'),ar?'‹':'›')+'</nav>';
 const add=payrollCategories.filter(item=>item[1]==='addition'),ded=payrollCategories.filter(item=>item[1]==='deduction');
 const changesByEmployee=new Map(entries.map(entry=>[entry.staffId,new Set((entry.adjustments??[])
   .filter(payrollAdjustmentChange).map(item=>item.category))]));
 const hasChanges=(entry,categories)=>categories.some(([key])=>changesByEmployee.get(entry.staffId).has(key));
 const reviewLink=(entry,target,amount,label,changed)=>{
   const value='<bdi>'+number(amount)+'</bdi>';
   if(amount<=0&&!changed)return value;
   const description=label+(changed?' · '+payrollReviewLabel(L):'');
   return '<button type="button" class="period-name payroll-review-link" data-payroll-person="'+esc(entry.staffId)+
     '" data-payroll-adjustments="'+esc(target)+'"><span class="sr-only">'+esc(description)+'</span>'+value+(changed?payrollReviewDot:'')+'</button>';
 };
 const categoryCell=(entry,category)=>{
   const [key]=category, changed=changesByEmployee.get(entry.staffId).has(key);
   const amount=payrollMoney((entry.adjustments??[]).filter(item=>activePayrollAdjustment(item)&&item.category===key).reduce((sum,item)=>sum+item.amount,0));
   return '<span class="payroll-cell-actions"><button type="button" class="payroll-cell-add" data-payroll-adjust="'+key+
     '" data-staff="'+esc(entry.staffId)+'"'+(locked?' disabled':'')+' aria-label="'+esc(L('إضافة: ','Add: ')+labelFor(category,language)+' — '+(entry.nameEn||'—'))+
     '"><span aria-hidden="true">+</span></button>'+reviewLink(entry,key,amount,L('عرض البنود: ','View adjustments: ')+labelFor(category,language),changed)+'</span>';
 };
 const totalCell=(entry,kind,amount,label,categories)=>{
   const changed=hasChanges(entry,categories);
   return '<td class="payroll-'+kind+'" data-payroll-review-total="'+kind+'">'+
     (changed?reviewLink(entry,kind,amount,label,true):'<bdi>'+number(amount)+'</bdi>')+'</td>';
 };
 const reviewHeading=(kind,categories,title)=>'<th class="payroll-'+kind+'" colspan="'+(categories.length+(kind==='addition'?1:2))+'"'+
   (entries.some(entry=>hasChanges(entry,categories))?' data-payroll-review-group':'')+'>'+title+'</th>';
 const headers=[L('رقم الموظف','Employee number'),L('اسم الموظف','Employee name'),L('الراتب الأساسي','Basic salary'),L('بدل سكن','Housing allowance'),L('أخرى','Other allowances'),L('إجمالي الراتب','Gross salary'),...add.map(item=>labelFor(item,language)),L('إجمالي الإضافات','Total additions'),L('التأمينات الاجتماعية','Social insurance'),...ded.map(item=>labelFor(item,language)),L('إجمالي الخصومات','Total deductions'),L('صافي الراتب','Net salary')];
 const salaries=new Map(state.staff.map(person=>[person.id,person.salary]));
 const salaryCell=(amount,profileAmount)=>{
  const differs=typeof profileAmount==='number'&&Number.isFinite(profileAmount)&&payrollMoney(profileAmount)!==payrollMoney(amount);
  return '<td><bdi>'+number(amount)+'</bdi>'+(differs?'<div class="hint">'+L('في ملف الموظف','In employee profile')+' <bdi>'+number(profileAmount)+'</bdi></div>':'')+'</td>';
 };
 const rows=entries.map(entry=>{
   const totals=payrollTotals(entry),salary=salaries.get(entry.staffId);
   const name=(ar?entry.name:entry.nameEn)||entry.nameEn||entry.name||'—';
   return '<tr data-payroll-row="'+esc(([name,entry.nameEn,entry.name,entry.employeeNumber].filter(Boolean).join(' ')).toLowerCase())+
     '"><td>'+esc(entry.employeeNumber||'—')+'</td><td class="payroll-staff-cell"><button type="button" class="period-name" data-payroll-person="'+esc(entry.staffId)+'">'+esc(name)+'</button></td>'+
     salaryCell(entry.base,salary?.monthlyBase)+salaryCell(entry.housing,salary?.monthlyHousing)+salaryCell(entry.other,salary?.monthlyAllowances)+
     '<td><bdi>'+number(totals.gross)+'</bdi></td>'+add.map(category=>'<td class="payroll-addition">'+categoryCell(entry,category)+'</td>').join('')+
     totalCell(entry,'addition',totals.additions,L('عرض تعديلات الإضافات','Review additions'),add)+
     '<td class="payroll-deduction"><button type="button" class="period-name" data-payroll-insurance="'+esc(entry.staffId)+'"><bdi>'+
     (entry.insuranceNeedsSetup?L('استكمال بيانات التأمينات','Complete GOSI settings'):number(totals.insurance))+'</bdi></button></td>'+
     ded.map(category=>'<td class="payroll-deduction">'+categoryCell(entry,category)+'</td>').join('')+
     totalCell(entry,'deduction',totals.deductions,L('عرض تعديلات الخصومات','Review deductions'),ded)+
     '<td><strong><bdi>'+number(totals.net)+'</bdi></strong></td></tr>';
 }).join('');
 return '<a class="settings-back" href="#payroll">'+L('العودة إلى الأشهر','Back to months')+'</a><div class="payroll-heading payroll-summary-header"><div class="payroll-period-heading"><h1>'+L('ملخص المسير','Payroll summary')+'</h1><span class="badge '+(locked?'green':'amber')+'">'+L(locked?'معتمد':'قيد الإعداد',locked?'Approved':'Draft')+'</span></div>'+monthNavigator+'<div class="actions payroll-summary-actions">'+eye+((state.isCompanyOwner||run?.canApprove)&&!locked&&month<=state.today.slice(0,7)&&run?.entries.length?'<button class="button primary" id="approve-payroll">'+L('اعتماد المسير','Approve payroll')+'</button>':'')+'<details class="report-export payroll-review-export"><summary class="button secondary">'+L('تصدير كشف المراجعة','Export review statement')+' ⇩</summary><div class="report-export-options"><button type="button" data-payroll-export="xlsx">Excel</button><button type="button" data-payroll-export="pdf">PDF</button><button type="button" data-payroll-export="csv">CSV</button></div></details><details class="report-export payroll-bank-export"><summary class="button primary">'+L('تصدير ملف البنك','Export bank file')+' ⇩</summary><div class="report-export-options">'+payrollBanks.map(([id,arabic,english])=>'<button type="button" data-payroll-export="bank" data-payroll-bank="'+esc(id)+'">'+esc(ar?arabic:english)+'</button>').join('')+'</div></details></div></div>'+
 '<div class="payroll-summary payroll-summary-support">'+[['net',L('صافي الرواتب','Net salaries')],['gross',L('إجمالي الرواتب','Gross salaries')],['additions',L('إجمالي الإضافات','Total additions')],['deductions',L('إجمالي الخصومات','Total deductions')]].map(([key,title])=>'<section class="card '+(key==='additions'?'payroll-positive':key==='deductions'?'payroll-negative':key==='net'?'payroll-net-summary':'')+'"><h2>'+title+'</h2><strong><bdi>'+number(sums[key])+'</bdi> '+L('ر.س','SAR')+'</strong></section>').join('')+
 '<section class="card payroll-support-card"><h2>'+L('دعم التوظيف','Employment support')+'</h2>'+((state.isCompanyOwner||state.canEditPayroll)&&state.locations?.length?'<button type="button" class="button secondary compact" id="payroll-received" aria-label="'+L('تعديل مبلغ الدعم المستلم','Edit received support')+'">+</button>':'')+'<strong><bdi>'+number(support)+'</bdi> '+L('ر.س','SAR')+'</strong>'+
 (state.isCompanyOwner?'<button type="button" class="button secondary compact" id="payroll-support">'+L('تسجيل فاتورة الدعم','Record support invoice')+'</button>':'')+'</section>'+
 '<section class="card"><h2>'+L('إجمالي الرواتب بعد الدعم','Payroll after support')+'</h2><div class="payroll-support-total"><span class="payroll-support-pie" role="img" aria-label="'+L('حصة الدعم من صافي الرواتب','Support share of net payroll')+'" style="--support-share:'+supportShare+'%"></span><strong><bdi>'+number(afterSupport)+'</bdi> '+L('ر.س','SAR')+'</strong></div></section></div>'+

 '<section class="card"><div class="payroll-heading payroll-table-toolbar"><h2>'+L('تفاصيل الموظفين','Employee details')+ '</h2><div class="payroll-table-filters"><output id="payroll-result-count" aria-live="polite"></output>'+controls+'<input id="payroll-search" type="search" placeholder="'+L('ابحث باسم الموظف أو رقمه','Search by employee name or number')+'" aria-label="'+L('بحث الموظفين','Search employees')+'"></div></div>'+
 (locked?'<p class="hint">'+L('المسير معتمد ومقفل للتعديل.','Approved payroll is locked.')+'</p>':'')+
 (entries.length?'<div class="table-wrap payroll-table-wrap"><table class="payroll-table"><thead><tr><th colspan="2">'+L('معلومات الموظف','Employee details')+'</th><th colspan="4">'+L('الراتب والبدلات','Salary and allowances')+'</th>'+
 reviewHeading('addition',add,L('الإضافات','Additions'))+reviewHeading('deduction',ded,L('الخصومات','Deductions'))+
 '<th>'+L('معلومات الدفع','Payment details')+'</th></tr><tr>'+headers.map(title=>'<th>'+esc(title)+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div><p class="empty" id="payroll-search-empty" hidden>'+L('لا يوجد موظفون يطابقون البحث.','No staff match this search.')+'</p>':'<p class="empty">'+L('لا يوجد موظفون لهذا الشهر.','No employees in this month.')+'</p>')+'</section>'+
 '<p class="hint">'+L('اختر قالب البنك لتصدير نموذج الأهلي أو الجزيرة، أو Excel وPDF وCSV للكشف العام.','Choose Bank template for SNB or AlJazira, or Excel, PDF and CSV for a general statement.')+'</p><dialog id="payroll-dialog" class="catalog-dialog"></dialog>'+drawer(entries.find(entry=>entry.staffId===selectedEmployee),locked,language,esc,state);
}
function drawer(entry,locked,language,esc,state) {
 if(!entry)return '';
 const ar=language==='ar',L=(a,b)=>ar?a:b,total=payrollTotals(entry);
 const nationality=state.staff.find(person=>person.id===entry.staffId)?.nationality;
 const showInsurance=!nationality||nationality==='SA';
 const items=(entry.adjustments??[]).filter(item=>!item.removedAt||payrollAdjustmentChange(item));
 const name=(ar?entry.name:entry.nameEn)||entry.nameEn||entry.name||'—';
 const adjustmentRows=items.map(item=>{
   const change=payrollAdjustmentChange(item);
   const category=payrollCategories.find(choice=>choice[0]===item.category);
   const title=category?labelFor(category,language):L('بند','Adjustment');
   return '<div class="payroll-adjustment-item" data-payroll-review-category="'+esc(item.category)+'" data-payroll-review-kind="'+esc(item.kind)+'"'+
     (change?' data-payroll-changed':'')+'><strong class="payroll-review-heading"><span>'+esc(title)+' · <bdi>'+number(item.amount)+'</bdi></span>'+
     (change?payrollReviewDot:'')+'</strong>'+payrollReviewNote(change,L,esc)+'<p>'+esc(item.description)+'</p>'+
     (item.attendanceDate?'<small class="hint">'+esc(dateText(item.attendanceDate))+(item.absenceResolved?' · '+L('مستبعد بعد تحديث الحضور','Excluded after attendance update'):'')+'</small>':'')+
     (!item.removedAt&&item.attachment?'<a href="'+(location.pathname.startsWith('/company/')?location.pathname.replace(/\/$/,''):'')+
       '/api/payroll-attachment?month='+monthFromRoute()+'&staffId='+encodeURIComponent(entry.staffId)+'&id='+encodeURIComponent(item.id)+'">'+esc(item.attachment.name)+'</a>':'')+
     (!locked&&!item.system&&!item.removedAt?'<button class="button secondary compact" type="button" data-edit-payroll-adjustment="'+esc(item.id)+'" data-staff="'+esc(entry.staffId)+'">'+L('تعديل','Edit')+
       '</button><button class="button secondary compact" type="button" data-remove-payroll-adjustment="'+esc(item.id)+'" data-staff="'+esc(entry.staffId)+'">'+L('حذف','Remove')+'</button>':'')+'</div>';
 }).join('');
 return '<dialog class="payroll-drawer" id="payroll-person-dialog"><header><div><h2>'+esc(name)+'</h2><p>'+L('الرقم الوظيفي: ','Employee number: ')+esc(entry.employeeNumber||'—')+'</p><button type="button" class="button secondary compact" data-payroll-payment="'+esc(entry.staffId)+'">'+L('بيانات الدفع','Payment details')+'</button></div><button type="button" class="button secondary compact" data-close-payroll-person aria-label="'+L('إغلاق','Close')+'">×</button></header><section class="card"><h3>'+L('صافي الراتب','Net salary')+'</h3><strong class="payroll-net">'+number(total.net)+' '+L('ر.س','SAR')+'</strong><dl class="payroll-details">'+[[L('الأجور والبدلات','Salary and allowances'),total.gross],[L('إجمالي الإضافات','Total additions'),total.additions],[L('إجمالي المستقطعات','Total deductions'),total.deductions]].map(([label,value])=>'<div><dt>'+label+'</dt><dd><bdi>'+number(value)+'</bdi></dd></div>').join('')+'</dl></section><section class="card"><h3>'+L('الأجور والبدلات','Salary and allowances')+'</h3>'+[['base',L('الراتب الأساسي','Basic salary')],['housing',L('بدل سكن','Housing allowance')],['other',L('أخرى','Other allowances')]].map(([key,label])=>'<button type="button" class="payroll-detail-line" data-payroll-salary="'+esc(entry.staffId)+'"><span>'+label+'</span><bdi>'+number(entry[key])+'</bdi><span>‹</span></button>').join('')+'</section><section class="card" data-payroll-adjustment-list><h3>'+L('الإضافات والخصومات','Additions and deductions')+'</h3>'+(!locked?'<label>'+L('إضافة أو خصم جديد','New addition or deduction')+'<select data-adjustment-category="'+esc(entry.staffId)+'"><option value="">'+L('اختر التصنيف','Choose category')+'</option>'+payrollCategories.map(category=>'<option value="'+category[0]+'">'+esc(labelFor(category,language))+'</option>').join('')+'</select></label>':'')+(showInsurance?'<button type="button" class="payroll-detail-line" data-payroll-insurance="'+esc(entry.staffId)+'"><span>'+L('التأمينات الاجتماعية','Social insurance')+'</span><bdi class="payroll-negative">'+number(total.insurance)+'</bdi><span>‹</span></button>':'')+adjustmentRows+'</section></dialog>';
}
export function mountPayroll(options) {
 const {state,language,esc,save,say,companyPrefix,render,bindSideDrawer}=options;
 const ar=language==='ar',L=(a,b)=>ar?a:b,month=monthFromRoute();
 const main=document.querySelector('#main');
 if (revealedPayrollPage !== payrollPage()) revealedPayrollPage = '';
 const applyVisibility = () => {
  const visible = revealedPayrollPage === payrollPage();
  main.classList.toggle('payroll-amounts-hidden', !visible);
  for (const button of main.querySelectorAll('[data-payroll-eye]')) {
   button.setAttribute('aria-pressed', String(visible));
   button.setAttribute('aria-label',visible?L('إخفاء المبالغ','Hide amounts'):L('إظهار المبالغ','Show amounts'));
  }
 };
 for (const button of main.querySelectorAll('[data-payroll-eye]')) button.onclick=()=>{
  revealedPayrollPage=revealedPayrollPage===payrollPage()?'':payrollPage();
  applyVisibility();
 };
 applyVisibility();
 const run=state.payrollRuns?.find(item=>item.month===month),locked=run?.status==='Approved';
 const entries=month?visiblePayrollEntries(state,month):[];
 const branchSelect=main.querySelector('#payroll-branch');
 if(branchSelect)branchSelect.onchange=()=>{
  writePageFilter(payrollPreference('branch'),branchSelect.value);
  selectedEmployee=null;
  render();
  document.querySelector('#payroll-branch')?.focus();
 };
 const payrollTable=main.querySelector('.payroll-table');
 if(payrollTable){
  const addCount=payrollCategories.filter(item=>item[1]==='addition').length;
  const dedCount=payrollCategories.filter(item=>item[1]==='deduction').length;
  const groups=[{key:'employee',start:0,length:2,keep:1},{key:'salary',start:2,length:4,keep:5},
    {key:'additions',start:6,length:addCount+1,keep:6+addCount},
    {key:'deductions',start:7+addCount,length:dedCount+2,keep:8+addCount+dedCount}];
  const groupHeaders=[...payrollTable.tHead.rows[0].cells],columnHeaders=[...payrollTable.tHead.rows[1].cells];
  const updateColumns=()=>{
    for(const [index,group] of groups.entries()){
      const expanded=expandedPayrollGroups.has(group.key);groupHeaders[index].colSpan=expanded?group.length:1;
      groupHeaders[index].querySelector('button').setAttribute('aria-expanded',String(expanded));
      groupHeaders[index].querySelector('.payroll-group-expander').textContent=expanded?'−':'+';
      for(let column=group.start;column<group.start+group.length;column++){
        const hidden=!expanded&&column!==group.keep;columnHeaders[column].hidden=hidden;
        for(const row of payrollTable.tBodies[0].rows)row.cells[column].hidden=hidden;
      }
    }
    payrollTable.classList.toggle('payroll-hide-employee-number',!expandedPayrollGroups.has('employee'));
  };
  for(const [index,group] of groups.entries()){
    const heading=groupHeaders[index];
    if(heading.querySelector('[data-payroll-group]'))continue;
    const title=heading.textContent;heading.replaceChildren();
    const button=document.createElement('button');button.type='button';button.className='payroll-group-toggle';button.dataset.payrollGroup=group.key;
    button.append(document.createTextNode(title));
    if(heading.hasAttribute('data-payroll-review-group')){
      button.insertAdjacentHTML('beforeend',payrollReviewDot);
      button.setAttribute('aria-label',title+' · '+payrollReviewLabel(L));
    }
    const expander=document.createElement('span');expander.className='payroll-group-expander';expander.setAttribute('aria-hidden','true');button.append(expander);
    button.onclick=()=>{expandedPayrollGroups.has(group.key)?expandedPayrollGroups.delete(group.key):expandedPayrollGroups.add(group.key);updateColumns();};heading.append(button);
  }
  updateColumns();
 }
 const personDialog=main.querySelector('#payroll-person-dialog');
 const closePerson=()=>{selectedEmployee=null;personDialog?.close();};
 if(personDialog){personDialog.querySelector('[data-close-payroll-person]').onclick=closePerson;personDialog.addEventListener('cancel',closePerson);personDialog.showModal();}
 const perform=async(control,action)=>{const finish=beginSaveControl(control);if(!finish)return;try{await action();}catch(error){say(error.message,true);}finally{finish();}};
 const action=body=>save('payroll',{month,expectedVersion:run?.version??0,...body});
 const openDialog=(title,content,submit,{sliding=false}={})=>{
  const dialog=main.querySelector('#payroll-dialog');
  dialog.setAttribute('aria-labelledby','payroll-dialog-title');
  dialog.innerHTML='<header><h2 id="payroll-dialog-title">'+esc(title)+'</h2><button type="button" class="button secondary compact" data-close-payroll-dialog aria-label="'+L('إغلاق','Close')+'">×</button></header><form>'+content+'</form>';
  dialog.classList.remove('side-drawer','side-drawer-closing');
  const close = sliding ? bindSideDrawer(dialog, () => dialog.replaceWith(dialog.cloneNode(false))) : () => dialog.close();
  for (const button of dialog.querySelectorAll('[data-close-payroll-dialog],[data-cancel-adjustment]')) button.onclick=close;
  dialog.querySelector('form').onsubmit=event=>{event.preventDefault();if(submit)void perform(event.submitter,()=>submit(new FormData(event.target),event.target));};
  dialog.showModal();return dialog;
 };
 const receivedButton=main.querySelector('#payroll-received');
 if(receivedButton)receivedButton.onclick=()=>{
  const branches=state.locations;
  const preferred=payrollBranch(state)||branches[0].id;
  const branchMarkup=branches.length===1?'<input type="hidden" name="branch" value="'+esc(preferred)+'">':
   '<label>'+L('الفرع','Branch')+'<select name="branch">'+branches.map(branch=>'<option value="'+esc(branch.id)+'">'+esc(branch.name)+'</option>').join('')+'</select></label>';
  const dialog=openDialog(L('مبلغ الدعم المستلم','Received support'),
   branchMarkup+'<label>'+L('المبلغ المستلم (ر.س)','Received amount (SAR)')+'<input type="number" name="amount" required min="0" max="100000000" step="0.01"></label><button class="button primary">'+L('حفظ','Save')+'</button>',
   async values=>{await action({operation:'employment-support-receipt',branchId:values.get('branch'),amount:Number(values.get('amount'))});dialog.close();});
  const form=dialog.querySelector('form');
  const branchField=form.elements.branch;
  branchField.value=preferred;
  const loadAmount=()=>{form.elements.amount.value=run?.employmentSupport?.[branchField.value]?.received??'';};
  branchField.onchange=loadAmount;
  loadAmount();
 };
 const supportButton=main.querySelector('#payroll-support');
 if(supportButton)supportButton.onclick=()=>{
  const branches=state.locations ?? [];
  const dialog=openDialog(L('فاتورة دعم التوظيف','Employment support invoice'),
    '<label>'+L('الفرع','Branch')+'<select name="branch" required>'+branches.map(branch=>'<option value="'+esc(branch.id)+'" '+(branch.id===payrollBranch(state)?'selected':'')+'>'+esc(branch.name)+'</option>').join('')+
    '</select></label><p class="hint">'+L('أدخل مبلغ الدعم لكل اسم ورد في فاتورة الشهر واترك باقي الخانات فارغة. يحل الحفظ محل الفاتورة المسجلة لهذا الفرع والشهر.','Enter amounts for the names on the monthly invoice. Saving replaces this branch’s invoice for the month.')+'</p><div data-support-rows></div><button type="submit" class="button primary">'+L('حفظ الفاتورة','Save invoice')+'</button>',
    async (values,form)=>{
     const rows=[...form.querySelectorAll('[data-support-staff]')].filter(input=>input.value!=='').map(input=>({staffId:input.dataset.supportStaff,amount:input.valueAsNumber}));
     const dates=[...form.querySelectorAll('[data-support-dates]')].filter(row=>row.dataset.changed==='true').map(row=>({
      staffId:row.dataset.supportDates,start:row.querySelector('[data-support-start]').value,end:row.querySelector('[data-support-end]').value,
     }));
     await action({operation:'employment-support',branchId:values.get('branch'),rows,dates});
     dialog.close();
    });
  const branchField=dialog.querySelector('select');
  const draw=()=>{
   const amounts=new Map(supportRows(run,branchField.value).map(row=>[row.staffId,row.amount]));
   dialog.querySelector('[data-support-rows]').innerHTML=state.staff.filter(person=>person.nationality==='SA'&&person.branchId===branchField.value).map(person=>
    '<fieldset class="payroll-support-entry" data-support-dates="'+esc(person.id)+'"><legend>'+esc((ar?person.nameAr:person.nameEn)||person.name)+'</legend><label>'+L('المبلغ','Amount')+'<input type="number" min="0.01" max="1000000" step="0.01" data-support-staff="'+esc(person.id)+'" value="'+(amounts.get(person.id)??'')+'"></label>'+
    '<label>'+L('بداية الدعم','Support start')+'<input type="date" data-support-start value="'+esc(person.employmentSupport?.manual?.start??'')+'"></label>'+
    '<label>'+L('نهاية الدعم','Support end')+'<input type="date" data-support-end value="'+esc(person.employmentSupport?.manual?.end??'')+'"></label></fieldset>').join('');
   dialog.querySelector('[data-support-rows]').onchange=event=>{
    if(event.target.matches('[data-support-start],[data-support-end]'))event.target.closest('[data-support-dates]').dataset.changed='true';
   };
  };
  branchField.onchange=draw;
  draw();
 };
 const payment=id=>{
  const entry=entries.find(item=>item.staffId===id), values=entry.payment??{};
  openDialog(L('بيانات الدفع','Payment details'),'<p class="hint">'+L('رمز البنك هو رمز بنك الموظف، مثل NCBK أو RJHI.','Use the employee bank code, such as NCBK or RJHI.')+'</p>'+[['account',L('رقم الحساب / IBAN','Account / IBAN')],['identity',L('رقم الهوية أو الإقامة','ID / Iqama')],['bankCode',L('رمز البنك','Bank code')],['address',L('عنوان الموظف','Employee address')]].map(([key,label])=>'<label>'+label+'<input dir="ltr" name="'+key+'" maxlength="120" value="'+esc(values[key]??'')+'"'+'></label>').join('')+'<button class="button primary">'+L('حفظ','Save')+'</button>',async fields=>action({operation:'payment',staffId:id,...Object.fromEntries(fields)}));
 };
 const insurance=id=>{
  const entry=entries.find(item=>item.staffId===id);const total=payrollTotals(entry),rates=gosiRates(entry.insuranceScheme,month,entry.insuranceSaned!==false);
  openDialog(L('تفاصيل خصم التأمينات الاجتماعية GOSI','Social insurance deduction details'),'<section class="card"><h3>'+L('قيمة الخصم','Deduction amount')+'</h3><strong class="payroll-net payroll-negative">'+(entry.insuranceNeedsSetup?L('استكمال بيانات التأمينات','Complete GOSI settings'):number(total.insurance))+' '+L('ر.س','SAR')+'</strong></section><dl class="payroll-details">'+[...(entry.insuranceScheme&&entry.insuranceScheme!=='manual'?[[L('المعاشات (%)','Pension (%)'),rates.pension],[L('ساند (%)','SANED (%)'),rates.saned]]:[]),[L('عدد الأيام','Days'),entry.insuranceDays],[L('راتب الاشتراك','Contribution base'),number(entry.insuranceBase)],[L('نسبة مساهمة الموظف','Employee contribution rate'),entry.insuranceRate+'%']].map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl><p class="hint">'+L('القيمة = راتب الاشتراك × النسبة ÷ 100 × الأيام ÷ 30. حدّد النسبة المناسبة لهذا الموظف.','Amount = contribution base × rate ÷ 100 × days ÷ 30. Set the applicable employee rate.')+'</p>'+(!locked?'<button type="button" class="button primary" data-insurance-edit>'+L('تعديل بيانات الشهر','Edit monthly settings')+'</button>':''));
  main.querySelector('[data-insurance-edit]')?.addEventListener('click',()=>salary(id));
 };
 const salary=id=>{
  const entry=entries.find(item=>item.staffId===id);
  openDialog(L('بيانات الراتب لهذا الشهر','Salary settings for this month'),'<p class="hint">'+L('هذه التعديلات تخص المسير الحالي ولا تغير بيانات الموظف الأصلية.','Changes apply to this payroll only, without changing the employee profile.')+'</p><div class="fields"><label>'+L('تصنيف التأمينات','GOSI scheme')+'<select name="insuranceScheme">'+[['manual',L('يدوي','Manual')],['old',L('النظام القديم','Old scheme')],['new',L('النظام الجديد','New scheme')],['none',L('غير خاضع','Not subject')]].map(([value,label])=>'<option value="'+value+'"'+((entry.insuranceScheme||'manual')===value?' selected':'')+'>'+label+'</option>').join('')+'</select></label><label>'+L('الخضوع لساند','Subject to SANED')+'<select name="insuranceSaned"><option value="yes"'+(entry.insuranceSaned!==false?' selected':'')+'>'+L('نعم','Yes')+'</option><option value="no"'+(entry.insuranceSaned===false?' selected':'')+'>'+L('لا','No')+'</option></select></label></div><p class="hint">'+L('يُستخدم تاريخ البداية كتاريخ أول اشتراك حسب البيانات المعتمدة. يمكنك تصحيح التصنيف من سجل التأمينات؛ وتُحسب النسبة حسب شهر المسير.','The confirmed joining date is used as first GOSI enrollment. Correct the scheme from the GOSI record when needed; rates follow the payroll month.')+'</p><div class="fields">'+[['base',L('الراتب الأساسي','Basic salary')],['housing',L('بدل سكن','Housing allowance')],['other',L('بدلات أخرى','Other allowances')],['insuranceBase',L('راتب الاشتراك في التأمينات','Insurance contribution base')],['insuranceRate',L('نسبة مساهمة الموظف (%)','Employee contribution (%)')],['insuranceDays',L('عدد أيام التأمينات','Insurance days')]].map(([key,label])=>'<label>'+label+'<input name="'+key+'" type="number" min="0" max="'+(key==='insuranceDays'?30:key==='insuranceRate'?100:100000000)+'" step="'+(key==='insuranceDays'?'1':'0.01')+'" required value="'+entry[key]+'"'+(locked?' disabled':'')+'></label>').join('')+'</div>'+(!locked?'<button class="button primary">'+L('حفظ','Save')+'</button>':''),async fields=>{await action({operation:'salary',staffId:id,...Object.fromEntries([...fields].map(([key,value])=>[key,key==='insuranceScheme'?value:key==='insuranceSaned'?value==='yes':Number(value)]))});});

  const scheme=main.querySelector('[name="insuranceScheme"]'),saned=main.querySelector('[name="insuranceSaned"]'),rate=main.querySelector('[name="insuranceRate"]');
  const updateRate=()=>{if(!scheme||!rate)return;rate.readOnly=scheme.value!=='manual';if(rate.readOnly)rate.value=gosiRates(scheme.value,monthFromRoute(),saned.value==='yes').total;};
  scheme?.addEventListener('change',updateRate);saned?.addEventListener('change',updateRate);updateRate();
 };
 const adjustment=(id,categoryKey,item)=>{
  const category=payrollCategories.find(item=>item[0]===categoryKey);
  const attendanceDateField = categoryKey === 'absence' ? '<div class="payroll-absence-dates"><label>'+L('الغياب من','Absence from')+
    '<input name="attendanceDate" type="date" max="'+esc(state.today)+'" value="'+esc(item?.attendanceDate??'')+'"'+
    (!item || item.attendanceDate ? ' required' : '')+'></label><label>'+L('إلى (اختياري)','To (optional)')+
    '<input name="attendanceEndDate" type="date" max="'+esc(state.today)+'" value="'+esc(item?.attendanceEndDate??'')+'"></label></div>' : '';
  const dialog=openDialog((item ? L('تعديل الخصم','Edit adjustment') : L(category[1]==='addition'?'إضافة مبلغ':'إضافة خصم',category[1]==='addition'?'Add amount':'Add deduction')),'<p>'+esc(labelFor(category,language))+'</p>'+attendanceDateField+'<label>'+L('المبلغ (ر.س)','Amount (SAR)')+'<input name="amount" type="number" min="0.01" max="100000000" step="0.01" value="'+esc(item?.amount??'')+'" required></label><label>'+L('الوصف','Description')+'<textarea name="description" maxlength="1000" required>'+esc(item?.description??'')+'</textarea></label><label class="payroll-upload">'+L('اختر ملفًا للتحميل أو اسحبه وأفلته هنا','Choose a file or drag and drop it here')+'<input name="attachment" type="file" accept=".pdf,.png,.jpg,.jpeg"><small>PDF / PNG / JPG · '+L('حتى ٢ ميجابايت','Up to 2 MB')+'</small></label><div class="actions"><button class="button primary">'+(item ? L('حفظ','Save') : L('إضافة','Add'))+'</button><button type="button" class="button secondary" data-cancel-adjustment>'+L('إلغاء','Cancel')+'</button></div>',async(fields,form)=>{
   if(fields.get('attendanceEndDate')&&(!fields.get('attendanceDate')||fields.get('attendanceEndDate')<fields.get('attendanceDate')))throw Error(L('أدخل تاريخ البداية واجعل تاريخ النهاية في نفس اليوم أو بعده.','Enter a start date and choose an end date on or after it.'));
   const file=fields.get('attachment');let attachment;
   if(file?.size){if(file.size>2*1024*1024||!['application/pdf','image/png','image/jpeg'].includes(file.type))throw Error(L('اختر ملف PDF أو PNG أو JPG حتى ٢ ميجابايت.','Choose a PDF, PNG or JPG up to 2 MB.'));
    const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});attachment={name:file.name,mime:file.type,data};}
   await action({operation:'adjustment',staffId:id,category:categoryKey,amount:Number(fields.get('amount')),description:fields.get('description'),...(item?{adjustmentId:item.id}:{}),...(fields.get('attendanceDate')?{attendanceDate:fields.get('attendanceDate'),attendanceEndDate:fields.get('attendanceEndDate')??''}:{}),...(attachment?{attachment}:{})});
  },{sliding:category[1]==='deduction'});
  const zone=dialog.querySelector('.payroll-upload');zone.ondragover=event=>event.preventDefault();zone.ondrop=event=>{event.preventDefault();if(event.dataTransfer.files.length)zone.querySelector('input').files=event.dataTransfer.files;};
 };
 const deductionDetails=(id,key)=>{
  const entry=entries.find(person=>person.staffId===id);
  const items=(entry.adjustments??[]).filter(item=>item.category===key&&!item.removedAt);
  if(!items.length){adjustment(id,key);return;}
  const details=openDialog(L('تفاصيل الخصومات','Deduction details'), '<p>'+esc(entry.nameEn||'—')+'</p>'+
    items.map((item,index)=>{
      const change=payrollAdjustmentChange(item);
      return '<section class="payroll-adjustment-item"><strong class="payroll-review-heading"><span><bdi>'+number(item.amount)+'</bdi> '+L('ر.س','SAR')+
      '</span>'+(change?payrollReviewDot:'')+'</strong>'+payrollReviewNote(change,L,esc)+'<p>'+esc(item.description)+'</p>'+
      (item.attendanceDate?'<p class="hint"><bdi>'+esc(item.attendanceDate)+(item.attendanceEndDate?' – '+esc(item.attendanceEndDate):'')+'</bdi></p>':'')+
      (!change&&item.createdAt?'<p class="hint"><bdi>'+esc(item.createdAt.slice(0,10))+'</bdi></p>':'')+
      (!locked&&!item.system?'<button type="button" class="button secondary compact" data-edit-deduction="'+index+'">'+L('تعديل','Edit')+
      '</button><button type="button" class="button secondary compact" data-remove-deduction="'+index+'">'+L('حذف','Remove')+'</button>':'')+'</section>';
    }).join('')+
    (!locked?'<button type="button" class="button primary" data-add-deduction>'+L('إضافة خصم','Add deduction')+'</button>':''),null,{sliding:true});
  const replace=callback=>{details.close();details.replaceWith(details.cloneNode(false));callback();};
  for(const button of details.querySelectorAll('[data-edit-deduction]')) button.onclick=()=>replace(()=>adjustment(id,key,items[button.dataset.editDeduction]));
  for(const button of details.querySelectorAll('[data-remove-deduction]')) button.onclick=()=>perform(button,()=>action({operation:'remove-adjustment',staffId:id,adjustmentId:items[button.dataset.removeDeduction].id}));
  details.querySelector('[data-add-deduction]')?.addEventListener('click',()=>replace(()=>adjustment(id,key)));
 };
 for(const row of main.querySelectorAll('[data-payroll-month-status]')) {
  row.onclick=event=>{if(!event.target.closest('button,a,input,select'))row.querySelector('[data-open-payroll]').click();};
  row.onkeydown=event=>{if(event.target===row && ['Enter',' '].includes(event.key)){event.preventDefault();row.querySelector('[data-open-payroll]').click();}};
 }
 const statusFilter=main.querySelector('#payroll-month-status');
 if(statusFilter)statusFilter.onchange=()=>{
  const monthStatusFilter = statusFilter.value;
  writePageFilter('payroll-month-status', monthStatusFilter);
  const rows=[...main.querySelectorAll('[data-payroll-month-status]')];
  for(const row of rows)row.hidden=monthStatusFilter!=='all'&&row.dataset.payrollMonthStatus!==monthStatusFilter;
  main.querySelector('#payroll-month-filter-empty').hidden=rows.some(row=>!row.hidden);
 };
 for(const button of main.querySelectorAll('[data-open-payroll]'))button.onclick=()=>perform(button,async()=>{const origin=payrollPage();if(!state.payrollRuns?.some(run=>run.month===button.dataset.openPayroll))await save('payroll',{operation:'prepare',month:button.dataset.openPayroll});if(payrollPage()===origin){selectedEmployee=null;location.hash='payroll/'+button.dataset.openPayroll;}});
 for(const button of main.querySelectorAll('[data-payroll-person]'))button.onclick=()=>{
   selectedEmployee=button.dataset.payrollPerson;
   main.querySelector('#payroll-person-dialog')?.remove();
   main.insertAdjacentHTML('beforeend',drawer(entries.find(entry=>entry.staffId===selectedEmployee),locked,language,esc,state));
   mountPayroll(options);
   const target=button.dataset.payrollAdjustments;
   if(target){
     const adjustmentList=main.querySelector('[data-payroll-adjustment-list]');
     const matches=[...adjustmentList.querySelectorAll('[data-payroll-review-category]')].filter(row=>
       row.dataset.payrollReviewCategory===target||row.dataset.payrollReviewKind===target);
     (matches.find(row=>row.hasAttribute('data-payroll-changed'))??matches[0]??adjustmentList).scrollIntoView({block:'nearest'});
   }
 };
 for(const select of main.querySelectorAll('[data-adjustment-category]'))select.onchange=()=>{if(select.value)adjustment(select.dataset.adjustmentCategory,select.value);};
 for(const button of main.querySelectorAll('[data-payroll-payment]'))button.onclick=()=>payment(button.dataset.payrollPayment);
 for(const button of main.querySelectorAll('[data-payroll-salary]'))button.onclick=()=>salary(button.dataset.payrollSalary);
 for(const button of main.querySelectorAll('[data-payroll-insurance]'))button.onclick=()=>insurance(button.dataset.payrollInsurance);
 for(const button of main.querySelectorAll('[data-payroll-adjust]'))button.onclick=()=>{const key=button.dataset.payrollAdjust;if(payrollCategories.find(item=>item[0]===key)?.[1]==='deduction')deductionDetails(button.dataset.staff,key);else adjustment(button.dataset.staff,key);};
 for(const button of main.querySelectorAll('[data-remove-payroll-adjustment]'))button.onclick=()=>perform(button,()=>action({operation:'remove-adjustment',staffId:button.dataset.staff,adjustmentId:button.dataset.removePayrollAdjustment}));
 for(const button of main.querySelectorAll('[data-edit-payroll-adjustment]'))button.onclick=()=>{
  const id=button.dataset.staff;
  const item=entries.find(entry=>entry.staffId===id)?.adjustments.find(entry=>entry.id===button.dataset.editPayrollAdjustment&&!entry.removedAt&&!entry.system);
  if(item)adjustment(id,item.category,item);
 };
 const search=main.querySelector('#payroll-search');
 if(search){
  search.value=readPageFilter(payrollPreference('search'),'');
  const rows=[...main.querySelectorAll('[data-payroll-row]')];
  const count=main.querySelector('#payroll-result-count');
  const empty=main.querySelector('#payroll-search-empty');
  const format=new Intl.NumberFormat(language);
  search.oninput=()=>{
    const text=normalizeSearch(search.value);
    let visible=0;
    for(const row of rows){
      row.hidden=!normalizeSearch(row.dataset.payrollRow).includes(text);
      if(!row.hidden)visible++;
    }
    count.textContent=format.format(visible)+' '+L('موظف','employees');
    if(empty)empty.hidden=visible>0;
    writePageFilter(payrollPreference('search'),search.value);
  };
  search.oninput();
 }
 main.querySelector('#approve-payroll')?.addEventListener('click',event=>{if(confirm(L('اعتماد المسير وإيقاف التعديل عليه؟ راجع جميع الرواتب والإضافات والخصومات أولًا.','Approve and lock this payroll? Review all salaries and adjustments first.')))void perform(event.currentTarget,async()=>{const origin=payrollPage();await action({operation:'approve',resolvedAbsenceIds:resolvedPayrollAbsenceIds(payrollEntries(state,month))});if(payrollPage()===origin){selectedEmployee=null;location.hash='payroll/'+nextPayrollMonth(month);}});});
 for(const button of main.querySelectorAll('[data-payroll-export]'))button.onclick=()=>{
  const bankTemplate=button.dataset.payrollExport==='bank';
  if(bankTemplate){
    const bankEntries=entries;
    if(!bankEntries.length){say(L('لا يوجد موظفون مؤهلون للتصدير البنكي بعد استثناء تمهير.','No employees are eligible for bank export after excluding Tamheer.'),true);return;}
  }
  const body={month,operation:'export',format:bankTemplate?'xlsx':button.dataset.payrollExport,
    bankTemplate,bankId:button.dataset.payrollBank,language,branchId:payrollBranch(state)||undefined};
  button.closest('details').open=false;
  void runReportJob({key:[companyPrefix,'payroll',month,body.format,body.bankId,body.branchId].join(':'),language,
    load:async ({clientExportId,signal})=>{
      const result=await save('payroll',{...body,clientExportId},{refreshView:false,signal});
      return result.issuedReport;
    },onDownload:()=>say(L('بدأ التحميل وحُفظت نسخة في سجل التقارير الصادرة.','Download started; a copy was saved in issued reports.'))});
 };
}
