import { createHash } from 'node:crypto';
import { candidateFields, recruitmentSources } from './recruitment.mjs';
import { formatRecruitmentPhone, recruitmentPhoneKey, recruitmentContactPhones, recruitmentContactPhoneKeys } from './public/recruitment-phone.js';
import { recruitmentLookup } from './public/recruitment-contacts.js';

const indexes = new WeakMap();
const nameKey = name => recruitmentLookup(name).replace(/\p{M}|ـ/gu, '').replace(/ة/g, 'ه')
  .replace(/ى/g, 'ي').replace(/\s+/g, ' ');
const emailKey = email => String(email ?? '').trim().toLowerCase();
const phoneFields=['phone','phone2'];
const pairKey = (first, second) => JSON.stringify([first, second].sort());
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const usablePhone = phone => /^\d{8,15}$/.test(phone) && !/^(\d)\1+$/.test(phone);
const reviewMessages = {
  phone: 'رقم الجوال مطابق',
  formattedPhone: 'نفس رقم الجوال بصيغتين',
  email: 'البريد الإلكتروني مطابق',
  name: 'الاسم الكامل والمدينة متطابقان',
};

function contactKeys(contact) {
  const phone = recruitmentContactPhoneKeys(contact).filter(usablePhone), email = emailKey(contact.email);
  const name = nameKey(contact.name), city = recruitmentLookup(contact.city);
  return {
    phone,
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email) ? email : '',
    name: city && name.split(' ').length >= 3 && name !== 'مقدم طلب توظيف' ? JSON.stringify([name, city]) : '',
  };
}

function contactIndex(data) {
  const cached = indexes.get(data);
  if (cached && cached.version === data.version) return cached;
  const contacts = new Map();
  const keys = new Map();
  const buckets = new Map();
  for (const contact of data.candidates) {
    if (contact.removedFromContactsOn) continue;
    contacts.set(contact.id, contact);
    const identity = contactKeys(contact);
    keys.set(contact.id, identity);
    for (const [kind, values] of Object.entries(identity)) for (const value of Array.isArray(values) ? values : [values]) {
      if (!value) continue;
      const key = kind + ':' + value;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(contact.id);
    }
  }
  const signatures = new Map();
  const idFor = (left, right) => {
    const key = pairKey(left, right);
    if (!signatures.has(key)) signatures.set(key, digest(JSON.parse(key).map(id => [id, keys.get(id)])));
    return signatures.get(key);
  };
  const dismissed = data.contactDuplicateDismissals ?? {};
  const edges = new Map();
  const addEdge = (left, right) => {
    if (!edges.has(left)) edges.set(left, new Set());
    if (!edges.has(right)) edges.set(right, new Set());
    edges.get(left).add(right);
    edges.get(right).add(left);
  };
  // Each bucket is a complete graph minus dismissed pairs. Keep only the edges
  // needed to connect it so a shared phone does not produce a quadratic queue.
  for (const ids of buckets.values()) {
    const remaining = new Set(ids);
    while (remaining.size > 1) {
      const first = remaining.values().next().value;
      const queue = [first];
      remaining.delete(first);
      for (const left of queue) for (const right of remaining) {
        const dismissal = dismissed[pairKey(left, right)];
        if (dismissal && dismissal === idFor(left, right)) continue;
        addEdge(left, right);
        queue.push(right);
        remaining.delete(right);
      }
    }
  }
  const cases = [];
  const seen = new Set();
  for (const [left, neighbors] of edges) {
    if (seen.has(left)) continue;
    const component = [left];
    seen.add(left);
    for (const contact of component) for (const neighbor of edges.get(contact)) {
      if (seen.has(neighbor)) continue;
      seen.add(neighbor);
      component.push(neighbor);
    }
    const right = neighbors.values().next().value;
    const first = keys.get(left), second = keys.get(right);
    const sharedPhones = first.phone.filter(phone=>second.phone.includes(phone));
    const reasons = ['email','name'].filter(kind=>first[kind] && first[kind]===second[kind]);
    if (sharedPhones.length) {
      const raw = id=>recruitmentContactPhones(contacts.get(id)).find(phone=>recruitmentPhoneKey(phone)===sharedPhones[0]);
      reasons.unshift(raw(left)===raw(right) ? 'phone' : 'formattedPhone');
    }
    cases.push({id:idFor(left,right), contacts:[left,right], reasons:reasons.map(kind=>reviewMessages[kind]),
      sharedPhones,size:component.length});
  }
  const result = {version:data.version, cases, contacts};
  indexes.set(data, result);
  return result;
}

export function contactDuplicateCounts(data) {
  return {contacts:contactIndex(data).cases.length, applications:data.applicationReviews?.length ?? 0};
}

export function contactDuplicatePage(data, params) {
  const index = contactIndex(data);
  const page = Math.min(Math.max(0, Number.parseInt(params.get('page'), 10) || 0), Math.max(0, index.cases.length - 1));
  const pair = index.cases[page];
  const result = {version:data.version, page, counts:contactDuplicateCounts(data), pair:null};
  if (!pair) return result;
  const sources = {...recruitmentSources,...data.sources};
  const contacts = pair.contacts.map(id=>{
    const contact = index.contacts.get(id);
    let campaigns = 0, evaluations = Number(Boolean(contact.englishAssessment));
    for (const campaign of data.campaigns) {
      const memberships = [...campaign.members,...(campaign.removedMembers ?? [])].filter(member=>member.candidateId===id);
      campaigns += Number(memberships.length > 0);
      evaluations += memberships.reduce((total, member)=>total+(member.reviews?.length ?? 0),0);
      for (const reset of campaign.evaluationResets ?? []) for (const entry of reset.candidates ?? []) {
        if (entry.candidateId===id) evaluations += entry.reviews?.length ?? 0;
      }
    }
    const {name,email,city,phone2,doNotContact,excluded} = contact;
    return {id,name,email,city,phone:contact.phone || contact.number,phone2,source:sources[contact.source] ?? sources.other,
      doNotContact,excluded,campaigns,evaluations,applications:contact.applications?.length ?? 0,
      contacts:contact.contactHistory?.length ?? 0};
  });
  return {...result,pair:{...pair,contacts}};
}

function byEventTime(first, second) {
  return String(first.at ?? first.date ?? '').localeCompare(String(second.at ?? second.date ?? ''));
}

function transferNomination(campaign, keepId, mergeId) {
  const surviving = campaign.members.find(member=>member.candidateId===keepId);
  const moving = campaign.members.find(member=>member.candidateId===mergeId);
  if (surviving && moving) {
    const active = moving.pendingRejection ? moving : surviving;
    const previous = active === moving ? surviving : moving;
    active.reviews = [...(active.reviews ?? []),...(previous.reviews ?? [])].sort(byEventTime);
    if (active.stageAppointments || previous.stageAppointments)
      active.stageAppointments={...previous.stageAppointments,...active.stageAppointments};
    campaign.members = campaign.members.filter(member=>member!==previous);
  }
  for (const member of [...campaign.members,...(campaign.removedMembers ?? [])]) {
    if (member.candidateId===mergeId) member.candidateId=keepId;
  }
  for (const reset of campaign.evaluationResets ?? []) for (const entry of reset.candidates ?? []) {
    if (entry.candidateId===mergeId) entry.candidateId=keepId;
  }
}

function preserveApplicationMatches(data, keepId, mergeId) {
  for (const review of data.applicationReviews ?? []) {
    const matches = new Map();
    for (const match of review.matches) {
      const id = match.id===mergeId ? keepId : match.id;
      const reasons = [...new Set([...(matches.get(id)?.reasons ?? []),...match.reasons])];
      matches.set(id,{...match,id,reasons});
    }
    review.matches = [...matches.values()];
  }
}

function selectedContactFields(choices, keep, duplicate) {
  const people = new Map([[keep.id,keep],[duplicate.id,duplicate]]);
  const fields = {};
  const phoneValue = (person, field)=>field==='phone' ? person.phone || person.number : person.phone2;
  const phoneValues = [...recruitmentContactPhones(keep),...recruitmentContactPhones(duplicate)];
  if (choices===undefined) return {fields,phones:[...new Map(phoneValues.map(value=>[recruitmentPhoneKey(value),value])).values()].slice(0,2)};
  if (!choices || typeof choices!=='object' || Array.isArray(choices)) throw new Error('راجع البيانات المحددة للدمج.');
  for (const field of ['name','email','city','source']) {
    if (choices[field]===null && ['email','city'].includes(field)) {
      fields[field]='';
      continue;
    }
    const person = people.get(choices[field]);
    const value = field==='source' ? person?.source || (person ? 'other' : '') : person?.[field];
    if (!value) throw new Error('اختر قيمة متاحة لكل بيان ترغب في اعتماده.');
    fields[field]=value;
  }
  if (!Array.isArray(choices.phones) || choices.phones.length>2 || (!choices.phones.length && phoneValues.some(value=>usablePhone(recruitmentPhoneKey(value)))))
    throw new Error('حدد رقم جوال واحدًا أو رقمين مختلفين.');
  const phones = choices.phones.map(choice=>{
    const person=people.get(choice?.id);
    const value=person && phoneFields.includes(choice?.field) && phoneValue(person,choice.field);
    if (!value || !usablePhone(recruitmentPhoneKey(value))) throw new Error('اختر رقم جوال صالحًا من البطاقتين.');
    return value;
  });
  if (new Set(phones.map(recruitmentPhoneKey)).size!==phones.length) throw new Error('حدد رقمين مختلفين.');
  return {fields,phones};
}

export function resolveContactDuplicate(workspace, {pairId, keepId, decision, version, choices}, actor, today) {
  const data = workspace.recruitment;
  if (data.version!==version) throw new Error('تغيّرت جهات الاتصال. حدّث المقارنة وحاول مرة أخرى.');
  const index = contactIndex(data);
  const pair = index.cases.find(item=>item.id===pairId);
  if (!pair || !['merge','separate'].includes(decision)) throw new Error('حالة المراجعة غير متاحة.');
  if (decision==='separate') {
    (data.contactDuplicateDismissals ??= {})[pairKey(...pair.contacts)] = pair.id;
    data.version++;
    return;
  }
  if (!pair.contacts.includes(keepId)) throw new Error('اختر جهة الاتصال الأساسية.');
  const mergeId = pair.contacts.find(id=>id!==keepId);
  const keep = index.contacts.get(keepId), duplicate = index.contacts.get(mergeId);
  const {fields, phones} = selectedContactFields(choices,keep,duplicate);
  const overlaps = data.campaigns.flatMap(campaign=>{
    const first = campaign.members.find(member=>member.candidateId===keepId);
    const second = campaign.members.find(member=>member.candidateId===mergeId);
    return first && second ? [{campaignId:campaign.id,first,second}] : [];
  });
  if (overlaps.some(({first,second})=>first.pendingRejection && second.pendingRejection))
    throw new Error('لهاتين الجهتين رسالتا استبعاد معلّقتان في ترشيح واحد. عالج إحداهما قبل الدمج.');

  (data.contactMerges ??= []).push({
    at:new Date().toISOString(),by:actor,keepId,from:structuredClone(duplicate),
    priorFields:Object.fromEntries(['source','phone','phone2','number','email','name','city','doNotContact','excluded','englishAssessment']
      .filter(field=>Object.hasOwn(keep,field)).map(field=>[field,keep[field]])),
    overlaps:structuredClone(overlaps),
  });
  for (const key of [...candidateFields,'contactOwnerId']) {
    if (phoneFields.includes(key) || Object.hasOwn(fields,key)) continue;
    if (!String(keep[key] ?? '').trim() && String(duplicate[key] ?? '').trim()) keep[key]=duplicate[key];
  }
  const classification = source => recruitmentLookup(data.sources?.[source]).replace(/\p{M}/gu,'');
  const blacklisted = [keep.source,duplicate.source].some(source=>classification(source)==='القائمة السوداء');
  if (!Object.hasOwn(fields,'source') && (classification(duplicate.source)==='القائمة السوداء' || (!keep.source && duplicate.source)))
    keep.source=duplicate.source;
  Object.assign(keep,fields);
  if (phones.length) {
    keep.phone=formatRecruitmentPhone(phones[0]);
    keep.number=recruitmentPhoneKey(keep.phone);
  }
  if (phones[1]) keep.phone2=formatRecruitmentPhone(phones[1]);
  else delete keep.phone2;
  keep.doNotContact=Boolean(keep.doNotContact || duplicate.doNotContact || blacklisted);
  keep.excluded=Boolean(keep.excluded || duplicate.excluded);
  if (duplicate.englishAssessment && (!keep.englishAssessment || byEventTime(keep.englishAssessment,duplicate.englishAssessment)<0))
    keep.englishAssessment=duplicate.englishAssessment;
  const last = [keep.lastContactOn,duplicate.lastContactOn].filter(Boolean).sort().at(-1);
  if (last) keep.lastContactOn=last;
  keep.contactHistory=[...(keep.contactHistory ?? []),...(duplicate.contactHistory ?? [])].sort(byEventTime);
  keep.contactHistory.push({date:today,by:actor,note:'دُمجت جهة الاتصال «'+duplicate.name+'» مع هذا السجل.',
    status:keep.intakeStatus ?? 'pool',doNotContact:keep.doNotContact});
  if (keep.applications || duplicate.applications) keep.applications=[...(keep.applications ?? []),...(duplicate.applications ?? [])];
  for (const campaign of data.campaigns) transferNomination(campaign,keepId,mergeId);
  preserveApplicationMatches(data,keepId,mergeId);
  for (const key of ['staff','staffDrafts']) if (workspace[key]?.some(person=>person.recruitmentCandidateId===mergeId))
    workspace[key]=workspace[key].map(person=>person.recruitmentCandidateId===mergeId?{...person,recruitmentCandidateId:keepId}:person);
  data.candidates=data.candidates.filter(contact=>contact.id!==mergeId);
  data.version++;
}
