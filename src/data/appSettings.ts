/**
 * Settings the app follows from the server, also before login (public_settings()): today, whether a phone number is
 * required. The phone is OPTIONAL now (setup.sql set phone_required to false once); if Admin changes it later the app
 * follows without a new build. Kept on the phone so it is known at once when the app opens.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

const KEY = 'village-public-settings';
let cur = { phoneRequired: false };
const subs = new Set<() => void>();
AsyncStorage.getItem(KEY).then((raw) => {
  if (!raw) return;
  try { cur = { ...cur, ...JSON.parse(raw) }; subs.forEach((f) => f()); } catch { /* keep */ }
}).catch(() => {});

export const phoneRequired = () => cur.phoneRequired;
export function setPublicSettings(p: { phoneRequired?: boolean }) {
  cur = { ...cur, ...p };
  subs.forEach((f) => f());
  AsyncStorage.setItem(KEY, JSON.stringify(cur)).catch(() => {});
}
export function usePhoneRequired(): boolean {
  return useSyncExternalStore((l) => { subs.add(l); return () => { subs.delete(l); }; }, () => cur.phoneRequired, () => cur.phoneRequired);
}
