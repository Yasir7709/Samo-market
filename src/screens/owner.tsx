import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { firstTab } from '../core/Shell';
import { hhmm, isOpenNow, repo, staffFree, storeAccepting, storeDay, storeStats, toMin, useDB } from '../data/repo';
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
  if (!app.session.tablet || (app.session.pinUntil ?? 0) > Date.now()) return <>{children}</>;
  return (
    <Screen header={<Header title={L.t('ownerPin')} />} footer={<Btn title={L.t('continue')} disabled={pin.length !== 4} onPress={() => {
      if (pin === s?.ownerPin) app.setSession({ pinUntil: Date.now() + 10 * 60 * 1000 });
      else { app.toast(L.t('wrongPin')); setPin(''); }
    }} />}>
      <T size={20} w="b">{L.t('enterPin')}</T>
      <Field style={{ marginTop: 14 }} value={pin} onChangeText={(t) => setPin(t.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" big dir="ltr" autoFocus />
      {app.session.demo ? <T size={13} color={C.sub} style={{ marginTop: 8 }}>{L.t('pinHint')}</T> : null}
    </Screen>
  );
}

function OrderCard({ o, onOpen, selected }: { o: StoreOrder; onOpen: () => void; selected?: boolean }) {
  const L = useL();
  const action = o.status === 'new' ? { t: L.t('accept'), s: 'accepted' as const } : o.status === 'accepted' && !o.booking ? { t: L.t('markReady'), s: 'ready' as const } : o.status === 'ready' || (o.status === 'accepted' && o.booking) ? { t: L.t('markComplete'), s: 'completed' as const } : null;
  return (
    <Pressable onPress={onOpen} style={{ flexDirection: L.row, alignItems: 'center', gap: 12, padding: 10, borderRadius: 12, backgroundColor: selected ? C.selBg : 'transparent', borderBottomWidth: 1, borderBottomColor: C.border }}>
      <Pic pic={orderPic(o)} w={60} h={60} radius={10} />
      <View style={{ flex: 1 }}>
        <T size={16} w="s">{orderTitle(o, L)}</T>
        <T size={14} color={C.sub}>{orderLine(o, L)}</T>
        <StatusPill s={o.status} />
      </View>
      {action && o.kind !== 'block' ? <Btn small title={action.t} onPress={() => repo.setOrderStatus(o.id, action.s)} style={{ minWidth: 100, height: 48 }} /> : null}
    </Pressable>
  );
}

export function StoreToday(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const s = useMyStore();
  if (!s) return <Screen header={<Header title={L.t('tToday')} />}><Empty text={L.t('noneHere')} icon="store" /></Screen>;
  const today = dayKey(Date.now());
  const day = storeStats(db, s.id, 1);
  const week = storeStats(db, s.id, 7);
  const fresh = db.orders.filter((o) => o.storeId === s.id && o.status === 'new' && o.kind !== 'block');
  const bookings = db.orders.filter((o) => o.storeId === s.id && o.booking?.day === today && o.status !== 'cancelled').sort((a, b) => a.booking!.time.localeCompare(b.booking!.time));
  return (
    <Screen>
      <View style={{ flexDirection: L.row, alignItems: 'center', gap: 12, paddingTop: 14, marginBottom: 14 }}>
        <View style={{ flex: 1 }}>
          <T size={24} w="b">{L.tr(s.name)}</T>
          <T size={14} color={C.sub}>{L.t('listingFree')} · {storeStatusLine(s, L)}</T>
        </View>
        <View style={{ alignItems: 'center', gap: 4 }}>
          <Toggle on={!s.tempClosed} onChange={(v) => repo.setTempClosed(s.id, v ? null : {})} />
          <T size={12} w="s" color={!s.tempClosed ? C.primary : C.brown} center>{!s.tempClosed ? (isOpenNow(s) ? L.t('open') : L.t('closed')) : L.t('tempClosed')}</T>
        </View>
      </View>
      {s.status === 'suspended' ? <Notice style={{ marginBottom: 12 }} title={L.t('stSuspended')} text={s.statusReason} /> : null}
      <MoneyCard label={L.t('receiveWeek')} amount={L.m(week.receive)} rows={[
        { k: L.t('todaySales'), v: L.m(day.sales) },
        { k: L.t('salesLbl'), v: L.m(week.sales) },
        { k: L.t('appFee5', { r: L.pct(db.settings.storeFee) }), v: L.m(-week.fees) },
      ]} />
      <T size={18} w="b" style={{ marginTop: 22 }}>{L.t('newOrders')} {fresh.length ? `(${fresh.length})` : ''}</T>
      {fresh.length ? fresh.map((o) => <OrderCard key={o.id} o={o} onOpen={() => app.push('storeOrder', { orderId: o.id })} />) : <T color={C.sub} style={{ marginTop: 8 }}>{L.t('noNewOrders')}</T>}
      {s.sells !== 'products' ? (
        <>
          <T size={18} w="b" style={{ marginTop: 22 }}>{L.t('todayBookings')}</T>
          {s.staff.filter((st) => !st.removed).map((st) => {
            const mine = bookings.filter((o) => o.booking!.staffId === st.id);
            return (
              <View key={st.id} style={{ marginTop: 10 }}>
                <T size={15} w="b">{st.name}{st.paused ? ` · ${L.t('paused')}` : ''}</T>
                {mine.length ? mine.map((o) => (
                  <Pressable key={o.id} onPress={() => app.push('storeOrder', { orderId: o.id })} style={{ flexDirection: L.row, gap: 10, paddingVertical: 6 }}>
                    <T size={14} w="b" color={C.primary}>{timeLabel(o.booking!.time, L.lang)}</T>
                    <T size={14}>{orderTitle(o, L)}</T>
                  </Pressable>
                )) : <T size={13} color={C.sub}>—</T>}
              </View>
            );
          })}
        </>
      ) : null}
    </Screen>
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
  const [day, setDay] = useState(dayKey(Date.now()));
  const [blockOpen, setBlockOpen] = useState<null | { staffId?: string; time?: string }>(null);
  const days = useMemo(() => Array.from({ length: 14 }).map((_, i) => dayKey(Date.now() + i * 86400000)), []);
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
              <T size={13} color={C.sub}>{list.map((o) => `${o.booking!.time} ${team.find((x) => x.id === o.booking!.staffId)?.name ?? ''}`).join(' · ') || '—'}</T>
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
                  <View style={{ height: 36, justifyContent: 'center' }}><T size={14} w="b" center>{st.name}</T></View>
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
function BlockSheet({ open, preset, day, onClose }: { open: boolean; preset: { staffId?: string; time?: string }; day: string; onClose: () => void }) {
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
      <ChipRow>{s.staff.filter((x) => !x.removed && !x.paused).map((x) => <Chip key={x.id} title={x.name} selected={staffId === x.id} onPress={() => { setStaffId(x.id); setTime(undefined); }} />)}</ChipRow>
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

export function StoreProducts(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const s = useMyStore();
  if (!s) return null;
  const list = s.products.slice().sort((a, b) => a.order - b.order);
  const today = dayKey(Date.now());
  return (
    <PinGate>
      <Screen header={<Header title={L.t('tProducts')} sub={L.tr(s.name)} />} footer={<Btn title={L.t('addProduct')} onPress={() => app.push('productEdit', {})} />}>
        {list.map((p) => (
          <View key={p.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border, opacity: p.available ? 1 : 0.5 }}>
            <Pressable onPress={() => app.push('productEdit', { productId: p.id })} style={{ flexDirection: L.row, alignItems: 'center', gap: 12 }}>
              <Pic pic={p.pics[0]} w={64} h={64} radius={10} />
              <View style={{ flex: 1 }}>
                <T size={16} w="s">{L.tr(p.name)}</T>
                <T size={14} color={C.sub}>{L.m(p.salePrice ?? p.price)}{p.kind === 'service' ? ` · ${L.t('minutes', { n: p.minutes ?? 30 })}` : ''}{p.soldOutToday === today ? ` · ${L.t('soldOutToday')}` : ''}</T>
              </View>
              <Toggle on={p.available} onChange={(v) => repo.upsertProduct(s.id, { ...p, available: v })} />
            </Pressable>
            <View style={{ flexDirection: L.row, gap: 14, marginTop: 6, flexWrap: 'wrap' }}>
              {p.kind === 'product' ? <T size={13} w="s" color={C.primary} onPress={() => repo.upsertProduct(s.id, { ...p, soldOutToday: p.soldOutToday === today ? undefined : today })}>{L.t('soldOutToday')}</T> : null}
              <T size={13} w="s" color={C.primary} onPress={() => repo.duplicateProduct(s.id, p.id)}>{L.t('duplicate')}</T>
              <T size={13} w="s" color={C.primary} onPress={() => repo.moveProduct(s.id, p.id, -1)}>{L.t('moveUp')}</T>
              <T size={13} w="s" color={C.primary} onPress={() => repo.moveProduct(s.id, p.id, 1)}>{L.t('moveDown')}</T>
              <T size={13} w="s" color={C.brown} onPress={() => repo.deleteProduct(s.id, p.id)}>{L.t('delete')}</T>
            </View>
          </View>
        ))}
      </Screen>
    </PinGate>
  );
}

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
      {item('tag', L.t('offers'), 'offers')}
      {item('settings', L.t('settingsLbl'), 'storeSettings')}
      <Gap h={18} />
      <Btn v="outline" title={L.t('backToUser')} onPress={() => { app.setSession({ role: 'user' }); app.resetTo(firstTab('user')); }} />
    </Screen>
  );
}

/** Add/edit a product or service: up to 10 photos (reorder, pick main), names and descriptions in both languages, and more. */
export function ProductEdit({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const s = useMyStore();
  const existing = s?.products.find((p) => p.id === params.productId);
  const [p, setP] = useState<Product>(existing ?? {
    id: repo.newId('p'), name: { en: '', ar: '' }, description: { en: '', ar: '' }, price: 0, pics: [], kind: s?.sells === 'bookings' ? 'service' : 'product',
    available: true, order: s?.products.length ?? 0, minutes: 30, returnable: false, staffIds: [],
  });
  const [price, setPrice] = useState(existing ? String(existing.price) : '');
  const [sale, setSale] = useState(existing?.salePrice ? String(existing.salePrice) : '');
  const [opts, setOpts] = useState(existing?.options?.[0] ? `${existing.options[0].name.en}: ${existing.options[0].choices.map((c) => `${c.name.en} ${c.extra}`).join(', ')}` : '');
  const [photoOpen, setPhotoOpen] = useState(false);
  if (!s) return null;
  const set = (patch: Partial<Product>) => setP({ ...p, ...patch });
  const save = () => {
    const pr = parsePrice(price);
    if (!p.name.en.trim() || !p.name.ar.trim()) return app.toast(L.t('needTitle'));
    if (!(pr > 0)) return app.toast(L.t('needPrice'));
    if (!p.pics.length) return app.toast(L.t('needPhoto'));
    let options = p.options;
    if (opts.trim()) {
      const [label, rest] = opts.split(':');
      const choices = (rest ?? '').split(',').map((x) => x.trim()).filter(Boolean).map((x, i) => {
        const m = x.match(/^(.*?)(\d+(?:\.\d+)?)?$/);
        const n = (m?.[1] ?? x).trim();
        return { id: `c${i}`, name: { en: n, ar: n }, extra: Number(m?.[2] ?? 0) };
      });
      if (choices.length) options = [{ id: 'opt', name: { en: label.trim(), ar: label.trim() }, choices }];
    } else options = undefined;
    const sp = parsePrice(sale);
    repo.upsertProduct(s.id, { ...p, price: pr, salePrice: sp > 0 ? sp : undefined, options });
    app.toast(L.t('savedChanges'));
    app.pop();
  };
  const mainFirst = (i: number) => set({ pics: [p.pics[i], ...p.pics.filter((_, j) => j !== i)] });
  const move = (i: number, d: number) => {
    const a = p.pics.slice();
    const j = i + d;
    if (j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]];
    set({ pics: a });
  };
  return (
    <PinGate>
      <Screen header={<Header title={existing ? L.t('editProduct') : L.t('addProduct')} />} footer={<Btn title={L.t('save')} onPress={save} />}>
        <View style={{ flexDirection: L.row, gap: 10 }}>
          <Chip title={L.t('kindProduct')} selected={p.kind === 'product'} onPress={() => set({ kind: 'product' })} style={{ flex: 1 }} />
          <Chip title={L.t('kindService')} selected={p.kind === 'service'} onPress={() => set({ kind: 'service' })} style={{ flex: 1 }} />
        </View>
        <T size={15} w="s" style={{ marginTop: 16, marginBottom: 8 }}>{L.t('photosUpTo10')} · {p.pics.length}/10</T>
        <ChipRow>
          {p.pics.map((ph, i) => (
            <View key={ph + i} style={{ alignItems: 'center', gap: 4 }}>
              <Pressable onPress={() => app.viewPhotos(p.pics, i)}><Pic pic={ph} w={84} h={84} radius={10} /></Pressable>
              {i === 0 ? <Pill text={L.t('mainPhoto')} /> : <T size={12} w="s" color={C.primary} onPress={() => mainFirst(i)}>{L.t('makeMain')}</T>}
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <T size={13} w="b" color={C.primary} onPress={() => move(i, -1)}>‹</T>
                <T size={13} w="b" color={C.brown} onPress={() => set({ pics: p.pics.filter((_, j) => j !== i) })}>×</T>
                <T size={13} w="b" color={C.primary} onPress={() => move(i, 1)}>›</T>
              </View>
            </View>
          ))}
          {p.pics.length < 10 ? (
            <Pressable onPress={() => setPhotoOpen(true)} style={{ width: 84, height: 84, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.primary, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card }}>
              <Icon name="camera" size={22} color={C.primary} />
              <T size={12} w="s" color={C.primary} center>{L.t('addPhoto')}</T>
            </Pressable>
          ) : null}
        </ChipRow>
        <Field style={{ marginTop: 14 }} label={L.t('nameEn')} value={p.name.en} onChangeText={(t) => set({ name: { ...p.name, en: t } })} dir="ltr" />
        <Field style={{ marginTop: 12 }} label={L.t('nameAr')} value={p.name.ar} onChangeText={(t) => set({ name: { ...p.name, ar: t } })} dir="rtl" />
        <Field style={{ marginTop: 12 }} label={`${L.t('descriptionLbl')} (EN)`} value={p.description.en} onChangeText={(t) => set({ description: { ...p.description, en: t } })} multiline dir="ltr" />
        <Field style={{ marginTop: 12 }} label={`${L.t('descriptionLbl')} (ع)`} value={p.description.ar} onChangeText={(t) => set({ description: { ...p.description, ar: t } })} multiline dir="rtl" />
        <View style={{ flexDirection: L.row, gap: 10, marginTop: 12 }}>
          <Field style={{ flex: 1 }} label={L.t('priceSar')} value={price} onChangeText={(t) => setPrice(cleanPriceInput(t))} keyboardType="decimal-pad" dir="ltr" />
          <Field style={{ flex: 1 }} label={L.t('salePrice')} value={sale} onChangeText={(t) => setSale(cleanPriceInput(t))} keyboardType="decimal-pad" dir="ltr" />
        </View>
        {p.kind === 'service' ? (
          <>
            <Field style={{ marginTop: 12 }} label={L.t('durationMin')} value={String(p.minutes ?? 30)} onChangeText={(t) => set({ minutes: Number(t.replace(/\D/g, '')) || 30 })} keyboardType="number-pad" dir="ltr" />
            <T size={15} w="s" style={{ marginTop: 12, marginBottom: 8 }}>{L.t('whoCanDo')}</T>
            <ChipRow>
              <Chip title={L.t('everyone')} selected={!p.staffIds?.length} onPress={() => set({ staffIds: [] })} />
              {s.staff.filter((x) => !x.removed).map((x) => <Chip key={x.id} title={x.name} selected={!!p.staffIds?.includes(x.id)} onPress={() => set({ staffIds: p.staffIds?.includes(x.id) ? p.staffIds.filter((y) => y !== x.id) : [...(p.staffIds ?? []), x.id] })} />)}
            </ChipRow>
          </>
        ) : (
          <>
            <Field style={{ marginTop: 12 }} label={L.t('category')} value={p.category ?? ''} onChangeText={(t) => set({ category: t })} />
            <Field style={{ marginTop: 12 }} label={L.t('optionsLbl')} value={opts} onChangeText={setOpts} dir="ltr" />
            <Field style={{ marginTop: 12 }} label={L.t('ingredients')} value={L.tr(p.ingredients)} onChangeText={(t) => set({ ingredients: { en: t, ar: t } })} />
            <Field style={{ marginTop: 12 }} label={L.t('allergy')} value={L.tr(p.allergy)} onChangeText={(t) => set({ allergy: { en: t, ar: t } })} />
            <Field style={{ marginTop: 12 }} label={L.t('prepTime')} value={String(p.prepMinutes ?? '')} onChangeText={(t) => set({ prepMinutes: Number(t.replace(/\D/g, '')) || undefined })} keyboardType="number-pad" dir="ltr" />
            <Field style={{ marginTop: 12 }} label={L.t('stockOptional')} value={p.stock === undefined ? '' : String(p.stock)} onChangeText={(t) => set({ stock: t.trim() ? Number(t.replace(/\D/g, '')) : undefined })} keyboardType="number-pad" dir="ltr" />
            <View style={{ marginTop: 12 }}><SwitchRow title={L.t('canReturn')} on={!!p.returnable} onChange={(v) => set({ returnable: v })} /></View>
            {!p.returnable ? <Field label={L.t('noReturnWhy')} value={L.tr(p.noReturnReason)} onChangeText={(t) => set({ noReturnReason: { en: t, ar: t } })} /> : null}
          </>
        )}
        <View style={{ marginTop: 12 }}><SwitchRow title={L.t('available')} on={p.available} onChange={(v) => set({ available: v })} /></View>
        <PhotoSheet store visible={photoOpen} onClose={() => setPhotoOpen(false)} onPicked={(ps) => set({ pics: [...p.pics, ...ps].slice(0, 10) })} max={10 - p.pics.length} />
      </Screen>
    </PinGate>
  );
}

export const _x = [Card, storeAccepting, PAD];
