import React from 'react';
import {AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, useWindowDimensions, View} from 'react-native';
import {Icon} from './icons';
import {languageNames, useLanguage} from './language';
import {c, useLayout} from './theme';

export default function LanguageSwitch({title, disabled = false, onBegin, onError}) {
  const {language, label, change} = useLanguage();
  const {type: t} = useLayout();
  const {width: viewport, fontScale} = useWindowDimensions();
  const width = Math.min(Math.ceil(72 * Math.max(1, fontScale)), Math.floor((viewport - (title ? 124 : 92)) / 2));
  const [position] = React.useState(() => new Animated.Value(language === 'ar' ? 1 : 0));
  const [opacity] = React.useState(() => new Animated.Value(1));
  const visual = React.useMemo(() => ({
    translateX: position.interpolate({inputRange: [0, 1], outputRange: [0, width]}),
    en: position.interpolate({inputRange: [0, 1], outputRange: ['#092b26', c.text]}),
    ar: position.interpolate({inputRange: [0, 1], outputRange: [c.text, '#092b26']}),
  }), [position, width]);
  const busy = React.useRef(false);
  const mounted = React.useRef(false);
  const animation = React.useRef(null);
  React.useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; animation.current?.stop(); };
  }, []);

  const toggle = async () => {
    if (disabled || busy.current) return;
    busy.current = true;
    onBegin?.();
    const next = language === 'ar' ? 'en' : 'ar';
    const toValue = next === 'ar' ? 1 : 0;
    const reduced = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
    if (!mounted.current) return;
    const move = Animated.timing(position, {
      toValue, duration: reduced ? 0 : 520, easing: Easing.inOut(Easing.quad), useNativeDriver: true,
    });
    const transition = reduced ? [
      Animated.timing(opacity, {toValue: 0, duration: 100, useNativeDriver: true}),
      move,
      Animated.timing(opacity, {toValue: 1, duration: 100, useNativeDriver: true}),
    ] : [move];
    // Let the highlighted destination be visible before text and screen direction change.
    animation.current = Animated.sequence([...transition, Animated.delay(110)]);
    animation.current.start(async ({finished}) => {
      if (!mounted.current) return;
      if (!finished) {
        position.setValue(language === 'ar' ? 1 : 0);
        opacity.setValue(1);
        busy.current = false;
        return;
      }
      try { await change(next); }
      catch { if (mounted.current) onError?.(next === 'ar' ? 'تعذّر حفظ اللغة.' : 'Could not save the language.'); }
      finally { busy.current = false; }
    });
  };

  return <Pressable accessibilityRole="button" disabled={disabled} onPress={toggle}
    accessibilityLabel={label('اللغة الحالية العربية، التبديل إلى الإنجليزية', 'Current language English, switch to Arabic')}
    style={[title ? st.row : st.compact, disabled && {opacity: 0.55}]}>
    <View pointerEvents="none" style={st.border}>
      <View style={st.track}>
        <Animated.View style={[st.thumb, {width, opacity, transform: [{translateX: visual.translateX}]}]}/>
        {['en', 'ar'].map(value => <View key={value} style={[st.option, {width}]}>
          <Animated.Text style={t(14, 700, visual[value], {textAlign: 'center', writingDirection: value === 'ar' ? 'rtl' : 'ltr'})}>
            {languageNames[value]}
          </Animated.Text>
        </View>)}
      </View>
    </View>
    {title ? <Text style={t(14, 700, c.text, {flex: 1, lineHeight: 21})}>{title}</Text> : null}
    <View style={title ? st.iconTile : undefined}><Icon name="globe" size={title ? 20 : 18} color={c.mint}/></View>
  </Pressable>;
}

const st = StyleSheet.create({
  // These are physical positions: the selected pill must stay where it landed across an RTL/LTR switch.
  row: {direction: 'ltr', flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingVertical: 8, gap: 12,
    borderBottomWidth: 1, borderBottomColor: c.line},
  compact: {direction: 'ltr', flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44},
  iconTile: {width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center'},
  border: {padding: 2, borderWidth: 1, borderColor: c.line, borderRadius: 12, backgroundColor: c.inset},
  track: {direction: 'ltr', flexDirection: 'row'},
  option: {minHeight: 44, paddingHorizontal: 4, justifyContent: 'center'},
  thumb: {position: 'absolute', top: 0, bottom: 0, left: 0, borderRadius: 9, backgroundColor: c.mint},
});
