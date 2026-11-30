import React from 'react';
import {Modal, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import {c, t} from './theme';
import {Button} from './cards';
import {Checkbox, DateField, Field, NumberInput, Select, TextArea, TimeField} from './fields';
import {clock, dateText} from './format';
import {requestLabel} from './labels';

const optionLabels = {
  'Late arrival': 'تأخر عن بداية الدوام', 'Early departure': 'انصراف مبكر', 'During work': 'خلال الدوام',
  Personal: 'شخصي', Medical: 'طبي', Other: 'أخرى',
  'Forgot to punch': 'نسيان البصمة', 'Mobile app issue': 'مشكلة في تطبيق الجوال', 'Internet issue': 'مشكلة في الإنترنت', 'Off-site visit': 'زيارة موقع خارجي',
};
const errors = {
  'Choose at least one valid proposed time.': 'اختر وقتًا مقترحًا صحيحًا واحدًا على الأقل.',
  'You have reached the monthly limit for approved punch corrections.': 'وصلت إلى الحد الشهري لطلبات تصحيح البصمة المعتمدة.',
};
const fieldNames = {date: 'تاريخ الطلب', end: 'تاريخ الانتهاء', correctionReason: 'سبب تصحيح البصمة', note: 'وصف الطلب', type: 'نوع الطلب',
  periodId: 'الفترة المطلوبة', leaveRequestId: 'الإجازة المطلوب إلغاؤها', excuseType: 'نوع الاستئذان', reason: 'السبب', loanAmount: 'مبلغ السلفة',
  repaymentInstallments: 'طريقة السداد', excuseTime: 'وقت الاستئذان', proposed: 'وقت الحضور المقترح'};
const minutesOf = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const duration = p => p.duration ?? ((minutesOf(p.end) - minutesOf(p.start) + 1440) % 1440 || 1440);
const overlaps = (a, b) => {
  const span = p => { const s = minutesOf(p.start); return [s, s + duration(p)]; };
  const [a1, a2] = span(a), [b1, b2] = span(b);
  return [0, 1440, -1440].some(shift => a1 < b2 + shift && b1 + shift < a2);
};

// The website's openRequest() form (طلب جديد), field for field.
export default function RequestForm({kind, date, session, api, onClose, onSent}) {
  const insets = useSafeAreaInsets();
  const [applicant, setApplicant] = React.useState({mode: '', branches: [], branch: '', staffId: '', options: null, pending: false});
  const options = applicant.options ?? session;
  const allTypes = [...(options.leaveTypes ?? []), ...(options.attendanceTypes ?? [])];
  const types = kind === 'all' ? allTypes : kind === 'leave' ? (options.leaveTypes ?? []) : [kind].filter(type => allTypes.includes(type));
  const blank = {type: kind === 'all' || kind === 'leave' ? '' : kind, date: date ?? (kind === 'Missed punch' || kind === 'Leave cancellation' ? '' : session.today), end: '', note: '',
    excuseType: '', reason: '', excuseTime: '', correctionReason: '', periodId: '', secondPeriodId: '', leaveRequestId: '', loanAmount: '', repaymentInstallments: '1', attachment: null};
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
  const cancellable = options.cancellableLeaves ?? [];
  const noCancellable = cancellation && !cancellable.length;
  const chosenLeave = cancellable.find(item => item.id === v.leaveRequestId);
  const needsNote = !shiftChange && (!isCorrection || v.correctionReason === 'Other');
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
    }).catch(() => live && setCorrection({loading: false, periods: [], limit: false, error: 'تعذّر تحميل بصمات اليوم.'}));
    return () => { live = false; };
  }, [isCorrection, v.date, applicant.staffId]); // eslint-disable-line react-hooks/exhaustive-deps

  const chooseMode = async mode => {
    setApplicant({mode, branches: [], branch: '', staffId: '', options: null, pending: Boolean(mode)});
    setV(blank); setStatus({text: '', field: null});
    if (!mode) return;
    const result = await api('request-applicants').catch(() => ({ok: false}));
    if (!result.ok) { setStatus({text: 'تعذّر تحميل الفروع.'}); return; }
    if (!result.branches?.length) { setStatus({text: 'لا توجد فروع متاحة.'}); return; }
    setApplicant(a => ({...a, branches: result.branches, branch: result.branches.length === 1 ? result.branches[0].id : ''}));
  };
  const chooseStaff = async staffId => {
    setApplicant(a => ({...a, staffId: '', options: null, pending: true}));
    setV(blank);
    if (!staffId) return;
    const result = await api('request-applicants?staffId=' + encodeURIComponent(staffId)).catch(() => ({ok: false}));
    if (!result.ok) { setStatus({text: 'تعذّر تحميل إعدادات الموظف. أعد اختياره.'}); return; }
    setApplicant(a => ({...a, staffId, options: result, pending: false}));
  };

  const attach = async () => {
    const picked = await DocumentPicker.getDocumentAsync({type: ['image/svg+xml', 'image/png', 'image/jpeg', 'application/pdf', 'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/gif'], copyToCacheDirectory: true});
    if (picked.canceled || !picked.assets?.[0]) return;
    set({attachment: picked.assets[0]});
  };

  const submit = async () => {
    if (applicant.pending || busy) return;
    const checks = [
      ['type', !type], ['periodId', shiftChange && !v.periodId], ['loanAmount', loan && !(Number(v.loanAmount) > 0)],
      ['leaveRequestId', cancellation && !v.leaveRequestId], ['excuseType', excuse && !v.excuseType],
      ['excuseTime', excuse && false], ['date', !v.date || (isCorrection && v.date > session.today)],
      ['end', (leave || shiftChange) && (!v.end || v.end < v.date)], ['reason', excuse && !v.reason],
      ['correctionReason', isCorrection && !v.correctionReason], ['note', needsNote && !v.note.trim()],
    ];
    const bad = checks.find(([, wrong]) => wrong);
    if (bad) { setStatus({text: 'تحقّق من ' + fieldNames[bad[0]] + ' وأدخل قيمة صحيحة.', field: bad[0]}); return; }
    const values = {type, date: v.date};
    if (leave || shiftChange) values.end = v.end;
    if (needsNote) values.note = v.note;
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
      if (ticked) { setStatus({text: 'تحقّق من ' + fieldNames.proposed + ' وأدخل قيمة صحيحة.', field: 'proposed'}); return; }
      if (!edits.length) { setStatus({text: errors['Choose at least one valid proposed time.']}); return; }
      if (edits[0].periodId) values.periodCorrections = edits; else Object.assign(values, {proposedIn: edits[0].proposedIn, proposedOut: edits[0].proposedOut});
    }
    if (applicant.staffId) values.onBehalfOf = applicant.staffId;
    setBusy(true);
    try {
      const file = v.attachment;
      if (file && (excuse || isCorrection || type === 'Sick leave')) {
        if (file.size > 2 * 1024 * 1024) { setStatus({text: 'حجم المرفق يتجاوز 2 ميجابايت.'}); return; }
        const blob = await (await fetch(file.uri)).blob();
        const data = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = reject; reader.readAsDataURL(blob); });
        values.attachment = {name: file.name, data};
      }
      const result = await api('requests', values);
      if (result.ok) { onSent(); return; }
      setStatus({text: errors[result.error] ?? result.error ?? 'تعذّر إرسال الطلب.'});
    } catch { setStatus({text: 'تعذّر إرسال الطلب.'}); } finally { setBusy(false); }
  };

  const typeOptions = types.map(value => ({value, label: requestLabel(value)}));
  const periodOptions = periods.map(p => ({value: p.id, label: p.name + (p.start && p.end ? ' · ' + p.start + ' — ' + p.end : '')}));
  const secondOptions = periods.map(p => ({value: p.id, label: p.name + ' · ' + p.start + ' — ' + p.end, disabled: !first || p.id === first.id || overlaps(first, p)}));
  const summary = leave && type && (options.leaveTypes ?? []).includes(type) && v.date && v.end && v.end >= v.date ?
    {total: Math.round((Date.parse(v.end) - Date.parse(v.date)) / 86400000) + 1, back: dateText(new Date(Date.parse(v.end) + 86400000).toISOString().slice(0, 10))} : null;
  const preview = loan ? (Number(v.loanAmount) > 0 ? (() => { const amount = Number(v.loanAmount), count = Number(v.repaymentInstallments) || 1, per = Math.round(amount / count * 100) / 100, last = Math.round((amount - per * (count - 1)) * 100) / 100;
    return 'تقدير السداد: ' + count + ' × ' + per.toFixed(2) + ' SAR' + (last !== per ? ' (الأخيرة ' + last.toFixed(2) + ')' : '') + '، بدءًا من أقرب راتب مؤهل بعد الموافقة.'; })() : 'أدخل المبلغ لمعاينة الأقساط.') :
    cancellation ? (chosenLeave && v.date ? 'المستخدم حتى العودة: ' + Math.max(0, Math.ceil((Date.parse(v.date) - Date.parse(chosenLeave.date)) / 86400000)) + ' يوم · المتوقع إعادته: ' +
      Math.max(0, Math.floor((Date.parse(chosenLeave.end ?? chosenLeave.date) - Math.max(Date.parse(v.date), Date.parse(chosenLeave.date))) / 86400000) + 1) + ' يوم. يتأكد بعد الموافقة.' : 'اختر الإجازة وتاريخ العودة.') :
    shiftChange ? ([first, periods.find(p => p.id === v.secondPeriodId)].filter(Boolean).map(p => p.name).join(' + ') || 'اختر الفترة') + ' · ' + dateText(v.date) + ' → ' + dateText(v.end) + ' (شامل التاريخين، بعد جميع الموافقات)' :
    type === 'Annual leave from future balance' ? 'بعد الموافقة، تُخصم أيام الإجازة من الرصيد السنوي. إذا أصبح الرصيد المستحق سالبًا، يغطيه الاستحقاق اليومي تدريجيًا.' : null;
  const branchStaff = applicant.branches.find(b => b.id === applicant.branch)?.staff ?? [];
  const invalid = name => status.field === name;
  const message = status.text ? <Text accessibilityLiveRegion="polite" style={t(14, 400, '#ffaaa3', {lineHeight: 21})}>{status.text}</Text> : null;

  return <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent>
    <ScrollView style={{flex: 1, backgroundColor: c.panel}} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{paddingHorizontal: 18, paddingTop: Math.max(18, insets.top), paddingBottom: Math.max(18, insets.bottom)}}>
      <View style={st.header}>
        <Button label="‹" accessibilityLabel="رجوع" onPress={onClose} style={{width: 44, paddingHorizontal: 0, borderRadius: 8}} textStyle={{fontFamily: 'Tajawal_700Bold', fontSize: 25, lineHeight: 25, color: c.text}}/>
        <View style={{flex: 1}}/>
        <Text accessibilityRole="header" style={t(19, 700, c.text, {lineHeight: 28})}>{kind === 'all' ? 'طلب جديد' : requestLabel(kind)}</Text>
      </View>
      <View style={{gap: 14}}>
        {dirty ? <Text style={[t(13.6, 400, '#f6cc83', {lineHeight: 20}), {marginVertical: -6}]}>تغييرات غير محفوظة</Text> : null}
        {kind === 'all' && session.canSubmitForStaff ? <View style={{gap: 14}}>
          <Field label="الموظف"><Select label="الموظف" value={applicant.mode} onChange={chooseMode} options={[{value: '', label: 'أنا'}, {value: 'other', label: 'موظف آخر'}]}/></Field>
          {applicant.mode && applicant.branches.length ? <Field label="الفرع"><Select label="الفرع" value={applicant.branch} placeholder={applicant.branches.length > 1 ? 'اختر الفرع' : undefined}
            onChange={branch => { setApplicant(a => ({...a, branch, staffId: '', options: null, pending: true})); }} options={applicant.branches.map(b => ({value: b.id, label: b.name}))}/></Field> : null}
          {applicant.mode && applicant.branch ? <Field label="الموظف"><Select label="الموظف" value={applicant.staffId} placeholder="اختر الموظف" onChange={chooseStaff}
            options={branchStaff.map(s => ({value: s.id, label: s.nameAr || s.name || s.nameEn}))}/></Field> : null}
        </View> : null}
        <Field label={kind === 'leave' ? 'نوع الإجازة' : 'نوع الطلب'} hidden={kind !== 'all' && kind !== 'leave'}>
          {status.field === 'type' && message}
          <Select label="نوع الطلب" value={type} placeholder="اختر النوع" options={typeOptions} disabled={applicant.pending} invalid={invalid('type')}
            onChange={next => set({type: next, end: '', periodId: '', secondPeriodId: '', leaveRequestId: ''})}/>
        </Field>
        <Field label="مبلغ السلفة (ر.س)" hidden={!loan}><NumberInput value={v.loanAmount} onChangeText={loanAmount => set({loanAmount})} invalid={invalid('loanAmount')}/></Field>
        <Field label="طريقة السداد" hidden={!loan}><Select value={v.repaymentInstallments} onChange={repaymentInstallments => set({repaymentInstallments})}
          options={[['1', 'كامل المبلغ'], ['2', 'دفعتين'], ['3', '3 دفعات'], ['4', '4 دفعات']].map(([value, label]) => ({value, label}))}/></Field>
        <Field label="الفترة المطلوبة" hidden={!shiftChange}><Select label="الفترة المطلوبة" value={v.periodId} placeholder="اختر الفترة" options={periodOptions}
          invalid={invalid('periodId')} onChange={periodId => set({periodId, secondPeriodId: ''})}/></Field>
        <Field label="الفترة الثانية" hidden={!secondVisible}><Select label="الفترة الثانية" value={v.secondPeriodId} placeholder="اختر الفترة" options={secondOptions}
          onChange={secondPeriodId => set({secondPeriodId})}/></Field>
        <Field label="الإجازة المراد إلغاؤها" hidden={!cancellation}><Select value={v.leaveRequestId} placeholder="اختر الإجازة" invalid={invalid('leaveRequestId')}
          options={cancellable.map(item => ({value: item.id, label: requestLabel(item.type) + ' · ' + item.date + ' — ' + (item.end ?? item.date)}))}
          onChange={leaveRequestId => { const l = cancellable.find(item => item.id === leaveRequestId); set({leaveRequestId, date: v.date && (v.date < session.today || v.date > (l?.end ?? l?.date ?? '')) ? '' : v.date}); }}/></Field>
        {noCancellable ? <Text style={t(16, 400, c.muted)}>لا توجد لديك إجازة معتمدة متاحة للإلغاء.</Text> : null}
        <Field label="النوع" hidden={!excuse}><Select value={v.excuseType} placeholder="اختر نوع الاستئذان" invalid={invalid('excuseType')} onChange={excuseType => set({excuseType})}
          options={(session.excuseTypes ?? []).map(value => ({value, label: optionLabels[value] ?? value}))}/></Field>
        <Field label="وقت الاستئذان" hidden={!excuse}><TimeField label="وقت الاستئذان" value={v.excuseTime} onChange={excuseTime => set({excuseTime})}/></Field>
        <View style={shiftChange ? {flexDirection: 'row-reverse', gap: 12} : {gap: 14}}>
          <Field style={shiftChange && {flex: 1}} label={shiftChange ? 'من' : cancellation ? 'تاريخ العودة للدوام' : leave ? 'بدء' : 'التاريخ'}>
            {status.field === 'date' && message}
            <DateField label="التاريخ" value={v.date} disabled={noCancellable} invalid={invalid('date')}
              max={isCorrection ? session.today : cancellation ? (chosenLeave?.end ?? chosenLeave?.date) : undefined} min={cancellation ? session.today : undefined}
              onChange={date => set({date, end: v.end && v.end < date ? '' : v.end})}/>
          </Field>
          <Field style={shiftChange && {flex: 1}} label={shiftChange ? 'إلى' : 'انتهاء'} hidden={!(leave || shiftChange)}>
            <DateField label="انتهاء" value={v.end} min={v.date || session.today} invalid={invalid('end')} onChange={end => set({end})}/>
          </Field>
        </View>
        {isCorrection && v.date ? <View style={{gap: 10}}>
          <Text style={[t(16, 400, c.text, {lineHeight: 22}), {marginBottom: 8, paddingHorizontal: 2}]}>وقت التصحيح المقترح</Text>
          {correction.loading || correction.error || correction.limit ? <Text style={t(16, 400)}>{correction.loading ? 'جاري تحميل البصمات…' : correction.error ||
            'وصلت إلى الحد الشهري لطلبات تصحيح البصمة المعتمدة.'}</Text> : null}
          {status.field === 'proposed' && message}
          {correction.periods.map((period, i) => <View key={i} style={[st.period, !period.id && {borderWidth: 0, padding: 0, paddingTop: 0, marginTop: 0}]}>
            {period.id ? <View style={st.legend}><Text style={t(16, 400, c.text, {lineHeight: 22})}>{period.name + ' · ' + clock(period.start) + ' – ' + clock(period.end)}</Text></View> : null}
            {[['In', period.arrival, 'وقت الحضور المسجل', 'وقت الحضور المقترح', false], ['Out', period.departure, 'وقت الانصراف المسجل', 'وقت الانصراف المقترح', period.inProgress]].map(([k, entry, label, prompt, inProgress]) => {
              const key = k + i, state = proposed[key] ?? {on: false, value: ''};
              return <View key={k} style={st.option}>
                <View style={st.optionTop}>
                  <View style={st.optionLabel}>
                    <Checkbox checked={state.on} onChange={on => { setProposed(p => ({...p, [key]: {...state, on}})); setDirty(true); }}/>
                    <Text style={[t(14, 650, c.text, {lineHeight: 21}), {flexShrink: 1}]}>{label}</Text>
                  </View>
                  <Text style={t(16, 700, c.text, {lineHeight: 24, textAlign: 'left'})}>{entry ? clock(Date.parse(entry.time)) : inProgress ? 'لم ينتهِ الدوام بعد' : 'لا توجد بصمة مسجلة'}</Text>
                </View>
                {state.on ? <View style={{marginLeft: 63}}><TimeField label={prompt} value={state.value}
                  onChange={value => setProposed(p => ({...p, [key]: {on: true, value}}))}/></View> : null}
              </View>;
            })}
          </View>)}
        </View> : null}
        {summary ? <View style={st.summary}><Text style={t(14, 400, c.muted)}>{'إجمالي الأيام: ' + summary.total}</Text><Text style={t(14, 400, c.muted)}>{'العودة للدوام بتاريخ ' + summary.back}</Text></View> : null}
        <Field label="فئة السبب" hidden={!excuse}><Select value={v.reason} placeholder="اختر فئة السبب" invalid={invalid('reason')} onChange={reason => set({reason})}
          options={(session.excuseReasons ?? []).map(value => ({value, label: optionLabels[value] ?? value}))}/></Field>
        <Field label="السبب" hidden={!isCorrection}>
          {status.field === 'correctionReason' && message}
          <Select label="السبب" value={v.correctionReason} placeholder="اختر السبب" invalid={invalid('correctionReason')} onChange={correctionReason => set({correctionReason})}
            options={(session.correctionReasons ?? []).map(value => ({value, label: optionLabels[value] ?? value}))}/>
        </Field>
        <Field label={isCorrection ? 'الوصف' : 'السبب'} hidden={!needsNote}>
          {status.field === 'note' && message}
          <TextArea value={v.note} onChangeText={note => set({note})} placeholder="اكتب الوصف…" invalid={invalid('note')}/>
        </Field>
        {excuse || isCorrection || type === 'Sick leave' ? <Pressable accessibilityRole="button" onPress={attach} style={st.upload}>
          <Text style={t(14, 650)}>{v.attachment ? v.attachment.name : 'اضغط لإرفاق ملف'}</Text>
          <Text style={[t(11.67, 650, c.text, {lineHeight: 17}), {marginTop: 4}]}>SVG, PNG, JPG, PDF, DOC, DOCX, GIF · 2 MB</Text>
        </Pressable> : null}
        {preview ? <View style={st.preview}><Text style={t(16, 400, c.text, {lineHeight: 24})}>{preview}</Text></View> : null}
        <Button tone="teal" label={busy ? '…' : 'إرسال'} onPress={submit} disabled={applicant.pending || noCancellable || busy} style={{borderRadius: 8}}/>
        {status.text && !['type', 'date', 'proposed', 'correctionReason', 'note'].includes(status.field) ? message : null}
      </View>
    </ScrollView>
  </Modal>;
}

const st = StyleSheet.create({
  header: {flexDirection: 'row-reverse', alignItems: 'center', gap: 12, marginBottom: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: c.line},
  period: {borderWidth: 1, borderColor: c.line, borderRadius: 12, padding: 10, paddingTop: 20, gap: 8, marginTop: 11},
  legend: {position: 'absolute', top: -12, right: 10, paddingHorizontal: 6, backgroundColor: c.panel},
  option: {borderWidth: 1, borderColor: c.line, borderRadius: 10, padding: 10, gap: 8},
  optionTop: {flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 8},
  optionLabel: {flexDirection: 'row-reverse', alignItems: 'center', gap: 8, flexShrink: 1},
  summary: {flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 16, rowGap: 4},
  upload: {padding: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: c.line, borderRadius: 10},
  preview: {padding: 12, marginVertical: -2, backgroundColor: '#233f47', borderRadius: 12},
});
