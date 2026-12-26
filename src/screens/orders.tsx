import { clockNow } from '../core/clock';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { freeCancelUntil, repo, staffName, startMs, useDB } from '../data/repo';
import { cancelPreview, isHeld } from '../data/payments';
import { feeSettings } from '../data/fees';
import { OfferSheet, PayBox } from './paybits';
import { lineLabel } from '../data/menu';
import type { OrderStatus, Refund, StoreOrder } from '../data/types';
import { ago, cleanPriceInput, clockOf, countdown, dateLabel, dayKey, dayKeyLabel, parsePrice, PAY_NAMES, STATUS_NAMES, timeLabel, tr } from '../i18n';
import { REFUND_RULES } from '../strings';
import { C } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Card, Chip, ChipRow, Divider, Empty, Field, Gap, Header, KV, LinkBtn, Notice, Pic, Screen, Sheet, T, useInterval } from '../ui/kit';
import { InfoLine, Pill, RefundBox, Stars } from './bits';
import type { ScreenProps } from './registry';
import { ItemRow } from './shared';

type Seg = 'holds' | 'purchases' | 'storeOrders' | 'bookings';

export function orderTitle(o: StoreOrder, L: ReturnType<typeof useL>) {
  if (o.kind === 'block') return `${L.t('phoneBooking')}${o.block?.name ? ' · ' + o.block.name : ''}`;
  return o.lines.map((l) => `${l.qty > 1 ? l.qty + ' × ' : ''}${lineLabel(l, L.lang)}`).join(L.rtl ? '، ' : ', ');
}
export function orderLine(o: StoreOrder, L: ReturnType<typeof useL>) {
  const c = L.rtl ? '، ' : ', ';
  const db = repo.get();
  if (o.booking) {
    const st = db.stores.find((s) => s.id === o.storeId)?.staff.find((x) => x.id === o.booking!.staffId);
    return `${dayKeyLabel(o.booking.day, L.lang)} ${Number(o.booking.day.slice(8))}${c}${timeLabel(o.booking.time, L.lang)}${st ? c + staffName(st, L.lang) : ''}${o.kind === 'block' ? '' : c + L.m(o.total)}`;
  }
  const how = o.delivery === 'delivery' ? L.t('storeDelivery') : L.t('pickup');
  return `${how}${o.readyAt ? `${c}${timeLabel(o.readyAt, L.lang)}` : ''}${c}${L.m(o.total)}`;
}
export function StatusPill({ s, booking }: { s: OrderStatus; booking?: boolean }) {
  const L = useL();
  return <Pill text={booking && (s === 'accepted' || s === 'new') ? L.t('bookingConfirmed') : L.tr(STATUS_NAMES[s])} tone={s === 'new' ? 'notice' : s === 'completed' ? 'olive' : s === 'cancelled' || s === 'noshow' ? 'brown' : 'gray'} />;
}
export function orderPic(o: StoreOrder) {
  const s = repo.get().stores.find((x) => x.id === o.storeId);
  return s?.products.find((p) => p.id === o.lines[0]?.productId)?.pics[0] ?? s?.cover ?? '';
}

export function Orders(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const [seg, setSeg] = useState<Seg>('storeOrders');
  const [, tick] = useState(0);
  useInterval(() => tick((n) => n + 1), 1000);
  const holds = db.items.filter((x) => x.status === 'hold' && x.hold?.buyerId === me);
  const purchases = db.sales.filter((s) => s.buyerId === me);
  const orders = db.orders.filter((o) => o.buyerId === me && o.kind === 'order');
  const bookings = db.orders.filter((o) => o.buyerId === me && o.kind === 'booking');
  const segs: { id: Seg; n: number; t: string }[] = [
    { id: 'storeOrders', n: orders.length, t: L.t('storeOrders') }, { id: 'bookings', n: bookings.length, t: L.t('bookings') },
    { id: 'holds', n: holds.length, t: L.t('holds') }, { id: 'purchases', n: purchases.length, t: L.t('purchases') },
  ];
  const list = seg === 'storeOrders' ? orders : bookings;
  return (
    <Screen header={<Header title={L.t('myOrders')} />}>
      <ChipRow>
        {segs.map((s) => (
          <Chip key={s.id} title={`${s.t}${s.n ? ` (${s.n})` : ''}`} selected={seg === s.id} onPress={() => setSeg(s.id)} />
        ))}
      </ChipRow>
      <Gap h={8} />
      {seg === 'holds' ? (holds.length ? holds.map((it) => (
        <ItemRow key={it.id} pic={it.photos[0]} title={it.title[L.lang] ?? it.title.en ?? it.title.ar ?? ''} onPress={() => app.push('hold', { itemId: it.id })}
          line={<T size={15} w="b" color={C.primary}>{L.m(it.price)}</T>} line2={`${L.t('timeLeft')} ${countdown((it.hold?.until ?? 0) - clockNow())}`} />
      )) : <Empty text={L.t('noneHere')} />) : null}
      {seg === 'purchases' ? (purchases.length ? purchases.map((s) => {
        const it = db.items.find((x) => x.id === s.itemId);
        return (
          <ItemRow key={s.id} pic={it?.photos[0] ?? ''} title={it?.title[L.lang] ?? it?.title.en ?? it?.title.ar ?? ''} onPress={() => app.push('confirmSale', { saleId: s.id })}
            line={<T size={15} w="b" color={C.primary}>{L.m(s.price)}</T>} line2={`${L.t('paidCash')} · ${ago(s.at, L.lang)}`} tag={s.buyerStatus === 'pending' ? L.t('pleaseConfirm') : null} />
        );
      }) : <Empty text={L.t('noneHere')} />) : null}
      {seg === 'storeOrders' || seg === 'bookings' ? (list.length ? list.map((o) => {
        const s = db.stores.find((x) => x.id === o.storeId);
        const rf = o.refundId ? db.refunds.find((r) => r.id === o.refundId) : undefined;
        return (
          <ItemRow key={o.id} pic={orderPic(o)} title={orderTitle(o, L)} line={`${L.tr(s?.name)} · ${orderLine(o, L)}`} onPress={() => app.push('orderDetail', { orderId: o.id })}
            tag={rf?.status === 'choose' ? L.t('refundTitle') : L.tr(STATUS_NAMES[o.status])} />
        );
      }) : <Empty text={L.t('noneHere')} />) : null}
    </Screen>
  );
}

const FLOW: OrderStatus[] = ['new', 'accepted', 'ready', 'completed'];
export function refundReasonText(r: Refund, L: ReturnType<typeof useL>) {
  const m: Record<string, string> = {
    rejected: L.t('rsRejected'), store_cancelled: L.t('rsStoreCancelled'), no_answer: L.t('rsNoAnswer'), not_provided: L.t('rsNotProvided'),
    buyer_cancelled: L.t('rsBuyerCancelled'), admin: L.t('rsAdmin'), return: L.t('rsReturn'),
  };
  return m[r.reason] ?? r.reason;
}
export function refundStatusText(r: Refund, L: ReturnType<typeof useL>) {
  if (r.status === 'balance') return L.t('refundDoneBalance', { d: dateLabel(r.choiceAt ?? r.createdAt, L.lang) });
  if (r.status === 'card_pending') return L.t('refundDoneCard', { d: dateLabel(r.choiceAt ?? r.createdAt, L.lang) });
  if (r.status === 'card_done') return L.t('refundCardDone', { d: dateLabel(r.doneAt ?? r.createdAt, L.lang) });
  if (r.status === 'requested') return L.t('refundRequested');
  if (r.status === 'denied') return L.t('refundDenied', { r: r.note ?? '' });
  return L.t('refundAutoCard');
}

/** One order or booking: receipt, steps, refund, and the actions for the customer or the store. */
export function OrderDetail({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [sheet, setSheet] = useState<null | 'cancelLate' | 'problem' | 'return' | 'review' | 'reject' | 'storeCancel' | 'offer'>(null);
  const [note, setNote] = useState('');
  const [stars, setStars] = useState(5);
  const o = db.orders.find((x) => x.id === params.orderId);
  if (!o) return null;
  const s = db.stores.find((x) => x.id === o.storeId)!;
  const me = app.session.userId!;
  const owner = s.ownerId === me && app.session.role === 'store';
  // Opening a new order stops the ringing and the top message for it.
  if (owner && o.status === 'new' && !o.openedAt) setTimeout(() => repo.markOpened(o.id), 0);
  const buyer = repo.user(o.buyerId);
  const rf = o.refundId ? db.refunds.find((r) => r.id === o.refundId) : undefined;
  const until = freeCancelUntil(o, s);
  const untilText = until ? `${dayKeyLabel(dayKey(until), L.lang)} ${timeLabel(clockOf(until), L.lang)}` : undefined;
  const flow = o.kind === 'booking' ? (['accepted', 'completed'] as const) : FLOW;
  const step = (flow as readonly string[]).indexOf(o.status);
  const startedPast = o.booking ? startMs(o.booking.day, o.booking.time) < clockNow() : false;
  const held = isHeld(o);

  /** Before Cancel: the exact result ("You get SAR 36 back" or "No refund, because it is too late"), then "Are you sure?". */
  const cancel = async () => {
    if (!held && !o.booking && o.status !== 'new') return app.toast(L.t('cancelPreparing'));
    const pv = cancelPreview(db, o, true);
    const text = pv.kind === 'none' ? L.t('noRefundLate') : pv.kind === 'release' ? L.t('youGetBackHold', { p: L.m(pv.amount) }) : pv.kind === 'reverse' ? L.t('youGetBackReverse', { p: L.m(pv.amount) }) : L.t('youGetBackChoose', { p: L.m(pv.amount) });
    if (!(await app.confirm({ title: o.booking ? L.t('cancelBookingQ') : L.t('cancelOrderQ'), text, yes: L.t('yesCancel'), danger: true }))) return;
    const r = repo.buyerCancel(o.id);
    if (r === 'released') app.toast(L.t('releasedMsg'), { ms: 5000 });
    if (r === 'refund') {
      const id = repo.get().orders.find((x) => x.id === o.id)?.refundId;
      if (id) app.replace('refund', { refundId: id });
    }
  };

  let footer: React.ReactNode = null;
  if (owner && o.kind === 'booking' && ['new', 'accepted'].includes(o.status)) {
    // Bookings are confirmed at payment: no Accept or Reject. The store can cancel (all money back) or offer another time.
    footer = (
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: L.row, gap: 12 }}>
          <Btn flex v="danger" title={L.t('noShow')} disabled={!startedPast} onPress={() => repo.setOrderStatus(o.id, 'noshow')} />
          <Btn flex title={L.t('markComplete')} onPress={() => repo.setOrderStatus(o.id, 'completed')} />
        </View>
        {!startedPast ? (
          <View style={{ flexDirection: L.row, gap: 12 }}>
            <Btn flex small v="outline" title={L.t('offerTime')} onPress={() => setSheet('offer')} />
            <Btn flex small v="ghost" title={L.t('cancelFullMoney')} onPress={() => setSheet('storeCancel')} />
          </View>
        ) : null}
      </View>
    );
  } else if (owner && o.kind === 'order' && rf && rf.reason === 'return' && !['requested', 'denied'].includes(rf.status) && !o.restocked) {
    footer = <Btn title={L.t('restockBtn')} onPress={() => { repo.restockOrder(o.id); app.toast(L.t('restocked')); }} />;
  } else if (owner && o.kind !== 'block') {
    if (o.status === 'new') footer = (
      <View style={{ flexDirection: L.row, gap: 12 }}>
        <Btn flex v="outline" title={L.t('reject')} onPress={() => setSheet('reject')} />
        <Btn flex title={L.t('accept')} onPress={() => repo.setOrderStatus(o.id, 'accepted')} />
      </View>
    );
    else if (o.status === 'accepted') footer = (
      <View style={{ flexDirection: L.row, gap: 12 }}>
        {o.booking ? <Btn flex v="danger" title={L.t('noShow')} disabled={!startedPast} onPress={() => repo.setOrderStatus(o.id, 'noshow')} /> : <Btn flex v="outline" title={L.t('markReady')} onPress={() => repo.setOrderStatus(o.id, 'ready')} />}
        <Btn flex title={L.t('markComplete')} onPress={() => repo.setOrderStatus(o.id, 'completed')} />
      </View>
    );
    else if (o.status === 'ready') footer = <Btn title={L.t('markComplete')} onPress={() => repo.setOrderStatus(o.id, 'completed')} />;
  } else if (!owner && o.kind !== 'block' && o.buyerId === me && app.session.role !== 'admin') {
    const open = ['new', 'accepted', 'ready'].includes(o.status);
    footer = (
      <View style={{ gap: 8 }}>
        {o.pay?.state === 'failed' && open ? <Btn title={L.t('payAgainBtn')} onPress={async () => { if (await app.pay({ amount: o.charged, method: o.payMethod, label: L.tr(s.name) })) repo.payAgain(o.id); }} /> : null}
        {o.proposal ? (
          <View style={{ flexDirection: L.row, gap: 10 }}>
            <Btn flex v="outline" title={L.t('declineNewTime')} onPress={() => repo.answerProposal(o.id, false)} />
            <Btn flex title={L.t('agreeNewTime')} onPress={() => { if (!repo.answerProposal(o.id, true)) app.toast(L.t('slotTaken')); }} />
          </View>
        ) : null}
        {rf?.status === 'choose' ? <Btn title={L.t('refundTitle')} onPress={() => app.push('refund', { refundId: rf.id })} /> : null}
        {open && !rf && !o.proposal ? <Btn v="outline" title={held ? L.t('cancelRelease') : o.booking && until && clockNow() >= until ? L.t('cancelLate') : L.t('cancelFree')} onPress={cancel} /> : null}
        {o.status === 'completed' && repo.canReview(me, o.id) ? <Btn title={L.t('writeReview')} onPress={() => setSheet('review')} /> : null}
        {['completed', 'cancelled', 'noshow'].includes(o.status) && o.kind === 'order' ? <Btn v="outline" title={L.t('orderAgain')} onPress={() => app.push('checkout', { storeId: s.id, lines: o.lines })} /> : null}
        <View style={{ flexDirection: L.row, justifyContent: 'center', gap: 16 }}>
          {!rf && o.status !== 'cancelled' ? <LinkBtn title={L.t('reportProblem')} onPress={() => setSheet('problem')} /> : null}
          {repo.canReturn(o) ? <LinkBtn title={L.t('returnProduct')} onPress={() => setSheet('return')} /> : null}
        </View>
      </View>
    );
  } else if (owner && o.kind === 'block') {
    footer = <Btn v="danger" title={L.t('delete')} onPress={() => { repo.deleteBlock(o.id); app.pop(); }} />;
  }

  return (
    <Screen header={<Header title={o.kind === 'booking' ? L.t('booking') : o.kind === 'block' ? L.t('phoneBooking') : L.t('order')} sub={L.tr(s.name)} />} footer={footer}>
      <Gap h={6} />
      <Card>
        <View style={{ flexDirection: L.row, gap: 12, alignItems: 'center' }}>
          <Pic pic={orderPic(o)} w={64} h={64} radius={10} />
          <View style={{ flex: 1 }}>
            <T size={16} w="s">
              {orderTitle(o, L)}
            </T>
            <T size={14} color={C.sub}>
              {orderLine(o, L)}
            </T>
            <StatusPill s={o.status} booking={o.kind === 'booking'} />
          </View>
        </View>
        {o.block ? <T size={14} color={C.sub} style={{ marginTop: 8 }}>{[o.block.name, o.block.phone, o.block.note].filter(Boolean).join(' · ')}</T> : null}
      </Card>
      {rf ? (
        <Notice style={{ marginTop: 16 }} title={`${L.t('refundTitle')}: ${L.m(rf.amount)}`} text={owner ? refundReasonText(rf, L) : `${refundReasonText(rf, L)}. ${refundStatusText(rf, L)}`} />
      ) : null}
      {o.status === 'noshow' ? <Notice style={{ marginTop: 16 }} text={L.t('noShowNoRefund')} /> : null}
      {o.kind !== 'block' && o.pay && !owner ? <PayBox o={o} /> : null}
      {o.proposal ? (
        <Notice style={{ marginTop: 12 }} title={owner ? L.t('waitingCustomer', { t: `${dayKeyLabel(o.proposal.day, L.lang)} ${timeLabel(o.proposal.time, L.lang)}` }) : L.t('proposalTitle')}
          text={owner ? undefined : `${staffName(s.staff.find((x) => x.id === o.proposal!.staffId), L.lang)} · ${dayKeyLabel(o.proposal.day, L.lang)} ${Number(o.proposal.day.slice(8))}, ${timeLabel(o.proposal.time, L.lang)}`} />
      ) : null}
      {owner && o.kind === 'order' && o.status === 'new' && o.answerBy ? <Notice style={{ marginTop: 12 }} text={L.t('answerIn', { m: Math.max(0, Math.ceil((o.answerBy - clockNow()) / 60000)) })} /> : null}
      {o.rejectReason ? <Notice style={{ marginTop: 12 }} text={`${L.t('reasonLbl')}: ${o.rejectReason}`} /> : null}
      {o.kind !== 'block' && o.status !== 'cancelled' && o.status !== 'noshow' ? (
        <>
          <T size={17} w="b" style={{ marginTop: 22, marginBottom: 12 }}>
            {L.t('orderSteps')}
          </T>
          {flow.map((f, i) => (
            <View key={f} style={{ flexDirection: L.row, alignItems: 'center', gap: 12, minHeight: 40 }}>
              <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: i <= step ? C.primary : C.card, borderWidth: i <= step ? 0 : 1.5, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }}>
                {i <= step ? <Icon name="check" size={16} color={C.onPrimary} stroke={2.6} /> : null}
              </View>
              <T size={16} w={i === step ? 'b' : 'r'} color={i <= step ? C.ink : C.sub}>
                {o.kind === 'booking' && f === 'accepted' ? L.t('bookingConfirmed') : L.tr(STATUS_NAMES[f])}
              </T>
            </View>
          ))}
        </>
      ) : null}
      {o.kind !== 'block' ? (
        <>
          <Divider style={{ marginVertical: 18 }} />
          <T size={17} w="b" style={{ marginBottom: 6 }}>
            {L.t('receipt')}
          </T>
          {o.lines.map((l) => (
            <View key={l.productId + (l.options ?? '') + (l.note ?? '')}>
              <KV k={`${l.qty > 1 ? l.qty + ' × ' : ''}${lineLabel(l, L.lang)}`} v={L.m(l.qty * l.price)} />
              {l.note ? <T size={13} color={C.sub}>{L.t('noteShown', { n: l.note })}</T> : null}
            </View>
          ))}
          {o.discount ? <InfoLine k={L.t('discountLine')} v={L.m(-o.discount)} info={L.t('infoDiscountLine')} minus /> : null}
          {o.kind === 'order' ? <InfoLine k={o.delivery === 'delivery' ? L.t('delivery') : L.t('pickup')} v={o.deliveryFee ? L.m(o.deliveryFee) : L.t('free')} info={o.deliveryFee ? L.t('infoDeliveryLine') : undefined} /> : null}
          {owner ? (
            <>
              <KV k={L.t('total')} v={L.m(o.total)} bold size={18} />
              <KV k={L.t('appFee5', { r: L.pct(o.feeRate) })} v={L.m(-o.fee)} sub />
              <KV k={L.t('youReceive')} v={L.m(o.total - o.fee)} bold />
              <KV k={L.t('buyer')} v={buyer?.name ?? ''} sub />
            </>
          ) : (
            <>
              {o.smallFee ? <InfoLine k={L.t('smallFeeLine')} v={L.m(o.smallFee)} info={L.t('smallFeeInfo', { p: L.m(feeSettings(db.settings).freeFrom) })} /> : null}
              {o.extraFee ? <InfoLine k={L.t('earlierSaleFee')} v={L.m(o.extraFee)} info={L.t('infoFeeLine')} /> : null}
              {o.creditUsed ? <InfoLine k={L.t('balanceUsed')} v={L.m(-o.creditUsed)} info={L.t('infoCreditLine')} minus /> : null}
              {o.pay?.state === 'released' ? (
                <View style={{ paddingVertical: 4 }}>
                  <T size={18} w="b">{L.t('youPaidZero', { z: L.m(0), p: L.m(o.charged) })}</T>
                </View>
              ) : held ? (
                <InfoLine k={L.t('heldNotTaken')} v={L.m(o.charged)} bold size={18} info={L.t('heldInfo', { w: o.kind === 'booking' && o.pay?.captureAt ? L.t('takenAtLbl', { t: `${dayKeyLabel(dayKey(o.pay.captureAt), L.lang)} ${timeLabel(clockOf(o.pay.captureAt), L.lang)}` }) : L.t('takenWhenAccepted') })} />
              ) : (
                <InfoLine k={L.t('youPaid')} v={L.m(o.charged)} bold size={18} info={L.t('paidInfo')} />
              )}
              <KV k={L.t('payWith')} v={tr(PAY_NAMES[o.payMethod], L.lang)} sub />
              {!held && o.pay?.state !== 'released' ? (
                <View style={{ marginTop: 12 }}>
                  <RefundBox until={o.booking ? untilText : undefined} />
                </View>
              ) : null}
              {REFUND_RULES.slice(4, 5).map((x, i) => (
                <T key={i} size={12} color={C.sub} style={{ marginTop: 6 }}>
                  {L.tr(x)}
                </T>
              ))}
            </>
          )}
        </>
      ) : null}

      <Sheet visible={sheet === 'cancelLate'} onClose={() => setSheet(null)}>
        <T size={20} w="b">{L.t('cancelLate')}</T>
        <T size={15} color={C.sub} style={{ marginTop: 6 }}>{L.t('cancelLateSure')}</T>
        <View style={{ gap: 10, marginTop: 18 }}>
          <Btn v="danger" title={L.t('cancelLate')} onPress={() => { repo.buyerCancel(o.id); setSheet(null); }} />
          <Btn v="ghost" title={L.t('keepPost').replace(/.*/, L.t('back'))} onPress={() => setSheet(null)} />
        </View>
      </Sheet>
      <Sheet visible={sheet === 'problem' || sheet === 'return'} onClose={() => setSheet(null)}>
        <T size={20} w="b">{sheet === 'return' ? L.t('returnProduct') : L.t('reportProblem')}</T>
        <T size={14} color={C.sub} style={{ marginTop: 4 }}>{L.t('reportProblemSub')}</T>
        <Field style={{ marginTop: 12 }} value={note} onChangeText={setNote} multiline placeholder={L.t('reasonLbl')} />
        <Btn title={L.t('send')} style={{ marginTop: 14 }} onPress={() => { repo.reportProblem(o.id, me, note, sheet === 'return' ? 'return' : 'not_provided'); setSheet(null); setNote(''); app.toast(L.t('problemSent')); }} />
      </Sheet>
      <Sheet visible={sheet === 'review'} onClose={() => setSheet(null)}>
        <T size={20} w="b">{L.t('writeReview')} · {L.tr(s.name)}</T>
        <View style={{ marginTop: 12 }}><Stars value={stars} onChange={setStars} size={32} /></View>
        <Field style={{ marginTop: 12 }} label={L.t('yourReview')} value={note} onChangeText={setNote} multiline />
        <Btn title={L.t('send')} style={{ marginTop: 14 }} onPress={() => { repo.addReview('store', s.id, me, o.id, stars, note); setSheet(null); setNote(''); app.toast(L.t('reviewThanks')); }} />
      </Sheet>
      <Sheet visible={sheet === 'storeCancel'} onClose={() => setSheet(null)}>
        <T size={20} w="b">{L.t('cancelFullMoney')}</T>
        <T size={15} color={C.sub} style={{ marginTop: 6 }}>{L.t('cancelSure')}</T>
        <View style={{ gap: 10, marginTop: 14 }}>
          {(['rrBusy', 'rrClosing', 'rrOther'] as const).map((k) => (
            <Btn key={k} v="outline" title={L.t(k)} onPress={async () => {
              setSheet(null);
              if (!(await app.confirm({ title: L.t('storeCancelQ'), text: L.t('storeCancelText', { p: L.m(o.total), r: L.t(k) }), yes: L.t('yesCancel'), danger: true }))) return;
              repo.setOrderStatus(o.id, 'cancelled', L.t(k));
            }} />
          ))}
        </View>
      </Sheet>
      {o.booking ? <OfferSheet open={sheet === 'offer'} o={o} onClose={() => setSheet(null)} /> : null}
      <Sheet visible={sheet === 'reject'} onClose={() => setSheet(null)}>
        <T size={20} w="b">{L.t('rejectReason')}</T>
        <View style={{ gap: 10, marginTop: 14 }}>
          {(['rrStock', 'rrBusy', 'rrClosing', 'rrOther'] as const).map((k) => (
            <Btn key={k} v="outline" title={L.t(k)} onPress={async () => {
              setSheet(null);
              if (!(await app.confirm({ title: L.t('rejectOrderQ'), text: L.t('rejectOrderText', { p: L.m(o.charged), r: L.t(k) }), yes: L.t('yesReject'), danger: true }))) return;
              repo.setOrderStatus(o.id, 'cancelled', L.t(k));
              app.pop();
              app.toast(L.t('orderRejectedMsg'));
            }} />
          ))}
        </View>
      </Sheet>
    </Screen>
  );
}

/** Where the refund goes: app balance (large, first) or card (smaller, below). Never chosen for the customer. */
export function RefundChoice({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const r = db.refunds.find((x) => x.id === params.refundId);
  if (!r) return null;
  const o = db.orders.find((x) => x.id === r.orderId);
  const open = r.status === 'choose' && r.userId === app.session.userId;
  return (
    <Screen header={<Header title={L.t('refundTitle')} />}>
      <T size={30} w="b" color={C.primary}>
        {L.m(r.amount)}
      </T>
      <T size={15} color={C.sub}>
        {o ? L.t('refundFor', { x: orderTitle(o, L) }) : ''} · {refundReasonText(r, L)}
      </T>
      {open ? (
        <>
          <Btn style={{ marginTop: 22, height: 78 }} title={`${L.t('refundToBalance', { p: L.m(r.amount) })}\n${L.t('refundToBalanceSub')}`} onPress={async () => { if (!(await app.confirm({ title: L.t('keepBalanceQ', { p: L.m(r.amount) }), text: L.t('keepBalanceText'), yes: L.t('yesKeepApp') }))) return; repo.chooseRefund(r.id, 'balance'); app.toast(L.t('refundDoneBalance', { d: dateLabel(clockNow(), L.lang) })); }} />
          <Btn style={{ marginTop: 12 }} small v="outline" title={`${L.t('refundToCard')} · ${L.t('refundToCardSub')}`} onPress={async () => { if (await app.confirm({ title: L.t('returnCardQ', { p: L.m(r.amount) }), text: L.t('returnCardText'), yes: L.t('yesReturnCard') })) repo.chooseRefund(r.id, 'card'); }} />
          <T size={13} color={C.sub} style={{ marginTop: 14 }}>{L.t('refundAutoCard')}</T>
        </>
      ) : (
        <Notice style={{ marginTop: 18 }} title={refundStatusText(r, L)} />
      )}
      <Notice style={{ marginTop: 16 }} title={L.t('refundNoCash')} text={L.t('balanceRules')} />
      {app.session.demo ? <T size={12} color={C.sub} style={{ marginTop: 10 }}>{L.t('demoRefund')}</T> : null}
    </Screen>
  );
}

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
  const open = sale.buyerId === app.session.userId && sale.buyerStatus === 'pending';
  const p = parsePrice(value);
  let footer: React.ReactNode = <Btn title={L.t('done')} onPress={app.pop} />;
  if (open && editing) footer = <Btn title={L.t('sendToSeller')} disabled={!(p > 0)} onPress={() => { repo.buyerClaim(sale.id, p); app.toast(L.t('claimSent')); app.pop(); }} />;
  else if (open) footer = (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: L.row, gap: 12 }}>
        <Btn flex v="outline" title={L.t('editPrice')} onPress={() => { setValue(String(sale.price)); setEditing(true); }} />
        <Btn flex title={L.t('yes')} onPress={() => { repo.buyerConfirm(sale.id); app.toast(L.t('thanksConfirm')); app.pop(); }} />
      </View>
      <LinkBtn title={L.t('didntBuy')} onPress={() => { repo.buyerDeny(sale.id); app.toast(L.t('denySent')); app.pop(); }} style={{ alignSelf: 'center' }} />
    </View>
  );
  const canRate = sale.buyerId === app.session.userId && sale.buyerStatus !== 'denied' && repo.canReview(app.session.userId!, sale.id);
  return (
    <Screen header={<Header title={L.t('purchases')} />} footer={footer}>
      <Pic pic={it.photos[0]} w="100%" h={220} radius={12} />
      <T size={24} w="b" style={{ marginTop: 18 }}>
        {L.t('confirmTitle', { p: L.m(sale.price) })}
      </T>
      <T size={15} color={C.sub} style={{ marginTop: 4 }}>
        {(it.title[L.lang] ?? it.title.en ?? it.title.ar) + ' · ' + L.t('confirmSub', { s: seller?.name ?? '' })}
      </T>
      <T size={13} color={C.sub} style={{ marginTop: 8 }}>{L.t('cashDirect')}</T>
      {open && editing ? <Field style={{ marginTop: 18 }} label={L.t('whatPaid')} value={value} onChangeText={(t) => setValue(cleanPriceInput(t))} keyboardType="decimal-pad" big suffix={L.t('riyals')} dir="ltr" autoFocus /> : null}
      {!open ? <Notice style={{ marginTop: 18 }} title={L.t('answered')} /> : null}
      {canRate && !open ? <RateSeller saleId={sale.id} sellerId={sale.sellerId} /> : null}
    </Screen>
  );
}

function RateSeller({ saleId, sellerId }: { saleId: string; sellerId: string }) {
  const app = useApp();
  const L = useL();
  const [stars, setStars] = useState(5);
  const [text, setText] = useState('');
  return (
    <Card style={{ marginTop: 16 }}>
      <T size={16} w="b">{L.t('writeReview')}</T>
      <View style={{ marginTop: 8 }}><Stars value={stars} onChange={setStars} size={28} /></View>
      <Field style={{ marginTop: 10 }} value={text} onChangeText={setText} placeholder={L.t('yourReview')} />
      <Btn small title={L.t('send')} style={{ marginTop: 10 }} onPress={() => { repo.addReview('user', sellerId, app.session.userId!, saleId, stars, text); app.toast(L.t('reviewThanks')); }} />
    </Card>
  );
}
