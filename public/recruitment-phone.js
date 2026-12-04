function phoneParts(value) {
  const text = String(value ?? '').normalize('NFKC').trim()
    .replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16));
  const digits = text.replace(/\D/g, '');
  const pattern = text.startsWith('+') ? /^9660?(5\d{8})$/ : /^(?:(?:00)?9660?|0)?(5\d{8})$/;
  const mobile = digits.match(pattern)?.[1];
  return {digits, mobile};
}

export function recruitmentPhoneKey(value) {
  const {digits, mobile} = phoneParts(value);
  return mobile ? '966' + mobile : digits;
}

export function formatRecruitmentPhone(value) {
  const {mobile} = phoneParts(value);
  return mobile ? '966' + mobile : value;
}

export function matchesRecruitmentPhone(value, query) {
  if (!/^[+\d٠-٩۰-۹()\s-]+$/.test(query)) return false;
  const search = phoneParts(query).digits;
  if (!search) return false;
  const {digits, mobile} = phoneParts(value);
  return digits.includes(search) ||
    Boolean(mobile && ['0'+mobile, '00966'+mobile].some(number => number.includes(search)));
}
