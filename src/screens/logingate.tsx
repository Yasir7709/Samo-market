/**
 * Browse without an account: visitors see Home, search, filters, a post, and the seller's first name and rating.
 * "Log in to continue" appears only for posting, messages, offers, Buy, saving, reporting and profiles.
 * After logging in, the person goes to the page they wanted; closing this page returns them to where they were.
 * The check itself is shared by every page: core/loginGate.ts (needLogin, openSell).
 */
import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { desktopWeb } from '../core/desktop';
import { forgetLoginReturn } from '../core/loginGate';
import { C } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Header, Screen, T } from '../ui/kit';
import type { ScreenProps } from './registry';

export { needLogin, openSell } from '../core/loginGate';

export function LoginGate(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  // Closed without logging in (Not now, Back or a swipe): nothing opens later by surprise.
  const goingToLogin = useRef(false);
  useEffect(() => () => { if (!goingToLogin.current) forgetLoginReturn(); }, []);
  return (
    <Screen scrollFooter={desktopWeb(app.width)} header={<Header title="" />} footer={(
      <View style={{ gap: 10 }}>
        <Btn title={L.t('vLogInBtn')} onPress={() => { goingToLogin.current = true; app.replace('welcome'); }} />
        <Btn v="ghost" title={L.t('nNotNow')} onPress={() => { forgetLoginReturn(); app.pop(); }} />
      </View>
    )}>
      <View style={{ alignItems: 'center', paddingTop: 40, paddingBottom: desktopWeb(app.width) ? 12 : 0, gap: 14 }}>
        <View style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: C.selBg, alignItems: 'center', justifyContent: 'center' }}><Icon name="user" size={40} color={C.primary} /></View>
        <T size={24} w="b" center>{L.t('vLogIn')}</T>
        <T size={16} color={C.sub} center lh={24}>{L.t('vLogInSub')}</T>
      </View>
    </Screen>
  );
}
