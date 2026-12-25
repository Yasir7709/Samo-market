import { clockNow } from '../core/clock';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp, useL } from '../core/ctx';
import { detectLang, useTranslated } from '../core/translate';
import { isArabic, repo, useDB } from '../data/repo';
import type { Chat, Message } from '../data/types';
import { isServer } from '../data/mode';
import { adminReadChat, refreshChat, reportError } from '../data/server/sync';
import { sb } from '../data/server/client';
import { canMessage, sellerSuspended } from '../data/privacy';
import { hasPhone } from '../data/contact';
import { firstName } from '../data/market';
import { useBlockFlow } from './mprivacy';
import { ago, clockOf, countdown, timeLabel } from '../i18n';
import { C, F, PAD } from '../theme';
import { Icon } from '../ui/Icon';
import { closeOnTap, dismissThen, useKbInset } from '../ui/keyboard';
import { ActivityIndicator } from 'react-native';
import { Btn, Choice, Chip, ChipRow, Empty, Header, IconBtn, Pic, Screen, Sheet, T, useInterval } from '../ui/kit';
import { marketRepo, quickQuestions } from '../data/market';
import { TrLink, useTitle } from './bits';
import type { ScreenProps } from './registry';
import { PhotoSheet } from './shared';

function ChatRow({ c }: { c: any }) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const it = db.items.find((x) => x.id === c.itemId);
  const title = useTitle(it?.title);
  const other = repo.user(c.buyerId === me ? c.sellerId : c.buyerId);
  const last = c.messages[c.messages.length - 1];
  const unread = last && last.from !== me && (c.readBy[me] ?? 0) < last.at;
  const preview = last ? (last.text.length > 70 ? last.text.slice(0, 68).trimEnd() + '…' : last.text || L.t('photo')) : '';
  return (
    <Pressable onPress={() => app.push('chat', { chatId: c.id })} style={{ flexDirection: L.row, gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border }}>
      <Pic pic={it?.thumbs?.[0] ?? it?.photos[0]} w={60} h={60} radius={10} />
      <View style={{ flex: 1 }}>
        <T size={16} w={unread ? 'b' : 's'}>
          {other?.name || ((c.buyerId === me ? c.sellerId : c.buyerId) === 'deleted' ? L.t('sDeletedUser') : L.t('bUser'))}
        </T>
        <T size={13} color={C.sub}>
          {title}
        </T>
        {preview ? (
          <T size={14} color={unread ? C.ink : C.sub} w={unread ? 's' : 'r'}>
            {preview}
          </T>
        ) : null}
      </View>
      <View style={{ alignItems: 'center', gap: 6 }}>
        {last ? (
          <T size={12} color={C.sub}>
            {ago(last.at, L.lang)}
          </T>
        ) : null}
        {unread ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.primary }} /> : null}
      </View>
    </Pressable>
  );
}

export function Chats(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const blocked = db.users.find((u) => u.id === me)?.blocked ?? [];
  const list = db.chats
    .filter((c) => (c.buyerId === me || c.sellerId === me) && (c.messages.length || db.items.find((x) => x.id === c.itemId)?.hold?.buyerId === c.buyerId))
    .filter((c) => !blocked.includes(c.buyerId === me ? c.sellerId : c.buyerId))
    .sort((a, b) => (b.messages[b.messages.length - 1]?.at ?? 0) - (a.messages[a.messages.length - 1]?.at ?? 0));
  return (
    <Screen header={<Header title={L.t('chats')} />}>
      {list.length ? list.map((c) => <ChatRow key={c.id} c={c} />) : <Empty text={L.t('noChats')} icon="chat" />}
    </Screen>
  );
}

/** One message. Other people's messages follow Auto translate; your own messages never show "Translate". */
function Bubble({ m, mine, chatId }: { m: Message; mine: boolean; chatId: string }) {
  const app = useApp();
  const L = useL();
  const lang = detectLang(m.text || ' ');
  const tr = useTranslated(!mine && m.text ? { orig: lang, [lang]: m.text } : undefined, L.lang);
  const side = mine ? (L.rtl ? 'flex-start' : 'flex-end') : L.rtl ? 'flex-end' : 'flex-start';
  const shown = mine ? m.text : tr.text.trim() ? tr.text : m.text;
  const shownArabic = isArabic(shown);
  const pics = m.photos ?? (m.photo ? [m.photo] : []);
  return (
    <View style={{ alignSelf: side, maxWidth: '80%' }}>
      <View style={{ backgroundColor: mine ? C.primary : C.card, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 8 }}>
        {pics.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginBottom: shown ? 6 : 0 }}>
            {pics.map((p, i) => (
              <Pressable key={i} onPress={() => app.viewPhotos(pics, i)}>
                <Pic pic={p} w={pics.length > 1 ? 110 : 210} h={pics.length > 1 ? 110 : 170} radius={10} />
              </Pressable>
            ))}
          </View>
        ) : null}
        {shown ? (
          <T size={16} color={mine ? C.white : C.ink} align={shownArabic ? 'right' : 'left'} style={{ writingDirection: shownArabic ? 'rtl' : 'ltr', paddingHorizontal: 4 }}>
            {shown}
          </T>
        ) : null}
        <T size={12} color={mine ? '#D7DCC6' : C.sub} align={L.rtl ? 'left' : 'right'}>
          {timeLabel(clockOf(m.at), L.lang)}
        </T>
      </View>
      {!mine ? <TrLink link={tr.link} onPress={tr.toggle} align={side === 'flex-end' ? 'right' : 'left'} /> : null}
      {m.state === 'sending' ? <T size={12} color={C.sub} align={L.rtl ? 'left' : 'right'}>{L.t('sSending')}</T> : null}
      {m.state === 'failed' ? (
        <Pressable onPress={() => (repo as any).retryMessage?.(chatId, m.id)} hitSlop={8} style={{ flexDirection: L.row, alignItems: 'center', gap: 6, alignSelf: side, marginTop: 2 }}>
          <Icon name="info" size={14} color={C.brown} />
          <T size={13} w="b" color={C.brown}>{`${L.t('sNotSent')} · ${L.t('sTryAgain')}`}</T>
        </Pressable>
      ) : null}
    </View>
  );
}

export function ChatThread({ params }: ScreenProps) {
  const readOnly = params.readOnly === '1';
  const app = useApp();
  const L = useL();
  const db = useDB();
  const insets = useSafeAreaInsets();
  const kb = useKbInset();
  const [text, setText] = useState('');
  const [attach, setAttach] = useState<string[]>([]);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [offerOpen, setOfferOpen] = useState(false);
  const [offer, setOffer] = useState('');
  const blockFlow = useBlockFlow();
  const [serverCan, setServerCan] = useState<boolean | null>(null);
  const sv = useRef<ScrollView>(null);
  const [, tick] = useState(0);
  useInterval(() => tick((n) => n + 1), 1000);
  const [adminChat, setAdminChat] = useState<Chat | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (!isServer()) return;
    if (readOnly) adminReadChat(params.chatId).then((x) => { setAdminChat(x); if (!x) setMissing(true); }, (e) => { reportError(e); setMissing(true); });
    else if (!db.chats.some((x) => x.id === params.chatId)) refreshChat(params.chatId).then(() => setMissing(true));
  }, [params.chatId]);
  const c = (readOnly && isServer() ? adminChat : null) ?? db.chats.find((x) => x.id === params.chatId);
  const me = app.session.userId!;
  const myBlocks = (db.users.find((u) => u.id === me)?.blocked ?? []).join(',');
  // Server: ask whether this chat can still be used (it never says who blocked whom).
  useEffect(() => {
    if (!isServer() || readOnly) return;
    Promise.resolve(sb().rpc('can_message', { p_chat: params.chatId })).then(({ data }) => setServerCan(!!data)).catch(() => {});
  }, [params.chatId, myBlocks]);
  useEffect(() => {
    if (c && !readOnly) repo.markRead(c.id, me);
    setTimeout(() => sv.current?.scrollToEnd({ animated: false }), 50);
  }, [c?.messages.length]);
  useEffect(() => {
    if (kb.shown) setTimeout(() => sv.current?.scrollToEnd({ animated: true }), 80);
  }, [kb.shown]);
  const it0 = c ? db.items.find((x) => x.id === c.itemId) : undefined;
  // A post Admin hid (or of a suspended seller) is not shown to the buyer: no title, photo or price.
  const it = it0 && (it0.sellerId === app.session.userId || !((it0.hidden && it0.hiddenBy === 'admin') || sellerSuspended(db, it0.sellerId))) ? it0 : undefined;
  const itemTitle = useTitle(it?.title);
  if (!c) {
    return (
      <Screen header={<Header title="" />}>
        {missing ? <Empty text={L.t('sNotAvailable')} icon="chat" /> : <View style={{ alignItems: 'center', paddingVertical: 40 }}><ActivityIndicator color={C.primary} /></View>}
      </Screen>
    );
  }
  const otherId = c.buyerId === me ? c.sellerId : c.buyerId;
  const other = repo.user(otherId);
  const otherName = other?.name || (otherId === 'deleted' ? L.t('sDeletedUser') : L.t('bUser'));
  const canSend = readOnly ? false : isServer() ? serverCan !== false && canMessage(db, c, me) || (serverCan === true) : canMessage(db, c, me);
  const phoneTip = hasPhone(text);
  const iBlocked = !!db.users.find((u) => u.id === me)?.blocked.includes(otherId);
  // Choosing a photo never sends it: it waits above the text box until Send.
  const send = (s: string) => {
    if (!s.trim() && !attach.length) return;
    repo.sendMessage(c.id, me, s, attach);
    setText('');
    setAttach([]);
  };
  const onHold = it?.status === 'hold' && it.hold?.buyerId === c.buyerId;
  const holdLine = onHold ? `${L.t('onHold')} · ${countdown(it!.hold!.until - clockNow())}` : it?.status === 'sold' ? L.t('sold') : null;
  const quick = quickQuestions(it, c.buyerId === me, !!onHold).map((x) => L.tr(x));
  const canOffer = canSend && c.buyerId === me && it?.status === 'active';
  const rtlText = /[؀-ۿ]/.test(text) || (!text && L.rtl);
  const can = !!text.trim() || attach.length > 0;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }} {...closeOnTap}>
      <View ref={kb.ref} onLayout={kb.onLayout} style={{ flex: 1, paddingBottom: kb.pad }}>
        <Header title={otherName} right={<IconBtn name="more" label={L.t('moreActions')} onPress={() => setMenu(true)} bg={C.tab} />} />
        {it ? (
          <Pressable onPress={() => app.push(it.sellerId === me ? 'myPost' : 'item', { itemId: it.id })} style={{ flexDirection: L.row, gap: 12, alignItems: 'center', marginHorizontal: PAD, padding: 10, backgroundColor: C.card, borderRadius: 12 }}>
            <Pic pic={it.thumbs?.[0] ?? it.photos[0]} w={48} h={48} radius={8} />
            <View style={{ flex: 1 }}>
              <T size={15} w="s">{itemTitle}</T>
              <T size={14} w="b" color={C.primary}>{L.m(it.price)}</T>
              {holdLine ? <T size={13} color={C.sub}>{holdLine}</T> : null}
            </View>
            <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />
          </Pressable>
        ) : null}
        {!kb.shown ? (
          <View style={{ marginHorizontal: PAD, marginTop: 8, backgroundColor: C.notice, borderRadius: 10, padding: 10 }}>
            <T size={13}>{!canSend && !readOnly ? L.t('bCantSend') : L.t('safetyTip')}</T>
          </View>
        ) : null}
        <ScrollView ref={sv} style={{ flex: 1 }} contentContainerStyle={{ padding: PAD, paddingBottom: 20, gap: 8 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" onContentSizeChange={() => sv.current?.scrollToEnd({ animated: true })}>
          {c.messages.map((m) => (m.offer ? <OfferBubble key={m.id} m={m} mine={m.from === me} chatId={c.id} /> : <Bubble key={m.id} m={m} mine={m.from === me} chatId={c.id} />))}
        </ScrollView>
        {readOnly ? <View style={{ padding: 14, borderTopWidth: 1, borderTopColor: C.border, paddingBottom: Math.max(insets.bottom, 14) }}><T size={14} w="s" color={C.sub} center>{L.t('mReadOnly')}</T></View> : null}
        {!readOnly && !canSend ? <View style={{ padding: 14, borderTopWidth: 1, borderTopColor: C.border, paddingBottom: Math.max(insets.bottom, 14) }}><T size={14} w="s" color={C.sub} center>{L.t('bCantSend')}</T></View> : null}
        {readOnly || !canSend ? null : (
        <>
        {phoneTip ? <View style={{ marginHorizontal: PAD, marginTop: 6, backgroundColor: C.notice, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, flexDirection: L.row, alignItems: 'center', gap: 6 }}><Icon name="shield" size={14} color={C.brown} /><T size={13} w="s" color={C.brown}>{L.t('pChatTip')}</T></View> : null}
        <View style={{ paddingTop: 10, paddingBottom: 8, paddingHorizontal: PAD, borderTopWidth: 1, borderTopColor: C.border }}>
          <ChipRow>
            {canOffer ? <Chip title={`${L.t('mMakeOffer')} ＋`} selected onPress={() => setOfferOpen(true)} /> : null}
            {quick.map((q) => <Chip key={q} title={q} onPress={() => send(q)} />)}
          </ChipRow>
        </View>
        {attach.length ? (
          <View style={{ paddingHorizontal: PAD, paddingTop: 6 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingTop: 8, paddingRight: 8 }}>
              {attach.map((p, i) => (
                <View key={p + i}>
                  <Pic pic={p} w={72} h={72} radius={10} />
                  <Pressable accessibilityLabel={L.t('removePhoto')} hitSlop={8} onPress={() => setAttach(attach.filter((_, j) => j !== i))} style={{ position: 'absolute', top: -8, right: -8, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(28,30,22,0.88)', borderWidth: 2, borderColor: C.white, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="x" size={14} color={C.white} stroke={2.6} />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          </View>
        ) : null}
        <View style={{ flexDirection: L.row, alignItems: 'flex-end', gap: 8, paddingHorizontal: PAD, paddingTop: 8, paddingBottom: kb.shown ? 8 : Math.max(insets.bottom, 10) }}>
          <Pressable accessibilityLabel={L.t('photo')} onPress={() => dismissThen(() => setPhotoOpen(true))} style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border }}>
            <Icon name="camera" size={22} color={C.primary} />
          </Pressable>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={attach.length ? L.t('captionPh') : L.t('typeMessage')}
            placeholderTextColor="#8C8C7A"
            multiline
            style={{
              flex: 1, minWidth: 0, minHeight: 48, maxHeight: 120, backgroundColor: C.card, borderRadius: 12, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12,
              fontFamily: F.regular, fontSize: 16, color: C.ink, textAlign: rtlText ? 'right' : 'left', writingDirection: rtlText ? 'rtl' : 'ltr',
              ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null),
            }}
          />
          <Pressable accessibilityLabel={L.t('send')} onPress={() => send(text)} style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: can ? C.primary : C.tab, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="send" size={22} color={can ? C.white : C.sub} rtl={L.rtl} />
          </Pressable>
        </View>
        </>
        )}
      </View>
      <PhotoSheet visible={photoOpen} onClose={() => setPhotoOpen(false)} onPicked={(ps) => setAttach((a) => [...a, ...ps].slice(0, 6))} max={Math.max(1, 6 - attach.length)} />
      <Sheet visible={offerOpen} onClose={() => setOfferOpen(false)}>
        <T size={20} w="b">{L.t('mMakeOffer')}</T>
        {it ? <T size={14} color={C.sub}>{`${itemTitle} · ${L.m(it.price)}`}</T> : null}
        <TextInput value={offer} onChangeText={(t) => setOffer(t.replace(/[^\d.٠-٩]/g, ''))} keyboardType="decimal-pad" placeholder={L.t('mYourPrice')} placeholderTextColor="#8C8C7A" style={{ marginTop: 12, height: 56, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.card, paddingHorizontal: 14, fontFamily: F.bold, fontSize: 22, color: C.ink, textAlign: 'left' }} />
        <Btn style={{ marginTop: 14 }} title={L.t('mSendOffer')} disabled={!(Number(offer) > 0)} onPress={() => { marketRepo.makeOffer(c.id, me, Number(offer)); setOffer(''); setOfferOpen(false); }} />
      </Sheet>
      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <View style={{ gap: 10 }}>
          {otherId !== 'deleted' ? <Choice title={iBlocked ? L.t('bUnblock') : L.t('bBlockUser')} left={<Icon name="shield" />} onPress={async () => { setMenu(false); if (iBlocked) { repo.unblockUser(me, otherId); app.toast(L.t('bUnblocked')); return; } if (await blockFlow(otherId, firstName(other?.name), c.id)) app.pop(); }} /> : null}
          <Choice title={L.t('reportUser')} left={<Icon name="flag" color={C.brown} />} onPress={() => { repo.report('user', otherId, me, 'chat', undefined, c.id); setMenu(false); app.toast(L.t('reportSent')); }} />
        </View>
      </Sheet>
    </View>
  );
}

export const _s = Screen;


/** An offer in the chat: the other person taps Accept, Decline or Other price. */
function OfferBubble({ m, mine, chatId }: { m: Message; mine: boolean; chatId: string }) {
  const app = useApp();
  const L = useL();
  const [counter, setCounter] = useState('');
  const [asking, setAsking] = useState(false);
  const o = m.offer!;
  const side = mine ? (L.rtl ? 'flex-start' : 'flex-end') : L.rtl ? 'flex-end' : 'flex-start';
  const label = o.status === 'cancelled' ? `${L.t('mOfferX', { p: L.m(o.amount) })} · ${L.t('oCancelled')}` : o.status === 'accepted' ? L.t('mOfferAccepted', { p: L.m(o.amount) }) : o.status === 'declined' ? `${L.t('mOfferX', { p: L.m(o.amount) })} · ${L.t('mOfferDeclined')}` : o.status === 'countered' ? `${L.t('mOfferX', { p: L.m(o.amount) })} · ${L.t('mOfferCountered')}` : L.t('mOfferX', { p: L.m(o.amount) });
  return (
    <View style={{ alignSelf: side, maxWidth: '86%', backgroundColor: o.status === 'accepted' ? C.selBg : C.notice, borderRadius: 14, padding: 12, borderWidth: 1.5, borderColor: o.status === 'accepted' ? C.primary : '#E5D9A8' }}>
      <T size={17} w="b">{label}</T>
      {!mine && o.status === 'pending' ? (
        <View style={{ gap: 8, marginTop: 8 }}>
          <View style={{ flexDirection: L.row, gap: 8 }}>
            <Btn flex small title={L.t('mAccept')} onPress={() => marketRepo.answerOffer(chatId, m.id, app.session.userId!, 'accepted')} />
            <Btn flex small v="outline" title={L.t('mDecline')} onPress={() => marketRepo.answerOffer(chatId, m.id, app.session.userId!, 'declined')} />
          </View>
          {asking ? (
            <View style={{ flexDirection: L.row, gap: 8 }}>
              <TextInput value={counter} onChangeText={(t) => setCounter(t.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder={L.t('mYourPrice')} placeholderTextColor="#8C8C7A" style={{ flex: 1, height: 40, borderRadius: 10, borderWidth: 1, borderColor: C.border, backgroundColor: C.card, paddingHorizontal: 10, fontFamily: F.regular, fontSize: 16, color: C.ink }} />
              <Btn small title={L.t('mSend')} disabled={!(Number(counter) > 0)} onPress={() => { marketRepo.answerOffer(chatId, m.id, app.session.userId!, 'countered', Number(counter)); setAsking(false); }} />
            </View>
          ) : <Btn small v="ghost" title={L.t('mOtherPrice')} onPress={() => setAsking(true)} />}
        </View>
      ) : null}
    </View>
  );
}
