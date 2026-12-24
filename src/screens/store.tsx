import { clockNow } from '../core/clock';
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp, useL } from '../core/ctx';
import { cart, stockLeft, stockProblem, lineLabel, picksText, priceFrom, soldNow, toOrderLines, unitPriceOf, useCart } from '../data/menu';
import { feeSettings, fromH, toH } from '../data/fees';
import { unpaidSales } from '../data/payments';
import { isOpenNow, nextOpening, quote, rating, repo, staffName, startMs, storeAccepting, useDB } from '../data/repo';
import type { CardType, OrderLine, PayMethod, Product } from '../data/types';
import { clockOf, dateLabel, dayKey, dayKeyLabel, round2, timeLabel } from '../i18n';
import { C, PAD } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Chip, Choice, Divider, Gap, Header, IconBtn, KV, Notice, Pic, Screen, Stepper, SwitchRow, T, useInterval } from '../ui/kit';
import { storeStatusLine } from './home';
import { StoreMap } from '../ui/map';
import { InfoLine, RefundBox, Stars, TText } from './bits';
import type { ScreenProps } from './registry';
import { PayMethods } from './shared';

const unitPrice = (p: Product) => unitPriceOf(p, {});

export function StorePage({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const insets = useSafeAreaInsets();
  const s = db.stores.find((x) => x.id === params.storeId);
  const lines = useCart(params.storeId);
  if (!s) return null;
  const me = app.session.userId!;
  const own = s.ownerId === me;
  const accepting = storeAccepting(s) && !own;
  const open = isOpenNow(s);
  const products = s.products.filter((p) => p.available).sort((a, b) => a.order - b.order);
  const items = products.filter((p) => p.kind === 'product');
  const services = products.filter((p) => p.kind === 'service');
  const today = dayKey(clockNow());
  const orderLines = toOrderLines(s.products, lines);
  const total = round2(orderLines.reduce((a, l) => a + l.qty * l.price, 0));
  const count = lines.reduce((a, l) => a + l.qty, 0);
  const reviews = db.reviews.filter((r) => r.target === 'store' && r.targetId === s.id).slice(0, 3);
  const r = rating(db, 'store', s.id);
  const offer = s.offers.find((o) => o.active && (!o.until || o.until >= today));
  const simple = (p: Product) => !(p.options ?? []).some((g) => g.choices.some((c) => c.available));
  const simpleLine = (p: Product) => lines.find((l) => l.productId === p.id && !Object.keys(l.picks).length && !l.note);

  const footer = !items.length || !count ? null : (
    <View style={{ gap: 6 }}>
      <Btn title={L.t('viewOrder2', { n: count, p: L.m(total) })} disabled={!accepting} onPress={() => app.push('cart', { storeId: s.id })} />
    </View>
  );
  return (
    <Screen pad={false} top={false} footer={footer}>
      <View>
        <Pressable onPress={() => app.viewPhotos([s.cover, ...(s.logo ? [s.logo] : [])])}>
          <Pic pic={s.cover} w="100%" h={220 + insets.top} />
        </Pressable>
        <IconBtn name="back" label={L.t('back')} onPress={app.pop} style={{ position: 'absolute', top: insets.top + 14, [L.start]: 16 } as any} />
      </View>
      <View style={{ paddingHorizontal: PAD, paddingTop: 18 }}>
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 12 }}>
          {s.logo ? <Pic pic={s.logo} w={52} h={52} radius={26} /> : null}
          <View style={{ flex: 1 }}>
            <TText l={s.name} store size={26} w="b" />
          </View>
        </View>
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 6, marginTop: 2 }}>
          <Icon name="check" size={16} color={C.primary} stroke={2.2} />
          <T size={14} w="s" color={C.primary}>{L.t('licence')}</T>
          <T size={14} color={C.sub}>{r.n ? ' · ' + L.t('ratingN', { a: r.avg, n: r.n }) : ''}</T>
        </View>
        <View style={{ marginTop: 4 }}>
          <TText l={s.about} store size={14} color={C.sub} />
        </View>
        <T size={14} w="s" color={open ? C.primary : C.ink} style={{ marginTop: 6 }}>
          {storeStatusLine(s, L)}
        </T>
        {!open && storeAccepting(s) && items.length ? <T size={13} color={C.sub}>{L.t('readyAfterOpening')}</T> : null}
        {!storeAccepting(s) ? <Notice style={{ marginTop: 12 }} text={storeStatusLine(s, L)} /> : null}
        {s.mapPin ? <View style={{ marginTop: 12 }}><StoreMap pin={s.mapPin} /></View> : null}
        {offer ? <Notice style={{ marginTop: 12 }} title={L.tr(offer.title)} /> : null}

        {services.length ? (
          <>
            <T size={18} w="b" style={{ marginTop: 22, marginBottom: 10 }}>{L.t('services')}</T>
            <View style={{ gap: 10 }}>
              {services.map((p) => (
                <Choice key={p.id} check={false} title={L.tr(p.name)} sub={`${L.m(unitPrice(p))} · ${L.t('minShort', { n: p.minutes ?? 30 })}`} disabled={!accepting}
                  onPress={() => app.push('book', { storeId: s.id, serviceId: p.id })}
                  left={<Pressable onPress={() => app.viewPhotos(p.pics)}><Pic pic={p.pics[0]} w={52} h={52} radius={8} /></Pressable>}
                  right={<Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />} />
              ))}
            </View>
          </>
        ) : null}
        {items.length ? (
          <>
            <T size={18} w="b" style={{ marginTop: 22, marginBottom: 4 }}>{L.t('menu')}</T>
            {items.map((p) => {
              const leftAll = stockLeft(p) - lines.filter((l) => l.productId === p.id).reduce((a, l) => a + l.qty, 0);
              const soldOut = p.soldOutToday === today || stockLeft(p) <= 0 || !soldNow(p);
              const f = priceFrom(p);
              const line = simpleLine(p);
              const inCart = lines.filter((l) => l.productId === p.id).reduce((a, l) => a + l.qty, 0);
              return (
                <Pressable key={p.id} onPress={() => app.push('product', { storeId: s.id, productId: p.id })} style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border, opacity: soldOut ? 0.5 : 1 }}>
                  <View style={{ flexDirection: L.row, alignItems: 'center', gap: 14 }}>
                    <Pic pic={p.pics[0]} w={88} h={88} radius={10} />
                    <View style={{ flex: 1 }}>
                      <TText l={p.name} store size={16} w="s" />
                      {p.description.en || p.description.ar ? <T size={13} color={C.sub} style={{ marginTop: 2 }}>{L.tr(p.description).slice(0, 70)}</T> : null}
                      <T size={14} w="s" color={C.primary}>
                        {f.from ? L.t('fromPrice', { p: L.m(f.price) }) : L.m(f.price)}{f.was ? '  ' : ''}{f.was ? <T size={13} color={C.sub} style={{ textDecorationLine: 'line-through' }}>{L.m(f.was)}</T> : null}{soldOut ? ` · ${L.t('soldOutToday')}` : ''}{inCart ? ` · ✓ ${inCart}` : ''}
                      </T>
                    </View>
                    {accepting && !soldOut && simple(p) ? (
                      line ? <Stepper value={line.qty} onChange={(n) => cart.setQty(s.id, line.key, n)} max={Number.isFinite(leftAll) ? line.qty + Math.max(0, leftAll) : 99} />
                        : <IconBtn name="plus" label={L.t('addToOrder', { p: L.m(unitPrice(p)) })} bg={C.primary} color={C.white} onPress={() => cart.add(s.id, { productId: p.id, qty: 1, picks: {} })} />
                    ) : <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />}
                  </View>
                </Pressable>
              );
            })}
          </>
        ) : null}
        {reviews.length ? (
          <>
            <T size={18} w="b" style={{ marginTop: 22, marginBottom: 8 }}>{L.t('reviewsLbl')}</T>
            {reviews.map((rv) => (
              <View key={rv.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.border }}>
                <Stars value={rv.stars} size={16} />
                <TText t={rv.text} size={14} />
                {rv.reply ? <T size={13} color={C.sub}>{`↳ ${rv.reply.text}`}</T> : null}
              </View>
            ))}
          </>
        ) : null}
        <Gap h={10} />
      </View>
    </Screen>
  );
}

/** Review and pay (orders and bookings): every line with its choices (edit in the cart), the old unpaid fee, app balance used, the refund box and the terms link above Pay. */
export function Checkout({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const s = db.stores.find((x) => x.id === params.storeId);
  const me = app.session.userId!;
  const cartLines = useCart(params.storeId);
  const [how, setHow] = useState<'pickup' | 'delivery'>('pickup');
  const [method, setMethod] = useState<PayMethod>('apple');
  const [useCredit, setUseCredit] = useState(true);
  // (the web preview can pass a booking as "service|barber|day|time")
  const [b, setB] = useState(typeof params.booking === 'string' ? (([serviceId, staffId, day, time]) => ({ serviceId, staffId, day, time }))(params.booking.split('|')) : (params.booking as undefined | { serviceId: string; staffId: string; day: string; time: string }));
  const [lock, setLock] = useState<{ lockId: string; staffId: string } | null>(null);
  const [taken, setTaken] = useState(false);
  const [, tick] = useState(0);
  useInterval(() => tick((n) => n + 1), 1000);
  // A booking time is kept for this customer for 5 minutes while they are on this page (only that barber).
  useEffect(() => {
    if (!b) return;
    const l = repo.lockSlot(params.storeId, b.serviceId, b.day, b.time, b.staffId, me);
    setLock(l);
    setTaken(!l);
    return () => {
      if (l) repo.releaseLock(l.lockId);
    };
  }, [b?.day, b?.time, b?.staffId, b?.serviceId]);
  if (!s) return null;
  const service = b ? s.products.find((p) => p.id === b.serviceId) : undefined;
  const lines: OrderLine[] = b && service ? [{ productId: service.id, name: service.name, qty: 1, price: unitPrice(service) }] : params.fromCart ? toOrderLines(s.products, cartLines) : typeof params.lines === 'string' ? previewLines(s.products, params.lines) : params.lines ?? [];
  const q = quote(me, s.id, lines, b ? 'pickup' : how, useCredit);
  const until = b ? startMs(b.day, b.time) - s.cancelHours * 3600 * 1000 : null;
  const untilText = until ? `${dayKeyLabel(dayKey(until), L.lang)} ${timeLabel(clockOf(until), L.lang)}` : undefined;
  const takeNow = !!until && until <= clockNow();
  const staffN = b ? staffName(s.staff.find((x) => x.id === (lock?.staffId ?? b.staffId)), L.lang) || L.t('anyAvailable') : undefined;
  const nextOpen = !isOpenNow(s) ? nextOpening(s) : null;
  const lockLeft = lock ? Math.max(0, ((db.locks ?? []).find((x) => x.id === lock.lockId)?.until ?? 0) - clockNow()) : 0;
  const nearest = b && taken ? repo.nearestFree(s.id, b.serviceId, 'any', b.day) : [];
  const holdNote = q.charged <= 0 ? null : b ? (takeNow ? L.t('takeNowBooking', { p: L.m(q.charged) }) : L.t('holdNoteBooking', { p: L.m(q.charged), h: s.cancelHours, t: untilText ?? '' })) : L.t('holdNoteOrder', { p: L.m(q.charged) });
  const pay = async () => {
    if (!lines.length) return;
    // Stock is checked again at payment: if it changed, take no money and show the new number.
    const sp = !b ? stockProblem(s.products, lines) : null;
    if (sp) return app.toast(L.t('stockChanged', { n: sp.left, i: L.tr(sp.name) }), { ms: 5000 });
    let lk = lock;
    if (b) {
      // Check again at the moment of payment: if the time was just taken, take no money.
      if (!lk || !repo.lockAlive(lk.lockId)) {
        lk = repo.lockSlot(s.id, b.serviceId, b.day, b.time, b.staffId, me);
        setLock(lk);
      }
      if (!lk) {
        setTaken(true);
        return app.toast(L.t('justBooked'));
      }
    }
    let card: CardType | undefined;
    if (q.charged > 0) {
      const ok = await app.pay({ amount: q.charged, method, label: L.tr(s.name) });
      if (ok) card = ok;
      if (!ok) {
        // Payment failed: the time opens again for others.
        if (lk) repo.releaseLock(lk.lockId);
        setLock(null);
        return;
      }
    }
    const id = b ? repo.placeBooking(s.id, me, b.serviceId, b.day, b.time, lk!.staffId, method, useCredit, lk!.lockId, card) : repo.placeOrder(s.id, me, lines, how, method, useCredit, card);
    if (!id) {
      if (b) setTaken(true);
      return app.toast(b ? L.t('justBooked') : L.t('storeClosedCant'));
    }
    if (!b) cart.clear(s.id);
    app.toast(b ? L.t('bookingPlaced', { s: L.tr(s.name), d: dayKeyLabel(b.day, L.lang), t: timeLabel(b.time, L.lang) }) : L.t('orderPlaced', { s: L.tr(s.name) }));
    app.resetTo('orders', { name: 'orderDetail', params: { orderId: id } });
  };
  const many = lines.length > 3;
  return (
    <Screen header={<Header title={L.t('checkout')} sub={L.tr(s.name)} />} footer={
      <View style={{ gap: 6 }}>
        {/* The full breakdown, always above Pay. The small order fee shows only here (and on the receipt). */}
        {many ? <InfoLine k={`${lines.reduce((a, l) => a + l.qty, 0)} × ${L.t('yourOrder')}`} v={L.m(q.subtotal)} /> : lines.map((l, i) => (
          <InfoLine key={i} k={`${l.qty > 1 ? l.qty + ' × ' : ''}${lineLabel(l, L.lang)}`} v={L.m(fromH(toH(l.price) * l.qty))} />
        ))}
        {q.discount ? <InfoLine k={L.tr(q.offerTitle ?? { en: L.t('discountLine'), ar: L.t('discountLine') })} v={L.m(-q.discount)} info={L.t('infoDiscountLine')} minus /> : null}
        {!b && q.deliveryFee ? <InfoLine k={L.t('delivery')} v={L.m(q.deliveryFee)} info={L.t('infoDeliveryLine')} /> : null}
        {q.smallFee ? <InfoLine k={L.t('smallFeeLine')} v={L.m(q.smallFee)} info={L.t('smallFeeInfo', { p: L.m(feeSettings(db.settings).freeFrom) })} /> : null}
        {q.extraFee ? unpaidSales(db, me).map((u) => (
          <InfoLine key={u.saleId} k={`${L.t('earlierSaleFee')}: ${L.t('saleFeeRow', { i: u.itemTitle[L.lang] || u.itemTitle.en || u.itemTitle.ar || '', s: L.m(u.price), d: dateLabel(u.at, L.lang) })}`} v={L.m(u.fee)} info={L.t('infoFeeLine')} />
        )) : null}
        {q.creditUsed ? <InfoLine k={L.t('balanceUsed')} v={L.m(-q.creditUsed)} info={L.t('infoCreditLine')} minus /> : null}
        <InfoLine k={L.t('total')} v={L.m(q.charged)} bold size={18} info={L.t('infoTotalLine')} />
        {holdNote ? <View style={{ backgroundColor: takeNow ? '#F8EDE6' : C.notice, borderRadius: 10, padding: 8 }}><T size={12} lh={17} w="s" color={takeNow ? C.brown : C.ink}>{holdNote}</T></View> : null}
        <Pressable onPress={() => app.push('terms')} hitSlop={6}>
          <T size={12} color={C.sub} center>{`${L.t('payTermsNote')} `}<T size={12} w="s" color={C.primary}>{L.t('termsAndRefunds')}</T></T>
        </Pressable>
        {q.belowMin > 0 ? <T size={13} w="s" color={C.brown} center>{L.t('addMoreToOrder', { p: L.m(q.belowMin) })}</T> : null}
        <Btn title={L.t('payX', { p: L.m(q.charged) })} onPress={pay} disabled={!lines.length || q.belowMin > 0 || (!!b && taken)} />
      </View>
    }>
      {b && taken ? (
        <View style={{ backgroundColor: '#F8EDE6', borderRadius: 12, padding: 14, marginBottom: 12, borderWidth: 1.5, borderColor: C.brown }}>
          <T size={17} w="b" color={C.brown}>{L.t('justBooked')}</T>
          <T size={14} style={{ marginTop: 2 }}>{L.t('justBookedSub')}</T>
          <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            {nearest.map((x) => <Chip key={x.day + x.time} title={`${dayKeyLabel(x.day, L.lang)} ${timeLabel(x.time, L.lang)}`} onPress={() => setB({ ...b, day: x.day, time: x.time, staffId: 'any' })} />)}
          </View>
        </View>
      ) : null}
      {b && lock && !taken ? <T size={13} w="s" color={C.primary} style={{ marginBottom: 8 }}>{lockLeft > 0 ? `${L.t('lockNote', { m: 5 })} ${Math.floor(lockLeft / 60000)}:${String(Math.floor((lockLeft % 60000) / 1000)).padStart(2, '0')}` : L.t('lockEnded')}</T> : null}
      {b && service ? (
        <Notice title={`${L.tr(service.name)} · ${staffN}`} text={`${dayKeyLabel(b.day, L.lang)} ${Number(b.day.slice(8))}, ${timeLabel(b.time, L.lang)} · ${L.t('minShort', { n: service.minutes ?? 30 })}`} />
      ) : (
        <>
          {lines.filter((l) => l.note).map((l, i) => <T key={i} size={13} color={C.sub}>{`${lineLabel(l, L.lang)} · ${L.t('noteShown', { n: l.note! })}`}</T>)}
          <T size={16} w="b" style={{ marginTop: 6, marginBottom: 10 }}>{L.t('howGet')}</T>
          <View style={{ flexDirection: L.row, gap: 10 }}>
            <Chip title={L.t('pickup')} selected={how === 'pickup'} disabled={!s.pickup} onPress={() => setHow('pickup')} style={{ flex: 1 }} />
            <Chip title={L.t('storeDelivery')} selected={how === 'delivery'} disabled={!s.delivery} onPress={() => setHow('delivery')} style={{ flex: 1 }} />
          </View>
          {nextOpen ? <T size={13} color={C.sub} style={{ marginTop: 8 }}>{`${storeStatusLine(s, L)} · ${L.t('readyAfterOpening')}`}</T> : null}
        </>
      )}
      <T size={16} w="b" style={{ marginTop: 18, marginBottom: 10 }}>{L.t('payWith')}</T>
      <PayMethods value={method} onChange={setMethod} />
      {q.creditAvailable ? <View style={{ marginTop: 8 }}><SwitchRow title={L.t('useBalance', { p: L.m(q.creditAvailable) })} on={useCredit} onChange={setUseCredit} /></View> : null}
      {b ? <View style={{ marginTop: 10 }}><RefundBox until={untilText} /></View> : null}
      <T size={13} color={C.sub} style={{ marginTop: 10 }}>{L.t('storeGets')}</T>
    </Screen>
  );
}

/** The cart: every line with its choices (edit, change the amount). No fees here — they show only on the payment page. */
export function Cart({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const s = db.stores.find((x) => x.id === params.storeId);
  const cartLines = useCart(params.storeId);
  if (!s) return null;
  const lines = toOrderLines(s.products, cartLines);
  const subtotal = fromH(lines.reduce((a, l) => a + l.qty * toH(l.price), 0));
  const min = feeSettings(db.settings).min;
  const missing = subtotal < min ? fromH(toH(min) - toH(subtotal)) : 0;
  const count = cartLines.reduce((a, l) => a + l.qty, 0);
  return (
    <Screen header={<Header title={L.t('yourOrder')} sub={L.tr(s.name)} />} footer={
      <View style={{ gap: 6 }}>
        {missing > 0 && lines.length ? <T size={14} w="s" color={C.brown} center>{L.t('addMoreToOrder', { p: L.m(missing) })}</T> : null}
        <Btn title={L.t('continueOrder', { n: count, p: L.m(subtotal) })} disabled={!lines.length || missing > 0 || !storeAccepting(s)} onPress={() => app.push('checkout', { storeId: s.id, fromCart: true })} />
      </View>
    }>
      {cartLines.length ? cartLines.map((cl) => {
        const p = s.products.find((x) => x.id === cl.productId);
        if (!p) return null;
        const pk = picksText(p, cl.picks);
        return (
          <View key={cl.key} style={{ flexDirection: L.row, alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
            <Pic pic={p.pics[0]} w={56} h={56} radius={8} />
            <View style={{ flex: 1 }}>
              <T size={15} w="s">{L.tr(p.name)}</T>
              {pk ? <T size={13} color={C.sub}>{L.tr(pk)}</T> : null}
              {cl.note ? <T size={13} color={C.sub}>{L.t('noteShown', { n: cl.note })}</T> : null}
              <View style={{ flexDirection: L.row, gap: 12, alignItems: 'center' }}>
                <T size={14} w="b" color={C.primary}>{L.m(fromH(toH(unitPriceOf(p, cl.picks)) * cl.qty))}</T>
                <T size={13} w="s" color={C.primary} onPress={() => app.push('product', { storeId: s.id, productId: p.id, editKey: cl.key })}>{L.t('editLine')}</T>
              </View>
            </View>
            <View style={{ alignItems: 'center' }}>
              <Stepper value={cl.qty} onChange={(n) => cart.setQty(s.id, cl.key, n)} min={0} max={Number.isFinite(stockLeft(p)) ? Math.max(cl.qty, stockLeft(p) - cartLines.filter((x) => x.productId === p.id && x.key !== cl.key).reduce((a, x) => a + x.qty, 0)) : 50} />
              {Number.isFinite(stockLeft(p)) ? <T size={12} color={C.sub}>{L.t('onlyLeft', { n: stockLeft(p) })}</T> : null}
            </View>
          </View>
        );
      }) : <T color={C.sub}>{L.t('noneHere')}</T>}
      <KV k={L.t('subtotal')} v={L.m(subtotal)} bold />
    </Screen>
  );
}

/** Web preview only: "productId:qty,productId:qty" → order lines. */
function previewLines(products: Product[], txt: string): OrderLine[] {
  return txt.split(',').flatMap((x) => {
    const [id, n] = x.split(':');
    const p = products.find((y) => y.id === id);
    return p ? [{ productId: p.id, name: p.name, qty: Number(n) || 1, price: unitPrice(p) }] : [];
  });
}
