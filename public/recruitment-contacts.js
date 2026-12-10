import {matchesRecruitmentPhone, recruitmentContactPhones} from './recruitment-phone.js';

export const nominationExclusionReasons = {
  unsuitable: 'غير ملائم',
  inappropriateConduct: 'تعامل غير مناسب',
  formerTamheer: 'موظف تمهير سابق',
  formerEmployee: 'موظف سابق',
};

export const nominationHireOptions = {tamheer:'تم التوظيف في تمهير',contract:'تم التوظيف بعقد'};
export const visitResponseDay = 86_400_000;
export const visitResponseDurationDays = 14;
export const visitResponseReminderDays = 3;
export const visitResponseDeadline = attendedAt => new Date(attendedAt + visitResponseDurationDays * visitResponseDay).toISOString();

export const isFinalDecisionStage = (stages,stage) => Boolean(stage && stages.at(-1)===stage &&
  stage.kind!=='communication' && (stage.id==='decision' || /^(?:مراجعة القرار|القرار النهائي)$/u.test(stage.label?.trim())));

export const recruitmentLookup = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[أإآ]/g,'ا').trim();

const commonNameSpellings = {
  احمد:'Ahmed', ابراهيم:'Ibrahim', اسماعيل:'Ismail', امين:'Amin', امل:'Amal', انس:'Anas', ايمن:'Ayman',
  بدر:'Badr', بن:'bin', بنت:'bint', تركي:'Turki', حامد:'Hamed', حسن:'Hassan', حسين:'Hussein', حمد:'Hamad',
  خالد:'Khalid', خلود:'Kholoud', خليل:'Khalil', راشد:'Rashid', رغد:'Raghad', ريم:'Reem', زيد:'Zaid',
  سارة:'Sarah', سالم:'Salem', سعد:'Saad', سلمان:'Salman', سليمان:'Sulaiman', سمير:'Samir', صالح:'Saleh',
  طارق:'Tariq', عائشة:'Aisha', عزيزة:'Aziza', علي:'Ali', عمر:'Omar', عمرو:'Amr', فاطمة:'Fatimah',
  فهد:'Fahad', كريم:'Karim', ماجد:'Majed', محمد:'Mohammed', محمود:'Mahmoud', مشعل:'Mishal', مصطفى:'Mustafa',
  منى:'Mona', مريم:'Maryam', ناصر:'Nasser', نورة:'Noura', نور:'Noor', وليد:'Waleed', يوسف:'Yousef',
  الحربي:'Al-Harbi', الجهني:'Al-Juhani', الحويطي:'Al-Huwaiti', البلوي:'Al-Balawi', السبيعي:'Al-Subaie',
  الشمري:'Al-Shammari', العتيبي:'Al-Otaibi', العمري:'Al-Omari', القحطاني:'Al-Qahtani', المالكي:'Al-Maliki',
  عبدالله:'Abdullah', عبدالرحمن:'Abdulrahman', عبدالعزيز:'Abdulaziz', عبدالكريم:'Abdulkarim',
};
const arabicToLatin = {
  ا:'a',ب:'b',ت:'t',ث:'th',ج:'j',ح:'h',خ:'kh',د:'d',ذ:'dh',ر:'r',ز:'z',س:'s',ش:'sh',ص:'s',ض:'d',
  ط:'t',ظ:'z',ع:'a',غ:'gh',ف:'f',ق:'q',ك:'k',ل:'l',م:'m',ن:'n',ه:'h',و:'w',ي:'y',ى:'a',ة:'ah',ء:'',
  ؤ:'w',ئ:'y',پ:'p',چ:'ch',ڤ:'v',گ:'g',
};
export function recruitmentEnglishName(name) {
  const readable = String(name ?? '').normalize('NFKC').replace(/[\u0640\p{M}]/gu,'')
    .replace(/[أإآٱ]/g,'ا').replace(/عبد\s+ال(?=\p{L})/gu,'عبدال');
  const convert = word => {
    if(Object.hasOwn(commonNameSpellings,word))return commonNameSpellings[word];
    if(!/\p{Script=Arabic}/u.test(word))return word;
    if(word.startsWith('ال')&&word.length>3)return 'Al-'+convert(word.slice(2));
    if(word.startsWith('عبدال')&&word.length>5)return 'Abdul'+convert(word.slice(5)).toLowerCase();
    const letters=Array.from(word,(letter,index)=>{
      if(letter==='و'&&index>0)return 'ou';
      if(letter==='ي'&&index>0)return index===word.length-1?'i':'ee';
      return arabicToLatin[letter]??(/\p{Script=Arabic}/u.test(letter)?'':letter);
    });
    const result=letters.join('');
    return result.charAt(0).toUpperCase()+result.slice(1);
  };
  return readable.trim().split(/\s+/u).map(convert).filter(Boolean).join(' ');
}

export function matchesRecruitmentContact(contact, query) {
  if(!query.trim())return true;
  const phones = recruitmentContactPhones(contact);
  return recruitmentLookup([contact.name,contact.nameEn,...phones,contact.email].join(' ')).includes(recruitmentLookup(query)) ||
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
