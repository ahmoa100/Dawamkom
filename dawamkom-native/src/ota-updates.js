// Over-the-air updates from www.dawamkom.net (our own server, expo-updates protocol 1; no Expo services).
// The app checks a few seconds after it opens and each time it comes back to the front (at most once a minute),
// downloads a new update quietly, and applies it only when the app goes to the background, so nobody sees a reload.
// Without a network, or when the server has nothing new, nothing happens and the app opens from what it already has.
import {AppState, Platform} from 'react-native';
import * as Updates from 'expo-updates';

const FIRST_CHECK_MS = 4000;
const MIN_GAP_MS = 60000;

let started = false;

export function startOtaUpdates() {
  if (started || !['ios', 'android'].includes(Platform.OS) || !Updates.isEnabled) return () => {};
  started = true;
  let lastCheck = 0;
  let checking = false;
  let ready = false;

  const check = async () => {
    if (checking || ready || Date.now() - lastCheck < MIN_GAP_MS) return;
    checking = true;
    lastCheck = Date.now();
    try {
      const found = await Updates.checkForUpdateAsync();
      if (found.isAvailable) {
        const fetched = await Updates.fetchUpdateAsync();
        if (fetched.isNew) ready = true;
      }
    } catch {
      // No network, server down or a bad update: keep running the current version.
    } finally {
      checking = false;
    }
  };

  const timer = setTimeout(check, FIRST_CHECK_MS);
  const subscription = AppState.addEventListener('change', state => {
    if (state === 'active') check();
    else if (state === 'background' && ready) Updates.reloadAsync().catch(() => {});
  });
  return () => { clearTimeout(timer); subscription.remove(); started = false; };
}
