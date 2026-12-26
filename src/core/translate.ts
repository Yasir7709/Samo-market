/**
 * Translation WITHOUT downloads (the phone's own translator is no longer used: Apple's language download never finished).
 * - Real server: the Supabase function "translate" (Microsoft Azure Translator). The app sends only the id of a post or a
 *   message — never free text — and the server checks the person may read it. Posts are translated once and saved for
 *   everyone (again after an edit); chat messages only for the two people in that chat. Saved translations come with the
 *   posts and chats, so most texts never need a new call. Visitors see saved translations only.
 * - Demo / web preview: a small built-in phrase list.
 * "Auto translate" is OFF until the person agrees once: "To translate, the text of posts and chats is sent to Microsoft."
 * If the key is missing, the free limit is reached or there is no internet, the original text is shown with no error.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { isArabic, repo } from '../data/repo';
import type { L10n, Lang, Text } from '../data/types';
import { normalizeDigits } from '../i18n';

// ---------- settings (remembered on this phone) ----------
export type TrStatus = 'ready';
type TrState = { status: TrStatus; auto: boolean; consented: boolean; epoch: number };
const SKEY = 'village-translate-2';
let st: TrState = { status: 'ready', auto: false, consented: false, epoch: 0 };
const subs = new Set<() => void>();
function set(p: Partial<TrState>) {
  st = { ...st, ...p };
  subs.forEach((f) => f());
  AsyncStorage.setItem(SKEY, JSON.stringify({ auto: st.auto, consented: st.consented })).catch(() => {});
}
AsyncStorage.getItem(SKEY).then((raw) => {
  if (!raw) return;
  try {
    const s = JSON.parse(raw);
    st = { ...st, auto: !!s.auto && !!s.consented, consented: !!s.consented, epoch: st.epoch + 1 };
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
type Confirm = (c: { title: string; text?: string; yes: string; no?: string }) => Promise<boolean>;
type Tr = { t: (k: any) => string };
export const trActions = {
  /** Turn Auto translate on (asks once: "To translate, the text of posts and chats is sent to Microsoft.") or off. */
  async setAuto(v: boolean, confirm?: Confirm, L?: Tr) {
    if (!v) return set({ auto: false });
    if (!st.consented) {
      if (!confirm || !L) return;
      const yes = await confirm({ title: L.t('trConsentTitle'), text: L.t('trConsentText'), yes: L.t('trTurnOn'), no: L.t('nNotNow') });
      if (!yes) return;
    }
    set({ auto: true, consented: true, epoch: st.epoch + 1 });
  },
  /** Asks for agreement once before the first translation (returns true when allowed). */
  async ensureConsent(confirm: Confirm, L: Tr) {
    if (st.consented) return true;
    await trActions.setAuto(true, confirm, L);
    return st.consented;
  },
  /** Try again (e.g. when a post is opened). */
  retry: () => {
    failed.clear();
    set({ epoch: st.epoch + 1 });
  },
};

// ---------- where a text comes from (a post field or a chat message), so the server gets only an id ----------
export type TrRef = { kind: 'post' | 'message'; id: string };
const refs = new Map<string, TrRef>();
/** Remember which post / message a text belongs to (called when posts and messages are loaded). */
export function noteSource(text: string | undefined, ref: TrRef) {
  const k = (text ?? '').trim();
  if (k) refs.set(k, ref);
}
/** The server engine: translates one post or message; gives back pairs { original text → translation }. */
type ServerFn = (ref: TrRef, to: Lang) => Promise<[string, string][] | null>;
let server: ServerFn | null = null;
export function setServerTranslator(fn: ServerFn | null) {
  server = fn;
  set({ epoch: st.epoch + 1 });
}

// ---------- demo phrase list (web preview, demo data) ----------
const PHRASES: [string, string][] = [
  ['لابتوب للبيع ١٦ جيجا', 'Laptop for sale, 16 GB'],
  ['لابتوب نظيف، ذاكرة ١٦ جيجا، البطارية ممتازة، مع الشاحن.', 'Clean laptop, 16 GB memory, excellent battery, with the charger.'],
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

// ---------- never translate links, emails or phone numbers (kept as they are) ----------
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
/** Save a translation that came with the data (saved on the server for everyone who may read it). */
export function rememberTranslation(orig: string, translated: string, to: Lang) {
  const o = (orig ?? '').trim(), t = (translated ?? '').trim();
  if (!o || !t || o === t) return;
  const from = detectLang(o);
  if (from === to) return;
  if (repo.cachedTranslation(key(from, to, o)) !== t) repo.saveTranslation(key(from, to, o), t);
}
const failed = new Set<string>();
const pending = new Map<string, Promise<string | null>>();

/** Translates and saves; resolves to null if it can't (callers then show the original). Failures are never saved. */
export function translateText(text: string, from: Lang, to: Lang, opts: { force?: boolean } = {}): Promise<string | null> {
  if (!text.trim() || from === to) return Promise.resolve(null);
  const k = key(from, to, text);
  const cached = repo.cachedTranslation(k);
  if (cached) return Promise.resolve(cached);
  if (failed.has(k) && !opts.force) return Promise.resolve(null);
  const running = pending.get(k);
  if (running) return running;
  const job = (async () => {
    await null; // the job is registered as running before it starts (a finished try is never reused)
    let out: string | null = null;
    if (server) {
      // Real server: only after the person agreed, and only by id (never free text).
      const ref = refs.get(text.trim());
      if (st.consented && ref) {
        try {
          const pairs = await server(ref, to);
          (pairs ?? []).forEach(([o, t]) => rememberTranslation(o, t, to));
          out = repo.cachedTranslation(k) ?? null;
        } catch {
          out = null;
        }
      }
    } else {
      const parts = split(text);
      const todo = parts.filter((p) => !p.keep).map((p) => p.s.trim());
      const r = todo.map((x) => phrasebook(x, from, to));
      if (!todo.length || r.every(Boolean)) {
        let i = 0;
        out = parts.map((p) => (p.keep ? p.s : (p.s.match(/^\s*/)![0] + (r[i++] as string) + p.s.match(/\s*$/)![0]))).join('').trim() || null;
        if (out) repo.saveTranslation(k, out);
      }
    }
    pending.delete(k);
    if (!out) failed.add(k);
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
  }, [source, from, lang, want, own, cached, tr.epoch]);
  const none = { text: source || ' ', translated: false, link: null as null | 'seeOriginal' | 'showTranslation' | 'translate' | 'translating', toggle: () => {} };
  if (!t) return { ...none, text: '' };
  if (from === lang) return none;
  const done = own ?? cached;
  if (want && done) return { text: done, translated: true, link: 'seeOriginal' as const, toggle: () => setMode('orig') };
  if (busy) return { ...none, link: 'translating' as const };
  if (tr.auto) return { ...none, link: done ? ('showTranslation' as const) : null, toggle: () => setMode('auto') };
  // Auto translate is off: a saved translation can still be shown; asking for a new one needs the agreement first.
  return { ...none, link: done || tr.consented || !server ? ('translate' as const) : ('translate' as const), toggle: () => setMode('tr'), needsConsent: !!server && !tr.consented && !done };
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
export const isAndroid = false;
