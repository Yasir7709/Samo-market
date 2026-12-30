/**
 * Me (one account for everyone): profile, total sold (only me and Admin see SAR amounts), saved items, saved searches,
 * my purchases, alerts, language and auto translate, help, terms, privacy, log out, delete account.
 * Store rows appear only when stores are open. Also: seller profile, saved searches, purchases, help and privacy.
 */
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { APP_VERSION } from '../core/appVersion';
import { firstTab } from '../core/Shell';
import { storesOn } from '../config/features';
import { catOf, condOf, firstName, marketRepo, NOT_ALLOWED, totalSold } from '../data/market';
import { itemsSold, rating, repo, useDB } from '../data/repo';
import { isServer } from '../data/mode';
import { deleteAccount } from '../data/server/actions';
import { signOut } from '../data/server/auth';
import { ensureUser, loadAll, useNet } from '../data/server/sync';
import { blockedWith, canDirect, chatApi } from '../data/privacy';
import { purchasesOf, saleWindow } from '../data/purchases';
import { useBlockFlow } from './mprivacy';
import { ActivityIndicator } from 'react-native';
import { areaName, dateLabel } from '../i18n';
import { REFUND_RULES } from '../strings';
import { MARKET_TERMS } from '../strings7';
import { C } from '../theme';
import { Icon, IconName } from '../ui/Icon';
import { Avatar, Btn, Card, Choice, Empty, Gap, Header, IconBtn, Screen, Segments, SelectField, Sheet, SwitchRow, T } from '../ui/kit';
import { setThemeMode, themeMode, ThemeMode } from '../theme';
import { Stars } from './bits';
import { DemoAccounts } from './auth';
import { Grid } from './mhome';
import { LangChips } from './me';
import { RateBox } from './msell';
import type { ScreenProps } from './registry';
import { AreaSheet, ItemRow } from './shared';
import { UserAvatar } from '../ui/UserAvatar';
import { joinIso } from '../data/alerts';
import { adminPendingCount } from '../core/adminView';
import { Badge } from './alertsui';

function Row({ icon, title, sub, onPress }: { icon: IconName; title: string; sub?: string; onPress: () => void }) {
  const L = useL();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: L.row, alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.border, opacity: pressed ? 0.7 : 1 })}>
      <Icon name={icon} />
      <View style={{ flex: 1 }}>
        <T size={16} w="s">{title}</T>
        {sub ? <T size={13} color={C.sub}>{sub}</T> : null}
      </View>
      <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />
    </Pressable>
  );
}

/** "Total sold SAR 1,250 · 8 items · this month" — private (only this user and Admin). */
export function TotalSoldCard({ userId }: { userId: string }) {
  const L = useL();
  const db = useDB();
  const t = totalSold(db, userId);
  return (
    <View style={{ backgroundColor: C.money, borderRadius: 16, padding: 18, marginTop: 12 }}>
      <T size={14} color={C.onDarkSub}>{L.t('mTotalSold')}</T>
      <T size={32} w="b" color={C.white} lh={42}>{L.m(t.total)}</T>
      <T size={15} w="s" color={C.white}>{`${L.t('mItemsN', { n: t.count })} · ${L.t('mThisMonth', { p: L.m(t.month) })}`}</T>
      <T size={12} color={C.onDarkSub} style={{ marginTop: 6 }}>{L.t('mPrivateNote')}</T>
    </View>
  );
}

export function Me2(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [areaOpen, setAreaOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const s = app.session;
  const u = repo.user(s.userId);
  // Server: the language is saved in the profile too.
  useEffect(() => {
    if (isServer() && u && u.lang !== s.lang) repo.updateProfile(u.id, { lang: s.lang });
  }, [s.lang, u?.id]);
  const net = useNet();
  if (!u) {
    if (!isServer()) return null;
    // Server: the profile is still loading, or could not load (never a blank page).
    return (
      <Screen header={<Header title={L.t('profile')} />}>
        <View style={{ alignItems: 'center', paddingVertical: 30, gap: 12 }}>
          {net.phase === 'loading' ? <ActivityIndicator color={C.primary} /> : null}
          <T size={15} color={C.sub} center>{L.t(net.phase === 'loading' ? 'sLoading' : net.error === 'offline' ? 'sOffline' : net.error === 'missing_setup' ? 'sMissingSetup' : 'sError')}</T>
          {net.phase !== 'loading' ? <Btn v="outline" title={L.t('sTryAgain')} onPress={() => loadAll()} /> : null}
        </View>
        <Btn v="ghost" title={L.t('logOut')} onPress={() => signOut()} />
      </Screen>
    );
  }
  const server = isServer();
  const open = storesOn(db.settings);
  const store = u.storeId ? db.stores.find((x) => x.id === u.storeId) : undefined;
  const r = rating(db, 'user', u.id);
  const logout = () => {
    if (server) {
      signOut();
      return;
    }
    app.setSession({ userId: null, role: 'user' });
    app.resetTo();
    app.replace('welcome');
  };
  const del = async () => {
    if (!(await app.confirm({ title: L.t('mDeleteAccountQ'), text: L.t('delExplain'), yes: L.t('mYesDelete'), danger: true }))) return;
    if (server) {
      // Really deletes: photos, posts, saved data and private data. Old chats show "Deleted user".
      setDeleting(true);
      app.toast(L.t('sDeleting'));
      const r = await deleteAccount();
      setDeleting(false);
      app.toast(L.t(r.ok ? 'sDeleted' : r.kind === 'offline' ? 'sOffline' : 'sError'));
      return;
    }
    repo.deleteAccount(u.id);
    logout();
  };
  const pending = app.isAdminAccount ? adminPendingCount(db) : 0;
  return (
    <Screen header={<Header title={L.t('profile')} />}>
      {app.isAdminAccount ? (
        <Pressable onPress={() => app.switchView('admin')} accessibilityRole="button" accessibilityLabel={pending ? `${L.t('avAdminPanel')} (${pending})` : L.t('avAdminPanel')} style={({ pressed }) => ({ flexDirection: L.row, alignItems: 'center', gap: 12, backgroundColor: C.selBg, borderRadius: 12, padding: 14, marginBottom: 12, opacity: pressed ? 0.8 : 1 })}>
          <Icon name="shield" size={22} color={C.primary} />
          <View style={{ flex: 1 }}><T size={16} w="b">{L.t('avAdminPanel')}</T></View>
          {pending ? <Badge n={pending} /> : null}
          <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />
        </Pressable>
      ) : null}
      <Pressable onPress={() => app.push('editProfile')}>
        <Card>
          <View style={{ flexDirection: L.row, alignItems: 'center', gap: 14 }}>
            <UserAvatar userId={u.id} name={u.name} size={56} />
            <View style={{ flex: 1 }}>
              <T size={18} w="b">{u.name}</T>
              {u.email ? <T ltr size={14} color={C.sub}>{u.email}</T> : null}
              <T size={13} color={C.sub}>{r.n ? L.t('ratingN', { a: r.avg, n: r.n }) : L.t('noRatings')}</T>
            </View>
            <Icon name="edit" size={20} color={C.sub} />
          </View>
        </Card>
      </Pressable>
      <TotalSoldCard userId={u.id} />
      {u.suspended ? <T size={14} color={C.brown} style={{ marginTop: 10 }}>{L.t('suspendedMsg', { r: u.suspended.reason })}</T> : null}
      <Gap h={8} />
      <Row icon="heart" title={L.t('savedItems')} onPress={() => app.push('saved')} />
      <Row icon="bell" title={L.t('mSavedSearches')} sub={`${(db.savedSearches ?? []).filter((x) => x.userId === u.id).length}`} onPress={() => app.push('savedSearches')} />
      <Row icon="tag" title={L.t('mMyPurchases')} onPress={() => app.push('purchases')} />
      <Row icon="bell" title={L.t('mAlerts')} onPress={() => app.push('notices')} />
      <Row icon="chat" title={L.t('cContactUs')} onPress={() => app.push('contactUs')} />
      <Row icon="list" title={L.t('cMyTickets')} sub={(db.tickets ?? []).filter((t) => t.userId === u.id && t.status === 'answered').length ? L.t('cStatusAnswered') : undefined} onPress={() => app.push('myTickets')} />
      <Row icon="shield" title={L.t('help')} onPress={() => app.push('help')} />
      <Row icon="list" title={L.t('termsTitle')} onPress={() => app.push('terms')} />
      <Row icon="shield" title={L.t('mPrivacy')} onPress={() => app.push('privacy')} />
      {open ? (
        <>
          <Row icon="receipt" title={L.t('myOrders')} onPress={() => app.setTab('orders')} />
          {store ? (
            store.status === 'approved' || store.status === 'suspended'
              ? <Row icon="store" title={L.t('myStore')} sub={`${L.tr(store.name)} · ${L.t('openStoreMode')}`} onPress={() => { app.setSession({ role: 'store' }); app.resetTo(firstTab('store', s.tablet)); }} />
              : <Row icon="store" title={L.t('myStore')} sub={L.t('continueSetup')} onPress={() => app.push('wizard')} />
          ) : <Row icon="store" title={L.t('addMyStore')} onPress={() => { repo.createStoreDraft(u.id); app.push('wizard'); }} />}
        </>
      ) : null}
      <T size={17} w="b" style={{ marginTop: 18, marginBottom: 2 }}>{L.t('bSettings')}</T>
      <Row icon="bell" title={L.t('nTitle')} onPress={() => app.push('notifSettings')} />
      <Row icon="shield" title={L.t('pwChange')} onPress={() => app.push('changePassword')} />
      <Row icon="shield" title={L.t('bBlockedUsers')} sub={u.blocked.length ? String(u.blocked.length) : undefined} onPress={() => app.push('blockedUsers')} />
      <Row icon="trash" title={L.t('deleteAccount')} sub={L.t('delExplain')} onPress={del} />
      <Gap h={16} />
      <LangChips />
      <T size={15} w="s" style={{ marginTop: 16, marginBottom: 8 }}>{L.t('apTitle')}</T>
      <Segments items={[{ id: 'light', title: L.t('apLight') }, { id: 'dark', title: L.t('apDark') }, { id: 'system', title: L.t('apSystem') }]} value={themeMode()} onChange={(v) => setThemeMode(v as ThemeMode)} />
      <View style={{ marginTop: 16 }}><SelectField label={L.t('myArea')} value={areaName(s.area, L.lang)} onPress={() => setAreaOpen(true)} /></View>
      <Card style={{ marginTop: 16 }}>
        <SwitchRow title={L.t('sound')} on={s.sound} onChange={(v) => app.setSession({ sound: v })} />
        {!server ? <SwitchRow title={L.t('demoMode')} sub={L.t('demoModeSub')} on={s.demo} onChange={(v) => app.setSession({ demo: v })} /> : null}
      </Card>
      {s.demo && !server ? (
        <View style={{ marginTop: 16, gap: 10 }}>
          <DemoAccounts />
          <Btn v="outline" title={L.t('resetDemo')} onPress={() => { repo.reset(); app.setSession({ seen: repo.get().notices.map((n) => n.id) }); app.toast(L.t('resetDone')); }} />
        </View>
      ) : null}
      <Btn v="ghost" title={L.t('logOut')} style={{ marginTop: 12 }} onPress={logout} />
      <Btn v="ghost" title={L.t('deleteAccount')} busy={deleting} onPress={del} />
      <T size={12} color={C.sub} center>{L.t('version', { v: APP_VERSION })}</T>
      <AreaSheet visible={areaOpen} value={s.area} onPick={(a) => { app.setSession({ area: a }); repo.updateProfile(u.id, { area: a }); }} onClose={() => setAreaOpen(false)} />
    </Screen>
  );
}

/**
 * A person's profile, the same page for everyone (sellers and buyers): first name, member since, rating and reviews,
 * how many items they sold (a count, never SAR amounts), and their items for sale ("No items for sale" if none).
 * Never a phone number or an email. Block and Report are in the "..." menu. Blocked people cannot open each other's profile.
 */
export function SellerProfile({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [looked, setLooked] = useState(!isServer());
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  useEffect(() => {
    if (isServer()) ensureUser(params.userId).finally(() => setLooked(true));
  }, [params.userId]);
  const blockFlow = useBlockFlow();
  const u = repo.user(params.userId);
  const title = L.t('profile');
  if (!u) return <Screen header={<Header title={title} />}>{looked ? <T>{L.t('bNotAvailable')}</T> : <View style={{ alignItems: 'center', paddingVertical: 40 }}><ActivityIndicator color={C.primary} /></View>}</Screen>;
  // Blocked (either way): the profile is not shown.
  if (u.id !== app.session.userId && app.session.role !== 'admin' && blockedWith(db, app.session.userId, u.id)) return <Screen header={<Header title={title} />}><T>{L.t('bNotAvailable')}</T></Screen>;
  const r = rating(db, 'user', u.id);
  const soldN = itemsSold(db, u.id);
  const mine = app.session.userId === u.id || app.session.role === 'admin';
  const other = u.id !== app.session.userId && app.session.role !== 'admin';
  const items = db.items.filter((x) => x.sellerId === u.id && (x.status === 'active' || x.status === 'hold') && !x.hidden && x.id !== params.exceptId);
  const reviews = db.reviews.filter((x) => x.target === 'user' && x.targetId === u.id).sort((a, b) => b.at - a.at).slice(0, 10);
  return (
    <Screen header={<Header title={title} right={other ? <IconBtn name="more" label={L.t('moreActions')} onPress={() => setMenu(true)} bg={C.tab} /> : undefined} />}>
      <Card>
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 14 }}>
          <UserAvatar userId={u.id} name={u.name} size={60} enlarge />
          <View style={{ flex: 1 }}>
            <T size={20} w="b">{firstName(u.name)}</T>
            <T size={13} color={C.sub}>{L.t('mMemberSince', { d: dateLabel(u.createdAt, L.lang) + ' ' + new Date(u.createdAt).getFullYear() })}</T>
            <T size={13} color={C.sub}>{`${r.n ? L.t('ratingN', { a: r.avg, n: r.n }) : L.t('noRatings')} · ${L.t('mItemsSoldN', { n: soldN })}`}</T>
          </View>
        </View>
        <T size={12} color={C.sub} style={{ marginTop: 8 }}>{L.t('pOnlyChat')}</T>
      </Card>
      {other && canDirect(db, app.session.userId, u.id) ? (
        <Btn style={{ marginTop: 12 }} icon="chat" title={L.t('dMessage')} onPress={() => {
          const r = chatApi.openDirect(app.session.userId!, u.id);
          if (r === 'too_many') return app.toast(L.t('dTooMany'));
          if (!r) return app.toast(L.t('sNotAvailable'));
          app.push('chat', { chatId: r });
        }} />
      ) : null}
      {mine ? <TotalSoldCard userId={u.id} /> : null}
      {reviews.length ? (
        <>
          <T size={18} w="b" style={{ marginTop: 18, marginBottom: 4 }}>{`${L.t('uReviews')} (${r.n})`}</T>
          {reviews.map((rv) => (
            <View key={rv.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.border }}>
              <Stars value={rv.stars} size={16} />
              {(rv.text.en ?? rv.text.ar ?? '').trim() ? <T size={14} color={C.ink} style={{ marginTop: 2 }} auto>{rv.text[L.lang] ?? rv.text.en ?? rv.text.ar ?? ''}</T> : null}
              <T size={12} color={C.sub}>{dateLabel(rv.at, L.lang)}</T>
            </View>
          ))}
        </>
      ) : null}
      <T size={18} w="b" style={{ marginTop: 18, marginBottom: 10 }}>{L.t('uItemsForSale')}</T>
      {items.length ? <Grid items={items} /> : <Empty text={L.t('uNoItems')} />}
      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <View style={{ gap: 10 }}>
          <Choice title={L.t('bBlockUser')} left={<Icon name="shield" />} onPress={async () => { setMenu(false); if (await blockFlow(u.id, firstName(u.name))) app.pop(); }} />
          <Choice title={L.t('reportUser')} left={<Icon name="flag" color={C.brown} />} onPress={() => { setMenu(false); setReporting(true); }} />
        </View>
      </Sheet>
      {/* Report this person: a short list of reasons (including "Bad profile photo"). */}
      <Sheet visible={reporting} onClose={() => setReporting(false)}>
        <T size={20} w="b" style={{ marginBottom: 10 }}>{L.t('rpReportPerson')}</T>
        <View style={{ gap: 10 }}>
          {(['rPhoto', 'rScam', 'rOther'] as const).map((rr) => (
            <Choice key={rr} title={L.t(rr)} onPress={() => { repo.report('user', u.id, app.session.userId!, rr); setReporting(false); app.toast(L.t('reportSent')); }} />
          ))}
          <Choice title={L.t('cancel')} onPress={() => setReporting(false)} />
        </View>
      </Sheet>
    </Screen>
  );
}

export function SavedSearches(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const list = (db.savedSearches ?? []).filter((x) => x.userId === app.session.userId);
  return (
    <Screen header={<Header title={L.t('mSavedSearches')} />}>
      {list.length ? list.map((s) => (
        <View key={s.id} style={{ flexDirection: L.row, alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border }}>
          <Icon name="bell" color={C.primary} />
          <View style={{ flex: 1 }}>
            <T size={16} w="s">{[s.q, s.cat ? L.tr(catOf(db, s.cat).name) : '', s.max ? L.t('mUnder', { p: L.m(s.max) }) : '', s.cond ? L.tr(condOf(s.cond).name) : '', s.area ? areaName(s.area, L.lang) : ''].filter(Boolean).join(' · ') || L.t('mAll')}</T>
            <T size={13} color={C.sub}>{dateLabel(s.at, L.lang)}</T>
          </View>
          <Pressable onPress={() => marketRepo.deleteSearch(s.id)} hitSlop={8}><Icon name="trash" color={C.brown} /></Pressable>
        </View>
      )) : <Empty text={L.t('noneHere')} icon="bell" />}
    </Screen>
  );
}

/** My purchases: the price the seller entered (only the buyer, the seller and Admin see it; never the seller's total).
 *  "Rate or check the price" opens the same window as after the sale (rate, "Wrong price?", "I didn't buy this"). */
export function Purchases2(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const list = purchasesOf(db, me);
  return (
    <Screen header={<Header title={L.t('mMyPurchases')} />}>
      {list.length ? list.map((pu) => {
        const it = db.items.find((x) => x.id === pu.itemId);
        const seller = repo.user(pu.sellerId);
        return (
          <View key={pu.saleId}>
            <ItemRow pic={it?.thumbs?.[0] ?? it?.photos[0] ?? pu.photo ?? ''} title={it?.title[L.lang] ?? it?.title.en ?? it?.title.ar ?? pu.title} onPress={() => it && app.push('item', { itemId: it.id })}
              line={joinIso(seller?.name ?? pu.sellerName, dateLabel(pu.at, L.lang))} line2={L.t('bYouPaid', { p: L.m(pu.price) })} />
            {pu.iRated ? <View style={{ marginBottom: 8 }}><T size={14} w="s" color={C.sub}>{L.t('rYouRated')}</T></View> : null}
            <Btn small v="outline" style={{ alignSelf: L.rtl ? 'flex-end' : 'flex-start', marginBottom: 10 }} title={L.t('bOpen')} onPress={() => saleWindow.open(pu.saleId)} />
          </View>
        );
      }) : <Empty text={L.t('noneHere')} icon="tag" />}
    </Screen>
  );
}

export function Help2(_: ScreenProps) {
  const L = useL();
  const db = useDB();
  const open = storesOn(db.settings);
  return (
    <Screen header={<Header title={L.t('help')} />}>
      <T size={18} w="b" style={{ marginBottom: 8 }}>{L.t('termsTitle')}</T>
      {MARKET_TERMS.map((x, i) => <T key={i} size={15} lh={24} style={{ marginBottom: 10 }}>{`${i + 1}. ${L.tr(x)}`}</T>)}
      <T size={18} w="b" style={{ marginTop: 8, marginBottom: 8 }}>{L.t('mNotAllowedTitle')}</T>
      <T size={15} lh={24}>{NOT_ALLOWED.map((x) => L.tr(x)).join(' · ')}</T>
      {open ? (
        <>
          <T size={18} w="b" style={{ marginTop: 16, marginBottom: 8 }}>{L.t('refundsLbl')}</T>
          {REFUND_RULES.map((x, i) => <T key={i} size={15} lh={24} style={{ marginBottom: 10 }}>{`• ${L.tr(x)}`}</T>)}
        </>
      ) : null}
      <T size={18} w="b" style={{ marginTop: 16, marginBottom: 8 }}>{L.t('mPrivacy')}</T>
      <T size={15} lh={24}>{L.t('mPrivacyText')}</T>
    </Screen>
  );
}

export function MarketTerms(_: ScreenProps) {
  const L = useL();
  return (
    <Screen header={<Header title={L.t('termsTitle')} />}>
      {MARKET_TERMS.map((x, i) => <T key={i} size={15} lh={24} style={{ marginBottom: 10 }}>{`${i + 1}. ${L.tr(x)}`}</T>)}
      <T size={17} w="b" style={{ marginTop: 8, marginBottom: 8 }}>{L.t('mNotAllowedTitle')}</T>
      <T size={15} lh={24}>{NOT_ALLOWED.map((x) => L.tr(x)).join(' · ')}</T>
    </Screen>
  );
}

export function Privacy(_: ScreenProps) {
  const L = useL();
  return (
    <Screen header={<Header title={L.t('mPrivacy')} />}>
      <T size={16} lh={26}>{L.t('mPrivacyText')}</T>
    </Screen>
  );
}
