/**
 * The marketplace: categories, conditions, search (Arabic and English, small spelling mistakes), saved searches,
 * offers in chat, total sold, "Is it still available?" checks, similar items and the store interest list.
 * Buyers pay sellers directly when they meet; the app never handles that money.
 */
import { clockNow } from '../core/clock';
import { normalizeDigits } from '../i18n';
import { DAY, itemName, logAdmin, MIN, notify, notifyAdmins, state, uid, update } from './core';
import type { AreaId, Chat, Condition, DB, HideReason, Item, L10n, SavedSearch } from './types';
import { blockedWith, chatStateOf, sellerSuspended } from './privacy';

// ---------- categories (Admin can rename, hide or add) ----------
export const DEFAULT_CATS: { id: string; name: L10n; emoji: string; words: string[] }[] = [
  { id: 'electronics', name: { en: 'Electronics', ar: 'إلكترونيات' }, emoji: '💻', words: ['laptop', 'computer', 'tv', 'camera', 'headphones', 'speaker', 'screen', 'monitor', 'لابتوب', 'كمبيوتر', 'تلفاز', 'شاشه', 'كاميرا', 'سماعات'] },
  { id: 'phones', name: { en: 'Phones', ar: 'جوالات' }, emoji: '📱', words: ['phone', 'iphone', 'mobile', 'samsung', 'galaxy', 'tablet', 'ipad', 'جوال', 'ايفون', 'هاتف', 'سامسونج', 'ايباد', 'تابلت'] },
  { id: 'furniture', name: { en: 'Furniture', ar: 'أثاث' }, emoji: '🛋️', words: ['sofa', 'chair', 'table', 'bed', 'wardrobe', 'desk', 'shelf', 'bookshelf', 'كنبه', 'كرسي', 'طاوله', 'سرير', 'خزانه', 'مكتب', 'رف'] },
  { id: 'home', name: { en: 'Home and kitchen', ar: 'المنزل والمطبخ' }, emoji: '🍳', words: ['lamp', 'kitchen', 'pot', 'plates', 'carpet', 'rug', 'curtain', 'مصباح', 'مطبخ', 'قدر', 'صحون', 'سجاد', 'ستاره'] },
  { id: 'appliances', name: { en: 'Appliances', ar: 'أجهزة منزلية' }, emoji: '🧺', words: ['fridge', 'washer', 'washing', 'microwave', 'oven', 'fan', 'heater', 'vacuum', 'coffee machine', 'ثلاجه', 'غساله', 'مايكروويف', 'فرن', 'مروحه', 'مكنسه', 'اله قهوه'] },
  { id: 'clothes', name: { en: 'Clothes and shoes', ar: 'ملابس وأحذية' }, emoji: '👕', words: ['shirt', 'dress', 'shoes', 'jacket', 'abaya', 'thobe', 'bag', 'قميص', 'فستان', 'حذاء', 'جاكيت', 'عبايه', 'ثوب', 'شنطه'] },
  { id: 'sports', name: { en: 'Sports and bikes', ar: 'رياضة ودراجات' }, emoji: '🚲', words: ['bike', 'bicycle', 'treadmill', 'ball', 'gym', 'dumbbell', 'scooter', 'دراجه', 'سير', 'كوره', 'رياضه', 'دمبل', 'سكوتر'] },
  { id: 'cars', name: { en: 'Cars and parts', ar: 'سيارات وقطع' }, emoji: '🚗', words: ['car', 'tyre', 'tire', 'rim', 'battery', 'engine', 'سياره', 'كفر', 'جنط', 'بطاريه', 'محرك', 'قطع'] },
  { id: 'games', name: { en: 'Games and hobbies', ar: 'ألعاب وهوايات' }, emoji: '🎮', words: ['playstation', 'xbox', 'controller', 'game', 'guitar', 'drone', 'بلايستيشن', 'يد تحكم', 'لعبه', 'جيتار', 'درون'] },
  { id: 'books', name: { en: 'Books', ar: 'كتب' }, emoji: '📚', words: ['book', 'novel', 'books', 'كتاب', 'كتب', 'روايه'] },
  { id: 'kids', name: { en: 'Baby and kids', ar: 'أطفال ومواليد' }, emoji: '🧸', words: ['stroller', 'baby', 'kids', 'toy', 'crib', 'عربه', 'طفل', 'اطفال', 'لعبه', 'سرير اطفال'] },
  { id: 'tools', name: { en: 'Tools', ar: 'عدد وأدوات' }, emoji: '🔧', words: ['drill', 'tool', 'tools', 'saw', 'ladder', 'دريل', 'عده', 'منشار', 'سلم'] },
  { id: 'beauty', name: { en: 'Beauty', ar: 'تجميل' }, emoji: '💄', words: ['perfume', 'makeup', 'hair dryer', 'عطر', 'مكياج', 'استشوار'] },
  { id: 'other', name: { en: 'Other', ar: 'أخرى' }, emoji: '📦', words: [] },
];
export function catList(d: DB): { id: string; name: L10n; emoji: string; hidden?: boolean }[] {
  return d.catList ?? DEFAULT_CATS.map(({ id, name, emoji }) => ({ id, name, emoji }));
}
export const catOf = (d: DB, id: string) => catList(d).find((c) => c.id === id) ?? { id: 'other', name: { en: 'Other', ar: 'أخرى' }, emoji: '📦' };

/** Not allowed: shown in Help and as a report reason. */
export const NOT_ALLOWED: L10n[] = [
  { en: 'Weapons and ammunition', ar: 'الأسلحة والذخائر' }, { en: 'Alcohol and drugs', ar: 'الكحول والمخدرات' }, { en: 'Medicines', ar: 'الأدوية' },
  { en: 'Stolen things', ar: 'المسروقات' }, { en: 'Company or employer property', ar: 'ممتلكات الشركات وجهات العمل' }, { en: 'ID cards and access passes', ar: 'الهويات وتصاريح الدخول' },
  { en: 'SIM cards and numbers', ar: 'شرائح الاتصال والأرقام' }, { en: 'Anything prohibited in Saudi Arabia', ar: 'كل ما تمنعه أنظمة المملكة' },
];

// ---------- conditions ----------
export const CONDITIONS2: { id: Condition; name: L10n; sub: L10n; needsIssue?: boolean }[] = [
  { id: 'new', name: { en: 'New', ar: 'جديد' }, sub: { en: 'Never used', ar: 'لم يُستخدم' } },
  { id: 'like_new', name: { en: 'Like new', ar: 'شبه جديد' }, sub: { en: 'Used very little', ar: 'استخدام خفيف جدًا' } },
  { id: 'good', name: { en: 'Good', ar: 'جيد' }, sub: { en: 'Works well, small marks', ar: 'يعمل جيدًا مع آثار بسيطة' } },
  { id: 'fair', name: { en: 'Fair', ar: 'مقبول' }, sub: { en: 'Works, clear signs of use', ar: 'يعمل مع آثار استخدام واضحة' } },
  { id: 'repair', name: { en: 'Needs repair', ar: 'يحتاج إصلاح' }, sub: { en: 'Works partly', ar: 'يعمل جزئيًا' }, needsIssue: true },
  { id: 'parts', name: { en: 'Not working, for parts', ar: 'لا يعمل - قطع غيار' }, sub: { en: 'Does not work', ar: 'لا يعمل' }, needsIssue: true },
];
export const condOf = (c: Condition) => CONDITIONS2.find((x) => x.id === c) ?? CONDITIONS2[2];

// ---------- search: both languages, Arabic letter forms, small spelling mistakes ----------
/** أ إ آ → ا, ة → ه, ى → ي, no tashkeel or tatweel, Arabic digits → 0-9, lower case. */
export function norm(s: string): string {
  return normalizeDigits(s ?? '')
    .toLowerCase()
    .replace(/[ً-ْـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
const WORD_PAIRS: [string, string][] = [
  ['bike', 'دراجه'], ['bicycle', 'دراجه'], ['sofa', 'كنبه'], ['couch', 'كنبه'], ['chair', 'كرسي'], ['table', 'طاوله'], ['laptop', 'لابتوب'], ['phone', 'جوال'],
  ['fridge', 'ثلاجه'], ['tv', 'تلفاز'], ['television', 'تلفاز'], ['camera', 'كاميرا'], ['washing', 'غساله'], ['washer', 'غساله'], ['lamp', 'مصباح'], ['stroller', 'عربه'],
  ['shelf', 'رف'], ['bookshelf', 'رف كتب'], ['books', 'كتب'], ['book', 'كتاب'], ['wardrobe', 'خزانه'], ['desk', 'مكتب'], ['fan', 'مروحه'], ['microwave', 'مايكروويف'],
  ['guitar', 'جيتار'], ['headphones', 'سماعات'], ['controller', 'يد تحكم'], ['coffee', 'قهوه'], ['machine', 'اله'], ['car', 'سياره'], ['shoes', 'حذاء'], ['bed', 'سرير'],
  ['new', 'جديد'], ['used', 'مستعمل'], ['clean', 'نظيف'], ['small', 'صغير'], ['big', 'كبير'],
];
const PAIRS = WORD_PAIRS.map(([e, a]) => [norm(e), norm(a)] as [string, string]);
/** The words of the query plus their meaning in the other language ("bike" also finds "دراجة"). */
export function expand(q: string): string[][] {
  return norm(q).split(' ').filter(Boolean).map((w) => {
    const alt = new Set([w]);
    for (const [e, a] of PAIRS) {
      if (e === w || (w.length >= 4 && dist(e, w) <= 1)) a.split(' ').forEach((x) => alt.add(x));
      if (a === w || (w.length >= 4 && dist(a, w) <= 1)) e.split(' ').forEach((x) => alt.add(x));
    }
    for (const c of DEFAULT_CATS) if (norm(c.name.en) === w || norm(c.name.ar) === w) c.words.forEach((x) => alt.add(norm(x)));
    return [...alt];
  });
}
/** Edit distance, for small spelling mistakes. */
export function dist(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const m = a.length;
  const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
const wordHit = (alts: string[], words: string[]) => alts.some((a) => words.some((w) => w.startsWith(a) || (a.length >= 4 && dist(a, w) <= (a.length >= 7 ? 2 : 1))));
/** Everything about an item that search looks at (title, description, translations, category names). */
export function haystack(d: DB, it: Item): string[] {
  const parts = [it.title.en, it.title.ar, it.description.en, it.description.ar];
  for (const t of [it.title, it.description]) {
    for (const src of [t.en, t.ar]) {
      if (!src) continue;
      for (const k of [`ar>en|${src.trim()}`, `en>ar|${src.trim()}`]) if (d.translations[k]) parts.push(d.translations[k]);
    }
  }
  const c = catOf(d, it.category);
  parts.push(c.name.en, c.name.ar);
  return norm(parts.filter(Boolean).join(' ')).split(' ');
}
export function matchesText(d: DB, it: Item, q: string): boolean {
  const qs = expand(q);
  if (!qs.length) return true;
  const words = haystack(d, it);
  return qs.every((alts) => wordHit(alts, words));
}
/** Suggestions while typing: category names and words from titles that start like the query. */
export function suggestions(d: DB, q: string, lang: 'en' | 'ar'): string[] {
  const n = norm(q);
  if (n.length < 2) return [];
  const out = new Set<string>();
  for (const c of catList(d)) if (norm(c.name[lang]).startsWith(n) || norm(c.name.en).startsWith(n)) out.add(c.name[lang]);
  for (const it of d.items) {
    if (it.status !== 'active') continue;
    const t = (it.title[lang] ?? it.title.en ?? it.title.ar ?? '').trim();
    if (t && norm(t).split(' ').some((w) => w.startsWith(n))) out.add(t);
    if (out.size >= 6) break;
  }
  return [...out].slice(0, 6);
}

export type Filters = { q: string; cat: string; min: string; max: string; cond: Condition | ''; area: AreaId | ''; days: 0 | 1 | 7 | 30; leaving: boolean; photos: boolean; sort: 'new' | 'low' | 'high' };
export const NO_FILTERS: Filters = { q: '', cat: '', min: '', max: '', cond: '', area: '', days: 0, leaving: false, photos: false, sort: 'new' };
/** What shows on Home and in search: never removed, sold or hidden posts. */
export function searchItems(d: DB, f: Filters, viewer?: string | null): Item[] {
  const now = clockNow();
  const min = Number(normalizeDigits(f.min)) || 0;
  const max = Number(normalizeDigits(f.max)) || Infinity;
  const list = d.items.filter((it) =>
    (it.status === 'active' || it.status === 'hold') && !it.hidden && !blockedWith(d, viewer, it.sellerId) && (it.sellerId === viewer || !sellerSuspended(d, it.sellerId))
    && (!f.cat || it.category === f.cat) && it.price >= min && it.price <= max && (!f.cond || it.condition === f.cond)
    && (!f.area || it.area === f.area) && (!f.days || now - it.createdAt <= f.days * DAY) && (!f.leaving || it.leavingSoon)
    && (!f.photos || it.photos.some((p) => !p.startsWith('art:') || true)) && (!f.q.trim() || matchesText(d, it, f.q)));
  return list.sort((a, b) => (f.sort === 'low' ? a.price - b.price : f.sort === 'high' ? b.price - a.price : b.createdAt - a.createdAt));
}
export const matchesSaved = (d: DB, s: SavedSearch, it: Item) => it.sellerId !== s.userId && (!s.cat || it.category === s.cat) && (!s.min || it.price >= s.min) && (!s.max || it.price <= s.max) && (!s.cond || it.condition === s.cond) && (!s.area || it.area === s.area) && (!s.q.trim() || matchesText(d, it, s.q));

/** Similar items under a post: same category first, then near in price. */
/** First name only (never the full name or phone). Demo names like "User 1" keep their number. */
export function firstName(name?: string): string {
  const p = (name || '').trim().split(/\s+/);
  return p.length > 1 && /^\d+$/.test(p[1]) ? `${p[0]} ${p[1]}` : p[0] || '';
}

export function similar(d: DB, it: Item, n = 6, viewer?: string | null): Item[] {
  return d.items
    .filter((x) => x.id !== it.id && x.status === 'active' && !x.hidden && x.sellerId !== it.sellerId && !blockedWith(d, viewer, x.sellerId) && !sellerSuspended(d, x.sellerId))
    .map((x) => ({ x, s: (x.category === it.category ? 0 : 1000) + Math.abs(x.price - it.price) / Math.max(1, it.price) }))
    .sort((a, b) => a.s - b.s)
    .slice(0, n)
    .map((y) => y.x);
}

/** Suggest a category from the title (the user can change it). */
export function suggestCategory(title: string): string | null {
  const words = norm(title).split(' ');
  for (const c of DEFAULT_CATS) if (c.words.some((w) => { const n = norm(w); return n.includes(' ') ? norm(title).includes(n) : words.some((x) => x === n || (n.length >= 4 && dist(x, n) <= 1)); })) return c.id;
  for (const [e, a] of PAIRS) if (words.includes(a) || words.includes(e)) return DEFAULT_CATS.find((c) => c.words.some((w) => norm(w) === e || norm(w) === a))?.id ?? null;
  return null;
}

/** Total sold (seller and Admin only see SAR amounts; others see only the number of items sold). */
export function totalSold(d: DB, userId: string) {
  const mine = d.sales.filter((s) => s.sellerId === userId);
  const m = new Date(clockNow());
  const monthStart = new Date(m.getFullYear(), m.getMonth(), 1).getTime();
  const sum = (xs: typeof mine) => Math.round(xs.reduce((a, s) => a + s.price, 0) * 100) / 100;
  return { total: sum(mine), count: mine.length, month: sum(mine.filter((s) => s.at >= monthStart)), monthCount: mine.filter((s) => s.at >= monthStart).length };
}

/** Quick questions in chat, fitting the item's status. */
export function quickQuestions(it: Item | undefined, iAmBuyer: boolean, onHoldForMe: boolean): L10n[] {
  if (!it || it.status === 'sold') return [];
  if (!iAmBuyer) return it.status === 'hold' ? [{ en: 'When can you come?', ar: 'متى تستطيع الحضور؟' }] : [{ en: 'Yes, it is still available.', ar: 'نعم، ما زال متوفرًا.' }, { en: 'When can you come?', ar: 'متى تستطيع الحضور؟' }];
  if (onHoldForMe) return [{ en: "I'm on my way", ar: 'أنا في الطريق' }, { en: 'Where are you?', ar: 'أين أنت؟' }, { en: 'Can we change the time?', ar: 'هل يمكن تغيير الوقت؟' }];
  return [{ en: 'Is it still available?', ar: 'هل ما زال متوفرًا؟' }, { en: 'Is there any problem with it?', ar: 'هل فيه أي مشكلة؟' }, { en: 'Where can we meet?', ar: 'أين يمكن أن نلتقي؟' }, { en: 'Can you do a better price?', ar: 'هل يمكن تخفيض السعر؟' }];
}

/** A quick question I already sent in this chat is not offered again (only for me, only in this chat). */
export function unsentQuick(list: L10n[], c: Chat, me: string): L10n[] {
  const mine = new Set(c.messages.filter((m) => m.from === me).map((m) => m.text.trim()));
  return list.filter((q) => !mine.has((q.en ?? '').trim()) && !mine.has((q.ar ?? '').trim()));
}
/** Old chats can hold the same "Accepted" offer twice (an earlier version wrote a second one): show it once. */
export function withoutRepeatedAccept<T extends { from: string; offer?: { amount: number; status: string } }>(messages: T[]): T[] {
  return messages.filter((m, i) => !(m.offer?.status === 'accepted' && messages.slice(0, i).some((x) => x.offer?.status === 'accepted' && x.offer.amount === m.offer!.amount && x.from !== m.from)));
}

export const marketRepo = {
  // ---------- offers ----------
  makeOffer(chatId: string, from: string, amount: number) {
    if (!(amount > 0)) return;
    const c0 = state.db.chats.find((x) => x.id === chatId);
    if (!c0 || blockedWith(state.db, c0.buyerId, c0.sellerId) || chatStateOf(state.db, c0) !== 'open') return;
    const it0 = state.db.items.find((x) => x.id === c0.itemId);
    if (!it0 || it0.hidden || sellerSuspended(state.db, it0.sellerId)) return;
    update((d) => {
      const c = d.chats.find((x) => x.id === chatId);
      if (!c) return;
      c.messages.push({ id: uid('m'), from, text: '', at: clockNow(), offer: { amount, status: 'pending' } });
      c.readBy[from] = clockNow();
      const it = d.items.find((x) => x.id === c.itemId);
      const to = from === c.buyerId ? c.sellerId : c.buyerId;
      notify(d, to, { en: `Offer: SAR ${amount} for ${it ? itemName(it, 'en') : ''}`, ar: `عرض: ${amount} ريال على ${it ? itemName(it, 'ar') : ''}` }, { screen: 'chat', params: { chatId } });
    });
  },
  /** Accept (the item is held for the buyer for 2 hours, and that price fills the sold price), decline, or another price. */
  answerOffer(chatId: string, messageId: string, by: string, answer: 'accepted' | 'declined' | 'countered', counter?: number) {
    update((d) => {
      const c = d.chats.find((x) => x.id === chatId);
      const m = c?.messages.find((x) => x.id === messageId);
      const it = c && d.items.find((x) => x.id === c.itemId);
      if (!c || !m?.offer || m.offer.status !== 'pending' || !it || m.from === by || chatStateOf(d, c) !== 'open') return;
      m.offer.status = answer;
      if (answer === 'accepted') {
        const buyer = c.buyerId;
        it.offer = { buyerId: buyer, price: m.offer.amount };
        if (it.status === 'active') {
          const now = clockNow();
          Object.assign(it, { status: 'hold', hold: { buyerId: buyer, until: now + 120 * MIN, startedAt: now } });
        }
        // The accepted offer itself now shows "Accepted" (no second message, it showed twice).
        notify(d, buyer, { en: `Offer accepted: SAR ${m.offer.amount}. It is held for you for 2 hours.`, ar: `قُبل العرض: ${m.offer.amount} ريال. محجوز لك لمدة ساعتين.` }, { screen: 'chat', params: { chatId } });
      }
      if (answer === 'countered' && counter && counter > 0) c.messages.push({ id: uid('m'), from: by, text: '', at: clockNow(), offer: { amount: counter, status: 'pending' } });
      if (answer === 'declined') notify(d, m.from, { en: 'Your offer was declined.', ar: 'رُفض عرضك.' }, { screen: 'chat', params: { chatId } });
    });
  },
  // ---------- saved searches ----------
  saveSearch(userId: string, s: Omit<SavedSearch, 'id' | 'userId' | 'at'>): string {
    const id = uid('ss');
    update((d) => {
      (d.savedSearches = d.savedSearches ?? []).unshift({ ...s, id, userId, at: clockNow(), hits: d.items.filter((it) => matchesSaved(d, { ...s, id, userId, at: 0 }, it)).map((it) => it.id) });
    });
    return id;
  },
  deleteSearch(id: string) {
    update((d) => {
      d.savedSearches = (d.savedSearches ?? []).filter((x) => x.id !== id);
    });
  },
  addRecent(userId: string, q: string) {
    const t = q.trim();
    if (t.length < 2) return;
    update((d) => {
      const r = (d.recentSearches = d.recentSearches ?? {});
      r[userId] = [t, ...(r[userId] ?? []).filter((x) => x !== t)].slice(0, 8);
    });
  },
  // ---------- drafts ----------
  saveDraft(userId: string, draft: NonNullable<DB['drafts']>[string]) {
    update((d) => {
      (d.drafts = d.drafts ?? {})[userId] = { ...draft, at: clockNow() };
    });
  },
  clearDraft(userId: string) {
    if (!state.db.drafts?.[userId]) return;
    update((d) => {
      delete d.drafts![userId];
    });
  },
  // ---------- "Is it still available?" ----------
  answerStill(itemId: string, answer: 'yes' | 'remove') {
    update((d) => {
      const it = d.items.find((x) => x.id === itemId);
      if (!it) return;
      if (answer === 'yes') Object.assign(it, { confirmedAt: clockNow(), askedAt: undefined, hidden: it.hiddenBy === 'admin' ? it.hidden : false, hiddenBy: it.hiddenBy === 'admin' ? 'admin' : undefined });
      else Object.assign(it, { status: 'removed', removedAt: clockNow(), hold: undefined });
    });
  },
  /** Runs every second: saved-search alerts are sent when posting; here the 14 / 21 day checks. */
  runMarketChecks() {
    const now = clockNow();
    const due = (it: Item) => it.status === 'active' && !it.hidden && now - Math.max(it.createdAt, it.confirmedAt ?? 0) >= 14 * DAY;
    const ask = state.db.items.some((it) => (due(it) && !it.askedAt) || (it.askedAt && !it.hidden && it.status === 'active' && now - it.askedAt >= 7 * DAY));
    if (!ask) return;
    update((d) => {
      for (const it of d.items) {
        if (due(it) && !it.askedAt) {
          it.askedAt = now;
          notify(d, it.sellerId, { en: `Is ${itemName(it, 'en')} still available? Tap to answer: Yes, Sold or Remove.`, ar: `هل ${itemName(it, 'ar')} ما زال متوفرًا؟ اضغط للرد: نعم أو بيع أو إزالة.` }, { screen: 'myPost', params: { itemId: it.id } });
        } else if (it.askedAt && !it.hidden && it.status === 'active' && now - it.askedAt >= 7 * DAY) {
          Object.assign(it, { hidden: true, hiddenBy: 'stale' });
        }
      }
    });
  },
  // ---------- stores later ----------
  joinStoreWaitlist(userId: string) {
    update((d) => {
      d.storeWaitlist = [...new Set([...(d.storeWaitlist ?? []), userId])];
    });
  },
  addStoreInterest(userId: string, x: { name: string; type: string; area: string }) {
    update((d) => {
      (d.storeInterest = d.storeInterest ?? []).unshift({ id: uid('si'), userId, ...x, at: clockNow() });
      notifyAdmins(d, { en: `Store interest: ${x.name}`, ar: `اهتمام بمتجر: ${x.name}` }, { screen: 'adminInterest' });
    });
  },
  // ---------- Admin ----------
  adminHidePost(adminId: string, itemId: string, hide: boolean, reason: HideReason = 'other', message = '', note = '') {
    update((d) => {
      const it = d.items.find((x) => x.id === itemId);
      if (!it) return;
      Object.assign(it, { hidden: hide, hiddenBy: hide ? 'admin' : undefined });
      if (hide) {
        // Chats about it are paused for both people: any hold ends and open offers are cancelled.
        // The buyers get a short alert with no reason (the seller is never blamed).
        const told = new Set<string>();
        if (it.status === 'hold' && it.hold) { told.add(it.hold.buyerId); Object.assign(it, { status: 'active', hold: undefined, lastHoldEndedAt: clockNow() }); }
        d.chats.forEach((c) => {
          if (c.itemId !== itemId) return;
          c.messages.forEach((m) => { if (m.offer?.status === 'pending') { m.offer = { ...m.offer, status: 'cancelled' }; told.add(c.buyerId); } });
        });
        told.forEach((u) => notify(d, u, { en: 'An item you were talking about is not available for now.', ar: 'غرض كنت تتحدث عنه غير متاح حاليًا.' }));
        it.moderation = { reason, message: message.trim(), at: clockNow() };
        notify(d, it.sellerId, { en: `Your post ${itemName(it, 'en')} was hidden. Tap to read why.`, ar: `تم إخفاء إعلانك ${itemName(it, 'ar')}. اضغط لمعرفة السبب.` }, { screen: 'myPost', params: { itemId } });
      } else {
        it.moderation = undefined;
        notify(d, it.sellerId, { en: `Your post ${itemName(it, 'en')} is visible again.`, ar: `إعلانك ${itemName(it, 'ar')} ظاهر مرة أخرى.` }, { screen: 'myPost', params: { itemId } });
      }
      if (note.trim()) d.postNotes = [...(d.postNotes ?? []), { id: uid('pn'), postId: itemId, adminId, note: note.trim(), at: clockNow() }];
      logAdmin(d, adminId, hide ? 'hide_post' : 'show_post', itemName(it, 'en'));
    });
  },
  /** After editing, the seller asks for a review; the post stays hidden until Admin shows it again. */
  requestReview(itemId: string) {
    update((d) => {
      const it = d.items.find((x) => x.id === itemId);
      if (!it || !it.hidden || it.hiddenBy !== 'admin' || !it.moderation) return;
      it.moderation = { ...it.moderation, reviewRequestedAt: clockNow() };
      notifyAdmins(d, { en: 'A hidden post was edited and waits for review.', ar: 'إعلان مخفي تم تعديله وينتظر المراجعة.' }, { screen: 'adminPosts' });
    });
  },
  adminKeepHidden(adminId: string, itemId: string, message: string) {
    update((d) => {
      const it = d.items.find((x) => x.id === itemId);
      if (!it || !it.moderation) return;
      it.moderation = { ...it.moderation, reviewRequestedAt: undefined, message: message.trim() || it.moderation.message };
      notify(d, it.sellerId, { en: `Your post ${itemName(it, 'en')} stays hidden. Tap to read why.`, ar: `يبقى إعلانك ${itemName(it, 'ar')} مخفيًا. اضغط لمعرفة السبب.` }, { screen: 'myPost', params: { itemId } });
      logAdmin(d, adminId, 'keep_hidden', itemName(it, 'en'));
    });
  },
  adminWarn(adminId: string, userId: string, note: string) {
    update((d) => {
      const u = d.users.find((x) => x.id === userId);
      if (!u) return;
      (u.warnings = u.warnings ?? []).unshift({ at: clockNow(), note, by: adminId });
      notify(d, userId, { en: `A warning from Village Marketplace: ${note}`, ar: `تنبيه من سوق القرية: ${note}` });
      logAdmin(d, adminId, 'warn_user', `${u.name} · ${note}`);
    });
  },
  adminCloseReport(adminId: string, reportId: string, note: string) {
    update((d) => {
      const r = d.reports.find((x) => x.id === reportId);
      if (!r) return;
      Object.assign(r, { status: 'closed', closedNote: note });
      logAdmin(d, adminId, 'close_report', note);
    });
  },
  adminSetCats(adminId: string, list: NonNullable<DB['catList']>) {
    update((d) => {
      d.catList = list;
      logAdmin(d, adminId, 'categories', list.filter((c) => !c.hidden).map((c) => c.name.en).join(', '));
    });
  },
};

/** After posting: alert people whose saved search matches the new post. */
export function alertSavedSearches(d: DB, it: Item) {
  for (const s of d.savedSearches ?? []) {
    if ((s.hits ?? []).includes(it.id) || !matchesSaved(d, s, it) || blockedWith(d, s.userId, it.sellerId)) continue;
    s.hits = [...(s.hits ?? []), it.id];
    notify(d, s.userId, { en: `New post for your saved search "${s.q || 'all'}": ${itemName(it, 'en')}, SAR ${it.price}`, ar: `إعلان جديد لبحثك المحفوظ "${s.q || 'الكل'}": ${itemName(it, 'ar')}، ${it.price} ريال` }, { screen: 'item', params: { itemId: it.id } });
  }
}
