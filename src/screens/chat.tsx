import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp, useL } from '../core/ctx';
import { translateText } from '../core/translate';
import { isArabic, repo, useDB } from '../data/repo';
import type { Message } from '../data/types';
import { ago, clockOf, countdown, timeLabel } from '../i18n';
import { C, F, PAD } from '../theme';
import { Icon } from '../ui/Icon';
import { Chip, ChipRow, Empty, Header, LinkBtn, Pic, Screen, T, useInterval } from '../ui/kit';
import { useTitle } from './bits';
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
      <Pic pic={it?.photos[0]} w={60} h={60} radius={10} />
      <View style={{ flex: 1 }}>
        <T size={16} w={unread ? 'b' : 's'}>
          {other?.name}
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

function Bubble({ m, mine }: { m: Message; mine: boolean }) {
  const app = useApp();
  const L = useL();
  const [tr, setTr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const arabic = isArabic(m.text);
  const other = m.text && (arabic ? L.lang !== 'ar' : L.lang === 'ar');
  const side = mine ? (L.rtl ? 'flex-start' : 'flex-end') : L.rtl ? 'flex-end' : 'flex-start';
  const shown = tr ?? m.text;
  const shownArabic = isArabic(shown);
  return (
    <View style={{ alignSelf: side, maxWidth: '80%' }}>
      <View style={{ backgroundColor: mine ? C.primary : C.card, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 9 }}>
        {m.photo ? (
          <Pressable onPress={() => app.viewPhotos([m.photo!])}>
            <Pic pic={m.photo} w={200} h={160} radius={10} />
          </Pressable>
        ) : null}
        {shown ? (
          <T size={16} color={mine ? C.white : C.ink} align={shownArabic ? 'right' : 'left'} style={{ writingDirection: shownArabic ? 'rtl' : 'ltr' }}>
            {shown}
          </T>
        ) : null}
        <T size={12} color={mine ? '#D7DCC6' : C.sub} align={L.rtl ? 'left' : 'right'}>
          {timeLabel(clockOf(m.at), L.lang)}
        </T>
      </View>
      {other ? (
        <Pressable
          hitSlop={6}
          onPress={async () => {
            if (tr) return setTr(null);
            setBusy(true);
            const out = await translateText(m.text, arabic ? 'ar' : 'en', L.lang);
            setBusy(false);
            if (out) setTr(out);
          }}
        >
          <T size={12} color={C.sub} align={side === 'flex-end' ? 'right' : 'left'}>
            {busy ? L.t('translating') : tr ? L.t('showOriginal') : L.t('translate')}
          </T>
        </Pressable>
      ) : null}
    </View>
  );
}

export function ChatThread({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [photoOpen, setPhotoOpen] = useState(false);
  const sv = useRef<ScrollView>(null);
  const [, tick] = useState(0);
  useInterval(() => tick((n) => n + 1), 1000);
  const c = db.chats.find((x) => x.id === params.chatId);
  const me = app.session.userId!;
  useEffect(() => {
    if (c) repo.markRead(c.id, me);
    setTimeout(() => sv.current?.scrollToEnd({ animated: false }), 50);
  }, [c?.messages.length]);
  const it = c ? db.items.find((x) => x.id === c.itemId) : undefined;
  const itemTitle = useTitle(it?.title);
  if (!c) return null;
  const otherId = c.buyerId === me ? c.sellerId : c.buyerId;
  const other = repo.user(otherId);
  const iBlocked = !!db.users.find((u) => u.id === me)?.blocked.includes(otherId);
  const send = (s: string, photo?: string) => {
    repo.sendMessage(c.id, me, s, photo);
    setText('');
  };
  const holdLine = it?.status === 'hold' && it.hold?.buyerId === c.buyerId ? `${L.t('onHold')} · ${countdown(it.hold.until - Date.now())}` : it?.status === 'sold' ? L.t('sold') : null;
  const rtlText = /[؀-ۿ]/.test(text) || (!text && L.rtl);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Header
          title={other?.name}
          right={
            <View style={{ flexDirection: L.row, gap: 4 }}>
              <LinkBtn title={iBlocked ? L.t('unblockUser') : L.t('blockUser')} onPress={() => { repo.toggleBlock(me, otherId); if (!iBlocked) app.toast(L.t('blockedNote')); }} />
              <LinkBtn title={L.t('reportUser')} onPress={() => { repo.report('user', otherId, me, 'chat'); app.toast(L.t('reportSent')); }} />
            </View>
          }
        />
        {it ? (
          <Pressable onPress={() => app.push(it.sellerId === me ? 'myPost' : 'item', { itemId: it.id })} style={{ flexDirection: L.row, gap: 12, alignItems: 'center', marginHorizontal: PAD, padding: 10, backgroundColor: C.card, borderRadius: 12 }}>
            <Pic pic={it.photos[0]} w={48} h={48} radius={8} />
            <View style={{ flex: 1 }}>
              <T size={15} w="s">
                {itemTitle}
              </T>
              <T size={14} w="b" color={C.primary}>
                {L.m(it.price)}
              </T>
              {holdLine ? (
                <T size={13} color={C.sub}>
                  {holdLine}
                </T>
              ) : null}
            </View>
            <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />
          </Pressable>
        ) : null}
        <View style={{ marginHorizontal: PAD, marginTop: 8, backgroundColor: C.notice, borderRadius: 10, padding: 10 }}>
          <T size={13}>{iBlocked ? L.t('blockedNote') : L.t('safetyTip')}</T>
        </View>
        <ScrollView ref={sv} style={{ flex: 1 }} contentContainerStyle={{ padding: PAD, gap: 8 }} keyboardShouldPersistTaps="handled" onContentSizeChange={() => sv.current?.scrollToEnd({ animated: true })}>
          {c.messages.map((m) => (
            <Bubble key={m.id} m={m} mine={m.from === me} />
          ))}
        </ScrollView>
        <View style={{ paddingBottom: 8, paddingHorizontal: PAD }}>
          <ChipRow>
            {[L.t('quick1'), L.t('quick2'), L.t('quick3')].map((q) => (
              <Chip key={q} title={q} onPress={() => send(q)} />
            ))}
          </ChipRow>
        </View>
        <View style={{ flexDirection: L.row, alignItems: 'flex-end', gap: 8, paddingHorizontal: PAD, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 10), borderTopWidth: 1, borderTopColor: C.border }}>
          <Pressable accessibilityLabel={L.t('photo')} onPress={() => setPhotoOpen(true)} style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border }}>
            <Icon name="camera" size={22} color={C.primary} />
          </Pressable>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={L.t('typeMessage')}
            placeholderTextColor="#8C8C7A"
            multiline
            style={{
              flex: 1, minWidth: 0, minHeight: 48, maxHeight: 120, backgroundColor: C.card, borderRadius: 12, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12,
              fontFamily: F.regular, fontSize: 16, color: C.ink, textAlign: rtlText ? 'right' : 'left', writingDirection: rtlText ? 'rtl' : 'ltr',
              ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null),
            }}
          />
          <Pressable accessibilityLabel={L.t('send')} onPress={() => send(text)} style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: text.trim() ? C.primary : C.tab, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="send" size={22} color={text.trim() ? C.white : C.sub} rtl={L.rtl} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
      <PhotoSheet visible={photoOpen} onClose={() => setPhotoOpen(false)} onPicked={(ps) => ps[0] && send('', ps[0])} max={1} />
    </View>
  );
}

export const _s = Screen;
