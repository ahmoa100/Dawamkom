import React from 'react';
import {Modal, ScrollView, Text, View} from 'react-native';
import Svg, {Path} from 'react-native-svg';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {createThemedStyles, useLayout, useTheme} from './theme';
import {Button} from './cards';
import {clock, requestDates} from './format';
import {requestLabel, requestStatus} from './labels';
import {useLanguage} from './language';
import {requestApprovalTrace} from './request-approval-trace.mjs';
import {openRequestAttachment} from './request-attachment';

// .employee-sheet on a phone: full screen, 18 px padding, title + إغلاق on top.
export function Sheet({visible, title, onClose, children}) {
  const {c} = useTheme();
  const st = useStyles();
  const {type: t, row} = useLayout();
  const {label: translate} = useLanguage();
  const insets = useSafeAreaInsets();
  return <Modal visible={visible} animationType="none" transparent={false} onRequestClose={onClose} statusBarTranslucent>
    <ScrollView style={{flex: 1, backgroundColor: c.panel}}
      contentContainerStyle={{paddingHorizontal: 18, paddingTop: Math.max(18, insets.top), paddingBottom: Math.max(18, insets.bottom)}}>
      <View style={[st.header, row]}>
        <Text accessibilityRole="header" style={[t(19, 700, c.text, {lineHeight: 28}), {flex: 1}]}>{title}</Text>
        <Button label={translate("إغلاق", "Close", "关闭")} onPress={onClose} style={{borderRadius: 8}}/>
      </View>
      {children}
    </ScrollView>
  </Modal>;
}

// openRequestDetails(): status, dates, reason, corrected periods and the approval path.
export function RequestDetails({workspace, request, onClose, children}) {
  const {c} = useTheme();
  const st = useStyles();
  const {type: t} = useLayout();
  const {label: translate, language} = useLanguage();
  const line = (label, value) => value ? <Text key={label} style={[t(16, 400, c.text, {lineHeight: 24}), {marginBottom: 16}]}>{label + ': ' + value}</Text> : null;
  const {rows, summary} = requestApprovalTrace(request, language, translate);
  return <Sheet visible={Boolean(request)} title={request ? requestLabel(request.type, language, request.excuseType) : ''} onClose={onClose}>
    {request && <>
      {request.employee ? <View style={st.requester}>
        <Text style={t(13, 400, c.muted)}>{translate("مقدّم الطلب", "Requested by", "申请人")}</Text>
        <Text style={t(17, 700, c.text)}>{request.employee}</Text>
      </View> : null}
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
      <RequestAttachment key={request.id} workspace={workspace} request={request}/>
      <ApprovalTimeline rows={rows} summary={summary}/>
      {children}
    </>}
  </Sheet>;
}

function RequestAttachment({workspace, request}) {
  const {c, badge} = useTheme();
  const st = useStyles();
  const {type: t, row} = useLayout();
  const {label} = useLanguage();
  const opening = React.useRef(null);
  const [pending, setPending] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const name = request.attachmentName;
  React.useEffect(() => () => opening.current?.abort(), []);

  const open = async () => {
    if (opening.current) return;
    const controller = new AbortController();
    opening.current = controller;
    setPending(true);
    setFailed(false);
    try {
      await openRequestAttachment(workspace, request, controller.signal);
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      opening.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  };

  return <View style={st.attachment}>
    <Text accessibilityRole="header" style={t(15, 700, c.text)}>{label('المرفقات', 'Attachments', '附件')}</Text>
    {name ? <View style={[row, st.attachmentRow]}>
      <Text style={[t(14, 500, c.text), {flex: 1, minWidth: 0}]}>{name}</Text>
      <Button label={pending ? label('جارٍ الفتح…', 'Opening…', '正在打开…') : label('فتح المرفق', 'Open attachment', '打开附件')}
        onPress={open} disabled={pending}/>
    </View> : <Text style={t(14, 400, c.muted)}>{label('لا توجد مرفقات', 'No attachments', '没有附件')}</Text>}
    {failed && <Text accessibilityRole="alert" style={t(14, 500, badge.red[1])}>
      {label('تعذّر فتح المرفق. حاول مرة أخرى.', 'Could not open the attachment. Try again.', '无法打开附件，请重试。')}
    </Text>}
  </View>;
}

function ApprovalTimeline({rows, summary}) {
  const {c, badge} = useTheme();
  const {label, rtl} = useLanguage();
  const {type: t, row} = useLayout();
  const st = useStyles();
  const scroll = React.useRef(null);
  const [viewport, setViewport] = React.useState(0);
  const [contentWidth, setContentWidth] = React.useState(0);
  const current = rows.findIndex(step => step.status === 'Pending');
  const count = rows.length;
  const stageWidth = viewport && count <= 2 ? viewport / Math.max(1, count) : Math.max(146, viewport / 2.3);
  React.useEffect(() => {
    if (!viewport || !contentWidth || !count) return;
    const index = current >= 0 ? current : 0;
    const physicalIndex = rtl ? count - 1 - index : index;
    const destination = (physicalIndex + 0.5) * stageWidth - viewport / 2;
    scroll.current?.scrollTo({x: Math.max(0, Math.min(contentWidth - viewport, destination)), animated: false});
  }, [viewport, contentWidth, count, current, rtl, stageWidth]);
  const numeral = number => rtl ? String(number).replace(/\d/g, digit => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]) : String(number);
  return <View style={st.timeline}>
    <Text accessibilityRole="header" style={t(18, 700, c.text)}>{label('مسار الموافقة', 'Approval history')}</Text>
    {summary ? <Text style={[t(15, 400, c.muted), st.summary]}>{summary}</Text> : null}
    {count > 0 && <ScrollView horizontal ref={scroll} style={st.stageScroll} showsHorizontalScrollIndicator={count > 2}
      onLayout={event => setViewport(event.nativeEvent.layout.width)} onContentSizeChange={width => setContentWidth(width)}>
      <View style={row}>{rows.map((step, index) => {
        const done = step.status === 'Approved', declined = step.status === 'Declined', active = step.status === 'Pending';
        const color = done ? c.mint : declined ? badge.red[1] : active ? badge.amber[1] : c.muted;
        const stageLabel = label('المرحلة ', 'Step ') + numeral(index + 1);
        const centered = {textAlign: 'center'};
        return <View key={index} accessible accessibilityLabel={[stageLabel, step.name, step.statusLabel, step.actor, step.date].filter(Boolean).join(rtl ? '، ' : ', ')}
          style={{width: stageWidth, alignItems: 'center'}}>
          <View style={st.track}>
            {index > 0 && <View style={[st.connector, rtl ? st.right : st.left,
              rows[index - 1].status === 'Approved' && {backgroundColor: c.mint}]}/>}
            {index < count - 1 && <View style={[st.connector, rtl ? st.left : st.right, done && {backgroundColor: c.mint}]}/>}
            <View style={[st.marker, {borderColor: color, backgroundColor: done ? c.mint : declined ? badge.red[0] : active ? badge.amber[0] : c.panel}]}>
              {(done || declined) && <Svg width={15} height={15} viewBox="0 0 18 18" fill="none">
                <Path d={done ? 'M3 9l4 4 8-8' : 'M5 5l8 8m0-8-8 8'} stroke={done ? c.onAccent : color}
                  strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round"/>
              </Svg>}
              {active && <View style={[st.currentDot, {backgroundColor: color}]}/>}
            </View>
          </View>
          <View style={st.stepText}>
            <Text style={t(11, 700, c.muted, centered)}>{stageLabel}</Text>
            {step.name ? <Text style={t(16, 700, c.text, centered)}>{step.name}</Text> : null}
            <Text style={t(13, 700, color, centered)}>{step.statusLabel}</Text>
            {step.actor ? <Text style={t(13, 500, c.text, centered)}>{step.actor}</Text> : null}
            {step.date ? <Text style={t(12, 400, c.muted, centered)}>{step.date}</Text> : null}
          </View>
        </View>;
      })}</View>
    </ScrollView>}
  </View>;
}

const useStyles = createThemedStyles((c) => ({
  header: {flexDirection: 'row-reverse', alignItems: 'center', gap: 12, marginBottom: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: c.line},
  requester: {gap: 4, marginBottom: 16},
  period: {borderWidth: 1, borderColor: c.line, borderRadius: 12, paddingHorizontal: 10, paddingBottom: 10, paddingTop: 20, gap: 8, marginTop: 11, marginBottom: 0},
  legend: {position: 'absolute', top: -12, right: 10, paddingHorizontal: 6, backgroundColor: c.panel},
  attachment: {padding: 12, gap: 6, borderWidth: 1, borderColor: c.line, borderRadius: 12, marginTop: 8},
  attachmentRow: {alignItems: 'center', gap: 10},
  timeline: {marginTop: 8, marginBottom: 16, padding: 14, borderWidth: 1, borderRadius: 16, borderColor: c.line, backgroundColor: c.panel},
  summary: {marginTop: 8},
  stageScroll: {direction: 'ltr', marginTop: 13},
  track: {width: '100%', height: 32, alignItems: 'center', justifyContent: 'center'},
  connector: {position: 'absolute', top: 15, height: 2, width: '50%', backgroundColor: c.line},
  left: {left: 0},
  right: {right: 0},
  marker: {height: 26, width: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center'},
  currentDot: {width: 8, height: 8, borderRadius: 4},
  stepText: {width: '100%', paddingHorizontal: 6, alignItems: 'center', gap: 2, paddingTop: 5},
}));
