let outgoing;
function androidShareCache() {
  if (outgoing) return outgoing;
  const {createAndroidShareCache} = require('./android-share-cache.mjs');
  const {Directory, File, Paths} = require('expo-file-system');
  const {randomUUID} = require('expo-crypto');
  outgoing = createAndroidShareCache({Directory, File, Paths, randomUUID});
  return outgoing;
}

export function startAndroidShareCleanup() {
  const {AppState, Platform} = require('react-native');
  if (Platform.OS !== 'android') return;
  const {prune} = androidShareCache();
  prune();
  const listener = AppState.addEventListener('change', state => { if (state === 'active') prune(); });
  const timer = setInterval(prune, 5 * 60 * 1000);
  return () => { listener.remove(); clearInterval(timer); };
}

async function openFileSheet(urls, type) {
  // Load on demand so opening the app never depends on presenting a share sheet.
  const Share = require('react-native-share').default;
  const result = await Share.open({urls, ...(type ? {type} : {}), failOnCancel: false});
  return result.success === true && !result.dismissedAction;
}

export async function shareDocumentFiles(downloadInto, canShare) {
  if (require('react-native').Platform.OS === 'android') {
    // Download directly into the retained batch using the wallet's original
    // filenames. The same expiry covers an interrupted download or chooser.
    return androidShareCache().share(downloadInto, canShare, openFileSheet);
  }
  const {Directory, Paths} = require('expo-file-system');
  const {randomUUID} = require('expo-crypto');
  const folder = new Directory(Paths.cache, 'dawamkom-share-' + randomUUID());
  folder.create();
  try {
    const urls = await downloadInto(folder);
    return canShare() && await openFileSheet(urls);
  } finally {
    if (folder.exists) folder.delete();
  }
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
    const urls = captures.map(fileUri);
    const present = files => openFileSheet(files, 'image/png');
    if (require('react-native').Platform.OS === 'android') {
      return await androidShareCache().shareAttendance(urls, () => !signal.aborted, present);
    }
    return await present(urls);
  } finally {
    for (const uri of captures) releaseAttendancePng(uri);
  }
}
