import {useLanguage} from './language';
import React from 'react';
import {Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Svg, {Path, Rect} from 'react-native-svg';
import {Picker} from '@react-native-picker/picker';
import {MenuView} from '@react-native-menu/menu';
import DateTimePicker, {DateTimePickerAndroid} from '@react-native-community/datetimepicker';
import {c, face, t} from './theme';
import {Button} from './cards';
import {dateText} from './format';

// label > span + control, as the website's request form lays them out (7 px apart, 14 px semibold caption).
export function Field({label, children, hidden, style}) {
  if (hidden) return null;
  return <View style={[{gap: 7}, style]}>
    {label ? <Text style={t(14, 650, c.text, {lineHeight: 21})}>{label}</Text> : null}
    {children}
  </View>;
}

const Chevron = () => <Svg width={12} height={12} viewBox="0 0 12 12"><Path d="M2.5 4.5 6 8l3.5-3.5" stroke={c.text} strokeWidth={1.8} fill="none" strokeLinecap="round" strokeLinejoin="round"/></Svg>;
const CalendarIcon = () => <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
  <Rect x={4} y={5} width={16} height={16} rx={2} stroke={c.text} strokeWidth={1.6}/>
  <Path d="M8 3v4m8-4v4M4 11h16" stroke={c.text} strokeWidth={1.6}/>
</Svg>;

// <select>: a 46 px box; tapping it opens the phone's own picker, as the WebView did.
export function Select({value, options, onChange, placeholder, label, disabled, invalid}) {
  const {label: translate} = useLanguage();
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState(value);
  const current = options.find(option => option.value === value);
  const all = placeholder != null ? [{value: '', label: placeholder}, ...options] : options;
  const box = (press) => <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={press}
    style={[st.box, {height: 46, flexDirection: 'row', alignItems: 'center'}, invalid && st.invalid, disabled && {opacity: 0.6}]}>
    <Chevron/>
    <Text numberOfLines={1} style={[t(16, 650), {flex: 1, marginRight: 4}]}>{current?.label ?? placeholder ?? ''}</Text>
  </Pressable>;
  // iPhone: the system pop-up menu, the same one Safari shows for a <select>.
  if (Platform.OS === 'ios') return <MenuView title={label} shouldOpenOnLongPress={false} isAnchoredToRight
    onPressAction={({nativeEvent}) => { const next = all[Number(nativeEvent.event)]; if (next && next.value !== value) onChange(next.value); }}
    actions={all.map((option, i) => ({id: String(i), title: option.label, state: option.value === value ? 'on' : 'off',
      attributes: option.disabled ? {disabled: true} : undefined}))}>
    {box(undefined)}
  </MenuView>;
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
      onPress={() => { setDraft(value || all.find(o => !o.disabled)?.value || ''); setOpen(true); }}
      style={[st.box, {height: 46, flexDirection: 'row', alignItems: 'center'}, invalid && st.invalid, disabled && {opacity: 0.6}]}>
      <Chevron/>
      <Text numberOfLines={1} style={[t(16, 650), {flex: 1, marginRight: 4}]}>{current?.label ?? placeholder ?? ''}</Text>
    </Pressable>
    <BottomSheet visible={open} onClose={() => setOpen(false)}>
      {Platform.OS === 'ios' ? <>
        <Picker selectedValue={draft} onValueChange={setDraft} itemStyle={{color: c.text, fontFamily: face(400), fontSize: 20}}>
          {all.map(option => <Picker.Item key={option.value} label={option.label} value={option.value} enabled={!option.disabled}
            color={option.disabled ? c.muted : c.text}/>)}
        </Picker>
        <Button tone="teal" label={translate("تم", "Done", "完成")} onPress={() => { setOpen(false); if (draft !== value) onChange(draft); }}/>
      </> : <ScrollView style={{maxHeight: 420}}>
        {all.map(option => <Pressable key={option.value} disabled={option.disabled} onPress={() => { setOpen(false); if (option.value !== value) onChange(option.value); }}
          style={({pressed}) => [st.option, pressed && {backgroundColor: c.inset}]}>
          <Text style={t(16, option.value === value ? 700 : 400, option.disabled ? c.muted : c.text)}>{option.label}</Text>
        </Pressable>)}
      </ScrollView>}
    </BottomSheet>
  </>;
}

function CompactPicker({value, onSelect, empty, label, mode, disabled, invalid, ...limits}) {
  const {label: translate, language, rtl} = useLanguage();
  return <View style={[st.box, st.compactField, invalid && st.invalid, disabled && {opacity: 0.6}]}>
    <View style={{alignSelf: rtl ? 'flex-end' : 'flex-start'}}>
      <DateTimePicker value={value} mode={mode} display="compact"
        locale={language === 'ar' ? 'ar-SA-u-ca-gregory' : 'en-GB'}
        themeVariant="dark" accessibilityLabel={label} disabled={disabled}
        onValueChange={(_, selected) => onSelect(selected)} {...limits}/>
    </View>
    {empty && !disabled && <Button tone="ghost" label={translate('اعتماد القيمة المعروضة', 'Use displayed value', '使用显示的值')}
      onPress={() => onSelect(value)}/>}
  </View>;
}

const padPickerValue = value => String(value).padStart(2, '0');
const localPickerDate = day => {
  if (!day) return new Date();
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
};
const pickerDay = date => [date.getFullYear(), padPickerValue(date.getMonth() + 1), padPickerValue(date.getDate())].join('-');

export function DateField({value, onChange, min, max, label, disabled, invalid}) {
  if (Platform.OS === 'ios') {
    const initial = localPickerDate(value);
    const minimumDate = min ? localPickerDate(min) : undefined;
    const maximumDate = max ? localPickerDate(max) : undefined;
    const bounded = minimumDate && initial < minimumDate ? minimumDate : maximumDate && initial > maximumDate ? maximumDate : initial;
    return <CompactPicker mode="date" value={bounded} label={label} disabled={disabled} invalid={invalid}
      empty={!value} minimumDate={minimumDate} maximumDate={maximumDate} onSelect={selected => onChange(pickerDay(selected))}/>;
  }
  return <LegacyDateField {...{value, onChange, min, max, label, disabled, invalid}}/>;
}

function LegacyDateField({value, onChange, min, max, label, disabled, invalid}) {
  const {label: translate, language} = useLanguage();
  const [open, setOpen] = React.useState(false);
  const toDate = day => day ? new Date(day + 'T12:00:00Z') : new Date();
  const toDay = date => new Date(date.getTime() + 3 * 3600000).toISOString().slice(0, 10);
  const [draft, setDraft] = React.useState(toDate(value));
  const limits = {minimumDate: min ? toDate(min) : undefined, maximumDate: max ? toDate(max) : undefined};
  const press = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({value: toDate(value), mode: 'date', ...limits, onChange: (event, date) => event.type === 'set' && date && onChange(toDay(date))});
    } else { setDraft(toDate(value)); setOpen(true); }
  };
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={press}
      style={[st.box, {height: 44, paddingRight: 36, paddingLeft: 8, justifyContent: 'center'}, invalid && st.invalid, disabled && {opacity: 0.6}]}>
      <Text style={[t(16, 650, c.text, {textAlign: 'center', writingDirection: 'ltr'}), {fontFamily: 'Inter_700Bold'}]}>{value ? dateText(value) : ''}</Text>
      <View style={st.calendar}><CalendarIcon/></View>
    </Pressable>
    {Platform.OS !== 'android' && <BottomSheet visible={open} onClose={() => setOpen(false)} title={label} centered={Platform.OS === 'ios'}>
      <DateTimePicker value={draft} mode="date" display="spinner" locale={language === 'ar' ? 'ar-SA' : 'en-GB'} themeVariant="dark" textColor={c.text} {...limits}
        onChange={(event, date) => date && setDraft(date)}/>
      <Button tone="teal" label={translate("تم", "Done", "完成")} onPress={() => { setOpen(false); onChange(toDay(draft)); }}/>
    </BottomSheet>}
  </>;
}

export function TextArea({value, onChangeText, placeholder, invalid}) {
  return <TextInput multiline value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#a9c2c9" maxLength={1000}
    style={[st.box, {height: 92, paddingVertical: 9, paddingHorizontal: 10, color: c.text, fontFamily: face(650), fontSize: 16,
      textAlign: 'right', writingDirection: 'rtl', textAlignVertical: 'top'}, invalid && st.invalid]}/>;
}

export function NumberInput({value, onChangeText, invalid}) {
  return <TextInput value={value} onChangeText={onChangeText} keyboardType="decimal-pad"
    style={[st.box, {height: 44, paddingHorizontal: 10, color: c.text, fontFamily: face(650), fontSize: 16, textAlign: 'right'}, invalid && st.invalid]}/>;
}

export function Checkbox({checked, onChange, label}) {
  return <Pressable accessibilityRole="checkbox" accessibilityState={{checked}} onPress={() => onChange(!checked)} hitSlop={8}
    style={[st.check, checked && st.checked]}>
    {checked ? <Svg width={13} height={13} viewBox="0 0 13 13"><Path d="M2 6.8 5.2 10 11 3" stroke="#0b2a4a" strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round"/></Svg> : null}
  </Pressable>;
}

export function BottomSheet({visible, onClose, title, children, centered = false}) {
  const {label: translate, rtl} = useLanguage();
  const insets = useSafeAreaInsets();
  return <Modal visible={visible} transparent animationType={centered ? 'fade' : 'slide'} onRequestClose={onClose} statusBarTranslucent>
    <View style={[st.overlay, centered && st.centeredOverlay]}>
      <Pressable style={st.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel={translate('إغلاق', 'Close')}/>
      <View accessibilityViewIsModal style={[st.sheet, centered ? st.centeredSheet : {paddingBottom: Math.max(18, insets.bottom)}]}>
        {title ? <View style={[st.sheetHead, {flexDirection: rtl ? 'row-reverse' : 'row'}]}>
          <Text accessibilityRole="header" style={[t(18, 700, c.text, {lineHeight: 26, textAlign: rtl ? 'right' : 'left'}), {flex: 1}]}>{title}</Text>
          <Button label="×" onPress={onClose} style={{width: 44, paddingHorizontal: 0, borderRadius: 8}} textStyle={t(12, 400, c.text, {textAlign: 'center'})}/>
        </View> : null}
        {children}
      </View>
    </View>
  </Modal>;
}

const ITEM = 44;
function Wheel({items, index, onIndex}) {
  const ref = React.useRef(null);
  React.useEffect(() => { ref.current?.scrollTo({y: index * ITEM, animated: false}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const settle = y => { const i = Math.max(0, Math.min(items.length - 1, Math.round(y / ITEM))); if (i !== index) onIndex(i); };
  return <ScrollView ref={ref} style={{height: 176, flex: 1}} contentContainerStyle={{paddingVertical: 66}} showsVerticalScrollIndicator={false}
    snapToInterval={ITEM} decelerationRate="fast" onMomentumScrollEnd={e => settle(e.nativeEvent.contentOffset.y)}
    onScrollEndDrag={e => settle(e.nativeEvent.contentOffset.y)}>
    {items.map((item, i) => <Pressable key={item} onPress={() => { onIndex(i); ref.current?.scrollTo({y: i * ITEM, animated: true}); }}
      style={{height: ITEM, justifyContent: 'center'}}>
      <Text style={{fontFamily: face(i === index ? 700 : 400), fontSize: 23, lineHeight: 30, textAlign: 'center', color: i === index ? c.text : c.muted}}>{item}</Text>
    </Pressable>)}
  </ScrollView>;
}

const hours = Array.from({length: 12}, (_, i) => String(i + 1));
const minutes = Array.from({length: 60}, (_, i) => String(i).padStart(2, '0'));
// Tap-to-pick time: hour, minute and AM/PM wheels, then اختيار الوقت. Returns HH:MM (24 h).
export function TimeField({value, onChange, label}) {
  if (Platform.OS === 'ios') {
    const time = new Date();
    if (/^\d{2}:\d{2}$/.test(value ?? '')) {
      const [hours, minutes] = value.split(':').map(Number);
      time.setHours(hours, minutes);
    }
    return <CompactPicker mode="time" value={time} label={label} empty={!value}
      onSelect={selected => onChange([selected.getHours(), selected.getMinutes()].map(padPickerValue).join(':'))}/>;
  }
  return <WheelTimeField {...{value, onChange, label}}/>;
}

function WheelTimeField({value, onChange, label}) {
  const {label: translate} = useLanguage();
  const [open, setOpen] = React.useState(false);
  const parse = v => { const [h, m] = /^\d{2}:\d{2}$/.test(v ?? '') ? v.split(':').map(Number) : [0, 0]; return {h: (h % 12 || 12) - 1, m, pm: h >= 12 ? 1 : 0}; };
  const [pick, setPick] = React.useState(parse(value));
  const choose = () => { const h24 = (pick.h + 1) % 12 + (pick.pm ? 12 : 0); onChange(String(h24).padStart(2, '0') + ':' + minutes[pick.m]); setOpen(false); };
  return <>
    <Button label={value || label} onPress={() => { setPick(parse(value)); setOpen(true); }} style={{borderRadius: 8}}/>
    <BottomSheet visible={open} onClose={() => setOpen(false)} title={label}>
      <View style={st.wheels}>
        <View style={st.band}/>
        <Wheel items={hours} index={pick.h} onIndex={h => setPick(p => ({...p, h}))}/>
        <Wheel items={minutes} index={pick.m} onIndex={m => setPick(p => ({...p, m}))}/>
        <Wheel items={['AM', 'PM']} index={pick.pm} onIndex={pm => setPick(p => ({...p, pm}))}/>
      </View>
      <Button tone="teal" label={translate("اختيار الوقت", "Choose time", "选择时间")} onPress={choose}/>
    </BottomSheet>
  </>;
}

const st = StyleSheet.create({
  compactField: {minHeight: 44, justifyContent: 'center', paddingVertical: 4},
  box: {borderWidth: 1, borderColor: c.line, borderRadius: 8, backgroundColor: c.panel, paddingHorizontal: 10},
  invalid: {borderColor: '#ff8b81'},
  calendar: {position: 'absolute', right: 12, top: 0, bottom: 0, justifyContent: 'center'},
  option: {minHeight: 48, paddingHorizontal: 18, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: c.line},
  check: {width: 19, height: 19, borderRadius: 3, borderWidth: 1, borderColor: '#8a8f93', backgroundColor: '#3b3b3b', alignItems: 'center', justifyContent: 'center'},
  checked: {backgroundColor: '#a8c7fa', borderColor: '#a8c7fa'},
  overlay: {flex: 1, justifyContent: 'flex-end'},
  centeredOverlay: {justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12},
  centeredSheet: {width: '100%', maxWidth: 380, borderRadius: 20, paddingBottom: 18},
  backdrop: {...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(8,18,22,0.72)'},
  sheet: {backgroundColor: c.panel, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 18, paddingTop: 18, gap: 0},
  sheetHead: {flexDirection: 'row-reverse', alignItems: 'center', gap: 12, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: c.line, marginBottom: 4},
  wheels: {flexDirection: 'row', marginVertical: 12},
  band: {position: 'absolute', left: 0, right: 0, top: 66, height: 44, borderRadius: 22, backgroundColor: c.inset},
});
