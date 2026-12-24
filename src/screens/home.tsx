import { clockNow } from '../core/clock';
import React, { useMemo, useState } from 'react';
import { Platform, Pressable, TextInput, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { searchText, trActions, useTr } from '../core/translate';
import { isOpenNow, nextOpening, rating, storeAccepting, useDB } from '../data/repo';
import type { Condition, Item, ItemCategory, Store } from '../data/types';
import { areaName, areaShort, CONDITIONS, normalizeDigits, timeLabel } from '../i18n';
import { C, F, R } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Chip, ChipRow, Empty, Field, Label, Logo, Pic, Screen, SectionTitle, Segments, Sheet, T } from '../ui/kit';
import { useTitle } from './bits';
import { TrSlowHelp } from './me';
import type { ScreenProps } from './registry';
import { AreaSheet, statusLabel } from './shared';

export const CATS: ItemCategory[] = ['furniture', 'electronics', 'appliances', 'home', 'sports', 'kids', 'other'];

export function storeStatusLine(s: Store, L: ReturnType<typeof useL>) {
  if (s.status === 'suspended') return L.t('storeSuspendedMsg');
  if (s.tempClosed && !storeAccepting(s)) return s.tempClosed.until ? L.t('tempClosedUntil', { d: s.tempClosed.until }) : L.t('tempClosedNoDate');
  if (isOpenNow(s)) {
    return L.t('open');
  }
  const n = nextOpening(s);
  if (!n) return L.t('closed');
  const d = new Date(n);
  return L.t('closedNowOpens', { t: timeLabel(`${d.getHours()}:${d.getMinutes().toString().padStart(2, '0')}`, L.lang) });
}

type Filters = { min: string; max: string; cond: Condition | ''; cat: ItemCategory | ''; allAreas: boolean; sort: 'new' | 'cheap' };
const NOF: Filters = { min: '', max: '', cond: '', cat: '', allAreas: false, sort: 'new' };

export function Home(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [tab, setTab] = useState<'items' | 'stores'>('items');
  const [q, setQ] = useState('');
  const [areaOpen, setAreaOpen] = useState(false);
  const [fOpen, setFOpen] = useState(false);
  const [f, setF] = useState<Filters>(NOF);
  const area = app.session.area;
  const ql = normalizeDigits(q.trim().toLowerCase());
  const me = app.session.userId;
  const blocked = db.users.find((u) => u.id === me)?.blocked ?? [];

  const { near, other } = useMemo(() => {
    const recentSold = clockNow() - 4 * 24 * 3600 * 1000;
    const min = Number(normalizeDigits(f.min)) || 0;
    const max = Number(normalizeDigits(f.max)) || Infinity;
    let list = db.items
      .filter((x) => !blocked.includes(x.sellerId))
      .filter((x) => x.status === 'active' || x.status === 'hold' || (x.status === 'sold' && (db.sales.find((s) => s.id === x.saleId)?.at ?? 0) > recentSold))
      .filter((x) => !ql || searchText(x.title).includes(ql) || searchText(x.description).includes(ql))
      .filter((x) => x.price >= min && x.price <= max && (!f.cond || x.condition === f.cond) && (!f.cat || x.category === f.cat));
    list = list.sort((a, b) => (a.status === 'sold' ? 1 : 0) - (b.status === 'sold' ? 1 : 0) || (f.sort === 'cheap' ? a.price - b.price : b.createdAt - a.createdAt));
    if (f.allAreas) return { near: list, other: [] as Item[] };
    return { near: list.filter((x) => x.area === area), other: list.filter((x) => x.area !== area) };
  }, [db.items, db.sales, db.translations, area, ql, f, blocked.length]);

  const stores = useMemo(() => db.stores
    .filter((s) => s.status === 'approved')
    .filter((s) => !ql || searchText(s.name).includes(ql) || s.products.some((p) => searchText(p.name).includes(ql)))
    .sort((a, b) => (a.area === area ? 0 : 1) - (b.area === area ? 0 : 1)), [db.stores, area, ql]);
  const active = f.min || f.max || f.cond || f.cat || f.allAreas || f.sort !== 'new';

  return (
    <Screen>
      <View style={{ flexDirection: L.row, alignItems: 'center', paddingTop: 12, gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Logo />
        </View>
        <Pressable onPress={() => setAreaOpen(true)} style={{ flexDirection: L.row, alignItems: 'center', gap: 6, backgroundColor: C.selBg, borderRadius: 20, paddingHorizontal: 12, height: 38, maxWidth: 170 }}>
          <Icon name="pin" size={16} color={C.primary} />
          <T size={14} w="s" color={C.primary} style={{ flexShrink: 1 }}>
            {areaShort(area, L.lang)}
          </T>
          <Icon name="down" size={16} color={C.primary} />
        </Pressable>
      </View>
      <View style={{ flexDirection: L.row, gap: 8, marginTop: 16 }}>
        <View style={{ flex: 1, flexDirection: L.row, alignItems: 'center', gap: 10, backgroundColor: C.card, borderRadius: R.field, paddingHorizontal: 14, height: 52 }}>
          <Icon name="search" size={20} color={C.sub} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder={L.t('search')}
            placeholderTextColor="#8C8C7A"
            style={{ flex: 1, minWidth: 0, fontFamily: F.regular, fontSize: 16, color: C.ink, textAlign: L.rtl || /[؀-ۿ]/.test(q) ? 'right' : 'left', ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null) }}
          />
          {q ? (
            <Pressable onPress={() => setQ('')} hitSlop={10}>
              <Icon name="x" size={18} color={C.sub} />
            </Pressable>
          ) : null}
        </View>
        {tab === 'items' ? (
          <Pressable accessibilityLabel={L.t('filters')} onPress={() => setFOpen(true)} style={{ width: 52, height: 52, borderRadius: R.field, backgroundColor: active ? C.primary : C.card, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="sliders" size={22} color={active ? C.white : C.ink} />
          </Pressable>
        ) : null}
      </View>
      <TranslateCard />
      <View style={{ marginTop: 14 }}>
        <Segments items={[{ id: 'items', title: L.t('usedItems') }, { id: 'stores', title: L.t('stores') }]} value={tab} onChange={(v) => setTab(v as any)} />
      </View>
      {tab === 'items' ? (
        <>
          <SectionTitle title={f.allAreas ? L.t('allAreas') : L.t('newNear')} right={<T size={14} color={C.sub}>{f.sort === 'cheap' ? L.t('cheapest') : L.t('newestFirst')}</T>} />
          {near.length ? <Grid items={near} /> : <Empty text={L.t('nothingFound')} icon="search" />}
          {other.length ? (
            <>
              <SectionTitle title={L.t('otherAreas')} />
              <Grid items={other} showArea />
            </>
          ) : null}
        </>
      ) : (
        <View style={{ marginTop: 16, gap: 14 }}>{stores.length ? stores.map((s) => <StoreCard key={s.id} s={s} />) : <Empty text={L.t('nothingFound')} icon="search" />}</View>
      )}
      <AreaSheet visible={areaOpen} value={area} onPick={(a) => app.setSession({ area: a })} onClose={() => setAreaOpen(false)} />
      <FilterSheet visible={fOpen} value={f} onChange={setF} onClose={() => setFOpen(false)} />
    </Screen>
  );
}

function FilterSheet({ visible, value, onChange, onClose }: { visible: boolean; value: Filters; onChange: (f: Filters) => void; onClose: () => void }) {
  const L = useL();
  const db = useDB();
  const [f, setF] = useState(value);
  const set = (p: Partial<Filters>) => setF({ ...f, ...p });
  return (
    <Sheet visible={visible} onClose={onClose}>
      <T size={22} w="b">
        {L.t('filters')}
      </T>
      <View style={{ flexDirection: L.row, gap: 10, marginTop: 14 }}>
        <Field style={{ flex: 1 }} label={L.t('priceMin')} value={f.min} onChangeText={(s) => set({ min: normalizeDigits(s).replace(/\D/g, '') })} keyboardType="number-pad" dir="ltr" />
        <Field style={{ flex: 1 }} label={L.t('priceMax')} value={f.max} onChangeText={(s) => set({ max: normalizeDigits(s).replace(/\D/g, '') })} keyboardType="number-pad" dir="ltr" />
      </View>
      <T size={15} w="s" style={{ marginTop: 14, marginBottom: 8 }}>
        {L.t('condition')}
      </T>
      <ChipRow>
        <Chip title={L.t('anyCategory')} selected={!f.cond} onPress={() => set({ cond: '' })} />
        {CONDITIONS.map((c) => (
          <Chip key={c.id} title={L.tr(c.name)} selected={f.cond === c.id} onPress={() => set({ cond: c.id })} />
        ))}
      </ChipRow>
      <T size={15} w="s" style={{ marginTop: 14, marginBottom: 8 }}>
        {L.t('category')}
      </T>
      <ChipRow>
        <Chip title={L.t('anyCategory')} selected={!f.cat} onPress={() => set({ cat: '' })} />
        {CATS.map((c, i) => (
          <Chip key={c} title={L.tr(db.settings.categories[i] ?? { en: c, ar: c })} selected={f.cat === c} onPress={() => set({ cat: c })} />
        ))}
      </ChipRow>
      <View style={{ flexDirection: L.row, gap: 10, marginTop: 14 }}>
        <Chip title={L.t('newest')} selected={f.sort === 'new'} onPress={() => set({ sort: 'new' })} style={{ flex: 1 }} />
        <Chip title={L.t('cheapest')} selected={f.sort === 'cheap'} onPress={() => set({ sort: 'cheap' })} style={{ flex: 1 }} />
      </View>
      <View style={{ marginTop: 10 }}>
        <Chip title={L.t('allAreas')} selected={f.allAreas} onPress={() => set({ allAreas: !f.allAreas })} />
      </View>
      <View style={{ flexDirection: L.row, gap: 10, marginTop: 18 }}>
        <Btn flex v="outline" title={L.t('clearFilters')} onPress={() => { setF(NOF); onChange(NOF); onClose(); }} />
        <Btn flex title={L.t('showResults')} onPress={() => { onChange(f); onClose(); }} />
      </View>
    </Sheet>
  );
}
(FilterSheet as any).isSheet = true;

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
  const title = useTitle(it.title);
  const label = statusLabel(it, L);
  return (
    <Pressable style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.85 : 1 })} onPress={() => app.push('item', { itemId: it.id })} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <View>
        <Pic pic={it.photos[0]} w="100%" h={w} radius={12} style={it.status === 'sold' ? { opacity: 0.6 } : undefined} />
        {label ? <Label text={label} style={{ position: 'absolute', top: 10, [L.start]: 10 } as any} /> : null}
      </View>
      <T size={17} w="b" color={C.primary} style={{ marginTop: 10 }}>
        {L.m(it.price)}
      </T>
      <T size={14} color={C.sub}>
        {title}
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
  const db = useDB();
  const open = isOpenNow(s);
  const r = rating(db, 'store', s.id);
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
          <View style={{ backgroundColor: open ? C.primary : C.tab, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 3 }}>
            <T size={13} w="s" color={open ? C.white : C.sub} center>
              {open ? L.t('open') : storeAccepting(s) ? L.t('closed') : L.t('tempClosed')}
            </T>
          </View>
        </View>
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 4 }}>
          <Icon name="check" size={15} color={C.primary} stroke={2.2} />
          <T size={13} w="s" color={C.primary}>
            {L.t('licence')}
          </T>
          {r.n ? (
            <T size={13} color={C.sub}>
              {' · ' + L.t('ratingN', { a: r.avg, n: r.n })}
            </T>
          ) : null}
        </View>
        <T size={14} color={C.sub}>
          {L.tr(s.about)}
        </T>
        <T size={13} color={C.sub}>
          {areaName(s.area, L.lang)} · {storeStatusLine(s, L)}
        </T>
      </View>
    </Pressable>
  );
}

/** Small card on Home (never the Apple window by itself): download the translation languages once, or Not now. */
function TranslateCard() {
  const L = useL();
  const tr = useTr();
  if (!tr.auto || (tr.cardHidden && tr.status !== 'slow') || (tr.status !== 'not_downloaded' && tr.status !== 'downloading' && tr.status !== 'slow')) return null;
  return (
    <View style={{ marginTop: 14, backgroundColor: C.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.border, gap: 10 }}>
      <View style={{ flexDirection: L.row, alignItems: 'center', gap: 10 }}>
        <Icon name="globe" color={C.primary} />
        <View style={{ flex: 1 }}><T size={15} w="s">{tr.status === 'slow' ? L.t('trSlow') : L.t('trCardTitle')}</T></View>
      </View>
      {tr.status === 'slow' ? <TrSlowHelp /> : null}
      <View style={{ flexDirection: L.row, gap: 10 }}>
        <Btn flex small v="outline" title={L.t('notNow')} onPress={trActions.hideCard} />
        <Btn flex small title={tr.status === 'slow' ? L.t('tryAgain') : L.t('downloadBtn')} busy={tr.status === 'downloading'} onPress={() => (tr.status === 'slow' ? trActions.tryAgain() : trActions.download())} />
      </View>
    </View>
  );
}
