import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { trActions, useStoreText, useTranslated } from '../core/translate';
import type { L10n, Text } from '../data/types';
import { C } from '../theme';
import { Icon } from '../ui/Icon';
import { T } from '../ui/kit';

/** Text in the user's language. Under translated text: "Translated · Show original" (the original is always saved). */
export function TText({ t, l, size = 16, w = 'r', color, lh, store }: { t?: Text; l?: L10n; size?: number; w?: 'r' | 'm' | 's' | 'b'; color?: string; lh?: number; store?: boolean }) {
  const L = useL();
  const a = useTranslated(store ? undefined : t, L.lang);
  const b = useStoreText(store ? l : undefined, L.lang);
  const r = store ? b : a;
  return (
    <View>
      <T size={size} w={w} color={color} lh={lh} auto>
        {r.text}
      </T>
      <TrLink link={r.link} onPress={r.toggle} needsConsent={(r as any).needsConsent} />
    </View>
  );
}

/** "Translated · See original", "Show translation", "Translate" or "Translating…" under a text. */
/** "Translate" / "Translated · See original". The first translation asks once: "To translate, the text of posts and chats is sent to Microsoft." */
export function TrLink({ link, onPress, color = C.sub, align, needsConsent }: { link: null | 'seeOriginal' | 'showTranslation' | 'translate' | 'translating'; onPress: () => void; color?: string; align?: 'left' | 'right'; needsConsent?: boolean }) {
  const L = useL();
  const app = useApp();
  if (!link) return null;
  const press = needsConsent ? async () => { if (await trActions.ensureConsent(app.confirm, L)) onPress(); } : onPress;
  const text = link === 'seeOriginal' ? `${L.t('translated')} · ${L.t('seeOriginal')}` : link === 'showTranslation' ? L.t('showTranslation') : link === 'translate' ? L.t('translate') : L.t('translating');
  return (
    <Pressable onPress={link === 'translating' ? undefined : press} hitSlop={6}>
      <T size={12} color={color} w="s" align={align}>
        {text}
      </T>
    </Pressable>
  );
}

/** Plain string version (for titles in lists): translated if possible, never empty. */
export function useTitle(t?: Text) {
  const L = useL();
  return useTranslated(t, L.lang).text;
}

/** A money line with a round "!" that explains it. */
export function InfoLine({ k, v, info, bold, size = 15, minus }: { k: string; v: string; info?: string; bold?: boolean; size?: number; minus?: boolean }) {
  const L = useL();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ paddingVertical: 4 }}>
      <View style={{ flexDirection: L.row, alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1, flexDirection: L.row, alignItems: 'center', gap: 6 }}>
          <View style={{ flexShrink: 1 }}>
            <T size={size} w={bold ? 'b' : 'r'}>
              {k}
            </T>
          </View>
          {info ? (
            <Pressable accessibilityLabel="info" onPress={() => setOpen(!open)} hitSlop={10} style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: open ? C.primary : C.tab, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="info" size={14} color={open ? C.onPrimary : C.ink} stroke={2.6} />
            </Pressable>
          ) : null}
        </View>
        <T size={size} w={bold ? 'b' : 's'} color={minus ? C.primary : C.ink}>
          {v}
        </T>
      </View>
      {open && info ? (
        <View style={{ backgroundColor: C.notice, borderRadius: 8, padding: 10, marginTop: 6 }}>
          <T size={13} lh={20}>
            {info}
          </T>
        </View>
      ) : null}
    </View>
  );
}

/** The short refund box shown above every Pay button. */
export function RefundBox({ until }: { until?: string }) {
  const L = useL();
  return (
    <View style={{ backgroundColor: C.selBg, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: C.border }}>
      <T size={13} lh={20}>
        {until ? L.t('refundBox', { t: until }) : L.t('refundBoxOrder')}
      </T>
    </View>
  );
}

export function Stars({ value, size = 22, onChange }: { value: number; size?: number; onChange?: (n: number) => void }) {
  const L = useL();
  return (
    <View style={{ flexDirection: L.row, gap: 4 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} disabled={!onChange} onPress={() => onChange?.(n)} hitSlop={4}>
          <T size={size} color={n <= value ? C.star : C.dim} lh={size + 6}>
            {n <= value ? '★' : '☆'}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

export function Pill({ text, tone = 'olive' }: { text: string; tone?: 'olive' | 'brown' | 'gray' | 'notice' }) {
  const L = useL();
  const bg = tone === 'olive' ? C.selBg : tone === 'brown' ? C.errBg : tone === 'notice' ? C.notice : C.tab;
  const fg = tone === 'olive' ? C.primary : tone === 'brown' ? C.brown : C.ink;
  return (
    <View style={{ alignSelf: L.rtl ? 'flex-end' : 'flex-start', backgroundColor: bg, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 1, marginTop: 4 }}>
      <T size={12} w="s" color={fg}>
        {text}
      </T>
    </View>
  );
}
