import React from 'react';
import {useLanguage} from './language';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {BottomSheet} from './fields';
import {Image, Pressable, ScrollView, Text, View} from 'react-native';
import {createThemedStyles, useLayout, useTheme} from './theme';
import {Badge, Gradient, IconButton, SectionHeading} from './ui';
import {Icon, requestIcon} from './icons';
import {attendanceState} from './attendance-model.mjs';
import {clock, clockRange, dateText, hhmm, requestDates, riyadhHour, weekdayOf} from './format';
import {attendancePermissionSubtype, requestChoiceTypes, requestLabel, requestStatus} from './labels';
import {ApprovalCard, Button} from './cards';
import {queuedPunchRejection} from './punch-feedback';
import {approvedTeamLeave, pendingTeamRequests} from './request-list.mjs';

const fingerprint = require('../assets/fingerprint.png');
const attendanceColors = {
  dark: {from: '#1c4145', to: '#315f60', status: '#eef7f4', pill: 'rgba(255,255,255,0.12)', clock: '#eef7f4',
    total: 'rgba(255,255,255,0.098)', button: '#2d6775', shortcutEdge: 'rgba(115,201,166,0.34)'},
  light: {from: '#E5F4EB', to: '#CFE9DA', status: '#174E3B', pill: '#BFE2CD', clock: '#163E36',
    total: 'rgba(255,255,255,0.68)', button: '#116655', shortcutEdge: '#A6CAB7'},
};

export {attendanceState} from './attendance-model.mjs';

const shortcutMeta = {
  'Missed punch': ['تصحيح البصمة', 'correction'],
  leave: ['إجازة', 'leave'],
  'document-wallet': ['محفظة المستندات', 'wallet'],
  'follow-up': ['مركز المتابعة', null],
};
export function shortcuts(session) {
  const types = requestChoiceTypes(session.attendanceTypes ?? [],session.permissionRequestTypes);
  return requestChoiceTypes(['Missed punch', 'leave', 'Attendance excuse', 'document-wallet', 'follow-up']).filter(type =>
    type === 'document-wallet' ? session.canViewDocuments || session.canManageDocuments : type === 'follow-up' ? session.canManageFollowUp :
    type === 'leave' ? (session.leaveTypes ?? []).length : types.includes(type));
}

function shortcutDetails(type, language, label) {
  if (type === 'document-wallet') return [label('محفظة المستندات', 'Documents', '文档'), 'wallet'];
  if (type === 'follow-up') return [label('مركز المتابعة', 'Follow-up centre', '跟进中心'), null];
  return [requestLabel(type, language), attendancePermissionSubtype(type) ? 'excuse' : shortcutMeta[type]?.[1] ?? requestIcon(type)];
}

export default function Home({session, shortcutAccount, now, punches, busy, onPunch, onOpenTeamAttendance, onOpenRequests, onShortcut, onOpenRequest, onDecide}) {
  const {c, mode, badge} = useTheme();
  const hero = attendanceColors[mode];
  const shortcutInk = mode === 'light' ? c.mint : c.text;
  const st = useStyles();
  const {language, label, rtl} = useLanguage();
  const {type: t, row} = useLayout();
  const firstName = ((rtl ? session.nameAr : session.nameEn) || session.name || '').trim().split(/\s+/u)[0];
  const greeting = (riyadhHour(now) < 12 ? label("صباح الخير،", "Good morning,", "早上好，") : label("مساء الخير،", "Good evening,", "晚上好，")) + (firstName ? ' ' + firstName : '');
  const {elapsed, logs, working, checkoutMissing, absent} = attendanceState(session, now, punches);
  const punchState = session.pendingPunches > 0 ? label('بانتظار المزامنة', 'Pending sync') : checkoutMissing ?
    label('سجل غير مكتمل', 'Incomplete record', '考勤记录不完整') : absent ? label('غياب', 'Absent', '缺勤') : working ? label('في العمل', 'At work', '工作中') : logs?.departure ?
    label('خارج وقت العمل', 'Off duty', '已下班') : logs?.arrival ? label('تم تسجيل الحضور', 'Clock-in recorded') :
    logs ? label('لم تسجل بعد', 'No punch yet', '尚未打卡') : '—';
  const display = value => value?.time ? clock(Date.parse(value.time), session.timeFormat, language) : '—';
  const manager = Boolean(session.canReviewTeam);
  const approvedLeave = approvedTeamLeave(session);
  const pending = pendingTeamRequests(session);
  const approvalCount = session.offlineSnapshot ? session.offlinePendingApprovals : pending.length;
  const summary = session.teamSummary;
  const flexibleOrWindows = (session.punchWindows ?? []).length || session.lastFlexiblePunch;
  const kind = session.timingKind ?? session.nextPunch;
  const closed = checkoutMissing && session.punchAllowed === false;
  const punchLabel = closed ? label('انتهت نافذة الانصراف','Checkout window closed','下班打卡窗口已关闭') : flexibleOrWindows ? (kind === 'out' ? label("تسجيل خروج", "Clock out", "下班打卡") : label("تسجيل حضور", "Clock in", "上班打卡")) : (kind === 'out' ? label("تسجيل الانصراف", "Clock out", "下班打卡") : label("تسجيل البصمة", "Record attendance", "考勤打卡"));
  const storageKey = 'dawamkom-native-shortcuts:' + shortcutAccount;
  const defaults = shortcuts(session);
  const choices = [...new Set([...defaults, ...(session.leaveTypes ?? []), ...requestChoiceTypes(session.attendanceTypes ?? [],session.permissionRequestTypes)])];
  const [saved, setSaved] = React.useState(null);
  const [draft, setDraft] = React.useState(null);
  const [saving, setSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState('');
  React.useEffect(() => {
    let active = true;
    AsyncStorage.getItem(storageKey).then(value => {
      const selected = JSON.parse(value);
      if (active) setSaved({storageKey, selected: Array.isArray(selected) ? selected : null});
    }).catch(() => {
      if (active) setSaved({storageKey, selected: null});
    });
    return () => { active = false; };
  }, [storageKey]);
  const quick = [...new Set(requestChoiceTypes(saved?.storageKey === storageKey ? saved.selected ?? defaults : defaults))]
    .filter(type => choices.includes(type));
  const saveShortcuts = async () => {
    setSaving(true);
    setSaveError('');
    try {
      await AsyncStorage.setItem(storageKey, JSON.stringify(draft));
      setSaved({storageKey, selected: draft});
      setDraft(null);
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  };
  const scroller = React.useRef(null);
  const [shortcutViewportWidth, setShortcutViewportWidth] = React.useState(0);
  return <View>
    <Text accessibilityRole="header" style={t(21, 700, c.text, {lineHeight: 27.3})}>{greeting}</Text>
    <Text style={[t(13, 400, c.muted, {lineHeight: 19.5}), {marginTop: 2}]}>{weekdayOf(session.today, language) + ' ' + dateText(session.today)}</Text>

    <Gradient from={hero.from} to={hero.to} angle={135} radius={20} style={st.card}>
      <View style={[st.cardHead, row]}>
        <Text style={t(16, 700)}>{label("حضوري اليوم", "My attendance today", "今日考勤")}</Text>
        <View style={st.pill}><Text style={t(11, 700, hero.status, {lineHeight: 16.5})}>{punchState}</Text></View>
      </View>
      <Text style={[st.timer, {textAlign: rtl ? "right" : "left"}]}>{hhmm(Math.floor((now + 3 * 3600000) / 60000) % 1440)}</Text>
      {(session.scheduledPeriods ?? []).map((period, i) => <View key={i} style={[st.period, row]}>
        <Text style={t(13, 700, c.soft, {lineHeight: 19})}>{period.name}</Text>
        <Text style={t(14, 400, c.muted, {lineHeight: 19})}>{clockRange(period.start, period.end, session.timeFormat, language)}</Text>
      </View>)}
      <View style={[st.totals, row]}>
        {[[label("الحضور", "Clock-in", "上班"), display(logs?.arrival), logs?.notices?.arrival], [label("الانصراف", "Clock-out", "下班"), display(logs?.departure), logs?.notices?.departure], [label("ساعات العمل", "Hours worked", "工作时长"), checkoutMissing && !elapsed ? '—' : hhmm(elapsed)]].map(([name, value, notice]) =>
          <View key={name} style={st.total}>
            <Text style={t(10, 400, c.soft, {lineHeight: 14})}>{name}</Text>
            <Text style={[t(16, 700, c.text, {lineHeight: 24}), {marginTop: 3}]}>{value}</Text>
            {notice?.status === 'pending' && <Text style={t(11, 400, c.soft)}>
              {label('بانتظار المزامنة', 'Pending sync')}{clock(notice.capturedAt, session.timeFormat, language) !== value ? ' · ' + clock(notice.capturedAt, session.timeFormat, language) : ''}
            </Text>}
            {notice?.status === 'corrected' && <Text style={t(11, 400, c.soft)}>
              {label('عدّل النظام الوقت من ', 'Time adjusted from ') + clock(notice.capturedAt, session.timeFormat, language) + label(' إلى ', ' to ') + clock(notice.time, session.timeFormat, language)}
            </Text>}
          </View>)}
      </View>
      {Object.entries(logs?.notices ?? {}).filter(([, notice]) => notice.status === 'rejected').map(([key, notice]) =>
        <Text key={key} accessibilityLiveRegion="polite" style={t(13, 650, mode === 'light' ? badge.red[1] : '#ffd2cf')}>
          {(key === 'arrival' ? label('حضور', 'Clock-in') : label('انصراف', 'Clock-out')) + ' · ' + dateText(notice.capturedAt) + ' · ' + clock(notice.capturedAt, session.timeFormat, language) + ' — ' + label(...queuedPunchRejection(notice.error))}
        </Text>)}
      <Pressable accessibilityRole="button" disabled={busy || closed} onPress={onPunch} style={({pressed}) => [st.punch, row, (pressed || busy || closed) && {opacity: 0.75}]}>
        <View style={st.punchHighlight}/>
        <Image source={fingerprint} style={st.fingerprint}/>
        <Text style={t(16, 700, c.white, {lineHeight: 24})}>{punchLabel}</Text>
      </Pressable>
    </Gradient>

    {manager && <View style={[st.metrics, row]}>
      {[[summary?.staff, label("موظفًا", "Employees", "员工")], [summary?.present, label("سجّلوا حضورًا", "Clocked in", "已打卡"), onOpenTeamAttendance], [approvalCount, label("بانتظارك", "Awaiting you", "待您处理")]].map(([value, caption, open]) => {
        const body = <>
          <Text style={t(13, 700, c.muted, {lineHeight: 19, textAlign: 'center', textDecorationLine: open ? 'underline' : 'none'})}>{caption}</Text>
          <Text style={t(24, 700, c.text, {lineHeight: 24, textAlign: 'center'})}>{Number.isFinite(value) ? String(value) : '—'}</Text>
        </>;
        return <View key={caption} style={st.metric}>{open ? <Pressable accessibilityRole="button" onPress={open} style={st.metricInner}>{body}</Pressable> : <View style={st.metricInner}>{body}</View>}</View>;
      })}
    </View>}

    {approvedLeave.length > 0 && <View style={{marginTop: 16}}>
      <View style={[st.headRow, row]}>
        <Text accessibilityRole="header" style={t(18, 700)}>{label('الإجازات المعتمدة', 'Approved leave', '已批准休假')}</Text>
        <Badge tone="neutral" label={String(approvedLeave.reduce((total, {requests}) => total + requests.length, 0))} pill/>
      </View>
      <View style={{gap: 8}}>
        {approvedLeave.map(({staffId, employee, requests}) => <View key={staffId} style={st.leaveCard}>
          {requests.map((request, index) => {
            const type = requestLabel(request.type, language);
            const dateRange = requestDates(request);
            const status = request.date > session.today ? label('قادمة', 'Upcoming', '即将休假') : label('جارية', 'In progress', '正在休假');
            return <Pressable key={request.id} accessibilityRole="button" accessibilityLabel={[employee, type, status, dateRange].join(' · ')}
              onPress={() => onOpenRequest(request)}
              style={({pressed}) => [st.leaveRow, row, index > 0 && st.leaveDivider, pressed && {opacity: 0.85}]}>
              <View style={st.iconBox}><Icon name="cardLeave" size={21} color={c.mint}/></View>
              <View style={{flex: 1}}>
                {index === 0 && <Text style={t(15, 700, c.text, {lineHeight: 22})}>{employee}</Text>}
                <Text style={t(12, 400, c.muted, {lineHeight: 18})}>{type + ' · ' + status}</Text>
                <Text style={t(12, 400, c.muted, {lineHeight: 18})}>{'\u2066' + dateRange + '\u2069'}</Text>
              </View>
              <Text accessible={false} style={t(21, 400, c.mint, {writingDirection: 'ltr'})}>{rtl ? '‹' : '›'}</Text>
            </Pressable>;
          })}
        </View>)}
      </View>
    </View>}

    {manager && <View style={{marginTop: 16}}>
      <SectionHeading title={label("بانتظار اعتمادك", "Awaiting your approval", "待您审批")} action={label("عرض الكل", "View all", "查看全部")} onAction={() => onOpenRequests('team')}/>
      <View style={{marginTop: 24, gap: 10}}>
        {pending.length ? pending.map(request => <ApprovalCard key={request.id} request={request} onOpen={() => onOpenRequest(request, true)} onDecide={onDecide}/>) :
          <View style={st.empty}><Text style={t(14, 400, c.muted, {textAlign: 'center', lineHeight: 21})}>{session.offlineSnapshot && approvalCount !== 0
            ? label("اتصل بالإنترنت لعرض طلبات الموافقة.", "Reconnect to view approval requests.", "请联网查看待审批的申请。")
            : label("لا توجد طلبات بانتظار اعتمادك.", "No requests awaiting your approval.", "暂无待您审批的申请。")}</Text></View>}
      </View>
    </View>}

    <BottomSheet visible={draft !== null} onClose={() => { if (!saving) setDraft(null); }} title={label("إضافة اختصارات", "Add shortcuts", "添加快捷方式")}>
      <ScrollView style={{maxHeight: 320}}>
        {choices.map(type => {
          const selected = draft?.includes(type) ?? false;
          return <Pressable key={type} accessibilityRole="checkbox" accessibilityState={{checked: selected, disabled: saving}}
            disabled={saving} style={[st.shortcutOption, row]}
            onPress={() => setDraft(items => items === null ? items : items.includes(type) ? items.filter(item => item !== type) : [...items, type])}>
            <Text style={t(15, 650)}>{shortcutDetails(type, language, label)[0]}</Text>
            <Text style={t(17, 700, c.mint)}>{selected ? '✓' : '○'}</Text>
          </Pressable>;
        })}
      </ScrollView>
      {saveError ? <Text accessibilityLiveRegion="polite" style={t(13, 650)}>{label('تعذّر حفظ الاختصارات.', 'Could not save shortcuts.', '无法保存快捷方式。')}</Text> : null}
      <Button label={label("حفظ", "Save", "保存")} disabled={saving || draft === null} onPress={saveShortcuts}/>
    </BottomSheet>

    <View style={{marginTop: 22}}>
      <View style={[st.headRow, row]}>
        <Text accessibilityRole="header" style={t(19, 700)}>{label("عمليات سريعة", "Quick actions", "快捷操作")}</Text>
        {choices.length > 0 && saved?.storageKey === storageKey && <IconButton label={label("إضافة اختصارات", "Add shortcuts", "添加快捷方式")} onPress={() => { setSaveError(''); setDraft(quick); }}><Text style={{fontFamily: 'Tajawal_700Bold', fontSize: 25, lineHeight: 25, color: shortcutInk}}>+</Text></IconButton>}
      </View>
      <ScrollView ref={scroller} horizontal showsHorizontalScrollIndicator={false} style={{marginTop: 12}}
        onLayout={event => setShortcutViewportWidth(event.nativeEvent.layout.width)}
        contentContainerStyle={[row, {gap: 7, minWidth: shortcutViewportWidth}]}
        onContentSizeChange={() => { if (rtl) scroller.current?.scrollToEnd({animated: false}); }}>
        {quick.map(type => {
          const [name, icon] = shortcutDetails(type, language, label);
          return <Pressable key={type} accessibilityRole="button" onPress={() => onShortcut(type)} style={({pressed}) => [st.quick, pressed && {opacity: 0.8}]}>
            <View style={st.quickHighlight}/>
            {icon ? <Icon name={icon} size={30} color={shortcutInk}/> : <View style={st.iconBox}><Icon name="cardRequest" size={24} color={c.mint} width={2.4}/></View>}
            <Text style={t(13.3, 700, c.text, {textAlign: 'center', lineHeight: 20})}>{name}</Text>
          </Pressable>;
        })}
      </ScrollView>
    </View>

    <View style={{marginTop: 22}}>
      <View style={[st.headRow, row, {alignItems: 'flex-start'}]}>
        <Text accessibilityRole="header" style={[t(20, 700, c.text, {lineHeight: 29}), {marginTop: 2}]}>{label("طلباتي", "My requests", "我的申请")}</Text>
        <Pressable accessibilityRole="button" onPress={() => onOpenRequests('own')} style={[st.link, {width: 70}]}><Text style={t(12, 400, c.mint, {textAlign: 'center'})}>{label("عرض الكل ‹", "View all ›", "查看全部 ›")}</Text></Pressable>
      </View>
      <View style={{marginTop: 12, gap: 10}}>
        {(session.homeRequests ?? []).slice(0, 3).map(request => <RequestRow key={request.id} request={request} onPress={() => onOpenRequest(request)}/>)}
        {!(session.homeRequests ?? []).length && <View style={st.empty}><Text style={t(14, 400, c.muted, {textAlign: 'center'})}>{session.offlineSnapshot && session.offlineHomeRequestCount !== 0
          ? label("اتصل بالإنترنت لعرض طلباتك.", "Reconnect to view your requests.", "请联网查看您的申请。")
          : label("لا توجد طلبات حالية.", "No current requests.", "暂无申请。")}</Text></View>}
      </View>
    </View>
  </View>;
}

export function RequestRow({request, onPress}) {
  const {c} = useTheme();
  const st = useStyles();
  const {language} = useLanguage();
  const {type: t, row} = useLayout();
  return <Pressable accessibilityRole="button" onPress={onPress} style={({pressed}) => [st.row, row, pressed && {opacity: 0.85}]}>
    <View style={st.iconBox}><Icon name={requestIcon(request.type)} size={24} color={c.mint} width={2.4}/></View>
    <View style={{flex: 1, marginRight: 10, marginLeft: 10}}>
      <Text numberOfLines={1} style={t(14, 700, c.text, {lineHeight: 21})}>{requestLabel(request.type, language, request.excuseType) + (request.periodName ? ' · ' + request.periodName : '')}</Text>
      <Text numberOfLines={1} style={[t(12, 400, c.muted, {lineHeight: 17}), {marginTop: 5}]}>{requestDates(request)}</Text>
    </View>
    <Badge status={request.status} label={requestStatus(request.status, language)}/>
  </Pressable>;
}

const useStyles = createThemedStyles((c, mode) => ({
  shortcutOption: {minHeight: 44, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8},
  card: {marginTop: 16, padding: 16, gap: 10},
  cardHead: {flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', height: 25},
  pill: {backgroundColor: attendanceColors[mode].pill, borderRadius: 16, paddingHorizontal: 9, paddingVertical: 4},
  timer: {fontFamily: 'Inter_700Bold', fontSize: 34, lineHeight: 34, color: attendanceColors[mode].clock, textAlign: 'right', writingDirection: 'ltr'},
  period: {flexDirection: 'row-reverse', alignItems: 'center', gap: 5},
  totals: {flexDirection: 'row-reverse', gap: 7},
  total: {flex: 1, backgroundColor: attendanceColors[mode].total, borderRadius: 11, paddingVertical: 6, paddingHorizontal: 8},
  punch: {height: 54, borderRadius: 13, backgroundColor: attendanceColors[mode].button, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 10, overflow: 'hidden'},
  punchHighlight: {position: 'absolute', top: 0, left: 0, right: 0, height: 1, backgroundColor: 'rgba(255,255,255,0.14)'},
  fingerprint: {width: 30, height: 30, tintColor: '#ffffff'},
  metrics: {marginTop: 16, flexDirection: 'row-reverse', gap: 10},
  metric: {flex: 1, height: 78, backgroundColor: c.panel, borderWidth: 1, borderColor: c.line, borderRadius: 13, paddingVertical: 9, paddingHorizontal: 2},
  metricInner: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: 5},
  empty: {borderWidth: 1, borderStyle: 'dashed', borderColor: c.line, backgroundColor: c.panel, borderRadius: 16, padding: 16, minHeight: 74, justifyContent: 'center'},
  headRow: {flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', minHeight: 44},
  link: {minHeight: 44, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center'},
  quick: {width: 112, height: 94, backgroundColor: c.panel, borderWidth: 1, borderColor: c.quickBorder, borderRadius: 13,
    paddingVertical: 8, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', gap: 8, overflow: 'hidden'},
  quickHighlight: {position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 12, borderTopWidth: 2, borderTopColor: attendanceColors[mode].shortcutEdge},
  iconBox: {width: 34, height: 34, borderRadius: 10, backgroundColor: c.inset, alignItems: 'center', justifyContent: 'center'},
  row: {flexDirection: 'row-reverse', alignItems: 'center', backgroundColor: c.panel, borderWidth: 1, borderColor: c.line, borderRadius: 15, padding: 12},
  leaveCard: {backgroundColor: c.panel, borderWidth: 1, borderColor: c.line, borderRadius: 15},
  leaveRow: {alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 12, minHeight: 54},
  leaveDivider: {borderTopWidth: 1, borderTopColor: c.line},
}));
