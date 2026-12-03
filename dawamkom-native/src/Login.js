import React from 'react';
import {useLanguage} from './language';
import LanguageSwitch from './LanguageSwitch';
import {ActivityIndicator, Alert, Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {LinearGradient} from 'expo-linear-gradient';
import * as SecureStore from 'expo-secure-store';
import Svg, {Path} from 'react-native-svg';
import {employeeWorkspaces, origin} from '../api';
import {loginOnDevice} from './device-login.mjs';
import {createThemedStyles, face, t, useTheme} from './theme';
import {Button} from './cards';
import {confirmFace, faceIdAsked, faceIdAvailable, faceIdEnabled, faceIdRequired, setFaceId} from './faceid';

// The login the App Store app shows: workspace-login (email → اختر المؤسسة) then the company access page (password).
const KEY = process.env.EXPO_PUBLIC_DAWAMKOM_PUNCH_PILOT === '1' ? 'dawamkom-punch-pilot-login' : 'dawamkom-login';
const copy = {
  ar: {email: 'تسجيل الدخول بالبريد الإلكتروني', submit: 'متابعة', select: 'اختر المؤسسة', change: 'تغيير الشركة', password: 'كلمة المرور',
    remember: 'حفظ كلمة المرور على هذا الجهاز', login: 'دخول', forgot: 'نسيت كلمة المرور؟', brand: 'دوامكم', support: 'الدعم', privacy: 'سياسة الخصوصية',
    empty: 'لم نجد مؤسسة مفعّلة تطابق البيانات المدخلة.', error: 'تعذّر البحث. حاول مرة أخرى.', failed: 'تعذّر تسجيل الدخول.',
    device: 'تعذّر إرسال طلب الموافقة على هذا الجهاز.', confirmDevice: 'تأكيد تغيير الجهاز', replaceDevice: 'هل تريد استبدال جهازك المعتمد بهذا الجهاز؟',
    pendingDevice: 'طلب تغيير الجهاز بانتظار الموافقة.', checkDevice: 'تحقق من الموافقة', opening: 'جارٍ فتح حسابك…', face: 'الدخول ببصمة الوجه',
    offer: 'تفعيل الدخول ببصمة الوجه؟', offerBody: 'ادخل في المرة القادمة ببصمة وجهك بدل كتابة كلمة المرور.', yes: 'تفعيل', no: 'لاحقًا'},
  en: {email: 'Sign in by email', submit: 'Continue', select: 'Choose your organization', change: 'Change company', password: 'Password',
    remember: 'Save password on this device', login: 'Sign in', forgot: 'Forgot your password?', brand: 'Dawamkom', support: 'Support', privacy: 'Privacy policy',
    empty: 'No active organization matches your search.', error: 'Search failed. Please try again.', failed: 'Could not sign in.',
    device: 'The approval request for this device could not be sent.', confirmDevice: 'Confirm device change', replaceDevice: 'Replace your approved device with this one?',
    pendingDevice: 'Your device change request is awaiting approval.', checkDevice: 'Check approval', opening: 'Opening your account…', face: 'Sign in with Face ID',
    offer: 'Turn on Face ID sign-in?', offerBody: 'Next time, sign in with your face instead of typing your password.', yes: 'Turn on', no: 'Not now'},
  'zh-CN': {email: '使用电子邮箱登录', submit: '继续', select: '选择机构', change: '更换公司', password: '密码',
    remember: '在此设备上保存密码', login: '登录', forgot: '忘记密码？', brand: 'Dawamkom',
    empty: '没有找到匹配的有效机构。', error: '查询失败，请重试。', failed: '登录失败，请重试。',
    device: '无法发送此设备的审批申请。', confirmDevice: '确认更换设备', replaceDevice: '要用此设备替换已批准的设备吗？',
    pendingDevice: '您的更换设备申请正在等待审批。', checkDevice: '查看审批状态', opening: '正在打开您的账户…', face: '使用面容 ID 登录',
    offer: '启用面容 ID 登录？', offerBody: '下次可使用面容 ID 登录，无需输入密码。',
    yes: '启用', no: '稍后', support: '支持', privacy: '隐私政策'},
};

export async function savedLogin() {
  try { return JSON.parse(await SecureStore.getItemAsync(KEY) || 'null'); } catch { return null; }
}
export async function forgetLogin() {
  try { const saved = await savedLogin(); if (saved) await SecureStore.setItemAsync(KEY, JSON.stringify({email: saved.email})); } catch {}
}
async function remember(value) { try { await SecureStore.setItemAsync(KEY, JSON.stringify(value)); } catch {} }

const Tick = () => <Svg width={16} height={16} viewBox="0 0 16 16"><Path d="M3 8.4 6.4 11.6 13 4.6" stroke="#fff" strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round"/></Svg>;

export default function Login({onSignedIn, restoring, savedDeviceReview, setSavedDeviceReview}) {
  const {c, mode, badge} = useTheme();
  const st = useStyles();
  const insets = useSafeAreaInsets();
  const {language: lang, rtl} = useLanguage();
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [keep, setKeep] = React.useState(true);
  const [matches, setMatches] = React.useState(null);
  const [workspace, setWorkspace] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const working = React.useRef(false);
  const [deviceState, setDeviceState] = React.useState(null);
  const [message, setMessage] = React.useState('');
  const text = copy[lang];
  const align = {textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr'};
  const row = rtl ? 'row-reverse' : 'row';

  const [faceReady, setFaceReady] = React.useState(false);
  React.useEffect(() => {
    savedLogin().then(async saved => {
      if (saved?.email) setEmail(saved.email);
      if (saved?.password && saved.workspace) setFaceReady(await faceIdEnabled());
    });
  }, []);

  const run = async action => {
    if (working.current) return;
    working.current = true;
    setBusy(true); setMessage('');
    try { await action(); } catch (error) { setMessage(error.message || text.error); } finally { working.current = false; setBusy(false); }
  };
  const lookup = () => run(async () => {
    const address = email.trim().toLowerCase();
    setEmail(address); setMatches(null);
    const choices = await employeeWorkspaces(address).catch(() => { throw new Error(text.error); });
    setMatches(choices);
    if (!choices.length) throw new Error(text.empty);
  });
  const login = (confirmChange = false) => run(async () => {
    const address = email.trim().toLowerCase();
    const result = await loginOnDevice(workspace, address, password, confirmChange === true && deviceState === 'confirm').catch(() => { throw new Error(text.failed); });
    if (result.state === 'pending' || result.state === 'confirm') {
      setDeviceState(result.state);
      return;
    }
    setDeviceState(null);
    if (result.state === 'unavailable') throw new Error(text.device);
    if (result.state !== 'approved') throw new Error((rtl ? result.message : null) || text.failed);
    await remember(keep ? {email: address, workspace, password} : {email: address, workspace});
    setPassword('');
    if (!keep) await setFaceId(false);
    else if (!await faceIdAsked() && await faceIdAvailable()) await new Promise(done => Alert.alert(text.offer, text.offerBody, [
      {text: text.no, style: 'cancel', onPress: () => setFaceId(false).then(done)},
      {text: text.yes, onPress: () => confirmFace(text.face, lang).then(ok => setFaceId(ok)).then(done)},
    ], {cancelable: false}));
    await onSignedIn(workspace);
  });
  const faceLogin = (confirmChange = false) => run(async () => {
    if (await faceIdRequired() && !await confirmFace(text.face, lang)) return;
    const saved = await savedLogin();
    if (!saved?.workspace || !saved.password) { setSavedDeviceReview(null); throw new Error(text.failed); }
    const confirmed = confirmChange === true && savedDeviceReview?.state === 'confirm' &&
      savedDeviceReview.email === saved.email && savedDeviceReview.workspace.prefix === saved.workspace.prefix;
    const result = await loginOnDevice(saved.workspace, saved.email, saved.password, confirmed).catch(() => { throw new Error(text.failed); });
    if (result.state === 'pending' || result.state === 'confirm') {
      setSavedDeviceReview({workspace: saved.workspace, email: saved.email, state: result.state});
      return;
    }
    setSavedDeviceReview(null);
    if (result.state === 'unavailable') throw new Error(text.device);
    if (result.state !== 'approved') throw new Error((rtl ? result.message : null) || text.failed);
    await onSignedIn(saved.workspace);
  });
  const open = path => Linking.openURL(new URL(path, origin).href);

  return <View style={{flex: 1, backgroundColor: c.page}}>
    {/* radial-gradient(ellipse at 85% 10%, #183b3b, transparent 65%) over #101c21 */}
    <LinearGradient colors={mode === 'light' ? [c.subtle, c.page, c.page] : ['#1a3d3d', '#152c30', c.page]} locations={[0, 0.4, 0.75]} start={{x: 0.9, y: 0}} end={{x: 0.35, y: 0.7}} style={StyleSheet.absoluteFill}/>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{flex: 1}}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{flexGrow: 1, paddingTop: insets.top, paddingBottom: 32 + insets.bottom}}>
        <View style={st.header}>
          <LanguageSwitch disabled={busy} onBegin={() => setMessage('')} onError={setMessage}/>
        </View>
        <View style={st.center}>
          <View style={st.card}>
            <View style={[st.brand, {flexDirection: row}]}>
              <Image source={require('../assets/brand-mark.png')} style={st.mark}/>
              <Text style={t(32, 700, c.text, {lineHeight: 44})}>{text.brand}</Text>
            </View>
            {restoring ? <View style={{alignItems: 'center', gap: 12, paddingVertical: 12}}>
              <ActivityIndicator color={c.mint}/><Text style={t(16, 400, c.muted)}>{text.opening}</Text>
            </View> : savedDeviceReview ? <View style={{gap: 12}}>
              <Text accessibilityRole="header" style={[t(20, 700, c.text), align]}>{savedDeviceReview.workspace.name}</Text>
              <Text accessibilityLiveRegion="polite" style={[t(15, 400, c.text), align]}>{savedDeviceReview.state === 'pending' ? text.pendingDevice : text.replaceDevice}</Text>
              <Button tone="teal" label={savedDeviceReview.state === 'pending' ? text.checkDevice : text.confirmDevice}
                disabled={busy} onPress={() => faceLogin(savedDeviceReview.state === 'confirm')}/>
              <Button label={text.change} disabled={busy} onPress={() => { setSavedDeviceReview(null); setMatches(null); setMessage(''); }}/>
            </View> : !workspace ? <>
              {faceReady && <Button tone="teal" label={text.face} disabled={busy} onPress={faceLogin} style={{marginBottom: 18}}/>}
              <Text style={[t(14, 700, c.text, {lineHeight: 21}), align]}>{text.email}</Text>
              <TextInput value={email} onChangeText={value => { setEmail(value); setMatches(null); setDeviceState(null); setMessage(''); }} editable={!busy}
                autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" keyboardType="email-address"
                returnKeyType="next" onSubmitEditing={() => email.trim() && lookup()} maxLength={254}
                placeholder="name@company.sa" placeholderTextColor={mode === 'light' ? c.muted : '#a9c2c9'} accessibilityLabel={text.email}
                style={[st.input, {textAlign: 'left', writingDirection: 'ltr', fontFamily: 'Inter_700Bold', fontSize: 15}]}/>
              <Button tone="teal" label={busy ? '…' : text.submit} disabled={busy || !email.trim()} onPress={lookup} style={{marginTop: 16}}/>
              {matches?.length ? <>
                <Text style={[t(16, 400, c.text, {lineHeight: 24}), align, {marginTop: 16, marginBottom: 8}]}>{text.select}</Text>
                <View style={{gap: 8}}>
                  {matches.map(item => <Button key={item.prefix} label={item.name} disabled={busy} onPress={() => { setWorkspace(item); setDeviceState(null); setMessage(''); }}
                    style={{backgroundColor: c.panel}} textStyle={t(16, 700, c.text, {textAlign: 'center', lineHeight: 24})}/>)}
                </View>
              </> : null}
            </> : <>
              <View style={{flexDirection: row}}>
                <Button label={text.change} disabled={busy} onPress={() => { setWorkspace(null); setPassword(''); setDeviceState(null); setMessage(''); }} style={{borderRadius: 8, backgroundColor: c.panel, paddingHorizontal: 13}}/>
              </View>
              <Text accessibilityRole="header" style={[t(20, 700, c.text, {lineHeight: 30}), align, {marginTop: 14, marginBottom: 14}]}>{workspace.name}</Text>
              <Text style={[t(14, 700, c.text, {lineHeight: 21}), align, {marginBottom: 0}]}>{text.password}</Text>
              <TextInput value={password} onChangeText={value => { setPassword(value); setDeviceState(null); setMessage(''); }} editable={!busy} secureTextEntry autoComplete="current-password" textContentType="password"
                returnKeyType="go" onSubmitEditing={() => password && login()} autoFocus accessibilityLabel={text.password}
                style={[st.input, align, {fontFamily: face(650), fontSize: 16}]}/>
              <Pressable accessibilityRole="checkbox" accessibilityState={{checked: keep}} onPress={() => setKeep(v => !v)} hitSlop={6}
                style={[st.keep, {flexDirection: row}]}>
                <View style={[st.box, keep && st.boxOn]}>{keep ? <Tick/> : null}</View>
                <Text style={t(14, 700, c.text, {lineHeight: 21})}>{text.remember}</Text>
              </Pressable>
              {deviceState && <Text accessibilityLiveRegion="polite" style={[t(15, 400, c.text, {lineHeight: 22}), align, {marginBottom: 12}]}>
                {deviceState === 'pending' ? text.pendingDevice : text.replaceDevice}
              </Text>}
              <View style={{flexDirection: row}}>
                <Button tone="teal" label={busy ? '…' : deviceState === 'pending' ? text.checkDevice : deviceState === 'confirm' ? text.confirmDevice : text.login}
                  disabled={busy || !password} onPress={() => login(deviceState === 'confirm')} style={{paddingHorizontal: 16}}/>
              </View>
            </>}
            {!!message && <Text accessibilityLiveRegion="polite" style={[t(15, 400, mode === 'light' ? badge.Declined[1] : '#ffb4ad', {lineHeight: 22}), align, {marginTop: 16}]}>{message}</Text>}
            {!restoring && <>
              <Pressable accessibilityRole="link" onPress={() => open('/forgot-password')} style={{marginTop: 2}}>
                <Text style={[t(16, 400, c.text, {lineHeight: 24}), align]}>{text.forgot}</Text>
              </Pressable>
              <Text numberOfLines={1} adjustsFontSizeToFit style={[t(15, 400, c.muted, {lineHeight: 22}), align, {marginTop: 16}]}>
                <Text accessibilityRole="link" onPress={() => open('/support')}>{text.support}</Text>{' · '}
                <Text accessibilityRole="link" onPress={() => open('/privacy')}>{text.privacy}</Text>
              </Text>
            </>}
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </View>;
}

const useStyles = createThemedStyles((c, mode) => ({
  header: {direction: 'ltr', flexDirection: 'row', justifyContent: 'flex-start', paddingVertical: 20, paddingHorizontal: 28},
  center: {flex: 1, justifyContent: 'center', paddingHorizontal: 18},
  card: {padding: 22, borderWidth: 1, borderColor: c.line, borderRadius: 18, backgroundColor: c.panel,
    shadowColor: '#071418', shadowOpacity: mode === 'light' ? 0.10 : 0.4, shadowRadius: 22, shadowOffset: {width: 0, height: 18}, elevation: 10},
  brand: {alignItems: 'center', gap: 12, marginBottom: 26},
  mark: {width: 40, height: 40, borderRadius: 11},
  input: {height: 44, marginTop: 8, borderWidth: 1, borderColor: c.line, borderRadius: 8, backgroundColor: c.inset, paddingHorizontal: 10, paddingVertical: 0, color: c.text},
  keep: {alignItems: 'center', gap: 10, marginTop: 20, marginBottom: 20},
  box: {width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, borderColor: '#8a8f93', alignItems: 'center', justifyContent: 'center'},
  boxOn: {backgroundColor: mode === 'light' ? c.teal : '#4cc2df', borderColor: mode === 'light' ? c.teal : '#4cc2df'},
}));
