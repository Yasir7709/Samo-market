import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { repo, useDB } from '../data/repo';
import { DEMO_IDS } from '../data/seed';
import type { Role } from '../data/types';
import { PAY_NAMES, tr } from '../i18n';
import { SCREENS, TABS } from '../screens/registry';
import { C, PAD } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, T } from '../ui/kit';
import { AppCtx, Ctx, makeL, PayRequest, Route, Session, ToastOpts } from './ctx';
import { playChime } from './sound';

let keyN = 0;
const rk = () => `r${++keyN}`;

const DEFAULT: Session = { userId: null, role: 'buyer', lang: 'en', area: 'rsi', demo: true, sound: true, seen: [] };

export function PhoneApp({ instanceId, preset, width }: { instanceId: string; preset?: Role; width: number }) {
  const [session, setS] = useState<Session | null>(null);
  const [stack, setStack] = useState<Route[]>([]);
  const [tab, setTab] = useState('home');
  const [toasts, setToasts] = useState<{ id: string; text: string; link?: any; action?: ToastOpts['action']; ms?: number }[]>([]);
  const [payReq, setPayReq] = useState<(PayRequest & { resolve: (ok: boolean) => void }) | null>(null);
  const db = useDB();
  const insets = useSafeAreaInsets();
  const skey = `samorai-session-${instanceId}`;

  // ----- session load / save -----
  useEffect(() => {
    (async () => {
      let s: Session = { ...DEFAULT };
      try {
        const raw = await AsyncStorage.getItem(skey);
        if (raw) s = { ...DEFAULT, ...JSON.parse(raw) };
      } catch {
        // first run
      }
      if (!s.userId && preset) {
        const id = DEMO_IDS[preset];
        s = { ...s, userId: id, role: preset, seen: repo.get().notices.map((n) => n.id) };
      }
      if (s.userId && !repo.user(s.userId)) s.userId = null;
      // Web preview links for checking screens, e.g. ?single&as=buyer&lang=ar&screen=item&itemId=i_sofa
      const q = webQuery();
      if (q && instanceId === 'phone') {
        if (q.get('lang') === 'ar' || q.get('lang') === 'en') s.lang = q.get('lang') as any;
        const as = q.get('as') as Role | null;
        if (as && DEMO_IDS[as]) s = { ...s, userId: DEMO_IDS[as], role: as, seen: repo.get().notices.map((n) => n.id) };
      }
      setS(s);
      setTab(q?.get('tab') ?? firstTab(s.role));
      const routes: Route[] = s.userId ? [{ key: rk(), name: 'main' }] : [{ key: rk(), name: 'welcome' }];
      const scr = q && instanceId === 'phone' ? q.get('screen') : null;
      if (scr && SCREENS[scr]) {
        const params: Record<string, any> = {};
        q!.forEach((v, k) => { if (!['single', 'as', 'lang', 'screen', 'tab'].includes(k)) params[k] = v; });
        if (scr === 'review') params.lines = [{ productId: 'p_b1_cherry', name: { en: 'Cherry cake', ar: 'كيكة الكرز' }, qty: 1, price: 85 }];
        routes.push({ key: rk(), name: scr, params });
      }
      setStack(routes);
    })();
  }, []);

  const setSession = useCallback((p: Partial<Session>) => {
    setS((old) => {
      const n = { ...(old ?? DEFAULT), ...p };
      AsyncStorage.setItem(skey, JSON.stringify(n)).catch(() => {});
      return n;
    });
  }, [skey]);

  // ----- navigation -----
  const push = useCallback((name: string, params?: Record<string, any>) => setStack((s) => [...s, { key: rk(), name, params }]), []);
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
      if (payReq) return true;
      if (stack.length > 1) {
        pop();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [stack.length, payReq, pop]);

  // ----- alerts (below the header, 3 seconds, never twice) -----
  const shownTexts = useRef<Map<string, number>>(new Map());
  const toast = useCallback((text: string, opts?: ToastOpts) => {
    const now = Date.now();
    const last = shownTexts.current.get(text);
    if (last && now - last < 10000) return; // never the same alert twice
    shownTexts.current.set(text, now);
    setToasts((q) => (q.some((x) => x.text === text) ? q : [...q, { id: rk(), text, link: opts?.link, action: opts?.action, ms: opts?.ms }]));
  }, []);

  useEffect(() => {
    if (!toasts.length) return;
    const h = setTimeout(() => setToasts((q) => q.slice(1)), toasts[0].ms ?? 3000);
    return () => clearTimeout(h);
  }, [toasts[0]?.id]);

  // notices for the signed-in user
  useEffect(() => {
    if (!session?.userId) return;
    const fresh = db.notices.filter((n) => n.userId === session.userId && !session.seen.includes(n.id) && Date.now() - n.at < 15 * 60 * 1000);
    if (!fresh.length) return;
    const L = makeL(session.lang);
    fresh.forEach((n) => toast(L.tr(n.text), { link: n.link }));
    if (session.sound) playChime();
    setSession({ seen: [...session.seen, ...fresh.map((n) => n.id)].slice(-400) });
  }, [db.notices, session?.userId]);

  // holds run out on time
  useEffect(() => {
    const h = setInterval(() => {
      repo.releaseExpiredHolds();
      repo.runChecks();
    }, 1000);
    return () => clearInterval(h);
  }, []);

  const pay = useCallback((r: PayRequest) => new Promise<boolean>((resolve) => setPayReq({ ...r, resolve })), []);

  const openLink = useCallback((link?: { screen: string; params?: Record<string, string> }) => {
    if (!link) return;
    const tabs = TABS[session?.role ?? 'buyer'].map((t) => t.id);
    if (tabs.includes(link.screen)) {
      resetTo(link.screen);
      return;
    }
    if (SCREENS[link.screen]) push(link.screen, link.params);
  }, [session?.role, push, resetTo]);

  const ctx: AppCtx | null = useMemo(() => (session ? {
    instanceId, session, setSession, stack, push, replace, pop, resetTo, tab, setTab, toast, pay, width, openLink,
  } : null), [session, stack, tab, width, instanceId]);

  if (!ctx || !session) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  const L = makeL(session.lang);
  const top = stack[stack.length - 1];

  return (
    <Ctx.Provider value={ctx}>
      <View style={{ flex: 1, backgroundColor: C.bg, overflow: 'hidden' }}>
        {stack.map((r, i) => {
          const Comp = r.name === 'main' ? MainTabs : SCREENS[r.name];
          if (!Comp) return null;
          const visible = i === stack.length - 1;
          return (
            <View key={r.key} style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }, !visible && { display: 'none' }]}>
              <Comp params={r.params ?? {}} route={r} />
            </View>
          );
        })}

        {toasts.length ? (
          <Pressable
            onPress={() => {
              const tt = toasts[0];
              setToasts((q) => q.slice(1));
              if (tt.link) openLink(tt.link);
            }}
            style={{ position: 'absolute', left: PAD - 4, right: PAD - 4, top: insets.top + 60, zIndex: 90, backgroundColor: C.ink, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, flexDirection: L.row, alignItems: 'center', gap: 10, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 }}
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

        {payReq ? <TestPaySheet req={payReq} onDone={(ok) => { payReq.resolve(ok); setPayReq(null); if (!ok) toast(L.t('payFailed')); }} /> : null}
      </View>
      {top ? null : null}
    </Ctx.Provider>
  );
}

function webQuery(): URLSearchParams | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const q = new URLSearchParams(window.location.search);
  return q.has('screen') || q.has('as') || q.has('lang') ? q : null;
}

function firstTab(role: Role) {
  return TABS[role][0].id;
}

// ---------- bottom tabs ----------
function MainTabs() {
  const app = useAppSafe();
  const L = makeL(app.session.lang);
  const insets = useSafeAreaInsets();
  const tabs = TABS[app.session.role];
  const cur = tabs.find((t) => t.id === app.tab) ?? tabs[0];
  const Comp = SCREENS[cur.id];
  const db = useDB();
  const unread = db.chats.filter((c) => (c.buyerId === app.session.userId || c.sellerId === app.session.userId) && c.messages.length && c.messages[c.messages.length - 1].from !== app.session.userId && (c.readBy[app.session.userId!] ?? 0) < c.messages[c.messages.length - 1].at).length;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>{Comp ? <Comp params={{}} /> : null}</View>
      <View style={{ flexDirection: L.row, backgroundColor: C.bg, borderTopWidth: 1, borderTopColor: C.border, paddingBottom: Math.max(insets.bottom, 8), paddingTop: 8, paddingHorizontal: 6 }}>
        {tabs.map((t) => {
          if (t.plus) {
            return (
              <View key={t.id} style={{ flex: 1, alignItems: 'center' }}>
                <Pressable accessibilityLabel={L.tr(t.title)} onPress={() => app.push(t.plus!)} style={{ width: 54, height: 46, borderRadius: 10, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="plus" size={26} color={C.white} stroke={2.4} />
                </Pressable>
              </View>
            );
          }
          const on = t.id === cur.id;
          return (
            <Pressable key={t.id} onPress={() => app.setTab(t.id)} style={{ flex: 1, alignItems: 'center', gap: 2, paddingVertical: 2 }}>
              <View>
                <Icon name={t.icon} size={23} color={on ? C.red : C.sub} />
                {t.id === 'chats' && unread ? <View style={{ position: 'absolute', top: -2, right: -6, width: 9, height: 9, borderRadius: 5, backgroundColor: C.red }} /> : null}
              </View>
              <T size={12} w={on ? 'b' : 'r'} color={on ? C.red : C.sub} center lh={16}>
                {L.tr(t.title)}
              </T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function useAppSafe() {
  const c = React.useContext(Ctx);
  if (!c) throw new Error('ctx');
  return c;
}

// ---------- TEST payment sheet (no real gateway) ----------
function TestPaySheet({ req, onDone }: { req: PayRequest; onDone: (ok: boolean) => void }) {
  const app = useAppSafe();
  const L = makeL(app.session.lang);
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState<null | boolean>(null);
  const finish = (ok: boolean) => {
    setBusy(ok);
    setTimeout(() => onDone(ok), 650);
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
          <View style={{ backgroundColor: C.red, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 2 }}>
            <T size={13} w="b" color={C.white} center>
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
        <View style={{ backgroundColor: C.notice, borderRadius: 10, padding: 12, marginTop: 12 }}>
          <T size={14}>{L.t('testSheetNote')}</T>
        </View>
        <View style={{ flexDirection: L.row, gap: 12, marginTop: 18 }}>
          <Btn flex v="outline" title={L.t('fail')} onPress={() => finish(false)} busy={busy === false} disabled={busy === true} />
          <Btn flex v="red" title={L.t('success')} onPress={() => finish(true)} busy={busy === true} disabled={busy === false} />
        </View>
      </View>
    </View>
  );
}
