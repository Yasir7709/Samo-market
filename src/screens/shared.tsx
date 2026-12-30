import { clockNow } from '../core/clock';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, View } from 'react-native';
import { picStored } from '../core/pics';
import { ITEM_ART, STORE_ART } from '../art/Art';
import { useApp, useL } from '../core/ctx';
import type { AreaId, Item, PayMethod } from '../data/types';
import { AREAS, PAY_NAMES, tr } from '../i18n';
import { C } from '../theme';
import { Icon } from '../ui/Icon';
import { Choice, Label, Pic, Sheet, T } from '../ui/kit';
import { shrinkWebPhoto, sortWebPhotos, WebAsset } from '../ui/webPhotos';

export function AreaSheet({ visible, value, onPick, onClose }: { visible: boolean; value: AreaId; onPick: (a: AreaId) => void; onClose: () => void }) {
  const L = useL();
  return (
    <Sheet visible={visible} onClose={onClose}>
      <T size={22} w="b">
        {L.t('chooseArea')}
      </T>
      <View style={{ gap: 10, marginTop: 16 }}>
        {AREAS.map((a) => (
          <Choice key={a.id} title={L.tr(a.name)} selected={a.id === value} onPress={() => { onPick(a.id); onClose(); }} />
        ))}
      </View>
    </Sheet>
  );
}

/** Copies a picked photo into the app's own folder so it stays after the system clears its cache. */
async function keep(uri: string): Promise<string> {
  if (Platform.OS === 'web') return uri;
  try {
    const FS = await import('expo-file-system/legacy');
    const dir = `${FS.documentDirectory}photos/`;
    await FS.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
    const to = `${dir}${clockNow()}-${Math.floor(Math.random() * 1e6)}.jpg`;
    // Make photos smaller before saving so the app stays fast (max 1280 px wide, JPEG 70%).
    let src = uri;
    try {
      const IM = await import('expo-image-manipulator');
      const r = await IM.manipulateAsync(uri, [{ resize: { width: 1280 } }], { compress: 0.7, format: IM.SaveFormat.JPEG });
      src = r.uri;
    } catch {
      src = uri;
    }
    await FS.copyAsync({ from: src, to });
    return picStored(to);
  } catch {
    return uri;
  }
}

export function PhotoSheet({ visible, onClose, onPicked, store, max = 6 }: { visible: boolean; onClose: () => void; onPicked: (pics: string[]) => void; store?: boolean; max?: number }) {
  const L = useL();
  const app = useApp();
  const [samples, setSamples] = useState(false);
  // Any photo or camera button closes the keyboard first.
  useEffect(() => {
    if (visible) Keyboard.dismiss();
  }, [visible]);
  // Website: the browser's own picker / camera, then the checks and the smaller copy (src/ui/webPhotos.ts).
  const fromBrowser = async (camera: boolean) => {
    onClose();
    try {
      const r = camera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, allowsMultipleSelection: max > 1 });
      if (r.canceled || !r.assets?.length) return;
      const { ok, problem, dropped } = sortWebPhotos(r.assets as WebAsset[], max);
      if (problem) app.toast(L.t(problem === 'too_big' ? 'webPhotoTooBig' : 'webNotPhoto'), { ms: 4000 });
      else if (dropped > 0) app.toast(L.t('webTooManyPhotos', { n: max }));
      const out: string[] = [];
      for (const a of ok) {
        try { out.push(await shrinkWebPhoto(a)); } catch { if (!problem) app.toast(L.t('webNotPhoto'), { ms: 4000 }); }
      }
      if (out.length) onPicked(out);
    } catch {
      app.toast(L.t('webNotPhoto'), { ms: 4000 });
    }
  };
  const camera = async () => {
    if (Platform.OS === 'web') return fromBrowser(true);
    onClose();
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return app.toast(L.t('permCamera'));
      const r = await ImagePicker.launchCameraAsync({ quality: 0.7, allowsEditing: false });
      if (!r.canceled && r.assets[0]) onPicked([await keep(r.assets[0].uri)]);
    } catch {
      app.toast(L.t('permCamera'));
    }
  };
  const gallery = async () => {
    if (Platform.OS === 'web') return fromBrowser(false);
    onClose();
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return app.toast(L.t('permPhotos'));
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, allowsMultipleSelection: max > 1, selectionLimit: max });
      if (!r.canceled) onPicked(await Promise.all(r.assets.map((a) => keep(a.uri))));
    } catch {
      app.toast(L.t('permPhotos'));
    }
  };
  const list = store ? STORE_ART : ITEM_ART;
  return (
    <>
      <Sheet visible={visible} onClose={onClose}>
        <View style={{ gap: 10 }}>
          <Choice title={L.t('takePhoto')} onPress={camera} left={<Icon name="camera" />} />
          <Choice title={L.t('fromGallery')} onPress={gallery} left={<Icon name="image" />} />
          {app.session.demo ? <Choice title={L.t('sampleArt')} onPress={() => { onClose(); setSamples(true); }} left={<Icon name="grid" />} /> : null}
        </View>
      </Sheet>
      <Sheet visible={samples} onClose={() => setSamples(false)}>
        <T size={20} w="b">
          {L.t('sampleArt')}
        </T>
        <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
          {list.map((a) => (
            <Pressable key={a} onPress={() => { setSamples(false); onPicked([`art:${a}`]); }}>
              <Pic pic={`art:${a}`} w={76} h={76} radius={10} />
            </Pressable>
          ))}
        </View>
      </Sheet>
    </>
  );
}

(AreaSheet as any).isSheet = true;
(PhotoSheet as any).isSheet = true;

export const APP_METHODS: PayMethod[] = ['apple', 'google', 'card'];
/** Paying the seller balance: Apple Pay, Google Pay, mada, Visa (TEST sheet in demo mode). */
export const BALANCE_METHODS: PayMethod[] = ['apple', 'google', 'mada', 'visa'];

export function PayMethods({ value, onChange, methods = APP_METHODS, disabled = [] }: { value: PayMethod; onChange: (m: PayMethod) => void; methods?: PayMethod[]; disabled?: PayMethod[] }) {
  const L = useL();
  return (
    <View style={{ gap: 10 }}>
      {methods.map((m) => (
        <Choice key={m} title={tr(PAY_NAMES[m], L.lang)} selected={value === m} disabled={disabled.includes(m)} onPress={() => onChange(m)} />
      ))}
    </View>
  );
}

export function statusLabel(it: Item, L: ReturnType<typeof useL>): string | null {
  if (it.status === 'sold') return L.t('sold');
  if (it.status === 'hold') return L.t('onHold');
  if (it.status === 'removed') return L.t('removed');
  if (it.leavingSoon) return L.t('leavingSoon');
  return null;
}

/** Small row: picture + 2-line name + a line below for price/status. */
export function ItemRow({ pic, title, line, line2, onPress, right, tag }: { pic: string; title: string; line?: React.ReactNode; line2?: string; onPress?: () => void; right?: React.ReactNode; tag?: string | null }) {
  const L = useL();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: L.row, gap: 12, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border, opacity: pressed ? 0.8 : 1 })}>
      <Pic pic={pic} w={72} h={72} radius={10} />
      <View style={{ flex: 1, gap: 2 }}>
        <T size={16} w="s" auto>
          {title}
        </T>
        {typeof line === 'string' ? (
          <T size={14} color={C.sub}>
            {line}
          </T>
        ) : (
          line
        )}
        {line2 ? (
          <T size={13} color={C.sub}>
            {line2}
          </T>
        ) : null}
        {tag ? <Label text={tag} style={{ alignSelf: L.rtl ? 'flex-end' : 'flex-start', marginTop: 4 }} /> : null}
      </View>
      {right}
    </Pressable>
  );
}
