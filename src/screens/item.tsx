import React, { useState } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp, useL } from '../core/ctx';
import { repo, useDB } from '../data/repo';
import type { Item, PayMethod } from '../data/types';
import { areaName, clockOf, CONDITIONS, countdown, dateLabel, dayKey, PAY_NAMES, timeLabel, tr } from '../i18n';
import { C, PAD } from '../theme';
import { Icon } from '../ui/Icon';
import {
  Avatar, Btn, Choice, Divider, Gap, Header, IconBtn, LinkBtn, MoneyCard, Notice, Pic, Screen, Sheet, Steps, T, useInterval,
} from '../ui/kit';
import type { ScreenProps } from './registry';
import { PayMethods } from './shared';

export function ItemSummary({ it, sub }: { it: Item; sub?: string }) {
  const L = useL();
  const seller = repo.user(it.sellerId);
  return (
    <View style={{ flexDirection: L.row, gap: 14, alignItems: 'center' }}>
      <Pic pic={it.photos[0]} w={92} h={92} radius={10} />
      <View style={{ flex: 1 }}>
        <T size={20} w="b" color={C.red}>
          {L.m(it.price)}
        </T>
        <T size={15}>{L.tr(it.title)}</T>
        <T size={13} color={C.sub}>
          {sub ?? `${L.t('soldBy')} ${L.tr(seller?.name)}`}
        </T>
      </View>
    </View>
  );
}

function holdUntilText(until: number, L: ReturnType<typeof useL>) {
  const today = dayKey(until) === dayKey(Date.now());
  const time = timeLabel(clockOf(until), L.lang);
  return L.t('heldUntil', { t: time }) + (today ? ` ${L.t('today')}` : ` ${dateLabel(until, L.lang)}`);
}

export function ItemPage({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const insets = useSafeAreaInsets();
  const it = db.items.find((x) => x.id === params.itemId);
  const [page, setPage] = useState(0);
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
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => setPage(Math.round(e.nativeEvent.contentOffset.x / Math.max(1, w)));
  const message = () => {
    const chatId = repo.openChat(it.id, me);
    app.push('chat', { chatId });
  };

  let footer: React.ReactNode;
  if (mine) footer = <Btn title={L.t('manage')} onPress={() => app.push('myPost', { itemId: it.id })} />;
  else if (it.status === 'sold' || it.status === 'removed') footer = <Btn v="outline" title={L.t('message')} onPress={message} />;
  else if (heldForMe) footer = (
    <View style={{ flexDirection: L.row, gap: 12 }}>
      <Btn flex v="outline" title={L.t('message')} onPress={message} />
      <Btn flex v="red" title={L.t('heldForYou')} onPress={() => app.push('hold', { itemId: it.id })} />
    </View>
  );
  else footer = (
    <View style={{ flexDirection: L.row, gap: 12 }}>
      <Btn flex v="outline" title={L.t('message')} onPress={message} />
      <Btn flex v="red" title={L.t('buy')} disabled={heldForOther} onPress={() => app.push('pay', { itemId: it.id })} />
    </View>
  );

  return (
    <Screen pad={false} top={false} footer={footer}>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onScroll} onScrollEndDrag={onScroll} scrollEventThrottle={16}>
          {photos.map((p, i) => (
            <Pic key={i} pic={p} w={w} h={Math.round(w * 0.98) + insets.top} />
          ))}
        </ScrollView>
        <IconBtn name="back" label={L.t('back')} onPress={app.pop} style={{ position: 'absolute', top: insets.top + 14, [L.start]: 16 } as any} />
        {!mine ? (
          <IconBtn
            name={saved ? 'heartFill' : 'heart'}
            color={C.red}
            onPress={() => app.toast(repo.toggleSave(it.id, me) ? L.t('saved') : L.t('unsaved'))}
            style={{ position: 'absolute', top: insets.top + 14, [L.end]: 16 } as any}
          />
        ) : null}
        <View style={{ position: 'absolute', bottom: 14, [L.end]: 14, backgroundColor: 'rgba(26,26,26,0.85)', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 2 } as any}>
          <T size={13} w="b" color={C.white} center>
            {L.rtl ? `${page + 1} من ${photos.length}` : `${page + 1} / ${photos.length}`}
          </T>
        </View>
      </View>
      <View style={{ paddingHorizontal: PAD, paddingTop: 18 }}>
        <T size={28} w="b" color={C.red}>
          {L.m(it.price)}
        </T>
        <T size={20}>{L.tr(it.title)}</T>
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 6, marginTop: 6 }}>
          <Icon name="pin" size={16} color={C.sub} />
          <T size={14} color={C.sub} style={{ flexShrink: 1 }}>
            {areaName(it.area, L.lang)} · {L.tr(CONDITIONS.find((c) => c.id === it.condition)?.name)}
          </T>
        </View>
        {it.leavingSoon && it.status === 'active' ? (
          <Notice style={{ marginTop: 16 }}>
            <T size={15}>
              <T size={15} w="b">{L.t('leavingSoonDot')}</T> {L.t('pickupBefore')} {it.leaveBy ? dateLabel(it.leaveBy, L.lang) : ''}.
            </T>
          </Notice>
        ) : null}
        {heldForMe && it.hold ? <Notice style={{ marginTop: 16 }} title={L.t('heldForYou')} text={`${holdUntilText(it.hold.until, L)} · ${countdown(it.hold.until - Date.now())}`} /> : null}
        {heldForOther && it.hold ? <Notice style={{ marginTop: 16 }} title={L.t('heldForOther')} text={`${L.t('heldOtherSub')} ${countdown(it.hold.until - Date.now())}`} /> : null}
        {it.status === 'sold' ? <Notice style={{ marginTop: 16 }} title={L.t('itemSold')} /> : null}
        {it.status === 'removed' ? <Notice style={{ marginTop: 16 }} title={L.t('itemRemoved')} /> : null}
        <T size={16} style={{ marginTop: 18 }} lh={26}>
          {L.tr(it.description)}
        </T>
        <Divider style={{ marginVertical: 18 }} />
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 12 }}>
          <Avatar name={L.tr(seller?.name)} />
          <View style={{ flex: 1 }}>
            <T size={16} w="s">
              {L.tr(seller?.name)}
            </T>
            <T size={14} color={C.sub}>
              {L.t('phoneVerified')}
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
          {(['rScam', 'rWrong', 'rBanned', 'rOther'] as const).map((r) => (
            <Choice key={r} title={L.t(r)} onPress={() => { repo.report(it.id, me, r); setReportOpen(false); app.toast(L.t('reportSent')); }} />
          ))}
          <Btn v="ghost" title={L.t('cancel')} onPress={() => setReportOpen(false)} />
        </View>
      </Sheet>
    </Screen>
  );
}

/** Buy: used items are paid in cash when buyer and seller meet. */
export function HoldAsk({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const it = db.items.find((x) => x.id === params.itemId);
  if (!it) return null;
  const me = app.session.userId!;
  const mins = db.settings.holdMinutes;
  const holdLen = mins % 60 === 0 ? L.t('hours', { n: mins / 60 }) : L.t('mins', { n: mins });
  const hold = () => {
    if (!repo.placeHold(it.id, me)) return app.toast(L.t('heldForOther'));
    app.replace('hold', { itemId: it.id });
  };
  return (
    <Screen header={<Header title={L.t('buyCashTitle')} />} footer={<Btn v="red" title={L.t('holdForMe')} onPress={hold} />}>
      <Gap h={8} />
      <ItemSummary it={it} />
      <Notice style={{ marginTop: 22 }} title={L.t('buyCashNote')} text={L.t('holdForMeSub', { t: holdLen })} />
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
  const message = () => app.push('chat', { chatId: repo.openChat(it.id, me) });
  return (
    <Screen
      header={<Header title={L.t('heldForYou')} />}
      footer={
        <View style={{ flexDirection: L.row, gap: 12 }}>
          <Btn flex v="outline" title={L.t('message')} onPress={message} />
        </View>
      }
    >
      <Gap h={8} />
      <ItemSummary it={it} />
      {mine && it.hold ? (
        <>
          <Notice style={{ marginTop: 20 }} title={holdUntilText(it.hold.until, L)} text={L.t('nobodyElse')}>
            <View style={{ flexDirection: L.row, alignItems: 'center', gap: 8, marginTop: 10 }}>
              <Icon name="clock" size={18} color={C.red} />
              <T size={14} color={C.sub}>
                {L.t('timeLeft')}
              </T>
              <T size={18} w="b" color={C.red} style={{ writingDirection: 'ltr' } as any}>
                {countdown(it.hold.until - Date.now())}
              </T>
            </View>
          </Notice>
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

export const _unused = Pressable;
