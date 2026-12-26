/**
 * Village Marketplace colours: a clean look with olive as the only accent, in Light and Dark.
 * Me > Settings > Appearance: Light, Dark or System (default). Saved on the phone; changes at once (no restart, typed
 * text stays) and System follows the phone while the app is open. Every page takes its colours from `C`.
 * Text contrast is at least 4.5:1 in both. Photos and the app icon do not change.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import * as RN from 'react-native';

const LIGHT = {
  dark: false,
  bg: '#FFFFFF', // page
  card: '#F4F5F1', // cards, search box, grey boxes
  field: '#F4F5F1', // text fields
  sheet: '#FFFFFF', // bottom windows
  sheetField: '#F4F5F1', // fields inside bottom windows
  ink: '#1F2319', // text
  sub: '#62665A', // second text
  border: '#E6E8E0', // lines
  primary: '#5C6B3C', // olive: prices, icons, links, selected items
  btn: '#5C6B3C', // main buttons (white text)
  red: '#5C6B3C', // (old name for the accent) = olive
  tab: '#ECEEE6', // chips, segments, small icon buttons
  selBg: '#EDF0E2', // soft olive
  notice: '#FBF3DA', // yellow notice
  noticeLine: '#E9D9A0',
  money: '#2E3524', // money summary card and banners (white text)
  onDarkSub: '#D5DACB', // second text on money / buttons
  onPrimary: '#FFFFFF', // text and icons on olive (buttons, selected chips and circles, my chat bubbles)
  onPrimarySub: '#D5DACB', // second text on olive (time in my chat bubbles)
  onDanger: '#FFFFFF', // text and icons on the brown error / delete colour
  avatarBg: '#1F2319', // the letter circle when there is no photo (white letter, 16:1)
  avatarFg: '#FFFFFF',
  disabledBg: '', // '' = disabled buttons stay as they were (faded) in Light
  disabledFg: '',
  brown: '#8A3F1F', // errors and delete
  errBg: '#F8E8E0',
  errLine: '#E7C6B6',
  white: '#FFFFFF',
  dim: '#C4C8BB',
  green: '#4E6B2E',
  greenBg: '#EDF0E2',
  placeholder: '#8A8E80',
  skeleton: '#EEF0E9',
  star: '#A9821F',
  overlay: 'rgba(20,22,16,0.45)',
  label: 'rgba(31,35,25,0.82)',
};
type Palette = { [K in keyof typeof LIGHT]: (typeof LIGHT)[K] extends boolean ? boolean : string };
const DARK: Palette = {
  dark: true,
  bg: '#121410',
  card: '#1C1F19',
  field: '#1C1F19',
  sheet: '#1C1F19',
  sheetField: '#262A22',
  ink: '#F1F3EC',
  sub: '#A9AE9F',
  border: '#2E3229',
  primary: '#A9BC7C', // prices, icons and links
  btn: '#66773F', // main buttons, white text
  red: '#A9BC7C',
  tab: '#262A22',
  selBg: '#2A3120',
  notice: '#3A3317', // dark yellow (light text on it)
  noticeLine: '#5A4E22',
  money: '#2A3120',
  onDarkSub: '#C9CFBC',
  // Dark mode: olive and the error colour are light here, so text and icons on them are very dark (8.6:1 and 8.9:1).
  onPrimary: '#141A0C',
  onPrimarySub: '#2E3A1C', // 5.9:1 on #A9BC7C
  onDanger: '#2B1006',
  // The letter circle: dark olive with a light letter (9.2:1), never near-white with a white letter.
  avatarBg: '#3A4429',
  avatarFg: '#F1F3EC',
  // Disabled buttons: grey with readable grey text (6.2:1), clearly not pressable.
  disabledBg: '#262A22',
  disabledFg: '#A9AE9F',
  brown: '#F2A48A', // errors, readable on dark
  errBg: '#3A2219',
  errLine: '#5C3526',
  white: '#FFFFFF',
  dim: '#4D5246',
  green: '#A9BC7C',
  greenBg: '#2A3120',
  placeholder: '#8D9284',
  skeleton: '#23271F',
  star: '#E0B84A',
  overlay: 'rgba(0,0,0,0.6)',
  label: 'rgba(0,0,0,0.72)',
};

/** The colours in use now (changed in place when the theme changes; every page reads them while drawing). */
export const C: Palette = { ...LIGHT };

export type ThemeMode = 'light' | 'dark' | 'system';
const KEY = 'village-theme';
let mode: ThemeMode = 'system';
let version = 0;
const subs = new Set<() => void>();
const Appearance: any = (RN as any).Appearance;
const resolved = (): 'light' | 'dark' => (mode === 'system' ? (Appearance?.getColorScheme?.() === 'dark' ? 'dark' : 'light') : mode);
function applyNow() {
  Object.assign(C, resolved() === 'dark' ? DARK : LIGHT);
  version++;
  subs.forEach((f) => f());
  // The area behind the pages (no white flash in dark).
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    require('expo-system-ui').setBackgroundColorAsync(C.bg).catch?.(() => {});
  } catch {
    // web / tests
  }
}
export const themeMode = () => mode;
export const isDark = () => C.dark;
export function setThemeMode(m: ThemeMode) {
  mode = m;
  AsyncStorage.setItem(KEY, m).catch(() => {});
  applyNow();
}
/** Web preview only: ?theme=dark / ?theme=light. */
function webForced(): ThemeMode | null {
  if (typeof window === 'undefined' || !(window as any).location) return null;
  const t = new URLSearchParams((window as any).location.search).get('theme');
  return t === 'dark' || t === 'light' ? t : null;
}
try {
  const forced = webForced();
  if (forced) { mode = forced; applyNow(); }
  else {
    applyNow();
    AsyncStorage.getItem(KEY).then((v) => { if (v === 'light' || v === 'dark' || v === 'system') { mode = v; applyNow(); } }).catch(() => {});
  }
  Appearance?.addChangeListener?.(() => { if (mode === 'system') applyNow(); });
} catch {
  // tests
}
/** Re-draw when the theme changes (used at the top of the app). */
export function useTheme(): number {
  return useSyncExternalStore((l) => { subs.add(l); return () => { subs.delete(l); }; }, () => version, () => version);
}

export const R = { card: 12, field: 10, btn: 10 };
export const BTN_H = 54;
export const PAD = 20;

export const F = {
  regular: 'Plex400',
  medium: 'Plex500',
  semibold: 'Plex600',
  bold: 'Plex700',
};
