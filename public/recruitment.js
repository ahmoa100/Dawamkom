import { applicationComparison, applicationFormCards, applicationResponses, openApplicationEditor } from './recruitment-application-builder.js';
import {beginSaveControl, saveInBackground} from './background-save.js';
import { applicationShortPath } from './recruitment-application-page.js';
import {sendWithRetry, showSaveFailure} from './optimistic-save.js';
import {contactChannelIcon as stageChannelIcon} from './ux.js';
import {xlsxRows, delimitedRows} from './employee-import.js';
import { dateText, notificationDateText } from './date-format.js';
import { downloadReport } from './report-files.js';
import { nationalityCodes } from './staff-options.js';
import { maxSuggestionHeaders, suggestionHeader } from './recruitment-import-headers.js';
import { formatRecruitmentPhone, recruitmentPhoneKey as phoneKey, recruitmentContactPhones, recruitmentContactPhoneKeys, recruitmentPhoneList, recruitmentPhoneListLimit } from './recruitment-phone.js';
import {isFinalDecisionStage, matchesRecruitmentContact as matchesQuery, nominationExclusionReasons, nominationHireOptions, recruitmentEnglishName, recruitmentLookup as lookup, visitResponseDay, visitResponseDurationDays, visitResponseReminderDays} from './recruitment-contacts.js';
import { isMobileDevice } from './device-interface.js';

const candidateLabels = {
  name:'الاسم',nameEn:'الاسم بالإنجليزية',phone:'الجوال',phone2:'الجوال ٢',email:'البريد الإلكتروني',city:'المدينة',nationality:'الجنسية',age:'العمر',
  gender:'الجنس',maritalStatus:'الحالة الاجتماعية',drives:'هل يقود سيارة؟',children:'عدد الأطفال',
  experience:'سنوات الخبرة في المجال',employed:'هل هو على رأس العمل؟',mixedWork:'هل يستطيع العمل في مكان مختلط؟',
  specialty:'التخصص الجامعي',language:'مستوى اللغة الإنجليزية',availability:'التفرغ',accommodation:'هل لدى المتقدم إعاقة أو يحتاج إلى تهيئة؟',
};
const aliases = {
  name:['اسم الباحث عن العمل','اسم المتقدم على التدريب','الإسم الثلاثي','اسم المتقدم','name'],
  nameEn:['الاسم بالإنجليزية','الاسم بالانجليزي','English name','Name in English'],
  phone:['رقم التواصل','رقم الجوال','رقم للتواصل مبتدئا ب 05','mobile','phone'],
  phone2:['الجوال 2','رقم الجوال الثاني','جوال بديل','phone 2','alternate phone'],
  city:['مدينة الباحث عن العمل','هل تسكن/ين مدينة تبوك','city'],
  specialty:['اسم التخصص','التخصص العام','ماهو تخصصك الجامعي'],
  experience:['سنوات الخبرة','كم عدد سنين الخبرة في مجالك؟'],
  drives:['هل تقود/ين سيارة'],children:['كم عدد الأطفال؟'],
  employed:['على رأس عمل','هل انت على رأس العمل حاليا'],
  mixedWork:['هل تستطيع/ين العمل في مكان مختلط'],
  language:['اللغات','مستوى اللغة الإنجليزية "1 للمستوى المنخفض, 5 للمستوى المتقدم"'],
  accommodation:['حالة الإعاقة','هل المتقدم من ذوي الإحتياجات الخاصة؟'],
};
const importTemplateHeaders = {
  jadarat: ['اسم الباحث عن العمل','رقم التواصل','رقم طلب التقديم'],
  tamheer: ['اسم المتقدم على التدريب','رقم الجوال','رقم الفرصة التدريبية'],
};
const normalizeHeader = value => lookup(value).replace(/[\u064b-\u065f\u0640]/g,'').replace(/[ة]/g,'ه').replace(/[^\p{L}\p{N}]/gu,'');
const decimalDigits=value=>String(value??'').replace(/[٠-٩۰-۹]/g,digit=>String(digit.charCodeAt(0)%16));
const contactGender=value=>({انثى:'أنثى',ذكر:'ذكر',female:'أنثى',male:'ذكر'})[normalizeHeader(value)]??'';
const contactMaritalStatus=value=>{
  const status=normalizeHeader(value);
  if(['single','اعزب','عزباء','عازب','عازبه','عازبة','اعزبعزباء'].includes(status))return 'single';
  if(['married','متزوج','متزوجه','متزوجمتزوجه'].includes(status))return 'married';
  return '';
};

function pastedRecruitmentContact(text) {
  const firstLine=text.trimStart().split(/\r?\n/,1)[0];
  const rows=(firstLine.startsWith('|')
    ? text.trim().split(/\r?\n/).map(line=>line.trim().replace(/^\||\|$/g,'').split('|').map(cell=>cell.trim()))
    : delimitedRows(text))
    .filter(row=>row.some(Boolean)&&!row.every(cell=>!cell||/^:?-+:?$/.test(cell)));
  if(!rows.length)throw Error('الصق بيانات جهة اتصال واحدة.');
  const byHeader=Object.fromEntries(Object.entries(candidateLabels).map(([key,label])=>[
    key,rows[0].findIndex(header=>[key,label,...(aliases[key]??[])].some(alias=>normalizeHeader(alias)===normalizeHeader(header))),
  ]));
  if(Object.values(byHeader).filter(index=>index>=0).length>=2){
    if(rows.length!==2)throw Error('الصق صف العناوين وصف بيانات شخص واحد.');
    return Object.fromEntries(Object.entries(byHeader).filter(([,index])=>index>=0).map(([key,index])=>[key,rows[1][index]??'']));
  }
  if(rows.length!==1)throw Error('الصق صفًا واحدًا لشخص واحد، أو أضف صف العناوين.');
  const row=rows[0];
  const start=/^\d{1,4}[/-]\d{1,2}[/-]\d{1,4}(?:\s|$)/.test(decimalDigits(row[0]))?1:0;
  const age=decimalDigits(row[start+1]);
  const gender=contactGender(row[start+2]);
  const values={};
  if(row[start]&&/^\d{2}$/.test(age)&&gender)Object.assign(values,{name:row[start],age,gender});
  const phones=new Set(row.filter(cell=>/^[+\d٠-٩۰-۹()\s-]+$/.test(cell))
    .map(phoneKey).filter(key=>/^9665\d{8}$/.test(key)));
  if (phones.size===1 || phones.size===2) [values.phone,values.phone2]=phones;
  const emails=new Set(row.filter(cell=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cell)));
  if(emails.size===1)values.email=[...emails][0];
  const marital=new Set(row.map(contactMaritalStatus).filter(Boolean));
  if(marital.size===1)values.maritalStatus=[...marital][0];
  const specialties=row.map(cell=>cell.match(/^حاصل(?:ة)?\s+على\s+(?:درجة\s+)?(?:ال)?(?:بكالوريوس|ماجستير|دكتوراه)\s+في\s+([^،.!؟]+)[.!؟]?$/u)?.[1]).filter(Boolean);
  if(specialties.length===1)values.specialty=specialties[0].trim();
  return values;
}

function bindPastedRecruitmentContact(dialog,numbers) {
  const field=dialog.querySelector('[data-contact-paste]');
  const status=dialog.querySelector('[data-contact-paste-status]');
  const controls=field.closest('form').elements;
  dialog.querySelector('[data-fill-contact]').onclick=()=>{
    try {
      const data=pastedRecruitmentContact(field.value);
      const normalize={phone:phoneKey,phone2:phoneKey,age:decimalDigits,gender:contactGender,maritalStatus:contactMaritalStatus,
        children:decimalDigits,experience:decimalDigits};
      let filled=0;
      for(const key of Object.keys(candidateLabels)){
        const input=controls.namedItem(key);
        if(!input||input.value.trim()||!data[key])continue;
        const value=normalize[key]?.(data[key])??data[key].trim();
        if(!value||value.length>(['phone','phone2'].includes(key)?40:200))continue;
        if(input instanceof HTMLSelectElement&&!Array.from(input.options).some(option=>option.value===value))continue;
        input.value=value;
        input.dispatchEvent(new Event('input',{bubbles:true}));
        input.dispatchEvent(new Event('change',{bubbles:true}));
        filled++;
      }
      status.textContent=filled?'تمت تعبئة '+numbers.format(filled)+' من الحقول الفارغة. راجع البيانات قبل الحفظ.':
        'لم تُعبّأ خانات. الصق صف بيانات بعناوين واضحة أو أكمل الخانات يدويًا.';
      if(filled){
        field.value='';
        const panel=field.closest('details');
        panel.open=false;
        panel.querySelector('summary').focus({preventScroll:true});
        dialog.scrollTop=0;
      }
    }catch(error){status.textContent=error.message;}
  };
}
const stageNames = { hr: 'مقابلة الموارد البشرية', language: 'اختبار اللغة', manager: 'مقابلة المدير العام', decision: 'مراجعة القرار' };
const intakeStatuses = {contact:'تواصل أولي',form:'النموذج مكتمل',pool:'بنك المرشحين'};
const scoreLabels = {english:'اللغة الإنجليزية',teaching:'التدريس التجريبي',communication:'التواصل داخل الفصل'};
const stageChannels = {whatsapp:'واتساب',email:'إيميل'};
const stageMessageTokens = {name:'{{الاسم}}',date:'{{التاريخ}}',time:'{{الوقت}}'};
const appointmentTimeZone='Asia/Riyadh';
const appointmentDateFormat=new Intl.DateTimeFormat('ar-SA-u-ca-gregory',{
  timeZone:appointmentTimeZone,weekday:'long',day:'numeric',month:'long',year:'numeric',
});
const appointmentTimeFormat=new Intl.DateTimeFormat('ar-SA',{
  timeZone:appointmentTimeZone,hour:'numeric',minute:'2-digit',
});
const englishAppointmentDate=new Intl.DateTimeFormat('en-GB',{
  timeZone:appointmentTimeZone,weekday:'long',day:'numeric',month:'long',year:'numeric',
});
const englishAppointmentTime=new Intl.DateTimeFormat('en-GB',{
  timeZone:appointmentTimeZone,hour:'numeric',minute:'2-digit',hour12:true,
});
function visitAppointmentLabels({date,time},language='ar') {
  const instant=new Date(date+'T'+time+':00+03:00');
  return language==='en'
    ? {date:englishAppointmentDate.format(instant),time:englishAppointmentTime.format(instant)}
    : {date:appointmentDateFormat.format(instant),time:appointmentTimeFormat.format(instant)};
}
function includeVisitAppointment(draft,appointment,language='ar') {
  const {date,time}=visitAppointmentLabels(appointment,language);
  const hasDate=draft.includes(stageMessageTokens.date), hasTime=draft.includes(stageMessageTokens.time);
  const message=draft.replaceAll(stageMessageTokens.date,date).replaceAll(stageMessageTokens.time,time).trim();
  if (hasDate && hasTime) return message;
  const missing=language==='en'
    ? (hasDate?'Visit time · '+time:hasTime?'Visit date · '+date:'Your appointment is on '+date+' at '+time+' Saudi time.')
    : (hasDate?'وقت الزيارة · '+time:hasTime?'تاريخ الزيارة · '+date:'موعد الزيارة يوم '+date+'، الساعة '+time+' بتوقيت السعودية.');
  return [message,missing].filter(Boolean).join('\n\n');
}
function visitAppointmentSummary(appointment,edit=false) {
  if (!appointment && !edit) return '';
  const labels=appointment && visitAppointmentLabels(appointment);
  return '<div class="recruitment-visit-appointment"><div><small>موعد الزيارة</small>'+
    (labels?'<strong>'+esc(labels.date+' · '+labels.time)+'</strong>':'')+'</div>'+
    (edit?'<button class="button secondary compact" type="button" data-recruit="board-appointment">'+
      (labels?'تعديل':'تحديد موعد')+'</button>':'')+'</div>';
}
function visitAppointmentFields(appointment,required=false) {
  return '<div class="stage-message-visit" data-stage-message-visit><label>تاريخ الزيارة<input type="date" name="visitDate" value="'+
    esc(appointment?.date??'')+'"'+(required?' required':'')+'></label><label>وقت الزيارة<input type="time" name="visitTime" value="'+
    esc(appointment?.time??'')+'"'+(required?' required':'')+'></label></div>';
}
const englishLevelScale = 'levels-20';
const formerEnglishLevels = {1:'A1',2:'A2',3:'B1',4:'B2',5:'C1',6:'C2'};
const scoreChoices = {english:Object.fromEntries(Array.from({length:20},(_,index)=>[index+1,String(index+1)])),
  teaching:{1:'1 / 5',2:'2 / 5',3:'3 / 5',4:'4 / 5',5:'5 / 5'},
  communication:{1:'1 / 5',2:'2 / 5',3:'3 / 5',4:'4 / 5',5:'5 / 5'}};
const englishScoreLabel = (value,scale) => scale===englishLevelScale
  ? 'المستوى '+value+' من 20' : (formerEnglishLevels[value]??'—')+' (المقياس السابق)';
const scoreText = (category,value,scale) => scoreLabels[category]+': '+
  (category==='english'?englishScoreLabel(value,scale):scoreChoices[category]?.[value]);
const englishPending = 'لم يُسجّل مستوى اللغة بعد الاختبار';
const englishMarker = item => item.englishAssessment ? '' :
  ' <span class="recruitment-language-pending" aria-hidden="true" title="'+englishPending+'">!</span>';
const englishDescription = item => item.englishAssessment ? '' : ' aria-description="'+englishPending+'"';
const rejectionTemplate='عزيزي/عزيزتي المتقدمة،\n\nتحية طيبة وبعد،\n\n'+
  'نشكركم على تقديم طلبكم للانضمام إلى فريقنا. لقد سررنا بالتعرف على مؤهلاتكم وخبراتكم، ونقدر اهتمامكم الكبير بالفرصة المتاحة.\n\n'+
  'بعد دراسة متأنية لجميع الطلبات، نود إبلاغكم بأنه قد تم اختيار مرشح آخر لشغل الوظيفة. ومع ذلك، نود أن نؤكد لكم أننا نحتفظ بسيرتكم الذاتية ضمن قاعدة بياناتنا، وسنقوم بالاتصال بكم في حال توفر شاغر مناسب في المستقبل القريب.\n\n'+
  'نتمنى لكم التوفيق والنجاح في مساعيكم المهنية.\n\nمع أطيب التحيات';
const rejectionLabel='بانتظار إرسال الاستبعاد';
const rejectionMarker='<span class="recruitment-language-pending recruitment-rejection-marker" aria-hidden="true" title="'+rejectionLabel+'">!</span>';
const outcomes = {active:'قيد الترشيح',excluded:'مستبعد من الترشيح',hired:'تم التوظيف',later:'مناسب لفرصة لاحقة'};
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const boardCandidateName = name => {
  const words = (name ?? '').trim().split(/\s+/u);
  return words.length > 2 ? words[0]+' '+words.at(-1) : words.join(' ');
};
const stageName = stage => stage?.label || stageNames[stage?.id] || stage?.id || '—';
const options = (values, selected) => Object.entries(values).map(([id,label]) => '<option value="'+esc(id)+'"'+(id===selected?' selected':'')+'>'+esc(label)+'</option>').join('');
const field = (name, label, required = false, type = 'text') => '<label>'+label+'<input name="'+name+'" type="'+type+'"'+(required?' required':'')+'></label>';
const namedChoices = labels => Object.fromEntries(labels.map(label=>[label,label]));
const emptyChoice = '<option value="">اختر</option>';
const countChoices = max => namedChoices([
  ...Array.from({length:max + 1},(_,number)=>String(number)),(max + 1)+' فأكثر',
]);
const yesNo = namedChoices(['نعم','لا']);
const maritalChoices = gender => ({
  single: gender==='أنثى'?'عزباء':gender==='ذكر'?'أعزب':'أعزب / عزباء',
  married: gender==='أنثى'?'متزوجة':gender==='ذكر'?'متزوج':'متزوج / متزوجة',
});
const candidateNationalities = () => {
  const names = new Intl.DisplayNames('ar',{type:'region'});
  return namedChoices(nationalityCodes.map(code=>names.of(code)).sort(new Intl.Collator('ar').compare));
};
const button = (name, action, primary = false) => '<button type="button" class="button '+(primary?'primary':'secondary')+'" data-recruit="'+action+'">'+name+'</button>';
const submit = name => '<button class="button primary" type="submit">'+name+'</button>';
let mode = 'landing', campaignId = '', query = '';
export function resetRecruitmentNavigation() {
  mode = 'landing';
  campaignId = '';
  query = '';
}
const selected = new Map();

export function recruitmentMarkup() {
  return '<h1 class="recruitment-page-title">التوظيف</h1><div id="recruitment-page" aria-live="polite"><p class="hint">جارٍ التحميل…</p></div>';
}

export async function mountRecruitment({companyPrefix, bindSideDrawer, openStaffDraft, refreshNotices}) {
  const host = document.querySelector('#recruitment-page');
  if (!host) return;
  const endpoint = companyPrefix+'/api/recruitment';
  const link=new URLSearchParams(location.hash.split('?')[1]);
  const requestedCampaign=link.get('campaign'), requestedCandidate=link.get('candidate');
  if(requestedCampaign){mode='campaigns';campaignId=requestedCampaign;}
  let data;
  let serverClockOffset=0;
  let city='', contactId='', cardTab='info', contactPage=0, contactSource='all';
  let applicationFormFeedback='';
  const readError='تعذّر تحميل البيانات. تحقق من الاتصال وحاول مجددًا.';
  const scopedEndpoint = (candidate = contactId) => endpoint+'?'+new URLSearchParams({view:'workspace',campaign:campaignId,contact:candidate});
  const readView = async (view,params={},signal) => {
    const response=await fetch(endpoint+'?'+new URLSearchParams({view,...params}),{
      cache:'no-store',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(8000)]):AbortSignal.timeout(8000),
    });
    if(!response.ok)throw Error(readError);
    return response.json();
  };
  const api = async (body, candidate = contactId || body?.candidateId || '') => {
    // Writes are retried quietly; each attempt gets its own time limit.
    const timeout = !body ? 8000 : body.operation==='import' ||
      ['bulk-contacts','finalize-nomination','confirm-rejection-notice','resolve-contact-duplicate'].includes(body.operation) ? 30000 :
      ['move-candidates','reset-evaluations','save-stage-appointment','record-visit-attendance'].includes(body.operation) ||
      body.stageStars!==undefined||body.stageCriterionStars!==undefined||body.evaluationStageId!==undefined ? 15000 : undefined;
    const response = body
      ? await sendWithRetry(scopedEndpoint(candidate), {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}, {timeout})
      : await fetch(scopedEndpoint(candidate), {cache:'no-store',signal:AbortSignal.timeout(timeout)});
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error || 'تعذر حفظ التغيير.'),{status:response.status});
    if(Number.isFinite(result.serverNow))serverClockOffset=result.serverNow-Date.now();
    return result;
  };
  try { data = await api(); } catch {
    if(host.isConnected){
      host.innerHTML='<p role="alert">'+readError+'</p>'+button('إعادة المحاولة','retry-recruitment');
      host.querySelector('button').onclick=()=>{
        host.innerHTML='<p class="hint">جارٍ التحميل…</p>';
        void mountRecruitment({companyPrefix,bindSideDrawer,openStaffDraft,refreshNotices});
      };
    }
    return;
  }
  if (!host.isConnected) return;
  let contactResults=[], contactTotal=0, confirmedContactPage=0, contactReadKey='', contactRead, contactLoading=false, contactError=false;
  let bulkPending=false, bulkFeedback=null, selectAllMatching=false;
  const contactSelection=new Set();
  const clearContactSelection=()=>{contactSelection.clear();selectAllMatching=false;};
  const contactSelected=id=>selectAllMatching!==contactSelection.has(id);
  const contactSelectionCount=()=>selectAllMatching?Math.max(0,contactTotal-contactSelection.size):contactSelection.size;
  let boardId='', boardQuery='', boardSource='all', suggestionsOpen=false;
  let suggestionResults=[], suggestionTotal=0, suggestionPage=0, suggestionKey='', suggestionError=false, suggestionLoading=false;
  let suggestionRead=0;
  let scopeRead=0;
  let campaignLoad;
  let savedStageReview='';
  let closeBoardPopover, closeMoveMenu;
  let selectingMove=false, movePending=false, moveFeedback, responseClock;
  const moveSelection=new Set();
  const clearMoveSelection=()=>{selectingMove=false;moveSelection.clear();};
  let boardFilters={};
  const stageScales=new Map();
  const boardFilterLabels={city:'المدينة',language:'مستوى اللغة الإنجليزية',availability:'التفرغ'};
  const pageSize=10;
  const sources = ()=>data.sources;
  const sourceOptions=()=>({all:'الكل',...sources()});
  const contactSources = item => sources()[item.source] ?? 'أخرى';
  const numbers = new Intl.NumberFormat('ar-SA');
  const resultCount = count => 'النتائج · '+numbers.format(count);
  const contactsByPhone = async () => {
    const {contacts}=await readView('directory');
    const index = new Map();
    for (const item of contacts) {
      for (const key of recruitmentContactPhoneKeys(item)) if (!index.has(key)) index.set(key,item);
    }
    return index;
  };
  const hasTamheerEligibility = source => source==='jadarat'||source==='tamheer';
  const eligibilityMarkup = '<div class="recruitment-eligibility" data-tamheer-control hidden>'+
    '<div><span>مؤهل لتمهير</span><button type="button" class="leave-switch" role="switch" aria-label="مؤهل لتمهير" aria-checked="false">'+
    '<span></span></button><strong data-eligibility-state>لا</strong></div><small class="hint" data-eligibility-destination role="status"></small></div>';
  const bindTamheerEligibility = (dialog, initialSource) => {
    const group=dialog.querySelector('[data-tamheer-control]');
    const toggle=group.querySelector('[role="switch"]');
    let eligible;
    const render = () => {
      group.hidden=eligible===undefined;
      toggle.setAttribute('aria-checked',String(eligible===true));
      group.querySelector('[data-eligibility-state]').textContent=eligible?'نعم':'لا';
      group.querySelector('[data-eligibility-destination]').textContent=
        eligible===undefined?'':'سيُحفظ في «'+sources()[eligible?'tamheer':'jadarat']+'»';
    };
    const reset = source => { eligible=hasTamheerEligibility(source)?source==='tamheer':undefined;render(); };
    toggle.onclick=()=>{
      if(eligible===undefined)return;
      eligible=!eligible;
      render();
      toggle.dispatchEvent(new Event('input',{bubbles:true}));
    };
    reset(initialSource);
    return {reset,read:()=>eligible};
  };
  const contactStatus=item=>item.excluded?'مستبعد':item.doNotContact?'عدم التواصل':intakeStatuses[item.intakeStatus??'pool'];
  const ownerName=id=>(data.contactOwners??[]).find(owner=>owner.id===id)?.name;
  const stageAssignees=()=>data.stageAssignees??data.stageEvaluators??[];
  const stageEvaluatorName=id=>stageAssignees().find(person=>person.id===id)?.name;
  const signedInEvaluator=()=>(data.stageEvaluators??[]).find(person=>person.id===data.access.evaluatorId)?.name||
    stageEvaluatorName(data.access.evaluatorId)||'حسابي';
  const reviewEvaluator=review=>review?.assessorName||review?.by||'المقيّم غير مسجّل';
  const reviewDate=review=>{
    const recorded=review.date||review.at;
    return recorded?'تاريخ التقييم <bdi><time datetime="'+esc(recorded)+'">'+esc(dateText(recorded))+'</time></bdi>':'تاريخ التقييم غير مسجل';
  };
  const canEvaluateStage=stage=>!stage?.evaluatorId || stage.evaluatorId===data.access.evaluatorId;
  const canReviewUpcomingStage=(stage,record,current)=>{
    const active=current.stages.findIndex(step=>step.id===record.stage);
    return active>=0&&record.outcome==='active'&&!record.pendingRejection&&stage.kind!=='communication'&&Boolean(stage.evaluatorId)&&
      (!isFinalDecisionStage(current.stages,stage)||Boolean(stage.criteria?.length))&&
      canEvaluateStage(stage)&&current.stages.indexOf(stage)>active;
  };
  const criterionName=id=>data.criteriaLibrary.find(criterion=>criterion.id===id)?.label ?? id;
  const campaign = () => data.loadedCampaign===campaignId ? data.campaigns.find(item => item.id === campaignId) : undefined;
  const person = id => data.candidates.find(item => item.id === id);
  async function loadScope(candidate = contactId) {
    const request=++scopeRead;
    const expectedCampaign=campaignId;
    const next=await api(undefined,candidate);
    if (!host.isConnected || request!==scopeRead || campaignId!==expectedCampaign || next.version<data.version) return false;
    data=next;
    return true;
  }
  async function ensureCampaign() {
    const id=campaignId;
    if(mode!=='campaigns'||!id||campaign()||campaignLoad?.id===id)return;
    const request=campaignLoad={id};
    try {
      const loaded=await loadScope();
      if(campaignLoad!==request||campaignId!==id||!host.isConnected)return;
      if(!loaded||!campaign())request.failed=true;
    } catch {
      request.failed=true;
    }
    if(campaignLoad===request&&campaignId===id&&host.isConnected){
      if(!request.failed)campaignLoad=null;
      draw();
    }
  }
  const history = id => data.campaigns.flatMap(item => [...item.members,...(item.removedMembers??[])]
    .filter(member => member.candidateId === id).map(member => ({campaign:item,member})));
  const contactFilters=()=>({source:contactSource,city,owner:'',status:'all',query});
  const latestScores = id => {
    const reviews = history(id).flatMap(({member})=>member.reviews).reverse().sort((a,b)=>(b.at??b.date).localeCompare(a.at??a.date));
    const latest = {};
    for(const review of reviews) for(const [key,value] of Object.entries(review.scores??{}))
      if(!Object.hasOwn(latest,key)) latest[key]={value,date:review.date,at:review.at,by:review.by,scale:key==='english'?review.englishScale:undefined};
    const english = person(id)?.englishAssessment;
    if(english) latest.english=english;
    return latest;
  };
  const drawer = (title, content, onSubmit, routine, afterSave) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'catalog-dialog recruitment-drawer';
    dialog.setAttribute('aria-label', title);
    dialog.innerHTML = '<header><h2>'+esc(title)+'</h2><button type="button" class="button secondary compact" data-close aria-label="إغلاق">×</button></header>'+content;
    document.body.append(dialog);
    const close = bindSideDrawer(dialog, ()=>dialog.remove());
    dialog.querySelector('[data-close]').onclick = close;
    const form = dialog.querySelector('form');
    if (form && (onSubmit || routine)) form.onsubmit = async event => {
      event.preventDefault();
      const finish = beginSaveControl(event.submitter);
      if (!finish) return;
      if (routine) {
        try {
          const values=routine(new FormData(form),form);
          if (values.stages?.some(stage=>!stage.id)) {
            await update(values); await close(); draw();
          } else await saveRoutine(values,dialog,close);
        } catch (error) { form.querySelector('[role=alert]').textContent=error.message; }
        finally { finish(); }
        return;
      }
      let saved;
      try { saved = await onSubmit(new FormData(form), form); await close(); draw(); }
      catch (error) { form.querySelector('[role=alert]').textContent = error.message; }
      finally {
        finish();
        form.dispatchEvent(new Event('recruitment-save-finished'));
      }
      if (!dialog.open) afterSave?.(saved);
    };
    dialog.showModal();
    return dialog;
  };
  let routinePending=false;
  let writes=0;
  // Changes shown before the server confirmed them. Writes go out one after
  // another, each with the latest confirmed version.
  const waitingChanges=[];
  let confirmedData=null, writeChain=Promise.resolve();
  const withWaiting=base=>waitingChanges.reduce((current,change)=>{try{return change.patch(current)??current;}catch{return current;}},base);
  const acceptData=result=>{
    if(!waitingChanges.length){confirmedData=null;data=result;return;}
    confirmedData=result;data=withWaiting(result);
  };
  const update = async values => {
    if (routinePending || movePending || bulkPending) throw Error('انتظر تأكيد التعديل السابق ثم حاول مجددًا.');
    writes++;
    try {
      const job=writeChain.then(()=>api({...values,version:(confirmedData??data).version}));
      writeChain=job.catch(()=>{});
      acceptData(await job);
    }
    finally { writes--; }
  };
  // Show the change now, save it in the background with quiet retries, and go
  // back to the confirmed data with a small retry notice only if that fails.
  const updateNow = (values,patch,{saved}={}) => {
    if (routinePending || movePending || bulkPending) return update(values);
    let next;
    try { next=patch(data); } catch { next=undefined; }
    if (!next) return update(values);
    const change={patch};
    if(!waitingChanges.length)confirmedData=data;
    waitingChanges.push(change);
    data=next;
    writes++;
    if(host.isConnected)draw();
    const job=writeChain.then(()=>api({...values,version:(confirmedData??data).version}));
    writeChain=job.catch(()=>{});
    job.then(result=>{
      waitingChanges.splice(waitingChanges.indexOf(change),1);
      acceptData(result);
      saved?.();
    },error=>{
      waitingChanges.splice(waitingChanges.indexOf(change),1);
      acceptData(confirmedData??data);
      const retryable=!error.status||error.status>=500||error.status===429;
      showSaveFailure(error.message||'تعذر حفظ التغيير.',retryable?()=>{void updateNow(values,patch,{saved});}:null);
    }).finally(()=>{writes--;if(host.isConnected)draw();});
    return Promise.resolve();
  };
  async function saveRoutine(values,dialog,close) {
    if (routinePending || writes || movePending || bulkPending) throw Error('انتظر تأكيد التعديل السابق ثم حاول مجددًا.');
    const previous=data;
    const patch = snapshot => {
      if (values.operation==='criteria') return {...snapshot,criteria:values.criteria};
      return {...snapshot,campaigns:snapshot.campaigns.map(item=>item.id===values.campaignId
        ? {...item,stages:values.stages} : item)};
    };
    const matches = snapshot => {
      if (values.operation==='criteria') return snapshot.criteria===values.criteria;
      const stages=snapshot.campaigns.find(item=>item.id===values.campaignId)?.stages;
      return stages?.length===values.stages.length && stages.every((stage,index)=>{
        const intended=values.stages[index];
        return stage.id===intended.id && stageName(stage)===intended.label &&
          (stage.evaluatorId??'')===(intended.evaluatorId??'') &&
          (stage.kind??'evaluation')===(intended.kind??'evaluation') &&
          (stage.channel??'')===(intended.channel??'') &&
          (stage.messageTemplate??'')===(intended.messageTemplate??'') &&
          JSON.stringify(stage.criteria??[])===JSON.stringify(intended.criteria??[]);
      });
    };
    const version=previous.version;
    routinePending=true;
    data=patch(previous);
    const closed=close();
    draw();
    let confirmed;
    try {
      for(let attempt=0;attempt<3;attempt++){
        let response;
        try {
          response=await fetch(scopedEndpoint(),{method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({version,...values}),signal:AbortSignal.timeout(8000)});
          const result=await response.json().catch(()=>null);
          if(response.ok && result){data=result;return;}
          if(result && response.status<500 && ![408,429].includes(response.status))
            throw Object.assign(new Error(result.error||'تعذر حفظ التغيير.'),{rejected:true});
        } catch(error){if(error.rejected)throw error;}
        confirmed=await api();
        if(matches(confirmed)){data=confirmed;return;}
        if(confirmed.version!==version)throw Error('تغيّرت البيانات. راجع التعديل قبل إعادة الحفظ.');
        if(attempt<2)await new Promise(resolve=>setTimeout(resolve,250*2**attempt));
      }
      throw Error('تعذر حفظ التغيير. يمكنك الرجوع للتعديل والمحاولة مجددًا.');
    } catch(error){
      confirmed=await api().catch(()=>confirmed);
      if(confirmed && matches(confirmed)){data=confirmed;return;}
      data=confirmed??previous;
      const notice=document.createElement('aside');
      notice.className='drawer-save-failure';
      const message=document.createElement('span');
      message.setAttribute('role','alert');
      message.textContent=confirmed?error.message:'لم يصل تأكيد الحفظ. أعد الاتصال للتحقق قبل إعادة المحاولة.';
      const restore=document.createElement('button');
      restore.type='button';
      restore.className='button secondary compact';
      restore.textContent='الرجوع للتعديل';
      restore.onclick=async()=>{
        if(!confirmed){
          confirmed=await api().catch(()=>null);
          if(!confirmed)return;
          if(matches(confirmed)){notice.remove();data=confirmed;if(host.isConnected)draw();return;}
          data=confirmed;
          if(host.isConnected)draw();
        }
        await closed;
        if(!host.isConnected){
          message.textContent='ارجع إلى صفحة التوظيف لمراجعة التعديل.';
          return;
        }
        notice.remove();
        document.body.append(dialog);
        dialog.showModal();
        dialog.querySelector('input,textarea')?.focus();
      };
      notice.append(message,restore);
      let notices=document.querySelector('#drawer-save-failures');
      if(!notices){notices=document.createElement('div');notices.id='drawer-save-failures';document.body.append(notices);}
      notices.append(notice);
    } finally {
      routinePending=false;
      if(host.isConnected)draw();
    }
  }
  const tabs = (items, chosen, action) => '<div class="recruitment-tabs" role="group">'+Object.entries(items).map(([id,label]) =>
    '<button type="button" class="button secondary" data-recruit="'+action+'" data-id="'+id+'" aria-pressed="'+(id===chosen)+'">'+esc(label)+'</button>').join('')+'</div>';
  const englishAssessmentLine = item => item.englishAssessment ?
    '<p>مستوى اللغة بعد الاختبار · <strong><bdi>'+esc(englishScoreLabel(item.englishAssessment.value,item.englishAssessment.scale))+'</bdi></strong></p>' :
    '<p class="hint">'+englishMarker(item)+' '+englishPending+'</p>';
  const contactPanel = item => {
    if (!item) return '';
    const panels={info:'البيانات',activity:'سجل التواصل',scores:'التقييمات',campaigns:'الترشيحات',...(item.applications?.length?{applications:'نماذج التقديم'}:{})};
    const ratings=Object.entries(latestScores(item.id));
    const memberships=history(item.id);
    const stageReviews=cardTab==='scores'?contactStageReviews(memberships):'';
    const detailFields=Object.keys(candidateLabels).filter(key=>!['name','nameEn','phone','phone2','email','city'].includes(key)&&item[key]);
    const contents={
      applications:cardTab==='applications'?applicationResponses(item):'',
      info:'<dl class="recruitment-contact-essentials"><div><dt>الجوال</dt><dd><bdi dir="ltr">'+esc(item.phone||'—')+'</bdi></dd></div>'+
        (item.phone2?'<div><dt>الجوال ٢</dt><dd><bdi dir="ltr">'+esc(item.phone2)+'</bdi></dd></div>':'')+
        '<div><dt>المسؤول</dt><dd>'+esc(ownerName(item.contactOwnerId)||'غير مسند')+'</dd></div>'+
        '<div class="recruitment-contact-email"><dt>البريد الإلكتروني</dt><dd><bdi dir="ltr">'+esc(item.email||'—')+'</bdi></dd></div>'+
        '<div class="recruitment-contact-email"><dt>الاسم بالإنجليزية</dt><dd><bdi dir="ltr">'+esc(item.nameEn||recruitmentEnglishName(item.name)||'—')+'</bdi></dd></div>'+
        (data.access.edit?'<div><dt>رقم الهوية</dt><dd><bdi dir="ltr">'+esc(item.identityNumber||'—')+'</bdi></dd></div>':'')+
        (hasTamheerEligibility(item.source)?'<div><dt>مؤهل لتمهير</dt><dd>'+(item.source==='tamheer'?'نعم':'لا')+'</dd></div>':'')+'</dl>'+
        '<details class="recruitment-contact-more"><summary>بيانات إضافية</summary><dl class="recruitment-contact-fields">'+
        detailFields.map(key=>'<div><dt>'+candidateLabels[key]+(key==='language'?' المصرّح به':'')+'</dt><dd><bdi>'+esc(item[key])+'</bdi></dd></div>').join('')+
        '<div><dt>تاريخ التسجيل</dt><dd>'+esc(dateText(item.createdOn)||'—')+'</dd></div></dl></details>',
      activity:'<ol class="recruitment-activity">'+[...(item.contactHistory??[])].reverse().map(event=>
        '<li><strong>'+esc(event.doNotContact?'عدم التواصل':intakeStatuses[event.status])+'</strong><br>'+esc(event.by+' · '+dateText(event.date))+
        (event.source?'<p>نُقلت الجهة من '+esc(sources()[event.previousSource]??'أخرى')+' إلى '+esc(sources()[event.source]??'أخرى')+'.</p>':'')+
        (event.note?'<p class="recruitment-activity-note" dir="auto">'+esc(event.note)+'</p>':'')+'</li>').join('')+
        '<li>تم تسجيل المتقدم · '+esc(dateText(item.createdOn))+'</li></ol>',
      scores:stageReviews+(ratings.length?ratings.map(([key,result])=>'<p>'+esc(scoreText(key,result.value,result.scale)+' · '+result.by)+' · '+reviewDate(result)+'</p>').join(''):
        stageReviews?'':'<p class="hint">لا توجد تقييمات مسجلة.</p>'),
      campaigns:memberships.length?memberships.map(({campaign:entry,member})=>{
        const previous = (member.removalHistory??[]).filter(event=>event.outcome==='excluded'||event.outcome==='hired');
        const entries = [...previous,{...member,at:member.removedAt}];
        return entries.map(({outcome,at,exclusionReason,decisionReason,decisionNote,hireType})=>{
          const reason=outcome==='excluded'&&(exclusionReason==='tamheerHire'?'التوظيف في تمهير':
            nominationExclusionReasons[exclusionReason]??decisionReason);
          return '<p>'+esc([entry.title,nominationHireOptions[hireType]??outcomes[outcome],at&&dateText(at.slice(0,10))].filter(Boolean).join(' · '))+
            (reason?'<br><small>سبب الاستبعاد · '+esc(reason)+'</small>':'')+
            (decisionNote?'<br><small class="recruitment-activity-note" dir="auto">'+esc(decisionNote)+'</small>':'')+'</p>';
        }).join('');
      }).join(''):
        '<p class="hint">لا توجد ترشيحات سابقة.</p>',
    };
    return '<aside class="recruitment-inspector recruitment-contact-profile" aria-label="بطاقة المتقدم"><header><strong>بطاقة المتقدم</strong>'+
      '<button type="button" class="button secondary compact" data-recruit="close-card" aria-label="إغلاق">×</button></header>'+
      '<div class="recruitment-contact-profile-scroll"><div class="candidate-profile-identity"><span aria-hidden="true">'+esc([...item.name.trim()][0]||'')+
      '</span><div><h2>'+esc(item.name)+'</h2><p>'+esc([item.city,contactSources(item)].filter(Boolean).join(' · '))+'</p></div></div>'+
      '<div class="recruitment-contact-status"><span class="recruitment-status">'+esc(contactStatus(item))+'</span>'+englishAssessmentLine(item)+
      (data.access.edit?button('تقييم اللغة','contact-english-assessment'):'')+'</div>'+tabs(panels,cardTab,'card-tab')+
      contents[cardTab]+'</div>'+
      (data.access.edit?'<footer class="recruitment-contact-actions">'+button('تعديل','edit-contact',true)+
        '<button type="button" class="button secondary compact recruitment-contact-delete" data-recruit="delete-contact">حذف</button></footer>':'')+
      '</aside>';
  };
  const poolTable = () => {
    const people=contactResults;
    const pick=data.access.edit;
    const pages=Math.max(1,Math.ceil(contactTotal/pageSize));
    return '<div class="recruitment-contact-results"><p class="recruitment-result-count hint" role="status">'+
      (contactLoading?'جارٍ تحميل النتائج…':resultCount(contactTotal))+'</p>'+
      (pick?'<button type="button" class="recruitment-contact-select-all" data-recruit="contact-select-all" hidden>تحديد كل النتائج ('+numbers.format(contactTotal)+')</button>':'')+'</div>'+
      (contactError?'<p role="alert">'+readError+' '+button('إعادة المحاولة','retry-contacts')+'</p>':'')+
      '<div class="table-wrap"><table class="recruitment-contact-table"><thead><tr>'+
      (pick?'<th scope="col" class="recruitment-contact-pick"><input type="checkbox" data-contact-pick-page aria-label="تحديد الصفحة الحالية"'+(!people.length?' disabled':'')+'></th>':'')+
      '<th>الاسم</th><th>المصدر</th><th>المدينة</th><th>حالة التواصل</th><th>المسؤول</th><th>آخر تواصل</th></tr></thead><tbody>'+
      people.map(item=>'<tr data-recruit="contact-card" data-id="'+
      esc(item.id)+'"'+(item.id===contactId?' class="is-selected"':'')+'>'+
      (pick?'<td class="recruitment-contact-pick"><input type="checkbox" data-contact-pick="'+esc(item.id)+'" aria-label="تحديد '+esc(item.name)+'"></td>':'')+'<td>'+
      '<button type="button" class="table-action" aria-expanded="'+(item.id===contactId)+'"'+englishDescription(item)+'>'+esc(item.name)+englishMarker(item)+'</button>'+(item.applicationsCount?'<small class="hint"> · طلب تقديم</small>':'')+'</td><td>'+
      esc(contactSources(item))+'</td><td>'+esc(item.city||'—')+'</td><td><span class="recruitment-status">'+esc(contactStatus(item))+
      '</span></td><td>'+esc(ownerName(item.contactOwnerId)||'—')+'</td><td><bdi>'+esc(item.lastContactOn?dateText(item.lastContactOn):'—')+'</bdi></td></tr>').join('')+
      '</tbody></table></div>'+(people.length||contactLoading||contactError?'':'<p class="empty">لا توجد جهات اتصال مطابقة.</p>')+
      '<div class="recruitment-pagination"><div>'+
      '<button type="button" class="button secondary compact" data-recruit="contact-page" data-id="-1"'+(!contactPage||contactLoading||contactError?' disabled':'')+'>السابق</button> '+(confirmedContactPage+1)+' / '+pages+' '+
      '<button type="button" class="button secondary compact" data-recruit="contact-page" data-id="1"'+(contactPage>=pages-1||contactLoading||contactError?' disabled':'')+'>التالي</button></div></div>'+
      (pick?'<div class="recruitment-contact-bulk" data-contact-bulk hidden>'+
        '<div><strong role="status" data-contact-selection-count></strong><button type="button" class="button secondary compact recruitment-contact-clear" data-recruit="contact-clear">إلغاء التحديد</button></div>'+
        '<div><button type="button" class="button secondary compact" data-recruit="contact-bulk" data-id="do-not-contact">عدم التواصل</button>'+
        '<button type="button" class="button secondary compact" data-recruit="contact-bulk" data-id="move-to-tab">نقل إلى تبويب</button>'+
        '<button type="button" class="button primary compact" data-recruit="contact-bulk" data-id="add-to-campaign">إضافة إلى ترشيح</button></div>'+
        '</div><p class="recruitment-contact-bulk-feedback" data-contact-bulk-feedback role="status"></p>':'');
  };
  function syncContactSelection() {
    const reset=host.querySelector('[data-recruit=contact-clear-filters]');
    if(reset)reset.disabled=!(query||city||contactSource!=='all');
    const head=host.querySelector('[data-contact-pick-page]');
    if(!head)return;
    const picks=[...host.querySelectorAll('[data-contact-pick]')];
    for(const input of picks){
      input.checked=contactSelected(input.dataset.contactPick);
      input.disabled=bulkPending||contactLoading||contactError;
      input.closest('tr').classList.toggle('is-bulk-selected',input.checked);
    }
    const selectedOnPage=picks.filter(input=>input.checked).length;
    head.checked=Boolean(picks.length)&&selectedOnPage===picks.length;
    head.indeterminate=selectedOnPage>0&&!head.checked;
    head.disabled=bulkPending||contactLoading||contactError||!picks.length;
    const selectAll=host.querySelector('[data-recruit=contact-select-all]');
    const count=contactSelectionCount();
    selectAll.hidden=!count||count===contactTotal;
    selectAll.disabled=bulkPending||contactLoading||contactError;
    const bulk=host.querySelector('[data-contact-bulk]');
    bulk.hidden=!count;
    bulk.querySelector('[data-contact-selection-count]').textContent=count
      ? 'المحدد: '+numbers.format(count)+' من '+numbers.format(contactTotal) : '';
    for(const control of bulk.querySelectorAll('button'))control.disabled=bulkPending||
      (control.dataset.recruit!=='contact-clear'&&(contactLoading||contactError));
    const feedback=host.querySelector('[data-contact-bulk-feedback]');
    feedback.setAttribute('role',bulkFeedback?.error?'alert':'status');
    feedback.textContent=bulkPending?'جارٍ حفظ التغييرات…':bulkFeedback?.message??'';
  }
  function redrawContactResults() {
    const table=host.querySelector('#recruitment-pool-table');
    if(!table)return;
    table.innerHTML=poolTable();
    syncContactSelection();
  }
  const contactPageKey = () => JSON.stringify([data.version,contactPage,contactFilters()]);
  let contactDebounce;
  function requestContactPage(delay=0) {
    if(mode!=='pool'||contactReadKey===contactPageKey())return;
    contactReadKey=contactPageKey();
    contactRead?.abort();
    clearTimeout(contactDebounce);
    const request=contactRead=new AbortController();
    const params={...contactFilters(),page:contactPage};
    contactLoading=true;
    contactError=false;
    redrawContactResults();
    contactDebounce=setTimeout(async()=>{
      try {
        const result=await readView('contacts',params,request.signal);
        if(request.signal.aborted)return;
        contactResults=result.contacts;
        contactTotal=result.total;
        data.duplicateCounts=result.duplicateCounts;
        syncDuplicateAlert();
        confirmedContactPage=contactPage=result.page;
        contactReadKey=contactPageKey();
      } catch {
        if(!request.signal.aborted)contactError=true;
      } finally {
        if(!request.signal.aborted){
          contactLoading=false;
          redrawContactResults();
        }
      }
    },delay);
  }
  const duplicateTotal=()=> (data.duplicateCounts?.contacts??0)+(data.duplicateCounts?.applications??0);
  function syncDuplicateAlert() {
    const badge=host.querySelector('[data-duplicate-count]');
    if (badge) badge.textContent=numbers.format(duplicateTotal());
  }

  function openContactDuplicates() {
    const dialog=drawer('دمج وإصلاح','<div class="recruitment-merge-content"><div data-duplicate-panel aria-busy="true"></div>'+
      '<p class="job-review-status" data-duplicate-status role="status">جارٍ تحميل الحالات…</p></div>');
    dialog.id='recruitment-contact-merge';
    const heading=dialog.querySelector('header h2');
    const text=document.createElement('div');
    heading.replaceWith(text);
    text.append(heading);
    heading.insertAdjacentHTML('afterend','<p>مراجعة جهات الاتصال المتشابهة</p>');
    const panel=dialog.querySelector('[data-duplicate-panel]');
    const status=dialog.querySelector('[data-duplicate-status]');
    let current, pending=false, confirm=false, choices, message='';
    const requiredFields=['name','source'];
    const keptPhone=(contact,field)=>contact?.[field]||'';
    const phoneSelectable=value=>{
      const key=phoneKey(value);
      return /^\d{8,15}$/.test(key) && !/^(\d)\1+$/.test(key);
    };
    const chosenPhoneValues=()=>choices.phones.map(({id,field})=>keptPhone(current.pair.contacts.find(item=>item.id===id),field));
    const reviewCheckbox=(contact,field,label,content)=>'<label class="recruitment-merge-check">'+
      '<input type="checkbox" data-merge-field="'+field+'" data-contact-id="'+esc(contact.id)+'" aria-label="'+
      esc(label+' · '+contact.name)+'"><span>'+content+'</span></label>';

    const contactCard=(contact,index)=> {
      const fields=[['phone','الجوال',contact.phone,true],...(current.pair.contacts.some(item=>item.phone2)?[['phone2','الجوال ٢',contact.phone2,true]]:[]),
        ['email','البريد الإلكتروني',contact.email,true],['city','المدينة',contact.city],
        ['source','المصدر',contact.source],['','السجل المرتبط',[
          [contact.campaigns,'ترشيح'],[contact.evaluations,'تقييم'],[contact.contacts,'تواصل'],[contact.applications,'طلب تقديم'],
        ].filter(([total])=>total).map(([total,label])=>numbers.format(total)+' '+label).join(' · ')]];
      return '<article class="recruitment-merge-card"><header><span class="recruitment-merge-avatar" aria-hidden="true">'+esc(contact.name?.[0]||'ج')+
        '</span><div><small>جهة الاتصال '+numbers.format(index+1)+'</small><h3>'+
        (contact.name?reviewCheckbox(contact,'name','الاسم',esc(contact.name)):'—')+'</h3></div></header>'+
        (contact.doNotContact||contact.excluded?'<p class="recruitment-merge-restriction">'+
          (contact.doNotContact?'عدم التواصل':'مستبعد')+'</p>':'')+
        '<dl>'+fields.map(([field,label,value,ltr])=>{
          const phone=field==='phone'||field==='phone2';
          const matches=phone&&current.pair.sharedPhones?.includes(phoneKey(value)) ||
            field==='email'&&current.pair.reasons.some(reason=>reason.includes('البريد الإلكتروني'));
          const content=ltr?'<bdi dir="ltr">'+esc(value||'—')+'</bdi>':esc(value||'—');
          const selectable=field&&value&&(!phone||phoneSelectable(value));
          return '<div'+(matches?' class="recruitment-merge-match-row"':'')+'><dt>'+label+'</dt><dd>'+
            (selectable?reviewCheckbox(contact,field,label,content):content)+'</dd></div>';
        }).join('')+'</dl></article>';
    };
    const refresh=async page=>{
      current=await readView('contact-duplicates',{page});
      if (!dialog.isConnected) return;
      data.duplicateCounts=current.counts;
      syncDuplicateAlert();
      confirm=false;
      if (current.pair) {
        const [main,other]=current.pair.contacts;
        choices=Object.fromEntries(['name','email','city','source'].map(field=>[field,main[field]?main.id:other[field]?other.id:null]));
        choices.phones=[];
        for (const field of ['phone','phone2']) {
          if (phoneSelectable(main[field]) && !chosenPhoneValues().some(value=>phoneKey(value)===phoneKey(main[field])))
            choices.phones.push({id:main.id,field});
        }
        if (!choices.phones.length) {
          const field=['phone','phone2'].find(field=>phoneSelectable(other[field]));
          if (field) choices.phones.push({id:other.id,field});
        }
      }
      render();
    };
    async function run(action,loading='جارٍ التحميل…') {
      if (pending) return;
      pending=true;
      panel.inert=true;
      panel.setAttribute('aria-busy','true');
      status.textContent=loading;
      try { await action(); status.textContent=message; }
      catch(error) {
        status.textContent=(message?message+' ':'')+error.message;
        const retry=document.createElement('button');
        retry.type='button';
        retry.className='button secondary compact';
        retry.textContent='تحديث المقارنة';
        retry.onclick=()=>{message='';void run(()=>refresh(current?.page??0));};
        status.append(' ',retry);
      } finally {
        pending=false;
        panel.inert=false;
        panel.setAttribute('aria-busy','false');
      }
    }
    const actionButton=(action,label,style='secondary',disabled=false)=>
      '<button type="button" class="button '+style+'" data-duplicate-action="'+action+'"'+(disabled?' disabled':'')+'>'+label+'</button>';
    function render() {
      const {pair,counts,page}=current;
      const applications=counts.applications?'<div class="recruitment-merge-applications">'+
        actionButton('applications','مراجعة تكرار طلبات التقديم ('+numbers.format(counts.applications)+')','secondary compact')+'</div>':'';
      if (!pair) {
        panel.innerHTML='<p class="empty">ما فيه جهات اتصال متشابهة بانتظار المراجعة.</p>'+applications;
        return;
      }
      panel.innerHTML='<div class="recruitment-merge-nav"><strong>الحالة '+numbers.format(page+1)+' من '+numbers.format(counts.contacts)+
        '</strong><div>'+actionButton('previous','السابق','secondary compact',page===0)+
        actionButton('next','التالي','secondary compact',page+1>=counts.contacts)+'</div></div>'+
        '<div class="recruitment-merge-reason"><strong>سبب الاشتباه</strong><span>'+esc(pair.reasons.join(' · '))+'</span></div>'+
        (pair.size>2?'<p class="hint">'+numbers.format(pair.size)+' جهات اتصال متشابهة في هذه الحالة. تتحدّث المقارنة بعد تسجيل القرار.</p>':'')+
        '<div class="recruitment-merge-cards">'+pair.contacts.map(contactCard).join('')+'</div>'+
        '<p class="recruitment-merge-note">عند الدمج، تُحفظ الترشيحات والتقييمات وسجل التواصل في جهة الاتصال الموحّدة.</p>'+
        '<p class="hint" data-merge-hint></p>'+
        '<div class="recruitment-merge-actions">'+(confirm?
          actionButton('merge','تأكيد الدمج','primary')+actionButton('back','رجوع'):
          actionButton('confirm','مراجعة الدمج','primary')+actionButton('separate','إبقاء منفصل'))+'</div>'+applications;
      syncChoices();
    }
    function syncChoices() {
      for (const control of panel.querySelectorAll('[data-merge-field]')) {
        const {mergeField:field,contactId:id}=control.dataset;
        control.checked=field==='phone'||field==='phone2' ?
          choices.phones.some(item=>item.id===id&&item.field===field) : choices[field]===id;
        control.disabled=confirm;
      }
      const hint=panel.querySelector('[data-merge-hint]');
      const phoneValues=chosenPhoneValues();
      if (hint) hint.textContent=confirm ?
        (phoneValues.length?'الجوال الأساسي '+phoneValues[0]+(phoneValues[1]?' · الجوال ٢ '+phoneValues[1]:''):'سيتم اعتماد البيانات المحددة.') :
        'اختر قيمة لكل بيان. يمكنك اختيار رقمين مختلفين، ويُحفظ الأول كجوال أساسي.';
      const requiresPhone=current.pair.contacts.some(item=>[item.phone,item.phone2].some(phoneSelectable));
      const merge=panel.querySelector('[data-duplicate-action=merge],[data-duplicate-action=confirm]');
      if (merge) merge.disabled=requiresPhone&&!phoneValues.length;
    }
    async function save(decision) {
      const {pair,version,page}=current;
      await update({operation:'resolve-contact-duplicate',pairId:pair.id,decision,version,
        ...(decision==='merge'?{keepId:pair.contacts[0].id,choices}:{})});
      message=decision==='merge'?'تم دمج جهتي الاتصال.':'تقرر إبقاء جهتي الاتصال منفصلتين.';
      if (decision==='merge') {
        if (pair.contacts.some(contact=>contact.id===contactId)) contactId='';
        clearContactSelection();
        contactReadKey='';
      }
      if (host.isConnected) draw();
      if (dialog.isConnected) {
        panel.innerHTML='';
        await refresh(page);
      }
    }
    panel.addEventListener('change',event=>{
      const control=event.target;
      const {mergeField:field,contactId:id}=control.dataset;
      if (!field || pending || confirm) return;
      let feedback='';
      if (field==='phone'||field==='phone2') {
        if (!control.checked) choices.phones=choices.phones.filter(item=>item.id!==id||item.field!==field);
        else {
          const number=phoneKey(keptPhone(current.pair.contacts.find(item=>item.id===id),field));
          if (chosenPhoneValues().some(value=>phoneKey(value)===number)) feedback='هذا الرقم محدد بالفعل.';
          else if (choices.phones.length>=2) feedback='يمكنك اعتماد رقمين فقط. ألغِ تحديد أحد الرقمين أولًا.';
          else choices.phones.push({id,field});
        }
      } else if (control.checked) choices[field]=id;
      else if (!requiredFields.includes(field)) choices[field]=null;
      syncChoices();
      status.textContent=feedback;
    });
    panel.addEventListener('click',event=>{
      const control=event.target.closest('[data-duplicate-action]');
      if (!control || pending) return;
      const action=control.dataset.duplicateAction;
      message='';
      if (action==='previous'||action==='next') {
        void run(()=>refresh(current.page+(action==='next'?1:-1)));
      } else if (action==='confirm'||action==='back') {
        confirm=action==='confirm';
        status.textContent='';
        render();
        panel.querySelector(confirm?'[data-duplicate-action=merge]':'[data-duplicate-action=confirm]').focus();
      } else if (action==='applications') {
        dialog.querySelector('[data-close]').click();
        openApplicationReviews();
      } else {
        void run(()=>save(action),'جارٍ حفظ القرار…');
      }
    });
    void run(()=>refresh(0));
  }
  function openApplicationReviews() {
    const dialog=drawer('مراجعة التكرارات','<div class="job-review-drawer"><div data-review-content aria-busy="true"></div>'+
      '<p class="job-review-status" role="status"></p></div>');
    dialog.classList.add('job-review-dialog');
    const panel=dialog.querySelector('[data-review-content]');
    const status=dialog.querySelector('[role=status]');
    let page=0, pending=false;
    const load=async action=>{
      if (pending) return;
      pending=true;
      panel.setAttribute('aria-busy','true');
      status.textContent='جارٍ التحميل…';
      try {await action();status.textContent='';}
      catch(error) {status.textContent=error.message;}
      finally {pending=false;panel.setAttribute('aria-busy','false');}
    };
    const listReviews=async()=>{
      const result=await readView('application-reviews',{page});
      if (!dialog.isConnected) return;
      page=result.page;
      data.duplicateCounts={...data.duplicateCounts,applications:result.total};
      syncDuplicateAlert();
      panel.innerHTML=result.items.length?'<p class="hint">اختر طلب تقديم لمقارنة بياناته بجهة الاتصال الحالية.</p>'+
        '<div class="job-review-list">'+result.items.map(item=>'<button class="button secondary" type="button" data-review-id="'+esc(item.id)+'">'+
          '<strong>'+esc(item.name)+'</strong><span>'+esc(item.job)+' · '+esc(dateText(item.date))+'</span></button>').join('')+'</div>'+
        '<div class="job-form-actions"><button class="button secondary compact" type="button" data-page-delta="-1"'+(!page?' disabled':'')+'>السابق</button>'+
        '<button class="button secondary compact" type="button" data-page-delta="1"'+((page+1)*12>=result.total?' disabled':'')+'>التالي</button></div>':
        '<p>ما فيه تكرارات بانتظار المراجعة.</p>';
      for (const control of panel.querySelectorAll('[data-review-id]')) control.onclick=()=>load(()=>openReview(control.dataset.reviewId));
      for (const control of panel.querySelectorAll('[data-page-delta]')) control.onclick=()=>load(async()=>{page+=Number(control.dataset.pageDelta);await listReviews();});
      panel.querySelector('button')?.focus();
    };
    const openReview=async id=>{
      const review=await readView('application-reviews',{id});
      if (!dialog.isConnected) return;
      const comparison=applicationComparison(review);
      panel.innerHTML='<button class="button secondary compact" type="button" data-review-back>العودة للتكرارات</button>'+
        (review.matches.length>1?'<label>جهة الاتصال للمقارنة<select data-review-contact>'+comparison.options+'</select></label>':'')+
        '<div data-review-cards></div><div class="job-form-actions"><button type="button" class="button primary" data-review-decision="merge"'+
        (!review.matches.length?' disabled':'')+'>دمج مع جهة الاتصال</button>'+
        '<button class="button secondary" type="button" data-review-decision="separate">إبقاء منفصل</button></div>';
      const picker=panel.querySelector('[data-review-contact]');
      const selected=()=>picker?.value??review.matches[0]?.id??'';
      const refreshComparison=()=>{panel.querySelector('[data-review-cards]').innerHTML=comparison.cards(selected());};
      refreshComparison();
      if (picker) picker.onchange=refreshComparison;
      panel.querySelector('[data-review-back]').onclick=()=>load(listReviews);
      panel.querySelector('[data-review-back]').focus();
      for (const control of panel.querySelectorAll('[data-review-decision]')) control.onclick=()=>load(async()=>{
        const finish=beginSaveControl(control);
        if (!finish) return;
        if (picker) picker.disabled=true;
        try {
          status.textContent='جارٍ حفظ القرار…';
          await update({operation:'resolve-application-review',reviewId:id,candidateId:selected(),
            decision:control.dataset.reviewDecision,version:review.version});
          if (host.isConnected) draw();
          if (dialog.isConnected) await listReviews();
        } finally {if (picker) picker.disabled=false;finish();}
      });
    };
    void load(listReviews);
  }
  const pool = () => {
    const cities=namedChoices(data.contactCities);
    const classifications=Object.fromEntries(Object.entries(sourceOptions()).map(([id,label])=>
      [id,label.replace(/^(تمهير سابق|موظف سابق) معنا$/,'$1')]));
    return '<div class="recruitment-split recruitment-pool-layout"><section class="recruitment-workspace" aria-labelledby="recruitment-contacts-title">'+
      '<header class="recruitment-contacts-heading stitch-page-header"><div class="stitch-heading"><h1 id="recruitment-contacts-title">جهات الاتصال</h1></div>'+
      (data.access.edit?'<div class="recruitment-pool-actions">'+button('إضافة شخص','candidate',true)+button('إضافة من ملف','import')+
        '<button type="button" class="button secondary recruitment-merge-trigger" data-recruit="contact-duplicates" aria-haspopup="dialog">'+
        'دمج وإصلاح <span class="recruitment-merge-count" data-duplicate-count>'+numbers.format(duplicateTotal())+'</span></button></div>':'')+
      '</header><div class="recruitment-contact-controls"><div class="recruitment-contact-filters">'+field('query','بحث بالاسم أو الجوال',false,'search')+
      '<label>تخصيص<select data-contact-source-filter>'+options(classifications,contactSource)+'</select></label>'+
      '<label>المدينة<select data-city-filter>'+options({'':'كل المدن',...cities},city)+'</select></label>'+
      '<div class="recruitment-contact-filter-actions"><button type="button" class="button secondary compact" data-recruit="contact-clear-filters">مسح المرشحات</button>'+
      (data.access.edit?button('+ إضافة تبويب','add-contact-source'):'')+'</div></div></div>'+
      '<div id="recruitment-pool-table">'+poolTable()+'</div></section>'+contactPanel(person(contactId))+'</div>';
  };
  const list = () => '<section class="card"><div class="recruitment-toolbar recruitment-campaign-toolbar"><h2>الترشيحات</h2>'+
    (data.access.edit?button('ترشيح جديد','campaign',true):'')+'</div><div class="recruitment-campaign-grid">'+data.campaigns.map(item =>
    '<div class="recruitment-campaign-card"><button class="recruitment-campaign button secondary" type="button" data-recruit="open" data-id="'+esc(item.id)+'"><strong>'+esc(item.title)+'</strong><span>'+esc(item.job)+' · '+esc(dateText(item.deadline))+' · '+(item.memberCount??item.members.length)+' متقدم</span></button>'+
    (data.access.edit?'<button class="recruitment-campaign-delete" type="button" data-recruit="delete-campaign" data-id="'+esc(item.id)+'" aria-label="حذف ترشيح '+esc(item.title)+'" title="حذف الترشيح">×</button>':'')+'</div>').join('')+'</div>'+
    (data.campaigns.length?'':'<p class="empty">لا توجد ترشيحات.</p>')+'</section>';
  const numericAge = value => {
    const age=String(value??'').normalize('NFKC').trim()
      .replace(/[٠-٩]/g,digit=>String(digit.charCodeAt(0)-0x660))
      .replace(/[۰-۹]/g,digit=>String(digit.charCodeAt(0)-0x6f0));
    return /^\d+$/.test(age)?Number(age):null;
  };
  const boardMatches = item => {
    const age=numericAge(item.age);
    return (boardSource==='all'||item.source===boardSource)&&matchesQuery(item,boardQuery)&&
      Object.keys(boardFilterLabels).every(key=>!boardFilters[key]||lookup(item[key])===boardFilters[key])&&
      (!boardFilters.minAge||(age!==null&&age>=Number(boardFilters.minAge)))&&
      (!boardFilters.maxAge||(age!==null&&age<=Number(boardFilters.maxAge)));
  };
  const boardGroups = current => {
    const candidates=new Map(data.candidates.map(item=>[item.id,item]));
    const groups=new Map(current.stages.map(stage=>[stage.id,[]]));
    for (const member of current.members) {
      const item=candidates.get(member.candidateId);
      if (item&&boardMatches(item)) groups.get(member.stage)?.push({member,item});
    }
    return groups;
  };
  const stageActions = {
    download:['تحميل','M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4'],
    phone:['نسخ الأرقام','M5 3h4l2 5-3 2c1 3 3 5 6 6l2-3 5 2v4c0 2-2 2-3 2C10 20 4 14 3 6c0-1 0-3 2-3Z'],
    email:['نسخ الإيميلات','M3 5h18v14H3Zm0 1 9 7 9-7'],
    advance:['تحديد للنقل','M20 12H4m6 6-6-6 6-6'],
  };
  const canMove = ({member,item})=>member.outcome==='active'&&!member.pendingRejection&&!item.excluded;
  const canSendRejection=member=>Boolean(member?.pendingRejection&&data.access.edit&&
    (data.access.decide||member.pendingRejection.reviewerIds.includes(data.access.evaluatorId)));
  const canContactInStage=(stage,member,item)=>stage?.kind==='communication'&&Object.hasOwn(stageChannels,stage.channel)&&
    data.access.edit&&(canEvaluateStage(stage)||data.access.contactAcrossStages)&&canMove({member,item})&&!item.doNotContact;
  const boardEntries=groups=>[...groups.values()].flat();
  const pickedEntries=groups=>boardEntries(groups).filter(({member})=>moveSelection.has(member.candidateId));
  const canRemove=({member})=>!member.pendingRejection&&(data.access.decide||member.outcome==='active');
  const contactTabDestinations=picked=>picked.some(({item})=>item.removedFromContactsOn)?{}:
    Object.fromEntries(Object.entries(sources()).filter(([source])=>picked.some(({item})=>item.source!==source)));
  const moveControls=()=>data.access.edit?'<div class="recruitment-board-move" data-board-move'+(selectingMove?'':' inert')+'>'+
      '<label class="recruitment-move-all"><input type="checkbox" data-board-select-all>تحديد كل النتائج</label>'+
      '<span role="status" data-board-move-count></span>'+
      '<button type="button" class="button secondary compact recruitment-board-delete" data-recruit="remove-selected">حذف</button>'+
      '<button type="button" class="button secondary compact" popovertarget="recruitment-move-menu" data-board-move-trigger>نقل إلى</button>'+
      '<div id="recruitment-move-menu" class="recruitment-move-menu" popover="auto"></div></div>':'';
  function syncMoveSelection(current,groups) {
    const controls=host.querySelector('[data-board-move]');
    if(!controls||!data.access.edit)return;
    const entries=boardEntries(groups);
    const visible=new Set(entries.filter(({member})=>!member.pendingRejection).map(({member})=>member.candidateId));
    for(const id of moveSelection)if(!visible.has(id))moveSelection.delete(id);
    if(!moveSelection.size)clearMoveSelection();
    controls.inert=!selectingMove;
    for(const input of host.querySelectorAll('[data-board-move-pick]')){
      input.checked=moveSelection.has(input.value);
      input.disabled=movePending;
    }
    for(const control of host.querySelectorAll('[data-board-contact], [data-recruit="board-attended"]'))control.hidden=movePending;
    const all=controls.querySelector('[data-board-select-all]');
    all.checked=visible.size>0&&moveSelection.size===visible.size;
    all.indeterminate=moveSelection.size>0&&!all.checked;
    all.disabled=!visible.size||movePending;
    controls.querySelector('[data-board-move-count]').textContent=numbers.format(moveSelection.size)+' محدد';
    const picked=pickedEntries(groups);
    const groupDraggable=picked.length>1&&picked.every(canMove)&&!movePending;
    for(const grip of host.querySelectorAll('[data-board-group-grip]')){
      grip.hidden=!groupDraggable||!moveSelection.has(grip.dataset.id);
    }
    controls.querySelector('[data-recruit=remove-selected]').disabled=!picked.length||movePending||!picked.every(canRemove);
    const stages=current.stages.filter(stage=>picked.some(entry=>canMove(entry)&&entry.member.stage!==stage.id));
    const tabs=Object.entries(contactTabDestinations(picked));
    const menu=controls.querySelector('#recruitment-move-menu');
    const trigger=controls.querySelector('[data-board-move-trigger]');
    trigger.disabled=movePending||(!stages.length&&!tabs.length);
    const destinations=(label,kind,entries)=>entries.length?'<div role="group" aria-label="'+label+'"><span aria-hidden="true">'+label+'</span>'+
      entries.map(([id,name],index)=>'<button type="button" class="button secondary compact" data-recruit="move-destination" data-kind="'+kind+
        '" data-id="'+esc(id)+'"'+(index===0&&(kind==='stage'||!stages.length)?' autofocus':'')+'>'+esc(name)+'</button>').join('')+'</div>':'';
    menu.innerHTML=destinations('مراحل الترشيح','stage',stages.map(stage=>[stage.id,stageName(stage)]))+
      destinations('تبويبات جهات الاتصال','tab',tabs);
  }
  async function moveCandidates(current,ids,stage,{contactStageId}={}) {
    if(!current||!ids.length)return;
    if(movePending||writes||routinePending||bulkPending||reordering){
      host.querySelector('[data-recruit-error]').textContent='انتظر تأكيد التعديل الجاري ثم حاول مجددًا.';
      return;
    }
    const original=data;
    const selection={active:selectingMove,ids:[...moveSelection]};
    const moving=new Set(ids);
    const campaignId=current.id;
    movePending=true;
    moveFeedback={campaignId,text:'جارٍ حفظ النقل…'};
    if(contactStageId){
      for(const id of moving)moveSelection.delete(id);
      selectingMove=moveSelection.size>0;
    }else clearMoveSelection();
    data={...original,campaigns:original.campaigns.map(item=>item.id===campaignId
      ? {...item,members:item.members.map(member=>moving.has(member.candidateId)?{...member,stage}:member)}
      : item)};
    draw();
    let moved=false;
    try {
      const result=await api({operation:'move-candidates',version:original.version,campaignId,candidateIds:ids,stage,
        ...(contactStageId?{contactStageId}:{})});
      data={...data,version:result.version};
      moved=true;
      moveFeedback={campaignId,text:'تم حفظ النقل.'};
    } catch(error) {
      const latest=await api().catch(()=>null);
      const stored=latest?.campaigns.find(item=>item.id===campaignId);
      const confirmed=stored?.members.filter(member=>moving.has(member.candidateId)&&member.stage===stage).length===moving.size;
      moved=confirmed;
      data=latest??original;
      moveFeedback=confirmed?{campaignId,text:'تم حفظ النقل.'}:{
        campaignId,failed:true,text:latest
          ? (error.status>=400&&error.status<500?error.message:'تعذر حفظ النقل. تقدر تعيد المحاولة من نفس المكان.')
          : 'تعذر تأكيد النقل. أعد الاتصال ثم تحقق من المرحلة قبل المحاولة.',
      };
      if(!confirmed&&mode==='campaigns'&&current.id===campaign()?.id&&selection.active){
        selectingMove=true;
        for(const id of selection.ids)moveSelection.add(id);
      }
    } finally {
      movePending=false;
      if(host.isConnected)draw();
    }
    return moved;
  }
  async function moveToContactTab(current,picked,source) {
    const destinations=contactTabDestinations(picked);
    if(!Object.hasOwn(destinations,source)||movePending||writes||routinePending||bulkPending||reordering)return;
    const ids=picked.map(({item})=>item.id);
    const version=data.version;
    const sameBoard=()=>host.isConnected&&mode==='campaigns'&&campaignId===current.id;
    movePending=true;
    moveFeedback={campaignId:current.id,text:'جارٍ حفظ النقل…'};
    draw();
    let confirmed=false;
    try {
      const result=await api({operation:'bulk-contacts',action:'move-to-tab',version,selection:{count:ids.length,ids},source});
      if(sameBoard())data=result;
      confirmed=true;
    } catch(error) {
      if(sameBoard()){
        const latest=await api().catch(()=>null);
        if(latest&&sameBoard()){
          data=latest;
          confirmed=ids.every(id=>person(id)?.source===source);
        }
      }
      if(!confirmed)moveFeedback={campaignId:current.id,failed:true,text:error.status>=400&&error.status<500?error.message:
        'تعذّر تأكيد النقل. اختياراتك باقية ويمكنك المحاولة من جديد.'};
    } finally {
      movePending=false;
      if(confirmed){
        if(sameBoard())clearMoveSelection();
        moveFeedback={campaignId:current.id,text:'تم النقل إلى تبويب «'+destinations[source]+'».'};
      }
      if(host.isConnected)draw();
    }
  }
  const boardResultCount = groups => [...groups.values()].reduce((total,group)=>total+group.length,0);
  const boardMembers = (current,groups) => {
    const totals=new Map();
    for(const member of current.members) totals.set(member.stage,(totals.get(member.stage)??0)+1);
    const legacyScoredStages=new Set(current.members.flatMap(member=>
      member.reviews.filter(review=>reviewScore(review)!==null).map(review=>review.stage)));
    const evaluationStages=current.stages.flatMap((step,position)=>{
      const hasScores=Boolean(step.criteria?.length)||legacyScoredStages.has(step.id);
      return step.kind!=='communication'&&(!isFinalDecisionStage(current.stages,step)||hasScores)?[{step,position}]:[];
    });
    return current.stages.map((stage,index)=>{
      const members=groups.get(stage.id), total=totals.get(stage.id)??0;
      const enabled={
        download:members.length>0,
        phone:members.some(({item})=>item.phone?.trim()),
        email:members.some(({item})=>item.email?.trim()),
        advance:data.access.edit&&!movePending&&Boolean(current.stages[index+1])&&members.some(canMove),
      };
      const actions=members.length?'<details class="recruitment-stage-menu" name="recruitment-stage-tools">'+
        '<summary aria-label="خيارات '+esc(stageName(stage))+'">···</summary><div>'+Object.entries(stageActions).map(([action,[label,path]])=>
        '<button type="button" data-recruit="stage-bulk" data-kind="'+action+'" data-id="'+esc(stage.id)+'"'+(enabled[action]?'':' disabled')+
        '><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>'+label+'</button>').join('')+'</div></details>':'';
      const add=data.access.edit?'<button class="recruitment-stage-add" type="button" data-recruit="stage-add-contact" data-id="'+
        esc(stage.id)+'" title="إضافة مرشحين من جهات الاتصال" aria-label="إضافة مرشحين إلى '+esc(stageName(stage))+'">+</button>':'';

    return '<section class="recruitment-board-column" data-board-stage="'+esc(stage.id)+'"><div class="recruitment-stage-heading"><h3>'+
      esc(stageName(stage))+'</h3><span class="recruitment-status">'+numbers.format(members.length)+(members.length!==total?' من '+numbers.format(total):'')+'</span>'+
      (data.access.edit&&!current.members.length?'<span class="recruitment-stage-grip" data-stage-grip title="اسحب لتغيير ترتيب المرحلة" aria-hidden="true">⠿</span>':'')+
      '<div class="recruitment-stage-tools">'+add+actions+'</div></div><div class="recruitment-stage-body">'+

      members.map(({member,item})=>{
        const movable=data.access.edit&&canMove({member,item});
        const picking=data.access.edit&&!member.pendingRejection;
        const pending=Boolean(member.pendingRejection);
        const source=esc(pending?rejectionLabel:contactSources(item));
        const name=esc(item.name);
        const shortName=esc(boardCandidateName(item.name));
        const canContact=canContactInStage(stage,member,item);
        const canRecordAttendance=canContact&&stage.channel==='whatsapp'&&current.stages[index+1]&&!item.removedFromContactsOn;
        const contact=canSendRejection(member)?'<button type="button" class="recruitment-card-contact recruitment-rejection-contact" data-board-contact="whatsapp"'+
          ' data-recruit="board-rejection-message" data-id="'+esc(item.id)+'" aria-haspopup="dialog" aria-label="رسالة استبعاد '+name+'">'+stageChannelIcon('whatsapp')+'</button>':
          canContact?'<button type="button" class="recruitment-card-contact" data-board-contact="'+stage.channel+
          '" data-recruit="board-contact" data-id="'+esc(item.id)+'" aria-haspopup="dialog" aria-label="إعداد إرسال عبر '+stageChannels[stage.channel]+' إلى '+name+
          '" title="إرسال عبر '+stageChannels[stage.channel]+'"'+(movePending?' hidden':'')+'>'+stageChannelIcon(stage.channel)+'</button>':'';
        const contactActions=canRecordAttendance?'<div class="recruitment-row-visit-actions">'+contact+
          '<button type="button" class="recruitment-card-contact recruitment-card-attended" data-recruit="board-attended" data-id="'+
          esc(item.id)+'" aria-label="تسجيل حضور '+name+'"'+(movePending?' hidden':'')+'>حضر</button></div>':contact;
        const dueAt=member.outcome==='active'&&member.visitResponse?.dueAt;
        const responseTimer=dueAt?'<span class="recruitment-response-timer" data-visit-response-due="'+esc(dueAt)+
          '" title="مهلة الرد على المرشح · '+esc(notificationDateText(dueAt))+'"></span>':'';
        const milestones=evaluationStages.map(({step,position})=>{
          const leading=leadingStageReview(step,member.reviews.filter(review=>review.stage===step.id).reverse());
          const state=leading?'complete':position<index?'skipped':position===index?'current':'upcoming';
          const detail=leading?'التقييم مسجّل · '+compactScore(leading.score):
            state==='skipped'?'تم تجاوز المرحلة بدون تقييم':state==='current'?'المرحلة الحالية · بانتظار التقييم':'بانتظار التقييم';
          return {label:stageName(step),state,detail};
        });
        const progressDescription=milestones.map(({label,detail})=>label+' · '+detail).join('، ');
        const progress=milestones.length?'<span class="recruitment-stage-progress" data-stage-description="'+esc(progressDescription)+'" aria-hidden="true">'+
          milestones.map(({label,state,detail})=>'<span class="recruitment-stage-status" data-stage-state="'+state+
            '" data-stage-label="'+esc(label)+'" data-stage-detail="'+esc(detail)+'">'+
            (state==='complete'?'✓':state==='skipped'?'–':'')+'</span>').join('')+'</span>':'';
        const description=[pending?rejectionLabel:item.englishAssessment?'':englishPending,progressDescription].filter(Boolean).join(' · ');
        const card='<button type="button" class="recruitment-person" data-recruit="board-card" data-id="'+esc(item.id)+'" aria-label="'+name+'"'+
          (selectingMove?'':' aria-expanded="false"')+
          (description?' aria-description="'+esc(description)+'"':'')+(movable&&!selectingMove&&!movePending?' data-candidate-drag':'')+
          '><span class="recruitment-candidate-summary"><strong><span class="recruitment-candidate-name" title="'+name+'">'+shortName+'</span>'+
          (pending?rejectionMarker:englishMarker(item))+responseTimer+'</strong>'+progress+'</span>'+
          '<small title="'+source+'">'+source+'</small></button>';
        const row=picking||contact?'<div class="recruitment-move-card">'+(picking?'<input type="checkbox" data-board-move-pick value="'+esc(item.id)+
          '" aria-label="تحديد '+name+'"'+(moveSelection.has(item.id)?' checked':'')+'>':'')+card+contactActions+
          (movable?'<span data-board-group-grip data-id="'+esc(item.id)+'" title="اسحب المحددين إلى مرحلة أخرى" aria-hidden="true" hidden>⠿</span>':'')+'</div>':card;
        return canRecordAttendance?'<div class="recruitment-visit-row">'+row+
          '<p class="recruitment-move-feedback" data-visit-attendance-status role="status"></p></div>':row;
      }).join('')+(members.length?'':'<p class="hint">'+(total?'لا يوجد مرشحون مطابقون.':'لا يوجد مرشحون.')+'</p>')+
      '</div><button type="button" class="recruitment-stage-resize" data-stage-resize aria-label="تغيير عرض المراحل" '+
      'aria-keyshortcuts="ArrowLeft ArrowRight Home" title="اسحب لتغيير عرض المراحل"></button></section>';
    }).join('');
  };
  const reviewCriteria=review=>review.stageEvaluation?.length?review.stageEvaluation:
    Object.entries(review.criteriaScores??{}).map(([id,points])=>({label:criterionName(id),points,maxPoints:10}));
  const criterionValue=criterion=>Number.isFinite(criterion.stars)?criterion.stars:
    (criterion.maxPoints>0&&Number.isFinite(criterion.points)?10*criterion.points/criterion.maxPoints:null);
  const meanScore=values=>{
    const scores=values.filter(Number.isFinite);
    return scores.length?Math.round(100*scores.reduce((sum,score)=>sum+score,0)/scores.length)/100:null;
  };
  const reviewScore=review=>meanScore(reviewCriteria(review).map(criterionValue));
  const reviewAssessorId=review=>{
    if(review.assessorId)return review.assessorId;
    const actor=review.actorId??'';
    if(actor==='public-demo'||actor.startsWith('company:'))return 'account-owner';
    return actor.replace(/^employee:/,'');
  };
  const leadingStageReview=(step,ordered)=>{
    const scored=ordered.map(review=>({review,score:reviewScore(review)})).filter(({score})=>score!==null);
    return scored.find(({review})=>reviewAssessorId(review)===step.evaluatorId)??scored[0];
  };
  const compactScore=score=>(score??'—')+'/10';
  const ratingStars=score=>'<span class="candidate-stage-stars" aria-hidden="true" dir="rtl">'+
    '★★★★★★★★★★<span style="inline-size:'+Math.max(0,Math.min(100,(score??0)*10))+'%">★★★★★★★★★★</span></span>';
  const stageScoreRow=(label,score,overall=false)=>'<div class="candidate-stage-score-row'+(overall?' is-overall':'')+'">'+
    '<span>'+esc(label)+'</span>'+ratingStars(score)+'<bdi dir="ltr">'+compactScore(score)+'</bdi></div>';
  const boardStageReview = (step,review) => {
    const evaluator=reviewEvaluator(review);
    const criteria=reviewCriteria(review);
    const score=reviewScore(review);
    const scoreLabel=score===null?'':compactScore(score);
    const rating=score===null?'':'<span class="candidate-stage-rating">'+ratingStars(score)+'<bdi dir="ltr">'+scoreLabel+'</bdi></span>';
    const reviewer='<span class="candidate-stage-reviewer"><span>المقيّم</span> <strong class="candidate-stage-evaluator">'+
      esc(evaluator)+'</strong></span>';
    const recorder=review.assessorName&&review.by;
    if(!criteria.length&&!review.note&&!recorder) return '<p>'+reviewer+rating+'</p>';
    return '<details class="candidate-stage-review"><summary aria-label="'+
      esc('تفاصيل تقييم '+stageName(step)+' · '+evaluator+(scoreLabel?' · '+scoreLabel:''))+'">'+reviewer+rating+'</summary>'+
      (criteria.length?'<dl>'+criteria.map(criterion=>'<div><dt>'+esc(criterion.label)+'</dt><dd><bdi>'+
        stagePointsLabel(criterion.stars===undefined?[criterion.points,criterion.maxPoints]:[criterion.stars,10])+'</bdi></dd></div>').join('')+'</dl>':'')+
      (review.note?'<p>'+esc(review.note)+'</p>':'')+
      (recorder?'<p>سجّل التقييم · '+esc(recorder)+'</p>':'')+'</details>';
  };
  const noStageCriteria='لا توجد معايير تقييم لهذه المرحلة.';
  const expandedStageReview=(step,review)=>{
    const criteria=review?reviewCriteria(review):[];
    const rules=step.criteria??[];
    const breakdown=criteria.length?criteria.map(criterion=>stageScoreRow(criterion.label,meanScore([criterionValue(criterion)]))).join(''):
      rules.map(({id})=>stageScoreRow(criterionName(id),null)).join('');
    const contact=step.kind==='communication';
    const evaluator=review?reviewEvaluator(review):stageEvaluatorName(step.evaluatorId);
    return '<div class="candidate-stage-breakdown">'+(evaluator?'<p class="candidate-stage-reviewer"><span>'+
      (contact?(review?'سجّل الملاحظة':'مسؤول التواصل'):(review?'المقيّم':'مسؤول التقييم'))+'</span><strong class="candidate-stage-evaluator">'+esc(evaluator)+'</strong>'+
      (review?'<small>'+reviewDate(review)+'</small>':'')+'</p>':'')+
      (contact?'<p class="hint">قناة التواصل · '+esc(stageChannels[step.channel]??'—')+'</p>':
        !criteria.length?'<p class="hint">'+(rules.length?'لم تُسجّل درجات لهذه المرحلة.':noStageCriteria)+'</p>':'')+breakdown+
      (criteria.length||rules.length?stageScoreRow('التقييم العام',meanScore(criteria.map(criterionValue)),true):'')+
      (review?.note?'<p class="candidate-stage-note">'+esc(review.note)+'</p>':'')+
      (review?.assessorName&&review.by?'<p class="hint">سجّل التقييم · '+esc(review.by)+'</p>':'')+'</div>';
  };
  function contactStageReviews(memberships) {
    return memberships.slice().reverse().filter(({member})=>member.reviews.length).map(({campaign,member})=>
      '<section class="contact-stage-reviews"><h3>'+esc(campaign.title)+'</h3>'+
      member.reviews.slice().reverse().map(review=>{
        const stage=campaign.stages.find(step=>step.id===review.stage);
        const label=review.label||stageName(stage??{id:review.stage});
        const score=reviewScore(review);
        return '<details class="contact-stage-review"><summary><strong>'+esc(label)+'</strong>'+
          (score===null?'':'<bdi class="candidate-stage-summary-score" dir="ltr">'+compactScore(score)+'</bdi>')+
          '</summary>'+expandedStageReview({kind:stage?.kind,channel:stage?.channel},review)+'</details>';
      }).join('')+'</section>').join('');
  }
  const boardPanel = current => {
    const record=current.members.find(member=>member.candidateId===boardId);
    const item=record&&person(record.candidateId);
    if (!item || !boardMatches(item)) return '';
    const index=current.stages.findIndex(stage=>stage.id===record.stage), stage=current.stages[index];
    const canContact=canContactInStage(stage,record,item);
    const canComposeEmail=canContact&&stage.channel==='email';
    const editable=data.access.edit&&!item.excluded;
    const decisionStage=isFinalDecisionStage(current.stages,stage);
    const canDecide=editable&&data.access.decide&&decisionStage&&record.outcome==='active'&&!record.pendingRejection;
    const canNotify=canSendRejection(record);
    const evaluateCurrent=editable&&!record.pendingRejection&&canEvaluateStage(stage)&&(!decisionStage||Boolean(stage.criteria?.length));
    const upcoming=editable?current.stages.filter(step=>canReviewUpcomingStage(step,record,current)):[];
    const reviewButton=(step,primary=false)=>'<button type="button" class="button '+(primary?'primary':'secondary compact')+
      '" data-recruit="board-review" data-id="'+esc(step.id)+'" aria-label="'+esc((step.criteria?.length?'تسجيل تقييم':'إضافة ملاحظة')+' · '+stageName(step))+'">'+
      (step.criteria?.length?(primary?'تقييم مرحلتي':'تسجيل تقييم'):'إضافة ملاحظة')+'</button>';
    const reviews=new Map();
    for (const review of record.reviews) {
      if (!reviews.has(review.stage)) reviews.set(review.stage,[]);
      reviews.get(review.stage).push(review);
    }
    const orderedReviews=step=>{
      const ordered=reviews.get(step.id)?.slice().reverse()??[];
      const leading=leadingStageReview(step,ordered);
      const shown=leading?[leading.review,...ordered.filter(review=>review!==leading.review)]:ordered;
      return {leading,evaluation:(shown.length?shown:[null]).map(review=>expandedStageReview(step,review)).join('')};
    };
    const activeReview=stage?orderedReviews(stage):null;
    const activeStage=activeReview?'<details open class="candidate-current-stage" data-review-stage="'+esc(stage.id)+'">'+
      '<summary aria-current="step"><span class="candidate-current-stage-label"><small>المرحلة الحالية</small>'+
      '<strong>'+esc(stageName(stage))+'</strong></span>'+
      (activeReview.leading?'<bdi dir="ltr">'+compactScore(activeReview.leading.score)+'</bdi>':
        stage.criteria?.length?'<span class="candidate-stage-phase">بانتظار التقييم</span>':'')+
      '</summary>'+activeReview.evaluation+
      visitAppointmentSummary(record.stageAppointments?.[stage.id],canContact&&!item.removedFromContactsOn&&stage.channel==='whatsapp')+'</details>':'';
    const positions=current.stages.map((step,i)=>{
      if(i===index)return '';
      const {leading,evaluation}=orderedReviews(step);
      const reviewable=upcoming.includes(step);
      const passed=index>=0&&i<index;
      const communication=step.kind==='communication';
      const completed=Boolean(leading)||(passed&&communication);
      const phase=passed?(communication?'تم الانتقال':'لم يُسجّل تقييم'):
        reviewable?(step.criteria?.length?'متاحة للتقييم':'متاحة للملاحظة'):'قادمة';
      const summary=leading?'<bdi class="candidate-stage-summary-score" dir="ltr">'+compactScore(leading.score)+'</bdi>':
        '<span class="candidate-stage-phase">'+phase+'</span>';
      return '<li class="candidate-timeline-step" data-state="'+(completed?'complete':'later')+'">'+
        '<details class="candidate-stage-accordion" name="candidate-stage-accordion" data-review-stage="'+esc(step.id)+'">'+
        '<summary><span class="candidate-timeline-marker" aria-hidden="true">'+(completed?'✓':numbers.format(i+1))+
        '</span><strong class="candidate-timeline-main">'+esc(stageName(step))+'</strong>'+summary+'</summary>'+evaluation+
        visitAppointmentSummary(record.stageAppointments?.[step.id])+
        (reviewable?'<div class="candidate-stage-review-action">'+reviewButton(step)+'</div>':'')+'</details></li>';
    }).join('');
    const path=positions?'<details class="candidate-path"><summary><strong>عرض مسار الترشيح</strong>'+
      (index>=0?'<span>المرحلة '+numbers.format(index+1)+' من '+numbers.format(current.stages.length)+'</span>':'')+
      '</summary><ol>'+positions+'</ol></details>':'';
    return '<aside id="recruitment-candidate-popover" popover="auto" class="recruitment-inspector candidate-profile candidate-compact-review" aria-label="بطاقة المرشح">'+
      '<header><strong>بطاقة المرشح</strong><button type="button" class="button secondary compact" data-recruit="close-card" aria-label="إغلاق">×</button></header>'+
      '<div class="recruitment-inspector-body"><div class="candidate-profile-identity"><span aria-hidden="true">'+esc([...item.name.trim()][0]||'')+
      '</span><div><h2>'+esc(item.name)+'</h2><p>'+esc(current.job)+'</p></div></div>'+
      '<dl class="candidate-profile-data"><div><dt>الجوال</dt><dd><bdi dir="ltr">'+esc(item.phone||'—')+'</bdi></dd></div>'+
      (item.phone2?'<div><dt>الجوال ٢</dt><dd><bdi dir="ltr">'+esc(item.phone2)+'</bdi></dd></div>':'')+
      '<div><dt>المدينة</dt><dd>'+esc(item.city||'—')+'</dd></div>'+
      '<div><dt>المصدر</dt><dd>'+esc(contactSources(item))+'</dd></div></dl>'+
      (record.pendingRejection?'<p class="hint">'+rejectionMarker+' '+rejectionLabel+'</p>':'')+activeStage+path+'</div>'+
      '<footer class="recruitment-inspector-actions">'+
      (canNotify?button('رسالة الاستبعاد عبر واتساب','board-rejection-message',true):canDecide?button('النتيجة','board-decision',true)+(evaluateCurrent?reviewButton(stage):''):
        canComposeEmail?button('إعداد الإرسال','board-contact',true):
        evaluateCurrent?button(stage?.criteria?.length?'تسجيل تقييم':'إضافة ملاحظة','board-review',true):
        upcoming.length===1?reviewButton(upcoming[0],true):'')+
      button('تفاصيل المرشح','board-details',!(canNotify||canDecide||canComposeEmail||evaluateCurrent||upcoming.length===1))+'</footer></aside>';
  };
  async function recordBoardAttendance(control) {
    const current=campaign(), item=person(control.dataset.id);
    const member=item&&current?.members.find(row=>row.candidateId===item.id);
    const index=current?.stages.findIndex(step=>step.id===member?.stage)??-1;
    const stage=current?.stages[index], next=current?.stages[index+1];
    if(!member||!next||stage?.channel!=='whatsapp'||item.removedFromContactsOn||!canContactInStage(stage,member,item))return;
    const status=control.closest('.recruitment-visit-row').querySelector('[data-visit-attendance-status]');
    if(writes||movePending||routinePending||bulkPending||reordering){
      status.textContent='انتظر تأكيد التعديل الجاري ثم حاول مجددًا.';
      return;
    }
    const finish=beginSaveControl(control);
    if(!finish)return;
    const id=control.dataset.attendanceId??=crypto.randomUUID();
    status.textContent='جارٍ تسجيل الحضور…';
    writes++;
    try {
      data=await api({operation:'record-visit-attendance',version:data.version,id,
        campaignId:current.id,candidateId:item.id,stageId:stage.id,nextStageId:next.id});
    } catch(error) {
      const latest=await api(undefined,item.id).catch(()=>null);
      const stored=latest?.campaigns.find(entry=>entry.id===current.id)?.members.find(entry=>entry.candidateId===item.id);
      if(stored?.visitResponse?.id!==id){
        if(latest)data=latest;
        const message=latest
          ? (error.status>=400&&error.status<500?error.message:'تعذّر تسجيل الحضور. حاول مرة أخرى.')
          : 'تعذّر تأكيد تسجيل الحضور. تحقق من الاتصال ثم حاول مرة أخرى.';
        if(stored&&stored.stage!==stage.id&&host.isConnected&&campaignId===current.id){
          moveFeedback={campaignId:current.id,text:message,failed:true};
          draw();
        }else status.textContent=message;
        return;
      }
      data=latest;
    } finally {
      writes--;
      finish();
    }
    void refreshNotices?.();
    if(host.isConnected&&campaignId===current.id){
      moveFeedback={campaignId:current.id,text:'تم تسجيل الحضور. انتقل المرشح إلى '+stageName(next)+' وبدأت مهلة الرد.'};
      draw();
    }
  }
  async function saveStageAppointment(item,current,stage,date,time) {
    if (!date || !time) throw Error('حدد تاريخ الزيارة ووقتها.');
    if (writes || movePending || routinePending || bulkPending || reordering)
      throw Error('انتظر تأكيد التعديل الجاري ثم حاول مجددًا.');
    try {
      await update({operation:'save-stage-appointment',campaignId:current.id,candidateId:item.id,stageId:stage.id,date,time});
    } catch(error) {
      if(error instanceof TypeError || error.name==='TimeoutError')
        throw Error('تعذّر تأكيد حفظ الموعد. تحقق من الاتصال وحاول مرة أخرى.');
      throw error;
    }
    return campaign()?.members.find(member=>member.candidateId===item.id)?.stageAppointments?.[stage.id];
  }
  function editBoardAppointment(control) {
    const current=campaign(), item=person(boardId);
    const member=item&&current?.members.find(row=>row.candidateId===item.id);
    const stage=current?.stages.find(step=>step.id===member?.stage);
    if (!item || !member || stage?.channel!=='whatsapp' || !canContactInStage(stage,member,item)) return;
    const appointment=member.stageAppointments?.[stage.id];
    const slot=control.closest('.recruitment-visit-appointment');
    const before=slot.innerHTML;
    slot.classList.add('is-editing');
    slot.innerHTML='<form>'+visitAppointmentFields(appointment,true)+
      '<p class="hint">بتوقيت السعودية</p><div class="visit-appointment-actions">'+
      '<button type="submit" class="button primary compact">حفظ الموعد</button>'+
      '<button type="button" class="button secondary compact" data-cancel-appointment>إلغاء</button></div><p role="alert"></p></form>';
    const form=slot.querySelector('form');
    form.querySelector('[data-cancel-appointment]').onclick=()=>{
      slot.classList.remove('is-editing');
      slot.innerHTML=before;
      slot.querySelector('button').focus();
    };
    form.onsubmit=async event=>{
      event.preventDefault();
      const finish=beginSaveControl(event.submitter);
      if (!finish) return;
      const cancel=form.querySelector('[data-cancel-appointment]');
      cancel.disabled=true;
      const status=form.querySelector('[role=alert]');
      status.textContent='جارٍ حفظ الموعد…';
      try {
        await saveStageAppointment(item,current,stage,form.elements.visitDate.value,form.elements.visitTime.value);
        if (host.isConnected && campaignId===current.id) draw();
      } catch(error) { status.textContent=error.message; }
      finally { cancel.disabled=false; finish(); }
    };
    form.elements.visitDate.focus({preventScroll:true});
  }
  function composeStageMessage(item,current,stage) {
    const next=current.stages[current.stages.findIndex(step=>step.id===stage.id)+1];
    const channel=stageChannels[stage.channel];
    const whatsapp=stage.channel==='whatsapp';
    const whatsappWeb=whatsapp&&!isMobileDevice();
    const recipient=whatsapp?item.phone: item.email?.trim();
    const destination=whatsapp?phoneKey(recipient):recipient;
    const hasAddress=whatsapp?/^[1-9]\d{7,14}$/.test(destination):/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destination??'');
    const template=stage.messageTemplate??'';
    const templateLanguage=/[\u0600-\u06ff]/u.test(template.replace(/\{\{[^}]+\}\}/g,''))?'ar':'en';
    const initial=template.replaceAll(stageMessageTokens.name,()=>item.name);
    let appointment=whatsapp?current.members.find(member=>member.candidateId===item.id)?.stageAppointments?.[stage.id]:undefined;
    const links=template.match(/https?:\/\/[^\s]+/g)??[];
    const defaultDrafts={
      ar:['مرحبًا '+item.name+'،\nنرجو زيارة المركز يوم '+stageMessageTokens.date+' الساعة '+stageMessageTokens.time+
        ' لعمل مقابلة عمل أولية.',links.join('\n'),'نرجو إحضار نسخة من السيرة الذاتية.',
        'ملاحظة:\n«في حالة كنت/ي خارج مدينة تبوك حاليًا يرجى إبلاغنا»'].filter(Boolean).join('\n\n'),
      en:['Hello '+item.name+',\nWe would like to invite you to visit our center to complete your application.',links.join('\n')].filter(Boolean).join('\n\n'),
    };
    const drafts=Object.fromEntries(['ar','en'].map(language=>{
      const draft=language===templateLanguage&&template?initial:defaultDrafts[language];
      return [language,appointment?includeVisitAppointment(draft,appointment,language):draft];
    }));
    const selected=template?templateLanguage:'ar';
    const whatsappDrafts='<fieldset class="stage-message-languages"><legend>لغة الإرسال</legend>'+
      [['ar','العربية'],['en','English']].map(([value,title])=>'<label><input type="radio" name="messageLanguage" value="'+value+'"'+
        (value===selected?' checked':'')+'> '+title+'</label>').join('')+'</fieldset>'+
      [['ar','الرسالة بالعربية'],['en','الرسالة بالإنجليزية']].map(([value,title])=>'<label>'+title+
        '<textarea name="message-'+value+'" lang="'+value+'" dir="'+(value==='ar'?'rtl':'ltr')+'" rows="4" maxlength="1300">'+
        esc(drafts[value])+'</textarea></label>').join('');
    let opened=false;
    const dialog=drawer('إرسال عبر '+channel,'<form class="stage-message-form" data-ux-no-draft>'+
      '<div class="stage-message-body">'+nominationIdentity(item,stageName(stage))+
      '<dl class="nomination-data nomination-surface"><div><dt>'+(whatsapp?'رقم واتساب':'البريد الإلكتروني')+'</dt><dd><bdi dir="ltr">'+esc(recipient||'—')+'</bdi></dd></div>'+
      (next?'<div><dt>المرحلة التالية</dt><dd>'+esc(stageName(next))+'</dd></div>':'')+'</dl>'+
      '<div data-message-appointment>'+(appointment?visitAppointmentSummary(appointment):visitAppointmentFields())+
      (whatsapp&&!appointment?'<div class="visit-appointment-actions"><small class="hint">بتوقيت السعودية</small>'+
        '<button type="button" class="button secondary compact" data-save-appointment>حفظ الموعد</button></div>':'')+'</div>'+
      (whatsapp?whatsappDrafts:'<label>رسالة المرشح<textarea name="message" rows="5" maxlength="1000" required>'+esc(initial)+'</textarea></label>')+
      '<p class="hint">'+(!hasAddress?(whatsapp?'أضف رقم الجوال في بيانات المرشح.':'أضف البريد الإلكتروني في بيانات المرشح.'):
        (whatsapp?'أكمل الإرسال في '+(whatsappWeb?'واتساب ويب':'واتساب')+'.':'يفتح تطبيق البريد لإكمال الإرسال.')+
        (next?(whatsapp?' استخدم «حضر» في صف المرشح عند حضوره.':' ينتقل المرشح إلى المرحلة التالية بعد فتح الرسالة.') :''))+'</p></div>'+
      '<footer class="stage-review-footer"><p role="alert"></p><div>'+
      '<button type="submit" class="button primary"'+(hasAddress?'':' disabled')+'>'+(whatsapp?'فتح واتساب':'إرسال عبر '+channel)+'</button></div></footer></form>',
      async(values,form)=>{
        const live=campaign();
        const member=live?.members.find(entry=>entry.candidateId===item.id);
        const candidate=person(item.id);
        const liveIndex=live?.stages.findIndex(step=>step.id===stage.id)??-1;
        const activeStage=live?.stages[liveIndex];
        if(!live||live.id!==current.id||member?.stage!==stage.id||!candidate||
          !canContactInStage(activeStage,member,candidate)||activeStage.channel!==stage.channel||
          live.stages[liveIndex+1]?.id!==next?.id||!opened&&(whatsapp?phoneKey(candidate.phone):candidate.email?.trim())!==destination)
          throw Error('تغيّرت بيانات المرشح. افتح الرسالة من المرحلة الحالية.');
        if(!whatsapp&&next&&(movePending||writes||routinePending||bulkPending||reordering))
          throw Error('انتظر تأكيد التعديل الجاري ثم حاول مجددًا.');
        if(!opened){
          const language=whatsapp?values.get('messageLanguage'):null;
          const draft=String(values.get(whatsapp?'message-'+language:'message')??'').trim().replaceAll(stageMessageTokens.name,()=>candidate.name);
          if (whatsapp && !appointment && (values.get('visitDate') || values.get('visitTime') ||
            draft.includes(stageMessageTokens.date) || draft.includes(stageMessageTokens.time)))
            throw Error('حدد تاريخ ووقت الزيارة واحفظ الموعد قبل فتح واتساب.');
          const message=whatsapp?draft:draft
            .replaceAll(stageMessageTokens.date,dateText(values.get('visitDate')))
            .replaceAll(stageMessageTokens.time,values.get('visitTime')??'');
          if(!message)throw Error('اكتب نص الرسالة.');
          const text=encodeURIComponent(message);
          const url=whatsapp
            ? (whatsappWeb?'https://web.whatsapp.com/send/?phone='+destination+'&text=':'https://wa.me/'+destination+'?text=')+text
            : 'mailto:'+destination.split('@').map(encodeURIComponent).join('@')+'?subject='+encodeURIComponent(stageName(stage))+'&body='+text;
          const target=window.open('about:blank','_blank');
          if(!target)throw Error('اسمح بفتح نافذة جديدة ثم حاول مرة أخرى.');
          target.opener=null;
          target.location.replace(url);
          opened=true;
        }
        if(!whatsapp&&next&&!(await moveCandidates(live,[item.id],next.id,{contactStageId:stage.id}))){
          form.querySelector('button[type=submit]').textContent='إعادة محاولة النقل';
          throw Error('فُتحت نافذة الإرسال. تعذّر تأكيد نقل المرشح.');
        }
      });
    dialog.id='recruitment-stage-message';
    const message=dialog.querySelector('[name=message]');
    const appointmentPanel=dialog.querySelector('[data-message-appointment]');
    if (whatsapp) {
      const save=dialog.querySelector('[data-save-appointment]');
      if (!save) return;
      const form=dialog.querySelector('form');
      const status=form.querySelector('[role=alert]');
      save.onclick=async()=>{
        const finish=beginSaveControl(save);
        if (!finish) return;
        const open=form.querySelector('[type=submit]');
        open.disabled=true;
        status.textContent='جارٍ حفظ الموعد…';
        try {
          appointment=await saveStageAppointment(item,current,stage,form.elements.visitDate.value,form.elements.visitTime.value);
          if (!appointment) throw Error('أعد فتح الرسالة للتحقق من الموعد المحفوظ.');
          for(const language of ['ar','en']){
            const field=form.elements['message-'+language];
            field.value=includeVisitAppointment(field.value,appointment,language);
          }
          appointmentPanel.innerHTML=visitAppointmentSummary(appointment);
          status.textContent='تم حفظ الموعد.';
          if (host.isConnected && campaignId===current.id) draw();
        } catch(error) { status.textContent=error.message; }
        finally { open.disabled=!hasAddress; finish(); }
      };
      return;
    }
    const visit=dialog.querySelector('[data-stage-message-visit]');
    const visitFields=[['date',visit.querySelector('[name=visitDate]')],['time',visit.querySelector('[name=visitTime]')]];
    const sync=()=>{
      for(const [kind,input] of visitFields){
        const used=message.value.includes(stageMessageTokens[kind]);
        input.closest('label').hidden=!used;
        if(input.disabled===used)input.disabled=!used;
        if(input.required!==used)input.required=used;
      }
      visit.hidden=visitFields.every(([,input])=>input.disabled);
    };
    message.addEventListener('input',sync);
    sync();
  }
  function showBoardPopover(anchor,keyboard=false) {
    const id=anchor.dataset.id;
    const wasOpen=anchor.getAttribute('aria-expanded')==='true';
    closeBoardPopover?.();
    if(wasOpen)return;
    boardId=id;
    const current=campaign(), markup=current&&boardPanel(current);
    if(!markup){boardId='';return;}
    host.insertAdjacentHTML('beforeend',markup);
    const panel=host.lastElementChild;
    const events=new AbortController();
    const dismiss=(keepId=false)=>{
      events.abort();
      panel.remove();
      anchor.setAttribute('aria-expanded','false');
      anchor.classList.remove('is-selected');
      if(closeBoardPopover===dismiss){
        closeBoardPopover=undefined;
        if(!keepId)boardId='';
      }
    };
    closeBoardPopover=dismiss;
    const place=event=>{
      if(event?.target instanceof Node&&panel.contains(event.target))return;
      const bounds=anchor.getBoundingClientRect();
      if(!anchor.isConnected||bounds.bottom<=0||bounds.top>=innerHeight||bounds.right<=0||bounds.left>=innerWidth)return dismiss();
      const {width,height}=panel.getBoundingClientRect();
      const gap=8;
      const beside=bounds.left-width-gap>=gap?bounds.left-width-gap:bounds.right+gap;
      panel.style.left=Math.max(gap,Math.min(beside,innerWidth-width-gap))+'px';
      panel.style.top=Math.max(gap,Math.min(bounds.top,innerHeight-height-gap))+'px';
    };
    panel.addEventListener('toggle',event=>{
      if(event.target!==panel)place();
      else if(event.newState==='closed')dismiss();
    },{capture:true,signal:events.signal});
    window.addEventListener('keydown',event=>{
      if(event.key!=='Escape')return;
      const wheel=panel.querySelector('.value-wheel-dialog[open]');
      if(wheel){
        event.preventDefault();
        wheel.close();
        return;
      }
      if(panel.querySelector('[popover]:popover-open'))return;
      event.preventDefault();
      dismiss();
      anchor.focus({preventScroll:true});
    },{capture:true,signal:events.signal});
    window.addEventListener('pointerdown',event=>{
      if(!panel.contains(event.target)&&!anchor.contains(event.target))dismiss();
    },{capture:true,signal:events.signal});
    window.addEventListener('scroll',place,{capture:true,passive:true,signal:events.signal});
    window.addEventListener('resize',place,{signal:events.signal});
    anchor.setAttribute('aria-expanded','true');
    anchor.classList.add('is-selected');
    panel.showPopover({source:anchor});
    place();
    if(keyboard)panel.querySelector('button')?.focus({preventScroll:true});
  }
  async function loadSuggestions() {
    if(!suggestionsOpen || !campaign())return;
    const current=campaignId;
    const page=suggestionPage;
    const key=JSON.stringify([data.version,current,page]);
    if(key===suggestionKey)return;
    suggestionKey=key;
    const request=++suggestionRead;
    suggestionLoading=true;
    suggestionError=false;
    try {
      const result=await readView('suggestions',{campaign:current,page});
      if(request!==suggestionRead)return;
      suggestionResults=result.matches;
      suggestionTotal=result.total;
      suggestionPage=result.page;
      suggestionKey=JSON.stringify([data.version,current,suggestionPage]);
    } catch {
      if(request===suggestionRead)suggestionError=true;
    } finally {
      if(request===suggestionRead&&campaignId===current&&host.isConnected&&suggestionsOpen){
        suggestionLoading=false;
        draw();
      }
    }
  }
  const campaignView = (current,filtersOpen,breadcrumbs) => {
    const matches = suggestionsOpen ? suggestionResults : [];
    const opportunity = !suggestionsOpen ? '' : '<div class="recruitment-opportunity"><section class="card"><h2>معايير الفرصة</h2>'+(data.access.edit?button('معايير الترشيح','scorecard',true):'')+'<p>الفرع · '+esc(current.branch==='all'?'كل الفروع':data.branches.find(branch=>branch.id===current.branch)?.name)+'</p><p>تاريخ الإغلاق · '+esc(dateText(current.deadline))+'</p><p>'+esc(current.criteria || 'جميع المتقدمين المتاحين')+'</p>'+ (current.requirements??[]).map(rule=>'<p>'+esc(scoreText(rule.category,rule.minimum)+(rule.required?' · أساسي':' · تفضيل'))+'</p>').join('')+'</section>'+
      '<section class="card"><h2>أسماء مقترحة من القاعدة</h2>'+
      (suggestionLoading?'<p role="status">جارٍ تحميل الأسماء المقترحة…</p>':suggestionError?'<p role="alert">'+readError+' '+button('إعادة المحاولة','retry-suggestions')+'</p>':'')+
      '<div class="table-wrap"><table><thead><tr><th>الاسم</th><th>المصدر</th><th>سبب الاقتراح</th><th>المرحلة المقترحة</th><th>مرحلة الدخول</th></tr></thead><tbody>'+
      matches.map(({item,stage,matched,missing,checks}) => {
      matched=[...matched,...checks.filter(rule=>rule.passes).map(({category,score})=>scoreText(category,score.value,score.scale))];
      missing=[...missing,...checks.filter(rule=>rule.required&&!rule.passes).map(({category,score,minimum})=>
        score ? scoreText(category,score.value,score.scale)+'، المطلوب '+scoreText(category,minimum) : scoreLabels[category]+' — لا يوجد تقييم')];
      return '<tr><td>'+(data.access.edit?'<input type="checkbox" data-pick="'+esc(item.id)+'" aria-label="تحديد '+esc(item.name)+'"'+(selected.has(item.id)?' checked':'')+'> ':'')+
      '<button type="button" class="table-action" data-recruit="person" data-id="'+esc(item.id)+'"'+englishDescription(item)+'>'+esc(item.name)+englishMarker(item)+'</button></td><td>'+esc(contactSources(item))+
      '</td><td>'+esc(matched.join(' · ') || 'مسجّل في القاعدة')+(missing.length?'<small>يحتاج تحقق: '+esc(missing.join(' · '))+'</small>':'')+'</td><td>'+esc(stageName(stage))+'</td><td>'+(data.access.edit&&selected.has(item.id)?'<select data-entry-stage="'+esc(item.id)+'" aria-label="مرحلة دخول '+esc(item.name)+'">'+options({'':'اختر المرحلة',...Object.fromEntries(current.stages.map(value=>[value.id,stageName(value)]))},selected.get(item.id))+'</select>':'—')+'</td></tr>';
      }).join('')+
      '</tbody></table></div>'+(matches.length||suggestionLoading||suggestionError?'':'<p class="empty">لا توجد أسماء مطابقة.</p>')+
      (suggestionPage>0?button('السابق','previous-suggestions'):'')+((suggestionPage+1)*50<suggestionTotal?button('التالي','next-suggestions'):'')+
      (data.access.edit?button('إضافة المحددين','add',true):'')+'</section></div>';
    const members=new Set(current.members.map(member=>member.candidateId));
    const contacts=data.candidates.filter(item=>members.has(item.id));
    const filterOptions=key=>Object.fromEntries(contacts.filter(item=>lookup(item[key])).map(item=>[lookup(item[key]),item[key]]));
    const activeFilters=Object.values(boardFilters).filter(Boolean).length;
    const filters='<details class="recruitment-campaign-filters"'+(filtersOpen?' open':'')+'><summary>تصفية'+
      (activeFilters?' <span class="recruitment-status">'+numbers.format(activeFilters)+'</span>':'')+'</summary><div class="recruitment-campaign-filter-fields" role="group" aria-label="محددات البحث">'+
      Object.entries(boardFilterLabels).map(([key,label])=>'<label>'+label+'<select data-board-filter="'+key+'">'+
        options({'':'الكل',...filterOptions(key)},boardFilters[key]??'')+'</select></label>').join('')+
      [['minAge','العمر من'],['maxAge','العمر إلى']].map(([key,label])=>'<label>'+label+
        '<input type="number" min="0" step="1" data-board-filter="'+key+'" value="'+esc(boardFilters[key]??'')+'"></label>').join('')+
      button('مسح المحددات','clear-board-filters')+'</div></details>';
    const scale=stageScales.get(current.id)??1;
    const groups=boardGroups(current);
    const firstStage=current.stages[0];
    const branch=current.branch==='all'?'كل الفروع':data.branches.find(item=>item.id===current.branch)?.name||'';
    return '<div class="recruitment-split"><section class="recruitment-workspace recruitment-campaign"><header class="recruitment-campaign-header">'+
      '<div class="recruitment-campaign-identity">'+breadcrumbs+'<div class="recruitment-campaign-title"><h1>'+esc(current.title)+'</h1>'+
      '<p class="hint">'+[current.job,branch].filter(Boolean).map(esc).join(' · ')+'</p></div></div></header>'+
      '<div class="recruitment-campaign-toolbar"><label class="recruitment-campaign-search"><span class="recruitment-search-label">بحث عن مرشح</span>'+
      '<input type="search" name="boardQuery" placeholder="بحث بالاسم أو رقم الجوال"></label>'+
      '<select class="recruitment-campaign-source" data-board-source aria-label="المصدر">'+options({...sourceOptions(),all:'كل المصادر'},boardSource)+'</select>'+filters+
      '<p class="hint recruitment-campaign-count" data-board-result-count role="status">'+resultCount(boardResultCount(groups))+'</p>'+
      '<button type="button" class="button secondary compact recruitment-stage-fit" data-recruit="fit-stages"'+
        (scale===1?' hidden':'')+'>ملاءمة المراحل للعرض</button>'+moveControls()+
      (data.access.edit?'<div class="recruitment-campaign-actions">'+button('تعديل المراحل','stages')+
      button(current.applicationForm?'تعديل نموذج التقديم':'إنشاء نموذج تقديم','edit-application-form')+
      (current.applicationForm?.active?button('نسخ رابط التقديم','copy-application-link'):'')+
      (firstStage?'<button type="button" class="button primary" data-recruit="stage-add-contact" data-id="'+esc(firstStage.id)+'">+ إضافة مرشحين</button>':'')+'</div>':'')+
      '</div>'+opportunity+
      (moveFeedback?.campaignId===current.id?'<p class="recruitment-move-feedback" role="'+(moveFeedback.failed?'alert':'status')+'">'+esc(moveFeedback.text)+'</p>':'')+
      (savedStageReview?'<p class="hint" role="status">'+savedStageReview+'</p>':'')+
      '<div class="recruitment-board" role="region" aria-label="مراحل الترشيح" style="--stage-count:'+
        Math.max(current.stages.length,1)+';--stage-scale:'+scale+'">'+boardMembers(current,groups)+'</div></section></div>';
  };
  function refreshResponseTimers() {
    const now=Date.now()+serverClockOffset;
    for(const timer of host.querySelectorAll('[data-visit-response-due]')){
      const remaining=Date.parse(timer.dataset.visitResponseDue)-now;
      const days=Math.min(visitResponseDurationDays,Math.ceil(remaining/visitResponseDay));
      timer.dataset.tone=remaining<=0?'overdue':days<=visitResponseReminderDays?'soon':'normal';
      timer.textContent=remaining<=0?'متأخر':days===1?'أقل من يوم':days===2?'يومان':
        numbers.format(days)+(days<=10?' أيام':' يومًا');
      const card=timer.closest('button');
      card.setAttribute('aria-description',[
        card.querySelector('.recruitment-language-pending')?.title,
        card.querySelector('.recruitment-stage-progress')?.dataset.stageDescription,
        timer.title,timer.textContent,
      ].filter(Boolean).join(' · '));
    }
  }
  let stageHintTimer, stageHint, stageHintEvents;
  function dismissStageHint() {
    clearTimeout(stageHintTimer);
    stageHintEvents?.abort();
    stageHint?.remove();
    stageHint=undefined;
  }
  host.onpointerover=event=>{
    const square=event.target.closest('[data-stage-detail]');
    if(!square||event.pointerType==='touch'||square.contains(event.relatedTarget))return;
    dismissStageHint();
    stageHintTimer=setTimeout(()=>{
      if(!square.isConnected||!square.matches(':hover'))return;
      const tip=document.createElement('div');
      const title=document.createElement('strong'), detail=document.createElement('span');
      tip.className='recruitment-stage-hint';
      tip.popover='manual';
      tip.role='tooltip';
      title.textContent=square.dataset.stageLabel;
      detail.textContent=square.dataset.stageDetail;
      tip.append(title,detail);
      host.append(tip);
      stageHint=tip;
      tip.showPopover();
      const bounds=square.getBoundingClientRect();
      const x=bounds.left+(bounds.width-tip.offsetWidth)/2;
      const y=bounds.bottom+6+tip.offsetHeight<=innerHeight-6?bounds.bottom+6:bounds.top-tip.offsetHeight-6;
      tip.style.left=Math.max(6,Math.min(x,innerWidth-tip.offsetWidth-6))+'px';
      tip.style.top=Math.max(6,y)+'px';
      stageHintEvents=new AbortController();
      const signal=stageHintEvents.signal;
      window.addEventListener('scroll',dismissStageHint,{capture:true,passive:true,signal});
      window.addEventListener('resize',dismissStageHint,{signal});
      window.addEventListener('keydown',key=>{if(key.key==='Escape')dismissStageHint();},{signal});
    },500);
  };
  host.onpointerout=event=>{
    const square=event.target.closest('[data-stage-detail]');
    if(square&&!square.contains(event.relatedTarget))dismissStageHint();
  };
  function draw() {
    dismissStageHint();
    clearInterval(responseClock);
    closeBoardPopover?.(true);
    closeMoveMenu?.();
    const filtersOpen=host.querySelector('.recruitment-campaign-filters')?.open;
    const contactCount = numbers.format(data.contactCount);
    const home = '<div class="settings-grid recruitment-home">'+[
      ['pool','جهات الاتصال','جدارات · تمهير · أخرى'],
      ['campaigns','الترشيحات','إنشاء ترشيح ومتابعة مراحله'],
      ['criteria','معايير الاختيار','المعايير المستخدمة في الترشيحات'],
      ['forms','نماذج التقديم','إنشاء رابط تقديم للمتقدمين'],
    ].map(([id,title,description])=>'<button type="button" class="settings-tile" data-recruit="mode" data-id="'+id+'"'+
      (id==='pool'?' aria-description="إجمالي جهات الاتصال '+contactCount+'"':'')+'><span><strong>'+title+'</strong><span class="hint">'+
      esc(description)+'</span></span>'+(id==='pool'?'<bdi class="recruitment-contact-count" aria-hidden="true">'+contactCount+'</bdi>':'')+
      '</button>').join('')+'</div>';
    const section = {pool:'جهات الاتصال',campaigns:'الترشيحات',criteria:'معايير الاختيار',forms:'نماذج التقديم'}[mode];
    const current = mode==='campaigns' ? campaign() : null;
    if(current&&suggestionsOpen)void loadSuggestions();
    if(mode==='campaigns'&&campaignId&&!current)void ensureCampaign();
    const campaignStatus=mode==='campaigns'&&campaignId&&!current
      ? campaignLoad?.failed
        ? '<p role="alert">'+readError+' '+button('إعادة المحاولة','retry-campaign')+'</p>'
        : '<p role="status">جارٍ تحميل الترشيح…</p>'
      : '';
    const divider = '<span aria-hidden="true">‹</span>';
    const back = section ? '<nav class="recruitment-breadcrumbs" aria-label="مسار التوظيف">' +
      '<button type="button" data-recruit="home">التوظيف</button>' + divider +
      (current ? '<button type="button" data-recruit="back">الترشيحات</button>' :
        '<span aria-current="page">'+esc(section)+'</span>') +
      '</nav>' : '';
    const activeCriteria=(data.criteriaLibrary??[]).filter(item=>!item.archived);
    const criteria = '<section class="card recruitment-criteria-page"><header class="recruitment-criteria-heading"><div>'+
      '<h2>معايير الاختيار</h2><p class="hint">درجة كل معيار من ١٠.</p></div>'+
      (data.access.edit?'<div class="recruitment-criteria-actions">'+button('إضافة معيار','add-criterion',true)+
        button('تعديل الملاحظات','edit-criteria')+'</div>':'')+'</header>'+
      (data.criteria?'<p class="recruitment-criteria-notes">'+esc(data.criteria)+'</p>':'')+
      (activeCriteria.length?'<ul class="recruitment-criteria-list">'+
      activeCriteria.map(item=>'<li><span>'+esc(item.label)+'</span>'+
        (data.access.edit?'<button type="button" class="button secondary compact" data-recruit="delete-criterion" data-id="'+esc(item.id)+
          '" aria-label="حذف معيار '+esc(item.label)+'">×</button>':'')+'</li>').join('')+'</ul>':
        '<p class="hint">لا توجد معايير اختيار.</p>')+'</section>';
    host.classList.toggle('is-campaign-board',Boolean(current));
    host.innerHTML = (current?'':back)+
      (mode==='landing'?home:mode==='criteria'?criteria:mode==='pool'?pool():mode==='forms'?applicationFormCards(data.campaigns,data.access.edit,companyPrefix,applicationFormFeedback):current?campaignView(current,filtersOpen,back):campaignStatus+list())+'<p role="alert" data-recruit-error></p>';
    savedStageReview='';
    const input = host.querySelector('[name=query]');
    if (input) {
      input.value = query;
      input.oninput = () => {
        if (query === input.value) return;
        query = input.value;
        contactPage=0;
        clearContactSelection();
        requestContactPage(200);
      };
      syncContactSelection();
      requestContactPage();
    }
    const boardInput=host.querySelector('[name=boardQuery]');
    if(boardInput){
      boardInput.value=boardQuery;
      boardInput.oninput=()=>{
        closeBoardPopover?.();
        boardQuery=boardInput.value;
        const groups=boardGroups(current);
        host.querySelector('[data-board-result-count]').textContent=resultCount(boardResultCount(groups));
        host.querySelector('.recruitment-board').innerHTML=boardMembers(current,groups);
        refreshResponseTimers();
        syncMoveSelection(current,groups);
      };
      refreshResponseTimers();
      responseClock=setInterval(()=>{
        if(!host.isConnected){clearInterval(responseClock);return;}
        if(!document.hidden)refreshResponseTimers();
      },60_000);
      syncMoveSelection(current,boardGroups(current));
      const moveMenu=host.querySelector('#recruitment-move-menu');
      if(moveMenu){
        const trigger=host.querySelector('[data-board-move-trigger]');
        moveMenu.addEventListener('beforetoggle',event=>{
          if(event.newState==='closed'){closeMoveMenu?.();return;}
          const actions=new AbortController();
          closeMoveMenu=()=>{actions.abort();closeMoveMenu=undefined;};
          window.addEventListener('hashchange',closeMoveMenu,{once:true,signal:actions.signal});
          window.addEventListener('keydown',key=>{
            if(key.key!=='Escape')return;
            if(!moveMenu.matches(':popover-open')){closeMoveMenu?.();return;}
            key.preventDefault();
            moveMenu.hidePopover();
            trigger.focus({preventScroll:true});
          },{capture:true,signal:actions.signal});
        });
        if(!CSS.supports('position-area:block-end'))moveMenu.addEventListener('toggle',event=>{
          if(event.newState!=='open')return;
          const anchor=trigger.getBoundingClientRect();
          const {width,height}=moveMenu.getBoundingClientRect();
          const top=anchor.bottom+height+6<=innerHeight?anchor.bottom+6:anchor.top-height-6;
          moveMenu.style.inset=Math.max(6,top)+'px auto auto '+Math.max(6,Math.min(anchor.right-width,innerWidth-width-6))+'px';
          moveMenu.style.margin='0';
        });
      }
      if(boardId&&!selectingMove&&!movePending){
        const anchor=host.querySelector('[data-recruit=board-card][data-id="'+CSS.escape(boardId)+'"]');
        if(anchor)showBoardPopover(anchor);
        else boardId='';
      }
    }
    const add = host.querySelector('[data-recruit=add]');
    if(add) add.disabled = !selected.size || [...selected.values()].some(stage=>!stage);
  }
  host.onchange = event => {
    const input=event.target;
    if (input.matches('[data-contact-pick],[data-contact-pick-page]')) {
      const ids=input.hasAttribute('data-contact-pick-page')
        ? [...host.querySelectorAll('[data-contact-pick]')].map(control=>control.dataset.contactPick) : [input.dataset.contactPick];
      for(const id of ids) if(input.checked!==selectAllMatching)contactSelection.add(id);else contactSelection.delete(id);
      syncContactSelection();
      return;
    }
    if(input.matches('[data-board-move-pick],[data-board-select-all]')){
      const current=campaign(), groups=boardGroups(current);
      if(input.matches('[data-board-select-all]')){
        moveSelection.clear();
        if(input.checked)for(const {member} of boardEntries(groups))if(!member.pendingRejection)moveSelection.add(member.candidateId);
      }else if(input.checked){
        closeBoardPopover?.();
        selectingMove=true;
        moveSelection.add(input.value);
      }else{
        moveSelection.delete(input.value);
        if(!moveSelection.size)clearMoveSelection();
      }
      syncMoveSelection(current,groups);
      return;
    }
    if (input.matches('[data-contact-source-filter],[data-city-filter]')) {
      const changingSource=input.hasAttribute('data-contact-source-filter');
      if(changingSource)contactSource=input.value;else city=input.value;
      contactPage=0;
      clearContactSelection();
      if(changingSource&&contactId){
        contactId='';
        draw();
        host.querySelector('[data-contact-source-filter]')?.focus({preventScroll:true});
      } else requestContactPage();
      return;
    }
    if(input.matches('[data-board-source]')) { boardSource=input.value; draw(); return; }
    if(input.matches('[data-board-filter]')) {
      boardFilters[input.dataset.boardFilter]=input.value;
      draw();
      host.querySelector('[data-board-filter="'+input.dataset.boardFilter+'"]')?.focus();
      return;
    }
    const {pick,entryStage} = input.dataset;
    if (pick) {
      if (event.target.checked) selected.set(pick,'');
      else selected.delete(pick);
      draw();
      host.querySelector(event.target.checked?'[data-entry-stage="'+CSS.escape(pick)+'"]':'[data-pick="'+CSS.escape(pick)+'"]')?.focus();
    } else if (entryStage) {
      selected.set(entryStage,event.target.value);
      host.querySelector('[data-recruit=add]').disabled=!selected.size || [...selected.values()].some(stage=>!stage);
    }
  };
  const form = (html, label='حفظ') => '<form>'+html+'<p role="alert"></p>'+submit(label)+'</form>';
  const contactActionLabels={'do-not-contact':'عدم التواصل','move-to-tab':'نقل إلى تبويب','add-to-campaign':'إضافة إلى ترشيح'};
  async function saveContactSelection(action,selection,values,version) {
    const fields=Object.fromEntries(values);
    bulkPending=true;
    bulkFeedback=null;
    syncContactSelection();
    try {
      const result=await api({operation:'bulk-contacts',action,selection,version,...fields});
      const {bulkResult,...confirmed}=result;
      data=confirmed;
      clearContactSelection();
      const {changed,already,blocked}=bulkResult;
      const message=action==='move-to-tab'?'تم نقل ':action==='add-to-campaign'?'تمت إضافة ':'تم تحديث حالة التواصل لـ ';
      const details=[];
      if(already)details.push(numbers.format(already)+(action==='add-to-campaign'?' مضافة مسبقًا':action==='move-to-tab'?' في التبويب مسبقًا':' عليها «عدم التواصل» مسبقًا'));
      if(blocked)details.push(numbers.format(blocked)+' غير متاحة للترشيح');
      bulkFeedback={message:(changed?message+numbers.format(changed)+' جهة.':'لم تتغير أي جهة.')+
        (details.length?' '+details.join('، ')+'.':'')};
    } catch(error) {
      const refreshed=await api().catch(()=>null);
      if(refreshed)data=refreshed;
      bulkFeedback={error:true,action,fields,message:error.status?error.message:'لم يصل تأكيد الحفظ. راجع النتائج قبل إعادة المحاولة.'};
    } finally {
      bulkPending=false;
      if(host.isConnected)draw();
    }
  }
  function confirmContactAction(action) {
    const countSelected=contactSelectionCount();
    if(!data.access.edit || bulkPending || contactLoading || contactError || !countSelected || !Object.hasOwn(contactActionLabels,action))return;
    const ids=[...contactSelection];
    const selection=selectAllMatching
      ? {count:countSelected,filters:contactFilters(),excludedIds:ids} : {count:countSelected,ids};
    const version=data.version;
    const title=contactActionLabels[action];
    const previous=bulkFeedback?.action===action?bulkFeedback.fields:{};
    const campaigns=action==='add-to-campaign'?data.campaigns.filter(item=>item.deadline>=data.today):[];
    const count=numbers.format(countSelected);
    const fieldMarkup=action==='move-to-tab'
      ? '<label>التبويب المستهدف<select name="source" required>'+emptyChoice+options(sources(),previous.source)+'</select></label>'+
        '<label>تعليق (اختياري)<textarea name="contactNote" dir="auto" maxlength="500" rows="3"></textarea></label>'
      : action==='add-to-campaign'&&campaigns.length
        ? '<label>الترشيح<select name="campaignId" required>'+emptyChoice+
          options(Object.fromEntries(campaigns.map(item=>[item.id,item.title])),previous.campaignId)+'</select></label>'+
          '<label>المرحلة<select name="stage" required disabled>'+emptyChoice+'</select></label>'
        : '';
    const unavailable=action==='add-to-campaign'&&!campaigns.length;
    const descriptions={
      'do-not-contact':'تغيير حالة التواصل لـ '+count+' جهة إلى «عدم التواصل»؟',
      'move-to-tab':'انقل '+count+' جهة مع سجلها إلى التبويب الذي تختاره.',
      'add-to-campaign':'أضف من بين '+count+' جهة محددة. يتجاوز النظام من سبق إضافته ومن لا يمكن التواصل معه.',
    };
    const dialog=drawer(title,'<form class="recruitment-contact-bulk-form" data-ux-no-draft><p data-contact-bulk-description>'+descriptions[action]+'</p>'+fieldMarkup+
      (unavailable?'<p class="hint">لا توجد ترشيحات مفتوحة.</p>':'')+'<p role="alert"></p><div class="recruitment-contact-bulk-dialog-actions">'+
      '<button type="submit" class="button primary"'+(unavailable?' disabled':'')+'>'+title+'</button>'+
      '<button type="button" class="button secondary" data-bulk-cancel>إلغاء</button></div></form>',values=>{
        if(bulkPending||routinePending||movePending||writes)throw Error('انتظر تأكيد التعديل السابق ثم حاول مجددًا.');
        void saveContactSelection(action,selection,values,version);
      });
    dialog.querySelector('[data-bulk-cancel]').onclick=()=>dialog.querySelector('[data-close]').click();
    const tabField=dialog.querySelector('[name=source]');
    if(tabField){
      dialog.querySelector('[name=contactNote]').value=previous.contactNote??'';
      const description=dialog.querySelector('[data-contact-bulk-description]');
      const describe=()=>{
        description.textContent=tabField.value
          ? 'نقل '+count+' جهة اتصال إلى «'+sources()[tabField.value]+'»؟'
          : descriptions[action];
      };
      tabField.addEventListener('change',describe);
      describe();
    }
    const campaignField=dialog.querySelector('[name=campaignId]');
    if(!campaignField)return;
    const syncStages=selectedStage=>{
      const active=campaigns.find(item=>item.id===campaignField.value);
      const stage=dialog.querySelector('[name=stage]');
      stage.innerHTML=emptyChoice+options(Object.fromEntries((active?.stages??[]).map(item=>[item.id,stageName(item)])),selectedStage);
      stage.disabled=!active;
    };
    campaignField.addEventListener('change',()=>syncStages(''));
    syncStages(previous.stage);
  }
  const criterionPicker = current => {
    const selected = new Set((current?.scorecard??[]).map(rule=>rule.id));
    const choices = (data.criteriaLibrary??[]).filter(item=>!item.archived||selected.has(item.id));
    const html = '<fieldset class="recruitment-criteria-picker"><legend>معايير الترشيح</legend>'+
      '<p class="hint">درجة كل معيار من ١٠.</p><div class="recruitment-criteria-grid">'+choices.map(({id,label,archived})=>
        '<label class="recruitment-criterion-option"><input type="checkbox" data-criterion="'+esc(id)+'"'+
        (selected.has(id)?' checked':'')+'><span>'+esc(label)+(archived?' · محذوف من المكتبة':'')+'</span></label>').join('')+
      '</div></fieldset>';
    return {html,read:dialog=>[...dialog.querySelectorAll('[data-criterion]:checked')].map(input=>({id:input.dataset.criterion}))};
  };
  async function openContactEditor(item, control) {
    if(!data.access.edit)return;
    if(control)control.disabled=true;
    let saudiCities;
    try {
      ({saudiCities}=await import('./recruitment-saudi-cities.js'));
    } catch {
      const status=host.querySelector('[data-recruit-error]');
      if(status)status.textContent='تعذر تحميل قائمة المدن. حاول مرة أخرى.';
      return;
    } finally {
      if(control)control.disabled=false;
    }
    if(!host.isConnected||(control&&!control.isConnected))return;
    const sourceId=item?.source??(contactSource==='all'?'jadarat':contactSource);
    const sourceChoices={...sources()};
    if(!Object.hasOwn(sourceChoices,sourceId))sourceChoices[sourceId]=sourceId;
    const owners=Object.fromEntries((data.contactOwners??[]).map(owner=>[owner.id,owner.name]));
    if(item?.contactOwnerId&&!Object.hasOwn(owners,item.contactOwnerId))owners[item.contactOwnerId]='المسؤول السابق';
    const namesByMaritalStatus=maritalChoices(item?.gender??'');
    const maritalValue=Object.keys(namesByMaritalStatus).find(value=>namesByMaritalStatus[value]===item?.maritalStatus)??item?.maritalStatus??'';
    const selectField=(name,choices,label=candidateLabels[name],selected=item?.[name]??'')=>{
      const values=selected&&!Object.hasOwn(choices,selected)?{...choices,[selected]:selected}:choices;
      return '<label>'+label+'<select name="'+name+'">'+emptyChoice+options(values,selected)+'</select></label>';
    };
    const textField=(name,{type='text',required=false,dir='auto',value=item?.[name]??''}={})=>
      '<label>'+candidateLabels[name]+'<input name="'+name+'" type="'+type+'" dir="'+dir+'" maxlength="'+
      (['phone','phone2'].includes(name)?40:200)+'" value="'+esc(value)+'"'+(required?' required':'')+'></label>';
    const cities=item?.city&&!saudiCities.includes(item.city)?[item.city,...saudiCities]:saudiCities;
    const dialog=drawer(item?'تعديل جهة الاتصال':'إضافة شخص','<form class="recruitment-contact-edit-form">'+
      '<div class="recruitment-contact-edit-body">'+
      '<div><details><summary>لصق بيانات جهة اتصال</summary>'+
      '<label>صف البيانات<textarea data-contact-paste rows="3" maxlength="10000" placeholder="الصق صفًا من النموذج أو جدول البيانات"></textarea></label>'+
      '<button type="button" class="button secondary" data-fill-contact>تعبئة الحقول</button></details>'+
      '<p class="hint" role="status" data-contact-paste-status></p></div>'+
      textField('name',{required:true})+textField('nameEn',{dir:'ltr',value:item?.nameEnGenerated?'':item?.nameEn??''})+
      '<p class="hint recruitment-name-hint">اتركه فارغًا لتوليد الاسم من العربية تلقائيًا.</p>'+
      '<label>رقم الهوية<input name="identityNumber" type="text" dir="ltr" inputmode="numeric" maxlength="20" autocomplete="off" value="'+esc(item?.identityNumber??'')+'"></label>'+
      textField('phone',{required:true,type:'tel',dir:'ltr',value:item?.phone||item?.number||''})+
      textField('phone2',{type:'tel',dir:'ltr'})+
      '<div class="recruitment-contact-tab"><label>المصدر<select name="source" required>'+
      options(sourceChoices,sourceId)+'</select></label>'+eligibilityMarkup+'</div>'+
      '<p class="recruitment-other-sources" data-contact-source-note role="status" hidden></p>'+
      '<label>حالة التسجيل<select name="intakeStatus">'+options(intakeStatuses,item?(item.intakeStatus??'pool'):'contact')+'</select></label>'+
      textField('email',{dir:'ltr'})+
      '<div class="recruitment-city-field">'+selectField('city',namedChoices(cities))+
      '<input type="search" data-city-search aria-label="ابحث عن مدينة" placeholder="ابحث عن مدينة"></div>'+
      selectField('nationality',candidateNationalities())+textField('age')+
      selectField('gender',namedChoices(['أنثى','ذكر']))+selectField('maritalStatus',namesByMaritalStatus,candidateLabels.maritalStatus,maritalValue)+
      selectField('drives',namedChoices(['نعم','لا','لدي سائق']))+
      selectField('children',countChoices(20))+selectField('experience',countChoices(60))+
      selectField('employed',yesNo)+selectField('mixedWork',yesNo)+
      textField('specialty')+selectField('language',namedChoices(['مبتدئ','متوسط','متقدم']))+
      selectField('accommodation',yesNo,'هل لدى المتقدم إعاقة؟')+
      (item?textField('availability')+
        '<label>المسؤول<select name="contactOwnerId">'+options({'':'غير مسند',...owners},item.contactOwnerId??'')+'</select></label>'+
        '<label>ملاحظة التواصل<textarea name="contactNote" maxlength="500" rows="3"></textarea></label>'+
        '<label class="recruitment-contact-opt-out"><span>عدم التواصل</span><input type="checkbox" name="doNotContact"'+(item.doNotContact?' checked':'')+'></label>':'')+
      '</div><footer class="recruitment-contact-edit-footer"><p role="alert"></p>'+submit('حفظ')+'</footer></form>',async values=>{
      const details=Object.fromEntries(values);
      const marital=maritalChoices(details.gender);
      if(Object.hasOwn(marital,details.maritalStatus))details.maritalStatus=marital[details.maritalStatus];
      const tamheerEligible=eligibility.read();
      if(item){
        if(details.contactOwnerId===(item.contactOwnerId??''))delete details.contactOwnerId;
        await update({operation:'edit-contact',candidateId:item.id,...details,doNotContact:values.has('doNotContact'),tamheerEligible});
        const destination=person(item.id)?.source;
        if(mode==='pool'&&contactSource!=='all'&&destination&&destination!==item.source){contactSource=destination;contactPage=0;}
      }else{
        await update({operation:'candidate',...details,tamheerEligible});
        if(contactSource!=='all')contactSource=tamheerEligible===undefined?details.source:tamheerEligible?'tamheer':'jadarat';
        contactPage=0;
        query='';
      }
    });
    dialog.id=item?'recruitment-contact-edit':'recruitment-contact-create';
    dialog.classList.add('recruitment-contact-editor');
    bindPastedRecruitmentContact(dialog,numbers);
    const {name,nameEn,source,gender,maritalStatus,city}=dialog.querySelector('form').elements;
    const refreshNameSuggestion=()=>{nameEn.placeholder=recruitmentEnglishName(name.value);};
    name.addEventListener('input',refreshNameSuggestion);
    refreshNameSuggestion();
    const eligibility=bindTamheerEligibility(dialog,source.value);
    source.onchange=()=>eligibility.reset(source.value);
    dialog.querySelector('[data-tamheer-control] [role=switch]').addEventListener('input',()=>{
      source.value=eligibility.read()?'tamheer':'jadarat';
    });
    const phoneNote=dialog.querySelector('[data-contact-source-note]');
    let phoneTimer, phoneRequest;
    for(const phone of dialog.querySelectorAll('[name="phone"],[name="phone2"]'))phone.oninput=()=>{
      clearTimeout(phoneTimer);
      phoneRequest?.abort();
      phoneNote.hidden=true;
      const key=phoneKey(phone.value);
      if(key.length<8)return;
      const request=phoneRequest=new AbortController();
      phoneTimer=setTimeout(async()=>{
        try {
          const {contacts}=await readView('directory',{phone:key},request.signal);
          const present=contacts.find(contact=>contact.id!==item?.id);
          if(request.signal.aborted||!dialog.open||!present)return;
          phoneNote.textContent='رقم الجوال مسجّل مسبقًا في تبويب «'+contactSources(present)+'».';
          phoneNote.hidden=false;
        } catch {}
      },200);
    };
    dialog.addEventListener('close',()=>{clearTimeout(phoneTimer);phoneRequest?.abort();},{once:true});
    gender.onchange=()=>{
      for(const [value,label] of Object.entries(maritalChoices(gender.value)))maritalStatus.querySelector('option[value="'+value+'"]').textContent=label;
    };
    dialog.querySelector('[data-city-search]').oninput=event=>{
      const term=lookup(event.currentTarget.value);
      const selected=city.value;
      const matches=cities.filter(name=>name===selected||lookup(name).includes(term));
      city.innerHTML=emptyChoice+options(namedChoices(matches),selected);
      if(!matches.length)city.options[0].textContent='لا توجد مدينة مطابقة';
    };
  }

  const editEnglishAssessment = item => {
    const assessment=item.englishAssessment;
    const usesCurrentScale=assessment?.scale===englishLevelScale;
    return drawer('تقييم اللغة الإنجليزية',form(
      '<p>'+esc(item.name)+'</p>'+
      (assessment&&!usesCurrentScale?'<p class="hint">التقييم السابق · '+esc(englishScoreLabel(assessment.value))+'</p>':'')+
      '<label>المستوى بعد الاختبار (1–20)<select name="level" required>'+
      emptyChoice+options(scoreChoices.english,usesCurrentScale?String(assessment.value):'')+'</select></label>'
    ),async values=>update({operation:'english-assessment',candidateId:item.id,level:Number(values.get('level')),englishScale:englishLevelScale}));
  };
  const campaignScoreRows = (current,record) => (current?.scorecard??[]).map(rule=>{
      const criterion = data.criteriaLibrary.find(item=>item.id===rule.id);
      const ratings = new Map();
      for(const review of record?.reviews??[]){
        const score = review.criteriaScores?.[rule.id];
        if(Number.isInteger(score)) ratings.set(review.actorId??review.by,{...review,score});
      }
      const reviews = [...ratings.values()];
      const average = reviews.length ? reviews.reduce((sum,review)=>sum+review.score,0)/reviews.length : null;
      return {...rule,criterion,reviews,average};
    });
  const campaignScoreTotal = rows => rows.length && rows.every(row=>row.average!==null)
    ? rows.reduce((sum,row)=>sum+row.average,0)/rows.length : null;
  const scoreNumber = value => new Intl.NumberFormat('ar-SA',{maximumFractionDigits:2}).format(value);
  const campaignScores = (current,record) => {
    const rows=campaignScoreRows(current,record);
    if(!rows.some(row=>row.reviews.length)) return '';
    const number=scoreNumber, total=campaignScoreTotal(rows);
    return '<details class="nomination-disclosure"><summary>ملخص معايير الترشيح'+(total===null?'':' · '+number(total)+' من ١٠')+'</summary>'+
      rows.map(row=>'<details class="nomination-disclosure"><summary>'+esc(row.criterion.label)+' · '+
        (row.average===null?'بانتظار التقييم':number(row.average)+' من ١٠')+'</summary>'+
        (row.addedAt?'<p>أُضيف بعد الإطلاق · '+esc(dateText(row.addedAt))+'</p>':'')+
        row.reviews.map(review=>'<p>'+esc(reviewEvaluator(review))+' · '+number(review.score)+' من ١٠ · '+reviewDate(review)+
          (review.note?'<br>'+esc(review.note):'')+'</p>').join('')+'</details>').join('')+'</details>';
  };
  const compactStageScores = (record,stage) => {
    const rules=stage?.criteria??[];
    if(!rules.length)return '';
    const inStage=record.reviews.filter(review=>review.stage===stage?.id);
    const rows=rules.map(rule=>{
      const latest=new Map();
      for(const review of inStage){
        const criterion=review.stageEvaluation?.find(item=>item.id===rule.id);
        if(criterion)latest.set(review.assessorId??review.actorId??review.by,{...review,score:criterion.stars??10*criterion.points/criterion.maxPoints});
        else if(!review.stageEvaluation?.length&&Number.isInteger(review.criteriaScores?.[rule.id]))
          latest.set(review.assessorId??review.actorId??review.by,{...review,score:review.criteriaScores[rule.id]});
      }
      const reviews=[...latest.values()];
      return {criterion:{label:criterionName(rule.id)},reviews,
        average:reviews.length?reviews.reduce((sum,review)=>sum+review.score,0)/reviews.length:null};
    });
    const total=campaignScoreTotal(rows);
    const done=rows.filter(row=>row.average!==null).length;
    return '<details class="candidate-compact-scorecard"><summary>'+
      '<strong>تقييم المرحلة</strong><bdi>'+(total===null?scoreNumber(done)+' من '+scoreNumber(rows.length)+' مقيمة':scoreNumber(total)+' من ١٠')+'</bdi></summary>'+
      rows.map(row=>'<details class="candidate-compact-score"><summary><span>'+esc(row.criterion.label)+'</span><bdi>'+
        (row.average===null?'—':scoreNumber(row.average)+' من ١٠')+'</bdi></summary>'+
        (row.reviews.length?'<ul>'+row.reviews.map(review=>'<li><b>'+esc(reviewEvaluator(review))+'</b> · '+scoreNumber(review.score)+' من ١٠'+
          (review.note?'<p>'+esc(review.note)+'</p>':'')+'</li>').join('')+'</ul>':'<p class="hint">بانتظار التقييم.</p>')+'</details>').join('')+'</details>';
  };
  const stagePoints = criteria => criteria.reduce(([points,max],criterion)=>[
    points+criterion.points,max+criterion.maxPoints,
  ],[0,0]);
  const stagePointsLabel = ([points,max]) => scoreNumber(points)+' من '+scoreNumber(max);
  const stageEvaluationSummary = record => {
    const latest=new Map();
    for(const review of record?.reviews??[]) {
      if(review.stageEvaluation?.length) latest.set(review.stage,review);
    }
    if(!latest.size)return '';
    const reviews=[...latest.values()];
    const total=stagePoints(reviews.flatMap(review=>review.stageEvaluation));
    return '<details class="nomination-disclosure recruitment-stage-totals"><summary>مجموع المراحل المقيمة · <bdi>'+stagePointsLabel(total)+'</bdi></summary>'+
      '<ul>'+reviews.map(review=>'<li><span>'+esc(review.label||stageNames[review.stage]||'مرحلة سابقة')+
        '</span><bdi>'+stagePointsLabel(stagePoints(review.stageEvaluation))+'</bdi></li>').join('')+'</ul></details>';
  };
  function stageRating(name,label) {
    const titleId='review-rating-'+esc(name);
    const radio=score=>'<input type="radio" name="'+esc(name)+'" value="'+score+
      '" required aria-label="'+numbers.format(score)+' من ١٠"'+(score===0?' hidden':'')+'>';
    return '<fieldset class="stage-review-stars stage-review-criterion" aria-labelledby="'+titleId+'">'+
      '<header><h4 id="'+titleId+'">'+esc(label)+'</h4><output dir="ltr" aria-live="polite">—/10</output></header>'+
      radio(0)+'<div class="stage-review-star-scale">'+
      Array.from({length:10},(_,index)=>'<label>'+radio(index+1)+'<span aria-hidden="true">☆</span></label>').join('')+
      '</div></fieldset>';
  }
  function recordStageReview(item,current,record,stage) {
    const rules=stage.criteria??[];
    const advanceReview=stage.id!==record.stage;
    const criteria=rules.length?'<section class="stage-review-criteria" aria-labelledby="stage-review-criteria-title">'+
      '<h3 id="stage-review-criteria-title">معايير المرحلة</h3>'+rules.map(({id})=>stageRating('points-'+id,criterionName(id))).join('')+'</section>':'';
    const overall=rules.length?'<section class="stage-review-stars stage-review-overall" data-stage-overall aria-live="polite">'+
      stageScoreRow('التقييم العام',null,true)+'</section>':'';
    const dialog=drawer(rules.length?'تسجيل تقييم':'إضافة ملاحظة','<form class="stage-review-form"><div class="stage-review-body"><div class="stage-review-candidate">'+
      '<strong>'+esc(item.name)+'</strong><small>'+esc(stageName(stage))+'</small>'+
      (advanceReview?'<small>تقييم مسبق · المرحلة الحالية: '+esc(stageName(current.stages.find(step=>step.id===record.stage)))+'</small>':'')+
      '<p class="stage-review-evaluator"><small>المقيّم</small><strong>'+esc(signedInEvaluator())+'</strong></p></div>'+criteria+overall+
      '<label><span>'+(rules.length?'ملاحظات التقييم <small class="hint">(اختياري)</small>':'ملاحظة المرحلة')+
      '</span><textarea name="note" maxlength="1000" rows="2"'+(rules.length?'':' required')+'></textarea></label>'+
      '</div><footer class="stage-review-footer"><p role="alert"></p><div>'+submit(rules.length?'حفظ التقييم':'حفظ الملاحظة')+
      (rules.length?'<button type="button" class="button secondary" data-stage-review-reset>إعادة التعيين</button>':'')+'</div></footer></form>',async (values,form)=>{
        form.querySelector('[role=alert]').textContent='';
        const points=Object.fromEntries(rules.map(({id})=>[id,Number(values.get('points-'+id))]));
        const inputs=form.querySelectorAll('input,select,textarea,[data-stage-review-reset]');
        for(const input of inputs)input.disabled=true;
        try {
          await update({operation:'review',campaignId:current.id,candidateId:item.id,stage:record.stage,priority:record.priority,
            outcome:record.outcome,rating:'',note:values.get('note'),
            ...(advanceReview?{evaluationStageId:stage.id}:{}),
            ...(rules.length?{stageCriterionStars:points}:{})});
          savedStageReview=rules.length?'تم حفظ تقييم المرحلة.':'تم حفظ الملاحظة.';
        } catch(error) {
          if(error.name==='TimeoutError'||error instanceof TypeError)throw Error('تعذر تأكيد الحفظ. تحقق من الاتصال وحاول مرة أخرى.');
          throw error;
        } finally {
          for(const input of inputs)input.disabled=false;
        }
      });
    dialog.id='recruitment-stage-review-editor';
    if(!rules.length)return;
    const reviewForm=dialog.querySelector('form');
    const groups=[...reviewForm.querySelectorAll('.stage-review-criterion')];
    const reset=reviewForm.querySelector('[data-stage-review-reset]');
    const paintOverall=()=>{
      const scores=[...reviewForm.querySelectorAll('.stage-review-criterion input:checked')].map(input=>Number(input.value));
      reviewForm.querySelector('[data-stage-overall]').innerHTML=stageScoreRow('التقييم العام',meanScore(scores),true);
      reset.disabled=!scores.length;
    };
    const renderers=groups.map(group=>{
      const stars=[...group.querySelectorAll('.stage-review-star-scale input')];
      const zero=group.querySelector('input[value="0"]');
      const output=group.querySelector('output');
      let selectedScore;
      const render=preview=>{
        const selected=group.querySelector('input:checked')?.value;
        const score=preview??Number(selected??0);
        for(const control of stars){
          const filled=Number(control.value)<=score;
          control.parentElement.classList.toggle('is-filled',filled);
          control.nextElementSibling.textContent=filled?'★':'☆';
        }
        group.classList.toggle('is-previewing',preview!==undefined);
        if(preview===undefined){
          selectedScore=selected;
          output.textContent=(selected??'—')+'/10';
        }
      };
      for(const control of stars){
        control.parentElement.onpointerenter=event=>{
          if(event.pointerType==='mouse'&&!control.disabled)render(Number(control.value));
        };
        control.parentElement.onpointerleave=()=>render();
        control.onchange=()=>{render();paintOverall();};
      }
      if(zero){
        stars[0].onclick=()=>{
          if(selectedScore!=='1')return;
          zero.checked=true;
          render();
          paintOverall();
        };
      }
      return render;
    });
    reset.onclick=()=>{
      reviewForm.querySelector('[role=alert]').textContent='';
      for(const control of reviewForm.querySelectorAll('.stage-review-stars input'))control.checked=false;
      for(const render of renderers)render();
      paintOverall();
      reviewForm.querySelector('.stage-review-star-scale input')?.focus({preventScroll:true});
    };
    reset.disabled=true;
  }
  const nominationInfo=(label,value)=>'<div><dt>'+esc(label)+'</dt><dd><bdi>'+esc(value)+'</bdi></dd></div>';
  const nominationIdentity=(item,subtitle)=>'<div class="nomination-identity"><span class="nomination-avatar" aria-hidden="true">'+
    esc([...item.name.trim()][0]??'')+'</span><div><h3>'+esc(item.name)+'</h3><p class="hint">'+esc(subtitle)+'</p></div></div>';
  const placementLevel=item=>item?.englishAssessment?.scale===englishLevelScale?String(item.englishAssessment.value):'';
  const candidateDetailsProfile=item=>{
    const level=placementLevel(item);
    const legacy=item.englishAssessment&&!level?englishScoreLabel(item.englishAssessment.value,item.englishAssessment.scale):'';
    const optional=Object.entries(candidateLabels).filter(([key])=>
      !['name','phone','city','email'].includes(key)&&item[key]&&(key!=='accommodation'||data.access.edit))
      .map(([key,label])=>nominationInfo(label+(key==='language'?' المصرّح به':''),item[key])).join('');
    return '<dl class="nomination-data nomination-surface">'+nominationInfo('الجوال',item.phone||'—')+
      (item.phone2?nominationInfo('الجوال ٢',item.phone2):'')+
      nominationInfo('البريد الإلكتروني',item.email||'—')+nominationInfo('المدينة',item.city||'—')+
      nominationInfo('المصدر',contactSources(item))+nominationInfo('حالة التواصل',contactStatus(item))+'</dl>'+
      '<section class="nomination-surface candidate-placement"><div class="candidate-placement-row">'+
      '<h3>اختبار تحديد المستوى</h3>'+(data.access.edit?
        '<div class="candidate-placement-value"><select data-placement-level data-ux-no-draft aria-label="اختبار تحديد المستوى، من ١ إلى ٢٠">'+
        '<option value="" disabled'+(level?'':' selected')+'>—</option>'+options(scoreChoices.english,level)+'</select><span>من 20</span></div>':
        '<bdi dir="ltr">'+esc(level?level+'/20':legacy||'—')+'</bdi>')+'</div>'+
      (legacy&&data.access.edit?'<p class="hint" data-former-placement>المقياس السابق · <bdi>'+esc(legacy)+'</bdi></p>':'')+
      (data.access.edit?'<div class="candidate-placement-feedback"><p role="status" data-placement-feedback></p>'+
        '<button type="button" class="button secondary compact" data-placement-retry hidden>إعادة المحاولة</button></div>':'')+'</section>'+
      (optional?'<details class="nomination-disclosure"><summary>بيانات إضافية</summary><dl class="nomination-data">'+optional+'</dl></details>':'')+
      (data.access.edit?'<div class="nomination-profile-actions"><button type="button" class="button secondary" data-intake-edit>تعديل جهة الاتصال</button></div>':'');
  };
  function bindCandidateDetails(dialog,item) {
    dialog.querySelector('[data-intake-edit]')?.addEventListener('click',async()=>{
      await bindSideDrawer(dialog)();
      await openContactEditor(item);
    });
    const select=dialog.querySelector('[data-placement-level]');
    if(!select)return;
    const status=dialog.querySelector('[data-placement-feedback]');
    const retry=dialog.querySelector('[data-placement-retry]');
    const save=async()=>{
      const value=select.value;
      if(!value||select.disabled||value===placementLevel(person(item.id)))return;
      select.disabled=true;
      retry.hidden=true;
      status.setAttribute('role','status');
      status.textContent='جارٍ حفظ المستوى…';
      try {
        await update({operation:'english-assessment',candidateId:item.id,level:Number(value),englishScale:englishLevelScale});
      } catch(error) {
        const latest=await api().catch(()=>null);
        if(latest)data=latest;
        if(placementLevel(person(item.id))!==value){
          status.setAttribute('role','alert');
          status.textContent=error.status?error.message:'تعذّر تأكيد حفظ المستوى. حاول مجددًا.';
          retry.hidden=false;
          return;
        }
      } finally {
        select.disabled=false;
      }
      status.textContent='تم حفظ المستوى.';
      dialog.querySelector('[data-former-placement]')?.remove();
      if(host.isConnected)draw();
    };
    select.onchange=()=>{
      if(select.value===placementLevel(person(item.id))){
        retry.hidden=true;
        status.textContent='';
        return;
      }
      void save();
    };
    retry.onclick=save;
  }
  function showCandidateDetails(item) {
    const initialTab='evaluations';
    const current=campaign();
    const record=current?.members.find(member=>member.candidateId===item.id);
    if(!record)return;
    const activeStage=current.stages.find(stage=>stage.id===record.stage);
    const rules=activeStage?.criteria??[];
    const canEvaluate=data.access.edit&&!item.excluded&&!record.pendingRejection&&canEvaluateStage(activeStage)&&
      (!isFinalDecisionStage(current.stages,activeStage)||rules.length);
    const lastStageReview=record.reviews.findLast(review=>review.stage===record.stage&&review.stageEvaluation?.length);
    const previousPoints=new Map(lastStageReview?.stageEvaluation.map(criterion=>[criterion.id,criterion.points]));
    const legacyScores=rules.map(({id,maxPoints})=>
      '<label>'+esc(criterionName(id))+' <small>من '+scoreNumber(maxPoints)+'</small>'+
      '<input type="number" name="stage-points-'+esc(id)+'" min="0" max="'+maxPoints+'" step="1" required value="'+
      esc(previousPoints.get(id)<=maxPoints?previousPoints.get(id):'')+'"></label>').join('');
    const legacy=canEvaluate?'<details class="nomination-disclosure"><summary>'+(rules.length?'تقييم تفصيلي':'ملاحظة المرحلة')+'</summary><form>'+
      (rules.length?'<div class="nomination-fields">'+
      '<label>نتيجة التقييم<select name="rating">'+options({'':'—','اجتاز':'اجتاز','متقدم':'متقدم','مرتفع':'مرتفع','متوسط':'متوسط','منخفض':'منخفض'},'')+'</select></label>'+
      legacyScores+'</div>':'')+'<label>الملاحظات<textarea name="note" maxlength="1000" rows="2"></textarea></label>'+
      '<p role="alert"></p>'+submit('حفظ التقييم')+'</form></details>':'';
    const reviewList=(campaign,reviews)=>reviews.slice().reverse().map(review=>{
      const step=campaign.stages.find(stage=>stage.id===review.stage)??{id:review.stage,label:review.label};
      const legacySummary=[review.rating,...Object.entries(review.scores??{}).map(([key,value])=>scoreText(key,value,review.englishScale))].filter(Boolean).join(' · ');
      return '<article class="nomination-review-entry"><p class="hint">'+esc(stageName(step))+' · '+reviewDate(review)+
        '</p>'+boardStageReview(step,review)+(legacySummary?'<p>'+esc(legacySummary)+'</p>':'')+'</article>';
    }).join('');
    const oldReviews=history(item.id).filter(({campaign,member})=>campaign.id!==current.id&&member.reviews.length)
      .map(({campaign,member})=>'<details class="nomination-disclosure"><summary>'+esc(campaign.title)+'</summary>'+
        reviewList(campaign,member.reviews)+'</details>').join('');
    const assessment=Object.entries(latestScores(item.id)).map(([key,result])=>
      '<p>'+esc(scoreText(key,result.value,result.scale)+' · '+result.by)+' · '+reviewDate(result)+'</p>').join('');
    const evaluations=(record.reviews.length?reviewList(current,record.reviews):'<p class="hint nomination-surface">لا توجد تقييمات لهذا الترشيح.</p>')+
      compactStageScores(record,activeStage)+campaignScores(current,record)+stageEvaluationSummary(record)+
      (assessment?'<details class="nomination-disclosure"><summary>آخر الدرجات</summary>'+assessment+'</details>':'')+
      (oldReviews?'<h3 class="nomination-subtitle">ترشيحات سابقة</h3>'+oldReviews:'')+legacy;
    const panes={evaluations:['التقييمات',evaluations],profile:['بيانات المرشح',candidateDetailsProfile(item)]};
    const tabs='<nav class="nomination-tabs" aria-label="أقسام تفاصيل المرشح">'+Object.entries(panes).map(([key,[label]])=>
      '<button type="button" data-nomination-tab="'+key+'" aria-controls="nomination-pane-'+key+'" aria-pressed="'+(key===initialTab)+'">'+label+'</button>').join('')+'</nav>';
    const ui=nominationIdentity(item,current.title)+tabs+
      '<div class="nomination-details-body">'+Object.entries(panes).map(([key,[label,html]])=>
        '<section class="nomination-pane" id="nomination-pane-'+key+'" data-nomination-pane="'+key+'" aria-label="'+label+'"'+(key===initialTab?'':' hidden')+'>'+html+'</section>').join('')+'</div>';
    const dialog=drawer('تفاصيل المرشح',ui,canEvaluate?async(values)=>{
      await update({operation:'review',campaignId:current.id,candidateId:item.id,stage:record.stage,priority:record.priority,outcome:record.outcome,
        note:values.get('note')??'',rating:values.get('rating')??'',
        ...(rules.length?{stageScores:Object.fromEntries(rules.map(({id})=>[id,Number(values.get('stage-points-'+id))]))}:{}),
      });
    }:undefined);
    dialog.id='recruitment-nomination-details';
    const tabsInDialog=[...dialog.querySelectorAll('[data-nomination-tab]')];
    for(const tab of tabsInDialog)tab.onclick=()=>{
      for(const other of tabsInDialog)other.setAttribute('aria-pressed',String(other===tab));
      for(const pane of dialog.querySelectorAll('[data-nomination-pane]'))pane.hidden=pane.dataset.nominationPane!==tab.dataset.nominationTab;
      dialog.querySelector('.nomination-details-body').scrollTop=0;
    };
    bindCandidateDetails(dialog,item);
  }
  function openRejectionMessage(item,current,pending) {
    const phone=phoneKey(item.phone);
    const validPhone=/^[1-9]\d{7,14}$/.test(phone);
    let openedText='';
    const dialog=drawer('رسالة الاستبعاد','<form class="stage-message-form" data-ux-no-draft><div class="stage-message-body">'+
      nominationIdentity(item,current.title)+
      '<p class="hint">'+(pending.dueAt?'موعد إرسال الرسالة · '+esc(notificationDateText(pending.dueAt)):'تاريخ أول تقييم غير مسجل')+'</p>'+
      '<label>رقم واتساب <bdi dir="ltr">'+esc(item.phone||'—')+'</bdi></label>'+
      '<label>رسالة الاستبعاد<textarea name="message" dir="auto" rows="11" maxlength="3000" required>'+esc(rejectionTemplate)+'</textarea></label>'+
      (validPhone?'':'<p class="hint">أضف رقم واتساب صالحًا في بيانات المرشح.</p>')+'</div>'+
      '<footer class="stage-review-footer"><p role="alert"></p><p class="hint" role="status" data-rejection-feedback></p><div>'+
      '<button class="button primary" type="button" data-open-whatsapp'+(validPhone?'':' disabled')+'>فتح واتساب</button>'+
      '<button class="button secondary" type="submit" disabled>تأكيد الإرسال</button></div></footer></form>',async(values,form)=>{
        if(!openedText||openedText!==values.get('message').trim())throw Error('افتح الرسالة في واتساب أولًا.');
        const message=form.elements.message, open=form.querySelector('[data-open-whatsapp]');
        const status=form.querySelector('[data-rejection-feedback]');
        form.querySelector('[role=alert]').textContent='';
        status.textContent='جارٍ تسجيل الإرسال…';
        message.disabled=open.disabled=true;
        try {
          try{await update({operation:'confirm-rejection-notice',campaignId:current.id,candidateId:item.id,message:openedText});}
          catch(error){
            if(error.status&&error.status<500)throw error;
            const latest=await api(undefined,item.id).catch(()=>null);
            if(!latest?.campaigns.find(entry=>entry.id===current.id)?.removedMembers?.some(entry=>
              entry.candidateId===item.id&&entry.rejectionNotice?.message===openedText&&!entry.pendingRejection))
              throw Error('تعذّر تأكيد تسجيل الإرسال. حاول مجددًا من هنا.');
            data=latest;
          }
          showDecidedContact(item);
        }finally{message.disabled=open.disabled=false;status.textContent='';}
      });
    dialog.id='recruitment-stage-message';
    const form=dialog.querySelector('form'),message=form.elements.message,confirm=form.querySelector('[type=submit]');
    const error=form.querySelector('[role=alert]'),status=form.querySelector('[data-rejection-feedback]');
    message.oninput=()=>{confirm.disabled=!openedText||message.value.trim()!==openedText;error.textContent='';if(confirm.disabled)status.textContent='';};
    form.querySelector('[data-open-whatsapp]').onclick=()=>{
      const text=message.value.trim();
      if(!text){error.textContent='اكتب نص الرسالة.';message.focus();return;}
      const target=window.open('about:blank','_blank');
      if(!target){error.textContent='اسمح بفتح نافذة جديدة ثم حاول مرة أخرى.';return;}
      target.opener=null;
      const url=isMobileDevice()?'https://wa.me/'+phone+'?text=':'https://web.whatsapp.com/send/?phone='+phone+'&text=';
      target.location.replace(url+encodeURIComponent(text));
      openedText=text;
      error.textContent='';
      status.textContent='بعد إرسال الرسالة في واتساب اضغط تأكيد الإرسال.';
      confirm.disabled=false;
    };
    form.addEventListener('recruitment-save-finished',()=>void refreshNotices?.());
  }
  function showDecidedContact(item) {
    clearMoveSelection();clearContactSelection();
    mode='pool';campaignId=boardId='';campaignLoad=null;
    query=city='';contactPage=0;contactReadKey='';
    contactSource=person(item.id)?.source??'all';
    contactId=item.id;cardTab='campaigns';
  }
  function openNominationDecision(item,current) {
    const canHire=data.access.hire&&(!data.access.hireBranches||current.branch==='all'||data.access.hireBranches.includes(current.branch));
    const decisions={excluded:outcomes.excluded,...(canHire?nominationHireOptions:{})};
    let staffDraftId;
    const dialog=drawer('النتيجة','<form class="stage-review-form" data-ux-no-draft><div class="stage-review-body">'+
      '<div class="stage-review-candidate"><strong>'+esc(item.name)+'</strong><small>'+esc(current.title)+'</small></div>'+
      '<label>النتيجة<select name="outcome" required><option value="" selected disabled>قيد الترشيح</option>'+options(decisions)+'</select></label>'+
      '<label data-exclusion-reason hidden>سبب الاستبعاد<select name="exclusionReason" disabled>'+emptyChoice+options(nominationExclusionReasons)+'</select></label>'+
      '<label>ملاحظات <small class="hint">(اختياري)</small><textarea name="decisionNote" dir="auto" maxlength="1000" rows="3"></textarea></label></div>'+
      '<footer class="stage-review-footer"><p role="alert"></p><p class="hint" role="status" data-decision-status></p><div>'+submit('حفظ')+'</div></footer></form>',async(values,form)=>{
        const choice=values.get('outcome');
        const result=choice==='excluded'?'excluded':'hired';
        const hireType=result==='hired'?choice:undefined;
        const exclusionReason=values.get('exclusionReason')??undefined;
        const decisionNote=values.get('decisionNote').trim();
        const {outcome,exclusionReason:reason,decisionNote:note}=form.elements;
        const status=form.querySelector('[data-decision-status]');
        form.querySelector('[role=alert]').textContent='';
        status.textContent='جارٍ حفظ النتيجة…';
        outcome.disabled=reason.disabled=note.disabled=true;
        try {
          try {
            await update({operation:'finalize-nomination',campaignId:current.id,candidateId:item.id,outcome:result,exclusionReason,hireType,decisionNote});
          } catch(error) {
            if(error.status && error.status<500)throw error;
            const latest=await api(undefined,item.id).catch(()=>null);
            const saved=latest?.campaigns.find(entry=>entry.id===current.id);
            const pending=saved?.members?.find(entry=>entry.candidateId===item.id)?.pendingRejection;
            const retained=result==='excluded'&&pending?.exclusionReason===exclusionReason&&pending?.decisionNote===decisionNote;
            if(!retained&&(!saved?.removedMembers?.some(entry=>entry.candidateId===item.id&&entry.outcome===result&&
              entry.exclusionReason===exclusionReason&&entry.hireType===hireType&&(entry.decisionNote??'')===decisionNote)||
              saved.members.some(entry=>entry.candidateId===item.id))){
              throw Error('تعذّر تأكيد حفظ النتيجة. تحقق من الاتصال وحاول مرة أخرى.');
            }
            data=latest;
          }
          if(!host.isConnected)return;
          staffDraftId=result==='hired'?data.campaigns.find(entry=>entry.id===current.id)?.removedMembers?.findLast(entry=>
            entry.candidateId===item.id&&entry.hireType===hireType)?.staffDraftId:undefined;
          if(staffDraftId)return;
          const pending=campaign()?.members.find(entry=>entry.candidateId===item.id)?.pendingRejection;
          if(!pending)showDecidedContact(item);
        } finally {
          outcome.disabled=note.disabled=false;
          reason.disabled=result!=='excluded';
          status.textContent='';
        }
      });
    dialog.id='recruitment-nomination-decision';
    dialog.querySelector('form').addEventListener('recruitment-save-finished',()=>{
      if(staffDraftId)void openStaffDraft(staffDraftId);
      void refreshNotices?.();
    });
    const outcome=dialog.querySelector('[name=outcome]');
    const reason=dialog.querySelector('[name=exclusionReason]');
    const save=dialog.querySelector('[type=submit]');
    save.disabled=true;
    outcome.onchange=()=>{
      const excluded=outcome.value==='excluded';
      reason.closest('label').hidden=!excluded;
      reason.required=excluded;
      reason.disabled=!excluded;
      save.disabled=!outcome.value;
      dialog.querySelector('[role=alert]').textContent='';
    };
  }
  const openImport = () => {
    const initialSource = contactSource==='all' ? '' : contactSource;
    let source = initialSource;
    const batchSize=100, previewSize=10;
    let rows={fresh:[],existing:[]}, entries=[], revision=0, importing=false, group='fresh', page=0, duplicates=0;
    let importDirectory, directoryError=false;
    const checked=new Map(), settled=new Set();
    const dialog=drawer('استيراد جهات الاتصال','<form>'+
      '<fieldset class="recruit-import-controls"><div class="recruit-import-setup"><label>التبويب المستهدف<select name="source" required>'+
      options({'':'اختر المصدر',...sources()},initialSource)+'</select></label>'+
      '<div data-import-upload'+(!source?' hidden':'')+'><label>ملفات جهات الاتصال<span class="recruit-import-file-control">'+
      '<span class="recruit-import-file-action">اختيار الملفات</span><bdi data-import-file-count>لم تُحدد ملفات</bdi>'+
      '<input type="file" accept=".xlsx,.csv,.tsv" aria-label="اختيار ملفات جهات الاتصال" multiple required></span></label>'+
      '<a href="/recruitment-contacts-template.xlsx" data-import-template data-download-template'+(!source||importTemplateHeaders[source]?' hidden':'')+' download="قالب جهات الاتصال.xlsx">تنزيل قالب Excel</a></div></div>'+
      '<details class="recruit-import-mapping" data-import-settings hidden><summary>الملفات ومطابقة الأعمدة</summary>'+
      '<div data-import-file-picker hidden></div><div data-import-files></div></details>'+
      '<div data-import-results></div></fieldset>'+
      '<footer class="recruit-import-footer"><p role="alert"></p><p role="status" data-import-progress hidden></p>'+
      '<div><span data-import-selection role="status"></span>'+submit('حفظ المحدد')+'</div></footer></form>',saveImport);
    dialog.classList.add('recruit-import-drawer');
    const sourcePicker=dialog.querySelector('[name=source]'), upload=dialog.querySelector('[data-import-upload]');
    const template=dialog.querySelector('[data-import-template]');
    const input=dialog.querySelector('[type=file]'), filePicker=dialog.querySelector('[data-import-file-picker]'),
      filePanels=dialog.querySelector('[data-import-files]'),
      results=dialog.querySelector('[data-import-results]'),
      error=dialog.querySelector('[role=alert]'), save=dialog.querySelector('[type=submit]');
    const importSettings=dialog.querySelector('[data-import-settings]');
    const fileCount=dialog.querySelector('[data-import-file-count]');
    const controls=dialog.querySelector('.recruit-import-controls');
    const dismiss=dialog.querySelector('[data-close]');
    const progress=dialog.querySelector('[data-import-progress]');
    const selection=dialog.querySelector('[data-import-selection]');
    const syncSave=()=>{save.disabled=!importDirectory||entries.some(entry=>entry.loading)||!checked.size;};
    save.form.addEventListener('recruitment-save-finished',syncSave);
    const preventDismissDuringImport=event=>{
      if(!importing||(event.type==='click'&&event.target!==dialog))return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    dialog.addEventListener('cancel',preventDismissDuringImport,true);
    dialog.addEventListener('click',preventDismissDuringImport,true);

    function settle(row) {
      checked.delete(row.key);
      settled.add(row.key);
    }
    async function reconcileImport() {
      data=await api();
      const existing=await contactsByPhone();
      importDirectory=existing;
      for(const row of checked.values()){
        const contact=existing.get(row.key);
        if(!row.move){
          if(contact) settle(row);
        } else if(contact?.id===row.move.existingContactId && (contact.source??'other')===source){
          settle(row);
        } else if(contact?.id!==row.move.existingContactId || (contact.source??'other')!==row.move.previousSource){
          throw new Error('تغيّر تبويب جهة اتصال أو رقمها. راجع الاختيارات قبل الحفظ.');
        }
      }
    }
    async function saveImport() {
      if(!checked.size) throw new Error('حدد جهات الاتصال للحفظ.');
      const total=checked.size;
      const showProgress=()=>{progress.textContent='تم التأكد من '+numbers.format(total-checked.size)+' من '+numbers.format(total)+' جهة اتصال';};
      importing=true;
      revision++;
      controls.disabled=dismiss.disabled=true;
      error.textContent='';
      progress.hidden=false;
      showProgress();
      let retrying=false;
      try {
        await reconcileImport();
        showProgress();
        while(checked.size){
          const batch=[...checked.values()].slice(0,batchSize);
          try {
            await update({operation:'import',source,rows:batch.map(row=>row.move??row.contact)});
            for(const row of batch) settle(row);
            retrying=false;
          } catch(failure) {
            const previousVersion=data.version;
            const previousCount=checked.size;
            await reconcileImport();
            if(!checked.size) break;
            if(retrying||data.version===previousVersion&&checked.size===previousCount) throw failure;
            retrying=true;
          }
          showProgress();
        }
        if (contactSource!=='all') { contactSource=source; contactPage=0; contactId=''; }
      } catch(failure) {
        throw new Error('المتبقي '+numbers.format(checked.size)+' جهة اتصال. '+failure.message+' يمكنك إعادة محاولة حفظ المتبقي.');
      } finally {
        showProgress();
        importing=false;
        controls.disabled=dismiss.disabled=false;
        if(checked.size) {
          rebuildPreview();
          if(host.isConnected)draw();
        }
      }
    }
    save.disabled=true;
    sourcePicker.onchange=()=>{
      source=sourcePicker.value;
      upload.hidden=!source;
      template.hidden=!source||Boolean(importTemplateHeaders[source]);
      input.value='';
      input.onchange();
    };
    function rebuildPreview() {
      if(!importDirectory){
        results.innerHTML=directoryError
          ? '<p role="alert">'+readError+'</p>'+button('إعادة المحاولة','retry-directory')
          : '<p role="status">جارٍ التحقق من جهات الاتصال الموجودة…</p>';
        results.querySelector('button')?.addEventListener('click',refreshDirectory);
        syncSave();
        return;
      }
      const index=importDirectory;
      const seen=new Set();
      const currentSelection=new Map();
      rows={fresh:[],existing:[]};
      duplicates=0;
      for (const entry of entries) for (const contact of entry.contacts) {
        const key=phoneKey(contact.phone);
        if(settled.has(key)) continue;
        const previous=index.get(key);
        const previousSource=previous?.source??'other';
        if(seen.has(key)||previous&&previousSource===source){
          duplicates++;
          continue;
        }
        seen.add(key);
        const row={key,contact:previous??contact};
        if(previous) row.move={existingContactId:previous.id,previousSource,phone:key};
        rows[row.move?'existing':'fresh'].push(row);
        const selected=checked.get(key);
        if(selected&&selected.move?.existingContactId===row.move?.existingContactId&&
          selected.move?.previousSource===row.move?.previousSource) currentSelection.set(key,row);
      }
      checked.clear();
      for(const [key,row] of currentSelection) checked.set(key,row);
      if(!rows[group].length&&rows[group==='fresh'?'existing':'fresh'].length){
        group=group==='fresh'?'existing':'fresh';
        page=0;
      }
      page=Math.min(page,Math.max(0,Math.ceil(rows[group].length/previewSize)-1));
      drawPreview();
    }
    async function refreshDirectory() {
      directoryError=false;
      rebuildPreview();
      try {importDirectory=await contactsByPhone();}
      catch {directoryError=true;}
      if(dialog.open)rebuildPreview();
    }
    void refreshDirectory();
    function drawPreview() {
      const loading=entries.some(entry=>entry.loading);
      const groupRows=rows[group];
      const pageCount=Math.ceil(groupRows.length/previewSize);
      const canReview=Boolean(rows.fresh.length||rows.existing.length);
      const syncSelection=()=>{
        const bulk=results.querySelector('[data-import-bulk]');
        const groupCount=groupRows.reduce((count,row)=>count+Number(checked.has(row.key)),0);
        if(bulk) {
          bulk.checked=groupCount===groupRows.length;
          bulk.indeterminate=groupCount>0&&groupCount<groupRows.length;
        }
        const moves=[...checked.values()].filter(row=>row.move).length;
        const additions=checked.size-moves;
        selection.textContent=[additions?numbers.format(additions)+' للإضافة':'',moves?numbers.format(moves)+' للنقل':''].filter(Boolean).join(' · ');
        syncSave();
      };
      if(!entries.length){results.replaceChildren();syncSelection();return;}
      const invalid=entries.reduce((total,entry)=>total+entry.invalid,0);
      const failed=entries.filter(entry=>entry.error);
      results.innerHTML=(loading?'<p role="status">جارٍ قراءة الملفات…</p>':'')+
        (entries.length===1&&entries[0].recognized?'<p class="hint recruit-import-summary">تم التعرّف على قالب '+esc(sources()[source])+'.</p>':'')+
        (failed.length?'<ul class="recruit-import-errors">'+failed.map(entry=>'<li><bdi>'+esc(entry.file.name)+'</bdi> · '+esc(entry.error)+'</li>').join('')+'</ul>':'')+
        (duplicates||invalid?'<p class="hint recruit-import-summary">'+
          [duplicates?numbers.format(duplicates)+' مكرر':null,invalid?numbers.format(invalid)+' يحتاج تصحيح':null].filter(Boolean).join(' · ')+'</p>':'')+
        (canReview?'<section class="recruit-import-review" aria-label="مراجعة جهات الاتصال">'+
          '<div class="recruit-import-groups" role="group" aria-label="قوائم الاستيراد">'+
          [['fresh','جهات جديدة'],['existing','موجودة في تبويبات أخرى']].map(([key,label])=>
            '<button type="button" data-import-group="'+key+'" aria-pressed="'+(group===key)+'"'+(!rows[key].length?' disabled':'')+'>'+
              label+' <bdi>'+numbers.format(rows[key].length)+'</bdi></button>').join('')+'</div>'+
          (group==='existing'?'<p class="hint recruit-import-move-hint">تُنقل الجهات المحددة إلى «'+esc(sources()[source])+'» وتبقى البقية في تبويباتها.</p>':'')+
          '<div class="recruit-import-list"><label class="recruit-import-select-all"><input type="checkbox" data-import-bulk'+(loading?' disabled':'')+'> تحديد الكل</label>'+
          groupRows.slice(page*previewSize,(page+1)*previewSize).map(row=>
            '<label class="recruit-import-contact"><input type="checkbox" value="'+esc(row.key)+'" data-import-row'+(checked.has(row.key)?' checked':'')+'>'+
            '<span><strong>'+esc(row.contact.name)+'</strong><bdi>'+esc(row.contact.phone)+'</bdi></span>'+
            (row.move?'<span class="recruit-import-origin">'+esc(contactSources(row.contact))+'</span>':'')+'</label>'
          ).join('')+'</div>'+
          (pageCount>1?'<nav class="recruit-import-pagination" aria-label="صفحات المعاينة"><button type="button" class="button secondary compact" data-prev '+(!page?'disabled':'')+
            '>السابق</button><bdi>'+numbers.format(page+1)+' / '+numbers.format(pageCount)+'</bdi><button type="button" class="button secondary compact" data-next '+
            (page+1>=pageCount?'disabled':'')+'>التالي</button></nav>':'')+'</section>':
          !loading&&!failed.length?'<p class="hint">لا توجد جهات متاحة للإضافة أو النقل.</p>':'');
      for(const button of results.querySelectorAll('[data-import-group]'))button.onclick=()=>{
        if(group===button.dataset.importGroup)return;
        group=button.dataset.importGroup;
        page=0;
        drawPreview();
        results.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
      };
      results.querySelector('[data-prev]')?.addEventListener('click',()=>{page--;drawPreview();});
      results.querySelector('[data-next]')?.addEventListener('click',()=>{page++;drawPreview();});
      const inputs=[...results.querySelectorAll('[data-import-row]')];
      const bulk=results.querySelector('[data-import-bulk]');
      if(bulk) bulk.onchange=()=>{
        for(const row of groupRows){
          if(bulk.checked) checked.set(row.key,row);
          else checked.delete(row.key);
        }
        for(const checkbox of inputs) checkbox.checked=bulk.checked;
        syncSelection();
      };
      inputs.forEach((checkbox,index)=>checkbox.onchange=()=>{
        const row=groupRows[page*previewSize+index];
        if(checkbox.checked) checked.set(row.key,row);
        else checked.delete(row.key);
        syncSelection();
      });
      syncSelection();
    }
    const prepare = (entry, raw, selectedHeader) => {
      const {headingHost,mappingHost}=entry;
      const possibleRows=raw.slice(0,12);
      const filledCells=row=>Array.from(row??[]).filter(value=>String(value??'').trim()).length;
      const detectedHeader=filledCells(raw[0])>1 ? 0 :
        possibleRows.findIndex(row=>new Set(Array.from(row,suggestionHeader).filter(Boolean)).size>=2);
      const headerRow=selectedHeader??Math.max(detectedHeader,0);
      const headers=raw[headerRow]??[];
      if(!headers.length) throw new Error('الورقة فارغة.');
      headingHost.hidden=detectedHeader<=0;
      if(!headingHost.hidden) {
        headingHost.innerHTML='<label>صف العناوين<select>'+options(
          Object.fromEntries(possibleRows.flatMap((row,index)=>filledCells(row)?[[String(index),String(index+1)]]:[])),
          String(headerRow))+'</select></label>';
        headingHost.querySelector('select').onchange=event=>{
          entry.revision++;
          prepare(entry,raw,Number(event.target.value));
        };
      }
      const normalizedHeaders=Array.from(headers,normalizeHeader);
      const recognizedTemplate=importTemplateHeaders[source]?.every(label=>normalizedHeaders.includes(normalizeHeader(label)));
      const columnOptions=Object.fromEntries([['','تجاهل'],...Array.from(headers,(header,i)=>[String(i),header||'عمود '+(i+1)])]);
      let remembered={};
      try { remembered=JSON.parse(localStorage.getItem('dawamkom-recruit-import-'+source)??'{}'); } catch {}
      mappingHost.innerHTML='<details><summary>مطابقة الأعمدة</summary>'+Object.entries(candidateLabels).map(([key,label])=>{
        const names=[label,...(aliases[key]??[])].map(normalizeHeader);
        const stored=headers.indexOf(remembered[key]);
        const detected=normalizedHeaders.findIndex(header=>names.includes(header));
        const index=recognizedTemplate&&detected>=0?detected:stored>=0?stored:detected;
        return '<label>'+label+'<select data-field="'+key+'">'+options(columnOptions,index>=0?String(index):'')+'</select></label>';
      }).join('')+'<button type="button" class="button secondary" data-remember>حفظ المطابقة لهذا المصدر</button></details>';
      const mapping=()=>Object.fromEntries([...mappingHost.querySelectorAll('select')].map(select=>[select.dataset.field,select.value]));
      const review=mappingHost.querySelector('details');
      const refresh=()=>{
        const columns=mapping();
        entry.invalid=0;
        entry.contacts=[];
        for(const row of raw.slice(headerRow+1)){
          const candidate=Object.fromEntries(Object.entries(columns).filter(([,index])=>index!=='').map(([key,index])=>[key,String(row[Number(index)]??'').trim()]));
          if(normalizeHeader(headers[Number(columns.city)])===normalizeHeader('هل تسكن/ين مدينة تبوك')){
            candidate.city=/^(نعم|yes)$/i.test(candidate.city)?'تبوك':'';
          }
          const key=phoneKey(candidate.phone);
          if(!candidate.name||key.length<8||key.length>15||
            Object.entries(candidate).some(([field,value])=>value.length>(field==='phone'?40:200))){
            entry.invalid++;continue;
          }
          entry.contacts.push({...candidate,phone:formatRecruitmentPhone(candidate.phone)});
        }
        entry.recognized=recognizedTemplate;
        progress.hidden=true;
        rebuildPreview();
      };
      const manuallyEdited=new Set();
      mappingHost.onchange=event=>{
        manuallyEdited.add(event.target.dataset.field);
        refresh();
      };
      mappingHost.querySelector('[data-remember]').onclick=()=>{
        try {localStorage.setItem('dawamkom-recruit-import-'+source,JSON.stringify(Object.fromEntries(Object.entries(mapping()).filter(([,index])=>index!=='').map(([key,index])=>[key,headers[Number(index)]]))));
          error.textContent='تم حفظ المطابقة على هذا المتصفح.';
        } catch {error.textContent='تعذر حفظ المطابقة على هذا المتصفح.';}
      };
      refresh();
      if(!entry.contacts.length && !recognizedTemplate) importSettings.open=review.open=true;

      if (!data.importSuggestionsAvailable) return;
      const safeHeadings=Array.from(headers,suggestionHeader);
      const suggestedColumns=new Set();
      const unmatchedHeadings=()=>{
        const current=mapping();
        const assigned=new Set(Object.values(current));
        if(!Object.entries(current).some(([key,value])=>!value&&!manuallyEdited.has(key))) return [];
        return safeHeadings.flatMap((title,index)=>title&&!assigned.has(String(index)) && !suggestedColumns.has(index) &&
          safeHeadings.indexOf(title)===safeHeadings.lastIndexOf(title) ? [{title,index}] : [])
          .slice(0,maxSuggestionHeaders);
      };
      if(!unmatchedHeadings().length) return;
      mappingHost.insertAdjacentHTML('afterbegin',
        '<section class="recruit-import-suggestions"><button type="button" class="button secondary" data-suggest-columns>اقترح المطابقة</button>'+
        '<small data-suggestion-headers></small><div data-suggestion-status role="status"></div></section>');
      const suggest=mappingHost.querySelector('[data-suggest-columns]');
      const sharing=mappingHost.querySelector('[data-suggestion-headers]');
      const status=mappingHost.querySelector('[data-suggestion-status]');
      const showHeadings=()=>{
        const columns=unmatchedHeadings();
        sharing.textContent=columns.length ? 'عناوين الأعمدة التي تُرسل بعد الضغط: '+columns.map(({title})=>title).join('، ') : '';
        suggest.hidden=!columns.length;
      };
      const manualChange=mappingHost.onchange;
      mappingHost.onchange=event=>{
        manualChange(event);
        showHeadings();
      };
      showHeadings();
      suggest.onclick=async()=>{
        const revisionAtStart=revision;
        const fileRevisionAtStart=entry.revision;
        const isCurrent=()=>dialog.isConnected && entry.panel.isConnected &&
          revision===revisionAtStart && entry.revision===fileRevisionAtStart;
        const columns=unmatchedHeadings();
        if(!columns.length) return;
        suggest.disabled=true;
        status.textContent='جارٍ اقتراح المطابقة…';
        try {
          const response=await fetch(endpoint+'/column-suggestions',{
            method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(23000),
            body:JSON.stringify({headers:columns.map(({title})=>title)}),
          });
          const result=await response.json();
          if (!isCurrent()) return;
          if (!response.ok) throw Error(result.error);
          for(const {index} of columns) suggestedColumns.add(index);
          const assigned=new Set(Object.values(mapping()));
          let applied=0;
          for(const {field,index} of result.mappings){
            const select=mappingHost.querySelector('[data-field="'+field+'"]');
            const column=columns[index];
            if(!column || !select || select.value || manuallyEdited.has(field) || assigned.has(String(column.index))) continue;
            select.value=String(column.index);
            assigned.add(select.value);
            applied++;
          }
          review.open=true;
          if (applied) refresh();
          showHeadings();
          status.textContent=applied ? 'تم اقتراح '+applied+' مطابقة. راجعها قبل الحفظ.' :
            'ما وجدنا مطابقة واضحة. تقدر تختار الأعمدة يدويًا.';
        } catch(error) {
          if (isCurrent())
            status.textContent=error.message?.startsWith('وصلنا') ? error.message :
              'تعذر جلب الاقتراحات. تقدر تكمل المطابقة يدويًا.';
        } finally {
          suggest.disabled=false;
        }
      };
    };
    async function readEntry(entry, read) {
      const current=++entry.revision;
      const isCurrent=()=>entry.panel.isConnected&&current===entry.revision;
      entry.loading=true;
      entry.error='';
      entry.contacts=[];
      entry.invalid=0;
      entry.recognized=false;
      entry.headingHost.hidden=true;
      entry.headingHost.replaceChildren();
      entry.mappingHost.replaceChildren();
      rebuildPreview();
      try {
        const raw=await read(isCurrent);
        if(isCurrent())prepare(entry,raw);
      } catch(failure) {
        if(isCurrent())entry.error=/\p{Script=Arabic}/u.test(failure.message) ? failure.message :
          'تعذّرت قراءة الملف. تأكد من صيغته وسلامته.';
      } finally {
        if(isCurrent()){
          entry.loading=false;
          rebuildPreview();
        }
      }
    }
    input.onchange=async()=>{
      const current=++revision;
      error.textContent='';
      checked.clear();
      settled.clear();
      progress.hidden=true;
      group='fresh';
      page=0;
      filePanels.replaceChildren();
      entries=Array.from(input.files,file=>{
        const panel=document.createElement('div');
        panel.className='recruit-import-file-panel';
        panel.innerHTML='<div data-import-sheets></div><div data-import-heading-row hidden></div><div data-import-mapping></div>';
        filePanels.append(panel);
        return {file,panel,sheetHost:panel.querySelector('[data-import-sheets]'),
          headingHost:panel.querySelector('[data-import-heading-row]'),mappingHost:panel.querySelector('[data-import-mapping]'),
          revision:0,loading:true,contacts:[],invalid:0};
      });
      fileCount.textContent=entries.length===1?entries[0].file.name:entries.length?numbers.format(entries.length)+' ملفات':'لم تُحدد ملفات';
      importSettings.open=false;
      importSettings.hidden=!entries.length;
      filePicker.hidden=entries.length<2;
      filePicker.innerHTML=entries.length>1?'<label>مطابقة ملف<select data-import-file>'+
        options(Object.fromEntries(entries.map(({file},index)=>[String(index),file.name])))+'</select></label>':'';
      const picker=filePicker.querySelector('select');
      const showFile=()=>entries.forEach(({panel},index)=>{panel.hidden=index!==(picker?.selectedIndex??0);});
      if(picker)picker.onchange=showFile;
      showFile();
      rebuildPreview();
      for(const entry of entries){
        if(current!==revision||!entry.panel.isConnected)return;
        const {file,sheetHost}=entry;
        await readEntry(entry,async isCurrent=>{
          if(file.size>20*1024*1024)throw new Error('الحد الأعلى للملف ٢٠ ميجابايت.');
          if(!/\.xlsx$/i.test(file.name))return delimitedRows(await file.text());
          const sheets=await xlsxRows(file,{metadata:true});
          if(!isCurrent())return [];
          if(!sheets.length)throw new Error('لم نجد أوراقًا في الملف.');
          sheetHost.innerHTML='<label>الورقة<select>'+
            options(Object.fromEntries(sheets.map(item=>[item.path,item.name])))+'</select></label>';
          const select=sheetHost.querySelector('select');
          const readSheet=()=>xlsxRows(file,{worksheet:select.value,rowLimit:25001,xmlLimit:48*1024*1024});
          select.onchange=()=>readEntry(entry,readSheet);
          return readSheet();
        });
      }
    };
  };
  let drag, stageSizing, reordering = false, suppressCandidateClick = false;
  const stageSizeFit = board => {
    const css=getComputedStyle(board);
    const count=board.children.length;
    const available=board.clientWidth;
    return {
      width:Math.max(1,(available-(count-1)*parseFloat(css.columnGap))/Math.max(count,1)),
      min:Math.min(available,parseFloat(css.getPropertyValue('--stage-min'))),
      max:Math.min(available,parseFloat(css.getPropertyValue('--stage-max'))),
      direction:css.direction==='rtl'?-1:1,
    };
  };
  const setStageScale = (board, scale) => {
    stageScales.set(campaignId,scale);
    board.style.setProperty('--stage-scale',scale);
    host.querySelector('[data-recruit="fit-stages"]').hidden=scale===1;
  };
  const setStageWidth = (board, target, current, fit) => {
    const width=Math.min(fit.max,Math.max(fit.min,target));
    if(Math.abs(width-current)>.5) setStageScale(board,width/fit.width);
  };
  host.onkeydown=event=>{
    const handle=event.target.closest('[data-stage-resize]');
    if(!handle || !['ArrowLeft','ArrowRight','Home'].includes(event.key)) return;
    event.preventDefault();
    const board=handle.closest('.recruitment-board');
    if(event.key==='Home') { setStageScale(board,1); return; }
    const fit=stageSizeFit(board), width=handle.parentElement.getBoundingClientRect().width;
    setStageWidth(board,width+(event.key==='ArrowLeft'?-1:1)*fit.direction*12,width,fit);
  };
  const clearStageDrag = () => {
    drag?.preview?.remove();
    drag?.column.classList.remove('recruitment-stage-lifted');
    drag = undefined;
    host.querySelector('.stage-drop-target')?.classList.remove('stage-drop-target');
  };
  const stageAt = event => document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-board-stage]');
  host.onpointerdown = event => {
    dismissStageHint();
    if (event.button !== 0 || drag || stageSizing) return;
    suppressCandidateClick=false;
    const resize=event.target.closest('[data-stage-resize]');
    if (resize) {
      const column=resize.parentElement;
      const board=column.parentElement;
      let ordinal=1;
      for(let previous=column.previousElementSibling;previous?.offsetTop===column.offsetTop;previous=previous.previousElementSibling) ordinal++;
      stageSizing={board,column,pointer:event.pointerId,x:event.clientX,ordinal,
        width:column.getBoundingClientRect().width,fit:stageSizeFit(board)};
      resize.setPointerCapture(event.pointerId);
      board.classList.add('is-stage-resizing');
      return;
    }
    const grip = event.target.closest('[data-stage-grip], [data-candidate-drag], [data-board-group-grip]:not([hidden])');
    if (!grip || reordering || movePending || (selectingMove&&grip.hasAttribute('data-candidate-drag'))) return;
    const stage=grip.closest('[data-board-stage]');
    const candidateId=grip.dataset.id;
    const group=grip.hasAttribute('data-board-group-grip')
      ? pickedEntries(boardGroups(campaign())).map(({member})=>member) : null;
    const column=group?grip.parentElement.querySelector('[data-recruit=board-card]'):candidateId?grip:stage;
    drag = {id:stage.dataset.boardStage,candidateId,column,group,pointer:event.pointerId,x:event.clientX,y:event.clientY};
    grip.setPointerCapture(event.pointerId);
  };
  host.onpointermove = event => {
    if (stageSizing?.pointer===event.pointerId) {
      const {board,column,x,ordinal,width,fit}=stageSizing;
      // Keep the starting row's grip position stable while columns wrap during the drag.
      const delta=(event.clientX-x)*fit.direction;
      setStageWidth(board,width+delta/ordinal,column.getBoundingClientRect().width,fit);
      return;
    }
    if (drag?.pointer !== event.pointerId || (!drag.preview && Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<5)) return;
    if (!drag.preview) {
      suppressCandidateClick=Boolean(drag.candidateId&&!drag.group);
      const bounds=drag.column.getBoundingClientRect();
      drag.preview=drag.column.cloneNode(true);
      drag.preview.removeAttribute('data-board-stage');
      drag.preview.querySelectorAll('[id]').forEach(element=>element.removeAttribute('id'));
      drag.preview.inert=true;
      drag.preview.setAttribute('aria-hidden','true');
      drag.preview.classList.add('recruitment-stage-preview');
      if(drag.group)drag.preview.querySelector('small').textContent=numbers.format(drag.group.length)+' مرشحين';
      Object.assign(drag.preview.style,{left:bounds.left+'px',top:bounds.top+'px',width:bounds.width+'px',height:bounds.height+'px'});
      host.append(drag.preview);
      drag.column.classList.add('recruitment-stage-lifted');
    }
    drag.preview.style.transform='translate3d('+(event.clientX-drag.x)+'px,'+(event.clientY-drag.y)+'px,0)';
    const target=stageAt(event);
    host.querySelector('.stage-drop-target')?.classList.remove('stage-drop-target');
    if(target&&(drag.group?.some(member=>member.stage!==target.dataset.boardStage)||
      !drag.group&&target.dataset.boardStage!==drag.id)) target.classList.add('stage-drop-target');
  };
  const clearStageSizing = event => {
    if (stageSizing?.pointer!==event.pointerId) return false;
    stageSizing.board.classList.remove('is-stage-resizing');
    stageSizing=undefined;
    return true;
  };
  host.onpointercancel = event => {
    clearStageSizing(event);
    if (drag?.pointer===event.pointerId) clearStageDrag();
  };
  host.onlostpointercapture = host.onpointercancel;
  host.onpointerup = async event => {
    if (clearStageSizing(event)) return;
    if (drag?.pointer !== event.pointerId) return;
    const {id,candidateId,group}=drag, target=drag.preview && stageAt(event);
    clearStageDrag();
    if (!target || reordering) return;
    const current = campaign();
    const stage=target.dataset.boardStage;
    if(group){
      void moveCandidates(current,group.filter(member=>member.stage!==stage).map(member=>member.candidateId),stage);
      return;
    }
    if(stage===id)return;
    if (candidateId) {
      void moveCandidates(current,[candidateId],stage);
      return;
    }
    const stages = current.stages.map(stage => ({id:stage.id,label:stageName(stage)}));
    const from = stages.findIndex(stage => stage.id === id);
    const to = stages.findIndex(stage => stage.id === target.dataset.boardStage);
    if (from < 0 || to < 0 || from === to) return;
    stages.splice(to, 0, stages.splice(from, 1)[0]);
    const order = new Map(stages.map((stage,index) => [stage.id,index]));
    try {
      await updateNow({operation:'stages',campaignId:current.id,stages},snapshot=>({...snapshot,campaigns:snapshot.campaigns.map(item=>item.id!==current.id?item:
        {...item,stages:[...item.stages].sort((first,second)=>(order.get(first.id)??0)-(order.get(second.id)??0))})}));
    }
    catch (error) { host.querySelector('[data-recruit-error]').textContent=error.message; }
  };
  async function useCandidateList(kind,entries,title) {
    if(kind==='download'){
      await downloadReport({type:title,format:'xlsx',language:'ar',start:data.today,
        rows:[['الاسم','الجوال','البريد الإلكتروني','المصدر','المدينة','العمر','مستوى اللغة الإنجليزية','التفرغ'],
          ...entries.map(({item})=>[item.name,item.phone,item.email,contactSources(item),item.city,item.age,item.language,item.availability].map(value=>value??''))]});
      return 'بدأ تنزيل القائمة.';
    }
    const values=[...new Set(entries.map(({item})=>item[kind]?.trim()).filter(Boolean))];
    if(!values.length)return '';
    await navigator.clipboard.writeText(values.join('\n'));
    return 'تم نسخ '+numbers.format(values.length)+(kind==='phone'?' من الأرقام.':' من عناوين البريد الإلكتروني.');
  }
  const showApplicationEditor = (selected,existing,trigger) => {
    openApplicationEditor({campaigns:data.campaigns,selected,existing,trigger,save:update,
      loadForm:async campaign=>(await readView('application-form',{campaign})).form,afterSave:values=>{
        applicationFormFeedback='';
        draw();
        const card=[...host.querySelectorAll('[data-recruit=edit-application-form]')]
          .find(item=>item.dataset.id===values.campaignId);
        const status=card?.closest('.job-form-card')?.querySelector('[data-job-form-status]');
        if(status){status.hidden=false;status.textContent='تم حفظ النموذج.';}
        (card??host.querySelector('[data-recruit=edit-application-form]'))?.focus();
      }});
  };
  const openCampaignCreator = (forApplication=false) => {
    const picker=criterionPicker();
    const hint=forApplication?'<p class="hint">أنشئ ترشيحًا جديدًا لربط النموذج به، ثم أكمل إعداد النموذج.</p>':'';
    drawer('ترشيح جديد',form(hint+field('title','اسم الترشيح',true)+field('job','الوظيفة',true)+
      '<label>المصدر<select name="source" required>'+options(sources(),'jadarat')+'</select></label>'+
      '<label>الفرع<select name="branch" required>'+options({all:'كل الفروع',...Object.fromEntries(data.branches.map(item=>[item.id,item.name]))},data.branches[0]?.id??'all')+'</select></label>'+
      field('deadline','تاريخ الإغلاق',true,'date')+'<label>ملاحظات الفرصة<textarea name="criteria" maxlength="500">'+esc(data.criteria)+'</textarea></label>'+picker.html,
      forApplication?'حفظ ومتابعة':'حفظ'),
      async (values,element)=>{
        await update({operation:'campaign',...Object.fromEntries(values),scorecard:picker.read(element)});
        const created=data.campaigns.at(-1).id;
        if(!forApplication) {
          campaignId=created;
          campaignLoad=null;
        }
        return created;
      },undefined,forApplication?created=>{
        if(created&&host.isConnected&&mode==='forms')
          showApplicationEditor(created,null,host.querySelector('[data-recruit=edit-application-form]'));
      }:undefined);
  };
  host.onclick = async event => {
    const stageMenu=host.querySelector('.recruitment-stage-menu[open]');
    if(stageMenu&&!stageMenu.contains(event.target))stageMenu.open=false;
    const control = event.target.closest('[data-recruit]');
    if (!control) return;
    const {recruit:action,id} = control.dataset;
    if(event.target.closest('.recruitment-contact-pick'))return;
    if(action==='contact-page'){contactPage+=Number(id);requestContactPage();}
    else if(action==='retry-contacts'){contactReadKey='';requestContactPage();}
    else if(action==='contact-clear-filters'){
      query=city='';
      contactSource='all';contactPage=0;clearContactSelection();
      draw();
      host.querySelector('[name=query]')?.focus({preventScroll:true});
    }
    else if(action==='contact-select-all'&&data.access.edit&&!bulkPending&&!contactLoading&&!contactError){
      clearContactSelection();
      selectAllMatching=true;
      syncContactSelection();
      host.querySelector('[data-recruit=contact-clear]')?.focus({preventScroll:true});
    }
    else if(action==='contact-clear'&&!bulkPending){
      clearContactSelection();
      syncContactSelection();
      host.querySelector('[data-contact-pick-page]')?.focus({preventScroll:true});
    }
    else if(action==='contact-bulk')confirmContactAction(id);
    else if(action==='add-contact-source'&&data.access.edit){
      drawer('إضافة تبويب',form(field('label','اسم التبويب',true)),async values=>{
        const before=new Set(Object.keys(sources()));
        await update({operation:'source',label:values.get('label')});
        clearContactSelection();
        contactSource=Object.keys(sources()).find(key=>!before.has(key))??'all';
        contactPage=0;contactId='';
      });
    }
    else if(action==='contact-card'){
      contactId=id;cardTab='info';draw();
      const feedback=host.querySelector('[data-recruit-error]');
      feedback.textContent='جارٍ تحميل بطاقة المتقدم…';
      try {
        if(!(await loadScope(id))||contactId!==id||mode!=='pool')return;
        draw();
      } catch {
        if(contactId===id&&feedback.isConnected)feedback.textContent=readError;
        return;
      }
      if(event.detail===0) host.querySelector('.recruitment-contact-table tr.is-selected button')?.focus({preventScroll:true});
    }
    else if(action==='card-tab'){cardTab=id;draw();}
    else if(action==='close-card'){
      if(control.closest('#recruitment-candidate-popover')){
        const anchor=host.querySelector('[data-recruit=board-card][aria-expanded=true]');
        closeBoardPopover?.();
        anchor?.focus({preventScroll:true});
      }else{contactId='';draw();}
    }
    else if(action==='edit-contact'){const item=person(contactId);if(item)await openContactEditor(item,control);}
    else if(action==='delete-contact'&&data.access.edit){
      const item=person(contactId);
      if(!item)return;
      const retained=history(item.id).length?' سيبقى سجل ترشيحاته محفوظًا.':'';
      drawer('حذف جهة الاتصال',form('<p>هل تريد حذف «'+esc(item.name)+'» من جهات الاتصال؟'+retained+'</p>'),async()=>{
        await update({operation:'delete-contact',candidateId:item.id});
        contactId='';
      }).querySelector('button[type=submit]').textContent='حذف';
    }
    else if(action==='contact-english-assessment'){
      const item=person(contactId);
      if(item&&data.access.edit)editEnglishAssessment(item);
    }
    else if(action==='fit-stages'){
      const board=host.querySelector('.recruitment-board');
      setStageScale(board,1);
      board.querySelector('[data-stage-resize]')?.focus({preventScroll:true});
    }
    else if(action==='clear-board-filters'){boardFilters={};boardSource='all';boardQuery='';draw();}
    else if(action==='move-destination'){
      const current=campaign();
      const picked=pickedEntries(boardGroups(current));
      const menu=control.closest('[popover]');
      const trigger=host.querySelector('[data-board-move-trigger]');
      menu.hidePopover();
      trigger.focus({preventScroll:true});
      if(control.dataset.kind==='stage'){
        const ids=picked.filter(entry=>canMove(entry)&&entry.member.stage!==id).map(({member})=>member.candidateId);
        void moveCandidates(current,ids,id);
      }else void moveToContactTab(current,picked,id);
    }
    else if(action==='remove-selected'){
      const current=campaign();
      const picked=pickedEntries(boardGroups(current));
      if(!picked.length||!picked.every(canRemove))return;
      const candidateIds=picked.map(({member})=>member.candidateId);
      drawer('إزالة المرشحين من الترشيح',form('<p>سيُزال '+numbers.format(picked.length)+
        ' من المرشحين من هذا الترشيح. تبقى جهات الاتصال وتقييماتها محفوظة.</p>'),async()=>{
        const removing=new Set(candidateIds);
        clearMoveSelection();
        await updateNow({operation:'remove-candidates',campaignId:current.id,candidateIds},snapshot=>({...snapshot,campaigns:snapshot.campaigns.map(item=>item.id!==current.id?item:
          {...item,members:item.members.filter(member=>!removing.has(member.candidateId)),
            ...(item.memberCount!==undefined?{memberCount:Math.max(0,item.memberCount-removing.size)}:{})})}),
          {saved:()=>{moveFeedback={campaignId:current.id,text:'تمت إزالة المرشحين من الترشيح.'};}});
      }).querySelector('button[type=submit]').textContent='تأكيد الإزالة';
    }
    else if(action==='stage-bulk'){
      const menu=control.closest('.recruitment-stage-menu');
      menu.open=false;
      menu.querySelector('summary').focus({preventScroll:true});
      const current=campaign(), kind=control.dataset.kind;
      const visible=boardGroups(current).get(id)??[];
      const status=host.querySelector('[data-recruit-error]');
      try {
        if (kind==='advance') {
          if(reordering||movePending)return;
          const next=current.stages[current.stages.findIndex(stage=>stage.id===id)+1];
          if(!next)return;
          clearMoveSelection();selectingMove=true;boardId='';
          for(const {member} of visible.filter(canMove))moveSelection.add(member.candidateId);
          draw();
          const trigger=host.querySelector('[data-board-move-trigger]');
          const selectNext=host.querySelector('[data-recruit=move-destination][data-kind=stage][data-id="'+CSS.escape(next.id)+'"]');
          if(selectNext&&!trigger.disabled){
            selectNext.closest('[popover]').showPopover({source:trigger});
            selectNext.focus({preventScroll:true});
          }
        } else {
          status.textContent=await useCandidateList(kind,visible,'مرشحو '+stageName(current.stages.find(stage=>stage.id===id)));
        }
      } catch (error) { status.textContent=error.message; }
    }
    else if(action==='board-card'){
      if (event.detail && suppressCandidateClick) { suppressCandidateClick=false; return; }
      if(selectingMove){
        control.parentElement.querySelector('[data-board-move-pick]')?.click();
        return;
      }
      showBoardPopover(control,event.detail===0);
    }
    else if(action==='board-appointment') editBoardAppointment(control);
    else if(action==='board-attended') void recordBoardAttendance(control);
    else if(action==='board-contact'){
      const item=person(id||boardId), current=campaign();
      const member=item&&current?.members.find(row=>row.candidateId===item.id);
      const stage=current?.stages.find(step=>step.id===member?.stage);
      if(item&&member&&!movePending&&canContactInStage(stage,member,item)){
        closeBoardPopover?.();
        boardId='';
        composeStageMessage(item,current,stage);
      }
    }
    else if(action==='board-review'){
      const item=person(boardId);
      if(item){
        const current=campaign();
        const record=current?.members.find(member=>member.candidateId===item.id);
        const stage=current?.stages.find(step=>step.id===(id||record?.stage));
        closeBoardPopover?.(true);
        if(record&&stage&&data.access.edit&&!item.excluded&&
          (!isFinalDecisionStage(current.stages,stage)||stage.criteria?.length)&&
          (stage.id===record.stage?canEvaluateStage(stage):canReviewUpcomingStage(stage,record,current)))recordStageReview(item,current,record,stage);
        else showCandidateDetails(item);
      }
    }
    else if(action==='board-rejection-message'){
      const current=campaign(),item=person(id||boardId);
      const record=current?.members.find(entry=>entry.candidateId===item?.id);
      if(item&&canSendRejection(record)){
        closeBoardPopover?.(true);
        openRejectionMessage(item,current,record.pendingRejection);
      }
    }
    else if(action==='board-decision'){
      const current=campaign();
      const item=person(boardId);
      const record=current?.members.find(member=>member.candidateId===item?.id);
      const stage=current?.stages.find(step=>step.id===record?.stage);
      if(item&&!item.excluded&&data.access.edit&&data.access.decide&&record?.outcome==='active'&&!record.pendingRejection&&isFinalDecisionStage(current.stages,stage)){
        closeBoardPopover?.(true);
        openNominationDecision(item,current);
      }
    }
    else if(action==='board-details'){
      const item=person(boardId);
      if(item){
        closeBoardPopover?.(true);
        const feedback=host.querySelector('[data-recruit-error]');
        try {if(await loadScope(item.id)&&person(item.id))showCandidateDetails(person(item.id));}
        catch {if(feedback.isConnected)feedback.textContent=readError;}
      }
    }
    else if(action==='stage-add-contact'){
      const current=campaign();
      const stage=current.stages.find(item=>item.id===id);
      if(!stage)return;
      const chosen=new Set();
      const stageTitle=stageName(stage);
      const dialog=drawer('إضافة مرشحين إلى '+stageTitle,
        '<form class="stage-contact-form">'+
        '<div class="stage-contact-search"><label>البحث بالاسم أو رقم الجوال'+
        '<input type="search" data-stage-contact-search dir="auto" autofocus autocomplete="off" placeholder="اكتب اسمًا أو الصق أرقام الجوال"></label>'+
        '<div class="stage-contact-results-heading"><strong>نتائج البحث</strong><span role="status" data-stage-contact-total></span></div></div>'+
        '<div data-stage-contact-results></div>'+
        '<footer class="stage-contact-footer"><p role="alert"></p><div>'+
        '<span role="status" data-stage-contact-count></span>'+submit('إضافة المحددين')+'</div></footer></form>',
        async()=>update({operation:'add-contacts-to-stage',campaignId:current.id,stage:stage.id,contactIds:[...chosen]}));
      dialog.id='stage-contact-dialog';
      const title=dialog.querySelector('h2');
      title.textContent='إضافة مرشحين';
      const heading=document.createElement('div');
      title.replaceWith(heading);
      heading.append(title);
      heading.insertAdjacentHTML('beforeend','<p class="stage-contact-stage">'+esc(stageTitle)+'</p>');
      const submitButton=dialog.querySelector('button[type=submit]');
      const search=dialog.querySelector('[data-stage-contact-search]');
      const results=dialog.querySelector('[data-stage-contact-results]');
      const count=dialog.querySelector('[data-stage-contact-count]');
      const total=dialog.querySelector('[data-stage-contact-total]');
      const refresh=()=>{
        count.textContent='المحدد '+numbers.format(chosen.size)+' من '+numbers.format(100);
        submitButton.disabled=!chosen.size || submitButton.getAttribute('aria-busy')==='true';
      };
      let searchTimer, pickerRead, pickerPage=0;
      const renderContacts=(delay=0)=>{
        clearTimeout(searchTimer);
        pickerRead?.abort();
        const request=pickerRead=new AbortController();
        total.textContent='جارٍ البحث…';
        results.inert=true;
        results.setAttribute('aria-busy','true');
        searchTimer=setTimeout(async()=>{
          try {
            const phones=search.value.length<=4000?recruitmentPhoneList(search.value):null;
            search.dir=phones?'ltr':'auto';
            const limitMessage='الصق حتى '+numbers.format(recruitmentPhoneListLimit)+' رقم جوال في البحث الواحد.';
            if(search.value.length>4000||phones?.keys.length>recruitmentPhoneListLimit){
              total.textContent='';
              results.innerHTML='<p class="stage-contact-empty">'+limitMessage+'</p>';
              return;
            }
            const result=await readView('contacts',{campaign:current.id,
              query:phones ? phones.keys.join(' ') : search.value.slice(0,300),...(phones?{phoneList:'1'}:{}),page:pickerPage},request.signal);
            if(request.signal.aborted||!dialog.open)return;
            pickerPage=result.page;
            total.textContent=result.phoneLimit?'':numbers.format(result.total)+
              (result.unmatchedPhones?' · بلا نتيجة '+numbers.format(result.unmatchedPhones):'');
            results.innerHTML=result.contacts.map(item=>{
              if(item.alreadyAdded)chosen.delete(item.id);
              const status=item.alreadyAdded?'مضاف للترشيح'+(item.stage?.id?' · '+stageName(item.stage):''):'';
              return '<label class="stage-contact-row"><input type="checkbox" value="'+esc(item.id)+
                '"'+(item.alreadyAdded?' checked disabled':chosen.has(item.id)?' checked':'')+'><span class="stage-contact-person"><strong dir="auto">'+esc(item.name)+'</strong>'+
                recruitmentContactPhones(item).map(phone=>'<bdi dir="ltr">'+esc(phone)+'</bdi>').join('')+
                (status?'<small class="muted">'+esc(status)+'</small>':'')+'</span></label>';
            }).join('')+
              (phones?.hasUnclear?'<p class="stage-contact-empty" role="status">تم تجاوز أرقام بصيغة غير واضحة.</p>':'')+
              (result.contacts.length?'' : '<p class="stage-contact-empty">'+(result.phoneLimit?limitMessage:search.value.trim()?'لا توجد نتائج مطابقة.':'لا توجد جهات اتصال متاحة للإضافة.')+'</p>')+
              (result.total>50?'<div class="recruitment-pagination">'+
                (pickerPage?button('السابق','stage-contact-prev'):'')+
                ((pickerPage+1)*50<result.total?button('التالي','stage-contact-next'):'')+'</div>':'');
            refresh();
            results.scrollTop=0;
          } catch {
            if(request.signal.aborted||!dialog.open)return;
            total.textContent='';
            results.innerHTML='<p role="alert">'+readError+' '+button('إعادة المحاولة','stage-contact-retry')+'</p>';
          } finally {
            if(pickerRead===request){
              results.inert=false;
              results.removeAttribute('aria-busy');
            }
          }
        },delay);
      };
      dialog.querySelector('form').addEventListener('recruitment-save-finished',refresh);
      search.oninput=()=>{pickerPage=0;renderContacts(200);};
      search.onpaste=event=>{
        const text=event.clipboardData?.getData('text/plain');
        if(!text||!/[\r\n\t]/.test(text))return;
        event.preventDefault();
        search.setRangeText(text.trim().replace(/[\r\n\t]+/g,', '),search.selectionStart,search.selectionEnd,'end');
        search.oninput();
      };
      results.onclick=event=>{
        const action=event.target.closest('button')?.dataset.recruit;
        if(!action)return;
        if(action==='stage-contact-prev')pickerPage--;
        if(action==='stage-contact-next')pickerPage++;
        renderContacts();
      };
      results.onchange=event=>{
        const input=event.target;
        if(input.disabled)return;
        if(input.checked&&chosen.size>=100){input.checked=false;return;}
        if(input.checked)chosen.add(input.value);else chosen.delete(input.value);
        refresh();
      };
      dialog.addEventListener('close',()=>{clearTimeout(searchTimer);pickerRead?.abort();},{once:true});
      refresh();
      renderContacts();
    }
    else if(action==='show-suggestions'){suggestionsOpen=!suggestionsOpen;draw();}
    else if(action==='retry-suggestions'||action==='previous-suggestions'||action==='next-suggestions'){
      if(action==='previous-suggestions')suggestionPage--;
      if(action==='next-suggestions')suggestionPage++;
      suggestionKey='';draw();
    }
    else if(action==='home'){resetRecruitmentNavigation();contactId='';campaignLoad=null;selected.clear();clearContactSelection();clearMoveSelection();draw();}
    else if(action==='add-criterion'){
      drawer('إضافة معيار',form(field('label','اسم المعيار',true)),async values=>update({operation:'add-criterion',label:values.get('label')}));
    }
    else if(action==='delete-criterion'&&data.access.edit){
      const item=data.criteriaLibrary.find(criterion=>criterion.id===id&&!criterion.archived);
      if(!item)return;
      drawer('حذف معيار من المكتبة','<form><p>حذف «'+esc(item.label)+'»؟ يبقى المعيار في الترشيحات التي تستخدمه وتبقى درجاته محفوظة.</p>'+
        '<p role="alert"></p>'+submit('حذف من المكتبة')+'</form>',
        async()=>updateNow({operation:'delete-criterion',criterionId:id},snapshot=>({...snapshot,
          criteriaLibrary:snapshot.criteriaLibrary.map(criterion=>criterion.id===id?{...criterion,archived:true}:criterion)})));
    }
    else if(action==='copy-application-link') {
      const item=data.campaigns.find(entry=>entry.id===(id||campaignId));
      if(!item?.applicationForm?.active)return;
      const url=new URL(applicationShortPath(item.applicationForm.id),location.origin).href;
      const status=control.closest('.job-form-card')?.querySelector('[data-job-form-status]')??host.querySelector('[data-recruit-error]');
      status.hidden=false;
      try{await navigator.clipboard.writeText(url);status.textContent='تم نسخ الرابط.';}
      catch{status.replaceChildren();const selectable=document.createElement('input');selectable.value=url;selectable.readOnly=true;
        selectable.setAttribute('aria-label','رابط التقديم');status.append(selectable);selectable.select();}
    }
    else if(action==='delete-application-form'&&data.access.edit) {
      const current=data.campaigns.find(item=>item.id===id)?.applicationForm;
      if(!current)return;
      const dialog=drawer('حذف نموذج التقديم','<form class="job-form-delete" data-ux-no-draft><p>حذف «'+esc(current.title)+'»؟</p>'+
        '<p class="hint">يتوقف رابط التقديم وتبقى الطلبات السابقة في جهات الاتصال.</p><p role="alert"></p>'+
        '<div class="actions"><button type="button" class="button secondary" data-cancel-delete autofocus>إلغاء</button>'+
        '<button type="submit" class="button secondary job-form-delete-confirm">حذف النموذج</button></div></form>',async()=>{
        await update({operation:'delete-application-form',campaignId:id,formId:current.id,formVersion:current.version});
        applicationFormFeedback='تم حذف النموذج.';
      });
      dialog.querySelector('[data-cancel-delete]').onclick=()=>dialog.querySelector('[data-close]').click();
    }
    else if(action==='edit-application-form') {
      if(!data.access.edit)return;
      const selected=id||campaignId;
      if(!selected&&!data.campaigns.some(item=>!item.applicationForm)){
        openCampaignCreator(true);
        return;
      }
      control.disabled=true;
      try{
        const existing=selected?(await readView('application-form',{campaign:selected})).form:null;
        showApplicationEditor(selected,existing,control);
      }catch(error){host.querySelector('[data-recruit-error]').textContent=error.message;}
      finally{control.disabled=false;}
    }
    else if(action==='contact-duplicates'&&data.access.edit) openContactDuplicates();
    else if(action==='edit-criteria'){drawer('معايير الاختيار',form('<label>المعايير الافتراضية<textarea name="criteria" maxlength="500">'+esc(data.criteria)+'</textarea></label>'),null, values=>({operation:'criteria',criteria:values.get('criteria').trim()}));}
    else if (action==='mode') {
      mode=id;query='';clearContactSelection();
      applicationFormFeedback='';
      campaignId=contactId='';campaignLoad=null;selected.clear();draw();
    } else if (action==='delete-campaign') {
      const item=data.campaigns.find(entry=>entry.id===id);
      if(!data.access.edit || !item)return;
      const detail=(item.memberCount??item.members.length)?' سيُحذف سجل المراحل والتقييمات لهذا الترشيح، وتبقى جهات الاتصال محفوظة.':'';
      if(!window.confirm('حذف ترشيح «'+item.title+'»؟'+detail))return;
      try { await updateNow({operation:'delete-campaign',campaignId:id},snapshot=>({...snapshot,campaigns:snapshot.campaigns.filter(entry=>entry.id!==id)})); }
      catch(error){host.querySelector('[data-recruit-error]').textContent=error.message;}
    } else if (action==='retry-campaign') {
      campaignLoad=null;draw();
    } else if (action==='open' || action==='back') {
      clearMoveSelection();
      campaignId=id??'';contactId=boardId=boardQuery='';boardSource='all';boardFilters={};suggestionsOpen=false;
      suggestionResults=[];suggestionTotal=suggestionPage=0;suggestionKey='';suggestionRead++;
      campaignLoad=null;
      selected.clear();draw();
    } else if (action==='person') {
      try {if(await loadScope(id)&&person(id))showCandidateDetails(person(id));}
      catch {if(host.isConnected)host.querySelector('[data-recruit-error]').textContent=readError;}
    } else if (action==='import') {
      openImport();
    } else if (action==='candidate') {
      await openContactEditor(null,control);
    } else if (action==='campaign') {
      openCampaignCreator();
    } else if (action==='scorecard') {
      const picker = criterionPicker(campaign());
      drawer('معايير الترشيح',form(picker.html),
        async (_,element)=>update({operation:'scorecard',campaignId,scorecard:picker.read(element)}));
    } else if (action==='stages') {
      const editingCampaign=campaign();
      const occupiedStages=new Set(editingCampaign.members.map(member=>member.stage));
      const eligibleEvaluators=new Set((data.stageEvaluators??[]).map(person=>person.id));
      const evaluatorOptions=Object.fromEntries(stageAssignees().map(({id,name})=>
        [id,eligibleEvaluators.has(id)?name:name+' · يحتاج صلاحية التوظيف']));
      const criterionOptions=Object.fromEntries(data.criteriaLibrary.filter(item=>!item.archived).map(({id,label})=>[id,label]));
      const criterionRow=({id,maxPoints})=>'<div class="recruitment-stage-criterion" data-stage-rule="'+esc(id)+'">'+
        '<span>'+esc(criterionName(id))+'</span><label><span class="sr-only">الحد الأعلى لمعيار '+esc(criterionName(id))+'</span>'+
        '<input type="number" inputmode="numeric" step="1" value="'+esc(maxPoints)+'"></label>'+
        '<button type="button" class="stage-editor-remove" data-stage-rule-remove aria-label="حذف معيار '+esc(criterionName(id))+'">×</button></div>';
      let stageRowNumber=0;
      const stageTools=(stage,sectionId)=>{
        const contact=stage.kind==='communication';
        const evaluator=stage.evaluatorId??'';
        const choices=evaluator&&!Object.hasOwn(evaluatorOptions,evaluator)
          ? {...evaluatorOptions,[evaluator]:'مسؤول سابق'}:evaluatorOptions;
        const assignee='<label class="stage-editor-assignee">'+
          '<span class="stage-editor-control-title">المسؤول</span>'+
          '<strong data-stage-assignee-name aria-hidden="true">'+esc(evaluator?choices[evaluator]:'غير مسند')+'</strong>'+
          '<select data-stage-evaluator>'+options({'':'غير مسند',...choices},evaluator)+'</select></label>';
        const control=(kind,label)=>'<button type="button" data-stage-toggle="'+kind+'" aria-expanded="false" aria-controls="'+sectionId+'-'+kind+'">'+
          '<span class="stage-editor-control-title">'+label+'</span><strong data-stage-value></strong></button>';
        const channel=contact?'<fieldset class="stage-editor-channel"><legend>قناة التواصل</legend><div>'+
          Object.entries(stageChannels).map(([id,label])=>'<label><input class="sr-only" type="radio" data-stage-channel name="'+sectionId+'-channel" value="'+id+'"'+
            (id===(stage.channel??'whatsapp')?' checked':'')+'><span>'+stageChannelIcon(id)+esc(label)+'</span></label>').join('')+'</div></fieldset>':'';
        const template=contact?'<div class="recruitment-stage-config stage-template-panel" id="'+sectionId+'-message" data-stage-panel="message" hidden>'+
          '<label>نص الرسالة<textarea rows="4" maxlength="1000" data-stage-message placeholder="'+
          esc('عزيزي '+stageMessageTokens.name+'، أرجو زيارة المركز بتاريخ '+stageMessageTokens.date+' الساعة '+stageMessageTokens.time+'.')+'">'+
          esc(stage.messageTemplate??'')+'</textarea></label><div class="stage-template-fields" aria-label="حقول الرسالة">'+
          '<button type="button" class="button secondary compact" data-template-token="name">+ اسم المرشح</button>'+
          '<button type="button" class="button secondary compact" data-template-token="date">+ تاريخ الزيارة</button>'+
          '<button type="button" class="button secondary compact" data-template-token="time">+ وقت الزيارة</button></div></div>':'';
        return '<div class="stage-editor-tools">'+
          assignee+(contact?channel+'<button type="button" data-stage-toggle="message" aria-expanded="false" aria-controls="'+
            sectionId+'-message">إعداد الرسالة</button>':control('criteria','معايير التقييم'))+'</div>'+
          (contact?'':'<div class="recruitment-stage-config" id="'+sectionId+'-criteria" data-stage-panel="criteria" hidden>'+
          '<div class="recruitment-stage-rule-list" data-stage-rules>'+(stage.criteria??[]).map(criterionRow).join('')+'</div>'+
          '<div class="recruitment-stage-criterion-add"><label>معيار التقييم<select data-stage-rule-choice>'+
          options({'':'اختر معيارًا',...criterionOptions},'')+'</select></label>'+
          '<button type="button" class="button secondary compact" data-stage-rule-add disabled>إضافة</button></div></div>')+template;
      };
      const row = stage => {
        const label=esc(stage.id?stageName(stage):'');
        const occupied=occupiedStages.has(stage.id);
        return '<div class="recruitment-stage-edit" data-stage="'+esc(stage.id)+'" data-stage-kind="'+esc(stage.kind??'evaluation')+
          '" tabindex="0" role="group" aria-keyshortcuts="ArrowUp ArrowDown">'+
          '<span data-stage-drag-zone aria-hidden="true"></span><span class="recruitment-stage-number" aria-hidden="true"></span>'+
          '<div class="stage-editor-name" data-stage-name-text="'+label+'"><textarea data-stage-name aria-label="اسم المرحلة" rows="1" required maxlength="70" placeholder="اسم المرحلة">'+label+'</textarea></div>'+
          '<button type="button" class="stage-editor-remove" data-stage-remove aria-label="حذف المرحلة"'+
          (occupied?' aria-disabled="true" title="انقل المرشحين قبل حذف المرحلة"':'')+'>×</button>'+
          stageTools(stage,'stage-editor-section-'+(++stageRowNumber))+'</div>';
      };
      const readStages = element => [...element.querySelectorAll('[data-stage]')].map(stage=>{
        const input=stage.querySelector('[data-stage-name]');
        const label=input.value.trim().replace(/\s*\r?\n\s*/g,' ');
        if(!label){
          input.setCustomValidity('أدخل اسم المرحلة.');
          input.reportValidity();
          input.addEventListener('input',()=>input.setCustomValidity(''),{once:true});
          throw Error('أدخل اسم المرحلة.');
        }
        const criteria=[...stage.querySelectorAll('[data-stage-rule]')].map(rule=>({
          id:rule.dataset.stageRule,maxPoints:rule.querySelector('input').valueAsNumber,
        }));
        if(!criteria.every(rule=>Number.isInteger(rule.maxPoints)&&rule.maxPoints>=1&&rule.maxPoints<=100))
          throw Error('أدخل الحد الأعلى لكل معيار في مرحلة «'+label+'» من ١ إلى ١٠٠ نقطة.');
        const channel=stage.querySelector('[data-stage-channel]:checked');
        return {id:stage.dataset.stage,label,evaluatorId:stage.querySelector('[data-stage-evaluator]').value,criteria,
          ...(channel?{kind:'communication',channel:channel.value,messageTemplate:stage.querySelector('[data-stage-message]').value.trim()}:{})};
      });
      const dialog = drawer('تعديل مسار الترشيح','<form class="stage-editor-form"><div class="stage-editor-body">'+
        '<div class="stage-editor-list-heading"><p>ترتيب المراحل <bdi data-stage-count></bdi></p><small>اسحب من المساحة الفارغة</small></div>'+
        '<p class="sr-only" role="status" data-stage-order-feedback></p>'+
        '<div data-stages>'+editingCampaign.stages.map(row).join('')+'</div></div>'+
        '<footer class="stage-editor-footer"><p role="alert"></p><div>'+
        '<details class="stage-editor-add" data-stage-add-menu><summary class="button secondary" data-stage-new>+ إضافة مرحلة</summary>'+
        '<div role="group" aria-label="نوع المرحلة"><button type="button" data-stage-new-kind="evaluation">تقييم</button>'+
        '<button type="button" data-stage-new-kind="communication">تواصل</button></div></details>'+submit('حفظ التغييرات')+'</div></footer></form>',
        null,
        (_,element)=>{
          const stages=readStages(element);
          if(!stages.length || stages.length>12)throw Error('أضف من مرحلة واحدة إلى 12 مرحلة.');
          return {operation:'stages',campaignId:editingCampaign.id,stages};
        });
      dialog.id='recruitment-stage-editor';
      const list = dialog.querySelector('[data-stages]');
      const scrollArea=list.parentElement;
      const feedback=dialog.querySelector('[role=alert]');
      const orderFeedback=dialog.querySelector('[data-stage-order-feedback]');
      const stageCount=dialog.querySelector('[data-stage-count]');
      const addStage=dialog.querySelector('[data-stage-new]');
      const addMenu=dialog.querySelector('[data-stage-add-menu]');
      const stagesChanged=()=>{
        feedback.textContent='';
        list.dispatchEvent(new Event('input',{bubbles:true}));
      };
      const updateStageTools=stage=>{
        const name=stage.querySelector('[data-stage-name]');
        name.parentElement.dataset.stageNameText=name.value;
        const evaluator=stage.querySelector('[data-stage-evaluator]');
        stage.querySelector('[data-stage-assignee-name]').textContent=evaluator.selectedOptions[0]?.textContent??'غير مسند';
        const choice=stage.querySelector('[data-stage-rule-choice]');
        if(!choice)return;
        const rules=[...stage.querySelectorAll('[data-stage-rule]')];
        const chosen=new Set(rules.map(rule=>rule.dataset.stageRule));
        for(const option of choice.options)option.disabled=chosen.has(option.value);
        if(chosen.has(choice.value))choice.value='';
        stage.querySelector('[data-stage-rule-add]').disabled=!choice.value;
        stage.querySelector('[data-stage-toggle="criteria"] [data-stage-value]').textContent=rules.length
          ? numbers.format(rules.length)+' محددة' : 'غير محددة';
      };
      const renumber = () => {
        stageCount.textContent=numbers.format(list.children.length);
        if(list.children.length>=12){
          addStage.setAttribute('aria-disabled','true');
          addMenu.open=false;
        }else addStage.removeAttribute('aria-disabled');
        [...list.children].forEach((stage,index)=>{
          const position=numbers.format(index+1);
          stage.querySelector('.recruitment-stage-number').textContent=position;
          stage.setAttribute('aria-label','إعادة ترتيب المرحلة '+position);
          updateStageTools(stage);
        });
      };
      const motion=matchMedia('(prefers-reduced-motion: reduce)');
      const animations=new WeakMap();
      const moveStage = (stage,target,before) => {
        if (stage===target) return;
        if (stage.compareDocumentPosition(target)&Node.DOCUMENT_POSITION_FOLLOWING) target.after(stage);
        else target.before(stage);
        renumber();
        stagesChanged();
        orderFeedback.textContent='ترتيب «'+stage.querySelector('[data-stage-name]').value+'» الآن '+stage.querySelector('.recruitment-stage-number').textContent+'.';
        if(before) for(const row of list.children){
          const offset=before.get(row)-row.getBoundingClientRect().top;
          if(Math.abs(offset)>1)animations.set(row,row.animate([{transform:'translateY('+offset+'px)'},{transform:'translateY(0)'}],
            {duration:170,easing:'cubic-bezier(.2,.7,.25,1)'}));
        }
      };
      let held, dropTarget, scrollFrame;
      const highlight = target => {
        dropTarget?.classList.remove('recruitment-stage-drop');
        dropTarget=target;
        dropTarget?.classList.add('recruitment-stage-drop');
      };
      const targetAt = event => {
        const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-stage]');
        return target?.parentElement===list && target!==held.stage ? target : null;
      };
      const followPointer = y => {
        if(!motion.matches)held.stage.style.transform='translateY('+(y-held.y+scrollArea.scrollTop-held.scrollTop)+'px)';
      };
      const autoScroll=()=>{
        scrollFrame=undefined;
        if(!held?.position)return;
        const {clientX,clientY}=held.position;
        const area=scrollArea.getBoundingClientRect();
        if(clientX<area.left||clientX>area.right||clientY<area.top||clientY>area.bottom)return;
        const direction=clientY<area.top+32?-1:clientY>area.bottom-32?1:0;
        if(!direction)return;
        const before=scrollArea.scrollTop;
        scrollArea.scrollTop+=direction*8;
        if(scrollArea.scrollTop===before)return;
        followPointer(clientY);
        highlight(targetAt(held.position));
        scrollFrame=requestAnimationFrame(autoScroll);
      };
      list.addEventListener('pointerdown',event=>{
        const zone=event.target.closest('[data-stage-drag-zone]');
        if (!zone || held || event.button!==0) return;
        const stage=zone.closest('[data-stage]');
        stage.focus({preventScroll:true});
        held={pointer:event.pointerId,stage,x:event.clientX,y:event.clientY,scrollTop:scrollArea.scrollTop};
        list.setPointerCapture(event.pointerId);
      });
      list.addEventListener('pointermove',event=>{
        if(held?.pointer!==event.pointerId)return;
        if(!held.position){
          if(Math.hypot(event.clientX-held.x,event.clientY-held.y)<5)return;
          for(const row of list.children)animations.get(row)?.cancel();
          held.stage.classList.add('is-moving');
          list.classList.add('is-reordering');
        }
        held.position=event;
        followPointer(event.clientY);
        highlight(targetAt(event));
        if(scrollFrame===undefined)scrollFrame=requestAnimationFrame(autoScroll);
      });
      list.addEventListener('pointerup',event=>{
        if (held?.pointer!==event.pointerId) return;
        const {stage,position}=held;
        const target=position&&targetAt(event);
        const before=target&&!motion.matches?new Map([...list.children].map(row=>[row,row.getBoundingClientRect().top])):null;
        finishDrag();
        if(target){
          moveStage(stage,target,before);
          stage.focus({preventScroll:true});
        }
      });
      function finishDrag(){
        held?.stage.classList.remove('is-moving');
        held?.stage.style.removeProperty('transform');
        list.classList.remove('is-reordering');
        held=null;
        cancelAnimationFrame(scrollFrame);
        scrollFrame=undefined;
        highlight(null);
      }
      list.addEventListener('lostpointercapture',finishDrag);
      list.addEventListener('keydown',event=>{
        const stage=event.target;
        if (stage.matches('[data-stage-name]') && event.key==='Enter') {
          event.preventDefault();
          return;
        }
        if (!stage.matches('[data-stage]') || !['ArrowUp','ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        const target=event.key==='ArrowUp'?stage.previousElementSibling:stage.nextElementSibling;
        if (!target) return;
        for(const row of list.children)animations.get(row)?.cancel();
        moveStage(stage,target);
        stage.focus({preventScroll:true});
      });
      dialog.addEventListener('click',event=>{
        if(addMenu.open&&!addMenu.contains(event.target))addMenu.open=false;
        if(event.target.closest('[data-stage-new][aria-disabled=true]'))event.preventDefault();
        const newKind=event.target.closest('[data-stage-new-kind]')?.dataset.stageNewKind;
        if(newKind && list.children.length<12){
          addMenu.open=false;
          list.insertAdjacentHTML('beforeend',row({id:'',kind:newKind}));
          list.lastElementChild.querySelector('[data-stage-name]').focus();
          renumber();
          stagesChanged();
          return;
        }
        const stage=event.target.closest('[data-stage]');
        if(!stage)return;
        const token=event.target.closest('[data-template-token]')?.dataset.templateToken;
        if(token){
          const message=stage.querySelector('[data-stage-message]');
          const value=stageMessageTokens[token];
          if(message.value.length-message.selectionEnd+message.selectionStart+value.length<=message.maxLength){
            message.setRangeText(value,message.selectionStart,message.selectionEnd,'end');
            message.dispatchEvent(new Event('input',{bubbles:true}));
          }
          message.focus();
          return;
        }
        if(event.target.closest('[data-stage-remove]')){
          if(occupiedStages.has(stage.dataset.stage)){
            feedback.textContent='انقل المرشحين من هذه المرحلة قبل حذفها.';
            return;
          }
          if(list.children.length===1){
            feedback.textContent='لازم تبقى مرحلة واحدة على الأقل.';
            return;
          }
          const next=stage.nextElementSibling??stage.previousElementSibling;
          stage.remove();
          renumber();
          stagesChanged();
          next.querySelector('[data-stage-remove]').focus({preventScroll:true});
          return;
        }
        const toggle=event.target.closest('[data-stage-toggle]');
        if(toggle){
          const panel=stage.querySelector('[data-stage-panel="'+toggle.dataset.stageToggle+'"]');
          const opening=panel.hidden;
          for(const other of list.querySelectorAll('[data-stage-panel]'))other.hidden=true;
          for(const other of list.querySelectorAll('[data-stage-toggle]'))other.setAttribute('aria-expanded','false');
          if(opening){
            panel.hidden=false;
            toggle.setAttribute('aria-expanded','true');
            panel.scrollIntoView({block:'nearest'});
          }
          return;
        }
        if(event.target.closest('[data-stage-rule-add]')){
          const choice=stage.querySelector('[data-stage-rule-choice]');
          if(choice.value)stage.querySelector('[data-stage-rules]').insertAdjacentHTML('beforeend',criterionRow({id:choice.value,maxPoints:10}));
          stage.dispatchEvent(new Event('input',{bubbles:true}));
          stage.querySelector('[data-stage-rule-choice]').focus();
        }
        if(event.target.closest('[data-stage-rule-remove]')){
          event.target.closest('[data-stage-rule]').remove();
          stage.dispatchEvent(new Event('input',{bubbles:true}));
        }
        updateStageTools(stage);
      });
      addMenu.addEventListener('keydown',event=>{
        if(event.key==='Escape' && addMenu.open){
          event.preventDefault();
          event.stopPropagation();
          addMenu.open=false;
          addStage.focus();
        }
      });
      list.addEventListener('input',event=>{
        const stage=event.target.closest('[data-stage]');
        if(stage)updateStageTools(stage);
      });
      list.addEventListener('change',event=>{
        const stage=event.target.closest('[data-stage]');
        if(stage)updateStageTools(stage);
      });
      renumber();
    } else if (action==='add') {
      control.disabled=true;
      try { await update({operation:'add',campaignId,members:[...selected].map(([id,stage])=>({id,stage}))});selected.clear();draw(); }
      catch(error){host.querySelector('[data-recruit-error]').textContent=error.message;control.disabled=false;}
    }
  };
  draw();
  if(requestedCampaign){
    window.history.replaceState(window.history.state,'','#recruitment');
    const current=campaign(), item=person(requestedCandidate);
    const record=current?.members.find(member=>member.candidateId===requestedCandidate);
    if(item&&canSendRejection(record))openRejectionMessage(item,current,record.pendingRejection);
  }
}
