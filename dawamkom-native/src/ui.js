import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import Svg, {Defs, LinearGradient, Rect, Stop} from 'react-native-svg';
import {badge as badgeColors, c, t} from './theme';

// CSS linear-gradient(angle, from, to) drawn behind children.
export function Gradient({from, to, angle = 180, radius = 0, style, children}) {
  const r = (angle - 90) * Math.PI / 180;
  const x = Math.cos(r) / 2, y = Math.sin(r) / 2;
  const id = React.useId().replace(/:/g, '');
  return <View style={[{borderRadius: radius, overflow: 'hidden'}, style]}>
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
      <Defs><LinearGradient id={id} x1={0.5 - x} y1={0.5 - y} x2={0.5 + x} y2={0.5 + y}>
        <Stop offset="0" stopColor={from}/><Stop offset="1" stopColor={to}/>
      </LinearGradient></Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`}/>
    </Svg>
    {children}
  </View>;
}

// small: .employee-card-top .badge (11 px, 7 px corners); pill: .badge.neutral in lists (11 px, round).
export function Badge({status, tone, label, small, pill}) {
  const [bg, fg] = badgeColors[status] ?? badgeColors[tone] ?? badgeColors.neutral;
  const shape = small ? {borderRadius: 7, paddingHorizontal: 8, paddingVertical: 4} : pill ? {borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5} : null;
  return <View style={[s.badge, shape, {backgroundColor: bg}]}>
    <Text style={t(small || pill ? 11 : 12, 650, fg, {lineHeight: small || pill ? 16.5 : 18, textAlign: 'center'})}>{label}</Text>
  </View>;
}

// .button.secondary.employee-icon-button (44×44)
export function IconButton({children, onPress, label, style}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={({pressed}) => [s.iconButton, pressed && {opacity: 0.8}, style]}>
    <View style={s.innerHighlight}/>{children}
  </Pressable>;
}

export function SectionHeading({title, size = 18, action, onAction, actionWidth}) {
  return <View style={s.heading}>
    <Text accessibilityRole="header" style={t(size, 700)}>{title}</Text>
    {action ? <Pressable accessibilityRole="button" onPress={onAction} style={[s.linkButton, actionWidth && {width: actionWidth}]}>
      <Text style={t(12, 400, c.mint, {textAlign: 'center'})}>{action}</Text>
    </Pressable> : null}
  </View>;
}

export const s = StyleSheet.create({
  badge: {borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2},
  iconButton: {width: 44, height: 44, borderRadius: 8, borderWidth: 1, borderColor: c.line, backgroundColor: c.panel,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden'},
  innerHighlight: {position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 7, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.14)'},
  heading: {flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', minHeight: 44},
  linkButton: {minHeight: 44, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center'},
});
