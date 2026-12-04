import React from 'react';
import {Animated, Pressable, Text, useWindowDimensions, View} from 'react-native';
import {Icon} from './icons';
import {useLanguage} from './language';
import {createThemedStyles, useLayout, useTheme} from './theme';

export function PreferenceSwitch({title, icon, options, position, opacity = 1, disabled = false,
  accessibilityRole = 'button', accessibilityLabel, checked, onPress}) {
  const {c} = useTheme();
  const st = useStyles();
  const {type: t, row} = useLayout();
  const {width: viewport, fontScale} = useWindowDimensions();
  const reservedWidth = title ? 192 : 92;
  const width = Math.min(Math.ceil(72 * Math.max(1, fontScale)), Math.floor((viewport - reservedWidth) / 2));
  const visual = React.useMemo(() => ({
    translateX: position.interpolate({inputRange: [0, 1], outputRange: [0, width]}),
    left: position.interpolate({inputRange: [0, 1], outputRange: [c.onAccent, c.text]}),
    right: position.interpolate({inputRange: [0, 1], outputRange: [c.text, c.onAccent]}),
  }), [position, width, c]);
  return <Pressable accessibilityRole={accessibilityRole} accessibilityLabel={accessibilityLabel}
    aria-checked={checked} disabled={disabled} onPress={onPress}
    style={[title ? [st.row, row] : st.compact, disabled && st.disabled]}>
    <View style={title ? st.iconTile : undefined}><Icon name={icon} size={title ? 20 : 18} color={c.mint}/></View>
    {title ? <Text style={t(14, 700, c.text, {flex: 1, minWidth: 0, lineHeight: 21})}>{title}</Text> : null}
    <View pointerEvents="none" style={st.border}>
      <View style={st.track}>
        <Animated.View style={[st.thumb, {width, opacity, transform: [{translateX: visual.translateX}]}]}/>
        {options.map(({label, direction}, index) => <View key={index} style={[st.option, {width}]}>
          <Animated.Text style={t(14, 700, index === 0 ? visual.left : visual.right, {textAlign: 'center', writingDirection: direction})}>
            {label}
          </Animated.Text>
        </View>)}
      </View>
    </View>
  </Pressable>;
}

export default function AppearanceSwitch() {
  const {c, mode, setMode} = useTheme();
  const {label, rtl} = useLanguage();
  const {type: t} = useLayout();
  const [error, setError] = React.useState(false);
  const saving = React.useRef(false);
  const dark = mode === 'dark';
  const [position] = React.useState(() => new Animated.Value(dark ? 1 : 0));
  React.useLayoutEffect(() => { position.setValue(dark ? 1 : 0); }, [dark, position]);

  const toggle = async () => {
    if (saving.current) return;
    saving.current = true;
    setError(false);
    try { await setMode(dark ? 'light' : 'dark'); }
    catch { setError(true); }
    finally { saving.current = false; }
  };
  const direction = rtl ? 'rtl' : 'ltr';
  return <>
    <PreferenceSwitch title={label('المظهر', 'Appearance')} icon="appearance" position={position}
      accessibilityRole="switch" checked={dark}
      accessibilityLabel={label('المظهر الداكن', 'Dark appearance')}
      options={[{label: label('فاتح', 'Light'), direction}, {label: label('داكن', 'Dark'), direction}]} onPress={toggle}/>
    {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={t(13, 500, c.text, {paddingVertical: 6})}>
      {label('تعذّر حفظ المظهر. حاول مرة أخرى.', 'Could not save appearance. Try again.')}
    </Text> : null}
  </>;
}

const useStyles = createThemedStyles((c, mode) => ({
  row: {alignItems: 'center', minHeight: 56, paddingVertical: 8, gap: 12,
    borderBottomWidth: 1, borderBottomColor: c.line},
  compact: {direction: 'ltr', flexDirection: 'row-reverse', alignItems: 'center', gap: 8, minHeight: 44},
  disabled: {opacity: 0.55},
  iconTile: {width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center'},
  border: {padding: 2, borderWidth: 1, borderColor: c.line, borderRadius: 12, backgroundColor: mode === 'light' ? c.panel : c.inset},
  // Keep the animated thumb and its options in the same physical order.
  track: {direction: 'ltr', flexDirection: 'row'},
  option: {minHeight: 44, paddingHorizontal: 4, justifyContent: 'center'},
  thumb: {position: 'absolute', top: 0, bottom: 0, left: 0, borderRadius: 9, backgroundColor: c.mint},
}));

