/** Store side: Products page as clean cards (photo, name, price or "From SAR 8", category, Available switch, Edit, "..." menu). */
import { clockNow } from '../core/clock';
import React, { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { TextInput } from '../ui/TextBox';
import { useApp, useL } from '../core/ctx';
import { priceFrom } from '../data/menu';
import { repo } from '../data/repo';
import type { Product } from '../data/types';
import { dayKey } from '../i18n';
import { C, F, R } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Chip, ChipRow, Choice, Empty, Header, IconBtn, Pic, Screen, Sheet, T, Toggle } from '../ui/kit';
import { Pill } from './bits';
import { PinGate, useMyStore } from './owner';
import type { ScreenProps } from './registry';

export function priceText(p: Product, L: ReturnType<typeof useL>) {
  const f = priceFrom(p);
  return f.from ? L.t('fromPrice', { p: L.m(f.price) }) : L.m(f.price);
}

export function StoreProducts(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const s = useMyStore();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [menu, setMenu] = useState<Product | null>(null);
  if (!s) return null;
  const today = dayKey(clockNow());
  const catOf = (p: Product) => p.category?.trim() || (p.kind === 'service' ? L.t('services') : L.t('noCategory'));
  const cats = [...new Set(s.products.map(catOf))];
  const ql = q.trim().toLowerCase();
  const list = s.products
    .slice()
    .sort((a, b) => a.order - b.order)
    .filter((p) => (!cat || catOf(p) === cat) && (!ql || `${p.name.en} ${p.name.ar} ${p.category ?? ''}`.toLowerCase().includes(ql)));
  const moveTo = (p: Product, where: 'top' | 'up' | 'down' | 'bottom') => {
    const n = s.products.length;
    if (where === 'up') repo.moveProduct(s.id, p.id, -1);
    else if (where === 'down') repo.moveProduct(s.id, p.id, 1);
    else for (let i = 0; i < n; i++) repo.moveProduct(s.id, p.id, where === 'top' ? -1 : 1);
  };
  return (
    <PinGate>
      <Screen header={<Header title={L.t('tProducts')} sub={L.tr(s.name)} right={<Btn small title={L.t('addBig')} onPress={() => setAddOpen(true)} style={{ minWidth: 92, height: 44 }} />} />}>
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 10, backgroundColor: C.card, borderRadius: R.field, paddingHorizontal: 14, height: 48, borderWidth: 1, borderColor: C.border }}>
          <Icon name="search" size={20} color={C.sub} />
          <TextInput keyboardAppearance={C.dark ? 'dark' : 'light'}
            value={q}
            onChangeText={setQ}
            placeholder={L.t('searchProducts')}
            placeholderTextColor={C.placeholder}
            style={{ flex: 1, minWidth: 0, fontFamily: F.regular, fontSize: 16, color: C.ink, textAlign: L.rtl || /[؀-ۿ]/.test(q) ? 'right' : 'left', ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null) }}
          />
          {q ? <Pressable onPress={() => setQ('')} hitSlop={10}><Icon name="x" size={18} color={C.sub} /></Pressable> : null}
        </View>
        <View style={{ marginTop: 10 }}>
          <ChipRow>
            <Chip title={L.t('allFilter')} selected={!cat} onPress={() => setCat('')} />
            {cats.map((c) => <Chip key={c} title={c} selected={cat === c} onPress={() => setCat(c)} />)}
          </ChipRow>
        </View>
        <View style={{ gap: 12, marginTop: 12 }}>
          {list.length ? list.map((p) => (
            <View key={p.id} style={{ backgroundColor: C.card, borderRadius: 14, padding: 12, opacity: p.available ? 1 : 0.6 }}>
              <View style={{ flexDirection: L.row, gap: 12 }}>
                <Pressable onPress={() => app.viewPhotos(p.pics)}><Pic pic={p.pics[0]} w={76} h={76} radius={10} /></Pressable>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T size={16} w="b">{L.tr(p.name)}</T>
                  <T size={15} w="s" color={C.primary}>{priceText(p, L)}{p.kind === 'service' ? ` · ${L.t('minShort', { n: p.minutes ?? 30 })}` : ''}</T>
                  <T size={13} color={C.sub}>{catOf(p)}</T>
                  {p.soldOutToday === today ? <Pill text={L.t('soldOutToday')} tone="brown" /> : null}
                </View>
                <IconBtn name="more" label={L.t('moreActions')} onPress={() => setMenu(p)} bg={C.tab} size={40} />
              </View>
              <View style={{ flexDirection: L.row, alignItems: 'center', gap: 10, marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.border }}>
                <Toggle on={p.available} onChange={(v) => repo.upsertProduct(s.id, { ...p, available: v })} />
                <View style={{ flex: 1 }}><T size={14} w="s" color={p.available ? C.primary : C.sub}>{L.t('available')}</T></View>
                <Btn small v="outline" icon="edit" title={L.t('edit')} onPress={() => app.push('productEdit', { productId: p.id })} style={{ minWidth: 100, height: 44 }} />
              </View>
            </View>
          )) : <Empty text={L.t('noneHere')} />}
        </View>
        <Sheet visible={addOpen} onClose={() => setAddOpen(false)}>
          <T size={20} w="b" style={{ marginBottom: 12 }}>{L.t('whatToAdd')}</T>
          <View style={{ gap: 10 }}>
            <Choice title={L.t('kindProduct')} sub={L.t('productSub')} left={<Icon name="box" color={C.primary} />} onPress={() => { setAddOpen(false); app.push('productEdit', { kind: 'product' }); }} />
            <Choice title={L.t('kindService')} sub={L.t('serviceSub')} left={<Icon name="clock" color={C.primary} />} onPress={() => { setAddOpen(false); app.push('productEdit', { kind: 'service' }); }} />
          </View>
        </Sheet>
        <Sheet visible={!!menu} onClose={() => setMenu(null)}>
          {menu ? (
            <View style={{ gap: 10 }}>
              <T size={18} w="b">{L.tr(menu.name)}</T>
              <Choice title={L.t('duplicate')} onPress={() => { repo.duplicateProduct(s.id, menu.id); setMenu(null); }} />
              {menu.kind === 'product' ? <Choice title={L.t('soldOutToday')} selected={menu.soldOutToday === today} onPress={() => { repo.upsertProduct(s.id, { ...menu, soldOutToday: menu.soldOutToday === today ? undefined : today }); setMenu(null); }} /> : null}
              <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8 }}>
                <Chip title={L.t('moveTop')} onPress={() => { moveTo(menu, 'top'); setMenu(null); }} />
                <Chip title={L.t('moveUp')} onPress={() => { moveTo(menu, 'up'); setMenu(null); }} />
                <Chip title={L.t('moveDown')} onPress={() => { moveTo(menu, 'down'); setMenu(null); }} />
                <Chip title={L.t('moveBottom')} onPress={() => { moveTo(menu, 'bottom'); setMenu(null); }} />
              </View>
              <Btn v="danger" icon="trash" title={L.t('delete')} onPress={async () => { const m = menu; setMenu(null); if (!(await app.confirm({ title: L.t('deleteProductQ', { n: L.tr(m.name) }), text: L.t('deleteProductText'), yes: L.t('yesDelete'), danger: true }))) return; repo.deleteProduct(s.id, m.id); app.toast(L.t('deletedX')); }} />
            </View>
          ) : null}
        </Sheet>
      </Screen>
    </PinGate>
  );
}
