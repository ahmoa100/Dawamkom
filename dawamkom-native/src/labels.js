// Arabic labels the website uses (from its ar.js and employee.js).
export const status = {Pending: 'قيد المراجعة', Approved: 'معتمد', Declined: 'مرفوض', Cancelled: 'ملغية', Expired: 'منتهي'};
const types = {
  'Missed punch': 'تصحيح البصمة', 'Attendance excuse': 'الاستئذان', leave: 'إجازة', all: 'طلب جديد',
  'Annual leave': 'إجازة سنوية', 'Annual leave from future balance': 'إجازة سنوية من رصيد مستقبلي', 'Sick leave': 'إجازة مرضية',
  'Unpaid leave': 'غير مدفوعة', 'Leave cancellation': 'طلب إلغاء إجازة', 'Shift change': 'طلب تغيير فترة', 'Loan request': 'طلب سلفة',
  'Exam leave': 'اختبارات', 'Hajj leave': 'حج', 'Marriage leave': 'زواج', 'Maternity leave': 'أمومة',
};
export const requestLabel = type => types[type] ?? type;
export const requestTone = s => s === 'Pending' ? 'amber' : s === 'Approved' ? 'green' : s === 'Declined' ? 'red' : 'neutral';
