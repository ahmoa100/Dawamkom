async function openFileSheet(urls, type) {
  // Load on demand so opening the app never depends on presenting a share sheet.
  const Share = require('react-native-share').default;
  const result = await Share.open({urls, ...(type ? {type} : {}), failOnCancel: false});
  return result.success === true && !result.dismissedAction;
}

export function shareDocumentFiles(fileUris) {
  return openFileSheet(fileUris);
}

const fileUri = uri => uri.startsWith('/') ? 'file://' + uri : uri;
export const releaseAttendancePng = uri => require('react-native-view-shot').releaseCapture(uri);

export async function captureAttendancePng(view, width, textColors, signal) {
  const {captureRef} = require('react-native-view-shot');
  const {File} = require('expo-file-system');
  const {hasAttendanceText} = require('./card-image.mjs');
  const {Platform} = require('react-native');
  // Prefer the fully painted native hierarchy. A large card can require the
  // layer renderer on iOS; both paths must produce text in the exported file.
  for (let attempt = 0; attempt < 2; attempt++) {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (signal.aborted) throw Error('Attendance capture cancelled');
    let uri;
    try {
      uri = await captureRef(view, {format: 'png', result: 'tmpfile', useRenderInContext: Platform.OS === 'ios' && attempt === 1});
      if (hasAttendanceText(await new File(fileUri(uri)).bytes(), width, textColors)) return uri;
      throw Error('Attendance card image is empty');
    } catch (error) {
      if (uri) releaseAttendancePng(uri);
      if (attempt === 1) throw error;
    }
  }
}

export async function shareAttendanceCards(cards, capture, signal) {
  const captures = [];
  try {
    for (const card of cards) captures.push(await capture(card));
    if (signal.aborted || !captures.length) return false;
    return await openFileSheet(captures.map(fileUri), 'image/png');
  } finally {
    for (const uri of captures) releaseAttendancePng(uri);
  }
}
