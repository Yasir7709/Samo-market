/**
 * Auto-translate on the device, free and with no keys:
 * - iPhone: Apple Translation (iOS 18+) through expo-translate-text 0.2.1
 * - Android: Google ML Kit through expo-translate-text 0.2.1 (shows "Translations on Android by Google")
 * - Web preview / when the device can't translate: a small built-in phrase list for the demo; otherwise the original is shown.
 * Every translation is saved (db.translations) so it is not repeated. Never shows an empty text or an error.
 * Refund rules and terms are written by hand and never go through here.
 */
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { repo, isArabic } from '../data/repo';
import type { L10n, Lang, Text } from '../data/types';
import { normalizeDigits } from '../i18n';

let native: null | ((input: string, from: Lang, to: Lang) => Promise<string | null>) = null;
if (Platform.OS !== 'web') {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('expo-translate-text');
    native = async (input, from, to) => {
      const r = await mod.onTranslateTask({ input, sourceLangCode: from, targetLangCode: to });
      const out = Array.isArray(r?.translatedTexts) ? r.translatedTexts[0] : r?.translatedTexts;
      return typeof out === 'string' && out.trim() ? out : null;
    };
  } catch {
    native = null;
  }
}

/** Demo phrase list (used on the web preview, or when on-device translation is not available). */
const PHRASES: [string, string][] = [
  ['لابتوب للبيع ماك ١٦ جيجا', 'Mac laptop for sale, 16 GB'],
  ['لابتوب ماك نظيف، ذاكرة ١٦ جيجا، البطارية ممتازة، مع الشاحن.', 'Clean Mac laptop, 16 GB memory, excellent battery, with the charger.'],
  ['السلام عليكم، هل تقبل 400 ريال؟', 'Hello, would you accept SAR 400?'],
  ['حجزت الدراجة، سأدفع نقدًا عندما نلتقي.', 'I held the bike. I will pay cash when we meet.'],
  ['الخبز ممتاز لكن الانتظار طويل قليلًا.', 'The bread is excellent but the wait is a bit long.'],
];
const WORDS: Record<string, string> = {
  'لابتوب': 'laptop', 'للبيع': 'for sale', 'ماك': 'Mac', 'جيجا': 'GB', 'كنبة': 'sofa', 'دراجة': 'bike', 'جوال': 'phone', 'ثلاجة': 'fridge', 'صغيرة': 'small',
  'كرسي': 'chair', 'مكتب': 'desk', 'طاولة': 'table', 'نظيف': 'clean', 'نظيفة': 'clean', 'جديد': 'new', 'جديدة': 'new', 'مستعمل': 'used', 'مستعملة': 'used',
  'مع': 'with', 'الشاحن': 'the charger', 'شاحن': 'charger', 'ممتاز': 'excellent', 'ممتازة': 'excellent', 'البطارية': 'the battery', 'سعر': 'price', 'ريال': 'SAR',
  'غسالة': 'washing machine', 'تلفاز': 'TV', 'كاميرا': 'camera', 'عربة': 'stroller', 'أطفال': 'kids', 'رف': 'shelf', 'كتب': 'books', 'خزانة': 'wardrobe', 'ملابس': 'clothes',
  'مروحة': 'fan', 'آلة': 'machine', 'قهوة': 'coffee', 'سماعات': 'headphones', 'جيتار': 'guitar', 'مصباح': 'lamp', 'و': 'and', 'في': 'in', 'هل': 'is', 'متوفر': 'available',
};
const REVERSE: Record<string, string> = Object.fromEntries(Object.entries(WORDS).map(([a, e]) => [e.toLowerCase(), a]));
function phrasebook(text: string, from: Lang, to: Lang): string | null {
  const clean = text.trim();
  for (const [ar, en] of PHRASES) {
    if (from === 'ar' && to === 'en' && clean === ar) return en;
    if (from === 'en' && to === 'ar' && clean === en) return ar;
  }
  const toks = clean.replace(/[،,.؟?!]/g, ' ').split(/\s+/).filter(Boolean);
  if (!toks.length) return null;
  const dict = from === 'ar' ? WORDS : REVERSE;
  let known = 0;
  const out = toks.map((w) => {
    const n = normalizeDigits(w);
    if (/^[0-9.]+$/.test(n)) {
      known++;
      return n;
    }
    const hit = dict[from === 'ar' ? w : w.toLowerCase()];
    if (hit) known++;
    return hit ?? w;
  });
  if (known / toks.length < 0.6) return null;
  const s = out.join(' ');
  return to === 'en' ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

const key = (from: Lang, to: Lang, text: string) => `${from}>${to}|${text}`;
const pending = new Set<string>();

/** Translates and saves; resolves to null if it can't (callers then show the original). */
export async function translateText(text: string, from: Lang, to: Lang): Promise<string | null> {
  if (!text.trim() || from === to) return null;
  const k = key(from, to, text);
  const cached = repo.cachedTranslation(k);
  if (cached) return cached;
  if (pending.has(k)) return null;
  pending.add(k);
  let out: string | null = null;
  try {
    if (native) out = await native(text, from, to);
  } catch {
    out = null;
  }
  if (!out) out = phrasebook(text, from, to);
  pending.delete(k);
  if (out) repo.saveTranslation(k, out);
  return out;
}

/** The text to show in the app language, with "Translated · Show original". */
export function useTranslated(t: Text | undefined, lang: Lang) {
  const [orig, setOrig] = useState(false);
  const [, bump] = useState(0);
  const from: Lang = t?.orig ?? 'en';
  const source = (t?.[from] ?? t?.en ?? t?.ar ?? '').trim();
  const own = t?.[lang];
  const k = key(from, lang, source);
  const cached = repo.cachedTranslation(k);
  useEffect(() => {
    if (!t || from === lang || own || cached || !source) return;
    let alive = true;
    translateText(source, from, lang).then((r) => {
      if (alive && r) bump((n) => n + 1);
    });
    return () => {
      alive = false;
    };
  }, [source, from, lang, own, cached]);
  if (!t) return { text: '', translated: false, showingOriginal: false, toggle: () => {} };
  if (from === lang) return { text: source || ' ', translated: false, showingOriginal: false, toggle: () => {} };
  const tr = own ?? cached;
  if (!tr || orig) return { text: source || ' ', translated: false, showingOriginal: !!tr, toggle: () => setOrig(!orig), canTranslate: !!tr };
  return { text: tr, translated: true, showingOriginal: false, toggle: () => setOrig(true) };
}

/** Store text (name, description, products): the store's own text in this language first; otherwise a translation. */
export function useStoreText(l: L10n | undefined, lang: Lang) {
  const other: Lang = lang === 'ar' ? 'en' : 'ar';
  const own = l?.[lang]?.trim();
  const src = l?.[other]?.trim() ?? '';
  return useTranslated(own ? ({ orig: lang, [lang]: own } as Text) : ({ orig: other, [other]: src } as Text), lang);
}

/** Search: both languages, Arabic or Latin digits, plus saved translations. */
export function searchText(t: Text | L10n | undefined): string {
  if (!t) return '';
  const parts = [t.en ?? '', t.ar ?? ''];
  const from: Lang = (t as Text).orig ?? (isArabic(t.ar ?? '') ? 'ar' : 'en');
  const src = (t as any)[from] ?? '';
  const other: Lang = from === 'ar' ? 'en' : 'ar';
  const cached = repo.cachedTranslation(key(from, other, src));
  if (cached) parts.push(cached);
  return normalizeDigits(parts.join(' ')).toLowerCase();
}
export const isAndroid = Platform.OS === 'android';
