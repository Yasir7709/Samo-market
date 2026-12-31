/**
 * The sign-in page: app icon, "Village Marketplace", "Welcome", then full-width pill buttons of the same size, each with
 * its mark on the start side and the text centred: Continue with Apple (black in Light, white in Dark), Google (white, thin border),
 * Facebook (blue), email (olive). Below: "By continuing, you agree to our Terms of Use and Privacy Policy",
 * the language button and Contact us. Right to left in Arabic.
 *
 * Apple, Google and Facebook each have their own ON/OFF switch (SIGN_IN_WITH in src/config/server.ts): Apple ON (iPhone),
 * Google ON (iPhone and Android), Facebook OFF; a button is hidden while OFF. Demo mode shows all of them.
 * After Apple, Google or Facebook: a short page (first name, phone, area, the 18+/Terms box, email if missing).
 */
import React, { useEffect, useState } from 'react';
import { Image, Platform, Pressable, View } from 'react-native';
import { SIGN_IN_WITH } from '../config/server';
import { useApp, useL } from '../core/ctx';
import { desktopWeb } from '../core/desktop';
import { firstTab } from '../core/Shell';
import { isServer } from '../data/mode';
import { repo } from '../data/repo';
import { completeProfile, myProfileMissing } from '../data/server/actions';
import { sb } from '../data/server/client';
import { pendingSignup, signInWithProvider, signOut } from '../data/server/auth';
import { DEFAULT_COUNTRY, normalizePhone } from '../data/phone';
import { hasContactInfo } from '../data/contact';
import { phoneRequired } from '../data/appSettings';
import type { AreaId } from '../data/types';
import { AREAS } from '../i18n';
import { TERMS_VERSION } from '../terms';
import { C, PAD, useTheme } from '../theme';
import { AppleLogo, FacebookLogo, GoogleLogo, MailMark } from '../ui/BrandLogos';
import { Btn, Choice, Field, Header, Screen, T } from '../ui/kit';
import { PhoneField, phoneMessage } from '../ui/PhoneField';
import { AgreeBox, LangRow } from './auth';
import type { ScreenProps } from './registry';
import { takeLoginReturn } from '../core/loginGate';

const ICON = require('../../assets/brand/logo-256.png');
type Provider = 'apple' | 'google' | 'facebook';

/**
 * Apple's own "Continue with Apple" button on iPhone (Apple's rules), the same size as the others; a drawn one elsewhere.
 * Apple's official styles: BLACK in Light, WHITE in Dark. It follows the app's own Light / Dark / System setting (not
 * only the phone's) and changes at once: useTheme() redraws this page, and the new key makes Apple's button redraw too.
 */
function AppleBtn({ title, onPress, busy, h, onH }: { title: string; onPress: () => void; busy?: boolean; h: number; onH: (n: number) => void }) {
  useTheme();
  const dark = C.dark;
  if (Platform.OS === 'ios') {
    try {
      const Apple = require('expo-apple-authentication');
      return (
        <Apple.AppleAuthenticationButton
          key={dark ? 'apple-white' : 'apple-black'}
          buttonType={Apple.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={dark ? Apple.AppleAuthenticationButtonStyle.WHITE : Apple.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={27}
          style={{ height: Math.max(54, h), width: '100%', opacity: busy ? 0.6 : 1 }}
          onPress={busy ? () => {} : onPress}
        />
      );
    } catch {
      // fall back to the drawn button
    }
  }
  // The drawn button (other phones and the preview) follows the same rule: black in Light, white in Dark.
  return <PillBtn key={dark ? 'apple-white' : 'apple-black'} title={title} bg={dark ? '#FFFFFF' : '#000000'} fg={dark ? '#000000' : '#FFFFFF'} mark={<AppleLogo size={20} color={dark ? '#000000' : '#FFFFFF'} />} busy={busy} onPress={onPress} h={h} onH={onH} />;
}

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
  // Apple: shown on iPhone (the iPhone's own window). Demo mode shows every button.
  const on = (p: Provider) => demo || (p === 'apple' ? SIGN_IN_WITH.apple && Platform.OS === 'ios' : SIGN_IN_WITH[p]);
  const [pending, setPending] = useState<string | null>(null);
  useEffect(() => { if (!demo) pendingSignup().then(setPending); }, []);
  const [h, setH] = useState(54);
  const eq = { h, onH: (n: number) => setH((old) => Math.max(old, Math.ceil(n))) };
  const go = async (p: Provider) => {
    // Demo: shows the short page that opens after the first sign-in with this account.
    if (demo) return app.push('completeProfile', { demo: '1', provider: p });
    setBusy(p);
    const r = await signInWithProvider(p, L.lang);
    setBusy(null);
    // Closed by the person: back here quietly. No internet, or Google / Apple failing: a clear message.
    if (!r.ok && r.kind !== 'cancelled') app.toast(r.kind === 'offline' ? L.t('eOffline') : L.t('siProviderFailed', { p: p === 'google' ? 'Google' : p === 'apple' ? 'Apple' : 'Facebook' }), { ms: 5000 });
  };
  return (
    <Screen pad={false} scrollFooter={desktopWeb(app.width)} header={app.stack.length > 1 ? <Header title="" /> : undefined} footer={<View><LangRow /></View>}>
      <View style={{ paddingHorizontal: PAD, paddingTop: 36, alignItems: 'center' }}>
        <Image source={ICON} style={{ width: 88, height: 88 }} resizeMode="contain" accessibilityIgnoresInvertColors />
        <T size={24} w="b" center style={{ marginTop: 16 }}>{L.t('appName')}</T>
        <T size={18} color={C.sub} center style={{ marginTop: 4 }}>{L.t('siWelcome')}</T>
        <View style={{ alignSelf: 'stretch', gap: 12, marginTop: 30 }}>
          {pending ? (
            <Pressable onPress={() => app.push('verifyCode', { email: pending, type: 'signup' })} style={{ backgroundColor: C.selBg, borderRadius: 12, padding: 12 }}>
              <T size={15} w="b" color={C.primary}>{L.t('suContinue')}</T>
              <T size={13} color={C.sub}>{L.t('suContinueSub', { e: pending })}</T>
            </Pressable>
          ) : null}
          {on('apple') ? <AppleBtn title={L.t('siApple')} busy={busy === 'apple'} onPress={() => go('apple')} {...eq} /> : null}
          {/* Google's own button colours: light (white, #747775 border) and dark (#131314, #8E918F border), the official G. */}
          {on('google') ? <PillBtn title={L.t('siGoogle')} bg={C.dark ? '#131314' : '#FFFFFF'} fg={C.dark ? '#E3E3E3' : '#1F1F1F'} border={C.dark ? '#8E918F' : '#747775'} mark={<GoogleLogo size={20} />} busy={busy === 'google'} onPress={() => go('google')} {...eq} /> : null}
          {on('facebook') ? <PillBtn title={L.t('siFacebook')} bg="#1877F2" fg="#FFFFFF" mark={<FacebookLogo size={22} />} busy={busy === 'facebook'} onPress={() => go('facebook')} {...eq} /> : null}
          <PillBtn title={L.t('siEmail')} bg={C.btn} fg={C.white} mark={<MailMark size={22} />} onPress={() => app.push('emailAuth')} {...eq} />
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
 * After Apple, Google or Facebook: only what is still missing, on one short page (the server's my_profile_missing decides):
 * the first name and email only if the provider did not give them (Google gives both), the area, the 18+/Terms box, and
 * the phone, which stays optional unless phone_required is on. Nobody can post, message, make offers or hold items before
 * this is finished (the server checks too).
 */
export function CompleteProfile({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const demo = params.demo === '1' || !isServer();
  const me = app.session.userId ? repo.user(app.session.userId) : undefined;
  const [name, setName] = useState(me?.name ?? '');
  // What the server says is still missing (null while loading: then the account data on the phone decides).
  const [missing, setMissing] = useState<string[] | null>(null);
  useEffect(() => {
    if (demo || !app.session.userId) return;
    let live = true;
    (async () => {
      const m = await myProfileMissing();
      // The first name the provider gave (Google: the first word of the name), so it is never asked again.
      const { data } = await Promise.resolve(sb().from('profiles').select('first_name').eq('id', app.session.userId!).maybeSingle()).catch(() => ({ data: null as any }));
      if (!live) return;
      if (data?.first_name?.trim()) setName((n) => n || data.first_name.trim());
      if (m) setMissing(m);
    })();
    return () => { live = false; };
  }, []);
  const hadName = !demo && (missing ? !missing.includes('first_name') && !!name.trim() : !!me?.name?.trim());
  const [area, setArea] = useState<AreaId>(me?.area ?? app.session.area);
  const [phone, setPhone] = useState('');
  const [cc, setCc] = useState(DEFAULT_COUNTRY);
  const [email, setEmail] = useState('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [phoneErr, setPhoneErr] = useState<'missing' | 'invalid' | 'used' | null>(null);
  const [sentTo, setSentTo] = useState('');
  const needEmail = demo ? params.provider === 'facebook' : missing ? missing.includes('email') : !me?.email;
  const nameContact = hasContactInfo(name);
  const emailOk = !needEmail || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  const save = async () => {
    if (busy) return;
    if (!name.trim()) return setErr(L.t('cpNameMissing'));
    if (nameContact) return setErr(L.t('pNoContact'));
    const p = normalizePhone(phone, cc);
    if (!p.e164 && (phone.trim() || phoneRequired())) return setPhoneErr(p.error === 'empty' ? 'missing' : 'invalid');
    setErr('');
    if (demo) {
      if (p.e164 && repo.findUserByPhone(p.e164)) return setPhoneErr('used');
      const id = repo.createUser(email.trim() || `${params.provider ?? 'apple'}-user@example.com`, area, name.trim(), TERMS_VERSION, p.e164 ?? '');
      app.setSession({ userId: id, role: 'user', area, seen: repo.get().notices.map((n) => n.id) });
      return app.resetTo(firstTab('user'), takeLoginReturn());
    }
    setBusy(true);
    const r = await completeProfile({ firstName: name, area, phone: p.e164 ?? '', terms: TERMS_VERSION, email: needEmail ? email : undefined });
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
    <Screen header={<Header title={L.t('cpTitle')} onBack={demo ? undefined : () => signOut()} />} footer={sentTo ? <Btn title={L.t('continue')} busy={busy} onPress={checkAgain} /> : <Btn title={L.t('cpSave')} busy={busy} disabled={!agree || !name.trim() || (phoneRequired() && !phone.trim()) || !emailOk} onPress={save} />}>
      <T size={15} color={C.sub} lh={22}>{L.t('cpSub')}</T>
      {demo ? <T size={13} color={C.brown} style={{ marginTop: 6 }}>{L.t('siDemoNote')}</T> : null}
      {!hadName ? (
        <>
          <Field style={{ marginTop: 16 }} label={L.t('sFirstName')} value={name} onChangeText={setName} maxLength={40} autoComplete="given-name" textContentType="givenName" />
          <T size={13} w={nameContact ? 's' : 'r'} color={nameContact ? C.brown : C.sub} style={{ marginTop: 6 }}>{nameContact ? L.t('pNoContact') : L.t('sFirstNameHint')}</T>
        </>
      ) : null}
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
      {err ? <View style={{ backgroundColor: C.errBg, borderRadius: 10, padding: 12, marginTop: 14 }}><T size={14} w="s" color={C.brown}>{err}</T></View> : null}
      {sentTo ? <View style={{ backgroundColor: C.selBg, borderRadius: 10, padding: 12, marginTop: 14 }}><T size={14} w="s">{L.t('cpEmailSent', { e: sentTo })}</T></View> : null}
    </Screen>
  );
}
