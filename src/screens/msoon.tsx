/**
 * "Stores are coming soon": one calm olive page with a shop illustration, "Tell me when it opens" and a small
 * "I own a store" link (store name, type, area, phone → Admin's store interest list). No other text, no fake stores, no date.
 * Old store links open this page while stores are locked.
 */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { useApp, useL } from '../core/ctx';
import { marketRepo } from '../data/market';
import { useDB } from '../data/repo';
import { AREAS } from '../i18n';
import { C } from '../theme';
import { Btn, Chip, ChipRow, Field, Header, Screen, Sheet, T } from '../ui/kit';
import type { ScreenProps } from './registry';

function ShopArt({ size = 150 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <Rect x={18} y={48} width={84} height={56} rx={6} fill="#EDF0E2" />
      <Path d="M14 30 L24 14 H96 L106 30 Z" fill="#5C6B3C" />
      <Path d="M14 30 h18 v8 a9 9 0 0 1 -18 0 z M32 30 h18 v8 a9 9 0 0 1 -18 0 z M50 30 h20 v8 a10 10 0 0 1 -20 0 z M70 30 h18 v8 a9 9 0 0 1 -18 0 z M88 30 h18 v8 a9 9 0 0 1 -18 0 z" fill="#F7F3EC" stroke="#5C6B3C" strokeWidth={2} />
      <Rect x={50} y={66} width={20} height={38} rx={3} fill="#5C6B3C" />
      <Rect x={26} y={60} width={18} height={16} rx={3} fill="#C9D3AE" />
      <Rect x={76} y={60} width={18} height={16} rx={3} fill="#C9D3AE" />
    </Svg>
  );
}

const TYPES = [
  { id: 'bakery', name: { en: 'Bakery', ar: 'مخبز' } }, { id: 'cafe', name: { en: 'Café', ar: 'مقهى' } }, { id: 'restaurant', name: { en: 'Restaurant', ar: 'مطعم' } },
  { id: 'barber', name: { en: 'Barber', ar: 'حلاق' } }, { id: 'salon', name: { en: 'Salon', ar: 'صالون' } }, { id: 'shop', name: { en: 'Shop', ar: 'محل' } },
  { id: 'home', name: { en: 'Home business', ar: 'عمل منزلي' } }, { id: 'other', name: { en: 'Other', ar: 'أخرى' } },
];

export function StoresSoon({ inline }: { inline?: boolean }) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId;
  const [form, setForm] = useState(false);
  const [f, setF] = useState({ name: '', type: 'bakery', area: app.session.area as string, phone: '' });
  const joined = !!me && (db.storeWaitlist ?? []).includes(me);
  const body = (
    <View style={{ backgroundColor: '#EEF1E4', borderRadius: 18, paddingVertical: 34, paddingHorizontal: 20, alignItems: 'center', gap: 14, marginTop: inline ? 16 : 0 }}>
      <ShopArt />
      <T size={24} w="b" color={C.primary} center>{L.t('mStoresSoonTitle')}</T>
      <Btn icon={joined ? 'check' : 'bell'} v={joined ? 'soft' : 'ink'} title={joined ? L.t('mTellMeDone') : L.t('mTellMe')} onPress={() => { if (me && !joined) { marketRepo.joinStoreWaitlist(me); app.toast(L.t('mTellMeDone')); } }} style={{ alignSelf: 'stretch' }} />
      <Pressable onPress={() => setForm(true)} hitSlop={10}><T size={14} w="s" color={C.primary}>{L.t('mIOwnStore')}</T></Pressable>
    </View>
  );
  const sheet = (
    <Sheet visible={form} onClose={() => setForm(false)}>
      <T size={20} w="b">{L.t('mIOwnStore')}</T>
      <Field style={{ marginTop: 10 }} label={L.t('mStoreName')} value={f.name} onChangeText={(t) => setF({ ...f, name: t })} />
      <T size={15} w="s" style={{ marginTop: 10, marginBottom: 6 }}>{L.t('mStoreType')}</T>
      <ChipRow>{TYPES.map((t) => <Chip key={t.id} title={L.tr(t.name)} selected={f.type === t.id} onPress={() => setF({ ...f, type: t.id })} />)}</ChipRow>
      <T size={15} w="s" style={{ marginTop: 10, marginBottom: 6 }}>{L.t('mStoreArea')}</T>
      <ChipRow>{AREAS.map((a) => <Chip key={a.id} title={L.tr(a.short)} selected={f.area === a.id} onPress={() => setF({ ...f, area: a.id })} />)}</ChipRow>
      <Field style={{ marginTop: 10 }} label={L.t('mStorePhone')} value={f.phone} onChangeText={(t) => setF({ ...f, phone: t.replace(/[^\d+\s]/g, '') })} keyboardType="phone-pad" dir="ltr" />
      <Btn style={{ marginTop: 14 }} title={L.t('mSend')} disabled={!f.name.trim() || f.phone.replace(/\D/g, '').length < 9} onPress={() => {
        if (me) marketRepo.addStoreInterest(me, { name: f.name.trim(), type: f.type, area: f.area, phone: f.phone.trim() });
        setForm(false);
        app.toast(L.t('mInterestThanks'));
      }} />
    </Sheet>
  );
  if (inline) return <View>{body}{sheet}</View>;
  return (
    <Screen header={<Header title={L.t('mStores')} />}>
      {body}
      {sheet}
    </Screen>
  );
}

/** The page old store links open while stores are locked. */
export function ComingSoon(_: ScreenProps) {
  return <StoresSoon />;
}
