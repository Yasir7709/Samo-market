import React, { useMemo, useRef, useState } from 'react';
import { Animated, GestureResponderEvent, PanResponder, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from './Icon';
import { Pic, T } from './kit';

const dist = (e: GestureResponderEvent) => {
  const [a, b] = e.nativeEvent.touches;
  return a && b ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0;
};

/** Full-screen photos: pinch to zoom freely, double tap to zoom, drag while zoomed, swipe between photos, swipe down or X to close, "2 / 6" counter. */
export function PhotoViewer({ pics, start = 0, onClose, width, height }: { pics: string[]; start?: number; onClose: () => void; width: number; height: number }) {
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(Math.min(start, pics.length - 1));
  // The real size of the screen area (so the photo is never cut, whatever the phone size).
  const [box, setBox] = useState({ w: width, h: height });
  const scale = useRef(new Animated.Value(1)).current;
  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;
  const g = useRef({ scale: 1, x: 0, y: 0, startDist: 0, startScale: 1, lastTap: 0, pinching: false }).current;

  const reset = (animated = true) => {
    g.scale = 1;
    g.x = 0;
    g.y = 0;
    if (animated) Animated.parallel([Animated.spring(scale, { toValue: 1, useNativeDriver: false }), Animated.spring(tx, { toValue: 0, useNativeDriver: false }), Animated.spring(ty, { toValue: 0, useNativeDriver: false })]).start();
    else {
      scale.setValue(1);
      tx.setValue(0);
      ty.setValue(0);
    }
  };
  const go = (to: number) => {
    if (to < 0 || to >= pics.length) return reset();
    reset(false);
    setIndex(to);
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          g.pinching = e.nativeEvent.touches.length >= 2;
          g.startDist = dist(e);
          g.startScale = g.scale;
        },
        onPanResponderMove: (e, s) => {
          if (e.nativeEvent.touches.length >= 2) {
            if (!g.pinching) {
              g.pinching = true;
              g.startDist = dist(e);
              g.startScale = g.scale;
            }
            const d = dist(e);
            if (g.startDist > 0) {
              const next = Math.max(1, Math.min(6, (g.startScale * d) / g.startDist));
              g.scale = next;
              scale.setValue(next);
            }
            return;
          }
          if (g.pinching) return;
          if (g.scale > 1) {
            tx.setValue(g.x + s.dx);
            ty.setValue(g.y + s.dy);
          } else if (Math.abs(s.dy) > Math.abs(s.dx)) {
            ty.setValue(Math.max(0, s.dy));
          } else {
            tx.setValue(s.dx);
          }
        },
        onPanResponderRelease: (_e, s) => {
          if (g.pinching) {
            g.pinching = false;
            if (g.scale <= 1.02) reset();
            return;
          }
          const tap = Math.abs(s.dx) < 6 && Math.abs(s.dy) < 6;
          if (tap) {
            const now = Date.now();
            if (now - g.lastTap < 280) {
              g.lastTap = 0;
              if (g.scale > 1) reset();
              else {
                g.scale = 2.5;
                Animated.spring(scale, { toValue: 2.5, useNativeDriver: false }).start();
              }
            } else g.lastTap = now;
            return;
          }
          if (g.scale > 1) {
            g.x += s.dx;
            g.y += s.dy;
            return;
          }
          if (s.dy > 110 && Math.abs(s.dy) > Math.abs(s.dx)) return onClose();
          if (s.dx < -60) return go(index + 1);
          if (s.dx > 60) return go(index - 1);
          reset();
        },
      }),
    [index, pics.length],
  );

  return (
    <View onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, zIndex: 300, elevation: 30, backgroundColor: '#000' }}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} {...responder.panHandlers}>
        <Animated.View style={{ width: box.w, height: Math.max(200, box.h - insets.top - insets.bottom - 70), transform: [{ translateX: tx }, { translateY: ty }, { scale }] }}>
          <Pic pic={pics[index]} w="100%" h="100%" contain />
        </Animated.View>
      </View>
      <View style={{ position: 'absolute', top: insets.top + 10, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 3 }}>
          <T size={14} w="b" color="#FFFFFF" center>
            {`${index + 1} / ${pics.length}`}
          </T>
        </View>
        <Pressable accessibilityLabel="Close" onPress={onClose} hitSlop={12} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="x" size={22} color="#FFFFFF" stroke={2.4} />
        </Pressable>
      </View>
    </View>
  );
}
