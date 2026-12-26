/**
 * Alerts inside the app: the bell with a red number on Home, the Alerts page (newest first, unread ones clear,
 * "Mark all as read"), and Settings > Notifications (which alerts pop up; the same choices are used for phone
 * notifications later, when push is turned on).
 */
import React, { useEffect, useState } from 'react';
import { AppState, Pressable, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { askPushPermission, openPhoneSettings, pushOn, pushPermission } from '../core/push';
import { alertsApi, prefsOf, unreadNotices } from '../data/privacy';
import { useDB } from '../data/repo';
import type { NotifPrefs } from '../data/types';
import { ago } from '../i18n';
import { C } from '../theme';
import { Icon, IconName } from '../ui/Icon';
import { alertRoute, alertRows, bannerFor, iso, newMessagesText } from '../data/alerts';
import { UserAvatar } from '../ui/UserAvatar';
import { Btn, Card, Empty, Header, LinkBtn, Screen, SwitchRow, T } from '../ui/kit';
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

const ROW_ICONS: Record<string, IconName> = { hold: 'clock', sale: 'tag', offer: 'tag', ticket: 'chat', warning: 'info', photo_removed: 'image', suspended: 'shield', post_hidden: 'x', saved_search: 'search', other: 'bell', message: 'chat' };
/**
 * Alerts: newest first. Every row has an icon or the person's photo, a bold title, the text, the time and a dot when
 * unread. The messages of one chat are one row (with the number and the newest message); tapping opens the chat.
 */
export function AlertsPage(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const list = db.notices.filter((n) => n.userId === me);
  const rows = alertRows(list);
  const unread = list.filter((n) => !n.readAt).length;
  const titles: Record<string, string> = { hold: L.t('atHold'), sale: L.t('atSale'), offer: L.t('atOffer'), ticket: L.t('atTicket'), warning: L.t('ntWarnTitle'), photo_removed: L.t('ntPhotoTitle'), suspended: L.t('ntSuspTitle'), post_hidden: L.t('ntHiddenTitle'), saved_search: L.t('atSaved'), other: L.t('mAlerts'), message: L.t('atMessage') };
  return (
    <Screen header={<Header title={L.t('mAlerts')} right={unread ? <LinkBtn title={L.t('aMarkAll')} color={C.primary} onPress={() => alertsApi.markAllRead(me)} /> : undefined} />}>
      {rows.length ? rows.map((r) => {
        const b = bannerFor(r.newest, L.lang, titles);
        const isUnread = r.unread > 0;
        const text = r.all.length > 1 && b.type === 'message' ? `${newMessagesText(r.all.length, L.lang)} · ${iso(b.text)}` : b.text;
        const icon = ROW_ICONS[b.type] ?? 'bell';
        const warn = b.type === 'warning' || b.type === 'suspended';
        return (
          <Pressable key={r.key} onPress={() => { alertsApi.markRead(r.all.filter((n) => !n.readAt).map((n) => n.id)); const to = alertRoute(r.newest); if (to) app.openLink(to); }} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: L.row, alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border, opacity: pressed ? 0.7 : 1 })}>
            {b.userId ? <UserAvatar userId={b.userId} name={b.title} size={44} /> : (
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: warn ? C.errBg : C.selBg, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={20} color={warn ? C.brown : C.primary} /></View>
            )}
            <View style={{ flex: 1 }}>
              <T size={15} w="b" color={isUnread ? C.ink : C.sub} lines={1} auto>{b.title}</T>
              <T size={14} color={isUnread ? C.ink : C.sub} lines={2} auto>{text}</T>
              <T size={12} color={C.sub}>{`${ago(r.newest.at, L.lang)}${isUnread ? ' · ' + L.t('aNew') : ''}`}</T>
            </View>
            <View style={{ width: 10, alignItems: 'center' }}>{isUnread ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.btn }} /> : null}</View>
          </Pressable>
        );
      }) : <Empty text={L.t('noNotices')} icon="bell" />}
    </Screen>
  );
}

/** The short friendly page before the iPhone asks: "Get told when someone messages you." */
export function PushAsk(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const [busy, setBusy] = useState(false);
  return (
    <Screen header={<Header title="" />} footer={(
      <View style={{ gap: 10 }}>
        <Btn title={L.t('pushAllow')} busy={busy} onPress={async () => { setBusy(true); await askPushPermission(L.lang); setBusy(false); app.pop(); }} />
        <Btn v="ghost" title={L.t('nNotNow')} onPress={app.pop} />
      </View>
    )}>
      <View style={{ alignItems: 'center', paddingTop: 30, gap: 16 }}>
        <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: C.selBg, alignItems: 'center', justifyContent: 'center' }}><Icon name="bell" size={44} color={C.primary} /></View>
        <T size={24} w="b" center lh={32}>{L.t('pushTitle')}</T>
        <T size={16} color={C.sub} center lh={24}>{L.t('pushSub')}</T>
      </View>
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
  const [perm, setPerm] = useState<'on' | 'off' | 'unknown'>('unknown');
  useEffect(() => {
    pushPermission().then(setPerm);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') pushPermission().then(setPerm); });
    return () => sub.remove();
  }, []);
  return (
    <Screen header={<Header title={L.t('nTitle')} />}>
      <Card>
        <SwitchRow title={L.t('nMessages')} on={p.messages} onChange={set('messages')} />
        <SwitchRow title={L.t('nOffers')} on={p.offers} onChange={set('offers')} />
        <SwitchRow title={L.t('nSaved')} on={p.savedSearches} onChange={set('savedSearches')} />
        <SwitchRow title={L.t('nTickets')} on={p.tickets} onChange={set('tickets')} />
      </Card>
      <T size={14} color={C.sub} style={{ marginTop: 12 }} lh={21}>{L.t('nInApp')}</T>
      {pushOn() ? (
        <Card style={{ marginTop: 14, gap: 8 }}>
          <T size={16} w="b" color={perm === 'on' ? C.primary : C.ink}>{L.t(perm === 'on' ? 'pushStatusOn' : 'pushStatusOff')}</T>
          {perm !== 'on' ? <T size={14} color={C.sub} lh={21}>{L.t('pushOffHelp')}</T> : <T size={14} color={C.sub} lh={21}>{L.t('nPushOn')}</T>}
          {perm !== 'on' ? <Btn small v="outline" title={L.t('pushOpenSettings')} onPress={openPhoneSettings} /> : null}
        </Card>
      ) : <T size={14} color={C.sub} style={{ marginTop: 8 }} lh={21}>{L.t('nPushOff')}</T>}
    </Screen>
  );
}
