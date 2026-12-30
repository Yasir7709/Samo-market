/**
 * Keyboard on every screen:
 * - a "Done" bar sits right on top of the keyboard (also for number keyboards),
 * - pages and popups move up exactly above that bar (no empty gap),
 * - tapping outside a field or scrolling closes the keyboard (never a tap, double tap or long press inside a field),
 * - photo buttons close the keyboard first, then open the picker.
 */
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Keyboard, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { C, F } from '../theme';
import { previewQuery } from '../core/site';

type KS = { shown: boolean; top: number; height: number };
let ks: KS = { shown: false, top: 0, height: 0 };
// Web preview only: ?kb=330 pictures a keyboard of that height (to check that windows and forms move above it).
const previewKb = Platform.OS === 'web' && typeof window !== 'undefined' ? Number(previewQuery().get('kb')) || 0 : 0; // not on the public website
if (previewKb) ks = { shown: true, top: window.innerHeight - previewKb, height: previewKb };
const subs = new Set<() => void>();
let started = false;
function start() {
  if (started || Platform.OS === 'web') return;
  started = true;
  const show = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
  const hide = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
  const set = (n: KS) => {
    ks = n;
    subs.forEach((f) => f());
  };
  Keyboard.addListener(show, (e) => set({ shown: true, top: e.endCoordinates.screenY, height: e.endCoordinates.height }));
  if (Platform.OS === 'ios') Keyboard.addListener('keyboardWillChangeFrame', (e) => ks.shown && set({ shown: true, top: e.endCoordinates.screenY, height: e.endCoordinates.height }));
  Keyboard.addListener(hide, () => set({ shown: false, top: 0, height: 0 }));
}
export function useKeyboard(): KS {
  start();
  return useSyncExternalStore((f) => {
    subs.add(f);
    return () => subs.delete(f);
  }, () => ks, () => ks);
}

export const DONE_H = 44;

/** Closes the keyboard, then runs fn (after the keyboard has gone, so the picker opens cleanly). */
export function dismissThen(fn: () => void) {
  const open = Platform.OS !== 'web' && (ks.shown || (Keyboard as any).isVisible?.());
  Keyboard.dismiss();
  if (open) setTimeout(fn, 280);
  else fn();
}

/**
 * Space to keep free at the bottom of a box so its content ends just above the Done bar.
 * Works whether or not the system already made the window smaller (Android) — we measure where the box ends.
 */
export function useKbInset() {
  const k = useKeyboard();
  const ref = useRef<View>(null);
  const [pad, setPad] = useState(0);
  const measure = useCallback(() => {
    if (!k.shown) return setPad(0);
    ref.current?.measureInWindow((_x, y, _w, h) => {
      const bottom = y + h;
      setPad(Math.max(0, bottom - k.top) + DONE_H);
    });
  }, [k.shown, k.top]);
  useEffect(() => {
    measure();
  }, [measure]);
  return { ref, pad, onLayout: measure, shown: k.shown };
}

/** The bar with "Done" on top of the keyboard (one for the whole app). */
export function DoneBar({ label, rtl }: { label: string; rtl: boolean }) {
  const { ref, pad, onLayout, shown } = useKbInset();
  return (
    <View ref={ref} onLayout={onLayout} pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 120 }}>
      {previewKb ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: previewKb, backgroundColor: C.dark ? C.tab : C.dim }} /> : null}
      {shown && pad ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: pad - DONE_H, height: DONE_H, backgroundColor: C.tab, borderTopWidth: 1, borderTopColor: C.border, flexDirection: rtl ? 'row' : 'row-reverse', alignItems: 'center', paddingHorizontal: 12 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => Keyboard.dismiss()} hitSlop={10} style={{ paddingHorizontal: 14, height: DONE_H, justifyContent: 'center' }}>
            <Text style={{ fontFamily: F.bold, fontSize: 16, color: C.primary }}>{label}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Tapping anywhere that is not a text box or a button closes the keyboard.
 *
 * Why it waits: when a text box is still the touch owner from the tap before, React Native does not ask the box about
 * the next touch, only its parents. So a parent cannot tell from onStartShouldSetResponder alone whether a touch is
 * inside a box. That handler now only notes the touch and returns false (it never closes anything). The decision comes
 * in the parent's onTouchStart, which arrives after the box's own onTouchStart:
 * - every text box (src/ui/TextBox.tsx) marks its own touches, the focused one and any other one;
 * - the touch is also compared with the focused box, measured on screen, with 12 px around it (selection handles);
 * - the touched view being the focused box also counts.
 * Only a touch that is in none of them closes the keyboard. Buttons take the touch themselves, so they are never
 * asked and work with the first tap. Scrolling and "Done" still close the keyboard (ScrollView and DoneBar).
 */
const SLOP = 12;
type TouchEv = { nativeEvent?: any; target?: any };
const touchKey = (e: TouchEv) => {
  const n = e?.nativeEvent ?? {};
  return `${n.timestamp ?? ''}|${n.identifier ?? ''}|${Math.round(n.pageX ?? -1)}|${Math.round(n.pageY ?? -1)}`;
};
let boxTouch = '';
/** Called by every text box from its onTouchStart: this touch started inside a text box. */
export function markBoxTouch(e: TouchEv) {
  boxTouch = touchKey(e);
}
type Rect = { x: number; y: number; w: number; h: number } | null;
type Pending = { key: string; x: number; y: number; onFocused: boolean; rect: Promise<Rect>; decided: boolean };
let pending: Pending | null = null;
const keyboardOpen = () => ks.shown || !!(Keyboard as any).isVisible?.();
const focusedInput = (): any => {
  try { return (TextInput as any).State?.currentlyFocusedInput?.() ?? null; } catch { return null; }
};
function measureRect(v: any): Promise<Rect> {
  return new Promise((resolve) => {
    if (!v || typeof v.measureInWindow !== 'function') return resolve(null);
    const t = setTimeout(() => resolve(null), 250);
    try {
      v.measureInWindow((x: number, y: number, w: number, h: number) => { clearTimeout(t); resolve(w > 0 || h > 0 ? { x, y, w, h } : null); });
    } catch { clearTimeout(t); resolve(null); }
  });
}
const inside = (r: Rect, x: number, y: number) => !!r && x >= r.x - SLOP && x <= r.x + r.w + SLOP && y >= r.y - SLOP && y <= r.y + r.h + SLOP;

/** onStartShouldSetResponder: only notes the touch (and measures the focused box). Never closes, always false. */
function noteTouch(e: TouchEv): boolean {
  if (!keyboardOpen()) return false;
  const n = e?.nativeEvent ?? {};
  const key = touchKey(e);
  if (pending?.key === key) return false; // a second parent asked about the same touch
  const f = focusedInput();
  pending = { key, x: n.pageX ?? -1, y: n.pageY ?? -1, onFocused: !!f && (e?.target === f || n.target === f), rect: measureRect(f), decided: false };
  return false;
}
/** onTouchStart (after the box's own onTouchStart): decides. */
function decideTouch(e: TouchEv) {
  const p = pending;
  if (!p || p.decided || p.key !== touchKey(e)) return;
  p.decided = true;
  pending = null;
  if (boxTouch === p.key || p.onFocused) return; // inside a text box: the keyboard stays
  p.rect.then((r) => {
    if (inside(r, p.x, p.y)) return; // on the focused box or its selection handles
    if (boxTouch === p.key) return; // marked late
    if (keyboardOpen()) Keyboard.dismiss();
  });
}
export const closeOnTap = Platform.OS === 'web' ? {} : { onStartShouldSetResponder: noteTouch, onTouchStart: decideTouch };
