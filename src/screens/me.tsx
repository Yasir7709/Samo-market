import React, { useState } from 'react';
import { blockedWith, chatApi, savedGoneIds, sellerSuspended } from '../data/privacy';
import { Platform, Pressable, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { firstTab } from '../core/Shell';
import { balanceOf, itemsSold, rating, repo, useDB } from '../data/repo';
import { ago, areaName, normalizeDigits } from '../i18n';
import { UserTermsBody } from './terms';
import { C } from '../theme';
import { Icon, IconName } from '../ui/Icon';
import { Avatar, Btn, Card, Chip, Empty, Field, Gap, Header, Notice, Screen, SelectField, Sheet, SwitchRow, T } from '../ui/kit';
import { DemoAccounts } from './auth';
import { trActions, useTr } from '../core/translate';
import { orderLine, orderPic, orderTitle } from './orders';
import type { ScreenProps } from './registry';
import { PayBalanceSheet } from './seller';
import { AreaSheet, ItemRow } from './shared';

function Row({ icon, title, sub, onPress, tone }: { icon: IconName; title: string; sub?: string; onPress: () => void; tone?: string }) {
  const L = useL();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: L.row, alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.border, opacity: pressed ? 0.7 : 1 })}>
      <Icon name={icon} color={tone ?? C.ink} />
      <View style={{ flex: 1 }}>
        <T size={16} w="s" color={tone ?? C.ink}>{title}</T>
        {sub ? <T size={13} color={C.sub}>{sub}</T> : null}
      </View>
      <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />
    </Pressable>
  );
}

export function Me(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [payOpen, setPayOpen] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [areaOpen, setAreaOpen] = useState(false);
  const s = app.session;
  const u = repo.user(s.userId);
  if (!u) return null;
  const bal = balanceOf(db, u.id);
  const store = u.storeId ? db.stores.find((x) => x.id === u.storeId) : undefined;
  const r = rating(db, 'user', u.id);
  const logout = () => {
    app.setSession({ userId: null, role: 'user' });
    app.resetTo();
    app.replace('welcome');
  };
  if (s.role === 'admin') {
    return (
      <Screen header={<Header title={L.t('profile')} />}>
        <Card><T size={18} w="b">{u.name}</T><T size={14} color={C.sub}>{L.t('admin')}</T></Card>
        <Gap h={16} />
        <LangChips />
        <Gap h={16} />
        <DemoAccounts />
        <Btn v="outline" title={L.t('resetDemo')} style={{ marginTop: 16 }} onPress={() => { repo.reset(); app.toast(L.t('resetDone')); }} />
        <Btn v="ghost" title={L.t('logOut')} onPress={logout} />
      </Screen>
    );
  }
  return (
    <Screen header={<Header title={L.t('profile')} />}>
      <Pressable onPress={() => app.push('editProfile')}>
        <Card>
          <View style={{ flexDirection: L.row, alignItems: 'center', gap: 14 }}>
            <Avatar name={u.name} size={56} />
            <View style={{ flex: 1 }}>
              <T size={18} w="b">{u.name}</T>
              <T ltr size={14} color={C.sub}>{'‎' + u.phone + '‎'}</T>
              <T size={13} color={C.sub}>{L.t('itemsSoldN', { n: itemsSold(db, u.id) })} · {r.n ? L.t('ratingN', { a: r.avg, n: r.n }) : L.t('noRatings')}</T>
            </View>
            <Icon name="edit" size={20} color={C.sub} />
          </View>
        </Card>
      </Pressable>
      {u.suspended ? <Notice style={{ marginTop: 12 }} text={L.t('suspendedMsg', { r: u.suspended.reason })} /> : null}
      <Pressable onPress={() => app.push('balance')}>
        <Card style={{ marginTop: 12 }}>
          <T size={14} color={C.sub}>{L.t('balanceTitle')}</T>
          <View style={{ flexDirection: L.row, alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <T size={22} w="b" color={bal > 0 ? C.brown : C.primary}>{bal > 0 ? L.t('youOweX', { p: L.m(bal) }) : bal < 0 ? L.t('credit', { p: L.m(-bal) }) : L.t('balanceZero')}</T>
            </View>
            {bal > 0 ? <Btn small title={L.t('payNowBtn')} onPress={() => setPayOpen(true)} /> : <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />}
          </View>
        </Card>
      </Pressable>
      <Gap h={8} />
      <Row icon="grid" title={L.t('myPosts')} onPress={() => app.push('myPosts')} />
      <Row icon="tag" title={L.t('myPurchases')} onPress={() => app.push('purchases')} />
      <Row icon="heart" title={L.t('savedItems')} onPress={() => app.push('saved')} />
      <Row icon="clock" title={L.t('myBookings')} onPress={() => app.push('bookings')} />
      <Row icon="bell" title={L.t('notifications')} onPress={() => app.push('notices')} />
      <Row icon="shield" title={L.t('help')} onPress={() => app.push('help')} />
      {store ? (
        store.status === 'approved' || store.status === 'suspended' ? (
          <Row icon="store" title={L.t('myStore')} sub={`${L.tr(store.name)} · ${L.t('openStoreMode')}`} onPress={() => { app.setSession({ role: 'store' }); app.resetTo(firstTab('store', s.tablet)); }} />
        ) : (
          <Row icon="store" title={L.t('myStore')} sub={`${L.t(store.status === 'draft' ? 'stDraft' : store.status === 'changes' ? 'stChanges' : 'stPending')}${store.statusReason ? ': ' + store.statusReason : ''} · ${L.t('continueSetup')}`} onPress={() => app.push('wizard')} />
        )
      ) : (
        <Row icon="store" title={L.t('addMyStore')} onPress={() => { repo.createStoreDraft(u.id); app.push('wizard'); }} />
      )}
      <Gap h={16} />
      <LangChips />
      <View style={{ marginTop: 16 }}><SelectField label={L.t('myArea')} value={areaName(s.area, L.lang)} onPress={() => setAreaOpen(true)} /></View>
      <Card style={{ marginTop: 16 }}>
        <SwitchRow title={L.t('sound')} on={s.sound} onChange={(v) => app.setSession({ sound: v })} />
        <SwitchRow title={L.t('demoMode')} sub={L.t('demoModeSub')} on={s.demo} onChange={(v) => app.setSession({ demo: v })} />
      </Card>
      {s.demo ? (
        <View style={{ marginTop: 16, gap: 10 }}>
          <DemoAccounts />
          <Btn v="outline" title={L.t('resetDemo')} onPress={() => { repo.reset(); app.setSession({ seen: repo.get().notices.map((n) => n.id) }); app.toast(L.t('resetDone')); }} />
        </View>
      ) : null}
      <Btn v="ghost" title={L.t('logOut')} style={{ marginTop: 12 }} onPress={logout} />
      <Btn v="ghost" title={L.t('deleteAccount')} onPress={() => setDelOpen(true)} />
      <T size={12} color={C.sub} center>{L.t('version')}</T>
      <PayBalanceSheet visible={payOpen} onClose={() => setPayOpen(false)} />
      <AreaSheet visible={areaOpen} value={s.area} onPick={(a) => { app.setSession({ area: a }); repo.updateProfile(u.id, { area: a }); }} onClose={() => setAreaOpen(false)} />
      <Sheet visible={delOpen} onClose={() => setDelOpen(false)}>
        <T size={20} w="b">{L.t('deleteAccount')}</T>
        <T size={15} color={C.sub} style={{ marginTop: 6 }}>{L.t('deleteAccountSure')}</T>
        <View style={{ gap: 10, marginTop: 16 }}>
          <Btn v="danger" title={L.t('deleteAccount')} onPress={() => { repo.deleteAccount(u.id); setDelOpen(false); logout(); }} />
          <Btn v="ghost" title={L.t('cancel')} onPress={() => setDelOpen(false)} />
        </View>
      </Sheet>
    </Screen>
  );
}

export function LangChips() {
  const app = useApp();
  const L = useL();
  return (
    <View>
      <T size={15} w="s" style={{ marginBottom: 8 }}>{L.t('language')}</T>
      <View style={{ flexDirection: L.row, gap: 10 }}>
        <Chip title="العربية" selected={app.session.lang === 'ar'} onPress={() => app.setSession({ lang: 'ar' })} style={{ flex: 1 }} />
        <Chip title="English" selected={app.session.lang === 'en'} onPress={() => app.setSession({ lang: 'en' })} style={{ flex: 1 }} />
      </View>
      <TranslateSettings />
    </View>
  );
}

/** Settings > Language: Auto translate (on by default, remembered) and the language download status. */
export function TranslateSettings() {
  const L = useL();
  const tr = useTr();
  const status = { ready: L.t('trReady'), not_downloaded: L.t('trNotDownloaded'), downloading: L.t('trDownloading'), slow: L.t('trSlow'), unsupported: L.t('trUnsupported') }[tr.status];
  return (
    <View style={{ marginTop: 12 }}>
      <SwitchRow title={L.t('autoTranslate')} sub={L.t('autoTranslateSub')} on={tr.auto} onChange={trActions.setAuto} />
      <View style={{ flexDirection: L.row, alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}><T size={14} color={tr.status === 'ready' ? C.primary : C.sub} w="s">{L.t('trStatusLbl', { s: status })}</T></View>
        {tr.status === 'not_downloaded' || tr.status === 'downloading' ? <Btn small title={L.t('downloadBtn')} busy={tr.status === 'downloading'} onPress={() => trActions.download()} /> : null}
        {tr.status === 'slow' ? <Btn small title={L.t('tryAgain')} onPress={trActions.tryAgain} /> : null}
      </View>
      {tr.status === 'slow' ? <TrSlowHelp /> : null}
    </View>
  );
}
/** Name, phone (new number confirmed with the code 123456), email. No profile picture: initials only. */
export function EditProfile(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const u = repo.user(app.session.userId)!;
  const [name, setName] = useState(u.name);
  const [phone, setPhone] = useState(u.phone.replace(/^\+966\s?/, ''));
  const [email, setEmail] = useState(u.email ?? '');
  const save = () => {
    repo.updateProfile(u.id, { name: name.trim() || u.name });
    void email;
    const digits = normalizeDigits(phone).replace(/\D/g, '');
    const newPhone = `+966 ${digits.slice(-9)}`;
    if (digits.length >= 9 && newPhone.replace(/\D/g, '') !== u.phone.replace(/\D/g, '')) {
      app.toast(L.t('newPhoneCode'));
      return app.replace('otp', { phone: newPhone, purpose: 'changePhone' });
    }
    app.toast(L.t('profileSaved'));
    app.pop();
  };
  return (
    <Screen header={<Header title={L.t('editProfile')} />} footer={<Btn title={L.t('save')} onPress={save} />}>
      <View style={{ alignItems: 'center', marginVertical: 8 }}><Avatar name={name || '?'} size={72} /></View>
      <Field label={L.t('yourName')} value={name} onChangeText={setName} maxLength={40} />
      <Field style={{ marginTop: 14 }} label={L.t('phoneLabel')} value={phone} onChangeText={(s) => setPhone(normalizeDigits(s).replace(/[^\d ]/g, ''))} keyboardType="phone-pad" prefix="+966" dir="ltr" />
      <Field style={{ marginTop: 14 }} label={L.t('emailOptional')} value={email} onChangeText={setEmail} keyboardType="email-address" dir="ltr" />
    </Screen>
  );
}

export function Help(_: ScreenProps) {
  const L = useL();
  return (
    <Screen header={<Header title={L.t('help')} />}>
      <T size={18} w="b" style={{ marginBottom: 8 }}>{L.t('userTermsTitle')}</T>
      <UserTermsBody />
      <T size={13} color={C.sub} style={{ marginTop: 8 }}>{L.t('mlkitNote')}</T>
    </Screen>
  );
}

export function Notices(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const list = db.notices.filter((n) => n.userId === app.session.userId).slice().reverse();
  return (
    <Screen header={<Header title={L.t('notifications')} />}>
      {list.length ? list.map((n) => (
        <Pressable key={n.id} onPress={() => app.openLink(n.link)} style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border }}>
          <T size={15}>{L.tr(n.text)}</T>
          <T size={12} color={C.sub}>{ago(n.at, L.lang)}</T>
        </Pressable>
      )) : <Empty text={L.t('noNotices')} icon="bell" />}
    </Screen>
  );
}

export function Saved(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  // Blocked either way: their posts do not show here either.
  const me = app.session.userId!;
  const list = db.items.filter((x) => x.savedBy.includes(me) && x.status !== 'removed' && !blockedWith(db, me, x.sellerId) && !(x.hidden && x.hiddenBy === 'admin') && !sellerSuspended(db, x.sellerId));
  // Saved posts that were removed or hidden: "This item is no longer available" (no photo, title or price), with a way to take them out.
  const gone = savedGoneIds(db, me);
  return (
    <Screen header={<Header title={L.t('savedItems')} />}>
      {list.map((it) => (
        <ItemRow key={it.id} pic={it.thumbs?.[0] ?? it.photos[0]} title={it.title[L.lang] ?? it.title.en ?? it.title.ar ?? ''} onPress={() => app.push('item', { itemId: it.id })} line={<T size={15} w="b" color={C.primary}>{L.m(it.price)}</T>} />
      ))}
      {gone.map((id) => (
        <View key={id} style={{ flexDirection: L.row, alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border }}>
          <View style={{ width: 64, height: 64, borderRadius: 10, backgroundColor: C.tab, alignItems: 'center', justifyContent: 'center' }}><Icon name="heart" size={22} color={C.sub} /></View>
          <View style={{ flex: 1 }}><T size={15} w="s" color={C.sub}>{L.t('shGone')}</T></View>
          <Pressable hitSlop={10} accessibilityLabel={L.t('unsaved')} onPress={() => chatApi.unsave(id, me)}><Icon name="trash" color={C.brown} /></Pressable>
        </View>
      ))}
      {!list.length && !gone.length ? <Empty text={L.t('noneHere')} icon="heart" /> : null}
    </Screen>
  );
}

export function Purchases(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const sales = db.sales.filter((s) => s.buyerId === me);
  const orders = db.orders.filter((o) => o.buyerId === me && o.kind === 'order');
  return (
    <Screen header={<Header title={L.t('myPurchases')} />}>
      {sales.map((s) => {
        const it = db.items.find((x) => x.id === s.itemId);
        return <ItemRow key={s.id} pic={it?.thumbs?.[0] ?? it?.photos[0] ?? ''} title={it?.title[L.lang] ?? it?.title.en ?? it?.title.ar ?? ''} onPress={() => app.push('confirmSale', { saleId: s.id })} line={<T size={15} w="b" color={C.primary}>{L.m(s.price)}</T>} line2={`${L.t('paidCash')} · ${ago(s.at, L.lang)}`} tag={s.buyerStatus === 'pending' ? L.t('pleaseConfirm') : null} />;
      })}
      {orders.map((o) => <ItemRow key={o.id} pic={orderPic(o)} title={orderTitle(o, L)} line={orderLine(o, L)} onPress={() => app.push('orderDetail', { orderId: o.id })} />)}
      {!sales.length && !orders.length ? <Empty text={L.t('noneHere')} /> : null}
    </Screen>
  );
}

export function Bookings(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const list = db.orders.filter((o) => o.buyerId === app.session.userId && o.kind === 'booking');
  return (
    <Screen header={<Header title={L.t('myBookings')} />}>
      {list.length ? list.map((o) => <ItemRow key={o.id} pic={orderPic(o)} title={orderTitle(o, L)} line={`${L.tr(db.stores.find((s) => s.id === o.storeId)?.name)} · ${orderLine(o, L)}`} onPress={() => app.push('orderDetail', { orderId: o.id })} />) : <Empty text={L.t('noneHere')} icon="clock" />}
    </Screen>
  );
}

/** Short help when the language download is slow (fits iPhone or Android). */
export function TrSlowHelp() {
  const L = useL();
  return (
    <View style={{ backgroundColor: C.notice, borderRadius: 10, padding: 10, marginTop: 8 }}>
      <T size={13} lh={19}>{Platform.OS === 'android' ? L.t('trHelpAndroid') : L.t('trHelpIos')}</T>
    </View>
  );
}
