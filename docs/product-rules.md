# Dawamkom product rules | سجل قواعد دوامكم

Use this register when deciding what an employee or manager should see, what counts toward a balance, or whether a change could affect pay. The same business decision can reach the server, desktop, mobile web, native apps and reports by different paths. Each entry says what has actually been checked.

هذا سجل مشترك لقواعد دوامكم. عند تغيير قاعدة، حدّث وصفها ومثالها واختبارها في نفس التعديل. إذا اختلف التطبيق عن القاعدة أو اختلفت وثيقتان، سجّل الفرق بوضوح إلى أن يُحسم.

## Attendance

| Scenario | Expected outcome | Evidence and coverage |
| --- | --- | --- |
| An employee has approved full-day leave and no punches. | Show the approved leave type. Count the employee once under approved leave and exclude them from «لم يسجل بعد», its count, and unexcused absence. Match the employee and effective dates, including the last day. A pending request follows ordinary attendance rules. | [Day classification and leave dates](../tests/ux-model.test.mjs), [team API regression tests](../tests/approved-stack-http.test.mjs), [monthly report tests](../tests/monthly-employee-mail.test.mjs). |
| A scheduled shift has no qualifying clock-in when its check-in window closes. | Show «غياب» in the employee's attendance card and the manager's «فريقي» card. For a 09:00 shift with an arrival window ending at 10:00, an arrival at 10:00 still counts. After 10:00, the missed period is absent even if the shift itself continues. While the shift has started and the window is open, show «لم يسجل بعد». Apply the boundary independently to each period of a split shift or an overnight shift. Keep recorded punches visible and recognize approved corrections, the matching late-arrival permission rule below, approved leave, holidays and attendance exemptions. | [Employee and team card API cases](../tests/approved-stack-http.test.mjs). |
| An employee clocks in for a 09:00–17:00 shift. At 16:59 there is no checkout yet. | Show «في العمل» during the active shift. At 17:00 a missing checkout makes the record incomplete unless an approved excuse covers it. On a 22:00–06:00 shift the end is the following morning. On split shifts, evaluate each period before summarizing the day. | [Active, overnight and split-shift cases](../tests/ux-model.test.mjs), [consistency across team, calendar, corrections and monthly report](../tests/approved-stack-http.test.mjs). |
| An employee attended and requested early departure at 17:00 from a shift ending at 20:00. | Once the final approval covers that shift, display «حاضر باستئذان». A later approval updates that day's status. Keep the original punch times. The approval does not create a checkout. | [HTTP tests for same-day and later approval](../tests/approved-stack-http.test.mjs). |
| A punch is refused, sent offline, or retried after a connection drops. | Keep attempt evidence and the eventual decision distinguishable. A refused attempt earns zero time. Retrying the same accepted punch credits attendance once. An offline attempt can reach the central log only after the device delivers it. | [Device queue and acknowledgment tests](../tests/punch-audit-web.test.mjs), [server replay and refusal tests](../tests/approved-stack-http.test.mjs), [MySQL persistence tests](../tests/mysql-punch-audit.test.mjs). |

### Approved late arrival with a missing clock-in

Once the matching shift has ended, an approved late-arrival request and a recorded checkout at or after the approved time cover a missing clock-in for that shift. Show **استئذان** in its clock-in field and show **مكتمل** in green in the manager and employee views if every required shift is complete. Keep the original checkout and count only work calculated from recorded pairs. A pending or rejected request, an unmatched shift, or a shift without a checkout cannot complete the record. An older request without a time can only cover a day with one scheduled shift.

### Native team attendance on approved leave

في «الحضور ← فريقي»، تظهر الإجازة المعتمدة بنوعها، مثل «إجازة سنوية» أو «إجازة مرضية»، حتى لو لم تُسند للموظف وردية في ذلك اليوم. يظهر الموظف مرة واحدة تحت «الكل» وفي تصفية الإجازة المعتمدة. إذا سجّل بصمة فعلية، تبقى البصمة ووقتها وحالة العمل ظاهرة مع نوع الإجازة. تُحسب القوائم والعدّادات داخل الفروع التي يحق للمستخدم عرضها.

Example: one employee has two scheduled periods, approved annual leave and no punches. A second employee has pending leave and no punches. When both are within the manager's branch and the second employee is due at work, the native team list has two people in All, one on approved leave and one in No punch yet. An employee who worked during approved leave can also appear in the relevant work-status filter. Shared punch times and worked minutes retain their recorded values.

The server provides `approvedLeaves` for the selected date with scoped employee identity, branch and distinct original types. The app localizes standard types and preserves custom names. Older server responses that only identify approved leave use a generic translated leave label. The list and the count use the same predicate. [Server cases](../tests/approved-stack-http.test.mjs) · [Native regression cases](https://github.com/ahmoa100/Dawamkom/blob/bc1d4b1fbf772532c2253e3ef54683a9a199173d/tests/native-attendance-summary.test.mjs)

### «في العمل» و«حاضر» في شاشة الفريق

عندما تبدأ الوردية وتكون للموظف بصمة حضور مفتوحة، تعرض بطاقته «في العمل». إذا سجّل انصرافه قبل إقفال الوردية، تعرض البطاقة «سجّل انصرافه». تظهر «حاضر» عندما يكتمل السجل وتُقفل الوردية. إذا انتهت الوردية وبصمة الانصراف ناقصة، تظهر «غير مكتمل». أما الاستئذان المعتمد ذو الوقت المحدد فيظهر «حاضر باستئذان» عند حلول وقته؛ قبل ذلك يظل الموظف الذي بصم وما زال يعمل «في العمل».

For example, on a 09:00–17:00 shift, an open 09:00 arrival is **At work** at 16:59. An employee who clocked out at 16:45 has **Clocked out** while the period is still open. Once the period closes, a completed record is **Present**. A sole arrival still missing its checkout becomes **Incomplete** at the scheduled end, even if a later punch can still be accepted during checkout grace. Check the actual period across midnight and each active period of a split shift. A 15:00 approved departure keeps an employee with an open punch **At work** until 15:00, then **Present with permission**. These are display rules. They do not add punches or credited time. [Shift and permission scenarios](../tests/approved-stack-http.test.mjs) · [Native attendance scenarios](https://github.com/ahmoa100/Dawamkom/blob/cb70389d810957aa3ec7f8b9afaa7e845729cc7b/tests/native-attendance-summary.test.mjs)

## Leave balances

| Scenario | Rule | Evidence |
| --- | --- | --- |
| Jisr reports 30 days of leave and a deduction of 29. | Store both values. For a leave type that consumes annual balance, charge the recorded 29 days. Preserve an explicit deduction of zero. Annual, اعتيادية, اضطرارية and طارئة count toward the annual balance. Sick leave is recorded under its own type. | [Leave types and deduction selection](../public/leave-balance.js), [import planning](../ops/plan-jisr-leave.mjs), [HTTP history and settlement tests](../tests/approved-stack-http.test.mjs). |
| An employee has imported leave, a previous balance snapshot and a manual adjustment. | Apply each entry once at its effective date. A later snapshot already reflecting an earlier entry must not charge it again. Report any suspected employee-level discrepancy with the record and difference. A record correction needs a specific decision. | [Historical usage and adjustments](../tests/leave-cumulative-approval.test.mjs), [snapshot, settlement and reservation cases](../tests/leave-balance.test.mjs). |

### Leave accrual

**Documentation discrepancy, identified 2026-12-03.** The older [README description](../README.md#قاعدة-رصيد-الإجازة-السنوية-المعتمدة) says entitlement is credited on completion of each contractual month. The implemented calculation credits every calendar day of the contract year, including the joining day. Within a contract year the earned amount is `annual allowance × elapsed contractual days including today ÷ days in that contract year`, capped at the year's allowance. For a 21-day allowance in a 365-day contract year, day one earns about 0.05753 days in the implementation. The monthly description gives zero on day one. This entry documents the difference and leaves the policy decision open. [Calculation](../public/leave-balance.js) · [Daily accrual, leap years, and full entitlement tests](../tests/leave-balance.test.mjs)

## Other rules with existing tests

| Area | Scenario and expected outcome | Evidence |
| --- | --- | --- |
| Approvals | Approval by an eligible holder of the configured role advances one stage. Another holder cannot repeat the completed decision. The request list shows completed approvals out of all required approvals. A new one-step request shows 0/1 and shows 1/1 once approved. | [Role-chain HTTP scenarios](../tests/approval-roles-http.test.mjs) |
| Payroll | In a draft, an absence deduction linked to a date follows corrected attendance for that date. Once approved, the payroll and its export are frozen. | [Payroll draft, approval and export tests](../tests/payroll.test.mjs) |
| Loans | Generate installments on final approval. Skip approved payroll runs and avoid creating duplicate installments when scheduling repeats. | [Loan schedule tests](../tests/loans-bank.test.mjs) |
| Documents | A reminder becomes eligible at the configured expiry threshold, including the boundary day. Shortening the lead time preserves an already assigned follow-up. | [Document reminder tests](../tests/document-alerts.test.mjs) |
| Shift reminders | A matching punch suppresses the corresponding reminder. Rest days and approved leave do not generate ordinary shift reminders. | [Reminder scenarios](../tests/attendance-reminders.test.mjs) |

## Recruitment stage evaluations

تعرض بطاقة المرشح معايير التقييم المحددة للمرحلة نفسها. إذا كانت مرحلة «رسالة الواتساب بموعد الزيارة» بدون معايير، تظهر بيانات المسؤول والملاحظات، وتتاح إضافة ملاحظة لمسؤول المرحلة. يُحسب التقييم من درجات معايير المرحلة، وتبقى الدرجات المسجلة سابقًا ضمن سجل المرشح. [اختبارات التوظيف](../tests/approved-stack-http.test.mjs) · [اختبار بطاقة المرشح في المتصفح](../tests/browser/staff-directory-check.mjs).

عند إضافة مرحلة يختار المستخدم «تقييم» أو «تواصل». مرحلة التواصل تحفظ المسؤول والقناة (واتساب أو إيميل) وقالب الرسالة. يعبّئ النظام اسم المرشح من بطاقته، ويتيح ضبط وقت الزيارة وتحرير النص قبل فتح تطبيق الإرسال. بعد فتح التطبيق ينتقل المرشح إلى المرحلة التالية إن وجدت. يمكن إعادة محاولة النقل عند تعذّره من نفس النافذة. المراحل الموجودة من قبل تستخدم إعدادات التقييم الحالية. [اختبارات التوظيف](../tests/approved-stack-http.test.mjs).

## Keeping the register current

1. Use chat to discuss a change. Record the agreed outcome here with a concrete example, the affected screens or reports, and a link to the relevant test.
2. When fixing a defect, run that example against the layer that failed. A passing server test alone cannot establish what the app shows. Record untested clients or open differences explicitly.
3. Update the rule, implementation and regression test in the same change where possible. Keep the business rule here and link to historical audits for dated findings. Use fictional employee data in examples and tests.

This first edition covers the entries above. It is an index into existing evidence, not a complete inventory of every company setting, payroll formula or legal obligation.
