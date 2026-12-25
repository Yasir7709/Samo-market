/**
 * Push notifications while the app is closed: PREPARED, OFF (PUSH_ENABLED = false in src/config/server.ts,
 * and push_enabled = false in the server settings). While OFF this file does nothing at all: no permission
 * question, no token, nothing sent. Alerts inside the app work without it.
 *
 * When ON (see README "Push notifications"):
 * - the permission is asked only after the person's first message or first post, with the reason
 *   "Get told when someone messages you.";
 * - this phone's Expo push token is saved in the private push_tokens table (only its owner can read or remove it);
 * - the token is removed at log out (and deleted with the account);
 * - the server's send-push function sends the same alerts as inside the app, in the person's language,
 *   following Settings > Notifications, never with a phone number, an email or a sold price, never from a blocked person.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { PUSH_ENABLED } from '../config/server';
import { isServer } from '../data/mode';
import { sb } from '../data/server/client';
import type { Lang } from '../data/types';

const ASKED = 'village-push-asked';
let myToken: string | null = null;

export const pushOn = () => PUSH_ENABLED && isServer() && Platform.OS !== 'web';

type Confirm = (c: { title: string; text?: string; yes: string; no?: string }) => Promise<boolean>;
type Tr = { t: (k: any) => string; lang: Lang };

/** After the first message or the first post: ask once (only when push is ON). */
export async function maybeAskPush(confirm: Confirm, L: Tr) {
  if (!pushOn()) return;
  try {
    if (await AsyncStorage.getItem(ASKED)) return;
    await AsyncStorage.setItem(ASKED, '1');
    const yes = await confirm({ title: L.t('nAskTitle'), text: L.t('nAskReason'), yes: L.t('nAllow'), no: L.t('nNotNow') });
    if (yes) await registerPush(L.lang, true);
  } catch {
    // notifications are optional
  }
}

/** Save this phone's token (asks the phone for permission only when `ask` is true). */
export async function registerPush(lang: Lang, ask = false) {
  if (!pushOn()) return;
  try {
    const N = await import('expo-notifications');
    let perm = await N.getPermissionsAsync();
    if (!perm.granted && ask) perm = await N.requestPermissionsAsync();
    if (!perm.granted) return;
    const Constants = (await import('expo-constants')).default as any;
    const projectId = Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
    const t = await N.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    myToken = t.data;
    await sb().rpc('register_push_token', { p_token: t.data, p_platform: Platform.OS, p_lang: lang });
  } catch {
    // no token (for example without the paid Apple account): alerts inside the app still work
  }
}

/** Log out: this phone stops getting notifications for the account. */
export async function unregisterPush() {
  if (!myToken) return;
  const t = myToken;
  myToken = null;
  try { await sb().from('push_tokens').delete().eq('token', t); } catch { /* removed with the account anyway */ }
}

/** Tapping a phone notification opens the right page (only when push is ON). */
export function onPushTap(open: (link: { screen: string; params?: Record<string, string> }) => void): () => void {
  if (!pushOn()) return () => {};
  let sub: { remove: () => void } | null = null;
  import('expo-notifications').then((N) => {
    sub = N.addNotificationResponseReceivedListener((r) => {
      const link = (r?.notification?.request?.content?.data as any)?.link;
      if (link?.screen) open(link);
    });
  }, () => {});
  return () => sub?.remove();
}
