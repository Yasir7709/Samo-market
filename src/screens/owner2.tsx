import React, { useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { hhmm, repo, staffFree, storeStats, toMin, useDB } from '../data/repo';
import type { AreaId, DayHours, Range, Staff, StoreOrder } from '../data/types';
import { AREAS, dateLabel, dayKey, timeLabel, WEEKDAYS_SHORT } from '../i18n';
import { C } from '../theme';
import { Btn, Card, Chip, ChipRow, Empty, Field, Gap, Header, KV, MoneyCard, Notice, Pic, Screen, Segments, SwitchRow, T } from '../ui/kit';
import { Stars, TText } from './bits';
import { orderTitle } from './orders';
import { PinGate, useMyStore } from './owner';
import type { ScreenProps } from './registry';
import { PhotoSheet } from './shared';

const rangeText = (r: Range) => `${hhmm(r.from)}-${hhmm(r.to)}`;
const parseRanges = (s: string): Range[] => s.split(/[,،]/).map((x) => x.trim()).filter(Boolean).map((x) => {
  const [a, b] = x.split('-').map((y) => y.trim());
  return { from: toMin(a.length <= 2 ? `${a}:00` : a), to: toMin((b ?? '').length <= 2 ? `${b}:00` : b) };
}).filter((r) => !isNaN(r.from) && !isNaN(r.to) && r.to > r.from);

export function StaffList(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const s = useMyStore();
  if (!s) return null;
  return (
    <Screen header={<Header title={L.t('staff')} />} footer={<Btn title={L.t('addStaff')} onPress={() => app.push('staffEdit', {})} />}>
      {s.staff.filter((x) => !x.removed).map((st) => (
        <Pressable key={st.id} onPress={() => app.push('staffEdit', { staffId: st.id })} style={{ paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.border }}>
          <T size={16} w="b">{st.name}{st.paused ? ` · ${L.t('paused')}` : ''}</T>
          <T size={13} color={C.sub}>
            {st.daysOff.length ? `${L.t('daysOff')}: ${st.daysOff.map((d) => L.tr(WEEKDAYS_SHORT[d])).join(', ')}` : ''}
            {st.breaks.length ? ` · ${st.breaks.map(rangeText).join(', ')}` : ''}
          </T>
        </Pressable>
      ))}
    </Screen>
  );
}

/** Staff: name, photo, services, hours, breaks, weekly days off, holidays, pause or remove. Affected bookings must be moved or cancelled. */
export function StaffEdit({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const s = useMyStore();
  const existing = s?.staff.find((x) => x.id === params.staffId);
  const [st, setSt] = useState<Staff>(existing ?? { id: repo.newId('sf'), name: '', serviceIds: [], breaks: [], daysOff: [], holidays: [] });
  const [breaks, setBreaks] = useState(st.breaks.map(rangeText).join(', '));
  const [hol, setHol] = useState(st.holidays.join(', '));
  const [photoOpen, setPhotoOpen] = useState(false);
  const [affected, setAffected] = useState<StoreOrder[] | null>(null);
  if (!s) return null;
  const set = (p: Partial<Staff>) => setSt({ ...st, ...p });
  const next: Staff = { ...st, breaks: parseRanges(breaks), holidays: hol.split(/[,،\s]+/).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)) };
  const save = (remove = false) => {
    if (!next.name.trim()) return app.toast(L.t('needTitle'));
    const list = repo.affectedBookings(s.id, st.id, remove ? { remove: true } : { daysOff: next.daysOff.filter((d) => !existing?.daysOff.includes(d)), holidays: next.holidays.filter((d) => !existing?.holidays.includes(d)) });
    repo.upsertStaff(s.id, { ...next, removed: remove || undefined });
    if (list.length) return setAffected(list);
    app.toast(L.t('savedChanges'));
    app.pop();
  };
  const others = s.staff.filter((x) => x.id !== st.id && !x.removed && !x.paused);
  return (
    <Screen header={<Header title={existing ? next.name : L.t('addStaff')} />} footer={affected ? <Btn title={L.t('done')} onPress={app.pop} /> : (
      <View style={{ flexDirection: L.row, gap: 10 }}>
        {existing ? <Btn flex v="danger" title={L.t('removeStaff')} onPress={() => save(true)} /> : null}
        <Btn flex title={L.t('save')} onPress={() => save(false)} />
      </View>
    )}>
      {affected ? (
        <>
          <Notice title={L.t('affectedTitle')} />
          {db.orders.filter((o) => affected.some((a) => a.id === o.id)).map((o) => (
            <Card key={o.id} style={{ marginTop: 10 }}>
              <T size={15} w="s">{orderTitle(o, L)}</T>
              <T size={13} color={C.sub}>{o.booking!.day} · {timeLabel(o.booking!.time, L.lang)} · {s.staff.find((x) => x.id === o.booking!.staffId)?.name}</T>
              {o.booking!.staffId === st.id && o.status !== 'cancelled' ? (
                <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                  {others.filter((x) => staffFree(db, s, x, o.booking!.day, toMin(o.booking!.time), o.booking!.minutes, o.id)).map((x) => (
                    <Btn key={x.id} small title={L.t('moveTo', { n: x.name })} onPress={() => repo.moveBooking(o.id, x.id)} />
                  ))}
                  <Btn small v="outline" title={L.t('moveBooking')} onPress={() => app.push('storeOrder', { orderId: o.id })} />
                  <Btn small v="danger" title={L.t('cancelRefund')} onPress={() => repo.setOrderStatus(o.id, 'cancelled', L.t('removeStaff'))} />
                </View>
              ) : <T size={13} w="s" color={C.primary}>✓</T>}
            </Card>
          ))}
        </>
      ) : (
        <>
          <Pressable onPress={() => setPhotoOpen(true)} style={{ alignSelf: L.rtl ? 'flex-end' : 'flex-start' }}>
            {st.photo ? <Pic pic={st.photo} w={72} h={72} radius={36} /> : <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: C.tab, alignItems: 'center', justifyContent: 'center' }}><T size={12} color={C.sub} center>{L.t('photo')}</T></View>}
          </Pressable>
          <Field style={{ marginTop: 12 }} label={L.t('staffName')} value={st.name} onChangeText={(t) => set({ name: t })} />
          <T size={15} w="s" style={{ marginTop: 14, marginBottom: 8 }}>{L.t('services')}</T>
          <ChipRow>
            <Chip title={L.t('everyone')} selected={!st.serviceIds.length} onPress={() => set({ serviceIds: [] })} />
            {s.products.filter((p) => p.kind === 'service').map((p) => (
              <Chip key={p.id} title={L.tr(p.name)} selected={st.serviceIds.includes(p.id)} onPress={() => set({ serviceIds: st.serviceIds.includes(p.id) ? st.serviceIds.filter((x) => x !== p.id) : [...st.serviceIds, p.id] })} />
            ))}
          </ChipRow>
          <T size={15} w="s" style={{ marginTop: 14, marginBottom: 8 }}>{L.t('daysOff')}</T>
          <ChipRow>
            {WEEKDAYS_SHORT.map((d, i) => <Chip key={i} title={L.tr(d)} selected={st.daysOff.includes(i)} onPress={() => set({ daysOff: st.daysOff.includes(i) ? st.daysOff.filter((x) => x !== i) : [...st.daysOff, i] })} />)}
          </ChipRow>
          <Field style={{ marginTop: 14 }} label={L.t('breaks')} value={breaks} onChangeText={setBreaks} dir="ltr" placeholder="14:00-14:30" />
          <Field style={{ marginTop: 12 }} label={`${L.t('holidays')} (YYYY-MM-DD)`} value={hol} onChangeText={setHol} dir="ltr" />
          <View style={{ marginTop: 12 }}><SwitchRow title={L.t('pause')} on={!!st.paused} onChange={(v) => set({ paused: v })} /></View>
        </>
      )}
      <PhotoSheet store visible={photoOpen} onClose={() => setPhotoOpen(false)} onPicked={(ps) => ps[0] && set({ photo: ps[0] })} max={1} />
    </Screen>
  );
}

/** Opening hours per day (split hours like "9-13, 16-23", closed days), Ramadan hours and holidays. */
export function HoursEdit(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const s = useMyStore();
  const [ramadan, setRamadan] = useState(!!s?.ramadanOn);
  const [txt, setTxt] = useState<Record<number, string>>(() => Object.fromEntries(Array.from({ length: 7 }).map((_, d) => [d, s?.week[d]?.closed ? '' : (s?.week[d]?.ranges ?? []).map(rangeText).join(', ')])));
  const [rtxt, setRtxt] = useState<Record<number, string>>(() => Object.fromEntries(Array.from({ length: 7 }).map((_, d) => [d, (s?.ramadan?.[d]?.ranges ?? [{ from: 20 * 60, to: 23 * 60 + 59 }]).map(rangeText).join(', ')])));
  const [hol, setHol] = useState((s?.holidays ?? []).join(', '));
  if (!s) return null;
  const toWeek = (m: Record<number, string>) => Object.fromEntries(Object.entries(m).map(([d, v]) => [Number(d), (v.trim() ? { ranges: parseRanges(v) } : { closed: true, ranges: [] }) as DayHours]));
  const save = () => {
    repo.updateStore(s.id, { week: toWeek(txt), ramadan: toWeek(rtxt), ramadanOn: ramadan, holidays: hol.split(/[,،\s]+/).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)) });
    app.toast(L.t('savedChanges'));
    app.pop();
  };
  return (
    <Screen header={<Header title={L.t('openingHours')} />} footer={<Btn title={L.t('save')} onPress={save} />}>
      <T size={13} color={C.sub} style={{ marginBottom: 8 }}>{`${L.t('addBreak')}: 09:00-13:00, 16:00-23:00 · ${L.t('closedDay')}: ''`}</T>
      {WEEKDAYS_SHORT.map((d, i) => (
        <Field key={i} style={{ marginTop: 8 }} label={L.tr(d)} value={txt[i]} onChangeText={(v) => setTxt({ ...txt, [i]: v })} dir="ltr" placeholder={L.t('closedDay')} />
      ))}
      <View style={{ marginTop: 16 }}><SwitchRow title={L.t('ramadanHours')} on={ramadan} onChange={setRamadan} /></View>
      {ramadan ? WEEKDAYS_SHORT.map((d, i) => <Field key={'r' + i} style={{ marginTop: 8 }} label={`${L.tr(d)} · ${L.t('ramadanHours')}`} value={rtxt[i]} onChangeText={(v) => setRtxt({ ...rtxt, [i]: v })} dir="ltr" />) : null}
      <Field style={{ marginTop: 16 }} label={`${L.t('holidays')} (YYYY-MM-DD)`} value={hol} onChangeText={setHol} dir="ltr" />
    </Screen>
  );
}

export function StorePageEdit(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const s = useMyStore();
  const [f, setF] = useState(() => (s ? { nameEn: s.name.en, nameAr: s.name.ar, aboutEn: s.about.en, aboutAr: s.about.ar, location: s.locationText, phone: s.phone, whatsapp: s.whatsapp ?? '', area: s.area, pickup: s.pickup, delivery: s.delivery, fee: String(s.deliveryFee), min: String(s.minOrder), prep: String(s.prepMinutes), areas: s.deliveryAreas } : null));
  const [pick, setPick] = useState<null | 'logo' | 'cover'>(null);
  if (!s || !f) return null;
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  const save = () => {
    repo.updateStore(s.id, {
      name: { en: f.nameEn, ar: f.nameAr }, about: { en: f.aboutEn, ar: f.aboutAr }, locationText: f.location, phone: f.phone, whatsapp: f.whatsapp || undefined, area: f.area,
      pickup: f.pickup, delivery: f.delivery, deliveryFee: Number(f.fee) || 0, minOrder: Number(f.min) || 0, prepMinutes: Number(f.prep) || 20, deliveryAreas: f.areas,
    });
    app.toast(L.t('savedChanges'));
    app.pop();
  };
  return (
    <Screen header={<Header title={L.t('storePage')} />} footer={<Btn title={L.t('save')} onPress={save} />}>
      <StoreFormFields s={s} f={f} set={set} onPick={setPick} />
      <PhotoSheet store visible={!!pick} onClose={() => setPick(null)} onPicked={(ps) => { if (ps[0]) repo.updateStore(s.id, pick === 'logo' ? { logo: ps[0] } : { cover: ps[0] }); }} max={1} />
    </Screen>
  );
}

export function StoreFormFields({ s, f, set, onPick, part = 'all' }: { s: any; f: any; set: (p: any) => void; onPick: (k: 'logo' | 'cover') => void; part?: 'all' | 'name' | 'place' | 'delivery' }) {
  const L = useL();
  return (
    <View>
      {part === 'all' || part === 'name' ? (
        <>
          <View style={{ flexDirection: L.row, gap: 12, alignItems: 'center' }}>
            <Pressable onPress={() => onPick('logo')} style={{ alignItems: 'center' }}>
              {s.logo ? <Pic pic={s.logo} w={64} h={64} radius={32} /> : <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: C.tab, alignItems: 'center', justifyContent: 'center' }}><T size={12} color={C.sub} center>{L.t('logo')}</T></View>}
            </Pressable>
            <Pressable onPress={() => onPick('cover')} style={{ flex: 1 }}><Pic pic={s.cover} w="100%" h={90} radius={10} /><T size={12} color={C.sub} center>{L.t('cover')}</T></Pressable>
          </View>
          <Field style={{ marginTop: 12 }} label={L.t('nameEnStore')} value={f.nameEn} onChangeText={(t: string) => set({ nameEn: t })} dir="ltr" />
          <Field style={{ marginTop: 10 }} label={L.t('nameArStore')} value={f.nameAr} onChangeText={(t: string) => set({ nameAr: t })} dir="rtl" />
          <Field style={{ marginTop: 10 }} label={L.t('aboutEn')} value={f.aboutEn} onChangeText={(t: string) => set({ aboutEn: t })} multiline dir="ltr" />
          <Field style={{ marginTop: 10 }} label={L.t('aboutAr')} value={f.aboutAr} onChangeText={(t: string) => set({ aboutAr: t })} multiline dir="rtl" />
        </>
      ) : null}
      {part === 'all' || part === 'place' ? (
        <>
          <T size={15} w="s" style={{ marginTop: 14, marginBottom: 8 }}>{L.t('myArea')}</T>
          <ChipRow>{AREAS.map((a) => <Chip key={a.id} title={L.tr(a.short)} selected={f.area === a.id} onPress={() => set({ area: a.id })} />)}</ChipRow>
          <Field style={{ marginTop: 10 }} label={L.t('locationText')} value={f.location} onChangeText={(t: string) => set({ location: t })} />
          <Field style={{ marginTop: 10 }} label={L.t('phone')} value={f.phone} onChangeText={(t: string) => set({ phone: t })} keyboardType="phone-pad" dir="ltr" />
          <Field style={{ marginTop: 10 }} label={L.t('whatsapp')} value={f.whatsapp} onChangeText={(t: string) => set({ whatsapp: t })} keyboardType="phone-pad" dir="ltr" />
        </>
      ) : null}
      {part === 'all' || part === 'delivery' ? (
        <>
          <View style={{ marginTop: 12 }}><SwitchRow title={L.t('pickupToo')} on={f.pickup} onChange={(v) => set({ pickup: v })} /></View>
          <SwitchRow title={L.t('storeDeliveryToo')} on={f.delivery} onChange={(v) => set({ delivery: v })} />
          {f.delivery ? (
            <>
              <T size={15} w="s" style={{ marginTop: 8, marginBottom: 8 }}>{L.t('deliveryAreas')}</T>
              <ChipRow>{AREAS.map((a) => <Chip key={a.id} title={L.tr(a.short)} selected={f.areas.includes(a.id)} onPress={() => set({ areas: f.areas.includes(a.id) ? f.areas.filter((x: AreaId) => x !== a.id) : [...f.areas, a.id] })} />)}</ChipRow>
              <Field style={{ marginTop: 10 }} label={L.t('deliveryFeeLbl')} value={f.fee} onChangeText={(t: string) => set({ fee: t.replace(/\D/g, '') })} keyboardType="number-pad" dir="ltr" />
            </>
          ) : null}
          <Field style={{ marginTop: 10 }} label={L.t('minOrderLbl')} value={f.min} onChangeText={(t: string) => set({ min: t.replace(/\D/g, '') })} keyboardType="number-pad" dir="ltr" />
          <Field style={{ marginTop: 10 }} label={L.t('prepTime')} value={f.prep} onChangeText={(t: string) => set({ prep: t.replace(/\D/g, '') })} keyboardType="number-pad" dir="ltr" />
        </>
      ) : null}
    </View>
  );
}

export function StoreReviews(_: ScreenProps) {
  const L = useL();
  const db = useDB();
  const s = useMyStore();
  const [reply, setReply] = useState<Record<string, string>>({});
  if (!s) return null;
  const list = db.reviews.filter((r) => r.target === 'store' && r.targetId === s.id);
  return (
    <Screen header={<Header title={L.t('reviewsLbl')} />}>
      {list.length ? list.map((r) => (
        <Card key={r.id} style={{ marginBottom: 12 }}>
          <Stars value={r.stars} size={18} />
          <TText t={r.text} size={15} />
          <T size={12} color={C.sub}>{repo.user(r.byUserId)?.name} · {dateLabel(r.at, L.lang)}</T>
          {r.reply ? <T size={14} color={C.primary} style={{ marginTop: 6 }}>{`↳ ${r.reply.text}`}</T> : (
            <View style={{ flexDirection: L.row, gap: 8, marginTop: 8, alignItems: 'flex-end' }}>
              <Field style={{ flex: 1 }} value={reply[r.id] ?? ''} onChangeText={(t) => setReply({ ...reply, [r.id]: t })} placeholder={L.t('reply')} />
              <Btn small title={L.t('reply')} onPress={() => reply[r.id]?.trim() && repo.replyReview(r.id, reply[r.id].trim())} />
            </View>
          )}
        </Card>
      )) : <Empty text={L.t('noneHere')} />}
    </Screen>
  );
}

/** Sales: day, week, month; best sellers, busiest hours, refunds, 10% fee, amount to receive, payouts, shareable statement. */
export function StoreSales(_: ScreenProps) {
  const L = useL();
  const db = useDB();
  const s = useMyStore();
  const [period, setPeriod] = useState<'1' | '7' | '30'>('7');
  if (!s) return null;
  const st = storeStats(db, s.id, Number(period));
  const share = () => {
    const text = `${L.tr(s.name)} · ${L.t('salesStatements')} (${period === '1' ? L.t('periodDay') : period === '7' ? L.t('periodWeek') : L.t('periodMonth')})\n${L.t('salesLbl')}: ${L.m(st.sales)}\n${L.t('appFee5', { r: L.pct(db.settings.storeFee) })}: ${L.m(-st.fees)}\n${L.t('receiveLbl')}: ${L.m(st.receive)}\n${L.t('refundsLbl')}: ${st.refunds} (${L.m(st.refundAmount)})`;
    Share.share({ message: text }).catch(() => {});
  };
  return (
    <PinGate>
      <Screen header={<Header title={L.t('salesStatements')} />} footer={<Btn v="outline" title={L.t('shareStatement')} onPress={share} />}>
        <Segments items={[{ id: '1', title: L.t('periodDay') }, { id: '7', title: L.t('periodWeek') }, { id: '30', title: L.t('periodMonth') }]} value={period} onChange={(v) => setPeriod(v as any)} />
        <Gap h={12} />
        <MoneyCard label={L.t('receiveLbl')} amount={L.m(st.receive)} rows={[
          { k: L.t('salesLbl'), v: L.m(st.sales) },
          { k: L.t('appFee5', { r: L.pct(db.settings.storeFee) }), v: L.m(-st.fees) },
          { k: L.t('refundsLbl'), v: `${st.refunds} · ${L.m(st.refundAmount)}` },
        ]} />
        <T size={17} w="b" style={{ marginTop: 18 }}>{L.t('bestSellers')}</T>
        {st.best.length ? st.best.map((b, i) => <KV key={i} k={L.tr(b.name)} v={`× ${b.qty}`} />) : <T color={C.sub}>—</T>}
        <T size={17} w="b" style={{ marginTop: 18 }}>{L.t('busiestHours')}</T>
        {st.busiest.length ? st.busiest.map((b) => <KV key={b.hour} k={timeLabel(`${b.hour}:00`, L.lang)} v={`${b.n}`} />) : <T color={C.sub}>—</T>}
        <T size={17} w="b" style={{ marginTop: 18 }}>{L.t('payoutHistory')}</T>
        {[1, 2].map((w) => <KV key={w} k={`${dateLabel(Date.now() - w * 7 * 86400000, L.lang)} · ${s.bank.sample ? L.t('demoOnly') : s.bank.iban.slice(-4)}`} v={L.m(storeStats(db, s.id, 7 * (w + 1)).receive - storeStats(db, s.id, 7 * w).receive)} sub />)}
      </Screen>
    </PinGate>
  );
}

export function Offers(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const s = useMyStore();
  const [title, setTitle] = useState('');
  const [pct, setPct] = useState('10');
  const [until, setUntil] = useState('');
  if (!s) return null;
  return (
    <Screen header={<Header title={L.t('offers')} />}>
      {s.offers.map((o) => (
        <Card key={o.id} style={{ marginBottom: 10 }}>
          <View style={{ flexDirection: L.row, alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <T size={16} w="s">{L.tr(o.title)}</T>
              <T size={13} color={C.sub}>{o.percent}%{o.until ? ` · ${o.until}` : ''}</T>
            </View>
            <SwitchRow title="" on={o.active} onChange={(v) => repo.upsertOffer(s.id, { ...o, active: v })} />
          </View>
        </Card>
      ))}
      <T size={17} w="b" style={{ marginTop: 12 }}>{L.t('newOffer')}</T>
      <Field style={{ marginTop: 8 }} value={title} onChangeText={setTitle} placeholder="10% off cakes" />
      <View style={{ flexDirection: L.row, gap: 10, marginTop: 8 }}>
        <Field style={{ flex: 1 }} label={L.t('percentOff')} value={pct} onChangeText={(t) => setPct(t.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" dir="ltr" />
        <Field style={{ flex: 1 }} label={L.t('until')} value={until} onChangeText={setUntil} dir="ltr" placeholder={dayKey(Date.now() + 7 * 86400000)} />
      </View>
      <Btn style={{ marginTop: 12 }} title={L.t('save')} disabled={!title.trim() || !Number(pct)} onPress={() => { repo.upsertOffer(s.id, { id: repo.newId('of'), title: { en: title, ar: title }, percent: Number(pct), until: /^\d{4}-\d{2}-\d{2}$/.test(until) ? until : undefined, active: true }); setTitle(''); app.toast(L.t('savedChanges')); }} />
    </Screen>
  );
}

/** Settings: temporarily closed (with return date), cancellation time, sounds, owner PIN, tablet mode, bank account. */
export function StoreSettings(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const s = useMyStore();
  const [until, setUntil] = useState(s?.tempClosed?.until ?? '');
  const [pin, setPin] = useState(s?.ownerPin ?? '1234');
  const [bank, setBank] = useState(s ? { name: s.bank.name, iban: s.bank.iban } : { name: '', iban: '' });
  if (!s) return null;
  return (
    <PinGate>
      <Screen header={<Header title={L.t('settingsLbl')} />}>
        <Card>
          <SwitchRow title={L.t('tempClosedSwitch')} on={!!s.tempClosed} onChange={(v) => repo.setTempClosed(s.id, v ? { until: /^\d{4}-\d{2}-\d{2}$/.test(until) ? until : undefined } : null)} />
          {s.tempClosed ? <Field label={L.t('returnDate')} value={until} onChangeText={(t) => { setUntil(t); if (/^\d{4}-\d{2}-\d{2}$/.test(t)) repo.setTempClosed(s.id, { until: t }); }} dir="ltr" /> : null}
        </Card>
        <Card style={{ marginTop: 12 }}>
          <T size={15} w="s">{L.t('cancelTime')}</T>
          <ChipRow pad={16}>{[1, 2, 3, 6, 12, 24].map((h) => <Chip key={h} title={L.t('hours', { n: h })} selected={s.cancelHours === h} onPress={() => repo.updateStore(s.id, { cancelHours: h })} />)}</ChipRow>
        </Card>
        <Card style={{ marginTop: 12 }}>
          <SwitchRow title={L.t('storeSounds')} on={s.sounds} onChange={(v) => repo.updateStore(s.id, { sounds: v })} />
          <SwitchRow title={L.t('tabletMode')} sub={L.t('tabletModeSub')} on={!!app.session.tablet} onChange={(v) => app.setSession({ tablet: v, pinUntil: 0 })} />
        </Card>
        <Card style={{ marginTop: 12 }}>
          <Field label={L.t('ownerPin')} value={pin} onChangeText={(t) => setPin(t.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" dir="ltr" />
          <Btn small style={{ marginTop: 8 }} title={L.t('save')} disabled={pin.length !== 4} onPress={() => { repo.updateStore(s.id, { ownerPin: pin }); app.toast(L.t('savedChanges')); }} />
        </Card>
        <Card style={{ marginTop: 12 }}>
          <T size={15} w="s">{L.t('wBank')}</T>
          <Field style={{ marginTop: 8 }} label={L.t('bankName')} value={bank.name} onChangeText={(t) => setBank({ ...bank, name: t })} />
          <Field style={{ marginTop: 8 }} label={L.t('iban')} value={bank.iban} onChangeText={(t) => setBank({ ...bank, iban: t.toUpperCase() })} dir="ltr" />
          <Btn small style={{ marginTop: 8 }} title={L.t('save')} onPress={() => { repo.updateStore(s.id, { bank: { ...bank, sample: false } }); app.toast(L.t('savedChanges')); }} />
        </Card>
      </Screen>
    </PinGate>
  );
}
