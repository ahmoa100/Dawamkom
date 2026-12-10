import { randomUUID } from 'node:crypto';
import { formatRecruitmentPhone, recruitmentPhoneKey as candidatePhone, recruitmentContactPhoneKeys, recruitmentPhoneList, recruitmentPhoneListLimit } from './public/recruitment-phone.js';
import {filterRecruitmentContacts, isFinalDecisionStage, matchesRecruitmentContact, nominationExclusionReasons, nominationHireOptions, recruitmentEnglishName, recruitmentLookup, visitResponseDay, visitResponseDeadline, visitResponseReminderDays} from './public/recruitment-contacts.js';
import {westernDigits} from './public/staff-options.js';

export const recruitmentSources = {jadarat:'جدارات',tamheer:'تمهير',other:'أخرى'};
export const candidateFields = ['name','nameEn','identityNumber','phone','phone2','email','city','nationality','age','gender','maritalStatus','drives','children','experience','employed','mixedWork','specialty','language','availability','accommodation'];
const intakeStatuses = ['contact','form','pool'];
const scoreLimits = {english:6,teaching:5,communication:5};
const englishLevelScale = 'levels-20';
const validScore = (key,value,scale) => Object.hasOwn(scoreLimits,key) && Number.isInteger(value) && value>=1 &&
  value<=(key==='english' && scale===englishLevelScale ? 20 : scoreLimits[key]);
const defaultCriteria = [
  ['english','اللغة الإنجليزية','E'],
  ['attire','الالتزام بالزي المهني','👔'],
  ['communication','وضوح التواصل','💬'],
  ['teaching','العرض التدريسي','📚'],
  ['specialty','المعرفة بالتخصص','🎓'],
  ['professional','التعامل المهني','🤝'],
  ['availability','التفرغ','🗓'],
  ['problem-solving','حل المشكلات','🧩'],
  ['digital','المهارات الرقمية','💻'],
].map(([id,label,icon])=>({id,label,icon}));
export const recruitmentCriteria = data => {
  const archived = new Set(data.archivedCriteriaIds??[]);
  return [...defaultCriteria,...(data.criteriaLibrary??[])].map(item=>archived.has(item.id)?{...item,archived:true}:item);
};
const priorities = ['high', 'medium', 'low'];
const finalOutcomes = ['excluded', 'hired'];
const outcomes = ['active', 'later', ...finalOutcomes];
const stages = ['hr', 'language', 'manager', 'decision'];
const exclusionDestinations = {
  inappropriateConduct:['القائمة السوداء',/^القائمة السوداء$/u],
  formerTamheer:['تمهير سابق',/^(?:موظف )?تمهير سابق(?:ا| معنا)?$/u],
  formerEmployee:['موظف سابق',/^موظف سابق(?:ا| معنا)?$/u],
};

export const recruitmentState = workspace => workspace.recruitment ?? { version: 0, candidates: [], campaigns: [] };

const rejectionDay=24*60*60*1000;
const rejectionActor=id=>id==='public-demo'||id?.startsWith('company:')?'account-owner':id?.replace(/^employee:/,'');
function rejectionPath(campaign,member) {
  const stages=new Map(campaign.stages.map(stage=>[stage.id,stage]));
  const reviews=[...(member.reviews??[]),...(campaign.evaluationResets??[]).flatMap(reset=>
    (reset.candidates??[]).filter(item=>item.candidateId===member.candidateId).flatMap(item=>item.reviews??[]))];
  const evaluations=reviews.filter(review=>stages.get(review.stage)?.kind!=='communication');
  const dates=evaluations.map(review=>Date.parse(review.at||review.date+'T00:00:00+03:00')).filter(Number.isFinite);
  const first=dates.length?Math.min(...dates):null;
  return {evaluated:evaluations.length>0,firstEvaluatedAt:first===null?null:new Date(first).toISOString(),
    dueAt:first===null?null:new Date(first+14*rejectionDay).toISOString(),
    reviewerIds:[...new Set([...campaign.stages.map(stage=>stage.evaluatorId),
      ...reviews.flatMap(review=>[review.assessorId,rejectionActor(review.actorId)])].filter(Boolean))]};
}

export function recruitmentRejectionAlerts(data,viewer,{details=true,now=Date.now()}={}) {
  const expected=[];
  for(const campaign of data.campaigns)for(const member of campaign.members){
    const pending=member.pendingRejection;
    if(!pending||!pending.reviewerIds.includes(viewer))continue;
    const due=pending.dueAt?Date.parse(pending.dueAt):null;
    if(due!==null&&now<due-3*rejectionDay)continue;
    const overdue=due!==null&&now>=due;
    expected.push({campaignId:campaign.id,candidateId:member.candidateId,overdue,dueAt:pending.dueAt});
  }
  if(!expected.length)return [];
  const candidates=details?new Map(data.candidates.map(candidate=>[candidate.id,candidate.name])):null;
  return expected.map(({campaignId,candidateId,overdue,dueAt})=>({
    id:'recruitment-rejection:'+campaignId+':'+candidateId+':'+(overdue?'overdue':'due'),overdue,dueAt,
    ...(details?{campaignId,candidateId,name:candidates.get(candidateId)}:{}),
  }));
}

export function recruitmentVisitResponseAlerts(data,viewer,{now=Date.now(),branches}={}) {
  const candidates=new Map(data.candidates.map(candidate=>[candidate.id,candidate.name]));
  const alerts=[];
  for(const campaign of data.campaigns){
    if(branches && !branches.includes(campaign.branch))continue;
    for(const member of campaign.members){
      const response=member.visitResponse;
      if(!response||member.outcome!=='active')continue;
      const due=Date.parse(response.dueAt);
      if(!Number.isFinite(due)||now<due-visitResponseReminderDays*visitResponseDay)continue;
      const evaluator=campaign.stages.find(stage=>stage.id===member.stage)?.evaluatorId;
      if(viewer!=='account-owner'&&viewer!==rejectionActor(response.attendedBy??response.openedBy)&&viewer!==evaluator)continue;
      const pending=member.pendingRejection;
      if(pending?.reviewerIds?.includes(viewer)&&(!pending.dueAt||Date.parse(pending.dueAt)<=due))continue;
      const overdue=now>=due;
      alerts.push({id:['recruitment-visit-response',campaign.id,member.candidateId,response.id,overdue?'overdue':'due'].join(':'),
        campaignId:campaign.id,candidateId:member.candidateId,name:candidates.get(member.candidateId),dueAt:response.dueAt,overdue});
    }
  }
  return alerts;
}

function archiveCampaignMembers(campaign, members, actorId) {
  const ids = new Set(members.map(member => member.candidateId));
  const removedAt = new Date().toISOString();
  (campaign.removedMembers ??= []).push(...members.map(member => ({...member,removedAt,removedBy:actorId})));
  campaign.members = campaign.members.filter(member => !ids.has(member.candidateId));
}

function addCampaignContacts(campaign, rows) {
  const members = new Set(campaign.members.map(member=>member.candidateId));
  const removed = new Map((campaign.removedMembers ?? []).map(member=>[member.candidateId,member]));
  const restored = new Set();
  for (const {id,stage} of rows) {
    if (members.has(id)) continue;
    const old = removed.get(id);
    if (old) {
      const {removedAt,removedBy,decisionReason,exclusionReason,decisionNote,hireType,staffDraftId,rejectionNotice,...member} = old;
      const previousDecision = finalOutcomes.includes(member.outcome);
      campaign.members.push({...member,stage,outcome:previousDecision?'active':member.outcome,
        ...(!previousDecision&&decisionReason?{decisionReason}:{}),
        removalHistory:[...(member.removalHistory??[]).slice(-19),{at:removedAt,by:removedBy,outcome:member.outcome,
          ...(decisionReason?{decisionReason}:{}),...(exclusionReason?{exclusionReason}:{}),
          ...(decisionNote?{decisionNote}:{}),...(hireType?{hireType}:{}),...(staffDraftId?{staffDraftId}:{}),...(rejectionNotice?{rejectionNotice}:{})}]});
      restored.add(old);
    } else campaign.members.push({candidateId:id,stage,priority:'medium',outcome:'active',reviews:[]});
    members.add(id);
  }
  if (restored.size) campaign.removedMembers=campaign.removedMembers.filter(member=>!restored.has(member));
}

export function normalizeRecruitmentPhones(workspace) {
  let changed = false;
  for (const contact of workspace.recruitment?.candidates ?? []) {
    const phone = formatRecruitmentPhone(contact.phone);
    if (typeof phone === 'string' && /^9665\d{8}$/.test(phone) && (contact.phone !== phone || contact.number !== phone)) {
      contact.phone = contact.number = phone;
      changed = true;
    }
    const second = formatRecruitmentPhone(contact.phone2);
    if (typeof second === 'string' && /^9665\d{8}$/.test(second) && contact.phone2 !== second) {
      contact.phone2 = second;
      changed = true;
    }
  }
  return changed;
}

export function recruitmentEnglishAssessments(data) {
  const latest = new Map();
  const record = (candidateId, value, assessment, scale) => {
    if (!validScore('english',value,scale)) return;
    const previous = latest.get(candidateId);
    if (previous && (previous.at ?? previous.date) > (assessment.at ?? assessment.date)) return;
    latest.set(candidateId,{value,by:assessment.by,date:assessment.date,at:assessment.at,
      ...(scale===englishLevelScale?{scale}:{}),
    });
  };
  for (const campaign of data.campaigns) for (const member of [...campaign.members,...(campaign.removedMembers??[])]) {
    for (const review of member.reviews) record(member.candidateId,review.scores?.english,review,review.englishScale);
  }
  for (const candidate of data.candidates) {
    const assessment = candidate.englishAssessment;
    if (assessment) record(candidate.id,assessment.value,assessment,assessment.scale);
  }
  return latest;
}

export function recruitmentSuggestions(data, campaign, assessments) {
  const history = new Map();
  for (const previous of data.campaigns) {
    for (const member of [...previous.members, ...(previous.removedMembers ?? [])]) {
      if (!history.has(member.candidateId)) history.set(member.candidateId, []);
      history.get(member.candidateId).push({campaign:previous, member});
    }
  }
  const nominated = new Set(campaign.members.map(member => member.candidateId));
  const terms = (campaign.criteria ?? '').split(/[,،\n]+/).map(recruitmentLookup).filter(Boolean);
  const requirements = campaign.requirements ?? [];
  const formerEnglishBandMinimum = {1:3,2:6,3:10,4:14,5:18};
  const matches = [];
  for (const item of data.candidates) {
    if (item.removedFromContactsOn || item.excluded || item.doNotContact ||
      (item.intakeStatus ?? 'pool') !== 'pool' || nominated.has(item.id)) continue;
    const previous = history.get(item.id) ?? [];
    const reviews = previous.flatMap(({member}) => member.reviews);
    const evidence = recruitmentLookup([item.specialty,item.language,item.experience,item.availability,
      ...reviews.map(review => review.rating)].filter(Boolean).join(' '));
    const matched = terms.filter(term => evidence.includes(term));
    if (terms.length && !requirements.length && !matched.length) continue;
    const missing = terms.filter(term => !evidence.includes(term));
    const checks = requirements.map(rule => {
      const latest = reviews.reduceRight((best,review) => review.scores?.[rule.category] !== undefined &&
        (!best || (review.at ?? review.date) > (best.at ?? best.date)) ? review : best, null);
      const score = (rule.category === 'english' ? assessments.get(item.id) : null) ??
        (latest && {value:latest.scores[rule.category],scale:latest.englishScale});
      const threshold = rule.category === 'english' && score?.scale === englishLevelScale
        ? formerEnglishBandMinimum[rule.minimum] : rule.minimum;
      return {...rule,score,passes:score?.value >= threshold};
    });
    const qualified = !missing.length && !checks.some(rule => rule.required && !rule.passes);
    const passed = new Set(previous.filter(({campaign:old}) => recruitmentLookup(old.job) === recruitmentLookup(campaign.job))
      .flatMap(({member}) => member.reviews.filter(review => ['اجتاز','مرتفع','متقدم'].includes(review.rating)).map(review => review.stage)));
    const stage = campaign.stages.find(stage => !qualified || stage.id === 'manager' || !passed.has(stage.id)) ?? campaign.stages.at(-1);
    matches.push({item:{id:item.id,name:item.name,source:item.source,englishAssessment:Boolean(assessments.get(item.id))},
      stage,matched,missing,checks,rank:matched.length+checks.filter(rule=>rule.passes).length});
  }
  return matches.sort((a,b) => b.rank-a.rank);
}

export function recruitmentContactPage(data, today, search) {
  const campaignId = search.get('campaign');
  const rawQuery = search.get('query') ?? '';
  const query = rawQuery.slice(0,300);
  let matches, unmatchedPhones, members, campaignStages;
  if (campaignId) {
    const campaign = data.campaigns.find(item => item.id === campaignId);
    if (!campaign) return {contacts:[],total:0,page:0};
    members = new Map(campaign.members.map(member => [member.candidateId,member.stage]));
    campaignStages = new Map((campaign.stages??[]).map(({id,label})=>[id,{id,label}]));
    const canShow = item => !item.removedFromContactsOn && (members.has(item.id)
      ? Boolean(query.trim()) : !item.excluded && !item.doNotContact);
    if (rawQuery.length > 4000) return {contacts:[],total:0,page:0,phoneLimit:recruitmentPhoneListLimit};
    const phones = recruitmentPhoneList(rawQuery,{includeSingle:search.get('phoneList')==='1'});
    if (phones) {
      if (phones.keys.length > recruitmentPhoneListLimit)
        return {contacts:[],total:0,page:0,phoneLimit:recruitmentPhoneListLimit};
      const byPhone = new Map(phones.keys.map(phone=>[phone,[]]));
      for (const item of data.candidates) {
        if (!canShow(item)) continue;
        for (const key of recruitmentContactPhoneKeys(item)) byPhone.get(key)?.push(item);
      }
      matches = [...new Map([...byPhone.values()].flat().map(item=>[item.id,item])).values()];
      unmatchedPhones = [...byPhone.values()].filter(contacts=>!contacts.length).length;
    } else {
      matches = data.candidates.filter(item => canShow(item) && matchesRecruitmentContact(item,query));
    }
  } else {
    matches = filterRecruitmentContacts(data,{
      source:search.get('source') ?? 'all', city:search.get('city') ?? '', owner:search.get('owner') ?? '',
      status:search.get('status') ?? 'all', query,
    },today);
  }
  const limit = campaignId ? 50 : 10;
  const page = Math.min(Math.max(0,Number.parseInt(search.get('page'),10)||0),Math.max(0,Math.ceil(matches.length/limit)-1));
  const assessmentIds = campaignId ? null : new Set(recruitmentEnglishAssessments(data).keys());
  const contacts = matches.slice(page*limit,(page+1)*limit).map(item => campaignId
    ? {id:item.id,name:item.name,phone:item.phone||item.number,phone2:item.phone2,...(members.has(item.id)
        ? {alreadyAdded:true,stage:campaignStages.get(members.get(item.id))??{id:members.get(item.id)}} : {})}
    : {id:item.id,name:item.name,source:item.source,city:item.city,intakeStatus:item.intakeStatus,
      excluded:item.excluded,doNotContact:item.doNotContact,contactOwnerId:item.contactOwnerId,
      lastContactOn:item.lastContactOn,applicationsCount:item.applications?.length??0,englishAssessment:assessmentIds.has(item.id)});
  return {contacts,total:matches.length,page,...(unmatchedPhones===undefined?{}:{unmatchedPhones})};
}

export function updateRecruitment(data, body, actor, today, branches, access, actorId = actor, contactOwners = [], stageEvaluators = [], stageAssignees = stageEvaluators, staffDraft = null) {
  const require = (condition, message) => { if (!condition) throw new Error(message); };
  const field = (value, limit, required = false) => {
    require(typeof value === 'string' && value.trim().length <= limit && (!required || value.trim()), 'تحقق من الحقول المطلوبة.');
    return value.trim();
  };
  require(body.version === data.version, 'تغيّرت بيانات التوظيف. حدّث الصفحة وحاول مرة أخرى.');
  const candidate = data.candidates.find(item => item.id === body.candidateId);
  const campaign = data.campaigns.find(item => item.id === body.campaignId);
  const member = campaign?.members.find(item => item.candidateId === candidate?.id);
  const sources = {...recruitmentSources,...data.sources};
  const eligibleSource = source => {
    if (body.tamheerEligible === undefined) return source;
    require((source==='jadarat'||source==='tamheer') && typeof body.tamheerEligible==='boolean',
      'حدد أهلية تمهير لجهة اتصال في جدارات أو تمهير.');
    return body.tamheerEligible ? 'tamheer' : 'jadarat';
  };
  const validateSecondPhone = (value, primary, existing) => {
    const phone = field(value,40);
    if (!phone) return '';
    const key = candidatePhone(phone);
    require(/^[+\d٠-٩۰-۹()\s.\-]+$/u.test(phone) && key.length>=8 && key.length<=15,'رقم الجوال الثاني غير صحيح.');
    require(key!==candidatePhone(primary),'رقم الجوال الثاني يجب أن يختلف عن الجوال الأساسي.');
    require(!existing(key),'رقم الجوال الثاني مسجّل لدى جهة اتصال أخرى.');
    return formatRecruitmentPhone(phone);
  };
  const englishName=({name,nameEn})=>({
    nameEn:nameEn||recruitmentEnglishName(name).slice(0,200),nameEnGenerated:!nameEn,
  });
  const contactField=(key,value)=>{
    if(key!=='identityNumber')return field(value,['phone','phone2'].includes(key)?40:200,['name','phone'].includes(key));
    const identityNumber=westernDigits(field(value,20));
    require(!identityNumber||/^\d{5,20}$/.test(identityNumber),'رقم الهوية يجب أن يتكون من ٥ إلى ٢٠ رقمًا.');
    return identityNumber;
  };
  const addCandidate = (row, source, existing) => {
    const details = Object.fromEntries(candidateFields.map(key=>[key,contactField(key,row[key]??'')]));
    if(!details.identityNumber)delete details.identityNumber;
    const number = candidatePhone(details.phone);
    require(number.length>=8 && number.length<=15,'رقم الجوال غير صحيح.');
    const previous = existing.get(number);
    require(!previous,'رقم الجوال مسجّل مسبقًا في تبويب '+(sources[previous?.source]??sources.other)+'.');
    details.phone2=validateSecondPhone(details.phone2,details.phone,key=>existing.has(key));
    const intakeStatus=row.intakeStatus ?? 'contact';
    require(intakeStatuses.includes(intakeStatus),'اختر حالة تسجيل صالحة.');
    const contact = {id:randomUUID(),...details,...englishName(details),phone:formatRecruitmentPhone(details.phone),number,source,createdOn:today,intakeStatus};
    data.candidates.push(contact);
    for (const key of recruitmentContactPhoneKeys(contact)) existing.set(key,contact);
  };
  const recordContactChange = (contact, note, previousSource, countsAsContact = true) => {
    const {source} = contact;
    contact.contactHistory = [...(contact.contactHistory??[]), {
      date:today, by:actor, note, status:contact.intakeStatus??'pool', doNotContact:Boolean(contact.doNotContact),
      ...(source!==previousSource ? {previousSource,source} : {}),
    }];
    if (!(data.contactMerges ?? []).some(merge=>merge.keepId===contact.id)) contact.contactHistory=contact.contactHistory.slice(-100);
    if (note && countsAsContact) contact.lastContactOn=today;
  };
  const finalizeNomination = (outcome,exclusionReason,decisionNote,hireType) => {
    require(member && !candidate.excluded && !candidate.removedFromContactsOn && finalOutcomes.includes(outcome),
      'المرشح أو نتيجة الترشيح غير متاحة. حدّث القائمة وحاول مرة أخرى.');
    const previousSource=candidate.source;
    const previousDoNotContact=candidate.doNotContact;
    const destinationRule = exclusionDestinations[exclusionReason];
    if (destinationRule) {
      const [label,pattern]=destinationRule;
      let destination=Object.keys(sources).find(id=>pattern.test(recruitmentLookup(sources[id]).replace(/\p{M}/gu,'').trim().replace(/\s+/gu,' ')));
      if (!destination) {
        destination=randomUUID();
        (data.sources??={})[destination]=label;
      }
      candidate.source=destination;
      if(exclusionReason==='inappropriateConduct')candidate.doNotContact=true;
    }
    if (exclusionReason) member.exclusionReason=exclusionReason;
    if (staffDraft) {
      candidate.doNotContact=true;
      member.hireType=hireType;
      member.staffDraftId=staffDraft.id;
    }
    if(decisionNote)member.decisionNote=decisionNote;
    if(decisionNote||candidate.source!==previousSource||candidate.doNotContact!==previousDoNotContact)
      recordContactChange(candidate,decisionNote,previousSource,false);
    member.outcome=outcome;
    archiveCampaignMembers(campaign,[member],actorId);
  };
  const readScorecard = (rows, previous = []) => {
    const existing = new Map(previous.map(item=>[item.id,item]));
    const allowed = new Set(recruitmentCriteria(data).filter(item=>!item.archived||existing.has(item.id)).map(item=>item.id));
    require(Array.isArray(rows) && rows.length <= allowed.size &&
      new Set(rows.map(row => row?.id)).size === rows.length &&
      rows.every(row => row && allowed.has(row.id)), 'اختر معايير مختلفة من المكتبة.');
    return rows.map(({id}) => ({id,addedAt:existing.get(id)?.addedAt ?? (campaign ? today : '')}));
  };
  if (body.operation === 'bulk-contacts') {
    require(access.edit,'تحتاج صلاحية تعديل التوظيف.');
    const {selection,action} = body;
    const validIds = ids => Array.isArray(ids) && ids.length<=data.candidates.length &&
      ids.every(id=>typeof id==='string') && new Set(ids).size===ids.length;
    require(Number.isSafeInteger(selection?.count) && selection.count>0 && selection.count<=data.candidates.length,
      'حدد جهات الاتصال المطلوبة.');
    let contacts;
    if (selection.filters) {
      const {source,city,owner,status,query}=selection.filters;
      require((source==='all'||(typeof source==='string'&&Object.hasOwn(sources,source))) &&
        [city,owner,query].every(value=>typeof value==='string') &&
        ['all','active','blocked',...intakeStatuses].includes(status) && validIds(selection.excludedIds),
        'تحقق من محددات جهات الاتصال.');
      const excluded=new Set(selection.excludedIds);
      contacts=filterRecruitmentContacts(data,selection.filters,today).filter(item=>!excluded.has(item.id));
    } else {
      require(validIds(selection.ids),'حدد جهات اتصال مختلفة.');
      const ids=new Set(selection.ids);
      contacts=data.candidates.filter(item=>ids.has(item.id)&&!item.removedFromContactsOn);
      require(contacts.length===ids.size,'تغيّرت قائمة جهات الاتصال. راجع التحديد وحاول مرة أخرى.');
    }
    require(contacts.length===selection.count,'تغيّرت نتائج البحث. راجع التحديد وحاول مرة أخرى.');
    const result={changed:0,already:0,blocked:0};
    if (action === 'add-to-campaign') {
      require(campaign && campaign.deadline>=today && campaign.stages.some(stage=>stage.id===body.stage),
        'اختر ترشيحًا مفتوحًا ومرحلة متاحة.');
      const members=new Set(campaign.members.map(member=>member.candidateId));
      const entries=[];
      for (const contact of contacts) {
        if (members.has(contact.id)) result.already++;
        else if (contact.excluded || contact.doNotContact) result.blocked++;
        else entries.push({id:contact.id,stage:body.stage});
      }
      addCampaignContacts(campaign,entries);
      result.changed=entries.length;
    } else {
      require(action==='do-not-contact' || (action==='move-to-tab' && typeof body.source==='string' && Object.hasOwn(sources,body.source)),
        'اختر إجراءً أو تبويبًا متاحًا.');
      const note=action==='move-to-tab' ? field(body.contactNote??'',500) : '';
      for (const contact of contacts) {
        const previousSource=contact.source;
        if (action==='do-not-contact' ? contact.doNotContact : previousSource===body.source) { result.already++; continue; }
        if (action==='do-not-contact') contact.doNotContact=true;
        else contact.source=body.source;
        recordContactChange(contact,note,previousSource,false);
        result.changed++;
      }
    }
    data.version++;
    return result;
  } else if (body.operation === 'candidate' || body.operation === 'import') {
    require(access.edit && Object.hasOwn(sources,body.source),'تحقق من الصلاحيات ومصدر التقديم.');
    const rows = body.operation==='candidate'?[body]:body.rows;
    const source = body.operation==='candidate' ? eligibleSource(body.source) : body.source;
    require(Array.isArray(rows)&&rows.length>=1&&rows.length<=100,'اختر من ١ إلى ١٠٠ متقدم في كل دفعة حفظ.');
    const existing = new Map();
    for (const item of data.candidates) {
      if (item.removedFromContactsOn) continue;
      for (const key of recruitmentContactPhoneKeys(item)) if (!existing.has(key)) existing.set(key,item);
    }
    for (const row of rows) {
      require(row && typeof row==='object' && !Array.isArray(row),'سجل غير صالح.');
      if (body.operation==='import' && Object.hasOwn(row,'existingContactId')) {
        const phone = field(row.phone,40,true);
        const contact = existing.get(candidatePhone(phone));
        const previousSource = contact?.source??'other';
        require(typeof row.existingContactId==='string' && contact?.id===row.existingContactId &&
          previousSource===row.previousSource && previousSource!==source,
          'تغيّر تبويب جهة اتصال أو رقمها. راجع الاختيارات قبل الحفظ.');
        contact.source=source;
        recordContactChange(contact,'',previousSource);
      } else {
        addCandidate(row,source,existing);
      }
    }
  } else if (body.operation === 'english-assessment') {
    const scale=body.englishScale;
    require(access.edit && candidate && (scale===undefined || scale===englishLevelScale) &&
      validScore('english',body.level,scale),'اختر مستوى اللغة الإنجليزية بعد الاختبار.');
    candidate.englishAssessment = {value:body.level,by:actor,date:today,at:new Date().toISOString(),
      ...(scale===englishLevelScale?{scale}:{}),
    };
  } else if (body.operation === 'intake' || body.operation === 'edit-contact') {
    const intakeStatus = body.intakeStatus ?? candidate?.intakeStatus ?? 'pool';
    require(access.edit && candidate && !candidate.removedFromContactsOn && intakeStatuses.includes(intakeStatus) && typeof body.doNotContact==='boolean',
      'تحقق من حالة التسجيل والصلاحيات.');
    const usedByAnother=key=>data.candidates.some(item=>
      item.id!==candidate.id && !item.removedFromContactsOn && recruitmentContactPhoneKeys(item).includes(key));
    const editing=body.operation==='edit-contact';
    const previousPhone=candidate.phone||candidate.number||'';
    const phone=editing&&Object.hasOwn(body,'phone')?contactField('phone',body.phone):previousPhone;
    const changedPhone=candidatePhone(phone)!==candidatePhone(previousPhone);
    if(changedPhone){
      const key=candidatePhone(phone);
      require(/^[+\d٠-٩۰-۹()\s.\-]+$/u.test(phone)&&key.length>=8&&key.length<=15,'رقم الجوال غير صحيح.');
      require(!usedByAnother(key),'رقم الجوال مسجّل لدى جهة اتصال أخرى.');
    }
    if(changedPhone || (Object.hasOwn(body,'phone2') && body.phone2 !== (candidate.phone2 ?? ''))) {
      const second=validateSecondPhone(body.phone2??candidate.phone2??'',phone,usedByAnother);
      if (second) candidate.phone2=second;
      else delete candidate.phone2;
    }
    if(editing){
      for(const key of candidateFields){
        if(!['phone','phone2','nameEn'].includes(key)&&Object.hasOwn(body,key))candidate[key]=contactField(key,body[key]);
      }
      if(phone!==previousPhone){
        candidate.phone=formatRecruitmentPhone(phone);
        candidate.number=candidatePhone(phone);
      }
      if(Object.hasOwn(body,'nameEn')||!candidate.nameEn||candidate.nameEnGenerated)Object.assign(candidate,
        englishName({name:candidate.name,nameEn:Object.hasOwn(body,'nameEn')?contactField('nameEn',body.nameEn):''}));
    }
    const previousSource=candidate.source;
    require(body.source===undefined || (typeof body.source==='string' && Object.hasOwn(sources,body.source)),
      'اختر تبويبًا متاحًا لجهة الاتصال.');
    const source=eligibleSource(body.source??previousSource);
    const note=field(body.contactNote??'',500);
    if (body.contactOwnerId!==undefined) {
      require(body.contactOwnerId==='' || contactOwners.some(owner=>owner.id===body.contactOwnerId),'اختر مسؤول توظيف متاحًا.');
      candidate.contactOwnerId=body.contactOwnerId;
    }
    const changed=(candidate.intakeStatus??'pool')!==intakeStatus || Boolean(candidate.doNotContact)!==body.doNotContact;
    candidate.intakeStatus=intakeStatus;
    candidate.doNotContact=body.doNotContact;
    candidate.source=source;
    if (note || changed || source!==previousSource) {
      recordContactChange(candidate,note,previousSource);
    }
  } else if (body.operation === 'delete-contact') {
    require(access.edit && candidate && !candidate.removedFromContactsOn,'جهة الاتصال غير متاحة أو لا تملك صلاحية حذفها.');
    require(!data.campaigns.some(item=>item.members.some(entry=>entry.candidateId===candidate.id&&entry.pendingRejection)),
      'أرسل رسالة الاستبعاد قبل حذف جهة الاتصال.');
    const usedInCampaign = data.campaigns.some(item => [...item.members,...(item.removedMembers??[])].some(entry=>entry.candidateId===candidate.id));
    if (usedInCampaign) candidate.removedFromContactsOn=today;
    else data.candidates=data.candidates.filter(item=>item.id!==candidate.id);
  } else if (body.operation === 'source') {
    require(access.edit,'تحتاج صلاحية تعديل التوظيف.');
    const label=field(body.label,60,true);
    require(!Object.values(sources).some(name=>name.toLowerCase()===label.toLowerCase()),'هذا المصدر موجود.');
    (data.sources??={})[randomUUID()]=label;
  } else if (body.operation === 'add-criterion') {
    require(access.edit,'تحتاج صلاحية تعديل التوظيف.');
    const label = field(body.label,70,true);
    const icon=body.icon??'★';
    require(['E','👔','💬','📚','🎓','🤝','🗓','🧩','💻','★'].includes(icon),'اختر أيقونة من المكتبة.');
    const active = recruitmentCriteria(data).filter(item=>!item.archived);
    require(active.length < defaultCriteria.length + 100 && !active.some(item => item.label === label),'المعيار موجود أو وصلت المكتبة للحد الأقصى.');
    (data.criteriaLibrary??=[]).push({id:randomUUID(),label,icon});
  } else if (body.operation === 'delete-criterion') {
    require(access.edit && recruitmentCriteria(data).some(item=>item.id===body.criterionId&&!item.archived),
      'المعيار غير متاح أو لا تملك صلاحية حذفه.');
    (data.archivedCriteriaIds??=[]).push(body.criterionId);
  } else if (body.operation === 'criteria') {
    require(access.edit,'تحتاج صلاحية تعديل التوظيف.');
    data.criteria=field(body.criteria,500);
  } else if (body.operation === 'campaign') {
    require(access.edit && Object.hasOwn(sources,body.source) && (body.branch === 'all' || branches.some(branch => branch.id === body.branch)), 'اختر المصدر والفرع.');
    require(typeof body.deadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.deadline) &&
      Number.isFinite(Date.parse(body.deadline)) && new Date(body.deadline).toISOString().slice(0, 10) === body.deadline &&
      body.deadline >= today, 'اختر تاريخ إغلاق صحيحًا.');
    const requirements=body.requirements??[];
    require(Array.isArray(requirements) && requirements.length<=3 &&
      new Set(requirements.map(row=>row?.category)).size===requirements.length &&
      requirements.every(row=>row && validScore(row.category,row.minimum) && typeof row.required==='boolean'),'تحقق من درجات متطلبات الترشيح.');
    data.campaigns.push({ id: randomUUID(), title: field(body.title, 120, true), job: field(body.job, 120, true),
      source: body.source, branch: body.branch, deadline: body.deadline, criteria: field(body.criteria, 500), requirements, scorecard: readScorecard(body.scorecard??[]), members: [],
      stages: stages.map(id => ({ id })) });
  } else {
    require(access.edit && campaign, 'الترشيح غير متاح أو لا تملك صلاحية تعديله.');
    if (body.operation === 'delete-campaign') {
      require(!campaign.members.some(item=>item.pendingRejection),'أرسل رسائل الاستبعاد المعلقة قبل حذف الترشيح.');
      data.campaigns=data.campaigns.filter(item=>item.id!==campaign.id);
    } else if (body.operation === 'scorecard') {
      campaign.scorecard = readScorecard(body.scorecard,campaign.scorecard);
    } else if (body.operation === 'stages') {
      require(Array.isArray(body.stages) && body.stages.length >= 1 && body.stages.length <= 12, 'أضف مرحلة واحدة على الأقل.');
      const ids = new Set();
      const library = recruitmentCriteria(data);
      const edited = body.stages.map(stage => {
        require(stage && typeof stage === 'object', 'مرحلة غير صالحة.');
        const previous = campaign.stages.find(item => item.id === stage.id);
        require(!stage.id || (previous && !ids.has(stage.id)), 'مرحلة غير صالحة أو مكررة.');
        const id = previous?.id ?? randomUUID();
        ids.add(id);
        const evaluatorId=stage.evaluatorId ?? previous?.evaluatorId ?? '';
        const criteria=stage.criteria ?? previous?.criteria ?? [];
        const kind=stage.kind ?? previous?.kind ?? 'evaluation';
        const channel=stage.channel ?? previous?.channel;
        const message=stage.messageTemplate ?? previous?.messageTemplate ?? '';
        const previousCriteria=new Set(previous?.criteria?.map(item=>item.id));
        const allowedCriteria=new Set(library.filter(item=>!item.archived||previousCriteria.has(item.id)).map(item=>item.id));
        require(typeof evaluatorId==='string' && (!evaluatorId || evaluatorId===previous?.evaluatorId ||
          stageAssignees.some(assignee=>assignee.id===evaluatorId)),'اختر مسؤول تقييم متاحًا.');
        require(kind==='evaluation'||kind==='communication','اختر نوع مرحلة صالحًا.');
        require(kind==='communication' ? ['whatsapp','email'].includes(channel) : stage.channel===undefined,
          'اختر واتساب أو إيميل لمرحلة التواصل.');
        require(kind==='communication'||stage.messageTemplate===undefined,'اختر مرحلة تواصل لإعداد الرسالة.');
        require(Array.isArray(criteria) && criteria.length<=allowedCriteria.size &&
          new Set(criteria.map(item=>item?.id)).size===criteria.length &&
          criteria.every(item=>item && allowedCriteria.has(item.id) && Number.isInteger(item.maxPoints) && item.maxPoints>=1 && item.maxPoints<=100),
          'اختر معايير مختلفة وحدد لكل معيار من ١ إلى ١٠٠ نقطة.');
        require(kind!=='communication'||!criteria.length,'مرحلة التواصل لا تتضمن معايير تقييم.');
        return {id,label:field(stage.label,70,true),...(evaluatorId?{evaluatorId}:{}),
          ...(kind==='communication'?{kind,channel,messageTemplate:field(message,1000)}:{}),
          ...(criteria.length?{criteria:criteria.map(({id,maxPoints})=>({id,maxPoints}))}:{}),
        };
      });
      require(campaign.members.every(item => ids.has(item.stage)), 'انقل المتقدمين من المرحلة قبل حذفها.');
      require(campaign.members.every(item=>!item.pendingRejection||edited.at(-1)?.id===item.stage), 'أبق مرحلة مراجعة القرار أخيرة حتى تُرسل رسائل الاستبعاد.');
      campaign.stages = edited;
    } else if (body.operation === 'add' || body.operation === 'add-contacts-to-stage') {
      const direct = body.operation === 'add-contacts-to-stage';
      const selected = direct ? body.contactIds : body.members;
      require(campaign.deadline >= today, 'انتهت فترة الترشيح.');
      require(Array.isArray(selected) && selected.length > 0 && selected.length <= 100, 'حدد الأسماء التي تريد إضافتها.');
      const rows = direct ? selected.map(id => ({ id, stage: body.stage })) : selected;
      for (const row of rows) {
        require(row && data.candidates.some(item => item.id === row.id && !item.removedFromContactsOn && !item.excluded && !item.doNotContact && (direct || (item.intakeStatus??'pool')==='pool')) &&
          campaign.stages.some(stage => stage.id === row.stage), 'تحقق من المتقدم والمرحلة.');
      }
      addCampaignContacts(campaign,rows);
    } else if (body.operation === 'remove-candidates') {
      const ids=new Set(Array.isArray(body.candidateIds)?body.candidateIds:[]);
      const selected=campaign.members.filter(item=>ids.has(item.candidateId));
      require(ids.size>0&&ids.size===body.candidateIds.length&&selected.length===ids.size,
        'تغيّرت قائمة المرشحين. حدّث القائمة وحاول مرة أخرى.');
      require(selected.every(item=>!item.pendingRejection),'أرسل رسائل الاستبعاد قبل إزالة المرشحين.');
      require(access.decide||selected.every(item=>item.outcome==='active'), 'تحتاج صلاحية القرار لإزالة مرشحين لديهم قرار مسجّل.');
      archiveCampaignMembers(campaign,selected,actorId);
    } else if (body.operation === 'finalize-nomination') {
      const {outcome,exclusionReason,hireType} = body;
      const stage=campaign.stages.find(step=>step.id===member?.stage);
      require(access.decide,'تحتاج صلاحية تسجيل القرار.');
      require(member?.outcome==='active' && !member.pendingRejection && !candidate.excluded && !candidate.removedFromContactsOn &&
        isFinalDecisionStage(campaign.stages,stage),'سجّل النتيجة في مرحلة مراجعة القرار الأخيرة.');
      require(outcome==='excluded' ? typeof exclusionReason==='string' && Object.hasOwn(nominationExclusionReasons,exclusionReason) && hireType===undefined :
        outcome==='hired' && exclusionReason===undefined && typeof hireType==='string' && Object.hasOwn(nominationHireOptions,hireType) && staffDraft,
        'اختر نوع التوظيف أو سبب الاستبعاد.');
      const decisionNote=field(body.decisionNote??'',1000);
      const path=outcome==='excluded'?rejectionPath(campaign,member):null;
      if(path?.evaluated){
        member.pendingRejection={exclusionReason,decisionNote,firstEvaluatedAt:path.firstEvaluatedAt,dueAt:path.dueAt,
          reviewerIds:[...new Set([...path.reviewerIds,rejectionActor(actorId)])],requestedAt:new Date().toISOString()};
      }else finalizeNomination(outcome,exclusionReason,decisionNote,hireType);
    } else if (body.operation === 'confirm-rejection-notice') {
      const pending=member?.pendingRejection;
      require(pending&&(access.decide||pending.reviewerIds.includes(access.evaluatorId)), 'رسالة الاستبعاد غير متاحة لهذا الحساب.');
      require(/^[1-9]\d{7,14}$/.test(candidatePhone(candidate.phone)), 'أضف رقم واتساب صالحًا للمرشح.');
      const message=field(body.message,3000,true);
      member.rejectionNotice={firstEvaluatedAt:pending.firstEvaluatedAt,dueAt:pending.dueAt,
        sentAt:new Date().toISOString(),sentBy:actorId,message};
      delete member.pendingRejection;
      finalizeNomination('excluded',pending.exclusionReason,pending.decisionNote);
    } else if (body.operation === 'reset-evaluations') {
      require(access.decide,'تحتاج صلاحية القرار لإعادة تعيين التقييمات.');
      const ids=new Set(Array.isArray(body.candidateIds)?body.candidateIds:[]);
      const selected=campaign.members.filter(item=>ids.has(item.candidateId));
      require(ids.size>0 && ids.size===body.candidateIds.length && selected.length===ids.size &&
        selected.every(item=>item.reviews?.length&&!item.pendingRejection),'تغيّرت تقييمات المرشحين. حدّث القائمة وحاول مرة أخرى.');
      (campaign.evaluationResets??=[]).push({at:new Date().toISOString(),by:actorId,
        candidates:selected.map(({candidateId,reviews})=>({candidateId,reviews}))});
      for(const item of selected)item.reviews=[];
    } else if (body.operation === 'save-stage-appointment') {
      const stage=campaign.stages.find(step=>step.id===body.stageId);
      require(stage?.kind==='communication' && stage.channel==='whatsapp' && member?.stage===stage.id &&
        member.outcome==='active' && !member.pendingRejection && candidate && !candidate.excluded &&
        !candidate.doNotContact && !candidate.removedFromContactsOn,
        'الموعد متاح فقط للمرشح في مرحلة تواصل واتساب الحالية.');
      require(!stage.evaluatorId || stage.evaluatorId===access.evaluatorId || access.contactAcrossStages,
        'تحديد الموعد متاح لمسؤول التواصل أو المدير العام المخوّل.');
      const {date,time}=body;
      require(typeof date==='string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(date) &&
        Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10)===date &&
        typeof time==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time),
        'أدخل تاريخ ووقت الزيارة بصيغة صحيحة.');
      member.stageAppointments={...member.stageAppointments,[stage.id]:{
        date,time,updatedAt:new Date().toISOString(),updatedBy:actorId,
      }};
    } else if (body.operation === 'record-visit-attendance') {
      const stageIndex=campaign.stages.findIndex(step=>step.id===body.stageId);
      const stage=campaign.stages[stageIndex], next=campaign.stages[stageIndex+1];
      require(stage?.kind==='communication'&&stage.channel==='whatsapp'&&member?.stage===stage.id&&
        member.outcome==='active'&&!member.pendingRejection&&candidate&&!candidate.excluded&&!candidate.doNotContact&&
        !candidate.removedFromContactsOn&&next&&next.id===body.nextStageId,
        'تغيّرت مرحلة المرشح أو مسار الترشيح. حدّث البطاقة وحاول مرة أخرى.');
      require(!stage.evaluatorId||stage.evaluatorId===access.evaluatorId||access.contactAcrossStages,
        'تسجيل الحضور متاح لمسؤول المرحلة أو المدير العام المخوّل.');
      require(typeof body.id==='string'&&
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(body.id),
        'تعذّر التحقق من طلب تسجيل الحضور. حاول مرة أخرى.');
      const attendedAt=Date.now();
      member.visitResponse={id:body.id,dueAt:visitResponseDeadline(attendedAt),attendedAt:new Date(attendedAt).toISOString(),
        attendedBy:actorId,stageId:stage.id};
      member.stage=next.id;
    } else if (body.operation === 'advance-visible' || body.operation === 'move-candidates') {
      const advance=body.operation==='advance-visible';
      const stageIndex=campaign.stages.findIndex(stage=>stage.id===body.stage);
      const next=advance?(stageIndex<0?null:campaign.stages[stageIndex+1]):campaign.stages.find(stage=>stage.id===body.stage);
      require(next && Array.isArray(body.candidateIds) && body.candidateIds.length>0 &&
        body.candidateIds.length<=campaign.members.length &&
        new Set(body.candidateIds).size===body.candidateIds.length, 'حدد مرشحين ومرحلة تالية صالحة.');
      const contacts=new Map(data.candidates.map(item=>[item.id,item]));
      const members=new Map(campaign.members.map(item=>[item.candidateId,item]));
      const moving=body.candidateIds.map(id=>members.get(id));
      require(moving.every(item=>item && (advance ? item.stage===body.stage : item.stage!==next.id) && item.outcome==='active' && !item.pendingRejection &&
        contacts.has(item.candidateId) && !contacts.get(item.candidateId).excluded),
      'تغيّرت المرحلة أو حالة أحد المرشحين. حدّث القائمة وحاول مرة أخرى.');
      if(body.contactStageId!==undefined){
        const index=campaign.stages.findIndex(stage=>stage.id===body.contactStageId);
        const from=campaign.stages[index];
        require(!advance && from?.kind==='communication' && from.channel==='email' && campaign.stages[index+1]?.id===next.id &&
          moving.length===1 && moving[0].stage===from.id && !contacts.get(moving[0].candidateId).doNotContact,
          'تغيّرت مرحلة التواصل أو حالة المرشح. افتح الرسالة من جديد.');
        require(!from.evaluatorId || from.evaluatorId===access.evaluatorId || access.contactAcrossStages,
          'التواصل متاح لمسؤول المرحلة أو المدير العام المخوّل.');
      }
      for(const item of moving) item.stage=next.id;
    } else if (body.operation === 'review') {
      require(member && !member.pendingRejection && !candidate.excluded && campaign.stages.some(stage => stage.id === body.stage) &&
        priorities.includes(body.priority) && outcomes.includes(body.outcome), 'تحقق من المرحلة والتقييم.');
      require(body.outcome===member.outcome||!finalOutcomes.includes(body.outcome), 'استخدم زر النتيجة لتسجيل القرار النهائي.');
      const note = field(body.note, 1000);
      const decisionReason=body.decisionReason===undefined?'':field(body.decisionReason,1000);
      require((body.outcome === member.outcome && !body.excludeFuture) || access.decide, 'تحتاج صلاحية تسجيل القرار.');
      require(!body.excludeFuture || body.outcome === 'excluded', 'اختر الاستبعاد لتطبيقه على الترشيحات المستقبلية.');
      require(!decisionReason || (access.decide&&body.outcome==='excluded'),'تحتاج صلاحية تسجيل القرار.');
      require(body.outcome !== 'excluded' || note || decisionReason ||
        (member.outcome==='excluded'&&member.decisionReason), 'اكتب سبب الاستبعاد.');
      const rating = field(body.rating, 40);
      const scores=body.scores??{};
      const scale=body.englishScale;
      require((scale===undefined || scale===englishLevelScale) && scores && typeof scores==='object' && !Array.isArray(scores) &&
        Object.entries(scores).every(([key,value])=>validScore(key,value,scale)),'أدخل درجات صحيحة.');
      const criteriaScores = body.criteriaScores ?? {};
      require(criteriaScores && typeof criteriaScores === 'object' && !Array.isArray(criteriaScores) &&
        Object.entries(criteriaScores).every(([id,value]) => campaign.scorecard?.some(row => row.id === id) &&
          Number.isInteger(value) && value >= 0 && value <= 10),'أدخل درجة بين ٠ و١٠.');
      const activeStage=campaign.stages.find(stage=>stage.id===member.stage);
      const stars=body.stageStars;
      const criterionStars=body.stageCriterionStars;
      const ratingCurrentStage=stars!==undefined||criterionStars!==undefined;
      const advanceReview=body.evaluationStageId!==undefined;
      const reviewStage=advanceReview?campaign.stages.find(stage=>stage.id===body.evaluationStageId):activeStage;
      if(advanceReview){
        require(activeStage && reviewStage && reviewStage.kind!=='communication' && member.outcome==='active' &&
          campaign.stages.indexOf(reviewStage)>campaign.stages.indexOf(activeStage),
          'اختر مرحلة تقييم قادمة لهذا المرشح.');
        require(reviewStage.evaluatorId && reviewStage.evaluatorId===access.evaluatorId,
          'تسجيل التقييم المسبق متاح لمسؤول المرحلة القادمة.');
        require(body.stage===member.stage && body.priority===member.priority && body.outcome===member.outcome && !body.excludeFuture && !decisionReason,
          'تغيّرت بيانات الترشيح. حدّث القائمة قبل تسجيل التقييم.');
        require(!rating && !Object.keys(scores).length && !Object.keys(criteriaScores).length && body.assessorId===undefined &&
          body.stageScores===undefined && stars===undefined && (reviewStage.criteria?.length?criterionStars!==undefined:Boolean(note)),
          'سجّل تقييم معايير المرحلة القادمة أو ملاحظتها حسب إعدادها.');
      }
      require(reviewStage?.kind!=='communication' || !(rating || Object.keys(scores).length || Object.keys(criteriaScores).length ||
        body.stageScores!==undefined || ratingCurrentStage),'مرحلة التواصل تقبل الملاحظات فقط.');
      require(stars===undefined || (Number.isInteger(stars)&&stars>=1&&stars<=10),'اختر تقييمًا عامًا من نجمة إلى عشر نجوم.');
      require(!ratingCurrentStage || (body.stage===member.stage && body.priority===member.priority && body.outcome===member.outcome && !body.excludeFuture),
        'تغيّرت بيانات الترشيح. حدّث القائمة قبل تسجيل التقييم.');
      const hasEvaluation=Boolean(note || rating || Object.keys(scores).length || Object.keys(criteriaScores).length || body.stageScores!==undefined || stars!==undefined || criterionStars!==undefined);
      if (hasEvaluation) {
        const evaluatorId=reviewStage?.evaluatorId;
        require(!evaluatorId || evaluatorId===access.evaluatorId,'تسجيل التقييم متاح لمسؤول هذه المرحلة.');
        const assessor=stageEvaluators.find(person=>person.id===body.assessorId);
        require(body.assessorId===undefined || assessor,'اختر مقيّمًا متاحًا.');
        require(!ratingCurrentStage || !evaluatorId || body.assessorId===undefined || body.assessorId===evaluatorId,
          'يُسجّل التقييم باسم مسؤول المرحلة.');
        const criteria=reviewStage?.criteria??[];
        require(criterionStars===undefined || (criteria.length && body.stageScores===undefined && !Object.keys(criteriaScores).length &&
          criterionStars && typeof criterionStars==='object' && !Array.isArray(criterionStars) &&
          Object.keys(criterionStars).length===criteria.length && criteria.every(({id})=>Object.hasOwn(criterionStars,id) &&
            Number.isInteger(criterionStars[id])&&criterionStars[id]>=0&&criterionStars[id]<=10)),
        'اختر درجة من ٠ إلى ١٠ لكل معيار.');
        let stageEvaluation;
        if (criteria.length || body.stageScores!==undefined) {
          const stageScores=criterionStars===undefined?body.stageScores:Object.fromEntries(criteria.map(({id,maxPoints})=>
            [id,Math.round(criterionStars[id]*maxPoints/10)]));
          require(criteria.length && stageScores && typeof stageScores==='object' && !Array.isArray(stageScores) &&
            Object.keys(stageScores).length===criteria.length &&
            criteria.every(({id,maxPoints})=>Object.hasOwn(stageScores,id) && Number.isInteger(stageScores[id]) &&
              stageScores[id]>=0 && stageScores[id]<=maxPoints),'أدخل درجة لكل معيار ضمن الحد المحدد للمرحلة.');
          const library=new Map(recruitmentCriteria(data).map(criterion=>[criterion.id,criterion.label]));
          stageEvaluation=criteria.map(({id,maxPoints})=>({id,label:library.get(id),maxPoints,points:stageScores[id],
            ...(criterionStars===undefined?{}:{stars:criterionStars[id]})}));
        } else if(stars!==undefined && criterionStars===undefined) {
          require((campaign.scorecard??[]).every(({id})=>Object.hasOwn(criteriaScores,id)),'أدخل درجة لكل معيار في المرحلة.');
        }
        const at = new Date().toISOString();
        const numericEnglish = scores.english && scale===englishLevelScale;
        const ratings=stageEvaluation?.map(criterion=>criterion.stars??10*criterion.points/criterion.maxPoints)??Object.values(criteriaScores);
        const overall=ratings.length?Math.round(100*ratings.reduce((sum,value)=>sum+value,0)/ratings.length)/100:undefined;
        member.reviews.push({stage:reviewStage?.id??member.stage,label:reviewStage?.label,
          note,rating,scores,criteriaScores,actorId,by:actor,date:today,at,...(numericEnglish?{englishScale:scale}:{}),
          ...(assessor&&assessor.id!==access.evaluatorId?{assessorId:assessor.id,assessorName:assessor.name}:{}),
          ...(stageEvaluation?{stageEvaluation}:{}),
          ...(overall===undefined?{}:{stageStars:overall}),
        });
        if (scores.english) candidate.englishAssessment = {value:scores.english,by:actor,date:today,at,...(numericEnglish?{scale}:{})};
      }
      member.stage = body.stage;
      member.priority = body.priority;
      member.outcome = body.outcome;
      if(decisionReason)member.decisionReason=decisionReason;
      if (body.excludeFuture) candidate.excluded = true;
    } else {
      throw new Error('إجراء غير معروف.');
    }
  }
  data.version++;
}
