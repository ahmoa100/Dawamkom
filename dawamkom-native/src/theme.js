import {useLanguage} from './language';

// Values measured from the live staff app (www.dawamkom.net/company/…/employee) at 375 px width.
export const c = {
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
};
export const badge = {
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
const families = {400: 'Tajawal_400Regular', 500: 'Tajawal_500Medium', 700: 'Tajawal_700Bold', 800: 'Tajawal_800ExtraBold'};
// Browser weight matching against the four Tajawal files the site ships (400, 500, 700, 800).
export function face(weight = 400) {
  const w = weight <= 450 ? 400 : weight <= 550 ? 500 : weight <= 700 ? 700 : 800;
  return families[w];
}
// Tajawal's normal line height in the browser is 1.5 × the font size.
export function t(size, weight = 400, color = c.text, extra) {
  return {fontFamily: face(weight), fontSize: size, lineHeight: Math.round(size * 1.5 * 10) / 10, color,
    textAlign: 'right', writingDirection: 'rtl', ...extra};
}
export function useLayout() {
  const {rtl} = useLanguage();
  const text = {textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr'};
  return {
    text,
    row: {direction: 'ltr', flexDirection: rtl ? 'row-reverse' : 'row'},
    type: (size, weight, color, extra) => t(size, weight, color, {...text, ...extra}),
  };
}

export const fontFiles = {
  Tajawal_400Regular: require('../assets/fonts/Tajawal_400Regular.ttf'),
  Tajawal_500Medium: require('../assets/fonts/Tajawal_500Medium.ttf'),
  Tajawal_700Bold: require('../assets/fonts/Tajawal_700Bold.ttf'),
  Tajawal_800ExtraBold: require('../assets/fonts/Tajawal_800ExtraBold.ttf'),
  Inter_700Bold: require('../assets/fonts/Inter_700Bold.ttf'),
};
