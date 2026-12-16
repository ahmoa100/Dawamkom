import React from 'react';
import {InputAccessoryView, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View} from 'react-native';
import Svg, {Path} from 'react-native-svg';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {createThemedStyles, useLayout, useTheme} from './theme';
import {Button} from './cards';
import {clock, clock24, dateText, weekdayOf} from './format';
import {requestLabel, requestStatus} from './labels';
import {useLanguage} from './language';
import {requestApprovalTrace} from './request-approval-trace.mjs';
import {openRequestAttachment} from './request-attachment';
import {dayWord, declineNote, isLeaveRequest, leaveCancellation, periodRange, requestDayCount} from './request-details.mjs';

// Full-screen sheet: title + ✕ on top, scrolling body, optional footer pinned to the bottom.
export function Sheet({visible, title, onClose, children, footer, overlay}) {
  const {c} = useTheme();
  const st = useStyles();
  const {type: t, row} = useLayout();
  const {label: translate} = useLanguage();
  const insets = useSafeAreaInsets();
  return <Modal visible={visible} animationType="none" transparent={false} onRequestClose={onClose} statusBarTranslucent>
    <View style={{flex: 1, backgroundColor: c.panel}}>
      <ScrollView style={{flex: 1}} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{paddingHorizontal: 16, paddingTop: Math.max(18, insets.top), paddingBottom: footer ? 16 : Math.max(18, insets.bottom)}}>
        <View style={[st.header, row]}>
          <Text accessibilityRole="header" style={[t(20, 800, c.text, {lineHeight: 30}), {flex: 1}]}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={translate('إغلاق', 'Close', '关闭')} onPress={onClose} hitSlop={8}
            style={({pressed}) => [st.close, pressed && {opacity: 0.7}]}>
            <Svg width={16} height={16} viewBox="0 0 16 16" fill="none"><Path d="M3 3l10 10M13 3L3 13" stroke={c.muted} strokeWidth={2} strokeLinecap="round"/></Svg>
          </Pressable>
        </View>
        {children}
      </ScrollView>
      {footer ? <View style={[st.footer, {paddingBottom: Math.max(14, insets.bottom)}]}>{footer}</View> : null}
      {overlay}
    </View>
  </Modal>;
}

// openRequestDetails(): who asked, exactly what they asked for, supporting facts, then the approval path.
export function RequestDetails({workspace, request, onClose, onDecide, leaveTypes, children}) {
  const {label: translate, language} = useLanguage();
  const [declining, setDeclining] = React.useState(false);
  React.useEffect(() => setDeclining(false), [request?.id]);
  const deciding = Boolean(onDecide) && request?.status === 'Pending';
  const decide = (...args) => { setDeclining(false); onDecide(...args); };
  const footer = deciding ? <DecisionBar onApprove={() => decide(request, 'Approved')} onDecline={() => setDeclining(true)}/> : null;
  const overlay = deciding && declining ? <DeclineSheet request={request} leaveTypes={leaveTypes}
    onCancel={() => setDeclining(false)} onConfirm={note => decide(request, 'Declined', note)}/> : null;
  return <Sheet visible={Boolean(request)} title={request ? requestLabel(request.type, language, request.excuseType) : ''} onClose={onClose}
    footer={footer} overlay={overlay}>
    {request && <>
      <RequesterCard request={request} deciding={deciding}/>
      {request.autoApproved ? <Notice tone="green" text={translate('اعتماد تلقائي بواسطة النظام — إداري دون مدير مباشر', 'Automatically approved by the system for an administrator without a direct manager', '该管理员没有直属经理，系统已自动批准')}/> : null}
      <RequestedChange request={request} leaveTypes={leaveTypes}/>
      <SupportingFacts request={request} leaveTypes={leaveTypes}/>
      {request.note ? <Card title={isLeaveRequest(request, leaveTypes) ? translate('ملاحظة الموظف', 'Employee note', '员工备注') : translate('سبب الطلب', 'Reason', '原因')}>
        <NoteText text={request.note}/>
      </Card> : null}
      {request.rejectionNote ? <Card title={translate('سبب الرفض', 'Decline reason', '拒绝原因')} tone="red"><NoteText text={request.rejectionNote}/></Card> : null}
      <RequestAttachment key={request.id} workspace={workspace} request={request} leaveTypes={leaveTypes}/>
      <ApprovalTimeline request={request} deciding={deciding}/>
      {!deciding && request.status === 'Approved' && request.type === 'Shift change' ?
        <Notice tone="green" text={translate('تم اعتماد الطلب، والجدول تحدّث للأيام المختارة', 'Approved. The schedule was updated for the chosen days.', '已批准，所选日期的排班已更新。')}/> : null}
      {children}
    </>}
  </Sheet>;
}

function RequesterCard({request, deciding}) {
  const {c, badge} = useTheme();
  const st = useStyles();
  const {type: t, row} = useLayout();
  const {label: translate, language} = useLanguage();
  const name = request.employee || translate('طلبك', 'Your request', '你的申请');
  const submitted = Date.parse(request.submittedAt);
  const when = Number.isFinite(submitted) ? dateText(submitted).slice(0, 5) + ' · ' + clock(submitted, undefined, language) :
    request.submittedOn ? dateText(request.submittedOn) : '';
  const tone = request.status === 'Approved' ? 'green' : request.status === 'Declined' ? 'red' : request.status === 'Pending' ? 'amber' : 'neutral';
  const statusText = deciding ? translate('تنتظر قرارك', 'Needs your decision', '待你审批') :
    (request.status === 'Approved' ? '✓ ' : '') + requestStatus(request.status, language);
  return <View style={[st.card, st.hero, row]}>
    <View style={st.avatar}><Text style={t(20, 800, c.mint, {textAlign: 'center', lineHeight: 28})}>{Array.from(String(name).trim())[0] ?? '•'}</Text></View>
    <View style={{flex: 1, minWidth: 0}}>
      <Text style={t(17, 700, c.text, {lineHeight: 25})}>{name}</Text>
      {when ? <Text style={t(13, 400, c.muted)}>{translate('قُدّم الطلب ', 'Submitted ', '提交于 ') + when}</Text> : null}
    </View>
    <View style={[st.pill, {backgroundColor: badge[tone][0]}]}><Text style={t(13, 700, badge[tone][1], {textAlign: 'center'})}>{statusText}</Text></View>
  </View>;
}

function Card({title, children, tone}) {
  const {c, badge} = useTheme();
  const st = useStyles();
  const {type: t} = useLayout();
  return <View style={[st.card, tone && {borderColor: badge[tone][0]}]}>
    {title ? <Text accessibilityRole="header" style={[t(13, 700, tone ? badge[tone][1] : c.muted), {marginBottom: 10}]}>{title}</Text> : null}
    {children}
  </View>;
}

function NoteText({text}) {
  const {c} = useTheme();
  const st = useStyles();
  const {type: t} = useLayout();
  return <View style={st.note}><Text style={t(15, 400, c.text, {lineHeight: 24, writingDirection: 'auto'})}>{text}</Text></View>;
}

function Notice({text, tone}) {
  const {badge} = useTheme();
  const st = useStyles();
  const {type: t} = useLayout();
  return <View style={[st.notice, {backgroundColor: badge[tone][0]}]}><Text style={t(14, 500, badge[tone][1], {textAlign: 'center', lineHeight: 21})}>{text}</Text></View>;
}

function Rows({rows}) {
  const {c} = useTheme();
  const st = useStyles();
  const {type: t, row} = useLayout();
  return rows.filter(([, value]) => value).map(([name, value], index) =>
    <View key={name} style={[st.row, row, index > 0 && st.rowLine]}>
      <Text style={t(15, 400, c.muted)}>{name}</Text>
      <Text style={[t(15, 700, c.text, {textAlign: 'left'}), {flexShrink: 1}]}>{value}</Text>
    </View>);
}

// One box crossed out (what is recorded now) → one box highlighted (what the employee wants).
function Swap({before, after, beforeLabel, afterLabel, beforeMissing}) {
  const {c, badge} = useTheme();
  const st = useStyles();
  const {type: t, row} = useLayout();
  const {rtl} = useLanguage();
  const box = (small, main, sub, fresh, missing) => <View style={[st.swapBox, fresh ? {backgroundColor: badge.green[0], borderColor: c.mint, borderWidth: 1.5} : st.swapOld]}>
    <Text style={t(12, 500, fresh ? badge.green[1] : c.muted, {textAlign: 'center'})}>{small}</Text>
    <Text style={t(16, 700, missing ? badge.amber[1] : c.text, {textAlign: 'center', textDecorationLine: fresh || missing ? 'none' : 'line-through'})}>{main}</Text>
    {sub ? <Text style={t(15, 400, c.text, {textAlign: 'center', writingDirection: 'ltr', textDecorationLine: fresh ? 'none' : 'line-through'})}>{sub}</Text> : null}
  </View>;
  return <View style={[st.swap, row]}>
    {box(beforeLabel, before.main, before.sub, false, beforeMissing)}
    <Text style={t(22, 800, c.mint, {textAlign: 'center'})}>{rtl ? '←' : '→'}</Text>
    {box(afterLabel, after.main, after.sub, true)}
  </View>;
}

function DateSpan({request, title}) {
  const {c} = useTheme();
  const st = useStyles();
  const {type: t, row} = useLayout();
  const {label: translate, language} = useLanguage();
  const days = requestDayCount(request);
  if (!days) return null;
  const end = request.end && request.end > request.date ? request.end : request.date;
  const cell = (prefix, day) => <View style={st.dateCell}>
    <Text style={t(12, 400, c.muted, {textAlign: 'center'})}>{prefix + weekdayOf(day, language)}</Text>
    <Text style={t(16, 700, c.text, {textAlign: 'center', writingDirection: 'ltr'})}>{dateText(day)}</Text>
  </View>;
  return <Card title={title}>
    <View style={[row, {gap: 8, alignItems: 'center'}]}>
      {days === 1 ? cell('', request.date) : <>{cell(translate('من ', 'From ', '从 '), request.date)}{cell(translate('إلى ', 'To ', '到 '), end)}</>}
      <View style={st.count}>
        <Text style={t(22, 800, c.onAccent, {textAlign: 'center', lineHeight: 26})}>{days}</Text>
        <Text style={t(11, 700, c.onAccent, {textAlign: 'center', lineHeight: 14})}>{dayWord(days, language)}</Text>
      </View>
    </View>
  </Card>;
}

const punchTime = value => {
  if (!value) return null;
  const ms = Date.parse(value);
  if (Number.isFinite(ms)) return clock24(ms);
  return /^\d{2}:\d{2}$/.test(value) ? value : String(value);
};

// What the request actually asks for, per request type.
function RequestedChange({request, leaveTypes}) {
  const {label: translate, language} = useLanguage();
  const day = request.date ? weekdayOf(request.date, language) + ' \u2066' + dateText(request.date) + '\u2069' : '';
  if (request.type === 'Shift change') {
    const next = {main: request.periodName || translate('فترة غير محددة', 'Unspecified shift', '未指定班次'), sub: periodRange(request.periodStart, request.periodEnd)};
    return <>
      <Card title={translate('الفترة المطلوبة', 'Requested shift', '申请班次')}>
        {request.currentPeriodName ?
          <Swap beforeLabel={translate('الحالية', 'Current', '当前')} afterLabel={translate('الجديدة', 'New', '新')}
            before={{main: request.currentPeriodName, sub: periodRange(request.currentPeriodStart, request.currentPeriodEnd)}} after={next}/> :
          <NewOnly value={next}/>}
      </Card>
      <DateSpan request={request} title={translate('الأيام', 'Days', '日期')}/>
    </>;
  }
  if (request.type === 'Missed punch') return <PunchCorrection request={request} day={day}/>;
  if (request.type === leaveCancellation) {
    const original = {date: request.originalDate, end: request.originalEnd};
    return <Card title={translate('إلغاء الإجازة', 'Leave cancellation', '取消休假')}>
      <Rows rows={[
        [translate('الإجازة الأصلية', 'Original leave', '原休假'), original.date ? [dateText(original.date), original.end && original.end !== original.date ? dateText(original.end) : null].filter(Boolean).join(' – ') : null],
        [translate('تاريخ العودة', 'Return date', '返岗日期'), day],
      ]}/>
    </Card>;
  }
  if (isLeaveRequest(request, leaveTypes)) return <DateSpan request={request} title={translate('مدة الإجازة', 'Leave dates', '休假日期')}/>;
  if (request.type === 'Attendance excuse') {
    const kinds = {'Late arrival': translate('تأخر عن بداية الدوام', 'Late arrival', '迟到'), 'Early departure': translate('انصراف مبكر', 'Early departure', '早退'), 'During work': translate('خلال الدوام', 'During work', '工作期间')};
    const reasons = {Personal: translate('شخصي', 'Personal', '个人原因'), Medical: translate('طبي', 'Medical', '医疗原因'), Other: translate('أخرى', 'Other', '其他')};
    return <Card title={translate('تفاصيل الاستئذان', 'Permission details', '请假详情')}>
      <Rows rows={[[translate('التاريخ', 'Date', '日期'), day], [translate('النوع', 'Type', '类型'), kinds[request.excuseType] ?? request.excuseType],
        [translate('الوقت المطلوب', 'Requested time', '申请时间'), request.excuseTime], [translate('السبب', 'Reason', '原因'), reasons[request.reason] ?? request.reason],
        [translate('الفترة', 'Shift', '班次'), request.periodName]]}/>
    </Card>;
  }
  if (request.type === 'Punch location change') {
    return <Card title={translate('الموقع المطلوب', 'Requested location', '申请地点')}>
      <NewOnly value={{main: request.punchSiteName || '—'}}/>
      <View style={{marginTop: 8}}><Rows rows={[[translate('من تاريخ', 'From', '开始日期'), day]]}/></View>
    </Card>;
  }
  if (request.loanAmount) {
    const amount = Number(request.loanAmount), count = Number(request.repaymentInstallments);
    return <Card title={translate('تفاصيل السلفة', 'Advance details', '预支详情')}>
      <Rows rows={[[translate('المبلغ', 'Amount', '金额'), amount + ' ' + translate('ريال', 'SAR', '里亚尔')],
        [translate('عدد الدفعات', 'Installments', '期数'), count ? String(count) : null],
        [translate('القسط', 'Each installment', '每期'), amount && count ? (Math.round(amount / count * 100) / 100) + ' ' + translate('ريال', 'SAR', '里亚尔') : null]]}/>
    </Card>;
  }
  return <DateSpan request={request} title={translate('التاريخ', 'Date', '日期')}/>;
}

function NewOnly({value}) {
  const {c, badge} = useTheme();
  const st = useStyles();
  const {type: t} = useLayout();
  return <View style={[st.swapBox, {backgroundColor: badge.green[0], borderColor: c.mint, borderWidth: 1.5}]}>
    <Text style={t(17, 700, c.text, {textAlign: 'center'})}>{value.main}</Text>
    {value.sub ? <Text style={t(15, 400, c.text, {textAlign: 'center', writingDirection: 'ltr'})}>{value.sub}</Text> : null}
  </View>;
}

function PunchCorrection({request, day}) {
  const {label: translate} = useLanguage();
  const {c} = useTheme();
  const {type: t} = useLayout();
  const reasons = {'Forgot to punch': translate('نسيان البصمة', 'Forgot to punch', '忘记打卡'), 'Mobile app issue': translate('مشكلة في تطبيق الجوال', 'Mobile app issue', '手机应用故障'),
    'Internet issue': translate('مشكلة في الإنترنت', 'Internet issue', '网络故障'), 'Off-site visit': translate('زيارة موقع خارجي', 'Off-site visit', '外出访问'), Other: translate('أخرى', 'Other', '其他')};
  const periods = request.periodCorrections?.length ? request.periodCorrections : [request];
  const missing = translate('ما فيه بصمة', 'No punch', '无打卡');
  const shift = period => [period.periodName, Number.isFinite(period.shiftStart) ? '\u2066' + clock24(period.shiftStart) + ' – ' + clock24(period.shiftEnd) + '\u2069' : null].filter(Boolean).join(' ');
  return <>
    <Card title={translate('يوم البصمة', 'Punch day', '打卡日期')}>
      <Rows rows={[[translate('التاريخ', 'Date', '日期'), day],
        [translate('الفترة', 'Shift', '班次'), periods.length === 1 ? shift(periods[0]) : null],
        [translate('السبب', 'Reason', '原因'), reasons[request.correctionReason] ?? request.correctionReason]]}/>
    </Card>
    <Card title={translate('التعديل المطلوب', 'Requested change', '申请更正')}>
      <View style={{gap: 8}}>
        {periods.flatMap((period, index) => [
          periods.length > 1 ? <Text key={'p' + index} style={t(14, 700, c.muted)}>{shift(period)}</Text> : null,
          ...[['in', translate('الحضور', 'Clock-in', '上班'), period.originalIn, period.proposedIn],
            ['out', translate('الانصراف', 'Clock-out', '下班'), period.originalOut, period.proposedOut]]
            .filter(([, , , proposed]) => proposed).map(([kind, name, original, proposed]) => {
              const before = punchTime(original);
              return <Swap key={index + kind} beforeLabel={name + translate(' المسجّل', ' recorded', '记录')} afterLabel={name + translate(' المطلوب', ' requested', '申请')}
                before={{main: before ?? missing}} beforeMissing={!before} after={{main: proposed}}/>;
            }),
        ])}
      </View>
    </Card>
  </>;
}

// Leave balance (annual leave) and days already taken this year (sick leave), when the server sends them.
function SupportingFacts({request, leaveTypes}) {
  const {c, badge} = useTheme();
  const st = useStyles();
  const {type: t, row} = useLayout();
  const {label: translate, language} = useLanguage();
  if (!isLeaveRequest(request, leaveTypes)) return null;
  const days = n => (Math.round(n * 100) / 100) + ' ' + dayWord(Math.round(n), language);
  const balance = request.leaveApproval;
  if (balance && Number.isFinite(balance.before)) {
    return <Card title={translate('رصيد الإجازة السنوية', 'Annual leave balance', '年假余额')}>
      <Rows rows={[[translate('المتاح الآن', 'Available now', '当前可用'), days(balance.before)], [translate('بعد الموافقة', 'After approval', '批准后'), Number.isFinite(balance.after) ? days(balance.after) : null]]}/>
      {balance.after < 0 ? <View style={{marginTop: 8}}><Notice tone="amber" text={translate('الرصيد ما يكفي لهذا الطلب', 'The balance does not cover this request', '余额不足')}/></View> : null}
    </Card>;
  }
  const usage = request.leaveUsage;
  if (usage && Number.isFinite(usage.usedDays)) {
    const requested = requestDayCount(request) ?? 0;
    const after = Number.isFinite(usage.afterDays) ? usage.afterDays : usage.usedDays + requested;
    const limit = Number(usage.limitDays) > 0 ? Number(usage.limitDays) : 0;
    const share = value => limit ? Math.max(0, Math.min(100, value / limit * 100)) + '%' : '0%';
    return <Card title={translate('الإجازات من نفس النوع هذه السنة', 'This leave type this year', '今年同类休假')}>
      <Rows rows={[[translate('المستخدم قبل هذا الطلب', 'Used before this request', '本次前已用'), days(usage.usedDays)], [translate('بعد الموافقة', 'After approval', '批准后'), days(after)]]}/>
      {limit ? <>
        <View style={[st.bar, row]}>
          <View style={{width: share(usage.usedDays), backgroundColor: c.mint}}/>
          <View style={{width: share(after - usage.usedDays), backgroundColor: badge.amber[1]}}/>
        </View>
        <Text style={[t(12, 400, c.muted), {marginTop: 6}]}>{translate('من ', 'Out of ', '共 ') + days(limit)}</Text>
      </> : null}
    </Card>;
  }
  return null;
}

function RequestAttachment({workspace, request, leaveTypes}) {
  const {c, badge} = useTheme();
  const st = useStyles();
  const {type: t, row} = useLayout();
  const {label} = useLanguage();
  const opening = React.useRef(null);
  const [pending, setPending] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const name = request.attachmentName;
  React.useEffect(() => () => opening.current?.abort(), []);
  const sick = request.type === 'Sick leave';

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

  const title = sick ? label('التقرير الطبي', 'Medical report', '医疗报告') : label('المرفقات', 'Attachments', '附件');
  if (!name) {
    // A missing attachment only matters where one is normally expected.
    if (!sick && !isLeaveRequest(request, leaveTypes)) return null;
    return <Card title={title}>
      {sick ? <Notice tone="amber" text={label('ما فيه تقرير طبي مرفق', 'No medical report attached', '未附医疗报告')}/> :
        <Text style={t(14, 400, c.muted)}>{label('لا توجد مرفقات', 'No attachments', '没有附件')}</Text>}
    </Card>;
  }
  const extension = (name.split('.').pop() ?? '').slice(0, 4).toUpperCase();
  return <Card title={title}>
    <View style={[st.file, row]}>
      <View style={st.fileIcon}><Text style={t(11, 800, badge.red[1], {textAlign: 'center', writingDirection: 'ltr'})}>{extension || 'FILE'}</Text></View>
      <Text numberOfLines={2} style={[t(14, 700, c.text), {flex: 1, minWidth: 0}]}>{name}</Text>
      <Button label={pending ? label('جارٍ الفتح…', 'Opening…', '正在打开…') : label('عرض', 'View', '查看')} onPress={open} disabled={pending}
        style={{minHeight: 36, paddingVertical: 4, borderColor: c.mint}} textStyle={{color: c.mint, fontSize: 14}}/>
    </View>
    {failed && <Text accessibilityRole="alert" style={[t(14, 500, badge.red[1]), {marginTop: 6}]}>
      {label('تعذّر فتح المرفق. حاول مرة أخرى.', 'Could not open the attachment. Try again.', '无法打开附件，请重试。')}
    </Text>}
  </Card>;
}

// Vertical approval path: each stage names its role and the person who acted (or will act).
function ApprovalTimeline({request, deciding}) {
  const {c, badge} = useTheme();
  const {label, language} = useLanguage();
  const {type: t, row} = useLayout();
  const st = useStyles();
  const {rows, summary} = requestApprovalTrace(request, language, label);
  const current = rows.findIndex(step => step.status === 'Pending');
  return <Card title={label('مسار الموافقة', 'Approval path', '审批流程')}>
    {summary ? <Text style={t(14, 400, c.muted, {lineHeight: 21})}>{summary}</Text> : null}
    {rows.map((step, index) => {
      const done = step.status === 'Approved', declined = step.status === 'Declined', active = step.status === 'Pending';
      const color = done ? c.mint : declined ? badge.red[1] : active ? badge.amber[1] : c.muted;
      const state = active && deciding && index === current ? label('بانتظارك', 'Waiting for you', '等待你') :
        step.status === 'Waiting' ? label('لاحقًا', 'Later', '稍后') : step.statusLabel;
      const people = [step.actor, step.date].filter(Boolean).join(' · ');
      const last = index === rows.length - 1;
      return <View key={index} accessible accessibilityLabel={[label('المرحلة ', 'Step ') + (index + 1), step.name, state, people].filter(Boolean).join('، ')}
        style={[row, {gap: 12, paddingBottom: last ? 0 : 14}]}>
        <View style={{alignItems: 'center', width: 28}}>
          <View style={[st.marker, {borderColor: color, backgroundColor: done ? c.mint : declined ? badge.red[0] : active ? badge.amber[0] : c.panel}]}>
            {(done || declined) ? <Svg width={14} height={14} viewBox="0 0 18 18" fill="none">
              <Path d={done ? 'M3 9l4 4 8-8' : 'M5 5l8 8m0-8-8 8'} stroke={done ? c.onAccent : color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round"/>
            </Svg> : active ? <View style={[st.currentDot, {backgroundColor: color}]}/> :
              <Text style={t(13, 800, c.muted, {textAlign: 'center', lineHeight: 18})}>{index + 1}</Text>}
          </View>
          {!last && <View style={[st.connector, done && {backgroundColor: c.mint}]}/>}
        </View>
        <View style={{flex: 1, paddingTop: 3}}>
          <Text style={t(15, 700, c.text)}>{(step.name || label('مرحلة ', 'Step ') + (index + 1)) + '  ·  '}<Text style={t(13, 700, color)}>{state}</Text></Text>
          {people ? <Text style={[t(13, 400, c.muted), {marginTop: 1}]}>{people}</Text> : null}
        </View>
      </View>;
    })}
  </Card>;
}

function DecisionBar({onApprove, onDecline}) {
  const {badge} = useTheme();
  const st = useStyles();
  const {row} = useLayout();
  const {label} = useLanguage();
  return <View style={[row, {gap: 10}]}>
    <Button tone="primary" label={label('موافقة', 'Approve', '批准')} onPress={onApprove} style={st.bigButton} textStyle={st.bigText}/>
    <Button label={label('رفض', 'Decline', '拒绝')} onPress={onDecline} style={[st.bigButton, {flex: 0.65, borderColor: badge.red[0], borderWidth: 1.5}]} textStyle={[st.bigText, {color: badge.red[1]}]}/>
  </View>;
}

const DECLINE_DONE = 'decline-note-done';

// Declining asks for a reason first; the reason goes to the employee with the decision.
function DeclineSheet({request, leaveTypes, onCancel, onConfirm}) {
  const {c, badge, mode} = useTheme();
  const st = useStyles();
  const {type: t, row, text} = useLayout();
  const {label} = useLanguage();
  const insets = useSafeAreaInsets();
  const [chosen, setChosen] = React.useState([]);
  const [note, setNote] = React.useState('');
  const reasons = [
    request.type === 'Sick leave' ? label('التقرير الطبي ناقص', 'Medical report missing', '缺少医疗报告') : label('المعلومات ناقصة', 'Missing information', '信息不完整'),
    isLeaveRequest(request, leaveTypes) || request.type === 'Shift change' ? label('التواريخ غير مناسبة', 'Dates do not work', '日期不合适') : label('الوقت غير صحيح', 'Time is not correct', '时间不正确'),
    label('ضغط عمل', 'Workload', '工作繁忙'),
  ];
  const toggle = reason => setChosen(list => list.includes(reason) ? list.filter(item => item !== reason) : [...list, reason]);
  const ready = chosen.length > 0 || note.trim().length > 0;
  // The keyboard pushes the sheet up instead of covering it. Tapping outside the note, or «تم» above the keyboard, closes the keyboard first.
  const outside = () => Keyboard.isVisible() ? Keyboard.dismiss() : onCancel();
  return <KeyboardAvoidingView style={st.dim} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <Pressable style={{flex: 1}} onPress={outside} accessibilityLabel={label('تراجع', 'Back', '返回')}/>
    <Pressable accessible={false} onPress={Keyboard.dismiss} style={[st.sheet, {paddingBottom: Math.max(18, insets.bottom)}]}>
      <View style={st.grab}/>
      <Text accessibilityRole="header" style={t(19, 800)}>{label('سبب الرفض', 'Decline reason', '拒绝原因')}</Text>
      <Text style={[t(14, 400, c.muted), {marginTop: 2, marginBottom: 12}]}>{label('يوصل السبب للموظف مع الإشعار', 'The employee sees this reason with the decision', '员工会在通知中看到该原因')}</Text>
      <View style={[row, {flexWrap: 'wrap', gap: 8, marginBottom: 12}]}>
        {reasons.map(reason => {
          const on = chosen.includes(reason);
          return <Pressable key={reason} accessibilityRole="button" accessibilityState={{selected: on}} onPress={() => toggle(reason)}
            style={[st.chip, on && {borderColor: c.mint, backgroundColor: badge.green[0]}]}>
            <Text style={t(14, on ? 700 : 400, on ? badge.green[1] : c.text)}>{reason}</Text>
          </Pressable>;
        })}
      </View>
      <TextInput multiline maxLength={1500} value={note} onChangeText={setNote} placeholder={label('أضف ملاحظة (اختياري)…', 'Add a note (optional)…', '添加备注（可选）…')}
        placeholderTextColor={mode === 'light' ? c.muted : '#8fa8ad'} style={[st.textarea, text]}
        inputAccessoryViewID={Platform.OS === 'ios' ? DECLINE_DONE : undefined}/>
      {Platform.OS === 'ios' && <InputAccessoryView nativeID={DECLINE_DONE}>
        <View style={st.doneBar}>
          <Pressable accessibilityRole="button" onPress={Keyboard.dismiss} hitSlop={10}>
            <Text style={t(16, 800, c.mint)}>{label('تم', 'Done', '完成')}</Text>
          </Pressable>
        </View>
      </InputAccessoryView>}
      <View style={[row, {gap: 10, marginTop: 14}]}>
        <Button label={label('تأكيد الرفض', 'Confirm decline', '确认拒绝')} disabled={!ready} onPress={() => { Keyboard.dismiss(); onConfirm(declineNote(chosen, note)); }}
          style={[st.bigButton, {backgroundColor: c.danger, borderColor: c.danger, opacity: ready ? 1 : 0.5}]} textStyle={[st.bigText, {color: '#ffffff'}]}/>
        <Button label={label('تراجع', 'Back', '返回')} onPress={() => { Keyboard.dismiss(); onCancel(); }} style={[st.bigButton, {flex: 0.65}]} textStyle={st.bigText}/>
      </View>
    </Pressable>
  </KeyboardAvoidingView>;
}

const useStyles = createThemedStyles((c) => ({
  header: {alignItems: 'center', gap: 12, paddingTop: 4, paddingBottom: 12},
  close: {width: 40, height: 40, borderRadius: 12, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center'},
  footer: {paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.panel},
  card: {marginTop: 12, backgroundColor: c.inset, borderWidth: 1, borderColor: c.line, borderRadius: 18, padding: 14},
  hero: {marginTop: 0, alignItems: 'center', gap: 12},
  avatar: {width: 46, height: 46, borderRadius: 14, backgroundColor: c.subtle, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center'},
  pill: {borderRadius: 999, paddingHorizontal: 11, paddingVertical: 5},
  note: {backgroundColor: c.panel, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10},
  notice: {marginTop: 12, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 11},
  row: {justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingVertical: 9},
  rowLine: {borderTopWidth: 1, borderTopColor: c.line},
  swap: {alignItems: 'center', gap: 8},
  swapBox: {flex: 1, borderRadius: 14, paddingVertical: 11, paddingHorizontal: 10, gap: 2},
  swapOld: {backgroundColor: c.panel, borderWidth: 1, borderStyle: 'dashed', borderColor: c.line},
  dateCell: {flex: 1, backgroundColor: c.panel, borderRadius: 12, paddingVertical: 9, paddingHorizontal: 8},
  count: {backgroundColor: c.mint, borderRadius: 12, paddingVertical: 6, paddingHorizontal: 10, minWidth: 48},
  bar: {height: 8, borderRadius: 99, backgroundColor: c.line, overflow: 'hidden', marginTop: 8},
  file: {alignItems: 'center', gap: 10, backgroundColor: c.panel, borderRadius: 12, padding: 9},
  fileIcon: {width: 38, height: 38, borderRadius: 10, backgroundColor: 'rgba(180,43,58,0.22)', alignItems: 'center', justifyContent: 'center'},
  marker: {height: 28, width: 28, borderRadius: 14, borderWidth: 2, alignItems: 'center', justifyContent: 'center'},
  currentDot: {width: 9, height: 9, borderRadius: 5},
  connector: {flex: 1, width: 2, backgroundColor: c.line, marginTop: 2, minHeight: 12},
  bigButton: {flex: 1, minHeight: 52, borderRadius: 14},
  bigText: {fontSize: 17, lineHeight: 24, fontFamily: 'Tajawal_800ExtraBold'},
  dim: {position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(5,12,15,0.62)'},
  sheet: {backgroundColor: c.panel, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, borderColor: c.line, paddingHorizontal: 16, paddingTop: 10},
  doneBar: {alignItems: 'flex-end', paddingHorizontal: 16, paddingVertical: 10, backgroundColor: c.panel, borderTopWidth: 1, borderTopColor: c.line},
  grab: {alignSelf: 'center', width: 40, height: 5, borderRadius: 9, backgroundColor: c.line, marginBottom: 12},
  chip: {borderWidth: 1, borderColor: c.line, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 7},
  textarea: {minHeight: 76, borderWidth: 1, borderColor: c.line, borderRadius: 12, backgroundColor: c.inset, color: c.text, padding: 10,
    fontFamily: 'Tajawal_400Regular', fontSize: 15, textAlignVertical: 'top'},
}));
