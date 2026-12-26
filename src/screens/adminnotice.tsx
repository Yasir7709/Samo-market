/**
 * Notices from the team (warning, hidden post, removed photo, suspension): a simple page with what happened, the reason,
 * the team's text if any, what to do next, the Terms and "Contact us". A new warning opens this page once, with one
 * button "I understand". It never says who sent a report.
 */
import React from 'react';
import { View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { alertsApi } from '../data/privacy';
import { ACTION_REASONS, actionReasonKey, ActionReason, WARNING_TEXT } from '../data/moderation';
import { C } from '../theme';
import { Icon, IconName } from '../ui/Icon';
import { Btn, Card, Header, Screen, T } from '../ui/kit';
import type { ScreenProps } from './registry';

const META: Record<string, { title: string; what: string; next: string; icon: IconName }> = {
  warning: { title: 'ntWarnTitle', what: 'ntWarnWhat', next: 'ntWarnNext', icon: 'info' },
  photo_removed: { title: 'ntPhotoTitle', what: 'ntPhotoWhat', next: 'ntPhotoNext', icon: 'image' },
  suspended: { title: 'ntSuspTitle', what: 'ntSuspWhat', next: 'ntSuspNext', icon: 'shield' },
  post_hidden: { title: 'ntHiddenTitle', what: 'ntHiddenWhat', next: 'ntHiddenNext', icon: 'x' },
};

export function AdminNotice({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const kind = META[params.notice] ? params.notice : 'warning';
  const m = META[kind];
  const reason = String(params.reason ?? '');
  const known = (ACTION_REASONS as readonly string[]).includes(reason) ? (reason as ActionReason) : null;
  const msg = String(params.msg ?? '').trim();
  const ack = params.ack === '1';
  const understood = () => {
    if (params.noticeId) alertsApi.markRead([String(params.noticeId)]);
    app.pop();
  };
  return (
    <Screen header={<Header title={L.t(m.title as any)} />} footer={ack ? <Btn title={L.t('ntUnderstand')} onPress={understood} /> : undefined}>
      <View style={{ alignItems: 'center', paddingVertical: 12 }}>
        <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: kind === 'warning' || kind === 'suspended' ? C.errBg : C.selBg, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={m.icon} size={34} color={kind === 'warning' || kind === 'suspended' ? C.brown : C.primary} />
        </View>
      </View>
      <Card style={{ gap: 6 }}>
        <T size={14} w="b" color={C.sub}>{L.t('ntWhat')}</T>
        <T size={16} lh={24}>{kind === 'warning' && known ? WARNING_TEXT[known][L.lang] : L.t(m.what as any)}</T>
      </Card>
      {known || (kind === 'post_hidden' && reason) ? (
        <Card style={{ gap: 6, marginTop: 10 }}>
          <T size={14} w="b" color={C.sub}>{L.t('ntReason')}</T>
          <T size={16}>{known ? L.t(actionReasonKey(known)) : L.t(`hR_${reason}` as any)}</T>
        </Card>
      ) : null}
      {msg ? (
        <Card style={{ gap: 6, marginTop: 10 }}>
          <T size={14} w="b" color={C.sub}>{L.t('ntTeamNote')}</T>
          <T size={16} lh={24} auto>{msg}</T>
        </Card>
      ) : null}
      <Card style={{ gap: 6, marginTop: 10 }}>
        <T size={14} w="b" color={C.sub}>{L.t('ntNext')}</T>
        <T size={16} lh={24}>{L.t(m.next as any)}</T>
      </Card>
      <View style={{ gap: 10, marginTop: 16 }}>
        {kind === 'post_hidden' && params.itemId ? <Btn v="outline" title={L.t('rpViewPost')} onPress={() => app.push('myPost', { itemId: String(params.itemId) })} /> : null}
        {kind === 'photo_removed' ? <Btn v="outline" icon="camera" title={L.t('avAdd')} onPress={() => app.push('editProfile')} /> : null}
        <Btn v="outline" title={L.t('ntTerms')} onPress={() => app.push('terms')} />
        <Btn v="ghost" title={L.t('cContactUs')} onPress={() => app.push('contactUs')} />
      </View>
    </Screen>
  );
}
