import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Animated, Image, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View} from 'react-native';
import {SafeAreaProvider, useSafeAreaInsets} from 'react-native-safe-area-context';
import {useFonts} from 'expo-font';
import * as Location from 'expo-location';
import {employeeRequest, employeeWorkspaces} from './api';
import {punchTiming} from './punch-timing';
import {c, fontFiles, t} from './src/theme';
import {Gradient, IconButton} from './src/ui';
import {Bell, Icon} from './src/icons';
import Home from './src/Home';
import Requests from './src/Requests';
import {ApprovalActions, Button} from './src/cards';
import {RequestDetails} from './src/RequestSheet';
import RequestForm from './src/RequestForm';
import {employeeNotices} from './src/notices';
import {punchMessages, submitPunch} from './src/punch-feedback';

const brandMark = require('./assets/brand-mark.png');
// Tab order as it appears on the phone, right to left.
const tabs = [['home', 'الرئيسية', 'home'], ['requests', 'الطلبات', 'requests'], ['attendance', 'الحضور', 'attendance'], ['more', 'المزيد', 'more']];

export default function App() {
  const [fontsLoaded] = useFonts(fontFiles);
  return <SafeAreaProvider>
    <StatusBar barStyle="light-content" backgroundColor={c.statusBar}/>
    {fontsLoaded ? <EmployeeApp/> : <View style={{flex: 1, backgroundColor: c.page}}/>}
  </SafeAreaProvider>;
}

// .employee-topbar: 69 px, brand on the right, bell button on the left.
function TopBar({count, onBell}) {
  const insets = useSafeAreaInsets();
  return <View style={{backgroundColor: c.statusBar, paddingTop: insets.top}}>
    <View style={st.topbar}>
      <View style={st.brand}>
        <Image source={brandMark} style={st.mark}/>
        <Text style={t(23, 800, c.text, {lineHeight: 33})}>دوامكم</Text>
      </View>
      {onBell ? <IconButton label={'التنبيهات' + (count ? ' (' + count + ')' : '')} onPress={onBell}>
        <Bell/>
        {count ? <View style={st.count}><Text style={st.countText}>{count}</Text></View> : null}
      </IconButton> : null}
    </View>
  </View>;
}

function BottomNav({tab, onTab}) {
  const insets = useSafeAreaInsets();
  return <View style={[st.nav, {paddingBottom: 8 + insets.bottom}]} accessibilityRole="tablist">
    {tabs.map(([key, label, icon]) => {
      const selected = tab === key;
      return <Pressable key={key} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{selected}}
        onPress={() => onTab(key)} style={[st.navItem, selected && st.navSelected]}>
        <Icon name={icon} size={26} color={selected ? c.mint : c.text}/>
        <Text style={t(13, 400, selected ? c.mint : c.text, {lineHeight: 18, textAlign: 'center', marginTop: 3})}>{label}</Text>
      </Pressable>;
    })}
  </View>;
}

// #employee-toast: drops in from the top for 4.2 seconds.
function Toast({toast}) {
  const insets = useSafeAreaInsets();
  const y = useRef(new Animated.Value(-120)).current;
  const [shown, setShown] = useState(null);
  useEffect(() => {
    if (!toast) return;
    setShown(toast);
    Animated.timing(y, {toValue: 0, duration: 350, useNativeDriver: true}).start();
    const timer = setTimeout(() => Animated.timing(y, {toValue: -120, duration: 350, useNativeDriver: true}).start(() => setShown(null)), 4200);
    return () => clearTimeout(timer);
  }, [toast, y]);
  if (!shown) return null;
  const tone = shown.tone === 'error' ? {backgroundColor: '#7b302c', color: '#fff2ef'} :
    shown.tone === 'pending' ? {backgroundColor: c.panel, color: c.text, borderWidth: 1, borderColor: c.line} : {backgroundColor: '#245341', color: '#d7fae7'};
  return <Animated.View pointerEvents="none" accessibilityLiveRegion="polite" style={[st.toastWrap, {top: Math.max(10, insets.top), transform: [{translateY: y}]}]}>
    <View style={[st.toast, tone]}><Text style={t(16, 400, tone.color, {textAlign: 'center'})}>{shown.message}</Text></View>
  </Animated.View>;
}

function Placeholder({title}) {
  return <View style={{paddingTop: 40}}><Text style={t(20, 700, c.text, {textAlign: 'center'})}>{title}</Text></View>;
}

function EmployeeApp() {
  const insetsBottom = useSafeAreaInsets().bottom;
  const [workspace, setWorkspace] = useState(null);
  const [session, setSession] = useState(null);
  const [punches, setPunches] = useState(null);
  const [tab, setTab] = useState('home');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);
  const [tick, setTick] = useState(Date.now());
  const [read] = useState(() => new Set());
  const [requestFilter, setRequestFilter] = useState('pending');
  const [hidden, setHidden] = useState(() => new Set());
  const [queue, setQueue] = useState([]);
  const [detail, setDetail] = useState(null);
  const [form, setForm] = useState(null);
  const scroller = useRef(null);
  const inFlight = useRef(false);

  useEffect(() => { const timer = setInterval(() => setTick(Date.now()), 1000); return () => clearInterval(timer); }, []);

  const reload = useCallback(async (space = workspace) => {
    const result = await employeeRequest(space, 'session');
    if (!result.ok) throw new Error(result.error || 'تعذّر تحميل الحساب.');
    const next = {...result, clockOffset: Number.isFinite(result.serverNow) ? result.serverNow - Date.now() : 0};
    setSession(next);
    const logs = await employeeRequest(space, 'punches?date=' + encodeURIComponent(next.today)).catch(() => null);
    if (logs?.ok) setPunches({day: next.today, arrival: logs.arrival ?? null, departure: logs.departure ?? null});
    return next;
  }, [workspace]);

  // The website refreshes the visible session every 30 seconds.
  useEffect(() => {
    if (!workspace || !session) return;
    const timer = setInterval(() => { reload().catch(() => {}); }, 30000);
    return () => clearInterval(timer);
  }, [workspace, session, reload]);

  if (!session) return <Login onSignedIn={async space => { setWorkspace(space); await reload(space); }}/>;

  const now = tick + session.clockOffset;
  // Decisions being sent (or waiting out their 5-second undo) disappear from every list straight away.
  const visible = {...session, teamRequests: (session.teamRequests ?? []).filter(r => !hidden.has(r.id)),
    deviceRequests: (session.deviceRequests ?? []).filter(r => !hidden.has(r.requestId)),
    teamRequestHistory: (session.teamRequestHistory ?? []).filter(r => !hidden.has(r.id))};
  const unread = employeeNotices(session, now).filter(item => !read.has(item.id));
  const feedback = (pair, tone) => setToast({message: Array.isArray(pair) ? pair[0] : pair, tone, at: Date.now()});

  const punch = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const timing = punchTiming(session.punchWindows ?? [], now, session.nextPunch, session.openShiftStart, session.lastFlexiblePunch);
      const result = await submitPunch({
        timing, nextPunch: session.nextPunch, hasLocations: session.hasLocations, anywhere: session.punchFromAnywhere, online: true,
        locate: async () => {
          const permission = await Location.requestForegroundPermissionsAsync();
          if (!permission.granted) throw {code: 1};
          const timeout = new Promise((_, reject) => setTimeout(() => reject({code: 3}), 15000));
          return Promise.race([Location.getCurrentPositionAsync({accuracy: Location.Accuracy.High}), timeout]);
        },
        send: async values => { const r = await employeeRequest(workspace, 'punch', values); return {...r, httpStatus: r.status}; },
        feedback,
      });
      if (result?.saved) await reload().catch(() => {});
    } catch {
      feedback(punchMessages.uncertain, 'error');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  // queueTeamDecision(): wait 5 seconds with an Undo button, then send the decision.
  const decide = (request, status, rejectionNote) => {
    if (queue.some(item => item.id === request.id)) return;
    const hide = on => setHidden(prev => { const next = new Set(prev); on ? next.add(request.id) : next.delete(request.id); return next; });
    const send = async () => {
      setQueue(items => items.filter(item => item.id !== request.id));
      hide(true);
      try {
        const approved = status === 'Approved';
        const comment = approved ? {} : {rejectionNote};
        const result = request.browser ?
          await employeeRequest(workspace, 'device-approval', {staffId: request.staffId, requestId: request.id, decision: approved ? 'approve' : 'reject', ...comment}) :
          await employeeRequest(workspace, 'team-decision', {id: request.id, status, ...comment});
        if (!result.ok) throw Error(result.error);
        feedback(result.forwarded ? 'تم تحويل الطلب لمسؤول الموافقة التالي.' : approved ? 'تم اعتماد الطلب.' : 'تم رفض الطلب.');
        await reload().catch(() => {});
      } catch {
        feedback('تعذّر إكمال الإجراء. حاول مرة أخرى.', 'error');
      } finally { hide(false); }
    };
    const timer = setTimeout(send, 5000);
    setQueue(items => [...items, {id: request.id, deadline: Date.now() + 5000, timer}]);
    hide(true);
  };
  const undo = item => {
    clearTimeout(item.timer);
    setQueue(items => items.filter(x => x.id !== item.id));
    setHidden(prev => { const next = new Set(prev); next.delete(item.id); return next; });
    feedback('أُلغي إرسال القرار.');
  };

  const openTab = key => { setTab(key); scroller.current?.scrollTo({y: 0, animated: false}); };

  return <View style={{flex: 1, backgroundColor: c.page}}>
    <TopBar count={unread.length} onBell={() => {}}/>
    <ScrollView ref={scroller} style={{flex: 1}} contentContainerStyle={st.content}>
      {/* body: linear-gradient(#142b30, #101c21 340px), starting under the 69 px top bar */}
      <Gradient from="#13282d" to={c.page} style={st.pageGlow}/>
      {tab === 'home' && <Home session={visible} now={now} punches={punches} busy={busy}
        onPunch={punch} onOpenTeamAttendance={() => openTab('attendance')} onOpenRequests={() => openTab('requests')}
        onShortcut={type => type === 'document-wallet' || type === 'follow-up' ? openTab('more') : setForm(type)} onOpenRequest={(request, approval) => setDetail({request, approval})} onCustomize={() => {}} onDecide={decide}/>}
      {tab === 'requests' && <Requests session={visible} filter={requestFilter} onFilter={setRequestFilter}
        onAdd={() => setForm('all')} onOpenRequest={(request, approval) => setDetail({request, approval})} onDecide={decide}/>}
      {tab === 'attendance' && <Placeholder title="الحضور"/>}
      {tab === 'more' && <Placeholder title="المزيد"/>}
    </ScrollView>
    <BottomNav tab={tab} onTab={openTab}/>
    <RequestDetails request={detail?.request} onClose={() => setDetail(null)}>
      {detail?.approval ? <ApprovalActions request={detail.request} onDecide={(...args) => { setDetail(null); decide(...args); }}/> : null}
    </RequestDetails>
    {queue.length ? <View pointerEvents="box-none" style={[st.queue, {bottom: 78 + insetsBottom}]}>
      {queue.map(item => <View key={item.id} style={st.countdown}>
        <Text accessibilityLiveRegion="polite" style={t(16, 400)}>{'إرسال القرار خلال ' + Math.max(0, Math.ceil((item.deadline - tick) / 1000)) + ' ث'}</Text>
        <Button label="تراجع" onPress={() => undo(item)} style={{minHeight: 36, paddingVertical: 4}}/>
      </View>)}
    </View> : null}
    {form ? <RequestForm kind={form} session={visible} api={(action, data) => employeeRequest(workspace, action, data)}
      onClose={() => setForm(null)} onSent={() => { setForm(null); feedback('تم إرسال الطلب.'); reload().catch(() => {}); }}/> : null}
    <Toast toast={toast}/>
  </View>;
}

function Login({onSignedIn}) {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [matches, setMatches] = useState([]);
  const [workspace, setWorkspace] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const run = async action => {
    if (busy) return;
    setBusy(true); setMessage('');
    try { await action(); } catch (error) { setMessage(error.message || 'تعذّر إكمال الإجراء.'); } finally { setBusy(false); }
  };
  const lookup = () => run(async () => {
    const address = email.trim().toLowerCase();
    setEmail(address); setMatches([]);
    const choices = await employeeWorkspaces(address);
    if (!choices.length) throw new Error('لم نجد حساب موظف لهذا البريد.');
    setMatches(choices);
    if (choices.length === 1) setWorkspace(choices[0]);
  });
  const login = () => run(async () => {
    const result = await employeeRequest(workspace, 'login', {email: email.trim().toLowerCase(), password});
    if (!result.approved) throw new Error(result.changeRequired ? 'هذا الجهاز يحتاج اعتمادًا من حسابك الحالي.' : result.error || 'تعذّر تسجيل الدخول.');
    setPassword('');
    await onSignedIn(workspace);
  });
  return <View style={{flex: 1, backgroundColor: c.page}}>
    <TopBar/>
    <ScrollView contentContainerStyle={[st.content, {paddingTop: 24, paddingBottom: 24 + insets.bottom}]} keyboardShouldPersistTaps="handled">
      <Gradient from="#13282d" to={c.page} style={st.pageGlow}/>
      <View style={st.loginCard}>
        <Text accessibilityRole="header" style={t(21, 700)}>{workspace?.name || 'تسجيل الدخول'}</Text>
        {!workspace ? <TextInput style={st.input} value={email} onChangeText={value => { setEmail(value); setMatches([]); }}
          autoCapitalize="none" autoCorrect={false} editable={!busy} autoComplete="email" keyboardType="email-address"
          placeholder="البريد الإلكتروني" placeholderTextColor={c.muted} accessibilityLabel="البريد الإلكتروني"/> :
          <TextInput style={st.input} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password"
            placeholder="كلمة المرور" placeholderTextColor={c.muted} accessibilityLabel="كلمة المرور"/>}
        {!workspace && matches.length > 1 && matches.map(item => <Pressable key={item.prefix} style={st.secondary} onPress={() => setWorkspace(item)}>
          <Text style={t(16, 700, c.text, {textAlign: 'center'})}>{item.name}</Text></Pressable>)}
        <Pressable accessibilityRole="button" disabled={busy || (workspace ? !password : !email.trim())} onPress={workspace ? login : lookup}
          style={({pressed}) => [st.primary, (pressed || busy) && {opacity: 0.8}]}>
          {busy ? <ActivityIndicator color={c.white}/> : <Text style={t(16, 700, c.white, {textAlign: 'center'})}>{workspace ? 'دخول' : 'متابعة'}</Text>}
        </Pressable>
        {workspace && <Pressable accessibilityRole="button" onPress={() => { setWorkspace(null); setPassword(''); setMessage(''); }}>
          <Text style={t(14, 400, c.mint, {textAlign: 'center'})}>تغيير البريد</Text></Pressable>}
        {!!message && <Text accessibilityLiveRegion="polite" style={t(14, 400, '#ffd2cf', {textAlign: 'center'})}>{message}</Text>}
      </View>
    </ScrollView>
  </View>;
}

const st = StyleSheet.create({
  topbar: {height: 69, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#1a3238', borderBottomWidth: 1, borderBottomColor: c.line},
  brand: {flexDirection: 'row-reverse', alignItems: 'center', gap: 11},
  mark: {width: 40, height: 40, borderRadius: 11},
  count: {position: 'absolute', top: 3, left: 3, minWidth: 15, height: 12, borderRadius: 12, backgroundColor: c.danger, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center'},
  countText: {fontFamily: 'Tajawal_800ExtraBold', fontSize: 10, lineHeight: 12, color: c.white, textAlign: 'center'},
  content: {paddingTop: 12, paddingHorizontal: 12, paddingBottom: 24},
  pageGlow: {position: 'absolute', top: 0, left: 0, right: 0, height: 271},
  nav: {flexDirection: 'row-reverse', justifyContent: 'space-between', paddingTop: 8, paddingHorizontal: 12, backgroundColor: '#15262c',
    borderTopWidth: 1, borderTopColor: c.line},
  navItem: {width: 84, height: 56, padding: 3, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderTopWidth: 3, borderTopColor: 'transparent'},
  navSelected: {borderRadius: 0, borderTopColor: c.mint},
  toastWrap: {position: 'absolute', left: 12, right: 12, alignItems: 'center', zIndex: 10},
  toast: {paddingVertical: 12, paddingHorizontal: 18, borderRadius: 12, shadowColor: '#081216', shadowOpacity: 0.5, shadowRadius: 11, shadowOffset: {width: 0, height: 8}, elevation: 8},
  queue: {position: 'absolute', left: 12, right: 12, alignItems: 'center', gap: 6},
  countdown: {flexDirection: 'row-reverse', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: c.panel,
    borderWidth: 1, borderColor: c.line, borderRadius: 12, shadowColor: '#000', shadowOpacity: 0.27, shadowRadius: 7, shadowOffset: {width: 0, height: 4}, elevation: 6},
  loginCard: {backgroundColor: c.panel, borderWidth: 1, borderColor: c.line, borderRadius: 16, padding: 16, gap: 12},
  input: {minHeight: 48, borderWidth: 1, borderColor: c.line, borderRadius: 10, backgroundColor: c.inset, color: c.text, paddingHorizontal: 12,
    fontFamily: 'Tajawal_400Regular', fontSize: 16, textAlign: 'right', writingDirection: 'rtl'},
  primary: {minHeight: 48, borderRadius: 10, backgroundColor: c.teal, alignItems: 'center', justifyContent: 'center'},
  secondary: {minHeight: 48, borderRadius: 10, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center'},
});
