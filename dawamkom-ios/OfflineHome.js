import React,{useEffect,useMemo,useRef} from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import {offlineHomeMarkup} from './offline-home-markup';
export {validOfflineHome} from './offline-home-markup';

const localOrigin='https://offline.dawamkom.invalid/';
export default function OfflineHome({home,states,onPunch}) {
 const web=useRef(null);
 const source=useMemo(()=>({html:offlineHomeMarkup(home),baseUrl:localOrigin}),[home]);
 const refresh=()=>web.current?.injectJavaScript('updateHome('+JSON.stringify(states)+');true;');
 useEffect(refresh,[states]);
 return <View style={styles.home}><WebView ref={web} source={source} onLoad={refresh}
   originWhitelist={[localOrigin.slice(0,-1)]}
   onShouldStartLoadWithRequest={event=>event.url===localOrigin||event.url==='about:blank'}
   onMessage={({nativeEvent})=>{if(nativeEvent.data==='punch')onPunch();}} /></View>;
}
const styles=StyleSheet.create({home:{position:'absolute',top:0,right:0,bottom:0,left:0,zIndex:1}});

