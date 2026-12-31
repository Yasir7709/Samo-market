import { tapFeel } from '../core/haptics';
import { clockNow } from '../core/clock';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { desktopWeb } from '../core/desktop';
import { TextInput } from '../ui/TextBox';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp, useL } from '../core/ctx';
import { detectLang, useTranslated } from '../core/translate';
import { isArabic, repo, useDB } from '../data/repo';
import type { Chat, DB, Message } from '../data/types';
import { isServer } from '../data/mode';
import { adminReadChat, ensurePost, refreshChat, reportError } from '../data/server/sync';
import { sb } from '../data/server/client';
import { blockedWith, canMessage, chatApi, chatStateOf, hiddenForMe, sellerSuspended } from '../data/privacy';
import { hasPhone } from '../data/contact';
import { firstName, unsentQuick, withoutRepeatedAccept } from '../data/market';
import { maybeAskPush } from '../core/push';
import { hasOffensive } from '../data/offensive';
import { useBlockFlow } from './mprivacy';
import { ago, clockOf, countdown, timeLabel } from '../i18n';
import { C, F, PAD } from '../theme';
import { Icon } from '../ui/Icon';
import { closeOnTap, dismissThen, useKbInset } from '../ui/keyboard';
import { ActivityIndicator } from 'react-native';
import { Avatar, Btn, Choice, Chip, ChipRow, Empty, Header, IconBtn, Pic, Screen, Sheet, T, useInterval } from '../ui/kit';
import { marketRepo, quickQuestions } from '../data/market';
import { TrLink, useTitle } from './bits';
import type { ScreenProps } from './registry';
import { PhotoSheet } from './shared';
import { UserAvatar } from '../ui/UserAvatar';
import { useAlertsRead } from '../core/useAlertsRead';
import { joinIso } from '../data/alerts';
import { useAccountLoading } from '../core/useAccountLoading';
import { usePageActive } from '../core/stack';

/** Hours and minutes left, like "1:42". */
export function hm(msLeft: number) {
  const m = Math.max(0, Math.ceil(msLeft / 60000));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}
/** The hold of this chat's buyer on its item (with "Buy" or an accepted offer), while it lasts. */
export function chatHold(db: DB, c: Chat) {
  if (c.kind === 'direct') return undefined;
  const it = db.items.find((x) => x.id === c.itemId);
  return it && it.status === 'hold' && it.hold && it.hold.buyerId === c.buyerId && it.hold.until > clockNow() ? it.hold : undefined;
}
/** Unread = the newest message is from the other person and I have not opened the chat since;
 *  for the seller, a new hold also counts as unread until the chat is opened. */
export function chatUnread(c: Chat, me: string, db?: DB) {
  const last = c.messages[c.messages.length - 1];
  if (last && last.from !== me && (c.readBy[me] ?? 0) < last.at) return true;
  const h = db ? chatHold(db, c) : undefined;
  return !!h && c.sellerId === me && (h.startedAt ?? 0) > (c.readBy[me] ?? 0);
}
/** Chats shown in my list: with messages (or a hold), not deleted from my list, not with someone blocked.
 *  A held item's chat is always shown (also with no messages) and goes to the top. */
export function myChats(db: DB, me: string) {
  const blocked = db.users.find((u) => u.id === me)?.blocked ?? [];
  return db.chats
    .filter((c) => (c.buyerId === me || c.sellerId === me) && (c.messages.length || !!chatHold(db, c)))
    .filter((c) => !hiddenForMe(c, me) || !!chatHold(db, c))
    .filter((c) => !blocked.includes(c.buyerId === me ? c.sellerId : c.buyerId));
}

/** A small box in place of the item photo (paused, gone, or still loading): never an empty box. */
function NoPic({ icon, loading }: { icon?: 'pause' | 'gone'; loading?: boolean }) {
  return (
    <View style={{ width: 60, height: 60, borderRadius: 10, backgroundColor: loading ? C.skeleton : C.tab, alignItems: 'center', justifyContent: 'center' }}>
      {icon === 'pause' ? (
        <View style={{ flexDirection: 'row', gap: 5 }}><View style={{ width: 6, height: 20, borderRadius: 2, backgroundColor: C.sub }} /><View style={{ width: 6, height: 20, borderRadius: 2, backgroundColor: C.sub }} /></View>
      ) : icon === 'gone' ? <Icon name="info" size={24} color={C.sub} /> : null}
    </View>
  );
}

function ChatRow({ c, closed, select }: { c: Chat; closed?: boolean; select?: (id: string) => void }) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const direct = c.kind === 'direct';
  const st = chatStateOf(db, c);
  // A closed chat (the item was removed) shows no item photo, title or price, for both people.
  const it = closed || direct ? undefined : db.items.find((x) => x.id === c.itemId);
  const title = useTitle(it?.title);
  const otherId = c.buyerId === me ? c.sellerId : c.buyerId;
  const other = repo.user(otherId);
  const otherName = other?.name || (otherId === 'deleted' ? L.t('sDeletedUser') : L.t('bUser'));
  const last = c.messages[c.messages.length - 1];
  const unread = chatUnread(c, me, db);
  const hold = chatHold(db, c);
  const iSell = c.sellerId === me;
  // Server: a post not loaded yet is fetched; meanwhile a light placeholder (never an empty box or a missing title).
  const [looked, setLooked] = useState(!isServer());
  useEffect(() => {
    if (!isServer() || direct || closed || it || st === 'paused' || !c.itemId) { setLooked(true); return; }
    ensurePost(c.itemId).finally(() => setLooked(true));
  }, [c.itemId, !!it, st]);
  const paused = !direct && !closed && !it && st === 'paused';
  const loading = !direct && !closed && !it && !paused && !looked;
  const gone = !direct && !closed && !it && !paused && looked;
  const preview = last ? (last.text.length > 70 ? last.text.slice(0, 68).trimEnd() + '…' : last.text || (last.offer ? L.t('mOfferX', { p: L.m(last.offer.amount) }) : L.t('photo'))) : '';
  const left = hold ? hm(hold.until - clockNow()) : '';
  const desktop = desktopWeb(app.width);
  return (
    <Pressable nativeID={desktop ? `desktop-chat-row-${c.id}` : undefined} onPress={() => select ? select(c.id) : app.push('chat', { chatId: c.id })} style={{ flexDirection: L.row, gap: desktop ? 8 : 12, paddingVertical: desktop ? 8 : 12, paddingHorizontal: hold ? 10 : 0, marginVertical: hold ? 4 : 0, borderRadius: hold ? 12 : 0, backgroundColor: hold ? C.selBg : 'transparent', borderBottomWidth: hold ? 0 : 1, borderBottomColor: C.border, opacity: closed ? 0.8 : 1 }}>
      {direct || (hold && iSell) ? (
        <UserAvatar userId={otherId} name={otherName} size={desktop ? 42 : 60} bg={hold ? C.primary : undefined} color={hold ? C.onPrimary : undefined} />
      ) : closed ? (
        <View style={{ width: 60, height: 60, borderRadius: 10, backgroundColor: C.tab, alignItems: 'center', justifyContent: 'center' }}><Icon name="chat" size={24} color={C.sub} /></View>
      ) : paused ? <NoPic icon="pause" /> : loading ? <NoPic loading /> : gone ? <NoPic icon="gone" /> : <Pic pic={it?.thumbs?.[0] ?? it?.photos[0]} w={desktop ? 42 : 60} h={desktop ? 42 : 60} radius={10} />}
      <View style={{ flex: 1, minWidth: desktop ? 0 : undefined }}>
        <T size={16} w={unread ? 'b' : 's'} lines={desktop ? 1 : undefined}>{otherName}</T>
        {direct ? <T size={13} color={C.sub}>{L.t('dDirect')}</T>
          : closed || gone ? <T size={13} color={C.sub}>{L.t('shGone')}</T>
          : paused ? <T size={13} color={C.sub}>{L.t('lNotNow')}</T>
          : loading ? <View style={{ height: 12, width: '60%', borderRadius: 6, backgroundColor: C.skeleton, marginVertical: 4 }} />
          : <T size={13} color={C.sub} lines={desktop ? 1 : undefined} auto>{title}</T>}
        {hold ? (
          <View style={{ alignSelf: desktop ? 'flex-start' : L.rtl ? 'flex-end' : 'flex-start', maxWidth: desktop ? '100%' : undefined, backgroundColor: C.btn, borderRadius: 8, paddingHorizontal: desktop ? 6 : 8, paddingVertical: desktop ? 0 : 2, marginTop: 3 }}>
            <T size={12} w="b" color={C.white} lines={desktop ? 1 : undefined}>{desktop ? <>{L.t('onHold')} · <T size={12} w="b" color={C.white} ltr>{left}</T></> : iSell ? L.t('hHoldFor', { n: firstName(other?.name) || L.t('bUser'), t: left }) : L.t('hYouHold', { t: left })}</T>
          </View>
        ) : null}
        {preview ? (
          <T size={14} color={unread ? C.ink : C.sub} w={unread ? 's' : 'r'} lines={desktop ? 2 : undefined} auto>
            {preview}
          </T>
        ) : null}
      </View>
      <View style={{ alignItems: 'center', gap: 6 }}>
        {last ? (
          <T size={12} color={C.sub} lines={desktop ? 1 : undefined}>
            {ago(last.at, L.lang)}
          </T>
        ) : null}
        {unread ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.btn }} /> : null}
      </View>
    </Pressable>
  );
}

export function Chats(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  if (!desktopWeb(app.width)) return <ConversationList />;
  return (
    <View nativeID="desktop-chat-workspace" style={{ flex: 1, flexDirection: L.row, margin: 24, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: C.border }}>
      <View nativeID="desktop-conversations" style={{ width: 320, [L.end === 'right' ? 'borderRightWidth' : 'borderLeftWidth']: 1, borderColor: C.border }}><ConversationList /></View>
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: C.tab, padding: 24 }}>
        <Empty icon="chat" text={L.rtl ? 'اختر محادثة لعرض رسائلها' : 'Select a conversation to read its messages'} />
      </View>
    </View>
  );
}

function ConversationList({ select, activeId }: { select?: (id: string) => void; activeId?: string }) {
  const L = useL();
  const db = useDB();
  const app = useApp();
  const accountLoading = useAccountLoading();
  const me = app.session.userId!;
  const [, tick] = useState(0);
  useInterval(() => tick((n) => n + 1), 15000); // the time left on holds stays right
  useEffect(() => { if (select) return; const h = setTimeout(() => maybeAskPush(() => app.push('pushAsk')), 1200); return () => clearTimeout(h); }, []);
  // Held items first (the seller sees them at once), then the newest.
  const lastAt = (c: Chat) => Math.max(c.messages[c.messages.length - 1]?.at ?? 0, chatHold(db, c)?.startedAt ?? 0);
  const list = myChats(db, me).sort((a, b) => (chatHold(db, b) ? 1 : 0) - (chatHold(db, a) ? 1 : 0) || lastAt(b) - lastAt(a));
  // Chats of removed items move to "Closed chats" (old messages stay readable). Chats of sold items do not change.
  const open = list.filter((c) => chatStateOf(db, c) !== 'closed');
  const closed = list.filter((c) => chatStateOf(db, c) === 'closed');
  return (
    <Screen header={<Header title={L.t('chats')} />}>
      {open.length ? open.map((c) => <View key={c.id} style={activeId === c.id ? { backgroundColor: C.selBg, borderRadius: 10, paddingHorizontal: 8 } : undefined}><ChatRow c={c} select={select} /></View>) : !closed.length ? (accountLoading ? <View style={{ alignItems: 'center', paddingVertical: 40, gap: 12 }}><ActivityIndicator color={C.primary} /><T size={14} color={C.sub}>{L.t('sLoading')}</T></View> : <Empty text={L.t('noChats')} icon="chat" />) : null}
      {closed.length ? (
        <>
          <T size={15} w="b" color={C.sub} style={{ marginTop: 20, marginBottom: 2 }}>{L.t('cClosedChats')}</T>
          {closed.map((c) => <ChatRow key={c.id} c={c} closed select={select} />)}
        </>
      ) : null}
    </Screen>
  );
}

/** One message. Other people's messages follow Auto translate; your own messages never show "Translate". */
function Bubble({ m, mine, chatId }: { m: Message; mine: boolean; chatId: string }) {
  const app = useApp();
  const desktop = desktopWeb(app.width);
  const L = useL();
  const lang = detectLang(m.text || ' ');
  const tr = useTranslated(!mine && m.text ? { orig: lang, [lang]: m.text } : undefined, L.lang);
  const side = mine ? (L.rtl ? 'flex-start' : 'flex-end') : L.rtl ? 'flex-end' : 'flex-start';
  const shown = mine ? m.text : tr.text.trim() ? tr.text : m.text;
  const shownArabic = isArabic(shown);
  const pics = m.photos ?? (m.photo ? [m.photo] : []);
  // A message that may be offensive is hidden behind "Show message" (for the person who received it).
  const [reveal, setReveal] = useState(false);
  if (m.flagged && !mine && !reveal) {
    return (
      <View style={{ alignSelf: side, maxWidth: '80%', backgroundColor: C.card, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: C.border }}>
        <T size={14} color={C.sub}>{L.t('wHidden')}</T>
        <Pressable onPress={() => setReveal(true)} hitSlop={8} accessibilityRole="button"><T size={14} w="b" color={C.primary}>{L.t('wShow')}</T></Pressable>
      </View>
    );
  }
  return (
    <View style={{ alignSelf: side, maxWidth: '80%' }}>
      <View style={{ backgroundColor: mine ? C.primary : C.card, borderRadius: desktop ? 10 : 14, paddingHorizontal: 10, paddingVertical: desktop ? 4 : 8 }}>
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
          <T size={desktop ? 14 : 16} lh={desktop ? 19 : undefined} color={mine ? C.onPrimary : C.ink} align={shownArabic ? 'right' : 'left'} style={{ writingDirection: shownArabic ? 'rtl' : 'ltr', paddingHorizontal: 4 }}>
            {shown}
          </T>
        ) : null}
        <T size={12} lh={desktop ? 15 : undefined} color={mine ? C.onPrimarySub : C.sub} align={L.rtl ? 'left' : 'right'}>
          {timeLabel(clockOf(m.at), L.lang)}
        </T>
      </View>
      {!mine ? <TrLink link={tr.link} onPress={tr.toggle} needsConsent={(tr as any).needsConsent} align={side === 'flex-end' ? 'right' : 'left'} /> : null}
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

/** "Cancel the hold? The item will be available for everyone again." — the other person gets an alert. */
export function useCancelHold() {
  const app = useApp();
  const L = useL();
  return async (itemId: string) => {
    if (!(await app.confirm({ title: L.t('hCancelQ'), text: L.t('hCancelText'), yes: L.t('hYesCancel'), no: L.t('hKeep'), danger: true }))) return false;
    repo.cancelHold(itemId, app.session.userId!);
    app.toast(L.t('holdCancelled'));
    return true;
  };
}

export function ChatThread({ params }: ScreenProps) {
  const readOnly = params.readOnly === '1';
  const app = useApp();
  const L = useL();
  const db = useDB();
  const insets = useSafeAreaInsets();
  const kb = useKbInset();
  const [text, setText] = useState('');
  const [composerHeight, setComposerHeight] = useState(36);
  const [attach, setAttach] = useState<string[]>([]);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [offerOpen, setOfferOpen] = useState(false);
  const [offer, setOffer] = useState('');
  const blockFlow = useBlockFlow();
  const cancelHold = useCancelHold();
  // Server: true / false only when the server answered; null = not known (still loading, or a connection problem).
  const [serverCan, setServerCan] = useState<boolean | null>(null);
  // The chat id on the server (a chat that already existed there keeps its own id).
  const [cid, setCid] = useState<string>(params.chatId);
  const known = db.chats.find((x) => x.id === params.chatId);
  const [ready, setReady] = useState(!isServer() || readOnly || known?.canSend !== undefined);
  const sendLock = useRef(0);
  const sv = useRef<ScrollView>(null);
  const [, tick] = useState(0);
  useInterval(() => tick((n) => n + 1), 1000);
  const [adminChat, setAdminChat] = useState<Chat | null>(null);
  const [missing, setMissing] = useState(false);
  // A chat page that is closing (sliding out) loads nothing and marks nothing as read.
  const pageActive = usePageActive();
  useEffect(() => {
    if (!isServer() || !pageActive) return;
    if (readOnly) adminReadChat(params.chatId).then((x) => { setAdminChat(x); if (!x) setMissing(true); }, (e) => { reportError(e); setMissing(true); });
    else if (!db.chats.some((x) => x.id === params.chatId)) refreshChat(params.chatId).then(() => setMissing(true));
  }, [params.chatId]);
  const c = (readOnly && isServer() ? adminChat : null) ?? db.chats.find((x) => x.id === cid) ?? db.chats.find((x) => x.id === params.chatId);
  const me = app.session.userId!;
  const myBlocks = (db.users.find((u) => u.id === me)?.blocked ?? []).join(',');
  const st = c ? chatStateOf(db, c) : 'open';
  // Server: first wait until the chat exists there (a new chat is made on the first tap on "Message"),
  // then ask whether it can be used. It never says who blocked whom, or why a post is paused.
  useEffect(() => {
    if (!isServer() || readOnly || !pageActive) return;
    let live = true;
    (async () => {
      const real = await chatApi.ready(params.chatId);
      if (!live) return;
      if (real !== cid) setCid(real);
      try {
        const { data, error } = await sb().rpc('can_message', { p_chat: real });
        if (!live) return;
        setServerCan(error ? null : data === true ? true : data === false ? false : null);
      } catch {
        if (live) setServerCan(null);
      }
      if (live) setReady(true);
    })();
    return () => { live = false; };
  }, [params.chatId, myBlocks, st]);
  // Opening the chat counts a new hold as seen (it was unread until opened).
  const holdStart = c ? chatHold(db, c)?.startedAt ?? 0 : 0;
  useEffect(() => {
    if (c && !readOnly && pageActive && holdStart && (c.readBy[me] ?? 0) < holdStart) chatApi.markRead(c.id, me);
  }, [holdStart]);
  // Opening the chat marks all its alerts as read (the server does the same in mark_chat_read).
  useAlertsRead({ chatId: c?.id ?? params.chatId }, !readOnly);
  useEffect(() => {
    if (c && !readOnly && pageActive) repo.markRead(c.id, me);
    setTimeout(() => sv.current?.scrollToEnd({ animated: false }), 50);
  }, [c?.messages.length]);
  useEffect(() => {
    if (kb.shown) setTimeout(() => sv.current?.scrollToEnd({ animated: true }), 80);
  }, [kb.shown]);
  const direct = c?.kind === 'direct';
  const it0 = c && !direct ? db.items.find((x) => x.id === c.itemId) : undefined;
  // A post Admin hid (or of a suspended seller) is not shown to the buyer: no title, photo or price.
  // A removed post's chat is closed for both people and shows no item at all.
  const it = it0 && st !== 'closed' && (it0.sellerId === app.session.userId || !((it0.hidden && it0.hiddenBy === 'admin') || sellerSuspended(db, it0.sellerId))) ? it0 : undefined;
  const itemTitle = useTitle(it?.title);
  const local = !!c && canMessage(db, c, me);
  // "You can't send messages in this chat" only when the server clearly said so.
  const canSend = readOnly ? false : isServer() ? (serverCan === false ? false : serverCan === true ? local || st === 'open' : local && c?.canSend !== false) : local;
  const canOffer = !direct && canSend && c?.buyerId === me && it?.status === 'active';
  const offerRequested = useRef(params.openOffer === true);
  useEffect(() => {
    if (!offerRequested.current || !ready || !canOffer || !pageActive) return;
    offerRequested.current = false;
    setOfferOpen(true);
  }, [ready, canOffer, pageActive]);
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
  const phoneTip = hasPhone(text);
  const iBlocked = !!db.users.find((u) => u.id === me)?.blocked.includes(otherId);
  const canOpenProfile = otherId !== 'deleted' && !!other && !blockedWith(db, me, otherId);
  const openProfile = () => { if (canOpenProfile) app.push('sellerProfile', { userId: otherId }); };
  // Choosing a photo never sends it: it waits above the text box until Send. One tap sends once.
  const send = (s: string) => {
    if (!s.trim() && !attach.length) return;
    if (Date.now() - sendLock.current < 600) return;
    sendLock.current = Date.now();
    const first = !c.messages.some((m) => m.from === me);
    if (first && hasOffensive(s)) { app.toast(L.t('wOffensive')); return; }
    repo.sendMessage(c.id, me, s, attach);
    tapFeel();
    setText('');
    setAttach([]);
    if (first) maybeAskPush(() => app.push('pushAsk'));
  };
  const onHold = !direct && it?.status === 'hold' && it.hold?.buyerId === c.buyerId;
  const iSell = c.sellerId === me;
  const agreed = onHold && it?.offer && it.offer.buyerId === c.buyerId ? it.offer.price : null;
  const holdLine = onHold ? (iSell ? `${joinIso(L.t('hHeldBy', { n: firstName(repo.user(c.buyerId)?.name) || L.t('bUser') }))} · ${L.t('hLeft', { t: countdown(it!.hold!.until - clockNow()) })}` : `${L.t('onHold')} · ${countdown(it!.hold!.until - clockNow())}`) : it?.status === 'sold' ? L.t('sold') : null;
  // A direct message has no offers, hold, item card or item quick replies.
  const quick = direct ? [] : unsentQuick(quickQuestions(it, c.buyerId === me, !!onHold), c, me).map((x) => L.tr(x));
  // One small centred line where the hold started: "Ahmed put this on hold for 2 hours".
  const holdInfo = onHold && it?.hold ? it.hold : undefined;
  const mins = db.settings.holdMinutes;
  const holdLen = mins % 60 === 0 ? L.t('hours', { n: mins / 60 }) : L.t('mins', { n: mins });
  const holderName = firstName(repo.user(c.buyerId)?.name) || L.t('bUser');
  const rtlText = /[؀-ۿ]/.test(text) || (!text && L.rtl);
  const can = !!text.trim() || attach.length > 0;
  const stopText = st === 'paused' ? L.t('cPaused') : st === 'closed' ? L.t('cClosed') : L.t('bCantSend');
  const messages = withoutRepeatedAccept(c.messages);
  const desktop = desktopWeb(app.width);
  return (
    <View nativeID={desktop ? 'desktop-chat-workspace' : undefined} style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top, flexDirection: desktop ? L.row : 'column', ...(desktop ? { margin: 24, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: C.border } : null) }} {...closeOnTap}>
      {desktop && !readOnly ? <View nativeID="desktop-conversations" style={{ width: 320, [L.end === 'right' ? 'borderRightWidth' : 'borderLeftWidth']: 1, borderColor: C.border }}><ConversationList activeId={c.id} select={(id) => { if (id !== c.id) app.replace('chat', { chatId: id }); }} /></View> : null}
      <View nativeID={desktop ? 'desktop-chat-thread' : undefined} ref={kb.ref} onLayout={kb.onLayout} style={{ flex: 1, minWidth: 0, paddingBottom: kb.pad }}>
        <Header leading={otherId !== 'deleted' ? <UserAvatar userId={otherId} name={otherName} size={34} onPress={canOpenProfile && !readOnly ? openProfile : undefined} /> : undefined} title={otherName} sub={direct ? L.t('dDirect') : undefined} onTitlePress={canOpenProfile && !readOnly ? openProfile : undefined} titleLabel={L.t('cViewProfile')} right={<IconBtn name="more" label={L.t('moreActions')} onPress={() => setMenu(true)} bg={C.tab} />} />
        {it ? (
          <Pressable nativeID={desktop ? 'desktop-chat-listing' : undefined} onPress={() => app.push(it.sellerId === me ? 'myPost' : 'item', { itemId: it.id })} style={{ flexDirection: L.row, gap: desktop ? 8 : 12, alignItems: 'center', marginHorizontal: PAD, padding: desktop ? 5 : 10, backgroundColor: C.card, borderRadius: 12 }}>
            <Pic pic={it.thumbs?.[0] ?? it.photos[0]} w={desktop ? 34 : 48} h={desktop ? 34 : 48} radius={8} />
            <View style={{ flex: 1 }}>
              <T size={desktop ? 14 : 15} w="s" lines={desktop ? 1 : undefined}>{itemTitle}</T>
              <T size={14} w="b" color={C.primary}>{agreed != null ? L.t('cAgreed', { p: L.m(agreed) }) : L.m(it.price)}</T>
              {holdLine ? <T size={desktop ? 12 : 13} color={C.sub} lines={desktop ? 1 : undefined}>{holdLine}</T> : null}
            </View>
            <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />
          </Pressable>
        ) : null}
        {onHold && !readOnly && st === 'open' ? (
          <View style={{ flexDirection: L.row, alignItems: 'center', gap: 10, marginHorizontal: PAD, marginTop: 6, flexWrap: 'wrap' }}>
            {iSell ? <Pressable hitSlop={8} onPress={() => app.push('sellerProfile', { userId: c.buyerId })}><T size={14} w="s" color={C.primary}>{L.t('cViewProfile')}</T></Pressable> : null}
            <View style={{ flex: 1 }} />
            <Btn small v="outline" title={L.t('hCancelHold')} onPress={() => cancelHold(it!.id)} />
          </View>
        ) : null}
        {!kb.shown ? (
          <View style={{ marginHorizontal: PAD, marginTop: 8, backgroundColor: C.notice, borderRadius: 10, padding: 10 }}>
            <T size={13}>{!canSend && !readOnly && ready ? stopText : L.t('safetyTip')}</T>
          </View>
        ) : null}
        <ScrollView nativeID={desktop ? 'desktop-message-history' : undefined} ref={sv} style={{ flex: 1, backgroundColor: desktop ? C.tab : undefined }} contentContainerStyle={{ padding: desktop ? 14 : PAD, paddingBottom: desktop ? 12 : 20, gap: desktop ? 5 : 8, ...(desktop ? { width: '100%', maxWidth: 900, alignSelf: 'center' } : null) }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" onContentSizeChange={() => sv.current?.scrollToEnd({ animated: true })}>
          {messages.map((m, i) => (
            <React.Fragment key={m.id}>
              {holdInfo && holdInfo.startedAt && holdInfo.startedAt <= m.at && (i === 0 || messages[i - 1].at < holdInfo.startedAt) ? <HoldLine text={L.t('hPutOnHold', { n: holderName, h: holdLen })} /> : null}
              {m.offer ? <OfferBubble m={m} mine={m.from === me} chatId={c.id} open={canSend} fromName={m.from === me ? '' : otherName} onName={canOpenProfile && !readOnly ? openProfile : undefined} /> : <Bubble m={m} mine={m.from === me} chatId={c.id} />}
            </React.Fragment>
          ))}
          {holdInfo && (!messages.length || (holdInfo.startedAt ?? 0) > messages[messages.length - 1].at) ? <HoldLine text={L.t('hPutOnHold', { n: holderName, h: holdLen })} /> : null}
        </ScrollView>
        {readOnly ? <View style={{ padding: 14, borderTopWidth: 1, borderTopColor: C.border, paddingBottom: Math.max(insets.bottom, 14) }}><T size={14} w="s" color={C.sub} center>{L.t('mReadOnly')}</T></View> : null}
        {!readOnly && !ready ? (
          <View style={{ padding: 14, borderTopWidth: 1, borderTopColor: C.border, paddingBottom: Math.max(insets.bottom, 14), flexDirection: L.row, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            <ActivityIndicator color={C.primary} />
            <T size={14} w="s" color={C.sub}>{L.t('cGettingReady')}</T>
          </View>
        ) : null}
        {!readOnly && ready && !canSend ? <View style={{ padding: 14, borderTopWidth: 1, borderTopColor: C.border, paddingBottom: Math.max(insets.bottom, 14) }}><T size={14} w="s" color={C.sub} center lh={21}>{stopText}</T></View> : null}
        {readOnly || !ready || !canSend ? null : (
        <>
        {phoneTip ? <View style={{ marginHorizontal: PAD, marginTop: 6, backgroundColor: C.notice, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, flexDirection: L.row, alignItems: 'center', gap: 6 }}><Icon name="shield" size={14} color={C.brown} /><T size={13} w="s" color={C.brown}>{L.t('pChatTip')}</T></View> : null}
        {canOffer || quick.length ? (
          <View style={{ paddingTop: 10, paddingBottom: 8, paddingHorizontal: PAD, borderTopWidth: 1, borderTopColor: C.border }}>
            <ChipRow>
              {canOffer ? <Chip title={`${L.t('mMakeOffer')} ＋`} selected onPress={() => setOfferOpen(true)} /> : null}
              {quick.map((q) => <Chip key={q} title={q} onPress={() => send(q)} />)}
            </ChipRow>
          </View>
        ) : null}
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
        <View nativeID={desktop ? 'desktop-message-composer' : undefined} style={{ flexDirection: L.row, alignItems: 'flex-end', gap: 8, paddingHorizontal: PAD, paddingTop: desktop ? 6 : 8, paddingBottom: kb.shown ? 8 : Math.max(insets.bottom, 10), borderTopWidth: canOffer || quick.length ? 0 : 1, borderTopColor: C.border }}>
          <Pressable accessibilityLabel={L.t('photo')} onPress={() => dismissThen(() => setPhotoOpen(true))} style={{ width: desktop ? 36 : 48, height: desktop ? 36 : 48, borderRadius: 12, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border }}>
            <Icon name="camera" size={22} color={C.primary} />
          </Pressable>
          <TextInput keyboardAppearance={C.dark ? 'dark' : 'light'}
            value={text}
            onChangeText={setText}
            placeholder={attach.length ? L.t('captionPh') : L.t('typeMessage')}
            placeholderTextColor={C.placeholder}
            multiline
            onContentSizeChange={desktop ? (event) => setComposerHeight(Math.min(120, Math.max(36, event.nativeEvent.contentSize.height))) : undefined}
            style={{
              flex: 1, minWidth: 0, minHeight: desktop ? 36 : 48, height: desktop ? (text ? composerHeight : 36) : undefined, maxHeight: 120, backgroundColor: C.card, borderRadius: 12, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, paddingTop: desktop ? 7 : 12, paddingBottom: desktop ? 7 : 12,
              fontFamily: F.regular, fontSize: desktop ? 14 : 16, color: C.ink, textAlign: rtlText ? 'right' : 'left', writingDirection: rtlText ? 'rtl' : 'ltr',
              ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null),
            }}
          />
          <Pressable accessibilityLabel={L.t('send')} onPress={() => send(text)} style={{ width: desktop ? 36 : 48, height: desktop ? 36 : 48, borderRadius: 12, backgroundColor: can ? C.primary : C.tab, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="send" size={22} color={can ? C.onPrimary : C.sub} rtl={L.rtl} />
          </Pressable>
        </View>
        </>
        )}
      </View>
      <PhotoSheet visible={photoOpen} onClose={() => setPhotoOpen(false)} onPicked={(ps) => setAttach((a) => [...a, ...ps].slice(0, 6))} max={Math.max(1, 6 - attach.length)} />
      <Sheet visible={offerOpen} onClose={() => setOfferOpen(false)}>
        <T size={20} w="b">{L.t('mMakeOffer')}</T>
        {it ? <T size={14} color={C.sub}>{`${itemTitle} · ${L.m(it.price)}`}</T> : null}
        <TextInput keyboardAppearance={C.dark ? 'dark' : 'light'} value={offer} onChangeText={(t) => setOffer(t.replace(/[^\d.٠-٩]/g, ''))} keyboardType="decimal-pad" placeholder={L.t('mYourPrice')} placeholderTextColor={C.placeholder} style={{ marginTop: 12, height: 56, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.card, paddingHorizontal: 14, fontFamily: F.bold, fontSize: 22, color: C.ink, textAlign: 'left' }} />
        <Btn style={{ marginTop: 14 }} title={L.t('mSendOffer')} disabled={!(Number(offer) > 0) || !offerOpen} onPress={() => {
          // One tap sends one offer (the sheet closes at once).
          if (!offerOpen || Date.now() - sendLock.current < 600) return;
          sendLock.current = Date.now();
          const amount = Number(offer);
          setOfferOpen(false);
          setOffer('');
          marketRepo.makeOffer(c.id, me, amount);
        }} />
      </Sheet>
      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <View style={{ gap: 10 }}>
          {canOpenProfile ? <Choice title={L.t('cViewProfile')} left={<Icon name="user" />} onPress={() => { setMenu(false); openProfile(); }} /> : null}
          {otherId !== 'deleted' ? <Choice title={iBlocked ? L.t('bUnblock') : L.t('bBlockUser')} left={<Icon name="shield" />} onPress={async () => { setMenu(false); if (iBlocked) { repo.unblockUser(me, otherId); app.toast(L.t('bUnblocked')); return; } if (await blockFlow(otherId, firstName(other?.name), c.id)) app.pop(); }} /> : null}
          <Choice title={L.t('reportUser')} left={<Icon name="flag" color={C.brown} />} onPress={() => { repo.report('user', otherId, me, 'chat', undefined, c.id); setMenu(false); app.toast(L.t('reportSent')); }} />
          {st !== 'open' ? <Choice title={L.t('cContactUs')} left={<Icon name="chat" />} onPress={() => { setMenu(false); app.push('contactUs'); }} /> : null}
          <Choice title={L.t('cDeleteFromList')} left={<Icon name="trash" color={C.brown} />} onPress={async () => {
            setMenu(false);
            if (!(await app.confirm({ title: L.t('cDeleteQ'), text: L.t('cDeleteText'), yes: L.t('cYesDelete'), danger: true }))) return;
            chatApi.hide(c.id, me);
            app.pop();
            app.toast(L.t('cDeleted'));
          }} />
        </View>
      </Sheet>
    </View>
  );
}

export const _s = Screen;

/** One small centred line inside the chat (not a message). */
function HoldLine({ text }: { text: string }) {
  return (
    <View style={{ alignSelf: 'center', backgroundColor: C.selBg, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 4, marginVertical: 2, maxWidth: '90%' }}>
      <T size={13} w="s" color={C.primary} center>{text}</T>
    </View>
  );
}


/** An offer in the chat (about 80% of the screen wide): the other person taps Accept, Decline or Other price.
 *  The buttons are stacked, full width, so no word is ever broken or cut (Arabic, English, larger phone text). */
function OfferBubble({ m, mine, chatId, open, fromName, onName }: { m: Message; mine: boolean; chatId: string; open: boolean; fromName: string; onName?: () => void }) {
  const app = useApp();
  const L = useL();
  const [counter, setCounter] = useState('');
  const [asking, setAsking] = useState(false);
  const [answered, setAnswered] = useState(false);
  const o = m.offer!;
  const side = mine ? (L.rtl ? 'flex-start' : 'flex-end') : L.rtl ? 'flex-end' : 'flex-start';
  const label = o.status === 'cancelled' ? `${L.t('mOfferX', { p: L.m(o.amount) })} · ${L.t('oCancelled')}` : o.status === 'accepted' ? L.t('mOfferAccepted', { p: L.m(o.amount) }) : o.status === 'declined' ? `${L.t('mOfferX', { p: L.m(o.amount) })} · ${L.t('mOfferDeclined')}` : o.status === 'countered' ? `${L.t('mOfferX', { p: L.m(o.amount) })} · ${L.t('mOfferCountered')}` : L.t('mOfferX', { p: L.m(o.amount) });
  // One tap answers once.
  const answer = (a: 'accepted' | 'declined' | 'countered', price?: number) => {
    if (answered) return;
    setAnswered(true);
    marketRepo.answerOffer(chatId, m.id, app.session.userId!, a, price);
  };
  return (
    <View style={{ alignSelf: side, width: '80%', backgroundColor: o.status === 'accepted' ? C.selBg : C.notice, borderRadius: 14, padding: 12, borderWidth: 1.5, borderColor: o.status === 'accepted' ? C.primary : C.noticeLine }}>
      {fromName ? (
        <Pressable disabled={!onName} onPress={onName} hitSlop={6} accessibilityRole={onName ? 'button' : undefined}>
          <T size={13} w="s" color={onName ? C.primary : C.sub}>{fromName}</T>
        </Pressable>
      ) : null}
      <T size={17} w="b">{label}</T>
      {!mine && o.status === 'pending' && open && !answered ? (
        <View style={{ gap: 8, marginTop: 10 }}>
          <Btn small title={L.t('mAccept')} onPress={() => answer('accepted')} />
          <Btn small v="outline" title={L.t('mDecline')} onPress={() => answer('declined')} />
          {asking ? (
            <View style={{ gap: 8 }}>
              <TextInput keyboardAppearance={C.dark ? 'dark' : 'light'} value={counter} onChangeText={(t) => setCounter(t.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder={L.t('mYourPrice')} placeholderTextColor={C.placeholder} style={{ height: 44, borderRadius: 10, borderWidth: 1, borderColor: C.border, backgroundColor: C.card, paddingHorizontal: 10, fontFamily: F.regular, fontSize: 16, color: C.ink }} />
              <Btn small title={L.t('mSend')} disabled={!(Number(counter) > 0)} onPress={() => { answer('countered', Number(counter)); setAsking(false); }} />
            </View>
          ) : <Btn small v="ghost" title={L.t('mOtherPrice')} onPress={() => setAsking(true)} />}
        </View>
      ) : null}
    </View>
  );
}
