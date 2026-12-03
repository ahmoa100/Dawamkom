import React from 'react';
import {ActivityIndicator, Pressable, StyleSheet} from 'react-native';
import {Icon} from './icons';
import {c} from './theme';

export default function ShareButton({onPress, busy, label, style}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={busy}
    accessibilityState={{disabled: !!busy, busy: !!busy}} onPress={onPress}
    style={({pressed}) => [styles.button, style, pressed && {opacity: 0.8}]}>
    {busy ? <ActivityIndicator size="small" color={c.text}/> : <Icon name="fileShare" size={26} color={c.text}/>}
  </Pressable>;
}

const styles = StyleSheet.create({
  button: {width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
    backgroundColor: c.teal, borderColor: c.line, borderWidth: 1},
});
