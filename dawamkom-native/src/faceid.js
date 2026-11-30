import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

// الدخول ببصمة الوجه: an on/off choice kept on the phone, used before the saved password signs in.
const KEY = 'dawamkom-face-id';

export async function faceIdAvailable() {
  try { return await LocalAuthentication.hasHardwareAsync() && await LocalAuthentication.isEnrolledAsync(); } catch { return false; }
}
export async function faceIdEnabled() {
  try { return await SecureStore.getItemAsync(KEY) === '1' && await faceIdAvailable(); } catch { return false; }
}
export async function setFaceId(on) {
  try { await SecureStore.setItemAsync(KEY, on ? '1' : '0'); } catch {}
}
export async function faceIdAsked() {
  try { return await SecureStore.getItemAsync(KEY) !== null; } catch { return true; }
}
export async function confirmFace(promptMessage = 'الدخول إلى دوامكم') {
  try {
    const result = await LocalAuthentication.authenticateAsync({promptMessage, cancelLabel: 'إلغاء', fallbackLabel: 'استخدم رمز الجهاز', disableDeviceFallback: false});
    return result.success;
  } catch { return false; }
}
