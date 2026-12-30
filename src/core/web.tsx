/**
 * Web-only helpers for the website version (nothing here runs in the iPhone or Android app):
 * - the visible height of the page, so chats and forms stay above the keyboard (iPhone Safari and Android Chrome),
 * - the page's language and direction (lang / dir on <html>) and its title,
 * - a check for a newer published version (no old version is shown after publishing),
 * - the small one-time "Add to Home screen" hint on Android Chrome.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import type { Lang } from '../data/types';
import { C, PAD } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, T } from '../ui/kit';
import { PUBLIC_SITE, WEB_BUILD_ID } from './site';

const isWeb = Platform.OS === 'web' && typeof window !== 'undefined' && typeof document !== 'undefined';
export const PAGE_TITLE = 'Village Marketplace | سوق القرية';

// ---------------------------------------------------------------- the visible height (keyboard)
function visibleHeight(): number | null {
  if (!isWeb) return null;
  const vv = (window as any).visualViewport;
  return Math.round(vv ? vv.height : window.innerHeight);
}
/**
 * The height of the part of the page you can see. On iPhone Safari the keyboard covers the page instead of making it
 * smaller, so the app is made as high as the visible part and the page is kept at the top: the text box being typed
 * in, the chat box and the main button stay right above the keyboard, and the page does not jump.
 * Android Chrome makes the page smaller itself (interactive-widget=resizes-content in index.html).
 */
export function useWebViewportHeight(): number | null {
  const [h, setH] = useState<number | null>(visibleHeight);
  useEffect(() => {
    if (!isWeb) return;
    const vv = (window as any).visualViewport;
    const update = () => {
      setH(visibleHeight());
      if (window.scrollY || document.documentElement.scrollTop || document.body.scrollTop) window.scrollTo(0, 0);
    };
    update();
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  return h;
}

// ---------------------------------------------------------------- language, direction, title
/** <html lang="ar" dir="rtl"> in Arabic, <html lang="en" dir="ltr"> in English. The app lays itself out (as on iPhone). */
export function setPageLanguage(lang: Lang) {
  if (!isWeb) return;
  const el = document.documentElement;
  el.lang = lang;
  el.dir = lang === 'ar' ? 'rtl' : 'ltr';
  if (document.title !== PAGE_TITLE) document.title = PAGE_TITLE;
}

// ---------------------------------------------------------------- a newer version
/**
 * version.json (next to index.html, never cached) says which build is the newest. When it is not this one, the page
 * loads the new version once (?v=<build> makes sure no cached copy is used; the address bar is cleaned after).
 */
export function newerBuild(running: string, published: unknown): string | null {
  const b = published && typeof published === 'object' ? String((published as any).build ?? '') : '';
  return running && b && b !== running ? b : null;
}
async function checkVersion() {
  if (!isWeb || !PUBLIC_SITE || !WEB_BUILD_ID) return;
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return;
    const b = newerBuild(WEB_BUILD_ID, await r.json());
    if (!b) return;
    if (sessionStorage.getItem('vm-loaded-build') === b) return; // never reload twice for the same build
    sessionStorage.setItem('vm-loaded-build', b);
    window.location.replace(`${window.location.pathname}?v=${encodeURIComponent(b)}`);
  } catch {
    // offline: try again later
  }
}
/** Removes ?v=… (from loading a new version) from the address bar. */
function cleanVersionParam() {
  if (!isWeb) return;
  const u = new URL(window.location.href);
  if (!u.searchParams.has('v')) return;
  u.searchParams.delete('v');
  window.history.replaceState(window.history.state, '', u.pathname + (u.search === '?' ? '' : u.search) + u.hash);
}
export function startWebPage() {
  if (!isWeb) return;
  cleanVersionParam();
  if (!PUBLIC_SITE) return;
  checkVersion();
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') hiddenAt = Date.now();
    else if (Date.now() - hiddenAt > 60000) checkVersion();
  });
}

// ---------------------------------------------------------------- "Add to Home screen" (Android Chrome)
const HINT_KEY = 'vm-home-hint-closed';
let installEvent: any = null;
const installSubs = new Set<() => void>();
if (isWeb) {
  window.addEventListener('beforeinstallprompt', (e: any) => {
    e.preventDefault(); // our own small hint instead of the browser's bar
    installEvent = e;
    installSubs.forEach((f) => f());
  });
  window.addEventListener('appinstalled', () => {
    installEvent = null;
    AsyncStorage.setItem(HINT_KEY, '1').catch(() => {});
    installSubs.forEach((f) => f());
  });
}
export function isAndroidChrome(ua: string): boolean {
  return /Android/i.test(ua) && /Chrome\/\d+/i.test(ua) && !/EdgA|OPR\/|SamsungBrowser|Firefox|wv\)/i.test(ua);
}
const standalone = () => isWeb && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true);

/** Shown once on Android Chrome; closing it (or adding the site) hides it for good. */
export function HomeScreenHint({ L, bottom }: { L: { t: (k: any, v?: any) => string; row: 'row' | 'row-reverse' }; bottom: number }) {
  const [show, setShow] = useState(false);
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!isWeb || !isAndroidChrome(navigator.userAgent || '') || standalone()) return;
    let on = true;
    AsyncStorage.getItem(HINT_KEY).then((v) => { if (on && !v) setShow(true); }, () => {});
    const f = () => redraw((n) => n + 1);
    installSubs.add(f);
    return () => { on = false; installSubs.delete(f); };
  }, []);
  if (!show) return null;
  const close = () => {
    setShow(false);
    AsyncStorage.setItem(HINT_KEY, '1').catch(() => {});
  };
  const add = async () => {
    const ev = installEvent;
    if (!ev) return;
    try {
      ev.prompt();
      await ev.userChoice;
    } catch {
      // the browser said no
    }
    installEvent = null;
    close();
  };
  return (
    <View accessibilityRole="alert" style={{ position: 'absolute', left: PAD - 4, right: PAD - 4, bottom, zIndex: 95, backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.border, padding: 14, flexDirection: L.row, alignItems: 'center', gap: 12, elevation: 6, boxShadow: '0 4px 18px rgba(0,0,0,0.16)' } as any}>
      <View style={{ flex: 1, gap: 2 }}>
        <T size={15} w="b">{L.t('webInstallTitle')}</T>
        <T size={13} color={C.sub} lh={19}>{L.t(installEvent ? 'webInstallSub' : 'webInstallHow')}</T>
      </View>
      {installEvent ? <Btn small title={L.t('webInstallBtn')} onPress={add} /> : null}
      <Pressable accessibilityRole="button" accessibilityLabel={L.t('close')} onPress={close} hitSlop={10} style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: C.tab }}>
        <Icon name="x" size={18} color={C.ink} />
      </Pressable>
    </View>
  );
}
