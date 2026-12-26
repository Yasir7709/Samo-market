/**
 * Profile photo: in Me > Edit profile a round photo with "Add photo", "Change photo" and "Remove photo" (completely
 * optional). After taking or choosing a photo, the person moves and zooms it inside a circle; it is then made
 * 400 x 400 px, JPEG, about 40 KB, as a new file (no location or other hidden data) and saved.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { useApp, useL } from '../core/ctx';
import { picUri } from '../core/pics';
import { setMyAvatar } from '../data/avatar';
import { useDB } from '../data/repo';
import { C } from '../theme';
import { AVATAR_PX, clampAvatarShift, clampAvatarZoom, coverSize, cropRect } from '../ui/avatarMath';
import { Btn, Header, Screen, T } from '../ui/kit';
import { UserAvatar } from '../ui/UserAvatar';
import type { ScreenProps } from './registry';
import { PhotoSheet } from './shared';

/** The photo part of Edit profile. */
export function ProfilePhotoEditor() {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const u = db.users.find((x) => x.id === me);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const has = !!u?.avatar;
  const remove = async () => {
    if (!(await app.confirm({ title: L.t('avRemoveAsk'), yes: L.t('avRemove'), danger: true }))) return;
    setBusy(true);
    const r = await setMyAvatar(me, null);
    setBusy(false);
    app.toast(L.t(r === 'ok' ? 'avRemoved' : r === 'offline' ? 'eOffline' : 'avFailed'));
  };
  return (
    <View style={{ alignItems: 'center', marginVertical: 8, gap: 8 }}>
      <UserAvatar userId={me} size={96} enlarge />
      {busy ? <ActivityIndicator color={C.primary} /> : (
        <View style={{ flexDirection: L.row, flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
          <Btn small v="outline" icon="camera" title={L.t(has ? 'avChange' : 'avAdd')} onPress={() => setPick(true)} />
          {has ? <Btn small v="ghost" title={L.t('avRemove')} onPress={remove} /> : null}
        </View>
      )}
      <T size={13} color={C.sub} center>{L.t('avEveryone')}</T>
      <PhotoSheet visible={pick} onClose={() => setPick(false)} max={1} onPicked={(pics) => { if (pics[0]) app.push('avatarCrop', { uri: pics[0] }); }} />
    </View>
  );
}

/** About 40 KB: start at a good quality and lower it only while the file is bigger. */
async function bytesOf(uri: string): Promise<number> {
  try { return (await (await fetch(uri)).blob()).size; } catch { return 0; }
}
export async function makeAvatarFile(uri: string, rect: { originX: number; originY: number; width: number; height: number }): Promise<string> {
  let out = await manipulateAsync(uri, [{ crop: rect }, { resize: { width: AVATAR_PX, height: AVATAR_PX } }], { compress: 0.72, format: SaveFormat.JPEG });
  for (const q of [0.6, 0.5, 0.42, 0.35]) {
    const b = await bytesOf(out.uri);
    if (!b || b <= 45 * 1024) break;
    out = await manipulateAsync(uri, [{ crop: rect }, { resize: { width: AVATAR_PX, height: AVATAR_PX } }], { compress: q, format: SaveFormat.JPEG });
  }
  return out.uri;
}

/** Move and zoom the photo inside the circle, then save it. */
export function AvatarCrop({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const uri = picUri(String(params.uri ?? ''));
  const D = Math.min(app.width - 40, 300);
  const [img, setImg] = useState<{ w: number; h: number } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { Image.getSize(uri, (w, h) => setImg({ w, h }), () => setImg({ w: D, h: D })); }, [uri]);
  const cov = coverSize(img?.w ?? D, img?.h ?? D, D);
  const scale = useSharedValue(1);
  const saved = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const sx = useSharedValue(0);
  const sy = useSharedValue(0);
  const cw = useSharedValue(cov.w);
  const ch = useSharedValue(cov.h);
  useEffect(() => { cw.value = cov.w; ch.value = cov.h; }, [cov.w, cov.h]);
  const pinch = Gesture.Pinch()
    .onStart(() => { saved.value = scale.value; })
    .onUpdate((e) => {
      scale.value = clampAvatarZoom(saved.value * e.scale);
      tx.value = clampAvatarShift(tx.value, cw.value, D, scale.value);
      ty.value = clampAvatarShift(ty.value, ch.value, D, scale.value);
    });
  const pan = Gesture.Pan()
    .onStart(() => { sx.value = tx.value; sy.value = ty.value; })
    .onUpdate((e) => {
      tx.value = clampAvatarShift(sx.value + e.translationX, cw.value, D, scale.value);
      ty.value = clampAvatarShift(sy.value + e.translationY, ch.value, D, scale.value);
    });
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }] }));
  const zoomBy = (k: number) => {
    const s = clampAvatarZoom(scale.value * k);
    scale.value = withTiming(s, { duration: 150 });
    tx.value = clampAvatarShift(tx.value, cov.w, D, s);
    ty.value = clampAvatarShift(ty.value, cov.h, D, s);
  };
  const save = async () => {
    if (!img || busy) return;
    setBusy(true);
    try {
      const file = await makeAvatarFile(uri, cropRect(img.w, img.h, D, scale.value, tx.value, ty.value));
      const r = await setMyAvatar(app.session.userId!, file);
      setBusy(false);
      if (r === 'ok') { app.toast(L.t('avSaved')); app.pop(); return; }
      app.toast(L.t(r === 'too_many' ? 'avTooMany' : r === 'suspended' ? 'avSuspended' : r === 'offline' ? 'eOffline' : 'avFailed'));
    } catch {
      setBusy(false);
      app.toast(L.t('avFailed'));
    }
  };
  return (
    <Screen header={<Header title={L.t('avAdd')} />} footer={<Btn title={L.t('avSave')} busy={busy} disabled={!img} onPress={save} />}>
      <T size={15} color={C.sub} center style={{ marginBottom: 16 }}>{L.t('avMoveZoom')}</T>
      <View style={{ alignItems: 'center' }}>
        <GestureDetector gesture={Gesture.Simultaneous(pinch, pan)}>
          <View style={{ width: D, height: D, borderRadius: D / 2, overflow: 'hidden', backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.primary }}>
            {img ? <Animated.Image source={{ uri }} style={[{ width: cov.w, height: cov.h }, style]} accessibilityIgnoresInvertColors /> : <ActivityIndicator color={C.primary} />}
          </View>
        </GestureDetector>
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 16 }}>
          <Btn small v="soft" icon="minus" title={L.t('avZoomOut')} onPress={() => zoomBy(1 / 1.25)} />
          <Btn small v="soft" icon="plus" title={L.t('avZoomIn')} onPress={() => zoomBy(1.25)} />
        </View>
        <T size={13} color={C.sub} center style={{ marginTop: 12 }}>{L.t('avEveryone')}</T>
      </View>
    </Screen>
  );
}
