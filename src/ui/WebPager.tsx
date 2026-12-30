/**
 * Website only: photo slides (a post's photos) can be swiped with a finger, but not with a mouse. Two round arrow buttons
 * on the sides go to the previous and next photo (mouse and touch). Nothing is drawn in the iPhone or Android app.
 */
import React from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { Icon } from './Icon';
import { C } from '../theme';

export const showWebArrows = (count: number) => Platform.OS === 'web' && count > 1;
/** Which photo shows after moving by `step` (never past the first or the last). */
export const pagerTarget = (page: number, step: number, count: number) => Math.max(0, Math.min(count - 1, page + step));

export function WebPagerArrows({ count, page, width, scrollRef, onPage, labels }: {
  count: number; page: number; width: number; scrollRef: React.RefObject<ScrollView | null>; onPage: (p: number) => void; labels: { prev: string; next: string };
}) {
  if (!showWebArrows(count) || !width) return null;
  const go = (step: number) => {
    const to = pagerTarget(page, step, count);
    scrollRef.current?.scrollTo({ x: to * width, animated: true });
    onPage(to);
  };
  const btn = (side: 'left' | 'right') => {
    const step = side === 'left' ? -1 : 1;
    const off = side === 'left' ? page <= 0 : page >= count - 1;
    if (off) return null;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={side === 'left' ? labels.prev : labels.next}
        onPress={() => go(step)}
        style={({ pressed }) => ({ position: 'absolute', top: '50%', marginTop: -20, [side]: 10, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.5)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)', alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 } as any)}
      >
        <Icon name={side === 'left' ? 'back' : 'forward'} size={20} color={C.white} stroke={2.4} />
      </Pressable>
    );
  };
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>
      {btn('left')}
      {btn('right')}
    </View>
  );
}
