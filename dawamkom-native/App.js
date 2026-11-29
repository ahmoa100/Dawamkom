import React, {createContext, useContext, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, AppState, Platform, Image, Modal, Pressable, ScrollView, StatusBar, StyleSheet, Switch, Text as NativeText, TextInput as NativeInput, View} from 'react-native';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import DateTimePicker from '@react-native-community/datetimepicker';
import {employeeRequest, employeeWorkspaces, request, fetchDocument, visualReview} from './api';
import {punchTiming} from './punch-timing';

import {File, Paths} from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import {employeeText} from './employee-chinese';
import {copy} from './interface-copy';

const dark = {hero:'#245054', heroMetric:'#3a5e61', background:'#111e24', panel:'#192d34', line:'#34505a', white:'#e7f2f4', muted:'#acc4cb', mint:'#80ccae', teal:'#216677'};
const palettes = {
  dark,
  light:{hero:'#d8eadc',heroMetric:'#e5efea',background:'#f0eee6',panel:'#e6eee5',line:'#acbfb4',white:'#172e2d',muted:'#3d5b54',mint:'#aadac1',teal:'#a4d9c0'},
  medium:{hero:'#c1d8cd',heroMetric:'#d2e1d9',background:'#9eb1ad',panel:'#bacbc2',line:'#859e94',white:'#142f2c',muted:'#34574e',mint:'#8ec4aa',teal:'#98cab5'},
};
const preferencesFile = new File(Paths.document,'dawamkom-interface.json');
function readPreferences() {
  try { return JSON.parse(preferencesFile.textSync()); } catch { return {}; }
}
const Interface = createContext(null);
const useInterface = ()=>useContext(Interface);
function Text({children,...props}) {
  const {translate}=useInterface();
  return <NativeText {...props}>{React.Children.map(children,item=>typeof item==='string'?translate(item):item)}</NativeText>;
}
function TextInput({placeholder,accessibilityLabel,...props}) {
  const {translate}=useInterface();
  return <NativeInput {...props} placeholder={translate(placeholder)} accessibilityLabel={translate(accessibilityLabel)}/>;
}
const isPreview = process.env.EXPO_PUBLIC_DAWAMKOM_ORIGIN === 'https://www.eazyabcworld2.com';
const previewManagerEmail = 'manager@cedar.example';
const icon = require('./assets/icon.png');
const bell = require('./assets/bell.png');
const fingerprint = require('./assets/fingerprint.png');
const navIcons = {
  home: [require('./assets/nav-home.png'), require('./assets/nav-home-selected.png')],
  requests: [require('./assets/nav-requests.png'), require('./assets/nav-requests-selected.png')],
  attendance: [require('./assets/nav-attendance.png'), require('./assets/nav-attendance-selected.png')],
  profile: [require('./assets/nav-profile.png'), require('./assets/nav-profile-selected.png')],
  more: [require('./assets/nav-more.png'), require('./assets/nav-more-selected.png')],
};
const formatTime = value => value ? new Intl.DateTimeFormat('ar-SA', {
  timeZone:'Asia/Riyadh', hour:'2-digit', minute:'2-digit',
}).format(new Date(value)) : '—';
const duration = minutes => Number.isFinite(minutes) ? Math.floor(minutes / 60) + ' س ' + minutes % 60 + ' د' : '—';

function Action({children, onPress, disabled}) { const {styles,colors,language,translate}=useInterface();
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={({pressed}) => [styles.action, (pressed || disabled) && styles.dimmed]}>{children}</Pressable>;
}
function Heading({children}) { const {styles,colors,language,translate}=useInterface(); return <Text accessibilityRole="header" style={styles.heading}>{children}</Text>; }
function Copy({children}) { const {styles,colors,language,translate}=useInterface(); return <Text style={styles.copy}>{children}</Text>; }
function Metric({label, value}) { const {styles,colors,language,translate}=useInterface();
  return <View style={styles.metric}><Copy>{label}</Copy><Text style={styles.value}>{value}</Text></View>;
}

export default function App() {
  const [saved] = useState(readPreferences);
  const [language,setLanguage] = useState(['ar','en','zh-CN'].includes(saved.language)?saved.language:'ar');
  const [theme,setTheme] = useState(Object.hasOwn(palettes,saved.theme)?saved.theme:'dark');
  const [faceIdEnabled,setFaceIdEnabled]=useState(saved.faceIdEnabled===true);
  const colors=palettes[theme], styles=makeStyles(colors,language==='ar');
  const translate=value=>{
    if(typeof value!=='string'||language==='ar')return value;
    const tail=/^(.*?)((?: ·)? \d+)$/.exec(value);
    if(tail && copy[tail[1]])return employeeText(language,tail[1],copy[tail[1]])+tail[2];
    return employeeText(language,value,copy[value]??value);
  };
  useEffect(()=>{
    try { if(!preferencesFile.exists)preferencesFile.create(); preferencesFile.write(JSON.stringify({language,theme,faceIdEnabled})); } catch { /* Settings remain in memory if storage is unavailable. */ }
  },[language,theme,faceIdEnabled]);
  return <Interface.Provider value={{language,setLanguage,theme,setTheme,faceIdEnabled,setFaceIdEnabled,colors,styles,translate}}>
    <SafeAreaProvider><SafeAreaView style={styles.screen} edges={['top','bottom']}>
      <StatusBar barStyle={theme==='dark'?'light-content':'dark-content'} />
      <EmployeeApp/>
    </SafeAreaView></SafeAreaProvider>
  </Interface.Provider>;
}

function AppHeader({onNotifications}) { const {styles,colors,language,translate}=useInterface();
  return <View style={styles.header}>
    <Image source={icon} style={styles.logo}/><Text style={styles.brand}>دوامكم</Text><View style={styles.headerSpacer}/>
    {onNotifications && <Pressable accessibilityRole="button" accessibilityLabel="التنبيهات" onPress={onNotifications} style={styles.noticeButton}>
      <Image accessible={false} source={bell} style={styles.bell}/>
    </Pressable>}
  </View>;
}

function Notifications({session, close}) { const {styles,colors,language,translate}=useInterface();
  const notices = [
    ...(session.documentAlerts ?? []).map(item=>({key:'document:'+item.id,title:item.name,date:item.expiresOn})),
    ...(session.assignedTasks ?? []).map(item=>({key:'task:'+item.id,title:item.name,date:item.dueOn})),
  ];
  return <Modal visible animationType="slide" onRequestClose={close}>
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Heading>التنبيهات</Heading>
        <Pressable accessibilityRole="button" accessibilityLabel="إغلاق" style={styles.noticeButton} onPress={close}><Text style={styles.actionText}>×</Text></Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        {notices.length ? notices.map(item=><View key={item.key} style={styles.panel}>
          <Heading>{item.title}</Heading>{item.date && <Copy>{requestDate(item.date)}</Copy>}
        </View>) : <View style={styles.panel}><Copy>لا توجد تنبيهات حاليًا.</Copy></View>}
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}

const savedLoginKey='dawamkom.saved-login';
const savedLoginMarker='dawamkom.has-saved-login';
const savedLoginOptions={
  requireAuthentication:true,
  keychainAccessible:SecureStore.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY,
  authenticationPrompt:'استخدم بصمة الوجه لفتح كلمة المرور المحفوظة',
};
function EmployeeApp() { const {styles,colors,language,translate,faceIdEnabled}=useInterface();
  const [pendingDecision,setPendingDecision]=useState(null);
  const [hiddenDecisions,setHiddenDecisions]=useState(new Set());
  const [decisionNotice,setDecisionNotice]=useState('');
  const decisionTimer=useRef(null);
  useEffect(()=>()=>clearTimeout(decisionTimer.current),[]);
  useEffect(()=>{
    if(!pendingDecision)return;
    const interval=setInterval(()=>{
      setPendingDecision(current=>current?{...current,seconds:Math.max(1,Math.ceil((current.deadline-Date.now())/1000))}:null);
    },250);
    return ()=>clearInterval(interval);
  },[Boolean(pendingDecision)]);

  const [email,setEmail] = useState('');
  const [password,setPassword] = useState('');
  const [savePassword,setSavePassword]=useState(false);
  const [savedLogin,setSavedLogin]=useState(false);
  const [canSavePassword,setCanSavePassword]=useState(false);
  useEffect(()=>{
    if(Platform.OS!=='ios'||visualReview)return;
    let active=true;
    Promise.all([SecureStore.isAvailableAsync(),LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.supportedAuthenticationTypesAsync(),SecureStore.getItemAsync(savedLoginMarker)])
      .then(([available,enrolled,types,marker])=>{
        if(!active)return;
        setCanSavePassword(available&&enrolled&&types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION));
        setSavedLogin(marker==='1');
      }).catch(()=>{});
    return ()=>{active=false;};
  },[]);
  const [matches,setMatches] = useState([]);
  const [workspace,setWorkspace] = useState(null);
  const [session,setSession] = useState(null);
  const [faceLocked,setFaceLocked]=useState(false);
  const [faceMessage,setFaceMessage]=useState('');
  const faceAuthenticating=useRef(false);
  useEffect(()=>{
    if(!session || !faceIdEnabled || Platform.OS!=='ios' || visualReview)return;
    const sub=AppState.addEventListener('change',state=>{
      if(state==='background' && !faceAuthenticating.current)setFaceLocked(true);
    });
    return ()=>sub.remove();
  },[Boolean(session),faceIdEnabled]);
  async function unlockWithFaceId(){
    if(faceAuthenticating.current)return;
    faceAuthenticating.current=true;
    try {
      const result=await LocalAuthentication.authenticateAsync({promptMessage:translate('فتح دوامكم ببصمة الوجه'),disableDeviceFallback:true});
      if(result.success){setFaceLocked(false);setFaceMessage('');}
      else setFaceMessage('تعذّر التحقق ببصمة الوجه.');
    } catch {setFaceMessage('تعذّر التحقق ببصمة الوجه.');}
    finally {faceAuthenticating.current=false;}
  }
  const [tab,setTab] = useState('home');
  const [team,setTeam] = useState(false);
  const [notifications,setNotifications] = useState(false);
  const [requestOpen,setRequestOpen] = useState(null);
  const [walletOpen,setWalletOpen] = useState(false);
  const [quickSettings,setQuickSettings] = useState(false);
  const [hiddenQuick,setHiddenQuick] = useState(['Loan request','Shift change']);
  const shortcutOptions=[
    ['Missed punch','تصحيح البصمة',0],['leave','إجازة',1],['Attendance excuse','الاستئذان',2],
    ['Loan request','سلفة',1],['Shift change','تغيير الفترة',2],
  ].filter(([type])=>type==='leave'?session?.leaveTypes?.length:session?.attendanceTypes?.includes(type));
  const toggleShortcut=type=>setHiddenQuick(items=>items.includes(type)?items.filter(item=>item!==type):[...items,type]);
  const openRequest = (type='',date)=>setRequestOpen({type,date});
  const [busy,setBusy] = useState(false);
  const [needsRefresh,setNeedsRefresh] = useState(false);
  const [message,setMessage] = useState('');
  const [clock,setClock] = useState(Date.now());
  const busyRef = useRef(false);
  useEffect(() => {
    const timer=setInterval(() => setClock(Date.now()),1000);
    return () => clearInterval(timer);
  },[]);
  const run = async action => {
    if (busyRef.current) return;
    busyRef.current=true;
    setBusy(true);
    setMessage('');
    try { await action(); }
    catch (error) { setMessage(error.message || 'تعذّر إكمال الإجراء.'); }
    finally { busyRef.current=false; setBusy(false); }
  };
  const reload = async (account = workspace) => {
    const result=await employeeRequest(account,'session');
    if (!result.ok) throw new Error(result.error || 'تعذّر تحميل الحساب.');
    setNeedsRefresh(false);
    setSession({...result, clockOffset:Number.isFinite(result.serverNow) ? result.serverNow-Date.now() : 0});
  };
  const lookup = (address = email) => run(async () => {
    const normalizedEmail = address.trim().toLowerCase();
    setEmail(normalizedEmail);
    setMatches([]);
    const choices = await employeeWorkspaces(normalizedEmail);
    if (!choices.length) throw new Error(isPreview
      ? 'هذا البريد غير موجود في النسخة التجريبية. استخدم بريد المدير التجريبي أدناه.'
      : 'لم نجد حساب موظف لهذا البريد.');
    setMatches(choices);
    if (choices.length===1) setWorkspace(choices[0]);
  });
  const authenticate = async (account,address,secret) => {
    const result=await employeeRequest(account,'login',{email:address,password:secret});
    if (!result.approved) throw new Error(result.changeRequired ? 'هذا الجهاز يحتاج اعتمادًا من حسابك الحالي.' : result.error || 'تعذّر تسجيل الدخول.');
    setPassword('');
    await reload(account);
    setWorkspace(account);
    setEmail(address);
  };
  const login = () => run(async () => {
    const address=email.trim().toLowerCase();
    await authenticate(workspace,address,password);
    if(!savePassword||!canSavePassword)return;
    try {
      await SecureStore.setItemAsync(savedLoginKey,JSON.stringify({workspace,email:address,password}),savedLoginOptions);
      await SecureStore.setItemAsync(savedLoginMarker,'1');
      setSavedLogin(true);
    } catch {setMessage('تم تسجيل الدخول، وتعذّر حفظ كلمة المرور على هذا الجهاز.');}
    finally {setSavePassword(false);}
  });
  const loginWithSavedPassword=()=>run(async()=>{
    let entry;
    try {
      const raw=await SecureStore.getItemAsync(savedLoginKey,savedLoginOptions);
      entry=raw?JSON.parse(raw):null;
    }catch{throw Error('تعذّر فتح كلمة المرور المحفوظة. جرّب بصمة الوجه أو سجّل الدخول يدويًا.');}
    if(!entry?.email||!entry?.password||!/^\/company\/[a-f0-9-]{36}$/i.test(entry.workspace?.prefix??'')){
      throw Error('كلمة المرور المحفوظة غير متاحة. سجّل الدخول يدويًا.');
    }
    await authenticate(entry.workspace,entry.email,entry.password);
  });
  const removeSavedPassword=()=>run(async()=>{
    await SecureStore.deleteItemAsync(savedLoginKey,savedLoginOptions);
    await SecureStore.deleteItemAsync(savedLoginMarker);
    setSavedLogin(false);
    setSavePassword(false);
    setMessage('تم حذف كلمة المرور المحفوظة من هذا الجهاز.');
  });
  const logout = () => run(async () => {
    const result=await employeeRequest(workspace,'logout',{});
    if (!result.ok) throw new Error(result.error || 'تعذّر تسجيل الخروج.');
    setFaceLocked(false); setFaceMessage('');
    setSession(null); setWorkspace(null); setMatches([]); setTab('home'); setTeam(false); setPassword('');
  });

  if (!session && visualReview) return <><AppHeader/><ScrollView contentContainerStyle={styles.body}>
    <Heading>معاينة شاشات دوامكم</Heading>
    <Copy>حسابات وهمية لمراجعة الواجهة</Copy>
    {['employee','manager'].map(role=><Action key={role} disabled={busy} onPress={()=>run(async()=>{
      const [choice]=await employeeWorkspaces(role+'@example.invalid');
      const result=await employeeRequest(choice,'session');
      setWorkspace(choice);setSession({...result,clockOffset:0});
    })}><Text style={styles.actionText}>{role==='employee'?'عرض الموظف':'عرض المدير'}</Text></Action>)}
  </ScrollView></>;
  if (!session) return <><AppHeader/><ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
    <Heading>{workspace?.name || 'تسجيل الدخول'}</Heading>
    {isPreview && <Copy>نسخة تجريبية لحسابات الاختبار.</Copy>}
    {!workspace && <TextInput style={styles.input} value={email} onChangeText={value=>{setEmail(value);setMatches([]);}} autoCapitalize="none"
      autoCorrect={false} editable={!busy} autoComplete="email" keyboardType="email-address" placeholder="البريد الإلكتروني" placeholderTextColor={colors.muted} accessibilityLabel="البريد الإلكتروني"/>}
    {workspace && <TextInput style={styles.input} value={password} onChangeText={setPassword} secureTextEntry
      autoComplete="current-password" placeholder="كلمة المرور" placeholderTextColor={colors.muted} accessibilityLabel="كلمة المرور"/>}
    {workspace&&canSavePassword&&<View style={styles.requestSummary}>
      <Copy>حفظ كلمة المرور على هذا الآيفون</Copy>
      <Switch accessibilityLabel={translate('حفظ كلمة المرور على هذا الآيفون')} value={savePassword} onValueChange={setSavePassword} disabled={busy}/>
    </View>}
    {!workspace&&savedLogin&&<View style={styles.requestFilters}>
      {canSavePassword&&<RequestFilter label="الدخول ببصمة الوجه" onPress={loginWithSavedPassword}/>}
      <RequestFilter label="حذف كلمة المرور المحفوظة" onPress={removeSavedPassword}/>
    </View>}

    {!workspace && matches.map(item=><Action key={item.prefix} disabled={busy} onPress={()=>setWorkspace(item)}><Text style={styles.actionText}>{item.name}</Text></Action>)}
    <Action disabled={busy || (workspace ? !password : !email.trim())} onPress={workspace ? login : () => lookup()}>
      <Text style={styles.actionText}>{workspace ? 'دخول' : 'متابعة'}</Text>
    </Action>
    {workspace && <Pressable accessibilityRole="button" disabled={busy} onPress={()=>{setWorkspace(null);setPassword('');setMessage('');}}><Copy>تغيير البريد</Copy></Pressable>}
    {isPreview && !workspace && <Action disabled={busy} onPress={() => lookup(previewManagerEmail)}>
      <Text style={styles.actionText}>استخدام بريد المدير التجريبي</Text>
    </Action>}
    {busy && <ActivityIndicator color={colors.mint}/>}
    {!!message && <Copy>{message}</Copy>}
  </ScrollView></>;

  if(faceLocked && faceIdEnabled)return <><AppHeader/><View style={styles.body}>
    <Heading>فتح دوامكم ببصمة الوجه</Heading>
    <Action onPress={unlockWithFaceId}><Text style={styles.actionText}>فتح ببصمة الوجه</Text></Action>
    <RequestFilter label="تسجيل الخروج" onPress={logout}/>
    {!!(faceMessage||message)&&<Copy>{faceMessage||message}</Copy>}
  </View></>;

  const now=clock+(session.clockOffset??0);
  const riyadhTime=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(now));
  const greeting=Number(riyadhTime.slice(0,2))<12?'صباح الخير،':'مساء الخير،';
  const firstName=session.name?.trim().split(/\s+/u)[0];
  const todayLabel=new Intl.DateTimeFormat(language==='ar'?'ar-SA-u-ca-gregory-nu-latn':language,{timeZone:'Asia/Riyadh',weekday:'long'}).format(new Date(session.today+'T12:00:00+03:00'));
  const timing=punchTiming(session.punchWindows ?? [],now,session.nextPunch,session.openShiftStart,session.lastFlexiblePunch);
  const punch=()=>run(async () => {
    let coords={};
    if (!session.punchFromAnywhere && session.hasLocations) {
      const permission=await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) throw new Error('اسمح للتطبيق بالوصول إلى الموقع ثم حاول مرة أخرى.');
      const position=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.High});
      const {latitude,longitude,accuracy}=position.coords;
      coords={latitude,longitude,accuracy};
    }
    let result;
    setNeedsRefresh(true);
    try { result=await employeeRequest(workspace,'punch',{kind:timing.kind,...coords}); }
    catch { throw new Error('تعذّر تأكيد الحفظ. راجع سجل الحضور قبل إعادة المحاولة.'); }
    if (result.status>=500) throw new Error('تعذّر تأكيد الحفظ. راجع سجل الحضور قبل إعادة المحاولة.');
    if (!result.ok) {
      setNeedsRefresh(false);
      throw new Error(result.error || 'لم تُسجّل البصمة.');
    }
    if (!result.saved) throw new Error('تعذّر تأكيد الحفظ. راجع سجل الحضور قبل إعادة المحاولة.');
    setMessage(result.outsideTimeWindow ? 'حُفظت البصمة خارج الوقت المسموح.' : 'تم حفظ البصمة.');
    try { await reload(); }
    catch { setMessage('تم حفظ البصمة. حدّث السجل قبل تسجيل بصمة أخرى.'); }
  });
  const undoDecision=()=>{
    clearTimeout(decisionTimer.current);
    decisionTimer.current=null;setPendingDecision(null);
  };
  const queueDecision=(item,approved,reason)=>{
    if(decisionTimer.current!==null||hiddenDecisions.has(item.id))return false;
    setDecisionNotice('');
    setPendingDecision({seconds:5,deadline:Date.now()+5000});
    decisionTimer.current=setTimeout(async()=>{
      decisionTimer.current=null;setPendingDecision(null);
      setHiddenDecisions(current=>new Set(current).add(item.id));
      try{
        const note=approved?{}:{rejectionNote:reason.trim()};
        const result=item.browser
          ? await employeeRequest(workspace,'device-approval',{staffId:item.staffId,requestId:item.id,decision:approved?'approve':'reject',...note})
          : await employeeRequest(workspace,'team-decision',{id:item.id,status:approved?'Approved':'Declined',...note});
        if(!result.ok)throw Error(result.error || 'تعذّر حفظ القرار.');
        setDecisionNotice(result.forwarded?'تم تحويل الطلب لمسؤول الموافقة التالي.':approved?'تم اعتماد الطلب.':'تم رفض الطلب.');
        try {await reload();} catch {return;}
      }catch(error){setDecisionNotice(error.message);}
      setHiddenDecisions(current=>{const next=new Set(current);next.delete(item.id);return next;});
    },5000);
    return true;
  };
  const awaiting = actionableTeamRequests(session).filter(item=>!hiddenDecisions.has(item.id));
  const [firstPending] = awaiting;
  const recent=session.recentPunches ?? [];
  const todayPunches=recent.filter(item => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date(item.time))===session.today);
  const tabs=[['home','الرئيسية'],['requests','الطلبات'],['attendance','الحضور'],['account',session.canReviewTeam?'المزيد':'حسابي']];
  return <>
    <AppHeader onNotifications={()=>setNotifications(true)}/>
    {requestOpen && <RequestComposer workspace={workspace} session={session} initial={requestOpen} close={()=>setRequestOpen(null)}
      onSaved={async()=>{setRequestOpen(null);setMessage('تم إرسال الطلب.');await reload();}}/>}
    {quickSettings && <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={()=>setQuickSettings(false)}>
      <SafeAreaView style={styles.screen}><ScrollView contentContainerStyle={styles.body}>
        <View style={styles.requestSummary}><Heading>عمليات سريعة</Heading><RequestFilter label="تم" onPress={()=>setQuickSettings(false)}/></View>
        {shortcutOptions.map(([type,label])=><RequestFilter key={type} label={label} selected={!hiddenQuick.includes(type)} onPress={()=>toggleShortcut(type)}/>)}
      </ScrollView></SafeAreaView>
    </Modal>}
    {walletOpen && session.canViewDocuments && <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={()=>setWalletOpen(false)}>
      <SafeAreaView style={styles.screen}><ScrollView contentContainerStyle={styles.body}>
        <View style={styles.requestSummary}><Heading>محفظة المستندات</Heading><RequestFilter label="إغلاق" onPress={()=>setWalletOpen(false)}/></View>
        <DocumentWallet workspace={workspace}/>
      </ScrollView></SafeAreaView>
    </Modal>}
    {notifications && <Notifications session={session} close={()=>setNotifications(false)}/>}
    <ScrollView contentContainerStyle={styles.body}>
      {tab==='home' && <>
        <View style={styles.homeGreeting}><Heading>{greeting} {firstName}</Heading><Copy>{todayLabel} {requestDate(session.today)}</Copy></View>
        <View style={styles.hero}>
          <View style={styles.requestSummary}><Heading>حضوري اليوم</Heading>
            <Text style={styles.heroStatus}>{session.punchedInAt?'في العمل':session.punchedOutToday?'سجّل انصرافًا':'لم يسجل بعد'}</Text>
          </View>
          <Text style={styles.clock}>{riyadhTime}</Text>
          {!!session.scheduledPeriods?.length&&<Copy>{session.scheduledPeriods.map(period=>[period.name,[period.start,period.end].filter(Boolean).join(' – ')].filter(Boolean).join('  ')).join(' · ')}</Copy>}
          <View style={styles.row}>
            <Metric label="الحضور" value={formatTime(todayPunches.findLast(item=>item.kind==='in')?.time)}/>
            <Metric label="الانصراف" value={formatTime(todayPunches.find(item=>item.kind==='out')?.time)}/>
            <Metric label="ساعات العمل" value={duration(Number.isFinite(session.flexibleCompletedMilliseconds) && session.flexibleDay ? Math.floor(session.flexibleCompletedMilliseconds/60000) : undefined)}/>
          </View>
          <Action onPress={punch} disabled={busy || needsRefresh || !session.hasLocations || !['in','out'].includes(timing.kind)}>
            <View style={styles.punchLabel}><Image source={fingerprint} style={styles.fingerprint}/>
              <Text style={styles.actionText}>{timing.kind==='out'?'تسجيل الانصراف':'تسجيل الحضور'}</Text></View>
          </Action>
        </View>
        {session.canReviewTeam && <>
          <View style={styles.teamMetrics}>
            <TeamMetric label="موظفًا" value={session.teamSummary?.staff ?? 0}/>
            <TeamMetric label="سجّلوا حضورًا" value={session.teamSummary?.present ?? 0} onPress={()=>{setTeam(true);setTab('attendance');}}/>
            <TeamMetric label="بانتظارك" value={awaiting.length}/>
          </View>
          <View style={styles.requestSummary}><Heading>تحتاج انتباهك</Heading>
            {session.canViewDocuments&&<Pressable accessibilityRole="button" onPress={()=>setWalletOpen(true)}><Copy>عرض الكل</Copy></Pressable>}
          </View>
          {Boolean(session.documentAlerts?.length) ?
            <Pressable style={styles.panel} disabled={!session.canViewDocuments} onPress={()=>setWalletOpen(true)}>
              <Heading>مستندات تحتاج متابعة</Heading><Copy>{session.documentAlerts.length}</Copy>
            </Pressable> : <View style={styles.panel}><Copy>لا توجد مستندات تحتاج متابعة.</Copy></View>}
          {(session.teamSummary?.absentShifts??[]).length>0&&<Pressable style={styles.panel}
            onPress={()=>{setTeam(true);setTab('attendance');}}><Heading>لم يسجل الحضور بعد</Heading><Copy>{session.teamSummary.absentShifts.length}</Copy></Pressable>}
          <View style={styles.requestSummary}><Heading>بانتظار اعتمادك</Heading>
            <Pressable accessibilityRole="button" onPress={()=>setTab('requests')}><Copy>عرض الكل</Copy></Pressable>
          </View>
          {firstPending ? <Pressable style={styles.panel} onPress={()=>setTab('requests')}>
            <Heading>{firstPending.employee}</Heading><Copy>{requestType(firstPending)}</Copy>
          </Pressable> : <View style={styles.panel}><Copy>لا توجد طلبات بانتظار اعتمادك.</Copy></View>}
        </>}
      </>}
      {tab==='home' && <>
        <View style={styles.requestSummary}><Heading>عمليات سريعة</Heading>
          <Pressable accessibilityRole="button" accessibilityLabel="إضافة اختصارات" style={styles.calendarArrow} onPress={()=>setQuickSettings(true)}><Text style={styles.calendarArrowText}>+</Text></Pressable>
        </View>
        <ScrollView horizontal style={styles.quickScroll} contentContainerStyle={styles.quickGrid} showsHorizontalScrollIndicator={false}>
          {shortcutOptions.filter(([type])=>!hiddenQuick.includes(type)).map(([type,label,index])=>
            <QuickCard key={type} index={index} label={label} onPress={()=>openRequest(type)}/>)}
        </ScrollView>
        {!session.canReviewTeam&&<View style={styles.requestSummary}><Heading>طلباتي</Heading>
          <Pressable accessibilityRole="button" onPress={()=>setTab('requests')}><Copy>عرض الكل</Copy></Pressable>
        </View>}
        {!session.canReviewTeam&&(session.homeRequests??session.ownRequests??[]).slice(0,3).map(item=>
          <Pressable key={item.id} style={styles.panel} accessibilityRole="button" onPress={()=>setTab('requests')}>
            <Heading>{requestType(item)}</Heading><Copy>{requestStatuses[item.status]??item.status}</Copy>
          </Pressable>)}
      </>}
      {tab==='requests' && <View style={styles.requestSummary}><Heading>الطلبات</Heading>
        {Boolean(session.leaveTypes?.length||session.attendanceTypes?.length)&&
          <Pressable accessibilityRole="button" style={styles.newRequest} onPress={()=>openRequest()}><Text style={styles.newRequestText}>＋ إضافة طلب</Text></Pressable>}
      </View>}
      {tab==='requests' && (session.canReviewTeam
        ? <ManagerRequests session={session} queueDecision={queueDecision} hiddenDecisions={hiddenDecisions} decisionPending={Boolean(pendingDecision)}/>
        : <Requests requests={session.ownRequests ?? []}/>)}
      {tab==='attendance' && <><View style={styles.attendanceHeading}><Heading>الحضور</Heading>
        {session.canReviewTeam && <View style={styles.attendanceTabs}>
          {[[false,'أنا'],[true,'فريقي']].map(([value,label])=><Pressable key={label} accessibilityRole="tab" accessibilityState={{selected:team===value}}
            style={[styles.attendanceTab,team===value&&styles.attendanceTabSelected]} onPress={()=>setTeam(value)}>
            <Text style={[styles.requestFilterText,team===value&&styles.requestFilterTextSelected]}>{label}</Text>
          </Pressable>)}
        </View>}</View>
        {team && session.canReviewTeam ? <TeamAttendance summary={session.teamSummary}/> :
          <Calendar workspace={workspace} today={session.today} onCorrection={session.attendanceTypes?.includes('Missed punch') ? day=>openRequest('Missed punch',day) : undefined}/>}
      </>}
      {tab==='account' && session.canReviewTeam && <View style={styles.moreGrid}>
        <MoreTile label="المهام" icon={navIcons.requests[0]} onPress={()=>setTab('tasks')}/>
        {session.canViewDocuments&&<MoreTile label="محفظة المستندات" icon={navIcons.requests[0]} onPress={()=>setWalletOpen(true)}/>}
        {session.canManageFollowUp&&<MoreTile label="مركز المتابعة" icon={navIcons.requests[0]} onPress={()=>setTab('followup')}/>}
        <MoreTile label="الإعدادات" icon={navIcons.profile[0]} onPress={()=>setTab('settings')}/>
      </View>}
      {tab==='tasks' && <>
        <View style={styles.requestSummary}><Heading>مهامي المسندة</Heading><RequestFilter label="رجوع" onPress={()=>setTab('account')}/></View>
        {(session.assignedTasks??[]).length===0&&<Copy>لا توجد مهام مسندة إليك.</Copy>}
        {(session.assignedTasks??[]).map(task=>
          <View key={task.id} style={styles.compactCard}><Heading>{task.name}</Heading><Copy>{requestDate(task.dueOn)}</Copy></View>)}
      </>}
      {tab==='followup' && session.canManageFollowUp&&<FollowUpOverview workspace={workspace} onBack={()=>setTab('account')}/>}
      {((tab==='account'&&!session.canReviewTeam)||tab==='profile'||tab==='settings') &&
        <PersonalAccount key={tab} initialSection={tab==='settings'?'settings':'profile'} session={session} logout={logout} busy={busy} openWallet={()=>setWalletOpen(true)}
          onBack={session.canReviewTeam?()=>setTab('account'):undefined}/>}
      {tab==='home' && <Pressable accessibilityRole="button" disabled={busy} onPress={()=>run(reload)}><Copy>تحديث السجل</Copy></Pressable>}
      {busy && <ActivityIndicator color={colors.mint}/>}
      {!!message && <Text accessibilityLiveRegion="polite" style={styles.copy}>{message}</Text>}
    </ScrollView>
    {pendingDecision&&<View style={styles.decisionNotice}><Copy>{'إرسال القرار خلال '+pendingDecision.seconds+' ث'}</Copy><RequestFilter label="تراجع" onPress={undoDecision}/></View>}
    {!!decisionNotice&&!pendingDecision&&<View style={styles.decisionNotice}><Copy>{decisionNotice}</Copy><RequestFilter label="إغلاق" onPress={()=>setDecisionNotice('')}/></View>}
    <View style={styles.nav} accessibilityRole="tablist">
      {tabs.map(([key,label]) => {
        const selected = tab === key || key==='account'&&['settings','profile','tasks','followup'].includes(tab);
        const iconKey = key === 'account' ? (session.canReviewTeam ? 'more' : 'profile') : key;
        return <Pressable key={key} accessibilityRole="tab" accessibilityLabel={translate(label)}
          accessibilityState={{selected}} style={styles.navItem}
          onPress={()=>{setTab(key);setMessage('');}}>
          <View style={[styles.navIndicator, selected && styles.navSelected]}/>
          <Image accessible={false} source={navIcons[iconKey][selected ? 1 : 0]} style={styles.navIcon}/>
          <Text style={[styles.navLabel, selected && styles.navLabelSelected]}>{label}</Text>
        </Pressable>;
      })}
    </View>
  </>;
}

const shortEmployeeName=name=>{
  const parts=String(name??'').trim().split(/\s+/u);
  return parts.length>2?parts[0]+' '+parts.at(-1):parts.join(' ');
};

const requestStatuses = {Pending:'بانتظار الاعتماد',Approved:'معتمد',Declined:'مرفوض',Cancelled:'ملغى',Expired:'منتهي'};
const requestTypes = {'Missed punch':'تصحيح البصمة','Attendance excuse':'الاستئذان','Annual leave':'إجازة سنوية',
  'Loan request':'سلفة','Leave cancellation':'إلغاء إجازة','Unpaid leave':'إجازة غير مدفوعة','Sick leave':'إجازة مرضية','Shift change':'تغيير الفترة'};
const requestType = item => requestTypes[item.type] ?? item.type;
const requestDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') ? value.split('-').reverse().join('/') : value;
const requestRange = item => [requestDate(item.date), item.end !== item.date && requestDate(item.end)].filter(Boolean).join(' – ');

const quickIcons=[
  [require('./assets/quick-0-dark.png'),require('./assets/quick-0-light.png')],
  [require('./assets/quick-1-dark.png'),require('./assets/quick-1-light.png')],
  [require('./assets/quick-2-dark.png'),require('./assets/quick-2-light.png')],
];
function QuickCard({index,label,onPress}){
  const {styles,theme,translate}=useInterface();
  return <Pressable accessibilityRole="button" accessibilityLabel={translate(label)} style={styles.quickCard} onPress={onPress}>
    <Image accessible={false} style={styles.quickIcon} source={quickIcons[index][theme==='dark'?0:1]}/>
    <Text style={styles.quickLabel}>{label}</Text>
  </Pressable>;
}
function TeamMetric({label,value,onPress}){
  const {styles}=useInterface();
  const child=<><Text style={[styles.teamMetricLabel,onPress&&styles.underlined]}>{label}</Text><Text style={styles.teamMetricValue}>{value}</Text></>;
  return onPress?<Pressable accessibilityRole="button" style={styles.teamMetric} onPress={onPress}>{child}</Pressable>:
    <View style={styles.teamMetric}>{child}</View>;
}

function FaceIdSetting(){
  const {faceIdEnabled,setFaceIdEnabled,styles,translate}=useInterface();
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  async function enable(){
    if(faceIdEnabled){setFaceIdEnabled(false);setMessage('');return;}
    setBusy(true);
    try {
      const types=await LocalAuthentication.supportedAuthenticationTypesAsync();
      if(!types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION) || !await LocalAuthentication.isEnrolledAsync()){
        setMessage('فعّل Face ID من إعدادات الآيفون أولًا.');
        return;
      }
      const result=await LocalAuthentication.authenticateAsync({promptMessage:translate('فتح دوامكم ببصمة الوجه'),disableDeviceFallback:true});
      setFaceIdEnabled(result.success);
      setMessage(result.success?'':'تعذّر التحقق ببصمة الوجه.');
    } catch {setMessage('تعذّر التحقق ببصمة الوجه.');}
    finally {setBusy(false);}
  }
  return <View style={styles.shift}>
    <Pressable accessibilityRole="switch" accessibilityState={{checked:faceIdEnabled,disabled:busy}} disabled={busy} onPress={enable}
      style={[styles.requestFilter,faceIdEnabled&&styles.requestFilterSelected]}>
      <Text style={[styles.requestFilterText,faceIdEnabled&&styles.requestFilterTextSelected]}>الدخول ببصمة الوجه</Text>
    </Pressable>
    {!!message&&<Copy>{message}</Copy>}
  </View>;
}

function MoreTile({label,icon,onPress}) {
  const {styles,translate}=useInterface();
  return <Pressable style={styles.moreTile} accessibilityRole="button" accessibilityLabel={translate(label)} onPress={onPress}>
    <Image accessible={false} source={icon} style={styles.moreIcon}/>
    <Text style={styles.compactTitle}>{label}</Text>
  </Pressable>;
}

function FollowUpOverview({workspace,onBack}) {
  const {styles,colors}=useInterface();
  const [tickets,setTickets]=useState(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    employeeRequest(workspace,'follow-up/tickets').then(result=>{
      if(!result.ok)throw Error(result.error);
      if(active)setTickets(result.tickets??[]);
    }).catch(failure=>{if(active)setError(failure.message);});
    return ()=>{active=false;};
  },[workspace]);
  return <>
    <View style={styles.requestSummary}><Heading>مركز المتابعة</Heading><RequestFilter label="رجوع" onPress={onBack}/></View>
    {!tickets&&!error&&<ActivityIndicator color={colors.mint}/>}
    {!!error&&<Copy>{error}</Copy>}
    {tickets?.length===0&&<Copy>لا توجد مهام لعرضها.</Copy>}
    {tickets?.map(ticket=><View key={ticket.id} style={styles.compactCard}>
      <Text style={styles.compactTitle}>{ticket.title??ticket.subject??ticket.name}</Text>
      <Copy>{requestDate(ticket.dueOn)||'—'}</Copy>
    </View>)}
  </>;
}

function PersonalAccount({session, logout, busy, initialSection, openWallet, onBack}) { const {styles,colors,language,translate}=useInterface();
  const {theme,setTheme,setLanguage}=useInterface();
  const [section,setSection] = useState(initialSection);
  const [showSalary,setShowSalary] = useState(false);
  const profile = session.profile ?? {};
  const address = typeof profile.address === 'object' && profile.address
    ? [profile.address.line1,profile.address.line2,profile.address.district,profile.address.city,profile.address.postalCode,profile.address.country].filter(Boolean).join('، ')
    : profile.address;
  const resident = profile.nationality && profile.nationality !== 'SA';
  const details = [
    ['البريد الإلكتروني',session.email],['الجوال',profile.phone],['تاريخ الميلاد',requestDate(profile.birthDate)],
    [resident?'رقم الإقامة':'رقم الهوية',profile.identityNumber],['العنوان',address],
    ['المدير المباشر',session.manager],['تاريخ الانضمام',requestDate(session.joinDate)],
  ];
  return <>
    <View style={styles.requestSummary}><Heading>حسابي</Heading>{onBack&&<RequestFilter label="رجوع" onPress={onBack}/>}</View>
    <View style={styles.panel}><Heading>{session.name}</Heading><Copy>{session.company}</Copy><Copy>{session.jobTitle}</Copy></View>
    <View style={styles.requestFilters}>
      <RequestFilter label="الملف الشخصي" selected={section==='profile'} onPress={()=>setSection('profile')}/>
      <RequestFilter label="الإجازات" selected={section==='leaves'} onPress={()=>{setShowSalary(false);setSection('leaves');}}/>
      <RequestFilter label="الإعدادات" selected={section==='settings'} onPress={()=>{setShowSalary(false);setSection('settings');}}/>
      {session.canViewDocuments&&<RequestFilter label="محفظة المستندات" onPress={()=>{setShowSalary(false);openWallet();}}/>}
    </View>
    {section==='profile' ? <View style={styles.panel}>
      {details.map(([label,value])=><View key={label} style={styles.requestSummary}><Copy>{label}</Copy><Text style={styles.value}>{value||'—'}</Text></View>)}
      {!!profile.salary && <>
        <RequestFilter label={showSalary?'إخفاء الراتب':'إظهار الراتب'} onPress={()=>setShowSalary(value=>!value)}/>
        {showSalary && [['الراتب الأساسي',profile.salary.monthlyBase],['البدلات',profile.salary.monthlyAllowances],['البدلات الأخرى',profile.salary.monthlyOtherAllowances]]
          .map(([label,value])=><View key={label} style={styles.requestSummary}><Copy>{label}</Copy><Text style={styles.value}>{value??'—'} {profile.salary.currency}</Text></View>)}
      </>}
    </View> : section==='leaves' ? <>
      <Metric label="رصيد الإجازة المتاح" value={session.leaveBalance?.available ?? '—'}/>
      {(session.ownLeaveRequests??[]).map(item=><View key={item.id} style={styles.panel}>
        <Heading>{requestType(item)}</Heading><Copy>{requestRange(item)}</Copy><Copy>{requestStatuses[item.status]??item.status}</Copy>
      </View>)}
    </> :
      <View style={styles.panel}>
        {Platform.OS==='ios'&&<FaceIdSetting/>}
        <View style={styles.requestSummary}><Heading>الوضع الفاتح</Heading>
          <Switch accessibilityLabel={translate('الوضع الفاتح')} value={theme==='light'}
            onValueChange={light=>setTheme(light?'light':'dark')} trackColor={{false:colors.line,true:colors.mint}}/>
        </View>
        <Heading>اللغة</Heading>
        <View style={styles.requestFilters}>{[['ar','العربية'],['en','English'],['zh-CN','中文']].map(([key,label])=>
          <RequestFilter key={key} label={label} selected={key===language} onPress={()=>setLanguage(key)}/>)}</View>
      </View>}
    <Action onPress={logout} disabled={busy}><Text style={styles.actionText}>تسجيل الخروج</Text></Action>
  </>;
}

function DocumentWallet({workspace}) {
  const {styles,colors}=useInterface();
  const [files,setFiles]=useState(null);
  const [filter,setFilter]=useState('all');
  const [query,setQuery]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [preview,setPreview]=useState(null);
  const [upload,setUpload]=useState(null);
  const [expiry,setExpiry]=useState('');
  const [notice,setNotice]=useState('');
  const busyRef=useRef(false);
  useEffect(()=>{
    let active=true;
    request(workspace.prefix+'/api/documents/list').then(result=>{
      if(!result.ok)throw Error(result.error || 'تعذّر تحميل المستندات.');
      if(active)setFiles(result.documents);
    }).catch(failure=>{if(active)setError(failure.message);});
    return ()=>{active=false;};
  },[workspace]);
  const refresh=async()=>{
    const result=await request(workspace.prefix+'/api/documents/list');
    if(!result.ok)throw Error(result.error);
    setFiles(result.documents);
  };
  const pick=async()=>{
    if(visualReview){setNotice('رفع المستندات متاح في الحساب المتصل بدوامكم.');return;}
    if(busyRef.current)return;
    busyRef.current=true;setBusy(true);setError('');
    try{
      const result=await DocumentPicker.getDocumentAsync({type:['application/pdf','image/png','image/jpeg'],copyToCacheDirectory:true});
      if(result.canceled)return;
      const asset=result.assets[0];
      if(!['application/pdf','image/png','image/jpeg'].includes(asset.mimeType)||asset.size>10*1024*1024)
        throw Error('اختر ملف PDF أو صورة حتى 10 ميجابايت.');
      setExpiry('');setUpload(asset);
    }catch(failure){setError(failure.message);}
    finally{busyRef.current=false;setBusy(false);}
  };
  const saveUpload=async()=>{
    if(!upload||busyRef.current)return;
    const expiresOn=expiry.trim();
    if(expiresOn&&!/^\d{4}-\d{2}-\d{2}$/.test(expiresOn)){setError('أدخل تاريخ انتهاء صالحًا.');return;}
    busyRef.current=true;setBusy(true);setError('');
    const file=new File(upload.uri);
    try{
      if(file.size>10*1024*1024)throw Error('حجم الملف يتجاوز 10 ميجابايت.');
      const result=await request(workspace.prefix+'/api/documents',{name:upload.name,mime:upload.mimeType,data:await file.base64(),expiresOn});
      if(!result.ok)throw Error(result.error);
      setUpload(null);setNotice('تم رفع المستند.');
      try{if(file.exists)file.delete();}catch{}
      await refresh();
    }catch(failure){setError(failure.message);}
    finally{busyRef.current=false;setBusy(false);}
  };
  const copyWallet=async()=>{
    try{
      if(!visualReview)await Clipboard.setStringAsync('https://www.dawamkom.net'+workspace.prefix+'/access?view=documents');
      setNotice(visualReview?'هذا رابط تجريبي.':'تم نسخ الرابط');
    }catch(failure){setError(failure.message);}
  };
  const cleanup=()=>{if(preview){try{preview.delete();}catch{}setPreview(null);}};
  useEffect(()=>()=>{if(preview){try{if(preview.exists)preview.delete();}catch{}}},[preview]);
  const open=async (document,share)=>{
    if(busyRef.current)return;
    busyRef.current=true;setBusy(true);setError('');
    let local;
    try{
      const {type,bytes}=await fetchDocument(workspace,document.id);
      const extension={'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg'}[type];
      const clean=document.name.replace(/[\\/:*?"<>|]/g,'_').replace(/\.[^.]+$/,'').slice(0,90);
      local=new File(Paths.cache,'dawamkom-'+Date.now()+'-'+clean+'.'+extension);
      local.write(bytes);
      if(share || type==='application/pdf'){
        if(!await Sharing.isAvailableAsync())throw Error('المشاركة غير متاحة.');
        await Sharing.shareAsync(local.uri,{mimeType:type});
      }else{
        setPreview(local);
        local=null;
      }
    }catch(failure){setError(failure.message);}
    finally{
      if(local){try{if(local.exists)local.delete();}catch{}}
      busyRef.current=false;setBusy(false);
    }
  };
  const status=file=>file.expiryStatus??(file.expiresOn?file.expiry??'valid':'undated');
  const labels={valid:'ساري',soon:'قارب على الانتهاء',urgent:'قارب جدًا على الانتهاء',expired:'منتهية',undated:'لا يوجد تاريخ انتهاء'};
  const matches=(file,key)=>key==='all'||status(file)===key||(key==='soon'&&status(file)==='urgent');
  const filtered=(files??[]).filter(file=>matches(file,filter)&&file.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const groups=new Map();
  for(const file of filtered){
    const key=file.branchId??'';
    if(!groups.has(key))groups.set(key,{name:file.branchName||'مستندات المنشأة · بدون فرع',files:[]});
    groups.get(key).files.push(file);
  }
  return <>
    {files&&<Copy>{files.length} · {files.filter(file=>matches(file,'soon')).length} قريبة الانتهاء · {files.filter(file=>matches(file,'undated')).length} بدون تاريخ</Copy>}
    <View style={styles.requestSummary}>
      <Action disabled={busy} onPress={pick}><Text style={styles.actionText}>رفع مستند</Text></Action>
      <RequestFilter label="نسخ الرابط" onPress={copyWallet}/>
    </View>
    {!!notice&&<Copy>{notice}</Copy>}
    {upload&&<View style={styles.panel}>
      <Copy>{upload.name}</Copy>
      <TextInput style={styles.input} placeholder="تاريخ الانتهاء (YYYY-MM-DD)" placeholderTextColor={colors.muted}
        value={expiry} onChangeText={setExpiry} editable={!busy}/>
      <Action disabled={busy} onPress={saveUpload}><Text style={styles.actionText}>حفظ</Text></Action>
      <RequestFilter label="إلغاء" onPress={()=>{if(busyRef.current)return;try{new File(upload.uri).delete();}catch{}setUpload(null);}}/>
    </View>}
    {files===null&&!error&&<ActivityIndicator color={colors.mint}/>}
    {!!error&&<Copy>{error}</Copy>}
    {files!==null&&<>
      <View style={styles.requestFilters}>
        {[['all','الكل'],['soon','قريبة الانتهاء'],['undated','بدون تاريخ'],['expired','منتهية']].map(([key,label])=>
          <RequestFilter key={key} label={label+' · '+files.filter(file=>matches(file,key)).length} selected={filter===key} onPress={()=>setFilter(key)}/>)}
      </View>
      <TextInput style={styles.input} value={query} onChangeText={setQuery} placeholder="بحث باسم المستند"
        accessibilityLabel="بحث باسم المستند" placeholderTextColor={colors.muted}/>
      {(query||filter!=='all')&&<RequestFilter label="مسح المرشحات" onPress={()=>{setQuery('');setFilter('all');}}/>}
      {filtered.length===0&&<Copy>لا توجد مستندات.</Copy>}
      {[...groups].map(([key,group])=><View key={key} style={styles.panel}>
        <Heading>{group.name}</Heading>
        {group.files.map(file=><View key={file.id} style={styles.compactCard}>
          <Text style={styles.compactTitle}>{file.name}</Text>
          <View style={styles.requestSummary}><Copy>{requestDate(file.expiresOn)||'—'} · {labels[status(file)]}</Copy><View style={styles.requestFilters}>
            <RequestFilter label="معاينة" onPress={()=>{if(!busy)void open(file,false);}}/>
            <RequestFilter label="مشاركة" onPress={()=>{if(!busy)void open(file,true);}}/>
          </View></View>
        </View>)}
      </View>)}
    </>}
    <Modal visible={!!preview} animationType="slide" onRequestClose={cleanup}>
      {preview&&<SafeAreaView style={styles.screen}>
        <RequestFilter label="إغلاق" onPress={cleanup}/>
        <Image source={{uri:preview.uri}} resizeMode="contain" style={{flex:1,width:'100%'}}/>
      </SafeAreaView>}
    </Modal>
  </>;
}

function RequestComposer({workspace, session, initial, close, onSaved}) { const {styles,colors,language,translate}=useInterface();
  const [type,setType] = useState(initial.type==='leave'?'':initial.type);
  const [date,setDate] = useState(initial.date??session.today);
  const [fields,setFields] = useState({});
  const [correction,setCorrection] = useState(null);
  const [feedback,setFeedback] = useState('');
  const [busy,setBusy] = useState(false);
  const sending = useRef(false);
  const leave = session.leaveTypes ?? [];
  const shift = type === 'Shift change';
  const missed = type === 'Missed punch';
  const cancellation = type === 'Leave cancellation';
  const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value);
  useEffect(()=>{
    setCorrection(null);
    if(!missed || !validDate(date))return;
    let active=true;
    employeeRequest(workspace,'punches?date='+encodeURIComponent(date)).then(result=>{
      if(active)setCorrection(result.ok ? result : {error:result.error});
    }).catch(error=>{if(active)setCorrection({error:error.message});});
    return ()=>{active=false;};
  },[workspace, missed, date]);
  const change=(key,value)=>setFields(current=>({...current,[key]:value}));
  const [wheel,setWheel]=useState(null);
  const [wheelDate,setWheelDate]=useState(null);
  function wheelField(label,mode,value,save){
    if(Platform.OS!=='ios')return <TextInput accessibilityLabel={label} style={styles.input} value={value} editable={!busy} onChangeText={save}/>;
    return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={busy} style={styles.requestFilter} onPress={()=>{
      const start=mode==='date'&&value?new Date(value+'T12:00:00'):new Date();
      if(mode==='time' && /^\d{2}:\d{2}$/.test(value||'')){
        const [hour,minute]=value.split(':').map(Number);
        start.setHours(hour,minute,0,0);
      }
      setWheelDate(start);
      setWheel({label,mode,save});
    }}><Text style={styles.requestFilterText}>{label}{value?'  ·  '+value:''}</Text></Pressable>;
  }
  function confirmWheel(){
    const pad=n=>String(n).padStart(2,'0');
    const formatted=wheel.mode==='date'
      ?[wheelDate.getFullYear(),pad(wheelDate.getMonth()+1),pad(wheelDate.getDate())].join('-')
      :[pad(wheelDate.getHours()),pad(wheelDate.getMinutes())].join(':');
    wheel.save(formatted);
    setWheel(null);
  }
  const choose=(label,key,options)=><View style={styles.shift}>
    <Copy>{label}</Copy><View style={styles.requestFilters}>{options.map(([value,text])=>
      <RequestFilter key={value} label={text} selected={fields[key]===value} onPress={()=>change(key,value)}/>)}</View>
  </View>;
  const input=(label,key,keyboardType='default')=><TextInput accessibilityLabel={translate(label)} placeholder={label}
    placeholderTextColor={colors.muted} style={styles.input} value={fields[key]??''} editable={!busy}
    onChangeText={value=>change(key,value)} keyboardType={keyboardType}/>;
  const periods = correction?.periods ?? [];
  const reasonLabel = {
    'Forgot to punch':'نسيت البصمة','Mobile app issue':'مشكلة في التطبيق','Internet issue':'مشكلة في الإنترنت',
    'Off-site visit':'زيارة خارجية',Other:'أخرى','Late arrival':'تأخر في الحضور','Early departure':'انصراف مبكر',
    'During work':'خلال الدوام',Personal:'شخصي',Medical:'طبي',
  };
  const optionsFor = values => (values ?? []).map(value=>[value,reasonLabel[value] ?? value]);
  const submit=async()=>{
    if(sending.current)return;
    if(!type || !validDate(date)){setFeedback('اختر نوع الطلب وأدخل تاريخًا صالحًا.');return;}
    if(missed && (!correction || correction.error || correction.correctionLimitReached))return;
    const body={type,date,note:(fields.note??'').trim()};
    if(leave.includes(type)||shift)body.end=fields.end||date;
    if(shift){body.periodId=fields.periodId;if(fields.secondPeriodId)body.secondPeriodId=fields.secondPeriodId;}
    if(cancellation)body.leaveRequestId=fields.leaveRequestId;
    if(type==='Loan request'){
      body.loanAmount=Number(fields.loanAmount);
      body.repaymentInstallments=Number(fields.repaymentInstallments);
    }
    if(type==='Attendance excuse'){
      body.excuseType=fields.excuseType;
      body.reason=fields.reason;
    }
    if(missed){
      body.correctionReason=fields.correctionReason;
      if(!body.correctionReason){setFeedback('اختر سبب التصحيح.');return;}
      if(periods.length>1)body.periodCorrections=periods.map((period,index)=>({
        periodId:period.id,shiftStart:period.start,shiftEnd:period.end,
        proposedIn:fields[date+'in'+index]||undefined,proposedOut:fields[date+'out'+index]||undefined,
      })).filter(item=>item.proposedIn||item.proposedOut);
      else{body.proposedIn=fields[date+'in0']||undefined;body.proposedOut=fields[date+'out0']||undefined;}
    }
    sending.current=true;setBusy(true);setFeedback('');
    try{
      const result=await employeeRequest(workspace,'requests',body);
      if(!result.ok)throw Error(result.error || 'تعذّر إرسال الطلب.');
      try{await onSaved();}catch{ /* The request has already been saved. */ }
    }catch(error){setFeedback(error.message);}
    finally{sending.current=false;setBusy(false);}
  };
  const dismiss=()=>{if(!sending.current)close();};
  return <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={dismiss}>
    <SafeAreaView style={styles.screen}><ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <View style={styles.requestSummary}><Heading>طلب جديد</Heading><RequestFilter label="إغلاق" onPress={dismiss}/></View>
      <View style={styles.requestFilters}>{(initial.type==='leave'?leave:[...leave,...(session.attendanceTypes??[])]).map(value=>
        <RequestFilter key={value} label={requestType({type:value})} selected={type===value}
          onPress={()=>{if(!sending.current){setType(value);setFields({});setFeedback('');}}}/>)}</View>
      <Copy>{cancellation?'تاريخ العودة':'التاريخ'}</Copy>
      {wheelField('التاريخ','date',date,setDate)}
      {(leave.includes(type)||shift)&&wheelField('تاريخ النهاية','date',fields.end??'',value=>change('end',value))}
      {shift && <>
        {choose('الفترة','periodId',(session.availablePeriods??[]).map(item=>[item.id,item.name]))}
        {choose('الفترة الثانية','secondPeriodId',[['','بدون فترة ثانية'],...(session.availablePeriods??[]).map(item=>[item.id,item.name])])}
      </>}
      {cancellation&&choose('الإجازة المعتمدة','leaveRequestId',(session.cancellableLeaves??[]).map(item=>[item.id,requestType(item)+' · '+requestRange(item)]))}
      {type==='Loan request'&&<>{input('المبلغ','loanAmount','decimal-pad')}{input('عدد الدفعات','repaymentInstallments','number-pad')}</>}
      {type==='Attendance excuse'&&<>{choose('نوع الاستئذان','excuseType',optionsFor(session.excuseTypes))}{choose('السبب','reason',optionsFor(session.excuseReasons))}</>}
      {missed&&<>
        {choose('سبب التصحيح','correctionReason',optionsFor(session.correctionReasons))}
        {(periods.length>1?periods:[{}]).map((period,index)=><View key={period.id??date} style={styles.panel}>
          {!!period.name&&<Copy>{period.name}</Copy>}
          {wheelField('الحضور','time',fields[date+'in'+index]??'',value=>change(date+'in'+index,value))}{wheelField('الانصراف','time',fields[date+'out'+index]??'',value=>change(date+'out'+index,value))}
        </View>)}
        {correction?.error&&<Copy>{correction.error}</Copy>}
        {correction?.correctionLimitReached&&<Copy>بلغت الحد الشهري للتصحيحات المعتمدة.</Copy>}
      </>}
      {wheel&&<View style={styles.panel}>
        <Heading>{wheel.label}</Heading>
        <DateTimePicker mode={wheel.mode} display="spinner" value={wheelDate} onValueChange={(_,value)=>setWheelDate(value)}/>
        <View style={styles.requestSummary}><RequestFilter label="إلغاء" onPress={()=>setWheel(null)}/><Action onPress={confirmWheel}><Text style={styles.actionText}>تم</Text></Action></View>
      </View>}
      {input('ملاحظة','note')}
      {!!feedback&&<Copy>{feedback}</Copy>}
      <Action disabled={busy||!type||(missed&&!correction)} onPress={submit}><Text style={styles.actionText}>إرسال الطلب</Text></Action>
    </ScrollView></SafeAreaView>
  </Modal>;
}

function actionableTeamRequests(session) {
  return (session.teamRequests ?? []).filter(item => item.status === 'Pending').concat(
    (session.deviceRequests ?? []).map(item => ({
      id:item.requestId, staffId:item.staffId, employee:item.name, type:'طلب تغيير الجوال',
      status:'Pending', submittedOn:item.submittedOn, browser:true,
    })),
  );
}

function RequestFilter({label, selected, onPress}) { const {styles,colors,language,translate}=useInterface();
  return <Pressable accessibilityRole="button" accessibilityState={{selected}}
    style={[styles.requestFilter, selected && styles.requestFilterSelected]} onPress={onPress}>
    <Text style={[styles.requestFilterText, selected && styles.requestFilterTextSelected]}>{label}</Text>
  </Pressable>;
}

function ManagerRequests({session, queueDecision, hiddenDecisions, decisionPending}) { const {styles,colors,language,translate}=useInterface();
  const [filter,setFilter] = useState('Pending');
  const [query,setQuery]=useState('');
  const [selection,setSelection] = useState(null);
  const [rejecting,setRejecting] = useState(false);
  const [reason,setReason] = useState('');
  const pending=actionableTeamRequests(session).filter(item=>!hiddenDecisions.has(item.id));
  const actionable=new Set(pending.map(item=>item.id));
  const history=(session.teamRequestHistory??[]).filter(item=>!actionable.has(item.id)&&!hiddenDecisions.has(item.id));
  const counts={Pending:pending.length,Approved:history.filter(item=>item.status==='Approved').length,Declined:history.filter(item=>item.status==='Declined').length};
  const visible=(filter==='Pending'?pending:history.filter(item=>item.status===filter))
    .filter(item=>[item.employee,requestType(item)].some(value=>value?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
  const canDecide=selection&&actionable.has(selection.id);
  const open=request=>{setSelection(request);setRejecting(false);setReason('');};
  const close=()=>setSelection(null);
  const decide=approved=>{if(canDecide&&queueDecision(selection,approved,reason))close();};
  return <>
    <View style={styles.requestFilters}>
      {['Pending','Approved','Declined'].map(status=><RequestFilter key={status}
        label={requestStatuses[status]+(status==='Pending'?' · ':' ')+counts[status]}
        selected={status===filter} onPress={()=>setFilter(status)}/>)}
    </View>
      <TextInput style={styles.input} value={query} onChangeText={setQuery} placeholder="ابحث باسم الموظف أو نوع الطلب" placeholderTextColor={colors.muted}/>
      {visible.length ? visible.map(item=><Pressable key={item.id} accessibilityRole="button" style={styles.compactCard} onPress={()=>open(item)}>
        <View style={styles.requestSummary}><Text numberOfLines={1} style={styles.compactTitle}>{shortEmployeeName(item.employee)}</Text><Copy>{requestType(item)}</Copy></View>
        <Copy>{requestRange(item) || requestDate(item.submittedOn)}</Copy>
        <Copy>{actionable.has(item.id) ? 'مراجعة الطلب ›' : requestStatuses[item.status] ?? item.status}</Copy>
      </Pressable>) : <View style={styles.panel}><Copy>لا توجد طلبات لعرضها.</Copy></View>}
    <Modal visible={Boolean(selection)} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      {selection && <SafeAreaView style={styles.screen}><ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.requestSummary}><Heading>{requestType(selection)}</Heading><RequestFilter label="إغلاق" onPress={close}/></View>
        <Heading>{selection.employee}</Heading><Copy>{requestRange(selection)}</Copy>
        {!!selection.note && <Text style={styles.requestNote}>{selection.note}</Text>}
        {Number.isFinite(selection.loanAmount) && <Copy>{selection.loanAmount} ر.س · {selection.repaymentInstallments} دفعات</Copy>}
        {(selection.periodCorrections ?? []).map((item,index)=><Copy key={index}>{[item.proposedIn,item.proposedOut].filter(Boolean).join(' – ')}</Copy>)}
        {canDecide && !rejecting && <>
          <Action disabled={decisionPending} onPress={()=>decide(true)}><Text style={styles.actionText}>موافقة</Text></Action>
          <RequestFilter label="رفض" onPress={()=>setRejecting(true)}/>
        </>}
        {canDecide && rejecting && <>
          <TextInput style={styles.input} accessibilityLabel="سبب الرفض" placeholder="سبب الرفض" placeholderTextColor={colors.muted}
            value={reason} onChangeText={setReason} maxLength={1000} multiline editable={!decisionPending}/>
          <Action disabled={decisionPending} onPress={()=>decide(false)}><Text style={styles.actionText}>تأكيد الرفض</Text></Action>
          <RequestFilter label="إلغاء" onPress={()=>setRejecting(false)}/>
        </>}
      </ScrollView></SafeAreaView>}
    </Modal>
  </>;
}

function Requests({requests}) { const {styles,colors,language,translate}=useInterface();
  const [filter,setFilter] = useState('Pending');
  const [query,setQuery] = useState('');
  const [selected,setSelected] = useState(null);
  const filters = ['Pending','all','Approved','Declined'];
  const filtered = requests.filter(item => (filter==='all'||item.status===filter) &&
    (requestType(item) ?? '').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  return <>
    <View style={styles.requestFilters}>
      {filters.map(key => {
        const pressed = key===filter;
        const count = key==='all' ? requests.length : requests.filter(item=>item.status===key).length;
        return <Pressable key={key} accessibilityRole="button" accessibilityState={{selected:pressed}}
          style={[styles.requestFilter,pressed&&styles.requestFilterSelected]} onPress={()=>setFilter(key)}>
          <Text style={[styles.requestFilterText,pressed&&styles.requestFilterTextSelected]}>{requestStatuses[key] ?? 'الكل'} {count}</Text>
        </Pressable>;
      })}
    </View>
    <TextInput style={styles.input} value={query} onChangeText={setQuery} placeholder="ابحث بنوع الطلب"
      placeholderTextColor={colors.muted} accessibilityLabel="ابحث بنوع الطلب" returnKeyType="search"/>
    {filtered.length ? filtered.map(item=><Pressable key={item.id} accessibilityRole="button" style={styles.panel} onPress={()=>setSelected(item)}>
      <View style={styles.requestSummary}><Heading>{requestType(item)}</Heading><Copy>{requestStatuses[item.status] ?? item.status}</Copy></View>
      <Copy>{requestRange(item)}</Copy>
      {!!item.note && <Text style={styles.requestNote}>{item.note}</Text>}
    </Pressable>) : <Copy>لا توجد طلبات لعرضها.</Copy>}
    <Modal visible={Boolean(selected)} animationType="slide" presentationStyle="pageSheet" onRequestClose={()=>setSelected(null)}>
      {selected && <SafeAreaView style={styles.screen}><ScrollView contentContainerStyle={styles.body}>
        <View style={styles.requestSummary}><Heading>{requestType(selected)}</Heading>
          <Pressable accessibilityRole="button" accessibilityLabel="إغلاق" style={styles.requestFilter} onPress={()=>setSelected(null)}>
            <Text style={styles.requestFilterText}>×</Text>
          </Pressable>
        </View>
        <Copy>{requestStatuses[selected.status] ?? selected.status}</Copy><Copy>{requestRange(selected)}</Copy>
        {!!selected.note && <Text style={styles.requestNote}>{selected.note}</Text>}
        {!!selected.rejectionNote && <Copy>{selected.rejectionNote}</Copy>}
      </ScrollView></SafeAreaView>}
    </Modal>
  </>;
}

const gregorianMonths = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
function monthTitle(date,language) {
  return language==='ar' ? gregorianMonths[date.getUTCMonth()]+' '+date.getUTCFullYear() :
    new Intl.DateTimeFormat(language+'-u-ca-gregory',{month:'long',year:'numeric',timeZone:'UTC'}).format(date);
}
const calendarStatus = {complete:'حضور مكتمل', issue:'سجل يحتاج مراجعة', pending:'غير مكتمل', off:'لا يلزم الحضور'};
const calendarTone = {complete:'#378575',issue:'#8f4555',pending:'#526a76',off:'#526a76'};
const calendarBackground = {
  complete:require('./assets/calendar-complete.png'),issue:require('./assets/calendar-issue.png'),
  pending:require('./assets/calendar-pending.png'),off:require('./assets/calendar-off.png'),
};
function SummaryTile({label,value,deficit}){
  const {styles}=useInterface();
  return <View style={styles.summaryTile}><Text style={styles.summaryLabel}>{label}</Text>
    <Text style={[styles.summaryValue,deficit&&styles.deficit]}>{value}</Text></View>;
}

function Calendar({workspace,today,onCorrection}) { const {styles,colors,language,translate}=useInterface();
  const [month,setMonth] = useState(today.slice(0,7));
  const [selected,setSelected] = useState(today);
  const [days,setDays] = useState([]);
  const [error,setError] = useState('');
  const [loading,setLoading] = useState(true);
  useEffect(()=>{
    let current=true;
    setLoading(true);
    setError('');
    employeeRequest(workspace,'calendar?month='+encodeURIComponent(month)).then(result=>{
      if(!current)return;
      if(!result.ok) throw new Error(result.error || 'تعذّر تحميل التقويم.');
      setDays(result.days ?? []);
    }).catch(()=>{
      if(current){setDays([]);setError('تعذّر تحميل التقويم.');}
    }).finally(()=>{if(current)setLoading(false);});
    return ()=>{current=false;};
  },[workspace,month]);
  const first = new Date(month+'-01T00:00:00Z');
  const move = offset=>{
    const target=new Date(first);
    target.setUTCMonth(first.getUTCMonth()+offset);
    const next=target.toISOString().slice(0,7);
    setMonth(next);
    setSelected(next===today.slice(0,7)?today:next+'-01');
  };
  const day=days.find(item=>item.date===selected);
  const periodMinutes=period=>{
    const minutes=value=>{const [h,m]=String(value).split(':').map(Number);return h*60+m;};
    const range=(minutes(period.end)-minutes(period.start)+1440)%1440;
    return period.duration??(Number.isFinite(range)?range:0);
  };
  const scheduled=(day?.periods??[]).reduce((sum,period)=>sum+periodMinutes(period),0);
  const difference=(day?.workedMinutes??0)-scheduled;
  const showDifference=scheduled&&day.date<=today&&!['pending','off'].includes(day.status);
  const ordered=[...(day?.punches??[])].sort((a,b)=>Date.parse(a.time)-Date.parse(b.time));
  const arrival=ordered.find(item=>item.kind==='in'), departure=ordered.findLast(item=>item.kind==='out');
  const status=day?.leave?'إجازة معتمدة':calendarStatus[day?.status];
  const clock=value=>formatTime(day.date+'T'+value+':00+03:00');
  const cells=[...Array.from({length:first.getUTCDay()},()=>null),...days];
  return <View style={styles.calendar}>
    <View style={styles.calendarHeader}>
      <Pressable style={styles.calendarArrow} accessibilityRole="button" onPress={()=>move(-1)}><Text style={styles.calendarArrowText}>{language==='ar'?'›':'‹'}</Text></Pressable>
      <Heading>{monthTitle(first,language)}</Heading>
      <Pressable style={styles.calendarArrow} accessibilityRole="button" onPress={()=>move(1)}><Text style={styles.calendarArrowText}>{language==='ar'?'‹':'›'}</Text></Pressable>
    </View>
    {loading ? <ActivityIndicator color={colors.mint}/> : error ? <Copy>{error}</Copy> : <>
      <View style={styles.calendarWeek}>{['أحد','اثنين','ثلاثاء','أربعاء','خميس','جمعة','سبت'].map(label=>
        <View key={label} style={styles.calendarCell}><Copy>{label}</Copy></View>)}</View>
      {Array.from({length:Math.ceil(cells.length/7)},(_,week)=><View key={week} style={styles.calendarWeek}>
        {Array.from({length:7},(_,index)=>{
          const item=cells[week*7+index];
          return item ? <Pressable key={item.date} accessibilityRole="button" accessibilityState={{selected:item.date===selected}}
            accessibilityLabel={item.date+' '+(calendarStatus[item.status]||'')} onPress={()=>setSelected(item.date)}
            style={[styles.calendarCell,item.date===selected&&styles.calendarSelected]}>
            <View style={[styles.calendarDay,{borderColor:calendarTone[item.status]??colors.line}]}>
              <Image accessible={false} source={calendarBackground[item.status]??calendarBackground.off} resizeMode="stretch" style={styles.calendarCellImage}/>
              <Text style={styles.dayNumber}>{Number(item.date.slice(-2))}</Text>
            </View></Pressable> :
            <View key={'empty'+index} style={styles.calendarCell}/>;
        })}
      </View>)}
      {day && <View style={styles.daySummary}>
        <View style={styles.requestSummary}><Text style={styles.summaryHeading}>ملخص {requestDate(day.date)}</Text>
          <Text style={[styles.summaryBadge,day.status==='complete'&&styles.summaryBadgeComplete,day.status==='issue'&&styles.summaryBadgeIssue]}>
            {(day.officialHoliday??[]).join(' · ')||status}
          </Text>
        </View>
        {day.periods?.map((period,index)=><View style={styles.summaryShift} key={index}>
          <Text style={styles.summaryValue}>{language==='ar'?period.name:period.nameEn||period.name}</Text>
          <Text style={styles.summaryRange}>{clock(period.start)} — {clock(period.end)}</Text>
          <Text style={styles.summaryLabel}>{duration(periodMinutes(period))}</Text>
        </View>)}
        <View style={styles.summaryRow}>
          <SummaryTile label="أول حضور" value={arrival?formatTime(arrival.time):'لا يوجد سجل'}/>
          <SummaryTile label="آخر انصراف" value={departure?formatTime(departure.time):'لا يوجد سجل'}/>
        </View>
        <View style={styles.summaryRow}>
          <SummaryTile label="مدة العمل" value={arrival&&departure?duration(day.workedMinutes):'—'}/>
          <SummaryTile label="الفرق" deficit={showDifference&&difference<0}
            value={showDifference?(difference<0?'−':difference>0?'+':'')+duration(Math.abs(difference)):'—'}/>
        </View>
        {onCorrection&&day.date<=today&&<Pressable accessibilityRole="button" style={styles.correctionLink} onPress={()=>onCorrection(day.date)}>
          <Image accessible={false} source={quickIcons[0][0]} style={styles.correctionIcon}/>
          <Text style={styles.correctionText}>توجد مشكلة؟ قدّم طلب تصحيح</Text>
        </Pressable>}
      </View>}
    </>}
  </View>;
}

function TeamAttendance({summary}) { const {styles,colors,language,translate}=useInterface();
  const staff=new Map();
  for(const row of [...(summary?.scheduledShifts??[]),...(summary?.punches??[])]) {
    const person=staff.get(row.staffId) ?? {name:row.nameAr||row.name,shifts:new Map()};
    const key=row.shiftStart??row.scheduledStart??null;
    const shift=person.shifts.get(key) ?? {row,punches:[]};
    if(row.time) shift.punches.push(row);
    person.shifts.set(key,shift);
    staff.set(row.staffId,person);
  }
  if (!staff.size) return <Copy>لا توجد سجلات حضور لهذا اليوم.</Copy>;
  const people=[...staff.entries()].sort(([,a],[,b])=>a.name.localeCompare(b.name,'ar'));
  return people.map(([id,person])=>{
    const shifts=[...person.shifts.entries()].sort(([a],[b])=>(a??Infinity)-(b??Infinity));
    const day=summary.workedMinutesByStaff?.[id];
    return <View key={id} style={styles.panel}><Heading>{person.name}</Heading>
      {shifts.map(([key,shift],index)=>{
        const punches=shift.punches.sort((a,b)=>a.time.localeCompare(b.time));
        return <View key={String(key)} style={styles.shift}>
          {shifts.length>1 && index===shifts.length-1 && <View style={styles.dayTotal}>
            <Metric label="إجمالي اليوم" value={duration(day)}/>
          </View>}
          <Copy>{shift.row.periodName || 'فترة الدوام'} · {formatTime(shift.row.scheduledStart)} – {formatTime(shift.row.scheduledEnd)}</Copy>
          <View style={styles.row}>
            <Metric label="حضور" value={formatTime(punches.find(item=>item.kind==='in')?.time)}/>
            <Metric label="انصراف" value={formatTime(punches.findLast(item=>item.kind==='out')?.time)}/>
            <Metric label="إجمالي" value={duration(shifts.length>1 ? summary.workedMinutesByShift?.[id]?.[key] : day)}/>
          </View>
        </View>;
      })}
    </View>;
  });
}

const makeStyles=(colors,rtl)=>StyleSheet.create({
  screen:{backgroundColor:colors.background,flex:1},
  header:{paddingHorizontal:16,minHeight:69,flexDirection:rtl?'row-reverse':'row',alignItems:'center',gap:10,backgroundColor:colors.panel,borderBottomWidth:1,borderColor:colors.line},
  headerSpacer:{flex:1},
  brand:{color:colors.white,fontSize:21,fontWeight:"800"},
  noticeButton:{backgroundColor:colors.panel,minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:colors.line,borderRadius:10},
  logo:{width:40,height:40,borderRadius:10},
  body:{padding:14,gap:12},
  heading:{color:colors.white,fontSize:19,fontWeight:'700',textAlign:rtl?'right':'left'},
  copy:{color:colors.muted,fontSize:14,textAlign:rtl?'right':'left'},
  input:{color:colors.white,backgroundColor:colors.panel,borderColor:colors.line,borderWidth:1,borderRadius:11, minHeight:48,paddingHorizontal:12,textAlign:rtl?'right':'left'},
  action:{backgroundColor:colors.teal,borderRadius:12,minHeight:48,alignItems:'center',justifyContent:'center',paddingHorizontal:14},
  actionText:{color:colors.white,fontSize:16,fontWeight:'700'},
  dimmed:{opacity:.65},
  homeGreeting:{gap:6,marginBottom:8},
  hero:{backgroundColor:colors.hero,padding:16,borderRadius:20,gap:11},
  heroStatus:{color:colors.white,backgroundColor:colors.panel,borderRadius:14,overflow:'hidden',paddingVertical:4,paddingHorizontal:10,fontSize:12,fontWeight:'600'},
  newRequest:{backgroundColor:colors.teal,minHeight:44,borderRadius:8,justifyContent:"center",paddingHorizontal:12},
  newRequestText:{color:colors.white,fontSize:13,fontWeight:"700"},
  bell:{width:22,height:22,tintColor:colors.white},
  clock:{fontSize:38,fontWeight:'700',color:colors.white,textAlign:rtl?'right':'left'},
  row:{flexDirection:rtl?'row-reverse':'row',gap:7},
  teamMetrics:{flexDirection:rtl?'row-reverse':'row',gap:10,marginBottom:4},
  teamMetric:{flex:1,minHeight:78,borderRadius:13,borderWidth:1,borderColor:colors.line,backgroundColor:colors.panel,alignItems:'center',justifyContent:'center',paddingHorizontal:2,gap:5},
  teamMetricLabel:{color:colors.muted,fontSize:12,fontWeight:'600',textAlign:'center'},
  teamMetricValue:{color:colors.white,fontSize:24,lineHeight:26,fontWeight:'700',fontVariant:['tabular-nums']},
  underlined:{textDecorationLine:'underline'},
  quickScroll:{flexGrow:0},
  quickGrid:{flexDirection:rtl?'row-reverse':'row',gap:8},
  quickCard:{width:119,minHeight:88,borderWidth:1,borderColor:colors.line,borderRadius:13,backgroundColor:colors.panel,alignItems:'center',justifyContent:'center',gap:8,paddingHorizontal:4},
  quickIcon:{width:30,height:30},
  quickLabel:{color:colors.white,fontWeight:'700',fontSize:14,textAlign:'center'},
  attendanceHeading:{flexDirection:rtl?'row-reverse':'row',alignItems:'center',justifyContent:'space-between',gap:12},
  attendanceTabs:{width:'50%',maxWidth:220,flexDirection:rtl?'row-reverse':'row'},
  attendanceTab:{flex:1,minHeight:44,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:colors.line,borderRadius:8,backgroundColor:colors.panel},
  attendanceTabSelected:{backgroundColor:colors.mint,borderColor:colors.mint},

  metric:{flexGrow:1,flexBasis:0,backgroundColor:colors.heroMetric,borderRadius:10,padding:8,gap:4},
  value:{color:colors.white,fontWeight:'700',textAlign:rtl?'right':'left'},
  punchLabel:{flexDirection:rtl?'row-reverse':'row',alignItems:'center',gap:8},
  fingerprint:{width:28,height:28},
  panel:{backgroundColor:colors.panel,borderColor:colors.line,borderWidth:1,borderRadius:16,padding:12,gap:8},
  moreGrid:{flexDirection:rtl?'row-reverse':'row',flexWrap:'wrap',gap:10},
  moreTile:{flexBasis:'48%',flexGrow:1,maxWidth:'49%',minHeight:100,justifyContent:'center',alignItems:rtl?'flex-end':'flex-start',gap:10,padding:14,backgroundColor:colors.panel,borderWidth:1,borderColor:colors.line,borderRadius:16},
  moreIcon:{width:24,height:24,tintColor:colors.mint},
  compactCard:{backgroundColor:colors.panel,borderColor:colors.line,borderWidth:1,borderRadius:12,padding:8,gap:4},
  compactTitle:{color:colors.white,fontSize:15,fontWeight:'700',textAlign:rtl?'right':'left',flexShrink:1},
  decisionNotice:{flexDirection:rtl?'row-reverse':'row',alignItems:'center',justifyContent:'space-between',gap:8,padding:8,backgroundColor:colors.panel,borderTopWidth:1,borderColor:colors.line},
  requestFilters:{flexDirection:rtl?'row-reverse':'row',flexWrap:'wrap',gap:5},
  requestFilter:{minHeight:44,paddingHorizontal:9,justifyContent:'center',borderRadius:10,borderWidth:1,borderColor:colors.line,backgroundColor:colors.panel},
  requestFilterSelected:{backgroundColor:colors.mint,borderColor:colors.mint},
  requestFilterText:{color:colors.white,fontSize:13,fontWeight:'700',textAlign:'center'},
  requestFilterTextSelected:{color:colors.background},
  requestSummary:{flexDirection:rtl?'row-reverse':'row',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:8},
  requestNote:{color:colors.muted,textAlign:rtl?'right':'left',backgroundColor:colors.background,borderRadius:8,padding:9},
  shift:{gap:7},
  calendar:{gap:5},
  calendarHeader:{flexDirection:rtl?'row-reverse':'row',alignItems:'center',justifyContent:'space-between',marginVertical:8},
  calendarArrow:{width:44,minHeight:44,alignItems:'center',justifyContent:'center',borderRadius:8,borderWidth:1,borderColor:colors.line,backgroundColor:colors.panel},
  calendarArrowText:{fontSize:23,color:colors.white,fontWeight:'700'},
  calendarWeek:{flexDirection:rtl?'row-reverse':'row',gap:5},
  calendarCell:{flex:1,alignItems:'center',justifyContent:'center'},
  calendarDay:{width:'100%',height:44,borderRadius:11,borderWidth:1,overflow:'hidden',alignItems:'center',justifyContent:'center'},
  calendarCellImage:{position:'absolute',top:0,left:0,width:'100%',height:'100%'},
  calendarSelected:{outlineColor:'#aff2dc',outlineWidth:2,outlineOffset:1,borderRadius:11},
  dayNumber:{color:'#f5fcfa',fontSize:15,fontVariant:['tabular-nums']},
  daySummary:{marginTop:14,backgroundColor:colors.panel,borderRadius:14,padding:10,gap:5},
  summaryHeading:{fontSize:15,fontWeight:'700',color:colors.white},
  summaryBadge:{fontSize:11,fontWeight:'700',color:colors.white,backgroundColor:colors.background,paddingHorizontal:8,paddingVertical:4,borderRadius:20,overflow:'hidden'},
  summaryBadgeComplete:{backgroundColor:'#245f51',color:'#c3f0db'},
  summaryBadgeIssue:{backgroundColor:'#66323c',color:'#ffe1e4'},
  summaryShift:{flexDirection:rtl?'row-reverse':'row',alignItems:'center',justifyContent:'space-around',gap:5,marginVertical:4,paddingVertical:6},
  summaryRange:{color:colors.white,fontSize:12,borderColor:colors.line,borderLeftWidth:1,borderRightWidth:1,paddingHorizontal:8},
  summaryRow:{flexDirection:rtl?'row-reverse':'row',gap:4},
  summaryTile:{flex:1,minHeight:27,flexDirection:rtl?'row-reverse':'row',alignItems:'center',justifyContent:'space-between',borderWidth:1,borderColor:colors.line,borderRadius:9,gap:4,paddingHorizontal:7,paddingVertical:5},
  summaryLabel:{color:colors.muted,fontSize:12},
  summaryValue:{color:colors.white,fontSize:12,fontWeight:'700'},
  deficit:{color:'#ef7883'},
  correctionLink:{minHeight:44,flexDirection:rtl?'row-reverse':'row',alignItems:'center',justifyContent:'center',gap:8},
  correctionIcon:{width:23,height:23,tintColor:colors.mint},
  correctionText:{fontSize:12,color:colors.mint},
  dayTotal:{alignItems:'center'},
  nav:{flexDirection:rtl?'row-reverse':'row',backgroundColor:colors.panel,borderColor:colors.line,borderTopWidth:1},
  navItem:{flex:1,minHeight:67,alignItems:'center',gap:3,paddingTop:7,paddingBottom:8},
  navIndicator:{height:3,width:'94%',marginBottom:2,backgroundColor:'transparent'},
  navSelected:{backgroundColor:colors.mint},
  navIcon:{width:26,height:26},
  navLabel:{fontSize:13,color:colors.muted},
  navLabelSelected:{color:colors.mint},
});
