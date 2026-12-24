import { clockNow } from '../core/clock';
import React, { useEffect, useState } from 'react';
import { trActions } from '../core/translate';
import { NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp, useL } from '../core/ctx';
import { itemsSold, rating, repo, useDB } from '../data/repo';
import type { Item } from '../data/types';
import { areaName, clockOf, CONDITIONS, countdown, dateLabel, dayKey, timeLabel } from '../i18n';
import { C, PAD } from '../theme';
import { Icon } from '../ui/Icon';
import { Avatar, Btn, Choice, Divider, Gap, Header, IconBtn, LinkBtn, Notice, Pic, Screen, Sheet, Steps, T, useInterval } from '../ui/kit';
import { TText, useTitle } from './bits';
import type { ScreenProps } from './registry';

export function ItemSummary({ it, sub }: { it: Item; sub?: string }) {
  const L = useL();
  const app = useApp();
  const seller = repo.user(it.sellerId);
  const title = useTitle(it.title);
  return (
    <View style={{ flexDirection: L.row, gap: 14, alignItems: 'center' }}>
      <Pressable onPress={() => app.viewPhotos(it.photos)}>
        <Pic pic={it.photos[0]} w={92} h={92} radius={10} />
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
  const insets = useSafeAreaInsets();
  const it = db.items.find((x) => x.id === params.itemId);
  const [page, setPage] = useState(0);
  // Opening a post tries any failed translation again.
  useEffect(() => trActions.retry(), [params.itemId]);
  const [w, setW] = useState(app.width);
  const [reportOpen, setReportOpen] = useState(false);
  const [, tick] = useState(0);
  useInterval(() => tick((n) => n + 1), 1000);
  if (!it) return <Screen header={<Header />}><T>{L.t('itemRemoved')}</T></Screen>;
  const me = app.session.userId!;
  const mine = it.sellerId === me;
  const seller = repo.user(it.sellerId);
  const saved = it.savedBy.includes(me);
  const heldForMe = it.status === 'hold' && it.hold?.buyerId === me;
  const heldForOther = it.status === 'hold' && !heldForMe;
  const photos = it.photos.length ? it.photos : [''];
  const r = rating(db, 'user', it.sellerId);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => setPage(Math.round(e.nativeEvent.contentOffset.x / Math.max(1, w)));
  const message = () => app.push('chat', { chatId: repo.openChat(it.id, me) });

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
      <Btn flex title={L.t('buy')} disabled={heldForOther} onPress={() => app.push('pay', { itemId: it.id })} />
    </View>
  );

  return (
    <Screen pad={false} top={false} footer={footer}>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onScroll} onScrollEndDrag={onScroll} scrollEventThrottle={16}>
          {photos.map((p, i) => (
            <Pressable key={i} onPress={() => app.viewPhotos(it.photos, i)}>
              <Pic pic={p} w={w} h={Math.round(w * 0.98) + insets.top} />
            </Pressable>
          ))}
        </ScrollView>
        <IconBtn name="back" label={L.t('back')} onPress={app.pop} style={{ position: 'absolute', top: insets.top + 14, [L.start]: 16 } as any} />
        {!mine ? (
          <IconBtn name={saved ? 'heartFill' : 'heart'} color={C.primary} onPress={() => app.toast(repo.toggleSave(it.id, me) ? L.t('saved') : L.t('unsaved'))} style={{ position: 'absolute', top: insets.top + 14, [L.end]: 16 } as any} />
        ) : null}
        <View style={{ position: 'absolute', bottom: 14, [L.end]: 14, backgroundColor: C.label, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 2 } as any}>
          <T size={13} w="b" color={C.white} center>
            {`${page + 1} / ${photos.length}`}
          </T>
        </View>
      </View>
      <View style={{ paddingHorizontal: PAD, paddingTop: 18 }}>
        <T size={28} w="b" color={C.primary}>
          {L.m(it.price)}
        </T>
        <TText t={it.title} size={20} />
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 6, marginTop: 6 }}>
          <Icon name="pin" size={16} color={C.sub} />
          <T size={14} color={C.sub} style={{ flexShrink: 1 }}>
            {areaName(it.area, L.lang)} · {L.tr(CONDITIONS.find((c) => c.id === it.condition)?.name)}
          </T>
        </View>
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
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 12 }}>
          <Avatar name={seller?.name ?? '?'} />
          <View style={{ flex: 1 }}>
            <T size={16} w="s">
              {seller?.name}
            </T>
            <T size={13} color={C.sub}>
              {L.t('phoneVerified')} · {L.t('itemsSoldN', { n: itemsSold(db, it.sellerId) })} · {r.n ? L.t('ratingN', { a: r.avg, n: r.n }) : L.t('noRatings')}
            </T>
          </View>
          {!mine ? <LinkBtn title={L.t('report')} onPress={() => setReportOpen(true)} /> : null}
        </View>
        <Gap h={10} />
      </View>
      <Sheet visible={reportOpen} onClose={() => setReportOpen(false)}>
        <T size={22} w="b">
          {L.t('reportTitle')}
        </T>
        <T size={14} color={C.sub} style={{ marginTop: 4 }}>
          {L.t('reportSub')}
        </T>
        <View style={{ gap: 10, marginTop: 16 }}>
          {(['rScam', 'rWrong', 'rBanned', 'rOther'] as const).map((rr) => (
            <Choice key={rr} title={L.t(rr)} onPress={() => { repo.report('item', it.id, me, rr); setReportOpen(false); app.toast(L.t('reportSent')); }} />
          ))}
          <Btn v="outline" title={`${L.t('blockUser')} ${seller?.name ?? ''}`} onPress={() => { repo.toggleBlock(me, it.sellerId); setReportOpen(false); app.toast(L.t('blockedNote')); app.pop(); }} />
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
  const it = db.items.find((x) => x.id === params.itemId);
  if (!it) return null;
  const me = app.session.userId!;
  const mins = db.settings.holdMinutes;
  const holdLen = mins % 60 === 0 ? L.t('hours', { n: mins / 60 }) : L.t('mins', { n: mins });
  const mine = it.sellerId === me;
  const hold = () => {
    if (!repo.placeHold(it.id, me)) return app.toast(mine ? L.t('ownItem') : L.t('heldForOther'));
    app.replace('hold', { itemId: it.id });
  };
  return (
    <Screen header={<Header title={L.t('buyCashTitle')} />} footer={<Btn title={L.t('holdForMe')} disabled={mine} onPress={hold} />}>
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
    <Screen header={<Header title={L.t('heldForYou')} />} footer={<Btn v="outline" title={L.t('message')} onPress={() => app.push('chat', { chatId: repo.openChat(it.id, me) })} />}>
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
