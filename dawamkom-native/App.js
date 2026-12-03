import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {Animated, AppState, Image, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, View} from 'react-native';
import {SafeAreaProvider, useSafeAreaInsets} from 'react-native-safe-area-context';
import {useFonts} from 'expo-font';
import * as Location from 'expo-location';
import * as Crypto from 'expo-crypto';
import {createPunchQueue} from './src/punch-queue.mjs';
import {employeeRequest} from './api';
import {punchTiming} from './punch-timing';
import {c, fontFiles, t} from './src/theme';
import {Gradient, IconButton} from './src/ui';
import {Bell, Icon} from './src/icons';
import Home from './src/Home';
import PunchPilot from './src/PunchPilot';
import Requests from './src/Requests';
import {ApprovalActions, Button} from './src/cards';
import {RequestDetails} from './src/RequestSheet';
import RequestForm from './src/RequestForm';
import Login, {autoLogin, forgetLogin, savedLogin} from './src/Login';
import Attendance from './src/Attendance';
import ShareButton from './src/ShareButton';
import More from './src/More';
import WorkTools from './src/WorkTools';
import {LanguageProvider, useLanguage} from './src/language';
import BellSheet from './src/Bell';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {confirmFace, faceIdEnabled} from './src/faceid';
import {onOpenNotification, pushToken, registerPush} from './src/push';
import {employeeNotices} from './src/notices';
import {punchMessages, queuedPunchRejection, submitPunch} from './src/punch-feedback';

const brandMark = require('./assets/brand-mark.png');
// Tab order as it appears on the phone, right to left.
const tabs = [
  ['home', 'home', ['الرئيسية', 'Home', '首页']],
  ['requests', 'requests', ['الطلبات', 'Requests', '申请']],
  ['attendance', 'attendance', ['الحضور', 'Attendance', '考勤']],
  ['more', 'more', ['المزيد', 'More', '更多']],
];

const pilotEnabled=process.env.EXPO_PUBLIC_DAWAMKOM_PUNCH_PILOT==='1';
const productionPunchQueue=Platform.OS==='ios' && process.env.EXPO_PUBLIC_DAWAMKOM_PUNCH_QUEUE==='1';
function AppEntry(){
  const [pilot,setPilot]=useState(false);
  const {label}=useLanguage();
  if(pilot)return <PunchPilot onClose={()=>setPilot(false)}/>;
  return <View style={{flex:1}}><EmployeeApp/>{pilotEnabled&&<Pressable accessibilityRole="button" onPress={()=>setPilot(true)} style={{padding:12,backgroundColor:'#2d6775'}}><Text style={[t(14,700,c.white),{textAlign:'center'}]}>{label('تجربة البصمة دون اتصال','Offline punch pilot','离线打卡试验')}</Text></Pressable>}</View>;
}

export default function App() {
  const [fontsLoaded] = useFonts(fontFiles);
  return <SafeAreaProvider>
    <StatusBar barStyle="light-content" backgroundColor={c.statusBar}/>
    {fontsLoaded ? <LanguageProvider><AppEntry/></LanguageProvider> : <View style={{flex: 1, backgroundColor: c.page}}/>}
  </SafeAreaProvider>;
}

// .employee-topbar: 69 px, brand on the right, bell button on the left.
function TopBar({count, onBell}) {
  const {label, rtl} = useLanguage();
  const insets = useSafeAreaInsets();
  return <View style={{backgroundColor: c.statusBar, paddingTop: insets.top}}>
    <View style={[st.topbar, {flexDirection: rtl ? 'row-reverse' : 'row'}]}>
      <View style={[st.brand, {flexDirection: rtl ? 'row-reverse' : 'row'}]}>
        <Image source={brandMark} style={st.mark}/>
        <Text style={t(23, 800, c.text, {lineHeight: 33})}>{label('دوامكم', 'Dawamkom', 'Dawamkom')}</Text>
      </View>
      {onBell ? <IconButton label={label('التنبيهات', 'Notifications', '通知') + (count ? ' (' + count + ')' : '')} onPress={onBell}>
        <Bell/>
        {count ? <View style={st.count}><Text style={st.countText}>{count}</Text></View> : null}
      </IconButton> : null}
    </View>
  </View>;
}

function BottomNav({tab, onTab}) {
  const {label: translate, rtl} = useLanguage();
  const insets = useSafeAreaInsets();
  return <View style={[st.nav, {paddingBottom: 8 + insets.bottom, flexDirection: rtl ? 'row-reverse' : 'row'}]} accessibilityRole="tablist">
    {tabs.map(([key, icon, names]) => {
      const label = translate(...names);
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

function useOwnCalendarScroll(scroller, active) {
  const [viewport, setViewport] = useState(0);
  const [body, setBody] = useState(null);
  const offset = useRef(0);
  const lastLimit = useRef(null);
  const measured = active && body !== null && viewport > 0;
  const freeSpace = measured ? viewport - body : 0;
  // Keep normal spacing on long pages. On a page that fits, spend only its spare space on padding.
  const fits = measured && freeSpace >= 0;
  const paddingTop = Math.min(st.content.paddingTop, Math.max(0, freeSpace));
  const padding = fits
    ? {paddingTop, paddingBottom: Math.min(st.content.paddingBottom, freeSpace - paddingTop)}
    : null;
  const limit = !measured ? null : fits ? 0 : st.content.paddingTop + st.content.paddingBottom - freeSpace;
  useLayoutEffect(() => {
    const previous = lastLimit.current;
    lastLimit.current = limit;
    if (limit === null) return;
    if (previous === null || (limit < previous && (limit === 0 || offset.current > limit))) {
      offset.current = previous === null ? 0 : limit;
      scroller.current?.scrollTo({y: offset.current, animated: false});
    }
  }, [limit, scroller]);
  const recordOffset = useCallback(e => { offset.current = e.nativeEvent.contentOffset.y; }, []);
  return {setBody, setViewport, padding, recordOffset: measured ? recordOffset : undefined};
}

function EmployeeApp() {
  const {language, label: translate} = useLanguage();
  const insetsBottom = useSafeAreaInsets().bottom;
  const [workspace, setWorkspace] = useState(null);
  const [session, setSession] = useState(null);
  const [punches, setPunches] = useState(null);
  const [tab, setTab] = useState('home');
  const [attendanceShare, setAttendanceShare] = useState(null);
  const [homeTool, setHomeTool] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);
  const [tick, setTick] = useState(Date.now());
  const [read, setRead] = useState(() => new Set());
  const [bell, setBell] = useState(false);
  // Read notices stay read across launches, as the website keeps them in localStorage.
  useEffect(() => { AsyncStorage.getItem('dawamkom-read-notices').then(v => { if (v) setRead(new Set(JSON.parse(v))); }).catch(() => {}); }, []);
  const markRead = ids => setRead(prev => { const next = new Set([...prev, ...ids]); AsyncStorage.setItem('dawamkom-read-notices', JSON.stringify([...next].slice(-500))).catch(() => {}); return next; });
  const [hidden, setHidden] = useState(() => new Set());
  const [queue, setQueue] = useState([]);
  const [detail, setDetail] = useState(null);
  const [form, setForm] = useState(null);
  const scroller = useRef(null);
  const ownCalendar = useOwnCalendarScroll(scroller, tab === 'attendance');
  const scrollY = useRef(new Animated.Value(0)).current;
  const inFlight = useRef(false);

  useEffect(() => { const timer = setInterval(() => setTick(Date.now()), 1000); return () => clearInterval(timer); }, []);

  const reload = useCallback(async (space = workspace) => {
    const result = await employeeRequest(space, 'session');
    if (!result.ok) throw new Error(result.error || translate("تعذّر تحميل الحساب.", "Could not load the account.", "无法加载账户。"));
    const next = {...result, clockOffset: Number.isFinite(result.serverNow) ? result.serverNow - Date.now() : 0};
    setWorkspace(space);
    setSession(next);
    const logs = await employeeRequest(space, 'punches?date=' + encodeURIComponent(next.today)).catch(() => null);
    if (logs?.ok) setPunches({day: next.today, arrival: logs.arrival ?? null, departure: logs.departure ?? null});
    return next;
  }, [workspace]);

  // Reopen the last account: its cookie session first, then the saved password if the person kept it.
  const [restoring, setRestoring] = useState(true);
  useEffect(() => {
    (async () => {
      const saved = await savedLogin();
      if (!saved?.workspace) return;
      // With Face ID on, the account opens only after the face check, even when the old sign-in is still valid.
      if (await faceIdEnabled()) {
        if (!await confirmFace(undefined, language)) return;
        const back = await reload(saved.workspace).then(() => true, () => false);
        if (back) { setWorkspace(saved.workspace); return; }
        const space = await autoLogin({face: false});
        if (space && await reload(space).then(() => true, () => false)) setWorkspace(space);
        return;
      }
      const opened = await reload(saved.workspace).then(() => true, () => false);
      if (opened) { setWorkspace(saved.workspace); return; }
      const space = await autoLogin({language});
      if (space && await reload(space).then(() => true, () => false)) setWorkspace(space);
    })().catch(() => {}).finally(() => setRestoring(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Once signed in: ask for notification permission and register this phone with the server.
  useEffect(() => { if (workspace) registerPush((action, data) => employeeRequest(workspace, action, data), language); }, [workspace, language]);
  // Tapping a notification opens the page it is about.
  useEffect(() => onOpenNotification(key => setTab(key)), []);

  // The website refreshes the visible session every 30 seconds.
  useEffect(() => {
    if (!workspace || !session) return;
    const timer = setInterval(() => { reload().catch(() => {}); }, 30000);
    return () => clearInterval(timer);
  }, [workspace, session, reload]);

  const queueAccount = (productionPunchQueue || pilotEnabled) && session?.queuedPunchEnabled && workspace && session.staffId
    ? workspace.prefix + ':' + session.staffId : null;
  const punchQueue = useMemo(() => queueAccount ? createPunchQueue(AsyncStorage, queueAccount) : null, [queueAccount]);
  const [pendingPunch,setPendingPunch] = useState(null);
  const flushPunches = useCallback(async () => {
    if (!punchQueue || AppState.currentState !== 'active') return;
    let processed = false;
    await punchQueue.flush(async item => {
      const result = await employeeRequest(workspace, 'punch', {
        punchId:item.id, capturedAt:item.capturedAt, kind:item.kind, queuedStaffId:session.staffId,
        latitude:item.latitude, longitude:item.longitude, accuracy:item.accuracy,
      });
      if (result.receipt) processed = true;
      return result.receipt;
    }, receipt => setToast({message:translate(...queuedPunchRejection(receipt.error)),tone:'error',at:Date.now()}));
    if (processed) {
      const refreshed = await reload().then(() => true, () => false);
      if (refreshed) {
        const tail=await punchQueue.last();
        setPendingPunch(tail?{account:queueAccount,kind:tail.kind}:null);
      }
    }
  }, [punchQueue,workspace,reload,translate,queueAccount,session?.staffId]);
  useEffect(() => {
    if (!punchQueue) return;
    const sync = () => { void flushPunches().catch(() => {}); };
    let active=true;
    void punchQueue.last().then(tail=>{
      if(active&&tail)setPendingPunch({account:queueAccount,kind:tail.kind});
    }).catch(()=>{});
    sync();
    const timer = setInterval(sync, 5000);
    const sub = AppState.addEventListener('change', state => { if (state === 'active') sync(); });
    return () => { active=false;clearInterval(timer); sub.remove(); };
  }, [punchQueue,flushPunches,queueAccount]);

  if (!session || !workspace) return <Login restoring={restoring} onSignedIn={async space => { setWorkspace(space); await reload(space); }}/>;

  const now = tick + session.clockOffset;
  // Decisions being sent (or waiting out their 5-second undo) disappear from every list straight away.
  const visible = {...session, ...(pendingPunch?.account===queueAccount&&pendingPunch ? {timingKind:pendingPunch.kind==='in'?'out':'in'} : {}), teamRequests: (session.teamRequests ?? []).filter(r => !hidden.has(r.id)),
    deviceRequests: (session.deviceRequests ?? []).filter(r => !hidden.has(r.requestId)),
    teamRequestHistory: (session.teamRequestHistory ?? []).filter(r => !hidden.has(r.id))};
  const unread = employeeNotices(session, now, language).filter(item => !read.has(item.id));
  const feedback = (pair, tone) => setToast({message: Array.isArray(pair) ? translate(...pair) : pair, tone, at: Date.now()});

  const punch = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const capturedAt=Date.now()+session.clockOffset;
      const nextKind=pendingPunch?.account===queueAccount ? (pendingPunch.kind==='in'?'out':'in') : session.nextPunch;
      const timing = punchTiming(session.punchWindows ?? [], capturedAt, nextKind, session.openShiftStart, session.lastFlexiblePunch);
      const locate=async()=>{
        const permission=await Location.requestForegroundPermissionsAsync();
        if(!permission.granted)throw {code:1};
        let timer;
        try {
          const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject({code:3}),15000);});
          return await Promise.race([Location.getCurrentPositionAsync({accuracy:Location.Accuracy.High}),timeout]);
        } finally {clearTimeout(timer);}
      };
      if(punchQueue){
        let coords={};
        if(!session.punchFromAnywhere){
          if(!session.hasLocations){feedback(punchMessages.noLocation,'error');return;}
          feedback(punchMessages.locating,'pending');
          try {({coords}=await locate());}
          catch(error){
            feedback(punchMessages[error?.code===1?'locationDenied':error?.code===3?'locationTimeout':'locationUnavailable'],'error');
            return;
          }
        }
        const kind=pendingPunch?.account===queueAccount?nextKind:timing.kind;
        try {
          await punchQueue.enqueue({id:Crypto.randomUUID(),capturedAt,kind,latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy});
        } catch {
          feedback(['تعذّر حفظ البصمة على الجهاز. حاول مجددًا.','Could not save the punch on this device. Try again.','无法在本机保存打卡，请重试。'],'error');
          return;
        }
        setPendingPunch({account:queueAccount,kind});
        feedback(['تم حفظ البصمة','Punch saved','打卡已保存'],'success');
        void flushPunches().catch(()=>{});
        return;
      }
      const result = await submitPunch({
        timing, nextPunch: session.nextPunch, hasLocations: session.hasLocations, anywhere: session.punchFromAnywhere, online: true,
        locate,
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
        feedback(result.forwarded ? translate("تم تحويل الطلب لمسؤول الموافقة التالي.", "Request forwarded to the next approver.", "申请已转交下一位审批人。") : approved ? translate("تم اعتماد الطلب.", "Request approved.", "申请已批准。") : translate("تم رفض الطلب.", "Request declined.", "申请已拒绝。"));
        await reload().catch(() => {});
      } catch {
        feedback(translate("تعذّر إكمال الإجراء. حاول مرة أخرى.", "Could not complete the action. Try again.", "操作未完成，请重试。"), 'error');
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
    feedback(translate("أُلغي إرسال القرار.", "Decision cancelled.", "已取消提交决定。"));
  };

  const logout = async () => {
    const result = await employeeRequest(workspace, 'logout', {nativePushToken: pushToken() ?? undefined}).catch(() => null);
    if (result && result.ok === false) { feedback((language === 'ar' ? result.error : null) || translate("تعذّر تسجيل الخروج.", "Could not sign out.", "无法退出登录。"), 'error'); return; }
    await forgetLogin();
    setSession(null); setWorkspace(null); setPunches(null); setTab('home'); setForm(null); setHomeTool(null);
  };
  const openTab = key => { setTab(key); scroller.current?.scrollTo({y: 0, animated: false}); };

  return <View style={{flex: 1, backgroundColor: c.page}}>
    <TopBar count={unread.length} onBell={() => setBell(true)}/>
    <BellSheet visible={bell} items={employeeNotices(visible, now, language)} read={read} onRead={markRead} onClose={() => setBell(false)}
      onOpen={item => { setBell(false);
        if (item.request) setDetail({request: item.request, approval: true});
        else if (item.ownRequest) setDetail({request: item.ownRequest});
        else if (item.task || item.documentAlert) openTab('more');
        else openTab('home'); }}/>
    <View style={st.scrollArea} onLayout={e => ownCalendar.setViewport(e.nativeEvent.layout.height)}>
      <Animated.ScrollView ref={scroller} style={st.scrollArea} contentContainerStyle={[st.content, tab === 'attendance' && attendanceShare && st.shareClearance, ownCalendar.padding]} scrollEventThrottle={16}
        onScroll={Animated.event([{nativeEvent: {contentOffset: {y: scrollY}}}], {useNativeDriver: true, listener: ownCalendar.recordOffset})}>
        {/* body: linear-gradient(#142b30, #101c21 340px), starting under the 69 px top bar */}
        <Gradient from="#13282d" to={c.page} style={st.pageGlow}/>
        {tab === 'home' && <Home session={visible} shortcutAccount={workspace.prefix + ':' + visible.staffId} now={now} punches={punches} busy={busy}
          onPunch={punch} onOpenTeamAttendance={() => openTab('attendance')} onOpenRequests={() => openTab('requests')}
          onShortcut={type => type === 'document-wallet' || type === 'follow-up' ? setHomeTool(type === 'document-wallet' ? 'documents' : 'follow-up') : setForm(type)}
          onOpenRequest={(request, approval) => setDetail({request, approval})} onDecide={decide}/>}
        {tab === 'requests' && <Requests session={visible}
          onAdd={() => setForm('all')} onOpenRequest={(request, approval) => setDetail({request, approval})} onDecide={decide}/>}
        {tab === 'attendance' && <Attendance session={visible} scrollY={scrollY} api={(action, data) => employeeRequest(workspace, action, data)} onShareAction={setAttendanceShare} onOwnHeight={ownCalendar.setBody}
          onCorrection={date => setForm({kind: 'Missed punch', date})}/>}
        {tab === 'more' && <More session={visible} workspace={workspace}
          onNavigate={() => scroller.current?.scrollTo({y: 0, animated: false})} onChange={() => reload().catch(() => {})} onLogout={logout}/>}
      </Animated.ScrollView>
      {tab === 'attendance' && attendanceShare && <ShareButton {...attendanceShare} style={st.floatingShare}/>}
    </View>
    <BottomNav tab={tab} onTab={openTab}/>
    {(homeTool === 'documents' && visible.canViewDocuments || homeTool === 'follow-up' && visible.canManageFollowUp) &&
      <WorkTools key={homeTool} kind={homeTool} workspace={workspace} staffId={visible.staffId} onClose={() => setHomeTool(null)} onChange={() => reload().catch(() => {})}/>}
    <RequestDetails request={detail?.request} onClose={() => setDetail(null)}>
      {detail?.approval ? <ApprovalActions request={detail.request} onDecide={(...args) => { setDetail(null); decide(...args); }}/> : null}
    </RequestDetails>
    {queue.length ? <View pointerEvents="box-none" style={[st.queue, {bottom: 78 + insetsBottom}]}>
      {queue.map(item => <View key={item.id} style={st.countdown}>
        <Text accessibilityLiveRegion="polite" style={t(16, 400)}>{translate("إرسال القرار خلال ", "Sending decision in ", "提交倒计时：") + Math.max(0, Math.ceil((item.deadline - tick) / 1000)) + translate(" ث", " s", " 秒")}</Text>
        <Button label={translate("تراجع", "Undo", "撤销")} onPress={() => undo(item)} style={{minHeight: 36, paddingVertical: 4}}/>
      </View>)}
    </View> : null}
    {form ? <RequestForm kind={form.kind ?? form} date={form.date} session={visible} api={(action, data) => employeeRequest(workspace, action, data)}
      onClose={() => setForm(null)} onSent={() => { setForm(null); feedback(translate("تم إرسال الطلب.", "Request submitted.", "申请已提交。")); reload().catch(() => {}); }}/> : null}
    <Toast toast={toast}/>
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
  scrollArea: {flex: 1},
  shareClearance: {paddingBottom: 68},
  floatingShare: {position: 'absolute', alignSelf: 'center', bottom: 8},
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
});
