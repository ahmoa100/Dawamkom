export const jobTitles = ['General Manager', 'Service Manager', 'Training Consultant', 'Teacher', 'Assistant Teacher', 'Receptionist'];
export const genders = ['Male', 'Female'];
export const contractTerms = ['One year', 'Two years', 'Custom', 'Indefinite'];
export const terminationReasons = [
  ['mutual', 'الاتفاق على الإنهاء · المادة 74(1)', 'Mutual agreement · Article 74(1)'],
  ['expiry', 'انتهاء مدة العقد · المادة 74(2)', 'Contract expiry · Article 74(2)'],
  ['indefinite', 'إنهاء عقد غير محدد المدة · المادتان 74(3) و75', 'Ending an indefinite-term contract · Articles 74(3) and 75'],
  ['resignation', 'الاستقالة · المادتان 74 و79 مكرر', 'Resignation · Articles 74 and 79 bis', 'employee'],
  ['retirement', 'بلوغ سن التقاعد · المادة 74(4)', 'Retirement age · Article 74(4)'],
  ['force-majeure', 'القوة القاهرة · المادة 74(5)', 'Force majeure · Article 74(5)'],
  ['closure', 'إغلاق المنشأة نهائيًا · المادة 74(6)', 'Permanent establishment closure · Article 74(6)', 'management'],
  ['activity', 'إنهاء النشاط · المادة 74(7)', 'Discontinuation of activity · Article 74(7)', 'management'],
  ['bankruptcy', 'حكم نهائي ضمن إجراءات الإفلاس · المادة 74(7 مكرر)', 'Final court decision in bankruptcy proceedings · Article 74(7 bis)'],
  ['probation', 'الإنهاء خلال فترة التجربة · المادتان 53 و54', 'Termination during probation · Articles 53 and 54'],
  ['employer-80', 'فسخ العقد من صاحب العمل وفق المادة 80', 'Employer termination under Article 80', 'management'],
  ['worker-81', 'ترك العمل وفق المادة 81', 'Employee departure under Article 81', 'employee'],
  ['marriage-87', 'إنهاء العاملة للعقد خلال ستة أشهر من الزواج · المادة 87', 'Employee ends contract within six months of marriage · Article 87', 'employee'],
  ['birth-87', 'إنهاء العاملة للعقد خلال ثلاثة أشهر من الوضع · المادة 87', 'Employee ends contract within three months of childbirth · Article 87', 'employee'],
  ['other-law', 'حالة ينص عليها نظام آخر · المادة 74(8)', 'Ground under another law · Article 74(8)'],
];

export function endOfServiceAward(person, end, reason) {
  const start=person.joinDate;
  const dateValue=value=>typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value ? Date.parse(value) : NaN;
  const first=dateValue(start), last=dateValue(end);
  if (!Number.isFinite(first) || !Number.isFinite(last) || last<first || !contractTerms.includes(person.contractTerm) ||
      person.contractType==='Tamheer' || !terminationReasons.some(([id])=>id===reason) || reason==='other-law') return null;
  const wage = employmentMonthlyWage(person);
  if (wage === null) return null;
  const [year,month,day]=start.split('-').map(Number);
  const anniversary=years=>{
    const newYear=year+years;
    return Date.UTC(newYear,month-1,Math.min(day,new Date(Date.UTC(newYear,month,0)).getUTCDate()));
  };
  let completedYears=Number(end.slice(0,4))-year;
  if (last<anniversary(completedYears)) completedYears--;
  const previous=anniversary(completedYears), next=anniversary(completedYears+1);
  const serviceYears=completedYears+(last-previous)/(next-previous);
  const baseMonths=Math.min(serviceYears,5)/2+Math.max(serviceYears-5,0);
  let share=1;
  if (reason==='employer-80'||reason==='probation') share=0;
  else if (reason==='resignation') share=serviceYears<2?0:serviceYears<=5?1/3:serviceYears<10?2/3:1;
  return {wage,serviceYears,amount:Math.round(wage*baseMonths*share*100)/100};
}
const halalas = amount => Math.sign(amount) * Math.round(Math.abs(amount) * 100);

function employmentMonthlyWage(person) {
  const {monthlyBase, monthlyAllowances = 0, monthlyOtherAllowances = 0} = person.salary ?? {};
  const parts = [monthlyBase, monthlyAllowances, monthlyOtherAllowances];
  if (person.contractType === 'Tamheer' || !parts.every(value => Number.isFinite(value) && value >= 0)) return null;
  const wage = halalas(parts.reduce((sum, value) => sum + value, 0)) / 100;
  return wage > 0 ? wage : null;
}

export function estimatedTerminationWages(person, end) {
  const wage = employmentMonthlyWage(person);
  const last = Date.parse(end);
  if (wage === null || !Number.isFinite(last) || (person.joinDate && person.joinDate > end)) return null;
  const monthStart = end.slice(0, 7) + '-01';
  const first = person.joinDate > monthStart ? person.joinDate : monthStart;
  const days = (last - Date.parse(first)) / 86400000 + 1;
  const next = new Date(last + 86400000).toISOString().slice(0, 10);
  const fullMonth = first === monthStart && next.endsWith('-01');
  return halalas(wage * (fullMonth ? 1 : Math.min(days, 30) / 30)) / 100;
}

export const settlementItems = [
  ['award', 'مكافأة نهاية الخدمة', 'End-of-service award'],
  ['wages', 'أجر العمل حتى تاريخ نهاية العقد', 'Unpaid wages through the contract end date'],
  ['leave', 'قيمة رصيد الإجازة السنوية', 'Annual leave balance value'],
];

export function employmentSettlement(person, end, reason, availableDays, selection) {
  const wage = employmentMonthlyWage(person);
  const award = endOfServiceAward(person, end, reason)?.amount ?? null;
  const leave = wage !== null && Number.isFinite(availableDays) ? halalas(availableDays * wage / 30) / 100 : null;
  const amounts = {award, wages:selection.wages, leave};
  const items = settlementItems.filter(([id]) => selection.items.includes(id)).map(([id]) => ({id, amount:amounts[id]}));
  const total = items.every(item => Number.isFinite(item.amount)) ?
    items.reduce((sum, item) => sum + halalas(item.amount), 0) / 100 : null;
  return {items, total, transfer:total === null ? null : Math.max(0,total), leaveDays:availableDays ?? null, dailyWage:wage === null ? null : wage / 30};
}

export const contractTypes = ['Annual', 'Tamheer'];
export const probationDays = [0, 90, 180];
export const westernDigits = value => value.replace(/[٠-٩۰-۹]/g, digit => {
  const arabicIndex = '٠١٢٣٤٥٦٧٨٩'.indexOf(digit);
  return String(arabicIndex >= 0 ? arabicIndex : '۰۱۲۳۴۵۶۷۸۹'.indexOf(digit));
});
export const annualLeaveDays = [0, 21, 30];
export const nationalityCodes = ('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW').split(' ');
export const staffRoles = ['Manager', 'HR manager', 'Employee'];
