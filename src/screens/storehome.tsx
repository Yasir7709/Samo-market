/**
 * Store home, top to bottom:
 * 1. store name + a clear olive Open / Temporarily closed switch
 * 2. "Next customer" (time, name, service, barber; Call, Done, No-show) — food stores: "New orders" with Accept / Reject
 * 3. big quick buttons (Block time, Calendar | Busy, Sold out | Add product or service)
 * 4. today's list by barber with a filter; tap to open, move or cancel; Paid / Phone booking / Completed tags
 * 5. a small money card (Today, This week, Coming from paid bookings) → Sales; hidden behind the owner PIN on tablets
 */
import { clockNow } from '../core/clock';
import React, { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { lineLabel } from '../data/menu';
import { isOpenNow, repo, staffName, startMs, storeStats, useDB } from '../data/repo';
import type { Store, StoreOrder } from '../data/types';
import { dayKey, timeLabel } from '../i18n';
import { C } from '../theme';
import { Icon, IconName } from '../ui/Icon';
import { Btn, Chip, ChipRow, Choice, Empty, Header, Notice, Screen, Sheet, T } from '../ui/kit';
import { Pill } from './bits';
import { storeStatusLine } from './home';
import { BlockSheet, useMyStore } from './owner';
import type { ScreenProps } from './registry';

const who = (o: StoreOrder) => (o.kind === 'block' ? o.block?.name || '' : repo.user(o.buyerId)?.name ?? '');
const what = (o: StoreOrder, L: ReturnType<typeof useL>) => o.lines.map((l) => `${l.qty > 1 ? l.qty + ' × ' : ''}${lineLabel(l, L.lang)}`).join(L.rtl ? '، ' : ', ');

function BigBtn({ icon, title, onPress }: { icon: IconName; title: string; onPress: () => void }) {
  const L = useL();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ flex: 1, minHeight: 64, borderRadius: 14, backgroundColor: C.card, borderWidth: 1.5, borderColor: C.primary, alignItems: 'center', justifyContent: 'center', flexDirection: L.row, gap: 8, paddingHorizontal: 10, opacity: pressed ? 0.8 : 1 })}>
      <Icon name={icon} size={22} color={C.primary} />
      <T size={15} w="b" color={C.primary} center style={{ flexShrink: 1 }}>{title}</T>
    </Pressable>
  );
}

function OpenSwitch({ s }: { s: Store }) {
  const L = useL();
  const open = !s.tempClosed;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: open }}
      onPress={() => repo.setTempClosed(s.id, open ? {} : null)}
      style={{ flexDirection: L.row, alignItems: 'center', gap: 10, minHeight: 54, borderRadius: 27, paddingHorizontal: 8, backgroundColor: open ? C.primary : C.border }}
    >
      <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={open ? 'check' : 'x'} size={20} color={open ? C.primary : C.brown} stroke={2.6} />
      </View>
      <T size={16} w="b" color={open ? C.onPrimary : C.brown} style={{ paddingHorizontal: 6 }}>{open ? L.t('openNowSwitch') : L.t('tempClosed')}</T>
    </Pressable>
  );
}

export function StoreToday(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const s = useMyStore();
  const [filter, setFilter] = useState('all');
  const [block, setBlock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [soldOut, setSoldOut] = useState(false);
  if (!s) return <Screen header={<Header title={L.t('tToday')} />}><Empty text={L.t('noneHere')} icon="store" /></Screen>;
  const today = dayKey(clockNow());
  const books = s.sells !== 'products';
  const food = s.sells !== 'bookings';
  const mine = db.orders.filter((o) => o.storeId === s.id);
  const todayList = mine
    .filter((o) => o.booking?.day === today && o.status !== 'cancelled' && (filter === 'all' || o.booking.staffId === filter))
    .sort((a, b) => a.booking!.time.localeCompare(b.booking!.time));
  const next = mine
    .filter((o) => o.booking?.day === today && ['new', 'accepted'].includes(o.status) && startMs(o.booking.day, o.booking.time) + o.booking.minutes * 60000 > clockNow())
    .sort((a, b) => a.booking!.time.localeCompare(b.booking!.time))[0];
  const fresh = mine.filter((o) => o.status === 'new' && o.kind === 'order');
  const foodToday = mine.filter((o) => o.kind === 'order' && ['accepted', 'ready'].includes(o.status));
  const day = storeStats(db, s.id, 1);
  const week = storeStats(db, s.id, 7);
  const coming = mine.filter((o) => o.kind === 'booking' && !o.refundId && ['new', 'accepted'].includes(o.status) && o.booking && startMs(o.booking.day, o.booking.time) > clockNow()).reduce((a, o) => a + o.total - o.fee, 0);
  const locked = !!app.session.tablet && (app.session.pinUntil ?? 0) < clockNow();
  const team = s.staff.filter((x) => !x.removed);
  const call = (o: StoreOrder) => {
    const phone = o.kind === 'block' ? o.block?.phone : repo.user(o.buyerId)?.phone;
    if (phone) Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`).catch(() => app.toast(phone));
  };
  const tags = (o: StoreOrder) => (
    <View style={{ flexDirection: L.row, gap: 6, flexWrap: 'wrap' }}>
      {o.kind === 'block' ? <Pill text={L.t('phoneTag')} tone="notice" /> : <Pill text={L.t('paidTag')} />}
      {o.status === 'completed' ? <Pill text={L.t('completedTag')} tone="gray" /> : null}
      {o.status === 'noshow' ? <Pill text={L.t('noShowTag')} tone="brown" /> : null}
    </View>
  );
  return (
    <Screen>
      <View style={{ flexDirection: L.row, alignItems: 'center', gap: 12, paddingTop: 14, marginBottom: 14 }}>
        <View style={{ flex: 1 }}>
          <T size={24} w="b">{L.tr(s.name)}</T>
          <T size={13} color={C.sub}>{storeStatusLine(s, L)}</T>
        </View>
      </View>
      <OpenSwitch s={s} />
      {s.status === 'suspended' ? <Notice style={{ marginTop: 12 }} title={L.t('stSuspended')} text={s.statusReason} /> : null}

      {books ? (
        <View style={{ marginTop: 16, backgroundColor: C.money, borderRadius: 16, padding: 16 }}>
          <T size={14} color={C.onDarkSub}>{L.t('nextCustomer')}</T>
          {next ? (
            <>
              <Pressable onPress={() => app.push('storeOrder', { orderId: next.id })}>
                <T size={30} w="b" color={C.white} lh={40}>{timeLabel(next.booking!.time, L.lang)}</T>
                <T size={18} w="b" color={C.white}>{who(next) || L.t('phoneTag')}</T>
                <T size={15} color={C.tab}>{`${what(next, L)} · ${staffName(s.staff.find((x) => x.id === next.booking!.staffId), L.lang)}`}</T>
              </Pressable>
              <View style={{ flexDirection: L.row, gap: 8, marginTop: 12 }}>
                <Btn flex small v="soft" icon="phone" title={L.t('callBtn')} onPress={() => call(next)} style={{ height: 48 }} />
                <Btn flex small title={L.t('doneBtn')} onPress={() => repo.setOrderStatus(next.id, 'completed')} style={{ height: 48, backgroundColor: C.primary }} />
                <Btn flex small v="danger" title={L.t('noShowBtn')} onPress={() => repo.setOrderStatus(next.id, 'noshow')} style={{ height: 48 }} />
              </View>
            </>
          ) : <T size={16} color={C.white} style={{ marginTop: 4 }}>{L.t('noNextCustomer')}</T>}
        </View>
      ) : null}
      {food ? (
        <View style={{ marginTop: 16 }}>
          <T size={18} w="b">{`${L.t('newOrders')}${fresh.length ? ` (${fresh.length})` : ''}`}</T>
          {fresh.length ? fresh.map((o) => (
            <View key={o.id} style={{ backgroundColor: C.card, borderRadius: 14, padding: 14, marginTop: 10, borderWidth: 1.5, borderColor: C.primary }}>
              <Pressable onPress={() => app.push('storeOrder', { orderId: o.id })}>
                <T size={16} w="b">{who(o)}</T>
                <T size={15}>{what(o, L)}</T>
                {o.lines.filter((l) => l.note).map((l, i) => <T key={i} size={13} color={C.sub}>{L.t('noteShown', { n: l.note! })}</T>)}
                <T size={14} w="s" color={C.primary}>{`${L.m(o.total)}${o.readyAt ? ' · ' + timeLabel(o.readyAt, L.lang) : ''}`}</T>
              </Pressable>
              <View style={{ flexDirection: L.row, gap: 8, marginTop: 10 }}>
                <Btn flex small v="outline" title={L.t('rejectBtn')} onPress={() => app.push('storeOrder', { orderId: o.id })} style={{ height: 48 }} />
                <Btn flex small title={L.t('accept')} onPress={() => repo.setOrderStatus(o.id, 'accepted')} style={{ height: 48 }} />
              </View>
            </View>
          )) : <T color={C.sub} style={{ marginTop: 6 }}>{L.t('noNewOrders')}</T>}
        </View>
      ) : null}

      <View style={{ flexDirection: L.row, gap: 10, marginTop: 16 }}>
        {books ? <BigBtn icon="plus" title={L.t('blockTimeBtn').replace(/^\+\s*/, '')} onPress={() => setBlock(true)} /> : null}
        {books ? <BigBtn icon="clock" title={L.t('calendarBtn')} onPress={() => app.setTab('storeCalendar')} /> : null}
        {!books ? <BigBtn icon="clock" title={L.t('busyBtn')} onPress={() => setBusy(true)} /> : null}
        {!books ? <BigBtn icon="box" title={L.t('soldOutBtn')} onPress={() => setSoldOut(true)} /> : null}
      </View>
      {books && food ? (
        <View style={{ flexDirection: L.row, gap: 10, marginTop: 10 }}>
          <BigBtn icon="clock" title={L.t('busyBtn')} onPress={() => setBusy(true)} />
          <BigBtn icon="box" title={L.t('soldOutBtn')} onPress={() => setSoldOut(true)} />
        </View>
      ) : null}
      <View style={{ marginTop: 10 }}><BigBtn icon="tag" title={L.t('addProductOrService')} onPress={() => app.push('productEdit', {})} /></View>

      <T size={18} w="b" style={{ marginTop: 22, marginBottom: 8 }}>{L.t('todayList')}</T>
      {books ? (
        <>
          <ChipRow>
            <Chip title={L.t('allFilter')} selected={filter === 'all'} onPress={() => setFilter('all')} />
            {team.map((st) => <Chip key={st.id} title={staffName(st, L.lang)} selected={filter === st.id} onPress={() => setFilter(st.id)} />)}
          </ChipRow>
          {todayList.length ? todayList.map((o) => (
            <Pressable key={o.id} onPress={() => app.push('storeOrder', { orderId: o.id })} style={{ flexDirection: L.row, gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border, opacity: o.status === 'completed' || o.status === 'noshow' ? 0.6 : 1 }}>
              <View style={{ width: 76 }}><T size={15} w="b" color={C.primary}>{timeLabel(o.booking!.time, L.lang)}</T></View>
              <View style={{ flex: 1 }}>
                <T size={15} w="s">{`${who(o) || L.t('phoneTag')} · ${what(o, L)}`}</T>
                <T size={13} color={C.sub}>{staffName(s.staff.find((x) => x.id === o.booking!.staffId), L.lang)}</T>
                {tags(o)}
              </View>
              <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />
            </Pressable>
          )) : <T color={C.sub} style={{ marginTop: 8 }}>{L.t('nothingToday')}</T>}
        </>
      ) : foodToday.length ? foodToday.map((o) => (
        <Pressable key={o.id} onPress={() => app.push('storeOrder', { orderId: o.id })} style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border }}>
          <T size={15} w="s">{`${who(o)} · ${what(o, L)}`}</T>
          <T size={13} color={C.sub}>{`${o.readyAt ? timeLabel(o.readyAt, L.lang) + ' · ' : ''}${L.m(o.total)}`}</T>
        </Pressable>
      )) : <T color={C.sub}>{L.t('nothingToday')}</T>}

      <Pressable onPress={() => app.push('storeSales')} style={{ marginTop: 20, backgroundColor: C.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.border }}>
        {locked ? (
          <View style={{ flexDirection: L.row, alignItems: 'center', gap: 10 }}>
            <Icon name="shield" color={C.primary} />
            <View style={{ flex: 1 }}><T size={14}>{L.t('unlockMoney')}</T></View>
          </View>
        ) : (
          <>
            <View style={{ flexDirection: L.row, gap: 10 }}>
              <Money k={L.t('moneyToday')} v={L.m(day.receive)} />
              <Money k={L.t('moneyWeek')} v={L.m(week.receive)} />
            </View>
            {books ? <View style={{ marginTop: 8 }}><Money k={L.t('comingBookings')} v={L.m(Math.round(coming * 100) / 100)} /></View> : null}
            <T size={12} color={C.primary} w="s" style={{ marginTop: 6 }}>{L.t('tapForSales')}</T>
          </>
        )}
      </Pressable>
      <T size={12} color={C.sub} style={{ marginTop: 8 }}>{isOpenNow(s) ? L.t('open') : storeStatusLine(s, L)}</T>
      <BlockSheet open={block} preset={{}} day={today} onClose={() => setBlock(false)} />
      <Sheet visible={busy} onClose={() => setBusy(false)}>
        <T size={18} w="b" style={{ marginBottom: 12 }}>{L.t('busyHow')}</T>
        <View style={{ gap: 10 }}>
          {[0, 15, 30, 45].map((n) => <Choice key={n} title={n ? L.t('busyPlus', { n }) : L.t('busyOff')} selected={(s.busyExtra ?? 0) === n} onPress={() => { repo.setBusy(s.id, n); setBusy(false); }} />)}
        </View>
      </Sheet>
      <Sheet visible={soldOut} onClose={() => setSoldOut(false)}>
        <T size={18} w="b" style={{ marginBottom: 12 }}>{L.t('soldOutWhich')}</T>
        <View style={{ gap: 8 }}>
          {s.products.filter((p) => p.kind === 'product').map((p) => (
            <Choice key={p.id} title={L.tr(p.name)} selected={p.soldOutToday === today} onPress={() => repo.upsertProduct(s.id, { ...p, soldOutToday: p.soldOutToday === today ? undefined : today })} />
          ))}
        </View>
        <Btn style={{ marginTop: 12 }} title={L.t('done')} onPress={() => setSoldOut(false)} />
      </Sheet>
    </Screen>
  );
}

function Money({ k, v }: { k: string; v: string }) {
  return (
    <View style={{ flex: 1 }}>
      <T size={13} color={C.sub}>{k}</T>
      <T size={18} w="b">{v}</T>
    </View>
  );
}
