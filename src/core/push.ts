/**
 * Push notifications on iPhone (app closed or phone locked): ON. Sent by the Supabase function "send-push" directly to
 * Apple (APNs) — not through Expo's push service. Android push is prepared but OFF until Google Play.
 * - The permission is asked with a short friendly page after the first post or the first message ("Get told when
 *   someone messages you."); existing users see that page once in Chats. The app works fully without it.
 * - This phone's APNs token (getDevicePushTokenAsync) is saved in the private push_tokens table (only its owner can read
 *   or remove it); removed at log out, with the account, and when Apple says it is no longer valid.
 * - Tapping a notification opens the right chat, post or window, also when the app was closed; never twice.
 * - The red number on the app icon = unread alerts; it is cleared when they are read.
 * - While the app is open, the app's own banner is shown instead (none for the chat that is already open).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Linking, Platform } from 'react-native';
import { ANDROID_PUSH_ENABLED, PUSH_ENABLED } from '../config/server';
import { isServer } from '../data/mode';
import { sb } from '../data/server/client';
import type { Lang } from '../data/types';

const ASKED = 'village-push-asked';
const HANDLED = 'village-push-handled';
let myToken: string | null = null;

export const pushOn = () => PUSH_ENABLED && isServer() && (Platform.OS === 'ios' || (Platform.OS === 'android' && ANDROID_PUSH_ENABLED));

/** Has the friendly page been shown on this phone? */
export async function pushAsked(): Promise<boolean> {
  try { return !!(await AsyncStorage.getItem(ASKED)); } catch { return true; }
}
async function markAsked() { try { await AsyncStorage.setItem(ASKED, '1'); } catch { /* optional */ } }

/** After the first post or first message (and once in Chats for existing users): open the friendly page if still needed. */
export async function maybeAskPush(open: () => void) {
  if (!pushOn() || (await pushAsked())) return;
  try {
    const N = await import('expo-notifications');
    const p = await N.getPermissionsAsync();
    if (p.granted || p.canAskAgain === false) { await markAsked(); return; }
  } catch {
    return;
  }
  await markAsked();
  open();
}

/** "Allow notifications" on the friendly page. */
export async function askPushPermission(lang: Lang): Promise<boolean> {
  await markAsked();
  if (!pushOn()) return false;
  try {
    const N = await import('expo-notifications');
    const r = await N.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: true } });
    if (!r.granted) return false;
    await registerPush(lang);
    return true;
  } catch {
    return false;
  }
}

/** On or Off (for Settings > Notifications). */
export async function pushPermission(): Promise<'on' | 'off' | 'unknown'> {
  if (!pushOn()) return 'off';
  try {
    const N = await import('expo-notifications');
    const p = await N.getPermissionsAsync();
    return p.granted ? 'on' : 'off';
  } catch {
    return 'unknown';
  }
}
export const openPhoneSettings = () => Linking.openSettings().catch(() => {});

/** Save this phone's APNs token (only when the permission was given; never asks by itself). */
export async function registerPush(lang: Lang) {
  if (!pushOn()) return;
  try {
    const N = await import('expo-notifications');
    const perm = await N.getPermissionsAsync();
    if (!perm.granted) return;
    const t = await N.getDevicePushTokenAsync();
    const token = typeof t.data === 'string' ? t.data : '';
    if (!token) return;
    myToken = token;
    await sb().rpc('register_device_token', { p_token: token, p_platform: Platform.OS, p_lang: lang, p_kind: Platform.OS === 'ios' ? 'apns' : 'fcm' });
  } catch {
    // no token (simulator, or push not allowed for this build): alerts inside the app still work
  }
}

/** Log out: this phone stops getting notifications for the account. */
export async function unregisterPush() {
  const t = myToken;
  myToken = null;
  try {
    const N = await import('expo-notifications');
    N.setBadgeCountAsync(0).catch(() => {});
  } catch { /* web */ }
  if (!t) return;
  try { await sb().from('push_tokens').delete().eq('token', t); } catch { /* removed with the account anyway */ }
}

/** The red number on the app icon. */
export async function setAppBadge(n: number) {
  if (Platform.OS === 'web') return;
  try {
    const N = await import('expo-notifications');
    await N.setBadgeCountAsync(Math.max(0, n));
  } catch { /* optional */ }
}

/** Tapping a notification opens the right page (also when the app was closed). Never twice for the same alert. */
export function onPushTap(open: (link: { screen: string; params?: Record<string, string> }, nid?: string) => void): () => void {
  if (Platform.OS === 'web') return () => {};
  let sub: { remove: () => void } | null = null;
  const handle = async (r: any) => {
    const data = r?.notification?.request?.content?.data as any;
    const key = String(data?.nid ?? r?.notification?.request?.identifier ?? '');
    if (!data?.link?.screen) return;
    try {
      const last = JSON.parse((await AsyncStorage.getItem(HANDLED)) || '[]') as string[];
      if (key && last.includes(key)) return;
      await AsyncStorage.setItem(HANDLED, JSON.stringify([key, ...last].slice(0, 50)));
    } catch { /* still open it */ }
    open(data.link, data?.nid);
  };
  import('expo-notifications').then((N) => {
    // While the app is open the app's own banner is used (no second banner from the phone).
    N.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: true }) });
    N.getLastNotificationResponseAsync().then((r) => r && handle(r)).catch(() => {});
    sub = N.addNotificationResponseReceivedListener(handle);
  }, () => {});
  return () => sub?.remove();
}
