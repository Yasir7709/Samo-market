import React, { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { TextInput } from '../ui/TextBox';
import { useApp, useL } from '../core/ctx';
import { firstTab } from '../core/Shell';
import { storesOn } from '../config/features';
import { repo } from '../data/repo';
import { DEMO_ACCOUNTS } from '../data/seed';
import type { AreaId, Lang, Role } from '../data/types';
import { AREAS, normalizeDigits } from '../i18n';
import { TERMS_VERSION } from '../terms';
import { HelpEmail } from './mcontact';
import { PhoneField, phoneMessage } from '../ui/PhoneField';
import { DEFAULT_COUNTRY, normalizePhone } from '../data/phone';
import { hasContactInfo } from '../data/contact';
import { phoneRequired } from '../data/appSettings';
import { REFUND_RULES, TERMS } from '../strings';
import { C, PAD } from '../theme';
import { Btn, Choice, Field, Gap, Header, LinkBtn, Logo, Notice, Pic, Radio, Screen, SwitchRow, T } from '../ui/kit';
import type { ScreenProps } from './registry';
import { takeLoginReturn } from '../core/loginGate';

function PhotoStrip({ pics }: { pics: string[] }) {
  const L = useL();
  return (
    <View style={{ flexDirection: L.row, gap: 6, paddingHorizontal: 6, paddingTop: 6 }}>
      {pics.map((p, i) => (
        <View key={i} style={{ flex: 1 }}>
          <Pic pic={p} w="100%" h={122} radius={12} />
        </View>
      ))}
    </View>
  );
}

export function LangRow() {
  const app = useApp();
  const L = useL();
  const opts: { id: Lang; name: string }[] = [
    { id: 'ar', name: 'العربية' },
    { id: 'en', name: 'English' },
  ];
  return (
    <View style={{ flexDirection: L.row, justifyContent: 'center', gap: 24, paddingVertical: 14 }}>
      {opts.map((o) => (
        <Pressable key={o.id} onPress={() => app.setSession({ lang: o.id })} hitSlop={10}>
          <T size={16} w={app.session.lang === o.id ? 'b' : 'r'} color={app.session.lang === o.id ? C.primary : C.ink}>
            {o.name}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

/** Signs in to a demo account; owners and Admin open in their mode. */
export function useDemoLogin() {
  const app = useApp();
  return (id: string, mode?: Role) => {
    const u = repo.user(id)!;
    const role: Role = mode ?? (u.admin ? 'admin' : 'user');
    app.setSession({ userId: id, role, area: u.area, seen: repo.get().notices.map((n) => n.id) });
    app.resetTo(firstTab(role, app.session.tablet), takeLoginReturn());
  };
}

export function DemoAccounts() {
  // store owner accounts only while stores are open
  const app = useApp();
  const L = useL();
  const login = useDemoLogin();
  if (!app.session.demo) return null;
  return (
    <View>
      <T size={16} w="b">
        {L.t('demoAccounts')}
      </T>
      <T size={13} color={C.sub}>
        {L.t('demoAccountsHint')}
      </T>
      <View style={{ gap: 8, marginTop: 10 }}>
        {DEMO_ACCOUNTS.filter((a) => a.mode !== 'store' || storesOn(repo.get().settings)).map((a) => (
          <Choice key={a.id} title={L.tr(a.label)} selected={app.session.userId === a.id} onPress={() => login(a.id, a.mode)} style={{ minHeight: 48, paddingVertical: 8 }} />
        ))}
      </View>
    </View>
  );
}

const STRIP = ['art:sofa', 'art:cake', 'art:bike'];

export function Welcome(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const [email, setEmail] = useState('');
  const okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  const pushed = app.stack.length > 1;
  return (
    <Screen
      pad={false}
      header={pushed ? <Header title={L.t('siEmail')} /> : undefined}
      footer={
        <View>
          <Btn title={L.t('continue')} disabled={!okEmail} onPress={() => app.push('otp', { email: email.trim() })} />
          <LangRow />
        </View>
      }
    >
      {!pushed ? <PhotoStrip pics={STRIP} /> : null}
      <View style={{ paddingHorizontal: PAD, paddingTop: 24 }}>
        <Logo />
        <T size={28} w="b" style={{ marginTop: 18 }}>
          {L.t('welcomeTitle')}
        </T>
        <T size={16} color={C.sub} style={{ marginTop: 6 }}>
          {L.t('welcomeSub')}
        </T>
        <Gap h={22} />
        <Field label={L.t('sEmail')} value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" textContentType="emailAddress" dir="ltr" maxLength={120} />
        <T size={13} color={C.sub} style={{ marginTop: 6 }}>
          {L.t('phoneHint')}
        </T>
        <Gap h={24} />
        <DemoAccounts />
        <T size={15} w="b" style={{ marginTop: 20, marginBottom: 8 }}>{L.t('cContactUs')}</T>
        <HelpEmail />
      </View>
    </Screen>
  );
}

export function Otp({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const [code, setCode] = useState('');
  const ref = useRef<TextInput>(null);
  const verify = () => {
    if (code !== '123456') return app.toast(L.t('codeWrong'));
    const existing = repo.findUserByEmail(params.email ?? '');
    if (existing) {
      const role: Role = existing.admin ? 'admin' : 'user';
      app.setSession({ userId: existing.id, role, area: existing.area, seen: repo.get().notices.map((n) => n.id) });
      return app.resetTo(firstTab(role), takeLoginReturn());
    }
    app.setSession({ pendingPhone: params.email });
    app.push('signup');
  };
  return (
    <Screen header={<Header title="" />} footer={<Btn title={L.t('verify')} disabled={code.length !== 6} onPress={verify} />}>
      <T size={28} w="b">
        {L.t('codeTitle')}
      </T>
      <T size={16} color={C.sub} style={{ marginTop: 6 }}>
        {L.t('codeSub')} <T ltr size={16} w="s">{'‎' + (params.email ?? '') + '‎'}</T>
      </T>
      <Gap h={24} />
      <Pressable onPress={() => ref.current?.focus()} style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
        {Array.from({ length: 6 }).map((_, i) => (
          <View key={i} style={{ width: 46, height: 56, borderRadius: 10, backgroundColor: C.card, borderWidth: i === code.length ? 1.5 : 1, borderColor: i === code.length ? C.primary : C.border, alignItems: 'center', justifyContent: 'center' }}>
            <T size={24} w="b" center>
              {code[i] ?? ''}
            </T>
          </View>
        ))}
      </Pressable>
      <TextInput keyboardAppearance={C.dark ? 'dark' : 'light'} ref={ref} value={code} onChangeText={(s) => setCode(normalizeDigits(s).replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" autoFocus maxLength={6} textContentType="oneTimeCode" style={{ position: 'absolute', opacity: 0, height: 1, width: 1 }} />
      <Gap h={20} />
      {app.session.demo ? <Notice text={L.t('codeDemo')} /> : null}
    </Screen>
  );
}

/** After the code: name, area and the terms (with the refund rules). Everyone starts as a user; "Add my store" is in Me. */
export function Signup(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const [name, setName] = useState('');
  const [area, setArea] = useState<AreaId>(app.session.area);
  const [agree, setAgree] = useState(false);
  const [phone, setPhone] = useState('');
  const [cc, setCc] = useState(DEFAULT_COUNTRY);
  const [phoneErr, setPhoneErr] = useState<'missing' | 'invalid' | 'used' | null>(null);
  const nameContact = hasContactInfo(name);
  const finish = () => {
    if (nameContact) return;
    // Phone and email are both required; one account per number.
    const p = normalizePhone(phone, cc);
    if (!p.e164 && (phone.trim() || phoneRequired())) return setPhoneErr(p.error === 'empty' ? 'missing' : 'invalid');
    if (p.e164 && repo.findUserByPhone(p.e164)) return setPhoneErr('used');
    const id = repo.createUser(app.session.pendingPhone ?? 'new@example.com', area, name.trim(), TERMS_VERSION, p.e164 ?? '');
    app.setSession({ userId: id, role: 'user', area, pendingPhone: undefined, seen: repo.get().notices.map((n) => n.id) });
    app.resetTo('home', takeLoginReturn());
  };
  return (
    <Screen header={<Header title="" />} footer={<Btn title={L.t('continue')} disabled={!agree || !name.trim() || (phoneRequired() && !phone.trim())} onPress={finish} />}>
      <T size={28} w="b">
        {L.t('areaTitle')}
      </T>
      <Field style={{ marginTop: 18 }} label={L.t('yourName')} value={name} onChangeText={setName} maxLength={40} />
      {nameContact ? <T size={13} w="s" color={C.brown} style={{ marginTop: 6 }}>{L.t('pNoContact')}</T> : null}
      <View style={{ marginTop: 16 }}><PhoneField value={phone} country={cc} onChange={(t, c) => { setPhone(t); setCc(c); setPhoneErr(null); }} error={phoneMessage(L, phoneErr)} /></View>
      <T size={15} w="s" style={{ marginTop: 18, marginBottom: 8 }}>
        {L.t('myArea')}
      </T>
      <View style={{ gap: 10 }}>
        {AREAS.map((a) => (
          <Choice key={a.id} title={L.tr(a.name)} selected={a.id === area} onPress={() => setArea(a.id)} />
        ))}
      </View>
      <View style={{ marginTop: 18 }}>
        <AgreeBox on={agree} onChange={setAgree} />
      </View>
    </Screen>
  );
}

/** "I am 18 or older and I agree to the Terms and Privacy Policy", with a box to tick and links. */
export function AgreeBox({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  const app = useApp();
  const L = useL();
  return (
    <View style={{ flexDirection: L.row, alignItems: 'flex-start', gap: 12 }}>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => onChange(!on)} hitSlop={8} style={{ width: 26, height: 26, borderRadius: 6, borderWidth: 2, borderColor: C.primary, backgroundColor: on ? C.primary : C.card, alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
        {on ? <T size={16} w="b" color={C.onPrimary} center lh={20}>✓</T> : null}
      </Pressable>
      <View style={{ flex: 1 }}>
        <Pressable onPress={() => onChange(!on)}><T size={15} w="s" lh={22}>{L.t('tAgree18')}</T></Pressable>
        <View style={{ flexDirection: L.row, gap: 16 }}>
          <LinkBtn title={L.t('tTerms')} color={C.primary} onPress={() => app.push('terms')} />
          <LinkBtn title={L.t('tPrivacy')} color={C.primary} onPress={() => app.push('privacy')} />
        </View>
      </View>
    </View>
  );
}

export function Terms(_: ScreenProps) {
  const L = useL();
  return (
    <Screen header={<Header title={L.t('termsTitle')} />}>
      {TERMS.map((x, i) => (
        <T key={i} size={15} style={{ marginBottom: 10 }} lh={24}>
          {`${i + 1}. ${L.tr(x)}`}
        </T>
      ))}
      <T size={17} w="b" style={{ marginTop: 10, marginBottom: 8 }}>
        {L.t('refundsLbl')}
      </T>
      {REFUND_RULES.map((x, i) => (
        <T key={i} size={15} style={{ marginBottom: 10 }} lh={24}>
          {`• ${L.tr(x)}`}
        </T>
      ))}
    </Screen>
  );
}

export const _r = Radio;
