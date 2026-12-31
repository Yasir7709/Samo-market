import { tapFeel } from '../core/haptics';
import { desktopWeb } from '../core/desktop';
/**
 * My posts (Active, On hold, Sold) and removing a post: "Who bought it?" (people who messaged + "Someone else",
 * small "I didn't sell it, remove it") → "How much did you sell it for?" (filled in) → "Nice sale!" with a small animation.
 * No fees and no buyer approval. The seller can correct their own sold price later; both can rate each other.
 */
import { hasContactInfo } from '../data/contact';
import { hasOffensive } from '../data/offensive';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, Text, View } from 'react-native';
import { clockNow } from '../core/clock';
import { useApp, useL } from '../core/ctx';
import { marketRepo, totalSold } from '../data/market';
import { repo, useDB } from '../data/repo';
import { ago, cleanPriceInput, dateLabel, parsePrice } from '../i18n';
import { C } from '../theme';
import { Icon } from '../ui/Icon';
import { Avatar, Btn, Card, Chip, ChipRow, Empty, Field, Header, LinkBtn, Notice, Pic, Screen, Sheet, T, useInterval } from '../ui/kit';
import { Stars, useTitle } from './bits';
import { sharePost } from './mpost';
import type { ScreenProps } from './registry';
import { ItemRow, statusLabel } from './shared';
import { useCancelHold } from './chat';
import { PostBody } from './postbody';
import { firstName } from '../data/market';
import { countdown } from '../i18n';
import { needLogin, openSell } from '../core/loginGate';
import { UserAvatar } from '../ui/UserAvatar';
import { useAlertsRead } from '../core/useAlertsRead';
import { useAccountLoading } from '../core/useAccountLoading';

/** After rating, My posts opens on "Sold". */
export const postsSeg: { next: 'active' | 'hold' | 'sold' | null } = { next: null };
export function MyPosts2(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const accountLoading = useAccountLoading();
  const [, tick] = useState(0);
  useInterval(() => tick((n) => n + 1), 1000);
  const me = app.session.userId!;
  const [seg, setSeg] = useState<'active' | 'hold' | 'sold'>(() => { const n = postsSeg.next ?? 'active'; postsSeg.next = null; return n; });
  const mine = db.items.filter((x) => x.sellerId === me);
  const shown = mine.filter((x) => x.status === seg).sort((a, b) => b.createdAt - a.createdAt);
  const labels = { active: L.t('active'), hold: L.t('onHold'), sold: L.t('sold') };
  const desktop = desktopWeb(app.width);
  return (
    <Screen header={<Header title={L.t('mMyPosts')} right={<Btn small icon="plus" title={L.t('mSell')} onPress={() => openSell(app)} />} />}>
      <ChipRow>
        {(['active', 'hold', 'sold'] as const).map((s) => <Chip key={s} selected={seg === s} onPress={() => setSeg(s)} title={`${labels[s]} (${mine.filter((x) => x.status === s).length})`} />)}
      </ChipRow>
      <View nativeID={desktop ? 'desktop-posts-dashboard' : undefined} style={{ marginTop: desktop ? 18 : 8, ...(desktop && shown.length ? { flexDirection: L.row, flexWrap: 'wrap', gap: 14 } : null) }}>
        {shown.length ? shown.map((it) => {
          const sale = it.saleId ? db.sales.find((s) => s.id === it.saleId) : undefined;
          if (desktop) return (
            <Pressable key={it.id} accessibilityRole="button" onPress={() => app.push('myPost', { itemId: it.id })}
              style={({ pressed }) => ({ width: '48%', flexDirection: L.row, alignItems: 'center', gap: 14, padding: 14, backgroundColor: pressed ? C.selBg : C.card, borderWidth: 1, borderColor: C.border, borderRadius: 14 })}>
              <Pic pic={it.thumbs?.[0] ?? it.photos[0]} w={90} h={90} radius={10} />
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <T size={17} w="b">{it.title[L.lang] ?? it.title.en ?? it.title.ar ?? ''}</T>
                <T size={17} w="b" color={C.primary}>{L.m(sale?.price ?? it.price)}</T>
                <T size={13} color={C.sub}>{it.hidden ? L.t(it.hiddenBy === 'admin' ? 'mHiddenAdmin' : 'mHiddenStale') : it.askedAt ? L.t('mStillQ') : statusLabel(it, L) ?? labels[seg]}</T>
              </View>
              <Icon name="forward" rtl={L.rtl} size={18} color={C.sub} />
            </Pressable>
          );
          return (
            <ItemRow key={it.id} pic={it.thumbs?.[0] ?? it.photos[0]} title={it.title[L.lang] ?? it.title.en ?? it.title.ar ?? ''} onPress={() => app.push('myPost', { itemId: it.id })}
              line={<T size={15} w="b" color={C.primary}>{sale ? L.m(sale.price) : L.m(it.price)}</T>}
              line2={it.hidden ? (it.hiddenBy === 'admin' ? L.t('mHiddenAdmin') : L.t('mHiddenStale')) : sale ? dateLabel(sale.at, L.lang) : ago(it.createdAt, L.lang)}
              tag={it.askedAt && !it.hidden ? L.t('mStillQ') : statusLabel(it, L)} />
          );
        }) : accountLoading ? <View style={{ alignItems: 'center', paddingVertical: 40, gap: 12 }}><ActivityIndicator color={C.primary} /><T size={14} color={C.sub}>{L.t('sLoading')}</T></View> : <Empty text={L.t('noneHere')} />}
      </View>
    </Screen>
  );
}

export function MyPost2({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  useAlertsRead({ itemId: params.itemId });
  const it = db.items.find((x) => x.id === params.itemId);
  const title = useTitle(it?.title);
  const [fix, setFix] = useState(false);
  const cancelHold = useCancelHold();
  const [, tick] = useState(0);
  useInterval(() => tick((n) => n + 1), 1000);
  if (!it) return null;
  const sale = it.saleId ? db.sales.find((s) => s.id === it.saleId) : undefined;
  const holder = it.status === 'hold' && it.hold?.buyerId ? repo.user(it.hold.buyerId) : undefined;
  const buyer = sale?.buyerId ? repo.user(sale.buyerId) : undefined;
  const open = it.status === 'active' || it.status === 'hold';
  // Hidden by Admin: the reason and Admin's message; the seller edits and asks for a review (only Admin can show it again).
  const adminHidden = !!it.hidden && it.hiddenBy === 'admin';
  // Right after posting: "Your post is live", with Edit and Done (Done opens My posts; Back never returns to the form).
  const justPosted = params.justPosted === '1';
  return (
    <Screen header={<Header title={justPosted ? '' : L.t('pManage')} sub={justPosted ? undefined : statusLabel(it, L) ?? ''} onBack={justPosted ? () => app.resetTo('myPosts') : undefined} />} footer={adminHidden && open ? (
      <View style={{ flexDirection: L.row, gap: 10 }}>
        <Btn flex v="outline" icon="edit" title={L.t('hEditReview')} onPress={() => openSell(app, { itemId: it.id, askReview: '1' })} />
      </View>
    ) : open ? (
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: L.row, gap: 10 }}>
          <Btn flex v="outline" icon="edit" title={L.t('pEdit')} onPress={() => openSell(app, { itemId: it.id })} />
          {justPosted
            ? <Btn flex title={L.t('pDone')} onPress={() => app.resetTo('myPosts')} />
            : <Btn flex title={L.t('pSold')} onPress={() => app.push('whoBought', { itemId: it.id })} />}
        </View>
        <Btn v="ghost" icon="send" title={L.t('shShare')} onPress={() => sharePost(it, L)} />
      </View>
    ) : null}>
      {justPosted ? (
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 8, backgroundColor: C.selBg, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 12 }}>
          <Icon name="check" size={18} color={C.primary} />
          <T size={15} w="b" color={C.primary}>{L.t('pLive')}</T>
        </View>
      ) : null}
      <PostBody it={it} price={sale ? sale.price : undefined} />
      {adminHidden ? (
        <View style={{ marginTop: 12, backgroundColor: C.errBg, borderRadius: 12, padding: 14, gap: 6 }}>
          <View style={{ flexDirection: L.row, alignItems: 'center', gap: 8 }}><Icon name="info" color={C.brown} /><T size={18} w="b" color={C.brown}>{L.t('hHiddenTitle')}</T></View>
          {it.moderation ? (
            <>
              <T size={15}><T size={15} w="b">{`${L.t('hReason')}: `}</T>{L.t(`hR_${it.moderation.reason}` as 'hR_other')}</T>
              {it.moderation.message ? (
                <View style={{ backgroundColor: C.card, borderRadius: 10, padding: 10 }}>
                  <T size={13} w="b" color={C.sub}>{L.t('hAdminMsg')}</T>
                  <T size={15} style={{ marginTop: 2 }}>{it.moderation.message}</T>
                </View>
              ) : null}
              <T size={13} color={C.sub}>{L.t('hDate', { d: dateLabel(it.moderation.at, L.lang) })}</T>
              {it.moderation.reviewRequestedAt ? <T size={14} w="s" color={C.primary}>{L.t('hWaiting')}</T> : null}
            </>
          ) : null}
        </View>
      ) : null}
      {!adminHidden && (it.askedAt || it.hidden) && open ? (
        <Notice style={{ marginTop: 12 }} title={L.t('mStillQ')} text={it.hidden ? L.t('mHiddenStale') : undefined}>
          {it.hiddenBy !== 'admin' ? (
            <View style={{ flexDirection: L.row, gap: 8, marginTop: 10 }}>
              <Btn flex small title={L.t('mYes')} onPress={() => marketRepo.answerStill(it.id, 'yes')} />
              <Btn flex small v="outline" title={L.t('mSold')} onPress={() => app.push('whoBought', { itemId: it.id })} />
              <Btn flex small v="ghost" title={L.t('mRemove')} onPress={async () => { if (await app.confirm({ title: L.t('removePostQ'), text: L.t('removePostText'), yes: L.t('yesRemove'), danger: true })) marketRepo.answerStill(it.id, 'remove'); }} />
            </View>
          ) : null}
        </Notice>
      ) : null}
      {it.status === 'hold' && it.hold ? (
        <Card style={{ marginTop: 12, gap: 8 }}>
          <View style={{ flexDirection: L.row, alignItems: 'center', gap: 10 }}>
            <Icon name="clock" size={20} color={C.primary} />
            <View style={{ flex: 1 }}>
              <Pressable disabled={!holder} onPress={() => holder && app.push('sellerProfile', { userId: holder.id })} hitSlop={6}>
                <T size={16} w="b" color={holder ? C.primary : C.ink}>{L.t('hHeldBy', { n: firstName(holder?.name) || L.t('bUser') })}</T>
              </Pressable>
              <T size={14} color={C.sub}>{L.t('hLeft', { t: countdown(it.hold.until - clockNow()) })}</T>
              {it.offer && it.offer.buyerId === it.hold.buyerId ? <T size={14} w="s">{L.t('cAgreed', { p: L.m(it.offer.price) })}</T> : null}
            </View>
          </View>
          <Btn small v="outline" title={L.t('hCancelHold')} onPress={() => cancelHold(it.id)} />
        </Card>
      ) : null}
      {sale ? (
        <Card style={{ marginTop: 12 }}>
          <T size={16} w="b">{L.t('mSoldFor', { p: L.m(sale.price), d: dateLabel(sale.at, L.lang) })}</T>
          {buyer ? <Pressable onPress={() => app.push('sellerProfile', { userId: buyer.id })} hitSlop={6}><T size={14} color={C.primary} w="s">{L.t('mSoldTo', { n: buyer.name })}</T></Pressable> : null}
          <Btn small v="outline" style={{ marginTop: 10, alignSelf: L.rtl ? 'flex-end' : 'flex-start' }} title={L.t('mCorrectPrice')} onPress={() => setFix(true)} />
          {buyer ? <RateBox targetId={buyer.id} name={buyer.name} refId={sale.id} after="seller" /> : null}
        </Card>
      ) : null}
      {sale ? <FixPriceSheet open={fix} saleId={sale.id} price={sale.price} onClose={() => setFix(false)} /> : null}
      {it.status === 'removed' || it.status === 'sold' ? <Btn style={{ marginTop: 16 }} v="outline" title={L.t('repost')} onPress={() => { const id = repo.repost(it.id); if (id) app.replace('myPost', { itemId: id }); }} /> : null}
    </Screen>
  );
}

function FixPriceSheet({ open, saleId, price, onClose }: { open: boolean; saleId: string; price: number; onClose: () => void }) {
  const app = useApp();
  const L = useL();
  const [v, setV] = useState(String(price));
  const done = useRef(false);
  useEffect(() => { setV(String(price)); done.current = false; }, [open]);
  return (
    <Sheet visible={open} onClose={onClose}>
      <T size={20} w="b">{L.t('mCorrectPrice')}</T>
      <Field style={{ marginTop: 12 }} value={v} onChangeText={(t) => setV(cleanPriceInput(t))} keyboardType="decimal-pad" dir="ltr" suffix={L.t('riyals')} big />
      <Btn style={{ marginTop: 14 }} title={L.t('save')} disabled={!(parsePrice(v) >= 0)} onPress={() => { if (done.current) return; done.current = true; repo.editSalePrice(saleId, parsePrice(v)); app.toast(L.t('savedChanges')); onClose(); }} />
    </Sheet>
  );
}
(FixPriceSheet as any).isSheet = true;

/** Rate the other person (seller ↔ buyer, only when the buyer is an app user). */
export function RateBox({ targetId, name, refId, after }: { targetId: string; name: string; refId: string; after?: 'seller' | 'buyer' }) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [stars, setStars] = useState(0);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const me = app.session.userId!;
  const contact = hasContactInfo(text) || hasOffensive(text);
  const mine = db.reviews.find((r) => r.ref === refId && r.byUserId === me);
  // Already rated: "You rated this" with the stars, and no form.
  if (mine || !repo.canReview(me, refId)) {
    return (
      <View style={{ marginTop: 12, gap: 6 }}>
        <T size={15} w="s">{L.t('rYouRated')}</T>
        {mine ? <Stars value={mine.stars} size={22} /> : null}
      </View>
    );
  }
  const submit = async () => {
    if (sending.current || !stars || contact) return; // one tap sends once
    sending.current = true;
    setBusy(true);
    const R = repo as any;
    let ok = false;
    if (R.addReviewAsync) ok = await R.addReviewAsync('user', targetId, me, refId, stars, text);
    else { repo.addReview('user', targetId, me, refId, stars, text); ok = !repo.canReview(me, refId); }
    setBusy(false);
    if (!ok) { sending.current = false; return; }
    app.toast(L.t('mRated'));
    // Close the page and open My posts > Sold (seller) or My purchases (buyer).
    if (after === 'seller') { postsSeg.next = 'sold'; app.resetTo('myPosts'); }
    else if (after === 'buyer') app.resetTo('me', { name: 'purchases' });
  };
  return (
    <View style={{ marginTop: 12, gap: 8 }}>
      <T size={15} w="s">{L.t('mRateX', { n: name })}</T>
      <Stars value={stars} onChange={busy ? undefined : setStars} size={30} />
      {stars ? <Field value={text} onChangeText={setText} placeholder={L.t('yourReview')} /> : null}
      {stars && contact ? <T size={13} w="s" color={C.brown}>{L.t(hasOffensive(text) ? 'wOffensive' : 'pNoContact')}</T> : null}
      {stars ? <Btn small title={L.t('send')} busy={busy} disabled={contact || busy} onPress={submit} /> : null}
    </View>
  );
}

/** "Who bought it?" — people who messaged (and the one holding it), "Someone else", and a small "I didn't sell it, remove it". */
export function WhoBought2({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const it = db.items.find((x) => x.id === params.itemId);
  if (!it) return null;
  const people: { id: string; sub: string }[] = [];
  if (it.hold) people.push({ id: it.hold.buyerId, sub: L.t('hasHold') });
  db.chats.filter((c) => c.itemId === it.id && c.messages.length).sort((a, b) => b.messages[b.messages.length - 1].at - a.messages[a.messages.length - 1].at).forEach((c) => {
    if (!people.some((p) => p.id === c.buyerId)) people.push({ id: c.buyerId, sub: L.t('messagedAgo', { t: ago(c.messages[c.messages.length - 1].at, L.lang) }) });
  });
  const remove = async () => {
    if (!(await app.confirm({ title: L.t('removePostQ'), text: L.t('removePostText'), yes: L.t('yesRemove'), danger: true }))) return;
    repo.removeItem(it.id);
    app.resetTo('myPosts');
    app.toast(L.t('postRemoved'));
  };
  const row = (id: string, name: string, sub: string) => (
    <Pressable key={id} onPress={() => app.push('soldPrice', { itemId: it.id, buyerId: id })} style={({ pressed }) => ({ flexDirection: L.row, alignItems: 'center', gap: 14, padding: 14, borderRadius: 12, backgroundColor: pressed ? C.selBg : C.card, borderWidth: 1, borderColor: C.border })}>
      <Pressable disabled={id === 'other'} onPress={() => app.push('sellerProfile', { userId: id })} hitSlop={6} accessibilityLabel={L.t('cViewProfile')}><UserAvatar userId={id === 'other' ? undefined : id} name={name} /></Pressable>
      <View style={{ flex: 1 }}>
        <Pressable disabled={id === 'other'} onPress={() => app.push('sellerProfile', { userId: id })} hitSlop={4} style={{ alignSelf: L.rtl ? 'flex-end' : 'flex-start' }}><T size={16} w="s" color={id === 'other' ? C.ink : C.primary}>{name}</T></Pressable>
        {sub ? <T size={13} color={C.sub}>{sub}</T> : null}
      </View>
      <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />
    </Pressable>
  );
  return (
    <Screen header={<Header title={L.t('mWhoBought')} />} footer={<LinkBtn title={L.t('pDidntSellRemove')} onPress={remove} style={{ alignSelf: 'center' }} />}>
      <View style={{ gap: 10 }}>
        {people.map((p) => row(p.id, repo.user(p.id)?.name ?? '', p.sub))}
        {row('other', L.t('mSomeoneElse'), '')}
      </View>
    </Screen>
  );
}

/** "How much did you sell it for?" — filled in (an accepted offer's price first), can be changed. */
export function SoldPrice2({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const it = db.items.find((x) => x.id === params.itemId);
  const buyerId = params.buyerId === 'other' ? null : (params.buyerId as string);
  const [v, setV] = useState(() => String(it?.offer && it.offer.buyerId === buyerId ? it.offer.price : it?.price ?? ''));
  const saved = useRef(false);
  if (!it) return null;
  const p = parsePrice(v);
  const save = () => {
    if (saved.current) return; // one tap records one sale
    saved.current = true;
    const saleId = repo.recordSale(it.id, buyerId, p);
    tapFeel('success');
    app.resetTo('myPosts', { name: 'niceSale', params: { saleId } });
  };
  return (
    <Screen header={<Header title={L.t('mHowMuch')} />} footer={<Btn title={L.t('save')} disabled={!(p >= 0)} onPress={save} />}>
      <T size={16} color={C.sub}>{it.title[L.lang] ?? it.title.en ?? it.title.ar}</T>
      <Field style={{ marginTop: 12 }} value={v} onChangeText={(t) => setV(cleanPriceInput(t))} keyboardType="decimal-pad" dir="ltr" suffix={L.t('riyals')} big autoFocus />
    </Screen>
  );
}

/** "Nice sale!" — happy, with a small simple animation. */
export function NiceSale({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const sale = db.sales.find((s) => s.id === params.saleId);
  const it = sale ? db.items.find((x) => x.id === sale.itemId) : undefined;
  const pop = useRef(new Animated.Value(0)).current;
  const float = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(pop, { toValue: 1, friction: 4, tension: 80, useNativeDriver: true }).start();
    Animated.loop(Animated.sequence([Animated.timing(float, { toValue: 1, duration: 900, useNativeDriver: true }), Animated.timing(float, { toValue: 0, duration: 900, useNativeDriver: true })])).start();
  }, []);
  if (!sale || !it) return null;
  const t = totalSold(db, sale.sellerId);
  const buyer = sale.buyerId ? repo.user(sale.buyerId) : undefined;
  const name = it.title[L.lang] ?? it.title.en ?? it.title.ar ?? '';
  return (
    <Screen header={<Header title="" />} footer={
      <View style={{ flexDirection: L.row, gap: 10 }}>
        <Btn flex v="outline" title={L.t('mDone')} onPress={() => app.resetTo('myPosts')} />
        <Btn flex title={L.t('mSellAnother')} onPress={() => { if (!needLogin(app, { name: 'postEdit' })) app.replace('postEdit'); }} />
      </View>
    }>
      <View style={{ alignItems: 'center', paddingTop: 44, gap: 12 }}>
        <Animated.View style={{ transform: [{ scale: pop }, { translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, -8] }) }] }}>
          <View style={{ width: 124, height: 124, borderRadius: 62, backgroundColor: C.selBg, alignItems: 'center', justifyContent: 'center' }}>
            <Text allowFontScaling={false} style={{ fontSize: 54, lineHeight: 70, width: 100, textAlign: 'center', includeFontPadding: false } as any}>🎉</Text>
          </View>
        </Animated.View>
        {['✨', '🌿', '✨'].map((e, i) => (
          <Animated.View key={i} pointerEvents="none" style={{ position: 'absolute', top: 34 + i * 30, [i % 2 ? 'left' : 'right']: 40 + i * 10, opacity: float, transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [6, -6] }) }] } as any}>
            <T size={22}>{e}</T>
          </Animated.View>
        ))}
        <T size={30} w="b" color={C.primary} center>{L.t('mNiceSale')}</T>
        <T size={18} center>{L.t('mYouSold', { i: name, p: L.m(sale.price) })}</T>
        <Card style={{ alignSelf: 'stretch', alignItems: 'center' }}>
          <T size={16} w="b" center>{L.t('mTotalSoldX', { p: L.m(t.total) })}</T>
          <T size={13} color={C.sub} center>{L.t('mPrivateNote')}</T>
        </Card>
        {buyer ? <View style={{ alignSelf: 'stretch' }}><RateBox targetId={buyer.id} name={buyer.name} refId={sale.id} after="seller" /></View> : null}
      </View>
    </Screen>
  );
}
export const _c = clockNow;
