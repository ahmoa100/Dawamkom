import React from 'react';
import {ScrollView, Text, View} from 'react-native';
import {Button} from './cards';
import {BottomSheet} from './fields';
import {useLanguage} from './language';
import {useLayout, useTheme} from './theme';

export default function ShiftGeofenceDisclosure({settings}) {
  const {c} = useTheme();
  const {label} = useLanguage();
  const {type: t} = useLayout();
  if (!settings?.showDisclosure) return null;
  const dismiss = () => { if (!settings.busy) settings.dismissDisclosure(); };
  return <BottomSheet visible title={label('تنبيهات مغادرة نطاق العمل', 'Work area exit alerts')} onClose={dismiss}>
    <ScrollView style={{flexShrink: 1}} contentContainerStyle={{gap: 12, paddingVertical: 8}}>
      <Text style={t(14, 400, c.text, {lineHeight: 22})}>{label(
        'يستخدم دوامكم موقعك في الخلفية، حتى عند قفل الجوال أو إغلاق التطبيق، لمعرفة متى تغادر نطاق العمل خلال فترة سجّلت حضورك فيها.',
        'Dawamkom uses your location in the background, even when your phone is locked or the app is closed, to detect when you leave the work area during a clocked-in shift.')}</Text>
      <Text style={t(14, 400, c.text, {lineHeight: 22})}>{label(
        'عند المغادرة، يصل لمديرك تنبيه واحد باسم موقع العمل ووقت المغادرة. دوامكم ما يحفظ مسار تحرّكك. التنبيهات تنتهي عند تسجيل الانصراف أو نهاية الفترة.',
        'If you leave, your manager gets one alert with the worksite and time. Dawamkom doesn’t store a route history. Alerts end when you clock out or your shift ends.')}</Text>
      <Text style={t(14, 400, c.text, {lineHeight: 22})}>{label(
        'إذا توقف الوصول للموقع في الخلفية بعد التفعيل، يمكن لمسؤول حساب الشركة معرفة أن المتابعة توقفت. تقدر تعدّل إذن الموقع من إعدادات جوالك. لو اخترت «ليس الآن»، تقدر تسجّل حضورك وانصرافك كالمعتاد.',
        'If background location becomes unavailable after you turn alerts on, the company account manager can see that coverage was interrupted. You can change location permission in your phone’s settings. You can still clock in and out if you choose Not now.')}</Text>
    </ScrollView>
    <View style={{gap: 8, paddingTop: 12}}>
      <Button tone="primary" label={label('المتابعة إلى إذن الموقع', 'Continue to location permission')} disabled={settings.busy}
        onPress={async () => { await settings.enable(); settings.dismissDisclosure(); }}/>
      <Button label={label('ليس الآن', 'Not now')} onPress={dismiss} disabled={settings.busy}/>
    </View>
  </BottomSheet>;
}
