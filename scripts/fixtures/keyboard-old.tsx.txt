/**
 * Keyboard on every screen:
 * - a "Done" bar sits right on top of the keyboard (also for number keyboards),
 * - pages and popups move up exactly above that bar (no empty gap),
 * - tapping outside a field or scrolling closes the keyboard,
 * - photo buttons close the keyboard first, then open the picker.
 */
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Keyboard, Platform, Pressable, Text, View } from 'react-native';
import { C, F } from '../theme';

type KS = { shown: boolean; top: number; height: number };
let ks: KS = { shown: false, top: 0, height: 0 };
// Web preview only: ?kb=330 pictures a keyboard of that height (to check that windows and forms move above it).
const previewKb = Platform.OS === 'web' && typeof window !== 'undefined' ? Number(new URLSearchParams(window.location.search).get('kb')) || 0 : 0;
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

/** Tapping anywhere that is not a field or a button closes the keyboard. */
export const closeOnTap = Platform.OS === 'web' ? {} : { onStartShouldSetResponder: () => {
  if (ks.shown) Keyboard.dismiss();
  return false;
} };
