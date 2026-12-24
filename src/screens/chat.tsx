import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp, useL } from '../core/ctx';
import { repo, useDB } from '../data/repo';
import { ago, clockOf, countdown, timeLabel } from '../i18n';
import { C, F, PAD } from '../theme';
import { Icon } from '../ui/Icon';
import { ChipRow, Chip, Empty, Header, Pic, Screen, T, useInterval } from '../ui/kit';
import type { ScreenProps } from './registry';

export function Chats(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const list = db.chats
    .filter((c) => (c.buyerId === me || c.sellerId === me) && (c.messages.length || db.items.find((x) => x.id === c.itemId)?.hold?.buyerId === c.buyerId))
    .sort((a, b) => (b.messages[b.messages.length - 1]?.at ?? 0) - (a.messages[a.messages.length - 1]?.at ?? 0));
  return (
    <Screen header={<Header title={L.t('chats')} onBack={undefined} />}>
      {list.length ? null : <Empty text={L.t('noChats')} icon="chat" />}
      {list.map((c) => {
        const it = db.items.find((x) => x.id === c.itemId);
        const otherId = c.buyerId === me ? c.sellerId : c.buyerId;
        const other = repo.user(otherId);
        const last = c.messages[c.messages.length - 1];
        const unread = last && last.from !== me && (c.readBy[me] ?? 0) < last.at;
        const preview = last ? (last.text.length > 70 ? last.text.slice(0, 68).trimEnd() + '…' : last.text) : '';
        return (
          <Pressable key={c.id} onPress={() => app.push('chat', { chatId: c.id })} style={{ flexDirection: L.row, gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border }}>
            <Pic pic={it?.photos[0]} w={60} h={60} radius={10} />
            <View style={{ flex: 1 }}>
              <T size={16} w={unread ? 'b' : 's'}>
                {L.tr(other?.name)}
              </T>
              <T size={13} color={C.sub}>
                {L.tr(it?.title)}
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
              {unread ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.red }} /> : null}
            </View>
          </Pressable>
        );
      })}
    </Screen>
  );
}

export function ChatThread({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const sv = useRef<ScrollView>(null);
  const [, tick] = useState(0);
  useInterval(() => tick((n) => n + 1), 1000);
  const c = db.chats.find((x) => x.id === params.chatId);
  const me = app.session.userId!;
  useEffect(() => {
    if (c) repo.markRead(c.id, me);
    setTimeout(() => sv.current?.scrollToEnd({ animated: false }), 50);
  }, [c?.messages.length]);
  if (!c) return null;
  const it = db.items.find((x) => x.id === c.itemId);
  const otherId = c.buyerId === me ? c.sellerId : c.buyerId;
  const other = repo.user(otherId);
  const send = (s: string) => {
    repo.sendMessage(c.id, me, s);
    setText('');
  };
  const holdLine = it?.status === 'hold' && it.hold?.buyerId === c.buyerId
    ? `${L.t('onHold')} · ${countdown(it.hold.until - Date.now())}`
    : it?.status === 'sold' ? L.t('sold') : null;
  const rtlText = /[؀-ۿ]/.test(text) || (!text && L.rtl);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Header title={L.tr(other?.name)} />
        {it ? (
          <Pressable
            onPress={() => (it.sellerId === me ? app.push('myPost', { itemId: it.id }) : app.push('item', { itemId: it.id }))}
            style={{ flexDirection: L.row, gap: 12, alignItems: 'center', marginHorizontal: PAD, padding: 10, backgroundColor: C.card, borderRadius: 12 }}
          >
            <Pic pic={it.photos[0]} w={48} h={48} radius={8} />
            <View style={{ flex: 1 }}>
              <T size={15} w="s">
                {L.tr(it.title)}
              </T>
              <T size={14} w="b" color={C.red}>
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
        <ScrollView ref={sv} style={{ flex: 1 }} contentContainerStyle={{ padding: PAD, gap: 8 }} keyboardShouldPersistTaps="handled" onContentSizeChange={() => sv.current?.scrollToEnd({ animated: true })}>
          {c.messages.map((m) => {
            const mine = m.from === me;
            const arabic = /[؀-ۿ]/.test(m.text);
            // my messages sit on the "end" side (right in English, left in Arabic)
            const side = mine ? (L.rtl ? 'flex-start' : 'flex-end') : L.rtl ? 'flex-end' : 'flex-start';
            return (
              <View key={m.id} style={{ alignSelf: side, maxWidth: '80%', backgroundColor: mine ? C.ink : C.card, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 9 }}>
                <T size={16} color={mine ? C.white : C.ink} align={arabic ? 'right' : 'left'} style={{ writingDirection: arabic ? 'rtl' : 'ltr' }}>
                  {m.text}
                </T>
                <T size={12} color={mine ? '#BDB6AA' : C.sub} align={L.rtl ? 'left' : 'right'}>
                  {timeLabel(clockOf(m.at), L.lang)}
                </T>
              </View>
            );
          })}
        </ScrollView>
        <View style={{ paddingBottom: 8, paddingHorizontal: PAD }}>
          <ChipRow>
            {[L.t('quick1'), L.t('quick2'), L.t('quick3')].map((q) => (
              <Chip key={q} title={q} onPress={() => send(q)} />
            ))}
          </ChipRow>
        </View>
        <View style={{ flexDirection: L.row, alignItems: 'flex-end', gap: 10, paddingHorizontal: PAD, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 10), borderTopWidth: 1, borderTopColor: C.border }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={L.t('typeMessage')}
            placeholderTextColor="#8C857B"
            multiline
            style={{
              flex: 1, minHeight: 48, maxHeight: 120, backgroundColor: C.card, borderRadius: 12, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12,
              fontFamily: F.regular, fontSize: 16, color: C.ink, textAlign: rtlText ? 'right' : 'left', writingDirection: rtlText ? 'rtl' : 'ltr',
              ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null),
            }}
          />
          <Pressable accessibilityLabel={L.t('send')} onPress={() => send(text)} style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: text.trim() ? C.ink : C.tab, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="send" size={22} color={text.trim() ? C.white : C.sub} rtl={L.rtl} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

export const _s = Screen;
