import React from 'react';
import {Pressable, Text, View} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import {createThemedStyles, useLayout, useTheme} from './theme';

// CSS linear-gradient(angle, from, to) drawn behind children (native gradient, so rgba stops keep their alpha on iOS).
export function Gradient({from, to, angle = 180, radius = 0, style, children}) {
  const a = angle * Math.PI / 180;
  const x = Math.sin(a) / 2, y = -Math.cos(a) / 2;
  return <LinearGradient colors={[from, to]} start={{x: 0.5 - x, y: 0.5 - y}} end={{x: 0.5 + x, y: 0.5 + y}}
    style={[{borderRadius: radius, overflow: 'hidden'}, style]}>{children}</LinearGradient>;
}

// small: .employee-card-top .badge (11 px, 7 px corners); pill: .badge.neutral in lists (11 px, round).
export function Badge({status, tone, label, small, pill}) {
  const {badge: badgeColors} = useTheme();
  const {type: t} = useLayout();
  const s = useStyles();
  const [bg, fg] = badgeColors[status] ?? badgeColors[tone] ?? badgeColors.neutral;
  const shape = small ? {borderRadius: 7, paddingHorizontal: 8, paddingVertical: 4} : pill ? {borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5} : null;
  return <View style={[s.badge, shape, {backgroundColor: bg}]}>
    <Text style={t(small || pill ? 11 : 12, 650, fg, {lineHeight: small || pill ? 16.5 : 18, textAlign: 'center'})}>{label}</Text>
  </View>;
}

// .button.secondary.employee-icon-button (44×44)
export function IconButton({children, onPress, label, style}) {
  const s = useStyles();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={({pressed}) => [s.iconButton, pressed && {opacity: 0.8}, style]}>
    <View style={s.innerHighlight}/>{children}
  </Pressable>;
}

export function SectionHeading({title, size = 18, action, onAction, actionWidth}) {
  const {c} = useTheme();
  const {type: t, row} = useLayout();
  const s = useStyles();
  return <View style={[s.heading, row]}>
    <Text accessibilityRole="header" style={t(size, 700)}>{title}</Text>
    {action ? <Pressable accessibilityRole="button" onPress={onAction} style={[s.linkButton, actionWidth && {width: actionWidth}]}>
      <Text style={t(12, 400, c.mint, {textAlign: 'center'})}>{action}</Text>
    </Pressable> : null}
  </View>;
}

const useStyles = createThemedStyles(c => ({
  badge: {borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2},
  iconButton: {width: 44, height: 44, borderRadius: 8, borderWidth: 1, borderColor: c.line, backgroundColor: c.panel,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden'},
  innerHighlight: {position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 7, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.14)'},
  heading: {flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', minHeight: 44},
  linkButton: {minHeight: 44, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center'},
}));
