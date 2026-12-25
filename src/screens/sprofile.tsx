/**
 * Profile: first name and area (public). No phone number is asked for. The email is the login and is private
 * (other users never see it; Admin can).
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { repo } from '../data/repo';
import { C } from '../theme';
import { Avatar, Btn, Field, Header, Screen, T } from '../ui/kit';
import type { ScreenProps } from './registry';

export function ServerEditProfile(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const u = repo.user(app.session.userId);
  const [name, setName] = useState(u?.name ?? '');
  if (!u) return null;
  const save = () => {
    repo.updateProfile(u.id, { name: name.trim() || u.name });
    app.toast(L.t('profileSaved'));
    app.pop();
  };
  return (
    <Screen header={<Header title={L.t('editProfile')} />} footer={<Btn title={L.t('save')} disabled={!name.trim()} onPress={save} />}>
      <View style={{ alignItems: 'center', marginVertical: 8 }}><Avatar name={name || '?'} size={72} /></View>
      <Field label={L.t('sFirstName')} value={name} onChangeText={setName} maxLength={40} />
      <T size={13} color={C.sub} style={{ marginTop: 6 }}>{L.t('sFirstNameHint')}</T>
      <T size={15} w="s" style={{ marginTop: 18 }}>{L.t('sEmail')}</T>
      <T ltr size={15} color={C.sub} style={{ marginTop: 4 }}>{u.email ?? ''}</T>
      <T size={13} color={C.sub} style={{ marginTop: 14 }}>{L.t('pOnlyChat')}</T>
    </Screen>
  );
}
