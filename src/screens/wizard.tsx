import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Icon } from '../ui/Icon';
import { StoreTermsBody } from './terms';
import { WeekEditor } from './hours';
import { useApp, useL } from '../core/ctx';
import { repo, staffName, useDB } from '../data/repo';
import type { DayHours, StoreType } from '../data/types';
import { WEEKDAYS_SHORT } from '../i18n';
import { C } from '../theme';
import { Btn, Card, Chip, ChipRow, Field, Header, LinkBtn, Notice, Pic, Screen, SwitchRow, T } from '../ui/kit';
import { StoreFormFields } from './owner2';
import type { ScreenProps } from './registry';
import { PhotoSheet } from './shared';

const TYPES: StoreType[] = ['bakery', 'cafe', 'restaurant', 'barber', 'home', 'shop', 'other'];
const STEPS = 9;
const AREA_PINS: Record<string, { lat: number; lng: number }> = { umluj: { lat: 25.05, lng: 37.27 }, rsi: { lat: 25.63, lng: 36.55 }, wajh: { lat: 26.23, lng: 36.47 }, amaala: { lat: 26.85, lng: 35.99 } };

/** "Add my store": step by step with a progress bar. One store per account. Visible to customers only after Admin approves. */
export function Wizard(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = db.users.find((u) => u.id === app.session.userId);
  const s = me?.storeId ? db.stores.find((x) => x.id === me.storeId) : undefined;
  const [step, setStep] = useState(s?.wizardStep ?? 1);
  const [pick, setPick] = useState<null | 'logo' | 'cover' | 'licence'>(null);
  const [agree, setAgree] = useState({ fee: false, refunds: false, terms: false });
  const [f, setF] = useState(() => (s ? { nameEn: s.name.en, nameAr: s.name.ar, aboutEn: s.about.en, aboutAr: s.about.ar, location: s.locationText, phone: s.phone, whatsapp: s.whatsapp ?? '', area: s.area, pickup: s.pickup, delivery: s.delivery, fee: String(s.deliveryFee), min: String(s.minOrder), prep: String(s.prepMinutes), areas: s.deliveryAreas } : null));
  if (!s || !f) return null;
  const set = (p: any) => setF({ ...f, ...p });
  const persist = (nextStep: number) => {
    repo.updateStore(s.id, {
      name: { en: f.nameEn, ar: f.nameAr }, about: { en: f.aboutEn, ar: f.aboutAr }, locationText: f.location, phone: f.phone, whatsapp: f.whatsapp || undefined, area: f.area,
      pickup: f.pickup, delivery: f.delivery, deliveryFee: Number(f.fee) || 0, minOrder: Number(f.min) || 0, prepMinutes: Number(f.prep) || 20, deliveryAreas: f.areas,
      wizardStep: nextStep,
    });
    setStep(nextStep);
  };
  const canNext = step === 2 ? !!(f.nameEn.trim() && f.nameAr.trim()) : step === 6 ? !!(s.licence.number && s.licence.expiry) : step === 7 ? !!(s.bank.name && s.bank.iban) : true;
  const submit = () => {
    persist(9);
    repo.submitStore(s.id);
    app.toast(L.t('storeSubmitted'));
    app.pop();
  };
  const titles = [L.t('wType'), L.t('wName'), L.t('wPlace'), L.t('wHours'), L.t('wDelivery'), L.t('wLicence'), L.t('wBank'), L.t('wFirst'), L.t('wPreview')];
  const statusText = s.status === 'changes' ? L.t('stChanges') : s.status === 'pending' ? L.t('stPending') : s.status === 'approved' ? L.t('stApproved') : s.status === 'suspended' ? L.t('stSuspended') : L.t('stDraft');
  return (
    <Screen header={<Header title={L.t('wizardTitle')} sub={`${step}/${STEPS} · ${statusText}`} />} footer={
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: L.row, gap: 10 }}>
          {step > 1 ? <Btn flex v="outline" title={L.t('back')} onPress={() => persist(step - 1)} /> : null}
          {step < STEPS ? <Btn flex title={L.t('next')} disabled={!canNext} onPress={() => persist(step + 1)} /> : <Btn flex title={L.t('submitStore')} disabled={s.status === 'pending'} onPress={() => (agree.terms ? submit() : app.toast(L.t('needStoreTerms')))} />}
        </View>
        <LinkBtn title={L.t('saveLater')} style={{ alignSelf: 'center' }} onPress={() => { persist(step); app.pop(); }} />
      </View>
    }>
      <View style={{ height: 8, backgroundColor: C.tab, borderRadius: 4, overflow: 'hidden', marginBottom: 14 }}>
        <View style={{ width: `${(step / STEPS) * 100}%`, height: 8, backgroundColor: C.primary }} />
      </View>
      {s.status === 'changes' && s.statusReason ? <Notice style={{ marginBottom: 12 }} title={L.t('stChanges')} text={s.statusReason} /> : null}
      <T size={22} w="b" style={{ marginBottom: 12 }}>{titles[step - 1]}</T>
      {step === 1 ? (
        <>
          <ChipRow>{TYPES.map((t) => <Chip key={t} title={L.t(('s' + t) as any)} selected={s.type === t} onPress={() => repo.updateStore(s.id, { type: t, sells: t === 'barber' || t === 'home' ? 'bookings' : s.sells })} />)}</ChipRow>
          <T size={15} w="s" style={{ marginTop: 16, marginBottom: 8 }}>{L.t('wSells')}</T>
          <View style={{ flexDirection: L.row, gap: 8 }}>
            <Chip style={{ flex: 1 }} title={L.t('sellsProducts')} selected={s.sells === 'products'} onPress={() => repo.updateStore(s.id, { sells: 'products' })} />
            <Chip style={{ flex: 1 }} title={L.t('sellsBookings')} selected={s.sells === 'bookings'} onPress={() => repo.updateStore(s.id, { sells: 'bookings' })} />
            <Chip style={{ flex: 1 }} title={L.t('sellsBoth')} selected={s.sells === 'both'} onPress={() => repo.updateStore(s.id, { sells: 'both' })} />
          </View>
        </>
      ) : null}
      {step === 2 ? <StoreFormFields s={s} f={f} set={set} onPick={setPick} part="name" /> : null}
      {step === 3 ? (
        <>
          <StoreFormFields s={s} f={f} set={set} onPick={setPick} part="place" />
          <View style={{ flexDirection: L.row, alignItems: 'center', gap: 10, marginTop: 12 }}>
            <Btn small v="outline" title={L.t('setPin')} onPress={() => repo.updateStore(s.id, { mapPin: AREA_PINS[f.area] })} />
            <T size={13} color={C.sub}>{s.mapPin ? `${L.t('pinSet')}: ${s.mapPin.lat}, ${s.mapPin.lng}` : L.t('mapPinOptional')}</T>
          </View>
        </>
      ) : null}
      {step === 4 ? (
        <>
          <WeekEditor value={s.week} onChange={(week: Record<number, DayHours>) => repo.updateStore(s.id, { week })} />
        </>
      ) : null}
      {step === 5 ? <StoreFormFields s={s} f={f} set={set} onPick={setPick} part="delivery" /> : null}
      {step === 6 ? (
        <>
          <View style={{ gap: 8 }}>
            {(['cr', 'freelance', 'home'] as const).map((t) => <Chip key={t} title={L.t(t === 'cr' ? 'licCr' : t === 'freelance' ? 'licFreelance' : 'licHome')} selected={s.licence.type === t} onPress={() => repo.updateStore(s.id, { licence: { ...s.licence, type: t } })} />)}
          </View>
          <Field style={{ marginTop: 12 }} label={L.t('licNumber')} value={s.licence.number} onChangeText={(t) => repo.updateStore(s.id, { licence: { ...s.licence, number: t } })} dir="ltr" />
          <Field style={{ marginTop: 10 }} label={L.t('licExpiry')} value={s.licence.expiry} onChangeText={(t) => repo.updateStore(s.id, { licence: { ...s.licence, expiry: t } })} dir="ltr" placeholder="2027-12-31" />
          <Field style={{ marginTop: 10 }} label={L.t('vatOptional')} value={s.licence.vat ?? ''} onChangeText={(t) => repo.updateStore(s.id, { licence: { ...s.licence, vat: t || undefined } })} dir="ltr" />
          <View style={{ flexDirection: L.row, alignItems: 'center', gap: 10, marginTop: 10 }}>
            <Btn small v="outline" title={L.t('licPhoto')} onPress={() => setPick('licence')} />
            {s.licence.photo ? <Pic pic={s.licence.photo} w={48} h={48} radius={6} /> : null}
          </View>
        </>
      ) : null}
      {step === 7 ? (
        <>
          <Field label={L.t('bankName')} value={s.bank.name} onChangeText={(t) => repo.updateStore(s.id, { bank: { ...s.bank, name: t, sample: false } })} />
          <Field style={{ marginTop: 10 }} label={L.t('iban')} value={s.bank.iban} onChangeText={(t) => repo.updateStore(s.id, { bank: { ...s.bank, iban: t.toUpperCase(), sample: false } })} dir="ltr" placeholder="SA00 0000 0000 0000 0000 0000" />
          {app.session.demo ? <Btn style={{ marginTop: 12 }} v="soft" title={L.t('useSampleBank')} onPress={() => repo.updateStore(s.id, { bank: { name: f.nameEn || 'Sample', iban: 'SA0000000000000000000000', sample: true }, licence: s.licence.number ? s.licence : { ...s.licence, number: '7000000000', expiry: '2027-12-31' } })} /> : null}
        </>
      ) : null}
      {step === 8 ? (
        <>
          {s.products.map((p) => <T key={p.id} size={15}>{`• ${L.tr(p.name)} · ${L.m(p.price)}`}</T>)}
          <Btn style={{ marginTop: 10 }} v="outline" title={L.t('addProduct')} onPress={() => app.push('productEdit', {})} />
          {s.sells !== 'products' ? (
            <>
              <T size={15} w="s" style={{ marginTop: 14 }}>{L.t('staff')}</T>
              {s.staff.filter((x) => !x.removed).map((x) => <T key={x.id} size={15}>{`• ${staffName(x, L.lang)}`}</T>)}
              <Btn style={{ marginTop: 10 }} v="outline" title={L.t('addStaff')} onPress={() => app.push('staffEdit', {})} />
            </>
          ) : null}
        </>
      ) : null}
      {step === 9 ? (
        <>
          <Card>
            <Pic pic={s.cover} w="100%" h={120} radius={10} />
            <T size={18} w="b" style={{ marginTop: 8 }}>{L.tr(s.name)}</T>
            <T size={14} color={C.sub}>{L.tr(s.about)}</T>
            <T size={13} color={C.sub}>{`${L.t(('s' + s.type) as any)} · ${s.products.length} ${L.t('tProducts')} · ${s.staff.length} ${L.t('staff')}`}</T>
          </Card>
          <T size={18} w="b" style={{ marginTop: 18, marginBottom: 8 }}>{L.t('storeTermsTitle')}</T>
          <Card><StoreTermsBody /></Card>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: agree.terms }} onPress={() => setAgree({ fee: !agree.terms, refunds: !agree.terms, terms: !agree.terms })} style={{ flexDirection: L.row, alignItems: 'center', gap: 12, marginTop: 14, minHeight: 54 }}>
            <View style={{ width: 28, height: 28, borderRadius: 7, borderWidth: 2, borderColor: C.primary, backgroundColor: agree.terms ? C.primary : C.card, alignItems: 'center', justifyContent: 'center' }}>
              {agree.terms ? <Icon name="check" size={18} color={C.white} stroke={2.8} /> : null}
            </View>
            <View style={{ flex: 1 }}><T size={16} w="s">{L.t('agreeStoreTerms')}</T></View>
          </Pressable>
        </>
      ) : null}
      <PhotoSheet store visible={!!pick} onClose={() => setPick(null)} onPicked={(ps) => { if (!ps[0]) return; if (pick === 'licence') repo.updateStore(s.id, { licence: { ...s.licence, photo: ps[0] } }); else repo.updateStore(s.id, pick === 'logo' ? { logo: ps[0] } : { cover: ps[0] }); }} max={1} />
    </Screen>
  );
}
