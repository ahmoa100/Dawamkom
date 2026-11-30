import React from 'react';
import {languages, languageNames, useLanguage} from './language';
import {ActivityIndicator, Alert, Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {LinearGradient} from 'expo-linear-gradient';
import * as SecureStore from 'expo-secure-store';
import Svg, {Path} from 'react-native-svg';
import {employeeRequest, employeeWorkspaces, origin} from '../api';
import {c, face, t} from './theme';
import {Button} from './cards';
import {confirmFace, faceIdAsked, faceIdAvailable, faceIdEnabled, setFaceId} from './faceid';

// The login the App Store app shows: workspace-login (email → اختر المؤسسة) then the company access page (password).
const KEY = process.env.EXPO_PUBLIC_DAWAMKOM_PUNCH_PILOT === '1' ? 'dawamkom-punch-pilot-login' : 'dawamkom-login';
const copy = {
  ar: {email: 'تسجيل الدخول بالبريد الإلكتروني', submit: 'متابعة', select: 'اختر المؤسسة', change: 'تغيير الشركة', password: 'كلمة المرور',
    remember: 'حفظ كلمة المرور على هذا الجهاز', login: 'دخول', forgot: 'نسيت كلمة المرور؟', brand: 'دوامكم', support: 'الدعم', privacy: 'سياسة الخصوصية',
    empty: 'لم نجد مؤسسة مفعّلة تطابق البيانات المدخلة.', error: 'تعذّر البحث. حاول مرة أخرى.', failed: 'تعذّر تسجيل الدخول.',
    device: 'هذا الجهاز يحتاج اعتمادًا من حسابك الحالي.', opening: 'جارٍ فتح حسابك…', face: 'الدخول ببصمة الوجه',
    offer: 'تفعيل الدخول ببصمة الوجه؟', offerBody: 'ادخل في المرة القادمة ببصمة وجهك بدل كتابة كلمة المرور.', yes: 'تفعيل', no: 'لاحقًا'},
  en: {email: 'Sign in by email', submit: 'Continue', select: 'Choose your organization', change: 'Change company', password: 'Password',
    remember: 'Save password on this device', login: 'Sign in', forgot: 'Forgot your password?', brand: 'Dawamkom', support: 'Support', privacy: 'Privacy policy',
    empty: 'No active organization matches your search.', error: 'Search failed. Please try again.', failed: 'Could not sign in.',
    device: 'This device needs approval from your current account.', opening: 'Opening your account…', face: 'Sign in with Face ID',
    offer: 'Turn on Face ID sign-in?', offerBody: 'Next time, sign in with your face instead of typing your password.', yes: 'Turn on', no: 'Not now'},
  'zh-CN': {email: '使用电子邮箱登录', submit: '继续', select: '选择机构', change: '更换公司', password: '密码',
    remember: '在此设备上保存密码', login: '登录', forgot: '忘记密码？', brand: 'Dawamkom',
    empty: '没有找到匹配的有效机构。', error: '查询失败，请重试。', failed: '登录失败，请重试。',
    device: '此设备需要通过您当前的账户批准。', opening: '正在打开您的账户…', face: '使用面容 ID 登录',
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

// Signs in with the saved password, if the person chose to keep it (after Face ID when it is on). Returns the workspace or null.
export async function autoLogin({face = true, language = 'ar'} = {}) {
  const saved = await savedLogin();
  if (!saved?.workspace || !saved.password) return null;
  if (face && await faceIdEnabled() && !await confirmFace(undefined, language)) return null;
  const result = await employeeRequest(saved.workspace, 'login', {email: saved.email, password: saved.password}).catch(() => null);
  return result?.approved ? saved.workspace : null;
}

const Globe = ({color}) => <Svg width={18} height={18} viewBox="0 0 18 18"><Path d="M9 1.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15Zm0 3a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Z" fill="none" stroke={color} strokeWidth={1.4}/></Svg>;
const Tick = () => <Svg width={16} height={16} viewBox="0 0 16 16"><Path d="M3 8.4 6.4 11.6 13 4.6" stroke="#fff" strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round"/></Svg>;

export default function Login({onSignedIn, restoring}) {
  const insets = useSafeAreaInsets();
  const {language: lang, rtl, change} = useLanguage();
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [keep, setKeep] = React.useState(true);
  const [matches, setMatches] = React.useState(null);
  const [workspace, setWorkspace] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState('');
  const text = copy[lang];
  const nextLang = languages[(languages.indexOf(lang) + 1) % languages.length];
  const changeLanguage = () => {
    setMessage('');
    change(nextLang).catch(() => {});
  };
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
    if (busy) return;
    setBusy(true); setMessage('');
    try { await action(); } catch (error) { setMessage(error.message || text.error); } finally { setBusy(false); }
  };
  const lookup = () => run(async () => {
    const address = email.trim().toLowerCase();
    setEmail(address); setMatches(null);
    const choices = await employeeWorkspaces(address).catch(() => { throw new Error(text.error); });
    setMatches(choices);
    if (!choices.length) throw new Error(text.empty);
  });
  const login = () => run(async () => {
    const address = email.trim().toLowerCase();
    const result = await employeeRequest(workspace, 'login', {email: address, password}).catch(() => { throw new Error(text.failed); });
    if (!result.approved) throw new Error(result.changeRequired ? text.device : (rtl ? result.error : null) || text.failed);
    await remember(keep ? {email: address, workspace, password} : {email: address, workspace});
    setPassword('');
    if (!keep) await setFaceId(false);
    else if (!await faceIdAsked() && await faceIdAvailable()) await new Promise(done => Alert.alert(text.offer, text.offerBody, [
      {text: text.no, style: 'cancel', onPress: () => setFaceId(false).then(done)},
      {text: text.yes, onPress: () => confirmFace(text.face, lang).then(ok => setFaceId(ok)).then(done)},
    ], {cancelable: false}));
    await onSignedIn(workspace);
  });
  const faceLogin = () => run(async () => {
    if (!await confirmFace(text.face, lang)) return;
    const space = await autoLogin({face: false});
    if (!space) throw new Error(text.failed);
    await onSignedIn(space);
  });
  const open = path => Linking.openURL(new URL(path, origin).href);

  return <View style={{flex: 1, backgroundColor: '#101c21'}}>
    {/* radial-gradient(ellipse at 85% 10%, #183b3b, transparent 65%) over #101c21 */}
    <LinearGradient colors={['#1a3d3d', '#152c30', '#101c21']} locations={[0, 0.4, 0.75]} start={{x: 0.9, y: 0}} end={{x: 0.35, y: 0.7}} style={StyleSheet.absoluteFill}/>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{flex: 1}}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{flexGrow: 1, paddingTop: insets.top, paddingBottom: 32 + insets.bottom}}>
        <View style={[st.header, {flexDirection: rtl ? 'row' : 'row-reverse'}]}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={changeLanguage} style={({pressed}) => [st.lang, pressed && {opacity: 0.7}]}>
            <Text style={{fontFamily: rtl ? undefined : face(400), fontSize: 17, color: '#fff'}}>{languageNames[nextLang]}</Text>
            <Globe color="#fff"/>
          </Pressable>
        </View>
        <View style={st.center}>
          <View style={st.card}>
            <View style={[st.brand, {flexDirection: row}]}>
              <Image source={require('../assets/brand-mark.png')} style={st.mark}/>
              <Text style={t(32, 700, c.text, {lineHeight: 44})}>{text.brand}</Text>
            </View>
            {restoring ? <View style={{alignItems: 'center', gap: 12, paddingVertical: 12}}>
              <ActivityIndicator color={c.mint}/><Text style={t(16, 400, c.muted)}>{text.opening}</Text>
            </View> : !workspace ? <>
              {faceReady && <Button tone="teal" label={text.face} disabled={busy} onPress={faceLogin} style={{marginBottom: 18}}/>}
              <Text style={[t(14, 700, c.text, {lineHeight: 21}), align]}>{text.email}</Text>
              <TextInput value={email} onChangeText={value => { setEmail(value); setMatches(null); setMessage(''); }} editable={!busy}
                autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" keyboardType="email-address"
                returnKeyType="next" onSubmitEditing={() => email.trim() && lookup()} maxLength={254}
                placeholder="name@company.sa" placeholderTextColor="#a9c2c9" accessibilityLabel={text.email}
                style={[st.input, {textAlign: 'left', writingDirection: 'ltr', fontFamily: 'Inter_700Bold', fontSize: 15}]}/>
              <Button tone="teal" label={busy ? '…' : text.submit} disabled={busy || !email.trim()} onPress={lookup} style={{marginTop: 16}}/>
              {matches?.length ? <>
                <Text style={[t(16, 400, c.text, {lineHeight: 24}), align, {marginTop: 16, marginBottom: 8}]}>{text.select}</Text>
                <View style={{gap: 8}}>
                  {matches.map(item => <Button key={item.prefix} label={item.name} onPress={() => { setWorkspace(item); setMessage(''); }}
                    style={{backgroundColor: '#192b32'}} textStyle={t(16, 700, c.text, {textAlign: 'center', lineHeight: 24})}/>)}
                </View>
              </> : null}
            </> : <>
              <View style={{flexDirection: row}}>
                <Button label={text.change} onPress={() => { setWorkspace(null); setPassword(''); setMessage(''); }} style={{borderRadius: 8, backgroundColor: '#192b32', paddingHorizontal: 13}}/>
              </View>
              <Text accessibilityRole="header" style={[t(20, 700, c.text, {lineHeight: 30}), align, {marginTop: 14, marginBottom: 14}]}>{workspace.name}</Text>
              <Text style={[t(14, 700, c.text, {lineHeight: 21}), align, {marginBottom: 0}]}>{text.password}</Text>
              <TextInput value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password"
                returnKeyType="go" onSubmitEditing={() => password && login()} autoFocus accessibilityLabel={text.password}
                style={[st.input, align, {fontFamily: face(650), fontSize: 16}]}/>
              <Pressable accessibilityRole="checkbox" accessibilityState={{checked: keep}} onPress={() => setKeep(v => !v)} hitSlop={6}
                style={[st.keep, {flexDirection: row}]}>
                <View style={[st.box, keep && st.boxOn]}>{keep ? <Tick/> : null}</View>
                <Text style={t(14, 700, c.text, {lineHeight: 21})}>{text.remember}</Text>
              </Pressable>
              <View style={{flexDirection: row}}>
                <Button tone="teal" label={busy ? '…' : text.login} disabled={busy || !password} onPress={login} style={{paddingHorizontal: 16}}/>
              </View>
            </>}
            {!!message && <Text accessibilityLiveRegion="polite" style={[t(15, 400, '#ffb4ad', {lineHeight: 22}), align, {marginTop: 16}]}>{message}</Text>}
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

const st = StyleSheet.create({
  header: {paddingVertical: 20, paddingHorizontal: 28},
  lang: {flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)', borderRadius: 8},
  center: {flex: 1, justifyContent: 'center', paddingHorizontal: 18},
  card: {padding: 22, borderWidth: 1, borderColor: '#39545c', borderRadius: 18, backgroundColor: '#192b32',
    shadowColor: '#071418', shadowOpacity: 0.4, shadowRadius: 22, shadowOffset: {width: 0, height: 18}, elevation: 10},
  brand: {alignItems: 'center', gap: 12, marginBottom: 26},
  mark: {width: 40, height: 40, borderRadius: 11},
  input: {height: 44, marginTop: 8, borderWidth: 1, borderColor: '#39545c', borderRadius: 8, backgroundColor: '#122329', paddingHorizontal: 10, paddingVertical: 0, color: c.text},
  keep: {alignItems: 'center', gap: 10, marginTop: 20, marginBottom: 20},
  box: {width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, borderColor: '#8a8f93', alignItems: 'center', justifyContent: 'center'},
  boxOn: {backgroundColor: '#4cc2df', borderColor: '#4cc2df'},
});
