import React from 'react';
import {Modal, Pressable, ScrollView, Text, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import {createThemedStyles, useLayout, useTheme} from './theme';
import {Button} from './cards';
import {Checkbox, DateField, Field, NumberInput, Select, TextArea, TimeField} from './fields';
import {clock, dateText} from './format';
import {requestLabel} from './labels';
import {useLanguage} from './language';

const minutesOf = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const duration = p => p.duration ?? ((minutesOf(p.end) - minutesOf(p.start) + 1440) % 1440 || 1440);
const overlaps = (a, b) => {
  const span = p => { const s = minutesOf(p.start); return [s, s + duration(p)]; };
  const [a1, a2] = span(a), [b1, b2] = span(b);
  return [0, 1440, -1440].some(shift => a1 < b2 + shift && b1 + shift < a2);
};

// The website's openRequest() form (طلب جديد), field for field.
export default function RequestForm({kind, date, session, api, onClose, onSent}) {
  const {label: translate, language} = useLanguage();
  const {c, mode, badge} = useTheme();
  const st = useStyles();
  const {type: t, row} = useLayout();
  const optionLabels = {
    'Late arrival': translate("تأخر عن بداية الدوام", "Late arrival", "迟到"), 'Early departure': translate("انصراف مبكر", "Early departure", "早退"), 'During work': translate("خلال الدوام", "During work", "工作期间"),
    Personal: translate("شخصي", "Personal", "个人原因"), Medical: translate("طبي", "Medical", "医疗原因"), Other: translate("أخرى", "Other", "其他"),
    'Forgot to punch': translate("نسيان البصمة", "Forgot to punch", "忘记打卡"), 'Mobile app issue': translate("مشكلة في تطبيق الجوال", "Mobile app issue", "手机应用故障"), 'Internet issue': translate("مشكلة في الإنترنت", "Internet issue", "网络故障"), 'Off-site visit': translate("زيارة موقع خارجي", "Off-site visit", "外出访问"),
  };
  const errors = {
    'Choose at least one valid proposed time.': translate("اختر وقتًا مقترحًا صحيحًا واحدًا على الأقل.", "Choose at least one valid proposed time.", "请至少选择一个有效的建议时间。"),
    'You have reached the monthly limit for approved punch corrections.': translate("وصلت إلى الحد الشهري لطلبات تصحيح البصمة المعتمدة.", "You have reached the monthly limit for approved punch corrections.", "已达到每月打卡更正批准上限。"),
  };
  const fieldNames = {date: translate("تاريخ الطلب", "Request date", "申请日期"), end: translate("تاريخ الانتهاء", "End date", "结束日期"), correctionReason: translate("سبب تصحيح البصمة", "Correction reason", "更正原因"), note: translate("وصف الطلب", "Request description", "申请说明"), type: translate("نوع الطلب", "Request type", "申请类型"),
    periodId: translate("الفترة المطلوبة", "Requested shift", "申请班次"), leaveRequestId: translate("الإجازة المطلوب إلغاؤها", "Leave to cancel", "要取消的休假"), excuseType: translate("نوع الاستئذان", "Permission type", "请假类型"), reason: translate("السبب", "Reason", "原因"), loanAmount: translate("مبلغ السلفة", "Advance amount", "预支金额"),
    repaymentInstallments: translate("طريقة السداد", "Repayment method", "还款方式"), excuseTime: translate("وقت الاستئذان", "Permission time", "请假时间"), proposed: translate("وقت الحضور المقترح", "Proposed clock-in time", "建议上班打卡时间")};
  const insets = useSafeAreaInsets();
  const [applicant, setApplicant] = React.useState({mode: '', branches: [], branch: '', staffId: '', options: null, pending: false});
  const applicantVersion = React.useRef(0);
  const delegated = applicant.mode === 'other';
  const options = delegated ? applicant.options ?? {} : session;
  const allTypes = [...(options.leaveTypes ?? []), ...(options.attendanceTypes ?? [])];
  const types = kind === 'all' ? allTypes : kind === 'leave' ? (options.leaveTypes ?? []) : [kind].filter(type => allTypes.includes(type));
  const blank = {type: kind === 'all' || kind === 'leave' ? '' : kind, date: date ?? (kind === 'Missed punch' || kind === 'Leave cancellation' ? '' : session.today), end: '', note: '',
    excuseType: '', reason: '', excuseTime: '', correctionReason: '', periodId: '', secondPeriodId: '', punchSiteId: '', leaveRequestId: '', loanAmount: '', repaymentInstallments: '1', attachment: null};
  const [v, setV] = React.useState(blank);
  const [dirty, setDirty] = React.useState(false);
  const [status, setStatus] = React.useState({text: '', field: null});
  const [busy, setBusy] = React.useState(false);
  const [correction, setCorrection] = React.useState({loading: false, periods: [], limit: false, error: ''});
  const [proposed, setProposed] = React.useState({});
  const set = patch => { setV(prev => ({...prev, ...patch})); setDirty(true); setStatus({text: '', field: null}); };

  const type = v.type;
  const leave = kind === 'leave' || (options.leaveTypes ?? []).includes(type);
  const cancellation = type === 'Leave cancellation', excuse = type === 'Attendance excuse', isCorrection = type === 'Missed punch';
  const loan = type === 'Loan request', shiftChange = type === 'Shift change';
  const siteChange = type === 'Punch location change';
  const siteOptions = (options.availablePunchSites ?? []).map(site => ({value: site.id,
    label: site.id === 'anywhere' ? translate('أي مكان', 'Anywhere', '任意地点') : site.name}));
  const siteLabel = translate('موقع التحضير المطلوب', 'Requested clock-in location', '申请的打卡地点');
  const cancellable = options.cancellableLeaves ?? [];
  const noCancellable = cancellation && !cancellable.length;
  const chosenLeave = cancellable.find(item => item.id === v.leaveRequestId);
  const showsNote = !isCorrection || v.correctionReason === 'Other';
  const requiresNote = showsNote && !leave;
  const noteLabel = leave ? translate("ملاحظات", "Notes", "备注") :
    isCorrection ? translate("الوصف", "Description", "说明") : translate("السبب", "Reason", "原因");
  const periods = options.availablePeriods ?? [];
  const first = periods.find(p => p.id === v.periodId);
  const secondVisible = shiftChange && first && duration(first) < 480;

  // loadCorrectionTimes(): the day's periods with what was recorded, so staff tick what to fix.
  React.useEffect(() => {
    setProposed({});
    if (!isCorrection || !v.date) { setCorrection({loading: false, periods: [], limit: false, error: ''}); return; }
    let live = true;
    setCorrection({loading: true, periods: [], limit: false, error: ''});
    api('punches?date=' + encodeURIComponent(v.date) + (applicant.staffId ? '&staffId=' + encodeURIComponent(applicant.staffId) : '')).then(data => {
      if (!live) return;
      if (!data.ok) throw Error();
      const list = data.periods?.length ? data.periods : [data];
      const auto = {};
      if (kind === 'Missed punch') {
        const missing = list.flatMap((p, i) => [['In', p.arrival, false], ['Out', p.departure, p.inProgress]].filter(([, e, busyShift]) => !e && !busyShift).map(([k]) => k + i));
        if (missing.length === 1 && !data.correctionLimitReached) auto[missing[0]] = {on: true, value: ''};
      }
      setProposed(auto);
      setCorrection({loading: false, periods: list, limit: Boolean(data.correctionLimitReached), error: ''});
    }).catch(() => live && setCorrection({loading: false, periods: [], limit: false, error: translate("تعذّر تحميل بصمات اليوم.", "Could not load punches for this day.", "无法加载当天的打卡记录。")}));
    return () => { live = false; };
  }, [isCorrection, v.date, applicant.staffId]); // eslint-disable-line react-hooks/exhaustive-deps

  const chooseMode = async mode => {
    const version = ++applicantVersion.current;
    setApplicant({mode, branches: [], branch: '', staffId: '', options: null, pending: Boolean(mode)});
    setV(blank); setStatus({text: '', field: null});
    if (!mode) return;
    const result = await api('request-applicants').catch(() => ({ok: false}));
    if (version !== applicantVersion.current) return;
    if (!result.ok) { setStatus({text: translate("تعذّر تحميل الفروع.", "Could not load branches.", "无法加载分支。")}); return; }
    if (!result.branches?.length) { setStatus({text: translate("لا توجد فروع متاحة.", "No branches available.", "没有可用的分支。")}); return; }
    setApplicant(a => ({...a, branches: result.branches, branch: result.branches.length === 1 ? result.branches[0].id : ''}));
  };
  const chooseStaff = async staffId => {
    const version = ++applicantVersion.current;
    setApplicant(a => ({...a, staffId: '', options: null, pending: true}));
    setV(blank);
    if (!staffId) return;
    const result = await api('request-applicants?staffId=' + encodeURIComponent(staffId)).catch(() => ({ok: false}));
    if (version !== applicantVersion.current) return;
    if (!result.ok) { setStatus({text: translate("تعذّر تحميل إعدادات الموظف. أعد اختياره.", "Could not load employee settings. Select the employee again.", "无法加载员工设置，请重新选择。")}); return; }
    setApplicant(a => ({...a, staffId, options: result, pending: false}));
  };

  const attach = async () => {
    const picked = await DocumentPicker.getDocumentAsync({type: ['image/svg+xml', 'image/png', 'image/jpeg', 'application/pdf', 'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/gif'], copyToCacheDirectory: true});
    if (picked.canceled || !picked.assets?.[0]) return;
    set({attachment: picked.assets[0]});
  };

  const submit = async () => {
    if (applicant.pending || busy || (delegated && !applicant.staffId)) return;
    const checks = [
      ['punchSiteId', siteChange && !siteOptions.some(site => site.value === v.punchSiteId)],
      ['type', !type], ['periodId', shiftChange && !v.periodId], ['loanAmount', loan && !(Number(v.loanAmount) > 0)],
      ['leaveRequestId', cancellation && !v.leaveRequestId], ['excuseType', excuse && !v.excuseType],
      ['excuseTime', excuse && false], ['date', !v.date || (isCorrection && v.date > session.today)],
      ['end', (leave || shiftChange) && (!v.end || v.end < v.date)], ['reason', excuse && !v.reason],
      ['correctionReason', isCorrection && !v.correctionReason], ['note', requiresNote && !v.note.trim()],
    ];
    const bad = checks.find(([, wrong]) => wrong);
    if (bad) { setStatus({text: translate("تحقّق من ", "Check ", "请检查") + (bad[0] === 'punchSiteId' ? siteLabel : bad[0] === 'note' ? noteLabel : fieldNames[bad[0]]) + translate(" وأدخل قيمة صحيحة.", " and enter a valid value.", "并输入有效值。"), field: bad[0]}); return; }
    const values = {type, date: v.date};
    if (leave || shiftChange) values.end = v.end;
    if (showsNote) values.note = v.note.trim();
    if (siteChange) values.punchSiteId = v.punchSiteId;
    if (shiftChange) { values.periodId = v.periodId; if (secondVisible && v.secondPeriodId) values.secondPeriodId = v.secondPeriodId; }
    if (cancellation) values.leaveRequestId = v.leaveRequestId;
    if (excuse) Object.assign(values, {excuseType: v.excuseType, reason: v.reason, excuseTime: v.excuseTime || undefined});
    if (loan) Object.assign(values, {loanAmount: v.loanAmount, repaymentInstallments: v.repaymentInstallments});
    if (isCorrection) {
      values.correctionReason = v.correctionReason;
      const edits = correction.periods.flatMap((period, i) => {
        const pin = proposed['In' + i]?.on ? proposed['In' + i].value : '', pout = proposed['Out' + i]?.on ? proposed['Out' + i].value : '';
        return pin || pout ? [{periodId: period.id, shiftStart: period.start, shiftEnd: period.end, proposedIn: pin || undefined, proposedOut: pout || undefined}] : [];
      });
      const ticked = Object.values(proposed).some(p => p.on && !p.value);
      if (ticked) { setStatus({text: translate("تحقّق من ", "Check ", "请检查") + fieldNames.proposed + translate(" وأدخل قيمة صحيحة.", " and enter a valid value.", "并输入有效值。"), field: 'proposed'}); return; }
      if (!edits.length) { setStatus({text: errors['Choose at least one valid proposed time.']}); return; }
      if (edits[0].periodId) values.periodCorrections = edits; else Object.assign(values, {proposedIn: edits[0].proposedIn, proposedOut: edits[0].proposedOut});
    }
    if (delegated) values.onBehalfOf = applicant.staffId;
    setBusy(true);
    try {
      const file = v.attachment;
      if (file && (excuse || isCorrection || type === 'Sick leave')) {
        if (file.size > 2 * 1024 * 1024) { setStatus({text: translate("حجم المرفق يتجاوز 2 ميجابايت.", "The attachment exceeds 2 MB.", "附件超过 2 MB。")}); return; }
        const blob = await (await fetch(file.uri)).blob();
        const data = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = reject; reader.readAsDataURL(blob); });
        values.attachment = {name: file.name, data};
      }
      const result = await api('requests', values);
      if (result.ok) { onSent(); return; }
      setStatus({text: errors[result.error] ?? (language === 'ar' ? result.error : null) ?? translate("تعذّر إرسال الطلب.", "Could not submit the request.", "无法提交申请。")});
    } catch { setStatus({text: translate("تعذّر إرسال الطلب.", "Could not submit the request.", "无法提交申请。")}); } finally { setBusy(false); }
  };

  const typeOptions = types.map(value => ({value, label: requestLabel(value, language)}));
  const periodOptions = periods.map(p => ({value: p.id, label: p.name + (p.start && p.end ? ' · ' + p.start + ' — ' + p.end : '')}));
  const secondOptions = periods.map(p => ({value: p.id, label: p.name + ' · ' + p.start + ' — ' + p.end, disabled: !first || p.id === first.id || overlaps(first, p)}));
  const summary = leave && type && (options.leaveTypes ?? []).includes(type) && v.date && v.end && v.end >= v.date ?
    {total: Math.round((Date.parse(v.end) - Date.parse(v.date)) / 86400000) + 1, back: dateText(new Date(Date.parse(v.end) + 86400000).toISOString().slice(0, 10))} : null;
  const preview = loan ? (Number(v.loanAmount) > 0 ? (() => { const amount = Number(v.loanAmount), count = Number(v.repaymentInstallments) || 1, per = Math.round(amount / count * 100) / 100, last = Math.round((amount - per * (count - 1)) * 100) / 100;
    return translate("تقدير السداد: ", "Estimated repayment: ", "预计还款：") + count + ' × ' + per.toFixed(2) + ' SAR' + (last !== per ? translate(" (الأخيرة ", " (last installment ", "（最后一期：") + last.toFixed(2) + ')' : '') + translate("، بدءًا من أقرب راتب مؤهل بعد الموافقة.", ", starting with the first eligible payroll after approval.", "，从批准后的首个符合条件的工资周期开始。"); })() : translate("أدخل المبلغ لمعاينة الأقساط.", "Enter an amount to preview installments.", "输入金额以预览分期。")) :
    cancellation ? (chosenLeave && v.date ? translate("المستخدم حتى العودة: ", "Used through return: ", "返岗前已使用：") + Math.max(0, Math.ceil((Date.parse(v.date) - Date.parse(chosenLeave.date)) / 86400000)) + translate(" يوم · المتوقع إعادته: ", " days · Expected to be restored: ", " 天 · 预计返还：") +
      Math.max(0, Math.floor((Date.parse(chosenLeave.end ?? chosenLeave.date) - Math.max(Date.parse(v.date), Date.parse(chosenLeave.date))) / 86400000) + 1) + translate(" يوم. يتأكد بعد الموافقة.", " days. Confirmed after approval.", " 天，批准后确认。") : translate("اختر الإجازة وتاريخ العودة.", "Choose the leave and return date.", "请选择休假和返岗日期。")) :
    shiftChange ? ([first, periods.find(p => p.id === v.secondPeriodId)].filter(Boolean).map(p => p.name).join(' + ') || translate("اختر الفترة", "Choose a shift", "请选择班次")) + ' · ' + dateText(v.date) + ' → ' + dateText(v.end) + translate(" (شامل التاريخين، بعد جميع الموافقات)", " (both dates included, after all approvals)", "（包含起止日期，审批通过后生效）") :
    type === 'Annual leave from future balance' ? translate("بعد الموافقة، تُخصم أيام الإجازة من الرصيد السنوي. إذا أصبح الرصيد المستحق سالبًا، يغطيه الاستحقاق اليومي تدريجيًا.", "After approval, leave is deducted from the annual balance. Daily accrual gradually covers any negative balance.", "批准后将从年假余额中扣除。负余额将通过每日累积逐步抵扣。") : null;
  const branchStaff = applicant.branches.find(b => b.id === applicant.branch)?.staff ?? [];
  const invalid = name => status.field === name;
  const message = status.text ? <Text accessibilityLiveRegion="polite" style={t(14, 400, mode === 'light' ? badge.red[1] : '#ffaaa3', {lineHeight: 21})}>{status.text}</Text> : null;

  return <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent>
    <ScrollView style={{flex: 1, backgroundColor: c.panel}} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{paddingHorizontal: 18, paddingTop: Math.max(18, insets.top), paddingBottom: Math.max(18, insets.bottom)}}>
      <View style={[st.header, row]}>
        <Button label={language === "ar" ? "›" : "‹"} accessibilityLabel={translate("رجوع", "Back", "返回")} onPress={onClose} style={{width: 44, paddingHorizontal: 0, borderRadius: 8}} textStyle={{fontFamily: 'Tajawal_700Bold', fontSize: 25, lineHeight: 25, color: c.text}}/>
        <View style={{flex: 1}}/>
        <Text accessibilityRole="header" style={t(19, 700, c.text, {lineHeight: 28})}>{kind === 'all' ? translate("طلب جديد", "New request", "新建申请") : requestLabel(kind, language)}</Text>
      </View>
      <View style={{gap: 14}}>
        {dirty ? <Text style={[t(13.6, 400, mode === 'light' ? badge.amber[1] : '#f6cc83', {lineHeight: 20}), {marginVertical: -6}]}>{translate("تغييرات غير محفوظة", "Unsaved changes", "有未保存的更改")}</Text> : null}
        {kind === 'all' && session.canSubmitForStaff ? <View style={{gap: 14}}>
          <Field label={translate("الموظف", "Employee", "员工")}><Select label={translate("الموظف", "Employee", "员工")} value={applicant.mode} onChange={chooseMode} options={[{value: '', label: translate("أنا", "Me", "本人")}, {value: 'other', label: translate("موظف آخر", "Another employee", "其他员工")}]}/></Field>
          {applicant.mode && applicant.branches.length ? <Field label={translate("الفرع", "Branch", "分支")}><Select label={translate("الفرع", "Branch", "分支")} value={applicant.branch} placeholder={applicant.branches.length > 1 ? translate("اختر الفرع", "Choose a branch", "选择分支") : undefined}
            onChange={branch => { ++applicantVersion.current; setV(blank); setStatus({text: '', field: null}); setApplicant(a => ({...a, branch, staffId: '', options: null, pending: true})); }} options={applicant.branches.map(b => ({value: b.id, label: b.name}))}/></Field> : null}
          {applicant.mode && applicant.branch ? <Field label={translate("الموظف", "Employee", "员工")}><Select label={translate("الموظف", "Employee", "员工")} value={applicant.staffId} placeholder={translate("اختر الموظف", "Choose an employee", "选择员工")} onChange={chooseStaff}
            options={branchStaff.map(s => ({value: s.id, label: s.nameAr || s.name || s.nameEn}))}/></Field> : null}
        </View> : null}
        <Field label={kind === 'leave' ? translate("نوع الإجازة", "Leave type", "休假类型") : translate("نوع الطلب", "Request type", "申请类型")} hidden={kind !== 'all' && kind !== 'leave'}>
          {status.field === 'type' && message}
          <Select label={translate("نوع الطلب", "Request type", "申请类型")} value={type} placeholder={translate("اختر النوع", "Choose a type", "选择类型")} options={typeOptions} disabled={applicant.pending} invalid={invalid('type')}
            onChange={next => set({type: next, end: '', periodId: '', secondPeriodId: '', punchSiteId: '', leaveRequestId: ''})}/>
        </Field>
        {siteChange && <Field label={siteLabel}><Select label={siteLabel} value={v.punchSiteId} options={siteOptions} invalid={invalid('punchSiteId')}
          placeholder={translate('اختر الموقع', 'Choose a location', '选择地点')} onChange={punchSiteId => set({punchSiteId})}/></Field>}
        <Field label={translate("مبلغ السلفة (ر.س)", "Advance amount (SAR)", "预支金额（沙特里亚尔）")} hidden={!loan}><NumberInput value={v.loanAmount} onChangeText={loanAmount => set({loanAmount})} invalid={invalid('loanAmount')}/></Field>
        <Field label={translate("طريقة السداد", "Repayment method", "还款方式")} hidden={!loan}><Select value={v.repaymentInstallments} onChange={repaymentInstallments => set({repaymentInstallments})}
          options={[['1', translate("كامل المبلغ", "Full amount", "全额")], ['2', translate("دفعتين", "Two installments", "两期")], ['3', translate("3 دفعات", "Three installments", "三期")], ['4', translate("4 دفعات", "Four installments", "四期")]].map(([value, label]) => ({value, label}))}/></Field>
        <Field label={translate("الفترة المطلوبة", "Requested shift", "申请班次")} hidden={!shiftChange}><Select label={translate("الفترة المطلوبة", "Requested shift", "申请班次")} value={v.periodId} placeholder={translate("اختر الفترة", "Choose a shift", "请选择班次")} options={periodOptions}
          invalid={invalid('periodId')} onChange={periodId => set({periodId, secondPeriodId: ''})}/></Field>
        <Field label={translate("الفترة الثانية", "Second shift", "第二班次")} hidden={!secondVisible}><Select label={translate("الفترة الثانية", "Second shift", "第二班次")} value={v.secondPeriodId} placeholder={translate("اختر الفترة", "Choose a shift", "请选择班次")} options={secondOptions}
          onChange={secondPeriodId => set({secondPeriodId})}/></Field>
        <Field label={translate("الإجازة المراد إلغاؤها", "Leave to cancel", "要取消的休假")} hidden={!cancellation}><Select value={v.leaveRequestId} placeholder={translate("اختر الإجازة", "Choose leave", "选择休假")} invalid={invalid('leaveRequestId')}
          options={cancellable.map(item => ({value: item.id, label: requestLabel(item.type, language) + ' · ' + item.date + ' — ' + (item.end ?? item.date)}))}
          onChange={leaveRequestId => { const l = cancellable.find(item => item.id === leaveRequestId); set({leaveRequestId, date: v.date && (v.date < session.today || v.date > (l?.end ?? l?.date ?? '')) ? '' : v.date}); }}/></Field>
        {noCancellable ? <Text style={t(16, 400, c.muted)}>{translate("لا توجد لديك إجازة معتمدة متاحة للإلغاء.", "You have no approved leave available to cancel.", "没有可取消的已批准休假。")}</Text> : null}
        <Field label={translate("النوع", "Type", "类型")} hidden={!excuse}><Select value={v.excuseType} placeholder={translate("اختر نوع الاستئذان", "Choose a permission type", "选择请假类型")} invalid={invalid('excuseType')} onChange={excuseType => set({excuseType})}
          options={(session.excuseTypes ?? []).map(value => ({value, label: optionLabels[value] ?? value}))}/></Field>
        <Field label={translate("وقت الاستئذان", "Permission time", "请假时间")} hidden={!excuse}><TimeField label={translate("وقت الاستئذان", "Permission time", "请假时间")} value={v.excuseTime} onChange={excuseTime => set({excuseTime})}/></Field>
        <View style={shiftChange ? {...row, gap: 12} : {gap: 14}}>
          <Field style={shiftChange && {flex: 1}} label={shiftChange ? translate("من", "From", "开始") : cancellation ? translate("تاريخ العودة للدوام", "Return-to-work date", "返岗日期") : leave ? translate("بدء", "Start", "开始") : translate("التاريخ", "Date", "日期")}>
            {status.field === 'date' && message}
            <DateField label={translate("التاريخ", "Date", "日期")} value={v.date} disabled={noCancellable} invalid={invalid('date')}
            max={isCorrection ? session.today : cancellation ? (chosenLeave?.end ?? chosenLeave?.date) : undefined} min={cancellation || siteChange ? session.today : undefined}
              onChange={date => set({date, end: v.end && v.end < date ? '' : v.end})}/>
          </Field>
          <Field style={shiftChange && {flex: 1}} label={shiftChange ? translate("إلى", "To", "结束") : translate("انتهاء", "End", "结束")} hidden={!(leave || shiftChange)}>
            <DateField label={translate("انتهاء", "End", "结束")} value={v.end} min={v.date || session.today} invalid={invalid('end')} onChange={end => set({end})}/>
          </Field>
        </View>
        {isCorrection && v.date ? <View style={{gap: 10}}>
          <Text style={[t(16, 400, c.text, {lineHeight: 22}), {marginBottom: 8, paddingHorizontal: 2}]}>{translate("وقت التصحيح المقترح", "Proposed correction time", "建议更正时间")}</Text>
          {correction.loading || correction.error || correction.limit ? <Text style={t(16, 400)}>{correction.loading ? translate("جاري تحميل البصمات…", "Loading punches…", "正在加载打卡记录…") : correction.error ||
            translate("وصلت إلى الحد الشهري لطلبات تصحيح البصمة المعتمدة.", "You have reached the monthly limit for approved punch corrections.", "已达到每月打卡更正批准上限。")}</Text> : null}
          {status.field === 'proposed' && message}
          {correction.periods.map((period, i) => <View key={i} style={[st.period, !period.id && {borderWidth: 0, padding: 0, paddingTop: 0, marginTop: 0}]}>
            {period.id ? <View style={st.legend}><Text style={t(16, 400, c.text, {lineHeight: 22})}>{period.name + ' · ' + clock(period.start, undefined, language) + ' – ' + clock(period.end, undefined, language)}</Text></View> : null}
            {[['In', period.arrival, translate("وقت الحضور المسجل", "Recorded clock-in", "已记录的上班打卡时间"), translate("وقت الحضور المقترح", "Proposed clock-in time", "建议上班打卡时间"), false], ['Out', period.departure, translate("وقت الانصراف المسجل", "Recorded clock-out", "已记录的下班打卡时间"), translate("وقت الانصراف المقترح", "Proposed clock-out time", "建议下班打卡时间"), period.inProgress]].map(([k, entry, label, prompt, inProgress]) => {
              const key = k + i, state = proposed[key] ?? {on: false, value: ''};
              return <View key={k} style={st.option}>
                <View style={[st.optionTop, row]}>
                  <View style={[st.optionLabel, row]}>
                    <Checkbox checked={state.on} onChange={on => { setProposed(p => ({...p, [key]: {...state, on}})); setDirty(true); }}/>
                    <Text style={[t(14, 650, c.text, {lineHeight: 21}), {flexShrink: 1}]}>{label}</Text>
                  </View>
                  <Text style={t(16, 700, c.text, {lineHeight: 24, textAlign: language === 'ar' ? 'left' : 'right'})}>{entry ? clock(Date.parse(entry.time), undefined, language) : inProgress ? translate("لم ينتهِ الدوام بعد", "Shift has not ended", "班次尚未结束") : translate("لا توجد بصمة مسجلة", "No punch recorded", "暂无打卡记录")}</Text>
                </View>
                {state.on ? <View style={{marginLeft: language === 'ar' ? 63 : 0, marginRight: language === 'ar' ? 0 : 63}}><TimeField label={prompt} value={state.value}
                  onChange={value => setProposed(p => ({...p, [key]: {on: true, value}}))}/></View> : null}
              </View>;
            })}
          </View>)}
        </View> : null}
        {summary ? <View style={[st.summary, row]}><Text style={t(14, 400, c.muted)}>{translate("إجمالي الأيام: ", "Total days: ", "总天数：") + summary.total}</Text><Text style={t(14, 400, c.muted)}>{translate("العودة للدوام بتاريخ ", "Return to work on ", "返岗日期：") + summary.back}</Text></View> : null}
        <Field label={translate("فئة السبب", "Reason category", "原因类别")} hidden={!excuse}><Select value={v.reason} placeholder={translate("اختر فئة السبب", "Choose a reason category", "选择原因类别")} invalid={invalid('reason')} onChange={reason => set({reason})}
          options={(session.excuseReasons ?? []).map(value => ({value, label: optionLabels[value] ?? value}))}/></Field>
        <Field label={translate("السبب", "Reason", "原因")} hidden={!isCorrection}>
          {status.field === 'correctionReason' && message}
          <Select label={translate("السبب", "Reason", "原因")} value={v.correctionReason} placeholder={translate("اختر السبب", "Choose a reason", "选择原因")} invalid={invalid('correctionReason')} onChange={correctionReason => set({correctionReason})}
            options={(session.correctionReasons ?? []).map(value => ({value, label: optionLabels[value] ?? value}))}/>
        </Field>
        <Field label={noteLabel} hidden={!showsNote}>
          {status.field === 'note' && message}
          <TextArea value={v.note} onChangeText={note => set({note})} placeholder={leave ? translate("اختياري", "Optional", "选填") : translate("اكتب الوصف…", "Enter a description…", "输入说明…")} invalid={invalid('note')}/>
        </Field>
        {excuse || isCorrection || type === 'Sick leave' ? <Pressable accessibilityRole="button" onPress={attach} style={st.upload}>
          <Text style={t(14, 650)}>{v.attachment ? v.attachment.name : translate("اضغط لإرفاق ملف", "Tap to attach a file", "点击添加附件")}</Text>
          <Text style={[t(11.67, 650, c.text, {lineHeight: 17}), {marginTop: 4}]}>SVG, PNG, JPG, PDF, DOC, DOCX, GIF · 2 MB</Text>
        </Pressable> : null}
        {preview ? <View style={st.preview}><Text style={t(16, 400, c.text, {lineHeight: 24})}>{preview}</Text></View> : null}
        <Button tone="teal" label={busy ? '…' : translate("إرسال", "Submit", "提交")} onPress={submit} disabled={applicant.pending || noCancellable || busy} style={{borderRadius: 8}}/>
        {status.text && !['type', 'date', 'proposed', 'correctionReason', 'note'].includes(status.field) ? message : null}
      </View>
    </ScrollView>
  </Modal>;
}

const useStyles = createThemedStyles((c, mode) => ({
  header: {flexDirection: 'row-reverse', alignItems: 'center', gap: 12, marginBottom: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: c.line},
  period: {borderWidth: 1, borderColor: c.line, borderRadius: 12, padding: 10, paddingTop: 20, gap: 8, marginTop: 11},
  legend: {position: 'absolute', top: -12, right: 10, paddingHorizontal: 6, backgroundColor: c.panel},
  option: {borderWidth: 1, borderColor: c.line, borderRadius: 10, padding: 10, gap: 8},
  optionTop: {flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 8},
  optionLabel: {flexDirection: 'row-reverse', alignItems: 'center', gap: 8, flexShrink: 1},
  summary: {flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 16, rowGap: 4},
  upload: {padding: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: c.line, borderRadius: 10},
  preview: {padding: 12, marginVertical: -2, backgroundColor: mode === 'light' ? c.subtle : '#233f47', borderRadius: 12},
}));
