import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {Animated, AppState, Image, Platform, Pressable, ScrollView, StatusBar, Text, View} from 'react-native';
import {SafeAreaProvider, useSafeAreaInsets} from 'react-native-safe-area-context';
import {useFonts} from 'expo-font';
import * as Location from 'expo-location';
import * as Crypto from 'expo-crypto';
import {createPunchQueue} from './src/punch-queue.mjs';
import {enablePunchBackgroundSync} from './src/punch-background-task';
import {forgetPunchAccount} from './src/punch-background.mjs';
import {createPunchAttemptJournal} from './src/punch-attempt-journal.mjs';
import {deliverQueuedPunch} from './src/punch-delivery.mjs';
import {recordNativePunch} from './src/native-punch.mjs';
import {createReviewOutbox} from './src/review-outbox.mjs';
import {homePunchDisplay} from './src/punch-display.mjs';
import {clock, riyadhDay} from './src/format';
import {employeeRequest, origin} from './api';
import {shiftGeofenceScope} from './src/shift-geofence.mjs';
import {shiftGeofence} from './src/shift-geofence-task';
import {useShiftGeofence} from './src/use-shift-geofence';
import ShiftGeofenceDisclosure from './src/ShiftGeofenceDisclosure';
import {captureHome, homeAccount, homeSnapshots, matchesHomeAccount, offlineHome} from './src/offline-home.mjs';
import {checkoutClosesAt} from './punch-timing';
import {offlinePunchPlan} from './src/offline-punch-eligibility.mjs';
import {createThemedStyles, fontFiles, t, ThemeProvider, useTheme} from './src/theme';
import {Gradient, IconButton} from './src/ui';
import {Bell, Icon} from './src/icons';
import Home from './src/Home';
import PunchPilot from './src/PunchPilot';
import Requests from './src/Requests';
import {Button} from './src/cards';
import {RequestDetails} from './src/RequestSheet';
import RequestForm from './src/RequestForm';
import Login, {autoLogin, forgetLogin, readSavedLogin, savedLogin} from './src/Login';
import {openSavedAccount, readWhenUnlocked, sessionRefused, untilActive} from './src/restore-session.mjs';
import Attendance from './src/Attendance';
import {AttendanceCaptureHost} from './src/AttendanceCaptureHost';
import ShareButton from './src/ShareButton';
import {startAndroidShareCleanup} from './src/native-share';
import {startOtaUpdates} from './src/ota-updates';
import More from './src/More';
import WorkTools from './src/WorkTools';
import {LanguageProvider, useLanguage} from './src/language';
import BellSheet from './src/Bell';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {confirmFace, faceIdRequired} from './src/faceid';
import {onOpenNotification, registerPush} from './src/push';
import {createPushRegistration} from './src/push-registration.mjs';
import {employeeNotices} from './src/notices';
import {punchMessages, queuedPunchRejection} from './src/punch-feedback';

const brandMark = require('./assets/brand-mark.png');
const snapshots = homeSnapshots(AsyncStorage);
const walletPositionKey = (prefix, staffId) => 'dawamkom-wallet-position:' + prefix + ':' + staffId;

let walletPositionWrite = Promise.resolve();
function saveWalletPosition(key, accountId) {
  const write = walletPositionWrite.then(() => accountId === null
    ? AsyncStorage.removeItem(key) : AsyncStorage.setItem(key, accountId));
  walletPositionWrite = write.catch(() => {});
  return walletPositionWrite;
}
async function readWalletPosition(key) {
  await walletPositionWrite;
  try { return await AsyncStorage.getItem(key); } catch { return null; }
}
const emptyPunchJournal = {pending: [], receipts: []};
// Tab order as it appears on the phone, right to left.
const tabs = [
  ['home', 'home', ['الرئيسية', 'Home', '首页']],
  ['requests', 'requests', ['الطلبات', 'Requests', '申请']],
  ['attendance', 'attendance', ['الحضور', 'Attendance', '考勤']],
  ['more', 'more', ['المزيد', 'More', '更多']],
];

const pilotEnabled=process.env.EXPO_PUBLIC_DAWAMKOM_PUNCH_PILOT==='1';
const productionPunchQueue=['ios','android'].includes(Platform.OS) && process.env.EXPO_PUBLIC_DAWAMKOM_PUNCH_QUEUE==='1';
function AppEntry(){
  const {c} = useTheme();
  const [pilot,setPilot]=useState(false);
  const {label}=useLanguage();
  if(pilot)return <PunchPilot onClose={()=>setPilot(false)}/>;
  return <View style={{flex:1}}><EmployeeApp/>{pilotEnabled&&<Pressable accessibilityRole="button" onPress={()=>setPilot(true)} style={{padding:12,backgroundColor:'#2d6775'}}><Text style={[t(14,700,c.white),{textAlign:'center'}]}>{label('تجربة البصمة دون اتصال','Offline punch pilot','离线打卡试验')}</Text></Pressable>}</View>;
}

export default function App() {
  useEffect(startAndroidShareCleanup, []);
  useEffect(startOtaUpdates, []);
  return <SafeAreaProvider><ThemeProvider><AppContent/></ThemeProvider></SafeAreaProvider>;
}

function AppContent() {
  const [fontsLoaded] = useFonts(fontFiles);
  const {c, mode} = useTheme();
  return <>
    <StatusBar barStyle={mode === 'light' ? 'dark-content' : 'light-content'} backgroundColor={c.statusBar}/>
    {fontsLoaded ? <LanguageProvider><AttendanceCaptureHost><AppEntry/></AttendanceCaptureHost></LanguageProvider> : <View style={{flex: 1, backgroundColor: c.page}}/>}
  </>;
}

// .employee-topbar: 69 px, brand on the right, bell button on the left.
function TopBar({count, onBell}) {
  const {c} = useTheme();
  const st = useStyles();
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
  const {c} = useTheme();
  const st = useStyles();
  const {label: translate, rtl} = useLanguage();
  const insets = useSafeAreaInsets();
  return <View style={[st.nav, {paddingBottom: 8 + insets.bottom, flexDirection: rtl ? 'row-reverse' : 'row'}]} accessibilityRole="tablist">
    {tabs.map(([key, icon, names]) => {
      const label = translate(...names);
      const selected = tab === key;
      return <Pressable key={key} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{selected}}
        onPress={() => onTab(key)} style={[st.navItem, selected && st.navSelected]}>
        <Icon name={icon} size={26} color={selected ? c.mint : c.navInactive}/>
        <Text style={t(13, 400, selected ? c.mint : c.navInactive, {lineHeight: 18, textAlign: 'center', marginTop: 3})}>{label}</Text>
      </Pressable>;
    })}
  </View>;
}

// #employee-toast: drops in from the top for 4.2 seconds.
function Toast({toast}) {
  const {c, badge, mode} = useTheme();
  const st = useStyles();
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
  const [backgroundColor, color] = shown.tone === 'error'
    ? (mode === 'dark' ? ['#7b302c', '#fff2ef'] : badge.Declined)
    : shown.tone === 'pending' ? [c.panel, c.text] : badge.Approved;
  const tone = {backgroundColor, color, ...(shown.tone === 'pending' && {borderWidth: 1, borderColor: c.line})};
  return <Animated.View pointerEvents="none" accessibilityLiveRegion="polite" style={[st.toastWrap, {top: Math.max(10, insets.top), transform: [{translateY: y}]}]}>
    <View style={[st.toast, tone]}><Text style={t(16, 400, tone.color, {textAlign: 'center'})}>{shown.message}</Text></View>
  </Animated.View>;
}

function useOwnCalendarScroll(scroller, active) {
  const st = useStyles();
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
  const {c} = useTheme();
  const st = useStyles();
  const {language, label: translate} = useLanguage();
  const insetsBottom = useSafeAreaInsets().bottom;
  const [workspace, setWorkspace] = useState(null);
  const [session, setSession] = useState(null);
  const [punches, setPunches] = useState(null);
  const [tab, setTab] = useState('home');
  const [initialRequestScope, setInitialRequestScope] = useState('team');
  const [requestNavigation, setRequestNavigation] = useState({key: 0, filter: 'pending'});
  const [notificationRoute, setNotificationRoute] = useState(null);
  const [moreRootKey, setMoreRootKey] = useState(0);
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
  const [reviewView, setReviewView] = useState(null);
  const reviewOutbox = useRef(null);
  const [detail, setDetail] = useState(null);
  const [form, setForm] = useState(null);
  const scroller = useRef(null);
  const ownCalendar = useOwnCalendarScroll(scroller, tab === 'attendance');
  const scrollY = useRef(new Animated.Value(0)).current;
  const inFlight = useRef(false);
  const currentAccount = useRef(null);
  useEffect(() => () => {
    const account = currentAccount.current;
    if (account) {
      account.invalid = true;
      account.pushRegistration?.cancel();
    }
  }, []);

  useEffect(() => { const timer = setInterval(() => setTick(Date.now()), 1000); return () => clearInterval(timer); }, []);

  const closeAccount = useCallback(account => {
    if (!account || currentAccount.current !== account) return Promise.resolve();
    account.invalid = true;
    account.pushRegistration?.cancel();
    setSession(null); setWorkspace(null); setPunches(null); setTab('home'); setForm(null); setHomeTool(null);
    setDetail(null); setBell(false); setAttendanceShare(null);
    if (account.staffId) void shiftGeofence.stop(shiftGeofenceScope(origin, account.prefix, account.staffId)).catch(() => {});
    return snapshots.clear(account);
  }, []);

  const reload = useCallback(async (space = workspace, account = currentAccount.current, signal) => {
    const valid = () => account && !account.invalid && !account.signingOut && currentAccount.current === account && account.prefix === space?.prefix;
    if (!valid()) throw new Error('Session changed');
    const sequence = ++account.sequence;
    let result;
    try {
      result = await employeeRequest(space, 'session', undefined, {signal});
      if (!result.ok) throw Object.assign(new Error(result.error || 'Could not load the account.'), {status: result.status, refused: true});
    } catch (error) {
      if (valid() && sequence === account.sequence && sessionRefused(error)) await closeAccount(account);
      throw error;
    }
    if (!valid() || sequence !== account.sequence) throw new Error('Session changed');
    if (!matchesHomeAccount(account, result)) {
      await closeAccount(account);
      throw new Error('Session identity changed');
    }
    account.staffId = result.staffId;
    if (!account.walletRestored && (result.canViewWalletAccounts || result.canManageWalletAccounts)) {
      const id = await readWalletPosition(walletPositionKey(account.prefix, result.staffId));
      if (!valid() || sequence !== account.sequence) throw new Error('Session changed');
      account.walletRestored = true;
      if (id !== null) {
        // The wallet lives under المزيد: reopen it there, on the same account, after iOS restarts the app.
        setHomeTool(tool => tool ?? {kind: 'documents', accountId: id});
        setTab(current => current === 'home' ? 'more' : current);
      }
    }
    const next = {...result, clockOffset: Number.isFinite(result.serverNow) ? result.serverNow - Date.now() : 0};
    setWorkspace(space);
    setSession(next);
    await snapshots.write(account, captureHome(next)).catch(() => {});
    if (!valid() || sequence !== account.sequence) throw new Error('Session changed');
    const logs = await employeeRequest(space, 'punches?date=' + encodeURIComponent(next.today), undefined, {signal}).catch(() => null);
    if (!valid() || sequence !== account.sequence) throw new Error('Session changed');
    if (logs?.ok) setPunches({day: next.today, arrival: logs.arrival ?? null, departure: logs.departure ?? null});
    return next;
  }, [workspace, closeAccount]);

  const rememberWalletAccount = id => {
    const account = currentAccount.current;
    if (!account?.staffId || account.invalid || account.signingOut) return;
    const key = walletPositionKey(account.prefix, account.staffId);
    setHomeTool(tool => tool?.kind === 'documents' ? {...tool, accountId:id} : tool);
    return saveWalletPosition(key, id);
  };

  // Reopen the last account: its cookie session first, then the saved password if the person kept it.
  const [restoring, setRestoring] = useState(true);
  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    (async () => {
      await untilActive(AppState);
      if (!live) return;
      const saved = await readWhenUnlocked(readSavedLogin);
      if (!saved?.workspace || await readWhenUnlocked(faceIdRequired) && !await confirmFace(undefined, language)) {
        await shiftGeofence.stop().catch(() => {});
        return;
      }
      if (!live) return;
      const account = homeAccount(origin, saved.workspace, saved.email);
      currentAccount.current = account;
      const cached = await snapshots.read(account);
      if (!live || currentAccount.current !== account) return;
      account.staffId = cached?.staffId ?? null;
      const current = () => live && currentAccount.current === account;
      const timeLimit = cached ? 5000 : 15000;
      const outcome = await openSavedAccount({
        live: () => current() && !account.invalid,
        load: async () => {
          const attempt = new AbortController();
          const stop = () => attempt.abort();
          controller.signal.addEventListener('abort', stop);
          const timer = setTimeout(stop, timeLimit);
          try { await reload(saved.workspace, account, attempt.signal); }
          finally { clearTimeout(timer); controller.signal.removeEventListener('abort', stop); }
        },
        showSaved: () => {
          const home = offlineHome(cached);
          if (home) { setWorkspace(saved.workspace); setSession(home.session); setPunches(home.punches); }
          return Boolean(home);
        },
      });
      if (outcome === 'refused' && saved.password && current()) {
        const space = await autoLogin({face: false, language});
        if (space && current()) {
          const renewed = homeAccount(origin, space, saved.email);
          renewed.staffId = account.staffId;
          currentAccount.current = renewed;
          await reload(space, renewed);
        }
      }
    })().catch(() => {}).finally(() => { if (live) setRestoring(false); });
    return () => { live = false; controller.abort(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Once signed in: ask for notification permission and register this phone with the server.
  useEffect(() => {
    const account = currentAccount.current;
    if (!workspace || !session?.staffId || session.offlineSnapshot || !account ||
        account.invalid || account.signingOut || account.prefix !== workspace.prefix || account.staffId !== session.staffId) return;
    account.pushRegistration ??= createPushRegistration();
    void account.pushRegistration.register(signal =>
      registerPush((action, data) => employeeRequest(workspace, action, data, {signal}), language, signal));
  }, [workspace, session?.staffId, session?.offlineSnapshot, language]);
  // Tapping a notification opens the page it is about.
  useEffect(() => onOpenNotification(setNotificationRoute), []);
  useEffect(() => {
    if (!notificationRoute || !session?.staffId || !workspace?.prefix) return;
    if (notificationRoute.prefix !== workspace.prefix) { setNotificationRoute(null); return; }
    const {tab: target, requestId, scope} = notificationRoute;
    if (homeTool?.kind === 'documents') rememberWalletAccount(null);
    setBell(false); setDetail(null); setForm(null); setHomeTool(null); setTab(target);
    if (target !== 'requests' || !requestId) {
      if (target === 'requests' && scope === 'team') {
        setInitialRequestScope('team');
        setRequestNavigation(prev => ({key: prev.key + 1, filter: 'pending'}));
      }
      setNotificationRoute(null);
      return;
    }
    let live = true;
    setInitialRequestScope('own');
    const open = row => {
      if (!live) return;
      setRequestNavigation(prev => ({key: prev.key + 1, filter: row?.status === 'Approved' ? 'approved' : row?.status === 'Declined' ? 'declined' : 'pending'}));
      if (row) setDetail({request: row});
      else setToast({message: translate('تعذّر فتح هذا الطلب. راجع طلباتك.', 'Could not open this request. Check My requests.', '无法打开此申请，请查看我的申请。'), tone: 'error', at: Date.now()});
      setNotificationRoute(null);
    };
    const find = data => [data?.linkedOwnRequest, ...(data?.ownRequests ?? []), ...(data?.homeRequests ?? [])]
      .find(row => row && String(row.id) === requestId);
    const known = find(session);
    if (known && known.status !== 'Pending') open(known);
    else {
      const controller = new AbortController();
      employeeRequest(workspace, 'session?ownRequestId=' + encodeURIComponent(requestId), undefined, {signal: controller.signal})
        .then(result => open(result.ok && result.staffId === session.staffId ? find(result) : null)).catch(() => open(null));
      return () => { live = false; controller.abort(); };
    }
    return () => { live = false; };
  }, [notificationRoute, session?.staffId, workspace?.prefix]);

  const reviewScope = workspace?.prefix && session?.staffId ? JSON.stringify([origin, workspace.prefix, session.staffId]) : null;
  const reviewCallbacks = useRef(null);
  reviewCallbacks.current = {reload, translate};
  useEffect(() => {
    if (!reviewScope || session.offlineSnapshot) return;
    const outbox = createReviewOutbox({
      scope: reviewScope, actor: session.staffId, storage: AsyncStorage, uuid: () => Crypto.randomUUID(),
      send: ({correctionApproval, ...data}) => employeeRequest(workspace, correctionApproval ? 'correction-approval' : 'review-decision', data),
      update: items => setReviewView({scope: reviewScope, items}),
      finish: state => {
        const messages = {
          approved: ['تم اعتماد الطلب.', 'Request approved.', '申请已批准。'],
          declined: ['تم رفض الطلب.', 'Request declined.', '申请已拒绝。'],
          forwarded: ['تم تحويل الطلب لمسؤول الموافقة التالي.', 'Request forwarded to the next approver.', '申请已转交下一位审批人。'],
          undone: ['أُلغي إرسال القرار.', 'Decision cancelled.', '已取消提交决定。'],
          failed: ['تعذّر إكمال الإجراء. راجع حالة الطلب.', 'Could not complete the action. Check the request status.', '未能完成操作，请检查申请状态。'],
        };
        const messagesForState = messages[state] || messages.failed;
        setToast({message: reviewCallbacks.current.translate(...messagesForState), tone: state === 'failed' ? 'error' : undefined, at: Date.now()});
        reviewCallbacks.current.reload().catch(() => {});
      },
    });
    reviewOutbox.current = outbox;
    outbox.restore().catch(() => {});
    const listener = AppState.addEventListener('change', state => { if (state === 'active') outbox.resume().catch(() => {}); });
    return () => { reviewOutbox.current = null; outbox.stop(); listener.remove(); };
  }, [reviewScope, session?.offlineSnapshot]);

  // The website refreshes the visible session every 30 seconds.
  useEffect(() => {
    if (!workspace || !session) return;
    const refresh = () => {
      if (AppState.currentState === 'active') reload().catch(() => {});
    };
    const timer = setInterval(refresh, 30000);
    const listener = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => { clearInterval(timer); listener.remove(); };
  }, [workspace, session, reload]);
  useEffect(() => {
    if (!session?.offlineSnapshot || session.today === riyadhDay(tick + session.clockOffset)) return;
    const home = offlineHome(session, tick);
    if (home) { setSession(home.session); setPunches(home.punches); }
  }, [session, tick]);

  const useOfflinePolicy = (productionPunchQueue || pilotEnabled) && Boolean(session?.queuedPunchEnabled);
  const queueAccount = workspace && session?.staffId
    ? workspace.prefix + ':' + session.staffId : null;
  const punchQueue = useMemo(() => queueAccount ? createPunchQueue(AsyncStorage, queueAccount) : null, [queueAccount]);
  useEffect(() => {
    if (!useOfflinePolicy || !workspace || !session?.staffId || session.offlineSnapshot) return;
    void enablePunchBackgroundSync({prefix: workspace.prefix, staffId: session.staffId, language, timeFormat: session.timeFormat}).catch(() => {});
  }, [useOfflinePolicy, workspace, session?.staffId, session?.offlineSnapshot, session?.timeFormat, language]);
  const companyId = workspace?.prefix.slice('/company/'.length);
  const staffId = session?.staffId;
  const attemptJournal = useMemo(() => companyId && staffId ? createPunchAttemptJournal(AsyncStorage, companyId, staffId) : null, [companyId, staffId]);
  const [punchView, setPunchView] = useState(null);
  const activeQueue = useRef(null);
  const validatingQueue = useRef(null);
  const checkoutRetries = useRef(new Set());
  useLayoutEffect(() => {
    activeQueue.current = punchQueue;
    checkoutRetries.current.clear();
    return () => { activeQueue.current = null; };
  }, [punchQueue]);
  const refreshPunchView = useCallback(async () => {
    if (!punchQueue) return;
    const journal = await punchQueue.snapshot();
    if (activeQueue.current === punchQueue) setPunchView({account: queueAccount, journal});
  }, [punchQueue, queueAccount]);
  const flushPunches = useCallback(async () => {
    const account = currentAccount.current;
    const isCurrent = () => account && !account.invalid && !account.signingOut && currentAccount.current === account &&
      account.prefix === workspace?.prefix && account.staffId === staffId && activeQueue.current === punchQueue &&
      AppState.currentState === 'active';
    if (!punchQueue || !isCurrent()) return;
    if (session.offlineSnapshot) {
      const pending = await punchQueue.list();
      if (!pending.length || activeQueue.current !== punchQueue || validatingQueue.current === punchQueue) return;
      validatingQueue.current = punchQueue;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try { await reload(workspace, account, controller.signal); }
      finally {
        clearTimeout(timer);
        if (validatingQueue.current === punchQueue) validatingQueue.current = null;
      }
      return;
    }
    const request = async (action, data) => {
      if (!isCurrent()) throw new Error('Account changed');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try { return await employeeRequest(workspace, action, data, {signal:controller.signal}); }
      finally { clearTimeout(timer); }
    };
    let latestReceipt;
    // Observations have a separate endpoint and never block attendance delivery.
    void attemptJournal?.flush(event => request('punch-attempts', {...event, companyId})).catch(() => {});
    try {
      await punchQueue.flush((item, fresh) => deliverQueuedPunch(item, {companyId, staffId, request, isCurrent, fresh}),
        (receipt, item) => { latestReceipt = {receipt,item}; });
    } finally {
      await refreshPunchView().catch(() => {});
    }
    if (latestReceipt && isCurrent()) {
      const {receipt,item} = latestReceipt;
      const accepted = receipt.status === 'accepted';
      const messages = accepted ? punchMessages[item.kind === 'in' ? 'clockInConfirmed' : 'clockOutConfirmed'] : queuedPunchRejection(receipt.error);
      const time = clock(item.capturedAt, session.timeFormat, language);
      setToast({message:translate(...messages) + ' · ' + time,tone:accepted?'success':'error',at:Date.now()});
      void reload(workspace, account).catch(() => {});
    }
  }, [punchQueue,workspace,reload,translate,refreshPunchView,companyId,staffId,attemptJournal,session?.offlineSnapshot,session?.timeFormat,language]);
  useEffect(() => {
    if (!punchQueue) return;
    let delay=1000, timer, stopped=false, running=false;
    const sync = async () => {
      if (stopped || running) return;
      clearTimeout(timer);
      running=true;
      let remains=false;
      try {
        await flushPunches();
        remains=(await punchQueue.list()).length>0;
      } catch { remains=true; }
      finally {
        running=false;
        if (!stopped && AppState.currentState === 'active') {
          // A waiting punch is retried every few seconds while the app is open, so it sends soon after the
          // internet returns. Each try is one small request (or an instant failure while offline).
          timer=setTimeout(sync,remains?delay:5000);
          delay=remains?Math.min(delay*2,3000):1000;
        }
      }
    };
    void refreshPunchView().catch(()=>{});
    void sync();
    const sub = AppState.addEventListener('change', state => { if (state === 'active') { delay=1000; void sync(); } });
    return () => { stopped=true; clearTimeout(timer); sub.remove(); };
  }, [punchQueue,flushPunches,refreshPunchView]);

  useEffect(() => {
    if (!punchQueue || punchView?.account !== queueAccount || AppState.currentState !== 'active') return;
    const now = tick + session.clockOffset;
    const due = punchView.journal.pending.find(item => {
      const window = session.punchWindows?.find(shift => shift.start === item.shiftStart);
      const cutoff = checkoutClosesAt(window,item.flexible ? item.shiftEnd : null);
      return cutoff !== null && now >= cutoff && !checkoutRetries.current.has(item.id);
    });
    if (!due) return;
    checkoutRetries.current.add(due.id);
    void flushPunches().catch(() => {});
  }, [punchQueue,punchView,queueAccount,tick,session?.clockOffset,session?.punchWindows,flushPunches]);

  const checkoutPending = punchView?.account === queueAccount && punchView?.journal.pending.some(item => item.kind === 'out');
  const geofenceSettings = useShiftGeofence(workspace, session, currentAccount, checkoutPending,
    !restoring && !homeTool && !detail && !form && !bell && !notificationRoute);
  if (!session || !workspace || currentAccount.current?.signingOut) return <Login restoring={restoring} onSignedIn={async space => {
    const saved = await savedLogin();
    const account = homeAccount(origin, space, saved?.workspace?.prefix === space.prefix ? saved.email : null);
    currentAccount.current = account;
    await reload(space, account);
  }}/>;

  const now = tick + session.clockOffset;
  const queue = reviewScope && reviewView?.scope === reviewScope ? reviewView.items : [];
  const hidden = new Set(queue.map(item => item.id));
  const journal = punchView?.account === queueAccount ? punchView.journal : emptyPunchJournal;
  const localPlan = useOfflinePolicy && offlinePunchPlan(session.offlinePunchPolicy, journal, now, session.staffId);
  const day = riyadhDay(now);
  const homePunches = homePunchDisplay(day, punches, session.offlinePunchPolicy, journal);
  const visible = {...session, today: day, pendingPunches:journal.pending.length, ...(session.today !== day ? {scheduledPeriods: [], punchedInAt: null, punchedOutToday: false, arrivalClosesAt:null, departureClosesAt:null, checkoutMissing:false, flexibleActiveSince: null, flexibleCompletedMilliseconds: 0} : {}),
    ...(localPlan ? {timingKind: localPlan.timing.kind, punchAllowed:localPlan.timing.allowed} : {}), teamRequests: (session.teamRequests ?? []).filter(r => !hidden.has(r.id)),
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
      const locate=async()=>{
        const permission=await Location.requestForegroundPermissionsAsync();
        if(!permission.granted)throw {code:1};
        let timer;
        try {
          const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject({code:3}),15000);});
          return await Promise.race([Location.getCurrentPositionAsync({accuracy:Location.Accuracy.High}),timeout]);
        } finally {clearTimeout(timer);}
      };
      const account = currentAccount.current;
      const isCurrent = () => account && !account.invalid && !account.signingOut && currentAccount.current === account &&
        account.prefix === workspace.prefix && account.staffId === staffId && activeQueue.current === punchQueue;
      await recordNativePunch({session, companyId, useOfflinePolicy, attempt:{attemptId:Crypto.randomUUID(), capturedAt, platform:Platform.OS},
        queue:punchQueue, journal:attemptJournal, isCurrent, locate,
        feedback:(messages,tone) => { if (isCurrent()) feedback(messages,tone); },
        onQueued: item => {
          if (item.kind === 'out' && isCurrent()) void shiftGeofence.stop(shiftGeofenceScope(origin, workspace.prefix, staffId)).catch(() => {});
          feedback(translate(...punchMessages.pendingSync) + ' · ' + clock(item.capturedAt, session.timeFormat, language), 'pending');
          void refreshPunchView().catch(() => {});
          void flushPunches().catch(() => {});
        }});
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const reviewSaveFailed = () => feedback(translate('تعذّر حفظ الإجراء على الجهاز. أعد المحاولة.', 'Could not save the action on this device. Try again.', '无法在本机保存操作，请重试。'), 'error');
  const decide = (...args) => reviewOutbox.current?.decide(...args).catch(reviewSaveFailed);
  const undo = item => reviewOutbox.current?.undo(item.id).catch(reviewSaveFailed);
  const reviewMessage = item => {
    if (item.state === 'queued') return translate('استلم الخادم القرار.', 'Decision received by the server.', '服务器已收到决定。');
    if (item.state === 'waiting') return translate('القرار محفوظ على الجهاز بانتظار الاتصال.', 'Decision saved on this device, waiting for connection.', '决定已保存在本机，正等待网络。');
    if (item.state === 'login') return translate('سجّل الدخول لإكمال القرار.', 'Sign in to finish this decision.', '请登录以完成此操作。');
    if (item.state === 'checking') return translate('جارٍ التحقق من نتيجة القرار…', 'Checking decision status…', '正在检查决定状态…');
    return translate('جارٍ إرسال القرار…', 'Sending decision…', '正在提交决定…');
  };

  const logout = async () => {
    const account = currentAccount.current;
    if (!account || account.invalid || account.signingOut) return;
    account.signingOut = true;
    if (account.staffId) void forgetPunchAccount(AsyncStorage, account.prefix, account.staffId).catch(() => {});
    if (account.staffId) void shiftGeofence.stop(shiftGeofenceScope(origin, account.prefix, account.staffId)).catch(() => {});
    if (account.staffId) void saveWalletPosition(walletPositionKey(account.prefix, account.staffId), null);
    setRestoring(true);
    const nativePushToken = await account.pushRegistration?.stop();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      await Promise.all([
        closeAccount(account), forgetLogin(),
        employeeRequest(workspace, 'logout', {nativePushToken}, {signal: controller.signal}).catch(() => {}),
      ]);
    } finally { clearTimeout(timer); setRestoring(false); }
  };
  const openTab = (key, requestScope = 'team') => {
    if (key === 'requests') { setInitialRequestScope(requestScope); setRequestNavigation(prev => ({key: prev.key + 1, filter: 'pending'})); }
    if (key === 'more' && tab === 'more') setMoreRootKey(previous => previous + 1);
    setTab(key);
    scroller.current?.scrollTo({y: 0, animated: false});
  };

  return <View style={{flex: 1, backgroundColor: c.page}}>
    <TopBar count={unread.length} onBell={() => setBell(true)}/>
    <BellSheet visible={bell} items={employeeNotices(visible, now, language)} read={read} onRead={markRead} onClose={() => setBell(false)}
      onOpen={item => { setBell(false);
        if (item.request) setDetail({request: item.request, approval: true});
        else if (item.ownRequest) setDetail({request: item.ownRequest});
        else if (item.workAreaExit) openTab('attendance');
        else if ((item.followUpItemId || item.task?.id) && visible.canManageFollowUp) {
          setHomeTool({kind: 'follow-up', itemId: item.followUpItemId || item.task.id});
        }
        else if (item.task || item.documentAlert) openTab('more');
        else openTab('home'); }}/>
    <View style={st.scrollArea} onLayout={e => ownCalendar.setViewport(e.nativeEvent.layout.height)}>
      <Animated.ScrollView ref={scroller} style={st.scrollArea} contentContainerStyle={[st.content, tab === 'attendance' && attendanceShare && st.shareClearance, ownCalendar.padding]} scrollEventThrottle={16}
        onScroll={Animated.event([{nativeEvent: {contentOffset: {y: scrollY}}}], {useNativeDriver: true, listener: ownCalendar.recordOffset})}>
        {/* body: linear-gradient(#142b30, #101c21 340px), starting under the 69 px top bar */}
        <Gradient from={c.glow} to={c.page} style={st.pageGlow}/>
        {tab === 'home' && <Home session={visible} shortcutAccount={workspace.prefix + ':' + visible.staffId} now={now} punches={homePunches} busy={busy}
          onPunch={punch} onOpenTeamAttendance={() => openTab('attendance')} onOpenRequests={scope => openTab('requests', scope)}
          onShortcut={type => type === 'document-wallet' || type === 'follow-up' ? setHomeTool({kind: type === 'document-wallet' ? 'documents' : 'follow-up'}) : setForm(type)}
          onOpenRequest={(request, approval) => setDetail({request, approval})} onDecide={decide}/>}
        {tab === 'requests' && <Requests key={requestNavigation.key} session={visible} initialScope={initialRequestScope} initialFilter={requestNavigation.filter}
          onAdd={() => setForm('all')} onOpenRequest={(request, approval) => setDetail({request, approval})} onDecide={decide}/>}
        {tab === 'attendance' && <Attendance session={visible} scrollY={scrollY} api={(action, data) => employeeRequest(workspace, action, data)} onShareAction={setAttendanceShare} onOwnHeight={ownCalendar.setBody}
          onCorrection={date => setForm({kind: 'Missed punch', date})}/>}
        {tab === 'more' && <More key={moreRootKey} session={visible} workspace={workspace} geofenceSettings={geofenceSettings}
          onOpenWorkTool={kind => setHomeTool({kind})}
          onNavigate={() => scroller.current?.scrollTo({y: 0, animated: false})} onLogout={logout}/>}
      </Animated.ScrollView>
      {tab === 'attendance' && attendanceShare && <ShareButton {...attendanceShare} style={st.floatingShare}/>}
    </View>
    <BottomNav tab={tab} onTab={openTab}/>
    {(homeTool?.kind === 'documents' && (visible.canViewDocuments || visible.canManageDocuments || visible.canViewWalletAccounts || visible.canManageWalletAccounts) || homeTool?.kind === 'follow-up' && visible.canManageFollowUp) &&
      <WorkTools key={homeTool.kind} kind={homeTool.kind} initialTicketId={homeTool.itemId} initialAccountId={homeTool.accountId}
        workspace={workspace} staffId={visible.staffId} session={visible} onWalletAccountChange={rememberWalletAccount}
        onClose={() => { if (homeTool.kind === 'documents') rememberWalletAccount(null); setHomeTool(null); }} onChange={() => reload().catch(() => {})}/>}
    <RequestDetails workspace={workspace} request={detail?.request} onClose={() => setDetail(null)} leaveTypes={session?.leaveTypes}
      onDecide={detail?.approval ? (...args) => { setDetail(null); decide(...args); } : undefined}/>
    {queue.length ? <View pointerEvents="box-none" style={[st.queue, {bottom: 78 + insetsBottom}]}>
      {queue.map(item => <View key={item.id} style={st.countdown}>
        <Text accessibilityLiveRegion="polite" style={t(16, 400)}>{reviewMessage(item)}</Text>
        {item.state === 'queued' && (item.deadline == null || item.deadline > tick) &&
          <Button label={translate("تراجع", "Undo", "撤销")} onPress={() => undo(item)} style={{minHeight: 36, paddingVertical: 4}}/>}
      </View>)}
    </View> : null}
    {form ? <RequestForm kind={form.kind ?? form} date={form.date} session={visible} api={(action, data) => employeeRequest(workspace, action, data)}
      onClose={() => setForm(null)} onSent={() => { setForm(null); feedback(translate("تم إرسال الطلب.", "Request submitted.", "申请已提交。")); reload().catch(() => {}); }}/> : null}
    <ShiftGeofenceDisclosure settings={geofenceSettings}/>
    <Toast toast={toast}/>
  </View>;
}

const useStyles = createThemedStyles(c => ({
  topbar: {height: 69, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: c.topbar, borderBottomWidth: 1, borderBottomColor: c.line},
  brand: {flexDirection: 'row-reverse', alignItems: 'center', gap: 11},
  mark: {width: 40, height: 40, borderRadius: 11},
  count: {position: 'absolute', top: 3, left: 3, minWidth: 15, height: 12, borderRadius: 12, backgroundColor: c.danger, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center'},
  countText: {fontFamily: 'Tajawal_800ExtraBold', fontSize: 10, lineHeight: 12, color: c.white, textAlign: 'center'},
  content: {paddingTop: 12, paddingHorizontal: 12, paddingBottom: 24},
  scrollArea: {flex: 1},
  shareClearance: {paddingBottom: 68},
  floatingShare: {position: 'absolute', alignSelf: 'center', bottom: 8},
  pageGlow: {position: 'absolute', top: 0, left: 0, right: 0, height: 271},
  nav: {flexDirection: 'row-reverse', justifyContent: 'space-between', paddingTop: 8, paddingHorizontal: 12, backgroundColor: c.bottomBar,
    borderTopWidth: 1, borderTopColor: c.line},
  navItem: {width: 84, height: 56, padding: 3, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderTopWidth: 3, borderTopColor: 'transparent'},
  navSelected: {borderRadius: 0, borderTopColor: c.mint},
  toastWrap: {position: 'absolute', left: 12, right: 12, alignItems: 'center', zIndex: 10},
  toast: {paddingVertical: 12, paddingHorizontal: 18, borderRadius: 12, shadowColor: '#081216', shadowOpacity: 0.5, shadowRadius: 11, shadowOffset: {width: 0, height: 8}, elevation: 8},
  queue: {position: 'absolute', left: 12, right: 12, alignItems: 'center', gap: 6},
  countdown: {flexDirection: 'row-reverse', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: c.panel,
    borderWidth: 1, borderColor: c.line, borderRadius: 12, shadowColor: '#000', shadowOpacity: 0.27, shadowRadius: 7, shadowOffset: {width: 0, height: 4}, elevation: 6},
}));
