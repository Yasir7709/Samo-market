/**
 * Photos while adding a post or product: a round "x" on the top corner of each photo, the first one shows "Main",
 * and photos can be dragged to a new place (hold a photo, then move it).
 */
import React, { useRef, useState } from 'react';
import { Animated, GestureResponderEvent, Pressable, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { C } from '../theme';
import { Icon } from './Icon';
import { dismissThen } from './keyboard';
import { Pic, T } from './kit';

const GAP = 12;
const LABEL_H = 24;

export function PhotoGrid({ pics, onChange, max, onAdd, size = 100 }: { pics: string[]; onChange: (p: string[]) => void; max: number; onAdd: () => void; size?: number }) {
  const L = useL();
  const [w, setW] = useState(0);
  const cols = Math.max(1, Math.floor((w + GAP) / (size + GAP)));
  const rowH = size + LABEL_H + GAP;
  // Where tile i sits inside the grid; in Arabic the grid fills from the right.
  const spot = (i: number) => {
    const r = Math.floor(i / cols);
    const c = i % cols;
    return { left: L.rtl ? w - (c + 1) * size - c * GAP : c * (size + GAP), top: r * rowH + 8 };
  };
  const indexAt = (x: number, y: number) => {
    const r = Math.max(0, Math.floor(y / rowH));
    const c = Math.max(0, Math.min(cols - 1, Math.floor((L.rtl ? w - x : x) / (size + GAP))));
    return Math.max(0, Math.min(pics.length - 1, r * cols + c));
  };
  const move = (from: number, to: number) => {
    if (from === to) return;
    const a = pics.slice();
    const [x] = a.splice(from, 1);
    a.splice(to, 0, x);
    onChange(a);
  };
  const rows = Math.max(1, Math.ceil((pics.length + (pics.length < max ? 1 : 0)) / cols));
  return (
    <View>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: rows * rowH + 8 }}>
        {w ? pics.map((p, i) => (
          <Tile key={`${p}-${i}`} pic={p} i={i} all={pics} size={size} at={spot(i)} onRemove={() => onChange(pics.filter((_, j) => j !== i))} onDrop={(x, y) => move(i, indexAt(x, y))} />
        )) : null}
        {w && pics.length < max ? (
          <Pressable
            accessibilityLabel={L.t('addPhoto')}
            onPress={() => dismissThen(onAdd)}
            style={{ position: 'absolute', ...spot(pics.length), width: size, height: size, borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.primary, alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: C.card }}
          >
            <Icon name="camera" size={24} color={C.primary} />
            <T size={12} w="s" color={C.primary} center lh={15}>{L.t('addPhoto')}</T>
          </Pressable>
        ) : null}
      </View>
      <T size={12} color={C.sub}>{`${pics.length}/${max}${pics.length > 1 ? ' · ' + L.t('dragToReorder') : ''}`}</T>
    </View>
  );
}

function Tile({ pic, i, all, size, at, onRemove, onDrop }: { pic: string; i: number; all: string[]; size: number; at: { left: number; top: number }; onRemove: () => void; onDrop: (x: number, y: number) => void }) {
  const app = useApp();
  const L = useL();
  const pos = useRef(new Animated.ValueXY()).current;
  const [dragging, setDragging] = useState(false);
  const g = useRef({ dragging: false, moved: false, x0: 0, y0: 0, dx: 0, dy: 0, timer: null as ReturnType<typeof setTimeout> | null });
  const stopTimer = () => {
    if (g.current.timer) clearTimeout(g.current.timer);
    g.current.timer = null;
  };
  const reset = () => {
    stopTimer();
    g.current.dragging = false;
    setDragging(false);
    pos.setValue({ x: 0, y: 0 });
  };
  return (
    <Animated.View
      style={{ position: 'absolute', left: at.left, top: at.top, width: size, zIndex: dragging ? 10 : 1, transform: pos.getTranslateTransform(), opacity: dragging ? 0.92 : 1 }}
      onStartShouldSetResponder={() => true}
      onResponderTerminationRequest={() => !g.current.dragging}
      onResponderGrant={(e: GestureResponderEvent) => {
        Object.assign(g.current, { moved: false, x0: e.nativeEvent.pageX, y0: e.nativeEvent.pageY, dx: 0, dy: 0 });
        g.current.timer = setTimeout(() => {
          g.current.dragging = true;
          setDragging(true);
        }, 260);
      }}
      onResponderMove={(e: GestureResponderEvent) => {
        const dx = e.nativeEvent.pageX - g.current.x0;
        const dy = e.nativeEvent.pageY - g.current.y0;
        if (!g.current.dragging) {
          if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
            g.current.moved = true;
            stopTimer();
          }
          return;
        }
        g.current.dx = dx;
        g.current.dy = dy;
        pos.setValue({ x: dx, y: dy });
      }}
      onResponderRelease={() => {
        stopTimer();
        if (g.current.dragging) {
          const { dx, dy } = g.current;
          reset();
          onDrop(at.left + dx + size / 2, at.top + dy + size / 2);
        } else if (!g.current.moved) app.viewPhotos(all, i);
      }}
      onResponderTerminate={reset}
    >
      <Pic pic={pic} w={size} h={size} radius={12} style={dragging ? { borderWidth: 2, borderColor: C.primary } : undefined} />
      <Pressable
        accessibilityLabel={L.t('removePhoto')}
        onPress={onRemove}
        hitSlop={8}
        style={{ position: 'absolute', top: -8, [L.rtl ? 'left' : 'right']: -8, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(28,30,22,0.88)', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.white } as any}
      >
        <Icon name="x" size={15} color={C.white} stroke={2.6} />
      </Pressable>
      <View style={{ height: LABEL_H, justifyContent: 'center' }}>
        {i === 0 ? (
          <View style={{ alignSelf: 'center', backgroundColor: C.primary, borderRadius: 8, paddingHorizontal: 8, marginTop: 3 }}>
            <T size={12} w="b" color={C.white} center lh={18}>{L.t('mainPhoto')}</T>
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
}
