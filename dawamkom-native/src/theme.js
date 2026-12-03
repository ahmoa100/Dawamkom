import React, {useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react';
import {Appearance, Platform, StyleSheet, useColorScheme} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useLanguage} from './language';

// Values measured from the live staff app (www.dawamkom.net/company/…/employee) at 375 px width.
const darkColors = {
  page: '#101c21',          // body background
  pageTop: '#142b30',       // body gradient start (fades to page over 340 px)
  statusBar: '#111d22',     // matches the old WebView wrapper
  header: 'rgba(23,53,60,0.75)',
  nav: 'rgba(20,40,46,0.75)',
  panel: '#192b32',         // rgb(25,43,50)
  line: '#39545c',          // rgb(57,84,92)
  inset: '#122329',         // rgb(18,35,41) icon boxes
  text: '#e8f4f4',
  muted: '#acc4c8',
  mint: '#73c9a6',
  accent: '#78dfb4',        // second stroke colour in icons
  soft: '#cfe7df',          // labels inside the attendance card
  white: '#ffffff',
  teal: '#206876',          // primary button
  danger: '#b42b3a',
  quickBorder: '#4f8178',
  onAccent: '#092b26',
  subtle: '#122329',
  topbar: '#1a3238',
  bottomBar: '#15262c',
  navInactive: '#e8f4f4',
  glow: '#13282d',
};
const darkBadges = {
  Approved: ['#245341', '#d7fae7'],
  Pending: ['#544422', '#ffe7a7'],
  Expired: ['#544422', '#ffe7a7'],
  Declined: ['#562e33', '#ffd6d6'],
  Cancelled: ['#34434e', '#e3edf2'],
  green: ['#204b3d', '#b6f1d1'],
  amber: ['#51401f', '#ffe0a1'],
  red: ['#553136', '#ffd2cf'],
  neutral: ['#122329', '#acc4c8'],
};
const lightColors = {
  page: '#F5F7F3', pageTop: '#F5F7F3', statusBar: '#FFFFFF', header: '#FFFFFF', nav: '#FFFFFF',
  panel: '#FFFFFF', line: '#D5E1D9', inset: '#ECF4EE', text: '#172F32', muted: '#506661',
  mint: '#116655', accent: '#26795F', soft: '#3C5952', white: '#FFFFFF', teal: '#116655',
  danger: '#B42B3A', quickBorder: '#D5E1D9', onAccent: '#FFFFFF', subtle: '#DEF1E6',
  topbar: '#FFFFFF', bottomBar: '#FFFFFF', navInactive: '#506661', glow: '#F5F7F3',
};
const lightBadges = {
  Approved: ['#DCEFE4', '#15593F'], Pending: ['#F7EBC9', '#6D4D16'], Expired: ['#F7EBC9', '#6D4D16'],
  Declined: ['#F8E1DF', '#8A312E'], Cancelled: ['#EAEEEC', '#465C55'],
  green: ['#DCEFE4', '#15593F'], amber: ['#F7EBC9', '#6D4D16'], red: ['#F8E1DF', '#8A312E'],
  neutral: ['#ECF4EE', '#506661'],
};
const palettes = {dark: {c: darkColors, badge: darkBadges}, light: {c: lightColors, badge: lightBadges}};
const preferenceKey = 'dawamkom-native-appearance';
const Theme = React.createContext({...palettes.dark, mode: 'dark', setMode: async () => {}});
export const useTheme = () => useContext(Theme);

export function ThemeProvider({children}) {
  const system = useColorScheme();
  const [preference, setPreference] = useState(null);
  const [ready, setReady] = useState(false);
  const persisted = useRef(null);
  const latest = useRef(0);
  const writes = useRef(Promise.resolve());
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(preferenceKey).then(value => {
      if (active && (value === 'dark' || value === 'light')) {
        persisted.current = value;
        setPreference(value);
      }
    }).catch(() => {}).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (ready && Platform.OS !== 'web') Appearance.setColorScheme(preference ?? 'auto');
  }, [preference, ready]);
  const setMode = useCallback(next => {
    if (next !== 'dark' && next !== 'light') return Promise.reject(new Error('Unknown appearance'));
    const change = ++latest.current;
    setPreference(next);
    const write = writes.current.then(async () => {
      await AsyncStorage.setItem(preferenceKey, next);
      persisted.current = next;
    });
    writes.current = write.catch(() => {
      if (latest.current === change) setPreference(persisted.current);
    });
    return write;
  }, []);
  const mode = preference ?? (system === 'light' ? 'light' : 'dark');
  const value = useMemo(() => ({...palettes[mode], mode, setMode}), [mode, setMode]);
  return <Theme.Provider value={value}>{ready ? children : null}</Theme.Provider>;
}

export function createThemedStyles(build) {
  const styles = Object.fromEntries(Object.entries(palettes).map(([mode, {c, badge}]) =>
    [mode, StyleSheet.create(build(c, mode, badge))]));
  return function useThemedStyles() { return styles[useTheme().mode]; };
}
const families = {400: 'Tajawal_400Regular', 500: 'Tajawal_500Medium', 700: 'Tajawal_700Bold', 800: 'Tajawal_800ExtraBold'};
// Browser weight matching against the four Tajawal files the site ships (400, 500, 700, 800).
export function face(weight = 400) {
  const w = weight <= 450 ? 400 : weight <= 550 ? 500 : weight <= 700 ? 700 : 800;
  return families[w];
}
// Tajawal's normal line height in the browser is 1.5 × the font size.
export function t(size, weight = 400, color = darkColors.text, extra) {
  return {fontFamily: face(weight), fontSize: size, lineHeight: Math.round(size * 1.5 * 10) / 10, color,
    textAlign: 'right', writingDirection: 'rtl', ...extra};
}
export function useLayout() {
  const {rtl} = useLanguage();
  const {c} = useTheme();
  const text = {textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr'};
  return {
    text,
    row: {direction: 'ltr', flexDirection: rtl ? 'row-reverse' : 'row'},
    type: (size, weight, color = c.text, extra) => t(size, weight, color, {...text, ...extra}),
  };
}

export const fontFiles = {
  Tajawal_400Regular: require('../assets/fonts/Tajawal_400Regular.ttf'),
  Tajawal_500Medium: require('../assets/fonts/Tajawal_500Medium.ttf'),
  Tajawal_700Bold: require('../assets/fonts/Tajawal_700Bold.ttf'),
  Tajawal_800ExtraBold: require('../assets/fonts/Tajawal_800ExtraBold.ttf'),
  Inter_700Bold: require('../assets/fonts/Inter_700Bold.ttf'),
};
