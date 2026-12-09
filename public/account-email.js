import { terminationReasons, settlementItems } from "./staff-options.js";
import { reportEmailLayout, reportEmailTable } from "./attendance-report-email.js";
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function accountEmail({title,name,text,url,button='إعادة تعيين كلمة المرور',note='',language='ar',downloads=[]}) {
  if(url && new URL(url).protocol!=='https:' && !url.startsWith('http://127.0.0.1:')) throw Error('Invalid account mail link');
  const english=language==='en', lang=english?'en':'ar', dir=english?'ltr':'rtl';
  return '<!doctype html><html lang="'+lang+'" dir="'+dir+'"><body style="margin:0;background:#edf1ee;color:#233f38;font-family:Tahoma,Arial,sans-serif;direction:'+dir+'">'+
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 16px"><table role="presentation" align="center" width="600" style="width:100%;max-width:600px;background:#fff;border:1px solid #d4dfd8;border-radius:18px;overflow:hidden" cellpadding="0" cellspacing="0">'+
    '<tr><td style="background:#173f43;padding:28px 32px;border-top:5px solid #80c8ac"><table role="presentation" dir="'+dir+'" width="100%" cellpadding="0" cellspacing="0"><tr><td align="right" valign="middle"><h1 style="margin:0;color:#f2faf5;font-size:25px;line-height:1.7">'+escape(title)+'</h1></td><td align="left" valign="middle" width="64" style="padding-right:18px"><img src="https://www.dawamkom.net/app-icon-192.png" alt="'+(english?'Dawamkom logo':'شعار دوامكم')+'" width="64" height="64" style="display:block;border:0;border-radius:14px"></td></tr></table></td></tr>'+
    '<tr><td style="padding:30px 32px;font-size:16px;line-height:2"><p>'+(english?'Hello ':'أهلًا ')+escape(name)+(english?',':'،')+'</p><p>'+escape(text).replace(/\n/g,'<br>')+'</p>'+
    (url?'<p style="text-align:center;padding:12px 0"><a href="'+escape(url)+'" style="display:inline-block;padding:12px 28px;background:#28725f;color:#fff;text-decoration:none;font-weight:bold;border-radius:10px">'+escape(button)+'</a></p>':'')+
    '<p style="color:#637c6f;font-size:13px">'+escape(note)+'</p>'+
    (downloads.length?'<p style="margin:20px 0"><strong>'+(english?'Download Dawamkom':'تحميل تطبيق دوامكم')+'</strong><br>'+
      downloads.map(({label,url})=>'<a href="'+escape(url)+'" style="color:#28725f">'+escape(label)+'</a>').join('<br>')+'</p>':'')+'<p>'+(english?'Support: ':'للمساعدة: ')+'<a href="mailto:info@dawamkom.net" style="color:#28725f">info@dawamkom.net</a></p><strong>'+(english?'The Dawamkom team':'فريق دوامكم')+'</strong></td></tr></table></td></tr></table></body></html>';
}
const employeeDownloads = [
  {label:'آيفون · App Store',url:'https://apps.apple.com/app/id6835782637'},
  {label:'أندرويد · اختبار Google Play المغلق (للمختبرين المسجلين)',url:'https://play.google.com/apps/testing/net.dawamkom.app'},
];

export function invitationEmail({name,introduction,url,employee=false}) {
  const note='الرابط صالح لمدة 48 ساعة.';
  const downloads=employee?employeeDownloads:[];
  return {
    subject:'مرحبًا بك في دوامكم | تفعيل حسابك',
    html:accountEmail({title:'أهلًا بك في دوامكم',name,text:introduction,url,button:'تفعيل حسابك',note,downloads}),
    text:['مرحبًا '+name+'،',introduction,'افتح الرابط التالي لتعيين كلمة المرور وتأكيدها وتفعيل حسابك.',url,note,
      ...downloads.map(link=>link.label+' '+link.url)].join('\n\n'),
  };
}

const contractName=person=>person.contractType==='Tamheer'?'تمهير':person.contractType==='Annual'?'سنوي':person.contractType;
const mailDate=value=>value?.split('-').reverse().join('/');

function employmentEmail({title,subtitle,company,subject,intro,rows,footer}) {
  rows=rows.map(([label,value,direction])=>[label,value || 'غير مسجل',value ? direction : undefined]);
  const text=['السادة الكرام،',company,intro,...rows.map(([label,value])=>label+' — '+value),footer,'فريق دوامكم'].filter(Boolean).join('\n');
  const html=reportEmailLayout({title,subtitle,content:'<h3>السادة الكرام،</h3>'+
    (company?'<p>'+escape(company)+'</p>':'')+'<p>'+escape(intro)+'</p>'+reportEmailTable(rows)+
    '<p style="font-size:12px;line-height:1.8">'+escape(footer)+'</p>'});
  return {subject,text,html};
}

export function newEmploymentEmail({person,branch,bank,iban,addedOn,company}) {
  const type=contractName(person),name=person.nameAr||person.name||person.nameEn;
  const employee=person.gender==='Female'?'الموظفة':'الموظف';
  const date=mailDate(addedOn);
  return employmentEmail({
    title:'إضافة عقد '+name,subtitle:date,company,subject:'دوامكم | إضافة عقد '+type+' — '+name,
    intro:'تمت إضافة عقد '+type+' ل'+employee.slice(1)+' '+name+' في دوامكم بتاريخ '+date+'.',
    footer:'يرجى مراجعة بيانات العقد واستكمال إجراءات التوظيف.',
    rows:[['نوع العقد',type],['تاريخ إضافة العقد',date,'ltr'],['بداية العقد',mailDate(person.joinDate),'ltr'],['اسم '+employee+' الكامل',name],
      ['الفرع',branch],['المسمى الوظيفي',person.jobTitle],['رقم الجوال',person.phone,'ltr'],
      ['البريد الإلكتروني',person.email,'ltr'],['اسم البنك',bank],['رقم الآيبان',iban,'ltr']],
  });
}

export function endedEmploymentEmail({person,branch,company,leaveDays}) {
  const type=contractName(person),name=person.nameAr||person.name||person.nameEn;
  const {party,reason,date,details,award,settlement}=person.termination;
  const money=new Intl.NumberFormat('en-SA',{minimumFractionDigits:2,maximumFractionDigits:2});
  const asMoney=value=>Number.isFinite(value)?money.format(value).replace('-','−')+' ريال سعودي':'';
  const days=settlement?.leaveDays ?? leaveDays;
  const awardIncluded=settlement?.items.some(item=>item.id==='award');
  const employee=person.gender==='Female'?'الموظفة':'الموظف';
  const intro=reason==='mutual'?'تم إنهاء عقد عمل '+employee+' '+name+' باتفاق الطرفين، وقد سُجّل الإنهاء في دوامكم. فيما يلي تفاصيل التسوية النهائية.':
    'تم تسجيل إنهاء عقد عمل '+employee+' '+name+' في دوامكم.';
  return employmentEmail({
    title:'إنهاء عقد '+name,subtitle:[mailDate(person.joinDate),mailDate(date)].filter(Boolean).join(' — '),company,
    subject:'دوامكم | إنهاء عقد'+(type?' '+type:'')+' — '+name,intro,
    footer:'يرجى مراجعة التسوية واستكمال الإجراءات الإدارية والمحاسبية.',
    rows:[['الاسم الكامل',name],['الفرع',branch],['المسمى الوظيفي',person.jobTitle],['نوع العقد',type],
      ['طرف الإنهاء',party==='employee'?'الموظف':party==='management'?'الإدارة':''],
      ['بند الإنهاء',terminationReasons.find(([id])=>id===reason)?.[1]],
      ['بداية العقد',mailDate(person.joinDate),'ltr'],['نهاية العقد',mailDate(date),'ltr'],
      ['رصيد الإجازة السنوية',Number.isFinite(days)?String(Number(days.toFixed(2))).replace('-','−')+' يوم':''],
      ...(!awardIncluded?[[settlement?'مكافأة نهاية الخدمة التقديرية خارج التسوية':'مكافأة نهاية الخدمة التقديرية',asMoney(award?.amount)]]:[]),
      ...(settlement ? [
        ...settlement.items.map(item=>[settlementItems.find(([id])=>id===item.id)?.[1],asMoney(item.amount)]),
        ...(settlement.total<0?[['صافي التسوية',asMoney(settlement.total)]]:[]),
        ['إجمالي المبلغ المطلوب تحويله',asMoney(settlement.transfer)],
      ] : [['إجمالي المبلغ المطلوب تحويله','']]),...(details?[['التعليقات',details]]:[])],
  });
}
export function followUpAssignmentEmail({name, number, task, dueOn, url}) {
  const subject = 'مهمة جديدة مسندة إليك في دوامكم' + (number ? ' · ' + number : '');
  const details = [
    'أُسندت إليك مهمة في مركز المتابعة.',
    task ? 'المهمة: ' + task : '',
    dueOn ? 'موعد الإنجاز: ' + dueOn.split('-').reverse().join('/') : '',
    'سجّل الدخول إلى دوامكم للاطلاع على المهمة.',
  ].filter(Boolean);
  return {
    subject,
    text: [...details, url].filter(Boolean).join('\n\n'),
    html: accountEmail({title: subject, name, text: details.join('\n'), url, button: 'فتح مركز المتابعة'}),
  };
}
export function followUpMentionEmail({person,number,url}) {
  const language=person.account?.notificationLanguage==='en'?'en':'ar';
  const english=language==='en';
  const subject=(english?'You were mentioned in a Dawamkom ticket':'تمت الإشارة إليك في تذكرة على دوامكم')+
    (number?' · '+number:'');
  const text=english?'Sign in to Dawamkom and open Follow-up to view the ticket and join the conversation.':
    'سجّل الدخول إلى دوامكم وافتح مركز المتابعة للاطلاع على التذكرة والمشاركة في المحادثة.';
  const name=(english?person.nameEn:person.nameAr)||person.name;
  return {subject,text:[text,url].filter(Boolean).join('\n\n'),html:accountEmail({
    title:subject,name,text,url,language,button:english?'Open Follow-up':'فتح مركز المتابعة',
  })};
}
export function activationEmailSent(account,email) {
  const receipt=account?.activationEmail;
  return Boolean(!account?.passwordHash && account?.activationHash && receipt?.status==='sent' && receipt.hash===account.activationHash && receipt.email===String(email).trim().toLowerCase());
}
export function recordActivationEmail(account,email,now=new Date().toISOString()) {
  if(!account?.activationHash || account.passwordHash) return false;
  account.activationEmail={status:'sent',hash:account.activationHash,email:String(email).trim().toLowerCase(),sentAt:now};
  return true;
}

export function payrollApprovedEmail({month, person, url}) {
  const language=person.account?.notificationLanguage==='en' ? 'en' : 'ar';
  const english=language==='en';
  const subject=(english?'Payroll approved | ':'تم اعتماد مسير الرواتب | ')+month;
  const message=english?'Payroll for '+month+' has been approved.' : 'تم اعتماد مسير الرواتب لشهر '+month+'.';
  const text=message+(url ? (english?' Sign in to Dawamkom to view it.':' سجّل الدخول إلى دوامكم للاطلاع عليه.') : '');
  const name=(english?person.nameEn:person.nameAr)||person.name;
  return {subject,text:url?text+'\n'+url:text,html:accountEmail({title:subject,name,text,url,language,
    button:english?'Open payroll':'فتح مسير الرواتب'})};
}
