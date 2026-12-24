/**
 * Store → More → Discounts: % or SAR off, on one product or many, with start and end dates.
 * Needs the Ministry of Commerce discount licence (number, photo, dates); Admin approves it before it shows.
 * Before saving the store sees: SAR 50 − 20% = SAR 40 · app 10%: 4 · you receive 36.
 */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { clockNow } from '../core/clock';
import { useApp, useL } from '../core/ctx';
import { discountExample } from '../data/discounts';
import { repo, useDB } from '../data/repo';
import type { Discount, Store } from '../data/types';
import { cleanPriceInput, dateLabel, dayKey, parsePrice } from '../i18n';
import { C } from '../theme';
import { Btn, Card, Chip, ChipRow, Field, Header, Notice, Pic, Screen, T } from '../ui/kit';
import { Pill } from './bits';
import { DateField, DateSheet } from './datepick';
import { useMyStore } from './owner';
import type { ScreenProps } from './registry';
import { PhotoSheet } from './shared';

const dk = (k: string, lang: 'en' | 'ar') => {
  const [y, m, d] = k.split('-').map(Number);
  return `${dateLabel(new Date(y, m - 1, d).getTime(), lang)} ${y}`;
};

export function discountStatus(x: Discount, L: ReturnType<typeof useL>) {
  const today = dayKey(clockNow());
  if (x.status === 'pending') return { text: L.t('discWaiting'), tone: 'notice' as const };
  if (x.status === 'rejected') return { text: L.t('discRejected', { r: x.reason ?? '' }), tone: 'brown' as const };
  if (x.end < today) return { text: L.t('discEnded'), tone: 'gray' as const };
  return { text: L.t('discActive'), tone: 'olive' as const };
}

export function StoreDiscounts(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const s = useMyStore();
  const today = dayKey(clockNow());
  const [kind, setKind] = useState<'pct' | 'sar'>('pct');
  const [value, setValue] = useState('20');
  const [ids, setIds] = useState<string[]>([]);
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(dayKey(clockNow() + 7 * 86400000));
  const [lic, setLic] = useState({ number: '', photo: '', from: today, to: dayKey(clockNow() + 7 * 86400000) });
  const [date, setDate] = useState<null | 'start' | 'end' | 'from' | 'to'>(null);
  const [photo, setPhoto] = useState(false);
  if (!s) return null;
  const v = parsePrice(value);
  const products = s.products.filter((p) => !ids.length || ids.includes(p.id));
  const sample = products[0];
  const ex = sample ? discountExample(sample.salePrice ?? sample.price, { kind, value: v }, db.settings.storeFee) : null;
  const ok = v > 0 && (kind === 'sar' || v < 100) && lic.number.trim().length >= 3 && !!lic.photo && start <= end && lic.from <= start && end <= lic.to;
  const save = async () => {
    if (!ok) return app.toast(L.t('discNeed'));
    repo.submitDiscount(s.id, { kind, value: v, productIds: ids, start, end, licence: { number: lic.number.trim(), photo: lic.photo, from: lic.from, to: lic.to } });
    app.toast(L.t('discSent'), { ms: 5000 });
    setLic({ ...lic, number: '', photo: '' });
  };
  const val = date === 'start' ? start : date === 'end' ? end : date === 'from' ? lic.from : lic.to;
  return (
    <Screen header={<Header title={L.t('discounts')} sub={L.tr(s.name)} />} footer={<Btn title={L.t('save')} onPress={save} />}>
      {(s.discounts ?? []).map((x) => {
        const st = discountStatus(x, L);
        return (
          <Card key={x.id} style={{ marginBottom: 10 }}>
            <T size={16} w="b">{`${x.kind === 'pct' ? x.value + '%' : L.m(x.value)} · ${x.productIds.length ? x.productIds.map((id) => L.tr(s.products.find((p) => p.id === id)?.name)).join(', ') : L.t('allProducts')}`}</T>
            <T size={13} color={C.sub}>{`${dk(x.start, L.lang)} → ${dk(x.end, L.lang)} · ${L.t('licenceValid', { n: x.licence.number, a: dk(x.licence.from, L.lang), b: dk(x.licence.to, L.lang) })}`}</T>
            <Pill text={st.text} tone={st.tone} />
          </Card>
        );
      })}
      <T size={18} w="b" style={{ marginTop: 8 }}>{L.t('newDiscount')}</T>
      <View style={{ flexDirection: L.row, gap: 10, marginTop: 10 }}>
        <Chip title={L.t('discPct')} selected={kind === 'pct'} onPress={() => setKind('pct')} style={{ flex: 1 }} />
        <Chip title={L.t('discSar')} selected={kind === 'sar'} onPress={() => setKind('sar')} style={{ flex: 1 }} />
      </View>
      <Field style={{ marginTop: 10 }} label={L.t('discValue')} value={value} onChangeText={(t) => setValue(cleanPriceInput(t))} keyboardType="decimal-pad" dir="ltr" suffix={kind === 'pct' ? '%' : L.t('riyals')} />
      <T size={15} w="s" style={{ marginTop: 12, marginBottom: 8 }}>{L.t('discProducts')}</T>
      <ChipRow>
        <Chip title={L.t('allProducts')} selected={!ids.length} onPress={() => setIds([])} />
        {s.products.map((p) => <Chip key={p.id} title={L.tr(p.name)} selected={ids.includes(p.id)} onPress={() => setIds(ids.includes(p.id) ? ids.filter((x) => x !== p.id) : [...ids, p.id])} />)}
      </ChipRow>
      <View style={{ flexDirection: L.row, gap: 10, marginTop: 12 }}>
        <View style={{ flex: 1 }}><DateField label={L.t('discStart')} value={start} onPress={() => setDate('start')} /></View>
        <View style={{ flex: 1 }}><DateField label={L.t('discEnd')} value={end} onPress={() => setDate('end')} error={end < start ? ' ' : undefined} /></View>
      </View>
      {ex && v > 0 ? (
        <Notice style={{ marginTop: 14 }} title={`${L.tr(sample!.name)}`} text={`${L.t('discExample', { a: L.m(ex.price), d: kind === 'pct' ? v + '%' : L.m(v), b: L.m(ex.final), f: L.m(ex.fee), r: L.m(ex.receive) })}\n${L.t('discYouPay')}`} />
      ) : null}
      <T size={18} w="b" style={{ marginTop: 18 }}>{L.t('discLicence')}</T>
      <Field style={{ marginTop: 8 }} label={L.t('discLicenceNo')} value={lic.number} onChangeText={(t) => setLic({ ...lic, number: t })} dir="ltr" />
      <T size={14} w="s" style={{ marginTop: 10, marginBottom: 6 }}>{L.t('discLicencePhoto')}</T>
      <Pressable onPress={() => setPhoto(true)} style={{ alignSelf: L.rtl ? 'flex-end' : 'flex-start' }}>
        {lic.photo ? <Pic pic={lic.photo} w={120} h={90} radius={10} /> : <View style={{ width: 120, height: 90, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: lic.photo ? C.primary : C.brown, alignItems: 'center', justifyContent: 'center' }}><T size={12} w="s" color={C.brown} center>{L.t('needFile')}</T></View>}
      </Pressable>
      <View style={{ flexDirection: L.row, gap: 10, marginTop: 12 }}>
        <View style={{ flex: 1 }}><DateField label={L.t('fromLbl')} value={lic.from} onPress={() => setDate('from')} error={lic.from > start ? ' ' : undefined} /></View>
        <View style={{ flex: 1 }}><DateField label={L.t('toLbl')} value={lic.to} onPress={() => setDate('to')} error={lic.to < end ? ' ' : undefined} /></View>
      </View>
      {!ok ? <T size={13} w="s" color={C.brown} style={{ marginTop: 8 }}>{L.t('discNeed')}</T> : null}
      <T size={12} color={C.sub} style={{ marginTop: 8 }}>{L.t('noRealDocs')}</T>
      <DateSheet open={!!date} title={date === 'start' ? L.t('discStart') : date === 'end' ? L.t('discEnd') : date === 'from' ? L.t('fromLbl') : L.t('toLbl')} value={val} minKey={date === 'start' || date === 'from' ? undefined : today} years={2} onClose={() => setDate(null)} onPick={(k) => {
        if (date === 'start') setStart(k);
        else if (date === 'end') setEnd(k);
        else if (date === 'from') setLic({ ...lic, from: k });
        else setLic({ ...lic, to: k });
      }} />
      <PhotoSheet store visible={photo} onClose={() => setPhoto(false)} onPicked={(ps) => ps[0] && setLic({ ...lic, photo: ps[0] })} max={1} />
    </Screen>
  );
}

/** Admin: discounts waiting for approval, with the licence to open. */
export function DiscountReview({ stores }: { stores: Store[] }) {
  const app = useApp();
  const L = useL();
  const me = app.session.userId!;
  const [reason, setReason] = useState<Record<string, string>>({});
  const waiting = stores.flatMap((s) => (s.discounts ?? []).filter((x) => x.status === 'pending').map((x) => ({ s, x })));
  if (!waiting.length) return null;
  return (
    <View style={{ marginBottom: 14 }}>
      <T size={18} w="b" style={{ marginBottom: 8 }}>{L.t('discountsWaiting')}</T>
      {waiting.map(({ s, x }) => (
        <Card key={x.id} style={{ marginBottom: 10 }}>
          <T size={16} w="b">{`${L.tr(s.name)} · ${x.kind === 'pct' ? x.value + '%' : L.m(x.value)}`}</T>
          <T size={13} color={C.sub}>{`${dk(x.start, L.lang)} → ${dk(x.end, L.lang)}`}</T>
          <Pressable onPress={() => x.licence.photo && app.viewPhotos([x.licence.photo])} style={{ flexDirection: L.row, gap: 10, alignItems: 'center', marginTop: 8 }}>
            {x.licence.photo ? <Pic pic={x.licence.photo} w={90} h={70} radius={8} /> : null}
            <T size={13}>{L.t('licenceValid', { n: x.licence.number, a: dk(x.licence.from, L.lang), b: dk(x.licence.to, L.lang) })}</T>
          </Pressable>
          <Field style={{ marginTop: 8 }} value={reason[x.id] ?? ''} onChangeText={(t) => setReason({ ...reason, [x.id]: t })} placeholder={L.t('reasonPh')} />
          <View style={{ flexDirection: L.row, gap: 8, marginTop: 8 }}>
            <Btn flex small v="outline" title={L.t('rejectStore')} disabled={!reason[x.id]} onPress={async () => { if (await app.confirm({ title: L.t('rejectStore'), text: reason[x.id], yes: L.t('yesReject'), danger: true })) repo.adminDecideDiscount(me, s.id, x.id, false, reason[x.id]); }} />
            <Btn flex small title={L.t('yesApprove')} onPress={async () => { if (await app.confirm({ title: L.t('approve'), text: L.t('licenceValid', { n: x.licence.number, a: dk(x.licence.from, L.lang), b: dk(x.licence.to, L.lang) }), yes: L.t('yesApprove') })) repo.adminDecideDiscount(me, s.id, x.id, true); }} />
          </View>
        </Card>
      ))}
    </View>
  );
}
