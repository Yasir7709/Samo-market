import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { repo, storeWeek, useDB } from '../data/repo';
import type { DB, Product, Store, StoreOrder } from '../data/types';
import { cleanPriceInput, parsePrice } from '../i18n';
import { C } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Chip, ChipRow, Empty, Field, Gap, Header, MoneyCard, Pic, Screen, SwitchRow, T, Toggle } from '../ui/kit';
import { orderLine, orderTitle, StatusPill } from './orders';
import type { ScreenProps } from './registry';
import { PhotoSheet } from './shared';

function useMyStore(): { stores: Store[]; store: Store | undefined; pick: (id: string) => void } {
  const app = useApp();
  const db = useDB();
  const stores = db.stores.filter((s) => s.ownerId === app.session.userId);
  const store = stores.find((s) => s.id === app.session.storeId) ?? stores[0];
  return { stores, store, pick: (id) => app.setSession({ storeId: id }) };
}

function StorePicker() {
  const L = useL();
  const { stores, store, pick } = useMyStore();
  if (stores.length < 2) return null;
  return (
    <View style={{ marginBottom: 14 }}>
      <ChipRow>
        {stores.map((s) => (
          <Chip key={s.id} title={`${L.tr(s.name)}${s.approval === 'pending' ? ` · ${L.t('pending')}` : s.approval === 'rejected' ? ` · ${L.t('storeRejected')}` : ''}`} selected={store?.id === s.id} onPress={() => pick(s.id)} />
        ))}
      </ChipRow>
    </View>
  );
}

function picOf(o: StoreOrder, db: DB) {
  const s = db.stores.find((x) => x.id === o.storeId);
  if (o.kind === 'booking') return s?.products.find((p) => p.id === o.lines[0]?.productId)?.pic ?? s?.cover ?? '';
  return s?.products.find((p) => p.id === o.lines[0]?.productId)?.pic ?? s?.cover ?? '';
}

function OrderCard({ o }: { o: StoreOrder }) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const action =
    o.status === 'new' ? { t: L.t('accept'), s: 'accepted' as const }
      : o.status === 'accepted' ? { t: L.t('markReady'), s: 'ready' as const }
        : o.status === 'ready' ? { t: L.t('complete'), s: 'completed' as const } : null;
  return (
    <Pressable onPress={() => app.push('orderDetail', { orderId: o.id })} style={{ flexDirection: L.row, alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border }}>
      <Pic pic={picOf(o, db)} w={60} h={60} radius={10} />
      <View style={{ flex: 1 }}>
        <T size={16} w="s">
          {orderTitle(o, L)}
        </T>
        <T size={14} color={C.sub}>
          {orderLine(o, L)}
        </T>
        {o.status !== 'new' ? <StatusPill s={o.status} /> : null}
      </View>
      {action ? (
        <View style={{ alignItems: 'center', gap: 2 }}>
          <Btn small title={action.t} onPress={() => repo.setOrderStatus(o.id, action.s)} style={{ minWidth: 92 }} />
          {o.status === 'new' ? (
            <Pressable onPress={() => repo.setOrderStatus(o.id, 'cancelled')} hitSlop={8} style={{ paddingVertical: 4 }}>
              <T size={13} w="s" color={C.sub} center>
                {L.t('reject')}
              </T>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
}

export function Dashboard(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const { store } = useMyStore();
  if (!store) {
    return (
      <Screen header={<Header title={L.t('tDashboard')} />}>
        <Empty text={L.t('pendingApproval')} icon="store" />
      </Screen>
    );
  }
  const w = storeWeek(db, store.id);
  const orders = db.orders.filter((o) => o.storeId === store.id);
  const fresh = orders.filter((o) => o.status === 'new');
  const going = orders.filter((o) => o.status === 'accepted' || o.status === 'ready');
  return (
    <Screen footer={<Btn title={L.t('addProduct')} onPress={() => app.push('productEdit', { storeId: store.id })} />}>
      <View style={{ flexDirection: L.row, alignItems: 'center', gap: 12, paddingTop: 14, marginBottom: 14 }}>
        <View style={{ flex: 1 }}>
          <T size={26} w="b">
            {L.tr(store.name)}
          </T>
          <T size={14} color={C.sub}>
            {L.t('listingFree')}
            {store.approval !== 'approved' ? ` · ${store.approval === 'pending' ? L.t('pendingApproval') : L.t('storeRejected')}` : ''}
          </T>
        </View>
        <View style={{ alignItems: 'center', gap: 4 }}>
          <Toggle on={store.isOpen} onChange={(v) => repo.setStoreOpen(store.id, v)} />
          <T size={12} w="s" color={store.isOpen ? C.ink : C.sub} center>
            {store.isOpen ? L.t('open') : L.t('closed')}
          </T>
        </View>
      </View>
      <StorePicker />
      <MoneyCard label={L.t('receiveWeek')} amount={L.m(w.receive)} rows={[
        { k: L.t('salesLbl'), v: L.m(w.sales) },
        { k: L.t('appFee5', { r: L.pct(db.settings.storeFee) }), v: L.m(-w.fees) },
      ]} />
      <T size={18} w="b" style={{ marginTop: 24 }}>
        {L.t('newOrders')} {fresh.length ? `(${fresh.length})` : ''}
      </T>
      {fresh.length ? fresh.map((o) => <OrderCard key={o.id} o={o} />) : <T color={C.sub} style={{ marginTop: 8 }}>{L.t('noNewOrders')}</T>}
      {going.length ? (
        <>
          <T size={18} w="b" style={{ marginTop: 24 }}>
            {L.t('inProgress')}
          </T>
          {going.map((o) => <OrderCard key={o.id} o={o} />)}
        </>
      ) : null}
    </Screen>
  );
}

export function StoreOrders(_: ScreenProps) {
  const L = useL();
  const db = useDB();
  const { store } = useMyStore();
  const [seg, setSeg] = useState<'new' | 'going' | 'completed' | 'cancelled' | 'bookings'>('new');
  if (!store) return <Screen header={<Header title={L.t('allOrders')} />}><Empty text={L.t('noneHere')} /></Screen>;
  const all = db.orders.filter((o) => o.storeId === store.id);
  const pick = (k: typeof seg) =>
    k === 'new' ? all.filter((o) => o.status === 'new')
      : k === 'going' ? all.filter((o) => o.status === 'accepted' || o.status === 'ready')
        : k === 'bookings' ? all.filter((o) => o.kind === 'booking')
          : all.filter((o) => o.status === k);
  const segs: { id: typeof seg; title: string }[] = [
    { id: 'new', title: L.t('newOrders') }, { id: 'going', title: L.t('inProgress') }, { id: 'bookings', title: L.t('bookings') },
    { id: 'completed', title: L.t('completedOrders') }, { id: 'cancelled', title: L.tr({ en: 'Cancelled', ar: 'ملغية' }) },
  ];
  const list = pick(seg);
  return (
    <Screen header={<Header title={L.t('allOrders')} sub={L.tr(store.name)} />}>
      <StorePicker />
      <ChipRow>
        {segs.map((s) => (
          <Chip key={s.id} title={`${s.title} (${pick(s.id).length})`} selected={seg === s.id} onPress={() => setSeg(s.id)} />
        ))}
      </ChipRow>
      <Gap h={6} />
      {list.length ? list.map((o) => <OrderCard key={o.id} o={o} />) : <Empty text={L.t('noneHere')} />}
    </Screen>
  );
}

export function Menu(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const { store } = useMyStore();
  if (!store) return <Screen header={<Header title={L.t('menu')} />}><Empty text={L.t('noneHere')} /></Screen>;
  return (
    <Screen header={<Header title={store.kind === 'barber' ? L.t('services') : L.t('menu')} sub={L.tr(store.name)} />} footer={<Btn title={L.t('addProduct')} onPress={() => app.push('productEdit', { storeId: store.id })} />}>
      <StorePicker />
      {store.products.map((p) => (
        <Pressable key={p.id} onPress={() => app.push('productEdit', { storeId: store.id, productId: p.id })} style={{ flexDirection: L.row, alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border, opacity: p.hidden ? 0.5 : 1 }}>
          <Pic pic={p.pic} w={64} h={64} radius={10} />
          <View style={{ flex: 1 }}>
            <T size={16} w="s">
              {L.tr(p.name)}
            </T>
            <T size={14} color={C.sub}>
              {L.m(p.price)}
              {p.kind === 'service' ? ` · ${L.t('minutes', { n: p.minutes ?? 30 })}` : ''}
              {p.hidden ? ` · ${L.t('hidden')}` : ''}
            </T>
          </View>
          <Icon name="edit" size={20} color={C.sub} />
        </Pressable>
      ))}
    </Screen>
  );
}

export function ProductEdit({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const mine = db.stores.filter((s) => s.ownerId === app.session.userId);
  const store = db.stores.find((s) => s.id === (params.storeId ?? app.session.storeId)) ?? mine[0];
  const existing = store?.products.find((p) => p.id === params.productId);
  const [kind, setKind] = useState<'product' | 'service'>(existing?.kind ?? (store?.kind === 'barber' ? 'service' : 'product'));
  const [en, setEn] = useState(existing?.name.en ?? '');
  const [ar, setAr] = useState(existing?.name.ar ?? '');
  const [price, setPrice] = useState(existing ? String(existing.price) : '');
  const [minutes, setMinutes] = useState(existing?.minutes ?? 30);
  const [pic, setPic] = useState(existing?.pic ?? '');
  const [hidden, setHidden] = useState(!!existing?.hidden);
  const [photoOpen, setPhotoOpen] = useState(false);
  if (!store) return <Screen header={<Header />}><Empty text={L.t('noneHere')} /></Screen>;
  const p = parsePrice(price);
  const save = () => {
    if (!en.trim() || !ar.trim()) return app.toast(L.t('needTitle'));
    if (!(p > 0)) return app.toast(L.t('needPrice'));
    if (!pic) return app.toast(L.t('needPhoto'));
    const prod: Product = { id: existing?.id ?? repo.newProductId(), name: { en: en.trim(), ar: ar.trim() }, price: p, pic, kind, minutes: kind === 'service' ? minutes : undefined, hidden };
    repo.upsertProduct(store.id, prod);
    app.toast(L.t('savedChanges'));
    app.pop();
  };
  return (
    <Screen header={<Header title={existing ? L.t('editProduct') : L.t('addProduct')} sub={L.tr(store.name)} />} footer={<Btn title={L.t('save')} onPress={save} />}>
      <View style={{ flexDirection: L.row, gap: 10 }}>
        <Chip title={L.t('kindProduct')} selected={kind === 'product'} onPress={() => setKind('product')} style={{ flex: 1 }} />
        <Chip title={L.t('kindService')} selected={kind === 'service'} onPress={() => setKind('service')} style={{ flex: 1 }} />
      </View>
      <T size={15} w="s" style={{ marginTop: 18, marginBottom: 8 }}>
        {L.t('photo')}
      </T>
      <Pressable onPress={() => setPhotoOpen(true)} style={{ alignSelf: L.rtl ? 'flex-end' : 'flex-start' }}>
        {pic ? <Pic pic={pic} w={110} h={110} radius={12} /> : (
          <View style={{ width: 110, height: 110, borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.red, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card }}>
            <Icon name="camera" size={24} color={C.red} />
            <T size={12} w="s" color={C.red} center>
              {L.t('addPhoto')}
            </T>
          </View>
        )}
      </Pressable>
      <Field style={{ marginTop: 18 }} label={L.t('nameEn')} value={en} onChangeText={setEn} dir="ltr" placeholder="Cherry cake" />
      <Field style={{ marginTop: 14 }} label={L.t('nameAr')} value={ar} onChangeText={setAr} dir="rtl" placeholder="كيكة الكرز" />
      <Field style={{ marginTop: 14 }} label={L.t('priceSar')} value={price} onChangeText={(s) => setPrice(cleanPriceInput(s))} keyboardType="decimal-pad" dir="ltr" suffix={L.t('riyals')} />
      {kind === 'service' ? (
        <>
          <T size={15} w="s" style={{ marginTop: 18, marginBottom: 8 }}>
            {L.t('time')}
          </T>
          <ChipRow>
            {[30, 45, 60, 90].map((m) => (
              <Chip key={m} title={L.t('minutes', { n: m })} selected={minutes === m} onPress={() => setMinutes(m)} />
            ))}
          </ChipRow>
        </>
      ) : null}
      <View style={{ marginTop: 14 }}>
        <SwitchRow title={L.t('hideItem')} on={hidden} onChange={setHidden} />
      </View>
      <PhotoSheet store visible={photoOpen} onClose={() => setPhotoOpen(false)} onPicked={(ps) => ps[0] && setPic(ps[0])} />
    </Screen>
  );
}
