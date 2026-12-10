import {matchesRecruitmentPhone, recruitmentContactPhones} from './recruitment-phone.js';

export const nominationExclusionReasons = {
  unsuitable: 'غير ملائم',
  inappropriateConduct: 'تعامل غير مناسب',
  formerTamheer: 'موظف تمهير سابق',
  formerEmployee: 'موظف سابق',
};

export const nominationHireOptions = {tamheer:'تم التوظيف في تمهير',contract:'تم التوظيف بعقد'};
export const visitResponseDay = 86_400_000;
export const visitResponseReminderDays = 3;
export const visitResponseDeadline = ({date,time}) => new Date(Date.parse(date+'T'+time+':00+03:00') + 14 * visitResponseDay).toISOString();

export const isFinalDecisionStage = (stages,stage) => Boolean(stage && stages.at(-1)===stage &&
  stage.kind!=='communication' && (stage.id==='decision' || /^(?:مراجعة القرار|القرار النهائي)$/u.test(stage.label?.trim())));

export const recruitmentLookup = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[أإآ]/g,'ا').trim();

export function matchesRecruitmentContact(contact, query) {
  if(!query.trim())return true;
  const phones = recruitmentContactPhones(contact);
  return recruitmentLookup([contact.name,...phones,contact.email].join(' ')).includes(recruitmentLookup(query)) ||
    phones.some(phone=>matchesRecruitmentPhone(phone,query));
}

export function filterRecruitmentContacts(data, {source,city,owner,status,query}, today) {
  const active = new Set();
  if (status === 'active') {
    for (const campaign of data.campaigns) {
      if (campaign.deadline < today) continue;
      for (const member of campaign.members) if (!member.removedAt && member.outcome === 'active') active.add(member.candidateId);
    }
  }
  return data.candidates.filter(contact => !contact.removedFromContactsOn &&
    (source === 'all' || source === contact.source) &&
    (!city || city === contact.city) && (!owner || owner === (contact.contactOwnerId || 'unassigned')) &&
    (status === 'all' || (status === 'active' ? active.has(contact.id) :
      status === 'blocked' ? contact.excluded || contact.doNotContact : (contact.intakeStatus ?? 'pool') === status)) &&
    matchesRecruitmentContact(contact,query));
}
