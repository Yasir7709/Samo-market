import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp, useL } from '../core/ctx';
import { cart, lineLabel, picksText, priceFrom, soldNow, toOrderLines, unitPriceOf, useCart } from '../data/menu';
import { isOpenNow, nextOpening, quote, rating, repo, staffName, startMs, storeAccepting, useDB } from '../data/repo';
import type { OrderLine, PayMethod, Product } from '../data/types';
import { clockOf, dayKey, dayKeyLabel, round2, timeLabel } from '../i18n';
import { C, PAD } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Chip, Choice, Divider, Gap, Header, IconBtn, KV, Notice, Pic, Screen, Stepper, SwitchRow, T } from '../ui/kit';
import { storeStatusLine } from './home';
import { InfoLine, RefundBox, Stars, TText } from './bits';
import type { ScreenProps } from './registry';
import { PayMethods } from './shared';

const unitPrice = (p: Product) => p.salePrice ?? p.price;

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
  const today = dayKey(Date.now());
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
      {total < s.minOrder ? <T size={13} color={C.sub} center>{L.t('minOrder', { p: L.m(s.minOrder), d: L.m(s.minOrder - total) })}</T> : null}
      <Btn title={L.t('viewOrder', { n: count, p: L.m(total) })} disabled={!accepting} onPress={() => app.push('checkout', { storeId: s.id, fromCart: true })} />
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
              const soldOut = p.soldOutToday === today || p.stock === 0 || !soldNow(p);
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
                        {f.from ? L.t('fromPrice', { p: L.m(f.price) }) : L.m(f.price)}{soldOut ? ` · ${L.t('soldOutToday')}` : ''}{inCart ? ` · ✓ ${inCart}` : ''}
                      </T>
                    </View>
                    {accepting && !soldOut && simple(p) ? (
                      line ? <Stepper value={line.qty} onChange={(n) => cart.setQty(s.id, line.key, n)} max={p.stock ?? 99} />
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
  if (!s) return null;
  const b = params.booking as undefined | { serviceId: string; staffId: string; day: string; time: string };
  const service = b ? s.products.find((p) => p.id === b.serviceId) : undefined;
  const lines: OrderLine[] = b && service ? [{ productId: service.id, name: service.name, qty: 1, price: unitPrice(service) }] : params.fromCart ? toOrderLines(s.products, cartLines) : params.lines ?? [];
  const q = quote(me, s.id, lines, b ? 'pickup' : how, useCredit);
  const until = b ? startMs(b.day, b.time) - s.cancelHours * 3600 * 1000 : null;
  const untilText = until ? `${dayKeyLabel(dayKey(until), L.lang)} ${timeLabel(clockOf(until), L.lang)}` : undefined;
  const staffN = b ? (b.staffId === 'any' ? L.t('anyAvailable') : staffName(s.staff.find((x) => x.id === b.staffId), L.lang)) : undefined;
  const nextOpen = !isOpenNow(s) ? nextOpening(s) : null;
  const pay = async () => {
    if (!lines.length) return;
    if (q.charged > 0) {
      const ok = await app.pay({ amount: q.charged, method, label: L.tr(s.name) });
      if (!ok) return; // nothing changes
    }
    const id = b ? repo.placeBooking(s.id, me, b.serviceId, b.day, b.time, b.staffId, method, useCredit) : repo.placeOrder(s.id, me, lines, how, method, useCredit);
    if (!id) return app.toast(b ? L.t('slotTaken') : L.t('storeClosedCant'));
    if (!b) cart.clear(s.id);
    app.toast(b ? L.t('bookingPlaced', { s: L.tr(s.name), d: dayKeyLabel(b.day, L.lang), t: timeLabel(b.time, L.lang) }) : L.t('orderPlaced', { s: L.tr(s.name) }));
    app.resetTo('orders', { name: 'orderDetail', params: { orderId: id } });
  };
  return (
    <Screen header={<Header title={L.t('checkout')} sub={L.tr(s.name)} />} footer={
      <View style={{ gap: 8 }}>
        <RefundBox until={untilText} />
        <Pressable onPress={() => app.push('terms')} hitSlop={6}>
          <T size={12} color={C.sub} center>{`${L.t('payTermsNote')} `}<T size={12} w="s" color={C.primary}>{L.t('termsAndRefunds')}</T></T>
        </Pressable>
        <Btn title={L.t('payX', { p: L.m(q.charged) })} onPress={pay} disabled={!lines.length || (!b && q.total < s.minOrder)} />
      </View>
    }>
      {b && service ? (
        <Notice title={`${L.tr(service.name)} · ${staffN}`} text={`${dayKeyLabel(b.day, L.lang)} ${Number(b.day.slice(8))}, ${timeLabel(b.time, L.lang)} · ${L.t('minShort', { n: service.minutes ?? 30 })}`} />
      ) : (
        <>
          {params.fromCart ? (
            <>
              <T size={18} w="b" style={{ marginBottom: 6 }}>{L.t('yourOrder')}</T>
              {cartLines.map((cl) => {
                const p = s.products.find((x) => x.id === cl.productId);
                if (!p) return null;
                const pk = picksText(p, cl.picks);
                return (
                  <View key={cl.key} style={{ flexDirection: L.row, alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
                    <Pic pic={p.pics[0]} w={52} h={52} radius={8} />
                    <View style={{ flex: 1 }}>
                      <T size={15} w="s">{L.tr(p.name)}</T>
                      {pk ? <T size={13} color={C.sub}>{L.tr(pk)}</T> : null}
                      {cl.note ? <T size={13} color={C.sub}>{L.t('noteShown', { n: cl.note })}</T> : null}
                      <View style={{ flexDirection: L.row, gap: 12, alignItems: 'center' }}>
                        <T size={14} w="b" color={C.primary}>{L.m(unitPriceOf(p, cl.picks) * cl.qty)}</T>
                        <T size={13} w="s" color={C.primary} onPress={() => app.push('product', { storeId: s.id, productId: p.id, editKey: cl.key })}>{L.t('editLine')}</T>
                      </View>
                    </View>
                    <Stepper value={cl.qty} onChange={(n) => cart.setQty(s.id, cl.key, n)} min={0} max={p.stock ?? 50} />
                  </View>
                );
              })}
              {q.total < s.minOrder && lines.length ? <T size={13} color={C.brown} style={{ marginTop: 6 }}>{L.t('minOrder', { p: L.m(s.minOrder), d: L.m(s.minOrder - q.total) })}</T> : null}
              <Gap h={16} />
            </>
          ) : null}
          <T size={16} w="b" style={{ marginBottom: 10 }}>{L.t('howGet')}</T>
          <View style={{ flexDirection: L.row, gap: 10 }}>
            <Chip title={L.t('pickup')} selected={how === 'pickup'} disabled={!s.pickup} onPress={() => setHow('pickup')} style={{ flex: 1 }} />
            <Chip title={L.t('storeDelivery')} selected={how === 'delivery'} disabled={!s.delivery} onPress={() => setHow('delivery')} style={{ flex: 1 }} />
          </View>
          {nextOpen ? <T size={13} color={C.sub} style={{ marginTop: 8 }}>{`${storeStatusLine(s, L)} · ${L.t('readyAfterOpening')}`}</T> : null}
        </>
      )}
      <T size={16} w="b" style={{ marginTop: 22, marginBottom: 10 }}>{L.t('payWith')}</T>
      <PayMethods value={method} onChange={setMethod} />
      <Divider style={{ marginVertical: 18 }} />
      {lines.map((l, i) => (
        <View key={i}>
          <KV k={`${l.qty > 1 ? l.qty + ' × ' : ''}${lineLabel(l, L.lang)}`} v={L.m(l.qty * l.price)} />
          {l.note ? <T size={13} color={C.sub}>{L.t('noteShown', { n: l.note })}</T> : null}
        </View>
      ))}
      {q.discount ? <InfoLine k={L.tr(q.offerTitle ?? { en: L.t('discountLine'), ar: L.t('discountLine') })} v={L.m(-q.discount)} info={L.t('infoDiscountLine')} minus /> : null}
      {!b ? <InfoLine k={how === 'pickup' ? L.t('pickup') : L.t('delivery')} v={q.deliveryFee ? L.m(q.deliveryFee) : L.t('free')} info={q.deliveryFee ? L.t('infoDeliveryLine') : undefined} /> : null}
      <InfoLine k={L.tr(s.name)} v={L.m(q.total)} info={L.t('infoStoreLine')} bold />
      {q.extraFee ? <InfoLine k={L.tr(q.extraFeeNote ?? { en: L.t('unpaidFeeLine'), ar: L.t('unpaidFeeLine') })} v={L.m(q.extraFee)} info={L.t('infoFeeLine')} /> : null}
      {q.creditAvailable ? (
        <View style={{ marginTop: 6 }}>
          <SwitchRow title={L.t('useBalance', { p: L.m(q.creditAvailable) })} on={useCredit} onChange={setUseCredit} />
          {q.creditUsed ? <InfoLine k={L.t('balanceUsed')} v={L.m(-q.creditUsed)} info={L.t('infoCreditLine')} minus /> : null}
        </View>
      ) : null}
      <InfoLine k={L.t('total')} v={L.m(q.charged)} bold size={18} info={L.t('infoTotalLine')} />
      <T size={13} color={C.sub} style={{ marginTop: 10 }}>{L.t('storeGets')}</T>
    </Screen>
  );
}
