import React from 'react';
import {Modal, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {c, t} from './theme';
import {Button} from './cards';
import {clock, dateText, requestDates} from './format';
import {requestLabel, status as statusLabel} from './labels';

// .employee-sheet on a phone: full screen, 18 px padding, title + إغلاق on top.
export function Sheet({visible, title, onClose, children}) {
  const insets = useSafeAreaInsets();
  return <Modal visible={visible} animationType="none" transparent={false} onRequestClose={onClose} statusBarTranslucent>
    <ScrollView style={{flex: 1, backgroundColor: c.panel}}
      contentContainerStyle={{paddingHorizontal: 18, paddingTop: Math.max(18, insets.top), paddingBottom: Math.max(18, insets.bottom)}}>
      <View style={st.header}>
        <Text accessibilityRole="header" style={[t(19, 700, c.text, {lineHeight: 28}), {flex: 1}]}>{title}</Text>
        <Button label="إغلاق" onPress={onClose} style={{borderRadius: 8}}/>
      </View>
      {children}
    </ScrollView>
  </Modal>;
}

const line = (label, value) => value ? <Text key={label} style={[t(16, 400, c.text, {lineHeight: 24}), {marginBottom: 16}]}>{label + ': ' + value}</Text> : null;

// openRequestDetails(): status, dates, reason, corrected periods and the approval path.
export function RequestDetails({request, onClose, children}) {
  const steps = request?.autoApproved ? [{name: 'النظام', status: 'Approved', at: request.decidedAt}] : (request?.approvalSteps ?? []);
  const rows = steps.map(step => step.name + ' · ' + (step.status === 'Waiting' ? 'خطوة لاحقة' : statusLabel[step.status] ?? step.status) + (step.at ? ' · ' + dateText(step.at) : ''));
  if (request && !rows.length) rows.push(request.browser ? 'مرحلة الموافقة ' + ((request.approvalIndex ?? 0) + 1) + ' من ' + (request.approvalCount ?? 1) : 'تتبع الموافقة غير متاح لهذا الطلب القديم.');
  return <Sheet visible={Boolean(request)} title={request ? requestLabel(request.type) : ''} onClose={onClose}>
    {request && <>
      {line('الحالة', statusLabel[request.status] ?? request.status)}
      {line('الاعتماد', request.autoApproved ? 'اعتماد تلقائي بواسطة النظام — إداري دون مدير مباشر' : null)}
      {line('المدة', requestDates(request))}
      {line('السبب', request.note)}
      {line('ملاحظات الرفض', request.rejectionNote)}
      {(request.periodCorrections ?? []).map((period, i) => <View key={i} style={st.period}>
        <View style={st.legend}><Text style={t(16, 400, c.text, {lineHeight: 22})}>
          {[period.periodName, Number.isFinite(period.shiftStart) ? clock(period.shiftStart) + ' - ' + clock(period.shiftEnd) : null].filter(Boolean).join(' · ')}
        </Text></View>
        {[['دخول', period.originalIn, period.proposedIn], ['خروج', period.originalOut, period.proposedOut]].filter(([, , proposed]) => proposed).map(([label, original, proposed]) =>
          <Text key={label} style={t(16, 400, c.text, {lineHeight: 22})}>{label + ' · ' + (original ? clock(Date.parse(original)) : 'لا توجد بصمة مسجلة') + ' ⟶ ' + proposed}</Text>)}
      </View>)}
      {request.loanAmount ? <Text style={[t(16), {marginBottom: 16}]}>{request.loanAmount + ' SAR · ' + request.repaymentInstallments + ' دفعات'}</Text> : null}
      <Text accessibilityRole="header" style={[t(18.72, 700, c.text, {lineHeight: 28}), {marginVertical: 18.72}]}>مسار الموافقة</Text>
      <View style={{marginBottom: 16}}>
        {rows.map((row, i) => <View key={i} style={st.step}>
          <Text style={[t(16, 400, c.text, {lineHeight: 22}), st.number]}>{(i + 1) + '.'}</Text>
          <View style={st.stepBody}><Text style={t(16, 400, c.text, {lineHeight: 22})}>{row}</Text></View>
        </View>)}
      </View>
      {children}
    </>}
  </Sheet>;
}

const st = StyleSheet.create({
  header: {flexDirection: 'row-reverse', alignItems: 'center', gap: 12, marginBottom: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: c.line},
  period: {borderWidth: 1, borderColor: c.line, borderRadius: 12, paddingHorizontal: 10, paddingBottom: 10, paddingTop: 20, gap: 8, marginTop: 11, marginBottom: 0},
  legend: {position: 'absolute', top: -12, right: 10, paddingHorizontal: 6, backgroundColor: c.panel},
  step: {flexDirection: 'row-reverse', alignItems: 'stretch'},
  number: {width: 24, paddingTop: 10, textAlign: 'right'},
  stepBody: {flex: 1, borderRightWidth: 2, borderRightColor: c.line, padding: 10},
});
