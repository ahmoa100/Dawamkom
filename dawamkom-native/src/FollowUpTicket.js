import React, {useCallback, useEffect, useRef, useState} from 'react';
import {AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View} from 'react-native';
import Svg, {Path} from 'react-native-svg';
import {employeeRequest} from '../api';
import {Button} from './cards';
import {DateField, Field, Select} from './fields';
import {clock24, dateText} from './format';
import {openFollowUpAttachment, pickFollowUpAttachment, postFollowUpComment} from './follow-up-files';
import {useLanguage} from './language';
import {createThemedStyles, useLayout, useTheme} from './theme';

const orderByTime = (a, b) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0);
const timeText = at => Number.isFinite(Date.parse(at)) ? clock24(Date.parse(at)) : '';
const localized = (arabic, english, language) => language === 'ar' ? arabic || english : english || arabic;

function Clip({color, size = 20}) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none"><Path d="m9 13 6.1-6.1a2.2 2.2 0 0 1 3.1 3.1L10 18.2a4.4 4.4 0 0 1-6.2-6.2l9.5-9.5a5.8 5.8 0 0 1 8.2 8.2l-9.6 9.6" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"/></Svg>;
}

function HistoryEntry({entry, last, statusLabels}) {
  const {c} = useTheme();
  const {label, language} = useLanguage();
  const {type: t, row} = useLayout();
  const s = useStyles();
  const titles = {
    details: label('تحديث التفاصيل', 'Details updated'), received: label('استلام التذكرة', 'Ticket received'),
    comment: label('إضافة تعليق أو مرفق', 'Comment or attachment added'), 'comment-deleted': label('حذف تعليق', 'Comment deleted'),
    'delivery-submitted': label('تسليم المهمة', 'Task submitted'), 'delivery-approved': label('اعتماد التسليم', 'Delivery approved'),
    'close-ticket': label('إغلاق التذكرة', 'Ticket closed'), 'request-close': label('طلب إغلاق التذكرة', 'Closure requested'),
    'cancel-close': label('إلغاء طلب الإغلاق', 'Closure request cancelled'), 'approve-close': label('اعتماد الإغلاق', 'Closure approved'),
    'reject-close': label('رفض الإغلاق', 'Closure declined'),
  };
  const from = entry.from ?? {}, to = entry.to ?? {}, changes = [];
  const assignee = value => localized(value.assigneeName, value.assigneeNameEn, language) ||
    (value.assigneeId ? label('اسم غير متاح', 'Name unavailable') : label('غير مسند', 'Unassigned'));
  for (const [key, caption, format] of [
    ['status', label('الحالة', 'Status'), v => statusLabels[v.status] || v.status || '—'],
    ['assigneeId', label('المسؤول', 'Assignee'), assignee],
    ['dueOn', label('موعد الإنجاز', 'Due date'), v => dateText(v.dueOn) || '—'],
    ['reminderOn', label('التذكير', 'Reminder'), v => dateText(v.reminderOn) || '—'],
  ]) {
    if (Object.hasOwn(from, key) && Object.hasOwn(to, key) && from[key] !== to[key]) {
      changes.push(caption + ' · ' + format(from) + label(' إلى ', ' to ') + format(to));
    }
  }
  const actor = localized(entry.actorName, entry.actorNameEn, language);
  return <View style={[row, s.event]}>
    <View style={s.rail}>{!last && <View style={s.line}/>}<View style={s.dot}/></View>
    <View style={s.eventBody}>
      <Text style={t(15, 700)}>{titles[entry.type] || label('تحديث التذكرة', 'Ticket updated')}</Text>
      <Text style={t(12, 500, c.muted)}>{[actor, dateText(entry.at), timeText(entry.at)].filter(Boolean).join(' · ')}</Text>
      {changes.map(change => <Text key={change} style={t(13, 400, c.text)}>{change}</Text>)}
      {entry.note ? <Text style={t(13, 400)}>{entry.note}</Text> : null}
    </View>
  </View>;
}

export default function FollowUpTicket({workspace, ticket, staffId, branches, statusLabels, onChange}) {
  const {c, mode, badge} = useTheme();
  const {label, language, rtl} = useLanguage();
  const {type: t, row, text} = useLayout();
  const s = useStyles();
  const [tab, setTab] = useState('comments'), [detail, setDetail] = useState(null), [edit, setEdit] = useState(null);
  const [message, setMessage] = useState(''), [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [needsReload, setNeedsReload] = useState(false);
  const [accessLost, setAccessLost] = useState(false);
  const mounted = useRef(false), running = useRef(false), sequence = useRef(0);
  const conversation = useRef(null), atLatest = useRef(true), shouldScroll = useRef(true), latestId = useRef(null);
  const refresh = useCallback(async () => {
    const seq = ++sequence.current;
    const data = await employeeRequest(workspace, 'follow-up/tickets?itemId=' + encodeURIComponent(ticket.id));
    if (!mounted.current || seq !== sequence.current) return;
    if (data.status === 403 || data.status === 404) {
      setAccessLost(true); setDetail(null); setEdit(null); setMessage(''); setFile(null); setNeedsReload(false);
      return;
    }
    if (!data.ok) throw Error('read');
    setAccessLost(false);
    setDetail(data);
    setNeedsReload(false);
  }, [workspace.prefix, ticket.id]);
  useEffect(() => {
    mounted.current = true;
    const update = () => {
      if (running.current) return;
      refresh().catch(() => { if (mounted.current) setNeedsReload(true); });
    };
    update();
    const timer = setInterval(() => { if (AppState.currentState === 'active') update(); }, 20000);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') update(); });
    return () => { mounted.current = false; sequence.current++; clearInterval(timer); subscription.remove(); };
  }, [refresh]);

  const run = async action => {
    if (running.current) return;
    running.current = true;
    sequence.current++;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (e) { if (mounted.current) setError(e.code || 'failed'); }
    finally { running.current = false; if (mounted.current) setBusy(false); }
  };
  const comments = React.useMemo(() => [...(detail?.comments ?? [])].sort(orderByTime), [detail]);
  const history = React.useMemo(() => [...(detail?.events ?? [])].sort((a,b) => orderByTime(b,a)), [detail]);
  const scrollLatest = () => {
    if (!shouldScroll.current) return;
    requestAnimationFrame(() => {
      if (shouldScroll.current && conversation.current) {
        conversation.current.scrollToEnd({animated: false});
        shouldScroll.current = false;
      }
    });
  };
  const lastId = comments.at(-1)?.id;
  useEffect(() => {
    if (tab === 'comments' && lastId !== latestId.current) {
      latestId.current = lastId;
      if (atLatest.current) { shouldScroll.current = true; scrollLatest(); }
    }
  }, [tab, lastId]);
  const openTab = next => {
    if (next !== tab) { shouldScroll.current = true; atLatest.current = true; setTab(next); }
  };
  const afterSave = async () => {
    try { await refresh(); }
    catch { if (mounted.current) setNeedsReload(true); }
    await onChange();
  };
  const write = (action, body) => run(async () => {
    const result = await employeeRequest(workspace, 'follow-up/' + action, {itemId: ticket.id, ...body});
    if (!result.ok) { if (mounted.current) setNeedsReload(true); throw Error('write'); }
    if (mounted.current) setEdit(null);
    await afterSave();
  });
  const openEdit = () => run(async () => {
    const data = await employeeRequest(workspace, 'follow-up/options?itemId=' + encodeURIComponent(ticket.id));
    if (!data.ok) throw Error('options');
    if (mounted.current) setEdit({...data, status: detail?.ticketStatus || ticket.status, dueOn: data.dueOn || '', assigneeId: data.assigneeId || ''});
  });
  const send = () => run(async () => {
    const result = await postFollowUpComment(workspace, {itemId: ticket.id, expectedVersion: detail.version, text: message.trim(), attachment: file});
    if (!result.ok) { if (mounted.current) setNeedsReload(true); throw Error('comment'); }
    if (mounted.current) { setMessage(''); setFile(null); atLatest.current = true; shouldScroll.current = true; }
    await afterSave();
  });
  const pick = () => run(async () => {
    const asset = await pickFollowUpAttachment();
    if (mounted.current && asset) setFile(asset);
  });
  const name = person => localized(person?.name, person?.nameEn, language);
  const assignedId = detail && Object.hasOwn(detail, 'assigneeId') ? detail.assigneeId : ticket.assigneeId;
  const directoryPerson = branches.flatMap(branch => branch.assignees ?? []).find(person => person.id === assignedId);
  const assigneeName = localized(detail?.assigneeName, detail?.assigneeNameEn, language) || name(directoryPerson) ||
    (assignedId ? label('اسم غير متاح', 'Name unavailable') : label('غير مسند', 'Unassigned'));
  const status = detail?.ticketStatus || ticket.status;
  const due = detail && Object.hasOwn(detail, 'dueOn') ? detail.dueOn : ticket.dueOn;
  const blocked = !detail || needsReload || busy;
  const canEdit = ticket.editable && status !== 'completed';
  const errors = {
    unsupportedAttachment: label('اختر ملف PDF أو صورة بصيغة PNG أو JPEG.', 'Choose a PDF, PNG or JPEG file.'),
    attachmentTooLarge: label('الحد الأقصى للمرفق ٢ ميجابايت.', 'Attachments must be 2 MB or smaller.'),
  };
  const feedback = (error || needsReload) && <View style={s.feedback}>
    <Text accessibilityLiveRegion="polite" style={t(13, 500, badge.red[1])}>{errors[error] || label('تعذّر إكمال الإجراء. حاول مرة أخرى.', 'Could not complete the action. Try again.')}</Text>
    {needsReload && <Button label={label('تحديث التذكرة', 'Refresh ticket')} disabled={busy} onPress={() => run(async () => { await refresh(); if (mounted.current) setEdit(null); })}/>}
  </View>;
  if (accessLost) return <Text accessibilityLiveRegion="polite" style={[t(15, 500, c.muted), s.empty]}>{label('لم تعد هذه التذكرة متاحة.', 'This ticket is no longer available.')}</Text>;
  if (edit) return <ScrollView style={s.flex} contentContainerStyle={s.editForm} keyboardShouldPersistTaps="handled">
    <Text accessibilityRole="header" style={t(17, 700)}>{label('تعديل التفاصيل', 'Edit details')}</Text>
    <Field label={label('المسؤول', 'Assignee')}><Select label={label('المسؤول', 'Assignee')} value={edit.assigneeId}
      options={(edit.assignees ?? []).map(p => ({value: p.id, label: name(p)}))}
      placeholder={label('غير مسند', 'Unassigned')} disabled={busy || ticket.kind === 'document'} onChange={assigneeId => setEdit({...edit, assigneeId})}/></Field>
    <Field label={label('موعد الإنجاز', 'Due date')}><DateField label={label('موعد الإنجاز', 'Due date')} value={edit.dueOn} onChange={dueOn => setEdit({...edit, dueOn})}/></Field>
    <Field label={label('الحالة', 'Status')}><Select label={label('الحالة', 'Status')} value={edit.status} disabled={busy}
      options={Object.entries(statusLabels).filter(([key]) => key !== 'completed' || ticket.canClose !== false)
        .map(([value, caption]) => ({value, label: caption}))} onChange={status => setEdit({...edit, status})}/></Field>
    {edit.deliveryPending && <Text style={t(13, 500, c.muted)}>{label('بانتظار اعتماد التسليم', 'Awaiting delivery approval')}</Text>}
    {edit.canSubmitDelivery && <Button label={label('تسليم المهمة', 'Submit task')} disabled={busy} onPress={() => write('tickets', {operation: 'submit-delivery', expectedVersion: edit.version})}/>}
    {edit.canApproveDelivery && <Button label={label('اعتماد التسليم', 'Approve delivery')} disabled={busy} onPress={() => write('tickets', {operation: 'approve-delivery', expectedVersion: edit.version})}/>}
    {feedback}
    <Button tone="primary" label={label('حفظ', 'Save')} disabled={busy || needsReload} onPress={() => write('tickets', {
      operation: 'details', expectedVersion: edit.version, assigneeId: edit.assigneeId || null, dueOn: edit.dueOn || null, status: edit.status})}/>
    <Button label={label('رجوع', 'Back')} disabled={busy} onPress={() => setEdit(null)}/>
  </ScrollView>;
  const editableValue = (caption, value) => canEdit ? <Pressable accessibilityRole="button" disabled={blocked}
    accessibilityLabel={label('تعديل ', 'Edit ') + caption + ' · ' + value} onPress={openEdit} style={[row, s.value]}>
    <Text style={t(15, 700)}>{value}</Text><Text style={t(16, 500, c.muted)}>{rtl ? '‹' : '›'}</Text>
  </Pressable> : <Text style={t(15, 700)}>{value}</Text>;
  return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.flex}>
    <View style={s.meta}>
      <View style={[row, s.summaryLine]}>
        <Text style={t(12, 700, c.muted)}>{detail?.number || ticket.number}</Text>
        {canEdit ? <Pressable accessibilityRole="button" accessibilityLabel={label('تعديل الحالة', 'Edit status')} disabled={blocked}
          onPress={openEdit} style={s.statusTarget}><Text style={[t(12, 700, ticket.overdue ? badge.red[1] : c.mint), s.status]}>
            {(ticket.overdue ? label('متأخرة', 'Overdue') : statusLabels[status]) + (rtl ? '  ‹' : '  ›')}</Text></Pressable>
          : <Text style={[t(12, 700, ticket.overdue ? badge.red[1] : c.mint), s.status]}>{ticket.overdue ? label('متأخرة', 'Overdue') : statusLabels[status]}</Text>}
        <View style={s.flex}/>
        {status === 'new' && assignedId === staffId && <Button label={label('استلام', 'Receive')} disabled={blocked}
          onPress={() => write('receive', {expectedVersion: detail.version})}/>}
      </View>
      <View style={[row, s.summaryLine]}>
        <View style={s.metaColumn}><Text style={t(12, 500, c.muted)}>{label('المسؤول', 'Assignee')}</Text>
          {editableValue(label('المسؤول', 'assignee'), assigneeName)}</View>
        <View style={s.metaColumn}><Text style={t(12, 500, c.muted)}>{label('موعد الإنجاز', 'Due date')}</Text>
          {editableValue(label('موعد الإنجاز', 'due date'), dateText(due) || '—')}</View>
      </View>
    </View>
    <View accessibilityRole="tablist" style={[s.tabs, row]}>{[
      ['comments', label('التعليقات والمرفقات', 'Comments and attachments')], ['history', label('سجل التغييرات', 'Change history')],
    ].map(([key, title]) => <Pressable key={key} accessibilityRole="tab" aria-selected={tab === key} accessibilityState={{selected: tab === key}}
      onPress={() => openTab(key)} style={[s.tab, tab === key && s.selectedTab]}>
      <Text style={t(14, 700, tab === key ? c.mint : c.muted, {textAlign: 'center'})}>{title}</Text>
    </Pressable>)}</View>
    {feedback}
    {!detail && !needsReload && <Text style={[t(14, 400, c.muted), s.empty]}>{label('جارٍ التحميل…', 'Loading…')}</Text>}
    {detail && (tab === 'history' ? <ScrollView key="history" style={s.flex} contentContainerStyle={s.history}>
      {history.map((entry, i) => <HistoryEntry key={entry.id || i} entry={entry} last={i === history.length - 1} statusLabels={statusLabels}/>)}
      {!history.length && <Text style={t(14, 400, c.muted)}>{label('لا توجد تغييرات مسجلة.', 'No changes recorded.')}</Text>}
    </ScrollView> : <>
      <ScrollView key="comments" ref={conversation} style={s.flex} contentContainerStyle={s.messages} keyboardShouldPersistTaps="handled"
        onLayout={scrollLatest} onContentSizeChange={scrollLatest} scrollEventThrottle={48}
        onScroll={event => { const {contentOffset, contentSize, layoutMeasurement} = event.nativeEvent;
          atLatest.current = contentSize.height - layoutMeasurement.height - contentOffset.y < 48; }}>
        {comments.map((item, i) => {
          const own = item.by === staffId;
          const who = localized(item.actorName, item.actorNameEn, language) || (own ? label('أنت', 'You') : label('اسم غير متاح', 'Name unavailable'));
          return <React.Fragment key={item.id}>
            {dateText(item.at) !== dateText(comments[i-1]?.at) && <Text style={t(12, 500, c.muted, {textAlign: 'center'})}>{dateText(item.at)}</Text>}
            <View style={[s.bubble, own ? s.myBubble : s.otherBubble]}>
              <Text style={t(13, 700, own ? c.mint : c.text)}>{who}</Text>
              {item.text ? <Text selectable style={t(15, 400)}>{item.text}</Text> : null}
              {item.attachment && <Pressable accessibilityRole="button" accessibilityLabel={label('فتح المرفق ', 'Open attachment ') + item.attachment.name}
                disabled={busy} onPress={() => run(() => openFollowUpAttachment(workspace, ticket.id, item))} style={[row, s.attachment]}>
                <Clip color={c.mint} size={17}/><Text style={[t(13, 700, c.mint), s.shrink]}>{item.attachment.name}</Text>
              </Pressable>}
              <Text style={t(11, 500, c.muted)}>{timeText(item.at)}</Text>
            </View>
          </React.Fragment>;
        })}
        {!comments.length && <Text style={[t(14, 400, c.muted), s.empty]}>{label('لا توجد تعليقات أو مرفقات.', 'No comments or attachments.')}</Text>}
      </ScrollView>
      {detail.canReply && <View style={s.composer}>
        {file && <View style={[row, s.pendingFile]}><Clip color={c.mint} size={16}/><Text style={[t(13, 500), s.flex]}>{file.name}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={label('إزالة المرفق', 'Remove attachment')} disabled={busy} onPress={() => setFile(null)} style={s.touch}>
            <Text style={t(20, 500, c.muted)}>×</Text></Pressable></View>}
        <View style={[row, s.composeLine]}>
          <Pressable accessibilityRole="button" accessibilityLabel={label('إضافة مرفق', 'Add attachment')} disabled={blocked} onPress={pick} style={s.touch}><Clip color={c.mint}/></Pressable>
          <TextInput accessibilityLabel={label('اكتب تعليقًا', 'Write a comment')} placeholder={label('اكتب تعليقًا…', 'Write a comment…')}
            placeholderTextColor={c.muted} value={message} onChangeText={setMessage} multiline editable={!busy} maxLength={2000} keyboardAppearance={mode}
            style={[t(15), s.input, text]}/>
          <Pressable accessibilityRole="button" accessibilityState={{disabled: blocked || (!message.trim() && !file)}} disabled={blocked || (!message.trim() && !file)}
            onPress={send} style={[s.send, (blocked || (!message.trim() && !file)) && s.disabledSend]}>
            <Text style={t(14, 700, blocked || (!message.trim() && !file) ? c.muted : c.onAccent)}>{label('إرسال', 'Send')}</Text>
          </Pressable>
        </View>
      </View>}
    </>)}
  </KeyboardAvoidingView>;
}

const useStyles = createThemedStyles(c => ({
  flex: {flex: 1, minHeight: 0}, shrink: {flexShrink: 1},
  meta: {gap: 4, paddingTop: 3, paddingBottom: 12}, summaryLine: {alignItems: 'center', gap: 8, minHeight: 40},
  metaColumn: {flex: 1}, status: {borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: c.subtle},
  statusTarget: {minHeight: 44, justifyContent: 'center'}, value: {minHeight: 44, alignItems: 'center', gap: 6},
  tabs: {borderBottomWidth: 1, borderColor: c.line}, tab: {flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, paddingVertical: 6, borderBottomWidth: 2, borderBottomColor: 'transparent'},
  selectedTab: {borderBottomColor: c.mint},
  messages: {gap: 9, paddingVertical: 12, direction: 'ltr'}, bubble: {maxWidth: '87%', paddingVertical: 7, paddingHorizontal: 12, gap: 3, borderWidth: 1, borderColor: c.line, borderRadius: 14},
  otherBubble: {alignSelf: 'flex-start', backgroundColor: c.panel, borderBottomLeftRadius: 4},
  myBubble: {alignSelf: 'flex-end', backgroundColor: c.subtle, borderBottomRightRadius: 4},
  attachment: {minHeight: 44, alignItems: 'center', gap: 6}, empty: {paddingVertical: 12},
  history: {paddingTop: 18, paddingBottom: 10}, event: {gap: 9}, rail: {width: 16, alignItems: 'center', alignSelf: 'stretch'},
  dot: {marginTop: 6, width: 11, height: 11, borderRadius: 6, borderWidth: 2, borderColor: c.mint, backgroundColor: c.panel},
  line: {position: 'absolute', width: 2, top: 12, bottom: -9, backgroundColor: c.line}, eventBody: {flex: 1, gap: 2, paddingBottom: 16},
  composer: {borderTopWidth: 1, borderColor: c.line, paddingTop: 8, gap: 4}, composeLine: {alignItems: 'flex-end', gap: 5},
  touch: {width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center'},
  input: {flex: 1, minWidth: 0, minHeight: 44, maxHeight: 88, borderRadius: 10, borderWidth: 1, borderColor: c.line, backgroundColor: c.panel, paddingVertical: 8, paddingHorizontal: 9, textAlignVertical: 'center'},
  send: {minHeight: 44, minWidth: 55, borderRadius: 10, backgroundColor: c.mint, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7},
  disabledSend: {backgroundColor: c.subtle}, pendingFile: {alignItems: 'center', gap: 6}, feedback: {gap: 4, paddingVertical: 4}, editForm: {gap: 12, paddingVertical: 12},
}));
