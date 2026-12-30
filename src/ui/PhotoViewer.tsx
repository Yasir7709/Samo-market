/**
 * Full-screen photos (posts, chat and tickets), like WhatsApp:
 * - black screen; the whole photo is visible first (fitted, never cut or stretched);
 * - pinch zooms smoothly 1x–4x around the fingers; zooming out stops at 1x and centers the photo;
 * - double tap zooms to 2.5x (at the tapped point), double tap again returns to 1x;
 * - zoomed: one finger moves the photo, never past its edges;
 * - at 1x: slide up or down to close (the photo follows the finger and the black fades; a small slide comes back),
 *   slide left or right for the next photo (the zoom resets when the photo changes);
 * - the "x" and "1 / 3" stay readable on top.
 * Gestures: react-native-gesture-handler + react-native-reanimated (the versions made for Expo SDK 54).
 */
import React, { useEffect, useState } from 'react';
import { Image, Platform, Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { picResolvers, picUri } from '../core/pics';
import { Icon } from './Icon';
import { Pic, T } from './kit';
import { clampShift, clampZoom, DOUBLE_TAP_ZOOM, fadeFor, fitSize, MIN_ZOOM, pageStep, shouldClose, zoomAround } from './zoomMath';

const SPRING = { damping: 22, stiffness: 220, mass: 0.6 };

/** The real address of a photo (private chat and ticket photos get a temporary link first). */
function useUri(pic: string | undefined) {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    setUri(null);
    if (!pic || pic.startsWith('art:')) return;
    const kind = pic.startsWith('chat:') ? 'chat' : pic.startsWith('ticket:') ? 'ticket' : null;
    if (kind) {
      const get = picResolvers[kind];
      if (get) get(pic.slice(kind.length + 1)).then((u) => on && setUri(u), () => {});
    } else setUri(picUri(pic));
    return () => { on = false; };
  }, [pic]);
  return uri;
}
function useImageSize(uri: string | null) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    let on = true;
    setSize(null);
    if (uri) Image.getSize(uri, (w, h) => on && setSize({ w, h }), () => on && setSize({ w: 1, h: 1 }));
    return () => { on = false; };
  }, [uri]);
  return size;
}

/** One photo, fitted inside the screen at 1x, on black. */
function Slide({ pic, viewW, viewH, onSize }: { pic: string; viewW: number; viewH: number; onSize?: (s: { w: number; h: number }) => void }) {
  const uri = useUri(pic);
  const size = useImageSize(uri);
  const isArt = pic.startsWith('art:');
  const fit = isArt ? { w: Math.min(viewW, viewH), h: Math.min(viewW, viewH) } : size ? fitSize(size.w, size.h, viewW, viewH) : null;
  useEffect(() => {
    if (fit && onSize) onSize(fit);
  }, [fit?.w, fit?.h]);
  if (!fit) return <View style={{ width: viewW, height: viewH, backgroundColor: '#000' }} />;
  return (
    <View style={{ width: viewW, height: viewH, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' }}>
      {isArt ? <Pic pic={pic} w={fit.w} h={fit.h} contain style={{ backgroundColor: '#000' }} /> : <Image source={{ uri: uri! }} style={{ width: fit.w, height: fit.h }} resizeMode="contain" />}
    </View>
  );
}

export function PhotoViewer({ pics, start = 0, onClose, width, height }: { pics: string[]; start?: number; onClose: () => void; width: number; height: number }) {
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(Math.max(0, Math.min(start, pics.length - 1)));
  const [box, setBox] = useState({ w: width, h: height });
  const W = box.w;
  const H = box.h;

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const savedTx = useSharedValue(0);
  const savedTy = useSharedValue(0);
  const fitW = useSharedValue(W);
  const fitH = useSharedValue(H);
  const dragY = useSharedValue(0); // at 1x: sliding to close
  const pageX = useSharedValue(0); // at 1x: sliding to the next photo
  const mode = useSharedValue<0 | 1 | 2>(0); // 0 undecided, 1 close (vertical), 2 page (horizontal)
  const focalX = useSharedValue(0);
  const focalY = useSharedValue(0);
  const last = pics.length - 1;

  const resetZoom = () => {
    'worklet';
    scale.value = withTiming(1, { duration: 180 });
    savedScale.value = 1;
    tx.value = withTiming(0, { duration: 180 });
    ty.value = withTiming(0, { duration: 180 });
    savedTx.value = 0;
    savedTy.value = 0;
  };
  const changeTo = (i: number) => {
    setIndex(i);
  };
  // Website: ← and → change the photo, Esc closes (mouse users cannot swipe).
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const key = (e: any) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft' && index > 0) changeTo(index - 1);
      else if (e.key === 'ArrowRight' && index < pics.length - 1) changeTo(index + 1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [index, pics.length]);
  // A new photo: zoom back to 1x, centered.
  useEffect(() => {
    scale.value = 1;
    savedScale.value = 1;
    tx.value = 0;
    ty.value = 0;
    savedTx.value = 0;
    savedTy.value = 0;
    pageX.value = 0;
    dragY.value = 0;
  }, [index]);

  const pinch = Gesture.Pinch()
    .onStart((e) => {
      savedScale.value = scale.value;
      savedTx.value = tx.value;
      savedTy.value = ty.value;
      focalX.value = e.focalX - W / 2;
      focalY.value = e.focalY - H / 2;
    })
    .onUpdate((e) => {
      const next = Math.max(0.85, Math.min(4.4, savedScale.value * e.scale)); // a little give at the ends
      tx.value = zoomAround(savedTx.value, focalX.value, savedScale.value, next);
      ty.value = zoomAround(savedTy.value, focalY.value, savedScale.value, next);
      scale.value = next;
    })
    .onEnd(() => {
      const s = clampZoom(scale.value);
      if (s <= MIN_ZOOM + 0.01) {
        resetZoom();
        return;
      }
      scale.value = withSpring(s, SPRING);
      savedScale.value = s;
      const x = clampShift(tx.value, fitW.value, W, s);
      const y = clampShift(ty.value, fitH.value, H, s);
      tx.value = withSpring(x, SPRING);
      ty.value = withSpring(y, SPRING);
      savedTx.value = x;
      savedTy.value = y;
    });

  const pan = Gesture.Pan()
    .maxPointers(1)
    .onStart(() => {
      savedTx.value = tx.value;
      savedTy.value = ty.value;
      mode.value = 0;
    })
    .onUpdate((e) => {
      if (scale.value > 1.01) {
        // Zoomed: move the photo, but never past its edges.
        tx.value = clampShift(savedTx.value + e.translationX, fitW.value, W, scale.value);
        ty.value = clampShift(savedTy.value + e.translationY, fitH.value, H, scale.value);
        return;
      }
      if (mode.value === 0 && (Math.abs(e.translationX) > 8 || Math.abs(e.translationY) > 8)) {
        mode.value = Math.abs(e.translationY) > Math.abs(e.translationX) ? 1 : 2;
      }
      if (mode.value === 1) dragY.value = e.translationY;
      if (mode.value === 2) {
        const atEnd = (index === 0 && e.translationX > 0) || (index === last && e.translationX < 0);
        pageX.value = atEnd ? e.translationX * 0.3 : e.translationX;
      }
    })
    .onEnd((e) => {
      if (scale.value > 1.01) {
        savedTx.value = tx.value;
        savedTy.value = ty.value;
        return;
      }
      if (mode.value === 1) {
        if (shouldClose(dragY.value, e.velocityY, H)) {
          dragY.value = withTiming(dragY.value > 0 ? H : -H, { duration: 160 }, () => runOnJS(onClose)());
        } else dragY.value = withSpring(0, SPRING);
      } else if (mode.value === 2) {
        const step = pageStep(pageX.value, e.velocityX, W);
        const to = index + step;
        if (step !== 0 && to >= 0 && to <= last) {
          pageX.value = withTiming(-step * W, { duration: 180 }, () => runOnJS(changeTo)(to));
        } else pageX.value = withSpring(0, SPRING);
      }
      mode.value = 0;
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDuration(300)
    .onEnd((e) => {
      if (scale.value > 1.01) {
        resetZoom();
        return;
      }
      const s = DOUBLE_TAP_ZOOM;
      const x = clampShift(zoomAround(0, e.x - W / 2, 1, s), fitW.value, W, s);
      const y = clampShift(zoomAround(0, e.y - H / 2, 1, s), fitH.value, H, s);
      scale.value = withSpring(s, SPRING);
      tx.value = withSpring(x, SPRING);
      ty.value = withSpring(y, SPRING);
      savedScale.value = s;
      savedTx.value = x;
      savedTy.value = y;
    });

  const gesture = Gesture.Simultaneous(pinch, pan, doubleTap);

  const bg = useAnimatedStyle(() => ({ opacity: fadeFor(dragY.value, H) }));
  const row = useAnimatedStyle(() => ({ transform: [{ translateX: -W + pageX.value }] }));
  const photo = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value }, { translateY: ty.value + dragY.value }, { scale: scale.value }] }));
  const neighbors = useAnimatedStyle(() => ({ opacity: scale.value > 1.01 ? 0 : 1 }));

  const slot = (i: number) => (i >= 0 && i <= last ? pics[i] : null);
  return (
    <View
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, zIndex: 300, elevation: 30, overflow: 'hidden' }}
    >
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: '#000' }, bg]} />
      <GestureDetector gesture={gesture}>
        <Animated.View style={[{ flexDirection: 'row', width: W * 3, height: H }, row]}>
          <Animated.View style={[{ width: W, height: H }, neighbors]}>{slot(index - 1) ? <Slide pic={slot(index - 1)!} viewW={W} viewH={H} /> : null}</Animated.View>
          <Animated.View style={[{ width: W, height: H }, photo]}>
            <Slide key={pics[index] + index} pic={pics[index]} viewW={W} viewH={H} onSize={(sz) => { fitW.value = sz.w; fitH.value = sz.h; }} />
          </Animated.View>
          <Animated.View style={[{ width: W, height: H }, neighbors]}>{slot(index + 1) ? <Slide pic={slot(index + 1)!} viewW={W} viewH={H} /> : null}</Animated.View>
        </Animated.View>
      </GestureDetector>
      {Platform.OS === 'web' && index > 0 ? (
        <Pressable accessibilityRole="button" accessibilityLabel="‹" onPress={() => changeTo(index - 1)} style={{ position: 'absolute', left: 12, top: '50%', marginTop: -22, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.55)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center' } as any}>
          <Icon name="back" size={22} color="#FFFFFF" stroke={2.4} />
        </Pressable>
      ) : null}
      {Platform.OS === 'web' && index < pics.length - 1 ? (
        <Pressable accessibilityRole="button" accessibilityLabel="›" onPress={() => changeTo(index + 1)} style={{ position: 'absolute', right: 12, top: '50%', marginTop: -22, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.55)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center' } as any}>
          <Icon name="forward" size={22} color="#FFFFFF" stroke={2.4} />
        </Pressable>
      ) : null}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 10, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 4, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' }}>
          <T size={14} w="b" color="#FFFFFF" center>
            {`${index + 1} / ${pics.length}`}
          </T>
        </View>
        <Pressable accessibilityLabel="Close" onPress={onClose} hitSlop={12} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.55)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="x" size={22} color="#FFFFFF" stroke={2.4} />
        </Pressable>
      </View>
    </View>
  );
}
