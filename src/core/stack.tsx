/**
 * Page motion like a professional iPhone app (react-native-reanimated + gesture handler):
 * - Opening a page slides it in from the right in English and from the left in Arabic, while the page behind moves
 *   slightly back and dims a little; Back plays the same motion in reverse (about 300 ms, soft slow-down).
 * - Swipe from the edge to go back (left edge in English, right edge in Arabic): the page follows the finger and the
 *   swipe is cancelled if it is let go early.
 * - The new-post page slides up from the bottom.
 * - Pages under the one behind are kept (scroll position and typed text stay) but not drawn.
 * - The iPhone's "Reduce Motion" setting: pages appear without sliding.
 * No white or black flash: every page has the theme's page colour behind it.
 */
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { C } from '../theme';

export const MOTION_MS = 300;
const EASE = Easing.out(Easing.cubic);
const VERTICAL = new Set(['postEdit']);

// The single-page web preview (used for screenshots) shows pages without motion.
// (?motion=1 keeps the motion on in the preview, for the tests of opening and closing pages.)
let reduceMotion = Platform.OS === 'web' && typeof window !== 'undefined' && /single/.test(window.location?.search ?? '') && !/motion=1/.test(window.location?.search ?? '');
const previewNoMotion = reduceMotion;
AccessibilityInfo?.isReduceMotionEnabled?.().then((v) => { reduceMotion = previewNoMotion || !!v; }).catch(() => {});
try { AccessibilityInfo?.addEventListener?.('reduceMotionChanged', (v: boolean) => { reduceMotion = previewNoMotion || !!v; }); } catch { /* web */ }
export const motionReduced = () => reduceMotion;
/** false inside a page that is closing (playing its slide-out): it must not load, mark chats as read or run timers. */
export const PageActiveCtx = createContext(true);
export const usePageActive = () => useContext(PageActiveCtx);
/** 0 = the page on top. */
export const PageDepthCtx = createContext(0);
/** true for the page on top that is not closing (only it may change the status bar). */
export function usePageOnTop() {
  const depth = useContext(PageDepthCtx);
  const active = useContext(PageActiveCtx);
  return depth === 0 && active;
}
/** The page's shadow only while it is moving (never on a page that stands still or is fully outside the screen). */
export const SHADOW_LIGHT = 0.12;
export const SHADOW_DARK = 0.5;
/** Pages closed by a swipe already slid out (no second slide-out). */
export const skipClose = new Set<string>();

type PageProps = {
  routeKey: string; name: string; index: number; depth: number; width: number; height: number; rtl: boolean; top: number;
  onBack: () => void; children: React.ReactNode;
};

/** One page in the stack. depth: 0 = the page on top, 1 = the page behind it, 2+ = kept but not drawn. */
export function StackPage({ routeKey, name, index, depth, width, height, rtl, top, onBack, children }: PageProps) {
  const dir = rtl ? -1 : 1;
  const vertical = VERTICAL.has(name);
  const first = index === 0;
  // Slide in when the page is first shown (not for the first page of the app).
  const x = useSharedValue(first || reduceMotion ? 0 : vertical ? 0 : dir * width);
  const y = useSharedValue(first || reduceMotion || !vertical ? 0 : height);
  const behind = useSharedValue(0); // 0 = on top, 1 = behind another page
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (first) return;
    x.value = withTiming(0, { duration: reduceMotion ? 0 : MOTION_MS, easing: EASE });
    y.value = withTiming(0, { duration: reduceMotion ? 0 : MOTION_MS, easing: EASE });
  }, []);
  useEffect(() => {
    behind.value = withTiming(depth >= 1 ? 1 : 0, { duration: reduceMotion ? 0 : MOTION_MS, easing: EASE });
  }, [depth >= 1]);
  const shadowMax = C.dark ? SHADOW_DARK : SHADOW_LIGHT;
  const style = useAnimatedStyle(() => {
    const moving = x.value !== 0 || y.value !== 0;
    const outside = Math.abs(x.value) >= width - 1 || y.value >= height - 1;
    return {
      transform: [{ translateX: x.value + behind.value * -dir * width * 0.28 }, { translateY: y.value }],
      shadowOpacity: depth === 0 && moving && !outside ? shadowMax : 0,
    };
  });
  const shade = useAnimatedStyle(() => ({ opacity: behind.value * 0.12 }));

  // Swipe from the edge to go back (the page follows the finger; let go early = cancelled).
  const gone = () => { setLeaving(true); skipClose.add(routeKey); onBack(); };
  const swipe = Gesture.Pan()
    .enabled(depth === 0 && !first && !vertical && Platform.OS !== 'web')
    .hitSlop(rtl ? { right: 0, width: 28 } : { left: 0, width: 28 })
    .activeOffsetX(rtl ? [-12, 1000] : [-1000, 12])
    .failOffsetY([-20, 20])
    .onUpdate((e) => {
      const t = e.translationX * dir;
      x.value = Math.max(0, t) * dir;
    })
    .onEnd((e) => {
      const t = e.translationX * dir;
      const v = e.velocityX * dir;
      if (t > width * 0.35 || v > 800) {
        x.value = withTiming(dir * width, { duration: 200, easing: EASE }, () => runOnJS(gone)());
      } else {
        x.value = withTiming(0, { duration: 200, easing: EASE });
      }
    });

  if (depth >= 2 && !leaving) {
    // Kept (scroll position and typed text stay) but not drawn.
    return <View style={{ position: 'absolute', left: 0, right: 0, top, bottom: 0, display: 'none' }}><PageDepthCtx.Provider value={depth}>{children}</PageDepthCtx.Provider></View>;
  }
  return (
    <GestureDetector gesture={swipe}>
      <Animated.View nativeID={`stack-page-${depth}`} style={[{ position: 'absolute', left: 0, right: 0, top, bottom: 0, backgroundColor: C.bg }, depth === 0 ? { zIndex: 2, shadowColor: '#000', shadowRadius: 12, shadowOffset: { width: -dir * 2, height: 0 } } : { zIndex: 1 }, style]} pointerEvents={depth === 0 ? 'auto' : 'none'}>
        <PageDepthCtx.Provider value={depth}>{children}</PageDepthCtx.Provider>
        {depth >= 1 ? <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#000' }, shade]} /> : null}
      </Animated.View>
    </GestureDetector>
  );
}

/**
 * A page that is closing plays its slide-out before it is removed (Back, or a page replaced by another).
 * Shell keeps a closing route for MOTION_MS, then drops it.
 */
export function useClosing<T extends { key: string }>(stack: T[]) {
  const [closing, setClosing] = useState<T[]>([]);
  const prev = useRef<T[]>(stack);
  // One timer per closed page: every closed page is removed after its own slide-out, even if other pages open or close
  // meanwhile. The timers are cleared only when the whole app view is removed.
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => () => { timers.current.forEach((t) => clearTimeout(t)); timers.current.clear(); }, []);
  useEffect(() => {
    const gone = prev.current.filter((r) => !stack.some((s) => s.key === r.key));
    const topWasRemoved = gone.length && prev.current[prev.current.length - 1] && !stack.some((s) => s.key === prev.current[prev.current.length - 1].key);
    prev.current = stack;
    // A page that comes back (same key) is not closing any more.
    setClosing((c) => (c.some((x) => stack.some((s) => s.key === x.key)) ? c.filter((x) => !stack.some((s) => s.key === x.key)) : c));
    if (!topWasRemoved || reduceMotion || stack.length === 0) return;
    const top = gone[gone.length - 1];
    if (skipClose.has(top.key)) { skipClose.delete(top.key); return; }
    setClosing((c) => [...c.filter((x) => x.key !== top.key), top]);
    const old = timers.current.get(top.key);
    if (old) clearTimeout(old);
    timers.current.set(top.key, setTimeout(() => {
      timers.current.delete(top.key);
      setClosing((c) => c.filter((x) => x.key !== top.key));
    }, MOTION_MS + 20));
  }, [stack]);
  return closing;
}

/** The slide-out of a page that was just closed (drawn above the page that comes back). */
export function ClosingPage({ name, width, height, rtl, top, children }: { name: string; width: number; height: number; rtl: boolean; top: number; children: React.ReactNode }) {
  const dir = rtl ? -1 : 1;
  const vertical = VERTICAL.has(name);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  useEffect(() => {
    if (vertical) y.value = withTiming(height, { duration: MOTION_MS, easing: EASE });
    else x.value = withTiming(dir * width, { duration: MOTION_MS, easing: EASE });
  }, []);
  const shadowMax = C.dark ? SHADOW_DARK : SHADOW_LIGHT;
  const style = useAnimatedStyle(() => {
    const outside = Math.abs(x.value) >= width - 1 || y.value >= height - 1;
    return { transform: [{ translateX: x.value }, { translateY: y.value }], shadowOpacity: outside ? 0 : shadowMax, opacity: outside ? 0 : 1 };
  });
  return (
    <Animated.View nativeID="closing-page" pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, top, bottom: 0, zIndex: 3, backgroundColor: C.bg, shadowColor: '#000', shadowRadius: 12, shadowOffset: { width: -dir * 2, height: 0 } }, style]}>
      <PageActiveCtx.Provider value={false}>{children}</PageActiveCtx.Provider>
    </Animated.View>
  );
}
