/**
 * The new-alert banner: the person's photo or letter (or an icon for holds, sales, tickets and notices from the team),
 * the name in bold, the message on one line (cut with "…") and the time, on a rounded card with a soft shadow, clear in
 * Light and Dark. It slides down from the top, goes away by itself after about 4 seconds, can be swiped up to close,
 * and tapping it opens the right page. Reduce Motion: it appears and disappears without sliding.
 */
import React, { useEffect, useRef } from 'react';
import { Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeOut, runOnJS, SlideInUp, SlideOutUp, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { motionReduced } from '../core/stack';
import type { Banner } from '../data/alerts';
import { C } from '../theme';
import { Icon, IconName } from './Icon';
import { T } from './kit';
import { UserAvatar } from './UserAvatar';

export const BANNER_MS = 4000;
const ICONS: Record<string, IconName> = { hold: 'clock', sale: 'tag', offer: 'tag', ticket: 'chat', warning: 'info', photo_removed: 'image', suspended: 'shield', post_hidden: 'x', saved_search: 'search', summary: 'bell', other: 'bell', message: 'chat' };

export function AlertBanner({ banner, top, rtl, timeText, onOpen, onClose }: { banner: Banner | null; top: number; rtl: boolean; timeText: string; onOpen: (b: Banner) => void; onClose: () => void }) {
  const dy = useSharedValue(0);
  const timer = useRef<any>(null);
  // Goes away by itself after about 4 seconds (counted again when the banner updates).
  useEffect(() => {
    if (!banner) return;
    dy.value = 0;
    clearTimeout(timer.current);
    timer.current = setTimeout(onClose, BANNER_MS);
    return () => clearTimeout(timer.current);
  }, [banner?.key, banner?.count, banner?.at]);
  const swipe = Gesture.Pan()
    .activeOffsetY([-8, 8])
    .onUpdate((e) => { dy.value = Math.min(0, e.translationY); })
    .onEnd((e) => {
      if (e.translationY < -24 || e.velocityY < -500) { dy.value = withTiming(-140, { duration: 160 }); runOnJS(onClose)(); } else dy.value = withTiming(0, { duration: 160 });
    });
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: dy.value }] }));
  if (!banner) return null;
  const reduce = motionReduced();
  const icon = ICONS[banner.type] ?? 'bell';
  return (
    <Animated.View key={banner.key} entering={reduce ? FadeIn.duration(120) : SlideInUp.duration(260)} exiting={reduce ? FadeOut.duration(120) : SlideOutUp.duration(220)} pointerEvents="box-none" style={{ position: 'absolute', left: 10, right: 10, top, zIndex: 95 }}>
      <GestureDetector gesture={swipe}>
        <Animated.View style={style}>
          <Pressable onPress={() => onOpen(banner)} accessibilityRole="button" accessibilityLabel={`${banner.title}. ${banner.text}`} style={({ pressed }) => ({
            flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 12, backgroundColor: C.sheet, borderRadius: 16, borderWidth: 1, borderColor: C.border,
            paddingHorizontal: 12, paddingVertical: 10, opacity: pressed ? 0.92 : 1,
            shadowColor: '#000', shadowOpacity: C.dark ? 0.5 : 0.16, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 8,
          })}>
            {banner.userId ? <UserAvatar userId={banner.userId} name={banner.title} size={40} /> : (
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: banner.type === 'warning' || banner.type === 'suspended' ? C.errBg : C.selBg, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={icon} size={20} color={banner.type === 'warning' || banner.type === 'suspended' ? C.brown : C.primary} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <T size={15} w="b" lines={1} auto>{banner.title}</T>
              <T size={14} color={C.sub} lines={1} auto>{banner.text}</T>
            </View>
            <T size={12} color={C.sub}>{timeText}</T>
          </Pressable>
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}
