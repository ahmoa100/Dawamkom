const employee='00000000-0000-4000-8000-000000000001';
const manager='00000000-0000-4000-8000-000000000002';
const today='2026-11-28';
const request={id:'review-annual',staffId:'fixture-staff',type:'Annual leave',employee:'نورة محمد',date:'2026-12-01',end:'2026-12-03',status:'Pending',note:'إجازة سنوية'};
const base={
  today,company:'شركة دوامكم التجريبية',email:'employee@example.invalid',
  name:'أحمد محمد',jobTitle:'موظف',hasLocations:true,punchFromAnywhere:true,nextPunch:'in',
  punchWindows:[],recentPunches:[],leaveTypes:['Annual leave','Sick leave'],
  attendanceTypes:['Missed punch','Loan request','Attendance excuse'],
  leaveBalance:{available:12},ownRequests:[{...request,id:'personal',status:'Approved'}],
  ownLeaveRequests:[{...request,id:'personal',status:'Approved'}],
  scheduledPeriods:[{name:'مرن',start:'08:00',end:'23:00'}],
  profile:{phone:'0500000000',nationality:'SA'}, joinDate:'2025-01-01',
};
const ok=(body={})=>({ok:true,status:200,...body});
export function reviewRequest(path,data) {
  if(path==='/api/workspace-lookup'){
    const id=data?.email==='manager@example.invalid'?manager:employee;
    return ok({matches:[{role:'employee',name:base.company,url:'/company/'+id+'/employee'}]});
  }
  const id=path.split('/')[2];
  if(![employee,manager].includes(id))return {ok:false,status:404};
  if(path.endsWith('/session')){
    const isManager=id===manager;
    return ok({...base,...(isManager?{name:'ريم عبدالله',email:'manager@example.invalid',jobTitle:'مدير',
      canReviewTeam:true,canViewDocuments:true,canManageFollowUp:true,teamRequests:[request],teamSummary:{staff:35,present:25,punches:[],scheduledShifts:[]}}:{})});
  }
  if(path.includes('/calendar?')){
    const month=path.split('month=')[1];
    const [year,m]=month.split('-').map(Number);
    const count=new Date(Date.UTC(year,m,0)).getUTCDate();
    return ok({days:Array.from({length:count},(_,i)=>({date:month+'-'+String(i+1).padStart(2,'0'),
      status:i>26?'off':i%7===5?'issue':'complete',workedMinutes:i%7===5?180:480,
      periods:[{name:'مرن',start:'08:00',end:'23:00'}],punches:[]}))});
  }
  if(path.endsWith('/documents/list')&&id===manager)return ok({documents:[
    {id:'fictional-a',name:'رخصة المؤسسة',expiryStatus:'valid',branchId:'branch',branchName:'الفرع الرئيسي',expiresOn:'2027-09-01'},
    {id:'fictional-b',name:'العنوان الوطني',expiryStatus:'undated',branchId:'branch',branchName:'الفرع الرئيسي'},
  ]});
  if(path.endsWith('/logout'))return ok();
  if(path.includes('/punches?'))return ok({periods:[]});
  return {ok:false,status:403,error:'المعاينة تعرض بيانات وهمية ولا تحفظ أي تغييرات.'};
}
