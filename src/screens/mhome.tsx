import { needLogin } from './logingate';
/**
 * Home (marketplace first): two tabs, "Items" and "Stores" (with a small "Soon" label while stores are locked).
 * Items: category icons, search while typing (Arabic and English, small spelling mistakes), recent searches and
 * suggestions, filters shown as tags with "x" and "Clear all", sort, and "Save this search" when nothing is found.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, View } from 'react-native';
import { TextInput } from '../ui/TextBox';
import { clockNow } from '../core/clock';
import { useApp, useL } from '../core/ctx';
import { SHOW_STORES_SOON, storesOn } from '../config/features';
import { catList, catOf, condOf, CONDITIONS2, Filters, marketRepo, NO_FILTERS, suggestions } from '../data/market';
import { SearchState, usePostSearch } from '../data/search';
import { isServer } from '../data/mode';
import { useDB } from '../data/repo';
import type { Item } from '../data/types';
import { AREAS, areaShort } from '../i18n';
import { C, F, R } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Chip, ChipRow, Empty, Field, Label, Logo, Pic, Screen, Segments, Sheet, T } from '../ui/kit';
import { useTitle } from './bits';
import type { ScreenProps } from './registry';
import { AreaSheet, statusLabel } from './shared';
import { StoresSoon } from './msoon';
import { BellBtn } from './alertsui';
import { openSell } from '../core/loginGate';
import { publicVisible } from '../core/adminView';
import { useAccountLoading } from '../core/useAccountLoading';

export function MarketHome(props: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const open = storesOn(db.settings);
  const [tab, setTab] = useState<'items' | 'stores'>('items');
  const showStoresTab = open || SHOW_STORES_SOON;
  const [f, setF] = useState<Filters>({ ...NO_FILTERS, area: '' });
  const query = useDebounced(f, isServer() ? 350 : 0);
  const search = usePostSearch(query, app.session.userId, tab === 'items' || !showStoresTab);
  const onItems = tab === 'items' || !showStoresTab;
  return (
    <Screen onRefresh={onItems ? search.refresh : undefined} refreshing={search.refreshing} onEndReached={onItems ? search.loadMore : undefined}>
      <View style={{ flexDirection: L.row, alignItems: 'center', paddingTop: 12, gap: 10 }}>
        <View style={{ flex: 1 }}><Logo /></View>
        <AreaPill />
      </View>
      {showStoresTab ? (
        <View style={{ marginTop: 12, flexDirection: L.row, backgroundColor: C.tab, borderRadius: R.card, padding: 4 }}>
          {(['items', 'stores'] as const).map((t) => (
            <Pressable key={t} onPress={() => setTab(t)} style={{ flex: 1, minHeight: 44, borderRadius: 9, alignItems: 'center', justifyContent: 'center', flexDirection: L.row, gap: 6, backgroundColor: tab === t ? C.card : 'transparent' }}>
              <T size={15} w={tab === t ? 'b' : 's'} center>{t === 'items' ? L.t('mItems') : L.t('mStores')}</T>
              {t === 'stores' && !open ? <View style={{ backgroundColor: C.selBg, borderRadius: 6, paddingHorizontal: 6 }}><T size={12} w="b" color={C.primary}>{L.t('mSoon')}</T></View> : null}
            </Pressable>
          ))}
        </View>
      ) : null}
      {onItems ? <ItemsBrowse f={f} setF={setF} search={search} /> : open ? <OpenStoresList /> : <StoresSoon inline />}
      {app.session.userId ? null : <T size={1}>{props.route?.key ?? ''}</T>}
    </Screen>
  );
}

function AreaPill() {
  const app = useApp();
  const L = useL();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={{ flexDirection: L.row, alignItems: 'center', gap: 6, backgroundColor: C.selBg, borderRadius: 20, paddingHorizontal: 12, height: 38, maxWidth: 170 }}>
        <Icon name="pin" size={16} color={C.primary} />
        <T size={14} w="s" color={C.primary} style={{ flexShrink: 1 }}>{areaShort(app.session.area, L.lang)}</T>
        <Icon name="down" size={16} color={C.primary} />
      </Pressable>
      <AreaSheet visible={open} value={app.session.area} onPick={(a) => app.setSession({ area: a })} onClose={() => setOpen(false)} />
    </>
  );
}
(AreaPill as any).isSheet = false;

/** Stores open (demo or later): the old store list. */
function OpenStoresList() {
  const app = useApp();
  const L = useL();
  const db = useDB();
  return (
    <View style={{ marginTop: 14, gap: 12 }}>
      {db.stores.filter((s) => s.status === 'approved').map((s) => (
        <Pressable key={s.id} onPress={() => app.push('store', { storeId: s.id })} style={{ backgroundColor: C.card, borderRadius: 12, overflow: 'hidden' }}>
          <Pic pic={s.cover} w="100%" h={120} />
          <View style={{ padding: 12 }}><T size={17} w="b">{L.tr(s.name)}</T><T size={13} color={C.sub}>{L.tr(s.about)}</T></View>
        </Pressable>
      ))}
    </View>
  );
}

function useDebounced<T>(v: T, ms: number): T {
  const [x, setX] = useState(v);
  useEffect(() => {
    if (!ms) { setX(v); return; }
    const h = setTimeout(() => setX(v), ms);
    return () => clearTimeout(h);
  }, [JSON.stringify(v), ms]);
  return ms ? x : v;
}

/** Loading, error and empty states for the list (both languages, never a white page). */
function ListState({ search, filtered }: { search: SearchState; filtered: boolean }) {
  const app = useApp();
  const L = useL();
  const accountLoading = useAccountLoading();
  if ((search.loading || accountLoading) && !search.items.length) {
    return (
      <View style={{ alignItems: 'center', paddingVertical: 40, gap: 12 }}>
        <ActivityIndicator color={C.primary} />
        <T size={14} color={C.sub}>{L.t('sLoading')}</T>
      </View>
    );
  }
  if (search.error && !search.items.length) {
    const msg = search.error === 'offline' ? 'sOffline' : search.error === 'missing_setup' ? 'sMissingSetup' : 'sError';
    return (
      <View style={{ alignItems: 'center', paddingVertical: 28, gap: 12 }}>
        <Icon name={search.error === 'offline' ? 'wifiOff' : 'info'} size={30} color={C.sub} />
        <T size={15} color={C.sub} center>{L.t(msg)}</T>
        <Btn v="outline" title={L.t('sTryAgain')} onPress={search.refresh} />
      </View>
    );
  }
  if (!search.items.length && !filtered && isServer()) {
    return (
      <View style={{ alignItems: 'center' }}>
        <Empty text={L.t('sNothingYet')} icon="tag" />
        <Btn v="outline" icon="plus" title={L.t('mPostTitle')} onPress={() => openSell(app)} />
      </View>
    );
  }
  return null;
}

function ItemsBrowse({ f, setF, search }: { f: Filters; setF: (f: Filters) => void; search: SearchState }) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId;
  const [typing, setTyping] = useState(false);
  const [fOpen, setFOpen] = useState(false);
  const set = (p: Partial<Filters>) => setF({ ...f, ...p });
  const list = app.isAdminAccount && app.session.role !== 'admin' ? search.items.filter((it) => publicVisible(db, it, me)) : search.items;
  const near = f.area ? list : list.filter((x) => x.area === app.session.area);
  const other = f.area ? [] : list.filter((x) => x.area !== app.session.area);
  const recents = (me && db.recentSearches?.[me]) || [];
  const sugg = typing ? suggestions(db, f.q, L.lang) : [];
  const cats = catList(db).filter((c) => !c.hidden);
  const tags: { k: string; label: string; clear: Partial<Filters> }[] = [];
  if (f.cat) tags.push({ k: 'cat', label: L.tr(catOf(db, f.cat).name), clear: { cat: '' } });
  if (f.min || f.max) tags.push({ k: 'price', label: `${f.min ? L.m(Number(f.min)) : '0'} – ${f.max ? L.m(Number(f.max)) : '∞'}`, clear: { min: '', max: '' } });
  if (f.cond) tags.push({ k: 'cond', label: L.tr(condOf(f.cond).name), clear: { cond: '' } });
  if (f.area) tags.push({ k: 'area', label: areaShort(f.area, L.lang), clear: { area: '' } });
  if (f.days) tags.push({ k: 'days', label: L.t(f.days === 1 ? 'm24h' : f.days === 7 ? 'm7d' : 'm30d'), clear: { days: 0 } });
  if (f.leaving) tags.push({ k: 'leave', label: L.t('mLeavingSoon'), clear: { leaving: false } });
  if (f.photos) tags.push({ k: 'photos', label: L.t('mWithPhotos'), clear: { photos: false } });
  if (f.sort !== 'new') tags.push({ k: 'sort', label: L.t(f.sort === 'low' ? 'mSortLow' : 'mSortHigh'), clear: { sort: 'new' } });
  const submit = () => {
    setTyping(false);
    if (me && f.q.trim()) marketRepo.addRecent(me, f.q);
  };
  const saveSearch = () => {
    if (needLogin(app)) return;
    if (!me) return;
    marketRepo.saveSearch(me, { q: f.q.trim(), cat: f.cat || undefined, min: Number(f.min) || undefined, max: Number(f.max) || undefined, cond: f.cond || undefined, area: f.area || undefined });
    app.toast(L.t('mSearchSaved'), { ms: 5000 });
  };
  return (
    <View>
      <View style={{ flexDirection: L.row, gap: 8, marginTop: 14 }}>
        <View style={{ flex: 1, flexDirection: L.row, alignItems: 'center', gap: 10, backgroundColor: C.card, borderRadius: R.field, paddingHorizontal: 14, height: 52 }}>
          <Icon name="search" size={20} color={C.sub} />
          <TextInput keyboardAppearance={C.dark ? 'dark' : 'light'}
            value={f.q}
            onChangeText={(q) => { set({ q }); setTyping(true); }}
            onFocus={() => setTyping(true)}
            onSubmitEditing={submit}
            onBlur={() => setTimeout(() => setTyping(false), 200)}
            placeholder={L.t('mSearchPh')}
            placeholderTextColor={C.placeholder}
            returnKeyType="search"
            style={{ flex: 1, minWidth: 0, fontFamily: F.regular, fontSize: 16, color: C.ink, textAlign: L.rtl || /[؀-ۿ]/.test(f.q) ? 'right' : 'left', ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null) }}
          />
          {f.q ? <Pressable onPress={() => set({ q: '' })} hitSlop={10}><Icon name="x" size={18} color={C.sub} /></Pressable> : null}
        </View>
        <Pressable accessibilityLabel={L.t('filters')} onPress={() => setFOpen(true)} style={{ width: 52, height: 52, borderRadius: R.field, backgroundColor: tags.length ? C.primary : C.card, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="sliders" size={22} color={tags.length ? C.onPrimary : C.ink} />
        </Pressable>
        <BellBtn size={52} />
      </View>
      {typing && (sugg.length || (!f.q && recents.length)) ? (
        <View style={{ backgroundColor: C.card, borderRadius: 12, marginTop: 6, paddingVertical: 4 }}>
          {!f.q ? <T size={12} w="s" color={C.sub} style={{ paddingHorizontal: 14, paddingTop: 6 }}>{L.t('mRecent')}</T> : null}
          {(f.q ? sugg : recents).map((x) => (
            <Pressable key={x} onPress={() => { set({ q: x }); setTyping(false); if (me) marketRepo.addRecent(me, x); }} style={{ flexDirection: L.row, alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 }}>
              <Icon name={f.q ? 'search' : 'clock'} size={16} color={C.sub} />
              <T size={15}>{x}</T>
            </Pressable>
          ))}
        </View>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20, marginTop: 14, transform: L.rtl ? [{ scaleX: -1 }] : undefined }} contentContainerStyle={{ paddingHorizontal: 20, gap: 10 }}>
        {[{ id: '', name: { en: L.t('mAll'), ar: L.t('mAll') }, emoji: '✦' }, ...cats].map((c) => (
          <Pressable key={c.id || 'all'} onPress={() => set({ cat: f.cat === c.id ? '' : c.id })} style={{ width: 76, alignItems: 'center', gap: 4, transform: L.rtl ? [{ scaleX: -1 }] : undefined }}>
            <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: f.cat === c.id ? C.primary : C.card, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: f.cat === c.id ? C.primary : C.border }}>
              <T size={26} center lh={32} color={f.cat === c.id ? C.onPrimary : C.ink}>{c.emoji}</T>
            </View>
            <T size={12} w={f.cat === c.id ? 'b' : 's'} center lh={15}>{L.tr(c.name)}</T>
          </Pressable>
        ))}
      </ScrollView>
      {tags.length ? (
        <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
          {tags.map((t) => (
            <Pressable key={t.k} onPress={() => set(t.clear)} style={{ flexDirection: L.row, alignItems: 'center', gap: 6, backgroundColor: C.selBg, borderRadius: 16, paddingHorizontal: 10, height: 32 }}>
              <T size={13} w="s" color={C.primary}>{t.label}</T>
              <Icon name="x" size={14} color={C.primary} />
            </Pressable>
          ))}
          <Pressable onPress={() => setF({ ...NO_FILTERS, q: f.q })} style={{ justifyContent: 'center', height: 32, paddingHorizontal: 6 }}><T size={13} w="b" color={C.brown}>{L.t('mClearAll')}</T></Pressable>
        </View>
      ) : null}
      <View style={{ flexDirection: L.row, alignItems: 'center', marginTop: 16, marginBottom: 10 }}>
        <View style={{ flex: 1 }}><T size={18} w="b">{f.q || tags.length ? L.t('mResultsN', { n: list.length }) : L.t('newNear')}</T></View>
        <Pressable onPress={() => set({ sort: f.sort === 'new' ? 'low' : f.sort === 'low' ? 'high' : 'new' })} hitSlop={8}>
          <T size={14} w="s" color={C.primary}>{L.t(f.sort === 'new' ? 'mSortNew' : f.sort === 'low' ? 'mSortLow' : 'mSortHigh')} ⇅</T>
        </Pressable>
      </View>
      <ListState search={search} filtered={!!(f.q || tags.length)} />
      {list.length ? (
        <>
          {near.length ? <Grid items={near} /> : null}
          {other.length ? (
            <>
              <T size={18} w="b" style={{ marginTop: 22, marginBottom: 10 }}>{L.t('otherAreas')}</T>
              <Grid items={other} showArea />
            </>
          ) : null}
        </>
      ) : search.loading || (search.error && !list.length) || (isServer() && !f.q && !tags.length) ? null : (
        <View style={{ alignItems: 'center' }}>
          <Empty text={L.t('mNothing')} icon="search" />
          {f.q || tags.length ? <Btn v="outline" icon="bell" title={L.t('mSaveSearch')} onPress={saveSearch} /> : null}
        </View>
      )}
      {search.more ? <View style={{ alignItems: 'center', paddingVertical: 16, gap: 6 }}><ActivityIndicator color={C.primary} /><T size={13} color={C.sub}>{L.t('sLoadMore')}</T></View> : null}
      {list.length && (f.q || tags.length) ? <Btn style={{ marginTop: 18 }} v="ghost" icon="bell" title={L.t('mSaveSearch')} onPress={saveSearch} /> : null}
      <FilterSheet visible={fOpen} value={f} onApply={(x) => setF(x)} onClose={() => setFOpen(false)} />
    </View>
  );
}

function FilterSheet({ visible, value, onApply, onClose }: { visible: boolean; value: Filters; onApply: (f: Filters) => void; onClose: () => void }) {
  const L = useL();
  const db = useDB();
  const [f, setF] = useState(value);
  React.useEffect(() => setF(value), [visible]);
  const set = (p: Partial<Filters>) => setF({ ...f, ...p });
  return (
    <Sheet visible={visible} onClose={onClose}>
      <T size={22} w="b">{L.t('filters')}</T>
      <T size={15} w="s" style={{ marginTop: 12, marginBottom: 6 }}>{L.t('mCategory')}</T>
      <ChipRow>
        <Chip title={L.t('mAll')} selected={!f.cat} onPress={() => set({ cat: '' })} />
        {catList(db).filter((c) => !c.hidden).map((c) => <Chip key={c.id} title={`${c.emoji} ${L.tr(c.name)}`} selected={f.cat === c.id} onPress={() => set({ cat: c.id })} />)}
      </ChipRow>
      <View style={{ flexDirection: L.row, gap: 10, marginTop: 12 }}>
        <Field style={{ flex: 1 }} label={L.t('mPriceFrom')} value={f.min} onChangeText={(t) => set({ min: t.replace(/[^\d٠-٩]/g, '') })} keyboardType="number-pad" dir="ltr" />
        <Field style={{ flex: 1 }} label={L.t('mPriceTo')} value={f.max} onChangeText={(t) => set({ max: t.replace(/[^\d٠-٩]/g, '') })} keyboardType="number-pad" dir="ltr" />
      </View>
      <T size={15} w="s" style={{ marginTop: 12, marginBottom: 6 }}>{L.t('mCondition')}</T>
      <ChipRow>
        <Chip title={L.t('mAll')} selected={!f.cond} onPress={() => set({ cond: '' })} />
        {CONDITIONS2.map((c) => <Chip key={c.id} title={L.tr(c.name)} selected={f.cond === c.id} onPress={() => set({ cond: c.id })} />)}
      </ChipRow>
      <T size={15} w="s" style={{ marginTop: 12, marginBottom: 6 }}>{L.t('myArea')}</T>
      <ChipRow>
        <Chip title={L.t('mAllAreas')} selected={!f.area} onPress={() => set({ area: '' })} />
        {AREAS.map((a) => <Chip key={a.id} title={L.tr(a.short)} selected={f.area === a.id} onPress={() => set({ area: a.id })} />)}
      </ChipRow>
      <T size={15} w="s" style={{ marginTop: 12, marginBottom: 6 }}>{L.t('mDatePosted')}</T>
      <ChipRow>
        {([0, 1, 7, 30] as const).map((d) => <Chip key={d} title={L.t(d === 0 ? 'mAny' : d === 1 ? 'm24h' : d === 7 ? 'm7d' : 'm30d')} selected={f.days === d} onPress={() => set({ days: d })} />)}
      </ChipRow>
      <View style={{ flexDirection: L.row, gap: 8, marginTop: 12 }}>
        <Chip title={L.t('mLeavingSoon')} selected={f.leaving} onPress={() => set({ leaving: !f.leaving })} style={{ flex: 1 }} />
        <Chip title={L.t('mWithPhotos')} selected={f.photos} onPress={() => set({ photos: !f.photos })} style={{ flex: 1 }} />
      </View>
      <T size={15} w="s" style={{ marginTop: 12, marginBottom: 6 }}>{L.t('mSort')}</T>
      <View style={{ flexDirection: L.row, gap: 8 }}>
        {(['new', 'low', 'high'] as const).map((s) => <Chip key={s} title={L.t(s === 'new' ? 'mSortNew' : s === 'low' ? 'mSortLow' : 'mSortHigh')} selected={f.sort === s} onPress={() => set({ sort: s })} style={{ flex: 1 }} />)}
      </View>
      <View style={{ flexDirection: L.row, gap: 10, marginTop: 16 }}>
        <Btn flex v="outline" title={L.t('mClearAll')} onPress={() => { onApply({ ...NO_FILTERS, q: value.q }); onClose(); }} />
        <Btn flex title={L.t('mShowResults')} onPress={() => { onApply(f); onClose(); }} />
      </View>
    </Sheet>
  );
}
(FilterSheet as any).isSheet = true;

export function Grid({ items, showArea }: { items: Item[]; showArea?: boolean }) {
  const L = useL();
  // 2 columns on phones, 3 or 4 on tablets so cards stay a normal size.
  const [width, setWidth] = useState(360);
  const cols = width >= 900 ? 4 : width >= 600 ? 3 : 2;
  const rows: Item[][] = [];
  for (let i = 0; i < items.length; i += cols) rows.push(items.slice(i, i + cols));
  return (
    <View style={{ gap: 18 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {rows.map((r, i) => (
        <View key={i} style={{ flexDirection: L.row, gap: 12 }}>
          {r.map((it) => <ItemCard key={it.id} it={it} showArea={showArea} />)}
          {Array.from({ length: cols - r.length }, (_, k) => <View key={'f' + k} style={{ flex: 1 }} />)}
        </View>
      ))}
    </View>
  );
}

export function ItemCard({ it, showArea }: { it: Item; showArea?: boolean }) {
  const app = useApp();
  const L = useL();
  const [w, setW] = useState(170);
  const title = useTitle(it.title);
  const label = statusLabel(it, L);
  const bad = it.condition === 'repair' || it.condition === 'parts';
  return (
    <Pressable style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.85 : 1 })} onPress={() => app.push('item', { itemId: it.id })} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <View>
        <Pic pic={it.thumbs?.[0] ?? it.photos[0]} w="100%" h={w} radius={12} />
        {label ? <Label text={label} style={{ position: 'absolute', top: 10, [L.start]: 10 } as any} /> : null}
        {bad ? <View style={{ position: 'absolute', bottom: 8, [L.start]: 8, backgroundColor: C.brown, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 } as any}><T size={12} w="b" color={C.onDanger}>{L.tr(condOf(it.condition).name)}</T></View> : null}
      </View>
      <View style={{ flexDirection: L.row, alignItems: 'baseline', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
        <T size={17} w="b" color={C.primary}>{L.m(it.price)}</T>
        {it.prevPrice ? <T size={13} color={C.sub} style={{ textDecorationLine: 'line-through' }}>{L.m(it.prevPrice)}</T> : null}
      </View>
      <T size={14} color={C.sub}>{title}</T>
      {showArea ? <T size={12} color={C.sub}>{areaShort(it.area, L.lang)}</T> : null}
      {!bad ? <T size={12} color={C.sub}>{L.tr(condOf(it.condition).name)}</T> : null}
    </Pressable>
  );
}
export const _n = clockNow;
