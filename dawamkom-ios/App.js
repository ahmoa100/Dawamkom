import OfflineHome, {validOfflineHome} from './OfflineHome';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, Image, Linking, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { nativeAppearance, nativeThemeMessage } from './appearance';
import { randomUUID } from 'expo-crypto';
import { offlinePunchPlan, offlinePositionError } from './offline-attendance';
import { attendanceDayTimes } from './offline-schedule';
import { attendanceClock, punchFeedbackText, punchMessages, punchSavedMessage } from './offline-punch-feedback';
import { attendanceStorage, readPolicy, writePolicy, readPunches, savePunch, removePunches,
  saveAttempt, readAttempts, acknowledgeAttempts, bindLegacyAttempts } from './offline-storage';

Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });

const origin = 'https://www.dawamkom.net';
const entry = { uri: origin + '/' };
const employeePath = /^\/company\/[a-f0-9-]{36}\/employee\/?$/i;
const isEmployeePage = url => typeof url === 'string' && url.startsWith(origin + '/') &&
  employeePath.test(url.slice(origin.length).split(/[?#]/, 1)[0]);

const locationBridge = `
  if (location.origin === ${JSON.stringify(origin)}) {
    window.ReactNativeWebView.postMessage(JSON.stringify({type:'appearance', theme:document.documentElement?.dataset.theme === 'light' ? 'light' : 'dark'}));
  }
  if (location.origin === ${JSON.stringify(origin)} && ${employeePath}.test(location.pathname)) {
    const pending = new Map();
    window.dawamkomLocationResult = (id, result) => {
      const callback = pending.get(id);
      if (!callback) return;
      pending.delete(id);
      clearTimeout(callback.timer);
      if (result.coords) callback.success(result);
      else callback.failure?.(result.error);
    };
    window.dawamkomNativePushAvailable = true;
    window.dawamkomOfflineAttendance = true;
    const punchWrites = new Map();
    window.dawamkomPunchStorageResult = (id, saved) => {
      const callback = punchWrites.get(id);
      if (!callback) return false;
      punchWrites.delete(id);
      callback(saved);
      return true;
    };
    window.dawamkomPersistPunch = punch => new Promise((resolve, reject) => {
      const id = punch.punchId;
      const timer = setTimeout(() => window.dawamkomPunchStorageResult(id, false), 5000);
      punchWrites.set(id, saved => {
        clearTimeout(timer);
        if (saved === true) resolve();
        else reject(new Error('Could not verify native punch storage'));
      });
      try {
        window.ReactNativeWebView.postMessage(JSON.stringify({type:'offline-attendance-store-punch',punch}));
      } catch { window.dawamkomPunchStorageResult(id, false); }
    });
    const notificationRequests = new Map();
    window.dawamkomNativePushResult = (id, result) => {
      const callback = notificationRequests.get(id);
      if (!callback) return;
      notificationRequests.delete(id);
      callback(result);
    };
    window.dawamkomRequestNativePush = requestPermission => new Promise(resolve => {
      const id = crypto.randomUUID();
      const timer = setTimeout(() => { notificationRequests.delete(id); resolve({error: true}); }, 30000);
      notificationRequests.set(id, result => { clearTimeout(timer); resolve(result); });
      window.ReactNativeWebView.postMessage(JSON.stringify({type:'attendance-notifications', id, requestPermission: requestPermission === true}));
    });
    window.dispatchEvent(new Event('dawamkom-native-ready'));
    navigator.geolocation.getCurrentPosition = (success, failure, options) => {
      const id = crypto.randomUUID();
      const timer = setTimeout(() => window.dawamkomLocationResult(id, {
        error: {code: 3, message: 'Location request timed out'}
      }), options?.timeout ?? 30000);
      pending.set(id, { success, failure, timer });
      window.ReactNativeWebView.postMessage(JSON.stringify({type:'attendance-location', id}));
    };
  }
  true;
`;

async function attendancePosition() {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) return { error: {code: 1, message: 'Location permission denied'} };
  const { coords, timestamp } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return { coords, timestamp };
}

const clockFormat=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const timeAt=value=>clockFormat.format(value);

function Dawamkom() {
  const web = useRef(null);
  const [revision, setRevision] = useState(0);
  const [failed, setFailed] = useState(false);
  const [theme, setTheme] = useState('dark');
  const [snapshot, setSnapshot] = useState(null);
  const [employeeReady, setEmployeeReady] = useState(false);
  const [pending, setPending] = useState([]);
  const [notice, setNotice] = useState(null);
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const showOfflineHome=Boolean(snapshot?.home&&(failed||!employeeReady));
  useEffect(()=>{
    if(!notice||notice.tone==='pending')return;
    const timer=setTimeout(()=>setNotice(null),4500);
    return ()=>clearTimeout(timer);
  },[notice]);
  const captureLock = useRef(false);
  const liveSnapshot = useRef(null);
  const auditRefill = useRef(null);
  useEffect(() => () => clearTimeout(auditRefill.current), []);
  const setPolicy = value => {
    liveSnapshot.current = value;
    setSnapshot(value);
  };
  useEffect(() => {
    void attendanceStorage(async () => {
      const saved = await readPolicy();
      if (saved) {
        setPolicy(saved);
        setPending(await readPunches(saved.policy.staffId));
      }
    }).catch(() => {});
  }, []);
  useEffect(() => {
    if (!failed&&!showOfflineHome) return;
    setNow(Date.now());
    const clock = setInterval(() => setNow(Date.now()), 1000);
    const retry = setInterval(() => {
      if (failed && AppState.currentState === 'active' && !captureLock.current) web.current?.reload();
    }, 8000);
    return () => { clearInterval(clock); clearInterval(retry); };
  }, [failed,showOfflineHome]);
  useEffect(()=>{
    const listener=AppState.addEventListener('change',state=>{
      if(state!=='active' || captureLock.current)return;
      if(failed)web.current?.reload();
      else web.current?.injectJavaScript(
        'if(location.origin===' + JSON.stringify(origin) + ')window.dawamkomResumePunchSync?.(); true;');
    });
    return ()=>listener.remove();
  },[failed]);
  const plan = offlinePunchPlan(snapshot?.policy,pending,now + (snapshot?.clockOffset ?? 0));
  const english = snapshot?.language === 'en';
  const label = (ar,en) => english ? en : ar;
  const report = (messages, tone='error', punchedAt) => {
    const message = messages[english ? 1 : 0];
    const text = punchFeedbackText(message, punchedAt, attendanceClock(english ? 'en' : 'ar', snapshot?.timeFormat));
    setNotice({text,tone});
  };

  async function captureOfflinePunch() {
    if (captureLock.current) return;
    captureLock.current = true;
    setBusy(true);
    let attempt;
    let coords = {};
    const recordStage = async (stage,reason) => {
      if (!attempt) return;
      const entry = {...attempt,...coords,stage,observedAt:Date.now(),reason};
      try { await attendanceStorage(() => saveAttempt(entry)); }
      catch { console.warn('Could not persist an offline punch observation'); }
    };
    try {
      const active = liveSnapshot.current;
      if (!active) return;
      const capturedAt = Date.now() + active.clockOffset;
      attempt = {attemptId:randomUUID(),companyId:active.companyId || 'unscoped',staffId:active.policy.staffId,
        kind:plan?.timing.kind ?? 'in',capturedAt,platform:Platform.OS};
      if (!active.companyId) attempt.scopePunchId = active.policy.punches.filter(punch => punch.punchId).at(-1)?.punchId;
      await recordStage('captured');
      const queued = await attendanceStorage(() => readPunches(active.policy.staffId));
      const check = offlinePunchPlan(active.policy,queued,capturedAt);
      if (!check) {
        await recordStage('blocked','Shift settings unavailable');
        report(['اتصل بالإنترنت لتحديث إعدادات الحضور.','Reconnect to refresh attendance settings.']);
        return;
      }
      attempt.kind = check.timing.kind;
      if (check.error) { await recordStage('blocked',check.error[1]); report(check.error); return; }
      if (!check.rules.anywhere) {
        report(punchMessages.locating,'pending');
        let timer;
        let result;
        try {
          result = await Promise.race([
            attendancePosition(),
            new Promise(resolve => { timer = setTimeout(() => resolve({error:{code:3}}),15000); }),
          ]);
        } catch {
          result = {error:{code:2}};
        } finally {
          clearTimeout(timer);
        }
        if (result.error) {
          const message = result.error.code === 1 ? punchMessages.locationDenied :
            result.error.code === 3 ? punchMessages.locationTimeout : punchMessages.locationUnavailable;
          await recordStage('blocked',message[1]);
          report(message);
          return;
        }
        coords = {latitude:result.coords.latitude,longitude:result.coords.longitude,accuracy:result.coords.accuracy};
        const issue = offlinePositionError(check.rules.sites,result.coords);
        if (issue) { await recordStage('blocked',issue[1]); report(issue); return; }
      }
      const {kind,shiftStart,shiftEnd,flexible} = check.timing;
      await attendanceStorage(async () => {
        if (liveSnapshot.current?.policy !== active.policy) throw new Error('Attendance policy changed');
        await savePunch({...coords,kind,shiftStart,shiftEnd,flexible,capturedAt,
          punchId:attempt.attemptId,queuedStaffId:active.policy.staffId});
        setPending(await readPunches(active.policy.staffId));
      });
      await recordStage('queued');
      report(punchSavedMessage(kind),'queued',capturedAt);
    } catch {
      await recordStage('failed','Local capture could not finish');
      report(punchMessages.localSaveUnverified);
    } finally {
      captureLock.current = false;
      setBusy(false);
    }
  }

  const appearance = nativeAppearance[showOfflineHome?snapshot.home.theme:theme];
  const frameStyle = {backgroundColor:appearance.background};

  async function restoreAttemptStages(url, companyId, staffId) {
    const entries = await readAttempts(companyId,staffId);
    if (!entries.length || liveSnapshot.current?.policy.staffId !== staffId || liveSnapshot.current.companyId !== companyId) return;
    web.current?.injectJavaScript(
      'if(location.href.split(/[?#]/)[0] === ' + JSON.stringify(url.split(/[?#]/)[0]) +
      ')window.dawamkomRestoreOfflineAttempts?.(' + JSON.stringify(entries) + '); true;');
  }

  async function handleMessage({ nativeEvent }) {
    let message;
    try { message = JSON.parse(nativeEvent.data); }
    catch { return; }
    const nextTheme = nativeThemeMessage(nativeEvent.url, message);
    if (nextTheme) { setTheme(nextTheme); return; }
    if (!isEmployeePage(nativeEvent.url)) return;
    const companyId = nativeEvent.url.slice(origin.length).split('/')[2];
    if (message.type === 'offline-attendance-store-punch') {
      const punch = message.punch;
      const id = punch?.punchId;
      if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return;
      let saved = false;
      try {
        await attendanceStorage(async () => {
          const active = liveSnapshot.current;
          if (!active || active.companyId !== companyId || active.policy.staffId !== punch.queuedStaffId)
            throw new Error('Attendance account changed');
          await savePunch(punch);
          setPending(entries => entries.some(entry => entry.punchId === id) ? entries : [...entries,punch]);
        });
        saved = true;
      } catch { /* The WebView must receive a failure when the write cannot be verified. */ }
      const page = JSON.stringify(nativeEvent.url.split(/[?#]/)[0].replace(/\/$/, ''));
      const recovery = saved ? 'window.dawamkomRestoreOfflinePunches?.(' + JSON.stringify([punch]) + ')' : '';
      web.current?.injectJavaScript(
        'if(location.origin+location.pathname.replace(/\\/$/, "") === ' + page + ') {' +
        'const acknowledged = window.dawamkomPunchStorageResult?.(' + JSON.stringify(id) + ',' + saved + ');' +
        (recovery ? 'if (!acknowledged) ' + recovery + ';' : '') + '} true;');
      return;
    }
    if (message.type === 'offline-attendance-audit-ack') {
      void attendanceStorage(async () => {
        if (message.companyId !== companyId || liveSnapshot.current?.companyId !== companyId ||
            liveSnapshot.current?.policy.staffId !== message.staffId || !message.entries?.length) return;
        await acknowledgeAttempts(companyId,message.staffId,message.entries);
        clearTimeout(auditRefill.current);
        auditRefill.current = setTimeout(() => {
          void attendanceStorage(() => restoreAttemptStages(nativeEvent.url,companyId,message.staffId)).catch(() => {});
        }, 200);
      }).catch(() => {});
      return;
    }
    if (message.type === 'offline-home-template' && validOfflineHome(message)) {
      void attendanceStorage(async () => {
        const active=liveSnapshot.current;
        if (!active || active.companyId !== companyId || active.policy.staffId !== message.staffId) return;
        const {type,staffId,...home}=message;
        const value={...active,home};
        await writePolicy(value);
        setPolicy(value);
      }).catch(() => {});
      return;
    }
    if (message.type === 'offline-attendance-unreachable') {
      setEmployeeReady(false);
      setFailed(true);
      return;
    }
    if (message.type === 'offline-attendance-policy') {
      void attendanceStorage(async () => {
        const policy = message.policy ?? (liveSnapshot.current?.companyId === companyId && liveSnapshot.current?.policy.staffId === message.staffId ?
          liveSnapshot.current.policy : null);
        if (!policy || policy.staffId !== message.staffId) {
          setPolicy(null);
          setPending([]);
          await writePolicy(null);
          return;
        }
        const clockOffset = message.policy ? policy.serverNow - Date.now() : liveSnapshot.current.clockOffset;
        const previous=liveSnapshot.current;
        const value = {companyId,policy,clockOffset,language:message.language,timeFormat:message.timeFormat,
          home:previous?.companyId===companyId && previous.policy.staffId===policy.staffId?previous.home:undefined};
        await writePolicy(value);
        setPolicy(value);
        setFailed(false);
        setEmployeeReady(true);
        setNotice(null);
        for (const punch of (Array.isArray(message.pending) ? message.pending : [])) {
          if (punch.queuedStaffId === policy.staffId) await savePunch(punch);
        }
        await removePunches(policy.staffId,policy.punches.map(punch => punch.punchId).filter(Boolean));
        const queued = await readPunches(policy.staffId);
        setPending(queued);
        if (queued.length) web.current?.injectJavaScript(
          'if(location.href.split(/[?#]/)[0] === ' + JSON.stringify(nativeEvent.url.split(/[?#]/)[0]) +
          ')window.dawamkomRestoreOfflinePunches?.(' + JSON.stringify(queued) + '); true;'
        );
        if (message.policy) await bindLegacyAttempts(companyId,policy.staffId,policy.punches);
        await restoreAttemptStages(nativeEvent.url,companyId,policy.staffId);
      }).catch(() => {});
      return;
    }
    if (message.type === 'offline-attendance-ack') {
      void attendanceStorage(async () => {
        if(liveSnapshot.current?.companyId!==companyId || liveSnapshot.current?.policy.staffId!==message.staffId)return;
        await removePunches(message.staffId,message.ids);
        setPending(await readPunches(message.staffId));
      }).catch(() => {});
      return;
    }

    if (typeof message?.id !== 'string' ||
        !/^[0-9a-f-]{36}$/.test(message.id)) return;
    if (message.type === 'attendance-notifications') {
      let result;
      try {
        if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('attendance', {name: 'تذكيرات الدوام', importance: Notifications.AndroidImportance.HIGH});
        let permissions = await Notifications.getPermissionsAsync();
        if (!permissions.granted && message.requestPermission === true) permissions = await Notifications.requestPermissionsAsync();
        if (!permissions.granted) result = {granted: false};
        else {
          const token = await Notifications.getExpoPushTokenAsync({projectId:'49a54c35-dba7-4b2f-a185-326bb8a5a08e'});
          result = {granted: true, token: token.data};
        }
      } catch { result = {error: true}; }
      web.current?.injectJavaScript('window.dawamkomNativePushResult?.(' + JSON.stringify(message.id) + ',' + JSON.stringify(result) + '); true;');
      return;
    }
    if (message.type !== 'attendance-location') return;
    let result;
    try { result = await attendancePosition(); }
    catch { result = { error: {code: 2, message: 'Position unavailable'} }; }
    web.current?.injectJavaScript(
      'window.dawamkomLocationResult?.(' + JSON.stringify(message.id) + ',' + JSON.stringify(result) + '); true;'
    );
  }

  function openExternal(url) {
    if (url?.startsWith('https://')) void Linking.openURL(url).catch(() => {});
  }

  let offlineArrival = '—', offlineDeparture = '—';
  let closedAttendance;
  if (showOfflineHome) {
    const currentTime = now + (snapshot.clockOffset ?? 0);
    const localDay = new Date(currentTime + 10800000).toISOString().slice(0,10);
    const ownPending = pending.filter(punch => punch.queuedStaffId === snapshot.policy.staffId);
    const times = attendanceDayTimes(localDay, [...snapshot.policy.punches, ...ownPending]);
    const clock = attendanceClock(english ? 'en' : 'ar', snapshot.timeFormat);
    if (times.arrival !== null) offlineArrival = clock.format(times.arrival);
    if (times.departure !== null) offlineDeparture = clock.format(times.departure);
    const arrivalClosesAt = snapshot.policy.arrivalClosesAt;
    const absent = plan && times.arrival === null && arrivalClosesAt != null && currentTime >= arrivalClosesAt;
    if (plan?.checkoutMissing || absent || !plan) {
      const minutes = snapshot.policy.workedMinutes;
      closedAttendance = {
        label:plan?.checkoutMissing ? label('سجل غير مكتمل','Incomplete record') : absent ? label('غائب','Absent') :
          label('افتح التطبيق باتصال لتحديث الحضور','Reconnect to refresh attendance'),
        total:minutes > 0 && plan ? [Math.floor(minutes/60),minutes%60].map(value=>String(value).padStart(2,'0')).join(':') : '—',
        ...(plan?.checkoutMissing && !plan.timing.allowed ? {button:label('انتهت نافذة الانصراف','Checkout window closed')} : {}),
      };
    }
  }
  return <SafeAreaView style={[styles.screen,frameStyle]}>
    <StatusBar barStyle={appearance.barStyle} backgroundColor={appearance.background} />
    <WebView key={revision} ref={web} source={entry} style={[styles.screen,frameStyle]}
      applicationNameForUserAgent="DawamkomNativePunch/1"
      originWhitelist={['*']}
      onShouldStartLoadWithRequest={request => {
        if (request.url.startsWith(origin + '/')) return true;
        if (request.navigationType === 'click') openExternal(request.url);
        return false;
      }}
      onOpenWindow={({ nativeEvent }) => openExternal(nativeEvent.targetUrl)}
      injectedJavaScript={locationBridge}
      onMessage={handleMessage}
      startInLoadingState
      renderLoading={() => <View style={[styles.loading,frameStyle]} accessibilityRole="progressbar" accessibilityLabel="جارٍ تحميل دوامكم"><Image source={require('./assets/icon.png')} style={styles.loadingLogo} /><Text style={[styles.loadingName,{color:appearance.text}]}>دوامكم</Text></View>}
      renderError={() => <View />}
      onError={() => {setEmployeeReady(false);setFailed(true);}}
      onLoad={({nativeEvent}) => {
        if (nativeEvent.url.startsWith(origin + '/') && !isEmployeePage(nativeEvent.url)) {
          if(!liveSnapshot.current?.home) setFailed(false);
        }
        if (nativeEvent.url.startsWith(origin + '/') && nativeEvent.url.includes('?signed-out=1')) {
          setEmployeeReady(true);
          setFailed(false);
          void attendanceStorage(async () => {
            setPolicy(null);
            setPending([]);
            await writePolicy(null);
          }).catch(() => {});
        }
      }}
      onHttpError={({ nativeEvent }) => {
        if (nativeEvent.statusCode >= 500 && nativeEvent.url === entry.uri) setFailed(true);
      }}
      onContentProcessDidTerminate={() => web.current?.reload()}
    />
    {showOfflineHome&&<OfflineHome home={snapshot.home} onPunch={captureOfflinePunch} states={{
      kind:plan?.timing.kind,busy,notice,
      inLabel:label('تسجيل حضور','Clock in'),outLabel:label('تسجيل انصراف','Clock out'),
      time:timeAt(now+(snapshot.clockOffset??0)),
      arrival:offlineArrival, departure:offlineDeparture, closedAttendance,
      syncNote:pending.length ? label('بصماتك محفوظة هنا بانتظار المزامنة.','Your punches are saved here and waiting to sync.') : '',
    }}/>}
    {failed && !showOfflineHome && <View style={[styles.recovery,frameStyle]}>
      {plan ? <>
        <Text style={[styles.loadingName,{color:appearance.text}]}>{label('الحضور والانصراف','Attendance')}</Text>
        <Pressable accessibilityRole="button" disabled={busy} style={styles.retry} onPress={captureOfflinePunch}>
          <Text style={styles.retryText}>{plan.timing.kind === 'out' ? label('تسجيل انصراف','Clock out') : label('تسجيل حضور','Clock in')}</Text>
        </Pressable>
        {notice && <Text accessibilityLiveRegion="polite" style={[styles.message,{
          color:notice.tone === 'success' ? '#65bb97' : notice.tone === 'error' ? (theme === 'dark' ? '#ffada5' : '#9d2727') : appearance.text,
        }]}>{notice.text}</Text>}
      </> : <Text style={[styles.message,{color:appearance.text}]}>
        {label('افتح دوامكم باتصال لتحديث إعدادات الحضور.','Open Dawamkom online to refresh attendance settings.')}
      </Text>}
      <Pressable accessibilityRole="button" disabled={busy} style={styles.retry} onPress={() => {
        setRevision(value => value + 1);
      }}><Text style={styles.retryText}>{label('إعادة المحاولة','Retry')}</Text></Pressable>
    </View>}
  </SafeAreaView>;
}

export default function App() {
  return <SafeAreaProvider><Dawamkom /></SafeAreaProvider>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#111d22' },
  loading: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 18 },
  loadingLogo: { width: 88, height: 88, borderRadius: 22 },
  loadingName: { fontSize: 28, fontWeight: '700' },
  recovery: { ...StyleSheet.absoluteFillObject, backgroundColor: '#111d22', justifyContent: 'center', alignItems: 'center', gap: 16 },
  message: { color: '#eef8f8', fontSize: 17, textAlign:'center', paddingHorizontal:24 },
  retry: { borderRadius: 10, backgroundColor: '#80caac', paddingVertical: 12, paddingHorizontal: 22 },
  retryText: { color: '#112823', fontSize: 16, fontWeight: '700' },
});
