import { clockNow } from './clock';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, BackHandler, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { repo, useDB } from '../data/repo';
import type { CardType, Role } from '../data/types';
import { PAY_NAMES, tr } from '../i18n';
import { SCREENS, tabsFor } from '../screens/registry';
import { STORE_ROUTES, storesOn } from '../config/features';
import { marketRepo } from '../data/market';
import { C, PAD } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Mark, T } from '../ui/kit';
import { PhotoViewer } from '../ui/PhotoViewer';
import { DoneBar, dismissThen } from '../ui/keyboard';
import { AppCtx, ConfirmRequest, Ctx, makeL, PayRequest, Route, Session, ToastOpts } from './ctx';
import { playChime } from './sound';
import { isServer } from '../data/mode';
import { TERMS_VERSION } from '../terms';
import { PHONE_REQUIRED } from '../config/server';
import { phoneRequired } from '../data/appSettings';
import { lastProblem, netHooks, setNet, useNet } from '../data/server/sync';
import { ClosingPage, motionReduced, StackPage, useClosing } from './stack';
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { backOnline, signInProvider } from '../data/server/auth';
import { myProfileMissing } from '../data/server/actions';
import { alertsApi, noticeKind, prefsOf } from '../data/privacy';
import { chatUnread, myChats } from '../screens/chat';
import { Badge } from '../screens/alertsui';
import { onPushTap, registerPush, setAppBadge } from './push';
import { purchaseApi, saleWindow } from '../data/purchases';
import { BuyerSaleHost } from '../screens/buyersale';
import { ActivityIndicator } from 'react-native';
import { loginReturn, needLogin, openSell, takeLoginReturn } from './loginGate';
import { forgetEndedLogin } from '../data/server/session';

let keyN = 0;
/** Where to go back after "Log in to continue" (kept in core/loginGate.ts, shared by every page). */
export { loginReturn };
const rk = () => `r${++keyN}`;
const DEFAULT: Session = { userId: null, role: 'user', lang: 'en', area: 'rsi', demo: !isServer(), sound: true, seen: [] };

function webQuery(): URLSearchParams | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const q = new URLSearchParams(window.location.search);
  return q.has('screen') || q.has('as') || q.has('lang') ? q : null;
}
export function firstTab(role: Role, tablet?: boolean) {
  return role === 'store' ? (tablet ? 'storeOrders' : 'storeToday') : role === 'admin' ? 'adminDash' : 'home';
}

/** Keeps the screen on in store mode (tablets on the counter). */
function useKeepAwake(on: boolean) {
  useEffect(() => {
    if (!on || Platform.OS === 'web') return;
    let mod: any = null;
    try {
      mod = require('expo-keep-awake');
      mod.activateKeepAwakeAsync?.('store').catch?.(() => {});
    } catch {
      mod = null;
    }
    return () => {
      try {
        mod?.deactivateKeepAwake?.('store');
      } catch {
        // ignore
      }
    };
  }, [on]);
}
/** Online or not, on phones and tablets (expo-network) and in the web preview. */
function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    if (Platform.OS !== 'web') {
      let sub: { remove: () => void } | null = null;
      try {
        const Net = require('expo-network');
        const apply = (st: any) => setOnline(!(st?.isConnected === false || st?.isInternetReachable === false));
        Net.getNetworkStateAsync().then(apply).catch(() => {});
        sub = Net.addNetworkStateListener(apply);
      } catch {
        sub = null;
      }
      return () => sub?.remove();
    }
    if (typeof window === 'undefined') return;
    const up = () => setOnline(true), down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    setOnline(navigator.onLine !== false);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}

export function PhoneApp({ instanceId, preset, width, height = 844 }: { instanceId: string; preset?: string; width: number; height?: number }) {
  const [session, setS] = useState<Session | null>(null);
  const [stack, setStack] = useState<Route[]>([]);
  const [tab, setTab] = useState('home');
  const [toasts, setToasts] = useState<{ id: string; text: string; link?: any; action?: ToastOpts['action']; ms?: number }[]>([]);
  const [payReq, setPayReq] = useState<(PayRequest & { resolve: (ok: false | CardType) => void }) | null>(null);
  const [viewer, setViewer] = useState<{ pics: string[]; index: number } | null>(null);
  const db = useDB();
  const insets = useSafeAreaInsets();
  const skey = `village-session-${instanceId}`;
  const wide = width >= 700;

  useEffect(() => {
    (async () => {
      let s: Session = { ...DEFAULT };
      try {
        const raw = await AsyncStorage.getItem(skey);
        if (raw) s = { ...DEFAULT, ...JSON.parse(raw) };
      } catch {
        // first run
      }
      if (!['user', 'store', 'admin'].includes(s.role)) s.role = 'user';
      if (isServer()) s = { ...s, userId: null, role: 'user', demo: false };
      if (!s.userId && preset && !isServer()) {
        const u = repo.user(preset);
        s = { ...s, userId: preset, role: u?.admin ? 'admin' : u?.storeId ? 'store' : 'user', seen: repo.get().notices.map((n) => n.id) };
      }
      if (s.userId && !repo.user(s.userId) && !isServer()) s.userId = null;
      const q = webQuery();
      if (q && instanceId === 'phone') {
        if (q.get('lang') === 'ar' || q.get('lang') === 'en') s.lang = q.get('lang') as any;
        const as = q.get('as');
        if (as === 'none') s = { ...s, userId: null };
        if (as && repo.user(as) && !isServer()) s = { ...s, userId: as, role: (q.get('mode') as Role) || (repo.user(as)?.admin ? 'admin' : 'user'), seen: repo.get().notices.map((n) => n.id) };
        if (q.get('tablet') === '1') s.tablet = true;
      }
      setS(s);
      setTab(q?.get('tab') ?? firstTab(s.role, s.tablet));
      const routes: Route[] = s.userId || isServer() ? [{ key: rk(), name: 'main' }] : [{ key: rk(), name: 'welcome' }]; // server: visitors start on Home
      const scr = q && instanceId === 'phone' ? q.get('screen') : null;
      if (scr && SCREENS[scr]) {
        const params: Record<string, any> = {};
        q!.forEach((v, k) => {
          if (!['single', 'as', 'lang', 'screen', 'tab', 'mode', 'w', 'tablet'].includes(k)) params[k] = v;
        });
        routes.push({ key: rk(), name: scr, params });
      }
      setStack(routes);
      // Web preview only: ?openSale=<sale id> shows the buyer's window (for checking its look).
      if (q && q.get('openSale')) setTimeout(() => saleWindow.open(q.get('openSale')!), 800);
    })();
  }, []);

  const netSt = useNet();
  const server = isServer();
  useEffect(() => {
    if (!server || !session || netSt.phase === 'starting') return;
    const id = netSt.me;
    if (id === session.userId && (netSt.admin ? 'admin' : 'user') === session.role) return;
    const role: Role = netSt.admin ? 'admin' : 'user';
    const me = id ? repo.user(id) : undefined;
    setSession({ userId: id, role, demo: false, area: me?.area ?? session.area, seen: id ? repo.get().notices.map((n) => n.id) : [] });
    setTab(firstTab(role));
    // Visitors browse Home, search and posts without an account; after logging in they go back to the page they wanted
    // (for "Sell": the Sell page).
    if (id) {
      const back = takeLoginReturn();
      setStack([{ key: rk(), name: 'main' }, ...(back ? [{ key: rk(), name: back.name, params: back.params }] : [])]);
    } else if (loginReturn.route) {
      // "Log in" was tapped on a post whose login ended: the login page opens, and the post comes back after login.
      setStack([{ key: rk(), name: 'main' }, { key: rk(), name: 'welcome' }]);
    } else {
      // The login ended by itself while a post was being written: the form stays open with everything in it
      // (it says "Please log in to post" with a Log in button). Otherwise back to Home.
      setStack((st) => (st.some((r) => r.name === 'postEdit') ? st : [{ key: rk(), name: 'main' }]));
    }
  }, [server, netSt.me, netSt.admin, netSt.phase, !!session]);
  // A shared post link (villagemarket://p/<id>, also used by the share page's "Open in app") opens the post.
  useEffect(() => {
    if (Platform.OS === 'web' || !session?.userId) return;
    let Lk: any = null;
    try { Lk = require('react-native').Linking; } catch { Lk = null; }
    if (!Lk) return;
    const open = (url?: string | null) => { const m = (url ?? '').match(/\/p\/([0-9a-zA-Z_-]{6,64})/); if (m) setStack((st) => [...st, { key: rk(), name: 'item', params: { itemId: m[1] } }]); };
    Lk.getInitialURL().then(open, () => {});
    const sub = Lk.addEventListener('url', (e: any) => open(e.url));
    return () => sub?.remove?.();
  }, [session?.userId]);
  // Phone required: an account without a phone number adds one before using the app.
  const mePhone = session?.userId ? db.users.find((u) => u.id === session.userId)?.phone : undefined;
  const meThere = !!(session?.userId && db.users.some((u) => u.id === session.userId));
  // After Apple, Google or Facebook (or when the first name or email is missing): one short page with everything
  // still needed (first name, phone, area, the 18+/Terms box, email if missing). The server refuses posting,
  // messages, offers and holds until it is finished.
  const [profileChecked, setProfileChecked] = useState(!server);
  const [needProfile, setNeedProfile] = useState(false);
  const meName = session?.userId ? db.users.find((u) => u.id === session.userId)?.name : undefined;
  useEffect(() => {
    if (!server || !session?.userId || netSt.phase !== 'ready') return;
    let live = true;
    (async () => {
      const missing = await myProfileMissing();
      const provider = await signInProvider();
      if (!live) return;
      const need = !!missing && (missing.includes('email') || missing.includes('first_name') || (provider !== 'email' && missing.length > 0));
      setNeedProfile(need);
      setProfileChecked(true);
      if (need) setStack((st) => (st.some((r) => r.name === 'completeProfile') ? st : [...st, { key: rk(), name: 'completeProfile' }]));
    })();
    return () => { live = false; };
  }, [server, session?.userId, netSt.phase, mePhone, meName]);
  // Push (only when it is turned on): keep this phone's token up to date after logging in.
  useEffect(() => { if (server && session?.userId) registerPush(session.lang); }, [server, session?.userId]);
  useEffect(() => {
    if (!phoneRequired() || !session?.userId || !meThere || mePhone || session.role === 'store') return;
    if (server && (netSt.phase !== 'ready' || !profileChecked || needProfile)) return;
    setStack((st) => (st.some((r) => r.name === 'addPhone') ? st : [...st, { key: rk(), name: 'addPhone' }]));
  }, [session?.userId, meThere, mePhone, netSt.phase, profileChecked, needProfile]);
  // New terms: show them and ask again (the accepted version and date are saved).
  const meTerms = session?.userId ? db.users.find((u) => u.id === session.userId)?.termsVersion : undefined;
  const meLoaded = !!(session?.userId && db.users.some((u) => u.id === session.userId));
  useEffect(() => {
    if (!session?.userId || !meLoaded || meTerms === TERMS_VERSION || session.role === 'store') return;
    if (server && (!profileChecked || needProfile)) return;
    setStack((st) => (st.some((r) => r.name === 'termsUpdate' || r.name === 'completeProfile') ? st : [...st, { key: rk(), name: 'termsUpdate' }]));
  }, [session?.userId, meLoaded, meTerms, profileChecked, needProfile]);
  useEffect(() => {
    if (server && netSt.recovery) setStack((st) => (st.some((r) => r.name === 'newPassword') ? st : [...st, { key: rk(), name: 'newPassword' }]));
  }, [server, netSt.recovery]);

  const setSession = useCallback((p: Partial<Session>) => {
    setS((old) => {
      const n = { ...(old ?? DEFAULT), ...p };
      AsyncStorage.setItem(skey, JSON.stringify(n)).catch(() => {});
      return n;
    });
  }, [skey]);
  // A fast double tap never opens the same page twice.
  const lastPush = useRef<{ name: string; at: number }>({ name: '', at: 0 });
  const push = useCallback((name: string, params?: Record<string, any>) => {
    const now = Date.now();
    if (lastPush.current.name === name && now - lastPush.current.at < 700) return;
    lastPush.current = { name, at: now };
    setStack((s) => [...s, { key: rk(), name, params }]);
  }, []);
  const replace = useCallback((name: string, params?: Record<string, any>) => setStack((s) => [...s.slice(0, -1), { key: rk(), name, params }]), []);
  const pop = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)), []);
  const resetTo = useCallback((t?: string, then?: { name: string; params?: Record<string, any> }) => {
    if (t) setTab(t);
    setStack(() => {
      const base: Route[] = [{ key: rk(), name: 'main' }];
      if (then) base.push({ key: rk(), name: then.name, params: then.params });
      return base;
    });
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (viewer) {
        setViewer(null);
        return true;
      }
      if (payReq) return true;
      if (stack.length > 1) {
        pop();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [stack.length, payReq, pop, viewer]);

  // Alerts: below the header, 3 seconds (Undo 5), never the same twice.
  const shown = useRef<Map<string, number>>(new Map());
  const toast = useCallback((text: string, opts?: ToastOpts) => {
    const now = clockNow();
    const last = shown.current.get(text);
    if (last && now - last < 10000) return;
    shown.current.set(text, now);
    setToasts((q) => (q.some((x) => x.text === text) ? q : [...q, { id: rk(), text, link: opts?.link, action: opts?.action, ms: opts?.ms }]));
  }, []);
  useEffect(() => {
    if (!toasts.length) return;
    const h = setTimeout(() => setToasts((q) => q.slice(1)), toasts[0].ms ?? 3000);
    return () => clearTimeout(h);
  }, [toasts[0]?.id]);
  // A new message, offer, hold, cancelled hold, sale, hidden post or ticket answer: a small banner at the top
  // (tap it to open the right page). No banner for the chat that is already open (that alert is marked read).
  const topRoute = useRef<Route | undefined>(undefined);
  topRoute.current = stack[stack.length - 1];
  useEffect(() => {
    if (!session?.userId) return;
    const fresh = db.notices.filter((n) => n.userId === session.userId && !session.seen.includes(n.id) && !n.readAt && clockNow() - n.at < 15 * 60 * 1000);
    if (!fresh.length) return;
    const L = makeL(session.lang);
    const prefs = prefsOf(db, session.userId);
    const top = topRoute.current;
    const inOpenChat = (n: (typeof fresh)[number]) => n.link?.screen === 'chat' && top?.name === 'chat' && !!n.link.params?.chatId && n.link.params.chatId === top.params?.chatId;
    const quiet = fresh.filter(inOpenChat);
    if (quiet.length) alertsApi.markRead(quiet.map((n) => n.id));
    const show = fresh.filter((n) => !inOpenChat(n) && (noticeKind(n) === 'other' || prefs[noticeKind(n) as keyof typeof prefs] !== false));
    show.forEach((n) => toast(L.tr(n.text), { link: n.link }));
    if (show.length && session.sound) playChime();
    setSession({ seen: [...session.seen, ...fresh.map((n) => n.id)].slice(-400) });
  }, [db.notices, session?.userId]);
  useEffect(() => {
    if (!session) return;
    const L = makeL(session.lang);
    // Plain reasons: "Check the connection" only when the internet or server can't be reached; a refused action says why
    // (account paused, profile not finished); anything unknown says "Something went wrong. Try again or contact us" with a code.
    netHooks.onError = (k) => {
      const me = session.userId ? repo.user(session.userId) : undefined;
      const unfinished = !!me && (!me.name?.trim() || (phoneRequired() && !me.phone) || !me.termsVersion);
      const kk = String(k);
      // The login ended while sending a chat photo: log in again, then the same chat opens.
      if (kk === 'login') {
        return toast(L.t('lgChatPhoto'), { ms: 8000, action: { label: L.t('lgLogIn'), onPress: () => {
          const top = topRoute.current;
          loginReturn.route = top && top.name !== 'main' ? { name: top.name, params: top.params } : null;
          loginReturn.just = null;
          forgetEndedLogin();
        } } });
      }
      if (kk === 'other') return toast(lastProblem.code ? L.t('eOtherCode', { c: lastProblem.code }) : L.t('eOther'));
      if (kk === 'not_allowed' && me?.suspended) return toast(L.t('eSuspended'));
      if (kk === 'not_allowed' && unfinished) return toast(L.t('eProfile'));
      toast(L.t(kk === 'offline' ? 'eOffline' : kk === 'taken' ? 'heldForOther' : kk === 'not_available' ? 'sNotAvailable' : kk === 'blocked' ? 'sBlocked' : kk === 'suspended' ? 'eSuspended' : kk === 'too_fast' ? 'sTooFast' : kk === 'too_many' ? 'eTooMany' : kk === 'direct_too_many' ? 'dTooMany' : kk === 'contact_info' ? 'pNoContact' : kk === 'missing_setup' ? 'sMissingSetup' : kk === 'not_allowed' ? 'sNotAllowed' : 'eOther'));
    };
  }, [session?.lang, toast]);
  useEffect(() => {
    const h = setInterval(() => {
      // Nothing is asked from the server while the app is in the background.
      if (Platform.OS !== 'web' && AppState.currentState !== 'active') return;
      repo.releaseExpiredHolds();
      marketRepo.runMarketChecks();
      if (storesOn(repo.get().settings)) repo.runChecks(); // store timers, reminders and alerts only when stores are open
    }, 1000);
    return () => clearInterval(h);
  }, []);

  // Store mode: keep the screen on, and ring until new orders are accepted.
  const me = session?.userId ? db.users.find((u) => u.id === session.userId) : undefined;
  const myStore = me?.storeId ? db.stores.find((s) => s.id === me.storeId) : undefined;
  const open = storesOn(db.settings);
  const storeMode = open && session?.role === 'store' && !!myStore;
  useKeepAwake(storeMode);
  // Rings until the store opens, accepts or rejects each new order.
  const newOrders = storeMode ? db.orders.filter((o) => o.storeId === myStore!.id && o.status === 'new' && o.kind !== 'block' && !o.openedAt).length : 0;
  useEffect(() => {
    if (!storeMode || !newOrders || !myStore?.sounds || !session?.sound) return;
    playChime(true);
    const h = setInterval(() => playChime(true), 4000);
    return () => clearInterval(h);
  }, [storeMode, newOrders > 0, myStore?.sounds, session?.sound]);
  const online = useOnline();
  const wasOnline = useRef(true);
  useEffect(() => {
    if (!server) return;
    if (!online) setNet({ offline: true });
    else if (!wasOnline.current) backOnline();
    wasOnline.current = online;
  }, [online, server]);
  // Store messages (new order, offline, sound off) get their own row at the top: the page moves down, nothing is covered.
  const topBar = storeMode && (!online || !myStore!.sounds || !session?.sound || newOrders > 0) ? 34 : 0;

  // Phones stay in portrait; tablets can turn.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    try {
      const SO = require('expo-screen-orientation');
      if (Math.min(width, height) < 600) SO.lockAsync(SO.OrientationLock.PORTRAIT_UP).catch(() => {});
      else SO.unlockAsync().catch(() => {});
    } catch {
      // optional
    }
  }, [width, height]);

  const [confirmReq, setConfirmReq] = useState<(ConfirmRequest & { resolve: (ok: boolean) => void }) | null>(null);
  const confirm = useCallback((c: ConfirmRequest) => new Promise<boolean>((resolve) => setConfirmReq({ ...c, resolve })), []);
  const pay = useCallback((r: PayRequest) => new Promise<false | CardType>((resolve) => setPayReq({ ...r, resolve })), []);
  const viewPhotos = useCallback((pics: string[], index = 0) => {
    if (!pics.length) return;
    // The keyboard closes first and never stays on top of the photo.
    dismissThen(() => setViewer({ pics, index }));
  }, []);
  const openLink = useCallback((link?: { screen: string; params?: Record<string, string> }) => {
    if (!link || !session) return;
    // "You bought …": opens the buyer's window for that sale (several sales: one at a time).
    if (link.screen === 'purchases' && link.params?.saleId) { purchaseApi.refresh().catch(() => {}); return saleWindow.open(link.params.saleId); }
    const tabs = tabsFor(session.role, myStore, open).map((t) => t.id);
    if (tabs.includes(link.screen)) return resetTo(link.screen);
    if (link.screen === 'storeHome') return open ? resetTo(firstTab('store')) : push('comingSoon');
    if (SCREENS[link.screen]) push(link.screen, link.params);
  }, [session?.role, myStore?.id, push, resetTo, open]);
  // A tapped phone notification (only when push is ON) opens the right page.
  useEffect(() => onPushTap((l, nid) => { if (nid) alertsApi.markRead([nid]); openLink(l); }), [openLink]);
  // The red number on the app icon = unread alerts (cleared when they are read).
  const unreadAlerts = session?.userId ? db.notices.filter((n) => n.userId === session.userId && !n.readAt).length : 0;
  useEffect(() => { if (session?.userId) setAppBadge(unreadAlerts); }, [unreadAlerts, session?.userId]);

  const ctx: AppCtx | null = useMemo(() => (session ? {
    instanceId, session, setSession, stack, push, replace, pop, resetTo, tab, setTab, toast, pay, width, openLink, viewPhotos, wide, confirm,
  } : null), [session, stack, tab, width, instanceId, wide]);

  const closing = useClosing(stack);
  if (!ctx || !session || (server && netSt.phase === 'starting')) return <Starting />;
  const L = makeL(session.lang);

  return (
    <Ctx.Provider value={ctx}>
      <View style={{ flex: 1, backgroundColor: C.bg, overflow: 'hidden' }}>
        {stack.map((r, i) => {
          const Comp = r.name === 'main' ? MainTabs : !open && STORE_ROUTES.has(r.name) ? SCREENS.comingSoon : SCREENS[r.name];
          if (!Comp) return null;
          // Pages slide in and out (and the page behind moves slightly back); swipe from the edge to go back.
          return (
            <StackPage key={r.key} routeKey={r.key} name={r.name} index={i} depth={stack.length - 1 - i} width={width} height={height} rtl={L.rtl} top={topBar} onBack={pop}>
              <Comp params={r.params ?? {}} route={r} />
            </StackPage>
          );
        })}
        {closing.map((r) => {
          const Comp = r.name === 'main' ? MainTabs : SCREENS[r.name];
          return Comp ? <ClosingPage key={'x' + r.key} name={r.name} width={width} height={height} rtl={L.rtl} top={topBar}><Comp params={r.params ?? {}} route={r} /></ClosingPage> : null;
        })}
        {storeMode && (!online || !myStore!.sounds || !session.sound || newOrders > 0) ? (
          <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: insets.top, height: 34, justifyContent: 'center', alignItems: 'center', zIndex: 80, backgroundColor: C.bg }}>
            <Pressable onPress={() => { const first = db.orders.find((o) => o.storeId === myStore!.id && o.status === 'new' && o.kind === 'order' && !o.openedAt); if (first) push('storeOrder', { orderId: first.id }); }} style={{ backgroundColor: !online ? C.brown : newOrders ? C.primary : C.notice, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 4, maxWidth: '92%' }}>
              <T size={13} w="s" color={!online ? C.onDanger : newOrders ? C.onPrimary : C.ink} center>
                {!online ? L.t('offlineWarn') : newOrders && myStore!.sounds && session.sound ? L.t('newOrderTop') : L.t('soundOffWarn')}
              </T>
            </Pressable>
          </View>
        ) : null}
        {!online && !storeMode ? (
          <View pointerEvents="none" style={{ position: 'absolute', left: PAD - 4, right: PAD - 4, top: insets.top + 6, zIndex: 85, backgroundColor: C.brown, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, flexDirection: L.row, alignItems: 'center', gap: 8 }}>
            <Icon name="wifiOff" size={18} color={C.onDanger} />
            <View style={{ flex: 1 }}><T size={13} w="s" color={C.onDanger}>{L.t('offlineBanner')}</T></View>
          </View>
        ) : null}
        {toasts.length ? (
          <Pressable
            onPress={() => {
              const tt = toasts[0];
              setToasts((q) => q.slice(1));
              if (tt.link) openLink(tt.link);
            }}
            style={{ position: 'absolute', left: PAD - 4, right: PAD - 4, top: insets.top + 60, zIndex: 90, backgroundColor: C.money, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, flexDirection: L.row, alignItems: 'center', gap: 10, elevation: 6 }}
          >
            <Icon name="bell" size={18} color={C.white} />
            <View style={{ flex: 1 }}>
              <T size={14} w="m" color={C.white}>
                {toasts[0].text}
              </T>
            </View>
            {toasts[0].action ? (
              <Pressable
                hitSlop={8}
                onPress={() => {
                  const a = toasts[0].action!;
                  setToasts((q) => q.slice(1));
                  a.onPress();
                }}
                style={{ backgroundColor: C.white, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 }}
              >
                <T size={14} w="b" color={C.ink} center>
                  {toasts[0].action.label}
                </T>
              </Pressable>
            ) : null}
          </Pressable>
        ) : null}
        <BuyerSaleHost />
        {confirmReq ? <ConfirmSheet req={confirmReq} onDone={(ok) => { confirmReq.resolve(ok); setConfirmReq(null); }} /> : null}
        {payReq ? <TestPaySheet req={payReq} onDone={(ok, card) => { payReq.resolve(ok ? card : false); setPayReq(null); if (!ok) toast(L.t('payFailedNothing')); }} /> : null}
        <DoneBar label={L.t('done')} rtl={L.rtl} />
        {viewer ? <PhotoViewer pics={viewer.pics} start={viewer.index} onClose={() => setViewer(null)} width={width} height={height} /> : null}
      </View>
    </Ctx.Provider>
  );
}

function useAppSafe() {
  const c = React.useContext(Ctx);
  if (!c) throw new Error('ctx');
  return c;
}

function MainTabs() {
  const app = useAppSafe();
  const L = makeL(app.session.lang);
  const insets = useSafeAreaInsets();
  const db = useDB();
  const me = db.users.find((u) => u.id === app.session.userId);
  const store = me?.storeId ? db.stores.find((s) => s.id === me.storeId) : undefined;
  const open = storesOn(db.settings);
  const tabs = tabsFor(open || app.session.role !== 'store' ? app.session.role : 'user', store, open);
  const cur = tabs.find((t) => t.id === app.tab) ?? tabs[0];
  const Comp = SCREENS[cur.id];
  // Red number on Chats: chats with an unread message (not ones deleted from my list, not with someone blocked).
  const unread = app.session.userId ? myChats(db, app.session.userId).filter((c) => chatUnread(c, app.session.userId!, db)).length : 0;
  const newOrders = store ? db.orders.filter((o) => o.storeId === store.id && o.status === 'new' && o.kind !== 'block').length : 0;
  const badge = (id: string) => (id === 'chats' && unread) || (id === 'storeOrders' && newOrders);

  // Store tablets: side menu on the left (right in Arabic), page beside it.
  if (app.wide && app.session.role === 'store' && open) {
    return (
      <View style={{ flex: 1, flexDirection: L.row, paddingTop: insets.top }}>
        <View style={{ width: 210, backgroundColor: C.money, paddingVertical: 16, paddingHorizontal: 10, gap: 4 }}>
          <View style={{ flexDirection: L.row, alignItems: 'center', gap: 8, paddingHorizontal: 8, marginBottom: 16 }}>
            <Mark size={34} />
            <View style={{ flex: 1 }}>
              <T size={15} w="b" color={C.white}>
                {L.tr(store?.name)}
              </T>
            </View>
          </View>
          <ScrollView>
            {tabs.map((t) => {
              const on = t.id === cur.id;
              return (
                <Pressable key={t.id} onPress={() => app.setTab(t.id)} style={{ flexDirection: L.row, alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 12, borderRadius: 10, backgroundColor: on ? C.primary : 'transparent' }}>
                  <Icon name={t.icon} size={24} color={on ? C.onPrimary : C.white} />
                  <View style={{ flex: 1 }}>
                    <T size={16} w={on ? 'b' : 'm'} color={on ? C.onPrimary : C.white}>
                      {L.tr(t.title)}
                    </T>
                  </View>
                  {badge(t.id) ? <View style={{ minWidth: 24, height: 24, borderRadius: 12, backgroundColor: C.notice, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}><T size={13} w="b" center>{String(newOrders)}</T></View> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
        <View style={{ flex: 1 }}>{Comp ? <Comp params={{}} /> : null}</View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <Animated.View key={cur.id} entering={motionReduced() ? undefined : FadeIn.duration(140)} style={{ flex: 1 }}>{Comp ? <Comp params={{}} /> : null}</Animated.View>
      <View style={{ flexDirection: L.row, backgroundColor: C.bg, borderTopWidth: 1, borderTopColor: C.border, paddingBottom: Math.max(insets.bottom, 8), paddingTop: 8, paddingHorizontal: 6 }}>
        {tabs.map((t) => {
          if (t.plus) {
            return (
              <View key={t.id} style={{ flex: 1, alignItems: 'center' }}>
                <Pressable accessibilityLabel={L.tr(t.title)} onPress={() => (t.plus === 'postEdit' ? openSell(app) : !needLogin(app, { name: t.plus! }) && app.push(t.plus!))} style={{ width: 54, height: 46, borderRadius: 10, backgroundColor: C.btn, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="plus" size={26} color={C.white} stroke={2.4} />
                </Pressable>
              </View>
            );
          }
          const on = t.id === cur.id;
          return (
            <Pressable key={t.id} onPress={() => (app.session.userId || t.id === 'home' ? app.setTab(t.id) : needLogin(app))} style={{ flex: 1, alignItems: 'center', gap: 2, paddingVertical: 2 }}>
              <View>
                <Icon name={t.icon} size={23} color={on ? C.primary : C.sub} />
                {t.id === 'chats' ? <Badge n={unread} style={{ position: 'absolute', top: -6, [L.rtl ? 'left' : 'right']: -12 }} /> : badge(t.id) ? <View style={{ position: 'absolute', top: -2, right: -6, width: 9, height: 9, borderRadius: 5, backgroundColor: C.brown }} /> : null}
              </View>
              <T size={12} w={on ? 'b' : 'r'} color={on ? C.primary : C.sub} center lh={16}>
                {L.tr(t.title)}
              </T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function TestPaySheet({ req, onDone }: { req: PayRequest; onDone: (ok: boolean, card: CardType) => void }) {
  const app = useAppSafe();
  const L = makeL(app.session.lang);
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState<null | boolean>(null);
  // Demo: which card is used (Apple Pay / Google Pay use the card inside them). Same price for every card.
  const [card, setCard] = useState<CardType>(req.method === 'mada' ? 'mada' : 'mada');
  const finish = (ok: boolean) => {
    setBusy(ok);
    setTimeout(() => onDone(ok, card), 650);
  };
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 100 }}>
      <View style={{ flex: 1, backgroundColor: C.overlay }} />
      <View style={{ backgroundColor: C.card, borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: PAD, paddingBottom: Math.max(insets.bottom, 16) + 8 }}>
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <T size={18} w="b">
              {tr(PAY_NAMES[req.method], L.lang)}
            </T>
          </View>
          <View style={{ backgroundColor: C.brown, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 2 }}>
            <T size={13} w="b" color={C.onDanger} center>
              {L.t('test')}
            </T>
          </View>
        </View>
        <View style={{ height: 1, backgroundColor: C.border, marginVertical: 16 }} />
        <T size={14} color={C.sub}>
          {L.t('payTo')}
        </T>
        <T size={15} style={{ marginTop: 2 }}>
          {req.label}
        </T>
        <T size={34} w="b" style={{ marginTop: 10 }} lh={46}>
          {L.m(req.amount)}
        </T>
        <T size={13} w="s" color={C.sub} style={{ marginTop: 10 }}>{L.t('testCard')}</T>
        <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
          {(['mada', 'visa', 'mastercard', 'foreign'] as CardType[]).map((c) => (
            <Pressable key={c} onPress={() => setCard(c)} style={{ paddingHorizontal: 12, minHeight: 40, borderRadius: 10, justifyContent: 'center', borderWidth: card === c ? 2 : 1, borderColor: card === c ? C.primary : C.border, backgroundColor: card === c ? C.selBg : C.card }}>
              <T size={14} w={card === c ? 'b' : 'r'}>{L.t(c === 'mada' ? 'cardMada' : c === 'visa' ? 'cardVisa' : c === 'mastercard' ? 'cardMaster' : 'cardForeign')}</T>
            </Pressable>
          ))}
        </View>
        <View style={{ backgroundColor: C.notice, borderRadius: 10, padding: 12, marginTop: 12 }}>
          <T size={14}>{L.t('testSheetNote')}</T>
        </View>
        <View style={{ flexDirection: L.row, gap: 12, marginTop: 18 }}>
          <Btn flex v="outline" title={L.t('fail')} onPress={() => finish(false)} busy={busy === false} disabled={busy === true} />
          <Btn flex title={L.t('success')} onPress={() => finish(true)} busy={busy === true} disabled={busy === false} />
        </View>
      </View>
    </View>
  );
}

/** "Are you sure?": the real amount and two clear buttons (inside the phone, not a system dialog). */
function ConfirmSheet({ req, onDone }: { req: ConfirmRequest; onDone: (ok: boolean) => void }) {
  const app = useAppSafe();
  const L = makeL(app.session.lang);
  const insets = useSafeAreaInsets();
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 150 }}>
      <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(160)} style={{ flex: 1, backgroundColor: C.overlay }}><Pressable style={{ flex: 1 }} onPress={() => onDone(false)} /></Animated.View>
      <Animated.View entering={SlideInDown.duration(260)} exiting={SlideOutDown.duration(200)} style={{ backgroundColor: C.sheet, borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: PAD, paddingBottom: Math.max(insets.bottom, 16) + 8, gap: 10 }}>
        <T size={20} w="b">{req.title}</T>
        {req.text ? <T size={15} color={C.sub} lh={22}>{req.text}</T> : null}
        <Btn v={req.danger ? 'danger' : 'ink'} title={req.yes} onPress={() => onDone(true)} style={{ marginTop: 6 }} />
        <Btn v="outline" title={req.no ?? L.t('goBack')} onPress={() => onDone(false)} />
      </Animated.View>
    </View>
  );
}

/** While the app checks the login: logo and a spinner (never a white page). */
function Starting() {
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', gap: 18 }}>
      <Mark size={64} />
      <ActivityIndicator color={C.primary} />
    </View>
  );
}
