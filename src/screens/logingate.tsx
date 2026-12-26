/**
 * Browse without an account: visitors see Home, search, filters, a post, and the seller's first name and rating.
 * "Log in to continue" appears only for posting, messages, offers, Buy, saving, reporting and profiles.
 * After logging in, the person goes back to the same page.
 */
import React from 'react';
import { View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { loginReturn } from '../core/Shell';
import { C } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Header, Screen, T } from '../ui/kit';
import type { ScreenProps } from './registry';

type App = ReturnType<typeof useApp>;
/** true when the person must log in first (the "Log in to continue" page is opened). */
export function needLogin(app: App, back?: { name: string; params?: Record<string, any> }): boolean {
  if (app.session.userId) return false;
  loginReturn.route = back ?? null;
  app.push('loginGate');
  return true;
}

export function LoginGate(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  return (
    <Screen header={<Header title="" />} footer={(
      <View style={{ gap: 10 }}>
        <Btn title={L.t('vLogInBtn')} onPress={() => app.replace('welcome')} />
        <Btn v="ghost" title={L.t('nNotNow')} onPress={() => { loginReturn.route = null; app.pop(); }} />
      </View>
    )}>
      <View style={{ alignItems: 'center', paddingTop: 40, gap: 14 }}>
        <View style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: C.selBg, alignItems: 'center', justifyContent: 'center' }}><Icon name="user" size={40} color={C.primary} /></View>
        <T size={24} w="b" center>{L.t('vLogIn')}</T>
        <T size={16} color={C.sub} center lh={24}>{L.t('vLogInSub')}</T>
      </View>
    </Screen>
  );
}
