import React from 'react';
import {ActivityIndicator, Pressable} from 'react-native';
import {Icon} from './icons';
import {createThemedStyles, useTheme} from './theme';

export default function ShareButton({onPress, busy, label, style}) {
  const {c, mode} = useTheme();
  const styles = useStyles();
  const ink = mode === 'light' ? c.onAccent : c.text;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={busy}
    accessibilityState={{disabled: !!busy, busy: !!busy}} onPress={onPress}
    style={({pressed}) => [styles.button, style, pressed && {opacity: 0.8}]}>
    {busy ? <ActivityIndicator size="small" color={ink}/> : <Icon name="fileShare" size={26} color={ink}/>}
  </Pressable>;
}

const useStyles = createThemedStyles((c, mode) => ({
  button: {width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
    backgroundColor: mode === 'light' ? c.mint : c.teal, borderColor: c.line, borderWidth: 1},
}));
