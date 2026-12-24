/**
 * Profile on the real server: first name and area (public), phone (optional, private: only used when the person
 * allows WhatsApp on a post, never shown in the app). The email is the login and is private.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { repo } from '../data/repo';
import { normalizeDigits } from '../i18n';
import { C } from '../theme';
import { Avatar, Btn, Field, Header, Screen, T } from '../ui/kit';
import type { ScreenProps } from './registry';

export function ServerEditProfile(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const u = repo.user(app.session.userId);
  const [name, setName] = useState(u?.name ?? '');
  const [phone, setPhone] = useState((u?.phone ?? '').replace(/^\+966\s?/, ''));
  if (!u) return null;
  const digits = normalizeDigits(phone).replace(/\D/g, '');
  const phoneOk = !digits || digits.length >= 9;
  const save = () => {
    repo.updateProfile(u.id, { name: name.trim() || u.name, phone: digits ? `+966 ${digits.slice(-9)}` : '' });
    app.toast(L.t('profileSaved'));
    app.pop();
  };
  return (
    <Screen header={<Header title={L.t('editProfile')} />} footer={<Btn title={L.t('save')} disabled={!name.trim() || !phoneOk} onPress={save} />}>
      <View style={{ alignItems: 'center', marginVertical: 8 }}><Avatar name={name || '?'} size={72} /></View>
      <Field label={L.t('sFirstName')} value={name} onChangeText={setName} maxLength={40} />
      <T size={13} color={C.sub} style={{ marginTop: 6 }}>{L.t('sFirstNameHint')}</T>
      <Field style={{ marginTop: 16 }} label={L.t('sPhoneOptional')} value={phone} onChangeText={(s) => setPhone(normalizeDigits(s).replace(/[^\d ]/g, ''))} keyboardType="phone-pad" prefix="+966" dir="ltr" maxLength={12} />
      <T size={13} color={C.sub} style={{ marginTop: 6 }}>{L.t('sPhoneOnlyWa')}</T>
      <T size={15} w="s" style={{ marginTop: 18 }}>{L.t('sEmail')}</T>
      <T ltr size={15} color={C.sub} style={{ marginTop: 4 }}>{u.email ?? ''}</T>
    </Screen>
  );
}
