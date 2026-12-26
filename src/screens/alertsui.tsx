/**
 * Alerts inside the app: the bell with a red number on Home, the Alerts page (newest first, unread ones clear,
 * "Mark all as read"), and Settings > Notifications (which alerts pop up; the same choices are used for phone
 * notifications later, when push is turned on).
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { pushOn } from '../core/push';
import { alertsApi, prefsOf, unreadNotices } from '../data/privacy';
import { useDB } from '../data/repo';
import type { NotifPrefs } from '../data/types';
import { ago } from '../i18n';
import { C } from '../theme';
import { Icon } from '../ui/Icon';
import { Card, Empty, Header, LinkBtn, Screen, SwitchRow, T } from '../ui/kit';
import type { ScreenProps } from './registry';

/** A small red number (99+ at most). */
export function Badge({ n, style }: { n: number; style?: any }) {
  if (!n) return null;
  return (
    <View pointerEvents="none" style={[{ minWidth: 18, height: 18, borderRadius: 9, backgroundColor: '#C0392B', paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: C.bg }, style]}>
      <T size={11} w="b" color={C.white} center lh={14}>{n > 99 ? '99+' : String(n)}</T>
    </View>
  );
}

/** The bell on Home: opens Alerts; the red number is the unread alerts. */
export function BellBtn({ size = 44 }: { size?: number }) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const n = unreadNotices(db, app.session.userId).length;
  if (!app.session.userId) return null;
  return (
    <Pressable onPress={() => app.push('notices')} accessibilityRole="button" accessibilityLabel={n ? L.t('aAlertsN', { n }) : L.t('mAlerts')} hitSlop={6} style={{ width: size, height: size, borderRadius: 12, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="bell" size={22} color={C.ink} />
      <Badge n={n} style={{ position: 'absolute', top: 2, [L.rtl ? 'left' : 'right']: 2 }} />
    </Pressable>
  );
}

/** Alerts: newest first; unread ones are bold with a dot; tapping one opens the right page. */
export function AlertsPage(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const list = db.notices.filter((n) => n.userId === me).slice().sort((a, b) => b.at - a.at);
  const unread = list.filter((n) => !n.readAt).length;
  return (
    <Screen header={<Header title={L.t('mAlerts')} right={unread ? <LinkBtn title={L.t('aMarkAll')} color={C.primary} onPress={() => alertsApi.markAllRead(me)} /> : undefined} />}>
      {list.length ? list.map((n) => (
        <Pressable key={n.id} onPress={() => { alertsApi.markRead([n.id]); app.openLink(n.link); }} style={({ pressed }) => ({ flexDirection: L.row, gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border, opacity: pressed ? 0.7 : 1 })}>
          <View style={{ width: 10, paddingTop: 7 }}>{!n.readAt ? <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: C.primary }} /> : null}</View>
          <View style={{ flex: 1 }}>
            <T size={15} w={n.readAt ? 'r' : 'b'} color={n.readAt ? C.sub : C.ink} auto>{L.tr(n.text)}</T>
            <T size={12} color={C.sub}>{`${ago(n.at, L.lang)}${!n.readAt ? ' · ' + L.t('aNew') : ''}`}</T>
          </View>
        </Pressable>
      )) : <Empty text={L.t('noNotices')} icon="bell" />}
    </Screen>
  );
}

/** Settings > Notifications: Messages, Offers and holds, Saved searches, Tickets. */
export function NotificationSettings(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const p = prefsOf(db, me);
  const set = (k: keyof NotifPrefs) => (v: boolean) => alertsApi.setPrefs(me, { [k]: v });
  return (
    <Screen header={<Header title={L.t('nTitle')} />}>
      <Card>
        <SwitchRow title={L.t('nMessages')} on={p.messages} onChange={set('messages')} />
        <SwitchRow title={L.t('nOffers')} on={p.offers} onChange={set('offers')} />
        <SwitchRow title={L.t('nSaved')} on={p.savedSearches} onChange={set('savedSearches')} />
        <SwitchRow title={L.t('nTickets')} on={p.tickets} onChange={set('tickets')} />
      </Card>
      <T size={14} color={C.sub} style={{ marginTop: 12 }} lh={21}>{L.t('nInApp')}</T>
      <T size={14} color={C.sub} style={{ marginTop: 8 }} lh={21}>{L.t(pushOn() ? 'nPushOn' : 'nPushOff')}</T>
    </Screen>
  );
}
