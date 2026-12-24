import { clockNow } from '../core/clock';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { firstTab } from '../core/Shell';
import { hhmm, isOpenNow, repo, staffFree, staffName, storeAccepting, storeDay, storeStats, toMin, useDB } from '../data/repo';
import type { Product, Store, StoreOrder } from '../data/types';
import { cleanPriceInput, dayKey, dayKeyLabel, parsePrice, timeLabel } from '../i18n';
import { C, PAD } from '../theme';
import { Icon, IconName } from '../ui/Icon';
import { Btn, Card, Chip, ChipRow, Empty, Field, Gap, Header, MoneyCard, Notice, Pic, Screen, Segments, Sheet, SwitchRow, T, Toggle } from '../ui/kit';
import { Pill } from './bits';
import { storeStatusLine } from './home';
import { OrderDetail, orderLine, orderPic, orderTitle, StatusPill } from './orders';
import type { ScreenProps } from './registry';
import { PhotoSheet } from './shared';

export function useMyStore(): Store | undefined {
  const app = useApp();
  const db = useDB();
  const u = db.users.find((x) => x.id === app.session.userId);
  return u?.storeId ? db.stores.find((s) => s.id === u.storeId) : undefined;
}

/** Tablet mode: sales, bank, prices and settings need the owner's 4-digit PIN. */
export function PinGate({ children }: { children: React.ReactNode }) {
  const app = useApp();
  const L = useL();
  const s = useMyStore();
  const [pin, setPin] = useState('');
  if (!app.session.tablet || (app.session.pinUntil ?? 0) > clockNow()) return <>{children}</>;
  return (
    <Screen header={<Header title={L.t('ownerPin')} />} footer={<Btn title={L.t('continue')} disabled={pin.length !== 4} onPress={() => {
      if (pin === s?.ownerPin) app.setSession({ pinUntil: clockNow() + 10 * 60 * 1000 });
      else { app.toast(L.t('wrongPin')); setPin(''); }
    }} />}>
      <T size={20} w="b">{L.t('enterPin')}</T>
      <Field style={{ marginTop: 14 }} value={pin} onChangeText={(t) => setPin(t.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" big dir="ltr" autoFocus />
      {app.session.demo ? <T size={13} color={C.sub} style={{ marginTop: 8 }}>{L.t('pinHint')}</T> : null}
    </Screen>
  );
}

export function OrderCard({ o, onOpen, selected }: { o: StoreOrder; onOpen: () => void; selected?: boolean }) {
  const L = useL();
  const action = o.status === 'new' ? { t: L.t('accept'), s: 'accepted' as const } : o.status === 'accepted' && !o.booking ? { t: L.t('markReady'), s: 'ready' as const } : o.status === 'ready' || (o.status === 'accepted' && o.booking) ? { t: L.t('markComplete'), s: 'completed' as const } : null;
  return (
    <Pressable onPress={onOpen} style={{ flexDirection: L.row, alignItems: 'center', gap: 12, padding: 10, borderRadius: 12, backgroundColor: selected ? C.selBg : 'transparent', borderBottomWidth: 1, borderBottomColor: C.border }}>
      <Pic pic={orderPic(o)} w={60} h={60} radius={10} />
      <View style={{ flex: 1 }}>
        <T size={16} w="s">{orderTitle(o, L)}</T>
        <T size={14} color={C.sub}>{orderLine(o, L)}</T>
        <StatusPill s={o.status} booking={o.kind === 'booking'} />
      </View>
      {action && o.kind !== 'block' ? <Btn small title={action.t} onPress={() => repo.setOrderStatus(o.id, action.s)} style={{ minWidth: 100, height: 48 }} /> : null}
    </Pressable>
  );
}

/** Orders: New, Preparing, Ready, Completed. On tablets the list is on one side and details on the other. */
export function StoreOrders(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const s = useMyStore();
  const [seg, setSeg] = useState<'new' | 'accepted' | 'ready' | 'completed'>('new');
  const [sel, setSel] = useState<string | null>(null);
  if (!s) return <Screen header={<Header title={L.t('allOrders')} />}><Empty text={L.t('noneHere')} /></Screen>;
  const all = db.orders.filter((o) => o.storeId === s.id && o.kind !== 'block');
  const list = all.filter((o) => (seg === 'completed' ? ['completed', 'cancelled', 'noshow'].includes(o.status) : o.status === seg));
  const labels = { new: L.t('ordersNew'), accepted: L.t('ordersPreparing'), ready: L.t('ordersReady'), completed: L.t('ordersCompleted') };
  const listView = (
    <View>
      <ChipRow>
        {(['new', 'accepted', 'ready', 'completed'] as const).map((k) => (
          <Chip key={k} title={`${labels[k]} (${all.filter((o) => (k === 'completed' ? ['completed', 'cancelled', 'noshow'].includes(o.status) : o.status === k)).length})`} selected={seg === k} onPress={() => setSeg(k)} />
        ))}
      </ChipRow>
      <View style={{ flexDirection: L.row, gap: 8, marginTop: 10, alignItems: 'center' }}>
        <T size={14} color={C.sub}>{L.t('busy')}:</T>
        <Chip title={L.t('busyOff')} selected={!s.busyExtra} onPress={() => repo.setBusy(s.id, 0)} />
        <Chip title={L.t('busyPlus', { n: 15 })} selected={s.busyExtra === 15} onPress={() => repo.setBusy(s.id, 15)} />
        <Chip title={L.t('busyPlus', { n: 30 })} selected={s.busyExtra === 30} onPress={() => repo.setBusy(s.id, 30)} />
      </View>
      <Gap h={8} />
      {list.length ? list.map((o) => <OrderCard key={o.id} o={o} selected={sel === o.id} onOpen={() => (app.wide ? setSel(o.id) : app.push('storeOrder', { orderId: o.id }))} />) : <Empty text={L.t('noneHere')} />}
    </View>
  );
  if (app.wide) {
    return (
      <View style={{ flex: 1, flexDirection: L.row }}>
        <View style={{ width: '45%', borderRightWidth: 1, borderColor: C.border }}>
          <Screen header={<Header title={L.t('allOrders')} />}>{listView}</Screen>
        </View>
        <View style={{ flex: 1 }}>{sel ? <OrderDetail key={sel} params={{ orderId: sel }} /> : <Empty text={L.t('noneHere')} icon="receipt" />}</View>
      </View>
    );
  }
  return <Screen header={<Header title={L.t('allOrders')} />}>{listView}</Screen>;
}

/** Calendar: day or week; one column per barber. Tap an empty slot to block it; tap a booking to open it. */
export function StoreCalendar(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const s = useMyStore();
  const [view, setView] = useState<'day' | 'week'>('day');
  const [day, setDay] = useState(dayKey(clockNow()));
  const [blockOpen, setBlockOpen] = useState<null | { staffId?: string; time?: string }>(null);
  const days = useMemo(() => Array.from({ length: 14 }).map((_, i) => dayKey(clockNow() + i * 86400000)), []);
  if (!s) return null;
  const team = s.staff.filter((x) => !x.removed);
  const hours = storeDay(s, day);
  const from = Math.min(...(hours.ranges.length ? hours.ranges.map((r) => r.from) : [9 * 60]));
  const to = Math.max(...(hours.ranges.length ? hours.ranges.map((r) => r.to) : [22 * 60]));
  const slots: number[] = [];
  for (let m = from; m < to; m += 30) slots.push(m);
  const at = (staffId: string, m: number) => db.orders.find((o) => o.storeId === s.id && o.booking && o.booking.staffId === staffId && o.booking.day === day && o.status !== 'cancelled' && toMin(o.booking.time) <= m && m < toMin(o.booking.time) + o.booking.minutes);
  const colW = app.wide ? 180 : 96;
  return (
    <Screen header={<Header title={L.t('tCalendar')} right={<Btn small title={L.t('blockTimeBtn')} onPress={() => setBlockOpen({})} />} />}>
      <Segments items={[{ id: 'day', title: L.t('dayView') }, { id: 'week', title: L.t('weekView') }]} value={view} onChange={(v) => setView(v as any)} />
      <Gap h={10} />
      <ChipRow>
        {days.map((d) => <Chip key={d} minW={70} title={`${dayKeyLabel(d, L.lang)} ${Number(d.slice(8))}`} selected={day === d} onPress={() => { setDay(d); setView('day'); }} />)}
      </ChipRow>
      <Gap h={10} />
      {view === 'week' ? (
        days.slice(0, 7).map((d) => {
          const list = db.orders.filter((o) => o.storeId === s.id && o.booking?.day === d && o.status !== 'cancelled').sort((a, b) => a.booking!.time.localeCompare(b.booking!.time));
          return (
            <Pressable key={d} onPress={() => { setDay(d); setView('day'); }} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
              <T size={15} w="b">{dayKeyLabel(d, L.lang)} {Number(d.slice(8))} · {list.length}</T>
              <T size={13} color={C.sub}>{list.map((o) => `${o.booking!.time} ${staffName(team.find((x) => x.id === o.booking!.staffId), L.lang)}`).join(' · ') || '—'}</T>
            </Pressable>
          );
        })
      ) : hours.closed ? (
        <Notice text={L.t('closedDay')} />
      ) : (
        <View style={{ flexDirection: L.row }}>
          <View style={{ width: 62 }}>
            <View style={{ height: 36 }} />
            {slots.map((m) => <View key={m} style={{ height: 44, justifyContent: 'center' }}><T size={12} color={C.sub} center>{timeLabel(hhmm(m), L.lang)}</T></View>)}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }}>
            <View style={{ flexDirection: L.row }}>
              {team.map((st) => (
                <View key={st.id} style={{ width: colW, marginHorizontal: 3 }}>
                  <View style={{ height: 36, justifyContent: 'center' }}><T size={14} w="b" center>{staffName(st, L.lang)}</T></View>
                  {slots.map((m) => {
                    const o = at(st.id, m);
                    const free = !o && staffFree(db, s, st, day, m, 30);
                    const first = o && toMin(o.booking!.time) === m;
                    return (
                      <Pressable key={m} onPress={() => (o ? app.push('storeOrder', { orderId: o.id }) : free ? setBlockOpen({ staffId: st.id, time: hhmm(m) }) : null)}
                        style={{ height: 42, marginBottom: 2, borderRadius: 6, padding: 4, backgroundColor: o ? (o.kind === 'block' ? C.notice : C.selBg) : free ? C.card : '#ECEBE3', borderWidth: 1, borderColor: o ? C.primary : C.border }}>
                        {first ? <T size={11} w="s" lh={14}>{o!.kind === 'block' ? L.t('phoneBooking') : orderTitle(o!, L)}</T> : null}
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      )}
      <BlockSheet open={!!blockOpen} preset={blockOpen ?? {}} day={day} onClose={() => setBlockOpen(null)} />
    </Screen>
  );
}

/** Quick block for phone calls: barber → tap time → Done (3 taps). Duration filled in. Name, phone and note optional. */
export function BlockSheet({ open, preset, day, onClose }: { open: boolean; preset: { staffId?: string; time?: string }; day: string; onClose: () => void }) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const s = useMyStore();
  const [staffId, setStaffId] = useState<string | undefined>(preset.staffId);
  const [time, setTime] = useState<string | undefined>(preset.time);
  const [info, setInfo] = useState('');
  React.useEffect(() => {
    setStaffId(preset.staffId);
    setTime(preset.time);
    setInfo('');
  }, [open, preset.staffId, preset.time]);
  if (!s) return null;
  const st = s.staff.find((x) => x.id === staffId);
  const minutes = s.products.find((p) => p.kind === 'service')?.minutes ?? 30;
  const h = storeDay(s, day);
  const times: string[] = [];
  if (st) h.ranges.forEach((r) => { for (let m = r.from; m + minutes <= r.to; m += 15) if (staffFree(db, s, st, day, m, minutes)) times.push(hhmm(m)); });
  const done = () => {
    if (!staffId || !time) return;
    const [name, phone, ...note] = info.split(',').map((x) => x.trim());
    const id = repo.blockTime(s.id, staffId, day, time, minutes, { name: name || undefined, phone: phone || undefined, note: note.join(', ') || L.t('phoneBooking') });
    onClose();
    if (id) app.toast(L.t('blockSaved'), { ms: 5000, action: { label: L.t('undo'), onPress: () => repo.deleteBlock(id) } });
  };
  return (
    <Sheet visible={open} onClose={onClose}>
      <T size={20} w="b">{L.t('blockTimeBtn')} · {dayKeyLabel(day, L.lang)}</T>
      <T size={15} w="s" style={{ marginTop: 12, marginBottom: 8 }}>{L.t('blockWho')}</T>
      <ChipRow>{s.staff.filter((x) => !x.removed && !x.paused).map((x) => <Chip key={x.id} title={staffName(x, L.lang)} selected={staffId === x.id} onPress={() => { setStaffId(x.id); setTime(undefined); }} />)}</ChipRow>
      {st ? (
        <>
          <T size={15} w="s" style={{ marginTop: 12, marginBottom: 8 }}>{L.t('blockWhen')} · {L.t('minutes', { n: minutes })}</T>
          <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8 }}>
            {times.slice(0, 40).map((t) => <Chip key={t} title={timeLabel(t, L.lang)} selected={time === t} onPress={() => setTime(t)} style={{ width: '23%' }} />)}
          </View>
        </>
      ) : null}
      <Field style={{ marginTop: 12 }} label={L.t('customerOptional')} value={info} onChangeText={setInfo} placeholder="Abu Saleh, 0555 111 222, note" />
      <Btn title={L.t('done')} disabled={!staffId || !time} style={{ marginTop: 14 }} onPress={done} />
    </Sheet>
  );
}
(BlockSheet as any).isSheet = true;

export function StoreMore(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const s = useMyStore();
  const item = (icon: IconName, title: string, screen: string) => (
    <Pressable key={screen} onPress={() => app.push(screen)} style={{ flexDirection: L.row, alignItems: 'center', gap: 12, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: C.border }}>
      <Icon name={icon} />
      <View style={{ flex: 1 }}><T size={16} w="s">{title}</T></View>
      <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />
    </Pressable>
  );
  return (
    <Screen header={<Header title={L.t('tMore')} sub={s ? L.tr(s.name) : ''} />}>
      {s && s.sells !== 'products' ? item('user', L.t('staff'), 'staff') : null}
      {item('clock', L.t('openingHours'), 'hours')}
      {item('store', L.t('storePage'), 'storePageEdit')}
      {item('chat', L.t('reviewsLbl'), 'storeReviews')}
      {item('chart', L.t('salesStatements'), 'storeSales')}
      {item('tag', L.t('discounts'), 'offers')}
      {item('settings', L.t('settingsLbl'), 'storeSettings')}
      <Gap h={18} />
      <Btn v="outline" title={L.t('backToUser')} onPress={() => { app.setSession({ role: 'user' }); app.resetTo(firstTab('user')); }} />
    </Screen>
  );
}

export const _x = [Card, storeAccepting, PAD];
