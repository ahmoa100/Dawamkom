import {useLanguage} from './language';
import React from 'react';
import {Pressable, Text, TextInput, View} from 'react-native';
import {createThemedStyles, useLayout, useTheme} from './theme';
import {Badge} from './ui';
import {requestDates} from './format';
import {requestLabel, requestStatus} from './labels';

export function shortName(value) {
  const name = String(value ?? '').trim();
  const words = name.split(/\s+/);
  return words.length > 2 ? words[0] + ' ' + words.at(-1) : name;
}

// .button (primary / secondary) as the website draws it: 44 px tall, 12 px corners, 16 px semibold label.
export function Button({label, onPress, tone = 'secondary', style, textStyle, disabled, accessibilityLabel}) {
  const {c, mode} = useTheme();
  const st = useStyles();
  const {type: t} = useLayout();
  const primary = mode === 'light' ? c.mint : '#80c8a9';
  const look = tone === 'primary' ? {backgroundColor: primary, borderColor: primary} :
    tone === 'teal' ? {backgroundColor: c.teal, borderColor: 'transparent'} : {backgroundColor: c.panel, borderColor: c.line};
  const color = tone === 'primary' ? (mode === 'light' ? c.onAccent : '#102b26') : tone === 'teal' ? c.white : c.text;
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} disabled={disabled} onPress={onPress}
    style={({pressed}) => [st.button, look, (pressed || disabled) && {opacity: 0.8}, style]}>
    <View style={st.highlight}/>
    <Text style={[t(16, 650, color, {textAlign: 'center', lineHeight: 24}), textStyle]}>{label}</Text>
  </Pressable>;
}

// managerApprovalCard(): a pending request with اعتماد / رفض underneath.
export function ApprovalCard({request, onOpen, onDecide, ownName}) {
  const {c} = useTheme();
  const st = useStyles();
  const {label: translate, language} = useLanguage();
  const {type: t, row, text} = useLayout();
  const own = Boolean(ownName);
  const title = requestLabel(request.type, language, request.excuseType);
  const name = own ? ownName : request.employee;
  const time = request.excuseTime || request.proposedIn || request.proposedOut;
  return <View style={st.card}>
    <Pressable accessibilityRole="button" onPress={onOpen} style={({pressed}) => pressed && {opacity: 0.85}}>
      <View style={[st.top, row]}>
        <View style={[st.person, row]}>
          <View style={st.initial}><Text style={t(18, 400, c.mint, {textAlign: 'center', lineHeight: 27})}>{Array.from(String(name ?? '').trim())[0] ?? '•'}</Text></View>
          <View>
            <Text numberOfLines={1} style={t(14, 700)}>{shortName(name || title)}</Text>
            <Text numberOfLines={1} style={[t(11.67, 400, c.muted, {lineHeight: 16}), {marginTop: 3}]}>{title}</Text>
          </View>
        </View>
        <Badge tone={request.status === 'Pending' ? 'amber' : 'neutral'} label={own ? requestStatus(request.status, language) : translate("قيد المراجعة", "Pending", "待审批")} small/>
      </View>
      <Text style={[t(16, 700, c.text, {lineHeight: 24}), {marginTop: 10, marginBottom: 5}]}>{requestDates(request)}</Text>
      {time ? <Text style={t(12, 400, c.muted, {lineHeight: 17})}>{translate("الوقت المطلوب: ", "Requested time: ", "申请时间：") + time}</Text> : null}
      {request.note ? <Text style={[st.note, text]}>{request.note}</Text> : null}
    </Pressable>
    {!own && <ApprovalActions request={request} onDecide={onDecide} approveLabel={translate("اعتماد", "Approve", "批准")} style={{marginTop: 8}}/>}
  </View>;
}

// teamApprovalActions(): approve, or reject with an optional comment for the employee.
export function ApprovalActions({request, onDecide, approveLabel, style}) {
  const st = useStyles();
  const {label: translate} = useLanguage();
  const {type: t, row, text} = useLayout();
  const [rejecting, setRejecting] = React.useState(false);
  const [note, setNote] = React.useState('');
  return <View style={style}>
    <View style={[st.actions, row]}>
      <Button tone="primary" label={approveLabel ?? translate('موافقة', 'Approve', '批准')} style={{flex: 1}} onPress={() => onDecide(request, 'Approved')}/>
      <Button label={translate("رفض", "Decline", "拒绝")} style={{flex: 1}} onPress={() => setRejecting(open => !open)}/>
    </View>
    {rejecting && <View style={st.rejectForm}>
      <Text style={t(14, 650)}>{translate("تعليق للموظف (اختياري)", "Comment for the employee (optional)", "给员工的说明（可选）")}</Text>
      <TextInput multiline numberOfLines={3} maxLength={2000} value={note} onChangeText={setNote} autoFocus style={[st.textarea, text]}/>
      <View style={[st.actions, row]}>
        <Button tone="primary" label={translate("تأكيد الرفض", "Confirm decline", "确认拒绝")} style={{flex: 1}} onPress={() => onDecide(request, 'Declined', note.trim())}/>
        <Button label={translate("إلغاء", "Cancel", "取消")} style={{flex: 1}} onPress={() => setRejecting(false)}/>
      </View>
    </View>}
  </View>;
}

// A decided team request: name, type badge, "date · status", and the note.
export function HistoryCard({request, onOpen}) {
  const {c} = useTheme();
  const st = useStyles();
  const {language} = useLanguage();
  const {type: t, row, text} = useLayout();
  return <View style={st.card}>
    <Pressable accessibilityRole="button" onPress={onOpen} style={({pressed}) => [st.compact, pressed && {opacity: 0.85}]}>
      <View style={[st.compactTop, row]}>
        <Text numberOfLines={1} style={[t(14, 700), {flex: 1}]}>{shortName(request.employee)}</Text>
        <Badge tone="neutral" label={requestLabel(request.type, language, request.excuseType)} pill/>
      </View>
      <Text numberOfLines={1} style={[t(12, 400, c.text, {lineHeight: 17}), {marginTop: 5}]}>{[requestDates(request), requestStatus(request.status, language)].filter(Boolean).join(' · ')}</Text>
    </Pressable>
    {request.note ? <Text style={[st.note, text]}>{request.note}</Text> : null}
  </View>;
}

const useStyles = createThemedStyles((c) => ({
  button: {minHeight: 44, borderRadius: 12, borderWidth: 1, paddingVertical: 8, paddingHorizontal: 13, alignItems: 'center', justifyContent: 'center', overflow: 'hidden'},
  highlight: {position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 11, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.14)'},
  card: {backgroundColor: c.panel, borderWidth: 1, borderColor: c.line, borderRadius: 15, padding: 12},
  top: {flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 10, height: 40},
  person: {flexDirection: 'row-reverse', alignItems: 'center', gap: 8, flexShrink: 1},
  initial: {width: 32, height: 32, borderRadius: 16, backgroundColor: c.inset, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center'},
  note: {marginTop: 8, padding: 8, borderRadius: 10, backgroundColor: c.page, overflow: 'hidden',
    fontFamily: 'Tajawal_400Regular', fontSize: 13, lineHeight: 19.5, color: c.text, textAlign: 'right', writingDirection: 'rtl'},
  actions: {flexDirection: 'row-reverse', gap: 8},
  rejectForm: {marginTop: 10, gap: 8},
  textarea: {minHeight: 80, borderWidth: 1, borderColor: c.line, borderRadius: 8, backgroundColor: c.inset, color: c.text, padding: 10,
    fontFamily: 'Tajawal_400Regular', fontSize: 16, textAlign: 'right', writingDirection: 'rtl', textAlignVertical: 'top'},
  compact: {paddingVertical: 8, paddingHorizontal: 10, minHeight: 65},
  compactTop: {flexDirection: 'row-reverse', alignItems: 'center', gap: 7, height: 27},
}));
