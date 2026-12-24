import { clockNow } from '../core/clock';
import React, { useMemo, useState } from 'react';
import { Platform, Pressable, Share, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { repo, useDB } from '../data/repo';
import { cardTotals, paymentRows, paymentsCsv, paymentTotals, PaymentRow, PayStatus, periodStart } from '../data/payments';
import type { CostKey } from '../data/fees';
import type { CardType } from '../data/types';
import { ago, dateLabel, dayKey, timeLabel, clockOf } from '../i18n';
import { C } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Card, Chip, ChipRow, Divider, Empty, Field, Gap, Header, KV, MoneyCard, Screen, Segments, T } from '../ui/kit';
import { Pill } from './bits';
import { orderTitle } from './orders';
import type { ScreenProps } from './registry';

export function payStatusText(s: PayStatus, L: ReturnType<typeof useL>) {
  return { held: L.t('psHeld'), released: L.t('psReleased'), failed: L.t('psFailed'), paid: L.t('psPaid'), refunded_balance: L.t('psRefBalance'), refunded_card: L.t('psRefCard'), refund_pending: L.t('psRefPending'), refund_requested: L.t('psRefRequested') }[s];
}
const tone = (s: PayStatus) => (s === 'paid' ? 'olive' : s === 'held' || s === 'refund_requested' || s === 'refund_pending' ? 'notice' : s === 'released' ? 'gray' : 'brown') as 'olive' | 'notice' | 'brown' | 'gray';

async function exportCsv(csv: string) {
  const name = `village-payments-${dayKey(clockNow())}.csv`;
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }
  try {
    const FS = await import('expo-file-system/legacy');
    const path = `${FS.cacheDirectory}${name}`;
    await FS.writeAsStringAsync(path, csv);
    await Share.share(Platform.OS === 'ios' ? { url: path } : { message: csv, title: name });
  } catch {
    await Share.share({ message: csv });
  }
}

/** Admin → Payments: totals for today, week and month (10% and 3% fees apart), filters by store, customer and date, and export. */
export function AdminPayments(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [period, setPeriod] = useState<'today' | 'week' | 'month'>('week');
  const [store, setStore] = useState<string>('');
  const [user, setUser] = useState<string>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const all = useMemo(() => paymentRows(db), [db.orders, db.refunds, db.settings]);
  const totals = paymentTotals(db, all, periodStart(period));
  const customers = [...new Set(all.map((r) => r.buyerId))];
  const okDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
  const list = all.filter((r) => (!store || r.storeId === store) && (!user || r.buyerId === user) && (!okDate(from) || dayKey(r.at) >= from) && (!okDate(to) || dayKey(r.at) <= to));
  const perCard = cardTotals(list.filter((r) => r.at >= periodStart(period)));
  return (
    <Screen header={<Header title={L.t('paymentsPage')} sub={L.t('admin')} />} footer={<Btn title={L.t('exportFile')} onPress={async () => { await exportCsv(paymentsCsv(db, list)); app.toast(L.t('exported', { n: list.length })); }} />}>
      <Segments items={[{ id: 'today', title: L.t('pToday') }, { id: 'week', title: L.t('pWeek') }, { id: 'month', title: L.t('pMonth') }]} value={period} onChange={(v) => setPeriod(v as any)} />
      <Gap h={12} />
      <MoneyCard label={`${L.t('appKeeps')} · ${L.t('paymentsN', { n: totals.count })}`} amount={L.m(totals.appKeeps)} rows={[
        { k: L.t('customerPaid'), v: L.m(totals.customerPaid) },
        { k: L.t('heldTotal'), v: L.m(totals.held) },
        { k: L.t('storeFees10'), v: L.m(totals.storeFees) },
        { k: L.t('saleFees3'), v: L.m(totals.saleFeesEarned) },
        { k: L.t('saleFeesCollected'), v: L.m(totals.saleFeesCollected) },
        { k: L.t('smallFeesTotal'), v: L.m(totals.smallFees) },
        { k: L.t('storeReceives'), v: L.m(totals.storeReceives) },
        { k: L.t('refundsTotal'), v: L.m(totals.refunds) },
        { k: L.t('cardCostShort'), v: L.m(-totals.cardCost) },
      ]} />
      <T size={15} w="s" style={{ marginTop: 14, marginBottom: 6 }}>{L.t('perCardTotals')}</T>
      <Card>
        {(['mada', 'saudi', 'foreign'] as const).map((k) => { const t = perCard[k]; return <KV key={k} k={`${cardName(k, L)} · ${t?.n ?? 0}`} v={`−${L.m(t?.cost ?? 0)} → ${L.m(t?.keeps ?? 0)}`} />; })}
      </Card>
      <T size={15} w="s" style={{ marginTop: 16, marginBottom: 8 }}>{L.t('filters')}</T>
      <ChipRow>
        <Chip title={L.t('allStores')} selected={!store} onPress={() => setStore('')} />
        {db.stores.filter((s) => all.some((r) => r.storeId === s.id)).map((s) => <Chip key={s.id} title={L.tr(s.name)} selected={store === s.id} onPress={() => setStore(s.id)} />)}
      </ChipRow>
      <Gap h={8} />
      <ChipRow>
        <Chip title={L.t('allUsers')} selected={!user} onPress={() => setUser('')} />
        {customers.map((u) => <Chip key={u} title={repo.user(u)?.name ?? u} selected={user === u} onPress={() => setUser(u)} />)}
      </ChipRow>
      <View style={{ flexDirection: L.row, gap: 10, marginTop: 8 }}>
        <Field style={{ flex: 1 }} label={L.t('fromDate')} value={from} onChangeText={setFrom} dir="ltr" placeholder={dayKey(clockNow() - 7 * 86400000)} />
        <Field style={{ flex: 1 }} label={L.t('toDate')} value={to} onChangeText={setTo} dir="ltr" placeholder={dayKey(clockNow())} />
      </View>
      <T size={13} color={C.sub} style={{ marginTop: 10 }}>{L.t('paymentsN', { n: list.length })}</T>
      {list.length ? list.map((r) => <PaymentItem key={r.orderId} r={r} />) : <Empty text={L.t('noneHere')} />}
    </Screen>
  );
}

function PaymentItem({ r }: { r: PaymentRow }) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const o = db.orders.find((x) => x.id === r.orderId);
  return (
    <Pressable onPress={() => app.push('adminPayment', { orderId: r.orderId })} style={{ flexDirection: L.row, alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: r.loss ? 8 : 0, borderRadius: r.loss ? 10 : 0, backgroundColor: r.loss ? '#F6E7DE' : 'transparent', borderBottomWidth: 1, borderBottomColor: C.border }}>
      <View style={{ flex: 1 }}>
        <T size={15} w="s">{`${L.tr(db.stores.find((s) => s.id === r.storeId)?.name)} · ${repo.user(r.buyerId)?.name ?? ''}`}</T>
        <T size={13} color={C.sub}>{`${o ? orderTitle(o, L) : ''} · ${ago(r.at, L.lang)}`}</T>
        <T size={13} color={C.sub}>{`${L.t('customerPaid')} ${L.m(r.customerPaid)} · ${cardName(r.cardType, L)}${r.smallFee ? ` · ${L.t('smallFeeLine')} ${L.m(r.smallFee)}` : ''}${r.saleFee ? ` · ${L.t('unpaidSaleFee')} ${L.m(r.saleFee)}` : ''}`}</T>
        <T size={13} w="s" color={r.loss ? C.brown : C.sub}>{`${L.t('appEarns')} ${L.m(r.appEarns)} · ${L.t('cardCostShort')} −${L.m(r.cardCost)} · ${L.t('appKeeps')} ${L.m(r.appKeeps)}`}</T>
        {r.loss ? <T size={12} w="s" color={C.brown}>{lossText(r, L)}</T> : null}
        <Pill text={payStatusText(r.status, L)} tone={tone(r.status)} />
      </View>
      <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />
    </Pressable>
  );
}

/** One payment, broken down: customer paid | store order | unpaid sale fee → store receives | app earns | card cost | app keeps | status. */
export function AdminPayment({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const r = paymentRows(db).find((x) => x.orderId === params.orderId);
  const o = db.orders.find((x) => x.id === params.orderId);
  if (!r || !o) return <Screen header={<Header title={L.t('paymentDetail')} />}><Empty text={L.t('noneHere')} /></Screen>;
  const s = db.stores.find((x) => x.id === r.storeId);
  const sale = r.saleId ? db.sales.find((x) => x.id === r.saleId) : undefined;
  const saleItem = sale ? db.items.find((x) => x.id === sale.itemId) : undefined;
  return (
    <Screen header={<Header title={L.t('paymentDetail')} sub={`${L.tr(s?.name)} · ${repo.user(r.buyerId)?.name ?? ''}`} />}>
      <T size={14} color={C.sub}>{`${orderTitle(o, L)} · ${dateLabel(r.at, L.lang)} ${timeLabel(clockOf(r.at), L.lang)}`}</T>
      <Pill text={payStatusText(r.status, L)} tone={tone(r.status)} />
      {r.ref ? <T size={12} color={C.sub} ltr>{L.t('payRef', { r: r.ref })}</T> : null}
      <Card style={{ marginTop: 14 }}>
        <KV k={L.t('customerPaid')} v={L.m(r.customerPaid)} bold size={18} />
        <KV k={L.t('cardLbl')} v={cardName(r.cardType, L)} sub />
        {r.creditUsed ? <KV k={L.t('balanceUsedLbl')} v={L.m(r.creditUsed)} sub /> : null}
        <Divider style={{ marginVertical: 8 }} />
        <KV k={L.t('storeOrderLbl')} v={L.m(r.storeOrder)} />
        {o.smallFee ? <KV k={L.t('smallFeeLine')} v={L.m(o.smallFee)} /> : null}
        <KV k={L.t('unpaidSaleFee')} v={L.m(o.extraFee)} />
        {sale ? (
          <Pressable onPress={() => app.push('sold', { saleId: sale.id })} hitSlop={6}>
            <T size={13} w="s" color={C.primary}>{`${L.t('openSale')}: ${saleItem?.title[L.lang] ?? saleItem?.title.en ?? saleItem?.title.ar ?? ''} · ${L.m(sale.price)} → ${L.m(sale.fee)}`}</T>
          </Pressable>
        ) : null}
      </Card>
      <Card style={{ marginTop: 12 }}>
        <KV k={L.t('storeReceives')} v={L.m(r.storeReceives)} bold />
        <T size={12} color={C.sub}>{`${L.m(r.storeOrder)} − ${L.t('appFee5', { r: L.pct(r.storeFeeRate) })}: ${L.m(r.storeFee)}`}</T>
        <Divider style={{ marginVertical: 8 }} />
        <KV k={L.t('appEarns')} v={L.m(r.appEarns)} bold />
        <KV k={L.t('appFee5', { r: L.pct(r.storeFeeRate) })} v={L.m(r.storeFee)} sub />
        <KV k={L.t('unpaidSaleFee')} v={L.m(r.saleFee)} sub />
        <KV k={L.t('smallFeeLine')} v={L.m(r.smallFee)} sub />
        <KV k={`${L.t('cardCostShort')} (${cardName(r.cardType, L)})`} v={L.m(-r.cardCost)} sub />
        <KV k={L.t('appKeeps')} v={L.m(r.appKeeps)} bold size={17} color={r.loss ? C.brown : C.ink} />
        {r.loss ? <T size={13} w="s" color={C.brown}>{lossText(r, L)}</T> : null}
      </Card>
      {r.refundAmount ? <T size={13} color={C.sub} style={{ marginTop: 10 }}>{`${L.t('refundsTotal')}: ${L.m(r.refundAmount)} · ${L.t('infoFeeLine')}`}</T> : null}
      <Btn v="outline" style={{ marginTop: 16 }} title={L.t('order')} onPress={() => app.push('orderDetail', { orderId: o.id })} />
    </Screen>
  );
}

/** Card names for Admin. */
export function cardName(c: CardType | CostKey, L: ReturnType<typeof useL>) {
  return c === 'mada' ? L.t('cardMada') : c === 'visa' ? L.t('cardVisa') : c === 'mastercard' ? L.t('cardMaster') : c === 'foreign' ? L.t('cardForeign') : L.t('cardSaudi');
}
const lossText = (r: PaymentRow, L: ReturnType<typeof useL>) => (r.loss === 'released' ? L.t('lossReleased') : r.loss === 'refunded' ? L.t('lossRefunded') : L.t('lossCard'));
