async function openFileSheet(urls, type) {
  // Load on demand so opening the app never depends on presenting a share sheet.
  const Share = require('react-native-share').default;
  const result = await Share.open({urls, ...(type ? {type} : {}), failOnCancel: false});
  return result.success === true && !result.dismissedAction;
}

export function shareDocumentFiles(fileUris) {
  return openFileSheet(fileUris);
}

export async function shareAttendanceCards(views) {
  const {captureRef, releaseCapture} = require('react-native-view-shot');
  const captures = [];
  try {
    // Capture one at a time to bound memory use on long, multi-shift cards.
    for (const view of views) {
      const uri = await captureRef(view, {format: 'png', result: 'tmpfile', useRenderInContext: true});
      captures.push(uri);
    }
    return await openFileSheet(captures.map(uri => uri.startsWith('/') ? 'file://' + uri : uri), 'image/png');
  } finally {
    for (const uri of captures) releaseCapture(uri);
  }
}
