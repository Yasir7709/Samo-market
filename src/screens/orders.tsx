import React, { useState } from 'react';
import { View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { repo, useDB } from '../data/repo';
import type { OrderStatus, StoreOrder } from '../data/types';
import { ago, cleanPriceInput, countdown, dayKeyLabel, parsePrice, PAY_NAMES, STATUS_NAMES, timeLabel, tr } from '../i18n';
import { C } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Card, Chip, ChipRow, Divider, Empty, Field, Gap, Header, KV, LinkBtn, Notice, Pic, Screen, T, useInterval } from '../ui/kit';
import type { ScreenProps } from './registry';
import { ItemRow } from './shared';

type Seg = 'holds' | 'purchases' | 'storeOrders' | 'bookings' | 'saved2';

export function orderTitle(o: StoreOrder, L: ReturnType<typeof useL>) {
  return o.lines.map((l) => `${l.qty} ${L.tr(l.name)}`).join(L.rtl ? '، ' : ', ');
}

export function orderLine(o: StoreOrder, L: ReturnType<typeof useL>) {
  const c = L.rtl ? '، ' : ', ';
  if (o.kind === 'booking' && o.booking) return `${dayKeyLabel(o.booking.day, L.lang)} ${Number(o.booking.day.slice(8))}${c}${timeLabel(o.booking.time, L.lang)}${c}${L.m(o.total)}`;
  const how = o.delivery === 'delivery' ? L.t('storeDelivery') : L.t('pickup');
  return `${how}${o.readyAt ? `${c}${timeLabel(o.readyAt, L.lang)}` : ''}${c}${L.m(o.total)}`;
}

export function StatusPill({ s }: { s: OrderStatus }) {
  const L = useL();
  const bg = s === 'new' ? C.selBg : s === 'completed' ? C.greenBg : s === 'cancelled' ? C.tab : C.notice;
  const fg = s === 'new' ? C.red : s === 'completed' ? C.green : s === 'cancelled' ? C.sub : C.ink;
  return (
    <View style={{ alignSelf: L.rtl ? 'flex-end' : 'flex-start', backgroundColor: bg, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 1, marginTop: 4 }}>
      <T size={12} w="s" color={fg}>
        {L.tr(STATUS_NAMES[s])}
      </T>
    </View>
  );
}

export function Orders(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const [seg, setSeg] = useState<Seg>('holds');
  const [, tick] = useState(0);
  useInterval(() => tick((n) => n + 1), 1000);
  const holds = db.items.filter((x) => x.status === 'hold' && x.hold?.buyerId === me);
  const purchases = db.sales.filter((s) => s.buyerId === me).sort((a, b) => (a.buyerStatus === 'pending' ? 0 : 1) - (b.buyerStatus === 'pending' ? 0 : 1) || b.at - a.at);
  const orders = db.orders.filter((o) => o.buyerId === me && o.kind === 'order');
  const bookings = db.orders.filter((o) => o.buyerId === me && o.kind === 'booking');
  const saved = db.items.filter((x) => x.savedBy.includes(me) && x.status !== 'removed');
  const segs: { id: Seg; n: number }[] = [
    { id: 'holds', n: holds.length }, { id: 'purchases', n: purchases.length }, { id: 'storeOrders', n: orders.length }, { id: 'bookings', n: bookings.length }, { id: 'saved2', n: saved.length },
  ];
  return (
    <Screen header={<Header title={L.t('myOrders')} />}>
      <ChipRow>
        {segs.map((s) => (
          <Chip key={s.id} title={`${L.t(s.id)} ${s.n ? `(${s.n})` : ''}`.trim()} selected={seg === s.id} onPress={() => setSeg(s.id)} />
        ))}
      </ChipRow>
      <Gap h={8} />
      {seg === 'holds' ? (
        holds.length ? holds.map((it) => (
          <ItemRow key={it.id} pic={it.photos[0]} title={L.tr(it.title)} onPress={() => app.push('hold', { itemId: it.id })}
            line={<T size={15} w="b" color={C.red}>{L.m(it.price)}</T>} line2={`${L.t('timeLeft')} ${countdown((it.hold?.until ?? 0) - Date.now())}`} />
        )) : <Empty text={L.t('noneHere')} />
      ) : null}
      {seg === 'purchases' ? (
        purchases.length ? purchases.map((s) => {
          const it = db.items.find((x) => x.id === s.itemId);
          return (
            <ItemRow key={s.id} pic={it?.photos[0] ?? ''} title={L.tr(it?.title)} onPress={() => app.push('confirmSale', { saleId: s.id })}
              line={<T size={15} w="b" color={C.red}>{L.m(s.price)}</T>} line2={`${L.t('paidCash')} · ${ago(s.at, L.lang)}`}
              tag={s.buyerStatus === 'pending' ? L.t('pleaseConfirm') : null} />
          );
        }) : <Empty text={L.t('noneHere')} />
      ) : null}
      {seg === 'storeOrders' || seg === 'bookings' ? (
        (seg === 'storeOrders' ? orders : bookings).length ? (seg === 'storeOrders' ? orders : bookings).map((o) => {
          const s = db.stores.find((x) => x.id === o.storeId);
          return (
            <ItemRow key={o.id} pic={o.kind === 'booking' ? s?.cover ?? '' : s?.products.find((p) => p.id === o.lines[0]?.productId)?.pic ?? s?.cover ?? ''}
              title={orderTitle(o, L)} line={`${L.tr(s?.name)} · ${orderLine(o, L)}`} onPress={() => app.push('orderDetail', { orderId: o.id })}
              right={null} line2={undefined} tag={null} />
          );
        }) : <Empty text={L.t('noneHere')} />
      ) : null}
      {seg === 'saved2' ? (
        saved.length ? saved.map((it) => (
          <ItemRow key={it.id} pic={it.photos[0]} title={L.tr(it.title)} onPress={() => app.push('item', { itemId: it.id })} line={<T size={15} w="b" color={C.red}>{L.m(it.price)}</T>} />
        )) : <Empty text={L.t('noneHere')} />
      ) : null}
    </Screen>
  );
}

const FLOW: OrderStatus[] = ['new', 'accepted', 'ready', 'completed'];

export function OrderDetail({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const o = db.orders.find((x) => x.id === params.orderId);
  if (!o) return null;
  const s = db.stores.find((x) => x.id === o.storeId)!;
  const me = app.session.userId!;
  const owner = s.ownerId === me;
  const buyer = repo.user(o.buyerId);
  const step = FLOW.indexOf(o.status);
  let footer: React.ReactNode = null;
  if (owner) {
    if (o.status === 'new') footer = (
      <View style={{ flexDirection: L.row, gap: 12 }}>
        <Btn flex v="outline" title={L.t('reject')} onPress={() => repo.setOrderStatus(o.id, 'cancelled')} />
        <Btn flex title={L.t('accept')} onPress={() => repo.setOrderStatus(o.id, 'accepted')} />
      </View>
    );
    else if (o.status === 'accepted') footer = <Btn title={L.t('markReady')} onPress={() => repo.setOrderStatus(o.id, 'ready')} />;
    else if (o.status === 'ready') footer = <Btn title={L.t('complete')} onPress={() => repo.setOrderStatus(o.id, 'completed')} />;
  } else if (o.status === 'new') {
    footer = <Btn v="outline" title={L.t('cancelOrder')} onPress={() => { repo.buyerCancelOrder(o.id); app.toast(L.t('orderCancelled')); }} />;
  }
  return (
    <Screen header={<Header title={o.kind === 'booking' ? L.t('booking') : L.t('order')} sub={L.tr(s.name)} />} footer={footer}>
      <Gap h={6} />
      <Card>
        <View style={{ flexDirection: L.row, gap: 12, alignItems: 'center' }}>
          <Pic pic={o.kind === 'booking' ? s.cover : s.products.find((p) => p.id === o.lines[0]?.productId)?.pic ?? s.cover} w={64} h={64} radius={10} />
          <View style={{ flex: 1 }}>
            <T size={16} w="s">
              {orderTitle(o, L)}
            </T>
            <T size={14} color={C.sub}>
              {orderLine(o, L)}
            </T>
            <StatusPill s={o.status} />
          </View>
        </View>
      </Card>
      <T size={17} w="b" style={{ marginTop: 22, marginBottom: 12 }}>
        {L.t('orderSteps')}
      </T>
      {o.status === 'cancelled' ? (
        <Notice title={L.t('refunded')} />
      ) : (
        <View style={{ gap: 0 }}>
          {FLOW.map((f, i) => (
            <View key={f} style={{ flexDirection: L.row, alignItems: 'center', gap: 12, minHeight: 44 }}>
              <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: i <= step ? C.red : C.card, borderWidth: i <= step ? 0 : 1.5, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }}>
                {i <= step ? <Icon name="check" size={16} color={C.white} stroke={2.6} /> : null}
              </View>
              <T size={16} w={i === step ? 'b' : 'r'} color={i <= step ? C.ink : C.sub}>
                {L.tr(STATUS_NAMES[f])}
              </T>
            </View>
          ))}
        </View>
      )}
      <Divider style={{ marginVertical: 18 }} />
      {o.lines.map((l) => (
        <KV key={l.productId} k={`${l.qty} × ${L.tr(l.name)}`} v={L.m(l.qty * l.price)} />
      ))}
      {o.kind === 'order' ? <KV k={o.delivery === 'delivery' ? L.t('delivery') : L.t('pickup')} v={o.deliveryFee ? L.m(o.deliveryFee) : L.t('free')} /> : null}
      <KV k={L.t('total')} v={L.m(o.total)} bold size={18} />
      <KV k={L.t('payWith')} v={tr(PAY_NAMES[o.payMethod], L.lang)} sub />
      {owner ? (
        <>
          <KV k={L.t('appFee5', { r: L.pct(o.feeRate) })} v={L.m(-o.fee)} sub />
          <KV k={L.t('youReceive')} v={L.m(o.total - o.fee)} bold />
          <KV k={L.t('buyer')} v={L.tr(buyer?.name)} sub />
        </>
      ) : null}
    </Screen>
  );
}

/** The buyer confirms the price the seller entered (cash sales). */
export function ConfirmSale({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const sale = db.sales.find((x) => x.id === params.saleId);
  const it = db.items.find((x) => x.id === sale?.itemId);
  if (!sale || !it) return null;
  const seller = repo.user(sale.sellerId);
  const mine = sale.buyerId === app.session.userId;
  const open = mine && sale.buyerStatus === 'pending';
  const p = parsePrice(value);
  let footer: React.ReactNode = <Btn title={L.t('done')} onPress={app.pop} />;
  if (open && editing) {
    footer = <Btn title={L.t('sendToSeller')} disabled={!(p > 0)} onPress={() => { repo.buyerClaim(sale.id, p); app.toast(L.t('claimSent')); app.pop(); }} />;
  } else if (open) {
    footer = (
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: L.row, gap: 12 }}>
          <Btn flex v="outline" title={L.t('editPrice')} onPress={() => { setValue(String(sale.price)); setEditing(true); }} />
          <Btn flex title={L.t('yes')} onPress={() => { repo.buyerConfirm(sale.id); app.toast(L.t('thanksConfirm')); app.pop(); }} />
        </View>
        <LinkBtn title={L.t('didntBuy')} onPress={() => { repo.buyerDeny(sale.id); app.toast(L.t('denySent')); app.pop(); }} style={{ alignSelf: 'center' }} />
      </View>
    );
  }
  return (
    <Screen header={<Header title={L.t('purchases')} />} footer={footer}>
      <Pic pic={it.photos[0]} w="100%" h={220} radius={12} />
      <T size={24} w="b" style={{ marginTop: 18 }}>
        {L.t('confirmTitle', { p: L.m(sale.price) })}
      </T>
      <T size={15} color={C.sub} style={{ marginTop: 4 }}>
        {L.tr(it.title)} · {L.t('confirmSub', { s: L.tr(seller?.name) })}
      </T>
      {open && editing ? (
        <Field style={{ marginTop: 18 }} label={L.t('whatPaid')} value={value} onChangeText={(t) => setValue(cleanPriceInput(t))} keyboardType="decimal-pad" big suffix={L.t('riyals')} dir="ltr" autoFocus />
      ) : null}
      {!open ? <Notice style={{ marginTop: 18 }} title={L.t('answered')} /> : null}
    </Screen>
  );
}
