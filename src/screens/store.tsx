import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp, useL } from '../core/ctx';
import { repo, useDB } from '../data/repo';
import type { OrderLine, PayMethod } from '../data/types';
import { dayKey, dayKeyLabel, round2, timeLabel } from '../i18n';
import { C, PAD } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Chip, ChipRow, Choice, Divider, Gap, Header, IconBtn, KV, Notice, Pic, Screen, Stepper, T } from '../ui/kit';
import { hoursLine, isOpenNow } from './home';
import type { ScreenProps } from './registry';
import { PayMethods } from './shared';

export function StorePage({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const insets = useSafeAreaInsets();
  const s = db.stores.find((x) => x.id === params.storeId);
  const [cart, setCart] = useState<Record<string, number>>({});
  const services = s?.kind === 'barber';
  const days = useMemo(() => Array.from({ length: 7 }).map((_, i) => dayKey(Date.now() + i * 24 * 3600 * 1000)), []);
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [day, setDay] = useState(days[0]);
  const [time, setTime] = useState<string | null>(null);
  const [method, setMethod] = useState<PayMethod>('apple');
  if (!s) return null;
  const products = s.products.filter((p) => !p.hidden);
  const open = isOpenNow(s);
  const service = products.find((p) => p.id === (serviceId ?? products[0]?.id));
  const total = round2(products.reduce((a, p) => a + (cart[p.id] ?? 0) * p.price, 0));
  const min = db.settings.minOrder;

  // time slots every 30 minutes; past times today are hidden; booked ones are greyed out
  const slots: { t: string; free: boolean }[] = [];
  if (services && service) {
    const now = new Date();
    for (let m = s.hours.open * 60; m + (service.minutes ?? 30) <= s.hours.close * 60; m += 30) {
      const t = `${Math.floor(m / 60).toString().padStart(2, '0')}:${(m % 60).toString().padStart(2, '0')}`;
      if (day === days[0] && m <= now.getHours() * 60 + now.getMinutes() + 15) continue;
      slots.push({ t, free: repo.isSlotFree(s.id, day, t, service.minutes ?? 30) });
    }
  }
  const book = async () => {
    if (!service || !time) return;
    const ok = await app.pay({ amount: service.price, method, label: `${L.tr(s.name)} · ${L.tr(service.name)}` });
    if (!ok) return;
    const id = repo.placeBooking(s.id, app.session.userId!, service.id, day, time, method);
    if (!id) {
      app.toast(L.t('slotTaken'));
      setTime(null);
      return;
    }
    app.toast(L.t('bookingPlaced', { s: L.tr(s.name), d: dayKeyLabel(day, L.lang), t: timeLabel(time, L.lang) }));
    app.resetTo('orders', { name: 'orderDetail', params: { orderId: id } });
  };

  const footer = services ? (
    <Btn v="red" title={L.t('bookPay', { p: L.m(service?.price ?? 0) })} disabled={!time || !open} onPress={book} />
  ) : (
    <View style={{ gap: 6 }}>
      {total > 0 && total < min ? (
        <T size={13} color={C.sub} center>
          {L.t('minOrder', { p: L.m(min), d: L.m(min - total) })}
        </T>
      ) : null}
      <Btn
        title={L.t('reviewOrder', { p: L.m(total) })}
        disabled={total < min || !open}
        onPress={() => {
          const lines: OrderLine[] = products.filter((p) => cart[p.id]).map((p) => ({ productId: p.id, name: p.name, qty: cart[p.id], price: p.price }));
          app.push('review', { storeId: s.id, lines });
        }}
      />
    </View>
  );

  return (
    <Screen pad={false} top={false} footer={footer}>
      <View>
        <Pic pic={s.cover} w="100%" h={230 + insets.top} />
        <IconBtn name="back" label={L.t('back')} onPress={app.pop} style={{ position: 'absolute', top: insets.top + 14, [L.start]: 16 } as any} />
      </View>
      <View style={{ paddingHorizontal: PAD, paddingTop: 20 }}>
        <T size={26} w="b">
          {L.tr(s.name)}
        </T>
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 6, marginTop: 2 }}>
          <Icon name="check" size={16} color={C.red} stroke={2.2} />
          <T size={14} w="s" color={C.red}>
            {L.t('licence')}
          </T>
        </View>
        <T size={14} color={C.sub} style={{ marginTop: 4 }}>
          {hoursLine(s, L)} {services ? L.t('inStore') : s.delivery ? L.t('pickupOrDelivery') : L.t('pickupOnly')}
        </T>
        {!open ? <Notice style={{ marginTop: 14 }} text={L.t('storeClosedNote')} /> : null}

        {services ? (
          <>
            <T size={16} w="b" style={{ marginTop: 22, marginBottom: 10 }}>
              {L.t('service')}
            </T>
            <View style={{ gap: 10 }}>
              {products.map((p) => (
                <Choice
                  key={p.id}
                  check={false}
                  title={L.tr(p.name)}
                  sub={L.t('minutes', { n: p.minutes ?? 30 })}
                  selected={service?.id === p.id}
                  onPress={() => { setServiceId(p.id); setTime(null); }}
                  right={<T size={15} w="b">{L.m(p.price)}</T>}
                />
              ))}
            </View>
            <T size={16} w="b" style={{ marginTop: 22, marginBottom: 10 }}>
              {L.t('day')}
            </T>
            <ChipRow>
              {days.map((d) => (
                <Chip key={d} minW={78} title={`${dayKeyLabel(d, L.lang)} ${Number(d.slice(8))}`} selected={day === d} onPress={() => { setDay(d); setTime(null); }} />
              ))}
            </ChipRow>
            <T size={16} w="b" style={{ marginTop: 22, marginBottom: 10 }}>
              {L.t('time')}
            </T>
            {slots.length ? (
              <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 10 }}>
                {slots.map((sl) => (
                  <Chip key={sl.t} title={sl.free ? timeLabel(sl.t, L.lang) : `${timeLabel(sl.t, L.lang)}`} strike={!sl.free} disabled={!sl.free} selected={time === sl.t} onPress={() => setTime(sl.t)} style={{ width: '31%' }} />
                ))}
              </View>
            ) : (
              <T color={C.sub}>{L.t('noSlots')}</T>
            )}
            <T size={16} w="b" style={{ marginTop: 22, marginBottom: 10 }}>
              {L.t('payWith')}
            </T>
            <PayMethods value={method} onChange={setMethod} />
          </>
        ) : (
          <>
            <T size={18} w="b" style={{ marginTop: 22, marginBottom: 4 }}>
              {L.t('menu')}
            </T>
            {products.map((p) => (
              <View key={p.id} style={{ flexDirection: L.row, alignItems: 'center', gap: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border }}>
                <Pic pic={p.pic} w={88} h={88} radius={10} />
                <View style={{ flex: 1 }}>
                  <T size={16} w="s">
                    {L.tr(p.name)}
                  </T>
                  <T size={14} color={C.sub}>
                    {L.m(p.price)}
                  </T>
                </View>
                <Stepper value={cart[p.id] ?? 0} onChange={(n) => setCart((c) => ({ ...c, [p.id]: n }))} />
              </View>
            ))}
          </>
        )}
        <Gap h={10} />
      </View>
    </Screen>
  );
}

export function ReviewPay({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const s = db.stores.find((x) => x.id === params.storeId);
  const lines: OrderLine[] = params.lines ?? [];
  const [how, setHow] = useState<'pickup' | 'delivery'>('pickup');
  const [method, setMethod] = useState<PayMethod>('apple');
  if (!s) return null;
  const subtotal = round2(lines.reduce((a, l) => a + l.qty * l.price, 0));
  const fee = how === 'delivery' ? s.deliveryFee : 0;
  const total = round2(subtotal + fee);
  const first = s.products.find((p) => p.id === lines[0]?.productId);
  const pay = async () => {
    const ok = await app.pay({ amount: total, method, label: L.tr(s.name) });
    if (!ok) return;
    const id = repo.placeOrder(s.id, app.session.userId!, lines, how, method);
    app.toast(L.t('orderPlaced', { s: L.tr(s.name) }));
    app.resetTo('orders', { name: 'orderDetail', params: { orderId: id } });
  };
  return (
    <Screen header={<Header title={L.t('reviewPay')} />} footer={<Btn v="red" title={L.t('payX', { p: L.m(total) })} onPress={pay} />}>
      <Gap h={6} />
      <View style={{ flexDirection: L.row, gap: 14, alignItems: 'center' }}>
        <Pic pic={first?.pic ?? s.cover} w={92} h={92} radius={10} />
        <View style={{ flex: 1 }}>
          <T size={17} w="s">
            {lines.map((l) => `${l.qty} ${L.tr(l.name)}`).join(L.rtl ? '، ' : ', ')}
          </T>
          <T size={14} color={C.sub}>
            {L.tr(s.name)}
          </T>
        </View>
      </View>
      <T size={16} w="b" style={{ marginTop: 24, marginBottom: 10 }}>
        {L.t('howGet')}
      </T>
      <View style={{ flexDirection: L.row, gap: 10 }}>
        <Chip title={L.t('pickup')} selected={how === 'pickup'} onPress={() => setHow('pickup')} style={{ flex: 1 }} />
        <Chip title={L.t('storeDelivery')} selected={how === 'delivery'} disabled={!s.delivery} onPress={() => setHow('delivery')} style={{ flex: 1 }} />
      </View>
      <T size={16} w="b" style={{ marginTop: 24, marginBottom: 10 }}>
        {L.t('payWith')}
      </T>
      <PayMethods value={method} onChange={setMethod} />
      <Divider style={{ marginVertical: 20 }} />
      {lines.map((l) => (
        <KV key={l.productId} k={`${l.qty} × ${L.tr(l.name)}`} v={L.m(l.qty * l.price)} />
      ))}
      <KV k={how === 'pickup' ? L.t('pickup') : L.t('delivery')} v={fee ? L.m(fee) : L.t('free')} />
      <KV k={L.t('total')} v={L.m(total)} bold size={18} />
      <T size={13} color={C.sub} style={{ marginTop: 10 }}>
        {L.t('storeGets')}
      </T>
    </Screen>
  );
}
