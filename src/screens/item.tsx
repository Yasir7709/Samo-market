import { tapFeel } from '../core/haptics';
import { desktopWeb } from '../core/desktop';
import { clockNow } from '../core/clock';
import React, { useEffect, useRef, useState } from 'react';
import { WebPagerArrows } from '../ui/WebPager';
import { catOf, condOf, firstName, NOT_ALLOWED, similar } from '../data/market';
import { sharePost } from './mpost';
import { Grid, ItemCard } from './mhome';
import { trActions } from '../core/translate';
import { isServer } from '../data/mode';
import { blockedWith, sellerSuspended } from '../data/privacy';
import { useBlockFlow } from './mprivacy';
import { ensurePost, ensureUser } from '../data/server/sync';
import { ActivityIndicator } from 'react-native';
import { Linking, NativeScrollEvent, NativeSyntheticEvent, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp, useL } from '../core/ctx';
import { itemsSold, rating, repo, useDB } from '../data/repo';
import type { Item } from '../data/types';
import { areaName, clockOf, CONDITIONS, countdown, dateLabel, dayKey, timeLabel } from '../i18n';
import { C, PAD } from '../theme';
import { Icon } from '../ui/Icon';
import { Avatar, Btn, Choice, Divider, Gap, Header, IconBtn, LinkBtn, Notice, Pic, Screen, Sheet, Steps, T, useInterval } from '../ui/kit';
import { TText, useTitle } from './bits';
import { purchasesOf } from '../data/purchases';
import { needLogin } from './logingate';
import type { ScreenProps } from './registry';
import { UserAvatar } from '../ui/UserAvatar';
import { useAlertsRead } from '../core/useAlertsRead';
import { StatusBar } from 'expo-status-bar';
import Svg, { Defs, LinearGradient as SvgGradient, Rect, Stop } from 'react-native-svg';
import { usePageOnTop } from '../core/stack';

export function ItemSummary({ it, sub }: { it: Item; sub?: string }) {
  const L = useL();
  const app = useApp();
  const seller = repo.user(it.sellerId);
  const title = useTitle(it.title);
  return (
    <View style={{ flexDirection: L.row, gap: 14, alignItems: 'center' }}>
      <Pressable onPress={() => app.viewPhotos(it.photos)}>
        <Pic pic={it.thumbs?.[0] ?? it.photos[0]} w={92} h={92} radius={10} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <T size={20} w="b" color={C.primary}>
          {L.m(it.price)}
        </T>
        <T size={15}>{title}</T>
        <T size={13} color={C.sub}>
          {sub ?? `${L.t('soldBy')} ${seller?.name ?? ''}`}
        </T>
      </View>
    </View>
  );
}

function holdUntilText(until: number, L: ReturnType<typeof useL>) {
  const today = dayKey(until) === dayKey(clockNow());
  return L.t('heldUntil', { t: timeLabel(clockOf(until), L.lang) }) + (today ? ` ${L.t('today')}` : ` ${dateLabel(until, L.lang)}`);
}

export function ItemPage({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  useAlertsRead({ itemId: params.itemId });
  const insets = useSafeAreaInsets();
  const viewport = useWindowDimensions();
  const it = db.items.find((x) => x.id === params.itemId);
  const [page, setPage] = useState(0);
  // Opening a post tries any failed translation again.
  useEffect(() => trActions.retry(), [params.itemId]);
  // Server: a post opened from an alert or a link is loaded first.
  const [looked, setLooked] = useState(!isServer());
  useEffect(() => {
    if (!isServer()) return;
    ensurePost(params.itemId).finally(() => setLooked(true));
  }, [params.itemId]);
  const [w, setW] = useState(app.width);
  // The status bar over the photo (only the page on top, not one that is closing).
  const onTop = usePageOnTop();
  const [scrollY, setScrollY] = useState(0);
  const [reportOpen, setReportOpen] = useState(false);
  const blockFlow = useBlockFlow();
  const [, tick] = useState(0);
  useInterval(() => tick((n) => n + 1), 1000);
  if (!it) return <Screen header={<Header />}>{looked ? <T>{L.t('shGone')}</T> : <View style={{ alignItems: 'center', paddingVertical: 40 }}><ActivityIndicator color={C.primary} /></View>}</Screen>;
  const me = app.session.userId!;
  const mine = it.sellerId === me;
  // Blocked (either way): the post is not shown, even from an old link, a chat or saved items.
  if (!mine && app.session.role !== 'admin' && blockedWith(db, me, it.sellerId)) return <Screen header={<Header />}><T>{L.t('bNotAvailable')}</T></Screen>;
  // Removed ("Didn't sell"), hidden by Admin, or a suspended seller: only the seller and Admin can open it (also from saved items and old links).
  if (!mine && app.session.role !== 'admin' && (it.status === 'removed' || (it.hidden && it.hiddenBy === 'admin') || sellerSuspended(db, it.sellerId))) return <Screen header={<Header />}><T>{L.t('shGone')}</T></Screen>;
  const seller = repo.user(it.sellerId);
  const saved = it.savedBy.includes(me);
  const heldForMe = it.status === 'hold' && it.hold?.buyerId === me;
  const heldForOther = it.status === 'hold' && !heldForMe;
  const photos = it.photos.length ? it.photos : [''];
  const r = rating(db, 'user', it.sellerId);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => setPage(Math.round(e.nativeEvent.contentOffset.x / Math.max(1, w)));
  const pager = useRef<ScrollView>(null);
  // Visitors: "Log in to continue" for messages, Buy, saving, reporting and profiles (then back to this post).
  const back = { name: 'item', params: { itemId: it.id } };
  const openChat = (offer = false) => {
    if (needLogin(app, back)) return;
    app.push('chat', { chatId: repo.openChat(it.id, me), ...(offer ? { openOffer: true } : null) });
  };
  const message = () => openChat();
  const save = () => { if (!needLogin(app, back)) app.toast(repo.toggleSave(it.id, me) ? L.t('saved') : L.t('unsaved')); };

  let footer: React.ReactNode;
  if (mine) footer = <Btn title={L.t('manage')} onPress={() => app.push('myPost', { itemId: it.id })} />;
  else if (it.status === 'sold' || it.status === 'removed') footer = <Btn v="outline" title={L.t('message')} onPress={message} />;
  else if (heldForMe) footer = (
    <View style={{ flexDirection: L.row, gap: 12 }}>
      <Btn flex v="outline" title={L.t('message')} onPress={message} />
      <Btn flex title={L.t('heldForYou')} onPress={() => app.push('hold', { itemId: it.id })} />
    </View>
  );
  else footer = (
    <View style={{ flexDirection: L.row, gap: 12 }}>
      <Btn flex v="outline" title={L.t('message')} onPress={message} />
      <Btn flex title={L.t('buy')} disabled={heldForOther} onPress={() => { if (!needLogin(app, back)) app.push('pay', { itemId: it.id }); }} />
    </View>
  );

  const desktop = desktopWeb(app.width);
  const related = similar(db, it, 4, me);
  const selectedPhoto = Math.min(photos.length - 1, Math.max(0, page));
  const photoH = Math.round(w * 0.98) + insets.top;
  const galleryHeight = Math.max(300, Math.min(520, viewport.height - 270));
  const overPhoto = photos.length > 0 && scrollY < photoH - insets.top - 8;
  return (
    <Screen pad={false} top={false} footer={desktop ? undefined : footer} onScrollY={setScrollY}>
      {onTop ? <StatusBar style={C.dark || overPhoto ? 'light' : 'dark'} /> : null}
      {onTop && Platform.OS === 'web' ? <View nativeID={`statusbar-${C.dark || overPhoto ? 'light' : 'dark'}`} style={{ width: 0, height: 0 }} /> : null}
      {desktop ? <View style={{ width: '100%', maxWidth: 1280, alignSelf: 'center', paddingHorizontal: 18 }}><Header title={L.t('appName')} /></View> : null}
      <View nativeID={desktop ? 'desktop-product' : undefined} style={desktop ? { flexDirection: L.row, alignItems: 'flex-start', gap: 22, paddingHorizontal: 24, paddingBottom: 20, maxWidth: 1280, width: '100%', alignSelf: 'center' } : undefined}>
      {desktop ? (
        <View nativeID="desktop-product-gallery" style={{ flex: 1.25, minWidth: 0, gap: 10 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={L.t('photo')} onPress={() => app.viewPhotos(it.photos, selectedPhoto)} style={{ backgroundColor: C.tab, borderRadius: 14, overflow: 'hidden' }}>
            <Pic pic={photos[selectedPhoto]} w="100%" h={galleryHeight} contain />
          </Pressable>
          {photos.length > 1 ? (
            <ScrollView nativeID="desktop-product-thumbnails" horizontal contentContainerStyle={{ gap: 8, flexDirection: L.row }} showsHorizontalScrollIndicator>
              {photos.map((pic, i) => <Pressable key={i} accessibilityRole="button" accessibilityLabel={`${L.t('photo')} ${i + 1}`} aria-pressed={selectedPhoto === i}
                onPress={() => setPage(i)} style={{ borderWidth: 2, borderColor: selectedPhoto === i ? C.primary : C.border, borderRadius: 9, padding: 2 }}>
                <Pic pic={it.thumbs?.[i] ?? pic} w={66} h={52} radius={5} contain />
              </Pressable>)}
            </ScrollView>
          ) : null}
        </View>
      ) : <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        <ScrollView ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onScroll} onScrollEndDrag={onScroll} onScroll={Platform.OS === 'web' ? onScroll : undefined} scrollEventThrottle={16}>
          {photos.map((p, i) => (
            <Pressable key={i} onPress={() => app.viewPhotos(it.photos, i)}>
              <Pic pic={p} w={w} h={photoH} />
            </Pressable>
          ))}
        </ScrollView>
        <WebPagerArrows count={photos.length} page={page} width={w} scrollRef={pager} onPage={setPage} labels={{ prev: L.t('webPrevPhoto'), next: L.t('webNextPhoto') }} />
        {photos.length ? (
          <Svg pointerEvents="none" width="100%" height={insets.top + 64} style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
            <Defs><SvgGradient id="topShade" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#000" stopOpacity="0.45" /><Stop offset="1" stopColor="#000" stopOpacity="0" /></SvgGradient></Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#topShade)" />
          </Svg>
        ) : null}
        <IconBtn name="back" label={L.t('back')} onPress={app.pop} style={{ position: 'absolute', top: insets.top + 14, [L.start]: 16 } as any} />
        {!mine ? (
          <IconBtn name={saved ? 'heartFill' : 'heart'} color={C.primary} onPress={save} style={{ position: 'absolute', top: insets.top + 14, [L.end]: 16 } as any} />
        ) : null}
        <View style={{ position: 'absolute', bottom: 14, [L.end]: 14, backgroundColor: C.label, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 2 } as any}>
          <T size={13} w="b" color={C.white} center>
            {`${page + 1} / ${photos.length}`}
          </T>
        </View>
      </View>}
      <View style={{ paddingHorizontal: PAD, paddingTop: 18, ...(desktop ? { flex: 1, minWidth: 0, paddingBottom: 16, backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.border } : null) }}>
        <View style={{ flexDirection: L.row, alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
          <T size={28} w="b" color={C.primary}>{L.m(it.price)}</T>
          {it.prevPrice ? <T size={17} color={C.sub} style={{ textDecorationLine: 'line-through' }}>{L.m(it.prevPrice)}</T> : null}
        </View>
        <TText t={it.title} size={20} />
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 6, marginTop: 6 }}>
          <Icon name="pin" size={16} color={C.sub} />
          <T size={14} color={C.sub} style={{ flexShrink: 1 }}>
            {areaName(it.area, L.lang)} · {L.tr(catOf(db, it.category).name)}
          </T>
        </View>
        <View style={{ marginTop: 8, alignSelf: L.rtl ? 'flex-end' : 'flex-start', backgroundColor: condOf(it.condition).needsIssue ? C.errBg : C.selBg, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 }}>
          <T size={14} w="b" color={condOf(it.condition).needsIssue ? C.brown : C.primary}>{`${L.tr(condOf(it.condition).name)} · ${L.tr(condOf(it.condition).sub)}`}</T>
        </View>
        {it.issue ? <T size={14} color={C.brown} style={{ marginTop: 6 }}>{`${L.t('mWhatWrong')} ${it.issue}`}</T> : null}
        <View style={{ flexDirection: L.row, gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          {!it.hidden && (it.status === 'active' || it.status === 'hold') ? <Btn small v="outline" icon="send" title={L.t('shShare')} onPress={() => sharePost(it, L)} /> : null}
          {desktop && !mine ? <IconBtn name={saved ? 'heartFill' : 'heart'} label={L.t(saved ? 'unsaved' : 'saved')} color={C.primary} onPress={save} /> : null}
        </View>
        {desktop ? <View nativeID="desktop-product-actions" style={{ marginTop: 12, gap: 8 }}>
          {footer}
          {!mine && it.status === 'active' ? <Btn small v="outline" title={L.t('mMakeOffer')} onPress={() => openChat(true)} /> : null}
        </View> : null}
        {mine ? <Notice style={{ marginTop: 16 }} text={L.t('ownItem')} /> : null}
        {it.leavingSoon && it.status === 'active' ? (
          <Notice style={{ marginTop: 16 }}>
            <T size={15}>
              <T size={15} w="b">{L.t('leavingSoonDot')}</T> {L.t('pickupBefore')} {it.leaveBy ? dateLabel(it.leaveBy, L.lang) : ''}.
            </T>
          </Notice>
        ) : null}
        {heldForMe && it.hold ? <Notice style={{ marginTop: 16 }} title={L.t('heldForYou')} text={`${holdUntilText(it.hold.until, L)} · ${countdown(it.hold.until - clockNow())}`} /> : null}
        {heldForOther && it.hold ? <Notice style={{ marginTop: 16 }} title={L.t('heldForOther')} text={`${L.t('heldOtherSub')} ${countdown(it.hold.until - clockNow())}`} /> : null}
        {it.status === 'sold' ? <Notice style={{ marginTop: 16 }} title={L.t('itemSold')} /> : null}
        {it.status === 'removed' ? <Notice style={{ marginTop: 16 }} title={L.t('itemRemoved')} /> : null}
        <View style={{ marginTop: 18 }}>
          <TText t={it.description} size={16} lh={26} />
        </View>
        <Divider style={{ marginVertical: 18 }} />
        <Pressable onPress={() => { if (!needLogin(app, back)) app.push('sellerProfile', { userId: it.sellerId, exceptId: it.id }); }} style={{ flexDirection: L.row, alignItems: 'center', gap: 12 }}>
          <UserAvatar userId={it.sellerId} name={seller?.name ?? '?'} />
          <View style={{ flex: 1 }}>
            <T size={16} w="s">
              {firstName(seller?.name)}
            </T>
            <T size={13} color={C.sub}>
              {L.t('mItemsSoldN', { n: itemsSold(db, it.sellerId) })} · {r.n ? L.t('ratingN', { a: r.avg, n: r.n }) : L.t('noRatings')}
            </T>
          </View>
          {!mine ? <LinkBtn title={L.t('report')} onPress={() => { if (!needLogin(app, back)) setReportOpen(true); }} /> : <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />}
        </Pressable>
        <Notice style={{ marginTop: 14 }} text={L.t('mSafety')} />
        {!desktop && related.length ? (
          <>
            <T size={18} w="b" style={{ marginTop: 20, marginBottom: 10 }}>{L.t('mAlsoLike')}</T>
            <Grid items={related} />
          </>
        ) : null}
        <Gap h={10} />
      </View>
      </View>
      {desktop && related.length ? <View nativeID="desktop-product-related" style={{ alignSelf: 'center', width: '100%', maxWidth: 1280, padding: 24, borderTopWidth: 1, borderColor: C.border }}>
        <T size={20} w="b" style={{ marginBottom: 14 }}>{L.t('mAlsoLike')}</T>
        <ScrollView horizontal contentContainerStyle={{ flexDirection: L.row, gap: 16, paddingBottom: 8 }}>
          {related.map((item) => <View key={item.id} style={{ width: 200 }}><ItemCard it={item} /></View>)}
        </ScrollView>
      </View> : null}
      <Sheet visible={reportOpen} onClose={() => setReportOpen(false)}>
        <T size={22} w="b">
          {L.t('reportTitle')}
        </T>
        <T size={14} color={C.sub} style={{ marginTop: 4 }}>
          {L.t('reportSub')}
        </T>
        <View style={{ gap: 10, marginTop: 16 }}>
          <Choice title={L.t('tIllegal')} sub={NOT_ALLOWED.map((x) => L.tr(x)).join(', ')} onPress={() => { repo.report('item', it.id, me, 'rBanned'); setReportOpen(false); app.toast(L.t('reportSent')); }} />
          {(['rScam', 'rWrong', 'rOther'] as const).map((rr) => (
            <Choice key={rr} title={L.t(rr)} onPress={() => { repo.report('item', it.id, me, rr); setReportOpen(false); app.toast(L.t('reportSent')); }} />
          ))}
          <Btn v="outline" icon="shield" title={L.t('bBlockUser')} onPress={async () => { setReportOpen(false); if (await blockFlow(it.sellerId, firstName(seller?.name))) app.pop(); }} />
          <Btn v="ghost" title={L.t('cancel')} onPress={() => setReportOpen(false)} />
        </View>
      </Sheet>
    </Screen>
  );
}

/** Buy: used items are cash only, paid directly to the seller. */
export function HoldAsk({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [busy, setBusy] = useState(false);
  const it = db.items.find((x) => x.id === params.itemId);
  if (!it) return null;
  const me = app.session.userId!;
  const mins = db.settings.holdMinutes;
  const holdLen = mins % 60 === 0 ? L.t('hours', { n: mins / 60 }) : L.t('mins', { n: mins });
  const mine = it.sellerId === me;
  const hold = async () => {
    // Nobody logged in (or the login ended): the login page opens, then this page again (never an error).
    if (needLogin(app, { name: 'pay', params: { itemId: it.id } })) return;
    if (isServer()) {
      setBusy(true);
      const ok = await (repo as any).placeHoldAsync(it.id, me);
      setBusy(false);
      if (ok) { tapFeel('success'); app.replace('hold', { itemId: it.id }); }
      return;
    }
    if (!repo.placeHold(it.id, me)) return app.toast(mine ? L.t('ownItem') : L.t('heldForOther'));
    app.replace('hold', { itemId: it.id });
  };
  return (
    <Screen header={<Header title={L.t('buyCashTitle')} />} footer={<Btn title={L.t('holdForMe')} disabled={mine} busy={busy} onPress={hold} />}>
      <Gap h={8} />
      <ItemSummary it={it} />
      <Notice style={{ marginTop: 22 }} title={L.t('buyCashNote')} text={L.t('holdForMeSub', { t: holdLen })} />
      <View style={{ backgroundColor: C.selBg, borderRadius: 10, padding: 12, marginTop: 12 }}>
        <T size={14} w="s">
          {L.t('cashDirect')}
        </T>
      </View>
      <T size={17} w="b" style={{ marginTop: 24, marginBottom: 12 }}>
        {L.t('whatNext')}
      </T>
      <Steps items={[L.t('next1'), L.t('next2'), L.t('next3')]} />
    </Screen>
  );
}

export function HoldScreen({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [, tick] = useState(0);
  useInterval(() => tick((n) => n + 1), 1000);
  const it = db.items.find((x) => x.id === params.itemId);
  if (!it) return null;
  const me = app.session.userId!;
  const mine = it.status === 'hold' && it.hold?.buyerId === me;
  return (
    <Screen header={<Header title={it.status === 'sold' ? (db.sales.some((x) => x.itemId === it.id && x.buyerId === me) || purchasesOf(db, me).some((x) => x.itemId === it.id) ? L.t('bYouBought') : L.t('sold')) : L.t('heldForYou')} />} footer={<Btn v="outline" title={L.t('message')} onPress={() => app.push('chat', { chatId: repo.openChat(it.id, me) })} />}>
      <Gap h={8} />
      <ItemSummary it={it} />
      {mine && it.hold ? (
        <>
          <Notice style={{ marginTop: 20 }} title={holdUntilText(it.hold.until, L)} text={L.t('nobodyElse')}>
            <View style={{ flexDirection: L.row, alignItems: 'center', gap: 8, marginTop: 10 }}>
              <Icon name="clock" size={18} color={C.primary} />
              <T size={14} color={C.sub}>
                {L.t('timeLeft')}
              </T>
              <T ltr size={18} w="b" color={C.primary}>
                {countdown(it.hold.until - clockNow())}
              </T>
            </View>
          </Notice>
          <View style={{ backgroundColor: C.selBg, borderRadius: 10, padding: 12, marginTop: 12 }}>
            <T size={14}>{L.t('cashDirect')}</T>
          </View>
          <T size={17} w="b" style={{ marginTop: 24, marginBottom: 12 }}>
            {L.t('whatNext')}
          </T>
          <Steps items={[L.t('next1'), L.t('next2'), L.t('next3')]} />
          <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 12, marginTop: 18, alignItems: 'center' }}>
            <LinkBtn title={L.t('changedMind')} onPress={() => { repo.cancelHold(it.id, me); app.toast(L.t('holdCancelled')); app.pop(); }} />
            {app.session.demo ? <Btn small v="soft" title={`${L.t('endHoldNow')} (${L.t('demoOnly')})`} onPress={() => repo.endHoldNow(it.id)} /> : null}
          </View>
        </>
      ) : (
        <Notice style={{ marginTop: 20 }} title={it.status === 'sold' ? L.t('itemSold') : L.t('holdEnded')} />
      )}
    </Screen>
  );
}
