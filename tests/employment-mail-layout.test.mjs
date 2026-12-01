import assert from 'node:assert/strict';
import test from 'node:test';
import { endedEmploymentEmail, newEmploymentEmail } from '../public/account-email.js';
import { reportEmailLayout } from '../public/attendance-report-email.js';

const person = {nameAr:'موظفة تجريبية', gender:'Female', contractType:'Annual', joinDate:'2025-01-01'};
const company = 'منشأة تجريبية';

test('employment notifications use the monthly report layout with their own information', () => {
  const end = endedEmploymentEmail({company, person:{...person, termination:{
    date:'2025-12-31', reason:'mutual', award:{amount:2000},
    settlement:{leaveDays:-2.5, items:[{id:'award',amount:2000},{id:'leave',amount:-250}], total:1750, transfer:1750},
  }}});
  const hire = newEmploymentEmail({company, person, addedOn:'2025-01-01', bank:'بنك تجريبي'});
  const layout = reportEmailLayout({title:'Title',subtitle:'Dates',content:''});
  for (const message of [hire,end]) {
    for (const marker of ['background:#eef2ee','font-family:Tahoma,Arial','background:#1b4043','width="52"','float:left','app-icon-192.png']) {
      assert.ok(layout.includes(marker) && message.html.includes(marker), marker);
    }
    assert.ok(message.text.includes(company));
  }
  for (const value of ['باتفاق الطرفين','01/01/2025','31/12/2025','−2.5 يوم','2,000.00','−250.00','1,750.00'])
    assert.ok(end.html.includes(value) && end.text.includes(value), value);
  assert.ok(hire.html.includes('بنك تجريبي'));
  assert.ok(!hire.html.includes('إجمالي المبلغ المطلوب تحويله'));
});

test('older termination records show known leave days without inventing a transfer', () => {
  const email = endedEmploymentEmail({company,leaveDays:0,person:{...person,termination:{date:'2025-12-31'}}});
  assert.match(email.text,/رصيد الإجازة السنوية — 0 يوم/);
  assert.match(email.text,/إجمالي المبلغ المطلوب تحويله — غير مسجل/);
});
