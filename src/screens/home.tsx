import React, { useMemo, useState } from 'react';
import { Pressable, TextInput, View, Platform } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { useDB } from '../data/repo';
import type { Item, Store } from '../data/types';
import { areaName, areaShort, timeLabel } from '../i18n';
import { C, F, PAD, R } from '../theme';
import { Icon } from '../ui/Icon';
import { Empty, Label, Logo, Pic, Screen, SectionTitle, Segments, T } from '../ui/kit';
import type { ScreenProps } from './registry';
import { AreaSheet, statusLabel } from './shared';

export function isOpenNow(s: Store) {
  const h = new Date().getHours() + new Date().getMinutes() / 60;
  return s.isOpen && h >= s.hours.open && h < s.hours.close;
}

export function hoursLine(s: Store, L: ReturnType<typeof useL>) {
  const close = `${(s.hours.close % 24).toString().padStart(2, '0')}:00`;
  const open = `${s.hours.open.toString().padStart(2, '0')}:00`;
  if (isOpenNow(s)) return L.t('openUntil', { t: timeLabel(close, L.lang) });
  return `${L.t('closedNow')}. ${L.t('opensAt', { t: timeLabel(open, L.lang) })}`;
}

export function Home(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [tab, setTab] = useState<'items' | 'stores'>('items');
  const [q, setQ] = useState('');
  const [areaOpen, setAreaOpen] = useState(false);
  const area = app.session.area;
  const ql = q.trim().toLowerCase();
  const match = (a: string, b: string) => !ql || a.toLowerCase().includes(ql) || b.toLowerCase().includes(ql);

  const { near, other } = useMemo(() => {
    const recentSold = Date.now() - 4 * 24 * 3600 * 1000;
    const visible = db.items
      .filter((x) => x.status === 'active' || x.status === 'hold' || (x.status === 'sold' && (db.sales.find((s) => s.id === x.saleId)?.at ?? 0) > recentSold))
      .filter((x) => match(x.title.en, x.title.ar) || match(x.description.en, x.description.ar))
      .sort((a, b) => (a.status === 'sold' ? 1 : 0) - (b.status === 'sold' ? 1 : 0) || b.createdAt - a.createdAt);
    return { near: visible.filter((x) => x.area === area), other: visible.filter((x) => x.area !== area) };
  }, [db.items, db.sales, area, ql]);

  const stores = useMemo(() => db.stores.filter((s) => s.approval === 'approved').filter((s) => match(s.name.en, s.name.ar) || s.products.some((p) => match(p.name.en, p.name.ar)))
    .sort((a, b) => (a.area === area ? 0 : 1) - (b.area === area ? 0 : 1)), [db.stores, area, ql]);

  return (
    <Screen>
      <View style={{ flexDirection: L.row, alignItems: 'center', paddingTop: 12, gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Logo />
        </View>
        <Pressable onPress={() => setAreaOpen(true)} style={{ flexDirection: L.row, alignItems: 'center', gap: 6, backgroundColor: '#F6E7E0', borderRadius: 20, paddingHorizontal: 14, height: 38, maxWidth: 200 }}>
          <Icon name="pin" size={16} color={C.red} />
          <T size={14} w="s" color={C.red} style={{ flexShrink: 1 }}>
            {areaShort(area, L.lang)}
          </T>
          <Icon name="down" size={16} color={C.red} />
        </Pressable>
      </View>
      <View style={{ flexDirection: L.row, alignItems: 'center', gap: 10, backgroundColor: C.card, borderRadius: R.field, paddingHorizontal: 16, height: 52, marginTop: 16 }}>
        <Icon name="search" size={20} color={C.sub} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={L.t('search')}
          placeholderTextColor="#8C857B"
          style={{ flex: 1, fontFamily: F.regular, fontSize: 16, color: C.ink, textAlign: L.rtl || /[؀-ۿ]/.test(q) ? 'right' : 'left', writingDirection: L.rtl ? 'rtl' : 'ltr', ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null) }}
        />
        {q ? (
          <Pressable onPress={() => setQ('')} hitSlop={10}>
            <Icon name="x" size={18} color={C.sub} />
          </Pressable>
        ) : null}
      </View>
      <View style={{ marginTop: 14 }}>
        <Segments items={[{ id: 'items', title: L.t('usedItems') }, { id: 'stores', title: L.t('stores') }]} value={tab} onChange={(v) => setTab(v as any)} />
      </View>

      {tab === 'items' ? (
        <>
          <SectionTitle title={L.t('newNear')} right={<T size={14} color={C.sub}>{L.t('newestFirst')}</T>} />
          {near.length ? <Grid items={near} /> : <Empty text={L.t('nothingFound')} icon="search" />}
          {other.length ? (
            <>
              <SectionTitle title={L.t('otherAreas')} />
              <Grid items={other} showArea />
            </>
          ) : null}
        </>
      ) : (
        <View style={{ marginTop: 16, gap: 14 }}>
          {stores.length ? stores.map((s) => <StoreCard key={s.id} s={s} />) : <Empty text={L.t('nothingFound')} icon="search" />}
        </View>
      )}
      <AreaSheet visible={areaOpen} value={area} onPick={(a) => app.setSession({ area: a })} onClose={() => setAreaOpen(false)} />
    </Screen>
  );
}

function Grid({ items, showArea }: { items: Item[]; showArea?: boolean }) {
  const L = useL();
  const rows: Item[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return (
    <View style={{ gap: 18 }}>
      {rows.map((r, i) => (
        <View key={i} style={{ flexDirection: L.row, gap: 12 }}>
          {r.map((it) => (
            <ItemCard key={it.id} it={it} showArea={showArea} />
          ))}
          {r.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ))}
    </View>
  );
}

function ItemCard({ it, showArea }: { it: Item; showArea?: boolean }) {
  const app = useApp();
  const L = useL();
  const [w, setW] = useState(170);
  const label = statusLabel(it, L);
  return (
    <Pressable style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.85 : 1 })} onPress={() => app.push('item', { itemId: it.id })} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <View>
        <Pic pic={it.photos[0]} w="100%" h={w} radius={12} style={it.status === 'sold' ? { opacity: 0.6 } : undefined} />
        {label ? <Label text={label} style={{ position: 'absolute', top: 10, [L.start]: 10 } as any} /> : null}
      </View>
      <T size={17} w="b" color={C.red} style={{ marginTop: 10 }}>
        {L.m(it.price)}
      </T>
      <T size={14} color={C.sub}>
        {L.tr(it.title)}
      </T>
      {showArea ? (
        <T size={12} color={C.sub}>
          {areaName(it.area, L.lang)}
        </T>
      ) : null}
    </Pressable>
  );
}

function StoreCard({ s }: { s: Store }) {
  const app = useApp();
  const L = useL();
  const open = isOpenNow(s);
  return (
    <Pressable onPress={() => app.push('store', { storeId: s.id })} style={({ pressed }) => ({ backgroundColor: C.card, borderRadius: 12, overflow: 'hidden', opacity: pressed ? 0.85 : 1 })}>
      <Pic pic={s.cover} w="100%" h={140} />
      <View style={{ padding: 14, gap: 2 }}>
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <T size={18} w="b">
              {L.tr(s.name)}
            </T>
          </View>
          <View style={{ backgroundColor: open ? C.ink : C.tab, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 3 }}>
            <T size={13} w="s" color={open ? C.white : C.sub} center>
              {open ? L.t('open') : L.t('closed')}
            </T>
          </View>
        </View>
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 4 }}>
          <Icon name="check" size={15} color={C.red} stroke={2.2} />
          <T size={13} w="s" color={C.red}>
            {L.t('licence')}
          </T>
        </View>
        <T size={14} color={C.sub}>
          {L.tr(s.about)}
        </T>
        <T size={13} color={C.sub}>
          {areaName(s.area, L.lang)} · {hoursLine(s, L)}
        </T>
      </View>
    </Pressable>
  );
}

export const _pad = PAD;
