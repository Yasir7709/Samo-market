/**
 * The sign-in page: app icon, "Village Marketplace", "Welcome", then full-width pill buttons of the same size, each with
 * its mark on the start side and the text centred: Continue with Apple (black), Google (white, thin border),
 * Facebook (blue), email (olive). Below: "By continuing, you agree to our Terms of Use and Privacy Policy",
 * the language button and Contact us. Right to left in Arabic.
 *
 * Apple, Google and Facebook each have their own ON/OFF switch (SIGN_IN_WITH in src/config/server.ts), all OFF now;
 * a button is hidden while OFF. Demo mode shows all of them.
 * After Apple, Google or Facebook: a short page (first name, phone, area, the 18+/Terms box, email if missing).
 */
import React, { useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { SIGN_IN_WITH } from '../config/server';
import { useApp, useL } from '../core/ctx';
import { firstTab } from '../core/Shell';
import { isServer } from '../data/mode';
import { repo } from '../data/repo';
import { completeProfile, myProfileMissing } from '../data/server/actions';
import { sb } from '../data/server/client';
import { signInWithProvider, signOut } from '../data/server/auth';
import { DEFAULT_COUNTRY, normalizePhone } from '../data/phone';
import { hasContactInfo } from '../data/contact';
import type { AreaId } from '../data/types';
import { AREAS } from '../i18n';
import { TERMS_VERSION } from '../terms';
import { C, PAD } from '../theme';
import { AppleLogo, FacebookLogo, GoogleLogo, MailMark } from '../ui/BrandLogos';
import { Btn, Choice, Field, Header, Screen, T } from '../ui/kit';
import { PhoneField, phoneMessage } from '../ui/PhoneField';
import { AgreeBox, LangRow } from './auth';
import type { ScreenProps } from './registry';

const ICON = require('../../assets/brand/app-icon.png');
type Provider = 'apple' | 'google' | 'facebook';

/** All buttons share the tallest height (a label that needs two lines on a small phone or with larger text makes them all taller). */
function PillBtn({ title, bg, fg, border, mark, onPress, busy, h, onH }: { title: string; bg: string; fg: string; border?: string; mark: React.ReactNode; onPress: () => void; busy?: boolean; h: number; onH: (n: number) => void }) {
  const L = useL();
  const narrow = useApp().width < 360;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={busy ? undefined : onPress} style={({ pressed }) => ({ height: Math.max(54, h), borderRadius: 27, backgroundColor: bg, borderWidth: border ? 1 : 0, borderColor: border, justifyContent: 'center', paddingHorizontal: narrow ? 46 : 52, paddingVertical: 6, opacity: pressed || busy ? 0.85 : 1, alignSelf: 'stretch' })}>
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, [L.rtl ? 'right' : 'left']: narrow ? 16 : 20, width: 24, alignItems: 'center', justifyContent: 'center' } as any}>{mark}</View>
      <View onLayout={(e) => onH(e.nativeEvent.layout.height + 16)}><T size={narrow ? 15 : 16} w="s" color={fg} center>{title}</T></View>
    </Pressable>
  );
}

export function SignInHome(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const demo = !isServer();
  const [busy, setBusy] = useState<Provider | null>(null);
  const on = (p: Provider) => demo || SIGN_IN_WITH[p];
  const [h, setH] = useState(54);
  const eq = { h, onH: (n: number) => setH((old) => Math.max(old, Math.ceil(n))) };
  const go = async (p: Provider) => {
    // Demo: shows the short page that opens after the first sign-in with this account.
    if (demo) return app.push('completeProfile', { demo: '1', provider: p });
    setBusy(p);
    const r = await signInWithProvider(p);
    setBusy(null);
    if (!r.ok) app.toast(L.t(r.kind === 'offline' ? 'sOffline' : 'sError'));
  };
  return (
    <Screen pad={false} footer={<View><LangRow /></View>}>
      <View style={{ paddingHorizontal: PAD, paddingTop: 36, alignItems: 'center' }}>
        <Image source={ICON} style={{ width: 88, height: 88, borderRadius: 20 }} accessibilityIgnoresInvertColors />
        <T size={24} w="b" center style={{ marginTop: 16 }}>{L.t('appName')}</T>
        <T size={18} color={C.sub} center style={{ marginTop: 4 }}>{L.t('siWelcome')}</T>
        <View style={{ alignSelf: 'stretch', gap: 12, marginTop: 30 }}>
          {on('apple') ? <PillBtn title={L.t('siApple')} bg="#000000" fg="#FFFFFF" mark={<AppleLogo size={20} />} busy={busy === 'apple'} onPress={() => go('apple')} {...eq} /> : null}
          {on('google') ? <PillBtn title={L.t('siGoogle')} bg="#FFFFFF" fg="#1F1F1F" border="#747775" mark={<GoogleLogo size={20} />} busy={busy === 'google'} onPress={() => go('google')} {...eq} /> : null}
          {on('facebook') ? <PillBtn title={L.t('siFacebook')} bg="#1877F2" fg="#FFFFFF" mark={<FacebookLogo size={22} />} busy={busy === 'facebook'} onPress={() => go('facebook')} {...eq} /> : null}
          <PillBtn title={L.t('siEmail')} bg={C.primary} fg={C.white} mark={<MailMark size={22} />} onPress={() => app.push('emailAuth')} {...eq} />
        </View>
        <View style={{ marginTop: 22, alignItems: 'center' }}>
          <T size={13} color={C.sub} center lh={20}>{L.t('siAgree')}</T>
          <View style={{ flexDirection: L.row, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 4 }}>
            <Pressable onPress={() => app.push('terms')} hitSlop={8}><T size={13} w="s" color={C.primary} style={{ textDecorationLine: 'underline' }}>{L.t('siTerms')}</T></Pressable>
            <T size={13} color={C.sub}>{L.t('siAnd')}</T>
            <Pressable onPress={() => app.push('privacy')} hitSlop={8}><T size={13} w="s" color={C.primary} style={{ textDecorationLine: 'underline' }}>{L.t('siPrivacy')}</T></Pressable>
          </View>
        </View>
        <Pressable onPress={() => app.push('contactUs')} hitSlop={8} style={{ marginTop: 18, paddingVertical: 6 }}>
          <T size={15} w="s" color={C.primary} center>{L.t('cContactUs')}</T>
        </Pressable>
      </View>
    </Screen>
  );
}

/**
 * After Apple, Google or Facebook: everything still needed, on one short page. Phone and email are both required;
 * nobody can post, message, make offers or hold items before this is finished (the server checks too).
 */
export function CompleteProfile({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const demo = params.demo === '1' || !isServer();
  const me = app.session.userId ? repo.user(app.session.userId) : undefined;
  const [name, setName] = useState(me?.name ?? '');
  const [area, setArea] = useState<AreaId>(me?.area ?? app.session.area);
  const [phone, setPhone] = useState('');
  const [cc, setCc] = useState(DEFAULT_COUNTRY);
  const [email, setEmail] = useState('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [phoneErr, setPhoneErr] = useState<'missing' | 'invalid' | 'used' | null>(null);
  const [sentTo, setSentTo] = useState('');
  const needEmail = demo ? params.provider === 'facebook' : !me?.email;
  const nameContact = hasContactInfo(name);
  const emailOk = !needEmail || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  const save = async () => {
    if (busy) return;
    if (!name.trim()) return setErr(L.t('cpNameMissing'));
    if (nameContact) return setErr(L.t('pNoContact'));
    const p = normalizePhone(phone, cc);
    if (!p.e164) return setPhoneErr(p.error === 'empty' ? 'missing' : 'invalid');
    setErr('');
    if (demo) {
      if (repo.findUserByPhone(p.e164)) return setPhoneErr('used');
      const id = repo.createUser(email.trim() || `${params.provider ?? 'apple'}-user@example.com`, area, name.trim(), TERMS_VERSION, p.e164);
      app.setSession({ userId: id, role: 'user', area, seen: repo.get().notices.map((n) => n.id) });
      return app.resetTo(firstTab('user'));
    }
    setBusy(true);
    const r = await completeProfile({ firstName: name, area, phone: p.e164, terms: TERMS_VERSION, email: needEmail ? email : undefined });
    setBusy(false);
    if (r === 'phone_used' || r === 'phone_invalid') return setPhoneErr(r === 'phone_used' ? 'used' : 'invalid');
    if (r === 'name_contact') return setErr(L.t('pNoContact'));
    if (r === 'name_missing') return setErr(L.t('cpNameMissing'));
    if (r === 'email_sent') return setSentTo(email.trim());
    if (r !== 'ok') return setErr(L.t(r === 'offline' ? 'sOffline' : 'sError'));
    app.setSession({ area });
    app.pop();
  };
  // After the email link was opened: check again and continue.
  const checkAgain = async () => {
    setBusy(true);
    await sb().auth.refreshSession().catch(() => {});
    const m = await myProfileMissing();
    setBusy(false);
    if (m && !m.length) app.pop();
    else app.toast(L.t('cpEmailSent', { e: sentTo }));
  };
  return (
    <Screen header={<Header title={L.t('cpTitle')} onBack={demo ? undefined : () => signOut()} />} footer={sentTo ? <Btn title={L.t('continue')} busy={busy} onPress={checkAgain} /> : <Btn title={L.t('cpSave')} busy={busy} disabled={!agree || !name.trim() || !phone.trim() || !emailOk} onPress={save} />}>
      <T size={15} color={C.sub} lh={22}>{L.t('cpSub')}</T>
      {demo ? <T size={13} color={C.brown} style={{ marginTop: 6 }}>{L.t('siDemoNote')}</T> : null}
      <Field style={{ marginTop: 16 }} label={L.t('sFirstName')} value={name} onChangeText={setName} maxLength={40} autoComplete="given-name" textContentType="givenName" />
      <T size={13} w={nameContact ? 's' : 'r'} color={nameContact ? C.brown : C.sub} style={{ marginTop: 6 }}>{nameContact ? L.t('pNoContact') : L.t('sFirstNameHint')}</T>
      <View style={{ marginTop: 16 }}><PhoneField value={phone} country={cc} onChange={(t, c) => { setPhone(t); setCc(c); setPhoneErr(null); }} error={phoneMessage(L, phoneErr)} /></View>
      {needEmail ? (
        <>
          <Field style={{ marginTop: 16 }} label={L.t('sEmail')} value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" textContentType="emailAddress" dir="ltr" maxLength={120} />
          <T size={13} color={C.sub} style={{ marginTop: 6 }}>{L.t('cpEmailHint')}</T>
        </>
      ) : null}
      <T size={15} w="s" style={{ marginTop: 18, marginBottom: 8 }}>{L.t('myArea')}</T>
      <View style={{ gap: 10 }}>
        {AREAS.map((a) => <Choice key={a.id} title={L.tr(a.name)} selected={a.id === area} onPress={() => setArea(a.id)} />)}
      </View>
      <View style={{ marginTop: 18 }}><AgreeBox on={agree} onChange={setAgree} /></View>
      {err ? <View style={{ backgroundColor: '#F3E3DA', borderRadius: 10, padding: 12, marginTop: 14 }}><T size={14} w="s" color={C.brown}>{err}</T></View> : null}
      {sentTo ? <View style={{ backgroundColor: C.selBg, borderRadius: 10, padding: 12, marginTop: 14 }}><T size={14} w="s">{L.t('cpEmailSent', { e: sentTo })}</T></View> : null}
    </Screen>
  );
}
