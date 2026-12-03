import React from 'react';
import {AccessibilityInfo, ActivityIndicator, Animated, Easing, Image, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, useWindowDimensions, View} from 'react-native';
import {origin, request} from '../api';
import {assignedScrumTasks} from './scrum-tasks.mjs';
import {c, useLayout} from './theme';
import {Icon} from './icons';
import {BottomSheet} from './fields';
import {Button} from './cards';
import {languages, languageNames, useLanguage} from './language';
import {dateText} from './format';
import {confirmFace, faceIdAvailable, faceIdEnabled, setFaceId} from './faceid';
import {savedLogin} from './Login';
import WorkTools from './WorkTools';
import LeaveDetails, {AccountPageHeader, availableLeave} from './LeaveDetails';

// المزيد (manager-preview-more-grid): a 2×2 grid of cards, and الإعدادات opens حسابي.
const jobTitles = {'General Manager': 'مدير عام', Manager: 'مدير', Employee: 'موظف', Supervisor: 'مشرف'};
const days = (n, language) => Number.isFinite(n) ? new Intl.NumberFormat(language, {style: 'unit', unit: 'day', unitDisplay: 'long', maximumFractionDigits: 2}).format(n) : '—';
const open = path => Linking.openURL(new URL(path, origin).href);

export default function More({session, workspace, onLogout, onChange, onNavigate}) {
  const {label, rtl} = useLanguage();
  const {type: t, row} = useLayout();
  const [view, setView] = React.useState('grid');
  const [sheet, setSheet] = React.useState(null);
  const cards = [
    ['tasks', label('المهام', 'Tasks', '任务'), 'cardRequest', true],
    ['documents', label('محفظة المستندات', 'Documents', '文档'), 'cardLeave', session.canViewDocuments],
    ['follow-up', label('مركز المتابعة', 'Follow-up centre', '跟进中心'), 'cardFollowUp', session.canManageFollowUp],
    ['settings', label('الإعدادات', 'Settings', '设置'), 'profile', true],
  ].filter(card => card[3]);
  if (view === 'settings') return <Settings session={session} onBack={() => { setView('grid'); onNavigate(); }} onLogout={onLogout} onNavigate={onNavigate}/>;
  return <View style={st.layout}>
    <View style={[st.grid, row]}>
      {cards.map(([key, label, icon]) => <Pressable key={key} accessibilityRole="button" accessibilityLabel={label}
        onPress={() => { if (key === 'settings') setView('settings'); else setSheet(key); if (key !== 'tasks') onNavigate(); }}
        style={({pressed}) => [st.card, {alignItems: rtl ? 'flex-end' : 'flex-start'}, pressed && {opacity: 0.85}]}>
        <View style={st.cardHighlight}/>
        <Icon name={icon} size={21} color={c.mint}/>
        <Text style={t(16, 700, c.text, {lineHeight: 24})}>{label}</Text>
      </Pressable>)}
    </View>
    {sheet === 'tasks' && <AssignedTasks key={JSON.stringify([workspace.prefix, session.staffId])}
      prefix={workspace.prefix} staffId={session.staffId} onClose={() => setSheet(null)}/>}
    {(sheet === 'documents' && session.canViewDocuments || sheet === 'follow-up' && session.canManageFollowUp) &&
      <WorkTools key={sheet} kind={sheet} workspace={workspace} staffId={session.staffId} onChange={onChange} onClose={() => setSheet(null)}/>}
  </View>;
}

function AssignedTasks({prefix, staffId, onClose}) {
  const {label} = useLanguage();
  const {type: t} = useLayout();
  const [tasks, setTasks] = React.useState(null);
  const [error, setError] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);
  React.useEffect(() => {
    const controller = new AbortController();
    request(prefix + '/api/team-boards?space=workflow&audience=employee', undefined, {signal: controller.signal})
      .then(payload => {
        if (!controller.signal.aborted) setTasks(assignedScrumTasks(payload, staffId));
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [prefix, staffId, attempt]);
  return <BottomSheet visible expanded onClose={onClose} title={label('مهامي المسندة', 'Assigned tasks')}>
    <ScrollView style={{flex: 1}} contentContainerStyle={{paddingBottom: 10}}>
      {error ? <View style={st.taskRow}>
        <Text accessibilityRole="alert" style={t(14, 400, c.text)}>{label('تعذّر تحميل مهام مسار المهام.', 'Could not load Task Flow tasks.')}</Text>
        <Button label={label('إعادة المحاولة', 'Retry')} onPress={() => { setError(false); setAttempt(n => n + 1); }}/>
      </View> : tasks === null ? <ActivityIndicator color={c.mint} style={{marginVertical: 16}}
        accessibilityLabel={label('جارٍ تحميل المهام', 'Loading tasks')}/> :
        tasks.length === 0 ? <Text style={[t(14, 400, c.muted), {paddingVertical: 12}]}>
          {label('لا توجد مهام مسندة لك في مسار المهام.', 'No Task Flow tasks are assigned to you.')}
        </Text> : tasks.map(task => <View key={task.key} style={st.taskRow}>
          <Text style={t(15, 700)}>{task.title || label('مهمة بدون عنوان', 'Untitled task')}</Text>
          <Text style={t(12, 400, c.muted)}>{[task.board, task.stage].filter(Boolean).join(' · ')}</Text>
          {task.due ? <Text style={t(12, 400, c.muted)}>{label('الموعد: ', 'Due: ') + dateText(task.due)}</Text> : null}
        </View>)}
    </ScrollView>
  </BottomSheet>;
}

function Row({icon, title, subtitle, onPress, accessibilityLabel, children, last, danger}) {
  const {rtl} = useLanguage();
  const {type: t, row} = useLayout();
  const body = <>
    {icon ? <View style={st.rowIcon}><Icon name={icon} size={20} color={c.mint}/></View> : null}
    <View style={{flex: 1}}>
      <Text style={t(14, 700, danger ? 'rgb(237,171,162)' : c.text, {lineHeight: 21})}>{title}</Text>
      {subtitle ? <Text style={t(11, 400, c.muted, {lineHeight: 16})}>{subtitle}</Text> : null}
    </View>
    {children ? <View style={st.rowControl}>{children}</View> : onPress ? <Text style={{fontSize: 20, color: c.muted}}>{rtl ? '‹' : '›'}</Text> : null}
  </>;
  const style = [st.row, row, !last && st.rowLine];
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={({pressed}) => [...style, pressed && {opacity: 0.8}]}>{body}</Pressable> :
    <View style={style}>{body}</View>;
}

function LanguagePreference({onError}) {
  const {language, label, change} = useLanguage();
  const {type: t} = useLayout();
  const {fontScale} = useWindowDimensions();
  const width = Math.ceil(56 * Math.max(1, fontScale));
  const [position] = React.useState(() => new Animated.Value(language === 'ar' ? 1 : 0));
  const translateX = React.useMemo(() => position.interpolate({inputRange: [0, 1], outputRange: [0, width]}), [position, width]);
  const colors = React.useMemo(() => ({
    ar: position.interpolate({inputRange: [0, 1], outputRange: [c.text, '#092b26']}),
    en: position.interpolate({inputRange: [0, 1], outputRange: ['#092b26', c.text]}),
  }), [position]);
  const moving = React.useRef(false);
  const mounted = React.useRef(false);
  React.useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; position.stopAnimation(); };
  }, [position]);

  const toggle = async () => {
    if (moving.current) return;
    moving.current = true;
    onError(false);
    const next = language === 'ar' ? 'en' : 'ar';
    const toValue = next === 'ar' ? 1 : 0;
    const reduced = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
    if (!mounted.current) return;
    const finish = async ({finished}) => {
      try {
        if (finished && mounted.current) await change(next);
      } catch {
        if (mounted.current) onError(true);
      } finally {
        moving.current = false;
      }
    };
    if (reduced) {
      position.setValue(toValue);
      await finish({finished: true});
    } else {
      Animated.timing(position, {toValue, duration: 240, easing: Easing.inOut(Easing.cubic), useNativeDriver: true}).start(finish);
    }
  };

  return <Row icon="globe" title={label('اللغة', 'Language')} onPress={toggle}
    accessibilityLabel={label('اللغة الحالية العربية، التبديل إلى الإنجليزية', 'Current language English, switch to Arabic')}>
    <View pointerEvents="none" style={st.languageSwitch}>
      <View style={st.languageTrack}>
        <Animated.View style={[st.languageIndicator, {width, transform: [{translateX}]}]}/>
        {languages.map(value => <View key={value} style={[st.languageOption, {width}]}>
          <Animated.Text style={t(13, 700, colors[value], {textAlign: 'center', writingDirection: value === 'ar' ? 'rtl' : 'ltr'})}>
            {languageNames[value]}
          </Animated.Text>
        </View>)}
      </View>
    </View>
  </Row>;
}

function Settings({session, onBack, onLogout, onNavigate}) {
  const {language, label, rtl} = useLanguage();
  const {type: t, row, text} = useLayout();
  const [languageError, setLanguageError] = React.useState(false);
  const [sheet, setSheet] = React.useState(null);
  const [face, setFace] = React.useState({available: false, on: false, saved: false});
  const [busy, setBusy] = React.useState(false);
  const [showFaceHint, setShowFaceHint] = React.useState(false);
  React.useEffect(() => {
    (async () => {
      const [available, on, saved] = await Promise.all([faceIdAvailable(), faceIdEnabled(), savedLogin()]);
      setFace({available, on, saved: Boolean(saved?.password)});
    })();
  }, []);
  const toggleFace = async value => {
    setShowFaceHint(false);
    if (value && !face.saved) { setShowFaceHint(true); return; }
    if (value && !await confirmFace(label('تفعيل الدخول ببصمة الوجه', 'Enable Face ID sign-in', '启用面容 ID 登录'), language)) return;
    await setFaceId(value);
    setFace(f => ({...f, on: value}));
  };
  const title = (language === 'ar' ? jobTitles[session.jobTitle] : language === 'zh-CN' ?
    {'General Manager': '总经理', Manager: '经理', Employee: '员工', Supervisor: '主管'}[session.jobTitle] : null) ?? session.jobTitle ?? '—';
  const name = rtl ? session.nameAr || session.name : session.nameEn || session.name || session.nameAr;
  const openPage = next => { setSheet(next); onNavigate(); };
  if (sheet === 'leaves') return <LeaveDetails session={session} onBack={() => openPage(null)}/>;
  if (sheet === 'info') return <PersonalDetails session={session} name={name} jobTitle={title} onBack={() => openPage(null)}/>;
  return <View>
    <AccountPageHeader title={label('حسابي', 'My account')} onBack={onBack}/>
    <View style={[st.profile, row]}>
      {session.photo ? <Image source={{uri: session.photo}} style={st.avatar}/> :
        <View style={[st.avatar, st.avatarEmpty]}><Text style={t(24, 700, c.mint, {textAlign: 'center', lineHeight: 34})}>{Array.from(String(name ?? '').trim())[0] ?? '•'}</Text></View>}
      <View style={{flex: 1}}>
        <Text style={t(20, 700, c.text, {lineHeight: 30})}>{name}</Text>
        <Text style={t(14, 400, c.muted, {lineHeight: 21})}>{title}</Text>
        <Text style={t(12, 400, c.muted, {lineHeight: 18})}>{session.company}</Text>
      </View>
    </View>
    <View style={[st.leave, row]}>
      <Icon name="cardLeave" size={28} color={c.mint}/>
      <View>
        <Text style={t(19, 700, c.text, {lineHeight: 28})}>{days(availableLeave(session.leaveBalance), language)}</Text>
        <Text style={t(12, 400, c.muted, {lineHeight: 18})}>{label('رصيد الإجازات', 'Leave balance', '休假余额')}</Text>
      </View>
    </View>
    <Text style={[st.section, text]}>{label('بياناتي', 'My information', '我的信息')}</Text>
    <View style={st.menu}>
      <Row icon="profile" title={label('المعلومات الشخصية', 'Personal information', '个人信息')} subtitle={label('الهوية والتواصل وبيانات العمل', 'Identity, contact and work details', '身份、联系方式和工作信息')} onPress={() => openPage('info')}/>
      <Row icon="cardLeave" title={label('الإجازات', 'Leave', '休假')} subtitle={label('الرصيد والحالية والسابقة', 'Balance and leave history', '余额和休假记录')} onPress={() => openPage('leaves')} last/>
    </View>
    <Text style={[st.section, text]}>{label('تفضيلاتي', 'Preferences', '偏好设置')}</Text>
    <View style={st.menu}>
      <LanguagePreference onError={setLanguageError}/>
      <Row icon="profile" title={label('الدخول ببصمة الوجه', 'Sign in with Face ID', '使用面容 ID 登录')} subtitle={face.available ? label('افتح حسابك ببصمة وجهك بدل كلمة المرور', 'Open your account with Face ID', '使用面容 ID 打开账户') : label('غير متاحة على هذا الجهاز', 'Unavailable on this device', '此设备不支持')} last>
        <Switch value={face.on} disabled={!face.available} onValueChange={toggleFace} trackColor={{true: c.mint, false: '#39545c'}} thumbColor="#fff" ios_backgroundColor="#39545c"/>
      </Row>
    </View>
    {languageError ? <Text accessibilityLiveRegion="polite" style={t(13, 400)}>{label('تعذّر حفظ اللغة.', 'Could not save the language.', '无法保存语言设置。')}</Text> : null}
    {showFaceHint ? <Text style={[t(13, 400, '#ffe0a1', {lineHeight: 20}), {marginTop: 8}]}>{label('فعّل «حفظ كلمة المرور على هذا الجهاز» عند تسجيل الدخول أولًا، ثم شغّل بصمة الوجه.', 'Enable Save password on this device when signing in, then enable Face ID.', '请登录时先在此设备上保存密码，然后启用面容 ID。')}</Text> : null}
    <Text style={[st.section, text]}>{label('الأمان والمساعدة', 'Security and help', '安全与帮助')}</Text>
    <View style={st.menu}>
      <Row icon="cardCorrection" title={label('تغيير كلمة المرور', 'Change password', '修改密码')} onPress={() => open('/forgot-password')}/>
      <Row icon="cardRequest" title={label('الدعم', 'Support', '支持')} onPress={() => open('/support')}/>
      <Row icon="cardRequest" title={label('سياسة الخصوصية', 'Privacy policy', '隐私政策')} onPress={() => open('/privacy')} last/>
    </View>
    <Pressable accessibilityRole="button" disabled={busy} onPress={async () => { setBusy(true); try { await onLogout(); } finally { setBusy(false); } }}
      style={({pressed}) => [st.logout, (pressed || busy) && {opacity: 0.7}]}>
      <Text style={t(16, 700, 'rgb(237,171,162)', {textAlign: 'center', lineHeight: 24})}>{busy ? '…' : label('تسجيل الخروج', 'Sign out', '退出登录')}</Text>
    </Pressable>
  </View>;
}

function PersonalDetails({session, name, jobTitle, onBack}) {
  const {label, language} = useLanguage();
  const {type: t, row} = useLayout();
  const profile = session.profile ?? {};
  const nationality = profile.nationality;
  const country = typeof Intl.DisplayNames === 'function' && /^[A-Z]{2}$/.test(nationality ?? '') ?
    new Intl.DisplayNames([language], {type: 'region'}).of(nationality) : nationality;
  const gender = {Male: label('ذكر', 'Male'), Female: label('أنثى', 'Female')}[profile.gender] ?? profile.gender;
  const resident = Boolean(nationality && nationality !== 'SA');
  const sections = [
    [label('المعلومات الشخصية', 'Personal information'), [
      [label('الاسم', 'Name'), name], [label('البريد الإلكتروني', 'Email'), session.email, true],
      [label('الجوال', 'Mobile'), profile.phone, true], [label('تاريخ الميلاد', 'Date of birth'), dateText(profile.birthDate), true],
      [label('الجنس', 'Gender'), gender]]],
    [label('الهوية', 'Identity'), [
      [resident ? label('رقم الإقامة', 'Residence permit number') : label('رقم الهوية', 'National ID'), profile.identityNumber, true],
      ...(resident ? [[label('تاريخ انتهاء الإقامة', 'Residence permit expiry'), dateText(profile.residencyExpiryDate), true]] : []),
      [label('الجنسية', 'Nationality'), country]]],
    [label('بيانات العمل', 'Work details'), [
      [label('المسمى الوظيفي', 'Job title'), jobTitle], [label('الشركة', 'Company'), session.company],
      [label('تاريخ الانضمام', 'Join date'), dateText(session.joinDate), true], [label('المدير المباشر', 'Direct manager'), session.manager]]],
  ];
  return <View>
    <AccountPageHeader title={label('شخصي', 'Personal')} onBack={onBack}/>
    {sections.map(([heading, fields]) => <View key={heading} style={st.infoCard}>
      <Text accessibilityRole="header" style={t(19, 700)}>{heading}</Text>
      {fields.map(([caption, value, numeric]) => <View key={caption} style={[st.infoRow, row]}>
        <Text style={[t(14, 400, c.muted), st.infoLabel]}>{caption}</Text>
        <Text style={[t(14, 400, c.text, numeric ? {writingDirection: 'ltr'} : undefined), st.infoValue]}>{value || '—'}</Text>
      </View>)}
    </View>)}
  </View>;
}

const st = StyleSheet.create({
  layout: {direction: 'ltr'},
  grid: {flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 10},
  card: {width: '48.5%', flexGrow: 1, height: 100, borderRadius: 16, backgroundColor: c.panel, borderWidth: 1, borderColor: 'rgb(79,128,120)',
    padding: 14, justifyContent: 'space-between', alignItems: 'flex-end', overflow: 'hidden'},
  cardHighlight: {position: 'absolute', top: 0, left: 0, right: 0, height: 2, backgroundColor: 'rgba(115,201,166,0.34)'},
  taskRow: {paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.line, gap: 3},
  profile: {flexDirection: 'row-reverse', alignItems: 'center', gap: 14, marginBottom: 14},
  avatar: {width: 56, height: 60, borderRadius: 14},
  avatarEmpty: {backgroundColor: c.inset, alignItems: 'center', justifyContent: 'center'},
  leave: {flexDirection: 'row-reverse', alignItems: 'center', gap: 14, height: 94, paddingHorizontal: 16, borderRadius: 15, borderWidth: 1, borderColor: c.line, backgroundColor: c.panel},
  section: {fontFamily: 'Tajawal_500Medium', fontSize: 12, lineHeight: 18, color: c.muted, textAlign: 'right', marginTop: 18, marginBottom: 8},
  menu: {borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: c.panel, paddingHorizontal: 12},
  row: {flexDirection: 'row-reverse', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8},
  rowControl: {alignSelf: 'stretch', justifyContent: 'center'},
  languageSwitch: {direction: 'ltr', padding: 2, borderWidth: 1, borderColor: c.line, borderRadius: 12, backgroundColor: c.inset},
  languageTrack: {direction: 'ltr', flexDirection: 'row-reverse'},
  languageOption: {minHeight: 44, paddingHorizontal: 6, justifyContent: 'center'},
  languageIndicator: {position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 9, backgroundColor: c.mint},
  rowLine: {borderBottomWidth: 1, borderBottomColor: c.line},
  rowIcon: {width: 34, height: 34, borderRadius: 10, backgroundColor: c.inset, alignItems: 'center', justifyContent: 'center'},
  logout: {minHeight: 52, marginTop: 18, borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: c.panel, alignItems: 'center', justifyContent: 'center'},
  infoCard: {borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: c.panel, padding: 20, marginBottom: 14, gap: 9},
  infoRow: {alignItems: 'flex-start', gap: 10},
  infoLabel: {width: '40%'},
  infoValue: {flex: 1, minWidth: 0},
});
