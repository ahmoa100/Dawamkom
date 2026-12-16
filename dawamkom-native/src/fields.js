import {useLanguage} from './language';
import React from 'react';
import {InputAccessoryView, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Svg, {Circle, Path, Rect} from 'react-native-svg';
import {Picker} from '@react-native-picker/picker';
import {MenuView} from '@react-native-menu/menu';
import DateTimePicker, {DateTimePickerAndroid} from '@react-native-community/datetimepicker';
import {createThemedStyles, face, useLayout, useTheme} from './theme';
import {Button} from './cards';
import {dateText} from './format';

// label > span + control, as the website's request form lays them out (7 px apart, 14 px semibold caption).
export function Field({label, children, hidden, style}) {
  const {type: t} = useLayout();
  if (hidden) return null;
  return <View style={[{gap: 7}, style]}>
    {label ? <Text style={t(14, 650, undefined, {lineHeight: 21})}>{label}</Text> : null}
    {children}
  </View>;
}

const Chevron = ({color}) => <Svg width={12} height={12} viewBox="0 0 12 12"><Path d="M2.5 4.5 6 8l3.5-3.5" stroke={color} strokeWidth={1.8} fill="none" strokeLinecap="round" strokeLinejoin="round"/></Svg>;
const CalendarIcon = ({color}) => <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
  <Rect x={4} y={5} width={16} height={16} rx={2} stroke={color} strokeWidth={1.6}/>
  <Path d="M8 3v4m8-4v4M4 11h16" stroke={color} strokeWidth={1.6}/>
</Svg>;

// <select>: a 46 px box; tapping it opens the phone's own picker, as the WebView did.
export function Select({value, options, onChange, placeholder, label, disabled, invalid}) {
  const {c, mode} = useTheme();
  const st = useStyles();
  const {label: translate, rtl} = useLanguage();
  const {type: t} = useLayout();
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState(value);
  const current = options.find(option => option.value === value);
  const all = placeholder != null ? [{value: '', label: placeholder}, ...options] : options;
  const box = (press) => <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={press}
    style={[st.box, {height: 46, direction: 'ltr', flexDirection: rtl ? 'row' : 'row-reverse', alignItems: 'center', gap: 4}, invalid && st.invalid, disabled && {opacity: 0.6}]}>
    <Chevron color={c.text}/>
    <Text numberOfLines={1} style={[t(16, 650), {flex: 1}]}>{current?.label ?? placeholder ?? ''}</Text>
  </Pressable>;
  // iPhone: the system pop-up menu, the same one Safari shows for a <select>.
  if (Platform.OS === 'ios') return <MenuView title={label} shouldOpenOnLongPress={false} isAnchoredToRight={rtl} themeVariant={mode}
    onPressAction={({nativeEvent}) => { const next = all[Number(nativeEvent.event)]; if (next && next.value !== value) onChange(next.value); }}
    actions={all.map((option, i) => ({id: String(i), title: option.label, state: option.value === value ? 'on' : 'off',
      attributes: option.disabled ? {disabled: true} : undefined}))}>
    {box(undefined)}
  </MenuView>;
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
      onPress={() => { setDraft(value || all.find(o => !o.disabled)?.value || ''); setOpen(true); }}
      style={[st.box, {height: 46, direction: 'ltr', flexDirection: rtl ? 'row' : 'row-reverse', alignItems: 'center', gap: 4}, invalid && st.invalid, disabled && {opacity: 0.6}]}>
      <Chevron color={c.text}/>
      <Text numberOfLines={1} style={[t(16, 650), {flex: 1}]}>{current?.label ?? placeholder ?? ''}</Text>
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

const padPickerValue = value => String(value).padStart(2, '0');
const localPickerDate = day => {
  if (!day) return new Date();
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
};
const pickerDay = date => [date.getFullYear(), padPickerValue(date.getMonth() + 1), padPickerValue(date.getDate())].join('-');

const ClockIcon = ({color}) => <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
  <Circle cx={12} cy={12} r={8} stroke={color} strokeWidth={1.8}/>
  <Path d="M12 8v4l3 2" stroke={color} strokeWidth={1.8} strokeLinecap="round"/>
</Svg>;

function PickerButton({label, value, icon, onPress, disabled, invalid}) {
  const st = useStyles();
  const {rtl} = useLanguage();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityValue={{text: value || '—'}} disabled={disabled} onPress={onPress}
    style={[st.box, st.pickerButton, invalid && st.invalid, disabled && {opacity: 0.6}]}>
    <Text style={st.pickerValue}>{value || '—'}</Text>
    <View pointerEvents="none" style={[st.pickerIcon, rtl ? {right: 12} : {left: 12}]}>{icon}</View>
  </Pressable>;
}

export function DateField({value, onChange, min, max, label, disabled, invalid}) {
  const {c, mode} = useTheme();
  const {label: translate, language} = useLanguage();
  const [draft, setDraft] = React.useState(null);
  const initial = localPickerDate(value);
  const limits = {minimumDate: min ? localPickerDate(min) : undefined, maximumDate: max ? localPickerDate(max) : undefined};
  const press = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({value: initial, mode: 'date', ...limits, onChange: (event, date) => event.type === 'set' && date && onChange(pickerDay(date))});
    } else {
      const {minimumDate, maximumDate} = limits;
      setDraft(minimumDate && initial < minimumDate ? minimumDate : maximumDate && initial > maximumDate ? maximumDate : initial);
    }
  };
  return <>
    <PickerButton label={label} value={dateText(value)} disabled={disabled} invalid={invalid} onPress={press} icon={<CalendarIcon color={c.text}/>}/>
    {Platform.OS === 'ios' && draft && <BottomSheet visible onClose={() => setDraft(null)} title={label || translate('التاريخ', 'Date')} centered>
      <DateTimePicker value={draft} mode="date" display="spinner" locale={language === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB'} themeVariant={mode} {...limits}
        onValueChange={(_, selected) => setDraft(selected)}/>
      <Button tone="teal" label={translate('تم', 'Done')} onPress={() => { onChange(pickerDay(draft)); setDraft(null); }}/>
    </BottomSheet>}
  </>;
}

// iPhone: a bar above the keyboard with «تم» that closes it. Multi-line and number keyboards have no key that does.
export function KeyboardDoneBar({id}) {
  const {c} = useTheme();
  const st = useStyles();
  const {type: t} = useLayout();
  const {label: translate} = useLanguage();
  if (Platform.OS !== 'ios') return null;
  return <InputAccessoryView nativeID={id}>
    <View style={st.doneBar}>
      <Pressable accessibilityRole="button" onPress={Keyboard.dismiss} hitSlop={10}>
        <Text style={t(16, 800, c.mint)}>{translate('تم', 'Done', '完成')}</Text>
      </Pressable>
    </View>
  </InputAccessoryView>;
}
const doneId = name => 'keyboard-done-' + name;

export function TextArea({value, onChangeText, placeholder, invalid}) {
  const {c, mode} = useTheme();
  const st = useStyles();
  const {text} = useLayout();
  const id = doneId('text-' + React.useId());
  return <><TextInput inputAccessoryViewID={Platform.OS === 'ios' ? id : undefined} multiline value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={mode === 'light' ? c.muted : '#a9c2c9'} keyboardAppearance={mode} maxLength={1000}
    style={[st.box, {height: 92, paddingVertical: 9, paddingHorizontal: 10, color: c.text, fontFamily: face(650), fontSize: 16,
      textAlignVertical: 'top'}, text, invalid && st.invalid]}/><KeyboardDoneBar id={id}/></>;
}

export function NumberInput({value, onChangeText, invalid}) {
  const {c, mode} = useTheme();
  const st = useStyles();
  const {text} = useLayout();
  const id = doneId('number-' + React.useId());
  return <><TextInput inputAccessoryViewID={Platform.OS === 'ios' ? id : undefined} value={value} onChangeText={onChangeText} keyboardType="decimal-pad" keyboardAppearance={mode}
    style={[st.box, {height: 44, paddingHorizontal: 10, color: c.text, fontFamily: face(650), fontSize: 16}, text, invalid && st.invalid]}/><KeyboardDoneBar id={id}/></>;
}

export function Checkbox({checked, onChange, label}) {
  const {c, mode} = useTheme();
  const st = useStyles();
  return <Pressable accessibilityRole="checkbox" accessibilityState={{checked}} onPress={() => onChange(!checked)} hitSlop={8}
    style={[st.check, checked && st.checked]}>
    {checked ? <Svg width={13} height={13} viewBox="0 0 13 13"><Path d="M2 6.8 5.2 10 11 3" stroke={mode === 'light' ? c.onAccent : '#0b2a4a'} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round"/></Svg> : null}
  </Pressable>;
}

export function BottomSheet({visible, onClose, title, children, centered = false, expanded = false}) {
  const {c} = useTheme();
  const st = useStyles();
  const {label: translate} = useLanguage();
  const {type: t, row} = useLayout();
  const insets = useSafeAreaInsets();
  return <Modal visible={visible} transparent animationType={centered ? 'fade' : 'slide'} onRequestClose={onClose} statusBarTranslucent>
    {/* The keyboard pushes the sheet up instead of covering it. A tap outside a field, on the sheet or the dim area, closes the keyboard first. */}
    <KeyboardAvoidingView style={[st.overlay, centered && st.centeredOverlay]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <Pressable style={st.backdrop} onPress={() => Keyboard.isVisible() ? Keyboard.dismiss() : onClose()} accessibilityRole="button" accessibilityLabel={translate('إغلاق', 'Close')}/>
      <Pressable accessible={false} onPress={Keyboard.dismiss} accessibilityViewIsModal style={[st.sheet, centered ? st.centeredSheet : {paddingBottom: Math.max(18, insets.bottom)},
        expanded && {flex: 1, marginTop: insets.top, marginBottom: insets.bottom, paddingBottom: 12, borderRadius: 16}]}>
        {title ? <View style={[st.sheetHead, row]}>
          <Text accessibilityRole="header" style={[t(18, 700, c.text, {lineHeight: 26}), {flex: 1}]}>{title}</Text>
          <Button label="×" onPress={() => { Keyboard.dismiss(); onClose(); }} style={{width: 44, paddingHorizontal: 0, borderRadius: 8}} textStyle={t(12, 400, c.text, {textAlign: 'center'})}/>
        </View> : null}
        {children}
      </Pressable>
    </KeyboardAvoidingView>
  </Modal>;
}

const ITEM = 44;
function Wheel({items, index, onIndex}) {
  const {c} = useTheme();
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
  if (Platform.OS === 'ios') return <NativeTimeField value={value} onChange={onChange} label={label}/>;
  return <WheelTimeField {...{value, onChange, label}}/>;
}

function NativeTimeField({value, onChange, label}) {
  const {c, mode} = useTheme();
  const {label: translate, language} = useLanguage();
  const [draft, setDraft] = React.useState(null);
  const open = () => {
    const current = new Date();
    if (/^\d{2}:\d{2}$/.test(value ?? '')) {
      const [hours, minutes] = value.split(':').map(Number);
      current.setHours(hours, minutes, 0, 0);
    }
    setDraft(current);
  };
  return <>
    <PickerButton label={label} value={value} icon={<ClockIcon color={c.text}/>} onPress={open}/>
    {draft && <BottomSheet visible onClose={() => setDraft(null)} title={label} centered>
      <DateTimePicker value={draft} mode="time" display="spinner" locale={language === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB'}
        themeVariant={mode} onValueChange={(_, selected) => setDraft(selected)}/>
      <Button tone="teal" label={translate('تم', 'Done')} onPress={() => {
        onChange([draft.getHours(), draft.getMinutes()].map(padPickerValue).join(':'));
        setDraft(null);
      }}/>
    </BottomSheet>}
  </>;
}

function WheelTimeField({value, onChange, label}) {
  const {c} = useTheme();
  const st = useStyles();
  const {label: translate} = useLanguage();
  const [open, setOpen] = React.useState(false);
  const parse = v => { const [h, m] = /^\d{2}:\d{2}$/.test(v ?? '') ? v.split(':').map(Number) : [0, 0]; return {h: (h % 12 || 12) - 1, m, pm: h >= 12 ? 1 : 0}; };
  const [pick, setPick] = React.useState(parse(value));
  const choose = () => { const h24 = (pick.h + 1) % 12 + (pick.pm ? 12 : 0); onChange(String(h24).padStart(2, '0') + ':' + minutes[pick.m]); setOpen(false); };
  return <>
    <PickerButton label={label} value={value} icon={<ClockIcon color={c.text}/>} onPress={() => { setPick(parse(value)); setOpen(true); }}/>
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

const useStyles = createThemedStyles((c, mode) => ({
  pickerButton: {direction: 'ltr', minHeight: 44, paddingHorizontal: 32, justifyContent: 'center'},
  pickerValue: {fontFamily: 'Inter_700Bold', fontSize: 16, lineHeight: 24, color: c.text, textAlign: 'center', writingDirection: 'ltr'},
  box: {borderWidth: 1, borderColor: c.line, borderRadius: 8, backgroundColor: c.panel, paddingHorizontal: 10},
  invalid: {borderColor: mode === 'light' ? c.danger : '#ff8b81'},
  pickerIcon: {position: 'absolute', top: 0, bottom: 0, justifyContent: 'center'},
  option: {minHeight: 48, paddingHorizontal: 18, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: c.line},
  check: {width: 19, height: 19, borderRadius: 3, borderWidth: 1, borderColor: mode === 'light' ? c.muted : '#8a8f93', backgroundColor: mode === 'light' ? c.panel : '#3b3b3b', alignItems: 'center', justifyContent: 'center'},
  checked: {backgroundColor: mode === 'light' ? c.mint : '#a8c7fa', borderColor: mode === 'light' ? c.mint : '#a8c7fa'},
  overlay: {flex: 1, justifyContent: 'flex-end'},
  doneBar: {alignItems: 'flex-end', paddingHorizontal: 16, paddingVertical: 10, backgroundColor: c.panel, borderTopWidth: 1, borderTopColor: c.line},
  centeredOverlay: {justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12},
  centeredSheet: {width: '100%', maxWidth: 380, borderRadius: 20, paddingBottom: 18},
  backdrop: {...StyleSheet.absoluteFill, backgroundColor: mode === 'light' ? 'rgba(23,47,50,0.36)' : 'rgba(8,18,22,0.72)'},
  sheet: {backgroundColor: c.panel, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 18, paddingTop: 18, gap: 0},
  sheetHead: {flexDirection: 'row-reverse', alignItems: 'center', gap: 12, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: c.line, marginBottom: 4},
  wheels: {flexDirection: 'row', marginVertical: 12},
  band: {position: 'absolute', left: 0, right: 0, top: 66, height: 44, borderRadius: 22, backgroundColor: c.inset},
}));
