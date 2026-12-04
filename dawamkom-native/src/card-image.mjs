import {convertIndexedToRgb, decode} from 'fast-png';

// A rounded background alone is a valid PNG. Check for the card's text colours
// inside both the identity row and the final time row before handing it to iOS.
export function hasAttendanceText(bytes, layoutWidth, textColors) {
  if (!Number.isFinite(layoutWidth) || layoutWidth <= 0) return false;
  const png = decode(bytes);
  const indexed = png.channels === 1 && png.palette?.length;
  const data = indexed ? convertIndexedToRgb(png) : png.data;
  const channels = indexed ? png.palette[0].length : png.channels;
  if (channels !== 3 && channels !== 4) return false;
  const shift = !indexed && png.depth === 16 ? 8 : 0;
  const colors = textColors.map(color => [1, 3, 5].map(start => parseInt(color.slice(start, start + 2), 16)));
  const scale = png.width / layoutWidth;
  const inset = Math.ceil(8 * scale);
  const step = Math.max(1, Math.floor(scale));
  function rowContainsText(top, bottom) {
    let matches = 0;
    for (let y = top; y < bottom; y += step) {
      for (let x = inset; x < png.width - inset; x += step) {
        const offset = (y * png.width + x) * channels;
        if (channels === 4 && (data[offset + 3] >> shift) < 200) continue;
        if (colors.some(rgb => rgb.every((component, i) => Math.abs((data[offset + i] >> shift) - component) <= 26))) {
          if (++matches >= 6) return true;
        }
      }
    }
    return false;
  }
  const middle = Math.floor(png.height / 2);
  return rowContainsText(inset, Math.min(middle, Math.ceil(53 * scale))) &&
    rowContainsText(Math.max(middle, png.height - Math.ceil(44 * scale)), png.height - inset);
}
