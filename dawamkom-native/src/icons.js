import React from 'react';
import Svg, {Circle, Ellipse, Path, Rect} from 'react-native-svg';
import {useTheme} from './theme';

// SVG artwork copied from the website so the phone draws the same lines.
const shapes = {
  home: [['p', 'M5 23 24 7l19 16M10 20v20h28V20'], ['a', 'M19 24h10v9H19z']],
  requests: [['p', 'M12 7h17l7 7v27H12zM29 7v8h7M18 23h12'], ['a', 'M18 30h9']],
  attendance: [['p', 'M7 16h32m-24-8v8m16-8v8M39 21v-9H7v28h17'], ['a', 'M34 23a10 10 0 1 0 0 20a10 10 0 1 0 0-20m0 4v6l4 2']],
  more: [['c', 11, 24, 2], ['c', 24, 24, 2], ['c', 37, 24, 2]],
  profile: [['c', 24, 15, 8], ['p', 'M8 41v-4a16 16 0 0 1 32 0v4z']],
  globe: [['c', 24, 24, 17], ['p', 'M7 24h34M24 7a25 25 0 0 0 0 34m0-34a25 25 0 0 1 0 34']],
  appearance: [['c', 24, 24, 17], ['half', 'M24 7a17 17 0 0 1 0 34z']],
  correction: [['p', 'M33 32a16.5 16.5 0 1 1 4-10M20 11v10l6 3'], ['a', 'm26 38 13-13 5 5-13 13-6 1z']],
  leave: [['r', 7, 13, 34, 26, 2], ['p', 'M19 13V7h10v6M13 39v4m22-4v4'], ['a', 'M15 18v16m18-16v16']],
  excuse: [['p', 'M33 35a17 17 0 1 1 3-20M21 14v9l5 3'], ['a', 'M31 28h13m-5-5 5 5-5 5']],
  key: [['c', 16, 16, 9], ['p', 'M22 22 40 40m-5-5-5 5m0-10-5 5']],
  check: [['p', 'M10 24l9 9 19-19']],
  copy: [['r', 16, 15, 24, 26, 3], ['p', 'M31 15V8H8v25h8']],
  wallet: [['p', 'M6 13h15l4 5h17v21H6z'], ['a', 'M15 26h18m-18 6h12']],
  filePreview: [['p', 'M4 24s8-12 20-12 20 12 20 12-8 12-20 12S4 24 4 24z'], ['c', 24, 24, 5]],
  fileShare: [['p', 'M24 31V6m-9 9 9-9 9 9M10 23v17h28V23']],
  link: [['p', 'M18 28l12-12m-9 1 8-8a7 7 0 0 1 10 10l-8 8m-4 4-8 8A7 7 0 0 1 9 29l8-8']],
  // Single-colour card icons (employee-experience.js cardIcons)
  cardRequest: [['p', 'M12 7h17l7 7v27H12zM29 7v8h7M18 23h12M18 30h9']],
  cardLeave: [['r', 7, 13, 34, 26, 2], ['p', 'M19 13V7h10v6M13 39v4m22-4v4M15 18v16m18-16v16']],
  cardCorrection: [['p', 'M33 32a16.5 16.5 0 1 1 4-10M20 11v10l6 3m0 14 13-13 5 5-13 13-6 1z']],
  cardExcuse: [['p', 'M33 35a17 17 0 1 1 3-20M21 14v9l5 3M31 28h13m-5-5 5 5-5 5']],
  cardFollowUp: [['p', 'M12 7h17l7 7v27H12zM29 7v8h7M18 23h12M18 30h9']],
};
export function Icon({name, size = 26, color, accent, width = 2.7, box = 48}) {
  const {c} = useTheme();
  return <Svg width={size} height={size} viewBox={`0 0 ${box} ${box}`} fill="none">
    {shapes[name].map(([kind, ...a], i) => {
      const stroke = kind === 'a' ? accent ?? c.accent : color ?? c.text;
      const common = {key: i, stroke, strokeWidth: width, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none'};
      if (kind === 'c') return <Circle {...common} cx={a[0]} cy={a[1]} r={a[2]}/>;
      if (kind === 'half') return <Path {...common} d={a[0]} fill={stroke}/>;
      if (kind === 'r') return <Rect {...common} x={a[0]} y={a[1]} width={a[2]} height={a[3]} rx={a[4]}/>;
      return <Path {...common} d={a[0]}/>;
    })}
  </Svg>;
}
export const requestIcon = type => type === 'Missed punch' ? 'cardCorrection' : type === 'Attendance excuse' ? 'cardExcuse' : /leave/i.test(type) ? 'cardLeave' : 'cardRequest';

// The bell is drawn with CSS borders on the site: a 14×15 cup with 2 px lines and a 4×3 clapper.
export function Bell({color: requestedColor}) {
  const {c} = useTheme();
  const color = requestedColor ?? c.text;
  return <Svg width={14} height={18} viewBox="0 0 14 18">
    <Path d="M1 12.4V7a6 6 0 0 1 12 0v5.4a1.6 1.6 0 0 1-1.6 1.6H2.6A1.6 1.6 0 0 1 1 12.4z" stroke={color} strokeWidth={2} fill="none"/>
    <Ellipse cx={7} cy={16.5} rx={2} ry={1.5} fill={color}/>
  </Svg>;
}
