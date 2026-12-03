# Dawamkom product rules | سجل قواعد دوامكم

Use this register when deciding what an employee or manager should see, what counts toward a balance, or whether a change could affect pay. The same business decision can reach the server, desktop, mobile web, native apps and reports by different paths. Each entry says what has actually been checked.

هذا سجل مشترك لقواعد دوامكم. عند تغيير قاعدة، حدّث وصفها ومثالها واختبارها في نفس التعديل. إذا اختلف التطبيق عن القاعدة أو اختلفت وثيقتان، سجّل الفرق بوضوح إلى أن يُحسم.

## Attendance

| Scenario | Expected outcome | Evidence and coverage |
| --- | --- | --- |
| A scheduled employee has approved full-day leave and no punches. | The employee is on leave. A view that shows the employee should display the leave status. Exclude them from the «لم يسجل بعد» list and its count, and from unexcused absence. Match the employee and the effective dates, including the last day. A pending request does not excuse the day. | [Day classification and leave-date tests](../tests/ux-model.test.mjs), [team API](../server.mjs), [monthly report tests](../tests/monthly-employee-mail.test.mjs). See the native gap below. |
| An employee clocks in for a 09:00–17:00 shift. At 16:59 there is no checkout yet. | Show «في العمل» during the active shift. At 17:00 a missing checkout makes the record incomplete unless an approved excuse covers it. On a 22:00–06:00 shift the end is the following morning. On split shifts, evaluate each period before summarizing the day. | [Active, overnight and split-shift cases](../tests/ux-model.test.mjs), [consistency across team, calendar, corrections and monthly report](../tests/approved-stack-http.test.mjs). |
| An employee attended and requested early departure at 17:00 from a shift ending at 20:00. | Once the final approval covers that shift, display «حاضر باستئذان». A later approval updates that day's status. Keep the original punch times. The approval does not create a checkout. | [HTTP tests for same-day and later approval](../tests/approved-stack-http.test.mjs). |
| A punch is refused, sent offline, or retried after a connection drops. | Keep attempt evidence and the eventual decision distinguishable. A refused attempt earns zero time. Retrying the same accepted punch credits attendance once. An offline attempt can reach the central log only after the device delivers it. | [Device queue and acknowledgment tests](../tests/punch-audit-web.test.mjs), [server replay and refusal tests](../tests/approved-stack-http.test.mjs), [MySQL persistence tests](../tests/mysql-punch-audit.test.mjs). |

### Known native team-attendance gap

With one scheduled shift, approved full-day leave and zero punches, the server reports `Approved leave`. The native team list currently classifies a scheduled row with zero punches as absent before reading that status. Desktop attendance can therefore show «إجازة سنوية» while the app includes the same employee under «لم يسجل بعد». The server regression is named “HTTP team attendance exempts approved full-day leave from absence and still reports a missed shift for pending leave”. The native display defect stays open until its list **and its count** exclude the approved case and a pending-leave control still follows ordinary attendance rules. [Server regression](../tests/approved-stack-http.test.mjs) · [Native classifier at the inspected revision](https://github.com/ahmoa100/Dawamkom/blob/0d091e8e3cea1d0976ec2673e6e1ca6d299b408b/dawamkom-native/src/attendance-model.mjs#L20)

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
| Approvals | Approval by an eligible holder of the configured role advances one stage. Another holder cannot repeat the completed decision. | [Role-chain HTTP scenarios](../tests/approval-roles-http.test.mjs) |
| Payroll | In a draft, an absence deduction linked to a date follows corrected attendance for that date. Once approved, the payroll and its export are frozen. | [Payroll draft, approval and export tests](../tests/payroll.test.mjs) |
| Loans | Generate installments on final approval. Skip approved payroll runs and avoid creating duplicate installments when scheduling repeats. | [Loan schedule tests](../tests/loans-bank.test.mjs) |
| Documents | A reminder becomes eligible at the configured expiry threshold, including the boundary day. Shortening the lead time preserves an already assigned follow-up. | [Document reminder tests](../tests/document-alerts.test.mjs) |
| Shift reminders | A matching punch suppresses the corresponding reminder. Rest days and approved leave do not generate ordinary shift reminders. | [Reminder scenarios](../tests/attendance-reminders.test.mjs) |

## Keeping the register current

1. Use chat to discuss a change. Record the agreed outcome here with a concrete example, the affected screens or reports, and a link to the relevant test.
2. When fixing a defect, run that example against the layer that failed. A passing server test alone cannot establish what the app shows. Record untested clients or open differences explicitly.
3. Update the rule, implementation and regression test in the same change where possible. Keep the business rule here and link to historical audits for dated findings. Use fictional employee data in examples and tests.

This first edition covers the entries above. It is an index into existing evidence, not a complete inventory of every company setting, payroll formula or legal obligation.
