import React from 'react';
import {AccessibilityInfo, Animated, Easing} from 'react-native';
import {PreferenceSwitch} from './AppearanceSwitch';
import {languageNames, useLanguage} from './language';

export default function LanguageSwitch({title, disabled = false, onBegin, onError}) {
  const {language, label, change} = useLanguage();
  const [position] = React.useState(() => new Animated.Value(language === 'ar' ? 1 : 0));
  const [opacity] = React.useState(() => new Animated.Value(1));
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

  return <PreferenceSwitch title={title} icon="globe" position={position} opacity={opacity} disabled={disabled}
    accessibilityLabel={label('اللغة الحالية العربية، التبديل إلى الإنجليزية', 'Current language English, switch to Arabic')}
    options={[{label: languageNames.en, direction: 'ltr'}, {label: languageNames.ar, direction: 'rtl'}]} onPress={toggle}/>;
}
