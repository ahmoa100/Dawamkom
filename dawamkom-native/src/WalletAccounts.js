import React from 'react';
import {AppState, Pressable, ScrollView, Text, TextInput, View} from 'react-native';
import {setStringAsync} from 'expo-clipboard';
import {randomUUID} from 'expo-crypto';
import {request} from '../api';
import {Button} from './cards';
import {BottomSheet, Field} from './fields';
import {Icon} from './icons';
import {useLanguage} from './language';
import {createThemedStyles, useLayout, useTheme} from './theme';

import {useCopyConfirmation} from './use-copy-confirmation';

function validateAccounts(response, failure) {
  if (!Array.isArray(response.accounts) || response.accounts.some(account =>
    typeof account?.id !== 'string' || !account.id || typeof account.name !== 'string' ||
    !Number.isSafeInteger(account.version) || account.version < 1 ||
    (account.url != null && typeof account.url !== 'string') ||
    (account.username != null && typeof account.username !== 'string'))) throw Error(failure);
  return response;
}

class WalletAccountsErrorBoundary extends React.Component {
  state = {failed:false};

  static getDerivedStateFromError() { return {failed:true}; }

  render() {
    if (!this.state.failed) return this.props.children;
    return this.props.recovery(() => this.setState({failed:false}));
  }
}

export default function WalletAccounts(props) {
  const {label}=useLanguage();
  const {type:t}=useLayout();
  const failure=label('تعذّر فتح الحسابات. حاول مرة أخرى.','Could not open accounts. Try again.');
  return <WalletAccountsErrorBoundary recovery={retry=><>
    <Text accessibilityRole="alert" style={t(14)}>{failure}</Text>
    <Button label={label('إعادة المحاولة','Retry')} onPress={retry}/>
  </>}>
    <WalletAccountList {...props}/>
  </WalletAccountsErrorBoundary>;
}

function WalletAccountList({workspace,initialAccountId,onAccountChange}) {
  const {c,mode}=useTheme();
  const {label}=useLanguage();
  const {type:t,row,text}=useLayout();
  const styles=useStyles();
  const endpoint=workspace.prefix+'/api/wallet-accounts';
  const [snapshot,setSnapshot]=React.useState(null);
  const [query,setQuery]=React.useState('');
  const [expanded,setExpanded]=React.useState(initialAccountId??'');
  const [revealed,setRevealed]=React.useState(null);
  const [message,setMessage]=React.useState('');
  const [loadError,setLoadError]=React.useState(false);
  const [revalidating,setRevalidating]=React.useState(false);
  const {copied,confirmCopy,clearCopy}=useCopyConfirmation(label('تم النسخ.','Copied.'));
  const [draft,setDraft]=React.useState(null);
  const [formError,setFormError]=React.useState('');
  const [busy,setBusy]=React.useState(false);
  const running=React.useRef(false);
  const generation=React.useRef(0);
  const reads=React.useRef(0);
  const labels={name:label('اسم الموقع','Website name'),url:label('رابط الموقع','Website URL'),
    username:label('اسم المستخدم','Username'),password:label('كلمة المرور','Password')};
  const failure=label('تعذّر الوصول إلى الحسابات. حاول مرة أخرى.','Accounts are unavailable. Try again.');
  const call=async (suffix='',body)=>{
    const response=await request(endpoint+suffix,body,{signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw Error(response.error||failure);
    return response;
  };

  const load=React.useCallback(async()=>{
    const stamp=++reads.current;
    setLoadError(false);setRevalidating(true);setRevealed(null);
    try{
      const data=await request(endpoint,undefined,{signal:AbortSignal.timeout(12000)});
      if(!data.ok){
        if(reads.current===stamp&&[401,403,404,410].includes(data.status))setSnapshot(null);
        throw Error(failure);
      }
      const accounts=validateAccounts(data,failure);
      if(reads.current===stamp){setSnapshot(accounts);setRevalidating(false);}
    }catch{
      if(reads.current===stamp)setLoadError(true);
    }
  },[endpoint,failure]);
  React.useEffect(()=>{
    void load();
    const sub=AppState.addEventListener('change',state=>{
      if(state==='active'){void load();return;}
      generation.current++;
      reads.current++;
      setRevealed(null);setRevalidating(true);
    });
    return ()=>{generation.current++;reads.current++;sub.remove();};
  },[load]);

  function toggle(id){
    generation.current++;
    setRevealed(null);
    const next=expanded===id?'':id;
    setExpanded(next);
    onAccountChange?.(next);
    clearCopy();setMessage('');
  }
  async function useValue(account,key,show=false){
    if(revalidating||AppState.currentState!=='active')return;
    clearCopy();
    if(show&&revealed?.id===account.id){setRevealed(null);return;}
    const stamp=++generation.current;
    setMessage('');
    try{
      const value=key==='password'?(await call('?'+new URLSearchParams({password:'1',id:account.id}))).password:account[key];
      if(generation.current!==stamp)return;
      if(typeof value!=='string'||!value.length)throw Error(label('هذه المعلومة غير متاحة.','This value is unavailable.'));
      if(show)setRevealed({id:account.id,password:value});
      else {
        await onAccountChange?.(account.id);
        if(generation.current!==stamp)return;
        if(!await setStringAsync(value))throw Error(label('تعذّر النسخ.','Could not copy.'));
        if(generation.current===stamp)confirmCopy(account.id+':'+key);
      }
    }catch(error){
      if(generation.current===stamp)setMessage(error.message);
    }
  }
  function edit(account){
    generation.current++;
    setRevealed(null);setMessage('');setFormError('');
    setDraft({id:account?.id??randomUUID(),version:account?.version,name:account?.name??'',
      url:account?.url??'',username:account?.username??'',password:''});
  }
  async function save(){
    if(running.current)return;
    const existing=draft.version!==undefined;
    if(!existing){
      const filled=Object.keys(labels).filter(key=>draft[key].trim()).length;
      if(snapshot?.optionalFields?!filled:filled!==Object.keys(labels).length){
        setFormError(snapshot?.optionalFields
          ?label('أدخل معلومة واحدة على الأقل لحفظ الحساب.','Enter at least one detail to save the account.')
          :label('أكمل حقول الحساب لحفظه.','Complete the account fields to save it.'));
        return;
      }
    }
    const body={...draft,operation:existing?'edit':'create'};
    if(existing)for(const key of ['url','username','password'])if(body[key]==='')delete body[key];
    running.current=true;setBusy(true);setFormError('');
    try{
      setSnapshot(validateAccounts(await call('',body),failure));
      setDraft(null);
      setMessage(label('حُفظ الحساب.','Account saved.'));
    }catch(error){setFormError(error.message);}
    finally{running.current=false;setBusy(false);}
  }
  const copy=(name,description,onPress,key)=> <Pressable key={key} accessibilityRole="button" accessibilityLabel={description}
    style={styles.icon} onPress={onPress}><Icon name={name} size={20} color={c.mint}/></Pressable>;
  const untitled=label('حساب بدون اسم','Unnamed account');
  const visible=(snapshot?.accounts??[]).filter(account=>[account.name||untitled,account.url,account.username]
    .some(value=>value?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
  return <View style={styles.list}>
    {!snapshot&&!loadError&&<Text style={t(14,400,c.muted)}>{label('جارٍ تحميل الحسابات…','Loading accounts…')}</Text>}
    {snapshot&&<View style={styles.list}>
      {snapshot.canManage&&<Button label={label('+ إضافة حساب','+ Add account')} tone="teal" disabled={revalidating} onPress={()=>edit(null)}/>}
      <View style={styles.panel}>
        <TextInput style={[styles.input,text]} keyboardAppearance={mode} value={query}
          onChangeText={value=>{generation.current++;setRevealed(null);setQuery(value);}}
          accessibilityLabel={label('بحث باسم الموقع أو اسم المستخدم','Search by website or username')}
          placeholder={label('بحث باسم الموقع أو اسم المستخدم','Search by website or username')} placeholderTextColor={c.muted}/>
        {visible.map(account=> <View key={account.id} style={styles.folder}>
          <Pressable style={[styles.summary,row]} onPress={()=>toggle(account.id)} accessibilityRole="button"
            accessibilityState={{expanded:expanded===account.id}}>
            <Icon name="key" size={23} color={c.mint}/>
            <View style={{flex:1,minWidth:0}}>
              <Text style={t(16,700,expanded===account.id?c.mint:c.text)}>{account.name||untitled}</Text>
            </View>
            <Text style={t(18,500)}>{expanded===account.id?'⌄':label('‹','›')}</Text>
          </Pressable>
          {expanded===account.id&&<View style={styles.detail}>
            <View style={[styles.list,revalidating&&{opacity:0}]} pointerEvents={revalidating?'none':'auto'}
              accessibilityElementsHidden={revalidating} importantForAccessibility={revalidating?'no-hide-descendants':'auto'}>
            {snapshot.canView&&['url','username','password'].map(key=>{
              const available=key==='password'?account.hasPassword!==false:Boolean(account[key]);
              return <View key={key} style={[styles.line,row]}>
              <View style={{flex:1,minWidth:0}}><Text style={t(12,400,c.muted)}>{labels[key]}</Text>
                {(!available||key!=='url')&&<Text selectable={available&&key==='username'} style={t(14,500)}>{
                  !available?label('غير مضاف','Not set'):key!=='password'?account[key]:
                  revealed?.id===account.id?revealed.password:'••••••••••••'}</Text>}</View>
              {available&&<View style={[row,styles.actions]}>
                {key==='password'&&copy('filePreview',revealed?.id===account.id?label('إخفاء كلمة المرور','Hide password'):
                  label('إظهار كلمة المرور','Show password'),()=>useValue(account,key,true),'reveal')}
                {copy(copied===account.id+':'+key?'check':'copy',label('نسخ ','Copy ')+labels[key],()=>useValue(account,key),'copy')}
              </View>}
            </View>;})}
            {snapshot.canManage&&<Button label={label('تعديل الحساب','Edit account')} onPress={()=>edit(account)}/>}
            </View>
          </View>}
        </View>)}
        {!visible.length&&<Text style={t(14,400,c.muted)}>{query?label('لا توجد حسابات مطابقة.','No matching accounts.'):label('لا توجد حسابات بعد.','No accounts yet.')}</Text>}
      </View>
    </View>}
    {loadError&&<View style={snapshot?styles.refreshNotice:styles.list}>
      <Text accessibilityRole="alert" style={t(14,400,c.muted)}>{failure}</Text>
      <Button label={label('إعادة المحاولة','Retry')} onPress={load}/>
    </View>}
    {message?<Text accessibilityLiveRegion="polite" style={t(13,500,c.muted)}>{message}</Text>:null}
    {draft&&<BottomSheet visible title={draft.version===undefined?label('إضافة حساب','Add account'):label('تعديل الحساب','Edit account')}
      onClose={()=>{if(!running.current)setDraft(null);}}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
        {Object.keys(labels).map(key=><Field key={key} label={labels[key]}>
          <TextInput value={draft[key]} accessibilityLabel={labels[key]}
            style={[styles.input,key==='name'?text:{textAlign:'left',writingDirection:'ltr'}]}
            keyboardAppearance={mode} autoCorrect={false} autoCapitalize={key==='name'?'sentences':'none'}
            secureTextEntry={key==='password'} keyboardType={key==='url'?'url':'default'}
            maxLength={{name:160,url:2048,username:512,password:1024}[key]}
            placeholder={draft.version!==undefined&&key!=='name'?label('اتركه فارغًا للإبقاء على الحالي','Leave blank to keep'):
              snapshot?.optionalFields?label('اختياري','Optional'):undefined}
            placeholderTextColor={c.muted} onChangeText={value=>setDraft(old=>({...old,[key]:value}))}/>
        </Field>)}
        {formError?<Text accessibilityRole="alert" style={t(14,400,c.muted)}>{formError}</Text>:null}
        <Button label={busy?label('جارٍ الحفظ…','Saving…'):label('حفظ الحساب','Save account')} tone="teal" disabled={busy} onPress={save}/>
      </ScrollView>
    </BottomSheet>}
  </View>;
}

const useStyles=createThemedStyles(c=>({
  list:{gap:12},
  refreshNotice:{position:'absolute',top:0,left:0,right:0,gap:8,backgroundColor:c.inset,padding:12,borderRadius:10},
  panel:{borderWidth:1,borderColor:c.line,borderRadius:14,padding:12,gap:8},
  input:{minHeight:44,color:c.text,borderWidth:1,borderColor:c.line,borderRadius:8,paddingHorizontal:12,
    fontFamily:'Tajawal_400Regular',fontSize:15},
  folder:{borderTopWidth:1,borderColor:c.line},
  summary:{minHeight:56,alignItems:'center',gap:8,paddingHorizontal:1},
  detail:{borderWidth:1,borderColor:c.line,borderRadius:11,backgroundColor:c.inset,padding:8,gap:7,marginBottom:8},
  line:{minHeight:54,borderBottomWidth:1,borderColor:c.line,gap:6,alignItems:'center',paddingBottom:5},
  actions:{gap:4,alignItems:'center'},
  icon:{width:44,height:44,borderWidth:1,borderColor:c.line,borderRadius:8,alignItems:'center',justifyContent:'center'}
}));
