import {Platform} from 'react-native';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';

// Lock-screen notifications: the server already sends punch reminders and "your request was approved"
// to every Expo push token registered at /api/employee/native-push-token.
Notifications.setNotificationHandler({handleNotification: async () => ({shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false})});

let current = null;
export const pushToken = () => current;

export async function registerPush(api, language = 'ar') {
  try {
    if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('attendance', {name: language === 'ar' ? 'تذكيرات الدوام' : language === 'zh-CN' ? '考勤提醒' : 'Attendance reminders', importance: Notifications.AndroidImportance.HIGH});
    let permissions = await Notifications.getPermissionsAsync();
    if (!permissions.granted && permissions.canAskAgain !== false) permissions = await Notifications.requestPermissionsAsync();
    if (!permissions.granted) return null;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    const {data} = await Notifications.getExpoPushTokenAsync({projectId});
    const result = await api('native-push-token', {token: data, language: language === 'ar' ? 'ar' : 'en'});
    if (result.ok === false) return null;
    current = data;
    return data;
  } catch { return null; }
}

// The server links each notification to a page: …/employee#attendance, #requests, …
export const tabFor = url => /#requests/.test(url ?? '') ? 'requests' : /#attendance/.test(url ?? '') ? 'attendance' : 'home';

export function onOpenNotification(handler) {
  const open = response => handler(tabFor(response?.notification?.request?.content?.data?.url));
  Notifications.getLastNotificationResponseAsync().then(r => { if (r) open(r); }).catch(() => {});
  const sub = Notifications.addNotificationResponseReceivedListener(open);
  return () => sub.remove();
}
