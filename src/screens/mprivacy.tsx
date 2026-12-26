import { PRIVACY } from '../privacy';
/**
 * Blocking (confirm, then offer to report), Blocked users, Terms (exact text, numbered headings, right-to-left Arabic,
 * tappable email), the "terms updated" page, Help and Privacy.
 */
import React, { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { storesOn } from '../config/features';
import { isServer } from '../data/mode';
import { repo, useDB } from '../data/repo';
import { sb } from '../data/server/client';
import { HELP_EMAIL } from '../data/tickets';
import { REFUND_RULES } from '../strings';
import { TERMS, TERMS_VERSION } from '../terms';
import { C } from '../theme';
import { Icon } from '../ui/Icon';
import { Avatar, Btn, Empty, Header, Screen, T } from '../ui/kit';
import type { ScreenProps } from './registry';
import { UserAvatar } from '../ui/UserAvatar';

/** Block someone: "Block Ahmed? …" [Block] [Cancel], then "Do you also want to report this user?". */
export function useBlockFlow() {
  const app = useApp();
  const L = useL();
  return async (otherId: string, name: string, chatId?: string) => {
    const me = app.session.userId;
    if (!me || !otherId || otherId === me) return false;
    const n = name || L.t('bUser');
    if (!(await app.confirm({ title: L.t('bBlockQ', { n }), text: L.t('bBlockText', { n }), yes: L.t('bBlock'), no: L.t('cancel'), danger: true }))) return false;
    repo.blockUser(me, otherId);
    app.toast(L.t('bBlocked'));
    if (await app.confirm({ title: L.t('bAlsoReport'), yes: L.t('bReport'), no: L.t('bNoThanks') })) {
      repo.report('user', otherId, me, 'rBlocked', undefined, chatId);
      app.toast(L.t('reportSent'));
    }
    return true;
  };
}

/** Me > Settings > Blocked users (only my own list; nobody can see who blocked them). */
export function BlockedUsers(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const ids = db.users.find((u) => u.id === me)?.blocked ?? [];
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!isServer()) return;
    Promise.resolve(sb().rpc('my_blocked_users')).then(({ data }) => setNames(Object.fromEntries(((data ?? []) as any[]).map((x) => [x.id, x.first_name ?? ''])))).catch(() => {});
  }, [ids.length]);
  return (
    <Screen header={<Header title={L.t('bBlockedUsers')} />}>
      {ids.length ? ids.map((id) => {
        const name = names[id] || db.users.find((u) => u.id === id)?.name || L.t('bUser');
        return (
          <View key={id} style={{ flexDirection: L.row, alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border }}>
            <UserAvatar userId={id} name={name} size={42} />
            <View style={{ flex: 1 }}><T size={16} w="s">{name}</T></View>
            <Btn small v="outline" title={L.t('bUnblock')} onPress={() => { repo.unblockUser(me, id); app.toast(L.t('bUnblocked')); }} />
          </View>
        );
      }) : <Empty text={L.t('bNone')} icon="shield" />}
    </Screen>
  );
}

/** A line of text where the help email can be tapped (opens the mail app). */
function WithEmail({ text, size = 15 }: { text: string; size?: number }) {
  const i = text.indexOf(HELP_EMAIL);
  if (i < 0) return <T size={size} lh={size + 10}>{text}</T>;
  return (
    <T size={size} lh={size + 10}>
      {text.slice(0, i)}
      <T ltr size={size} w="b" color={C.primary} style={{ textDecorationLine: 'underline' }} onPress={() => Linking.openURL(`mailto:${HELP_EMAIL}`).catch(() => {})}>{HELP_EMAIL}</T>
      {text.slice(i + HELP_EMAIL.length)}
    </T>
  );
}

/** The terms, exactly as written, with numbered headings and bullets (right to left in Arabic). */
export function TermsBody() {
  const L = useL();
  const doc = TERMS[L.lang];
  return (
    <View>
      <T size={24} w="b">{doc.title}</T>
      <T size={13} color={C.sub} style={{ marginTop: 4 }}>{doc.updated}</T>
      <T size={15} lh={25} style={{ marginTop: 14 }}>{doc.intro}</T>
      {doc.sections.map((s) => (
        <View key={s.h} style={{ marginTop: 18 }}>
          <T size={17} w="b" style={{ marginBottom: 6 }}>{s.h}</T>
          {s.items.map((x, i) => (
            <View key={i} style={{ flexDirection: L.row, gap: 8, marginBottom: 6 }}>
              <T size={15} lh={25} color={C.primary}>•</T>
              <View style={{ flex: 1 }}><WithEmail text={x} /></View>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
export function TermsPage(_: ScreenProps) {
  const L = useL();
  return <Screen header={<Header title={L.t('tTerms')} />}><TermsBody /></Screen>;
}

/** When the terms change: show the new version and ask again. */
export function TermsUpdate(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const me = app.session.userId!;
  return (
    <Screen header={<Header title={L.t('tUpdatedTitle')} onBack={() => {}} />} footer={<Btn title={L.t('tAccept')} onPress={() => { repo.acceptTerms(me, TERMS_VERSION); app.pop(); }} />}>
      <View style={{ backgroundColor: C.selBg, borderRadius: 10, padding: 12, marginBottom: 14 }}><T size={14}>{L.t('tUpdatedSub')}</T></View>
      <TermsBody />
    </Screen>
  );
}

export function PrivacyPage(_: ScreenProps) {
  const L = useL();
  const doc = PRIVACY[L.lang];
  return (
    <Screen header={<Header title={doc.title} />}>
      <T size={13} color={C.sub}>{doc.updated}</T>
      {doc.sections.map((x) => (
        <View key={x.h} style={{ marginTop: 16 }}>
          <T size={17} w="b">{x.h}</T>
          {x.p.includes(HELP_EMAIL) ? <View style={{ marginTop: 4 }}><WithEmail text={x.p} /></View> : <T size={15} lh={25} style={{ marginTop: 4 }}>{x.p}</T>}
        </View>
      ))}
    </Screen>
  );
}

export function HelpPage(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const open = storesOn(db.settings);
  return (
    <Screen header={<Header title={L.t('help')} />}>
      <Pressable onPress={() => app.push('contactUs')} style={{ flexDirection: L.row, alignItems: 'center', gap: 10, backgroundColor: C.card, borderRadius: 12, padding: 14, marginBottom: 12 }}>
        <Icon name="chat" color={C.primary} />
        <View style={{ flex: 1 }}><T size={16} w="b">{L.t('cContactUs')}</T><T ltr size={13} color={C.sub}>{HELP_EMAIL}</T></View>
        <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />
      </Pressable>
      <View style={{ backgroundColor: C.notice, borderRadius: 10, padding: 12, marginBottom: 16 }}><T size={14}>{L.t('pOnlyChat')}</T></View>
      <TermsBody />
      {open ? (
        <>
          <T size={18} w="b" style={{ marginTop: 16, marginBottom: 8 }}>{L.t('refundsLbl')}</T>
          {REFUND_RULES.map((x, i) => <T key={i} size={15} lh={24} style={{ marginBottom: 10 }}>{`• ${L.tr(x)}`}</T>)}
        </>
      ) : null}
      <Btn v="ghost" style={{ marginTop: 12 }} title={L.t('tPrivacy')} onPress={() => app.push('privacy')} />
    </Screen>
  );
}
