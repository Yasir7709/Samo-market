import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp, useL } from '../core/ctx';
import { freeTimes, isOpenNow, nextOpening, quote, rating, repo, staffCanDo, staffWorksOn, startMs, storeAccepting, useDB } from '../data/repo';
import type { OrderLine, PayMethod, Product, Store } from '../data/types';
import { clockOf, dayKey, dayKeyLabel, round2, timeLabel } from '../i18n';
import { C, PAD } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Chip, ChipRow, Choice, Divider, Gap, Header, IconBtn, KV, Notice, Pic, Screen, Stepper, SwitchRow, T } from '../ui/kit';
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
  const [cart, setCart] = useState<Record<string, { qty: number; opt?: string }>>({});
  if (!s) return null;
  const me = app.session.userId!;
  const own = s.ownerId === me;
  const accepting = storeAccepting(s) && !own;
  const open = isOpenNow(s);
  const products = s.products.filter((p) => p.available).sort((a, b) => a.order - b.order);
  const items = products.filter((p) => p.kind === 'product');
  const services = products.filter((p) => p.kind === 'service');
  const today = dayKey(Date.now());
  const lineFor = (p: Product): OrderLine | null => {
    const c = cart[p.id];
    if (!c?.qty) return null;
    const opt = p.options?.[0]?.choices.find((x) => x.id === c.opt) ?? p.options?.[0]?.choices[0];
    return { productId: p.id, name: p.name, qty: c.qty, price: unitPrice(p) + (opt?.extra ?? 0), options: opt ? L.tr(opt.name) : undefined };
  };
  const lines = items.map(lineFor).filter(Boolean) as OrderLine[];
  const total = round2(lines.reduce((a, l) => a + l.qty * l.price, 0));
  const reviews = db.reviews.filter((r) => r.target === 'store' && r.targetId === s.id).slice(0, 3);
  const r = rating(db, 'store', s.id);
  const offer = s.offers.find((o) => o.active && (!o.until || o.until >= today));

  const footer = !items.length ? null : (
    <View style={{ gap: 6 }}>
      {total > 0 && total < s.minOrder ? <T size={13} color={C.sub} center>{L.t('minOrder', { p: L.m(s.minOrder), d: L.m(s.minOrder - total) })}</T> : null}
      <Btn title={L.t('reviewOrder', { p: L.m(total) })} disabled={total < s.minOrder || !accepting} onPress={() => app.push('checkout', { storeId: s.id, lines })} />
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
                <Choice key={p.id} check={false} title={L.tr(p.name)} sub={L.t('minutes', { n: p.minutes ?? 30 })} disabled={!accepting}
                  onPress={() => app.push('book', { storeId: s.id, serviceId: p.id })}
                  left={<Pressable onPress={() => app.viewPhotos(p.pics)}><Pic pic={p.pics[0]} w={52} h={52} radius={8} /></Pressable>}
                  right={<T size={15} w="b" color={C.primary}>{L.m(unitPrice(p))}</T>} />
              ))}
            </View>
          </>
        ) : null}
        {items.length ? (
          <>
            <T size={18} w="b" style={{ marginTop: 22, marginBottom: 4 }}>{L.t('menu')}</T>
            {items.map((p) => {
              const soldOut = p.soldOutToday === today || p.stock === 0;
              return (
                <View key={p.id} style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border, opacity: soldOut ? 0.5 : 1 }}>
                  <View style={{ flexDirection: L.row, alignItems: 'center', gap: 14 }}>
                    <Pressable onPress={() => app.viewPhotos(p.pics)}>
                      <Pic pic={p.pics[0]} w={88} h={88} radius={10} />
                    </Pressable>
                    <View style={{ flex: 1 }}>
                      <TText l={p.name} store size={16} w="s" />
                      <T size={14} color={C.sub}>
                        {p.salePrice ? `${L.m(p.salePrice)} · ` : ''}{p.salePrice ? '' : L.m(p.price)}{soldOut ? ` · ${L.t('soldOutToday')}` : ''}
                      </T>
                    </View>
                    <Stepper value={cart[p.id]?.qty ?? 0} onChange={(n) => setCart((c) => ({ ...c, [p.id]: { ...c[p.id], qty: soldOut ? 0 : n } }))} max={p.stock ?? 99} />
                  </View>
                  {p.description.en || p.description.ar ? <View style={{ marginTop: 6 }}><TText l={p.description} store size={13} color={C.sub} /></View> : null}
                  {p.allergy?.en || p.allergy?.ar ? <T size={12} color={C.brown} style={{ marginTop: 2 }}>{L.tr(p.allergy)}</T> : null}
                  {p.options?.[0] && cart[p.id]?.qty ? (
                    <View style={{ marginTop: 8 }}>
                      <ChipRow>
                        {p.options[0].choices.map((ch) => (
                          <Chip key={ch.id} title={`${L.tr(ch.name)}${ch.extra ? ` +${ch.extra}` : ''}`} selected={(cart[p.id]?.opt ?? p.options![0].choices[0].id) === ch.id} onPress={() => setCart((c) => ({ ...c, [p.id]: { ...c[p.id], opt: ch.id } }))} />
                        ))}
                      </ChipRow>
                    </View>
                  ) : null}
                </View>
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

/** Booking: 1 service → 2 barber or "Any available" → 3 day and time → 4 book and pay. Closed for the night is fine. */
export function Booking({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const s = db.stores.find((x) => x.id === params.storeId) as Store;
  const days = useMemo(() => Array.from({ length: 14 }).map((_, i) => dayKey(Date.now() + i * 24 * 3600 * 1000)), []);
  const [serviceId, setServiceId] = useState<string>(params.serviceId ?? s?.products.find((p) => p.kind === 'service')?.id);
  const [staffId, setStaffId] = useState<string | 'any'>('any');
  const [day, setDay] = useState(days[0]);
  const [time, setTime] = useState<string | null>(null);
  if (!s) return null;
  const service = s.products.find((p) => p.id === serviceId);
  const team = s.staff.filter((st) => !st.removed && !st.paused && service && staffCanDo(st, service.id));
  const slots = service ? freeTimes(s.id, service.id, day, staffId) : [];
  const step = !service ? 1 : !time ? 3 : 4;
  return (
    <Screen header={<Header title={L.tr(s.name)} sub={L.t('stepN', { n: step })} />} footer={<Btn title={L.t('bookPay', { p: L.m(service ? unitPrice(service) : 0) })} disabled={!time || !service} onPress={() => app.push('checkout', { storeId: s.id, booking: { serviceId, staffId, day, time } })} />}>
      <T size={16} w="b" style={{ marginBottom: 10 }}>1 · {L.t('chooseService')}</T>
      <ChipRow>
        {s.products.filter((p) => p.kind === 'service' && p.available).map((p) => (
          <Chip key={p.id} title={`${L.tr(p.name)} · ${L.m(unitPrice(p))}`} selected={serviceId === p.id} onPress={() => { setServiceId(p.id); setTime(null); setStaffId('any'); }} />
        ))}
      </ChipRow>
      <T size={16} w="b" style={{ marginTop: 20, marginBottom: 10 }}>2 · {L.t('chooseBarber')}</T>
      <ChipRow>
        <Chip title={L.t('anyAvailable')} selected={staffId === 'any'} onPress={() => { setStaffId('any'); setTime(null); }} />
        {team.map((st) => {
          const works = staffWorksOn(s, st, day);
          return <Chip key={st.id} title={works ? st.name : `${st.name} · ${L.t('offToday')}`} disabled={!works} selected={staffId === st.id} onPress={() => { setStaffId(st.id); setTime(null); }} />;
        })}
      </ChipRow>
      <T size={16} w="b" style={{ marginTop: 20, marginBottom: 10 }}>3 · {L.t('day')}</T>
      <ChipRow>
        {days.map((d) => (
          <Chip key={d} minW={78} title={`${dayKeyLabel(d, L.lang)} ${Number(d.slice(8))}`} selected={day === d} onPress={() => { setDay(d); setTime(null); if (staffId !== 'any' && !staffWorksOn(s, s.staff.find((x) => x.id === staffId)!, d)) setStaffId('any'); }} />
        ))}
      </ChipRow>
      <T size={16} w="b" style={{ marginTop: 16, marginBottom: 10 }}>{L.t('time')}</T>
      {slots.length ? (
        <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 10 }}>
          {slots.map((sl) => (
            <Chip key={sl.time} title={timeLabel(sl.time, L.lang)} selected={time === sl.time} onPress={() => setTime(sl.time)} style={{ width: '31%' }} />
          ))}
        </View>
      ) : (
        <T color={C.sub}>{L.t('noTimes')}</T>
      )}
      {!isOpenNow(s) && storeAccepting(s) ? <T size={13} color={C.sub} style={{ marginTop: 12 }}>{storeStatusLine(s, L)}</T> : null}
    </Screen>
  );
}

/** Review and pay (orders and bookings): every line with a "!", the old unpaid fee, app balance used, the refund box, then the TEST sheet. */
export function Checkout({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const s = db.stores.find((x) => x.id === params.storeId);
  const me = app.session.userId!;
  const [how, setHow] = useState<'pickup' | 'delivery'>('pickup');
  const [method, setMethod] = useState<PayMethod>('apple');
  const [useCredit, setUseCredit] = useState(true);
  if (!s) return null;
  const b = params.booking as undefined | { serviceId: string; staffId: string; day: string; time: string };
  const service = b ? s.products.find((p) => p.id === b.serviceId) : undefined;
  const lines: OrderLine[] = b && service ? [{ productId: service.id, name: service.name, qty: 1, price: unitPrice(service) }] : params.lines ?? [];
  const q = quote(me, s.id, lines, b ? 'pickup' : how, useCredit);
  const until = b ? startMs(b.day, b.time) - s.cancelHours * 3600 * 1000 : null;
  const untilText = until ? `${dayKeyLabel(dayKey(until), L.lang)} ${timeLabel(clockOf(until), L.lang)}` : undefined;
  const staffName = b ? (b.staffId === 'any' ? L.t('anyAvailable') : s.staff.find((x) => x.id === b.staffId)?.name) : undefined;
  const nextOpen = !isOpenNow(s) ? nextOpening(s) : null;
  const pay = async () => {
    if (q.charged > 0) {
      const ok = await app.pay({ amount: q.charged, method, label: L.tr(s.name) });
      if (!ok) return; // nothing changes
    }
    const id = b ? repo.placeBooking(s.id, me, b.serviceId, b.day, b.time, b.staffId, method, useCredit) : repo.placeOrder(s.id, me, lines, how, method, useCredit);
    if (!id) return app.toast(b ? L.t('slotTaken') : L.t('storeClosedCant'));
    app.toast(b ? L.t('bookingPlaced', { s: L.tr(s.name), d: dayKeyLabel(b.day, L.lang), t: timeLabel(b.time, L.lang) }) : L.t('orderPlaced', { s: L.tr(s.name) }));
    app.resetTo('orders', { name: 'orderDetail', params: { orderId: id } });
  };
  return (
    <Screen header={<Header title={L.t('checkout')} sub={L.tr(s.name)} />} footer={
      <View style={{ gap: 10 }}>
        <RefundBox until={untilText} />
        <Btn title={L.t('payX', { p: L.m(q.charged) })} onPress={pay} />
      </View>
    }>
      {b && service ? (
        <Notice title={`${L.tr(service.name)} · ${staffName}`} text={`${dayKeyLabel(b.day, L.lang)} ${Number(b.day.slice(8))}, ${timeLabel(b.time, L.lang)} · ${L.t('minutes', { n: service.minutes ?? 30 })}`} />
      ) : (
        <>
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
      {lines.map((l) => (
        <KV key={l.productId + (l.options ?? '')} k={`${l.qty} × ${L.tr(l.name)}${l.options ? ` (${l.options})` : ''}`} v={L.m(l.qty * l.price)} />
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

export const _u = Icon;
