const permissionSubtypes = new Map([
  ['Late arrival permission', 'Late arrival'],
  ['Early departure permission', 'Early departure'],
]);
const permissionChoices = [...permissionSubtypes.keys()];

export const attendancePermissionSubtype = type => permissionSubtypes.get(type);

export const requestChoiceTypes = (types, enabledPermissions = permissionChoices) => types.flatMap(type =>
  type === 'Attendance excuse' ? enabledPermissions : [type]);

export const requestDisplayType = ({type, excuseType}) =>
  type === 'Attendance excuse'
    ? permissionChoices.find(choice => attendancePermissionSubtype(choice) === excuseType) ?? type
    : type;

// Arabic labels the website uses (from its ar.js and employee.js).
export const status = {Pending: 'قيد المراجعة', Approved: 'معتمد', Declined: 'مرفوض', Cancelled: 'ملغية', Expired: 'منتهي'};
const types = {
  'Late arrival permission': 'استئذان حضور متأخر', 'Early departure permission': 'استئذان انصراف مبكر',
  'Punch location change': 'تغيير موقع التحضير',
  'Browser change request': 'طلب تغيير المتصفح',
  'Missed punch': 'تصحيح البصمة', 'Attendance excuse': 'الاستئذان', leave: 'إجازة', all: 'طلب جديد',
  'Annual leave': 'إجازة سنوية', 'Annual leave from future balance': 'إجازة سنوية من رصيد مستقبلي', 'Sick leave': 'إجازة مرضية',
  'Unpaid leave': 'غير مدفوعة', 'Leave cancellation': 'طلب إلغاء إجازة', 'Shift change': 'طلب تغيير فترة', 'Loan request': 'طلب سلفة',
  'Exam leave': 'اختبارات', 'Hajj leave': 'حج', 'Marriage leave': 'زواج', 'Maternity leave': 'أمومة',
};
const chineseTypes = {
  'Late arrival permission': '迟到请假', 'Early departure permission': '早退请假',
  'Punch location change': '变更打卡地点',
  'Browser change request': '浏览器变更申请',
  'Missed punch': '考勤更正', 'Attendance excuse': '考勤请假', leave: '休假', all: '新建申请',
  'Annual leave': '年假', 'Annual leave from future balance': '预支年假', 'Sick leave': '病假',
  'Unpaid leave': '无薪假', 'Leave cancellation': '取消休假', 'Shift change': '调班', 'Loan request': '借款申请',
  'Exam leave': '考试假', 'Hajj leave': '朝觐假', 'Marriage leave': '婚假', 'Maternity leave': '产假',
};
const chineseStatus = {Pending: '待审批', Approved: '已批准', Declined: '已拒绝', Cancelled: '已取消', Expired: '已过期'};
export function requestLabel(type, language = 'ar', excuseType) {
  type = requestDisplayType({type, excuseType});
  return (language === 'ar' ? types[type] : language === 'zh-CN' ? chineseTypes[type] : {leave: 'Leave', all: 'New request'}[type]) ?? type;
}
export const requestStatus = (value, language = 'ar') =>
  (language === 'ar' ? status[value] : language === 'zh-CN' ? chineseStatus[value] : undefined) ?? value;
export const requestTone = s => s === 'Pending' ? 'amber' : s === 'Approved' ? 'green' : s === 'Declined' ? 'red' : 'neutral';
