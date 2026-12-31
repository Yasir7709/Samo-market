/**
 * Accounts on the real server: log in, create account, check email, forgot password, new password.
 * Email and password for now (at least 8 characters). Apple and Google are prepared but hidden.
 */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { MIN_PASSWORD } from '../config/server';
import { NewPasswordFields, PasswordInput } from '../ui/PasswordField';
import { passwordOk } from '../data/password';
import { useApp, useL } from '../core/ctx';
import { desktopWeb } from '../core/desktop';
import { forgotPassword, resendConfirm, setNewPassword, signIn, signUp, type AuthResult } from '../data/server/auth';
import { useNet } from '../data/server/sync';
import type { AreaId, Lang } from '../data/types';
import { AREAS } from '../i18n';
import { C, PAD } from '../theme';
import { Btn, Choice, Field, Gap, Header, LinkBtn, Logo, Notice, Pic, Screen, Segments, SwitchRow, T } from '../ui/kit';
import { AgreeBox, LangRow } from './auth';
import { HelpEmail } from './mcontact';
import { PhoneField, phoneMessage } from '../ui/PhoneField';
import { DEFAULT_COUNTRY, normalizePhone } from '../data/phone';
import { phoneApi } from '../data/phoneActions';
import { hasContactInfo } from '../data/contact';
import { phoneRequired } from '../data/appSettings';
import type { ScreenProps } from './registry';

const STRIP = ['art:sofa', 'art:bike', 'art:lamp'];

function useErrText() {
  const L = useL();
  return (r: AuthResult | null) => {
    if (!r || r.ok) return '';
    switch (r.kind) {
      case 'auth': return L.t('sBadLogin');
      case 'bad_email': return L.t('sBadEmail');
      case 'short': case 'weak': return L.t('sShortPassword');
      case 'exists': return L.t('sExists');
      case 'phone_used': return L.t('phUsed');
      case 'phone_invalid': return L.t('phInvalid');
      case 'phone_missing': return L.t('phMissing');
      case 'unconfirmed': return L.t('sUnconfirmed');
      case 'offline': return L.t('sOffline');
      case 'too_fast': return L.t('sTooFast');
      default: return L.t('sError');
    }
  };
}
function ErrorBox({ text }: { text: string }) {
  if (!text) return null;
  return (
    <View style={{ backgroundColor: C.errBg, borderRadius: 10, padding: 12, marginTop: 14 }}>
      <T size={14} w="s" color={C.brown}>{text}</T>
    </View>
  );
}

/** "Continue with email": one page with "Log in" and "Create account" (and "Forgot password?"). */
export function EmailAuth({ params }: ScreenProps) {
  const L = useL();
  const [tab, setTab] = useState<'login' | 'create'>(params.tab === 'create' ? 'create' : 'login');
  const top = <View style={{ marginBottom: 18 }}><Segments items={[{ id: 'login', title: L.t('sSignIn') }, { id: 'create', title: L.t('sSignUp') }]} value={tab} onChange={(x) => setTab(x as any)} /></View>;
  return tab === 'login' ? <ServerWelcome params={params} top={top} /> : <ServerSignup params={params} top={top} />;
}

/** Log in with email and password (the "Log in" tab of "Continue with email"). */
export function ServerWelcome({ top }: ScreenProps & { top?: React.ReactNode }) {
  const app = useApp();
  const L = useL();
  const net = useNet();
  const errText = useErrText();
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<AuthResult | null>(null);
  const go = async () => {
    setBusy(true);
    const r = await signIn(email, pw);
    setBusy(false);
    setErr(r);
    // Email not confirmed yet: a new code is sent and the code page opens.
    if (!r.ok && r.kind === 'unconfirmed') { resendConfirm(email).catch(() => null); app.push('verifyCode', { email: email.trim(), type: 'signup' }); }
  };
  return (
    <Screen
      pad={false}
      scrollFooter={desktopWeb(app.width)}
      header={top ? <Header title={L.t('siEmail')} /> : undefined}
      footer={
        <View>
          <Btn title={L.t('sSignIn')} busy={busy} disabled={!email.trim() || pw.length < 1} onPress={go} />
          <LangRow />
        </View>
      }
    >
      {!top ? (
        <View style={{ flexDirection: L.row, gap: 6, paddingHorizontal: 6, paddingTop: 6 }}>
          {STRIP.map((p) => <View key={p} style={{ flex: 1 }}><Pic pic={p} w="100%" h={122} radius={12} /></View>)}
        </View>
      ) : null}
      <View style={{ paddingHorizontal: PAD, paddingTop: top ? 4 : 24 }}>
        {top ?? (
          <>
            <Logo />
            <T size={28} w="b" style={{ marginTop: 18 }}>{L.t('welcomeTitle')}</T>
            <T size={16} color={C.sub} style={{ marginTop: 6 }}>{L.t('welcomeSub')}</T>
          </>
        )}
        {net.confirmed ? <Notice style={{ marginTop: 14 }} text={L.t('sEmailConfirmed')} /> : null}
        <Gap h={top ? 4 : 22} />
        <Field label={L.t('sEmail')} value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" textContentType="emailAddress" dir="ltr" maxLength={120} />
        {/* Log in: one field, no rules (older passwords still work); the eye shows or hides it. */}
        <View style={{ marginTop: 14 }}><PasswordInput label={L.t('pwPassword')} value={pw} onChange={setPw} onSubmit={go} /></View>
        <ErrorBox text={errText(err)} />
        <View style={{ flexDirection: L.row, justifyContent: 'space-between', flexWrap: 'wrap', marginTop: 6 }}>
          <LinkBtn title={L.t('sForgot')} color={C.primary} onPress={() => app.push('forgotPassword', { email })} />
        </View>
        {!top ? <Btn v="outline" style={{ marginTop: 10 }} title={L.t('sNoAccount')} onPress={() => app.push('signupEmail')} /> : null}
        <T size={15} w="b" style={{ marginTop: 22, marginBottom: 8 }}>{L.t('cContactUs')}</T>
        <HelpEmail />
      </View>
    </Screen>
  );
}

/** Create account: first name, area, language, email, phone, password, terms (the "Create account" tab). */
export function ServerSignup({ top }: ScreenProps & { top?: React.ReactNode }) {
  const app = useApp();
  const L = useL();
  const errText = useErrText();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [pwErr, setPwErr] = useState(false);
  const [area, setArea] = useState<AreaId>(app.session.area);
  const [lang, setLang] = useState<Lang>(app.session.lang);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<AuthResult | null>(null);
  const [phone, setPhone] = useState('');
  const [cc, setCc] = useState(DEFAULT_COUNTRY);
  const [phoneErr, setPhoneErr] = useState<'missing' | 'invalid' | 'used' | null>(null);
  const nameContact = hasContactInfo(name);
  const go = async () => {
    if (nameContact) return;
    // Phone: required, valid and free (checked here and again on the server).
    const p = normalizePhone(phone, cc);
    const typed = !!phone.trim();
    if (!p.e164 && (typed || phoneRequired())) { setPhoneErr(p.error === 'empty' ? 'missing' : 'invalid'); return; }
    setBusy(true);
    if (p.e164) {
      const chk = await phoneApi.check(p.e164);
      if (chk === 'used' || chk === 'invalid') { setBusy(false); setPhoneErr(chk); return; }
    }
    setPhoneErr(null);
    const r = await signUp({ email, password: pw, firstName: name, area, lang, phone: p.e164 ?? null });
    // The server refused a weak password: the same list is shown (not a general error).
    if (!r.ok && (r.kind === 'weak' || r.kind === 'short')) setPwErr(true);
    if (!r.ok && (r.kind === 'phone_used' || r.kind === 'phone_invalid' || r.kind === 'phone_missing')) setPhoneErr(r.kind === 'phone_used' ? 'used' : r.kind === 'phone_missing' ? 'missing' : 'invalid');
    setBusy(false);
    setErr(r);
    if (r.ok) {
      app.setSession({ lang, area });
      if (r.needsConfirm) app.replace('verifyCode', { email: email.trim(), type: 'signup' });
      // Otherwise the app opens by itself (logged in).
    }
  };
  return (
    <Screen header={<Header title={top ? L.t('siEmail') : L.t('sSignUp')} />} footer={<Btn title={L.t('sSignUp')} busy={busy} disabled={!agree || !name.trim() || !email.trim() || (phoneRequired() && !phone.trim()) || !passwordOk(pw) || pw !== pw2} onPress={go} />}>
      {top}
      <Field label={L.t('sFirstName')} value={name} onChangeText={setName} maxLength={40} autoComplete="given-name" textContentType="givenName" />
      <T size={13} w={nameContact ? 's' : 'r'} color={nameContact ? C.brown : C.sub} style={{ marginTop: 6 }}>{nameContact ? L.t('pNoContact') : L.t('sFirstNameHint')}</T>
      <Field style={{ marginTop: 16 }} label={L.t('sEmail')} value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" textContentType="emailAddress" dir="ltr" maxLength={120} />
      <View style={{ marginTop: 16 }}><PhoneField value={phone} country={cc} onChange={(t, c) => { setPhone(t); setCc(c); setPhoneErr(null); }} error={phoneMessage(L, phoneErr)} /></View>
      <View style={{ marginTop: 16 }}><NewPasswordFields value={pw} onChange={(v) => { setPw(v); setPwErr(false); }} confirm={pw2} onConfirm={setPw2} showAll={pwErr} serverError={pwErr ? L.t('pwWeak') : undefined} /></View>
      <T size={15} w="s" style={{ marginTop: 18, marginBottom: 8 }}>{L.t('myArea')}</T>
      <View style={{ gap: 10 }}>
        {AREAS.map((a) => <Choice key={a.id} title={L.tr(a.name)} selected={a.id === area} onPress={() => setArea(a.id)} />)}
      </View>
      <T size={15} w="s" style={{ marginTop: 18, marginBottom: 8 }}>{L.t('sLanguage')}</T>
      <View style={{ flexDirection: L.row, gap: 10 }}>
        {(['ar', 'en'] as Lang[]).map((x) => (
          <Pressable key={x} onPress={() => { setLang(x); app.setSession({ lang: x }); }} style={{ flex: 1, minHeight: 48, borderRadius: 10, borderWidth: lang === x ? 2 : 1, borderColor: lang === x ? C.primary : C.border, backgroundColor: lang === x ? C.selBg : C.card, alignItems: 'center', justifyContent: 'center' }}>
            <T size={15} w={lang === x ? 'b' : 'r'}>{x === 'ar' ? 'العربية' : 'English'}</T>
          </Pressable>
        ))}
      </View>
      <View style={{ marginTop: 18 }}>
        <AgreeBox on={agree} onChange={setAgree} />
      </View>
      <ErrorBox text={err && !err.ok && (err.kind.startsWith('phone') || err.kind === 'weak' || err.kind === 'short') ? '' : errText(err)} />
      {!top ? <LinkBtn title={L.t('sHaveAccount')} color={C.primary} onPress={app.pop} /> : null}
    </Screen>
  );
}

/** After sign-up when email confirmation is on. */
export function CheckEmail({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const errText = useErrText();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<AuthResult | null>(null);
  return (
    <Screen header={<Header title="" />} footer={<Btn v="outline" title={L.t('sBackToLogin')} onPress={() => app.resetTo(undefined, undefined)} />}>
      <T size={28} w="b">{L.t('sCheckEmailTitle')}</T>
      <T size={16} color={C.sub} style={{ marginTop: 8 }} lh={24}>{L.t('sCheckEmailSub', { e: params.email ?? '' })}</T>
      <Btn style={{ marginTop: 24 }} v="soft" title={L.t('sResend')} busy={busy} onPress={async () => { setBusy(true); const r = await resendConfirm(params.email ?? ''); setBusy(false); setErr(r); if (r.ok) app.toast(L.t('sResent')); }} />
      <ErrorBox text={errText(err)} />
    </Screen>
  );
}

export function ForgotPassword({ params }: ScreenProps) {
  const L = useL();
  const errText = useErrText();
  const [email, setEmail] = useState<string>(params.email ?? '');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<AuthResult | null>(null);
  return (
    <Screen header={<Header title={L.t('sForgotTitle')} />} footer={<Btn title={L.t('sSendLink')} busy={busy} disabled={!email.trim()} onPress={async () => { setBusy(true); const r = await forgotPassword(email); setBusy(false); setErr(r); setSent(r.ok); }} />}>
      <T size={16} color={C.sub} lh={24}>{L.t('sForgotSub')}</T>
      <Field style={{ marginTop: 18 }} label={L.t('sEmail')} value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" textContentType="emailAddress" dir="ltr" maxLength={120} />
      {sent ? <Notice style={{ marginTop: 16 }} text={L.t('sLinkSent')} /> : null}
      <ErrorBox text={errText(err)} />
    </Screen>
  );
}

/** Opened from the "reset password" email. */
export function NewPassword(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const errText = useErrText();
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<AuthResult | null>(null);
  return (
    <Screen header={<Header title={L.t('sSetPasswordTitle')} />} footer={<Btn title={L.t('save')} busy={busy} disabled={pw.length < MIN_PASSWORD} onPress={async () => { setBusy(true); const r = await setNewPassword(pw); setBusy(false); setErr(r); if (r.ok) { app.toast(L.t('sPasswordSaved')); app.resetTo(); } }} />}>
      <Field label={L.t('sNewPassword')} value={pw} onChangeText={setPw} secure autoComplete="new-password" textContentType="newPassword" dir="ltr" maxLength={72} />
      <T size={13} color={C.sub} style={{ marginTop: 6 }}>{L.t('sPasswordHint')}</T>
      <ErrorBox text={errText(err)} />
    </Screen>
  );
}
