export const jobTitles = ['General Manager', 'Service Manager', 'Training Consultant', 'Teacher', 'Assistant Teacher', 'Receptionist'];
export const genders = ['Male', 'Female'];
export const contractTerms = ['One year', 'Two years', 'Custom'];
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
  ['other-law', 'حالة ينص عليها نظام آخر · المادة 74(8)', 'Ground under another law · Article 74(8)'],
];
export const contractTypes = ['Annual', 'Tamheer'];
export const probationDays = [0, 90, 180];
export const westernDigits = value => value.replace(/[٠-٩۰-۹]/g, digit => {
  const arabicIndex = '٠١٢٣٤٥٦٧٨٩'.indexOf(digit);
  return String(arabicIndex >= 0 ? arabicIndex : '۰۱۲۳۴۵۶۷۸۹'.indexOf(digit));
});
export const annualLeaveDays = [0, 21, 30];
export const nationalityCodes = ('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW').split(' ');
export const staffRoles = ['Manager', 'HR manager', 'Employee'];
