import React from 'react';
import { View } from 'react-native';
import { useL } from '../core/ctx';
import { REFUND_RULES } from '../strings';
import { STORE_TERMS, USER_TERMS } from '../strings3';
import { C } from '../theme';
import { Header, Screen, T } from '../ui/kit';
import type { ScreenProps } from './registry';

/** User terms: used items, the 3% fee, safety and customer refunds. Shown in Help, at sign-up and above Pay. */
export function UserTermsBody() {
  const L = useL();
  return (
    <View>
      {USER_TERMS.map((x, i) => (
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
    </View>
  );
}

export function UserTerms(_: ScreenProps) {
  const L = useL();
  return (
    <Screen header={<Header title={L.t('userTermsTitle')} />}>
      <UserTermsBody />
    </Screen>
  );
}

/** Store terms: the 10% fee, payouts, duties, licences and refund duties. Only in "Add my store" and the store's Settings. */
export function StoreTermsBody() {
  const L = useL();
  return (
    <View>
      {STORE_TERMS.map((x, i) => (
        <T key={i} size={15} style={{ marginBottom: 10 }} lh={24}>
          {`${i + 1}. ${L.tr(x)}`}
        </T>
      ))}
    </View>
  );
}

export function StoreTerms(_: ScreenProps) {
  const L = useL();
  return (
    <Screen header={<Header title={L.t('storeTermsTitle')} />}>
      <StoreTermsBody />
      <T size={13} color={C.sub}>{L.t('appName')}</T>
    </Screen>
  );
}
