import { terminationReasons, settlementItems } from "./staff-options.js";
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function accountEmail({title,name,text,url,button='إعادة تعيين كلمة المرور',note='',language='ar'}) {
  if(url && new URL(url).protocol!=='https:' && !url.startsWith('http://127.0.0.1:')) throw Error('Invalid account mail link');
  const english=language==='en', lang=english?'en':'ar', dir=english?'ltr':'rtl';
  return '<!doctype html><html lang="'+lang+'" dir="'+dir+'"><body style="margin:0;background:#edf1ee;color:#233f38;font-family:Tahoma,Arial,sans-serif;direction:'+dir+'">'+
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 16px"><table role="presentation" align="center" width="600" style="width:100%;max-width:600px;background:#fff;border:1px solid #d4dfd8;border-radius:18px;overflow:hidden" cellpadding="0" cellspacing="0">'+
    '<tr><td style="background:#173f43;padding:28px 32px;border-top:5px solid #80c8ac"><table role="presentation" dir="'+dir+'" width="100%" cellpadding="0" cellspacing="0"><tr><td align="right" valign="middle"><h1 style="margin:0;color:#f2faf5;font-size:25px;line-height:1.7">'+escape(title)+'</h1></td><td align="left" valign="middle" width="64" style="padding-right:18px"><img src="https://www.dawamkom.net/app-icon-192.png" alt="'+(english?'Dawamkom logo':'شعار دوامكم')+'" width="64" height="64" style="display:block;border:0;border-radius:14px"></td></tr></table></td></tr>'+
    '<tr><td style="padding:30px 32px;font-size:16px;line-height:2"><p>'+(english?'Hello ':'أهلًا ')+escape(name)+(english?',':'،')+'</p><p>'+escape(text).replace(/\n/g,'<br>')+'</p>'+
    (url?'<p style="text-align:center;padding:12px 0"><a href="'+escape(url)+'" style="display:inline-block;padding:12px 28px;background:#28725f;color:#fff;text-decoration:none;font-weight:bold;border-radius:10px">'+escape(button)+'</a></p>':'')+
    '<p style="color:#637c6f;font-size:13px">'+escape(note)+'</p><p>'+(english?'Support: ':'للمساعدة: ')+'<a href="mailto:info@dawamkom.net" style="color:#28725f">info@dawamkom.net</a></p><strong>'+(english?'The Dawamkom team':'فريق دوامكم')+'</strong></td></tr></table></td></tr></table></body></html>';
}
const contractName=person=>person.contractType==='Tamheer'?'تمهير':person.contractType==='Annual'?'سنوي':person.contractType;
const mailDate=value=>value?.split('-').reverse().join('/');

function employmentEmail({title,subject,intro,rows}) {
  rows=rows.map(([label,value,direction])=>[label,value||'غير مسجل',value?direction:undefined]);
  const text=['السادة الكرام،',intro,...rows.map(([label,value])=>label+' — '+value),'مع التحية، فريق دوامكم'].join('\n');
  const html='<div dir="rtl" lang="ar" style="background:#111e24;padding:24px 12px;font-family:Tahoma,Arial,sans-serif;color:#e7f1f2">'+
    '<table role="presentation" dir="rtl" align="center" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#172b33;border:1px solid #38545d;border-radius:14px;overflow:hidden">'+
    '<tr><td style="background:#17383e;padding:20px 24px;border-top:4px solid #77c6a8"><img src="https://www.dawamkom.net/app-icon-192.png" width="40" height="40" alt="دوامكم" style="vertical-align:middle;border-radius:9px"> <strong style="font-size:20px;vertical-align:middle">دوامكم</strong></td></tr>'+
    '<tr><td style="padding:24px"><h1 style="font-size:21px;margin:0 0 14px;color:#8fdbc1">'+escape(title)+'</h1><p>السادة الكرام،</p><p style="line-height:1.8">'+escape(intro)+'</p>'+
    '<table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #38545d;border-radius:8px">'+rows.map(([label,value,direction])=>
      '<tr><th scope="row" align="right" style="padding:10px;color:#abccd2;background:#1c343d;border-bottom:1px solid #38545d;font-size:13px">'+escape(label)+
      '</th><td style="padding:10px;border-bottom:1px solid #38545d;font-size:14px;color:#e7f1f2"><bdi dir="'+(direction==='ltr'?'ltr':'auto')+'">'+escape(value)+'</bdi></td></tr>').join('')+
    '</table><p style="line-height:1.8">مع التحية،<br><strong>فريق دوامكم</strong></p></td></tr></table></div>';
  return {subject,text,html};
}

export function newEmploymentEmail({person,branch,bank,iban,addedOn}) {
  const type=contractName(person),name=person.nameAr||person.name||person.nameEn;
  const employee=person.gender==='Female'?'الموظفة':'الموظف';
  const date=mailDate(addedOn);
  return employmentEmail({
    title:'إضافة عقد جديد',subject:'دوامكم | إضافة عقد '+type+' — '+name,
    intro:'تمت إضافة عقد '+type+' ل'+employee.slice(1)+' '+name+' في دوامكم بتاريخ '+date+'.',
    rows:[['نوع العقد',type],['تاريخ إضافة العقد',date,'ltr'],['اسم '+employee+' الكامل',name],
      ['الفرع',branch],['المسمى الوظيفي',person.jobTitle],['رقم الجوال',person.phone,'ltr'],
      ['البريد الإلكتروني',person.email,'ltr'],['اسم البنك',bank],['رقم الآيبان',iban,'ltr']],
  });
}

export function endedEmploymentEmail({person,branch}) {
  const type=contractName(person),name=person.nameAr||person.name||person.nameEn;
  const {party,reason,date,details,award,settlement}=person.termination;
  const money=new Intl.NumberFormat('ar-SA',{style:'currency',currency:'SAR',currencyDisplay:'name'});
  const amount=Number.isFinite(award?.amount) ? new Intl.NumberFormat('ar-SA',{style:'currency',currency:'SAR',currencyDisplay:'name'}).format(award.amount) : '';
  const employee=person.gender==='Female'?'الموظفة':'الموظف';
  return employmentEmail({
    title:'إنهاء عقد',subject:'دوامكم | إنهاء عقد'+(type?' '+type:'')+' — '+name,
    intro:'تم تسجيل إنهاء العقد ل'+employee.slice(1)+' '+name+' في دوامكم.',
    rows:[['الاسم الكامل',name],['الفرع',branch],['المسمى الوظيفي',person.jobTitle],['نوع العقد',type],
      ['طرف الإنهاء',party==='employee'?'الموظف':party==='management'?'الإدارة':''],
      ['بند الإنهاء',terminationReasons.find(([id])=>id===reason)?.[1]],
      ['تاريخ بداية الخدمة',mailDate(person.joinDate),'ltr'],['تاريخ انتهاء الخدمة',mailDate(date),'ltr'],
      ...(settlement ? [
        ...settlement.items.map(item=>[settlementItems.find(([id])=>id===item.id)?.[1],money.format(item.amount)]),
        ...(settlement.total<0?[['صافي التسوية',money.format(settlement.total)]]:[]),
        ['إجمالي المبلغ المطلوب تحويله',money.format(settlement.transfer)],
      ] : [['مكافأة نهاية الخدمة التقديرية',amount]]),['التعليقات',details]],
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
