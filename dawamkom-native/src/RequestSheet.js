import React from 'react';
import {Modal, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {c, t} from './theme';
import {Button} from './cards';
import {clock, dateText, requestDates} from './format';
import {requestLabel, requestStatus} from './labels';
import {useLanguage} from './language';

// .employee-sheet on a phone: full screen, 18 px padding, title + إغلاق on top.
export function Sheet({visible, title, onClose, children}) {
  const {label: translate, rtl} = useLanguage();
  const insets = useSafeAreaInsets();
  return <Modal visible={visible} animationType="none" transparent={false} onRequestClose={onClose} statusBarTranslucent>
    <ScrollView style={{flex: 1, backgroundColor: c.panel}}
      contentContainerStyle={{paddingHorizontal: 18, paddingTop: Math.max(18, insets.top), paddingBottom: Math.max(18, insets.bottom)}}>
      <View style={[st.header, {flexDirection: rtl ? 'row-reverse' : 'row'}]}>
        <Text accessibilityRole="header" style={[t(19, 700, c.text, {lineHeight: 28}), {flex: 1}]}>{title}</Text>
        <Button label={translate("إغلاق", "Close", "关闭")} onPress={onClose} style={{borderRadius: 8}}/>
      </View>
      {children}
    </ScrollView>
  </Modal>;
}

const line = (label, value) => value ? <Text key={label} style={[t(16, 400, c.text, {lineHeight: 24}), {marginBottom: 16}]}>{label + ': ' + value}</Text> : null;

// openRequestDetails(): status, dates, reason, corrected periods and the approval path.
export function RequestDetails({request, onClose, children}) {
  const {label: translate, language} = useLanguage();
  const steps = request?.autoApproved ? [{name: translate("النظام", "System", "系统"), status: 'Approved', at: request.decidedAt}] : (request?.approvalSteps ?? []);
  const rows = steps.map(step => step.name + ' · ' + (step.status === 'Waiting' ? translate("خطوة لاحقة", "Upcoming step", "后续步骤") : requestStatus(step.status, language)) + (step.at ? ' · ' + dateText(step.at) : ''));
  if (request && !rows.length) rows.push(request.browser ? translate("مرحلة الموافقة ", "Approval step ", "审批步骤 ") + ((request.approvalIndex ?? 0) + 1) + translate(" من ", " of ", " / ") + (request.approvalCount ?? 1) : translate("تتبع الموافقة غير متاح لهذا الطلب القديم.", "Approval history is unavailable for this older request.", "此旧申请的审批记录不可用。"));
  return <Sheet visible={Boolean(request)} title={request ? requestLabel(request.type, language) : ''} onClose={onClose}>
    {request && <>
      {line(translate("الحالة", "Status", "状态"), requestStatus(request.status, language))}
      {line(translate("الاعتماد", "Approval", "审批"), request.autoApproved ? translate("اعتماد تلقائي بواسطة النظام — إداري دون مدير مباشر", "Automatically approved by the system for an administrator without a direct manager", "该管理员没有直属经理，系统已自动批准") : null)}
      {line(translate("المدة", "Duration", "时段"), requestDates(request))}
      {line(translate("السبب", "Reason", "原因"), request.note)}
      {line(translate("ملاحظات الرفض", "Rejection notes", "拒绝说明"), request.rejectionNote)}
      {(request.periodCorrections ?? []).map((period, i) => <View key={i} style={st.period}>
        <View style={st.legend}><Text style={t(16, 400, c.text, {lineHeight: 22})}>
          {[period.periodName, Number.isFinite(period.shiftStart) ? clock(period.shiftStart, undefined, language) + ' - ' + clock(period.shiftEnd, undefined, language) : null].filter(Boolean).join(' · ')}
        </Text></View>
        {[[translate("دخول", "Clock-in", "上班打卡"), period.originalIn, period.proposedIn], [translate("خروج", "Clock-out", "下班打卡"), period.originalOut, period.proposedOut]].filter(([, , proposed]) => proposed).map(([label, original, proposed]) =>
          <Text key={label} style={t(16, 400, c.text, {lineHeight: 22})}>{label + ' · ' + (original ? clock(Date.parse(original), undefined, language) : translate("لا توجد بصمة مسجلة", "No punch recorded", "暂无打卡记录")) + ' ⟶ ' + proposed}</Text>)}
      </View>)}
      {request.loanAmount ? <Text style={[t(16), {marginBottom: 16}]}>{request.loanAmount + ' SAR · ' + request.repaymentInstallments + translate(" دفعات", " installments", " 期")}</Text> : null}
      <Text accessibilityRole="header" style={[t(18.72, 700, c.text, {lineHeight: 28}), {marginVertical: 18.72}]}>{translate("مسار الموافقة", "Approval history", "审批流程")}</Text>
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
