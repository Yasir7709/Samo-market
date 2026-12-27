/**
 * 6-digit email codes (no links): confirm a new account, forgot password, change the email.
 * A clean page with 6 boxes; pasting and the iPhone's code autofill work; "Send again" after 60 seconds;
 * clear messages for a wrong or an expired code (codes expire after 10 minutes).
 */
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { TextInput } from '../ui/TextBox';
import { useApp, useL } from '../core/ctx';
import { firstTab } from '../core/Shell';
import { isServer } from '../data/mode';
import { changeEmail, changePassword, CodeType, resendCode, sendResetCode, setNewPassword, verifyCode } from '../data/server/auth';
import { NewPasswordFields, PasswordInput } from '../ui/PasswordField';
import { passwordOk } from '../data/password';
import { useDB } from '../data/repo';
import { normalizeDigits } from '../i18n';
import { MIN_PASSWORD } from '../config/server';
import { C } from '../theme';
import { Btn, Field, Header, Notice, Screen, T } from '../ui/kit';
import type { ScreenProps } from './registry';
import { takeLoginReturn } from '../core/loginGate';

function CodeBoxes({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: boolean }) {
  const ref = useRef<TextInput>(null);
  return (
    <Pressable onPress={() => ref.current?.focus()} accessibilityLabel="code" style={{ flexDirection: 'row', gap: 8, justifyContent: 'center', direction: 'ltr' } as any}>
      {Array.from({ length: 6 }).map((_, i) => (
        <View key={i} style={{ width: 46, height: 58, borderRadius: 12, backgroundColor: C.card, borderWidth: i === value.length ? 2 : 1, borderColor: error ? C.brown : i === value.length ? C.primary : C.border, alignItems: 'center', justifyContent: 'center' }}>
          <T size={26} w="b" center ltr>{value[i] ?? ''}</T>
        </View>
      ))}
      {/* One hidden field: typing, pasting a whole code and the iPhone's "from Mail" autofill all work. */}
      <TextInput keyboardAppearance={C.dark ? 'dark' : 'light'} ref={ref} value={value} onChangeText={(s) => onChange(normalizeDigits(s).replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad"
        textContentType="oneTimeCode" autoComplete="one-time-code" autoFocus maxLength={6} style={{ position: 'absolute', opacity: 0.01, width: '100%', height: 58 }} />
    </Pressable>
  );
}

/** Enter the code. params: email, type ('signup' | 'recovery' | 'email_change'). */
export function VerifyCode({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const email = String(params.email ?? '');
  const type = (params.type ?? 'signup') as CodeType;
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<'' | 'wrong' | 'expired' | 'offline' | 'other'>('');
  const [sentAt, setSentAt] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const h = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(h); }, []);
  const wait = Math.max(0, 60 - Math.floor((now - sentAt) / 1000));
  const check = async (c: string) => {
    if (c.length !== 6 || busy) return;
    setBusy(true);
    const r = isServer() ? await verifyCode(email, c, type, sentAt) : c === '123456' ? 'ok' : 'wrong';
    setBusy(false);
    if (r !== 'ok') { setErr(r); return; }
    setErr('');
    if (type === 'recovery') return app.replace('newPassword', { fromCode: '1' });
    if (type === 'email_change') { app.toast(L.t('ceDone')); return app.pop(); }
    // Sign-up confirmed: the app opens by itself (logged in), on the page the person wanted (e.g. Sell).
    app.resetTo(firstTab('user'), takeLoginReturn());
  };
  const resend = async () => {
    if (wait > 0) return;
    setErr('');
    if (isServer()) {
      const r = await resendCode(email, type);
      if (!r.ok && r.kind === 'offline') return app.toast(L.t('eOffline'));
    }
    setSentAt(Date.now());
    setNow(Date.now());
    app.toast(L.t('otpSent'));
  };
  return (
    <Screen header={<Header title={type === 'email_change' ? L.t('ceTitle') : type === 'recovery' ? L.t('fpTitle') : L.t('suContinue')} />} footer={<Btn title={L.t('otpVerify')} busy={busy} disabled={code.length !== 6} onPress={() => check(code)} />}>
      <T size={26} w="b">{L.t('otpTitle')}</T>
      <T size={16} color={C.sub} style={{ marginTop: 6 }} lh={24}>{L.t('otpSub', { e: email })}</T>
      <View style={{ marginTop: 24 }}><CodeBoxes value={code} onChange={(v) => { setCode(v); setErr(''); if (v.length === 6) check(v); }} error={!!err} /></View>
      {err ? <View style={{ backgroundColor: C.errBg, borderRadius: 10, padding: 12, marginTop: 16 }}><T size={14} w="s" color={C.brown}>{L.t(err === 'expired' ? 'otpExpired' : err === 'wrong' ? 'otpWrong' : err === 'offline' ? 'eOffline' : 'eOther')}</T></View> : null}
      <T size={13} color={C.sub} style={{ marginTop: 14 }} center>{L.t('otpExpires')}</T>
      <Btn v="ghost" style={{ marginTop: 6 }} disabled={wait > 0} title={wait > 0 ? L.t('otpResendIn', { s: wait }) : L.t('otpResend')} onPress={resend} />
      {!isServer() ? <Notice style={{ marginTop: 12 }} text={L.t('codeDemo')} /> : null}
    </Screen>
  );
}

/** Forgot password: email → code → new password (then logged in). Always the same answer for any email. */
export function ForgotPassword2({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const [email, setEmail] = useState<string>(params.email ?? '');
  const [busy, setBusy] = useState(false);
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  const send = async () => {
    setBusy(true);
    const r = isServer() ? await sendResetCode(email) : { ok: true as const };
    setBusy(false);
    if (!r.ok && r.kind === 'offline') return app.toast(L.t('eOffline'));
    app.toast(L.t('fpSent'));
    app.push('verifyCode', { email: email.trim(), type: 'recovery' });
  };
  return (
    <Screen header={<Header title={L.t('fpTitle')} />} footer={<Btn title={L.t('fpSendCode')} busy={busy} disabled={!ok} onPress={send} />}>
      <T size={16} color={C.sub} lh={24}>{L.t('fpSub')}</T>
      <Field style={{ marginTop: 18 }} label={L.t('sEmail')} value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" textContentType="emailAddress" dir="ltr" maxLength={120} />
      <Notice style={{ marginTop: 16 }} text={L.t('fpSocial')} />
    </Screen>
  );
}

/** Choose a new password (after the code; the person is then logged in). Leaving without saving keeps the old password. */
export function NewPassword2(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<'' | 'same' | 'weak' | 'expired'>('');
  const save = async () => {
    setBusy(true);
    const r = isServer() ? await setNewPassword(pw) : { ok: true as const };
    setBusy(false);
    if (!r.ok) {
      if (r.kind === 'same_password') return setErr('same');
      if (r.kind === 'weak' || r.kind === 'short') return setErr('weak');
      if (r.kind === 'expired' || r.kind === 'auth') return setErr('expired');
      return app.toast(L.t(r.kind === 'offline' ? 'eOffline' : 'eOther'));
    }
    app.toast(L.t('sPasswordSaved'));
    app.resetTo(firstTab('user'));
  };
  return (
    <Screen header={<Header title={L.t('fpNewPw')} />} footer={<Btn title={L.t('save')} busy={busy} disabled={!passwordOk(pw) || pw !== pw2 || err === 'expired'} onPress={save} />}>
      <NewPasswordFields value={pw} onChange={(v) => { setPw(v); if (err !== 'expired') setErr(''); }} confirm={pw2} onConfirm={setPw2}
        showAll={err === 'weak'} serverError={err === 'same' ? L.t('pwSame') : err === 'weak' ? L.t('pwWeak') : undefined} />
      {err === 'expired' ? (
        <View style={{ backgroundColor: C.errBg, borderRadius: 10, padding: 12, marginTop: 16, gap: 8 }}>
          <T size={14} w="s" color={C.brown}>{L.t('pwExpired')}</T>
          <Btn small v="outline" title={L.t('pwNewCode')} onPress={() => app.replace('forgotPassword')} />
        </View>
      ) : null}
    </Screen>
  );
}

/** Settings > Change password (email accounts): the current password, then the new one twice. */
export function ChangePassword(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = db.users.find((u) => u.id === app.session.userId);
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<'' | 'same' | 'weak' | 'current' | 'expired'>('');
  const save = async () => {
    setBusy(true);
    const r = isServer() ? await changePassword(me?.email ?? '', cur, pw) : cur === pw ? { ok: false as const, kind: 'same_password' as const } : { ok: true as const };
    setBusy(false);
    if (!r.ok) {
      if (r.kind === 'same_password') return setErr('same');
      if (r.kind === 'weak' || r.kind === 'short') return setErr('weak');
      if (r.kind === 'wrong_current') return setErr('current');
      if (r.kind === 'expired') return setErr('expired');
      return app.toast(L.t(r.kind === 'offline' ? 'eOffline' : 'eOther'));
    }
    app.toast(L.t('pwChanged'));
    app.pop();
  };
  return (
    <Screen header={<Header title={L.t('pwChange')} />} footer={<Btn title={L.t('save')} busy={busy} disabled={!cur || !passwordOk(pw) || pw !== pw2} onPress={save} />}>
      <PasswordInput label={L.t('pwCurrent')} value={cur} onChange={(v) => { setCur(v); if (err === 'current') setErr(''); }} error={err === 'current'} />
      {err === 'current' ? <T size={13} w="s" color={C.brown} style={{ marginTop: 6 }}>{L.t('pwWrongCurrent')}</T> : null}
      <View style={{ marginTop: 18 }}>
        <NewPasswordFields value={pw} onChange={(v) => { setPw(v); if (err === 'same' || err === 'weak') setErr(''); }} confirm={pw2} onConfirm={setPw2}
          showAll={err === 'weak'} serverError={err === 'same' ? L.t('pwSame') : err === 'weak' ? L.t('pwWeak') : undefined} />
      </View>
      {err === 'expired' ? <View style={{ backgroundColor: C.errBg, borderRadius: 10, padding: 12, marginTop: 16 }}><T size={14} w="s" color={C.brown}>{L.t('pwExpired')}</T></View> : null}
    </Screen>
  );
}

/** Change the email: a 6-digit code goes to the new address. */
export function ChangeEmail(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  const go = async () => {
    setBusy(true);
    const r = isServer() ? await changeEmail(email) : { ok: true as const };
    setBusy(false);
    if (!r.ok) return app.toast(L.t(r.kind === 'offline' ? 'eOffline' : r.kind === 'exists' ? 'sExists' : 'eOther'));
    app.replace('verifyCode', { email: email.trim(), type: 'email_change' });
  };
  return (
    <Screen header={<Header title={L.t('ceTitle')} />} footer={<Btn title={L.t('fpSendCode')} busy={busy} disabled={!ok} onPress={go} />}>
      <Field label={L.t('ceNew')} value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" textContentType="emailAddress" dir="ltr" maxLength={120} />
      <T size={13} color={C.sub} style={{ marginTop: 8 }}>{L.t('cpEmailHint')}</T>
    </Screen>
  );
}
