/**
 * The window on the buyer's phone after the seller marks an item sold to them: it slides up from the bottom with the
 * item photo and a light animation. "Congrats! You bought {item} for SAR {price}" (the price the seller entered),
 * "How was {seller}?" with 5 large stars, an optional comment, Send and Later; "Wrong price?" (once per sale, kept apart:
 * the seller decides) and "I didn't buy this". It opens within a few seconds while the app is open (never while typing),
 * or the next time the app opens; once per sale; one at a time. Also: the seller's answer page for the buyer's price.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Keyboard, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { TextInput } from '../ui/TextBox';
import { useKbInset } from '../ui/keyboard';
import { motionReduced } from '../core/stack';
import { Icon } from '../ui/Icon';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp, useL } from '../core/ctx';
import { hasContactInfo } from '../data/contact';
import { hasOffensive } from '../data/offensive';
import { blockedWith } from '../data/privacy';
import { purchaseApi, purchasesOf, saleWindow, useSaleWindow } from '../data/purchases';
import { repo, useDB } from '../data/repo';
import { cleanPriceInput, parsePrice } from '../i18n';
import { C, F, PAD } from '../theme';
import { Btn, Card, Field, Header, LinkBtn, Pic, Screen, T } from '../ui/kit';
import { Stars } from './bits';
import type { ScreenProps } from './registry';
import { useAlertsRead } from '../core/useAlertsRead';

function useTyping() {
  const [kb, setKb] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const a = Keyboard.addListener('keyboardDidShow', () => setKb(true));
    const b = Keyboard.addListener('keyboardDidHide', () => setKb(false));
    return () => { a.remove(); b.remove(); };
  }, []);
  return () => kb || !!(TextInput as any).State?.currentlyFocusedInput?.();
}

/** Lives in the app shell: opens the next waiting window, and any window asked for (from the "You bought…" alert). */
export function BuyerSaleHost() {
  const app = useApp();
  const db = useDB();
  const open = useSaleWindow();
  useAlertsRead({ saleId: open ?? undefined }, !!open);
  const typing = useTyping();
  const me = app.session.userId;
  const waiting = purchasesOf(db, me).filter((p) => p.prompt);
  const nextId = waiting[0]?.saleId;
  useEffect(() => {
    if (!me || open || !nextId || app.session.role !== 'user') return;
    // A few seconds after it arrives (or after the app opens), and never while the person is typing.
    const h = setInterval(() => { if (!typing() && !saleWindow.get()) { saleWindow.open(nextId); clearInterval(h); } }, 2500);
    return () => clearInterval(h);
  }, [me, open, nextId]);
  if (!open || !me) return null;
  const p = purchasesOf(db, me).find((x) => x.saleId === open);
  if (!p) return null;
  return <BuyerSaleSheet key={open} saleId={open} />;
}

function BuyerSaleSheet({ saleId }: { saleId: string }) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const insets = useSafeAreaInsets();
  const me = app.session.userId!;
  const p = purchasesOf(db, me).find((x) => x.saleId === saleId)!;
  const [stars, setStars] = useState(0);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [price, setPrice] = useState('');
  const once = useRef(false);
  const kb = useKbInset();
  const scroll = useRef<ScrollView>(null);
  const winH = useWindowDimensions().height;
  // While typing: a compact window (no photo, no second buttons) so the field and Send always fit above the keyboard.
  const compact = kb.shown;
  const slide = useRef(new Animated.Value(motionReduced() ? 0 : 40)).current;
  const pop = useRef(new Animated.Value(0.6)).current;
  useEffect(() => {
    // Shown: it will not open by itself again.
    if (p.prompt) purchaseApi.seen(saleId);
    Animated.timing(slide, { toValue: 0, duration: 260, useNativeDriver: true }).start();
    Animated.spring(pop, { toValue: 1, friction: 4, tension: 90, useNativeDriver: true }).start();
  }, []);
  const close = () => Animated.timing(slide, { toValue: 600, duration: 220, useNativeDriver: true }).start(() => saleWindow.close());
  const seller = repo.user(p.sellerId);
  const sellerName = seller?.name || p.sellerName || L.t('bUser');
  const item = db.items.find((x) => x.id === p.itemId);
  const title = item ? (item.title[L.lang] ?? item.title.en ?? item.title.ar ?? p.title) : p.title;
  const photo = item?.thumbs?.[0] ?? item?.photos[0] ?? p.photo;
  const contact = hasContactInfo(text) || hasOffensive(text);
  const blocked = blockedWith(db, me, p.sellerId);
  const send = async () => {
    if (once.current || !stars || contact) return; // one rating per sale, one tap
    once.current = true;
    setBusy(true);
    const R = repo as any;
    let ok = false;
    if (R.addReviewAsync) ok = await R.addReviewAsync('user', p.sellerId, me, saleId, stars, text);
    else { repo.addReview('user', p.sellerId, me, saleId, stars, text); ok = !repo.canReview(me, saleId); }
    setBusy(false);
    if (!ok) { once.current = false; return; }
    app.toast(L.t('mRated'));
    close();
  };
  const sendPrice = async () => {
    const v = parsePrice(price);
    if (!(v >= 0) || price.trim() === '' || v > 1000000) return app.toast(L.t('vPrice'));
    setBusy(true);
    const r = await purchaseApi.claim(saleId, me, v);
    setBusy(false);
    if (r === 'ok' || r === 'already') { setAsking(false); app.toast(L.t('bPriceSent', { p: L.m(v) })); }
    else app.toast(L.t(r === 'offline' ? 'eOffline' : 'eOther'));
  };
  const notBought = async () => {
    if (!(await app.confirm({ title: L.t('bNotBoughtQ'), text: L.t('bNotBoughtText'), yes: L.t('bYesNotBought'), danger: true }))) return;
    const r = await purchaseApi.deny(saleId, me);
    if (r === 'ok') { app.toast(L.t('bRemoved')); close(); }
    else if (r === 'pending') { app.toast(L.t('bDenyPending')); close(); }
    else app.toast(L.t(r === 'offline' ? 'eOffline' : 'eOther'));
  };
  // The window moves above the keyboard and scrolls on small phones: the comment, the price field and Send stay visible.
  return (
    <View ref={kb.ref} onLayout={kb.onLayout} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 140, paddingBottom: kb.pad }}>
      <Pressable style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: C.overlay }} onPress={close} accessibilityLabel={L.t('bLater')} />
      <View style={{ flex: 1 }} pointerEvents="box-none" />
      <Animated.View style={{ transform: [{ translateY: slide }], backgroundColor: C.sheet, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: Math.max(240, winH - kb.pad - insets.top - 12) }}>
        <ScrollView ref={scroll} bounces={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={{ padding: PAD, paddingBottom: kb.shown ? 14 : Math.max(insets.bottom, 16) + 8, gap: 10 }}
          onContentSizeChange={() => { if (kb.shown) scroll.current?.scrollToEnd({ animated: true }); }}>
        <View style={{ alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: C.border, marginBottom: 4 }} />
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 14 }}>
          {!compact ? <Animated.View style={{ transform: [{ scale: pop }] }}><Pic pic={photo} w={76} h={76} radius={14} /></Animated.View> : null}
          <View style={{ flex: 1 }}>
            <T size={compact ? 15 : 19} w="b" lh={compact ? 21 : 27}>{L.t('bCongrats', { i: title, p: L.m(p.price) })}</T>
          </View>
        </View>
        {asking && compact ? null : p.iRated ? <T size={15} w="s" color={C.sub}>{L.t('rYouRated')}</T> : !blocked ? (
          <>
            <T size={16} w="s" style={{ marginTop: 4 }}>{L.t('bHowWas', { s: sellerName })}</T>
            <View style={{ alignItems: 'center' }}><Stars value={stars} onChange={busy ? undefined : setStars} size={40} /></View>
            <Field value={text} onChangeText={setText} placeholder={L.t('bComment')} maxLength={300} />
            {contact ? <T size={13} w="s" color={C.brown}>{L.t(hasOffensive(text) ? 'wOffensive' : 'pNoContact')}</T> : null}
          </>
        ) : null}
        {asking ? (
          <View style={{ gap: 8 }}>
            <T size={14} w="s">{L.t('bWhatPrice')}</T>
            <View style={{ flexDirection: L.row, gap: 8, alignItems: 'center' }}>
              <TextInput keyboardAppearance={C.dark ? 'dark' : 'light'} value={price} onChangeText={(t) => setPrice(cleanPriceInput(t))} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={C.placeholder} style={{ flex: 1, height: 48, borderRadius: 10, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg, paddingHorizontal: 12, fontFamily: F.bold, fontSize: 18, color: C.ink, textAlign: 'left' }} />
              <Btn small title={L.t('bSendPrice')} busy={busy} onPress={sendPrice} />
            </View>
            <T size={12} color={C.sub}>{L.t('bPriceOnce')}</T>
          </View>
        ) : null}
        <View style={{ flexDirection: L.row, gap: 10, marginTop: 4 }}>
          <Btn flex v="outline" title={L.t('bLater')} onPress={close} />
          {!p.iRated && !blocked ? <Btn flex title={L.t('bSend')} busy={busy} disabled={!stars || contact} onPress={send} /> : null}
        </View>
        {p.claimedPrice != null ? <T size={13} color={C.sub}>{L.t('bPriceSent', { p: L.m(p.claimedPrice) })}</T> : null}
        {/* Two equal buttons side by side ("Send" stays the strongest button). */}
        {!compact ? <View style={{ flexDirection: L.row, gap: 10 }}>
          {p.claimedPrice == null && !asking ? <SoftBtn icon="tag" title={L.t('bWrongPrice')} onPress={() => setAsking(true)} /> : null}
          <SoftBtn icon="flag" title={L.t('bNotBought')} onPress={notBought} />
        </View> : null}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

/** A clear second-level button: border, soft background, small icon, at least 44 high. */
function SoftBtn({ icon, title, onPress }: { icon: 'tag' | 'flag'; title: string; onPress: () => void }) {
  const L = useL();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: pressed ? C.selBg : C.card, flexDirection: L.row, alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 8 })}>
      <Icon name={icon} size={16} color={C.sub} />
      <T size={14} w="s" color={C.ink} center style={{ flexShrink: 1 }}>{title}</T>
    </Pressable>
  );
}

/** The seller: "Ahmed says the price was SAR 80. Update it?" — Update or Keep mine. */
export function SaleClaim({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  useAlertsRead({ saleId: params.saleId });
  const [busy, setBusy] = useState(false);
  const sale = db.sales.find((s) => s.id === params.saleId);
  const it = sale ? db.items.find((x) => x.id === sale.itemId) : undefined;
  const me = app.session.userId!;
  if (!sale || sale.sellerId !== me || !sale.claim) return <Screen header={<Header title={L.t('cClaimTitle')} />}><T>{L.t('sNotAvailable')}</T></Screen>;
  const buyer = sale.buyerId ? repo.user(sale.buyerId) : undefined;
  const answer = async (upd: boolean) => {
    setBusy(true);
    const r = await purchaseApi.answer(sale.id, me, upd);
    setBusy(false);
    if (r === 'ok') { app.toast(L.t(upd ? 'cUpdated' : 'cKept')); app.pop(); }
    else app.toast(L.t(r === 'already' ? 'cAnswered' : r === 'offline' ? 'eOffline' : 'eOther'));
  };
  const done = !!sale.claim.answer;
  return (
    <Screen header={<Header title={L.t('cClaimTitle')} />} footer={done ? null : (
      <View style={{ flexDirection: L.row, gap: 10 }}>
        <Btn flex v="outline" title={L.t('cKeepMine')} disabled={busy} onPress={() => answer(false)} />
        <Btn flex title={L.t('cUpdate')} busy={busy} onPress={() => answer(true)} />
      </View>
    )}>
      <Card style={{ gap: 6 }}>
        {it ? <T size={15} color={C.sub} auto>{it.title[L.lang] ?? it.title.en ?? it.title.ar ?? ''}</T> : null}
        <T size={18} w="b" lh={26}>{L.t('cClaimText', { n: buyer?.name || L.t('bUser'), p: L.m(sale.claim.price) })}</T>
        <T size={15} color={C.sub}>{L.t('cClaimYours', { p: L.m(sale.price) })}</T>
        {done ? <T size={15} w="s" color={C.primary}>{L.t(sale.claim.answer === 'updated' ? 'cUpdated' : 'cKept')}</T> : null}
      </Card>
    </Screen>
  );
}
