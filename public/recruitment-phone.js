const normalizedPhoneText = value => String(value ?? '').normalize('NFKC').trim()
    .replace(/\p{Cf}/gu, '')
    .replace(/[‐‑‒–—―−]/g, '-')
    .replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16));

function phoneParts(value) {
  const text = normalizedPhoneText(value);
  const digits = text.replace(/\D/g, '');
  const pattern = text.startsWith('+') ? /^9660?(5\d{8})$/ : /^(?:(?:00)?9660?|0)?(5\d{8})$/;
  const mobile = digits.match(pattern)?.[1];
  return {digits, mobile};
}

export const recruitmentPhoneListLimit = 100;

export function recruitmentPhoneList(value, {includeSingle=false}={}) {
  const groups = normalizedPhoneText(value).replace(/["“”'‘’]/g,' ')
    .split(/[,،٬;؛|/\r\n\t]+/).map(group=>group.trim()).filter(Boolean);
  const fullNumber = /(?<!\S)(?:\(?(?:(?:\+966|00966|966)[ ().-]*)?(?:0[ ().-]*)?5(?:[ ().-]*\d){8}\)?|\+?\d{9,15})(?=$|\s)/g;
  const keys = [];
  let hasUnclear = false;
  for (const group of groups) {
    for (const match of group.matchAll(fullNumber)) keys.push(recruitmentPhoneKey(match[0]));
    if (/\d/.test(group.replace(fullNumber,''))) hasUnclear = true;
  }
  return keys.length>1 || keys.length===1&&(includeSingle||hasUnclear||groups.length>1) ? {keys,hasUnclear} : null;
}

export function recruitmentPhoneKey(value) {
  const {digits, mobile} = phoneParts(value);
  return mobile ? '966' + mobile : digits;
}

export function formatRecruitmentPhone(value) {
  const {mobile} = phoneParts(value);
  return mobile ? '966' + mobile : value;
}

export function recruitmentContactPhones(contact) {
  return [contact.phone || contact.number, contact.phone2].filter(Boolean);
}

export function recruitmentContactPhoneKeys(contact) {
  return [...new Set(recruitmentContactPhones(contact).map(recruitmentPhoneKey).filter(Boolean))];
}

export function matchesRecruitmentPhone(value, query) {
  if (!/^[+\d٠-٩۰-۹()\s-]+$/.test(query)) return false;
  const search = phoneParts(query).digits;
  if (!search) return false;
  const {digits, mobile} = phoneParts(value);
  return digits.includes(search) ||
    Boolean(mobile && ['0'+mobile, '00966'+mobile].some(number => number.includes(search)));
}
