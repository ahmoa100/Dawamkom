// A free-tier request is limited to plausible headings. The full sheet stays in the browser.
const headingWords = new Set((
  'name given surname phone mobile telephone whatsapp email e-mail contact number '+
  'city location residence region nationality citizenship age gender sex marital marriage '+
  'transport car driver drive driving children dependents experience employment employed '+
  'work working workplace major specialty speciality specialisation specialization degree english language availability disability accommodation '+
  'الاسم اسم الجوال جوال الهاتف هاتف الاتصال التواصل الواتساب واتساب البريد ايميل الايميل المدينة مدينة السكن سكن المنطقة '+
  'الجنسية جنسية العمر عمر الجنس جنس النوع نوع الحالة الاجتماعية السيارة سيارة سائق القيادة الاطفال اطفال الابناء ابناء '+
  'الخبرة خبرة خبرتك التوظيف العمل عمل دوام اختلاط مختلط التخصص تخصص اللغة الانجليزية التفرغ الاعاقة اعاقة الرقم رقم'
).split(' '));

export const maxSuggestionHeaders = 40;

export function suggestionHeader(value) {
  if (typeof value !== 'string' || /[\r\n\u0000-\u001f\u007f]/u.test(value)) return '';
  const heading = value.normalize('NFKC').trim().replace(/ +/g,' ');
  if (!heading || heading.length > 90 || !/^[\p{L}\p{M} ()/_?.؟-]+$/u.test(heading)) return '';
  const words = heading.toLowerCase().replace(/[\u064b-\u065f\u0670\u0640]/g,'')
    .replace(/[أإآ]/g,'ا').replace(/[^\p{L}\p{M}-]+/gu,' ').trim();
  return words.split(' ').some(word=>headingWords.has(word)) ? heading : '';
}
