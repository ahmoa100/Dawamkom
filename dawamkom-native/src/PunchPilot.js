import React, {useEffect, useRef, useState} from 'react';
import {AppState, Pressable, ScrollView, Text, View} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import {origin} from '../api';
import {useTheme,t} from './theme';
import {useLanguage} from './language';

const key='dawamkom:testflight:punch-pilot:v2';

export default function PunchPilot({onClose}) {
  const {c} = useTheme();
  const {label}=useLanguage();
  const [items,setItems]=useState(null);
  const [error,setError]=useState(false);
  const storage=useRef(Promise.resolve());
  const busy=useRef(false);
  const mounted=useRef(true);

  const update=change=>{
    const job=storage.current.then(async()=>{
      const previous=JSON.parse(await AsyncStorage.getItem(key)??'[]');
      const next=change(previous);
      if(next!==previous)await AsyncStorage.setItem(key,JSON.stringify(next));
      if(mounted.current)setItems(next);
      return next;
    });
    storage.current=job.catch(()=>{if(mounted.current)setError(true);});
    return job;
  };

  useEffect(()=>{
    mounted.current=true;
    const sync=async()=>{
      if(busy.current||AppState.currentState!=='active')return;
      busy.current=true;
      try{
        const current=await update(list=>list);
        const pending=current.filter(item=>item.state==='pending');
        if(!pending.length)return;
        const response=await fetch(origin+'/health',{cache:'no-store',signal:AbortSignal.timeout(5000)});
        if(!response.ok)return;
        const ids=new Set(pending.map(item=>item.id));
        if(mounted.current)await update(list=>list.map(item=>ids.has(item.id)?{...item,state:'connection-verified',checkedAt:Date.now()}:item));
      }catch{/* The next foreground retry can check connectivity. */}
      finally{busy.current=false;}
    };
    void sync();
    const timer=setInterval(sync,3000);
    const subscription=AppState.addEventListener('change',state=>{if(state==='active')void sync();});
    return()=>{mounted.current=false;clearInterval(timer);subscription.remove();};
  },[]);

  const capture=async kind=>{
    setError(false);
    const item={id:Crypto.randomUUID(),kind,at:Date.now(),state:'pending'};
    await update(list=>[...list.filter((entry,index)=>index>=list.length-99||entry.state==='pending'),item]).catch(()=>{});
  };
  const states={
    pending:label('تم الحفظ · بانتظار الاتصال','Saved · Waiting for connection','已保存 · 等待网络'),
    'connection-verified':label('تم التحقق من الاتصال','Connection verified','网络已确认'),
  };
  const control=(title,action,disabled=false)=><Pressable accessibilityRole="button" disabled={disabled} onPress={action} style={{padding:14,borderRadius:10,backgroundColor:c.teal,opacity:disabled?0.5:1}}><Text style={t(15,700,c.white)}>{title}</Text></Pressable>;
  return <ScrollView contentContainerStyle={{padding:20,paddingTop:64,gap:12}} style={{flex:1,backgroundColor:c.page}}>
    {control(label('رجوع','Back','返回'),onClose)}
    <Text style={t(22,700,c.text)}>{label('تجربة البصمة دون اتصال','Offline punch pilot','离线打卡试验')}</Text>
    <Text style={t(14,400,c.muted)}>{label('تجربة TestFlight فقط. تُحفظ الضغطة على الجهاز ويُختبر الاتصال، ولا تُضاف إلى سجلات الحضور.','TestFlight only. Captures stay on this phone. The pilot checks connectivity without adding attendance records.','仅限 TestFlight。记录保留在本机，网络检查不会写入考勤。')}</Text>
    {control(label('تجربة حضور','Test clock-in','测试上班打卡'),()=>void capture('in'),!items)}
    {control(label('تجربة انصراف','Test clock-out','测试下班打卡'),()=>void capture('out'),!items)}
    {error&&<Text accessibilityRole="alert" style={t(14,700,c.text)}>{label('تعذر حفظ التجربة على الجهاز.','Could not save the test on this phone.','无法保存测试记录。')}</Text>}
    {[...(items??[])].reverse().map(item=><View key={item.id} style={{borderWidth:1,borderColor:c.line,borderRadius:10,padding:12,gap:4}}>
      <Text style={t(14,700,c.text)}>{(item.kind==='in'?label('حضور','Clock-in','上班'):label('انصراف','Clock-out','下班'))+' · '+states[item.state]}</Text>
      <Text style={t(12,400,c.muted)}>{new Date(item.at).toLocaleString()+' · '+item.id.slice(0,8)}</Text>
    </View>)}
  </ScrollView>;
}