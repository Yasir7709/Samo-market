/**
 * Auto-translate on the device, free and with no keys:
 * - iPhone: Apple Translation (iOS 18+) through expo-translate-text 0.2.1
 * - Android: Google ML Kit through expo-translate-text 0.2.1
 * - Web preview: a small built-in phrase list (demo only).
 *
 * Why new Arabic posts were not translated before: the iPhone translator does ONE job at a time and refuses
 * every other request with "A translation is already in progress". Home asks for many titles at once, so all
 * but one failed, and a failed text was never asked again. Now every request waits its turn in one queue,
 * failures are never saved, and failed texts are tried again when the languages finish downloading, when the
 * app opens again, or when the post is opened.
 *
 * The Apple "Required Downloads" window only opens after the person taps "Download" (Home card or
 * Settings > Language). Nothing is sent to the translator before that, so Home is never interrupted.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { isArabic, repo } from '../data/repo';
import type { L10n, Lang, Text } from '../data/types';
import { normalizeDigits } from '../i18n';

type NativeFn = (input: string[], from: Lang, to: Lang) => Promise<string[] | null>;
let native: NativeFn | null = null;
if (Platform.OS !== 'web') {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('expo-translate-text');
    native = async (input, from, to) => {
      const r = await mod.onTranslateTask({ input, sourceLangCode: from, targetLangCode: to });
      const out = r?.translatedTexts;
      const arr = Array.isArray(out) ? out : typeof out === 'string' ? [out] : null;
      return arr && arr.length === input.length && arr.every((x) => typeof x === 'string' && x.trim()) ? arr : null;
    };
  } catch {
    native = null;
  }
}

// ---------- status and settings (remembered on this phone) ----------
export type TrStatus = 'ready' | 'not_downloaded' | 'downloading' | 'unsupported';
type TrState = { status: TrStatus; auto: boolean; cardHidden: boolean; epoch: number };
const SKEY = 'village-translate';
let st: TrState = {
  status: Platform.OS === 'web' ? 'ready' : native ? 'not_downloaded' : 'unsupported',
  auto: true,
  cardHidden: false,
  epoch: 0,
};
const subs = new Set<() => void>();
function set(p: Partial<TrState>) {
  st = { ...st, ...p };
  subs.forEach((f) => f());
  const { status, auto, cardHidden } = st;
  AsyncStorage.setItem(SKEY, JSON.stringify({ status: status === 'downloading' ? 'not_downloaded' : status, auto, cardHidden })).catch(() => {});
}
AsyncStorage.getItem(SKEY).then((raw) => {
  if (!raw) return;
  try {
    const s = JSON.parse(raw);
    const status: TrStatus = Platform.OS === 'web' ? 'ready' : !native ? 'unsupported' : s.status === 'ready' || s.status === 'unsupported' ? s.status : 'not_downloaded';
    st = { ...st, status, auto: s.auto !== false, cardHidden: !!s.cardHidden, epoch: st.epoch + 1 };
    subs.forEach((f) => f());
  } catch {
    // keep defaults
  }
}).catch(() => {});

export function useTr() {
  return useSyncExternalStore((f) => {
    subs.add(f);
    return () => subs.delete(f);
  }, () => st, () => st);
}
export const trActions = {
  setAuto: (v: boolean) => set({ auto: v }),
  hideCard: () => set({ cardHidden: true }),
  /** Try failed texts again now (e.g. when a post is opened). */
  retry: () => {
    failed.clear();
    set({ epoch: st.epoch + 1 });
  },
  /** Opens the Apple download window (iPhone) or downloads the Google model (Android). Only after a tap. */
  async download() {
    if (!native || st.status === 'downloading') return;
    set({ status: 'downloading' });
    try {
      const r = await runNative(['مرحبا'], 'ar', 'en');
      if (r) {
        failed.clear();
        set({ status: 'ready', cardHidden: true, epoch: st.epoch + 1 });
      } else set({ status: 'not_downloaded' });
    } catch (e: any) {
      const msg = String(e?.message ?? e);
      set({ status: /only supported|iOS 1[78]|not supported|unsupported/i.test(msg) ? 'unsupported' : 'not_downloaded' });
    }
  },
};

// ---------- one job at a time ----------
let chain: Promise<unknown> = Promise.resolve();
function runNative(input: string[], from: Lang, to: Lang): Promise<string[] | null> {
  const job = chain.then(() => (native ? native(input, from, to) : null));
  chain = job.catch(() => null);
  return job;
}

// ---------- demo phrase list (web preview) ----------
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
  'هوائية': '', 'بحالة': 'in condition', 'جيدة': 'good', 'جيد': 'good', 'سرير': 'bed', 'كبير': 'big', 'كبيرة': 'big', 'أبيض': 'white', 'أسود': 'black',
};
const REVERSE: Record<string, string> = Object.fromEntries(Object.entries(WORDS).filter(([, e]) => e).map(([a, e]) => [e.toLowerCase(), a]));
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
    if (hit !== undefined) known++;
    return hit ?? w;
  }).filter(Boolean);
  if (known / toks.length < 0.6) return null;
  const s = out.join(' ');
  return to === 'en' ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

// ---------- never translate links, emails or phone numbers ----------
const KEEP = /(https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+|\+?\d[\d\s-]{6,}\d)/g;
function split(text: string): { keep: boolean; s: string }[] {
  const out: { keep: boolean; s: string }[] = [];
  let last = 0;
  for (const m of text.matchAll(KEEP)) {
    if (m.index! > last) out.push({ keep: false, s: text.slice(last, m.index) });
    out.push({ keep: true, s: m[0] });
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push({ keep: false, s: text.slice(last) });
  return out.map((p) => (!p.keep && !/[A-Za-z؀-ۿ]/.test(p.s) ? { keep: true, s: p.s } : p));
}

/** Language of the text itself (never the app language used when posting): Arabic letters mean Arabic. */
export const detectLang = (s: string): Lang => (isArabic(s) ? 'ar' : 'en');
const key = (from: Lang, to: Lang, text: string) => `${from}>${to}|${text}`;
const failed = new Set<string>();
const pending = new Map<string, Promise<string | null>>();

/** Translates and saves; resolves to null if it can't (callers then show the original). Failures are never saved. */
export function translateText(text: string, from: Lang, to: Lang, opts: { force?: boolean } = {}): Promise<string | null> {
  if (!text.trim() || from === to) return Promise.resolve(null);
  const k = key(from, to, text);
  const cached = repo.cachedTranslation(k);
  if (cached) return Promise.resolve(cached);
  if (!opts.force && (st.status !== 'ready' || failed.has(k))) return Promise.resolve(null);
  const running = pending.get(k);
  if (running) return running;
  const job = (async () => {
    const parts = split(text);
    const todo = parts.filter((p) => !p.keep).map((p) => p.s.trim());
    let got: string[] | null = null;
    if (!todo.length) got = [];
    else if (Platform.OS === 'web' || !native) {
      const r = todo.map((x) => phrasebook(x, from, to));
      got = r.every(Boolean) ? (r as string[]) : null;
    } else {
      try {
        got = await runNative(todo, from, to);
      } catch {
        got = null;
      }
    }
    pending.delete(k);
    if (!got) {
      failed.add(k);
      return null;
    }
    let i = 0;
    const out = parts.map((p) => (p.keep ? p.s : (p.s.match(/^\s*/)![0] + got![i++] + p.s.match(/\s*$/)![0]))).join('').trim();
    if (!out) return null;
    repo.saveTranslation(k, out);
    return out;
  })();
  pending.set(k, job);
  return job;
}

/**
 * The text to show in the app language.
 * Auto translate ON: the translation with "Translated · See original". OFF: the original with "Translate".
 */
export function useTranslated(t: Text | undefined, lang: Lang) {
  const tr = useTr();
  const [mode, setMode] = useState<'auto' | 'orig' | 'tr'>('auto');
  const [busy, setBusy] = useState(false);
  const [, bump] = useState(0);
  const source = (t ? (t[t.orig] ?? t.en ?? t.ar ?? '') : '').trim();
  const from = detectLang(source);
  const own = t && t[lang] && t[lang]!.trim() && t[lang] !== source ? t[lang]!.trim() : undefined;
  const k = key(from, lang, source);
  const cached = repo.cachedTranslation(k);
  const want = from !== lang && !!source && (tr.auto ? mode !== 'orig' : mode === 'tr');
  useEffect(() => {
    if (!want || own || cached) return;
    let alive = true;
    const force = mode === 'tr';
    if (force) setBusy(true);
    translateText(source, from, lang, { force }).then((r) => {
      if (!alive) return;
      setBusy(false);
      if (r) bump((n) => n + 1);
    });
    return () => {
      alive = false;
    };
  }, [source, from, lang, want, own, cached, tr.epoch, tr.status]);
  const none = { text: source || ' ', translated: false, link: null as null | 'seeOriginal' | 'showTranslation' | 'translate' | 'translating', toggle: () => {} };
  if (!t) return { ...none, text: '' };
  if (from === lang) return none;
  const done = own ?? cached;
  if (want && done) return { text: done, translated: true, link: 'seeOriginal' as const, toggle: () => setMode('orig') };
  if (busy) return { ...none, link: 'translating' as const };
  if (tr.auto) return { ...none, link: done ? ('showTranslation' as const) : null, toggle: () => setMode('auto') };
  return { ...none, link: 'translate' as const, toggle: () => setMode('tr') };
}

/** Store text (name, description, products): the store's own text in this language first; otherwise a translation. */
export function useStoreText(l: L10n | undefined, lang: Lang) {
  const other: Lang = lang === 'ar' ? 'en' : 'ar';
  const own = l?.[lang]?.trim();
  const src = l?.[other]?.trim() ?? '';
  return useTranslated(own ? ({ orig: lang, [lang]: own } as Text) : src ? ({ orig: detectLang(src), [detectLang(src)]: src } as Text) : undefined, lang);
}

/** Search: both languages, Arabic or Latin digits, plus saved translations. */
export function searchText(t: Text | L10n | undefined): string {
  if (!t) return '';
  const parts = [t.en ?? '', t.ar ?? ''];
  for (const src of parts.filter(Boolean)) {
    const from = detectLang(src);
    const cached = repo.cachedTranslation(key(from, from === 'ar' ? 'en' : 'ar', src.trim()));
    if (cached) parts.push(cached);
  }
  return normalizeDigits(parts.join(' ')).toLowerCase();
}
export const isAndroid = Platform.OS === 'android';
