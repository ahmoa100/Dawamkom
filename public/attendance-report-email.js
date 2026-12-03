import {dateText} from './date-format.js';
// Shared server-side email layout; no preview markers or sample records.
import ar from './ar.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function reportEmailTable(rows) {
  const body=rows.map(([label,value,direction])=>'<tr><td align="right" style="padding:12px;border-bottom:1px solid #dce5de">'+esc(label)+
    '</td><td align="left" style="padding:12px;border-bottom:1px solid #dce5de;font-weight:bold">'+
    (direction==='ltr'?'<bdi dir="ltr">'+esc(value)+'</bdi>':esc(value))+'</td></tr>').join('');
  return '<table dir="rtl" width="100%" style="border-spacing:0">'+body+'</table>';
}

export function reportEmailLayout({title,subtitle,content}) {
  return '<html dir="rtl" lang="ar"><body dir="rtl" style="background:#eef2ee;font-family:Tahoma,Arial;color:#193f40;padding:20px">'+
    '<table dir="rtl" width="100%" style="max-width:600px;margin:auto;background:#fff;border-radius:18px;overflow:hidden;border-spacing:0">'+
    '<tr><td align="right" style="padding:26px;background:#1b4043;color:white"><img src="https://www.dawamkom.net/app-icon-192.png" alt="دوامكم" width="52" style="float:left;border-radius:12px">'+
    '<h2>'+esc(title)+'</h2><p>'+esc(subtitle)+'</p></td></tr><tr><td align="right" style="padding:24px">'+content+'</td></tr></table></body></html>';
}

export function attendanceReportEmail(workspace,person,period,summary){
  const duration=value=>Math.floor(value/60)+' ساعة و'+value%60+' دقيقة';
  const shortDays=summary.shortfallDates?.length ?? 0;
  const rows=[['أيام الحضور',summary.workedDays+summary.incompleteDates.length+shortDays],['ساعات العمل المسجلة',duration(summary.workedMinutes)],['الساعات المطلوبة',duration(summary.requiredMinutes)],['دقائق التأخير',summary.lateMinutes+summary.excusedLateMinutes],['دقائق الخروج المبكر',summary.earlyMinutes+summary.excusedEarlyMinutes],['أيام الغياب',summary.absentDates.length],['السجلات غير المكتملة حتى وقت الإرسال',summary.incompleteDates.length],...(shortDays?[['أيام نقص ساعات العمل',shortDays]]:[]),['أيام الإجازات المعتمدة',summary.leaveDates.length]];
  const title='تقرير ملخص الدوام '+(period.kind==='weekly'?'الأسبوعي':'الشهري'),name=person.nameAr||person.name||person.nameEn;
  const requestText=summary.requests.map(r=>[ar[r.type]??r.type,dateText(r.date),ar[r.status]??r.status].join(' | '));
  const requests=summary.requests.map(r=>'<tr><td align="right" style="padding:12px">'+esc(ar[r.type]??r.type)+'</td><td align="right">'+esc(dateText(r.date))+'</td><td align="right">'+esc(ar[r.status]??r.status)+'</td></tr>').join('');
  const html=reportEmailLayout({title,subtitle:dateText(period.first)+' — '+dateText(period.last),
    content:'<h3>حياك الله، '+esc(name)+' 🌿</h3><p>'+esc(workspace.company)+'</p>'+reportEmailTable(rows)+
      '<h3>طلباتك خلال الفترة</h3>'+(requests?'<table dir="rtl" width="100%"><tr><th align="right">الطلب</th><th align="right">التاريخ</th><th align="right">الحالة</th></tr>'+requests+'</table>':'<p>لا يوجد</p>')+
      '<p style="font-size:12px;line-height:1.8">'+esc(period.cutoffLabel??'هذا الملخص حتى الساعة 10 مساءً بتوقيت السعودية. السجلات المفتوحة والطلبات اللاحقة قد تغير النتائج. السجل الناقص لا يُعد غيابًا تلقائيًا.')+'</p>'});
  return {to:person.email,subject:title+' | '+workspace.company,text:[title,name,dateText(period.first)+' — '+dateText(period.last),...rows.map(r=>r.join(': ')),...requestText].join('\n'),html};
}
