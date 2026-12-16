# Dawamkom | دوامكم

Dawamkom manages employee attendance, schedules, leave requests, and partner companies.

See the [product rulebook | سجل قواعد دوامكم](docs/product-rules.md) for attendance and leave decisions, examples, regression tests, and known differences between clients.

## Run locally

With Node.js 24 installed, run `node server.mjs`, then open [the app](http://127.0.0.1:4173) or [Super Admin → Partners](http://127.0.0.1:4173/super-admin#partners).

## Over-the-air app updates

The iPhone and Android app (from version 1.1.8) downloads JavaScript and image updates from this site, using the expo-updates protocol 1 and no Expo services. The app checks about 4 seconds after it opens and each time it returns to the front, at most once a minute. It downloads quietly and switches to the new code the next time it goes to the background. With no network, or nothing new on the server, it opens with what it already has.

- Publish: run `node scripts/publish-ota.mjs ios` (or `android`), commit the new files under `ota/`, and release the site as usual. The script uses the same environment as the store build (the `production` profile in `dawamkom-native/eas.json`). It keeps only the current update and the one before it.
- Server: `GET /api/ota/manifest` answers with the latest update for the phone's `expo-platform` and `expo-runtime-version`, or `204` when there is none or the phone already has it. `GET /ota/...` serves the files, cached for a year. Both are public, so never put secrets in the app code.
- OTA covers JavaScript and asset changes only. A native change (new native library, permission, icon, plugin, Expo SDK upgrade) needs a new store build **and** a new `runtimeVersion` in `dawamkom-native/app.config.js` (for example `dawamkom-2`), so phones on the old build never receive code they can't run.

## Latest changes

- The partners table shows active companies in light green. The access switch suspends or restores company access, while the delete action asks for confirmation.
- The workplace map sends the site origin to OpenStreetMap when loading map tiles.

## AWS production deployment

Dawamkom runs in AWS account `905106554499` (`ahmoa100@gmail.com`), on Lightsail container service `dawamkom-production` in `us-east-1`. Build from the Dockerfile, push a new image to that service, and preserve its existing environment, persistent state and public endpoint settings. Verify `https://www.dawamkom.net/health` and `/api/version` after deployment. Persistent state is `s3://dawamkom-private-state-905106554499/dawamkom/state.json`.

The old account `840448280787` and service `dawamak-test` are retained as a rollback backup and temporary DNS-cache forwarder. Do not deploy routine releases to the old service or run both original apps as writers. See [the migration and rollback runbook](ops/aws-consolidation/README.md). The bootstrap CloudFormation templates in that directory are preparation recipes, not a replacement for the live service's post-cutover deployment/domain configuration.

Set Google sign-in values through the deployment environment using `DAWAMAK_GOOGLE_CLIENT_ID`, `DAWAMAK_GOOGLE_CLIENT_SECRET`, and `DAWAMAK_PUBLIC_ORIGIN`. Local company and demo data are stored in JSON files excluded from Git.

### Document wallet AI suggestions

For a self-hosted Ollama model, set `DAWAMAK_DOCUMENT_AI_OLLAMA_URL` to its private service URL and `DAWAMAK_DOCUMENT_AI_MODEL` to an installed model. For the OpenAI API, set `DAWAMAK_DOCUMENT_AI_KEY` in the server environment and optionally set `DAWAMAK_DOCUMENT_AI_MODEL`. Without a provider, the wallet still uses local document reading and manual review. Selecting AI sends extracted text to the configured provider. The uploader reviews the suggested title and expiry before saving each file.

### Persistent storage on AWS

Set `DAWAMAK_STORAGE_BUCKET` to a private S3 bucket. `DAWAMAK_STORAGE_REGION` defaults to `us-east-1` and `DAWAMAK_STORAGE_KEY` defaults to `dawamkom/state.json`. Keep the same bucket and key across releases. Give the app's AWS credentials `s3:GetObject` and `s3:PutObject` on that key. Enable S3 Block Public Access and bucket versioning to protect account records and allow recovery.

Production storage is already configured. Do not enable storage bootstrap, sample data, or change the bucket/key during normal releases.

For the initial migration, verify the current account snapshot and configure it as described below. Set `DAWAMAK_STORAGE_BOOTSTRAP=1` for the first startup if the object does not yet exist. S3 returns `NoSuchKey` only when the caller can list the bucket, so grant `s3:ListBucket` for this bootstrap or seed the object using deployment tooling. After initialization, remove the bootstrap flag, temporary list permission, and snapshot environment variable. The app loads the existing object on subsequent starts. It refuses to start if storage cannot be read and only acknowledges changes after saving them.

Before replacing a container that holds user data, preserve its company records and workspaces in private persistent storage and verify the replacement can read them before switching traffic.

For the AWS test deployment, `DAWAMAK_SAMPLE_COMPANY` can bootstrap a fixed demonstration workspace on a fresh container. Supply a stable company `id`, its `name`, `email`, `phone` and `contactName`, and a `snapshot` containing `workspace` and the company `account`. `workspace.slug` must match the company ID. The workspace includes employee records, and each active employee must include an `account`. The account objects contain the application's scrypt `salt` and `passwordHash`. Session and device tokens are not restored. Existing records take precedence over the snapshot. Keep the configuration private and outside Git.

## قاعدة رصيد الإجازة السنوية المعتمدة

**تنبيه توثيقي:** يصف هذا القسم تصميمًا سابقًا للاستحقاق الشهري. الحسبة الحالية في الكود يومية. الفرق موثق بمثال واختبار في [سجل القواعد](docs/product-rules.md#leave-accrual). يلزم حسم أي تغيير في طريقة الاحتساب بقرار مستقل.

حالة التنفيذ: نُفّذت الحسابات محليًا، وتشمل إعدادات إتاحة الرصيد والترحيل. يتطلب نشرها إصدارًا جديدًا.

- تاريخ بداية الاستحقاق هو تاريخ انضمام الموظف الأصلي للشركة، وليس تاريخ تسجيله في النظام.
- الاستحقاق السنوي لكل موظف هو 0 أو 21 أو 30 يومًا. الاستحقاق صفر لا يولّد رصيدًا.
- وفق التوضيح الأخير: يُشحن الرصيد شهريًا عند اكتمال كل شهر تعاقدي بمعدل الاستحقاق السنوي ÷ 12. خيار إتاحة كامل الرصيد يسمح باستخدام الاستحقاق السنوي مقدمًا مع ظهور المستحق الصافي بالسالب؛ وخيار التراكمي يمنع تجاوز المكتسب.
- عند بداية السنة التعاقدية التالية، يصبح المتبقي من السنة السابقة رصيدًا افتتاحيًا.
- تُخصم الإجازات من الافتتاحي أولًا، ثم من رصيد السنة الحالية.
- ينتهي المتبقي من كل سنة عند بداية السنة التعاقدية الثالثة محسوبة من بداية تلك السنة: رصيد سنة تبدأ 1/1/2000 ينتهي 1/1/2002، ورصيد السنة التالية ينتهي 1/1/2003.
- لتسجيل موظف قديم، تُستخدم بداية خدمته واستحقاقه السنوي وإجمالي رصيده المتبقي في تاريخ التسجيل لتوزيع الرصيد بين الافتتاحي والحالي وفق الخصم من الأقدم أولًا. يلزم حفظ تاريخ هذا الرصيد حتى لا يُحتسب الشحن مرتين.
- مثال: استحقاق 21 يومًا، خدمة سنة وأربعة أشهر، إجمالي متبقٍ 10 أيام: الافتتاحي 3 أيام والحالي 7 أيام.
- مثال: استحقاق 30 يومًا، خدمة سنة وثمانية أشهر، إجمالي متبقٍ 30 يومًا: الافتتاحي 10 أيام والحالي 20 يومًا، والمستخدم من الافتتاحي 20 يومًا ومن الحالي صفر.

- إعداد الرصيد المتبقي: تصفيره، أو ترحيل كامل متبقي السنة الحالية، أو ترحيل جزء بحد أقصى بالأيام. لا يُعاد ترحيل الافتتاحي القديم؛ تنتهي صلاحيته عند نهاية سنة حمله.
- تُحجز أيام الطلبات المعلقة والإجازات المعتمدة المستقبلية لمنع تجاوز المتاح، ويُعاد التحقق عند الموافقة.

- عند اعتماد إجازة يُخصم كامل عدد أيامها فورًا. طلب إلغاء الإجازة يحتاج موافقة، ويحدد تاريخ العودة؛ بعد اعتماده تُستبقى الأيام قبل العودة وتُعاد الأيام الملغاة، مع منع تكرار الطلب المعلق أو اعتماد الإلغاء مرتين.
- مثال الإلغاء: رصيد 30، إجازة 20 يومًا، ثم إلغاء المتبقي بعد يومين مستخدمين: الرصيد بعد الحجز 10 وبعد اعتماد الإلغاء 28.

## Shift reminders and native notifications

The server checks enabled attendance reminder rules every 30 seconds against Riyadh-time assignments, approved leave, and actual punches. Each employee/period/rule reminder is claimed in the same serialized, conditional S3 write queue before delivery, preventing repeats after restarts. Stale reminders are discarded after 90 seconds. Reminder history remains available in the employee notification list.

The legacy `beforeDeduction` setting is displayed as “After shift starts” and sends the missing clock-in reminder after the configured number of minutes. Countdown reminders are suppressed after clock-in/clock-out respectively; missing clock-out reminders are suppressed when the last punch in that period is an exit.

Native iPhone notifications require an updated build with `expo-notifications`, an APNs production key configured in EAS, and the employee granting notification permission. Android additionally requires FCM credentials and a rebuilt Android app. Native notification tokens are kept in private account records, reassigned when an employee changes account, and removed for the signing-out session. No signing keys belong in Git or the application image.

Imported current leave balances accept negative values. Debt is charged to the current year and reduced by accrual; an unpaid deficit carries across anniversaries rather than expiring with old positive balances.


## Monthly employee email reports

Active employees receive an individual text email for the completed month. The first run is scheduled for 09:00 Riyadh time on the first day of the following month, delayed if the final scheduled overnight shift and its checkout allowance have not finished. The worker checks every 15 minutes and starts reporting from the month the feature was enabled for that company; it does not backfill earlier months on rollout.

Reports include required/recorded hours, excused and unexcused late/early minutes, disjoint absence/incomplete dates, approved leave and leave balance, and only the recipient's own requests submitted in the month. No report notification is created inside the app. The sender uses the existing SES or mail webhook configuration. SES production access, sender verification and runtime sending permission remain prerequisites for delivery to unverified recipients.

A private outbox in each employee account stores pending reports and delivery receipts. Claims are saved with the same S3 conditional write queue before sending; successful receipts prevent resend after restart. Definitive failures retry after six hours. Ambiguous provider acceptance or an expired sending lease is marked uncertain and is not automatically retried, to avoid duplicate emails; operators must reconcile delivery with the provider before any manual retry. Outbox text is removed after successful delivery and is never returned in public staff data.

Encouragement phrases now appear after the first successful attendance punch each Riyadh day, once per employee per day across devices, subject to company/branch preferences. The gentle fade-in and editable phrase library are unchanged.

## Reviewed employee imports and role action permissions

Employee creation uses two steps: personal/employment/contract information, then salary and default work periods. Import employees opens a local reader for XLSX (first worksheet), CSV/TSV/TXT, or readable PDF/image tables. The user reviews column mapping and completes required values before explicitly creating accounts and sending normal activation invitations. Limits are 2 MB/file, 50 employees/batch and the first five PDF pages; OCR does not guarantee arbitrary layouts or infer missing HR data. Per-row outcomes distinguish successful account creation from delivery failures.

Document uploads accept multiple files, read expiry suggestions locally, and leave the effective expiry empty until the owner confirms the date. Unreadable/ambiguous dates require manual input. Renewal accepts one replacement file; deletion has a confirmation dialog and remains owner-only.

The role permissions column controls actions within existing branch boundaries, not separate read/field visibility. Only account owners edit grants; server enforcement also covers mobile request decisions. Payroll edit, approval, export and payment are independent grants. Existing Manager defaults remain enabled; new custom role grants default off. The company document wallet and role administration remain owner-only.
