import React from 'react';
import {Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {c, t} from './theme';
import {Button} from './cards';
import {dateText} from './format';
import {useLanguage} from './language';

// The bell window (#employee-messages): drops from the top, الجديدة / الكل, mark read, one card per notice.
export default function Bell({visible, items, read, onRead, onClose, onOpen}) {
  const {label, rtl} = useLanguage();
  const row = {flexDirection: rtl ? 'row-reverse' : 'row'};
  const text = (size, weight, color = c.text) => t(size, weight, color, {textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr'});
  const insets = useSafeAreaInsets();
  const {height} = useWindowDimensions();
  const [filter, setFilter] = React.useState('focus');
  const unread = items.filter(i => !read.has(i.id)).length;
  const shown = items.filter(i => filter === 'all' || !read.has(i.id)).sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
    <View style={st.overlay}>
      <Pressable style={st.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel={label('إغلاق التنبيهات', 'Close notifications', '关闭通知')}/>
      <View style={[st.panel, {paddingTop: insets.top + 14, maxHeight: height - Math.max(insets.bottom, 48)}]}>
        <View style={[st.head, row]}>
          <Text accessibilityRole="header" style={text(18, 700)}>{label('التنبيهات', 'Notifications', '通知')}</Text>
          <Button label="×" onPress={onClose} style={{width: 44, paddingHorizontal: 0, borderRadius: 8}} textStyle={t(16, 400, c.text, {textAlign: 'center'})}/>
        </View>
        <View style={[st.toolbar, row]}>
          <View style={[st.filters, row]}>
            {[['focus', label('الجديدة', 'New', '未读') + ' · ' + unread], ['all', label('الكل', 'All', '全部')]].map(([key, label]) => <Pressable key={key} accessibilityRole="button"
              accessibilityState={{selected: filter === key}} onPress={() => setFilter(key)} style={[st.filter, filter === key && st.filterOn]}>
              <Text style={t(13, 650, filter === key ? '#092b26' : c.text, {textAlign: 'center', lineHeight: 19})}>{label}</Text>
            </Pressable>)}
          </View>
          <Button label={label('تعليم الكل كمقروء', 'Mark all as read', '全部标为已读')} disabled={!unread} onPress={() => onRead(items.map(i => i.id))}
            style={st.compact} textStyle={t(12, 650, c.text, {textAlign: 'center', lineHeight: 18})}/>
        </View>
        <ScrollView style={st.list} contentContainerStyle={{gap: 8, paddingBottom: 6}}>
          {shown.map(item => {
            const isRead = read.has(item.id);
            return <View key={item.id} style={st.row}>
              <Pressable accessibilityRole="button" onPress={() => { onRead([item.id]); onOpen(item); }}
                style={({pressed}) => [st.card, row, !isRead && st.unread, pressed && {opacity: 0.85}]}>
                <View style={{flex: 1}}>
                  <Text style={text(14, 700)}>{item.title}</Text>
                  {item.body ? <Text style={t(12, 400, c.muted, {lineHeight: 18})}>{item.body}</Text> : null}
                  {item.date ? <Text style={[t(11, 400, c.muted, {lineHeight: 16}), {fontFamily: 'Inter_700Bold'}]}>{dateText(item.date)}</Text> : null}
                </View>
                <Text style={{fontSize: 20, color: c.muted}}>‹</Text>
              </Pressable>
              {!isRead && <Button label={label('تعليم كمقروء', 'Mark as read', '标为已读')} onPress={() => onRead([item.id])} style={[st.compact, {alignSelf: 'flex-start'}]}
                textStyle={t(11, 650, c.text, {textAlign: 'center', lineHeight: 16})}/>}
            </View>;
          })}
          {!shown.length && <Text style={[t(14, 400, c.muted), {paddingVertical: 16, textAlign: 'center'}]}>{label('لا توجد تنبيهات هنا.', 'No notifications here.', '暂无通知。')}</Text>}
        </ScrollView>
      </View>
    </View>
  </Modal>;
}

const st = StyleSheet.create({
  overlay: {flex: 1},
  backdrop: {...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(8,18,22,0.72)'},
  panel: { backgroundColor: c.panel, borderBottomLeftRadius: 20, borderBottomRightRadius: 20,
    borderWidth: 1, borderTopWidth: 0, borderColor: c.line, paddingHorizontal: 14, paddingBottom: 16},
  head: {flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10},
  toolbar: {flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10},
  filters: {flexDirection: 'row-reverse', gap: 4},
  filter: {height: 36, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center'},
  filterOn: {backgroundColor: c.mint, borderColor: c.mint},
  compact: {minHeight: 36, height: 36, paddingVertical: 2, paddingHorizontal: 10, borderRadius: 8},
  list: {flexShrink: 1, maxHeight: 460},
  row: {gap: 6},
  card: {flexDirection: 'row-reverse', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.inset},
  unread: {borderColor: c.mint},
});
