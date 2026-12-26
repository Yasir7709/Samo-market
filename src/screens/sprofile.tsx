/**
 * Profile: first name (public) and, for the owner only, the phone number and email (private: only the owner and Admin
 * see them). Changing the phone asks for the password; the number must be valid and not used by another account.
 * AddPhone: an account without a phone number adds one before using the app.
 */
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { isServer } from '../data/mode';
import { DEFAULT_COUNTRY, displayPhone, normalizePhone } from '../data/phone';
import { phoneApi, PhoneSet } from '../data/phoneActions';
import { hasContactInfo } from '../data/contact';
import { usePhoneRequired } from '../data/appSettings';
import { repo, useDB } from '../data/repo';
import { signOut } from '../data/server/auth';
import { C } from '../theme';
import { Avatar, Btn, Card, Field, Header, Screen, Sheet, T } from '../ui/kit';
import { PhoneField, phoneMessage } from '../ui/PhoneField';
import type { ScreenProps } from './registry';

const setMessage = (L: ReturnType<typeof useL>, r: PhoneSet) =>
  r === 'used' ? L.t('phUsed') : r === 'invalid' ? L.t('phInvalid') : r === 'wrong_password' || r === 'reauth' ? L.t('phWrongPassword') : r === 'offline' ? L.t('sOffline') : L.t('sError');

export function ServerEditProfile(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  useDB();
  const u = repo.user(app.session.userId);
  const [name, setName] = useState(u?.name ?? '');
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState('');
  const [cc, setCc] = useState(DEFAULT_COUNTRY);
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const required = usePhoneRequired();
  if (!u) return null;
  const save = () => {
    repo.updateProfile(u.id, { name: name.trim() || u.name });
    app.toast(L.t('profileSaved'));
    app.pop();
  };
  const changePhone = async () => {
    const p = normalizePhone(phone, cc);
    if (!p.e164) return setErr(phoneMessage(L, p.error === 'empty' ? 'missing' : 'invalid'));
    setBusy(true);
    const r = await phoneApi.set(u.id, p.e164, pw);
    setBusy(false);
    if (r !== 'ok') return setErr(setMessage(L, r));
    setOpen(false);
    setPhone('');
    setPw('');
    setErr('');
    app.toast(L.t('phSaved'));
  };
  return (
    <Screen header={<Header title={L.t('editProfile')} />} footer={<Btn title={L.t('save')} disabled={!name.trim() || hasContactInfo(name)} onPress={save} />}>
      <View style={{ alignItems: 'center', marginVertical: 8 }}><Avatar name={name || '?'} size={72} /></View>
      <Field label={L.t('sFirstName')} value={name} onChangeText={setName} maxLength={40} />
      <T size={13} w={hasContactInfo(name) ? 's' : 'r'} color={hasContactInfo(name) ? C.brown : C.sub} style={{ marginTop: 6 }}>{hasContactInfo(name) ? L.t('pNoContact') : L.t('sFirstNameHint')}</T>
      <Card style={{ marginTop: 18 }}>
        <T size={14} w="s" color={C.sub}>{L.t('sEmail')}</T>
        <T ltr size={16} align={L.rtl ? 'right' : 'left'} style={{ marginTop: 2 }}>{u.email ?? ''}</T>
        <T size={14} w="s" color={C.sub} style={{ marginTop: 12 }}>{required ? L.t('phPhone') : L.t('phOptLabel')}</T>
        <T ltr size={16} align={L.rtl ? 'right' : 'left'} style={{ marginTop: 2 }}>{displayPhone(u.phone) || '—'}</T>
        {u.phone && !u.phoneVerified ? <T size={12} color={C.sub}>{L.t('phNotVerified')}</T> : null}
        <View style={{ flexDirection: L.row, gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          <Btn small v="outline" title={u.phone ? L.t('phChange') : L.t('phAdd')} onPress={() => { setErr(''); setOpen(true); }} />
          {u.phone && !required ? <Btn small v="ghost" title={L.t('phRemove')} onPress={async () => {
            if (!(await app.confirm({ title: L.t('phRemove'), yes: L.t('phRemove'), danger: true }))) return;
            const r = await phoneApi.remove(u.id);
            app.toast(L.t(r === 'ok' ? 'phRemoved' : r === 'offline' ? 'eOffline' : 'eOther'));
          }} /> : null}
        </View>
        <T size={12} color={C.sub} style={{ marginTop: 8 }}>{L.t('phOptHint')}</T>
        <T size={12} color={C.sub} style={{ marginTop: 10 }}>{L.t('phOnlyYou')}</T>
      </Card>
      <Sheet visible={open} onClose={() => setOpen(false)}>
        <T size={20} w="b">{L.t('phChange')}</T>
        <View style={{ marginTop: 12 }}><PhoneField value={phone} country={cc} onChange={(t, c) => { setPhone(t); setCc(c); setErr(''); }} /></View>
        {isServer() && u.phone ? <Field style={{ marginTop: 14 }} label={L.t('phPassword')} value={pw} onChangeText={setPw} secure autoComplete="password" textContentType="password" dir="ltr" maxLength={72} /> : null}
        {err ? <T size={13} w="s" color={C.brown} style={{ marginTop: 8 }}>{err}</T> : null}
        <Btn style={{ marginTop: 14 }} title={L.t('save')} busy={busy} disabled={!phone.trim() || (isServer() && !!u.phone && !pw)} onPress={changePhone} />
      </Sheet>
    </Screen>
  );
}

/** An account without a phone number adds one before using the app (phone required: PHONE_REQUIRED). */
export function AddPhone({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = db.users.find((u) => u.id === app.session.userId);
  const [phone, setPhone] = useState('');
  const [cc, setCc] = useState(DEFAULT_COUNTRY);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (me?.phone && !params?.preview) app.pop();
  }, [me?.phone]);
  const save = async () => {
    const p = normalizePhone(phone, cc);
    if (!p.e164) return setErr(phoneMessage(L, p.error === 'empty' ? 'missing' : 'invalid'));
    setBusy(true);
    const r = await phoneApi.set(app.session.userId!, p.e164);
    setBusy(false);
    if (r !== 'ok') return setErr(setMessage(L, r));
    app.toast(L.t('phSaved'));
  };
  const logout = () => {
    if (isServer()) return signOut();
    app.setSession({ userId: null, role: 'user' });
    app.resetTo();
    app.replace('welcome');
  };
  return (
    <Screen header={<Header title={L.t('phAddTitle')} onBack={() => {}} />} footer={<Btn title={L.t('save')} busy={busy} disabled={!phone.trim()} onPress={save} />}>
      <T size={15} color={C.sub} lh={23}>{L.t('phAddSub')}</T>
      <View style={{ marginTop: 18 }}><PhoneField value={phone} country={cc} onChange={(t, c) => { setPhone(t); setCc(c); setErr(''); }} error={err} autoFocus /></View>
      <Btn v="ghost" style={{ marginTop: 20 }} title={L.t('logOut')} onPress={logout} />
    </Screen>
  );
}
