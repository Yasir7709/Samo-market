import React, { createContext, useContext } from 'react';
import { I18nManager } from 'react-native';
import type { AreaId, CardType, L10n, Lang, PayMethod, Role } from '../data/types';
import { money, pct, S, SKey, t as tt, tr as trr } from '../i18n';

export type Route = { key: string; name: string; params?: Record<string, any> };

export type Session = {
  userId: string | null;
  /** App mode: one account buys and sells (user); store owners switch to store mode; admin is demo-only. */
  role: Role;
  tablet?: boolean; // store tablet mode: stays signed in, opens on Orders, owner PIN for sensitive pages
  pinUntil?: number; // owner PIN unlocked until (ms)
  lang: Lang;
  area: AreaId;
  demo: boolean;
  sound: boolean;
  seen: string[]; // notice ids already shown
  pendingPhone?: string;
  storeId?: string; // which of my stores I am managing
  /** The Admin account that chose "Use the app as a normal user" on this phone (remembered; empty = Admin pages). */
  adminAsUser?: string;
};

export type ConfirmRequest = { title: string; text?: string; yes: string; no?: string; danger?: boolean };
export type PayRequest = { amount: number; method: PayMethod; label: string };
export type ToastOpts = { link?: { screen: string; params?: Record<string, string> }; action?: { label: string; onPress: () => void }; ms?: number };

export type AppCtx = {
  instanceId: string;
  session: Session;
  setSession: (p: Partial<Session>) => void;
  stack: Route[];
  push: (name: string, params?: Record<string, any>) => void;
  replace: (name: string, params?: Record<string, any>) => void;
  pop: () => void;
  resetTo: (tab?: string, then?: { name: string; params?: Record<string, any> }) => void;
  tab: string;
  setTab: (t: string) => void;
  toast: (text: string, opts?: ToastOpts) => void;
  /** TEST payment sheet: resolves to the card used (mada, Visa, Mastercard, foreign) or false if it failed. */
  pay: (r: PayRequest) => Promise<false | CardType>;
  width: number;
  openLink: (link?: { screen: string; params?: Record<string, string> }) => void;
  /** Opens photos full screen (pinch, double tap, swipe, swipe down to close). */
  viewPhotos: (pics: string[], index?: number) => void;
  /** "Are you sure?" before important actions: the real amount and two clear buttons. Resolves true for Yes. */
  confirm: (c: ConfirmRequest) => Promise<boolean>;
  /** Wide screen (Android tablet) layout. */
  wide: boolean;
  /** This account is the Admin (in either view). Never shown to other people. */
  isAdminAccount: boolean;
  /** Admin only: switch between the Admin pages and the normal app (then open a page). */
  switchView: (view: 'admin' | 'user', then?: { name: string; params?: Record<string, any> }, tab?: string) => void;
};

export const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('no app ctx');
  return c;
}

/** Language helpers: text, money and which way rows run. */
export function useL() {
  const { session } = useApp();
  return makeL(session.lang);
}

export function makeL(lang: Lang) {
  const rtl = lang === 'ar';
  // The app flips layout itself (so the language can change without a restart).
  // If the system already flipped everything, undo our flip.
  const flip = rtl !== (I18nManager.isRTL === true);
  return {
    lang,
    rtl,
    row: (flip ? 'row-reverse' : 'row') as 'row' | 'row-reverse',
    align: (rtl ? 'right' : 'left') as 'left' | 'right',
    start: (flip ? 'right' : 'left') as 'left' | 'right',
    end: (flip ? 'left' : 'right') as 'left' | 'right',
    t: (k: SKey, vars?: Record<string, string | number>) => tt(k, lang, vars),
    tr: (l?: L10n) => trr(l, lang),
    m: (n: number) => money(n, lang),
    pct: (n: number) => pct(n, lang),
  };
}

export type LH = ReturnType<typeof makeL>;
export { S };
